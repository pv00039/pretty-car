/*
  Disappearing type. A heading is split into letters; dissolve(el, d, dir) takes it from whole (d = 0) to gone (d = 1):
  each letter blurs, drifts and fades on its own, roughly left to right, so a line evaporates rather than fading.
  dir +1 lifts the letters away (leaving), -1 brings them up from below (arriving).
*/
const SPREAD = 0.55;

export function split(el) {
  if (el._chars) return el._chars;
  const label = el.textContent.replace(/\s+/g, ' ').trim();
  const chars = [];
  let seed = [...label].reduce((a, ch) => a + ch.charCodeAt(0), 7);
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const walk = (node) => {
    [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(part => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
          const w = document.createElement('span'); w.className = 'w';
          [...part].forEach(ch => {
            const s = document.createElement('span'); s.className = 'c'; s.textContent = ch;
            w.appendChild(s); chars.push({ el: s, r: rnd() });
          });
          frag.appendChild(w);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
    });
  };
  walk(el);
  const n = chars.length;
  chars.forEach((c, i) => {
    const o = n > 1 ? i / (n - 1) : 0;
    c.k = Math.min(1, o * 0.62 + c.r * 0.38);
    c.dx = (c.r - 0.5) * 70;
    c.dy = 34 + c.r * 70;
    c.rot = (c.r - 0.5) * 26;
    c.el.setAttribute('aria-hidden', 'true');
  });
  el.setAttribute('aria-label', label);
  el._chars = chars; el._d = -1;
  return chars;
}

export function dissolve(el, d, dir = 1) {
  const chars = split(el);
  d = Math.max(0, Math.min(1, d));
  if (Math.abs(el._d - d) < 0.0015 && el._dir === dir) return;
  el._d = d; el._dir = dir;
  for (const c of chars) {
    let t = (d - c.k * SPREAD) / (1 - SPREAD);
    t = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
    const s = c.el.style;
    if (t === 0) { if (c.on) { s.opacity = ''; s.filter = ''; s.transform = ''; c.on = false; } continue; }
    c.on = true;
    s.opacity = (1 - t).toFixed(3);
    s.filter = `blur(${(t * 11).toFixed(2)}px)`;
    s.transform = `translate3d(${(c.dx * t).toFixed(1)}px,${(-dir * c.dy * t).toFixed(1)}px,0) rotate(${(c.rot * t * dir).toFixed(1)}deg) scale(${(1 + t * 0.35).toFixed(3)})`;
  }
}

/* Swap one word for another: the old one evaporates, the new one condenses in its place.
   words is a list, or a function returning one (so the language can change); refresh() shows the current word of
   the current list at once. */
export function cycleWords(el, words, every = 2600) {
  const list = typeof words === 'function' ? words : () => words;
  let i = 0, raf = 0;
  const tween = (from, to, dir, ms) => new Promise(res => {
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      dissolve(el, from + (to - from) * k, dir);
      if (k < 1) raf = requestAnimationFrame(step); else res();
    };
    raf = requestAnimationFrame(step);
  });
  const next = async () => {
    await tween(0, 1, 1, 520);
    i = (i + 1) % list().length;
    el.textContent = list()[i]; el._chars = null;
    split(el); dissolve(el, 1, -1);
    await tween(1, 0, -1, 620);
    timer = setTimeout(next, every);
  };
  let timer = setTimeout(next, every);
  return {
    stop() { clearTimeout(timer); cancelAnimationFrame(raf); },
    refresh() { const w = list(); el.textContent = w[i % w.length]; el._chars = null; split(el); el._d = -1; dissolve(el, 0, 1); },
  };
}

/* Figures that tick through random glyphs before landing (used on spec values as a car arrives). */
const GLYPHS = '0123456789ABCDEFHKLMNPRSTVXZ';
export function scramble(el, ms = 700) {
  const final = el.dataset.final || (el.dataset.final = el.textContent);
  const t0 = performance.now();
  cancelAnimationFrame(el._sr);
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms);
    const keep = Math.floor(final.length * k * k);
    let out = final.slice(0, keep);
    for (let j = keep; j < final.length; j++) out += final[j] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    el.textContent = out;
    if (k < 1) el._sr = requestAnimationFrame(step); else el.textContent = final;
  };
  el._sr = requestAnimationFrame(step);
}
