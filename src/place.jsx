// Pickup / drop spot search. Uses Photon (OpenStreetMap data): free, no API key, built for type-ahead.
// The customer's pick is kept as text plus "lat,lon", so the team gets an exact Google Maps pin.
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './icons.jsx';

// ponytail: results stay inside India and rank Mumbai first; make this a site setting if the business opens in another city.
const NEAR = { lat: 19.076, lon: 72.8777 };
const API = 'https://photon.komoot.io';

const fix = (n) => Number(n).toFixed(5);
export const mapLink = (point) => (point ? `https://maps.google.com/?q=${point}` : '');

// "Terminal 2, Sahar Road, Andheri East, Mumbai"
export function placeLabel(p) {
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const parts = [p.name, street, p.district || p.locality, p.city || p.county, p.city ? '' : p.state];
  return [...new Set(parts.filter(Boolean))].join(', ');
}

const toPlace = (f) => ({ text: placeLabel(f.properties), point: `${fix(f.geometry.coordinates[1])},${fix(f.geometry.coordinates[0])}` });

export async function searchPlaces(q, signal) {
  const url = `${API}/api/?q=${encodeURIComponent(q)}&lat=${NEAR.lat}&lon=${NEAR.lon}&bbox=68.1,6.5,97.4,35.7&limit=6&lang=en`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error('search failed');
  const seen = new Set();
  return (await res.json()).features.map(toPlace).filter((p) => p.text && !seen.has(p.text) && seen.add(p.text));
}

async function placeAt(lat, lon) {
  const res = await fetch(`${API}/reverse?lat=${lat}&lon=${lon}&lang=en`);
  const f = res.ok && (await res.json()).features?.[0];
  return { text: (f && placeLabel(f.properties)) || 'My current location', point: `${fix(lat)},${fix(lon)}` };
}

/**
 * A text field with live place suggestions. Free typing still works (e.g. "my building gate"),
 * it just has no map pin until a suggestion is picked.
 * value: { text, point }   onChange: (value) => void
 */
export function PlaceInput({ label, name, value, onChange, placeholder, required, locate = false, error }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [active, setActive] = useState(-1);
  const [state, setState] = useState(''); // '' | searching | none | failed | locating
  const timer = useRef();
  const ctrl = useRef();

  useEffect(() => () => { clearTimeout(timer.current); ctrl.current?.abort(); }, []);

  function type(e) {
    const text = e.target.value;
    onChange({ text, point: '' });
    clearTimeout(timer.current);
    ctrl.current?.abort();
    if (text.trim().length < 3) { setItems([]); setOpen(false); setState(''); return; }
    setState('searching'); setOpen(true);
    timer.current = setTimeout(async () => {
      ctrl.current = new AbortController();
      try {
        const found = await searchPlaces(text.trim(), ctrl.current.signal);
        setItems(found); setActive(-1); setState(found.length ? '' : 'none');
      } catch (err) { if (err.name !== 'AbortError') { setItems([]); setState('failed'); } }
    }, 280);
  }

  function pick(p) { onChange(p); setOpen(false); setItems([]); setState(''); }

  function key(e) {
    if (!open || !items.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % items.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i <= 0 ? items.length - 1 : i - 1)); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(items[active]); }
    else if (e.key === 'Escape') setOpen(false);
  }

  function useMine() {
    if (!navigator.geolocation) return setState('failed');
    setState('locating');
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => { try { pick(await placeAt(coords.latitude, coords.longitude)); } catch { pick({ text: 'My current location', point: `${fix(coords.latitude)},${fix(coords.longitude)}` }); } },
      () => setState('denied'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  const status = { searching: 'Searching…', none: 'No matches. Keep typing, or leave it as written.', failed: 'Search isn’t working right now. Type the address and we’ll confirm it.', locating: 'Finding you…', denied: 'Location is blocked. Type the address instead.' }[state];

  return (
    <div className={`field place${error ? ' has-error' : ''}`}>
      <label htmlFor={id}><span>{label}{required && <em aria-hidden="true"> *</em>}</span></label>
      <div className="place-box">
        <Icon name="pin" size={18} />
        <input
          id={id} name={name} value={value.text} onChange={type} onKeyDown={key} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onFocus={() => items.length && setOpen(true)} placeholder={placeholder} required={required} maxLength={200} autoComplete="off"
          role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined} aria-invalid={!!error}
        />
        {value.point && <a className="place-pin" href={mapLink(value.point)} target="_blank" rel="noreferrer" title="Check the spot on Google Maps"><Icon name="check" size={14} />Pinned</a>}
        {locate && !value.point && (
          <button type="button" className="place-locate" onClick={useMine} aria-label="Use my current location" title="Use my current location"><Icon name="locate" size={18} /></button>
        )}
      </div>
      {open && (items.length > 0 || status) && (
        <ul className="place-list" id={`${id}-list`} role="listbox" aria-label={`${label} suggestions`}>
          {items.map((p, i) => (
            <li key={p.text} id={`${id}-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); pick(p); }}>
              <Icon name="pin" size={16} /><span>{p.text}</span>
            </li>
          ))}
          {!items.length && status && <li className="place-status" role="presentation">{status}</li>}
        </ul>
      )}
      {!open && (state === 'denied' || state === 'failed' || state === 'locating') && <small className="place-note" role="status">{status}</small>}
      {error && <small className="field-error">{error}</small>}
    </div>
  );
}
