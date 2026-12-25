import { Component, type ReactNode } from 'react';
import { club } from '../content/club';

const KEY = 'meet:reloaded';

/**
 * Catches a page that cannot be shown. The usual cause is an update of the site
 * while a tab was open, which a fresh load puts right, so that is tried once.
 */
export class Fallback extends Component<{ at: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    try {
      const last = Number(sessionStorage.getItem(KEY) ?? 0);
      if (Date.now() - last > 60_000) {
        sessionStorage.setItem(KEY, String(Date.now()));
        window.location.reload();
      }
    } catch {
      /* no storage: the message below is enough */
    }
  }
  /** Another page may well work: try again when the address changes. */
  componentDidUpdate(before: { at: string }) {
    if (this.state.failed && before.at !== this.props.at) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main id="main" tabIndex={-1} className="wrap" style={{ paddingBlock: '30vh 20vh', display: 'grid', gap: '1.4rem', justifyItems: 'start' }}>
        <h1 className="display s-1">This page did not load.</h1>
        <p className="lead">Check your connection and load it again. If it keeps happening, write to {club.email}.</p>
        <button type="button" className="tlink" onClick={() => window.location.reload()}>Load the page again</button>
      </main>
    );
  }
}
