import { useEffect, useRef } from 'react'
import videoPoster from '../../assets/video/1223-capa.webp'

export default function IntroVideo({ media, quote, description }) {
  const videoRef = useRef(null)

  useEffect(() => {
    const video = videoRef.current
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!window.IntersectionObserver) {
      video.src = media
      return
    }

    const desktopPlayback = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    const manualPlayback = reducedMotion.matches || navigator.connection?.saveData
    const autoplayVisibility = desktopPlayback ? 0.25 : 0.6
    let inView = false
    let download = null
    let bufferedUrl = null
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= autoplayVisibility
      if (entry.isIntersecting && (manualPlayback || reducedMotion.matches)) {
        video.src = media
        stopAutoplay()
      } else if (inView) {
        if (desktopPlayback) {
          bufferDesktopVideo()
        } else {
          bufferNativeVideo()
        }
      }
    }, { threshold: [0, autoplayVisibility] })

    function bufferNativeVideo() {
      video.preload = 'auto'
      if (!video.hasAttribute('src')) {
        video.src = media
      }
      playWhenBuffered()
    }

    async function bufferDesktopVideo() {
      if (bufferedUrl) {
        playWhenBuffered()
        return
      }
      if (download) {
        return
      }

      // A complete local copy keeps desktop loops independent of HTTP ranges and browser cache.
      download = new AbortController()
      const { signal } = download
      try {
        const response = await fetch(media, { signal })
        if (!response.ok) {
          throw new Error('Vídeo indisponível')
        }

        const blob = await response.blob()
        if (!signal.aborted && video.paused && !video.played.length) {
          bufferedUrl = URL.createObjectURL(blob)
          video.src = bufferedUrl
          video.preload = 'auto'
          playWhenBuffered()
        }
      } catch {
        if (!signal.aborted) {
          bufferNativeVideo()
        }
      }
    }

    function playWhenBuffered() {
      if (!inView || reducedMotion.matches || video.readyState < video.HAVE_ENOUGH_DATA) {
        return
      }

      stopAutoplay()
      if (video.paused && !video.played.length) {
        video.play().catch(() => {})
      }
    }

    function observeVideo() {
      observer.observe(video)
    }

    function stopAutoplay() {
      observer.disconnect()
      download?.abort()
      video.removeEventListener('canplaythrough', playWhenBuffered)
      video.removeEventListener('play', stopAutoplay)
      window.removeEventListener('load', observeVideo)
    }

    video.addEventListener('canplaythrough', playWhenBuffered)
    video.addEventListener('play', stopAutoplay)

    if (document.readyState === 'complete') {
      observeVideo()
    } else {
      window.addEventListener('load', observeVideo, { once: true })
    }

    return () => {
      stopAutoplay()
      if (bufferedUrl) {
        URL.revokeObjectURL(bufferedUrl)
      }
    }
  }, [media])

  return (
    <div className="video-card panel">
      <video
        key={media}
        ref={videoRef}
        width={958}
        height={720}
        poster={videoPoster}
        loading="lazy"
        preload="none"
        muted
        loop
        playsInline
        controls
        aria-label="Etapas da montagem de um pergolado"
        aria-describedby="intro-video-description"
      >
        <a href={media}>Abrir vídeo da obra</a>
      </video>
      <noscript><a href={media}>Abrir vídeo da obra</a></noscript>
      <p className="sr-only" id="intro-video-description">
        O vídeo mostra o pátio antes da obra, a montagem das vigas do pergolado e a área finalizada junto à piscina.
      </p>
      <div className="video-card__copy">
        <h3>{quote}</h3>
        <p>{description}</p>
      </div>
    </div>
  )
}
