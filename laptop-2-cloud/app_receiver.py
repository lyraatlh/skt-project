"""Service 1 di Laptop B: PENERIMA. Memeriksa token, memvalidasi ulang, dan menyimpan suara."""
import json
import os
import secrets
import sqlite3
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from uuid import UUID

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from fastapi.responses import JSONResponse
from starlette.requests import Request

from cloud_common import VALID_OPTIONS, audit, db, initialize_db, normalize_voter_id, read_events, read_health, record_event, write_tx

SHARED_TOKEN = os.getenv("SHARED_TOKEN", "")


class BallotPayload(BaseModel):
    transaction_id: UUID
    voter_id: str = Field(min_length=1, max_length=32)
    choices: list[str] = Field(min_length=1, max_length=6)
    timestamp_edge: str
    edge_seq: int | None = Field(default=None, ge=1)


class ClockPing(BaseModel):
    seq: int = Field(ge=1)


def require_token(request: Request, x_vote_token: str | None = Header(default=None)):
    """Kemampuan #6: kiriman tanpa token yang benar ditolak (HTTP 401)."""
    if not SHARED_TOKEN:
        raise HTTPException(status_code=500, detail="SHARED_TOKEN belum diatur di Cloud.")
    if not x_vote_token or not secrets.compare_digest(x_vote_token, SHARED_TOKEN):
        client = request.client.host if request.client else "?"
        audit(f"REJECTED_BAD_TOKEN client={client}")
        raise HTTPException(status_code=401, detail="Token tidak valid.")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    initialize_db()
    yield


app = FastAPI(title="PilihKarya Cloud Receiver", version="2.0.0", lifespan=lifespan)


@app.get("/api/cloud/health")
def health():
    return read_health("cloud-receiver")


@app.get("/event")
def events():
    return read_events()


@app.post("/api/cloud/clock", dependencies=[Depends(require_token)])
def clock_ping(ping: ClockPing, x_lamport_clock: int = Header(ge=1)):
    record_event(
        "terima",
        seq=ping.seq,
        from_service="edge-api",
        from_lamport=x_lamport_clock,
    )
    reply_lamport = record_event("kirim", seq=ping.seq, send_to="edge-api")
    return JSONResponse(
        {"status": "OK", "seq": ping.seq},
        headers={"X-Lamport-Clock": str(reply_lamport)},
    )


@app.post("/api/cloud/votes", status_code=201, dependencies=[Depends(require_token)])
def receive_vote(ballot: BallotPayload, x_lamport_clock: int | None = Header(default=None, ge=1)):
    voter_id = normalize_voter_id(ballot.voter_id)
    choices = list(dict.fromkeys(choice.strip().upper() for choice in ballot.choices))
    if not choices or not set(choices).issubset(VALID_OPTIONS):
        raise HTTPException(status_code=400, detail="Pilihan kandidat tidak valid.")
    if ballot.transaction_id.version != 4:
        raise HTTPException(status_code=400, detail="transaction_id harus UUIDv4.")
    tx_id = str(ballot.transaction_id)
    if x_lamport_clock is not None:
        record_event(
            "terima",
            seq=ballot.edge_seq,
            from_service="edge-api",
            from_lamport=x_lamport_clock,
        )

    try:
        with db() as conn, write_tx(conn):
            duplicate_tx = conn.execute("SELECT 1 FROM cloud_ballots WHERE transaction_id=?", (tx_id,)).fetchone()
            if duplicate_tx:
                audit(f"DUPLICATE_TRANSACTION tx={tx_id}")
                status = "ALREADY_RECORDED"
            else:
                status = "ACCEPTED"
            if not duplicate_tx and conn.execute("SELECT 1 FROM cloud_settings WHERE key='poll_open' AND value='1'").fetchone() is None:
                raise HTTPException(status_code=403, detail="Pemungutan suara sudah ditutup.")
            if not duplicate_tx and conn.execute("SELECT 1 FROM cloud_ballots WHERE voter_id=?", (voter_id,)).fetchone():
                audit(f"REJECTED_DUPLICATE_VOTER voter={voter_id} tx={tx_id}")
                raise HTTPException(status_code=409, detail=f"Pemilih {voter_id} sudah menyerahkan suara.")
            if not duplicate_tx:
                conn.execute(
                    "INSERT INTO cloud_ballots(transaction_id,voter_id,choices_json,timestamp_edge,edge_seq,received_at) VALUES(?,?,?,?,?,?)",
                    (tx_id, voter_id, json.dumps(choices), ballot.timestamp_edge, ballot.edge_seq, datetime.now(timezone.utc).isoformat()),
                )
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail=f"Pemilih {voter_id} sudah menyerahkan suara.")
    if status == "ACCEPTED":
        audit(f"ACCEPTED tx={tx_id} voter={voter_id} choices={','.join(choices)}")
    headers = {}
    if x_lamport_clock is not None:
        reply_lamport = record_event("kirim", seq=ballot.edge_seq, send_to="edge-api")
        headers["X-Lamport-Clock"] = str(reply_lamport)
    return JSONResponse(
        {"status": status, "transaction_id": tx_id},
        status_code=200 if status == "ALREADY_RECORDED" else 201,
        headers=headers,
    )
