import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

interface IntroState {
  /** True once the opening sequence has handed over to the page. */
  ready: boolean;
  finish: () => void;
}

const KEY = 'ossa:intro';

function alreadySeen(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

const IntroContext = createContext<IntroState>({ ready: true, finish: () => undefined });
export const useIntro = (): IntroState => useContext(IntroContext);

/** Whether the opening sequence should play at all this session. */
export const shouldPlayIntro = (): boolean => !alreadySeen();

export function IntroProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState<boolean>(() => alreadySeen());
  const finish = useCallback(() => {
    setReady(true);
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* storage unavailable — the intro simply replays next visit */
    }
  }, []);
  const value = useMemo(() => ({ ready, finish }), [ready, finish]);
  return <IntroContext.Provider value={value}>{children}</IntroContext.Provider>;
}
