import { useEffect, useId, useRef, useState } from 'react'

const FIRST_SLIDE = { activeIndex: 0, targetIndex: 0, outgoingIndex: null }

function Carousel({ title, description, images, autoRotate = true, fit = 'cover', woodFrame = false, overlayRotation = false, rotationOrder = 0 }) {
  const [slide, setSlide] = useState(FIRST_SLIDE)
  const [rotationEnabled, setRotationEnabled] = useState(autoRotate)
  const [reducedMotion, setReducedMotion] = useState(false)
  const carouselRef = useRef(null)
  const frameRef = useRef(null)
  const incomingImageRef = useRef(null)
  const rotationButtonRef = useRef(null)
  const resumedOnControl = useRef(false)
  const titleId = useId()
  const { activeIndex, targetIndex, outgoingIndex } = slide
  const preparingIndex = outgoingIndex === null && targetIndex !== activeIndex ? targetIndex : null
  const slidesBackward = outgoingIndex !== null && activeIndex < outgoingIndex &&
    !(outgoingIndex === images.length - 1 && activeIndex === 0)
  const rotationInterval = 2700 + Math.floor(rotationOrder / 2) * 55 + (rotationOrder % 2) * 360
  const imageSizes = woodFrame
    ? '(max-width: 720px) calc(100vw - 84px), (max-width: 1212px) 45vw, 556px'
    : '(max-width: 720px) calc(100vw - 110px), (max-width: 1212px) 43vw, 506px'

  useEffect(() => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
    function respectReducedMotion() {
      setReducedMotion(motionPreference.matches)
      if (motionPreference.matches) {
        setRotationEnabled(false)
        setSlide((current) => current.outgoingIndex === null ? current : { ...current, outgoingIndex: null })
      }
    }

    respectReducedMotion()
    motionPreference.addEventListener('change', respectReducedMotion)
    return () => motionPreference.removeEventListener('change', respectReducedMotion)
  }, [])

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
            setSlide((current) => {
              if (current.outgoingIndex !== null || current.targetIndex !== current.activeIndex) {
                return current
              }

              return { ...current, targetIndex: (current.activeIndex + 1) % images.length }
            })
          }
        }, rotationInterval)
      }
    }, { threshold: visibleFraction })
    observer.observe(frameRef.current)

    return () => {
      window.clearInterval(interval)
      observer.disconnect()
    }
  }, [rotationEnabled, images.length, rotationInterval])

  useEffect(() => {
    setSlide(FIRST_SLIDE)
  }, [images])

  useEffect(() => {
    const incomingImage = incomingImageRef.current
    if (!incomingImage) {
      return
    }

    let cancelled = false
    incomingImage.decode().then(showSlide, showSlide)

    function showSlide() {
      if (cancelled) {
        return
      }

      setSlide((current) => {
        if (current.targetIndex !== preparingIndex || current.activeIndex === preparingIndex) {
          return current
        }

        return {
          activeIndex: current.targetIndex,
          targetIndex: current.targetIndex,
          outgoingIndex: reducedMotion ? null : current.activeIndex,
        }
      })
    }

    return () => { cancelled = true }
  }, [images, preparingIndex, reducedMotion])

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
        className={`carousel-frame${fit === 'contain' ? ' carousel-frame--contain' : ''}${slidesBackward ? ' carousel-frame--backward' : ''}`}
        aria-live={rotationEnabled ? 'off' : 'polite'}
      >
        {overlayRotation ? rotationButton : null}
        {images.map((image, index) => {
          const isActive = index === activeIndex
          const isOutgoing = index === outgoingIndex
          const isPreparing = index === preparingIndex
          const classes = ['carousel-slide']
          if (isActive && outgoingIndex !== null) classes.push('carousel-slide--entering')
          if (isOutgoing) classes.push('carousel-slide--leaving')
          if (isPreparing) classes.push('carousel-slide--preparing')

          return (
            <div
              key={image.src}
              className={classes.join(' ')}
              hidden={!isActive && !isOutgoing && !isPreparing}
              aria-hidden={!isActive}
              onAnimationEnd={isOutgoing ? () => setSlide((current) => ({ ...current, outgoingIndex: null })) : undefined}
            >
              <img
                ref={isPreparing ? incomingImageRef : undefined}
                src={image.src}
                srcSet={image.srcSet}
                sizes={image.srcSet ? imageSizes : undefined}
                alt={image.alt}
                width={image.width}
                height={image.height}
                loading={isPreparing ? 'eager' : 'lazy'}
                decoding="async"
                fetchPriority="low"
              />
            </div>
          )
        })}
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
                setSlide((current) => ({ ...current, targetIndex: index }))
              }}
            />
          ))}
        </div>
      </div>
    </article>
  )
}

export default Carousel
