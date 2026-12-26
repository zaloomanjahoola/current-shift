/**
 * The other five delegates. Rule-based, and open about it: each one weighs a
 * package against its own constituency and says which part decided its vote.
 */
import { ACTIONS, ROLES, TRACK_MAX, action, applyActions, isLegal, packageCost, resolve, role } from './rules.ts';
import type { ActionId, Branch, RoleId, Round, Track, Tracks } from './rules.ts';

const WEIGHTS: Record<RoleId, Tracks> = {
  gov: { E: 1.2, H: 1.0, F: 0.3, T: 0.5, C: 0.3 },
  food: { F: 1.6, H: 0.7, E: 0.2, T: 0.4, C: 0.3 },
  energy: { E: 1.5, C: 0.9, F: 0.3, H: 0.3, T: 0.3 },
  human: { H: 1.4, F: 0.7, T: 0.5, E: 0.4, C: 0.2 },
  finance: { F: 0.6, E: 0.6, T: 0.8, H: 0.4, C: 0.3 },
  community: { T: 1.1, H: 1.0, F: 0.5, E: 0.4, C: 0.3 },
};
const BAR = 3.8;
/** Delegates ask for less when the world is already in fair shape. */
const barFor = (t: Tracks): number => BAR * Math.max(0.3, Math.min(1, (9 - (t.F + t.E + t.H + t.T) / 4) / 3));

export interface Stance { role: RoleId; yes: boolean; score: number; reason: string }
export interface Mood {
  tracks: Tracks; funds: number; funded: Set<ActionId>;
  /** Lasting goodwill from kept promises, resentment from broken ones. */
  regard: Partial<Record<RoleId, number>>;
  promisedTo: RoleId | null;
}

/** Gains matter more on a track that is already low, and nothing past its cap. */
function gain(k: Track, from: number, to: number): number {
  let s = 0;
  const step = to > from ? 1 : -1;
  for (let v = from; v !== to; v += step) {
    const level = step > 0 ? v : v - 1;
    s += step * (k === 'C' ? 0.8 : Math.max(0.15, (9 - level) / 4));
  }
  return s;
}

export function stanceOf(id: RoleId, ids: ActionId[], m: Mood): Stance {
  const after = applyActions(m.tracks, ids);
  const w = WEIGHTS[id];
  let score = 0;
  for (const k of Object.keys(TRACK_MAX) as Track[]) score += w[k] * gain(k, m.tracks[k], after[k]);
  const own = role(id).specialist;
  const hasOwn = ids.includes(own);
  if (hasOwn) score += m.funded.has(own) ? 1 : 2.4;
  const left = m.funds - packageCost(ids);
  const coversPeople = ids.includes('access') || ids.includes('care');

  const bar = barFor(m.tracks);
  let block = '';
  if (id === 'food' && after.F <= m.tracks.F && m.tracks.F < 8) { score -= 1.4; block = 'Nothing here reaches the farms or the food importers.'; }
  if (id === 'finance') {
    if (left >= 2) score += 1.6;
    if (left === 0) { score -= 1.2; block = 'This spends every token. We would meet the next shock with nothing in reserve.'; }
  }
  if (id === 'community' && !coversPeople) { score -= 1.4; block = 'Who can use this without papers or a landlord? Harbour Flats is left out.'; }
  if (id === 'energy' && after.E <= m.tracks.E && m.tracks.E < 8) { score -= 1; block = 'The grid gets no help, and everything else here depends on it.'; }
  if (id === 'human' && after.H <= m.tracks.H && m.tracks.H < 8) { score -= 1; block = 'No beds, no clinics, no shelter. I cannot take this back to my teams.'; }
  if (id === 'gov' && after.E <= m.tracks.E && after.H <= m.tracks.H) { score -= 1; block = 'My residents would see nothing from this before the cold arrives.'; }

  score += m.regard[id] ?? 0;
  if (m.promisedTo === id) score += 3;
  const yes = ids.length > 0 && score >= bar;

  let reason: string;
  if (ids.length === 0) reason = role(id).line;
  else if (yes && m.promisedTo === id) reason = `I will hold you to ${action(own).name} next round.`;
  else if (yes && hasOwn) reason = `${action(own).name} is in. We can deliver that.`;
  else if (yes) reason = YES[id];
  else if ((m.regard[id] ?? 0) < 0 && score - (m.regard[id] ?? 0) >= bar) reason = 'You broke your word to us last time. This would need to be stronger.';
  else reason = block || NO[id];
  return { role: id, yes, score, reason };
}

const YES: Record<RoleId, string> = {
  gov: 'I can defend this at home.', food: 'Food access holds. That is enough for our members.',
  energy: 'The grid gets through this. Agreed.', human: 'This keeps doors open. We support it.',
  finance: 'It is affordable and we keep some room to act.', community: 'People can reach this help. We will vote for it.',
};
const NO: Record<RoleId, string> = {
  gov: 'Not enough visible relief for households this winter.', food: 'Food protection is postponed again. We need more than this.',
  energy: 'It patches the network without making it stronger.', human: 'Shelters and clinics need more than this.',
  finance: 'I do not see how this keeps trade and lending alive.', community: 'The promise is good. The access is not there yet.',
};

export const stances = (seat: RoleId, ids: ActionId[], m: Mood): Stance[] =>
  ROLES.map((r) => r.id === seat
    ? { role: r.id, yes: ids.length > 0, score: 99, reason: ids.length ? 'Your proposal.' : r.line }
    : stanceOf(r.id, ids, m));

export function allPackages(funds: number): ActionId[][] {
  const out: ActionId[][] = [];
  const walk = (i: number, cur: ActionId[]): void => {
    if (cur.length && isLegal(cur, funds)) out.push(cur);
    for (let j = i; j < ACTIONS.length; j++) {
      if (packageCost(cur) + ACTIONS[j].cost <= funds) walk(j + 1, [...cur, ACTIONS[j].id]);
    }
  };
  walk(0, []);
  return out;
}

/** A package that would pass and leaves the weakest track strongest, judged only on public information. */
export function draftPackage(seat: RoleId, m: Mood, round: Round, preview: Branch | null): ActionId[] {
  let best: ActionId[] = [], bestScore = -Infinity;
  for (const p of allPackages(m.funds)) {
    if (stances(seat, p, m).filter((s) => s.yes).length < 4) continue;
    const end = preview ? resolve(m.tracks, p, round, preview).end : applyActions(m.tracks, p);
    const low = Math.min(end.F, end.E, end.H, end.T);
    const score = low * 3 + (end.F + end.E + end.H + end.T) * 0.5 + (end.C < 3 ? end.C * 0.7 : 2.1)
      + (p.includes(role(seat).specialist) && !m.funded.has(role(seat).specialist) ? 2 : 0)
      + p.filter((id) => action(id).sponsor && !m.funded.has(id)).length * 0.6;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}
