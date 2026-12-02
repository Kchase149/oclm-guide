/* t835: Pink's forced-watch moment. Same idea as the Jobs 5s lock (js/jobs-scroll.js):
   when the clip is ~60% in view after a real user scroll, center it, lock scroll until the clip
   ends or 8s pass, with a Skip button. Once per page view. No lock under reduced motion, while
   the book intro is up, or while the Jobs lock holds. */
(function(){
  'use strict';
  var root=document.getElementById('pinks-moment'); if(!root) return;
  var frame=root.querySelector('.pm-frame'), vid=root.querySelector('video'), skip=root.querySelector('.pm-skip');
  var html=document.documentElement, HOLD=8000;
  var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  var used=false, locked=false, timer=0, lastInput=0;
  ['wheel','touchmove','keydown'].forEach(function(t){addEventListener(t,function(){if(!locked) lastInput=Date.now();},{passive:true,capture:true});});
  function block(e){
    if(!locked||e.ctrlKey) return;
    if(e.type==='keydown'){
      if(e.key==='Escape'){release();return;}
      if(![' ','ArrowUp','ArrowDown','PageUp','PageDown','Home','End'].includes(e.key)||(e.key===' '&&e.target.closest&&e.target.closest('button,input,select,textarea,[contenteditable]'))) return;
    }
    /* t980: do not preventDefault — the page must always scroll. */
  }
  function center(){
    var r=(root.querySelector('.pm-stage')||frame).getBoundingClientRect(), y=window.scrollY+r.top-Math.max(0,(innerHeight-r.height)/2);
    var st=html.style,p=st.scrollBehavior; st.scrollBehavior='auto';
    try{window.scrollTo(0,Math.max(0,y));}finally{st.scrollBehavior=p;}
  }
  function release(){
    if(!locked) return; locked=false; clearTimeout(timer);
    html.classList.remove('pinks-pin-lock'); window.__pinksHoldReleased=true;
  }
  function lock(){
    used=locked=true;
    html.style.setProperty('--pm-hold',HOLD/1000+'s');
    center(); html.classList.add('pinks-pin-lock');
    requestAnimationFrame(center);
    try{vid.currentTime=0;}catch(e){}
    var p=vid.play(); if(p&&p.catch) p.catch(function(){});
    timer=setTimeout(release,HOLD);
  }
  function blocked(){
    return used||reduce||html.classList.contains('intro-on')||html.classList.contains('jobs-pin-lock')||Date.now()-lastInput>700;
  }
  vid.addEventListener('ended',release);
  if(skip) skip.addEventListener('click',function(){release();});
  var io=new IntersectionObserver(function(es){
    es.forEach(function(e){
      if(e.isIntersecting){var p=vid.play(); if(p&&p.catch)p.catch(function(){});}
      else if(!locked){try{vid.pause();}catch(_){}}
      if(e.intersectionRatio>=0.6&&!blocked()) lock();
    });
  },{threshold:[0,0.6]});
  io.observe(frame);
  window.__pinksMoment={release:release,state:function(){return {used:used,locked:locked};}};
})();
