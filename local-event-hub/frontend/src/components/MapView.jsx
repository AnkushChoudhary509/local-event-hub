import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n/I18nContext';
import { directionsUrl, rupees } from '../utils/format';

const pinIcon = (free) => L.divIcon({ className: '', html: `<div class="pin ${free ? 'free' : ''}"></div>`, iconSize: [28, 28], iconAnchor: [14, 28], popupAnchor: [0, -26] });
const meIcon = L.divIcon({ className: '', html: '<div class="pin me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

// Popup content is built with DOM nodes (textContent), never innerHTML, so event text can't inject markup.
function popupNode(ev, t, navigate, lang) {
  const root = document.createElement('div');
  const b = document.createElement('b');
  b.textContent = (lang !== 'en' && ev.translations?.[lang]?.title) || ev.title;
  const line = (txt) => { const p = document.createElement('div'); p.textContent = txt; return p; };
  root.append(
    b,
    line(new Date(ev.date).toLocaleString(lang === 'hi' ? 'hi-IN' : lang === 'pa' ? 'pa-IN' : 'en-IN', { dateStyle: 'medium', timeStyle: 'short' })),
    line([ev.location, ev.city].filter(Boolean).join(', ')),
    line(ev.price > 0 ? rupees(ev.price) : t('free'))
  );
  const links = document.createElement('div');
  links.className = 'pop-links';
  const a1 = document.createElement('a');
  a1.href = `/events/${ev.id}`;
  a1.textContent = t('viewDetails');
  a1.addEventListener('click', (e) => { e.preventDefault(); navigate(`/events/${ev.id}`); });
  const a2 = document.createElement('a');
  a2.href = directionsUrl(ev);
  a2.target = '_blank';
  a2.rel = 'noopener noreferrer';
  a2.textContent = t('getDirections');
  links.append(a1, a2);
  root.append(links);
  return root;
}

/**
 * Interactive Leaflet + OpenStreetMap map.
 * events: items with lat/lng. center: [lat,lng]. me: [lat,lng] of the user (optional).
 * onPick(lat,lng): when given, clicking the map picks a location (used by the event form).
 */
export default function MapView({ events = [], center, me, onPick, picked, className = '' }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const navigate = useNavigate();
  const { t, lang } = useI18n();
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    map.current = L.map(el.current, { scrollWheelZoom: false }).setView(center || [22.5, 79], center ? 11 : 5);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    map.current.on('click', (e) => pickRef.current && pickRef.current(e.latlng.lat, e.latlng.lng));
    map.current.on('focus', () => map.current.scrollWheelZoom.enable());
    map.current.on('blur', () => map.current.scrollWheelZoom.disable());
    return () => { map.current.remove(); map.current = null; };
  }, []); // eslint-disable-line

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layer.current.clearLayers();
    const pts = [];
    for (const ev of events) {
      if (ev.lat == null || ev.lng == null) continue;
      L.marker([ev.lat, ev.lng], { icon: pinIcon(!(ev.price > 0)), title: ev.title })
        .bindPopup(() => popupNode(ev, t, navigate, lang))
        .addTo(layer.current);
      pts.push([ev.lat, ev.lng]);
    }
    if (me) { L.marker(me, { icon: meIcon, title: t('youAreHere') }).addTo(layer.current); pts.push(me); }
    if (picked) { L.marker(picked, { icon: pinIcon(false) }).addTo(layer.current); }
    if (pts.length > 1) m.fitBounds(pts, { padding: [40, 40], maxZoom: 14, animate: false });
    else if (pts.length === 1) m.setView(pts[0], 14, { animate: false });
    else if (picked) m.setView(picked, 14, { animate: false });
    else if (center) m.setView(center, 11, { animate: false });
  }, [events, me, picked, center, t, lang, navigate]);

  useEffect(() => {
    const timer = setTimeout(() => { if (map.current) map.current.invalidateSize({ animate: false }); }, 80);
    return () => clearTimeout(timer);
  }, []);

  return <div ref={el} className={`map-box ${className}`} role="region" aria-label={t('mapView')} />;
}
