import { describe, expect, it } from 'vitest';
import { START, endingFor, isLegal, mandateMet, newFunding, carryOut, resolve, sponsorsFor, ACTIONS } from '../src/sim/rules.ts';
import type { ActionId } from '../src/sim/rules.ts';

describe('kit v0.1 rules', () => {
  it('applies round 1 losses with no actions', () => {
    expect(resolve(START, [], 1, 'A').end).toEqual({ F: 4, E: 4, H: 5, T: 6, C: 0 });
  });
  it('caps after actions, before the crisis', () => {
    const r = resolve({ F: 9, E: 6, H: 6, T: 6, C: 0 }, ['crops'], 1, 'A');
    expect(r.afterActions.F).toBe(10); expect(r.end.F).toBe(8);
  });
  it('applies each cascade once, from the post-crisis tracks', () => {
    const r = resolve({ F: 3, E: 3, H: 2, T: 5, C: 0 }, [], 1, 'A');
    expect(r.cascades).toEqual(['F', 'E', 'H']); expect(r.end.T).toBe(2);
  });
  it('lets transition ease food loss only in rounds 3 and 4', () => {
    const t = { F: 8, E: 8, H: 8, T: 8, C: 3 };
    expect(resolve(t, [], 2, 'B').end.F).toBe(5);
    expect(resolve(t, [], 3, 'B').end.F).toBe(6);
    expect(resolve(t, [], 4, 'A').end.F).toBe(7);
  });
  it('counts transition funded in the same round', () => {
    expect(resolve({ ...START, C: 1 }, ['transition'], 3, 'A').transitionHelped).toBe(true);
  });
  it('limits sponsorship to one action per role', () => {
    const six: ActionId[] = ['guarantee', 'access', 'care', 'monitoring', 'foodaid', 'gridfix'];
    const s = sponsorsFor(six)!;
    expect(new Set(s.values()).size).toBe(6);
    expect(sponsorsFor([...six, 'transition'])).toBeNull();
    expect(isLegal(six, 12)).toBe(true); expect(isLegal(six, 11)).toBe(false);
    expect(isLegal(['care', 'care'], 8)).toBe(false);
  });
  it('sets funding, carry and endings', () => {
    expect(newFunding(1, 0)).toBe(8); expect(newFunding(2, 2)).toBe(6); expect(newFunding(2, 3)).toBe(8);
    expect(carryOut(7)).toBe(4);
    expect(endingFor({ F: 3, E: 3, H: 3, T: 4, C: 0 })).toBe('resilient');
    expect(endingFor({ F: 3, E: 3, H: 3, T: 3, C: 6 })).toBe('fragile');
    expect(endingFor({ F: 0, E: 9, H: 9, T: 9, C: 6 })).toBe('breakdown');
  });
  it('checks mandates against funded actions and carried tokens', () => {
    const t = { F: 5, E: 5, H: 5, T: 5, C: 3 }, all = new Set(ACTIONS.map((a) => a.id));
    expect(mandateMet('finance', t, all, [0, 0, 0, 4])).toBe(false);
    expect(mandateMet('finance', t, all, [0, 2, 0, 0])).toBe(true);
    expect(mandateMet('food', t, new Set(), [])).toBe(false);
  });
});
