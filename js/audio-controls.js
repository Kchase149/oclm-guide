/* t813v: sales/tier films, SpaceX and Pearl's default to volume 0.6 (files loudness-matched at -23 LUFS). Decorative loops stay muted. */
(function(){
  'use strict';
  var LEVEL=0.6;
  var players=Array.prototype.slice.call(document.querySelectorAll('[data-starclip] video, video#vsl, video#pearlsVid'));
  players.forEach(function(v){ v.volume=LEVEL; });
})();
