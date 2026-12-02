"""File storage. One JSON file per profile and one JSONL training file each."""

import json
import os
import re
import secrets
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

PROFILE_ID = re.compile(r"^[a-f0-9]{8}$")


class NotFound(Exception):
    pass


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class Store:
    def __init__(self, root):
        self.root = Path(root)
        self.profiles_dir = self.root / "profiles"
        self.training_dir = self.root / "training"
        self.profiles_dir.mkdir(parents=True, exist_ok=True)
        self.training_dir.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()

    def _profile_path(self, profile_id):
        if not isinstance(profile_id, str) or not PROFILE_ID.match(profile_id):
            raise NotFound()
        return self.profiles_dir / f"{profile_id}.json"

    def training_path(self, profile_id):
        self._profile_path(profile_id)
        return self.training_dir / f"{profile_id}.jsonl"

    def new_id(self):
        while True:
            profile_id = secrets.token_hex(4)
            if not self._profile_path(profile_id).exists():
                return profile_id

    def ids(self):
        return sorted(path.stem for path in self.profiles_dir.glob("*.json") if PROFILE_ID.match(path.stem))

    def load(self, profile_id):
        path = self._profile_path(profile_id)
        with self.lock:
            if not path.is_file():
                raise NotFound()
            return json.loads(path.read_text(encoding="utf-8"))

    def save(self, profile):
        path = self._profile_path(profile["id"])
        tmp = path.with_suffix(".tmp")
        with self.lock:
            tmp.write_text(json.dumps(profile, ensure_ascii=False, indent=1), encoding="utf-8")
            os.replace(tmp, path)

    @contextmanager
    def edit(self, profile_id):
        """Load, mutate, and save a profile under the store lock."""
        with self.lock:
            profile = self.load(profile_id)
            yield profile
            self.save(profile)

    def delete(self, profile_id):
        with self.lock:
            self._profile_path(profile_id).unlink(missing_ok=True)
            self.training_path(profile_id).unlink(missing_ok=True)

    def append_training(self, profile_id, record):
        """Append one record to the training file. Returns its 1-based line number."""
        path = self.training_path(profile_id)
        with self.lock:
            count = len(self.read_training(profile_id))
            with path.open("a", encoding="utf-8") as handle:
                handle.write(json.dumps(record, ensure_ascii=False) + "\n")
            return count + 1

    def read_training(self, profile_id):
        path = self.training_path(profile_id)
        with self.lock:
            if not path.is_file():
                return []
            lines = []
            for line in path.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    lines.append(json.loads(line))
            return lines

    def training_text(self, profile_id):
        path = self.training_path(profile_id)
        with self.lock:
            return path.read_text(encoding="utf-8") if path.is_file() else ""
