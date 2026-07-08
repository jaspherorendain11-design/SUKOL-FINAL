import { useRef } from 'react';
import {
  Save, X, Loader2, Search, Triangle, Pencil, Trash2,
  Calendar, MapPin, CheckCircle, BarChart3, Ruler, Info,
  PenLine, MousePointer2, Eraser
} from 'lucide-react';
import { MapBoundary } from '../../services/mapViewService';
import { DrawnBoundary } from '../SurveyMap';

interface MapBoundaryPanelProps {
  boundaries: MapBoundary[];
  selectedBoundaryId: string | null;
  searchTerm: string;
  onSearchChange: (v: string) => void;
  onSelectBoundary: (id: string | null) => void;
  pendingBoundary: DrawnBoundary | null;
  pendingName: string;
  onPendingNameChange: (v: string) => void;
  onSavePending: () => void;
  onCancelPending: () => void;
  savingPending: boolean;
  editingBoundaryId: string | null;
  editingName: string;
  onEditingNameChange: (v: string) => void;
  onStartRename: (b: MapBoundary) => void;
  onSaveRename: (id: string) => void;
  onCancelRename: () => void;
  onDeleteBoundary: (id: string, name: string) => void;
  deletingId: string | null;
  drawingEnabled: boolean;
  selectedProjectName: string;
}

export default function MapBoundaryPanel({
  boundaries,
  selectedBoundaryId,
  searchTerm,
  onSearchChange,
  onSelectBoundary,
  pendingBoundary,
  pendingName,
  onPendingNameChange,
  onSavePending,
  onCancelPending,
  savingPending,
  editingBoundaryId,
  editingName,
  onEditingNameChange,
  onStartRename,
  onSaveRename,
  onCancelRename,
  onDeleteBoundary,
  deletingId,
  drawingEnabled,
  selectedProjectName,
}: MapBoundaryPanelProps) {
  const nameInputRef = useRef<HTMLInputElement>(null);

  const filteredBoundaries = boundaries.filter(b =>
    b.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalAreaHa = boundaries.reduce((s, b) => s + b.area_ha, 0);
  const totalAreaSqm = boundaries.reduce((s, b) => s + b.area_sqm, 0);
  const totalPerimeter = boundaries.reduce((s, b) => s + b.perimeter_m, 0);

  return (
    <div className="w-80 flex flex-col overflow-hidden shrink-0" style={{ background: 'rgba(8,12,18,0.98)', borderLeft: '1px solid rgba(255,255,255,0.06)' }}>

      {pendingBoundary && (
        <div className="p-4 shrink-0" style={{ borderBottom: '1px solid rgba(251,191,36,0.2)', background: 'rgba(251,191,36,0.06)' }}>
          <p className="text-sm font-semibold mb-3 flex items-center gap-1.5" style={{ color: '#FBBF24' }}>
            <Save className="w-4 h-4" />
            Save New Boundary
          </p>
          <div className="mb-3">
            <label className="block text-xs font-medium mb-1" style={{ color: '#94A3B8' }}>Boundary Name</label>
            <input
              ref={nameInputRef}
              type="text"
              value={pendingName}
              onChange={e => onPendingNameChange(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && onSavePending()}
              placeholder="e.g., North Field"
              className="input"
              autoFocus
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5 mb-3">
            <div className="rounded-lg p-2 text-center" style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)' }}>
              <p className="text-[10px] mb-0.5" style={{ color: '#94A3B8' }}>Area m²</p>
              <p className="text-xs font-bold" style={{ color: '#FBBF24' }}>
                {pendingBoundary.area_sqm.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </p>
            </div>
            <div className="rounded-lg p-2 text-center" style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)' }}>
              <p className="text-[10px] mb-0.5" style={{ color: '#94A3B8' }}>Area ha</p>
              <p className="text-xs font-bold" style={{ color: '#FBBF24' }}>{pendingBoundary.area_ha.toFixed(4)}</p>
            </div>
            <div className="rounded-lg p-2 text-center" style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)' }}>
              <p className="text-[10px] mb-0.5" style={{ color: '#94A3B8' }}>Perim m</p>
              <p className="text-xs font-bold" style={{ color: '#FBBF24' }}>{pendingBoundary.perimeter_m.toFixed(1)}</p>
            </div>
          </div>
          <p className="text-[10px] mb-3" style={{ color: '#FBBF24' }}>
            {pendingBoundary.coordinates.length} coordinate points captured
          </p>
          <div className="flex gap-2">
            <button onClick={onCancelPending} className="btn-secondary btn-sm flex-1 justify-center">
              <X className="w-3.5 h-3.5" /> Discard
            </button>
            <button
              onClick={onSavePending}
              disabled={savingPending}
              className="btn-primary btn-sm flex-1 justify-center disabled:opacity-60"
            >
              {savingPending
                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                : <Save className="w-3.5 h-3.5" />
              }
              Save
            </button>
          </div>
        </div>
      )}

      {drawingEnabled && !pendingBoundary && (
        <div className="p-3 shrink-0" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)', background: 'rgba(0,212,255,0.04)' }}>
          <p className="text-[10px] font-semibold uppercase tracking-wide mb-1.5" style={{ color: '#475569' }}>Map tools (top-right)</p>
          <div className="space-y-1 text-[11px]" style={{ color: '#64748B' }}>
            <div className="flex items-center gap-1.5">
              <PenLine className="w-3 h-3 shrink-0" style={{ color: '#00D4FF' }} />
              <span>Draw — click polygon icon to start</span>
            </div>
            <div className="flex items-center gap-1.5">
              <MousePointer2 className="w-3 h-3 shrink-0" style={{ color: '#00D4FF' }} />
              <span>Edit — drag points to reshape</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Eraser className="w-3 h-3 shrink-0" style={{ color: '#00D4FF' }} />
              <span>Delete — remove boundary from map</span>
            </div>
          </div>
        </div>
      )}

      {!drawingEnabled && !pendingBoundary && (
        <div className="p-3 shrink-0" style={{ borderBottom: '1px solid rgba(251,191,36,0.15)', background: 'rgba(251,191,36,0.04)' }}>
          <div className="flex items-start gap-2">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: '#FBBF24' }} />
            <p className="text-xs" style={{ color: '#94A3B8' }}>
              Select a project with a processed orthophoto to enable boundary drawing.
            </p>
          </div>
        </div>
      )}

      <div className="p-3 shrink-0" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="text-[10px] font-semibold uppercase tracking-wide mb-2" style={{ color: '#475569' }}>
          {selectedProjectName ? `${selectedProjectName} — ` : ''}{boundaries.length} {boundaries.length === 1 ? 'boundary' : 'boundaries'}
        </div>
        <div className="grid grid-cols-3 gap-1">
          <div className="rounded-lg p-2 text-center" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <p className="text-sm font-bold leading-none" style={{ color: '#E2E8F0' }}>{boundaries.length}</p>
            <p className="text-[10px] mt-0.5" style={{ color: '#475569' }}>total</p>
          </div>
          <div className="rounded-lg p-2 text-center" style={{ background: 'rgba(0,212,255,0.06)', border: '1px solid rgba(0,212,255,0.15)' }}>
            <p className="text-sm font-bold leading-none" style={{ color: '#00D4FF' }}>{totalAreaHa.toFixed(2)}</p>
            <p className="text-[10px] mt-0.5" style={{ color: '#0097b8' }}>ha</p>
          </div>
          <div className="rounded-lg p-2 text-center" style={{ background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.15)' }}>
            <p className="text-sm font-bold leading-none" style={{ color: '#34D399' }}>
              {totalPerimeter >= 1000 ? `${(totalPerimeter / 1000).toFixed(1)}k` : totalPerimeter.toFixed(0)}
            </p>
            <p className="text-[10px] mt-0.5" style={{ color: '#059669' }}>m perim</p>
          </div>
        </div>

        {boundaries.length > 0 && (
          <div className="relative mt-2">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3" style={{ color: '#475569' }} />
            <input
              type="text"
              placeholder="Search boundaries..."
              value={searchTerm}
              onChange={e => onSearchChange(e.target.value)}
              className="input pl-7 py-1.5 text-xs"
            />
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {filteredBoundaries.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 px-4 text-center">
            <Triangle className="w-7 h-7 mb-2" style={{ color: '#334155' }} />
            <p className="text-sm" style={{ color: '#475569' }}>
              {searchTerm
                ? 'No boundaries match'
                : drawingEnabled
                  ? 'No boundaries yet. Draw on the map.'
                  : 'Select a project with orthophoto.'
              }
            </p>
          </div>
        ) : (
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.04)' }}>
            {filteredBoundaries.map(b => {
              const isSelected = selectedBoundaryId === b.id;
              const isEditing = editingBoundaryId === b.id;
              return (
                <div
                  key={b.id}
                  className="p-3 cursor-pointer transition-colors"
                  style={{
                    borderBottom: '1px solid rgba(255,255,255,0.04)',
                    borderLeft: isSelected ? '2px solid #00D4FF' : '2px solid transparent',
                    background: isSelected ? 'rgba(0,212,255,0.05)' : 'transparent',
                  }}
                  onClick={() => onSelectBoundary(isSelected ? null : b.id)}
                  onMouseEnter={e => { if (!isSelected) (e.currentTarget as HTMLDivElement).style.background = 'rgba(255,255,255,0.02)'; }}
                  onMouseLeave={e => { if (!isSelected) (e.currentTarget as HTMLDivElement).style.background = 'transparent'; }}
                >
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex-1 min-w-0 mr-2">
                      {isEditing ? (
                        <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                          <input
                            type="text"
                            value={editingName}
                            onChange={e => onEditingNameChange(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') onSaveRename(b.id);
                              if (e.key === 'Escape') onCancelRename();
                            }}
                            className="input flex-1 px-2 py-0.5 text-sm min-w-0"
                            autoFocus
                          />
                          <button
                            onClick={() => onSaveRename(b.id)}
                            className="p-0.5 shrink-0"
                            style={{ color: '#00D4FF' }}
                          >
                            <CheckCircle className="w-4 h-4" />
                          </button>
                          <button
                            onClick={onCancelRename}
                            className="p-0.5 shrink-0"
                            style={{ color: '#475569' }}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <p className="text-sm font-semibold truncate" style={{ color: isSelected ? '#00D4FF' : '#E2E8F0' }}>
                          {b.name}
                        </p>
                      )}
                    </div>
                    {!isEditing && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          onClick={e => { e.stopPropagation(); onStartRename(b); }}
                          className="p-1.5 rounded transition"
                          style={{ color: '#475569' }}
                          onMouseEnter={e => (e.currentTarget.style.color = '#00D4FF')}
                          onMouseLeave={e => (e.currentTarget.style.color = '#475569')}
                          title="Rename"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); onDeleteBoundary(b.id, b.name); }}
                          disabled={deletingId === b.id}
                          className="p-1.5 rounded transition disabled:opacity-50"
                          style={{ color: '#475569' }}
                          onMouseEnter={e => (e.currentTarget.style.color = '#F87171')}
                          onMouseLeave={e => (e.currentTarget.style.color = '#475569')}
                          title="Delete"
                        >
                          {deletingId === b.id
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: '#F87171' }} />
                            : <Trash2 className="w-3.5 h-3.5" />
                          }
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1 mb-2">
                    <div className="rounded p-1.5 text-center" style={{ background: 'rgba(0,212,255,0.06)' }}>
                      <p className="text-xs font-bold leading-none" style={{ color: '#00D4FF' }}>{b.area_ha.toFixed(3)}</p>
                      <p className="text-[10px] mt-0.5" style={{ color: '#0097b8' }}>ha</p>
                    </div>
                    <div className="rounded p-1.5 text-center" style={{ background: 'rgba(255,255,255,0.04)' }}>
                      <p className="text-xs font-bold leading-none" style={{ color: '#CBD5E1' }}>
                        {b.area_sqm >= 1000 ? `${(b.area_sqm / 1000).toFixed(1)}k` : b.area_sqm.toFixed(0)}
                      </p>
                      <p className="text-[10px] mt-0.5" style={{ color: '#475569' }}>m²</p>
                    </div>
                    <div className="rounded p-1.5 text-center" style={{ background: 'rgba(52,211,153,0.06)' }}>
                      <p className="text-xs font-bold leading-none" style={{ color: '#34D399' }}>
                        {b.perimeter_m >= 1000 ? `${(b.perimeter_m / 1000).toFixed(2)}k` : b.perimeter_m.toFixed(0)}
                      </p>
                      <p className="text-[10px] mt-0.5" style={{ color: '#059669' }}>m perim</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" style={{ color: '#334155' }} />
                      <span className="text-[10px]" style={{ color: '#475569' }}>{new Date(b.created_at).toLocaleDateString()}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <MapPin className="w-3 h-3" style={{ color: '#334155' }} />
                      <span className="text-[10px]" style={{ color: '#475569' }}>{b.coordinates.length} pts</span>
                    </div>
                    {isSelected && (
                      <div className="flex items-center gap-1 ml-auto">
                        <div className="w-1.5 h-1.5 rounded-full" style={{ background: '#00D4FF' }} />
                        <span className="text-[10px] font-medium" style={{ color: '#00D4FF' }}>Selected</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {boundaries.length > 0 && (
        <div className="p-3 shrink-0" style={{ borderTop: '1px solid rgba(255,255,255,0.06)', background: 'rgba(0,0,0,0.2)' }}>
          <div className="flex items-center gap-1 mb-1.5">
            <BarChart3 className="w-3 h-3" style={{ color: '#475569' }} />
            <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: '#475569' }}>Survey Totals</span>
          </div>
          <div className="space-y-1 text-[11px]" style={{ color: '#94A3B8' }}>
            <div className="flex justify-between">
              <span style={{ color: '#64748B' }}>Total area</span>
              <span className="font-semibold">{totalAreaHa.toFixed(4)} ha ({totalAreaSqm.toLocaleString(undefined, { maximumFractionDigits: 0 })} m²)</span>
            </div>
            <div className="flex justify-between">
              <span className="flex items-center gap-1" style={{ color: '#64748B' }}>
                <Ruler className="w-2.5 h-2.5" /> Total perimeter
              </span>
              <span className="font-semibold">
                {totalPerimeter >= 1000 ? `${(totalPerimeter / 1000).toFixed(3)} km` : `${totalPerimeter.toFixed(1)} m`}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
