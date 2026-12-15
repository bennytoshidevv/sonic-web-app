import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

const DELAY_MS = 3500 // time each photo stays before the next one fades in
const SWIPE_PX = 40 // how far a finger must move to count as a swipe

// The landing page's food carousel: big photos of the food Sonic delivers (the food categories' photos, uploaded by
// staff), one after another with a soft fade, each with its name.
//   slides: [{ key, image, title, text }]
// - Moves to the next photo every 3.5 seconds and starts again after the last one.
// - Stops while the mouse is over it or a button inside has keyboard focus, so nobody loses their place.
// - Has arrows, dots and swipe on phones.
// - Does not move by itself when the device asks for reduced motion (accessibility setting).
export default function FoodCarousel({ slides, label }) {
  const [index, setIndex] = useState(0)
  const [reducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [paused, setPaused] = useState(false)
  const touchStartX = useRef(null)

  const count = slides.length
  const current = count ? index % count : 0
  const goTo = (i) => setIndex((i + count) % count) // wraps around: after the last photo comes the first

  // One timer per photo: changing photo (by hand or automatically) restarts the countdown.
  useEffect(() => {
    if (reducedMotion || paused || count < 2) return
    const timer = setTimeout(() => setIndex((i) => (i + 1) % count), DELAY_MS)
    return () => clearTimeout(timer)
  }, [index, reducedMotion, paused, count])

  function onTouchEnd(e) {
    if (touchStartX.current === null) return
    const moved = e.changedTouches[0].clientX - touchStartX.current
    if (moved <= -SWIPE_PX) goTo(current + 1)
    if (moved >= SWIPE_PX) goTo(current - 1)
    touchStartX.current = null
  }

  if (count === 0) return null

  const arrow =
    'absolute top-1/2 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-sonic-ink shadow-card transition hover:bg-white focus-visible:outline-2 focus-visible:outline-sonic-bolt'

  return (
    <section
      aria-roledescription="carousel"
      aria-label={label}
      className="relative aspect-4/3 w-full overflow-hidden rounded-3xl bg-sonic-ink shadow-card md:aspect-square"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(e) => (touchStartX.current = e.touches[0].clientX)}
      onTouchEnd={onTouchEnd}
    >
      {/* Every photo is drawn; only the current one is visible (fade). The first two load right away, the rest lazily. */}
      {slides.map((slide, i) => (
        <figure
          key={slide.key}
          aria-roledescription="slide"
          aria-label={`${i + 1} of ${count}: ${slide.title}`}
          aria-hidden={i !== current}
          className={`absolute inset-0 transition-opacity duration-700 ${i === current ? 'opacity-100' : 'opacity-0'}`}
        >
          <img
            src={slide.image}
            alt={slide.title}
            loading={i < 2 ? 'eager' : 'lazy'}
            className={`size-full object-cover transition-transform duration-[4000ms] ease-out ${i === current && !reducedMotion ? 'scale-105' : 'scale-100'}`}
          />
          {/* Keeps the white text readable whatever the photo's colors, with no box around it:
              - a very light darkening over the whole photo;
              - a soft blur on the lower part of the photo, behind the text. It is three thin layers, each lower one
                a bit stronger, and each fades out over its whole height (a mask, not a colored gradient: the hero
                keeps the page's only one). Together the blur grows slowly toward the bottom, with no visible line;
              - a soft shadow behind the letters.
              The text sits in the lower-left corner, above the dots. */}
          <span aria-hidden="true" className="absolute inset-0 bg-sonic-ink/20" />
          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-3/5 bg-sonic-ink/10 backdrop-blur-[1px] [mask-image:linear-gradient(to_top,black,transparent)]" />
          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-2/5 backdrop-blur-[2px] [mask-image:linear-gradient(to_top,black,transparent)]" />
          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/4 backdrop-blur-[3px] [mask-image:linear-gradient(to_top,black,transparent)]" />
          <figcaption className="absolute inset-x-0 bottom-10 px-6 text-left text-white [text-shadow:0_2px_10px_rgb(11_16_51/0.75),0_1px_2px_rgb(11_16_51/0.6)] md:bottom-12 md:px-8">
            <span className="block font-display text-[30px] leading-9 font-bold md:text-[40px] md:leading-[48px]">{slide.title}</span>
            {slide.text && <span className="mt-1 block text-body font-medium text-white/95 md:text-base">{slide.text}</span>}
          </figcaption>
        </figure>
      ))}

      {count > 1 && (
        <>
          <button type="button" onClick={() => goTo(current - 1)} aria-label="Previous food" className={`${arrow} left-3`}>
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => goTo(current + 1)} aria-label="Next food" className={`${arrow} right-3`}>
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
          <div className="absolute inset-x-0 bottom-4 z-10 flex justify-center gap-1.5 px-4">
            {slides.map((slide, i) => (
              <button
                key={slide.key}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Show ${slide.title}`}
                aria-current={i === current}
                className={`h-2 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-sonic-bolt ${i === current ? 'w-6 bg-sonic-bolt' : 'w-2 bg-white/60 hover:bg-white'}`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
