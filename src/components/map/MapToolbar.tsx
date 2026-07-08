import {
  PenLine, Save, Trash2, Loader2,
  CheckCircle, AlertCircle, Info, X
} from 'lucide-react';

export type ActionState = 'idle' | 'saving' | 'deleting';
export type StatusMsg = { type: 'success' | 'error' | 'info'; text: string };

interface MapToolbarProps {
  drawingEnabled: boolean;
  selectedBoundaryId: string | null;
  actionState: ActionState;
  statusMsg: StatusMsg | null;
  pendingBoundary: boolean;
  onDeleteSelected: () => void;
  onDismissStatus: () => void;
}

export default function MapToolbar({
  drawingEnabled,
  selectedBoundaryId,
  actionState,
  statusMsg,
  pendingBoundary,
  onDeleteSelected,
  onDismissStatus,
}: MapToolbarProps) {
  const busy = actionState !== 'idle';

  const badgeStyle = pendingBoundary
    ? { background: 'rgba(251,191,36,0.1)', color: '#FBBF24', border: '1px solid rgba(251,191,36,0.3)' }
    : drawingEnabled
      ? { background: 'rgba(52,211,153,0.1)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }
      : { background: 'rgba(255,255,255,0.04)', color: '#64748B', border: '1px solid rgba(255,255,255,0.08)' };

  return (
    <div className="px-4 py-2.5 flex items-center gap-2 flex-shrink-0" style={{ background: 'rgba(8,12,18,0.98)', borderBottom: '1px solid rgba(255,255,255,0.06)', boxShadow: '0 1px 8px rgba(0,0,0,0.3)' }}>
      <div className="badge" style={badgeStyle}>
        {pendingBoundary ? (
          <><Save className="w-3 h-3" /><span>Unsaved boundary</span></>
        ) : drawingEnabled ? (
          <><PenLine className="w-3 h-3" /><span>Drawing enabled</span></>
        ) : (
          <><AlertCircle className="w-3 h-3" /><span>No orthophoto — draw disabled</span></>
        )}
      </div>

      <div className="h-4 w-px mx-1" style={{ background: 'rgba(255,255,255,0.08)' }} />

      <button
        onClick={onDeleteSelected}
        disabled={!selectedBoundaryId || busy}
        title={selectedBoundaryId ? 'Delete selected boundary' : 'Select a boundary first'}
        className="btn-ghost btn-sm disabled:opacity-40 disabled:cursor-not-allowed"
        style={{ color: selectedBoundaryId ? '#F87171' : '#475569' }}
        onMouseEnter={e => { if (selectedBoundaryId) (e.currentTarget as HTMLButtonElement).style.background = 'rgba(248,113,113,0.08)'; }}
        onMouseLeave={e => (e.currentTarget as HTMLButtonElement).style.background = 'transparent'}
      >
        {actionState === 'deleting' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
        Delete Selected
      </button>

      <div className="flex-1" />

      {statusMsg && (
        <div
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium"
          style={
            statusMsg.type === 'success'
              ? { background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.3)', color: '#34D399' }
              : statusMsg.type === 'error'
              ? { background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.3)', color: '#F87171' }
              : { background: 'rgba(0,212,255,0.08)', border: '1px solid rgba(0,212,255,0.2)', color: '#00D4FF' }
          }
        >
          {statusMsg.type === 'success' && <CheckCircle className="w-3.5 h-3.5 flex-shrink-0" />}
          {statusMsg.type === 'error' && <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />}
          {statusMsg.type === 'info' && <Info className="w-3.5 h-3.5 flex-shrink-0" />}
          <span className="max-w-xs truncate">{statusMsg.text}</span>
          <button onClick={onDismissStatus} className="ml-1 opacity-60 hover:opacity-100">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}
