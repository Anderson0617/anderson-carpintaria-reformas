import { adminWorkerUrl, getAdminWorkerAccessToken } from './adminWorker'

export async function getAdminAnalytics(days, signal) {
  if (!adminWorkerUrl) throw new Error('Configure o endpoint do Worker para consultar o GA4.')

  const url = new URL(adminWorkerUrl)
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/analytics`
  url.search = new URLSearchParams({ days: String(days) }).toString()
  url.hash = ''

  const accessToken = await getAdminWorkerAccessToken()
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
    redirect: 'error',
    signal,
  })

  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.ok) {
    throw new Error(data?.message || 'Não foi possível carregar as estatísticas.')
  }

  return data
}
