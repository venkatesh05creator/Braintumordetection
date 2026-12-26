from datetime import date, timedelta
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
async def test_symptom_contributions_acute_flag_and_edit_today(client):
    pat_token, pat = await _register_and_login(client, "sym.trans@test.com", "SecurePass1", "Sym Patient", "patient")
    other_token, _ = await _register_and_login(client, "sym.other@test.com", "SecurePass1", "Other Patient", "patient")
    patient_id = pat["patient_id"]

    # 1. Create today's log with Seizures = 10 only -> exact weighted 20.83% + acute_flag
    create_res = await client.post(
        "/api/symptoms/",
        json={
            "patient_id": patient_id,
            "log_date": date.today().isoformat(),
            "seizures": 10,
            "headache": 0,
            "vision_changes": 0,
            "nausea": 0,
            "motor_weakness": 0,
            "cognitive_changes": 0,
            "fatigue": 0,
            "patient_notes": "Initial test entry",
        },
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert create_res.status_code == 201, create_res.text
    data = create_res.json()
    log_id = data["log_id"]
    assert data["severity_score"] == 20.83
    assert data["contributions"]["seizures"] == 20.83
    assert data["total_weight"] == 9.6
    assert data["acute_flag"] is True

    # 2. Other patient cannot edit
    forbidden = await client.patch(
        f"/api/symptoms/{log_id}",
        json={"headache": 3},
        headers={"Authorization": f"Bearer {other_token}"},
    )
    assert forbidden.status_code == 403

    # 3. Owning patient can update today's log
    upd = await client.patch(
        f"/api/symptoms/{log_id}",
        json={"seizures": 0, "headache": 5, "fatigue": 4, "patient_notes": "Corrected entry"},
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert upd.status_code == 200, upd.text
    updated = upd.json()
    assert updated["acute_flag"] is False
    expected_sum = round(sum(updated["contributions"].values()), 2)
    assert abs(updated["severity_score"] - expected_sum) <= 0.05
    assert updated["log"]["patient_notes"] == "Corrected entry"

    # 4. Past-date log cannot be edited
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    past_res = await client.post(
        "/api/symptoms/",
        json={
            "patient_id": patient_id,
            "log_date": yesterday,
            "headache": 2,
        },
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert past_res.status_code == 201
    past_id = past_res.json()["log_id"]

    blocked = await client.patch(
        f"/api/symptoms/{past_id}",
        json={"headache": 8},
        headers={"Authorization": f"Bearer {pat_token}"},
    )
    assert blocked.status_code == 400
