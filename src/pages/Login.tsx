import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { MapPin, Mail, Lock, ArrowRight, Satellite, FileText, Cpu, Activity } from 'lucide-react';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { signIn } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await signIn(email, password);
      navigate('/dashboard');
    } catch {
      setError('Invalid email or password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen flex"
      style={{ background: '#080C12', fontFamily: 'Inter, system-ui, sans-serif' }}
    >
      <div
        className="hidden lg:flex lg:w-1/2 flex-col relative overflow-hidden"
        style={{
          background: 'linear-gradient(135deg, #080C12 0%, #0F172A 50%, #080C12 100%)',
          borderRight: '1px solid rgba(255,255,255,0.05)',
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `
              linear-gradient(rgba(0,212,255,0.03) 1px, transparent 1px),
              linear-gradient(90deg, rgba(0,212,255,0.03) 1px, transparent 1px)
            `,
            backgroundSize: '48px 48px',
          }}
        />
        <div
          className="absolute top-0 left-0 right-0 h-px"
          style={{ background: 'linear-gradient(90deg, transparent, rgba(0,212,255,0.3), transparent)' }}
        />
        <div
          className="absolute -top-32 -left-32 w-96 h-96 rounded-full opacity-10"
          style={{ background: 'radial-gradient(circle, #00D4FF, transparent)' }}
        />
        <div
          className="absolute -bottom-32 -right-32 w-80 h-80 rounded-full opacity-8"
          style={{ background: 'radial-gradient(circle, #34D399, transparent)' }}
        />

        <div className="relative z-10 flex items-center gap-3 px-10 pt-10">
          <div
            className="w-9 h-9 flex items-center justify-center rounded-xl"
            style={{
              background: 'rgba(0,212,255,0.1)',
              border: '1px solid rgba(0,212,255,0.3)',
              boxShadow: '0 0 16px rgba(0,212,255,0.2)',
            }}
          >
            <MapPin className="w-5 h-5" style={{ color: '#00D4FF' }} />
          </div>
          <div>
            <span className="font-bold text-lg tracking-widest" style={{ color: '#F1F5F9' }}>SUKOL</span>
            <p className="text-xs font-medium" style={{ color: '#334155' }}>UAV Survey Platform</p>
          </div>
        </div>

        <div className="relative z-10 flex-1 flex flex-col justify-center px-10 py-12">
          <div className="mb-2">
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold mb-6"
              style={{ background: 'rgba(0,212,255,0.08)', border: '1px solid rgba(0,212,255,0.2)', color: '#00D4FF' }}
            >
              <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: '#00D4FF' }} />
              v1.0 — Production Ready
            </span>
          </div>
          <h2
            className="text-4xl font-bold leading-tight mb-4"
            style={{ color: '#F1F5F9', letterSpacing: '-0.02em' }}
          >
            Spatial UAV-based<br />
            <span style={{
              background: 'linear-gradient(135deg, #00D4FF, #38BDF8)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}>
              Survey Platform
            </span>
          </h2>
          <p className="text-sm leading-relaxed mb-10" style={{ color: '#475569', maxWidth: '380px' }}>
            Professional drone photogrammetry with real-time orthophoto generation,
            precision boundary mapping, and comprehensive survey reporting.
          </p>

          <div className="space-y-4">
            {[
              { icon: Satellite, label: 'Drone Photogrammetry', desc: 'WebODM integration for full processing pipeline', color: '#00D4FF' },
              { icon: MapPin, label: 'Precision Boundary Mapping', desc: 'GPS-accurate parcel delineation on orthophoto', color: '#34D399' },
              { icon: FileText, label: 'Survey Report Generation', desc: 'Professional PDF export with coordinates & areas', color: '#FB923C' },
            ].map(feature => {
              const Icon = feature.icon;
              return (
                <div key={feature.label} className="flex items-start gap-3.5">
                  <div
                    className="w-8 h-8 flex items-center justify-center rounded-lg flex-shrink-0 mt-0.5"
                    style={{ background: `${feature.color}10`, border: `1px solid ${feature.color}20` }}
                  >
                    <Icon className="w-4 h-4" style={{ color: feature.color }} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold" style={{ color: '#CBD5E1' }}>{feature.label}</p>
                    <p className="text-xs mt-0.5" style={{ color: '#334155' }}>{feature.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div
          className="relative z-10 flex items-center gap-4 px-10 pb-8"
          style={{ borderTop: '1px solid rgba(255,255,255,0.04)', paddingTop: '20px' }}
        >
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: '#34D399', boxShadow: '0 0 6px #34D399' }} />
            <span className="text-xs font-medium" style={{ color: '#34D399' }}>System Online</span>
          </div>
          <div style={{ width: '1px', height: '12px', background: 'rgba(255,255,255,0.08)' }} />
          <div className="flex items-center gap-1.5">
            <Cpu className="w-3 h-3" style={{ color: '#334155' }} />
            <span className="text-xs font-mono" style={{ color: '#334155' }}>React + Supabase + PostGIS</span>
          </div>
          <div style={{ width: '1px', height: '12px', background: 'rgba(255,255,255,0.08)' }} />
          <span className="text-xs" style={{ color: '#1E293B' }}>© 2025 SUKOL</span>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-8 lg:p-12 relative">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: 'radial-gradient(rgba(0,212,255,0.04) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />

        <div className="w-full max-w-sm relative z-10">
          <div className="lg:hidden flex items-center gap-3 mb-10">
            <div
              className="w-9 h-9 flex items-center justify-center rounded-xl"
              style={{
                background: 'rgba(0,212,255,0.1)',
                border: '1px solid rgba(0,212,255,0.3)',
              }}
            >
              <MapPin className="w-5 h-5" style={{ color: '#00D4FF' }} />
            </div>
            <span className="font-bold text-xl tracking-widest" style={{ color: '#F1F5F9' }}>SUKOL</span>
          </div>

          <div className="mb-8">
            <div className="flex items-center gap-2 mb-3">
              <Activity className="w-4 h-4" style={{ color: '#475569' }} />
              <span className="text-xs font-medium uppercase tracking-widest" style={{ color: '#475569' }}>Authentication Portal</span>
            </div>
            <h1
              className="text-2xl font-bold mb-2"
              style={{ color: '#F1F5F9', letterSpacing: '-0.02em' }}
            >
              Welcome back
            </h1>
            <p className="text-sm" style={{ color: '#475569' }}>Sign in to access the UAV survey platform</p>
          </div>

          {error && (
            <div
              className="flex items-center gap-3 px-4 py-3 mb-6 rounded-xl text-sm"
              style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)', color: '#F87171' }}
            >
              <div
                className="w-5 h-5 flex items-center justify-center rounded-full text-xs font-bold flex-shrink-0"
                style={{ background: 'rgba(248,113,113,0.2)', color: '#F87171' }}
              >
                !
              </div>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold uppercase tracking-widest mb-2"
                style={{ color: '#475569' }}
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#334155' }} />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  placeholder="user@example.com"
                  className="w-full pl-10 pr-4 py-3 text-sm rounded-xl outline-none transition-all duration-150"
                  style={{
                    background: 'rgba(0,0,0,0.4)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: '#E2E8F0',
                    fontFamily: 'inherit',
                  }}
                  onFocus={e => {
                    e.target.style.borderColor = 'rgba(0,212,255,0.5)';
                    e.target.style.boxShadow = '0 0 0 3px rgba(0,212,255,0.08)';
                  }}
                  onBlur={e => {
                    e.target.style.borderColor = 'rgba(255,255,255,0.1)';
                    e.target.style.boxShadow = 'none';
                  }}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold uppercase tracking-widest mb-2"
                style={{ color: '#475569' }}
              >
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#334155' }} />
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-3 text-sm rounded-xl outline-none transition-all duration-150"
                  style={{
                    background: 'rgba(0,0,0,0.4)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: '#E2E8F0',
                    fontFamily: 'inherit',
                  }}
                  onFocus={e => {
                    e.target.style.borderColor = 'rgba(0,212,255,0.5)';
                    e.target.style.boxShadow = '0 0 0 3px rgba(0,212,255,0.08)';
                  }}
                  onBlur={e => {
                    e.target.style.borderColor = 'rgba(255,255,255,0.1)';
                    e.target.style.boxShadow = 'none';
                  }}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-semibold rounded-xl transition-all duration-200 mt-2"
              style={{
                background: loading
                  ? 'rgba(0,212,255,0.08)'
                  : 'linear-gradient(135deg, rgba(0,212,255,0.2), rgba(56,189,248,0.12))',
                border: `1px solid ${loading ? 'rgba(0,212,255,0.2)' : 'rgba(0,212,255,0.5)'}`,
                color: '#00D4FF',
                fontFamily: 'inherit',
              }}
              onMouseEnter={e => {
                if (!loading) {
                  (e.currentTarget as HTMLButtonElement).style.background = 'linear-gradient(135deg, rgba(0,212,255,0.28), rgba(56,189,248,0.18))';
                  (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 0 24px rgba(0,212,255,0.2)';
                }
              }}
              onMouseLeave={e => {
                if (!loading) {
                  (e.currentTarget as HTMLButtonElement).style.background = 'linear-gradient(135deg, rgba(0,212,255,0.2), rgba(56,189,248,0.12))';
                  (e.currentTarget as HTMLButtonElement).style.boxShadow = 'none';
                }
              }}
            >
              {loading ? (
                <>
                  <div
                    className="w-4 h-4 rounded-full border-2 animate-spin"
                    style={{ borderColor: 'rgba(0,212,255,0.3)', borderTopColor: '#00D4FF' }}
                  />
                  Authenticating...
                </>
              ) : (
                <>
                  Sign In
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-sm" style={{ color: '#334155' }}>
            No account?{' '}
            <Link
              to="/register"
              className="font-semibold transition-all duration-150"
              style={{ color: '#00D4FF' }}
              onMouseEnter={e => (e.currentTarget.style.textShadow = '0 0 12px rgba(0,212,255,0.5)')}
              onMouseLeave={e => (e.currentTarget.style.textShadow = 'none')}
            >
              Create account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
