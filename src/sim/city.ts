/**
 * One place's version of the averages: Haldersund, a fictional North Sea port.
 *
 * The chain from the design brief, stepped hour by hour over a 14-day winter:
 *   severe cold -> heating demand -> electricity shortage -> household exposure
 *   -> health consequences -> public response
 *
 * Shapes (heat loss grows with the temperature gap, homes cool on a time
 * constant, shortfall is shed by priority) are standard simplifications.
 * Every constant is an invented gameplay value. The city never feeds back into
 * the council's tracks; it shows who the global averages leave out.
 */
import { crisisFor, YEARS } from './rules.ts';
import type { ActionId, Branch, Round } from './rules.ts';

export const DAYS = 14;
export const HOURS = DAYS * 24;
export type DistrictId = 'quay' | 'mid' | 'kiln' | 'flats';
export const DISTRICT_IDS: DistrictId[] = ['quay', 'mid', 'kiln', 'flats'];

export interface District {
  id: DistrictId; name: string; people: number; about: string;
  /** Heat loss relative to a typical home. */
  leak: number;
  /** Hours for an unheated home to drift most of the way to outside. */
  tau: number;
  /** Largest share of its power the standing policy may cut. */
  maxCut: number;
  /** Share of cold residents who reach a warm hall when papers are asked for. */
  uptake: number;
  fragile: number;
}

export const DISTRICTS: Record<DistrictId, District> = {
  quay: { id: 'quay', name: 'Old Quay', people: 84_000, about: 'Owner-occupied houses, well insulated.', leak: 0.7, tau: 44, maxCut: 0.3, uptake: 0.45, fragile: 0.8 },
  mid: { id: 'mid', name: 'Midtown', people: 118_000, about: 'Offices, flats and the city hospital.', leak: 0.85, tau: 34, maxCut: 0.35, uptake: 0.5, fragile: 0.9 },
  kiln: { id: 'kiln', name: 'Kiln Row', people: 142_000, about: 'Rented blocks with old boilers and thin walls.', leak: 1.2, tau: 20, maxCut: 0.62, uptake: 0.42, fragile: 1.1 },
  flats: { id: 'flats', name: 'Harbour Flats', people: 46_000, about: 'Temporary housing. Many residents have no papers.', leak: 1.45, tau: 11, maxCut: 0.85, uptake: 0.16, fragile: 1.35 },
};
export const POPULATION = DISTRICT_IDS.reduce((s, d) => s + DISTRICTS[d].people, 0);

/** What earlier decisions left standing. */
export interface Legacy {
  /** Share of the heat leak removed by finished insulation work. */
  kilnFix: number; flatsFix: number;
  /** Megawatts of finished new capacity. */
  added: number;
  turbines: number;
  /** Warm-hall places still open from an earlier winter. */
  halls: number;
  /** 0..1, how far neighbourhood intake has replaced paperwork. */
  open: number;
  deaths: number;
}
export const FRESH: Legacy = { kilnFix: 0, flatsFix: 0, added: 0, turbines: 2, halls: 0, open: 0, deaths: 0 };

export interface Winter {
  round: Round; year: number; branch: Branch; funded: ActionId[];
  /** Hourly series, length HOURS. */
  outdoor: Float32Array; demand: Float32Array; supply: Float32Array;
  served: Record<DistrictId, Float32Array>;
  indoor: Record<DistrictId, Float32Array>;
  cold: Record<DistrictId, Float32Array>;
  exposed: Record<DistrictId, Float32Array>;
  sheltered: Record<DistrictId, Float32Array>;
  patients: Float32Array; deaths: Float32Array; confidence: Float32Array;
  hallPlaces: number; hallOpensHour: number; kitchens: number; turbines: number;
  fairRota: boolean; openIntake: number; flatsReported: boolean;
  peak: Peak;
  legacy: Legacy;
}
export interface Peak {
  cold: number; demand: number; shortage: number; shortageHours: number;
  coldHomes: number; exposed: number; exposedBy: Record<DistrictId, number>;
  sheltered: number; treated: number; patients: number; deaths: number;
  confidenceStart: number; confidenceEnd: number;
}

const HOSPITAL_BEDS = 1_100;
const COLDEST: Record<Round, Record<Branch, number>> = {
  1: { A: -14, B: -14 }, 2: { A: -12, B: -12 }, 3: { A: -16, B: -19 }, 4: { A: -15, B: -20 },
};
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function outdoorAt(hour: number, round: Round, branch: Branch): number {
  const day = hour / 24;
  const dip = smooth(1.5, 5, day) * (1 - smooth(9.5, 13.5, day));
  return -1 + (COLDEST[round][branch] + 1) * dip + 1.8 * Math.sin(((hour % 24) - 9) / 24 * Math.PI * 2);
}

export function runWinter(
  round: Round, branch: Branch, funded: ActionId[], energyBefore: number, trustBefore: number,
  legacy: Legacy = FRESH, warned = false,
): Winter {
  const has = (id: ActionId): boolean => funded.includes(id);
  const series = (): Float32Array => new Float32Array(HOURS);
  const per = (): Record<DistrictId, Float32Array> => ({ quay: series(), mid: series(), kiln: series(), flats: series() });

  const openIntake = has('access') ? 1 : legacy.open;
  const fairRota = openIntake >= 0.5;
  // Insulation takes more than one season: about half the homes are done before the cold arrives.
  const kilnNow = legacy.kilnFix + (has('homes') ? (0.45 - legacy.kilnFix) * 0.4 : 0);
  const flatsNow = legacy.flatsFix + (has('homes') && fairRota ? (0.4 - legacy.flatsFix) * 0.4 : 0);
  const capacity = 592 + 30 * energyBefore + legacy.added
    + (has('power') ? 55 : 0) + (has('gridfix') ? 80 : 0) + (has('guarantee') ? 35 : 0);
  const hallPlaces = legacy.halls + (has('care') ? 60_000 : 0);
  const hallOpensHour = hallPlaces === 0 ? HOURS : warned || legacy.halls > 0 ? 24 : 96;
  const energyLoss = -(crisisFor(round, branch).loss.E ?? 0);

  const outdoor = series(), demand = series(), supply = series();
  const served = per(), indoor = per(), cold = per(), exposed = per(), sheltered = per();
  const patients = series(), deaths = series(), confidence = series();
  const temp: Record<DistrictId, number> = { quay: 19, mid: 19, kiln: 18, flats: 17 };
  const fix: Record<DistrictId, number> = { quay: 0, mid: 0, kiln: kilnNow, flats: flatsNow };
  let inCare = 260, dead = 0, treated = 0, kitchens = 0;
  let conf = 22 + trustBefore * 7;
  const confStart = conf;

  for (let h = 0; h < HOURS; h++) {
    const out = outdoorAt(h, round, branch);
    outdoor[h] = out;

    // 1. Cold raises heating demand, more where walls are thin.
    const need = {} as Record<DistrictId, number>;
    let total = 40; // hospital and water treatment, never cut
    for (const d of DISTRICT_IDS) {
      const D = DISTRICTS[d];
      const heat = 0.047 * D.leak * (1 - fix[d]) * Math.max(0, 19 - out);
      const evening = 0.08 * Math.max(0, Math.sin(((h % 24) - 13) / 24 * Math.PI * 2));
      need[d] = (D.people * (0.55 + evening + heat)) / 1000;
      total += need[d];
    }
    demand[h] = total;

    // 2. Ice damage takes capacity out during the coldest week.
    const day = h / 24;
    const damage = 0.03 * energyLoss * smooth(3.5, 6, day) * (1 - 0.7 * smooth(9, 13, day));
    supply[h] = capacity * (1 - damage);

    // 3. Shortfall is shed: by standing priority, or shared evenly under a fair rota.
    let gap = Math.max(0, total - supply[h]);
    const cut: Record<DistrictId, number> = { quay: 0, mid: 0, kiln: 0, flats: 0 };
    if (fairRota) {
      const all = total - 40;
      for (const d of DISTRICT_IDS) cut[d] = Math.min(0.9, gap / all);
    } else {
      for (const d of ['flats', 'kiln', 'mid', 'quay'] as DistrictId[]) {
        const take = Math.min(gap, need[d] * DISTRICTS[d].maxCut);
        cut[d] = take / need[d];
        gap -= take;
      }
      if (gap > 0) for (const d of DISTRICT_IDS) cut[d] = Math.min(1, cut[d] + gap / (total - 40));
    }

    // 4. Homes without heat cool towards the outside.
    let coldTotal = 0;
    for (const d of DISTRICT_IDS) {
      const D = DISTRICTS[d];
      served[d][h] = 1 - cut[d];
      // Stoves, cooking and people keep an unpowered home a few degrees above the street.
      const settle = out + (1 - cut[d]) * (19 - out) + cut[d] * 6;
      temp[d] += (settle - temp[d]) / (D.tau * (1 + fix[d]));
      indoor[d][h] = temp[d];
      cold[d][h] = D.people * Math.max(0, 1.02 / (1 + Math.exp((temp[d] - 12) / 1.1)) - 0.02);
      coldTotal += cold[d][h];
    }

    // 5. Warm halls take people in, if they are open and people can use them.
    const ready = h >= hallOpensHour ? smooth(hallOpensHour, hallOpensHour + 30, h) : 0;
    kitchens = openIntake * 14_000 * smooth(60, 120, h) * smooth(2_000, 25_000, coldTotal);
    const seek = {} as Record<DistrictId, number>;
    let seekTotal = 0;
    for (const d of DISTRICT_IDS) {
      seek[d] = cold[d][h] * (DISTRICTS[d].uptake + openIntake * (0.82 - DISTRICTS[d].uptake));
      seekTotal += seek[d];
    }
    const places = hallPlaces * ready + kitchens;
    const fill = seekTotal > 0 ? Math.min(1, places / seekTotal) : 0;
    let arrivals = 0, exposedTotal = 0;
    for (const d of DISTRICT_IDS) {
      sheltered[d][h] = seek[d] * fill;
      exposed[d][h] = Math.max(0, cold[d][h] - sheltered[d][h]);
      arrivals += exposed[d][h] * 1.7e-4 * DISTRICTS[d].fragile;
      exposedTotal += exposed[d][h];
    }

    // 6. Exposure becomes illness; a full hospital turns illness into deaths.
    treated += arrivals;
    inCare += arrivals + 2.4 - inCare / 110;
    const overflow = Math.max(0, inCare - HOSPITAL_BEDS);
    dead += arrivals * 0.012 + overflow * 0.00028;
    patients[h] = inCare;
    deaths[h] = dead;

    // 7. The public judges what it lives through, and whether cuts are shared.
    const gapFair = fairRota ? 0 : served.quay[h] - served.flats[h];
    const strain = exposedTotal / POPULATION * 0.42 + gapFair * 0.045 + (overflow > 0 ? 0.03 : 0);
    const repair = (places > 0 && seekTotal > 0 ? 0.016 * fill : 0) + 0.02 * openIntake + (gap === 0 ? 0.006 : 0);
    conf = Math.max(4, Math.min(96, conf - strain + repair));
    confidence[h] = conf;
  }

  const max = (a: Float32Array): number => a.reduce((m, v) => Math.max(m, v), 0);
  const sumAt = (r: Record<DistrictId, Float32Array>, h: number): number => DISTRICT_IDS.reduce((s, d) => s + r[d][h], 0);
  let shortage = 0, shortageHours = 0, coldHomes = 0, exposedMax = 0, shelteredMax = 0;
  for (let h = 0; h < HOURS; h++) {
    const g = demand[h] - supply[h];
    if (g > 0) shortageHours++;
    shortage = Math.max(shortage, g);
    coldHomes = Math.max(coldHomes, sumAt(cold, h));
    exposedMax = Math.max(exposedMax, sumAt(exposed, h));
    shelteredMax = Math.max(shelteredMax, sumAt(sheltered, h));
  }
  const turbines = legacy.turbines + (has('power') ? 5 : 0);
  return {
    round, year: YEARS[round], branch, funded,
    outdoor, demand, supply, served, indoor, cold, exposed, sheltered, patients, deaths, confidence,
    hallPlaces, hallOpensHour, kitchens: openIntake > 0 ? Math.round(6 * openIntake) : 0, turbines,
    fairRota, openIntake, flatsReported: has('monitoring') || openIntake >= 0.5,
    peak: {
      cold: outdoor.reduce((m, v) => Math.min(m, v), 0), demand: max(demand), shortage: Math.max(0, shortage), shortageHours,
      coldHomes, exposed: exposedMax,
      exposedBy: { quay: max(exposed.quay), mid: max(exposed.mid), kiln: max(exposed.kiln), flats: max(exposed.flats) },
      sheltered: shelteredMax, treated, patients: max(patients), deaths: dead,
      confidenceStart: confStart, confidenceEnd: conf,
    },
    legacy: {
      kilnFix: has('homes') ? legacy.kilnFix + (0.45 - legacy.kilnFix) * 0.8 : legacy.kilnFix,
      flatsFix: has('homes') && fairRota ? legacy.flatsFix + (0.4 - legacy.flatsFix) * 0.8 : legacy.flatsFix,
      added: legacy.added + (has('power') ? 60 : 0),
      turbines,
      halls: Math.round(hallPlaces * 0.3 / 1000) * 1000,
      open: openIntake * 0.7 < 0.3 ? 0 : openIntake * 0.7,
      deaths: legacy.deaths + dead,
    },
  };
}

/** What each funded action promised, and what had reached Haldersund by the end of this winter. */
export function deliveryOf(id: ActionId, w: Winter): { promised: string; delivered: string; share: number } {
  const k = (n: number): string => `${Math.round(n / 1000)},000`;
  switch (id) {
    case 'homes': return { promised: 'Insulated homes across Kiln Row', delivered: w.fairRota
      ? 'About 40% finished before the cold. Harbour Flats included.'
      : 'About 40% finished before the cold. Harbour Flats was not eligible.', share: 0.4 };
    case 'power': return { promised: 'Five offshore turbines and a battery', delivered: 'Turbines standing, half their output connected. The rest comes next winter.', share: 0.5 };
    case 'gridfix': return { promised: '80 MW of repaired lines', delivered: 'All 80 MW, for this winter only.', share: 1 };
    case 'guarantee': return { promised: 'Fuel and grain contracts honoured', delivered: '35 MW of plant kept running.', share: 1 };
    case 'care': {
      const used = Math.min(1, w.peak.sheltered / Math.max(1, w.hallPlaces));
      return { promised: `${k(w.hallPlaces)} warm-hall places`, delivered: w.peak.sheltered < 500
        ? `Halls opened on day ${Math.round(w.hallOpensHour / 24) + 1}. Few people needed them.`
        : `Halls opened on day ${Math.round(w.hallOpensHour / 24) + 1}. Up to ${k(w.peak.sheltered)} people got a place.`, share: used };
    }
    case 'access': return { promised: 'Help without paperwork', delivered: 'Power cuts shared evenly between districts. Six neighbourhood kitchens opened. Fades after one more winter unless renewed.', share: 1 };
    case 'monitoring': return { promised: 'An open record of ocean and local conditions', delivered: 'Harbour Flats now appears in official reports. Next crisis previewed.', share: 1 };
    case 'crops': return { promised: 'Storage and mixed seed for cooperatives', delivered: 'Delivered in West Africa and South Asia. No direct effect in Haldersund.', share: 1 };
    case 'foodaid': return { promised: 'Reserve grain to short regions', delivered: 'Released from port reserves. No direct effect in Haldersund.', share: 1 };
    case 'transition': return { promised: 'Binding emissions cuts', delivered: 'Signed. No effect on this winter.', share: 0.2 };
  }
}
