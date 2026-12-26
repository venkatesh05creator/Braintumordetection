import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Loader2,
  Pill,
  Plus,
  StopCircle,
  Trash2,
  X,
} from 'lucide-react';
import { patientsAPI } from '../api/client';

const EMPTY_FORM = {
  name: '',
  dosage: '',
  frequency: '',
  route: 'Oral',
  status: 'active',
  start_date: '',
  end_date: '',
  prescribed_for: '',
  prescriber_name: '',
  stopped_reason: '',
  notes: '',
};

const STATUS_STYLE = {
  active: { label: 'Active', color: '#10b981', bg: 'rgba(16, 185, 129, 0.14)' },
  stopped: { label: 'Stopped', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.14)' },
  completed: { label: 'Completed', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.14)' },
};

export default function MedicationsSection({ patientId, initialMedications = null, onChanged }) {
  const [meds, setMeds] = useState(initialMedications || []);
  const [loading, setLoading] = useState(initialMedications === null);
  const [tab, setTab] = useState('active');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  const loadMeds = async () => {
    if (!patientId) return;
    setLoading(true);
    try {
      const res = await patientsAPI.listMedications(patientId);
      setMeds(res.data || []);
      if (onChanged) onChanged(res.data || []);
    } catch {
      // Keep current
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialMedications !== null) {
      setMeds(initialMedications);
      setLoading(false);
    } else {
      loadMeds();
    }
  }, [patientId, initialMedications]);

  const openAdd = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, status: tab === 'previous' ? 'stopped' : 'active' });
    setMsg(null);
    setShowForm(true);
  };

  const openEdit = (m) => {
    setEditingId(m.id);
    setForm({
      name: m.name || '',
      dosage: m.dosage || '',
      frequency: m.frequency || '',
      route: m.route || 'Oral',
      status: m.status || 'active',
      start_date: m.start_date || '',
      end_date: m.end_date || '',
      prescribed_for: m.prescribed_for || '',
      prescriber_name: m.prescriber_name || '',
      stopped_reason: m.stopped_reason || '',
      notes: m.notes || '',
    });
    setMsg(null);
    setShowForm(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    setMsg(null);
    try {
      const payload = {
        name: form.name.trim(),
        dosage: form.dosage.trim() || null,
        frequency: form.frequency.trim() || null,
        route: form.route.trim() || null,
        status: form.status,
        start_date: form.start_date || null,
        end_date: form.end_date || null,
        prescribed_for: form.prescribed_for.trim() || null,
        prescriber_name: form.prescriber_name.trim() || null,
        stopped_reason: form.stopped_reason.trim() || null,
        notes: form.notes.trim() || null,
      };
      if (editingId) {
        await patientsAPI.updateMedication(patientId, editingId, payload);
        setMsg({ type: 'success', text: 'Medication updated.' });
      } else {
        await patientsAPI.addMedication(patientId, payload);
        setMsg({ type: 'success', text: 'Medication added.' });
      }
      setShowForm(false);
      await loadMeds();
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Failed to save medication.' });
    } finally {
      setSaving(false);
    }
  };

  const handleMarkStopped = async (m) => {
    try {
      await patientsAPI.updateMedication(patientId, m.id, {
        status: 'stopped',
        end_date: new Date().toISOString().split('T')[0],
      });
      await loadMeds();
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Failed to update medication.' });
    }
  };

  const handleDelete = async (id) => {
    try {
      await patientsAPI.deleteMedication(patientId, id);
      await loadMeds();
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Failed to delete medication.' });
    }
  };

  const activeMeds = meds.filter((m) => m.status === 'active');
  const previousMeds = meds.filter((m) => m.status !== 'active');
  const shown = tab === 'active' ? activeMeds : tab === 'previous' ? previousMeds : meds;

  return (
    <div className="glass-card" style={{ padding: '1.25rem 1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.9rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Pill size={18} color="#0d9488" />
          <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Current &amp; Previous Medications</h4>
          <span className="badge badge-cyan">{meds.length}</span>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={openAdd}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
        >
          <Plus size={14} /> Add Medication
        </button>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
        {[
          { id: 'active', label: `Active (${activeMeds.length})` },
          { id: 'previous', label: `Previous / Stopped (${previousMeds.length})` },
          { id: 'all', label: `All (${meds.length})` },
        ].map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              style={{
                padding: '0.3rem 0.7rem',
                borderRadius: 999,
                fontSize: '0.76rem',
                fontWeight: 600,
                cursor: 'pointer',
                border: active ? '1px solid #0d9488' : '1px solid var(--border-subtle)',
                background: active ? 'rgba(13, 148, 136, 0.16)' : 'rgba(255,255,255,0.03)',
                color: active ? '#2dd4bf' : 'var(--text-secondary)',
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {msg && (
        <div
          style={{
            marginBottom: '0.85rem',
            padding: '0.5rem 0.75rem',
            borderRadius: 8,
            fontSize: '0.8rem',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: msg.type === 'success' ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
            color: msg.type === 'success' ? '#10b981' : '#ef4444',
          }}
        >
          {msg.type === 'success' && <CheckCircle2 size={14} />}
          <span>{msg.text}</span>
        </div>
      )}

      {/* Add/Edit Form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          style={{
            padding: '1rem',
            borderRadius: 12,
            marginBottom: '1rem',
            background: 'rgba(13, 148, 136, 0.05)',
            border: '1px solid rgba(13, 148, 136, 0.25)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '0.88rem' }}>{editingId ? 'Edit Medication' : 'Add Medication'}</strong>
            <button type="button" className="btn btn-ghost btn-sm" style={{ padding: 4 }} onClick={() => setShowForm(false)}>
              <X size={15} />
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.65rem' }}>
            <div>
              <label className="form-label">Medication Name *</label>
              <input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Levetiracetam" />
            </div>
            <div>
              <label className="form-label">Dosage</label>
              <input className="form-input" value={form.dosage} onChange={(e) => setForm({ ...form, dosage: e.target.value })} placeholder="e.g. 500 mg" />
            </div>
            <div>
              <label className="form-label">Frequency</label>
              <input className="form-input" value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} placeholder="e.g. Twice daily" />
            </div>
            <div>
              <label className="form-label">Status</label>
              <select className="form-input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="active">Active</option>
                <option value="stopped">Stopped</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="form-label">Start Date</label>
              <input type="date" className="form-input" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
            </div>
            <div>
              <label className="form-label">End Date</label>
              <input type="date" className="form-input" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </div>
            <div>
              <label className="form-label">Prescribed For</label>
              <input className="form-input" value={form.prescribed_for} onChange={(e) => setForm({ ...form, prescribed_for: e.target.value })} placeholder="e.g. Seizure prevention" />
            </div>
            <div>
              <label className="form-label">Prescribing Doctor</label>
              <input className="form-input" value={form.prescriber_name} onChange={(e) => setForm({ ...form, prescriber_name: e.target.value })} placeholder="e.g. Dr. Patel" />
            </div>
          </div>
          {form.status !== 'active' && (
            <div>
              <label className="form-label">Reason Stopped / Side Effects</label>
              <input className="form-input" value={form.stopped_reason} onChange={(e) => setForm({ ...form, stopped_reason: e.target.value })} placeholder="e.g. Caused dizziness, switched dose, course completed" />
            </div>
          )}
          <div>
            <label className="form-label">Notes</label>
            <textarea className="form-input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Any additional notes or response..." />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Update' : 'Save Medication'}
            </button>
          </div>
        </form>
      )}

      {/* List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '1.5rem' }}>
          <Loader2 className="animate-spin" size={20} style={{ margin: '0 auto', color: '#0d9488' }} />
        </div>
      ) : shown.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '1.25rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
          No medications recorded in this category yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {shown.map((m) => {
            const st = STATUS_STYLE[m.status] || STATUS_STYLE.active;
            return (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '0.75rem',
                  padding: '0.8rem 0.95rem',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.025)',
                  border: '1px solid var(--border-subtle)',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.9rem' }}>{m.name}</strong>
                    {m.dosage && <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{m.dosage}</span>}
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '0.12rem 0.45rem', borderRadius: 999, background: st.bg, color: st.color }}>
                      {st.label}
                    </span>
                    <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                      Added by {m.added_by_role === 'patient' ? 'Patient' : 'Doctor'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                    {[m.frequency, m.route, m.prescribed_for && `For: ${m.prescribed_for}`, m.prescriber_name && `By: ${m.prescriber_name}`]
                      .filter(Boolean)
                      .join(' | ') || 'No schedule details recorded'}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    {m.start_date ? `Started: ${m.start_date}` : 'Start date not set'}
                    {m.end_date ? ` | Ended: ${m.end_date}` : ''}
                  </div>
                  {m.stopped_reason && (
                    <div style={{ fontSize: '0.74rem', color: '#f87171', marginTop: 3 }}>
                      Reason stopped: {m.stopped_reason}
                    </div>
                  )}
                  {m.notes && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      Note: {m.notes}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
                  {m.status === 'active' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      title="Mark stopped"
                      onClick={() => handleMarkStopped(m)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.72rem' }}
                    >
                      <StopCircle size={13} /> Stop
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ padding: 5 }}
                    title="Edit"
                    onClick={() => openEdit(m)}
                  >
                    <Edit3 size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ padding: 5, color: '#ef4444' }}
                    title="Delete"
                    onClick={() => handleDelete(m.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
