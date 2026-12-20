import { createShowroom, CARS } from './showroom.js';
import { split, cycleWords, scramble } from './dissolve.js';
import { EN, TEXT } from './i18n.js';

/* Contact details: fill these in and the two buttons in the last chapter start working. */
const CONTACT = {
  email: '',        // e.g. 'sales@your-domain.com'
  whatsapp: '',     // international number, digits only, e.g. '447700900123'
};
const CAR_NAMES = ['BMW M4 Competition', 'Porsche 911 Targa 4S', 'Lamborghini Urus Performante'];
const CAR_ANCHORS = ['#m4', '#targa', '#urus'];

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

// ---------- Showroom
const veil = document.querySelector('.veil');
const show = createShowroom(document.querySelector('.stage'), {
  gfx, integrated: isIntegratedGpu(), reducedMotion: RM,
  onProgress: (p) => veil.style.setProperty('--p', p),
});
window.__show = show;   // handy for tuning in the console

// ---------- Language: Romanian first (the page as written), English from i18n.js. ?lang=en|ro picks one; a choice
// made with the RO / EN switch holds for the rest of the visit, and a new visit starts in Romanian again.
const RO = { title: document.title, desc: document.querySelector('meta[name="description"]').content };
document.querySelectorAll('[data-i18n]').forEach(el => { RO[el.dataset.i18n] ??= el.innerHTML; });
document.querySelectorAll('[data-i18n-label]').forEach(el => { RO[el.dataset.i18nLabel] ??= el.getAttribute('aria-label'); });
let lang = 'ro';
const T = () => TEXT[lang];

// ---------- Theme
const modeBtns = [...document.querySelectorAll('.mode button[data-mode]')];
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
// Text is scrubbed by the scroll, as on the Liana Ungur site: every frame each word and block takes its look from
// where its panel is on screen, never from an animation in progress, so nothing can be left half-way when the
// scroll stops (the old letter-by-letter dissolve, keyed to the camera's progress, could freeze mid-screen).
// A panel's heading words slide in from the left and its blocks rise in, one after another, over the last
// half-screen of its arrival; pinned, it's whole and still; leaving, it lifts and fades, top first.
// And when the scroll comes to rest between two chapters, the text eases to whole for the chapter that fills
// most of the screen and away for the other, so the page never rests on half-faded words.
const sections = [...document.querySelectorAll('.ch')];
function partsOf(inner) {
  const out = [];
  const walk = (el) => {
    for (const k of el.children) {
      if (k.matches('.hero-top, .hero-foot')) walk(k);
      else if (k.matches('[data-dissolve]')) { split(k); k.querySelectorAll('.w').forEach(w => out.push({ el: w, word: true })); }
      else if (k.matches('.specs, .steps')) [...k.children].forEach(c => out.push({ el: c }));
      else out.push({ el: k, fade: k.classList.contains('hint') });   // the hint is placed by its own transform
    }
  };
  walk(inner);
  return out;
}
const chapters = sections.map(s => ({
  el: s, inner: s.querySelector('.ch-in'), parts: partsOf(s.querySelector('.ch-in')),
  specs: [...s.querySelectorAll('.specs dd')],
  car: s.dataset.car != null ? +s.dataset.car : -1,
  key: '', live: false, gone: false, vin: -1, vout: -1,
}));
let lastScroll = 0;
addEventListener('scroll', () => { lastScroll = performance.now(); }, { passive: true });
const ENTER = 0.5, LEAVE = 0.42;   // a panel's text arrives over its last half-screen in, and is gone 42% of a screen out
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), ease = (v) => v * v * (3 - 2 * v);
function reveal(c, intro, dt, resting) {
  const top = c.inner.getBoundingClientRect().top;   // 0 while pinned, > 0 arriving from below, < 0 leaving above
  const gone = top >= vh || top <= -vh;
  if (gone !== c.gone) { c.el.classList.toggle('is-gone', gone); c.gone = gone; }
  const live = Math.abs(top) < vh * 0.2;
  if (live && !c.live) c.specs.forEach((dd, k) => setTimeout(() => scramble(dd, 650), 90 * k));
  if (live !== c.live) { c.el.classList.toggle('is-live', live); c.live = live; }
  let tin = RM ? 1 : clamp01(1 - top / (vh * ENTER)), tout = RM ? 0 : clamp01(-top / (vh * LEAVE));
  if (gone || c.vin < 0) { c.vin = tin; c.vout = tout; }
  if (gone) return;
  if (resting && top !== 0) {   // at rest between chapters, the one filling most of the screen shows, the other goes
    if (Math.abs(top) < vh * 0.5) { tin = 1; tout = 0; } else if (top > 0) tin = 0; else tout = 1;
  }
  const k = 1 - Math.exp(-dt * (resting ? 5 : 18));   // follows the scroll closely; settles unhurried
  c.vin += (tin - c.vin) * k; c.vout += (tout - c.vout) * k;
  if (Math.abs(tin - c.vin) < 0.002) c.vin = tin;
  if (Math.abs(tout - c.vout) < 0.002) c.vout = tout;
  const inn = Math.min(c.vin, intro), out = c.vout;
  const key = inn.toFixed(3) + '/' + out.toFixed(3);
  if (key === c.key) return;
  c.key = key;
  c.inner.style.setProperty('--d', Math.max(1 - inn, out).toFixed(3));   // the scrim behind the words goes with them
  const n = c.parts.length;
  c.parts.forEach((p, k) => {
    const lag = n > 1 ? (k / (n - 1)) * 0.45 : 0;
    const l = ease(clamp01((inn - lag) / 0.55)), o = ease(clamp01((out - lag) / 0.55));
    const st = p.el.style;
    if (l >= 1 && o <= 0) { if (p.on) { st.opacity = ''; st.transform = ''; st.filter = ''; p.on = false; } return; }
    p.on = true;
    st.opacity = (l * (1 - o)).toFixed(3);
    if (!p.fade) {
      const x = p.word ? (1 - l) * -26 : 0, y = p.word ? -o * 26 : (1 - l) * 34 - o * 20;
      st.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    }
    st.filter = p.word && o > 0.02 ? `blur(${(o * 6).toFixed(1)}px)` : '';
  });
}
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
let introStart = RM ? 0 : -1;
setTimeout(() => { if (introStart < 0) introStart = performance.now(); }, 9000);   // never leave the hero blank
const verb = document.querySelector('.verb');
let verbCycle = null;
function setVerb() {
  if (verbCycle) return verbCycle.refresh();
  verb.textContent = T().verbs[0]; verb._chars = null; split(verb);
}

show.ready.then(() => {
  veil.classList.add('is-done'); document.body.classList.add('is-ready');
  setTimeout(() => {
    show.intro(); introStart = performance.now();
    if (!RM) verbCycle = cycleWords(verb, () => T().verbs, 2300);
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
// (the floating WhatsApp button is one of the [data-contact] links: until a number is set it opens the contact chapter)
const picked = document.querySelector('.picked');
let enquiry = '';   // '' = a plain viewing request, 'sell', or a car's name
function wireContact() {
  const t = T(), subject = !enquiry ? t.subject : enquiry === 'sell' ? t.sell : t.about(enquiry);
  if (enquiry) picked.querySelector('b').textContent = enquiry === 'sell' ? t.sell : enquiry;
  document.querySelectorAll('[data-contact]').forEach(a => {
    if (a.dataset.contact === 'email' && CONTACT.email) a.href = `mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}`;
    if (a.dataset.contact === 'whatsapp' && CONTACT.whatsapp) { a.href = `https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(t.hello(subject))}`; a.target = '_blank'; a.rel = 'noopener'; }
  });
}
document.querySelectorAll('[data-enquire]').forEach(a => a.addEventListener('click', () => {
  enquiry = a.dataset.enquire;
  picked.hidden = false;
  wireContact();
}));

// ---------- Switching language
const langBtns = [...document.querySelectorAll('.lang button')];
function setLang(next) {
  lang = next === 'en' ? 'en' : 'ro';
  const S = lang === 'en' ? EN : RO, txt = (k) => S[k] ?? RO[k];
  root.lang = lang;
  document.title = txt('title');
  document.querySelector('meta[name="description"]').content = txt('desc');
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const html = txt(el.dataset.i18n);
    if (html == null || el.innerHTML === html) return;
    el.innerHTML = html;
    if (el.matches('[data-dissolve]')) { el._chars = null; split(el); }
    if (el.dataset.final) { cancelAnimationFrame(el._sr); delete el.dataset.final; }   // spec figures re-scramble to the new text
  });
  document.querySelectorAll('[data-i18n-label]').forEach(el => { const v = txt(el.dataset.i18nLabel); if (v) el.setAttribute('aria-label', v); });
  langBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  // the headings were rebuilt, so the words the scroll moves are new
  chapters.forEach(c => { c.parts = partsOf(c.inner); c.key = ''; });
  setVerb();
  wireContact();
  if (tagName && hoverIdx >= 0) tagName.textContent = CAR_NAMES[hoverIdx];
  measure();
  try { sessionStorage.setItem('pc.lang', lang); } catch {}
}
langBtns.forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));

// ---------- Tag that follows a hovered car
const tag = document.querySelector('.tag'), tagName = tag.querySelector('.tag-name');

// ---------- Scroll cue: on the first screen once the cars are in, and again whenever the visitor stops for a few
// seconds anywhere before the last chapter; it hides the moment they scroll. A click takes them one chapter on.
const cue = document.querySelector('.cue');
let cueOn = false, cueNext = 1;
cue.addEventListener('click', () => {
  const s = sections[Math.min(sections.length - 1, cueNext)];
  if (s) s.scrollIntoView({ behavior: RM ? 'auto' : 'smooth' });
});

// ---------- Loop
const paints = CARS.map(c => c.paint);
let lastY = scrollY, vel = 0, lastV = 99, curAccent = '', railOn = -1, last = performance.now();
measure();
addEventListener('resize', measure);
{
  const q = qs.get('lang'); let saved = null;
  try { saved = sessionStorage.getItem('pc.lang'); } catch {}
  const want = q || saved || 'ro';
  if (want === 'en') setLang('en'); else { root.lang = 'ro'; setVerb(); wireContact(); }
}
new ResizeObserver(measure).observe(document.querySelector('.story'));

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000), rdt = Math.min(0.3, (now - last) / 1000); last = now;   // rdt: real time, so text settles on time on a slow machine too
  const y = scrollY;

  // scroll speed → echo behind the big type
  vel += ((y - lastY) - vel) * 0.18; lastY = y;
  const v = Math.max(-46, Math.min(46, vel));
  if (Math.abs(v - lastV) > 0.08) { root.style.setProperty('--v', v.toFixed(2)); root.style.setProperty('--va', Math.abs(v).toFixed(2)); lastV = v; }

  const { f, hold } = storyAt(y);
  show.setStory(f, hold);

  // chapters: the text follows the scroll (see reveal); the camera turns to a car while its chapter is up
  const intro = RM ? 1 : introStart < 0 ? 0 : clamp01((now - introStart - 200) / 1300);
  let focus = -1;
  const resting = now - lastScroll > 220;
  chapters.forEach((c, i) => {
    reveal(c, i === 0 ? intro : 1, rdt, resting);
    if (c.car >= 0 && chapterD(i, f)[0] < 0.65) focus = c.car;
  });
  show.setFocus(focus);

  const ri = Math.max(0, Math.min(railLinks.length - 1, Math.round(f)));
  const lastCh = sections.length - 1, idle = now - lastScroll;
  const wantCue = intro >= 1 && f < lastCh - 0.5 && (y < 8 ? idle > 200 : idle > 2600);
  if (wantCue !== cueOn) { cue.classList.toggle('is-on', wantCue); cueOn = wantCue; }
  cueNext = Math.min(lastCh, Math.floor(f + 0.5) + 1);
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
