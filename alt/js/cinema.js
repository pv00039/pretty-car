/*
  pretty-car, the cinematic story.
  One camera, scrubbed by the scroll, through two sets:
    the lot  — a wet night car park, rows of parked cars, streetlights, the pretty-car workshop at the end of the aisle;
    the port — the inside of a shipping container whose doors open onto the quay, cranes and sea.
  A burst of light (the warp) carries the camera from the first set into the second.
  The three hero cars are the full models from the main site; the parked rows are lighter copies of the same cars
  (alt/models/*-lot.glb: no textures, no interiors, ~1/6 of the triangles), drawn as instances.
*/
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ROOT = new URL('../', import.meta.url);           // the alt/ folder
const at = (p) => new URL(p, ROOT).href;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* The cars. Sizes are the real cars' (metres); `paintMat` names the body paint, `lampMat` the headlight glass. */
export const MODELS = {
  m4:   { file: '../assets/models/bmw-m4.glb', lot: 'models/bmw-m4-lot.glb', length: 4.79, width: 1.89, height: 1.39, paintMat: /^Carboncolor$/, lampMat: /^EXT_HL_GLASS$/ },
  911:  { file: '../assets/models/porsche.glb', lot: 'models/porsche-lot.glb', length: 4.52, width: 1.85, height: 1.30, paintMat: /PAINT_COLOR/, lampMat: /^LIGHTS/ },
  urus: { file: '../assets/models/urus.glb', lot: 'models/urus-lot.glb', length: 5.14, width: 2.02, height: 1.64, paintMat: /Paint_Material/, lampMat: /LightEmissiveA/ },
};
// the showroom's own paints (as on the main site), and the parked cars' mostly monochrome mix
export const PAINT = { m4: '#8a8d90', 911: '#4d0a19', urus: '#ff6a14', m4Black: '#0d0f12' };
const LOT_PAINTS = ['#0a0b0d', '#0a0b0d', '#0a0b0d', '#e9ebed', '#e9ebed', '#e9ebed', '#9ba1a7', '#3b4047', '#1b2430', '#55101d'];
const ICE = new THREE.Color(0.78, 0.89, 1.0);

/* Story beats, as fractions of the story section's scroll. SWITCH is where the warp hands over to the port. */
export const SWITCH = 0.8;
export const CHAPTER_AT = [0, 0.14, 0.33, 0.56, 0.82];

const LOT_PATH = [
  { p: 0.000, pos: [0, 1.45, 13.4], at: [0, 1.15, 0], fov: 36 },
  { p: 0.080, pos: [0, 1.50, 12.6], at: [0, 1.15, -2], fov: 36 },
  { p: 0.160, pos: [0, 1.80, 8.4], at: [0, 1.2, -14], fov: 40 },
  { p: 0.270, pos: [0, 2.55, 2.0], at: [0, 1.4, -30], fov: 46 },
  { p: 0.360, pos: [0, 2.15, -13], at: [0, 1.3, -48], fov: 50 },
  { p: 0.480, pos: [0, 1.75, -44], at: [0, 1.25, -84], fov: 50 },
  { p: 0.580, pos: [0, 1.50, -71], at: [0, 1.15, -104], fov: 46 },
  { p: 0.670, pos: [0, 1.25, -90], at: [0, 1.0, -104], fov: 42 },
  { p: 0.745, pos: [0, 0.98, -99.2], at: [0, 0.86, -104], fov: 40 },
  { p: 0.800, pos: [0, 0.86, -101.0], at: [0, 0.84, -104], fov: 34 },
];
const PORT_PATH = [
  { p: 0.800, pos: [0, 1.30, 0.2], at: [0, 1.25, 12], fov: 44 },
  { p: 0.900, pos: [0, 1.36, 2.0], at: [0, 1.3, 12], fov: 46 },
  { p: 1.000, pos: [0, 1.30, 2.6], at: [0, 1.08, 10], fov: 48 },
];
const BUILDING_Z = -92;     // the workshop's front wall
const M4_Z = -104;          // where the black M4 waits inside

/* ------------------------------------------------------------------ helpers */
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function toFloat(attr) {
  const n = attr.count, s = attr.itemSize, out = new Float32Array(n * s);
  for (let i = 0; i < n; i++) for (let k = 0; k < s; k++) out[i * s + k] = attr.getComponent(i, k);
  return new THREE.BufferAttribute(out, s);
}
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/* Scale a model to its real length, stand it on the ground, nose to +Z. Measured from the vertices themselves:
   compressed models can carry stored part boxes that are too big. */
function fitRoot(root, cfg) {
  root.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(root, true);
  const size = box.getSize(new THREE.Vector3());
  if (size.x > size.z * 1.15) { root.rotation.y = Math.PI / 2; root.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(root, true); box.getSize(size); }
  root.scale.multiplyScalar(cfg.length / size.z); root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(root, true);
  const c = box.getCenter(new THREE.Vector3());
  root.position.x -= c.x; root.position.z -= c.z; root.position.y -= box.min.y;
  root.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(root, true).getSize(new THREE.Vector3());
}
// the middle of the front-most part of each headlight, from that lamp's vertices (car space)
function lampSpots(points, dims) {
  const out = [];
  [0, 1].forEach(side => {
    const pts = points[side];
    if (pts.length > 8) {
      pts.sort((a, b) => b.z - a.z);
      const front = pts.slice(0, Math.max(8, Math.floor(pts.length * 0.35)));
      const c = front.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / front.length);
      out.push(c.setZ(c.z + 0.05));
    } else out.push(new THREE.Vector3((side ? 1 : -1) * dims.x * 0.34, dims.y * 0.5, dims.z * 0.47));
  });
  return out;
}
function collectLamp(o, cfg, dims, pts) {
  const pos = o.geometry.attributes.position, v = new THREE.Vector3();
  for (let k = 0; k < pos.count; k += 3) {
    v.fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld);
    if (v.z > dims.z * 0.3 && Math.abs(v.x) > dims.x * 0.12 && v.y < dims.y * 0.6) pts[v.x > 0 ? 1 : 0].push(v.clone());
  }
}

/* A full-detail car: the main site's materials, its own paint, glowing headlights. */
export function heroCar(src, cfg, paint, maxAniso) {
  const root = src.clone(true);
  const dims = fitRoot(root, cfg);
  const pts = [[], []];
  root.traverse(o => {
    if (!o.isMesh) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    const out = ms.map(m => {
      let p = m.clone();
      ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach(k => { if (p[k]) p[k].anisotropy = maxAniso; });
      if (cfg.paintMat.test(m.name)) {
        if (!p.isMeshPhysicalMaterial) { const q = new THREE.MeshPhysicalMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(q, p); q.defines = { STANDARD: '', PHYSICAL: '' }; p = q; }
        p.color.set(paint); p.map = null; p.metalness = 0.55; p.roughness = 0.3; p.clearcoat = 1; p.clearcoatRoughness = 0.03;
      }
      if (p.transmission > 0 || /glass|window/i.test(p.name)) {
        // plain see-through glass instead of refraction (an extra render of the scene); the Targa's rear window
        // texture has no alpha, so it goes; the glass's reflections are strengthened so it never reads as a hole
        if (p.transmission > 0) p.map = null;
        p.transmission = 0; p.transparent = true; p.depthWrite = false;
        p.opacity = Math.min(p.opacity, 0.55); p.roughness = 0.02; p.metalness = 0; p.envMapIntensity = 2.4;
      }
      if (cfg.lampMat.test(m.name)) { p.emissive = ICE.clone(); p.emissiveIntensity = 1.6; p.userData.lamp = true; }
      return p;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
    if (cfg.lampMat.test(ms[0].name) && o.geometry.attributes.position) collectLamp(o, cfg, dims, pts);
  });
  const group = new THREE.Group(); group.add(root);
  return { group, dims, lamps: lampSpots(pts, dims) };
}

/* A parked car for the rows: the light copy, merged into four parts (paint, trim, glass, lamps). */
function lotParts(src, cfg) {
  const root = src.clone(true);
  const dims = fitRoot(root, cfg);
  const parts = { paint: [], trim: [], glass: [], lamp: [] }, pts = [[], []];
  root.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material, n = m.name || '';
    let k = 'trim';
    if (cfg.paintMat.test(n)) k = 'paint';
    else if (cfg.lampMat.test(n)) k = 'lamp';
    else if (m.transmission > 0 || /glass|window/i.test(n) || (m.transparent && m.opacity < 0.9)) k = 'glass';
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', toFloat(o.geometry.attributes.position));
    if (o.geometry.attributes.normal) g.setAttribute('normal', toFloat(o.geometry.attributes.normal)); else g.computeVertexNormals();
    const idx = o.geometry.index ? Array.from(o.geometry.index.array) : [...Array(g.attributes.position.count).keys()];
    g.setIndex(idx);
    g.applyMatrix4(o.matrixWorld);
    parts[k].push(g);
    if (k === 'lamp') collectLamp(o, cfg, dims, pts);
  });
  const geo = {};
  for (const k in parts) geo[k] = parts[k].length ? mergeGeometries(parts[k]) : null;
  return { geo, dims, lamps: lampSpots(pts, dims) };
}

/* ------------------------------------------------------------------ shaders */
const GLOW_VS = /* glsl */`
  attribute float size; attribute vec3 color; varying vec3 vC; varying float vFog;
  uniform float uScale, uFogD;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float d = -mv.z; vC = color;
    vFog = exp(-pow(uFogD * d, 2.0));
    gl_PointSize = size * uScale / max(d, 0.05);
    gl_Position = projectionMatrix * mv;
  }`;
const GLOW_FS = /* glsl */`
  varying vec3 vC; varying float vFog;
  void main(){
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = exp(-r * r * 5.0) * 0.55 + exp(-r * r * 38.0);
    a *= 1.0 - smoothstep(0.8, 1.0, r);
    gl_FragColor = vec4(vC * vFog, a);
  }`;
function glowPoints(list, fogD) {
  // list: [{ p: Vector3, size, color: Color, k }]
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(list.length * 3), col = new Float32Array(list.length * 3), size = new Float32Array(list.length);
  list.forEach((e, i) => { e.p.toArray(pos, i * 3); col[i * 3] = e.color.r * e.k; col[i * 3 + 1] = e.color.g * e.k; col[i * 3 + 2] = e.color.b * e.k; size[i] = e.size; });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const m = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 500 }, uFogD: { value: fogD } }, vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 4;
  return pts;
}

const POST = {
  uniforms: {
    tDiffuse: { value: null }, uBlur: { value: 0 }, uWarp: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 },
    uAspect: { value: 1 }, uGrain: { value: 0.012 }, uVig: { value: 0.42 }, uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uBlur, uWarp, uFlash, uTime, uAspect, uGrain, uVig; uniform vec2 uRes;
    varying vec2 vUv;
    float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
    float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 warp(vec2 c){
      c.x *= uAspect;
      float r = length(c), u = atan(c.y, c.x) / 6.2831853 + 0.5;
      vec3 acc = vec3(0.0);
      for (int L = 0; L < 3; L++) {
        float fl = float(L), bins = 70.0 + fl * 55.0;
        float id = floor(u * bins), cell = fract(u * bins) - 0.5;
        float a = h1(id + fl * 31.7), b = h1(id * 1.73 + 4.1 + fl * 9.3);
        float head = fract(b + uTime * (0.3 + a * 0.8)) * 1.8;
        float len = 0.35 + b * 0.7;
        float s = smoothstep(head - len, head, r) * (1.0 - smoothstep(head, head + 0.02, r));
        s *= step(0.25, a) * exp(-cell * cell * (60.0 + a * 120.0)) * smoothstep(0.03, 0.12, r);
        vec3 tint = mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.78, 0.45), b * b);
        acc += tint * s * (0.5 + r * 2.2);
      }
      acc += vec3(0.8, 0.9, 1.0) * (exp(-r * r * 260.0) * 6.0 + exp(-r * 14.0) * 0.6);
      acc += vec3(1.0, 0.55, 0.22) * exp(-r * 5.0) * 0.18;
      return acc * 1.6;
    }
    void main(){
      vec2 c = vUv - 0.5;
      vec3 col;
      if (uBlur > 0.0008) {
        col = vec3(0.0);
        for (int i = 0; i < 14; i++) {
          float t = float(i) / 13.0;
          col += texture2D(tDiffuse, 0.5 + c * (1.0 - uBlur * t)).rgb;
        }
        col /= 14.0;
      } else col = texture2D(tDiffuse, vUv).rgb;
      // a touch of colour fringe toward the edges, stronger at speed
      float fr = (0.0012 + uBlur * 0.02) * dot(c, c) * 4.0;
      col.r = mix(col.r, texture2D(tDiffuse, vUv + c * fr).r, 0.6);
      col.b = mix(col.b, texture2D(tDiffuse, vUv - c * fr).b, 0.6);
      if (uWarp > 0.001) col = col * (1.0 - uWarp * 0.85) + warp(c) * uWarp;
      col = mix(col, vec3(4.0, 3.6, 3.2), uFlash);
      float v = smoothstep(1.05, 0.2, length(c * vec2(uAspect * 0.85, 1.0)) * 1.25);
      col *= mix(1.0 - uVig, 1.0, v);
      col += (h2(vUv * uRes + fract(uTime) * 91.0) - 0.5) * uGrain;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

/* ------------------------------------------------------------------ the lot */
function buildLot(ctx) {
  const { renderer, pmrem, rand } = ctx;
  const scene = new THREE.Scene();
  const FOG = new THREE.Color(0.010, 0.019, 0.038);
  const FOG_D = 0.0095;
  scene.fog = new THREE.FogExp2(FOG, FOG_D);

  // environment: a black sky with rows of lot lights overhead and a faint blue horizon; the paint picks them up
  scene.environment = (() => {
    const s = new THREE.Scene(); s.background = new THREE.Color(0.006, 0.01, 0.02);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(60, 60, 14, 48, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.08, 0.15), side: THREE.BackSide }));
    ring.position.y = 3; s.add(ring);
    const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 7.6, 8.4), side: THREE.DoubleSide });
    const r = rng(11);
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.45), lm);
      const a = r() * Math.PI * 2, d = 8 + r() * 40;
      m.position.set(Math.cos(a) * d, 9 + r() * 4, Math.sin(a) * d); m.rotation.x = Math.PI / 2; s.add(m);
    }
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(30, 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2.3, 2.8), side: THREE.DoubleSide }));
    strip.position.set(0, 2.5, -30); s.add(strip);
    return pmrem.fromScene(s, 0.02).texture;
  })();
  scene.environmentIntensity = 1;
  scene.add(new THREE.HemisphereLight(0x3a5070, 0x000000, 0.35));
  const moon = new THREE.DirectionalLight(0xa9c2ff, 0.5); moon.position.set(-20, 40, -30); scene.add(moon);

  // sky dome, with the horizon glowing a little where the city is
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uFog: { value: FOG } },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uFog; varying vec3 vD;
      void main(){ float h = vD.y;
        vec3 top = vec3(0.002, 0.004, 0.012);
        vec3 col = mix(uFog, top, smoothstep(-0.01, 0.42, h));
        col += vec3(0.02, 0.035, 0.06) * exp(-abs(h) * 26.0) * 0.5;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -10; scene.add(sky);

  // mountains: a dark ragged ridge all the way round, tallest on the left of the opening view
  (() => {
    const N = 360, R = 620, pos = [], idx = [], r = rng(5);
    const ph = [r() * 6, r() * 6, r() * 6, r() * 6];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      let h = 0.5 + 0.28 * Math.sin(a * 3 + ph[0]) + 0.16 * Math.sin(a * 7 + ph[1]) + 0.08 * Math.sin(a * 17 + ph[2]) + 0.04 * Math.sin(a * 41 + ph[3]);
      const left = Math.exp(-Math.pow((a - 3.75) / 0.45, 2));   // the bulk sits to the left of the aisle
      h = 14 + h * 26 + left * 46;
      const x = Math.cos(a) * R, z = Math.sin(a) * R - 60;
      pos.push(x, -10, z, x, h, z);
      if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.006, 0.011, 0.02), fog: false, side: THREE.DoubleSide }));
    m.renderOrder = -9; scene.add(m);
  })();

  // ---------- floor: wet asphalt; the reflection is smeared into long streaks where it's rough, sharp in puddles
  const reflectRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const textureMatrix = new THREE.Matrix4();
  const POLES = [];
  for (const x of [-4.95, 4.95, -11.55, 11.55]) for (let z = 1; z > -90; z -= 20) POLES.push(new THREE.Vector3(x, z, 1));
  const fu = {
    tReflect: { value: reflectRT.texture }, uTexMatrix: { value: textureMatrix }, uCamPos: { value: new THREE.Vector3() },
    uFog: { value: FOG }, uFogD: { value: FOG_D }, uPools: { value: POLES }, uRes: { value: new THREE.Vector2(1, 1) },
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.ShaderMaterial({
    uniforms: fu,
    vertexShader: `uniform mat4 uTexMatrix; varying vec4 vRefl; varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vRefl = uTexMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      #define POLES ${POLES.length}
      uniform sampler2D tReflect; uniform vec3 uCamPos, uFog; uniform float uFogD; uniform vec3 uPools[POLES]; uniform vec2 uRes;
      varying vec4 vRefl; varying vec3 vW;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * noise(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
      void main(){
        vec2 p = vW.xz;
        float inside = step(p.y, ${(BUILDING_Z - 0.3).toFixed(1)}) * step(abs(p.x), 24.0) * step(-122.0, p.y);
        float puddle = smoothstep(0.44, 0.6, fbm(p * 0.14 + 3.1));
        float wet = mix(0.25 + 0.75 * puddle, 0.92, inside);
        vec3 V = normalize(uCamPos - vW);
        float grain = noise(p * 48.0) * 0.6 + noise(p * 9.0) * 0.4;
        vec2 ruv = vRefl.xy / vRefl.w;
        ruv.x += (noise(p * vec2(1.5, 0.4)) - 0.5) * 0.004 * (1.0 - wet);
        // the streaks: average the reflection along the screen's vertical, longer where the ground is rough
        float L = mix(0.3, 0.05, wet) * (0.45 + 0.55 * smoothstep(0.0, 0.3, 1.0 - V.y));
        vec3 acc = vec3(0.0); float ws = 0.0;
        for (int i = 0; i < 22; i++) {
          float f = float(i) / 21.0 * 2.0 - 1.0, w = exp(-f * f * 2.2);
          vec2 o = vec2(0.0, f * L);
          acc += texture2D(tReflect, clamp(ruv + o, vec2(0.001), vec2(0.999))).rgb * w; ws += w;
        }
        vec3 refl = acc / ws;
        vec3 asphalt = vec3(0.006, 0.008, 0.012) * (0.6 + 0.8 * grain);
        vec3 epoxy = vec3(0.018, 0.022, 0.03);
        vec3 base = mix(asphalt, epoxy, inside);
        // lane lines between the rows (worn), and none indoors
        float lx = abs(p.x);
        float m = abs(mod(lx + 1.65, 3.3) - 1.65);
        float line = (1.0 - smoothstep(0.045, 0.07, m)) * step(lx, 13.4) * step(p.y, 7.0) * step(${(BUILDING_Z + 1).toFixed(1)}, p.y) * step(1.0, lx);
        line *= smoothstep(0.25, 0.6, noise(p * vec2(3.0, 0.5)));
        base = mix(base, vec3(0.32, 0.34, 0.37), line * 0.55);
        // pools of light under the lamps
        vec3 pool = vec3(0.0);
        for (int i = 0; i < POLES; i++) { vec2 d = p - uPools[i].xy; pool += exp(-dot(d, d) / 22.0) * uPools[i].z; }
        base += vec3(0.05, 0.06, 0.075) * pool * (0.4 + 0.6 * (1.0 - wet));
        float F = mix(0.04, 1.0, pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0));
        F = mix(0.06, 1.0, F) * mix(0.45, 1.0, wet) * (1.0 - line * 0.7);
        vec3 col = base * (1.0 - F * 0.6) + refl * F;
        float d = length(vW - uCamPos);
        col = mix(uFog, col, exp(-pow(uFogD * d, 2.0)));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);

  // ---------- streetlights
  const glows = [];
  (() => {
    const pole = new THREE.CylinderGeometry(0.06, 0.09, 7.6, 8); pole.translate(0, 3.8, 0);
    const arm = new THREE.BoxGeometry(1.5, 0.07, 0.07); arm.translate(0, 7.55, 0);
    const poleGeo = mergeGeometries([pole, arm]);
    const head = new THREE.BoxGeometry(1.25, 0.1, 0.36); head.translate(0, 7.48, 0);
    const pm = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x1a1e24, metalness: 0.7, roughness: 0.45 }), POLES.length);
    const hm = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(0.85, 0.92, 1), emissiveIntensity: 4 }), POLES.length);
    const M = new THREE.Matrix4();
    POLES.forEach((q, i) => { M.makeTranslation(q.x, 0, q.y); pm.setMatrixAt(i, M); hm.setMatrixAt(i, M);
      glows.push({ p: new THREE.Vector3(q.x - 0.4, 7.38, q.y), size: 1.0, color: new THREE.Color(0.8, 0.9, 1), k: 1.0 });
      glows.push({ p: new THREE.Vector3(q.x + 0.4, 7.38, q.y), size: 1.0, color: new THREE.Color(0.8, 0.9, 1), k: 1.0 }); });
    pm.computeBoundingSphere(); hm.computeBoundingSphere();
    scene.add(pm, hm);
  })();

  // ---------- the workshop at the end of the aisle, with the pretty-car sign
  const shopLights = [];
  (() => {
    const z0 = BUILDING_Z, depth = 30, W = 48, H = 8, open = 11, openH = 5.4;
    const wall = new THREE.MeshStandardMaterial({ color: 0x0c1015, roughness: 0.85, metalness: 0.1 });
    const add = (w, h, d, x, y, z, m = wall) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); scene.add(b); return b; };
    const side = (W - open) / 2;
    add(side, H, 0.5, -(open / 2 + side / 2), H / 2, z0);
    add(side, H, 0.5, (open / 2 + side / 2), H / 2, z0);
    add(open, H - openH, 0.5, 0, openH + (H - openH) / 2, z0);
    add(W, 0.4, depth, 0, H + 0.2, z0 - depth / 2);
    add(W, H, 0.5, 0, H / 2, z0 - depth);
    add(0.5, H, depth, -W / 2, H / 2, z0 - depth / 2);
    add(0.5, H, depth, W / 2, H / 2, z0 - depth / 2);
    // showroom glazing either side of the opening, softly lit from inside
    const glaze = new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: new THREE.Color(0.28, 0.38, 0.52), emissiveIntensity: 1, roughness: 0.2 });
    [-1, 1].forEach(s => {
      add(side - 3, 2.6, 0.1, s * (open / 2 + side / 2), 2.1, z0 + 0.3, glaze);
      for (let k = 0; k < 6; k++) add(0.08, 2.6, 0.14, s * (open / 2 + 1.5 + k * (side - 3) / 5), 2.1, z0 + 0.36, wall);
    });
    // the sign
    const tex = canvasTex(2048, 300, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'italic 700 220px "Barlow Condensed", "Arial Narrow", sans-serif';
      g.save(); g.translate(w / 2, h / 2 + 8); g.transform(1, 0, -0.1, 1, 0, 0);
      if ('letterSpacing' in g) g.letterSpacing = '22px';
      g.fillText('PRETTY-CAR', 0, 0); g.restore();
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(15, 15 * 300 / 2048), new THREE.MeshBasicMaterial({ map: tex, transparent: true, color: new THREE.Color(3.2, 3.4, 3.7), fog: false, depthWrite: false }));
    sign.position.set(0, 6.55, z0 + 0.27); scene.add(sign);
    // ceiling light strips inside
    const strip = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(0.85, 0.92, 1), emissiveIntensity: 5 });
    for (let x = -12; x <= 12; x += 4) for (const zc of [-99, -113]) { const s = add(0.14, 0.05, 11, x, H - 0.25, zc, strip); shopLights.push(s); }
    // light on the waiting car, and a cool fill
    const spot = (x, y, z, k) => { const l = new THREE.SpotLight(0xe6f0ff, k, 0, 0.55, 0.85, 2); l.position.set(x, y, z); l.target.position.set(0, 0.6, M4_Z); scene.add(l, l.target); };
    spot(-3, 7.2, M4_Z + 3, 160); spot(3, 7.2, M4_Z + 3, 160); spot(0, 7.2, M4_Z - 4, 90);
  })();

  // the opening trio gets its own soft lights
  [[-3.3, 0], [0, 0], [3.3, 0]].forEach(([x, z]) => {
    const l = new THREE.SpotLight(0xdde8ff, 170, 0, 0.5, 0.9, 2); l.position.set(x * 1.1, 8, z + 6); l.target.position.set(x, 0.4, z);
    scene.add(l, l.target);
  });

  // distant city lights round the horizon (no fog: they're the haze's own lights)
  (() => {
    const list = [], r = rng(23);
    for (let i = 0; i < 260; i++) {
      const a = r() * Math.PI * 2, d = 280 + r() * 260;
      const warm = r() > 0.55;
      list.push({ p: new THREE.Vector3(Math.cos(a) * d, 0.5 + r() * r() * 9, Math.sin(a) * d - 60), size: 0.9 + r() * 2.2, color: warm ? new THREE.Color(1, 0.72, 0.45) : new THREE.Color(0.75, 0.85, 1), k: 0.5 + r() * 0.9 });
    }
    scene.add(glowPoints(list, 0));
  })();

  // ---------- parked rows: slots, then one instanced mesh per car, part and stretch of the lot
  const slots = [];
  const COLS = [-9.9, -6.6, -3.3, 3.3, 6.6, 9.9];
  for (const x of COLS) for (let z = -6.8; z > BUILDING_Z + 3; z -= 6.4) {
    const r = rand();
    slots.push({ model: r < 0.38 ? 'm4' : r < 0.62 ? '911' : 'urus', x: x + (rand() - 0.5) * 0.12, z: z + (rand() - 0.5) * 0.3, yaw: (rand() - 0.5) * 0.05,
      color: LOT_PAINTS[Math.floor(rand() * LOT_PAINTS.length)], on: rand() < (Math.abs(x) < 4 ? 0.65 : 0.35) });
  }
  // a few more inside the workshop, either side of the black M4
  for (const x of [-8, -4.4, 4.4, 8]) for (const z of [-100, -110]) slots.push({ model: rand() < 0.5 ? 'm4' : 'urus', x, z, yaw: x < 0 ? 0.25 : -0.25, color: LOT_PAINTS[Math.floor(rand() * 6)], on: false });

  const lotMats = {
    paint: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x0b0c0e, metalness: 0.45, roughness: 0.45 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x020305, metalness: 0.3, roughness: 0.04, envMapIntensity: 1.8 }),
    on: new THREE.MeshStandardMaterial({ color: 0x0b0e13, emissive: ICE, emissiveIntensity: 2.4, roughness: 0.2 }),
    off: new THREE.MeshStandardMaterial({ color: 0x15181d, metalness: 0.6, roughness: 0.12 }),
  };
  const shadowTex = canvasTex(128, 256, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, h / 2);
    grd.addColorStop(0, 'rgba(0,0,0,0.92)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.6)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.save(); g.scale(1, 1); g.fillStyle = grd; g.fillRect(0, 0, w, h); g.restore();
  }, false);
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, color: 0x000000, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2 });
  const shadowGeo = new THREE.PlaneGeometry(1, 1); shadowGeo.rotateX(-Math.PI / 2);

  function placeLot(parts) {
    const CH = 26;   // a separate instanced mesh per 26 m stretch, so stretches behind the camera are skipped
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
    const groups = {};
    slots.forEach(s => { const k = s.model + ':' + Math.floor(-s.z / CH); (groups[k] ||= []).push(s); });
    const shadowSlots = [];
    for (const key in groups) {
      const list = groups[key], part = parts[list[0].model];
      const mats = list.map(s => { Q.setFromAxisAngle(Y, s.yaw); P.set(s.x, 0, s.z); return new THREE.Matrix4().compose(P, Q, S); });
      const make = (geo, mat, which) => {
        if (!geo) return;
        const idx = list.map((s, i) => i).filter(which);
        if (!idx.length) return;
        const im = new THREE.InstancedMesh(geo, mat, idx.length);
        idx.forEach((i, j) => { im.setMatrixAt(j, mats[i]); if (mat === lotMats.paint) im.setColorAt(j, new THREE.Color(list[i].color)); });
        im.computeBoundingSphere(); scene.add(im);
      };
      make(part.geo.paint, lotMats.paint, () => true);
      make(part.geo.trim, lotMats.trim, () => true);
      make(part.geo.glass, lotMats.glass, () => true);
      make(part.geo.lamp, lotMats.on, i => list[i].on);
      make(part.geo.lamp, lotMats.off, i => !list[i].on);
      list.forEach((s, i) => {
        shadowSlots.push({ m: mats[i], d: part.dims });
        if (s.on) part.lamps.forEach(l => glows.push({ p: l.clone().applyMatrix4(mats[i]), size: 0.32, color: ICE, k: 1.4 }));
      });
    }
    addShadows(shadowSlots);
  }
  function addShadows(list) {
    const im = new THREE.InstancedMesh(shadowGeo, shadowMat, list.length), M = new THREE.Matrix4();
    list.forEach((s, i) => { M.copy(s.m).multiply(new THREE.Matrix4().makeScale(s.d.x * 1.35, 1, s.d.z * 1.18)); M.elements[13] = 0.012; im.setMatrixAt(i, M); });
    im.computeBoundingSphere(); im.layers.set(2); im.renderOrder = 1; scene.add(im);
  }

  // the hero cars of this set: the opening trio and the black M4 in the workshop
  const heroes = [];
  function placeHero(h, x, z, yaw = 0) {
    h.group.position.set(x, 0, z); h.group.rotation.y = yaw; scene.add(h.group); heroes.push(h);
    h.group.updateMatrixWorld(true);
    h.lamps.forEach(l => glows.push({ p: l.clone().applyMatrix4(h.group.matrixWorld), size: 0.38, color: ICE, k: 1.5 }));
    addShadows([{ m: h.group.matrixWorld.clone(), d: h.dims }]);
  }
  let glowObj = null;
  function finish() {
    glowObj = glowPoints(glows, FOG_D); scene.add(glowObj);
  }

  return { scene, floor, fu, reflectRT, textureMatrix, placeLot, placeHero, finish, get glow() { return glowObj; }, sky, heroes };
}

/* ------------------------------------------------------------------ the port */
function buildPort(ctx) {
  const { pmrem } = ctx;
  const scene = new THREE.Scene();
  const HAZE = new THREE.Color(0.6, 0.65, 0.7);
  scene.fog = new THREE.Fog(HAZE, 70, 650);
  scene.environment = (() => {
    const s = new THREE.Scene();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide,
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vD; void main(){ float h = vD.y;
        vec3 c = mix(vec3(0.42, 0.42, 0.41), vec3(1.25, 1.3, 1.34), smoothstep(-0.2, 0.05, h));
        c = mix(c, vec3(0.75, 0.85, 0.98), smoothstep(0.1, 0.9, h));
        c += vec3(1.6, 1.4, 1.1) * exp(-pow(length(vD - normalize(vec3(-0.4, 0.35, 1.0))) * 3.0, 2.0));
        gl_FragColor = vec4(c, 1.0); }` }));
    s.add(dome);
    return pmrem.fromScene(s, 0.04).texture;
  })();
  scene.environmentIntensity = 0.75;
  scene.add(new THREE.HemisphereLight(0xe8eff6, 0x55524c, 0.55));
  const sun = new THREE.DirectionalLight(0xfff1df, 1.6); sun.position.set(-30, 45, 70); scene.add(sun);
  const fill = new THREE.DirectionalLight(0xdfe8f2, 0.6); fill.position.set(10, 12, -30); scene.add(fill);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uHaze: { value: HAZE } },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uHaze; varying vec3 vD; void main(){ float h = vD.y;
      vec3 c = mix(uHaze * 0.82, vec3(0.34, 0.42, 0.52), smoothstep(0.0, 0.55, h));
      c += vec3(0.22, 0.17, 0.1) * exp(-pow(length(vD.xz - vec2(-0.35, 0.9)) * 1.6, 2.0)) * smoothstep(0.35, 0.0, h);
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }` }));
  sky.renderOrder = -10; scene.add(sky);

  const uOpen = { value: 0 };
  // the container's own surfaces darken with depth and while the doors are shut: a cheap stand-in for shadow
  function inside(mat) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uOpen = uOpen;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ = (modelMatrix * vec4(transformed, 1.0)).z;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vZ; uniform float uOpen;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nfloat dpt = smoothstep(-6.5, 6.2, vZ);\ngl_FragColor.rgb *= mix(0.02, 1.0, pow(dpt, 1.7)) * mix(0.05, 1.0, uOpen);');
    };
    return mat;
  }
  const W = 2.35, H = 2.39, L = 12, Z0 = -6, Z1 = 6;
  const steel = inside(new THREE.MeshStandardMaterial({ color: 0x2e2620, metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide, flatShading: true }));
  const floorTex = canvasTex(256, 1024, (g, w, h) => {
    g.fillStyle = '#3b2f26'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) { g.fillStyle = `rgba(0,0,0,${0.25 + Math.random() * 0.2})`; g.fillRect(x, 0, 2, h); g.fillStyle = `rgba(255,220,180,${Math.random() * 0.05})`; g.fillRect(x + 2, 0, 30, h); }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 2 + Math.random() * 30); }
  });
  const floorMat = inside(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.7, metalness: 0.15 }));
  function corrugated(len, h, pitch = 0.3, depth = 0.045) {
    const segs = Math.round(len / pitch) * 4;
    const g = new THREE.PlaneGeometry(len, h, segs, 1), pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), ph = ((x / pitch) % 1 + 1) % 1;
      const tr = ph < 0.25 ? 0 : ph < 0.5 ? (ph - 0.25) / 0.25 : ph < 0.75 ? 1 : 1 - (ph - 0.75) / 0.25;
      pos.setZ(i, tr * depth);
    }
    g.computeVertexNormals(); return g;
  }
  const lw = new THREE.Mesh(corrugated(L, H), steel); lw.rotation.y = Math.PI / 2; lw.position.set(-W / 2, H / 2, 0); scene.add(lw);
  const rw = new THREE.Mesh(corrugated(L, H), steel); rw.rotation.y = -Math.PI / 2; rw.position.set(W / 2, H / 2, 0); scene.add(rw);
  const roof = new THREE.Mesh(corrugated(L, W, 0.5, 0.03), steel); roof.rotation.set(Math.PI / 2, 0, Math.PI / 2); roof.position.set(0, H, 0); scene.add(roof);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, L), floorMat); fl.rotation.x = -Math.PI / 2; fl.position.y = 0.005; scene.add(fl);
  const back = new THREE.Mesh(corrugated(W, H, 0.3, 0.03), steel); back.position.set(0, H / 2, Z0); scene.add(back);
  const frame = inside(new THREE.MeshStandardMaterial({ color: 0x2c241f, metalness: 0.5, roughness: 0.6 }));
  const box = (w, h, d, x, y, z, m = frame) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); scene.add(b); return b; };
  box(0.16, H + 0.2, 0.22, -W / 2 - 0.08, H / 2, Z1 - 0.05); box(0.16, H + 0.2, 0.22, W / 2 + 0.08, H / 2, Z1 - 0.05);
  box(W + 0.5, 0.24, 0.22, 0, H + 0.12, Z1 - 0.05); box(W + 0.5, 0.06, 0.22, 0, 0.03, Z1 - 0.05);
  // the outside of the box, so it reads from the quay too
  const shell = new THREE.MeshStandardMaterial({ color: 0x5e3a2c, metalness: 0.4, roughness: 0.7 });
  box(0.05, H + 0.2, L, -W / 2 - 0.12, H / 2, 0, shell); box(0.05, H + 0.2, L, W / 2 + 0.12, H / 2, 0, shell); box(W + 0.3, 0.05, L, 0, H + 0.26, 0, shell);
  // doors, hinged at the outer posts
  const doorGeo = corrugated(W / 2 - 0.03, H - 0.05, 0.22, 0.035);
  const doors = [-1, 1].map(s => {
    const pivot = new THREE.Group(); pivot.position.set(s * W / 2, 0, Z1 + 0.04);
    const leaf = new THREE.Mesh(doorGeo, steel); leaf.position.set(-s * (W / 4 - 0.005), H / 2, 0); pivot.add(leaf);
    const bar = new THREE.MeshStandardMaterial({ color: 0x8b8f93, metalness: 0.9, roughness: 0.35 });
    for (const bx of [0.18, 0.42]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, H - 0.1, 8), bar); b.position.set(-s * bx, H / 2, 0.05); pivot.add(b); }
    scene.add(pivot); return { pivot, s };
  });
  // daylight seen through the door seams while they're shut
  const seam = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.1, H + 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.6, 5.2), fog: false }));
  seam.position.set(0, H / 2, Z1 + 0.3); seam.rotation.y = Math.PI; scene.add(seam);
  // daylight spilling onto the walls by the doors (kept close to the walls, so it never glares off the car)
  const mouth = new THREE.Group();
  [-1, 1].forEach(s => { const l = new THREE.PointLight(0xfff3e4, 1, 3.2, 2); l.position.set(s * 0.95, 1.9, Z1 - 0.8); mouth.add(l); });
  scene.add(mouth);

  // the quay
  const quayTex = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#6c6e70'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const v = 100 + Math.random() * 80; g.fillStyle = `rgba(${v},${v},${v},${Math.random() * 0.25})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.strokeStyle = 'rgba(40,40,40,.35)'; g.lineWidth = 3; for (let x = 0; x <= w; x += 256) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.beginPath(); g.moveTo(0, x); g.lineTo(w, x); g.stroke(); }
  });
  quayTex.wrapS = quayTex.wrapT = THREE.RepeatWrapping; quayTex.repeat.set(40, 40);
  const quay = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: quayTex, roughness: 0.92, metalness: 0.02 }));
  quay.rotation.x = -Math.PI / 2; quay.position.set(0, -0.002, 186 - 200); scene.add(quay);
  const lane = new THREE.MeshBasicMaterial({ color: 0xd7b84a });
  [-3.4, 3.4].forEach(x => { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 176), lane); l.rotation.x = -Math.PI / 2; l.position.set(x, 0.004, 95); scene.add(l); });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(3000, 2000), new THREE.MeshStandardMaterial({ color: 0x55636e, roughness: 0.22, metalness: 0.25 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, -2.2, 186 + 1000); scene.add(sea);
  box(400, 2.2, 1, 0, -1.1, 186, new THREE.MeshStandardMaterial({ color: 0x5e6062, roughness: 0.9 }));

  // container stacks along the lane
  (() => {
    const r = rng(41), cols = [0x8a3b2e, 0x2f4a66, 0x6f7377, 0xa46a2a, 0x2f5a4a, 0xc9c9c4, 0x7a2c2c, 0x3c3f45];
    const list = [];
    for (const side of [-1, 1]) for (let z = 26; z < 170; z += 13) for (let row = 0; row < 3; row++) {
      if (r() < 0.12) continue;
      const x = side * (7 + row * 2.6 + r() * 0.2), stack = 1 + Math.floor(r() * (row === 0 ? 2.2 : 3.4));
      for (let k = 0; k < stack; k++) list.push({ x, y: 1.3 + k * 2.6, z: z + r() * 0.4, c: cols[Math.floor(r() * cols.length)] });
    }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(2.44, 2.59, 12.19), new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.3 }), list.length);
    const M = new THREE.Matrix4();
    list.forEach((b, i) => { M.makeTranslation(b.x, b.y, b.z); im.setMatrixAt(i, M); im.setColorAt(i, new THREE.Color(b.c)); });
    im.computeBoundingSphere(); scene.add(im);
  })();

  // ship-to-shore cranes over the water
  (() => {
    const m = new THREE.MeshStandardMaterial({ color: 0xbac6d0, roughness: 0.6, metalness: 0.3 });
    const crane = (x, z, s = 1) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s);
      const b = (w, h, d, px, py, pz, rz = 0, rx = 0) => { const k = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); k.position.set(px, py, pz); k.rotation.set(rx, 0, rz); g.add(k); };
      for (const lx of [-8, 8]) for (const lz of [-8, 8]) b(1, 38, 1, lx, 19, lz);
      for (const lz of [-8, 8]) { b(17, 1.2, 1.2, 0, 38, lz); b(17, 0.8, 0.8, 0, 14, lz); }
      for (const lx of [-8, 8]) b(1.2, 1.2, 17, lx, 38, 0);
      b(4, 3.2, 120, 0, 40.5, 26); b(2.6, 2.6, 2.6, 0, 37.5, 2);
      b(0.9, 26, 0.9, -1.6, 51, -1); b(0.9, 26, 0.9, 1.6, 51, -1);
      const stay = (z2, y2) => { const dz = z2 + 1, dy = y2 - 64, len = Math.hypot(dz, dy); const k = new THREE.Mesh(new THREE.BoxGeometry(0.35, len, 0.35), m); k.position.set(0, (64 + y2) / 2, (-1 + z2) / 2); k.rotation.x = Math.atan2(dz, dy); g.add(k); };
      stay(60, 42); stay(84, 42); stay(-28, 42);
      scene.add(g);
    };
    crane(-14, 196, 1); crane(26, 204, 1.05); crane(66, 210, 1); crane(-56, 200, 0.95);
    // the far shore, low and pale
    const hills = new THREE.Mesh(new THREE.CylinderGeometry(900, 900, 30, 64, 1, true, -0.6, 1.2), new THREE.MeshBasicMaterial({ color: 0x9aa6af, side: THREE.BackSide }));
    hills.position.set(0, 5, 0); scene.add(hills);
  })();

  return { scene, doors, seam, uOpen, mouth, sky };
}

/* ------------------------------------------------------------------ the camera's path */
function path(keys) {
  const P = new THREE.CatmullRomCurve3(keys.map(k => new THREE.Vector3(...k.pos)), false, 'centripetal');
  const A = new THREE.CatmullRomCurve3(keys.map(k => new THREE.Vector3(...k.at)), false, 'centripetal');
  return (p, pos, look) => {
    let i = 0; while (i < keys.length - 2 && p > keys[i + 1].p) i++;
    const t = clamp01((p - keys[i].p) / (keys[i + 1].p - keys[i].p));
    const u = (i + t) / (keys.length - 1);
    P.getPoint(u, pos); A.getPoint(u, look);
    const e = t * t * (3 - 2 * t);
    return keys[i].fov + (keys[i + 1].fov - keys[i].fov) * e;
  };
}

/* ------------------------------------------------------------------ the whole thing */
export function createCinema(canvas, opts = {}) {
  const gfx = opts.gfx || 'auto';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.capture });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const DPR_MAX = opts.dpr || (gfx === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, 1.75));
  const DPR_MIN = Math.min(0.75, DPR_MAX);
  let dpr = DPR_MAX;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const ctx = { renderer, pmrem, rand: rng(7) };

  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 2000);
  camera.layers.enable(2);
  const lot = buildLot(ctx);
  const port = buildPort(ctx);

  // ---------- post: bloom for the lamps, then speed blur, the warp, vignette and grain
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: gfx === 'low' ? 0 : 4 });
  const composer = new EffectComposer(renderer, rt);
  const renderPass = new RenderPass(lot.scene, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.32, 1.1);
  const post = new ShaderPass(POST);
  // a guard before the bloom: one bad pixel (NaN or a runaway highlight) would otherwise smear across the frame
  const guard = new ShaderPass({ uniforms: { tDiffuse: { value: null } },
    vertexShader: POST.vertexShader,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb;
        if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
        gl_FragColor = vec4(min(c, vec3(80.0)), 1.0); }` });
  composer.addPass(renderPass); composer.addPass(guard); if (gfx !== 'low') composer.addPass(bloom); composer.addPass(post); composer.addPass(new OutputPass());

  // ---------- cars
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const load = (u) => new Promise((res, rej) => loader.load(at(u), g => res(g.scene), undefined, rej));
  let done = 0; const tick = () => { done++; opts.onProgress?.(done / 6); };
  const ids = Object.keys(MODELS);
  let portCar = null, shopCar = null;
  const ready = Promise.all([
    ...ids.map(id => load(MODELS[id].file).then(s => { tick(); return s; })),
    ...ids.map(id => load(MODELS[id].lot).then(s => { tick(); return s; })),
  ]).then(list => {
    const full = {}, lite = {};
    ids.forEach((id, i) => { full[id] = list[i]; lite[id] = lotParts(list[i + 3], MODELS[id]); });
    lot.placeLot(lite);
    lot.placeHero(heroCar(full.m4, MODELS.m4, PAINT.m4, maxAniso), -3.4, 0, -0.16);
    lot.placeHero(heroCar(full[911], MODELS[911], PAINT[911], maxAniso), 0, 0.6, 0);
    lot.placeHero(heroCar(full.urus, MODELS.urus, PAINT.urus, maxAniso), 3.45, 0, 0.16);
    shopCar = heroCar(full.m4, MODELS.m4, PAINT.m4Black, maxAniso);
    lot.placeHero(shopCar, 0, M4_Z, 0);
    lot.finish();
    portCar = heroCar(full.urus, MODELS.urus, PAINT.urus, maxAniso);
    portCar.group.rotation.y = Math.PI; port.scene.add(portCar.group);
    // in daylight the mirror-sharp clearcoat turns the sun into a blown-out star: soften it a little
    portCar.group.traverse(o => { if (o.isMesh && o.material.clearcoat) o.material.clearcoatRoughness = 0.16; });
    // a soft contact shadow, so it sits on the quay
    const sTex = canvasTex(128, 256, (g, w, h) => {
      g.setTransform(1, 0, 0, h / w, 0, 0);             // an ellipse that fades out before every edge
      const grd = g.createRadialGradient(w / 2, w / 2, 4, w / 2, w / 2, w / 2);
      grd.addColorStop(0, 'rgba(0,0,0,0.8)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.45)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, w); }, false);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(portCar.dims.x * 1.3, portCar.dims.z * 1.12).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: sTex, transparent: true, depthWrite: false, color: 0x000000 }));
    sh.position.y = 0.006; portCar.group.add(sh);
    // the port car's headlights as glows that travel with it
    const pg = glowPoints(portCar.lamps.map(l => ({ p: l.clone(), size: 0.16, color: ICE, k: 0.9 })), 0);
    portCar.group.add(pg); portCar.glow = pg;
    // compile both sets now, so the switch mid-scroll doesn't stall
    renderer.compile(lot.scene, camera); renderer.compile(port.scene, camera);
  });

  // ---------- planar reflection for the lot floor (the camera mirrored in the ground, oblique near plane)
  const reflectCam = new THREE.PerspectiveCamera(); reflectCam.layers.set(0);
  const _n = new THREE.Vector3(0, 1, 0), _rp = new THREE.Vector3(), _cp = new THREE.Vector3(), _rot = new THREE.Matrix4();
  const _la = new THREE.Vector3(), _tg = new THREE.Vector3(), _q = new THREE.Vector4(), _cl = new THREE.Vector4(), _pl = new THREE.Plane();
  function renderReflection() {
    const floor = lot.floor;
    _rp.setFromMatrixPosition(floor.matrixWorld); _cp.setFromMatrixPosition(camera.matrixWorld);
    _n.set(0, 1, 0);
    const view = new THREE.Vector3().subVectors(_rp, _cp); if (view.dot(_n) > 0) return;
    view.reflect(_n).negate().add(_rp);
    _rot.extractRotation(camera.matrixWorld);
    _la.set(0, 0, -1).applyMatrix4(_rot).add(_cp);
    _tg.subVectors(_rp, _la).reflect(_n).negate().add(_rp);
    reflectCam.position.copy(view); reflectCam.up.set(0, 1, 0).applyMatrix4(_rot).reflect(_n); reflectCam.lookAt(_tg);
    reflectCam.far = camera.far; reflectCam.updateMatrixWorld(); reflectCam.projectionMatrix.copy(camera.projectionMatrix);
    const tm = lot.textureMatrix;
    tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    tm.multiply(reflectCam.projectionMatrix); tm.multiply(reflectCam.matrixWorldInverse); tm.multiply(floor.matrixWorld);
    _pl.setFromNormalAndCoplanarPoint(_n, _rp).applyMatrix4(reflectCam.matrixWorldInverse);
    _cl.set(_pl.normal.x, _pl.normal.y, _pl.normal.z, _pl.constant);
    const M = reflectCam.projectionMatrix;
    _q.x = (Math.sign(_cl.x) + M.elements[8]) / M.elements[0]; _q.y = (Math.sign(_cl.y) + M.elements[9]) / M.elements[5];
    _q.z = -1.0; _q.w = (1.0 + M.elements[10]) / M.elements[14];
    _cl.multiplyScalar(2.0 / _cl.dot(_q));
    M.elements[2] = _cl.x; M.elements[6] = _cl.y; M.elements[10] = _cl.z + 1.0; M.elements[14] = _cl.w;
    floor.visible = false;
    if (lot.glow) lot.glow.material.uniforms.uScale.value = glowScale(reflectCam);
    renderer.setRenderTarget(lot.reflectRT); renderer.clear(); renderer.render(lot.scene, reflectCam); renderer.setRenderTarget(null);
    floor.visible = true;
  }
  let W = 1, H = 1, aspect = 1;
  const glowScale = (cam) => H * dpr * 0.5 * cam.projectionMatrix.elements[5];

  // ---------- size and quality
  const REFL = gfx === 'low' ? 0.35 : 0.5;
  function resize() {
    W = Math.max(1, canvas.clientWidth); H = Math.max(1, canvas.clientHeight); aspect = W / H;
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    composer.setPixelRatio(1); composer.setSize(Math.round(W * dpr), Math.round(H * dpr));
    lot.reflectRT.setSize(Math.floor(W * dpr * REFL), Math.floor(H * dpr * REFL));
    post.uniforms.uAspect.value = aspect; post.uniforms.uRes.value.set(W * dpr, H * dpr);
    lot.fu.uRes.value.set(W * dpr, H * dpr);
  }
  resize();
  // the frame rate decides the sharpness: down a step when it drops, back up when there's room
  let gT = performance.now(), gN = 0, gHold = 0;
  function govern(now) {
    if (gfx !== 'auto') return;
    gN++;
    if (now - gT < 1500) return;
    const fps = gN * 1000 / (now - gT); gT = now; gN = 0;
    if (now < gHold) return;
    if (fps < 40 && dpr > DPR_MIN) { dpr = Math.max(DPR_MIN, +(dpr - 0.25).toFixed(2)); resize(); gHold = now + 2500; }
    else if (fps > 57 && dpr < DPR_MAX) { dpr = Math.min(DPR_MAX, +(dpr + 0.25).toFixed(2)); resize(); gHold = now + 8000; }
  }

  // ---------- the story
  const lotPath = path(LOT_PATH), portPath = path(PORT_PATH);
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), last = new THREE.Vector3(), mouse = new THREE.Vector2(), mouseT = new THREE.Vector2();
  let target = 0, p = 0, time = 0, blur = 0, running = true, visible = true, lastT = performance.now(), first = true;
  function fovFor(f) {
    // keep roughly the width of a 16:10 frame on narrow screens, within reason
    if (aspect >= 1.5) return f;
    const h = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(f / 2)) * 1.55);
    return Math.min(80, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(h / 2) / aspect)));
  }
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    if (!visible) return;
    time += dt;
    // the camera follows the scroll with a little weight, like scrubbing film
    p += (target - p) * (1 - Math.exp(-dt * (RM ? 30 : 4.2)));
    if (Math.abs(target - p) < 1e-5) p = target;
    mouse.lerp(mouseT, 1 - Math.exp(-dt * 2.5));
    const inPort = p >= SWITCH;
    const fov = inPort ? portPath(p, pos, look) : lotPath(p, pos, look);
    // in the opening shot the view drifts a touch with the pointer, and breathes
    const calm = 1 - smooth(0.06, 0.16, p);
    pos.x += mouse.x * 0.45 * calm; pos.y += mouse.y * 0.12 * calm + Math.sin(time * 0.6) * 0.015 * calm;
    look.x += mouse.x * 0.2 * calm;
    const shotFov = opts.shot?.(pos, look, p);          // a fixed camera, for rendering stills
    camera.position.copy(pos); camera.lookAt(look);
    camera.fov = shotFov || fovFor(fov); camera.aspect = aspect; camera.updateProjectionMatrix();

    const speed = first ? 0 : pos.distanceTo(last) / Math.max(dt, 1e-3); last.copy(pos); first = false;
    const warp = smooth(0.735, 0.795, p) * (1 - smooth(0.805, 0.865, p));
    const flash = Math.exp(-Math.pow((p - SWITCH) / 0.007, 2)) * 0.85;
    blur = Math.max(0, blur + (Math.min(0.085, speed * 0.0026) - blur) * (1 - Math.exp(-dt * 6)));
    const U = post.uniforms;
    U.uBlur.value = RM ? 0 : blur + warp * 0.32; U.uWarp.value = warp; U.uFlash.value = flash; U.uTime.value = time;

    if (!inPort) {
      lot.sky.position.copy(camera.position);
      lot.fu.uCamPos.value.copy(camera.position);
      if (shopCar) {
        // the black M4 creeps forward to meet you as you arrive
        shopCar.group.position.z = M4_Z + easeOut((p - 0.6) / 0.16) * 0.9;
      }
      renderPass.scene = lot.scene;
      if (lot.glow) { renderReflection(); lot.glow.material.uniforms.uScale.value = glowScale(camera); }
    } else {
      port.sky.position.copy(camera.position);
      const open = easeOut((p - 0.815) / 0.085);
      port.doors.forEach(d => { d.pivot.rotation.y = -d.s * open * 1.52; });
      port.uOpen.value = 0.08 + 0.92 * open;
      port.seam.visible = open < 0.02;
      port.mouth.children.forEach(l => { l.intensity = 0.3 + open * 2.6; });
      if (portCar) {
        const k = easeOut((p - 0.86) / 0.14);
        portCar.group.position.set(0, 0, 20 - k * 12.7);
        portCar.glow.material.uniforms.uScale.value = glowScale(camera);
      }
      renderPass.scene = port.scene;
    }
    renderer.toneMappingExposure = inPort ? 0.9 : 1.0;
    bloom.threshold = inPort ? 2.6 : 1.1;
    composer.render(dt);
    govern(now);
    opts.onFrame?.(p);
  }
  requestAnimationFrame(frame);

  return {
    ready,
    setTarget(v) { target = clamp01(v); },
    jump(v) { target = p = clamp01(v); },
    get progress() { return p; },
    pointer(x, y) { mouseT.set(x, y); },
    setVisible(v) { visible = v; if (v) lastT = performance.now(); },
    resize,
    destroy() { running = false; renderer.dispose(); },
  };
}
