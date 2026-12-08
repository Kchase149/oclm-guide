/*
 * OC Light and Magic: 3D guidebook intro.
 * A tall spacer at the top of the page pins a canvas (position: sticky). Scroll, trackpad and
 * finger map continuously onto one book progress: a fast flick riffles several pages at once with
 * overlapping curls, a slow drag holds a leaf mid-turn, and release only coasts with a little
 * inertia (no snap to one page per gesture). The page stays locked until the book is done; films
 * pause during a turn. After the last leaf the camera lands on the right-hand page, the stage hides,
 * and the site scrolls normally (scrolling back up reverses the pages, then closes the cover).
 * Any failure logs console.error and removes the intro, keeping the visitor's place on the page.
 */
const overlay = document.getElementById('intro');
const stage = overlay ? overlay.querySelector('.intro-stage') : null;
const root = document.documentElement;
window.__oclmIntro = 'loaded';

const params = new URLSearchParams(location.search);
const PREVIEW = !!overlay && overlay.dataset.preview === '1';
const DEBUG_P = PREVIEW && params.has('p') ? Math.min(1, Math.max(0, parseFloat(params.get('p')) || 0)) : null;
const TILT = PREVIEW && params.has('tilt') ? params.get('tilt').split(',').map((v) => Math.min(1, Math.max(-1, parseFloat(v) || 0))) : null;   // preview-only: simulated pointer / device tilt, e.g. ?tilt=-1,0
const SHIM_X = PREVIEW && params.has('shim') ? parseFloat(params.get('shim')) : null;   // preview-only: freeze the title-page shimmer band
const OFF = new Set(PREVIEW && params.has('off') ? params.get('off').split(',') : []);   // preview-only: hide parts to diagnose
const AFTER_SCREENS = 0;            // t873: continuous flutter; page stays locked (no native scrub distance)
const OPEN_MS = 1600;               // t837: luxurious hardcover swing (slow lift, carries, soft settle)
const VSL_HOLD_MS = 8000;           // t981: after Press play, hold scroll this long; then unlock. Change this one constant.
const VSL_HOLD_FAILSAFE_MS = 12000; // hard ceiling so the hold can never trap the page
window.__oclmVslHoldMs = VSL_HOLD_MS;
const CLOSE_MS = 1100;              // t837: close a little quicker than the open
const STEP_MS = 1000;               // t848: each page turn lands in ~1s (was 1.2s)
const BOOK_STEPS = 2;               // t944: cover opens onto the grass aerial, then leave. Pool and house leaves are gone.
const MIN_COVER_MS = 220;           // mid-reverse never snaps shut
const SETTLE_DEG = 1.6;             // t837: soft settle as the board lands
const REDUCE_MOTION = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
/* t848: phones / tablets get the light render path (no shadow map, fewer page segments, 720p clips, DPR cap 1.5). */
const MOBILE = (!!(window.matchMedia && matchMedia('(pointer:coarse)').matches) && Math.min(window.innerWidth, window.innerHeight) < 1000) || window.innerWidth < 700 || (PREVIEW && params.has('mobile'));

/* ---------- timeline (in "t" units; t = progress * T_FINAL for the early
   book, then remapped so p=1 is the visual Jobs landing, not the ease-out
   tail). SHIM_T0 / SHIM_T1 stay 0.55 / 0.92. ---------- */
const T_FINAL = 4.0;
const TL = {
  coverStart: 0.02, coverDur: 0.90,   // cover finishes opening before the first page turns
  pageStart: 1.15, pageStagger: 0.24, pageDur: 0.85,
  driftDur: 2.4,
  diveStart: 2.1, diveDur: 1.9,
  unlitStart: 3.4, unlitEnd: 3.9,
  vignetteStart: 2.9, vignetteEnd: 3.7
};
/* Cover-open landing: board fully open, grass title page visible, pages not yet turning. */
const OPEN_T = 1.06;
const OPEN_P = OPEN_T / T_FINAL;
/* The dive's ease-out looks like a full-bleed Jobs smile well before t=4
   (around wv≈0.95). Leaving the remaining scrub as a painted still was the
   frozen-face bug. Hand off at this t; p=1 maps here. */
const HANDOFF_T = 3.58;
function tFromProgress(p) {
  const diveP = TL.diveStart / T_FINAL;
  const pp = clamp(p, 0, 1);
  if (pp <= diveP) return pp * T_FINAL;
  return TL.diveStart + (pp - diveP) / (1 - diveP) * (HANDOFF_T - TL.diveStart);
}

/* ---------- book dimensions (world units; page width = 1) ---------- */
const W = 1, H = 1.55;             // text block / page
const CT = 0.028, TB = 0.12;       // board thickness, block thickness
const WC = 1.03, HC = 1.6;         // boards
const HINGE_Y = CT + TB;           // front board pivot (its underside when closed)
const Y_RIGHT = HINGE_Y - 0.013;   // right-hand page surface
const Y_LAND = Y_RIGHT + 0.0008;   // high-res landing quad, just above it
const NPAGES = 1, PAGE_GAP = 0.0024;
const ALPHA = Math.asin(TB / WC);  // tilt of the open board resting on the table
const SPINE_R = (2 * CT + TB) / 2;
const NU = MOBILE ? 22 : 40, NV = MOBILE ? 6 : 12;   // page mesh resolution (t848: lighter on phones)

const state = { done: false, raf: 0, renderer: null, scene: null, cleanup: [], scrub: 0 };

/* ---------- small helpers ---------- */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/* Symmetric ease-in-out used for the cover hinge: cubic-bezier(0.65, 0, 0.35, 1). */
function cubicBezierEase(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t) => ((ay * t + by) * t + cy) * t;
  const sampleDX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  const solve = (x) => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const dx = sampleDX(t);
      const err = sampleX(t) - x;
      if (Math.abs(err) < 1e-6 || Math.abs(dx) < 1e-6) break;
      t = Math.min(1, Math.max(0, t - err / dx));
    }
    return t;
  };
  return (x) => sampleY(solve(clamp(x)));
}
const easeOpen = cubicBezierEase(0.22, 1, 0.36, 1);    // physical open: fast start, decelerate, settle
const easeClose = cubicBezierEase(0.30, 0.18, 0.78, 1);  // starts immediately, accelerates shut, soft landing
const SETTLE_FRAC = (SETTLE_DEG * Math.PI / 180) / (Math.PI + ALPHA);
/* t837: cover = ease-in-out cubic-bezier(0.55, 0, 0.25, 1) (the board lifts gently, carries through the
   vertical, then decelerates) plus a 1.6° soft settle in the last 20%. Page turns = cubic-bezier(0.42, 0, 0.2, 1). */
const easeCover = cubicBezierEase(0.55, 0, 0.25, 1);
// t848: the turn starts moving on the very first frame (no slow ease-in), then glides and settles
const easeTurn = cubicBezierEase(0.22, 0.5, 0.2, 1);
function coverOpenEase(u) {
  const e = easeCover(u);
  if (u < 0.8) return e;
  const w = (u - 0.8) / 0.2;
  return e + SETTLE_FRAC * Math.sin(Math.PI * w) * (1 - 0.35 * w);
}
const FONT = 'Schola, "Century Schoolbook", "New Century Schoolbook", Georgia, serif';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}
function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('could not load ' + url));
    img.src = url;
  });
}
// The guide star: the same assets/rosette.svg the pricing tiers show under their names (styles.css .stars i), so the
// 3D pages and the site share one drawing and one ink colour. Fetched as text and given an explicit pixel size so every
// browser can rasterise it into a canvas. A failure is logged loudly and the pages fall back to a drawn rosette.
let GUIDE_STAR = null;
let NC_HERO_STILL = null;
const NC_STILLS = { grass: null, pool: null, house: null };
async function loadGuideStar() {
  try {
    const url = new URL('../assets/rosette.svg', import.meta.url).href;
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
    let svg = await res.text();
    const vb = (svg.match(/viewBox="([^"]+)"/) || [])[1];
    const [, , vw, vh] = (vb || '0 0 128 120').split(/[\s,]+/).map(Number);
    svg = svg.replace('<svg ', `<svg width="${vw * 4}" height="${vh * 4}" `);
    const blob = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    GUIDE_STAR = await loadImage(blob);
    URL.revokeObjectURL(blob);
  } catch (e) {
    console.error('[intro] could not load the guide star (assets/rosette.svg); drawing a fallback ornament', e);
  }
}
function loadFonts() {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  const faces = ['700 40px Schola', '400 40px Schola', 'italic 400 40px Schola'];
  return Promise.all(faces.map((f) => document.fonts.load(f)))
    .then(() => document.fonts.ready)
    .catch((e) => console.error('[intro] Schola font did not load; painting with Georgia instead.', e));
}
function withTimeout(promise, ms, what) {
  let id;
  const t = new Promise((_, rej) => { id = setTimeout(() => rej(new Error(what + ' took longer than ' + ms + ' ms')), ms); });
  return Promise.race([promise, t]).finally(() => clearTimeout(id));
}


/* ---------- lifecycle ---------- */
function disposeScene() {
  const r = state.renderer;
  if (state.scene) {
    state.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      mats.forEach((m) => {
        ['map', 'bumpMap', 'emissiveMap', 'normalMap', 'roughnessMap'].forEach((k) => m[k] && m[k].dispose());
        m.dispose();
      });
    });
  }
  if (r) { r.dispose(); r.forceContextLoss(); }
  state.renderer = null; state.scene = null;
}
/* Remove the intro entirely and keep the visitor at the same spot in the content. */
/* t818: full-bleed page films via VideoTexture (720p, no mipmaps, exclusive play).
   Color is the source (grass grade is baked into the file). No plate window, no paper wash. */
function paintFullBleedStill(ctx, still, w, h, unit, seed) {
  if (still) {
    const iw = still.naturalWidth || still.width, ih = still.naturalHeight || still.height;
    if (iw && ih) {
      const sc = Math.max(w / iw, h / ih);
      ctx.drawImage(still, (w - iw * sc) / 2, (h - ih * sc) / 2, iw * sc, ih * sc);
    }
  }
  paperEdges(ctx, 0, 0, w, h, unit, seed, 'left');
}
function makeNcVideoEl(src) {
  const film = document.createElement('video');
  film.muted = true;
  film.defaultMuted = true;
  film.loop = true;
  film.playsInline = true;
  film.disablePictureInPicture = true;
  film.setAttribute('playsinline', '');
  film.setAttribute('muted', '');
  film.preload = 'none';
  film.setAttribute('aria-hidden', 'true');
  film.src = src;
  film.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;left:-9999px';
  film.classList.add('intro-film-src');
  (stage || document.body).appendChild(film);
  return film;
}

function abandon(msg, err, quiet) {
  if (state.done) return;
  state.done = true;
  if (!quiet) console.error('[intro] ' + msg + ' (removing the intro and showing the site)', err || '');
  cancelAnimationFrame(state.raf);
  state.cleanup.forEach((f) => { try { f(); } catch (e) { console.error('[intro] cleanup step failed', e); } });
  const y = window.scrollY;
  const scrub = state.scrub || (overlay ? Math.max(0, overlay.offsetHeight - (stage ? stage.offsetHeight : 0)) : 0);
  if (typeof window.__oclmUnlockPage === 'function') window.__oclmUnlockPage();
  else root.classList.remove('intro-on', 'intro-lock', 'intro-handed', 'jobs-pin-lock');
  if (overlay && overlay.parentNode) overlay.remove();
  if (y > 0) window.scrollTo(quiet ? { top: Math.max(0, y - scrub), behavior: 'instant' } : { top: Math.max(0, y - scrub) });
  try { disposeScene(); } catch (e) { console.error('[intro] dispose failed', e); }
}
/* Back from checkout restored from the back/forward cache: the index.html gate calls this to drop the book at once
   (no animation, WebGL released, listeners removed); js/form.js then puts the visitor back at the contact section. */
window.__oclmIntroSkip = () => {
  window.__oclmAutoIntro = false;
  if (!state.done) abandon('back from checkout', null, true);
  if (typeof window.__oclmUnlockPage === 'function') window.__oclmUnlockPage();
  else root.classList.remove('intro-on', 'intro-lock', 'intro-handed', 'jobs-pin-lock');
  if (overlay && overlay.parentNode) overlay.remove();
};

/* t1038: if WebGL is missing, slow, or lost, keep a visible red book on the
   brown stage and let a tap (or Skip) enter the site. Never leave a blank
   brown screen. */
function enterSiteFromStatic() {
  if (typeof window.__oclmIntroSkipToSite === 'function') {
    window.__oclmIntroSkipToSite();
    return;
  }
  window.__oclmAutoIntro = false;
  root.classList.add('intro-handed', 'book-seen');
  root.classList.remove('intro-lock', 'intro-vsl', 'intro-await', 'intro-hold', 'intro-pin', 'intro-page-ready', 'intro-ceremony');
  try { sessionStorage.setItem('oclm-book-seen', '1'); } catch (e) {}
  if (typeof window.__oclmUnlockPage === 'function') window.__oclmUnlockPage();
  else root.classList.remove('intro-on', 'intro-lock');
  const grass = document.getElementById('grass-moment');
  try {
    if (grass) grass.scrollIntoView({ block: 'start', behavior: 'instant' });
    else window.scrollTo(0, 0);
  } catch (e) {}
}
function armStaticCover(reason) {
  if (state.staticCover) return;
  state.staticCover = true;
  window.__oclmIntroReady = true;
  window.__oclmIntro = 'static';
  console.warn('[intro] showing the static red book instead of WebGL:', reason || '');
  if (stage) {
    stage.classList.remove('gl-ready', 'intro-cover-live');
    stage.classList.add('is-cover-closed', 'intro-static-cover');
  }
  if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
  const skipBtn = overlay && overlay.querySelector('.intro-skip');
  if (skipBtn) skipBtn.removeAttribute('hidden');
  const go = (e) => {
    if (e) { try { e.preventDefault(); e.stopPropagation(); } catch (err) {} }
    enterSiteFromStatic();
  };
  if (skipBtn && !skipBtn.__oclmStaticBound) {
    skipBtn.__oclmStaticBound = true;
    skipBtn.addEventListener('click', go);
  }
  if (stage && !stage.__oclmStaticBound) {
    stage.__oclmStaticBound = true;
    stage.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('.intro-skip,.intro-play')) return;
      go(e);
    });
  }
}
function pickedStarCount() {
  const i = document.querySelector('input[name="package"]:checked');
  const v = i ? i.value : '';
  return /Journey/i.test(v) ? 3 : /Detour/i.test(v) ? 2 : 1;
}

/* ---------- texture painting ---------- */

/* Smooth noise for free: random pixels upscaled by the canvas with smoothing. Three independent channels (R,G,B). */
function noiseField(w, h, cell, seed) {
  const sw = Math.max(2, Math.round(w / cell)), sh = Math.max(2, Math.round(h / cell));
  const small = makeCanvas(sw, sh), sg = small.getContext('2d');
  const id = sg.createImageData(sw, sh), r = rng(seed);
  for (let i = 0; i < id.data.length; i++) id.data[i] = (i & 3) === 3 ? 255 : r() * 255;
  sg.putImageData(id, 0, 0);
  const big = makeCanvas(w, h), bg = big.getContext('2d', { willReadFrequently: true });
  bg.imageSmoothingEnabled = true; bg.imageSmoothingQuality = 'high';
  bg.drawImage(small, 0, 0, w, h);
  return bg.getImageData(0, 0, w, h).data;
}

/* Red book cloth with linen slubs, mottling, rubbed edges; optional ink layer printed into the weave. */
function paintCloth(w, h, seed, ink) {
  const color = makeCanvas(w, h), bump = makeCanvas(w, h);
  const cx = color.getContext('2d'), bx = bump.getContext('2d');
  const img = cx.createImageData(w, h), bim = bx.createImageData(w, h);
  const px = img.data, bp = bim.data;
  const inkData = ink ? ink.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data : null;
  const sc = w / 1024;                                   // feature scale relative to the 1024px cover
  const big = noiseField(w, h, 90 * sc, seed + 1);       // R: mottle, G: edge wobble, B: scuffs
  const mid = noiseField(w, h, 22 * sc, seed + 2);       // R: fine mottle, G: ink wear, B: corner rub
  // linen slubs: one 1D noise table, each row / column reads it from its own random offset
  const r = rng(seed);
  const TAB = 8192, tab = new Float32Array(TAB + 1);
  for (let i = 0; i <= TAB; i++) tab[i] = r() - 0.5;
  const rowOff = new Float32Array(h), colOff = new Float32Array(w);
  for (let y = 0; y < h; y++) rowOff[y] = r() * (TAB - 200);
  for (let x = 0; x < w; x++) colOff[x] = r() * (TAB - 200);
  const f = 0.02 / sc;
  const slub = (p) => { const i = p | 0, t = p - i; return tab[i] + (tab[i + 1] - tab[i]) * t; };
  let ls = (seed * 2654435761) >>> 0;
  const edgeRub = 0.024, edgeDirt = 0.07;
  for (let y = 0; y < h; y++) {
    const ey = Math.min(y, h - 1 - y) / w;
    const ro = rowOff[y];
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      ls = (Math.imul(ls, 1664525) + 1013904223) >>> 0;
      const rnd = ls / 4294967296;
      const hs = slub((x * f) % (TAB - 200) + ro);
      const vs = slub((y * f) % (TAB - 200) + colOff[x]);
      const weave = (((x >> 1) + (y >> 1)) & 1) ? hs : vs;
      const fine = rnd - 0.5;
      const mottle = (big[i] * 0.6 + mid[i] * 0.4) / 255 - 0.5;
      const lum = 1 + 0.17 * hs + 0.17 * vs + 0.1 * weave + 0.07 * fine + 0.18 * mottle;
      // t1082: original brighter red restored with the circle cover (was the deeper 139/16/22).
      let R = 184 * lum, G = 25 * lum + 4, B = 33 * lum + 3;
      const ex = Math.min(x, w - 1 - x) / w;
      const d = Math.min(ex, ey);
      const wob = (big[i + 1] / 255 - 0.5) * 0.03;
      const dd = d + wob;
      if (dd < edgeDirt) {
        const tdirt = dd <= 0 ? 0 : dd / edgeDirt;
        const dirt = 0.8 + 0.2 * tdirt * tdirt * (3 - 2 * tdirt);
        R *= dirt; G *= dirt; B *= dirt;
        if (dd < edgeRub || (ex < 0.06 && ey < 0.06)) {
          const cxn = Math.max(0, 0.06 - ex), cyn = Math.max(0, 0.06 - ey);
          const corner = Math.sqrt(cxn * cxn + cyn * cyn) / 0.06;
          const tr = dd <= 0 ? 1 : Math.max(0, 1 - dd / edgeRub);
          const rub = Math.min(1, tr * tr * (3 - 2 * tr) * (0.55 + 0.45 * rnd) + corner * 0.35 * (mid[i + 2] / 255));
          const k = rub * 0.7;
          R += (182 + 30 * fine - R) * k; G += (112 + 20 * fine - G) * k; B += (96 + 20 * fine - B) * k;
        }
      }
      const sv = big[i + 2] / 255;
      if (sv > 0.7) {
        const ts = Math.min(1, (sv - 0.7) / 0.14);
        const scuff = ts * ts * (3 - 2 * ts) * 0.22 * (0.5 + rnd * 0.5);
        R += (150 - R) * scuff; G += (70 - G) * scuff; B += (66 - B) * scuff;
      }
      let bv = 128 + (lum - 1) * 260;
      if (inkData) {
        let a = inkData[i + 3] / 255;
        if (a > 0) {
          const wv = mid[i + 1] / 255;
          const tw = Math.min(1, Math.max(0, (wv - 0.6) / 0.2));
          const wear = 1 - 0.32 * tw * tw * (3 - 2 * tw);
          const speck = rnd < 0.05 ? 0.4 : 1;
          a *= wear * speck * (0.86 + 0.14 * Math.min(1, Math.max(0, lum * 1.2 - 0.2)));
          // t1143g: ink renders as gold foil (warm gold 212/175/105) so the letters catch the glint light as the book turns. Was near-black 14/10/10.
          R += (212 - R) * a; G += (175 - G) * a; B += (105 - B) * a;
          bv -= a * 26;
        }
      }
      px[i] = R; px[i + 1] = G; px[i + 2] = B; px[i + 3] = 255;
      bp[i] = bp[i + 1] = bp[i + 2] = bv; bp[i + 3] = 255;
    }
  }
  cx.putImageData(img, 0, 0);
  bx.putImageData(bim, 0, 0);
  /* t1143g: gold-foil maps from the ink mask — metal: white letters on black
     (metallic gold); rough: dark letters on white (smooth foil, rough cloth).
     Only built when the cloth carries ink. */
  let metal = null, rough = null;
  if (ink) {
    const tmp = makeCanvas(w, h), tx = tmp.getContext('2d');
    tx.fillStyle = '#fff'; tx.fillRect(0, 0, w, h);
    tx.globalCompositeOperation = 'destination-in';
    tx.drawImage(ink, 0, 0);
    metal = makeCanvas(w, h); const mx = metal.getContext('2d');
    mx.fillStyle = '#000'; mx.fillRect(0, 0, w, h);
    mx.drawImage(tmp, 0, 0);
    const tmp2 = makeCanvas(w, h), tx2 = tmp2.getContext('2d');
    tx2.fillStyle = '#595959'; tx2.fillRect(0, 0, w, h);
    tx2.globalCompositeOperation = 'destination-in';
    tx2.drawImage(ink, 0, 0);
    rough = makeCanvas(w, h); const rx = rough.getContext('2d');
    rx.fillStyle = '#fff'; rx.fillRect(0, 0, w, h);
    rx.drawImage(tmp2, 0, 0);
  }
  return { color, bump, metal, rough };
}

const SANS = '"Arial Black", "Helvetica Neue", Helvetica, Arial, Roboto, sans-serif';
/* Heavy condensed caps: any bold grotesque, compressed horizontally (same look on every platform). */
function arcCondensed(g, text, cx, cy, r, px, cond, track, heavy) {
  g.font = `900 ${px}px ${SANS}`;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const chars = [...text];
  const ws = chars.map((c) => (c === ' ' ? px * 0.2 : g.measureText(c).width * cond));
  const total = ws.reduce((x, y) => x + y, 0) + track * (chars.length - 1);
  let acc = 0;
  const start = -Math.PI / 2 - total / r / 2;
  chars.forEach((c, k) => {
    const a = start + (acc + ws[k] / 2) / r;
    if (c !== ' ') {
      g.save();
      g.translate(cx + r * Math.cos(a), cy + r * Math.sin(a));
      g.rotate(a + Math.PI / 2);
      g.scale(cond, 1);
      g.fillText(c, 0, 0);
      if (heavy) { g.lineWidth = heavy; g.strokeText(c, 0, 0); }
      g.restore();
    }
    acc += ws[k] + track;
  });
}
function condensedLine(g, text, x, y, px, cond, maxW, align, heavy, track) {
  g.font = `900 ${px}px ${SANS}`;
  if ('letterSpacing' in g) g.letterSpacing = (track || 0) + 'px';
  let c = cond;
  const w = g.measureText(text).width * cond;
  if (w > maxW) c *= maxW / w;
  g.save();
  g.translate(x, y); g.scale(c, 1);
  g.textAlign = align; g.textBaseline = 'alphabetic';
  g.fillText(text, 0, 0);
  if (heavy) { g.lineWidth = heavy; g.strokeText(text, 0, 0); }
  g.restore();
  if ('letterSpacing' in g) g.letterSpacing = '0px';
}

/* Black ink for the front board, after the 1900 guide layout (our own lettering and emblem; no third-party marks):
   heavy condensed arched title, a large engraved double ring with three lines inside, ÉDITION bottom right.
   t1082: reverted to this cover on the user's instruction — he wants the circle
   and the look back, not the single-wordmark cover. */
function paintCoverInk(w, h) {
  const c = makeCanvas(w, h), g = c.getContext('2d');
  g.scale(w / 1024, h / 1591);
  g.fillStyle = '#000'; g.strokeStyle = '#000'; g.lineJoin = 'round'; g.lineCap = 'round';
  arcCondensed(g, 'GUIDE', 512, 1380, 1010, 250, 0.74, 14, 3);
  arcCondensed(g, 'OC LIGHT & MAGIC', 512, 1380, 875, 108, 0.66, 6, 2);
  const ex = 512, ey = 975;
  g.save(); g.translate(ex, ey); g.scale(1.13, 1.13); g.translate(-ex, -ey);   // big emblem filling the middle, as on the 1900 cover
  const ring = (r, lw) => { g.lineWidth = lw; g.beginPath(); g.arc(ex, ey, r, 0, Math.PI * 2); g.stroke(); };
  const light = -0.75 * Math.PI; // engraving lit from the top left: heavier hatching toward the bottom right
  const shadeAt = (a) => 0.5 - 0.5 * Math.cos(a - light);
  // outer band: radial engraving lines
  ring(336, 8); ring(288, 5);
  for (let k = 0; k < 300; k++) {
    const a = (k / 300) * Math.PI * 2, sh = shadeAt(a);
    g.lineWidth = 1.8 + 3.6 * sh;
    g.beginPath();
    g.moveTo(ex + 292 * Math.cos(a), ey + 292 * Math.sin(a));
    g.lineTo(ex + 332 * Math.cos(a), ey + 332 * Math.sin(a));
    g.stroke();
  }
  // concentric cuts on the shadow side for depth
  for (const rr of [302, 313, 324]) {
    g.lineWidth = 1.6;
    g.beginPath(); g.arc(ex, ey, rr, light + Math.PI * 0.62, light + Math.PI * 1.38); g.stroke();
  }
  // inner band: slanted cross-hatching
  ring(270, 3.5); ring(240, 3.5);
  for (let k = 0; k < 170; k++) {
    const a = (k / 170) * Math.PI * 2, sh = shadeAt(a);
    g.lineWidth = 1.1 + 1.6 * sh;
    g.beginPath();
    g.moveTo(ex + 244 * Math.cos(a), ey + 244 * Math.sin(a));
    g.lineTo(ex + 266 * Math.cos(a + 0.05), ey + 266 * Math.sin(a + 0.05));
    g.stroke();
    if (sh > 0.45) {
      g.beginPath();
      g.moveTo(ex + 244 * Math.cos(a + 0.05), ey + 244 * Math.sin(a + 0.05));
      g.lineTo(ex + 266 * Math.cos(a), ey + 266 * Math.sin(a));
      g.stroke();
    }
  }
  ring(230, 1.6);
  // text inside the ring
  condensedLine(g, 'MARKETING', ex, ey + 29, 92, 0.62, 380, 'center', 3, 4);
  g.restore();
  condensedLine(g, 'ÉDITION 2026', 1024 - 92, 1591 - 98, 86, 0.66, 420, 'right', 2, 3);
  return c;
}

/* Spine artwork: canvas x runs across the spine's curve (top to bottom), canvas y along the book. */
function paintSpineInk(w, h) {
  const c = makeCanvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#000'; g.strokeStyle = '#000';
  for (const y of [h * 0.045, h * 0.955]) {
    g.lineWidth = w * 0.03;
    g.beginPath(); g.moveTo(w * 0.1, y - h * 0.006); g.lineTo(w * 0.9, y - h * 0.006); g.stroke();
    g.lineWidth = w * 0.012;
    g.beginPath(); g.moveTo(w * 0.1, y + h * 0.006); g.lineTo(w * 0.9, y + h * 0.006); g.stroke();
  }
  g.save();
  g.translate(w / 2, h / 2);
  g.rotate(-Math.PI / 2);
  condensedLine(g, 'GUIDE OC LIGHT & MAGIC 2026', 0, w * 0.17, w * 0.5, 0.7, h * 0.8, 'center', 2, w * 0.03);
  g.restore();
  return c;
}

/* Fore-edge of the text block: many fine page lines, cream with slight variation, barely darker toward the boards. */
function paintEdges(w, h, seed) {
  const c = makeCanvas(w, h), g = c.getContext('2d');
  const r = rng(seed);
  g.fillStyle = '#e9dfc7'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y++) {
    const v = r();
    if (v < 0.42) { g.fillStyle = `rgba(120,96,64,${0.06 + r() * 0.12})`; g.fillRect(0, y, w, 1); }          // gap between leaves
    else if (v > 0.86) { g.fillStyle = `rgba(255,252,242,${0.18 + r() * 0.2})`; g.fillRect(0, y, w, 1); }   // a leaf catching light
  }
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, 'rgba(110,80,45,.12)'); grd.addColorStop(0.08, 'rgba(110,80,45,0)');
  grd.addColorStop(0.92, 'rgba(110,80,45,0)'); grd.addColorStop(1, 'rgba(110,80,45,.12)');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  return c;
}

/* Light leaking between the pages: hairlines across the page edge (canvas y = across the block, top = under the board). */
function paintSeamGlow(w, h, seed) {
  const c = makeCanvas(w, h), g = c.getContext('2d'), r = rng(seed);
  const wash = g.createLinearGradient(0, 0, 0, h);
  wash.addColorStop(0, 'rgba(255,255,255,.7)'); wash.addColorStop(0.12, 'rgba(255,255,255,.22)');
  wash.addColorStop(0.5, 'rgba(255,255,255,.16)'); wash.addColorStop(0.88, 'rgba(255,255,255,.2)'); wash.addColorStop(1, 'rgba(255,255,255,.5)');
  g.fillStyle = wash; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 15; k++) {
    const y = h * (0.06 + 0.88 * r()), a = 0.35 + 0.65 * Math.pow(r(), 1.5);
    g.fillStyle = `rgba(255,255,255,${a})`; g.fillRect(0, y, w, 1 + r() * 1.5);
  }
  g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(0, 0, w, 3);                  // brightest just under the board
  g.fillRect(0, h - 3, w, 3);
  // fade toward both ends of the edge
  g.globalCompositeOperation = 'destination-in';
  const ends = g.createLinearGradient(0, 0, w, 0);
  ends.addColorStop(0, 'rgba(0,0,0,0)'); ends.addColorStop(0.15, 'rgba(0,0,0,1)'); ends.addColorStop(0.85, 'rgba(0,0,0,1)'); ends.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = ends; g.fillRect(0, 0, w, h);
  return c;
}
/* The halo, light pool and beams are drawn as opaque (non-transparent) additive layers, which ignore a texture's alpha.
   Bake the alpha onto black so the soft edges really fade to nothing instead of leaving a hard-edged brown disc. */
function onBlack(c) {
  const o = makeCanvas(c.width, c.height), g = o.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, o.width, o.height);
  g.drawImage(c, 0, 0);
  return o;
}
function paintSoftGlow(n) {
  const c = makeCanvas(n, n), g = c.getContext('2d');
  const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.5)');
  r.addColorStop(0.6, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, n, n);
  return onBlack(c);
}
function paintBeam(w, h) {
  const c = makeCanvas(w, h), g = c.getContext('2d');
  const across = g.createLinearGradient(0, 0, w, 0);
  across.addColorStop(0, 'rgba(255,255,255,0)'); across.addColorStop(0.5, 'rgba(255,255,255,1)'); across.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = across; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-in';
  const along = g.createLinearGradient(0, h, 0, 0);
  along.addColorStop(0, 'rgba(0,0,0,0)'); along.addColorStop(0.06, 'rgba(0,0,0,1)'); along.addColorStop(0.35, 'rgba(0,0,0,.55)'); along.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = along; g.fillRect(0, 0, w, h);
  return onBlack(c);
}

/* Paper tiles in "site pixels" space (same tiling as the site's html background). */
function tilePaper(g, img, tileW, ox, oy, x0, y0, x1, y1) {
  const tw = tileW, th = tileW * (img.height / img.width);
  const sx = ox + Math.floor((x0 - ox) / tw) * tw;
  const sy = oy + Math.floor((y0 - oy) / th) * th;
  for (let y = sy; y < y1; y += th) for (let x = sx; x < x1; x += tw) g.drawImage(img, x, y, tw + 0.5, th + 0.5);
}

/* The site page (last page, the one the camera dives into) keeps its 639ef00 aged edges so the zoom and hand-off look exactly as before. */
function burnEdges(g, X, Y, PW, PH, unit, seed, sideW, topW, sideDark) {
  g.save();
  g.globalCompositeOperation = 'multiply';
  const stops = [[0, 'rgb(112,78,46)'], [0.1, 'rgb(158,121,82)'], [0.32, 'rgb(214,193,163)'], [0.65, 'rgb(244,236,224)'], [1, 'rgb(255,255,255)']];
  // sideDark (world units): keep the darkest tones out to this depth, then fade over the rest of sideW.
  // Used on narrow screens so the page is already aged where the site's edge strips will appear.
  const dk = clamp((sideDark || 0) / sideW, 0, 0.8);
  const sideStops = dk > 0
    ? [[0, 'rgb(104,72,42)'], [dk * 0.6, 'rgb(128,94,60)'], [dk, 'rgb(158,121,82)'], [dk + (1 - dk) * 0.3, 'rgb(214,193,163)'], [dk + (1 - dk) * 0.65, 'rgb(244,236,224)'], [1, 'rgb(255,255,255)']]
    : stops;
  const band = (x0, y0, x1, y1, rx, ry, rw, rh, st) => {
    const grd = g.createLinearGradient(x0, y0, x1, y1);
    st.forEach((s) => grd.addColorStop(s[0], s[1]));
    g.fillStyle = grd; g.fillRect(rx, ry, rw, rh);
  };
  const b = sideW * unit, t = topW * unit;
  band(X, 0, X + b, 0, X, Y, b, PH, sideStops);
  band(X + PW, 0, X + PW - b, 0, X + PW - b, Y, b, PH, sideStops);
  band(0, Y, 0, Y + t, X, Y, PW, t, stops);
  band(0, Y + PH, 0, Y + PH - t, X, Y + PH - t, PW, t, stops);
  const r = rng(seed);
  for (let k = 0; k < 160; k++) {
    const side = Math.floor(r() * 4);
    const along = r();
    const depth = Math.abs((r() + r() + r()) / 3 - 0.5) * (side < 2 ? sideW * 0.9 : topW * 1.3);
    const rad = (0.004 + r() * 0.022) * unit;
    let px, py;
    if (side === 0) { px = X + depth * unit; py = Y + along * PH; }
    else if (side === 1) { px = X + PW - depth * unit; py = Y + along * PH; }
    else if (side === 2) { px = X + along * PW; py = Y + depth * unit; }
    else { px = X + along * PW; py = Y + PH - depth * unit; }
    const a = 0.12 + r() * 0.35;
    const grd = g.createRadialGradient(px, py, 0, px, py, rad);
    grd.addColorStop(0, `rgba(135,96,58,${a})`); grd.addColorStop(1, 'rgba(135,96,58,0)');
    g.fillStyle = grd; g.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  g.restore();
}

/* ---------- real paper: tileable fibre detail, faint tone, clean edges ---------- */

/* Tileable value noise in [0,1] (n must be a multiple of cell). */
function tileNoise(n, cell, r) {
  const g = Math.max(1, Math.round(n / cell)), grid = new Float32Array(g * g);
  for (let i = 0; i < grid.length; i++) grid[i] = r();
  const out = new Float32Array(n * n), sc = g / n;
  for (let y = 0; y < n; y++) {
    const fy = y * sc, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
    const r0 = (y0 % g) * g, r1 = ((y0 + 1) % g) * g;
    for (let x = 0; x < n; x++) {
      const fx = x * sc, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
      const c0 = x0 % g, c1 = (x0 + 1) % g;
      const a = grid[r0 + c0] + (grid[r0 + c1] - grid[r0 + c0]) * sx;
      const b = grid[r1 + c0] + (grid[r1 + c1] - grid[r1 + c0]) * sx;
      out[y * n + x] = a + (b - a) * sy;
    }
  }
  return out;
}

/* Paper surface detail for the lit phase: a tileable normal map (fine grain, a soft cloud and short pressed-in fibres,
   so a raking light picks them up) and a roughness map (slightly glossier and duller patches). Built once on a canvas. */
function makePaperDetail(n, seed) {
  const r = rng(seed);
  const fine = tileNoise(n, 2, r), mid = tileNoise(n, 8, r), cloud = tileNoise(n, n / 8, r);
  // fibres: short, slightly curved strokes, drawn with wrap-around so the tile repeats seamlessly
  const fc = makeCanvas(n, n), fg = fc.getContext('2d', { willReadFrequently: true });
  fg.fillStyle = '#808080'; fg.fillRect(0, 0, n, n);
  fg.lineCap = 'round';
  const count = Math.round(n * n / 140);
  for (let k = 0; k < count; k++) {
    const x = r() * n, y = r() * n, len = (4 + Math.pow(r(), 2) * 22) * n / 512, a = r() * Math.PI * 2, bend = (r() - 0.5) * 0.9;
    const up = r() < 0.6;
    fg.strokeStyle = up ? `rgba(255,255,255,${0.1 + r() * 0.16})` : `rgba(0,0,0,${0.08 + r() * 0.12})`;
    fg.lineWidth = (0.5 + r() * 0.8) * n / 512;
    const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len;
    const mx = (x + x1) / 2 + Math.cos(a + Math.PI / 2) * len * bend * 0.3, my = (y + y1) / 2 + Math.sin(a + Math.PI / 2) * len * bend * 0.3;
    for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) {
      if (x + ox < -len || x + ox > n + len || y + oy < -len || y + oy > n + len) continue;
      fg.beginPath(); fg.moveTo(x + ox, y + oy); fg.quadraticCurveTo(mx + ox, my + oy, x1 + ox, y1 + oy); fg.stroke();
    }
  }
  const fib = fg.getImageData(0, 0, n, n).data;
  const hgt = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) hgt[i] = 0.45 * fine[i] + 0.3 * mid[i] + 0.5 * cloud[i] + 1.6 * (fib[i * 4] / 255 - 0.5);
  const nc = makeCanvas(n, n), ng = nc.getContext('2d'), nd = ng.createImageData(n, n);
  const rc = makeCanvas(n, n), rg = rc.getContext('2d'), rd = rg.createImageData(n, n);
  const k = 2.2 * 512 / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    const dx = hgt[y * n + (x + 1) % n] - hgt[y * n + (x - 1 + n) % n];
    const dy = hgt[((y + 1) % n) * n + x] - hgt[((y - 1 + n) % n) * n + x];
    let nx = -dx * k, ny = dy * k, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    nd.data[i * 4] = (nx * 0.5 + 0.5) * 255; nd.data[i * 4 + 1] = (ny * 0.5 + 0.5) * 255; nd.data[i * 4 + 2] = (nz * 0.5 + 0.5) * 255; nd.data[i * 4 + 3] = 255;
    const rough = 0.86 + 0.1 * (cloud[i] - 0.5) + 0.06 * (mid[i] - 0.5);   // three reads the green channel
    rd.data[i * 4] = rd.data[i * 4 + 1] = rd.data[i * 4 + 2] = clamp(rough) * 255; rd.data[i * 4 + 3] = 255;
  }
  ng.putImageData(nd, 0, 0); rg.putImageData(rd, 0, 0);
  return { normal: nc, rough: rc };
}

/* Very faint tonal drift across a sheet (a few percent, warm), instead of one uniform tint. Multiply. */
function paperTone(g, X, Y, PW, PH, unit, seed) {
  const r = rng(seed), cw = 24, ch = Math.max(2, Math.round(cw * PH / PW));
  const small = makeCanvas(cw, ch), sg = small.getContext('2d'), id = sg.createImageData(cw, ch);
  for (let i = 0; i < cw * ch; i++) {
    const v = r() * 0.6 + r() * 0.4;                       // 0..1, centre-weighted
    id.data[i * 4] = 255 - 7 * v; id.data[i * 4 + 1] = 255 - 10 * v; id.data[i * 4 + 2] = 255 - 16 * v; id.data[i * 4 + 3] = 255;
  }
  sg.putImageData(id, 0, 0);
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(small, X, Y, PW, PH);
  g.restore();
}

/* Real page edges: a faint warm darkening only a few px deep (its depth wanders a little, like a deckled sheet), a fine
   darker rim, a thin catch-light just inside it, a touch of wear at the corners; the bound (gutter) side gets no rim. Page rect (X,Y,PW,PH) in canvas px, unit = canvas px per world unit; seeded in page units so canvases of the
   same sheet match. */
function paperEdges(g, X, Y, PW, PH, unit, seed, gutter) {
  const r = rng(seed);
  const depth = 0.014 * unit;                               // ~10 px on a 768 px page
  const wander = (n) => {                                    // smooth 1D noise, 0.55..1.45
    const pts = Array.from({ length: 9 }, () => r());
    return (t) => { const f = t * 8, i = Math.floor(f), u = f - i, s = u * u * (3 - 2 * u); return 0.55 + 0.9 * (pts[i] + (pts[Math.min(8, i + 1)] - pts[i]) * s); };
  };
  g.save();
  g.globalCompositeOperation = 'multiply';
  const sides = [
    { len: PH, at: (t, d) => [X + d, Y + t * PH], dir: [1, 0] },
    { len: PH, at: (t, d) => [X + PW - d, Y + t * PH], dir: [-1, 0] },
    { len: PW, at: (t, d) => [X + t * PW, Y + d], dir: [0, 1] },
    { len: PW, at: (t, d) => [X + t * PW, Y + PH - d], dir: [0, -1] }
  ];
  for (const sd of sides) {
    if (gutter === 'left' && sd.dir[0] === 1) continue;     // the bound edge sits in the spine: no rim there
    if (gutter === 'right' && sd.dir[0] === -1) continue;
    const wd = wander(), wr = wander(), N = 64;
    for (let k = 0; k < N; k++) {
      const t0 = k / N, t1 = (k + 1) / N, tm = (t0 + t1) / 2, d = depth * wd(tm);
      const [ax, ay] = sd.at(t0, 0), [bx, by] = sd.at(t1, 0), [ix, iy] = sd.at(tm, d);
      const grd = g.createLinearGradient(sd.at(tm, 0)[0], sd.at(tm, 0)[1], ix, iy);
      grd.addColorStop(0, 'rgb(216,194,160)'); grd.addColorStop(0.45, 'rgb(240,230,213)'); grd.addColorStop(1, 'rgb(255,255,255)');
      g.fillStyle = grd;
      const x0 = Math.min(ax, bx, ix), y0 = Math.min(ay, by, iy);
      g.fillRect(x0 - 0.5, y0 - 0.5, Math.max(Math.abs(bx - ax), Math.abs(ix - ax)) + 1, Math.max(Math.abs(by - ay), Math.abs(iy - ay)) + 1);
      // fine rim, a hair thicker in places
      const rim = (0.5 + 0.9 * (wr(tm) - 0.55)) * unit / 768 * 1.2;
      g.fillStyle = 'rgba(150,118,80,.55)';
      if (sd.dir[0]) g.fillRect(sd.dir[0] > 0 ? ax : ax - rim, ay, rim, by - ay + 0.5);
      else g.fillRect(ax, sd.dir[1] > 0 ? ay : ay - rim, bx - ax + 0.5, rim);
    }
  }
  // catch-light just inside the rim
  g.globalCompositeOperation = 'screen';
  g.strokeStyle = 'rgba(255,248,232,.28)'; g.lineWidth = Math.max(1, unit / 768);
  const o = 2 * unit / 768;
  g.beginPath();
  if (gutter !== 'left') { g.moveTo(X + o, Y + o); g.lineTo(X + o, Y + PH - o); }
  if (gutter !== 'right') { g.moveTo(X + PW - o, Y + o); g.lineTo(X + PW - o, Y + PH - o); }
  g.moveTo(X + o, Y + o); g.lineTo(X + PW - o, Y + o);
  g.moveTo(X + o, Y + PH - o); g.lineTo(X + PW - o, Y + PH - o);
  g.stroke();
  // a little wear on the free corners
  g.globalCompositeOperation = 'multiply';
  const cr = 0.03 * unit;
  const corners = [[X + PW, Y], [X + PW, Y + PH], [X, Y], [X, Y + PH]].filter(([cx]) => !(gutter === 'left' && cx === X) && !(gutter === 'right' && cx === X + PW));
  for (const [cx, cy] of corners) {
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, cr);
    grd.addColorStop(0, `rgba(205,182,148,${0.35 + r() * 0.2})`); grd.addColorStop(1, 'rgba(205,182,148,0)');
    g.fillStyle = grd; g.fillRect(cx - cr, cy - cr, cr * 2, cr * 2);
  }
  g.restore();
}

function wrap(g, text, maxW) {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines = []; let line = '';
  for (const wd of words) {
    const test = line ? line + ' ' + wd : wd;
    if (g.measureText(test).width > maxW && line) { lines.push(line); line = wd; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/* ---------- content for the turning pages, read from the live page ---------- */
function readSiteContent() {
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const tiers = [...document.querySelectorAll('.tier')].map((t) => ({
    name: txt(t.querySelector('h2')),
    stars: t.querySelectorAll('.stars i').length || 1,
    price: txt(t.querySelector('.price')),
    items: [...t.querySelectorAll('.features li')].map((li) => ({
      head: txt(li.querySelector('summary')) || txt(li),
      body: txt(li.querySelector('details > p'))
    }))
  }));
  const faqs = [...document.querySelectorAll('details.faq')].map((d) => ({
    q: txt(d.querySelector('summary')), a: txt(d.querySelector('p'))
  }));
  const pull = document.querySelector('.pull');
  return {
    h1: '',
    lead: txt(document.querySelector('.lead')),
    quote: txt(pull && pull.querySelector('p')),
    cite: txt(pull && pull.querySelector('cite')),
    tiers, faqs,
    contactH: txt(document.querySelector('#contact h2')),
    motto: txt(document.querySelector('#contact .motto'))
  };
}

function paintGuidePage(ctx, paper, opt) {
  const { w, h, S, seed, side, folio } = opt;
  const unit = w / W;
  tilePaper(ctx, paper, 764 * unit / S, (seed * 137) % 400, (seed * 251) % 700, 0, 0, w, h);
  paperTone(ctx, 0, 0, w, h, unit, seed * 7 + 3);
  paperEdges(ctx, 0, 0, w, h, unit, seed, side === 'right' ? 'left' : 'right');
  const ink = '#21170f';
  ctx.fillStyle = ink; ctx.strokeStyle = ink;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const gutter = 0.1 * w, outer = 0.12 * w;
  const left = side === 'right' ? gutter : outer, right = w - (side === 'right' ? outer : gutter);
  const cx = (left + right) / 2, colW = right - left;
  const u = w / 768;
  const font = (style, px) => { ctx.font = `${style} ${px * u}px ${FONT}`; };
  const spacing = (px) => { if ('letterSpacing' in ctx) ctx.letterSpacing = px * u + 'px'; };
  const rule = (y, len, lw) => { ctx.fillRect(cx - len * u / 2, y, len * u, lw * u); };
  // running head + folio
  if (opt.kind !== 'title') {
    font('400', 17); spacing(3);
    ctx.fillText('GUIDE OC LIGHT AND MAGIC', cx, 0.075 * h);
    spacing(0);
    rule(0.075 * h + 12 * u, 420, 1.2);
    font('italic 400', 19);
    ctx.fillText(String(folio), cx, h - 0.055 * h);
  }
  let y = 0.15 * h;
  const para = (text, style, px, lh, gap) => {
    font(style, px);
    wrap(ctx, text, colW).forEach((ln) => { y += lh * u; ctx.fillText(ln, cx, y); });
    y += (gap || 0) * u;
  };
  // guide star centred at (x, yy), r = half its width; same artwork as the pricing-tier stars on the site
  const rosette = (x, yy, r) => {
    if (GUIDE_STAR) {
      const sw = 2 * r, sh = sw * GUIDE_STAR.height / GUIDE_STAR.width;
      ctx.drawImage(GUIDE_STAR, x - sw / 2, yy - sh / 2, sw, sh);
      return;
    }
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.55, yy + Math.sin(a) * r * 0.55, r * 0.42, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, yy, r * 0.22, 0, Math.PI * 2); ctx.fill();
  };
  const c = opt.content;
  if (opt.kind === 'title' && (opt.heroStill || NC_HERO_STILL)) {
    /* t803: grass-aerial still fills the first right-hand page until the film paints. */
    const img = opt.heroStill || NC_HERO_STILL;
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (iw && ih) {
      const s = Math.max(w / iw, h / ih);
      const dw = iw * s, dh = ih * s;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      paperEdges(ctx, 0, 0, w, h, unit, seed, side === 'right' ? 'left' : 'right');
    }
  } else if (opt.kind === 'title') {
    y = 0.3 * h;
    font('700', 112); spacing(10); ctx.fillText('GUIDE', cx, y); spacing(0);
    y += 70 * u; font('700', 44); spacing(3); ctx.fillText('OC LIGHT AND MAGIC', cx, y); spacing(0);
    y += 46 * u; rule(y, 260, 2.4);
    y += 78 * u; font('italic 400', 42); ctx.fillText('Marketing', cx, y, colW);
    y += 85 * u; rosette(cx, y, 22 * u);
    font('italic 400', 30); ctx.fillText('Édition 2026', cx, h - 0.11 * h);
  } else if (opt.kind === 'preface') {
    font('700', 40); ctx.fillText('Preface', cx, y + 40 * u); y += 90 * u;
    if (c.h1) para(c.h1, '700', 34, 42, 18);
    para(c.lead, 'italic 400', 27, 35, 30);
    rule(y, 150, 2.4); y += 30 * u;
    para(c.quote, 'italic 400', 27, 35, 10);
    font('400', 19); spacing(1.2); y += 8 * u; wrap(ctx, c.cite.toUpperCase(), colW * 0.92).forEach((ln) => { y += 27 * u; ctx.fillText(ln, cx, y); }); spacing(0);
  } else if (opt.kind === 'tier') {
    const t = opt.tier;
    font('700', 52); ctx.fillText(t.name, cx, y + 40 * u); y += 82 * u;
    const n = t.stars, rr = 16 * u;
    for (let k = 0; k < n; k++) rosette(cx + (k - (n - 1) / 2) * 44 * u, y, rr);
    y += 62 * u; font('700', 46); ctx.fillText(t.price, cx, y); y += 26 * u;
    t.items.forEach((it) => {
      if (y > h * 0.86) return;
      para(it.head, 'italic 700', 26, 36, 2);
      if (it.body && y < h * 0.8) {
        font('400', 18.5);
        const lines = wrap(ctx, it.body, colW * 0.92).slice(0, 3);
        lines.forEach((ln) => { y += 24 * u; ctx.fillText(ln, cx, y); });
        y += 10 * u;
      }
    });
  } else if (opt.kind === 'contact') {
    y = 0.3 * h;
    para(c.contactH, '700', 46, 54, 30);
    rule(y, 320, 2); y += 20 * u;
    para(c.motto, 'italic 400', 29, 39, 20);
    rule(y, 320, 2);
  } else if (opt.kind === 'ornament') {
    /* loved endpaper: rosette + brand, with the logical quote underneath */
    y = 0.30 * h;
    rosette(cx, y, 28 * u);
    y += 70 * u;
    font('700', 28); spacing(3); ctx.fillText('OC LIGHT AND MAGIC', cx, y); spacing(0);
    y += 40 * u;
    font('italic 400', 22); ctx.fillText('Marketing', cx, y, colW);
    y += 48 * u;
    rule(y, 140, 1.6);
    y += 44 * u;
    font('italic 400', 26);
    const q = opt.quote || "If you're just being logical, you're not thinking. You're just being logical.";
    wrap(ctx, q, colW * 0.88).forEach((ln) => { y += 36 * u; ctx.fillText(ln, cx, y); });
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

/* ---------- the live page, captured as draw ops in CSS px, relative to the landing scroll position ---------- */
function parseColor(str) {
  const m = /rgba?\(([^)]+)\)/.exec(str || '');
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  const a = p.length > 3 ? p[3] : 1;
  return a > 0.01 ? str : null;
}
const shown = (el) => (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true }) : true);
function captureSite(maxY, off) {
  const ops = [];
  const main = document.querySelector('main') || document.body;
  /* The landing after the book is the Jobs smiling frame. Only paint that section
     into the right-hand page and landing quad — never later masthead / VSL / work. */
  const landRoot = document.getElementById('jobs-scroll') || document.getElementById('grass-moment') || document.getElementById('jq');
  const inLanding = (el) => !landRoot || el === landRoot || landRoot.contains(el);
  const visibleForPaint = (el) => {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || (parseFloat(cs.opacity) || 0) < 0.01) return false;
    /* Jobs sits below the intro spacer; checkVisibility would skip it while the book is still closed. */
    if (inLanding(el)) return true;
    return shown(el);
  };
  for (const el of main.querySelectorAll('*')) {
    if (el.closest('svg') || el.closest('#intro') || el.closest('.tq-sr, .sr-only, .visually-hidden')) continue;
    if (!inLanding(el)) continue;
    const r0 = el.getBoundingClientRect();
    const r = { left: r0.left, right: r0.right, width: r0.width, height: r0.height, top: r0.top + off, bottom: r0.bottom + off };
    if (r.width === 0 || r.height === 0 || r.bottom < -40 || r.top > maxY) continue;
    if (!visibleForPaint(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (el.tagName === 'VIDEO' || el.tagName === 'IMG') {
      const src = el.tagName === 'VIDEO' ? el.poster : (el.currentSrc || el.src);
      const bl = parseFloat(cs.borderLeftWidth) || 0, bt = parseFloat(cs.borderTopWidth) || 0;
      const br = parseFloat(cs.borderRightWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
      if (el.tagName === 'VIDEO') ops.push({ k: 'rect', x: r.left, y: r.top, w: r.width, h: r.height, c: '#0e1118' });
      if (src) ops.push({ k: 'img', src, x: r.left + bl, y: r.top + bt, w: r.width - bl - br, h: r.height - bt - bb, fit: cs.objectFit, a: parseFloat(cs.opacity) || 1, ink: el.tagName === 'IMG' && !inLanding(el) });
    }
    if (el.tagName === 'IMG') continue;
    const bg = parseColor(cs.backgroundColor);
    if (bg && cs.backgroundImage === 'none') {
      // rounded backgrounds (e.g. the round video play button) keep their radius on the book page
      const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.width / 2, r.height / 2);
      ops.push(rad > 0 ? { k: 'rrect', x: r.left, y: r.top, w: r.width, h: r.height, r: rad, c: bg } : { k: 'rect', x: r.left, y: r.top, w: r.width, h: r.height, c: bg });
    }
    // simple icon SVGs inside buttons (the play triangle): paint their filled paths
    if (el.tagName === 'BUTTON') for (const sv of el.querySelectorAll('svg')) {
      const vb = sv.viewBox && sv.viewBox.baseVal, sr0 = sv.getBoundingClientRect();
      if (!vb || !vb.width || !sr0.width) continue;
      for (const p of sv.querySelectorAll('path')) {
        const fc = parseColor(getComputedStyle(p).fill);
        if (fc) ops.push({ k: 'path', d: p.getAttribute('d'), x: sr0.left, y: sr0.top + off, sx: sr0.width / vb.width, sy: sr0.height / vb.height, vx: vb.x, vy: vb.y, c: fc });
      }
    }
    const sides = [['Top', r.left, r.top, r.width, 0], ['Bottom', r.left, r.bottom, r.width, 0], ['Left', r.left, r.top, 0, r.height], ['Right', r.right, r.top, 0, r.height]];
    for (const [s, x, y, ww, hh] of sides) {
      const bw = parseFloat(cs['border' + s + 'Width']) || 0;
      const bc = parseColor(cs['border' + s + 'Color']);
      if (bw > 0 && bc && cs['border' + s + 'Style'] !== 'none') {
        if (s === 'Top') ops.push({ k: 'rect', x, y, w: ww, h: bw, c: bc });
        else if (s === 'Bottom') ops.push({ k: 'rect', x, y: y - bw, w: ww, h: bw, c: bc });
        else if (s === 'Left') ops.push({ k: 'rect', x, y, w: bw, h: hh, c: bc });
        else ops.push({ k: 'rect', x: x - bw, y, w: bw, h: hh, c: bc });
      }
    }
  }
  const measure = document.createElement('canvas').getContext('2d');
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let node;
  while ((node = walker.nextNode())) {
    const parent = node.parentElement;
    if (!parent || parent.closest('svg') || parent.closest('#intro') || parent.closest('.tq-sr, .sr-only, .visually-hidden') || !node.nodeValue.trim() || !visibleForPaint(parent)) continue;
    if (landRoot && parent !== landRoot && !landRoot.contains(parent)) continue;
    const pr = parent.getBoundingClientRect();
    if (pr.height === 0 || pr.bottom + off < -40 || pr.top + off > maxY) continue;
    const cs = getComputedStyle(parent);
    if (cs.visibility === 'hidden') continue;
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const caps = (cs.fontVariantCaps || cs.fontVariant || '').indexOf('small-caps') >= 0;
    measure.font = font;
    const asc = measure.measureText('Hg').fontBoundingBoxAscent;
    const tt = cs.textTransform;
    const stroke = parseFloat(cs.webkitTextStrokeWidth) || 0;
    let alpha = 1; for (let e = parent; e && e !== main.parentElement; e = e.parentElement) alpha *= parseFloat(getComputedStyle(e).opacity) || 0;
    if (alpha < 0.01) continue;
    const re = /\S+/g; let m;
    while ((m = re.exec(node.nodeValue))) {
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      const rects = range.getClientRects();
      if (!rects.length) continue;
      const rr = { left: rects[0].left, top: rects[0].top + off, bottom: rects[0].bottom + off, height: rects[0].height };
      if (rr.bottom < -40 || rr.top > maxY) continue;
      let word = m[0];
      if (tt === 'uppercase') word = word.toUpperCase();
      else if (tt === 'lowercase') word = word.toLowerCase();
      else if (tt === 'capitalize') word = word.charAt(0).toUpperCase() + word.slice(1);
      ops.push({
        k: 'text', t: word, x: rr.left, y: rr.top + (isFinite(asc) ? asc : rr.height * 0.8), font, caps,
        c: cs.color, ls: cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing,
        sw: stroke, sc: cs.webkitTextStrokeColor || cs.color, a: alpha
      });
    }
  }
  return ops;
}

/* Paint the right-hand page (or a viewport-sized window of it) exactly as the site looks at the landing scroll position. */
function drawFitted(g, img, x, y, w, h, fit) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  if (fit === 'cover' || fit === 'contain') {
    const sc = fit === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
    const dw = iw * sc, dh = ih * sc;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    g.restore();
  } else g.drawImage(img, x, y, w, h);
}
function paintSitePage(canvas, paper, L, ops, rect, images) {
  const g = canvas.getContext('2d');
  const k = canvas.width / (rect.x1 - rect.x0);          // canvas px per world unit
  const s = k / L.S;                                      // canvas px per CSS px
  const tx = (L.x0 - rect.x0) * k, ty = (L.z0 - rect.z0) * k;
  g.setTransform(s, 0, 0, s, tx, ty);
  const cssX0 = (rect.x0 - L.x0) * L.S, cssY0 = (rect.z0 - L.z0) * L.S;
  const cssX1 = (rect.x1 - L.x0) * L.S, cssY1 = (rect.z1 - L.z0) * L.S;
  g.fillStyle = '#e9dfc6'; g.fillRect(cssX0, cssY0, cssX1 - cssX0, cssY1 - cssY0);
  // the site's paper tiles start at the top of the document, which sits L.land px above the landing view
  tilePaper(g, paper, 764, L.vw / 2 - 382, -L.land, cssX0, cssY0, cssX1, cssY1);
  if (L.edges) {
    // the site's own aged edge strips (body background), same width and vertical phase
    const { left, right, w: ew } = L.edges;
    const column = (img, x) => {
      const eh = ew * img.height / img.width;
      for (let y = -L.land + Math.floor((cssY0 + L.land) / eh) * eh; y < cssY1; y += eh) g.drawImage(img, x, y, ew, eh + 0.5);
    };
    column(left, 0);
    column(right, L.vw - ew);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  burnEdges(g, (0 - rect.x0) * k, (-H / 2 - rect.z0) * k, W * k, H * k, k, 4242, L.sideBurn, 0.035, L.sideDark);
  g.setTransform(s, 0, 0, s, tx, ty);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  for (const op of ops) {
    if (op.k === 'rect') { g.fillStyle = op.c; g.fillRect(op.x, op.y, op.w, op.h); continue; }
    if (op.k === 'rrect') { g.fillStyle = op.c; g.beginPath(); if (g.roundRect) g.roundRect(op.x, op.y, op.w, op.h, op.r); else g.arc(op.x + op.w / 2, op.y + op.h / 2, Math.min(op.w, op.h) / 2, 0, Math.PI * 2); g.fill(); continue; }
    if (op.k === 'path') { g.save(); g.translate(op.x, op.y); g.scale(op.sx, op.sy); g.translate(-op.vx, -op.vy); g.fillStyle = op.c; try { g.fill(new Path2D(op.d)); } catch (e) {} g.restore(); continue; }
    if (op.k === 'img') {
      const im = images && images.get(op.src);
      if (im) { g.save(); g.globalAlpha = op.a; if (op.ink) g.globalCompositeOperation = 'multiply'; drawFitted(g, im, op.x, op.y, op.w, op.h, op.fit); g.restore(); }
      continue;
    }
    g.font = op.font;
    if ('fontVariantCaps' in g) g.fontVariantCaps = op.caps ? 'small-caps' : 'normal';
    if ('letterSpacing' in g) g.letterSpacing = op.ls;
    g.fillStyle = op.c; g.globalAlpha = op.a == null ? 1 : op.a;
    g.shadowColor = 'rgba(35,28,21,.45)'; g.shadowBlur = 0.6 * s;
    g.fillText(op.t, op.x, op.y);
    g.shadowBlur = 0;
    if (op.sw > 0) { g.lineWidth = op.sw; g.strokeStyle = op.sc; g.lineJoin = 'round'; g.strokeText(op.t, op.x, op.y); }
    g.globalAlpha = 1;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
}

/* ---------- geometry ---------- */
function roundedSlab(THREE, w, h, depth, r) {
  const s = new THREE.Shape();
  const x0 = 0, x1 = w, y0 = -h / 2, y1 = h / 2;
  s.moveTo(x0 + r * 0.25, y0);
  s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r * 0.25, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r * 0.25);
  s.lineTo(x0, y0 + r * 0.25); s.quadraticCurveTo(x0, y0, x0 + r * 0.25, y0);
  const bt = Math.min(0.005, depth * 0.2);
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bt, bevelEnabled: true, bevelThickness: bt, bevelSize: bt, bevelOffset: -bt, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, bt);
  g.rotateX(-Math.PI / 2);
  // after rotation: extrusion runs along +y, shape y maps to -z
  const p = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal;
  const cap = g.groups[0], sideGrp = g.groups[1];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (i < cap.count) uv.setXY(i, x / w, (h / 2 - z) / h);
    else uv.setXY(i, (x + z + h) * 0.45, y * 6);
  }
  uv.needsUpdate = true;
  const half = cap.count / 2;
  const firstIsTop = n.getY(0) > 0;
  g.clearGroups();
  g.addGroup(0, half, firstIsTop ? 0 : 2);
  g.addGroup(half, half, firstIsTop ? 2 : 0);
  g.addGroup(sideGrp.start, sideGrp.count, 1);
  return g;
}

function makePage(THREE) {
  const count = (NU + 1) * (NV + 1);
  const pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  pos.setUsage(THREE.DynamicDrawUsage);
  const uvF = new Float32Array(count * 2), uvB = new Float32Array(count * 2);
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const idx = j * (NU + 1) + i, s = i / NU, v = j / NV;
    uvF[idx * 2] = s; uvF[idx * 2 + 1] = 1 - v;
    uvB[idx * 2] = 1 - s; uvB[idx * 2 + 1] = 1 - v;
  }
  const iF = [], iB = [];
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
    iF.push(a, c, b, b, c, d);
    iB.push(a, b, c, b, d, c);
  }
  const geoF = new THREE.BufferGeometry(), geoB = new THREE.BufferGeometry();
  geoF.setAttribute('position', pos); geoF.setAttribute('uv', new THREE.BufferAttribute(uvF, 2)); geoF.setIndex(iF);
  geoB.setAttribute('position', pos); geoB.setAttribute('uv', new THREE.BufferAttribute(uvB, 2)); geoB.setIndex(iB);
  return { pos, geoF, geoB, last: -1 };
}

/* t837: inside of the front board: an oxblood endpaper with a gold damask lattice and a cream frontispiece
   cartouche (rosette, OC Light & Magic, Ex Libris), framed by a double gold rule. Paper grain shows through. */
function paintEndpaper(g, w, h) {
  const u = w / 768;
  g.save();
  g.translate(0, h); g.scale(1, -1);   // the board's inner face samples this canvas flipped vertically
  g.globalCompositeOperation = 'multiply';
  const base = g.createRadialGradient(w * .5, h * .45, w * .1, w * .5, h * .5, w * .95);
  base.addColorStop(0, '#8a2a26'); base.addColorStop(.6, '#6a1a1c'); base.addColorStop(1, '#3e0e10');
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  // damask lattice
  const gold = 'rgba(214,170,92,';
  const step = 64 * u;
  g.lineWidth = 1.1 * u;
  for (let y = -step; y < h + step; y += step) {
    for (let x = -step; x < w + step; x += step) {
      const ox = ((Math.round(y / step) % 2) ? step / 2 : 0) + x;
      g.strokeStyle = gold + '.22)';
      g.beginPath(); g.moveTo(ox, y - step / 2); g.lineTo(ox + step / 2, y); g.lineTo(ox, y + step / 2); g.lineTo(ox - step / 2, y); g.closePath(); g.stroke();
      // small four-petal motif at each node
      g.fillStyle = gold + '.30)';
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        g.beginPath(); g.ellipse(ox + Math.cos(a) * 5 * u, y + Math.sin(a) * 5 * u, 4.2 * u, 1.9 * u, a, 0, Math.PI * 2); g.fill();
      }
      g.beginPath(); g.arc(ox, y, 1.6 * u, 0, Math.PI * 2); g.fillStyle = gold + '.45)'; g.fill();
    }
  }
  // double gold rule
  const m1 = 34 * u, m2 = 44 * u;
  g.strokeStyle = gold + '.75)'; g.lineWidth = 2.4 * u; g.strokeRect(m1, m1, w - 2 * m1, h - 2 * m1);
  g.strokeStyle = gold + '.55)'; g.lineWidth = 1 * u; g.strokeRect(m2, m2, w - 2 * m2, h - 2 * m2);
  // frontispiece cartouche
  const cx = w / 2, cy = h * .47, rx = w * .27, ry = h * .2;
  const sh = g.createRadialGradient(cx, cy, 0, cx, cy, rx * 1.6);
  sh.addColorStop(0, 'rgba(0,0,0,.35)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sh; g.beginPath(); g.ellipse(cx, cy + 6 * u, rx * 1.18, ry * 1.18, 0, 0, Math.PI * 2); g.fill();
  const cream = g.createRadialGradient(cx, cy - ry * .3, rx * .1, cx, cy, rx * 1.1);
  cream.addColorStop(0, '#f7eedb'); cream.addColorStop(1, '#e3d2b0');
  g.fillStyle = cream; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#b98a3e'; g.lineWidth = 3 * u; g.stroke();
  g.strokeStyle = 'rgba(185,138,62,.7)'; g.lineWidth = 1 * u;
  g.beginPath(); g.ellipse(cx, cy, rx - 9 * u, ry - 9 * u, 0, 0, Math.PI * 2); g.stroke();
  if (GUIDE_STAR) {
    const sw = rx * .55, shh = sw * (GUIDE_STAR.height / GUIDE_STAR.width);
    g.globalAlpha = .9; g.drawImage(GUIDE_STAR, cx - sw / 2, cy - ry * .62, sw, shh); g.globalAlpha = 1;
  }
  g.fillStyle = '#5a1a16'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = `italic 400 ${Math.round(22 * u)}px ${FONT}`; g.fillText('Ex Libris', cx, cy + ry * .22);
  g.font = `700 ${Math.round(34 * u)}px ${FONT}`; g.fillText('OC Light & Magic', cx, cy + ry * .5);
  g.fillStyle = '#8a6a3a'; g.font = `400 ${Math.round(15 * u)}px ${FONT}`; g.fillText('A GUIDE TO MARKETING  ·  MMXXVI', cx, cy + ry * .74);
  // soft gilt sheen toward the hinge
  const sheen = g.createLinearGradient(0, 0, w, 0);
  sheen.addColorStop(0, 'rgba(255,214,150,0)'); sheen.addColorStop(.85, 'rgba(255,214,150,.06)'); sheen.addColorStop(1, 'rgba(255,214,150,.14)');
  g.fillStyle = sheen; g.fillRect(0, 0, w, h);
  g.restore();
}

/* t837: optional page whoosh. Only after the visitor has unlocked audio with a click, tap or key (never on wheel
   alone), very quiet, synthesized (no file). Filtered noise swell that follows the turn's length. */
let WHOOSH_CTX = null;
function unlockWhoosh() {
  if (WHOOSH_CTX || !(window.AudioContext || window.webkitAudioContext)) return;
  try { WHOOSH_CTX = new (window.AudioContext || window.webkitAudioContext)(); WHOOSH_CTX.resume && WHOOSH_CTX.resume(); } catch (e) { WHOOSH_CTX = null; }
}
['pointerdown', 'keydown', 'touchend'].forEach((t) => window.addEventListener(t, unlockWhoosh, { capture: true, passive: true }));
function pageWhoosh(durMs) {
  const ac = WHOOSH_CTX;
  if (!ac || ac.state !== 'running' || REDUCE_MOTION || new URLSearchParams(location.search).get('whoosh') === '0') return;
  try {
    const d = Math.max(0.4, (durMs || 1200) / 1000 * 0.8), n = Math.round(ac.sampleRate * d);
    const buf = ac.createBuffer(1, n, ac.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(); src.buffer = buf;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.7;
    const t0 = ac.currentTime;
    bp.frequency.setValueAtTime(500, t0); bp.frequency.exponentialRampToValueAtTime(2400, t0 + d * 0.45); bp.frequency.exponentialRampToValueAtTime(700, t0 + d);
    const gn = ac.createGain();
    gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(0.035, t0 + d * 0.4); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    src.connect(bp); bp.connect(gn); gn.connect(ac.destination);
    src.start(t0); src.stop(t0 + d + 0.02);
  } catch (e) { /* sound is optional */ }
}

/* Turn a page: root and tip angles follow offset easings (tip leads while lifting, trails while falling),
   and the bottom corner leads the top, so the sheet bends and twists like paper. */
function bendPage(pg, p) {
  if (pg.last === p) return;
  pg.last = p;
  const a = pg.pos.array, ds = W / NU, thE = pg.thetaEnd;
  for (let j = 0; j <= NV; j++) {
    const v = j / NV, z = -H / 2 + v * H;
    const pv = clamp(p * 1.2 - 0.2 * (1 - v));
    const e1 = easeInOutSine(pv);
    // t837: the free edge trails more (a softer curl) and, as the leaf lands, lifts a hair and settles (flutter)
    const e2 = clamp(e1 + 0.24 * Math.sin(2 * Math.PI * pv) * (0.7 + 0.3 * v));
    const w = clamp((pv - 0.8) / 0.2);
    const flutter = 0.11 * Math.sin(Math.PI * w) * (1 - 0.45 * w) * (0.8 + 0.2 * v);
    const th0 = thE * e1, th1 = thE * e2 - flutter;
    const hy = lerp(pg.yRight, pg.yLeft, smooth(0.35, 0.9, pv)) + 0.045 * Math.sin(Math.PI * pv);
    let x = 0, y = 0;
    for (let i = 0; i <= NU; i++) {
      const k = (j * (NU + 1) + i) * 3;
      a[k] = x; a[k + 1] = hy + y; a[k + 2] = z;
      const s = (i + 0.5) / NU;
      const ang = th0 + (th1 - th0) * Math.pow(s, 1.5);
      x += Math.cos(ang) * ds; y += Math.sin(ang) * ds;
    }
  }
  pg.pos.needsUpdate = true;
  pg.geoF.computeVertexNormals();
  pg.geoB.computeVertexNormals();
}

/* ---------- main ---------- */
function loadEdges() {
  // The site paints aged edge strips as the body background; reuse them so the landing page matches exactly.
  const cs = getComputedStyle(document.body);
  if (!/edge-left/.test(cs.backgroundImage) || !/edge-right/.test(cs.backgroundImage)) return Promise.resolve(null);
  const w = parseFloat(String(cs.backgroundSize).split(',')[0]) || 110;
  return Promise.all([
    loadImage(new URL('../assets/edge-left.webp', import.meta.url).href),
    loadImage(new URL('../assets/edge-right.webp', import.meta.url).href)
  ]).then(([left, right]) => ({ left, right, w }))
    .catch((e) => { console.error('[intro] edge strips not painted into the landing page', e); return null; });
}

/* Spacer: stage height (100lvh) + scrub distance; content is pulled up under the stage's final position. */
function sizeSpacer() {
  const hs = Math.round(stage.getBoundingClientRect().height) || window.innerHeight;
  const scrub = Math.round(hs * AFTER_SCREENS);
  /* t980: the intro is a 100svh section in document flow. Do not add a negative
     margin or a tall scrub spacer, and never pin the body. */
  overlay.style.height = '';
  overlay.style.marginBottom = '';
  state.scrub = scrub;
  return { hs, scrub };
}

async function start() {
  window.__oclmIntroFreeScroll = true; // t980: before any listener can capture scroll
  const t0 = performance.now();
  const canvas = stage.querySelector('canvas');
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2') || probe.getContext('webgl');
  if (!gl) return armStaticCover('WebGL is not available in this browser');
  const lose = gl.getExtension('WEBGL_lose_context');
  if (lose) lose.loseContext();
  sizeSpacer();
  const directTarget = root.classList.contains('direct-to-film')
    ? (document.getElementById('watch') || document.getElementById('jq'))
    : document.getElementById(location.hash.slice(1));
  if (directTarget) directTarget.scrollIntoView({ block: 'start', behavior: 'instant' });
  // Refresh / scroll restoration often lands mid-scrub before WebGL is ready. Pin the closed
  // book at the top until the scene is built (or the visitor deliberately scrolls). After that,
  // scrolling down still scrubs pages as usual.
  /* t986: never yank scroll to 0 on load or while assets load. Scroll is
     free until the visitor taps Press play. Back-from-checkout is restored
     by form.js; ceremony keeps its own scroll position. */
  let userIntentScroll = false;
  const markUserScroll = () => { userIntentScroll = true; };
  for (const ev of ['pointerup', 'mouseup', 'touchend', 'click', 'keydown', 'pointerdown', 'touchstart', 'wheel', 'touchmove']) {
    window.addEventListener(ev, markUserScroll, { passive: true, capture: true });
    state.cleanup.push(() => window.removeEventListener(ev, markUserScroll, { capture: true }));
  }
  // edge strips are only needed for the landing page, painted after the first frame; don't hold the book for them
  const edgesP = loadEdges();
  const loadNcStill = (file, key) => loadImage(new URL('../assets/media/naturescall/' + file, import.meta.url).href)
    .then((img) => { NC_STILLS[key] = img; if (key === 'grass') NC_HERO_STILL = img; })
    .catch((e) => { console.error('[intro] Nature’s Call ' + key + ' poster not loaded', e); });
  const stillsP = Promise.all([
    loadNcStill('spacex-page-poster-t963.webp', 'spacex'),  // t966: first leaf only
    loadNcStill('nc-grass-poster-t875.webp', 'grass')       // t967: right-hand / landing page — not a second SpaceX
  ]);
  const [THREE, paper] = await withTimeout(Promise.all([
    import('./vendor/three.module.min.js'),
    loadImage(new URL('../assets/paper-bg.jpg', import.meta.url).href),
    loadFonts(),
    loadGuideStar(),
    stillsP
  ]), 30000, 'loading the intro assets');
  if (state.done) return;
  const tb = performance.now();
  await build(THREE, paper, edgesP, canvas);
  if (PREVIEW) console.info(`[intro] assets ${Math.round(tb - t0)} ms, scene build ${Math.round(performance.now() - tb)} ms`);
}

async function build(THREE, paper, edgesP, canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5); // jank: 2x retina fill cost was the main per-frame load
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE, alpha: true, powerPreference: MOBILE ? 'default' : 'high-performance', preserveDrawingBuffer: DEBUG_P !== null });
  state.renderer = renderer;
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = !MOBILE;          // t848: no shadow pass on phones (fake contact shadow below)
  renderer.shadowMap.autoUpdate = false;         // t848: re-render the shadow map only when something moved
  renderer.shadowMap.needsUpdate = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;   // PCF + radius = soft, wide penumbra (no thin hard slivers)
  renderer.setClearColor(0x000000, 0);
  renderer.debug.onShaderError = (glc, program, vs, fs) => {   // three only warns by default; a broken shader must be loud
    const log = [glc.getProgramInfoLog(program), glc.getShaderInfoLog(vs), glc.getShaderInfoLog(fs)].filter(Boolean).join('\n');
    setTimeout(() => abandon('a WebGL shader failed to compile', new Error(log || 'shader error')), 0);
  };
  canvas.addEventListener('webglcontextlost', (e) => {
    if (state.done) return;
    e.preventDefault();
    if (stage) stage.classList.remove('gl-ready', 'intro-cover-live');
    if (!stage || stage.classList.contains('is-cover-closed') || !root.classList.contains('intro-await')) {
      armStaticCover('WebGL context was lost');
    } else {
      abandon('WebGL context was lost');
    }
  });

  const aniso = renderer.capabilities.getMaxAnisotropy();
  const tex = (c, srgb = true) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = aniso;
    return t;
  };

  const scene = new THREE.Scene();
  state.scene = scene;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.03, 60);

  /* lights */
  const hemi = new THREE.HemisphereLight(0xf3f1ee, 0x161618, 0.72);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xf5f3ef, 2.7);
  key.position.set(-1.6, 4.6, 2.1);
  key.target.position.set(0.3, 0, 0);
  key.castShadow = !MOBILE;
  key.shadow.mapSize.set(1536, 1536);
  key.shadow.radius = 7;
  Object.assign(key.shadow.camera, { left: -1.9, right: 1.9, top: 1.9, bottom: -1.9, near: 1, far: 9 });
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.014;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xcfd4dc, 0.7);
  rim.position.set(2.5, 1.6, -2.8);
  scene.add(rim);
  // t837: a low warm candle light from the upper left gilds the board edges and page block
  const candle = new THREE.PointLight(0xf0eeea, 0, 6, 1.6);
  candle.position.set(-1.7, 0.55, -1.35);
  scene.add(candle);
  const K0 = { hemi: hemi.intensity, key: key.intensity, rim: rim.intensity, candle: candle.intensity };

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.42 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.001; ground.receiveShadow = true;
  ground.material.depthWrite = false;   // glow sprites may dip below the table plane without being clipped
  ground.visible = !MOBILE;
  scene.add(ground);
  /* t848: phones: a cheap painted contact shadow instead of the shadow map */
  let fakeShadow = null;
  if (MOBILE) {
    const sc = makeCanvas(256, 256), sg = sc.getContext('2d');
    const gr = sg.createRadialGradient(128, 128, 10, 128, 128, 128);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.32)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = gr; sg.fillRect(0, 0, 256, 256);
    const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
    fakeShadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false, opacity: 0.85 }));
    fakeShadow.rotation.x = -Math.PI / 2; fakeShadow.position.y = 0.0006; fakeShadow.renderOrder = -1;
    scene.add(fakeShadow);
  }

  /* cloth */
  const cover = paintCloth(1024, 1591, 11, paintCoverInk(1024, 1591));
  const plain = paintCloth(512, 795, 23, null);
  const spine = paintCloth(256, 2048, 37, paintSpineInk(256, 2048));
  const coverMap = tex(cover.color), coverBump = tex(cover.bump, false);
  const plainMap = tex(plain.color), plainBump = tex(plain.bump, false);
  [plainMap, plainBump].forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
  const spineMap = tex(spine.color), spineBump = tex(spine.bump, false);
  const clothMat = (map, bump) => new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.4, roughness: 0.86, metalness: 0 });
  const matCover = clothMat(coverMap, coverBump);
  /* t1143g: gold foil letters — metalness/roughness maps from the ink mask, so the drifting glint light shimmers across the letters as the book turns (real light physics, not a painted highlight). */
  if (cover.metal && cover.rough) {
    matCover.metalnessMap = tex(cover.metal, false);
    matCover.roughnessMap = tex(cover.rough, false);
    matCover.metalness = 1;
    matCover.roughness = 1;
  }
  const matCloth = clothMat(plainMap, plainBump);
  const matSpine = clothMat(spineMap, spineBump);
  /* a soft light that drifts over the closed cover (reads as moving light on matte cloth, follows the visitor's tilt) */
  const glint = new THREE.PointLight(0xf2f0ea, 0, 2.6, 2);
  scene.add(glint);
  const matClothDark = new THREE.MeshStandardMaterial({ color: 0x5a1015, roughness: 0.9 });

  /* paper materials fade from lit to exact (emissive) at the end, so the last frame equals the site pixels */
  const paperMats = [];
  /* Paper fibre detail: a tileable normal + roughness map so the key light rakes across grain and fibres. Skipped on weak
     GPUs (WebGL1 or small max texture size) and smaller on phones. The lights fade to zero in the hand-off, so it never
     touches the exact final frame. */
  const caps = renderer.capabilities;
  let fibre = null;
  if (!OFF.has('fibre') && caps.isWebGL2 && caps.maxTextureSize >= 4096) {
    try {
      const n = Math.min(window.innerWidth, window.innerHeight) <= 600 ? 256 : 512;
      const d = makePaperDetail(n, 913);
      const mk = (c) => { const t = tex(c, false); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
      fibre = { normal: mk(d.normal), rough: mk(d.rough), tile: 0.34 };   // one tile ~ a third of the page width
    } catch (e) { console.error('[intro] paper fibre detail skipped', e); fibre = null; }
  }
  const fibreFor = (wu, hu) => {   // textures repeat per material so the fibre scale is the same on every sheet
    if (!fibre) return {};
    const nm = fibre.normal.clone(), rm = fibre.rough.clone();
    [nm, rm].forEach((t) => { t.repeat.set(wu / fibre.tile, hu / fibre.tile); t.needsUpdate = true; });
    return { normalMap: nm, normalScale: new THREE.Vector2(0.42, 0.42), roughnessMap: rm, roughness: 1 };
  };
  const paperMat = (map, wu = W, hu = H, grain = true) => {
    const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.94, metalness: 0, ...(grain ? fibreFor(wu, hu) : {}) });
    paperMats.push(m);
    return m;
  };

  /* golden shimmer: a soft diagonal band of light glides across the title page; the type catches it more than the paper.
     Added after colour conversion, scaled by uShimA, which is exactly 0 long before the dive (the hand-off stays exact). */
  const SHIM_T0 = 0.55, SHIM_T1 = 0.92;   // title-page shimmer sweep window, in t units (title page lies flat from ~0.4 until it turns at TL.pageStart)
  const shim = { a: { value: 0 }, x: { value: -1 }, k: { value: 0.5 } };
  const addShimmer = (m) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uShimA = shim.a; sh.uniforms.uShimX = shim.x; sh.uniforms.uShimK = shim.k;
      sh.fragmentShader = 'uniform float uShimA;\nuniform float uShimX;\nuniform float uShimK;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `
        #ifdef USE_MAP
        if (uShimA > 0.0) {
          vec3 tx = texture2D(map, vMapUv).rgb;
          float ink = smoothstep(0.32, 0.06, dot(tx, vec3(0.299, 0.587, 0.114)));
          float d = vMapUv.x * 0.75 + (1.0 - vMapUv.y) * uShimK - uShimX;
          float band = exp(-d * d / 0.005) + 0.15 * exp(-d * d / 0.02);
          gl_FragColor.rgb += vec3(1.0, 0.72, 0.3) * band * uShimA * (0.13 + 0.85 * ink);
        }
        #endif
        #include <dithering_fragment>`);
    };
    m.customProgramCacheKey = () => 'oclm-shimmer';
  };

  /* MOCK print-by-light: the dive page (right page + landing quad) starts as blank aged paper. A gold foil band sweeps
     diagonally across it (uFoilX), then during the dive a soft diagonal "light front" (uPrintX) prints the site in its
     wake, with a warm glow riding the front. Both are driven by world xz so the page and landing quad stay seamless.
     uPrintX ends far past the page and the glow is 0 before the lights go out, so the hand-off frame stays exact. */
  const prt = { x: { value: -1 }, g: { value: 0 }, fx: { value: -1 }, fa: { value: 0 } };
  const addPrint = (m, blank) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uBlank = { value: blank }; sh.uniforms.uPrintX = prt.x; sh.uniforms.uPrintG = prt.g;
      sh.uniforms.uFoilX = prt.fx; sh.uniforms.uFoilA = prt.fa;
      sh.vertexShader = 'varying vec3 vPW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n  vPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      const pre = 'uniform sampler2D uBlank;\nuniform float uPrintX;\nuniform float uPrintG;\nuniform float uFoilX;\nuniform float uFoilA;\nvarying vec3 vPW;\n' +
        'float prtD(){ return vPW.x * 0.6 + (vPW.z + 0.775) * 0.5; }\n' +
        'float prtM(){ return smoothstep(uPrintX + 0.12, uPrintX - 0.12, prtD()); }\n';
      sh.fragmentShader = pre + sh.fragmentShader
        .replace('#include <map_fragment>', `#ifdef USE_MAP
          vec4 sampledDiffuseColor = mix(texture2D(uBlank, vMapUv), texture2D(map, vMapUv), prtM());
          diffuseColor *= sampledDiffuseColor;
        #endif`)
        .replace('#include <emissivemap_fragment>', `#ifdef USE_EMISSIVEMAP
          vec4 emissiveColor = mix(texture2D(uBlank, vEmissiveMapUv), texture2D(emissiveMap, vEmissiveMapUv), prtM());
          totalEmissiveRadiance *= emissiveColor.rgb;
        #endif`)
        .replace('#include <dithering_fragment>', `
          float pd = prtD();
          float fd = pd - uFoilX;
          float foil = (exp(-fd * fd / 0.004) + 0.2 * exp(-fd * fd / 0.03)) * uFoilA;
          float ed = pd - uPrintX;
          float edge = exp(-ed * ed / 0.006) * uPrintG;
          gl_FragColor.rgb += vec3(1.0, 0.74, 0.32) * (0.26 * foil + 0.22 * edge);
          #include <dithering_fragment>`);
    };
    m.customProgramCacheKey = () => 'oclm-print';
  };

  /* t818: full-bleed VideoTexture, cover-cropped like the original canvas blit, source color.
     Only the worn paperEdges from the canvas show at the page rim. */
  const addFullPageFilmShader = (m, filmTex, filmAspect) => {
    const prevCompile = m.onBeforeCompile;
    const prevKey = m.customProgramCacheKey;
    const uFilm = { value: filmTex };
    const uFilmOn = { value: 0 };
    // page is W×H; video is 16:9. Cover-crop sides the same way paintFullBleedStill does.
    const rC = (W / H) / (filmAspect || 16 / 9);
    const uCover = { value: rC < 1 ? rC : 1 };
    const uCoverY = { value: rC < 1 ? 1 : 1 / rC };
    m.userData.uFilmOn = uFilmOn;
    m.onBeforeCompile = function (sh, renderer) {
      if (prevCompile) prevCompile.call(this, sh, renderer);
      sh.uniforms.uFilm = uFilm;
      sh.uniforms.uFilmOn = uFilmOn;
      sh.uniforms.uCover = uCover;
      sh.uniforms.uCoverY = uCoverY;
      sh.fragmentShader = 'uniform sampler2D uFilm;\nuniform float uFilmOn;\nuniform float uCover;\nuniform float uCoverY;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `#ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D(map, vMapUv);
          if (uFilmOn > 0.5) {
            vec2 pu = vec2(vMapUv.x * uCover + (1.0 - uCover) * 0.5, vMapUv.y * uCoverY + (1.0 - uCoverY) * 0.5);
            vec3 film = texture2D(uFilm, pu).rgb;
            // t837 grass fix: three uploads video textures as linear RGBA8 and decodes sRGB in its own map shader
            // (DECODE_VIDEO_TEXTURE). This custom sampler skipped that, so the clip was gamma-encoded twice and read
            // washed-out gray. Decode sRGB -> linear here.
            film = mix(pow(film * 0.9478672986 + vec3(0.0521327014), vec3(2.4)), film * 0.0773993808, vec3(lessThanEqual(film, vec3(0.04045))));
            float e = min(min(vMapUv.x, 1.0 - vMapUv.x), min(vMapUv.y, 1.0 - vMapUv.y));
            float m = smoothstep(0.0, 0.014, e);
            sampledDiffuseColor = vec4(mix(sampledDiffuseColor.rgb, film, m), 1.0);
          }
          diffuseColor *= sampledDiffuseColor;
        #endif`)
        .replace('#include <opaque_fragment>', `
          // t837: the film page (or its graded poster) shows its true colour; the lights only darken it (curl shadows,
          // a page tilted away mid-turn) and can never lift it, so the warm key light no longer washes the lawn gray
          {
            vec3 fb = sampledDiffuseColor.rgb;
            float lb = dot(fb, vec3(0.2126, 0.7152, 0.0722));
            float lo = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
            float shade = clamp(lo / max(lb, 1e-4), 0.92, 1.0);
            outgoingLight = fb * shade;
          }
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = function () {
      const base = prevKey ? prevKey.call(this) : '';
      return base + '|oclm-fullpage-t818';
    };
    return uFilmOn;
  };

  /* layout-dependent values (final framing, spacer, site capture) */
  const L = { edges: null };   // set once the edge strips arrive (after the first frame)
  const pageTexPx = [1024, Math.round(1024 * H / W)];
  function computeLayout() {
    const sp = sizeSpacer();
    L.scrub = sp.scrub; L.land = sp.scrub;                // content top (document y) == landing scroll position
    L.vw = Math.max(1, stage.clientWidth || window.innerWidth);
    L.vh = Math.max(1, sp.hs);
    L.narrow = L.vw / L.vh < 0.8;
    camera.fov = L.narrow ? 36 : 30;
    L.S = Math.max(L.vw / W, L.vh / H) * 1.015;          // CSS px per world unit at the end
    L.regW = L.vw / L.S; L.regH = L.vh / L.S;
    L.x0 = W / 2 - L.regW / 2;
    L.z0 = Math.min(-H / 2 + 0.06, -H / 2 + (H - L.regH) / 2);
    if (L.edges) {
      L.sideBurn = clamp(L.x0 + 0.02, 0.03, 0.3);
      L.sideDark = L.x0 > 0.03 ? L.x0 : 0;
    } else {
      L.sideBurn = clamp(L.x0 + (L.vw <= 600 ? 56 : 110) / L.S, 0.07, 0.3);
      L.sideDark = L.x0 > 0.03 ? L.x0 : 0;
    }
    L.cx = L.x0 + L.regW / 2; L.cz = L.z0 + L.regH / 2;
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const tanH = tanV * (L.vw / L.vh);
    L.d = L.regH / (2 * tanV);
    renderer.setSize(L.vw, L.vh, false);
    camera.aspect = L.vw / L.vh;
    camera.updateProjectionMatrix();
    /* t944: restore the t818/t835 establishing shot — camera starts farther back so the
       closed book sits small in frame (the book-opening experience). Open-page framing
       stays the t906 aerial fill so the grass reveal is full-bleed. */
    L.dist0 = Math.max(1.0 / tanV, (L.narrow ? 1.02 : 1.08) / tanH) * (L.narrow ? 1.15 : 1.05);
    /* t906: phones still fill the viewport with the open page. Desktop pulls the camera
       back so the open book sits in frame with margin (~70% height / 78% width), instead
       of a zoomed crop while pages turn. Flutter physics are unchanged. */
    L.distPage = L.narrow
      ? Math.min((H / 2) / 0.99 / tanV, (W / 2) / 1.0 / tanH)
      : Math.min((H / 2) / 0.70 / tanV, (W / 2) / 0.78 / tanH);
    L.distOpen = L.distPage;
  }
  computeLayout();
  const siteOps = () => captureSite((H / 2 - L.z0) * L.S + 40, window.scrollY - L.land);

  /* everything that makes up the book hangs from bookRoot, so it can levitate (only while closed; exactly 0 by the dive) */
  const bookRoot = new THREE.Group();
  scene.add(bookRoot);

  /* right-hand page (low-res whole page) and the viewport-sized landing quad (exact pixels) */
  const rightCanvas = makeCanvas(pageTexPx[0], pageTexPx[1]);
  const rightMap = tex(rightCanvas);
  const rightPage = new THREE.Mesh(new THREE.PlaneGeometry(W, H), paperMat(rightMap, W, H, false));   // dive page: 639ef00 material, no grain
  const rightBlankCanvas = makeCanvas(pageTexPx[0], pageTexPx[1]);
  const rightBlank = tex(rightBlankCanvas);
  addPrint(rightPage.material, rightBlank);
  rightPage.rotation.x = -Math.PI / 2;
  rightPage.position.set(W / 2, Y_RIGHT, 0);
  rightPage.receiveShadow = true;
  bookRoot.add(rightPage);
  let landing = null;
  const images = new Map();
  async function paintRightAndLanding() {
    /* t967: the page under the SpaceX leaf is the grass aerial, which hands
       off to the site hero. Never a second SpaceX still. */
    const still = NC_STILLS.grass || NC_HERO_STILL;
    const paintAerial = (canvas) => {
      const ctx = canvas.getContext('2d');
      const w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      if (still) {
        const iw = still.naturalWidth || still.width, ih = still.naturalHeight || still.height;
        if (iw && ih) {
          const sc = Math.max(w / iw, h / ih);
          ctx.drawImage(still, (w - iw * sc) / 2, (h - ih * sc) / 2, iw * sc, ih * sc);
          return;
        }
      }
      ctx.fillStyle = '#2f4a1f';
      ctx.fillRect(0, 0, w, h);
    };
    paintAerial(rightCanvas);
    rightMap.needsUpdate = true;
    paintAerial(rightBlankCanvas);
    rightBlank.needsUpdate = true;
    const maxSide = Math.min(4096, renderer.capabilities.maxTextureSize);
    let lw = Math.round(L.vw * dpr), lh = Math.round(L.vh * dpr);
    const f = Math.min(1, maxSide / Math.max(lw, lh));
    lw = Math.round(lw * f); lh = Math.round(lh * f);
    const lc = makeCanvas(lw, lh);
    paintAerial(lc);
    const lt = tex(lc);
    const lb = makeCanvas(lw, lh);
    paintAerial(lb);
    const lbt = tex(lb);
    lt.minFilter = THREE.LinearMipmapLinearFilter;
    if (landing) {
      scene.remove(landing);
      landing.geometry.dispose(); landing.material.map.dispose(); if (landing.userData.blank) landing.userData.blank.dispose();
      ['normalMap', 'roughnessMap'].forEach((k) => landing.material[k] && landing.material[k].dispose());
      paperMats.splice(paperMats.indexOf(landing.material), 1);
      landing.material.dispose();
    }
    landing = new THREE.Mesh(new THREE.PlaneGeometry(L.regW, L.regH), paperMat(lt, L.regW, L.regH, false));
    addPrint(landing.material, lbt); landing.userData.blank = lbt;
    landing.rotation.x = -Math.PI / 2;
    landing.position.set(L.cx, Y_LAND, L.cz);
    landing.receiveShadow = true;
    scene.add(landing);
  }
  // Work not needed for the closed book (landing page, inner page textures) is queued and done right after the first frame.
  const deferred = [];

  /* text block */
  const edgeMap = tex(paintEdges(256, 256, 5));
  edgeMap.wrapS = edgeMap.wrapT = THREE.RepeatWrapping;
  const matEdge = new THREE.MeshStandardMaterial({ map: edgeMap, bumpMap: edgeMap, bumpScale: 0.35, roughness: 0.92, color: 0xd8c8aa });   // slightly deeper so the light between the pages reads
  const blockTop = Y_RIGHT - 0.0004, blockH = blockTop - CT;
  const block = new THREE.Mesh(new THREE.BoxGeometry(W, blockH, H), matEdge);
  block.position.set(W / 2, CT + blockH / 2, 0);
  block.castShadow = true; block.receiveShadow = true;
  bookRoot.add(block);

  /* boards */
  const endCanvas = makeCanvas(768, Math.round(768 * HC / WC));
  {
    const g = endCanvas.getContext('2d');
    tilePaper(g, paper, 764 * (768 / WC) / L.S, 0, 0, 0, 0, endCanvas.width, endCanvas.height);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = 'rgb(226,212,188)'; g.fillRect(0, 0, endCanvas.width, endCanvas.height);
    g.globalCompositeOperation = 'source-over';
    paperTone(g, 0, 0, endCanvas.width, endCanvas.height, 768 / WC, 78);
    paintEndpaper(g, endCanvas.width, endCanvas.height);
    paperEdges(g, 0, 0, endCanvas.width, endCanvas.height, 768 / WC, 77, null);
  }
  const endMap = tex(endCanvas);
  endMap.center.set(0.5, 0.5); endMap.rotation = Math.PI;
  const matEnd = paperMat(endMap, WC, HC);
  const back = new THREE.Mesh(roundedSlab(THREE, WC, HC, CT, 0.03), [matCloth, matCloth, matCloth]);
  back.castShadow = true; back.receiveShadow = true;
  bookRoot.add(back);
  const coverPivot = new THREE.Group();
  coverPivot.position.set(0, HINGE_Y, 0);
  const front = new THREE.Mesh(roundedSlab(THREE, WC, HC, CT, 0.03), [matCover, matCloth, matEnd]);
  front.castShadow = true; front.receiveShadow = true;
  coverPivot.add(front);
  bookRoot.add(coverPivot);

  /* rounded spine */
  const spineGeo = new THREE.CylinderGeometry(SPINE_R, SPINE_R, HC - 0.004, 32, 1, false, Math.PI, Math.PI);
  spineGeo.rotateX(Math.PI / 2);
  spineGeo.scale(0.42, 1, 1);
  spineGeo.translate(0, SPINE_R, 0);
  const spineMesh = new THREE.Mesh(spineGeo, [matSpine, matClothDark, matClothDark]);
  spineMesh.castShadow = true; spineMesh.receiveShadow = true;
  bookRoot.add(spineMesh);

  /* turning pages */
  const content = readSiteContent();
  const specs = [
    { kind: 'title' }, { kind: 'preface' },
    { kind: 'tier', tier: content.tiers[0] }, { kind: 'tier', tier: content.tiers[1] },
    { kind: 'tier', tier: content.tiers[2] }, { kind: 'ornament',
      quote: "If you're just being logical, you're not thinking. You're just being logical." }
  ].map((s) => (s.kind === 'tier' && !s.tier ? { kind: 'contact' } : s));
  const pw = 768, ph = Math.round(768 * H / W);
  const pages = [];
  const ncLeaves = [];
  const ncStillOf = [NC_STILLS.spacex || NC_STILLS.grass];
  for (let i = 0; i < NPAGES; i++) {
    const pg = makePage(THREE);
    pg.yRight = Y_RIGHT + 0.002 + (NPAGES - 1 - i) * PAGE_GAP;
    pg.yLeft = HINGE_Y + 0.0014 + i * 0.0016;
    pg.thetaEnd = Math.PI + ALPHA - 0.014 - 0.0035 * i;
    const fc = makeCanvas(pw, ph), bc = makeCanvas(pw, ph);
    [fc, bc].forEach((c) => { const g = c.getContext('2d'); g.fillStyle = '#e6dcc3'; g.fillRect(0, 0, pw, ph); });
    const mf = new THREE.Mesh(pg.geoF, paperMat(tex(fc)));
    const mb = new THREE.Mesh(pg.geoB, paperMat(tex(bc)));
    const unit = pw / W, seed = 100 + i * 2;
    const still = ncStillOf[i];
    paintFullBleedStill(fc.getContext('2d'), still, pw, ph, unit, seed);
    mf.material.map.needsUpdate = true;
    const leaf = {
      canvas: fc,
      texture: mf.material.map,
      material: mf.material,
      width: pw,
      height: ph,
      edges: (ctx) => paperEdges(ctx, 0, 0, pw, ph, unit, seed, 'left')
    };
    ncLeaves.push(leaf);
    deferred.push(() => {
      paintGuidePage(bc.getContext('2d'), paper, { w: pw, h: ph, S: L.S, seed: 101 + i * 2, side: 'left', folio: 2 + i * 2, kind: specs[i * 2 + 1].kind, content, ...specs[i * 2 + 1] });
      mb.material.map.needsUpdate = true;
      try { renderer.initTexture(mb.material.map); renderer.initTexture(mf.material.map); } catch (e) {}   // t848: upload ahead, not mid-turn
    });
    [mf, mb].forEach((m) => { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; bookRoot.add(m); });
    bendPage(pg, 0);
    pages.push(pg);
  }

  /* warm light from inside the closed book: glowing hairlines between the pages on the visible edges,
     a soft halo, a light pool on the table and two faint beams; all additive, all gone once the cover is open */
  const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
  const glowParts = [];
  const seamTex = tex(paintSeamGlow(64, 256, 77));
  const seamMat = new THREE.MeshBasicMaterial({ map: seamTex, color: 0xffa83c, opacity: 0, side: THREE.DoubleSide, ...add });
  const seamTail = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.02, blockH + 0.012), seamMat);
  seamTail.position.set(W / 2 + 0.01, CT + blockH / 2 + 0.004, H / 2 + 0.0035);
  const seamFore = new THREE.Mesh(new THREE.PlaneGeometry(H - 0.02, blockH + 0.012), seamMat);
  seamFore.rotation.y = Math.PI / 2;
  seamFore.position.set(W + 0.0035, CT + blockH / 2 + 0.004, 0);
  bookRoot.add(seamTail, seamFore);
  const softTex = tex(paintSoftGlow(128));
  const haloMat = new THREE.SpriteMaterial({ map: softTex, color: 0xffb860, opacity: 0, ...add });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(W + 0.3, 0.16, -0.05);
  halo.scale.set(2.1, 2.1, 1);
  bookRoot.add(halo);
  const poolMat = new THREE.MeshBasicMaterial({ map: softTex, color: 0xb8742c, opacity: 0, ...add });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.2), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(W * 0.6, 0.0015, 0.1);
  scene.add(pool);
  const beamTex = tex(paintBeam(64, 256));
  const beams = [0, 1].map((k) => {
    const m = new THREE.SpriteMaterial({ map: beamTex, color: 0xffd08a, opacity: 0, ...add });
    const sp = new THREE.Sprite(m);
    sp.center.set(0.5, 0.04);
    sp.position.set(W + 0.04, 0.08, H * (0.18 - 0.42 * k));
    sp.scale.set(0.42 - 0.1 * k, 2.1 - 0.5 * k, 1);
    bookRoot.add(sp);
    return sp;
  });
  glowParts.push(seamMat, haloMat, poolMat, ...beams.map((b) => b.material));
  /* halo, beams and table pool are camera-facing / large planes that would slice through the opening pages and leave a
     hard lit/unlit line where they cross the paper. Draw them first, without depth, as part of the backdrop: the book
     (opaque) then paints over them, so they can only ever show around the book's silhouette. */
  [halo, pool, ...beams].forEach((o) => { o.renderOrder = -10; o.material.transparent = false; o.material.depthTest = false; });
  // no halo / glow around the book: these square additive sprites and planes could show as hard red-brown squares on some GPUs
  [halo, pool, ...beams].forEach((o) => { o.visible = false; });

  /* stardust: sparse gold and white motes swirling slowly around the book, twinkling; a few flare as they catch the
     light. Positions are computed on the GPU from per-mote orbit parameters (no per-frame CPU work). */
  const NSTAR = L.narrow ? 70 : 150;
  const sr = rng(4242);
  const aOrbit = new Float32Array(NSTAR * 4), aLook = new Float32Array(NSTAR * 4);
  for (let i = 0; i < NSTAR; i++) {
    const rad = 0.08 + Math.pow(sr(), 1.3) * 1.1;   // t837: dust stays close to the opening gutter
    aOrbit.set([rad, sr() * Math.PI * 2, 0.05 + Math.pow(sr(), 1.3) * 1.25, (0.05 + sr() * 0.09) * (sr() < 0.82 ? 1 : -1)], i * 4);
    const glintOne = sr() < 0.09 ? 1 : 0;
    aLook.set([sr() * Math.PI * 2, 0.6 + sr() * 1.6, (glintOne ? 2.3 : 1) * (0.55 + sr() * 0.8), sr() < 0.62 ? 1 : (glintOne ? 0.5 : 0)], i * 4);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NSTAR * 3), 3));
  starGeo.setAttribute('aOrbit', new THREE.BufferAttribute(aOrbit, 4));
  starGeo.setAttribute('aLook', new THREE.BufferAttribute(aLook, 4));
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uScale: { value: 1 }, uCenter: { value: new THREE.Vector3(0.05, 0.05, 0) } },
    vertexShader: `
      attribute vec4 aOrbit; attribute vec4 aLook;
      uniform float uTime, uScale; uniform vec3 uCenter;
      varying float vTw; varying float vGold; varying float vFlare;
      void main() {
        float r = aOrbit.x, ang = aOrbit.y + uTime * aOrbit.w / (0.5 + r);
        float y = aOrbit.z + 0.07 * sin(uTime * 0.23 + aLook.x) + 0.02 * sin(uTime * 0.61 + aLook.x * 2.3);
        vec3 p = uCenter + vec3(r * cos(ang), y, r * sin(ang) * 1.15);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float tw = 0.5 + 0.5 * sin(uTime * aLook.y + aLook.x);
        vTw = 0.18 + 0.82 * tw * tw * tw;
        vGold = aLook.w;
        vFlare = aLook.z > 1.6 ? smoothstep(0.55, 1.0, tw) : 0.0;
        gl_PointSize = min(64.0, aLook.z * uScale * (1.0 + 1.6 * vFlare) / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uOpacity;
      varying float vTw; varying float vGold; varying float vFlare;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float d2 = dot(q, q);
        if (d2 >= 1.0) discard;
        // soft round dust mote: radial falloff only, so the sprite can never read as a square
        float core = exp(-d2 * 9.0) * (1.0 - d2) * (1.0 - d2);
        vec3 col = mix(vec3(1.0, 0.86, 0.56), vec3(1.0, 0.74, 0.38), vGold);   // t837: gold only
        float a = clamp(core * vTw * uOpacity * (1.0 + 0.6 * vFlare), 0.0, 1.0);
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.visible = false;
  scene.add(stars);

  /* ---------- per-frame ---------- */
  const vignette = stage.querySelector('.intro-vignette');
  const lightLayer = stage.querySelector('.intro-light');
  const shaft = stage.querySelector('.intro-shaft');
  const hint = stage.querySelector('.intro-hint');
  // t837: warm golden bloom behind the book while it opens (CSS, cheap, no hard sprite edges)
  const openGlow = stage.querySelector('.intro-openglow');
  /* t962: keep the t840 first-load framing (the loading poster): almost straight
     above the book (80° desktop / 85° phone, no yaw), large and centered. The
     cover opens in place — no tilt to a 3/4 view, no dolly. */
  const EL0 = THREE.MathUtils.degToRad(80), AZ0 = THREE.MathUtils.degToRad(0);
  const EL1 = THREE.MathUtils.degToRad(81), AZ1 = THREE.MathUtils.degToRad(0);
  const EL0N = THREE.MathUtils.degToRad(85), EL1N = THREE.MathUtils.degToRad(86);
  const AZ0N = THREE.MathUtils.degToRad(0);
  const ctl = { target: 0, shown: 0, tx: 0, ty: 0, tiltX: 0, tiltY: 0, time: 0, hidden: false, coverEase: null, approach: 0 };
  if (TILT) { ctl.tx = ctl.tiltX = TILT[0]; ctl.ty = ctl.tiltY = TILT[1] || 0; }

  const NC_CLIP_OPTS = [
    { src720: '../assets/media/founders/spacex-main-n16-t813v2.mp4', src1080: '../assets/media/founders/spacex-main-n16-t813v2.mp4', armAt: 0.05, aspect: 9 / 16, once: true }
  ];
  const setupFullPageFilm = (leaf, opt) => {
    if (!leaf || !leaf.material) return { update() {}, stop() {}, arm() {} };
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    /* t837: match the clip to the page's size on screen. The page shows a 0.645-wide crop of the 16:9 frame at full
       height, so 720p gives ~720 px of page height and 1080p ~1080. Pick 1080p when the open page is taller than
       ~820 device px (big desktops / retina); otherwise 720p is already 1:1 and 1080p would only be minified. */
    const pagePx = (HC / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * L.distOpen)) * L.vh * dpr;
    const use1080 = !!opt.src1080 && !L.narrow && pagePx > 820;
    const film = makeNcVideoEl(new URL(use1080 ? opt.src1080 : opt.src720, import.meta.url).href);
    if (opt && opt.once) { film.loop = false; window.__oclmBookFilm = film; }
    const vt = new THREE.VideoTexture(film);
    vt.colorSpace = THREE.SRGBColorSpace;
    vt.magFilter = THREE.LinearFilter;
    // mipmaps + anisotropy stop the mowing stripes from aliasing into a gray crosshatch when the page is
    // minified or seen at an angle mid-turn (WebGL2 only; WebGL1 cannot mip a non-power-of-two video)
    vt.generateMipmaps = !!renderer.capabilities.isWebGL2;
    vt.minFilter = vt.generateMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    vt.anisotropy = aniso;
    if (PREVIEW || params.has('qa')) window.__oclmNcRes = (window.__oclmNcRes || []).concat([{ src: use1080 ? '1080' : '720', pagePx: Math.round(pagePx), mips: vt.generateMipmaps, aniso }]);
    const uFilmOn = addFullPageFilmShader(leaf.material, vt, opt && opt.aspect);
    // t848: the page shows the film only once a real decoded frame has been uploaded; while a page turns every clip is
    // paused, so the VideoTexture simply holds its last frame (no per-frame uploads, no swap to a different still)
    let hasFrame = false;
    const markFrame = () => { hasFrame = true; };
    if ('requestVideoFrameCallback' in film) film.requestVideoFrameCallback(markFrame);
    else film.addEventListener('timeupdate', () => { if (film.currentTime > 0) markFrame(); }, { once: false });
    let armed = false;
    const arm = () => {
      if (armed) return;
      armed = true;
      film.preload = 'auto';
      try { film.load(); } catch (e) {}
      /* t966: do not play() here. The SpaceX VSL must start unmuted inside the Press play click. */
    };
    const ready = () => film.readyState >= 2 && film.videoWidth > 0;
    const update = (t, visible, turning) => {
      /* t966: once the visitor has pressed play, never pause for cover-open or a turn —
         a later play() would lose the user-gesture and Chrome would block sound. */
      if (window.__oclmBookFilmUserPlay && opt && opt.once) {
        if (film.paused && !film.ended && !reduce) {
          try { film.play().catch(() => {}); } catch (e) {}
        }
        uFilmOn.value = hasFrame && ready() && vt.version > 0 ? 1 : 0;
        return;
      }
      const play = visible && !reduce && !turning && window.__oclmBookFilmUserPlay;
      if (play) {
        arm();
        if (film.paused) film.play().catch(() => {});
      } else if (!film.paused) {
        film.pause();
      }
      uFilmOn.value = hasFrame && ready() && vt.version > 0 ? 1 : 0;
    };
    const stop = () => {
      try { film.pause(); } catch (e) {}
      try { vt.dispose(); } catch (e) {}
      if (film.parentNode) film.parentNode.removeChild(film);
    };
    state.cleanup.push(stop);
    return { update, stop, arm };
  };
  const ncPage = {
    films: ncLeaves.map((leaf, i) => setupFullPageFilm(leaf, NC_CLIP_OPTS[i])),
    arm() { this.films[0] && this.films[0].arm(); },
    update(t, ce, turns, dive, turning) {
      const coverOpen = ce > 0.42;
      const diving = dive > 0.5;
      this.films.forEach((f, i) => {
        const turn = turns ? turns[i] : clamp((t - TL.pageStart - i * TL.pageStagger) / TL.pageDur);
        // t837: only the clip on the visible page plays (a leaf is visible once the one above it has lifted away)
        const above = i === 0 ? 1 : (turns ? turns[i - 1] : 1);
        const visible = coverOpen && !diving && turn < 0.78 && above > 0.22;
        // t848: the next page's clip buffers while this one shows, so it is ready the moment the turn lands
        if (visible && !turning && this.films[i + 1]) this.films[i + 1].arm();
        f.update(t, visible, turning);
      });
    }
  };
  ncPage.arm();

  let shadowKey = NaN;
  /* t848: style writes only when the value changes (no per-frame style churn on phones) */
  const setCss = (el, prop, v) => { if (!el) return; const k = '_c_' + prop; if (el[k] !== v) { el[k] = v; el.style[prop] = v; } };
  function frame(p) {
    const time = ctl.time;
    const turns = ctl.pageTurn || [0];
    const dive = ctl.dive != null ? ctl.dive : 0;
    // Virtual t: park at the open-on-grass pose until the leave tick, then run the dive range.
    const t = dive > 0 ? lerp(TL.diveStart, HANDOFF_T, clamp(dive)) : (p < OPEN_P ? tFromProgress(p) : OPEN_T);
    // board: coverEase (the 1.8s hinge) wins during the open/close animation so the visible swing
    // is exactly cubic-bezier(0.65, 0, 0.35, 1), with no second ease stacked on top.
    const ceRaw = ctl.coverEase != null ? ctl.coverEase : easeInOutCubic(clamp((t - TL.coverStart) / TL.coverDur));
    const ce = Math.max(0, ceRaw);
    ncPage.update(t, ce, turns, dive, !!(coverAnim || stepAnim || drag.on || settle));
    const ceCam = clamp(ce);                               // ignore the 1–2° settle for camera framing
    /* t875: hardcover uses the same continuous flutter as the leaves — mid-turn
       hold follows the finger, a little sine lift with velocity, no one-tick snap. */
    const coverFlutter = (ce > 0.03 && ce < 0.97)
      ? 0.055 * Math.sin(Math.PI * ce) * (0.45 + 0.55 * Math.min(1, Math.abs(ctl.bookV || 0) / 1.8))
      : 0;
    coverPivot.rotation.z = (Math.PI + ALPHA) * ce + coverFlutter * ((ctl.bookV || 0) >= 0 ? 1 : -0.55);
    spineMesh.scale.y = 1 - 0.21 * smooth(0.25, 0.75, ceCam);
    // pages: each leaf follows global progress with a stagger, so a flick riffles several at once
    pages.forEach((pg, i) => bendPage(pg, clamp(turns[i] || 0)));
    // t962: hold the t840 poster pose for the whole intro. Cover opens in place.
    const wv = clamp(dive);
    const free = 1;
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const tanH = tanV * (L.vw / L.vh);
    const dist = Math.max((HC / 2) / 0.80 / tanV, (WC / 2) / (L.narrow ? 0.76 : 0.80) / tanH);
    const tx = W / 2;
    const ty = 0.06;
    const tz = 0.0;
    const el0 = L.narrow ? EL0N : EL0;
    const az0 = L.narrow ? AZ0N : AZ0;
    const el = el0 - ctl.tiltY * 0.02 * (1 - wv);
    const az = az0 + ctl.tiltX * 0.025 * (1 - wv);
    camera.position.set(tx + dist * Math.sin(az) * Math.cos(el), ty + dist * Math.sin(el), tz + dist * Math.cos(az) * Math.cos(el));
    camera.rotation.set(-el, az, 0, 'YXZ');
    // t848: the shadow map only re-renders when a caster moved (cover, a leaf, the hovering book)
    const shKey = coverPivot.rotation.z * 1e3 + (turns[0] || 0) * 7 + bookRoot.position.y * 1e4 + dive * 17;
    if (shKey !== shadowKey) { shadowKey = shKey; renderer.shadowMap.needsUpdate = true; }
    if (fakeShadow) {
      const oc = clamp(ce);
      fakeShadow.scale.set(lerp(WC * 1.5, WC * 2 * 1.32, oc), 1, HC * 1.38);
      fakeShadow.position.x = lerp(WC / 2, 0, oc);
      fakeShadow.visible = wv < 0.98;
    }
    // lit -> exact paper
    const un = smooth(TL.unlitStart, TL.unlitEnd, t);
    hemi.intensity = K0.hemi * (1 - un); key.intensity = K0.key * (1 - un); rim.intensity = K0.rim * (1 - un); candle.intensity = K0.candle * (1 - un) * (1 - wv);
    paperMats.forEach((m) => { m.emissiveIntensity = un; });
    // Rest height matches t804 (the 0.05 lift) but without rocking or bobbing.
    // It eases onto the table as the cover opens, same as the old hover fade.
    bookRoot.position.y = 0.05 * (1 - smooth(0.08, 0.35, ceCam));
    bookRoot.rotation.x = 0;
    bookRoot.rotation.z = 0;
    // a soft light drifts over the closed cover and follows the visitor's tilt
    const fade = 1;
    const gs = time * 0.3 + ctl.tiltX * 0.9;
    glint.position.set(W / 2 + 0.85 * Math.sin(gs), 0.62 + 0.1 * Math.sin(time * 0.21), 0.25 * Math.cos(gs * 0.8) + 0.35 * ctl.tiltY);
    glint.intensity = 0.9 * (1 - smooth(0.0, 0.3, ce)) * (1 - un);   // cover only: gone before the pages are revealed
    // inner light: pulses softly while closed, swells as the cover lifts, gone once it is open
    const pulse = 0.8 + 0.2 * Math.sin(time * 1.25) + 0.05 * Math.sin(time * 3.1);
    const opening = Math.sin(Math.PI * clamp(ce / 0.7));
    const closedGlow = (1 - smooth(0.05, 0.45, ce)) * pulse * fade;
    seamMat.opacity = 1.0 * closedGlow;
    haloMat.opacity = (0.38 * closedGlow + 0.22 * opening) * free;
    poolMat.opacity = 0.42 * closedGlow + 0.2 * opening;
    beams.forEach((b, k) => {
      b.material.opacity = (0.11 + 0.04 * Math.sin(time * 0.7 + k * 2)) * closedGlow + 0.06 * opening;
      b.material.rotation = -0.5 + 0.3 * k + 0.05 * Math.sin(time * 0.17 + k);
    });
    // title-page shimmer: scroll-driven parallax. The band's place on the page is a pure function of (damped) scroll
    // progress: it crosses the whole page once, top-left to bottom-right, while the title page lies open, reverses when
    // scrolling back, stops when scrolling stops, and is gone before the page turns (long before the dive). Pointer /
    // device tilt only nudge it slightly; there is no time-based motion.
    const sweepS = clamp((t - SHIM_T0) / (SHIM_T1 - SHIM_T0));
    shim.a.value = 0 * smooth(0.35, 0.6, ce) * (1 - smooth(SHIM_T1 - 0.02, SHIM_T1 + 0.2, t)) * (OFF.has('shim') ? 0 : 1);
    shim.x.value = SHIM_X !== null ? SHIM_X : lerp(-0.15, 1.4, sweepS) + 0.08 * ctl.tiltX;
    shim.k.value = 0.5 + 0.12 * ctl.tiltY;
    // t890: never mix in the blank parchment plate — the aerial stays fully visible through handoff.
    prt.fx.value = -1;
    prt.fa.value = 0;
    prt.x.value = 9;
    prt.g.value = 0;
    // no stardust, light shafts, or open-glow
    starMat.uniforms.uOpacity.value = 0;
    stars.visible = false;
    if (openGlow) setCss(openGlow, 'opacity', '0');
    if (lightLayer) setCss(lightLayer, 'opacity', '0');
    if (shaft) setCss(shaft, 'opacity', '0');
    /* Fade the intro vignette as the cover opens, so the grass
       page stays as bright as the full-bleed hero while parked at OPEN_T. */
    const coverBright = 1 - smooth(0.12, 0.92, ce);
    if (vignette) setCss(vignette, 'opacity', String((coverBright * (1 - smooth(TL.vignetteStart, TL.vignetteEnd, t))).toFixed(2)));
    if (hint) {
      // Entrance is CSS (same 0.6–1.4s fade, independent of WebGL). Only take over to fade out on scroll.
      const out = (bookStep >= 1 || coverState !== 'closed') ? 0 : 1;
      if (out < 0.999) {
        hint.classList.add('is-leaving');
        hint.style.opacity = String(out * (DEBUG_P !== null ? 1 : 1));
      } else if (!hint.classList.contains('is-leaving')) {
        hint.style.opacity = '';
      }
    }
    if (OFF.size) {
      if (OFF.has('halo')) haloMat.opacity = 0;
      if (OFF.has('pool')) poolMat.opacity = 0;
      if (OFF.has('beams')) beams.forEach((b) => { b.material.opacity = 0; });
      if (OFF.has('glint')) glint.intensity = 0;
      if (OFF.has('stars')) starMat.uniforms.uOpacity.value = 0;
      if (OFF.has('shadow')) renderer.shadowMap.enabled = false;
      if (OFF.has('css')) [lightLayer, shaft, vignette].forEach((e) => e && (e.style.opacity = '0'));
    }
    renderer.render(scene, camera);
  }

  /* t873: continuous flutter. Wheel, trackpad and finger map directly onto a
     single book progress. A fast flick riffles several leaves at once (each
     turn is staggered, so pages overlap mid-curl, like thumbing a real book).
     A slow drag holds a leaf partway. There is no snap to one page per
     gesture — only a gentle inertia settle on release. The page stays locked
     until the book is done. */
  const progressFromScroll = () => L.scrub > 0 ? clamp(window.scrollY / L.scrub) : 0;
  const COVER_SPAN = 1;
  const PAGE_DUR = 1;
  const PAGE_STAGGER = 0.28;          // tight enough that a flick shows several leaves mid-curl
  const N_PAGES = 1;
  const DIVE_DUR = 0.95;
  const P_PAGES0 = COVER_SPAN;        // first leaf begins as the cover finishes opening
  const P_DIVE0 = P_PAGES0 + (N_PAGES - 1) * PAGE_STAGGER + PAGE_DUR * 0.72;
  const P_END = P_DIVE0 + DIVE_DUR;   // ~3.51
  const P_HANDOFF = P_END - 0.002;
  const WHEEL_PX = 300;               // trackpad px per page-unit (a fast flick riffles several)
  const NOTCH_UNITS = 0.42;           // a notched mouse wheel click moves a fraction of a leaf
  const FRICTION = 5.2;               // inertia decay (1/s)
  const VEL_CUT = 0.06;               // progress units/s: treat as still
  let coverState = 'closed';          // 'closed' | 'opening' | 'open' | 'closing' | 'held'
  let coverAnim = null;               // optional tap-to-open tween { from, to, start, dur, open }
  let bookStep = 0;                   // derived 0..BOOK_STEPS, for hint / skip compatibility
  let stepAnim = null;                // unused in t873 (kept so older frame() checks stay valid)
  let ignoreUntil = 0;
  let inputLock = false;
  let lastInputAt = 0;
  const GESTURE_QUIET_MS = 200;
  const MIN_LOCK_MS = 550;
  ctl.pageTurn = [0];
  ctl.dive = 0;
  ctl.bookP = 0;
  ctl.bookV = 0;
  const poseForStep = (s) => ({
    turns: [0],
    dive: s >= 2 ? 1 : 0
  });
  const applyPose = (pose) => {
    ctl.pageTurn = pose.turns.slice();
    ctl.dive = pose.dive;
  };
  const whooshAt = [0, 0, 0];
  const poseFromProgress = (p) => {
    const u = clamp(p, 0, P_END);
    const ce = clamp(u / COVER_SPAN);
    ctl.coverEase = ce;
    const pt = ctl.pageTurn;
    for (let i = 0; i < N_PAGES; i++) {
      const prev = pt[i] || 0;
      const next = clamp((u - P_PAGES0 - i * PAGE_STAGGER) / PAGE_DUR);
      if (prev < 0.35 && next >= 0.35 && u >= p - 0.0001) pageWhoosh(Math.max(420, STEP_MS * (1 - next)));
      pt[i] = next;
    }
    ctl.dive = clamp((u - P_DIVE0) / DIVE_DUR);
    ctl.shown = ctl.target = u / P_END;
    ctl.bookP = u;
    // derived step for hint / cover class / rewind compatibility
    if (u < 0.08) bookStep = 0;
    else if (u < P_PAGES0 + 0.04) bookStep = 1;
    else if (ctl.dive >= 0.96) bookStep = BOOK_STEPS;
    else bookStep = 1 + pt.filter((t) => t >= 0.5).length;
    const nextState = ce < 0.04 ? 'closed' : (ce < 0.96 ? (coverAnim ? (coverAnim.open ? 'opening' : 'closing') : 'held') : 'open');
    if (nextState !== coverState && !coverAnim) { coverState = nextState; setCoverClass(); }
    else if (!coverAnim && coverState !== nextState && (nextState === 'closed' || nextState === 'open')) {
      coverState = nextState; setCoverClass();
    }
  };
  applyPose(poseForStep(0));
  const setCoverClass = () => {
    if (coverState === 'closed') stage.classList.add('is-cover-closed');
    else stage.classList.remove('is-cover-closed');
  };
  setCoverClass();
  const ceAt = (now) => {
    if (ctl.coverEase != null && (coverState === 'held' || !coverAnim)) return ctl.coverEase;
    if (!coverAnim) return coverState === 'open' || coverState === 'held' ? 1 : 0;
    const t = clamp((now - coverAnim.start) / coverAnim.dur);
    const e = coverAnim.open ? coverOpenEase(t) : easeClose(t);
    return coverAnim.from + (coverAnim.to - coverAnim.from) * e;
  };
  const finishCover = (open) => {
    coverAnim = null;
    coverState = open ? 'open' : 'closed';
    ctl.coverEase = open ? 1 : 0;
    ctl.bookP = open ? COVER_SPAN : 0;
    ctl.bookV = 0;
    poseFromProgress(ctl.bookP);
    setCoverClass();
  };
  const beginCover = (toOpen) => {
    // kept as a convenience for a tap on the closed cover (a single hinge, not a page snap)
    if (REDUCE_MOTION) { finishCover(toOpen); kick(); return; }
    const now = performance.now();
    const cur = clamp(ctl.bookP / COVER_SPAN);
    const to = toOpen ? 1 : 0;
    if (Math.abs(cur - to) < 0.006) { finishCover(toOpen); kick(); return; }
    const dist = Math.abs(to - cur);
    const base = toOpen ? OPEN_MS : CLOSE_MS;
    const dur = Math.max(MIN_COVER_MS, base * Math.max(dist, 0.25));
    coverAnim = { from: cur, to, start: now, dur, open: toOpen };
    coverState = toOpen ? 'opening' : 'closing';
    setCoverClass();
    kick();
  };
  const startStepAnim = () => {};      // t873: no discrete steps
  const finishStep = () => {};
  /* t873 direct manipulation over the whole book, not one leaf at a time. */
  const drag = { on: false, src: '', x0: 0, y0: 0, axis: 0, travel: 0, dist: 1, p0: 0,
    vel: 0, lastT: 0, moved: false, onStage: false };
  let settle = null;                  // inertia: { p, v } is stored on ctl; settle is truthy while coasting
  let press = 0, pressTarget = 0, suppressClickUntil = 0;
  const PRESS_LIFT = 0.04;
  const DRAG_SLOP = 6;
  const WHEEL_IDLE_MS = 120;
  const stepBusy = () => !!(drag.on || settle || coverAnim);
  const stepBy = (dir) => {
    // small keyboard / tap impulse — not a snapped page
    if (DEBUG_P !== null || state.done || !dir) return false;
    if (ctl.hidden) {
      if (window.__oclmCeremony || window.__oclmCeremonyDone) return false;
      if (dir < 0 && window.scrollY <= 2) {
        window.__jobsHideIntro = false;
        window.__jobsHandoff = false;
        setHidden(false);
        ctl.bookP = P_END; ctl.bookV = 0; poseFromProgress(P_END);
      } else return false;
    }
    coverAnim = null;
    impulse(dir > 0 ? 0.7 : -0.7, dir > 0 ? 1.6 : -1.6);
    return true;
  };
  const armGestureLock = (now) => { lastInputAt = now || performance.now(); };
  const swallow = () => { lastInputAt = performance.now(); };
  const maybeUnlock = () => {};
  const gestureBlocked = () => false;
  const inBookGestures = (dir) => {
    if (DEBUG_P !== null || state.done) return false;
    if (window.__oclmIntroFreeScroll) return false; // t980: page scroll is never captured
    if (window.__oclmIntroAwaitPlay) return false;
    if (window.__oclmAutoIntro) return false;
    if (ctl.hidden) return !window.__oclmCeremony && !window.__oclmCeremonyDone && dir < 0 && window.scrollY <= 2;
    return ctl.bookP < P_HANDOFF || (dir < 0 && ctl.bookP > 0) || drag.on || settle;
  };
  let running = false, last = 0, timeHeld = DEBUG_P === null;
  const setHidden = (h) => {
    if (ctl.hidden === h) return;
    ctl.hidden = h;
    stage.style.visibility = h ? 'hidden' : '';
    stage.style.pointerEvents = h ? 'none' : '';
    if (h) stage.style.opacity = '0';
    else stage.style.opacity = '';
    root.classList.remove('intro-lock'); // t980: intro-lock must never trap scroll
    root.classList.toggle('intro-handed', !!h);
    if (h) root.classList.remove('jobs-pin-lock', 'pinks-pin-lock');
  };
  const handoff = (opts) => {
    if (ctl._handing) return;
    /* t981: never end the intro during the post-play hold (a swipe must not
       look like a book-turn or Skip). Timer, failsafe, or Skip may release first. */
    if (!(opts && opts.fromSkip) && (root.classList.contains('intro-hold') || (typeof window.__oclmVslHolding === 'function' && window.__oclmVslHolding()))) {
      return;
    }
    ctl._handing = true;
    try { if (typeof window.__oclmStopFilmWash === 'function') window.__oclmStopFilmWash(); } catch (e) {}
    if (typeof window.__oclmReleaseVslHold === 'function') { try { window.__oclmReleaseVslHold(opts && opts.fromSkip ? 'skip' : 'handoff'); } catch (e) {} }
    window.__oclmAutoIntro = false;
    window.__oclmIntroAwaitPlay = false;
    window.__oclmBookFilmUserPlay = false;
    root.classList.remove('intro-vsl', 'intro-await', 'intro-hold');
    try {
      const bf = window.__oclmBookFilm;
      if (bf) { bf.pause(); bf.muted = true; }
    } catch (e) {}
    bookStep = BOOK_STEPS;
    ctl.bookP = P_END; ctl.bookV = 0; settle = null; drag.on = false; coverAnim = null;
    poseFromProgress(P_END);
    ctl.shown = 1;
    inputLock = false;
    ignoreUntil = 0;
    lastInputAt = 0;
    frame(1);
    window.__jobsHandoff = true;
    window.__jobsHideIntro = true;
    if (typeof window.__jobsOnIntroHandoff === 'function') {
      try { window.__jobsOnIntroHandoff(); } catch (e) {}
    }
    setHidden(true);
    running = false;
    try {
      document.body.style.position=''; document.body.style.top=''; document.body.style.overflow='';
      document.documentElement.style.overflow='';
      root.classList.remove('intro-lock');
    } catch (e) {}
    if (typeof window.__oclmUnlockPage === 'function') {
      try { window.__oclmUnlockPage(); } catch (e) {}
    }
  };
  const elasticP = (p) => {
    if (p >= 0 && p <= P_END) return p;
    if (p < 0) {
      const r = -p / 0.55;
      return -0.18 * (r <= 0.82 ? r : 0.82 + 0.2 * (1 - Math.exp(-(r - 0.82) / 0.2)));
    }
    const r = (p - P_END) / 0.55;
    return P_END + 0.18 * (r <= 0.82 ? r : 0.82 + 0.2 * (1 - Math.exp(-(r - 0.82) / 0.2)));
  };
  const impulse = (dp, v) => {
    coverAnim = null;
    ctl.bookP = clamp(ctl.bookP + dp, 0, P_END);
    ctl.bookV = v;
    settle = { kind: 'inertia' };
    poseFromProgress(ctl.bookP);
    kick();
  };
  const loop = (now) => {
    if (state.done) { running = false; return; }
    if (root.classList.contains('intro-page-ready') || root.classList.contains('intro-await') || root.classList.contains('intro-vsl')) {
      running = false;
      try { if (state.raf) cancelAnimationFrame(state.raf); } catch (e) {}
      return;
    }
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (!timeHeld) ctl.time += dt;
    if (DEBUG_P === null) {
      const tk = 1 - Math.exp(-dt * 3);
      ctl.tiltX += (ctl.tx - ctl.tiltX) * tk; ctl.tiltY += (ctl.ty - ctl.tiltY) * tk;
      /* t980: never force scrollY back to 0 — the book is a scrollable section. */
      if (coverAnim) {
        const ce = ceAt(now);
        ctl.bookP = ce * COVER_SPAN;
        ctl.bookV = 0;
        poseFromProgress(ctl.bookP);
        if (coverAnim && (now - coverAnim.start) >= coverAnim.dur) finishCover(coverAnim.open);
        setHidden(false);
      } else if (drag.on || settle) {
        dragFrame(now, dt);
        if (!ctl.hidden) setHidden(false);
      } else {
        poseFromProgress(ctl.bookP);
        if (ctl.bookP >= P_HANDOFF && !ctl.hidden) { handoff(); return; }
        if (!ctl.hidden) setHidden(false);
      }
    } else {
      poseFromProgress(clamp(DEBUG_P) * P_END);
    }
    if (ctl.hidden && !settle && !drag.on) { running = false; return; }
    try { frame(DEBUG_P !== null ? DEBUG_P : ctl.shown); } catch (e) { abandon('render failed', e); return; }
    state.raf = requestAnimationFrame(loop);
  };
  const kick = () => {
    if (running || state.done) return;
    /* t983: CSS poster / full-bleed film is showing — do not keep rendering the book. */
    if (root.classList.contains('intro-page-ready') || root.classList.contains('intro-await') || root.classList.contains('intro-vsl')) return;
    running = true;
    last = performance.now();
    state.raf = requestAnimationFrame(loop);
  };
  const onScroll = () => {
    /* t983: never kick the WebGL loop from scroll -- that stuttered the page.
       t980 already gave the page free scroll; the book is not gesture-driven. */
    return;
  };
  const onPointer = (e) => {
    if (e.pointerType === 'touch') return;
    ctl.tx = clamp((e.clientX / L.vw) * 2 - 1, -1, 1);
    ctl.ty = clamp((e.clientY / L.vh) * 2 - 1, -1, 1);
  };
  let beta0 = null;
  const onTilt = (e) => {
    if (e.gamma == null || e.beta == null) return;
    if (beta0 === null) beta0 = e.beta;
    ctl.tx = clamp(e.gamma / 25, -1, 1);
    ctl.ty = clamp((e.beta - beta0) / 25, -1, 1);
  };
  const isSkipTarget = (el) => !!(el && el.closest && el.closest('a.intro-watch, .intro-watch, .intro-skip, .intro-play, a, button, input, textarea, select, [contenteditable]'));
  const canDrag = () => DEBUG_P === null && !state.done && !ctl.hidden && ctl.bookP < P_END && !window.__oclmIntroFreeScroll && !window.__oclmIntroAwaitPlay && !window.__oclmAutoIntro;
  const dragBegin = (src, x, y, onStage) => {
    coverAnim = null;
    drag.on = true; drag.src = src; drag.x0 = x; drag.y0 = y; drag.axis = 0; drag.travel = 0;
    drag.p0 = ctl.bookP; drag.vel = 0;
    drag.lastT = performance.now(); drag.moved = false; drag.onStage = onStage;
    drag.dist = WHEEL_PX;
    settle = null;
    pressTarget = src === 'touch' ? 1 : 0;
    kick();
  };
  const dragTravel = (travel, now) => {
    drag.travel = travel;
    const raw = drag.p0 + travel / drag.dist;
    const p = elasticP(raw);
    const dts = (now - drag.lastT) / 1000;
    if (dts > 0.001) {
      const inst = (p - ctl.bookP) / dts;
      drag.vel = drag.vel * 0.55 + inst * 0.45;
    }
    ctl.bookP = p;
    ctl.bookV = drag.vel;
    drag.lastT = now;
    poseFromProgress(clamp(p, 0, P_END));
    // allow a little rubber-visual by still posing clamped, but keep ctl.bookP rubbered until release
  };
  const startSettle = () => {};
  const finishSettle = () => {
    settle = null;
    ctl.bookV = 0;
    if (ctl.bookP < 0) { ctl.bookP = 0; poseFromProgress(0); }
    if (ctl.bookP >= P_HANDOFF) handoff();
    else poseFromProgress(clamp(ctl.bookP, 0, P_END));
  };
  const dragRelease = (tap) => {
    if (!drag.on) return;
    const now = performance.now();
    if (now - drag.lastT > 120) drag.vel *= Math.max(0, 1 - (now - drag.lastT - 120) / 140);
    if (tap) {
      drag.on = false; pressTarget = 0;
      if (drag.onStage && ctl.bookP < 0.2) { impulse(0.55, 1.5); return; }
      impulse(0.45, 1.3);
      suppressClickUntil = now + 600;
      return;
    }
    drag.on = false; pressTarget = 0;
    let v = drag.vel;
    let p = ctl.bookP;
    // if the finger pulled past the end with forward speed, finish the book
    if (p >= P_END - 0.08 && v > 0.15) { ctl.bookP = P_END; poseFromProgress(P_END); handoff(); return; }
    if (p > P_END) { p = P_END; v = Math.min(v, 0); }
    if (p < 0) { p = 0; v = Math.max(v, 0); }
    ctl.bookP = p;
    ctl.bookV = v;
    settle = Math.abs(v) > VEL_CUT ? { kind: 'inertia' } : null;
    poseFromProgress(ctl.bookP);
    if (!settle && ctl.bookP >= P_HANDOFF) handoff();
    else kick();
  };
  const dragFrame = (now, dt) => {
    press += (pressTarget - press) * (1 - Math.exp(-dt * 22));
    if (drag.on) {
      if (drag.src === 'wheel' && now - drag.lastT > Math.max(WHEEL_IDLE_MS, dt * 2600)) { dragRelease(false); }
      else {
        // a not-yet-moved touch gets a tiny cover/page lift so the book feels alive under the finger
        if (!drag.moved && press > 0.02 && ctl.bookP < P_END) {
          poseFromProgress(clamp(drag.p0 + press * PRESS_LIFT * 0.25, 0, P_END));
        }
        return;
      }
    }
    if (settle) {
      // exponential inertia, then a soft stop wherever it lands (no page snap)
      ctl.bookV *= Math.exp(-FRICTION * dt);
      ctl.bookP += ctl.bookV * dt;
      if (ctl.bookP < 0) { ctl.bookP = 0; ctl.bookV = 0; }
      if (ctl.bookP > P_END) { ctl.bookP = P_END; ctl.bookV = 0; }
      poseFromProgress(ctl.bookP);
      if (ctl.bookP >= P_HANDOFF && ctl.bookV >= -0.01) { finishSettle(); return; }
      if (Math.abs(ctl.bookV) < VEL_CUT) finishSettle();
    }
  };
  const onWheel = (e) => {
    const dir = e.deltaY > 0 ? 1 : (e.deltaY < 0 ? -1 : 0);
    if (window.__oclmIntroFreeScroll) return;
    if (!inBookGestures(dir) && !(drag.on && drag.src === 'wheel')) return;
    e.preventDefault();
    if (ctl.hidden && dir < 0) {
      window.__jobsHideIntro = false;
      window.__jobsHandoff = false;
      setHidden(false);
      ctl.bookP = P_END; ctl.bookV = 0;
    }
    coverAnim = null;
    const ady = Math.abs(e.deltaY);
    const wd = Math.abs(e.wheelDeltaY || 0);
    const notch = e.deltaMode !== 0 || (ady >= 100 && (ady % 100 === 0 || ady % 120 === 0 || (wd >= 120 && wd % 120 === 0)));
    const now = performance.now();
    if (REDUCE_MOTION) {
      ctl.bookP = clamp(ctl.bookP + (notch ? dir * NOTCH_UNITS : e.deltaY / WHEEL_PX), 0, P_END);
      ctl.bookV = 0; settle = null;
      poseFromProgress(ctl.bookP);
      if (ctl.bookP >= P_HANDOFF) handoff();
      else kick();
      return;
    }
    if (!(drag.on && drag.src === 'wheel')) {
      dragBegin('wheel', 0, 0, true);
      drag.dist = WHEEL_PX;
      drag.lastT = now;
    }
    const add = notch ? dir * NOTCH_UNITS * drag.dist : e.deltaY;
    dragTravel(drag.travel + add, now);
    drag.moved = true;
  };
  let touchY0 = null, touchX0 = 0, touchUsed = false, queuedDir = 0;
  const onTouchStart = (e) => {
    if (DEBUG_P !== null || state.done || !e.touches || !e.touches[0]) return;
    if (isSkipTarget(e.target)) { touchY0 = null; return; }
    const t0 = e.touches[0];
    if (e.touches.length > 1) { if (drag.on && drag.src === 'touch') dragRelease(false); touchY0 = null; return; }
    touchY0 = t0.clientY; touchX0 = t0.clientX;
    touchUsed = false;
    /* t875: after handoff, do NOT capture the first touch at y≈0 — that was
       re-locking the page and eating the swipe down the grass. Only start a
       book drag while the book is up. Rewind waits for a clear downward swipe. */
    if (canDrag()) {
      dragBegin('touch', t0.clientX, t0.clientY, !!(stage.contains && stage.contains(e.target)));
      ctl.tx = clamp((t0.clientX / L.vw) * 2 - 1, -1, 1) * 0.6;
      ctl.ty = clamp((t0.clientY / L.vh) * 2 - 1, -1, 1) * 0.6;
    }
  };
  const touchStep = (dir) => { stepBy(dir); };
  const onTouchMove = (e) => {
    if (DEBUG_P !== null || state.done || touchY0 == null || !e.touches || !e.touches[0]) return;
    const t0 = e.touches[0];
    /* t875: at the top of the site, only a downward swipe (finger moves down,
       wanting to go back) rewinds the book. An upward swipe scrolls the page. */
    if (ctl.hidden || window.__oclmIntroFreeScroll) {
      /* t980: do not rewind the book from a swipe at the top — that recaptured scroll. */
      return;
    }
    /* t980: only preventDefault while actually dragging the book. A vertical
       swipe on the intro must scroll the page. */
    if (drag.on && drag.src === 'touch') {
      if (e.cancelable) e.preventDefault();
      const dy = drag.y0 - t0.clientY, dx = drag.x0 - t0.clientX;
      if (!drag.axis) {
        const ax = Math.abs(dx), ay = Math.abs(dy);
        if (ax < DRAG_SLOP && ay < DRAG_SLOP) return;
        drag.axis = ay >= ax ? 1 : 2;
        drag.dist = drag.axis === 1 ? Math.min(Math.max(L.vh * 0.32, 200), 340) : Math.min(Math.max(L.vw * 0.42, 180), 380);
        drag.moved = true;
      }
      dragTravel(drag.axis === 1 ? dy : dx, performance.now());
      ctl.tx = clamp((t0.clientX / L.vw) * 2 - 1, -1, 1) * 0.6;
      return;
    }
  };
  const onTouchEnd = (e) => {
    if (drag.on && drag.src === 'touch' && !(e && e.touches && e.touches.length)) {
      dragRelease(!drag.moved && drag.onStage && e && e.type === 'touchend');
      ctl.tx = 0; ctl.ty = 0;
    }
    touchY0 = null; touchUsed = false;
  };
  const onMouseDown = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || isSkipTarget(e.target) || !canDrag()) return;
    dragBegin('mouse', e.clientX, e.clientY, true);
  };
  const onMouseMove = (e) => {
    if (!drag.on || drag.src !== 'mouse') return;
    const dy = drag.y0 - e.clientY, dx = drag.x0 - e.clientX;
    if (!drag.axis) {
      const ax = Math.abs(dx), ay = Math.abs(dy);
      if (ax < DRAG_SLOP && ay < DRAG_SLOP) return;
      drag.axis = ay >= ax ? 1 : 2;
      drag.dist = drag.axis === 1 ? Math.min(Math.max(L.vh * 0.32, 200), 360) : Math.min(Math.max(L.vw * 0.32, 200), 420);
      drag.moved = true;
    }
    dragTravel(drag.axis === 1 ? dy : dx, performance.now());
  };
  const onMouseUp = (e) => {
    if (!drag.on || drag.src !== 'mouse') return;
    if (!drag.moved) { drag.on = false; pressTarget = 0; kick(); return; } // plain click: onStageClick
    suppressClickUntil = performance.now() + 400;
    dragRelease(false);
  };
  let lastPtr = 'mouse';
  const onPtrDown = (e) => { lastPtr = e.pointerType || 'mouse'; };
  stage.addEventListener('pointerdown', onPtrDown, { passive: true });
  const onStageClick = (e) => {
    if (DEBUG_P !== null || state.done) return;
    if (window.__oclmIntroFreeScroll) return;
    if (performance.now() < suppressClickUntil) { e.preventDefault(); return; }
    if (isSkipTarget(e.target)) return;
    if (ctl.bookP < 0.12 || coverState === 'closed' || coverState === 'closing') { e.preventDefault(); impulse(0.55, 1.5); }
    else if (lastPtr !== 'mouse') { e.preventDefault(); impulse(0.45, 1.3); }
  };
  const onKey = (e) => {
    if (DEBUG_P !== null || state.done || e.metaKey || e.ctrlKey || e.altKey) return;
    if (isSkipTarget(e.target)) return;
    if (e.repeat) { if (inBookGestures(1) || inBookGestures(-1)) e.preventDefault(); return; }
    const down = e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ' || e.key === 'Spacebar';
    const up = e.key === 'ArrowUp' || e.key === 'PageUp';
    const dir = down ? 1 : (up ? -1 : 0);
    if (!dir || !inBookGestures(dir)) return;
    e.preventDefault();
    stepBy(dir);
  };
  try { window.__oclmBook = { end: P_END, unit: () => ctl.bookP, turns: () => ctl.pageTurn.slice(), dive: () => ctl.dive, pose: poseFromProgress, kick }; } catch (_) {}
  if (DEBUG_P === null) {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('deviceorientation', onTilt, { passive: true });
    /* t983: do not install non-passive window wheel/touchmove listeners.
       t980 __oclmIntroFreeScroll is always on, so these never preventDefault,
       but a non-passive capture listener still forces main-thread work on every scroll. */
    stage.addEventListener('pointerdown', onMouseDown, { passive: true });
    window.addEventListener('pointermove', onMouseMove, { passive: true });
    window.addEventListener('pointerup', onMouseUp, { passive: true });
    window.addEventListener('keydown', onKey, { capture: true });
    stage.addEventListener('click', onStageClick);
    state.cleanup.push(() => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('deviceorientation', onTilt);
      window.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('touchstart', onTouchStart, { capture: true });
      window.removeEventListener('touchmove', onTouchMove, { capture: true });
      window.removeEventListener('touchend', onTouchEnd, { capture: true });
      window.removeEventListener('touchcancel', onTouchEnd, { capture: true });
      stage.removeEventListener('pointerdown', onMouseDown);
      window.removeEventListener('pointermove', onMouseMove);
      window.removeEventListener('pointerup', onMouseUp);
      window.removeEventListener('keydown', onKey, { capture: true });
      stage.removeEventListener('click', onStageClick);
    });
  }

  /* resize: re-fit the spacer and the final framing, keep the visitor's place */
  let lastW = L.vw, lastH = L.vh, resizeTimer = 0;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.done) return;
      const hs = Math.round(stage.getBoundingClientRect().height);
      if (Math.abs(stage.clientWidth - lastW) < 2 && Math.abs(hs - lastH) < 120) return; // mobile URL bar: ignore
      const oldScrub = L.scrub, y = window.scrollY;
      try { computeLayout(); } catch (e) { abandon('resize handling failed', e); return; }
      lastW = L.vw; lastH = L.vh;
      /* t986: do not remap scroll against the leftover book-scrub distance
         while the page is freely scrollable (pre-play or after hold). */
      if (!window.__oclmIntroFreeScroll && oldScrub > 0) {
        if (y < oldScrub) window.scrollTo(0, (y / oldScrub) * L.scrub);
        else window.scrollTo(0, y + (L.scrub - oldScrub));
      }
      paintRightAndLanding().then(() => { if (!ctl.hidden) { setHidden(false); } kick(); }).catch((e) => abandon('resize handling failed', e));
    }, 150);
  };
  window.addEventListener('resize', onResize);
  state.cleanup.push(() => { window.removeEventListener('resize', onResize); clearTimeout(resizeTimer); });

  if (DEBUG_P !== null) {
    ctl.target = ctl.shown = DEBUG_P;
  } else {
    ctl.target = ctl.shown = 0;
  }
  frame(ctl.shown);
  state.built = true;
  window.__oclmIntroReady = true;
  canvas.style.opacity = '1';
  // t1038: only hide the static poster after two painted frames. Adding
  // gl-ready too early (transparent clear + a blank canvas) left Android
  // Chrome on a bare brown stage with no book.
  const revealGl = () => {
    if (state.done || state.staticCover) return;
    try {
      const glctx = renderer.getContext();
      if (glctx && glctx.isContextLost && glctx.isContextLost()) {
        armStaticCover('WebGL context was lost before the first frame');
        return;
      }
    } catch (e) {}
    stage.classList.add('gl-ready', 'intro-cover-live');
  };
  requestAnimationFrame(() => requestAnimationFrame(revealGl));
  if (timeHeld) {
    const release = () => { timeHeld = false; kick(); };
    state.cleanup.push((() => { const id = setTimeout(release, 300); return () => clearTimeout(id); })());
  }
  window.__oclmIntroMetrics = () => ({
    coverState,
    shown: +ctl.shown.toFixed(4),
    target: +ctl.target.toFixed(4),
    t: +tFromProgress(DEBUG_P !== null ? DEBUG_P : ctl.shown).toFixed(4),
    ce: +(ctl.coverEase != null ? ctl.coverEase : easeInOutCubic(clamp((tFromProgress(DEBUG_P !== null ? DEBUG_P : ctl.shown) - TL.coverStart) / TL.coverDur))).toFixed(4),
    time: +ctl.time.toFixed(3),
    timeHeld,
    openMs: OPEN_MS,
    closeMs: CLOSE_MS,
    scrub: L.scrub,
    scrollY: window.scrollY,
    openT: OPEN_T,
    openP: OPEN_P,
    afterScreens: AFTER_SCREENS,
    vh: L.vh || window.innerHeight,
    animOpen: coverAnim ? coverAnim.open : null,
    animDur: coverAnim ? coverAnim.dur : (stepAnim ? stepAnim.dur : 0),
    filmMode: 'videotexture-720-fullpage',
    bookStep,
    bookSteps: BOOK_STEPS,
    stepAnimating: !!(coverAnim || stepAnim),
    inputLock,
    ignoreMs: Math.max(0, Math.round(ignoreUntil - performance.now())),
    pageTurn: (ctl.pageTurn || []).map((v) => +v.toFixed(3)),
    dive: +((ctl.dive || 0).toFixed(3)),
    dragging: drag.on, dragP: +((drag.p || 0).toFixed(3)), dragTo: drag.to, settling: !!settle, press: +press.toFixed(3)
  });
  window.__oclmIntroHold = () => {
    if (coverState === 'opening' || coverState === 'closing') {
      if (coverAnim) { ctl.coverEase = ceAt(performance.now()); coverAnim = null; }
      coverState = 'held';
    }
  };
  window.__oclmIntroHoldTime = (on) => { timeHeld = !!on; if (on) ctl.time = 0; };
  window.__oclmIntroSeekOpen = (u) => {
    u = clamp(u);
    coverAnim = null;
    coverState = u <= 0 ? 'closed' : (u >= 1 ? 'open' : 'held');
    ctl.coverEase = u <= 0 || u >= 1 ? null : u;
    ctl.shown = ctl.target = u * OPEN_P;
    if (u >= 1) ctl.shown = ctl.target = OPEN_P;
    setCoverClass();
    kick();
  };
  window.__oclmIntroBeginCover = (toOpen) => beginCover(!!toOpen);
  window.__oclmIntroStepBy = (dir) => stepBy(dir > 0 ? 1 : -1);
  window.__oclmIntroGoStep = (n) => {
    n = Math.max(0, Math.min(BOOK_STEPS, n | 0));
    if (n === bookStep && !stepBusy()) return;
    ignoreUntil = 0;
    inputLock = false;
    lastInputAt = 0;
    if (n <= 1 && bookStep <= 1) { beginCover(n >= 1); return; }
    if (bookStep === 0 && n > 1) {
      finishCover(true);
      startStepAnim(1, n);
      return;
    }
    if (n === 0) { applyPose(poseForStep(1)); beginCover(false); return; }
    startStepAnim(bookStep, n);
  };
  kick();
  // after the first frame: inner pages (title page first), then the landing page once the edge strips are in
  const yieldTask = () => new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  for (const job of deferred) {
    if (state.done) return;
    job();
    await yieldTask();
  }
  L.edges = await edgesP;
  if (state.done) return;
  computeLayout();
  await paintRightAndLanding();
  if (state.done) return;
  if (DEBUG_P !== null) overlay.dataset.frozen = String(DEBUG_P);
  kick();
  const skipBtn = stage.querySelector('.intro-skip');
  const stopBookFilm = () => {
    const bf = window.__oclmBookFilm;
    if (!bf) return;
    try { bf.pause(); } catch (e) {}
    try { bf.muted = true; bf.volume = 0; } catch (e) {}
  };
  /* t981: body-position-fixed scroll lock for the VSL hold. Never used before
     Press play. Always released by the hold timer, a failsafe, or Skip. */
  let holdTimer = 0, holdFail = 0, holdPulse = 0, holdY = 0, holding = false;
  const clearHoldTimers = () => { clearTimeout(holdTimer); clearTimeout(holdFail); clearInterval(holdPulse); holdTimer = holdFail = holdPulse = 0; };
  const dropHoldBlockers = () => {
    if (!window.__oclmHoldBlockers || !window.__oclmHoldBlockerFns) return;
    const fns = window.__oclmHoldBlockerFns;
    try { window.removeEventListener('touchmove', fns.block, { capture: true }); } catch (e) {}
    try { document.removeEventListener('touchmove', fns.block, { capture: true }); } catch (e) {}
    try { window.removeEventListener('touchstart', fns.block, { capture: true }); } catch (e) {}
    try { (fns.overlayEls || []).forEach((el) => el.removeEventListener('touchmove', fns.block)); } catch (e) {}
    try { window.removeEventListener('wheel', fns.block, { capture: true }); } catch (e) {}
    try { window.removeEventListener('pointermove', fns.block, { capture: true }); } catch (e) {}
    try { window.removeEventListener('scroll', fns.clamp, { capture: true }); } catch (e) {}
    window.__oclmHoldBlockers = false;
    window.__oclmHoldBlockerFns = null;
  };
  /* t1044: also drop the book-open swallow listeners so Skip / film-end
     cannot leave a capture preventDefault trap on wheel or touchmove. */
  const scrollTraps = { fns: [], reset: null, dead: false };
  const dropScrollTraps = () => {
    scrollTraps.dead = true;
    try { if (typeof scrollTraps.reset === 'function') scrollTraps.reset(); } catch (e) {}
    try { if (typeof scrollTraps.dropGate === 'function') scrollTraps.dropGate(); } catch (e) {}
    dropHoldBlockers();
    (scrollTraps.fns || []).forEach((t) => {
      try { t.target.removeEventListener(t.type, t.fn, t.opts); } catch (e) {}
    });
    scrollTraps.fns = [];
    try { window.__oclmIntroPinned = false; } catch (e) {}
  };
  const releaseVslHold = (reason) => {
    clearHoldTimers();
    const was = holding || root.classList.contains('intro-hold');
    if (was) {
      try { window.__oclmHoldRelease = { reason: String(reason || 'unknown'), t: Date.now() }; } catch (e) {}
    }
    holding = false;
    try { window.__oclmIntroPinned = false; } catch (e) {}
    dropScrollTraps();
    root.classList.remove('intro-hold', 'intro-pin');
    const b = document.body;
    b.style.position = '';
    b.style.top = '';
    b.style.left = '';
    b.style.right = '';
    b.style.width = '';
    b.style.height = '';
    b.style.overflow = '';
    b.style.touchAction = '';
    b.style.overscrollBehavior = '';
    root.style.overflow = '';
    root.style.touchAction = '';
    root.style.overscrollBehavior = '';
    if (was) {
      try { window.scrollTo(0, holdY || 0); } catch (e) {}
      /* t1045: Keep Skip hidden while video is playing; unlocking scroll is enough. */
    }
  };
  const showFullBleedFilm = () => {
    const bf = window.__oclmBookFilm;
    const bleed = stage.querySelector('.intro-film-bleed');
    if (bleed) { bleed.removeAttribute('hidden'); bleed.setAttribute('aria-hidden', 'false'); }
    if (!bf) return;
    /* Keep the same media element in place so the user-gesture play() is not lost. */
    bf.classList.add('intro-film-el');
    bf.style.cssText = '';
    bf.setAttribute('playsinline', '');
    bf.setAttribute('webkit-playsinline', '');
    bf.playsInline = true;
    startFilmWash();
  };
  /* t1049: low-res canvas wash (120x213 @ ~20fps) drawn from the playing
     film so desktop letterbox sides stay ambient, never solid black, and
     never run a second decoder. */
  let washRaf = 0, washOn = false;
  /* t1077: film wash is desktop-only again (see css/intro.css t1077). */
  const washDesktop = () => !!(window.matchMedia && matchMedia('(min-width: 768px) and (min-aspect-ratio: 4/3)').matches);
  const washCanvas = stage && stage.querySelector('.intro-film-wash, .intro-wash-canvas');
  const stopFilmWash = () => {
    washOn = false;
    if (washRaf) { try { cancelAnimationFrame(washRaf); } catch (e) {} washRaf = 0; }
  };
  const drawWashFrame = (ctx, src, cw, ch) => {
    const sw = src.videoWidth || src.naturalWidth || 0;
    const sh = src.videoHeight || src.naturalHeight || 0;
    if (!sw || !sh) return;
    const scale = Math.max(cw / sw, ch / sh);
    const dw = sw * scale, dh = sh * scale;
    ctx.drawImage(src, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
  };
  const startFilmWash = () => {
    stopFilmWash();
    if (!washDesktop() || !washCanvas) return;
    let ctx = null;
    try { ctx = washCanvas.getContext('2d', { alpha: false }); } catch (e) { return; }
    if (!ctx) return;
    washCanvas.width = 120;
    washCanvas.height = 213;
    const poster = stage && stage.querySelector('.intro-await-poster, .intro-await-wash');
    if (poster && poster.naturalWidth) {
      try { drawWashFrame(ctx, poster, washCanvas.width, washCanvas.height); } catch (e) {}
    }
    washOn = true;
    let last = 0;
    const tick = (t) => {
      if (!washOn) return;
      const active = (root.classList.contains('intro-vsl') || root.classList.contains('intro-hold')) && !document.hidden;
      if (!active) { washRaf = 0; return; }
      washRaf = requestAnimationFrame(tick);
      if (t - last < 50) return;
      last = t;
      const bf = window.__oclmBookFilm;
      if (bf && bf.readyState >= 2) {
        try { drawWashFrame(ctx, bf, washCanvas.width, washCanvas.height); } catch (e) {}
      }
    };
    washRaf = requestAnimationFrame(tick);
  };
  window.__oclmStopFilmWash = stopFilmWash;
  window.__oclmStartFilmWash = startFilmWash;
  const onWashVis = () => { if (!document.hidden && washOn && !washRaf) startFilmWash(); };
  document.addEventListener('visibilitychange', onWashVis);
  state.cleanup.push(stopFilmWash);
  state.cleanup.push(() => document.removeEventListener('visibilitychange', onWashVis));
  const applyIntroPinStyles = () => {
    /* Always pin at scroll 0 so release cannot jump, and so a mid-open
       swipe cannot leave the lawn sitting under the overlay. */
    try { window.scrollTo(0, 0); } catch (e) {}
    holdY = 0;
    const b = document.body;
    b.style.position = 'fixed';
    b.style.top = '0px';
    b.style.left = '0';
    b.style.right = '0';
    b.style.width = '100%';
    b.style.overflow = 'hidden';
    b.style.touchAction = 'none';
    b.style.overscrollBehavior = 'none';
    root.style.overflow = 'hidden';
    root.style.touchAction = 'none';
    root.style.overscrollBehavior = 'none';
    root.classList.add('intro-pin');
    window.__oclmIntroPinned = true;
  };
  const isIntroPinned = () => !!(
    holding ||
    window.__oclmIntroPinned ||
    root.classList.contains('intro-pin') ||
    root.classList.contains('intro-hold') ||
    /* t1052: hardcover + pre-play stay pinned at scrollY=0 until Skip or the
       8s post-play hold finishes. Wheel only toggles cover <-> await. */
    (root.classList.contains('intro-on')
      && !root.classList.contains('intro-handed')
      && !root.classList.contains('book-seen')
      && !root.classList.contains('intro-vsl')
      && !(ctl && ctl.hidden)
      && !state.done)
  );
  const pinAllowedTarget = (e) => !!(e && e.target && e.target.closest &&
    e.target.closest('.intro-play, .intro-skip'));
  const introAlreadyReleased = () => !!(
    (ctl && ctl.hidden) ||
    state.done ||
    root.classList.contains('intro-handed') ||
    window.__jobsHandoff ||
    window.__jobsHideIntro
  );
  /* t1144: back to the golden (closed) cover — stop the film, close the book,
     un-collapse the intro, and show Press play / Skip again. */
  const backToCover = () => {
    releaseVslHold('back-to-cover');
    try { stopBookFilm(); } catch (e) {}
    try { var bf = window.__oclmBookFilm; if (bf) { bf.pause(); bf.muted = true; } } catch (e) {}
    root.classList.remove('intro-vsl', 'intro-hold', 'intro-pin', 'intro-await', 'intro-page-ready');
    try { finishCover(false); } catch (e) {}
    try { setHidden(false); } catch (e) {}
    ctl._handing = false;
    state.done = false;
    root.classList.remove('intro-handed', 'book-seen');
    var playBtn = stage.querySelector('.intro-play');
    if (playBtn) playBtn.removeAttribute('hidden');
    var skipBtn2 = stage.querySelector('.intro-skip');
    if (skipBtn2) skipBtn2.removeAttribute('hidden');
    try { kick(); } catch (e) {}
    try { window.scrollTo(0, 0); } catch (e) {}
  };
  const startIntroPin = () => {
    /* t1073: intro.js owns scroll from here — drop the first-paint lock. */
    root.classList.remove('intro-early-lock');
    /* t1044: after Skip or film-end, never re-pin the page. The book-open
       gate used to catch the next wheel/touch at the top and lock scroll again. */
    if (introAlreadyReleased()) return;
    applyIntroPinStyles();
    if (window.__oclmHoldBlockers) return;
    let lastTouchY = null;
    const block = (e) => {
      if (!isIntroPinned()) return;
      if (pinAllowedTarget(e)) return;
      /* t1144: a real scroll gesture escapes the SpaceX video instead of trapping
         the visitor for the 8s hold. Scroll UP goes back to the golden (closed)
         cover; scroll DOWN unlocks (film) or leaves the intro (cover). */
      if (e.type === 'wheel' && e.deltaY) {
        if (e.deltaY < 0) backToCover();
        else if (root.classList.contains('intro-vsl') || root.classList.contains('intro-hold')) releaseVslHold('scroll');
        else if (typeof skipToSite === 'function') skipToSite();
        return;
      }
      if (e.type === 'touchstart') {
        var ts = e.touches && e.touches[0];
        if (ts) lastTouchY = ts.clientY;
      }
      if (e.type === 'touchmove') {
        var tm = e.touches && e.touches[0];
        if (tm) {
          if (lastTouchY != null) {
            if (tm.clientY > lastTouchY + 6) { lastTouchY = tm.clientY; backToCover(); return; }
            if (tm.clientY < lastTouchY - 6) {
              lastTouchY = tm.clientY;
              if (root.classList.contains('intro-vsl') || root.classList.contains('intro-hold')) releaseVslHold('scroll');
              else if (typeof skipToSite === 'function') skipToSite();
              return;
            }
          }
          lastTouchY = tm.clientY;
        }
      }
      if (e.cancelable) e.preventDefault();
    };
    const clamp = () => {
      if (!isIntroPinned()) return;
      try { window.scrollTo(0, holdY || 0); } catch (e) {}
      const b = document.body;
      if (b && b.style.position !== 'fixed') applyIntroPinStyles();
    };
    const overlayEls = [stage.querySelector('.intro-film-bleed'), window.__oclmBookFilm, overlay].filter(Boolean);
    window.addEventListener('touchmove', block, { capture: true, passive: false });
    document.addEventListener('touchmove', block, { capture: true, passive: false });
    window.addEventListener('touchstart', block, { capture: true, passive: false });
    window.addEventListener('wheel', block, { capture: true, passive: false });
    window.addEventListener('pointermove', block, { capture: true, passive: false });
    window.addEventListener('scroll', clamp, { capture: true, passive: false });
    overlayEls.forEach((el) => el.addEventListener('touchmove', block, { passive: false }));
    window.__oclmHoldBlockers = true;
    window.__oclmHoldBlockerFns = { block, clamp, overlayEls };
  };
  const startVslHold = () => {
    /* t986/t989: hold/lock only after a trusted Press play tap. */
    if (!window.__oclmPlayTrusted) return;
    if (holding || window.__oclmCeremony) return;
    startIntroPin();
    holdY = 0;
    holding = true;
    root.style.setProperty('--intro-hold', (VSL_HOLD_MS / 1000) + 's');
    root.classList.add('intro-hold', 'intro-pin');
    clearHoldTimers();
    holdTimer = setTimeout(() => releaseVslHold('timer'), VSL_HOLD_MS);
    holdFail = setTimeout(() => releaseVslHold('failsafe'), VSL_HOLD_FAILSAFE_MS);
    holdPulse = setInterval(() => {
      if (!holding && !root.classList.contains('intro-hold')) return;
      try { window.scrollTo(0, holdY || 0); } catch (e) {}
      const b = document.body;
      if (b && b.style.position !== 'fixed') {
        b.style.position = 'fixed';
        b.style.top = '-' + (holdY || 0) + 'px';
        b.style.left = '0';
        b.style.right = '0';
        b.style.width = '100%';
        b.style.overflow = 'hidden';
        root.classList.add('intro-hold');
      }
    }, 100);
    if (!window.__oclmHoldBlockers) {
      const isHeld = () => holding || root.classList.contains('intro-hold');
      const block = (e) => {
        if (!isHeld()) return;
        if (e.target && e.target.closest && e.target.closest('.intro-skip')) return;
        if (e.cancelable) e.preventDefault();
      };
      const clamp = () => {
        if (!isHeld()) return;
        try { window.scrollTo(0, holdY || 0); } catch (e) {}
        const b = document.body;
        if (b && b.style.position !== 'fixed') {
          b.style.position = 'fixed';
          b.style.top = '-' + (holdY || 0) + 'px';
          b.style.left = '0';
          b.style.right = '0';
          b.style.width = '100%';
          b.style.overflow = 'hidden';
          root.classList.add('intro-hold');
        }
      };
      const overlayEls = [stage.querySelector('.intro-film-bleed'), window.__oclmBookFilm, overlay].filter(Boolean);
      window.addEventListener('touchmove', block, { capture: true, passive: false });
      document.addEventListener('touchmove', block, { capture: true, passive: false });
      window.addEventListener('touchstart', block, { capture: true, passive: false });
      window.addEventListener('wheel', block, { capture: true, passive: false });
      window.addEventListener('pointermove', block, { capture: true, passive: false });
      window.addEventListener('scroll', clamp, { capture: true, passive: false });
      overlayEls.forEach((el) => el.addEventListener('touchmove', block, { passive: false }));
      window.__oclmHoldBlockers = true;
      window.__oclmHoldBlockerFns = { block, clamp, overlayEls };
    }
  };
  state.cleanup.push(() => { releaseVslHold('cleanup'); });
  window.__oclmReleaseVslHold = releaseVslHold;
  window.__oclmVslHolding = () => holding;
  if (typeof window.__oclmUnlockPage === 'function' && !window.__oclmUnlockPage._holdGuard) {
    const origUnlock = window.__oclmUnlockPage;
    window.__oclmUnlockPage = function () {
      /* t1044: never no-op. A leftover intro-pin/hold/await class used to
         leave body position:fixed and capture preventDefault traps in place. */
      try { releaseVslHold('unlock'); } catch (e) {}
      try { dropScrollTraps(); } catch (e) {}
      return origUnlock.apply(this, arguments);
    };
    window.__oclmUnlockPage._holdGuard = true;
  }

  const skipToSite = () => {
    /* t1044: Skip always leaves the intro and restores normal page scroll.
       The old intro-vsl path only called scrollIntoView and returned, which
       did nothing when a leftover pin / preventDefault trap was still on. */
    releaseVslHold('skip');
    dropScrollTraps();
    try { stopFilmWash(); } catch (e) {}
    window.__oclmAutoIntro = false;
    window.__oclmIntroAwaitPlay = false;
    window.__oclmBookFilmUserPlay = false;
    root.classList.remove('intro-vsl', 'intro-await', 'intro-page-ready', 'intro-hold', 'intro-pin', 'intro-await-grow', 'intro-await-settled');
    if (skipBtn) skipBtn.setAttribute('hidden', '');
    const playBtn = stage.querySelector('.intro-play');
    if (playBtn) playBtn.setAttribute('hidden', '');
    stopBookFilm();
    if (!state.done && !(ctl && ctl.hidden)) handoff({ fromSkip: true });
    else {
      try { setHidden(true); } catch (e) {}
    }
    if (typeof window.__oclmUnlockPage === 'function') window.__oclmUnlockPage();
    const grass = document.getElementById('grass-moment');
    try {
      if (grass) grass.scrollIntoView({ block: 'start', behavior: 'instant' });
      else window.scrollTo(0, 0);
    } catch (e) { try { window.scrollTo(0, 0); } catch (e2) {} }
  };
  if (skipBtn) {
    if (window.__oclmCeremony) skipBtn.setAttribute('hidden', '');
    let skipPt = null;
    const onSkipDown = (e) => { skipPt = { x: e.clientX || 0, y: e.clientY || 0 }; };
    const onSkipClick = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (skipPt && (Math.abs((e.clientX||0) - skipPt.x) > 18 || Math.abs((e.clientY||0) - skipPt.y) > 18)) { skipPt = null; return; }
      skipPt = null;
      skipToSite();
    };
    skipBtn.addEventListener('pointerdown', onSkipDown);
    skipBtn.addEventListener('click', onSkipClick);
    state.cleanup.push(() => {
      skipBtn.removeEventListener('pointerdown', onSkipDown);
      skipBtn.removeEventListener('click', onSkipClick);
    });
  }
  window.__oclmIntroSkipToSite = skipToSite;

  window.__oclmRunCheckoutCeremony = function (onVisibleClose) {
    if (window.__oclmCeremonyRunning) return;
    if (root.classList.contains('intro-handed') || root.classList.contains('book-seen') || state.staticCover || !stage || !stage.classList.contains('gl-ready') || stage.offsetHeight < 80) {
      if (typeof window.__oclmPlayStarBook === 'function') {
        window.__oclmPlayStarBook(pickedStarCount(), onVisibleClose);
        return;
      }
      if (typeof onVisibleClose === 'function') onVisibleClose();
      return;
    }
    window.__oclmCeremony = true;
    window.__oclmCeremonyRunning = true;
    window.__oclmCeremonyDone = false;
    window.__oclmIntroFreeScroll = true;
    const y = window.scrollY || 0;
    window.__oclmCeremonyY = y;
    root.classList.add('intro-on', 'intro-ceremony');
    root.classList.remove('book-seen', 'intro-handed', 'intro-lock', 'intro-vsl', 'intro-await', 'intro-hold', 'intro-page-ready');
    ctl._handing = false;
    if (overlay) {
      overlay.style.visibility = '';
      overlay.style.opacity = '';
      overlay.style.height = '';
    }
    setHidden(false);
    ctl.approach = 1;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const reduce = !!REDUCE_MOTION;
    const fired = { n: false };
    const fire = () => {
      if (fired.n) return;
      fired.n = true;
      if (typeof onVisibleClose === 'function') {
        try { onVisibleClose(); } catch (err) {}
      }
    };
    (async () => {
      try {
        finishCover(true);
        kick();
        await wait(reduce ? 80 : 420);
        beginCover(false);
        await wait(reduce ? 120 : 720);
        fire();
        await wait(reduce ? 0 : Math.max(200, CLOSE_MS - 500));
        setHidden(true);
        root.classList.remove('intro-on', 'intro-lock', 'intro-ceremony');
        root.classList.add('book-seen');
        try { document.body.style.top = ''; document.body.style.position = ''; } catch (err) {}
        try { window.scrollTo(0, window.__oclmCeremonyY || 0); } catch (err) {}
        window.__oclmCeremonyDone = true;
        window.__oclmCeremonyRunning = false;
        try { sessionStorage.setItem('oclm-book-seen', '1'); } catch (err) {}
      } catch (err) {
        window.__oclmCeremonyRunning = false;
        root.classList.remove('intro-on', 'intro-lock', 'intro-ceremony');
        fire();
      }
    })();
  };

  if (window.__oclmCeremony) {
    ctl.approach = 1;

    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      try {
        beginCover(true);
        await wait(OPEN_MS + 800);
        beginCover(false);
        await wait(CLOSE_MS + 280);
        setHidden(true);
        root.classList.remove('intro-on', 'intro-lock', 'intro-ceremony');
        root.classList.add('book-seen');
        document.body.style.top = '';
        document.body.style.position = '';
        try { window.scrollTo(0, window.__oclmCeremonyY || 0); } catch (e) {}
        window.__oclmCeremonyDone = true;
        window.__oclmCeremonyRunning = false;
        try { sessionStorage.setItem('oclm-book-seen', '1'); } catch (e) {}
      } catch (e) {
        window.__oclmCeremonyRunning = false;
        abandon('the book ceremony failed', e);
      }
    })();
  } else if (DEBUG_P === null && !state.done && !ctl.hidden) {
    /* t988/t989: the book stays closed until a swipe/scroll/tap at the top
       opens it (t962 camera, no tilt). That gesture pins the viewport so
       swipe momentum cannot reveal the lawn. After the cover lands, the
       SpaceX poster + Press play is a true full-viewport overlay. The 8s
       hold starts only after a real Press play tap, then releases cleanly. */
    window.__oclmIntroFreeScroll = true;
    window.__oclmIntroAwaitPlay = false;
    window.__oclmAutoIntro = false;
    window.__oclmBookFilmUserPlay = false;
    ctl.approach = 0;
    const playBtn = stage.querySelector('.intro-play');
    root.classList.remove('intro-await', 'intro-page-ready', 'intro-lock');
    /* t988: the book stays closed until the visitor swipes / scrolls / taps.
       That first gesture opens the cover (it is the page's "scroll" here).
       Only while the closed book is at the top of the page; anywhere else
       the page scrolls normally, so there is never a dead state. */
    kick();
    let gateOn = true, gT0 = null, gX0 = null;
    const atTop = () => (window.scrollY || 0) <= 80;
    const openFromGesture = () => {
      if (introAlreadyReleased()) return;
      if (root.classList.contains('intro-vsl') || root.classList.contains('intro-hold') || window.__oclmPlayTrusted) return;
      if (root.classList.contains('intro-await') || root.classList.contains('intro-page-ready')) return;
      if (!gateOn && !closingAwait) return;
      closingAwait = false;
      try { clearTimeout(closeRearmTimer); } catch (e) {}
      gateOn = false;
      /* Swallow the opening swipe (and its Android inertial scroll) until
         the pinned Press play screen is up — 700ms was ending mid-open,
         and touchend cleared the swallow so momentum scrolled the lawn in. */
      swallowTouch = true; swallowUntil = performance.now() + OPEN_MS + 2500;
      dropGate();
      window.__oclmBookOpenedBy = 'gesture';
      try { window.scrollTo(0, 0); } catch (err) {}
      startIntroPin();
      beginCover(true);
      kick();
      try { if (typeof window.__oclmWaitAndReveal === 'function') window.__oclmWaitAndReveal(); } catch (e) {}
    };
    const gWheel = (e) => {
      if (!gateOn || introAlreadyReleased() || !atTop() || e.deltaY <= 0) return;
      if (e.cancelable) e.preventDefault();
      openFromGesture();
    };
    const gStart = (e) => { const t0 = e.touches && e.touches[0]; gT0 = t0 ? t0.clientY : null; gX0 = t0 ? t0.clientX : null; };
    const gMove = (e) => {
      if (!gateOn || introAlreadyReleased() || !atTop() || gT0 == null) return;
      const t1 = e.touches && e.touches[0];
      if (!t1) return;
      if (gT0 - t1.clientY > 8) {
        if (e.cancelable) e.preventDefault();
        openFromGesture();
      }
    };
    /* The touch that opened the book must not also scroll the page: swallow
       the rest of that one touch (and wheel momentum for 700ms). */
    let swallowTouch = false, swallowUntil = 0;
    scrollTraps.reset = () => { swallowTouch = false; swallowUntil = 0; };
    const sMove = (e) => { if (scrollTraps.dead) return; if ((isIntroPinned() || performance.now() < swallowUntil) && e.cancelable) e.preventDefault(); };
    const sWheel = (e) => { if (scrollTraps.dead) return; if ((performance.now() < swallowUntil || isIntroPinned()) && e.cancelable) e.preventDefault(); };
    const sEnd = () => {
      if (scrollTraps.dead) return;
      if (performance.now() < swallowUntil || isIntroPinned()) return;
      swallowTouch = false;
      window.removeEventListener('touchmove', sMove, { capture: true });
      window.removeEventListener('touchend', sEnd, { capture: true });
      window.removeEventListener('touchcancel', sEnd, { capture: true });
    };
    window.addEventListener('touchmove', sMove, { capture: true, passive: false });
    window.addEventListener('wheel', sWheel, { capture: true, passive: false });
    window.addEventListener('touchend', sEnd, { capture: true, passive: true });
    window.addEventListener('touchcancel', sEnd, { capture: true, passive: true });
    scrollTraps.fns.push(
      { target: window, type: 'touchmove', fn: sMove, opts: { capture: true } },
      { target: window, type: 'wheel', fn: sWheel, opts: { capture: true } },
      { target: window, type: 'touchend', fn: sEnd, opts: { capture: true } },
      { target: window, type: 'touchcancel', fn: sEnd, opts: { capture: true } }
    );
    setTimeout(() => window.removeEventListener('wheel', sWheel, { capture: true }), 60000);
    state.cleanup.push(() => { dropScrollTraps(); window.removeEventListener('touchmove', sMove, { capture: true }); window.removeEventListener('wheel', sWheel, { capture: true }); window.removeEventListener('touchend', sEnd, { capture: true }); window.removeEventListener('touchcancel', sEnd, { capture: true }); });
    const gKey = (e) => {
      if (!gateOn || introAlreadyReleased() || !atTop()) return;
      if (['ArrowDown', 'PageDown', ' ', 'Spacebar'].includes(e.key)) { e.preventDefault(); openFromGesture(); }
    };
    const gClick = (e) => {
      if (!gateOn || introAlreadyReleased() || isSkipTarget(e.target)) return;
      openFromGesture();
    };
    const gTouchEnd = (e) => {
      if (!gateOn || isSkipTarget(e.target)) return;
      const t1 = e.changedTouches && e.changedTouches[0];
      /* t1111: a touchend with no recorded touchstart is NOT a tap — it is
         the tail of a touch that began before the gate was re-armed (the
         hold-after-swipe-back: the user swiped down to the hardcover, the
         gate re-armed mid-touch, and on release this fired openFromGesture
         and pushed him back to the video). Ignore it. A real tap always
         has a touchstart first, so gT0 is set. */
      if (!t1 || gT0 == null) return;
      const dy = Math.abs(t1.clientY - gT0), dx = gX0 == null ? 0 : Math.abs(t1.clientX - gX0);
      if (dy < 28 && dx < 28) openFromGesture();
    };
    const dropGate = () => {
      gateOn = false;
      window.removeEventListener('wheel', gWheel, { capture: true });
      window.removeEventListener('touchstart', gStart, { capture: true });
      window.removeEventListener('touchmove', gMove, { capture: true });
      window.removeEventListener('keydown', gKey, { capture: true });
      stage.removeEventListener('click', gClick);
      stage.removeEventListener('touchend', gTouchEnd);
      overlay.removeEventListener('click', gClick);
    };
    const addGate = () => {
      dropGate();
      if (introAlreadyReleased() || root.classList.contains('intro-vsl') || root.classList.contains('intro-hold')) return;
      gateOn = true;
      window.addEventListener('wheel', gWheel, { capture: true, passive: false });
      window.addEventListener('touchstart', gStart, { capture: true, passive: true });
      window.addEventListener('touchmove', gMove, { capture: true, passive: false });
      window.addEventListener('keydown', gKey, { capture: true });
      stage.addEventListener('click', gClick);
      stage.addEventListener('touchend', gTouchEnd, { passive: true });
      overlay.addEventListener('click', gClick);
    };
    scrollTraps.dropGate = dropGate;
    addGate();
    if (!introAlreadyReleased()) startIntroPin();
    if (window.__oclmPendingBookOpen) { window.__oclmPendingBookOpen = false; setTimeout(openFromGesture, 60); }
    state.cleanup.push(dropGate);
    window.__oclmBookGateOn = () => gateOn;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const REVEAL_MS = 900;
    let awaitOpenedAt = 0, closingAwait = false, closeRearmTimer = 0;
    const releaseAwaitPin = () => {
      /* Drop the opening-swipe lock so the visitor can scroll back to the
         hardcover. CSS still visually pins #intro during intro-await. */
      swallowTouch = false;
      swallowUntil = 0;
      try { window.__oclmIntroPinned = false; } catch (e) {}
      try { dropHoldBlockers(); } catch (e) {}
      root.classList.remove('intro-pin');
      const b = document.body;
      b.style.position = '';
      b.style.top = '';
      b.style.left = '';
      b.style.right = '';
      b.style.width = '';
      b.style.height = '';
      b.style.overflow = '';
      b.style.touchAction = '';
      b.style.overscrollBehavior = '';
      root.style.overflow = '';
      root.style.touchAction = '';
      root.style.overscrollBehavior = '';
    };
    const closeAwaitToCover = () => {
      /* t1064: scroll/swipe back from the SpaceX pre-play screen closes the
         book onto the hardcover. Skip stays visible on both screens until
         Press play. Never after Press play. */
      if (closingAwait) return;
      if (state.done || (ctl && ctl.hidden)) return;
      if (root.classList.contains('intro-vsl') || root.classList.contains('intro-hold') || window.__oclmPlayTrusted) return;
      if (!root.classList.contains('intro-await') && !root.classList.contains('intro-page-ready')) return;
      if (awaitOpenedAt && performance.now() - awaitOpenedAt < 480) return;
      closingAwait = true;
      /* t1111: clear the opening-swipe swallow. openFromGesture sets a ~4.1s
         swallow (OPEN_MS + 2500) to absorb the opening swipe's momentum, but
         it was never cleared on close-back — so after swiping back to the
         hardcover the page stayed dead to scroll for the rest of that
         window. That is the backwards-scroll glitch: the cover closed but
         the user could not scroll. The hardcover is pinned at scrollY=0
         anyway, so there is nowhere for close momentum to leak. */
      swallowTouch = false; swallowUntil = 0;
      window.__oclmIntroAwaitPlay = false;
      /* Restore the Three.js book (never the wash canvas). Clearing opacity
         to '' reverts to `#intro canvas{opacity:0}` and leaves a blank brown
         stage; setting running=true before kick() also no-ops the rAF loop. */
      const bookCanvas = stage && stage.querySelector('canvas:not(.intro-film-wash):not(.intro-wash-canvas)');
      if (bookCanvas) {
        bookCanvas.style.visibility = 'visible';
        bookCanvas.style.opacity = '1';
      }
      if (playBtn) playBtn.setAttribute('hidden', '');
      if (skipBtn) skipBtn.removeAttribute('hidden');
      root.classList.add('intro-skip-lived');
      try { stopFilmWash(); } catch (e) {}
      root.classList.remove('intro-await', 'intro-page-ready', 'intro-await-grow', 'intro-await-settled');
      /* Keep the intro pinned at scrollY=0 so close momentum cannot leak into the site. */
      if (!isIntroPinned() || !root.classList.contains('intro-pin')) startIntroPin();
      else { try { applyIntroPinStyles(); } catch (e) {} }
      try { window.scrollTo(0, 0); } catch (e) {}
      running = false;
      try { if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; } } catch (e) {}
      if (state.staticCover || !stage || !stage.classList.contains('gl-ready')) {
        if (stage) stage.classList.remove('intro-cover-live');
      }
      beginCover(false);
      kick();
      try { if (typeof frame === 'function') frame(DEBUG_P !== null ? DEBUG_P : (ctl && ctl.shown) || 0); } catch (e) {}
      /* If WebGL has not painted, immediately show the red hardcover poster
         so the visitor never sees a blank brown screen with only Skip. */
      try {
        const cs = bookCanvas && getComputedStyle(bookCanvas);
        if (!bookCanvas || !cs || cs.opacity === '0' || cs.visibility === 'hidden' || cs.display === 'none') {
          if (stage) stage.classList.remove('intro-cover-live');
        }
      } catch (e) { if (stage) stage.classList.remove('intro-cover-live'); }
      clearTimeout(closeRearmTimer);
      const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      /* Re-arm the open gate immediately so back-and-forth is infinitely repeatable. */
      if (!introAlreadyReleased() && !root.classList.contains('intro-vsl') && !root.classList.contains('intro-hold')) {
        addGate();
      }
      closeRearmTimer = setTimeout(() => {
        closingAwait = false;
        if (bookCanvas) {
          bookCanvas.style.visibility = 'visible';
          bookCanvas.style.opacity = '1';
        }
        if (!root.classList.contains('intro-await') && !root.classList.contains('intro-vsl') && !root.classList.contains('intro-hold') && !introAlreadyReleased()) {
          addGate();
          if (!isIntroPinned()) startIntroPin();
        }
      }, reduce ? 80 : CLOSE_MS + 60);
    };
    const awaitAllowsClose = () => !!(
      !closingAwait &&
      !introAlreadyReleased() &&
      root.classList.contains('intro-await') &&
      !root.classList.contains('intro-vsl') &&
      !root.classList.contains('intro-hold') &&
      !window.__oclmPlayTrusted &&
      awaitOpenedAt && performance.now() - awaitOpenedAt >= 480
    );
    const onAwaitWheel = (e) => {
      if (!root.classList.contains('intro-await') || root.classList.contains('intro-vsl') || root.classList.contains('intro-hold')) return;
      if (e.cancelable) e.preventDefault();
      if (e.deltaY < -14 && awaitAllowsClose()) closeAwaitToCover();
    };
    let awaitTouchY = null;
    const onAwaitTouchStart = (e) => {
      const t0 = e.touches && e.touches[0];
      awaitTouchY = t0 ? t0.clientY : null;
    };
    const onAwaitTouchMove = (e) => {
      if (!root.classList.contains('intro-await') || root.classList.contains('intro-vsl') || root.classList.contains('intro-hold')) return;
      const t1 = e.touches && e.touches[0];
      if (!t1 || awaitTouchY == null) return;
      if (t1.clientY - awaitTouchY > 36 && awaitAllowsClose()) {
        if (e.cancelable) e.preventDefault();
        closeAwaitToCover();
      } else if (e.cancelable) {
        e.preventDefault();
      }
    };
    const onAwaitKey = (e) => {
      if (!awaitAllowsClose()) return;
      if (['ArrowUp', 'PageUp', 'Home'].includes(e.key)) { e.preventDefault(); closeAwaitToCover(); }
    };
    window.addEventListener('wheel', onAwaitWheel, { capture: true, passive: false });
    window.addEventListener('touchstart', onAwaitTouchStart, { capture: true, passive: true });
    window.addEventListener('touchmove', onAwaitTouchMove, { capture: true, passive: false });
    window.addEventListener('keydown', onAwaitKey, { capture: true });
    state.cleanup.push(() => {
      window.removeEventListener('wheel', onAwaitWheel, { capture: true });
      window.removeEventListener('touchstart', onAwaitTouchStart, { capture: true });
      window.removeEventListener('touchmove', onAwaitTouchMove, { capture: true });
      window.removeEventListener('keydown', onAwaitKey, { capture: true });
    });
    const settleReveal = () => {
      if (state.done || root.classList.contains('intro-vsl') || closingAwait || !root.classList.contains('intro-await')) return;
      root.classList.add('intro-await-settled');
      try { if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; } } catch (e) {}
      running = false;
    };
    const revealPressPlay = () => {
      if (state.done || (ctl && ctl.hidden) || root.classList.contains('intro-vsl') || closingAwait) return;
      window.__oclmIntroAwaitPlay = true;
      awaitOpenedAt = performance.now();
      try { window.scrollTo(0, 0); } catch (e) {}
      /* t1064: stay pinned at scrollY=0 on the pre-play screen. Wheel/swipe
         up still closes to the hardcover via closeAwaitToCover; wheel down
         must not leak into the site. Skip stays visible on pre-play too. */
      root.classList.add('intro-await', 'intro-page-ready', 'intro-skip-lived');
      if (!isIntroPinned() || !root.classList.contains('intro-pin')) startIntroPin();
      if (playBtn) playBtn.removeAttribute('hidden');
      if (skipBtn) skipBtn.removeAttribute('hidden');
      const grow = () => root.classList.add('intro-await-grow');
      try { requestAnimationFrame(() => requestAnimationFrame(grow)); } catch (e) { grow(); }
      const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) settleReveal();
      else setTimeout(settleReveal, REVEAL_MS);
    };
    /* t1049: run on every open (including after a scroll-back to the hardcover). */
    const waitAndReveal = async () => {
      const t0 = performance.now();
      while (performance.now() - t0 < OPEN_MS * 0.55) {
        if (closingAwait || state.done || (ctl && ctl.hidden) || root.classList.contains('intro-vsl')) return;
        if (coverState === 'open') break;
        await wait(40);
      }
      if (!closingAwait && !state.done && !(ctl && ctl.hidden) && !root.classList.contains('intro-vsl')) revealPressPlay();
    };
    window.__oclmWaitAndReveal = waitAndReveal;
    const watchFilmThenHandoff = async () => {
      const bf = window.__oclmBookFilm;
      const filmDone = () => !bf || bf.ended || (bf.duration > 0 && bf.currentTime >= bf.duration - 0.15);
      const introVisible = () => {
        const r = (overlay || stage).getBoundingClientRect();
        return r.bottom > 96 && r.top < (window.innerHeight || 0) - 64;
      };
      const t0 = performance.now();
      const MAX_MS = 40000;
      while (window.__oclmAutoIntro && !state.done && !(ctl && ctl.hidden) && !filmDone() && performance.now() - t0 < MAX_MS) {
        if (bf && !introVisible()) {
          if (!bf.paused) { try { bf.pause(); } catch (e) {} }
        } else if (bf && introVisible() && window.__oclmBookFilmUserPlay && bf.paused && !bf.ended) {
          try { bf.play().catch(() => {}); } catch (e) {}
        }
        await wait(120);
      }
      if (skipBtn && (filmDone() || performance.now() - t0 >= MAX_MS)) skipBtn.setAttribute('hidden', '');
      window.__oclmAutoIntro = false;
      /* t1044: this function used to stop here, leaving #intro and any
         leftover scroll lock in place after the film ended. */
      if (!state.done && !(ctl && ctl.hidden)) {
        handoff();
      } else {
        releaseVslHold('film-end');
        dropScrollTraps();
        try { setHidden(true); } catch (e) {}
        if (typeof window.__oclmUnlockPage === 'function') window.__oclmUnlockPage();
      }
    };
    const startFromGesture = () => {
      if (!window.__oclmPlayTrusted) return;
      if (!window.__oclmIntroAwaitPlay || state.done || (ctl && ctl.hidden)) return;
      window.__oclmIntroAwaitPlay = false;
      root.classList.remove('intro-await', 'intro-page-ready', 'intro-await-grow', 'intro-await-settled');
      root.classList.add('intro-pin');
      const bf = window.__oclmBookFilm;
      if (bf) {
        try { bf.defaultMuted = false; } catch (e) {}
        bf.muted = false;
        try { bf.removeAttribute('muted'); } catch (e) {}
        bf.volume = 1;
        try { if (bf.currentTime > 0.05) bf.currentTime = 0; } catch (e) {}
        try { bf.play(); } catch (e) {}
      }
      window.__oclmBookFilmUserPlay = true;
      window.__oclmAutoIntro = true;
      if (playBtn) playBtn.setAttribute('hidden', '');
      root.classList.add('intro-vsl');
      /* t1064: hide Skip only after the visitor actually presses play. */
      if (skipBtn) skipBtn.setAttribute('hidden', '');
      showFullBleedFilm();
      startVslHold();
      /* t986: do not auto-open the 3D cover — playback is the CSS full-bleed film. */
      watchFilmThenHandoff();
    };
    /* t971/t980: DOM overlay — pointerup + touchend + click so an iOS tap fires.
       play() runs synchronously in the handler (Chrome/Safari autoplay with sound). */
    if (playBtn) {
      const onPlay = (e) => {
        if (!window.__oclmIntroAwaitPlay) return;
        if (e && e.isTrusted === false) return;
        window.__oclmPlayTrusted = true;
        if (e) { try { e.preventDefault(); e.stopPropagation(); } catch (err) {} }
        const bf = window.__oclmBookFilm;
        if (bf) {
          try { bf.defaultMuted = false; } catch (err) {}
          bf.muted = false;
          try { bf.removeAttribute('muted'); } catch (err) {}
          bf.volume = 1;
          try { if (bf.currentTime > 0.05) bf.currentTime = 0; } catch (err) {}
          try { bf.play(); } catch (err) {}
        }
        startFromGesture();
      };
      ['pointerup', 'touchend', 'click'].forEach((ev) => {
        playBtn.addEventListener(ev, onPlay, { passive: false });
        state.cleanup.push(() => playBtn.removeEventListener(ev, onPlay));
      });
    }
    window.__oclmIntroPressPlay = startFromGesture;
  }
}

window.__oclmPlayBookCeremony = function (onVisibleClose) {
  /* t1038: only use the 3D intro book when the scene is already built and
     visible. Rebuilding it mid-page used to flash a blank brown #intro
     overlay (the "weird site") on Android. Otherwise play the small CSS
     star book (1 / 2 / 3 rosettes for the picked tier). */
  const handed = root.classList.contains('intro-handed') || root.classList.contains('book-seen');
  const ready3d = typeof window.__oclmRunCheckoutCeremony === 'function'
    && !!window.__oclmIntroReady
    && !state.done
    && !state.staticCover
    && !handed
    && overlay && stage
    && stage.classList.contains('gl-ready')
    && stage.offsetHeight > 80;
  if (ready3d) {
    window.__oclmRunCheckoutCeremony(onVisibleClose);
    return;
  }
  if (window.__oclmCeremonyRunning) {
    if (typeof onVisibleClose === 'function') setTimeout(onVisibleClose, 800);
    return;
  }
  if (typeof window.__oclmPlayStarBook === 'function') {
    window.__oclmPlayStarBook(pickedStarCount(), onVisibleClose);
    return;
  }
  if (typeof onVisibleClose === 'function') onVisibleClose();
};

if (overlay && stage && root.classList.contains('intro-on')) {
  start().catch((e) => armStaticCover('the intro could not start' + (e && e.message ? (': ' + e.message) : '')));
}
