"""Service 2 di Laptop B: PAPAN HASIL. Menghitung rekap dan menampilkannya."""
import json
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.templating import Jinja2Templates
from starlette.requests import Request

from cloud_common import VALID_OPTIONS, audit, db, initialize_db, read_health, write_tx


@asynccontextmanager
async def lifespan(_app: FastAPI):
    initialize_db()
    yield


app = FastAPI(title="PilihKarya Cloud Board", version="2.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("EDGE_ORIGINS", "*").split(","), allow_methods=["GET", "POST"], allow_headers=["Content-Type"])
templates = Jinja2Templates(directory=str(Path(__file__).parent / "templates"))


@app.get("/papan")
def results_board(request: Request):
    return templates.TemplateResponse(request=request, name="papan.html")


@app.get("/api/cloud/health")
def health():
    return read_health("cloud-board")


@app.get("/api/cloud/results")
def results():
    with db() as conn:
        rows = conn.execute("SELECT choices_json FROM cloud_ballots").fetchall()
        poll_open = conn.execute("SELECT value FROM cloud_settings WHERE key='poll_open'").fetchone()[0] == "1"
    scores = {option: 0 for option in sorted(VALID_OPTIONS)}
    for row in rows:
        for option in json.loads(row["choices_json"]):
            scores[option] += 1
    return {"poll_open": poll_open, "total_ballots": len(rows), "total_approvals": sum(scores.values()), "scores": scores}


@app.get("/api/cloud/ballots")
def ballots():
    with db() as conn:
        rows = conn.execute("SELECT transaction_id, voter_id, choices_json, edge_seq, received_at FROM cloud_ballots ORDER BY received_at DESC").fetchall()
    return [{"transaction_id": r["transaction_id"], "voter_id": r["voter_id"], "choices": json.loads(r["choices_json"]), "edge_seq": r["edge_seq"], "received_at": r["received_at"]} for r in rows]


@app.post("/api/cloud/toggle-poll")
def toggle_poll():
    with db() as conn, write_tx(conn):
        current = conn.execute("SELECT value FROM cloud_settings WHERE key='poll_open'").fetchone()[0]
        updated = "0" if current == "1" else "1"
        conn.execute("UPDATE cloud_settings SET value=? WHERE key='poll_open'", (updated,))
    audit(f"POLL_{'OPENED' if updated == '1' else 'CLOSED'}")
    return {"poll_open": updated == "1"}
