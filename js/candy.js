/* Belief quote (t470). Pinned, scroll-driven reveal in a sticky stage. Words reveal in reading order, phrase by
   phrase (opacity + visibility only, nothing shifts), illustrations with their phrase, then a reading pause and release.
   Fit: measured after fonts load; if the quote is too tall it first tightens its own gaps, and if it still can't fit
   the two paragraphs become successive panels in the same stage. One measured stage height (--tq-vh) drives both the
   CSS layout and the progress math. Recalculated on resize/orientation change, keeping progress. Native scroll only.
   Reduced motion: the complete quotation in normal flow. */
(function(){
  var q=document.querySelector('.taste-pull[data-candy]'); if(!q) return;
  var rest=q.querySelector('.tq-rest'), lead=q.querySelector('.tq-lead'), coda=q.querySelector('.tq-coda');
  q.querySelectorAll('.cw').forEach(function(e){ e.classList.add('cw-done'); });
  if(rest) rest.classList.add('lamp-lit','lamp-done');
  if(window.__tasteMark) window.__tasteMark();
  if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // coda1: the coda is ordinary static text after the pin (no ghosting, no pin); the scroll-through ends on the last
  // words of paragraph two. It moves out of the blockquote so only the quote itself is pinned and scrubbed.
  var codaOut=null; if(coda){ codaOut=coda; coda=null; codaOut.querySelectorAll('.seg').forEach(function(e){ e.classList.remove('seg'); e.classList.add('tq-cl'); e.removeAttribute('data-beat'); });
    codaOut.classList.add('tq-out'); q.parentNode.insertBefore(codaOut,q.nextSibling); }

  // screen-reader copy of the full quotation; the animated stage is hidden from assistive tech
  var sr=document.createElement('span'); sr.className='tq-sr';
  sr.textContent=[lead,rest].map(function(p){ if(!p) return ''; var c=p.cloneNode(true); c.querySelectorAll('svg,.lamp').forEach(function(s){ s.remove(); }); return c.textContent.replace(/\s+/g,' ').trim(); }).join(' ');
  var segs=[].slice.call(q.querySelectorAll('.seg'));
  segs.forEach(function(s){
    var w=document.createTreeWalker(s,NodeFilter.SHOW_TEXT,null), n, list=[];
    while((n=w.nextNode())){ if(n.parentNode.closest('svg')) continue; if(/\S/.test(n.nodeValue)) list.push(n); }
    list.forEach(function(t){ var f=document.createDocumentFragment();
      t.nodeValue.split(/(\s+)/).forEach(function(p){ if(!p) return; if(/^\s+$/.test(p)){ f.appendChild(document.createTextNode(p)); return; }
        var sp=document.createElement('span'); sp.className='rw'; sp.textContent=p; f.appendChild(sp); });
      t.parentNode.replaceChild(f,t); });
    s.__w=[].slice.call(s.querySelectorAll('.rw'));
    s.__art=[].slice.call(s.querySelectorAll('svg.cr, .lamp'));
    s.__lamp=!!s.querySelector('.lamp'); s.__p2=!!(rest&&rest.contains(s));
    s.__len=Math.max(4,s.textContent.replace(/\s+/g,' ').trim().length); });
  // pin6: one full-viewport sticky scene = parchment layer (.tq-scene) + the composition (.tq-comp: text, rosettes, art)
  var stage=document.createElement('div'); stage.className='tq-stage'; stage.setAttribute('aria-hidden','true');
  var scene=document.createElement('div'); scene.className='tq-scene'; var comp=document.createElement('div'); comp.className='tq-comp';
  while(q.firstChild) comp.appendChild(q.firstChild); stage.appendChild(scene); stage.appendChild(comp); q.appendChild(stage); q.appendChild(sr); q.classList.add('pin3');
  // both paragraphs share one wrapper so panels mode can stack them in the same reserved cell (no reflow on swap)
  var pair=document.createElement('div'); pair.className='tq-pair'; if(lead){ lead.parentNode.insertBefore(pair,lead); pair.appendChild(lead); } if(rest) pair.appendChild(rest);

  var GH=0.2, resizing=false, lastP=0, VH=innerHeight, REVEAL=1.8, PAUSE=0, HOLD=0, panels=false, tick=false;
  function weights(){ var l1=0,l2=0; segs.forEach(function(s){ if(s.__p2) l2+=s.__len; else l1+=s.__len; });
    var tot=l1+l2, h=panels?0.12:0, scale=1-h, acc=0;
    segs.forEach(function(s){ var a=acc/tot*scale+(s.__p2?h:0); acc+=s.__len; s.__a=a; s.__b=acc/tot*scale+(s.__p2?h:0); });
    HOLD=h; q.__swap=l1/tot*scale+h/2; }
  // The stage is exactly as tall as the composition and sticks at the vertical centre of the viewport, so the
  // quote arrives directly after the previous section (no blank lead-in) and pins where it will be read.
  var SH=0, TOP=0, D=0, R=1, M0=null, TILE=1600, bgKey='';
  function fits(){ comp.style.height='auto'; var h=comp.offsetHeight; comp.style.height=''; q.__h=h; return h<=VH-16; }
  // The scene paints the page's own parchment (html paper tile + body edge strips), phase-locked to where the page
  // would be at pin start, so it is indistinguishable from the page when pinning starts and (D = whole tiles) at release.
  function bg(){ var r=q.getBoundingClientRect(), y=r.top+scrollY, bt=document.body.getBoundingClientRect().top+scrollY,
      ht=document.documentElement.getBoundingClientRect().top+scrollY, k=[y,bt,ht,r.left,document.documentElement.clientWidth].join();
    if(k===bgKey) return; bgKey=k;
    q.style.setProperty('--tq-py',(ht-y)+'px'); q.style.setProperty('--tq-ey',(bt-y)+'px');
    q.style.setProperty('--tq-bx',(-r.left)+'px'); q.style.setProperty('--tq-bw',document.documentElement.clientWidth+'px'); }
  function measure(){
    VH=innerHeight;
    q.classList.remove('tq-tight','tq-panels','show2'); panels=false;
    [lead,rest,coda].forEach(function(e){ if(e) e.style.fontSize=''; });
    if(!fits()){ q.classList.add('tq-tight');
      // still too tall: scale the quote type down a little (never below 20px lead / 16px body) before splitting it
      var base=[lead,rest,coda].map(function(e){ return e?parseFloat(getComputedStyle(e).fontSize):0; });
      for(var s=0.96; !fits() && s>=0.6; s-=0.04){
        if(lead) lead.style.fontSize=Math.max(20,base[0]*s)+'px'; if(rest) rest.style.fontSize=Math.max(20,base[1]*s)+'px'; if(coda) coda.style.fontSize=Math.max(17,base[2]*s)+'px'; }
      if(!fits()){ [lead,rest,coda].forEach(function(e){ if(e) e.style.fontSize=''; }); q.classList.add('tq-panels'); panels=true; fits(); } }
    SH=Math.ceil(q.__h); var GAPL=Math.round(parseFloat(getComputedStyle(lead||q).fontSize)*1.15); TOP=Math.max(0,Math.min(Math.round((VH-SH)/2),GAPL));
    q.style.setProperty('--tq-sh',SH+'px'); q.style.setProperty('--tq-top',TOP+'px'); q.style.setProperty('--tq-vh',VH+'px');
    REVEAL=(innerWidth<=600?1.6:1.8)+(panels?0.3:0);
    // pinned travel D is a whole number of parchment tiles (1600px) so the scene's texture lines up with the page on release
    D=Math.max(TILE,Math.round(VH*(REVEAL+PAUSE)/TILE)*TILE); R=D*REVEAL/(REVEAL+PAUSE);
    q.style.height=(VH+D)+'px';
    // keep the design's spacing around the quote: the stage's own centring gap (TOP) replaces part of the margin
    if(M0===null){ q.style.marginTop=q.style.marginBottom=''; var cs=getComputedStyle(q); M0=[parseFloat(cs.marginTop)||0,parseFloat(cs.marginBottom)||0]; }
    q.style.marginTop=Math.max(0,GAPL-TOP)+'px'; var nx=q.nextElementSibling, nmt=nx?parseFloat(getComputedStyle(nx).marginTop)||0:0; q.style.marginBottom=(Math.round(GAPL*.7)-nmt-(VH-TOP-SH))+'px';
    bgKey=''; bg();
    weights(); }
  // progress 0 = the moment the stage pins (its natural top reaches TOP); 1 = last word revealed; then PAUSE of pinned hold
  // progress 0 = the scene pins (section top reaches the viewport top); 1 = last word; then the pause; release at D
  function prog(){ return -q.getBoundingClientRect().top/R; }
  window.__tqY=function(f){ return Math.round(q.getBoundingClientRect().top+scrollY+f*R); };
  window.__tqInfo=function(){ return {VH:VH,SH:SH,TOP:TOP,D:D,R:R,panels:panels}; };
  function frame(){ tick=false; bg(); var P=prog(); if(!resizing) lastP=P; P=P<0?0:P>1?1:P;
    if(panels){ var two=P>=q.__swap; q.classList.toggle('show2',two); }
    segs.forEach(function(s){ var t=(P-s.__a)/(s.__b-s.__a); t=t<0?0:t>1?1:t; var W=s.__w, n=W.length;
      s.style.setProperty('--t',t.toFixed(4)); if(s.__lamp&&rest) rest.classList.toggle('lamp-lit',t>0.85);
      for(var i=0;i<n;i++){ var k=t*n-i; k=k<0?0:k>1?1:k; var e=W[i]; e.style.opacity=k>=1?'':(GH+(1-GH)*k).toFixed(3); }
      for(var j=0;j<s.__art.length;j++){ var a=s.__art[j], u=(t-0.15)/0.6; u=u<0?0:u>1?1:u; a.style.opacity=u>=1?'':u.toFixed(3); a.style.visibility=u<=0?'hidden':''; var v=(t-0.12)/0.8; v=v<0?0:v>1?1:v; v=v*v*(3-2*v); a.style.setProperty('--u',v.toFixed(4)); anim(a,v); } }); rosettes(P); }

  // anim2: one rAF timeline driving every drawing with damped springs (nothing snaps or resets). Entrances follow the
  // scroll reveal (spring-smoothed, so they overshoot a touch); once in, each drawing keeps living on its own clock.
  // The lamp is an articulated rig (base, lower arm, upper arm, head) that hops between real dots of the letter i,
  // squashes on landing (the i dips under it), and aims its head; the light cone + pool track where the head points.
  // Transforms/attributes on drawings only; the text and parchment never move. Paused offscreen / tab hidden.
  var NS='http://www.w3.org/2000/svg', R2D=180/Math.PI, D2R=Math.PI/180;
  function cl(x,a,b){ a=a===undefined?0:a; b=b===undefined?1:b; return x<a?a:x>b?b:x; }
  function eio(x){ x=cl(x); return x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2; }
  function st(e,v){ if(e) e.style.setProperty('transform',v,'important'); }
  function og(e,o){ if(e){ e.style.setProperty('transform-box','view-box','important'); e.style.setProperty('transform-origin',o,'important'); } }
  function Sp(x,k,c){ this.x=x; this.v=0; this.t=x; this.k=k||170; this.c=c||14; }
  Sp.prototype.step=function(dt){ var a=this.k*(this.t-this.x)-this.c*this.v; this.v+=a*dt; this.x+=this.v*dt; return this.x; };
  function el(n,a,p){ var e=document.createElementNS(NS,n); for(var k in a) e.setAttribute(k,a[k]); if(p) p.appendChild(e); return e; }
  function rnd(a,b){ return a+Math.random()*(b-a); }
  var arts=[].slice.call(q.querySelectorAll('svg.cr'));
  arts.forEach(function(a,i){ a.__v=0; a.__o=i*1.37+0.4; a.__sc=new Sp(0,260,16); a.style.setProperty('transform-origin','50% 85%','important'); });
  function seg(e){ return e.closest('.seg'); }
  function shown(e){ var s=seg(e); return s?parseFloat(s.style.getPropertyValue('--t')||0):1; }

  // ---------- book: pages are re-drawn as bending paths (curl), staggered ----------
  var bk=q.querySelector('.cr-book');
  if(bk){ var pg0=bk.querySelector('.pg'); bk.__pg=[pg0]; for(var i=0;i<3;i++){ var c=pg0.cloneNode(); c.setAttribute('fill',['#f6ead0','#efe0c0','#f8eed8'][i]); pg0.parentNode.insertBefore(c,pg0.nextSibling); bk.__pg.push(c); }
    bk.__pg.forEach(function(p){ p.style.setProperty('transform','none','important'); }); bk.__f=bk.__pg.map(function(){ return new Sp(0,90,13); }); bk.__next=2.5; bk.__dir=1; }
  function pagePath(k){ // k 0 = lying right, 1 = lying left; curl peaks mid-turn
    var th=k*Math.PI, w=24, ex=28+w*Math.cos(th), s=Math.sin(th), lift=s*9, curl=s*(1-Math.abs(Math.cos(th)))*7;
    var ty=18-lift*.55, by=38-lift*.35, cx=28+(ex-28)*.55;
    return 'M28 20 Q'+cx.toFixed(2)+' '+(15-lift-curl*.4).toFixed(2)+' '+ex.toFixed(2)+' '+ty.toFixed(2)+' L'+(ex+(k<.5?-1:1)*curl*.35).toFixed(2)+' '+by.toFixed(2)+' Q'+cx.toFixed(2)+' '+(34-lift*.6+curl*.25).toFixed(2)+' 28 40 Z'; }

  // ---------- castle flag: path wave ----------
  function flagPath(t,e){ var w=Math.sin(t*4.2)*1.3*e, w2=Math.sin(t*4.2-1.3)*1.1*e, L=10*cl(e*1.2);
    return 'M30 -4 Q'+(30+L*.5).toFixed(2)+' '+(-3.4+w).toFixed(2)+' '+(30+L).toFixed(2)+' '+(-1.6+w2).toFixed(2)+' Q'+(30+L*.5).toFixed(2)+' '+(-.2+w).toFixed(2)+' 30 .6 Z'; }

  // ---------- eye / cloche / compass / reel state ----------
  var eye={lid:new Sp(1,500,26),gx:new Sp(0,60,11),gy:new Sp(0,60,11),next:1.5,blink:3.2};
  var clo={lift:new Sp(0,120,9),tilt:new Sp(0,140,10),next:3.5};
  var cmp={a:new Sp(0,40,5),next:2};
  var reel={w:0,tw:0.9,next:3};

  // ---------- lamp rig ----------
  var comp=q.querySelector('.tq-comp'), lampSeg=q.querySelector('.lamp')?seg(q.querySelector('.lamp')):null;
  var fx=el('svg',{'class':'tq-lampfx','aria-hidden':'true'}); comp.appendChild(fx);
  var defs=el('defs',{},fx);
  var beamG=el('linearGradient',{id:'tqBeam',gradientUnits:'userSpaceOnUse'},defs); el('stop',{offset:'0','stop-color':'#ffd27a','stop-opacity':'.5'},beamG); el('stop',{offset:'1','stop-color':'#ffd27a','stop-opacity':'0'},beamG);
  var pg=el('radialGradient',{id:'tqPool'},defs); el('stop',{offset:'0','stop-color':'#ffcf6e','stop-opacity':'.6'},pg); el('stop',{offset:'1','stop-color':'#ffcf6e','stop-opacity':'0'},pg);
  var pool=el('ellipse',{fill:'url(#tqPool)'},fx), beam=el('path',{fill:'url(#tqBeam)'},fx);
  var rig=el('g',{},fx), ink='#2d241c';
  var gBase=el('g',{},rig);
  el('path',{d:'M-11 0 Q-11 -6.4 0 -6.8 Q11 -6.4 11 0 Z',fill:'#f3e6c9',stroke:ink,'stroke-width':'1.9','stroke-linejoin':'round'},gBase);
  el('path',{d:'M-12.5 0 H12.5',stroke:ink,'stroke-width':'2.4','stroke-linecap':'round'},gBase);
  var arm1=el('path',{fill:'none',stroke:ink,'stroke-width':'2.4','stroke-linecap':'round'},rig), arm1b=el('path',{fill:'none',stroke:ink,'stroke-width':'1','stroke-linecap':'round'},rig);
  var arm2=el('path',{fill:'none',stroke:ink,'stroke-width':'2.4','stroke-linecap':'round'},rig), arm2b=el('path',{fill:'none',stroke:ink,'stroke-width':'1','stroke-linecap':'round'},rig);
  var j0=el('circle',{r:'2.2',fill:ink},rig), j1=el('circle',{r:'2.4',fill:ink},rig), j2=el('circle',{r:'2',fill:ink},rig);
  var head=el('g',{},rig);
  var bulb=el('ellipse',{cx:'0',cy:'-12.6',rx:'6.4',ry:'2.4',fill:'#fff3c4'},head);
  var shade=el('g',{},head); el('path',{d:'M-2.6 2.2 L2.6 2.2 L8.6 -11.6 Q0 -14.6 -8.6 -11.6 Z',fill:'#BD2333',stroke:ink,'stroke-width':'2','stroke-linejoin':'round'},shade); head.appendChild(bulb);
  el('path',{d:'M-7.4 -12.2 Q0 -14.6 7.4 -12.2',fill:'none',stroke:'#f3e6c9','stroke-width':'1.4','stroke-linecap':'round'},head);
  el('path',{d:'M-1.5 -2 L-4.5 -8',fill:'none',stroke:'#fff','stroke-opacity':'.55','stroke-width':'1.3','stroke-linecap':'round'},head);
  var L1=19, L2=17;
  var lamp={on:false,op:new Sp(0,120,16),x:0,y:0,f:new Sp(1,160,15),a1:new Sp(-16,230,21),a2:new Sp(64,230,21),hd:new Sp(70,150,12),
    sx:new Sp(1,420,15),sy:new Sp(1,420,15),gx:new Sp(0,55,12),gy:new Sp(0,55,12),light:new Sp(1,200,20),
    st:'rest',t0:0,from:null,to:null,cur:null,dwell:2,looks:0,nextLook:0.6,flick:rnd(5,9),dip:new Sp(0,380,13),S:1,face:new Sp(0,90,13),tilt:new Sp(0,120,9),lean:new Sp(0,120,10),yo:new Sp(0,260,14),rt:[],lift:0,core:0};
  var dots=[], wordsR=[];
  // wrap the letter i (never after f, to keep ligatures intact) so it can dip, and find each glyph's dot by rendering it
  var cv=document.createElement('canvas'), cx2=cv.getContext('2d');
  [].forEach.call(q.querySelectorAll('.tq-pair .rw'),function(w){ if(w.closest('svg')) return; var t=w.textContent; if(!/i/.test(t)) return;
    var h=''; for(var i=0;i<t.length;i++){ var ch=t[i]; h+=(ch==='i'&&t[i-1]!=='f')?'<span class="tq-i">i</span>':ch.replace(/&/g,'&amp;').replace(/</g,'&lt;'); } w.innerHTML=h; });
  var iEls=[].slice.call(q.querySelectorAll('.tq-pair .tq-i')); var iLine=iEls.filter(function(e){ return e.closest('.lamp-line'); }); if(iLine.length) iEls=iLine;
  var dotCache={};
  function dotOf(cs){ var font=cs.fontStyle+' '+cs.fontWeight+' '+cs.fontSize+' '+cs.fontFamily; if(dotCache[font]) return dotCache[font];
    var fs=parseFloat(cs.fontSize), Z=4, W=Math.ceil(fs*1.2*Z), H=Math.ceil(fs*1.6*Z); cv.width=W; cv.height=H;
    cx2.clearRect(0,0,W,H); cx2.font=font.replace(cs.fontSize,(fs*Z)+'px'); cx2.fillStyle='#000'; cx2.textBaseline='alphabetic';
    var base=Math.round(fs*1.2*Z), ox=Math.round(fs*.2*Z); cx2.fillText('i',ox,base); var m=cx2.measureText('i');
    var d=cx2.getImageData(0,0,W,H).data, top=-1, xs=0, n=0;
    for(var y=0;y<H&&top<0;y++) for(var x=0;x<W;x++) if(d[(y*W+x)*4+3]>110){ top=y; break; }
    if(top>=0){ for(var y2=top;y2<top+Math.max(2,fs*.08*Z);y2++) for(var x2=0;x2<W;x2++) if(d[(y2*W+x2)*4+3]>110){ xs+=x2; n++; } }
    var bot=top; if(top>=0){ for(var y3=top;y3<H;y3++){ var any=0; for(var x3=0;x3<W;x3++) if(d[(y3*W+x3)*4+3]>110){ any=1; break; } if(!any){ bot=y3; break; } } }
    var asc=(m.fontBoundingBoxAscent||fs*.9*Z);
    var r={dx:n?(xs/n-ox)/Z:fs*.25, dy:top>=0?(top-base)/Z:-fs*.62, db:bot>top?(bot-base)/Z:-fs*.5, asc:asc/Z}; dotCache[font]=r; return r; }
  function layoutDots(){ var o=comp.getBoundingClientRect(); dots=iEls.map(function(e){ var r=e.getBoundingClientRect(), cs=getComputedStyle(e), D=dotOf(cs), fs=parseFloat(cs.fontSize);
      var top=r.top-o.top, base=top+D.asc;
      return {e:e,x:r.left-o.left+D.dx,y:base+D.dy,yb:base+D.db,base:base,ob:D.asc,db:D.db,fs:fs,col:cs.color}; });
    artR=arts.concat([].slice.call(q.querySelectorAll('.cw-walt .cr, .tq-rest .cr'))).map(function(a){ var r=a.getBoundingClientRect(); return {l:r.left-o.left,r:r.right-o.left,t:r.top-o.top,b:r.bottom-o.top}; }).filter(function(b){ return b.r>b.l; });
    wordsR=[].slice.call(q.querySelectorAll('.tq-comp .rw')).map(function(w){ var r=w.getBoundingClientRect(); return {e:w,x:r.left-o.left+r.width/2,y:r.top-o.top+r.height*.55,l:r.left-o.left,r:r.right-o.left,t:r.top-o.top+r.height*.12,b:r.bottom-o.top-r.height*.2}; });
    dots.forEach(function(d){ var hw=d.fs*.95, top=d.y-d.fs*2.2, m=d.fs*.25; d.clear=!wordsR.some(function(w){ return w.e!==d.e.closest('.rw')&&w.r>d.x-hw&&w.l<d.x+hw&&w.b>top&&w.t<d.y-2; })&&!hitArt(d.x-hw,d.x+hw,top,d.y,m); });
    if(lamp.cur){ var d=dots.filter(function(d){ return d.e===lamp.cur.e; })[0]; if(d){ lamp.cur=d; if(lamp.st==='rest'){ lamp.x=d.x; lamp.y=d.y; } } } }
  var artR=[];
  function hitArt(l,r,t,b,m){ return artR.some(function(a){ return a.r+m>l&&a.l-m<r&&a.b+m>t&&a.t-m<b; }); }
  function pathClear(a,b,H){ for(var i=1;i<10;i++){ var k=i/10, x=a.x+(b.x-a.x)*k, y=a.y+(b.y-a.y)*k-H*Math.sin(Math.PI*k), hw=a.fs*.9; if(hitArt(x-hw,x+hw,y-a.fs*2.1,y,a.fs*.15)) return false; } return true; }
  function hopH(a,b){ return a.fs*.8+Math.hypot(b.x-a.x,b.y-a.y)*.22+Math.max(0,a.y-b.y)*.6; }
  function contactY(d){ var q2=d.e.__sq===undefined?1:d.e.__sq; return d.yb-(d.yb-d.y)*q2; }
  function ok(d){ return d.clear&&shown(d.e)>=.98; }
  function pickNext(){ var c=lamp.cur, best=[], S=lamp.S;
    dots.forEach(function(d){ if(d===c||!ok(d)) return; var dist=Math.hypot(d.x-c.x,d.y-c.y); if(dist>c.fs*1.6&&dist<c.fs*8.5&&pathClear(c,d,hopH(c,d))) best.push(d); });
    if(!best.length) dots.forEach(function(d){ if(d!==c&&ok(d)&&Math.hypot(d.x-c.x,d.y-c.y)<c.fs*14&&pathClear(c,d,hopH(c,d))) best.push(d); });
    return best.length?best[Math.floor(Math.random()*best.length)]:null; }
  function lookAt(){ var c=lamp.cur, cand=wordsR.filter(function(w){ return shown(w.e)>=.5&&Math.hypot(w.x-c.x,w.y-c.y)<c.fs*9&&Math.abs(w.x-c.x)>c.fs*.8; });
    var low=cand.filter(function(w){ return w.y>c.y-c.fs*.2; }); if(low.length) cand=low; var w=cand.length?cand[Math.floor(Math.random()*cand.length)]:{x:c.x+c.fs*3,y:c.y+c.fs*1.5}; lamp.gx.t=w.x; lamp.gy.t=w.y; }
  function enter(){ var first=dots.filter(function(d){ return d.clear&&lampSeg&&lampSeg.contains(d.e); })[0]||dots.filter(function(d){ return d.clear; })[0]||dots[0]; if(!first) return;
    lamp.on=true; lamp.cur=first; lamp.S=first.fs*(innerWidth<=600?1.8:2.1)/52; lamp.from={x:first.x+first.fs*4,y:first.y-first.fs*3}; lamp.to=first; lamp.st='air'; lamp.t0=lamp.time; lamp.dur=.75; lamp.H=first.fs*1.2;
    lamp.from.fs=first.fs; lamp.x=lamp.from.x; lamp.y=lamp.from.y; lamp.f.x=lamp.f.t=-1; lamp.gx.x=lamp.gx.t=first.x; lamp.gy.x=lamp.gy.t=first.y+first.fs; lamp.a1.x=-6; lamp.a2.x=40; }
  function fk(){ // forward kinematics in rig space (y up = negative)
    var a1=lamp.a1.x*D2R, a2=(lamp.a1.x+lamp.a2.x)*D2R, p0={x:0,y:-6.4}, p1={x:p0.x+L1*Math.sin(a1),y:p0.y-L1*Math.cos(a1)}, p2={x:p1.x+L2*Math.sin(a2),y:p1.y-L2*Math.cos(a2)};
    return {p0:p0,p1:p1,p2:p2}; }
  // gesture library (after Luxo Jr. / the Pixar logo): stomp the i, freeze, turn to the viewer, curious tilt,
  // head shake, approving nod, startle, sniff/peer and read a word with the light. Routines vary; never a fixed loop.
  function wordNear(c,low){ if(Math.random()<.85) low=true; var cand=wordsR.filter(function(w){ return shown(w.e)>=.5&&Math.hypot(w.x-c.x,w.y-c.y)<c.fs*8&&Math.abs(w.x-c.x)>c.fs*.7&&(!low||w.y>c.y-c.fs*.2); }); return cand.length?cand[Math.floor(Math.random()*cand.length)]:{x:c.x+c.fs*2.5,y:c.y+c.fs*1.2}; }
  function gaze(w){ lamp.gx.t=w.x; lamp.gy.t=w.y; }
  var G={
    hold:function(d){ return {d:d}; },
    stomp:function(){ var hit=0; return {d:.62,run:function(u){ var P=lamp, fs=P.cur.fs;
      if(u<.38){ P.a1.t=-36; P.a2.t=110; P.lean.t=7; P.lift=0; P.gx.t=P.cur.x+fs*1.2; P.gy.t=P.cur.y+fs*.9; }
      else if(u<.62){ var k=(u-.38)/.24; P.lift=fs*.32*Math.sin(k*Math.PI/2); P.a1.t=-6; P.a2.t=34; P.lean.t=-3; }
      else if(u<.72){ var k2=(u-.62)/.1; P.lift=fs*.32*(1-k2*k2); P.a1.t=-10; P.a2.t=44; }
      else { P.lift=0; if(!hit){ hit=1; P.cur.e.__sqT=Math.max(.4,(P.cur.e.__sqT||1)-.2); P.a1.v-=260; P.a2.v+=420; P.light.v-=6; } P.a1.t=-34; P.a2.t=104; P.lean.t=6; } },off:function(){ lamp.lift=0; lamp.lean.t=0; }}; },
    viewer:function(d){ return {d:d,gz:1,on:function(){ lamp.face.t=1; },run:function(u){ lamp.tilt.t=u>.35?15*Math.sin(Math.min(1,(u-.35)*2.5)*Math.PI/2):0; }}; },
    unview:function(){ return {d:.4,gz:1,on:function(){ lamp.face.t=0; lamp.tilt.t=0; }}; },
    shake:function(){ return {d:.7,gz:1,run:function(u,t){ lamp.tilt.t=Math.sin(t*22)*13*(1-u); }}; },
    nod:function(){ return {d:.8,run:function(u,t){ var b=Math.max(0,Math.sin(t*14))*(1-u); lamp.lean.t=b*7; lamp.tilt.t=b*11; },off:function(){ lamp.lean.t=0; lamp.tilt.t=0; }}; },
    read:function(){ var w; return {d:rnd(1.4,2.2),on:function(){ w=wordNear(lamp.cur,true); gaze(w); lamp.lean.t=8; },run:function(u,t){ lamp.gx.t=w.x+Math.sin(t*1.6)*lamp.cur.fs*1.4; },off:function(){ lamp.lean.t=0; }}; },
    sniff:function(){ var w; return {d:1.1,on:function(){ w=wordNear(lamp.cur,true); gaze(w); },run:function(u,t){ lamp.lean.t=12+Math.sin(t*26)*3; lamp.tilt.t=Math.sin(t*26)*3; },off:function(){ lamp.lean.t=0; lamp.tilt.t=0; }}; },
    startle:function(){ return {d:.6,on:function(){ lamp.yo.v-=240; lamp.sy.v+=8; lamp.sx.v-=4; lamp.a1.v+=300; lamp.a2.v-=420; },run:function(u){ lamp.lean.t=-8*(1-u); }}; },
    glance:function(){ var ev=G.__ev; return {d:.9,on:function(){ lamp.face.t=0; if(ev) gaze(ev); },run:function(u){ lamp.tilt.t=u>.4?9:0; },off:function(){ lamp.tilt.t=0; }}; },
    look:function(){ return {d:rnd(.6,1.1),on:function(){ gaze(wordNear(lamp.cur,Math.random()<.7)); }}; } };
  function routine(){ var r=Math.random(), seq;
    if(lamp.core){ lamp.core=0; seq=[G.hold(.25),G.stomp(),G.stomp()]; if(Math.random()<.6) seq.push(G.stomp()); seq.push(G.hold(.45),{d:.5,run:function(){ lamp.a1.t=-10; lamp.a2.t=52; lamp.lean.t=-4; },off:function(){ lamp.lean.t=0; }},G.viewer(1.4),G.unview(),G.read(),G.nod()); seq.push({d:.01,off:function(){ lamp.dwell=0; }}); return seq; }
    if(r<.24) seq=[G.stomp(),G.hold(.2),G.stomp(),G.hold(.55),G.viewer(1.5),G.unview(),G.look(),G.nod()];
    else if(r<.44) seq=[G.look(),G.read(),G.nod(),G.hold(.4)];
    else if(r<.6) seq=[G.sniff(),G.hold(.3),G.startle(),G.look(),G.look()];
    else if(r<.78) seq=[G.viewer(1.2),G.shake(),G.unview(),G.read()];
    else seq=[G.look(),G.hold(.5),G.viewer(1),G.unview(),G.look(),G.nod()];
    seq.push({d:.01,off:function(){ lamp.dwell=0; }}); return seq; }
  function emit(a){ var o=comp.getBoundingClientRect(), r=a.getBoundingClientRect(); G.__ev={x:r.left-o.left+r.width/2,y:r.top-o.top+r.height/2};
    if(lamp.on&&lamp.st==='rest'&&lamp.rt.length>1&&Math.random()<.6&&Math.hypot(G.__ev.x-lamp.x,G.__ev.y-lamp.y)<lamp.cur.fs*16) lamp.rt.splice(1,0,G.glance()); }
  function lampFrame(dt,time){
    lamp.time=time; var want=lampSeg?shown(lampSeg)>.6:true;
    if(want&&!lamp.on&&dots.length) enter();
    lamp.op.t=want&&lamp.on?1:0; var op=lamp.op.step(dt); if(!want&&op<.02){ lamp.on=false; }
    fx.style.opacity=op.toFixed(3); if(!lamp.on&&op<.02){ fx.style.visibility='hidden'; return; } fx.style.visibility='';
    var S=lamp.S, P=lamp, k;
    if(P.st==='rest'){ P.x=P.cur.x; P.y=contactY(P.cur);
      var br=Math.sin(time*2.1+.5)*2; P.a1.t=-16+br+P.lean.x; P.a2.t=64-br*1.3-P.lean.x*1.2; P.sx.t=1; P.sy.t=1;
      if(!P.rt.length&&P.dwell>0) P.rt=routine(); var g=P.rt[0];
      if(g){ if(g.t0===undefined){ g.t0=time; if(g.on) g.on(); } var u=(time-g.t0)/g.d; if(g.run) g.run(u,time-g.t0); if(u>=1){ if(g.off) g.off(); P.rt.shift(); } if(!g.gz&&P.face.x<.3) P.f.t=P.gx.t>=P.x?1:-1; }
      else { P.face.t=0; P.tilt.t=0; P.lean.t=0; var n=pickNext(); if(n){ P.to=n; P.st='crouch'; P.t0=time; P.f.t=n.x>=P.x?1:-1; P.gx.t=n.x; P.gy.t=n.y; } else P.dwell=1; } }
    else if(P.st==='crouch'){ k=(time-P.t0)/.34; P.a1.t=-38; P.a2.t=112; P.lean.t=6; P.x=P.cur.x; P.y=contactY(P.cur); P.lift=0;
      if(k>=1){ P.st='push'; P.t0=time; } }
    else if(P.st==='push'){ k=(time-P.t0)/.1; P.a1.t=-2; P.a2.t=26; P.lean.t=-4; P.x=P.cur.x; P.y=contactY(P.cur); P.lift=0;
      if(k>=1){ P.st='air'; P.t0=time; P.from={x:P.cur.x,y:contactY(P.cur),fs:P.cur.fs}; var d=Math.hypot(P.to.x-P.from.x,P.to.y-P.from.y); P.dur=.5+d/1100; P.H=hopH(P.from,P.to); } }
    else if(P.st==='air'){ k=cl((time-P.t0)/P.dur); var x0=P.from.x,y0=P.from.y,x1=P.to.x,y1=contactY(P.to), ke=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;
      P.x=x0+(x1-x0)*ke; P.y=y0+(y1-y0)*ke; P.lift=P.H*Math.sin(Math.PI*Math.pow(k,.9)); P.lean.t=0;
      if(k<.35){ P.a1.t=-4; P.a2.t=30; } else if(k<.62){ P.a1.t=-24; P.a2.t=86; } else { P.a1.t=-6; P.a2.t=34; }
      P.gx.t=x1+(x1-x0)*.1; P.gy.t=y1+P.cur.fs*.6;
      if(k>=1){ P.st='land'; P.t0=time; P.cur=P.to; P.lift=0; P.y=contactY(P.cur); P.cur.e.__sqT=.82; P.light.v-=5; } }
    else if(P.st==='land'){ P.x=P.cur.x; P.y=contactY(P.cur); P.lift=0; k=(time-P.t0)/.5; P.a1.t=k<.3?-36:-16; P.a2.t=k<.3?108:64; P.lean.t=k<.3?5:0;
      if(k>=1){ P.st='rest'; P.dwell=1; P.rt=[]; P.core=1; } }
    // flicker (secondary action)
    P.flick-=dt; P.light.t=1; if(P.flick<0){ var fk2=-P.flick; P.light.t=fk2<.08?.25:fk2<.16?1:fk2<.22?.4:1; if(fk2>.3) P.flick=rnd(6,12); }
    // the i compresses under the lamp (scaleY about its baseline) and slowly recovers once it leaves
    dots.forEach(function(d){ var e=d.e; if(e.__sq===undefined){ e.__sq=1; e.__sv=0; e.__sqT=1; }
      var here=P.cur===d&&P.st!=='air'&&op>.5; if(!here) e.__sqT=Math.min(1,e.__sqT+dt*.6);
      var a=520*(e.__sqT-e.__sq)-48*e.__sv; e.__sv+=a*dt; e.__sq+=e.__sv*dt; if(e.__sq>1) { e.__sq=1; e.__sv=0; }
      if(Math.abs(1-e.__sq)<.002&&e.__sqT>=1){ if(e.__on){ e.style.removeProperty('clip-path'); e.__on=0; if(e.__dot) e.__dot.setAttribute('opacity','0'); } }
      else { e.__on=1; var cut=(d.ob+d.db+.4).toFixed(2); e.style.setProperty('clip-path','inset('+cut+'px -4px -12px -4px)','important');
        if(!e.__dot){ e.__dot=el('ellipse',{fill:d.col}); fx.appendChild(e.__dot); } var r0=(d.yb-d.y)/2, sq=Math.max(.5,e.__sq), ry=r0*sq, rx=r0*(1+(1-sq)*.75);
        e.__dot.setAttribute('cx',d.x.toFixed(2)); e.__dot.setAttribute('cy',(d.yb-ry).toFixed(2)); e.__dot.setAttribute('rx',rx.toFixed(2)); e.__dot.setAttribute('ry',ry.toFixed(2)); e.__dot.setAttribute('opacity','1'); } });
    ['f','a1','a2','sx','sy','gx','gy','light','face','tilt','lean','yo'].forEach(function(n){ P[n].step(dt); });
    var f=P.f.x, fsg=f>=0?1:-1, sx=1, sy=1, X=P.x, Y=P.y-P.lift;
    var K=fk(); // aim head at gaze point
    function W(p){ return {x:X+p.x*S*f*sx, y:Y+p.y*S*sy}; }
    var p2w=W(K.p2), dx=(P.gx.x-p2w.x)/(S*Math.max(.25,Math.abs(f))*sx)*fsg, dy=(P.gy.x-p2w.y)/(S*sy);
    var want2=Math.atan2(dx,-dy)*R2D, rel=want2-(P.a1.x+P.a2.x); while(rel>180) rel-=360; while(rel<-180) rel+=360;
    P.hd.t=cl(rel,-20,150)*(1-cl(P.face.x))+cl(P.face.x)*(150-(P.a1.x+P.a2.x)); P.hd.step(dt);
    var ha=P.a1.x+P.a2.x+P.hd.x+P.tilt.x;
    rig.setAttribute('transform','translate('+X.toFixed(2)+' '+Y.toFixed(2)+') scale('+(S*f*sx).toFixed(4)+' '+(S*sy).toFixed(4)+')');
    function seg2(a,b,o){ var nx=-(b.y-a.y), ny=b.x-a.x, l=Math.hypot(nx,ny)||1; nx*=o/l; ny*=o/l; return 'M'+(a.x+nx).toFixed(2)+' '+(a.y+ny).toFixed(2)+'L'+(b.x+nx).toFixed(2)+' '+(b.y+ny).toFixed(2); }
    arm1.setAttribute('d',seg2(K.p0,K.p1,0)); arm1b.setAttribute('d',seg2(K.p0,K.p1,2.6)); arm2.setAttribute('d',seg2(K.p1,K.p2,0)); arm2b.setAttribute('d',seg2(K.p1,K.p2,-2.6));
    j0.setAttribute('cx',K.p0.x); j0.setAttribute('cy',K.p0.y); j1.setAttribute('cx',K.p1.x.toFixed(2)); j1.setAttribute('cy',K.p1.y.toFixed(2)); j2.setAttribute('cx',K.p2.x.toFixed(2)); j2.setAttribute('cy',K.p2.y.toFixed(2));
    head.setAttribute('transform','translate('+K.p2.x.toFixed(2)+' '+K.p2.y.toFixed(2)+') rotate('+ha.toFixed(2)+')');
    // light: cone from the shade mouth along the head's direction, pool where it lands
    var hr=ha*D2R, mouth={x:K.p2.x+12.6*Math.sin(hr),y:K.p2.y-12.6*Math.cos(hr)}, m2={x:K.p2.x+40*Math.sin(hr),y:K.p2.y-40*Math.cos(hr)};
    var Mw=W(mouth), M2=W(m2), ux=M2.x-Mw.x, uy=M2.y-Mw.y, ul=Math.hypot(ux,uy)||1; ux/=ul; uy/=ul;
    var Lb=Math.max(P.cur.fs*2.5,Math.hypot(P.gx.x-Mw.x,P.gy.x-Mw.y)+P.cur.fs*.6), spread=Math.tan(19*D2R), nx=-uy, ny=ux, hw=6.2*S;
    var ex=Mw.x+ux*Lb, ey=Mw.y+uy*Lb, w2=hw+Lb*spread, inten=cl(P.light.x,0,1.2)*(P.st==='air'?.55:1)*(1-.8*cl(P.face.x));
    beam.setAttribute('d','M'+(Mw.x+nx*hw).toFixed(1)+' '+(Mw.y+ny*hw).toFixed(1)+'L'+(ex+nx*w2).toFixed(1)+' '+(ey+ny*w2).toFixed(1)+'Q'+(ex+ux*w2*.35).toFixed(1)+' '+(ey+uy*w2*.35).toFixed(1)+' '+(ex-nx*w2).toFixed(1)+' '+(ey-ny*w2).toFixed(1)+'L'+(Mw.x-nx*hw).toFixed(1)+' '+(Mw.y-ny*hw).toFixed(1)+'Z');
    beamG.setAttribute('x1',Mw.x.toFixed(1)); beamG.setAttribute('y1',Mw.y.toFixed(1)); beamG.setAttribute('x2',ex.toFixed(1)); beamG.setAttribute('y2',ey.toFixed(1));
    beam.setAttribute('opacity',(.2*inten).toFixed(3));
    var px=Mw.x+ux*(Lb-P.cur.fs*.6), py=Mw.y+uy*(Lb-P.cur.fs*.6);
    pool.setAttribute('cx',px.toFixed(1)); pool.setAttribute('cy',py.toFixed(1)); pool.setAttribute('rx',(w2*1.1).toFixed(1)); pool.setAttribute('ry',(w2*.55).toFixed(1)); pool.setAttribute('opacity',(.22*inten).toFixed(3));
    bulb.setAttribute('opacity',(.45+.55*cl(P.light.x)).toFixed(3)); var fc=cl(P.face.x); bulb.setAttribute('ry',(2.4+4*fc).toFixed(2)); bulb.setAttribute('cy',(-12.6+3*fc).toFixed(2)); shade.setAttribute('transform','scale(1 '+(1-.42*fc).toFixed(3)+')'); }

  // per-drawing acting: each has a resting idle plus occasional "beats" with anticipation and follow-through
  function beat(o,min,max){ o.next-=o.__dt; if(o.next<=0){ o.next=rnd(min,max); return true; } return false; }
  var cup={sp:new Sp(1,160,9),tw:0,next:2.5}, pen={k:0,ph:'draw',t0:0,lift:new Sp(0,140,12),tilt:new Sp(0,110,9),pop:new Sp(1,300,10),next:0};
  var cst={fw:0,next:4}, bkx={hop:new Sp(0,220,11),next:3,flut:0}, rl={next:3,ext:new Sp(0,60,8)};
  clo.peek=new Sp(0,140,12); clo.ev=0;
  function render(dt,t){
    for(var i=0;i<arts.length;i++){ var a=arts[i], v=a.__v, c=a.classList, o=a.__o, e;
      a.__sc.t=v>.05?Math.min(1,v*1.4):0; e=cl(a.__sc.step(dt),0,1.25); var par=(1-cl(v))*6, tt=t+o, on=cl(e), live=v>=1, extra='';
      if(c.contains('cr-book')){ bkx.__dt=dt; if(live&&beat(bkx,3.5,6.5)){ bkx.flut=t; bkx.hop.v-=60; emit(a); }
        var fl=t-bkx.flut, flut=live&&fl<1.3;
        bk.__pg.forEach(function(p,j){ var sp=bk.__f[j], tg;
          if(!live) tg=cl((v-.25-j*.15)/.25); else if(flut) tg=fl>j*.12&&fl<.55+j*.12?1:0; else tg=(Math.sin(tt*.7+j*.35)>.92)?1:0;
          sp.t=tg; var kk=cl(sp.step(dt),-.05,1.05); p.setAttribute('d',pagePath(cl(kk))); p.setAttribute('fill-opacity',(1-.25*Math.sin(cl(kk)*Math.PI)).toFixed(3)); });
        extra=' translateY('+bkx.hop.step(dt).toFixed(2)+'px) rotate('+(Math.sin(tt*1.1)*2*on).toFixed(2)+'deg)'; }
      else if(c.contains('cr-castle')){ var fl2=a.querySelector('.flg'); fl2.style.setProperty('transform','none','important'); fl2.setAttribute('d',flagPath(tt,cl((v-.5)*2.5)));
        cst.__dt=dt; if(live&&beat(cst,4.5,8)){ cst.fw=t; emit(a); } var fwp=t-cst.fw, fw=a.querySelector('.fw');
        if(fw){ var b=fwp<1.1?fwp/1.1:1; og(fw,'50px 0px'); fw.style.setProperty('opacity',(b<1?Math.sin(b*Math.PI):0).toFixed(3),'important'); st(fw,'scale('+(.4+b*1.1).toFixed(3)+') rotate('+(b*20).toFixed(1)+'deg)'); }
        var tw=(Math.sin(tt*2.7)+Math.sin(tt*4.3+1))*.25+.5; st(a.querySelector('.spk'),'scale('+(cl((v-.7)*5)*(.55+.6*tw*tw+(fwp<.3?.8*(1-fwp/.3):0))).toFixed(3)+') rotate('+(tt*35%360).toFixed(1)+'deg)'); }
      else if(c.contains('cr-pencil')){ // a pencil that draws a perfect circle by itself, admires it, taps, then redraws
        var ring=a.querySelector('.ring'), pg2=a.querySelector('.pen'), P2=pen;
        if(!live){ P2.k=cl((v-.2)/.7); P2.ph='draw'; P2.t0=t; } else {
          var el2=t-P2.t0;
          if(P2.ph==='draw'){ P2.k=Math.min(1,P2.k+dt/1.5); var ease=P2.k; P2.lift.t=0; P2.tilt.t=0; if(P2.k>=1){ P2.ph='admire'; P2.t0=t; P2.pop.v+=6; emit(a); } }
          else if(P2.ph==='admire'){ P2.lift.t=7; P2.tilt.t=el2<1.4?Math.sin(el2*5)*10:0; if(el2>1.6){ P2.ph='tap'; P2.t0=t; } }
          else if(P2.ph==='tap'){ P2.lift.t=el2%0.3<.15?0:5; if(el2>.62){ P2.ph='erase'; P2.t0=t; P2.pop.v-=4; } }
          else if(P2.ph==='erase'){ P2.lift.t=9; P2.tilt.t=-12; P2.k=Math.max(0,1-el2/.9); if(el2>1.5){ P2.ph='draw'; P2.k=0; P2.t0=t; } } }
        var kE=P2.ph==='draw'?(P2.k<.5?2*P2.k*P2.k:1-Math.pow(-2*P2.k+2,2)/2):P2.k;
        ring.setAttribute('stroke-dasharray','1 1'); ring.setAttribute('stroke-dashoffset',(1-kE).toFixed(4)); ring.style.setProperty('opacity',P2.ph==='erase'?cl(P2.k*1.5).toFixed(3):'1','important');
        var ang=(P2.ph==='draw'?kE:(P2.ph==='erase'?1:1))*Math.PI*2-Math.PI/2, px=26+14*Math.cos(ang), py=27+14*Math.sin(ang), lf=P2.lift.step(dt), tl=P2.tilt.step(dt);
        if(P2.ph!=='draw'){ px=26+14*Math.cos(-Math.PI/2)+6; py=13; }
        pg2.setAttribute('transform','translate('+px.toFixed(2)+' '+(py-lf).toFixed(2)+') rotate('+(tl+Math.sin(kE*Math.PI*2)*8).toFixed(2)+')');
        var pp=P2.pop.step(dt); og(ring,'26px 27px'); st(ring,'scale('+pp.toFixed(3)+')'); }
      else if(c.contains('cr-cloche')){ clo.__dt=dt; clo.next-=dt;
        if(live&&clo.next<=0){ clo.next=rnd(3,6); clo.ev=t; emit(a); }
        var ce=t-clo.ev, lift, pk=0;
        if(!live) lift=cl((v-.4)/.5)*10; else if(ce<.25) lift=-1.5; else if(ce<1.9) lift=13; else if(ce<2.3) lift=3; else lift=Math.max(0,Math.sin(tt*1.3))*2.5;
        if(live&&ce>.45&&ce<1.6) pk=1; clo.lift.t=lift; var lf2=clo.lift.step(dt); clo.peek.t=pk; var pkv=clo.peek.step(dt);
        clo.tilt.t=lf2*.9; var tl2=clo.tilt.step(dt)+(ce<.25?Math.sin(ce*80)*3:0);
        st(a.querySelector('.dome'),'translate('+(lf2*.2).toFixed(2)+'px,'+(-lf2).toFixed(2)+'px) rotate('+tl2.toFixed(2)+'deg)');
        var pe=a.querySelector('.peek'); if(pe){ pe.style.setProperty('opacity',cl(pkv*1.3).toFixed(3),'important'); st(pe,'translateY('+((1-cl(pkv))*5).toFixed(2)+'px)'); var lx=Math.sin(ce*5)*1.1; [].forEach.call(pe.querySelectorAll('.pp'),function(q2){ st(q2,'translateX('+lx.toFixed(2)+'px)'); }); }
        var sm=a.querySelector('.stm'); if(sm){ sm.style.setProperty('opacity',(cl(lf2/12)*.7).toFixed(3),'important'); sm.style.setProperty('stroke-dashoffset','0','important'); st(sm,'translate('+(Math.sin(tt*2)*1.2).toFixed(2)+'px,'+(-((tt*6)%4)).toFixed(2)+'px)'); } }
      else if(c.contains('cr-cups')){ cup.__dt=dt; if(live&&beat(cup,3,5.5)){ cup.tw=t; cup.sp.v+=7; emit(a); }
        var cw=t-cup.tw, tin=a.querySelector('.tin'), tea=a.querySelector('.tea'), sk=a.querySelector('.spk2');
        og(tin,'12.5px 36px'); og(tea,'45px 37px');
        st(tin,'rotate('+(Math.sin(tt*3.1)*2.2*on+(cw<.8?Math.sin(cw*25)*4*(1-cw/.8):0)).toFixed(2)+'deg)');
        st(tea,'translateY('+(Math.sin(tt*1.4)*.5*on).toFixed(2)+'px) scale('+cup.sp.step(dt).toFixed(3)+')');
        var g2=cw<1?Math.sin(cw*Math.PI):.35+.25*Math.sin(tt*2.3); st(sk,'scale('+(cl((v-.6)*3)*(.5+g2)).toFixed(3)+') rotate('+(tt*50%360).toFixed(1)+'deg)');
        ['.stm2','.stm3'].forEach(function(sel,k){ var s2=a.querySelector(sel); if(s2){ s2.style.setProperty('opacity',(.6*on*(.5+.5*Math.sin(tt*1.7+k*2))).toFixed(3),'important'); st(s2,'translate('+(Math.sin(tt*2.2+k)*1).toFixed(2)+'px,'+(-((tt*5+k*2)%4)).toFixed(2)+'px)'); } }); }
      else if(c.contains('cr-reel')){ rl.__dt=dt; if(live&&beat(rl,3.5,6)){ reel.tw=4.5; rl.ext.t=10; emit(a); rl.t=t; } if(rl.t&&t-rl.t>1.2){ reel.tw=rnd(.4,1); rl.ext.t=0; rl.t=0; }
        reel.w+=(reel.tw-reel.w)*Math.min(1,dt*2.2); a.__ang=(a.__ang||0)+reel.w*90*dt*on; var cb=a.querySelector('.cb'); og(cb,'20px 20px'); st(cb,'rotate('+((a.__ang%360)+on*120).toFixed(1)+'deg)');
        var ex2=rl.ext.step(dt), w3=Math.sin(tt*6)*1.6*cl(ex2/10); [].forEach.call(a.querySelectorAll('.ts path'),function(q3){ q3.setAttribute('d','M30 30 Q'+(40+ex2*.3).toFixed(2)+' '+(41+w3).toFixed(2)+' '+(55+ex2).toFixed(2)+' '+(37-w3*.6).toFixed(2)); }); }
      st(a,'translateY('+par.toFixed(2)+'px) scale('+e.toFixed(3)+')'+extra); }
    lampFrame(dt,t); }
  var vis=false, raf=0, last=0, clock=0;
  function loop(now){ raf=0; var dt=last?Math.min(.05,(now-last)/1000):.016; last=now; clock+=dt; render(dt,clock); if(vis&&!document.hidden) raf=requestAnimationFrame(loop); else last=0; }
  function kick(){ if(!raf&&vis&&!document.hidden) raf=requestAnimationFrame(loop); }
  if('IntersectionObserver' in window) new IntersectionObserver(function(es){ vis=es[0].isIntersecting; kick(); }).observe(q); else vis=true;
  document.addEventListener('visibilitychange',kick);
  window.__tqDots=function(){ return dots.filter(function(d){return d.clear;}).map(function(d){ return d.e.parentNode.textContent; }); };
  window.__tqLamp=function(){ return {st:lamp.st,x:lamp.x,y:lamp.y}; };
  function anim(a,v){ a.__v=v; }
  window.__tqRelayDots=layoutDots; setTimeout(layoutDots,50);
  function rosettes(){}
  function req(){ if(!tick){ tick=true; requestAnimationFrame(frame); } }
  function relayout(){ resizing=false; var P=lastP, inside=P>0&&P<D/R;
    measure(); var top=q.getBoundingClientRect().top+scrollY;
    if(inside){ P=P<0?0:P>D/R?D/R:P; window.scrollTo({top:Math.round(top+P*R),behavior:'instant'}); }
    frame(); if(window.__tqRelayDots) __tqRelayDots(); }
  measure(); frame();
  var deb; function soon(){ resizing=true; clearTimeout(deb); deb=setTimeout(relayout,150); }
  if(document.fonts&&document.fonts.ready) document.fonts.ready.then(relayout);
  setTimeout(relayout,600); setTimeout(relayout,1800);
  addEventListener('scroll',req,{passive:true});
  addEventListener('resize',soon,{passive:true});
  addEventListener('orientationchange',soon,{passive:true});
})();
