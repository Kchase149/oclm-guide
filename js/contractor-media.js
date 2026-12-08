(function () {
  const film = document.getElementById('vsl');
  const html = document.documentElement;
  const soundButton = document.querySelector('.vsl-enable-sound');
  if (film) {
    const frame = film.closest('#watch');
    const picture = frame.querySelector('.vsl-picture');
    const context = picture.getContext('2d', { alpha: false });
    let pending = false;
    const nextFrame = typeof film.requestVideoFrameCallback === 'function'
      ? callback => film.requestVideoFrameCallback(callback)
      : requestAnimationFrame;

    function paintPicture() {
      pending = false;
      if (film.readyState >= 2 && !film.ended) {
        context.drawImage(film, 0, 0, picture.width, picture.height);
        frame.classList.add('has-picture');
      }
      if (!film.paused && !film.ended) queuePicture();
    }

    function queuePicture() {
      if (pending) return;
      pending = true;
      nextFrame(paintPicture);
    }

    film.addEventListener('playing', queuePicture);
    film.addEventListener('seeked', () => {
      if (film.paused) paintPicture();
    });
    for (const event of ['ended', 'emptied', 'error']) {
      film.addEventListener(event, () => frame.classList.remove('has-picture'));
    }
  }
  if (film && soundButton) {
    function syncSoundButton() {
      soundButton.hidden = !film.muted || film.paused || film.ended;
    }
    film.addEventListener('playing', syncSoundButton);
    film.addEventListener('pause', syncSoundButton);
    film.addEventListener('ended', syncSoundButton);
    film.addEventListener('volumechange', syncSoundButton);
    soundButton.addEventListener('click', (event) => {
      event.stopPropagation();
      film.muted = false;
      if (film.volume === 0) film.volume = 0.6;
      film.play().catch(() => {});
      syncSoundButton();
    });
  }

  function playSpaceXWithSound() {
    film.muted = false;
    if (film.volume === 0) film.volume = 0.6;
    return film.play();
  }

  const skip = document.querySelector('.intro-watch');
  if (film && skip) {
    skip.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      html.classList.add('direct-to-film');
      const destination = new URL(skip.href);
      history.pushState(null, '', destination);
      window.__oclmIntroSkip?.();
      film.closest('#watch').scrollIntoView({ block: 'start', behavior: 'instant' });
      playSpaceXWithSound().catch(() => {});
    });
  }

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const wave = document.querySelectorAll('[data-spacex-loop]');
  if (wave.length && 'IntersectionObserver' in window) {
    wave.forEach(clip => {
      const still = clip.previousElementSibling;
      const finalFrame = new Image();
      finalFrame.src = clip.dataset.finalFrame;
      clip.addEventListener('playing', () => clip.classList.add('is-playing-wave'));
      clip.addEventListener('ended', () => {
        finalFrame.decode().then(() => {
          still.src = finalFrame.src;
          clip.classList.remove('is-playing-wave');
        }).catch(() => {});
      });
      clip.addEventListener('error', () => clip.classList.remove('is-playing-wave'), true);
    });
    const waveObserver = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      waveObserver.disconnect();
      wave.forEach(clip => clip.play().catch(() => {}));
    });
    waveObserver.observe(wave[0]);
  }

  if (film && 'IntersectionObserver' in window) {
    /* t897: autoplay WITH sound when scrolled into view; pause when leaving.
       If the browser blocks unmuted play, fall back muted and unmute on the first gesture.
       Autoplay-first: re-entering view restarts it even after a manual pause or an
       ended play, so it always plays when on screen. A pause while in view holds
       until the film leaves and re-enters. */
    let inView = false, userPaused = false, autoPausing = false, pendingUnmute = false, done = false;
    const slot = film.closest('#watch') || film;
    film.addEventListener('pause', () => {
      if (autoPausing) { autoPausing = false; return; }
      if (film.ended) return;
      userPaused = true;
      pendingUnmute = false;
    });
    film.addEventListener('play', () => { userPaused = false; });
    film.addEventListener('ended', () => { done = true; pendingUnmute = false; });
    function tryStart() {
      if (userPaused || done || !inView || !film.paused) return;
      if (html.classList.contains('jobs-pin-lock')) return;
      film.preload = 'auto';
      if (film.volume === 0) film.volume = 0.6;
      film.muted = false;
      film.defaultMuted = false;
      film.removeAttribute('muted');
      const playAttempt = film.play();
      if (playAttempt && playAttempt.catch) playAttempt.catch(() => {
        if (!inView) return;
        film.muted = true;
        pendingUnmute = true;
        film.play().catch(() => {});
      });
    }
    function gesture() {
      if (!pendingUnmute) return;
      pendingUnmute = false;
      if (!film.paused && !film.ended && film.muted) {
        film.muted = false;
        if (film.volume === 0) film.volume = 0.6;
      }
    }
    ['pointerdown', 'touchstart', 'keydown', 'click'].forEach((type) => {
      addEventListener(type, gesture, { capture: true, passive: true });
    });
    const observer = new IntersectionObserver(([entry]) => {
      const visibleHeight = Math.min(film.clientHeight || slot.clientHeight, entry.rootBounds?.height || innerHeight);
      const enough = entry.isIntersecting && entry.intersectionRect.height >= visibleHeight * .55;
      const was = inView;
      inView = enough;
      if (inView && !was) { userPaused = false; done = false; tryStart(); }
      if (!enough && !film.paused) { autoPausing = true; film.pause(); }
    }, { threshold: [0, .15, .25, .35, .45, .55, .7] });
    observer.observe(slot);
    film.addEventListener('playing', () => {
      try { localStorage.setItem('oclm-spacex-watched', '1'); } catch (error) {}
    }, { once: true });
  }

  if (!('IntersectionObserver' in window)) return;
  /* t729: the logo marquee is pure CSS now (always running), no JS toggle. */

  function armLazyVideo(video) {
    if (video.dataset.armed === '1') return;
    const src = video.dataset.src;
    if (src) {
      const source = video.querySelector('source');
      if (source) {
        if (!source.getAttribute('src')) source.src = src;
      } else if (!video.getAttribute('src')) {
        video.src = src;
      }
      video.preload = 'auto';
      try { video.load(); } catch (e) {}
    }
    video.dataset.armed = '1';
  }

  const loops = document.querySelectorAll('[data-showreel-loop]');
  const lazy = document.querySelectorAll('video[data-src]');
  /* Start fetching pinks/pearls (and any other data-src loops) before they enter,
     so play() can start as they appear. rootMargin ~ one viewport. */
  if (lazy.length) {
    const armObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        armLazyVideo(entry.target);
        armObserver.unobserve(entry.target);
      }
    }, { rootMargin: '100% 0px', threshold: 0 });
    lazy.forEach((video) => armObserver.observe(video));
  }
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const video = entry.target;
      if (entry.isIntersecting) {
        if (reduceMotion) continue;
        armLazyVideo(video);
        video.muted = true;
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    }
  }, { threshold: 0.1, rootMargin: '0px' });
  if (!reduceMotion) loops.forEach((video) => observer.observe(video));
})();
