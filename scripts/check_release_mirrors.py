from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
groups = [
    ("backend/app/store.py", "jarvis_core/backend/app/store.py", "home_assistant_app/jarvis_core/backend/app/store.py"),
    ("backend/app/home_assistant.py", "jarvis_core/backend/app/home_assistant.py", "home_assistant_app/jarvis_core/backend/app/home_assistant.py"),
    ("backend/app/main.py", "jarvis_core/backend/app/main.py", "home_assistant_app/jarvis_core/backend/app/main.py"),
    ("backend/app/assist_voice.py", "jarvis_core/backend/app/assist_voice.py", "home_assistant_app/jarvis_core/backend/app/assist_voice.py"),
    ("jarvis_core/README.md", "home_assistant_app/jarvis_core/README.md"),
]
for group in groups:
    contents = [(root / path).read_bytes() for path in group]
    if any(item != contents[0] for item in contents[1:]):
        print("Release mirror mismatch:", ", ".join(group))
        sys.exit(1)
print("Release mirrors synchronised.")
