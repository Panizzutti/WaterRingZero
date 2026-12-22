"""Start or resume the local trainer independently of an open shell on macOS."""

import json
import os
import plistlib
import shutil
import subprocess
import sys
from pathlib import Path

project = Path(__file__).resolve().parents[2]
run = project / ".local/million"
run.mkdir(exist_ok=True, parents=True)
label = "local.waterringzero.ppo"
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
    sys.exit("Remove .local/million/pause to resume.")
spec = {
    "Label": label,
    "RunAtLoad": True,
    "WorkingDirectory": str(project),
    "ProgramArguments": [sys.executable, "-u", "rl/long/train.py", "--run", str(run)],
    "Nice": 12,
    "StandardOutPath": str(run / "train.log"),
    "StandardErrorPath": str(run / "errors.log"),
    "EnvironmentVariables": {"NODE": node, "PYTHONDONTWRITEBYTECODE": "1"},
}
path = run / "train.plist"
path.write_bytes(plistlib.dumps(spec))
subprocess.run(["launchctl", "bootstrap", domain, str(path)], check=True)
print("Training service loaded. Progress in .local/million/status.json.")
