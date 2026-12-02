/* Before/after (Worth the Detour): lazy-load and play the "Old" clip only while on screen. */
(function(){
  var vids=document.querySelectorAll('.examples-ab video[data-autoplay], .inc-hero video[data-autoplay], .sw-one video[data-autoplay], .sw-set video[data-autoplay], .sw-item video[data-autoplay], .latest-work video[data-autoplay]');
  if(!vids.length) return;
  var reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce||!('IntersectionObserver' in window)) return;
  var io=new IntersectionObserver(function(es){es.forEach(function(e){var v=e.target;
    if(e.isIntersecting){if(v.preload!=='auto'){v.preload='auto';}var p=v.play();if(p&&p.catch)p.catch(function(){});}
    else v.pause();});},{rootMargin:'200px 0px'});
  vids.forEach(function(v){v.muted=true;io.observe(v);});
})();
