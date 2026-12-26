/**
 * The council layer: the printed rules of the Current Shift playtest kit v0.1,
 * unchanged. Every cost, effect, loss and threshold here comes from the kit.
 * Pure functions only; nothing in this file knows about the city or the screen.
 */

export type Track = 'F' | 'E' | 'H' | 'T' | 'C';
export type Tracks = Record<Track, number>;
export type RoleId = 'gov' | 'food' | 'energy' | 'human' | 'finance' | 'community';
export type Branch = 'A' | 'B';
export type Round = 1 | 2 | 3 | 4;

export type ActionId =
  | 'homes' | 'crops' | 'power' | 'care' | 'guarantee' | 'access'
  | 'transition' | 'monitoring' | 'foodaid' | 'gridfix';

export interface Action {
  id: ActionId;
  name: string;
  /** The only role that may sponsor it; null means any role. */
  sponsor: RoleId | null;
  cost: number;
  effect: Partial<Tracks>;
  /** Who delivers it, who receives it. The kit asks for this sentence. */
  plan: string;
}

export const TRACK_NAMES: Record<Track, string> = {
  F: 'Food', E: 'Energy', H: 'Human security', T: 'Trust', C: 'Transition',
};
export const TRACK_MAX: Tracks = { F: 10, E: 10, H: 10, T: 10, C: 6 };
export const START: Tracks = { F: 6, E: 6, H: 6, T: 6, C: 0 };
export const YEARS: Record<Round, number> = { 1: 2035, 2: 2040, 3: 2050, 4: 2060 };
export const VOTES_NEEDED = 4;
export const MAX_CARRY = 4;

export const ACTIONS: Action[] = [
  { id: 'homes', name: 'Winter-ready homes', sponsor: 'gov', cost: 3, effect: { E: 2, H: 1, C: 1 },
    plan: 'City crews insulate rented blocks. Tenants apply through their building, not their landlord.' },
  { id: 'crops', name: 'Regional food resilience', sponsor: 'food', cost: 3, effect: { F: 3, H: 1 },
    plan: 'Farming cooperatives get storage and mixed seed. Members decide which districts go first.' },
  { id: 'power', name: 'Clean power and storage', sponsor: 'energy', cost: 3, effect: { E: 3, C: 1 },
    plan: 'Grid operators add wind and batteries. Current plant workers are retrained first.' },
  { id: 'care', name: 'Care and safe reception', sponsor: 'human', cost: 2, effect: { H: 3, T: 1 },
    plan: 'Relief agencies open warm halls with medical staff in the coldest districts.' },
  { id: 'guarantee', name: 'Emergency public guarantee', sponsor: 'finance', cost: 2, effect: { F: 1, E: 1, T: 1 },
    plan: 'The public bank backs fuel and grain contracts. Recipients are published.' },
  { id: 'access', name: 'Fair access and local response', sponsor: 'community', cost: 2, effect: { H: 1, T: 3 },
    plan: 'Neighbourhood groups run intake. No papers are needed for a bed, a meal or power.' },
  { id: 'transition', name: 'Transition agreement', sponsor: null, cost: 3, effect: { C: 2, T: -1 },
    plan: 'Governments sign binding emissions cuts. Costs arrive before the benefits do.' },
  { id: 'monitoring', name: 'Ocean monitoring and triggers', sponsor: null, cost: 2, effect: { T: 1 },
    plan: 'Moored sensors and local reporters feed one open record. It previews the next crisis.' },
  { id: 'foodaid', name: 'Emergency food distribution', sponsor: null, cost: 2, effect: { F: 2 },
    plan: 'Ports release reserve grain to the regions with the shortest supply.' },
  { id: 'gridfix', name: 'Emergency grid repair', sponsor: null, cost: 2, effect: { E: 2 },
    plan: 'Repair crews patch lines and substations for this winter only.' },
];
export const action = (id: ActionId): Action => ACTIONS.find((a) => a.id === id)!;

export interface Role {
  id: RoleId;
  name: string;
  short: string;
  body: string;
  duty: string;
  dilemma: string;
  line: string;
  mandate: string;
  specialist: ActionId;
}

export const ROLES: Role[] = [
  { id: 'gov', name: 'Government delegate', short: 'Government', body: 'Northern European public services coalition',
    duty: 'Keep households safe while maintaining public consent for long-term action.',
    dilemma: 'Will you back overseas food support while residents demand help at home?',
    line: 'We need a decision that protects people this winter and leaves us better prepared for the next one.',
    mandate: 'Energy and Human security at 3 or more. Fund Winter-ready homes once.', specialist: 'homes' },
  { id: 'food', name: 'Food systems delegate', short: 'Food', body: 'Farming and food-importing communities, West Africa and South Asia',
    duty: 'Protect livelihoods and food access as rainfall and prices become less reliable.',
    dilemma: 'Will you accept an energy-heavy package if food protection is postponed?',
    line: 'Food security is not just the grain available worldwide. It is whether people can obtain it.',
    mandate: 'Food at 4 or more. Fund Regional food resilience once.', specialist: 'crops' },
  { id: 'energy', name: 'Energy systems delegate', short: 'Energy', body: 'International network of grid and infrastructure operators',
    duty: 'Keep essential power available while replacing vulnerable systems.',
    dilemma: 'Will you spend scarce funding on transition when service failures dominate the news?',
    line: 'A reliable system needs both power supply and lower exposure to the next shock.',
    mandate: 'Energy at 4 or more, Transition at 3 or more. Fund Clean power and storage once.', specialist: 'power' },
  { id: 'human', name: 'Humanitarian coordinator', short: 'Humanitarian', body: 'Cross-border alliance of health, shelter and protection organisations',
    duty: 'Keep essential services accessible to residents and people forced to move.',
    dilemma: 'Will you support prevention spending when shelters and clinics already need resources?',
    line: 'People moving to safety are people we must protect, not a threat score.',
    mandate: 'Human security at 4 or more. Fund Care and safe reception once.', specialist: 'care' },
  { id: 'finance', name: 'Finance and trade delegate', short: 'Finance', body: 'Joint public finance and supply-chain continuity council',
    duty: 'Keep funding and essential trade available without abandoning risky places.',
    dilemma: 'Will you preserve a financial buffer or fund another urgent intervention?',
    line: 'The cheapest package today may be the one that leaves us least able to act tomorrow.',
    mandate: 'Trust at 4 or more. Fund the public guarantee once. Carry 2 or more tokens out of a round.', specialist: 'guarantee' },
  { id: 'community', name: 'Community resilience delegate', short: 'Community', body: 'Coastal, low-income and displaced-community organisations',
    duty: 'Make sure affected people influence decisions and can reach the help promised.',
    dilemma: 'Will you support a technically strong plan if its distribution rules exclude people?',
    line: 'Before we vote, tell us who can actually use this support and who has been left out.',
    mandate: 'Trust at 5 or more, Human security at 3 or more. Fund Fair access once.', specialist: 'access' },
];
export const role = (id: RoleId): Role => ROLES.find((r) => r.id === id)!;

export interface Crisis {
  round: Round;
  title: string;
  headline: string;
  question: string;
  loss: Partial<Tracks>;
}

const R3_ASK = 'What must we do even if the ocean does not recover on our planning horizon?';
const R4_ASK = 'Which commitments can still be delivered, and whose needs are we asking to wait?';

export function crisisFor(round: Round, branch: Branch): Crisis {
  if (round === 1) return { round, title: 'Warning without certainty',
    headline: 'A fictional science panel warns of severe AMOC weakening. A harsh European winter strains power and health services while harvest disruptions and food prices affect several regions. No institution can give a reliable date for a tipping point.',
    question: 'What should we protect before the next shock, and what should we begin now even without certainty?',
    loss: { F: -2, E: -2, H: -1 } };
  if (round === 2) return { round, title: 'Several places need help',
    headline: 'Rainfall disruptions affect farming communities in West Africa and South Asia. A coastal flood interrupts a major North American port. Food imports and humanitarian deliveries are delayed.',
    question: "How will we avoid making one region's emergency someone else's shortage?",
    loss: { F: -3, E: -1, H: -2, T: -1 } };
  if (round === 3) return branch === 'A'
    ? { round, title: 'The circulation assessment',
        headline: 'Atlantic circulation remains severely weakened, but the panel cannot conclude that a self-sustaining collapse has begun. Food and energy systems face recurring shocks. Investors want certainty that science cannot provide.',
        question: R3_ASK, loss: { F: -2, E: -2, H: -1, T: -1 } }
    : { round, title: 'The circulation assessment',
        headline: 'In this fictional scenario, the new assessment concludes that a self-sustaining collapse trajectory has begun. Its full development takes much longer than this round. Rapid local reversal is unavailable.',
        question: R3_ASK, loss: { F: -3, E: -3, H: -2, T: -1 } };
  return branch === 'A'
    ? { round, title: 'Who can still act?',
        headline: 'Ocean conditions remain difficult. Some infrastructure investments are working; others have not reached vulnerable households. The public asks the council to show where its promises became real services.',
        question: R4_ASK, loss: { F: -2, E: -1, H: -2, T: -1 } }
    : { round, title: 'Who can still act?',
        headline: 'Persistent changes in ocean heat transport and rainfall deepen food and infrastructure pressures. International demand for help remains high. Continued emissions cuts matter, but they do not erase the consequences already unfolding.',
        question: R4_ASK, loss: { F: -3, E: -2, H: -3, T: -1 } };
}

const clamp = (t: Tracks): Tracks => {
  const out = { ...t };
  for (const k of Object.keys(out) as Track[]) out[k] = Math.max(0, Math.min(TRACK_MAX[k], out[k]));
  return out;
};
const add = (t: Tracks, d: Partial<Tracks>): Tracks => {
  const out = { ...t };
  for (const k of Object.keys(d) as Track[]) out[k] += d[k]!;
  return out;
};

export const packageCost = (ids: ActionId[]): number => ids.reduce((s, id) => s + action(id).cost, 0);

/** Six roles, one sponsorship each: specialists take their own role, common actions take any free one. */
export function sponsorsFor(ids: ActionId[]): Map<ActionId, RoleId> | null {
  const taken = new Map<ActionId, RoleId>();
  const free = new Set(ROLES.map((r) => r.id));
  for (const id of ids) {
    const s = action(id).sponsor;
    if (s) { taken.set(id, s); free.delete(s); }
  }
  for (const id of ids) {
    if (action(id).sponsor) continue;
    const next = [...free][0];
    if (!next) return null;
    taken.set(id, next); free.delete(next);
  }
  return taken;
}

export function isLegal(ids: ActionId[], funds: number): boolean {
  return new Set(ids).size === ids.length && packageCost(ids) <= funds && sponsorsFor(ids) !== null;
}

export const applyActions = (t: Tracks, ids: ActionId[]): Tracks =>
  clamp(ids.reduce((acc, id) => add(acc, action(id).effect), { ...t }));

export interface Resolution {
  before: Tracks;
  afterActions: Tracks;
  /** Losses actually applied, after any transition reduction. */
  loss: Partial<Tracks>;
  transitionHelped: boolean;
  afterCrisis: Tracks;
  cascades: Track[];
  end: Tracks;
}

export function resolve(before: Tracks, ids: ActionId[], round: Round, branch: Branch): Resolution {
  const afterActions = applyActions(before, ids);
  const loss = { ...crisisFor(round, branch).loss };
  const transitionHelped = round >= 3 && afterActions.C >= 3;
  if (transitionHelped) loss.F = Math.min(0, (loss.F ?? 0) + 1);
  const afterCrisis = clamp(add(afterActions, loss));
  const cascades = (['F', 'E', 'H'] as Track[]).filter((k) => afterCrisis[k] <= 2);
  const end = clamp(add(afterCrisis, { T: -cascades.length }));
  return { before, afterActions, loss, transitionHelped, afterCrisis, cascades, end };
}

export const newFunding = (round: Round, lastTrust: number): number => (round > 1 && lastTrust <= 2 ? 6 : 8);
export const carryOut = (unspent: number): number => Math.min(MAX_CARRY, unspent);

export type Ending = 'resilient' | 'fragile' | 'breakdown';
export function endingFor(t: Tracks): Ending {
  if (t.F === 0 || t.E === 0 || t.H === 0) return 'breakdown';
  return t.F >= 3 && t.E >= 3 && t.H >= 3 && t.T >= 4 ? 'resilient' : 'fragile';
}

export function mandateMet(id: RoleId, t: Tracks, funded: Set<ActionId>, carries: number[]): boolean {
  if (!funded.has(role(id).specialist)) return false;
  switch (id) {
    case 'gov': return t.E >= 3 && t.H >= 3;
    case 'food': return t.F >= 4;
    case 'energy': return t.E >= 4 && t.C >= 3;
    case 'human': return t.H >= 4;
    case 'finance': return t.T >= 4 && carries.slice(0, 3).some((c) => c >= 2);
    case 'community': return t.T >= 5 && t.H >= 3;
  }
}
