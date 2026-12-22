"""Start or resume the local trainer independently of an open shell on macOS."""

import argparse
import json
import os
import plistlib
import shutil
import subprocess
import sys
from pathlib import Path

project = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument(
    "--live", action="store_true", help="Continue the completed million run on new physics"
)
args = parser.parse_args()
previous = project / ".local/million"
run = project / ".local/live" if args.live else previous
options = ["--continue-from", str(previous)] if args.live else []
if args.live:
    source = previous / "status.json"
    if not source.is_file() or not json.loads(source.read_text()).get("finished"):
        sys.exit("No finished source run found")
run.mkdir(exist_ok=True, parents=True)
label = "local.waterringzero.ppo" + (".live" if args.live else "")
domain = f"gui/{os.getuid()}"
state = run / "status.json"
if state.exists():
    print(state.read_text()[:750])
    if json.loads(state.read_text()).get("finished"):
        sys.exit("This training run has finished.")
node = shutil.which("node")
if not node:
    sys.exit("Node required")
service = subprocess.run(
    ["launchctl", "print", domain + "/" + label], capture_output=True, text=True, check=False
)
if service.returncode == 0:
    if "state = running" in service.stdout:
        sys.exit("Already running")
    subprocess.run(["launchctl", "bootout", domain + "/" + label], check=True)
if (run / "pause").exists():
    sys.exit(f"Remove {run / 'pause'} to resume.")
spec = {
    "Label": label,
    "RunAtLoad": True,
    "WorkingDirectory": str(project),
    "ProgramArguments": [sys.executable, "-u", "rl/long/train.py", "--run", str(run), *options],
    "Nice": 12,
    "StandardOutPath": str(run / "train.log"),
    "StandardErrorPath": str(run / "errors.log"),
    "EnvironmentVariables": {"NODE": node, "PYTHONDONTWRITEBYTECODE": "1"},
}
path = run / "train.plist"
path.write_bytes(plistlib.dumps(spec))
subprocess.run(["launchctl", "bootstrap", domain, str(path)], check=True)
print(f"Training service loaded. Progress in {state}.")
