/* ============================================================================
 * OB-SIM PPH — Anatomically Accurate Bivalve Speculum (Inspekulo) View
 * True clinician POV looking down the open bivalve speculum (Cocor Bebek / Graves):
 * - Smooth curved upper (anterior) blade arching cleanly at 12 o'clock
 * - Smooth concave lower (posterior) gutter blade + handle at 6 o'clock
 * - Realistic rugated lateral vaginal walls bulging softly at 3 & 9 o'clock
 * - Close-up organic moist postpartum cervix & multiparous transverse os
 * - Zero buttons overlapping the clinical field (dedicated bottom toolbar)
 * ============================================================================ */
(function (global) {
  'use strict';
  const OBSIM = (global.OBSIM = global.OBSIM || {});

  const W = 1200, H = 860;
  const CX = 600, CY = 420; // Center of speculum aperture & postpartum cervix
  const SEG = ['12–2', '2–4', '4–6', '6–8', '8–10', '10–12'];

  let baseCache = null;
  let animRaf = null;
  let animT = 0;
  let lastFrame = 0;
  let specZoom = 1.0; // Interactive zoom level (0.8x to 2.2x); 1.0x shows full uncropped bivalve speculum!

  /* Deterministic organic noise helper for realistic mucosal mottling (never flat plastic!) */
  function seededRand(seed) {
    let s = seed % 2147483647;
    return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  }

  /* ---------- True Bivalve Speculum POV Base Plate ---------- */
  function buildBasePlate() {
    if (baseCache) return baseCache;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d');
    const rnd = seededRand(4219);

    /* 1. Soft-focus perineal & sterile drape outer framing */
    const outerBg = g.createRadialGradient(CX, CY, 220, CX, CY, 700);
    outerBg.addColorStop(0, '#4f2826');
    outerBg.addColorStop(0.55, '#2b191c');
    outerBg.addColorStop(0.82, '#142a32');
    outerBg.addColorStop(1, '#09181f');
    g.fillStyle = outerBg;
    g.fillRect(0, 0, W, H);

    // Subtle soft-focus labial/perineal outer anatomy surrounding the speculum entry
    g.save();
    g.filter = 'blur(12px)';
    const periGrad = g.createRadialGradient(CX, CY + 20, 200, CX, CY + 20, 470);
    periGrad.addColorStop(0, '#c2836f');
    periGrad.addColorStop(0.65, '#9d6253');
    periGrad.addColorStop(1, 'rgba(20, 44, 52, 0)');
    g.fillStyle = periGrad;
    g.beginPath();
    g.ellipse(CX, CY + 30, 460, 410, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    /* 2. Speculum Aperture Interior (Looking Down the Open Bivalve Tunnel) */
    function aperturePath(ctx) {
      ctx.beginPath();
      // Wide arched top under upper blade -> gently inward-curving lateral walls -> concave lower blade trough
      ctx.moveTo(CX - 255, 130);
      ctx.quadraticCurveTo(CX, 74, CX + 255, 130);
      ctx.bezierCurveTo(CX + 322, 230, CX + 312, 570, CX + 245, 700);
      ctx.quadraticCurveTo(CX, 766, CX - 245, 700);
      ctx.bezierCurveTo(CX - 312, 570, CX - 322, 230, CX - 255, 130);
      ctx.closePath();
    }

    g.save();
    aperturePath(g);
    g.clip();

    // Deep shadowed vaginal vault / fornices background
    const vaultGrad = g.createRadialGradient(CX, CY - 10, 90, CX, CY, 370);
    vaultGrad.addColorStop(0, '#360b16');
    vaultGrad.addColorStop(0.45, '#591625');
    vaultGrad.addColorStop(0.75, '#7f2435');
    vaultGrad.addColorStop(1, '#47101d');
    g.fillStyle = vaultGrad;
    g.fillRect(220, 60, 760, 740);

    /* 3. Realistic Rugated Lateral Vaginal Walls (Left & Right between the open blades) */
    function drawLateralWall(side) {
      // side = -1 (left of screen = patient's right) or +1 (right of screen = patient's left)
      g.save();
      const baseX = CX + side * 285;
      const innerX = CX + side * 195;

      // Soft fleshy lateral vaginal wall bulging inward between upper & lower speculum blades
      g.beginPath();
      g.moveTo(baseX + side * 60, 120);
      g.bezierCurveTo(innerX - side * 15, 250, innerX - side * 28, 430, innerX + side * 8, 690);
      g.lineTo(baseX + side * 60, 730);
      g.closePath();

      const wallGrad = g.createLinearGradient(innerX - side * 25, CY, baseX + side * 30, CY);
      wallGrad.addColorStop(0, '#d9888d');
      wallGrad.addColorStop(0.35, '#bc606b');
      wallGrad.addColorStop(0.75, '#863040');
      wallGrad.addColorStop(1, '#4a121f');
      g.fillStyle = wallGrad;
      g.fill();

      // Authentic mucosal rugae (transverse/oblique fleshy ridges like real speculum photos!)
      for (let i = 0; i < 9; i++) {
        const ry = 185 + i * 54;
        const bulge = Math.sin((i / 8) * Math.PI) * 28;
        const x0 = innerX + side * (16 - bulge);
        const x1 = baseX + side * 18;
        // Shadow crease
        g.beginPath();
        g.moveTo(x0, ry);
        g.quadraticCurveTo((x0 + x1) * 0.5, ry + 14, x1, ry + 6);
        g.strokeStyle = 'rgba(72, 14, 28, 0.48)';
        g.lineWidth = 10;
        g.lineCap = 'round';
        g.stroke();
        // Moist ridge highlight above crease
        g.beginPath();
        g.moveTo(x0 + side * 3, ry - 7);
        g.quadraticCurveTo((x0 + x1) * 0.5, ry + 5, x1, ry - 2);
        g.strokeStyle = 'rgba(255, 206, 206, 0.28)';
        g.lineWidth = 5;
        g.stroke();
      }
      g.restore();
    }
    drawLateralWall(-1);
    drawLateralWall(1);

    /* 4. Close-Up Realistic Postpartum Cervix (Porsio) */
    // Deep ambient fornix shadow behind cervix
    g.save();
    g.filter = 'blur(22px)';
    g.fillStyle = 'rgba(18, 2, 7, 0.88)';
    g.beginPath();
    g.ellipse(CX, CY + 12, 208, 196, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // Slightly organic, asymmetric, soft edematous postpartum cervix silhouette (fills center naturally!)
    function cervixShape(ctx) {
      ctx.beginPath();
      ctx.moveTo(CX - 6, CY - 178);
      ctx.bezierCurveTo(CX + 104, CY - 182, CX + 186, CY - 108, CX + 188, CY - 8);
      ctx.bezierCurveTo(CX + 190, CY + 96, CX + 116, CY + 182, CX + 4, CY + 180);
      ctx.bezierCurveTo(CX - 110, CY + 184, CX - 190, CY + 100, CX - 188, CY - 4);
      ctx.bezierCurveTo(CX - 186, CY - 110, CX - 108, CY - 176, CX - 6, CY - 178);
      ctx.closePath();
    }

    // Base cervix 3D spherical mucosal lighting (lit from front-upper-right exam lamp)
    cervixShape(g);
    const cxGrad = g.createRadialGradient(CX - 28, CY - 44, 18, CX + 8, CY + 10, 215);
    cxGrad.addColorStop(0, '#f3b3b0');
    cxGrad.addColorStop(0.28, '#e38d91');
    cxGrad.addColorStop(0.62, '#c55b69');
    cxGrad.addColorStop(0.88, '#933044');
    cxGrad.addColorStop(1, '#5d1424');
    g.fillStyle = cxGrad;
    g.fill();

    // Clip inside cervix for hyperrealistic mucosal mottling, ectropion blush, wet specular sheen
    g.save();
    cervixShape(g);
    g.clip();

    // Organic postpartum hyperemia / vascular mottling (like clinical photos 2B & 4!)
    g.save();
    g.filter = 'blur(18px)';
    for (let i = 0; i < 18; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 25 + rnd() * 135;
      const px = CX + Math.cos(ang) * dist;
      const py = CY + Math.sin(ang) * dist;
      const rx = 24 + rnd() * 48;
      const ry = 18 + rnd() * 38;
      g.fillStyle = i % 3 === 0
        ? 'rgba(168, 32, 52, 0.24)'
        : i % 3 === 1
          ? 'rgba(255, 206, 200, 0.16)'
          : 'rgba(116, 22, 46, 0.22)';
      g.beginPath();
      g.ellipse(px, py, rx, ry, rnd() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();

    // Soft periorificial postpartum columnar/ectropion blush around the os
    g.save();
    g.filter = 'blur(10px)';
    const ectGrad = g.createRadialGradient(CX, CY + 8, 18, CX, CY + 10, 108);
    ectGrad.addColorStop(0, 'rgba(176, 24, 42, 0.56)');
    ectGrad.addColorStop(0.55, 'rgba(196, 46, 62, 0.28)');
    ectGrad.addColorStop(1, 'rgba(196, 46, 62, 0)');
    g.fillStyle = ectGrad;
    g.beginPath();
    g.ellipse(CX, CY + 12, 114, 88, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // Subtle soft mucosal lip fullness (anterior & posterior cervical lip contours — NO cartoon spokes!)
    g.save();
    g.filter = 'blur(6px)';
    g.strokeStyle = 'rgba(255, 224, 220, 0.42)';
    g.lineWidth = 14;
    g.beginPath();
    g.moveTo(CX - 95, CY - 58);
    g.quadraticCurveTo(CX - 10, CY - 102, CX + 92, CY - 54);
    g.stroke();
    g.strokeStyle = 'rgba(255, 212, 210, 0.28)';
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(CX - 86, CY + 78);
    g.quadraticCurveTo(CX, CY + 114, CX + 86, CY + 76);
    g.stroke();
    g.restore();

    // Realistic glistening wet mucus specular catchlights (just like image 2B & 4!)
    g.save();
    g.fillStyle = 'rgba(255, 244, 242, 0.62)';
    g.filter = 'blur(2.5px)';
    const glints = [
      [CX - 62, CY - 84, 28, 9, -0.35],
      [CX + 58, CY - 62, 16, 6, 0.4],
      [CX + 76, CY - 26, 9, 22, 0.2],
      [CX - 84, CY + 36, 10, 18, -0.25],
      [CX + 26, CY + 74, 22, 7, -0.15],
      [CX + 18, CY - 12, 11, 4, 0.1]
    ];
    for (const [gx, gy, grx, gry, rot] of glints) {
      g.beginPath();
      g.ellipse(gx, gy, grx, gry, rot, 0, Math.PI * 2);
      g.fill();
    }
    // Crisp tiny pinpoint wet highlights
    g.filter = 'none';
    g.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (const [px, py, r] of [[CX - 54, CY - 86, 4.5], [CX + 78, CY - 32, 3.5], [CX + 28, CY + 72, 3.5], [CX + 20, CY - 14, 2.5]]) {
      g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
    }
    g.restore();

    // Authentic Multiparous Patulous Transverse External Cervical Os (slit-like, slightly irregular)
    g.save();
    // Recessed os dimple shadow
    g.filter = 'blur(5px)';
    g.fillStyle = 'rgba(72, 6, 18, 0.65)';
    g.beginPath();
    g.ellipse(CX, CY + 2, 74, 28, 0.03, 0, Math.PI * 2);
    g.fill();
    g.filter = 'none';

    // Os rim
    g.beginPath();
    g.moveTo(CX - 66, CY - 2);
    g.bezierCurveTo(CX - 30, CY - 22, CX + 32, CY - 20, CX + 66, CY + 2);
    g.bezierCurveTo(CX + 38, CY + 24, CX - 34, CY + 26, CX - 66, CY - 2);
    g.closePath();
    const osGrad = g.createRadialGradient(CX, CY + 2, 6, CX, CY + 2, 70);
    osGrad.addColorStop(0, '#140105');
    osGrad.addColorStop(0.55, '#3b0410');
    osGrad.addColorStop(1, '#8c172b');
    g.fillStyle = osGrad;
    g.fill();

    // Deep endocervical slit core
    g.beginPath();
    g.moveTo(CX - 52, CY - 1);
    g.quadraticCurveTo(CX, CY - 12, CX + 52, CY + 2);
    g.quadraticCurveTo(CX, CY + 14, CX - 52, CY - 1);
    g.fillStyle = '#0d0003';
    g.fill();

    // Moist pale catchlight along lower os edge
    g.strokeStyle = 'rgba(255, 224, 224, 0.58)';
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(CX - 48, CY + 17);
    g.quadraticCurveTo(CX, CY + 27, CX + 46, CY + 18);
    g.stroke();
    g.restore();

    g.restore(); // End cervix clip

    // Soft cast shadows from upper & lower speculum blades onto vaginal walls
    g.save();
    const topShad = g.createLinearGradient(0, 75, 0, 210);
    topShad.addColorStop(0, 'rgba(10, 4, 8, 0.72)');
    topShad.addColorStop(1, 'rgba(10, 4, 8, 0)');
    g.fillStyle = topShad;
    g.fillRect(240, 75, 720, 140);

    const botShad = g.createLinearGradient(0, 760, 0, 620);
    botShad.addColorStop(0, 'rgba(10, 4, 8, 0.70)');
    botShad.addColorStop(1, 'rgba(10, 4, 8, 0)');
    g.fillStyle = botShad;
    g.fillRect(240, 610, 720, 160);
    g.restore();

    g.restore(); // End aperture clip

    /* 5. TRUE BIVALVE SPECULUM (COCOR BEBEK / GRAVES) METAL BLADES FRAMING TOP & BOTTOM */
    // Brushed surgical steel horizontal gradient (smooth cylindrical reflection)
    const steelH = (x1, x2) => {
      const lg = g.createLinearGradient(x1, 0, x2, 0);
      lg.addColorStop(0, '#505e6c');
      lg.addColorStop(0.14, '#b8c7d4');
      lg.addColorStop(0.28, '#eef5fb');
      lg.addColorStop(0.50, '#8596a6');
      lg.addColorStop(0.72, '#e4eef7');
      lg.addColorStop(0.88, '#9eadbc');
      lg.addColorStop(1, '#495765');
      return lg;
    };

    /* 5A. UPPER (ANTERIOR) SPECULUM BLADE — Smoothly arched across 12 o'clock (NO HORNS!) */
    g.save();
    // Outer shadow behind upper rim
    g.beginPath();
    g.moveTo(CX - 285, 162);
    g.quadraticCurveTo(CX, 28, CX + 285, 162);
    g.quadraticCurveTo(CX, 102, CX - 285, 162);
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.filter = 'blur(10px)';
    g.fill();
    g.filter = 'none';

    // Upper blade concave inner body visible arching at top
    g.beginPath();
    g.moveTo(CX - 294, 152);
    g.bezierCurveTo(CX - 245, 36, CX + 245, 36, CX + 294, 152);
    g.lineTo(CX + 266, 174);
    g.bezierCurveTo(CX + 206, 98, CX - 206, 98, CX - 266, 174);
    g.closePath();
    g.fillStyle = steelH(CX - 294, CX + 294);
    g.fill();
    g.strokeStyle = '#293542';
    g.lineWidth = 3.5;
    g.stroke();

    // Inner recessed lip of upper blade (shows curved thickness of duckbill blade)
    g.beginPath();
    g.moveTo(CX - 266, 174);
    g.bezierCurveTo(CX - 206, 98, CX + 206, 98, CX + 266, 174);
    g.bezierCurveTo(CX + 200, 122, CX - 200, 122, CX - 266, 174);
    g.fillStyle = 'rgba(42, 54, 68, 0.72)';
    g.fill();

    // Bright specular catchlight along front curved rim of upper blade
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(CX - 248, 120);
    g.quadraticCurveTo(CX, 54, CX + 248, 120);
    g.stroke();

    // Upper thumb-lever / yoke tabs on left & right hinge margins (subtle metallic side flanges)
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(CX + side * 268, 158);
      g.lineTo(CX + side * 304, 148);
      g.lineTo(CX + side * 316, 232);
      g.lineTo(CX + side * 282, 238);
      g.closePath();
      g.fillStyle = steelH(CX + side * 260, CX + side * 320);
      g.fill();
      g.strokeStyle = '#293542';
      g.lineWidth = 3;
      g.stroke();
    }
    g.restore();

    /* 5B. LOWER (POSTERIOR) SPECULUM BLADE — Smooth concave gutter trough at 6 o'clock */
    g.save();
    // Deep inner concave trough wall descending toward viewer
    g.beginPath();
    g.moveTo(CX - 264, 678);
    g.bezierCurveTo(CX - 190, 744, CX + 190, 744, CX + 264, 678);
    g.lineTo(CX + 306, 766);
    g.bezierCurveTo(CX + 210, 842, CX - 210, 842, CX - 306, 766);
    g.closePath();
    g.fillStyle = steelH(CX - 306, CX + 306);
    g.fill();
    g.strokeStyle = '#263340';
    g.lineWidth = 3.5;
    g.stroke();

    // Inner trough shading (gives unmistakable concave spoon/gutter shape)
    const troughG = g.createLinearGradient(0, 678, 0, 815);
    troughG.addColorStop(0, 'rgba(30, 40, 52, 0.52)');
    troughG.addColorStop(0.55, 'rgba(180, 200, 220, 0.14)');
    troughG.addColorStop(1, 'rgba(20, 28, 38, 0.65)');
    g.fillStyle = troughG;
    g.fill();

    // Bright front edge rim catchlight on lower blade
    g.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    g.lineWidth = 4.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(CX - 246, 692);
    g.quadraticCurveTo(CX, 744, CX + 246, 692);
    g.stroke();

    // Central lower hinge yoke & handle stem descending at 6 o'clock
    g.beginPath();
    g.moveTo(CX - 54, 794);
    g.lineTo(CX + 54, 794);
    g.lineTo(CX + 40, H);
    g.lineTo(CX - 40, H);
    g.closePath();
    g.fillStyle = steelH(CX - 54, CX + 54);
    g.fill();
    g.strokeStyle = '#263340';
    g.lineWidth = 3.5;
    g.stroke();

    // Central thumb-screw locking rod detail (classic Graves speculum!)
    g.fillStyle = '#d3e0ec';
    g.fillRect(CX - 10, 766, 20, 48);
    g.strokeRect(CX - 10, 766, 20, 48);
    g.beginPath();
    g.ellipse(CX, 818, 22, 9, 0, 0, Math.PI * 2);
    g.fillStyle = '#b9c9d8';
    g.fill();
    g.stroke();
    g.restore();

    /* 6. Warm Clinical Exam Spotlight + Soft Peripheral Vignette */
    g.save();
    const spot = g.createRadialGradient(CX + 50, CY - 50, 35, CX, CY, 440);
    spot.addColorStop(0, 'rgba(255, 250, 232, 0.18)');
    spot.addColorStop(0.55, 'rgba(255, 246, 222, 0.04)');
    spot.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = spot;
    g.fillRect(0, 0, W, H);

    const vig = g.createRadialGradient(CX, CY, 300, CX, CY, 670);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(4, 11, 18, 0.68)');
    g.fillStyle = vig;
    g.fillRect(0, 0, W, H);
    g.restore();

    baseCache = cv;
    return cv;
  }

  /* ---------- Interactive Instruments & Suture Overlays ---------- */
  function ringForcepsSVG(hour) {
    const a = (hour * 30 - 90) * Math.PI / 180;
    const x = CX + Math.cos(a) * 150;
    const y = CY + Math.sin(a) * 144;
    const deg = hour * 30 - 90;
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(1)})">
      <path d="M22 0L520 0" stroke="#000" stroke-opacity=".35" stroke-width="18" transform="translate(7 12)"/>
      <path d="M24-5.5L520-9V9L24 5.5Z" fill="url(#rfSteel)" stroke="#293542" stroke-width="2.2"/>
      <path d="M36-2L500-3" stroke="#fff" stroke-opacity=".75" stroke-width="2.2"/>
      <circle cx="195" cy="0" r="7.5" fill="#8998a8" stroke="#293542" stroke-width="2"/>
      <ellipse cx="4" cy="0" rx="28" ry="18" fill="none" stroke="#293542" stroke-width="14"/>
      <ellipse cx="4" cy="0" rx="28" ry="18" fill="none" stroke="url(#rfSteel)" stroke-width="9.5"/>
    </g>`;
  }

  function clampOverlaySVG() {
    return `<g transform="translate(752 422) rotate(6)">
      <path d="M22 0L430 0" stroke="#000" stroke-opacity=".38" stroke-width="20" transform="translate(7 12)"/>
      <path d="M24-6.5L430-10V10L24 6.5Z" fill="url(#rfSteel)" stroke="#24303c" stroke-width="2.2"/>
      <path d="M36-2L410-3.5" stroke="#fff" stroke-opacity=".8" stroke-width="2.2"/>
      <ellipse cx="4" cy="0" rx="30" ry="20" fill="rgba(70,220,142,0.14)" stroke="#24303c" stroke-width="14"/>
      <ellipse cx="4" cy="0" rx="30" ry="20" fill="none" stroke="url(#rfSteel)" stroke-width="9.5"/>
      <rect x="54" y="-14" width="132" height="28" rx="6" fill="rgba(8,18,30,0.92)" stroke="#46dc8e" stroke-width="2"/>
      <text x="120" y="5" text-anchor="middle" fill="#cbf7de" font-size="13.5" font-weight="700" font-family="system-ui,sans-serif">DIKLEM (BRIDGING)</text>
    </g>`;
  }

  function stitchesSVG(level) {
    const S = OBSIM.S;
    if (!level || !S.c.dx.trauma) return '';
    // Starting beyond apex (~840) moving inward toward cervical lip (~684)
    const xs = level >= 1 ? [838, 812, 786, 760, 734, 708, 684] : [684, 710, 736];
    let h = level >= 1
      ? '<path d="M674 422C720 426 770 416 844 414" fill="none" stroke="#5a0914" stroke-width="4.5" stroke-linecap="round"/>'
      : '';
    h += xs.map((x, i) => {
      const y = 422 - (x - 674) * 0.045;
      return `<g class="knot" style="animation-delay:${i * 0.2}s">
        <path d="M${x - 4} ${y - 20}q12 19 5 40"/>
        <circle cx="${x - 3}" cy="${y - 19}" r="5"/>
        <path d="M${x - 3} ${y - 19}l-10-12M${x - 3} ${y - 19}l7-14"/>
      </g>`;
    }).join('');
    // Left lateral vaginal wall tear stitches
    if (level >= 1) {
      h += [0, 1, 2, 3].map(i =>
        `<g class="knot" style="animation-delay:${1.4 + i * 0.2}s">
          <path d="M${818 + i * 14} ${546 + i * 16}l22-12"/>
          <circle cx="${818 + i * 14}" cy="${546 + i * 16}" r="5"/>
        </g>`
      ).join('');
    }
    return h;
  }

  /* ---------- Clinical Findings ---------- */
  function specFinding(k) {
    const S = OBSIM.S, c = S.c, tr = c.dx.trauma;
    if (k === 'wall') {
      return ['Dinding Vagina & Forniks Lateral',
        tr
          ? (S.repair >= 1
              ? 'Robekan mukosa dinding vagina kiri sudah terjahit rapi; hemostasis baik. Tidak ada hematoma dinding vagina.'
              : 'Ditemukan robekan mukosa dinding vagina kiri pasien (sisi kanan layar), distal dari forniks lateral, merembes aktif. Palpasi dinding lateral kanan & kiri: <b>tidak teraba hematoma ekspansif</b>.')
          : 'Rugae dinding vagina lateral kanan & kiri utuh. Tidak tampak robekan mukosa maupun tonjolan hematoma dinding vagina.'];
    }
    if (k === 'perineum') {
      return ['Perineum & Introitus Posterior', 'Perineum & komisura posterior utuh (atau lecet derajat I tanpa perdarahan aktif). Tidak tampak hematoma vulva/perineum.'];
    }
    let t = (c.dx.tissue && !S.evac)
      ? 'Tampak <b>fragmen jaringan plasenta gelap menonjol di OUE</b>, dengan darah merah gelap mengalir kontinu dari kavum uteri.'
      : (c.dx.tone && !OBSIM.api.controlled())
        ? 'Darah merah gelap mengalir kontinu keluar dari <b>ostium uteri eksternum (OUE)</b> — sumber berasal dari kavum uteri (atonia).'
        : 'Tidak tampak aliran darah aktif bermakna dari OUE (kavum uteri tenang).';
    if (c.dx.thrombin) {
      t += ' <b>Perhatian:</b> darah tampak encer dan tidak membentuk bekuan stabil (curiga koagulopati / THROMBIN).';
    }
    return ['Ostium Uteri Eksternum (OUE)', t];
  }

  function segFinding(i) {
    const S = OBSIM.S;
    if (S.c.dx.trauma && i === 1) {
      if (S.repair >= 1) return 'Laserasi porsio jam 3 sudah terjahit mulai dari atas apeks; hemostasis baik.';
      if (S.clamped) return 'Laserasi porsio jam 3 saat ini <b>diklem sementara dengan ring forceps</b> — perdarahan arterial berkurang bermakna. Lanjutkan jahit repair dari atas apeks atau eskalasi ke tim Obsgyn.';
      return '<b>LASERASI SERVIKS TERDETEKSI (jam 3, ±3 cm)</b> meluas ke forniks lateral kiri! Dengan traksi kedua ring forceps, <b>apeks luka terlihat jelas</b>. Perdarahan merah terang pulsatil (cabang servikalis a. uterina).';
    }
    return 'Bibir porsio lunak dan edematus pascapersalinan, tepi mukosa utuh tanpa laserasi.';
  }

  function checkSpecDone() {
    const S = OBSIM.S, w = S.spec.walked;
    if (SEG.every((_, i) => w[i]) && S.spec.seen.wall && S.spec.seen.perineum && S.did.genital === undefined) {
      OBSIM.api.mark('genital');
      OBSIM.api.log('Inspekulo sistematis selesai: serviks 360°, dinding vagina/forniks, hematoma, dan perineum.', 'good');
      OBSIM.api.renderDock();
    }
  }

  /* Dynamic blood re-accumulation during active bleeding!
     obscure = 0 (clear) -> 0.4-0.69 (partial pooling) -> >=0.70 (fully obscured again!) */
  function addSpecBleedingObscure(dtSec) {
    const S = OBSIM.S;
    if (!S || OBSIM.api.controlled()) return;
    // Fast bleeding (~70 mL/min) refills field to full in ~55s; slowed bleeding (~25 mL/min) takes ~150s
    const refillRate = OBSIM.dom.clamp(S.rate / 3800, 0.0025, 0.022);
    S.spec.obscure = OBSIM.dom.clamp((S.spec.obscure ?? 1) + refillRate * dtSec, 0, 1);
    if (S.spec.obscure >= 0.72) S.spec.swab = false;
  }

  function walkCervix() {
    const S = OBSIM.S, api = OBSIM.api;
    const obs = S.spec.obscure ?? (S.spec.swab ? 0 : 1);
    if (!S.spec.swab || obs >= 0.72) {
      return api.toast('Lapangan Tertutup Darah Aktif', 'Perdarahan aktif kembali menggenang! Tekan & usap dulu dengan "Kasa Tekan / Usap (Sponge Stick)".', 'bad');
    }
    const q = S.spec.q = (S.spec.q + 1) % 6;
    S.spec.walked[q] = true;
    if (q === 1) S.spec.seen.cervix = true;
    api.spendActionTime('spec_walk');
    // Active bleeding gradually re-pools into the field as you examine!
    addSpecBleedingObscure(22);
    api.finding(`Inspeksi Serviks · Jam ${SEG[q]}`, `<p>${segFinding(q)}</p>`);
    checkSpecDone();
    if (S.spec.obscure >= 0.72) {
      api.toast('Darah Kembali Menutup Lapangan!', 'Perdarahan masih sangat aktif — klik "Kasa Tekan / Usap" lagi agar porsio terlihat jelas.', 'warn');
    } else if (S.spec.obscure >= 0.38) {
      api.toast('Darah Mulai Menggenang Parsial', 'Lapangan mulai tergenang darah — siapkan Kasa Tekan / Usap bila pandangan mulai kabur.');
    } else if (q === 5 && S.did.genital === undefined) {
      api.toast('Serviks 360° Selesai', 'Klik titik inspeksi Dinding Vagina & Perineum untuk melengkapi pemeriksaan jalan lahir.');
    }
    api.renderAll();
  }

  /* ---------- Interactive SVG Overlay ---------- */
  function buildSpecSVG() {
    const tr = OBSIM.S.c.dx.trauma;
    return `<svg class="spec-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Pemeriksaan inspekulo melalui spekulum bivalve">
      <defs>
        <linearGradient id="rfSteel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#f6fafd"/><stop offset=".35" stop-color="#b7c6d4"/>
          <stop offset=".62" stop-color="#768797"/><stop offset="1" stop-color="#dbe5ee"/>
        </linearGradient>
        <radialGradient id="bloodPoolGrad" cx="48%" cy="44%" r="60%">
          <stop offset="0" stop-color="#a80d1a"/><stop offset=".55" stop-color="#7c0610"/><stop offset="1" stop-color="#470207"/>
        </radialGradient>
        <radialGradient id="clotGrad" cx="40%" cy="35%" r="65%">
          <stop offset="0" stop-color="#5d050c"/><stop offset="1" stop-color="#2c0105"/>
        </radialGradient>
        <clipPath id="apertureClip">
          <path d="M345 130Q600 74 855 130C922 230 912 570 845 700Q600 766 355 700C288 570 278 230 345 130Z"/>
        </clipPath>
      </defs>

      <!-- Dynamic mucosal pallor tied to Shock Index -->
      <g clip-path="url(#apertureClip)">
        <rect id="specPallor" x="250" y="70" width="700" height="710" fill="#f3e6e2" opacity="0" style="pointer-events:none"/>

        <!-- Clickable cervix rim for 360° ring-forceps inspection -->
        <g id="cervixHit" class="hit" role="button" tabindex="0" aria-label="Telusuri serviks 360 derajat dengan ring forceps">
          <circle class="hit-ring" cx="${CX}" cy="${CY}" r="184" fill="transparent" stroke="#ffe3a6" stroke-width="3" stroke-dasharray="10 8" stroke-opacity="0.32"/>
        </g>

        <!-- Retained placental cotyledon fragment protruding at os (TISSUE) -->
        <g id="tissueFrag" style="display:none">
          <path d="M554 416q16-28 46-18q22-16 46 4q28 4 16 30q-8 24-36 18q-22 18-48 2q-32-6-24-36z" fill="#5e1129" stroke="#2f0310" stroke-width="3.5"/>
          <path d="M574 412q14-10 26 2M610 420q14-8 24 4M588 438q12 8 26-2" stroke="#b6526c" stroke-width="4" fill="none" stroke-linecap="round"/>
        </g>

        <!-- Cervical laceration at 3 o'clock & left lateral vaginal wall tear (TRAUMA) -->
        ${tr ? `
        <g id="lacClosed">
          <path d="M680 422l22-6l15 8l20-7l16 9l22-5" fill="none" stroke="#47020a" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
        <g id="lacOpen" style="display:none">
          <path d="M672 396C708 408 742 396 774 405L812 406L854 415L816 434L778 440C744 450 708 434 672 450C688 432 688 414 672 396Z" fill="#730612" stroke="#f0a0a2" stroke-width="5" stroke-linejoin="round"/>
          <path d="M700 421l38-6l28 5l42-4l30-3l-36 9l-44 4l-26 2z" fill="#3a0007"/>
          <circle id="lacApex" cx="854" cy="415" r="5.5" fill="#fff" opacity=".95"/>
          <text x="836" y="384" text-anchor="middle" fill="#ffe3a6" font-size="22" font-weight="800" font-family="system-ui,sans-serif" style="paint-order:stroke;stroke:#08131f;stroke-width:5px">Apeks</text>
        </g>
        <g id="wallTear">
          <path d="M816 544l14 16l-8 14l18 16l-6 14l16 14" fill="none" stroke="#64030e" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M818 544l14 16l-6 14l16 16l-4 14l14 14" fill="none" stroke="#ed9b9e" stroke-width="2.8" opacity=".82"/>
        </g>` : ''}

        <g id="stitchLayer"></g>

        <!-- Source-differentiated bleeding streams -->
        <g id="flowOs" style="display:none">
          <path class="flow-body" id="osBody" d="M600 434C592 496 614 558 598 626S590 690 600 738"/>
          <path class="flow-shine" d="M600 438C592 496 614 558 598 626S590 690 600 738"/>
        </g>
        ${tr ? `
        <g id="flowLac" style="display:none">
          <path class="flow-arterial" id="lacBody" d="M750 424C762 472 714 516 728 574S654 668 622 726"/>
          <path class="flow-shine" d="M750 424C762 472 714 516 728 574S654 668 622 726"/>
          <g class="spurt" id="artSpurt">
            <circle cx="752" cy="422" r="13" fill="#df1a27"/>
            <path d="M754 416q34-42 62-32" stroke="#e82430" stroke-width="7" fill="none" stroke-linecap="round"/>
            <circle cx="826" cy="390" r="6.5" fill="#e82430"/>
          </g>
        </g>
        <path id="flowWall" style="display:none" d="M826 576q-26 52-94 84t-110 56" fill="none" stroke="#a60f1c" stroke-width="9.5" stroke-linecap="round" opacity=".92"/>` : ''}

        <!-- Blood pooling in posterior fornix & lower speculum blade -->
        <ellipse id="fornixPuddle" cx="${CX}" cy="698" rx="125" ry="30" fill="url(#bloodPoolGrad)" opacity="0.92"/>

        <!-- Pooled blood & clots obscuring the speculum aperture BEFORE swabbing -->
        <g id="bloodPool">
          <path fill="url(#bloodPoolGrad)" d="M342 440C362 344 432 320 488 296C542 260 594 300 650 272C712 264 752 316 802 332C864 360 854 440 874 510C886 594 824 640 778 692C714 756 654 748 600 760C530 764 468 742 414 696C358 648 312 566 342 440Z" opacity=".97"/>
          <g fill="url(#clotGrad)">
            <path d="M484 528q38-34 86-10q26 32-18 50q-54 14-68-40z"/>
            <path d="M648 594q44-22 62 14q-10 34-52 26q-30-18-10-40z"/>
            <path d="M630 390q28-14 44 8q-4 22-32 18q-20-10-12-26z"/>
          </g>
          <g fill="none" stroke="#ff949c" stroke-linecap="round" opacity=".42">
            <path d="M420 436q18-60 84-78" stroke-width="11"/>
            <path d="M674 334q52 12 86 44" stroke-width="7.5"/>
            <path d="M526 676q58 26 116 6" stroke-width="8.5"/>
          </g>
        </g>
      </g>

      <!-- Live blood stream trickling down the lower steel speculum blade -->
      <g id="gutterLayer" style="pointer-events:none">
        <path id="gutterStream" d="M600 712V855" stroke="#9e0c18" stroke-width="11" stroke-linecap="round" opacity="0.88"/>
        <circle id="dripDot" cx="600" cy="790" r="6.5" fill="#d11524"/>
      </g>

      <!-- Interactive anatomical hotspots (visible after swabbing — crisp readable labels!) -->
      <g id="specSpots" style="display:none">
        <g>
          <circle class="spot" id="sp-os" data-s="os" tabindex="0" role="button" aria-label="Periksa aliran darah dari OUE" cx="${CX}" cy="${CY}" r="46"/>
          <text x="${CX}" y="${CY - 58}" text-anchor="middle" fill="#ffe6ae" font-size="22" font-weight="800" font-family="system-ui,sans-serif" style="pointer-events:none;paint-order:stroke;stroke:#08131f;stroke-width:5.5px">OUE</text>
        </g>
        <g>
          <circle class="spot" id="sp-wall" data-s="wall" tabindex="0" role="button" aria-label="Periksa dinding vagina kiri dan hematoma" cx="834" cy="580" r="44"/>
          <text x="834" y="648" text-anchor="middle" fill="#ffe6ae" font-size="21" font-weight="800" font-family="system-ui,sans-serif" style="pointer-events:none;paint-order:stroke;stroke:#08131f;stroke-width:5.5px">Dinding &amp; Hematoma</text>
        </g>
        <g>
          <circle class="spot" id="sp-perineum" data-s="perineum" tabindex="0" role="button" aria-label="Periksa perineum dan introitus posterior" cx="412" cy="762" r="40"/>
          <text x="412" y="824" text-anchor="middle" fill="#ffe6ae" font-size="21" font-weight="800" font-family="system-ui,sans-serif" style="pointer-events:none;paint-order:stroke;stroke:#08131f;stroke-width:5.5px">Perineum</text>
        </g>
      </g>

      <!-- Forceps & Clamping layers -->
      <g id="forcepsLayer" style="pointer-events:none"></g>
      <g id="clampLayer" style="pointer-events:none"></g>

      <!-- Sponge stick swabbing animation -->
      <g id="spongeAnim" style="display:none">
        <path d="M40 12L660 205" stroke="url(#rfSteel)" stroke-width="17" stroke-linecap="round"/>
        <path d="M-36-22q32-36 66-6q36 10 22 48q-14 38-56 26q-46-6-32-68z" fill="#f6f3ec" stroke="#b6afa2" stroke-width="3"/>
        <path d="M-24-2q22-14 44-2M-26 22q24 14 50 0" stroke="#c7c0b2" stroke-width="3" fill="none"/>
        <path d="M-32 6q26 32 56 26q10 22-14 28q-36-4-42-54z" fill="#a61320" opacity=".88"/>
      </g>
    </svg>`;
  }

  function startDripLoop() {
    if (animRaf) return;
    const loop = ts => {
      const dt = Math.min(0.05, (ts - lastFrame) / 1000 || 0);
      lastFrame = ts;
      const S = OBSIM.S;
      if (S && S.view === 'spec' && !S.paused && !OBSIM.api.modalOpen()) {
        const speed = OBSIM.dom.clamp(S.rate / 35, 0.25, 2.8);
        animT = (animT + dt * speed) % 1;
        const dot = document.getElementById('dripDot');
        if (dot) {
          dot.setAttribute('cy', (720 + animT * 125).toFixed(1));
          dot.setAttribute('opacity', OBSIM.api.controlled() ? '0.2' : '0.95');
        }
        // In Real-time mode, active bleeding slowly refills the speculum field continuously!
        if (S.timeMode === 'realtime' && !OBSIM.api.controlled()) {
          const prevFull = (S.spec.obscure ?? 1) >= 0.72;
          addSpecBleedingObscure(dt * 1.4);
          const nowFull = (S.spec.obscure ?? 1) >= 0.72;
          if (!prevFull && nowFull) {
            OBSIM.api.toast('Darah Menutup Lapangan!', 'Perdarahan aktif menggenang kembali — klik "Kasa Tekan / Usap".', 'warn');
          }
          const bp = document.getElementById('bloodPool');
          if (bp) bp.style.opacity = (S.spec.obscure ?? 0).toFixed(2);
        }
      }
      animRaf = requestAnimationFrame(loop);
    };
    animRaf = requestAnimationFrame(loop);
  }

  OBSIM.VIEWS.spec = {
    render(el) {
      const S = OBSIM.S, api = OBSIM.api, { $, $$ } = OBSIM.dom;
      const clockSegs = SEG.map((s, i) => {
        const a0 = (i * 60 - 90 + 4) * Math.PI / 180;
        const a1 = (i * 60 - 30 - 4) * Math.PI / 180;
        const r = 36;
        return `<path class="cseg" id="cseg${i}" d="M${50 + r * Math.cos(a0)} ${50 + r * Math.sin(a0)}A${r} ${r} 0 0 1 ${50 + r * Math.cos(a1)} ${50 + r * Math.sin(a1)}"/>`;
      }).join('');

      el.innerHTML = `<div class="spec-shell${OBSIM.setBay3dMode ? ' spec-dive-in' : ''}">
        <div class="spec-canvas-wrap">
          <div class="spec-plate" id="specPlate">
            <canvas class="spec-base" id="specBaseCanvas" width="${W}" height="${H}"></canvas>
            ${buildSpecSVG()}
          </div>

          <div class="spec-hud-left">
            <div class="spec-hud-title">Inspekulo 360°</div>
            <div class="spec-clock-row">
              <svg class="spec-clock-svg" viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" r="36" fill="none" stroke="#182d46" stroke-width="11"/>
                ${clockSegs}
                <text x="50" y="55" text-anchor="middle" fill="#edf4fc" font-size="18" font-weight="800" font-family="ui-monospace,monospace" id="ccount">0/6</text>
              </svg>
              <div class="spec-checklist">
                <div class="spec-chk" id="chkSwab">○ Usap darah</div>
                <div class="spec-chk" id="chkWall">○ Dinding &amp; hem.</div>
                <div class="spec-chk" id="chkPeri">○ Perineum</div>
                <div class="spec-chk" id="chkSrc">○ Sumber darah</div>
              </div>
            </div>
          </div>

          <div class="spec-status-pill">
            <b>Status Lapangan · <span id="specClarityBadge" class="c-bad">Tertutup</span></b>
            <span id="specHintTxt">Tertutup darah &amp; bekuan — tekan/usap dengan kasa (sponge stick).</span>
          </div>

          <div class="spec-drape-badge" title="Volume darah di drape terkalibrasi">
            <div class="spec-drape-bar"><i id="specDrapeFill"></i></div>
            <div>
              <div class="muted" style="font-size:0.85em">Drape</div>
              <b class="num" id="specDrapeVal">0 mL</b>
            </div>
          </div>
        </div>

        <div class="spec-toolbar">
          <div class="spec-toolbar-left">
            <div class="spec-zoom" title="Zoom in / Zoom out tampilan inspekulo">
              <button id="btnZoomOut" aria-label="Zoom out">−</button>
              <span class="num" id="zoomVal">100%</span>
              <button id="btnZoomIn" aria-label="Zoom in">+</button>
              <button id="btnZoomReset" aria-label="Reset zoom" title="Reset ke 100%">↺</button>
            </div>
            <span><b>Spekulum Bivalve</b> · Kanan layar = kiri pasien (jam 3)</span>
          </div>
          <div class="spec-toolbar-btns">
            ${OBSIM.setBay3dMode ? '<button class="sbtn" id="btnSpec3dBed" title="Lihat posisi pasien 3D dalam Litotomi di bed obstetri">🦵 Bed 3D Litotomi</button>' : ''}
            <button class="sbtn primary" id="btnSwab">Kasa Tekan / Usap</button>
            <button class="sbtn" id="btnWalk">Pasang Ring Forceps</button>
            <button class="sbtn warn" id="btnClamp">Klem Laserasi</button>
            <button class="sbtn primary" id="btnSuture">Jahit Repair</button>
            <button class="sbtn" id="btnSpecBack">Kembali</button>
          </div>
        </div>
      </div>`;

      const baseCv = buildBasePlate();
      $('#specBaseCanvas', el).getContext('2d').drawImage(baseCv, 0, 0);

      const applyZoom = z => {
        specZoom = OBSIM.dom.clamp(Math.round(z * 10) / 10, 0.8, 2.2);
        const pl = $('#specPlate', el);
        if (pl) pl.style.transform = `scale(${specZoom})`;
        const zv = $('#zoomVal', el);
        if (zv) zv.textContent = Math.round(specZoom * 100) + '%';
      };
      applyZoom(specZoom);
      $('#btnZoomIn', el).onclick = () => applyZoom(specZoom + 0.2);
      $('#btnZoomOut', el).onclick = () => applyZoom(specZoom - 0.2);
      $('#btnZoomReset', el).onclick = () => applyZoom(1.0);
      el.querySelector('.spec-canvas-wrap').addEventListener('wheel', e => {
        e.preventDefault();
        applyZoom(specZoom + (e.deltaY < 0 ? 0.15 : -0.15));
      }, { passive: false });

      $('#btnSwab', el).onclick = () => {
        const sp = $('#spongeAnim', el);
        sp.style.display = '';
        sp.classList.remove('sweep');
        void sp.getBBox();
        sp.classList.add('sweep');
        const wasFirst = S.spec.firstSwabDone === undefined;
        const prevObs = S.spec.obscure ?? (S.spec.swab ? 0 : 1);
        S.spec.firstSwabDone = true;
        S.spec.swab = true;
        S.spec.obscure = 0;

        // Add blood-soaked 10x10 cm surgical gauze swab (dry 5 g; Bose Slide 72 ≈ 35–58 mL) to cumulative QBL tray!
        if (prevObs >= 0.30) {
          S.swabCount = (S.swabCount || 0) + 1;
          const dry = (OBSIM.DRY_WEIGHTS && OBSIM.DRY_WEIGHTS.gauze_10x10) ? OBSIM.DRY_WEIGHTS.gauze_10x10.dry : 5;
          const soakedMl = Math.round(28 + Math.min(1, prevObs) * 28); // ~36–56 mL per soaked 10x10 cm swab
          S.loss += soakedMl;
          S.items.push({
            id: 'sw' + S.swabCount,
            name: `Kasa tindakan inspekulo #${S.swabCount} (10×10 cm)`,
            dry,
            wet: dry + soakedMl,
            done: false,
            isNew: true
          });
        }

        api.spendActionTime('spec_swab');
        api.log(wasFirst
          ? 'Darah & bekuan ditekan/diusap dengan kasa 10×10 cm (masuk antrean Timbangan QBL); porsio & dinding vagina terpapar.'
          : 'Kasa tekan / usap ulang dilakukan (kasa jenuh ditambahkan ke antrean Timbangan QBL).');
        if (wasFirst) {
          api.toast('Lapangan Terpapar', 'Telusuri pinggir mulut rahim (serviks) melingkar 360° dengan ring forceps, lalu periksa OUE, dinding vagina, dan perineum.');
        }
        api.renderAll();
      };

      $('#btnWalk', el).onclick = walkCervix;
      const cxHit = $('#cervixHit', el);
      cxHit.onclick = walkCervix;
      cxHit.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); walkCervix(); } };

      $('#btnClamp', el).onclick = () => {
        const obs = S.spec.obscure ?? (S.spec.swab ? 0 : 1);
        if (!S.spec.swab || obs >= 0.72) return api.toast('Kasa Tekan / Usap Dulu', 'Darah menutupi lapangan — tekan/usap dulu dengan kasa sebelum memasang klem.');
        if (!S.c.dx.trauma) return api.toast('Tidak Ada Laserasi', 'Bibir serviks dan dinding vagina utuh pada kasus ini.');
        if (!S.spec.seen.cervix) return api.toast('Identifikasi Luka Dulu', 'Telusuri serviks dengan ring forceps hingga lokasi laserasi ditemukan.');
        if (S.repair >= 1) return api.toast('Sudah Terjahit', 'Hemostasis definitif sudah tercapai.');
        S.clamped = !S.clamped;
        if (S.clamped) {
          api.mark('clamp');
          api.spendActionTime('spec_clamp');
          api.log('Ring forceps dipasang menjepit tepi laserasi serviks jam 3 (kontrol bridging sementara).', 'good');
          api.toast('Klem Temporer Terpasang', 'Perdarahan berkurang bermakna & darah tidak cepat menggenang lagi. Lanjutkan jahit repair dari atas apeks atau eskalasi.', 'good');
        } else {
          api.log('Klem temporer pada serviks dilepas.', 'warn');
        }
        api.renderAll();
      };

      $('#btnSuture', el).onclick = () => {
        const obs = S.spec.obscure ?? (S.spec.swab ? 0 : 1);
        if (S.repair >= 1) return api.toast('Sudah Dijahit', 'Hemostasis laserasi sudah tercapai.');
        if (!S.c.dx.trauma) return api.toast('Tidak Ada Laserasi', 'Tidak ditemukan robekan jalan lahir yang memerlukan penjahitan.');
        if (!S.spec.swab || obs >= 0.72) return api.toast('Lapangan Tertutup Darah', 'Tekan/usap dulu dengan "Kasa Tekan / Usap" agar apeks luka terlihat jelas sebelum menjahit!');
        if (!S.spec.seen.cervix) return api.toast('Identifikasi Dulu', 'Usap darah lalu telusuri serviks 360° hingga apeks laserasi teridentifikasi.');
        api.choose('Jahit Repair Laserasi Serviks & Vagina',
          'Pastikan pencahayaan, analgesia, asisten, dan visualisasi apeks (ujung terdalam robekan) adekuat.', [
          ['Mulai di atas apeks laserasi, jahit jelujur/terputus benang absorbable (polyglactin/chromic 0) + repair robekan dinding vagina', () => {
            S.repair = 1; S.clamped = false; S.spec.obscure = 0; S.spec.swab = true;
            api.mark('repair');
            api.spendActionTime('spec_suture');
            api.log('Laserasi serviks (dari atas apeks) & dinding vagina dijahit; hemostasis tercapai.', 'good');
            api.toast('Repair Definitif Berhasil', 'Hemostasis tercapai dari atas apeks hingga tepi distal.', 'good');
          }],
          ['Jahit dari tepi distal ke arah apeks, berhenti di batas yang mudah dijangkau', () => {
            S.repair = 0.5;
            api.spendActionTime('spec_suture');
            api.violate('Apeks laserasi tidak terjahit', 'Pembuluh darah yang retraksi di atas apeks terus berdarah dan berisiko membentuk hematoma luas. Ulangi dari atas apeks.');
          }]
        ], 'Aturan emas menjahit robekan serviks: jahitan pertama WAJIB dimulai DI ATAS APEKS (ujung terdalam robekan) agar cabang arteri uterina yang tertarik ke atas ikut terikat dan tidak membentuk hematoma!');
      };

      const b3d = $('#btnSpec3dBed', el);
      if (b3d) {
        b3d.onclick = () => {
          OBSIM.setBay3dMode('litho', true);
          api.setView('bay');
        };
      }
      $('#btnSpecBack', el).onclick = () => {
        if (OBSIM.setBay3dMode) OBSIM.setBay3dMode('suite', true);
        api.setView('bay');
      };

      $$('.spot', el).forEach(c => {
        const inspect = () => {
          const obs = S.spec.obscure ?? (S.spec.swab ? 0 : 1);
          if (!S.spec.swab || obs >= 0.72) return api.toast('Pandangan Tertutup Darah', 'Klik "Kasa Tekan / Usap" terlebih dahulu untuk membersihkan genangan darah.');
          const k = c.dataset.s;
          if (!S.spec.seen[k]) api.spendActionTime('spec_spot');
          S.spec.seen[k] = true;
          addSpecBleedingObscure(15);
          const [t, d] = specFinding(k);
          api.finding(t, `<p>${d}</p>`);
          checkSpecDone();
          api.renderAll();
        };
        c.onclick = inspect;
        c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inspect(); } };
      });

      startDripLoop();
    },

    update() {
      const S = OBSIM.S, { $, clamp } = OBSIM.dom;
      const bp = $('#bloodPool');
      if (!bp) return;

      const obs = S.spec.obscure ?? (S.spec.swab ? 0 : 1);
      const swab = S.spec.swab && obs < 0.72;
      const partial = swab && obs >= 0.35;
      const tr = S.c.dx.trauma;
      const f = clamp(S.rate / S.c.rate, 0, 1);
      const live = !OBSIM.api.controlled();
      const show = (id, on) => { const e = $('#' + id); if (e) e.style.display = on ? '' : 'none'; };

      // Blood pool opacity smoothly reflects clear (0) -> partial (0.4-0.68) -> fully flooded (0.98)!
      bp.style.opacity = obs >= 0.72 ? '0.98' : obs.toFixed(2);
      bp.style.pointerEvents = obs >= 0.72 ? '' : 'none';
      show('specSpots', swab);
      show('tissueFrag', !!(S.c.dx.tissue && !S.evac));

      const fromOs = live && (S.c.dx.tone || (S.c.dx.tissue && !S.evac) || S.c.dx.thrombin);
      show('flowOs', swab && fromOs);
      const osBody = $('#osBody');
      if (osBody) {
        osBody.setAttribute('class', S.c.dx.thrombin ? 'flow-watery' : 'flow-body');
        osBody.style.strokeWidth = (8 + 18 * f) + 'px';
      }

      if (tr) {
        const open = S.repair < 1 && (S.spec.q === 1 || S.spec.seen.cervix);
        show('lacClosed', S.repair < 1 && !open);
        show('lacOpen', open || (S.repair > 0 && S.repair < 1));
        show('flowLac', swab && S.repair < 1);
        show('flowWall', swab && S.repair < 1);
        show('wallTear', S.repair < 1);
        const lacBody = $('#lacBody');
        if (lacBody) lacBody.style.strokeWidth = (S.clamped ? 5 : (7 + 15 * f)) + 'px';
        const sp = $('#artSpurt');
        if (sp) {
          sp.style.display = S.clamped ? 'none' : '';
          sp.style.animationDuration = clamp(60 / S.hr, 0.32, 1.15) + 's';
        }
      }

      const gs = $('#gutterStream');
      if (gs) {
        gs.style.strokeWidth = live ? (4 + 10 * f) + 'px' : '2.5px';
        gs.style.opacity = live ? '0.88' : '0.2';
      }
      const dFill = $('#specDrapeFill');
      if (dFill) dFill.style.height = (clamp(S.drape / 1200, 0, 1) * 100).toFixed(1) + '%';
      const dVal = $('#specDrapeVal');
      if (dVal) dVal.textContent = Math.round(S.drape) + ' mL';

      const pud = $('#fornixPuddle');
      const pk = swab ? (live ? f : 0.14) : 0;
      pud.setAttribute('rx', (42 + 120 * pk).toFixed(0));
      pud.setAttribute('ry', (10 + 26 * pk).toFixed(0));
      pud.style.display = swab ? '' : 'none';
      $('#specPallor').setAttribute('opacity', clamp((OBSIM.api.shockIndex() - 0.9) * 0.28, 0, 0.22).toFixed(2));

      const st = $('#stitchLayer');
      if (st && st.dataset.lv !== String(S.repair)) {
        st.dataset.lv = String(S.repair);
        st.innerHTML = stitchesSVG(S.repair);
      }
      const cl = $('#clampLayer');
      if (cl && cl.dataset.cl !== String(S.clamped)) {
        cl.dataset.cl = String(S.clamped);
        cl.innerHTML = (S.clamped && tr && S.repair < 1) ? clampOverlaySVG() : '';
      }
      const fc = $('#forcepsLayer'), q = S.spec.q;
      if (fc && fc.dataset.q !== String(q)) {
        fc.dataset.q = String(q);
        fc.innerHTML = q < 0 ? '' : ringForcepsSVG(q * 2) + ringForcepsSVG((q * 2 + 2) % 12);
      }

      SEG.forEach((_, i) => {
        const s = $('#cseg' + i);
        if (!s) return;
        const foundTear = tr && i === 1 && S.spec.walked[i] && S.repair < 1;
        s.classList.toggle('on', !!S.spec.walked[i] && !foundTear);
        s.classList.toggle('alert', foundTear);
        s.classList.toggle('now', q === i);
      });
      const nWalk = SEG.filter((_, i) => S.spec.walked[i]).length;
      $('#ccount').textContent = nWalk + '/6';

      const setChk = (id, done, txt, warn = false) => {
        const el = $('#' + id);
        if (!el) return;
        el.className = 'spec-chk' + (warn ? ' warn' : done ? ' done' : '');
        el.textContent = (warn ? '!' : done ? '✓' : '○') + ' ' + txt;
      };
      setChk('chkSwab', swab, 'Usap darah');
      setChk('chkWall', !!S.spec.seen.wall, 'Dinding & hem.', tr && !!S.spec.seen.wall && S.repair < 1);
      setChk('chkPeri', !!S.spec.seen.perineum, 'Perineum');
      const srcFound = (tr && S.spec.seen.cervix) || (!tr && S.spec.seen.os);
      setChk('chkSrc', srcFound, tr ? (S.repair >= 1 ? 'Laserasi terjahit' : S.clamped ? 'Laserasi diklem' : 'Laserasi jam 3') : 'Sumber OUE', tr && S.spec.seen.cervix && S.repair < 1);

      const spOs = $('#sp-os'), spWall = $('#sp-wall'), spPeri = $('#sp-perineum');
      if (spOs) { spOs.classList.toggle('inspected', !!S.spec.seen.os); spOs.classList.toggle('bleeding', fromOs && !S.spec.seen.os); }
      if (spWall) { spWall.classList.toggle('inspected', !!S.spec.seen.wall); spWall.classList.toggle('bleeding', tr && S.repair < 1); }
      if (spPeri) spPeri.classList.toggle('inspected', !!S.spec.seen.perineum);

      const cb = $('#specClarityBadge');
      if (cb) {
        if (!swab) { cb.className = 'c-bad'; cb.textContent = 'Tertutup Darah'; }
        else if (partial) { cb.className = 'c-warn'; cb.textContent = 'Tertutup Parsial'; }
        else { cb.className = 'c-good'; cb.textContent = 'Jelas ✓'; }
      }

      const hint = $('#specHintTxt');
      if (hint) {
        if (!swab) hint.textContent = 'Darah aktif menggenang penuh — klik "Kasa Tekan / Usap" agar porsio & luka terlihat.';
        else if (partial) hint.textContent = 'Darah mulai menggenang parsial! Tekan/usap ulang dengan kasa bila pandangan mulai kabur.';
        else if (tr && S.repair >= 1) hint.textContent = 'Laserasi jam 3 & dinding vagina terjahit rapi. Hemostasis tercapai.';
        else if (tr && S.clamped) hint.textContent = 'Laserasi jam 3 diklem sementara (bridging). Lanjutkan jahit repair atau eskalasi.';
        else if (tr && S.spec.seen.cervix) hint.textContent = 'Robekan porsio jam 3 menyembur aktif + robekan dinding vagina kiri!';
        else if (S.c.dx.tissue && !S.evac) hint.textContent = 'Fragmen plasenta tampak di OUE (mulut rahim) dengan aliran darah dari kavum uteri.';
        else if (S.c.dx.tone && live) hint.textContent = 'Serviks utuh; darah gelap mengalir dari OUE (sumber kavum uteri / atonia).';
        else hint.textContent = 'Telusuri serviks 360°, OUE, dinding vagina/hematoma, dan perineum.';
      }

      const btnSwab = $('#btnSwab'), btnWalk = $('#btnWalk'), btnClamp = $('#btnClamp'), btnSuture = $('#btnSuture');
      if (btnSwab) {
        btnSwab.className = 'sbtn' + (!swab ? ' primary' : partial ? ' warn' : '');
        btnSwab.textContent = !swab ? 'Kasa Tekan / Usap!' : partial ? 'Kasa Tekan Ulang' : 'Kasa Tekan / Usap';
      }
      if (btnWalk) btnWalk.textContent = q < 0 ? 'Pasang Ring Forceps' : `Geser Klem → Jam ${SEG[(q + 1) % 6]}`;
      if (btnClamp) {
        btnClamp.textContent = S.clamped ? 'Lepas Klem' : 'Klem Laserasi';
        btnClamp.disabled = !swab || S.repair >= 1 || !tr;
      }
      if (btnSuture) btnSuture.disabled = !swab || S.repair >= 1 || !tr;
    }
  };
})(window);
