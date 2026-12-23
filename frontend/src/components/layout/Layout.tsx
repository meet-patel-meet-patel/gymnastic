import { useCallback, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Cursor } from './Cursor';
import { Footer } from './Footer';
import { Menu } from './Menu';
import { Nav } from './Nav';
import { Preloader } from './Preloader';
import { SectionIndicator } from './SectionIndicator';

export function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggle = useCallback(() => setMenuOpen((v) => !v), []);
  const close = useCallback(() => setMenuOpen(false), []);

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Preloader />
      <Cursor />
      <Nav menuOpen={menuOpen} onToggleMenu={toggle} />
      <Menu open={menuOpen} onClose={close} />
      <SectionIndicator />
      <main id="main">
        <Outlet />
      </main>
      <Footer />
    </>
  );
}
