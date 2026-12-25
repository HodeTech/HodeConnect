"""Run the browser check with the project's pinned Playwright dependency."""
import subprocess
from pathlib import Path

subprocess.run(["node", "scripts/prototype-check.mjs"], cwd=Path(__file__).resolve().parents[1], check=True)
