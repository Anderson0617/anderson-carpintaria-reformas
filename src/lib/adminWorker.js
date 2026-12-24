import { getSupabaseClient } from './supabase'

export const adminWorkerUrl = import.meta.env.VITE_PUBLISH_WORKER_URL?.trim()

export async function getAdminWorkerAccessToken() {
  const { data, error } = await getSupabaseClient().auth.getSession()
  if (error || !data?.session?.access_token) {
    throw new Error('Faça login no ADM novamente.')
  }
  return data.session.access_token
}
