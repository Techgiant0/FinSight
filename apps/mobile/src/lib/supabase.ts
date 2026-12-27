import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';

const CHUNK_SIZE = 1800;

/**
 * Chunked Expo SecureStore adapter to avoid the 2,048-byte Keystore limit
 * when storing Supabase JWT sessions on Android.
 */
const ChunkedSecureStoreAdapter = {
  async getItem(key: string): Promise<string | null> {
    try {
      const countRaw = await SecureStore.getItemAsync(`${key}__chunks`);
      if (!countRaw) {
        return await SecureStore.getItemAsync(key);
      }
      const count = Number(countRaw);
      const parts: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const part = await SecureStore.getItemAsync(`${key}__${i}`);
        if (part === null) return null;
        parts.push(part);
      }
      return parts.join('');
    } catch {
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(key, value);
      await SecureStore.deleteItemAsync(`${key}__chunks`);
      return;
    }
    const chunks: string[] = [];
    for (let i = 0; i < value.length; i += CHUNK_SIZE) {
      chunks.push(value.slice(i, i + CHUNK_SIZE));
    }
    await SecureStore.setItemAsync(`${key}__chunks`, String(chunks.length));
    for (let i = 0; i < chunks.length; i += 1) {
      await SecureStore.setItemAsync(`${key}__${i}`, chunks[i] ?? '');
    }
  },
  async removeItem(key: string): Promise<void> {
    const countRaw = await SecureStore.getItemAsync(`${key}__chunks`);
    if (countRaw) {
      const count = Number(countRaw);
      for (let i = 0; i < count; i += 1) {
        await SecureStore.deleteItemAsync(`${key}__${i}`);
      }
      await SecureStore.deleteItemAsync(`${key}__chunks`);
    }
    await SecureStore.deleteItemAsync(key);
  },
};

export const PASSWORD_RECOVERY_REDIRECT = 'finsight://auth/reset-password';

export const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey && supabaseUrl.startsWith('https://'));
}

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: ChunkedSecureStoreAdapter,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    })
  : null;

// Recovery links must not inherit an unrelated signed-in user or grant banking
// access. Only the PKCE verifier needs to survive the email app round trip.
export function createRecoveryClient() {
  const memory = new Map<string, string>();
  return isSupabaseConfigured() ? createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      storageKey: 'finsight-recovery',
      flowType: 'pkce',
      detectSessionInUrl: false,
      autoRefreshToken: false,
      persistSession: true,
      storage: {
        getItem: async key => key.endsWith('-code-verifier')
          ? ChunkedSecureStoreAdapter.getItem(key) : memory.get(key) ?? null,
        setItem: async (key, value) => {
          if (key.endsWith('-code-verifier')) return ChunkedSecureStoreAdapter.setItem(key, value);
          memory.set(key, value);
        },
        removeItem: async key => {
          if (key.endsWith('-code-verifier')) return ChunkedSecureStoreAdapter.removeItem(key);
          memory.delete(key);
        },
      },
    },
  }) : null;
}

export function getEdgeFunctionUrl(fnName: string): string {
  if (!supabaseUrl) return '';
  return `${supabaseUrl.replace(/\/$/, '')}/functions/v1/${fnName}`;
}

