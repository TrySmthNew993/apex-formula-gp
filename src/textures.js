/**
 * APEX FORMULA GP — Procedural WebGL Canvas Texture Generators
 * Zero external image dependencies; deterministic seeded micro-surface grain,
 * GP racing asphalt with rubbered racing line & tyre marbles, sawtooth FIA-style
 * red/white kerbs aligned to profileX UVs (u=0.333 / 0.667), wet specular maps,
 * grand-prix biome terrain, chevrons, banners, and team livery textures.
 */
(function () {
  const G = (window.GroupBRally = window.GroupBRally || {});

  G.textureQuality = 'high'; // 'low' | 'medium' | 'high'
  G.setTextureQuality = function (quality) {
    G.textureQuality = quality || 'high';
  };

  function getRes(baseSize) {
    if (G.textureQuality === 'low') return Math.max(128, Math.floor(baseSize * 0.5));
    if (G.textureQuality === 'medium') return Math.max(256, Math.floor(baseSize * 0.75));
    return baseSize;
  }

  function configureTexture(tex, repeatX, repeatY, isColor) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    if (isColor && 'colorSpace' in tex && THREE.SRGBColorSpace) {
      tex.colorSpace = THREE.SRGBColorSpace;
    } else if (isColor && 'encoding' in tex && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.anisotropy = G.textureQuality === 'high' ? 8 : G.textureQuality === 'medium' ? 4 : 2;
    tex.needsUpdate = true;
    return tex;
  }

  function makePRNG(seed) {
    let s = seed | 0;
    return function () {
      s = (s * 1664525 + 1013904223) | 0;
      return ((s >>> 0) % 10000) / 10000;
    };
  }

  function normalizeRoadMode(mode) {
    if (mode === 'wet_tarmac' || mode === 'wet') return 'wet_tarmac';
    if (mode === 'night_street') return 'night_street';
    if (mode === 'street' || mode === 'street_tarmac') return 'street';
    return 'tarmac';
  }

  // ── 1. GRAND PRIX ROAD SURFACE DIFFUSE TEXTURES ────────────────────────────────────
  // Tracks buildRoadMesh uses profileX = [-1.85, -1.32, -1.0, 0.0, 1.0, 1.32, 1.85]
  // with uv.x = c / 6:
  //   u = 0.333 => Left white track-limit line (-1.0 * halfW)
  //   u = 0.667 => Right white track-limit line (+1.0 * halfW)
  //   u = 0.24..0.328 & 0.672..0.76 => Sawtooth F1 kerbs right outside the white lines!
  G.createRoadTexture = function (rawMode) {
    const mode = normalizeRoadMode(rawMode);
    const size = getRes(512);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const rand = makePRNG(mode === 'wet_tarmac' ? 419 : mode === 'night_street' ? 733 : mode === 'street' ? 503 : 211);

    // Base outer runoff / verge shoulder tone (neutral slate/astroturf/gravel)
    const vergeGrad = ctx.createLinearGradient(0, 0, size, 0);
    if (mode === 'night_street' || mode === 'street') {
      vergeGrad.addColorStop(0.00, '#363b45');
      vergeGrad.addColorStop(0.18, '#3f4552');
      vergeGrad.addColorStop(0.82, '#3f4552');
      vergeGrad.addColorStop(1.00, '#363b45');
    } else if (mode === 'wet_tarmac') {
      vergeGrad.addColorStop(0.00, '#2e392d');
      vergeGrad.addColorStop(0.18, '#3a4637');
      vergeGrad.addColorStop(0.82, '#3a4637');
      vergeGrad.addColorStop(1.00, '#2e392d');
    } else {
      vergeGrad.addColorStop(0.00, '#3b4834');
      vergeGrad.addColorStop(0.17, '#45543c');
      vergeGrad.addColorStop(0.83, '#45543c');
      vergeGrad.addColorStop(1.00, '#3b4834');
    }
    ctx.fillStyle = vergeGrad;
    ctx.fillRect(0, 0, size, size);

    // Subtle Astroturf / painted green apron right outside kerbs
    const apronColor = mode === 'night_street' ? '#1f4e45' : mode === 'street' ? '#364b5c' : '#265c3b';
    ctx.fillStyle = apronColor;
    ctx.fillRect(size * 0.19, 0, size * 0.055, size);
    ctx.fillRect(size * 0.755, 0, size * 0.055, size);

    // Main drivable asphalt ribbon (u = 0.32..0.68)
    const asphaltGrad = ctx.createLinearGradient(size * 0.32, 0, size * 0.68, 0);
    if (mode === 'wet_tarmac') {
      asphaltGrad.addColorStop(0.00, '#29303b');
      asphaltGrad.addColorStop(0.28, '#1b2028');
      asphaltGrad.addColorStop(0.50, '#202630');
      asphaltGrad.addColorStop(0.72, '#1b2028');
      asphaltGrad.addColorStop(1.00, '#29303b');
    } else if (mode === 'night_street') {
      asphaltGrad.addColorStop(0.00, '#353c48');
      asphaltGrad.addColorStop(0.28, '#232832');
      asphaltGrad.addColorStop(0.50, '#2a303b');
      asphaltGrad.addColorStop(0.72, '#232832');
      asphaltGrad.addColorStop(1.00, '#353c48');
    } else if (mode === 'street') {
      asphaltGrad.addColorStop(0.00, '#444b57');
      asphaltGrad.addColorStop(0.28, '#2d333d');
      asphaltGrad.addColorStop(0.50, '#363c48');
      asphaltGrad.addColorStop(0.72, '#2d333d');
      asphaltGrad.addColorStop(1.00, '#444b57');
    } else {
      asphaltGrad.addColorStop(0.00, '#474f5c');
      asphaltGrad.addColorStop(0.26, '#2d333c');
      asphaltGrad.addColorStop(0.50, '#353c46');
      asphaltGrad.addColorStop(0.74, '#2d333c');
      asphaltGrad.addColorStop(1.00, '#474f5c');
    }
    ctx.fillStyle = asphaltGrad;
    ctx.fillRect(size * 0.315, 0, size * 0.37, size);

    // Sawtooth FIA-style kerbs on left (u = 0.24..0.328) and right (u = 0.672..0.76)
    const kerbBlocks = 8;
    const blockH = size / kerbBlocks;
    const kerbPrimary = mode === 'night_street' ? '#ef4444' : '#dc2626';
    const kerbSecondary = '#f8fafc';
    for (let k = 0; k < kerbBlocks; k++) {
      ctx.fillStyle = k % 2 === 0 ? kerbPrimary : kerbSecondary;
      ctx.fillRect(size * 0.242, k * blockH, size * 0.084, blockH + 1);
      ctx.fillRect(size * 0.674, k * blockH, size * 0.084, blockH + 1);
      // Darker rumble bevel along outer kerb lip
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.fillRect(size * 0.242, k * blockH, size * 0.015, blockH + 1);
      ctx.fillRect(size * 0.743, k * blockH, size * 0.015, blockH + 1);
    }

    // Fine aggregate mineral grain across asphalt & verges
    const grainCount = Math.floor(size * size * 0.22);
    for (let i = 0; i < grainCount; i++) {
      const gx = rand() * size;
      const gy = rand() * size;
      const onRoad = gx > size * 0.32 && gx < size * 0.68;
      const bright = rand() > 0.5;
      ctx.fillStyle = bright
        ? `rgba(255,255,255,${onRoad ? 0.06 : 0.05})`
        : `rgba(0,0,0,${onRoad ? 0.14 : 0.12})`;
      ctx.fillRect(gx, gy, 1.3, 1.3);
    }

    // Tyre marbles near off-line edges (u = 0.34..0.375 and u = 0.625..0.66)
    const marbleCount = Math.floor(size * 1.1);
    for (let m = 0; m < marbleCount; m++) {
      const isLeft = rand() > 0.5;
      const mx = isLeft ? size * (0.342 + rand() * 0.032) : size * (0.626 + rand() * 0.032);
      const my = rand() * size;
      ctx.fillStyle = 'rgba(12, 14, 18, 0.45)';
      ctx.fillRect(mx, my, 2 + rand() * 2, 2 + rand() * 2);
    }

    // Smooth dark rubbered racing groove & twin longitudinal speed streaks
    const grooveCount = 12;
    for (let g = 0; g < grooveCount; g++) {
      const xPos = size * (0.385 + (g / (grooveCount - 1)) * 0.23);
      ctx.fillStyle = g % 3 === 0 ? 'rgba(10, 12, 16, 0.16)' : 'rgba(16, 20, 26, 0.08)';
      ctx.fillRect(xPos, 0, size * 0.018, size);
    }

    // Crisp FIA white track-limit boundary lines directly at u = 0.333 & u = 0.667
    ctx.fillStyle = mode === 'wet_tarmac' ? 'rgba(226, 232, 240, 0.72)' : 'rgba(248, 250, 252, 0.90)';
    ctx.fillRect(size * 0.326, 0, size * 0.015, size);
    ctx.fillRect(size * 0.659, 0, size * 0.015, size);

    // Subtle tarmac drainage seam / wet sheen reflections
    if (mode === 'wet_tarmac') {
      for (let p = 0; p < 12; p++) {
        const px = size * (0.35 + rand() * 0.30);
        const py = rand() * size;
        const rw = size * (0.04 + rand() * 0.06);
        const rh = size * (0.08 + rand() * 0.16);
        const pGrad = ctx.createRadialGradient(px, py, 2, px, py, Math.max(rw, rh));
        pGrad.addColorStop(0, 'rgba(148, 197, 255, 0.22)');
        pGrad.addColorStop(0.7, 'rgba(20, 32, 48, 0.18)');
        pGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.ellipse(px, py, rw, rh, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    return configureTexture(tex, 1, 1, true);
  };

  // ── 2. MICRO-BUMP & WET ROUGHNESS MAPS ────────────────────────────────────────────
  G.createRoadBumpMap = function (rawMode) {
    const mode = normalizeRoadMode(rawMode);
    const size = getRes(256);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const rand = makePRNG(808);

    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    const speckles = Math.floor(size * size * 0.18);
    for (let i = 0; i < speckles; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const v = Math.floor(110 + rand() * 36);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Sawtooth height ridges on the kerb zones (u=0.24..0.328 & 0.672..0.76)
    const kerbBlocks = 8;
    const blockH = size / kerbBlocks;
    for (let k = 0; k < kerbBlocks; k++) {
      ctx.fillStyle = k % 2 === 0 ? '#dcdcdc' : '#585858';
      ctx.fillRect(size * 0.242, k * blockH, size * 0.084, blockH * 0.65);
      ctx.fillRect(size * 0.674, k * blockH, size * 0.084, blockH * 0.65);
    }

    if (mode === 'street' || mode === 'night_street') {
      // Faint street manhole / paving joint lines
      ctx.fillStyle = '#606060';
      ctx.fillRect(size * 0.33, size * 0.48, size * 0.34, 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    return configureTexture(tex, 1, 1, false);
  };

  G.createWetRoughnessMap = function () {
    const size = getRes(256);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const rand = makePRNG(991);

    ctx.fillStyle = '#686868';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 24; i++) {
      const px = size * (0.28 + rand() * 0.44);
      const py = rand() * size;
      const r = size * (0.04 + rand() * 0.08);
      const g = ctx.createRadialGradient(px, py, 1, px, py, r);
      g.addColorStop(0, 'rgba(18, 18, 18, 0.92)');
      g.addColorStop(1, 'rgba(104, 104, 104, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    return configureTexture(tex, 1, 1, false);
  };

  // ── 3. GRAND PRIX CIRCUIT GROUND TEXTURE ──────────────────────────────────────────
  G.createGroundTexture = function (biome) {
    const size = getRes(512);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const rand = makePRNG(biome === 'street' ? 111 : biome === 'night_street' ? 222 : biome === 'forest' ? 333 : 444);

    let c1 = '#3d5232';
    let c2 = '#4a623c';
    let c3 = '#34442b';
    if (biome === 'street') {
      c1 = '#52525b';
      c2 = '#64748b';
      c3 = '#3f3f46';
    } else if (biome === 'night_street') {
      c1 = '#1f2430';
      c2 = '#2a303f';
      c3 = '#151922';
    } else if (biome === 'wet_tarmac') {
      c1 = '#33422b';
      c2 = '#415238';
      c3 = '#293424';
    } else if (biome === 'forest') {
      c1 = '#324529';
      c2 = '#415836';
      c3 = '#26341f';
    }

    ctx.fillStyle = c1;
    ctx.fillRect(0, 0, size, size);

    // Mowed grass striping or harbour concrete tile blocks
    if (biome === 'street' || biome === 'night_street') {
      const step = size / 8;
      ctx.strokeStyle = biome === 'night_street' ? 'rgba(148,163,184,0.08)' : 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 8; i++) {
        ctx.beginPath();
        ctx.moveTo(i * step, 0);
        ctx.lineTo(i * step, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * step);
        ctx.lineTo(size, i * step);
        ctx.stroke();
      }
    } else {
      const stripW = size / 8;
      for (let i = 0; i < 8; i += 2) {
        ctx.fillStyle = c2;
        ctx.globalAlpha = 0.32;
        ctx.fillRect(i * stripW, 0, stripW, size);
      }
      ctx.globalAlpha = 1;
    }

    for (let i = 0; i < size * 2; i++) {
      ctx.fillStyle = rand() > 0.5 ? c2 : c3;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 5, 3 + rand() * 5);
    }
    ctx.globalAlpha = 1;

    const tex = new THREE.CanvasTexture(canvas);
    return configureTexture(tex, 40, 40, true);
  };

  // ── 4. FIA CORNER CHEVRON & CIRCUIT BANNERS ───────────────────────────────────────
  G.createChevronTexture = function (dir) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 128);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);

    const isLeft = dir === 'L' || dir === 'left';
    ctx.fillStyle = isLeft ? '#22c55e' : '#ef4444';
    const sign = isLeft ? -1 : 1;
    for (let i = 0; i < 3; i++) {
      const cx = 64 + i * 64;
      ctx.beginPath();
      ctx.moveTo(cx - sign * 22, 22);
      ctx.lineTo(cx + sign * 22, 64);
      ctx.lineTo(cx - sign * 22, 106);
      ctx.lineTo(cx - sign * 42, 106);
      ctx.lineTo(cx + sign * 2, 64);
      ctx.lineTo(cx - sign * 42, 22);
      ctx.closePath();
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    return configureTexture(tex, 1, 1, true);
  };

  G.createBannerTexture = function (title, subtitle, bgHex, accentHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = bgHex || '#0b101b';
    ctx.fillRect(0, 0, 1024, 256);

    const accent = accentHex || '#e10600';
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 1024, 18);
    ctx.fillRect(0, 238, 1024, 18);

    // Subtle checkered edge motifs
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#f8fafc' : '#1e293b';
        ctx.fillRect(18 + col * 18, 52 + row * 38, 18, 38);
        ctx.fillRect(1024 - 90 + col * 18, 52 + row * 38, 18, 38);
      }
    }

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 72px system-ui, -apple-system, sans-serif';
    ctx.fillText(title || 'APEX FORMULA GP', 512, 128);

    ctx.fillStyle = accent;
    ctx.font = '700 32px monospace';
    ctx.fillText(subtitle || '2026 WORLD CHAMPIONSHIP', 512, 190);

    const tex = new THREE.CanvasTexture(canvas);
    return configureTexture(tex, 1, 1, true);
  };

  // ── 5. CONSTRUCTOR NOSE / ENGINE COVER LIVERY TEXTURES ────────────────────────────
  G.createHoodLiveryTexture = function (car) {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const driver = G.getActiveDriver ? G.getActiveDriver(car) : { number: '16', code: 'LEC' };

    ctx.fillStyle = car.bodyColor || '#dc2626';
    ctx.fillRect(0, 0, size, size);

    const style = car.hoodStyle || 'maranello';

    if (style === 'maranello') {
      // Exposed woven carbon winglet trim + crisp white/yellow twin nose slash
      ctx.fillStyle = '#111827';
      ctx.fillRect(0, 0, size, 48);
      ctx.fillStyle = car.accentSecondary || '#facc15';
      ctx.fillRect(size * 0.44, 0, size * 0.12, size);
      ctx.fillStyle = car.accentPrimary || '#ffffff';
      ctx.fillRect(size * 0.46, 0, size * 0.08, size);
    } else if (style === 'papaya') {
      // Papaya + Carbon diagonal wedge + cyan accent trim
      ctx.fillStyle = '#0f1116';
      ctx.beginPath();
      ctx.moveTo(0, size * 0.55);
      ctx.lineTo(size * 0.25, size);
      ctx.lineTo(0, size);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(size, size * 0.55);
      ctx.lineTo(size * 0.75, size);
      ctx.lineTo(size, size);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = car.accentSecondary || '#0ea5e9';
      ctx.fillRect(size * 0.47, size * 0.2, size * 0.06, size * 0.8);
    } else if (style === 'redcharge') {
      // Deep midnight navy + yellow nose tip + crisp crimson racing stripe
      ctx.fillStyle = car.accentSecondary || '#facc15';
      ctx.fillRect(size * 0.2, 0, size * 0.6, 130);
      ctx.fillStyle = car.accentPrimary || '#ef4444';
      ctx.fillRect(0, 130, size, 18);
      ctx.fillRect(size * 0.46, 148, size * 0.08, size - 148);
    } else if (style === 'silverarrow') {
      // Carbon black nose with twin Petronas-style emerald flow stripes
      ctx.fillStyle = '#e5e7eb';
      ctx.fillRect(0, 0, size, 140);
      ctx.fillStyle = car.accentPrimary || '#00d2be';
      ctx.fillRect(size * 0.14, 0, 26, size);
      ctx.fillRect(size * 0.86 - 26, 0, 26, size);
      ctx.fillStyle = 'rgba(0, 210, 190, 0.28)';
      ctx.fillRect(size * 0.48, 0, size * 0.04, size);
    } else if (style === 'emerald') {
      // British emerald + Volt lime center pinhole stripe
      ctx.fillStyle = car.accentPrimary || '#cedc00';
      ctx.fillRect(size * 0.47, 0, size * 0.06, size);
      ctx.fillStyle = '#071412';
      ctx.fillRect(0, size * 0.72, size, size * 0.28);
    } else if (style === 'enstone') {
      // Alpine cobalt + electric pink lightning accents
      ctx.fillStyle = car.accentPrimary || '#f472b6';
      ctx.fillRect(size * 0.16, 0, 32, size);
      ctx.fillRect(size * 0.84 - 32, 0, 32, size);
    } else if (style === 'ingolstadt') {
      // Titanium silver with lava-red nose fade
      ctx.fillStyle = car.accentPrimary || '#ef4444';
      ctx.fillRect(0, size * 0.52, size, size * 0.48);
      ctx.fillStyle = '#18181b';
      ctx.fillRect(size * 0.35, 0, size * 0.3, size * 0.55);
    } else if (style === 'faenza') {
      // Clean pearl white + cobalt chevron
      ctx.fillStyle = car.accentPrimary || '#1d4ed8';
      ctx.fillRect(size * 0.2, 0, size * 0.6, 95);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(0, 95, size, 16);
    } else {
      // Heritage / American minimalist carbon center stripe
      ctx.fillStyle = car.accentPrimary || '#38bdf8';
      ctx.fillRect(size * 0.45, 0, size * 0.1, size);
    }

    // Driver car number rendered crisp & centered near the forward bulkhead
    ctx.save();
    ctx.fillStyle = style === 'faenza' || style === 'silverarrow' ? '#0f172a' : '#ffffff';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.lineWidth = 10;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 138px system-ui, -apple-system, sans-serif';
    ctx.strokeText(String(driver.number || '1'), size * 0.5, size * 0.54);
    ctx.fillText(String(driver.number || '1'), size * 0.5, size * 0.54);
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    return configureTexture(tex, 1, 1, true);
  };
})();
