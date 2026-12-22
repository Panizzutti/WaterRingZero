"""Resumable PPO on the game solver. All artifacts stay in a private run directory."""

import argparse
import fcntl
import json
import os
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.distributions import Categorical

torch.set_num_threads(2)
torch.manual_seed(772)
D = 152
ROOT = Path(__file__).resolve().parents[2]


def atomic(path, write):
    tmp = path.with_suffix(path.suffix + ".tmp")
    write(tmp)
    tmp.replace(path)


def dump(path, obj):
    atomic(path, lambda p: p.write_text(json.dumps(obj, indent=2, allow_nan=False) + "\n"))


def export(path, net):
    array = np.concatenate([p.detach().numpy().ravel() for p in net.parameters()])
    if not np.isfinite(array).all():
        raise ValueError("Non-finite network weights")
    atomic(path, lambda p: array.astype("<f4").tofile(p))


def continuation(source, settings):
    """Continue from selected weights with a new optimizer and held-out cohort."""
    prior = json.loads((source / "status.json").read_text())
    if not prior.get("finished") or prior["phase"] != "finished":
        raise ValueError("The previous experiment is still active")
    if prior["settings"]["batch"] != 128:
        raise ValueError("A smoke test cannot seed a full training run")
    base = prior["settings"].get("seedOffset", 0)
    offset = base + prior["episodes"]
    chosen = prior["best"]["episodes"]
    archive = f"best-{chosen}.bin"
    if not 0 <= chosen <= prior["episodes"] or prior["best"]["file"] != archive:
        raise ValueError("Invalid source checkpoint")
    remaining = 1_000_000 - offset
    # Keep whole 1000-start geometry cycles aligned and both held-out sets
    # independent of the source experiment. The simulator changed between runs.
    held_out = prior["settings"].get("evaluationOffset", 0) + 1000
    if not 0 < offset < 1_000_000 or held_out + settings["final"] > 1_000_000:
        raise ValueError("No unused trial range remains")
    settings.update(
        seedOffset=offset,
        initialEpisode=base + chosen,
        evaluationOffset=held_out,
        cap=min(settings["cap"], remaining),
    )
    return source / archive


def initial_actor(source=None):
    actor = nn.Sequential(
        nn.Linear(D, 256), nn.ReLU(), nn.Linear(256, 256), nn.ReLU(), nn.Linear(256, 5)
    )
    if source is not None:
        count = sum(p.numel() for p in actor.parameters())
        if source.stat().st_size != count * 4:
            raise ValueError("Unexpected PPO weight size")
        weights = torch.from_numpy(np.fromfile(source, "<f4"))
        if not torch.isfinite(weights).all():
            raise ValueError("Invalid PPO weights")
        with torch.no_grad():
            nn.utils.vector_to_parameters(weights, actor.parameters())
        return actor
    # Transfer the fitted action values. New timing/history columns start at zero.
    old = torch.from_numpy(np.fromfile(ROOT / "docs/strategy.bin", "<f4"))
    with torch.no_grad():
        actor[0].weight.zero_()
        actor[0].weight[:, :144].copy_(old[: 256 * 144].view(256, 144))
        idx = 256 * 144
        for p in list(actor.parameters())[1:]:
            p.copy_(old[idx : idx + p.numel()].view_as(p))
            idx += p.numel()
        assert idx == len(old)
        actor[-1].weight.mul_(4)
        actor[-1].bias.mul_(4)
    return actor


class Pool:
    def __init__(self, path, workers):
        self.path = path
        self.workers = workers
        self.pool = ThreadPoolExecutor(workers)
        self.processes = [
            subprocess.Popen(
                [os.environ.get("NODE", "node"), "rl/long/roll.js"],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                cwd=ROOT,
                text=True,
            )
            for _ in range(workers)
        ]

    def close(self):
        self.pool.shutdown()
        for p in self.processes:
            p.stdin.close()
            p.wait()
            p.stdout.close()

    def collect(self, split, start, count, model, training=False):
        def run(i):
            lo = count * i // self.workers
            size = count * (i + 1) // self.workers - lo
            f = self.path / f"worker-{i}.f32"
            p = self.processes[i]
            args = {
                "split": split,
                "start": start + lo,
                "count": size,
                "file": str(model) if model else None,
                "out": str(f),
                "training": training,
            }
            p.stdin.write(json.dumps(args) + "\n")
            p.stdin.flush()
            line = p.stdout.readline()
            if not line:
                raise RuntimeError(f"Solver {i} exited unexpectedly")
            rows = json.loads(line)
            if len(rows) != size:
                raise ValueError("Incomplete rollout")
            return rows, np.fromfile(f, "<f4").reshape(-1, 309) if training else None

        jobs = list(self.pool.map(run, range(self.workers)))
        summaries = [r for part, _ in jobs for r in part]
        if not training:
            return summaries
        data = np.concatenate([chunk for _, chunk in jobs])
        if not np.isfinite(data).all() or int(data[:, 308].sum()) != count:
            raise ValueError("Invalid or missing training episodes")
        return summaries, torch.from_numpy(data)


def report(rows):
    avg = lambda key: sum(r[key] for r in rows) / len(rows)
    wins = sum(r["won"] for r in rows)
    # A full win dominates. Reward speed, economy and time spent on the pegs.
    score = 100 * avg("won") + 8 * avg("area") - 0.12 * avg("seconds") - 0.05 * avg("presses")
    return {
        "games": len(rows),
        "wins": wins,
        "seconds": avg("seconds"),
        "presses": avg("presses"),
        "score": score,
        "delayMs": avg("delayMs"),
    }


def distribution(actor, x, mask):
    raw = actor(x).view(-1, 2, 5)
    logits = (raw[:, 0] + raw[:, 1, [0, 2, 1, 4, 3]]) * 0.5
    allowed = (mask[:, None] & (1 << torch.arange(5))) != 0
    return Categorical(logits=logits.masked_fill(~allowed, -torch.inf))


def update(data, actor, critic, opt):
    x = data[:, :304].reshape(-1, 2, D)
    mask, actions = data[:, 304].long(), data[:, 305].long()
    oldlog, reward, done = data[:, 306:].T
    with torch.no_grad():
        parity = (distribution(actor, x, mask).log_prob(actions) - oldlog).abs().max().item()
        if parity > 0.001:
            raise RuntimeError(f"Torch/JS policy mismatch {parity}")
        values = critic(x).mean(1).flatten()
        delta = (reward + 0.99 * torch.roll(values, -1) * (1 - done) - values).numpy()
        terminal = done.numpy()
        a = 0.0
        for i in reversed(range(len(delta))):
            a = float(delta[i]) + (0.0 if terminal[i] else 0.99 * 0.95 * a)
            delta[i] = a
        adv = torch.from_numpy(delta)
        returns = values + adv
        adv = (adv - adv.mean()) / (adv.std() + 1e-6)
    for _ in range(4):
        for k in torch.randperm(len(x)).split(512):
            policy = distribution(actor, x[k], mask[k])
            logratio = policy.log_prob(actions[k]) - oldlog[k]
            ratio = logratio.exp()
            if (ratio - 1 - logratio).mean().item() > 0.025:
                return parity
            objective = torch.min(ratio * adv[k], ratio.clamp(0.8, 1.2) * adv[k]).mean()
            v = critic(x[k]).mean(1).flatten()
            loss = (
                -objective
                - 0.008 * policy.entropy().mean()
                + 0.5 * (v - returns[k]).square().mean()
            )
            opt.zero_grad()
            loss.backward()
            for model in [actor, critic]:
                nn.utils.clip_grad_norm_(model.parameters(), 0.5, error_if_nonfinite=True)
            opt.step()
    return parity


def main(args):
    path = args.run.resolve()
    if args.continue_from and path == args.continue_from.resolve():
        raise ValueError("A continuation needs a separate run directory")
    path.mkdir(exist_ok=True, parents=True)
    with (path / "lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        train_run(args, path)


def train_run(args, path):
    smoke = args.smoke
    settings = (
        {"cap": 32, "batch": 8, "frequency": 16, "validation": 8, "patience": 2, "final": 8}
        if smoke
        else {
            "cap": 1_000_000,
            "batch": 128,
            "frequency": 2048,
            "validation": 600,
            "patience": 12,
            "final": 1000,
        }
    )
    snapshot = path / "state.pt"
    previous = continuation(args.continue_from, settings) if args.continue_from else None
    seed_offset = settings.get("seedOffset", 0)
    evaluation_offset = settings.get("evaluationOffset", 0)
    actor = initial_actor(previous)
    critic = nn.Sequential(
        nn.Linear(D, 192), nn.Tanh(), nn.Linear(192, 128), nn.Tanh(), nn.Linear(128, 1)
    )
    opt = torch.optim.Adam(
        [{"params": actor.parameters(), "lr": 5e-5}, {"params": critic.parameters(), "lr": 5e-4}],
        eps=1e-5,
    )
    state = {
        "settings": settings,
        "episodes": 0,
        "stale": 0,
        "best": None,
        "seconds": 0.0,
        "history": [],
        "recentBatches": [],
        "validated": -1,
    }
    if snapshot.exists():
        saved = torch.load(snapshot, map_location="cpu", weights_only=True)
        state = saved["progress"]
        if state["settings"] != settings:
            raise ValueError("Incompatible run configuration")
        actor.load_state_dict(saved["actor"])
        critic.load_state_dict(saved["critic"])
        opt.load_state_dict(saved["opt"])
        torch.set_rng_state(saved["rng"])
    if state.get("finished"):
        dump(path / "status.json", state)
        return
    workers = Pool(path, args.workers)
    current = path / "current.bin"
    export(current, actor)

    def save(phase):
        state.update(phase=phase, updated=time.time())
        if phase == "training":
            recent = state.setdefault("recentBatches", [])
            recent.append({"episodes": state["episodes"], "updated": state["updated"]})
            del recent[:-50]
        payload = {
            "progress": state,
            "actor": actor.state_dict(),
            "critic": critic.state_dict(),
            "opt": opt.state_dict(),
            "rng": torch.get_rng_state(),
        }
        atomic(snapshot, lambda f: torch.save(payload, f))
        dump(path / "status.json", state)
        print(phase, state["episodes"], state.get("latest"), flush=True)

    def evaluate(split, model, phase):
        # Refresh the public status even when a full evaluation takes minutes.
        total = settings["validation" if split == "valid" else "final"]
        rows = []
        for lo in range(0, total, 96):
            dump(path / "status.json", dict(
                state, phase=phase, updated=time.time(),
                evaluating={"completed": lo, "games": total},
            ))
            rows.extend(workers.collect(split, evaluation_offset + lo, min(96, total - lo), model))
        return rows

    try:
        if "baseline" not in state and previous is None:
            dump(path / "status.json", {"phase": "baseline", "settings": settings, "episodes": 0})
            state["baseline"] = report(evaluate("valid", None, "validation"))
            save("baseline")
        while True:
            n = state["episodes"]
            if (n % settings["frequency"] == 0 or n == settings["cap"]) and state["validated"] != n:
                metrics = report(evaluate("valid", current, "validation"))
                if n == 0 and previous is not None:
                    # An unmodified copy of the incoming actor is the reference.
                    state["baseline"] = metrics
                state["history"].append(dict(episodes=n, **metrics))
                if state["best"] is None or metrics["score"] >= state["best"]["score"] + 0.5:
                    best = path / f"best-{n}.bin"
                    export(best, actor)
                    state["best"] = dict(episodes=n, file=best.name, **metrics)
                    state["stale"] = 0
                else:
                    state["stale"] += 1
                state["validated"] = n
                save("validation")
                for file in path.glob("best-*.bin"):
                    if file.name != state["best"]["file"]:
                        file.unlink()
            if state["stale"] >= settings["patience"] or n >= settings["cap"]:
                state["reason"] = "plateau" if n < settings["cap"] else "cap"
                break
            if (path / "pause").exists() or (args.stop_after and n >= args.stop_after):
                save("paused")
                return
            t = time.monotonic()
            size = min(settings["batch"], settings["cap"] - n)
            rows, data = workers.collect(
                "smoke" if smoke else "train", seed_offset + n, size, current, True
            )
            parity = update(data, actor, critic, opt)
            export(current, actor)
            state["episodes"] += size
            state["seconds"] += time.monotonic() - t
            state["latest"] = dict(**report(rows), observations=len(data), parity=parity)
            save("training")
        save("testing")
        for label, model in [("baseline", previous), ("candidate", path / state["best"]["file"])]:
            rows = evaluate("test", model, "testing")
            dump(path / f"test-{label}.json", rows)
            state["test_" + label] = report(rows)
        state["finished"] = True
        save("finished")
    finally:
        workers.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", type=Path, required=True)
    parser.add_argument("--continue-from", type=Path, help="Finished run supplying the initial actor")
    parser.add_argument("--workers", type=int, default=3, choices=range(1, 5))
    parser.add_argument("--smoke", action="store_true")
    parser.add_argument("--stop-after", type=int)
    main(parser.parse_args())
