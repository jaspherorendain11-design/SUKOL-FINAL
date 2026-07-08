import { MousePointer2, PenLine, Pencil, Trash2, Ruler, RotateCcw, Image, X } from 'lucide-react';
import { MapTool } from '../SurveyMap';

interface MapToolsPanelProps {
  activeTool: MapTool;
  onToolChange: (tool: MapTool) => void;
  drawingEnabled: boolean;
  onResetView: () => void;
  onExportImage: () => void;
  hasBoundaries: boolean;
}

interface ToolBtn {
  id: MapTool;
  label: string;
  icon: React.ReactNode;
  requiresDraw?: boolean;
  color: string;
  activeColor: string;
}

export default function MapToolsPanel({
  activeTool,
  onToolChange,
  drawingEnabled,
  onResetView,
  onExportImage,
  hasBoundaries,
}: MapToolsPanelProps) {
  const tools: ToolBtn[] = [
    {
      id: 'pan',
      label: 'Pan',
      icon: <MousePointer2 className="w-4 h-4" />,
      color: 'text-slate-300 hover:text-white',
      activeColor: 'bg-slate-700 text-white shadow-md',
    },
    {
      id: 'draw',
      label: 'Draw',
      icon: <PenLine className="w-4 h-4" />,
      requiresDraw: true,
      color: 'text-blue-300 hover:text-blue-100',
      activeColor: 'bg-blue-600 text-white shadow-md',
    },
    {
      id: 'edit',
      label: 'Edit',
      icon: <Pencil className="w-4 h-4" />,
      requiresDraw: true,
      color: 'text-amber-300 hover:text-amber-100',
      activeColor: 'bg-amber-500 text-white shadow-md',
    },
    {
      id: 'delete',
      label: 'Delete',
      icon: <Trash2 className="w-4 h-4" />,
      requiresDraw: true,
      color: 'text-red-300 hover:text-red-100',
      activeColor: 'bg-red-500 text-white shadow-md',
    },
    {
      id: 'measure',
      label: 'Measure',
      icon: <Ruler className="w-4 h-4" />,
      requiresDraw: true,
      color: 'text-cyan-300 hover:text-cyan-100',
      activeColor: 'bg-cyan-600 text-white shadow-md',
    },
  ];

  return (
    <div className="absolute left-3 top-1/2 -translate-y-1/2 z-[900] flex flex-col gap-1">
      <div className="rounded-xl p-1.5 flex flex-col gap-0.5" style={{ background: 'rgba(8,12,18,0.95)', border: '1px solid rgba(255,255,255,0.1)', boxShadow: '0 8px 32px rgba(0,0,0,0.5)' }}>
        <div className="px-2 py-1 mb-0.5">
          <p className="text-[9px] font-bold uppercase tracking-widest" style={{ color: '#334155' }}>Tools</p>
        </div>

        {tools.map(tool => {
          const disabled = tool.requiresDraw && !drawingEnabled;
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              onClick={() => !disabled && onToolChange(tool.id)}
              disabled={disabled}
              title={disabled ? 'Requires orthophoto' : tool.label}
              className={`
                flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition-all duration-150
                ${isActive ? tool.activeColor : tool.color}
                ${disabled ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'}
              `}
            >
              {tool.icon}
              <span className="whitespace-nowrap">{tool.label}</span>
              {isActive && (
                <div className="ml-auto w-1.5 h-1.5 rounded-full bg-white/70" />
              )}
            </button>
          );
        })}

        <div className="my-1 h-px" style={{ background: 'rgba(255,255,255,0.08)' }} />

        <button
          onClick={onResetView}
          title="Reset to project extent"
          className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition-all duration-150 text-slate-300 hover:text-white"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Reset View</span>
        </button>

        <button
          onClick={onExportImage}
          disabled={!hasBoundaries}
          title={hasBoundaries ? 'Export map as image' : 'Draw boundaries first'}
          className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition-all duration-150 text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <Image className="w-4 h-4" />
          <span>Export Image</span>
        </button>
      </div>

      {activeTool !== 'pan' && (
        <button
          onClick={() => onToolChange('pan')}
          className="rounded-lg px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-medium transition-all"
          style={{ background: 'rgba(8,12,18,0.95)', border: '1px solid rgba(255,255,255,0.1)', color: '#94A3B8', boxShadow: '0 4px 12px rgba(0,0,0,0.4)' }}
          onMouseEnter={e => (e.currentTarget.style.color = '#E2E8F0')}
          onMouseLeave={e => (e.currentTarget.style.color = '#94A3B8')}
        >
          <X className="w-3 h-3" />
          Exit tool
        </button>
      )}
    </div>
  );
}
