from collections import defaultdict
from datetime import datetime, timedelta, timezone
import json
import os

import requests
from fastapi import Depends, FastAPI, HTTPException, Request

from auth import authenticate_user, create_access_token, require_user
from db import (
    create_user,
    get_alerts_latest,
    get_alerts_since,
    get_latest,
    get_since,
    get_user_by_id,
    get_user_by_username,
    init_db,
    list_users,
    save_report,
    update_user,
)

app = FastAPI(title="Monitor API")


@app.on_event("startup")
def on_startup():
    init_db()


def _row_to_payload(row):
    if not row:
        return None

    try:
        payload = json.loads(row.payload_json)
        if not isinstance(payload, dict):
            payload = {}
    except Exception:
        payload = {}

    if getattr(row, "received_at", None):
        dt = row.received_at
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        payload["received_at"] = dt.isoformat()

    if getattr(row, "source", None) and "source" not in payload:
        payload["source"] = row.source

    return payload


def _require_admin(user: dict):
    if not user or user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Solo admin")
    return True


def _serialize_user(u):
    return {
        "id": u.id,
        "username": u.username,
        "role": u.role,
        "is_active": bool(u.is_active),
        "created_at": u.created_at.isoformat() if u.created_at else None,
    }


@app.get("/")
def root():
    return {"status": "Monitor API OK"}


@app.post("/report")
async def receive_report(req: Request):
    data = await req.json()
    data["received_at_local"] = datetime.now().astimezone().isoformat(timespec="seconds")
    save_report(data)
    return {"msg": "ok"}


@app.get("/report")
def get_report():
    row = get_latest()
    payload = _row_to_payload(row)
    if not payload:
        return {"msg": "no data yet"}
    return payload


@app.get("/history")
def history(hours: int = 24, user=Depends(require_user)):
    rows = get_since(hours)
    payloads = [_row_to_payload(r) for r in rows if r]
    return payloads[-500:]


@app.get("/history/temperature")
def history_temperature(hours: int = 24, user=Depends(require_user)):
    now_utc = datetime.now(timezone.utc)
    since_utc = now_utc - timedelta(hours=hours)

    rows = get_since(hours)
    buckets = defaultdict(list)

    for r in rows:
        payload = _row_to_payload(r)
        if not payload:
            continue

        ts_str = payload.get("received_at")
        sensors = payload.get("sensors") or {}
        temp = sensors.get("temperatura")

        if not ts_str or temp is None:
            continue

        try:
            ts = datetime.fromisoformat(ts_str)
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
        except Exception:
            continue

        if ts < since_utc:
            continue

        hour = ts.replace(minute=0, second=0, microsecond=0)
        try:
            buckets[hour].append(float(temp))
        except Exception:
            continue

    points = []
    for hour, values in sorted(buckets.items()):
        points.append(
            {
                "ts": hour.isoformat(),
                "avg": round(sum(values) / len(values), 2),
                "min": round(min(values), 2),
                "max": round(max(values), 2),
                "count": len(values),
            }
        )

    return {"from": since_utc.isoformat(), "to": now_utc.isoformat(), "points": points}


@app.post("/test-alert")
def test_alert():
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    chat_id = os.getenv("TELEGRAM_CHAT_ID")

    if not token or not chat_id:
        return {"msg": "missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID"}

    text = f"Prueba Monitor OK | {datetime.now(timezone.utc).isoformat(timespec='seconds')}Z"
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    r = requests.post(url, json={"chat_id": chat_id, "text": text}, timeout=15)

    return {"msg": "sent", "telegram_status": r.status_code}


@app.get("/alerts/latest")
def alerts_latest(limit: int = 50, user=Depends(require_user)):
    rows = get_alerts_latest(limit=limit)
    return {
        "items": [
            {
                "id": a.id,
                "created_at": a.created_at.isoformat() if a.created_at else None,
                "kind": a.kind,
                "name": a.name,
                "state": a.state,
                "source": a.source,
                "message": a.message,
                "sent_ok": bool(a.sent_ok),
                "extra": a.extra_json,
            }
            for a in rows
        ]
    }


@app.get("/alerts/since")
def alerts_since(since_id: int = 0, limit: int = 200, user=Depends(require_user)):
    rows = get_alerts_since(since_id=since_id, limit=limit)
    return {
        "items": [
            {
                "id": a.id,
                "created_at": a.created_at.isoformat() if a.created_at else None,
                "kind": a.kind,
                "name": a.name,
                "state": a.state,
                "source": a.source,
                "message": a.message,
                "sent_ok": bool(a.sent_ok),
                "extra": a.extra_json,
            }
            for a in rows
        ]
    }


@app.post("/auth/login")
async def login(payload: dict):
    username = payload.get("username")
    password = payload.get("password")
    if not username or not password:
        raise HTTPException(status_code=400, detail="Faltan credenciales")

    u = authenticate_user(username, password)
    if not u:
        raise HTTPException(status_code=401, detail="Credenciales invalidas")

    token = create_access_token(sub=u.username, role=u.role)
    return {"access_token": token, "token_type": "bearer", "role": u.role}


@app.get("/auth/me")
def me(user=Depends(require_user)):
    return user


@app.get("/admin/users")
def admin_list_users(limit: int = 200, user=Depends(require_user)):
    _require_admin(user)
    users = list_users(limit=limit)
    return {"items": [_serialize_user(u) for u in users]}


@app.post("/admin/users")
def admin_create_user(payload: dict, user=Depends(require_user)):
    _require_admin(user)

    username = (payload.get("username") or "").strip()
    password = payload.get("password") or ""
    role = (payload.get("role") or "viewer").strip()

    if not username or not password:
        raise HTTPException(status_code=400, detail="Falta username/password")
    if role not in ("admin", "viewer"):
        role = "viewer"

    if get_user_by_username(username):
        raise HTTPException(status_code=409, detail="Usuario ya existe")

    u = create_user(username, password, role)
    return {"ok": True, "item": _serialize_user(u)}


@app.patch("/admin/users/{user_id}")
def admin_update_user(user_id: int, payload: dict, user=Depends(require_user)):
    _require_admin(user)

    existing = get_user_by_id(user_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Usuario no existe")

    role = payload.get("role", None)
    is_active = payload.get("is_active", None)
    password = payload.get("password", None)

    if role is not None and role not in ("admin", "viewer"):
        role = "viewer"

    updated = update_user(
        user_id=user_id,
        role=role,
        is_active=is_active,
        password=password,
    )

    if not updated:
        raise HTTPException(status_code=404, detail="Usuario no existe")

    return {"ok": True, "item": _serialize_user(updated)}
