/**
 * Three layers over the same winter (AMOC 3, sections 1 and 3).
 *   ground: what the simulation holds.
 *   record: what institutions have measured, late and with gaps.
 *   story:  what the public is told.
 * Everything here reads the winter. Nothing here can write to it.
 */
import { DISTRICTS, DISTRICT_IDS, HOURS } from './city.ts';
import type { DistrictId, Winter } from './city.ts';

export type Layer = 'ground' | 'record' | 'story';
const REPORT_LAG = 24;

export interface Claim {
  outlet: string; district: DistrictId; text: string; misleading: boolean;
  method: string; motive: string; audience: string; truth: string; evidence: string;
}

const n = (v: number): string => (v < 100 ? 'fewer than 100' : (Math.round(v / 100) * 100).toLocaleString('en-GB'));
const pct = (v: number): string => `${Math.round(v * 100)}%`;
export const sum = (r: Record<DistrictId, Float32Array>, h: number): number => DISTRICT_IDS.reduce((s, d) => s + r[d][h], 0);

export function claimsAt(w: Winter, h: number): Claim[] {
  const out: Claim[] = [];
  const cut = (d: DistrictId): number => 1 - w.served[d][h];
  const flats = w.exposed.flats[h], kiln = w.exposed.kiln[h];
  const short = w.demand[h] - w.supply[h] > 1;

  if (short && !w.fairRota) {
    out.push({ outlet: 'City press office', district: 'mid', misleading: true,
      text: `Power is stable across central Haldersund. ${pct(w.served.mid[h])} of demand is being met.`,
      method: 'Selective reporting', motive: 'Avoid blame before the council reviews its contract.', audience: 'Midtown and Old Quay voters',
      truth: `Harbour Flats is receiving ${pct(w.served.flats[h])} of the power it needs, Kiln Row ${pct(w.served.kiln[h])}.`,
      evidence: 'Substation logs, or ten minutes on Lock Street after dark.' });
  } else if (short) {
    out.push({ outlet: 'Harbour Business Daily', district: 'quay', misleading: true,
      text: 'Fair rota plunges Old Quay into needless blackouts.',
      method: 'Misleading comparison', motive: 'Its advertisers are the shops now sharing the cuts.', audience: 'Shop owners and Old Quay households',
      truth: `Every district is being cut by the same ${pct(cut('quay'))}. Before the rota, Old Quay was cut last.`,
      evidence: 'The published rota, district by district.' });
  } else {
    out.push({ outlet: 'Harbour Business Daily', district: 'quay', misleading: w.peak.shortage > 0,
      text: 'So where was the crisis? Lights on, shops open.',
      method: 'Misleading comparison', motive: 'Winter spending is seen as money taken from trade.', audience: 'Shop owners and Old Quay households',
      truth: w.funded.length ? 'There is no shortage at this hour. The measures funded beforehand are part of the reason.' : 'There is no shortage at this hour. The coldest week is a separate matter.',
      evidence: 'Demand and supply over the full fourteen days.' });
  }

  if (w.hallPlaces > 0 && h < w.hallOpensHour + 12) {
    out.push({ outlet: 'Channel 6 Evening', district: 'kiln', misleading: true,
      text: `${n(w.hallPlaces)} warm places are ready for anyone who needs one.`,
      method: 'Promise unsupported by delivery', motive: 'It read the announcement out without sending a reporter.', audience: 'City-wide television',
      truth: h < w.hallOpensHour ? `The halls are still closed. They open on day ${Math.round(w.hallOpensHour / 24) + 1}.` : 'The halls opened today. Most beds are still being set up.',
      evidence: 'The queue outside the Kiln Row hall.' });
  } else if (w.hallPlaces === 0 && flats + kiln > 3_000) {
    out.push({ outlet: 'Channel 6 Evening', district: 'kiln', misleading: true,
      text: 'Shelters are functioning and residents are being looked after.',
      method: 'Public promise unsupported by delivery', motive: 'The station relies on the city for interviews.', audience: 'City-wide television',
      truth: 'No warm halls were funded this winter. There are none to function.',
      evidence: 'The council ledger, and any address in Kiln Row.' });
  } else if (sum(w.sheltered, h) > 1_000) {
    out.push({ outlet: 'Channel 6 Evening', district: 'kiln', misleading: false,
      text: `${n(sum(w.sheltered, h))} people slept in warm halls and kitchens last night.`,
      method: 'Reported from the site', motive: 'A crew stayed overnight.', audience: 'City-wide television',
      truth: `The count matches the intake lists. ${n(sum(w.exposed, h))} people are still in cold homes.`, evidence: 'Intake lists.' });
  }

  if (flats > 4_000) {
    out.push({ outlet: "Lock Street Tenants' Radio", district: 'flats', misleading: false,
      text: `Our volunteers knocked on every door. About ${n(flats)} people here have no heat.`,
      method: 'Local witness', motive: 'The volunteers live here.', audience: 'Harbour Flats and Kiln Row',
      truth: w.flatsReported ? 'Matches the monitored figures.' : 'Accurate, and missing from every official report.',
      evidence: 'Door-to-door sheets, signed and dated.' });
  } else {
    out.push({ outlet: "Lock Street Tenants' Radio", district: 'flats', misleading: false,
      text: h > 96 && w.kitchens ? 'Soup is on at the net loft. Bring a chair and a story.' : 'Heating holds so far. Check on the family upstairs.',
      method: 'Local witness', motive: 'The volunteers live here.', audience: 'Harbour Flats and Kiln Row',
      truth: 'Consistent with conditions on the ground.', evidence: 'Go and look.' });
  }
  return out;
}

/** How lit each district looks if you believe what you are told. */
export const storyPower = (w: Winter, d: DistrictId, h: number): number =>
  w.fairRota && d === 'quay' ? Math.min(0.35, w.served[d][h]) : Math.max(0.94, w.served[d][h]);

export interface Report {
  observed: string; estimated: string; uncertain: string; assumption: string;
}
export function reportAt(w: Winter, h: number): Report {
  const then = Math.max(0, h - REPORT_LAG);
  const seen = DISTRICT_IDS.filter((d) => d !== 'flats' || w.flatsReported);
  const cold = seen.reduce((s, d) => s + w.cold[d][then], 0);
  return {
    observed: `Yesterday: ${Math.round(w.demand[then])} MW wanted, ${Math.round(Math.min(w.demand[then], w.supply[then]))} MW delivered, ${Math.round(w.patients[then])} people in hospital care.`,
    estimated: cold < 100 ? 'Almost nobody in homes below 12 °C, from smart meters.' : `About ${n(cold)} people in homes below 12 °C, from smart meters.`,
    uncertain: w.flatsReported ? 'How many people have already left home to stay with family.' : 'Harbour Flats has no meters on the city system. It is missing from every total.',
    assumption: `The cold ${h / 24 < 9 ? 'eases after day 10' : 'keeps easing'}, and no further lines fail.`,
  };
}
export const recordedPower = (w: Winter, d: DistrictId, h: number): number | null =>
  d === 'flats' && !w.flatsReported ? null : w.served[d][Math.max(0, h - REPORT_LAG)];

/** One resident per district. Written lines, chosen by the state of their own home. */
export function witness(w: Winter, d: DistrictId, h: number): { who: string; says: string } {
  const t = w.indoor[d][h], cut = 1 - w.served[d][h];
  const who = { quay: 'Ingrid, retired pilot', mid: 'Samir, night nurse', kiln: 'Marta, bakery worker', flats: 'Yusuf, net mender' }[d];
  const says = {
    quay: cut > 0.05 ? ['Two hours off, six hours on. I can manage that.', 'I moved my neighbour into the front room. One stove, two of us.'] : ['We have not noticed much, to be honest.', 'The house holds its heat. I did not think to ask who else has that.'],
    mid: w.patients[h] > 1_100 ? ['There are beds in the corridor. People come in from homes, not from accidents.', 'I have been here nineteen hours. The lights stay on, at least.'] : ['Busy, but it is a normal busy.', 'We sent two nurses down to Kiln Row tonight.'],
    kiln: t < 12 ? [`It is ${Math.round(t)} degrees in the kitchen. The children sleep in their coats.`, 'The landlord says it is the grid. The grid says it is the building.'] : ['The radiators are warm. I keep touching them to check.', 'They finished our stairwell before the snow. The next block is still waiting.'],
    flats: t < 12 ? (w.fairRota ? [`${Math.round(t)} degrees. But someone came, and wrote our names down.`, 'We carry soup up to those who cannot take the stairs.'] : [`${Math.round(t)} degrees inside. They asked for a tenancy number. We do not have one.`, 'Nobody has come. So we are going door to door ourselves.']) : ['It is holding. We are on the same rota as everyone else.', 'We fixed the door seals with old net rope. It works.'],
  }[d];
  return { who, says: says[Math.floor(h / 72) % 2] };
}
export { DISTRICTS, DISTRICT_IDS, HOURS };
