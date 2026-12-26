/* ============================================================================
 * OB-SIM PPH — Stage 2: 2.5D Parallax 16-Bit Pixel-Art Resuscitation Bay
 * - Crisp Metal Slug / 16-bit pixel-art RSCM IGD Resuscitation Suite background
 * - Real sliced & background-removed multi-frame 16-bit semi-chibi patient
 *   animation cycles directly from the supplied movement sheet!
 * - Live bedside ECG/Pleth monitor, animated IV pole & blood bags, active
 *   sweat/shivering/pallor/bleeding particles, and calibrated collection drape
 * ============================================================================ */
(function (global) {
  'use strict';
  const OBSIM = (global.OBSIM = global.OBSIM || {});

  /* Dynamic aspect-locked logical resolution: fixed 640px height, width adapts cleanly to container so sprites NEVER stretch! */
  const CH = 640;
  let CW = 960;

  /* Custom-generated 16-bit semi-chibi obstetric patient & medical team sprites */
  let spritesReady = false;
  let staffReady = false;
  const SPRITES = {};
  const STAFF = {};
  let prevStateKey = null;
  let crossfade = 1;
  let obgynEnter = 0; // Smooth 0 -> 1 walk-in progress when Call for Help is activated

  /* Cached low-res pixel-art background buffers */
  let bgRoomCanvas = null;
  let fgTrayCanvas = null;

  /* Animation & 2.5D camera state */
  let rafId = null;
  let lastTs = 0;
  let clockT = 0;
  let breathPh = 0;
  let beatPh = 0;
  let ecgAcc = 0;
  const ecgTrace = new Array(88).fill(0);
  const plethTrace = new Array(88).fill(0);
  const cam = { x: 0, y: 0, aimX: null, aimY: null };

  /* Particle pool for live pixel sweat, blood drips & active bedside resuscitation FX */
  const sweatDrops = [
    { ox: -52, oy: -102, ph: 0.0 },
    { ox: -18, oy: -116, ph: 0.35 },
    { ox: -78, oy: -82,  ph: 0.68 }
  ];
  const bloodDrops = [
    { ox: 8,  oy: 34, ph: 0.0 },
    { ox: 26, oy: 42, ph: 0.45 },
    { ox: -8, oy: 28, ph: 0.78 }
  ];
  let bayFxQueue = []; // Transient burst animations: { type, label, color, startT, dur }

  function triggerBayFx(type, label, color = '#4de2e2') {
    bayFxQueue.push({ type, label, color, startT: clockT, dur: 2.6 });
    if (bayFxQueue.length > 4) bayFxQueue.shift();
  }
  OBSIM.triggerBayFx = triggerBayFx;

  /* ---------- Load Pre-Cleaned Transparent Custom Patient & Staff PNGs ---------- */
  function initSprites() {
    if (!spritesReady && OBSIM.PATIENT_SPRITES) {
      const keys = Object.keys(OBSIM.PATIENT_SPRITES);
      let loaded = 0;
      for (const k of keys) {
        const img = new Image();
        img.onload = () => {
          SPRITES[k] = img;
          loaded++;
          if (loaded === keys.length) spritesReady = true;
        };
        img.src = OBSIM.PATIENT_SPRITES[k];
      }
    }
    if (!staffReady && OBSIM.STAFF_SPRITES) {
      const keys = Object.keys(OBSIM.STAFF_SPRITES);
      let loaded = 0;
      for (const k of keys) {
        const img = new Image();
        img.onload = () => {
          STAFF[k] = img;
          loaded++;
          if (loaded === keys.length) staffReady = true;
        };
        img.src = OBSIM.STAFF_SPRITES[k];
      }
    }
  }

  /* ---------- Draw Animated 16-Bit Semi-Chibi Staff Member (Lively Arcade Idle & Action Motion!) ---------- */
  function drawStaffMember(g, img, cx, footY, targetH, opts) {
    if (!img) return;
    const { busy = false, phase = 0, label = '', accent = '#93acc7', alpha = 1, actionBadge = '', patrolX = 0 } = opts || {};
    const targetW = Math.round((img.width / img.height) * targetH);

    // Expressive 16-bit Metal Slug style breathing squash-and-stretch + lively bedside sway
    const idleCycle = Math.sin(clockT * 2.8 + phase);
    const busyCycle = Math.sin(clockT * 6.8 + phase);
    const shiftX = busy
      ? Math.sin(clockT * 2.6 + phase) * 8 + patrolX
      : Math.sin(clockT * 1.1 + phase) * 3.5 + patrolX;
    const bobY = busy
      ? -Math.abs(busyCycle) * 6.5
      : idleCycle * 2.2;
    const scaleX = busy
      ? 1 + busyCycle * 0.025
      : 1 - idleCycle * 0.014;
    const scaleY = busy
      ? 1 - busyCycle * 0.025
      : 1 + idleCycle * 0.018;
    const tilt = busy
      ? Math.sin(clockT * 5.2 + phase) * 0.042
      : Math.sin(clockT * 1.4 + phase) * 0.014;

    const drawX = Math.round(cx + shiftX);

    g.save();
    g.globalAlpha = alpha;
    // Grounded elliptical shadow breathing with character jump/bob
    g.fillStyle = 'rgba(4, 10, 18, 0.45)';
    g.beginPath();
    g.ellipse(drawX, footY - 4, targetW * (0.42 - Math.abs(bobY) * 0.008), 10, 0, 0, Math.PI * 2);
    g.fill();

    // Sprite with crisp 16-bit pixelated rendering + squash-and-stretch life
    g.translate(drawX, Math.round(footY + bobY));
    g.rotate(tilt);
    g.scale(scaleX, scaleY);
    g.imageSmoothingEnabled = false;
    g.drawImage(img, -Math.round(targetW / 2), -targetH, targetW, targetH);
    g.restore();

    // Floating mini action bubble above staff head (large, crisp, readable!)
    if (actionBadge && alpha > 0.7) {
      g.save();
      const by = Math.round(footY - targetH - 16 + Math.sin(clockT * 5 + phase) * 2.5);
      g.font = '800 13.5px system-ui, sans-serif';
      const bw = Math.ceil(g.measureText(actionBadge).width) + 16;
      g.fillStyle = 'rgba(8, 17, 29, 0.94)';
      g.beginPath();
      g.roundRect(Math.round(drawX - bw / 2), by - 14, bw, 24, 7);
      g.fill();
      g.strokeStyle = accent;
      g.lineWidth = 1.6;
      g.stroke();
      g.fillStyle = accent;
      g.textAlign = 'center';
      g.fillText(actionBadge, drawX, by + 3);
      g.restore();
    }

    // Readable role nameplate right beneath feet
    if (label && alpha > 0.5) {
      g.save();
      g.globalAlpha = alpha * 0.95;
      g.font = '800 13px system-ui, sans-serif';
      const tw = Math.ceil(g.measureText(label).width) + 14;
      const lx = Math.round(drawX - tw / 2);
      const ly = Math.round(footY + 3);
      g.fillStyle = 'rgba(8, 17, 29, 0.92)';
      g.beginPath();
      g.roundRect(lx, ly, tw, 21, 5);
      g.fill();
      g.strokeStyle = busy ? accent : '#385a80';
      g.lineWidth = 1.4;
      g.stroke();
      g.fillStyle = busy ? accent : '#edf4fc';
      g.textAlign = 'center';
      g.fillText(label, drawX, ly + 15);
      g.restore();
    }
  }

  /* ---------- 16-Bit Pixel-Art RSCM IGD Resuscitation Room Generator ---------- */
  function buildPixelRoom() {
    if (bgRoomCanvas) return bgRoomCanvas;
    // Render at authentic 16-bit resolution (360 x 240), upscaled crisp with pixelated rendering!
    const PW = 360, PH = 240;
    const cv = document.createElement('canvas');
    cv.width = PW;
    cv.height = PH;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;

    const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };

    /* 1. Back Wall — Cool RSCM hospital slate-blue tiles with pixel dithering */
    px(0, 0, PW, 146, '#1c3147');
    px(0, 0, PW, 26, '#142436');   // Upper ceiling shadow band
    px(0, 96, PW, 50, '#233b54');  // Lower wainscoting panel
    px(0, 94, PW, 3, '#3b5b7a');   // Chair rail highlight
    px(0, 97, PW, 2, '#111e2d');   // Chair rail underside shadow

    // Subtle tiled grout grid on upper wall
    for (let x = 0; x < PW; x += 24) px(x, 26, 1, 68, 'rgba(12,24,38,0.42)');
    for (let y = 26; y < 94; y += 17) px(0, y, PW, 1, 'rgba(12,24,38,0.36)');
    // Subtle checkerboard dithering along shadow transition
    for (let x = 0; x < PW; x += 2) {
      px(x, 26 + ((x >> 1) % 2), 1, 1, '#142436');
      px(x, 144 + ((x >> 1) % 2), 1, 1, '#121f2e');
    }

    /* 2. Institutional Sign Plaque: RS CIPTO MANGUNKUSUMO (clearly visible above crash cart) */
    px(14, 62, 84, 26, '#101d2b');
    px(15, 63, 82, 24, '#2b4763');
    px(17, 65, 78, 20, '#dce6f0');
    px(17, 65, 78, 2, '#ffffff');
    px(17, 83, 78, 2, '#9fb3c7');
    g.fillStyle = '#182c42';
    g.font = 'bold 6px monospace';
    g.fillText('RS CIPTO', 21, 73);
    g.fillText('MANGUNKUSUMO', 21, 80);
    px(21, 81, 44, 2, '#b32432'); // Red emergency stripe

    /* 3. Ceiling Medical Rail & Overhead Surgical Examination Lamp */
    px(0, 0, PW, 6, '#0d1826');
    px(154, 6, 52, 4, '#2a3e54');
    px(176, 10, 8, 12, '#5a728a');
    px(178, 10, 3, 12, '#9fb6cc');
    // Lamp dome (16-bit metallic pixel shading)
    px(158, 22, 44, 5, '#3d5268');
    px(162, 18, 36, 5, '#6d859e');
    px(166, 16, 28, 3, '#a9bfd4');
    px(160, 27, 40, 3, '#fff5cc'); // Glowing bulb diffuser
    px(166, 27, 28, 2, '#ffffff');

    /* 4. Medical Gas Outlets (O2, Vacuum, Air) & Wall Panel behind bed */
    px(108, 66, 56, 20, '#101d2b');
    px(109, 67, 54, 18, '#364d66');
    px(111, 69, 50, 14, '#25394f');
    // Green O2 regulator + flowmeter
    px(115, 72, 9, 9, '#1f8a52');
    px(117, 74, 5, 5, '#46dc8e');
    px(118, 81, 3, 12, '#8cb8d6'); // Humidifier tube
    // Yellow suction regulator + canister
    px(129, 72, 9, 9, '#b58922');
    px(131, 74, 5, 5, '#ffcf54');
    px(128, 83, 11, 14, '#a6c4d9');
    px(129, 89, 9, 7, '#75252e'); // Suction jar fluid
    // Red emergency code button
    px(145, 72, 11, 9, '#7a1924');
    px(147, 74, 7, 5, '#ff4d5a');

    /* 5. Left Wall: Red Emergency Crash Cart (16-bit Metal Slug detail!) */
    const cx = 12, cy = 104;
    px(cx - 1, cy - 1, 56, 58, '#0c1520'); // Outline
    px(cx, cy, 54, 56, '#9c232d');         // Cart red body
    px(cx, cy, 54, 4, '#d94854');          // Top bevel highlight
    px(cx + 46, cy, 8, 56, '#6e161f');     // Side shadow
    // Stainless steel top lip + kidney dishes & bottles
    px(cx - 2, cy - 3, 58, 4, '#b8cadb');
    px(cx - 2, cy - 3, 58, 1, '#eff6fc');
    px(cx + 4, cy - 10, 16, 7, '#8da2b8'); // Steel bowl
    px(cx + 6, cy - 10, 12, 2, '#eaf2fa');
    px(cx + 24, cy - 12, 8, 9, '#d6e8f5'); // Antiseptic bottle
    px(cx + 26, cy - 14, 4, 2, '#f2c063');
    px(cx + 36, cy - 11, 12, 8, '#e6b83c'); // Sharps box
    // 4 Drawers with chrome handles
    for (let i = 0; i < 4; i++) {
      const dy = cy + 7 + i * 11;
      px(cx + 4, dy, 38, 9, '#b82e3a');
      px(cx + 4, dy + 8, 38, 1, '#5e1219');
      px(cx + 15, dy + 3, 16, 2, '#dce7f2'); // Handle
    }
    // Caster wheels
    px(cx + 5, cy + 56, 7, 5, '#1d2733');
    px(cx + 40, cy + 56, 7, 5, '#1d2733');

    /* 6. Right Wall: Glass-Front Medicine & Supply Cabinet */
    const rx = 286, ry = 36;
    px(rx - 1, ry - 1, 64, 98, '#0c1520');
    px(rx, ry, 62, 96, '#506982');
    px(rx + 2, ry + 2, 58, 54, '#1b3045'); // Upper glass compartment
    // Shelves & colorful medicine bottles/IV packs inside cabinet
    for (let s = 0; s < 3; s++) {
      const sy = ry + 16 + s * 17;
      px(rx + 3, sy, 56, 2, '#7d98b3');
      // Pixel bottles & packs
      px(rx + 6, sy - 9, 5, 9, '#d8e8f5');
      px(rx + 13, sy - 8, 6, 8, '#46dc8e');
      px(rx + 21, sy - 10, 5, 10, '#f2c063');
      px(rx + 29, sy - 7, 7, 7, '#ff646c');
      px(rx + 39, sy - 9, 6, 9, '#79c2f2');
      px(rx + 48, sy - 8, 7, 8, '#e6eef5');
    }
    // Glass diagonal sheen lines
    g.strokeStyle = 'rgba(205, 232, 255, 0.22)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(rx + 8, ry + 52); g.lineTo(rx + 28, ry + 6); g.stroke();
    g.beginPath(); g.moveTo(rx + 22, ry + 52); g.lineTo(rx + 42, ry + 6); g.stroke();
    // Lower solid cabinet doors
    px(rx + 3, ry + 60, 27, 33, '#627c96');
    px(rx + 32, ry + 60, 27, 33, '#58718a');
    px(rx + 25, ry + 68, 2, 8, '#dce7f2');
    px(rx + 35, ry + 68, 2, 8, '#dce7f2');

    /* 7. 2.5D Perspective Tiled Hospital Floor */
    px(0, 146, PW, PH - 146, '#26394d');
    px(0, 146, PW, 3, '#101a26'); // Wall-floor baseboard shadow
    // Alternating subtle hospital floor tile bands
    const bandY = [149, 160, 174, 192, 214, 240];
    for (let i = 0; i < bandY.length - 1; i++) {
      const y0 = bandY[i], y1 = bandY[i + 1];
      px(0, y0, PW, y1 - y0, i % 2 === 0 ? '#2b4056' : '#263a4f');
      px(0, y0, PW, 1, '#1a2b3d');
    }
    // Perspective floor grout lines fanning from vanishing point (180, 95)
    g.strokeStyle = 'rgba(16, 28, 42, 0.55)';
    g.lineWidth = 1;
    for (let k = -6; k <= 6; k++) {
      g.beginPath();
      g.moveTo(180 + k * 28, 148);
      g.lineTo(180 + k * 66, PH);
      g.stroke();
    }

    /* 8. Warm Overhead Exam Lamp Light Cone */
    const cone = g.createLinearGradient(180, 30, 180, 215);
    cone.addColorStop(0, 'rgba(255, 246, 206, 0.24)');
    cone.addColorStop(0.6, 'rgba(255, 244, 198, 0.09)');
    cone.addColorStop(1, 'rgba(255, 244, 198, 0)');
    g.fillStyle = cone;
    g.beginPath();
    g.moveTo(160, 30);
    g.lineTo(200, 30);
    g.lineTo(290, 218);
    g.lineTo(70, 218);
    g.closePath();
    g.fill();

    bgRoomCanvas = cv;
    return cv;
  }

  /* ---------- Foreground Depth Prop (Stainless Procedure Tray edge for 2.5D parallax) ---------- */
  function buildFgTray() {
    if (fgTrayCanvas) return fgTrayCanvas;
    const cv = document.createElement('canvas');
    cv.width = 140;
    cv.height = 80;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    // Subtle corner of sterile mayo stand on lower-left foreground
    px(0, 38, 108, 42, '#0c1520');
    px(0, 40, 105, 8, '#7f95ab');
    px(0, 40, 105, 2, '#c8d8e8');
    px(10, 48, 84, 32, '#475c70');
    // Gauze stack + syringe + kidney tray silhouette
    px(12, 30, 28, 10, '#dce6ef');
    px(14, 32, 24, 3, '#ffffff');
    px(46, 33, 32, 7, '#99b0c7');
    px(48, 34, 24, 2, '#e6f2fc');
    fgTrayCanvas = cv;
    return cv;
  }

  /* ---------- Live Multi-Parameter Bedside Monitor (Rendered Directly on Scene!) ---------- */
  function drawBedsideMonitor(g, S, x, y, w, h) {
    const alarm = S.sbp < 90 || S.hr > 120 || S.spo2 < 95;
    const flash = alarm && Math.sin(clockT * 8) > 0;

    // Wall mount arm
    g.fillStyle = '#384c61';
    g.fillRect(x + w - 8, y + 20, 48, 12);
    g.fillStyle = '#182433';
    g.fillRect(x + w - 8, y + 30, 48, 4);

    // Pixel-art monitor bezel
    g.fillStyle = '#0e1824';
    g.fillRect(x - 4, y - 4, w + 8, h + 8);
    g.fillStyle = flash ? '#9e2632' : '#4a6078';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#738da8';
    g.fillRect(x + 2, y + 2, w - 4, 4);
    // Dark CRT/LCD clinical screen
    const sx = x + 9, sy = y + 9, sw = w - 18, sh = h - 18;
    g.fillStyle = '#040e17';
    g.fillRect(sx, sy, sw, sh);

    // Subtle oscilloscope grid
    g.strokeStyle = 'rgba(42, 82, 110, 0.25)';
    g.lineWidth = 1;
    for (let gx = sx + 20; gx < sx + sw; gx += 20) {
      g.beginPath(); g.moveTo(gx, sy); g.lineTo(gx, sy + sh); g.stroke();
    }
    for (let gy = sy + 20; gy < sy + sh; gy += 20) {
      g.beginPath(); g.moveTo(sx, gy); g.lineTo(sx + sw, gy); g.stroke();
    }

    // ECG Lead II green trace
    g.strokeStyle = '#46dc8e';
    g.lineWidth = 2.2;
    g.beginPath();
    for (let i = 0; i < ecgTrace.length; i++) {
      const px = sx + 6 + (i / (ecgTrace.length - 1)) * (sw - 86);
      const py = sy + 34 - ecgTrace[i] * 24;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.stroke();

    // SpO2 cyan pleth trace
    g.strokeStyle = '#58bef5';
    g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i < plethTrace.length; i++) {
      const px = sx + 6 + (i / (plethTrace.length - 1)) * (sw - 86);
      const py = sy + 78 - plethTrace[i] * 18;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.stroke();

    // Right-side numeric vitals
    g.textAlign = 'right';
    g.font = '800 22px ui-monospace, Consolas, monospace';
    g.fillStyle = S.hr > 120 ? '#ff646c' : '#46dc8e';
    g.fillText(String(Math.round(S.hr)), sx + sw - 6, sy + 28);

    g.font = '800 18px ui-monospace, Consolas, monospace';
    g.fillStyle = S.spo2 < 95 ? '#ff646c' : '#58bef5';
    g.fillText(Math.round(S.spo2) + '%', sx + sw - 6, sy + 64);

    // Bottom NIBP + RR row (crisp spacing)
    g.textAlign = 'left';
    g.font = '800 15px ui-monospace, Consolas, monospace';
    g.fillStyle = S.sbp < 90 ? '#ff646c' : '#edf4fc';
    g.fillText(`BP ${Math.round(S.sbp)}/${Math.round(S.dbp)}`, sx + 8, sy + sh - 12);

    g.textAlign = 'right';
    g.fillStyle = S.rr > 30 ? '#ff646c' : '#ffbd4a';
    g.fillText(`RR ${Math.round(S.rr)}`, sx + sw - 6, sy + sh - 12);
    g.textAlign = 'left';
  }

  /* ---------- Dynamic Bedside IV Pole & Hanging Fluid/Blood Bags ---------- */
  function drawIvPole(g, S, poleX, poleTop, poleBottom, handX, handY) {
    // Ground stand shadow
    g.fillStyle = 'rgba(0, 0, 0, 0.35)';
    g.beginPath(); g.ellipse(poleX, poleBottom + 4, 34, 8, 0, 0, Math.PI * 2); g.fill();

    // Chrome pole & base
    g.strokeStyle = '#182433'; g.lineWidth = 10; g.lineCap = 'round';
    g.beginPath(); g.moveTo(poleX, poleTop); g.lineTo(poleX, poleBottom); g.stroke();
    g.beginPath(); g.moveTo(poleX - 24, poleBottom + 2); g.lineTo(poleX + 24, poleBottom + 2); g.stroke();
    g.beginPath(); g.moveTo(poleX - 36, poleTop + 4); g.lineTo(poleX + 36, poleTop + 4); g.stroke();

    g.strokeStyle = '#b4c6d9'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(poleX, poleTop); g.lineTo(poleX, poleBottom); g.stroke();
    g.beginPath(); g.moveTo(poleX - 22, poleBottom + 2); g.lineTo(poleX + 22, poleBottom + 2); g.stroke();
    g.beginPath(); g.moveTo(poleX - 34, poleTop + 4); g.lineTo(poleX + 34, poleTop + 4); g.stroke();

    // Build list of active bags on the pole
    const bags = [];
    if (S.did.iv !== undefined) {
      bags.push({ label: 'RL', sub: S.cryst ? S.cryst + '' : 'KVO', fill: '#6fc3eb', body: '#cdebfb', txt: '#10293d' });
    }
    if (S.did.oxy !== undefined) {
      bags.push({ label: 'OKSI', sub: S.did.oxyOk ? '20U' : '10U', fill: '#e8c45f', body: '#f7eac0', txt: '#302205' });
    }
    if (S.prc) {
      bags.push({ label: 'PRC', sub: S.prc + 'U', fill: '#a61422', body: '#d93645', txt: '#ffffff' });
    }
    if (S.ffp || S.cryo || S.tc) {
      const lbl = S.cryo ? 'CRYO' : S.ffp ? 'FFP' : 'TC';
      const sub = S.cryo ? (S.cryo * 10) + 'U' : S.ffp ? S.ffp + 'U' : S.tc + 'd';
      bags.push({ label: lbl, sub, fill: '#d99e26', body: '#f7d883', txt: '#2e1d02' });
    }

    // Render up to 3 hanging bags cleanly across the crossbar (larger, crisper readable labels!)
    const slots = bags.length === 1 ? [0] : bags.length === 2 ? [-25, 25] : [-40, 0, 40];
    bags.slice(-3).forEach((b, idx) => {
      const bx = poleX + slots[idx];
      const by = poleTop + 14;
      // Hook
      g.strokeStyle = '#8da2b8'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(bx, poleTop + 4); g.lineTo(bx, by); g.stroke();
      // Bag outline & fill (38 x 52 px for crisp readability)
      g.fillStyle = '#182433'; g.fillRect(bx - 19, by, 38, 52);
      g.fillStyle = b.body;    g.fillRect(bx - 17, by + 2, 34, 48);
      g.fillStyle = b.fill;    g.fillRect(bx - 17, by + 19, 34, 31);
      // Label text
      g.fillStyle = b.txt;
      g.textAlign = 'center';
      g.font = '800 11px ui-monospace, monospace';
      g.fillText(b.label, bx, by + 16);
      g.font = '800 10.5px ui-monospace, monospace';
      g.fillText(b.sub, bx, by + 39);
      // Drip chamber + animated drop
      g.fillStyle = '#182433'; g.fillRect(bx - 4, by + 52, 8, 16);
      g.fillStyle = '#e6f5ff'; g.fillRect(bx - 3, by + 53, 6, 14);
      const dq = (clockT * (S.cryst || S.prc ? 2.1 : 1.0) + idx * 0.3) % 1;
      g.fillStyle = b.fill;
      g.fillRect(bx - 1.5, by + 54 + dq * 10, 3, 4);
    });

    // Flexible IV tubing curving down to patient forearm if IV access established (+ animated flowing drops!)
    if (S.did.iv !== undefined) {
      const startX = poleX + (slots[0] || 0), startY = poleTop + 76;
      const c1x = poleX - 18, c1y = poleTop + 215;
      const c2x = handX - 80, c2y = handY + 55;
      g.strokeStyle = S.prc ? 'rgba(225, 65, 80, 0.90)' : 'rgba(210, 240, 255, 0.88)';
      g.lineWidth = 3.0;
      g.beginPath();
      g.moveTo(startX, startY);
      g.bezierCurveTo(c1x, c1y, c2x, c2y, handX, handY);
      g.stroke();

      // Animated bright bolus droplets traveling down the IV line into the patient's arm!
      const flowCol = S.prc ? '#ff646c' : S.did.oxy !== undefined ? '#ffe078' : '#7ae8ff';
      for (let d = 0; d < 3; d++) {
        const u = (clockT * 0.85 + d * 0.33) % 1;
        const mu = 1 - u;
        const bx = mu*mu*mu*startX + 3*mu*mu*u*c1x + 3*mu*u*u*c2x + u*u*u*handX;
        const by = mu*mu*mu*startY + 3*mu*mu*u*c1y + 3*mu*u*u*c2y + u*u*u*handY;
        g.fillStyle = flowCol;
        g.beginPath(); g.arc(bx, by, 3.2, 0, Math.PI * 2); g.fill();
      }
    }

    // Incoming queued blood product countdown pill on pole
    if (S.queue.length) {
      const q0 = S.queue[0];
      const rem = Math.max(0, q0.eta - S.t);
      const txt = `${q0.type.toUpperCase()} ${OBSIM.dom.mmss(rem)}`;
      g.fillStyle = 'rgba(10, 20, 34, 0.94)';
      g.fillRect(poleX - 46, poleTop + 90, 92, 24);
      g.strokeStyle = '#ffbd4a'; g.lineWidth = 1.6;
      g.strokeRect(poleX - 46, poleTop + 90, 92, 24);
      g.fillStyle = '#ffbd4a';
      g.font = '800 12.5px ui-monospace, monospace';
      g.textAlign = 'center';
      g.fillText(txt, poleX, poleTop + 106);
    }
    g.textAlign = 'left';
  }

  /* ---------- Determine Current Clinical Visual State ---------- */
  function getPatientVisualState(S) {
    const si = OBSIM.api.shockIndex();
    const ctrl = OBSIM.api.controlled();
    if (S.sbp < 68 || (S.c.avpu === 'V' && S.sbp < 76)) {
      return { key: 'critical', label: 'Kritis · Penurunan Kesadaran', desc: 'Sangat pucat, somnolen–tidak responsif, perfusi buruk', cls: 'shock', fps: 1.5, shiver: 0.4, sweat: 0.9 };
    }
    if (si >= 1.18 || S.sbp < 90 || S.loss - S.c.loss0 > 900) {
      return { key: 'shock', label: 'Syok Hipovolemik', desc: 'Pucat dingin, berkeringat deras, menggigil, perdarahan masif', cls: 'shock', fps: 3.4, shiver: 1.0, sweat: 1.0 };
    }
    if (ctrl && S.hr < 115 && S.sbp >= 95) {
      return { key: 'stable', label: 'Stabil / Terkendali', desc: 'Sadar tenang, warna kulit membaik, perdarahan minimal', cls: 'good', fps: 0.55, shiver: 0, sweat: 0 };
    }
    return { key: 'distress', label: 'PPH Aktif · Gelisah & Nyeri', desc: 'Tampak gelisah, berkeringat, takikardia, darah terus bertambah', cls: '', fps: 2.8, shiver: 0.2, sweat: 0.65 };
  }

  /* ---------- Main 60 FPS 2.5D Bay Renderer ---------- */
  function renderFrame(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0);
    lastTs = ts;
    const S = OBSIM.S;
    const cv = document.getElementById('bayCanvas');
    if (cv && S && S.view === 'bay') {
      const running = !S.paused && !OBSIM.api.modalOpen();
      if (running) {
        clockT += dt;
        breathPh += dt * (S.rr / 60) * Math.PI * 2;
        beatPh += dt * (S.hr / 60);

        // Update live ECG & Pleth waveforms
        ecgAcc += dt * 48;
        while (ecgAcc >= 1) {
          ecgAcc--;
          const p = (beatPh - (ecgAcc / 48) * (S.hr / 60)) % 1;
          const ecg = p < 0.08 ? 0.18 * Math.sin(p / 0.08 * Math.PI)
            : p > 0.14 && p < 0.17 ? -0.15
            : p >= 0.17 && p < 0.21 ? 1.0
            : p >= 0.21 && p < 0.24 ? -0.32
            : p > 0.42 && p < 0.56 ? 0.28 * Math.sin((p - 0.42) / 0.14 * Math.PI) : 0;
          const amp = OBSIM.dom.clamp(S.sbp / 110, 0.28, 1.05);
          const pleth = (p < 0.3 ? Math.sin(p / 0.3 * Math.PI / 2)
            : p < 0.5 ? 1 - (p - 0.3) * 2.2
            : Math.max(0, 0.56 - (p - 0.5) * 1.12)) * amp;
          ecgTrace.push(ecg); ecgTrace.shift();
          plethTrace.push(pleth); plethTrace.shift();
        }
      }

      // Smooth 2.5D camera parallax drift
      const targetX = cam.aimX !== null ? cam.aimX : Math.sin(clockT * 0.35) * 0.18;
      const targetY = cam.aimY !== null ? cam.aimY : Math.sin(clockT * 0.24) * 0.10;
      const ease = 1 - Math.exp(-dt * 4);
      cam.x += (targetX - cam.x) * ease;
      cam.y += (targetY - cam.y) * ease;

      // Dynamically sync canvas logical width to actual viewport aspect ratio -> 100% 1:1 unstretched pixels on ANY monitor!
      const rect = cv.getBoundingClientRect();
      if (rect.width > 50 && rect.height > 50) {
        const wantW = OBSIM.dom.clamp(Math.round(CH * (rect.width / rect.height)), 720, 1680);
        if (Math.abs(cv.width - wantW) > 6) {
          cv.width = wantW;
          cv.height = CH;
        }
        CW = cv.width;
      }

      const g = cv.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, CW, CH);

      const vst = getPatientVisualState(S);
      const px0 = -cam.x * 26;
      const py0 = -cam.y * 14;
      const cxMid = CW / 2; // Horizontal center of the widescreen stage

      /* LAYER 1: 16-Bit Pixel-Art RSCM Resuscitation Room (true 1:1 unstretched square pixels + seamless side wall/floor extensions!) */
      const room = buildPixelRoom();
      const roomH = CH + 32;
      const roomW = Math.round(roomH * (360 / 240)); // Exact 3:2 aspect ratio — ZERO stretching on widescreen!
      // Seamless hospital wall, wainscoting, chair rail & floor extension on wide monitors
      const wallScale = roomH / 240;
      const yOff = Math.round(-16 + py0 * 0.45);
      g.fillStyle = '#142436'; g.fillRect(0, 0, CW, Math.round(yOff + 26 * wallScale));
      g.fillStyle = '#1c3147'; g.fillRect(0, Math.round(yOff + 26 * wallScale), CW, Math.round(68 * wallScale));
      g.fillStyle = '#3b5b7a'; g.fillRect(0, Math.round(yOff + 94 * wallScale), CW, Math.round(3 * wallScale));
      g.fillStyle = '#233b54'; g.fillRect(0, Math.round(yOff + 97 * wallScale), CW, Math.round(49 * wallScale));
      g.fillStyle = '#101a26'; g.fillRect(0, Math.round(yOff + 146 * wallScale), CW, Math.round(3 * wallScale));
      g.fillStyle = '#26394d'; g.fillRect(0, Math.round(yOff + 149 * wallScale), CW, CH);
      g.drawImage(room, Math.round(cxMid - roomW / 2 + px0 * 0.45), yOff, roomW, roomH);

      /* LAYER 2: Wall Monitor & Dynamic IV Pole (depth 0.78x, anchored symmetrically around center) */
      const monX = Math.round(cxMid + 90 + px0 * 0.75);
      const monY = Math.round(54 + py0 * 0.75);
      drawBedsideMonitor(g, S, monX, monY, 218, 134);

      const bedCenterX = Math.round(cxMid - 10 + px0 * 1.0);
      const bedBaseY = Math.round(538 + py0 * 1.0);
      drawIvPole(g, S, Math.round(cxMid - 224 + px0 * 0.82), Math.round(140 + py0 * 0.82), Math.round(486 + py0 * 0.82), bedCenterX - 75, bedBaseY - 120);

      /* LAYER 2.5: Far-Side Nurse Standing Behind Right Bed Rail (proportionate & lively!) */
      if (staffReady) {
        const stPx = px0 * 0.90;
        const stPy = py0 * 0.90;
        const nurseBusy = S.queue.length > 0 || S.did.oxy !== undefined || S.did.txa !== undefined || S.cryst > 0;
        const nurseBadge = S.queue.length ? '🩸 Siapkan Darah'
          : (S.did.oxy !== undefined || S.did.txa !== undefined) ? '💉 Obat/IV'
          : S.did.iv !== undefined ? '💧 Pantau Infus' : '';

        drawStaffMember(
          g, STAFF.nurse,
          Math.round(cxMid + 132 + stPx),
          Math.round(484 + stPy),
          236,
          { busy: nurseBusy, phase: 1.7, label: '', accent: '#58bef5', actionBadge: nurseBadge, patrolX: nurseBusy ? -8 : 0 }
        );
      }

      /* LAYER 3: Grounded Bed Shadow + Animated 16-Bit Semi-Chibi Patient Sprite (depth 1.0x) */
      g.fillStyle = 'rgba(4, 10, 18, 0.50)';
      g.beginPath();
      g.ellipse(bedCenterX + 8, bedBaseY - 12, 218, 42, 0, 0, Math.PI * 2);
      g.fill();

      // Smooth state transition cross-fade (hospital bed stays 100% ROCK-SOLID — zero bed shaking/tilting!)
      if (prevStateKey === null) prevStateKey = vst.key;
      if (prevStateKey !== vst.key) {
        crossfade = Math.min(1, crossfade + dt * 1.4);
        if (crossfade >= 1) prevStateKey = vst.key;
      } else {
        crossfade = 1;
      }

      const br = Math.sin(breathPh);

      if (spritesReady && SPRITES[vst.key]) {
        const spr = SPRITES[vst.key];
        const targetW = 436;
        const targetH = Math.round((spr.height / spr.width) * targetW);
        const dx = Math.round(bedCenterX - targetW / 2);
        const dy = Math.round(bedBaseY - targetH);

        g.save();
        g.imageSmoothingEnabled = false;
        if (prevStateKey !== vst.key && SPRITES[prevStateKey]) {
          g.globalAlpha = 1 - crossfade;
          g.drawImage(SPRITES[prevStateKey], dx, dy, targetW, targetH);
          g.globalAlpha = crossfade;
        }
        g.drawImage(spr, dx, dy, targetW, targetH);
        g.globalAlpha = 1;

        /* LOCALIZED PATIENT-ONLY BODY/HEAD ANIMATION (hospital bed stays 100% motionless!)
           Clips strictly to the patient's torso & head silhouette inside the bed and animates
           real respiratory chest heave + restless distress/shock micro-motion! */
        const heaveY = br * (vst.key === 'critical' ? 1.8 : vst.key === 'stable' ? 2.4 : 4.2);
        const distressShiftX = vst.key === 'distress' ? Math.sin(clockT * 3.2) * 2.2
          : vst.key === 'shock' ? Math.sin(clockT * 28) * 1.4 : 0;

        g.save();
        g.beginPath();
        // Tight ellipse strictly over patient's head & upper chest (inside the bed rails — rails NEVER move!)
        g.ellipse(dx + targetW * 0.41, dy + targetH * 0.36, targetW * 0.20, targetH * 0.24, -0.35, 0, Math.PI * 2);
        g.clip();
        g.drawImage(spr, Math.round(dx + distressShiftX), Math.round(dy - heaveY), targetW, targetH);
        g.restore();

        /* BEDSIDE RESUSCITATION VISUAL PROPS & ANIMATIONS DIRECTLY ON PATIENT/BED! */

        /* A. Oksigen 8–10 L/mnt: Green wall O2 tubing + pixel NRM mask on face + rising cyan mist */
        if (S.did.o2 !== undefined) {
          const wallO2X = Math.round(cxMid - 178 + px0 * 0.45);
          const wallO2Y = Math.round(238 + py0 * 0.45);
          const maskX = Math.round(dx + targetW * 0.36);
          const maskY = Math.round(dy + targetH * 0.32);

          // Green translucent oxygen tubing from wall flowmeter to patient mask
          g.strokeStyle = '#3bd688';
          g.lineWidth = 2.6;
          g.beginPath();
          g.moveTo(wallO2X, wallO2Y);
          g.quadraticCurveTo(wallO2X - 10, maskY + 18, maskX - 6, maskY + 6);
          g.stroke();

          // Bubbling green wall O2 humidifier animation
          const hb = (clockT * 2.5) % 1;
          g.fillStyle = 'rgba(130, 255, 200, 0.85)';
          g.beginPath(); g.arc(wallO2X, wallO2Y + 8 - hb * 14, 2.5, 0, Math.PI * 2); g.fill();

          // Translucent pixel NRM oxygen mask over nose/mouth (unless critical sprite already wearing mask)
          if (vst.key !== 'critical') {
            g.fillStyle = 'rgba(175, 232, 255, 0.52)';
            g.strokeStyle = '#387ea8';
            g.lineWidth = 1.8;
            g.beginPath();
            g.ellipse(maskX, maskY, 13, 10, -0.25, 0, Math.PI * 2);
            g.fill();
            g.stroke();
          }

          // Rising cyan oxygen mist puffs synced to breathing
          for (let m = 0; m < 2; m++) {
            const op = (clockT * 0.85 + m * 0.5) % 1;
            g.fillStyle = `rgba(130, 228, 255, ${(0.38 * (1 - op)).toFixed(2)})`;
            g.beginPath();
            g.arc(maskX + op * 14, maskY - 6 - op * 18, 3.5 + op * 6, 0, Math.PI * 2);
            g.fill();
          }
        }

        /* B. Cegah Hipotermia (Warmer): Golden thermal blanket glow + rising warm pixel heat waves */
        if (S.did.warmer !== undefined) {
          g.fillStyle = 'rgba(255, 196, 84, 0.22)';
          g.strokeStyle = 'rgba(255, 214, 120, 0.55)';
          g.lineWidth = 2;
          g.beginPath();
          g.ellipse(bedCenterX + 16, bedBaseY - targetH * 0.42, 108, 46, -0.18, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          // Rising golden warmth sparkles
          for (let w = 0; w < 5; w++) {
            const wp = (clockT * 0.65 + w * 0.2) % 1;
            const wx = bedCenterX - 55 + w * 34 + Math.sin(clockT * 3 + w) * 4;
            const wy = bedBaseY - targetH * 0.42 - wp * 34;
            g.fillStyle = `rgba(255, 224, 122, ${(0.75 * (1 - wp)).toFixed(2)})`;
            g.fillRect(Math.round(wx), Math.round(wy), 4, 4);
          }
        }

        /* C. Pasang Kateter Urin (Foley): Catheter tube + hanging calibrated urine bag on bed rail! */
        if (S.did.foley !== undefined) {
          const bagX = Math.round(bedCenterX + 18);
          const bagY = Math.round(bedBaseY - 76);
          // Thin translucent catheter tubing from under sheet down to hanging urine bag
          g.strokeStyle = '#f2d974';
          g.lineWidth = 2.4;
          g.beginPath();
          g.moveTo(bedCenterX + 28, bedBaseY - 122);
          g.quadraticCurveTo(bedCenterX + 14, bedBaseY - 96, bagX + 12, bagY);
          g.stroke();
          // Pixel-art graduated urine collection bag hanging cleanly on side of bed frame
          g.fillStyle = '#0e1b29';
          g.fillRect(bagX - 2, bagY - 2, 32, 38);
          g.fillStyle = 'rgba(220, 238, 250, 0.22)';
          g.fillRect(bagX, bagY, 28, 34);
          // Golden urine volume (350 mL + gradual rise)
          const uH = Math.min(26, 16 + Math.round((S.t - S.did.foley) / 45));
          g.fillStyle = '#e8bd38';
          g.fillRect(bagX + 2, bagY + 32 - uH, 24, uH);
          g.fillStyle = '#fff0a6';
          g.fillRect(bagX + 2, bagY + 32 - uH, 24, 2);
          // Tiny animated golden drop falling inside bag
          const ud = (clockT * 1.1) % 1;
          g.fillStyle = '#ffe57a';
          g.fillRect(bagX + 13, Math.round(bagY + 2 + ud * 10), 2, 3);
        }

        /* D. Masase Fundus Uteri Aktif: Animated circular gloved hand + green contraction ripples on abdomen! */
        if (S.t < S.massageUntil) {
          const fx = Math.round(bedCenterX + 4);
          const fy = Math.round(bedBaseY - targetH * 0.48);
          const ang = clockT * 5.2;
          const mx = fx + Math.cos(ang) * 14;
          const my = fy + Math.sin(ang) * 8;

          // Concentric pulsing contraction ripples
          for (let r = 0; r < 2; r++) {
            const rp = (clockT * 1.2 + r * 0.5) % 1;
            g.strokeStyle = `rgba(70, 220, 142, ${(0.75 * (1 - rp)).toFixed(2)})`;
            g.lineWidth = 2.2;
            g.beginPath();
            g.ellipse(fx, fy, 14 + rp * 28, 9 + rp * 18, -0.2, 0, Math.PI * 2);
            g.stroke();
          }
          // Cute pixel-art blue-gloved hand circling firmly on fundus
          g.fillStyle = '#5eb4e8';
          g.strokeStyle = '#14324a';
          g.lineWidth = 2;
          g.beginPath();
          g.ellipse(mx, my, 13, 9, -0.35, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          g.fillStyle = '#b9e5ff';
          g.fillRect(Math.round(mx - 5), Math.round(my - 4), 6, 3);
        }

        /* E. NASG Anti-Shock Garment: Subtle blue compression wrap band over lower limbs */
        if (S.did.nasg !== undefined) {
          g.fillStyle = 'rgba(72, 168, 240, 0.28)';
          g.strokeStyle = '#62c1f5';
          g.lineWidth = 2;
          g.beginPath();
          g.ellipse(bedCenterX + 68, bedBaseY - targetH * 0.34, 72, 26, -0.28, 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }

        /* F. Kompresi Aorta Aktif: Pulsing downward compression target on epigastrium */
        if (S.aortaOn) {
          const ax = Math.round(bedCenterX - 18);
          const ay = Math.round(bedBaseY - targetH * 0.56);
          const pulse = 1 + 0.16 * Math.sin(clockT * 6);
          g.fillStyle = 'rgba(255, 100, 108, 0.88)';
          g.strokeStyle = '#08131f';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(ax, ay, 11 * pulse, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          g.fillStyle = '#fff'; g.font = '900 11px system-ui, sans-serif'; g.textAlign = 'center';
          g.fillText('↓', ax, ay + 4);
          g.textAlign = 'left';
        }

        /* G. Transient Burst FX Popups (Large, bold, super readable!) */
        bayFxQueue = bayFxQueue.filter(fx => (clockT - fx.startT) < fx.dur);
        for (const fx of bayFxQueue) {
          const p = (clockT - fx.startT) / fx.dur;
          const alpha = p < 0.15 ? p / 0.15 : p > 0.72 ? (1 - p) / 0.28 : 1;
          const fy = Math.round(bedBaseY - targetH * 0.78 - p * 44);
          const fxX = Math.round(bedCenterX - 10);
          g.save();
          g.globalAlpha = Math.max(0, Math.min(1, alpha));
          g.font = '800 15px system-ui, sans-serif';
          const tw = Math.ceil(g.measureText(fx.label).width) + 24;
          g.fillStyle = 'rgba(8, 17, 29, 0.95)';
          g.beginPath(); g.roundRect(fxX - tw / 2, fy - 17, tw, 30, 8); g.fill();
          g.strokeStyle = fx.color; g.lineWidth = 2.2; g.stroke();
          g.fillStyle = fx.color; g.textAlign = 'center';
          g.fillText(fx.label, fxX, fy + 3);
          g.restore();
        }

        // Expressive clinical status mini-icon floating subtly beside patient's head
        if (vst.key === 'distress' || vst.key === 'shock') {
          const bp = Math.sin(clockT * 4.5);
          const bx = Math.round(dx + targetW * 0.28);
          const by = Math.round(dy + targetH * 0.13 + bp * 3);
          g.fillStyle = vst.key === 'shock' ? 'rgba(255, 85, 95, 0.92)' : 'rgba(255, 190, 75, 0.92)';
          g.strokeStyle = '#08131f';
          g.lineWidth = 2;
          g.beginPath(); g.roundRect(bx - 12, by - 12, 24, 22, 6); g.fill(); g.stroke();
          g.fillStyle = '#08131f'; g.font = '900 13px system-ui, sans-serif'; g.textAlign = 'center';
          g.fillText(vst.key === 'shock' ? '!!' : '!', bx, by + 4);
          g.textAlign = 'left';
        }
        g.restore();

        /* Live Pixel-Art Sweat Droplets on patient's face when distressed/shocked */
        if (vst.sweat > 0.1) {
          for (const sd of sweatDrops) {
            const p = (clockT * 0.75 + sd.ph) % 1;
            const sx = bedCenterX + sd.ox;
            const sy = bedBaseY - targetH * 0.56 + sd.oy + p * 24;
            g.fillStyle = `rgba(145, 224, 255, ${(vst.sweat * (1 - p * p)).toFixed(2)})`;
            g.fillRect(Math.round(sx), Math.round(sy), 5, 7);
            g.fillStyle = `rgba(255, 255, 255, ${(vst.sweat * (1 - p)).toFixed(2)})`;
            g.fillRect(Math.round(sx + 1), Math.round(sy + 1), 2, 2);
          }
        }

        /* Live Shivering Pixel Motion Lines next to patient's shoulder during shock (bed itself never shakes!) */
        if (vst.shiver > 0.5 && Math.sin(clockT * 18) > 0) {
          g.strokeStyle = 'rgba(205, 232, 255, 0.72)';
          g.lineWidth = 2.5;
          g.beginPath();
          g.moveTo(bedCenterX - 135, bedBaseY - targetH * 0.74);
          g.lineTo(bedCenterX - 145, bedBaseY - targetH * 0.66);
          g.moveTo(bedCenterX - 148, bedBaseY - targetH * 0.78);
          g.lineTo(bedCenterX - 158, bedBaseY - targetH * 0.68);
          g.stroke();
        }

        /* Active Falling Pixel Blood Drips from bed into calibrated drape */
        if (!OBSIM.api.controlled()) {
          const dripSpeed = OBSIM.dom.clamp(S.rate / 36, 0.4, 2.5);
          for (const bd of bloodDrops) {
            const p = (clockT * dripSpeed + bd.ph) % 1;
            const bx = bedCenterX + bd.ox;
            const by = bedBaseY - 122 + bd.oy + p * 82;
            g.fillStyle = '#c41222';
            g.fillRect(Math.round(bx), Math.round(by), 5, 8);
            g.fillStyle = '#ff6b75';
            g.fillRect(Math.round(bx + 1), Math.round(by + 1), 2, 2);
          }
        }

        /* Active Intervention Indicators neatly aligned above bed (never overlapping face/hotspots) */
        const activeTags = [];
        if (S.did.o2 !== undefined) activeTags.push({ txt: 'O₂ 10 L/m', col: '#58bef5' });
        if (S.t < S.massageUntil && S.c.dx.tone) activeTags.push({ txt: 'MASASE FUNDUS', col: '#46dc8e' });
        if (S.kbiOn) activeTags.push({ txt: 'KBI AKTIF', col: '#ffbd4a' });
        if (S.aortaOn) activeTags.push({ txt: 'KOMPRESI AORTA', col: '#ff646c' });
        if (S.did.ubt !== undefined) activeTags.push({ txt: 'UBT TERPASANG', col: '#46dc8e' });
        if (S.did.nasg !== undefined) activeTags.push({ txt: 'NASG', col: '#62c1f5' });
        if (S.did.warmer !== undefined) activeTags.push({ txt: 'WARMER', col: '#ffbd4a' });

        if (activeTags.length) {
          let tx = Math.round(bedCenterX - 185);
          const ty = Math.round(bedBaseY - targetH - 20);
          g.font = '800 10.5px system-ui, sans-serif';
          for (const tg of activeTags) {
            const tw = Math.ceil(g.measureText(tg.txt).width) + 14;
            g.fillStyle = 'rgba(8, 17, 29, 0.90)';
            g.fillRect(tx, ty - 11, tw, 20);
            g.strokeStyle = tg.col; g.lineWidth = 1.5;
            g.strokeRect(tx, ty - 11, tw, 20);
            g.fillStyle = tg.col; g.textAlign = 'center';
            g.fillText(tg.txt, tx + tw / 2, ty + 3);
            tx += tw + 6;
          }
          g.textAlign = 'left';
        }
      }

      /* LAYER 3.5: Foreground Bedside Team (proportionate ~245px scale + lively task choreography!) */
      if (staffReady) {
        const fPx = px0 * 1.05;
        const fPy = py0 * 1.05;
        const emBusy = S.kbiOn || S.aortaOn || (S.t < S.massageUntil);
        const mwBusy = (S.t < S.massageUntil) || (S.did.foley !== undefined && !OBSIM.api.controlled()) || S.did.weigh !== undefined;
        const emBadge = S.kbiOn ? '✊ KBI Aktif'
          : S.aortaOn ? '✋ Kompresi Aorta'
          : (S.t < S.massageUntil && S.c.dx.tone) ? '✋ Masase Fundus' : '';
        const mwBadge = (S.t < S.massageUntil && !S.kbiOn) ? '✋ Bantu Masase'
          : S.did.foley !== undefined && S.t - S.did.foley < 90 ? '📋 Pantau Urin' : '';

        // Bidan (left bedside — subtly moves between crash cart and bed, nameplate clear of bottom bar!)
        drawStaffMember(
          g, STAFF.midwife,
          Math.round(cxMid - 375 + fPx),
          Math.round(548 + fPy),
          234,
          { busy: mwBusy, phase: 2.4, label: 'Bidan', accent: '#4de2e2', actionBadge: mwBadge, patrolX: mwBusy ? 14 : Math.sin(clockT * 0.8) * 6 }
        );

        // Dokter Jaga (leading bedside left-front — leans in actively during procedures!)
        drawStaffMember(
          g, STAFF.em_doctor,
          Math.round(cxMid - 246 + fPx),
          Math.round(542 + fPy),
          244,
          { busy: emBusy, phase: 0.2, label: 'Dokter Jaga', accent: '#46dc8e', actionBadge: emBadge, patrolX: emBusy ? 16 : 0 }
        );

        // Konsulen Obsgyn (smoothly walks in on right when "Panggil Bantuan" is activated!)
        if (S.did.help !== undefined) {
          obgynEnter = Math.min(1, obgynEnter + dt * 1.2);
          const easeOut = 1 - Math.pow(1 - obgynEnter, 3);
          const obX = Math.round(CW + 80 - easeOut * (CW + 80 - (cxMid + 318)) + fPx);
          const obBadge = obgynEnter > 0.95 ? (OBSIM.api.controlled() ? '✓ Evaluasi Stabil' : '🩺 Supervisi PPH') : '';
          drawStaffMember(
            g, STAFF.obgyn,
            obX,
            Math.round(544 + fPy),
            246,
            { busy: obgynEnter < 0.98 || OBSIM.api.shockIndex() >= 1.2, phase: 3.1, label: 'Konsulen Obsgyn', accent: '#f2c063', actionBadge: obBadge, alpha: Math.min(1, obgynEnter * 1.6) }
          );
        } else {
          obgynEnter = 0;
        }
      }

      /* LAYER 4: Foreground Depth Tray Silhouette (depth 1.45x for tactile 2.5D parallax!) */
      const tray = buildFgTray();
      g.save();
      g.globalAlpha = 0.78;
      g.drawImage(tray, Math.round(-22 + px0 * 1.45), Math.round(CH - 118 + py0 * 1.45), 186, 106);
      g.restore();

      /* LAYER 5: Atmospheric Vignette & Red Shock Pulse Overlay */
      const vig = g.createRadialGradient(CW * 0.5, CH * 0.52, 260, CW * 0.5, CH * 0.52, Math.max(CW, CH) * 0.65);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(4, 10, 18, 0.54)');
      g.fillStyle = vig;
      g.fillRect(0, 0, CW, CH);

      if (S.sbp < 90 || OBSIM.api.shockIndex() >= 1.3) {
        const a = 0.05 + 0.06 * Math.abs(Math.sin(clockT * 3.8));
        g.fillStyle = `rgba(215, 18, 34, ${a.toFixed(3)})`;
        g.fillRect(0, 0, CW, CH);
      }

      /* Sync interactive hotspot coordinates directly to the unstretched bedCenterX on ANY aspect ratio! */
      const hotPos = {
        abcde:   [bedCenterX - 135, 316],
        fundus:  [bedCenterX + 8,   386],
        genital: [bedCenterX + 62,  462],
        iv:      [bedCenterX - 102, 424]
      };
      for (const k of Object.keys(hotPos)) {
        const btn = document.querySelector(`#bayHotLayer .hot[data-k="${k}"]`);
        if (btn) {
          btn.style.left = ((hotPos[k][0] / CW) * 100).toFixed(2) + '%';
          btn.style.top  = ((hotPos[k][1] / CH) * 100).toFixed(2) + '%';
        }
      }
    }
    rafId = requestAnimationFrame(renderFrame);
  }

  /* ---------- View Export ---------- */
  OBSIM.VIEWS.bay = {
    render(el) {
      initSprites();
      const { $, $$ } = OBSIM.dom;

      el.innerHTML = `<div class="bay-shell" id="bayShell">
        <canvas class="bay-canvas" id="bayCanvas" width="${CW}" height="${CH}" aria-label="Ruang resusitasi 2.5D IGD RS Cipto Mangunkusumo"></canvas>

        <div class="bay-state-pill" id="bayStatePill">
          <b id="bayStateTitle">Memuat…</b>
          <span id="bayStateDesc" class="muted"></span>
        </div>

        <button class="hot-toggle" id="bayPinToggle" title="Tampilkan atau sembunyikan label titik periksa">Label Pin: Hover</button>

        <div class="bay-hotlayer" id="bayHotLayer">
          <button class="hot" data-k="abcde" style="left:32%;top:46%" aria-label="Primary Survey ABCDE" title="Survei ABCDE"><i></i><span>Survei ABCDE</span></button>
          <button class="hot" data-k="fundus" style="left:49%;top:57%" aria-label="Palpasi Fundus" title="Palpasi Fundus"><i></i><span>Fundus</span></button>
          <button class="hot" data-k="genital" style="left:55%;top:71%" aria-label="Pemeriksaan Inspekulo" title="Inspekulo"><i></i><span>Inspekulo</span></button>
          <button class="hot" data-k="iv" style="left:36%;top:64%" aria-label="Pasang Akses IV" title="Pasang Akses IV"><i></i><span>Akses IV</span></button>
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
      const onMove = e => {
        const r = shell.getBoundingClientRect();
        cam.aimX = OBSIM.dom.clamp((e.clientX - r.left) / r.width - 0.5, -0.5, 0.5);
        cam.aimY = OBSIM.dom.clamp((e.clientY - r.top) / r.height - 0.5, -0.5, 0.5);
      };
      shell.addEventListener('pointermove', onMove);
      shell.addEventListener('pointerleave', () => { cam.aimX = null; cam.aimY = null; });

      $$('.hot', el).forEach(b => { b.onclick = () => OBSIM.api.run(b.dataset.k); });
      $('#bayDrapeBtn', el).onclick = () => OBSIM.api.setView('scale');
      const pinBtn = $('#bayPinToggle', el), hl = $('#bayHotLayer', el);
      pinBtn.onclick = () => {
        const on = hl.classList.toggle('show-labels');
        pinBtn.classList.toggle('on', on);
        pinBtn.textContent = on ? 'Label Pin: Tampil' : 'Label Pin: Hover';
      };

      if (!rafId) rafId = requestAnimationFrame(renderFrame);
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
          S.kbiOn && 'KBI aktif',
          S.aortaOn && 'kompresi aorta',
          S.t < S.massageUntil && S.c.dx.tone && 'masase fundus',
          S.did.ubt !== undefined && 'UBT terpasang'
        ].filter(Boolean).join(' · ');
        tm.innerHTML = `<b>Tim Resusitasi:</b> Dokter jaga, bidan, perawat${S.did.help !== undefined ? ', Obsgyn, Anestesi' : ''}${active ? `<br><span class="c-good">${active}</span>` : ''}`;
      }
    }
  };
})(window);
