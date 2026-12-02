/* t848: Pearl's film uses the same small round sound button as the star films (no seek bar). Tap the film to play/pause. */
(function(){
  'use strict';
  var v=document.getElementById('pearlsVid'); if(!v) return;
  var slot=v.closest('.ns-film-slot'), btn=slot&&slot.querySelector('.pf-sound'), play=slot&&slot.querySelector('.vsl-play');
  function sync(){ if(!btn) return; var on=!v.muted&&!v.paused; btn.setAttribute('aria-pressed',on?'true':'false'); btn.setAttribute('aria-label',on?'Turn sound off':'Turn sound on'); btn.classList.toggle('is-on',on);
    if(slot) slot.classList.toggle('is-playing',!v.paused); }
  if(btn) btn.addEventListener('click',function(e){ e.preventDefault(); e.stopPropagation();
    if(v.paused){ v.muted=false; v.volume=0.6; v.preload='auto'; var p=v.play(); if(p&&p.catch)p.catch(function(){}); }
    else { v.muted=!v.muted; if(!v.muted) v.volume=0.6; }
    sync(); });
  v.addEventListener('click',function(){ if(v.paused){ var p=v.play(); if(p&&p.catch)p.catch(function(){}); } else v.pause(); });
  ['play','pause','volumechange','ended'].forEach(function(t){ v.addEventListener(t,sync); });
  sync();
})();
