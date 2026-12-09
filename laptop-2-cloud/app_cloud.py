import json
import os
import sqlite3
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from uuid import UUID

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field
from starlette.requests import Request

DATA_DIR = Path(os.getenv("CLOUD_DATA_DIR", "data"))
LOG_DIR = Path(os.getenv("CLOUD_LOG_DIR", "logs"))
DB_PATH = DATA_DIR / "cloud_rekap.db"
VALID_OPTIONS = {f"OPT-{number:02d}" for number in range(1, 7)}
VALID_VOTERS = {f"VTR-{number:03d}" for number in range(1, 11)}
DB_LOCK = Lock()


def connect_db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA foreign_keys=ON")
    return connection


def initialize_db():
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    with connect_db() as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS cloud_ballots (
                transaction_id TEXT PRIMARY KEY,
                voter_id TEXT NOT NULL UNIQUE,
                choices_json TEXT NOT NULL,
                timestamp_edge TEXT NOT NULL,
                edge_seq INTEGER,
                received_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS cloud_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            INSERT OR IGNORE INTO cloud_settings(key, value) VALUES ('poll_open', '1');
        """)


def audit(message: str):
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    with (LOG_DIR / "cloud_audit.log").open("a", encoding="utf-8") as log:
        log.write(f"{datetime.now(timezone.utc).isoformat()} {message}\n")


class BallotPayload(BaseModel):
    transaction_id: UUID
    voter_id: str = Field(min_length=1, max_length=32)
    choices: list[str] = Field(min_length=1, max_length=6)
    timestamp_edge: str
    edge_seq: int | None = Field(default=None, ge=1)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    initialize_db()
    yield


app = FastAPI(title="PilihKarya Cloud API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("EDGE_ORIGINS", "*").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
templates = Jinja2Templates(directory=str(Path(__file__).parent / "templates"))


@app.get("/papan")
def results_board(request: Request):
    return templates.TemplateResponse(request=request, name="papan.html")


def normalize_voter_id(voter_id: str) -> str:
    normalized = voter_id.strip().upper()
    if normalized not in VALID_VOTERS:
        raise HTTPException(status_code=400, detail="Nomor pemilih tidak terdaftar. Gunakan roster VTR-001 sampai VTR-010.")
    return normalized


@app.get("/api/cloud/health")
def health():
    with connect_db() as db:
        poll_open = db.execute("SELECT value FROM cloud_settings WHERE key='poll_open'").fetchone()[0] == "1"
        total = db.execute("SELECT COUNT(*) FROM cloud_ballots").fetchone()[0]
    return {"status": "ONLINE", "service": "cloud", "poll_open": poll_open, "total_ballots": total}


@app.post("/api/cloud/votes", status_code=201)
def receive_vote(ballot: BallotPayload):
    voter_id = normalize_voter_id(ballot.voter_id)
    choices = list(dict.fromkeys(choice.strip().upper() for choice in ballot.choices))
    if not choices or not set(choices).issubset(VALID_OPTIONS):
        raise HTTPException(status_code=400, detail="Pilihan kandidat tidak valid.")

    if ballot.transaction_id.version != 4:
        raise HTTPException(status_code=400, detail="transaction_id harus UUIDv4.")
    tx_id = str(ballot.transaction_id)
    with DB_LOCK, connect_db() as db:
        existing_tx = db.execute("SELECT voter_id FROM cloud_ballots WHERE transaction_id=?", (tx_id,)).fetchone()
        if existing_tx:
            audit(f"DUPLICATE_TRANSACTION tx={tx_id}")
            return {"status": "ALREADY_RECORDED", "transaction_id": tx_id}
        if db.execute("SELECT 1 FROM cloud_settings WHERE key='poll_open' AND value='1'").fetchone() is None:
            raise HTTPException(status_code=403, detail="Pemungutan suara sudah ditutup.")
        existing_voter = db.execute("SELECT 1 FROM cloud_ballots WHERE voter_id=?", (voter_id,)).fetchone()
        if existing_voter:
            audit(f"REJECTED_DUPLICATE_VOTER voter={voter_id} tx={tx_id}")
            raise HTTPException(status_code=409, detail=f"Pemilih {voter_id} sudah menyerahkan suara.")
        db.execute(
            "INSERT INTO cloud_ballots(transaction_id,voter_id,choices_json,timestamp_edge,edge_seq,received_at) VALUES(?,?,?,?,?,?)",
            (tx_id, voter_id, json.dumps(choices), ballot.timestamp_edge, ballot.edge_seq, datetime.now(timezone.utc).isoformat()),
        )
    audit(f"ACCEPTED tx={tx_id} voter={voter_id} choices={','.join(choices)}")
    return {"status": "ACCEPTED", "transaction_id": tx_id}


@app.get("/api/cloud/results")
def results():
    with connect_db() as db:
        rows = db.execute("SELECT voter_id, choices_json, received_at FROM cloud_ballots ORDER BY received_at").fetchall()
        poll_open = db.execute("SELECT value FROM cloud_settings WHERE key='poll_open'").fetchone()[0] == "1"
    scores = {option: 0 for option in sorted(VALID_OPTIONS)}
    for row in rows:
        for option in json.loads(row["choices_json"]):
            scores[option] += 1
    return {"poll_open": poll_open, "total_ballots": len(rows), "total_approvals": sum(scores.values()), "scores": scores}


@app.get("/api/cloud/ballots")
def ballots():
    with connect_db() as db:
        rows = db.execute("SELECT transaction_id, voter_id, choices_json, edge_seq, received_at FROM cloud_ballots ORDER BY received_at DESC").fetchall()
    return [{"transaction_id": r["transaction_id"], "voter_id": r["voter_id"], "choices": json.loads(r["choices_json"]), "edge_seq": r["edge_seq"], "received_at": r["received_at"]} for r in rows]


@app.post("/api/cloud/toggle-poll")
def toggle_poll():
    with DB_LOCK, connect_db() as db:
        current = db.execute("SELECT value FROM cloud_settings WHERE key='poll_open'").fetchone()[0]
        updated = "0" if current == "1" else "1"
        db.execute("UPDATE cloud_settings SET value=? WHERE key='poll_open'", (updated,))
    audit(f"POLL_{'OPENED' if updated == '1' else 'CLOSED'}")
    return {"poll_open": updated == "1"}
