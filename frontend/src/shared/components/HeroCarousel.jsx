import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'

const DELAY_MS = 5000 // time each slide stays before the next one slides in
const SWIPE_PX = 40 // how far a finger must move to count as a swipe

// An automatic carousel for the welcome page hero.
// slides: [{ icon: LucideIcon, title, text }]
// - Moves to the next slide every 5 seconds and starts again after the last one.
// - Stops while the mouse is over it or a button inside has keyboard focus, so nobody loses their place.
// - Has a pause/play button, arrows, dots and swipe on phones.
// - Does not move by itself when the device asks for reduced motion (accessibility setting).
export default function HeroCarousel({ slides, label }) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const touchStartX = useRef(null)

  const count = slides.length
  const goTo = (i) => setIndex((i + count) % count) // wraps around: after the last slide comes the first
  const next = () => goTo(index + 1)
  const prev = () => goTo(index - 1)

  // One timer per slide: changing slide (by hand or automatically) restarts the countdown.
  useEffect(() => {
    if (paused || hovered || focused || count < 2) return
    const timer = setTimeout(() => setIndex((i) => (i + 1) % count), DELAY_MS)
    return () => clearTimeout(timer)
  }, [index, paused, hovered, focused, count])

  function onTouchStart(e) {
    touchStartX.current = e.touches[0].clientX
  }
  function onTouchEnd(e) {
    if (touchStartX.current === null) return
    const moved = e.changedTouches[0].clientX - touchStartX.current
    if (moved <= -SWIPE_PX) next()
    if (moved >= SWIPE_PX) prev()
    touchStartX.current = null
  }

  const roundButton =
    'flex size-9 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'

  return (
    <section
      aria-roledescription="carousel"
      aria-label={label}
      className="w-full"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false)
      }}
    >
      {/* The window: shows one slide; the track behind it slides left and right */}
      <div className="overflow-hidden" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div
          className="flex transition-transform duration-500 ease-out motion-reduce:transition-none"
          style={{ transform: `translateX(-${index * 100}%)` }}
          aria-live={paused ? 'polite' : 'off'}
        >
          {slides.map((slide, i) => {
            const Icon = slide.icon
            const current = i === index
            return (
              <div
                key={slide.title}
                role="group"
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${count}`}
                aria-hidden={!current}
                inert={!current}
                className="flex w-full shrink-0 flex-col items-center px-2 text-center"
              >
                <span className="flex size-14 items-center justify-center rounded-full bg-sonic-bolt text-sonic-ink shadow-card">
                  <Icon className="size-7" aria-hidden="true" />
                </span>
                <h2 className="mt-4 font-display text-h1 font-extrabold tracking-tight text-balance">{slide.title}</h2>
                <p className="mt-2 max-w-sm text-body text-pretty text-sonic-blue-50">{slide.text}</p>
              </div>
            )
          })}
        </div>
      </div>

      {/* Controls: previous, dots (one per slide), next, pause/play */}
      <div className="mt-6 flex items-center justify-center gap-3">
        <button type="button" onClick={prev} className={roundButton} aria-label="Previous slide">
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>

        <div className="flex items-center">
          {slides.map((slide, i) => (
            <button
              key={slide.title}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Go to slide ${i + 1}: ${slide.title}`}
              aria-current={i === index}
              className="group flex h-9 items-center px-1 focus-visible:outline-2 focus-visible:outline-white"
            >
              <span
                className={`block h-2 rounded-full transition-all duration-300 motion-reduce:transition-none ${
                  i === index ? 'w-6 bg-sonic-bolt' : 'w-2 bg-white/40 group-hover:bg-white/70'
                }`}
              />
            </button>
          ))}
        </div>

        <button type="button" onClick={next} className={roundButton} aria-label="Next slide">
          <ChevronRight className="size-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className={roundButton}
          aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
        >
          {paused ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
        </button>
      </div>
    </section>
  )
}
