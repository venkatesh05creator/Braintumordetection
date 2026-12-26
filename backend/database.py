"""
Async database engine and session factory.

Supports:
  - SQLite + aiosqlite  (local development, zero setup)
  - PostgreSQL + asyncpg (Supabase production, free tier)

The correct driver is selected automatically based on DATABASE_URL prefix.
Includes resilient fallback to ensure high availability on hosting platforms.
"""

from __future__ import annotations

import logging
from typing import AsyncGenerator, Optional

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import StaticPool

from config import settings

logger = logging.getLogger(__name__)


# ── Engine ────────────────────────────────────────────────────────────────────

def _normalize_db_url(url: str) -> str:
    url = (url or "").strip()
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+asyncpg://", 1)
    if url.startswith("postgresql://") and not url.startswith("postgresql+"):
        return url.replace("postgresql://", "postgresql+asyncpg://", 1)
    if url.startswith("sqlite://") and not url.startswith("sqlite+"):
        return url.replace("sqlite://", "sqlite+aiosqlite://", 1)
    return url


def _build_engine(target_url: Optional[str] = None):
    db_url = _normalize_db_url(target_url or settings.DATABASE_URL)
    kwargs = {
        "url": db_url,
        "echo": settings.DEBUG,
    }
    # SQLite needs special pool settings to work in async context
    if "sqlite" in db_url:
        kwargs.update(
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
    return create_async_engine(**kwargs)


engine = _build_engine()

# ── Session factory ───────────────────────────────────────────────────────────

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
    autocommit=False,
)


# ── Base class for all ORM models ─────────────────────────────────────────────

class Base(DeclarativeBase):
    pass


# ── Dependency ────────────────────────────────────────────────────────────────

async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """
    FastAPI dependency that provides a database session per request.
    Automatically rolls back on exception and closes when done.
    """
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


# ── Schema initialization ─────────────────────────────────────────────────────

async def init_db() -> None:
    """Create all tables. Called once on app startup with resilient fallback."""
    global engine, AsyncSessionLocal
    from sqlalchemy import text

    is_fallback = False
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    except (OSError, Exception) as exc:
        logger.warning(
            "⚠️ Could not connect to primary DATABASE_URL (%s): %s. "
            "Falling back to local SQLite to ensure the platform starts and serves requests.",
            settings.DATABASE_URL, exc
        )
        fallback_url = "sqlite+aiosqlite:///./brain_tumor.db"
        engine = _build_engine(fallback_url)
        AsyncSessionLocal.configure(bind=engine)
        is_fallback = True
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

    # Ensure existing doctors are verified if verification requirement is disabled
    if not settings.REQUIRE_DOCTOR_VERIFICATION:
        try:
            async with engine.begin() as conn:
                if settings.is_sqlite or is_fallback:
                    await conn.execute(text("UPDATE users SET is_verified = 1 WHERE role = 'doctor' OR role = 'DOCTOR'"))
                else:
                    await conn.execute(text("UPDATE users SET is_verified = TRUE WHERE role = 'DOCTOR'"))
        except Exception:
            pass

    # Automatically apply migrations for SQLite
    if settings.is_sqlite or is_fallback:
        async with engine.begin() as conn:
            # Add new columns to scans table
            for col in ["gradcam_glioma_url", "gradcam_meningioma_url", "gradcam_pituitary_url"]:
                try:
                    await conn.execute(text(f"ALTER TABLE scans ADD COLUMN {col} VARCHAR(1024)"))
                except Exception:
                    pass
            try:
                await conn.execute(text("ALTER TABLE scans ADD COLUMN tumor_burden_pct FLOAT"))
            except Exception:
                pass
            # 3D volumetry columns (DICOM / NIfTI uploads)
            for col in [
                "tumor_volume_cm3 FLOAT",
                "brain_volume_cm3 FLOAT",
                "volume_method VARCHAR(32)",
                "voxel_spacing VARCHAR(50)",
                "volume_slices INTEGER",
            ]:
                try:
                    await conn.execute(text(f"ALTER TABLE scans ADD COLUMN {col}"))
                except Exception:
                    pass

            # Calibration ledger columns (doctor verdicts on reviewed scans)
            for col in [
                "doctor_verdict VARCHAR(20)",
                "doctor_verdict_at DATETIME",
                "doctor_verdict_note TEXT",
            ]:
                try:
                    await conn.execute(text(f"ALTER TABLE scans ADD COLUMN {col}"))
                except Exception:
                    pass

            # Add new columns to messages table
            try:
                await conn.execute(text("ALTER TABLE messages ADD COLUMN image_url VARCHAR(1024)"))
            except Exception:
                pass

            # Structured medical history columns on patients table
            for col in [
                "blood_group VARCHAR(10)",
                "emergency_contact_name VARCHAR(255)",
                "emergency_contact_phone VARCHAR(30)",
                "condition_summary TEXT",
                "known_conditions TEXT",
                "allergies TEXT",
                "current_medications TEXT",
                "past_medical_history TEXT",
                "family_history TEXT",
            ]:
                try:
                    await conn.execute(text(f"ALTER TABLE patients ADD COLUMN {col}"))
                except Exception:
                    pass
    else:
        # Safe additive migrations for PostgreSQL / Supabase
        async with engine.begin() as conn:
            for col in [
                "blood_group VARCHAR(10)",
                "emergency_contact_name VARCHAR(255)",
                "emergency_contact_phone VARCHAR(30)",
                "condition_summary TEXT",
                "known_conditions TEXT",
                "allergies TEXT",
                "current_medications TEXT",
                "past_medical_history TEXT",
                "family_history TEXT",
            ]:
                try:
                    await conn.execute(text(f"ALTER TABLE patients ADD COLUMN IF NOT EXISTS {col}"))
                except Exception:
                    pass
