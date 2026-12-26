import type { App } from './app.ts';
import type { ActionId } from '../sim/rules.ts';
import { HOURS } from '../sim/city.ts';

/** Passes with five votes and leaves Harbour Flats out, so the later layers have something to show. */
export const TOUR_PACKAGE: ActionId[] = ['homes', 'crops', 'guarantee'];

/** A hands-free run through the first round. Any click hands control to the player. */
export async function runTour(app: App): Promise<void> {
  const on = (): boolean => app.touring;
  const hold = async (ms: number): Promise<void> => { for (let t = 0; t < ms && on(); t += 100) await new Promise((r) => setTimeout(r, 100)); };
  const until = async (ok: () => boolean): Promise<void> => { while (on() && !ok()) await new Promise((r) => setTimeout(r, 80)); };
  const say = async (text: string, ms: number): Promise<void> => { if (!on()) return; app.caption(text); await hold(ms); };
  const step = (f: () => void): void => { if (on()) f(); };
  document.body.classList.add('touring');

  step(() => app.title());
  await say('Warm surface water carries heat north. Near Greenland it cools, sinks and returns through the deep Atlantic.', 6500);
  step(() => app.caption('The scenario begins when that circulation weakens.'));
  for (let v = 1; v > 0.4 && on(); v -= 0.012) { app.setFlow(v); await new Promise((r) => setTimeout(r, 70)); }
  await hold(1800);
  step(() => app.begin('gov', 'B'));
  await say('It is 2035. Six delegates get a warning, a budget and no certain date.', 6500);
  step(() => app.act('council'));
  await say('You hold the Government seat. Each measure changes what the others think.', 2600);
  for (const id of TOUR_PACKAGE) { step(() => app.act('toggle', id)); await hold(1500); }
  await say('Five votes in favour. Community objects: nobody has said how Harbour Flats gets help.', 5200);
  step(() => app.act('vote'));
  await until(() => app.game.phase === 'winter' && app.playing);
  await say('Now the winter runs, hour by hour. Watch Harbour Flats, at the lower right.', 4000);
  await until(() => app.hour > 172 || !app.playing);
  step(() => { app.playing = false; app.drawDeck(); });
  await say('Harbour Flats has lost its heat. It is cut first in every shortage, and 46,000 people live there.', 5200);
  step(() => app.setLayer('story'));
  await say('This is the same hour on the news. The city looks fine.', 6500);
  step(() => app.setLayer('record'));
  await say('And this is what the council sees. Harbour Flats has no meters, so the gap itself is missing.', 6800);
  step(() => { app.setLayer('ground'); app.selectDistrict('flats'); });
  await say('At street level, neighbours are already organising.', 6200);
  step(() => { app.selectDistrict(null); app.playing = true; app.drawDeck(); });
  await say('Every link in the chain shows what your package changed, and where it did not reach.', 4000);
  await until(() => app.hour >= HOURS - 1);
  step(() => app.act('reckon'));
  await say('The same winter, with and without your decisions. 2040 is next, and the seat is yours.', 9000);
  if (on()) app.stopTour();
}
