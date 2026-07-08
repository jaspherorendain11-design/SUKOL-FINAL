import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { Project } from '../types';
import { X, Loader2, CreditCard as Edit3 } from 'lucide-react';

interface EditProjectModalProps {
  project: Project;
  onClose: () => void;
  onSuccess: (updated: Project) => void;
}

export default function EditProjectModal({ project, onClose, onSuccess }: EditProjectModalProps) {
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description || '');
  const [latitude, setLatitude] = useState(project.location?.latitude?.toString() || '');
  const [longitude, setLongitude] = useState(project.location?.longitude?.toString() || '');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Project name is required');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const hasLocation = latitude.trim() !== '' && longitude.trim() !== '';

      if (hasLocation) {
        const { error: rpcError } = await supabase.rpc('update_project_location', {
          p_id: project.id,
          p_name: name.trim(),
          p_description: description.trim() || null,
          p_longitude: parseFloat(longitude),
          p_latitude: parseFloat(latitude),
        });

        if (rpcError) {
          const { error: updateError } = await supabase
            .from('projects')
            .update({ name: name.trim(), description: description.trim() || null })
            .eq('id', project.id);
          if (updateError) throw updateError;
        }
      } else {
        const { error: updateError } = await supabase
          .from('projects')
          .update({ name: name.trim(), description: description.trim() || null })
          .eq('id', project.id);
        if (updateError) throw updateError;
      }

      const updatedProject: Project = {
        ...project,
        name: name.trim(),
        description: description.trim() || null,
        location: hasLocation
          ? { latitude: parseFloat(latitude), longitude: parseFloat(longitude) }
          : project.location,
      };

      onSuccess(updatedProject);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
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
            <div className="w-8 h-8 flex items-center justify-center rounded-lg" style={{ background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.2)' }}>
              <Edit3 className="w-4 h-4" style={{ color: '#34D399' }} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-wide" style={{ color: '#F1F5F9' }}>EDIT PROJECT</h2>
              <p className="text-[10px] uppercase tracking-widest truncate max-w-[200px]" style={{ color: '#475569' }}>{project.name}</p>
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

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div>
            <label className="block text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: '#475569' }}>
              Project Name <span style={{ color: '#F87171' }}>*</span>
            </label>
            <input
              type="text" required
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm outline-none transition-all duration-150"
              style={inputStyle}
              placeholder="Enter project name"
              onFocus={focusIn} onBlur={focusOut}
            />
          </div>

          <div>
            <label className="block text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: '#475569' }}>Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={e => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm outline-none transition-all duration-150 resize-none"
              style={inputStyle}
              placeholder="Enter project description"
              onFocus={focusIn} onBlur={focusOut}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: '#475569' }}>Latitude</label>
              <input
                type="number" step="any"
                value={latitude}
                onChange={e => setLatitude(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm outline-none transition-all duration-150"
                style={inputStyle}
                placeholder="14.5995"
                onFocus={focusIn} onBlur={focusOut}
              />
            </div>
            <div>
              <label className="block text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: '#475569' }}>Longitude</label>
              <input
                type="number" step="any"
                value={longitude}
                onChange={e => setLongitude(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm outline-none transition-all duration-150"
                style={inputStyle}
                placeholder="120.9842"
                onFocus={focusIn} onBlur={focusOut}
              />
            </div>
          </div>

          {error && (
            <div
              className="flex items-center gap-2 px-3 py-2.5 text-xs rounded-lg"
              style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.3)', color: '#F87171' }}
            >
              <div className="w-4 h-4 flex items-center justify-center rounded-full text-xs font-bold shrink-0" style={{ background: 'rgba(248,113,113,0.2)' }}>!</div>
              {error}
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
              disabled={loading || !name.trim()}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                background: 'linear-gradient(135deg, rgba(52,211,153,0.2), rgba(52,211,153,0.1))',
                border: '1px solid rgba(52,211,153,0.4)',
                color: '#34D399',
              }}
              onMouseEnter={e => { if (!loading && name.trim()) { (e.currentTarget as HTMLButtonElement).style.background = 'linear-gradient(135deg, rgba(52,211,153,0.28), rgba(52,211,153,0.16))'; (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 0 20px rgba(52,211,153,0.12)'; } }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'linear-gradient(135deg, rgba(52,211,153,0.2), rgba(52,211,153,0.1))'; (e.currentTarget as HTMLButtonElement).style.boxShadow = 'none'; }}
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
