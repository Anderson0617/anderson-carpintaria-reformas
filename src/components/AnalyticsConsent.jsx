import { useEffect, useRef, useState } from 'react'
import {
  ANALYTICS_CONSENT_KEY,
  applyAnalyticsConsent,
  isAnalyticsEnabled,
  readAnalyticsConsent,
  saveAnalyticsConsent,
} from '../lib/analytics'

export default function AnalyticsConsent() {
  const [available, setAvailable] = useState(false)
  const [open, setOpen] = useState(false)
  const triggerRef = useRef(null)
  const rejectRef = useRef(null)
  const openedFromFooter = useRef(false)

  useEffect(() => {
    if (!isAnalyticsEnabled) {
      return
    }

    function syncConsent() {
      const consent = readAnalyticsConsent()
      applyAnalyticsConsent(consent)
      setOpen(consent === null)
    }

    function handleStorage(event) {
      if (event.key === ANALYTICS_CONSENT_KEY || event.key === null) {
        syncConsent()
      }
    }

    syncConsent()
    setAvailable(true)
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  useEffect(() => {
    if (open && openedFromFooter.current) {
      rejectRef.current.focus()
    }
  }, [open])

  if (!available) {
    return null
  }

  function close() {
    setOpen(false)
    if (openedFromFooter.current) {
      openedFromFooter.current = false
      triggerRef.current.focus()
    }
  }

  function choose(consent) {
    saveAnalyticsConsent(consent)
    close()
  }

  function toggle() {
    if (open) {
      close()
    } else {
      openedFromFooter.current = true
      setOpen(true)
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="privacy-preferences"
        aria-expanded={open}
        aria-controls="analytics-consent"
        onClick={toggle}
      >
        Preferências de privacidade
      </button>

      <section
        id="analytics-consent"
        className="analytics-consent"
        aria-labelledby="analytics-consent-title"
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            close()
          }
        }}
      >
        <h2 id="analytics-consent-title">Cookies de análise</h2>
        <p>
          Com sua permissão, o Google Analytics mede visitas e cliques no WhatsApp.
          Você pode mudar sua escolha nas preferências de privacidade.
        </p>
        <div className="analytics-consent__actions">
          <button ref={rejectRef} type="button" className="button button--ghost" onClick={() => choose('denied')}>
            Recusar
          </button>
          <button type="button" className="button button--ghost" onClick={() => choose('granted')}>
            Aceitar
          </button>
        </div>
      </section>
    </>
  )
}
