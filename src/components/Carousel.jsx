import { useEffect, useId, useRef, useState } from 'react'

function Carousel({ title, description, images, autoRotate = true, fit = 'cover', woodFrame = false, overlayRotation = false }) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [rotationEnabled, setRotationEnabled] = useState(autoRotate)
  const carouselRef = useRef(null)
  const frameRef = useRef(null)
  const rotationButtonRef = useRef(null)
  const resumedOnControl = useRef(false)
  const titleId = useId()
  const imageSizes = woodFrame
    ? '(max-width: 720px) calc(100vw - 84px), (max-width: 1212px) 45vw, 556px'
    : '(max-width: 720px) calc(100vw - 110px), (max-width: 1212px) 43vw, 506px'

  useEffect(() => {
    if (!autoRotate) {
      return
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    function respectReducedMotion() {
      if (reducedMotion.matches) {
        setRotationEnabled(false)
      }
    }

    respectReducedMotion()
    reducedMotion.addEventListener('change', respectReducedMotion)
    return () => reducedMotion.removeEventListener('change', respectReducedMotion)
  }, [autoRotate])

  useEffect(() => {
    if (!rotationEnabled || images.length <= 1 || !window.IntersectionObserver) {
      return
    }

    const carousel = carouselRef.current
    const hover = window.matchMedia('(hover: hover)')
    const visibleFraction = 0.25
    let interval
    const observer = new IntersectionObserver(([entry]) => {
      window.clearInterval(interval)
      if (entry.intersectionRatio >= visibleFraction) {
        interval = window.setInterval(() => {
          const interacting = carousel.matches(':focus-within') || (hover.matches && carousel.matches(':hover'))
          const resumed = resumedOnControl.current && document.activeElement === rotationButtonRef.current
          if (!document.hidden && (!interacting || resumed)) {
            setActiveIndex((current) => (current + 1) % images.length)
          }
        }, 4200)
      }
    }, { threshold: visibleFraction })
    observer.observe(frameRef.current)

    return () => {
      window.clearInterval(interval)
      observer.disconnect()
    }
  }, [rotationEnabled, images.length])

  useEffect(() => {
    setActiveIndex(0)
  }, [images])

  const rotationLabel = rotationEnabled ? 'Pausar rotação' : 'Retomar rotação'
  const rotationButton = autoRotate && images.length > 1 ? (
    <button
      ref={rotationButtonRef}
      type="button"
      className={`carousel-rotation${overlayRotation ? ' carousel-rotation--overlay' : ''}`}
      aria-label={rotationLabel}
      title={overlayRotation ? rotationLabel : undefined}
      onBlur={() => { resumedOnControl.current = false }}
      onClick={() => {
        resumedOnControl.current = !rotationEnabled
        setRotationEnabled(!rotationEnabled)
      }}
    >
      {overlayRotation ? <span aria-hidden="true">{rotationEnabled ? 'Ⅱ' : '▶'}</span> : rotationLabel}
    </button>
  ) : null

  return (
    <article
      ref={carouselRef}
      className={`gallery-carousel${woodFrame ? ' gallery-carousel--wood' : ''}`}
      aria-labelledby={titleId}
    >
      <header className="section-copy section-copy--tight">
        <h3 id={titleId} className="carousel__title">{title}</h3>
        <p className="carousel__description">{description}</p>
      </header>

      <div
        ref={frameRef}
        className={`carousel-frame${fit === 'contain' ? ' carousel-frame--contain' : ''}`}
        aria-live={rotationEnabled ? 'off' : 'polite'}
      >
        {overlayRotation ? rotationButton : null}
        {images.map((image, index) => (
          <div key={image.src} className="carousel-slide" hidden={index !== activeIndex}>
            <img
              src={image.src}
              srcSet={image.srcSet}
              sizes={image.srcSet ? imageSizes : undefined}
              alt={image.alt}
              width={image.width}
              height={image.height}
              loading="lazy"
              decoding="async"
              fetchPriority="low"
            />
          </div>
        ))}
      </div>

      <div className="carousel-controls">
        {overlayRotation ? null : rotationButton}
        <div className="carousel-dots" role="group" aria-label="Selecionar foto">
          {images.map(({ src }, index) => (
            <button
              key={src}
              type="button"
              aria-label={`Exibir foto ${index + 1} de ${images.length}`}
              aria-pressed={index === activeIndex}
              onClick={() => {
                setRotationEnabled(false)
                setActiveIndex(index)
              }}
            />
          ))}
        </div>
      </div>
    </article>
  )
}

export default Carousel
