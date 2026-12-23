import type { TierId } from '../content/site'

export type VisitRequest = {
  name: string
  email: string
  phone: string
  /** Local calendar date, YYYY-MM-DD. */
  day: string
  time: string
  interests: string[]
  membership: TierId | ''
  note: string
}

export type VisitResult = { demo: boolean }

/**
 * Where visit requests are sent. Set VITE_VISIT_ENDPOINT (for example your Express
 * route, POST /api/visits) to go live; it receives the VisitRequest as JSON.
 * Without it the form runs as a preview: it waits briefly, sends nothing and
 * says so on the confirmation.
 */
const ENDPOINT: string | undefined = import.meta.env.VITE_VISIT_ENDPOINT

export async function submitVisit(request: VisitRequest): Promise<VisitResult> {
  if (!ENDPOINT) {
    await new Promise((resolve) => setTimeout(resolve, 900))
    return { demo: true }
  }

  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  if (!response.ok) throw new Error(`Visit request failed with ${response.status}`)
  return { demo: false }
}
