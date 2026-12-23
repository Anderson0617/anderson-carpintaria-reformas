import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY
const ADMIN_STORAGE_KEY = 'anderson-admin-auth'

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        storageKey: ADMIN_STORAGE_KEY,
        persistSession: typeof window !== 'undefined',
        autoRefreshToken: typeof window !== 'undefined',
        detectSessionInUrl: false,
      },
    })
  : null

const publicSupabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, { accessToken: async () => null })
  : null

export function clearStoredAdminSession() {
  try {
    window.localStorage.removeItem(ADMIN_STORAGE_KEY)
  } catch {
    // Quando o armazenamento não está disponível, não há sessão persistida para remover.
  }
}

export function getPublicSupabaseClient() {
  if (!publicSupabase) {
    throw new Error('Supabase não configurado. Preencha VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.')
  }

  return publicSupabase
}

export function getSupabaseClient() {
  if (!supabase) {
    throw new Error(
      'Supabase não configurado. Preencha VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.',
    )
  }

  return supabase
}
