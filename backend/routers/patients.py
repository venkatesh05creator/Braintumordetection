"""Patients router — doctor-facing CRUD for patient management."""

from datetime import date
from typing import Optional

from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from database import get_db
from models import (
    Alert,
    Appointment,
    ConnectionRequest,
    Patient,
    PatientDocument,
    PatientMedication,
    Report,
    Scan,
    SymptomLog,
    User,
    UserRole,
)
from models.patient import RiskLevel
from utils.auth_deps import get_current_user, require_doctor
from utils.emailer import fire_and_forget, send_connection_accepted, send_connection_invitation, send_connection_request
from utils.file_storage import upload_document, validate_document

router = APIRouter()


class PatientUpdate(BaseModel):
    doctor_id: Optional[int] = None
    full_name: Optional[str] = None
    date_of_birth: Optional[date] = None
    phone: Optional[str] = None
    medical_id: Optional[str] = None
    blood_group: Optional[str] = None
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None
    tumor_type: Optional[str] = None
    tumor_stage: Optional[str] = None
    risk_level: Optional[RiskLevel] = None
    clinical_notes: Optional[str] = None
    condition_summary: Optional[str] = None
    known_conditions: Optional[str] = None
    allergies: Optional[str] = None
    current_medications: Optional[str] = None
    past_medical_history: Optional[str] = None
    family_history: Optional[str] = None


class PatientSelfHistoryUpdate(BaseModel):
    full_name: Optional[str] = None
    date_of_birth: Optional[date] = None
    phone: Optional[str] = None
    blood_group: Optional[str] = None
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None
    condition_summary: Optional[str] = None
    known_conditions: Optional[str] = None
    allergies: Optional[str] = None
    current_medications: Optional[str] = None
    past_medical_history: Optional[str] = None
    family_history: Optional[str] = None


class MedicationCreate(BaseModel):
    name: str
    dosage: Optional[str] = None
    frequency: Optional[str] = None
    route: Optional[str] = None
    status: str = "active"  # active | stopped | completed
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    prescribed_for: Optional[str] = None
    stopped_reason: Optional[str] = None
    prescriber_name: Optional[str] = None
    notes: Optional[str] = None


class MedicationUpdate(BaseModel):
    name: Optional[str] = None
    dosage: Optional[str] = None
    frequency: Optional[str] = None
    route: Optional[str] = None
    status: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    prescribed_for: Optional[str] = None
    stopped_reason: Optional[str] = None
    prescriber_name: Optional[str] = None
    notes: Optional[str] = None


VALID_MED_STATUSES = {"active", "stopped", "completed"}
VALID_DOC_CATEGORIES = {"prescription", "lab_report", "discharge_summary", "prior_report", "other"}


def _serialize_med(m: PatientMedication) -> dict:
    return {
        "id": m.id,
        "patient_id": m.patient_id,
        "name": m.name,
        "dosage": m.dosage,
        "frequency": m.frequency,
        "route": m.route,
        "status": m.status,
        "start_date": m.start_date.isoformat() if m.start_date else None,
        "end_date": m.end_date.isoformat() if m.end_date else None,
        "prescribed_for": m.prescribed_for,
        "stopped_reason": m.stopped_reason,
        "prescriber_name": m.prescriber_name,
        "added_by_role": m.added_by_role,
        "notes": m.notes,
        "created_at": m.created_at.isoformat(),
        "updated_at": m.updated_at.isoformat(),
    }


def _serialize_doc(d: PatientDocument) -> dict:
    return {
        "id": d.id,
        "patient_id": d.patient_id,
        "title": d.title,
        "category": d.category,
        "file_url": d.file_url,
        "file_name": d.file_name,
        "mime_type": d.mime_type,
        "file_size_bytes": d.file_size_bytes,
        "document_date": d.document_date.isoformat() if d.document_date else None,
        "notes": d.notes,
        "uploaded_by_role": d.uploaded_by_role,
        "created_at": d.created_at.isoformat(),
    }


async def _get_authorized_patient(
    db: AsyncSession, patient_id: int, current_user: User
) -> Patient:
    res = await db.execute(
        select(Patient)
        .options(selectinload(Patient.user))
        .where(Patient.id == patient_id)
    )
    patient = res.scalar_one_or_none()
    if patient is None:
        raise HTTPException(status_code=404, detail="Patient not found.")
    if current_user.role == UserRole.PATIENT and patient.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied.")
    if current_user.role == UserRole.DOCTOR and patient.doctor_id != current_user.id:
        raise HTTPException(status_code=403, detail="Patient not assigned to you.")
    return patient


@router.get("/", summary="List all patients (doctor view, risk-sorted)")
async def list_patients(
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    """Return all patients assigned to the current doctor, sorted by risk level."""
    risk_order = {
        RiskLevel.CRITICAL: 0,
        RiskLevel.HIGH: 1,
        RiskLevel.MEDIUM: 2,
        RiskLevel.LOW: 3,
        RiskLevel.UNKNOWN: 4,
    }
    result = await db.execute(
        select(Patient)
        .options(selectinload(Patient.user))
        .where(Patient.doctor_id == doctor.id)
    )
    patients = result.scalars().all()
    patients.sort(key=lambda p: risk_order.get(p.risk_level, 99))

    # Aggregate scan/report summaries per patient
    latest_burden: dict = {}
    last_scan_at: dict = {}
    scan_counts: dict = {}
    report_counts: dict = {}
    if patients:
        pids = [p.id for p in patients]
        scan_rows = (
            await db.execute(
                select(Scan.patient_id, Scan.tumor_burden_pct, Scan.created_at)
                .where(Scan.patient_id.in_(pids))
                .order_by(Scan.created_at.desc())
            )
        ).all()
        for pid, burden, created_at in scan_rows:
            scan_counts[pid] = scan_counts.get(pid, 0) + 1
            if pid not in last_scan_at and created_at is not None:
                last_scan_at[pid] = created_at.isoformat()
            if burden is not None:
                latest_burden.setdefault(pid, burden)

        report_rows = (
            await db.execute(
                select(Report.patient_id, func.count(Report.id))
                .where(Report.patient_id.in_(pids))
                .group_by(Report.patient_id)
            )
        ).all()
        for pid, cnt in report_rows:
            report_counts[pid] = cnt

    return [
        {
            "id": p.id,
            "user_id": p.user_id,
            "full_name": p.full_name,
            "email": p.user.email if p.user else None,
            "phone": p.phone,
            "medical_id": p.medical_id,
            "date_of_birth": p.date_of_birth.isoformat() if p.date_of_birth else None,
            "tumor_type": p.tumor_type,
            "tumor_stage": p.tumor_stage,
            "risk_level": p.risk_level,
            "clinical_notes": p.clinical_notes,
            "latest_burden_pct": latest_burden.get(p.id),
            "last_scan_date": last_scan_at.get(p.id),
            "total_scans": scan_counts.get(p.id, 0),
            "total_reports": report_counts.get(p.id, 0),
            "created_at": p.created_at.isoformat(),
        }
        for p in patients
    ]




# ── Connection Request Schemas ────────────────────────────────────────────────
class ConnectionRequestAction(BaseModel):
    status: str  # "accepted" or "declined"


class ConnectionInvite(BaseModel):
    email: str


class PatientConnectionRequestBody(BaseModel):
    doctor_id: Optional[int] = None
    doctor_email: Optional[str] = None


class DisconnectRequest(BaseModel):
    patient_id: Optional[int] = None


# ── Doctor List (Patient View) ────────────────────────────────────────────────
@router.get("/doctors", summary="List all doctors (for patient to connect)")
async def list_doctors(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return all registered doctors with specialty and assignment metadata."""
    result = await db.execute(select(User).where(User.role == UserRole.DOCTOR))
    doctors = result.scalars().all()

    assigned_doctor_id = None
    if current_user.role == UserRole.PATIENT:
        pat_res = await db.execute(select(Patient).where(Patient.user_id == current_user.id))
        pat = pat_res.scalar_one_or_none()
        if pat:
            assigned_doctor_id = pat.doctor_id

    return [
        {
            "id": d.id,
            "full_name": d.full_name,
            "email": d.email,
            "specialty": "Neuro-Oncology & Brain Tumor Review",
            "is_assigned": d.id == assigned_doctor_id,
        }
        for d in doctors
    ]


@router.get("/directory", summary="List all patients (for appointment scheduling and lookup)")
async def list_patient_directory(
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    """Return all registered patients for appointment scheduling."""
    result = await db.execute(
        select(Patient)
        .options(selectinload(Patient.user))
        .order_by(Patient.full_name.asc())
    )
    patients = result.scalars().all()
    return [
        {
            "id": p.id,
            "user_id": p.user_id,
            "full_name": p.full_name or (p.user.full_name if p.user else f"Patient #{p.id}"),
            "email": p.user.email if p.user else "",
            "risk_level": p.risk_level or "low",
            "tumor_type": p.tumor_type or "notumor",
            "is_connected": p.doctor_id == doctor.id,
        }
        for p in patients
    ]


# ── Patient sends connection request to doctor ───────────────────────────────
@router.post("/connections/request", summary="Patient sends connection request to doctor")
async def request_connection(
    doctor_id: Optional[int] = None,
    doctor_email: Optional[str] = None,
    body: Optional[PatientConnectionRequestBody] = Body(default=None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Send a connection request from the current patient to a doctor by ID or email."""
    if current_user.role != UserRole.PATIENT:
        raise HTTPException(status_code=403, detail="Only patients can send connection requests.")

    # Find the patient profile
    patient = current_user.patient_profile
    if patient is None:
        raise HTTPException(status_code=400, detail="Patient profile not found.")

    target_id = doctor_id if doctor_id is not None else (body.doctor_id if body else None)
    target_email = (doctor_email or (body.doctor_email if body else None) or "").strip()

    if target_id is None and not target_email:
        raise HTTPException(status_code=400, detail="Please provide a doctor ID or email address.")

    if target_id is not None:
        doc_res = await db.execute(
            select(User).where(and_(User.id == target_id, User.role == UserRole.DOCTOR))
        )
    else:
        doc_res = await db.execute(
            select(User).where(and_(func.lower(User.email) == target_email.lower(), User.role == UserRole.DOCTOR))
        )
    doctor_user = doc_res.scalar_one_or_none()
    if doctor_user is None:
        raise HTTPException(status_code=404, detail="Doctor account not found.")

    # Check if already assigned
    if patient.doctor_id == doctor_user.id:
        raise HTTPException(status_code=400, detail="Already connected to this doctor.")

    # Check if request already exists in either direction
    existing = await db.execute(
        select(ConnectionRequest).where(
            and_(
                ConnectionRequest.patient_id == patient.id,
                ConnectionRequest.doctor_id == doctor_user.id,
                ConnectionRequest.status == "pending",
            )
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="A connection request or invitation is already pending.")

    req = ConnectionRequest(
        patient_id=patient.id,
        doctor_id=doctor_user.id,
        sender_role="patient",
        status="pending",
    )
    db.add(req)
    await db.commit()

    # Email the doctor about the new request (non-blocking)
    fire_and_forget(send_connection_request(
        doctor_email=doctor_user.email,
        doctor_name=doctor_user.full_name,
        patient_name=patient.full_name,
    ))

    return {
        "message": f"Connection request sent to Dr. {doctor_user.full_name}.",
        "request_id": req.id,
        "doctor_id": doctor_user.id,
    }


# ── Doctor views incoming connection requests ───────────────────────────────
@router.get("/connections/incoming", summary="Doctor views incoming connection requests")
async def get_incoming_requests(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_doctor),
):
    """Retrieve all pending connection requests sent to the current doctor."""
    result = await db.execute(
        select(ConnectionRequest)
        .options(selectinload(ConnectionRequest.patient).selectinload(Patient.user))
        .where(
            and_(
                ConnectionRequest.doctor_id == current_user.id,
                ConnectionRequest.status == "pending",
                ConnectionRequest.sender_role == "patient"
            )
        )
        .order_by(ConnectionRequest.created_at.desc())
    )
    requests = result.scalars().all()
    return [
        {
            "id": r.id,
            "patient_id": r.patient_id,
            "patient_name": r.patient.full_name,
            "patient_email": r.patient.user.email if r.patient and r.patient.user else "",
            "risk_level": r.patient.risk_level if r.patient else "unknown",
            "tumor_type": r.patient.tumor_type if r.patient else None,
            "created_at": r.created_at.isoformat(),
        }
        for r in requests
    ]


# ── Doctor responds to connection request ─────────────────────────────────────
@router.post("/connections/requests/{request_id}/respond", summary="Doctor responds to connection request")
async def respond_to_request(
    request_id: int,
    action: ConnectionRequestAction,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_doctor),
):
    """Accept or decline a pending connection request."""
    if action.status not in ("accepted", "declined"):
        raise HTTPException(status_code=400, detail="Invalid status. Choose 'accepted' or 'declined'.")

    result = await db.execute(
        select(ConnectionRequest)
        .options(selectinload(ConnectionRequest.patient))
        .where(
            and_(
                ConnectionRequest.id == request_id,
                ConnectionRequest.doctor_id == current_user.id,
                ConnectionRequest.status == "pending"
            )
        )
    )
    req = result.scalar_one_or_none()
    if req is None:
        raise HTTPException(status_code=404, detail="Request not found or not pending.")

    req.status = action.status
    if action.status == "accepted":
        req.patient.doctor_id = current_user.id

    await db.commit()

    # Email the patient when their request is accepted (non-blocking)
    if action.status == "accepted":
        patient_email_result = await db.execute(
            select(User.email).where(User.id == req.patient.user_id)
        )
        patient_email = patient_email_result.scalar_one_or_none()
        if patient_email:
            fire_and_forget(send_connection_accepted(
                patient_email=patient_email,
                patient_name=req.patient.full_name,
                doctor_name=current_user.full_name,
            ))

    return {"message": f"Request {action.status} successfully."}


# ── Doctor invites patient by email ──────────────────────────────────────────
@router.post("/connections/invite", summary="Doctor sends connection request to patient by email")
async def invite_patient(
    invite: ConnectionInvite,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_doctor),
):
    """Doctor sends a connection invitation to a patient by searching their email."""
    # Find the patient by email
    user_result = await db.execute(
        select(User)
        .options(selectinload(User.patient_profile))
        .where(and_(User.email == invite.email, User.role == UserRole.PATIENT))
    )
    patient_user = user_result.scalar_one_or_none()
    if patient_user is None or patient_user.patient_profile is None:
        raise HTTPException(status_code=404, detail="Patient with this email address not found.")

    patient = patient_user.patient_profile
    if patient.doctor_id == current_user.id:
        raise HTTPException(status_code=400, detail="Patient is already connected to you.")

    # Check for existing request
    existing = await db.execute(
        select(ConnectionRequest).where(
            and_(
                ConnectionRequest.patient_id == patient.id,
                ConnectionRequest.doctor_id == current_user.id,
                ConnectionRequest.status == "pending",
            )
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="An invitation or request is already pending.")

    req = ConnectionRequest(
        patient_id=patient.id,
        doctor_id=current_user.id,
        sender_role="doctor",
        status="pending",
    )
    db.add(req)
    await db.commit()

    # Email the patient about the invitation (non-blocking)
    fire_and_forget(send_connection_invitation(
        patient_email=patient_user.email,
        patient_name=patient.full_name,
        doctor_name=current_user.full_name,
    ))

    return {"message": f"Connection invitation sent to {invite.email}."}


# ── Patient views pending invitations from doctors ───────────────────────────
@router.get("/connections/pending", summary="Patient views pending invitations from doctors")
async def get_pending_invitations(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve all pending invitations sent by doctors to this patient."""
    if current_user.role != UserRole.PATIENT:
        raise HTTPException(status_code=403, detail="Only patients can view invitations.")

    patient = current_user.patient_profile
    if patient is None:
        raise HTTPException(status_code=400, detail="Patient profile not found.")

    result = await db.execute(
        select(ConnectionRequest)
        .options(selectinload(ConnectionRequest.doctor))
        .where(
            and_(
                ConnectionRequest.patient_id == patient.id,
                ConnectionRequest.status == "pending",
                ConnectionRequest.sender_role == "doctor"
            )
        )
    )
    invitations = result.scalars().all()
    return [
        {
            "id": r.id,
            "doctor_id": r.doctor_id,
            "doctor_name": r.doctor.full_name,
            "doctor_email": r.doctor.email,
            "created_at": r.created_at.isoformat(),
        }
        for r in invitations
    ]


# ── Sent connection requests / invitations (both roles) ──────────────────────
@router.get("/connections/sent", summary="List outgoing pending connection requests or invitations")
async def get_sent_requests(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return outgoing pending requests sent by the current doctor or patient."""
    if current_user.role == UserRole.DOCTOR:
        result = await db.execute(
            select(ConnectionRequest)
            .options(selectinload(ConnectionRequest.patient).selectinload(Patient.user))
            .where(
                and_(
                    ConnectionRequest.doctor_id == current_user.id,
                    ConnectionRequest.sender_role == "doctor",
                    ConnectionRequest.status == "pending",
                )
            )
            .order_by(ConnectionRequest.created_at.desc())
        )
        rows = result.scalars().all()
        return [
            {
                "id": r.id,
                "patient_id": r.patient_id,
                "patient_name": r.patient.full_name,
                "patient_email": r.patient.user.email if r.patient and r.patient.user else "",
                "status": r.status,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]

    if current_user.role == UserRole.PATIENT:
        patient = current_user.patient_profile
        if patient is None:
            raise HTTPException(status_code=400, detail="Patient profile not found.")
        result = await db.execute(
            select(ConnectionRequest)
            .options(selectinload(ConnectionRequest.doctor))
            .where(
                and_(
                    ConnectionRequest.patient_id == patient.id,
                    ConnectionRequest.sender_role == "patient",
                    ConnectionRequest.status == "pending",
                )
            )
            .order_by(ConnectionRequest.created_at.desc())
        )
        rows = result.scalars().all()
        return [
            {
                "id": r.id,
                "doctor_id": r.doctor_id,
                "doctor_name": r.doctor.full_name,
                "doctor_email": r.doctor.email,
                "status": r.status,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]

    raise HTTPException(status_code=403, detail="Only doctors and patients have connection requests.")


# ── Cancel outgoing pending request/invitation ───────────────────────────────
@router.delete("/connections/{request_id}", summary="Cancel a pending invitation or connection request")
async def cancel_connection_request(
    request_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Allow the original sender (doctor or patient) to withdraw a pending request."""
    result = await db.execute(
        select(ConnectionRequest).where(ConnectionRequest.id == request_id)
    )
    req = result.scalar_one_or_none()
    if req is None or req.status != "pending":
        raise HTTPException(status_code=404, detail="Pending connection request not found.")

    if current_user.role == UserRole.DOCTOR:
        if req.sender_role != "doctor" or req.doctor_id != current_user.id:
            raise HTTPException(status_code=403, detail="You can only cancel invitations you sent.")
    elif current_user.role == UserRole.PATIENT:
        patient = current_user.patient_profile
        if patient is None or req.sender_role != "patient" or req.patient_id != patient.id:
            raise HTTPException(status_code=403, detail="You can only cancel requests you sent.")
    else:
        raise HTTPException(status_code=403, detail="Not authorized.")

    await db.delete(req)
    await db.commit()
    return {"message": "Connection request cancelled."}


# ── Disconnect patient and doctor ────────────────────────────────────────────
@router.post("/connections/disconnect", summary="Unlink a patient and doctor connection")
async def disconnect_connection(
    body: Optional[DisconnectRequest] = Body(default=None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Unlink the currently active patient-doctor relationship."""
    if current_user.role == UserRole.PATIENT:
        patient = current_user.patient_profile
        if patient is None:
            raise HTTPException(status_code=400, detail="Patient profile not found.")
        if patient.doctor_id is None:
            raise HTTPException(status_code=400, detail="You are not connected to any doctor.")
        patient.doctor_id = None
        await db.commit()
        return {"message": "Disconnected from doctor successfully."}

    if current_user.role in (UserRole.DOCTOR, UserRole.ADMIN):
        if body is None or body.patient_id is None:
            raise HTTPException(status_code=400, detail="patient_id is required.")
        result = await db.execute(select(Patient).where(Patient.id == body.patient_id))
        patient = result.scalar_one_or_none()
        if patient is None:
            raise HTTPException(status_code=404, detail="Patient not found.")
        if current_user.role == UserRole.DOCTOR and patient.doctor_id != current_user.id:
            raise HTTPException(status_code=403, detail="Patient is not assigned to you.")
        patient.doctor_id = None
        await db.commit()
        return {"message": "Patient disconnected successfully."}

    raise HTTPException(status_code=403, detail="Not authorized.")


# ── Patient responds to invitation ───────────────────────────────────────────
@router.post("/connections/pending/{request_id}/respond", summary="Patient responds to doctor's invitation")
async def respond_to_invitation(
    request_id: int,
    action: ConnectionRequestAction,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Accept or decline a pending doctor invitation."""
    if current_user.role != UserRole.PATIENT:
        raise HTTPException(status_code=403, detail="Only patients can respond to invitations.")

    if action.status not in ("accepted", "declined"):
        raise HTTPException(status_code=400, detail="Invalid status. Choose 'accepted' or 'declined'.")

    patient = current_user.patient_profile
    if patient is None:
        raise HTTPException(status_code=400, detail="Patient profile not found.")

    result = await db.execute(
        select(ConnectionRequest)
        .options(selectinload(ConnectionRequest.patient))
        .where(
            and_(
                ConnectionRequest.id == request_id,
                ConnectionRequest.patient_id == patient.id,
                ConnectionRequest.status == "pending"
            )
        )
    )
    req = result.scalar_one_or_none()
    if req is None:
        raise HTTPException(status_code=404, detail="Invitation not found or not pending.")

    req.status = action.status
    if action.status == "accepted":
        req.patient.doctor_id = req.doctor_id

    await db.commit()

    # Email the doctor when the patient accepts their invitation (non-blocking)
    if action.status == "accepted":
        doctor_info = await db.execute(
            select(User.email, User.full_name).where(User.id == req.doctor_id)
        )
        doctor_row = doctor_info.first()
        if doctor_row:
            fire_and_forget(send_connection_request(
                doctor_email=doctor_row.email,
                doctor_name=doctor_row.full_name,
                patient_name=req.patient.full_name,
            ))

    return {"message": f"Invitation {action.status} successfully."}


# ── Patient Profiles, History & Assignment ───────────────────────────────────
@router.get("/{patient_id}/history", summary="Get full clinical history and timeline for a patient")
async def get_patient_history(
    patient_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return full patient demographics, medical history, records, and unified chronological timeline."""
    result = await db.execute(
        select(Patient)
        .options(selectinload(Patient.user))
        .where(Patient.id == patient_id)
    )
    patient = result.scalar_one_or_none()
    if patient is None:
        raise HTTPException(status_code=404, detail="Patient not found.")

    if current_user.role == UserRole.PATIENT and patient.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied.")
    if current_user.role == UserRole.DOCTOR and patient.doctor_id != current_user.id:
        raise HTTPException(status_code=403, detail="Patient not assigned to you.")

    scans_res = await db.execute(
        select(Scan).where(Scan.patient_id == patient.id).order_by(Scan.created_at.desc())
    )
    scans = scans_res.scalars().all()

    reports_res = await db.execute(
        select(Report).where(Report.patient_id == patient.id).order_by(Report.created_at.desc())
    )
    reports = reports_res.scalars().all()

    symptoms_res = await db.execute(
        select(SymptomLog).where(SymptomLog.patient_id == patient.id).order_by(SymptomLog.log_date.desc())
    )
    symptoms = symptoms_res.scalars().all()

    appointments_res = await db.execute(
        select(Appointment)
        .options(selectinload(Appointment.doctor))
        .where(Appointment.patient_id == patient.id)
        .order_by(Appointment.scheduled_at.desc())
    )
    appointments = appointments_res.scalars().all()

    alerts_res = await db.execute(
        select(Alert).where(Alert.patient_id == patient.id).order_by(Alert.created_at.desc())
    )
    alerts = alerts_res.scalars().all()

    scan_items = [
        {
            "id": s.id,
            "status": s.status.value if hasattr(s.status, "value") else str(s.status),
            "final_classification": s.final_classification,
            "final_confidence": s.final_confidence,
            "agreement_level": s.agreement_level,
            "tumor_burden_pct": s.tumor_burden_pct,
            "tumor_volume_cm3": s.tumor_volume_cm3,
            "tumor_location": s.tumor_location,
            "doctor_verdict": s.doctor_verdict,
            "doctor_verdict_note": s.doctor_verdict_note,
            "original_image_url": s.original_image_url,
            "created_at": s.created_at.isoformat(),
        }
        for s in scans
    ]

    report_items = [
        {
            "id": r.id,
            "scan_id": r.scan_id,
            "summary": (r.content_doctor or r.content_patient or "")[:240],
            "generated_by": r.generated_by,
            "is_fallback": r.is_fallback,
            "created_at": r.created_at.isoformat(),
        }
        for r in reports
    ]

    symptom_items = [
        {
            "id": sym.id,
            "log_date": sym.log_date.isoformat(),
            "severity_score": sym.severity_score,
            "headache": sym.headache,
            "seizures": sym.seizures,
            "vision_changes": sym.vision_changes,
            "nausea": sym.nausea,
            "motor_weakness": sym.motor_weakness,
            "cognitive_changes": sym.cognitive_changes,
            "fatigue": sym.fatigue,
            "patient_notes": sym.patient_notes,
            "created_at": sym.created_at.isoformat(),
        }
        for sym in symptoms
    ]

    appointment_items = [
        {
            "id": a.id,
            "doctor_id": a.doctor_id,
            "doctor_name": a.doctor.full_name if a.doctor else "Specialist",
            "scheduled_at": a.scheduled_at.isoformat(),
            "duration_minutes": a.duration_minutes,
            "status": a.status,
            "appointment_type": a.appointment_type,
            "reason": a.reason,
            "clinical_notes": a.clinical_notes,
            "created_at": a.created_at.isoformat(),
        }
        for a in appointments
    ]

    alert_items = [
        {
            "id": al.id,
            "severity": al.severity.value if hasattr(al.severity, "value") else str(al.severity),
            "alert_type": al.alert_type.value if hasattr(al.alert_type, "value") else str(al.alert_type),
            "title": al.title,
            "message": al.message,
            "trigger_reason": al.trigger_reason,
            "is_acknowledged": al.is_acknowledged,
            "created_at": al.created_at.isoformat(),
        }
        for al in alerts
    ]

    # Build unified chronological timeline
    timeline = []
    for s in scan_items:
        label = s["final_classification"] or s["status"]
        conf_txt = f" ({round(s['final_confidence'] * 100)}%)" if s["final_confidence"] is not None else ""
        burden_txt = f"{s['tumor_burden_pct']:.1f}%" if s["tumor_burden_pct"] is not None else "n/a"
        timeline.append({
            "record_type": "scan",
            "id": s["id"],
            "timestamp": s["created_at"],
            "title": f"MRI Scan #{s['id']}: {label}{conf_txt}",
            "summary": f"Agreement: {s['agreement_level'] or 'n/a'} | Burden: {burden_txt}",
            "severity": s["doctor_verdict"] or s["status"],
            "meta": s,
        })
    for r in report_items:
        timeline.append({
            "record_type": "report",
            "id": r["id"],
            "timestamp": r["created_at"],
            "title": f"Clinical Report #{r['id']} (Scan #{r['scan_id']})",
            "summary": r["summary"] or "Clinical evaluation report generated.",
            "severity": "info",
            "meta": r,
        })
    for sym in symptom_items:
        sev = "high" if sym["severity_score"] >= 60 else "medium" if sym["severity_score"] >= 30 else "low"
        timeline.append({
            "record_type": "symptom",
            "id": sym["id"],
            "timestamp": sym["created_at"],
            "title": f"Symptom Log ({sym['log_date']}) - Score {sym['severity_score']}/100",
            "summary": sym["patient_notes"] or f"Headache {sym['headache']}/10, Seizures {sym['seizures']}/10, Vision {sym['vision_changes']}/10",
            "severity": sev,
            "meta": sym,
        })
    for a in appointment_items:
        timeline.append({
            "record_type": "appointment",
            "id": a["id"],
            "timestamp": a["scheduled_at"],
            "title": f"Appointment ({a['appointment_type'].replace('_', ' ')}) - {a['status'].title()}",
            "summary": a["reason"] or a["clinical_notes"] or f"With Dr. {a['doctor_name']}",
            "severity": a["status"],
            "meta": a,
        })
    for al in alert_items:
        timeline.append({
            "record_type": "alert",
            "id": al["id"],
            "timestamp": al.get("created_at"),
            "title": al["title"],
            "summary": al["message"],
            "severity": al["severity"],
            "meta": al,
        })

    meds_res = await db.execute(
        select(PatientMedication)
        .where(PatientMedication.patient_id == patient.id)
        .order_by(PatientMedication.created_at.desc())
    )
    medication_items = [_serialize_med(m) for m in meds_res.scalars().all()]

    docs_res = await db.execute(
        select(PatientDocument)
        .where(PatientDocument.patient_id == patient.id)
        .order_by(PatientDocument.created_at.desc())
    )
    document_items = [_serialize_doc(d) for d in docs_res.scalars().all()]

    for m in medication_items:
        med_title = f"Medication: {m['name']} ({m['dosage']})" if m["dosage"] else f"Medication: {m['name']}"
        timeline.append({
            "record_type": "medication",
            "id": m["id"],
            "timestamp": m["updated_at"] or m["created_at"],
            "title": med_title,
            "summary": f"Status: {m['status'].title()} | {m['frequency'] or 'No frequency specified'} | Added by {m['added_by_role']}",
            "severity": m["status"],
            "meta": m,
        })

    for d in document_items:
        timeline.append({
            "record_type": "document",
            "id": d["id"],
            "timestamp": d["created_at"],
            "title": f"Document: {d['title']}",
            "summary": f"{d['category'].replace('_', ' ').title()} | Uploaded by {d['uploaded_by_role']}",
            "severity": "info",
            "meta": d,
        })

    timeline.sort(key=lambda item: item["timestamp"] or "", reverse=True)

    return {
        "patient": {
            "id": patient.id,
            "user_id": patient.user_id,
            "full_name": patient.full_name,
            "email": patient.user.email if patient.user else None,
            "phone": patient.phone,
            "medical_id": patient.medical_id,
            "date_of_birth": patient.date_of_birth.isoformat() if patient.date_of_birth else None,
            "blood_group": patient.blood_group,
            "emergency_contact_name": patient.emergency_contact_name,
            "emergency_contact_phone": patient.emergency_contact_phone,
            "doctor_id": patient.doctor_id,
            "tumor_type": patient.tumor_type,
            "tumor_stage": patient.tumor_stage,
            "risk_level": patient.risk_level,
            "clinical_notes": patient.clinical_notes,
            "condition_summary": patient.condition_summary,
            "known_conditions": patient.known_conditions,
            "allergies": patient.allergies,
            "current_medications": patient.current_medications,
            "past_medical_history": patient.past_medical_history,
            "family_history": patient.family_history,
            "created_at": patient.created_at.isoformat(),
            "updated_at": patient.updated_at.isoformat(),
        },
        "counts": {
            "scans": len(scan_items),
            "reports": len(report_items),
            "symptom_logs": len(symptom_items),
            "appointments": len(appointment_items),
            "alerts": len(alert_items),
            "medications": len(medication_items),
            "documents": len(document_items),
        },
        "timeline": timeline,
        "scans": scan_items,
        "reports": report_items,
        "symptoms": symptom_items,
        "appointments": appointment_items,
        "alerts": alert_items,
        "medications": medication_items,
        "documents": document_items,
    }


@router.patch("/{patient_id}/self-history", summary="Update patient personal details, condition & history")
async def update_patient_self_history(
    patient_id: int,
    body: PatientSelfHistoryUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Allow owning patient or assigned doctor to update self-reported details & condition."""
    patient = await _get_authorized_patient(db, patient_id, current_user)
    updates = body.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(patient, field, value)
    if "full_name" in updates and updates["full_name"] and patient.user:
        patient.user.full_name = updates["full_name"]
    await db.commit()
    await db.refresh(patient)
    return {
        "message": "Health history updated successfully.",
        "patient": {
            "id": patient.id,
            "full_name": patient.full_name,
            "phone": patient.phone,
            "date_of_birth": patient.date_of_birth.isoformat() if patient.date_of_birth else None,
            "blood_group": patient.blood_group,
            "emergency_contact_name": patient.emergency_contact_name,
            "emergency_contact_phone": patient.emergency_contact_phone,
            "condition_summary": patient.condition_summary,
            "known_conditions": patient.known_conditions,
            "allergies": patient.allergies,
            "current_medications": patient.current_medications,
            "past_medical_history": patient.past_medical_history,
            "family_history": patient.family_history,
        },
    }


@router.get("/{patient_id}/medications", summary="List active and previous medications")
async def list_patient_medications(
    patient_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await _get_authorized_patient(db, patient_id, current_user)
    res = await db.execute(
        select(PatientMedication)
        .where(PatientMedication.patient_id == patient_id)
        .order_by(PatientMedication.status.asc(), PatientMedication.created_at.desc())
    )
    return [_serialize_med(m) for m in res.scalars().all()]


@router.post("/{patient_id}/medications", status_code=status.HTTP_201_CREATED, summary="Add a medication entry")
async def create_patient_medication(
    patient_id: int,
    body: MedicationCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await _get_authorized_patient(db, patient_id, current_user)
    med_status = (body.status or "active").lower().strip()
    if med_status not in VALID_MED_STATUSES:
        raise HTTPException(status_code=400, detail="Status must be 'active', 'stopped', or 'completed'.")
    role_val = current_user.role.value if hasattr(current_user.role, "value") else str(current_user.role)
    med = PatientMedication(
        patient_id=patient_id,
        name=body.name.strip(),
        dosage=body.dosage,
        frequency=body.frequency,
        route=body.route,
        status=med_status,
        start_date=body.start_date,
        end_date=body.end_date,
        prescribed_for=body.prescribed_for,
        stopped_reason=body.stopped_reason,
        prescriber_name=body.prescriber_name,
        added_by_role=role_val,
        notes=body.notes,
    )
    db.add(med)
    await db.commit()
    await db.refresh(med)
    return _serialize_med(med)


@router.patch("/{patient_id}/medications/{med_id}", summary="Update a medication entry")
async def update_patient_medication(
    patient_id: int,
    med_id: int,
    body: MedicationUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await _get_authorized_patient(db, patient_id, current_user)
    res = await db.execute(
        select(PatientMedication).where(
            and_(PatientMedication.id == med_id, PatientMedication.patient_id == patient_id)
        )
    )
    med = res.scalar_one_or_none()
    if med is None:
        raise HTTPException(status_code=404, detail="Medication not found.")
    updates = body.model_dump(exclude_unset=True)
    if "status" in updates and updates["status"] is not None:
        st = updates["status"].lower().strip()
        if st not in VALID_MED_STATUSES:
            raise HTTPException(status_code=400, detail="Status must be 'active', 'stopped', or 'completed'.")
        updates["status"] = st
    for field, value in updates.items():
        setattr(med, field, value)
    await db.commit()
    await db.refresh(med)
    return _serialize_med(med)


@router.delete("/{patient_id}/medications/{med_id}", summary="Delete a medication entry")
async def delete_patient_medication(
    patient_id: int,
    med_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await _get_authorized_patient(db, patient_id, current_user)
    res = await db.execute(
        select(PatientMedication).where(
            and_(PatientMedication.id == med_id, PatientMedication.patient_id == patient_id)
        )
    )
    med = res.scalar_one_or_none()
    if med is None:
        raise HTTPException(status_code=404, detail="Medication not found.")
    await db.delete(med)
    await db.commit()
    return {"message": "Medication deleted."}


@router.get("/{patient_id}/documents", summary="List uploaded patient medical documents")
async def list_patient_documents(
    patient_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await _get_authorized_patient(db, patient_id, current_user)
    res = await db.execute(
        select(PatientDocument)
        .where(PatientDocument.patient_id == patient_id)
        .order_by(PatientDocument.created_at.desc())
    )
    return [_serialize_doc(d) for d in res.scalars().all()]


@router.post("/{patient_id}/documents", status_code=status.HTTP_201_CREATED, summary="Upload a medical document or prescription")
async def upload_patient_document(
    patient_id: int,
    file: UploadFile = File(...),
    title: str = Form(...),
    category: str = Form("prescription"),
    document_date: Optional[str] = Form(None),
    notes: Optional[str] = Form(None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await _get_authorized_patient(db, patient_id, current_user)
    cat = (category or "other").lower().strip()
    if cat not in VALID_DOC_CATEGORIES:
        cat = "other"

    try:
        data, mime_type = await validate_document(file)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    file_url = await upload_document(
        data=data,
        mime_type=mime_type,
        original_filename=file.filename or "document",
        folder="patient_documents",
    )

    parsed_date = None
    if document_date:
        try:
            parsed_date = date.fromisoformat(document_date)
        except ValueError:
            parsed_date = None

    role_val = current_user.role.value if hasattr(current_user.role, "value") else str(current_user.role)
    doc = PatientDocument(
        patient_id=patient_id,
        title=title.strip() or (file.filename or "Medical Document"),
        category=cat,
        file_url=file_url,
        file_name=file.filename,
        mime_type=mime_type,
        file_size_bytes=len(data),
        document_date=parsed_date,
        notes=notes,
        uploaded_by_role=role_val,
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)
    return _serialize_doc(doc)


@router.delete("/{patient_id}/documents/{doc_id}", summary="Delete an uploaded patient document")
async def delete_patient_document(
    patient_id: int,
    doc_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await _get_authorized_patient(db, patient_id, current_user)
    res = await db.execute(
        select(PatientDocument).where(
            and_(PatientDocument.id == doc_id, PatientDocument.patient_id == patient_id)
        )
    )
    doc = res.scalar_one_or_none()
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    await db.delete(doc)
    await db.commit()
    return {"message": "Document deleted."}


@router.get("/{patient_id}", summary="Get a patient's full profile")
async def get_patient(
    patient_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Patient)
        .options(selectinload(Patient.user))
        .where(Patient.id == patient_id)
    )
    patient = result.scalar_one_or_none()
    if patient is None:
        raise HTTPException(status_code=404, detail="Patient not found.")

    # Access control
    if current_user.role.value == "patient" and patient.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied.")
    if current_user.role.value == "doctor" and patient.doctor_id != current_user.id:
        raise HTTPException(status_code=403, detail="Patient not assigned to you.")

    scans_cnt = (await db.execute(select(func.count(Scan.id)).where(Scan.patient_id == patient.id))).scalar() or 0
    reports_cnt = (await db.execute(select(func.count(Report.id)).where(Report.patient_id == patient.id))).scalar() or 0
    symptoms_cnt = (await db.execute(select(func.count(SymptomLog.id)).where(SymptomLog.patient_id == patient.id))).scalar() or 0
    appts_cnt = (await db.execute(select(func.count(Appointment.id)).where(Appointment.patient_id == patient.id))).scalar() or 0
    alerts_cnt = (await db.execute(select(func.count(Alert.id)).where(Alert.patient_id == patient.id))).scalar() or 0

    return {
        "id": patient.id,
        "user_id": patient.user_id,
        "full_name": patient.full_name,
        "email": patient.user.email if patient.user else None,
        "phone": patient.phone,
        "medical_id": patient.medical_id,
        "date_of_birth": patient.date_of_birth.isoformat() if patient.date_of_birth else None,
        "blood_group": patient.blood_group,
        "emergency_contact_name": patient.emergency_contact_name,
        "emergency_contact_phone": patient.emergency_contact_phone,
        "doctor_id": patient.doctor_id,
        "tumor_type": patient.tumor_type,
        "tumor_stage": patient.tumor_stage,
        "risk_level": patient.risk_level,
        "clinical_notes": patient.clinical_notes,
        "condition_summary": patient.condition_summary,
        "known_conditions": patient.known_conditions,
        "allergies": patient.allergies,
        "current_medications": patient.current_medications,
        "past_medical_history": patient.past_medical_history,
        "family_history": patient.family_history,
        "counts": {
            "scans": scans_cnt,
            "reports": reports_cnt,
            "symptom_logs": symptoms_cnt,
            "appointments": appts_cnt,
            "alerts": alerts_cnt,
        },
        "created_at": patient.created_at.isoformat(),
    }


@router.patch("/{patient_id}", summary="Update patient clinical details (doctor only)")
async def update_patient(
    patient_id: int,
    body: PatientUpdate,
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    result = await db.execute(select(Patient).where(Patient.id == patient_id))
    patient = result.scalar_one_or_none()
    if patient is None:
        raise HTTPException(status_code=404, detail="Patient not found.")

    update_data = body.model_dump(exclude_none=True)
    for field, value in update_data.items():
        setattr(patient, field, value)

    await db.commit()
    return {"message": "Patient updated successfully."}


@router.post("/{patient_id}/assign", summary="Assign patient to a doctor")
async def assign_patient(
    patient_id: int,
    doctor_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_doctor),
):
    """Assign a patient to a specific doctor (admin or self-assignment)."""
    result = await db.execute(select(Patient).where(Patient.id == patient_id))
    patient = result.scalar_one_or_none()
    if patient is None:
        raise HTTPException(status_code=404, detail="Patient not found.")

    patient.doctor_id = doctor_id
    await db.commit()
    return {"message": f"Patient {patient_id} assigned to doctor {doctor_id}."}
