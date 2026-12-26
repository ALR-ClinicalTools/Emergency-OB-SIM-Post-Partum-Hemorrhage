/* ============================================================================
 * OB-SIM PPH — Pictorial Visual Estimation (EBL) & Objective QBL Scale View
 * Shows real proportional visual cues (calibrated drape pouch, stained underpad,
 * maternity pads, kidney dish + clots) so visual estimation is grounded in
 * bedside observation rather than blind guessing!
 *
 * Reference dry weights (dr. Yudianto Budi Saroyo, RS Hermina Ciledug, 2025):
 *   maternity pad 17 g · underpad 68 g · kidney dish (bengkok) 141 g
 * ============================================================================ */
(function (global) {
  'use strict';
  const OBSIM = (global.OBSIM = global.OBSIM || {});

  /* Determine visual blood palette from case physiology */
  function bloodPalette(S) {
    if (S.c.dx.trauma) {
      // Bright arterial red
      return { main: '#cc1d2a', dark: '#8f101a', edge: '#e8434f', desc: 'merah segar (curiga arterial)' };
    }
    if (S.c.dx.thrombin) {
      // Dark watery oozing + retroplacental clots
      return { main: '#7a121c', dark: '#46080f', edge: '#a83440', desc: 'gelap encer & rembesan sulit membeku' };
    }
    // Venous postpartum blood + clots
    return { main: '#8e1420', dark: '#520a12', edge: '#b52836', desc: 'merah gelap disertai bekuan' };
  }

  /* 1. Calibrated Under-Buttocks Drape SVG (hides exact mL number during Step 1 visual guess) */
  function svgDrape(drapeMl, pal, showExact) {
    const pct = Math.min(1, Math.max(0.05, drapeMl / 1200));
    const fillH = Math.round(pct * 82);
    const fillY = 92 - fillH;
    // Graduation line Y positions on 0..1200 mL scale (y=92 is 0, y=10 is 1200 -> 82px range)
    const y300  = (92 - (300  / 1200) * 82).toFixed(1); // 71.5
    const y500  = (92 - (500  / 1200) * 82).toFixed(1); // 57.8
    const y1000 = (92 - (1000 / 1200) * 82).toFixed(1); // 23.7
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

  /* 2. Underpad (60x90 cm) SVG with proportional organic blood saturation */
  function svgUnderpad(bloodMl, pal) {
    const ratio = Math.min(1, Math.max(0.15, bloodMl / 220));
    const rx = (18 + ratio * 30).toFixed(1);
    const ry = (11 + ratio * 22).toFixed(1);
    const rx2 = (12 + ratio * 21).toFixed(1);
    const ry2 = (8 + ratio * 15).toFixed(1);
    return `<svg viewBox="0 0 120 90" class="qbl-svg" aria-hidden="true">
      <rect x="8" y="8" width="104" height="74" rx="5" fill="#4f88b8" stroke="#7cb4e2" stroke-width="1.5"/>
      <rect x="13" y="13" width="94" height="64" rx="3" fill="#e8eff5"/>
      <g stroke="#d1dde8" stroke-width="0.7" opacity="0.75">
        <line x1="36" y1="13" x2="36" y2="77"/><line x1="60" y1="13" x2="60" y2="77"/><line x1="84" y1="13" x2="84" y2="77"/>
        <line x1="13" y1="34" x2="107" y2="34"/><line x1="13" y1="56" x2="107" y2="56"/>
      </g>
      <ellipse cx="60" cy="45" rx="${rx}" ry="${ry}" fill="${pal.edge}" opacity="0.52"/>
      <ellipse cx="57" cy="44" rx="${rx2}" ry="${ry2}" fill="${pal.main}" opacity="0.92"/>
      <ellipse cx="68" cy="49" rx="${(rx2 * 0.65).toFixed(1)}" ry="${(ry2 * 0.6).toFixed(1)}" fill="${pal.dark}" opacity="0.78"/>
      ${ratio > 0.7 ? `<ellipse cx="42" cy="54" rx="14" ry="9" fill="${pal.main}" opacity="0.75"/>` : ''}
    </svg>`;
  }

  /* 3. Maternity Pads (2 pads) SVG with proportional soak */
  function svgPads(bloodMl, pal) {
    const perPad = Math.min(1, Math.max(0.18, (bloodMl / 2) / 60));
    const h1 = (16 + perPad * 44).toFixed(1);
    const y1 = (45 - h1 / 2).toFixed(1);
    const h2 = (14 + perPad * 40).toFixed(1);
    const y2 = (46 - h2 / 2).toFixed(1);
    return `<svg viewBox="0 0 120 90" class="qbl-svg" aria-hidden="true">
      <g transform="translate(22,8)">
        <rect x="0" y="0" width="28" height="74" rx="14" fill="#edf3f8" stroke="#9db5ca" stroke-width="1.5"/>
        <rect x="5" y="${y1}" width="18" height="${h1}" rx="9" fill="${pal.edge}" opacity="0.58"/>
        <rect x="7" y="${(+y1 + 4).toFixed(1)}" width="14" height="${Math.max(8, h1 - 8).toFixed(1)}" rx="7" fill="${pal.main}" opacity="0.92"/>
      </g>
      <g transform="translate(68,8)">
        <rect x="0" y="0" width="28" height="74" rx="14" fill="#edf3f8" stroke="#9db5ca" stroke-width="1.5"/>
        <rect x="5" y="${y2}" width="18" height="${h2}" rx="9" fill="${pal.edge}" opacity="0.58"/>
        <rect x="7" y="${(+y2 + 4).toFixed(1)}" width="14" height="${Math.max(8, h2 - 8).toFixed(1)}" rx="7" fill="${pal.main}" opacity="0.90"/>
      </g>
    </svg>`;
  }

  /* 4. Stainless Kidney Dish (Bengkok) + Blood & Clots SVG */
  function svgKidneyDish(bloodMl, pal) {
    const ratio = Math.min(1, Math.max(0.15, bloodMl / 160));
    const scale = (0.45 + ratio * 0.45).toFixed(2);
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

  function itemVisual(it, pal) {
    const ml = Math.max(0, it.wet - it.dry);
    const n = it.name.toLowerCase();
    if (n.includes('underpad')) {
      const desc = ml >= 150 ? 'Sangat jenuh (±75–85% area, mulai meluber)' : ml >= 80 ? 'Basah meluas (±45–55% area tengah)' : 'Bercak sedang (±25–35% area)';
      return { svg: svgUnderpad(ml, pal), desc };
    }
    if (n.includes('pembalut')) {
      const desc = ml >= 65 ? '2 lembar basah hampir penuh' : '2 lembar basah ±setengah panjang';
      return { svg: svgPads(ml, pal), desc };
    }
    const desc = ml >= 75 ? 'Genangan cukup dalam + bekuan besar' : 'Dasar bengkok tergenang + bekuan kecil';
    return { svg: svgKidneyDish(ml, pal), desc };
  }

  function drapeVisualDesc(drapeMl) {
    if (drapeMl >= 700) return 'Tampak jauh melewati garis merah 500 mL (mendekati ¾ kantong)';
    if (drapeMl >= 500) return 'Sudah melewati garis merah 500 mL';
    if (drapeMl >= 300) return 'Berada di antara garis kuning 300 mL dan merah 500 mL';
    if (drapeMl >= 150) return 'Di bawah garis kuning 300 mL (sekitar ½–⅔ menuju 300 mL)';
    return 'Genangan tipis di dasar kantong (< 150 mL)';
  }

  OBSIM.VIEWS.scale = {
    render(el) {
      const S = OBSIM.S, api = OBSIM.api, { $, $$ } = OBSIM.dom;
      const dw = OBSIM.DRY_WEIGHTS;
      const pal = bloodPalette(S);
      const charted = api.chartedQbl();

      /* ---------- STEP 1: VISUAL INSPECTION TRAY + EBL ESTIMATE ---------- */
      if (!S.visual) {
        const defaultGuess = Math.round(Math.min(1200, Math.max(200, Math.round(S.drape / 50) * 50 + 150)) / 50) * 50;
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
              <p class="qbl-sub">Lihat langsung kantong <i>drape</i>, underpad, pembalut, dan bengkok pasien (${pal.desc}), lalu buat taksiran visual sebelum menimbang QBL objektif.</p>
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
            <summary>💡 Panduan Taksiran Visual (Pictorial EBL — Bose / WHO)</summary>
            <div class="qbl-guide-grid">
              <span><b>Drape:</b> baca batas garis 300 &amp; 500 mL</span>
              <span><b>Underpad:</b> ½ basah ≈ 100 mL · jenuh ≈ 200–250 mL</span>
              <span><b>Pembalut:</b> ½ basah ≈ 25 mL/lbr · penuh ≈ 50–100 mL/lbr</span>
              <span><b>Bengkok:</b> dasar tergenang ≈ 40–60 mL · ½ penuh ≈ 150–250 mL</span>
            </div>
          </details>

          <div class="qbl-guess-box">
            <div class="qbl-guess-top">
              <div>
                <b>Taksiran Visual Anda (Total semua item + drape):</b>
                <small class="muted">Geser slider atau pilih angka cepat, lalu kunci untuk membandingkan dengan QBL objektif.</small>
              </div>
              <div class="total num" id="gv">${defaultGuess} mL</div>
            </div>
            <input type="range" id="gr" min="100" max="2000" step="25" value="${defaultGuess}" aria-label="Estimasi visual dalam mL">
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
          api.renderCoach();
        };
        $('#scBack1', el).onclick = () => api.setView('bay');
        return;
      }

      /* ---------- STEP 2: OBJECTIVE QBL WEIGHING & VISUAL COMPARISON ---------- */
      const open = S.items.filter(i => !i.done);
      const done = S.items.filter(i => i.done);
      const allDone = open.length === 0;
      const diffPct = Math.round(((S.visual.guess - S.visual.actual) / Math.max(1, S.visual.actual)) * 100);
      const compCls = Math.abs(diffPct) <= 20 ? 'good' : diffPct < -20 ? 'bad' : 'warn';
      const compMsg = Math.abs(diffPct) <= 20
        ? `Taksiran visual Anda (${S.visual.guess} mL) cukup mendekati aktual (${S.visual.actual} mL, selisih ${diffPct > 0 ? '+' : ''}${diffPct}%) — namun konfirmasi QBL objektif tetap wajib.`
        : diffPct < -20
          ? `Taksiran visual Anda (${S.visual.guess} mL) meremehkan kehilangan darah aktual (${S.visual.actual} mL, underestimate ${diffPct}%). Di klinik, mata manusia sering underestimate PPH berat 30–50% — inilah alasan WHO E-MOTIVE mewajibkan QBL!`
          : `Taksiran visual Anda (${S.visual.guess} mL) melebihi kehilangan darah aktual (${S.visual.actual} mL, overestimate +${diffPct}%). Noda darah di linen sering tampak lebih luas dari volume sebenarnya.`;

      el.innerHTML = `<div class="scaleview">
        <div class="qbl-head">
          <div>
            <h3>Langkah 2 — Pengukuran QBL Objektif (Timbangan Digital + Drape)</h3>
            <p class="qbl-sub">Rumus QBL: <b>Volume Drape Terkalibrasi + Σ (Berat Basah − Berat Kering)</b> · 1 gram darah ≈ 1 mL.</p>
          </div>
          <div class="qbl-total-pill">
            <small>TOTAL QBL TERCATAT</small>
            <div class="total num" id="qt">${charted} mL</div>
          </div>
        </div>

        ${allDone ? `<div class="qbl-compare ${compCls}"><b>Perbandingan EBL Visual vs QBL Objektif:</b> ${compMsg}</div>` : ''}

        <div class="dryref">
          <span>Berat kering referensi:</span>
          <span>Pembalut <b>${dw.maternity_pad.dry} g</b></span>
          <span>· Underpad <b>${dw.underpad.dry} g</b></span>
          <span>· Bengkok <b>${dw.kidney_dish.dry} g</b></span>
        </div>

        <div class="item qbl-item-row">
          <div class="qbl-mini-img">${svgDrape(S.drape, pal, true)}</div>
          <div><b>Drape Terkalibrasi (under-buttocks)</b><small>Volume darah terbaca langsung pada garis skala kantong</small></div>
          <b class="num qbl-ml" id="dr2">${Math.round(S.drape)} mL</b>
        </div>

        ${open.map(i => {
          const v = itemVisual(i, pal);
          return `<div class="item qbl-item-row">
            <div class="qbl-mini-img">${v.svg}</div>
            <div><b>${i.name}</b><small>Timbangan digital: <b>${i.wet} g</b> (basah) − <b>${i.dry} g</b> (kering)</small></div>
            <button class="sbtn primary" data-w="${i.id}">⚖ Timbang</button>
          </div>`;
        }).join('')}

        ${done.map(i => {
          const v = itemVisual(i, pal);
          return `<div class="item qbl-item-row done-row">
            <div class="qbl-mini-img">${v.svg}</div>
            <div><b>${i.name}</b><small>${i.wet} g − ${i.dry} g = ${i.wet - i.dry} g darah</small></div>
            <b class="c-good num qbl-ml">+${i.wet - i.dry} mL ✓</b>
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
          api.mark('weigh');
          api.spendActionTime('weigh_item');
          api.log(`${it.name} ditimbang: +${it.wet - it.dry} mL.`, 'good');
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
            added += (it.wet - it.dry);
            api.spendActionTime('weigh_item');
          });
          api.mark('weigh');
          api.log(`Seluruh linen & bengkok selesai ditimbang (+${added} mL). Total QBL tercatat: ${api.chartedQbl()} mL.`, 'good');
          api.renderAll();
          api.renderView();
        };
      }
      $('#scBack', el).onclick = () => api.setView('bay');
    },

    update() {
      const S = OBSIM.S, { $ } = OBSIM.dom;
      if (S.visual) {
        const q = $('#qt'), d = $('#dr2');
        if (q) q.textContent = OBSIM.api.chartedQbl() + ' mL';
        if (d) d.textContent = Math.round(S.drape) + ' mL';
      }
    }
  };
})(window);
