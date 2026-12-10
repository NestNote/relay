// The RELAY mark: two running-track shapes drawn as three parallel lines. Shared by the app and the server.
(function (root) {
  // One running track, traced from the brand artwork: down the drop, round its foot, up and over into
  // the pill, round the pill and back underneath. Three lines per band; where the track crosses itself
  // the upper band is drawn last with a dark edge, so it reads as passing over.
  const DROP = 'M396,290 V460 A88,88 0 0 0 572,460 V388 A88,88 0 0 0 484,300';
  const PILL = 'M492,300 H436 A88,88 0 0 1 436,124 H592 A88,88 0 0 1 592,300 H572';
  const OVER = 'M572,404 V388 A88,88 0 0 0 484,300 H476';
  const PILL_FILL = 'M436,151.5 H592 A60.5,60.5 0 0 1 592,272.5 H436 A60.5,60.5 0 0 1 436,151.5 Z';
  const DROP_FILL = 'M423.5,327.5 H484 A60.5,60.5 0 0 1 544.5,388 V460 A60.5,60.5 0 0 1 423.5,460 Z';
  const band = (d, fg, bg) => [[55, bg], [41, fg], [23, bg], [9, fg]].map(([w, c]) =>
    `<path d="${d}" style="fill:none;stroke:${c}" stroke-width="${w}"/>`).join('');
  const fill = (d, fg) => `<path d="${d}" style="fill:${fg}"/>`;
  function relayMark(size = 40, fg = '#fff', bg = '#14161a', cls = '') {
    return `<svg class="${cls}" width="${size}" height="${Math.round(size * 1.23)}" viewBox="312 88 404 496" aria-hidden="true">` +
      `<g class="mk-d">${band(DROP, fg, bg)}${fill(DROP_FILL, fg)}</g><g class="mk-p">${band(PILL, fg, bg)}${fill(PILL_FILL, fg)}</g>` +
      `<g class="mk-d">${band(OVER, fg, bg)}</g></svg>`;
  }
  // The lanyard and metal clip above a badge.
  const badgeClip = () => '<svg class="clip" viewBox="0 0 120 64" aria-hidden="true"><defs><linearGradient id="clipg" x1="0" x2="1"><stop offset="0" stop-color="#d9dce1"/><stop offset=".5" stop-color="#9da2aa"/><stop offset="1" stop-color="#c4c8ce"/></linearGradient></defs>' +
    '<rect x="46" y="0" width="28" height="22" fill="#2b2e34"/><rect x="41" y="14" width="38" height="44" rx="9" fill="url(#clipg)" stroke="#7b8088"/><rect x="51" y="40" width="18" height="9" rx="4.5" fill="#5b6068"/><rect x="47" y="20" width="26" height="4" rx="2" fill="#fff" opacity=".5"/></svg>';
  root.relayMark = relayMark; root.badgeClip = badgeClip;
  if (typeof module !== 'undefined') module.exports = { relayMark, badgeClip };
})(typeof window !== 'undefined' ? window : globalThis);
