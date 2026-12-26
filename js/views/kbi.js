/* ============================================================================
 * OB-SIM PPH — Interactive Animated Bimanual Uterine Compression (KBI)
 * Uses real layered Netter/Williams medical textbook cutout sprites from
 * kbi_sagittal.jpg so the actual surgical-gloved INTERNAL FIST slides into the
 * anterior fornix, the EXTERNAL HAND presses down behind the fundus, and the
 * striated POSTPARTUM UTERUS physically compresses between both hands at 60 FPS!
 * ============================================================================ */
(function (global) {
  'use strict';
  const OBSIM = (global.OBSIM = global.OBSIM || {});

  const W = 1200, H = 900;
  let kbiPressure = 110; // Target zone: 100–120 mmHg
  let kbiZoom = 1.0;

  /* Layered textbook cutout buffers built once from kbi_sagittal.jpg */
  let layersReady = false;
  let basePelvisCv = null;
  let extHandCv = null;
  let intFistCv = null;
  let uterusCv = null;

  /* Smooth 60 FPS animation state */
  let rafId = null;
  let lastTs = 0;
  let animT = 0;
  let engage = 0;       // 0 = standby poised, 1 = actively pressing KBI
  let holdBoost = 0;    // Extra rhythmic compression pulse when clicking "Tahan +1 mnt"

  /* Exact anatomical polygon paths in 1200 x 900 coordinate space of kbi_sagittal.jpg */
  function pathExtHand(g) {
    g.beginPath();
    g.moveTo(352, 442);
    g.bezierCurveTo(334, 375, 342, 290, 392, 240);
    g.bezierCurveTo(432, 198, 515, 200, 588, 188);
    g.lineTo(758, 36);
    g.lineTo(905, 138);
    g.lineTo(752, 286);
    g.bezierCurveTo(676, 326, 616, 336, 548, 330);
    g.bezierCurveTo(474, 324, 424, 344, 396, 384);
    g.quadraticCurveTo(380, 434, 352, 442);
    g.closePath();
  }

  function pathIntFist(g) {
    g.beginPath();
    g.moveTo(564, 445);
    g.bezierCurveTo(566, 396, 622, 384, 686, 396);
    g.bezierCurveTo(748, 408, 782, 456, 845, 470);
    g.lineTo(1195, 428);
    g.lineTo(1195, 616);
    g.lineTo(845, 608);
    g.bezierCurveTo(758, 612, 668, 616, 616, 586);
    g.bezierCurveTo(582, 560, 558, 502, 564, 445);
    g.closePath();
  }

  function pathUterus(g) {
    g.beginPath();
    g.moveTo(430, 334);
    g.bezierCurveTo(516, 332, 566, 390, 568, 458);
    g.bezierCurveTo(570, 520, 608, 568, 602, 606);
    g.bezierCurveTo(576, 632, 518, 628, 466, 580);
    g.bezierCurveTo(392, 518, 364, 448, 376, 390);
    g.bezierCurveTo(384, 354, 404, 334, 430, 334);
    g.closePath();
  }

  function buildCutoutLayers(img) {
    if (layersReady) return;

    const makeLayer = pathFn => {
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.save();
      pathFn(g);
      g.clip();
      g.drawImage(img, 0, 0, W, H);
      g.restore();
      return c;
    };

    extHandCv = makeLayer(pathExtHand);
    intFistCv = makeLayer(pathIntFist);
    uterusCv  = makeLayer(pathUterus);

    // Smoothly feather far-right forearm edge on internal fist into transparency so sliding never shows a hard edge!
    const fg = intFistCv.getContext('2d');
    fg.globalCompositeOperation = 'destination-in';
    const fadeR = fg.createLinearGradient(960, 0, 1140, 0);
    fadeR.addColorStop(0, 'rgba(0,0,0,1)');
    fadeR.addColorStop(1, 'rgba(0,0,0,0)');
    fg.fillStyle = fadeR;
    fg.fillRect(960, 0, 240, H);
    fg.globalCompositeOperation = 'source-over';

    /* Build clean base pelvis plate with hands' rest footprint softly painted into matching dark clinical vault/bg
       so when the hands retract slightly in standby mode there are zero ghost duplicate hands! */
    basePelvisCv = document.createElement('canvas');
    basePelvisCv.width = W; basePelvisCv.height = H;
    const bg = basePelvisCv.getContext('2d');
    bg.drawImage(img, 0, 0, W, H);

    // Softly paint dark slate-navy clinical backdrop where the external forearm/hand lifts off
    bg.save();
    bg.filter = 'blur(8px)';
    bg.fillStyle = '#0c1f2c';
    bg.beginPath();
    bg.moveTo(340, 290);
    bg.lineTo(758, 22);
    bg.lineTo(920, 138);
    bg.lineTo(745, 292);
    bg.quadraticCurveTo(600, 315, 420, 305);
    bg.closePath();
    bg.fill();
    bg.restore();

    // Softly paint dark shadowed anterior vaginal fornix recess behind the internal fist
    bg.save();
    bg.filter = 'blur(6px)';
    const vagGrad = bg.createRadialGradient(660, 505, 25, 700, 510, 195);
    vagGrad.addColorStop(0, '#4f1220');
    vagGrad.addColorStop(0.65, '#782232');
    vagGrad.addColorStop(1, 'rgba(120, 34, 50, 0)');
    bg.fillStyle = vagGrad;
    bg.beginPath();
    bg.ellipse(690, 506, 155, 86, 0.04, 0, Math.PI * 2);
    bg.fill();
    bg.restore();

    // Softly cover right forearm strip with dark clinical edge fade so sliding fist looks seamless
    bg.save();
    bg.filter = 'blur(10px)';
    const edgeG = bg.createLinearGradient(830, 520, 1120, 520);
    edgeG.addColorStop(0, 'rgba(90, 38, 42, 0.72)');
    edgeG.addColorStop(0.45, 'rgba(11, 28, 39, 0.94)');
    edgeG.addColorStop(1, '#081822');
    bg.fillStyle = edgeG;
    bg.fillRect(830, 425, 310, 195);
    bg.restore();

    // Soft dark endometrial/peritoneal shadow behind moving uterus so uterine squeezing shows clean contour
    bg.save();
    bg.filter = 'blur(10px)';
    bg.fillStyle = 'rgba(72, 22, 30, 0.85)';
    pathUterus(bg);
    bg.fill();
    bg.restore();

    layersReady = true;
  }

  function ensureLayers() {
    if (layersReady) return;
    const img = new Image();
    img.onload = () => buildCutoutLayers(img);
    img.src = OBSIM.KBI_PLATE_URL || 'assets/kbi/kbi_sagittal.jpg';
  }

  /* ---------- 60 FPS Live Moving-Hands & Compressing-Uterus Renderer ---------- */
  function renderKbiFrame(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0);
    lastTs = ts;
    const S = OBSIM.S;
    const cv = document.getElementById('kbiAnimCanvas');

    if (cv && S && S.view === 'kbi') {
      if (!OBSIM.api.modalOpen()) {
        animT += dt;
        const targetEng = S.kbiOn ? 1 : 0;
        engage += (targetEng - engage) * Math.min(1, dt * 5.2);
        if (holdBoost > 0) holdBoost = Math.max(0, holdBoost - dt * 0.65);
      }

      const g = cv.getContext('2d');
      g.clearRect(0, 0, W, H);
      g.fillStyle = '#081822';
      g.fillRect(0, 0, W, H);

      if (layersReady) {
        const clamp = OBSIM.dom.clamp;
        const tone = S.c.dx.tone ? S.tone : 0.92;
        const pNorm = clamp((kbiPressure - 40) / 110, 0, 1); // 0 @ 40 mmHg -> 0.64 @ 110 mmHg -> 1 @ 150 mmHg
        const activePress = engage * (0.35 + pNorm * 0.65);
        const inTarget = S.kbiOn && kbiPressure >= 100 && kbiPressure <= 120;
        const tooHigh = S.kbiOn && kbiPressure > 130;

        // Rhythmic manual squeezing cycle when KBI is engaged (intensifies during "Tahan +1 mnt"!)
        const rhythm = engage * (0.5 + 0.5 * Math.sin(animT * (holdBoost > 0 ? 7.5 : 3.6))) * (0.28 + holdBoost * 0.55);
        const tremble = (tooHigh && engage > 0.6) ? Math.sin(animT * 52) * 2.4 : 0;

        /* 1. Base Sagittal Pelvis Cutaway */
        g.drawImage(basePelvisCv, 0, 0, W, H);

        /* 2. Striated Postpartum Uterus — PHYSICALLY COMPRESSES & FIRMS BETWEEN BOTH HANDS! */
        const boggyExpand = (1 - tone) * 0.085; // Boggy uterus swells slightly larger
        const squeezeAxis = activePress * 0.14 + rhythm * 0.055; // Compressed perpendicular to cavity!
        g.save();
        g.translate(485, 482);
        g.rotate(-0.50);
        // Scale horizontally (wall-to-wall compression thickness) vs vertically (slight elongation under squeeze)
        const sx = 1 + boggyExpand - squeezeAxis;
        const sy = 1 + boggyExpand * 0.5 - (tone * 0.06) + squeezeAxis * 0.25;
        g.scale(sx, sy);
        g.rotate(0.50);
        g.translate(-485, -482);
        g.drawImage(uterusCv, 0, 0, W, H);

        // Subtle contraction color feedback on compressed uterus
        if (activePress > 0.2) {
          g.save();
          pathUterus(g);
          g.clip();
          g.fillStyle = inTarget
            ? `rgba(70, 220, 142, ${(0.08 + rhythm * 0.12).toFixed(3)})`
            : tooHigh
              ? `rgba(255, 95, 105, ${(0.12 + rhythm * 0.10).toFixed(3)})`
              : `rgba(255, 189, 74, ${(0.07 + rhythm * 0.08).toFixed(3)})`;
          g.fillRect(350, 315, 280, 330);
          g.restore();
        }
        g.restore();

        /* 3. EXTERNAL GLOVED HAND — Physically descends & presses behind uterine fundus! */
        const extRestX = 18, extRestY = -28, extRestRot = -0.07;
        const extPressX = -10 - activePress * 12 - rhythm * 5 + tremble;
        const extPressY = 4 + activePress * 22 + rhythm * 10;
        const extPressRot = 0.02 + activePress * 0.05 + rhythm * 0.025;
        const curExtX = extRestX + (extPressX - extRestX) * engage;
        const curExtY = extRestY + (extPressY - extRestY) * engage;
        const curExtRot = extRestRot + (extPressRot - extRestRot) * engage;

        g.save();
        g.translate(580 + curExtX, 240 + curExtY);
        g.rotate(curExtRot);
        g.translate(-580, -240);
        g.drawImage(extHandCv, 0, 0, W, H);
        g.restore();

        /* 4. INTERNAL VAGINAL FIST — Physically slides inward into anterior fornix & pushes UPWARD! */
        const fistRestX = 44, fistRestY = 14, fistRestRot = 0.05;
        const fistPressX = -6 - activePress * 22 - rhythm * 10 + tremble;
        const fistPressY = -4 - activePress * 20 - rhythm * 9;
        const fistPressRot = -0.02 - activePress * 0.06 - rhythm * 0.03;
        const curFistX = fistRestX + (fistPressX - fistRestX) * engage;
        const curFistY = fistRestY + (fistPressY - fistRestY) * engage;
        const curFistRot = fistRestRot + (fistPressRot - fistRestRot) * engage;

        g.save();
        g.translate(675 + curFistX, 505 + curFistY);
        g.rotate(curFistRot);
        g.translate(-675, -505);
        g.drawImage(intFistCv, 0, 0, W, H);
        g.restore();
      }
    }
    rafId = requestAnimationFrame(renderKbiFrame);
  }

  function buildKbiSVG() {
    return `<svg class="kbi-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <filter id="kbiGlow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="7" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>

      <!-- Dynamic uterine tone contour -->
      <ellipse id="kbiUterusRing" cx="485" cy="482" rx="90" ry="150" transform="rotate(-29 485 482)"
        fill="none" stroke="#ff646c" stroke-width="5.5" stroke-dasharray="14 10" opacity="0.68" filter="url(#kbiGlow)"/>

      <!-- Retained placental cotyledon mass inside endometrial cavity (Kasus 01 TISSUE) -->
      <g id="kbiTissue" style="display:none">
        <path d="M462 418q18-16 32 4q16 20 8 44q-12 24-32 10q-20-16-8-58z" fill="#4a0414" stroke="#ff98a0" stroke-width="3.5"/>
        <text x="368" y="454" text-anchor="end" fill="#ff98a0" font-size="18" font-weight="800" font-family="system-ui,sans-serif" style="paint-order:stroke;stroke:#07131d;stroke-width:5px">Sisa Plasenta!</text>
      </g>

      <!-- Bladder fullness indicator -->
      <g id="kbiBladderTag">
        <ellipse id="kbiBladderOval" cx="786" cy="402" rx="42" ry="24" transform="rotate(38 786 402)" fill="rgba(255,189,74,0.20)" stroke="#ffbd4a" stroke-width="3" stroke-dasharray="8 6"/>
        <text id="kbiBladderTxt" x="855" y="344" text-anchor="middle" fill="#ffbd4a" font-size="16.5" font-weight="800" font-family="system-ui,sans-serif" style="paint-order:stroke;stroke:#07131d;stroke-width:5px">Vesika Penuh</text>
      </g>

      <!-- Active bleeding stream out of cervical os along vaginal wall -->
      <g id="kbiBleedStream">
        <path id="kbiFlowMain" class="flow-body" d="M510 510C545 572 585 612 660 622C740 632 825 588 925 578" style="stroke-width:11px"/>
        <path class="flow-shine" d="M510 510C545 572 585 612 660 622C740 632 825 588 925 578"/>
      </g>

      <!-- Dynamic Compression Force Vector Arrows -->
      <g id="kbiArrows" style="display:none">
        <g id="kbiExtArrow" transform="translate(454 300) rotate(22)">
          <path d="M-10 -44H10V4H22L0 34L-22 4H-10Z" fill="#46dc8e" stroke="#07131d" stroke-width="3.5"/>
        </g>
        <g id="kbiIntArrow" transform="translate(612 478) rotate(-112)">
          <path d="M-10 -38H10V4H22L0 34L-22 4H-10Z" fill="#46dc8e" stroke="#07131d" stroke-width="3.5"/>
        </g>
        <text id="kbiForceLbl" x="556" y="232" text-anchor="middle" fill="#79f2b3" font-size="18" font-weight="800" font-family="system-ui,sans-serif" style="paint-order:stroke;stroke:#07131d;stroke-width:5px">KOMPRESI AKTIF · 110 mmHg</text>
      </g>

      <text x="348" y="512" text-anchor="end" fill="#edf4fc" font-size="17" font-weight="700" font-family="system-ui,sans-serif" style="paint-order:stroke;stroke:#07131d;stroke-width:5px" id="kbiUtLbl">Uterus Atonia (Boggy)</text>
      <text x="690" y="665" text-anchor="middle" fill="#bfe3ff" font-size="16.5" font-weight="700" font-family="system-ui,sans-serif" style="paint-order:stroke;stroke:#07131d;stroke-width:5px">Kepalan di Forniks Anterior</text>
    </svg>`;
  }

  OBSIM.VIEWS.kbi = {
    render(el) {
      ensureLayers();
      const S = OBSIM.S, api = OBSIM.api, { $ } = OBSIM.dom;

      el.innerHTML = `<div class="kbi-shell">
        <div class="kbi-stage">
          <div class="kbi-plate" id="kbiPlate">
            <canvas class="kbi-base" id="kbiAnimCanvas" width="${W}" height="${H}" aria-label="Animasi interaktif kompresi bimanual interna"></canvas>
            ${buildKbiSVG()}
          </div>

          <div class="kbi-hud-tl">
            <div class="kbi-hud-title">Respon Uterus &amp; Tekanan</div>
            <div class="mlabel"><span>Tonus Uterus</span><b id="ktonet">0%</b></div>
            <div class="meter"><i id="ktone"></i></div>
            <div class="muted" style="font-size:0.8em" id="ktoneword">Lembek (boggy)</div>
            <div class="mlabel" style="margin-top:2px"><span>Tekanan KBI</span><b id="kpressv">0 mmHg</b></div>
            <div class="meter"><i id="kpressbar"></i><span class="tzone" title="Target 100–120 mmHg"></span></div>
            <div style="font-size:0.78em" id="kpressnote" class="muted">Target: 100–120 mmHg</div>
          </div>

          <div class="kbi-hud-tr">
            <div class="kbi-hud-title">Aliran Perdarahan</div>
            <div class="mlabel"><span>Laju Darah</span><b id="kratet">0 mL/mnt</b></div>
            <div class="meter"><i id="krate"></i></div>
            <div class="mlabel"><span>Durasi KBI</span><b id="ktime">00:00</b></div>
            <div style="font-size:0.79em;line-height:1.28" class="muted" id="khint"></div>
          </div>

          <div class="spec-drape-badge" title="Volume darah di drape terkalibrasi">
            <div class="spec-drape-bar"><i id="kbiDrapeFill"></i></div>
            <div>
              <div class="muted" style="font-size:0.85em">Drape</div>
              <b class="num" id="kbiDrapeVal">0 mL</b>
            </div>
          </div>
        </div>

        <div class="kbi-toolbar">
          <div class="spec-zoom" title="Zoom in / Zoom out tampilan KBI">
            <button id="kbiZoomOut" aria-label="Zoom out">−</button>
            <span class="num" id="kbiZoomVal">100%</span>
            <button id="kbiZoomIn" aria-label="Zoom in">+</button>
            <button id="kbiZoomReset" aria-label="Reset zoom" title="Reset ke 100%">↺</button>
          </div>
          <div class="kbi-slider-wrap">
            <span>Tekanan:</span>
            <input type="range" id="kbiSlider" min="40" max="150" step="5" value="${kbiPressure}" aria-label="Atur tekanan kompresi bimanual dalam mmHg">
            <b class="num" id="kbiSliderVal">${kbiPressure} mmHg</b>
          </div>
          <div class="kbi-toolbar-btns">
            <button class="sbtn primary" id="kbiBtn">Mulai Kompresi (KBI)</button>
            <button class="sbtn warn" id="kbiHoldBtn" title="Pertahankan tekanan KBI selama 1 menit simulasi">Tahan KBI (+1 mnt)</button>
            <button class="sbtn" id="kbiMass">Masase Fundus</button>
            <button class="sbtn" id="kbiBack">Kembali</button>
          </div>
        </div>
      </div>`;

      const applyZoom = z => {
        kbiZoom = OBSIM.dom.clamp(Math.round(z * 10) / 10, 0.8, 2.2);
        const pl = $('#kbiPlate', el);
        if (pl) pl.style.transform = `scale(${kbiZoom})`;
        const zv = $('#kbiZoomVal', el);
        if (zv) zv.textContent = Math.round(kbiZoom * 100) + '%';
      };
      applyZoom(kbiZoom);
      $('#kbiZoomIn', el).onclick = () => applyZoom(kbiZoom + 0.2);
      $('#kbiZoomOut', el).onclick = () => applyZoom(kbiZoom - 0.2);
      $('#kbiZoomReset', el).onclick = () => applyZoom(1.0);
      el.querySelector('.kbi-stage').addEventListener('wheel', e => {
        e.preventDefault();
        applyZoom(kbiZoom + (e.deltaY < 0 ? 0.15 : -0.15));
      }, { passive: false });

      $('#kbiSlider', el).oninput = e => {
        kbiPressure = +e.target.value;
        $('#kbiSliderVal', el).textContent = kbiPressure + ' mmHg';
        OBSIM.VIEWS.kbi.update();
      };

      $('#kbiBtn', el).onclick = () => {
        if (S.kbiOn) {
          S.kbiOn = false;
          api.log('Kompresi bimanual interna dilepas.', 'warn');
          api.renderAll();
          return;
        }
        if (!S.c.dx.tone) {
          api.toast('Tidak Diindikasikan', 'Uterus sudah keras berkontraksi. KBI tidak menghentikan perdarahan trauma jalan lahir; periksa Inspekulo.');
          return;
        }
        if (S.did.kbi !== undefined) {
          S.kbiOn = true;
          holdBoost = 1;
          api.spendActionTime('kbi_start');
          api.log('Kompresi bimanual interna dilanjutkan.', 'good');
          api.renderAll();
          return;
        }
        api.choose('Teknik Kompresi Bimanual Interna (KBI)', 'Tentukan penempatan kedua tangan sebelum menekan.', [
          ['Kepalan tangan di forniks anterior; tangan luar menekan dinding posterior korpus uterus ke arah kepalan', () => {
            api.mark('kbi'); S.kbiOn = true; S.kbiSec = 0; holdBoost = 1;
            api.spendActionTime('kbi_start');
            api.log('Kompresi bimanual interna dimulai (forniks anterior + dinding posterior korpus).', 'good');
          }],
          ['Kepalan di forniks posterior; tangan luar menekan segmen bawah rahim', () => {
            api.toast('Posisi Belum Tepat', 'Uterus tidak terjepit optimal. Kepalan masuk ke forniks anterior, tangan luar di dinding posterior korpus.', 'bad');
          }],
          ['Dua jari di dalam kavum uteri; tangan luar menekan fundus dari lateral', () => {
            api.toast('Posisi Belum Tepat', 'Ini bukan teknik KBI; kompresi terhadap miometrium tidak adekuat.', 'bad');
          }]
        ], 'KBI menjepit korpus rahim di antara 2 tangan: kepalan tangan dalam masuk ke FORNIKS ANTERIOR (cekungan depan vagina) mendorong ke atas, sementara tangan luar di perut menekan dinding posterior rahim ke arah kepalan.');
      };

      $('#kbiHoldBtn', el).onclick = () => {
        if (!S.kbiOn) return api.toast('Mulai KBI Dulu', 'Aktifkan kompresi bimanual terlebih dahulu sebelum menahan tekanan.');
        holdBoost = 1.2;
        api.advanceTime(60);
        api.log(`KBI dipertahankan +1 menit (${kbiPressure} mmHg) — tonus uterus dievaluasi ulang.`, 'good');
        api.renderAll();
      };

      $('#kbiMass', el).onclick = () => api.run('massage');
      $('#kbiBack', el).onclick = () => api.setView('bay');

      if (!rafId) rafId = requestAnimationFrame(renderKbiFrame);
    },

    update() {
      const S = OBSIM.S, { $, clamp, mmss } = OBSIM.dom;
      const kt = $('#ktonet');
      if (!kt) return;

      const T = S.c.dx.tone ? S.tone : 0.92;
      const col = T >= 0.8 ? '#46dc8e' : T >= 0.5 ? '#ffbd4a' : '#ff646c';
      kt.textContent = Math.round(T * 100) + '%';
      const m = $('#ktone'); m.style.width = (T * 100) + '%'; m.style.background = col;
      $('#ktoneword').textContent = T >= 0.8 ? 'Keras, berkontraksi baik' : T >= 0.5 ? 'Mulai mengeras' : 'Lembek (boggy)';

      const pVal = S.kbiOn ? kbiPressure : 0;
      const inZone = S.kbiOn && pVal >= 100 && pVal <= 120;
      const tooHigh = S.kbiOn && pVal > 130;
      const arrowCol = inZone ? '#46dc8e' : tooHigh ? '#ff646c' : '#ffbd4a';

      $('#kpressv').textContent = pVal + ' mmHg';
      const pb = $('#kpressbar');
      pb.style.width = clamp(pVal / 150, 0, 1) * 100 + '%';
      pb.style.background = !S.kbiOn ? '#35587d' : arrowCol;
      const pn = $('#kpressnote');
      pn.className = !S.kbiOn ? 'muted' : inZone ? 'c-good' : tooHigh ? 'c-bad' : 'c-warn';
      pn.textContent = !S.kbiOn ? 'Target: 100–120 mmHg'
        : inZone ? '✓ Dalam zona target (100–120 mmHg)'
        : tooHigh ? 'Tekanan terlalu tinggi — turunkan ke 100–120'
        : 'Tekanan kurang optimal — naikkan ke 100–120';

      $('#kratet').textContent = Math.round(S.rate) + ' mL/mnt';
      const kr = $('#krate');
      kr.style.width = clamp(S.rate / S.c.rate, 0, 1) * 100 + '%';
      kr.style.background = OBSIM.api.controlled() ? '#46dc8e' : '#ff646c';
      $('#ktime').textContent = mmss(S.kbiSec);

      $('#khint').textContent = !S.kbiOn
        ? 'Tangan dalam posisi siaga. Klik "Mulai Kompresi (KBI)" untuk menekan uterus.'
        : (S.c.dx.tissue && !S.evac)
          ? 'Kontraksi mentok di ~55% — tampak sisa jaringan di kavum uteri! Evakuasi dahulu.'
          : (OBSIM.api.controlled() && T >= 0.8)
            ? 'Perdarahan terkendali & tonus keras. Pantau ulang setelah lepas perlahan.'
            : 'Tangan menekan aktif! Gunakan "Tahan KBI (+1 mnt)" atau pastikan uterotonik masuk.';

      const b = $('#kbiBtn');
      b.textContent = S.kbiOn ? 'Lepaskan Kompresi' : 'Mulai Kompresi (KBI)';
      b.className = 'sbtn ' + (S.kbiOn ? 'stop' : 'primary');

      const hb = $('#kbiHoldBtn');
      if (hb) {
        hb.disabled = !S.kbiOn;
        hb.style.display = S.timeMode === 'action' ? '' : 'none';
      }

      const ring = $('#kbiUterusRing');
      if (ring) {
        ring.setAttribute('stroke', col);
        ring.setAttribute('stroke-dasharray', T >= 0.8 ? 'none' : '14 10');
      }
      const ul = $('#kbiUtLbl');
      if (ul) {
        ul.textContent = T >= 0.8 ? 'Uterus Keras (Kontraksi)' : T >= 0.5 ? 'Uterus Mulai Mengeras' : 'Uterus Atonia (Boggy)';
        ul.setAttribute('fill', col);
      }

      const tis = $('#kbiTissue');
      if (tis) tis.style.display = (S.c.dx.tissue && !S.evac) ? '' : 'none';

      const bFull = S.did.foley === undefined;
      const bo = $('#kbiBladderOval'), bt = $('#kbiBladderTxt');
      if (bo && bt) {
        bo.setAttribute('stroke', bFull ? '#ffbd4a' : '#46dc8e');
        bo.setAttribute('fill', bFull ? 'rgba(255,189,74,0.20)' : 'rgba(70,220,142,0.12)');
        bt.textContent = bFull ? 'Vesika Penuh (Kateter!)' : 'Vesika Kosong ✓';
        bt.setAttribute('fill', bFull ? '#ffbd4a' : '#79f2b3');
      }

      const live = !OBSIM.api.controlled();
      const bs = $('#kbiBleedStream'), fm = $('#kbiFlowMain');
      if (bs) bs.style.display = live ? '' : 'none';
      if (fm) fm.style.strokeWidth = (6 + clamp(S.rate / S.c.rate, 0, 1) * 14) + 'px';

      const arr = $('#kbiArrows');
      if (arr) {
        arr.style.display = S.kbiOn ? '' : 'none';
        const fl = $('#kbiForceLbl');
        if (fl) {
          fl.textContent = `KOMPRESI AKTIF · ${kbiPressure} mmHg`;
          fl.setAttribute('fill', arrowCol);
        }
        arr.querySelectorAll('path').forEach(p => p.setAttribute('fill', arrowCol));
      }

      const df = $('#kbiDrapeFill'), dv = $('#kbiDrapeVal');
      if (df) df.style.height = (clamp(S.drape / 1200, 0, 1) * 100).toFixed(1) + '%';
      if (dv) dv.textContent = Math.round(S.drape) + ' mL';
    }
  };
})(window);
