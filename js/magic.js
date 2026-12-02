/*
 * Light and magic: six quiet light effects, as if the guide were an old book under a real desk lamp.
 * Revert point: git tag model-before-light-magic-*.  Each effect has its own flag below.
 *
 *   lamp      1. warm pool of lamp light follows the cursor (tilt on phones that allow it without a prompt)
 *   ink       2. inspector's notes in invisible lemon-juice ink in the margins (desktop ≥1100px), warmed by the lamp
 *   watermark 3. a pressed OC Light and Magic monogram in the paper, seen only inside the lamp pool
 *   clock     4. room light follows the visitor's local hour (?hour=NN to test)
 *   foil      5. a thin foil glint on the Michelin rosettes, moved by scroll and the lamp
 *   spill     6. when the sales video ends, its last light spills onto the paper around the frame
 *
 * URL overrides: ?magic=off (all off) · ?magic=-lamp,-foil (just those off) · ?hour=18 (clock test)
 * Everything is pointer-events:none, runs in one requestAnimationFrame loop that sleeps when idle,
 * and honors prefers-reduced-motion (static or nothing).
 */
(function () {
  "use strict";
  var MAGIC = { lamp: true, ink: true, watermark: true, clock: false, foil: true, spill: true };

  var NOTES = [ /* [text, anchor selector, side, nudge px, tilt deg] */
    ["Clean truck. Clean site.", ".masthead .lead", "left", 4, -4],
    ["Prices on the page. Rare.", ".pricing-head", "right", 18, 3],
    ["Would send my mother here.", "#tier2", "left", 46, -3],
    ["Shoes off at the door.", ".faq-block", "right", 30, 4],
    ["Answered on the second ring.", "#contact-h", "left", -6, -2]
  ];

  var params;
  try { params = new URLSearchParams(location.search); } catch (_) { params = { get: function () { return null; } }; }
  var q = params.get("magic");
  if (q) q.split(",").forEach(function (t) {
    t = t.trim();
    if (t === "off" || t === "none") Object.keys(MAGIC).forEach(function (k) { MAGIC[k] = false; });
    else if (t === "on" || t === "all") Object.keys(MAGIC).forEach(function (k) { MAGIC[k] = true; });
    else if (t.charAt(0) === "-" && t.slice(1) in MAGIC) MAGIC[t.slice(1)] = false;
    else if (t.replace(/^\+/, "") in MAGIC) MAGIC[t.replace(/^\+/, "")] = true;
  });
  window.__oclmMagic = MAGIC;

  var root = document.documentElement, body = document.body;
  var mq = function (s) { return !!(window.matchMedia && matchMedia(s).matches); };
  var reduce = mq("(prefers-reduced-motion: reduce)");
  var fine = mq("(hover: hover) and (pointer: fine)");
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  function safe(name, fn) { try { fn(); } catch (e) { console.warn("[magic] " + name + " off after an error", e); MAGIC[name] = false; } }
  Object.keys(MAGIC).forEach(function (k) { if (MAGIC[k]) root.classList.add("mg-on-" + k); });
  if (reduce) root.classList.add("mg-still");

  /* ---------- shared light position (viewport px), eased toward the pointer ---------- */
  var vw = innerWidth, vh = innerHeight;
  var L = { x: vw * 0.5, y: vh * 0.2, tx: vw * 0.5, ty: vh * 0.2, live: false };
  var lampEl = null, needLayout = true, dirty = true, raf = 0, last = 0;
  function wake() { if (!raf) raf = requestAnimationFrame(frame); }
  function park() { L.tx = vw * 0.5; L.ty = vh * 0.2; }

  if (!reduce && fine) {
    addEventListener("pointermove", function (e) {
      if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      L.tx = e.clientX; L.ty = e.clientY;
      if (!L.live) { L.live = true; L.x = L.tx; L.y = L.ty; }
      wake();
    }, { passive: true });
  } else if (!reduce && "DeviceOrientationEvent" in window && typeof DeviceOrientationEvent.requestPermission !== "function") {
    /* Android and other browsers that send tilt freely. iOS (requestPermission) is never asked: the glow stays parked. */
    var base = null;
    addEventListener("deviceorientation", function (e) {
      if (e.beta == null || e.gamma == null) return;
      if (!base) base = { b: e.beta };
      L.tx = vw * (0.5 + clamp(e.gamma / 50, -0.38, 0.38));
      L.ty = vh * (0.32 + clamp((e.beta - base.b) / 50, -0.22, 0.3));
      L.live = true; wake();
    }, { passive: true });
  }

  /* ---------- 4. Light matches their clock (sets the lamp strength too, so it runs first) ---------- */
  if (MAGIC.clock) safe("clock", function () {
    var h = parseInt(params.get("hour"), 10);
    if (!(h >= 0 && h <= 23)) h = new Date().getHours();
    var t = h >= 6 && h < 10 ? "morning" : h >= 10 && h < 16 ? "day" : h >= 16 && h < 19 ? "golden" : "night";
    root.classList.add("mg-t-" + t);
    root.setAttribute("data-mg-hour", String(h));
    if (t !== "day") {
      var tint = document.createElement("div");
      tint.className = "mg-tint";
      tint.setAttribute("aria-hidden", "true");
      body.appendChild(tint);
    }
  });

  /* ---------- 1. Reading lamp ---------- */
  if (MAGIC.lamp) safe("lamp", function () {
    var wrap = document.createElement("div");
    wrap.className = "mg-lamp";
    wrap.setAttribute("aria-hidden", "true");
    lampEl = document.createElement("div");
    lampEl.className = "mg-lamp-pool";
    wrap.appendChild(lampEl);
    body.appendChild(wrap);
  });

  /* ---------- 2. Invisible ink ---------- */
  var notes = [];
  if (MAGIC.ink && !reduce) safe("ink", function () {
    NOTES.forEach(function (n) {
      var anchor = $(n[1]);
      if (!anchor) return;
      var el = document.createElement("p");
      el.className = "mg-note mg-note-" + n[2];
      el.setAttribute("aria-hidden", "true");
      el.textContent = n[0];
      el.style.setProperty("--tilt", n[4] + "deg");
      body.appendChild(el);
      notes.push({ el: el, anchor: anchor, side: n[2], nudge: n[3], lv: 0, shown: -1, x: 0, y: 0, w: 0, h: 0 });
    });
  });

  /* ---------- 3. Hidden watermark ---------- */
  var marks = [];
  var MONO =
    '<svg viewBox="0 0 400 400" focusable="false">' +
      '<defs><path id="mg-arc" d="M62,200 A138,138 0 0 0 338,200"/></defs>' +
      '<g class="mg-wm-deep" fill="none" stroke="currentColor">' +
        '<circle cx="200" cy="200" r="182" stroke-width="3"/><circle cx="200" cy="200" r="172" stroke-width="1.2"/>' +
        '<circle cx="200" cy="200" r="118" stroke-width="1"/>' +
      '</g>' +
      '<g class="mg-wm-deep" fill="currentColor">' +
        '<text x="168" y="236" text-anchor="middle" font-size="150" font-style="italic">O</text>' +
        '<text x="236" y="236" text-anchor="middle" font-size="150" font-style="italic">C</text>' +
        '<text class="mg-wm-ring" font-size="21" letter-spacing="5" text-anchor="middle"><textPath href="#mg-arc" startOffset="50%">LIGHT · AND · MAGIC</textPath></text>' +
        '<image href="assets/rosette.svg" x="182" y="44" width="36" height="34"/>' +
      '</g>' +
    '</svg>';
  if (MAGIC.watermark && !reduce) safe("watermark", function () {
    [[".pricing-head", 0.5], [".seo-note", 0.5]].forEach(function (m) {
      var anchor = $(m[0]);
      if (!anchor) return;
      var el = document.createElement("div");
      el.className = "mg-wm";
      el.setAttribute("aria-hidden", "true");
      el.innerHTML = MONO;
      body.appendChild(el);
      marks.push({ el: el, anchor: anchor, x: 0, y: 0, w: 0, h: 0 });
    });
  });

  /* ---------- 5. Foil rosettes ---------- */
  var foils = [];
  if (MAGIC.foil && !reduce) safe("foil", function () {
    $$(".pricing-head .stars i, .tier .stars i, #contact .cta-or .stars i").forEach(function (i) {
      i.classList.add("mg-foil");
      foils.push({ el: i, x: 0, y: 0, w: 0, h: 0, g: -1 });
    });
  });

  /* ---------- layout cache (document coordinates) ---------- */
  function layout() {
    needLayout = false;
    vw = innerWidth; vh = innerHeight;
    if (!L.live) { park(); L.x = L.tx; L.y = L.ty; }
    var sx = scrollX, sy = scrollY;
    var card = $("main.card"), cr = card ? card.getBoundingClientRect() : { left: 0, right: vw };
    var colL = cr.left + sx, colR = cr.right + sx;
    notes.forEach(function (n) {
      var r = n.anchor.getBoundingClientRect();
      var w = n.el.offsetWidth, h = n.el.offsetHeight;
      var gutter = n.side === "left" ? colL : vw - (colR - sx) ;
      var cx = n.side === "left" ? gutter / 2 : (colR) + gutter / 2;
      var left = Math.round(cx - w / 2);
      if (n.side === "left") left = Math.min(left, colL - w + 24); else left = Math.max(left, colR - 24);
      n.x = left; n.y = Math.round(r.top + sy + n.nudge); n.w = w; n.h = h;
      n.el.style.transform = "translate(" + n.x + "px," + n.y + "px) rotate(var(--tilt))";
    });
    marks.forEach(function (m) {
      var r = m.anchor.getBoundingClientRect();
      var w = m.el.offsetWidth, h = m.el.offsetHeight;
      m.w = w; m.h = h;
      m.x = Math.round((colL + colR) / 2 - w / 2);
      m.y = Math.round(r.top + sy + r.height / 2 - h / 2);
      m.el.style.transform = "translate(" + m.x + "px," + m.y + "px)";
    });
    foils.forEach(function (f) {
      var r = f.el.getBoundingClientRect();
      f.x = r.left + sx + r.width / 2; f.y = r.top + sy + r.height / 2; f.w = r.width; f.h = r.height;
    });
    dirty = true;
  }

  /* ---------- the one loop ---------- */
  function frame(now) {
    raf = 0;
    var dt = last ? Math.min(64, now - last) : 16; last = now;
    if (needLayout) layout();
    var busy = false;
    var k = 1 - Math.exp(-dt / 140);
    var dx = L.tx - L.x, dy = L.ty - L.y;
    if (Math.abs(dx) > 0.3 || Math.abs(dy) > 0.3) { L.x += dx * k; L.y += dy * k; busy = true; dirty = true; }
    else if (dx || dy) { L.x = L.tx; L.y = L.ty; dirty = true; }
    var sx = scrollX, sy = scrollY;

    if (dirty) {
      if (lampEl) lampEl.style.transform = "translate3d(" + L.x.toFixed(1) + "px," + L.y.toFixed(1) + "px,0)";
      for (var j = 0; j < marks.length; j++) {
        var m = marks[j], lx = L.x + sx - m.x, ly = L.y + sy - m.y;
        var near = lx > -260 && ly > -260 && lx < m.w + 260 && ly < m.h + 260;
        if (near || m.on) {
          m.el.style.setProperty("--wx", lx.toFixed(0) + "px");
          m.el.style.setProperty("--wy", ly.toFixed(0) + "px");
          m.on = near;
        }
      }
      for (var f = 0; f < foils.length; f++) {
        var o = foils[f], cy = o.y - sy;
        if (cy < -60 || cy > vh + 60) continue;
        /* the glint crosses each mark as it passes the lamp's height; sideways lamp moves shift it too */
        var g = 0.5 + ((cy - L.y) / vh) * 1.7 + ((o.x - sx - L.x) / Math.max(600, vw)) * 0.45;
        g = clamp(g, 0, 1);
        if (Math.abs(g - o.g) > 0.002) { o.g = g; o.el.style.setProperty("--g", g.toFixed(3)); }
      }
    }
    for (var i = 0; i < notes.length; i++) {
      var n = notes[i];
      var px = L.x + sx, py = L.y + sy;
      var ex = Math.max(n.x - px, 0, px - (n.x + n.w)), ey = Math.max(n.y - py, 0, py - (n.y + n.h));
      var d = Math.sqrt(ex * ex + ey * ey);
      var target = L.live ? clamp(1 - d / 120, 0, 1) : 0;
      if (target > n.lv) n.lv += (target - n.lv) * (1 - Math.exp(-dt / 320));
      else n.lv = Math.max(target, n.lv - dt / 3000);
      if (Math.abs(target - n.lv) > 0.004) busy = true; else n.lv = target;
      var s = Math.round(n.lv * 100) / 100;
      if (s !== n.shown) { n.shown = s; n.el.style.setProperty("--lv", s); }
    }
    dirty = false;
    if (busy) wake(); else last = 0;
  }

  var onScroll = function () { dirty = true; wake(); };
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", function () { needLayout = true; wake(); });
  addEventListener("load", function () { needLayout = true; wake(); });
  if ("ResizeObserver" in window) new ResizeObserver(function () { needLayout = true; wake(); }).observe(body);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { needLayout = true; wake(); });
  wake();

  /* ---------- 6. Video light spills out ---------- */
  var vsl = document.getElementById("vsl");
  if (MAGIC.spill && !reduce && vsl) safe("spill", function () {
    var slot = vsl.closest(".media-slot") || vsl;
    var glow = null, t1 = 0, t2 = 0;
    function lastLight() {
      var c = [255, 186, 112];                                  /* warm amber fallback */
      try {
        var cv = document.createElement("canvas"); cv.width = 8; cv.height = 8;
        var cx = cv.getContext("2d", { willReadFrequently: true });
        cx.drawImage(vsl, 0, 0, 8, 8);
        var d = cx.getImageData(0, 0, 8, 8).data, r = 0, g = 0, b = 0;
        for (var i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
        var p = d.length / 4;
        c = [r / p * 0.45 + c[0] * 0.55, g / p * 0.45 + c[1] * 0.55, b / p * 0.45 + c[2] * 0.55];
        var top = Math.max(c[0], c[1], c[2], 1);              /* lift to a light, keep the hue */
        c = c.map(function (v) { return Math.round(v * 255 / top); });
      } catch (_) {}
      return c;
    }
    vsl.addEventListener("ended", function () {
      var c = lastLight();
      var r = slot.getBoundingClientRect();
      if (!glow) {
        glow = document.createElement("div");
        glow.className = "mg-spill";
        glow.setAttribute("aria-hidden", "true");
        body.appendChild(glow);
      }
      glow.style.cssText = "left:" + (r.left + scrollX) + "px;top:" + (r.top + scrollY) + "px;width:" + r.width + "px;height:" + r.height + "px;--c:" + c.join(",");
      clearTimeout(t1); clearTimeout(t2);
      glow.classList.remove("is-bloom");
      void glow.offsetWidth;
      glow.classList.add("is-bloom");                           /* blooms over 1.2s… */
      t1 = setTimeout(function () { glow.classList.remove("is-bloom"); }, 1300); /* …then fades over 4s */
      root.setAttribute("data-mg-spill", c.join(","));
    });
  });
})();
