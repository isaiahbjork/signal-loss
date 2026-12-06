// Dispatch cutoffs and delivery dates in the shop's time zone (Baymard: show a date, not a speed).
// Cutoff hour, time zone and holidays come from theme settings (config), so weekends and USPS holidays never promise a dispatch.
import { config } from './config.js';

const fmts = {};
export function et(date = new Date(), tz = config().ship?.tz || 'America/New_York') {
  fmts[tz] ||= new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hour12: false, weekday: 'short' });
  const p = Object.fromEntries(fmts[tz].formatToParts(date).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, min: +p.minute, wd: p.weekday };
}
const day = (y, m, d) => new Date(Date.UTC(y, m - 1, d, 12));
const iso = (dt) => dt.toISOString().slice(0, 10);
const isBiz = (dt) => { const w = dt.getUTCDay(); return w !== 0 && w !== 6 && !(config().ship?.holidays || []).includes(iso(dt)); };
const addBiz = (dt, n) => { const x = new Date(dt); while (n > 0) { x.setUTCDate(x.getUTCDate() + 1); if (isBiz(x)) n--; } return x; };
const label = (dt) => dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).replace(/ /g, '\u00a0'); // a date never breaks across lines

export function shipping(now = new Date(), notBefore = 0) {
  const CUTOFF = config().ship?.cutoff ?? 14;
  const base = new Date(Math.max(now.getTime(), notBefore));
  const t = et(base);
  let ship = day(t.y, t.m, t.d);
  const today = isBiz(ship) && t.h < CUTOFF;
  const why = !isBiz(ship) ? ((config().ship?.holidays || []).includes(iso(ship)) ? 'holiday' : 'weekend') : today ? null : 'after';
  if (!today) { ship = addBiz(ship, 1); if (!isBiz(ship)) ship = addBiz(ship, 1); }
  const ground = addBiz(ship, 3);
  const express = addBiz(ship, 2);
  let cutoff = null;
  if (today && base.getTime() === now.getTime()) {
    const mins = (CUTOFF - t.h) * 60 - t.min;
    cutoff = mins > 0 ? `${Math.floor(mins / 60)}h\u00a0${String(mins % 60).padStart(2, '0')}m` : null;
  }
  const hh = CUTOFF > 12 ? `${CUTOFF - 12}:00 PM` : `${CUTOFF}:00 AM`;
  return { shipLabel: label(ship), shipsToday: today && !notBefore, ground: label(ground), express: label(express), cutoff, why, cutoffLabel: hh };
}

// "2d 4h 12m" / "4h 12m" / "12m": minute resolution, so screen readers are never fed a ticking second
export function span(ms) {
  const m = Math.max(0, Math.ceil(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return d ? `${d}d ${h}h ${String(mm).padStart(2, '0')}m` : h ? `${h}h ${String(mm).padStart(2, '0')}m` : `${mm}m`;
}
