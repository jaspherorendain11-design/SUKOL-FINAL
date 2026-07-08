import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { supabase } from '../lib/supabase';

export type AuthMethod = 'jwt' | 'api_token' | 'none';

export interface WebODMConfig {
  url: string;
  authMethod: AuthMethod;
  username: string;
  password: string;
  apiToken: string;
}

const STORAGE_KEY = 'webodm_config_v2';

function migrateFromOldKeys(): WebODMConfig | null {
  try {
    const oldPersist = localStorage.getItem('webodm-config');
    if (oldPersist) {
      const parsed = JSON.parse(oldPersist) as { state?: { config?: Partial<WebODMConfig> } };
      const old = parsed?.state?.config;
      if (old?.url) {
        const migrated: WebODMConfig = {
          url: old.url,
          authMethod: (old.authMethod as AuthMethod) || 'jwt',
          username: old.username || '',
          password: old.password || '',
          apiToken: old.apiToken || '',
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ state: { config: migrated, isConnected: false }, version: 0 }));
        localStorage.removeItem('webodm-config');
        return migrated;
      }
    }

    const legacyUrl = localStorage.getItem('webodm_url');
    if (legacyUrl) {
      const legacyMethod = localStorage.getItem('webodm_auth_method') || 'basic';
      const migrated: WebODMConfig = {
        url: legacyUrl,
        authMethod: legacyMethod === 'basic' ? 'jwt' : legacyMethod === 'token' ? 'api_token' : 'none',
        username: localStorage.getItem('webodm_username') || '',
        password: localStorage.getItem('webodm_password') || '',
        apiToken: localStorage.getItem('webodm_token') || '',
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ state: { config: migrated, isConnected: false }, version: 0 }));
      return migrated;
    }
  } catch {
    /* ignore migration errors */
  }
  return null;
}

migrateFromOldKeys();

interface WebODMState {
  config: WebODMConfig | null;
  isConnected: boolean;
  isSyncing: boolean;
  setConfig: (config: WebODMConfig) => void;
  clearConfig: () => void;
  setConnected: (status: boolean) => void;
  saveToSupabase: (config: WebODMConfig) => Promise<void>;
  loadFromSupabase: () => Promise<void>;
}

export const useWebODMStore = create<WebODMState>()(
  persist(
    (set, get) => ({
      config: null,
      isConnected: false,
      isSyncing: false,

      setConfig: (config) => {
        set({ config });
        get().saveToSupabase(config);
      },

      clearConfig: () => set({ config: null, isConnected: false }),

      setConnected: (status) => set({ isConnected: status }),

      saveToSupabase: async (config) => {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (!session?.user) return;

          await supabase.from('webodm_settings').upsert({
            user_id: session.user.id,
            server_url: config.url,
            auth_method: config.authMethod,
            username: config.username,
            password: config.password,
            api_token: config.apiToken,
            updated_at: new Date().toISOString(),
          }, { onConflict: 'user_id' });
        } catch {
          /* Supabase save failure is non-fatal; localStorage persist still works */
        }
      },

      loadFromSupabase: async () => {
        try {
          set({ isSyncing: true });
          const { data: { session } } = await supabase.auth.getSession();
          if (!session?.user) return;

          const { data, error } = await supabase
            .from('webodm_settings')
            .select('*')
            .eq('user_id', session.user.id)
            .maybeSingle();

          if (error || !data) return;

          const serverConfig: WebODMConfig = {
            url: data.server_url || '',
            authMethod: (data.auth_method as AuthMethod) || 'jwt',
            username: data.username || '',
            password: data.password || '',
            apiToken: data.api_token || '',
          };

          if (serverConfig.url) {
            set({ config: serverConfig });
          }
        } catch {
          /* Load failure is non-fatal */
        } finally {
          set({ isSyncing: false });
        }
      },
    }),
    {
      name: STORAGE_KEY,
      partialize: (state) => ({
        config: state.config,
        isConnected: state.isConnected,
      }),
    }
  )
);

export function getWebODMConfigFromStore(): WebODMConfig | null {
  return useWebODMStore.getState().config;
}
