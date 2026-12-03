import { useEffect, useState } from 'react';
import { whatsappUrl } from './whatsapp.js';

// Tiny fetch cache: every page that asks for the same URL shares one request,
// and revisits render instantly from memory.
const settled = new Map(Object.entries(globalThis.__DATA__ || {})); // embedded by the server on first load
const inflight = new Map();

export function fetchJson(url) {
  if (!inflight.has(url)) {
    inflight.set(url, fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status === 404 ? 'not-found' : 'failed'))))
      .then((data) => (settled.set(url, data), data))
      .catch((e) => { inflight.delete(url); throw e; }));
  }
  return inflight.get(url);
}

// The server fills this in just before drawing a page (src/entry-server.jsx).
export function seedData(data) { settled.clear(); Object.entries(data).forEach(([url, value]) => settled.set(url, value)); }

// Called after admin edits so the public pages refetch fresh content.
export function clearCache() { settled.clear(); inflight.clear(); }

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const whenIdle = (fn) => (globalThis.requestIdleCallback ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 2000));

export function useApi(url) {
  const [state, setState] = useState(() => ({ data: settled.get(url) }));
  useEffect(() => {
    let live = true;
    const known = settled.get(url);
    setState((s) => (s.data === known && !s.error ? s : { data: known }));
    const refresh = () => fetchJson(url).then(
      (data) => live && setState((s) => (same(s.data, data) ? s : { data })), // unchanged data must not redraw the page
      (error) => live && setState((s) => (s.data ? s : { error })), // keep showing what we have
    );
    // Data sent with the page is already on screen, so checking for something newer can wait until the browser is idle.
    if (known) whenIdle(refresh); else refresh();
    return () => { live = false; };
  }, [url]);
  return state;
}

// General "chat with us" links. If no usable WhatsApp number is configured they fall back to the enquiry form.
export const waLink = (number, text) => whatsappUrl(number, text) || '/contact#enquiry';
export const telLink = (phone) => `tel:${phone.replace(/[^\d+]/g, '')}`;

// Resizes Unsplash/Cloudinary images on their CDNs so we never ship a 4000px photo to a phone.
export { heroSrcSet, img, srcSet } from './images.js';

// A bare yyyy-mm-dd (trip and follow-up dates) is a calendar day, so it's read in local time;
// `new Date('2026-11-02')` would be UTC midnight and show the previous day west of UTC.
export const formatDate = (iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  iso ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso).toLocaleDateString('en-IN', opts) : '';

// "14:30" → "2:30 pm"
export const formatTime = (hhmm) => {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm || '');
  if (!m) return '';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'am' : 'pm'}`;
};

const when = (date, time) => [date && formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' }), formatTime(time)].filter(Boolean).join(', ');
const pin = (point) => (point ? `\n📍 https://maps.google.com/?q=${point}` : '');

export function tripMessage(base, t) {
  const lines = [
    t.trip && `Trip: ${t.trip}`,
    t.car && `Car: ${t.car}`,
    t.from && `Pickup: ${t.from}${pin(t.fromPoint)}`,
    (t.start || t.startTime) && `Pickup time: ${when(t.start, t.startTime)}`,
    t.to && `Drop: ${t.to}${pin(t.toPoint)}`,
    (t.end || t.endTime) && `Drop time: ${when(t.end, t.endTime)}`,
  ].filter(Boolean);
  return lines.length ? `${base}\n\n${lines.join('\n')}\n\nPlease share availability and rates.` : base;
}

export const today = () => new Date().toLocaleDateString('en-CA'); // yyyy-mm-dd in local time
