/* Taste line: static print. After ~2s of actual reading, a red inspector's pencil underline draws once
   under the red phrase. Video end hands off: scrolls to the line, underlines it, rings Request a quote.
   Revert: git tags model-taste-anim-v1-* (typing/spotlight) or model-before-taste-anim-*. */
(function(){
  var line=document.querySelector('.taste-pull, .taste-line'); if(!line) return;
  var red=line.querySelector('.taste-red'); var btn=document.querySelector('.quote-link a');
  var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  var done=false, timer=null;
  function mark(){ if(done) return; done=true; line.classList.add('tl-marked'); }
  line.classList.add('tl-armed'); window.__tasteMark=mark;
  if(line.hasAttribute('data-candy')){ /* candy.js fires mark() as the last step */ }
  else if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){
      es.forEach(function(e){
        if(e.intersectionRatio>=0.9){ if(!timer&&!done) timer=setTimeout(mark,2000); }
        else if(timer){ clearTimeout(timer); timer=null; }
      });
    },{threshold:[0,0.9,1]});
    io.observe(line);
  } else { mark(); }
  var v=document.getElementById('vsl');
  if(v){ v.addEventListener('ended',function(){
    setTimeout(function(){ mark(); if(btn) setTimeout(function(){ btn.classList.add('tl-next'); }, reduce?0:1400); }, reduce?0:700);
  }); }
})();
/* Invite card wax seal: presses once when the card scrolls into view, then idles gently (CSS). */
(function(){
  var seal=document.querySelector('.inv-seal'); if(!seal) return;
  if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if(!('IntersectionObserver' in window)) return;
  seal.classList.add('is-armed');
  var io=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.intersectionRatio>=0.6){ seal.classList.remove('is-armed'); seal.classList.add('is-pressed'); io.disconnect(); } }); },{threshold:[0,0.6,1]});
  io.observe(seal.closest('.inv-card')||seal);
})();
/* Invitation render: subtle fade when it scrolls in. */
(function(){
  var el=document.querySelector('.invite-hero'); if(!el||!('IntersectionObserver' in window)) return;
  if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.classList.add('is-armed');
  var io=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting){ el.classList.add('is-in'); el.classList.remove('is-armed'); io.disconnect(); } }); },{threshold:0.25});
  io.observe(el);
})();
