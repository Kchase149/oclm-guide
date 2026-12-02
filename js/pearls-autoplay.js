/* t729: the Pearl's film in Journey's What's Included autoplays WITH sound when it scrolls
   at least half into view (the way the star films start). If the browser blocks sound,
   it plays muted and unmutes on the visitor's first tap/click/key anywhere on the page.
   It pauses when it leaves view. If the visitor pauses it, it does not auto-restart until
   they press play again; after it ends it stays stopped. Reduced motion: no autoplay.
   Audio exclusivity is handled in js/media-exclusive.js and js/starclips.js (star 3 is muted
   while Pearl's plays with sound). */
(function(){
  'use strict';
  var v=document.getElementById('pearlsVid');
  if(!v || !('IntersectionObserver' in window)) return;
  if(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var slot=v.closest('.ns-film-slot')||v.parentNode;
  var inView=false, autoPausing=false, userStopped=false, done=false, pendingUnmute=false;

  function start(){
    if(userStopped || done || !inView || !v.paused) return;
    v.preload='auto';
    v.volume=0.6; v.muted=false; v.defaultMuted=false; v.removeAttribute('muted');
    var p=v.play();
    if(p && p.catch) p.catch(function(err){
      if(!inView) return;
      /* sound blocked: play muted now, unmute on the first gesture */
      v.muted=true; pendingUnmute=true;
      var q=v.play(); if(q && q.catch) q.catch(function(){});
    });
  }
  function gesture(e){
    if(!pendingUnmute) return;
    /* a gesture on the Pearl's player itself is the visitor using its controls: leave it to them */
    if(e.target instanceof Element && slot.contains(e.target)){ pendingUnmute=false; return; }
    pendingUnmute=false;
    if(!v.paused && !v.ended && v.muted){ v.muted=false; v.volume=0.6; }
  }
  ['pointerdown','touchstart','keydown','click'].forEach(function(t){ addEventListener(t,gesture,{capture:true,passive:true}); });

  v.addEventListener('pause',function(){
    if(autoPausing){ autoPausing=false; return; }
    if(v.ended) return;
    /* paused by the visitor, or by another film taking the sound */
    userStopped=true; pendingUnmute=false;
  });
  v.addEventListener('play',function(){ userStopped=false; });
  v.addEventListener('ended',function(){ done=true; pendingUnmute=false; });

  var io=new IntersectionObserver(function(es){
    es.forEach(function(en){
      var was=inView;
      inView=en.isIntersecting && en.intersectionRatio>=0.5;
      if(inView && !was) start();
      if(!en.isIntersecting && !v.paused){ autoPausing=true; v.pause(); }
    });
  },{threshold:[0,0.5]});
  io.observe(slot);
})();
