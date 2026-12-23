import { Suspense, lazy } from 'react';
import { BrowserRouter, HashRouter, MemoryRouter, Route, Routes } from 'react-router-dom';
import { IntroProvider } from '@/lib/intro';
import { SmoothScroll } from '@/lib/scroll';
import { TransitionProvider } from '@/lib/transition';
import { Layout } from '@/components/layout/Layout';
import Home from '@/pages/Home';

const Apply = lazy(() => import('@/pages/Apply'));
const NotFound = lazy(() => import('@/pages/NotFound'));

// `VITE_ROUTER=hash` builds for static hosts that cannot rewrite URLs.
// `VITE_ROUTER=memory` keeps the route in memory, for sandboxed frames that do not pass the URL through.
const Router = import.meta.env.VITE_ROUTER === 'hash' ? HashRouter : import.meta.env.VITE_ROUTER === 'memory' ? MemoryRouter : BrowserRouter;

export default function App() {
  return (
    <Router>
      <IntroProvider>
        <SmoothScroll>
          <TransitionProvider>
            <Suspense fallback={<div className="min-h-svh bg-ink" />}>
              <Routes>
                {/* Home is the MEET page, with its own navigation and footer */}
                <Route index element={<Home />} />
                <Route element={<Layout />}>
                  <Route path="apply" element={<Apply />} />
                  <Route path="*" element={<NotFound />} />
                </Route>
              </Routes>
            </Suspense>
          </TransitionProvider>
        </SmoothScroll>
      </IntroProvider>
    </Router>
  );
}
