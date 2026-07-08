import { MapPin, CheckCircle, AlertTriangle, ChevronRight } from 'lucide-react';

export interface GCPPoint {
  id: string;
  point_id: string;
  latitude: number | null;
  longitude: number | null;
  elevation: number | null;
  monument_type: string;
}

export interface GCPObservationCount {
  gcpId: string;
  count: number;
}

interface Props {
  gcps: GCPPoint[];
  selectedGcpId: string | null;
  observationCounts: GCPObservationCount[];
  onSelectGcp: (gcp: GCPPoint) => void;
  minRequired?: number;
}

const GCP_COLORS = [
  '#EF4444', '#F97316', '#EAB308', '#22C55E',
  '#06B6D4', '#3B82F6', '#8B5CF6', '#EC4899',
  '#14B8A6', '#F59E0B',
];

export function getGcpColor(index: number): string {
  return GCP_COLORS[index % GCP_COLORS.length];
}

export default function GCPListPanel({ gcps, selectedGcpId, observationCounts, onSelectGcp, minRequired = 3 }: Props) {
  const getCount = (gcpId: string) => observationCounts.find(o => o.gcpId === gcpId)?.count ?? 0;

  return (
    <div className="flex flex-col h-full" style={{ background: 'rgba(0,0,0,0.4)', borderRight: '1px solid rgba(255,255,255,0.07)' }}>
      <div className="px-4 py-3 border-b" style={{ borderColor: 'rgba(255,255,255,0.07)' }}>
        <div className="flex items-center gap-2 mb-0.5">
          <MapPin className="w-3.5 h-3.5" style={{ color: '#00D4FF' }} />
          <span className="text-xs font-bold tracking-wide uppercase" style={{ color: '#94A3B8' }}>Ground Control Points</span>
        </div>
        <p className="text-[10px]" style={{ color: '#334155' }}>Select a GCP, then click on the image to tag it</p>
      </div>

      <div className="flex-1 overflow-y-auto py-2">
        {gcps.length === 0 ? (
          <div className="px-4 py-6 text-center">
            <MapPin className="w-6 h-6 mx-auto mb-2" style={{ color: '#334155' }} />
            <p className="text-xs" style={{ color: '#475569' }}>No GCPs defined</p>
            <p className="text-[10px] mt-1" style={{ color: '#334155' }}>Add GCPs in the GCPs tab first</p>
          </div>
        ) : (
          gcps.map((gcp, idx) => {
            const count = getCount(gcp.id);
            const isSelected = gcp.id === selectedGcpId;
            const isComplete = count >= minRequired;
            const color = getGcpColor(idx);

            return (
              <button
                key={gcp.id}
                onClick={() => onSelectGcp(gcp)}
                className="w-full text-left px-4 py-2.5 transition-all duration-100 flex items-start gap-3"
                style={{
                  background: isSelected ? `rgba(${hexToRgb(color)}, 0.12)` : 'transparent',
                  borderLeft: isSelected ? `3px solid ${color}` : '3px solid transparent',
                }}
              >
                <div
                  className="w-3 h-3 rounded-full flex-shrink-0 mt-0.5"
                  style={{ background: color, boxShadow: isSelected ? `0 0 8px ${color}` : 'none' }}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold truncate" style={{ color: isSelected ? '#F1F5F9' : '#94A3B8' }}>
                      {gcp.point_id}
                    </span>
                    {isComplete ? (
                      <CheckCircle className="w-3 h-3 flex-shrink-0" style={{ color: '#34D399' }} />
                    ) : count > 0 ? (
                      <AlertTriangle className="w-3 h-3 flex-shrink-0" style={{ color: '#FBBF24' }} />
                    ) : (
                      <ChevronRight className="w-3 h-3 flex-shrink-0" style={{ color: '#334155' }} />
                    )}
                  </div>
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="text-[10px]" style={{ color: '#475569' }}>
                      {gcp.latitude != null ? `${gcp.latitude.toFixed(5)}` : 'No coords'}
                    </span>
                    <span
                      className="text-[10px] font-semibold"
                      style={{ color: isComplete ? '#34D399' : count > 0 ? '#FBBF24' : '#475569' }}
                    >
                      {count}/{minRequired}
                    </span>
                  </div>
                  {gcp.elevation != null && (
                    <span className="text-[10px]" style={{ color: '#334155' }}>
                      Elev: {gcp.elevation.toFixed(2)} m
                    </span>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="px-4 py-3 border-t" style={{ borderColor: 'rgba(255,255,255,0.07)' }}>
        <div className="flex items-center justify-between text-[10px]" style={{ color: '#475569' }}>
          <span>Total GCPs</span>
          <span className="font-bold" style={{ color: '#94A3B8' }}>{gcps.length}</span>
        </div>
        <div className="flex items-center justify-between text-[10px] mt-1" style={{ color: '#475569' }}>
          <span>Fully tagged</span>
          <span className="font-bold" style={{ color: '#34D399' }}>
            {gcps.filter(g => getCount(g.id) >= minRequired).length}/{gcps.length}
          </span>
        </div>
      </div>
    </div>
  );
}

function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r},${g},${b}`;
}
