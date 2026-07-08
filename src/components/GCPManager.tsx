import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Trash2, CreditCard as Edit3, Save, X, Download, Triangle, MapPin, Loader2, AlertCircle, CheckCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { wgs84ToPrs92, prs92ToWgs84, detectPTMZone } from '../utils/coordinateConversion';
import { exportGCPFile } from '../utils/gcpExport';

interface GCP {
  id: string;
  project_id: string;
  user_id: string;
  point_id: string;
  description: string | null;
  easting: number | null;
  northing: number | null;
  elevation: number | null;
  latitude: number | null;
  longitude: number | null;
  accuracy_horizontal: number | null;
  accuracy_vertical: number | null;
  monument_type: string;
  date_established: string | null;
  established_by: string | null;
  surveyor_name: string | null;
  created_at: string;
  updated_at: string;
}

type InputMode = 'wgs84' | 'prs92';

const MONUMENT_TYPES = ['PS', 'IP', 'MB', 'BM', 'RM', 'CP', 'Other'];

const EMPTY_FORM = {
  point_id: '',
  description: '',
  easting: '',
  northing: '',
  elevation: '',
  latitude: '',
  longitude: '',
  accuracy_horizontal: '',
  accuracy_vertical: '',
  monument_type: 'PS',
  date_established: '',
  established_by: '',
  surveyor_name: '',
  zone: '3',
};

interface Props {
  projectId: string;
}

export default function GCPManager({ projectId }: Props) {
  const { user } = useAuth();
  const [gcps, setGcps] = useState<GCP[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [inputMode, setInputMode] = useState<InputMode>('wgs84');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const showStatus = (type: 'success' | 'error', text: string) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 3000);
  };

  useEffect(() => { loadGCPs(); }, [projectId]);

  async function loadGCPs() {
    setLoading(true);
    const { data, error } = await supabase
      .from('ground_control_points')
      .select('*')
      .eq('project_id', projectId)
      .order('point_id', { ascending: true });
    if (!error) setGcps(data || []);
    setLoading(false);
  }

  function openAdd() {
    setEditId(null);
    setForm({ ...EMPTY_FORM });
    setShowForm(true);
  }

  function openEdit(gcp: GCP) {
    setEditId(gcp.id);
    setForm({
      point_id: gcp.point_id,
      description: gcp.description || '',
      easting: gcp.easting?.toString() || '',
      northing: gcp.northing?.toString() || '',
      elevation: gcp.elevation?.toString() || '',
      latitude: gcp.latitude?.toString() || '',
      longitude: gcp.longitude?.toString() || '',
      accuracy_horizontal: gcp.accuracy_horizontal?.toString() || '',
      accuracy_vertical: gcp.accuracy_vertical?.toString() || '',
      monument_type: gcp.monument_type || 'PS',
      date_established: gcp.date_established || '',
      established_by: gcp.established_by || '',
      surveyor_name: gcp.surveyor_name || '',
      zone: gcp.longitude ? String(detectPTMZone(gcp.longitude)) : '3',
    });
    setShowForm(true);
  }

  function syncCoords(field: string, value: string) {
    const updated = { ...form, [field]: value };

    if (inputMode === 'wgs84') {
      const lat = parseFloat(updated.latitude);
      const lon = parseFloat(updated.longitude);
      if (!isNaN(lat) && !isNaN(lon)) {
        try {
          const prs = wgs84ToPrs92(lat, lon);
          updated.easting = prs.easting.toFixed(3);
          updated.northing = prs.northing.toFixed(3);
          updated.zone = String(prs.zone);
        } catch {}
      }
    } else {
      const e = parseFloat(updated.easting);
      const n = parseFloat(updated.northing);
      const z = parseInt(updated.zone);
      if (!isNaN(e) && !isNaN(n) && !isNaN(z)) {
        try {
          const wgs = prs92ToWgs84(e, n, z);
          updated.latitude = wgs.latitude.toFixed(8);
          updated.longitude = wgs.longitude.toFixed(8);
        } catch {}
      }
    }
    setForm(updated);
  }

  async function handleSave() {
    if (!user || !form.point_id.trim()) return;
    setSaving(true);
    try {
      const payload = {
        project_id: projectId,
        user_id: user.id,
        point_id: form.point_id.trim(),
        description: form.description || null,
        easting: form.easting ? parseFloat(form.easting) : null,
        northing: form.northing ? parseFloat(form.northing) : null,
        elevation: form.elevation ? parseFloat(form.elevation) : null,
        latitude: form.latitude ? parseFloat(form.latitude) : null,
        longitude: form.longitude ? parseFloat(form.longitude) : null,
        accuracy_horizontal: form.accuracy_horizontal ? parseFloat(form.accuracy_horizontal) : null,
        accuracy_vertical: form.accuracy_vertical ? parseFloat(form.accuracy_vertical) : null,
        monument_type: form.monument_type,
        date_established: form.date_established || null,
        established_by: form.established_by || null,
        surveyor_name: form.surveyor_name || null,
      };

      if (editId) {
        const { error } = await supabase
          .from('ground_control_points')
          .update(payload)
          .eq('id', editId);
        if (error) throw error;
        showStatus('success', 'GCP updated');
      } else {
        const { error } = await supabase
          .from('ground_control_points')
          .insert(payload);
        if (error) throw error;
        showStatus('success', 'GCP added');
      }
      setShowForm(false);
      loadGCPs();
    } catch (err) {
      showStatus('error', 'Failed to save GCP');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this GCP? This cannot be undone.')) return;
    setDeletingId(id);
    await supabase.from('ground_control_points').delete().eq('id', id);
    setDeletingId(null);
    loadGCPs();
    showStatus('success', 'GCP deleted');
  }

  const s = {
    label: { fontSize: 11, fontWeight: 600, color: '#94A3B8', marginBottom: 4, display: 'block' as const, letterSpacing: '0.05em', textTransform: 'uppercase' as const },
    input: {
      width: '100%', boxSizing: 'border-box' as const,
      background: 'rgba(255,255,255,0.04)',
      border: '1px solid rgba(255,255,255,0.1)',
      borderRadius: 8, padding: '8px 12px',
      fontSize: 13, color: '#F1F5F9', outline: 'none',
    },
    select: {
      width: '100%', boxSizing: 'border-box' as const,
      background: '#0F172A',
      border: '1px solid rgba(255,255,255,0.1)',
      borderRadius: 8, padding: '8px 12px',
      fontSize: 13, color: '#F1F5F9', outline: 'none',
    },
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40 }}>
        <Loader2 style={{ width: 22, height: 22, color: '#00D4FF', animationName: 'spin', animationDuration: '1s', animationIterationCount: 'infinite' }} className="animate-spin" />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Triangle style={{ width: 15, height: 15, color: '#3B82F6' }} />
            <h3 style={{ fontSize: 13, fontWeight: 700, color: '#F1F5F9', margin: 0 }}>Ground Control Points</h3>
            <span style={{ fontSize: 11, background: 'rgba(59,130,246,0.15)', color: '#60A5FA', border: '1px solid rgba(59,130,246,0.3)', borderRadius: 6, padding: '1px 8px' }}>{gcps.length}</span>
          </div>
          <p style={{ fontSize: 11, color: '#475569', marginTop: 3, marginLeft: 23 }}>PRS92 / WGS84 control points for photogrammetry processing</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {gcps.length > 0 && (
            <button
              onClick={() => exportGCPFile(projectId, gcps, 'full')}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', fontSize: 11, fontWeight: 600, borderRadius: 8, border: '1px solid rgba(251,191,36,0.3)', color: '#FBBF24', background: 'rgba(251,191,36,0.06)', cursor: 'pointer' }}
              title="Export gcp_list.txt for WebODM processing"
            >
              <Download style={{ width: 13, height: 13 }} /> Export gcp_list.txt (WebODM)
            </button>
          )}
          <button
            onClick={openAdd}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', fontSize: 11, fontWeight: 700, borderRadius: 8, border: '1px solid rgba(0,212,255,0.4)', color: '#00D4FF', background: 'rgba(0,212,255,0.1)', cursor: 'pointer' }}
          >
            <Plus style={{ width: 13, height: 13 }} /> Add GCP
          </button>
        </div>
      </div>

      {/* Status */}
      {statusMsg && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 8, fontSize: 12, fontWeight: 500, background: statusMsg.type === 'success' ? 'rgba(52,211,153,0.08)' : 'rgba(248,113,113,0.08)', border: `1px solid ${statusMsg.type === 'success' ? 'rgba(52,211,153,0.25)' : 'rgba(248,113,113,0.25)'}`, color: statusMsg.type === 'success' ? '#34D399' : '#F87171' }}>
          {statusMsg.type === 'success' ? <CheckCircle style={{ width: 14, height: 14 }} /> : <AlertCircle style={{ width: 14, height: 14 }} />}
          {statusMsg.text}
        </div>
      )}

      {/* Add/Edit Form */}
      {showForm && (
        <div style={{ background: 'rgba(15,23,42,0.95)', border: '1px solid rgba(0,212,255,0.25)', borderRadius: 14, padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <h4 style={{ fontSize: 13, fontWeight: 700, color: '#00D4FF', margin: 0 }}>
              {editId ? 'Edit GCP' : 'Add New GCP'}
            </h4>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => setInputMode(inputMode === 'wgs84' ? 'prs92' : 'wgs84')}
                style={{ fontSize: 10, fontWeight: 700, padding: '4px 10px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.15)', color: '#94A3B8', background: 'rgba(255,255,255,0.05)', cursor: 'pointer', letterSpacing: '0.05em' }}
              >
                Input: {inputMode === 'wgs84' ? 'WGS84' : 'PRS92'} (click to switch)
              </button>
              <button onClick={() => setShowForm(false)} style={{ padding: 6, borderRadius: 6, border: 'none', background: 'transparent', color: '#475569', cursor: 'pointer' }}>
                <X style={{ width: 15, height: 15 }} />
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            {/* Row 1: Point ID, Monument Type, Elevation */}
            <div>
              <label style={s.label}>Point ID *</label>
              <input style={s.input} placeholder="e.g. GCP-01" value={form.point_id} onChange={e => setForm({ ...form, point_id: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Monument Type</label>
              <select style={s.select} value={form.monument_type} onChange={e => setForm({ ...form, monument_type: e.target.value })}>
                {MONUMENT_TYPES.map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label style={s.label}>Elevation (m)</label>
              <input style={s.input} type="number" step="0.001" placeholder="125.500" value={form.elevation} onChange={e => setForm({ ...form, elevation: e.target.value })} />
            </div>

            {/* Row 2: Coordinates */}
            {inputMode === 'wgs84' ? (
              <>
                <div>
                  <label style={s.label}>Latitude (WGS84 DD)</label>
                  <input style={s.input} type="number" step="0.00000001" placeholder="14.59583333" value={form.latitude}
                    onChange={e => syncCoords('latitude', e.target.value)} />
                </div>
                <div>
                  <label style={s.label}>Longitude (WGS84 DD)</label>
                  <input style={s.input} type="number" step="0.00000001" placeholder="121.03472222" value={form.longitude}
                    onChange={e => syncCoords('longitude', e.target.value)} />
                </div>
                <div>
                  <label style={s.label}>PTM Zone (auto)</label>
                  <input style={{ ...s.input, opacity: 0.6 }} readOnly value={form.zone ? `Zone ${form.zone}` : '—'} />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label style={s.label}>Easting (PRS92, m)</label>
                  <input style={s.input} type="number" step="0.001" placeholder="312500.000" value={form.easting}
                    onChange={e => syncCoords('easting', e.target.value)} />
                </div>
                <div>
                  <label style={s.label}>Northing (PRS92, m)</label>
                  <input style={s.input} type="number" step="0.001" placeholder="1612500.000" value={form.northing}
                    onChange={e => syncCoords('northing', e.target.value)} />
                </div>
                <div>
                  <label style={s.label}>PTM Zone</label>
                  <select style={s.select} value={form.zone} onChange={e => syncCoords('zone', e.target.value)}>
                    {[1, 2, 3, 4, 5].map(z => <option key={z} value={z}>Zone {z} (CM={[117,119,121,123,125][z-1]}°E)</option>)}
                  </select>
                </div>
              </>
            )}

            {/* Computed (read-only) other system */}
            {inputMode === 'wgs84' && (form.easting || form.northing) && (
              <>
                <div>
                  <label style={{ ...s.label, color: '#475569' }}>Easting (PRS92, computed)</label>
                  <input style={{ ...s.input, opacity: 0.5 }} readOnly value={form.easting ? `${parseFloat(form.easting).toFixed(3)} m` : ''} />
                </div>
                <div>
                  <label style={{ ...s.label, color: '#475569' }}>Northing (PRS92, computed)</label>
                  <input style={{ ...s.input, opacity: 0.5 }} readOnly value={form.northing ? `${parseFloat(form.northing).toFixed(3)} m` : ''} />
                </div>
                <div />
              </>
            )}
            {inputMode === 'prs92' && (form.latitude || form.longitude) && (
              <>
                <div>
                  <label style={{ ...s.label, color: '#475569' }}>Latitude (WGS84, computed)</label>
                  <input style={{ ...s.input, opacity: 0.5 }} readOnly value={form.latitude ? `${parseFloat(form.latitude).toFixed(8)}°` : ''} />
                </div>
                <div>
                  <label style={{ ...s.label, color: '#475569' }}>Longitude (WGS84, computed)</label>
                  <input style={{ ...s.input, opacity: 0.5 }} readOnly value={form.longitude ? `${parseFloat(form.longitude).toFixed(8)}°` : ''} />
                </div>
                <div />
              </>
            )}

            {/* Accuracy */}
            <div>
              <label style={s.label}>H. Accuracy (m)</label>
              <input style={s.input} type="number" step="0.001" placeholder="0.050" value={form.accuracy_horizontal} onChange={e => setForm({ ...form, accuracy_horizontal: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>V. Accuracy (m)</label>
              <input style={s.input} type="number" step="0.001" placeholder="0.100" value={form.accuracy_vertical} onChange={e => setForm({ ...form, accuracy_vertical: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Date Established</label>
              <input style={s.input} type="date" value={form.date_established} onChange={e => setForm({ ...form, date_established: e.target.value })} />
            </div>

            {/* Text fields */}
            <div>
              <label style={s.label}>Established By</label>
              <input style={s.input} placeholder="Agency / person" value={form.established_by} onChange={e => setForm({ ...form, established_by: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Surveyor</label>
              <input style={s.input} placeholder="GE Name" value={form.surveyor_name} onChange={e => setForm({ ...form, surveyor_name: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Description</label>
              <input style={s.input} placeholder="Location notes" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
            <button
              onClick={() => setShowForm(false)}
              style={{ padding: '8px 18px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', color: '#475569', background: 'transparent', cursor: 'pointer', fontSize: 12 }}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saving || !form.point_id.trim()}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 20px', borderRadius: 8, border: '1px solid rgba(0,212,255,0.4)', color: '#00D4FF', background: 'rgba(0,212,255,0.12)', cursor: 'pointer', fontSize: 12, fontWeight: 700, opacity: saving || !form.point_id.trim() ? 0.5 : 1 }}
            >
              {saving ? <Loader2 style={{ width: 13, height: 13 }} className="animate-spin" /> : <Save style={{ width: 13, height: 13 }} />}
              {editId ? 'Update' : 'Save GCP'}
            </button>
          </div>
        </div>
      )}

      {/* GCP Table */}
      {gcps.length === 0 && !showForm ? (
        <div style={{ textAlign: 'center', padding: '40px 20px', border: '2px dashed rgba(59,130,246,0.2)', borderRadius: 12 }}>
          <Triangle style={{ width: 28, height: 28, color: '#334155', margin: '0 auto 12px' }} />
          <p style={{ color: '#475569', fontSize: 13, marginBottom: 6 }}>No Ground Control Points</p>
          <p style={{ color: '#334155', fontSize: 12 }}>Add GCPs manually or import a CSV file. GCPs improve orthophoto accuracy.</p>
        </div>
      ) : gcps.length > 0 ? (
        <div style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: 'rgba(0,0,0,0.3)' }}>
                {['Point ID', 'Type', 'Latitude', 'Longitude', 'Easting (m)', 'Northing (m)', 'Elev. (m)', 'H.Acc', ''].map((h, i) => (
                  <th key={i} style={{ padding: '8px 12px', textAlign: i >= 2 && i <= 7 ? 'right' : 'left', fontSize: 10, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.07em', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {gcps.map(gcp => (
                <React.Fragment key={gcp.id}>
                  <tr
                    onClick={() => setExpandedId(expandedId === gcp.id ? null : gcp.id)}
                    style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', cursor: 'pointer', transition: 'background 0.1s' }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.02)'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                  >
                    <td style={{ padding: '8px 12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <div style={{ width: 6, height: 6, background: '#3B82F6', borderRadius: '50%', flexShrink: 0 }} />
                        <span style={{ color: '#F1F5F9', fontWeight: 600 }}>{gcp.point_id}</span>
                      </div>
                    </td>
                    <td style={{ padding: '8px 12px', color: '#94A3B8' }}>{gcp.monument_type}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', color: '#94A3B8', fontFamily: 'monospace' }}>{gcp.latitude?.toFixed(6) ?? '—'}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', color: '#94A3B8', fontFamily: 'monospace' }}>{gcp.longitude?.toFixed(6) ?? '—'}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', color: '#60A5FA', fontFamily: 'monospace' }}>{gcp.easting?.toFixed(3) ?? '—'}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', color: '#60A5FA', fontFamily: 'monospace' }}>{gcp.northing?.toFixed(3) ?? '—'}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', color: '#94A3B8', fontFamily: 'monospace' }}>{gcp.elevation?.toFixed(3) ?? '—'}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', color: gcp.accuracy_horizontal && gcp.accuracy_horizontal <= 0.05 ? '#34D399' : '#FBBF24', fontFamily: 'monospace', fontSize: 11 }}>
                      {gcp.accuracy_horizontal ? `±${gcp.accuracy_horizontal.toFixed(3)}` : '—'}
                    </td>
                    <td style={{ padding: '8px 8px' }}>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        {expandedId === gcp.id ? <ChevronUp style={{ width: 12, height: 12, color: '#475569' }} /> : <ChevronDown style={{ width: 12, height: 12, color: '#475569' }} />}
                        <button
                          onClick={e => { e.stopPropagation(); openEdit(gcp); }}
                          style={{ padding: 4, border: 'none', background: 'transparent', color: '#475569', cursor: 'pointer', borderRadius: 4 }}
                          title="Edit"
                        >
                          <Edit3 style={{ width: 12, height: 12 }} />
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); handleDelete(gcp.id); }}
                          disabled={deletingId === gcp.id}
                          style={{ padding: 4, border: 'none', background: 'transparent', color: '#F87171', cursor: 'pointer', borderRadius: 4, opacity: deletingId === gcp.id ? 0.5 : 1 }}
                          title="Delete"
                        >
                          {deletingId === gcp.id ? <Loader2 style={{ width: 12, height: 12 }} className="animate-spin" /> : <Trash2 style={{ width: 12, height: 12 }} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                  {expandedId === gcp.id && (
                    <tr key={`${gcp.id}-expand`}>
                      <td colSpan={9} style={{ padding: '10px 20px', background: 'rgba(59,130,246,0.04)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px 20px', fontSize: 11 }}>
                          {[
                            ['Description', gcp.description || '—'],
                            ['Established By', gcp.established_by || '—'],
                            ['Surveyor', gcp.surveyor_name || '—'],
                            ['Date Established', gcp.date_established || '—'],
                            ['V. Accuracy', gcp.accuracy_vertical ? `±${gcp.accuracy_vertical.toFixed(3)} m` : '—'],
                            ['Zone (PTM)', gcp.longitude ? `Zone ${detectPTMZone(gcp.longitude)}` : '—'],
                            ['Added', new Date(gcp.created_at).toLocaleDateString()],
                            ['Updated', new Date(gcp.updated_at).toLocaleDateString()],
                          ].map(([label, val]) => (
                            <div key={label}>
                              <span style={{ color: '#475569' }}>{label}: </span>
                              <span style={{ color: '#94A3B8' }}>{val}</span>
                            </div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
