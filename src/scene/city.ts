/**
 * Haldersund as a model. Every light, queue and sail here is read from the
 * simulated winter at the current hour; nothing is animated for effect alone.
 */
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { DISTRICTS, DISTRICT_IDS, HOURS } from '../sim/city.ts';
import type { DistrictId, Winter } from '../sim/city.ts';
import { recordedPower, storyPower, sum } from '../sim/layers.ts';
import type { Layer } from '../sim/layers.ts';

const COAST: [number, number][] = [[-112, -92], [112, -92], [112, 51], [48, 51], [46, 41], [20, 41], [16, 25], [-20, 23], [-28, 7], [-62, 3], [-71, -14], [-112, -19]];
export const SPOTS: Record<DistrictId, { label: THREE.Vector3; street: { eye: THREE.Vector3; look: THREE.Vector3 } }> = {
  quay: { label: new THREE.Vector3(-46, 15, -14), street: { eye: new THREE.Vector3(-66, 13, 30), look: new THREE.Vector3(-46, 4, -8) } },
  mid: { label: new THREE.Vector3(2, 47, -14), street: { eye: new THREE.Vector3(-20, 15, 58), look: new THREE.Vector3(0, 11, 2) } },
  kiln: { label: new THREE.Vector3(66, 25, -16), street: { eye: new THREE.Vector3(36, 11, 40), look: new THREE.Vector3(60, 5, 14) } },
  flats: { label: new THREE.Vector3(76, 15, 38), street: { eye: new THREE.Vector3(58, 9.5, 73), look: new THREE.Vector3(75, 3, 42) } },
};

let seed = 20350101;
const rnd = (): number => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)];

interface Block { x: number; z: number; y?: number; w: number; h: number; d: number; turn?: number; colour: string; district: DistrictId; vital?: boolean; roof?: 'gable'; glow?: number }

const inCoast = (x: number, z: number, pad = 0): boolean => {
  const test = (px: number, pz: number): boolean => {
    let inside = false;
    for (let i = 0, j = COAST.length - 1; i < COAST.length; j = i++) {
      const [xi, zi] = COAST[i], [xj, zj] = COAST[j];
      if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };
  return pad === 0 ? test(x, z) : [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([a, b]) => test(x + a * pad, z + b * pad));
};

function layout(): Block[] {
  const out: Block[] = [];
  const wood = ['#a5402f', '#c98a35', '#d9d5c8', '#3f6b70', '#8f3b33', '#b9b2a2', '#6b7f73'];
  for (let z = -44; z < 2; z += 9.2) for (let x = -70; x < -25; x += 6.6) {
    if (rnd() < 0.08 || !inCoast(x, z, 4)) continue;
    out.push({ x: x + rnd() * 0.8, z: z + rnd() * 1.4, w: 4.6 + rnd(), h: 4.2 + rnd() * 2.4, d: 5.8 + rnd() * 1.2, colour: pick(wood), district: 'quay', roof: 'gable' });
  }
  out.push({ x: -8, z: 9, w: 4.8, h: 12, d: 10, colour: '#e4ebeb', district: 'mid', vital: true }, { x: -8, z: 9, w: 11, h: 8.6, d: 4.8, colour: '#e4ebeb', district: 'mid', vital: true });
  const stone = ['#8f9694', '#a89f90', '#76838a', '#b4ada0', '#667176'];
  for (let z = -56; z < 18; z += 13) for (let x = -20; x < 28; x += 12) {
    if (!inCoast(x, z, 6) || (Math.abs(x - 4) < 6 && Math.abs(z + 4) < 6) || (Math.abs(x + 8) < 2 && Math.abs(z - 9) < 2)) continue;
    const c = Math.exp(-((x - 4) ** 2 + (z + 18) ** 2) / 700);
    const n = c > 0.6 ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const w = n === 1 ? 8 + rnd() * 1.6 : 4.4, h = 7 + c * 25 * (0.6 + rnd() * 0.55) + rnd() * 4;
      const bx = x + (n === 2 ? (i - 0.5) * 5 : 0), col = pick(stone);
      out.push({ x: bx, z, w, h, d: 8 + rnd() * 1.6, colour: col, district: 'mid' });
      if (h > 21) out.push({ x: bx, z, y: h, w: w * 0.62, h: h * 0.24, d: 5.2, colour: col, district: 'mid' });
    }
  }
  const brick = ['#9a5a48', '#a96e58', '#8a5f56', '#b08a70', '#947061'];
  for (let z = -56; z < 24; z += 10.4) for (let x = 38; x < 104; x += 17) {
    if (rnd() < 0.04 || (x > 82 && z < -30)) continue;
    const h = 8.5 + Math.floor(rnd() * 4) * 1.6;
    out.push({ x: x + rnd() * 1.4, z, w: 14.4, h, d: 4.6, colour: pick(brick), district: 'kiln' });
    if (rnd() < 0.55) out.push({ x: x - 5.2, z: z + 4, w: 4, h: h - 1.6, d: 4, colour: pick(brick), district: 'kiln' });
  }
  const tin = ['#93592f', '#39616b', '#a8aca6', '#7a3a2e', '#5b6b6c', '#b39a63'];
  for (let z = 27.5; z < 45; z += 5.4) for (let x = 50; x < 109; x += 6.7) {
    if (rnd() < 0.1 || !inCoast(x, z, 2)) continue;
    const levels = 1 + Math.floor(rnd() * 2.7);
    for (let l = 0; l < levels; l++) out.push({ x: x + (rnd() - 0.5) * 0.9, z: z + (rnd() - 0.5) * 0.4, y: l * 2.3, w: 5.6, h: 2.25, d: 2.5, colour: pick(tin), district: 'flats' });
  }
  return out;
}

const WINDOWS_V = `attribute vec3 aDim; attribute vec2 aInfo; varying vec3 vL; flat varying vec3 vNo; flat varying vec2 vInfo; flat varying vec3 vDim;\n`;
const WINDOWS_F = `
  varying vec3 vL; flat varying vec3 vNo; flat varying vec2 vInfo; flat varying vec3 vDim;
  uniform float uPower[5]; uniform float uCold[5]; uniform float uKnown[5]; uniform float uLayer; uniform float uSnow; uniform float uFocus; uniform float uTime;
  float hs(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }\n`;

function material(uniforms: Record<string, { value: unknown }>): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = WINDOWS_V + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vL=position*aDim; vNo=normal; vInfo=aInfo; vDim=aDim;`);
    s.fragmentShader = WINDOWS_F + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        int di=int(vInfo.x+.5); float pw=uPower[di], cd=uCold[di], kn=uKnown[di];
        float record=step(.5,uLayer)*step(uLayer,1.5);
        bool wall=abs(vNo.y)<.35;
        vec2 q=vec2(abs(vNo.x)>abs(vNo.z)?vL.z+vDim.z*.5:vL.x+vDim.x*.5, vL.y);
        vec2 cell=vec2(1.32,1.6); vec2 id=floor(q/cell), f=fract(q/cell);
        float span=abs(vNo.x)>abs(vNo.z)?vDim.z:vDim.x;
        float inside=step(.25,q.x)*step(q.x,span-.25)*step(q.y,vDim.y-.45);
        vec2 px=fwidth(q)/cell;
        float win=smoothstep(.26-px.x,.26+px.x,f.x)*smoothstep(.74+px.x,.74-px.x,f.x)*smoothstep(.28-px.y,.28+px.y,f.y)*smoothstep(.76+px.y,.76-px.y,f.y);
        float blur=smoothstep(.3,.8,max(px.x,px.y)); win=mix(win,.23,blur)*inside*(wall?1.:0.);
        float face=abs(vNo.x)>abs(vNo.z)?1.+sign(vNo.x):4.+sign(vNo.z);
        float r1=hs(id+vInfo.y*91.7+face*17.), rb=hs(vec2(vInfo.y*13.1,3.7));
        float fed=smoothstep(rb*.8+r1*.2-.03,rb*.8+r1*.2+.03,pw*1.04);
        float lit=mix(step(r1,.66),.66,blur)*fed;
        if(!wall) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.90,.95,.98),uSnow);
        else diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.9,.95,1.),uSnow*.55*smoothstep(1.1,.0,vL.y+hs(id)*.5));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.09,.12),win*(1.-lit)*.85);
        // Homes that have lost their heat frost over.
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.66,.76),(wall?1.:0.)*cd*(1.-fed)*.55);
        if(record>.5){ float pl=wall?.72:.86; diffuseColor.rgb=vec3(pl)*vec3(.93,.98,1.); 
          float hatch=step(.5,fract((vL.x+vL.y+vL.z)*.55)); if(kn<.5) diffuseColor.rgb=mix(vec3(.10,.24,.29),vec3(.17,.35,.41),hatch); }
      `)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if(record<.5){ vec3 warm=mix(vec3(1.,.42,.12),vec3(1.,.66,.32),hs(id+face)); totalEmissiveRadiance+=warm*win*lit*(uLayer>1.5?1.5:1.15)*(.55+.7*r1); }
        else { totalEmissiveRadiance+=kn<.5?vec3(0.):mix(vec3(.95,.18,.02),vec3(.03,.10,.12),smoothstep(.35,1.,pw))*.55; }
      `);
  };
  return m;
}

function gable(): THREE.BufferGeometry {
  const s = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0.5, 0.62), new THREE.Vector2(0, 1), new THREE.Vector2(-0.5, 0.62)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.translate(0, 0, -0.5); g.computeVertexNormals(); return g;
}

const MAX_PEOPLE = 620;

export class City {
  scene = new THREE.Scene();
  private winter: Winter | null = null;
  private hour = 0;
  private layer: Layer = 'ground';
  private power = { value: [1, 1, 1, 1, 1] }; private cold = { value: [0, 0, 0, 0, 0] }; private known = { value: [1, 1, 1, 1, 1] };
  private uLayer = { value: 0 }; private snow = { value: 0.55 }; private time = { value: 0 };
  private lamps!: THREE.Points; private flakes!: THREE.Points; private flakeAmount = { value: 0.3 };
  private halls: { group: THREE.Group; glow: THREE.MeshStandardMaterial; light: THREE.PointLight }[] = [];
  private stalls: THREE.Group[] = [];
  private turbines: { group: THREE.Group; rotor: THREE.Object3D }[] = [];
  private queue!: THREE.InstancedMesh; private crowd!: THREE.InstancedMesh; private walkers!: THREE.InstancedMesh;
  private steam: THREE.Sprite[] = [];
  private fires: { group: THREE.Group; light: THREE.PointLight; flame: THREE.Mesh }[] = [];
  private neighbours!: THREE.InstancedMesh;
  private hemi = new THREE.HemisphereLight('#7fb0c4', '#33454c', 1.6);
  private moon = new THREE.DirectionalLight('#a9cfe2', 2);
  private seaTint = { value: new THREE.Color('#0a2f3b') };
  picks: THREE.Mesh[] = [];

  constructor() {
    const s = this.scene;
    s.background = new THREE.Color('#123f4c'); s.fog = new THREE.Fog('#123f4c', 240, 500);
    this.moon.position.set(-70, 95, 60); this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048); this.moon.shadow.bias = -0.0006; this.moon.shadow.normalBias = 0.25;
    Object.assign(this.moon.shadow.camera, { left: -125, right: 125, top: 110, bottom: -110, near: 10, far: 260 });
    s.add(this.hemi, this.moon);
    this.buildLand(); this.buildSea(); this.buildBlocks(); this.buildLandmarks(); this.buildPeople(); this.buildWeather(); this.buildPicks();
  }

  private buildLand(): void {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 2048;
    const g = c.getContext('2d')!; const X = (x: number): number => (x + 120) / 240 * 2048, Z = (z: number): number => (z + 120) / 240 * 2048, S = 2048 / 240;
    g.fillStyle = '#b9c9cd'; g.fillRect(0, 0, 2048, 2048);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '120,146,154'},${rnd() * 0.10})`; const r = 6 + rnd() * 40; g.beginPath(); g.ellipse(rnd() * 2048, rnd() * 2048, r, r * 0.5, rnd() * 3, 0, 7); g.fill(); }
    const road = (pts: [number, number][], w: number, col = '#5e757d'): void => { g.strokeStyle = col; g.lineWidth = w * S; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.stroke(); };
    for (let z = -51.5; z < 24; z += 10.4) road([[30, z + 0.6], [108, z + 0.6]], 1.8);
    for (let z = -49; z < 20; z += 13) road([[-25, z], [31, z]], 2.4);
    for (let x = -14; x < 30; x += 12) road([[x, -60], [x, 17]], 2.2);
    for (let z = -39.4; z < 0; z += 9.2) road([[-72, z + 0.6], [-25, z + 0.6]], 1.6);
    for (const x of [29.2, 47, 64, 81, 106]) road([[x, -64], [x, 25]], 2);
    road([[-110, -48], [-25, -50], [29, -58], [110, -62]], 4.2, '#4d646c');
    road([[-66, -4], [-28, 3], [-19, 19], [16, 21], [24, 25], [108, 25]], 3.4, '#4d646c');
    g.fillStyle = '#d5e0e2'; g.beginPath(); g.ellipse(X(4), Z(-4), 7.5 * S, 6.5 * S, 0, 0, 7); g.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const shape = new THREE.Shape(COAST.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 5, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2); geo.translate(0, -5, 0);
    const uv = geo.attributes.uv, p = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + 120) / 240, 1 - (p.getZ(i) + 120) / 240);
    const land = new THREE.Mesh(geo, [new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }), new THREE.MeshStandardMaterial({ color: '#54646a', roughness: 1 })]);
    land.receiveShadow = true; this.scene.add(land);
    // Snowy hills close the view to the north.
    const hg = new THREE.PlaneGeometry(420, 120, 120, 34); hg.rotateX(-Math.PI / 2);
    const hp = hg.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      const x = hp.getX(i), z = hp.getZ(i), t = THREE.MathUtils.smoothstep(-z, -56, 30);
      const y = t * (15 + 13 * Math.sin(x * 0.031 + 1) + 9 * Math.sin(x * 0.083 + z * 0.05) + 3.2 * Math.sin(x * 0.21 + z * 0.17));
      hp.setY(i, y - 0.6);
    }
    hg.computeVertexNormals();
    const hills = new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ color: '#aebfc5', roughness: 1, flatShading: true })); hills.position.z = -124; this.scene.add(hills);
    const pine = new THREE.InstancedMesh(new THREE.ConeGeometry(1.1, 4.4, 6), new THREE.MeshStandardMaterial({ color: '#35565a', roughness: 1, flatShading: true }), 420);
    const o = new THREE.Object3D();
    for (let i = 0; i < 420; i++) {
      const x = -110 + rnd() * 220, z = -66 - rnd() * 22; o.position.set(x, 1.8, z); o.scale.setScalar(0.6 + rnd() * 0.8); o.updateMatrix(); pine.setMatrixAt(i, o.matrix);
    }
    this.scene.add(pine);
  }

  private buildSea(): void {
    const sea = new Reflector(new THREE.PlaneGeometry(700, 500), { textureWidth: 1024, textureHeight: 640, clipBias: 0.002, multisample: 0, shader: {
      name: 'Harbour', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; void main(){ vUv=textureMatrix*vec4(position,1.); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime,uIce; uniform vec3 uTint,uFog; varying vec4 vUv; varying vec3 vW;
        float n(vec2 p){ return sin(p.x*1.3+uTime*.9)*.5+sin(p.y*2.1-uTime*1.1+p.x*.4)*.5; }
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 uv=vUv.xy/vUv.w; float d=distance(cameraPosition,vW);
          vec2 w=vec2(n(vW.xz*1.1),n(vW.zx*.8+4.))*.0045; 
          vec3 r=vec3(0.); for(int i=0;i<5;i++){ r+=texture2D(tDiffuse,uv+w*vec2(1.,2.2)*(1.+float(i)*.9)).rgb; } r/=5.;
          float f=.38+.5*pow(1.-clamp((cameraPosition.y-vW.y)/d,0.,1.),2.);
          vec3 c=uTint*.6+r*f;
          float floe=smoothstep(.70,.73,vn(vW.xz*.24)*.8+.34*vn(vW.xz*.9)-.5*(1.-uIce));
          c=mix(c,vec3(.36,.47,.52)+r*.12,floe*.75);
          c=mix(c,uFog,smoothstep(240.,480.,d));
          gl_FragColor=vec4(c,1.); }` } });
    const u = (sea.material as THREE.ShaderMaterial).uniforms;
    u.uTime = this.time; u.uTint = this.seaTint; u.uIce = this.snow; u.uFog = { value: new THREE.Color('#123f4c') };
    sea.rotation.x = -Math.PI / 2; sea.position.set(0, -1.7, 120); this.scene.add(sea);
  }

  private instanced(geo: THREE.BufferGeometry, blocks: Block[], mat: THREE.Material): void {
    const g = geo.clone(), dim = new Float32Array(blocks.length * 3), info = new Float32Array(blocks.length * 2);
    const m = new THREE.InstancedMesh(g, mat, blocks.length), o = new THREE.Object3D(), c = new THREE.Color();
    blocks.forEach((b, i) => {
      o.position.set(b.x, b.y ?? 0, b.z); o.rotation.y = b.turn ?? 0; o.scale.set(b.w, b.h, b.d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(b.colour));
      dim.set([b.w, b.h, b.d], i * 3); info.set([b.vital ? 4 : DISTRICT_IDS.indexOf(b.district), rnd()], i * 2);
    });
    g.setAttribute('aDim', new THREE.InstancedBufferAttribute(dim, 3)); g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 2));
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m);
  }

  private buildBlocks(): void {
    const mat = material({ uPower: this.power, uCold: this.cold, uKnown: this.known, uLayer: this.uLayer, uSnow: this.snow, uTime: this.time, uFocus: { value: 0 } });
    const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
    const all = layout();
    this.instanced(box, all.filter((b) => !b.roof), mat); this.instanced(gable(), all.filter((b) => b.roof), mat);
    // Street lamps follow their district's supply.
    const pts: number[] = [], ds: number[] = [];
    const lamp = (x: number, z: number, d: DistrictId): void => { if (inCoast(x, z, 0)) { pts.push(x, 2.6, z); ds.push(DISTRICT_IDS.indexOf(d)); } };
    for (let z = -51; z < 24; z += 10.4) for (let x = 34; x < 106; x += 8.5) lamp(x, z + 1.4, 'kiln');
    for (let z = -49; z < 20; z += 13) for (let x = -22; x < 30; x += 6) lamp(x, z + 1.2, 'mid');
    for (let z = -39; z < 0; z += 9.2) for (let x = -70; x < -26; x += 8) lamp(x, z + 1, 'quay');
    for (let x = 50; x < 108; x += 9) { lamp(x, 25.4, 'flats'); lamp(x, 46.6, 'flats'); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(ds, 1));
    this.lamps = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPower: this.power, uLayer: this.uLayer },
      vertexShader: `attribute float aD; uniform float uPower[5]; uniform float uLayer; varying float vO; void main(){ vO=smoothstep(.35,.95,uPower[int(aD+.5)])*(abs(uLayer-1.)<.5?0.:1.); vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=clamp(1500./-m.z,3.,60.); }`,
      fragmentShader: `varying float vO; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=exp(-d*d*5.)*.45+smoothstep(.22,.05,d)*1.6; if(d>1.) discard; gl_FragColor=vec4(vec3(1.,.72,.40)*a*vO,a*vO); }` }));
    this.lamps.frustumCulled = false; this.scene.add(this.lamps);
  }

  private buildLandmarks(): void {
    const std = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...o });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, into: THREE.Object3D = this.scene): THREE.Mesh => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y + h / 2, z); b.castShadow = b.receiveShadow = true; into.add(b); return b; };
    // Hospital: keeps its power until last.
    const sign = std('#0d5c78', { emissive: '#3fc3ea', emissiveIntensity: 1.5 });
    box(0.7, 3.2, 0.5, -9.2, 12.2, 13.6, sign); box(0.7, 3.2, 0.5, -6.8, 12.2, 13.6, sign); box(2.4, 0.7, 0.5, -8, 13.4, 13.6, sign);
    // Power station.
    const steel = std('#7f8f94'), pale = std('#aebbbd');
    box(20, 11, 12, 95, 0, -46, steel); box(9, 16, 10, 87, 0, -58, pale);
    for (const x of [90, 100]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.1, 30, 20), pale); c.position.set(x, 15, -47); c.castShadow = true; this.scene.add(c);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.62, 2.4, 20), std('#e5531e')); band.position.set(x, 26.5, -47); this.scene.add(band); }
    const puff = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; const r = g.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, 'rgba(220,235,240,.7)'); r.addColorStop(1, 'rgba(220,235,240,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    for (let i = 0; i < 16; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false })); this.steam.push(s); this.scene.add(s); }
    // Cranes and a ship at the working quay.
    const orange = std('#c94a1c');
    for (const x of [24, 38]) { const g = new THREE.Group(); for (const dx of [-2, 2]) for (const dz of [-1.6, 1.6]) box(0.6, 13, 0.6, dx, 0, dz, orange, g); box(5, 1.4, 4.4, 0, 12, 0, orange, g); box(1.2, 1, 24, 0, 13.4, 5, orange, g); box(0.8, 6, 0.8, 0, 13, -1, orange, g); g.scale.setScalar(0.72); g.position.set(x - 2, 0, 37); this.scene.add(g); }
    const hull = new THREE.Group(); box(30, 4.4, 7, 0, -1.2, 0, std('#26363b'), hull); box(30, 0.7, 7.2, 0, 3, 0, std('#b5431b'), hull); box(4, 6.5, 6, -12, 3.6, 0, std('#d3dcdc', { emissive: '#ffcf8a', emissiveIntensity: 0.18 }), hull);
    ['#39616b', '#93592f', '#a8aca6', '#7a3a2e'].forEach((c, i) => box(4.6, 2.3 * (1 + (i % 2)), 5, -5.5 + i * 5.1, 3.7, 0, std(c), hull)); hull.position.set(30, -1, 52); this.scene.add(hull);
    // Offshore wind: two at the start, five more for each round of Clean power.
    for (let i = 0; i < 22; i++) {
      const g = new THREE.Group(), tower = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.6, 20, 10), std('#e4eced')); tower.position.y = 10; g.add(tower);
      const rotor = new THREE.Group(); for (let b = 0; b < 3; b++) { const blade = new THREE.Mesh(new THREE.BoxGeometry(0.5, 9, 0.14), std('#f0f5f5')); blade.geometry.translate(0, 4.7, 0); blade.rotation.z = b * Math.PI * 2 / 3; rotor.add(blade); }
      rotor.position.set(0, 20, 0.9); rotor.rotation.z = i; g.add(rotor);
      const row = Math.floor(i / 6); g.position.set(-104 + (i % 6) * 13 + row * 5, -1.6, 14 + row * 14 - (i % 6) * 1.2); g.visible = false; this.turbines.push({ group: g, rotor }); this.scene.add(g);
    }
    // Warm halls and neighbourhood kitchens.
    for (const [x, z] of [[55.5, 24], [89, -4], [4, -4], [106, 48.2], [-34, 8.5]] as const) {
      const g = new THREE.Group(), glow = std('#f2b27a', { emissive: '#ff8a3c', emissiveIntensity: 1.1, side: THREE.DoubleSide });
      const tent = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 9, 24, 1, false, 0, Math.PI), glow); tent.rotation.z = Math.PI / 2; tent.rotation.y = 0; g.add(tent);
      box(1.7, 2, 0.4, 0, 0, 3.1, std('#fff1d8', { emissive: '#ffd59a', emissiveIntensity: 2.2 }), g);
      const light = new THREE.PointLight('#ff9a4d', 0, 26, 1.6); light.position.set(x, 4.5, z); this.scene.add(light);
      g.position.set(x, 0, z); g.visible = false; this.halls.push({ group: g, glow, light }); this.scene.add(g);
    }
    for (const [x, z] of [[70, 25.2], [84, 25.2], [98, 25.2], [47, 6], [64, -14], [81, -25]] as const) {
      const g = new THREE.Group(); box(2.6, 0.3, 1.8, 0, 2.1, 0, std('#e5531e'), g); box(2.2, 1.1, 1.2, 0, 0, 0, std('#f0d9b4', { emissive: '#ffb45e', emissiveIntensity: 1.3 }), g);
      g.position.set(x, 0, z); g.visible = false; this.stalls.push(g); this.scene.add(g);
    }
  }

  private buildPeople(): void {
    const body = new THREE.CapsuleGeometry(0.24, 0.62, 3, 8); body.translate(0, 0.56, 0);
    const coats = ['#27343a', '#7c3b2a', '#c8a15a', '#3d5f66', '#8f9a9c', '#4a3f3a', '#b9572e'], c = new THREE.Color(), o = new THREE.Object3D();
    const make = (n: number, place: (i: number) => [number, number]): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ roughness: 1 }), n);
      for (let i = 0; i < n; i++) { const [x, z] = place(i); o.position.set(x, 0, z); o.scale.setScalar(0.85 + rnd() * 0.3); o.rotation.y = rnd() * 6; o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(pick(coats))); }
      m.count = 0; m.castShadow = true; m.frustumCulled = false; this.scene.add(m); return m; };
    const doors: [number, number][] = [[55.5, 27.4], [89, -0.6], [4, -0.6], [88, 49.4], [-34, 12]];
    const barrels: [number, number][] = [[59, 48.6], [70, 48.4], [82, 48.7], [95, 48.5]];
    for (const [x, z] of barrels) {
      const g = new THREE.Group(), drum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.95, 12), new THREE.MeshStandardMaterial({ color: '#3a2a24', roughness: 1 })); drum.position.y = 0.48; g.add(drum);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.1, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.15, 0.25) })); flame.position.y = 1.4; g.add(flame);
      const light = new THREE.PointLight('#ff7a2e', 0, 17, 1.7); light.position.set(x, 2.2, z); this.scene.add(light);
      g.position.set(x, 0, z); g.visible = false; this.fires.push({ group: g, light, flame }); this.scene.add(g);
    }
    this.neighbours = make(56, (i) => { const [x, z] = barrels[i % 4], a = i * 0.47 + rnd() * 0.3, r = 1.35 + rnd() * 1.0; return [x + Math.cos(a) * r * 1.3, z + Math.sin(a) * r * 0.85]; });
    this.queue = make(MAX_PEOPLE, (i) => { const [x, z] = doors[i % 5], k = Math.floor(i / 5); return [x + 0.8 + (k % 42) * 0.62 + rnd() * 0.25, z + 0.4 + Math.floor(k / 42) * 1.1 + rnd() * 0.5]; });
    this.crowd = make(260, () => { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 6; return [4 + Math.cos(a) * r, 8.5 + Math.sin(a) * r * 0.75]; });
    this.walkers = make(180, () => { const lane = pick([-40.5, -30.1, -9.3, 1.1, 11.5, 25]); return [32 + rnd() * 72, lane + (rnd() - 0.5) * 1.6]; });
  }

  private buildWeather(): void {
    const n = 5200, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) p.set([rnd(), rnd(), rnd()], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.flakes = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: this.time, uAmount: this.flakeAmount },
      vertexShader: `uniform float uTime,uAmount; varying float vA; void main(){ vec3 box=vec3(170.,80.,150.); vec3 p=position*box; p.y-=uTime*(5.+position.x*4.); p.x+=uTime*(3.+7.*uAmount)+sin(uTime*.7+position.z*40.)*1.2; p.z+=uTime*2.;
        vec3 o=cameraPosition+normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]))*-60.; p=mod(p-o+box*.5,box)+o-box*.5; vec4 m=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=clamp(130./-m.z,1.,6.); vA=step(position.y*.999,uAmount)*smoothstep(1.,6.,-m.z)*step(0.,p.y+1.); }`,
      fragmentShader: `varying float vA; void main(){ float d=length(gl_PointCoord-.5); if(d>.5||vA<.01) discard; gl_FragColor=vec4(vec3(.86,.94,.97),vA*.6*smoothstep(.5,.1,d)); }` }));
    this.flakes.frustumCulled = false; this.scene.add(this.flakes);
  }

  private buildPicks(): void {
    for (const [d, x, z, w, l] of [['quay', -48, -20, 48, 50], ['mid', 4, -20, 54, 78], ['kiln', 70, -18, 78, 82], ['flats', 79, 36, 62, 20]] as [DistrictId, number, number, number, number][]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 14, l), new THREE.MeshBasicMaterial({ visible: false })); m.position.set(x, 7, z); m.userData.district = d; this.picks.push(m); this.scene.add(m);
    }
  }

  setWinter(w: Winter): void {
    this.winter = w; this.turbines.forEach((t, i) => { t.group.visible = i < w.turbines; });
    this.setHour(0); this.power.value = [...DISTRICT_IDS.map((d) => w.served[d][0]), 1];
  }
  setHour(h: number): void { this.hour = Math.max(0, Math.min(HOURS - 1, h)); }
  setLayer(l: Layer): void { this.layer = l; }

  update(dt: number): void {
    this.time.value += dt;
    const w = this.winter; if (!w) return;
    const h = Math.floor(this.hour), k = 1 - Math.exp(-dt * 7), story = this.layer === 'story';
    this.uLayer.value = this.layer === 'ground' ? 0 : this.layer === 'record' ? 1 : 2;
    DISTRICT_IDS.forEach((d, i) => {
      const rec = recordedPower(w, d, h);
      const p = story ? storyPower(w, d, h) : this.layer === 'record' ? rec ?? 0 : w.served[d][h];
      this.power.value[i] += (p - this.power.value[i]) * k;
      const c = story ? 0 : w.cold[d][h] / DISTRICTS[d].people; this.cold.value[i] += (c - this.cold.value[i]) * k;
      this.known.value[i] = rec === null ? 0 : 1;
    });
    const chill = THREE.MathUtils.clamp(-w.outdoor[h] / 22, 0, 1);
    this.snow.value += (0.45 + chill * 0.5 - this.snow.value) * k * 0.4;
    this.flakeAmount.value += ((story ? 0.12 : 0.1 + chill * 0.85) - this.flakeAmount.value) * k * 0.4;
    const record = this.layer === 'record';
    this.moon.intensity += ((record ? 2.7 : 2.0 - chill * 0.4) - this.moon.intensity) * k;
    this.hemi.intensity += ((record ? 2.2 : 1.65 - chill * 0.35) - this.hemi.intensity) * k;
    this.flakes.visible = !record;

    const claimHalls = story && w.hallPlaces === 0 && w.exposed.flats[h] + w.exposed.kiln[h] > 3000;
    const open = h >= w.hallOpensHour, some = sum(w.sheltered, h);
    const count = w.hallPlaces >= 50_000 ? 5 : w.hallPlaces > 0 ? 2 : claimHalls ? 3 : 0;
    this.halls.forEach((x, i) => { const on = i < count; x.group.visible = on; const lit = open || story ? 1 : 0.02; x.glow.emissiveIntensity += (0.95 * lit - x.glow.emissiveIntensity) * k; x.light.intensity = on && !record ? 90 * lit : 0; });
    this.stalls.forEach((s, i) => { s.visible = i < w.kitchens && h > 72; });
    const cold = sum(w.cold, h);
    this.queue.count = story ? 0 : Math.min(MAX_PEOPLE, Math.round((open ? some / 170 : w.hallPlaces > 0 ? cold / 420 : 0)));
    this.walkers.count = Math.min(180, Math.round(24 + cold / 900));
    this.crowd.count = story ? 0 : Math.round(THREE.MathUtils.clamp((w.peak.confidenceStart - w.confidence[h] - 6) / 26, 0, 1) * 260);
    const gather = !story && w.exposed.flats[h] > 5_000;
    this.neighbours.count = gather ? 56 : 0;
    this.fires.forEach((f, i) => { f.group.visible = gather; const n = 0.85 + 0.15 * Math.sin(this.time.value * 9 + i * 2) + 0.08 * Math.sin(this.time.value * 23 + i); f.light.intensity = record || !gather ? 0 : 36 * n; f.flame.scale.set(n, 0.8 + n * 0.3, n); });
    const sway = Math.sin(this.time.value * 2) * 0.02; this.crowd.position.y = Math.abs(sway) * 2; this.walkers.position.x = Math.sin(this.time.value * 0.12) * 5;

    const output = Math.min(w.demand[h], w.supply[h]) / 800;
    this.turbines.forEach((t, i) => { t.rotor.rotation.z -= dt * (0.9 + chill * 0.9 + (i % 3) * 0.1); });
    this.steam.forEach((s, i) => { const t = (this.time.value * 0.09 + i / 16) % 1; s.position.set((i % 2 ? 90 : 100) + t * 20, 31 + t * 15, -47 + t * 5); s.scale.setScalar(3 + t * 14 * output); (s.material as THREE.SpriteMaterial).opacity = 0.42 * (1 - t) * Math.min(1, t * 8); });
  }
}
