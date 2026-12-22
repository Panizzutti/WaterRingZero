"""Run the shared arena in the current macOS login session."""

import argparse
import os
import plistlib
import shutil
import socket
import subprocess
import sys
from pathlib import Path

project = Path(__file__).resolve().parents[1]
data = project / ".local/on-air"
label = "local.waterringzero.arena"
domain = f"gui/{os.getuid()}"
target = f"{domain}/{label}"
port = 8196
url = f"http://127.0.0.1:{port}/#arena"

parser = argparse.ArgumentParser(description=__doc__)
mode = parser.add_mutually_exclusive_group()
mode.add_argument("--publish", action="store_true", help="Start with public GitHub updates enabled")
mode.add_argument("--status", action="store_true", help="Show the local service state")
mode.add_argument("--stop", action="store_true", help="Stop the arena and any publishing")
args = parser.parse_args()

service = subprocess.run(["launchctl", "print", target], capture_output=True, text=True)
loaded = service.returncode == 0
if args.stop:
    if loaded:
        subprocess.run(["launchctl", "bootout", target], check=True)
    print("Arena stopped.")
    sys.exit()
if args.status or loaded:
    if not loaded:
        print("Arena is not loaded.")
    else:
        print(url)
        for line in service.stdout.splitlines():
            if line.strip().startswith(("state = ", "pid = ", "last exit code = ", "WRZ_PUBLISH => ")):
                print(line.strip())
        print(f"Logs in {data}")
        if not args.status:
            sys.exit("Arena already loaded. Use --stop before changing its settings.")
    sys.exit()

node = shutil.which("node")
if not node:
    sys.exit("Node.js is required.")
with socket.socket() as probe:
    probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        probe.bind(("127.0.0.1", port))
    except OSError as error:
        sys.exit(f"Cannot bind port {port} ({error})")

os.umask(0o077)
data.mkdir(parents=True, exist_ok=True)
spec = {
    "Label": label,
    "KeepAlive": True,
    "ThrottleInterval": 10,
    "WorkingDirectory": str(project),
    "ProgramArguments": [node, "serve.js"],
    "EnvironmentVariables": {
        "PATH": f"{Path(node).parent}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
        "GIT_TERMINAL_PROMPT": "0",
        "PORT": str(port),
        "WRZ_CHANNEL": "1",
        "WRZ_RUN": str(project / ".local/live"),
        "WRZ_DATA_DIR": str(data),
        "WRZ_PUBLISH": "1" if args.publish else "0",
    },
    "Umask": 0o077,
    "StandardOutPath": str(data / "arena.log"),
    "StandardErrorPath": str(data / "errors.log"),
}
path = data / ("publish.plist" if args.publish else "local.plist")
path.write_bytes(plistlib.dumps(spec))
subprocess.run(["launchctl", "bootstrap", domain, str(path)], check=True)
print(f"Arena loaded at {url} (GitHub updates {'on' if args.publish else 'off'}). Logs in {data}")
