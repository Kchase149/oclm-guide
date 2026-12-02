/* In-view video manager for the tier clips and example loops (.star-clip, .example).
   Off-screen videos stay preload="none"; near the viewport they get preload="metadata";
   decorative loops play only while at least half visible and pause when they leave.
   Star films play through once (no loop), end on black, and stay stopped. Click the
   film to play again. Mute/unmute control stays in the bottom-right (not a slider).
   Star films play at volume 0.6 when unmuted (t813v: all sound films are matched at -23 LUFS). The menu VSL (#vsl) only plays on tap
   and pauses when scrolled out of view.
   Reduced motion: nothing autoplays; star clips show their existing poster. */
(function(){
  var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  var loops=[].slice.call(document.querySelectorAll('.star-clip video, .example video'));
  var stars=[].slice.call(document.querySelectorAll('[data-starclip] video'));
  var vsl=document.getElementById('vsl');
  /* t729: the Journey (3rd) star film autoplays muted and only gets sound from its own button. */
  var t2=document.getElementById('tier2'), t2sec=t2&&t2.closest('section');
  var star3=t2sec?t2sec.querySelector('[data-starclip] video'):null;
  var pearls=document.getElementById('pearlsVid');
  var primed=false;
  var userMuted=new WeakMap();
  var finished=new WeakMap();
  function pauseOtherStars(active) {
    stars.forEach(function (other) {
      if (other !== active && !other.paused) other.pause();
    });
  }
  function play(v){
    if (stars.indexOf(v) !== -1) pauseOtherStars(v);
    var p=v.play();
    if(p&&p.catch) p.catch(function(){});
  }
  function buttonFor(v){
    var fig=v.closest('[data-starclip]');
    return fig?fig.querySelector('.sc-sound'):null;
  }
  function syncBtn(v){
    var b=buttonFor(v); if(!b) return;
    var on=!v.muted;
    b.setAttribute('aria-pressed', on?'true':'false');
    b.setAttribute('aria-label', on?'Mute video':'Turn sound on');
  }
  function endingProgress(v) {
    if (!Number.isFinite(v.duration)) return 0;
    return Math.max(0, Math.min(1, 1 - (v.duration - v.currentTime) / .65));
  }
  function setVolume(v) {
    v.volume = 0.6;
  }
  function setSound(v, on){
    if(on){ v.muted=false; setVolume(v); userMuted.set(v,false); }
    else { v.muted=true; userMuted.set(v,true); }
    syncBtn(v);
  }
  function prime(event){
    if (primed || (event.target instanceof Element && event.target.closest('.sc-sound'))) return;
    primed=true;
    stars.forEach(function(v){
      if(v===star3) { syncBtn(v); return; }
      if(!v.paused && userMuted.get(v)!==true){ v.muted=false; setVolume(v); }
      syncBtn(v);
    });
  }
  ['pointerup','mouseup','touchend','click','keydown','pointerdown','touchstart'].forEach(function(t){ addEventListener(t,prime,{passive:true,capture:true}); });

  document.querySelectorAll('[data-starclip] .sc-sound').forEach(function(b){
    b.addEventListener('click',function(e){
      e.preventDefault(); e.stopPropagation();
      var fig=b.closest('[data-starclip]');
      var v=fig&&fig.querySelector('video'); if(!v) return;
      primed=true;
      var turnSoundOn = v.muted || v.paused;
      setSound(v, turnSoundOn);
      if (turnSoundOn && v.paused) {
        if (finished.get(v) || v.ended) {
          finished.set(v,false);
          fig.classList.remove('sc-ended');
          v.currentTime=0;
          fig.style.setProperty('--clip-blackout',0);
        }
        v.preload='auto';
        play(v);
      }
      if(!v.paused && !v.muted){
        stars.forEach(function(o){ if(o!==v){ o.muted=true; syncBtn(o); } });
      }
    });
  });

  stars.forEach(function(v){
    v.loop=false;
    v.removeAttribute('loop');
    v.addEventListener('ended',function(){
      finished.set(v,true);
      try{ v.pause(); }catch(e){}
      var fig=v.closest('[data-starclip]');
      if(fig) fig.classList.add('sc-ended');
    });
    /* t788: hide the fallback poster once a real frame is on screen. */
    v.addEventListener('playing',function(){
      var fig=v.closest('[data-starclip]');
      if(fig) fig.classList.add('sc-has-frame');
    });
    /* Keep the fade tied to playback so pausing also pauses the fade. */
    var fig=v.closest('[data-starclip]');
    var fadeFrame;
    function paintEnding() {
      fig.style.setProperty('--clip-blackout', endingProgress(v));
    }
    function animateEnding() {
      paintEnding();
      if (!v.paused && !v.ended) fadeFrame=requestAnimationFrame(animateEnding);
    }
    if(fig){
      v.addEventListener('playing',function(){
        cancelAnimationFrame(fadeFrame);
        animateEnding();
      });
      v.addEventListener('pause',function(){ cancelAnimationFrame(fadeFrame); });
      v.addEventListener('seeked',paintEnding);
      /* Click the film to replay after it ends on black. Mid-play clicks do not restart. */
      fig.addEventListener('click',function(e){
        if(e.target.closest('.sc-sound,.sc-play')) return;
        if(!finished.get(v) && !v.ended && !v.paused) return;
        finished.set(v,false);
        fig.classList.remove('sc-ended');
        try{ v.currentTime=0; }catch(err){}
        paintEnding();
        v.preload='auto';
        setVolume(v);
        if(v===star3 ? userMuted.get(v)===false : (primed && userMuted.get(v)!==true)){
          stars.forEach(function(o){ if(o!==v){ o.muted=true; syncBtn(o); } });
          v.muted=false;
        }
        play(v);
      });
    }
  });

  if(reduce){
    [].forEach.call(document.querySelectorAll('[data-starclip]'),function(fig){
      var v=fig.querySelector('video'), b=fig.querySelector('.sc-play'); if(!b) return;
      b.hidden=false;
      b.addEventListener('click',function(){ if(v.paused){ v.preload='auto'; setVolume(v); play(v); } else v.pause(); });
      v.addEventListener('play',function(){ fig.classList.add('sc-playing'); });
      v.addEventListener('pause',function(){ fig.classList.remove('sc-playing'); });
    });
    return;
  }
  if(!('IntersectionObserver' in window)){ loops.forEach(function(v){ if(stars.indexOf(v)<0) play(v); }); return; }
  var near=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting){ var v=e.target; if(v.preload==='none') v.preload='metadata'; near.unobserve(v); } }); },{rootMargin:'400px 0px'});
  loops.forEach(function(v){ near.observe(v); });
  var vis=new IntersectionObserver(function(es){ es.forEach(function(e){
    var v=e.target;
    if(v===vsl){ if(!e.isIntersecting&&!v.paused) v.pause(); return; }
    var isStar=stars.indexOf(v)>=0;
    if(e.intersectionRatio>=0.5){
      if(isStar){
        if(finished.get(v) || v.ended) return;
        setVolume(v);
        if(v===star3 ? userMuted.get(v)===false : (primed && userMuted.get(v)!==true)){
          stars.forEach(function(o){ if(o!==v){ o.muted=true; syncBtn(o); } });
          v.muted=false;
        } else {
          v.muted=true;
        }
        syncBtn(v);
        play(v);
      } else { v.muted=true; play(v); }
    } else if(!v.paused) v.pause();
  }); },{threshold:[0,0.5]});
  loops.forEach(function(v){ vis.observe(v); });
  if(vsl) vis.observe(vsl);
  stars.forEach(syncBtn);
  /* t729: Pearl's playing with sound mutes star 3 (it keeps playing silently). */
  if(star3 && pearls){
    var hush=function(){
      if(!pearls.paused && !pearls.ended && !pearls.muted && pearls.volume>0){
        star3.muted=true; userMuted.set(star3,true); syncBtn(star3);
      }
    };
    star3.addEventListener('volumechange',function(){ syncBtn(star3); });
    pearls.addEventListener('playing',hush); pearls.addEventListener('play',hush); pearls.addEventListener('volumechange',hush);
  }
})();
