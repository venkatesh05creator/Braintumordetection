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
async def test_patient_request_by_email_sent_and_cancel(client):
    doc_token, doc = await _register_and_login(client, "dr.emailconn@test.com", "SecurePass1", "Dr. Email", "doctor")
    pat_token, pat = await _register_and_login(client, "pat.emailconn@test.com", "SecurePass1", "Pat Email", "patient")

    # Patient sends request using doctor_email
    req_res = await client.post(
        "/api/patients/connections/request",
        json={"doctor_email": "dr.emailconn@test.com"},
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert req_res.status_code == 200, req_res.text
    req_id = req_res.json()["request_id"]

    # Patient sees it in /sent
    sent_res = await client.get("/api/patients/connections/sent", headers={"Authorization": f"Bearer {pat_token}"})
    assert sent_res.status_code == 200
    assert any(r["id"] == req_id and r["doctor_id"] == doc["id"] for r in sent_res.json())

    # Doctor sees it in /incoming with email
    inc_res = await client.get("/api/patients/connections/incoming", headers={"Authorization": f"Bearer {doc_token}"})
    assert inc_res.status_code == 200
    assert any(r["id"] == req_id and r["patient_email"] == "pat.emailconn@test.com" for r in inc_res.json())

    # Patient cancels outgoing request
    del_res = await client.delete(f"/api/patients/connections/{req_id}", headers={"Authorization": f"Bearer {pat_token}"})
    assert del_res.status_code == 200

    # No longer pending for either side
    sent_after = await client.get("/api/patients/connections/sent", headers={"Authorization": f"Bearer {pat_token}"})
    assert all(r["id"] != req_id for r in sent_after.json())
    inc_after = await client.get("/api/patients/connections/incoming", headers={"Authorization": f"Bearer {doc_token}"})
    assert all(r["id"] != req_id for r in inc_after.json())


@pytest.mark.asyncio
async def test_doctor_invite_sent_accept_disconnect_and_history(client):
    doc1_token, doc1 = await _register_and_login(client, "dr.hist1@test.com", "SecurePass1", "Dr. Hist One", "doctor")
    doc2_token, _ = await _register_and_login(client, "dr.hist2@test.com", "SecurePass1", "Dr. Hist Two", "doctor")
    pat_token, pat = await _register_and_login(client, "pat.hist@test.com", "SecurePass1", "History Patient", "patient")
    patient_id = pat["patient_id"]

    # Doctor invites patient by email
    inv = await client.post(
        "/api/patients/connections/invite",
        json={"email": "pat.hist@test.com"},
        headers={"Authorization": f"Bearer {doc1_token}"},
    )
    assert inv.status_code == 200

    # Doctor sees sent invitation
    doc_sent = await client.get("/api/patients/connections/sent", headers={"Authorization": f"Bearer {doc1_token}"})
    assert doc_sent.status_code == 200
    assert len(doc_sent.json()) == 1
    req_id = doc_sent.json()[0]["id"]

    # Patient accepts invitation
    acc = await client.post(
        f"/api/patients/connections/pending/{req_id}/respond",
        json={"status": "accepted"},
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert acc.status_code == 200

    # Doctor updates structured medical history
    upd = await client.patch(
        f"/api/patients/{patient_id}",
        json={
            "medical_id": "MRN-9001",
            "phone": "555-0199",
            "allergies": "Penicillin",
            "current_medications": "Levetiracetam 500mg BID",
            "past_medical_history": "Prior biopsy 2024",
            "family_history": "Maternal hypertension",
            "tumor_stage": "Grade II",
        },
        headers={"Authorization": f"Bearer {doc1_token}"},
    )
    assert upd.status_code == 200

    # Patient creates a symptom log so timeline has an entry
    sym = await client.post(
        "/api/symptoms/",
        json={
            "patient_id": patient_id,
            "log_date": "2026-12-20",
            "headache": 5,
            "seizures": 0,
            "vision_changes": 2,
            "nausea": 1,
            "motor_weakness": 0,
            "cognitive_changes": 1,
            "fatigue": 4,
            "patient_notes": "Mild morning headache",
        },
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert sym.status_code == 201, sym.text

    # Connected doctor can read full history
    hist = await client.get(f"/api/patients/{patient_id}/history", headers={"Authorization": f"Bearer {doc1_token}"})
    assert hist.status_code == 200, hist.text
    body = hist.json()
    assert body["patient"]["medical_id"] == "MRN-9001"
    assert body["patient"]["allergies"] == "Penicillin"
    assert body["patient"]["current_medications"] == "Levetiracetam 500mg BID"
    assert body["patient"]["email"] == "pat.hist@test.com"
    assert body["counts"]["symptom_logs"] == 1
    assert any(item["record_type"] == "symptom" for item in body["timeline"])

    # Unrelated doctor is forbidden
    unauth = await client.get(f"/api/patients/{patient_id}/history", headers={"Authorization": f"Bearer {doc2_token}"})
    assert unauth.status_code == 403

    # Patient disconnects from doctor
    disc = await client.post("/api/patients/connections/disconnect", headers={"Authorization": f"Bearer {pat_token}"})
    assert disc.status_code == 200

    # Previous doctor now gets 403 on history
    after = await client.get(f"/api/patients/{patient_id}/history", headers={"Authorization": f"Bearer {doc1_token}"})
    assert after.status_code == 403
