import { useEffect, type RefObject } from 'react'

/**
 * Writes the hero's scroll progress (0 → 1 over one viewport of scrolling) to the
 * `--p` custom property. All parallax / scale / fade maths lives in CSS and reads
 * that variable, so there is no animation loop and React never re-renders on scroll.
 *
 * - One passive listener, throttled to a single write per animation frame.
 * - Stops writing once the hero is fully scrolled away.
 * - Does nothing when the user prefers reduced motion (the hero stays static).
 */
export function useHeroScroll(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el) return

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reduce.matches) return

    let frame = 0
    let last = -1

    const write = () => {
      frame = 0
      const range = el.offsetHeight || window.innerHeight
      const p = Math.min(1, Math.max(0, window.scrollY / range))
      if (p === last) return
      last = p
      el.style.setProperty('--p', p.toFixed(4))
    }

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(write)
    }

    write()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [ref])
}
