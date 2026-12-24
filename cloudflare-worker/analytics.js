const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REPORTS_URL = 'https://analyticsdata.googleapis.com/v1beta'
const READONLY_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly'
const HISTORY_TTL_MS = 5 * 60 * 1000
const REALTIME_TTL_MS = 30 * 1000
const textEncoder = new TextEncoder()

let project

export class AnalyticsUnavailable extends Error {}

function getProject(env) {
  const propertyId = env.GA4_PROPERTY_ID?.trim()
  const secret = env.GA4_SERVICE_ACCOUNT_JSON

  if (!/^\d+$/.test(propertyId ?? '') || !secret) {
    throw new AnalyticsUnavailable('Configure a propriedade GA4 e a conta de serviço no Worker.')
  }

  if (project?.propertyId === propertyId && project.secret === secret) return project

  let credentials
  try {
    credentials = JSON.parse(secret)
  } catch {
    throw new AnalyticsUnavailable('O segredo da conta de serviço do GA4 é inválido.')
  }

  if (credentials?.type !== 'service_account' || typeof credentials.client_email !== 'string' ||
    !credentials.client_email || typeof credentials.private_key !== 'string') {
    throw new AnalyticsUnavailable('O segredo deve conter uma chave JSON de conta de serviço.')
  }

  project = { propertyId, secret, credentials, cache: new Map() }
  return project
}

async function cached(cache, key, load, maxAge) {
  const existing = cache.get(key)
  if (existing?.pending) return existing.pending
  if (existing && existing.expiresAt > Date.now()) return existing.value

  const pending = load()
  cache.set(key, { pending })
  try {
    const value = await pending
    const ttl = typeof maxAge === 'function' ? maxAge(value) : maxAge
    cache.set(key, { value, expiresAt: Date.now() + ttl })
    return value
  } catch (error) {
    cache.delete(key)
    throw error
  }
}

function base64Url(bytes) {
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function encodeJson(value) {
  return base64Url(textEncoder.encode(JSON.stringify(value)))
}

async function fetchJson(url, options) {
  const response = await fetch(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error(`Serviço do Google indisponível (${response.status}).`)
  return response.json()
}

async function issueAccessToken({ credentials }) {
  const { client_email: email, private_key: pem, private_key_id: keyId } = credentials
  const body = pem.trim().match(/^-----BEGIN PRIVATE KEY-----\s+([A-Za-z0-9+/=\s]+?)\s+-----END PRIVATE KEY-----$/)?.[1]
  if (!body) throw new AnalyticsUnavailable('A chave privada da conta de serviço do GA4 é inválida.')

  const key = await crypto.subtle.importKey(
    'pkcs8', Uint8Array.from(atob(body.replace(/\s/g, '')), (byte) => byte.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'],
  )
  const now = Math.floor(Date.now() / 1000)
  const header = { alg: 'RS256', typ: 'JWT' }
  if (typeof keyId === 'string' && keyId) header.kid = keyId
  const claims = { iss: email, scope: READONLY_SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }
  const input = `${encodeJson(header)}.${encodeJson(claims)}`
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, textEncoder.encode(input))
  const token = await fetchJson(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${input}.${base64Url(new Uint8Array(signature))}`,
    }),
  })

  if (typeof token.access_token !== 'string' || !token.access_token || !(Number(token.expires_in) > 0)) {
    throw new Error('Resposta de autenticação do Google inválida.')
  }
  return token
}

async function callAnalytics(config, method, body) {
  const token = await cached(config.cache, 'token', () => issueAccessToken(config),
    (value) => Math.max(0, Number(value.expires_in) * 1000 - 60_000))
  return fetchJson(`${REPORTS_URL}/properties/${config.propertyId}:${method}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function metric(row, index = 0) {
  const raw = row?.metricValues?.[index]?.value
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null
  const number = Number(raw)
  return Number.isSafeInteger(number) ? number : null
}

function dimensions(row) {
  return (row.dimensionValues ?? []).map(({ value }) => value)
}

function sessionRows(report) {
  return (report.rows ?? []).flatMap((row) => {
    const value = metric(row)
    return value === null ? [] : [{ dimension: dimensions(row), value }]
  })
}

function groupSessions(report, groups) {
  const totals = new Map()
  for (const { dimension: [name], value } of sessionRows(report)) {
    const group = groups.get(name) ?? 'other'
    totals.set(group, (totals.get(group) ?? 0) + value)
  }
  return Object.fromEntries(totals)
}

function geography(report) {
  return sessionRows(report).map(({ dimension, value }) => ({ labels: dimension, sessions: value }))
}

const GOOGLE_SOURCE = {
  filter: {
    fieldName: 'sessionSource',
    stringFilter: { matchType: 'FULL_REGEXP', value: '(?:[a-z0-9-]+\\.)*google(?:\\.[a-z]{2,})*', caseSensitive: false },
  },
}

const TRAFFIC_GROUPS = new Map([
  ['Direct', 'direct'], ['Organic Social', 'social'], ['Paid Social', 'social'], ['Referral', 'referral'],
])
const DEVICES = new Map([['mobile', 'mobile'], ['desktop', 'desktop'], ['tablet', 'tablet']])

async function getHistory(config, days) {
  const dateRanges = [{ startDate: `${days - 1}daysAgo`, endDate: 'today' }]
  function report(metricNames, dimensionNames = [], options = {}) {
    return {
      dateRanges,
      metrics: metricNames.map((name) => ({ name })),
      dimensions: dimensionNames.map((name) => ({ name })),
      ...options,
    }
  }

  const sessions = ['sessions']
  const bySessionCount = [{ metric: { metricName: 'sessions' }, desc: true }]
  const topLocations = { limit: '10', orderBys: bySessionCount }
  const [summaryBatch, distributionBatch] = await Promise.all([
    callAnalytics(config, 'batchRunReports', { requests: [
      report(['totalUsers', 'sessions', 'screenPageViews']),
      report(['eventCount'], [], { dimensionFilter: {
        filter: { fieldName: 'eventName', stringFilter: { matchType: 'EXACT', value: 'whatsapp_click', caseSensitive: true } },
      } }),
      report(sessions, ['date'], { orderBys: [{ dimension: { dimensionName: 'date' } }] }),
      report(sessions, [], { dimensionFilter: GOOGLE_SOURCE }),
      report(sessions, ['sessionDefaultChannelGroup'], { dimensionFilter: { notExpression: GOOGLE_SOURCE } }),
    ] }),
    callAnalytics(config, 'batchRunReports', { requests: [
      report(sessions, ['deviceCategory']),
      report(sessions, ['country'], topLocations),
      report(sessions, ['region', 'country'], topLocations),
      report(sessions, ['city', 'region', 'country'], topLocations),
    ] }),
  ])

  if (summaryBatch.reports?.length !== 5 || distributionBatch.reports?.length !== 4) {
    throw new Error('O Google não retornou todos os relatórios do período.')
  }

  const [overview, whatsapp, series, google, channels] = summaryBatch.reports
  const [devices, countries, regions, cities] = distributionBatch.reports
  const row = overview.rows?.[0]
  const channelTotals = groupSessions(channels, TRAFFIC_GROUPS)
  const googleSessions = metric(google.rows?.[0])
  if (googleSessions !== null) channelTotals.google = googleSessions

  return {
    updatedAt: new Date().toISOString(),
    totals: { users: metric(row), sessions: metric(row, 1), views: metric(row, 2), whatsappClicks: metric(whatsapp.rows?.[0]) },
    series: sessionRows(series).flatMap(({ dimension: [date], value }) => /^\d{8}$/.test(date ?? '')
      ? [{ date: `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`, sessions: value }]
      : []),
    sources: channelTotals,
    devices: groupSessions(devices, DEVICES),
    countries: geography(countries),
    regions: geography(regions),
    cities: geography(cities),
    limited: [...summaryBatch.reports, ...distributionBatch.reports].some(({ metadata }) => (
      metadata?.subjectToThresholding || metadata?.dataLossFromOtherRow || metadata?.samplingMetadatas?.length > 0
    )),
  }
}

async function getRealtime(config) {
  const report = await callAnalytics(config, 'runRealtimeReport', {
    metrics: [{ name: 'activeUsers' }],
    minuteRanges: [{ startMinutesAgo: 29, endMinutesAgo: 0 }],
  })
  return { activeUsers: metric(report.rows?.[0]), updatedAt: new Date().toISOString() }
}

export async function getAnalyticsStatistics(env, days) {
  const config = getProject(env)
  const [history, realtime] = await Promise.allSettled([
    cached(config.cache, `history:${days}`, () => getHistory(config, days), HISTORY_TTL_MS),
    cached(config.cache, 'realtime', () => getRealtime(config), REALTIME_TTL_MS),
  ])
  if (history.status === 'rejected' && realtime.status === 'rejected') {
    if (history.reason instanceof AnalyticsUnavailable) throw history.reason
    throw new Error('Não foi possível consultar o Google Analytics. Confira a configuração e tente novamente.')
  }

  return { history: history.value ?? null, realtime: realtime.value ?? null }
}
