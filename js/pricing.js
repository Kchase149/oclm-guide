/* Pricing (Worth the Stop): Example A and Example B drift a few percent inside their frames as the page scrolls,
   so the picture reads as sitting a little behind the paper. Transform only (styles.css .px-media uses --py),
   updated once per frame while a frame is on screen. Nothing moves with prefers-reduced-motion. */
(function () {
  "use strict";
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var els = [].slice.call(document.querySelectorAll(".px"));
  if (!els.length) return;
  var live = [], queued = false;
  function update() {
    queued = false;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    for (var i = 0; i < live.length; i++) {
      var r = live[i].getBoundingClientRect();
      var c = (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2); /* +1 entering at the bottom, -1 leaving at the top */
      c = Math.max(-1, Math.min(1, c));
      live[i].style.setProperty("--py", (-c).toFixed(4));
    }
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(update); } }
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var k = live.indexOf(e.target);
        if (e.isIntersecting && k < 0) live.push(e.target);
        else if (!e.isIntersecting && k >= 0) live.splice(k, 1);
      });
      queue();
    }, { rootMargin: "80px 0px" });
    els.forEach(function (el) { io.observe(el); });
  } else live = els;
  window.addEventListener("scroll", queue, { passive: true });
  window.addEventListener("resize", queue, { passive: true });
  queue();
})();
