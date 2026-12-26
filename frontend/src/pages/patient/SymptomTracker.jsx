import React, { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, Check, Edit3, Info } from 'lucide-react';
import {
  Radar,
  RadarChart,
  PolarAngleAxis,
  PolarGrid,
  ResponsiveContainer,
} from 'recharts';
import { symptomsAPI } from '../../api/client';
import useAuthStore from '../../store/authStore';
import {
  SYMPTOMS,
  computeSymptomContributions,
  computeWeightedSeverity,
  getAcuteSymptoms,
  getSymptomLevelText,
} from '../../constants/symptoms';
import SymptomBreakdownCard from '../../components/SymptomBreakdownCard';
import SymptomTrendChart from '../../components/SymptomTrendChart';
import SymptomSparklineGrid from '../../components/SymptomSparklineGrid';
import SymptomMatrixTable from '../../components/SymptomMatrixTable';

const todayIso = () => new Date().toISOString().split('T')[0];

const emptyValues = () => Object.fromEntries(SYMPTOMS.map((s) => [s.key, 0]));

export default function SymptomTracker() {
  const { user } = useAuthStore();
  const [values, setValues] = useState(emptyValues);
  const [notes, setNotes] = useState('');
  const [history, setHistory] = useState([]);
  const [selectedLog, setSelectedLog] = useState(null);
  const [editingToday, setEditingToday] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [error, setError] = useState(null);

  const patientId = user?.patient_id;
  const today = todayIso();

  const loadHistory = async () => {
    if (!patientId) return;
    try {
      const res = await symptomsAPI.getHistory(patientId, 14);
      setHistory(res.data || []);
    } catch {
      // Keep current state
    }
  };

  useEffect(() => {
    loadHistory();
  }, [patientId]);

  const todayLog = useMemo(
    () => history.find((item) => item.log_date === today) || null,
    [history, today]
  );

  const totalScore = computeWeightedSeverity(values);
  const liveContributions = computeSymptomContributions(values);
  const liveAcute = getAcuteSymptoms(values);

  const startEditingToday = () => {
    if (!todayLog) return;
    setValues(Object.fromEntries(SYMPTOMS.map((s) => [s.key, Number(todayLog[s.key] ?? 0)])));
    setNotes(todayLog.patient_notes || '');
    setError(null);
    setFeedback(null);
    setEditingToday(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!patientId) {
      setError('Unable to find patient ID. Try logging in again.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      if (editingToday && todayLog) {
        const res = await symptomsAPI.update(todayLog.id, {
          ...values,
          patient_notes: notes,
        });
        setFeedback(
          res.data?.escalation_triggered
            ? 'Today\'s log updated. Escalation alert triggered for your doctor.'
            : 'Today\'s symptom log updated.'
        );
        setEditingToday(false);
      } else {
        const res = await symptomsAPI.create({
          patient_id: patientId,
          log_date: today,
          ...values,
          patient_notes: notes,
        });
        setFeedback(
          res.data?.escalation_triggered
            ? 'Daily symptoms saved. Escalation alert triggered for your doctor.'
            : 'Daily symptoms logged successfully.'
        );
      }
      await loadHistory();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const radarData = SYMPTOMS.map((s) => ({ subject: s.label.split(' ')[0], value: values[s.key] }));

  // Previous log relative to selectedLog for delta display
  const selectedPrevLog = useMemo(() => {
    if (!selectedLog) return null;
    const idx = history.findIndex((h) => h.id === selectedLog.id);
    return idx > 0 ? history[idx - 1] : null;
  }, [history, selectedLog]);

  const todayPrevLog = useMemo(() => {
    if (!todayLog) return null;
    const idx = history.findIndex((h) => h.id === todayLog.id);
    return idx > 0 ? history[idx - 1] : null;
  }, [history, todayLog]);

  const showRecap = Boolean(todayLog && !editingToday);

  return (
    <div className="animate-fade-in">
      {/* Glass Page Header */}
      <div
        style={{
          background: 'rgba(249,115,22,0.05)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(249,115,22,0.14)',
          borderRadius: 20,
          padding: '1.5rem 2rem',
          marginBottom: '1.5rem',
          boxShadow: '0 0 40px rgba(249,115,22,0.06), 4px 4px 20px rgba(0,0,0,0.45)',
        }}
      >
        <h1 style={{ fontSize: '1.75rem', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 10 }}>
          <Activity size={26} color="var(--accent-orange)" />
          <span
            style={{
              background: 'linear-gradient(135deg, var(--accent-orange), #fbbf24)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
            }}
          >
            Daily Symptom Tracker
          </span>
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginBottom: 8 }}>
          Rate each neurological symptom (0 = None, 10 = Extreme). Your composite load uses clinical weights so higher-risk symptoms count more.
        </p>
        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700 }}>Scale:</span>
          <span><strong style={{ color: 'var(--accent-green)' }}>0</strong>: None</span>
          <span>|</span><span><strong style={{ color: 'var(--accent-cyan)' }}>1-3</strong>: Mild</span>
          <span>|</span><span><strong style={{ color: 'var(--accent-orange)' }}>4-6</strong>: Moderate</span>
          <span>|</span><span><strong style={{ color: 'var(--accent-red)' }}>7-9</strong>: Severe</span>
          <span>|</span><span><strong style={{ color: '#dc2626' }}>10</strong>: Extreme</span>
        </div>
      </div>

      {feedback && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.7rem 1rem',
            borderRadius: 10,
            background: 'rgba(13,148,136,0.12)',
            border: '1px solid rgba(13,148,136,0.35)',
            color: '#2dd4bf',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Check size={16} />
          <span>{feedback}</span>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 1fr', gap: '1.5rem', alignItems: 'start' }}>
        {/* Form or Submitted Recap */}
        <div
          style={{
            background: 'rgba(255,255,255,0.04)',
            backdropFilter: 'blur(24px)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 20,
            padding: '1.75rem',
            boxShadow: '6px 6px 20px rgba(0,0,0,0.5), -3px -3px 12px rgba(255,255,255,0.03)',
          }}
        >
          {showRecap ? (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  marginBottom: '0.5rem',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      background: 'rgba(13,148,136,0.16)',
                      border: '1px solid #0d9488',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#0d9488',
                    }}
                  >
                    <Check size={18} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Today's Log Submitted</h3>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      Review exactly what you entered below. You can update today's log if needed.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={startEditingToday}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <Edit3 size={14} /> Edit Today's Log
                </button>
              </div>

              <SymptomBreakdownCard
                log={todayLog}
                prevLog={todayPrevLog}
                titleOverride={`Today (${todayLog.log_date})`}
              />
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.1rem' }}>
                  {editingToday ? 'Edit Today\'s Symptom Log' : 'Today\'s Severity Checklist'}
                </h3>
                {editingToday && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setEditingToday(false)}
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              {liveAcute.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '0.6rem 0.85rem',
                    borderRadius: 10,
                    marginBottom: '1rem',
                    background: 'rgba(239, 68, 68, 0.12)',
                    border: '1px solid rgba(239, 68, 68, 0.35)',
                    color: '#ef4444',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                  }}
                >
                  <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                  <span>
                    High single-symptom severity: {liveAcute.map((a) => `${a.label} ${a.value}/10`).join(', ')}. Consider contacting your care team promptly.
                  </span>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
                {SYMPTOMS.map((symptom) => {
                  const val = values[symptom.key];
                  const contrib = liveContributions[symptom.key];
                  return (
                    <div key={symptom.key} style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
                      <div style={{ width: 155 }}>
                        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {symptom.label}
                        </div>
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                          Weight: {symptom.weight.toFixed(1)}x
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={10}
                        step={1}
                        value={val}
                        onChange={(e) => setValues({ ...values, [symptom.key]: +e.target.value })}
                        style={{ flex: 1, minWidth: 120, accentColor: symptom.color, height: 4, borderRadius: 2 }}
                      />
                      <div style={{ color: symptom.color, minWidth: 105, fontSize: '0.78rem', fontWeight: 700, textAlign: 'right' }}>
                        {val}/10 | {getSymptomLevelText(val)}
                      </div>
                      <div
                        style={{
                          minWidth: 58,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          textAlign: 'right',
                          color: contrib > 0 ? 'var(--text-primary)' : 'var(--text-muted)',
                        }}
                      >
                        +{contrib.toFixed(2)}%
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="form-group" style={{ marginTop: '1.5rem' }}>
                <label className="form-label">Patient Notes / Contextual Details</label>
                <textarea
                  className="form-input"
                  rows={3}
                  placeholder="Describe headaches, visual disruptions, memory issues, or specific triggers..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  style={{ resize: 'vertical' }}
                />
              </div>

              {error && (
                <div style={{ color: 'var(--accent-red)', fontSize: '0.85rem', marginBottom: '1rem' }}>{error}</div>
              )}

              <button
                type="submit"
                className="btn btn-primary w-full"
                style={{ background: '#0d9488', color: '#ffffff' }}
                disabled={submitting}
              >
                {submitting
                  ? 'Saving Daily Log...'
                  : editingToday
                    ? 'Save Updated Log'
                    : 'Submit Daily Log'}
              </button>
            </form>
          )}
        </div>

        {/* Severity Gauge Sidebar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div
            style={{
              background: 'rgba(255,255,255,0.04)',
              backdropFilter: 'blur(20px)',
              border: '1px solid rgba(255,255,255,0.07)',
              borderRadius: 18,
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              boxShadow: '5px 5px 16px rgba(0,0,0,0.45), -3px -3px 10px rgba(255,255,255,0.03)',
            }}
          >
            <h4 style={{ fontSize: '0.82rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Weighted Composite Load
            </h4>

            <div
              style={{
                width: 118,
                height: 118,
                borderRadius: '50%',
                background: 'var(--neu-base)',
                boxShadow: '8px 8px 20px rgba(0,0,0,0.55), -4px -4px 12px rgba(255,255,255,0.04)',
                border: `2px solid ${
                  (showRecap ? Number(todayLog.severity_score) : totalScore) > 60
                    ? 'rgba(239,68,68,0.45)'
                    : (showRecap ? Number(todayLog.severity_score) : totalScore) > 30
                      ? 'rgba(245,158,11,0.45)'
                      : 'rgba(13,148,136,0.45)'
                }`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'column',
                marginBottom: '0.85rem',
              }}
            >
              <span
                style={{
                  fontSize: '1.65rem',
                  fontWeight: 900,
                  fontFamily: 'Space Grotesk',
                  color:
                    (showRecap ? Number(todayLog.severity_score) : totalScore) > 60
                      ? '#ef4444'
                      : (showRecap ? Number(todayLog.severity_score) : totalScore) > 30
                        ? '#f59e0b'
                        : '#0d9488',
                }}
              >
                {(showRecap ? Number(todayLog.severity_score) : totalScore).toFixed(1)}%
              </span>
            </div>

            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textAlign: 'center', display: 'flex', alignItems: 'center', gap: 5 }}>
              <Info size={12} color="#0d9488" />
              <span>sum(score x weight) / 96 x 100</span>
            </div>
          </div>

          <div
            style={{
              background: 'rgba(255,255,255,0.04)',
              backdropFilter: 'blur(20px)',
              border: '1px solid rgba(255,255,255,0.07)',
              borderRadius: 18,
              padding: '1.25rem',
              boxShadow: '5px 5px 16px rgba(0,0,0,0.45), -3px -3px 10px rgba(255,255,255,0.03)',
            }}
          >
            <h4 style={{ fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)', marginBottom: '0.75rem', textAlign: 'center' }}>
              Symptom Distribution
            </h4>
            <ResponsiveContainer width="100%" height={160}>
              <RadarChart data={showRecap ? SYMPTOMS.map((s) => ({ subject: s.label.split(' ')[0], value: Number(todayLog[s.key] ?? 0) })) : radarData}>
                <PolarGrid stroke="rgba(255,255,255,0.06)" />
                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 9, fill: '#94a3b8' }} />
                <Radar dataKey="value" stroke="#0d9488" fill="#0d9488" fillOpacity={0.18} dot={false} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 14-Day Trend & Breakdown */}
      <div
        style={{
          background: 'rgba(255,255,255,0.04)',
          backdropFilter: 'blur(24px)',
          border: '1px solid rgba(255,255,255,0.07)',
          borderRadius: 20,
          padding: '1.5rem',
          marginTop: '1.5rem',
          boxShadow: '6px 6px 20px rgba(0,0,0,0.5), -3px -3px 12px rgba(255,255,255,0.03)',
        }}
      >
        <h3 style={{ fontSize: '0.98rem', fontWeight: 700, marginBottom: '0.9rem' }}>
          14-Day Longitudinal Severity Trend
        </h3>

        <SymptomTrendChart
          logs={history}
          selectedLog={selectedLog}
          onSelectLog={setSelectedLog}
          height={250}
          lineColor="#0d9488"
          defaultMode="raw"
        />

        {selectedLog && (
          <SymptomBreakdownCard
            log={selectedLog}
            prevLog={selectedPrevLog}
            onClose={() => setSelectedLog(null)}
          />
        )}

        <SymptomSparklineGrid logs={history} />

        <SymptomMatrixTable
          logs={history}
          selectedLog={selectedLog}
          onSelectLog={setSelectedLog}
        />
      </div>
    </div>
  );
}
