import json
import os
from datetime import datetime, timedelta, timezone

from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError(
        "Falta DATABASE_URL (PostgreSQL). Debes definirlo en systemd o en /etc/monitor/monitor.env"
    )

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
Base = declarative_base()


def utcnow():
    return datetime.now(timezone.utc)


# ----------------------------
# Reports
# ----------------------------
class Report(Base):
    __tablename__ = "reports"

    id = Column(Integer, primary_key=True, index=True)
    received_at = Column(DateTime(timezone=True), index=True, default=utcnow)
    source = Column(Text, nullable=True)
    payload_json = Column(Text, nullable=False)


def init_db():
    Base.metadata.create_all(bind=engine)


def save_report(payload: dict):
    db = SessionLocal()
    try:
        r = Report(
            received_at=utcnow(),
            source=payload.get("source"),
            payload_json=json.dumps(payload, ensure_ascii=False),
        )
        db.add(r)
        db.commit()
        db.refresh(r)
        return r.id
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def get_latest():
    db = SessionLocal()
    try:
        return db.query(Report).order_by(Report.id.desc()).first()
    finally:
        db.close()


def get_since(hours: int):
    db = SessionLocal()
    try:
        since = utcnow() - timedelta(hours=hours)
        return (
            db.query(Report)
            .filter(Report.received_at >= since)
            .order_by(Report.id.asc())
            .all()
        )
    finally:
        db.close()


# ----------------------------
# Alerts
# ----------------------------
class Alert(Base):
    __tablename__ = "alerts"

    id = Column(Integer, primary_key=True, index=True)
    created_at = Column(DateTime(timezone=True), index=True, default=utcnow)
    kind = Column(Text, nullable=False)
    name = Column(Text, nullable=False)
    state = Column(Text, nullable=False)
    source = Column(Text, nullable=True)
    message = Column(Text, nullable=False)
    chat_id = Column(Text, nullable=True)
    sent_ok = Column(Boolean, default=True)
    extra_json = Column(Text, nullable=True)


def save_alert(
    kind: str,
    name: str,
    state: str,
    message: str,
    source: str = None,
    chat_id: str = None,
    sent_ok: bool = True,
    extra: dict = None,
):
    db = SessionLocal()
    try:
        a = Alert(
            created_at=utcnow(),
            kind=kind,
            name=name,
            state=state,
            source=source,
            message=message,
            chat_id=str(chat_id) if chat_id is not None else None,
            sent_ok=bool(sent_ok),
            extra_json=json.dumps(extra, ensure_ascii=False) if extra else None,
        )
        db.add(a)
        db.commit()
        db.refresh(a)
        return a.id
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def get_alerts_latest(limit: int = 50):
    db = SessionLocal()
    try:
        return db.query(Alert).order_by(Alert.id.desc()).limit(int(limit)).all()
    finally:
        db.close()


def get_alerts_since(since_id: int, limit: int = 200):
    db = SessionLocal()
    try:
        return (
            db.query(Alert)
            .filter(Alert.id > int(since_id))
            .order_by(Alert.id.asc())
            .limit(int(limit))
            .all()
        )
    finally:
        db.close()


# ----------------------------
# Users (Auth)
# ----------------------------
try:
    from passlib.context import CryptContext
except Exception as e:
    raise RuntimeError(
        "No se pudo importar passlib. Instala: pip install 'bcrypt==4.0.1' 'passlib[bcrypt]==1.7.4'"
    ) from e

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, index=True, nullable=False)
    password_hash = Column(Text, nullable=False)
    role = Column(String(16), nullable=False, default="viewer")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), index=True, default=utcnow)


def _normalize_password(p: str) -> str:
    if p is None:
        return ""
    if not isinstance(p, str):
        p = str(p)

    b = p.encode("utf-8")
    if len(b) <= 72:
        return p
    return b[:72].decode("utf-8", errors="ignore")


def hash_password(password: str) -> str:
    password = _normalize_password(password)
    return pwd_context.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    password = _normalize_password(password)
    return pwd_context.verify(password, password_hash)


def get_user_by_username(username: str):
    db = SessionLocal()
    try:
        return db.query(User).filter(User.username == username).first()
    finally:
        db.close()


def get_user_by_id(user_id: int):
    db = SessionLocal()
    try:
        return db.query(User).filter(User.id == int(user_id)).first()
    finally:
        db.close()


def list_users(limit: int = 200):
    db = SessionLocal()
    try:
        return db.query(User).order_by(User.id.asc()).limit(int(limit)).all()
    finally:
        db.close()


def create_user(username: str, password: str, role: str = "viewer"):
    if role not in ("admin", "viewer"):
        role = "viewer"

    db = SessionLocal()
    try:
        u = User(
            username=username,
            password_hash=hash_password(password),
            role=role,
            is_active=True,
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        return u
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def update_user(user_id: int, role: str = None, is_active: bool = None, password: str = None):
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == int(user_id)).first()
        if not u:
            return None

        if role is not None:
            u.role = role if role in ("admin", "viewer") else "viewer"
        if is_active is not None:
            u.is_active = bool(is_active)
        if password is not None and str(password).strip():
            u.password_hash = hash_password(password)

        db.add(u)
        db.commit()
        db.refresh(u)
        return u
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
