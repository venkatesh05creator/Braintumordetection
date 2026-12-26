import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Check,
  Clock,
  Loader2,
  Mail,
  MessageSquare,
  Search,
  Stethoscope,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { patientsAPI } from '../../api/client';
import useAuthStore from '../../store/authStore';

const fmtShortDate = (iso) => {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '-';
  }
};

export default function MyDoctors() {
  const { user, fetchMe } = useAuthStore();
  const [doctors, setDoctors] = useState([]);
  const [incomingInvites, setIncomingInvites] = useState([]);
  const [sentRequests, setSentRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [submittingId, setSubmittingId] = useState(null);
  const [emailSending, setEmailSending] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [docsRes, pendingRes, sentRes] = await Promise.all([
        patientsAPI.listDoctors(),
        patientsAPI.getPendingInvitations().catch(() => ({ data: [] })),
        patientsAPI.getSentRequests().catch(() => ({ data: [] })),
      ]);
      setDoctors(docsRes.data || []);
      setIncomingInvites(pendingRes.data || []);
      setSentRequests(sentRes.data || []);
    } catch {
      setFeedback({ type: 'error', text: 'Failed to load care team details.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const connectedDoctor = doctors.find((d) => d.is_assigned) || null;
  const pendingDoctorIds = new Set(sentRequests.map((r) => r.doctor_id));

  const handleSendRequest = async (doctorId) => {
    setSubmittingId(doctorId);
    setFeedback(null);
    try {
      const res = await patientsAPI.sendRequest(doctorId);
      setFeedback({ type: 'success', text: res.data?.message || 'Connection request sent.' });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.detail || 'Failed to send connection request.',
      });
    } finally {
      setSubmittingId(null);
    }
  };

  const handleSendByEmail = async (e) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setEmailSending(true);
    setFeedback(null);
    try {
      const res = await patientsAPI.sendRequest({ doctor_email: inviteEmail.trim() });
      setFeedback({ type: 'success', text: res.data?.message || 'Connection request sent to doctor.' });
      setInviteEmail('');
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.detail || 'Could not find a doctor with that email.',
      });
    } finally {
      setEmailSending(false);
    }
  };

  const handleRespondInvite = async (requestId, status) => {
    setFeedback(null);
    try {
      await patientsAPI.respondToInvitation(requestId, status);
      setFeedback({
        type: 'success',
        text: status === 'accepted' ? 'Connected with doctor successfully.' : 'Invitation declined.',
      });
      await fetchMe?.();
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.detail || 'Failed to respond to invitation.',
      });
    }
  };

  const handleCancelSent = async (requestId) => {
    setFeedback(null);
    try {
      await patientsAPI.cancelRequest(requestId);
      setFeedback({ type: 'success', text: 'Pending request cancelled.' });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.detail || 'Failed to cancel request.',
      });
    }
  };

  const handleDisconnect = async () => {
    setFeedback(null);
    try {
      await patientsAPI.disconnect();
      setFeedback({ type: 'success', text: 'Disconnected from your attending doctor.' });
      await fetchMe?.();
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.detail || 'Failed to disconnect.',
      });
    }
  };

  const filteredDoctors = doctors.filter((d) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      d.full_name?.toLowerCase().includes(q) ||
      d.email?.toLowerCase().includes(q) ||
      d.specialty?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div style={{
        background: 'var(--header-bg)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(13, 148, 136, 0.2)',
        borderRadius: 20,
        padding: '1.5rem 2rem',
        marginBottom: '1.5rem',
        boxShadow: '0 0 40px rgba(13, 148, 136, 0.08), 4px 4px 20px rgba(0,0,0,0.4)',
      }}>
        <h1 style={{ fontSize: '1.75rem', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 10 }}>
          <Stethoscope size={26} color="var(--accent-cyan)" />
          <span className="text-gradient-cyan">My Care Team</span>
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', margin: 0 }}>
          Connect with neurologists, send invitations, and accept requests from your clinical team
        </p>
      </div>

      {feedback && (
        <div
          className={`alert alert-${feedback.type === 'success' ? 'success' : 'error'}`}
          style={{ marginBottom: '1.25rem' }}
        >
          {feedback.text}
        </div>
      )}

      {/* Current Connected Doctor */}
      {connectedDoctor && (
        <div className="glass-card" style={{
          padding: '1.25rem 1.5rem',
          marginBottom: '1.5rem',
          border: '1px solid rgba(13, 148, 136, 0.35)',
          background: 'rgba(13, 148, 136, 0.06)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
              <div style={{
                width: 46,
                height: 46,
                borderRadius: 12,
                background: 'rgba(13, 148, 136, 0.2)',
                color: '#0d9488',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                <UserCheck size={22} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: '1.05rem' }}>Dr. {connectedDoctor.full_name}</strong>
                  <span className="badge badge-cyan">Connected</span>
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {connectedDoctor.specialty || 'Neuro-Oncology'} | {connectedDoctor.email}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <Link to="/patient/messages" className="btn btn-primary btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <MessageSquare size={14} /> Message
              </Link>
              <Link to="/patient/appointments" className="btn btn-secondary btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Calendar size={14} /> Book Appointment
              </Link>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleDisconnect}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#ef4444' }}
              >
                <UserMinus size={14} /> Disconnect
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1.7fr 1fr', gap: '1.5rem', alignItems: 'start' }}>
        {/* Browse & Send Request to Doctors */}
        <div className="glass-card" style={{ padding: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Available Specialists</h3>
            <div style={{ position: 'relative', minWidth: 220, flex: 1, maxWidth: 320 }}>
              <Search size={14} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                className="form-input"
                style={{ paddingLeft: '2.1rem', fontSize: '0.84rem' }}
                placeholder="Search doctors by name or email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '2.5rem' }}>
              <Loader2 className="animate-spin" size={24} style={{ margin: '0 auto', color: '#0d9488' }} />
            </div>
          ) : filteredDoctors.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              No matching specialists found.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {filteredDoctors.map((doc) => {
                const isConnected = doc.is_assigned;
                const isPending = pendingDoctorIds.has(doc.id);
                return (
                  <div
                    key={doc.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '1rem',
                      padding: '0.9rem 1rem',
                      borderRadius: 12,
                      background: 'rgba(255,255,255,0.025)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>Dr. {doc.full_name}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {doc.specialty || 'Neuro-Oncology'}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{doc.email}</div>
                    </div>

                    <div style={{ flexShrink: 0 }}>
                      {isConnected ? (
                        <span className="badge badge-cyan">Connected</span>
                      ) : isPending ? (
                        <span className="badge badge-unknown">Request Sent</span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={submittingId === doc.id}
                          onClick={() => handleSendRequest(doc.id)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                        >
                          <UserPlus size={14} />
                          {submittingId === doc.id ? 'Sending...' : 'Send Request'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Sidebar: Invite by Email, Incoming Invitations, Sent Requests */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Invite Doctor by Email */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <h3 style={{ fontSize: '1rem', marginBottom: '0.7rem', display: 'flex', alignItems: 'center', gap: 6 }}>
              <UserPlus size={16} color="#0d9488" /> Invite Doctor by Email
            </h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.85rem', lineHeight: 1.4 }}>
              Know your specialist's registered email? Send them a direct connection request.
            </p>
            <form onSubmit={handleSendByEmail}>
              <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                <div style={{ position: 'relative' }}>
                  <Mail size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="email"
                    className="form-input"
                    style={{ paddingLeft: '2rem', fontSize: '0.84rem' }}
                    placeholder="doctor@hospital.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    required
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary w-full btn-sm" disabled={emailSending}>
                {emailSending ? 'Sending request...' : 'Send Request'}
              </button>
            </form>
          </div>

          {/* Incoming Invitations from Doctors */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
              <h3 style={{ fontSize: '1rem', margin: 0 }}>Invitations from Doctors</h3>
              {incomingInvites.length > 0 && <span className="badge badge-cyan">{incomingInvites.length}</span>}
            </div>
            {incomingInvites.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'center', padding: '0.75rem' }}>
                No pending invitations from doctors.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {incomingInvites.map((inv) => (
                  <div
                    key={inv.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.7rem',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.025)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: '0.85rem', display: 'block' }}>Dr. {inv.doctor_name}</strong>
                      {inv.doctor_email && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'block' }}>
                          {inv.doctor_email}
                        </span>
                      )}
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        Invited {fmtShortDate(inv.created_at)}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ padding: 5 }}
                        title="Accept invitation"
                        onClick={() => handleRespondInvite(inv.id, 'accepted')}
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ padding: 5 }}
                        title="Decline invitation"
                        onClick={() => handleRespondInvite(inv.id, 'declined')}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Outgoing Sent Requests */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
              <h3 style={{ fontSize: '1rem', margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Clock size={15} color="var(--text-muted)" /> Sent Requests
              </h3>
              {sentRequests.length > 0 && <span className="badge badge-unknown">{sentRequests.length}</span>}
            </div>
            {sentRequests.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'center', padding: '0.75rem' }}>
                No pending requests sent.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {sentRequests.map((req) => (
                  <div
                    key={req.id}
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
                      <strong style={{ fontSize: '0.83rem', display: 'block' }}>Dr. {req.doctor_name}</strong>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'block' }}>
                        {req.doctor_email}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        Sent {fmtShortDate(req.created_at)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ padding: 5, flexShrink: 0 }}
                      title="Cancel request"
                      onClick={() => handleCancelSent(req.id)}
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
