import { useEffect } from 'react'
import './sticky-nav.css'

/**
 * Keeps the hero's navigation reachable on a long page, without changing it.
 *
 * Over the hero the bar behaves exactly as designed (absolutely positioned,
 * scrolling away with the frame). Once the hero has gone, the same <header>
 * becomes a fixed, condensed bar that slides in when the visitor scrolls up and
 * out of the way when they read on. Focus inside it, or an open menu, always
 * shows it. Only data attributes are written; Navigation.tsx is untouched.
 */
export function useStickyNav(selector = '.meet-nav', heroId = 'home') {
  useEffect(() => {
    const nav = document.querySelector<HTMLElement>(selector)
    const hero = document.getElementById(heroId)
    if (!nav || !hero) return

    let stuck = false
    let hidden = false
    let lastY = window.scrollY
    let frame = 0
    let arm = 0

    const flag = (name: string, on: boolean) => (on ? nav.setAttribute(name, 'true') : nav.removeAttribute(name))

    const update = () => {
      frame = 0
      const y = window.scrollY
      const menuOpen = nav.dataset.open === 'true'

      if (!stuck && y > hero.offsetHeight) {
        // the hero (and the bar with it) has scrolled away: re-enter as a fixed bar, hidden
        stuck = true
        hidden = true
        flag('data-stuck', true)
        // let the hidden position paint before transitions are allowed, so it never flashes
        arm = requestAnimationFrame(() => (arm = requestAnimationFrame(() => flag('data-armed', true))))
      } else if (stuck && y <= 2) {
        // back at the very top: hand the bar back to the hero, exactly where it started
        stuck = false
        hidden = false
        cancelAnimationFrame(arm)
        flag('data-armed', false)
        flag('data-stuck', false)
      } else if (stuck) {
        const dy = y - lastY
        if (dy > 6) hidden = true
        else if (dy < -6) hidden = false
      }

      if (menuOpen || nav.contains(document.activeElement)) hidden = false
      flag('data-hidden', stuck && hidden)
      lastY = y
    }

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const reveal = () => {
      if (stuck) {
        hidden = false
        flag('data-hidden', false)
      }
    }

    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    nav.addEventListener('focusin', reveal)
    return () => {
      window.removeEventListener('scroll', onScroll)
      nav.removeEventListener('focusin', reveal)
      cancelAnimationFrame(frame)
      cancelAnimationFrame(arm)
      for (const name of ['data-stuck', 'data-hidden', 'data-armed']) nav.removeAttribute(name)
    }
  }, [selector, heroId])
}
