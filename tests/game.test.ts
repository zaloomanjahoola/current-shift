import { describe, expect, it } from 'vitest';
import { Game, replay } from '../src/sim/game.ts';
import { packageCost, ROLES } from '../src/sim/rules.ts';
import type { Branch } from '../src/sim/rules.ts';

const playSuggested = (seat: typeof ROLES[number]['id'], branch: Branch): Game => {
  const g = new Game(); g.start(seat, branch);
  while (g.phase !== 'ending') { g.phase = 'council'; g.suggest(); expect(packageCost(g.draft)).toBeLessThanOrEqual(g.funds); expect(g.vote()).toBe('passed'); g.next(); }
  return g;
};

describe('a full session', () => {
  it('can be played from every seat in both futures with the suggested packages', () => {
    for (const r of ROLES) for (const b of ['A', 'B'] as Branch[]) {
      const g = playSuggested(r.id, b);
      expect(g.ledger).toHaveLength(4); expect(g.ending).toBe('resilient');
    }
  });
  it('replays to the same ending from decisions alone', () => {
    const g = playSuggested('gov', 'B');
    const h = replay(g.ledger.map((l) => l.package), 'B');
    expect(h.tracks).toEqual(g.tracks); expect(h.deaths).toBeCloseTo(g.legacy.deaths, 6);
  });
  it('allows one revision, then resolves with no actions', () => {
    const g = new Game(); g.start('gov', 'A'); g.toggle('gridfix');
    expect(g.vote()).toBe('revise'); expect(g.phase).toBe('brief');
    expect(g.vote()).toBe('failed'); expect(g.current.package).toEqual([]); expect(g.carry).toBe(4);
  });
  it('remembers a broken promise', () => {
    const g = new Game(); g.start('gov', 'A'); g.suggest(); g.promiseTo('energy'); g.vote(); g.next();
    expect(g.due).toBe('energy');
    g.draft = ['care']; g.vote(); g.vote(); 
    expect(g.ledger[0].promise?.kept).toBe(false); expect(g.regard.energy).toBe(-2);
    g.next(); while (g.phase !== 'ending') { g.suggest(); if (g.vote() === 'revise') g.vote(); g.next(); }
    expect(g.hindsight().overlooked.some((o) => o.includes('promised Energy'))).toBe(true);
  });
  it('ends in breakdown if the council never acts', () => {
    expect(replay([[], [], [], []], 'A').ending).toBe('breakdown');
  });
});
