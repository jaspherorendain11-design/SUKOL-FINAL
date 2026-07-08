import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import {
  User, Bell, Shield, Database, Server,
  CheckCircle, XCircle, Loader2, Eye, EyeOff, KeyRound, Lock,
  Download, AlertTriangle, RefreshCw,
} from 'lucide-react';
import { testWebODMConnection } from '../services/webodm';
import { useWebODMStore, type AuthMethod, type WebODMConfig } from '../stores/webodmStore';

function SectionHeader({ icon: Icon, label, color = '#00D4FF' }: { icon: typeof User; label: string; color?: string }) {
  return (
    <div className="flex items-center gap-2 mb-4 pb-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
      <Icon className="w-3.5 h-3.5" style={{ color }} />
      <p className="text-[9px] uppercase tracking-widest font-semibold" style={{ color }}>{label}</p>
    </div>
  );
}

function SettingsPanel({ children }: { children: React.ReactNode }) {
  return (
    <div className="p-4" style={{ background: 'rgba(15,23,42,0.9)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '2px' }}>
      {children}
    </div>
  );
}

function CyberInput({ value, onChange, type = 'text', placeholder, disabled, icon: Icon, showToggle, onToggle, showValue }: {
  value: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  type?: string;
  placeholder?: string;
  disabled?: boolean;
  icon?: typeof User;
  showToggle?: boolean;
  onToggle?: () => void;
  showValue?: boolean;
}) {
  const inputType = showToggle ? (showValue ? 'text' : 'password') : type;
  return (
    <div className="relative">
      {Icon && <Icon className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: '#334155' }} />}
      <input
        type={inputType}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        disabled={disabled}
        className="w-full py-2 text-xs outline-none transition"
        style={{
          background: disabled ? 'rgba(0,0,0,0.3)' : '#080C12',
          border: '1px solid rgba(255,255,255,0.08)',
          color: disabled ? '#334155' : '#E2E8F0',
          borderRadius: '2px',
          fontFamily: 'inherit',
          paddingLeft: Icon ? '36px' : '12px',
          paddingRight: showToggle ? '36px' : '12px',
          cursor: disabled ? 'not-allowed' : 'text',
        }}
        onFocus={e => { if (!disabled) { e.target.style.borderColor = '#00D4FF'; e.target.style.boxShadow = '0 0 0 1px rgba(0,212,255,0.1)'; } }}
        onBlur={e => { e.target.style.borderColor = 'rgba(255,255,255,0.08)'; e.target.style.boxShadow = 'none'; }}
      />
      {showToggle && onToggle && (
        <button
          type="button"
          onClick={onToggle}
          className="absolute right-3 top-1/2 -translate-y-1/2 transition"
          style={{ color: '#334155' }}
          tabIndex={-1}
          onMouseEnter={e => (e.currentTarget.style.color = '#94A3B8')}
          onMouseLeave={e => (e.currentTarget.style.color = '#334155')}
        >
          {showValue ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        </button>
      )}
    </div>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="block text-[10px] uppercase tracking-widest mb-1.5" style={{ color: '#334155' }}>{children}</label>
  );
}

export default function Settings() {
  const { user, signOut } = useAuth();
  const { config, setConfig, setConnected, isConnected } = useWebODMStore();

  const [url, setUrl] = useState('');
  const [authMethod, setAuthMethod] = useState<AuthMethod>('jwt');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showApiToken, setShowApiToken] = useState(false);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle');
  const [testMessage, setTestMessage] = useState('');
  const [saved, setSaved] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [passwordMessage, setPasswordMessage] = useState('');

  const [sessionStatus, setSessionStatus] = useState<'checking' | 'valid' | 'expired' | 'none'>('checking');

  useEffect(() => {
    let cancelled = false;
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (cancelled) return;
      if (!session?.access_token) { setSessionStatus('none'); return; }
      try {
        const payload = JSON.parse(atob(session.access_token.split('.')[1]));
        const ok = (payload.exp ?? 0) > Date.now() / 1000 + 30;
        setSessionStatus(ok ? 'valid' : 'expired');
      } catch {
        setSessionStatus('expired');
      }
    };
    checkSession();
    return () => { cancelled = true; };
  }, [user]);

  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    if (config) {
      setUrl(config.url || '');
      setAuthMethod(config.authMethod || 'jwt');
      setUsername(config.username || '');
      setPassword(config.password || '');
      setApiToken(config.apiToken || '');
    }
  }, [config]);

  const handleTestConnection = async () => {
    if (!url.trim()) {
      setTestStatus('error');
      setTestMessage('Enter a WebODM URL first');
      return;
    }
    if (authMethod === 'jwt' && (!username.trim() || !password.trim())) {
      setTestStatus('error');
      setTestMessage('Username and password are required for JWT auth');
      return;
    }
    if (authMethod === 'api_token' && !apiToken.trim()) {
      setTestStatus('error');
      setTestMessage('API Token is required');
      return;
    }

    setTestStatus('testing');
    setTestMessage('');

    const result = await testWebODMConnection({
      url: url.trim().replace(/\/+$/, ''),
      authMethod,
      username: username.trim(),
      password: password.trim(),
      apiToken: apiToken.trim(),
    });

    setTestStatus(result.ok ? 'ok' : 'error');
    setTestMessage(result.message);
    setConnected(result.ok);
  };

  const handleSave = () => {
    const newConfig: WebODMConfig = {
      url: url.trim().replace(/\/+$/, ''),
      authMethod,
      username: username.trim(),
      password: password.trim(),
      apiToken: apiToken.trim(),
    };

    // setConfig triggers Zustand persist (localStorage) AND Supabase upsert
    setConfig(newConfig);

    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleChangePassword = async () => {
    if (!newPassword || newPassword.length < 6) {
      setPasswordStatus('error');
      setPasswordMessage('Password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus('error');
      setPasswordMessage('Passwords do not match');
      return;
    }

    setPasswordStatus('loading');
    setPasswordMessage('');

    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setPasswordStatus('ok');
      setPasswordMessage('Password updated successfully');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => setPasswordStatus('idle'), 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPasswordStatus('error');
      setPasswordMessage(msg);
    }
  };

  const handleExportData = async () => {
    if (!user) return;
    setExporting(true);

    try {
      const { data: projects } = await supabase
        .from('projects')
        .select('id, name, description, created_at')
        .eq('user_id', user.id);

      const projectIds = (projects || []).map(p => p.id);

      const [imagesRes, boundariesRes, jobsRes] = await Promise.all([
        projectIds.length > 0
          ? supabase.from('images').select('*').in('project_id', projectIds)
          : Promise.resolve({ data: [] }),
        projectIds.length > 0
          ? supabase.from('boundaries').select('id, project_id, name, area_sqm, area_hectares, area_acres, created_at').in('project_id', projectIds)
          : Promise.resolve({ data: [] }),
        projectIds.length > 0
          ? supabase.from('processing_jobs').select('*').in('project_id', projectIds)
          : Promise.resolve({ data: [] }),
      ]);

      const exportData = {
        exported_at: new Date().toISOString(),
        user_id: user.id,
        email: user.email,
        projects: projects || [],
        images: imagesRes.data || [],
        boundaries: boundariesRes.data || [],
        processing_jobs: jobsRes.data || [],
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sukol-export-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export failed:', err);
      alert('Export failed. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirm !== user?.email) {
      alert('Email does not match. Please type your email exactly to confirm deletion.');
      return;
    }

    setDeleting(true);
    try {
      if (!user) throw new Error('No user');

      const { data: projects } = await supabase
        .from('projects')
        .select('id')
        .eq('user_id', user.id);

      const projectIds = (projects || []).map(p => p.id);

      if (projectIds.length > 0) {
        const { data: images } = await supabase
          .from('images')
          .select('storage_path')
          .in('project_id', projectIds);

        const storagePaths = (images || [])
          .filter(img => img.storage_path)
          .map(img => img.storage_path.replace(/^uav-images\//, ''));

        if (storagePaths.length > 0) {
          await supabase.storage.from('uav-images').remove(storagePaths);
        }

        await supabase.from('images').delete().in('project_id', projectIds);
        await supabase.from('boundaries').delete().in('project_id', projectIds);
        await supabase.from('processing_jobs').delete().in('project_id', projectIds);
        await supabase.from('orthomosaics').delete().in('project_id', projectIds);
        await supabase.from('projects').delete().eq('user_id', user.id);
      }

      await supabase.auth.signOut();
    } catch (err) {
      console.error('Delete account error:', err);
      alert('Failed to delete account. Please contact support.');
      setDeleting(false);
    }
  };

  const authMethods: { value: AuthMethod; label: string; description: string; icon: typeof KeyRound }[] = [
    { value: 'jwt', label: 'JWT_AUTH', description: 'Username/password → JWT via /api/token-auth/', icon: User },
    { value: 'api_token', label: 'API_TOKEN', description: 'Long-lived token from WebODM Admin', icon: KeyRound },
    { value: 'none', label: 'NO_AUTH', description: 'WebODM configured for public access', icon: Shield },
  ];

  const cyBtn = (label: string, onClick: () => void, disabled?: boolean, loading?: boolean, color = '#00D4FF') => (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] uppercase tracking-widest transition disabled:opacity-40 disabled:cursor-not-allowed"
      style={{ border: `1px solid ${color}`, color, background: `${color}12`, borderRadius: '2px', fontFamily: 'inherit' }}
      onMouseEnter={e => { if (!disabled) (e.currentTarget as HTMLButtonElement).style.background = `${color}22`; }}
      onMouseLeave={e => { if (!disabled) (e.currentTarget as HTMLButtonElement).style.background = `${color}12`; }}
    >
      {loading && <Loader2 className="w-3 h-3 animate-spin" />}
      {label}
    </button>
  );

  return (
    <div className="p-5 max-w-3xl mx-auto" style={{ background: '#080C12' }}>
      <div className="mb-6">
        <p className="text-[9px] uppercase tracking-widest mb-1" style={{ color: '#334155' }}>// CONFIGURATION</p>
        <h1 className="text-lg font-bold tracking-tight" style={{ color: '#F1F5F9' }}>SYSTEM_SETTINGS</h1>
        <p className="text-xs mt-0.5" style={{ color: '#475569' }}>Manage your account and platform configuration</p>
      </div>

      <div className="space-y-4">
        <SettingsPanel>
          <SectionHeader icon={User} label="ACCOUNT_INFO" />
          <div className="space-y-3">
            <div>
              <FieldLabel>EMAIL_ADDRESS</FieldLabel>
              <CyberInput value={user?.email || ''} disabled type="email" />
            </div>
            <div>
              <FieldLabel>USER_ID</FieldLabel>
              <CyberInput value={user?.id || ''} disabled />
            </div>
          </div>
        </SettingsPanel>

        <SettingsPanel>
          <SectionHeader icon={Lock} label="CHANGE_PASSWORD" color="#94A3B8" />
          <div className="space-y-3">
            <div>
              <FieldLabel>NEW_PASSWORD</FieldLabel>
              <CyberInput
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder="Enter new password (min 6 characters)"
                showToggle
                onToggle={() => setShowNewPassword(v => !v)}
                showValue={showNewPassword}
              />
            </div>
            <div>
              <FieldLabel>CONFIRM_NEW_PASSWORD</FieldLabel>
              <CyberInput
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                type="password"
                placeholder="Repeat new password"
              />
            </div>

            {passwordStatus !== 'idle' && (
              <div
                className="flex items-center gap-2 px-3 py-2 text-xs"
                style={{
                  background: passwordStatus === 'ok' ? 'rgba(52,211,153,0.08)' : passwordStatus === 'error' ? 'rgba(248,113,113,0.08)' : 'rgba(0,212,255,0.08)',
                  border: `1px solid ${passwordStatus === 'ok' ? '#34D399' : passwordStatus === 'error' ? '#F87171' : '#00D4FF'}`,
                  borderRadius: '2px',
                  color: passwordStatus === 'ok' ? '#34D399' : passwordStatus === 'error' ? '#F87171' : '#00D4FF',
                }}
              >
                {passwordStatus === 'loading' && <Loader2 className="w-3 h-3 animate-spin" />}
                {passwordStatus === 'ok' && <CheckCircle className="w-3 h-3" />}
                {passwordStatus === 'error' && <XCircle className="w-3 h-3" />}
                <span className="uppercase tracking-wide text-[10px]">
                  {passwordStatus === 'loading' ? 'UPDATING_PASSWORD...' : passwordMessage}
                </span>
              </div>
            )}

            <div>
              {cyBtn(
                passwordStatus === 'loading' ? 'UPDATING...' : 'UPDATE_PASSWORD',
                handleChangePassword,
                passwordStatus === 'loading' || !newPassword || !confirmPassword,
                passwordStatus === 'loading',
              )}
            </div>
          </div>
        </SettingsPanel>

        <SettingsPanel>
          <div className="flex items-center justify-between mb-4 pb-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
            <div className="flex items-center gap-2">
              <Server className="w-3.5 h-3.5" style={{ color: '#00D4FF' }} />
              <p className="text-[9px] uppercase tracking-widest font-semibold" style={{ color: '#00D4FF' }}>WEBODM_CONFIG</p>
            </div>
            {isConnected && (
              <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] uppercase tracking-widest" style={{ border: '1px solid #34D399', color: '#34D399', background: 'rgba(52,211,153,0.08)', borderRadius: '2px' }}>
                <CheckCircle className="w-3 h-3" />
                CONNECTED
              </div>
            )}
          </div>
          <p className="text-[11px] mb-4" style={{ color: '#475569' }}>
            Connect your WebODM instance (local or via ngrok) to enable orthomosaic generation.
          </p>

          <div className="space-y-4">
            <div>
              <FieldLabel>WEBODM_SERVER_URL <span style={{ color: '#F87171' }}>*</span></FieldLabel>
              <CyberInput
                value={url}
                onChange={e => setUrl(e.target.value)}
                type="url"
                placeholder="https://xxxx.ngrok-free.app  or  http://localhost:8000"
              />
              <p className="text-[10px] mt-1" style={{ color: '#334155' }}>Base URL of your WebODM instance. Do not include a trailing slash.</p>
            </div>

            <div>
              <FieldLabel>AUTH_METHOD <span style={{ color: '#F87171' }}>*</span></FieldLabel>
              <div className="grid grid-cols-3 gap-2">
                {authMethods.map(({ value, label, description, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setAuthMethod(value)}
                    className="flex flex-col items-start gap-1.5 p-3 text-left transition"
                    style={{
                      background: authMethod === value ? 'rgba(0,212,255,0.08)' : '#080C12',
                      border: `1px solid ${authMethod === value ? '#00D4FF' : 'rgba(255,255,255,0.08)'}`,
                      borderRadius: '2px',
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <Icon className="w-3 h-3" style={{ color: authMethod === value ? '#00D4FF' : '#334155' }} />
                      <span className="text-[10px] uppercase tracking-wide font-medium" style={{ color: authMethod === value ? '#00D4FF' : '#475569' }}>{label}</span>
                    </div>
                    <p className="text-[9px] leading-snug" style={{ color: '#334155' }}>{description}</p>
                  </button>
                ))}
              </div>
            </div>

            {authMethod === 'jwt' && (
              <div className="space-y-3 p-3" style={{ background: '#080C12', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '2px' }}>
                <div className="flex items-start gap-2 px-2 py-1.5 text-[10px]" style={{ background: 'rgba(251,191,36,0.06)', border: '1px solid rgba(251,191,36,0.3)', borderRadius: '2px', color: '#FBBF24' }}>
                  <Lock className="w-3 h-3 mt-0.5 shrink-0" />
                  <span>Credentials exchanged server-side for a JWT token. Your password is never stored.</span>
                </div>
                <div>
                  <FieldLabel>USERNAME</FieldLabel>
                  <CyberInput value={username} onChange={e => setUsername(e.target.value)} placeholder="admin" />
                </div>
                <div>
                  <FieldLabel>PASSWORD</FieldLabel>
                  <CyberInput
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Your WebODM password"
                    showToggle
                    onToggle={() => setShowPassword(v => !v)}
                    showValue={showPassword}
                  />
                </div>
              </div>
            )}

            {authMethod === 'api_token' && (
              <div className="space-y-3 p-3" style={{ background: '#080C12', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '2px' }}>
                <div className="flex items-start gap-2 px-2 py-1.5 text-[10px]" style={{ background: 'rgba(0,212,255,0.06)', border: '1px solid rgba(0,212,255,0.2)', borderRadius: '2px', color: '#00D4FF' }}>
                  <KeyRound className="w-3 h-3 mt-0.5 shrink-0" />
                  <span>Uses <code className="px-1 rounded text-[9px]" style={{ background: 'rgba(0,212,255,0.1)' }}>Authorization: Token &lt;token&gt;</code>. Generate in WebODM: Admin › Application › API Access Tokens.</span>
                </div>
                <div>
                  <FieldLabel>API_TOKEN</FieldLabel>
                  <CyberInput
                    value={apiToken}
                    onChange={e => setApiToken(e.target.value)}
                    placeholder="Paste your API token here"
                    showToggle
                    onToggle={() => setShowApiToken(v => !v)}
                    showValue={showApiToken}
                  />
                </div>
              </div>
            )}

            {testStatus !== 'idle' && (
              <div
                className="flex items-start gap-2 px-3 py-2 text-[10px] uppercase tracking-wide"
                style={{
                  background: testStatus === 'ok' ? 'rgba(52,211,153,0.08)' : testStatus === 'error' ? 'rgba(248,113,113,0.08)' : 'rgba(0,212,255,0.08)',
                  border: `1px solid ${testStatus === 'ok' ? '#34D399' : testStatus === 'error' ? '#F87171' : '#00D4FF'}`,
                  borderRadius: '2px',
                  color: testStatus === 'ok' ? '#34D399' : testStatus === 'error' ? '#F87171' : '#00D4FF',
                }}
              >
                {testStatus === 'testing' && <Loader2 className="w-3 h-3 animate-spin mt-0.5 shrink-0" />}
                {testStatus === 'ok' && <CheckCircle className="w-3 h-3 mt-0.5 shrink-0" />}
                {testStatus === 'error' && <XCircle className="w-3 h-3 mt-0.5 shrink-0" />}
                <span>{testStatus === 'testing' ? 'TESTING_CONNECTION...' : testMessage}</span>
              </div>
            )}

            {sessionStatus !== 'valid' && (
              <div
                className="flex items-center gap-2 px-3 py-2 text-[10px] uppercase tracking-wide"
                style={{
                  background: sessionStatus === 'checking' ? 'rgba(0,212,255,0.06)' : 'rgba(248,113,113,0.08)',
                  border: `1px solid ${sessionStatus === 'checking' ? 'rgba(0,212,255,0.3)' : '#F87171'}`,
                  borderRadius: '2px',
                  color: sessionStatus === 'checking' ? '#00D4FF' : '#F87171',
                }}
              >
                {sessionStatus === 'checking' && <Loader2 className="w-3 h-3 animate-spin shrink-0" />}
                {sessionStatus === 'expired' && <XCircle className="w-3 h-3 shrink-0" />}
                {sessionStatus === 'none' && <XCircle className="w-3 h-3 shrink-0" />}
                <span>
                  {sessionStatus === 'checking' && 'CHECKING_SESSION...'}
                  {sessionStatus === 'expired' && 'SESSION_EXPIRED — log out and log in again before testing'}
                  {sessionStatus === 'none' && 'NO_SESSION — you are not logged in'}
                </span>
              </div>
            )}

            <div className="flex items-center gap-3 pt-1">
              <button
                onClick={handleTestConnection}
                disabled={testStatus === 'testing' || sessionStatus === 'expired' || sessionStatus === 'none'}
                className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] uppercase tracking-widest transition disabled:opacity-50"
                style={{ border: '1px solid rgba(255,255,255,0.08)', color: '#475569', background: 'transparent', borderRadius: '2px', fontFamily: 'inherit' }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#00D4FF'; (e.currentTarget as HTMLButtonElement).style.color = '#00D4FF'; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'rgba(255,255,255,0.08)'; (e.currentTarget as HTMLButtonElement).style.color = '#475569'; }}
              >
                {testStatus === 'testing' ? <><Loader2 className="w-3 h-3 animate-spin" /> TESTING...</> : <><RefreshCw className="w-3 h-3" /> TEST_CONNECTION</>}
              </button>
              {cyBtn(saved ? 'SAVED!' : 'SAVE_CONFIG', handleSave, false, false, saved ? '#34D399' : '#00D4FF')}
            </div>
          </div>
        </SettingsPanel>

        <SettingsPanel>
          <SectionHeader icon={Bell} label="NOTIFICATIONS" color="#34D399" />
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-xs font-medium mb-0.5" style={{ color: '#E2E8F0' }}>BROWSER_NOTIFICATIONS</p>
              <p className="text-[10px]" style={{ color: '#475569' }}>Notify when processing jobs complete</p>
            </div>
            <input
              type="checkbox"
              defaultChecked
              onChange={(e) => {
                if (e.target.checked && 'Notification' in window) {
                  Notification.requestPermission();
                }
              }}
              className="w-4 h-4 rounded"
              style={{ accentColor: '#00D4FF' }}
            />
          </label>
        </SettingsPanel>

        <SettingsPanel>
          <SectionHeader icon={Database} label="DATA_MANAGEMENT" color="#FBBF24" />
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3" style={{ background: '#080C12', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '2px' }}>
              <div>
                <p className="text-xs font-medium mb-0.5" style={{ color: '#E2E8F0' }}>EXPORT_ALL_DATA</p>
                <p className="text-[10px]" style={{ color: '#475569' }}>Download all projects, images, boundaries, and jobs as JSON</p>
              </div>
              <button
                onClick={handleExportData}
                disabled={exporting}
                className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] uppercase tracking-widest transition disabled:opacity-40"
                style={{ border: '1px solid #FBBF24', color: '#FBBF24', background: 'rgba(251,191,36,0.08)', borderRadius: '2px', fontFamily: 'inherit' }}
                onMouseEnter={e => { if (!exporting) (e.currentTarget as HTMLButtonElement).style.background = 'rgba(251,191,36,0.15)'; }}
                onMouseLeave={e => { if (!exporting) (e.currentTarget as HTMLButtonElement).style.background = 'rgba(251,191,36,0.08)'; }}
              >
                {exporting ? <><Loader2 className="w-3 h-3 animate-spin" /> EXPORTING...</> : <><Download className="w-3 h-3" /> EXPORT</>}
              </button>
            </div>

            <div className="p-3" style={{ background: 'rgba(248,113,113,0.05)', border: '1px solid rgba(248,113,113,0.3)', borderRadius: '2px' }}>
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="text-xs font-medium mb-0.5" style={{ color: '#F87171' }}>DELETE_ACCOUNT</p>
                  <p className="text-[10px]" style={{ color: 'rgba(248,113,113,0.6)' }}>Permanently delete your account and all associated data. This cannot be undone.</p>
                </div>
                <button
                  onClick={() => setShowDeleteConfirm(!showDeleteConfirm)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] uppercase tracking-widest ml-4 shrink-0 transition"
                  style={{ border: '1px solid #F87171', color: '#F87171', background: 'rgba(248,113,113,0.08)', borderRadius: '2px', fontFamily: 'inherit' }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'rgba(248,113,113,0.15)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'rgba(248,113,113,0.08)')}
                >
                  <AlertTriangle className="w-3 h-3" />
                  DELETE
                </button>
              </div>

              {showDeleteConfirm && (
                <div className="mt-3 pt-3 space-y-3" style={{ borderTop: '1px solid rgba(248,113,113,0.2)' }}>
                  <p className="text-[10px]" style={{ color: 'rgba(248,113,113,0.8)' }}>
                    Type your email{' '}
                    <code className="px-1 py-0.5 text-[9px]" style={{ background: 'rgba(248,113,113,0.1)', color: '#F87171', borderRadius: '2px' }}>
                      {user?.email}
                    </code>{' '}
                    to confirm:
                  </p>
                  <input
                    type="email"
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    placeholder="Your email address"
                    className="w-full px-3 py-2 text-xs outline-none"
                    style={{ background: '#080C12', border: '1px solid rgba(255,82,82,0.4)', color: '#E2E8F0', borderRadius: '2px', fontFamily: 'inherit' }}
                    onFocus={e => (e.target.style.borderColor = '#F87171')}
                    onBlur={e => (e.target.style.borderColor = 'rgba(255,82,82,0.4)')}
                  />
                  <button
                    onClick={handleDeleteAccount}
                    disabled={deleting || deleteConfirm !== user?.email}
                    className="flex items-center gap-2 px-3 py-1.5 text-[10px] uppercase tracking-widest transition disabled:opacity-40 disabled:cursor-not-allowed"
                    style={{ background: 'rgba(248,113,113,0.15)', border: '1px solid #F87171', color: '#F87171', borderRadius: '2px', fontFamily: 'inherit' }}
                    onMouseEnter={e => { if (!(deleting || deleteConfirm !== user?.email)) (e.currentTarget as HTMLButtonElement).style.background = 'rgba(248,113,113,0.25)'; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(248,113,113,0.15)'; }}
                  >
                    {deleting ? <><Loader2 className="w-3 h-3 animate-spin" /> DELETING...</> : 'PERMANENTLY_DELETE_ACCOUNT'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </SettingsPanel>

        <SettingsPanel>
          <SectionHeader icon={Shield} label="ABOUT_SUKOL" color="#475569" />
          <div className="space-y-2">
            {[
              ['VERSION', '1.0.0'],
              ['SYSTEM', 'Spatial UAV-based Kontrol for Observation and Land measurement'],
              ['STACK', 'React · TypeScript · Supabase · PostGIS · WebODM · Leaflet'],
            ].map(([label, value]) => (
              <div key={label} className="flex gap-3 py-1" style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                <span className="text-[10px] uppercase tracking-wide shrink-0 w-20" style={{ color: '#334155' }}>{label}</span>
                <span className="text-[11px]" style={{ color: '#475569' }}>{value}</span>
              </div>
            ))}
          </div>
        </SettingsPanel>
      </div>
    </div>
  );
}
