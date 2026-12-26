import { useSyncExternalStore } from 'react';
import { OssaApiError, type OssaAdminClient, type Overview } from '../lib/api/ossa-api';
import { both, type Entry, type Kind, type Status, type Tab } from './entries';

type Shelf = { ids: string[]; cursors: Partial<Record<Status, string>>; pages: number; error?: unknown };
type State = {
  /** Every entry seen so far, in its newest version. */
  known: Record<string, Entry>;
  shelves: Record<string, Shelf>;
  counts?: Overview;
  /** The last look at the server failed: what is on the screen may be old. */
  behind: boolean;
  /** Said aloud by screen readers when something new came in. */
  news: string;
};
export type View = { entries?: Entry[]; more: boolean; error?: unknown };

const keyOf = (kind: Kind, tab: Tab) => `${kind.id}/${tab.id}`;
const ended = (e: unknown) => e instanceof OssaApiError && e.code === 'unauthenticated';
/** How many wait for an answer. */
export const waiting = (counts: Overview | undefined, kind: Kind): number =>
  kind.tabs[0].statuses.reduce((n, s) => n + ((counts?.[kind.id] as Partial<Record<Status, { count: number }>> | undefined)?.[s]?.count ?? 0), 0);

/**
 * Everything the panel has fetched, in one place, so that the lists, the open page and the
 * numbers at the top always agree. Kept in memory only.
 */
export class Cabinet {
  state: State = { known: {}, shelves: {}, behind: false, news: '' };
  /** Notes that were typed but not saved, by entry. They survive opening another entry. */
  readonly drafts = new Map<string, string>();
  private readonly listeners = new Set<() => void>();
  private readonly loading = new Map<string, Promise<void>>();
  private beating = false;

  constructor(readonly client: OssaAdminClient, private readonly onEnd: () => void) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  private set(change: Partial<State>) {
    this.state = { ...this.state, ...change };
    for (const l of this.listeners) l();
  }
  private shelve(key: string, shelf: Shelf, entries: Entry[] = []) {
    const known = { ...this.state.known };
    for (const e of entries) known[e.id] = e;
    this.set({ known, shelves: { ...this.state.shelves, [key]: shelf } });
  }

  /** Ask the server. When the session is over, the page is told, whoever asked. */
  async ask<T>(question: (c: OssaAdminClient) => Promise<T>): Promise<T> {
    try {
      return await question(this.client);
    } catch (e) {
      if (ended(e)) this.onEnd();
      throw e;
    }
  }

  private async fetch(kind: Kind, tab: Tab, status: Status, cursor?: string) {
    const items: Entry[] = [];
    // a list that starts with the soonest needs all of them: the server starts with the newest
    for (let page = 0; page < (tab.forward ? 10 : 1); page++) {
      const r = await this.ask((c) => kind.list(c, { status, limit: tab.forward ? 100 : 25, cursor }));
      items.push(...r.items);
      cursor = r.nextCursor;
      if (!cursor) break;
    }
    return { status, items, cursor };
  }
  private async read(kind: Kind, tab: Tab, statuses: Status[], cursors: Shelf['cursors'] = {}) {
    const parts = await Promise.all(statuses.map((s) => this.fetch(kind, tab, s, cursors[s])));
    return { entries: parts.flatMap((p) => p.items), cursors: Object.fromEntries(parts.filter((p) => p.cursor).map((p) => [p.status, p.cursor])) as Shelf['cursors'] };
  }

  /** Fetch a list. Asked twice at the same time, it is fetched once. */
  load(kind: Kind, tab: Tab): Promise<void> {
    const key = keyOf(kind, tab);
    const now = this.loading.get(key) ?? this.reload(kind, tab, key).finally(() => this.loading.delete(key));
    this.loading.set(key, now);
    return now;
  }
  private async reload(kind: Kind, tab: Tab, key: string): Promise<void> {
    try {
      const { entries, cursors } = await this.read(kind, tab, tab.statuses);
      this.shelve(key, { ids: entries.map((e) => e.id), cursors, pages: 1 }, entries);
    } catch (error) {
      if (this.state.shelves[key]?.pages) this.set({ behind: true });
      else this.shelve(key, { ids: [], cursors: {}, pages: 0, error });
    }
  }
  need(kind: Kind, tab: Tab) {
    if (!this.state.shelves[keyOf(kind, tab)]?.pages) void this.load(kind, tab);
  }
  async more(kind: Kind, tab: Tab): Promise<void> {
    const key = keyOf(kind, tab);
    const shelf = this.state.shelves[key];
    const { entries, cursors } = await this.read(kind, tab, Object.keys(shelf.cursors) as Status[], shelf.cursors);
    this.shelve(key, { ids: [...shelf.ids, ...entries.map((e) => e.id)], cursors, pages: shelf.pages + 1 }, entries);
  }

  view(kind: Kind, tab: Tab): View {
    const shelf = this.state.shelves[keyOf(kind, tab)];
    if (!shelf?.pages) return { more: false, error: shelf?.error };
    const entries = [...new Set(shelf.ids)].map((id) => this.state.known[id]).filter((e) => e && tab.statuses.includes(e.status));
    const back = tab.forward ? 1 : -1;
    entries.sort((a, b) => back * (a.day.localeCompare(b.day) || a.hour - b.hour || a.createdAt.localeCompare(b.createdAt)));
    return { entries, more: Object.keys(shelf.cursors).length > 0 };
  }

  /** The newest version of one entry, after a change or a look at the server. */
  put(kind: Kind, entry: Entry) {
    const shelves = { ...this.state.shelves };
    for (const tab of kind.tabs) {
      const s = shelves[keyOf(kind, tab)];
      if (s?.pages && tab.statuses.includes(entry.status)) shelves[keyOf(kind, tab)] = { ...s, ids: [...s.ids, entry.id] };
    }
    this.set({ known: { ...this.state.known, [entry.id]: entry }, shelves });
  }
  drop(id: string) {
    const known = { ...this.state.known };
    delete known[id];
    this.drafts.delete(id);
    this.set({ known });
  }

  /** Has anything changed? The question is cheap and holds no names, so it is asked every minute; lists are only fetched again when the answer is yes. */
  beat = async (): Promise<void> => {
    if (this.beating) return;
    this.beating = true;
    try {
      const before = this.state.counts;
      const counts = await this.ask((c) => c.overview());
      const news = before ? both.flatMap((kind) => {
        const n = waiting(counts, kind) - waiting(before, kind);
        return n > 0 ? [`${n} new ${kind.one}${n > 1 ? 's' : ''}`] : [];
      }).join(', ') : '';
      this.set({ counts, behind: false, ...(news && { news }) });
      if (JSON.stringify(before) !== JSON.stringify(counts)) {
        // a list the reader has paged through stays as it is: it must not jump
        await Promise.all(both.flatMap((kind) => kind.tabs.filter((tab) => this.state.shelves[keyOf(kind, tab)]?.pages === 1).map((tab) => this.load(kind, tab))));
      }
    } catch {
      this.set({ behind: true });
    } finally {
      this.beating = false;
    }
  };
}

export const useCabinet = (cabinet: Cabinet): State => useSyncExternalStore(cabinet.subscribe, () => cabinet.state);
