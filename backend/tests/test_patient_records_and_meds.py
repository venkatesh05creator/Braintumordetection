import pytest


async def _register_and_login(client, email, password, full_name, role):
    reg = await client.post("/api/auth/register", json={
        "email": email,
        "password": password,
        "full_name": full_name,
        "role": role,
    })
    assert reg.status_code == 201, reg.text
    login = await client.post("/api/auth/login", json={
        "email": email,
        "password": password,
    })
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]
    me = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    return token, me.json()


@pytest.mark.asyncio
async def test_patient_self_history_meds_and_documents(client):
    doc_token, doc = await _register_and_login(client, "dr.recs@test.com", "SecurePass1", "Dr. Recs", "doctor")
    other_token, _ = await _register_and_login(client, "dr.otherrecs@test.com", "SecurePass1", "Dr. Other", "doctor")
    pat_token, pat = await _register_and_login(client, "pat.recs@test.com", "SecurePass1", "Recs Patient", "patient")
    patient_id = pat["patient_id"]

    # Connect patient -> doctor
    req = await client.post(
        f"/api/patients/connections/request?doctor_id={doc['id']}",
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert req.status_code == 200
    req_id = req.json()["request_id"]
    acc = await client.post(
        f"/api/patients/connections/requests/{req_id}/respond",
        json={"status": "accepted"},
        headers={"Authorization": f"Bearer {doc_token}"},
    )
    assert acc.status_code == 200

    # 1. Patient updates own personal details, condition summary & history (risk_level should be ignored)
    self_upd = await client.patch(
        f"/api/patients/{patient_id}/self-history",
        json={
            "phone": "+91 9876543210",
            "date_of_birth": "1990-05-12",
            "blood_group": "O+",
            "emergency_contact_name": "Anita",
            "emergency_contact_phone": "+91 9876500000",
            "condition_summary": "Recurring morning headaches for 3 months",
            "known_conditions": "Hypertension",
            "allergies": "Penicillin",
            "past_medical_history": "Appendectomy 2016",
            "family_history": "Diabetes",
            "risk_level": "low",  # should be ignored by PatientSelfHistoryUpdate
        },
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert self_upd.status_code == 200, self_upd.text

    # 2. Patient adds an active medication and marks it stopped with reason
    med_res = await client.post(
        f"/api/patients/{patient_id}/medications",
        json={
            "name": "Levetiracetam",
            "dosage": "500mg",
            "frequency": "Twice daily",
            "status": "active",
            "prescribed_for": "Seizure prophylaxis",
        },
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert med_res.status_code == 201, med_res.text
    med_id = med_res.json()["id"]
    assert med_res.json()["added_by_role"] == "patient"

    med_upd = await client.patch(
        f"/api/patients/{patient_id}/medications/{med_id}",
        json={"status": "stopped", "stopped_reason": "Mild dizziness"},
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert med_upd.status_code == 200
    assert med_upd.json()["status"] == "stopped"
    assert med_upd.json()["stopped_reason"] == "Mild dizziness"

    # 3. Patient uploads a valid PDF document
    pdf_bytes = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"
    doc_up = await client.post(
        f"/api/patients/{patient_id}/documents",
        files={"file": ("old_rx.pdf", pdf_bytes, "application/pdf")},
        data={"title": "Previous Prescription", "category": "prescription", "notes": "Oct 2026"},
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert doc_up.status_code == 201, doc_up.text
    doc_id = doc_up.json()["id"]
    assert doc_up.json()["uploaded_by_role"] == "patient"

    # Disallowed file type is rejected
    bad_up = await client.post(
        f"/api/patients/{patient_id}/documents",
        files={"file": ("virus.exe", b"MZ...", "application/octet-stream")},
        data={"title": "Bad", "category": "other"},
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert bad_up.status_code == 400

    # 4. Connected doctor sees EVERYTHING in /history
    hist = await client.get(f"/api/patients/{patient_id}/history", headers={"Authorization": f"Bearer {doc_token}"})
    assert hist.status_code == 200
    h = hist.json()
    assert h["patient"]["blood_group"] == "O+"
    assert h["patient"]["condition_summary"] == "Recurring morning headaches for 3 months"
    assert h["patient"]["emergency_contact_name"] == "Anita"
    assert h["patient"]["risk_level"] == "unknown"  # patient could not overwrite clinical risk_level
    assert h["counts"]["medications"] == 1
    assert h["counts"]["documents"] == 1
    assert any(t["record_type"] == "medication" for t in h["timeline"])
    assert any(t["record_type"] == "document" for t in h["timeline"])

    # Unrelated doctor gets 403
    unauth = await client.get(f"/api/patients/{patient_id}/medications", headers={"Authorization": f"Bearer {other_token}"})
    assert unauth.status_code == 403

    # 5. Cleanup delete works
    del_doc = await client.delete(f"/api/patients/{patient_id}/documents/{doc_id}", headers={"Authorization": f"Bearer {pat_token}"})
    assert del_doc.status_code == 200
    del_med = await client.delete(f"/api/patients/{patient_id}/medications/{med_id}", headers={"Authorization": f"Bearer {doc_token}"})
    assert del_med.status_code == 200
