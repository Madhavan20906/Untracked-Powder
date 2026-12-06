import type { Condition } from './types.ts';
import { hash32 } from './rng.ts';

export const APP_SALT = 'untracked/v1';
const DAY_MS = 86_400_000;

/** UTC calendar day, e.g. "2026-12-01". */
export const dayIdFor = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const dayStartMs = (dayId: string): number => Date.parse(`${dayId}T00:00:00Z`);
export const addDays = (dayId: string, n: number): string => dayIdFor(dayStartMs(dayId) + n * DAY_MS);
export const daysBetween = (a: string, b: string): number => Math.round((dayStartMs(b) - dayStartMs(a)) / DAY_MS);
/** Monday (UTC) of the week containing dayId: weekly standings key. */
export function weekIdFor(dayId: string): string {
  const wd = new Date(dayStartMs(dayId)).getUTCDay();
  return addDays(dayId, -((wd + 6) % 7));
}
export const nextDayAt = (ms: number): number => dayStartMs(dayIdFor(ms)) + DAY_MS;

export function conditionFor(dayId: string): Condition {
  const wd = new Date(dayStartMs(dayId)).getUTCDay(); // 0 Sun
  if (wd === 2 || wd === 4) return 'storm';
  if (wd === 6) return 'big';
  return 'bluebird';
}

export const CONDITION_LABEL: Record<Condition, string> = {
  bluebird: 'Bluebird',
  storm: 'Storm Day',
  big: 'Big Mountain',
};

/** Bluebird days rotate the light: the same sky for everyone that day. Art only, never scoring. */
export type Sky = 'midday' | 'golden' | 'dusk' | 'night';
const SKIES: readonly Sky[] = ['midday', 'golden', 'dusk', 'night'];
export const skyFor = (dayId: string): Sky | null =>
  conditionFor(dayId) === 'bluebird' ? SKIES[hash32(`${APP_SALT}:${dayId}:sky`) % SKIES.length]! : null;
export const SKY_LABEL: Record<Sky, string> = { midday: 'Midday', golden: 'Golden hour', dusk: 'Dusk', night: 'Night' };
/** "Bluebird · Dusk", or just the condition on storm and big-mountain days. */
/** The day's calendar date, e.g. "Sun, Dec 6": the UTC day the mountain belongs to, the same for every player. */
export const dayDate = (dayId: string): string => {
  const t = Date.parse(`${dayId}T00:00:00Z`);
  return Number.isNaN(t) ? '' : new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
};

export const dayLabel = (dayId: string, condition: Condition): string => {
  const sky = condition === 'bluebird' ? skyFor(dayId) : null;
  return sky ? `${CONDITION_LABEL[condition]} · ${SKY_LABEL[sky]}` : CONDITION_LABEL[condition];
};

/** Storm days: tracks decay to 60% at the top of every UTC hour. */
export const STORM_KEEP = 0.6;

export const ADJECTIVES = [
  'Velvet', 'Hollow', 'Biscuit', 'Lantern', 'Quiet', 'Silver', 'Juniper', 'Copper', 'Cinder', 'Feather',
  'Granite', 'Harbor', 'Honey', 'Indigo', 'Kestrel', 'Larch', 'Marble', 'Meadow', 'Moth', 'Nimbus',
  'Oxbow', 'Pebble', 'Pilgrim', 'Quarry', 'Raven', 'Saddle', 'Sable', 'Sparrow', 'Spruce', 'Tamarack',
  'Thimble', 'Tinder', 'Umber', 'Vesper', 'Willow', 'Wren', 'Yarrow', 'Amber', 'Bramble', 'Cobalt',
  'Driftwood', 'Ember', 'Flint', 'Glacier', 'Heron', 'Ironwood', 'Kettle', 'Lupine', 'Morning', 'Northstar',
  'Orchard', 'Paper', 'Quill', 'Rosehip', 'Satin', 'Tallow', 'Upland', 'Vireo', 'Whistle', 'Zephyr',
] as const;

export const LANDFORMS = [
  'Bowl', 'Couloir', 'Ridge', 'Face', 'Glade', 'Chute', 'Basin', 'Shoulder', 'Cirque', 'Headwall',
  'Gully', 'Saddle', 'Spine', 'Knob', 'Hollow', 'Bench', 'Cornice', 'Notch', 'Apron', 'Pass',
  'Traverse', 'Tongue', 'Cleaver', 'Ramp', 'Steeps',
] as const;

export const REPORTS = [
  'Light wind from the north. Visibility good.',
  'Cold smoke on the upper bowls.',
  'Calm overnight. Trees are holding snow.',
  'Settled and soft. Watch the cornices.',
  'Wind-buffed up high, deep in the glades.',
  'Patrol says the stashes are filled in.',
  'Cold and quiet. Every turn will squeak.',
  'Low cloud burning off by mid-morning.',
  'Dry snow, light as sugar.',
  'Fresh on everything. First chair is yours.',
] as const;

export const STORM_REPORTS = [
  'Heavy snow, steady all day. Tracks fill in fast.',
  'Flat light and falling flakes. Ride by feel.',
  'Storm cycle holding. Hourly refills likely.',
] as const;
