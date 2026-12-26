import { FRESH, DISTRICT_IDS, DISTRICTS, deliveryOf, runWinter } from './city.ts';
import type { DistrictId, Legacy, Winter } from './city.ts';
import { draftPackage, stances } from './council.ts';
import type { Mood, Stance } from './council.ts';
import { ACTIONS, ROLES, START, VOTES_NEEDED, action, carryOut, endingFor, isLegal, mandateMet, newFunding, packageCost, resolve, role, sponsorsFor } from './rules.ts';
import type { ActionId, Branch, Ending, Resolution, RoleId, Round, Tracks } from './rules.ts';

export type Phase = 'title' | 'brief' | 'council' | 'winter' | 'reckoning' | 'ending';

export interface LedgerRow {
  round: Round; year: number; package: ActionId[]; passed: boolean;
  items: { id: ActionId; sponsor: RoleId; promised: string; delivered: string }[];
  votes: Stance[]; spent: number; carry: number;
  resolution: Resolution; winter: Winter; without: Winter;
  promise: { to: RoleId; kept: boolean | null } | null;
}
export interface History { tracks: Tracks; deaths: number; ending: Ending; winters: Winter[] }

/** Re-runs a whole history from its decisions alone. The base for every "what if" in the game. */
export function replay(decisions: ActionId[][], branch: Branch): History {
  let tracks = START, legacy: Legacy = FRESH, warned = false;
  const winters: Winter[] = [];
  decisions.forEach((ids, i) => {
    const round = (i + 1) as Round;
    const w = runWinter(round, branch, ids, tracks.E, tracks.T, legacy, warned);
    winters.push(w); legacy = w.legacy; warned = ids.includes('monitoring');
    tracks = resolve(tracks, ids, round, branch).end;
  });
  return { tracks, deaths: legacy.deaths, ending: endingFor(tracks), winters };
}

export interface Hindsight {
  otherBranch: History; idle: History;
  /** The round whose package, taken away, changes the ending most. */
  pivotal: { round: Round; without: History } | null;
  overlooked: string[];
  leftOut: DistrictId;
}

export class Game {
  phase: Phase = 'title';
  round: Round = 1;
  seat: RoleId = 'gov';
  branch: Branch = 'A';
  tracks: Tracks = START;
  funds = 8;
  carry = 0;
  draft: ActionId[] = [];
  funded = new Set<ActionId>();
  regard: Partial<Record<RoleId, number>> = {};
  /** Promise made in this round, due next round. */
  promise: RoleId | null = null;
  /** Promise made last round, due now. */
  due: RoleId | null = null;
  preview = false;
  failedOnce = false;
  lastVote: { votes: Stance[]; passed: boolean } | null = null;
  legacy: Legacy = FRESH;
  ledger: LedgerRow[] = [];

  start(seat: RoleId, branch: Branch): void {
    Object.assign(this, new Game(), { seat, branch, phase: 'brief' });
  }
  get mood(): Mood {
    return { tracks: this.tracks, funds: this.funds, funded: this.funded, regard: this.regard, promisedTo: this.promise };
  }
  stances(): Stance[] { return stances(this.seat, this.draft, this.mood); }
  cost(): number { return packageCost(this.draft); }

  canAdd(id: ActionId): boolean { return !this.draft.includes(id) && isLegal([...this.draft, id], this.funds); }
  toggle(id: ActionId): boolean {
    if (this.draft.includes(id)) this.draft = this.draft.filter((x) => x !== id);
    else if (this.canAdd(id)) this.draft = ACTIONS.map((a) => a.id).filter((x) => x === id || this.draft.includes(x));
    else return false;
    return true;
  }
  suggest(): void { this.promise = null; this.draft = draftPackage(this.seat, this.mood, this.round, this.preview ? this.branch : null); }
  promiseTo(id: RoleId | null): void { this.promise = this.round < 4 && id !== this.seat ? id : null; }

  /** One package, one vote, one revision. A second failure means the crisis meets no new measures. */
  vote(): 'passed' | 'revise' | 'failed' {
    const votes = this.stances();
    const passed = this.draft.length > 0 && votes.filter((v) => v.yes).length >= VOTES_NEEDED;
    this.lastVote = { votes, passed };
    if (!passed && !this.failedOnce) { this.failedOnce = true; return 'revise'; }
    this.commit(passed ? this.draft : [], votes, passed);
    return passed ? 'passed' : 'failed';
  }

  private commit(ids: ActionId[], votes: Stance[], passed: boolean): void {
    const { round, branch, tracks } = this;
    const warned = this.preview;
    const winter = runWinter(round, branch, ids, tracks.E, tracks.T, this.legacy, warned);
    const without = runWinter(round, branch, [], tracks.E, tracks.T, this.legacy, warned);
    const sponsors = sponsorsFor(ids)!;
    if (this.due) {
      const kept = ids.includes(role(this.due).specialist);
      this.regard[this.due] = (this.regard[this.due] ?? 0) + (kept ? 0.8 : -2);
      const row = this.ledger[this.ledger.length - 1];
      if (row?.promise) row.promise.kept = kept;
    }
    const spent = packageCost(ids);
    this.carry = carryOut(this.funds - spent);
    ids.forEach((id) => this.funded.add(id));
    this.ledger.push({
      round, year: winter.year, package: ids, passed, votes, spent, carry: this.carry,
      items: ids.map((id) => ({ id, sponsor: sponsors.get(id)!, ...deliveryOf(id, winter) })),
      resolution: resolve(tracks, ids, round, branch), winter, without,
      promise: this.promise && passed ? { to: this.promise, kept: null } : null,
    });
    this.phase = 'winter';
  }

  get current(): LedgerRow { return this.ledger[this.ledger.length - 1]; }

  next(): void {
    const row = this.current;
    this.tracks = row.resolution.end;
    this.legacy = row.winter.legacy;
    if (this.round === 4) { this.phase = 'ending'; return; }
    this.round = (this.round + 1) as Round;
    this.funds = newFunding(this.round, this.tracks.T) + this.carry;
    this.preview = row.package.includes('monitoring');
    this.due = row.promise?.to ?? null;
    this.promise = null; this.draft = []; this.failedOnce = false; this.lastVote = null;
    this.phase = 'brief';
  }

  get ending(): Ending { return endingFor(this.tracks); }
  mandates(): { id: RoleId; met: boolean }[] {
    return ROLES.map((r) => ({ id: r.id, met: mandateMet(r.id, this.tracks, this.funded, this.ledger.map((l) => l.carry)) }));
  }

  hindsight(): Hindsight {
    const decisions = this.ledger.map((l) => l.package);
    const other: Branch = this.branch === 'A' ? 'B' : 'A';
    const total = (t: Tracks): number => t.F + t.E + t.H + t.T;
    let pivotal: Hindsight['pivotal'] = null, low = Infinity;
    decisions.forEach((ids, i) => {
      if (!ids.length) return;
      const without = replay(decisions.map((d, j) => (j === i ? [] : d)), this.branch);
      const s = total(without.tracks) - without.deaths / 40;
      if (s < low) { low = s; pivotal = { round: (i + 1) as Round, without }; }
    });
    const burden = (d: DistrictId): number => this.ledger.reduce((s, l) => s + l.winter.exposed[d].reduce((a, v) => a + v, 0), 0) / DISTRICTS[d].people;
    const leftOut = [...DISTRICT_IDS].sort((a, b) => burden(b) - burden(a))[0];
    const overlooked: string[] = [];
    const first = this.ledger.find((l) => l.package.includes('access'));
    if (!first) overlooked.push('Harbour Flats was never brought into the plan. It was cut first in every shortage, and asked for papers at every door.');
    else if (first.round > 1) overlooked.push(`Harbour Flats waited until ${first.year} for help without paperwork.`);
    if (!this.funded.has('monitoring')) overlooked.push('Nobody funded ocean monitoring. Every crisis arrived without an exact warning.');
    if (this.tracks.C < 3) overlooked.push(`Transition stopped at ${this.tracks.C}. Below 3, it never eased a later food loss.`);
    if (!this.funded.has('homes')) overlooked.push('Kiln Row still loses heat through the same walls it had in 2035.');
    if (!this.funded.has('crops')) overlooked.push('Food was handled as an emergency each time. No cooperative received storage or seed.');
    for (const l of this.ledger) if (l.promise?.kept === false) overlooked.push(`You promised ${role(l.promise.to).short} its measure in ${l.year}, and did not deliver it.`);
    return { otherBranch: replay(decisions, other), idle: replay([[], [], [], []], this.branch), pivotal, overlooked, leftOut };
  }
}
export { action };
