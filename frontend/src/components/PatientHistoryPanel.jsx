import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  FileText,
  History,
  Loader2,
  Mail,
  Phone,
  Pill,
  Save,
  Search,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import { patientsAPI, reportsAPI } from '../api/client';
import MedicationsSection from './MedicationsSection';
import PatientDocumentsSection from './PatientDocumentsSection';

const RISK_BADGE_MAP = {
  critical: 'badge-critical',
  high: 'badge-high',
  medium: 'badge-medium',
  low: 'badge-low',
  unknown: 'badge-unknown',
};

const TYPE_META = {
  scan: { label: 'MRI Scan', color: '#0d9488', bg: 'rgba(13, 148, 136, 0.14)', Icon: Brain },
  report: { label: 'Report', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.14)', Icon: FileText },
  symptom: { label: 'Symptoms', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.14)', Icon: Activity },
  appointment: { label: 'Appointment', color: '#22c55e', bg: 'rgba(34, 197, 94, 0.14)', Icon: Calendar },
  alert: { label: 'Alert', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.14)', Icon: AlertTriangle },
  medication: { label: 'Medication', color: '#0ea5e9', bg: 'rgba(14, 165, 233, 0.14)', Icon: Pill },
  document: { label: 'Document', color: '#14b8a6', bg: 'rgba(20, 184, 166, 0.14)', Icon: FileText },
};

const FILTERS = [
  { id: 'all', label: 'All Records' },
  { id: 'scan', label: 'MRI Scans' },
  { id: 'report', label: 'Reports' },
  { id: 'medication', label: 'Medications' },
  { id: 'document', label: 'Documents' },
  { id: 'symptom', label: 'Symptoms' },
  { id: 'appointment', label: 'Appointments' },
  { id: 'alert', label: 'Alerts' },
];

const fmtDate = (iso) => {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

export default function PatientHistoryPanel({ patientId, onJumpToScan, onPatientUpdated }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Editable medical history & demographics
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState(null);
  const [downloadingReportId, setDownloadingReportId] = useState(null);
  const [form, setForm] = useState({
    phone: '',
    medical_id: '',
    date_of_birth: '',
    blood_group: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    tumor_type: '',
    tumor_stage: '',
    risk_level: 'unknown',
    condition_summary: '',
    known_conditions: '',
    allergies: '',
    current_medications: '',
    past_medical_history: '',
    family_history: '',
  });

  const loadHistory = async () => {
    if (!patientId) return;
    setLoading(true);
    setError('');
    try {
      const res = await patientsAPI.getHistory(patientId);
      setData(res.data);
      const p = res.data.patient || {};
      setForm({
        phone: p.phone || '',
        medical_id: p.medical_id || '',
        date_of_birth: p.date_of_birth || '',
        blood_group: p.blood_group || '',
        emergency_contact_name: p.emergency_contact_name || '',
        emergency_contact_phone: p.emergency_contact_phone || '',
        tumor_type: p.tumor_type || '',
        tumor_stage: p.tumor_stage || '',
        risk_level: p.risk_level || 'unknown',
        condition_summary: p.condition_summary || '',
        known_conditions: p.known_conditions || '',
        allergies: p.allergies || '',
        current_medications: p.current_medications || '',
        past_medical_history: p.past_medical_history || '',
        family_history: p.family_history || '',
      });
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load patient history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [patientId]);

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    try {
      const payload = {
        phone: form.phone.trim() || null,
        medical_id: form.medical_id.trim() || null,
        date_of_birth: form.date_of_birth || null,
        blood_group: form.blood_group.trim() || null,
        emergency_contact_name: form.emergency_contact_name.trim() || null,
        emergency_contact_phone: form.emergency_contact_phone.trim() || null,
        tumor_type: form.tumor_type.trim() || null,
        tumor_stage: form.tumor_stage.trim() || null,
        risk_level: form.risk_level || 'unknown',
        condition_summary: form.condition_summary.trim() || null,
        known_conditions: form.known_conditions.trim() || null,
        allergies: form.allergies.trim() || null,
        current_medications: form.current_medications.trim() || null,
        past_medical_history: form.past_medical_history.trim() || null,
        family_history: form.family_history.trim() || null,
      };
      await patientsAPI.update(patientId, payload);
      setSaveMsg({ type: 'success', text: 'Patient history updated successfully.' });
      setEditing(false);
      await loadHistory();
      if (onPatientUpdated) onPatientUpdated(payload);
    } catch (err) {
      setSaveMsg({
        type: 'error',
        text: err.response?.data?.detail || 'Failed to save patient history.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async (reportId) => {
    setDownloadingReportId(reportId);
    try {
      const res = await reportsAPI.downloadPdf(reportId, 'doctor');
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `clinical_report_${reportId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setSaveMsg({
        type: 'error',
        text: err.response?.data?.detail || 'Could not download report PDF.',
      });
    } finally {
      setDownloadingReportId(null);
    }
  };

  const filteredTimeline = useMemo(() => {
    const items = data?.timeline || [];
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter !== 'all' && item.record_type !== filter) return false;
      if (!q) return true;
      return (
        item.title?.toLowerCase().includes(q) ||
        item.summary?.toLowerCase().includes(q) ||
        item.record_type?.toLowerCase().includes(q)
      );
    });
  }, [data, filter, search]);

  if (loading) {
    return (
      <div className="glass-card" style={{ padding: '2.5rem', textAlign: 'center' }}>
        <Loader2 className="animate-spin" size={24} style={{ margin: '0 auto', color: '#0d9488' }} />
        <p style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          Loading complete patient history...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="glass-card" style={{ padding: '1.5rem', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#ef4444' }}>
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  const patient = data?.patient || {};
  const counts = data?.counts || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Demographics & Summary Header */}
      <div className="glass-card" style={{ padding: '1.25rem 1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <div style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: 'rgba(13, 148, 136, 0.16)',
              border: '1px solid rgba(13, 148, 136, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#0d9488',
              fontWeight: 700,
              fontSize: '1.1rem',
              flexShrink: 0,
            }}>
              <User size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>{patient.full_name}</h3>
                <span className={`badge ${RISK_BADGE_MAP[patient.risk_level] || 'badge-unknown'}`}>
                  {(patient.risk_level || 'unknown').toUpperCase()}
                </span>
                {patient.medical_id && (
                  <span className="badge badge-cyan">MRN: {patient.medical_id}</span>
                )}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', marginTop: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                {patient.email && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Mail size={13} /> {patient.email}
                  </span>
                )}
                {patient.phone && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Phone size={13} /> {patient.phone}
                  </span>
                )}
                <span>DOB: {patient.date_of_birth || 'Not provided'}</span>
                <span>Blood Group: {patient.blood_group || 'Not set'}</span>
                {patient.emergency_contact_name && (
                  <span>Emergency: {patient.emergency_contact_name}{patient.emergency_contact_phone ? ` (${patient.emergency_contact_phone})` : ''}</span>
                )}
                <span>Tumor: {patient.tumor_type || 'Not analyzed'}{patient.tumor_stage ? ` (${patient.tumor_stage})` : ''}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            className={editing ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm'}
            onClick={() => setEditing((prev) => !prev)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            {editing ? <X size={14} /> : <Edit3 size={14} />}
            {editing ? 'Cancel Edit' : 'Edit History & Details'}
          </button>
        </div>

        {/* Summary Counters */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
          gap: '0.75rem',
          marginTop: '1.15rem',
        }}>
          {[
            { label: 'MRI Scans', value: counts.scans || 0, color: '#0d9488' },
            { label: 'Reports', value: counts.reports || 0, color: '#38bdf8' },
            { label: 'Symptom Logs', value: counts.symptom_logs || 0, color: '#f59e0b' },
            { label: 'Appointments', value: counts.appointments || 0, color: '#22c55e' },
            { label: 'Alerts', value: counts.alerts || 0, color: '#ef4444' },
          ].map((stat) => (
            <div key={stat.label} style={{
              padding: '0.7rem 0.85rem',
              borderRadius: 10,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--border-subtle)',
            }}>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: stat.color }}>{stat.value}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{stat.label}</div>
            </div>
          ))}
        </div>

        {saveMsg && (
          <div style={{
            marginTop: '0.85rem',
            padding: '0.6rem 0.85rem',
            borderRadius: 8,
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: saveMsg.type === 'success' ? 'rgba(34, 197, 94, 0.12)' : 'rgba(239, 68, 68, 0.12)',
            color: saveMsg.type === 'success' ? '#22c55e' : '#ef4444',
            border: `1px solid ${saveMsg.type === 'success' ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
          }}>
            {saveMsg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
            <span>{saveMsg.text}</span>
          </div>
        )}
      </div>

      {/* Structured Medical History (View or Edit) */}
      <div className="glass-card" style={{ padding: '1.25rem 1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '1rem' }}>
          <ClipboardList size={18} color="#0d9488" />
          <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Medical History &amp; Background</h4>
        </div>

        {editing ? (
          <form onSubmit={handleSaveDetails} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
              <div>
                <label className="form-label">Medical Record ID (MRN)</label>
                <input className="form-input" value={form.medical_id} onChange={(e) => setForm({ ...form, medical_id: e.target.value })} placeholder="e.g. MRN-2026-0142" />
              </div>
              <div>
                <label className="form-label">Phone</label>
                <input className="form-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+1 555 0100" />
              </div>
              <div>
                <label className="form-label">Date of Birth</label>
                <input type="date" className="form-input" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} />
              </div>
              <div>
                <label className="form-label">Blood Group</label>
                <input className="form-input" value={form.blood_group} onChange={(e) => setForm({ ...form, blood_group: e.target.value })} placeholder="e.g. O+" />
              </div>
              <div>
                <label className="form-label">Emergency Contact Name</label>
                <input className="form-input" value={form.emergency_contact_name} onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })} />
              </div>
              <div>
                <label className="form-label">Emergency Contact Phone</label>
                <input className="form-input" value={form.emergency_contact_phone} onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })} />
              </div>
              <div>
                <label className="form-label">Risk Level</label>
                <select className="form-input" value={form.risk_level} onChange={(e) => setForm({ ...form, risk_level: e.target.value })}>
                  <option value="unknown">Unknown</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div>
                <label className="form-label">Tumor Type</label>
                <input className="form-input" value={form.tumor_type} onChange={(e) => setForm({ ...form, tumor_type: e.target.value })} placeholder="e.g. glioma, meningioma" />
              </div>
              <div>
                <label className="form-label">Tumor Stage / Grade</label>
                <input className="form-input" value={form.tumor_stage} onChange={(e) => setForm({ ...form, tumor_stage: e.target.value })} placeholder="e.g. Grade II" />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
              <div>
                <label className="form-label">Condition Summary</label>
                <textarea className="form-input" rows={2} value={form.condition_summary} onChange={(e) => setForm({ ...form, condition_summary: e.target.value })} placeholder="Patient condition summary" />
              </div>
              <div>
                <label className="form-label">Other Known Conditions</label>
                <textarea className="form-input" rows={2} value={form.known_conditions} onChange={(e) => setForm({ ...form, known_conditions: e.target.value })} placeholder="Diabetes, hypertension, epilepsy..." />
              </div>
              <div>
                <label className="form-label">Allergies</label>
                <textarea className="form-input" rows={2} value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="Drug or contrast allergies (e.g. Gadolinium, Penicillin)" />
              </div>
              <div>
                <label className="form-label">Current Medications</label>
                <textarea className="form-input" rows={2} value={form.current_medications} onChange={(e) => setForm({ ...form, current_medications: e.target.value })} placeholder="Active prescriptions and dosages" />
              </div>
              <div>
                <label className="form-label">Past Medical &amp; Surgical History</label>
                <textarea className="form-input" rows={2} value={form.past_medical_history} onChange={(e) => setForm({ ...form, past_medical_history: e.target.value })} placeholder="Prior surgeries, radiation, chemotherapy, diagnoses" />
              </div>
              <div>
                <label className="form-label">Family History</label>
                <textarea className="form-input" rows={2} value={form.family_history} onChange={(e) => setForm({ ...form, family_history: e.target.value })} placeholder="Relevant neurological or oncology family history" />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Save size={14} /> {saving ? 'Saving...' : 'Save History'}
              </button>
            </div>
          </form>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
            {[
              { label: 'Allergies', value: patient.allergies, warn: Boolean(patient.allergies) },
              { label: 'Condition Summary (Patient)', value: patient.condition_summary },
              { label: 'Other Known Conditions', value: patient.known_conditions },
              { label: 'Quick Medication Notes', value: patient.current_medications },
              { label: 'Past Medical / Surgical History', value: patient.past_medical_history },
              { label: 'Family History', value: patient.family_history },
            ].map((field) => (
              <div key={field.label} style={{
                padding: '0.85rem',
                borderRadius: 10,
                background: field.warn ? 'rgba(239, 68, 68, 0.06)' : 'rgba(255,255,255,0.025)',
                border: `1px solid ${field.warn ? 'rgba(239, 68, 68, 0.28)' : 'var(--border-subtle)'}`,
              }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 600, color: field.warn ? '#ef4444' : 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
                  {field.warn && <ShieldAlert size={13} />}
                  {field.label}
                </div>
                <div style={{ fontSize: '0.84rem', color: field.value ? 'var(--text-primary)' : 'var(--text-muted)', whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                  {field.value || 'Not recorded'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Unified Chronological Timeline */}
      <MedicationsSection
        patientId={patientId}
        initialMedications={data?.medications || []}
        onChanged={() => loadHistory()}
      />

      <PatientDocumentsSection
        patientId={patientId}
        initialDocuments={data?.documents || []}
        onChanged={() => loadHistory()}
      />

      <div className="glass-card" style={{ padding: '1.25rem 1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <History size={18} color="#0d9488" />
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Previous Records Timeline</h4>
            <span className="badge badge-cyan">{filteredTimeline.length}</span>
          </div>

          <div style={{ position: 'relative', minWidth: 200 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              className="form-input"
              style={{ paddingLeft: '2rem', fontSize: '0.82rem', paddingTop: '0.45rem', paddingBottom: '0.45rem' }}
              placeholder="Search records..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Filter Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '1.1rem' }}>
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                style={{
                  padding: '0.35rem 0.75rem',
                  borderRadius: 999,
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: active ? '1px solid #0d9488' : '1px solid var(--border-subtle)',
                  background: active ? 'rgba(13, 148, 136, 0.16)' : 'rgba(255,255,255,0.03)',
                  color: active ? '#0d9488' : 'var(--text-secondary)',
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {/* Timeline Rows */}
        {filteredTimeline.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            No previous records match the selected filter.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {filteredTimeline.map((item) => {
              const meta = TYPE_META[item.record_type] || TYPE_META.scan;
              const Icon = meta.Icon;
              return (
                <div
                  key={`${item.record_type}-${item.id}`}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '1rem',
                    padding: '0.85rem 1rem',
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.025)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', flex: 1, minWidth: 0 }}>
                    <div style={{
                      width: 34,
                      height: 34,
                      borderRadius: 8,
                      background: meta.bg,
                      color: meta.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      marginTop: 2,
                    }}>
                      <Icon size={16} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>{item.title}</span>
                        <span style={{
                          fontSize: '0.68rem',
                          fontWeight: 600,
                          padding: '0.12rem 0.45rem',
                          borderRadius: 999,
                          background: meta.bg,
                          color: meta.color,
                          textTransform: 'uppercase',
                        }}>
                          {meta.label}
                        </span>
                      </div>
                      <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                        {item.summary}
                      </p>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>
                        {fmtDate(item.timestamp)}
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0 }}>
                    {item.record_type === 'scan' && onJumpToScan && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onJumpToScan(item.id)}
                      >
                        Open Scan
                      </button>
                    )}
                    {item.record_type === 'report' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={downloadingReportId === item.id}
                        onClick={() => handleDownloadPdf(item.id)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                      >
                        <Download size={13} />
                        {downloadingReportId === item.id ? 'Downloading...' : 'PDF'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
