import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, where, type DocumentData } from 'firebase/firestore';
import { db } from './firebase';

/** A news post (Dashboard → News). Published posts are public; drafts are for staff only (firestore.rules). */
export interface NewsPost {
  id: string;
  title: string;
  summary: string;
  body: string;
  cover: string;
  coverAlt: string;
  eventId: string;
  status: 'draft' | 'published';
  /** Milliseconds since 1970, or null for a draft never published. */
  publishedAt: number | null;
}

const ms = (v: unknown): number | null => {
  if (!v) return null;
  if (typeof v === 'string') { const t = Date.parse(v); return Number.isNaN(t) ? null : t; }
  const ts = v as { toMillis?: () => number };
  return typeof ts.toMillis === 'function' ? ts.toMillis() : null;
};

export function toNews(id: string, d: DocumentData): NewsPost {
  return {
    id,
    title: String(d.title ?? ''),
    summary: String(d.summary ?? ''),
    body: String(d.body ?? ''),
    cover: String(d.cover ?? ''),
    coverAlt: String(d.coverAlt ?? ''),
    eventId: String(d.eventId ?? ''),
    status: d.status === 'published' ? 'published' : 'draft',
    publishedAt: ms(d.publishedAt),
  };
}

export const newestFirst = (a: NewsPost, b: NewsPost) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0);

/** Published posts baked into the page by the build (a JSON data block), so the list shows straight away. */
function baked(): NewsPost[] {
  try {
    const raw = typeof document === 'undefined'
      ? (globalThis as { __MSB_NEWS__?: unknown }).__MSB_NEWS__
      : JSON.parse(document.getElementById('msb-news')?.textContent || 'null');
    return Array.isArray(raw) ? raw.map((r) => toNews(String(r.id), r)).filter((n) => n.status === 'published').sort(newestFirst) : [];
  } catch { return []; }
}

/** Published posts, newest first. `null` while loading when nothing was baked in. */
export function useNews(): NewsPost[] | null {
  const [posts, setPosts] = useState<NewsPost[] | null>(() => { const b = baked(); return b.length || !db ? b : null; });
  useEffect(() => {
    if (!db) return;
    // One equality filter only, so the live database needs no extra index; sorted below.
    return onSnapshot(
      query(collection(db, 'news'), where('status', '==', 'published')),
      (s) => setPosts(s.docs.map((d) => toNews(d.id, d.data({ serverTimestamps: 'estimate' }))).sort(newestFirst)),
      () => setPosts((p) => p ?? []),
    );
  }, []);
  return posts;
}

/** One post: undefined while loading, null when it does not exist (or is a draft the visitor may not see). */
export function useNewsPost(id: string | undefined): NewsPost | null | undefined {
  const [post, setPost] = useState<NewsPost | null | undefined>(() => baked().find((n) => n.id === id) ?? (db ? undefined : null));
  useEffect(() => {
    if (!db || !id) return;
    return onSnapshot(
      doc(db, 'news', id),
      (d) => setPost(d.exists() ? toNews(d.id, d.data({ serverTimestamps: 'estimate' })) : null),
      () => setPost((p) => p ?? null),
    );
  }, [id]);
  return post;
}

/** A readable address for a new post: "summer-blow-line-up-x7k2". */
export function newsSlug(title: string): string {
  const base = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'post';
  const tail = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
  return `${base}-${tail}`;
}

export const newsDate = (t: number | null) =>
  t ? new Date(t).toLocaleDateString('en-ZA', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'long', year: 'numeric' }) : '';
