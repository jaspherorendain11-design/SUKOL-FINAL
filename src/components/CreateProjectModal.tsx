import { useState, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { X, MapPin, Calendar, User, Paperclip, ChevronDown, ChevronUp, Plus } from 'lucide-react';

interface CreateProjectModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

export default function CreateProjectModal({ onClose, onSuccess }: CreateProjectModalProps) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [gcpFile, setGcpFile] = useState<File | null>(null);
  const gcpInputRef = useRef<HTMLInputElement>(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    surveyorName: '',
    flightDate: '',
    latitude: '',
    longitude: '',
  });

  const handleGcpSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setGcpFile(f);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setLoading(true);

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) {
        await supabase.auth.refreshSession();
      }

      let gcpFilePath: string | null = null;
      if (gcpFile) {
        const gcpId = crypto.randomUUID();
        const ext = gcpFile.name.split('.').pop() || 'txt';
        const gcpPath = `gcp/${user.id}/${gcpId}.${ext}`;
        const { error: gcpErr } = await supabase.storage
          .from('uav-images')
          .upload(gcpPath, gcpFile, { contentType: gcpFile.type || 'text/plain', upsert: false });
        if (!gcpErr) {
          gcpFilePath = `uav-images/${gcpPath}`;
        }
      }

      let projectId: string | null = null;

      if (formData.latitude && formData.longitude) {
        const { data, error } = await supabase.rpc('create_project', {
          p_user_id: user.id,
          p_name: formData.name,
          p_description: formData.description || null,
          p_longitude: parseFloat(formData.longitude),
          p_latitude: parseFloat(formData.latitude),
        });
        if (error) throw error;
        projectId = data;
      } else {
        const { data, error } = await supabase.from('projects').insert({
          user_id: user.id,
          name: formData.name,
          description: formData.description || null,
          location: null,
        }).select('id').maybeSingle();
        if (error) throw error;
        projectId = data?.id ?? null;
      }

      if (projectId && (formData.surveyorName || formData.flightDate || gcpFilePath)) {
        await supabase.from('projects').update({
          surveyor_name: formData.surveyorName || null,
          flight_date: formData.flightDate || null,
          gcp_file_path: gcpFilePath,
        }).eq('id', projectId);
      }

      onSuccess();
    } catch (error: unknown) {
      console.error('Error creating project:', error);
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.toLowerCase().includes('jwt') || msg.toLowerCase().includes('expired')) {
        await supabase.auth.signOut();
        alert('Your session has expired. Please log in again.');
      } else {
        alert('Failed to create project. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const inputStyle = {
    background: 'rgba(0,0,0,0.4)',
    border: '1px solid rgba(255,255,255,0.08)',
    color: '#E2E8F0',
    borderRadius: '6px',
    fontFamily: 'inherit',
  };

  const focusIn = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    e.target.style.borderColor = 'rgba(0,212,255,0.5)';
    e.target.style.boxShadow = '0 0 0 3px rgba(0,212,255,0.08)';
  };
  const focusOut = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    e.target.style.borderColor = 'rgba(255,255,255,0.08)';
    e.target.style.boxShadow = 'none';
  };

  return (
    <div className="fixed inset-0 flex items-center justify-center p-4 z-50" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)' }}>
      <div
        className="w-full max-w-lg overflow-hidden"
        style={{
          background: 'rgba(15,23,42,0.98)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: '12px',
          boxShadow: '0 24px 64px rgba(0,0,0,0.6)',
        }}
      >
        <div
          className="flex items-center justify-between px-6 py-4"
          style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 flex items-center justify-center rounded-lg" style={{ background: 'rgba(0,212,255,0.1)', border: '1px solid rgba(0,212,255,0.2)' }}>
              <Plus className="w-4 h-4" style={{ color: '#00D4FF' }} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-wide" style={{ color: '#F1F5F9' }}>NEW PROJECT</h2>
              <p className="text-[10px] uppercase tracking-widest" style={{ color: '#475569' }}>Survey Configuration</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center rounded-lg transition"
            style={{ color: '#475569', background: 'rgba(255,255,255,0.04)' }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.color = '#E2E8F0'; (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.08)'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = '#475569'; (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.04)'; }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <div>
            <label htmlFor="name" className="block text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: '#475569' }}>
              Project Name <span style={{ color: '#F87171' }}>*</span>
            </label>
            <input
              id="name" type="text" required
              value={formData.name}
              onChange={e => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm outline-none transition-all duration-150"
              style={inputStyle}
              placeholder="e.g. Barangay Sta. Cruz Survey 2026"
              onFocus={focusIn} onBlur={focusOut}
            />
          </div>

          <div>
            <label htmlFor="description" className="block text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: '#475569' }}>Description</label>
            <textarea
              id="description" rows={2}
              value={formData.description}
              onChange={e => setFormData({ ...formData, description: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm outline-none transition-all duration-150 resize-none"
              style={inputStyle}
              placeholder="Brief project description"
              onFocus={focusIn} onBlur={focusOut}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="surveyorName" className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: '#475569' }}>
                <User className="w-3 h-3" />
                Surveyor
              </label>
              <input
                id="surveyorName" type="text"
                value={formData.surveyorName}
                onChange={e => setFormData({ ...formData, surveyorName: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm outline-none transition-all duration-150"
                style={inputStyle}
                placeholder="Full name"
                onFocus={focusIn} onBlur={focusOut}
              />
            </div>
            <div>
              <label htmlFor="flightDate" className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: '#475569' }}>
                <Calendar className="w-3 h-3" />
                Flight Date
              </label>
              <input
                id="flightDate" type="date"
                value={formData.flightDate}
                onChange={e => setFormData({ ...formData, flightDate: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm outline-none transition-all duration-150"
                style={{ ...inputStyle, colorScheme: 'dark' }}
                onFocus={focusIn} onBlur={focusOut}
              />
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: '#475569' }}>
              <Paperclip className="w-3 h-3" />
              GCP File <span className="font-normal lowercase normal-case" style={{ color: '#334155' }}>(optional)</span>
            </label>
            <div
              className="px-4 py-3 flex items-center gap-3 cursor-pointer transition-all duration-150"
              style={{
                border: '1px dashed rgba(255,255,255,0.12)',
                borderRadius: '6px',
                background: 'rgba(0,0,0,0.2)',
              }}
              onClick={() => gcpInputRef.current?.click()}
              onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(0,212,255,0.4)'; (e.currentTarget as HTMLDivElement).style.background = 'rgba(0,212,255,0.03)'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(255,255,255,0.12)'; (e.currentTarget as HTMLDivElement).style.background = 'rgba(0,0,0,0.2)'; }}
            >
              <Paperclip className="w-4 h-4 shrink-0" style={{ color: '#334155' }} />
              <span className="text-sm flex-1 truncate" style={{ color: gcpFile ? '#E2E8F0' : '#475569' }}>
                {gcpFile ? gcpFile.name : 'Click to select GCP file (.txt, .csv)'}
              </span>
              {gcpFile && (
                <button
                  type="button"
                  onClick={e => { e.stopPropagation(); setGcpFile(null); if (gcpInputRef.current) gcpInputRef.current.value = ''; }}
                  className="transition shrink-0"
                  style={{ color: '#475569' }}
                  onMouseEnter={e => (e.currentTarget.style.color = '#F87171')}
                  onMouseLeave={e => (e.currentTarget.style.color = '#475569')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <input ref={gcpInputRef} type="file" accept=".txt,.csv,.gcp" className="hidden" onChange={handleGcpSelect} />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced(v => !v)}
            className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest font-semibold transition"
            style={{ color: showAdvanced ? '#00D4FF' : '#334155' }}
            onMouseEnter={e => (e.currentTarget.style.color = '#00D4FF')}
            onMouseLeave={e => (e.currentTarget.style.color = showAdvanced ? '#00D4FF' : '#334155')}
          >
            <MapPin className="w-3 h-3" />
            Location Coordinates (optional)
            {showAdvanced ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>

          {showAdvanced && (
            <div className="grid grid-cols-2 gap-4 pt-1">
              <div>
                <label htmlFor="latitude" className="block text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: '#475569' }}>Latitude</label>
                <input
                  id="latitude" type="number" step="any"
                  value={formData.latitude}
                  onChange={e => setFormData({ ...formData, latitude: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm outline-none transition-all duration-150"
                  style={inputStyle}
                  placeholder="14.5995"
                  onFocus={focusIn} onBlur={focusOut}
                />
              </div>
              <div>
                <label htmlFor="longitude" className="block text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: '#475569' }}>Longitude</label>
                <input
                  id="longitude" type="number" step="any"
                  value={formData.longitude}
                  onChange={e => setFormData({ ...formData, longitude: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm outline-none transition-all duration-150"
                  style={inputStyle}
                  placeholder="120.9842"
                  onFocus={focusIn} onBlur={focusOut}
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 pt-2" style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '16px' }}>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 text-sm font-semibold rounded-lg transition"
              style={{ border: '1px solid rgba(255,255,255,0.1)', color: '#94A3B8', background: 'transparent' }}
              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.04)'; (e.currentTarget as HTMLButtonElement).style.color = '#E2E8F0'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; (e.currentTarget as HTMLButtonElement).style.color = '#94A3B8'; }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 px-4 py-2.5 text-sm font-semibold rounded-lg transition"
              style={{
                background: loading ? 'rgba(0,212,255,0.08)' : 'linear-gradient(135deg, rgba(0,212,255,0.2), rgba(56,189,248,0.12))',
                border: `1px solid ${loading ? 'rgba(0,212,255,0.2)' : 'rgba(0,212,255,0.5)'}`,
                color: '#00D4FF',
              }}
              onMouseEnter={e => { if (!loading) { (e.currentTarget as HTMLButtonElement).style.background = 'linear-gradient(135deg, rgba(0,212,255,0.28), rgba(56,189,248,0.18))'; (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 0 20px rgba(0,212,255,0.15)'; } }}
              onMouseLeave={e => { if (!loading) { (e.currentTarget as HTMLButtonElement).style.background = 'linear-gradient(135deg, rgba(0,212,255,0.2), rgba(56,189,248,0.12))'; (e.currentTarget as HTMLButtonElement).style.boxShadow = 'none'; } }}
            >
              {loading ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
