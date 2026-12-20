/*
  pretty-car — the showroom.
  Three cars parked on a liquid floor: a true planar reflection, rippled by gentle waves and by the pointer
  (the same water as the Vibio Tech "Mirror Hall"), plus contact shadows, headlight beams and a paint-coloured
  glow drawn straight into the floor shader. Two lighting moods share one scene: night (black liquid) and
  day (white liquid over the dotted page).
*/
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* The lineup, left to right. Sizes are the real cars' (metres); a model is scaled to its length.
   yawFix turns a model whose nose doesn't face +Z. The models are Sketchfab cars (CC BY 4.0, credited in the
   footer): `paintMat` names the body-paint material, which gets the car's paint colour (or `body`, when the
   metallic finish needs a deeper tone than the page accent) and a clearcoat, and
   `lampMat` names the headlight material, used to place the headlight glows. `lamps` is the fallback position,
   as fractions of width / height / length from the car's centre. */
export const CARS = [
  { id: 'm4', file: 'assets/models/bmw-m4.glb', length: 4.79, width: 1.89, height: 1.39, paint: '#8e9399', body: '#8a8d90',
    x: -4.1, z: 0, yawFix: 0, paintMat: /^Carboncolor$/, lampMat: /^EXT_HL_GLASS$/, lamps: { x: 0.33, y: 0.47, z: 0.485 } },
  { id: '911', file: 'assets/models/porsche.glb', length: 4.52, width: 1.85, height: 1.30, paint: '#8a1838', body: '#4d0a19',
    x: 0, z: 0.55, yawFix: 0, paintMat: /PAINT_COLOR/, lampMat: /^LIGHTS/, lamps: { x: 0.34, y: 0.52, z: 0.46 } },
  { id: 'urus', file: 'assets/models/urus.glb', length: 5.14, width: 2.02, height: 1.64, paint: '#ff6a14',
    x: 4.1, z: 0, yawFix: 0, paintMat: /Paint_Material/, lampMat: /LightEmissiveA/, lamps: { x: 0.36, y: 0.5, z: 0.48 } },
];
// Each car is aimed at the opening camera, then turned the same amount to its right, so all three read alike:
// nose toward the viewer's right, right-hand flank on show. A hovered car turns a little to look at you.
const AIM = new THREE.Vector2(0, 14);
const PARK_TURN = 0.4;
// How a car reacts: small, heavy and unhurried. Every motion is a critically damped spring, so nothing snaps or
// overshoots, and every motion is bounded: a car can only ever turn within YAW_RANGE of its parked angle and edge
// CREEP metres forward, so the cars can't reach each other whatever the pointer does (checked by `clearance`).
const REACT = {
  wakeIn: 2.6, wakeOut: 1.7,   // how fast the car wakes (lights, glow) and goes back to sleep
  turn: 1.5,                   // how fast it turns: low = slow and heavy
  face: 0.2,                   // hovered, its nose comes round this much towards you (radians)
  look: 0.5, lookMax: 0.08,    // and follows the pointer, by at most this much either way
  focus: 0.3,                  // in its own chapter it turns this much towards the camera
  hold: 0.6,                   // after the pointer leaves, it keeps watching that long before turning back
  creep: 0.12,                 // it edges this far towards you (metres)
  stance: 0.006,               // and lowers its nose this much (radians), like something about to move
  lean: 0.008,                 // body roll out of the turn, at most (radians)
};
// the only angles a car can take, relative to parked (radians): -0.3 = turned towards you, never further
const YAW_RANGE = [-Math.max(REACT.face + REACT.lookMax, REACT.focus), 0];
const parkYaw = (c) => Math.atan2(AIM.x - c.x, AIM.y - c.z) + PARK_TURN;
// a car edges forward along its line of sight to the opening camera
const creepDir = (c) => new THREE.Vector2(AIM.x - c.x, AIM.y - c.z).normalize();

const THEMES = {
  night: { base: '#000000', reflBg: '#000000', reflMin: 0.3, fres: 2.2, env: 0.95, key: 0.9, fill: 0.15,
           shadow: 0.45, far: 0, lamps: 1, beam: 0.5, glow: 0.32, dim: 0.72, glint: 0.06, envDay: 0 },
  day:   { base: '#f6f7f8', reflBg: '#f6f7f8', reflMin: 0.22, fres: 2.6, env: 0.85, key: 1.1, fill: 0.5,
           shadow: 0.42, far: 1, lamps: 0, beam: 0.14, glow: 0.22, dim: 0.25, glint: 0.02, envDay: 1 },
};

export function createShowroom(canvas, opts = {}) {
  // Quality: 'auto' renders at the screen's own sharpness and only steps down (resolution first, then the reflection)
  // if the frame rate really drops; 'full' never steps down; 'low' is the light mode for very weak devices.
  // Integrated graphics skip the 4x multisampling, which costs them about a third of the frame; at full screen
  // sharpness the edges stay clean without it. Dedicated GPUs get it on the page and in the reflection.
  const gfx = opts.gfx || 'auto';
  const igpu = !!opts.integrated;
  const AA = opts.aa ?? (gfx !== 'low' && (!igpu || window.devicePixelRatio < 1.25));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: AA, alpha: true, powerPreference: 'high-performance' });
  const DPR_MAX = gfx === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  const DPR_MIN = Math.min(1, DPR_MAX);
  let dpr = DPR_MAX;
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const REFL_MAX = gfx === 'low' ? 0.5 : igpu ? 0.75 : 0.85, REFL_MIN = 0.5;
  let REFL_SCALE = REFL_MAX;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 260);
  camera.position.set(0, 2, 13);
  camera.layers.enable(1);   // layer 1: headlight glows, seen directly but kept out of the reflection

  // ---------- Environments: a dark showroom with light strips (night) and a bright studio (day)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envDay = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const envNight = (() => {
    const s = new THREE.Scene();
    s.background = new THREE.Color(0x000000);
    const strip = (w, h, x, y, z, rx, ry, k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k * 1.04), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.rotation.set(rx, ry, 0); s.add(m);
    };
    for (let i = -2; i <= 2; i++) strip(0.5, 16, i * 2.6, 6, 0, Math.PI / 2, 0, 3.2);   // long ceiling strips → highlight lines on the paint
    strip(10, 3, 0, 2.5, -9, 0, 0, 0.7);                                                 // soft wall behind
    strip(6, 2.2, -9, 2, 2, 0, Math.PI / 2, 1.1);                                         // side softboxes
    strip(6, 2.2, 9, 2, 2, 0, -Math.PI / 2, 1.1);
    strip(14, 0.25, 0, 1.2, 10, 0, Math.PI, 1.6);                                        // a low strip in front: catches the bumpers
    return pmrem.fromScene(s, 0.02).texture;
  })();
  scene.environment = envNight;

  const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 0.2); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1); key.position.set(-4, 9, 7); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdde6ff, 0.3); fill.position.set(6, 3, 9); scene.add(fill);

  // ---------- Distant lot lights (night only): they hang in the dark and stretch into the water
  const glowTex = makeGlowTexture();
    const lampGroup = new THREE.Group(); scene.add(lampGroup);
  (() => {
    let seed = 7.31; const rnd = () => { seed = Math.sin(seed * 91.7 + 13.1) * 43758.5453; return seed - Math.floor(seed); };
    for (let i = 0; i < 46; i++) {
      const warm = rnd() > 0.6;
      const m = new THREE.SpriteMaterial({ map: glowTex, color: warm ? 0xffc890 : 0xd6e4ff, transparent: true, opacity: 0.35 + rnd() * 0.45, depthWrite: false, blending: THREE.AdditiveBlending });
      const s = new THREE.Sprite(m);
      const z = -48 - rnd() * 46, x = (rnd() - 0.5) * 150, sc = 0.5 + rnd() * 1.1;
      s.position.set(x, 1.2 + rnd() * rnd() * 4.5, z); s.scale.setScalar(sc);
      s.userData.base = m.opacity; lampGroup.add(s);
    }
  })();

  // ---------- Floor: planar reflection + waves + pointer ripples + per-car shadow, beam and glow
  const TRAIL_N = 16;
  const trail = Array.from({ length: TRAIL_N }, () => new THREE.Vector3(0, 0, -1000));
  const live = Array.from({ length: TRAIL_N }, () => new THREE.Vector3(0, 0, -1000));   // the ripples still running, packed first
  const reflectRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, samples: gfx === 'low' || igpu ? 0 : 4 });
  const reflectCam = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();
  const carA = CARS.map(() => new THREE.Vector4(0, 0, 0, 4.5));   // x, z, yaw, length
  const carB = CARS.map(() => new THREE.Vector4(2, 0, 0, 0));     // width, glow, beam, unused
  const carCol = CARS.map(c => new THREE.Color(c.paint));
  const fu = {
    tReflect: { value: reflectRT.texture }, uTexMatrix: { value: textureMatrix }, uTime: { value: 0 },
    uCamPos: { value: new THREE.Vector3() }, uBase: { value: new THREE.Color() },
    uReflMin: { value: 0.3 }, uFres: { value: 2.2 }, uShadow: { value: 0.4 }, uFar: { value: 0 },
    uBeam: { value: 0.9 }, uGlow: { value: 0.5 }, uGlint: { value: 0.05 }, uDay: { value: 0 },
    uTrail: { value: live }, uLive: { value: 0 }, uCarA: { value: carA }, uCarB: { value: carB }, uCarCol: { value: carCol },
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.ShaderMaterial({
    uniforms: fu, transparent: true,
    vertexShader: /* glsl */`uniform mat4 uTexMatrix; varying vec4 vRefl; varying vec3 vWpos;
      void main(){ vec4 wp = modelMatrix * vec4(position,1.); vWpos = wp.xyz; vRefl = uTexMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`
      #define TRAIL_N ${TRAIL_N}
      #define CARS ${CARS.length}
      uniform sampler2D tReflect; uniform float uTime, uReflMin, uFres, uShadow, uFar, uBeam, uGlow, uGlint, uDay;
      uniform vec3 uCamPos, uBase; uniform vec3 uTrail[TRAIL_N]; uniform int uLive;
      uniform vec4 uCarA[CARS]; uniform vec4 uCarB[CARS]; uniform vec3 uCarCol[CARS];
      varying vec4 vRefl; varying vec3 vWpos;
      void wave(vec2 p, vec2 d, float k, float w, float a, inout vec2 g){ g += a * k * cos(dot(d,p)*k + uTime*w) * d; }
      void main(){
        vec2 p = vWpos.xz; vec2 grad = vec2(0.0);
        wave(p, normalize(vec2( 1.0, 0.35)), 1.7, 1.30, 0.030, grad);
        wave(p, normalize(vec2(-0.6, 1.0 )), 2.4, 1.05, 0.023, grad);
        wave(p, normalize(vec2( 0.4,-1.0 )), 3.6, 1.70, 0.015, grad);
        wave(p, normalize(vec2(-1.0,-0.2 )), 5.1, 2.20, 0.009, grad);
        float crest = 0.0;
        for(int i=0;i<TRAIL_N;i++){
          if(i >= uLive) break;
          vec3 e = uTrail[i]; float age = uTime - e.z;
          float d = distance(p, e.xy); float rad = age * 2.0; float x = d - rad;
          if(abs(x) < 1.0){                       // only the thin ring itself needs the maths
            float band = exp(-x * x * 9.0); float decay = 1.0 - age / 2.6;
            vec2 dir = d > 1e-4 ? (p - e.xy) / d : vec2(0.0);
            grad += dir * (-sin(x * 9.0) * 0.075 * band * decay);
            crest += cos(x * 9.0) * band * decay;
          }
        }
        vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
        vec3 V = normalize(uCamPos - vWpos);
        vec2 ruv = vRefl.xy / vRefl.w + N.xz * 0.06;
        vec3 refl = texture2D(tReflect, clamp(ruv, 0.001, 0.999)).rgb;
        float fres = uReflMin + (1.0 - uReflMin) * pow(1.0 - clamp(dot(V, N), 0.0, 1.0), uFres);
        vec3 col = mix(uBase, refl, fres);
        // cars: contact shadow, headlight beam on the floor, paint-coloured glow when hovered
        for(int i=0;i<CARS;i++){
          vec2 d = p - uCarA[i].xy; float cy = cos(uCarA[i].z), sy = sin(uCarA[i].z);
          vec2 loc = vec2(d.x * cy - d.y * sy, d.x * sy + d.y * cy);   // x across the car, y along its nose
          float L = uCarA[i].w * 0.5, W = uCarB[i].x * 0.5;
          vec2 q = abs(loc) - vec2(W * 0.86, L * 0.9);
          float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.12;
          float sh = 1.0 - smoothstep(-0.35, 0.55, sd);
          col *= 1.0 - sh * uShadow;
          if(uCarB[i].z > 0.002){
            float ahead = loc.y - L * 0.92;
            float spread = W * 0.55 + max(ahead, 0.0) * 0.3;
            float beam = smoothstep(-0.1, 0.6, ahead) * exp(-(loc.x * loc.x) / (spread * spread) * 1.8) * exp(-max(ahead, 0.0) * 0.48);
            col += vec3(1.0, 0.97, 0.92) * beam * uCarB[i].z * uBeam * (0.35 + 0.65 * fres);
          }
          if(uCarB[i].y > 0.002){
            float glow = exp(-max(sd, 0.0) * 2.1) * (1.0 - 0.6 * sh);
            col = mix(col, col + uCarCol[i] * 0.9, glow * uCarB[i].y * uGlow * (1.0 - uDay));
            col = mix(col, mix(col, uCarCol[i], 0.5), glow * uCarB[i].y * uGlow * uDay);
          }
        }
        vec3 H = normalize(normalize(vec3(0.2, 1.0, -0.3)) + V);
        col += vec3(0.75, 0.82, 1.0) * pow(clamp(dot(N, H), 0.0, 1.0), 220.0) * uGlint;
        col += refl * max(crest, 0.0) * 0.08 - vec3(0.015) * max(-crest, 0.0) * uDay;
        float dist = length(vWpos.xz - uCamPos.xz);
        float far = smoothstep(18.0, 52.0, dist);
        col = mix(col, uBase, far * (1.0 - uFar));
        gl_FragColor = vec4(max(col, 0.0), 1.0 - far * uFar);
        #include <colorspace_fragment>
      }`,
  }));
  floor.material.toneMapped = false;   // the floor's white stays white
  floor.rotation.x = -Math.PI / 2; scene.add(floor);

  // ---------- Cars
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const cars = CARS.map((c, i) => ({
    cfg: c, i, group: new THREE.Group(), pivot: new THREE.Group(), hit: null, mats: [], lamps: [],
    dims: new THREE.Vector3(c.width, c.height, c.length),
    e: 0, eV: 0, yaw: parkYaw(c), yawV: 0, creep: 0, creepV: 0, stance: 0, stanceV: 0,
    seen: -1e9, light: 0, beam: 0, dim: 0, wasOn: false, hitHold: null,
  }));
  cars.forEach(car => {
    car.group.position.set(car.cfg.x, 0, car.cfg.z);
    car.group.rotation.y = parkYaw(car.cfg);
    car.group.add(car.pivot);
    scene.add(car.group);
    // the pointer target stays put while the car turns, so a car never slips out from under the pointer mid-turn
    car.hitHold = new THREE.Group();
    car.hitHold.position.copy(car.group.position); car.hitHold.rotation.y = parkYaw(car.cfg);
    scene.add(car.hitHold);
  });

  // measured from the vertices themselves: compressed models can carry stored part boxes that are too big
  function fit(car, root) {
    const c = car.cfg;
    root.rotation.y = THREE.MathUtils.degToRad(c.yawFix || 0);
    root.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(root, true);
    const size = box.getSize(new THREE.Vector3());
    if (size.x > size.z * 1.15 && !c.yawFix) { root.rotation.y = Math.PI / 2; root.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(root, true); box.getSize(size); }
    const s = c.length / size.z;
    root.scale.setScalar(s); root.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(root, true);
    const ctr = box.getCenter(new THREE.Vector3());
    root.position.x -= ctr.x; root.position.z -= ctr.z; root.position.y -= box.min.y;
    root.updateMatrixWorld(true);
    box.setFromObject(root, true); box.getSize(car.dims);
  }

  function setupCar(car, root) {
    fit(car, root);
    const lampPts = [[], []];   // headlight vertices, left and right, in the car's own space
    const L0 = car.dims.z, W0 = car.dims.x, _v = new THREE.Vector3();
    root.updateMatrixWorld(true);
    root.traverse(o => {
      if (!o.isMesh) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      const out = ms.map(m => {
        ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach(k => { if (m[k]) m[k].anisotropy = maxAniso; });
        let p = m;
        if (car.cfg.paintMat.test(m.name)) {
          // body paint: the car's colour under a deep clearcoat
          if (!m.isMeshPhysicalMaterial) { p = new THREE.MeshPhysicalMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(p, m); p.defines = { STANDARD: '', PHYSICAL: '' }; }
          p.color.set(car.cfg.body || car.cfg.paint); p.map = null;
          p.metalness = 0.5; p.roughness = 0.32; p.clearcoat = 1; p.clearcoatRoughness = 0.035;
          p.userData.paint = true;
        }
        const tint = car.cfg.tint?.[p.name];   // parts recoloured to match the listing, e.g. black wheels
        if (tint) { p.color.set(tint); p.map = null; p.metalness = 0.6; p.roughness = 0.3; }
        if (p.transmission > 0 || /glass|window/i.test(p.name)) {
          // glass: plain see-through instead of refraction, which would cost a whole extra render of the scene.
          // Refracting glass ignores its texture's alpha, plain see-through glass doesn't: the 911's has none over
          // the Targa's rear window, which vanished, so that texture goes. See-through glass also fades its
          // reflections, so they're strengthened: over a dark cabin, glass without them reads as a hole
          if (p.transmission > 0) p.map = null;
          p.transmission = 0; p.transparent = true; p.depthWrite = false;
          p.opacity = Math.min(p.opacity, 0.55); p.roughness = 0.02; p.metalness = 0;
          p.userData.env = 2.4;
        }
        if (p.emissive && p.emissive.getHSL({}).l > 0.01) p.userData.glow = p.emissiveIntensity;   // lamps that light up with the car
        p.userData.base = p.color ? p.color.clone() : null;
        car.mats.push(p);
        return p;
      });
      o.material = Array.isArray(o.material) ? out : out[0];
      if (car.cfg.lampMat.test(ms[0].name) && o.geometry.attributes.position) {
        const pos = o.geometry.attributes.position;
        for (let k = 0; k < pos.count; k += 3) {
          _v.fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld);
          if (_v.z > L0 * 0.3 && Math.abs(_v.x) > W0 * 0.12) lampPts[_v.x > 0 ? 1 : 0].push(_v.clone());
        }
      }
    });
    car.pivot.add(root);
    // headlights: a soft glowing core in front of each lamp
    const { width: W, height: H, length: L } = { width: car.dims.x, height: car.dims.y, length: car.dims.z };
    const lp = car.cfg.lamps;
    [-1, 1].forEach(side => {
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      const pts = lampPts[side > 0 ? 1 : 0];
      if (pts.length > 8) {   // the middle of the front-most part of that headlight, just proud of the glass
        pts.sort((a, b) => b.z - a.z);
        const front = pts.slice(0, Math.max(8, Math.floor(pts.length * 0.35)));
        const c = front.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / front.length);
        core.position.set(c.x, c.y, c.z + 0.06);
      } else core.position.set(side * W * lp.x, H * lp.y, L * lp.z + 0.05);
      core.scale.setScalar(0.62); core.renderOrder = 5; core.layers.set(1);
      car.pivot.add(core); car.lamps.push(core);
    });
    // an invisible box for pointer picking
    car.hit = new THREE.Mesh(new THREE.BoxGeometry(car.dims.x * 1.08, car.dims.y, car.dims.z * 1.04), new THREE.MeshBasicMaterial());
    car.hit.visible = false; car.hit.position.y = car.dims.y / 2; car.hit.userData.car = car;
    car.hitHold.add(car.hit);
  }

  function standIn(car) {
    // A placeholder in the car's paint, used only while its model file is missing
    const c = car.cfg, g = new THREE.Group();
    const paint = new THREE.MeshPhysicalMaterial({ color: c.paint, metalness: 0.55, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x05070a, metalness: 0.3, roughness: 0.05 });
    const tyre = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.85 });
    const body = new THREE.Mesh(new RoundedBoxGeometry(c.width, c.height * 0.46, c.length, 4, 0.18), paint);
    body.position.y = c.height * 0.36; g.add(body);
    const cab = new THREE.Mesh(new RoundedBoxGeometry(c.width * 0.8, c.height * 0.4, c.length * 0.48, 4, 0.2), glass);
    cab.position.set(0, c.height * 0.72, -c.length * 0.06); g.add(cab);
    const wg = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 28); wg.rotateZ(Math.PI / 2);
    [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([sx, sz]) => {
      const w = new THREE.Mesh(wg, tyre); w.position.set(sx * c.width * 0.44, 0.36, sz * c.length * 0.33); g.add(w);
    });
    return g;
  }

  let loaded = 0;
  const ready = Promise.all(cars.map(car => new Promise(res => {
    loader.load(car.cfg.file, gltf => { setupCar(car, gltf.scene); car.real = true; res(); },
      undefined,
      () => { setupCar(car, standIn(car)); car.real = false; res(); });
  }).then(() => { loaded++; opts.onProgress?.(loaded / cars.length); })));

  // ---------- Planar reflection (mirror the camera across the floor, oblique near plane)
  const _rN = new THREE.Vector3(0, 1, 0), _rW = new THREE.Vector3(), _cW = new THREE.Vector3(), _rot = new THREE.Matrix4();
  const _la = new THREE.Vector3(), _vw = new THREE.Vector3(), _tg = new THREE.Vector3(), _q = new THREE.Vector4(), _cl = new THREE.Vector4(), _pl = new THREE.Plane();
  const reflBg = new THREE.Color();
  function renderReflection() {
    _rW.setFromMatrixPosition(floor.matrixWorld); _cW.setFromMatrixPosition(camera.matrixWorld);
    _rot.extractRotation(floor.matrixWorld); _rN.set(0, 0, 1).applyMatrix4(_rot);
    _vw.subVectors(_rW, _cW); if (_vw.dot(_rN) > 0) return;
    _vw.reflect(_rN).negate().add(_rW);
    _rot.extractRotation(camera.matrixWorld);
    _la.set(0, 0, -1).applyMatrix4(_rot).add(_cW);
    _tg.subVectors(_rW, _la).reflect(_rN).negate().add(_rW);
    reflectCam.position.copy(_vw); reflectCam.up.set(0, 1, 0).applyMatrix4(_rot).reflect(_rN); reflectCam.lookAt(_tg);
    reflectCam.far = camera.far; reflectCam.updateMatrixWorld(); reflectCam.projectionMatrix.copy(camera.projectionMatrix);
    textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    textureMatrix.multiply(reflectCam.projectionMatrix); textureMatrix.multiply(reflectCam.matrixWorldInverse); textureMatrix.multiply(floor.matrixWorld);
    _pl.setFromNormalAndCoplanarPoint(_rN, _rW).applyMatrix4(reflectCam.matrixWorldInverse);
    _cl.set(_pl.normal.x, _pl.normal.y, _pl.normal.z, _pl.constant);
    const M = reflectCam.projectionMatrix;
    _q.x = (Math.sign(_cl.x) + M.elements[8]) / M.elements[0]; _q.y = (Math.sign(_cl.y) + M.elements[9]) / M.elements[5];
    _q.z = -1.0; _q.w = (1.0 + M.elements[10]) / M.elements[14];
    _cl.multiplyScalar(2.0 / _cl.dot(_q));
    M.elements[2] = _cl.x; M.elements[6] = _cl.y; M.elements[10] = _cl.z + 1.0; M.elements[14] = _cl.w;
    floor.visible = false;
    const bg = scene.background; scene.background = reflBg;
    renderer.setRenderTarget(reflectRT); renderer.clear(); renderer.render(scene, reflectCam); renderer.setRenderTarget(null);
    scene.background = bg; floor.visible = true;
  }

  // ---------- Theme (0 = night, 1 = day), eased
  let themeT = 0, themeTarget = 0;
  const cN = { base: new THREE.Color(THEMES.night.base), refl: new THREE.Color(THEMES.night.reflBg) };
  const cD = { base: new THREE.Color(THEMES.day.base), refl: new THREE.Color(THEMES.day.reflBg) };
  const lerp = (a, b, t) => a + (b - a) * t;
  function applyTheme() {
    const t = themeT, N = THEMES.night, D = THEMES.day;
    fu.uBase.value.lerpColors(cN.base, cD.base, t);
    reflBg.lerpColors(cN.refl, cD.refl, t);
    fu.uReflMin.value = lerp(N.reflMin, D.reflMin, t); fu.uFres.value = lerp(N.fres, D.fres, t);
    fu.uShadow.value = lerp(N.shadow, D.shadow, t); fu.uFar.value = lerp(N.far, D.far, t);
    fu.uBeam.value = lerp(N.beam, D.beam, t); fu.uGlow.value = lerp(N.glow, D.glow, t);
    fu.uGlint.value = lerp(N.glint, D.glint, t); fu.uDay.value = t;
    scene.environment = t > 0.5 ? envDay : envNight;
    scene.environmentIntensity = t > 0.5 ? lerp(N.env, D.env, t) : lerp(N.env, D.env, t);
    key.intensity = lerp(N.key, D.key, t); fill.intensity = lerp(N.fill, D.fill, t);
    hemi.intensity = lerp(0.12, 0.3, t);
    lampGroup.visible = t < 0.98;
    lampGroup.children.forEach(s => { s.material.opacity = s.userData.base * (1 - t); });
    // night keeps an opaque black canvas; day lets the dotted page show above the horizon
    scene.background = t < 0.5 ? new THREE.Color().lerpColors(cN.base, cD.base, t) : null;
    renderer.setClearColor(0x000000, 0);
  }
  applyTheme();

  // ---------- Camera: one keyframe per chapter of the page
  const look = new THREE.Vector3(0, 0.8, 0), camTarget = new THREE.Vector3(), lookTarget = new THREE.Vector3();
  let story = 0, hold = 0, aspect = 1, fovTarget = 30;
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _la2 = new THREE.Vector3(), _lb = new THREE.Vector3();
  // shift moves the picture up or down the screen (a lens shift, so the perspective stays put):
  // + pushes the cars lower to make room for type above them, - lifts them above type below.
  function keyframe(i, pos, at, out) {
    const tall = aspect < 0.9, mid = aspect < 1.35;
    out.sx = 0;
    if (i <= 0) {
      // the whole lineup, fitted to the screen width
      const half = tall ? 2.9 : 6.1;
      out.fov = tall ? 44 : 30;
      const d = half / (Math.tan(THREE.MathUtils.degToRad(out.fov / 2)) * aspect) + 2.2;
      pos.set(0, tall ? 2.3 : 2.05, d); at.set(0, tall ? 1.1 : 1.5, 0);
      out.shift = tall ? 0.17 : mid ? 0.16 : 0.02; return;
    }
    if (i <= 3) {
      const c = CARS[i - 1];
      if (mid) { pos.set(c.x + 1.3, 1.9, c.z + (tall ? 13.5 : 10.5)); at.set(c.x, 0.85, c.z); out.fov = tall ? 38 : 32; out.shift = tall ? -0.27 : -0.14; return; }
      pos.set(c.x - 1.7, 1.5, c.z + 10.2); at.set(c.x + 2.25, 0.78, c.z); out.fov = 30; out.shift = 0; return;
    }
    if (i === 4) {
      if (mid) { pos.set(-6.5, 0.6, 12.5); at.set(0.8, 1.0, 0); out.fov = tall ? 46 : 36; out.shift = tall ? -0.12 : 0.04; return; }
      pos.set(-9.2, 0.55, 11.2); at.set(1.6, 0.95, 0.2); out.fov = 30; out.shift = 0.06; out.sx = 0.24; return;
    }
    if (mid) { pos.set(0, 4.6, tall ? 24 : 19); at.set(0, 1.2, 0); out.fov = tall ? 44 : 34; out.shift = 0.12; return; }
    pos.set(0, 4.4, 16.5); at.set(0, 1.4, 0); out.fov = 30; out.shift = 0.1;
  }
  const k0 = { fov: 30, shift: 0, sx: 0 }, k1 = { fov: 30, shift: 0, sx: 0 };
  let shiftTarget = 0, shiftNow = 0, sxTarget = 0, sxNow = 0;
  function storyCamera() {
    const i0 = Math.floor(story), t = story - i0;
    const e = t * t * (3 - 2 * t);
    keyframe(i0, _a, _la2, k0); keyframe(i0 + 1, _b, _lb, k1);
    camTarget.lerpVectors(_a, _b, e); lookTarget.lerpVectors(_la2, _lb, e);
    fovTarget = k0.fov + (k1.fov - k0.fov) * e;
    shiftTarget = k0.shift + (k1.shift - k0.shift) * e;
    sxTarget = (k0.sx || 0) + ((k1.sx || 0) - (k0.sx || 0)) * e;
    // a slow dolly-in while a chapter holds
    const dir = _a.copy(lookTarget).sub(camTarget).normalize();
    camTarget.addScaledVector(dir, hold * 0.55 * (1 - e));
  }

  // ---------- Pointer: hover, click, ripples
  const raycaster = new THREE.Raycaster(); const ndc = new THREE.Vector2(); const mouse = new THREE.Vector2(), mouseT = new THREE.Vector2();
  let pointerIn = false, hovered = null, trailHead = 0, lastRx = 1e9, lastRz = 1e9, time = 0;
  function dropRipple(x, z, force) {
    if (!force && Math.hypot(x - lastRx, z - lastRz) < 0.18) return;
    trail[trailHead].set(x, z, time); trailHead = (trailHead + 1) % TRAIL_N; lastRx = x; lastRz = z;
  }
  let lastCx = 0, lastCy = 0;
  function pick(cx, cy, quiet) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(cars.filter(c => c.hit).map(c => c.hit), false);
    const ro = raycaster.ray.origin, rd = raycaster.ray.direction;
    if (!quiet && rd.y < -1e-4) { const t = -ro.y / rd.y; if (t > 0 && t < 70 && !hits.length) dropRipple(ro.x + rd.x * t, ro.z + rd.z * t); }
    return hits.length ? hits[0].object.userData.car : null;
  }
  function pointerMove(cx, cy) {
    pointerIn = true; lastCx = cx; lastCy = cy;
    mouseT.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
    const c = pick(cx, cy);
    if (c !== hovered) { hovered = c; opts.onHover?.(c ? c.i : -1); }
  }
  function pointerLeave() { pointerIn = false; mouseT.set(0, 0); if (hovered) { hovered = null; opts.onHover?.(-1); } }

  // ---------- Size
  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false); aspect = w / h; camera.aspect = aspect; camera.setViewOffset(w, h, -sxNow * w, -shiftNow * h, w, h);
    renderer.setPixelRatio(dpr);
    reflectRT.setSize(Math.floor(w * dpr * REFL_SCALE), Math.floor(h * dpr * REFL_SCALE));
  }
  resize();

  // ---------- Frame
  let first = true, introStart = -1, focusIdx = -1;
  const _p = new THREE.Vector3();
  let gT = performance.now(), gN = 0, gUp = 0, gCool = 0, gLast = 0, gFrom = Infinity, gHold = 0;
  ready.then(() => { gFrom = performance.now() + 3000; });   // loading and shader warm-up don't count
  function govern() {
    if (gfx !== 'auto') return;
    const now = performance.now();
    if (now < gFrom) { gT = now; gN = 0; return; }
    if (now - gT > 1800) {          // judged over ~2 s windows; a long pause (tab hidden, footer) starts afresh
      const fps = gN / ((now - gT) / 1000);
      if (gN > 10 && now > gCool) {
        if (fps < 42 && (dpr > DPR_MIN || REFL_SCALE > REFL_MIN)) {
          if (dpr > DPR_MIN) dpr = Math.max(DPR_MIN, +(dpr - 0.25).toFixed(2)); else REFL_SCALE = REFL_MIN;
          resize(); gCool = now + 2500; gUp = 0; gHold = now + 60000;   // don't climb straight back into the same drop
        } else if (fps > 54 && now > gHold && (dpr < DPR_MAX || REFL_SCALE < REFL_MAX)) {
          if (++gUp >= 4) {
            if (REFL_SCALE < REFL_MAX) REFL_SCALE = REFL_MAX; else dpr = Math.min(DPR_MAX, +(dpr + 0.25).toFixed(2));
            resize(); gUp = 0; gCool = now + 2500;
          }
        }
        else gUp = 0;
      }
      gT = now; gN = 0;
    }
    gN++;
  }
  function frame(dt) {
    if (performance.now() - gLast > 250) { gT = performance.now(); gN = 0; }
    gLast = performance.now(); govern();
    time += dt; fu.uTime.value = time;
    let nLive = 0;
    for (const e of trail) if (time - e.z > 0 && time - e.z < 2.6) live[nLive++].copy(e);
    fu.uLive.value = nLive;
    // theme ease
    if (themeT !== themeTarget) { themeT += Math.sign(themeTarget - themeT) * Math.min(Math.abs(themeTarget - themeT), dt * 2.2); applyTheme(); }
    // camera
    storyCamera();
    mouse.lerp(mouseT, 1 - Math.exp(-dt * 3));
    camTarget.x += mouse.x * 0.35; camTarget.y += mouse.y * 0.14;
    const k = first ? 1 : 1 - Math.exp(-dt * 4.5);
    camera.position.lerp(camTarget, k); look.lerp(lookTarget, k);
    if (Math.abs(camera.fov - fovTarget) > 0.005 || Math.abs(shiftNow - shiftTarget) > 0.0005 || Math.abs(sxNow - sxTarget) > 0.0005) {
      camera.fov += (fovTarget - camera.fov) * k; shiftNow += (shiftTarget - shiftNow) * k; sxNow += (sxTarget - sxNow) * k;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      camera.setViewOffset(w, h, -sxNow * w, -shiftNow * h, w, h);
    }
    camera.lookAt(look); first = false;
    fu.uCamPos.value.copy(camera.position);

    // the camera moves under a resting pointer, so look again what's beneath it
    if (pointerIn) { const c = pick(lastCx, lastCy, true); if (c !== hovered) { hovered = c; opts.onHover?.(c ? c.i : -1); } }

    // cars: a small, slow reaction. The car wakes, lowers its nose, edges forward and turns a little to watch
    // the pointer, then holds your gaze a moment after you leave before turning back. All springs, no snaps.
    const introT = introStart < 0 ? -1 : time - introStart;
    let maxE = 0, maxI = -1;
    cars.forEach(car => {
      if (hovered === car) car.seen = time;
      car.engaged = time - car.seen < REACT.hold;
      const wakeT = car.engaged || focusIdx === car.i ? 1 : 0;
      spring(car, 'e', wakeT, wakeT > car.e ? REACT.wakeIn : REACT.wakeOut, 1, dt);
      car.e = Math.min(1, Math.max(0, car.e));
      if (car.e > maxE) { maxE = car.e; maxI = car.i; }
    });
    cars.forEach(car => {
      const c = car.cfg, park = parkYaw(c);
      const on = car.e > 0.5;
      if (on && !car.wasOn) {   // a ring spreads out from under the bumper when a car wakes up
        _p.set(0, 0, car.dims.z * 0.55).applyAxisAngle(THREE.Object3D.DEFAULT_UP, car.group.rotation.y).add(car.group.position);
        dropRipple(_p.x, _p.z, true);
      }
      car.wasOn = on;
      // where it points: parked; turned a little towards the camera in its own chapter; or turned towards you
      // and following the pointer a touch while you hover. Always within YAW_RANGE of parked.
      let target = park;
      const dx = camera.position.x - c.x, dz = camera.position.z - c.z;
      if (car.engaged) {
        _p.set(c.x, car.dims.y * 0.5, c.z).project(camera);
        target = park - REACT.face + THREE.MathUtils.clamp((mouseT.x - _p.x) * REACT.look, -REACT.lookMax, REACT.lookMax);
      } else if (focusIdx === car.i) target = park - REACT.focus;
      spring(car, 'yaw', target, REACT.turn, 1, dt);
      const yLo = park + YAW_RANGE[0], yHi = park + YAW_RANGE[1];
      if (car.yaw < yLo) { car.yaw = yLo; car.yawV = Math.max(0, car.yawV); }
      if (car.yaw > yHi) { car.yaw = yHi; car.yawV = Math.min(0, car.yawV); }
      car.group.rotation.y = car.yaw;
      // it edges towards you and settles into a stance
      spring(car, 'creep', car.engaged ? 1 : 0, 1.5, 1, dt);
      car.creep = THREE.MathUtils.clamp(car.creep, 0, 1);
      spring(car, 'stance', car.e, 2.2, 1, dt);
      const dl = Math.hypot(dx, dz) || 1;
      const cd = car.creepDir || (car.creepDir = creepDir(c)), fwd = REACT.creep * car.creep;
      car.group.position.set(c.x + cd.x * fwd, 0, c.z + cd.y * fwd);
      const pitch = REACT.stance * car.stance, axle = car.dims.z * 0.3;
      car.pivot.rotation.set(pitch, 0, THREE.MathUtils.clamp(car.yawV * 0.02, -REACT.lean, REACT.lean));
      car.pivot.position.y = -axle * Math.sin(pitch);   // the rear wheels stay down, the nose dips
      // lights: intro flicker → idle daytime-running glow → the eyes open slowly as it wakes, and breathe
      let intro = 0;
      if (introT >= 0) {
        const s = introT - 0.25 - car.i * 0.32;
        if (s > 0) intro = s < 0.5 ? (Math.sin(s * 70) > 0 ? 1 : 0.15) * Math.min(1, s * 4) : Math.max(0, 1 - (s - 0.5) * 0.9);
      }
      const idle = introT < 0 ? 0 : Math.min(1, Math.max(0, introT - 0.4 - car.i * 0.32) * 3) * 0.22;
      const wake = car.e * car.e * (3 - 2 * car.e);
      const breath = 0.9 + 0.1 * Math.sin(time * 2.1 + car.i * 1.7);
      const light = Math.max(idle, intro, wake * breath);
      car.beam += (Math.max(intro, wake * breath) - car.beam) * Math.min(1, dt * (intro > 0.01 ? 10 : 4));
      car.light += (light - car.light) * Math.min(1, dt * (intro > 0.01 ? 14 : 5));
      // the lamp glows only show from in front: turned away, the body hides them
      const face = Math.sin(car.yaw) * dx / dl + Math.cos(car.yaw) * dz / dl;
      const show = THREE.MathUtils.smoothstep(face, -0.15, 0.4);
      car.lamps.forEach(s => { s.material.opacity = car.light * show * (1 - themeT * 0.45); s.scale.setScalar(0.45 + car.light * 0.35); });
      // others step back into the dark, slowly
      const other = car.i === maxI ? 0 : maxE;
      car.dim += (other - car.dim) * Math.min(1, dt * 2.4);
      const dimK = 1 - car.dim * lerp(THEMES.night.dim, THEMES.day.dim, themeT);
      car.mats.forEach(m => {
        if (m.userData.base) m.color.copy(m.userData.base).multiplyScalar(dimK);
        m.envMapIntensity = dimK * (m.userData.env || 1);
        if (m.userData.glow != null) m.emissiveIntensity = m.userData.glow * (0.3 + 0.9 * car.light) * dimK * dimK;   // the model's own lamps wake with it
      });
      // floor uniforms
      carA[car.i].set(car.group.position.x, car.group.position.z, car.group.rotation.y, car.dims.z);
      carB[car.i].set(car.dims.x, wake, car.beam, 0);
    });

    scene.updateMatrixWorld();
    renderReflection();
    renderer.render(scene, camera);
  }

  // ---------- Clearance check (debug): every car's real outline on the floor, from its vertices, tried against its
  // neighbours at every angle and forward position the limits above allow. Returns the smallest gap in metres.
  function footprint(car) {
    if (car.hull) return car.hull;
    car.group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(car.group.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3(), pts = [];
    car.pivot.traverse(o => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      M.multiplyMatrices(inv, o.matrixWorld);
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(M); pts.push([v.x, v.z]); }
    });
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], hi = [];
    for (const p of pts) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (hi.length > 1 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
    return (car.hull = lo.slice(0, -1).concat(hi.slice(0, -1)));
  }
  function place(hull, yaw, x, z) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return hull.map(([px, pz]) => [px * c + pz * s + x, -px * s + pz * c + z]);
  }
  function gap(A, B) {   // distance between two convex outlines; negative when they overlap
    let sep = -Infinity;
    for (const [P, Q] of [[A, B], [B, A]]) for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], nx = b[1] - a[1], nz = a[0] - b[0], l = Math.hypot(nx, nz) || 1;
      let mn = Infinity; for (const q of Q) mn = Math.min(mn, ((q[0] - a[0]) * nx + (q[1] - a[1]) * nz) / l);
      sep = Math.max(sep, mn);
    }
    if (sep <= 0) return sep;
    let d = Infinity;
    const seg = (p, a, b) => { const ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / (ex * ex + ez * ez || 1))); return Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ez * t); };
    for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (let i = 0; i < Q.length; i++) d = Math.min(d, seg(p, Q[i], Q[(i + 1) % Q.length]));
    return d;
  }
  function poses(car, steps = 16) {
    const c = car.cfg, park = parkYaw(c), cd = creepDir(c), out = [];
    for (let i = 0; i <= steps; i++) for (const k of [0, 0.5, 1]) {
      const yaw = park + YAW_RANGE[0] + (YAW_RANGE[1] - YAW_RANGE[0]) * i / steps, f = REACT.creep * k;
      out.push({ yaw, x: c.x + cd.x * f, z: c.z + cd.y * f });
    }
    return out;
  }
  function clearance() {
    let min = Infinity, worst = null;
    for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
      const PA = poses(cars[a]).map(p => ({ p, h: place(footprint(cars[a]), p.yaw, p.x, p.z) }));
      const PB = poses(cars[b]).map(p => ({ p, h: place(footprint(cars[b]), p.yaw, p.x, p.z) }));
      for (const A of PA) for (const B of PB) { const g = gap(A.h, B.h); if (g < min) { min = g; worst = { a: cars[a].cfg.id, b: cars[b].cfg.id, yawA: +(A.p.yaw - parkYaw(cars[a].cfg)).toFixed(3), yawB: +(B.p.yaw - parkYaw(cars[b].cfg)).toFixed(3) }; } }
    }
    let live = Infinity;   // and the gap right now, with the cars where they are
    for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
      const A = cars[a], B = cars[b];
      live = Math.min(live, gap(place(footprint(A), A.group.rotation.y, A.group.position.x, A.group.position.z), place(footprint(B), B.group.rotation.y, B.group.position.x, B.group.position.z)));
    }
    return { min: +min.toFixed(3), worst, live: +live.toFixed(3) };
  }

  function hoverAnchor() {
    if (!hovered) return null;
    _p.set(0, 0, hovered.dims.z * 0.25).applyAxisAngle(THREE.Object3D.DEFAULT_UP, parkYaw(hovered.cfg)).add(hovered.group.position).project(camera);
    return { i: hovered.i, x: (_p.x * 0.5 + 0.5) * canvas.clientWidth, y: (-_p.y * 0.5 + 0.5) * canvas.clientHeight };
  }

  return {
    ready, frame, resize, pointerMove, pointerLeave, hoverAnchor,
    setStory(f, h) { story = Math.max(0, Math.min(f, 5)); hold = h; },
    setFocus(i) { focusIdx = i; },
    setTheme(name, instant) { themeTarget = name === 'day' ? 1 : 0; if (instant) { themeT = themeTarget; applyTheme(); } },
    intro() { introStart = time; },
    hovered: () => (hovered ? hovered.i : -1),
    realModels: () => cars.map(c => !!c.real),
    quality: () => ({ gfx, igpu, aa: AA, dpr, max: DPR_MAX, refl: REFL_SCALE }),
    debug: { scene, camera, cars, renderer, clearance },
  };
}

// a damped spring on o[k] (velocity in o[k + 'V']): w = how quick, z = damping (1 = no overshoot)
function spring(o, k, target, w, z, dt) {
  const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
  let x = o[k], v = o[k + 'V'] || 0;
  for (let i = 0; i < n; i++) { v += (w * w * (target - x) - 2 * z * w * v) * h; x += v * h; }
  o[k] = x; o[k + 'V'] = v;
}

function makeGlowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(255,255,255,.9)');
  g.addColorStop(0.35, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
