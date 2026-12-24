// MEET tokens first, then the shared section styles, so each section's own stylesheet can refine them.
import '@/meet/meet.css';
import '@/meet/components/sections/sections.css';
import { Hero } from '@/meet/components/hero/Hero';
import { Navigation } from '@/meet/components/navigation/Navigation';
import { About } from '@/meet/components/sections/About';
import { Contact } from '@/meet/components/sections/Contact';
import { Footer } from '@/meet/components/sections/Footer';
import { Journey } from '@/meet/components/sections/Journey';
import { Membership } from '@/meet/components/sections/Membership';
import { Training } from '@/meet/components/sections/Training';
import { VisitIntentProvider } from '@/meet/components/sections/visitIntent';
import { useStickyNav } from '@/meet/components/site/useStickyNav';
import { Method } from '@/meet/components/sections/Method';

/** The home page: the MEET page, rendered outside the shared Layout. */
export default function Home() {
  useStickyNav();

  return (
    <div className="meet">
      <VisitIntentProvider>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {/* The header sits over the hero but stays outside <main>, so it remains the banner landmark. */}
        <Navigation />
        <main id="main">
          <Hero />
          <About />
          <Training />
          <Method />
          <Membership />
          <Journey />
          <Contact />
        </main>
        <Footer />
      </VisitIntentProvider>
    </div>
  );
}
