/* Player bar for the SpaceX film (#vsl) and the Pearl's film (#pearlsVid):
   play/pause, seek, time, volume. t813v: files are loudness-matched at -23 LUFS;
   the player defaults to volume 0.6 (slider at 60). */
(function(){
function initPlayer(v, slot){
  if(!v || !slot) return;
  var b=slot.querySelector('.vsl-play');
  var bar=slot.querySelector('.vsl-bar');
  var tog=slot.querySelector('.vsl-toggle');
  var seek=slot.querySelector('.vsl-seek');
  var timeEl=slot.querySelector('.vsl-time');
  var vol=slot.querySelector('.vsl-volume');
  var muteBtn=slot.querySelector('.vsl-mute');
  var LEVEL=0.6;
  var revealGuard=false;
  if(bar){
    bar.hidden=false;
    bar.removeAttribute('hidden');
  }
  v.volume=LEVEL;
  function fmt(s){
    if(!isFinite(s) || s<0) s=0;
    s=Math.floor(s);
    var m=Math.floor(s/60);
    var r=s%60;
    return m+':'+(r<10?'0':'')+r;
  }
  function sync(){
    var playing=!v.paused && !v.ended;
    slot.classList.toggle('is-playing', playing);
    if(tog) tog.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    if(bar) bar.classList.toggle('is-playing', playing);
    if(muteBtn){
      var muted=!!v.muted || v.volume===0;
      muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      muteBtn.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
      muteBtn.classList.toggle('is-muted', muted);
    }
  }
  function paint(){
    var d=v.duration||0, t=v.currentTime||0;
    if(seek && !seek._drag){
      seek.value=d? Math.round((t/d)*1000) : 0;
    }
    if(timeEl) timeEl.textContent=d? fmt(t)+' / '+fmt(d) : fmt(t);
    if(vol && !vol._drag){
      vol.value=String(Math.round((v.muted?0:v.volume)*100));
    }
  }
  function play(){
    var p=v.play();
    if(p&&p.catch) p.catch(function(){});
  }
  function toggle(){
    if(v.paused || v.ended) play();
    else v.pause();
  }
  function applyVolume(n){
    var x=Math.max(0, Math.min(1, n));
    v.volume=x;
    if(x>0){
      v.muted=false;
      v.defaultMuted=false;
      v.removeAttribute('muted');
    }else{
      v.muted=true;
    }
    sync(); paint();
  }
  if(b) b.addEventListener('click', function(e){ e.stopPropagation(); play(); });
  if(tog) tog.addEventListener('click', function(e){ e.stopPropagation(); toggle(); if(tog.blur) tog.blur(); });
  slot.addEventListener('click', function(e){
    if(e.target.closest('.vsl-bar')) return;
    if(e.target.closest('.vsl-play')) return;
    /* A tap that only revealed a hidden bar should not also pause. */
    if(revealGuard){ revealGuard=false; return; }
    toggle();
  });
  if(seek){
    seek.addEventListener('pointerdown', function(){ seek._drag=true; });
    seek.addEventListener('pointerup', function(){ seek._drag=false; });
    seek.addEventListener('input', function(){
      var d=v.duration||0;
      if(d) v.currentTime=(Number(seek.value)/1000)*d;
      paint();
    });
  }
  if(vol){
    vol.addEventListener('pointerdown', function(){ vol._drag=true; });
    vol.addEventListener('pointerup', function(){ vol._drag=false; });
    vol.addEventListener('input', function(){
      /* Dragging the slider is a user gesture and unmutes. */
      applyVolume(Number(vol.value)/100);
    });
  }
  if(muteBtn){
    muteBtn.addEventListener('click', function(e){
      e.stopPropagation();
      if(v.muted || v.volume===0){
        applyVolume(LEVEL || 1);
      }else{
        v.muted=true;
        sync(); paint();
      }
    });
  }
  ['play','playing','pause','ended','volumechange'].forEach(function(e){ v.addEventListener(e,sync); });
  v.addEventListener('timeupdate', paint);
  v.addEventListener('loadedmetadata', paint);
  v.addEventListener('durationchange', paint);

  /* t788: fade the control bar after 0.5s of uninterrupted playback.
     Reappear on tap / hover / mouse move; stay visible while paused. */
  var HIDE_MS=500, hideTimer=null;
  function canHide(){
    if(v.paused || v.ended) return false;
    if(seek && seek._drag) return false;
    if(vol && vol._drag) return false;
    if(bar && bar.contains(document.activeElement)) return false;
    if(bar && bar.matches && bar.matches(':hover')) return false;
    return true;
  }
  function showChrome(){
    slot.classList.remove('is-chrome-off');
    if(bar) bar.classList.remove('is-chrome-off');
    scheduleHide();
  }
  function hideChrome(){
    if(!canHide()) return;
    slot.classList.add('is-chrome-off');
    if(bar) bar.classList.add('is-chrome-off');
  }
  function scheduleHide(){
    if(hideTimer){ clearTimeout(hideTimer); hideTimer=null; }
    if(!canHide()) return;
    hideTimer=setTimeout(hideChrome, HIDE_MS);
  }
  v.addEventListener('play', showChrome);
  v.addEventListener('playing', showChrome);
  v.addEventListener('pause', showChrome);
  v.addEventListener('ended', showChrome);
  slot.addEventListener('mousemove', showChrome);
  slot.addEventListener('pointermove', showChrome);
  slot.addEventListener('mouseenter', showChrome);
  if(bar){
    bar.addEventListener('mouseleave', scheduleHide);
    bar.addEventListener('focusin', showChrome);
    bar.addEventListener('focusout', function(){ setTimeout(scheduleHide, 0); });
  }
  slot.addEventListener('pointerdown', function(e){
    if(e.target.closest && e.target.closest('.vsl-bar')){ showChrome(); return; }
    if(e.target.closest && e.target.closest('.vsl-play')){ showChrome(); return; }
    var wasHidden=slot.classList.contains('is-chrome-off');
    showChrome();
    if(wasHidden) revealGuard=true;
  });
  sync(); paint();
}
initPlayer(document.getElementById('vsl'), (document.getElementById('vsl')||document.body).closest('.media-slot'));
var pv=document.getElementById('pearlsVid');
if(pv) initPlayer(pv, pv.closest('.ns-film-slot'));
})();
