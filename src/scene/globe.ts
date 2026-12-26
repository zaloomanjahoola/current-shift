/**
 * The Earth as a carved model: chalk land, a sea floor cut below it, and a
 * translucent ocean so the deep return current can be seen under the surface
 * one. Coastlines are Natural Earth (public domain). Vertical scale is
 * exaggerated about 100 times. Current paths are schematic.
 */
import * as THREE from 'three';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import landData from 'world-atlas/land-50m.json';

export type RegionId = 'europe' | 'america' | 'africa' | 'asia';
export const REGIONS: Record<RegionId, { name: string; lon: number; lat: number; about: string }> = {
  europe: { name: 'Haldersund', lon: 7.6, lat: 57.6, about: 'Northern Europe' },
  america: { name: 'Port of the north-east', lon: -74, lat: 40.6, about: 'North America' },
  africa: { name: 'Farming cooperatives', lon: -3, lat: 12, about: 'West Africa' },
  asia: { name: 'Monsoon farmland', lon: 79, lat: 22, about: 'South Asia' },
};

const FLOOR = 0.9;
export function at(lon: number, lat: number, r = 1): THREE.Vector3 {
  const a = THREE.MathUtils.degToRad(lon), b = THREE.MathUtils.degToRad(lat);
  return new THREE.Vector3(Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)).multiplyScalar(r);
}

const W = 4096, H = 2048;
function landCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff';
  const topo = landData as unknown as Topology<{ land: GeometryCollection }>;
  const f = feature(topo, topo.objects.land);
  g.beginPath();
  for (const { geometry } of f.features) {
    const polys = geometry.type === 'MultiPolygon' ? geometry.coordinates : geometry.type === 'Polygon' ? [geometry.coordinates] : [];
    for (const poly of polys) for (const ring of poly) {
      ring.forEach(([lon, lat], i) => {
        const x = (lon + 180) / 360 * W, y = (90 - lat) / 180 * H;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      });
      g.closePath();
    }
  }
  g.fill('evenodd');
  return c;
}
function shrink(src: HTMLCanvasElement, w: number, h: number): Uint8ClampedArray {
  let cur = src;
  while (cur.width > w) {
    const c = document.createElement('canvas'); c.width = Math.max(w, cur.width / 2); c.height = Math.max(h, cur.height / 2);
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingEnabled = true; g.drawImage(cur, 0, 0, c.width, c.height); cur = c;
  }
  return cur.getContext('2d')!.getImageData(0, 0, w, h).data;
}
const sampler = (d: Uint8ClampedArray, w: number, h: number) => (u: number, v: number): number => {
  const x = u * w - 0.5, y = Math.max(0, Math.min(h - 1.001, v * h - 0.5));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const p = (i: number, j: number): number => d[(Math.min(h - 1, j) * w + ((i % w) + w) % w) * 4] / 255;
  return (p(x0, y0) * (1 - fx) + p(x0 + 1, y0) * fx) * (1 - fy) + (p(x0, y0 + 1) * (1 - fx) + p(x0 + 1, y0 + 1) * fx) * fy;
};

const h3 = (x: number, y: number, z: number): number => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise(x: number, y: number, z: number): number {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const s = (t: number): number => t * t * (3 - 2 * t), fx = s(x - X), fy = s(y - Y), fz = s(z - Z);
  const l = (a: number, b: number, t: number): number => a + (b - a) * t;
  return l(l(l(h3(X, Y, Z), h3(X + 1, Y, Z), fx), l(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), fx), fy),
    l(l(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), fx), l(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), fx), fy), fz);
}
const RIDGE: [number, number][] = [[-18, 65], [-30, 59], [-35, 53], [-29, 45], [-28, 38], [-38, 30], [-45, 22], [-45, 12], [-32, 1], [-14, -8], [-14, -30], [-10, -46], [2, -54]];

type P = [lon: number, lat: number, r: number];
const TOP = 1.022, LOW = 0.945;
const STEM: P[] = [[16, -40, TOP], [2, -29, TOP], [-14, -16, TOP], [-30, -5, TOP], [-45, 4.5, TOP], [-58, 12, TOP], [-70, 15.5, TOP], [-80, 18.5, TOP], [-85.8, 21.8, TOP], [-83.5, 24.2, TOP], [-79.8, 26, TOP], [-79, 30.5, TOP], [-74, 35.5, TOP], [-64, 39, TOP], [-50, 42.5, TOP], [-39, 47.5, TOP]];
const NORDIC: P[] = [...STEM, [-27, 53, TOP], [-16, 58.5, TOP], [-6, 63, TOP], [2, 67.5, TOP], [3, 71.5, 1.01], [-2, 73, 0.975], [-9, 71, LOW], [-21, 67.6, LOW], [-31, 63.5, LOW], [-40, 58.5, LOW], [-49, 55.5, LOW]];
const LABRADOR: P[] = [...STEM, [-31, 53, TOP], [-32, 58, TOP], [-41, 60, TOP], [-50, 60.5, 1.01], [-55, 58.5, 0.975], [-52, 55, LOW]];
const RETURN: P[] = [[-47, 48, LOW], [-50, 42, LOW], [-61, 37.5, LOW], [-71.5, 32, LOW], [-74, 26.5, LOW], [-66, 21, LOW], [-55, 14, LOW], [-43, 6, LOW], [-32.5, -4, LOW], [-32, -17, LOW], [-38, -29, LOW], [-44, -41, LOW], [-34, -52, LOW]];

const LIGHT = new THREE.Vector3(-0.55, 0.62, 0.56).normalize();

export class Globe {
  scene = new THREE.Scene();
  pins = new THREE.Group();
  private time = { value: 0 };
  private flow = { value: 0 };
  private strength = { value: 1 };
  private targetStrength = 1;
  private winter = { value: 0 };
  private dry = { value: 0 };
  private flood = { value: 0 };
  private targets = { winter: 0, dry: 0, flood: 0 };
  private rings: { mesh: THREE.Mesh; id: RegionId }[] = [];
  hot = new Set<RegionId>();
  private light = { value: LIGHT.clone() };

  constructor() {
    this.scene.background = new THREE.Color('#0c4a56');
    const canvas = landCanvas();
    const mask = new THREE.CanvasTexture(canvas);
    mask.wrapS = THREE.RepeatWrapping; mask.anisotropy = 8; mask.colorSpace = THREE.NoColorSpace;
    this.buildEarth(canvas, mask);
    this.buildWater(mask);
    this.buildHalo();
    this.buildCurrents();
    this.buildPins();
  }

  private buildEarth(canvas: HTMLCanvasElement, mask: THREE.Texture): void {
    const near = sampler(shrink(canvas, 1024, 512), 1024, 512), far = sampler(shrink(canvas, 128, 64), 128, 64);
    const ridge = RIDGE.map(([a, b]) => at(a, b));
    const geo = new THREE.SphereGeometry(1, 1024, 512);
    const pos = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      const lon = Math.atan2(v.x, v.z), lat = Math.asin(v.y);
      const u = lon / (Math.PI * 2) + 0.5, t = 0.5 - lat / Math.PI;
      const m = near(u, t), shelf = far(u, t);
      const n1 = noise(v.x * 9 + 4, v.y * 9, v.z * 9), n2 = noise(v.x * 34, v.y * 34 + 9, v.z * 34);
      let floor = FLOOR + 0.035 * shelf + 0.008 * n1 + 0.004 * n2;
      if (v.y > -0.85 && v.x > -0.9) {
        let d = 9;
        for (let k = 0; k < ridge.length - 1; k++) {
          const a = ridge[k], b = ridge[k + 1], abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
          const s = Math.max(0, Math.min(1, ((v.x - a.x) * abx + (v.y - a.y) * aby + (v.z - a.z) * abz) / (abx * abx + aby * aby + abz * abz)));
          d = Math.min(d, Math.hypot(v.x - a.x - abx * s, v.y - a.y - aby * s, v.z - a.z - abz * s));
        }
        floor += 0.028 * Math.exp(-d * d * 260) * (0.55 + 0.9 * n2);
      }
      const land = 1.0 + 0.005 + 0.013 * n1 * shelf + 0.006 * n2;
      const e = THREE.MathUtils.smoothstep(m, 0.3, 0.62);
      v.multiplyScalar(floor + (land - floor) * e);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMask: { value: mask }, uLight: this.light, uWinter: this.winter, uDry: this.dry, uFlood: this.flood,
        uEurope: { value: at(14, 57) }, uAfrica: { value: at(-2, 12) }, uAsia: { value: at(79, 22) }, uAmerica: { value: at(-76, 40) },
        cLand: { value: new THREE.Color('#d8d2c2') }, cSnow: { value: new THREE.Color('#ffffff') }, cDry: { value: new THREE.Color('#d9904a') },
        cDeep: { value: new THREE.Color('#0a3a47') }, cShelf: { value: new THREE.Color('#2b8389') }, cCut: { value: new THREE.Color('#8d8473') }, cWet: { value: new THREE.Color('#2f7f96') },
      },
      vertexShader: `varying vec3 vP; varying vec3 vN; void main(){ vP=position; vN=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `
        varying vec3 vP; varying vec3 vN; uniform sampler2D uMask; uniform vec3 uLight,uEurope,uAfrica,uAsia,uAmerica,cLand,cSnow,cDry,cDeep,cShelf,cCut,cWet; uniform float uWinter,uDry,uFlood;
        void main(){
          vec3 d=normalize(vP); float r=length(vP);
          vec2 uv=vec2(atan(d.x,d.z)/6.2831853+.5,.5+asin(d.y)/3.14159265);
          float m=smoothstep(.42,.58,textureGrad(uMask,uv,vec2(.0002,0.),vec2(0.,.0004)).r);
          vec3 n=normalize(vN); float l=max(dot(n,uLight),0.);
          float relief=dot(n,d);
          float lat=abs(d.y);
          float ice=smoothstep(.93,.975,d.y)+smoothstep(-.90,-.93,d.y);
          float green=smoothstep(.0,.16,m)*smoothstep(1.,.985,dot(d,normalize(vec3(-.62,.92,.52))))*0.;
          vec3 land=mix(cLand,cSnow,clamp(ice+smoothstep(.80,.93,lat)*.55,0.,1.));
          land=mix(land,cSnow,uWinter*smoothstep(.90,.975,dot(d,uEurope))*.95);
          land=mix(land,cDry,uDry*max(smoothstep(.955,.99,dot(d,uAfrica)),smoothstep(.95,.985,dot(d,uAsia)))*.8);
          land=mix(land,cWet,uFlood*smoothstep(.988,.998,dot(d,uAmerica))*.75);
          land*=mix(.62,1.,smoothstep(.72,.98,relief));
          vec3 sea=mix(cDeep,cShelf,smoothstep(.905,.955,r));
          sea=mix(sea,cCut,smoothstep(.965,1.,r)*.8);
          vec3 c=mix(sea,land,m*smoothstep(.985,1.0,r));
          c*=.34+.92*l;
          gl_FragColor=vec4(c,1.);
        }`,
    });
    this.scene.add(new THREE.Mesh(geo, mat));
  }

  private buildWater(mask: THREE.Texture): void {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uMask: { value: mask }, uLight: this.light, uTime: this.time, uStrength: this.strength, cSea: { value: new THREE.Color('#0f6672') }, cEdge: { value: new THREE.Color('#9fd8d6') }, cCold: { value: new THREE.Color('#d9f0f4') } , uBlob: { value: at(-30, 55) } },
      vertexShader: `varying vec3 vP; varying vec3 vV; void main(){ vP=position; vec4 w=modelMatrix*vec4(position,1.); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `
        varying vec3 vP; varying vec3 vV; uniform sampler2D uMask; uniform vec3 uLight,cSea,cEdge,cCold,uBlob; uniform float uTime,uStrength;
        void main(){
          vec3 d=normalize(vP);
          vec2 uv=vec2(atan(d.x,d.z)/6.2831853+.5,.5+asin(d.y)/3.14159265);
          float m=textureGrad(uMask,uv,vec2(.0002,0.),vec2(0.,.0004)).r; if(m>.5) discard;
          float coast=smoothstep(.02,.5,m);
          vec3 n=normalize(d+.012*vec3(sin(d.y*160.+uTime*.9),sin(d.x*190.-uTime*.7),sin(d.z*170.+uTime*.8)));
          float f=pow(1.-max(dot(d,vV),0.),2.6);
          float s=pow(max(dot(n,normalize(uLight+vV)),0.),70.);
          float l=.45+.65*max(dot(d,uLight),0.);
          vec3 c=mix(cSea,cEdge,clamp(f*.8+coast*.35,0.,1.))*l+vec3(.9,1.,1.)*s*.35;
          float blob=smoothstep(.955,.995,dot(d,uBlob))*(1.-uStrength);
          c=mix(c,cCold*l,blob*.55);
          float ice=smoothstep(.955,.985,d.y+.004*sin(uv.x*90.));
          c=mix(c,vec3(.92,.97,.98)*l,ice*.9);
          gl_FragColor=vec4(c,clamp(.38+f*.55+ice*.5+blob*.3+coast*.2,0.,.97));
        }`,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 200, 100), mat); m.renderOrder = 2; this.scene.add(m);
  }

  private buildHalo(): void {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1.13, 96, 48), new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Color('#7cc7c6') }, uLight: this.light },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 w=modelMatrix*vec4(position,1.); vN=normalize(position); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vN; varying vec3 vV; uniform vec3 c,uLight; void main(){ float k=pow(clamp(-dot(vN,vV)*2.05,0.,1.),2.2); gl_FragColor=vec4(c,k*.55*(.45+.7*max(dot(vN,uLight),0.))); }`,
    })); this.scene.add(m);
  }

  private buildCurrents(): void {
    const COUNT = 13;
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < COUNT; i++) {
      const base = [...(i % 3 === 1 ? LABRADOR : NORDIC), ...RETURN];
      const side = (i / (COUNT - 1) - 0.5) * 2;
      const pts = base.map(([lon, lat, r]) => at(lon, lat, r));
      const pushed = pts.map((p, k) => {
        const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
        const across = b.clone().sub(a).cross(p).normalize();
        const [lon, lat] = base[k];
        // The stream squeezes through the Florida Strait and fans out in the open ocean.
        const tight = lat > 14 && lat < 34 && lon < -62 && p.length() > 1 ? 0.24 : lat < -10 ? 1.35 : 1;
        const wob = 1 + 0.35 * Math.sin(k * 1.3 + i * 2.1);
        return p.clone().addScaledVector(across, side * 0.036 * tight * wob).setLength(p.length() + (h3(i, k, 1) - 0.5) * 0.004);
      });
      const curve = new THREE.CatmullRomCurve3(pushed, false, 'centripetal');
      const g = new THREE.TubeGeometry(curve, 520, 0.0036, 6, false);
      const rank = (Math.abs(side) * 0.8 + 0.2 * h3(i, 3, 3));
      g.setAttribute('aStrand', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2).map((_, j) => (j % 2 ? h3(i, 7, 9) : rank)), 2));
      parts.push(g);
    }
    const uniforms = { uFlow: this.flow, uStrength: this.strength, cWarm: { value: new THREE.Color('#ff5a1f') }, cMid: { value: new THREE.Color('#ffd9b0') }, cCold: { value: new THREE.Color('#8fd6ff') } };
    const make = (above: boolean): THREE.ShaderMaterial => new THREE.ShaderMaterial({
      transparent: true, uniforms,
      vertexShader: `attribute vec2 aStrand; varying vec2 vS; varying float vU; varying float vR; varying vec3 vN; uniform float uStrength;
        void main(){ vS=aStrand; vU=uv.x; vR=length(position); vN=normalize(normalMatrix*normal);
          float keep=smoothstep(aStrand.x-.12,aStrand.x+.1,uStrength*1.15);
          vec3 p=position-normal*.0036*(1.-mix(.25,1.,keep));
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec2 vS; varying float vU; varying float vR; varying vec3 vN; uniform float uFlow,uStrength; uniform vec3 cWarm,cMid,cCold;
        void main(){ if(${above ? 'vR<1.0' : 'vR>=1.0'}) discard;
          float keep=smoothstep(vS.x-.12,vS.x+.1,uStrength*1.15);
          float x=fract(vU*9.-uFlow+vS.y);
          float pulse=smoothstep(0.,.62,x)*smoothstep(1.,.93,x);
          vec3 c=mix(cWarm,cMid,smoothstep(.36,.53,vU)); c=mix(c,cCold,smoothstep(.52,.60,vU));
          float shade=.55+.45*vN.y*.6+.3*vN.z;
          float a=mix(.16,1.,pulse)*mix(.10,1.,keep);
          a*=smoothstep(0.,.03,vU)*smoothstep(1.,.95,vU);
          gl_FragColor=vec4(c*shade*(${above ? '1.' : '1.5'}+pulse*.6),a); }`,
    });
    for (const g of parts) {
      const low = new THREE.Mesh(g, make(false)); low.renderOrder = 1; this.scene.add(low);
      const top = new THREE.Mesh(g, make(true)); top.renderOrder = 3; this.scene.add(top);
    }
  }

  private buildPins(): void {
    for (const [id, r] of Object.entries(REGIONS) as [RegionId, typeof REGIONS[RegionId]][]) {
      const p = at(r.lon, r.lat, 1.018), g = new THREE.Group();
      g.position.copy(p); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.clone().normalize());
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.06, 8), new THREE.MeshBasicMaterial({ color: '#0b2a33' }));
      post.rotation.x = Math.PI / 2; post.position.z = 0.03; g.add(post);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 20, 14), new THREE.MeshBasicMaterial({ color: '#ff5a1f' }));
      head.position.z = 0.062; g.add(head);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 64), new THREE.MeshBasicMaterial({ color: '#ff5a1f', transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      ring.position.z = 0.006; ring.renderOrder = 4; g.add(ring);
      this.rings.push({ mesh: ring, id }); this.pins.add(g);
    }
    this.scene.add(this.pins);
  }

  /** Scenario input, not a calculation: 1 is the present-day circulation. */
  setStrength(v: number, now = false): void { this.targetStrength = v; if (now) this.strength.value = v; }
  setStress(s: Partial<{ winter: number; dry: number; flood: number }>): void { Object.assign(this.targets, { winter: 0, dry: 0, flood: 0 }, s); }

  update(dt: number, cam: THREE.Camera): void {
    this.time.value += dt;
    const k = 1 - Math.exp(-dt * 1.6);
    this.strength.value += (this.targetStrength - this.strength.value) * k;
    this.winter.value += (this.targets.winter - this.winter.value) * k;
    this.dry.value += (this.targets.dry - this.dry.value) * k;
    this.flood.value += (this.targets.flood - this.flood.value) * k;
    this.flow.value += dt * (0.05 + 0.75 * this.strength.value ** 1.5);
    this.rings.forEach(({ mesh, id }, i) => {
      const t = (this.time.value * 0.45 + i * 0.27) % 1, hot = this.hot.has(id);
      mesh.scale.setScalar((hot ? 0.075 : 0.026) * (0.25 + t));
      (mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * (hot ? 0.95 : 0.4);
    });
    // Keep the sun over the viewer's shoulder so the side being looked at is always readable.
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const back = cam.position.clone().normalize();
    this.light.value.copy(back.multiplyScalar(0.62)).addScaledVector(right, -0.52).addScaledVector(up, 0.55).normalize();
  }
  anchor(id: RegionId): THREE.Vector3 { return at(REGIONS[id].lon, REGIONS[id].lat, 1.085); }
}
