/* pretty-car, the cinematic alternative: the page.
   Scroll → the 3D story (cinema.js); its progress → which chapter's words are on screen.
   Below the story: reveals as sections arrive, the opening panels, the enquiry, and RO / EN. */
import { createCinema, CHAPTER_AT } from './cinema.js';
import { EN, TEXT } from './i18n.js';

// Fill these in to make the contact buttons real (WhatsApp: international number, digits only)
const CONTACT = { email: '', whatsapp: '' };

const root = document.documentElement;
const story = document.querySelector('.story');
const stage = story.querySelector('.stage');
const chaps = [...story.querySelectorAll('.chap')];
const railBtns = [...story.querySelectorAll('.rail button')];
const cue = story.querySelector('.cue');
const veil = story.querySelector('.veil');
const top = document.querySelector('.top');
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const q = new URLSearchParams(location.search);

/* ---------- language: Romanian is captured from the page, English comes from i18n.js */
const meta = document.querySelector('meta[name="description"]');
const RO = { title: document.title, desc: meta.content };
const ROL = {}, ROA = {};
document.querySelectorAll('[data-i18n]').forEach(el => { RO[el.dataset.i18n] ??= el.innerHTML; });
document.querySelectorAll('[data-i18n-label]').forEach(el => { ROL[el.dataset.i18nLabel] ??= el.getAttribute('aria-label'); });
document.querySelectorAll('[data-i18n-alt]').forEach(el => { ROA[el.dataset.i18nAlt] ??= el.getAttribute('alt'); });
let lang = 'ro';
const T = () => TEXT[lang];

function setLang(next) {
  lang = next === 'en' ? 'en' : 'ro';
  const D = lang === 'en' ? EN : RO;
  root.lang = lang;
  document.title = D.title; meta.content = D.desc;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const v = lang === 'en' ? EN[el.dataset.i18n] : RO[el.dataset.i18n];
    if (v != null && el.innerHTML !== v) { el.innerHTML = v; if (el.matches('.gh, .sh')) ghost(el); }
  });
  document.querySelectorAll('[data-i18n-label]').forEach(el => {
    const k = el.dataset.i18nLabel, v = lang === 'en' ? EN[k] : ROL[k];
    if (v) el.setAttribute('aria-label', v);
  });
  document.querySelectorAll('[data-i18n-alt]').forEach(el => {
    const k = el.dataset.i18nAlt, v = lang === 'en' ? EN[k] : ROA[k];
    if (v) el.setAttribute('alt', v);
  });
  railBtns.forEach((b, i) => b.setAttribute('aria-label', `${T().chapter} ${i + 1}`));
  document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  wireContact();
  try { sessionStorage.setItem('pc.lang', lang); } catch {}
}
document.querySelectorAll('.lang button').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));

/* ---------- headings carry a copy of their own text for the ghost layers of the reveal */
function ghost(el) { el.dataset.ghost = el.innerText.trim(); }
document.querySelectorAll('.gh, .sh').forEach(ghost);
document.fonts?.ready.then(() => document.querySelectorAll('.gh, .sh').forEach(ghost));

/* ---------- the story */
let loaded = false, cur = -1, lastScroll = performance.now();
const cinema = createCinema(stage.querySelector('.cinema'), {
  gfx: q.get('gfx') || 'auto',
  onProgress: (f) => veil.style.setProperty('--p', f.toFixed(3)),
  onFrame: (p) => chapterFor(p),
});
if (q.has('debug')) window.cinema = cinema;
cinema.ready.then(() => { veil.classList.add('gone'); loaded = true; }).catch(err => { console.error(err); veil.classList.add('gone'); });

function storyRange() { return story.offsetHeight - innerHeight; }
function storyP() { const r = story.getBoundingClientRect(); return Math.min(1, Math.max(0, -r.top / Math.max(1, storyRange()))); }

function chapterFor(p) {
  let i = 0;
  for (let k = 0; k < CHAPTER_AT.length; k++) if (p >= CHAPTER_AT[k] - 0.002) i = k;
  if (i !== cur) show(i);
  // the scroll cue: only on the opening shot, once the cars are in, after a moment's stillness
  const still = performance.now() - lastScroll;
  cue.classList.toggle('on', loaded && p < 0.03 && still > 900);
}
function show(i) {
  const old = chaps[cur];
  if (old) {
    old.classList.remove('on'); old.classList.add('off'); old.setAttribute('aria-hidden', 'true');
    clearTimeout(old._t); old._t = setTimeout(() => old.classList.remove('off'), 470);
  }
  const n = chaps[i];
  clearTimeout(n._t); n.classList.remove('off');
  void n.offsetWidth;            // restart the arrival animation
  n.classList.add('on'); n.removeAttribute('aria-hidden');
  railBtns.forEach((b, k) => { b.classList.toggle('on', k === i); b.toggleAttribute('aria-current', k === i); });
  cur = i;
}
chaps.forEach(c => c.setAttribute('aria-hidden', 'true'));

// where each chapter sits on the scroll, for the rail and the cue (a little inside its stretch)
const CH_GO = [0, 0.2, 0.42, 0.66, 0.94];
function goTo(i) {
  const y = story.offsetTop + CH_GO[i] * storyRange();
  scrollTo({ top: y + (i ? 2 : 0), behavior: RM ? 'auto' : 'smooth' });
}
railBtns.forEach(b => b.addEventListener('click', () => goTo(+b.dataset.go)));
cue.addEventListener('click', () => goTo(1));

function onScroll() {
  lastScroll = performance.now();
  cinema.setTarget(storyP());
  const r = story.getBoundingClientRect();
  cinema.setVisible(r.bottom > 0);
  top.classList.toggle('solid', r.bottom <= top.offsetHeight + 1);
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', () => { cinema.resize(); onScroll(); });
stage.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') cinema.pointer((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); });
stage.addEventListener('pointerleave', () => cinema.pointer(0, 0));

/* ---------- reveals: once, as each piece comes into view */
const io = new IntersectionObserver((entries) => {
  entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
}, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 });
document.querySelectorAll('.gh, .rv, .im').forEach(el => io.observe(el));

/* ---------- "choose your car": the panel under the pointer (or focus) opens */
const panels = [...document.querySelectorAll('.panel')];
function openPanel(p) { panels.forEach(x => x.classList.toggle('is-open', x === p)); }
panels.forEach(p => {
  p.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') openPanel(p); });
  p.addEventListener('focus', () => openPanel(p));
  p.addEventListener('click', (e) => { if (!p.classList.contains('is-open')) { e.preventDefault(); openPanel(p); } });
});

/* ---------- enquiries: which car (or selling), written into WhatsApp / email */
let enquiry = '';
const picked = document.querySelector('.picked');
document.querySelectorAll('[data-enquire]').forEach(a => a.addEventListener('click', () => { enquiry = a.dataset.enquire; wireContact(); }));
function wireContact() {
  const t = T();
  const label = enquiry === 'sell' ? t.sell : enquiry;
  picked.hidden = !enquiry;
  picked.querySelector('b').textContent = label;
  const msg = enquiry === 'sell' ? t.sell + '.' : enquiry ? t.about(enquiry) : t.hello;
  document.querySelectorAll('[data-contact="whatsapp"]').forEach(a => {
    if (CONTACT.whatsapp) { a.href = `https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(msg)}`; a.target = '_blank'; a.rel = 'noopener'; }
  });
  document.querySelectorAll('[data-contact="email"]').forEach(a => {
    if (CONTACT.email) a.href = `mailto:${CONTACT.email}?subject=${encodeURIComponent(t.subject)}&body=${encodeURIComponent(msg)}`;
  });
}

/* ---------- start */
setLang(q.get('lang') || (() => { try { return sessionStorage.getItem('pc.lang'); } catch { return null; } })() || 'ro');
onScroll();
show(0);
