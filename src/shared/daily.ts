import type { Condition } from './types.ts';

export const APP_SALT = 'first-tracks/v1';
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

export const CONDITION_BLURB: Record<Condition, string> = {
  bluebird: 'Clear skies. Tracks stay put all day.',
  storm: 'Snow keeps falling. Every hour the mountain partly refills.',
  big: 'Twenty rows, two cliff bands, more stashes.',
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
