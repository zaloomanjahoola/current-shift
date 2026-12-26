import { DAYS, HOURS } from '../sim/city.ts';
import type { Winter } from '../sim/city.ts';

/** Demand against supply over the fortnight. The filled gap is the shortage. */
export function chartSvg(w: Winter, width: number, height: number): string {
  const L = 8, R = 106, T = 12, B = 20, iw = width - L - R, ih = height - T - B;
  const hi = Math.max(w.peak.demand, ...w.supply) * 1.03, lo = Math.min(...w.demand, ...w.supply) * 0.94;
  const x = (h: number): number => L + (h / (HOURS - 1)) * iw, y = (v: number): number => T + (1 - (v - lo) / (hi - lo)) * ih;
  const line = (a: Float32Array): string => { let s = ''; for (let h = 0; h < HOURS; h += 2) s += `${s ? 'L' : 'M'}${x(h).toFixed(1)} ${y(a[h]).toFixed(1)}`; return s; };
  let gap = '';
  for (let h = 0; h < HOURS - 2; h += 2) if (w.demand[h] > w.supply[h] || w.demand[h + 2] > w.supply[h + 2]) {
    const a = (k: number): number => Math.max(w.demand[k], w.supply[k]);
    gap += `M${x(h).toFixed(1)} ${y(a(h)).toFixed(1)}L${x(h + 2).toFixed(1)} ${y(a(h + 2)).toFixed(1)}L${x(h + 2).toFixed(1)} ${y(w.supply[h + 2]).toFixed(1)}L${x(h).toFixed(1)} ${y(w.supply[h]).toFixed(1)}Z`;
  }
  const e = HOURS - 1; let yd = y(w.demand[e]) + 4, ys = y(w.supply[e]) + 4;
  if (Math.abs(yd - ys) < 16) { const m = (yd + ys) / 2, s = yd < ys ? -8 : 8; yd = m + s; ys = m - s; }
  const days = Array.from({ length: DAYS }, (_, d) => `<text x="${x(d * 24 + 12).toFixed(1)}" y="${height - 4}" text-anchor="middle" class="day${width < 520 && d % 2 ? ' skip' : ''}">${d + 1}</text>`).join('');
  return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Power demand and supply over fourteen days. Peak shortage ${Math.round(w.peak.shortage)} megawatts.">
    <path d="${gap}" class="gap"/><path d="${line(w.supply)}" class="supply"/><path d="${line(w.demand)}" class="demand"/>
    <text x="${width - R + 8}" y="${yd}" class="ld">Power needed</text><text x="${width - R + 8}" y="${ys}" class="ls">Available</text>${days}
    <line id="head" x1="${L}" x2="${L}" y1="${T - 6}" y2="${height - B + 2}"/></svg>`;
}
export const chartHour = (px: number, width: number): number => Math.max(0, Math.min(HOURS - 1, ((px - 8) / (width - 114)) * (HOURS - 1)));
export const chartX = (h: number, width: number): number => 8 + (h / (HOURS - 1)) * (width - 114);
