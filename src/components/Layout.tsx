import { useState } from 'react';
import { Link, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  MapPin, FolderKanban, PenLine, BarChart2, Settings, LogOut,
  Menu, X, Activity, LayoutDashboard, ChevronLeft, ChevronRight,
  Wifi, Bell, Cpu,
} from 'lucide-react';

const navItems = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, color: '#00D4FF' },
  { path: '/projects', label: 'Projects', icon: FolderKanban, color: '#34D399' },
  { path: '/processing', label: 'Processing', icon: Activity, color: '#FBBF24' },
  { path: '/surveys', label: 'Survey Editor', icon: PenLine, color: '#A78BFA' },
  { path: '/reports', label: 'Survey Reports', icon: BarChart2, color: '#FB923C' },
];

export default function Layout() {
  const { signOut, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(path + '/');

  const currentPage = navItems.find(item => isActive(item.path))?.label || 'UAV Survey System';

  const sidebarW = collapsed ? 'w-16' : 'w-60';

  const userInitial = user?.email?.[0].toUpperCase() || 'U';
  const userName = user?.email?.split('@')[0] || '';

  return (
    <div className="h-screen flex overflow-hidden" style={{ background: '#080C12' }}>
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden modal-backdrop"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0 fixed md:static inset-y-0 left-0 z-50 ${sidebarW} flex flex-col transition-all duration-300 ease-in-out flex-shrink-0`}
        style={{
          background: 'rgba(8,12,18,0.95)',
          borderRight: '1px solid rgba(255,255,255,0.06)',
          backdropFilter: 'blur(20px)',
        }}
      >
        <div
          className="flex items-center justify-between px-4 py-4 flex-shrink-0"
          style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}
        >
          {!collapsed && (
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-8 h-8 flex items-center justify-center flex-shrink-0 rounded-lg"
                style={{
                  background: 'rgba(0,212,255,0.1)',
                  border: '1px solid rgba(0,212,255,0.3)',
                  boxShadow: '0 0 12px rgba(0,212,255,0.15)',
                }}
              >
                <MapPin className="w-4 h-4" style={{ color: '#00D4FF' }} />
              </div>
              <div className="min-w-0">
                <span className="font-bold text-sm tracking-widest" style={{ color: '#F1F5F9' }}>SUKOL</span>
                <p className="text-[10px] mt-0.5 font-medium uppercase tracking-widest" style={{ color: '#1E3A5F' }}>
                  UAV Survey Sys
                </p>
              </div>
            </div>
          )}
          {collapsed && (
            <div
              className="w-8 h-8 flex items-center justify-center mx-auto rounded-lg"
              style={{
                background: 'rgba(0,212,255,0.1)',
                border: '1px solid rgba(0,212,255,0.3)',
              }}
            >
              <MapPin className="w-4 h-4" style={{ color: '#00D4FF' }} />
            </div>
          )}
          <button
            onClick={() => setSidebarOpen(false)}
            className="md:hidden p-1 rounded"
            style={{ color: '#475569' }}
          >
            <X className="w-4 h-4" />
          </button>
          <button
            onClick={() => setCollapsed(v => !v)}
            className="hidden md:flex w-6 h-6 items-center justify-center rounded transition-all duration-150 flex-shrink-0"
            style={{
              color: '#334155',
              background: 'transparent',
              marginLeft: collapsed ? 'auto' : '0',
            }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.color = '#00D4FF'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = '#334155'; }}
            title={collapsed ? 'Expand' : 'Collapse'}
          >
            {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {!collapsed && (
            <p className="text-[10px] font-semibold uppercase tracking-widest px-2 pb-2 mb-1" style={{ color: '#1E293B' }}>
              Navigation
            </p>
          )}
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setSidebarOpen(false)}
                title={collapsed ? item.label : undefined}
                className={active ? 'nav-item-active' : 'nav-item-inactive'}
                style={collapsed ? { justifyContent: 'center', padding: '10px' } : {}}
              >
                <Icon
                  className="w-4 h-4 flex-shrink-0"
                  style={{ color: active ? item.color : 'currentColor' }}
                />
                {!collapsed && (
                  <span className="flex-1 text-sm">{item.label}</span>
                )}
                {!collapsed && active && (
                  <div
                    className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{
                      background: item.color,
                      boxShadow: `0 0 6px ${item.color}`,
                    }}
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div
          className="px-3 pb-4 pt-3 flex-shrink-0"
          style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}
        >
          {!collapsed && (
            <div
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg mb-2"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}
            >
              <div
                className="w-7 h-7 flex items-center justify-center flex-shrink-0 rounded-lg text-xs font-bold"
                style={{
                  background: 'linear-gradient(135deg, rgba(0,212,255,0.2), rgba(56,189,248,0.1))',
                  border: '1px solid rgba(0,212,255,0.2)',
                  color: '#00D4FF',
                }}
              >
                {userInitial}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold truncate" style={{ color: '#E2E8F0' }}>{userName}</p>
                <p className="text-[10px] truncate mt-0.5" style={{ color: '#334155' }}>{user?.email}</p>
              </div>
            </div>
          )}

          <Link
            to="/settings"
            onClick={() => setSidebarOpen(false)}
            className={isActive('/settings') ? 'nav-item-active' : 'nav-item-inactive'}
            style={collapsed ? { justifyContent: 'center', padding: '10px' } : {}}
            title={collapsed ? 'Settings' : undefined}
          >
            <Settings className="w-4 h-4 flex-shrink-0" />
            {!collapsed && <span className="text-sm">Settings</span>}
          </Link>

          <button
            onClick={handleSignOut}
            className="w-full nav-item transition-all duration-150"
            style={
              collapsed
                ? { justifyContent: 'center', padding: '10px', color: '#475569', border: '1px solid transparent' }
                : { color: '#475569', border: '1px solid transparent' }
            }
            title={collapsed ? 'Sign Out' : undefined}
            onMouseEnter={e => {
              (e.currentTarget as HTMLButtonElement).style.color = '#F87171';
              (e.currentTarget as HTMLButtonElement).style.background = 'rgba(248,113,113,0.06)';
              (e.currentTarget as HTMLButtonElement).style.borderColor = 'rgba(248,113,113,0.1)';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLButtonElement).style.color = '#475569';
              (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
              (e.currentTarget as HTMLButtonElement).style.borderColor = 'transparent';
            }}
          >
            <LogOut className="w-4 h-4 flex-shrink-0" />
            {!collapsed && <span className="text-sm">Sign Out</span>}
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <header
          className="flex items-center justify-between px-5 py-3 flex-shrink-0"
          style={{
            background: 'rgba(8,12,18,0.9)',
            borderBottom: '1px solid rgba(255,255,255,0.05)',
            backdropFilter: 'blur(12px)',
          }}
        >
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="md:hidden p-2 rounded-lg transition-colors"
              style={{ color: '#475569', background: 'rgba(255,255,255,0.03)' }}
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2">
              <div
                className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded"
                style={{ background: 'rgba(255,255,255,0.03)' }}
              >
                <span className="text-xs" style={{ color: '#1E3A5F' }}>
                  {location.pathname.split('/').filter(Boolean).map((seg, i, arr) => (
                    <span key={seg}>
                      {i > 0 && <span style={{ color: '#1E293B' }}> / </span>}
                      <span style={{ color: i === arr.length - 1 ? '#00D4FF' : '#334155' }}>
                        {seg}
                      </span>
                    </span>
                  ))}
                </span>
              </div>
              <span className="text-sm font-semibold" style={{ color: '#E2E8F0' }}>{currentPage}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div
              className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg"
              style={{ background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.15)' }}
            >
              <div className="status-dot-online animate-pulse" />
              <Wifi className="w-3.5 h-3.5" style={{ color: '#34D399' }} />
              <span className="text-xs font-medium" style={{ color: '#34D399' }}>System Online</span>
            </div>

            <div
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
            >
              <Cpu className="w-3 h-3" style={{ color: '#334155' }} />
              <span className="text-xs font-mono" style={{ color: '#334155' }}>
                {new Date().toISOString().split('T')[0]}
              </span>
            </div>

            <button
              className="relative w-8 h-8 flex items-center justify-center rounded-lg transition-all duration-150"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', color: '#475569' }}
              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.color = '#94A3B8'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = '#475569'; }}
            >
              <Bell className="w-3.5 h-3.5" />
            </button>

            <div
              className="w-8 h-8 flex items-center justify-center rounded-lg text-xs font-bold cursor-pointer flex-shrink-0"
              style={{
                background: 'linear-gradient(135deg, rgba(0,212,255,0.2), rgba(56,189,248,0.1))',
                border: '1px solid rgba(0,212,255,0.2)',
                color: '#00D4FF',
              }}
            >
              {userInitial}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-auto bg-base">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
