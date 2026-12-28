/* ============================================================================
 * OB-SIM PPH — Pictorial Visual Estimation (EBL) & Objective QBL Scale View
 * Calibrated directly against:
 * - Dr. dr. Yudianto Budi Saroyo, Sp.OG, Subsp. K.Fm, MPH (12 Mar 2025, Slide 72–77 & 82):
 *   * Pembalut bersalin (17 g): Gambar A (basah tengah memanjang) = 80 mL · Gambar B (jenuh penuh) = 150 mL
 *   * Underpad biasa (68 g):    Gambar C (basah luas ±65%) = 500 mL · Gambar D (jenuh penuh + 50 mL bekuan) = 750 mL
 *   * Baki ginjal (141 g):      Bekuan F = 50 mL, E = 100 mL · Cair G (½ penuh) = 300 mL, H (penuh) = 600 mL
 *   * Berat jenis darah: 1,030–1,060 g/cm³ (plasma 1,024–1,028 g/cm³)
 *   * Klasifikasi Perdarahan (Benedetti / B-Lynch) & EBV hamil = 100 mL/kgBB
 * - Bose P, Regan F, Paterson-Brown S (BJOG 2006;113:919–24) Pictorial Chart
 * - Begum et al. (IJGO 2025;171:933–950) FIGO Recommendations on Objective Blood Loss:
 *   * Formula eksak: (Berat basah − Berat kering) / 1,05 (ρ = 1,05 g/mL), praktis bedside 1 g ≈ 1 mL
 *   * Eksklusi cairan non-darah (ketuban, urin, irigasi) + pemantauan kumulatif 24 jam
 * ============================================================================ */
(function (global) {
  'use strict';
  const OBSIM = (global.OBSIM = global.OBSIM || {});

  /* Determine visual blood palette from case physiology */
  function bloodPalette(S) {
    if (S.c.dx.trauma) {
      return { main: '#cc1d2a', dark: '#8f101a', edge: '#e8434f', desc: 'merah segar (curiga arterial)' };
    }
    if (S.c.dx.thrombin) {
      return { main: '#7a121c', dark: '#46080f', edge: '#a83440', desc: 'gelap encer & rembesan sulit membeku' };
    }
    return { main: '#8e1420', dark: '#520a12', edge: '#b52836', desc: 'merah gelap disertai bekuan' };
  }

  /* Hemorrhage class helper — Slide 82 Dr. Yudianto */
  function getBloodLossClass(ml) {
    const list = OBSIM.QBL_CLASSES || [];
    for (const c of list) {
      if (ml <= c.maxMl) return c;
    }
    return list[list.length - 1] || { cls: 0, pct: '< 10%', line: 'Alert Line', tone: 'good', desc: '' };
  }

  /* 1. Calibrated Under-Buttocks Drape SVG (hides exact mL number during Step 1 visual guess) */
  function svgDrape(drapeMl, pal, showExact) {
    const pct = Math.min(1, Math.max(0.05, drapeMl / 1200));
    const fillH = Math.round(pct * 82);
    const fillY = 92 - fillH;
    const y300  = (92 - (300  / 1200) * 82).toFixed(1);
    const y500  = (92 - (500  / 1200) * 82).toFixed(1);
    const y1000 = (92 - (1000 / 1200) * 82).toFixed(1);
    return `<svg viewBox="0 0 110 104" class="qbl-svg" aria-hidden="true">
      <defs>
        <clipPath id="qblDrapeClip"><path d="M16 10 H94 L82 88 Q55 98 28 88 Z"/></clipPath>
      </defs>
      <path d="M16 10 H94 L82 88 Q55 98 28 88 Z" fill="rgba(165,212,240,0.12)" stroke="#7fa6c9" stroke-width="2"/>
      <g clip-path="url(#qblDrapeClip)">
        <rect x="10" y="${fillY}" width="90" height="${fillH + 14}" fill="${pal.main}"/>
        <ellipse cx="55" cy="${fillY}" rx="38" ry="3.5" fill="${pal.edge}" opacity="0.85"/>
        <ellipse cx="48" cy="${Math.min(88, fillY + 14)}" rx="12" ry="4" fill="${pal.dark}" opacity="0.55"/>
      </g>
      <line x1="20" y1="${y1000}" x2="88" y2="${y1000}" stroke="#93acc7" stroke-width="1.2" stroke-dasharray="3 2"/>
      <text x="90" y="${+y1000 + 3}" fill="#93acc7" font-size="8" font-family="monospace">1000</text>
      <line x1="22" y1="${y500}" x2="86" y2="${y500}" stroke="#ff646c" stroke-width="1.6" stroke-dasharray="4 2"/>
      <text x="89" y="${+y500 + 3}" fill="#ff7b82" font-size="8.5" font-weight="bold" font-family="monospace">500</text>
      <line x1="24" y1="${y300}" x2="84" y2="${y300}" stroke="#ffbd4a" stroke-width="1.6" stroke-dasharray="4 2"/>
      <text x="87" y="${+y300 + 3}" fill="#ffbd4a" font-size="8.5" font-weight="bold" font-family="monospace">300</text>
      ${showExact ? `<text x="55" y="42" text-anchor="middle" fill="#fff" font-size="12" font-weight="800" font-family="monospace">${Math.round(drapeMl)} mL</text>` : ''}
    </svg>`;
  }

  /* 2. Underpad (68 g) SVG calibrated to Dr. Yudianto Slide 74 (500 mL = ~65% area; 750 mL = 100% saturated) */
  function svgUnderpad(bloodMl, pal) {
    const ratio = Math.min(1, Math.max(0.12, bloodMl / 750));
    const rx = (14 + ratio * 33).toFixed(1);   // up to 47 (nearly full width of 94px pad)
    const ry = (9 + ratio * 23).toFixed(1);    // up to 32 (nearly full height of 64px pad)
    const rx2 = (9 + ratio * 26).toFixed(1);
    const ry2 = (6 + ratio * 18).toFixed(1);
    return `<svg viewBox="0 0 120 90" class="qbl-svg" aria-hidden="true">
      <rect x="8" y="8" width="104" height="74" rx="5" fill="#4f88b8" stroke="#7cb4e2" stroke-width="1.5"/>
      <rect x="13" y="13" width="94" height="64" rx="3" fill="#e8eff5"/>
      <g stroke="#d1dde8" stroke-width="0.7" opacity="0.75">
        <line x1="36" y1="13" x2="36" y2="77"/><line x1="60" y1="13" x2="60" y2="77"/><line x1="84" y1="13" x2="84" y2="77"/>
        <line x1="13" y1="34" x2="107" y2="34"/><line x1="13" y1="56" x2="107" y2="56"/>
      </g>
      ${ratio >= 0.85 ? `<rect x="15" y="15" width="90" height="60" rx="3" fill="${pal.edge}" opacity="0.68"/>` : ''}
      <ellipse cx="60" cy="45" rx="${rx}" ry="${ry}" fill="${pal.edge}" opacity="0.56"/>
      <ellipse cx="58" cy="44" rx="${rx2}" ry="${ry2}" fill="${pal.main}" opacity="0.92"/>
      ${ratio > 0.45 ? `<ellipse cx="68" cy="48" rx="${(rx2 * 0.62).toFixed(1)}" ry="${(ry2 * 0.56).toFixed(1)}" fill="${pal.dark}" opacity="0.78"/>` : ''}
      ${ratio > 0.72 ? `<ellipse cx="42" cy="52" rx="14" ry="9" fill="${pal.dark}" opacity="0.72"/>` : ''}
    </svg>`;
  }

  /* 3. Maternity Pads (2 x 17 g) SVG calibrated to Dr. Yudianto Slide 73 (80 mL = strip; 150 mL = full soak per pad) */
  function svgPads(bloodMl, pal) {
    const perPadMl = bloodMl / 2;
    const frac = Math.min(1, Math.max(0.14, perPadMl / 150));
    const w1 = (11 + frac * 11).toFixed(1);
    const x1 = (14 - w1 / 2).toFixed(1);
    const h1 = (16 + frac * 50).toFixed(1);
    const y1 = (37 - h1 / 2).toFixed(1);
    const h2 = (14 + frac * 46).toFixed(1);
    const y2 = (38 - h2 / 2).toFixed(1);
    return `<svg viewBox="0 0 120 90" class="qbl-svg" aria-hidden="true">
      <g transform="translate(22,8)">
        <rect x="0" y="0" width="28" height="74" rx="14" fill="#edf3f8" stroke="#9db5ca" stroke-width="1.5"/>
        <rect x="${x1}" y="${y1}" width="${w1}" height="${h1}" rx="7" fill="${pal.edge}" opacity="0.62"/>
        <rect x="${(+x1 + 2).toFixed(1)}" y="${(+y1 + 3).toFixed(1)}" width="${Math.max(6, w1 - 4).toFixed(1)}" height="${Math.max(8, h1 - 6).toFixed(1)}" rx="5" fill="${pal.main}" opacity="0.92"/>
      </g>
      <g transform="translate(68,8)">
        <rect x="0" y="0" width="28" height="74" rx="14" fill="#edf3f8" stroke="#9db5ca" stroke-width="1.5"/>
        <rect x="${x1}" y="${y2}" width="${w1}" height="${h2}" rx="7" fill="${pal.edge}" opacity="0.60"/>
        <rect x="${(+x1 + 2).toFixed(1)}" y="${(+y2 + 3).toFixed(1)}" width="${Math.max(6, w1 - 4).toFixed(1)}" height="${Math.max(8, h2 - 6).toFixed(1)}" rx="5" fill="${pal.main}" opacity="0.90"/>
      </g>
    </svg>`;
  }

  /* 4. Stainless Kidney Dish (141 g) SVG calibrated to Dr. Yudianto Slide 75–76 (50/100 mL clots; 300/600 mL fluid) */
  function svgKidneyDish(bloodMl, pal) {
    const ratio = Math.min(1, Math.max(0.10, bloodMl / 550));
    const scale = (0.36 + ratio * 0.62).toFixed(2);
    return `<svg viewBox="0 0 120 90" class="qbl-svg" aria-hidden="true">
      <path d="M22 28 C14 48 24 74 58 76 C94 78 108 58 102 36 C96 18 76 18 64 29 C54 37 44 26 32 22 C26 20 23 24 22 28 Z"
            fill="#8ea3b8" stroke="#d1e0ee" stroke-width="2.2"/>
      <path d="M28 32 C22 48 30 68 58 70 C88 71 99 56 94 38 C90 25 74 25 63 34 C54 41 44 32 35 28 C31 27 29 29 28 32 Z"
            fill="#5d7287"/>
      <g transform="translate(60,52) scale(${scale}) translate(-60,-52)">
        <path d="M29 36 C25 50 32 66 58 67 C85 68 95 55 91 40 C87 30 74 30 63 37 C54 43 44 36 36 33 Z"
              fill="${pal.main}" opacity="0.95"/>
        <ellipse cx="52" cy="54" rx="14" ry="7" fill="${pal.dark}" opacity="0.88"/>
        <ellipse cx="74" cy="50" rx="10" ry="6" fill="${pal.dark}" opacity="0.82"/>
        <ellipse cx="46" cy="48" rx="6" ry="2.2" fill="${pal.edge}" opacity="0.55"/>
      </g>
    </svg>`;
  }

  /* 5. Surgical Gauze Swab 10x10 cm (5 g dry; Bose Slide 72 = ~60 mL when soaked) */
  function svgGauze(bloodMl, pal) {
    const ratio = Math.min(1, Math.max(0.25, bloodMl / 60));
    const r = (12 + ratio * 15).toFixed(1);
    return `<svg viewBox="0 0 120 90" class="qbl-svg" aria-hidden="true">
      <rect x="26" y="14" width="68" height="62" rx="6" fill="#eef4f9" stroke="#a6bdd2" stroke-width="1.6"/>
      <g stroke="#d5e1ec" stroke-width="0.8" opacity="0.8">
        <line x1="42" y1="14" x2="42" y2="76"/><line x1="60" y1="14" x2="60" y2="76"/><line x1="78" y1="14" x2="78" y2="76"/>
        <line x1="26" y1="30" x2="94" y2="30"/><line x1="26" y1="45" x2="94" y2="45"/><line x1="26" y1="60" x2="94" y2="60"/>
      </g>
      <circle cx="60" cy="45" r="${r}" fill="${pal.edge}" opacity="0.62"/>
      <ellipse cx="58" cy="45" rx="${(r * 0.82).toFixed(1)}" ry="${(r * 0.76).toFixed(1)}" fill="${pal.main}" opacity="0.94"/>
      <ellipse cx="64" cy="48" rx="${(r * 0.45).toFixed(1)}" ry="${(r * 0.4).toFixed(1)}" fill="${pal.dark}" opacity="0.75"/>
    </svg>`;
  }

  function itemVisual(it, pal) {
    const ml = Math.max(0, it.wet - it.dry);
    const n = it.name.toLowerCase();
    if (n.includes('kasa')) {
      const desc = ml >= 50 ? 'Kasa 10×10 cm jenuh penuh (Bose ≈ 60 mL)' : 'Kasa 10×10 cm basah sebagian (±30–45 mL)';
      return { svg: svgGauze(ml, pal), desc };
    }
    if (n.includes('underpad')) {
      const desc = ml >= 600 ? 'Jenuh merata 90–100% seluruh area (Gbr D ≈ 750 mL)'
        : ml >= 350 ? 'Basah luas ±55–70% area tengah (mendekati Gbr C ≈ 500 mL)'
        : ml >= 180 ? 'Bercak besar tengah ±35–45% area (setara Bose ≈ 250 mL)'
        : 'Bercak sedang di tengah ±18–25% area (sekitar 80–150 mL)';
      return { svg: svgUnderpad(ml, pal), desc };
    }
    if (n.includes('pembalut')) {
      const per = ml / 2;
      const desc = per >= 120 ? '2 lbr jenuh penuh seluruh permukaan (Gbr B ≈ 150 mL/lbr)'
        : per >= 65 ? '2 lbr basah memanjang tengah, tepi putih (Gbr A ≈ 80 mL/lbr)'
        : '2 lbr bernoda di bagian tengah (Bose "soiled" ≈ 20–30 mL/lbr)';
      return { svg: svgPads(ml, pal), desc };
    }
    const desc = ml >= 450 ? 'Hampir penuh / penuh baki ginjal (Gbr H ≈ 500–600 mL)'
      : ml >= 220 ? 'Terisi ±½ baki ginjal (Gbr G ≈ 300 mL)'
      : ml >= 80 ? 'Bekuan besar memenuhi ½ dasar baki (Gbr E ≈ 100 mL)'
      : 'Dasar baki tergenang + bekuan kecil (Gbr F ≈ 40–50 mL)';
    return { svg: svgKidneyDish(ml, pal), desc };
  }

  function drapeVisualDesc(drapeMl) {
    if (drapeMl >= 700) return 'Jauh melewati garis merah 500 mL (mendekati ¾ kantong)';
    if (drapeMl >= 500) return 'Sudah melewati garis merah 500 mL (Action Line)';
    if (drapeMl >= 300) return 'Di antara garis kuning 300 mL (Alert) dan merah 500 mL';
    if (drapeMl >= 150) return 'Di bawah garis kuning 300 mL (sekitar ½–⅔ menuju 300 mL)';
    return 'Genangan tipis di dasar kantong (< 150 mL)';
  }

  OBSIM.VIEWS.scale = {
    render(el) {
      const S = OBSIM.S, api = OBSIM.api, { $, $$ } = OBSIM.dom;
      const dw = OBSIM.DRY_WEIGHTS;
      const pal = bloodPalette(S);
      const charted = api.chartedQbl();
      const rho = OBSIM.BLOOD_DENSITY || 1.05;
      const weighedG = S.items.reduce((a, i) => a + (i.done ? Math.max(0, i.wet - i.dry) : 0), 0);
      const exactQbl = Math.round(S.drape + weighedG / rho);
      const ebvPct = ((charted / Math.max(1, S.c.ebv)) * 100).toFixed(1);
      const bCls = getBloodLossClass(charted);
      const si = api.shockIndex();
      const hasFoley = S.did.foley !== undefined;

      /* ---------- STEP 1: VISUAL INSPECTION TRAY + EBL ESTIMATE ---------- */
      if (!S.visual) {
        // Neutral 500 mL start so the slider never leaks the hidden actual blood loss!
        const neutralStart = 500;
        const drapeDesc = drapeVisualDesc(S.drape);
        const itemCards = S.items.map(it => {
          const v = itemVisual(it, pal);
          return `<div class="qbl-card">
            <div class="qbl-card-img">${v.svg}</div>
            <div class="qbl-card-body">
              <b>${it.name}</b>
              <small>${v.desc}</small>
            </div>
          </div>`;
        }).join('');

        el.innerHTML = `<div class="scaleview">
          <div class="qbl-head">
            <div>
              <h3>Langkah 1 — Amati Visual Darah &amp; Taksir EBL</h3>
              <p class="qbl-sub">Amati kantong <i>drape</i>, underpad, pembalut, dan bengkok (${pal.desc}), lalu jumlahkan taksiran matamu sebelum menimbang QBL objektif.</p>
            </div>
          </div>

          <div class="qbl-tray">
            <div class="qbl-card drape-card">
              <div class="qbl-card-img">${svgDrape(S.drape, pal, false)}</div>
              <div class="qbl-card-body">
                <b>Drape Terkalibrasi</b>
                <small>${drapeDesc}</small>
              </div>
            </div>
            ${itemCards}
          </div>

          <details class="qbl-guide" ${S.learningMode ? 'open' : ''}>
            <summary>💡 Panduan Acuan Visual (Bose 2006 &amp; Praktikum Gravimetri Dr. Yudianto, Slide 72–77)</summary>
            <div class="qbl-guide-grid">
              <span><b>Drape terkalibrasi:</b> baca garis 300 mL (Alert) &amp; 500 mL (Action) — <i>dibuka setelah ketuban lahir</i></span>
              <span><b>Pembalut (17 g):</b> bernoda tengah (Bose) ≈ <b>30 mL</b> · basah memanjang (Gbr A) ≈ <b>80 mL</b> · jenuh penuh (Gbr B) ≈ <b>150 mL</b></span>
              <span><b>Underpad (68 g):</b> bercak tengah (Bose) ≈ <b>250 mL</b> · basah luas ±65% (Gbr C) ≈ <b>500 mL</b> · jenuh penuh + bekuan (Gbr D) ≈ <b>750 mL</b></span>
              <span><b>Baki ginjal / bengkok (141 g):</b> bekuan sedang–besar (Gbr F/E) ≈ <b>50–100 mL</b> · cair ½ penuh (Gbr G) ≈ <b>300 mL</b> · penuh (Gbr H) ≈ <b>500–600 mL</b></span>
              <span><b>Kasa tindakan 10×10 cm (5 g):</b> jenuh penuh (Bose) ≈ <b>60 mL</b> · kasa laparotomi 45×45 cm ≈ <b>350 mL</b></span>
              <span><b>Tumpahan lantai (Bose):</b> Ø 50 cm ≈ <b>500 mL</b> · Ø 75 cm ≈ <b>1.000 mL</b> · Ø 100 cm ≈ <b>1.500 mL</b></span>
            </div>
          </details>

          <div class="qbl-guess-box">
            <div class="qbl-guess-top">
              <div>
                <b>Taksiran Visual Anda (Jumlah seluruh item + drape):</b>
                <small class="muted">Slider mulai di posisi netral (500 mL) — geser atau pilih angka sesuai pengamatan gambar di atas.</small>
              </div>
              <div class="total num" id="gv">${neutralStart} mL</div>
            </div>
            <input type="range" id="gr" min="100" max="2000" step="25" value="${neutralStart}" aria-label="Estimasi visual dalam mL">
            <div class="qbl-presets">
              ${[250, 350, 500, 750, 1000, 1300].map(v => `<button type="button" class="qbl-chip" data-preset="${v}">${v} mL</button>`).join('')}
            </div>
            <div class="qbl-actions">
              <button class="sbtn primary" id="lockv">Kunci Taksiran &amp; Mulai Timbang QBL →</button>
              <button class="sbtn" id="scBack1">Kembali ke Ruang Resusitasi</button>
            </div>
          </div>
        </div>`;

        const gr = $('#gr', el), gv = $('#gv', el);
        gr.oninput = e => { gv.textContent = e.target.value + ' mL'; };
        $$('[data-preset]', el).forEach(btn => {
          btn.onclick = () => {
            gr.value = btn.dataset.preset;
            gv.textContent = btn.dataset.preset + ' mL';
          };
        });
        $('#lockv', el).onclick = () => {
          S.visual = { guess: +gr.value, actual: Math.round(S.loss) };
          api.log(`Estimasi visual (EBL) dikunci: ${S.visual.guess} mL — lanjut pengukuran QBL objektif.`);
          api.renderView();
          api.renderAll();
        };
        $('#scBack1', el).onclick = () => api.setView('bay');
        return;
      }

      /* ---------- STEP 2: OBJECTIVE QBL WEIGHING, DENSITY, SOP & % EBV ---------- */
      const open = S.items.filter(i => !i.done);
      const done = S.items.filter(i => i.done);
      const allDone = open.length === 0;
      const diffPct = Math.round(((S.visual.guess - S.visual.actual) / Math.max(1, S.visual.actual)) * 100);
      const compCls = Math.abs(diffPct) <= 20 ? 'good' : diffPct < -20 ? 'bad' : 'warn';
      const compMsg = Math.abs(diffPct) <= 20
        ? `Taksiran visual Anda (${S.visual.guess} mL) mendekati aktual (${S.visual.actual} mL, selisih ${diffPct > 0 ? '+' : ''}${diffPct}%) — konfirmasi QBL objektif tetap wajib (WHO / FIGO 2025).`
        : diffPct < -20
          ? `Taksiran visual Anda (${S.visual.guess} mL) meremehkan aktual (${S.visual.actual} mL, underestimate ${diffPct}%). Sesuai literatur FIGO 2025 & Bose (2006), mata klinisi sering underestimate 30–50% pada perdarahan besar.`
          : `Taksiran visual Anda (${S.visual.guess} mL) melebihi aktual (${S.visual.actual} mL, overestimate +${diffPct}%). Sesuai FIGO 2025, estimasi visual sering overestimate pada volume kecil karena noda darah tampak luas di linen.`;

      el.innerHTML = `<div class="scaleview">
        <div class="qbl-head">
          <div>
            <h3>Langkah 2 — Pengukuran QBL Objektif &amp; Kumulatif (Drape + Gravimetri)</h3>
            <p class="qbl-sub">Bedside: <b>Volume Drape + Σ (Berat Basah − Berat Kering)</b> (1 g ≈ 1 mL) · Eksak FIGO 2025: <b>Δberat ÷ 1,05</b> (ρ darah 1,030–1,060 g/cm³).</p>
          </div>
          <div class="qbl-total-pill">
            <small>QBL KUMULATIF (1 g ≈ 1 mL)</small>
            <div class="total num" id="qt">${charted} mL</div>
            <div class="qbl-density-note" id="qExact">Koreksi ρ 1,05: <b>${exactQbl} mL</b></div>
          </div>
        </div>

        <div class="qbl-ebv-strip ${bCls.tone}">
          <div>
            <b>${ebvPct}% EBV Ibu</b> <span class="muted">(EBV ${S.c.ebv.toLocaleString('id-ID')} mL @ 100 mL/kgBB)</span>
            · <b class="qbl-cls-badge">Kelas ${bCls.cls} — ${bCls.line}</b>
          </div>
          <div class="qbl-si-tag ${si >= 1.0 ? 'c-bad' : si >= 0.9 ? 'c-warn' : 'c-good'}">
            SI <b>${si.toFixed(2)}</b> <span class="muted">(Normal obstetri 0,7–0,9 · Warning ≥ 0,9 · Transfusi &gt; 1,0)</span>
          </div>
        </div>

        <div class="qbl-sop-bar">
          <span><b>SOP Bebas Kontaminasi (FIGO 2025):</b></span>
          <span class="c-good">✓ Drape dibuka pascaketuban lahir</span>
          <span class="c-good">✓ Cairan bilas/irigasi dipisah</span>
          <span class="${hasFoley ? 'c-good' : 'c-warn'}">${hasFoley ? '✓ Urin terpisah via kateter Foley' : '⚠ Vesika belum dikateter (cegah urin tercampur ke drape)'}</span>
        </div>

        ${allDone ? `<div class="qbl-compare ${compCls}"><b>Perbandingan EBL Visual vs QBL Objektif:</b> ${compMsg}</div>` : ''}

        <div class="dryref">
          <span>Berat kering acuan (Slide Dr. Yudianto &amp; FIGO):</span>
          <span>Pembalut <b>${dw.maternity_pad.dry} g</b></span>
          <span>· Underpad <b>${dw.underpad.dry} g</b></span>
          <span>· Bengkok <b>${dw.kidney_dish.dry} g</b></span>
          <span>· Kasa 10×10 cm <b>${dw.gauze_10x10.dry} g</b></span>
        </div>

        <div class="item qbl-item-row">
          <div class="qbl-mini-img">${svgDrape(S.drape, pal, true)}</div>
          <div><b>Drape Terkalibrasi (under-buttocks)</b><small>Volume darah terbaca langsung secara real-time pada skala kantong</small></div>
          <b class="num qbl-ml" id="dr2">${Math.round(S.drape)} mL</b>
        </div>

        ${open.map(i => {
          const v = itemVisual(i, pal);
          const diffG = Math.max(0, i.wet - i.dry);
          const corrMl = Math.round(diffG / rho);
          return `<div class="item qbl-item-row">
            <div class="qbl-mini-img">${v.svg}</div>
            <div>
              <b>${i.name}${i.isNew ? '<span class="qbl-new-tag">BARU · KUMULATIF</span>' : ''}</b>
              <small>Timbangan digital: <b>${i.wet} g</b> − <b>${i.dry} g</b> = <b>${diffG} g</b> (≈ ${diffG} mL praktis · ${corrMl} mL @ ρ 1,05)</small>
            </div>
            <button class="sbtn primary" data-w="${i.id}">⚖ Timbang</button>
          </div>`;
        }).join('')}

        ${done.map(i => {
          const v = itemVisual(i, pal);
          const diffG = Math.max(0, i.wet - i.dry);
          return `<div class="item qbl-item-row done-row">
            <div class="qbl-mini-img">${v.svg}</div>
            <div><b>${i.name}</b><small>${i.wet} g − ${i.dry} g = ${diffG} g darah (koreksi ρ 1,05: ${Math.round(diffG / rho)} mL)</small></div>
            <b class="c-good num qbl-ml">+${diffG} mL ✓</b>
          </div>`;
        }).join('')}

        <div class="qbl-actions">
          ${open.length > 1 ? `<button class="sbtn primary" id="weighAll">⚖ Timbang Semua (${open.length} item)</button>` : ''}
          <button class="sbtn" id="scBack">← Kembali ke Ruang Resusitasi</button>
        </div>
      </div>`;

      $$('[data-w]', el).forEach(b => {
        b.onclick = () => {
          const it = S.items.find(i => i.id === b.dataset.w);
          it.done = true;
          it.isNew = false;
          api.mark('weigh');
          api.spendActionTime('weigh_item');
          const diffG = it.wet - it.dry;
          api.log(`${it.name} ditimbang: ${it.wet} g − ${it.dry} g = +${diffG} mL (QBL kumulatif: ${api.chartedQbl()} mL).`, 'good');
          api.renderAll();
          api.renderView();
        };
      });
      const wa = $('#weighAll', el);
      if (wa) {
        wa.onclick = () => {
          let added = 0;
          open.forEach(it => {
            it.done = true;
            it.isNew = false;
            added += (it.wet - it.dry);
            api.spendActionTime('weigh_item');
          });
          api.mark('weigh');
          api.log(`Seluruh linen, kasa & bengkok selesai ditimbang (+${added} mL). QBL kumulatif: ${api.chartedQbl()} mL (${((api.chartedQbl() / S.c.ebv) * 100).toFixed(1)}% EBV).`, 'good');
          api.renderAll();
          api.renderView();
        };
      }
      $('#scBack', el).onclick = () => api.setView('bay');
    },

    update() {
      const S = OBSIM.S, { $ } = OBSIM.dom;
      if (S.visual) {
        const rho = OBSIM.BLOOD_DENSITY || 1.05;
        const charted = OBSIM.api.chartedQbl();
        const weighedG = S.items.reduce((a, i) => a + (i.done ? Math.max(0, i.wet - i.dry) : 0), 0);
        const q = $('#qt'), d = $('#dr2'), qe = $('#qExact');
        if (q) q.textContent = charted + ' mL';
        if (d) d.textContent = Math.round(S.drape) + ' mL';
        if (qe) qe.innerHTML = `Koreksi ρ 1,05: <b>${Math.round(S.drape + weighedG / rho)} mL</b>`;
      }
    }
  };
})(window);
