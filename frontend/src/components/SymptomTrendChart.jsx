import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, BarChart3, TrendingUp } from 'lucide-react';
import {
  SYMPTOMS,
  computeSymptomContributions,
  computeWeightedSeverity,
} from '../constants/symptoms';

const CustomTooltip = ({ active, payload, viewMode }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  const contribs = row._contributions || computeSymptomContributions(row);
  const total = Number(row.severity_score ?? computeWeightedSeverity(row));
  const symptomsToShow =
    viewMode === 'raw'
      ? SYMPTOMS
      : SYMPTOMS.filter((s) => Number(row[s.key] ?? 0) > 0);

  return (
    <div
      style={{
        background: '#0f172a',
        border: '1px solid rgba(13, 148, 136, 0.35)',
        borderRadius: 10,
        padding: '0.7rem 0.85rem',
        fontSize: '0.74rem',
        color: '#f8fafc',
        minWidth: 220,
        boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
          marginBottom: '0.45rem',
          paddingBottom: '0.35rem',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <strong style={{ color: '#f8fafc' }}>{row.name}</strong>
        <span style={{ color: '#2dd4bf', fontWeight: 700 }}>
          {viewMode === 'raw' ? `Load: ${total.toFixed(1)}%` : `${total.toFixed(2)}%`}
        </span>
      </div>

      {row._delta != null && Math.abs(row._delta) >= 0.01 && viewMode !== 'raw' && (
        <div
          style={{
            fontSize: '0.68rem',
            marginBottom: '0.4rem',
            color: row._delta > 0 ? '#f87171' : '#34d399',
            fontWeight: 600,
          }}
        >
          {row._delta > 0 ? `+${row._delta.toFixed(1)}` : row._delta.toFixed(1)} pp vs previous day
        </div>
      )}

      {symptomsToShow.length === 0 ? (
        <div style={{ color: '#94a3b8' }}>All symptoms rated 0/10</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {symptomsToShow.map((s) => {
            const val = Number(row[s.key] ?? 0);
            return (
              <div
                key={s.key}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: val > 0 ? '#e2e8f0' : '#64748b' }}>
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: s.color,
                      display: 'inline-block',
                      opacity: val > 0 ? 1 : 0.4,
                    }}
                  />
                  {s.label}
                </span>
                <span style={{ fontWeight: 700, color: val > 0 ? '#f8fafc' : '#64748b' }}>
                  {viewMode === 'raw'
                    ? `${val} / 10`
                    : `${val}/10 (+${Number(contribs[s.key] ?? 0).toFixed(2)}%)`}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ fontSize: '0.66rem', color: '#94a3b8', marginTop: '0.45rem' }}>
        {row.patient_notes ? 'Notes attached - click for details' : 'Click to inspect full breakdown'}
      </div>
    </div>
  );
};

const ClickableDot = ({ cx, cy, payload, onSelect, selectedId, strokeColor }) => (
  <circle
    cx={cx}
    cy={cy}
    r={selectedId === payload?.id ? 6 : 4}
    fill={strokeColor}
    stroke={selectedId === payload?.id ? '#ffffff' : 'none'}
    strokeWidth={selectedId === payload?.id ? 2 : 0}
    style={{ cursor: 'pointer' }}
    onClick={(e) => {
      e.stopPropagation();
      if (payload && onSelect) onSelect(payload);
    }}
  />
);

export default function SymptomTrendChart({
  logs = [],
  selectedLog = null,
  onSelectLog,
  height = 240,
  lineColor = '#0d9488',
  defaultMode = 'raw',
}) {
  const [viewMode, setViewMode] = useState(defaultMode);
  const [visibleKeys, setVisibleKeys] = useState(() => SYMPTOMS.map((s) => s.key));

  // Keep visibleKeys synced if a parent resets or filters logs
  const activeSymptomKeys = useMemo(() => {
    return SYMPTOMS.filter((s) => logs.some((l) => Number(l[s.key] ?? 0) > 0)).map((s) => s.key);
  }, [logs]);

  useEffect(() => {
    if (visibleKeys.length === 0 && SYMPTOMS.length > 0) {
      setVisibleKeys(SYMPTOMS.map((s) => s.key));
    }
  }, [logs.length]);

  const latestLog = logs.length > 0 ? logs[logs.length - 1] : null;

  const chartData = useMemo(() => {
    return logs.map((log, idx) => {
      const contribs = log.contributions || computeSymptomContributions(log);
      const total = Number(log.severity_score ?? computeWeightedSeverity(log));
      const prev =
        idx > 0
          ? Number(logs[idx - 1].severity_score ?? computeWeightedSeverity(logs[idx - 1]))
          : null;
      const contribFields = {};
      for (const s of SYMPTOMS) {
        contribFields[`contrib_${s.key}`] = Number(contribs[s.key] ?? 0);
      }
      return {
        ...log,
        ...contribFields,
        _contributions: contribs,
        _delta: prev != null ? total - prev : null,
        name: new Date(`${log.log_date}T00:00:00`).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        }),
        severity: total,
      };
    });
  }, [logs]);

  const toggleSymptom = (key) => {
    setVisibleKeys((prev) =>
      prev.includes(key) ? (prev.length === 1 ? prev : prev.filter((k) => k !== key)) : [...prev, key]
    );
  };

  if (chartData.length === 0) {
    return (
      <div
        style={{
          border: '1px dashed var(--border-subtle)',
          borderRadius: 10,
          padding: '2.25rem 1rem',
          textAlign: 'center',
          color: 'var(--text-muted)',
          fontSize: '0.8rem',
        }}
      >
        No symptom logs recorded yet. Logged entries will appear here with exact 0-10 ratings.
      </div>
    );
  }

  return (
    <div>
      {/* Mode toggle row */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          marginBottom: '0.7rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
          {viewMode === 'raw'
            ? 'Showing exact 0-10 symptom ratings per day. Click chips to filter lines.'
            : 'Hover for breakdown, click any day to inspect full details.'}
        </div>
        <div
          style={{
            display: 'inline-flex',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 8,
            padding: 2,
            gap: 2,
          }}
        >
          {[
            { id: 'raw', label: 'Raw (0-10)', Icon: Activity },
            { id: 'line', label: 'Total %', Icon: TrendingUp },
            { id: 'stacked', label: 'Stacked %', Icon: BarChart3 },
          ].map(({ id, label, Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '0.26rem 0.6rem',
                  borderRadius: 6,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  background: active ? 'rgba(13,148,136,0.22)' : 'transparent',
                  color: active ? '#2dd4bf' : 'var(--text-muted)',
                }}
              >
                <Icon size={12} /> {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Symptom filter chips with latest raw value (Raw mode) */}
      {viewMode === 'raw' && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.4rem',
            marginBottom: '0.75rem',
          }}
        >
          {SYMPTOMS.map((s) => {
            const selected = visibleKeys.includes(s.key);
            const latestVal = latestLog ? Number(latestLog[s.key] ?? 0) : 0;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => toggleSymptom(s.key)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '0.24rem 0.55rem',
                  borderRadius: 999,
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: selected ? `1px solid ${s.color}` : '1px solid var(--border-subtle)',
                  background: selected ? `${s.color}22` : 'rgba(255,255,255,0.02)',
                  color: selected ? 'var(--text-primary)' : 'var(--text-muted)',
                  opacity: selected ? 1 : 0.6,
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: s.color,
                    display: 'inline-block',
                  }}
                />
                <span>{s.label}:</span>
                <strong style={{ color: selected ? s.color : 'var(--text-muted)' }}>{latestVal}</strong>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setVisibleKeys(SYMPTOMS.map((s) => s.key))}
            style={{
              padding: '0.22rem 0.5rem',
              borderRadius: 999,
              border: '1px solid var(--border-subtle)',
              background: 'transparent',
              color: 'var(--text-muted)',
              fontSize: '0.68rem',
              cursor: 'pointer',
            }}
          >
            All
          </button>
          {activeSymptomKeys.length > 0 && (
            <button
              type="button"
              onClick={() => setVisibleKeys(activeSymptomKeys)}
              style={{
                padding: '0.22rem 0.5rem',
                borderRadius: 999,
                border: '1px solid var(--border-subtle)',
                background: 'transparent',
                color: '#2dd4bf',
                fontSize: '0.68rem',
                cursor: 'pointer',
              }}
            >
              Active (&gt;0)
            </button>
          )}
        </div>
      )}

      {/* Chart */}
      <ResponsiveContainer width="100%" height={height}>
        {viewMode === 'raw' ? (
          <LineChart
            data={chartData}
            onClick={(state) => {
              const idx = state?.activeTooltipIndex;
              if (idx != null && chartData[idx] && onSelectLog) onSelectLog(chartData[idx]);
            }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
            <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} />
            <YAxis domain={[0, 10]} ticks={[0, 2, 4, 6, 8, 10]} tick={{ fontSize: 10, fill: '#94a3b8' }} width={30} />
            <Tooltip content={<CustomTooltip viewMode="raw" />} />
            {SYMPTOMS.filter((s) => visibleKeys.includes(s.key)).map((s) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={s.color}
                strokeWidth={2}
                dot={{ r: 3.5, fill: s.color, strokeWidth: 0 }}
                activeDot={{ r: 6 }}
              />
            ))}
          </LineChart>
        ) : viewMode === 'line' ? (
          <LineChart
            data={chartData}
            onClick={(state) => {
              const idx = state?.activeTooltipIndex;
              if (idx != null && chartData[idx] && onSelectLog) onSelectLog(chartData[idx]);
            }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" width={40} />
            <Tooltip content={<CustomTooltip viewMode="line" />} />
            <Line
              type="monotone"
              dataKey="severity"
              stroke={lineColor}
              strokeWidth={2}
              dot={(props) => (
                <ClickableDot
                  {...props}
                  selectedId={selectedLog?.id}
                  onSelect={onSelectLog}
                  strokeColor={lineColor}
                />
              )}
              activeDot={{ r: 6 }}
            />
          </LineChart>
        ) : (
          <BarChart
            data={chartData}
            onClick={(state) => {
              const idx = state?.activeTooltipIndex;
              if (idx != null && chartData[idx] && onSelectLog) onSelectLog(chartData[idx]);
            }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" width={40} />
            <Tooltip content={<CustomTooltip viewMode="stacked" />} />
            {SYMPTOMS.map((s) => (
              <Bar
                key={s.key}
                dataKey={`contrib_${s.key}`}
                stackId="total"
                fill={s.color}
                name={s.label}
                style={{ cursor: 'pointer' }}
              />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>

      {/* Compact color legend in Stacked mode */}
      {viewMode === 'stacked' && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.5rem 0.9rem',
            marginTop: '0.6rem',
            fontSize: '0.68rem',
            color: 'var(--text-secondary)',
          }}
        >
          {SYMPTOMS.map((s) => (
            <span key={s.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  background: s.color,
                  display: 'inline-block',
                }}
              />
              {s.label} ({s.weight}x)
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
