/** Prints how winters, votes and endings spread, so the demo is neither trivial nor hopeless. */
import { FRESH, runWinter, DISTRICT_IDS } from '../src/sim/city.ts';
import { allPackages, draftPackage, stances } from '../src/sim/council.ts';
import { START, carryOut, endingFor, newFunding, packageCost, resolve } from '../src/sim/rules.ts';
import type { ActionId, Branch, Round } from '../src/sim/rules.ts';

const show = (label: string, p: ActionId[], r: Round, b: Branch, E = 6, T = 6): void => {
  const w = runWinter(r, b, p, E, T, FRESH), k = w.peak;
  console.log(label.padEnd(34), `${k.cold.toFixed(0)}C dem ${k.demand.toFixed(0)} short ${k.shortage.toFixed(0)} (${k.shortageHours}h) cold ${(k.coldHomes / 1000).toFixed(0)}k exp ${(k.exposed / 1000).toFixed(0)}k [${DISTRICT_IDS.map((d) => (k.exposedBy[d] / 1000).toFixed(0)).join(' ')}] ill ${k.treated.toFixed(0)} peakbeds ${k.patients.toFixed(0)} dead ${k.deaths.toFixed(0)} conf ${k.confidenceStart.toFixed(0)}>${k.confidenceEnd.toFixed(0)}`);
};
show('R1 nothing', [], 1, 'A');
for (const p of [['homes'], ['power'], ['gridfix'], ['care'], ['access'], ['care', 'access'], ['homes', 'access', 'care'], ['power', 'homes', 'access'], ['gridfix', 'power', 'homes']] as ActionId[][]) show('R1 ' + p.join('+'), p, 1, 'A');
show('R3B nothing', [], 3, 'B'); show('R3B E3 nothing', [], 3, 'B', 3, 3);
show('R4B homes+access+care E4', ['homes', 'access', 'care'], 4, 'B', 4, 5);
const all = allPackages(8), m = { tracks: START, funds: 8, funded: new Set<ActionId>(), regard: {}, promisedTo: null };
const yes = all.map((p) => stances('gov', p, m).filter((s) => s.yes).length);
console.log('R1 packages', all.length, 'votes histogram', [1, 2, 3, 4, 5, 6].map((n) => yes.filter((y) => y === n).length).join(' '));
const maximal = all.filter((p) => packageCost(p) >= 7);
console.log('spending 7+:', maximal.length, 'pass', maximal.filter((p) => stances('gov', p, m).filter((s) => s.yes).length >= 4).length);
const play = (b: Branch, pick: (all: ActionId[][], mood: typeof m, r: Round) => ActionId[]): string => {
  let t = START, carry = 0; const funded = new Set<ActionId>();
  for (const r of [1, 2, 3, 4] as Round[]) {
    const mood = { tracks: t, funds: newFunding(r, t.T) + carry, funded, regard: {}, promisedTo: null };
    const p = pick(allPackages(mood.funds), mood, r);
    p.forEach((a) => funded.add(a)); carry = carryOut(mood.funds - packageCost(p)); t = resolve(t, p, r, b).end;
  }
  return endingFor(t) + ' ' + JSON.stringify(t);
};
for (const b of ['A', 'B'] as Branch[]) {
  console.log(b, 'idle    ', play(b, () => []));
  console.log(b, 'draft   ', play(b, (_, mood, r) => draftPackage('gov', mood, r, null)));
  let seed = 7; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const c: Record<string, number> = {};
  for (let i = 0; i < 150; i++) {
    const e = play(b, (a, mood) => { const ok = a.filter((p) => stances('gov', p, mood).filter((s) => s.yes).length >= 4); return ok.length ? ok[Math.floor(rnd() * ok.length)] : []; }).split(' ')[0];
    c[e] = (c[e] ?? 0) + 1;
  }
  console.log(b, 'random passing packages', JSON.stringify(c));
}
