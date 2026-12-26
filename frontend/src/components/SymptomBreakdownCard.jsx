import React from 'react';
import { AlertTriangle, Info, X } from 'lucide-react';
import {
  SYMPTOMS,
  computeSymptomContributions,
  computeWeightedSeverity,
  getAcuteSymptoms,
  getSymptomLevelText,
} from '../constants/symptoms';

const fmtDelta = (val, suffix = '') => {
  if (val == null || Number.isNaN(val) || Math.abs(val) < 0.005) return null;
  const rounded = Number(val.toFixed(1));
  return `${rounded > 0 ? '+' : ''}${rounded}${suffix}`;
};

export default function SymptomBreakdownCard({
  log,
  prevLog = null,
  onClose,
  titleOverride = null,
  footerAction = null,
}) {
  if (!log) return null;

  const contributions = log.contributions || computeSymptomContributions(log);
  const totalScore =
    log.severity_score != null ? Number(log.severity_score) : computeWeightedSeverity(log);
  const prevScore =
    prevLog?.severity_score != null
      ? Number(prevLog.severity_score)
      : prevLog
        ? computeWeightedSeverity(prevLog)
        : null;
  const scoreDelta = prevScore != null ? totalScore - prevScore : null;
  const acute = getAcuteSymptoms(log);

  const dateLabel = log.log_date
    ? new Date(`${log.log_date}T00:00:00`).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Selected Day';

  const scoreDeltaText = fmtDelta(scoreDelta, ' pp');

  return (
    <div
      style={{
        marginTop: '0.75rem',
        border: '1px solid rgba(13, 148, 136, 0.28)',
        background: 'rgba(13, 148, 136, 0.05)',
        borderRadius: 12,
        padding: '1rem',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
          marginBottom: '0.6rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <strong style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>
            {titleOverride || dateLabel}
          </strong>
          <span
            style={{
              fontSize: '0.82rem',
              fontWeight: 700,
              color: totalScore > 60 ? '#ef4444' : totalScore > 30 ? '#f59e0b' : '#0d9488',
            }}
          >
            {totalScore.toFixed(2)}%
          </span>
          {scoreDeltaText && (
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 600,
                padding: '0.1rem 0.45rem',
                borderRadius: 999,
                background: scoreDelta > 0 ? 'rgba(239,68,68,0.14)' : 'rgba(16,185,129,0.14)',
                color: scoreDelta > 0 ? '#ef4444' : '#10b981',
              }}
            >
              {scoreDeltaText} vs prev
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {footerAction}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="btn btn-ghost btn-sm"
              style={{ padding: '2px 6px', width: 'auto' }}
              title="Close breakdown"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Formula strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontSize: '0.72rem',
          color: 'var(--text-muted)',
          marginBottom: '0.75rem',
        }}
      >
        <Info size={13} style={{ flexShrink: 0, color: '#0d9488' }} />
        <span>
          Composite Load = sum(severity x weight) / 96 x 100. High-weight neurological symptoms contribute more to the percentage.
        </span>
      </div>

      {/* Acute Single-Symptom Warning */}
      {acute.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '0.55rem 0.75rem',
            borderRadius: 8,
            marginBottom: '0.8rem',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#ef4444',
            fontSize: '0.76rem',
            fontWeight: 600,
          }}
        >
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>
            Acute Symptom Flag: {acute.map((a) => `${a.label} (${a.value}/10)`).join(', ')} - review urgently even if overall composite % appears moderate.
          </span>
        </div>
      )}

      {/* Per-symptom breakdown rows */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
        {SYMPTOMS.map(({ key, label, color, weight }) => {
          const val = Number(log[key] ?? 0);
          const contrib = Number(contributions[key] ?? 0);
          const prevVal = prevLog != null ? Number(prevLog[key] ?? 0) : null;
          const valDelta = prevVal != null ? val - prevVal : null;
          const valDeltaText = fmtDelta(valDelta);
          return (
            <div key={key} style={{ fontSize: '0.75rem' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: color,
                      display: 'inline-block',
                    }}
                  />
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{label}</span>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.68rem' }}>
                    {weight.toFixed(1)}x
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 700, color }}>
                    {val}/10 ({getSymptomLevelText(val)})
                  </span>
                  {valDeltaText && (
                    <span
                      style={{
                        fontSize: '0.68rem',
                        color: valDelta > 0 ? '#ef4444' : '#10b981',
                        fontWeight: 600,
                      }}
                    >
                      {valDeltaText}
                    </span>
                  )}
                  <span
                    style={{
                      minWidth: 58,
                      textAlign: 'right',
                      fontWeight: 700,
                      color: contrib > 0 ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    +{contrib.toFixed(2)}%
                  </span>
                </div>
              </div>
              <div
                style={{
                  height: 5,
                  borderRadius: 3,
                  background: 'rgba(255,255,255,0.06)',
                  marginTop: 3,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.min(100, val * 10)}%`,
                    height: '100%',
                    borderRadius: 3,
                    background: color,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Patient Notes */}
      <div
        style={{
          marginTop: '0.8rem',
          fontSize: '0.76rem',
          color: 'var(--text-secondary)',
          borderTop: '1px dashed var(--border-subtle)',
          paddingTop: '0.55rem',
        }}
      >
        <strong style={{ color: 'var(--text-muted)' }}>Notes:</strong>{' '}
        {log.patient_notes || <em style={{ color: 'var(--text-muted)' }}>No notes recorded for this day.</em>}
      </div>
    </div>
  );
}
