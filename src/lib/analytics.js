const MEASUREMENT_ID = 'G-NCWMVH8XJT'
const DISABLE_KEY = `ga-disable-${MEASUREMENT_ID}`
export const isAnalyticsEnabled = import.meta.env.PROD && import.meta.env.VITE_GA4_ENABLED === 'true'
export const ANALYTICS_CONSENT_KEY = 'anderson-carpintaria-analytics-consent'

const DEFAULT_CONSENT = {
  analytics_storage: 'denied',
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
}

const CAMPAIGN_PARAMETERS = ['utm_source', 'utm_medium', 'utm_campaign']
const CAMPAIGN_LABEL = /^[a-z][a-z0-9_-]{0,63}$/i
const PHONE_LIKE_SEQUENCE = /(?:\d[-_]?){9}/

let tagInitialized = false
let analyticsStorage = DEFAULT_CONSENT.analytics_storage

function getCampaignSearch(search) {
  const incoming = new URLSearchParams(search)
  const campaign = new URLSearchParams()

  for (const name of CAMPAIGN_PARAMETERS) {
    const values = incoming.getAll(name)
    const value = values[0]
    if (values.length !== 1 || !CAMPAIGN_LABEL.test(value) || PHONE_LIKE_SEQUENCE.test(value)) {
      return ''
    }
    campaign.set(name, value)
  }

  return campaign.toString()
}

function getReferrerOrigin(rawReferrer) {
  if (!rawReferrer) {
    return ''
  }

  let referrer
  try {
    referrer = new URL(rawReferrer)
  } catch {
    return ''
  }

  if (referrer.protocol === 'android-app:' && referrer.hostname === 'com.google.android.googlequicksearchbox') {
    return 'https://www.google.com/'
  }

  return referrer.protocol === 'https:' || referrer.protocol === 'http:' ? `${referrer.origin}/` : ''
}

export function readAnalyticsConsent() {
  try {
    const consent = window.localStorage.getItem(ANALYTICS_CONSENT_KEY)
    return consent === 'granted' || consent === 'denied' ? consent : null
  } catch {
    return null
  }
}

export function saveAnalyticsConsent(consent) {
  try {
    window.localStorage.setItem(ANALYTICS_CONSENT_KEY, consent)
  } catch {
    // A escolha ainda vale na página aberta quando o armazenamento está indisponível.
  }

  applyAnalyticsConsent(consent)
}

export function applyAnalyticsConsent(consent) {
  if (!isAnalyticsEnabled) {
    return
  }

  const nextStorage = consent === 'granted' ? 'granted' : 'denied'
  window[DISABLE_KEY] = nextStorage === 'denied'

  const changed = analyticsStorage !== nextStorage
  analyticsStorage = nextStorage

  if (tagInitialized && changed) {
    window.gtag('consent', 'update', { analytics_storage: analyticsStorage })
  }

  if (analyticsStorage === 'denied') {
    if (changed || consent === 'denied') {
      document.cookie = '_ga=; Max-Age=0; Path=/'
      document.cookie = `_ga_${MEASUREMENT_ID.slice(2)}=; Max-Age=0; Path=/`
    }
    return
  }

  if (tagInitialized) {
    return
  }

  tagInitialized = true
  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag() {
    window.dataLayer.push(arguments)
  }

  window.gtag('consent', 'default', DEFAULT_CONSENT)
  window.gtag('consent', 'update', { analytics_storage: analyticsStorage })
  const publicUrl = new URL(import.meta.env.BASE_URL, window.location.origin)
  publicUrl.search = getCampaignSearch(window.location.search)
  window.gtag('set', {
    page_location: publicUrl.href,
    page_referrer: getReferrerOrigin(document.referrer),
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_domain: 'none',
  })
  window.gtag('js', new Date())
  window.gtag('config', MEASUREMENT_ID)

  const script = document.createElement('script')
  script.async = true
  script.referrerPolicy = 'no-referrer'
  script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`
  document.head.appendChild(script)
}

export function trackWhatsAppClick(placement) {
  if (analyticsStorage === 'granted') {
    window.gtag('event', 'whatsapp_click', { send_to: MEASUREMENT_ID, placement })
  }
}
