/* Photographic bloom: six Polaroids (three left, three right) open below the menu title. */
(function(){'use strict';var s=document.querySelector('.jq');if(!s)return;
 var reduce=matchMedia('(prefers-reduced-motion: reduce)'),small=matchMedia('(max-width:760px)'),locked=false;
 var stage=s.querySelector('.jq-stage')||s;
 function set(p){s.style.setProperty('--bloom',p.toFixed(3));s.classList.toggle('is-open',p>=.82||locked||reduce.matches||small.matches);}
 function update(){
   if(locked||reduce.matches||small.matches){set(1);return;}
   var r=stage.getBoundingClientRect();
   var span=Math.max(140,r.height*0.9);
   set(Math.max(0,Math.min(1,(innerHeight*0.7-r.top)/span)));
 }
 function open(){locked=true;set(1);}
 s.classList.add('has-bloom-js');
 var btn=s.querySelector('.bloom-open');
 if(btn) btn.addEventListener('click',function(){open();});
 var raf=0;function req(){if(!raf)raf=requestAnimationFrame(function(){raf=0;update();});}
 addEventListener('scroll',req,{passive:true});addEventListener('resize',req);update();
})();
