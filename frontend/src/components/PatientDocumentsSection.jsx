import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { patientsAPI } from '../api/client';
import { getImageUrl } from '../api/imageUrl';

const CATEGORIES = [
  { id: 'prescription', label: 'Prescription' },
  { id: 'lab_report', label: 'Lab Report' },
  { id: 'discharge_summary', label: 'Discharge Summary' },
  { id: 'prior_report', label: 'Prior Scan / Report' },
  { id: 'other', label: 'Other Record' },
];

const fmtSize = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export default function PatientDocumentsSection({ patientId, initialDocuments = null, onChanged }) {
  const [docs, setDocs] = useState(initialDocuments || []);
  const [loading, setLoading] = useState(initialDocuments === null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('prescription');
  const [documentDate, setDocumentDate] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState(null);

  const loadDocs = async () => {
    if (!patientId) return;
    setLoading(true);
    try {
      const res = await patientsAPI.listDocuments(patientId);
      setDocs(res.data || []);
      if (onChanged) onChanged(res.data || []);
    } catch {
      // Keep current
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialDocuments !== null) {
      setDocs(initialDocuments);
      setLoading(false);
    } else {
      loadDocs();
    }
  }, [patientId, initialDocuments]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) {
      setMsg({ type: 'error', text: 'Please select a PDF or image file.' });
      return;
    }
    setUploading(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title.trim() || file.name);
      fd.append('category', category);
      if (documentDate) fd.append('document_date', documentDate);
      if (notes.trim()) fd.append('notes', notes.trim());

      await patientsAPI.uploadDocument(patientId, fd);
      setTitle('');
      setDocumentDate('');
      setNotes('');
      setFile(null);
      setMsg({ type: 'success', text: 'Document uploaded and shared with your care team.' });
      await loadDocs();
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (docId) => {
    try {
      await patientsAPI.deleteDocument(patientId, docId);
      await loadDocs();
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Failed to delete document.' });
    }
  };

  return (
    <div className="glass-card" style={{ padding: '1.25rem 1.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '0.9rem' }}>
        <FileText size={18} color="#0d9488" />
        <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Uploaded Prescriptions &amp; Prior Records</h4>
        <span className="badge badge-cyan">{docs.length}</span>
      </div>

      {/* Upload form */}
      <form
        onSubmit={handleUpload}
        style={{
          padding: '1rem',
          borderRadius: 12,
          marginBottom: '1rem',
          background: 'rgba(255,255,255,0.025)',
          border: '1px dashed rgba(13, 148, 136, 0.35)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.7rem',
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.65rem' }}>
          <div>
            <label className="form-label">Document Title *</label>
            <input
              className="form-input"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Oct 2026 Prescription"
            />
          </div>
          <div>
            <label className="form-label">Category</label>
            <select className="form-input" value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="form-label">Document Date</label>
            <input type="date" className="form-input" value={documentDate} onChange={(e) => setDocumentDate(e.target.value)} />
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.65rem', alignItems: 'end' }}>
          <div>
            <label className="form-label">File (PDF, JPG, PNG, WebP - max 10 MB) *</label>
            <input
              type="file"
              accept=".pdf,image/jpeg,image/png,image/webp"
              className="form-input"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </div>
          <div>
            <label className="form-label">Notes (optional)</label>
            <input
              className="form-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Brief context for doctor..."
            />
          </div>
        </div>

        {msg && (
          <div
            style={{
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

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={uploading}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Upload size={14} /> {uploading ? 'Uploading...' : 'Upload Document'}
          </button>
        </div>
      </form>

      {/* Documents List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '1.25rem' }}>
          <Loader2 className="animate-spin" size={20} style={{ margin: '0 auto', color: '#0d9488' }} />
        </div>
      ) : docs.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '1.1rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
          No prescriptions or external medical documents uploaded yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          {docs.map((doc) => {
            const catLabel = CATEGORIES.find((c) => c.id === doc.category)?.label || 'Record';
            const url = getImageUrl(doc.file_url);
            return (
              <div
                key={doc.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.75rem 0.9rem',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.025)',
                  border: '1px solid var(--border-subtle)',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.88rem' }}>{doc.title}</strong>
                    <span className="badge badge-cyan" style={{ fontSize: '0.66rem' }}>{catLabel}</span>
                    <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>
                      Uploaded by {doc.uploaded_by_role === 'patient' ? 'Patient' : 'Doctor'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    {[doc.file_name, fmtSize(doc.file_size_bytes), doc.document_date && `Date: ${doc.document_date}`]
                      .filter(Boolean)
                      .join(' | ')}
                  </div>
                  {doc.notes && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                      {doc.notes}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary btn-sm"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.74rem' }}
                  >
                    <ExternalLink size={13} /> Open
                  </a>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ padding: 5, color: '#ef4444' }}
                    title="Delete document"
                    onClick={() => handleDelete(doc.id)}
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
