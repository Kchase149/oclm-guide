/*
 * Experience layer ("Disney 7") on top of the previous model (git tag model-before-disney-7).
 * Every feature is a flag below. Everything it adds (DOM, classes, listeners) is created here only when
 * its flag is on, so with all flags off the page is exactly the previous model.
 *
 * URL overrides:  ?exp=off                 → all seven off (previous model)
 *                 ?exp=-ribbon,-penCursor  → just those off   (?exp=+name / name forces one on)
 * All features honor prefers-reduced-motion, use reserved/absolute/fixed boxes (no layout shift),
 * and work at phone and desktop widths.
 */
(function () {
  "use strict";
  var EXPERIENCE = {
    bookClose: true,     // 1. CTA click: the guide closes on their stamped card, then navigates (≤2.5s, skippable)
    ribbon: false,       // 2. (off by default since 0f3cdda; ?exp=+ribbon to preview) red silk bookmark ribbon: scroll progress, tucks into the Inspector's card at Contact
    tradeAware: true,    // 3. "Inspector's Notes · <picked trade>" (the package lines under the chips were removed)
    hiddenRosette: true, // 4. tiny rosette by the copyright flips to a handwritten note
    quietRoom: true,     // 5. paper edges darken slightly while Contact fills the screen
    guideEntries: true,  // 6. package chips: hover / 450ms long-press → tiny guide entry (packages: rosettes + inclusions)
    penCursor: false     // 7. (off by default since 0f3cdda; ?exp=+penCursor to preview) fountain-pen nib cursor over chips + Other box (fine pointers only)
  };
  try {
    var q = new URLSearchParams(location.search).get("exp");
    if (q) {
      q.split(",").forEach(function (t) {
        t = t.replace(/^\s+|\s+$/g, "");
        if (t === "off" || t === "none") Object.keys(EXPERIENCE).forEach(function (k) { EXPERIENCE[k] = false; });
        else if (t === "on" || t === "all") Object.keys(EXPERIENCE).forEach(function (k) { EXPERIENCE[k] = true; });
        else if (t.charAt(0) === "-" && t.slice(1) in EXPERIENCE) EXPERIENCE[t.slice(1)] = false;
        else if (t.replace(/^\+/, "") in EXPERIENCE) EXPERIENCE[t.replace(/^\+/, "")] = true;
      });
    }
  } catch (_) {}
  window.__oclmExperience = EXPERIENCE;

  var root = document.documentElement;
  var reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  var finePointer = !!(window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches);
  Object.keys(EXPERIENCE).forEach(function (k) { if (EXPERIENCE[k]) root.classList.add("xp-" + k); });

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var form = $("#book-form");
  var contact = $("#contact");
  var card = $("#inspect-card");
  function picked(name) { var el = form && form.querySelector('input[name="' + name + '"]:checked'); return el ? el.value : ""; }
  function tradeLabel() {
    var t = picked("trade");
    if (t !== "Other") return t;
    var o = $("#trade-other");
    return o ? o.value.replace(/^\s+|\s+$/g, "") : "";
  }
  function safe(name, fn) {
    try { fn(); } catch (e) { console.warn("[experience] " + name + " disabled after an error", e); root.classList.remove("xp-" + name); }
  }
  /* run after form.js has finished handling the same click (it may toggle a chip off) */
  function afterFormEvent(fn) {
    if (!form) return;
    var t = null, run = function () { clearTimeout(t); t = setTimeout(fn, 0); };
    form.addEventListener("click", run);
    form.addEventListener("change", run);
    form.addEventListener("input", run);
    window.addEventListener("pageshow", run);
    window.addEventListener("load", run);
  }

  /* Package → tier, inclusions pulled from the pricing section already on the page (nothing invented). */
  function tierFor(value) {
    var names = [["Worth the Stop", "tier1", 1], ["Worth the Detour", "tier3", 2], ["Worth the Journey", "tier2", 3]];
    for (var i = 0; i < names.length; i++) if (value.indexOf(names[i][0]) === 0) return { name: names[i][0], id: names[i][1], stars: names[i][2] };
    return null;
  }
  function inclusions(tier) {
    var h = document.getElementById(tier.id);
    var sec = h && h.closest("section");
    if (!sec) return null;
    var feats = $$(".features > li summary", sec).slice(0, 3).map(function (s) { return s.textContent.replace(/\s+/g, " ").trim(); });
    var plus = $(".plus", sec);
    var lead = plus ? plus.textContent.replace(/\s+/g, " ").trim().replace(/^Everything in (.+?), plus:?$/, "$1, plus") : "";
    var price = $(".price", sec);
    var desc = $(".tier-desc", sec); /* one-line package description in the pricing section ("Website only." etc.) */
    return { lead: lead, feats: feats, price: price ? price.textContent.trim() : "", desc: desc ? desc.textContent.replace(/\s+/g, " ").trim() : "" };
  }

  /* ---------- 3. Picked trade in the Inspector's Notes heading ---------- */
  if (EXPERIENCE.tradeAware && form) safe("tradeAware", function () {
    var head = $(".inspect-head");
    if (!head) return;
    var tag = document.createElement("span");
    tag.className = "exp-head-trade";
    head.appendChild(tag);
    function render() {
      var trade = tradeLabel();
      var txt = trade ? " · " + trade : "";
      if (tag.textContent !== txt) {
        tag.textContent = txt;
        tag.classList.remove("is-in"); void tag.offsetWidth; if (txt) tag.classList.add("is-in");
      }
    }
    afterFormEvent(render);
    render();
  });

  /* ---------- 6. Every chip as a guide entry ---------- */
  /* Industry + timeline copy. Timeline lines only repeat what the FAQ already says
     ("One week from the moment we get your photos and your answers. You'll see a draft in three days."). */
  var ENTRY_LINES = {
    trade: {
      "Retail & E-commerce":   "For shops and online stores that want to stand out instead of competing on price.",
      "Health & Wellness":     "For practices and wellness brands that want their care to show before the first visit.",
      "Real Estate":           "For agents and firms who want every listing and brand touchpoint to feel premium.",
      "Hospitality & Food":    "For restaurants, hotels and venues that want people to feel the experience online.",
      "Professional Services": "For firms whose expertise deserves better than a generic website.",
      "Home Services":         "For service businesses that want to be chosen for quality, not the lowest quote.",
      "Other":                 "Not listed here? Choose Other and write in your industry below."
    },
    "package": {
      "Worth the Stop · $7,500 + $1,500/mo": "Your business, beautifully shown · $7,500 + $1,500/mo Local SEO",
      "Worth the Stop · $7,500": "Your business, beautifully shown · $7,500 + $1,500/mo Local SEO",
      "Worth the Detour · $25,000": "Your site, plus a founder film · $25,000",
      "Worth the Journey · $150,000": "Your whole brand, redesigned · 2 per trade per city · $150,000, paid in milestones"
    },
    timeline: {
      "ASAP":            "We book your shoot at the first open date and set the delivery plan with you on the first call.",
      "This month":      "Send your photos and answers this month. The week starts then.",
    }
  };
  var ENTRY_SHORT = { "Booking system integration": "Booking system" };
  if (EXPERIENCE.guideEntries && form) safe("guideEntries", function () {
    var openEntry = null, hoverTimer = null, hideTimer = null;
    function build(chip, titleText, marks, lineText) {
      /* em/strong, not span: the site's chip CSS turns every <span> inside a chip into a pill */
      var e = document.createElement("em");
      e.className = "exp-entry";
      e.setAttribute("aria-hidden", "true");
      var title = document.createElement("strong");
      title.className = "exp-entry-title";
      title.textContent = titleText;
      var stars = document.createElement("em");
      stars.className = "exp-entry-stars";
      for (var i = 0; i < marks; i++) stars.appendChild(document.createElement("i"));
      var line = document.createElement("em");
      line.className = "exp-entry-line";
      line.textContent = lineText;
      var head = document.createElement("em");
      head.className = "exp-entry-head";
      head.appendChild(title); head.appendChild(stars);
      e.appendChild(head); e.appendChild(line);
      chip.appendChild(e);
      return e;
    }
    function contentFor(name, value) {
      if (name === "package") {
        var tier = tierFor(value);
        if (tier && ENTRY_LINES["package"][value]) return [tier.name, tier.stars, ENTRY_LINES["package"][value]];
        if (tier) {
          var inc = inclusions(tier);
          if (inc && inc.desc) return [tier.name, tier.stars, /[.!?]$/.test(inc.desc) ? inc.desc : inc.desc + "."];
          /* three short items, no "Worth the X, plus:" lead; labels shortened for the entry only (pricing section untouched) */
          if (inc && inc.feats.length) return [tier.name, tier.stars, inc.feats.map(function (f) { return ENTRY_SHORT[f] || f; }).join(" · ")];
          return null;
        }
      }
      var line = ENTRY_LINES[name] && ENTRY_LINES[name][value];
      return line ? [value, 1, line] : null;
    }
    /* Position from layout boxes (not the animated transform): clamp sideways, flip below when there is no room above. */
    function place(e) {
      var chip = e.parentNode, cr = chip.getBoundingClientRect();
      var vw = document.documentElement.clientWidth, pad = 8, gap = 9, w = e.offsetWidth, h = e.offsetHeight;
      var left = cr.left + cr.width / 2 - w / 2, dx = 0;
      if (left < pad) dx = pad - left; else if (left + w > vw - pad) dx = vw - pad - (left + w);
      e.style.setProperty("--dx", dx.toFixed(1) + "px");
      var below = cr.top - gap - h < pad && cr.bottom + gap + h <= window.innerHeight - pad;
      chip.classList.toggle("exp-entry-below", below);
    }
    function show(e) {
      if (openEntry && openEntry !== e) hide(openEntry);
      clearTimeout(hideTimer);
      openEntry = e;
      place(e);
      e.parentNode.classList.add("exp-entry-open");
    }
    function hide(e) {
      if (!e) return;
      e.parentNode.classList.remove("exp-entry-open");
      if (openEntry === e) openEntry = null;
    }
    var suppressClick = false;
    $$(".chip", form).forEach(function (chip) {
      var input = chip.querySelector("input");
      if (!input || input.name !== "package") return; /* pop-ups on Package chips only; trade/timeline copy kept in ENTRY_LINES, unused */
      var c = contentFor(input.name, input.value);
      if (!c) return;
      var e = build(chip, c[0], c[1], c[2]);
      chip.addEventListener("mouseenter", function () {
        if (!finePointer) return;
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(function () { show(e); }, 160);
      });
      chip.addEventListener("mouseleave", function () { clearTimeout(hoverTimer); hide(e); });
      var lp = null, sx = 0, sy = 0;
      chip.addEventListener("pointerdown", function (ev) {
        if (ev.pointerType === "mouse") return;
        sx = ev.clientX; sy = ev.clientY;
        clearTimeout(lp);
        lp = setTimeout(function () {
          lp = null;
          suppressClick = true; /* a long-press reads the entry; it does not select the chip */
          show(e);
          clearTimeout(hideTimer);
          hideTimer = setTimeout(function () { hide(e); }, 2600);
        }, 450);
      });
      var cancel = function () { clearTimeout(lp); lp = null; };
      chip.addEventListener("pointermove", function (ev) { if (lp && (Math.abs(ev.clientX - sx) > 8 || Math.abs(ev.clientY - sy) > 8)) cancel(); });
      chip.addEventListener("pointerup", cancel);
      chip.addEventListener("pointercancel", cancel);
      chip.addEventListener("contextmenu", function (ev) { if (suppressClick || lp) ev.preventDefault(); });
    });
    /* capture: swallow the click that ends a long-press before the label checks the radio / form.js toggles */
    form.addEventListener("click", function (ev) {
      if (!suppressClick) return;
      if (ev.target.closest && ev.target.closest(".chip")) { ev.preventDefault(); ev.stopPropagation(); }
      suppressClick = false;
    }, true);
    document.addEventListener("pointerdown", function (ev) {
      if (openEntry && !(ev.target.closest && ev.target.closest(".exp-entry-open"))) hide(openEntry);
      if (!(ev.target.closest && ev.target.closest(".chip"))) suppressClick = false;
    }, true);
    window.addEventListener("scroll", function () { if (openEntry && !finePointer) hide(openEntry); }, { passive: true });
    window.addEventListener("resize", function () { if (openEntry) hide(openEntry); });
  });

  /* ---------- 7. Fountain-pen cursor (CSS only, fine pointers; class flag above) ---------- */

  /* ---------- 5. Quiet room ---------- */
  if (EXPERIENCE.quietRoom && contact && "IntersectionObserver" in window) safe("quietRoom", function () {
    var veil = document.createElement("div");
    veil.className = "exp-quiet-veil";
    veil.setAttribute("aria-hidden", "true");
    document.body.appendChild(veil);
    var th = []; for (var i = 0; i <= 20; i++) th.push(i / 20);
    new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var vh = window.innerHeight || 1;
        var cover = en.intersectionRect.height / vh;           // how much of the screen Contact fills
        root.classList.toggle("exp-quiet-on", cover >= 0.6);
      });
    }, { threshold: th }).observe(contact);
  });

  /* ---------- 2. Red ribbon bookmark ---------- */
  if (EXPERIENCE.ribbon) safe("ribbon", function () {
    var rib = document.createElement("div");
    rib.className = "exp-ribbon";
    rib.setAttribute("aria-hidden", "true");
    rib.innerHTML = '<span class="exp-ribbon-silk"></span><span class="exp-ribbon-tail"></span>';
    document.body.appendChild(rib);
    var page = $("main.card");
    var ticking = false, wasTuck = false, moveTimer = null;
    function update() {
      ticking = false;
      if (!page) return;
      var vh = window.innerHeight, pr = page.getBoundingClientRect();
      var docTop = pr.top + window.scrollY;
      var contactTop = contact ? contact.getBoundingClientRect().top + window.scrollY : document.documentElement.scrollHeight;
      var p = Math.max(0, Math.min(1, (window.scrollY - docTop + vh * 0.2) / Math.max(1, contactTop - docTop)));
      var visible = pr.top < vh * 0.6 && pr.bottom > 0;          // hidden while the book intro owns the screen
      var cr = card ? card.getBoundingClientRect() : null;
      var STUB = 30;
      var tuck = !!(cr && card.offsetParent && cr.top < vh * 0.9 && cr.bottom > 0);
      var x, y = 0, len;
      if (tuck) {
        /* like a bookmark in a closed guide: a short length of ribbon standing out of the card's top edge */
        x = cr.left + Math.min(56, cr.width * 0.14);
        y = cr.top - STUB;
        len = STUB;
      } else {
        x = pr.right - (pr.width < 600 ? 13 : 26);              // in the paper margin, clear of the text
        len = 26 + p * Math.min(vh * 0.24, 220);
      }
      if (tuck !== wasTuck) {                                   // slide into / out of the card, then track it exactly
        rib.classList.add("is-moving");
        clearTimeout(moveTimer);
        moveTimer = setTimeout(function () { rib.classList.remove("is-moving"); }, 650);
        wasTuck = tuck;
      }
      rib.style.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0)";
      rib.style.setProperty("--len", Math.max(0, len).toFixed(1) + "px");
      rib.classList.toggle("is-tucked", tuck);
      rib.classList.toggle("is-shown", visible);
    }
    function req() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
    window.addEventListener("scroll", req, { passive: true });
    window.addEventListener("resize", req);
    window.addEventListener("load", req);
    update();
  });

  /* ---------- 4. Hidden rosette ---------- */
  if (EXPERIENCE.hiddenRosette) safe("hiddenRosette", function () {
    var imprint = $(".colophon .imprint");
    if (!imprint) return;
    var wrap = document.createElement("span");
    wrap.className = "exp-secret";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "exp-secret-mark";
    btn.setAttribute("aria-label", "A note from the inspector");
    btn.setAttribute("aria-expanded", "false");
    var note = document.createElement("span");
    note.className = "exp-secret-note";
    note.setAttribute("role", "note");
    // TODO(Kyree): placeholder copy — rewrite this note in your own words.
    note.innerHTML = '<span class="exp-secret-text">You found it. The details are the whole job.</span><span class="exp-secret-sign">Kyree</span>';
    wrap.appendChild(btn); wrap.appendChild(note);
    imprint.insertBefore(wrap, imprint.firstChild);
    function set(open) { wrap.classList.toggle("is-open", open); btn.setAttribute("aria-expanded", open ? "true" : "false"); }
    btn.addEventListener("click", function (e) { e.stopPropagation(); set(!wrap.classList.contains("is-open")); });
    document.addEventListener("click", function (e) { if (!wrap.contains(e.target)) set(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") set(false); });
  });

  /* t1038: small red star book — 1, 2 or 3 rosettes. Used when a visitor
     taps a tier / the 1-2-3 star control, and as a safe mid-page ceremony
     (never the full-screen 3D #intro overlay, which was a blank brown stage
     after the big book had already handed off). */
  window.__oclmPlayStarBook = function (stars, onDone, anchor) {
    stars = Math.max(1, Math.min(3, parseInt(stars, 10) || 1));
    var reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (reduce) { if (typeof onDone === "function") onDone(); return; }
    /* t1143: anchor the book to the tapped star when one is given — the book
       used to pop up at screen centre, nowhere near the star that was
       pressed. Measured before the body lock below (the lock moves the
       document, so the rect must be read while the page is still live). */
    var anchorCx = null, anchorCy = null;
    try {
      var ar = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
      if (ar && ar.width > 0) { anchorCx = ar.left + ar.width / 2; anchorCy = ar.top + ar.height / 2; }
    } catch (e) {}
    if (window.__oclmStarBookPlaying) {
      var prev = window.__oclmStarBookFinish;
      window.__oclmStarBookFinish = function () { if (typeof prev === "function") prev(); if (typeof onDone === "function") onDone(); };
      return;
    }
    window.__oclmStarBookPlaying = true;
    /* t1065: lock the page without moving it. The old exp-book-open overflow
       rule jumped the page to the top while the book played, then the handoff
       scrolled back down to the section. Fix the body in place and put the
       scroll back exactly where it was, so the page never moves. */
    var lockY = window.scrollY || window.pageYOffset || 0;
    /* t1065c: the book's position is the lightbox's position too — the
       lightbox lock reads this when the document scroll reads 0 (it does
       while the body is fixed), so the handoff never drops the tier. */
    window.__oclmBookLockY = lockY;
    var lockBody = document.body;
    var lockPos = lockBody.style.position, lockTop = lockBody.style.top, lockW = lockBody.style.width;
    lockBody.style.position = "fixed";
    lockBody.style.top = "-" + lockY + "px";
    lockBody.style.width = "100%";
    var ov = document.createElement("div");
    ov.className = "exp-book-ov";
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-label", "Opening the guide, " + stars + (stars === 1 ? " star" : " stars") + ".");
    var orns = "";
    for (var i = 0; i < stars; i++) orns += '<span class="exp-book-orn"></span>';
    ov.innerHTML =
      '<div class="exp-book">' +
        '<div class="exp-book-board"></div>' +
        '<div class="exp-book-page exp-book-page-r"></div>' +
        '<div class="exp-book-leaf">' +
          '<div class="exp-book-leaf-in"><span class="exp-book-orns n' + stars + '">' + orns + '</span></div>' +
          '<div class="exp-book-leaf-out"><span class="exp-book-title">GUIDE</span><span class="exp-book-sub">OC LIGHT &amp; MAGIC</span><span class="exp-book-ed">ÉDITION 2026</span></div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);
    /* t1143: put the book on the star (clamped inside the viewport). No
       anchor — checkout ceremony, tier taps — keeps the centred default. */
    if (anchorCx !== null) {
      var bk = ov.querySelector(".exp-book");
      if (bk) {
        var bw = bk.offsetWidth || 0, bh = bk.offsetHeight || 0;
        var vw = window.innerWidth || document.documentElement.clientWidth || bw;
        var vh = window.innerHeight || document.documentElement.clientHeight || bh;
        if (bw > 0 && bh > 0) {
          var cx = Math.max(bw / 2 + 8, Math.min(vw - bw / 2 - 8, anchorCx));
          var cy = Math.max(bh / 2 + 8, Math.min(vh - bh / 2 - 8, anchorCy));
          bk.style.position = "absolute";
          bk.style.left = cx + "px";
          bk.style.top = cy + "px";
          bk.style.marginLeft = (-bw / 2) + "px";
          bk.style.marginTop = (-bh / 2) + "px";
        }
      }
    }
    root.classList.add("exp-book-open");
    var done = false, timers = [];
    function finish() {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      window.removeEventListener("keydown", onKey, true);
      window.__oclmStarBookPlaying = false;
      window.__oclmStarBookFinish = null;
      lockBody.style.position = lockPos;
      lockBody.style.top = lockTop;
      lockBody.style.width = lockW;
      /* t1065b: force layout before restoring the scroll, so scrollTo sees the
         document's real scrollable height (while the body was fixed the page
         had no scrollable overflow and the offset clamps to 0). */
      void lockBody.offsetHeight;
      /* t1135: html{scroll-behavior:smooth} makes this restore animate from the
         top down to the tier. Force instant so open/close stays in place. */
      try { window.scrollTo({ top: lockY, behavior: 'instant' }); } catch (e) { try { window.scrollTo(0, lockY); } catch (e2) {} }
      root.classList.remove("exp-book-open");
      if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
      var cb = onDone;
      if (typeof cb === "function") cb();
      window.__oclmBookLockY = 0;
      if (typeof cb !== "function" && lockY > 0) {
        /* Plain close with no handoff: re-assert the restore on the next
           frame in case the immediate scrollTo was clamped. */
        requestAnimationFrame(function () {
          try { if (window.scrollY === 0) window.scrollTo({ top: lockY, behavior: 'instant' }); } catch (e) {}
        });
      }
    }
    window.__oclmStarBookFinish = finish;
    function onKey(e) { if (e.key === "Escape") { e.preventDefault(); finish(); } }
    ov.addEventListener("click", finish);
    window.addEventListener("keydown", onKey, true);
    void ov.offsetWidth;
    ov.classList.add("is-in");
    timers.push(setTimeout(function () { ov.classList.add("is-closing"); }, 640));
    timers.push(setTimeout(finish, 1600));
  };

  /* ---------- 1. The guide closes on their card, then we go ---------- */
  if (EXPERIENCE.bookClose) safe("bookClose", function () {
    var ov = null, going = false;
    function cleanup() { if (ov && ov.parentNode) ov.parentNode.removeChild(ov); ov = null; going = false; root.classList.remove("exp-book-open"); }
    window.addEventListener("pageshow", function (e) { if (e.persisted) cleanup(); });
    function tierN() { /* rosettes on the opening page = package tier picked (1 Stop, 2 Detour, 3 Journey) */
      var i = document.querySelector('input[name="package"]:checked'), v = i ? i.value : "";
      return /Journey/i.test(v) ? 3 : /Detour/i.test(v) ? 2 : 1;
    }
    function play(link, ev) {
      var href = link.href, t0 = performance.now();
      var done = false, timers = [];
      function go() {
        if (done) return;
        done = true;
        timers.forEach(clearTimeout);
        window.removeEventListener("keydown", onKey, true);
        window.__oclmLastNav = { href: href, at: Math.round(performance.now() - t0) }; /* for QA: ms from click to navigate */
        try { location.assign(href); } catch (_) { location.href = href; }
        setTimeout(cleanup, 4000);                              /* slow destination: give the page back after 4s */
      }
      function onKey(e) { if (e.key === "Escape") { e.preventDefault(); go(); } }
      try {
        timers.push(setTimeout(go, 2500));                    // hard ceiling: never hold navigation longer
        ov = document.createElement("div");
        ov.className = "exp-book-ov";
        ov.setAttribute("role", "dialog");
        ov.setAttribute("aria-label", "Closing the guide.");
        ov.innerHTML =
          '<div class="exp-book">' +
            '<div class="exp-book-board"></div>' +
            '<div class="exp-book-page exp-book-page-r"><div class="exp-book-pressed"></div></div>' +
            '<div class="exp-book-leaf">' +
              '<div class="exp-book-leaf-in"><span class="exp-book-orns n' + tierN() + '">' + new Array(tierN() + 1).join('<span class="exp-book-orn"></span>') + '</span></div>' +
              '<div class="exp-book-leaf-out"><span class="exp-book-title">GUIDE</span><span class="exp-book-sub">OC LIGHT &amp; MAGIC</span><span class="exp-book-ed">ÉDITION 2026</span></div>' +
            '</div>' +
          '</div>';
        document.body.appendChild(ov);
        root.classList.add("exp-book-open");
        var pressed = ov.querySelector(".exp-book-pressed");
        /* t1075: no stamped card on the book page — the book closes clean,
           then navigates to the Stripe / booking link. */
        ov.addEventListener("click", go);
        window.addEventListener("keydown", onKey, true);
        void ov.offsetWidth;
        ov.classList.add("is-in");                              // 0ms: open book fades up
        timers.push(setTimeout(function () { ov.classList.add("is-pressed"); }, 200));  // card slides in as a pressed page
        timers.push(setTimeout(function () { ov.classList.add("is-closing"); }, 640));  // the cover swings shut (~800ms)
        timers.push(setTimeout(go, 1600));
      } catch (err) {
        console.warn("[experience] bookClose failed, navigating", err);
        go();
      }
    }
    ["buy-now", "book-call"].forEach(function (id) {
      var link = document.getElementById(id);
      if (!link) return;
      link.addEventListener("click", function (ev) {
        if (going || ev.defaultPrevented) return;
        if (link.getAttribute("aria-disabled") === "true" || link.classList.contains("is-disabled")) return;
        /* new tab / window / download / middle click and target=_blank keep their native behavior */
        if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        if ((link.getAttribute("target") || "").toLowerCase() === "_blank") {
          /* t968: Book a call opens Cal.com in a new tab; play the book ceremony here, do not block the tab. */
          if (typeof window.__oclmPlayBookCeremony === "function") window.__oclmPlayBookCeremony();
          return;
        }
        if (reduce) return;                                     // reduced motion: go straight there
        ev.preventDefault();
        going = true;
        play(link, ev);
      });
    });
  });
})();
