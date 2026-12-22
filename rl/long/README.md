# Training with camera and actuator delays

The static game runs independently of the trainer. The experiment uses Node for the browser physics and action selection, plus NumPy and CPU PyTorch for learning. The default configuration uses three persistent simulator workers and two Torch threads for updates. Commands below run from the project root on macOS or Linux.

## Start, pause and resume

```sh
python3 -m venv .local/ppo
.local/ppo/bin/python -m pip install numpy torch
.local/ppo/bin/python rl/long/train.py --run .local/check --smoke --stop-after 8
.local/ppo/bin/python rl/long/train.py --run .local/check --smoke
.local/ppo/bin/python rl/long/train.py --run .local/million
```

The smoke run pauses after its first batch, resumes, and tests both players. For the full run on macOS, use `.local/ppo/bin/python rl/long/macos.py` in place of the last command to run independently of the terminal in the current login session. It writes its local launchd definition inside the run folder. Sleep suspends progress. After reboot, log in and run the same command to resume. No network service is required.

Read `.local/million/status.json` for the latest saved batch, validation history and selected checkpoint. The `seconds` counter covers training batches only. To pause between batches, create `.local/million/pause`. Remove that marker before resuming with the same command. Checkpoints include the policy, value network, optimizer, RNG and trial index. Use a fresh folder for a new experiment or a change to the physics, features or reward. A lock prevents two trainers writing the same run.

## Continue after a physics update

Once a full-size experiment has finished, choose one of these commands to start or resume its continuation. The macOS launcher uses a separate login-session job named `local.waterringzero.ppo.live`.

```sh
# macOS background job
.local/ppo/bin/python rl/long/macos.py --live

# Foreground equivalent
.local/ppo/bin/python rl/long/train.py --continue-from .local/million --run .local/live
```

The continuation imports only the selected actor. Its critic, optimizer, score history and early stopping counter start fresh. The first 600 validation games measure the imported actor on the revised physics. Each continuation advances both held-out seed ranges by 1,000. The final paired test compares the imported actor with the new selection. Keep the previous run directory intact for this comparison and for restarts.

For example, after a run with 92,160 training games and a selected actor at game 67,584, the first unused training index is 92,160 and the remaining budget is 907,840 games. The continuation starts at episode zero. `settings.initialEpisode` identifies the incoming actor and `settings.seedOffset + episodes` counts all trained games across both runs. Validation and test games never advance this total.

Read `.local/live/status.json` for progress. The most recent 50 completed optimizer batches appear in `recentBatches` with run-relative episode counts and Unix timestamps in seconds. During evaluation, `evaluating.completed` and `evaluating.games` track held-out games. Create `.local/live/pause` to pause after the current batch or validation pass. Remove the marker and repeat the same launch command to resume. The macOS job runs while this Mac is awake and logged in, independent of the browser.

Run `.local/ppo/bin/python -B -m unittest rl.long.test_continuation` to check seed selection, checkpoint loading and the pause/resume path using a separate temporary experiment.

## What the agent sees

The policy uses the 144 features of the released front-view player plus power mode, frame age, estimated actuator travel, gap between available observations, idle and same-side streak lengths and the previous pump. It averages logits from both mirror views. It may wait, press left or press right. Variable mode also offers a 70% stroke on either side. Masks cap consecutive waits and consecutive same-side strokes at three. A missing observation skips the opportunity. The simulated camera supplies noisy 2D coordinates and a calibrated profile. This experiment assumes individual rings are already detected.

Each game samples a frame rate of 15, 24, 30 or 60 Hz. Each decision samples a phase within one period. The image pipeline takes 12–65 ms with a multiplier of 0.75–1.25. The estimated motor transit is 20–105 ms with a multiplier of 0.8–1.2. The policy sees the estimate. The simulator samples the actual travel, advances freely to contact and enforces 200 ms between contacts. Decisions come every 400 ms. Position noise has a per-game half-width of 0.1–1.35 mm and missing observations have probability 0–8%. These are engineering assumptions awaiting measurements. Delay in the results averages the sampled round-trip duration over available observations per game, including waits, before the minimum spacing rule.

## Learning and selection

The original experiment starts with the distilled 144 → 256 → 256 → 5 network, scales its logits by four and initializes the eight extra input columns to zero. The 13-parameter readout is specific to the released baseline. PPO updates all layers of the new actor and a separate critic. Every batch checks the sampled JavaScript log probabilities against PyTorch. The return rewards changes in the fraction of rings on pegs and completion, and penalizes strokes and leaving rings loose. Training lasts up to 30 simulated seconds per start. Validation and tests allow 45 seconds.

- Every batch contains 128 distinct training starts except the final partial batch. Mirrored features, actions and validation games do not count toward the cap of 1,000,000.
- Validation uses 600 fixed games before learning and every 2,048 starts. Each score is 100 × win fraction + 8 × average fraction on pegs over time − 0.12 × mean seconds − 0.05 × mean strokes. The fraction on pegs is sampled at decision boundaries and weighted by elapsed time.
- A score at least 0.5 points above the selected checkpoint replaces it and resets patience. After 12 consecutive checks without this gain, or at the cap, the trainer compares the selected checkpoint with the baseline on 1,000 other delayed games. Training, validation and test seeds use separate ranges. Only the original experiment reuses the timing study's test starts and released neural agent. Its outcomes never update the network or select the checkpoint.
- Review `test-baseline.json`, `test-candidate.json` and the selected filename in `status.json` before promoting a model. The trainer never publishes weights.

## Reproduce the benchmarks

```sh
for shard in 0 1 2 3
do
  node rl/long/paired.js .local/long "$shard" &
done
wait
node rl/long/paired.js .local/long
node rl/long/measure.js .local/long
```

The first benchmark replays the released neural agent on 1,000 matched starts under three observation conditions. The second runs the neural agent, physics planner and hybrid on clean observations. It saves each matched triple in `comparison.json` and resumes from that file. Create `.local/long/pause` to stop it after the current triple. Use an empty results directory to repeat a benchmark from scratch. Classic accounts for 100 starts. The remaining 900 cover all 300 combinations of ten shapes, one to five pegs, three jet arrangements and two power modes three times each.
