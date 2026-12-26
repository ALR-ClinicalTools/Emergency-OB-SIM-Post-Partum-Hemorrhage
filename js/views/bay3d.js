/* ============================================================================
 * OB-SIM PPH — Nendoroid-Grade Chibi-Anime 3D Resuscitation Suite (bay3d.js)
 * - True ~2.3-head Nendoroid chibi proportions with custom LatheGeometry
 *   plump-cheek sculpted heads, crisp anime outlines, and 1024x512 luminous
 *   anime face textures (crescent-glow irises, catchlights, lash flicks,
 *   anime cheek blush lines, dynamic blinking/pallor/sweat/expression).
 * - Custom painted CanvasTexture clothing & accessories inspired directly by
 *   the user's chibi references:
 *   * Dokter Jaga: Patterned "EMERGENCY" scrub cap (pills/capsules/vials),
 *     thick arched brows, rounded-rect glasses with temples, chin stubble,
 *     charcoal V-neck scrubs with pocket/pens/ID, stethoscope, 5-finger gloves.
 *   * Bidan: Smooth layered teal hijab framing plump cheeks, pleated mask,
 *     textured teal scrubs with pockets/lanyard, white medical Crocs.
 *   * Perawat: Swept anime bangs + low side bun, navy scrubs with scissors &
 *     pens in chest pocket, pleated mask, white sneakers.
 *   * Konsulen Obsgyn: Layered anime hair spikes, glasses, tailored white coat
 *     with lapels/pockets/tie over dark scrubs, stethoscope (walks in on help!).
 *   * Obstetric Patient: Layered swept tapered anime bangs + hair highlight arc,
 *     luminous anime eyes reacting live to PPH shock/distress/recovery, quilted
 *     underpad & dynamic blood stain.
 * - Convertible 3D Lithotomy Bed + Cinematic Camera Dive into Inspekulo POV
 *   + Live 3D Bedside KBI posture + ALL 3D bedside interventions!
 * ============================================================================ */
(function (global) {
  'use strict';
  const OBSIM = (global.OBSIM = global.OBSIM || {});

  let rafId = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let lastTs = 0;
  let clockT = 0;
  let obgynWalk = 0;
  let lithoBlend = 0;
  let resizeObs = null;
  let refs = null;
  let hotAnchors = null;

  /* Camera Spherical Orbit Presets */
  const CAM_PRESETS = {
    suite:    { theta: 0.20, phi: 1.16, radius: 4.80, tx: 0.04, ty: 0.80, tz: 0.12 },
    patient:  { theta: 0.22, phi: 1.02, radius: 2.20, tx: -0.34, ty: 0.96, tz: 0.08 },
    litho:    { theta: 1.08, phi: 1.12, radius: 2.65, tx: 0.65, ty: 0.86, tz: 0.06 },
    specDive: { theta: 1.54, phi: 1.38, radius: 0.88, tx: 0.50, ty: 0.82, tz: 0.00 },
    kbi:      { theta: 0.72, phi: 1.06, radius: 2.55, tx: 0.24, ty: 0.92, tz: 0.14 },
    drape:    { theta: 0.62, phi: 1.18, radius: 2.70, tx: 0.28, ty: 0.70, tz: 0.22 },
    monitor:  { theta: 0.08, phi: 1.32, radius: 2.70, tx: 0.48, ty: 1.68, tz: -1.45 }
  };
  const camState = {
    cur:  { ...CAM_PRESETS.suite },
    goal: { ...CAM_PRESETS.suite },
    dragging: false,
    lx: 0, ly: 0,
    preset: 'suite',
    forceLitho: false,
    forceKbi: false,
    diving: false
  };

  let fxQueue = [];
  OBSIM.triggerBayFx = function (type, label, color = '#4de2e2') {
    fxQueue.push({ type, label, color, startT: clockT, dur: 3.0 });
    if (fxQueue.length > 3) fxQueue.shift();
  };

  OBSIM.setBay3dMode = function (mode, pullOutFromSpec = false) {
    camState.diving = false;
    camState.forceLitho = (mode === 'litho');
    camState.forceKbi   = (mode === 'kbi');
    const p = CAM_PRESETS[mode] || CAM_PRESETS.suite;
    camState.preset = CAM_PRESETS[mode] ? mode : 'suite';
    if (pullOutFromSpec) {
      lithoBlend = 1;
      Object.assign(camState.cur, CAM_PRESETS.specDive);
    }
    Object.assign(camState.goal, p);
  };

  OBSIM.diveToSpeculum = function (onComplete) {
    if (camState.diving) return;
    camState.diving = true;
    camState.forceLitho = true;
    camState.forceKbi = false;
    camState.preset = 'litho';
    Object.assign(camState.goal, CAM_PRESETS.litho);
    OBSIM.triggerBayFx('litho', '🦵 Posisi Litotomi → Zoom ke POV Spekulum…', '#4de2e2');
    setTimeout(() => {
      if (!camState.diving) return;
      Object.assign(camState.goal, CAM_PRESETS.specDive);
      const shell = document.getElementById('bayShell');
      if (shell) shell.classList.add('bay3d-diving');
      setTimeout(() => {
        camState.diving = false;
        if (shell) shell.classList.remove('bay3d-diving');
        if (onComplete) onComplete();
      }, 520);
    }, 480);
  };

  /* ---------- Smooth Nendoroid Anime Cel-Shading Materials ---------- */
  let toonGradTex = null;
  function getToonGrad(THREE) {
    if (toonGradTex) return toonGradTex;
    // Soft warm-lit 4-step anime ramp (brighter midtones so chibi characters look clean & lively!)
    const data = new Uint8Array([
      152, 156, 174, 255,
      198, 202, 214, 255,
      236, 238, 245, 255,
      255, 255, 255, 255
    ]);
    toonGradTex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
    toonGradTex.minFilter = THREE.NearestFilter;
    toonGradTex.magFilter = THREE.NearestFilter;
    toonGradTex.needsUpdate = true;
    return toonGradTex;
  }

  function toonMat(THREE, color, opts = {}) {
    return new THREE.MeshToonMaterial(Object.assign({
      color,
      gradientMap: getToonGrad(THREE)
    }, opts));
  }

  function stdMat(THREE, color, roughness = 0.42, metalness = 0.25, opts = {}) {
    return new THREE.MeshStandardMaterial(Object.assign({
      color, roughness, metalness
    }, opts));
  }

  function addMesh(THREE, parent, geo, mat, x = 0, y = 0, z = 0, cast = true) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  /* Crisp dark-brown/ink anime figurine outline (just like the reference illustrations!) */
  function addOutline(THREE, targetMesh, scale = 1.036, color = 0x231b24) {
    const out = new THREE.Mesh(
      targetMesh.geometry,
      new THREE.MeshBasicMaterial({ color, side: THREE.BackSide })
    );
    out.scale.setScalar(scale);
    targetMesh.add(out);
    return out;
  }

  /* Custom Plump-Cheek Nendoroid Chibi Head Geometry (LatheGeometry, NOT a plain sphere!) */
  function createNendoroidHeadGeo(THREE, radius = 0.275) {
    const pts = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 = chin bottom, 1 = crown top
      const ang = (t - 0.5) * Math.PI; // -PI/2 .. +PI/2
      let r = Math.cos(ang);
      let y = Math.sin(ang);
      // Plump lower chibi cheeks around t = 0.30..0.46, gently tapered cute chin at t < 0.20!
      const cheekBulge = Math.exp(-Math.pow((t - 0.34) / 0.17, 2)) * 0.085;
      const chinTaper  = t < 0.16 ? (1 - (0.16 - t) * 1.05) : 1;
      const crownSoft  = t > 0.72 ? (1 - (t - 0.72) * 0.12) : 1;
      r = Math.max(0.001, r * (1 + cheekBulge) * chinTaper * crownSoft) * radius;
      y = y * radius * 0.96;
      pts.push(new THREE.Vector2(r, y));
    }
    const geo = new THREE.LatheGeometry(pts, 36);
    geo.computeVertexNormals();
    return geo;
  }

  /* Tapered Sculpted Anime Hair Lock (curved ribbon/strand — NOT floating spheres!) */
  function createHairLockGeo(THREE, len = 0.26, w0 = 0.055, curveOut = 0.05) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(curveOut * 0.65, -len * 0.38, 0.03),
      new THREE.Vector3(curveOut, -len * 0.75, 0.02),
      new THREE.Vector3(curveOut * 0.45, -len, -0.01)
    ]);
    const geo = new THREE.TubeGeometry(curve, 12, w0, 10, false);
    // Taper radius cleanly toward sharp cute anime hair tip!
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const frac = Math.min(1, Math.max(0, -v.y / len)); // 0 at root -> 1 at tip
      const center = curve.getPoint(frac);
      const taper = Math.max(0.08, Math.pow(1 - frac, 0.72));
      v.sub(center).multiplyScalar(taper).add(center);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /* Detailed Cute Chibi Hand (rounded palm + thumb + 4 soft fingers) */
  function buildChibiHand(THREE, mat, sideSign = 1) {
    const h = new THREE.Group();
    const palm = addMesh(THREE, h, new THREE.SphereGeometry(0.046, 14, 12), mat, 0, -0.018, 0);
    palm.scale.set(1.06, 1.04, 0.76);
    addOutline(THREE, palm, 1.05, 0x231b24);
    const thumb = addMesh(THREE, h, new THREE.CapsuleGeometry(0.015, 0.026, 6, 8), mat, -sideSign * 0.044, -0.016, 0.022, false);
    thumb.rotation.set(0.3, 0, sideSign * 0.68);
    for (let i = 0; i < 4; i++) {
      const fx = (-0.026 + i * 0.0175);
      const fl = (i === 1 || i === 2) ? 0.028 : 0.022;
      const fg = addMesh(THREE, h, new THREE.CapsuleGeometry(0.0115, fl, 5, 8), mat, fx, -0.056, 0.010, false);
      fg.rotation.x = 0.25;
    }
    return h;
  }

  /* ---------- Ultra-Crisp 1024x512 Nendoroid Chibi-Anime Face Texture ---------- */
  function createAnimeFace(THREE, cfg = {}) {
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 512;
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    const ctx = cv.getContext('2d');

    const baseSkin  = cfg.skin || '#f4d1b6';
    const eyeColor  = cfg.eyeColor || '#4d2b1c';
    const eyeMid    = cfg.eyeMid || '#8f5233';
    const eyeGlow   = cfg.eyeGlow || '#d99a62';
    const hasMask   = !!cfg.mask;
    const maskCol   = cfg.maskColor || '#c5f2ee';
    const stubble   = !!cfg.stubble;
    const browsCol  = cfg.browColor || '#2c1d16';
    const maleStyle = !!cfg.maleStyle;

    let lastKey = '';

    function draw(opts = {}) {
      const mood   = opts.mood || 'calm';
      const blink  = opts.blink || 0;
      const pallor = opts.pallor || 0;
      const sweat  = !!opts.sweat;

      const key = `${mood}|${Math.round(blink * 10)}|${Math.round(pallor * 12)}|${sweat ? 1 : 0}`;
      if (key === lastKey) return;
      lastKey = key;

      const c1 = new THREE.Color(baseSkin);
      const cPale = new THREE.Color('#dbd4cf');
      c1.lerp(cPale, Math.min(0.84, pallor));
      ctx.fillStyle = '#' + c1.getHexString();
      ctx.fillRect(0, 0, 1024, 512);

      // Center of front face on LatheGeometry (u = 0.5 -> x = 512, y = 244 right at equator so eyes sit cleanly behind glasses & below cap/hijab!)
      const cx = 512, cy = 244;

      // Soft anime rosy cheeks + delicate diagonal /// blush strokes (just like Images 2 & 3!)
      const blushAlpha = Math.max(0.02, (maleStyle ? 0.24 : 0.44) * (1 - pallor * 1.2));
      if (!hasMask) {
        for (const sd of [-1, 1]) {
          const bx = cx + sd * 92, by = cy + 40;
          const g = ctx.createRadialGradient(bx, by, 4, bx, by, 40);
          g.addColorStop(0, `rgba(242, 126, 132, ${blushAlpha.toFixed(2)})`);
          g.addColorStop(1, 'rgba(242, 126, 132, 0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(bx, by, 40, 0, Math.PI * 2); ctx.fill();
          if (blushAlpha > 0.14) {
            ctx.strokeStyle = `rgba(224, 102, 114, ${(blushAlpha * 0.72).toFixed(2)})`;
            ctx.lineWidth = 3.2;
            ctx.lineCap = 'round';
            for (const dx of [-12, 0, 12]) {
              ctx.beginPath();
              ctx.moveTo(bx + dx - 5, by + 7);
              ctx.lineTo(bx + dx + 5, by - 7);
              ctx.stroke();
            }
          }
        }
      }

      // Warm thin stubble beard along chin/jawline & faint mustache (EXACT match to Image 2 dr. Alrein!)
      if (stubble && !hasMask) {
        ctx.fillStyle = 'rgba(72, 48, 34, 0.14)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 104, 112, 34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(54, 34, 24, 0.58)';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        for (let a = -0.95; a <= 0.95; a += 0.11) {
          const sx = cx + Math.sin(a) * 116;
          const sy = cy + 62 + Math.cos(a) * 56;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.sin(a) * 5, sy + 9); ctx.stroke();
        }
        for (const sd of [-1, 1]) {
          for (let k = 0; k < 5; k++) {
            const mx = cx + sd * (12 + k * 8);
            const my = cy + 52 + k * 1.4;
            ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + sd * 3, my + 6); ctx.stroke();
          }
        }
      }

      // MASSIVE Luminous Nendoroid Anime Eyes!
      const droop = mood === 'critical' ? 0.62 : mood === 'shock' ? 0.28 : 0;
      const effBlink = Math.min(1, Math.max(blink, droop));

      for (const sd of [-1, 1]) {
        const ex = cx + sd * 62;
        const ey = cy - 4;
        const ew = maleStyle ? 40 : 44;
        const eh = (maleStyle ? 42 : 49) * (1 - effBlink * 0.88);

        if (effBlink > 0.82) {
          ctx.strokeStyle = '#24161a';
          ctx.lineWidth = 9.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(ex - ew * 0.85, ey + 6);
          ctx.quadraticCurveTo(ex, ey + (mood === 'anxious' ? -10 : 18), ex + ew * 0.85, ey + 6);
          ctx.stroke();
        } else {
          // Crisp white sclera + soft lavender-grey upper shadow
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.ellipse(ex, ey, ew, Math.max(8, eh), 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(130, 145, 180, 0.22)';
          ctx.beginPath(); ctx.ellipse(ex, ey - eh * 0.48, ew * 0.92, Math.max(4, eh * 0.42), 0, 0, Math.PI * 2); ctx.fill();

          // Large Glossy Layered Anime Iris
          const irW = maleStyle ? 30 : 34;
          const irH = Math.max(8, eh * 0.88);
          const ig = ctx.createLinearGradient(ex, ey - irH, ex, ey + irH);
          ig.addColorStop(0.0, '#1e1112');
          ig.addColorStop(0.42, eyeColor);
          ig.addColorStop(0.76, eyeMid);
          ig.addColorStop(1.0, eyeGlow);
          ctx.fillStyle = ig;
          ctx.beginPath(); ctx.ellipse(ex - sd * 3, ey + 2, irW, irH, 0, 0, Math.PI * 2); ctx.fill();

          // Luminous warm lower crescent glow inside iris (signature anime figurine look!)
          ctx.fillStyle = eyeGlow;
          ctx.globalAlpha = 0.65;
          ctx.beginPath();
          ctx.ellipse(ex - sd * 3, ey + irH * 0.45, irW * 0.66, Math.max(3, irH * 0.30), 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;

          // Deep glossy pupil
          const pScale = mood === 'anxious' ? 0.78 : mood === 'shock' ? 1.08 : 0.92;
          ctx.fillStyle = '#140b0d';
          ctx.beginPath();
          ctx.ellipse(ex - sd * 3, ey + 2, 13.5 * pScale, Math.max(4, irH * 0.42 * pScale), 0, 0, Math.PI * 2);
          ctx.fill();

          // Large crisp oval main specular highlight + secondary lower sparkle dot
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.ellipse(ex - sd * 3 - 12, ey - irH * 0.36, 11, 12.5, -0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(ex - sd * 3 + 12, ey + irH * 0.38, 5.2, 0, Math.PI * 2);
          ctx.fill();

          // Thick sweeping upper anime eyelashes + outer wing flick!
          ctx.strokeStyle = '#201318';
          ctx.lineWidth = maleStyle ? 10.5 : 12.0;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(ex - ew * 1.02, ey - eh * 0.08);
          ctx.quadraticCurveTo(ex, ey - eh * 1.24, ex + ew * 1.02, ey - eh * 0.08);
          ctx.stroke();
          // Cute outer lash flick
          if (!maleStyle) {
            ctx.lineWidth = 6.5;
            ctx.beginPath();
            ctx.moveTo(ex + sd * ew * 0.92, ey - eh * 0.25);
            ctx.lineTo(ex + sd * (ew + 11), ey - eh * 0.48);
            ctx.stroke();
          }

          // Subtle double-eyelid crease above eye
          ctx.strokeStyle = 'rgba(110, 62, 48, 0.48)';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(ex - ew * 0.65, ey - eh * 1.05);
          ctx.quadraticCurveTo(ex, ey - eh * 1.32, ex + ew * 0.65, ey - eh * 1.05);
          ctx.stroke();
        }

        // Expressive Arched Anime Brows (thick semi-large arched brows on Dokter Jaga!)
        ctx.strokeStyle = browsCol;
        ctx.lineWidth = cfg.thickBrow ? 14.5 : 8.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        const by = cy - (maleStyle ? 62 : 70);
        if (mood === 'anxious' || mood === 'shock') {
          ctx.moveTo(ex - sd * 32, by - 11);
          ctx.quadraticCurveTo(ex, by - 3, ex + sd * 30, by + 13);
        } else if (mood === 'focused') {
          ctx.moveTo(ex - sd * 34, by + 4);
          ctx.quadraticCurveTo(ex, by - 11, ex + sd * 34, by - 3);
        } else if (mood === 'critical') {
          ctx.moveTo(ex - sd * 30, by + 4);
          ctx.quadraticCurveTo(ex, by + 8, ex + sd * 28, by + 14);
        } else {
          ctx.moveTo(ex - sd * 32, by + 4);
          ctx.quadraticCurveTo(ex, by - 10, ex + sd * 32, by + 4);
        }
        ctx.stroke();
      }

      // Tiny cute anime nose dot
      ctx.fillStyle = 'rgba(145, 82, 60, 0.55)';
      ctx.beginPath(); ctx.ellipse(cx, cy + 36, 5.2, 3.4, 0, 0, Math.PI * 2); ctx.fill();

      // Surgical Mask Straps (actual 3D sculpted pleated mask sits cleanly in front!) OR Cute Expressive Anime Mouth
      if (hasMask) {
        ctx.strokeStyle = '#f2fafc';
        ctx.lineWidth = 6.0;
        ctx.beginPath(); ctx.moveTo(cx - 110, cy + 52); ctx.lineTo(cx - 210, cy + 16); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + 110, cy + 52); ctx.lineTo(cx + 210, cy + 16); ctx.stroke();
      } else {
        const lipCol = pallor > 0.55 ? '#9e7c82' : '#7a3c3a';
        ctx.strokeStyle = lipCol;
        ctx.fillStyle = '#c45b68';
        ctx.lineWidth = 6.2;
        ctx.lineCap = 'round';
        const my = cy + 68;
        if (mood === 'calm') {
          ctx.beginPath();
          ctx.moveTo(cx - 26, my - 2);
          ctx.quadraticCurveTo(cx, my + 18, cx + 26, my - 2);
          ctx.stroke();
        } else if (mood === 'focused') {
          ctx.beginPath();
          ctx.moveTo(cx - 22, my + 0);
          ctx.quadraticCurveTo(cx, my + 11, cx + 22, my + 0);
          ctx.stroke();
        } else if (mood === 'anxious') {
          ctx.fillStyle = '#a83c4c';
          ctx.beginPath(); ctx.ellipse(cx, my + 5, 22, 14, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#eb8d98';
          ctx.beginPath(); ctx.ellipse(cx, my + 12, 14, 6, 0, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = '#8a2d3a';
          ctx.beginPath(); ctx.ellipse(cx, my + 7, 25, 18, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }

      // Glistening anime sweat drops near temple
      if (sweat) {
        ctx.fillStyle = '#c6f4ff';
        ctx.strokeStyle = '#4fb3d6';
        ctx.lineWidth = 3.5;
        for (const [sx, sy, sr] of [[cx + 118, cy - 62, 13], [cx - 122, cy - 42, 10]]) {
          ctx.beginPath();
          ctx.moveTo(sx, sy - sr * 1.4);
          ctx.quadraticCurveTo(sx + sr, sy, sx, sy + sr);
          ctx.quadraticCurveTo(sx - sr, sy, sx, sy - sr * 1.4);
          ctx.fill(); ctx.stroke();
        }
      }

      tex.needsUpdate = true;
    }

    draw({ mood: cfg.initMood || 'calm', blink: 0, pallor: 0 });
    return { tex, draw };
  }

  /* ---------- Custom Patterned "EMERGENCY" Scrub Cap Texture (Inspired by Image 2!) ---------- */
  function createEmergencyCapTex(THREE) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#333b47';
    ctx.fillRect(0, 0, 512, 256);

    // Subtle fabric band seam near lower rim
    ctx.fillStyle = '#28303b';
    ctx.fillRect(0, 214, 512, 42);
    ctx.strokeStyle = '#4c586b';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.moveTo(0, 214); ctx.lineTo(512, 214); ctx.stroke();
    ctx.setLineDash([]);

    // Cute scattered medical capsules, pills, and tiny medicine vials around cap!
    const drawCapsule = (x, y, ang, c1, c2) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillStyle = c1; ctx.beginPath(); ctx.roundRect(-15, -7.5, 15, 15, [7.5, 0, 0, 7.5]); ctx.fill();
      ctx.fillStyle = c2; ctx.beginPath(); ctx.roundRect(0, -7.5, 15, 15, [0, 7.5, 7.5, 0]); ctx.fill();
      ctx.strokeStyle = '#1b2029'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(-15, -7.5, 30, 15, 7.5); ctx.stroke();
      ctx.restore();
    };
    drawCapsule(204, 134, -0.5, '#f06262', '#ffd166');
    drawCapsule(308, 128,  0.4, '#ff7b7b', '#ffffff');
    drawCapsule(256, 94,   0.1, '#ffd166', '#f4a261');
    drawCapsule(146, 154,  0.6, '#58bef5', '#ffffff');
    drawCapsule(368, 150, -0.4, '#46dc8e', '#ffffff');
    // Small medicine vial & colorful pills
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(334, 156, 16, 22);
    ctx.fillStyle = '#b45309'; ctx.fillRect(336, 164, 12, 12);
    ctx.fillStyle = '#94a3b8'; ctx.fillRect(337, 150, 10, 6);
    for (const [px, py, pc] of [[228, 108, '#ffd166'], [286, 108, '#58bef5'], [176, 126, '#46dc8e'], [338, 118, '#ff8c94'], [104, 146, '#ffd166'], [412, 146, '#58bef5']]) {
      ctx.fillStyle = pc; ctx.beginPath(); ctx.arc(px, py, 6.5, 0, Math.PI * 2); ctx.fill();
    }

    // Crisp bold "EMERGENCY" centered cleanly within front forehead arc (u = 0.5 -> x = 256!)
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 26px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EMERGENCY', 256, 198);

    const tex = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* ---------- Custom Detailed Scrub Tunic CanvasTexture (V-neck, pockets, scissors/pens, embroidery!) ---------- */
  function createScrubTex(THREE, cfg) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = cfg.baseHex || '#4b5563';
    ctx.fillRect(0, 0, 512, 256);

    // Subtle vertical shading folds
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(190, 0, 14, 256);
    ctx.fillRect(308, 0, 14, 256);

    const cx = 256; // Front center (u = 0.5)
    // Crisp V-neck collar trim
    ctx.fillStyle = cfg.skinHex || '#f2ceb4';
    ctx.beginPath(); ctx.moveTo(cx - 42, 0); ctx.lineTo(cx, 66); ctx.lineTo(cx + 42, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = cfg.trimHex || '#2f3640';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(cx - 44, 0); ctx.lineTo(cx, 68); ctx.lineTo(cx + 44, 0); ctx.stroke();

    // Chest pocket (left side of chest = right of image center cx + 52)
    ctx.fillStyle = cfg.pocketHex || 'rgba(0,0,0,0.14)';
    ctx.strokeStyle = 'rgba(20,25,35,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(cx + 34, 72, 54, 58, 8); ctx.fill(); ctx.stroke();
    // Colorful pens & tiny scissors tucked in pocket (inspired by Image 3!)
    ctx.fillStyle = '#46dc8e'; ctx.fillRect(cx + 44, 52, 7, 26);
    ctx.fillStyle = '#ff6b78'; ctx.fillRect(cx + 55, 55, 7, 23);
    if (cfg.scissors) {
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(cx + 70, 52, 7, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 82, 54, 7, 0, Math.PI * 2); ctx.stroke();
    }

    // Subtle embroidered chest title on opposite side (Dokter Jaga / EM)
    if (cfg.embroidery) {
      ctx.fillStyle = '#f1f5f9';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cfg.embroidery, cx - 56, 98);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '10px system-ui, sans-serif';
      ctx.fillText(cfg.subEmb || 'IGD · RSCM', cx - 56, 113);
    }

    // Two lower hip pockets
    ctx.fillStyle = cfg.pocketHex || 'rgba(0,0,0,0.12)';
    for (const dx of [-88, 34]) {
      ctx.beginPath(); ctx.roundRect(cx + dx, 174, 54, 52, 9); ctx.fill(); ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* ---------- Live Wall Monitor & RSCM Sign ---------- */
  function createWallMonitorCanvas(THREE) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 300;
    const ctx = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    const ecgBuf = new Array(110).fill(0);
    const plethBuf = new Array(110).fill(0);
    let phase = 0, acc = 0;

    function update(dt, S) {
      const hr = Math.max(40, Math.min(180, S.hr || 90));
      acc += dt;
      while (acc >= 0.03) {
        acc -= 0.03;
        phase = (phase + (hr / 60) * 0.03) % 1;
        const p = phase;
        const ecg = p < 0.08 ? 0.14 * Math.sin(p / 0.08 * Math.PI)
          : p > 0.14 && p < 0.17 ? -0.18
          : p >= 0.17 && p < 0.21 ? 1.0
          : p >= 0.21 && p < 0.24 ? -0.34
          : p > 0.38 && p < 0.54 ? 0.26 * Math.sin((p - 0.38) / 0.16 * Math.PI) : 0;
        const amp = OBSIM.dom.clamp(S.sbp / 110, 0.25, 1.05);
        const pleth = (p < 0.28 ? Math.sin(p / 0.28 * Math.PI / 2)
          : p < 0.48 ? 1 - (p - 0.28) * 2.1
          : Math.max(0, 0.58 - (p - 0.48) * 1.12)) * amp;
        ecgBuf.push(ecg); ecgBuf.shift();
        plethBuf.push(pleth); plethBuf.shift();
      }
      ctx.fillStyle = '#071422'; ctx.fillRect(0, 0, 512, 300);
      ctx.strokeStyle = 'rgba(72, 130, 185, 0.14)'; ctx.lineWidth = 1;
      for (let x = 0; x < 512; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 300); ctx.stroke(); }
      for (let y = 0; y < 300; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }

      ctx.strokeStyle = '#46dc8e'; ctx.lineWidth = 3.2; ctx.beginPath();
      for (let i = 0; i < ecgBuf.length; i++) {
        const x = 14 + (i / (ecgBuf.length - 1)) * 315, y = 78 - ecgBuf[i] * 50;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#58bef5'; ctx.lineWidth = 3; ctx.beginPath();
      for (let i = 0; i < plethBuf.length; i++) {
        const x = 14 + (i / (plethBuf.length - 1)) * 315, y = 178 - plethBuf[i] * 42;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();

      const hrCol = S.hr > 120 ? '#ff646c' : S.hr >= 100 ? '#ffbd4a' : '#46dc8e';
      const bpCol = S.sbp < 90 ? '#ff646c' : S.sbp <= 100 ? '#ffbd4a' : '#edf4fc';
      const spCol = S.spo2 < 95 ? '#ff646c' : '#58bef5';

      ctx.fillStyle = '#93acc7'; ctx.font = 'bold 16px monospace'; ctx.fillText('HR /mnt', 350, 34);
      ctx.fillStyle = hrCol; ctx.font = 'bold 54px monospace'; ctx.fillText(String(Math.round(S.hr)), 350, 88);
      ctx.fillStyle = '#93acc7'; ctx.font = 'bold 16px monospace'; ctx.fillText('SpO2 %', 350, 128);
      ctx.fillStyle = spCol; ctx.font = 'bold 48px monospace'; ctx.fillText(String(Math.round(S.spo2)), 350, 178);

      ctx.fillStyle = '#0e2236'; ctx.fillRect(10, 212, 492, 76);
      ctx.fillStyle = bpCol; ctx.font = 'bold 38px monospace'; ctx.fillText(`BP ${Math.round(S.sbp)}/${Math.round(S.dbp)}`, 22, 262);
      ctx.fillStyle = '#ffbd4a'; ctx.font = 'bold 30px monospace'; ctx.fillText(`RR ${Math.round(S.rr)}`, 340, 260);
      tex.needsUpdate = true;
    }
    return { tex, update };
  }

  function createSignTexture(THREE) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 128;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#e4edf7'; ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#1b3654'; ctx.fillRect(0, 0, 512, 16);
    ctx.fillStyle = '#c23040'; ctx.fillRect(20, 96, 472, 10);
    ctx.fillStyle = '#0f2238'; ctx.font = 'bold 32px system-ui, sans-serif'; ctx.fillText('RS CIPTO MANGUNKUSUMO', 22, 56);
    ctx.fillStyle = '#2d557d'; ctx.font = 'bold 21px monospace'; ctx.fillText('IGD · RUANG RESUSITASI OBSTETRI', 22, 85);
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* ---------- Nendoroid-Grade Standing Chibi-Anime Staff Builder (~2.3 Heads Tall!) ---------- */
  function buildStaffChibi(THREE, cfg) {
    const root = new THREE.Group();
    const skinM     = toonMat(THREE, cfg.skin || 0xf2ceb4);
    const topM      = cfg.scrubTex ? toonMat(THREE, 0xffffff, { map: cfg.scrubTex }) : toonMat(THREE, cfg.topColor);
    const sleeveM   = toonMat(THREE, cfg.topColor);
    const pantM     = toonMat(THREE, cfg.pantColor || cfg.topColor);
    const gloveM    = toonMat(THREE, cfg.gloveColor || 0x52b4eb);
    const hairM     = toonMat(THREE, cfg.hairColor || 0x2a201e);
    const shoeTopM  = toonMat(THREE, cfg.shoeColor || 0x3b4452);
    const shoeSoleM = toonMat(THREE, 0xf2f6fa);

    // 1. Plump Cute Nendoroid Chibi Legs & Crocs/Sneakers (grounded cleanly at y = 0, total leg height = 0.34m!)
    const legs = [-1, 1].map(sd => {
      const hip = new THREE.Group();
      hip.position.set(sd * 0.088, 0.35, 0);
      root.add(hip);
      addMesh(THREE, hip, new THREE.CapsuleGeometry(0.068, 0.11, 8, 14), pantM, 0, -0.09, 0);
      const kn = new THREE.Group();
      kn.position.set(0, -0.16, 0);
      hip.add(kn);
      const shin = addMesh(THREE, kn, new THREE.CapsuleGeometry(0.062, 0.09, 8, 14), pantM, 0, -0.065, 0);
      addOutline(THREE, shin, 1.05, 0x231b24);
      // Cute rounded Nendoroid sneaker / medical Croc with white midsole!
      const shoe = new THREE.Group();
      shoe.position.set(0, -0.155, 0.032);
      kn.add(shoe);
      const upper = addMesh(THREE, shoe, new THREE.SphereGeometry(0.072, 16, 12), shoeTopM, 0, 0.015, 0);
      upper.scale.set(0.98, 0.65, 1.42);
      addOutline(THREE, upper, 1.06, 0x231b24);
      addMesh(THREE, shoe, new THREE.BoxGeometry(0.122, 0.026, 0.195), shoeSoleM, 0, -0.016, 0.004);
      return { hip, kn, sd };
    });

    // 2. Cute Plump Chibi Torso (0.37m tall — gives true Nendoroid 2.3-head proportions!)
    const torso = new THREE.Group();
    torso.position.set(0, 0.35, 0);
    root.add(torso);

    const tunic = addMesh(THREE, torso, new THREE.CylinderGeometry(0.142, 0.188, 0.37, 24), topM, 0, 0.19, 0);
    tunic.rotation.y = Math.PI; // Align canvas u=0.5 directly toward +Z!
    tunic.scale.set(1.06, 1.0, 0.88);
    addOutline(THREE, tunic, 1.04, 0x231b24);
    addMesh(THREE, torso, new THREE.SphereGeometry(0.152, 18, 12), sleeveM, 0, 0.35, 0).scale.set(1.14, 0.44, 0.85);

    // Optional Lanyard & ID Badge
    if (cfg.lanyard) {
      addMesh(THREE, torso, new THREE.BoxGeometry(0.052, 0.066, 0.012), toonMat(THREE, 0xf6f9fc), 0, 0.16, 0.162, false);
      addMesh(THREE, torso, new THREE.BoxGeometry(0.052, 0.016, 0.014), toonMat(THREE, 0x38bdf8), 0, 0.185, 0.164, false);
    }

    // Tailored White Doctor Coat (Konsulen Obsgyn — inspired by Image 1 top-center!)
    if (cfg.coat) {
      const coatM = toonMat(THREE, 0xf6f9fd);
      const coatShell = addMesh(THREE, torso, new THREE.CylinderGeometry(0.160, 0.228, 0.48, 24, 1, true, -Math.PI * 0.80, Math.PI * 1.60), coatM, 0, 0.12, -0.006);
      coatShell.scale.set(1.06, 1.0, 0.90);
      addOutline(THREE, coatShell, 1.03, 0x231b24);
      for (const sd of [-1, 1]) {
        const lap = addMesh(THREE, torso, new THREE.BoxGeometry(0.064, 0.19, 0.026), coatM, sd * 0.075, 0.28, 0.132);
        lap.rotation.z = sd * 0.22;
        addMesh(THREE, torso, new THREE.BoxGeometry(0.068, 0.074, 0.018), toonMat(THREE, 0xdbe5f2), sd * 0.105, 0.06, 0.155, false);
      }
      addMesh(THREE, torso, new THREE.BoxGeometry(0.028, 0.13, 0.012), toonMat(THREE, 0x264b78), 0, 0.26, 0.138, false);
    }

    // Realistic Curved Stethoscope
    if (cfg.steth) {
      const stM = stdMat(THREE, 0x202733, 0.35, 0.35);
      const chromeM = stdMat(THREE, 0xdce8f5, 0.18, 0.85);
      const loop = addMesh(THREE, torso, new THREE.TorusGeometry(0.125, 0.016, 8, 28, Math.PI * 1.32), stM, 0, 0.365, 0.028);
      loop.rotation.set(Math.PI * 0.42, 0, Math.PI * 0.84);
      const hangCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.085, 0.33, 0.12),
        new THREE.Vector3(-0.045, 0.23, 0.155),
        new THREE.Vector3(0.048, 0.20, 0.155)
      ]);
      addMesh(THREE, torso, new THREE.TubeGeometry(hangCurve, 12, 0.012, 6, false), stM, 0, 0, 0, false);
      addMesh(THREE, torso, new THREE.CylinderGeometry(0.030, 0.030, 0.014, 16), chromeM, 0.058, 0.20, 0.158).rotation.x = Math.PI / 2;
      addMesh(THREE, torso, new THREE.CylinderGeometry(0.017, 0.017, 0.016, 12), stM, 0.058, 0.20, 0.160, false).rotation.x = Math.PI / 2;
    }

    // 3. Plump Chibi Articulated Arms & 5-Finger Gloved Hands
    const arms = [-1, 1].map(sd => {
      const sh = new THREE.Group();
      sh.position.set(sd * 0.195, 0.33, 0);
      torso.add(sh);
      const slMat = cfg.coat ? toonMat(THREE, 0xf6f9fd) : sleeveM;
      const slv = addMesh(THREE, sh, new THREE.CapsuleGeometry(0.064, 0.075, 8, 12), slMat, 0, -0.05, 0);
      addOutline(THREE, slv, 1.05, 0x231b24);
      addMesh(THREE, sh, new THREE.CapsuleGeometry(0.046, 0.095, 6, 12), cfg.coat ? slMat : skinM, 0, -0.125, 0);
      const el = new THREE.Group();
      el.position.set(0, -0.185, 0);
      sh.add(el);
      addMesh(THREE, el, new THREE.CapsuleGeometry(0.042, 0.095, 6, 12), cfg.coat ? slMat : skinM, 0, -0.055, 0);
      const hand = buildChibiHand(THREE, gloveM, sd);
      hand.position.set(0, -0.125, 0.008);
      el.add(hand);
      return { sh, el, hand, sd };
    });

    // Optional Cute Clipboard in Left Hand (Dokter Jaga / Perawat — like Image 2 & 3!)
    if (cfg.clipboard) {
      const cb = new THREE.Group();
      addMesh(THREE, cb, new THREE.BoxGeometry(0.14, 0.19, 0.014), toonMat(THREE, 0x9c6e46), 0, 0, 0, false);
      addMesh(THREE, cb, new THREE.BoxGeometry(0.115, 0.155, 0.016), toonMat(THREE, 0xf8fafc), 0, -0.008, 0.002, false);
      addMesh(THREE, cb, new THREE.BoxGeometry(0.055, 0.024, 0.022), stdMat(THREE, 0xb8c8d8, 0.3, 0.7), 0, 0.082, 0.005, false);
      cb.position.set(0.02, -0.04, 0.055);
      cb.rotation.set(-0.35, 0.25, 0.15);
      arms[0].hand.add(cb);
    }

    // 4. BIG Expressive Nendoroid Plump-Cheek Head (r = 0.278m!)
    const neck = new THREE.Group();
    neck.position.set(0, 0.37, 0);
    torso.add(neck);
    addMesh(THREE, neck, new THREE.CylinderGeometry(0.056, 0.068, 0.065, 12), skinM, 0, 0.025, 0);

    const head = new THREE.Group();
    head.position.set(0, 0.285, 0);
    neck.add(head);

    const face = createAnimeFace(THREE, {
      skin: cfg.skinHex || '#f2ceb4',
      eyeColor: cfg.eyeColor || '#452618',
      eyeMid: cfg.eyeMid || '#824b2e',
      eyeGlow: cfg.eyeGlow || '#d4955e',
      mask: cfg.mask,
      maskColor: cfg.maskColor,
      stubble: cfg.stubble,
      thickBrow: cfg.thickBrow,
      browColor: cfg.browColor,
      maleStyle: cfg.maleStyle,
      initMood: cfg.initMood || 'focused'
    });
    const headGeo = createNendoroidHeadGeo(THREE, 0.278);
    const headMesh = addMesh(THREE, head, headGeo, toonMat(THREE, 0xffffff, { map: face.tex }));
    headMesh.rotation.y = Math.PI; // LatheGeometry u=0.5 aligns cleanly to +Z!
    headMesh.scale.set(1.04, 1.0, 0.96);
    addOutline(THREE, headMesh, 1.035, 0x231b24);

    // Cute Nendoroid Ears with warm inner-ear tint (unless covered by hijab)
    if (!cfg.hijab) {
      for (const sd of [-1, 1]) {
        const ear = addMesh(THREE, head, new THREE.SphereGeometry(0.054, 14, 12), skinM, sd * 0.282, -0.032, -0.01);
        ear.scale.set(0.55, 1.02, 0.78);
        addOutline(THREE, ear, 1.06, 0x231b24);
      }
    }

    // Crisp 3D Curved Pleated Surgical Mask (sits cleanly outside plump cheeks, never clips!)
    if (cfg.mask) {
      const mCol = cfg.maskColor ? new THREE.Color(cfg.maskColor) : new THREE.Color(0xe6fafb);
      const maskM = toonMat(THREE, mCol, { side: THREE.DoubleSide });
      const pleatM = toonMat(THREE, mCol.clone().multiplyScalar(0.84));
      const mGrp = new THREE.Group();
      mGrp.position.set(0, -0.092, 0.008);
      head.add(mGrp);
      // Curved 3D shield hugging nose-bridge to chin
      const shield = addMesh(THREE, mGrp, new THREE.CylinderGeometry(0.288, 0.258, 0.145, 22, 1, true, -0.62, 1.24), maskM, 0, 0, 0, false);
      shield.scale.set(1.04, 1, 0.99);
      addOutline(THREE, shield, 1.018, 0x3b6e75);
      // 3 crisp horizontal surgical pleats
      for (const py of [-0.036, 0, 0.036]) {
        addMesh(THREE, mGrp, new THREE.CylinderGeometry(0.292, 0.292, 0.009, 18, 1, true, -0.54, 1.08), pleatM, 0, py, 0, false);
      }
    }

    // 5. High-Detail Headgear & Sculpted Tapered Anime Hair
    if (cfg.hijab) {
      const hijM = toonMat(THREE, cfg.hijabColor || 0x2ea89f);
      const hijD = toonMat(THREE, 0x217f78);
      // Smooth plump-cheek hijab hood positioned cleanly behind forehead so brows & anime eyes shine!
      const wrap = addMesh(THREE, head, new THREE.SphereGeometry(0.306, 28, 22), hijM, 0, 0.025, -0.056);
      wrap.scale.set(1.05, 1.04, 1.00);
      addOutline(THREE, wrap, 1.032, 0x16383b);
      const trim = addMesh(THREE, head, new THREE.TorusGeometry(0.258, 0.030, 10, 28), hijD, 0, 0.015, 0.042);
      trim.rotation.x = -0.18;
      // Soft draped hijab folds over neck & chest
      addMesh(THREE, head, new THREE.TorusGeometry(0.215, 0.052, 10, 24), hijM, 0, -0.20, 0.012).rotation.x = Math.PI * 0.45;
      const shawl = addMesh(THREE, head, new THREE.CylinderGeometry(0.21, 0.29, 0.21, 22), hijM, 0, -0.295, 0.012);
      shawl.scale.set(1.02, 1.0, 0.92);
      addOutline(THREE, shawl, 1.032, 0x16383b);
    } else if (cfg.scrubCap) {
      // Dokter Jaga: Custom Patterned "EMERGENCY" Scrub Cap tilted neatly ABOVE his thick arched eyebrows!
      const capTex = createEmergencyCapTex(THREE);
      const capMat = toonMat(THREE, 0xffffff, { map: capTex });
      const capGrp = new THREE.Group();
      capGrp.position.set(0, 0.058, -0.012);
      capGrp.rotation.x = -0.16; // Tilt cap gently back off eyebrows so full brows + glasses + eyes shine!
      head.add(capGrp);
      const cap = addMesh(THREE, capGrp, new THREE.SphereGeometry(0.295, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.46), capMat, 0, 0, 0);
      cap.rotation.y = -Math.PI / 2; // Align "EMERGENCY" text (u=0.5) dead-center forward!
      cap.scale.set(1.04, 0.98, 1.00);
      addOutline(THREE, cap, 1.030, 0x181e28);
      // Dark sideburn & back hair peeking neatly under cap
      const backH = addMesh(THREE, head, new THREE.SphereGeometry(0.282, 22, 16), hairM, 0, -0.02, -0.062);
      backH.scale.set(1.01, 0.90, 0.92);
      for (const sd of [-1, 1]) {
        const sb = addMesh(THREE, head, createHairLockGeo(THREE, 0.14, 0.032, sd * 0.02), hairM, sd * 0.258, 0.08, 0.062);
        addOutline(THREE, sb, 1.045, 0x18151a);
      }
      addMesh(THREE, head, new THREE.SphereGeometry(0.042, 10, 8), toonMat(THREE, 0x2b323e), 0, 0.02, -0.305);
    } else {
      // Sculpted Multi-Strand Anime Hair (Perawat with side bun like Image 3, or Konsulen with anime spikes like Image 1!)
      const backHair = addMesh(THREE, head, new THREE.SphereGeometry(0.296, 28, 20), hairM, 0, 0.035, -0.052);
      backHair.scale.set(1.05, 1.02, 0.98);
      addOutline(THREE, backHair, 1.032, 0x1d161b);

      // Sweeping curved tapered anime front bangs parted cleanly above the eyes!
      const bangSpecs = [[-0.155, 0.20], [-0.085, 0.165], [0.01, 0.15], [0.095, 0.165], [0.158, 0.20]];
      bangSpecs.forEach(([bx, len]) => {
        const lock = addMesh(THREE, head, createHairLockGeo(THREE, len, 0.045, bx * 0.28), hairM, bx, 0.245, 0.175 - Math.abs(bx) * 0.45);
        lock.rotation.x = -0.24;
        addOutline(THREE, lock, 1.042, 0x1d161b);
      });

      // Side hair framing the plump cheeks
      for (const sd of [-1, 1]) {
        const sl = addMesh(THREE, head, createHairLockGeo(THREE, 0.25, 0.050, sd * 0.05), hairM, sd * 0.248, 0.125, 0.032);
        addOutline(THREE, sl, 1.04, 0x1d161b);
      }

      if (cfg.sideBun) {
        const bun = addMesh(THREE, head, new THREE.SphereGeometry(0.118, 18, 14), hairM, -0.24, -0.06, -0.21);
        addOutline(THREE, bun, 1.04, 0x1d161b);
        addMesh(THREE, head, new THREE.TorusGeometry(0.082, 0.016, 8, 16), toonMat(THREE, 0x58bef5), -0.19, -0.06, -0.17).rotation.y = 0.7;
      }
      if (cfg.spikyTop) {
        for (const [sx, sy, rot] of [[-0.10, 0.28, 0.4], [0.02, 0.30, -0.15], [0.12, 0.27, -0.45]]) {
          const tuft = addMesh(THREE, head, createHairLockGeo(THREE, 0.16, 0.042, rot * 0.1), hairM, sx, sy, 0.04);
          tuft.rotation.set(0.5, 0, Math.PI + rot);
        }
      }
    }

    // 6. Signature Sleek Rounded-Rectangle Glasses with Ear-Stems (matching Image 2 dr. Alrein!)
    if (cfg.glasses) {
      const frM = stdMat(THREE, 0x1c2028, 0.22, 0.55);
      const lensM = new THREE.MeshStandardMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.16, roughness: 0.06 });
      const gGrp = new THREE.Group();
      gGrp.position.set(0, 0.014, 0.276);
      head.add(gGrp);

      // Build crisp rounded-rectangular frame via Shape + hole!
      const makeRectRim = (w, h, r, t) => {
        const rr = (s, hw, hh, rad) => {
          s.moveTo(-hw + rad, -hh);
          s.lineTo(hw - rad, -hh); s.quadraticCurveTo(hw, -hh, hw, -hh + rad);
          s.lineTo(hw, hh - rad);  s.quadraticCurveTo(hw, hh, hw - rad, hh);
          s.lineTo(-hw + rad, hh); s.quadraticCurveTo(-hw, hh, -hw, hh - rad);
          s.lineTo(-hw, -hh + rad);s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
        };
        const outer = new THREE.Shape(); rr(outer, w, h, r);
        const hole = new THREE.Path();   rr(hole, w - t, h - t, Math.max(0.004, r - t * 0.7));
        outer.holes.push(hole);
        return new THREE.ExtrudeGeometry(outer, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 });
      };
      const rimGeo = makeRectRim(0.082, 0.062, 0.022, 0.013);
      for (const sd of [-1, 1]) {
        const rx = sd * 0.094;
        addMesh(THREE, gGrp, rimGeo, frM, rx, 0, -0.007, false);
        addMesh(THREE, gGrp, new THREE.PlaneGeometry(0.132, 0.094), lensM, rx, 0, 0.001, false);
        // Temple arm extending cleanly back to ear!
        addMesh(THREE, gGrp, new THREE.BoxGeometry(0.011, 0.012, 0.26), frM, sd * 0.174, 0.018, -0.132, false);
      }
      addMesh(THREE, gGrp, new THREE.BoxGeometry(0.042, 0.014, 0.014), frM, 0, 0.016, 0, false);
    }

    // 3D Bivalve Speculum for Lithotomy mode
    const specTool = new THREE.Group();
    specTool.visible = false;
    const specChrome = stdMat(THREE, 0xd8e6f4, 0.16, 0.88);
    addMesh(THREE, specTool, new THREE.BoxGeometry(0.042, 0.014, 0.16), specChrome, 0, 0.028, -0.07, false).rotation.x = 0.15;
    addMesh(THREE, specTool, new THREE.BoxGeometry(0.042, 0.014, 0.16), specChrome, 0, -0.022, -0.07, false).rotation.x = -0.12;
    addMesh(THREE, specTool, new THREE.BoxGeometry(0.022, 0.11, 0.018), specChrome, 0, -0.07, 0.01, false);
    arms[1].hand.add(specTool);
    specTool.position.set(0, -0.05, 0.05);

    return { root, torso, neck, head, arms, legs, face, specTool };
  }

  /* ---------- Nendoroid-Grade Chibi-Anime Obstetric Patient ---------- */
  function buildPatientChibi(THREE) {
    const P = new THREE.Group();
    const skinMat  = toonMat(THREE, 0xf3cfb4);
    const gownMat  = toonMat(THREE, 0x90ccf2);
    const gownTrim = toonMat(THREE, 0x5ea6d8);
    const hairMat  = toonMat(THREE, 0x593626);
    const hairHi   = toonMat(THREE, 0x8a583e);
    const sockMat  = toonMat(THREE, 0xf2f7fc);

    const torso = new THREE.Group();
    torso.position.set(-0.22, 0.16, 0);
    P.add(torso);

    const chest = addMesh(THREE, torso, new THREE.CapsuleGeometry(0.165, 0.34, 10, 18), gownMat, -0.14, 0.03, 0);
    chest.rotation.z = Math.PI / 2;
    chest.scale.set(0.86, 1, 1.24);
    addOutline(THREE, chest, 1.032, 0x231b24);
    const fundusDome = addMesh(THREE, torso, new THREE.SphereGeometry(0.175, 24, 18), gownMat, 0.12, 0.062, 0);
    fundusDome.scale.set(1.12, 0.62, 1.02);
    const collar = addMesh(THREE, torso, new THREE.TorusGeometry(0.126, 0.016, 8, 24), gownTrim, -0.35, 0.06, 0);
    collar.rotation.y = Math.PI / 2;

    const neck = new THREE.Group();
    neck.position.set(-0.37, 0.07, 0);
    torso.add(neck);
    addMesh(THREE, neck, new THREE.CylinderGeometry(0.056, 0.064, 0.09, 14), skinMat, -0.035, 0.01, 0).rotation.z = Math.PI / 2;

    const headPivot = new THREE.Group();
    headPivot.position.set(-0.25, 0.16, 0);
    headPivot.rotation.set(-0.56, Math.PI * 0.42, 0, 'YXZ');
    neck.add(headPivot);

    const face = createAnimeFace(THREE, {
      skin: '#f3cfb4',
      eyeColor: '#5c311f',
      eyeMid: '#9a5a38',
      eyeGlow: '#e5a76e',
      browColor: '#3f2318',
      initMood: 'anxious'
    });
    const headGeo = createNendoroidHeadGeo(THREE, 0.272);
    const headMesh = addMesh(THREE, headPivot, headGeo, toonMat(THREE, 0xffffff, { map: face.tex }));
    headMesh.rotation.y = Math.PI;
    headMesh.scale.set(1.04, 1.0, 0.96);
    addOutline(THREE, headMesh, 1.035, 0x231b24);

    for (const sd of [-1, 1]) {
      const ear = addMesh(THREE, headPivot, new THREE.SphereGeometry(0.050, 12, 10), skinMat, sd * 0.274, -0.03, -0.01);
      ear.scale.set(0.55, 1.0, 0.78);
      addOutline(THREE, ear, 1.06, 0x231b24);
    }

    // Lush Multi-Strand Chestnut Anime Bob Hair resting neatly on the pillow (NO floating halo!)
    const hairBack = addMesh(THREE, headPivot, new THREE.SphereGeometry(0.292, 28, 20), hairMat, 0, 0.025, -0.058);
    hairBack.scale.set(1.07, 1.04, 0.96);
    addOutline(THREE, hairBack, 1.032, 0x221512);
    // Soft flowing hair resting behind neck on the pillow
    const hairSpread = addMesh(THREE, headPivot, new THREE.SphereGeometry(0.26, 20, 14), hairMat, 0, -0.12, -0.15);
    hairSpread.scale.set(1.22, 0.85, 0.45);
    addOutline(THREE, hairSpread, 1.035, 0x221512);

    // 5 Sculpted Tapered Sweeping Front Bangs parted cleanly above her worried eyebrows
    for (const [bx, len] of [[-0.16, 0.21], [-0.085, 0.165], [0.015, 0.145], [0.095, 0.165], [0.16, 0.21]]) {
      const bang = addMesh(THREE, headPivot, createHairLockGeo(THREE, len, 0.045, bx * 0.26), hairMat, bx, 0.238, 0.175 - Math.abs(bx) * 0.45);
      bang.rotation.x = -0.22;
      addOutline(THREE, bang, 1.042, 0x221512);
    }
    // Sweeping cheek-framing side locks
    for (const sd of [-1, 1]) {
      const lock = addMesh(THREE, headPivot, createHairLockGeo(THREE, 0.32, 0.058, sd * 0.06), hairMat, sd * 0.252, 0.115, 0.005);
      addOutline(THREE, lock, 1.04, 0x221512);
    }

    // 3D Sweat drops
    const sweatGrp = new THREE.Group();
    const swM = stdMat(THREE, 0xa8ecff, 0.15, 0.1, { transparent: true, opacity: 0.85 });
    const swDrops = [
      addMesh(THREE, sweatGrp, new THREE.SphereGeometry(0.020, 10, 8), swM, 0.16, 0.14, 0.23, false),
      addMesh(THREE, sweatGrp, new THREE.SphereGeometry(0.016, 10, 8), swM, -0.17, 0.10, 0.23, false)
    ];
    headPivot.add(sweatGrp);

    // 3D NRM Oxygen Mask + Reservoir Bag
    const o2MaskGrp = new THREE.Group();
    o2MaskGrp.visible = false;
    const maskCone = addMesh(THREE, o2MaskGrp, new THREE.ConeGeometry(0.082, 0.095, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x9cf0ee, transparent: true, opacity: 0.52, roughness: 0.15, side: THREE.DoubleSide }),
      0, -0.075, 0.275, false);
    maskCone.rotation.x = Math.PI / 2;
    addMesh(THREE, o2MaskGrp, new THREE.TorusGeometry(0.268, 0.009, 6, 28), toonMat(THREE, 0x38b89a), 0, -0.06, 0.01, false).rotation.x = Math.PI / 2;
    const o2Bag = addMesh(THREE, o2MaskGrp, new THREE.SphereGeometry(0.070, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xc2f6f4, transparent: true, opacity: 0.42, roughness: 0.2 }),
      0, -0.195, 0.315, false);
    o2Bag.scale.set(0.85, 1.35, 0.55);
    headPivot.add(o2MaskGrp);

    // Patient Arms + Cute Chibi Hands
    const arms = [1, -1].map(sd => {
      const sh = new THREE.Group();
      sh.position.set(-0.26, 0.04, sd * 0.23);
      torso.add(sh);
      addMesh(THREE, sh, new THREE.CapsuleGeometry(0.062, 0.08, 6, 12), gownMat, 0.04, 0, 0).rotation.z = Math.PI / 2;
      addMesh(THREE, sh, new THREE.CapsuleGeometry(0.044, 0.21, 6, 12), skinMat, 0.14, 0, 0).rotation.z = Math.PI / 2;
      const el = new THREE.Group();
      el.position.set(0.25, 0, 0);
      sh.add(el);
      addMesh(THREE, el, new THREE.CapsuleGeometry(0.038, 0.19, 6, 12), skinMat, 0.10, 0, 0).rotation.z = Math.PI / 2;
      const hand = buildChibiHand(THREE, skinMat, sd);
      hand.rotation.z = Math.PI / 2;
      hand.position.set(0.20, 0, 0);
      el.add(hand);
      const ivHub = addMesh(THREE, el, new THREE.BoxGeometry(0.045, 0.016, 0.028), toonMat(THREE, 0x58bef5), 0.13, 0.04, 0, false);
      ivHub.visible = false;
      return { sh, el, ivHub, sd };
    });

    // Articulated Patient Legs (With Lithotomy Hip Flexion + Abduction!)
    const legs = [1, -1].map(sd => {
      const hip = new THREE.Group();
      hip.position.set(0.18, 0.13, sd * 0.13);
      P.add(hip);
      addMesh(THREE, hip, new THREE.CapsuleGeometry(0.076, 0.34, 8, 14), gownMat, 0.19, 0, 0).rotation.z = Math.PI / 2;
      const kn = new THREE.Group();
      kn.position.set(0.38, 0, 0);
      hip.add(kn);
      addMesh(THREE, kn, new THREE.CapsuleGeometry(0.054, 0.34, 8, 14), skinMat, 0.19, 0, 0).rotation.z = Math.PI / 2;
      const ft = addMesh(THREE, kn, new THREE.CapsuleGeometry(0.046, 0.13, 6, 10), sockMat, 0.40, 0.03, 0);
      ft.rotation.z = 0.2;

      const nasgM = toonMat(THREE, 0x2677b8);
      const nasgThigh = addMesh(THREE, hip, new THREE.CylinderGeometry(0.090, 0.086, 0.32, 14), nasgM, 0.20, 0, 0);
      nasgThigh.rotation.z = Math.PI / 2; nasgThigh.visible = false;
      const nasgCalf = addMesh(THREE, kn, new THREE.CylinderGeometry(0.070, 0.062, 0.30, 14), nasgM, 0.19, 0, 0);
      nasgCalf.rotation.z = Math.PI / 2; nasgCalf.visible = false;
      return { hip, kn, nasgThigh, nasgCalf, sd };
    });

    const nasgPelvis = addMesh(THREE, torso, new THREE.CylinderGeometry(0.198, 0.202, 0.26, 18), toonMat(THREE, 0x1d649e), 0.24, 0.03, 0);
    nasgPelvis.rotation.z = Math.PI / 2; nasgPelvis.scale.set(0.9, 1, 1.24); nasgPelvis.visible = false;

    const blanket = addMesh(THREE, P, new THREE.BoxGeometry(0.76, 0.16, 0.66), toonMat(THREE, 0xcce2f7), 0.56, 0.14, 0);
    blanket.scale.set(1, 0.85, 1);

    const lithoDrape = new THREE.Group();
    lithoDrape.visible = false;
    const drpM = toonMat(THREE, 0x217a7a, { side: THREE.DoubleSide });
    addMesh(THREE, lithoDrape, new THREE.BoxGeometry(0.46, 0.08, 0.58), drpM, 0.18, 0.27, 0);
    for (const sd of [-1, 1]) {
      const legCover = addMesh(THREE, lithoDrape, new THREE.CylinderGeometry(0.11, 0.14, 0.44, 14), drpM, 0.46, 0.38, sd * 0.34);
      legCover.rotation.set(sd * 0.28, 0, -0.65);
    }
    P.add(lithoDrape);

    const warmerBlanket = addMesh(THREE, P, new THREE.BoxGeometry(1.12, 0.20, 0.72), toonMat(THREE, 0xe8a838), 0.36, 0.17, 0);
    warmerBlanket.visible = false;

    return {
      P, torso, fundusDome, neck, headPivot, face, skinMat,
      sweatGrp, swDrops, o2MaskGrp, o2Bag, arms, legs,
      nasgPelvis, blanket, lithoDrape, warmerBlanket
    };
  }

  /* ---------- Build Complete 3D Suite ---------- */
  function buildScene(THREE, canvas) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e1d30);
    scene.fog = new THREE.Fog(0x0e1d30, 8.2, 16.5);

    camera = new THREE.PerspectiveCamera(35, 16 / 10, 0.1, 30);

    // Bright, crisp anime figurine studio lighting (warm key + cool rim + soft ambient)
    scene.add(new THREE.HemisphereLight(0xf0f6ff, 0x354e6e, 1.22));
    const key = new THREE.DirectionalLight(0xfff9f0, 1.28);
    key.position.set(2.4, 4.8, 3.6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 0.5, far: 12 });
    key.shadow.bias = -0.0005;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x7cc4ff, 0.62);
    rim.position.set(-3.0, 2.8, -2.0);
    scene.add(rim);

    const spot = new THREE.PointLight(0xf2faff, 0.85, 6.8);
    spot.position.set(0, 2.5, 0.3);
    scene.add(spot);

    const examSpot = new THREE.PointLight(0xfff5d6, 0, 3.8);
    examSpot.position.set(1.15, 1.55, 0.25);
    scene.add(examSpot);

    /* 1. RSCM IGD Resuscitation Room */
    const floorCv = document.createElement('canvas');
    floorCv.width = 256; floorCv.height = 256;
    const fctx = floorCv.getContext('2d');
    fctx.fillStyle = '#1d3147'; fctx.fillRect(0, 0, 256, 256);
    fctx.strokeStyle = '#294462'; fctx.lineWidth = 3;
    fctx.strokeRect(2, 2, 124, 124); fctx.strokeRect(130, 2, 124, 124);
    fctx.strokeRect(2, 130, 124, 124); fctx.strokeRect(130, 130, 124, 124);
    const floorTex = new THREE.CanvasTexture(floorCv);
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(8, 6);
    const floor = addMesh(THREE, scene, new THREE.PlaneGeometry(12, 9), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78 }), 0, 0, 0, false);
    floor.rotation.x = -Math.PI / 2;

    addMesh(THREE, scene, new THREE.BoxGeometry(12, 3.6, 0.14), toonMat(THREE, 0x203752), 0, 1.8, -2.15, false);
    addMesh(THREE, scene, new THREE.BoxGeometry(12, 1.05, 0.16), toonMat(THREE, 0x284769), 0, 0.52, -2.12, false);
    addMesh(THREE, scene, new THREE.BoxGeometry(12, 0.06, 0.18), toonMat(THREE, 0x4b749e), 0, 1.06, -2.10, false);
    addMesh(THREE, scene, new THREE.BoxGeometry(1.75, 0.44, 0.04), new THREE.MeshBasicMaterial({ map: createSignTexture(THREE) }), -1.65, 2.02, -2.05, false);

    const gasBox = new THREE.Group();
    gasBox.position.set(-0.65, 1.48, -2.04);
    scene.add(gasBox);
    addMesh(THREE, gasBox, new THREE.BoxGeometry(0.68, 0.22, 0.06), stdMat(THREE, 0x2b3e54, 0.5), 0, 0, 0, false);
    addMesh(THREE, gasBox, new THREE.BoxGeometry(0.11, 0.11, 0.07), toonMat(THREE, 0x32c873), -0.20, 0, 0.01, false);
    addMesh(THREE, gasBox, new THREE.BoxGeometry(0.11, 0.11, 0.07), toonMat(THREE, 0xf0b83a), 0, 0, 0.01, false);
    addMesh(THREE, gasBox, new THREE.BoxGeometry(0.11, 0.11, 0.07), toonMat(THREE, 0xe84d58), 0.20, 0, 0.01, false);

    const wallMon = createWallMonitorCanvas(THREE);
    const monGrp = new THREE.Group();
    monGrp.position.set(0.55, 1.88, -2.0);
    scene.add(monGrp);
    addMesh(THREE, monGrp, new THREE.BoxGeometry(1.32, 0.80, 0.09), stdMat(THREE, 0x182536, 0.4, 0.4), 0, 0, 0);
    addMesh(THREE, monGrp, new THREE.PlaneGeometry(1.20, 0.70), new THREE.MeshBasicMaterial({ map: wallMon.tex }), 0, 0, 0.048, false);

    const cart = new THREE.Group();
    cart.position.set(-2.35, 0, -1.35);
    scene.add(cart);
    addMesh(THREE, cart, new THREE.BoxGeometry(0.84, 0.92, 0.56), toonMat(THREE, 0xb02e3a), 0, 0.52, 0);
    addMesh(THREE, cart, new THREE.BoxGeometry(0.88, 0.06, 0.60), stdMat(THREE, 0xdce6f0, 0.3, 0.3), 0, 1.0, 0);
    for (const dy of [0.24, 0.44, 0.64, 0.82]) {
      addMesh(THREE, cart, new THREE.BoxGeometry(0.74, 0.13, 0.03), toonMat(THREE, 0xc93b49), 0, dy, 0.285);
      addMesh(THREE, cart, new THREE.BoxGeometry(0.24, 0.025, 0.04), stdMat(THREE, 0xdce6f0, 0.3, 0.7), 0, dy, 0.30);
    }

    addMesh(THREE, scene, new THREE.CylinderGeometry(0.03, 0.03, 0.55, 10), stdMat(THREE, 0x7e94ad, 0.3, 0.7), 0, 2.95, 0, false);
    addMesh(THREE, scene, new THREE.CylinderGeometry(0.28, 0.36, 0.12, 20), stdMat(THREE, 0x3b526b, 0.4, 0.5), 0, 2.65, 0, false);
    addMesh(THREE, scene, new THREE.CircleGeometry(0.32, 20), new THREE.MeshBasicMaterial({ color: 0xeaf8ff }), 0, 2.585, 0, false).rotation.x = Math.PI / 2;

    /* 2. Convertible Obstetric / Lithotomy Resuscitation Bed */
    const bed = new THREE.Group();
    scene.add(bed);
    const frameM = stdMat(THREE, 0x2e4359, 0.45, 0.45);
    const chromeM = stdMat(THREE, 0xc8d8e8, 0.20, 0.78);
    const mattM = toonMat(THREE, 0xebf2fa);

    addMesh(THREE, bed, new THREE.BoxGeometry(1.62, 0.10, 1.04), frameM, -0.32, 0.46, 0);
    addMesh(THREE, bed, new THREE.BoxGeometry(1.56, 0.18, 0.98), mattM, -0.30, 0.60, 0);
    const bedFoot = new THREE.Group();
    bedFoot.position.set(0.49, 0.52, 0);
    bed.add(bedFoot);
    addMesh(THREE, bedFoot, new THREE.BoxGeometry(0.64, 0.10, 1.04), frameM, 0.32, -0.06, 0);
    addMesh(THREE, bedFoot, new THREE.BoxGeometry(0.60, 0.18, 0.98), mattM, 0.30, 0.08, 0);
    addMesh(THREE, bedFoot, new THREE.BoxGeometry(0.08, 0.36, 1.06), toonMat(THREE, 0x3d5c82), 0.64, 0.14, 0);

    for (const lx of [-0.95, 0.42]) {
      for (const lz of [-0.42, 0.42]) {
        addMesh(THREE, bed, new THREE.CylinderGeometry(0.04, 0.04, 0.40, 10), chromeM, lx, 0.24, lz);
        addMesh(THREE, bed, new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12), stdMat(THREE, 0x1b2430, 0.6), lx, 0.06, lz).rotation.x = Math.PI / 2;
      }
    }
    addMesh(THREE, bed, new THREE.BoxGeometry(0.09, 0.56, 1.06), toonMat(THREE, 0x3d5c82), -1.14, 0.76, 0);
    const pillow = addMesh(THREE, bed, new THREE.BoxGeometry(0.46, 0.14, 0.64), toonMat(THREE, 0xf8fbfe), -0.78, 0.75, 0);
    pillow.rotation.z = -0.14;

    // Folded-down resuscitation bed rails for unobstructed bedside clinical access
    addMesh(THREE, bed, new THREE.CylinderGeometry(0.015, 0.015, 1.38, 10), chromeM, -0.18, 0.76, -0.52).rotation.z = Math.PI / 2;
    for (const rx of [-0.74, -0.32, 0.10, 0.40]) {
      addMesh(THREE, bed, new THREE.CylinderGeometry(0.013, 0.013, 0.20, 8), chromeM, rx, 0.66, -0.52);
    }
    addMesh(THREE, bed, new THREE.CylinderGeometry(0.015, 0.015, 1.12, 10), chromeM, -0.06, 0.58, 0.52).rotation.z = Math.PI / 2;

    const stirrups = [1, -1].map(sd => {
      const piv = new THREE.Group();
      piv.position.set(0.46, 0.54, sd * 0.54);
      bed.add(piv);
      addMesh(THREE, piv, new THREE.BoxGeometry(0.08, 0.08, 0.08), frameM, 0, 0, 0);
      addMesh(THREE, piv, new THREE.CylinderGeometry(0.016, 0.016, 0.52, 10), chromeM, 0.10, 0.25, sd * 0.04).rotation.z = -0.22;
      const cradle = addMesh(THREE, piv, new THREE.CylinderGeometry(0.085, 0.085, 0.24, 14, 1, true, 0, Math.PI), toonMat(THREE, 0x1e3550, { side: THREE.DoubleSide }), 0.18, 0.52, sd * 0.04);
      cradle.rotation.set(Math.PI / 2, 0, Math.PI / 2);
      piv.rotation.x = sd * 1.48;
      return { piv, sd };
    });

    const stool = new THREE.Group();
    stool.position.set(1.22, 0, 0.02);
    stool.visible = false;
    scene.add(stool);
    addMesh(THREE, stool, new THREE.CylinderGeometry(0.18, 0.18, 0.06, 18), toonMat(THREE, 0x26384d), 0, 0.42, 0);
    addMesh(THREE, stool, new THREE.CylinderGeometry(0.024, 0.024, 0.34, 10), chromeM, 0, 0.23, 0);
    addMesh(THREE, stool, new THREE.CylinderGeometry(0.20, 0.22, 0.04, 16), frameM, 0, 0.05, 0);

    const underpad = addMesh(THREE, bed, new THREE.BoxGeometry(0.68, 0.018, 0.78), toonMat(THREE, 0x629ed1), 0.10, 0.695, 0, false);
    addMesh(THREE, bed, new THREE.BoxGeometry(0.62, 0.021, 0.72), toonMat(THREE, 0xf2f7fc), 0.10, 0.696, 0, false);
    const sheetStain = addMesh(THREE, bed, new THREE.CircleGeometry(0.22, 20),
      new THREE.MeshBasicMaterial({ color: 0x99121e, transparent: true, opacity: 0.80 }), 0.24, 0.708, 0.05, false);
    sheetStain.rotation.x = -Math.PI / 2;

    /* 3. Nendoroid Chibi-Anime Patient */
    const patient = buildPatientChibi(THREE);
    patient.P.position.set(0.02, 0.69, 0);
    bed.add(patient.P);

    /* 4. Live 3D Bedside Interventions */
    const o2Tube = addMesh(THREE, scene, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.85, 1.48, -2.0),
      new THREE.Vector3(-0.98, 1.15, -1.2),
      new THREE.Vector3(-0.94, 0.92, -0.35),
      new THREE.Vector3(-0.76, 0.96, 0.08)
    ]), 22, 0.011, 8, false), toonMat(THREE, 0x35cf7c), 0, 0, 0, false);
    o2Tube.visible = false;

    const ivPole = new THREE.Group();
    ivPole.position.set(-1.32, 0, -0.78);
    scene.add(ivPole);
    addMesh(THREE, ivPole, new THREE.CylinderGeometry(0.022, 0.026, 1.92, 12), chromeM, 0, 0.96, 0);
    addMesh(THREE, ivPole, new THREE.CylinderGeometry(0.24, 0.28, 0.05, 16), frameM, 0, 0.025, 0);
    addMesh(THREE, ivPole, new THREE.BoxGeometry(0.56, 0.026, 0.026), chromeM, 0, 1.90, 0);

    const makeIvBag = (col, xOff) => {
      const grp = new THREE.Group();
      grp.position.set(xOff, 1.66, 0);
      addMesh(THREE, grp, new THREE.BoxGeometry(0.13, 0.21, 0.055),
        new THREE.MeshStandardMaterial({ color: col, transparent: true, opacity: 0.86, roughness: 0.22 }), 0, 0, 0);
      addMesh(THREE, grp, new THREE.BoxGeometry(0.09, 0.07, 0.06), new THREE.MeshBasicMaterial({ color: 0xf4f8fc }), 0, 0.02, 0.002, false);
      addMesh(THREE, grp, new THREE.CylinderGeometry(0.018, 0.018, 0.08, 10),
        new THREE.MeshStandardMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.45 }), 0, -0.15, 0, false);
      const drop = addMesh(THREE, grp, new THREE.SphereGeometry(0.011, 8, 8), new THREE.MeshBasicMaterial({ color: col }), 0, -0.14, 0, false);
      ivPole.add(grp); grp.visible = false;
      return { grp, drop };
    };
    const bagCryst = makeIvBag(0x6ec9ff, -0.20);
    const bagPrc   = makeIvBag(0xc91e2e,  0.00);
    const bagFfp   = makeIvBag(0xf2be42,  0.20);

    const ivTube1 = addMesh(THREE, scene, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.42, 1.50, -0.78), new THREE.Vector3(-1.05, 1.08, -0.48), new THREE.Vector3(-0.32, 0.88, -0.30)
    ]), 18, 0.008, 6, false), toonMat(THREE, 0x82d0ff), 0, 0, 0, false);
    const ivTube2 = addMesh(THREE, scene, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.22, 1.50, -0.78), new THREE.Vector3(-0.82, 1.12, 0.24), new THREE.Vector3(-0.22, 0.88, 0.34)
    ]), 18, 0.008, 6, false), toonMat(THREE, 0xff8c94), 0, 0, 0, false);
    ivTube1.visible = false; ivTube2.visible = false;

    const foleyGrp = new THREE.Group(); foleyGrp.visible = false; scene.add(foleyGrp);
    addMesh(THREE, foleyGrp, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.22, 0.72, 0.14), new THREE.Vector3(0.24, 0.70, 0.48), new THREE.Vector3(0.26, 0.56, 0.56)
    ]), 14, 0.008, 6, false), toonMat(THREE, 0xf2d463), 0, 0, 0, false);
    addMesh(THREE, foleyGrp, new THREE.BoxGeometry(0.18, 0.24, 0.045),
      new THREE.MeshStandardMaterial({ color: 0xe0f0fa, transparent: true, opacity: 0.38, roughness: 0.15 }), 0.26, 0.42, 0.56);
    const urineFill = addMesh(THREE, foleyGrp, new THREE.BoxGeometry(0.155, 0.14, 0.036), toonMat(THREE, 0xecc134), 0.26, 0.37, 0.56, false);

    const drapeGrp = new THREE.Group();
    drapeGrp.position.set(0.68, 0.44, 0.54);
    scene.add(drapeGrp);
    addMesh(THREE, drapeGrp, new THREE.CylinderGeometry(0.14, 0.085, 0.34, 18, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xc2e2f8, transparent: true, opacity: 0.36, roughness: 0.12, side: THREE.DoubleSide }), 0, 0, 0, false);
    addMesh(THREE, drapeGrp, new THREE.TorusGeometry(0.105, 0.004, 6, 22), new THREE.MeshBasicMaterial({ color: 0xffbd4a }), 0, -0.06, 0, false).rotation.x = Math.PI / 2;
    addMesh(THREE, drapeGrp, new THREE.TorusGeometry(0.118, 0.005, 6, 22), new THREE.MeshBasicMaterial({ color: 0xff646c }), 0, 0.01, 0, false).rotation.x = Math.PI / 2;
    const drapeBlood = addMesh(THREE, drapeGrp, new THREE.CylinderGeometry(0.115, 0.08, 0.28, 16),
      new THREE.MeshStandardMaterial({ color: 0xa8121f, roughness: 0.22, metalness: 0.1 }), 0, -0.08, 0, false);
    const bloodDrop = addMesh(THREE, drapeGrp, new THREE.SphereGeometry(0.015, 8, 8), new THREE.MeshBasicMaterial({ color: 0xd91c2a }), 0, 0.16, 0, false);

    const massageRings = new THREE.Group();
    massageRings.position.set(-0.08, 0.96, 0.02); massageRings.visible = false; scene.add(massageRings);
    const mRing1 = addMesh(THREE, massageRings, new THREE.TorusGeometry(0.14, 0.012, 8, 28), new THREE.MeshBasicMaterial({ color: 0x46dc8e, transparent: true, opacity: 0.85 }), 0, 0, 0, false);
    mRing1.rotation.x = Math.PI / 2;
    const mRing2 = addMesh(THREE, massageRings, new THREE.TorusGeometry(0.22, 0.009, 8, 28), new THREE.MeshBasicMaterial({ color: 0x46dc8e, transparent: true, opacity: 0.55 }), 0, 0.01, 0, false);
    mRing2.rotation.x = Math.PI / 2;

    const aortaRing = addMesh(THREE, scene, new THREE.TorusGeometry(0.13, 0.015, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xff5a64, transparent: true, opacity: 0.9 }), -0.18, 0.96, 0.02, false);
    aortaRing.rotation.x = Math.PI / 2; aortaRing.visible = false;

    const warmSparks = new THREE.Group(); warmSparks.visible = false; scene.add(warmSparks);
    const sparkMeshes = [];
    for (let i = 0; i < 6; i++) {
      sparkMeshes.push(addMesh(THREE, warmSparks, new THREE.OctahedronGeometry(0.022, 0), new THREE.MeshBasicMaterial({ color: 0xffe07a }), -0.2 + i * 0.22, 1.05, (i % 2 ? 0.18 : -0.18), false));
    }

    const ubtGrp = new THREE.Group(); ubtGrp.visible = false; scene.add(ubtGrp);
    addMesh(THREE, ubtGrp, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.45, 0.72, 0.02), new THREE.Vector3(0.85, 0.70, 0.25), new THREE.Vector3(1.12, 0.65, 0.36)
    ]), 14, 0.009, 6, false), toonMat(THREE, 0x46dc8e), 0, 0, 0, false);
    addMesh(THREE, ubtGrp, new THREE.SphereGeometry(0.055, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0x6ef0b4, transparent: true, opacity: 0.75, roughness: 0.2 }), 1.12, 0.56, 0.36, false);

    /* 5. 4 Nendoroid-Grade Chibi-Anime Medical Team Members (Neutral Original Cast — Surrounding the Bed & Facing the Patient!) */
    const doc = buildStaffChibi(THREE, {
      topColor: 0x3b495e, pantColor: 0x2f3b4d, shoeColor: 0x2c3440,
      scrubTex: createScrubTex(THREE, { baseHex: '#3b495e', trimHex: '#253040', skinHex: '#f2ceb4' }),
      skin: 0xf2ceb4, skinHex: '#f2ceb4', hairColor: 0x262022,
      spikyTop: true, maleStyle: true, lanyard: true, steth: true, clipboard: true,
      initMood: 'focused'
    });
    // Front-left bedside, facing directly inward toward the patient!
    doc.root.position.set(-1.08, 0, 0.72);
    doc.root.rotation.y = 2.18;
    scene.add(doc.root);

    const midwife = buildStaffChibi(THREE, {
      topColor: 0x2ca69c, pantColor: 0x228981, shoeColor: 0xf2f6fa,
      scrubTex: createScrubTex(THREE, { baseHex: '#2ca69c', trimHex: '#1b736c', skinHex: '#2ca69c' }),
      hijab: true, hijabColor: 0x38bfb4, mask: true, maskColor: 0xe6fcfb, lanyard: true,
      skin: 0xf4d3ba, skinHex: '#f4d3ba', initMood: 'focused'
    });
    // Front-right bedside, facing directly inward toward the patient!
    midwife.root.position.set(1.02, 0, 0.72);
    midwife.root.rotation.y = -2.23;
    scene.add(midwife.root);

    const nurse = buildStaffChibi(THREE, {
      topColor: 0x2c4b7c, pantColor: 0x223a63, shoeColor: 0xf2f6fa,
      scrubTex: createScrubTex(THREE, { baseHex: '#2c4b7c', trimHex: '#1b3154', skinHex: '#f3d1b7', scissors: true }),
      hairColor: 0x523426, sideBun: true, mask: true, maskColor: 0xe6f5ff,
      skin: 0xf3d1b7, skinHex: '#f3d1b7', initMood: 'focused'
    });
    // Far-side behind bed, facing directly inward toward the patient!
    nurse.root.position.set(-0.46, 0, -0.90);
    nurse.root.rotation.y = 0.33;
    scene.add(nurse.root);

    const obgyn = buildStaffChibi(THREE, {
      topColor: 0x2a4060, pantColor: 0x253244, shoeColor: 0x262d38, coat: true,
      hairColor: 0x7a8696, browColor: 0x4b5563, spikyTop: true, maleStyle: true,
      glasses: true, steth: true, gloveColor: 0xefc9ad,
      skin: 0xefc9ad, skinHex: '#efc9ad', initMood: 'calm'
    });
    // Walks in to right/foot-right side of the bed, facing directly inward toward the patient!
    obgyn.root.position.set(3.2, 0, -0.28);
    obgyn.root.rotation.y = -1.38;
    obgyn.root.visible = false;
    scene.add(obgyn.root);

    return {
      wallMon, examSpot, bedFoot, stirrups, stool, underpad,
      patient, sheetStain,
      o2Tube, bagCryst, bagPrc, bagFfp, ivTube1, ivTube2,
      foleyGrp, urineFill, drapeGrp, drapeBlood, bloodDrop,
      massageRings, mRing1, mRing2, aortaRing, warmSparks, sparkMeshes, ubtGrp,
      doc, midwife, nurse, obgyn
    };
  }

  function getPatientVisualState(S) {
    const si = OBSIM.api.shockIndex();
    const ctrl = OBSIM.api.controlled();
    const avpu = OBSIM.api.avpuNow ? OBSIM.api.avpuNow() : (S.sbp < 75 ? 'P' : S.sbp < 88 ? 'V' : 'A');
    if (S.sbp < 80 || si >= 1.45 || avpu !== 'A') {
      return { key: 'critical', cls: 'st-crit', label: 'Kritis · Syok Berat / Penurunan Kesadaran', desc: 'Tampak pucat berat, somnolen, perfusi sangat buruk — resusitasi agresif!' };
    }
    if (S.sbp < 95 || si >= 1.15 || S.loss >= 950) {
      return { key: 'shock', cls: 'st-shock', label: 'Syok Hipovolemik / Hipoperfusi', desc: 'Pucat, berkeringat dingin, napas cepat — butuh kontrol sumber & produk darah' };
    }
    if (!ctrl && (S.rate > 12 || S.hr >= 100)) {
      return { key: 'distress', cls: 'st-warn', label: 'PPH Aktif · Gelisah & Nyeri', desc: 'Tampak gelisah, berkeringat, takikardia, darah terus bertambah' };
    }
    return { key: 'stable', cls: 'st-ok', label: 'Stabil / Terkendali', desc: 'Sadar tenang, warna kulit membaik, perdarahan minimal' };
  }

  function renderFrame(ts) {
    if (!renderer || !scene || !camera || !refs) return;
    const S = OBSIM.S;
    if (!S || S.view !== 'bay') { rafId = null; return; }

    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    clockT += dt;

    const THREE = global.THREE;
    const vst = getPatientVisualState(S);
    const si = OBSIM.api.shockIndex();
    const ctrl = OBSIM.api.controlled();
    const ease = 1 - Math.exp(-dt * 6.5);

    for (const k of ['theta', 'phi', 'radius', 'tx', 'ty', 'tz']) {
      camState.cur[k] += (camState.goal[k] - camState.cur[k]) * ease;
    }
    const { theta, phi, radius, tx, ty, tz } = camState.cur;
    camera.position.set(
      tx + radius * Math.sin(phi) * Math.sin(theta),
      ty + radius * Math.cos(phi),
      tz + radius * Math.sin(phi) * Math.cos(theta)
    );
    camera.lookAt(tx, ty, tz);

    refs.wallMon.update(dt, S);

    const inLitho = camState.forceLitho || camState.preset === 'litho';
    const inKbi   = camState.forceKbi   || camState.preset === 'kbi' || !!S.kbiOn;
    const wantLitho = (inLitho || inKbi) ? 1 : 0;
    lithoBlend += (wantLitho - lithoBlend) * ease;

    refs.bedFoot.rotation.z = -lithoBlend * 1.42;
    refs.bedFoot.position.y = 0.52 - lithoBlend * 0.14;
    refs.stirrups.forEach(st => { st.piv.rotation.x = st.sd * (1.48 * (1 - lithoBlend)); });
    refs.examSpot.intensity = lithoBlend * 1.6;
    refs.stool.visible = inLitho && lithoBlend > 0.35;

    const tgtDrapeX = 0.68 - lithoBlend * 0.12;
    const tgtDrapeZ = 0.54 * (1 - lithoBlend);
    refs.drapeGrp.position.x += (tgtDrapeX - refs.drapeGrp.position.x) * ease;
    refs.drapeGrp.position.z += (tgtDrapeZ - refs.drapeGrp.position.z) * ease;

    /* Animate Patient */
    const P = refs.patient;
    const rrFreq = Math.max(0.22, Math.min(0.65, (S.rr || 18) / 60));
    const breath = 0.5 + 0.5 * Math.sin(clockT * Math.PI * 2 * rrFreq);
    const bAmp = vst.key === 'shock' ? 0.055 : vst.key === 'distress' ? 0.042 : vst.key === 'critical' ? 0.025 : 0.022;
    P.torso.scale.set(1, 1 + breath * bAmp, 1 + breath * bAmp * 0.7);
    const boggy = S.c.dx.tone ? (1 - S.tone) : 0.1;
    P.fundusDome.scale.set(1.12 + boggy * 0.14, 0.74 + boggy * 0.16 + breath * 0.03, 1.04 + boggy * 0.12);

    const pallor = OBSIM.dom.clamp((si - 0.85) / 0.75, 0, 1);
    P.skinMat.color.copy(new THREE.Color(0xf3cfb4).lerp(new THREE.Color(0xdad3ce), pallor * 0.78));

    const bCycle = clockT % 4.4;
    const blink = (bCycle > 4.08 && bCycle < 4.30) ? Math.sin(((bCycle - 4.08) / 0.22) * Math.PI) : 0;
    const faceMood = vst.key === 'critical' ? 'critical' : vst.key === 'shock' ? 'shock' : vst.key === 'distress' ? 'anxious' : 'calm';
    P.face.draw({ mood: faceMood, blink, pallor, sweat: vst.key === 'distress' || vst.key === 'shock' });

    P.sweatGrp.visible = vst.key === 'distress' || vst.key === 'shock';
    if (P.sweatGrp.visible) {
      P.swDrops.forEach((d, idx) => {
        const p = (clockT * 0.9 + idx * 0.5) % 1;
        d.position.y = 0.15 - p * 0.09; d.scale.setScalar(1 - p * 0.35);
      });
    }
    const shiver = (S.temp < 36.0 && S.did.warmer === undefined) ? Math.sin(clockT * 46) * 0.008 : 0;
    P.P.position.z = shiver;
    P.P.position.x = 0.02 + lithoBlend * 0.16;

    let baseHipZ = 0.06, baseKnZ = -0.10;
    if (vst.key === 'critical') {
      P.neck.rotation.set(0.28, 0, -0.08);
      P.arms[0].sh.rotation.set(0, -0.1, -0.05); P.arms[0].el.rotation.set(0, 0.15, 0);
      P.arms[1].sh.rotation.set(0, 0.1, -0.05);  P.arms[1].el.rotation.set(0, -0.15, 0);
      baseHipZ = 0.04; baseKnZ = -0.05;
    } else if (vst.key === 'distress' || vst.key === 'shock') {
      const rest = Math.sin(clockT * 1.9);
      P.neck.rotation.set(0.14 * rest, 0.08 * Math.sin(clockT * 1.1), 0.05 * breath);
      P.arms[0].sh.rotation.set(0.15, 0.35 + 0.06 * rest, 0.18); P.arms[0].el.rotation.set(0, 0.72 + 0.08 * rest, 0.22);
      P.arms[1].sh.rotation.set(0, -0.18, 0.04); P.arms[1].el.rotation.set(0, -0.35, 0.06);
      baseHipZ = 0.16; baseKnZ = -0.30;
    } else {
      P.neck.rotation.set(0.05 * Math.sin(clockT * 0.7), 0, 0.02 * breath);
      P.arms[0].sh.rotation.set(0, 0.10, 0.05); P.arms[0].el.rotation.set(0, 0.22, 0.06);
      P.arms[1].sh.rotation.set(0, -0.10, 0.05); P.arms[1].el.rotation.set(0, -0.22, 0.06);
    }

    P.legs.forEach((l, i) => {
      const restOsc = (vst.key === 'distress' || vst.key === 'shock') ? 0.03 * Math.sin(clockT * 1.6 + i) * (1 - lithoBlend) : 0;
      l.hip.rotation.z = baseHipZ * (1 - lithoBlend) + 0.92 * lithoBlend + restOsc;
      l.hip.rotation.y = -l.sd * 0.56 * lithoBlend;
      l.kn.rotation.z  = baseKnZ * (1 - lithoBlend) - 0.88 * lithoBlend;
    });

    const hasWarm = S.did.warmer !== undefined;
    P.lithoDrape.visible    = lithoBlend > 0.35;
    P.blanket.visible       = !hasWarm && lithoBlend <= 0.35;
    P.warmerBlanket.visible = hasWarm && lithoBlend <= 0.35;

    /* Live Bedside Interventions */
    const hasO2 = S.did.o2 !== undefined;
    P.o2MaskGrp.visible = hasO2; refs.o2Tube.visible = hasO2;
    if (hasO2) { const bagS = 0.88 + (1 - breath) * 0.18; P.o2Bag.scale.set(0.85 * bagS, 1.35 * bagS, 0.55 * bagS); }

    const hasIV = S.did.iv !== undefined;
    refs.ivTube1.visible = hasIV; refs.ivTube2.visible = hasIV;
    P.arms[0].ivHub.visible = hasIV; P.arms[1].ivHub.visible = hasIV;

    const showCryst = hasIV && (S.cryst > 0 || S.did.oxy !== undefined || S.did.txa !== undefined);
    const showPrc   = S.prc > 0 || S.queue.some(q => q.type === 'prc');
    const showFfp   = (S.ffp + S.cryo + S.tc) > 0 || S.queue.some(q => ['ffp', 'cryo', 'tc'].includes(q.type));
    refs.bagCryst.grp.visible = showCryst; refs.bagPrc.grp.visible = showPrc; refs.bagFfp.grp.visible = showFfp;
    const dropP = (clockT * 1.8) % 1;
    [refs.bagCryst, refs.bagPrc, refs.bagFfp].forEach((b, idx) => {
      if (b.grp.visible) b.drop.position.y = -0.12 - ((dropP + idx * 0.33) % 1) * 0.065;
    });

    const hasFoley = S.did.foley !== undefined;
    refs.foleyGrp.visible = hasFoley;
    if (hasFoley) {
      const uScale = OBSIM.dom.clamp(0.45 + (S.t - S.did.foley) / 900, 0.45, 1.25);
      refs.urineFill.scale.y = uScale; refs.urineFill.position.y = 0.31 + uScale * 0.068;
    }

    const drapeFillPct = OBSIM.dom.clamp(S.drape / 1200, 0.06, 1.0);
    refs.drapeBlood.scale.set(0.75 + drapeFillPct * 0.25, drapeFillPct, 0.75 + drapeFillPct * 0.25);
    refs.drapeBlood.position.y = -0.165 + drapeFillPct * 0.14;
    const activelyBleeding = S.rate > 10;
    refs.bloodDrop.visible = activelyBleeding;
    if (activelyBleeding) refs.bloodDrop.position.y = 0.18 - ((clockT * (1.2 + Math.min(2.5, S.rate / 35))) % 1) * 0.28;
    const stainScale = OBSIM.dom.clamp(0.55 + S.loss / 1400, 0.55, 1.48);
    refs.sheetStain.scale.set(stainScale, stainScale, 1);

    refs.warmSparks.visible = hasWarm;
    if (hasWarm) {
      refs.sparkMeshes.forEach((sp, i) => {
        const p = (clockT * 0.65 + i * 0.17) % 1;
        sp.position.y = 0.92 + p * 0.42; sp.rotation.y = clockT * 2 + i; sp.scale.setScalar(1 - p * 0.6);
      });
    }

    const hasNasg = S.did.nasg !== undefined;
    P.nasgPelvis.visible = hasNasg;
    P.legs.forEach(l => { l.nasgThigh.visible = hasNasg; l.nasgCalf.visible = hasNasg; });

    const massaging = S.t < S.massageUntil;
    refs.massageRings.visible = massaging || inKbi;
    if (refs.massageRings.visible) {
      const p1 = (clockT * 1.4) % 1, p2 = (clockT * 1.4 + 0.5) % 1;
      refs.mRing1.scale.setScalar(0.55 + p1 * 1.05); refs.mRing1.material.opacity = 0.9 * (1 - p1);
      refs.mRing2.scale.setScalar(0.55 + p2 * 1.05); refs.mRing2.material.opacity = 0.8 * (1 - p2);
    }
    refs.aortaRing.visible = !!S.aortaOn;
    if (S.aortaOn) refs.aortaRing.scale.setScalar(0.88 + 0.18 * Math.sin(clockT * 6));
    refs.ubtGrp.visible = S.did.ubt !== undefined;

    /* Animate 4 Nendoroid Chibi Staff — Surrounding the Bed & Facing Directly Toward the Patient */
    let tgtDocX = -1.08, tgtDocZ = 0.72, tgtDocY = 0, tgtDocYaw = 2.18;
    if (inLitho) {
      tgtDocX = camState.diving ? 1.55 : 1.18;
      tgtDocZ = camState.diving ? 0.58 : 0.02;
      tgtDocY = -0.08;
      tgtDocYaw = -Math.PI / 2;
    } else if (inKbi) {
      tgtDocX = 0.78; tgtDocZ = 0.58; tgtDocY = 0; tgtDocYaw = -Math.PI * 0.70;
    } else if (massaging || S.aortaOn) {
      tgtDocX = -0.14; tgtDocZ = 0.78; tgtDocY = 0; tgtDocYaw = Math.PI;
    }
    refs.doc.root.position.x += (tgtDocX - refs.doc.root.position.x) * ease;
    refs.doc.root.position.z += (tgtDocZ - refs.doc.root.position.z) * ease;
    refs.doc.root.position.y += (tgtDocY - refs.doc.root.position.y) * ease;
    let dyaw = tgtDocYaw - refs.doc.root.rotation.y;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    refs.doc.root.rotation.y += dyaw * ease;

    refs.doc.specTool.visible = inLitho;
    refs.doc.torso.position.y = 0.35 + Math.sin(clockT * 2.8) * 0.010;
    refs.doc.head.rotation.x = 0.14; // Gaze gently down toward the patient on the bed
    refs.doc.head.rotation.y = (!inLitho && !inKbi && !massaging) ? Math.sin(clockT * 1.1) * 0.12 : 0;
    refs.doc.face.draw({ mood: ctrl ? 'calm' : 'focused', blink: ((clockT + 1.3) % 4.9) > 4.7 ? 1 : 0 });
    if (inLitho) {
      refs.doc.legs.forEach(l => { l.hip.rotation.x = -1.05; l.kn.rotation.x = 1.05; });
      refs.doc.torso.rotation.x = 0.16;
      refs.doc.arms[1].sh.rotation.set(-0.98 + Math.sin(clockT * 1.5) * 0.04, 0, 0.12);
      refs.doc.arms[1].el.rotation.set(-0.28, 0, 0);
      refs.doc.arms[0].sh.rotation.set(-0.78, 0, -0.16);
      refs.doc.arms[0].el.rotation.set(-0.42, 0, 0);
    } else if (inKbi) {
      refs.doc.legs.forEach(l => { l.hip.rotation.x = 0; l.kn.rotation.x = 0; });
      refs.doc.torso.rotation.x = 0.26;
      const pulse = Math.sin(clockT * 3.0) * 0.04;
      refs.doc.arms[1].sh.rotation.set(-1.12 + pulse, 0.18, 0.08);
      refs.doc.arms[1].el.rotation.set(-0.18, 0, 0);
      refs.doc.arms[0].sh.rotation.set(-1.05 - pulse, -0.22, -0.15);
      refs.doc.arms[0].el.rotation.set(-0.32, 0, 0);
    } else if (massaging) {
      refs.doc.legs.forEach(l => { l.hip.rotation.x = 0; l.kn.rotation.x = 0; });
      const ang = clockT * 5.2;
      refs.doc.torso.rotation.x = 0.22;
      refs.doc.arms[1].sh.rotation.set(-1.05 + Math.sin(ang) * 0.12, 0.2, 0.18 + Math.cos(ang) * 0.12);
      refs.doc.arms[1].el.rotation.set(-0.35, 0, 0);
      refs.doc.arms[0].sh.rotation.set(-0.75, -0.15, -0.15);
    } else if (S.aortaOn) {
      refs.doc.legs.forEach(l => { l.hip.rotation.x = 0; l.kn.rotation.x = 0; });
      refs.doc.torso.rotation.x = 0.26;
      refs.doc.arms[0].sh.rotation.set(-1.15, 0.15, -0.12);
      refs.doc.arms[1].sh.rotation.set(-1.15, -0.15, 0.12);
    } else {
      refs.doc.legs.forEach(l => { l.hip.rotation.x = 0; l.kn.rotation.x = 0; });
      refs.doc.torso.rotation.x = 0.04 + Math.sin(clockT * 1.8) * 0.02;
      refs.doc.arms[0].sh.rotation.set(-0.34, 0, -0.14);
      refs.doc.arms[0].el.rotation.set(-0.55, 0, 0);
      refs.doc.arms[1].sh.rotation.set(-0.28 + Math.cos(clockT * 2.2) * 0.08, 0, 0.16);
      refs.doc.arms[1].el.rotation.set(-0.42, 0, 0);
    }

    const mwX = inLitho ? 0.30 : 1.02, mwZ = inLitho ? 0.94 : 0.72;
    const mwYaw = inLitho ? -2.85 : -2.23;
    refs.midwife.root.position.x += (mwX - refs.midwife.root.position.x) * ease;
    refs.midwife.root.position.z += (mwZ - refs.midwife.root.position.z) * ease;
    refs.midwife.root.rotation.y += (mwYaw - refs.midwife.root.rotation.y) * ease;
    refs.midwife.torso.position.y = 0.35 + Math.sin(clockT * 2.6 + 1.1) * 0.010;
    refs.midwife.head.rotation.x = 0.14; // Looking down toward patient
    refs.midwife.head.rotation.y = Math.sin(clockT * 0.9) * 0.10;
    refs.midwife.face.draw({ mood: 'focused', blink: ((clockT + 2.7) % 4.6) > 4.4 ? 1 : 0 });
    refs.midwife.arms[0].sh.rotation.set(-0.35 + Math.sin(clockT * 2.4) * 0.08, 0, -0.14);
    refs.midwife.arms[1].sh.rotation.set(-0.30 + Math.cos(clockT * 2.2) * 0.08, 0, 0.14);
    refs.midwife.arms[0].el.rotation.set(-0.4, 0, 0);
    refs.midwife.arms[1].el.rotation.set(-0.35, 0, 0);

    const nurseBusy = showPrc || showFfp || showCryst;
    refs.nurse.torso.position.y = 0.35 + Math.sin(clockT * 2.9 + 2.2) * 0.010;
    refs.nurse.head.rotation.x = 0.12;
    refs.nurse.head.rotation.y = nurseBusy ? -0.25 + Math.sin(clockT * 1.5) * 0.10 : Math.sin(clockT * 0.8) * 0.08;
    refs.nurse.face.draw({ mood: 'focused', blink: ((clockT + 0.5) % 4.3) > 4.1 ? 1 : 0 });
    refs.nurse.arms[0].sh.rotation.set(nurseBusy ? -1.15 + Math.sin(clockT * 3) * 0.08 : -0.25, 0, -0.2);
    refs.nurse.arms[1].sh.rotation.set(-0.30, 0, 0.14);

    if (S.did.help !== undefined) {
      refs.obgyn.root.visible = true;
      obgynWalk = Math.min(1, obgynWalk + dt * 0.65);
      const sm = 1 - Math.pow(1 - obgynWalk, 3);
      const obTargetX = inLitho ? 1.66 : 1.46, obTargetZ = inLitho ? -0.74 : -0.28;
      const obTargetYaw = inLitho ? -0.92 : -1.38;
      refs.obgyn.root.position.x = 3.2 - sm * (3.2 - obTargetX);
      refs.obgyn.root.position.z = -0.28 + sm * (obTargetZ - (-0.28));
      refs.obgyn.root.rotation.y += (obTargetYaw - refs.obgyn.root.rotation.y) * ease;
      const walking = obgynWalk < 0.98;
      const wSwing = walking ? Math.sin(clockT * 9.5) : 0;
      refs.obgyn.legs[0].hip.rotation.x = wSwing * 0.35;
      refs.obgyn.legs[1].hip.rotation.x = -wSwing * 0.35;
      refs.obgyn.torso.position.y = 0.35 + Math.abs(wSwing) * 0.02 + Math.sin(clockT * 2.2) * 0.008;
      refs.obgyn.head.rotation.x = 0.10;
      refs.obgyn.face.draw({ mood: 'calm', blink: ((clockT + 3.2) % 5.2) > 5.0 ? 1 : 0 });
      refs.obgyn.arms[0].sh.rotation.set(walking ? -wSwing * 0.3 : -0.30, 0, -0.12);
      refs.obgyn.arms[1].sh.rotation.set(walking ? wSwing * 0.3 : -0.45, 0, 0.12);
      refs.obgyn.arms[1].el.rotation.set(-0.55, 0, 0);
    } else {
      obgynWalk = 0;
      refs.obgyn.root.visible = false;
    }

    renderer.render(scene, camera);

    if (hotAnchors) {
      for (const k of Object.keys(hotAnchors)) {
        const btn = document.querySelector(`#bayHotLayer .hot[data-k="${k}"]`);
        if (!btn) continue;
        const v = hotAnchors[k].clone().project(camera);
        if (v.z > 1) btn.style.opacity = '0';
        else {
          btn.style.opacity = '1';
          btn.style.left = ((v.x * 0.5 + 0.5) * 100).toFixed(2) + '%';
          btn.style.top  = ((-v.y * 0.5 + 0.5) * 100).toFixed(2) + '%';
        }
      }
    }

    fxQueue = fxQueue.filter(f => (clockT - f.startT) < f.dur);
    const fxEl = document.getElementById('bay3dFx');
    if (fxEl) {
      if (fxQueue.length) {
        const top = fxQueue[fxQueue.length - 1];
        fxEl.textContent = top.label;
        fxEl.style.borderColor = top.color;
        fxEl.classList.remove('hidden');
      } else {
        fxEl.classList.add('hidden');
      }
    }

    rafId = requestAnimationFrame(renderFrame);
  }

  function syncRendererSize(shell) {
    if (!renderer || !camera || !shell) return;
    const w = shell.clientWidth, h = shell.clientHeight;
    if (w < 40 || h < 40) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  OBSIM.VIEWS.bay = {
    render(el) {
      const THREE = global.THREE;
      const { $, $$ } = OBSIM.dom;

      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      if (resizeObs) { resizeObs.disconnect(); resizeObs = null; }
      if (renderer) { renderer.dispose(); renderer = null; }

      el.innerHTML = `<div class="bay-shell bay3d-shell" id="bayShell">
        <canvas class="bay-canvas bay3d-canvas" id="bay3dCanvas" aria-label="Ruang resusitasi 3D Chibi-Anime IGD RSCM"></canvas>

        <div class="bay-state-pill" id="bayStatePill">
          <b id="bayStateTitle">Memuat 3D…</b>
          <span id="bayStateDesc" class="muted"></span>
        </div>

        <div class="bay3d-fx hidden" id="bay3dFx"></div>

        <div class="bay3d-cam-bar" role="group" aria-label="Sudut kamera & posisi bed 3D">
          <button class="cam-btn${camState.preset === 'suite' ? ' active' : ''}" data-cam="suite" title="Seluruh ruang & tim">🏥 Suite</button>
          <button class="cam-btn${camState.preset === 'patient' ? ' active' : ''}" data-cam="patient" title="Fokus wajah & badan pasien">👩 Pasien</button>
          <button class="cam-btn${camState.preset === 'litho' ? ' active' : ''}" data-cam="litho" title="Konversi bed ke posisi Litotomi untuk Inspekulo">🦵 Litotomi</button>
          <button class="cam-btn${camState.preset === 'kbi' ? ' active' : ''}" data-cam="kbi" title="Postur Kompresi Bimanual Interna 3D di bed">👐 KBI Bed</button>
          <button class="cam-btn${camState.preset === 'drape' ? ' active' : ''}" data-cam="drape" title="Fokus drape, Foley & infus">🩸 Drape</button>
          <button class="cam-btn${camState.preset === 'monitor' ? ' active' : ''}" data-cam="monitor" title="Fokus monitor hemodinamik">🖥 Monitor</button>
          <button class="cam-btn" id="bayPinToggle" title="Tampilkan label titik periksa">📍 Pin</button>
        </div>

        <div class="bay3d-proc-cta hidden" id="bay3dProcCta">
          <button class="sbtn primary" id="bay3dGoSpec">👁 Masuk POV Spekulum 360° →</button>
          <button class="sbtn primary" id="bay3dGoKbi">👐 Buka Model 3D KBI Anatomis →</button>
        </div>

        <div class="bay-hotlayer" id="bayHotLayer">
          <button class="hot" data-k="abcde" aria-label="Primary Survey ABCDE" title="Survei ABCDE"><i></i><span>Survei ABCDE</span></button>
          <button class="hot" data-k="fundus" aria-label="Palpasi Fundus" title="Palpasi Fundus"><i></i><span>Fundus</span></button>
          <button class="hot" data-k="genital" aria-label="Pemeriksaan Inspekulo" title="Inspekulo"><i></i><span>Inspekulo</span></button>
          <button class="hot" data-k="iv" aria-label="Pasang Akses IV" title="Pasang Akses IV"><i></i><span>Akses IV</span></button>
        </div>

        <div class="bay-team-bar" id="bayTeam"></div>

        <button class="bay-drape-btn" id="bayDrapeBtn" aria-label="Buka timbangan QBL dan baca drape">
          <svg viewBox="0 0 60 74" aria-hidden="true">
            <path d="M6 6H54L46 66Q30 74 14 66Z" fill="rgba(165,212,240,.14)" stroke="#a9c3de" stroke-width="2.2"/>
            <clipPath id="bayDc"><path d="M6 6H54L46 66Q30 74 14 66Z"/></clipPath>
            <rect id="bayDrapeFill" clip-path="url(#bayDc)" x="0" y="70" width="60" height="70" fill="#b31b28"/>
            <path d="M10 57.6H50" stroke="#ffbd4a" stroke-width="1.8" stroke-dasharray="4 2"/>
            <path d="M9 49.3H51" stroke="#ff646c" stroke-width="1.8" stroke-dasharray="4 2"/>
          </svg>
          <div>
            <small>Drape Terkalibrasi</small>
            <b class="num" id="bayDrapeVal">0 mL</b>
            <small>garis 300 · 500 mL</small>
          </div>
        </button>
      </div>`;

      const shell = $('#bayShell', el);
      const canvas = $('#bay3dCanvas', el);
      if (!THREE) { $('#bayStateTitle', el).textContent = 'WebGL / Three.js tidak termuat'; return; }

      hotAnchors = {
        abcde:   new THREE.Vector3(-0.78, 1.08, 0.14),
        fundus:  new THREE.Vector3(-0.08, 0.96, 0.08),
        genital: new THREE.Vector3(0.46,  0.86, 0.18),
        iv:      new THREE.Vector3(-0.22, 0.88, 0.38)
      };

      refs = buildScene(THREE, canvas);
      syncRendererSize(shell);

      if (typeof ResizeObserver !== 'undefined') {
        resizeObs = new ResizeObserver(() => syncRendererSize(shell));
        resizeObs.observe(shell);
      }

      canvas.addEventListener('pointerdown', e => {
        camState.dragging = true; camState.lx = e.clientX; camState.ly = e.clientY;
        canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener('pointermove', e => {
        if (!camState.dragging) return;
        const dx = e.clientX - camState.lx, dy = e.clientY - camState.ly;
        camState.lx = e.clientX; camState.ly = e.clientY;
        camState.goal.theta = OBSIM.dom.clamp(camState.goal.theta - dx * 0.007, -1.45, 1.45);
        camState.goal.phi   = OBSIM.dom.clamp(camState.goal.phi - dy * 0.006, 0.48, 1.44);
      });
      const endDrag = () => { camState.dragging = false; };
      canvas.addEventListener('pointerup', endDrag);
      canvas.addEventListener('pointercancel', endDrag);
      canvas.addEventListener('wheel', e => {
        e.preventDefault();
        camState.goal.radius = OBSIM.dom.clamp(camState.goal.radius + e.deltaY * 0.0025, 1.65, 6.2);
      }, { passive: false });

      const syncProcCta = () => {
        const cta = $('#bay3dProcCta', el), gs = $('#bay3dGoSpec', el), gk = $('#bay3dGoKbi', el);
        if (!cta) return;
        const showSpec = camState.preset === 'litho', showKbi = camState.preset === 'kbi';
        cta.classList.toggle('hidden', !showSpec && !showKbi);
        if (gs) gs.classList.toggle('hidden', !showSpec);
        if (gk) gk.classList.toggle('hidden', !showKbi);
      };

      $$('[data-cam]', el).forEach(b => {
        b.onclick = () => {
          const id = b.dataset.cam, p = CAM_PRESETS[id];
          if (!p) return;
          camState.preset = id;
          camState.forceLitho = (id === 'litho');
          camState.forceKbi   = (id === 'kbi');
          Object.assign(camState.goal, p);
          $$('[data-cam]', el).forEach(x => x.classList.toggle('active', x === b));
          syncProcCta();
        };
      });
      $('#bay3dGoSpec', el).onclick = () => OBSIM.api.setView('spec');
      $('#bay3dGoKbi', el).onclick  = () => OBSIM.api.setView('kbi');
      syncProcCta();

      $$('.hot', el).forEach(b => { b.onclick = () => OBSIM.api.run(b.dataset.k); });
      $('#bayDrapeBtn', el).onclick = () => OBSIM.api.setView('scale');
      const pinBtn = $('#bayPinToggle', el), hl = $('#bayHotLayer', el);
      pinBtn.onclick = () => {
        const on = hl.classList.toggle('show-labels');
        pinBtn.classList.toggle('active', on);
      };

      lastTs = 0;
      rafId = requestAnimationFrame(renderFrame);
    },

    update() {
      const S = OBSIM.S, { $, $$, clamp } = OBSIM.dom;
      const pill = $('#bayStatePill');
      if (!pill) return;

      const vst = getPatientVisualState(S);
      pill.className = 'bay-state-pill ' + vst.cls;
      $('#bayStateTitle').textContent = vst.label;
      $('#bayStateDesc').textContent = vst.desc;

      const doneMap = { abcde: S.did.abcde, fundus: S.did.fundus, genital: S.did.genital, iv: S.did.iv };
      $$('#bayHotLayer .hot').forEach(h => { h.classList.toggle('done', doneMap[h.dataset.k] !== undefined); });

      const drapeVal = Math.round(S.drape);
      const df = $('#bayDrapeFill');
      if (df) df.setAttribute('y', String(70 - clamp(S.drape / 1500, 0, 1) * 62));
      const dv = $('#bayDrapeVal');
      if (dv) dv.textContent = drapeVal + ' mL';
      const db = $('#bayDrapeBtn');
      if (db) db.className = 'bay-drape-btn ' + (drapeVal >= 500 ? 'danger' : drapeVal >= 300 ? 'warn' : '');

      const tm = $('#bayTeam');
      if (tm) {
        const active = [
          S.did.o2 !== undefined && 'O₂ NRM',
          S.did.iv !== undefined && '2 IV',
          S.did.foley !== undefined && 'Foley',
          S.did.warmer !== undefined && 'Warmer',
          S.did.nasg !== undefined && 'NASG',
          S.kbiOn && 'KBI',
          S.aortaOn && 'Kompresi aorta',
          S.t < S.massageUntil && S.c.dx.tone && 'Masase fundus',
          S.did.ubt !== undefined && 'UBT'
        ].filter(Boolean).join(' · ');
        tm.innerHTML = `<b>Tim 3D (geser putar kamera):</b> Dokter jaga, bidan, perawat${S.did.help !== undefined ? ', Obsgyn, Anestesi' : ''}${active ? `<br><span class="c-good">Aktif di bed: ${active}</span>` : ''}`;
      }
    }
  };
})(window);
