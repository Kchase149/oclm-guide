/* t863: Tesla installer pop-up (6s after the book, once per session) and the star-film lightbox. */
(function () {
  var root = document.documentElement, lastFocus = null, openEl = null, scrollLockY = 0;
  function lockScroll() {
    scrollLockY = window.scrollY || window.pageYOffset || 0;
    var b = document.body;
    b.style.position = 'fixed';
    b.style.top = '-' + scrollLockY + 'px';
    b.style.left = '0';
    b.style.right = '0';
    b.style.width = '100%';
    b.style.overflow = 'hidden';
    root.style.overflow = 'hidden';
    root.classList.add('t863-modal-open');
  }
  function unlockScroll() {
    var b = document.body;
    b.style.position = '';
    b.style.top = '';
    b.style.left = '';
    b.style.right = '';
    b.style.width = '';
    b.style.overflow = '';
    root.style.overflow = '';
    root.classList.remove('t863-modal-open');
    window.scrollTo(0, scrollLockY);
  }
  document.addEventListener('touchmove', function (e) {
    if (!openEl) return;
    var sc = e.target.closest && e.target.closest('.tesla-callout, .t863-lb-card');
    if (sc && sc.scrollHeight > sc.clientHeight + 1) return;
    e.preventDefault();
  }, { passive: false });
  function open(m) {
    if (openEl) close(openEl);
    lastFocus = document.activeElement; openEl = m;
    m.hidden = false; lockScroll();
    requestAnimationFrame(function () { m.classList.add('is-open'); var x = m.querySelector('.t863-x'); if (x) x.focus({ preventScroll: true }); });
  }
  function close(m) {
    m = m || openEl; if (!m) return;
    m.classList.remove('is-open'); m.hidden = true; openEl = null; unlockScroll();
    var v = m.querySelector('.film-lightbox video, video'); if (m.id === 'star-lightbox' && v) { try { v.pause(); } catch (e) {} v.removeAttribute('src'); try { v.load(); } catch (e) {} }
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} }
  }
  document.addEventListener('click', function (e) {
    var c = e.target.closest && e.target.closest('.t863-modal [data-close]');
    if (c) { e.preventDefault(); close(c.closest('.t863-modal')); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openEl) close(openEl); });

  /* star films */
  var lb = document.getElementById('star-lightbox');
  if (lb) {
    var lv = lb.querySelector('video');
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.star-watch'); if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      var n = b.querySelectorAll('.sw-icons i').length || (/star3/.test(b.getAttribute('data-film') || '') ? 3 : /star2/.test(b.getAttribute('data-film') || '') ? 2 : 1);
      var startFilm = function () {
        document.querySelectorAll('video').forEach(function (v) { if (v !== lv && !v.paused && !v.muted) v.pause(); });
        lv.poster = b.getAttribute('data-poster') || '';
        lv.src = b.getAttribute('data-film');
        lv.muted = false; lv.volume = 1;
        lb.setAttribute('aria-label', b.getAttribute('aria-label') || 'Star film');
        open(lb);
        var p = lv.play(); if (p && p.catch) p.catch(function () { lv.muted = true; lv.play().catch(function () {}); });
      };
      if (typeof window.__oclmPlayStarBook === 'function') window.__oclmPlayStarBook(n, startFilm);
      else startFilm();
    });
  }

  /* t1002 / t999: Tesla installer callout is inline in #jq-enter. Popup removed. */
  var tm = document.getElementById('tesla-installers');
  var KEY = 'oclm-tesla-shown';
  var seen = false; try { seen = sessionStorage.getItem(KEY) === '1'; } catch (e) {}
  if (false && tm && !seen) {
    var done = false;
    var locked = function () {
      return root.classList.contains('intro-lock') && root.classList.contains('intro-on') && !window.__jobsHandoff;
    };
    var showTesla = function () {
      if (done || openEl || locked()) return;
      done = true; try { sessionStorage.setItem(KEY, '1'); } catch (e) {}
      open(tm);
    };
    var journeySec = document.querySelector('section.tier[aria-labelledby="tier2"]');
    var teslaTarget = document.getElementById('tier2') || journeySec;
    if (teslaTarget && 'IntersectionObserver' in window) {
      var teslaIo = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          teslaIo.disconnect();
          showTesla();
        });
      }, { threshold: 0.4, rootMargin: '0px 0px -18% 0px' });
      teslaIo.observe(teslaTarget);
    }
    var bookForm = document.getElementById('book-form');
    if (bookForm) {
      bookForm.addEventListener('change', function () {
        var picked = bookForm.querySelector('input[name="package"]:checked');
        if (picked && /Journey/.test(picked.value || '')) showTesla();
      });
    }
  }

  /* t963: grass section after the book — plays while on screen */
  var gm = document.getElementById('grass-moment');
  if (gm) {
    var gv = gm.querySelector('video');
    if (gv) {
      gv.muted = true;
      gv.addEventListener('playing', function () { gm.classList.add('gm-live'); });
      var gmPlay = function () { gv.preload = 'auto'; gv.play().catch(function () {}); };
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (es) {
          es.forEach(function (e) {
            if (e.isIntersecting && e.intersectionRatio >= 0.12) gmPlay();
            else if (e.intersectionRatio < 0.02 && !gv.paused) gv.pause();
          });
        }, { threshold: [0, 0.02, 0.12, 0.25] }).observe(gm);
      } else gmPlay();
    }
  }

  /* t866: the deposit button appears in the booking form once an industry and a package are chosen */
  var form = document.getElementById('book-form'), dep = document.getElementById('t866-deposit');
  if (form && dep) {
    var depA = dep.querySelector('a');
    var syncDep = function () {
      var t = form.querySelector('input[name="trade"]:checked'), p = form.querySelector('input[name="package"]:checked') || form.querySelector('input[name="tesla_installer"]:checked');
      var on = !!(t && p);
      dep.classList.toggle('is-open', on);
      dep.setAttribute('aria-hidden', on ? 'false' : 'true');
      if (depA) depA.tabIndex = on ? 0 : -1;
    };
    form.addEventListener('change', syncDep);
    form.addEventListener('click', function () { setTimeout(syncDep, 0); });
    syncDep();
    /* t906: the guidebook opens and closes only after Reserve with $1,500 deposit. Stripe still opens in a new tab. */
    if (depA) {
      depA.addEventListener('click', function () {
        if (typeof window.__oclmPlayBookCeremony === 'function') window.__oclmPlayBookCeremony();
      });
    }
    /* t867: tapping a tier card (not its tabs, films or buttons) goes to the form with that tier chosen */
    var map = { tier1: 'Worth the Stop', tier3: 'Worth the Detour', tier2: 'Worth the Journey' };
    var pick = function (name) {
      var r = form.querySelector('input[name="package"][value^="' + name + '"]');
      if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      var go = function () {
        var c = document.getElementById('contact') || form;
        c.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      };
      var n = /Journey/.test(name) ? 3 : /Detour/.test(name) ? 2 : 1;
      if (typeof window.__oclmPlayStarBook === 'function') window.__oclmPlayStarBook(n, go);
      else go();
    };
    Object.keys(map).forEach(function (id) {
      var h = document.getElementById(id); if (!h) return;
      var sec = h.closest('section.tier'); if (!sec) return;
      sec.classList.add('t866-pick-card');
      h.setAttribute('role', 'link'); h.tabIndex = 0; h.setAttribute('title', 'Reserve ' + map[id]);
      h.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(map[id]); } });
      sec.addEventListener('click', function (e) {
        if (e.target.closest('a, button, input, label, summary, details, video, .package-tabs, .tier-media, .star-watch, .vsl-bar')) return;
        if (window.getSelection && String(window.getSelection())) return;
        pick(map[id]);
      });
    });
    /* t867: Industry -> Tier -> Reserve progress */
    var steps = document.getElementById('t867-steps');
    var syncSteps = function () {
      if (!steps) return;
      var t = !!form.querySelector('input[name="trade"]:checked'), p = !!(form.querySelector('input[name="package"]:checked') || form.querySelector('input[name="tesla_installer"]:checked'));
      var cur = !t ? 1 : (!p ? 2 : 3);
      [].forEach.call(steps.children, function (li) {
        var n = +li.getAttribute('data-s');
        li.classList.toggle('is-done', n === 1 ? t : (n === 2 ? p : (t && p)));
        li.classList.toggle('is-current', n === cur);
        if (n === cur) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      });
    };
    form.addEventListener('change', syncSteps);
    form.addEventListener('click', function () { setTimeout(syncSteps, 0); });
    syncSteps();
  }

  /* t867: remember the book for this session (a repeat visit lands on the menu) */
  var markSeen = function () { try { sessionStorage.setItem('oclm-book-seen', '1'); } catch (e) {} };
  var prevHandoff = window.__jobsOnIntroHandoff;
  window.__jobsOnIntroHandoff = function () { markSeen(); if (prevHandoff) prevHandoff(); };
  var skipA = document.querySelector('.intro-watch'); if (skipA) skipA.addEventListener('click', markSeen, true);
  if (!root.classList.contains('intro-on')) markSeen();

  /* t867: slim mobile bar once the reader is into the tiers, until the form is on screen */
  var bar = document.getElementById('t867-bar'), contact = document.getElementById('contact');
  var tiers = document.querySelectorAll('section.tier');
  var lastTier = tiers[tiers.length - 1];
  if (bar && contact && lastTier) {
    var barTick = 0;
    var syncBar = function () {
      barTick = 0;
      var vh = window.innerHeight || 800;
      var past = tiers[0].getBoundingClientRect().top < vh * 0.1;
      var formIn = (document.getElementById('book-form') || contact).getBoundingClientRect().top < vh * 0.9;
      var on = past && !formIn && !root.classList.contains('t863-modal-open') && window.matchMedia('(max-width: 760px)').matches;
      bar.classList.toggle('is-on', on);
      bar.setAttribute('aria-hidden', on ? 'false' : 'true');
      bar.tabIndex = on ? 0 : -1;
    };
    window.addEventListener('scroll', function () { if (!barTick) barTick = requestAnimationFrame(syncBar); }, { passive: true });
    window.addEventListener('resize', syncBar);
    bar.addEventListener('click', function (e) { e.preventDefault(); contact.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    syncBar();
  }

  /* t875: pause the north-star wheel while a finger is on it */
  var car = document.querySelector('#north-stars .logo-carousel');
  if (car) {
    var pause = function () { car.classList.add('is-paused'); };
    var resume = function () { car.classList.remove('is-paused'); };
    car.addEventListener('pointerdown', pause);
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { car.addEventListener(ev, resume); });
  }

  /* t895: luxury once-only scroll-ins (GPU transform/opacity, one stroke draw) */
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
    var luxSel = '.bb-van, .bb-card, .bb-spray, .bb-swatches, .bb-badge-wrap';
    var luxIo = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.intersectionRatio < 0.4) return;
        luxIo.unobserve(e.target);
        e.target.classList.add('lux-in');
        e.target.classList.remove('lux-wait');
      });
    }, { threshold: 0.4 });
    [].forEach.call(document.querySelectorAll(luxSel), function (el) {
      if (el.closest && el.closest('.bb-kit')) return;
      el.classList.add('lux-wait');
      luxIo.observe(el);
    });
  }

  /* t867: tier prices arrive one at a time, like courses */
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
    var prices = document.querySelectorAll('section.tier .price');
    var queue = 0;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        var el = e.target, d = queue++ * 180;
        setTimeout(function () { el.classList.add('t867-in'); queue = Math.max(0, queue - 1); }, d);
      });
    }, { threshold: 0.35 });
    [].forEach.call(prices, function (el) {
      var r = el.getBoundingClientRect();
      if (r.top < (window.innerHeight || 800) && r.bottom > 0) return;   // already on screen: leave it
      el.classList.add('t867-pre'); io.observe(el);
    });
  }
})();

/* t983: full-bleed #jq-enter on resize only -- no scroll-driven style writes. */
(function () {
  var el = document.getElementById('jq-enter');
  if (!el) return;
  var bleed = function () {
    el.style.setProperty('left', '0px');
    el.style.setProperty('margin-left', '0px');
    var left = el.getBoundingClientRect().left;
    if (Math.abs(left) > 0.5) el.style.setProperty('margin-left', (-left) + 'px');
    el.style.setProperty('width', '100vw');
    el.style.setProperty('max-width', '100vw');
  };
  bleed();
  window.addEventListener('resize', bleed);
})();
