/* t720/t729: one film with sound at a time.
   - Starting any sound film (SpaceX #vsl, a star film, the Pearl's film, Jobs) pauses every other one.
     A star film counts as started when it is playing unmuted (they autoplay muted first).
   - Jobs (#jobsVid) also pauses and mutes as soon as the SpaceX film is about 25% or more in view.
   Jobs keeps all its other behavior from js/jobs-scroll.js. */
(function(){
  'use strict';
  var jobs=document.getElementById('jobsVid');
  var vsl=document.getElementById('vsl');
  var t2=document.getElementById('tier2'), t2sec=t2&&t2.closest('section');
  var star3=t2sec?t2sec.querySelector('[data-starclip] video'):null;
  function films(){
    return [].slice.call(document.querySelectorAll('#vsl, #pearlsVid, #jobsVid, [data-starclip] video'));
  }
  function stopJobs(){
    if(!jobs) return;
    if(!jobs.paused){ try{ jobs.pause(); }catch(e){} }
    jobs.muted=true;
  }
  function audible(v){ return !v.paused && !v.ended && !v.muted && v.volume>0; }
  function claim(active){
    films().forEach(function(o){
      if(o===active) return;
      if(o===jobs){ if(!o.paused) stopJobs(); return; }
      /* t729: when Pearl's takes the sound, star 3 (Journey) is muted and keeps playing silently */
      if(active.id==='pearlsVid' && o===star3){ o.muted=true; return; }
      if(!o.paused){ try{ o.pause(); }catch(e){} }
    });
  }
  function onSound(e){
    var v=e.target;
    if(!(v instanceof HTMLVideoElement)) return;
    if(films().indexOf(v)<0) return;
    /* #vsl counts as soon as it starts; the Pearl's film, star films and Jobs once they play with sound
       (t729: Pearl's autoplays and may start muted when the browser blocks sound). */
    if(v.id==='vsl'){ if(!v.paused) claim(v); return; }
    if(audible(v)) claim(v);
  }
  document.addEventListener('play', onSound, true);
  document.addEventListener('playing', onSound, true);
  document.addEventListener('volumechange', onSound, true);

  if(jobs && vsl && 'IntersectionObserver' in window){
    var target=vsl.closest('#watch')||vsl;
    var io=new IntersectionObserver(function(es){
      es.forEach(function(en){ if(en.isIntersecting && en.intersectionRatio>=0.25) stopJobs(); });
    },{threshold:[0,.1,.25,.4,.6]});
    io.observe(target);
  }
})();
