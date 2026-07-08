import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { Save, Plus, Trash2, CreditCard as Edit3, ChevronDown, ChevronUp, Loader2, AlertCircle, CheckCircle, FileText, X } from 'lucide-react';
import { detectIsland } from '../utils/coordinateConversion';

export interface CadastralRecord {
  id: string;
  project_id: string;
  user_id: string;
  parcel_id: string | null;
  lot_no: string | null;
  block_no: string | null;
  survey_no: string | null;
  title_no: string | null;
  registered_owner: string | null;
  registration_date: string | null;
  survey_authority: string | null;
  previous_survey_no: string | null;
  adjoining_owners: AdjoiningOwner[];
  barangay: string | null;
  municipality: string | null;
  province: string | null;
  island: string | null;
  land_classification: string | null;
  land_use: string | null;
  tax_declaration_no: string | null;
  assessed_value: number | null;
  reference_documents: string[];
  created_at: string;
  updated_at: string;
}

export interface AdjoiningOwner {
  line: string;
  name: string;
  description: string;
}

const LAND_CLASSIFICATIONS = [
  'Agricultural', 'Residential', 'Commercial', 'Industrial',
  'Timberland', 'Mineral', 'National Park', 'Public Land', 'Other',
];

const LAND_USES = [
  'Farming', 'Residential', 'Commercial', 'Industrial',
  'Vacant', 'Mixed Use', 'Conservation', 'Other',
];

interface Props {
  projectId: string;
  projectLat?: number;
  projectLon?: number;
}

const EMPTY_FORM = {
  parcel_id: '',
  lot_no: '',
  block_no: '',
  survey_no: '',
  title_no: '',
  registered_owner: '',
  registration_date: '',
  survey_authority: '',
  previous_survey_no: '',
  barangay: '',
  municipality: '',
  province: '',
  island: '',
  land_classification: '',
  land_use: '',
  tax_declaration_no: '',
  assessed_value: '',
};

export default function CadastralDataForm({ projectId, projectLat, projectLon }: Props) {
  const { user } = useAuth();
  const [records, setRecords] = useState<CadastralRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [adjoiningOwners, setAdjoiningOwners] = useState<AdjoiningOwner[]>([]);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const showStatus = (type: 'success' | 'error', text: string) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 3000);
  };

  useEffect(() => { loadRecords(); }, [projectId]);

  async function loadRecords() {
    setLoading(true);
    const { data, error } = await supabase
      .from('cadastral_data')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: true });
    if (!error) {
      setRecords((data || []).map(r => ({
        ...r,
        adjoining_owners: Array.isArray(r.adjoining_owners) ? r.adjoining_owners : [],
        reference_documents: Array.isArray(r.reference_documents) ? r.reference_documents : [],
      })));
    }
    setLoading(false);
  }

  function openAdd() {
    setEditId(null);
    const island = projectLat && projectLon ? detectIsland(projectLat, projectLon) : '';
    setForm({ ...EMPTY_FORM, island });
    setAdjoiningOwners([]);
    setShowForm(true);
  }

  function openEdit(rec: CadastralRecord) {
    setEditId(rec.id);
    setForm({
      parcel_id: rec.parcel_id || '',
      lot_no: rec.lot_no || '',
      block_no: rec.block_no || '',
      survey_no: rec.survey_no || '',
      title_no: rec.title_no || '',
      registered_owner: rec.registered_owner || '',
      registration_date: rec.registration_date || '',
      survey_authority: rec.survey_authority || '',
      previous_survey_no: rec.previous_survey_no || '',
      barangay: rec.barangay || '',
      municipality: rec.municipality || '',
      province: rec.province || '',
      island: rec.island || '',
      land_classification: rec.land_classification || '',
      land_use: rec.land_use || '',
      tax_declaration_no: rec.tax_declaration_no || '',
      assessed_value: rec.assessed_value?.toString() || '',
    });
    setAdjoiningOwners(rec.adjoining_owners || []);
    setShowForm(true);
  }

  async function handleSave() {
    if (!user) return;
    setSaving(true);
    try {
      const payload = {
        project_id: projectId,
        user_id: user.id,
        parcel_id: form.parcel_id || null,
        lot_no: form.lot_no || null,
        block_no: form.block_no || null,
        survey_no: form.survey_no || null,
        title_no: form.title_no || null,
        registered_owner: form.registered_owner || null,
        registration_date: form.registration_date || null,
        survey_authority: form.survey_authority || null,
        previous_survey_no: form.previous_survey_no || null,
        adjoining_owners: adjoiningOwners,
        barangay: form.barangay || null,
        municipality: form.municipality || null,
        province: form.province || null,
        island: form.island || null,
        land_classification: form.land_classification || null,
        land_use: form.land_use || null,
        tax_declaration_no: form.tax_declaration_no || null,
        assessed_value: form.assessed_value ? parseFloat(form.assessed_value) : null,
        reference_documents: [],
      };

      if (editId) {
        const { error } = await supabase.from('cadastral_data').update(payload).eq('id', editId);
        if (error) throw error;
        showStatus('success', 'Cadastral data updated');
      } else {
        const { error } = await supabase.from('cadastral_data').insert(payload);
        if (error) throw error;
        showStatus('success', 'Cadastral data saved');
      }
      setShowForm(false);
      loadRecords();
    } catch (err) {
      showStatus('error', 'Failed to save cadastral data');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this cadastral record?')) return;
    setDeletingId(id);
    await supabase.from('cadastral_data').delete().eq('id', id);
    setDeletingId(null);
    loadRecords();
    showStatus('success', 'Record deleted');
  }

  function addAdjoiningOwner() {
    setAdjoiningOwners([...adjoiningOwners, { line: '', name: '', description: '' }]);
  }

  function updateAdjoining(idx: number, field: keyof AdjoiningOwner, value: string) {
    const updated = adjoiningOwners.map((ao, i) => i === idx ? { ...ao, [field]: value } : ao);
    setAdjoiningOwners(updated);
  }

  function removeAdjoining(idx: number) {
    setAdjoiningOwners(adjoiningOwners.filter((_, i) => i !== idx));
  }

  const s = {
    label: { fontSize: 11, fontWeight: 600, color: '#94A3B8', marginBottom: 4, display: 'block' as const, letterSpacing: '0.05em', textTransform: 'uppercase' as const },
    input: { width: '100%', boxSizing: 'border-box' as const, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 12px', fontSize: 13, color: '#F1F5F9', outline: 'none' },
    select: { width: '100%', boxSizing: 'border-box' as const, background: '#0F172A', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 12px', fontSize: 13, color: '#F1F5F9', outline: 'none' },
    sectionTitle: { fontSize: 10, fontWeight: 700, color: '#475569', letterSpacing: '0.12em', textTransform: 'uppercase' as const, marginBottom: 10, marginTop: 6 },
  };

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40 }}>
      <Loader2 style={{ width: 22, height: 22, color: '#00D4FF' }} className="animate-spin" />
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileText style={{ width: 15, height: 15, color: '#F59E0B' }} />
            <h3 style={{ fontSize: 13, fontWeight: 700, color: '#F1F5F9', margin: 0 }}>Cadastral Data</h3>
            <span style={{ fontSize: 11, background: 'rgba(245,158,11,0.15)', color: '#FCD34D', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 6, padding: '1px 8px' }}>{records.length}</span>
          </div>
          <p style={{ fontSize: 11, color: '#475569', marginTop: 3, marginLeft: 23 }}>TCT/OCT numbers, ownership, adjoining boundaries</p>
        </div>
        <button
          onClick={openAdd}
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', fontSize: 11, fontWeight: 700, borderRadius: 8, border: '1px solid rgba(245,158,11,0.35)', color: '#FCD34D', background: 'rgba(245,158,11,0.08)', cursor: 'pointer' }}
        >
          <Plus style={{ width: 13, height: 13 }} /> Add Record
        </button>
      </div>

      {/* Status */}
      {statusMsg && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 8, fontSize: 12, fontWeight: 500, background: statusMsg.type === 'success' ? 'rgba(52,211,153,0.08)' : 'rgba(248,113,113,0.08)', border: `1px solid ${statusMsg.type === 'success' ? 'rgba(52,211,153,0.25)' : 'rgba(248,113,113,0.25)'}`, color: statusMsg.type === 'success' ? '#34D399' : '#F87171' }}>
          {statusMsg.type === 'success' ? <CheckCircle style={{ width: 14, height: 14 }} /> : <AlertCircle style={{ width: 14, height: 14 }} />}
          {statusMsg.text}
        </div>
      )}

      {/* Form */}
      {showForm && (
        <div style={{ background: 'rgba(15,23,42,0.95)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: 14, padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <h4 style={{ fontSize: 13, fontWeight: 700, color: '#FCD34D', margin: 0 }}>
              {editId ? 'Edit Cadastral Record' : 'New Cadastral Record'}
            </h4>
            <button onClick={() => setShowForm(false)} style={{ padding: 6, border: 'none', background: 'transparent', color: '#475569', cursor: 'pointer' }}>
              <X style={{ width: 15, height: 15 }} />
            </button>
          </div>

          {/* Section: Parcel Identification */}
          <p style={s.sectionTitle}>Parcel Identification</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 20 }}>
            <div>
              <label style={s.label}>Parcel ID</label>
              <input style={s.input} placeholder="e.g. Lot 1, Psd-12345" value={form.parcel_id} onChange={e => setForm({ ...form, parcel_id: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Lot No.</label>
              <input style={s.input} placeholder="Lot 1" value={form.lot_no} onChange={e => setForm({ ...form, lot_no: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Block No.</label>
              <input style={s.input} placeholder="Block A" value={form.block_no} onChange={e => setForm({ ...form, block_no: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Survey No.</label>
              <input style={s.input} placeholder="Psd-04-012345" value={form.survey_no} onChange={e => setForm({ ...form, survey_no: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>TCT / OCT No.</label>
              <input style={s.input} placeholder="TCT No. T-12345" value={form.title_no} onChange={e => setForm({ ...form, title_no: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Previous Survey No.</label>
              <input style={s.input} placeholder="Old survey ref" value={form.previous_survey_no} onChange={e => setForm({ ...form, previous_survey_no: e.target.value })} />
            </div>
          </div>

          {/* Section: Ownership */}
          <p style={s.sectionTitle}>Ownership Information</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 20 }}>
            <div style={{ gridColumn: 'span 2' }}>
              <label style={s.label}>Registered Owner</label>
              <input style={s.input} placeholder="Full name of registered owner" value={form.registered_owner} onChange={e => setForm({ ...form, registered_owner: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Registration Date</label>
              <input style={s.input} type="date" value={form.registration_date} onChange={e => setForm({ ...form, registration_date: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Survey Authority</label>
              <input style={s.input} placeholder="Survey auth. no." value={form.survey_authority} onChange={e => setForm({ ...form, survey_authority: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Tax Declaration No.</label>
              <input style={s.input} placeholder="TD No." value={form.tax_declaration_no} onChange={e => setForm({ ...form, tax_declaration_no: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Assessed Value (PHP)</label>
              <input style={s.input} type="number" placeholder="1500000" value={form.assessed_value} onChange={e => setForm({ ...form, assessed_value: e.target.value })} />
            </div>
          </div>

          {/* Section: Location */}
          <p style={s.sectionTitle}>Location</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
            <div>
              <label style={s.label}>Barangay</label>
              <input style={s.input} placeholder="Brgy. Name" value={form.barangay} onChange={e => setForm({ ...form, barangay: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Municipality / City</label>
              <input style={s.input} placeholder="Municipality" value={form.municipality} onChange={e => setForm({ ...form, municipality: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Province</label>
              <input style={s.input} placeholder="Province" value={form.province} onChange={e => setForm({ ...form, province: e.target.value })} />
            </div>
            <div>
              <label style={s.label}>Island Group</label>
              <select style={s.select} value={form.island} onChange={e => setForm({ ...form, island: e.target.value })}>
                <option value="">Select...</option>
                <option value="Luzon">Luzon</option>
                <option value="Visayas">Visayas</option>
                <option value="Mindanao">Mindanao</option>
              </select>
            </div>
          </div>

          {/* Section: Land Classification */}
          <p style={s.sectionTitle}>Land Classification</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, marginBottom: 20 }}>
            <div>
              <label style={s.label}>Land Classification</label>
              <select style={s.select} value={form.land_classification} onChange={e => setForm({ ...form, land_classification: e.target.value })}>
                <option value="">Select...</option>
                {LAND_CLASSIFICATIONS.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label style={s.label}>Land Use</label>
              <select style={s.select} value={form.land_use} onChange={e => setForm({ ...form, land_use: e.target.value })}>
                <option value="">Select...</option>
                {LAND_USES.map(u => <option key={u}>{u}</option>)}
              </select>
            </div>
          </div>

          {/* Section: Adjoining Owners */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <p style={{ ...s.sectionTitle, margin: 0 }}>Adjoining Owners / Boundaries</p>
            <button
              onClick={addAdjoiningOwner}
              style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, padding: '4px 10px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.12)', color: '#94A3B8', background: 'transparent', cursor: 'pointer' }}
            >
              <Plus style={{ width: 12, height: 12 }} /> Add
            </button>
          </div>
          {adjoiningOwners.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '80px 1fr 1fr 32px', gap: 8 }}>
                {['Line', 'Owner Name', 'Description', ''].map(h => (
                  <span key={h} style={{ fontSize: 10, color: '#475569', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{h}</span>
                ))}
              </div>
              {adjoiningOwners.map((ao, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '80px 1fr 1fr 32px', gap: 8 }}>
                  <input style={s.input} placeholder="1-2" value={ao.line} onChange={e => updateAdjoining(i, 'line', e.target.value)} />
                  <input style={s.input} placeholder="Juan Dela Cruz" value={ao.name} onChange={e => updateAdjoining(i, 'name', e.target.value)} />
                  <input style={s.input} placeholder="Old fence / creek" value={ao.description} onChange={e => updateAdjoining(i, 'description', e.target.value)} />
                  <button onClick={() => removeAdjoining(i)} style={{ padding: 6, border: 'none', background: 'transparent', color: '#F87171', cursor: 'pointer' }}>
                    <X style={{ width: 13, height: 13 }} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Save/Cancel */}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
            <button
              onClick={() => setShowForm(false)}
              style={{ padding: '8px 18px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', color: '#475569', background: 'transparent', cursor: 'pointer', fontSize: 12 }}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 20px', borderRadius: 8, border: '1px solid rgba(245,158,11,0.4)', color: '#FCD34D', background: 'rgba(245,158,11,0.12)', cursor: 'pointer', fontSize: 12, fontWeight: 700, opacity: saving ? 0.5 : 1 }}
            >
              {saving ? <Loader2 style={{ width: 13, height: 13 }} className="animate-spin" /> : <Save style={{ width: 13, height: 13 }} />}
              {editId ? 'Update' : 'Save Record'}
            </button>
          </div>
        </div>
      )}

      {/* Records List */}
      {records.length === 0 && !showForm ? (
        <div style={{ textAlign: 'center', padding: '40px 20px', border: '2px dashed rgba(245,158,11,0.2)', borderRadius: 12 }}>
          <FileText style={{ width: 28, height: 28, color: '#334155', margin: '0 auto 12px' }} />
          <p style={{ color: '#475569', fontSize: 13, marginBottom: 6 }}>No cadastral data</p>
          <p style={{ color: '#334155', fontSize: 12 }}>Add title information, lot numbers, and adjoining owner data for official survey returns.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {records.map(rec => (
            <div key={rec.id} style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
              <div
                onClick={() => setExpandedId(expandedId === rec.id ? null : rec.id)}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', cursor: 'pointer', background: expandedId === rec.id ? 'rgba(245,158,11,0.05)' : 'transparent', transition: 'background 0.15s' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#F59E0B', flexShrink: 0 }} />
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 600, color: '#F1F5F9', margin: 0 }}>
                      {rec.parcel_id || rec.lot_no ? [rec.lot_no && `Lot ${rec.lot_no}`, rec.block_no && `Blk ${rec.block_no}`, rec.parcel_id].filter(Boolean).join(' · ') : 'Untitled Record'}
                    </p>
                    <p style={{ fontSize: 11, color: '#475569', margin: 0, marginTop: 2 }}>
                      {[rec.barangay, rec.municipality, rec.province].filter(Boolean).join(', ') || 'No location'}
                      {rec.title_no && ` · ${rec.title_no}`}
                    </p>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {rec.registered_owner && (
                    <span style={{ fontSize: 11, color: '#94A3B8' }}>{rec.registered_owner}</span>
                  )}
                  <button onClick={e => { e.stopPropagation(); openEdit(rec); }} style={{ padding: 5, border: 'none', background: 'transparent', color: '#475569', cursor: 'pointer' }}>
                    <Edit3 style={{ width: 13, height: 13 }} />
                  </button>
                  <button onClick={e => { e.stopPropagation(); handleDelete(rec.id); }} disabled={deletingId === rec.id} style={{ padding: 5, border: 'none', background: 'transparent', color: '#F87171', cursor: 'pointer', opacity: deletingId === rec.id ? 0.5 : 1 }}>
                    {deletingId === rec.id ? <Loader2 style={{ width: 13, height: 13 }} className="animate-spin" /> : <Trash2 style={{ width: 13, height: 13 }} />}
                  </button>
                  {expandedId === rec.id ? <ChevronUp style={{ width: 13, height: 13, color: '#475569' }} /> : <ChevronDown style={{ width: 13, height: 13, color: '#475569' }} />}
                </div>
              </div>

              {expandedId === rec.id && (
                <div style={{ padding: '14px 20px', borderTop: '1px solid rgba(255,255,255,0.06)', background: 'rgba(0,0,0,0.2)' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px 24px', fontSize: 12, marginBottom: 12 }}>
                    {[
                      ['Survey No.', rec.survey_no],
                      ['Previous Survey', rec.previous_survey_no],
                      ['Survey Authority', rec.survey_authority],
                      ['Tax Decl. No.', rec.tax_declaration_no],
                      ['Assessed Value', rec.assessed_value ? `₱${rec.assessed_value.toLocaleString()}` : null],
                      ['Land Classification', rec.land_classification],
                      ['Land Use', rec.land_use],
                      ['Island Group', rec.island],
                      ['Registration Date', rec.registration_date ? new Date(rec.registration_date).toLocaleDateString() : null],
                    ].map(([label, val]) => val ? (
                      <div key={label as string}>
                        <span style={{ color: '#475569' }}>{label}: </span>
                        <span style={{ color: '#94A3B8' }}>{val}</span>
                      </div>
                    ) : null)}
                  </div>
                  {rec.adjoining_owners.length > 0 && (
                    <div>
                      <p style={{ fontSize: 10, fontWeight: 700, color: '#475569', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 8 }}>Adjoining Owners</p>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                        <thead>
                          <tr>
                            {['Line', 'Owner', 'Description'].map(h => (
                              <th key={h} style={{ textAlign: 'left', padding: '4px 10px', color: '#475569', fontWeight: 600, fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rec.adjoining_owners.map((ao, i) => (
                            <tr key={i} style={{ borderTop: '1px solid rgba(255,255,255,0.04)' }}>
                              <td style={{ padding: '5px 10px', color: '#60A5FA', fontFamily: 'monospace' }}>{ao.line}</td>
                              <td style={{ padding: '5px 10px', color: '#F1F5F9' }}>{ao.name}</td>
                              <td style={{ padding: '5px 10px', color: '#475569' }}>{ao.description}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
