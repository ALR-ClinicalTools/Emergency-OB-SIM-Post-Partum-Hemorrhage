/* ============================================================================
 * OB-SIM PPH — High-Fidelity 3D Chibi-Anime Resuscitation Suite (bay3d.js)
 * - Sculpted chibi-anime characters closely matching the 2D reference art:
 *   Dokter Jaga (dark charcoal EM scrubs, stitched scrub cap, rectangular
 *   glasses with temples, semi-large arched brows, stubble, ID badge, dual-tube
 *   stethoscope, 5-finger nitrile gloves, sneakers), Bidan (layered draped teal
 *   hijab + inner ciput + pleated mask), Perawat (navy scrubs + parted bangs &
 *   bun + mask), Konsulen Obsgyn (tailored white coat, silver hair, glasses),
 *   and Obstetric Patient (layered sweeping chestnut hair, quilted underpad).
 * - Convertible 3D Obstetric Resuscitation Bed with deployable chrome Lithotomy
 *   Stirrups, retractable foot section, sterile lithotomy drape, exam light,
 *   and seated Dokter Jaga holding a 3D bivalve speculum during Lithotomy view!
 * - Live 3D Bedside KBI posture (internal gloved arm + external fundal hand).
 * - ALL bedside PPH interventions rendered live in 3D on the bed & patient.
 * ============================================================================ */
(function (global) {
  'use strict';
  const OBSIM = (global.OBSIM = global.OBSIM || {});

  /* ---------- Persistent Scene Handles ---------- */
  let rafId = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let lastTs = 0;
  let clockT = 0;
  let obgynWalk = 0;
  let lithoBlend = 0; // Smooth 0 -> 1 animation converting bed & patient into Lithotomy!
  let resizeObs = null;
  let refs = null;
  let hotAnchors = null;

  /* Camera Spherical Orbit Presets */
  const CAM_PRESETS = {
    suite:    { theta: 0.34, phi: 1.12, radius: 4.45, tx: 0.04, ty: 0.88, tz: 0.04 },
    patient:  { theta: 0.24, phi: 1.02, radius: 2.35, tx: -0.36, ty: 0.96, tz: 0.08 },
    litho:    { theta: 1.08, phi: 1.12, radius: 2.65, tx: 0.65, ty: 0.86, tz: 0.06 },
    specDive: { theta: 1.54, phi: 1.38, radius: 0.88, tx: 0.50, ty: 0.82, tz: 0.00 },
    kbi:      { theta: 0.72, phi: 1.06, radius: 2.55, tx: 0.24, ty: 0.92, tz: 0.14 },
    drape:    { theta: 0.62, phi: 1.18, radius: 2.75, tx: 0.28, ty: 0.70, tz: 0.22 },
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

  /* Transient Clinical FX Banner Queue */
  let fxQueue = [];
  OBSIM.triggerBayFx = function (type, label, color = '#4de2e2') {
    fxQueue.push({ type, label, color, startT: clockT, dur: 3.0 });
    if (fxQueue.length > 3) fxQueue.shift();
  };

  /* Helper so speculum.js or external views can open the 3D bay straight in Lithotomy mode (with smooth pull-out!) */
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

  /* Cinematic 3D Lithotomy Camera Dive straight into the 360° Speculum POV! */
  OBSIM.diveToSpeculum = function (onComplete) {
    if (camState.diving) return;
    camState.diving = true;
    camState.forceLitho = true;
    camState.forceKbi = false;
    camState.preset = 'litho';
    // Phase 1: swing smoothly to perineal lithotomy alignment & drop foot section
    Object.assign(camState.goal, CAM_PRESETS.litho);
    OBSIM.triggerBayFx('litho', '🦵 Posisi Litotomi → Zoom ke POV Spekulum…', '#4de2e2');
    setTimeout(() => {
      if (!camState.diving) return;
      // Phase 2: camera dives straight between the stirrups into the illuminated speculum aperture!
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

  /* ---------- Smooth 4-Band Cel-Shading Gradient & Material Factories ---------- */
  let toonGradTex = null;
  function getToonGrad(THREE) {
    if (toonGradTex) return toonGradTex;
    const data = new Uint8Array([
      122, 128, 150, 255,
      178, 184, 202, 255,
      228, 232, 242, 255,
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

  function addOutline(THREE, targetMesh, scale = 1.038, color = 0x152033) {
    const out = new THREE.Mesh(
      targetMesh.geometry,
      new THREE.MeshBasicMaterial({ color, side: THREE.BackSide })
    );
    out.scale.setScalar(scale);
    targetMesh.add(out);
    return out;
  }

  /* Detailed Articulated Chibi Hand (sculpted palm + thumb + 4 curled fingers!) */
  function buildChibiHand(THREE, mat, sideSign = 1) {
    const h = new THREE.Group();
    const palm = addMesh(THREE, h, new THREE.SphereGeometry(0.044, 14, 12), mat, 0, -0.02, 0);
    palm.scale.set(1.05, 1.08, 0.72);
    // Cuff band
    addMesh(THREE, h, new THREE.CylinderGeometry(0.042, 0.044, 0.032, 12), mat, 0, 0.025, 0);
    // Thumb angled inward
    const thumb = addMesh(THREE, h, new THREE.CapsuleGeometry(0.014, 0.028, 5, 8), mat, -sideSign * 0.042, -0.02, 0.022, false);
    thumb.rotation.set(0.3, 0, sideSign * 0.65);
    // 4 cute fingers slightly curved
    for (let i = 0; i < 4; i++) {
      const fx = (-0.027 + i * 0.018);
      const fl = (i === 1 || i === 2) ? 0.032 : 0.026;
      const fg = addMesh(THREE, h, new THREE.CapsuleGeometry(0.011, fl, 5, 8), mat, fx, -0.062, 0.010, false);
      fg.rotation.x = 0.28;
    }
    return h;
  }

  /* ---------- High-Res Chibi-Anime Face Texture (512x256) ---------- */
  function createAnimeFace(THREE, cfg = {}) {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 256;
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    const ctx = cv.getContext('2d');

    const baseSkin = cfg.skin || '#e7b694';
    const eyeColor = cfg.eyeColor || '#4a2b1d';
    const eyeHi    = cfg.eyeHi || '#8a5539';
    const hasMask  = !!cfg.mask;
    const maskCol  = cfg.maskColor || '#9be3de';
    const stubble  = !!cfg.stubble;
    const browsCol = cfg.browColor || '#1e1410';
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
      const cPale = new THREE.Color('#cfc6bf');
      c1.lerp(cPale, Math.min(0.84, pallor));
      ctx.fillStyle = '#' + c1.getHexString();
      ctx.fillRect(0, 0, 512, 256);

      const cx = 256, cy = 128;

      // Subtle warm anime cheek shading
      const blushAlpha = Math.max(0.02, (maleStyle ? 0.16 : 0.34) * (1 - pallor * 1.15));
      if (!hasMask) {
        for (const sd of [-1, 1]) {
          const g = ctx.createRadialGradient(cx + sd * 40, cy + 16, 2, cx + sd * 40, cy + 16, 20);
          g.addColorStop(0, `rgba(232, 114, 114, ${blushAlpha.toFixed(2)})`);
          g.addColorStop(1, 'rgba(232, 114, 114, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(cx + sd * 40, cy + 16, 20, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Crisp thin stubble beard along lower jaw & upper lip for Dokter Jaga (matching 2D reference!)
      if (stubble && !hasMask) {
        ctx.fillStyle = 'rgba(48, 34, 26, 0.22)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 48, 36, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        // Fine stubble dots
        ctx.fillStyle = 'rgba(32, 22, 16, 0.34)';
        for (let sx = cx - 28; sx <= cx + 28; sx += 7) {
          for (let sy = cy + 42; sy <= cy + 56; sy += 5) {
            ctx.fillRect(sx + ((sy % 2) * 3), sy, 2, 2);
          }
        }
      }

      // Expressive Glossy Anime Eyes
      const droop = mood === 'critical' ? 0.62 : mood === 'shock' ? 0.28 : 0;
      const effBlink = Math.min(1, Math.max(blink, droop));

      for (const sd of [-1, 1]) {
        const ex = cx + sd * 30;
        const ey = cy - 2;
        const ew = maleStyle ? 18 : 20;
        const eh = (maleStyle ? 17 : 22) * (1 - effBlink * 0.88);

        if (effBlink > 0.82) {
          ctx.strokeStyle = '#1b1114';
          ctx.lineWidth = 4.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(ex - ew * 0.85, ey + 3);
          ctx.quadraticCurveTo(ex, ey + (mood === 'anxious' ? -3 : 8), ex + ew * 0.85, ey + 3);
          ctx.stroke();
        } else {
          // Sclera with top shadow
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.ellipse(ex, ey, ew, Math.max(4, eh), 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(130, 150, 185, 0.25)';
          ctx.beginPath();
          ctx.ellipse(ex, ey - eh * 0.55, ew * 0.9, Math.max(2, eh * 0.38), 0, 0, Math.PI * 2);
          ctx.fill();

          // Layered Iris
          const irW = maleStyle ? 12 : 14;
          const irH = Math.max(4, eh * 0.86);
          const ig = ctx.createLinearGradient(ex, ey - irH, ex, ey + irH);
          ig.addColorStop(0, '#160d0f');
          ig.addColorStop(0.45, eyeColor);
          ig.addColorStop(1, eyeHi);
          ctx.fillStyle = ig;
          ctx.beginPath();
          ctx.ellipse(ex - sd * 1.2, ey + 1, irW, irH, 0, 0, Math.PI * 2);
          ctx.fill();

          // Pupil
          const pScale = mood === 'anxious' ? 0.78 : mood === 'shock' ? 1.1 : 0.92;
          ctx.fillStyle = '#110a0c';
          ctx.beginPath();
          ctx.ellipse(ex - sd * 1.2, ey + 1.5, 5.8 * pScale, Math.max(2, irH * 0.45 * pScale), 0, 0, Math.PI * 2);
          ctx.fill();

          // Specular Anime Catchlights
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(ex - sd * 1.2 - 4.4, ey - irH * 0.35, 4.0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(ex - sd * 1.2 + 4.4, ey + irH * 0.38, 2.0, 0, Math.PI * 2);
          ctx.fill();

          // Thick curved upper lash line
          ctx.strokeStyle = '#180f12';
          ctx.lineWidth = maleStyle ? 4.4 : 5.0;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(ex - ew, ey - eh * 0.12);
          ctx.quadraticCurveTo(ex, ey - eh * 1.18, ex + ew, ey - eh * 0.12);
          ctx.stroke();

          // Soft lower lid crease
          ctx.strokeStyle = 'rgba(42, 24, 26, 0.36)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(ex - ew * 0.65, ey + eh * 0.85);
          ctx.quadraticCurveTo(ex, ey + eh * 1.04, ex + ew * 0.65, ey + eh * 0.85);
          ctx.stroke();
        }

        // Expressive Brows (semi-large arched brows for Dokter Jaga!)
        ctx.strokeStyle = browsCol;
        ctx.lineWidth = cfg.thickBrow ? 6.6 : 3.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        const by = cy - (maleStyle ? 29 : 34);
        if (mood === 'anxious' || mood === 'shock') {
          ctx.moveTo(ex - sd * 16, by - 5);
          ctx.quadraticCurveTo(ex, by - 2, ex + sd * 15, by + 6);
        } else if (mood === 'focused') {
          ctx.moveTo(ex - sd * 17, by + 3);
          ctx.quadraticCurveTo(ex, by - 4, ex + sd * 17, by - 3);
        } else if (mood === 'critical') {
          ctx.moveTo(ex - sd * 15, by + 2);
          ctx.quadraticCurveTo(ex, by + 4, ex + sd * 14, by + 7);
        } else {
          ctx.moveTo(ex - sd * 15, by + 1);
          ctx.quadraticCurveTo(ex, by - 4, ex + sd * 15, by + 1);
        }
        ctx.stroke();
      }

      // Delicate nose shadow
      ctx.fillStyle = 'rgba(130, 74, 52, 0.45)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 16, 2.8, 2.0, 0, 0, Math.PI * 2);
      ctx.fill();

      // Surgical mask OR anime mouth
      if (hasMask) {
        ctx.fillStyle = maskCol;
        ctx.strokeStyle = '#4e918e';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.roundRect(cx - 58, cy + 9, 116, 54, 13);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(40, 105, 105, 0.35)';
        ctx.lineWidth = 1.9;
        for (const py of [cy + 23, cy + 36, cy + 49]) {
          ctx.beginPath(); ctx.moveTo(cx - 48, py); ctx.lineTo(cx + 48, py); ctx.stroke();
        }
        ctx.strokeStyle = '#e8f5f5';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(cx - 58, cy + 18); ctx.lineTo(cx - 102, cy + 4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + 58, cy + 18); ctx.lineTo(cx + 102, cy + 4); ctx.stroke();
      } else {
        const lipCol = pallor > 0.55 ? '#9e7c82' : maleStyle ? '#8f4c46' : '#c05a68';
        ctx.strokeStyle = lipCol;
        ctx.fillStyle = '#7c2b38';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        const my = cy + 34;
        if (mood === 'calm') {
          ctx.beginPath();
          ctx.moveTo(cx - 12, my - 1);
          ctx.quadraticCurveTo(cx, my + 7, cx + 12, my - 1);
          ctx.stroke();
        } else if (mood === 'focused') {
          ctx.beginPath();
          ctx.moveTo(cx - 12, my + 1);
          ctx.quadraticCurveTo(cx, my + 3, cx + 12, my + 1);
          ctx.stroke();
        } else if (mood === 'anxious') {
          ctx.beginPath();
          ctx.ellipse(cx, my + 2, 11, 6.8, 0, 0, Math.PI * 2);
          ctx.fill(); ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.ellipse(cx, my + 3, 12, 8.8, 0, 0, Math.PI * 2);
          ctx.fill(); ctx.stroke();
        }
      }

      if (sweat) {
        ctx.fillStyle = '#b9f0ff';
        ctx.strokeStyle = '#53b8db';
        ctx.lineWidth = 1.6;
        for (const [sx, sy, sr] of [[cx + 56, cy - 30, 6], [cx - 58, cy - 20, 4.5]]) {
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

  /* ---------- Live 3D Wall Hemodynamic Monitor ---------- */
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
    ctx.fillStyle = '#dce6f2'; ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#1b3654'; ctx.fillRect(0, 0, 512, 16);
    ctx.fillStyle = '#b92b3a'; ctx.fillRect(20, 96, 472, 10);
    ctx.fillStyle = '#0f2238'; ctx.font = 'bold 32px system-ui, sans-serif'; ctx.fillText('RS CIPTO MANGUNKUSUMO', 22, 56);
    ctx.fillStyle = '#2d557d'; ctx.font = 'bold 21px monospace'; ctx.fillText('IGD · RUANG RESUSITASI OBSTETRI', 22, 85);
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* ---------- Higher-Fidelity Standing Chibi-Anime Staff Builder ---------- */
  function buildStaffChibi(THREE, cfg) {
    const root = new THREE.Group();
    const skinM  = toonMat(THREE, cfg.skin || 0xe5b18c);
    const topM   = toonMat(THREE, cfg.topColor);
    const trimM  = toonMat(THREE, cfg.trimColor || 0x263240);
    const pantM  = toonMat(THREE, cfg.pantColor || cfg.topColor);
    const gloveM = toonMat(THREE, cfg.gloveColor || 0x4ca8e0);
    const hairM  = toonMat(THREE, cfg.hairColor || 0x201818);
    const shoeTopM  = toonMat(THREE, cfg.shoeColor || 0x3a4656);
    const shoeSoleM = toonMat(THREE, 0xeef3f8);

    // Articulated Legs with Knees & Two-Tone Sneakers (grounded cleanly at y = 0)
    const legs = [-1, 1].map(sd => {
      const hip = new THREE.Group();
      hip.position.set(sd * 0.088, 0.44, 0);
      root.add(hip);
      // Thigh
      addMesh(THREE, hip, new THREE.CapsuleGeometry(0.062, 0.14, 6, 12), pantM, 0, -0.10, 0);
      // Knee & Shin
      const kn = new THREE.Group();
      kn.position.set(0, -0.20, 0);
      hip.add(kn);
      addMesh(THREE, kn, new THREE.CapsuleGeometry(0.054, 0.13, 6, 12), pantM, 0, -0.09, 0);
      // Two-tone sneaker (upper + crisp white midsole!)
      const shoe = new THREE.Group();
      shoe.position.set(0, -0.21, 0.032);
      kn.add(shoe);
      const upper = addMesh(THREE, shoe, new THREE.SphereGeometry(0.066, 14, 10), shoeTopM, 0, 0.014, 0);
      upper.scale.set(0.96, 0.62, 1.48);
      const sole = addMesh(THREE, shoe, new THREE.BoxGeometry(0.115, 0.026, 0.19), shoeSoleM, 0, -0.016, 0.004);
      addOutline(THREE, upper, 1.05, 0x111722);
      return { hip, kn, sd };
    });

    // Sculpted Torso with Scrub V-Neck, Chest Pocket, Pen & ID Badge!
    const torso = new THREE.Group();
    torso.position.set(0, 0.44, 0);
    root.add(torso);

    // Tapered scrub tunic body + subtle waist flare
    const tunic = addMesh(THREE, torso, new THREE.CylinderGeometry(0.138, 0.172, 0.40, 20), topM, 0, 0.20, 0);
    tunic.scale.set(1.06, 1.0, 0.86);
    addOutline(THREE, tunic, 1.035, 0x151e2c);
    // Rounded shoulder yoke
    addMesh(THREE, torso, new THREE.SphereGeometry(0.148, 16, 12), topM, 0, 0.37, 0).scale.set(1.16, 0.50, 0.84);
    // Crisp V-neck collar cutout (showing skin/undershirt)
    const vNeck = addMesh(THREE, torso, new THREE.ConeGeometry(0.055, 0.095, 3), cfg.coat ? toonMat(THREE, 0xd4e8fa) : skinM, 0, 0.365, 0.118, false);
    vNeck.rotation.set(Math.PI, Math.PI, 0);
    // Scrub chest pocket + clipped pen + hospital ID badge
    if (!cfg.coat) {
      addMesh(THREE, torso, new THREE.BoxGeometry(0.068, 0.072, 0.014), trimM, 0.075, 0.27, 0.132, false);
      addMesh(THREE, torso, new THREE.CylinderGeometry(0.006, 0.006, 0.06, 6), stdMat(THREE, 0xf2c063, 0.3, 0.6), 0.092, 0.305, 0.140, false);
      // White ID badge with red RSCM accent stripe
      addMesh(THREE, torso, new THREE.BoxGeometry(0.044, 0.056, 0.008), toonMat(THREE, 0xf5f8fc), -0.072, 0.25, 0.135, false);
      addMesh(THREE, torso, new THREE.BoxGeometry(0.044, 0.014, 0.010), toonMat(THREE, 0xc9303e), -0.072, 0.270, 0.136, false);
    }

    // Tailored White Doctor Coat (Konsulen Obsgyn)
    if (cfg.coat) {
      const coatM = toonMat(THREE, 0xf4f8fd);
      const coatShell = addMesh(THREE, torso, new THREE.CylinderGeometry(0.156, 0.215, 0.52, 20, 1, true, -Math.PI * 0.82, Math.PI * 1.64), coatM, 0, 0.13, -0.005);
      coatShell.scale.set(1.06, 1.0, 0.88);
      for (const sd of [-1, 1]) {
        const lap = addMesh(THREE, torso, new THREE.BoxGeometry(0.062, 0.20, 0.026), coatM, sd * 0.072, 0.29, 0.125);
        lap.rotation.z = sd * 0.22;
        addMesh(THREE, torso, new THREE.BoxGeometry(0.064, 0.072, 0.018), toonMat(THREE, 0xdce6f2), sd * 0.10, 0.06, 0.145, false);
      }
      // Subtle neck tie
      addMesh(THREE, torso, new THREE.BoxGeometry(0.026, 0.14, 0.012), toonMat(THREE, 0x264b78), 0, 0.26, 0.128, false);
    }

    // Realistic Dual-Tube Stethoscope (Dokter Jaga & Konsulen Obsgyn!)
    if (cfg.steth) {
      const stM = stdMat(THREE, 0x181f2a, 0.35, 0.35);
      const chromeM = stdMat(THREE, 0xd8e6f4, 0.18, 0.85);
      const loop = addMesh(THREE, torso, new THREE.TorusGeometry(0.118, 0.015, 8, 26, Math.PI * 1.32), stM, 0, 0.385, 0.025);
      loop.rotation.set(Math.PI * 0.42, 0, Math.PI * 0.84);
      // Hanging chest tube + stainless diaphragm bell
      const hangCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.08, 0.34, 0.115),
        new THREE.Vector3(-0.04, 0.24, 0.145),
        new THREE.Vector3(0.045, 0.21, 0.145)
      ]);
      addMesh(THREE, torso, new THREE.TubeGeometry(hangCurve, 12, 0.011, 6, false), stM, 0, 0, 0, false);
      addMesh(THREE, torso, new THREE.CylinderGeometry(0.028, 0.028, 0.014, 16), chromeM, 0.055, 0.21, 0.148).rotation.x = Math.PI / 2;
      addMesh(THREE, torso, new THREE.CylinderGeometry(0.016, 0.016, 0.016, 12), stM, 0.055, 0.21, 0.150, false).rotation.x = Math.PI / 2;
    }

    // Articulated Arms + Detailed 5-Finger Gloved Hands!
    const arms = [-1, 1].map(sd => {
      const sh = new THREE.Group();
      sh.position.set(sd * 0.188, 0.35, 0);
      torso.add(sh);
      const slMat = cfg.coat ? toonMat(THREE, 0xf4f8fd) : topM;
      addMesh(THREE, sh, new THREE.CapsuleGeometry(0.060, 0.08, 6, 12), slMat, 0, -0.055, 0);
      addMesh(THREE, sh, new THREE.CylinderGeometry(0.058, 0.062, 0.02, 12), trimM, 0, -0.11, 0);
      addMesh(THREE, sh, new THREE.CapsuleGeometry(0.044, 0.12, 6, 12), cfg.coat ? slMat : skinM, 0, -0.15, 0);
      const el = new THREE.Group();
      el.position.set(0, -0.22, 0);
      sh.add(el);
      addMesh(THREE, el, new THREE.CapsuleGeometry(0.040, 0.12, 6, 12), cfg.coat ? slMat : skinM, 0, -0.07, 0);
      const hand = buildChibiHand(THREE, gloveM, sd);
      hand.position.set(0, -0.155, 0.008);
      el.add(hand);
      return { sh, el, hand, sd };
    });

    // Neck & Higher-Fidelity Sculpted Chibi-Anime Head (with Ears & Jaw Contour!)
    const neck = new THREE.Group();
    neck.position.set(0, 0.40, 0);
    torso.add(neck);
    addMesh(THREE, neck, new THREE.CylinderGeometry(0.056, 0.066, 0.08, 12), skinM, 0, 0.03, 0);

    const head = new THREE.Group();
    head.position.set(0, 0.235, 0);
    neck.add(head);

    const face = createAnimeFace(THREE, {
      skin: cfg.skinHex || '#e5b18c',
      eyeColor: cfg.eyeColor || '#321f16',
      eyeHi: cfg.eyeHi || '#68432e',
      mask: cfg.mask,
      maskColor: cfg.maskColor,
      stubble: cfg.stubble,
      thickBrow: cfg.thickBrow,
      browColor: cfg.browColor,
      maleStyle: cfg.maleStyle,
      initMood: cfg.initMood || 'focused'
    });
    const headGeo = new THREE.SphereGeometry(0.225, 32, 24);
    const headMesh = addMesh(THREE, head, headGeo, toonMat(THREE, 0xffffff, { map: face.tex }));
    headMesh.rotation.y = -Math.PI / 2;
    headMesh.scale.set(1.02, 1.04, 0.96);
    addOutline(THREE, headMesh, 1.036, 0x152033);

    // Cute sculpted chibi ears (when not covered by hijab)
    if (!cfg.hijab) {
      for (const sd of [-1, 1]) {
        const ear = addMesh(THREE, head, new THREE.SphereGeometry(0.044, 12, 10), skinM, sd * 0.225, -0.02, -0.01);
        ear.scale.set(0.58, 1.0, 0.78);
      }
    }

    // Headgear / Layered Anime Hair
    if (cfg.hijab) {
      const hijM = toonMat(THREE, cfg.hijabColor || 0x2ba89f);
      const hijD = toonMat(THREE, 0x1f827c);
      // Inner under-cap (ciput) framing forehead cleanly
      const ciput = addMesh(THREE, head, new THREE.SphereGeometry(0.232, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), hijD, 0, 0.02, -0.01);
      // Outer smooth layered hijab hood
      const wrap = addMesh(THREE, head, new THREE.SphereGeometry(0.245, 28, 20), hijM, 0, 0.015, -0.032);
      wrap.scale.set(1.06, 1.06, 1.02);
      addOutline(THREE, wrap, 1.035, 0x103538);
      // Chin/neck wrap & layered chest shawl folds (matching 2D Bidan!)
      addMesh(THREE, head, new THREE.TorusGeometry(0.185, 0.045, 10, 24), hijM, 0, -0.14, 0.015).rotation.x = Math.PI * 0.45;
      const shawl = addMesh(THREE, head, new THREE.CylinderGeometry(0.18, 0.255, 0.19, 20), hijM, 0, -0.23, 0.01);
      shawl.scale.set(1.02, 1.0, 0.94);
      addOutline(THREE, shawl, 1.03, 0x103538);
    } else if (cfg.scrubCap) {
      // Dokter Jaga: Textured dark-grey EM scrub cap + front cuff band + sideburn tufts + back knot!
      const capM = toonMat(THREE, 0x455364);
      const capBandM = toonMat(THREE, 0x354252);
      const cap = addMesh(THREE, head, new THREE.SphereGeometry(0.242, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.54), capM, 0, 0.055, -0.01);
      cap.scale.set(1.02, 0.96, 1.02);
      addOutline(THREE, cap, 1.035, 0x121924);
      // Folded sweatband cuff
      const band = addMesh(THREE, head, new THREE.CylinderGeometry(0.236, 0.238, 0.058, 26), capBandM, 0, 0.075, -0.01);
      addOutline(THREE, band, 1.03, 0x121924);
      // Little dark hair sideburns & back hair peeking cleanly under the scrub cap (matches 2D Alrein sprite!)
      const backH = addMesh(THREE, head, new THREE.SphereGeometry(0.228, 20, 14), hairM, 0, -0.02, -0.055);
      backH.scale.set(1.0, 0.92, 0.92);
      for (const sd of [-1, 1]) {
        const sb = addMesh(THREE, head, new THREE.CapsuleGeometry(0.026, 0.075, 6, 8), hairM, sd * 0.205, -0.01, 0.055);
        sb.rotation.z = sd * 0.08;
      }
      // Subtle cap tie knot at back
      addMesh(THREE, head, new THREE.SphereGeometry(0.036, 10, 8), capBandM, 0, 0.03, -0.25);
    } else {
      // Sculpted layered anime hair (Perawat or Konsulen Obsgyn)
      const backHair = addMesh(THREE, head, new THREE.SphereGeometry(0.242, 26, 18), hairM, 0, 0.035, -0.045);
      backHair.scale.set(1.04, 1.04, 0.98);
      addOutline(THREE, backHair, 1.035, 0x121822);
      // Curved side hair locks
      for (const sd of [-1, 1]) {
        const sl = addMesh(THREE, head, new THREE.CapsuleGeometry(0.052, 0.13, 6, 12), hairM, sd * 0.20, -0.03, 0.035);
        sl.rotation.z = sd * 0.16;
      }
      // Sculpted swept front bangs
      const bangSpecs = cfg.maleStyle
        ? [[-0.10, 0.155, 0.28], [-0.02, 0.17, 0.08], [0.08, 0.16, -0.24]]
        : [[-0.11, 0.15, 0.34], [-0.03, 0.165, 0.15], [0.06, 0.16, -0.18], [0.13, 0.14, -0.35]];
      for (const [bx, by, rot] of bangSpecs) {
        const bg = addMesh(THREE, head, new THREE.SphereGeometry(0.078, 14, 10), hairM, bx, by, 0.152);
        bg.scale.set(0.92, 0.56, 0.65);
        bg.rotation.z = rot;
      }
      if (cfg.bun) {
        const bun = addMesh(THREE, head, new THREE.SphereGeometry(0.102, 16, 12), hairM, 0, 0.06, -0.255);
        addOutline(THREE, bun, 1.04, 0x111722);
        addMesh(THREE, head, new THREE.TorusGeometry(0.072, 0.014, 8, 16), toonMat(THREE, 0x4ca8e0), 0, 0.06, -0.20);
      }
    }

    // Crisp Rectangular Eyeglasses with Ear-Stems (matching 2D Dokter Jaga & Konsulen!)
    if (cfg.glasses) {
      const frM = stdMat(THREE, 0x141a24, 0.28, 0.65);
      const lensM = new THREE.MeshStandardMaterial({ color: 0xcceeff, transparent: true, opacity: 0.26, roughness: 0.08 });
      const gGrp = new THREE.Group();
      gGrp.position.set(0, -0.002, 0.214);
      head.add(gGrp);
      for (const sd of [-1, 1]) {
        // Rectangular rounded frame built cleanly from scaled torus + corner accent
        const rx = sd * 0.074;
        addMesh(THREE, gGrp, new THREE.BoxGeometry(0.106, 0.011, 0.012), frM, rx, 0.036, 0, false);
        addMesh(THREE, gGrp, new THREE.BoxGeometry(0.106, 0.010, 0.012), frM, rx, -0.034, 0, false);
        addMesh(THREE, gGrp, new THREE.BoxGeometry(0.011, 0.078, 0.012), frM, rx - 0.050, 0.001, 0, false);
        addMesh(THREE, gGrp, new THREE.BoxGeometry(0.011, 0.078, 0.012), frM, rx + 0.050, 0.001, 0, false);
        addMesh(THREE, gGrp, new THREE.PlaneGeometry(0.092, 0.062), lensM, rx, 0.001, 0.002, false);
        // Temple arm extending back to ear!
        addMesh(THREE, gGrp, new THREE.BoxGeometry(0.010, 0.010, 0.21), frM, sd * 0.132, 0.016, -0.105, false);
      }
      // Nose bridge
      addMesh(THREE, gGrp, new THREE.BoxGeometry(0.044, 0.011, 0.012), frM, 0, 0.012, 0.004, false);
    }

    // Optional 3D Bivalve Speculum held in Dokter Jaga's hand during Lithotomy Inspekulo!
    const specTool = new THREE.Group();
    specTool.visible = false;
    const specChrome = stdMat(THREE, 0xd8e6f4, 0.16, 0.88);
    // Upper & lower bivalve blades + handle
    addMesh(THREE, specTool, new THREE.BoxGeometry(0.042, 0.014, 0.16), specChrome, 0, 0.028, -0.07, false).rotation.x = 0.15;
    addMesh(THREE, specTool, new THREE.BoxGeometry(0.042, 0.014, 0.16), specChrome, 0, -0.022, -0.07, false).rotation.x = -0.12;
    addMesh(THREE, specTool, new THREE.BoxGeometry(0.022, 0.11, 0.018), specChrome, 0, -0.07, 0.01, false);
    arms[1].hand.add(specTool);
    specTool.position.set(0, -0.05, 0.05);

    return { root, torso, neck, head, arms, legs, face, specTool };
  }

  /* ---------- Higher-Fidelity Chibi-Anime Obstetric Patient (With Lithotomy Rig!) ---------- */
  function buildPatientChibi(THREE) {
    const P = new THREE.Group();
    const skinMat  = toonMat(THREE, 0xe8b694);
    const gownMat  = toonMat(THREE, 0x8cc9f0);
    const gownTrim = toonMat(THREE, 0x5ea6d8);
    const hairMat  = toonMat(THREE, 0x4e2f20);
    const hairHi   = toonMat(THREE, 0x6b432f);
    const sockMat  = toonMat(THREE, 0xeef4fa);

    const torso = new THREE.Group();
    torso.position.set(-0.22, 0.16, 0);
    P.add(torso);

    const chest = addMesh(THREE, torso, new THREE.CapsuleGeometry(0.162, 0.34, 10, 18), gownMat, -0.14, 0.03, 0);
    chest.rotation.z = Math.PI / 2;
    chest.scale.set(0.86, 1, 1.24);
    const fundusDome = addMesh(THREE, torso, new THREE.SphereGeometry(0.188, 24, 18), gownMat, 0.12, 0.085, 0);
    fundusDome.scale.set(1.16, 0.78, 1.08);
    const collar = addMesh(THREE, torso, new THREE.TorusGeometry(0.122, 0.016, 8, 24), gownTrim, -0.35, 0.06, 0);
    collar.rotation.y = Math.PI / 2;

    const neck = new THREE.Group();
    neck.position.set(-0.37, 0.07, 0);
    torso.add(neck);
    addMesh(THREE, neck, new THREE.CylinderGeometry(0.056, 0.064, 0.10, 14), skinMat, -0.04, 0.01, 0).rotation.z = Math.PI / 2;

    const headPivot = new THREE.Group();
    headPivot.position.set(-0.22, 0.13, 0);
    headPivot.rotation.set(-0.62, Math.PI * 0.42, 0, 'YXZ');
    neck.add(headPivot);

    const face = createAnimeFace(THREE, {
      skin: '#e8b694',
      eyeColor: '#5c3322',
      eyeHi: '#a46444',
      browColor: '#3a2218',
      initMood: 'anxious'
    });
    const headMesh = addMesh(THREE, headPivot, new THREE.SphereGeometry(0.228, 32, 24), toonMat(THREE, 0xffffff, { map: face.tex }));
    headMesh.rotation.y = -Math.PI / 2;
    headMesh.scale.set(1.0, 1.05, 0.96);
    addOutline(THREE, headMesh, 1.038, 0x1a2233);

    // Cute ears
    for (const sd of [-1, 1]) {
      const ear = addMesh(THREE, headPivot, new THREE.SphereGeometry(0.042, 12, 10), skinMat, sd * 0.222, -0.02, -0.01);
      ear.scale.set(0.55, 1.0, 0.78);
    }

    // Layered multi-strand chestnut bob hair (closer to 2D patient sprite!)
    const hairBack = addMesh(THREE, headPivot, new THREE.SphereGeometry(0.248, 26, 18), hairMat, 0, 0.03, -0.055);
    hairBack.scale.set(1.07, 1.04, 0.95);
    addOutline(THREE, hairBack, 1.032, 0x1d110e);
    // Glossy anime hair highlight arc
    const hiArc = addMesh(THREE, headPivot, new THREE.TorusGeometry(0.18, 0.016, 6, 20, Math.PI * 0.65), hairHi, 0, 0.14, 0.04, false);
    hiArc.rotation.set(0.35, 0, Math.PI * 0.18);
    for (const sd of [-1, 1]) {
      const lock = addMesh(THREE, headPivot, new THREE.CapsuleGeometry(0.062, 0.26, 6, 12), hairMat, sd * 0.208, -0.08, -0.01);
      lock.rotation.z = sd * 0.17;
      addOutline(THREE, lock, 1.04, 0x1d110e);
      // Forward cheek-framing wispy strand
      const wisp = addMesh(THREE, headPivot, new THREE.CapsuleGeometry(0.028, 0.16, 5, 10), hairMat, sd * 0.185, -0.05, 0.085, false);
      wisp.rotation.z = sd * 0.10;
    }
    for (const [bx, by, rot] of [[-0.11, 0.145, 0.34], [-0.03, 0.165, 0.14], [0.06, 0.16, -0.16], [0.13, 0.14, -0.32]]) {
      const bang = addMesh(THREE, headPivot, new THREE.SphereGeometry(0.080, 14, 10), hairMat, bx, by, 0.148);
      bang.scale.set(0.95, 0.56, 0.64);
      bang.rotation.z = rot;
    }

    // 3D Sweat drops
    const sweatGrp = new THREE.Group();
    const swM = stdMat(THREE, 0xa8ecff, 0.15, 0.1, { transparent: true, opacity: 0.85 });
    const swDrops = [
      addMesh(THREE, sweatGrp, new THREE.SphereGeometry(0.018, 10, 8), swM, 0.14, 0.12, 0.19, false),
      addMesh(THREE, sweatGrp, new THREE.SphereGeometry(0.014, 10, 8), swM, -0.15, 0.09, 0.19, false)
    ];
    headPivot.add(sweatGrp);

    // 3D NRM Oxygen Mask + Reservoir Bag
    const o2MaskGrp = new THREE.Group();
    o2MaskGrp.visible = false;
    const maskCone = addMesh(THREE, o2MaskGrp, new THREE.ConeGeometry(0.072, 0.088, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x9cf0ee, transparent: true, opacity: 0.52, roughness: 0.15, side: THREE.DoubleSide }),
      0, -0.065, 0.228, false);
    maskCone.rotation.x = Math.PI / 2;
    addMesh(THREE, o2MaskGrp, new THREE.TorusGeometry(0.222, 0.008, 6, 28), toonMat(THREE, 0x38b89a), 0, -0.055, 0.01, false).rotation.x = Math.PI / 2;
    const o2Bag = addMesh(THREE, o2MaskGrp, new THREE.SphereGeometry(0.065, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xc2f6f4, transparent: true, opacity: 0.42, roughness: 0.2 }),
      0, -0.175, 0.268, false);
    o2Bag.scale.set(0.85, 1.35, 0.55);
    headPivot.add(o2MaskGrp);

    // Articulated Patient Arms + Detailed Chibi Hands
    const arms = [1, -1].map(sd => {
      const sh = new THREE.Group();
      sh.position.set(-0.26, 0.04, sd * 0.23);
      torso.add(sh);
      addMesh(THREE, sh, new THREE.CapsuleGeometry(0.060, 0.08, 6, 12), gownMat, 0.04, 0, 0).rotation.z = Math.PI / 2;
      addMesh(THREE, sh, new THREE.CapsuleGeometry(0.042, 0.22, 6, 12), skinMat, 0.14, 0, 0).rotation.z = Math.PI / 2;
      const el = new THREE.Group();
      el.position.set(0.26, 0, 0);
      sh.add(el);
      addMesh(THREE, el, new THREE.CapsuleGeometry(0.036, 0.20, 6, 12), skinMat, 0.11, 0, 0).rotation.z = Math.PI / 2;
      const hand = buildChibiHand(THREE, skinMat, sd);
      hand.rotation.z = Math.PI / 2;
      hand.position.set(0.21, 0, 0);
      el.add(hand);
      const ivHub = addMesh(THREE, el, new THREE.BoxGeometry(0.045, 0.016, 0.028), toonMat(THREE, 0x58bef5), 0.14, 0.04, 0, false);
      ivHub.visible = false;
      return { sh, el, ivHub, sd };
    });

    // Articulated Patient Legs (Full Hip Flexion + Abduction for REAL Lithotomy Position!)
    const legs = [1, -1].map(sd => {
      const hip = new THREE.Group();
      hip.position.set(0.18, 0.13, sd * 0.13);
      P.add(hip);
      addMesh(THREE, hip, new THREE.CapsuleGeometry(0.074, 0.34, 8, 14), gownMat, 0.19, 0, 0).rotation.z = Math.PI / 2;
      const kn = new THREE.Group();
      kn.position.set(0.38, 0, 0);
      hip.add(kn);
      addMesh(THREE, kn, new THREE.CapsuleGeometry(0.052, 0.34, 8, 14), skinMat, 0.19, 0, 0).rotation.z = Math.PI / 2;
      const ft = addMesh(THREE, kn, new THREE.CapsuleGeometry(0.044, 0.13, 6, 10), sockMat, 0.40, 0.03, 0);
      ft.rotation.z = 0.2;

      const nasgM = toonMat(THREE, 0x2677b8);
      const nasgThigh = addMesh(THREE, hip, new THREE.CylinderGeometry(0.088, 0.084, 0.32, 14), nasgM, 0.20, 0, 0);
      nasgThigh.rotation.z = Math.PI / 2; nasgThigh.visible = false;
      const nasgCalf = addMesh(THREE, kn, new THREE.CylinderGeometry(0.068, 0.060, 0.30, 14), nasgM, 0.19, 0, 0);
      nasgCalf.rotation.z = Math.PI / 2; nasgCalf.visible = false;

      return { hip, kn, nasgThigh, nasgCalf, sd };
    });

    const nasgPelvis = addMesh(THREE, torso, new THREE.CylinderGeometry(0.195, 0.20, 0.26, 18), toonMat(THREE, 0x1d649e), 0.24, 0.03, 0);
    nasgPelvis.rotation.z = Math.PI / 2; nasgPelvis.scale.set(0.9, 1, 1.24); nasgPelvis.visible = false;

    // Standard hospital sheet (fades/folds back in Lithotomy mode so stirrups & sterile drape show cleanly!)
    const blanket = addMesh(THREE, P, new THREE.BoxGeometry(0.76, 0.16, 0.66), toonMat(THREE, 0xc9dff5), 0.56, 0.14, 0);
    blanket.scale.set(1, 0.85, 1);

    // Sterile Teal Surgical Lithotomy Drape (covers thighs/knees modestly & clinically during Inspekulo/KBI!)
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

  /* ---------- Build Complete 3D Convertible Obstetric Suite ---------- */
  function buildScene(THREE, canvas) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c1929);
    scene.fog = new THREE.Fog(0x0c1929, 7.8, 16.0);

    camera = new THREE.PerspectiveCamera(36, 16 / 10, 0.1, 30);

    const hemi = new THREE.HemisphereLight(0xdcebff, 0x2a405c, 1.08);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff7ec, 1.25);
    key.position.set(2.4, 4.8, 3.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 0.5, far: 12 });
    key.shadow.bias = -0.0005;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x6bb8ff, 0.55);
    rim.position.set(-3.0, 2.5, -2.0);
    scene.add(rim);

    const spot = new THREE.PointLight(0xeef8ff, 0.9, 6.5);
    spot.position.set(0, 2.45, 0.2);
    scene.add(spot);

    // Perineal exam spotlight (brightens cleanly during Lithotomy Inspekulo!)
    const examSpot = new THREE.PointLight(0xfff5d6, 0, 3.8);
    examSpot.position.set(1.15, 1.55, 0.25);
    scene.add(examSpot);

    /* 1. RSCM IGD Resuscitation Room */
    const floorCv = document.createElement('canvas');
    floorCv.width = 256; floorCv.height = 256;
    const fctx = floorCv.getContext('2d');
    fctx.fillStyle = '#1b2d42'; fctx.fillRect(0, 0, 256, 256);
    fctx.strokeStyle = '#263e59'; fctx.lineWidth = 3;
    fctx.strokeRect(2, 2, 124, 124); fctx.strokeRect(130, 2, 124, 124);
    fctx.strokeRect(2, 130, 124, 124); fctx.strokeRect(130, 130, 124, 124);
    const floorTex = new THREE.CanvasTexture(floorCv);
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(8, 6);
    const floor = addMesh(THREE, scene, new THREE.PlaneGeometry(12, 9), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78 }), 0, 0, 0, false);
    floor.rotation.x = -Math.PI / 2;

    addMesh(THREE, scene, new THREE.BoxGeometry(12, 3.6, 0.14), toonMat(THREE, 0x1e344d), 0, 1.8, -2.15, false);
    addMesh(THREE, scene, new THREE.BoxGeometry(12, 1.05, 0.16), toonMat(THREE, 0x264363), 0, 0.52, -2.12, false);
    addMesh(THREE, scene, new THREE.BoxGeometry(12, 0.06, 0.18), toonMat(THREE, 0x456b94), 0, 1.06, -2.10, false);
    addMesh(THREE, scene, new THREE.BoxGeometry(1.75, 0.44, 0.04), new THREE.MeshBasicMaterial({ map: createSignTexture(THREE) }), -1.65, 2.02, -2.05, false);

    // Wall Gas Outlets
    const gasBox = new THREE.Group();
    gasBox.position.set(-0.65, 1.48, -2.04);
    scene.add(gasBox);
    addMesh(THREE, gasBox, new THREE.BoxGeometry(0.68, 0.22, 0.06), stdMat(THREE, 0x2b3e54, 0.5), 0, 0, 0, false);
    addMesh(THREE, gasBox, new THREE.BoxGeometry(0.11, 0.11, 0.07), toonMat(THREE, 0x32c873), -0.20, 0, 0.01, false);
    addMesh(THREE, gasBox, new THREE.BoxGeometry(0.11, 0.11, 0.07), toonMat(THREE, 0xf0b83a), 0, 0, 0.01, false);
    addMesh(THREE, gasBox, new THREE.BoxGeometry(0.11, 0.11, 0.07), toonMat(THREE, 0xe84d58), 0.20, 0, 0.01, false);

    // Wall Hemodynamic Monitor
    const wallMon = createWallMonitorCanvas(THREE);
    const monGrp = new THREE.Group();
    monGrp.position.set(0.55, 1.88, -2.0);
    scene.add(monGrp);
    addMesh(THREE, monGrp, new THREE.BoxGeometry(1.32, 0.80, 0.09), stdMat(THREE, 0x182536, 0.4, 0.4), 0, 0, 0);
    addMesh(THREE, monGrp, new THREE.PlaneGeometry(1.20, 0.70), new THREE.MeshBasicMaterial({ map: wallMon.tex }), 0, 0, 0.048, false);

    // Crash Cart
    const cart = new THREE.Group();
    cart.position.set(-2.35, 0, -1.35);
    scene.add(cart);
    addMesh(THREE, cart, new THREE.BoxGeometry(0.84, 0.92, 0.56), toonMat(THREE, 0xa82a36), 0, 0.52, 0);
    addMesh(THREE, cart, new THREE.BoxGeometry(0.88, 0.06, 0.60), stdMat(THREE, 0xd8e2ec, 0.3, 0.3), 0, 1.0, 0);
    for (const dy of [0.24, 0.44, 0.64, 0.82]) {
      addMesh(THREE, cart, new THREE.BoxGeometry(0.74, 0.13, 0.03), toonMat(THREE, 0xc23845), 0, dy, 0.285);
      addMesh(THREE, cart, new THREE.BoxGeometry(0.24, 0.025, 0.04), stdMat(THREE, 0xd8e2ec, 0.3, 0.7), 0, dy, 0.30);
    }

    // Overhead Lamp
    addMesh(THREE, scene, new THREE.CylinderGeometry(0.03, 0.03, 0.55, 10), stdMat(THREE, 0x7e94ad, 0.3, 0.7), 0, 2.95, 0, false);
    addMesh(THREE, scene, new THREE.CylinderGeometry(0.28, 0.36, 0.12, 20), stdMat(THREE, 0x3b526b, 0.4, 0.5), 0, 2.65, 0, false);
    addMesh(THREE, scene, new THREE.CircleGeometry(0.32, 20), new THREE.MeshBasicMaterial({ color: 0xeaf8ff }), 0, 2.585, 0, false).rotation.x = Math.PI / 2;

    /* 2. Convertible Obstetric / Lithotomy Resuscitation Bed! */
    const bed = new THREE.Group();
    scene.add(bed);
    const frameM = stdMat(THREE, 0x2e4359, 0.45, 0.45);
    const chromeM = stdMat(THREE, 0xc4d4e4, 0.20, 0.78);
    const mattM = toonMat(THREE, 0xe8f0f8);

    // Main Bed Frame & Mattress (head + pelvic section)
    addMesh(THREE, bed, new THREE.BoxGeometry(1.62, 0.10, 1.04), frameM, -0.32, 0.46, 0);
    addMesh(THREE, bed, new THREE.BoxGeometry(1.56, 0.18, 0.98), mattM, -0.30, 0.60, 0);
    // Retractable / Hinged Foot Section (drops down cleanly when Bed converts to Lithotomy!)
    const bedFoot = new THREE.Group();
    bedFoot.position.set(0.49, 0.52, 0);
    bed.add(bedFoot);
    addMesh(THREE, bedFoot, new THREE.BoxGeometry(0.64, 0.10, 1.04), frameM, 0.32, -0.06, 0);
    addMesh(THREE, bedFoot, new THREE.BoxGeometry(0.60, 0.18, 0.98), mattM, 0.30, 0.08, 0);
    addMesh(THREE, bedFoot, new THREE.BoxGeometry(0.08, 0.36, 1.06), toonMat(THREE, 0x3d5c82), 0.64, 0.14, 0);

    // 4 Wheeled Legs & Headboard
    for (const lx of [-0.95, 0.42]) {
      for (const lz of [-0.42, 0.42]) {
        addMesh(THREE, bed, new THREE.CylinderGeometry(0.04, 0.04, 0.40, 10), chromeM, lx, 0.24, lz);
        addMesh(THREE, bed, new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12), stdMat(THREE, 0x1b2430, 0.6), lx, 0.06, lz).rotation.x = Math.PI / 2;
      }
    }
    addMesh(THREE, bed, new THREE.BoxGeometry(0.09, 0.56, 1.06), toonMat(THREE, 0x3d5c82), -1.14, 0.76, 0);
    const pillow = addMesh(THREE, bed, new THREE.BoxGeometry(0.46, 0.14, 0.64), toonMat(THREE, 0xf6f9fc), -0.78, 0.75, 0);
    pillow.rotation.z = -0.14;

    // Far safety rail + near Foley rail
    addMesh(THREE, bed, new THREE.CylinderGeometry(0.016, 0.016, 1.38, 10), chromeM, -0.18, 0.94, -0.52).rotation.z = Math.PI / 2;
    for (const rx of [-0.74, -0.32, 0.10, 0.40]) {
      addMesh(THREE, bed, new THREE.CylinderGeometry(0.014, 0.014, 0.34, 8), chromeM, rx, 0.76, -0.52);
    }
    addMesh(THREE, bed, new THREE.CylinderGeometry(0.015, 0.015, 1.12, 10), chromeM, -0.06, 0.58, 0.52).rotation.z = Math.PI / 2;

    // Deployable Chrome Lithotomy Stirrups (Knee Crutches on BOTH sides of pelvic edge!)
    const stirrups = [1, -1].map(sd => {
      const piv = new THREE.Group();
      piv.position.set(0.46, 0.54, sd * 0.54);
      bed.add(piv);
      // Mounting clamp
      addMesh(THREE, piv, new THREE.BoxGeometry(0.08, 0.08, 0.08), frameM, 0, 0, 0);
      // Upright curved chrome stirrup pole
      addMesh(THREE, piv, new THREE.CylinderGeometry(0.016, 0.016, 0.52, 10), chromeM, 0.10, 0.25, sd * 0.04).rotation.z = -0.22;
      // Padded ergonomic knee/calf cradle (dark navy pad)
      const cradle = addMesh(THREE, piv, new THREE.CylinderGeometry(0.085, 0.085, 0.24, 14, 1, true, 0, Math.PI), toonMat(THREE, 0x1e3550, { side: THREE.DoubleSide }), 0.18, 0.52, sd * 0.04);
      cradle.rotation.set(Math.PI / 2, 0, Math.PI / 2);
      piv.rotation.x = sd * 1.48; // Stowed neatly folded down when not in Lithotomy!
      return { piv, sd };
    });

    // Rolling Obstetric Exam Stool at foot of bed (slides in for Dokter Jaga during Lithotomy!)
    const stool = new THREE.Group();
    stool.position.set(1.22, 0, 0.02);
    stool.visible = false;
    scene.add(stool);
    addMesh(THREE, stool, new THREE.CylinderGeometry(0.18, 0.18, 0.06, 18), toonMat(THREE, 0x26384d), 0, 0.42, 0);
    addMesh(THREE, stool, new THREE.CylinderGeometry(0.024, 0.024, 0.34, 10), chromeM, 0, 0.23, 0);
    addMesh(THREE, stool, new THREE.CylinderGeometry(0.20, 0.22, 0.04, 16), frameM, 0, 0.05, 0);

    // White & Blue Quilted Underpad right under Patient's Hips (matching 2D reference!) + dynamic blood stain!
    const underpad = addMesh(THREE, bed, new THREE.BoxGeometry(0.68, 0.018, 0.78), toonMat(THREE, 0x629ed1), 0.10, 0.695, 0, false);
    addMesh(THREE, bed, new THREE.BoxGeometry(0.62, 0.021, 0.72), toonMat(THREE, 0xf2f7fc), 0.10, 0.696, 0, false);
    const sheetStain = addMesh(THREE, bed, new THREE.CircleGeometry(0.22, 20),
      new THREE.MeshBasicMaterial({ color: 0x99121e, transparent: true, opacity: 0.80 }), 0.24, 0.708, 0.05, false);
    sheetStain.rotation.x = -Math.PI / 2;

    /* 3. Chibi-Anime Patient */
    const patient = buildPatientChibi(THREE);
    patient.P.position.set(0.02, 0.69, 0);
    bed.add(patient.P);

    /* 4. Live 3D Bedside Interventions */
    const o2Curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.85, 1.48, -2.0),
      new THREE.Vector3(-0.98, 1.15, -1.2),
      new THREE.Vector3(-0.94, 0.92, -0.35),
      new THREE.Vector3(-0.76, 0.94, 0.08)
    ]);
    const o2Tube = addMesh(THREE, scene, new THREE.TubeGeometry(o2Curve, 22, 0.011, 8, false), toonMat(THREE, 0x35cf7c), 0, 0, 0, false);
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
      ivPole.add(grp);
      grp.visible = false;
      return { grp, drop };
    };
    const bagCryst = makeIvBag(0x6ec9ff, -0.20);
    const bagPrc   = makeIvBag(0xc91e2e,  0.00);
    const bagFfp   = makeIvBag(0xf2be42,  0.20);

    const ivTube1 = addMesh(THREE, scene, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.42, 1.50, -0.78),
      new THREE.Vector3(-1.05, 1.08, -0.48),
      new THREE.Vector3(-0.32, 0.88, -0.30)
    ]), 18, 0.008, 6, false), toonMat(THREE, 0x82d0ff), 0, 0, 0, false);
    const ivTube2 = addMesh(THREE, scene, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.22, 1.50, -0.78),
      new THREE.Vector3(-0.82, 1.12, 0.24),
      new THREE.Vector3(-0.22, 0.88, 0.34)
    ]), 18, 0.008, 6, false), toonMat(THREE, 0xff8c94), 0, 0, 0, false);
    ivTube1.visible = false; ivTube2.visible = false;

    const foleyGrp = new THREE.Group();
    foleyGrp.visible = false;
    scene.add(foleyGrp);
    addMesh(THREE, foleyGrp, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.22, 0.72, 0.14),
      new THREE.Vector3(0.24, 0.70, 0.48),
      new THREE.Vector3(0.26, 0.56, 0.56)
    ]), 14, 0.008, 6, false), toonMat(THREE, 0xf2d463), 0, 0, 0, false);
    addMesh(THREE, foleyGrp, new THREE.BoxGeometry(0.18, 0.24, 0.045),
      new THREE.MeshStandardMaterial({ color: 0xe0f0fa, transparent: true, opacity: 0.38, roughness: 0.15 }), 0.26, 0.42, 0.56);
    const urineFill = addMesh(THREE, foleyGrp, new THREE.BoxGeometry(0.155, 0.14, 0.036), toonMat(THREE, 0xecc134), 0.26, 0.37, 0.56, false);

    // 3D Calibrated Under-Buttocks Drape Pouch (moves cleanly to perineal center in Lithotomy!)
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
    massageRings.position.set(-0.08, 0.96, 0.02);
    massageRings.visible = false;
    scene.add(massageRings);
    const mRing1 = addMesh(THREE, massageRings, new THREE.TorusGeometry(0.14, 0.012, 8, 28), new THREE.MeshBasicMaterial({ color: 0x46dc8e, transparent: true, opacity: 0.85 }), 0, 0, 0, false);
    mRing1.rotation.x = Math.PI / 2;
    const mRing2 = addMesh(THREE, massageRings, new THREE.TorusGeometry(0.22, 0.009, 8, 28), new THREE.MeshBasicMaterial({ color: 0x46dc8e, transparent: true, opacity: 0.55 }), 0, 0.01, 0, false);
    mRing2.rotation.x = Math.PI / 2;

    const aortaRing = addMesh(THREE, scene, new THREE.TorusGeometry(0.13, 0.015, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xff5a64, transparent: true, opacity: 0.9 }), -0.18, 0.96, 0.02, false);
    aortaRing.rotation.x = Math.PI / 2; aortaRing.visible = false;

    const warmSparks = new THREE.Group();
    warmSparks.visible = false;
    scene.add(warmSparks);
    const sparkMeshes = [];
    for (let i = 0; i < 6; i++) {
      sparkMeshes.push(addMesh(THREE, warmSparks, new THREE.OctahedronGeometry(0.022, 0), new THREE.MeshBasicMaterial({ color: 0xffe07a }), -0.2 + i * 0.22, 1.05, (i % 2 ? 0.18 : -0.18), false));
    }

    const ubtGrp = new THREE.Group();
    ubtGrp.visible = false;
    scene.add(ubtGrp);
    addMesh(THREE, ubtGrp, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.45, 0.72, 0.02),
      new THREE.Vector3(0.85, 0.70, 0.25),
      new THREE.Vector3(1.12, 0.65, 0.36)
    ]), 14, 0.009, 6, false), toonMat(THREE, 0x46dc8e), 0, 0, 0, false);
    addMesh(THREE, ubtGrp, new THREE.SphereGeometry(0.055, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0x6ef0b4, transparent: true, opacity: 0.75, roughness: 0.2 }), 1.12, 0.56, 0.36, false);

    /* 5. 4 Higher-Fidelity Chibi-Anime Staff (Matching 2D Reference!) */
    const doc = buildStaffChibi(THREE, {
      topColor: 0x434d5b, trimColor: 0x303844, pantColor: 0x333c48,
      shoeColor: 0x303844, skinHex: '#e2aa82', hairColor: 0x1b1514,
      scrubCap: true, glasses: true, stubble: true, thickBrow: true, maleStyle: true, steth: true,
      initMood: 'focused'
    });
    doc.root.position.set(-0.76, 0, 1.04);
    doc.root.rotation.y = Math.PI * 0.85;
    scene.add(doc.root);

    const midwife = buildStaffChibi(THREE, {
      topColor: 0x26958e, trimColor: 0x1b746f, pantColor: 0x1f827c,
      hijab: true, hijabColor: 0x35b3ab, mask: true, maskColor: 0xc5f5f2,
      skinHex: '#e8ba98', initMood: 'focused'
    });
    midwife.root.position.set(0.62, 0, 1.08);
    midwife.root.rotation.y = -Math.PI * 0.82;
    scene.add(midwife.root);

    const nurse = buildStaffChibi(THREE, {
      topColor: 0x233f6b, trimColor: 0x192e52, pantColor: 0x1c3459,
      hairColor: 0x241916, bun: true, mask: true, maskColor: 0xc5e6fa,
      skinHex: '#e4b390', initMood: 'focused'
    });
    nurse.root.position.set(-0.56, 0, -0.96);
    nurse.root.rotation.y = 0.25;
    scene.add(nurse.root);

    const obgyn = buildStaffChibi(THREE, {
      topColor: 0x4578a8, pantColor: 0x233042, coat: true,
      hairColor: 0x8e98a6, browColor: 0x565e6a, maleStyle: true,
      glasses: true, steth: true, gloveColor: 0xe3b18c,
      skinHex: '#dfab86', initMood: 'calm'
    });
    obgyn.root.position.set(3.2, 0, 0.35);
    obgyn.root.rotation.y = -Math.PI * 0.62;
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

  /* ---------- Main 3D Animation Loop ---------- */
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

    /* 1. Camera Orbit Interpolation */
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

    /* 2. Live Wall Monitor */
    refs.wallMon.update(dt, S);

    /* 3. Smooth Lithotomy / KBI Bed Conversion Animation! */
    const inLitho = camState.forceLitho || camState.preset === 'litho';
    const inKbi   = camState.forceKbi   || camState.preset === 'kbi' || !!S.kbiOn;
    const wantLitho = (inLitho || inKbi) ? 1 : 0;
    lithoBlend += (wantLitho - lithoBlend) * ease;

    // Retract/drop bed foot section & swing chrome lithotomy stirrups upward!
    refs.bedFoot.rotation.z = -lithoBlend * 1.42;
    refs.bedFoot.position.y = 0.52 - lithoBlend * 0.14;
    refs.stirrups.forEach(st => {
      st.piv.rotation.x = st.sd * (1.48 * (1 - lithoBlend));
    });
    refs.examSpot.intensity = lithoBlend * 1.6;
    refs.stool.visible = inLitho && lithoBlend > 0.35;

    // Slide calibrated drape right under perineal edge when in Lithotomy!
    const tgtDrapeX = 0.68 - lithoBlend * 0.12;
    const tgtDrapeZ = 0.54 * (1 - lithoBlend);
    refs.drapeGrp.position.x += (tgtDrapeX - refs.drapeGrp.position.x) * ease;
    refs.drapeGrp.position.z += (tgtDrapeZ - refs.drapeGrp.position.z) * ease;

    /* 4. Animate Chibi-Anime Patient */
    const P = refs.patient;
    const rrFreq = Math.max(0.22, Math.min(0.65, (S.rr || 18) / 60));
    const breath = 0.5 + 0.5 * Math.sin(clockT * Math.PI * 2 * rrFreq);
    const bAmp = vst.key === 'shock' ? 0.055 : vst.key === 'distress' ? 0.042 : vst.key === 'critical' ? 0.025 : 0.022;
    P.torso.scale.set(1, 1 + breath * bAmp, 1 + breath * bAmp * 0.7);
    const boggy = S.c.dx.tone ? (1 - S.tone) : 0.1;
    P.fundusDome.scale.set(1.12 + boggy * 0.14, 0.74 + boggy * 0.16 + breath * 0.03, 1.04 + boggy * 0.12);

    const pallor = OBSIM.dom.clamp((si - 0.85) / 0.75, 0, 1);
    P.skinMat.color.copy(new THREE.Color(0xe8b694).lerp(new THREE.Color(0xcfc6bf), pallor * 0.78));

    const bCycle = clockT % 4.4;
    const blink = (bCycle > 4.08 && bCycle < 4.30) ? Math.sin(((bCycle - 4.08) / 0.22) * Math.PI) : 0;
    const faceMood = vst.key === 'critical' ? 'critical'
      : vst.key === 'shock' ? 'shock'
      : vst.key === 'distress' ? 'anxious' : 'calm';
    P.face.draw({ mood: faceMood, blink, pallor, sweat: vst.key === 'distress' || vst.key === 'shock' });

    P.sweatGrp.visible = vst.key === 'distress' || vst.key === 'shock';
    if (P.sweatGrp.visible) {
      P.swDrops.forEach((d, idx) => {
        const p = (clockT * 0.9 + idx * 0.5) % 1;
        d.position.y = 0.13 - p * 0.09;
        d.scale.setScalar(1 - p * 0.35);
      });
    }
    const shiver = (S.temp < 36.0 && S.did.warmer === undefined) ? Math.sin(clockT * 46) * 0.008 : 0;
    P.P.position.z = shiver;
    P.P.position.x = 0.02 + lithoBlend * 0.16; // Patient scoots gently down to pelvic edge for Lithotomy!

    // Legs smoothly transition from lying pose -> FULL LITHOTOMY IN STIRRUPS!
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
      // Lithotomy: thighs flexed upward (+0.95 rad) & abducted outward (yaw ±0.56 rad), knees bent into crutches (-0.95 rad)!
      l.hip.rotation.z = baseHipZ * (1 - lithoBlend) + 0.92 * lithoBlend + restOsc;
      l.hip.rotation.y = -l.sd * 0.56 * lithoBlend;
      l.kn.rotation.z  = baseKnZ * (1 - lithoBlend) - 0.88 * lithoBlend;
    });

    const hasWarm = S.did.warmer !== undefined;
    P.lithoDrape.visible    = lithoBlend > 0.35;
    P.blanket.visible       = !hasWarm && lithoBlend <= 0.35;
    P.warmerBlanket.visible = hasWarm && lithoBlend <= 0.35;

    /* 5. All Bedside 3D Interventions */
    const hasO2 = S.did.o2 !== undefined;
    P.o2MaskGrp.visible = hasO2;
    refs.o2Tube.visible = hasO2;
    if (hasO2) {
      const bagS = 0.88 + (1 - breath) * 0.18;
      P.o2Bag.scale.set(0.85 * bagS, 1.35 * bagS, 0.55 * bagS);
    }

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
      refs.urineFill.scale.y = uScale;
      refs.urineFill.position.y = 0.31 + uScale * 0.068;
    }

    const drapeFillPct = OBSIM.dom.clamp(S.drape / 1200, 0.06, 1.0);
    refs.drapeBlood.scale.set(0.75 + drapeFillPct * 0.25, drapeFillPct, 0.75 + drapeFillPct * 0.25);
    refs.drapeBlood.position.y = -0.165 + drapeFillPct * 0.14;
    const activelyBleeding = S.rate > 10;
    refs.bloodDrop.visible = activelyBleeding;
    if (activelyBleeding) {
      refs.bloodDrop.position.y = 0.18 - ((clockT * (1.2 + Math.min(2.5, S.rate / 35))) % 1) * 0.28;
    }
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

    /* 6. Animate 4 Chibi-Anime Staff Members (Including Lithotomy Speculum & KBI Postures!) */
    let tgtDocX = -0.76, tgtDocZ = 1.04, tgtDocY = 0, tgtDocYaw = Math.PI * 0.85;
    if (inLitho) {
      // Seated on exam stool at the perineal foot of bed holding 3D bivalve speculum (moves smoothly aside during POV dive!)
      tgtDocX = camState.diving ? 1.55 : 1.18;
      tgtDocZ = camState.diving ? 0.58 : 0.02;
      tgtDocY = -0.10;
      tgtDocYaw = -Math.PI / 2;
    } else if (inKbi) {
      // Standing close at right-perineal side performing bimanual uterine compression!
      tgtDocX = 0.78; tgtDocZ = 0.58; tgtDocY = 0; tgtDocYaw = -Math.PI * 0.70;
    } else if (massaging || S.aortaOn) {
      tgtDocX = -0.14; tgtDocZ = 0.78; tgtDocY = 0; tgtDocYaw = Math.PI;
    }
    refs.doc.root.position.x += (tgtDocX - refs.doc.root.position.x) * ease;
    refs.doc.root.position.z += (tgtDocZ - refs.doc.root.position.z) * ease;
    refs.doc.root.position.y += (tgtDocY - refs.doc.root.position.y) * ease;
    // Shortest-angle yaw interpolation
    let dyaw = tgtDocYaw - refs.doc.root.rotation.y;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    refs.doc.root.rotation.y += dyaw * ease;

    refs.doc.specTool.visible = inLitho;
    refs.doc.torso.position.y = 0.44 + Math.sin(clockT * 2.8) * 0.010;
    refs.doc.face.draw({ mood: ctrl ? 'calm' : 'focused', blink: ((clockT + 1.3) % 5.1) > 4.9 ? 1 : 0 });
    if (inLitho) {
      // Seated lithotomy posture holding speculum steadily forward
      refs.doc.legs.forEach(l => { l.hip.rotation.x = -1.15; l.kn.rotation.x = 1.15; });
      refs.doc.torso.rotation.x = 0.16;
      refs.doc.arms[1].sh.rotation.set(-0.98 + Math.sin(clockT * 1.5) * 0.04, 0, 0.12);
      refs.doc.arms[1].el.rotation.set(-0.28, 0, 0);
      refs.doc.arms[0].sh.rotation.set(-0.78, 0, -0.16);
      refs.doc.arms[0].el.rotation.set(-0.42, 0, 0);
    } else if (inKbi) {
      // Standing KBI: right gloved hand internal toward anterior fornix + left gloved hand pressing externally on fundus!
      refs.doc.legs.forEach(l => { l.hip.rotation.x = 0; l.kn.rotation.x = 0; });
      refs.doc.torso.rotation.x = 0.28;
      const pulse = Math.sin(clockT * 3.0) * 0.04;
      refs.doc.arms[1].sh.rotation.set(-1.12 + pulse, 0.18, 0.08);
      refs.doc.arms[1].el.rotation.set(-0.18, 0, 0);
      refs.doc.arms[0].sh.rotation.set(-1.05 - pulse, -0.22, -0.15);
      refs.doc.arms[0].el.rotation.set(-0.32, 0, 0);
    } else if (massaging) {
      refs.doc.legs.forEach(l => { l.hip.rotation.x = 0; l.kn.rotation.x = 0; });
      const ang = clockT * 5.2;
      refs.doc.torso.rotation.x = 0.24;
      refs.doc.arms[1].sh.rotation.set(-1.05 + Math.sin(ang) * 0.12, 0.2, 0.18 + Math.cos(ang) * 0.12);
      refs.doc.arms[1].el.rotation.set(-0.35, 0, 0);
      refs.doc.arms[0].sh.rotation.set(-0.75, -0.15, -0.15);
    } else if (S.aortaOn) {
      refs.doc.legs.forEach(l => { l.hip.rotation.x = 0; l.kn.rotation.x = 0; });
      refs.doc.torso.rotation.x = 0.28;
      refs.doc.arms[0].sh.rotation.set(-1.15, 0.15, -0.12);
      refs.doc.arms[1].sh.rotation.set(-1.15, -0.15, 0.12);
    } else {
      refs.doc.legs.forEach(l => { l.hip.rotation.x = 0; l.kn.rotation.x = 0; });
      refs.doc.torso.rotation.x = 0.08 + Math.sin(clockT * 1.8) * 0.03;
      refs.doc.arms[0].sh.rotation.set(-0.28 + Math.sin(clockT * 2.1) * 0.08, 0, -0.14);
      refs.doc.arms[1].sh.rotation.set(-0.42 + Math.cos(clockT * 2.3) * 0.10, 0, 0.14);
      refs.doc.arms[0].el.rotation.set(-0.35, 0, 0);
      refs.doc.arms[1].el.rotation.set(-0.45, 0, 0);
    }

    // Bidan steps aside slightly during Lithotomy so camera has clear sightline!
    const mwX = inLitho ? 0.18 : 0.62;
    const mwZ = inLitho ? 1.18 : 1.08;
    refs.midwife.root.position.x += (mwX - refs.midwife.root.position.x) * ease;
    refs.midwife.root.position.z += (mwZ - refs.midwife.root.position.z) * ease;
    refs.midwife.torso.position.y = 0.44 + Math.sin(clockT * 2.6 + 1.1) * 0.010;
    refs.midwife.head.rotation.y = Math.sin(clockT * 0.9) * 0.12;
    refs.midwife.arms[0].sh.rotation.set(-0.38 + Math.sin(clockT * 2.4) * 0.09, 0, -0.12);
    refs.midwife.arms[1].sh.rotation.set(-0.32 + Math.cos(clockT * 2.2) * 0.08, 0, 0.12);
    refs.midwife.arms[0].el.rotation.set(-0.4, 0, 0);
    refs.midwife.arms[1].el.rotation.set(-0.35, 0, 0);

    const nurseBusy = showPrc || showFfp || showCryst;
    refs.nurse.torso.position.y = 0.44 + Math.sin(clockT * 2.9 + 2.2) * 0.010;
    refs.nurse.head.rotation.y = nurseBusy ? -0.35 + Math.sin(clockT * 1.5) * 0.12 : Math.sin(clockT * 0.8) * 0.1;
    refs.nurse.arms[0].sh.rotation.set(nurseBusy ? -1.15 + Math.sin(clockT * 3) * 0.08 : -0.25, 0, -0.2);
    refs.nurse.arms[1].sh.rotation.set(-0.30, 0, 0.14);

    if (S.did.help !== undefined) {
      refs.obgyn.root.visible = true;
      obgynWalk = Math.min(1, obgynWalk + dt * 0.65);
      const sm = 1 - Math.pow(1 - obgynWalk, 3);
      const obTargetX = inLitho ? 1.65 : 1.48;
      const obTargetZ = inLitho ? 0.92 : 0.68;
      refs.obgyn.root.position.x = 3.2 - sm * (3.2 - obTargetX);
      refs.obgyn.root.position.z = 0.20 + sm * (obTargetZ - 0.20);
      const walking = obgynWalk < 0.98;
      const wSwing = walking ? Math.sin(clockT * 9.5) : 0;
      refs.obgyn.legs[0].hip.rotation.x = wSwing * 0.35;
      refs.obgyn.legs[1].hip.rotation.x = -wSwing * 0.35;
      refs.obgyn.torso.position.y = 0.44 + Math.abs(wSwing) * 0.02 + Math.sin(clockT * 2.2) * 0.008;
      refs.obgyn.arms[0].sh.rotation.set(walking ? -wSwing * 0.3 : -0.30, 0, -0.10);
      refs.obgyn.arms[1].sh.rotation.set(walking ? wSwing * 0.3 : -0.45, 0, 0.10);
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
        if (v.z > 1) {
          btn.style.opacity = '0';
        } else {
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
      if (!THREE) {
        $('#bayStateTitle', el).textContent = 'WebGL / Three.js tidak termuat';
        return;
      }

      hotAnchors = {
        abcde:   new THREE.Vector3(-0.78, 1.06, 0.14),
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
        camState.dragging = true;
        camState.lx = e.clientX; camState.ly = e.clientY;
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
        const cta = $('#bay3dProcCta', el);
        const gs = $('#bay3dGoSpec', el);
        const gk = $('#bay3dGoKbi', el);
        if (!cta) return;
        const showSpec = camState.preset === 'litho';
        const showKbi  = camState.preset === 'kbi';
        cta.classList.toggle('hidden', !showSpec && !showKbi);
        if (gs) gs.classList.toggle('hidden', !showSpec);
        if (gk) gk.classList.toggle('hidden', !showKbi);
      };

      $$('[data-cam]', el).forEach(b => {
        b.onclick = () => {
          const id = b.dataset.cam;
          const p = CAM_PRESETS[id];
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
      $$('#bayHotLayer .hot').forEach(h => {
        h.classList.toggle('done', doneMap[h.dataset.k] !== undefined);
      });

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
