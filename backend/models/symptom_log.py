"""Daily symptom log ORM model."""

from __future__ import annotations

from datetime import date, datetime
from typing import Optional

from sqlalchemy import CheckConstraint, Date, DateTime, Float, ForeignKey, Integer, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database import Base


# Canonical clinical weights (total = 9.6) used for composite 0-100 severity index.
# Seizures and motor weakness carry higher weight as markers of acute neurological compromise.
SYMPTOM_WEIGHTS: dict[str, float] = {
    "headache": 1.0,
    "seizures": 2.0,
    "vision_changes": 1.5,
    "nausea": 0.8,
    "motor_weakness": 2.0,
    "cognitive_changes": 1.5,
    "fatigue": 0.8,
}
TOTAL_SYMPTOM_WEIGHT: float = round(sum(SYMPTOM_WEIGHTS.values()), 4)  # 9.6


class SymptomLog(Base):
    __tablename__ = "symptom_logs"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(
        ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Date of the log entry (one per day per patient)
    log_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)

    # ── Neurological Symptoms (0–10 scale each) ───────────────────────────────
    headache: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    seizures: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    vision_changes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    nausea: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    motor_weakness: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    cognitive_changes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    fatigue: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Computed aggregate score (0–100, calculated in application layer)
    severity_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    # Optional free-text notes from patient
    patient_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    # ── Constraints ───────────────────────────────────────────────────────────
    __table_args__ = (
        CheckConstraint("headache BETWEEN 0 AND 10", name="ck_headache_range"),
        CheckConstraint("seizures BETWEEN 0 AND 10", name="ck_seizures_range"),
        CheckConstraint("vision_changes BETWEEN 0 AND 10", name="ck_vision_range"),
        CheckConstraint("nausea BETWEEN 0 AND 10", name="ck_nausea_range"),
        CheckConstraint("motor_weakness BETWEEN 0 AND 10", name="ck_motor_range"),
        CheckConstraint("cognitive_changes BETWEEN 0 AND 10", name="ck_cognitive_range"),
        CheckConstraint("fatigue BETWEEN 0 AND 10", name="ck_fatigue_range"),
    )

    # ── Relationships ─────────────────────────────────────────────────────────
    patient: Mapped["Patient"] = relationship("Patient", back_populates="symptom_logs")

    @property
    def computed_severity(self) -> float:
        """
        Weighted severity score (0-100).
        Formula: sum(value * weight) / (TOTAL_SYMPTOM_WEIGHT * 10) * 100
        """
        raw = sum(getattr(self, key, 0) * weight for key, weight in SYMPTOM_WEIGHTS.items())
        return round((raw / (TOTAL_SYMPTOM_WEIGHT * 10)) * 100, 2)

    def contribution_breakdown(self) -> dict[str, float]:
        """Return each symptom's percentage-point contribution to severity_score."""
        denom = TOTAL_SYMPTOM_WEIGHT * 10
        return {
            key: round((getattr(self, key, 0) * weight / denom) * 100, 2)
            for key, weight in SYMPTOM_WEIGHTS.items()
        }

    def has_acute_flag(self) -> bool:
        """True if any high-weight neurological symptom (seizures or motor weakness) is >= 7/10."""
        return (self.seizures or 0) >= 7 or (self.motor_weakness or 0) >= 7

    def __repr__(self) -> str:
        return f"<SymptomLog id={self.id} patient={self.patient_id} date={self.log_date} score={self.severity_score}>"
