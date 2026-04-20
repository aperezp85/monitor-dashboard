import os
import time
import json
import requests
from datetime import datetime, timedelta

from db import save_alert

API_URL = os.getenv("ALERT_API_URL", "http://127.0.0.1:8000/report")

TOKEN = os.getenv("TELEGRAM_BOT_TOKEN")
CHAT_ID = os.getenv("TELEGRAM_CHAT_ID")

STATE_FILE = os.getenv("ALERT_STATE_FILE", "/opt/monitor/alert_state.json")
CHECK_INTERVAL = int(os.getenv("ALERT_INTERVAL_SEC", "30"))

# Reminder inteligente
REMIND_AFTER_MIN = int(os.getenv("ALERT_REMIND_AFTER_MIN", "30"))   # manda recordatorio si lleva > 30 min DOWN
REMIND_EVERY_MIN = int(os.getenv("ALERT_REMIND_EVERY_MIN", "60"))   # y luego cada 60 min

# Severidad
CRITICAL_SITES_DOWN = int(os.getenv("ALERT_CRITICAL_SITES_DOWN", "3"))  # 3+ sitios DOWN => CRITICO

def now_local():
    return datetime.now().astimezone()

def iso(dt: datetime):
    return dt.astimezone().isoformat(timespec="seconds")

def fmt_dur(seconds: int) -> str:
    seconds = max(0, int(seconds))
    d = seconds // 86400
    h = (seconds % 86400) // 3600
    m = (seconds % 3600) // 60
    s = seconds % 60
    if d > 0:
        return f"{d}d {h}h {m}m"
    if h > 0:
        return f"{h}h {m}m"
    if m > 0:
        return f"{m}m {s}s"
    return f"{s}s"

def load_state():
    """
    Estructura:
    {
      "seen": { "SITE:Coposa": {"ok": true/false, "fail_count": 0}, ... },
      "down_since": { "SITE:Coposa": "2026-...iso", "RPT:Coposa:RPT1": "..." },
      "last_reminder_at": { "SITE:Coposa": "iso", ... }
    }
    """
    base = {"seen": {}, "down_since": {}, "last_reminder_at": {}}
    try:
        with open(STATE_FILE, "r") as f:
            s = json.load(f)
        if not isinstance(s, dict):
            return base
        for k in base.keys():
            if k not in s or not isinstance(s.get(k), dict):
                s[k] = {}
        return s
    except Exception:
        return base

def save_state(state):
    tmp = STATE_FILE + ".tmp"
    with open(tmp, "w") as f:
        json.dump(state, f, indent=2, ensure_ascii=False)
    os.replace(tmp, STATE_FILE)

def send_telegram(text):
    if not TOKEN or not CHAT_ID:
        return False, 0
    url = f"https://api.telegram.org/bot{TOKEN}/sendMessage"
    try:
        r = requests.post(url, json={"chat_id": CHAT_ID, "text": text}, timeout=15)
        return (r.status_code == 200), r.status_code
    except Exception:
        return False, 0

def fetch_report():
    r = requests.get(API_URL, timeout=10)
    r.raise_for_status()
    return r.json()

def severity_for_sites_down(sites_down_count: int) -> str:
    if sites_down_count >= CRITICAL_SITES_DOWN:
        return "CRITICAL"
    if sites_down_count >= 1:
        return "WARNING"
    return "INFO"

def key_site(site: str) -> str:
    return f"SITE:{site}"

def key_rpt(site: str, rpt: str) -> str:
    return f"RPT:{site}:{rpt}"

def parse_iso(dt_str: str):
    try:
        return datetime.fromisoformat(dt_str)
    except Exception:
        return None

def main():
    print("🟢 Alerter iniciado |", iso(now_local()))
    state = load_state()

    while True:
        try:
            data = fetch_report()

            # Si API aún no tiene data
            if not isinstance(data, dict) or str(data.get("msg", "")).lower().startswith("no data"):
                time.sleep(CHECK_INTERVAL)
                continue

            source = data.get("source")

            sites = data.get("sites") or {}
            repeaters = data.get("repeaters") or {}

            # contar sitios DOWN para severidad global
            sites_down = [s for s, ok in sites.items() if not bool(ok)]
            sev = severity_for_sites_down(len(sites_down))

            # ---------------- SITES ----------------
            for site, ok in sites.items():
                ok = bool(ok)
                k = key_site(site)

                prev = state["seen"].get(k, {}).get("ok", None)

                # primera vez: setea
                if prev is None:
                    state["seen"][k] = {"ok": ok, "fail_count": 0}
                    if not ok:
                        state["down_since"][k] = iso(now_local())
                    continue

                # cambio estado
                if prev != ok:
                    if not ok:
                        # DOWN
                        state["down_since"][k] = iso(now_local())
                        text = f"🚨 [{sev}] SITE {site} DOWN"
                        sent_ok, tg_code = send_telegram(text)

                        save_alert(
                            kind="SITE",
                            name=site,
                            state="DOWN",
                            message=text,
                            source=source,
                            chat_id=CHAT_ID,
                            sent_ok=sent_ok,
                            extra={"telegram_status": tg_code, "severity": sev}
                        )
                    else:
                        # UP + duración
                        start_iso = state["down_since"].get(k)
                        dur_txt = ""
                        dur_sec = None
                        if start_iso:
                            start_dt = parse_iso(start_iso)
                            if start_dt:
                                dur_sec = int((now_local() - start_dt).total_seconds())
                                dur_txt = f" (DOWN {fmt_dur(dur_sec)})"

                        text = f"✅ [{sev}] SITE {site} UP{dur_txt}"
                        sent_ok, tg_code = send_telegram(text)

                        save_alert(
                            kind="SITE",
                            name=site,
                            state="UP",
                            message=text,
                            source=source,
                            chat_id=CHAT_ID,
                            sent_ok=sent_ok,
                            extra={"telegram_status": tg_code, "severity": sev, "down_seconds": dur_sec}
                        )

                        # limpia estados
                        state["down_since"].pop(k, None)
                        state["last_reminder_at"].pop(k, None)

                    state["seen"][k] = {"ok": ok, "fail_count": 0}

            # ---------------- REPEATERS ----------------
            for site, rpts in repeaters.items():
                if not isinstance(rpts, dict):
                    continue

                for rpt, ok in rpts.items():
                    ok = bool(ok)
                    k = key_rpt(site, rpt)

                    prev = state["seen"].get(k, {}).get("ok", None)

                    if prev is None:
                        state["seen"][k] = {"ok": ok, "fail_count": 0}
                        if not ok:
                            state["down_since"][k] = iso(now_local())
                        continue

                    if prev != ok:
                        name = f"{site}:{rpt}"
                        if not ok:
                            state["down_since"][k] = iso(now_local())
                            text = f"🚨 [{sev}] RPT {name} DOWN"
                            sent_ok, tg_code = send_telegram(text)

                            save_alert(
                                kind="RPT",
                                name=name,
                                state="DOWN",
                                message=text,
                                source=source,
                                chat_id=CHAT_ID,
                                sent_ok=sent_ok,
                                extra={"telegram_status": tg_code, "severity": sev}
                            )
                        else:
                            start_iso = state["down_since"].get(k)
                            dur_txt = ""
                            dur_sec = None
                            if start_iso:
                                start_dt = parse_iso(start_iso)
                                if start_dt:
                                    dur_sec = int((now_local() - start_dt).total_seconds())
                                    dur_txt = f" (DOWN {fmt_dur(dur_sec)})"

                            text = f"✅ [{sev}] RPT {name} UP{dur_txt}"
                            sent_ok, tg_code = send_telegram(text)

                            save_alert(
                                kind="RPT",
                                name=name,
                                state="UP",
                                message=text,
                                source=source,
                                chat_id=CHAT_ID,
                                sent_ok=sent_ok,
                                extra={"telegram_status": tg_code, "severity": sev, "down_seconds": dur_sec}
                            )

                            state["down_since"].pop(k, None)
                            state["last_reminder_at"].pop(k, None)

                        state["seen"][k] = {"ok": ok, "fail_count": 0}

            # ---------------- REMINDER INTELIGENTE ----------------
            # si algo sigue DOWN por > REMIND_AFTER_MIN, manda recordatorio
            remind_after = timedelta(minutes=REMIND_AFTER_MIN)
            remind_every = timedelta(minutes=REMIND_EVERY_MIN)

            for k, start_iso in list(state["down_since"].items()):
                start_dt = parse_iso(start_iso)
                if not start_dt:
                    continue

                elapsed = now_local() - start_dt
                if elapsed < remind_after:
                    continue

                last_r_iso = state["last_reminder_at"].get(k)
                if last_r_iso:
                    last_r_dt = parse_iso(last_r_iso)
                    if last_r_dt and (now_local() - last_r_dt) < remind_every:
                        continue

                # construir mensaje
                # k viene como "SITE:Coposa" o "RPT:Coposa:RPT1"
                if k.startswith("SITE:"):
                    name = k.split("SITE:", 1)[1]
                    text = f"⏱️ [{sev}] SITE {name} sigue DOWN (desde {fmt_dur(int(elapsed.total_seconds()))})"
                    kind = "SITE"
                    db_name = name
                else:
                    parts = k.split(":")
                    # RPT:site:rpt
                    site = parts[1] if len(parts) > 1 else "?"
                    rpt = parts[2] if len(parts) > 2 else "?"
                    db_name = f"{site}:{rpt}"
                    text = f"⏱️ [{sev}] RPT {db_name} sigue DOWN (desde {fmt_dur(int(elapsed.total_seconds()))})"
                    kind = "RPT"

                sent_ok, tg_code = send_telegram(text)

                save_alert(
                    kind=kind,
                    name=db_name,
                    state="DOWN",
                    message=text,
                    source=source,
                    chat_id=CHAT_ID,
                    sent_ok=sent_ok,
                    extra={"telegram_status": tg_code, "severity": sev, "reminder": True, "down_seconds": int(elapsed.total_seconds())}
                )

                state["last_reminder_at"][k] = iso(now_local())

            save_state(state)

        except Exception as e:
            print("Error en alerter:", e)

        time.sleep(CHECK_INTERVAL)

if __name__ == "__main__":
    main()