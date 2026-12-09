"""Kode bersama untuk dua service Edge (Laptop A): api dan forwarder."""
<<<<<<< HEAD
import os
import sqlite3
=======
import json
import os
import sqlite3
import time
>>>>>>> origin/aim
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

DATA_DIR = Path(os.getenv("EDGE_DATA_DIR", "data"))
LOG_DIR = Path(os.getenv("EDGE_LOG_DIR", "logs"))
<<<<<<< HEAD
=======
EVENT_LOG_DIR = Path(os.getenv("EDGE_EVENT_LOG_DIR", "event_logs"))
EVENT_CLOCK_OFFSET_MS = int(os.getenv("EVENT_CLOCK_OFFSET_MS", "0"))
>>>>>>> origin/aim
DB_PATH = DATA_DIR / "edge_votes.db"
# Alamat Laptop B dibaca dari file pengaturan (.env), tidak ditulis di dalam kode.
CLOUD_URL = os.getenv("CLOUD_API_URL", "").rstrip("/")
SHARED_TOKEN = os.getenv("SHARED_TOKEN", "")
VALID_OPTIONS = {f"OPT-{n:02d}" for n in range(1, 7)}
VALID_VOTERS = {f"VTR-{n:03d}" for n in range(1, 11)}
POLL_SECONDS = float(os.getenv("FORWARDER_POLL_SECONDS", "0.2"))
RETRY_SECONDS = float(os.getenv("FORWARDER_RETRY_SECONDS", "3"))


@contextmanager
def db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10, isolation_level=None)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


@contextmanager
def write_tx(conn):
    conn.execute("BEGIN IMMEDIATE")
    try:
        yield
    except BaseException:
        conn.execute("ROLLBACK")
        raise
    else:
        conn.execute("COMMIT")


def initialize_db():
    LOG_DIR.mkdir(parents=True, exist_ok=True)
<<<<<<< HEAD
=======
    EVENT_LOG_DIR.mkdir(parents=True, exist_ok=True)
>>>>>>> origin/aim
    with db() as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("""CREATE TABLE IF NOT EXISTS edge_transactions (
            transaction_id TEXT PRIMARY KEY,
            voter_id TEXT NOT NULL,
            choices_json TEXT NOT NULL,
            status TEXT NOT NULL,
            edge_seq INTEGER NOT NULL UNIQUE,
            timestamp_edge TEXT NOT NULL,
            created_at TEXT NOT NULL,
            cloud_detail TEXT
        )""")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_edge_voter ON edge_transactions(voter_id, status)")
        conn.execute("CREATE TABLE IF NOT EXISTS edge_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
<<<<<<< HEAD
        conn.execute("INSERT OR IGNORE INTO edge_settings(key,value) VALUES('poll_open','1')")
        conn.execute("INSERT OR IGNORE INTO edge_settings(key,value) VALUES('cloud_link','1')")
=======
        conn.execute("CREATE TABLE IF NOT EXISTS lamport_clock (service TEXT PRIMARY KEY, value INTEGER NOT NULL)")
        conn.execute("INSERT OR IGNORE INTO edge_settings(key,value) VALUES('poll_open','1')")
        conn.execute("INSERT OR IGNORE INTO edge_settings(key,value) VALUES('cloud_link','1')")
        conn.execute("INSERT OR IGNORE INTO lamport_clock(service,value) VALUES('edge-api',0)")
    (EVENT_LOG_DIR / "edge-api.jsonl").touch(exist_ok=True)
>>>>>>> origin/aim


def get_setting(conn, key: str, default: str = "1") -> str:
    row = conn.execute("SELECT value FROM edge_settings WHERE key=?", (key,)).fetchone()
    return row[0] if row else default


<<<<<<< HEAD
=======
def record_event(
    event: str,
    *,
    seq: int | None = None,
    send_to: str | None = None,
    from_service: str | None = None,
    from_lamport: int | None = None,
) -> int:
    if event == "kirim":
        if not send_to or from_service is not None or from_lamport is not None:
            raise ValueError("Event kirim memerlukan send_to.")
    elif event == "terima":
        if not from_service or from_lamport is None or send_to is not None:
            raise ValueError("Event terima memerlukan from_service dan from_lamport.")
    else:
        raise ValueError("event harus 'kirim' atau 'terima'.")

    with db() as conn, write_tx(conn):
        conn.execute("INSERT OR IGNORE INTO lamport_clock(service,value) VALUES('edge-api',0)")
        current = conn.execute("SELECT value FROM lamport_clock WHERE service='edge-api'").fetchone()[0]
        lamport = max(current, from_lamport or 0) + 1
        conn.execute("UPDATE lamport_clock SET value=? WHERE service='edge-api'", (lamport,))

    entry = {
        "fisik": time.time_ns() // 1_000_000 + EVENT_CLOCK_OFFSET_MS,
        "lamport": lamport,
        "service": "edge-api",
        "event": event,
    }
    if seq is not None:
        entry["seq"] = seq
    if send_to is not None:
        entry["ke"] = send_to
    if from_service is not None:
        entry["dari"] = from_service
        entry["dari_lamport"] = from_lamport

    path = EVENT_LOG_DIR / "edge-api.jsonl"
    with path.open("a", encoding="utf-8") as log:
        log.write(json.dumps(entry, separators=(",", ":")) + "\n")
    return lamport


>>>>>>> origin/aim
def audit(message: str):
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    with (LOG_DIR / "edge_audit.log").open("a", encoding="utf-8") as log:
        log.write(f"{datetime.now(timezone.utc).isoformat()} {message}\n")
