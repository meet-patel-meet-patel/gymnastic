import { visitDays, visitWindowDays } from '../../content/site'

export type VisitDay = {
  /** Local calendar date, YYYY-MM-DD (never via toISOString, which is UTC). */
  value: string
  date: Date
  open: boolean
  /** Column in a Monday-first week, 1 … 7. */
  column: number
  /** Show the month beside the day number (first cell, and each 1st). */
  showMonth: boolean
}

const pad = (n: number) => String(n).padStart(2, '0')
export const localISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** The days a visit can be requested for: tomorrow onward, for two weeks. */
export function upcomingDays(today = new Date()): VisitDay[] {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
  return Array.from({ length: visitWindowDays }, (_, i) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    const weekday = date.getDay() // 0 = Sunday
    return {
      value: localISO(date),
      date,
      open: (visitDays as readonly number[]).includes(weekday),
      column: weekday === 0 ? 7 : weekday,
      showMonth: i === 0 || date.getDate() === 1,
    }
  })
}

const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, options)
export const fullDate = fmt({ weekday: 'long', day: 'numeric', month: 'long' })
export const shortMonth = fmt({ month: 'short' })

/** Monday-first weekday initials in the reader's language, for the grid header. */
export function weekdayNames() {
  const monday = new Date(2024, 0, 1) // a Monday
  const long = fmt({ weekday: 'long' })
  const short = fmt({ weekday: 'short' })
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)
    return { short: short.format(d), long: long.format(d) }
  })
}
