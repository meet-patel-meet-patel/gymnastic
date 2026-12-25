import { Suspense, type ReactNode } from 'react';
import { BrowserRouter, HashRouter, MemoryRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Fallback } from './components/Fallback';
import { Pointer, Up } from './components/Extras';
import { Footer } from './components/Footer';
import { Nav } from './components/Nav';
import { Arrive, DoorProvider } from './lib/door';
import { SmoothScroll } from './lib/scroll';
import { StageProvider } from './stage/Stage';
import { notFound, routes } from './routes';

// `VITE_ROUTER=hash` builds for static hosts that cannot rewrite URLs.
// `VITE_ROUTER=memory` keeps the route in memory, for sandboxed frames that do not pass the URL through.
const Router = import.meta.env.VITE_ROUTER === 'hash' ? HashRouter : import.meta.env.VITE_ROUTER === 'memory' ? MemoryRouter : BrowserRouter;

/** The old site was one page with sections. Links to them, such as /#visit, now lead to the page that took over. */
const MOVED: Record<string, string> = { '#visit': '/visit', '#contact': '/contact', '#membership': '/membership', '#training': '/training', '#about': '/club', '#method': '/coaching', '#join': '/membership#join' };
function Moved({ children }: { children: ReactNode }) {
  const { pathname, hash } = useLocation();
  const to = pathname === '/' ? MOVED[hash] : undefined;
  return to ? <Navigate to={to} replace /> : <Fallback at={pathname}>{children}</Fallback>;
}

export default function App() {
  return (
    <Router>
      <SmoothScroll>
        <StageProvider>
        <DoorProvider>
          <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
          <Nav />
          <Moved>
            <Suspense fallback={<main className="loading" />}>
              <main id="main" tabIndex={-1}>
                <Routes>
                  {[...routes, notFound].map(({ path, Page }) => <Route key={path} path={path} element={<Page />} />)}
                </Routes>
              </main>
              <Arrive />
              <Footer />
            </Suspense>
          </Moved>
          <Up />
          <Pointer />
        </DoorProvider>
        </StageProvider>
      </SmoothScroll>
    </Router>
  );
}
