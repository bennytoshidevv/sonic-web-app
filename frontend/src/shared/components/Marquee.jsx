// A strip that slides to the left forever (the landing page's food photos and restaurant logos).
// The items are drawn twice side by side; the animation moves the strip by half its width and starts over, so the
// second copy takes the place of the first without a jump. The copy is hidden from screen readers (no double reading).
// It stops while the mouse is over it, and does not move at all when the device asks for reduced motion
// (then the strip can be scrolled by hand instead).
//   reverse: slide to the right (for a second strip, so the two move in opposite directions)
export default function Marquee({ children, label, reverse = false }) {
  const strip = `flex shrink-0 gap-4 pr-4`
  return (
    <div aria-label={label} role="region" className="group overflow-hidden motion-reduce:overflow-x-auto">
      <div
        className={`flex w-max animate-marquee group-hover:[animation-play-state:paused] motion-reduce:animate-none ${reverse ? '[animation-direction:reverse]' : ''}`}
      >
        <div className={strip}>{children}</div>
        <div className={`${strip} motion-reduce:hidden`} aria-hidden="true" inert>
          {children}
        </div>
      </div>
    </div>
  )
}
