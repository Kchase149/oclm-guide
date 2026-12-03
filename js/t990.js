/* t1038: Custom Film is the optional add-on. Ongoing Local SEO is included
   with Worth the Stop ($7,500 + $1,500/mo). Pre-checkout offers only the film. */
(function () {
  var STRIPE = 'https://buy.stripe.com/aFaeVc13Q9Gj55E00oc7u0H';
  var btn = document.getElementById('t990-add-film');
  var addon = document.getElementById('addon-custom-film');
  var pop = document.getElementById('t990-up-pop');
  var sum = document.getElementById('t990-add-sum');
  var priceNote = document.querySelector('#t990-stop-price .t990-price-with');
  var pendingCheckout = null;
  var syncing = false;

  function filmOn() { return !!(addon && addon.checked); }

  function pickedPackage() {
    var r = document.querySelector('input[name="package"]:checked');
    return r ? r.value : '';
  }

  function pickStopPackage() {
    var r = document.querySelector('input[name="package"][value^="Worth the Stop"]');
    if (r && !r.checked) {
      r.checked = true;
      r.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function setFilm(on) {
    if (!addon) return;
    syncing = true;
    if (on) pickStopPackage();
    addon.checked = !!on;
    addon.dispatchEvent(new Event('change', { bubbles: true }));
    syncing = false;
    paint();
  }

  function paint() {
    var on = filmOn();
    if (btn) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    var num = document.querySelector('#t990-stop-price .p-num');
    if (num) num.textContent = on ? '20,000' : '7,500';
    if (sum) sum.textContent = on ? '$20,000 + $1,500/mo' : '$7,500 + $1,500/mo';
    if (priceNote) {
      if (on) {
        priceNote.textContent = 'with Custom Film · $20,000 + $1,500/mo';
        priceNote.removeAttribute('hidden');
      } else {
        priceNote.setAttribute('hidden', '');
      }
    }
  }

  function proceedToStripe() {
    var opened = false;
    function open() {
      if (opened) return;
      opened = true;
      window.open(STRIPE, '_blank', 'noopener');
    }
    var play = window.__oclmPlayBookCeremony || window.__oclmRunCheckoutCeremony;
    if (typeof play === 'function') {
      try {
        play(open);
        setTimeout(open, 4500);
        return;
      } catch (err) {}
    }
    open();
  }

  function setPopVideo(on) {
    var v = document.getElementById('t990-up-film-video');
    if (!v) return;
    if (on) {
      try { v.muted = true; } catch (e) {}
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    } else {
      try { v.pause(); } catch (e) {}
    }
  }

  function openPop(then) {
    pendingCheckout = then || proceedToStripe;
    if (!pop) { pendingCheckout(); return; }
    var h = document.getElementById('t990-up-pop-h');
    if (h) h.textContent = 'Add a Custom Film?';
    var filmWrap = document.getElementById('t990-up-film');
    if (filmWrap) filmWrap.removeAttribute('hidden');
    pop.removeAttribute('hidden');
    document.documentElement.classList.add('t990-pop-open');
    setPopVideo(true);
    var yes = document.getElementById('t990-up-yes');
    if (yes) try { yes.focus({ preventScroll: true }); } catch (e) {}
    var card = pop.querySelector('.t990-up-pop-card');
    if (card) card.scrollTop = 0;
  }

  function closePop() {
    setPopVideo(false);
    if (pop) pop.setAttribute('hidden', '');
    document.documentElement.classList.remove('t990-pop-open');
  }

  /* Offer Custom Film only when reserving Worth the Stop without it.
     SEO is already included. If film is on, go straight to the $2,000 deposit. */
  function maybeCheckout(e, forceStop) {
    if (forceStop) pickStopPackage();
    var stop = /Worth the Stop/.test(pickedPackage());
    if (!stop || filmOn()) return true;
    if (e) { e.preventDefault(); e.stopPropagation(); }
    openPop(proceedToStripe);
    return false;
  }

  if (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      setFilm(!filmOn());
    });
  }
  if (addon) {
    addon.addEventListener('change', function () {
      if (!syncing) paint();
    });
  }

  document.addEventListener('click', function (e) {
    var reserve = e.target.closest && e.target.closest('.t990-stop-reserve');
    if (reserve) {
      if (maybeCheckout(e, true) === true) {
        e.preventDefault();
        e.stopPropagation();
        proceedToStripe();
      }
      return;
    }
    var dep = e.target.closest && e.target.closest('#t866-deposit a, .t866-dep-btn');
    if (!dep) return;
    var pkg = pickedPackage();
    if (!pkg) return;
    if (/Tesla Energy/.test(pkg)) return;
    if (maybeCheckout(e, false) === true) {
      e.preventDefault();
      e.stopPropagation();
      proceedToStripe();
    }
  }, true);

  if (pop) {
    var yes = document.getElementById('t990-up-yes');
    var no = document.getElementById('t990-up-no');
    if (yes) yes.addEventListener('click', function () {
      setFilm(true);
      closePop();
      var fn = pendingCheckout; pendingCheckout = null;
      if (fn) fn();
    });
    if (no) no.addEventListener('click', function () {
      closePop();
      var fn = pendingCheckout; pendingCheckout = null;
      if (fn) fn();
    });
    pop.addEventListener('click', function (e) {
      if (e.target && e.target.getAttribute && e.target.hasAttribute('data-t990-pop-dismiss')) {
        closePop();
        pendingCheckout = null;
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && pop && !pop.hasAttribute('hidden')) {
        closePop();
        pendingCheckout = null;
      }
    });
  }

  paint();
})();


/* t1001: play the Journey lookbook founder film in place. */
(function () {
  var frame = document.querySelector('#journey-pearl .bb-films-frame');
  if (!frame) return;
  var v = frame.querySelector('video');
  var b = frame.querySelector('.bb-films-play');
  if (!v || !b) return;
  function play() {
    frame.classList.add('is-playing');
    v.setAttribute('controls', '');
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }
  b.addEventListener('click', play);
  v.addEventListener('play', function () { frame.classList.add('is-playing'); });
})();


/* t1002: play the Detour Pearl’s founder film in place. */
(function () {
  var frame = document.querySelector('.bb-vsl-frame');
  if (!frame) return;
  var v = frame.querySelector('video');
  var b = frame.querySelector('.bb-vsl-play');
  if (!v || !b) return;
  function play() {
    frame.classList.add('is-playing');
    v.setAttribute('controls', '');
    v.muted = false;
    var p = v.play();
    if (p && p.catch) p.catch(function () { v.muted = true; v.play().catch(function () {}); });
  }
  b.addEventListener('click', play);
  v.addEventListener('play', function () { frame.classList.add('is-playing'); });
})();


/* t1006: Tesla "Book a call" scrolls to the inquiry form and pre-selects
   Tesla Energy Certified Installer. */
(function () {
  var a = document.getElementById('tesla-book');
  if (!a) return;
  a.addEventListener('click', function (e) {
    e.preventDefault();
    var radio = document.getElementById('pkg-tesla') ||
      document.querySelector('input[name="package"][value="Tesla Energy Certified Installer"]');
    if (radio) {
      radio.checked = true;
      radio.dispatchEvent(new Event('input', { bubbles: true }));
      radio.dispatchEvent(new Event('change', { bubbles: true }));
      var lab = radio.closest('.chip');
      if (lab) {
        lab.classList.add('is-tesla-hi');
        setTimeout(function () { lab.classList.remove('is-tesla-hi'); }, 4000);
      }
    }
    var contact = document.getElementById('contact');
    if (contact) {
      try { contact.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      catch (_) { location.hash = '#contact'; }
    }
  });
})();


/* t1036: Cycle trades inside the "near me" search pill */
(function () {
  var els = document.querySelectorAll('.t1036-trade');
  if (!els.length) return;
  var trades = ['solar', 'plumber', 'landscaper', 'roofer', 'HVAC', 'electrician', 'cleaning'];
  var i = 0;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return;
  var timer = null, visible = false;
  function start() {
    if (timer || document.hidden || !visible) return;
    timer = setInterval(function () {
      i = (i + 1) % trades.length;
      els.forEach(function (el) { el.classList.add('is-swap'); });
      setTimeout(function () {
        els.forEach(function (el) {
          el.textContent = trades[i];
          el.classList.remove('is-swap');
        });
      }, 220);
    }, 2100);
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      visible = es.some(function (e) { return e.isIntersecting; });
      if (visible) start(); else stop();
    }, { rootMargin: '80px 0px' });
    els.forEach(function (el) { io.observe(el); });
  } else {
    visible = true; start();
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop(); else start();
  });
})();
