(function () {
  var root = document.getElementById('jobs-scroll');
  if (!root) return;
  var vid = document.getElementById('jobsVid');
  if (!vid) return;
  var playButton = root.querySelector('.jobs-play');
  var picture = document.getElementById('jobsPicture');
  var pictureCtx = picture.getContext('2d', { alpha: false });
  var bleedCanvas = document.getElementById('jobsBleedCanvas');
  var bleedCtx = bleedCanvas && bleedCanvas.getContext && bleedCanvas.getContext('2d');
  var html = document.documentElement;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* If a leftover bleed <video> is still in the DOM, kill it so Chrome
     cannot attach the media popup to a silent second element. */
  var leftoverBleed = document.getElementById('jobsBleedVid');
  if (leftoverBleed) {
    try { leftoverBleed.pause(); } catch (e) {}
    leftoverBleed.removeAttribute('src');
    leftoverBleed.querySelectorAll('source').forEach(function (s) { s.remove(); });
    try { leftoverBleed.load(); } catch (e2) {}
    leftoverBleed.style.display = 'none';
  }

  var startedOnce = false;
  var leftSection = false;
  var ended = false;
  var bleedPainting = false;
  var bleedRaf = 0;
  var starting = false;
  var holdLocked = false;
  var holdUsed = html.classList.contains('direct-to-film') || !!location.hash;
  var previousTop = root.getBoundingClientRect().top;

  function releaseHold() {
    holdLocked = false;
    window.__jobsHoldReleased = true;
    html.classList.remove('jobs-pin-lock');
  }

  function alignHold() {
    var top = root.getBoundingClientRect().top;
    if (holdLocked && Math.abs(top) > 1) {
      window.scrollTo({ top: window.scrollY + top, behavior: 'instant' });
    }
  }

  function holdOnArrival(fromBook) {
    var top = root.getBoundingClientRect().top;
    var crossed = previousTop > 8 && top <= 8;
    previousTop = top;
    if (reduce || holdUsed || html.classList.contains('direct-to-film') || vid.error || (!crossed && Math.abs(top) > 8 && !(fromBook && top < 0))) return;
    if (bookStageCoversFilm()) return;
    holdUsed = holdLocked = true;
    html.classList.add('jobs-pin-lock');
    alignHold();
    /* t840: the arrival hold is a 5 s beat, never a trap. If the film has not started (e.g. a phone that wants a tap
       to play with sound), let the visitor scroll on after 6 s; once it is playing, the 5 s-of-film rule still applies. */
    setTimeout(function () { if (holdLocked && (vid.paused || vid.currentTime < 0.2)) releaseHold(); }, 6000);
    /* t942: hard ceiling — never leave the visitor pinned, even if the film stalls mid-play. */
    setTimeout(function () { if (holdLocked) releaseHold(); }, 12000);
  }

  function blockScroll(event) {
    if (!holdLocked || event.ctrlKey) return;
    if (event.type === 'keydown' &&
        (![' ', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key) ||
          (event.key === ' ' && event.target.closest?.('button, input, select, textarea, [contenteditable]')))) return;
    /* t980: do not preventDefault — the page must always scroll. */
  }
  /* listeners removed: blockScroll used to trap wheel/touchmove/keydown */


  vid.playsInline = true;
  vid.controls = false;
  vid.loop = false;
  vid.removeAttribute('loop');
  /* t767: do not download the 8MB film on first paint. Arm preload when the
     section is approaching so it is ready as the book's Jobs face appears. */
  var mediaArmed = false;
  function armJobsMedia() {
    if (mediaArmed) return;
    mediaArmed = true;
    vid.preload = reduce ? 'metadata' : 'auto';
  }
  vid.preload = 'none';
  if (reduce) armJobsMedia();
  vid.disablePictureInPicture = true;
  vid.setAttribute('playsinline', '');
  vid.setAttribute('webkit-playsinline', '');

  function hideIntro() {
    window.__jobsHideIntro = true;
    var intro = document.getElementById('intro');
    if (!intro) return;
    var stage = intro.querySelector('.intro-stage');
    if (stage) stage.style.visibility = 'hidden';
  }

  function bookStage() {
    var intro = document.getElementById('intro');
    return intro ? intro.querySelector('.intro-stage') : null;
  }

  /* Visual only: is the book stage actually painted over the Jobs film?
     Hidden / display:none / opacity ~0 / no overlap / elementFromPoint
     at the visible center of the film is not the book → not in the book. */
  function bookStageCoversFilm() {
    var stage = bookStage();
    if (!stage) return false;
    var st = window.getComputedStyle(stage);
    if (!st || st.visibility === 'hidden' || st.display === 'none' || parseFloat(st.opacity || '1') < 0.05) return false;
    var sr = stage.getBoundingClientRect();
    if (sr.width < 8 || sr.height < 8) return false;
    var film = vid || root;
    var fr = film.getBoundingClientRect();
    var overlapY = Math.min(sr.bottom, fr.bottom) - Math.max(sr.top, fr.top);
    var overlapX = Math.min(sr.right, fr.right) - Math.max(sr.left, fr.left);
    if (overlapY <= 0 || overlapX <= 0) return false;
    var h = window.innerHeight || 0;
    var w = window.innerWidth || 0;
    var x = Math.min(w - 2, Math.max(2, fr.left + fr.width / 2));
    var yTop = Math.max(fr.top, 0);
    var yBot = Math.min(fr.bottom, h);
    if (yBot - yTop < 8) return false;
    var y = (yTop + yBot) / 2;
    var hit = null;
    try { hit = document.elementFromPoint(x, y); } catch (e) { hit = null; }
    if (!hit) return overlapY > 8 && overlapX > 8;
    return !!(stage === hit || (stage.contains && stage.contains(hit)) || (hit.closest && hit.closest('#intro .intro-stage')));
  }

  function ratioInView() {
    var r = root.getBoundingClientRect();
    var h = window.innerHeight || 1;
    var vis = Math.min(r.bottom, h) - Math.max(r.top, 0);
    return vis / Math.min(r.height || h, h);
  }

  function sectionFillsViewport() {
    var r = root.getBoundingClientRect();
    var h = window.innerHeight || 0;
    if (h < 50) return false;
    return Math.abs(r.top) <= 8 && r.bottom >= h - 8;
  }

  function landingHandoff() {
    return !!(window.__jobsHandoff || window.__jobsHideIntro);
  }

  /* Play once intro has handed off the landing still, or the section is
     ≥50% in view and the book is not covering earlier pages. Do not use
     "book still overlaps the film" to refuse play after the landing is up —
     that deadlocked against hideIntro(). */
  function inView() {
    if (landingHandoff()) {
      return sectionFillsViewport() || ratioInView() >= 0.4;
    }
    if (bookStageCoversFilm()) return false;
    if (sectionFillsViewport()) return true;
    return ratioInView() >= 0.5;
  }

  function clearlyLeft() {
    var r = root.getBoundingClientRect();
    var h = window.innerHeight;
    return r.bottom < h * 0.1 || r.top > h * 0.9;
  }

  function sizeBleedCanvas() {
    if (!bleedCanvas) return;
    var stage = root.querySelector('.jobs-stage') || root;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    var w = Math.max(2, Math.round(stage.clientWidth * 1.36 * dpr));
    var h = Math.max(2, Math.round(stage.clientHeight * 1.36 * dpr));
    if (bleedCanvas.width !== w || bleedCanvas.height !== h) {
      bleedCanvas.width = w;
      bleedCanvas.height = h;
    }
  }

  function drawBleedFrame() {
    if (!bleedCtx) return false;
    if (bookStageCoversFilm() && !landingHandoff()) return false;
    if (vid.readyState < 2) return false;
    var vw = vid.videoWidth || 0, vh = vid.videoHeight || 0;
    if (!vw || !vh) return false;
    sizeBleedCanvas();
    var cw = bleedCanvas.width, ch = bleedCanvas.height;
    var scale = Math.max(cw / vw, ch / vh);
    var dw = vw * scale, dh = vh * scale;
    var dx = (cw - dw) / 2, dy = (ch - dh) / 2;
    try {
      bleedCtx.drawImage(vid, dx, dy, dw, dh);
    } catch (e) {
      return false;
    }
    root.classList.add('is-bleed-live');
    return true;
  }

  function startBleedPaint() {
    if (bleedPainting || reduce) return;
    bleedPainting = true;
    var tick = function () {
      bleedRaf = 0;
      if (!bleedPainting) return;
      if (!vid.paused && !vid.ended && vid.readyState >= 2 && vid.currentTime > 0) {
        pictureCtx.drawImage(vid, 0, 0, picture.width, picture.height);
        root.classList.add('is-live');
        if (bleedCtx) drawBleedFrame();
      }
      if (!bleedPainting) return;
      if (typeof vid.requestVideoFrameCallback === 'function') {
        bleedRaf = vid.requestVideoFrameCallback(tick);
      } else {
        bleedRaf = requestAnimationFrame(tick);
      }
    };
    tick();
  }

  function stopBleedPaint() {
    bleedPainting = false;
    if (bleedRaf) {
      if (typeof vid.requestVideoFrameCallback === 'function') vid.cancelVideoFrameCallback(bleedRaf);
      else cancelAnimationFrame(bleedRaf);
      bleedRaf = 0;
    }
  }

  function stayMuted() {
    vid.muted = true;
    vid.defaultMuted = true;
    vid.setAttribute('muted', '');
  }

  function unmuteOnly() {
    vid.volume = 0.6;
    vid.muted = false;
    vid.defaultMuted = false;
    vid.removeAttribute('muted');
  }

  function afterStarted() {
    if (vid.paused || vid.ended) return;
    startedOnce = true;
    leftSection = false;
    window.__jobsStarted = true;
    window.__jobsLeft = false;
    window.__jobsHold = false;
    window.__jobsInView = true;
    hideIntro();
    startBleedPaint();
  }

  playButton.addEventListener('click', async function () {
    if (starting || !inView()) return;
    starting = true;
    armJobsMedia();
    unmuteOnly();
    try {
      await vid.play();
      playButton.hidden = true;
      if (inView()) {
        afterStarted();
      } else {
        stopOnLeave();
      }
    } catch (error) {
      playButton.hidden = !inView();
    } finally {
      starting = false;
    }
  });

  function startIfInView() {
    if (!inView()) return;
    armJobsMedia();
    if (html.classList.contains('intro-on') && root.getBoundingClientRect().top > 8) return;
    if (leftSection) {
      leftSection = false;
      window.__jobsLeft = false;
      ended = false;
      root.classList.remove('is-live', 'is-bleed-live');
      try { vid.currentTime = 0; } catch (e) {}
    }
    if (!html.classList.contains('jobs-reached')) {
      html.classList.add('jobs-reached');
      try { localStorage.setItem('oclm-jobs-watched', '1'); } catch (error) {}
    }
    hideIntro();
    playButton.hidden = ended || starting || !vid.paused || !!vid.error;
  }

  function stopOnLeave() {
    if (holdLocked) return;
    playButton.hidden = true;
    if (!startedOnce && vid.paused) return;
    leftSection = true;
    window.__jobsLeft = true;
    window.__jobsInView = false;
    try { vid.pause(); } catch (e) {}
    stayMuted();
    vid.volume = 0;
    stopBleedPaint();
  }

  /* Intro calls this the moment the landing still is what the visitor sees
     and the book stage has been hidden. Reveal the play control. */
  window.__jobsOnIntroHandoff = function () {
    if (reduce) return;
    armJobsMedia();
    hideIntro();
    window.__jobsHandoff = true;
    holdOnArrival(true);
    startIfInView();
  };
  if (landingHandoff()) startIfInView();

  vid.addEventListener('playing', startBleedPaint);
  vid.addEventListener('timeupdate', function () {
    if (holdLocked && vid.currentTime >= 5) releaseHold();
  });

  vid.addEventListener('error', function () {
    stopBleedPaint();
    root.classList.remove('is-live', 'is-bleed-live');
    if (holdLocked) releaseHold();
    playButton.hidden = true;
  }, true);

  vid.addEventListener('ended', function () {
    if (holdLocked) releaseHold();
    ended = true;
    startedOnce = true;
    try { vid.pause(); } catch (e) {}
    stayMuted();
    vid.volume = 0;
    stopBleedPaint();
  });

  if (typeof IntersectionObserver === 'function') {
    var armIo = new IntersectionObserver(function (entries) {
      if (entries[0] && entries[0].isIntersecting) {
        armJobsMedia();
        armIo.disconnect();
      }
    }, { rootMargin: '180% 0px 80px 0px', threshold: 0 });
    armIo.observe(root);
    var io = new IntersectionObserver(function (entries) {
      var en = entries[0];
      if (!en || reduce) return;
        if (en.intersectionRatio >= 0.5) startIfInView();
      else if (en.intersectionRatio < 0.15 || clearlyLeft()) stopOnLeave();
    }, { threshold: [0, 0.15, 0.5, 0.8, 1] });
    io.observe(root);
  }
  window.addEventListener('scroll', function () {
    if (reduce) return;
    holdOnArrival();
    alignHold();
    if (html.classList.contains('intro-on') && root.getBoundingClientRect().top > 8) {
      if (html.classList.contains('jobs-reached')) {
        html.classList.remove('jobs-reached');
        playButton.hidden = true;
        stopOnLeave();
      }
      return;
    }
    if (inView()) startIfInView();
    else if (clearlyLeft()) stopOnLeave();
  }, { passive: true });

  if (!reduce) {
    holdOnArrival();
    if (vid.readyState >= 1) startIfInView();
    ['loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough'].forEach(function (ev) {
      vid.addEventListener(ev, startIfInView);
    });
  }
})();
