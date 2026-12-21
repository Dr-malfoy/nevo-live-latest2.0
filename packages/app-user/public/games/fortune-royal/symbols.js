// 3D Photo-Realistic Assets + Metallic 3D Overlays for Fortune Royal
window.SYMBOLS_SVG = (() => {
  const diamond = `
    <svg viewBox="0 0 64 64" width="100%" height="100%">
      <defs>
        <linearGradient id="diaTop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="35%" stop-color="#7ef2ff"/>
          <stop offset="100%" stop-color="#0099ff"/>
        </linearGradient>
        <linearGradient id="diaBot" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#42dbff"/>
          <stop offset="60%" stop-color="#0066cc"/>
          <stop offset="100%" stop-color="#002b73"/>
        </linearGradient>
        <filter id="diaGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#00d5ff" flood-opacity="0.7"/>
        </filter>
      </defs>
      <g filter="url(#diaGlow)">
        <polygon points="16,10 48,10 60,24 32,58 4,24" fill="url(#diaBot)" stroke="#d9fbff" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="16,10 48,10 60,24 4,24" fill="url(#diaTop)"/>
        <polygon points="22,10 42,10 46,24 18,24" fill="#c7fbff" opacity="0.82"/>
        <polygon points="18,24 46,24 32,58" fill="#1cb8ff" opacity="0.8"/>
        <polygon points="24,24 40,24 32,58" fill="#99f0ff" opacity="0.5"/>
        <polygon points="16,10 22,10 18,24 4,24" fill="#ffffff" opacity="0.45"/>
        <path d="M10 18 L14 14 M50 15 L54 11" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>
      </g>
    </svg>
  `;

  function special3D(mult) {
    return `
      <div class="spec-3d-wrap">
        <img class="spec-img" src="assets/spec_${mult}_bg.png" alt="${mult}" draggable="false" />
        <span class="spec-3d-label" data-text="${mult}">${mult}</span>
      </div>
    `;
  }

  const exBadge = `
    <svg viewBox="0 0 120 74" width="100%" height="100%">
      <defs>
        <linearGradient id="exArrowGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffe678"/>
          <stop offset="50%" stop-color="#ff9900"/>
          <stop offset="100%" stop-color="#a83800"/>
        </linearGradient>
        <linearGradient id="exTextGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="30%" stop-color="#fff066"/>
          <stop offset="75%" stop-color="#ffae00"/>
          <stop offset="100%" stop-color="#b85300"/>
        </linearGradient>
        <filter id="exShadow" x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#000" flood-opacity="0.75"/>
        </filter>
      </defs>
      <g filter="url(#exShadow)">
        <path d="M24 58 C46 72, 92 66, 98 34 L112 34 L92 10 L70 34 L82 34 C78 52, 48 56, 30 46 Z"
          fill="url(#exArrowGrad)" stroke="#4f1b00" stroke-width="3.5" stroke-linejoin="round"/>
        <text x="48" y="48" text-anchor="middle" font-family="Impact, 'Arial Black', sans-serif" font-style="italic" font-size="40"
          fill="url(#exTextGrad)" stroke="#4a1400" stroke-width="6.5" paint-order="stroke">EX</text>
      </g>
    </svg>
  `;

  return {
    DIAMOND: diamond,
    WILD: `<img class="sym-img wild-img" src="assets/medallion_garuda.png" alt="WILD" draggable="false" />`,
    RUBY: `<img class="sym-img gem-img" src="assets/gem_ruby.png" alt="Ruby" draggable="false" />`,
    SAPPHIRE: `<img class="sym-img gem-img" src="assets/gem_sapphire.png" alt="Sapphire" draggable="false" />`,
    EMERALD: `<img class="sym-img gem-img" src="assets/gem_emerald.png" alt="Emerald" draggable="false" />`,
    A: `<img class="sym-img tile-img" src="assets/tile_a.png" alt="A" draggable="false" />`,
    K: `<img class="sym-img tile-img" src="assets/tile_k.png" alt="K" draggable="false" />`,
    Q: `<img class="sym-img tile-img" src="assets/tile_q.png" alt="Q" draggable="false" />`,
    J: `<img class="sym-img tile-img" src="assets/tile_j.png" alt="J" draggable="false" />`,
    M1: `<img class="spec-img" src="assets/spec_1x.png" alt="1x" draggable="false" />`,
    M2: special3D("2x"),
    M3: `<img class="spec-img" src="assets/spec_3x.png" alt="3x" draggable="false" />`,
    M5: special3D("5x"),
    M10: special3D("10x"),
    M15: special3D("15x"),
    WHEEL_NORMAL: `<img class="spec-img wheel-sym-img" src="assets/wheel_normal.png" alt="Lucky Wheel" draggable="false" />`,
    WHEEL_SUPER: `<img class="spec-img wheel-sym-img" src="assets/wheel_super.png" alt="Super Lucky Wheel" draggable="false" />`,
    EX_BADGE: exBadge
  };
})();
