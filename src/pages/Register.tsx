import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { MapPin, Mail, Lock, User, ArrowRight, CheckCircle } from 'lucide-react';

export default function Register() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { signUp } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) { setError('Passwords do not match'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters'); return; }
    setLoading(true);
    try {
      await signUp(email, password, name);
      navigate('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create account');
    } finally {
      setLoading(false);
    }
  };

  const inputClass = "w-full py-3 text-sm rounded-xl outline-none transition-all duration-150";
  const inputStyle = {
    background: 'rgba(0,0,0,0.4)',
    border: '1px solid rgba(255,255,255,0.1)',
    color: '#E2E8F0',
    fontFamily: 'inherit',
  };
  const focusIn = (e: React.FocusEvent<HTMLInputElement>) => {
    e.target.style.borderColor = 'rgba(0,212,255,0.5)';
    e.target.style.boxShadow = '0 0 0 3px rgba(0,212,255,0.08)';
  };
  const focusOut = (e: React.FocusEvent<HTMLInputElement>) => {
    e.target.style.borderColor = 'rgba(255,255,255,0.1)';
    e.target.style.boxShadow = 'none';
  };

  return (
    <div className="min-h-screen flex" style={{ background: '#080C12', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div
        className="hidden lg:flex lg:w-1/2 flex-col relative overflow-hidden"
        style={{ background: 'linear-gradient(135deg, #080C12 0%, #0F172A 50%, #080C12 100%)', borderRight: '1px solid rgba(255,255,255,0.05)' }}
      >
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: 'linear-gradient(rgba(0,212,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(0,212,255,0.03) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full opacity-8" style={{ background: 'radial-gradient(circle, #34D399, transparent)' }} />
        <div className="absolute -bottom-32 -left-32 w-80 h-80 rounded-full opacity-8" style={{ background: 'radial-gradient(circle, #00D4FF, transparent)' }} />

        <div className="relative z-10 flex items-center gap-3 px-10 pt-10">
          <div
            className="w-9 h-9 flex items-center justify-center rounded-xl"
            style={{ background: 'rgba(0,212,255,0.1)', border: '1px solid rgba(0,212,255,0.3)', boxShadow: '0 0 16px rgba(0,212,255,0.2)' }}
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
              style={{ background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.2)', color: '#34D399' }}
            >
              <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: '#34D399' }} />
              Free account — Full access
            </span>
          </div>
          <h2
            className="text-4xl font-bold leading-tight mb-4"
            style={{ color: '#F1F5F9', letterSpacing: '-0.02em' }}
          >
            Join the<br />
            <span style={{ background: 'linear-gradient(135deg, #34D399, #00D4FF)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              Survey Platform
            </span>
          </h2>
          <p className="text-sm leading-relaxed mb-10" style={{ color: '#475569', maxWidth: '380px' }}>
            Create your account and start using professional UAV-based land surveying tools today.
          </p>
          <div className="space-y-3">
            {[
              { label: 'Unlimited project management', color: '#00D4FF' },
              { label: 'Manual & drone image workflows', color: '#34D399' },
              { label: 'PDF, CSV and GeoJSON exports', color: '#A78BFA' },
              { label: 'Real-time processing monitoring', color: '#FBBF24' },
            ].map(f => (
              <div key={f.label} className="flex items-center gap-3">
                <CheckCircle className="w-4 h-4 flex-shrink-0" style={{ color: f.color }} />
                <span className="text-sm" style={{ color: '#94A3B8' }}>{f.label}</span>
              </div>
            ))}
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
          <span className="text-xs" style={{ color: '#1E293B' }}>© 2025 SUKOL</span>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-8 lg:p-12 relative">
        <div
          className="absolute inset-0"
          style={{ backgroundImage: 'radial-gradient(rgba(0,212,255,0.04) 1px, transparent 1px)', backgroundSize: '32px 32px' }}
        />
        <div className="w-full max-w-sm relative z-10">
          <div className="lg:hidden flex items-center gap-3 mb-10">
            <div className="w-9 h-9 flex items-center justify-center rounded-xl" style={{ background: 'rgba(0,212,255,0.1)', border: '1px solid rgba(0,212,255,0.3)' }}>
              <MapPin className="w-5 h-5" style={{ color: '#00D4FF' }} />
            </div>
            <span className="font-bold text-xl tracking-widest" style={{ color: '#F1F5F9' }}>SUKOL</span>
          </div>

          <div className="mb-8">
            <h1 className="text-2xl font-bold mb-2" style={{ color: '#F1F5F9', letterSpacing: '-0.02em' }}>Create account</h1>
            <p className="text-sm" style={{ color: '#475569' }}>Join SUKOL and start your survey journey</p>
          </div>

          {error && (
            <div
              className="flex items-center gap-3 px-4 py-3 mb-6 rounded-xl text-sm"
              style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)', color: '#F87171' }}
            >
              <div className="w-5 h-5 flex items-center justify-center rounded-full text-xs font-bold flex-shrink-0" style={{ background: 'rgba(248,113,113,0.2)', color: '#F87171' }}>!</div>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {[
              { id: 'name', label: 'Full Name', icon: User, type: 'text', placeholder: 'John Doe', value: name, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value) },
              { id: 'email', label: 'Email Address', icon: Mail, type: 'email', placeholder: 'user@example.com', value: email, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value) },
              { id: 'password', label: 'Password', icon: Lock, type: 'password', placeholder: 'Min. 6 characters', value: password, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setPassword(e.target.value) },
              { id: 'confirmPassword', label: 'Confirm Password', icon: Lock, type: 'password', placeholder: '••••••••', value: confirmPassword, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setConfirmPassword(e.target.value) },
            ].map(field => {
              const FieldIcon = field.icon;
              return (
                <div key={field.id}>
                  <label htmlFor={field.id} className="block text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: '#475569' }}>{field.label}</label>
                  <div className="relative">
                    <FieldIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#334155' }} />
                    <input id={field.id} type={field.type} value={field.value} onChange={field.onChange} required placeholder={field.placeholder}
                      className={`${inputClass} pl-10 pr-4`} style={inputStyle} onFocus={focusIn} onBlur={focusOut} />
                  </div>
                </div>
              );
            })}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-semibold rounded-xl transition-all duration-200 mt-2"
              style={{
                background: loading ? 'rgba(0,212,255,0.08)' : 'linear-gradient(135deg, rgba(0,212,255,0.2), rgba(56,189,248,0.12))',
                border: `1px solid ${loading ? 'rgba(0,212,255,0.2)' : 'rgba(0,212,255,0.5)'}`,
                color: '#00D4FF',
                fontFamily: 'inherit',
              }}
              onMouseEnter={e => { if (!loading) { (e.currentTarget as HTMLButtonElement).style.background = 'linear-gradient(135deg, rgba(0,212,255,0.28), rgba(56,189,248,0.18))'; (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 0 24px rgba(0,212,255,0.2)'; } }}
              onMouseLeave={e => { if (!loading) { (e.currentTarget as HTMLButtonElement).style.background = 'linear-gradient(135deg, rgba(0,212,255,0.2), rgba(56,189,248,0.12))'; (e.currentTarget as HTMLButtonElement).style.boxShadow = 'none'; } }}
            >
              {loading ? (
                <><div className="w-4 h-4 rounded-full border-2 animate-spin" style={{ borderColor: 'rgba(0,212,255,0.3)', borderTopColor: '#00D4FF' }} />Creating account...</>
              ) : (
                <>Create Account<ArrowRight className="w-4 h-4" /></>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-sm" style={{ color: '#334155' }}>
            Already have an account?{' '}
            <Link to="/login" className="font-semibold transition-all duration-150" style={{ color: '#00D4FF' }}
              onMouseEnter={e => (e.currentTarget.style.textShadow = '0 0 12px rgba(0,212,255,0.5)')}
              onMouseLeave={e => (e.currentTarget.style.textShadow = 'none')}>
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
