import { createShowroom, CARS } from './showroom.js';
import { split, dissolve, cycleWords, scramble } from './dissolve.js';

/* Contact details: fill these in and the two buttons in the last chapter start working. */
const CONTACT = {
  email: '',        // e.g. 'sales@your-domain.com'
  whatsapp: '',     // international number, digits only, e.g. '447700900123'
};
const CAR_NAMES = ['BMW X6 M Competition', 'Porsche 911 Carrera GTS', 'Lamborghini Urus SE'];
const CAR_ANCHORS = ['#x6', '#gts', '#urus'];

const root = document.documentElement;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const qs = new URLSearchParams(location.search);

// ?gfx=full|low pins the quality; otherwise it adapts to the frame rate (see showroom.js)
const gfx = qs.get('gfx') || 'auto';
function isIntegratedGpu() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /intel|uhd|iris|mali|adreno|powervr|swiftshader|llvmpipe|basic render/i.test(name);
  } catch { return true; }
}
// phones get the 2K-texture copies of the cars
const light = matchMedia('(max-width: 900px), (pointer: coarse)').matches;

// ---------- Showroom
const veil = document.querySelector('.veil');
const show = createShowroom(document.querySelector('.stage'), {
  gfx, light, integrated: isIntegratedGpu(), reducedMotion: RM,
  onProgress: (p) => veil.style.setProperty('--p', p),
});
window.__show = show;   // handy for tuning in the console

// ---------- Theme
const modeBtns = [...document.querySelectorAll('.mode button')];
function setMode(mode, instant) {
  const day = mode === 'day';
  root.classList.toggle('theme-day', day); root.classList.toggle('theme-night', !day);
  modeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  document.querySelector('meta[name="theme-color"]').content = day ? '#ffffff' : '#000000';
  show.setTheme(mode, instant);
  try { localStorage.setItem('pc.theme', mode); } catch {}
}
setMode(root.classList.contains('theme-day') ? 'day' : 'night', true);
modeBtns.forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));

// ---------- Chapters
const sections = [...document.querySelectorAll('.ch')];
const chapters = sections.map(s => ({
  el: s, inner: s.querySelector('.ch-in'),
  heads: [...s.querySelectorAll('[data-dissolve]')],
  specs: [...s.querySelectorAll('.specs dd')],
  car: s.dataset.car != null ? +s.dataset.car : -1,
  d: -1, dir: 1, live: false,
}));
chapters.forEach(c => c.heads.forEach(split));
const railLinks = [...document.querySelectorAll('.rail a')];
const footer = document.querySelector('.foot');

let vh = innerHeight, tops = [], footTop = Infinity;
function measure() {
  vh = innerHeight;
  tops = sections.map(s => ({ top: s.getBoundingClientRect().top + scrollY, hold: Math.max(1, s.offsetHeight - vh) }));
  footTop = footer.getBoundingClientRect().top + scrollY;
  show.resize();
}
function storyAt(y) {
  for (let i = sections.length - 1; i >= 0; i--) {
    const a = tops[i].top;
    if (y >= a) {
      const b = a + tops[i].hold;
      if (y <= b || i === sections.length - 1) return { f: i, hold: Math.min(1, (y - a) / tops[i].hold) };
      return { f: i + Math.min(1, (y - b) / vh), hold: 1 };
    }
  }
  return { f: 0, hold: 0 };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function chapterD(i, f) {
  if (f <= i - 1) return [1, -1];
  if (f < i) return [1 - smooth(0.42, 0.96, f - (i - 1)), -1];
  if (f === i) return [0, 1];
  if (f < i + 1) return [smooth(0, 0.42, f - i), 1];
  return [1, 1];
}

// ---------- Hero intro and the cycling verb
let introD = RM ? 0 : 1, introStart = -1;
const verb = document.querySelector('.verb');
split(verb);

show.ready.then(() => {
  veil.classList.add('is-done');
  setTimeout(() => {
    show.intro(); introStart = performance.now();
    if (!RM) cycleWords(verb, ['buy', 'sell', 'part-exchange', 'source'], 2300);
  }, 350);
});

// ---------- Pointer
let mx = innerWidth / 2, my = innerHeight * 0.3, lastMove = 0, hoverIdx = -1;
addEventListener('pointermove', (e) => {
  mx = e.clientX; my = e.clientY; lastMove = performance.now();
  if (scrollY < footTop - 2) show.pointerMove(e.clientX, e.clientY);
}, { passive: true });
document.documentElement.addEventListener('pointerleave', () => show.pointerLeave());
addEventListener('click', (e) => {
  if (e.target.closest('a, button, input, label, select, textarea')) return;
  const i = show.hovered();
  if (i >= 0) document.querySelector(CAR_ANCHORS[i]).scrollIntoView({ behavior: RM ? 'auto' : 'smooth' });
});

// ---------- Enquiries carry the car's name to the contact buttons
const picked = document.querySelector('.picked');
let subject = 'Viewing request';
function wireContact() {
  document.querySelectorAll('[data-contact]').forEach(a => {
    if (a.dataset.contact === 'email' && CONTACT.email) a.href = `mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}`;
    if (a.dataset.contact === 'whatsapp' && CONTACT.whatsapp) { a.href = `https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(`Hello pretty-car, ${subject.toLowerCase()}.`)}`; a.target = '_blank'; a.rel = 'noopener'; }
  });
}
document.querySelectorAll('[data-enquire]').forEach(a => a.addEventListener('click', () => {
  const what = a.dataset.enquire;
  subject = what === 'Selling my car' ? 'Selling my car' : `Enquiry about the ${what}`;
  picked.hidden = false; picked.querySelector('b').textContent = what;
  wireContact();
}));
wireContact();

// ---------- Tag that follows a hovered car
const tag = document.querySelector('.tag'), tagName = tag.querySelector('.tag-name');

// ---------- Loop
const paints = CARS.map(c => c.paint);
let lastY = scrollY, vel = 0, lastV = 99, curAccent = '', railOn = -1, last = performance.now();
measure();
addEventListener('resize', measure);
new ResizeObserver(measure).observe(document.querySelector('.story'));

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const y = scrollY;

  // scroll speed → echo behind the big type
  vel += ((y - lastY) - vel) * 0.18; lastY = y;
  const v = Math.max(-46, Math.min(46, vel));
  if (Math.abs(v - lastV) > 0.08) { root.style.setProperty('--v', v.toFixed(2)); root.style.setProperty('--va', Math.abs(v).toFixed(2)); lastV = v; }

  const { f, hold } = storyAt(y);
  show.setStory(f, hold);

  if (introStart >= 0 && introD > 0) introD = Math.max(0, 1 - (now - introStart - 300) / 1500);

  // chapters: letters condense in, hold, then evaporate
  let focus = -1;
  chapters.forEach((c, i) => {
    let [d, dir] = chapterD(i, f);
    if (i === 0 && introD > 0) { d = Math.max(d, introD); dir = introD > 0.001 && d === introD ? -1 : dir; }
    if (Math.abs(d - c.d) > 0.0005 || dir !== c.dir) {
      c.heads.forEach(h => dissolve(h, d, dir));
      c.inner.style.setProperty('--d', d.toFixed(4)); c.inner.style.setProperty('--dir', dir);
      const live = d < 0.5;
      if (live && !c.live) c.specs.forEach((dd, k) => setTimeout(() => scramble(dd, 650), 90 * k));
      c.live = live;
      c.el.classList.toggle('is-live', live);
      c.el.classList.toggle('is-gone', d >= 0.999);
      c.d = d; c.dir = dir;
    }
    if (c.car >= 0 && d < 0.65) focus = c.car;
  });
  show.setFocus(focus);

  const ri = Math.max(0, Math.min(railLinks.length - 1, Math.round(f)));
  if (ri !== railOn) { railLinks.forEach((a, k) => { a.classList.toggle('is-on', k === ri); if (k === ri) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); }); railOn = ri; }

  // hover: accent, cursor, tag
  const h = show.hovered();
  if (h !== hoverIdx) { hoverIdx = h; document.body.classList.toggle('on-car', h >= 0); if (h >= 0) tagName.textContent = CAR_NAMES[h]; }
  const accentIdx = h >= 0 ? h : focus;
  const accent = accentIdx >= 0 ? paints[accentIdx] : '';
  if (accent !== curAccent) { if (accent) root.style.setProperty('--car', accent); else root.style.removeProperty('--car'); curAccent = accent; }
  const anchor = h >= 0 && h !== focus ? show.hoverAnchor() : null;
  if (anchor) { tag.style.transform = `translate(${anchor.x.toFixed(1)}px, ${anchor.y.toFixed(1)}px) translate(-50%, 18px)`; tag.classList.add('is-on'); }
  else tag.classList.remove('is-on');

  // dotted background: the lens follows the pointer, and drifts by itself when the pointer rests
  if (root.classList.contains('theme-day')) {
    let lx = mx, ly = my;
    const idle = now - lastMove;
    if (idle > 2500 && !RM) { const t = now / 1000, k = Math.min(1, (idle - 2500) / 1500); lx += (innerWidth * (0.5 + 0.32 * Math.sin(t * 0.31)) - mx) * k; ly += (innerHeight * (0.32 + 0.16 * Math.sin(t * 0.53)) - my) * k; }
    root.style.setProperty('--mx', lx.toFixed(0) + 'px'); root.style.setProperty('--my', ly.toFixed(0) + 'px');
  }

  // the footer covers the showroom completely: skip the 3D frame
  if (y < footTop - 1) show.frame(dt);
}
requestAnimationFrame(loop);
