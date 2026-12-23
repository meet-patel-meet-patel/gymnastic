import { useLayoutEffect, useState, type RefObject } from 'react'

export type RevealState = 'static' | 'armed' | 'seen'

/**
 * The hand-off from the hero: the block after it rises into view as the hero
 * recedes. Content is visible by default — it is only hidden ("armed") once
 * script has confirmed the block starts below the fold and can be observed, so
 * nothing is ever left hidden without JavaScript, on a deep link, or in print.
 */
export function useReveal(ref: RefObject<HTMLElement | null>, threshold = 0.2): RevealState {
  const [state, setState] = useState<RevealState>('static')

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    if (el.getBoundingClientRect().top < window.innerHeight * 0.85) return

    setState('armed')
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setState('seen')
          io.disconnect()
        }
      },
      { threshold },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [ref, threshold])

  return state
}
