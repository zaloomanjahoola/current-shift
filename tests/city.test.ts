import { describe, expect, it } from 'vitest';
import { DISTRICTS, DISTRICT_IDS, HOURS, runWinter } from '../src/sim/city.ts';
import { claimsAt, reportAt, recordedPower, witness } from '../src/sim/layers.ts';
import type { ActionId, Branch, Round } from '../src/sim/rules.ts';

const run = (p: ActionId[], r: Round = 1, b: Branch = 'A') => runWinter(r, b, p, 6, 6);

describe('the winter chain', () => {
  it('is deterministic', () => { expect(run(['care']).peak).toEqual(run(['care']).peak); });
  it('stays finite and inside each district', () => {
    for (const r of [1, 2, 3, 4] as Round[]) for (const b of ['A', 'B'] as Branch[]) {
      const w = runWinter(r, b, [], 0, 0);
      for (const d of DISTRICT_IDS) for (let h = 0; h < HOURS; h++) {
        expect(w.cold[d][h]).toBeLessThanOrEqual(DISTRICTS[d].people);
        expect(w.exposed[d][h] + w.sheltered[d][h]).toBeCloseTo(w.cold[d][h], 0);
        expect(w.served[d][h]).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(w.indoor[d][h])).toBe(true);
      }
    }
  });
  it('never delivers more power than there is', () => {
    const w = run([]);
    for (let h = 0; h < HOURS; h++) if (w.demand[h] <= w.supply[h]) for (const d of DISTRICT_IDS) expect(w.served[d][h]).toBe(1);
  });
  it('can be interrupted at several points', () => {
    const none = run([]).peak;
    expect(run(['homes']).peak.demand).toBeLessThan(none.demand);
    expect(run(['gridfix']).peak.shortage).toBeLessThan(none.shortage);
    expect(run(['care']).peak.exposed).toBeLessThan(none.exposed);
    expect(run(['care']).peak.coldHomes).toBeCloseTo(none.coldHomes, 0);
    expect(run(['care', 'access']).peak.deaths).toBeLessThan(run(['care']).peak.deaths);
  });
  it('finishes long projects the following winter', () => {
    const first = run(['homes', 'power']);
    const later = runWinter(2, 'A', [], 6, 6, first.legacy);
    expect(first.legacy.added).toBe(60);
    expect(later.peak.shortage).toBeLessThan(runWinter(2, 'A', [], 6, 6).peak.shortage);
  });
});

describe('the information layers', () => {
  it('never writes to the winter', () => {
    const w = run([]), before = JSON.stringify(w.peak), served = w.served.flats.slice();
    for (let h = 0; h < HOURS; h += 6) { claimsAt(w, h); reportAt(w, h); DISTRICT_IDS.forEach((d) => witness(w, d, h)); }
    expect(JSON.stringify(w.peak)).toBe(before); expect(w.served.flats).toEqual(served);
  });
  it('gives every misleading claim a motive and evidence against it', () => {
    for (const p of [[], ['care'], ['access'], ['homes', 'power']] as ActionId[][]) for (let h = 0; h < HOURS; h += 12)
      for (const c of claimsAt(run(p), h).filter((x) => x.misleading)) for (const k of ['motive', 'evidence', 'truth', 'audience', 'method'] as const) expect(c[k].length).toBeGreaterThan(5);
  });
  it('leaves Harbour Flats off the record until someone looks', () => {
    expect(recordedPower(run([]), 'flats', 100)).toBeNull();
    expect(recordedPower(run(['monitoring']), 'flats', 100)).not.toBeNull();
  });
});
