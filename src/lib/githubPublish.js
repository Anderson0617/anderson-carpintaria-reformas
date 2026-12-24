import { adminWorkerUrl, getAdminWorkerAccessToken } from './adminWorker'

export const isGithubPublishConfigured = Boolean(adminWorkerUrl)

export async function publishGithubWorkflow(
  { galleryItems = [], reviewItems = [], galleryIdsToDelete = [], reviewIdsToDelete = [] } = {},
) {
  if (!adminWorkerUrl) {
    throw new Error('Endpoint do Worker não configurado. Preencha VITE_PUBLISH_WORKER_URL.')
  }

  const accessToken = await getAdminWorkerAccessToken()
  const response = await fetch(adminWorkerUrl, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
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
