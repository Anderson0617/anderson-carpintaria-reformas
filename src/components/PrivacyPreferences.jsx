import { useEffect, useRef, useState } from 'react'

const LOCATION_CONSENT_KEY = 'anderson-carpintaria-location-consent'

export default function PrivacyPreferences({ onLocationConsent }) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef(null)
  const rejectRef = useRef(null)
  const openedFromFooter = useRef(false)

  useEffect(() => {
    function syncConsent() {
      let consent = null
      try {
        consent = window.localStorage.getItem(LOCATION_CONSENT_KEY)
      } catch {
        // The visitor can still choose for this page when storage is blocked.
      }
      onLocationConsent(consent === 'granted')
      setOpen(consent !== 'granted' && consent !== 'denied')
    }

    function handleStorage(event) {
      if (event.key === LOCATION_CONSENT_KEY || event.key === null) {
        syncConsent()
      }
    }

    syncConsent()
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [onLocationConsent])

  useEffect(() => {
    if (open && openedFromFooter.current) {
      rejectRef.current.focus()
    }
  }, [open])

  function close() {
    setOpen(false)
    if (openedFromFooter.current) {
      openedFromFooter.current = false
      triggerRef.current.focus()
    }
  }

  function choose(consent) {
    try {
      window.localStorage.setItem(LOCATION_CONSENT_KEY, consent)
    } catch {
      // The choice still applies to the open page.
    }
    onLocationConsent(consent === 'granted')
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
        aria-controls="privacy-notice"
        onClick={toggle}
      >
        Preferências de privacidade
      </button>

      <section
        id="privacy-notice"
        className="privacy-notice"
        aria-labelledby="privacy-notice-title"
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            close()
          }
        }}
      >
        <h2 id="privacy-notice-title">Cookies e privacidade</h2>
        <p>
          Usamos o armazenamento do navegador para manter o contador e lembrar sua escolha.
          Com sua permissão, registramos a cidade e a região aproximadas da visita.
        </p>
        <div className="privacy-notice__actions">
          <button ref={rejectRef} type="button" className="button button--ghost" onClick={() => choose('denied')}>
            Recusar
          </button>
          <button type="button" className="button button--ghost" onClick={() => choose('granted')}>
            Permitir localização aproximada
          </button>
        </div>
      </section>
    </>
  )
}
