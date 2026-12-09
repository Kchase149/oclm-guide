/*
 * Contact: tap-to-choose chips + gated "Buy Now" and "Book my call" (same progress lock).
 * Trade / Package / Timeline required to unlock both CTAs. Trade "Other" reveals a text box (also required).
 *
 * Unlock experience — three switchable styles (UNLOCK_STYLE below, or ?celebrate=… on the URL):
 *   "inspection" (default): an "Inspector's Notes" card by the CTA stack writes each pick in ink as it is
 *       chosen (Trade / Package / Timeline, Other text included). When the third line is written: a 250ms
 *       pause, the inspector's rosette seal ("INSPECTED · OC LIGHT AND MAGIC" + today's date) presses onto
 *       the card (1.25 → 0.96 → 1, ink halo, paper dent, 2–3px thud), then the red ink flows into Buy Now
 *       and Book my call (+120ms), the two rosettes beside "or" ink in black, "Inspection complete.
 *       Choose your next step." appears and focus moves to Buy Now (pointer picks only).
 *       Deselecting fades the line, lifts the seal, re-grays both.
 *       Plussing: a red rosette tick appears beside each group heading once that group is picked, and the
 *       card lifts on a soft paper shadow while a line is being written.
 *   "stamp"  : commit 74decdd — rosette + "Cleared." press-stamp (git tag unlock-stamp-74decdd).
 *   "legacy" : commit 52bc58d — "Both doors are open." + paper confetti (git tag unlock-legacy-52bc58d).
 * Full code rollback to either: git checkout <tag> -- js/form.js styles.css index.html intro-preview.html
 * Every load starts blank: no chip picked, empty card, gray buttons (browser form restoration on
 *   refresh / back-forward used to re-check old picks — see clearPicks()).
 * Exception — back from checkout: just before Buy Now / Book my call leave in this tab, the picks and the
 *   visitor's place are saved in sessionStorage ("oclm-return"). Coming back with the browser's Back button
 *   (the index.html gate decides, and skips the book intro) restores the picks instantly (sealed, no ink or
 *   stamp animation) and the scroll spot. Reloads and normal visits clear it and start blank as before.
 * Layout: every unlock element keeps reserved space (visibility/opacity/clip-path/transform) — no jiggle.
 * prefers-reduced-motion: final states appear instantly in every style.
 * Tap a selected chip again to clear it. Book opens Cal.com with notes= + trade=/package=/timeline=.
 * t835: application pricing. Buy Now is hidden; every package goes to Book a Call (Cal.com).
 *   client_reference_id=<trade>-<timeline> so each payment shows the buyer's picks in Stripe.
 * Also: footer year, smooth scroll for "Request a quote" → contact (no sticky hash).
 */
(function () {
  "use strict";
  // Unlock style: "inspection" (default) | "stamp" (74decdd Cleared.) | "legacy" (52bc58d confetti)
  // Override anytime with ?celebrate=inspection | ?celebrate=stamp | ?celebrate=legacy on the URL.
  var UNLOCK_STYLE = "inspection";
  try {
    var _celeb = new URLSearchParams(location.search).get("celebrate");
    if (_celeb === "inspection" || _celeb === "legacy" || _celeb === "stamp") UNLOCK_STYLE = _celeb;
  } catch (_) {}
  var CAL_URL = "https://cal.com/data-story/oc-light-and-magic";
  var STRIPE_LINKS = {}; /* t835: application pricing, no checkout links */
  /* Rush-included checkouts (package + Rush Delivery $500 in one payment). */
  var RUSH_LINKS = {};
  /* Buy Now href while locked: never a live checkout. */
  var STRIPE_BUY_URL = "#book-form";

  var yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());


  // Manual scroll restoration: browser "auto" often lands mid-page / at contact on refresh,
  // which skips the closed-book intro. Pair with the head gate + intro.js boot reset.
  try { if ("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch (_) {}

  // Leftover #contact / #contact-h (from older Request a quote links) — drop it and
  // start at the top so the book intro can run; refresh must not stay pinned at contact.
  // Also pin top whenever the intro gate is on (restored scroll without a hash).
  (function () {
    function clearContactHash() {
      if (!/^#contact(-h)?$/i.test(location.hash)) return;
      try { history.replaceState(null, "", location.pathname + location.search); } catch (_) {}
    }
    function pinIntroTop() {
      clearContactHash();
      if (window.__oclmReturn) return; /* back from checkout: keep their place (the book stays above it) */
      if (document.documentElement.classList.contains("intro-on")) {
        window.scrollTo(0, 0);
      }
    }
    clearContactHash();
    pinIntroTop();
    window.addEventListener("pageshow", function (ev) {
      // bfcache restore: re-pin so back/forward does not dump the visitor mid-scrub.
      // (Not when coming back from checkout: the visitor goes back to the contact section, see restoreReturn.)
      if (ev.persisted && !window.__oclmReturn) pinIntroTop();
    });
  })();



  document.querySelectorAll('a[href="#contact-h"], a[href="#contact"][data-request="inquiry"]').forEach(function (a) {
    a.setAttribute("href", "#contact-h");
    a.addEventListener("click", function (e) {
      var target = document.getElementById("contact-h");
      if (!target) return;
      e.preventDefault();
      // Scroll to contact without leaving #contact-h in the URL — a sticky hash
      // skips the book intro on refresh and traps the viewport at contact.
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      try { target.focus({ preventScroll: true }); } catch (_) {}
      if (history.replaceState) {
        history.replaceState(null, "", location.pathname + location.search);
      } else if (location.hash) {
        location.hash = "";
      }
    });
  });

  var form = document.getElementById("book-form");
  var bookLink = document.getElementById("book-call");
  var buyLink = document.getElementById("buy-now");
  if (!form) return;

  var GROUPS = [["trade", "Industry"], ["package", "Package"], ["timeline", "Timeline"]];
  var otherWrap = document.getElementById("trade-other-wrap");
  var otherInput = document.getElementById("trade-other");

  function picked(name) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : "";
  }

  function isStopPkg() {
    return /Worth the Stop/.test(picked("package") || "");
  }
  function customFilmOn() {
    var a = document.getElementById("addon-custom-film");
    return !!(isStopPkg() && a && a.checked);
  }
  function packageHasSeo() {
    return /Worth the (Stop|Detour|Journey)/.test(picked("package") || "");
  }
  function seoLabel() {
    return "Ongoing Local SEO + AEO";
  }
  function packageLabel() {
    var p = picked("package") || "";
    if (customFilmOn()) return "Worth the Stop + Custom Film · $20,000 USD + $1,500 USD/mo";
    return p;
  }
  function syncAddon() {
    var wrap = document.getElementById("addon-wrap");
    var a = document.getElementById("addon-custom-film");
    if (!wrap) return;
    var on = isStopPkg();
    wrap.hidden = !on;
    if (!on && a) a.checked = false;
  }


  function otherText() {
    return otherInput ? otherInput.value.replace(/^\s+|\s+$/g, "") : "";
  }

  function tradeValue() {
    var t = picked("trade");
    if (t === "Other") return otherText();
    return t;
  }

  function syncOther() {
    if (!otherWrap || !otherInput) return;
    var show = picked("trade") === "Other";
    var wasOpen = otherWrap.classList.contains("is-open");
    otherWrap.classList.toggle("is-open", show);
    otherWrap.setAttribute("aria-hidden", show ? "false" : "true");
    if (!show) {
      otherInput.value = "";
      otherInput.removeAttribute("aria-invalid");
      otherInput.setAttribute("tabindex", "-1");
    } else {
      otherInput.removeAttribute("tabindex");
      if (!wasOpen) {
        try { otherInput.focus({ preventScroll: true }); } catch (_) {
          try { otherInput.focus(); } catch (__) {}
        }
      }
    }
  }

  function complete() {
    if (!picked("package") || !picked("timeline")) return false;
    var t = picked("trade");
    if (!t) return false;
    if (t === "Other") return !!otherText();
    return true;
  }

  /** How many of the three chip groups are satisfied (Other needs text). */
  function progressCount() {
    var n = 0;
    var t = picked("trade");
    if (t && (t !== "Other" || otherText())) n++;
    if (picked("package")) n++;
    if (picked("timeline")) n++;
    return n;
  }

  function buildUrl() {
    var params = [], notes = [];
    var trade = tradeValue();
    var pkg = picked("package");
    var tl = picked("timeline");
    if (trade) { notes.push("Industry: " + trade); params.push(["trade", trade]); }
    if (picked("trade") === "Other" && trade) params.push(["trade_other", trade]);
    if (pkg) { notes.push("Package: " + packageLabel()); params.push(["package", packageLabel()]); }
    if (packageHasSeo()) { notes.push("Included: " + seoLabel()); params.push(["addon_seo", seoLabel()]); }
    if (tl) { notes.push("Timeline: " + tl); params.push(["timeline", tl]); }
    if (rushOn()) { notes.push("Rush Delivery: yes (+$500 USD)"); params.push(["rush", "yes"]); }
    if (notes.length) params.unshift(["notes", notes.join(" · ")]);
    if (!params.length) return CAL_URL;
    return CAL_URL + "?" + params.map(function (p) {
      return p[0] + "=" + encodeURIComponent(p[1]);
    }).join("&");
  }

  /** Stripe client_reference_id allows letters, digits, "_" and "-" only (max 200). */
  function refPart(s) {
    return String(s || "").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  }

  function syncJourney() {
    var j = true, box = document.getElementById("buy-now"), or = document.querySelector(".cta-or:not(.t866-dep-or)");
    [box && box.parentNode, or].forEach(function (e) {
      if (!e) return;
      e.style.visibility = j ? "hidden" : ""; e.style.pointerEvents = j ? "none" : "";
      if (j) e.setAttribute("aria-hidden", "true"); else if (e === or) e.setAttribute("aria-hidden", "true"); else e.removeAttribute("aria-hidden");
    });
    /* t875: the Reserve / Book a Call "or" must stay visible; do not inherit the hidden Buy Now treatment */
    var depOr = document.querySelector(".cta-or.t866-dep-or");
    if (depOr) { depOr.style.visibility = ""; depOr.style.pointerEvents = ""; }
    if (box) box.tabIndex = j ? -1 : 0;
  }

  /* Rush is for Stop and Detour only: hide and clear it while Journey (the film) is picked. */
  function syncRush() {
    var w = document.getElementById("rush-wrap"), r = document.getElementById("rush");
    var off = /Journey|Tesla Energy/.test(picked("package") || "");
    if (w) w.classList.toggle("is-off", off);
    if (r) { r.disabled = off; if (off) r.checked = false; }
  }
  function rushOn() { syncRush(); var r = document.getElementById("rush"); return !!(r && r.checked); }
  /* Remember the Rush pick so thanks.html can show the Rush Delivery payment button after checkout. */
  /* "included" = Rush was paid inside the package checkout, so thanks.html hides the separate Rush button. */
  function saveRush() { try { if (rushOn()) localStorage.setItem("nylm_rush", RUSH_LINKS[picked("package")] ? "included" : "1"); else localStorage.removeItem("nylm_rush"); localStorage.setItem("nylm_rush_pkg", /Detour/i.test(picked("package") || "") ? "journey" : "stop"); } catch (_) {} }

  function buildBuyUrl() {
    syncJourney();
    saveRush();
    var link = (rushOn() && RUSH_LINKS[picked("package")]) || STRIPE_LINKS[picked("package")];
    if (!link) return picked("package") ? buildUrl() : STRIPE_BUY_URL; /* fallback: no package link → book a call */
    var ref = [refPart(tradeValue()), refPart(picked("timeline")), rushOn() ? "rush" : ""].filter(Boolean).join("-").slice(0, 200);
    /* No email field in this form, so no prefilled_email. */
    return ref ? link + "?client_reference_id=" + encodeURIComponent(ref) : link;
  }

  var hint = document.getElementById("book-hint");
  var unlockLine = document.getElementById("unlock-line");
  var clearedStamp = document.getElementById("cleared-stamp");
  var confettiLayer = document.getElementById("cta-confetti");
  var contactSec = document.getElementById("contact");
  var ctaOr = contactSec ? contactSec.querySelector(".cta-or") : document.querySelector(".cta-or");
  var wasComplete = false;
  var unlockHintTimer = null;
  var confettiTimer = null;
  var reduceMotion = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  var isLegacyUnlock = UNLOCK_STYLE === "legacy";

  /* ---------- Inspection unlock (default) ---------- */
  var INK_MS = 560, PAUSE_MS = 250, STAMP_MS = 560, FLOW_GAP_MS = 120, TYPE_SETTLE_MS = 900;
  var inspRoot = document.getElementById("inspect");
  if (UNLOCK_STYLE === "inspection" && !inspRoot) UNLOCK_STYLE = "stamp"; /* markup missing → safe fallback */
  var isInspection = UNLOCK_STYLE === "inspection";
  if (contactSec) contactSec.setAttribute("data-unlock", UNLOCK_STYLE);
  var usedPointer = false; /* move focus to Buy Now only after a pointer pick (never mid-arrow-key / typing) */
  document.addEventListener("pointerdown", function () { usedPointer = true; }, true);
  document.addEventListener("keydown", function () { usedPointer = false; }, true);
  var insp = !isInspection ? null : {
    root: inspRoot,
    card: document.getElementById("inspect-card"),
    sr: document.getElementById("inspect-sr"),
    liftTimer: null,
    ink: {
      trade: document.getElementById("ink-trade"),
      "package": document.getElementById("ink-package"),
      timeline: document.getElementById("ink-timeline"),
      rush: document.getElementById("ink-rush"),
      seo: document.getElementById("ink-seo")
    },
    vals: { trade: "", "package": "", timeline: "", rush: "", seo: "" },
    lineTimers: {},
    seq: [],
    phase: "open",        /* open → pending (lines done, seal about to fall) → sealed */
    stamped: false,
    released: { buy: false, book: false }
  };
  /* Visible line ("Inspection complete. Choose your next step.") is static markup so its height is always
     reserved; screen readers get this announcement when the seal lands. */
  var SR_SEALED = "Inspector's seal applied. Inspection complete. Next step: Book a Call.";
  if (insp) {
    var dateEl = document.getElementById("inspect-date");
    if (dateEl) {
      var MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      var today = new Date();
      dateEl.textContent = MON[today.getMonth()] + " " + today.getDate() + ", " + today.getFullYear();
    }
  }

  /** Long picks shrink (to 78% at most) instead of wrapping, so each line keeps its reserved height. */
  function fitInk(el) {
    el.style.fontSize = "";
    var box = el.parentNode;
    if (!box) return;
    var avail = box.clientWidth;
    /* t1144: the Included row carries the Pearl badge beside the text — reserve
       its width (+ the flex gap) or fitInk sizes the text to the full line and
       pushes the badge off the card, where it can't be seen. */
    var badge = box.querySelector ? box.querySelector('.ink-seo-pearl') : null;
    if (badge) avail -= (badge.offsetWidth || 20) + 6;
    if (!avail || el.scrollWidth <= avail - 2) return;
    var base = parseFloat(getComputedStyle(el).fontSize) || 17;
    var k = Math.max(0.78, (avail - 4) / el.scrollWidth);
    for (var i = 0; i < 8; i++) {
      el.style.fontSize = (base * k).toFixed(2) + "px";
      if (el.scrollWidth <= avail - 2 || k <= 0.78) break;
      k = Math.max(0.78, k - 0.03);
    }
  }

  /** Plussing: the card rises a hair on a softer, deeper paper shadow while the pen is moving. */
  function liftCard() {
    if (!insp.card || reduceMotion) return;
    insp.card.classList.add("is-writing");
    clearTimeout(insp.liftTimer);
    insp.liftTimer = setTimeout(function () { insp.card.classList.remove("is-writing"); }, 720);
  }

  function inkWrite(el) {
    liftCard();
    el.style.transition = "none";
    el.classList.remove("is-written");
    void el.offsetWidth;
    el.style.transition = "";
    el.classList.add("is-written");
  }

  /** Write (or rewrite / erase) one line of the inspector's notes with the visitor's own pick. */
  function writeLine(key, value, typing) {
    var el = insp.ink[key];
    if (!el) return;
    var had = insp.vals[key];
    if (had === value) return;
    insp.vals[key] = value;
    clearTimeout(insp.lineTimers[key]);
    if (!value) {
      el.classList.remove("is-written");
      insp.lineTimers[key] = setTimeout(function () {
        if (!insp.vals[key]) { el.textContent = ""; el.style.fontSize = ""; }
      }, reduceMotion ? 0 : 240);
      return;
    }
    if (reduceMotion) {
      el.textContent = value; fitInk(el); el.classList.add("is-written");
      return;
    }
    if (had && typing && el.classList.contains("is-written")) {
      el.textContent = value; fitInk(el); /* Other text: keep writing along as they type */
      return;
    }
    if (had && el.classList.contains("is-written")) {
      el.classList.remove("is-written"); /* old word fades, new one is written in its place */
      insp.lineTimers[key] = setTimeout(function () {
        el.textContent = insp.vals[key]; fitInk(el); inkWrite(el);
      }, 200);
      return;
    }
    el.textContent = value; fitInk(el); inkWrite(el);
  }

  function inspGate(ok, prog) {
    var held = ok ? 2 : prog; /* the last third of red waits for the seal */
    var buyOpen = ok && insp.released.buy, bookOpen = ok && insp.released.book;
    gateLink(buyLink, buyOpen, buyOpen ? 3 : held, buildBuyUrl(), STRIPE_BUY_URL);
    gateLink(bookLink, bookOpen, bookOpen ? 3 : held, buildUrl(), CAL_URL);
  }

  function clearSeq() {
    insp.seq.forEach(clearTimeout);
    insp.seq = [];
  }
  function later(fn, ms) { insp.seq.push(setTimeout(fn, ms)); }

  function setNext(show) {
    if (insp.sr) insp.sr.textContent = show ? SR_SEALED : "";
  }

  function scheduleStamp(delay) {
    clearSeq();
    insp.phase = "pending";
    later(dropStamp, delay);
  }

  function dropStamp() {
    /* t1075: stamp removed — the seal no longer presses onto the card.
       Mark it stamped (so the flow does not retry) and release the links. */
    insp.stamped = true;
    later(releaseInk, STAMP_MS + 40);
  }

  function releaseLink(which, link) {
    insp.released[which] = true;
    inspGate(complete(), progressCount());
    /* no button settle/press animation at unlock: the red fill just finishes */
  }

  function releaseInk() {
    insp.phase = "sealed";
    insp.root.classList.add("is-sealed");
    setNext(true);
    if (contactSec) contactSec.classList.add("is-cta-unlocked");
    if (hint) {
      hint.classList.add("is-unlock-fade");
      if (unlockHintTimer) clearTimeout(unlockHintTimer);
      unlockHintTimer = setTimeout(function () { unlockHintTimer = null; setHintMet(true); }, 620);
    }
    releaseLink("buy", buyLink);
    if (ctaOr) ctaOr.classList.add("is-inked");
    later(function () { releaseLink("book", bookLink); }, FLOW_GAP_MS);
    if (usedPointer && buyLink && document.activeElement !== otherInput) {
      try { (bookLink || buyLink).focus({ preventScroll: true }); } catch (_) {}
    }
  }

  function sealInstant() {
    clearSeq();
    insp.stamped = true;
    insp.phase = "sealed";
    insp.released.buy = insp.released.book = true;
    insp.root.classList.remove("is-lifting", "is-stamping");
    insp.root.classList.add("is-stamped", "is-sealed");
    setNext(true);
    if (contactSec) contactSec.classList.add("is-cta-unlocked");
    if (ctaOr) ctaOr.classList.add("is-inked");
    setHintMet(true);
    inspGate(true, 3);
  }

  function unseal() {
    clearSeq();
    var r = insp.root, wasDown = insp.stamped;
    insp.stamped = false;
    insp.phase = "open";
    insp.released.buy = insp.released.book = false;
    r.classList.remove("is-stamping", "is-stamped", "is-sealed");
    if (wasDown && !reduceMotion) {
      r.classList.remove("is-lifting");
      void r.offsetWidth;
      r.classList.add("is-lifting");
      later(function () { r.classList.remove("is-lifting"); }, 320);
    }
    setNext(false);
    if (ctaOr) ctaOr.classList.remove("is-inked");
    [buyLink, bookLink].forEach(function (el) { if (el) el.classList.remove("is-ink-settle"); });
    clearUnlockEffects();
  }

  /** If the card or buttons are off-screen when the set completes, bring the whole moment into view. */
  function bringIntoView() {
    if (document.activeElement === otherInput) return;
    var last = bookLink || buyLink;
    if (!insp.root || !last) return;
    var top = insp.root.getBoundingClientRect().top;
    var bottom = last.getBoundingClientRect().bottom;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    if (top >= 8 && bottom <= vh - 8) return;
    var span = bottom - top;
    var delta = span + 32 <= vh ? top - (vh - span) / 2 : top - 16;
    try { window.scrollBy({ top: delta, left: 0, behavior: reduceMotion ? "auto" : "smooth" }); }
    catch (_) { window.scrollBy(0, delta); }
  }

  function syncInspection(ok, prog, justUnlocked, typing) {
    writeLine("trade", tradeValue(), typing);
    writeLine("package", packageLabel(), false);
    var ar = document.getElementById("ink-anticipate-row");
    if (ar) ar.hidden = !picked("package");
    writeLine("timeline", picked("timeline"), false);
    var rr = document.getElementById("ink-rush-row");
    if (rr) rr.hidden = !rushOn();
    writeLine("rush", rushOn() ? "Yes, +$500 USD" : "", false);
    var sr = document.getElementById("ink-seo-row");
    if (sr) sr.hidden = !packageHasSeo();
    writeLine("seo", seoLabel(), false);
    if (!ok) {
      if (insp.phase !== "open" || insp.stamped) unseal();
      inspGate(false, prog);
      setHintMet(false);
      return;
    }
    if (justUnlocked) {
      if (reduceMotion) { sealInstant(); return; }
      inspGate(true, prog);
      /* anticipation: let the third line finish writing, hold a beat, then the seal falls */
      scheduleStamp(typing ? TYPE_SETTLE_MS : INK_MS + PAUSE_MS);
      bringIntoView();
      return;
    }
    /* still typing the Other trade before the seal fell: wait for them to finish */
    if (insp.phase === "pending" && !insp.stamped && typing) scheduleStamp(TYPE_SETTLE_MS);
    inspGate(true, prog);
  }

  if (insp) {
    var fitTimer = null;
    window.addEventListener("resize", function () {
      clearTimeout(fitTimer);
      fitTimer = setTimeout(function () {
        ["trade", "package", "timeline"].forEach(function (k) {
          if (insp.vals[k] && insp.ink[k]) fitInk(insp.ink[k]);
        });
      }, 150);
    });
  }

  function setHintMet(met) {
    if (!hint) return;
    if (met) {
      hint.classList.add("is-met");
      hint.setAttribute("aria-hidden", "true");
    } else {
      hint.classList.remove("is-met", "is-unlock-fade");
      hint.setAttribute("aria-hidden", "false");
    }
  }

  function setUnlockLine(show) {
    if (!unlockLine) return;
    unlockLine.classList.toggle("is-shown", !!show);
    unlockLine.setAttribute("aria-hidden", show ? "false" : "true");
  }

  function setClearedStamp(show) {
    if (!clearedStamp) return;
    clearedStamp.classList.toggle("is-shown", !!show);
    clearedStamp.setAttribute("aria-hidden", show ? "false" : "true");
  }

  function clearConfetti() {
    if (confettiTimer) {
      clearTimeout(confettiTimer);
      confettiTimer = null;
    }
    if (confettiLayer) {
      confettiLayer.classList.remove("is-bursting");
      confettiLayer.innerHTML = "";
    }
  }

  function burstPaperConfetti() {
    if (!confettiLayer || reduceMotion) return;
    clearConfetti();
    var kinds = ["parchment", "tick", "dot", "parchment", "tick"];
    var n = 12 + Math.floor(Math.random() * 13); /* 12–24 */
    var i, piece, kind;
    for (i = 0; i < n; i++) {
      piece = document.createElement("span");
      kind = kinds[i % kinds.length];
      piece.className = "confetti-piece confetti-" + kind;
      piece.style.left = (8 + Math.random() * 84).toFixed(2) + "%";
      piece.style.setProperty("--delay", (Math.random() * 0.28).toFixed(3) + "s");
      piece.style.setProperty("--drift", (Math.random() * 56 - 28).toFixed(1) + "px");
      piece.style.setProperty("--spin", (Math.random() * 220 - 110).toFixed(0) + "deg");
      piece.style.setProperty("--dur", (1.15 + Math.random() * 0.55).toFixed(2) + "s");
      confettiLayer.appendChild(piece);
    }
    confettiLayer.classList.add("is-bursting");
    confettiTimer = setTimeout(function () {
      confettiTimer = null;
      confettiLayer.classList.remove("is-bursting");
      confettiLayer.innerHTML = "";
    }, 1900);
  }

  function clearUnlockEffects() {
    if (unlockHintTimer) {
      clearTimeout(unlockHintTimer);
      unlockHintTimer = null;
    }
    clearConfetti();
    if (contactSec) contactSec.classList.remove("is-cta-unlocked", "is-cta-unlocking");
    if (ctaOr) ctaOr.classList.remove("is-stamping");
    [buyLink, bookLink].forEach(function (el) {
      if (el) el.classList.remove("is-unlock-settle");
    });
    if (hint) hint.classList.remove("is-unlock-fade");
    setUnlockLine(false);
    setClearedStamp(false);
    if (clearedStamp) clearedStamp.classList.remove("is-pressing");
  }

  function playUnlockCelebrate() {
    if (contactSec) {
      contactSec.classList.add("is-cta-unlocked", "is-cta-unlocking");
    }
    if (isLegacyUnlock) {
      setClearedStamp(false);
      setUnlockLine(true);
    } else {
      setUnlockLine(false);
      setClearedStamp(true);
    }
    /* Reduced motion: instant unlocked state at the CTA stack; skip confetti / press motion. */
    if (reduceMotion) {
      if (clearedStamp) clearedStamp.classList.remove("is-pressing");
      setHintMet(true);
      if (hint) hint.classList.remove("is-unlock-fade");
      if (contactSec) contactSec.classList.remove("is-cta-unlocking");
      return;
    }
    /* Legacy only: parchment/red paper confetti over the stack. */
    if (isLegacyUnlock) burstPaperConfetti();
    else clearConfetti();
    if (ctaOr) {
      ctaOr.classList.remove("is-stamping");
      void ctaOr.offsetWidth;
      ctaOr.classList.add("is-stamping");
    }
    /* Stamp mode: rubber-stamp press on Cleared. (scale 1.2→0.95→1 + slight rotate). */
    if (!isLegacyUnlock && clearedStamp) {
      clearedStamp.classList.remove("is-pressing");
      void clearedStamp.offsetWidth;
      clearedStamp.classList.add("is-pressing");
    }
    if (hint) {
      hint.classList.add("is-unlock-fade");
      if (unlockHintTimer) clearTimeout(unlockHintTimer);
      unlockHintTimer = setTimeout(function () {
        unlockHintTimer = null;
        setHintMet(true);
        if (contactSec) contactSec.classList.remove("is-cta-unlocking");
      }, 620);
    } else if (contactSec) {
      contactSec.classList.remove("is-cta-unlocking");
    }
  }

  /* Plussing: a small rosette tick beside each group heading once that group is satisfied. */
  var groupTicks = GROUPS.map(function (g) {
    var inp = form.querySelector('input[name="' + g[0] + '"]');
    var fs = inp && inp.closest("fieldset");
    return { key: g[0], el: fs ? fs.querySelector(".group-tick") : null };
  });
  function syncTicks() {
    var t = picked("trade");
    var done = { trade: !!t && (t !== "Other" || !!otherText()), "package": !!picked("package"), timeline: !!picked("timeline") };
    groupTicks.forEach(function (g) { if (g.el) g.el.classList.toggle("is-on", !!done[g.key]); });
  }

  /* Every load starts blank. Firefox and Safari restore checked radios (and the Other text) on refresh and on
     back/forward; that is what showed HVAC + Worth the Stop pre-picked and pre-filled the notes card.
     No picks are stored anywhere (no localStorage/sessionStorage); we simply clear what the browser restored. */
  var touched = false;
  function clearPicks() {
    try { form.reset(); } catch (_) {}
    form.querySelectorAll('input[type="radio"], input[type="checkbox"]').forEach(function (i) { i.checked = false; i.dataset.was = ""; });
    if (otherInput) otherInput.value = "";
  }
  function freshStart() {
    clearPicks();
    var rm = reduceMotion;
    reduceMotion = true; /* snap back to blank, no erase / lift animation */
    try { sync(); } finally { reduceMotion = rm; }
  }

  function gateLink(link, open, prog, hrefWhenOk, hrefWhenLocked) {
    if (!link) return;
    link.href = open ? hrefWhenOk : hrefWhenLocked;
    link.setAttribute("data-progress", String(prog));
    link.classList.toggle("is-disabled", !open);
    link.setAttribute("aria-disabled", open ? "false" : "true");
    if (open) link.removeAttribute("tabindex");
    else link.setAttribute("tabindex", "-1");
  }

  function sync(ev) {
    syncOther();
    syncAddon();
    var ok = complete();
    var prog = progressCount();
    var justUnlocked = ok && !wasComplete;
    syncTicks();
    if (insp) {
      var typing = !!(ev && ev.type === "input" && ev.target === otherInput);
      syncInspection(ok, prog, justUnlocked, typing);
      if (otherInput && picked("trade") === "Other") {
        otherInput.setAttribute("aria-invalid", otherText() ? "false" : "true");
      }
      wasComplete = ok;
      return;
    }
    gateLink(bookLink, ok, prog, buildUrl(), CAL_URL);
    gateLink(buyLink, ok, prog, buildBuyUrl(), STRIPE_BUY_URL);
    if (!ok) {
      clearUnlockEffects();
      setHintMet(false);
    } else if (justUnlocked) {
      playUnlockCelebrate();
    } else {
      /* already complete (chip tweak while unlocked): keep unlocked, no re-stamp */
      if (contactSec) contactSec.classList.add("is-cta-unlocked");
      if (isLegacyUnlock) {
        setUnlockLine(true);
        setClearedStamp(false);
      } else {
        setUnlockLine(false);
        setClearedStamp(true);
      }
      if (hint && !hint.classList.contains("is-unlock-fade")) {
        setHintMet(true);
      }
    }
    if (otherInput && picked("trade") === "Other") {
      otherInput.setAttribute("aria-invalid", otherText() ? "false" : "true");
    }
    wasComplete = ok;
  }

  form.addEventListener("pointerdown", function (e) {
    if (e.target.closest("#trade-other-wrap")) return;
    var chip = e.target.closest(".chip");
    if (!chip) return;
    var input = chip.querySelector("input");
    if (!input) return;
    input.dataset.was = input.checked ? "1" : "";
  });
  form.addEventListener("click", function (e) {
    if (e.target.closest("#trade-other-wrap")) return;
    var chip = e.target.closest(".chip");
    if (!chip) return;
    var input = chip.querySelector("input");
    if (!input) return;
    // Label clicks hit the span; toggle-off if this chip was already on at pointerdown.
    if (input.type === "radio" && input.dataset.was === "1") input.checked = false; /* checkboxes toggle natively */
    input.dataset.was = "";
    sync(e);
  });
  form.addEventListener("change", sync);
  if (otherInput) {
    otherInput.addEventListener("input", sync);
    otherInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") e.preventDefault();
    });
  }
  form.addEventListener("submit", function (e) { e.preventDefault(); });

  /* ---------- Back from checkout: remember the picks and the place, restore them on Back ---------- */
  var RETURN_KEY = "oclm-return";
  function snapshot(id) {
    var sec = (id && document.getElementById(id)) || contactSec;
    return {
      t: Date.now(), y: Math.round(window.scrollY),
      id: sec ? sec.id : "", rel: sec ? Math.round(sec.getBoundingClientRect().top) : 0, /* section top on screen */
      trade: picked("trade"), other: otherText(), "package": picked("package"), timeline: picked("timeline")
    };
  }
  function readReturn() {
    try { return JSON.parse(sessionStorage.getItem(RETURN_KEY) || "null"); } catch (_) { return null; }
  }
  function saveReturn(m) {
    try { sessionStorage.setItem(RETURN_KEY, JSON.stringify(m)); } catch (_) {}
  }
  /* keep the marker in step with where they are when the page goes away again (forward to checkout, back again) */
  window.addEventListener("pagehide", function () {
    var old = readReturn();
    if (!old) return;
    var m = snapshot(old.id);
    m.used = old.used;
    saveReturn(m);
  });
  /* Instant scroll that ignores html{scroll-behavior:smooth}. */
  function jumpTo(y) {
    var st = document.documentElement.style, prev = st.scrollBehavior;
    st.scrollBehavior = "auto";
    try { window.scrollTo(0, Math.max(0, Math.round(y))); } finally { st.scrollBehavior = prev; }
  }
  var retHold = null; /* keeps re-applying the restored spot while fonts/images settle, until the visitor scrolls */
  ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (t) {
    window.addEventListener(t, function () { retHold = null; }, { passive: true, capture: true });
  });
  function returnScroll() {
    var m = retHold;
    if (!m) return;
    var sec = m.id && document.getElementById(m.id);
    jumpTo(sec ? sec.getBoundingClientRect().top + window.scrollY - (m.rel || 0) : (m.y || 0));
  }
  function restoreReturn(m, keepPlace) {
    if (!m) return;
    clearPicks();
    ["trade", "package", "timeline"].forEach(function (k) {
      if (!m[k]) return;
      form.querySelectorAll('input[name="' + k + '"]').forEach(function (i) {
        if (i.value === m[k]) i.checked = true;
        /* Map a restored package to the current chip even if an older session used a different value string. */
        else if (k === "package" && i.value.indexOf("Worth the Stop") === 0 && String(m[k]).indexOf("Worth the Stop") === 0) { i.checked = true; }
        else if (k === "package" && i.value.indexOf("Worth the Detour") === 0 && String(m[k]).indexOf("Worth the Detour") === 0) { i.checked = true; }
      });
    });
    if (m.trade === "Other" && otherInput) {
      otherInput.value = m.other || "";
      if (otherWrap) otherWrap.classList.add("is-open"); /* already open: no focus jump into the text box */
    }
    /* final state at once: no ink writing, seal press or fades (transitions off for this one style flush) */
    var still = document.createElement("style");
    still.textContent = "#contact,#contact *{transition:none!important;animation:none!important}";
    document.head.appendChild(still);
    var rm = reduceMotion;
    reduceMotion = true;
    try { sync(); } finally { reduceMotion = rm; }
    if (contactSec) void contactSec.offsetWidth;
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (still.parentNode) still.parentNode.removeChild(still); }); });
    if (keepPlace === false) return;
    retHold = m;
    returnScroll();
    setTimeout(returnScroll, 0);
    try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(returnScroll); } catch (_) {}
    setTimeout(function () { retHold = null; }, 4000);
  }

  function onCtaClick(e) {
    /* also blocks the ~1s while the inspector's seal is still coming down (link still grayed) */
    if (!complete() || this.classList.contains("is-disabled")) { e.preventDefault(); e.stopPropagation(); return; }
    sync();
    /* leaving in this tab (new-tab clicks keep this page, so nothing to come back to) */
    if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey &&
        (this.getAttribute("target") || "").toLowerCase() !== "_blank" && /^https?:/i.test(this.href)) {
      var sec = this.closest("section[id]");
      saveReturn(snapshot(sec ? sec.id : ""));
    }
  }
  if (bookLink) bookLink.addEventListener("click", onCtaClick);
  if (buyLink) buyLink.addEventListener("click", onCtaClick);
  ["pointerdown", "keydown", "input", "change"].forEach(function (t) {
    form.addEventListener(t, function () { touched = true; }, true);
  });
  window.addEventListener("pageshow", function (ev) {
    if (!ev.persisted) return; /* back/forward cache restore */
    touched = false;
    if (window.__oclmReturn) restoreReturn(window.__oclmReturn); /* back from checkout: picks + place */
    else freshStart();
  });
  window.addEventListener("load", function () {
    /* late browser restoration, before the visitor has touched anything */
    if (touched) return;
    if (window.__oclmReturn) restoreReturn(window.__oclmReturn, !!retHold); /* re-place only if they have not scrolled */
    else freshStart();
  });
  clearPicks();
  sync();
  if (window.__oclmReturn) restoreReturn(window.__oclmReturn);
})();
