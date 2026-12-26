import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, Search, UserPlus, Check, X, Loader2, Mail, History, Clock, Trash2 } from 'lucide-react';
import { patientsAPI } from '../../api/client';

const RISK_COLORS = {
  critical: 'badge-critical',
  high: 'badge-high',
  medium: 'badge-medium',
  low: 'badge-low',
  unknown: 'badge-unknown',
};

const fmtShortDate = (iso) => {
  if (!iso) return 'None';
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '-';
  }
};

export default function PatientList() {
  const [patients, setPatients] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Connection management
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [sentInvites, setSentInvites] = useState([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteMsg, setInviteMsg] = useState(null);
  const [actionMsg, setActionMsg] = useState(null);

  const fetchConnectionsAndPatients = () => {
    setLoading(true);
    Promise.all([
      patientsAPI.list(),
      patientsAPI.getIncomingRequests().catch(() => ({ data: [] })),
      patientsAPI.getSentRequests().catch(() => ({ data: [] })),
    ])
      .then(([pRes, rRes, sRes]) => {
        setPatients(pRes.data || []);
        setIncomingRequests(rRes.data || []);
        setSentInvites(sRes.data || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchConnectionsAndPatients();
  }, []);

  const handleRequestResponse = async (requestId, status) => {
    setActionMsg(null);
    try {
      await patientsAPI.respondToRequest(requestId, status);
      setIncomingRequests((prev) => prev.filter((r) => r.id !== requestId));
      setActionMsg({
        type: 'success',
        text: status === 'accepted' ? 'Patient connection accepted.' : 'Connection request declined.',
      });
      const res = await patientsAPI.list();
      setPatients(res.data || []);
    } catch (err) {
      setActionMsg({ type: 'error', text: err.response?.data?.detail || 'Action failed.' });
    }
  };

  const handleInviteSubmit = async (e) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    setInviteMsg(null);
    try {
      const res = await patientsAPI.invitePatient(inviteEmail.trim());
      setInviteMsg({ type: 'success', text: res.data.message || 'Invitation sent successfully.' });
      setInviteEmail('');
      const sRes = await patientsAPI.getSentRequests().catch(() => ({ data: [] }));
      setSentInvites(sRes.data || []);
      setTimeout(() => setInviteMsg(null), 4000);
    } catch (err) {
      setInviteMsg({ type: 'error', text: err.response?.data?.detail || 'Failed to invite patient.' });
    } finally {
      setInviting(false);
    }
  };

  const handleCancelInvite = async (requestId) => {
    try {
      await patientsAPI.cancelRequest(requestId);
      setSentInvites((prev) => prev.filter((r) => r.id !== requestId));
      setActionMsg({ type: 'success', text: 'Pending invitation cancelled.' });
    } catch (err) {
      setActionMsg({ type: 'error', text: err.response?.data?.detail || 'Failed to cancel invitation.' });
    }
  };

  const filtered = patients.filter((p) => {
    const q = search.toLowerCase();
    return (
      p.full_name?.toLowerCase().includes(q) ||
      p.email?.toLowerCase().includes(q) ||
      p.medical_id?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="animate-fade-in">
      {/* Glass Page Header */}
      <div style={{
        background: 'var(--header-bg)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(13, 148, 136, 0.2)',
        borderRadius: 20, padding: '1.5rem 2rem', marginBottom: '1.5rem',
        boxShadow: '0 0 40px rgba(13, 148, 136, 0.08), 4px 4px 20px rgba(0,0,0,0.45)',
      }}>
        <h1 style={{ fontSize: '1.75rem', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 10 }}>
          <Users size={26} color="var(--accent-cyan)" />
          <span className="text-gradient-cyan">My Patients</span>
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
          Risk-sorted patient list, previous records summary, and two-way connection management
        </p>
      </div>

      {actionMsg && (
        <div
          className={`alert alert-${actionMsg.type === 'success' ? 'success' : 'error'}`}
          style={{ marginBottom: '1rem' }}
        >
          {actionMsg.text}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 1fr', gap: '1.5rem', alignItems: 'start' }}>
        {/* Main Patient List Table */}
        <div style={{
          background: 'rgba(255,255,255,0.04)', backdropFilter: 'blur(24px)',
          border: '1px solid rgba(255,255,255,0.08)', borderRadius: 20, padding: '1.5rem',
          boxShadow: '6px 6px 20px rgba(0,0,0,0.45), -3px -3px 12px rgba(255,255,255,0.03)',
        }}>
          <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                className="form-input"
                style={{ paddingLeft: '2.25rem' }}
                placeholder="Search by name, email, or MRN..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="badge badge-cyan">{patients.length} connected</div>
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '3rem' }}>
              <Loader2 className="animate-spin" size={24} style={{ margin: '0 auto', color: 'var(--accent-cyan)' }} />
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
              {search ? `No patients matching "${search}"` : 'No patients connected yet.'}
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Tumor Type</th>
                    <th>Records</th>
                    <th>Last Scan</th>
                    <th>Risk Level</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.full_name}</div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                          {p.email || '-'}{p.medical_id ? ` | MRN: ${p.medical_id}` : ''}
                        </div>
                      </td>
                      <td style={{ color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                        {p.tumor_type || 'Not analyzed'}
                      </td>
                      <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {p.total_scans || 0} scans / {p.total_reports || 0} reports
                      </td>
                      <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {fmtShortDate(p.last_scan_date)}
                      </td>
                      <td>
                        <span className={`badge ${RISK_COLORS[p.risk_level] || 'badge-unknown'}`}>
                          {(p.risk_level || 'unknown').toUpperCase()}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <Link to={`/doctor/patients/${p.id}`} className="btn btn-secondary btn-sm">
                            Profile
                          </Link>
                          <Link
                            to={`/doctor?patientId=${p.id}&tab=history`}
                            className="btn btn-primary btn-sm"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <History size={13} /> History
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Connections Management Sidebar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Incoming connection requests from patients */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
              <h3 style={{ fontSize: '1rem', margin: 0 }}>Incoming Requests</h3>
              {incomingRequests.length > 0 && (
                <span className="badge badge-cyan">{incomingRequests.length}</span>
              )}
            </div>
            {incomingRequests.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'center', padding: '0.75rem' }}>
                No pending patient connection requests.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                {incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                      background: 'rgba(255,255,255,0.025)',
                      padding: '0.75rem',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: '0.85rem', display: 'block' }}>{req.patient_name}</strong>
                      {req.patient_email && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'block' }}>
                          {req.patient_email}
                        </span>
                      )}
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        Requested {fmtShortDate(req.created_at)}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0 }}>
                      <button
                        className="btn btn-primary btn-sm"
                        style={{ padding: 5 }}
                        title="Accept request"
                        onClick={() => handleRequestResponse(req.id, 'accepted')}
                      >
                        <Check size={14} />
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        style={{ padding: 5 }}
                        title="Decline request"
                        onClick={() => handleRequestResponse(req.id, 'declined')}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Invite patient by email */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: 6 }}>
              <UserPlus size={16} color="#0d9488" /> Invite Patient
            </h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.9rem', lineHeight: 1.4 }}>
              Enter a registered patient's email address below to send them an invitation to link accounts.
            </p>
            <form onSubmit={handleInviteSubmit}>
              <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                <div style={{ position: 'relative' }}>
                  <Mail size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="email"
                    className="form-input"
                    style={{ paddingLeft: '2rem', fontSize: '0.85rem' }}
                    placeholder="patient@email.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    required
                  />
                </div>
              </div>
              {inviteMsg && (
                <div style={{ color: inviteMsg.type === 'success' ? '#22c55e' : '#ef4444', fontSize: '0.8rem', marginBottom: '0.75rem' }}>
                  {inviteMsg.text}
                </div>
              )}
              <button type="submit" className="btn btn-primary w-full btn-sm" disabled={inviting}>
                {inviting ? 'Sending invitation...' : 'Send Invitation'}
              </button>
            </form>
          </div>

          {/* Sent invitations (pending) */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
              <h3 style={{ fontSize: '1rem', margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Clock size={15} color="var(--text-muted)" /> Sent Invitations
              </h3>
              {sentInvites.length > 0 && (
                <span className="badge badge-unknown">{sentInvites.length}</span>
              )}
            </div>
            {sentInvites.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'center', padding: '0.75rem' }}>
                No pending outgoing invitations.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {sentInvites.map((inv) => (
                  <div
                    key={inv.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.65rem 0.75rem',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.025)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: '0.83rem', display: 'block' }}>{inv.patient_name}</strong>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'block' }}>
                        {inv.patient_email}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        Pending since {fmtShortDate(inv.created_at)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ padding: 5, flexShrink: 0 }}
                      title="Cancel invitation"
                      onClick={() => handleCancelInvite(inv.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
