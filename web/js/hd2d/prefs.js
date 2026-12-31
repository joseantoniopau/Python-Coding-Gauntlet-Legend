/* Which picture the player wants. One switch for the field and the fight, kept
 * on this machine: it describes a graphics card, not a save. */
const KEY = 'gauntlet-graphics', TIME = 'gauntlet-hd-time';
const read = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private window */ } };
const listeners = new Set();

/** 'auto' | 'high' | 'medium' | 'low' | 'classic' */
export const graphics = { get mode() { return read(KEY, 'auto'); }, get hd() { return this.mode !== 'classic'; },
  set(v) { if (v !== 'classic') write(KEY + '-last', v); write(KEY, v); listeners.forEach(f => f(v)); },
  toggle() { this.set(this.hd ? 'classic' : read(KEY + '-last', 'auto')); return this.hd; } };
/** 'clock' | 'cycle' | 'noon' | 'dusk' | 'night' */
export const worldTime = { get mode() { return read(TIME, 'clock'); }, set(v) { write(TIME, v); listeners.forEach(f => f(v)); } };
export function onPrefs(f) { listeners.add(f); return () => listeners.delete(f); }
