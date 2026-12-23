import { useEffect, useState, type RefObject } from 'react'

const MAX_WAIT_MS = 2800

/** The faces the first frame uses, read from the design tokens so a font swap needs no code change. */
function fontProbes() {
  const css = getComputedStyle(document.querySelector('.meet') ?? document.documentElement)
  const display = css.getPropertyValue('--font-display').trim() || 'serif'
  const sans = css.getPropertyValue('--font-sans').trim() || 'sans-serif'
  return [`440 1em ${display}`, `italic 400 1em ${display}`, `400 1em ${sans}`]
}

/**
 * Resolves to `true` once the display faces and the hero images are decoded, so the
 * intro never plays against a fallback typeface or half-loaded photography.
 * A hard timeout guarantees the hero is never left hidden on a slow connection.
 */
export function useHeroReady(images: ReadonlyArray<RefObject<HTMLImageElement | null>>) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false

    const fonts = Promise.all(fontProbes().map((f) => document.fonts.load(f))).catch(() => undefined)
    const pictures = Promise.all(
      images.map((ref) => {
        const img = ref.current
        if (!img) return Promise.resolve()
        return img.complete && img.naturalWidth > 0 ? Promise.resolve() : img.decode().catch(() => undefined)
      }),
    )
    const timeout = new Promise<void>((resolve) => window.setTimeout(resolve, MAX_WAIT_MS))

    Promise.race([Promise.all([fonts, pictures]), timeout]).then(() => {
      if (cancelled) return
      // Two frames: lets the "hidden" state paint before the intro starts.
      requestAnimationFrame(() => requestAnimationFrame(() => !cancelled && setReady(true)))
    })

    return () => {
      cancelled = true
    }
    // Runs once on mount: the refs are stable and the intro plays a single time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return ready
}
