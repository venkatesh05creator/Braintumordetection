import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  HeartPulse,
  Loader2,
  Save,
  ShieldAlert,
  User,
} from 'lucide-react';
import { patientsAPI } from '../../api/client';
import useAuthStore from '../../store/authStore';
import MedicationsSection from '../../components/MedicationsSection';
import PatientDocumentsSection from '../../components/PatientDocumentsSection';

export default function MyHealthHistory() {
  const { user, fetchMe } = useAuthStore();
  const patientId = user?.patient_id;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [meds, setMeds] = useState([]);
  const [docs, setDocs] = useState([]);
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    date_of_birth: '',
    blood_group: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    condition_summary: '',
    known_conditions: '',
    allergies: '',
    current_medications: '',
    past_medical_history: '',
    family_history: '',
  });

  useEffect(() => {
    if (!patientId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    patientsAPI
      .getHistory(patientId)
      .then((res) => {
        const p = res.data?.patient || {};
        setForm({
          full_name: p.full_name || '',
          phone: p.phone || '',
          date_of_birth: p.date_of_birth || '',
          blood_group: p.blood_group || '',
          emergency_contact_name: p.emergency_contact_name || '',
          emergency_contact_phone: p.emergency_contact_phone || '',
          condition_summary: p.condition_summary || '',
          known_conditions: p.known_conditions || '',
          allergies: p.allergies || '',
          current_medications: p.current_medications || '',
          past_medical_history: p.past_medical_history || '',
          family_history: p.family_history || '',
        });
        setMeds(res.data?.medications || []);
        setDocs(res.data?.documents || []);
      })
      .catch(() => setMsg({ type: 'error', text: 'Failed to load your health history.' }))
      .finally(() => setLoading(false));
  }, [patientId]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!patientId) return;
    setSaving(true);
    setMsg(null);
    try {
      const payload = {
        full_name: form.full_name.trim() || undefined,
        phone: form.phone.trim() || null,
        date_of_birth: form.date_of_birth || null,
        blood_group: form.blood_group.trim() || null,
        emergency_contact_name: form.emergency_contact_name.trim() || null,
        emergency_contact_phone: form.emergency_contact_phone.trim() || null,
        condition_summary: form.condition_summary.trim() || null,
        known_conditions: form.known_conditions.trim() || null,
        allergies: form.allergies.trim() || null,
        current_medications: form.current_medications.trim() || null,
        past_medical_history: form.past_medical_history.trim() || null,
        family_history: form.family_history.trim() || null,
      };
      await patientsAPI.updateSelfHistory(patientId, payload);
      await fetchMe?.();
      setMsg({ type: 'success', text: 'Your health profile and history have been saved and shared with your doctor.' });
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Failed to save health history.' });
    } finally {
      setSaving(false);
    }
  };

  const completeness = useMemo(() => {
    const checks = [
      { label: 'Personal Details', done: Boolean(form.phone && form.date_of_birth && form.blood_group) },
      { label: 'Condition Overview', done: Boolean(form.condition_summary.trim()) },
      { label: 'Allergies', done: Boolean(form.allergies.trim()) },
      { label: 'Medications', done: meds.length > 0 || Boolean(form.current_medications.trim()) },
      { label: 'Documents', done: docs.length > 0 },
    ];
    const doneCount = checks.filter((c) => c.done).length;
    return { checks, pct: Math.round((doneCount / checks.length) * 100) };
  }, [form, meds, docs]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
        <Loader2 className="animate-spin" size={26} color="#0d9488" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
      {/* Header */}
      <div
        style={{
          background: 'var(--header-bg)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(13, 148, 136, 0.22)',
          borderRadius: 20,
          padding: '1.5rem 2rem',
          boxShadow: '0 0 40px rgba(13, 148, 136, 0.08), 4px 4px 20px rgba(0,0,0,0.4)',
        }}
      >
        <h1 style={{ fontSize: '1.75rem', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 10 }}>
          <HeartPulse size={26} color="var(--accent-cyan)" />
          <span className="text-gradient-cyan">My Health History</span>
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', margin: 0 }}>
          Keep your personal details, condition summary, allergies, previous medications, and prescriptions up to date for your doctor.
        </p>

        {/* Completeness Bar */}
        <div style={{ marginTop: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: 4 }}>
            <span>Profile Completeness</span>
            <strong style={{ color: '#2dd4bf' }}>{completeness.pct}%</strong>
          </div>
          <div style={{ height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
            <div style={{ width: `${completeness.pct}%`, height: '100%', background: '#0d9488', transition: 'width 0.3s ease' }} />
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem 1rem', marginTop: 6, fontSize: '0.72rem' }}>
            {completeness.checks.map((c) => (
              <span key={c.label} style={{ color: c.done ? '#10b981' : 'var(--text-muted)', fontWeight: c.done ? 600 : 400 }}>
                {c.done ? '✓ ' : '○ '}
                {c.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {msg && (
        <div
          style={{
            padding: '0.7rem 1rem',
            borderRadius: 10,
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: msg.type === 'success' ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
            border: `1px solid ${msg.type === 'success' ? 'rgba(16,185,129,0.35)' : 'rgba(239,68,68,0.35)'}`,
            color: msg.type === 'success' ? '#10b981' : '#ef4444',
          }}
        >
          {msg.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{msg.text}</span>
        </div>
      )}

      {/* Personal Details, Condition & Medical History Form */}
      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div className="glass-card" style={{ padding: '1.25rem 1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '0.9rem' }}>
            <User size={18} color="#0d9488" />
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Personal &amp; Emergency Details</h4>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.75rem' }}>
            <div>
              <label className="form-label">Full Name</label>
              <input className="form-input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </div>
            <div>
              <label className="form-label">Phone Number</label>
              <input className="form-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98765 43210" />
            </div>
            <div>
              <label className="form-label">Date of Birth</label>
              <input type="date" className="form-input" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} />
            </div>
            <div>
              <label className="form-label">Blood Group</label>
              <select className="form-input" value={form.blood_group} onChange={(e) => setForm({ ...form, blood_group: e.target.value })}>
                <option value="">Select</option>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                  <option key={bg} value={bg}>{bg}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label">Emergency Contact Name</label>
              <input className="form-input" value={form.emergency_contact_name} onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })} placeholder="Spouse, parent, or guardian" />
            </div>
            <div>
              <label className="form-label">Emergency Contact Phone</label>
              <input className="form-input" value={form.emergency_contact_phone} onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })} placeholder="Phone number" />
            </div>
          </div>
        </div>

        <div className="glass-card" style={{ padding: '1.25rem 1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '0.9rem' }}>
            <ClipboardList size={18} color="#0d9488" />
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>About My Condition &amp; Medical History</h4>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.85rem' }}>
            <div>
              <label className="form-label">Current Condition Summary (in your own words)</label>
              <textarea
                className="form-input"
                rows={3}
                value={form.condition_summary}
                onChange={(e) => setForm({ ...form, condition_summary: e.target.value })}
                placeholder="Describe when symptoms started, what you feel day-to-day, and any prior diagnosis..."
              />
            </div>
            <div>
              <label className="form-label">Other Known Conditions</label>
              <textarea
                className="form-input"
                rows={3}
                value={form.known_conditions}
                onChange={(e) => setForm({ ...form, known_conditions: e.target.value })}
                placeholder="e.g. Diabetes, Hypertension, Epilepsy, Asthma, Thyroid..."
              />
            </div>
            <div>
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 5, color: form.allergies ? '#f87171' : undefined }}>
                <ShieldAlert size={13} /> Allergies (Medications / Contrast / Food)
              </label>
              <textarea
                className="form-input"
                rows={2}
                value={form.allergies}
                onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                placeholder="e.g. Penicillin, MRI contrast dye, Sulfa drugs, or 'None known'"
              />
            </div>
            <div>
              <label className="form-label">Past Medical &amp; Surgical History</label>
              <textarea
                className="form-input"
                rows={2}
                value={form.past_medical_history}
                onChange={(e) => setForm({ ...form, past_medical_history: e.target.value })}
                placeholder="Prior surgeries, hospitalizations, radiation, biopsy, or injuries..."
              />
            </div>
            <div>
              <label className="form-label">Family History</label>
              <textarea
                className="form-input"
                rows={2}
                value={form.family_history}
                onChange={(e) => setForm({ ...form, family_history: e.target.value })}
                placeholder="Relevant neurological or oncology history in family..."
              />
            </div>
            <div>
              <label className="form-label">Quick Medication Summary (Optional)</label>
              <textarea
                className="form-input"
                rows={2}
                value={form.current_medications}
                onChange={(e) => setForm({ ...form, current_medications: e.target.value })}
                placeholder="Brief summary (use the Medications section below for full tracking)"
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#0d9488', color: '#fff' }}
            >
              <Save size={15} /> {saving ? 'Saving...' : 'Save Health Details'}
            </button>
          </div>
        </div>
      </form>

      {/* Structured Medications Ledger */}
      {patientId && (
        <MedicationsSection
          patientId={patientId}
          initialMedications={meds}
          onChanged={setMeds}
        />
      )}

      {/* Uploaded Prescriptions & Prior Records */}
      {patientId && (
        <PatientDocumentsSection
          patientId={patientId}
          initialDocuments={docs}
          onChanged={setDocs}
        />
      )}
    </div>
  );
}
