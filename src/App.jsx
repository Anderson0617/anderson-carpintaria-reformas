import { useEffect, useRef, useState } from 'react'
import AdminPanel, { updateByPath } from './components/AdminPanel'
import PrivacyPreferences from './components/PrivacyPreferences'
import Carousel from './components/Carousel'
import IntroVideo from './components/IntroVideo'
import ReviewSection from './components/ReviewSection'
import { deckCarousel } from './data/workCarousels'
import {
  defaultDraftContent,
  defaultPublishedContent,
  defaultPublishedReviews,
  defaultReviews,
  fixedGallerySections,
  serviceItems,
} from './data/siteData'
import {
  createReview as createSupabaseReview,
  deleteReview as deleteSupabaseReview,
  listGithubPublicReviews,
  listAdminReviews,
  mergePublicReviewLists,
  listPublicReviews,
  updateReviewStatus as updateSupabaseReviewStatus,
} from './lib/reviews'
import {
  deleteGalleryEntry as deleteSupabaseGalleryEntry,
  groupGalleryEntries,
  listGithubGalleryEntries,
  listAdminGalleryEntries,
  listPublicGalleryEntries,
  mergePublicGalleryEntries,
  publishGalleryEntriesByIds as publishSupabaseGalleryEntriesByIds,
  updateGalleryEntryDescription,
  uploadGalleryEntry,
} from './lib/gallery'
import { loadState, saveState } from './lib/storage'
import { clearStoredAdminSession, getSupabaseClient, isSupabaseConfigured, supabase } from './lib/supabase'
import {
  countGoogleSiteVisits,
  getCachedGoogleVisitCount,
  getGoogleSiteVisits,
  listRecentVisits,
  incrementSiteVisits,
  recordApproximateVisitLocation,
} from './lib/visitors'
import { getOrCreateVisitorSessionId } from './lib/location'
import { isGithubPublishConfigured, publishGithubWorkflow } from './lib/githubPublish'
import { listGithubHiddenState } from './lib/githubVisibility'
import { EDITABLE_MEDIA_PATHS, isDataUrl, listPublicEditableMedia, uploadEditableMediaAssets } from './lib/mediaAssets'
import {
  deleteGalleryDraftFile,
  getGalleryDraftPublishPayload,
  saveGalleryDraftFile,
} from './lib/galleryDraftStore'

function createDefaultSiteState() {
  return {
    draftContent: structuredClone(defaultDraftContent),
    publishedContent: structuredClone(defaultPublishedContent),
  }
}

const VISIT_SESSION_KEY = 'anderson-carpintaria-visit-registered'
const VISIT_LOCATION_KEY = 'anderson-carpintaria-visit-location-recorded'
const WHATSAPP_CATALOG_LINK = 'https://wa.me/5548991691906?text=Olá%20Gostaria%20de%20Mais%20Informações%20Desde%20Já%20agradeço.'

function applyEditableMediaOverrides(content, overrides) {
  let nextContent = structuredClone(content)

  for (const [key, url] of Object.entries(overrides)) {
    const path = EDITABLE_MEDIA_PATHS[key]
    if (!path || !url) {
      continue
    }

    nextContent = updateByPath(nextContent, path, url)
  }

  return nextContent
}

function mergeEditableMediaIntoState(state, overrides) {
  const nextPublished = applyEditableMediaOverrides(state.publishedContent, overrides)
  let nextDraft = structuredClone(state.draftContent)

  for (const [key, url] of Object.entries(overrides)) {
    const path = EDITABLE_MEDIA_PATHS[key]
    if (!path || !url) {
      continue
    }

    const currentDraftValue = path.split('.').reduce((accumulator, segment) => accumulator?.[segment], nextDraft)
    if (!isDataUrl(currentDraftValue)) {
      nextDraft = updateByPath(nextDraft, path, url)
    }
  }

  return {
    ...state,
    draftContent: nextDraft,
    publishedContent: nextPublished,
  }
}

function collectPendingEditableMedia(content) {
  return Object.fromEntries(
    Object.entries(EDITABLE_MEDIA_PATHS)
      .map(([key, path]) => [key, path.split('.').reduce((accumulator, segment) => accumulator?.[segment], content)])
      .filter(([, value]) => isDataUrl(value)),
  )
}

function FallbackImage({ src, fallbackSrc, alt, onError, ...props }) {
  const [hasFailed, setHasFailed] = useState(false)

  useEffect(() => {
    setHasFailed(false)
  }, [src])

  const canUseFallback = Boolean(fallbackSrc)
  const imageSrc = (!src || hasFailed) && canUseFallback ? fallbackSrc : src
  const isUsingFallback = imageSrc === fallbackSrc

  return (
    <img
      {...props}
      src={imageSrc}
      alt={alt}
      onError={(event) => {
        onError?.(event)

        if (!isUsingFallback && canUseFallback) {
          setHasFailed(true)
        }
      }}
    />
  )
}

function mergeAdminGallerySources(supabaseEntries, githubEntries, optimisticGithubIds, hiddenGithubIds) {
  const supabaseById = new Map(supabaseEntries.map((entry) => [entry.id, entry]))
  const githubById = new Map(githubEntries.map((entry) => [entry.id, entry]))
  const hiddenIds = new Set(hiddenGithubIds)
  const ids = new Set([...supabaseById.keys(), ...githubById.keys(), ...optimisticGithubIds])

  return [...ids].flatMap((id) => {
    const supabaseEntry = supabaseById.get(id)
    const githubEntry = githubById.get(id)
    if (!supabaseEntry && !githubEntry) {
      return []
    }
    const isPublishedInSupabase = supabaseEntry?.status === 'published'
    const isHiddenInGithub = hiddenIds.has(id)
    const isPublishedInGithub = (githubById.has(id) || optimisticGithubIds.includes(id)) && !isHiddenInGithub
    const baseEntry = supabaseEntry ?? githubEntry

    return {
      ...baseEntry,
      id,
      category: supabaseEntry?.category ?? githubEntry?.category ?? 'carpintaria',
      name: supabaseEntry?.name ?? githubEntry?.name ?? 'foto',
      description: supabaseEntry?.description ?? githubEntry?.description ?? '',
      src: supabaseEntry?.src ?? githubEntry?.src ?? '',
      imagePath: supabaseEntry?.imagePath ?? githubEntry?.imagePath ?? '',
      status: supabaseEntry?.status ?? (isPublishedInGithub ? 'published' : 'draft'),
      createdAt:
        supabaseEntry?.createdAt ??
        githubEntry?.createdAt ??
        githubEntry?.publishedAt ??
        new Date().toISOString(),
      publishedAt: supabaseEntry?.publishedAt ?? githubEntry?.publishedAt ?? null,
      hasSupabaseRecord: Boolean(supabaseEntry),
      hasGithubRecord: Boolean(githubEntry),
      isHiddenInGithub,
      isPublishedInSupabase,
      isPublishedInGithub,
      isPublic: !isHiddenInGithub && (isPublishedInSupabase || isPublishedInGithub),
    }
  })
}

function mergeAdminReviewSources(supabaseReviews, githubReviews, optimisticGithubIds, hiddenGithubIds) {
  const supabaseById = new Map(supabaseReviews.map((review) => [review.id, review]))
  const githubById = new Map(githubReviews.map((review) => [review.id, review]))
  const hiddenIds = new Set(hiddenGithubIds)
  const ids = new Set([...supabaseById.keys(), ...githubById.keys(), ...optimisticGithubIds])

  return [...ids].flatMap((id) => {
    const supabaseReview = supabaseById.get(id)
    const githubReview = githubById.get(id)
    if (!supabaseReview && !githubReview) {
      return []
    }
    const isPublishedInSupabase = supabaseReview?.status === 'approved'
    const isHiddenInGithub = hiddenIds.has(id)
    const isPublishedInGithub = (githubById.has(id) || optimisticGithubIds.includes(id)) && !isHiddenInGithub
    const baseReview = supabaseReview ?? githubReview

    return {
      ...baseReview,
      id,
      stars: supabaseReview?.stars ?? githubReview?.stars ?? 5,
      comment: supabaseReview?.comment ?? githubReview?.comment ?? '',
      status: supabaseReview?.status ?? (isPublishedInGithub ? 'approved' : 'pending'),
      createdAt:
        supabaseReview?.createdAt ??
        githubReview?.createdAt ??
        githubReview?.publishedAt ??
        new Date().toISOString(),
      country: supabaseReview?.country ?? githubReview?.country ?? null,
      countryCode: supabaseReview?.countryCode ?? githubReview?.countryCode ?? null,
      region: supabaseReview?.region ?? githubReview?.region ?? null,
      regionCode: supabaseReview?.regionCode ?? githubReview?.regionCode ?? null,
      city: supabaseReview?.city ?? githubReview?.city ?? null,
      neighborhood: supabaseReview?.neighborhood ?? githubReview?.neighborhood ?? null,
      precision: supabaseReview?.precision ?? githubReview?.precision ?? 'unknown',
      hasSupabaseRecord: Boolean(supabaseReview),
      hasGithubRecord: Boolean(githubReview),
      isHiddenInGithub,
      isPublishedInSupabase,
      isPublishedInGithub,
      isPublic: !isHiddenInGithub && (isPublishedInSupabase || isPublishedInGithub),
    }
  })
}

function SectionDivider({ image, fallbackImage, position = 'center' }) {
  return (
    <div className="section-divider">
      <div className="section-divider__glow" />
      <FallbackImage
        src={image}
        fallbackSrc={fallbackImage}
        alt=""
        loading="lazy"
        style={{ objectPosition: position }}
      />
    </div>
  )
}

function SectionHeading({ eyebrow, title, text }) {
  return (
    <div className="section-copy">
      {eyebrow ? <p className="section-copy__label">{eyebrow}</p> : null}
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  )
}

function ExtraGallery({ title, photos }) {
  return (
    <section className="panel extra-gallery">
      <div className="section-copy section-copy--tight">
        <p className="section-copy__label">Novas fotos</p>
        <h3>{title}</h3>
      </div>

      <div className="masonry-grid">
        {photos.length ? (
          photos.map((photo) => (
            <article className="masonry-card" key={photo.id}>
              <img src={photo.src} alt={photo.name || title} loading="lazy" />
              <div className="masonry-card__body">
                <p>{photo.description || 'Espaço reservado para descrição futura.'}</p>
              </div>
            </article>
          ))
        ) : (
          <article className="masonry-card masonry-card--placeholder">
            <div className="masonry-card__body">
              <strong>Novos trabalhos serão publicados aqui</strong>
              <p>Esta área será atualizada com novas fotos de obras e serviços concluídos.</p>
            </div>
          </article>
        )}
      </div>
    </section>
  )
}

function loadStoredSiteState() {
  const storedState = loadState(createDefaultSiteState())

  return {
    ...storedState,
    publishedContent: {
      ...storedState.publishedContent,
      media: {
        ...storedState.publishedContent.media,
        presentationPhoto: defaultPublishedContent.media.presentationPhoto,
      },
    },
  }
}

function App() {
  const [siteState, setSiteState] = useState(createDefaultSiteState)
  const [storageReady, setStorageReady] = useState(false)
  const [reviews, setReviews] = useState(() => [])
  const [publicReviews, setPublicReviews] = useState(() => defaultPublishedReviews)
  const [githubPublicReviews, setGithubPublicReviews] = useState(() => [])
  const [adminOpen, setAdminOpen] = useState(false)
  const [passwordModalOpen, setPasswordModalOpen] = useState(false)
  const [loginEmail, setLoginEmail] = useState('')
  const [passwordValue, setPasswordValue] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [adminAuthPending, setAdminAuthPending] = useState(false)
  const [publishMessage, setPublishMessage] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [adminReviewsLoading, setAdminReviewsLoading] = useState(false)
  const [reviewMutationPending, setReviewMutationPending] = useState(false)
  const [galleryEntries, setGalleryEntries] = useState(() => [])
  const [publicGalleryEntries, setPublicGalleryEntries] = useState(() => [])
  const [githubGalleryEntries, setGithubGalleryEntries] = useState(() => [])
  const [galleryLoading, setGalleryLoading] = useState(false)
  const [galleryMutationPending, setGalleryMutationPending] = useState(false)
  const [visitCount, setVisitCount] = useState(0)
  const [visitCountReady, setVisitCountReady] = useState(false)
  const [locationConsent, setLocationConsent] = useState(false)
  const visitRegistration = useRef(null)
  const [recentVisits, setRecentVisits] = useState([])
  const [recentVisitsLoading, setRecentVisitsLoading] = useState(false)
  const [githubPublishPending, setGithubPublishPending] = useState(false)
  const [githubPublishStatus, setGithubPublishStatus] = useState('idle')
  const [githubPublishMessage, setGithubPublishMessage] = useState('Aguardando')
  const [optimisticGithubGalleryIds, setOptimisticGithubGalleryIds] = useState([])
  const [optimisticGithubReviewIds, setOptimisticGithubReviewIds] = useState([])
  const [githubHiddenGalleryIds, setGithubHiddenGalleryIds] = useState([])
  const [githubHiddenReviewIds, setGithubHiddenReviewIds] = useState([])
  const [supabaseMediaPending, setSupabaseMediaPending] = useState(false)
  const [supabaseMediaStatus, setSupabaseMediaStatus] = useState('idle')
  const [supabaseMediaMessage, setSupabaseMediaMessage] = useState('')
  const mobileMenuRef = useRef(null)
  const serviceGridRef = useRef(null)
  const publishTimeoutRef = useRef(null)
  const activeAdministrator = useRef(null)
  const adminRestorationBlocked = useRef(false)

  useEffect(() => {
    if (!supabase) return

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const current = activeAdministrator.current
      if (current && current.userId !== session?.user?.id) {
        closeAdminPanel()
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!adminOpen) return

    async function refreshAdminAccess() {
      const current = activeAdministrator.current
      if (!current) return

      try {
        if (!await hasAdminAccess() && activeAdministrator.current === current) {
          closeAdminPanel()
        }
      } catch {
        // Uma falha de rede não concede acesso aos dados ou ao Worker.
      }
    }

    function refreshAdminMedia() {
      if (document.visibilityState === 'visible') {
        refreshAdminGalleryEntries({ silent: true })
      }
    }

    const interval = window.setInterval(refreshAdminMedia, 10 * 60 * 1000)
    window.addEventListener('focus', refreshAdminAccess)
    document.addEventListener('visibilitychange', refreshAdminMedia)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshAdminAccess)
      document.removeEventListener('visibilitychange', refreshAdminMedia)
    }
  }, [adminOpen])

  useEffect(() => {
    if (!isSupabaseConfigured) return

    const refreshInterval = 45 * 60 * 1000
    let lastRefresh = Date.now()
    function refreshPublicMedia() {
      if (document.visibilityState !== 'visible' || Date.now() - lastRefresh < refreshInterval) return

      lastRefresh = Date.now()
      refreshPublicGalleryEntries({ silent: true })
      refreshPublicEditableMedia({ silent: true })
    }

    const interval = window.setInterval(refreshPublicMedia, refreshInterval)
    document.addEventListener('visibilitychange', refreshPublicMedia)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshPublicMedia)
    }
  }, [])

  useEffect(() => {
    setSiteState(loadStoredSiteState())
    setStorageReady(true)

    if (!isSupabaseConfigured && import.meta.env.DEV) {
      setReviews(defaultReviews)
    }
  }, [])

  useEffect(() => {
    if (storageReady) {
      saveState(siteState)
    }
  }, [siteState, storageReady])

  useEffect(() => () => window.clearTimeout(publishTimeoutRef.current), [])

  useEffect(() => {
    if (!mobileMenuOpen) {
      return undefined
    }

    function handlePointerDown(event) {
      if (!mobileMenuRef.current?.contains(event.target)) {
        setMobileMenuOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [mobileMenuOpen])

  useEffect(() => {
    const grid = serviceGridRef.current
    if (!grid || !window.IntersectionObserver) {
      return undefined
    }

    const mediaQuery = window.matchMedia('(max-width: 720px)')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const hover = window.matchMedia('(hover: hover)')
    const visibleFraction = 0.25
    let intervalId
    let animationFrame = null
    let lastManualScroll = -Infinity

    function stopScroll() {
      if (animationFrame === null) {
        return
      }

      window.cancelAnimationFrame(animationFrame)
      animationFrame = null
      grid.classList.remove('service-grid--advancing')
    }

    function advanceService() {
      const interacting = grid.matches(':focus-within') || (hover.matches && grid.matches(':hover'))
      if (document.hidden || interacting || performance.now() - lastManualScroll < 800) {
        return
      }

      const firstCard = grid.querySelector('.service-card')
      if (!firstCard) {
        return
      }

      const gap = Number.parseFloat(window.getComputedStyle(grid).columnGap) || 0
      const from = grid.scrollLeft
      const last = grid.scrollWidth - grid.clientWidth
      const to = from >= last - 8 ? 0 : Math.min(last, from + firstCard.getBoundingClientRect().width + gap)
      const start = performance.now()
      grid.classList.add('service-grid--advancing')

      function animate(now) {
        const progress = Math.max(0, Math.min(1, (now - start) / 350))
        const eased = progress * progress * (3 - 2 * progress)
        grid.scrollLeft = from + (to - from) * eased
        if (progress < 1) {
          animationFrame = window.requestAnimationFrame(animate)
        } else {
          stopScroll()
        }
      }

      animationFrame = window.requestAnimationFrame(animate)
    }

    function stopRotation() {
      window.clearInterval(intervalId)
      stopScroll()
    }

    const observer = new IntersectionObserver(([entry]) => {
      stopRotation()
      if (entry.intersectionRatio >= visibleFraction && mediaQuery.matches && !reducedMotion.matches) {
        intervalId = window.setInterval(advanceService, 3030)
      }
    }, { threshold: visibleFraction })

    function updateRotation() {
      stopRotation()
      observer.disconnect()
      if (!mediaQuery.matches) {
        grid.scrollLeft = 0
      } else if (!reducedMotion.matches) {
        observer.observe(grid)
      }
    }

    function pauseForInteraction() {
      lastManualScroll = performance.now()
      stopScroll()
    }

    function trackManualScroll() {
      if (animationFrame === null) {
        lastManualScroll = performance.now()
      }
    }

    const manualEvents = ['pointerdown', 'wheel', 'keydown']
    updateRotation()
    mediaQuery.addEventListener('change', updateRotation)
    reducedMotion.addEventListener('change', updateRotation)
    grid.addEventListener('scroll', trackManualScroll, { passive: true })
    manualEvents.forEach((event) => grid.addEventListener(event, pauseForInteraction, { passive: true }))

    return () => {
      stopRotation()
      observer.disconnect()
      mediaQuery.removeEventListener('change', updateRotation)
      reducedMotion.removeEventListener('change', updateRotation)
      grid.removeEventListener('scroll', trackManualScroll)
      manualEvents.forEach((event) => grid.removeEventListener(event, pauseForInteraction))
    }
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return
    }

    refreshPublicReviews({ silent: true })
  }, [])

  useEffect(() => {
    refreshGithubPublicReviews({ silent: true })
  }, [])

  useEffect(() => {
    refreshGithubHiddenState({ silent: true })
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return
    }

    refreshPublicGalleryEntries({ silent: true })
  }, [])

  useEffect(() => {
    refreshGithubGalleryEntries({ silent: true })
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return undefined
    }

    let cancelled = false
    let loadHandler = null
    let idleCallbackId = null
    let timeoutId = null
    let fallbackTimerId = null
    let remotePresentationPhoto = ''
    let releaseTriggered = false
    let applyScheduled = false
    let presentationApplied = false
    const interactionEvents = ['pointerdown', 'touchstart', 'keydown']

    function removeInteractionListeners() {
      interactionEvents.forEach((eventName) => {
        window.removeEventListener(eventName, handleFirstInteraction, true)
      })
    }

    function applyPresentationPhoto() {
      if (cancelled || presentationApplied || !remotePresentationPhoto) {
        return
      }

      presentationApplied = true
      setSiteState((current) =>
        mergeEditableMediaIntoState(current, { presentationPhoto: remotePresentationPhoto }),
      )
    }

    function schedulePresentationPhoto() {
      if (
        cancelled ||
        !releaseTriggered ||
        applyScheduled ||
        presentationApplied ||
        !remotePresentationPhoto
      ) {
        return
      }

      applyScheduled = true

      if (typeof window.requestIdleCallback === 'function') {
        idleCallbackId = window.requestIdleCallback(applyPresentationPhoto, { timeout: 2000 })
      } else {
        timeoutId = window.setTimeout(applyPresentationPhoto, 50)
      }
    }

    function releasePresentationPhoto() {
      if (cancelled || releaseTriggered) {
        return
      }

      releaseTriggered = true
      removeInteractionListeners()

      if (loadHandler) {
        window.removeEventListener('load', loadHandler)
        loadHandler = null
      }

      if (fallbackTimerId !== null) {
        window.clearTimeout(fallbackTimerId)
        fallbackTimerId = null
      }

      schedulePresentationPhoto()
    }

    function handleFirstInteraction(event) {
      if (event.isTrusted) {
        releasePresentationPhoto()
      }
    }

    function startFallbackTimer() {
      if (cancelled || releaseTriggered || fallbackTimerId !== null) {
        return
      }

      fallbackTimerId = window.setTimeout(() => {
        fallbackTimerId = null
        releasePresentationPhoto()
      }, 30000)
    }

    async function loadInitialEditableMedia() {
      try {
        const overrides = await listPublicEditableMedia()

        if (cancelled) {
          return
        }

        const { presentationPhoto, ...immediateOverrides } = overrides

        if (Object.keys(immediateOverrides).length) {
          setSiteState((current) => mergeEditableMediaIntoState(current, immediateOverrides))
        }

        remotePresentationPhoto = presentationPhoto || ''
        schedulePresentationPhoto()
      } catch (error) {
        console.error('Erro ao carregar mídias globais editadas', error)
      }
    }

    interactionEvents.forEach((eventName) => {
      window.addEventListener(eventName, handleFirstInteraction, {
        capture: true,
        passive: true,
      })
    })

    if (document.readyState === 'complete') {
      startFallbackTimer()
    } else {
      loadHandler = () => {
        loadHandler = null
        startFallbackTimer()
      }
      window.addEventListener('load', loadHandler, { once: true })
    }

    loadInitialEditableMedia()

    return () => {
      cancelled = true
      removeInteractionListeners()

      if (loadHandler) {
        window.removeEventListener('load', loadHandler)
      }

      if (idleCallbackId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleCallbackId)
      }

      if (timeoutId !== null) {
        window.clearTimeout(timeoutId)
      }

      if (fallbackTimerId !== null) {
        window.clearTimeout(fallbackTimerId)
      }
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    let cancelled = false

    async function syncVisitCount({ increment = false } = {}) {
      try {
        let nextGoogleCount = getCachedGoogleVisitCount()

        if (isSupabaseConfigured && increment) {
          try {
            visitRegistration.current = incrementSiteVisits({
              sessionId: getOrCreateVisitorSessionId(),
            })
            await visitRegistration.current
          } catch (error) {
            console.error('Erro ao carregar contador do Supabase', error)
          }
        }

        try {
          nextGoogleCount = increment ? await countGoogleSiteVisits() : await getGoogleSiteVisits()
        } catch (error) {
          console.error('Erro ao carregar contador do Google', error)
        }

        if (!Number.isFinite(nextGoogleCount) || nextGoogleCount <= 0) {
          try {
            nextGoogleCount = getCachedGoogleVisitCount()
          } catch (error) {
            console.error('Erro ao recuperar cache local do Google', error)
          }
        }

        if (!cancelled && Number.isFinite(nextGoogleCount)) {
          setVisitCount(nextGoogleCount)
          setVisitCountReady(true)
        }
      } catch (error) {
        console.error('Erro ao carregar contador global de visitas', error)
      }
    }

    const hasRegisteredVisit = window.sessionStorage.getItem(VISIT_SESSION_KEY) === '1'

    if (hasRegisteredVisit) {
      syncVisitCount()
    } else {
      window.sessionStorage.setItem(VISIT_SESSION_KEY, '1')
      syncVisitCount({ increment: true })
    }

    const refreshInterval = window.setInterval(() => {
      syncVisitCount()
    }, 15000)

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        syncVisitCount()
      }
    }

    function handleWindowFocus() {
      syncVisitCount()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('focus', handleWindowFocus)

    return () => {
      cancelled = true
      window.clearInterval(refreshInterval)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('focus', handleWindowFocus)
    }
  }, [])

  useEffect(() => {
    if (!locationConsent || !isSupabaseConfigured) {
      return
    }

    const controller = new AbortController()

    async function recordVisitLocation() {
      try {
        if (window.sessionStorage.getItem(VISIT_LOCATION_KEY) === '1') {
          return
        }

        await visitRegistration.current
        if (!controller.signal.aborted && await recordApproximateVisitLocation(
          getOrCreateVisitorSessionId(),
          controller.signal,
        )) {
          window.sessionStorage.setItem(VISIT_LOCATION_KEY, '1')
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('Não foi possível registrar a localização aproximada', error)
        }
      }
    }

    recordVisitLocation()
    return () => controller.abort()
  }, [locationConsent])

  function showToast(message) {
    setPublishMessage(message)
    window.clearTimeout(publishTimeoutRef.current)
    publishTimeoutRef.current = window.setTimeout(() => setPublishMessage(''), 2600)
  }

  function getReviewErrorMessage(error, fallbackMessage) {
    if (error instanceof Error && error.message.includes('Supabase não configurado')) {
      return error.message
    }

    return fallbackMessage
  }

  async function refreshPublicReviews({ silent = false } = {}) {
    try {
      const nextReviews = await listPublicReviews()
      setPublicReviews(nextReviews)
      return nextReviews
    } catch (error) {
      console.error('Erro ao carregar avaliações públicas', error)
      if (!silent) {
        showToast(getReviewErrorMessage(error, 'Não foi possível carregar as avaliações públicas.'))
      }
      return null
    }
  }

  async function refreshAdminReviews({ silent = false } = {}) {
    const current = activeAdministrator.current
    if (!current) return null
    setAdminReviewsLoading(true)

    try {
      const nextReviews = await listAdminReviews()
      if (activeAdministrator.current !== current) return null
      setReviews(nextReviews)
      return nextReviews
    } catch (error) {
      console.error('Erro ao carregar avaliações do painel', error)
      if (!silent) {
        showToast(getReviewErrorMessage(error, 'Não foi possível carregar as avaliações do ADM.'))
      }
      return null
    } finally {
      if (activeAdministrator.current === current) setAdminReviewsLoading(false)
    }
  }

  async function refreshGithubPublicReviews({ silent = false, cacheBuster = Date.now() } = {}) {
    try {
      const nextReviews = await listGithubPublicReviews({ cacheBuster })
      setGithubPublicReviews(nextReviews)
      setOptimisticGithubReviewIds((current) =>
        current.filter((id) => !nextReviews.some((review) => review.id === id)),
      )
      return nextReviews
    } catch (error) {
      console.error('Erro ao carregar avaliações publicadas no GitHub', error)
      if (!silent) {
        showToast(getReviewErrorMessage(error, 'Não foi possível carregar as avaliações publicadas no GitHub.'))
      }
      return null
    }
  }

  async function refreshGithubHiddenState({ silent = false, cacheBuster = Date.now() } = {}) {
    try {
      const nextState = await listGithubHiddenState({ cacheBuster })
      setGithubHiddenGalleryIds(nextState.hiddenGalleryIds)
      setGithubHiddenReviewIds(nextState.hiddenReviewIds)
      return nextState
    } catch (error) {
      console.error('Erro ao carregar ocultações publicadas no GitHub', error)
      if (!silent) {
        showToast(getReviewErrorMessage(error, 'Não foi possível carregar as ocultações publicadas no GitHub.'))
      }
      return null
    }
  }

  async function refreshPublicEditableMedia({ silent = false } = {}) {
    try {
      const overrides = await listPublicEditableMedia()
      setSiteState((current) => mergeEditableMediaIntoState(current, overrides))
      return overrides
    } catch (error) {
      console.error('Erro ao carregar mídias globais editadas', error)
      if (!silent) {
        showToast(getReviewErrorMessage(error, 'Não foi possível carregar as mídias globais.'))
      }
      return null
    }
  }

  async function refreshRecentVisits({ silent = false } = {}) {
    const current = activeAdministrator.current
    if (!current) return null
    setRecentVisitsLoading(true)

    try {
      const nextVisits = await listRecentVisits()
      if (activeAdministrator.current !== current) return null
      setRecentVisits(nextVisits)
      return nextVisits
    } catch (error) {
      console.error('Erro ao carregar visitantes recentes', error)
      if (!silent) {
        showToast(getReviewErrorMessage(error, 'Não foi possível carregar os visitantes recentes.'))
      }
      return null
    } finally {
      if (activeAdministrator.current === current) setRecentVisitsLoading(false)
    }
  }

  async function refreshPublicGalleryEntries({ silent = false } = {}) {
    try {
      const nextEntries = await listPublicGalleryEntries()
      setPublicGalleryEntries(nextEntries)
      return nextEntries
    } catch (error) {
      console.error('Erro ao carregar fotos públicas', error)
      if (!silent) {
        showToast(getReviewErrorMessage(error, 'Não foi possível carregar as fotos publicadas.'))
      }
      return null
    }
  }

  async function refreshAdminGalleryEntries({ silent = false } = {}) {
    const current = activeAdministrator.current
    if (!current) return null
    setGalleryLoading(true)

    try {
      const nextEntries = await listAdminGalleryEntries()
      if (activeAdministrator.current !== current) return null
      setGalleryEntries(nextEntries)
      return nextEntries
    } catch (error) {
      console.error('Erro ao carregar fotos do painel', error)
      if (!silent) {
        showToast(getReviewErrorMessage(error, 'Não foi possível carregar as fotos do ADM.'))
      }
      return null
    } finally {
      if (activeAdministrator.current === current) setGalleryLoading(false)
    }
  }

  async function refreshGithubGalleryEntries({ silent = false, cacheBuster = Date.now() } = {}) {
    try {
      const nextEntries = await listGithubGalleryEntries({ cacheBuster })
      setGithubGalleryEntries(nextEntries)
      setOptimisticGithubGalleryIds((current) =>
        current.filter((id) => !nextEntries.some((entry) => entry.id === id)),
      )
      return nextEntries
    } catch (error) {
      console.error('Erro ao carregar fotos publicadas no GitHub', error)
      if (!silent) {
        showToast(getReviewErrorMessage(error, 'Não foi possível carregar as fotos publicadas no GitHub.'))
      }
      return null
    }
  }

  async function handleCreateReview(review) {
    try {
      await createSupabaseReview(review)

      if (adminOpen) {
        await refreshAdminReviews({ silent: true })
      }
    } catch (error) {
      console.error('Erro ao enviar avaliação', error)
      throw error
    }
  }

  async function hasAdminAccess() {
    const { data, error, status } = await getSupabaseClient().rpc('is_site_admin')
    if (status === 401 || status === 403) return false
    if (error) throw error
    return data === true
  }

  function closeAdminPanel() {
    activeAdministrator.current = null
    setAdminOpen(false)
    setReviews([])
    setGalleryEntries([])
    setRecentVisits([])
    setAdminReviewsLoading(false)
    setGalleryLoading(false)
    setRecentVisitsLoading(false)
  }

  function openAdminPanel(session) {
    adminRestorationBlocked.current = false
    activeAdministrator.current = { userId: session.user.id }
    setAdminOpen(true)
    setPasswordModalOpen(false)
    setPasswordValue('')
    setPasswordError('')
    void Promise.all([refreshAdminReviews(), refreshAdminGalleryEntries(), refreshRecentVisits()])
  }

  async function handleAdminEntry() {
    if (adminAuthPending) return
    setPasswordError('')
    if (adminRestorationBlocked.current) {
      setPasswordModalOpen(true)
      return
    }
    setAdminAuthPending(true)

    try {
      const { data, error } = await getSupabaseClient().auth.getSession()
      if (!error && data.session && await hasAdminAccess()) {
        openAdminPanel(data.session)
        return
      }
    } catch {
      setPasswordError('Não foi possível verificar a sessão administrativa.')
    } finally {
      setAdminAuthPending(false)
    }

    setPasswordModalOpen(true)
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault()
    if (adminAuthPending) return
    setAdminAuthPending(true)
    setPasswordError('')

    try {
      const client = getSupabaseClient()
      const { data, error } = await client.auth.signInWithPassword({ email: loginEmail.trim(), password: passwordValue })
      if (error || !data.session) {
        setPasswordError('Não foi possível entrar com essas credenciais.')
      } else if (await hasAdminAccess()) {
        openAdminPanel(data.session)
      } else {
        await client.auth.signOut({ scope: 'local' })
        setPasswordError('Esta conta não tem acesso administrativo.')
      }
    } catch {
      setPasswordError('Não foi possível validar o acesso administrativo.')
    } finally {
      setPasswordValue('')
      setAdminAuthPending(false)
    }
  }

  async function handleAdminSignOut() {
    setAdminAuthPending(true)
    adminRestorationBlocked.current = true
    closeAdminPanel()
    try {
      const { error } = await getSupabaseClient().auth.signOut({ scope: 'local' })
      if (error) throw error
      setLoginEmail('')
    } catch {
      clearStoredAdminSession()
      showToast('A sessão foi fechada neste navegador, mas o servidor não confirmou a saída.')
    } finally {
      setAdminAuthPending(false)
    }
  }

  async function publishSelectedGalleryEntries(entryIds) {
    try {
      if (isSupabaseConfigured && entryIds.length) {
        setGalleryMutationPending(true)
        await publishSupabaseGalleryEntriesByIds(entryIds)
        await Promise.all([
          refreshAdminGalleryEntries({ silent: true }),
          refreshPublicGalleryEntries({ silent: true }),
        ])
      }
    } catch (error) {
      console.error('Erro ao publicar fotos da galeria', error)
      throw error
    } finally {
      setGalleryMutationPending(false)
    }
  }

  async function handleReviewStatusChange(id, status) {
    setReviewMutationPending(true)

    try {
      await updateSupabaseReviewStatus(id, status)
      await Promise.all([refreshAdminReviews({ silent: true }), refreshPublicReviews({ silent: true })])
    } catch (error) {
      console.error('Erro ao atualizar avaliação', error)
      showToast(getReviewErrorMessage(error, 'Não foi possível atualizar a avaliação.'))
    } finally {
      setReviewMutationPending(false)
    }
  }

  async function handleGithubPublish({
    galleryIdsToPublish = [],
    reviewIdsToPublish = [],
    galleryIdsToDelete = [],
    reviewIdsToDelete = [],
  } = {}) {
    if (githubPublishPending) {
      return
    }

    if (!isGithubPublishConfigured) {
      setGithubPublishStatus('error')
      setGithubPublishMessage('Endpoint do Worker não configurado.')
      return
    }

    if (!activeAdministrator.current) {
      setGithubPublishStatus('error')
      setGithubPublishMessage('Faça login no ADM novamente antes de publicar.')
      return
    }

    const githubPublishedGalleryIds = new Set([
      ...githubGalleryEntries.map((entry) => entry.id),
      ...optimisticGithubGalleryIds,
    ])
    const selectedGalleryEntries = galleryEntries.filter(
      (entry) => galleryIdsToPublish.includes(entry.id) && !githubPublishedGalleryIds.has(entry.id),
    )
    const githubPublishedReviewIds = new Set([
      ...githubPublicReviews.map((review) => review.id),
      ...optimisticGithubReviewIds,
    ])
    const selectedReviewEntries = reviews.filter(
      (review) => reviewIdsToPublish.includes(review.id) && !githubPublishedReviewIds.has(review.id),
    )
    const selectedGalleryIdsToDelete = [...new Set(galleryIdsToDelete)]
    const selectedReviewIdsToDelete = [...new Set(reviewIdsToDelete)]

    if (
      !selectedGalleryEntries.length &&
      !selectedReviewEntries.length &&
      !selectedGalleryIdsToDelete.length &&
      !selectedReviewIdsToDelete.length
    ) {
      setGithubPublishStatus('error')
      setGithubPublishMessage('Nenhum item marcado para o GitHub.')
      return
    }

    setGithubPublishPending(true)
    setGithubPublishStatus('pending')
    setGithubPublishMessage('Atualizando GitHub...')

    try {
      const galleryItems = []
      const reviewItems = selectedReviewEntries.map((review) => ({
        id: review.id,
        stars: review.stars,
        comment: review.comment,
        createdAt: review.createdAt,
      }))

      for (const entry of selectedGalleryEntries) {
        const payload = await getGalleryDraftPublishPayload(entry.id)
        if (!payload?.base64) {
          throw new Error('Esta foto precisa ser reenviada neste navegador para publicar pelo GitHub.')
        }

        galleryItems.push({
          id: entry.id,
          category: entry.category,
          name: entry.name,
          description: entry.description,
          fileName: payload.fileName,
          mimeType: payload.mimeType,
          base64: payload.base64,
        })
      }

      const result = await publishGithubWorkflow({
        galleryItems,
        reviewItems,
        galleryIdsToDelete: selectedGalleryIdsToDelete,
        reviewIdsToDelete: selectedReviewIdsToDelete,
      })
      setOptimisticGithubGalleryIds((current) =>
        current
          .filter((id) => !selectedGalleryIdsToDelete.includes(id))
          .concat(galleryItems.map((item) => item.id))
          .filter((id, index, array) => array.indexOf(id) === index),
      )
      setOptimisticGithubReviewIds((current) =>
        current
          .filter((id) => !selectedReviewIdsToDelete.includes(id))
          .concat(reviewItems.map((item) => item.id))
          .filter((id, index, array) => array.indexOf(id) === index),
      )
      setGithubGalleryEntries((current) =>
        current.filter((entry) => !selectedGalleryIdsToDelete.includes(entry.id)),
      )
      setGithubPublicReviews((current) =>
        current.filter((review) => !selectedReviewIdsToDelete.includes(review.id)),
      )
      setGithubPublishStatus('success')
      setGithubPublishMessage('GitHub atualizado.')
      if (
        selectedGalleryEntries.length ||
        selectedReviewEntries.length ||
        selectedGalleryIdsToDelete.length ||
        selectedReviewIdsToDelete.length
      ) {
        await Promise.all([
          refreshGithubGalleryEntries({ silent: true, cacheBuster: result.commitSha || Date.now() }),
          refreshGithubPublicReviews({ silent: true, cacheBuster: result.commitSha || Date.now() }),
          refreshGithubHiddenState({ silent: true, cacheBuster: result.commitSha || Date.now() }),
        ])
      }
    } catch (error) {
      console.error('Erro ao publicar no GitHub', error)

      const notFoundInGithub =
        error instanceof Error &&
        error.message.includes('Nenhum item publicado do GitHub corresponde à operação solicitada.')

      if (notFoundInGithub) {
        await Promise.all([
          refreshGithubGalleryEntries({ silent: true, cacheBuster: Date.now() }),
          refreshGithubPublicReviews({ silent: true, cacheBuster: Date.now() }),
          refreshGithubHiddenState({ silent: true, cacheBuster: Date.now() }),
        ])
        setGithubPublishStatus('success')
        setGithubPublishMessage('GitHub atualizado.')
        return
      }

      setGithubPublishStatus('error')
      setGithubPublishMessage(
        error instanceof Error && error.message ? error.message : 'Falha ao publicar',
      )
    } finally {
      setGithubPublishPending(false)
    }
  }

  async function savePendingSupabaseChanges({
    galleryIdsToPublish = [],
    reviewIdsToPublish = [],
    galleryIdsToDelete = [],
    reviewIdsToDelete = [],
  } = {}) {
    if (!isSupabaseConfigured) {
      setSupabaseMediaStatus('error')
      setSupabaseMediaMessage('Supabase não configurado.')
      throw new Error('Supabase não configurado.')
    }

    if (!activeAdministrator.current) {
      setSupabaseMediaStatus('error')
      setSupabaseMediaMessage('Faça login no ADM novamente antes de enviar.')
      throw new Error('Faça login no ADM novamente antes de enviar.')
    }

    const pendingAssets = collectPendingEditableMedia(siteState.draftContent)
    const selectedDraftGalleryEntryIds = galleryEntries
      .filter((entry) => entry.status === 'draft' && galleryIdsToPublish.includes(entry.id))
      .map((entry) => entry.id)
    const selectedPendingReviewIds = reviews
      .filter((review) => review.status !== 'approved' && reviewIdsToPublish.includes(review.id))
      .map((review) => review.id)
    const selectedGalleryIdsToDelete = galleryEntries
      .filter((entry) => entry.status === 'published' && galleryIdsToDelete.includes(entry.id))
      .map((entry) => entry.id)
    const selectedReviewIdsToDelete = reviews
      .filter((review) => review.status === 'approved' && reviewIdsToDelete.includes(review.id))
      .map((review) => review.id)

    if (
      !Object.keys(pendingAssets).length &&
      !selectedDraftGalleryEntryIds.length &&
      !selectedPendingReviewIds.length &&
      !selectedGalleryIdsToDelete.length &&
      !selectedReviewIdsToDelete.length
    ) {
      setSupabaseMediaStatus('idle')
      setSupabaseMediaMessage('Nenhum item marcado para o Supabase.')
      return {
        savedEditableMedia: false,
        publishedGalleryDrafts: false,
        publishedReviews: false,
        deletedGalleryItems: false,
        deletedReviews: false,
      }
    }

    let savedEditableMedia = false
    let publishedGalleryDrafts = false
    let publishedReviews = false
    let deletedGalleryItems = false
    let deletedReviews = false

    const uploadedUrls = await uploadEditableMediaAssets({
      assets: pendingAssets,
    }).catch((error) => {
      if (Object.keys(pendingAssets).length) {
        throw error
      }
      return {}
    })

    if (Object.keys(uploadedUrls).length) {
      setSiteState((current) => ({
        ...mergeEditableMediaIntoState(current, uploadedUrls),
        draftContent: applyEditableMediaOverrides(current.draftContent, uploadedUrls),
      }))
      await refreshPublicEditableMedia({ silent: true })
      savedEditableMedia = true
    }

    if (selectedDraftGalleryEntryIds.length) {
      await publishSelectedGalleryEntries(selectedDraftGalleryEntryIds)
      publishedGalleryDrafts = true
    }

    if (selectedPendingReviewIds.length) {
      setReviewMutationPending(true)

      try {
        await Promise.all(
          selectedPendingReviewIds.map((reviewId) =>
            updateSupabaseReviewStatus(reviewId, 'approved'),
          ),
        )
        await Promise.all([refreshAdminReviews({ silent: true }), refreshPublicReviews({ silent: true })])
        publishedReviews = true
      } finally {
        setReviewMutationPending(false)
      }
    }

    if (selectedGalleryIdsToDelete.length) {
      setGalleryMutationPending(true)

      try {
        const galleryEntriesToDelete = galleryEntries.filter((entry) =>
          selectedGalleryIdsToDelete.includes(entry.id),
        )
        await Promise.all(
          galleryEntriesToDelete.map(async (entry) => {
            await deleteSupabaseGalleryEntry(entry)
            await deleteGalleryDraftFile(entry.id).catch(() => {})
          }),
        )
        await Promise.all([
          refreshAdminGalleryEntries({ silent: true }),
          refreshPublicGalleryEntries({ silent: true }),
        ])
        deletedGalleryItems = true
      } finally {
        setGalleryMutationPending(false)
      }
    }

    if (selectedReviewIdsToDelete.length) {
      setReviewMutationPending(true)

      try {
        await Promise.all(
          selectedReviewIdsToDelete.map((reviewId) => deleteSupabaseReview(reviewId)),
        )
        await Promise.all([refreshAdminReviews({ silent: true }), refreshPublicReviews({ silent: true })])
        deletedReviews = true
      } finally {
        setReviewMutationPending(false)
      }
    }

    setSupabaseMediaStatus('success')
    setSupabaseMediaMessage('Supabase atualizado.')

    return {
      savedEditableMedia,
      publishedGalleryDrafts,
      publishedReviews,
      deletedGalleryItems,
      deletedReviews,
    }
  }

  async function handleSupabaseMediaUpload({
    galleryIdsToPublish = [],
    reviewIdsToPublish = [],
    galleryIdsToDelete = [],
    reviewIdsToDelete = [],
  } = {}) {
    if (supabaseMediaPending) {
      return
    }

    setSupabaseMediaPending(true)
    setSupabaseMediaStatus('pending')
    setSupabaseMediaMessage('Salvando...')

    try {
      await savePendingSupabaseChanges({
        galleryIdsToPublish,
        reviewIdsToPublish,
        galleryIdsToDelete,
        reviewIdsToDelete,
      })
    } catch (error) {
      console.error('Erro ao subir mídia para o Supabase', error)
      setSupabaseMediaStatus('error')
      setSupabaseMediaMessage(
        error instanceof Error && error.message ? error.message : 'Falha ao salvar no Supabase',
      )
    } finally {
      setSupabaseMediaPending(false)
    }
  }

  async function handleAddExtraPhotos(category, files) {
    if (!isSupabaseConfigured) {
      return
    }

    setGalleryMutationPending(true)

    try {
      const uploads = await Promise.allSettled(
        files.map(async (file) => {
          const entry = await uploadGalleryEntry({ file, category })
          try {
            await saveGalleryDraftFile(entry.id, file)
          } catch (error) {
            console.error('Erro ao salvar rascunho local da foto', error)
            showToast('Foto enviada ao Supabase, mas não foi guardada neste navegador para publicar pelo GitHub.')
          }
        }),
      )

      await refreshAdminGalleryEntries({ silent: true })
      const failed = uploads.find((result) => result.status === 'rejected')
      if (failed) throw failed.reason
    } catch (error) {
      console.error('Erro ao subir novas fotos', error)
      showToast(getReviewErrorMessage(error, 'Não foi possível subir as novas fotos.'))
    } finally {
      setGalleryMutationPending(false)
    }
  }

  async function handleUpdateExtraPhoto(_category, id, description) {
    if (!isSupabaseConfigured) {
      return
    }

    setGalleryEntries((current) =>
      current.map((entry) => (entry.id === id ? { ...entry, description } : entry)),
    )

    try {
      await updateGalleryEntryDescription(id, description)
      await refreshPublicGalleryEntries({ silent: true })
    } catch (error) {
      console.error('Erro ao atualizar legenda da foto', error)
      showToast(getReviewErrorMessage(error, 'Não foi possível salvar o texto da foto.'))
      await refreshAdminGalleryEntries({ silent: true })
    }
  }

  async function handleDeletePendingExtraPhoto(_category, id) {
    if (!isSupabaseConfigured) {
      return
    }

    const entry = galleryEntries.find((item) => item.id === id)
    if (!entry) {
      return
    }

    setGalleryMutationPending(true)

    try {
      await deleteSupabaseGalleryEntry(entry)
      await deleteGalleryDraftFile(id).catch(() => {})
      await Promise.all([
        refreshAdminGalleryEntries({ silent: true }),
        refreshPublicGalleryEntries({ silent: true }),
      ])
      showToast('Foto excluída.')
    } catch (error) {
      console.error('Erro ao excluir foto pendente', error)
      showToast(getReviewErrorMessage(error, 'Não foi possível excluir a foto.'))
    } finally {
      setGalleryMutationPending(false)
    }
  }

  async function handleDeletePendingReview(id) {
    if (!isSupabaseConfigured) {
      return
    }

    setReviewMutationPending(true)

    try {
      await deleteSupabaseReview(id)
      await Promise.all([refreshAdminReviews({ silent: true }), refreshPublicReviews({ silent: true })])
      showToast('Avaliação excluída.')
    } catch (error) {
      console.error('Erro ao excluir avaliação pendente', error)
      showToast(getReviewErrorMessage(error, 'Não foi possível excluir a avaliação.'))
    } finally {
      setReviewMutationPending(false)
    }
  }

  const content = siteState.publishedContent
  const mediaFallbacks = defaultPublishedContent.media
  const visibleGithubPublicReviews = githubPublicReviews.filter(
    (review) => !githubHiddenReviewIds.includes(review.id),
  )
  const visibleSupabasePublicReviews = publicReviews.filter(
    (review) => !githubHiddenReviewIds.includes(review.id),
  )
  const mergedPublicReviews = mergePublicReviewLists(visibleGithubPublicReviews, visibleSupabasePublicReviews)
  const visibleGithubGalleryEntries = githubGalleryEntries.filter(
    (entry) => !githubHiddenGalleryIds.includes(entry.id),
  )
  const visibleSupabaseGalleryEntries = publicGalleryEntries.filter(
    (entry) => !githubHiddenGalleryIds.includes(entry.id),
  )
  const mergedPublicGalleryEntries = mergePublicGalleryEntries(
    visibleGithubGalleryEntries,
    visibleSupabaseGalleryEntries,
  )
  const publicExtraPhotos = isSupabaseConfigured
    ? groupGalleryEntries(mergedPublicGalleryEntries)
    : githubGalleryEntries.length
      ? groupGalleryEntries(githubGalleryEntries)
      : content.extraPhotos
  const adminExtraPhotos = isSupabaseConfigured
    ? groupGalleryEntries(
        mergeAdminGallerySources(
          galleryEntries,
          githubGalleryEntries,
          optimisticGithubGalleryIds,
          githubHiddenGalleryIds,
        ),
      )
    : siteState.draftContent.extraPhotos
  const adminReviews = mergeAdminReviewSources(
    reviews,
    githubPublicReviews,
    optimisticGithubReviewIds,
    githubHiddenReviewIds,
  )
  const navItems = [
    ['Início', '#inicio'],
    ['Serviços', '#servicos'],
    ['Sobre', '#sobre'],
    ['Galeria', '#galeria'],
    ['Avaliações', '#avaliacoes'],
    ['Contato', '#contato'],
  ]
  const heroActions = [
    {
      label: 'Falar no WhatsApp',
      href: WHATSAPP_CATALOG_LINK,
      variant: 'secondary',
    },
  ]

  return (
    <>
      <div className="site-shell">
        <div className="site-grid" />

        <header className="topbar">
          <div className="container topbar__content">
            <div className="brand-stack">
              <a href="#inicio" className="brand" onClick={() => setMobileMenuOpen(false)}>
                <span className="brand__label">Anderson</span>
                <span className="brand__name">Carpintaria e Reformas</span>
              </a>

              <div className="mobile-menu" ref={mobileMenuRef}>
                <button
                  type="button"
                  className={`mobile-menu__trigger ${mobileMenuOpen ? 'is-open' : ''}`}
                  aria-label="Abrir menu"
                  aria-expanded={mobileMenuOpen}
                  onClick={() => setMobileMenuOpen((current) => !current)}
                >
                  <span />
                  <span />
                  <span />
                </button>

                {mobileMenuOpen ? (
                  <nav className="mobile-menu__panel">
                    {navItems.map(([label, href]) => (
                      <a key={href} href={href} onClick={() => setMobileMenuOpen(false)}>
                        {label}
                      </a>
                    ))}
                  </nav>
                ) : null}
              </div>
            </div>

            <nav className="nav">
              {navItems.map(([label, href]) => (
                <a key={href} href={href}>
                  <span>{label}</span>
                </a>
              ))}
            </nav>
          </div>
        </header>

        <main>
          <section className="hero section" id="inicio">
            <div className="container hero__content">
              <div className="hero__copy">
                <h1>{content.hero.title}</h1>
                <h2>{content.hero.headline}</h2>
                {content.hero.support ? <p>{content.hero.support}</p> : null}

                <div className="hero__actions">
                  {heroActions.map((button) => (
                    <a
                      key={button.label}
                      href={button.href}
                      className={`button ${button.variant === 'secondary' ? 'button--ghost' : 'button--primary'}`}
                      target={button.href.startsWith('https://') ? '_blank' : undefined}
                      rel={button.href.startsWith('https://') ? 'noreferrer' : undefined}
                      onClick={button.onClick}
                    >
                      {button.label}
                    </a>
                  ))}
                </div>

                <dl className="hero__meta">
                  <div>
                    <dt>Atendimento</dt>
                    <dd>{content.hero.region}</dd>
                  </div>
                </dl>
              </div>

              <div className="hero__visual">
                <div className="portrait-ring">
                  <FallbackImage
                    src={content.media.presentationPhoto}
                    fallbackSrc={mediaFallbacks.presentationPhoto}
                    alt="Anderson em apresentação profissional"
                    fetchPriority="high"
                    width={768}
                    height={1024}
                  />
                </div>
                <IntroVideo {...content.introVideo} />
              </div>

              <div className="hero__project">
                <Carousel {...deckCarousel} fit="contain" woodFrame overlayRotation />
              </div>
            </div>
          </section>

          <section className="section" id="servicos">
            <div className="container">
              <SectionHeading
                eyebrow=""
                title="Serviços de carpintaria, estruturas de madeira, telhados e reformas"
                text="Atendimento em São José e Grande Florianópolis para obras em madeira, decks, pergolados, coberturas, alvenaria, revestimentos e outras etapas de reforma."
              />

              <div className="service-grid" ref={serviceGridRef}>
                {serviceItems.map((item) => (
                  <article className="service-card panel" key={item.title}>
                    <span className="service-card__dot" />
                    <h3>{item.title}</h3>
                    <p className="service-card__description">{item.description}</p>
                  </article>
                ))}
              </div>
            </div>
          </section>

          <section className="section about" id="sobre">
            <div className="container about__content">
              <SectionHeading
                eyebrow="Sobre"
                title="Experiência prática de obra, organização e compromisso com o resultado."
                text={content.about.text}
              />
            </div>
          </section>

          <section className="section" id="galeria">
            <div className="container gallery-stack">
              <SectionHeading
                eyebrow="Galeria"
                title="Trabalhos realizados em carpintaria, estruturas de madeira, alvenaria e reformas"
                text="Veja exemplos reais de telhados, decks, madeiramento, revestimentos, lajes, piscinas, caixaria, radier e acabamentos executados em diferentes etapas de obra."
              />

              <SectionDivider
                image={content.media.carpentryTop}
                fallbackImage={mediaFallbacks.carpentryTop}
                position="center 38%"
              />

              <section className="gallery-section">
                <SectionHeading
                  eyebrow={fixedGallerySections.carpintaria.eyebrow}
                  title={fixedGallerySections.carpintaria.title}
                  text={fixedGallerySections.carpintaria.intro}
                />
                <div className="gallery-grid">
                  {fixedGallerySections.carpintaria.carousels.map((carousel, index) => (
                    <Carousel
                      key={carousel.id}
                      title={carousel.title}
                      description={carousel.description}
                      images={carousel.images}
                      fit={carousel.fit}
                      overlayRotation={carousel.overlayRotation}
                      rotationOrder={index + 1}
                    />
                  ))}
                </div>
              </section>

              <SectionDivider
                image={content.media.carpentryBottom}
                fallbackImage={mediaFallbacks.carpentryBottom}
                position="center 52%"
              />

              <ExtraGallery title="Novas fotos de carpintaria" photos={publicExtraPhotos.carpintaria} />

              <SectionDivider
                image={content.media.masonryTop}
                fallbackImage={mediaFallbacks.masonryTop}
                position="center 48%"
              />

              <section className="gallery-section">
                <SectionHeading
                  eyebrow={fixedGallerySections.alvenaria.eyebrow}
                  title={fixedGallerySections.alvenaria.title}
                  text={fixedGallerySections.alvenaria.intro}
                />
                <div className="gallery-grid">
                  {fixedGallerySections.alvenaria.carousels.map((carousel, index) => (
                    <Carousel
                      key={carousel.id}
                      title={carousel.title}
                      description={carousel.description}
                      images={carousel.images}
                      rotationOrder={fixedGallerySections.carpintaria.carousels.length + index + 1}
                    />
                  ))}
                </div>
              </section>

              <SectionDivider
                image={content.media.masonryBottom}
                fallbackImage={mediaFallbacks.masonryBottom}
                position="center 40%"
              />

              <ExtraGallery title="Novas fotos de alvenaria e pedreiro" photos={publicExtraPhotos.alvenaria} />
            </div>
          </section>

          <ReviewSection
            intro={content.reviewsIntro}
            publicReviews={mergedPublicReviews}
            onCreateReview={handleCreateReview}
          />
        </main>

        <footer className="footer section" id="contato">
          <div className="container footer__content">
            <div>
              <p className="section-copy__label">Contato</p>
              <h2>Anderson Carpintaria e Reformas</h2>
            </div>

            <div className="footer__contacts">
              <span data-nosnippet>
                <a
                  href={WHATSAPP_CATALOG_LINK}
                  target="_blank"
                  rel="noreferrer"
                >
                  WhatsApp: {content.hero.whatsapp}
                </a>
              </span>
              <a href={`mailto:${content.hero.email}`}>E-mail: {content.hero.email}</a>
              <span>Atendimento: {content.hero.region}</span>
            </div>

            <p className="footer__closing">{content.footer.closing}</p>
            <p className="footer__count">Visitas: {visitCountReady ? visitCount.toLocaleString('pt-BR') : '...'}</p>
            <PrivacyPreferences onLocationConsent={setLocationConsent} />
          </div>

          <button
            type="button"
            className="admin-key"
            aria-label="Abrir acesso administrativo"
            onClick={handleAdminEntry}
          >
            <span>⌘</span>
          </button>
        </footer>
      </div>

      {passwordModalOpen ? (
        <div className="password-modal">
          <div className="password-modal__backdrop" onClick={() => {
            if (!adminAuthPending) {
              setPasswordModalOpen(false)
              setPasswordValue('')
            }
          }} />
          <form className="password-modal__content panel" onSubmit={handlePasswordSubmit}>
            <p className="section-copy__label">Acesso restrito</p>
            <h3>Entrar no ADM</h3>
            <input
              type="email"
              name="email"
              autoComplete="username"
              aria-label="E-mail"
              value={loginEmail}
              onChange={(event) => setLoginEmail(event.target.value)}
              placeholder="E-mail"
              required
            />
            <input
              type="password"
              name="current-password"
              autoComplete="current-password"
              aria-label="Senha"
              value={passwordValue}
              onChange={(event) => setPasswordValue(event.target.value)}
              placeholder="Digite a senha"
              required
            />
            <button type="submit" className="button button--primary button--full" disabled={adminAuthPending}>
              {adminAuthPending ? 'Entrando...' : 'Entrar'}
            </button>
            {passwordError ? <p className="form-feedback" role="alert">{passwordError}</p> : null}
          </form>
        </div>
      ) : null}

      {adminOpen ? (
        <AdminPanel
          visitCount={visitCount}
          recentVisits={recentVisits}
          recentVisitsLoading={recentVisitsLoading}
          reviews={adminReviews}
          reviewsLoading={adminReviewsLoading}
          reviewActionPending={reviewMutationPending}
          extraPhotos={adminExtraPhotos}
          extraPhotosLoading={galleryLoading}
          extraPhotoActionPending={galleryMutationPending}
          onClose={closeAdminPanel}
          onSignOut={handleAdminSignOut}
          onAddExtraPhotos={handleAddExtraPhotos}
          onUpdateExtraPhoto={handleUpdateExtraPhoto}
          onDeletePendingExtraPhoto={handleDeletePendingExtraPhoto}
          onDeletePendingReview={handleDeletePendingReview}
          supabaseMediaPending={supabaseMediaPending}
          supabaseMediaStatus={supabaseMediaStatus}
          supabaseMediaMessage={supabaseMediaMessage}
          onSupabaseMediaUpload={handleSupabaseMediaUpload}
          githubPublishPending={githubPublishPending}
          githubPublishStatus={githubPublishStatus}
          githubPublishMessage={githubPublishMessage}
          onGithubPublish={handleGithubPublish}
        />
      ) : null}

      {publishMessage ? <div className="publish-toast">{publishMessage}</div> : null}
    </>
  )
}

export default App
