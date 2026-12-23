import { useEffect, useRef } from 'react'
import videoPoster from '../../assets/video/1223-capa.webp'

export default function IntroVideo({ media, quote, description }) {
  const videoRef = useRef(null)

  useEffect(() => {
    const video = videoRef.current
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!window.IntersectionObserver || reducedMotion.matches || navigator.connection?.saveData) {
      return
    }

    const autoplayVisibility = 0.6
    let inView = false
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= autoplayVisibility
      if (inView && !reducedMotion.matches) {
        video.preload = 'auto'
        playWhenBuffered()
      }
    }, { threshold: autoplayVisibility })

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

    return stopAutoplay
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
        <source src={media} type="video/mp4" />
        <a href={media}>Abrir vídeo da obra</a>
      </video>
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
