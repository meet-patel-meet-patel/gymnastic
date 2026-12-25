import { api, errorText, onceEach } from './api'
import { OssaApiError, type VisitInput, type VisitInterest, type VisitTime } from './api/ossa-api'
import { disciplines } from '../content/training'
import type { TierId } from '../content/membership'

export type VisitRequest = {
  name: string
  email: string
  phone: string
  /** Local calendar date, YYYY-MM-DD. */
  day: string
  time: string
  /** Discipline names, as shown on the form. */
  interests: string[]
  membership: TierId | ''
  note: string
  /** Honeypot. Humans never see it; bots fill it. */
  website: string
}

export type VisitResult =
  | { kind: 'sent'; reference: string }
  /** No backend is configured: nothing was sent, and the page says so. */
  | { kind: 'demo' }
  | { kind: 'failed'; message: string; fields: Record<string, string> }

const once = onceEach()

/** Send a visit request to the backend (POST /api/v1/visits). */
export async function submitVisit(request: VisitRequest): Promise<VisitResult> {
  const client = api
  if (!client) {
    await new Promise((resolve) => setTimeout(resolve, 900))
    return { kind: 'demo' }
  }
  const input: VisitInput = {
    ...request,
    time: request.time as VisitTime,
    interests: disciplines.filter((d) => request.interests.includes(d.name)).map((d) => d.id as VisitInterest),
  }
  try {
    const { reference } = await once(input, (idempotencyKey) => client.submitVisit(input, { idempotencyKey }))
    return { kind: 'sent', reference }
  } catch (e) {
    return { kind: 'failed', message: errorText(e), fields: e instanceof OssaApiError ? e.fields : {} }
  }
}
