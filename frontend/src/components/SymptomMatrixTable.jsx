import React from 'react';
import { Download } from 'lucide-react';
import { SYMPTOMS } from '../constants/symptoms';

const cellStyle = (value) => {
  const v = Number(value ?? 0);
  if (v === 0) {
    return {
      background: 'rgba(255,255,255,0.02)',
      color: 'var(--text-muted)',
    };
  }
  if (v <= 3) {
    return {
      background: 'rgba(13, 148, 136, 0.16)',
      color: '#2dd4bf',
    };
  }
  if (v <= 6) {
    return {
      background: 'rgba(245, 158, 11, 0.20)',
      color: '#fbbf24',
    };
  }
  return {
    background: 'rgba(239, 68, 68, 0.24)',
    color: '#f87171',
  };
};

const shortLabel = (label) => {
  if (label === 'Vision Changes') return 'Vision';
  if (label === 'Motor Weakness') return 'Motor';
  if (label === 'Cognitive Changes') return 'Cognitive';
  return label;
};

export default function SymptomMatrixTable({ logs = [], selectedLog = null, onSelectLog }) {
  if (!logs || logs.length === 0) return null;

  const sorted = [...logs].reverse();

  const handleExportCsv = () => {
    const headers = ['Date', ...SYMPTOMS.map((s) => s.label), 'Total_%', 'Notes'];
    const rows = sorted.map((row) => [
      row.log_date,
      ...SYMPTOMS.map((s) => Number(row[s.key] ?? 0)),
      Number(row.severity_score ?? 0).toFixed(2),
      `"${String(row.patient_notes || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `symptom_logs_${sorted[0]?.log_date || 'export'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ marginTop: '1.15rem' }}>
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
        <div>
          <h4
            style={{
              margin: 0,
              fontSize: '0.76rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: 'var(--text-secondary)',
            }}
          >
            Daily Symptom Values Matrix (0-10)
          </h4>
          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 2 }}>
            Actual severity entered each day. Click any row to view notes and percentage breakdown.
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleExportCsv}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.72rem' }}
        >
          <Download size={13} /> Export CSV
        </button>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table className="data-table" style={{ fontSize: '0.78rem' }}>
          <thead>
            <tr>
              <th>Date</th>
              {SYMPTOMS.map((s) => (
                <th key={s.key} style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                  {shortLabel(s.label)}
                </th>
              ))}
              <th style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Load %</th>
              <th style={{ textAlign: 'center' }}>Notes</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const isSelected = selectedLog?.id === row.id;
              return (
                <tr
                  key={row.id}
                  onClick={() => onSelectLog && onSelectLog(row)}
                  style={{
                    cursor: onSelectLog ? 'pointer' : 'default',
                    background: isSelected ? 'rgba(13, 148, 136, 0.08)' : undefined,
                  }}
                >
                  <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{row.log_date}</td>
                  {SYMPTOMS.map((s) => {
                    const v = Number(row[s.key] ?? 0);
                    const cs = cellStyle(v);
                    return (
                      <td key={s.key} style={{ textAlign: 'center', padding: '0.35rem 0.45rem' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            minWidth: 26,
                            padding: '0.18rem 0.35rem',
                            borderRadius: 6,
                            fontWeight: 700,
                            fontSize: '0.76rem',
                            background: cs.background,
                            color: cs.color,
                          }}
                        >
                          {v}
                        </span>
                      </td>
                    );
                  })}
                  <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                    {Number(row.severity_score ?? 0).toFixed(1)}%
                  </td>
                  <td style={{ textAlign: 'center', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {row.patient_notes ? 'Yes' : '-'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
