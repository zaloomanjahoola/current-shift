import { Stage, OCEAN } from '../scene/stage.ts';
import type { OceanId } from '../scene/stage.ts';
import { REGIONS } from '../scene/globe.ts';
import type { RegionId } from '../scene/globe.ts';
import { DISTRICTS, DISTRICT_IDS, HOURS } from '../sim/city.ts';
import type { DistrictId, Winter } from '../sim/city.ts';
import { claimsAt, recordedPower, reportAt, sum, witness } from '../sim/layers.ts';
import type { Layer } from '../sim/layers.ts';
import { Game } from '../sim/game.ts';
import type { LedgerRow } from '../sim/game.ts';
import { ACTIONS, ROLES, TRACK_MAX, TRACK_NAMES, VOTES_NEEDED, YEARS, action, applyActions, crisisFor, role } from '../sim/rules.ts';
import type { ActionId, Branch, Partial_ } from './types.ts';
import type { RoleId, Round, Track, Tracks } from '../sim/rules.ts';
import { chartHour, chartSvg, chartX } from './chart.ts';
import { Wind } from './sound.ts';
import { runTour } from './tour.ts';

const TRACKS: Track[] = ['F', 'E', 'H', 'T', 'C'];
const $ = <T extends HTMLElement>(s: string): T => document.querySelector(s) as T;
const num = (v: number): string => Math.round(v).toLocaleString('en-GB');
const people = (v: number): string => (v < 0.5 ? '0' : v < 10 ? 'under 10' : v < 1000 ? num(Math.round(v / 10) * 10) : num(Math.round(v / 100) * 100));
const signed = (v: number): string => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');
const effects = (e: Partial_): string => TRACKS.filter((k) => e[k]).map((k) => `<span class="fx${e[k]! < 0 ? ' down' : ''}">${TRACK_NAMES[k] === 'Human security' ? 'Human' : TRACK_NAMES[k]} ${signed(e[k]!)}</span>`).join('');

/** Scenario inputs, chosen by the authors. The kit does not model ocean physics and neither does this. */
const STRENGTH: Record<Round, Record<Branch, number>> = { 1: { A: 0.68, B: 0.68 }, 2: { A: 0.58, B: 0.58 }, 3: { A: 0.5, B: 0.36 }, 4: { A: 0.46, B: 0.2 } };
const FOCUS: Record<Round, RegionId[]> = { 1: ['europe'], 2: ['africa', 'asia', 'america'], 3: ['europe', 'africa'], 4: ['europe', 'africa', 'asia'] };
const KNOWN: Record<Round, { observed: string; estimated: string; uncertain: string; assumption: string }> = {
  1: { observed: 'A weaker current at every mooring line since 2031.', estimated: 'Colder winters for northern Europe. Shorter harvests in several regions.', uncertain: 'Whether a tipping point is near, and when it would come.', assumption: 'The mooring lines represent the whole basin.' },
  2: { observed: 'Rain arrived five weeks late in the Sahel. One port is under water.', estimated: 'Food imports fall for two seasons.', uncertain: 'How much of this the ocean caused. Single events cannot show it.', assumption: 'Trade routes reopen within the year.' },
  3: { observed: 'Ten more years of weak flow.', estimated: 'Repeated food and energy shocks.', uncertain: 'How fast each region will feel the next change.', assumption: 'Emissions follow the agreements already signed.' },
  4: { observed: 'Winters stay harsh. Rain belts have moved.', estimated: 'High demand for help in all four regions.', uncertain: 'Which investments will still be maintained in ten years.', assumption: 'The council still exists to act on this.' },
};

export class App {
  game = new Game();
  stage: Stage;
  wind = new Wind();
  layer: Layer = 'ground';
  hour = 0;
  playing = false;
  district: DistrictId | null = null;
  touring = false;
  private seat: RoleId = 'gov';
  private future: 'sealed' | Branch = 'sealed';
  private chartWidth = 600;
  private lastDraw = -99;
  private claim = 0;
  private busy = false;

  constructor() {
    this.stage = new Stage($('#view') as unknown as HTMLCanvasElement, $('#veil'));
    $('#app').innerHTML = `<header id="bar"></header><main id="panel"></main><section id="side"></section><section id="deck"></section><div id="caption" role="status"></div><dialog id="about"></dialog>
      <footer><span class="l">Fictional scenario, not a forecast</span><button data-do="sound" aria-pressed="false">Sound off</button><button data-do="about">About<span class="x"> this prototype</span></button></footer>`;
    this.stage.onFrame.push((dt) => this.frame(dt));
    this.stage.onPick = (d) => { if (this.game.phase === 'winter') this.selectDistrict(d); };
    document.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]'); if (b && !(b as HTMLButtonElement).disabled) this.act(b.dataset.do!, b.dataset.v ?? '', e.isTrusted); });
    document.addEventListener('keydown', (e) => this.key(e));
    document.addEventListener('input', (e) => { const t = e.target as HTMLInputElement; if (t.id === 'flow') this.setFlow(+t.value / 100); });
    addEventListener('resize', () => { this.offsets(); if (this.game.phase === 'winter') this.drawDeck(); });
    this.title();
  }

  // ---------- input ----------
  act(what: string, v = '', byHand = false): void {
    if (byHand && this.touring && what !== 'sound') { this.stopTour(); if (what === 'takeover') return; }
    if (this.busy && !['sound', 'about', 'close'].includes(what)) return;
    const g = this.game;
    switch (what) {
      case 'seats': this.seats(); break;
      case 'title': this.title(); break;
      case 'seat': this.seat = v as RoleId; this.seats(); break;
      case 'future': this.future = v as Branch; this.seats(); break;
      case 'begin': this.begin(this.seat, this.future === 'sealed' ? (Math.random() < 0.5 ? 'A' : 'B') : this.future); break;
      case 'tour': this.touring = true; void runTour(this); break;
      case 'council': g.phase = 'council'; this.council(); break;
      case 'brief': g.phase = 'brief'; this.brief(); break;
      case 'toggle': if (g.toggle(v as ActionId)) { g.lastVote = null; this.council(); } break;
      case 'suggest': g.suggest(); g.lastVote = null; this.council(); break;
      case 'clear': g.draft = []; g.promiseTo(null); g.lastVote = null; this.council(); break;
      case 'promise': g.promiseTo(g.promise === v ? null : (v as RoleId)); this.council(); break;
      case 'vote': void this.vote(); break;
      case 'layer': this.setLayer(v as Layer); break;
      case 'play': if (this.hour >= HOURS - 1) this.hour = 0; this.playing = !this.playing; this.drawDeck(); break;
      case 'district': this.selectDistrict(this.district === v ? null : (v as DistrictId)); break;
      case 'overview': this.selectDistrict(null); break;
      case 'claim': this.claim = +v; this.drawSide(); break;
      case 'reckon': g.phase = 'reckoning'; this.reckoning(); break;
      case 'next': g.next(); if (g.phase === 'ending') this.ending(); else this.brief(); break;
      case 'sound': { const on = this.wind.toggle(), b = $('footer [data-do=sound]'); b.textContent = on ? 'Sound on' : 'Sound off'; b.setAttribute('aria-pressed', String(on)); break; }
      case 'about': this.about(); break;
      case 'close': $<HTMLDialogElement>('#about').close(); break;
    }
  }
  private key(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || $<HTMLDialogElement>('#about').open) return;
    if (this.game.phase !== 'winter') return;
    if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); this.act('play', '', true); }
    if (e.key === 'Escape' && this.district) this.act('overview', '', true);
    if (e.key === '1') this.act('layer', 'ground', true);
    if (e.key === '2') this.act('layer', 'record', true);
    if (e.key === '3') this.act('layer', 'story', true);
    if (e.key === 'ArrowRight') this.seek(this.hour + 6);
    if (e.key === 'ArrowLeft') this.seek(this.hour - 6);
  }
  stopTour(): void { this.touring = false; this.caption(''); document.body.classList.remove('touring'); }
  caption(t: string): void { const c = $('#caption'); c.innerHTML = t ? `<p>${t}</p><button data-do="takeover">Take over</button>` : ''; c.classList.toggle('on', !!t); }

  begin(seat: RoleId, branch: Branch): void { this.game.start(seat, branch); this.hour = 0; this.brief(); }

  // ---------- frame ----------
  private screen(name: string): void {
    document.body.dataset.screen = name; for (const id of ['#panel', '#side', '#deck']) $(id).innerHTML = '';
    $('#panel').scrollTop = 0; this.offsets(); this.marks();
  }
  private offsets(): void {
    const s = document.body.dataset.screen, wide = innerWidth > 900;
    const o: Record<string, [number, number]> = { title: [0.19, 0], seats: [0, 0], brief: [0.17, 0], council: [0.2, -0.14], winter: [this.layer === 'ground' && !this.district ? 0 : -0.1, -0.15], reckoning: [0.25, 0], ending: [0.33, 0] };
    const [x, y] = o[s ?? 'title'] ?? [0, 0]; this.stage.offset(wide ? x : 0, wide ? y : s === 'title' ? -0.2 : s === 'winter' ? -0.12 : -0.3);
  }
  private marks(): void {
    const s = document.body.dataset.screen!, g = this.game; let h = '';
    if (s === 'title') h = (Object.keys(OCEAN) as OceanId[]).map((id) => `<span class="mark sea ${id}" data-k="ocean" data-i="${id}">${OCEAN[id].text}</span>`).join('');
    if (s === 'brief' || s === 'council') h = (Object.keys(REGIONS) as RegionId[]).map((id) => `<span class="mark${FOCUS[g.round].includes(id) ? ' hot' : ''}" data-k="region" data-i="${id}">${REGIONS[id].about}</span>`).join('');
    if (s === 'winter') h = DISTRICT_IDS.map((d) => `<button class="mark town" data-k="district" data-i="${d}" data-do="district" data-v="${d}"><b>${DISTRICTS[d].name}</b><i></i></button>`).join('');
    $('#marks').innerHTML = h;
  }
  private frame(dt: number): void {
    const g = this.game;
    if (g.phase === 'winter' && this.playing && !this.busy) {
      this.hour = Math.min(HOURS - 1, this.hour + dt * 13);
      if (this.hour >= HOURS - 1) { this.playing = false; this.drawDeck(); }
    }
    if (g.phase === 'winter') {
      this.stage.city?.setHour(this.hour);
      if (Math.abs(this.hour - this.lastDraw) >= 1) { this.lastDraw = this.hour; this.live(); }
    }
    for (const m of document.querySelectorAll<HTMLElement>('.mark')) {
      const p = this.stage.project(m.dataset.k as 'region', m.dataset.i!);
      m.style.visibility = p ? 'visible' : 'hidden'; if (p && m.dataset.k === 'district') { p.x = Math.max(12, Math.min(innerWidth - m.offsetWidth - 12, p.x)); p.y = Math.max(118, p.y); }
      if (p) m.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
    }
  }

  private bar(preview?: Tracks): void {
    const g = this.game, t = g.phase === 'reckoning' ? g.current.resolution.end : g.tracks;
    $('#bar').innerHTML = `<div class="name">Current Shift</div>
      <ol class="years">${([1, 2, 3, 4] as Round[]).map((r) => `<li class="${r === g.round ? 'now' : r < g.round ? 'past' : ''}">${YEARS[r]}</li>`).join('')}</ol>
      <div class="tracks">${TRACKS.map((k) => { const v = t[k], n = preview?.[k] ?? v, max = TRACK_MAX[k], need = k === 'T' ? 4 : 3;
        return `<div class="track${v < need && k !== 'C' ? ' low' : ''}" title="${TRACK_NAMES[k]}: ${v} of ${max}"><span>${k === 'H' ? 'Human' : TRACK_NAMES[k]}</span><b>${v}${n !== v ? `<em>${n > v ? '→' : '→'} ${n}</em>` : ''}</b><div class="cells">${Array.from({ length: max }, (_, i) => `<i class="${i < Math.min(v, n) ? 'on' : i < n ? 'gain' : i < v ? 'loss' : ''}"></i>`).join('')}</div></div>`; }).join('')}</div>`;
  }

  // ---------- title ----------
  title(): void {
    this.playing = false; this.game = new Game(); this.screen('title'); $('#bar').innerHTML = '';
    this.stage.globe.hot.clear(); this.stage.globe.pins.visible = false; this.stage.globe.setStress({}); this.stage.globe.setStrength(1);
    void this.stage.toGlobe(-36, 27, 4.05, 2.4);
    $('#panel').innerHTML = `<h1>Current Shift</h1><p class="lead">We make the decisions. The world lives with them.</p>
      <p>The Atlantic circulation is weakening. Six delegates share one budget, four rounds and a world that keeps changing between them.</p>
      <div class="row"><button class="go" data-do="seats">Take a seat</button><button class="alt" data-do="tour">Watch the tour</button></div>
      <div class="flow"><label for="flow">Atlantic circulation <output id="flowv">100%</output></label><input id="flow" type="range" min="15" max="100" value="100"><p id="flowt"></p></div>`;
    this.setFlow(1);
  }
  setFlow(v: number): void {
    this.stage.globe.setStrength(v); this.stage.globe.setStress({ winter: Math.max(0, (0.8 - v) / 0.65) });
    const o = $('#flowv'); if (o) o.textContent = `${Math.round(v * 100)}%`;
    const i = $<HTMLInputElement>('#flow'); if (i && document.activeElement !== i) i.value = String(Math.round(v * 100));
    const t = $('#flowt'); if (t) t.textContent = v > 0.85 ? 'Drag to weaken it. This is a scenario input, not a prediction.' : v > 0.5 ? 'Less heat reaches the north. Snow lasts longer over Europe.' : 'Most of the flow is gone. Cold water settles south of Greenland and rain belts move.';
  }

  // ---------- seats ----------
  private seats(): void {
    if (document.body.dataset.screen !== 'seats') { this.screen('seats'); void this.stage.toGlobe(-20, 35, 5.4, 2); }
    $('#panel').innerHTML = `<h2>Whose seat will you take?</h2><p>The other five delegates are played by the game. Each has a mandate, and none of them can act alone.</p>
      <div class="seats" role="radiogroup" aria-label="Council seat">${ROLES.map((r) => `<button role="radio" aria-checked="${r.id === this.seat}" data-do="seat" data-v="${r.id}"><b>${r.name}</b><span>${r.body}</span><q>${r.dilemma}</q><small>${r.mandate}</small></button>`).join('')}</div>
      <div class="row end"><fieldset><legend>The future</legend>${([['sealed', 'Sealed'], ['A', 'Weakening persists'], ['B', 'Collapse begins']] as const).map(([v, l]) => `<button class="pill" data-do="future" data-v="${v}" aria-pressed="${this.future === v}">${l}</button>`).join('')}</fieldset>
      <button class="alt" data-do="title">Back</button><button class="go" data-do="begin">Open the council</button></div>`;
  }

  // ---------- brief ----------
  brief(): void {
    const g = this.game, c = crisisFor(g.round, g.branch), k = KNOWN[g.round];
    this.screen('brief'); this.bar(); const gl = this.stage.globe;
    gl.pins.visible = true; gl.hot = new Set(FOCUS[g.round]); gl.setStrength(STRENGTH[g.round][g.branch]);
    gl.setStress(g.round === 1 ? { winter: 0.75 } : g.round === 2 ? { dry: 1, flood: 1, winter: 0.3 } : { winter: 1, dry: 0.8 });
    void (g.round === 2 ? this.stage.toGlobe(-22, 18, 3.7, 2.4) : this.stage.toGlobe(-8, 38, 3.3, 2.4));
    $('#panel').innerHTML = `<h2>${YEARS[g.round]}: ${c.title}</h2><p>${c.headline}</p><p class="ask">${c.question}</p>
      <dl class="known"><dt>Observed</dt><dd>${k.observed}</dd><dt>Estimated</dt><dd>${k.estimated}</dd><dt>Uncertain</dt><dd>${k.uncertain}</dd><dt>Assumed</dt><dd>${k.assumption}</dd></dl>
      ${g.preview ? `<p class="note"><b>Your monitoring paid off.</b> This crisis will cost ${effects(c.loss)}</p>` : '<p class="note">The exact losses stay unknown until the council has decided.</p>'}
      ${g.due ? `<p class="note"><b>You owe ${role(g.due).short}.</b> You promised ${action(role(g.due).specialist).name} this round.</p>` : ''}
      <div class="row"><button class="go" data-do="council">Go to the table</button></div>`;
  }

  // ---------- council ----------
  council(): void {
    const g = this.game, top = $('#panel').querySelector('.list')?.scrollTop ?? 0;
    const active = (document.activeElement as HTMLElement | null)?.dataset;
    if (document.body.dataset.screen !== 'council') { this.screen('council'); void this.stage.toGlobe(-26, 30, 4.7, 1.6); }
    this.bar(g.draft.length ? applyActions(g.tracks, g.draft) : undefined);
    const st = g.stances(), yes = st.filter((s) => s.yes).length, left = g.funds - g.cost();
    $('#panel').innerHTML = `<h2>Build one package</h2>
      <div class="funds"><span><b>${left}</b> of ${g.funds} tokens left</span><span class="coins">${Array.from({ length: g.funds }, (_, i) => `<i class="${i < left ? 'on' : ''}"></i>`).join('')}</span></div>
      <div class="list">${ACTIONS.map((a) => { const on = g.draft.includes(a.id), ok = on || g.canAdd(a.id);
        return `<button data-do="toggle" data-v="${a.id}" aria-pressed="${on}" ${ok ? '' : 'disabled'} title="${a.plan}"><b>${a.name}</b><small>${a.sponsor ? role(a.sponsor).short + ' delivers' : 'Any delegate'}</small><span>${effects(a.effect)}${a.id === 'monitoring' && g.round < 4 ? '<span class="fx">Preview</span>' : ''}</span><strong>${a.cost}</strong></button>`; }).join('')}</div>
      ${g.failedOnce && g.lastVote && !g.lastVote.passed ? '<p class="note"><b>The package failed.</b> You have one revision. If that fails too, the crisis arrives with nothing new funded.</p>' : ''}
      <div class="row"><button class="go" data-do="vote" ${g.draft.length ? '' : 'disabled'}>Call the vote</button><button class="alt" data-do="suggest">Suggest one</button><button class="alt" data-do="brief">Briefing</button></div>`;
    $('#side').innerHTML = `<h3>${g.draft.length ? `${yes} of 6 in favour. ${yes >= VOTES_NEEDED ? 'This would pass.' : `You need ${VOTES_NEEDED}.`}` : 'The table is waiting for a proposal'}</h3>
      <div class="table">${st.map((s) => { const r = role(s.role), mine = s.role === g.seat, spec = action(r.specialist);
        return `<article class="${g.draft.length ? (s.yes ? 'yes' : 'no') : ''}${mine ? ' mine' : ''}"><header><b>${r.short}</b><span>${!g.draft.length ? '' : s.yes ? 'For' : 'Against'}</span></header><p>${mine && !g.draft.length ? 'Your seat. ' + r.mandate : s.reason}</p>
          ${!mine && g.draft.length && g.round < 4 && (!s.yes || g.promise === s.role) ? `<button data-do="promise" data-v="${s.role}" aria-pressed="${g.promise === s.role}">${g.promise === s.role ? 'Withdraw promise' : `Promise ${spec.name} next round`}</button>` : ''}</article>`; }).join('')}</div>`;
    const list = $('#panel').querySelector('.list'); if (list) list.scrollTop = top;
    if (active?.do) document.querySelector<HTMLElement>(`#panel [data-do="${active.do}"][data-v="${active.v ?? ''}"], #side [data-do="${active.do}"][data-v="${active.v ?? ''}"]`)?.focus({ preventScroll: true });
  }
  async vote(): Promise<void> {
    const g = this.game, before = g.stances(); this.busy = true;
    const cards = [...document.querySelectorAll<HTMLElement>('#side article')]; cards.forEach((c) => c.classList.add('hush'));
    $('#side h3').textContent = 'Voting';
    for (let i = 0, yes = 0; i < cards.length; i++) { await wait(260); cards[i].classList.remove('hush'); if (before[i].yes) yes++; $('#side h3').textContent = `${yes} in favour`; }
    await wait(700); const res = g.vote(); this.busy = false;
    if (res === 'revise') this.council(); else await this.showWinter();
  }

  // ---------- winter ----------
  async showWinter(): Promise<void> {
    const row = this.game.current; this.hour = 0; this.lastDraw = -99; this.layer = 'ground'; this.district = null; this.playing = false; this.claim = 0;
    this.busy = true; this.screen('winter'); this.bar(); $('#marks').classList.add('wait');
    await this.stage.toCity(row.winter); $('#marks').classList.remove('wait'); this.busy = false;
    this.stage.city!.setLayer('ground'); this.playing = true; this.drawDeck(); this.drawSide();
  }
  setLayer(l: Layer): void { this.layer = l; this.claim = 0; this.stage.city?.setLayer(l); this.offsets(); this.drawDeck(); this.drawSide(); document.body.dataset.layer = l; }
  selectDistrict(d: DistrictId | null): void { this.district = d; this.offsets(); $('#marks').classList.toggle('wait', !!d); void (d ? this.stage.street(d) : this.stage.overview()); this.drawSide(); this.live(); }
  seek(h: number): void { this.hour = Math.max(0, Math.min(HOURS - 1, h)); this.lastDraw = this.hour; this.stage.city?.setHour(this.hour); this.live(); }

  private chain(row: LedgerRow): { label: string; now: (h: number) => string; hot: (h: number) => boolean; with: string; without: string; by: ActionId[] }[] {
    const w = row.winter, o = row.without, has = (...ids: ActionId[]): ActionId[] => ids.filter((i) => row.package.includes(i));
    return [
      { label: 'Severe cold', now: (h) => `${Math.round(w.outdoor[h])} °C`, hot: (h) => w.outdoor[h] < -6, with: `${Math.round(w.peak.cold)} °C`, without: `${Math.round(o.peak.cold)} °C`, by: [] },
      { label: 'Heating demand', now: (h) => `${num(w.demand[h])} MW`, hot: (h) => w.demand[h] > w.supply[h] * 0.96, with: `${num(w.peak.demand)} MW`, without: `${num(o.peak.demand)} MW`, by: has('homes') },
      { label: 'Power shortage', now: (h) => `${num(Math.max(0, w.demand[h] - w.supply[h]))} MW`, hot: (h) => w.demand[h] - w.supply[h] > 1, with: `${num(w.peak.shortage)} MW`, without: `${num(o.peak.shortage)} MW`, by: has('power', 'gridfix', 'guarantee') },
      { label: 'People without heat', now: (h) => people(sum(w.exposed, h)), hot: (h) => sum(w.exposed, h) > 3000, with: people(w.peak.exposed), without: people(o.peak.exposed), by: has('care', 'access') },
      { label: 'In hospital care', now: (h) => num(w.patients[h]), hot: (h) => w.patients[h] > 700, with: num(w.peak.patients), without: num(o.peak.patients), by: has('care') },
      { label: 'Public confidence', now: (h) => `${Math.round(w.confidence[h])}%`, hot: (h) => w.confidence[h] < w.peak.confidenceStart - 5, with: `${Math.round(w.peak.confidenceEnd)}%`, without: `${Math.round(o.peak.confidenceEnd)}%`, by: has('access', 'monitoring') },
    ];
  }
  drawDeck(): void {
    const row = this.game.current, done = this.hour >= HOURS - 1;
    $('#deck').innerHTML = `<div class="tools"><div class="layers" role="group" aria-label="Layer">${([['ground', 'On the ground'], ['record', 'On the record'], ['story', 'In the news']] as const).map(([v, l]) => `<button data-do="layer" data-v="${v}" aria-pressed="${this.layer === v}">${l}</button>`).join('')}</div>
        <button data-do="play" class="play">${this.playing ? 'Pause' : done ? 'Replay' : 'Play'}</button><span id="day"></span><button class="go" data-do="reckon">${done ? 'See what changed' : 'Skip to the result'}</button></div>
      <ol class="chain">${this.chain(row).map((c) => `<li><span>${c.label}</span><b></b><small>${c.with === c.without ? 'worst ' + c.with : `worst ${c.with}<br>without your package ${c.without}`}</small></li>`).join('')}</ol>
      <div class="chart" id="chart"></div>`;
    const box = $('#chart'); this.chartWidth = box.clientWidth; box.innerHTML = chartSvg(row.winter, this.chartWidth, box.clientHeight || 96);
    const go = (e: PointerEvent): void => this.seek(chartHour(e.clientX - box.getBoundingClientRect().left, this.chartWidth));
    box.onpointerdown = (e) => { if (this.touring) this.stopTour(); this.playing = false; box.setPointerCapture(e.pointerId); go(e); box.onpointermove = go; $('.play').textContent = 'Play'; };
    box.onpointerup = () => { box.onpointermove = null; };
    this.live();
  }
  private live(): void {
    const g = this.game; if (g.phase !== 'winter' || !$('.chain')) return;
    const h = Math.floor(this.hour), row = g.current, w = row.winter;
    const cells = document.querySelectorAll('.chain li'); this.chain(row).forEach((c, i) => { cells[i].querySelector('b')!.textContent = c.now(h); cells[i].classList.toggle('hot', c.hot(h)); });
    $('#day').textContent = `Day ${Math.floor(h / 24) + 1} of 14, winter ${w.year}`;
    const head = document.getElementById('head'); if (head) { const x = String(chartX(h, this.chartWidth)); head.setAttribute('x1', x); head.setAttribute('x2', x); }
    for (const m of document.querySelectorAll<HTMLElement>('.mark.town')) {
      const d = m.dataset.i as DistrictId, i = m.querySelector('i')!, rec = recordedPower(w, d, h);
      const said = this.layer === 'ground' ? (w.exposed[d][h] > 500 ? `${people(w.exposed[d][h])} without heat` : w.served[d][h] < 0.97 ? `${Math.round(w.served[d][h] * 100)}% powered` : 'Warm')
        : this.layer === 'record' ? (rec === null ? 'No data' : `${Math.round(rec * 100)}% powered, a day ago`) : w.fairRota && d === 'quay' && w.served[d][h] < 0.98 ? '“Blacked out”' : '“Power is stable”';
      i.textContent = said; m.classList.toggle('hot', this.layer === 'ground' && w.exposed[d][h] > 500); m.classList.toggle('on', this.district === d);
    }
    this.wind.set(Math.max(0, -w.outdoor[h] / 22)); if (h % 6 === 0 || this.district) this.drawSide();
  }
  private drawSide(): void {
    if (this.game.phase !== 'winter') return;
    const w: Winter = this.game.current.winter, h = Math.floor(this.hour), el = $('#side'); let html = '';
    if (this.layer === 'story') {
      const cs = claimsAt(w, h), c = cs[Math.min(this.claim, cs.length - 1)];
      html = `<div class="tabs">${cs.map((x, i) => `<button data-do="claim" data-v="${i}" aria-pressed="${x === c}">${x.outlet}</button>`).join('')}</div><blockquote>${c.text}</blockquote>
        <dl><dt>${c.misleading ? 'On the ground' : 'Checked'}</dt><dd class="${c.misleading ? 'gap' : ''}">${c.truth}</dd><dt>Method</dt><dd>${c.method}</dd><dt>Motive</dt><dd>${c.motive}</dd><dt>Audience</dt><dd>${c.audience}</dd><dt>Evidence</dt><dd>${c.evidence}</dd></dl>`;
    } else if (this.layer === 'record') {
      const r = reportAt(w, h); html = `<h3>What the council can see</h3><dl><dt>Observed</dt><dd>${r.observed}</dd><dt>Estimated</dt><dd>${r.estimated}</dd><dt>Uncertain</dt><dd class="${w.flatsReported ? '' : 'gap'}">${r.uncertain}</dd><dt>Assumed</dt><dd>${r.assumption}</dd></dl>`;
    } else if (this.district) {
      const d = this.district, D = DISTRICTS[d], v = witness(w, d, h);
      html = `<h3>${D.name}</h3><p>${D.about} ${num(D.people)} people.</p><dl class="figs"><dt>Indoors, typical</dt><dd>${Math.round(w.indoor[d][h])} °C</dd><dt>Power received</dt><dd>${Math.round(w.served[d][h] * 100)}%</dd><dt>Without heat</dt><dd>${people(w.exposed[d][h])}</dd><dt>In warm halls</dt><dd>${people(w.sheltered[d][h])}</dd></dl><blockquote>${v.says}<cite>${v.who}</cite></blockquote><button class="alt" data-do="overview">Back to the whole city</button>`;
    }
    if (el.innerHTML !== html) { const had = el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : null; el.innerHTML = html; if (had?.do) el.querySelector<HTMLElement>(`[data-do="${had.do}"][data-v="${had.v ?? ''}"]`)?.focus({ preventScroll: true }); }
  }

  // ---------- reckoning ----------
  reckoning(): void {
    this.playing = false; const g = this.game, row = g.current, r = row.resolution, w = row.winter.peak, o = row.without.peak;
    this.setLayerQuiet(); this.screen('reckoning'); this.bar(); this.wind.set(0.15);
    const worst = [...DISTRICT_IDS].sort((a, b) => w.exposedBy[b] / DISTRICTS[b].people - w.exposedBy[a] / DISTRICTS[a].people)[0];
    const share = w.exposedBy[worst] / DISTRICTS[worst].people;
    const cmp = (label: string, a: number, b: number, f: (n: number) => string): string => { const m = Math.max(a, b, 1); return `<div class="cmp"><span>${label}</span><div><i style="width:${(a / m * 100).toFixed(1)}%"></i><b>${f(a)}</b></div><div class="wo"><i style="width:${(b / m * 100).toFixed(1)}%"></i><b>${f(b)}</b></div></div>`; };
    $('#panel').innerHTML = `<h2>${row.passed ? 'What your package changed' : 'The council did not agree'}</h2>${row.passed ? '' : '<p>No package passed. The crisis met only what earlier rounds had built.</p>'}
      <section><h3>Haldersund, winter ${row.year}</h3><p class="key"><i></i>This winter <i class="wo"></i>Same winter with nothing funded</p>
        ${cmp('Most people without heat at once', w.exposed, o.exposed, people)}${cmp('Treated for cold and illness', w.treated, o.treated, people)}${cmp('Lives lost, model estimate', w.deaths, o.deaths, num)}
        <p>${share > 0.05 ? `<b>${DISTRICTS[worst].name} was left most exposed.</b> At the worst hour, ${Math.round(share * 100)}% of its residents had no heat.` : '<b>Every district came through.</b> At the worst hour, fewer than 1 in 20 residents were exposed anywhere.'}</p></section>
      <section><h3>The world tracks</h3><table><thead><tr><th></th><th>Before</th><th>Funded</th><th>Crisis</th>${r.cascades.length ? '<th>Knock-on</th>' : ''}<th>Now</th></tr></thead><tbody>${TRACKS.map((k) => `<tr class="${r.end[k] < (k === 'T' ? 4 : 3) && k !== 'C' ? 'low' : ''}"><th>${TRACK_NAMES[k]}</th><td>${r.before[k]}</td><td>${signed(r.afterActions[k] - r.before[k])}</td><td>${signed(r.afterCrisis[k] - r.afterActions[k])}</td>${r.cascades.length ? `<td>${signed(r.end[k] - r.afterCrisis[k])}</td>` : ''}<td><b>${r.end[k]}</b></td></tr>`).join('')}</tbody></table>
        ${r.cascades.length ? `<p>${r.cascades.map((k) => TRACK_NAMES[k]).join(' and ')} fell to 2 or less, and trust fell with ${r.cascades.length > 1 ? 'them' : 'it'}.</p>` : ''}${r.transitionHelped ? '<p>Earlier transition work reduced the food loss by 1.</p>' : ''}</section>
      ${row.items.length ? `<section><h3>Promised and delivered</h3><ul class="deliver">${row.items.map((i) => `<li><b>${action(i.id).name}</b><span>${i.promised}</span><span>${i.delivered}</span></li>`).join('')}</ul></section>` : ''}
      <div class="row"><button class="go" data-do="next">${g.round === 4 ? 'See the world you left' : `Go to ${YEARS[(g.round + 1) as Round]}`}</button><span>${row.carry ? `${row.carry} tokens carry over` : g.round < 4 ? 'No tokens carry over' : ''}</span></div>`;
  }
  private setLayerQuiet(): void { this.layer = 'ground'; document.body.dataset.layer = 'ground'; this.stage.city?.setLayer('ground'); this.district = null; $('#marks').classList.remove('wait'); void this.stage.overview(1.4); }

  // ---------- ending ----------
  ending(): void {
    const g = this.game, e = g.ending, h = g.hindsight(), m = g.mandates(); this.screen('ending'); this.bar(); this.wind.set(0);
    this.stage.globe.hot.clear(); void this.stage.toGlobe(-28, 34, 4.4, 2.6);
    const head = { resilient: ['Resilient cooperation', 'Essential systems still work and the council can still act together. Each crisis still did harm on the way here.'], fragile: ['Fragile survival', 'Services or cooperation remain severely strained. The next failure is close.'], breakdown: ['System breakdown', 'At least one essential system has failed. Recovery is possible, with fewer ways to reach it.'] }[e];
    const end = (t: Tracks): string => TRACKS.map((k) => `<td>${t[k]}</td>`).join('');
    const names = { resilient: 'Resilient', fragile: 'Fragile', breakdown: 'Breakdown' };
    const piv = h.pivotal;
    $('#panel').innerHTML = `<h2>${head[0]}</h2><p class="lead">${head[1]}</p>
      <section><h3>What you chose</h3><ol class="ledger">${g.ledger.map((l) => `<li><b>${l.year}</b><span>${l.package.length ? l.package.map((i) => action(i).name).join(', ') : 'Nothing passed'}</span><small>${l.votes.filter((v) => v.yes).length} of 6 votes${l.promise ? `. Promise to ${role(l.promise.to).short} ${l.promise.kept ? 'kept' : 'broken'}` : ''}</small></li>`).join('')}</ol></section>
      <section><h3>What you overlooked</h3>${h.overlooked.length ? `<ul>${h.overlooked.map((o) => `<li>${o}</li>`).join('')}</ul>` : '<p>Every major gap was addressed at least once. Ask who was reached late.</p>'}</section>
      <section><h3>Who paid for it</h3><p>Over four winters, <b>${DISTRICTS[h.leftOut].name}</b> spent the most time without heat. The model counts ${num(g.legacy.deaths)} lives lost to cold in Haldersund. With no council action it counts ${num(h.idle.deaths)}.</p></section>
      <section><h3>The same decisions, other histories</h3><div class="scroll"><table><thead><tr><th></th>${TRACKS.map((k) => `<th>${TRACK_NAMES[k] === 'Human security' ? 'Human' : TRACK_NAMES[k]}</th>`).join('')}<th>Ending</th></tr></thead><tbody>
        <tr class="you"><th>Your history</th>${end(g.tracks)}<td>${names[e]}</td></tr>
        <tr><th>If ${g.branch === 'A' ? 'collapse had begun' : 'weakening had only persisted'}</th>${end(h.otherBranch.tracks)}<td>${names[h.otherBranch.ending]}</td></tr>
        ${piv ? `<tr><th>Without your ${YEARS[piv.round]} package</th>${end(piv.without.tracks)}<td>${names[piv.without.ending]}</td></tr>` : ''}
        <tr><th>If the council never acted</th>${end(h.idle.tracks)}<td>${names[h.idle.ending]}</td></tr></tbody></table></div>
        ${piv ? `<p>${YEARS[piv.round]} was the round that mattered most. Taking that package away changes the ending more than any other.</p>` : ''}</section>
      <section><h3>Mandates met: ${m.filter((x) => x.met).length} of 6</h3><ul class="mandates">${m.map((x) => `<li class="${x.met ? 'met' : ''}"><b>${role(x.id).short}</b> ${x.met ? 'Met' : 'Missed'}</li>`).join('')}</ul></section>
      <div class="row"><button class="go" data-do="seats">Play another seat</button><button class="alt" data-do="title">Back to the start</button></div>`;
  }

  private about(): void {
    const d = $<HTMLDialogElement>('#about');
    d.innerHTML = `<h2 tabindex="-1" autofocus>About this prototype</h2>
      <h3>Running now</h3><ul><li>The v0.1 kit rules: four rounds, six seats, ten actions, voting, crises and both futures.</li><li>One city stepped hour by hour through the full cold-to-confidence chain, driven by the council's choices.</li><li>Three layers of information over the same winter: ground, record and news.</li><li>Hindsight that re-runs your decisions under other conditions.</li></ul>
      <h3>Not built yet</h3><ul><li>Delegates and news outlets follow written rules. They are not generative AI.</li><li>One player at a time. Shared worlds and more cities come later.</li></ul>
      <h3>What is invented</h3><p>Dates, costs, losses, the city, its people and every constant in its model are teaching values. The strength of the ocean circulation is a scenario input, not a calculation. Current paths are schematic and ocean depth is exaggerated about 100 times.</p>
      <h3>Sources</h3><p>Rules and roles: Current Shift playtest kit v0.1, which adapts exercise ideas from Gaming Overshoot and Designing Games for Overshoot (Laybourn, Jonusas and co-authors, 2026), both licensed CC BY-NC 4.0. No endorsement is implied. Coastlines: Natural Earth.</p>
      <div class="row"><button class="go" data-do="close">Close</button></div>`;
    d.showModal(); $('#about').scrollTop = 0;
  }
}
export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
