import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { TierId } from '../../content/site'

type VisitIntent = { tier: TierId | ''; chooseTier: (tier: TierId) => void }

const VisitIntentContext = createContext<VisitIntent>({ tier: '', chooseTier: () => {} })

/**
 * Carries the membership a visitor picked in "Membership" into the visit form,
 * so "Book a visit" under a tier arrives with that tier already selected.
 */
export function VisitIntentProvider({ children }: { children: ReactNode }) {
  const [tier, chooseTier] = useState<TierId | ''>('')
  const value = useMemo(() => ({ tier, chooseTier }), [tier])
  return <VisitIntentContext.Provider value={value}>{children}</VisitIntentContext.Provider>
}

export const useVisitIntent = () => useContext(VisitIntentContext)
