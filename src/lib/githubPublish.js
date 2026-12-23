import { getSupabaseClient } from './supabase'

const workerUrl = import.meta.env.VITE_PUBLISH_WORKER_URL?.trim()

export const isGithubPublishConfigured = Boolean(workerUrl)

export async function publishGithubWorkflow(
  { galleryItems = [], reviewItems = [], galleryIdsToDelete = [], reviewIdsToDelete = [] } = {},
) {
  if (!workerUrl) {
    throw new Error('Endpoint do Worker não configurado. Preencha VITE_PUBLISH_WORKER_URL.')
  }

  const { data, error } = await getSupabaseClient().auth.getSession()
  if (error || !data?.session?.access_token) {
    throw new Error('Faça login no ADM novamente antes de publicar.')
  }

  const response = await fetch(workerUrl, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify({
      galleryItems,
      reviewItems,
      galleryIdsToDelete,
      reviewIdsToDelete,
    }),
  })

  const payload = await response.json().catch(() => ({}))

  if (!response.ok || !payload.ok) {
    throw new Error(payload.message || 'Falha ao publicar no GitHub.')
  }

  return payload
}
