import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { Flight } from '../types';
import { Plus, Plane, Calendar, User, Trash2, ChevronDown, ChevronRight, Wifi } from 'lucide-react';

interface FlightManagementProps {
  projectId: string;
  flights: Flight[];
  onFlightsChange: () => void;
  onUploadToFlight: (flightId: string, source: 'drone') => void;
}

interface CreateFlightForm {
  name: string;
  flight_date: string;
  pilot_name: string;
  notes: string;
}

export default function FlightManagement({ flights, onFlightsChange, onUploadToFlight, projectId }: FlightManagementProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [expandedFlights, setExpandedFlights] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [form, setForm] = useState<CreateFlightForm>({
    name: '',
    flight_date: new Date().toISOString().split('T')[0],
    pilot_name: '',
    notes: '',
  });

  const toggleExpand = (id: string) => {
    setExpandedFlights(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreate = async () => {
    if (!form.name.trim()) return;
    setCreating(true);
    try {
      const { error } = await supabase.from('flights').insert({
        project_id: projectId,
        name: form.name.trim(),
        flight_date: form.flight_date || null,
        pilot_name: form.pilot_name.trim() || null,
        notes: form.notes.trim() || null,
      });
      if (error) throw error;
      setForm({ name: '', flight_date: new Date().toISOString().split('T')[0], pilot_name: '', notes: '' });
      setShowCreate(false);
      onFlightsChange();
    } catch (err) {
      console.error('Failed to create flight:', err);
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (flightId: string) => {
    if (!confirm('Delete this flight? Images linked to it will remain in the project but will no longer be associated with this flight.')) return;
    setDeletingId(flightId);
    try {
      const { error } = await supabase.from('flights').delete().eq('id', flightId);
      if (error) throw error;
      onFlightsChange();
    } catch (err) {
      console.error('Failed to delete flight:', err);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold" style={{ color: '#E2E8F0' }}>Flights</h3>
          <p className="text-xs mt-0.5" style={{ color: '#475569' }}>Organize images by flight session. Each flight receives images directly from the drone.</p>
        </div>
        <button
          onClick={() => setShowCreate(v => !v)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition"
          style={{ background: 'rgba(0,212,255,0.15)', color: '#00D4FF', border: '1px solid rgba(0,212,255,0.3)' }}
          onMouseEnter={e => (e.currentTarget.style.background = 'rgba(0,212,255,0.22)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'rgba(0,212,255,0.15)')}
        >
          <Plus className="w-4 h-4" />
          New Flight
        </button>
      </div>

      {showCreate && (
        <div className="rounded-xl p-4 space-y-3" style={{ border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(0,0,0,0.3)' }}>
          <h4 className="text-sm font-semibold" style={{ color: '#E2E8F0' }}>Create Flight</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: '#64748B' }}>Flight Name *</label>
              <input
                type="text"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Flight 001 - North Sector"
                className="input"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: '#64748B' }}>Flight Date</label>
              <input
                type="date"
                value={form.flight_date}
                onChange={e => setForm(f => ({ ...f, flight_date: e.target.value }))}
                className="input"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: '#64748B' }}>Pilot Name</label>
              <input
                type="text"
                value={form.pilot_name}
                onChange={e => setForm(f => ({ ...f, pilot_name: e.target.value }))}
                placeholder="Optional"
                className="input"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: '#64748B' }}>Notes</label>
              <input
                type="text"
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Optional"
                className="input"
              />
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <button
              onClick={() => setShowCreate(false)}
              className="px-3 py-1.5 text-sm transition"
              style={{ color: '#64748B' }}
              onMouseEnter={e => (e.currentTarget.style.color = '#94A3B8')}
              onMouseLeave={e => (e.currentTarget.style.color = '#64748B')}
            >
              Cancel
            </button>
            <button
              onClick={handleCreate}
              disabled={creating || !form.name.trim()}
              className="px-4 py-1.5 text-sm rounded-lg font-medium transition disabled:opacity-50"
              style={{ background: 'rgba(0,212,255,0.15)', color: '#00D4FF', border: '1px solid rgba(0,212,255,0.3)' }}
            >
              {creating ? 'Creating...' : 'Create Flight'}
            </button>
          </div>
        </div>
      )}

      {flights.length === 0 ? (
        <div className="text-center py-10 rounded-xl" style={{ border: '2px dashed rgba(255,255,255,0.08)' }}>
          <Plane className="w-8 h-8 mx-auto mb-2" style={{ color: '#334155' }} />
          <p className="text-sm font-medium" style={{ color: '#475569' }}>No flights yet</p>
          <p className="text-xs mt-1" style={{ color: '#334155' }}>Create a flight to start organizing your UAV images</p>
        </div>
      ) : (
        <div className="space-y-2">
          {flights.map(flight => (
            <div key={flight.id} className="rounded-xl overflow-hidden" style={{ border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(15,23,42,0.6)' }}>
              <div className="flex items-center justify-between px-4 py-3">
                <button
                  onClick={() => toggleExpand(flight.id)}
                  className="flex items-center gap-2 text-left flex-1 min-w-0"
                >
                  {expandedFlights.has(flight.id)
                    ? <ChevronDown className="w-4 h-4 shrink-0" style={{ color: '#475569' }} />
                    : <ChevronRight className="w-4 h-4 shrink-0" style={{ color: '#475569' }} />
                  }
                  <Plane className="w-4 h-4 shrink-0" style={{ color: '#00D4FF' }} />
                  <span className="text-sm font-semibold truncate" style={{ color: '#E2E8F0' }}>{flight.name}</span>
                  {flight.image_count !== undefined && (
                    <span className="ml-2 text-xs px-2 py-0.5 rounded-full shrink-0" style={{ background: 'rgba(255,255,255,0.06)', color: '#94A3B8' }}>
                      {flight.image_count} image{flight.image_count !== 1 ? 's' : ''}
                    </span>
                  )}
                </button>
                <div className="flex items-center gap-1 ml-2 shrink-0">
                  {flight.flight_date && (
                    <span className="hidden sm:flex items-center gap-1 text-xs mr-2" style={{ color: '#475569' }}>
                      <Calendar className="w-3 h-3" />
                      {new Date(flight.flight_date).toLocaleDateString()}
                    </span>
                  )}
                  {flight.pilot_name && (
                    <span className="hidden sm:flex items-center gap-1 text-xs mr-2" style={{ color: '#475569' }}>
                      <User className="w-3 h-3" />
                      {flight.pilot_name}
                    </span>
                  )}
                  <button
                    onClick={() => handleDelete(flight.id)}
                    disabled={deletingId === flight.id}
                    className="p-1.5 rounded-lg transition"
                    style={{ color: '#475569' }}
                    onMouseEnter={e => (e.currentTarget.style.color = '#F87171')}
                    onMouseLeave={e => (e.currentTarget.style.color = '#475569')}
                    title="Delete flight"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {expandedFlights.has(flight.id) && (
                <div className="px-4 py-3" style={{ borderTop: '1px solid rgba(255,255,255,0.06)', background: 'rgba(0,0,0,0.2)' }}>
                  {flight.notes && (
                    <p className="text-xs italic mb-3" style={{ color: '#475569' }}>{flight.notes}</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => onUploadToFlight(flight.id, 'drone')}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition"
                      style={{ background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }}
                      onMouseEnter={e => (e.currentTarget.style.background = 'rgba(52,211,153,0.22)')}
                      onMouseLeave={e => (e.currentTarget.style.background = 'rgba(52,211,153,0.15)')}
                    >
                      <Wifi className="w-3.5 h-3.5" />
                      Receive from Drone
                    </button>
                  </div>
                  <p className="text-xs mt-2" style={{ color: '#334155' }}>
                    Receive images streamed directly from the UAV.
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
