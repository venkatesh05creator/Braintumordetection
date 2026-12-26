import React from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import { SYMPTOMS, getSymptomLevelText } from '../constants/symptoms';

const MiniTooltip = ({ active, payload, label, color }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div
      style={{
        background: '#0f172a',
        border: `1px solid ${color}`,
        borderRadius: 6,
        padding: '0.2rem 0.45rem',
        fontSize: '0.68rem',
        color: '#f8fafc',
      }}
    >
      <span>{payload[0].payload.dateLabel}: </span>
      <strong style={{ color }}>{payload[0].value}/10</strong>
    </div>
  );
};

export default function SymptomSparklineGrid({ logs = [] }) {
  if (!logs || logs.length === 0) return null;

  const latest = logs[logs.length - 1];
  const prev = logs.length > 1 ? logs[logs.length - 2] : null;

  const sparkData = logs.map((l) => ({
    ...l,
    dateLabel: new Date(`${l.log_date}T00:00:00`).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    }),
  }));

  return (
    <div style={{ marginTop: '1rem' }}>
      <div
        style={{
          fontSize: '0.72rem',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          color: 'var(--text-secondary)',
          marginBottom: '0.55rem',
        }}
      >
        Individual Symptom Graphs (0-10 Scale)
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
          gap: '0.6rem',
        }}
      >
        {SYMPTOMS.map((s) => {
          const val = Number(latest[s.key] ?? 0);
          const prevVal = prev ? Number(prev[s.key] ?? 0) : null;
          const delta = prevVal != null ? val - prevVal : null;
          const gradId = `spark-${s.key}`;

          return (
            <div
              key={s.key}
              style={{
                padding: '0.65rem 0.75rem',
                borderRadius: 10,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: s.color }} />
                  {s.label}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4, marginBottom: 4 }}>
                <div>
                  <span style={{ fontSize: '1.15rem', fontWeight: 800, color: val > 0 ? s.color : 'var(--text-muted)' }}>
                    {val}
                  </span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}> / 10</span>
                </div>
                <span
                  style={{
                    fontSize: '0.66rem',
                    fontWeight: 600,
                    color: delta == null || delta === 0 ? 'var(--text-muted)' : delta > 0 ? '#ef4444' : '#10b981',
                  }}
                >
                  {delta == null || delta === 0
                    ? getSymptomLevelText(val)
                    : `${delta > 0 ? `+${delta}` : delta} vs prev`}
                </span>
              </div>

              <div style={{ width: '100%', height: 42 }}>
                <ResponsiveContainer width="100%" height={42}>
                  <AreaChart data={sparkData} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}>
                    <defs>
                      <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={s.color} stopOpacity={0.35} />
                        <stop offset="95%" stopColor={s.color} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <YAxis domain={[0, 10]} hide />
                    <Tooltip content={<MiniTooltip color={s.color} />} />
                    <Area
                      type="monotone"
                      dataKey={s.key}
                      stroke={s.color}
                      strokeWidth={1.75}
                      fill={`url(#${gradId})`}
                      dot={logs.length <= 1 ? { r: 3, fill: s.color } : false}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
