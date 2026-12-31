/* ============================================================================
 * OB-SIM PPH — Simulation Engine, E-MOTIVE Tracker, MEOWS & OSCE Debrief
 * ============================================================================ */
(function (global) {
  'use strict';
  const OBSIM = (global.OBSIM = global.OBSIM || {});
  const CFG = OBSIM.CONFIG;
  const CASES = OBSIM.CASES;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  OBSIM.dom = { $, $$, clamp, mmss };
  OBSIM.S = null;

  /* ---------- State Factory ---------- */
  function newState(caseIndex) {
    const c = CASES[caseIndex] || CASES[0];
    return {
      c,
      t: 0,
      timeMode: CFG.DEFAULT_TIME_MODE || 'action',
      learningMode: true,
      speed: 1,
      paused: false,
      over: false,
      outcome: null,
      hr: c.hr,
      sbp: c.sbp,
      dbp: c.dbp,
      rr: c.rr,
      spo2: c.spo2,
      temp: c.temp,
      loss: c.loss0,
      drape: c.drape0,
      linen: 0,
      linenN: 1,
      items: c.items.map((x, k) => ({ id: 'i' + k, name: x.name, dry: x.dry, wet: x.wet, done: false })),
      rate: c.rate,
      tone: c.dx.tone ? 0.25 : 0.92,
      did: {},
      viol: [],
      log: [],
      queue: [],
      cryst: 0, prc: 0, ffp: 0, tc: 0, cryo: 0, ca: 0,
      bolusDip: 0, surge: 0, feverT: null,
      massageUntil: 0,
      kbiOn: false, kbiSec: 0,
      aortaOn: false,
      ubtTone: 0, oxTone: 0,
      repair: 0,       // 0 = none, 0.5 = clamped or incomplete distal stitch, 1 = complete apex-above suture
      clamped: false,  // true when EM bridging ring forceps clamp applied to bleeding laceration
      evac: false,
      spec: { swab: false, obscure: 1, seen: {}, walked: {}, q: -1 },
      dxPick: { tone: 0, trauma: 0, tissue: 0, thrombin: 0 },
      visual: null,
      controlledFor: 0,
      winShown: false,
      labsAt: null,
      labsShown: false,
      view: 'bay',
      tab: 'periksa',
      probe: 'uterus',
      dirty: false,
      redraw: false
    };
  }

  /* ---------- Logging, Toast, Safety Violations ---------- */
  function log(msg, tone = 'info') {
    const S = OBSIM.S;
    if (!S) return;
    S.log.push({ t: S.t, msg, tone });
    const el = $('#tickerMsg');
    if (el) el.innerHTML = `<span class="t-time">${mmss(S.t)}</span> <span class="c-${tone}">${msg}</span>`;
  }

  let toastTimer = null;
  function toast(title, body, tone = '') {
    const el = $('#toast');
    if (!el) return;
    el.className = tone;
    el.innerHTML = `<b>${title}</b>${body}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 6500);
  }

  function violate(short, explain) {
    OBSIM.S.viol.push(short);
    log('Keselamatan pasien: ' + short, 'bad');
    toast('Tindakan berisiko', explain, 'bad');
  }

  function mark(k) {
    const S = OBSIM.S;
    if (S && S.did[k] === undefined) S.did[k] = S.t || 0.01;
  }

  /* Elapsed time helper for Action Mode (steps physiology cleanly in 1-second slices) */
  let deltaTimer = null;
  function actionSeconds(key) {
    const base = (OBSIM.ACTION_TIMES && OBSIM.ACTION_TIMES[key]) || 0;
    if (!base) return 0;
    const parallel = OBSIM.S && OBSIM.S.did.help !== undefined && OBSIM.PARALLEL_ACTIONS && OBSIM.PARALLEL_ACTIONS.includes(key);
    return parallel ? Math.max(10, Math.round(base * 0.7 / 5) * 5) : base;
  }
  function fmtDur(sec) {
    if (!sec) return '';
    if (sec < 60) return `+${sec}d`;
    const m = Math.floor(sec / 60), s = sec % 60;
    return s ? `+${m}m ${s}d` : `+${m}m`;
  }
  function advanceTime(seconds) {
    const S = OBSIM.S;
    if (!S || S.over || seconds <= 0) return;
    let rem = seconds;
    while (rem > 0 && !S.over) {
      const chunk = Math.min(1, rem);
      step(chunk);
      rem -= chunk;
    }
    const cd = $('#clockDelta');
    if (cd) {
      cd.textContent = '+' + mmss(seconds);
      cd.classList.add('show');
      clearTimeout(deltaTimer);
      deltaTimer = setTimeout(() => cd.classList.remove('show'), 2200);
    }
  }
  function spendActionTime(key) {
    const S = OBSIM.S;
    if (!S || S.timeMode !== 'action' || S.over) return;
    const sec = actionSeconds(key);
    if (sec > 0) advanceTime(sec);
  }

  /* ---------- Physiology & Quantitative Helpers ---------- */
  function chartedQbl() {
    const S = OBSIM.S;
    return Math.round(S.drape + S.items.reduce((acc, it) => acc + (it.done ? (it.wet - it.dry) : 0), 0));
  }

  function shockIndex() {
    const S = OBSIM.S;
    return S.hr / Math.max(40, S.sbp);
  }

  function avpuNow() {
    const S = OBSIM.S;
    if (S.sbp < 60) return 'P';
    if (S.c.avpu === 'V' && S.sbp < 90) return 'V';
    if (S.sbp < 75) return 'V';
    return 'A';
  }

  function labsNow() {
    const S = OBSIM.S, c = S.c, extra = S.loss - c.loss0;
    return {
      hb: clamp(c.hb - extra / 550 + S.prc * 0.9 - S.cryst / 2500, 2.5, 13),
      plt: clamp(c.plt - extra * 0.035 - S.cryst * 0.006 + S.tc * 40, 10, 400),
      fib: clamp(c.fib - extra * 0.08 - S.cryst * 0.02 + S.cryo * 120 + S.ffp * 25, 30, 450)
    };
  }

  function toneNow() {
    const S = OBSIM.S;
    if (!S.c.dx.tone) return 0.92;
    let T = 0.25 + S.oxTone + S.ubtTone;
    if (S.did.miso && !S.misoPR) T += 0.15;
    if (S.did.ergoOk) T += 0.20;
    if (S.did.carbo) T += 0.22;
    if (S.t < S.massageUntil) T += 0.14;
    if (S.did.foley) T += 0.04;
    if (S.kbiOn) T += Math.min(0.30, S.kbiSec / 300);
    if (S.c.dx.tissue && !S.evac) T = Math.min(T, 0.55);
    return clamp(T, 0, 1);
  }

  function bleedRate() {
    const S = OBSIM.S, c = S.c, w = c.w, L = labsNow();
    let f = 0;
    if (w.tone) {
      let x = clamp(1 - (S.tone - 0.3) / 0.55 * 0.94, 0.06, 1);
      if (S.kbiOn) x *= 0.35;
      f += w.tone * x;
    }
    if (w.tissue) f += w.tissue * (S.evac ? 0.05 : 1);
    if (w.trauma) {
      const x = S.repair >= 1 ? 0.04 : (S.clamped || S.repair > 0) ? 0.42 : 1;
      f += w.trauma * x;
    }
    if (w.thrombin) {
      f += w.thrombin * ((L.fib >= 200 && L.plt >= 50) ? 0.1 : (L.fib >= 150 && L.plt >= 40) ? 0.5 : 1);
    }
    if (L.fib < 200) f *= 1.25;
    else if (L.plt < 50) f *= 1.1;
    if (S.temp < 35.5) f *= 1.1;
    if (S.prc >= 4 && !S.ca) f *= 1.1;
    if (S.did.txa) f *= 0.8;
    if (S.did.txa2) f *= 0.9;
    if (S.aortaOn) f *= 0.65;
    return Math.max(3, c.rate * f);
  }

  const controlled = () => OBSIM.S.rate <= 8;

  function step(dt) {
    const S = OBSIM.S, c = S.c;
    S.t += dt;

    S.queue = S.queue.filter(q => {
      if (S.t < q.eta) return true;
      S[q.type] += q.n;
      log(`${q.name} masuk.`, 'good');
      S.dirty = true;
      return false;
    });

    if (S.labsAt !== null && !S.labsShown && S.t >= S.labsAt) {
      S.labsShown = true;
      mark('labs');
      showLabs();
      log('Hasil laboratorium keluar.', 'warn');
      S.dirty = true;
    }

    if (S.kbiOn) S.kbiSec += dt;
    S.tone += (toneNow() - S.tone) * Math.min(1, dt * 0.09);
    S.rate = bleedRate();

    const d = (S.rate / 60) * dt;
    S.loss += d;
    S.drape += d * 0.8;
    S.linen += d * 0.2;
    if (S.linen >= 150) {
      S.linenN++;
      const dry = OBSIM.DRY_WEIGHTS.underpad.dry; // 68 g
      S.items.push({ id: 'n' + S.linenN, name: `Underpad pengganti #${S.linenN}`, dry, wet: dry + Math.round(S.linen), done: false, isNew: true });
      S.linen = 0;
      if (S.view === 'scale') S.redraw = true;
    }

    const eff = S.cryst * 0.33 + S.prc * 300 + S.ffp * 230 + S.tc * 150 + S.cryo * 100;
    const def = Math.max(c.loss0 > 500 ? -1200 : -200, S.loss - c.loss0 - eff);
    const calm = controlled() ? 1 : 0;

    /* Tachycardia & perfusion deteriorate before hypotension */
    let hr = c.hr + def * 0.042 - (S.did.iv ? 3 : 0) - calm * 7;
    let sbp = c.sbp - (def > 200 ? (def - 200) * 0.032 : def * 0.015) + (S.did.nasg ? 8 : 0) - S.bolusDip + S.surge;
    let rr = c.rr + def / 128 - (S.did.o2 ? 2 : 0) - calm * 2;
    let spo2 = c.spo2 + (S.did.o2 ? 4 : 0) - Math.max(0, def - 500) / 150;
    if (S.did.carboIV) spo2 -= 6;

    hr = clamp(hr, 72, 172);
    sbp = clamp(sbp, 35, 205);
    rr = clamp(rr, 14, 40);
    spo2 = clamp(spo2, 76, 100);

    const k = Math.min(1, dt * 0.05);
    S.hr += (hr - S.hr) * k;
    S.sbp += (sbp - S.sbp) * k;
    S.dbp = S.sbp * (c.dbp / c.sbp);
    S.rr += (rr - S.rr) * k;
    S.spo2 += (spo2 - S.spo2) * k;

    const fever = S.feverT !== null ? 0.8 * clamp((S.t - S.feverT) / 600, 0, 1) : 0;
    const temp = c.temp - Math.max(0, S.loss - c.loss0) / 2600 - (S.did.warmer ? 0 : S.cryst / 6000 + S.prc * 0.1) + (S.did.warmer ? 0.5 : 0) + fever;
    S.temp += (temp - S.temp) * Math.min(1, dt * 0.01);

    S.bolusDip *= Math.exp(-dt / 150);
    S.surge *= Math.exp(-dt / 500);

    if (controlled() && S.sbp >= 90 && shockIndex() < 1.2) S.controlledFor += dt;
    else S.controlledFor = 0;

    if (!S.winShown && S.controlledFor >= CFG.STABLE_HOLD_SEC) {
      S.winShown = true;
      winPrompt();
    }
    if (!S.over && (S.sbp < 42 || S.loss - c.loss0 > 2900)) finish('arrest');
  }

  /* ---------- E-MOTIVE & MEOWS ---------- */
  function abnormalVitals() {
    const S = OBSIM.S, tr = OBSIM.PPH_TRIGGER;
    return [
      Math.round(S.hr) > tr.abnormalHR && 'nadi > 100',
      Math.round(S.sbp) < tr.abnormalSBP && 'TDS < 100',
      Math.round(S.dbp) < tr.abnormalDBP && 'TDD < 60',
      shockIndex() > tr.abnormalSI && 'SI > 1'
    ].filter(Boolean);
  }

  function triggerBasis() {
    const S = OBSIM.S, q = chartedQbl(), ab = abnormalVitals(), tr = OBSIM.PPH_TRIGGER;
    if (q >= tr.qblSafetyNet) return `QBL terukur ${q} mL (≥ 500 mL)`;
    if (q >= tr.qblWithAbnormalVitals && ab.length) return `QBL terukur ${q} mL + ${ab.join(', ')}`;
    if (q >= tr.qblWithAbnormalVitals && S.did.fundus !== undefined && S.c.dx.tone && S.tone < 0.8) {
      return `QBL terukur ${q} mL + atonia uteri`;
    }
    return null;
  }

  function bundleItems(limit = Infinity) {
    const d = OBSIM.S.did;
    const ok = k => d[k] !== undefined && d[k] <= limit;
    const fluid = ok('cryst') || ok('blood');
    const ex = [
      ['kateter urin', ok('foley')],
      ['jalan lahir', ok('genital')],
      ['plasenta', ok('placenta')],
      ['bantuan', ok('help')]
    ];
    const miss = ex.filter(x => !x[1]).map(x => x[0]);
    return [
      { l: 'E',  n: 'Deteksi dini', ok: d.pph !== undefined && d.pph <= Math.min(limit, CFG.DETECT_TARGET_SEC), part: ok('pph'), todo: d.pph === undefined ? 'Nyatakan PPH' : 'terlambat (>5 mnt)' },
      { l: 'M',  n: 'Masase',       ok: ok('massage'), part: false, todo: 'belum' },
      { l: 'O',  n: 'Oksitosin',    ok: ok('oxyOk'), part: ok('oxy'), todo: ok('oxy') ? 'belum lengkap' : 'belum' },
      { l: 'T',  n: 'TXA',          ok: ok('txa'), part: false, todo: 'belum' },
      { l: 'IV', n: 'Akses + Cairan', ok: ok('iv') && fluid, part: ok('iv'), todo: ok('iv') ? 'cairan belum' : 'belum' },
      { l: 'E',  n: 'Periksa & Eskalasi', ok: !miss.length, part: miss.length < 4, todo: miss.length < 4 ? 'kurang ' + miss.join(', ') : 'belum' }
    ];
  }

  function refractory() {
    const d = OBSIM.S.did;
    const t = [d.massage, d.oxyOk, d.txa, d.iv];
    return t.every(x => x !== undefined) && !controlled() && (OBSIM.S.t - Math.max(...t)) >= CFG.REFRACTORY_SEC;
  }

  function redFlags() {
    const S = OBSIM.S, L = labsNow(), f = [];
    if (chartedQbl() >= 1500) f.push('QBL ≥ 1.500');
    if (Math.round(S.hr) > 110) f.push('nadi > 110');
    if (S.sbp < 90) f.push('TDS < 90');
    if (shockIndex() >= 1.7) f.push('SI ≥ 1,7');
    if (avpuNow() !== 'A') f.push('kesadaran ' + avpuNow());
    if (S.labsShown && L.hb < 7) f.push('Hb < 7');
    if (S.labsShown && L.fib < 200) f.push('fibrinogen < 2 g/L');
    return f;
  }

  function meowsRows() {
    const S = OBSIM.S;
    const vals = {
      rr: Math.round(S.rr),
      spo2: Math.round(S.spo2),
      temp: +S.temp.toFixed(1),
      sbp: Math.round(S.sbp),
      dbp: Math.round(S.dbp),
      hr: Math.round(S.hr),
      avpu: avpuNow()
    };
    return OBSIM.MEOWS_RULES.map(r => {
      const raw = vals[r.key];
      const disp = r.key === 'temp' ? `${raw.toFixed(1)} ${r.unit}` : `${raw}${r.unit ? ' ' + r.unit : ''}`;
      return [r.label, disp, r.eval(raw), r.yellowTxt, r.redTxt];
    });
  }

  function meowsSummary() {
    const rows = meowsRows();
    const r = rows.filter(x => x[2] === 2).length;
    const y = rows.filter(x => x[2] === 1).length;
    return { r, y, cls: r ? 'r' : y >= 2 ? 'y' : 'g' };
  }

  /* ---------- Modal & Non-Blocking Finding Helpers ---------- */
  function openModal(html, wide) {
    const v = $('#veil');
    v.innerHTML = `<div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
    v.classList.remove('hidden');
    $('#app').inert = true;
    const b = v.querySelector('button');
    if (b) b.focus({ preventScroll: true });
    v.firstChild.scrollTop = 0;
    if (typeof syncCoachPointer === 'function') syncCoachPointer();
  }
  function closeModal() {
    $('#veil').classList.add('hidden');
    $('#app').inert = false;
    if (typeof syncCoachPointer === 'function') requestAnimationFrame(syncCoachPointer);
  }
  const modalOpen = () => !$('#veil').classList.contains('hidden');

  function choose(title, sub, options, learnHint, bestIndex = 0) {
    const showLearn = OBSIM.S && OBSIM.S.learningMode;
    openModal(`<h2>${title}</h2>${sub ? `<div class="muted">${sub}</div>` : ''}
      ${(showLearn && learnHint) ? `<div class="callout-note" style="border-left-color:var(--cyan);color:#d4f5f7"><b>💡 Petunjuk Mode Belajar:</b> ${learnHint}</div>` : ''}
      ${options.map((o, i) => {
        const isBest = showLearn && bestIndex === i;
        return `<button class="opt${isBest ? ' coach-best' : ''}" data-i="${i}">${o[0]}${isBest ? '<span class="coach-best-tag">REKOMENDASI</span>' : ''}</button>`;
      }).join('')}
      <div class="row"><button class="hbtn" data-cancel>Batal</button></div>`);
    $$('#veil [data-i]').forEach(b => {
      b.onclick = () => { closeModal(); options[+b.dataset.i][1](); renderAll(); };
    });
    $('#veil [data-cancel]').onclick = closeModal;
  }
  /* ---------- Mobile App Shell Helpers (Active only on mobile.html) ---------- */
  const isMobileApp = () => document.body && document.body.classList.contains('mobile-app');

  function setMobileTab(tab) {
    if (!isMobileApp()) return;
    document.body.dataset.mtab = tab;
    $$('.m-nav-btn').forEach(b => {
      const on = b.dataset.mtab === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    const sheet = $('#mSheetBackdrop');
    if (sheet) sheet.classList.add('hidden');
    if (tab === 'stage') {
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'));
        if (OBSIM.S) updateView();
      });
    }
    if (OBSIM.S) renderCoach();
  }

  function returnToBay() {
    if (!OBSIM.S) return;
    if (OBSIM.S.view !== 'bay') {
      OBSIM.S.view = 'bay';
      renderView();
      renderCoach();
    }
    if (isMobileApp()) {
      setMobileTab('stage');
    }
  }

  function fx(type, label, color) {
    // Always re-orient clinician back to Ruang Resusitasi (patient view) on both Desktop & Mobile!
    returnToBay();
    if (OBSIM.triggerBayFx) OBSIM.triggerBayFx(type, label, color);
  }

  function finding(title, html) {
    // Keep the current active stage view (e.g. Inspekulo, POCUS, Bay) — only ensure mobile shows stage tab!
    if (isMobileApp()) setMobileTab('stage');
    const f = $('#finding');
    f.innerHTML = `<button class="x" aria-label="Tutup temuan">×</button><h4>${title}</h4>${html}`;
    f.classList.remove('hidden');
    f.scrollTop = 0;
    f.querySelector('.x').onclick = () => f.classList.add('hidden');
  }

  function showLabs() {
    const L = labsNow(), bad = L.fib < 200;
    finding('Laboratorium & Bedside Clotting Test',
      `<p>Hb <b>${L.hb.toFixed(1)}</b> g/dL · Trombosit <b>${Math.round(L.plt)}.000</b>/µL · Fibrinogen <b>${Math.round(L.fib)}</b> mg/dL (${(L.fib / 100).toFixed(2)} g/L)</p>
       <p>Bedside clotting test (7 menit): ${bad ? '<b class="c-bad">tidak terbentuk bekuan stabil</b> (curiga hipofibrinogenemia / koagulopati).' : '<b class="c-good">bekuan stabil terbentuk.</b>'}</p>`);
  }

  function showMeows() {
    openModal(`<h2>Skor Peringatan Dini Obstetri (MEOWS)</h2>
      <div class="tscroll"><table><tr><th>Parameter</th><th>Nilai</th><th>Kuning</th><th>Merah</th></tr>
      ${meowsRows().map(x => `<tr><td>${x[0]}</td><td class="num ${x[2] === 2 ? 'c-bad' : x[2] === 1 ? 'c-warn' : 'c-good'}"><b>${x[1]}</b></td><td class="muted">${x[3]}</td><td class="muted">${x[4]}</td></tr>`).join('')}</table></div>
      <div class="callout-note">Pemicu MEOWS: <b>1 parameter merah</b> atau <b>2 parameter kuning</b> mewajibkan evaluasi dokter dan eskalasi segera.</div>
      <div class="row"><button class="cta" data-close>Tutup</button></div>`);
    $('#veil [data-close]').onclick = closeModal;
    mark('meows');
  }

  function showReference() {
    openModal(`<h2>📖 Kamus Istilah Obstetri &amp; Pedoman Klinis</h2>
      <h3>Kamus Cepat untuk Non-Obsgyn / Dokter Jaga</h3>
      <div class="tscroll"><table>
        <tr><th>Istilah</th><th>Arti Praktis di IGD / Ruang Bersalin</th></tr>
        <tr><td><b>QBL</b></td><td><i>Quantitative Blood Loss</i> — pengukuran darah objektif &amp; kumulatif: volume <i>drape</i> berskala + gravimetri linen/kasa (bedside <b>1 g ≈ 1 mL</b>; eksak FIGO 2025 <b>Δberat ÷ 1,05</b> karena berat jenis darah <b>1,030–1,060 g/cm³</b>). Wajib bebas kontaminasi ketuban, urin, dan cairan bilas.</td></tr>
        <tr><td><b>Drape Terkalibrasi</b></td><td>Kantong plastik penampung darah berskala mL (garis <b>300 mL Alert</b> &amp; <b>500 mL Action</b>) yang dipasang terlipat di bawah bokong dan baru dibuka segera setelah bayi &amp; air ketuban lahir.</td></tr>
        <tr><td><b>E-MOTIVE</b></td><td>Bundel WHO untuk PPH: <b>E</b>arly detection (deteksi dini) → <b>M</b>asase uterus, <b>O</b>ksitosin, <b>T</b>XA, <b>IV</b> cairan/darah, <b>E</b>xamine (kateter, jalan lahir, plasenta) &amp; Escalate dalam 15 menit.</td></tr>
        <tr><td><b>MEOWS</b></td><td><i>Modified Early Obstetric Warning System</i> — sistem peringatan dini ibu hamil/nifas. <b>1 merah</b> atau <b>2 kuning</b> wajib evaluasi dokter segera.</td></tr>
        <tr><td><b>4T</b></td><td>4 penyebab utama PPH: <b>Tone</b> (atonia/rahim lembek), <b>Trauma</b> (robekan serviks/vagina/perineum), <b>Tissue</b> (sisa plasenta/kotiledon), <b>Thrombin</b> (koagulopati/gangguan pembekuan).</td></tr>
        <tr><td><b>OUE &amp; Porsio</b></td><td>Ostium Uteri Eksternum (lubang mulut rahim) &amp; porsio (bagian leher rahim yang tampak saat inspekulo).</td></tr>
        <tr><td><b>Apeks Laserasi</b></td><td>Ujung terdalam dari robekan serviks/vagina. Jahitan wajib dimulai <b>di atas apeks</b> agar pembuluh darah yang tertarik ke atas tidak membentuk hematoma.</td></tr>
        <tr><td><b>Kotiledon</b></td><td>Keping-keping jaringan plasenta sisi ibu. Bila ada 1 kotiledon hilang/tertinggal di rahim, uterus tidak bisa berkontraksi sempurna.</td></tr>
        <tr><td><b>KBI</b></td><td>Kompresi Bimanual Interna — menjepit rahim di antara kepalan tangan dalam (di forniks anterior vagina) dan tangan luar di dinding perut (target 100–120 mmHg).</td></tr>
        <tr><td><b>UBT &amp; NASG</b></td><td><i>Uterine Balloon Tamponade</i> (balon kondom kateter diisi 300–500 mL NaCl di kavum uteri) &amp; <i>Non-pneumatic Anti-Shock Garment</i> (pembebat anti-syok untuk bridging/transfer).</td></tr>
      </table></div>
      <h3>Trigger E-MOTIVE, Acuan Berat Kering &amp; Kelas Perdarahan (Dr. Yudianto / FIGO 2025)</h3>
      <ul>
        <li>Trigger PPH: penilaian klinis, <b>atau</b> QBL ≥ 300 mL + vital abnormal (nadi &gt; 100, TDS &lt; 100, TDD &lt; 60, SI &gt; 1), <b>atau</b> QBL ≥ 500 mL.</li>
        <li>Berat kering acuan (Slide 73–77 Dr. Yudianto &amp; FIGO): pembalut bersalin <b>17 g</b> (Gbr A 80 mL · Gbr B 150 mL) · underpad <b>68 g</b> (Gbr C 500 mL · Gbr D 750 mL) · baki ginjal/bengkok <b>141 g</b> (bekuan 50–100 mL · cair ½ penuh 300 mL · penuh 600 mL) · kasa 10×10 cm <b>5 g</b> (jenuh Bose ≈ 60 mL).</li>
        <li>Berat jenis darah <b>1,030–1,060 g/cm³</b> (plasma 1,024–1,028 g/cm³); rumus eksak FIGO <b>Δberat ÷ 1,05</b> (praktis bedside <b>1 g ≈ 1 mL</b>).</li>
        <li>EBV ibu hamil <b>100 mL/kgBB</b> (dewasa tidak hamil 70 mL/kgBB): Kelas 0 (&lt;500 mL / &lt;10%), Kelas 1 (500–1.000 mL / &lt;15%, <i>Alert Line</i>), Kelas 2 (1.200–1.500 mL / 20–25%, <i>Action Line</i>), Kelas 3 (1.800–2.100 mL / 30–35%), Kelas 4 (&gt;2.400 mL / &gt;40%).</li>
      </ul>
      <h3>Perbedaan Antar Pedoman</h3>
      <ul>${OBSIM.GUIDELINE_NOTES.map(n => `<li>${n}</li>`).join('')}</ul>
      <h3>Sumber</h3>
      <ul>${OBSIM.SOURCES.map(s => `<li class="muted">${s}</li>`).join('')}</ul>
      <div class="callout-note">${CFG.DISCLAIMER}</div>
      <div class="row"><button class="cta" data-close>Tutup</button></div>`, true);
    $('#veil [data-close]').onclick = closeModal;
  }

  function declarePPH() {
    const S = OBSIM.S;
    if (S.over) return;
    if (S.did.pph !== undefined) {
      toast('PPH sudah dinyatakan', `Dinyatakan pada ${mmss(S.did.pph)}. Lanjutkan bundel MOTIVE.`);
      return;
    }
    const open = S.items.filter(i => !i.done).length;
    const data = `Drape: <b>${Math.round(S.drape)} mL</b> · QBL tercatat <b>${chartedQbl()} mL</b>${open ? ` · ${open} item belum ditimbang` : ''}<br>Nadi <b>${Math.round(S.hr)}</b> · TD <b>${Math.round(S.sbp)}/${Math.round(S.dbp)}</b> · SI <b>${shockIndex().toFixed(2)}</b>`;
    choose('Nyatakan PPH & Mulai Bundel E-MOTIVE?', data, [
      ['Ya — nyatakan PPH dan mulai bundel MOTIVE sekarang', () => {
        const basis = triggerBasis() || 'penilaian klinis (perdarahan berlebihan)';
        mark('pph');
        fx('pph', '🚨 PPH Dinyatakan · Bundel E-MOTIVE Aktif', '#ff646c');
        log(`PPH dinyatakan. Dasar: ${basis}.`, 'good');
        toast('PPH Dinyatakan', `Dasar: ${basis}. Selesaikan seluruh komponen MOTIVE dalam 15 menit.`, 'good');
      }],
      ['Belum — tunggu QBL mencapai 500 mL', () => {
        toast('500 mL hanya safety net', 'Trigger E-MOTIVE sudah terpenuhi oleh penilaian klinis atau ≥ 300 mL + tanda vital abnormal.', 'bad');
        log('Deklarasi PPH ditunda (menunggu 500 mL).', 'warn');
      }],
      ['Belum — tunggu sampai TD turun (hipotensi)', () => {
        toast('Hipotensi adalah tanda lambat', 'Kompensasi ibu hamil/pascasalin menyamarkan kehilangan darah; takikardia dan perfusi berubah lebih awal.', 'bad');
        log('Deklarasi PPH ditunda (menunggu hipotensi).', 'warn');
      }]
    ], 'Jangan tunggu TD turun atau darah tembus 500 mL! Bila QBL ≥ 300 mL dengan nadi > 100 atau SI > 1 (atau secara klinis perdarahan aktif), segera nyatakan PPH agar bundel E-MOTIVE dimulai dini.');
  }

  /* ---------- Clinical Actions ---------- */
  const needIV = () => {
    if (!OBSIM.S.did.iv) {
      toast('Belum ada akses IV', 'Pasang 2 jalur IV besar (16–18G) terlebih dahulu di tab Tindakan.');
      return true;
    }
    return false;
  };

  function orderBlood(type, n, name) {
    if (needIV()) return false;
    const S = OBSIM.S;
    const delay = S.did.mtp !== undefined ? 60 : 240;
    S.queue.push({ type, n, name, eta: S.t + delay });
    mark('blood');
    log(`${name} diminta, estimasi tiba dalam ${mmss(delay)}.`, 'warn');
    return true;
  }

  const ACT = {
    abcde() { mark('abcde'); spendActionTime('abcde'); returnToBay(); finding('Primary Survey (ABCDE)', `<p>${OBSIM.S.c.abcde}</p>`); log('Primary survey dilakukan.'); },
    history() {
      mark('history');
      spendActionTime('history');
      const c = OBSIM.S.c;
      returnToBay();
      finding('Anamnesis & Faktor Risiko', `<p>${c.history}</p><p class="muted">Estimasi volume darah (EBV) ±${c.ebv.toLocaleString('id-ID')} mL (100 mL/kg hamil aterm).</p>`);
      log('Anamnesis & faktor risiko dicatat.');
    },
    fundus() {
      const S = OBSIM.S;
      mark('fundus');
      spendActionTime('fundus');
      const firm = S.tone >= 0.8;
      const txt = !S.c.dx.tone ? S.c.fundus
        : firm ? 'Fundus sekarang keras, bulat, dan berkontraksi baik.'
        : S.tone > 0.5 ? 'Fundus mulai mengeras, tetapi cenderung lembek kembali bila stimulasi berhenti.'
        : S.c.fundus;
      returnToBay();
      finding('Palpasi Fundus Uteri', `<p>${txt}</p>`);
      log('Palpasi fundus uteri dilakukan.');
    },
    genital() { setView('spec'); },
    placenta() { mark('placenta'); spendActionTime('placenta'); returnToBay(); finding('Pemeriksaan Plasenta & Selaput', `<p>${OBSIM.S.c.placenta}</p>`); log('Kelengkapan plasenta & selaput diperiksa.'); },
    usg() { setView('usg'); },
    labs() {
      const S = OBSIM.S;
      if (S.labsShown) { returnToBay(); showLabs(); return; }
      if (S.labsAt === null) {
        spendActionTime('labs');
        S.labsAt = S.t + 120;
        fx('labs', '🧪 Sampel Lab & Crossmatch Dikirim', '#58bef5');
        log('Sampel DPL, koagulasi, fibrinogen, dan crossmatch dikirim.', 'warn');
        toast('Sampel Lab Dikirim', 'Hasil tersedia setelah ±2 menit waktu simulasi.');
      } else {
        returnToBay();
        toast('Menunggu Hasil Lab', 'Sampel sudah dikirim — majukan waktu +1 mnt untuk melihat hasil.');
      }
    },
    qbl() { setView('scale'); },
    meows() { showMeows(); },
    pph() { declarePPH(); },

    help() {
      if (OBSIM.S.did.help !== undefined) return;
      mark('help');
      spendActionTime('help');
      fx('help', '📣 Tim PPH & Konsulen Obsgyn Hadir!', '#f2c063');
      log('Tim dipanggil: konsulen Obsgyn, Anestesi, bidan/perawat tambahan, dan bank darah (tindakan paralel lebih cepat).', 'warn');
      toast('Bantuan Diaktifkan', 'Konsulen Obsgyn hadir & tim paralel aktif — durasi tindakan rutin berkurang ~30%.', 'good');
    },
    iv() {
      const S = OBSIM.S;
      if (S.did.iv !== undefined) return;
      mark('iv');
      spendActionTime('iv');
      fx('iv', '💉 2 Jalur IV 16G Terpasang + Sampel Lab', '#58bef5');
      log('2 jalur IV 16G terpasang + sampel darah diambil.', 'good');
      if (S.labsAt === null) S.labsAt = S.t + 150;
    },
    o2() { mark('o2'); spendActionTime('o2'); fx('o2', '💨 Sungkup O₂ NRM 10 L/mnt Terpasang', '#4de2e2'); log('Oksigen 8–10 L/menit via NRM/sungkup diberikan.', 'good'); },
    foley() {
      if (OBSIM.S.did.foley !== undefined) return;
      mark('foley');
      spendActionTime('foley');
      fx('foley', '💧 Kateter Urin Terpasang (350 mL)', '#ffe066');
      log('Kateter urin terpasang: urin 350 mL keluar, kandung kemih kosong & produksi urin terpantau.', 'good');
    },
    massage() {
      const S = OBSIM.S;
      mark('massage');
      S.massageUntil = S.t + 300;
      spendActionTime('massage');
      fx('massage', '✋ Masase Fundus Uteri Aktif', '#46dc8e');
      if (!S.c.dx.tone) {
        log('Masase fundus dilakukan (komponen M), namun uterus sudah keras — cari etiologi non-tonus.', 'warn');
        toast('Komponen M Selesai', 'Uterus sudah berkontraksi keras: sumber perdarahan bukan atonia uteri.');
      } else {
        log('Masase fundus uteri aktif hingga berkontraksi (≥ 1 menit).', 'good');
      }
    },
    warmer() { mark('warmer'); spendActionTime('warmer'); fx('warmer', '🔥 Selimut Hangat & Fluid Warmer Aktif', '#ffbd4a'); log('Selimut hangat & fluid warmer diaktifkan untuk cegah hipotermia.', 'good'); },

    oxytocin() {
      const S = OBSIM.S;
      if (S.did.oxyOk !== undefined) return toast('Sudah Diberikan', 'Oksitosin awal & rumatan sudah berjalan.');
      choose('Oksitosin (Lini Pertama)', 'Pilih regimen pemberian.', [
        ['10 IU IV lambat ≥ 2 menit (atau infus 10 menit), lanjut 20 IU/1.000 mL selama 4 jam', () => {
          if (needIV()) return;
          S.oxTone = 0.30; mark('oxy'); mark('oxyOk'); spendActionTime('oxytocin');
          fx('med', '💉 Oksitosin 10 IU IV Lambat + Rumatan', '#ffe066');
          log('Oksitosin 10 IU IV lambat + rumatan 20 IU/1.000 mL (4 jam).', 'good');
        }],
        ['10 IU IM', () => {
          S.oxTone = Math.max(S.oxTone, 0.18); mark('oxy'); spendActionTime('oxytocin');
          fx('med', '💉 Oksitosin 10 IU IM', '#ffbd4a');
          if (S.did.iv !== undefined) toast('Akses IV Sudah Ada', 'Rute IV memberi onset lebih cepat pada PPH dengan jalur IV.');
          log('Oksitosin 10 IU IM diberikan.', 'warn');
        }],
        ['10 IU IV bolus cepat (< 10 detik)', () => {
          if (needIV()) return;
          S.oxTone = Math.max(S.oxTone, 0.20); S.bolusDip += 18; mark('oxy'); spendActionTime('oxytocin');
          returnToBay();
          violate('Oksitosin 10 IU bolus IV cepat', 'Bolus IV cepat 10 IU memicu vasodilatasi hebat, hipotensi, dan iskemia miokard. E-MOTIVE: ≥ 2 menit; SOGC 431: bolus cepat maks 3 IU.');
        }],
        ['Drip rumatan 20 IU/1.000 mL saja tanpa dosis awal', () => {
          if (needIV()) return;
          S.oxTone = Math.max(S.oxTone, 0.10); mark('oxy'); spendActionTime('oxytocin');
          fx('med', '💧 Oksitosin Drip Rumatan', '#ffbd4a');
          toast('Dosis Awal Belum Masuk', 'Rumatan saja terlalu lambat untuk PPH aktif.');
          log('Oksitosin drip tanpa dosis awal.', 'warn');
        }]
      ], 'Oksitosin adalah uterotonik lini pertama: berikan 10 IU IV LAMBAT ≥ 2 menit (jangan bolus cepat <10 detik karena menyebabkan hipotensi berat!) lalu lanjut rumatan 20 IU/1.000 mL dalam 4 jam.');
    },

    txa() {
      const S = OBSIM.S;
      if (S.did.txa !== undefined) {
        const wait = S.did.txa + CFG.TXA_REPEAT_MIN_SEC - S.t;
        if (S.did.txa2 !== undefined) return toast('TXA Sudah 2 Dosis', 'Batas 2 dosis (1 g + 1 g) sudah tercapai.');
        if (wait > 0) return toast('Belum Waktunya Dosis Kedua', `Dosis kedua 1 g IV bila masih berdarah ≥ 30 menit setelah dosis pertama (sisa ${mmss(wait)}).`);
        mark('txa2'); spendActionTime('txa'); fx('med', '💉 TXA Dosis Ke-2 (1 g IV)', '#46dc8e'); log('Asam traneksamat 1 g IV dosis kedua diberikan.', 'good'); return;
      }
      choose('Asam Traneksamat (TXA)', 'Berikan ≤ 3 jam sejak persalinan.', [
        ['1 g IV selama 10 menit (WHO / E-MOTIVE)', () => {
          if (needIV()) return;
          mark('txa'); spendActionTime('txa'); fx('med', '💉 TXA 1 g IV Masuk', '#46dc8e'); log('TXA 1 g IV selama 10 menit.', 'good');
        }],
        ['1 g IV injeksi perlahan 30–60 detik (SOGC 431)', () => {
          if (needIV()) return;
          mark('txa'); spendActionTime('txa'); fx('med', '💉 TXA 1 g IV Masuk', '#46dc8e'); log('TXA 1 g IV (30–60 detik).', 'good');
          toast('Catatan Pedoman', 'SOGC 431 membolehkan 30–60 detik; WHO/E-MOTIVE 10 menit. Tidak dipenalti.', 'good');
        }],
        ['Tunda dulu, berikan hanya bila uterotonik gagal', () => {
          toast('Efek TXA Bergantung Waktu', 'Berikan sedini mungkin (≤ 3 jam pascasalin) bersama uterotonik.', 'bad');
          log('Pemberian TXA ditunda.', 'warn');
        }]
      ], 'TXA 1 g IV wajib diberikan sedini mungkin (≤ 3 jam pascasalin) BERSAMAAN dengan uterotonik. Baik 10 menit (WHO) maupun 30–60 detik (SOGC) sama-sama aman di simulasi ini.');
    },

    miso() {
      const S = OBSIM.S;
      if (S.did.miso !== undefined) return toast('Sudah Diberikan', 'Misoprostol sudah masuk.');
      choose('Misoprostol (PGE1)', 'Pilih dosis dan rute.', [
        ['800 µg sublingual, dosis tunggal (FIGO / WHO)', () => {
          mark('miso'); S.feverT = S.t; spendActionTime('miso');
          fx('med', '💊 Misoprostol 800 µg Sublingual', '#ffe066');
          log('Misoprostol 800 µg sublingual diberikan. Pantau menggigil/demam.', 'good');
        }],
        ['800 µg per rektal', () => {
          mark('miso'); S.feverT = S.t; S.misoPR = true; spendActionTime('miso');
          fx('med', '💊 Misoprostol 800 µg Rektal', '#ffbd4a');
          toast('Rute Kurang Ideal', 'Rute rektal onsetnya lambat dan bioavailabilitas lebih rendah; SOGC tidak merekomendasikan rute rektal.');
          log('Misoprostol 800 µg per rektal (onset lambat).', 'warn');
        }],
        ['800 µg sublingual, ulang tiap 15 menit', () => {
          mark('miso'); S.feverT = S.t - 500; spendActionTime('miso');
          returnToBay();
          violate('Misoprostol dosis berulang', 'Risiko hiperpireksia berat tanpa manfaat tambahan yang jelas.');
        }]
      ]);
    },

    ergo() {
      const S = OBSIM.S;
      if (S.did.ergoOk !== undefined) return toast('Sudah Diberikan', 'Metilergometrin sudah masuk.');
      const bp = `TD saat ini ${Math.round(S.sbp)}/${Math.round(S.dbp)} mmHg. Kontraindikasi: hipertensi & preeklampsia.`;
      const give = iv => {
        if (S.c.htn) {
          S.surge += 40; spendActionTime('ergo');
          violate('Ergometrin pada hipertensi/preeklampsia', 'Kontraindikasi absolut: vasokonstriksi hebat, krisis hipertensi, dan risiko stroke.');
          return;
        }
        mark('ergoOk'); spendActionTime('ergo');
        fx('med', '💉 Metilergometrin 0,2 mg ' + (iv ? 'IV' : 'IM'), '#ffe066');
        if (iv) { S.surge += 18; toast('Perhatian Rute IV', 'IM lebih aman; bolus IV cepat memicu lonjakan TD dan mual hebat.'); }
        log('Metilergometrin 0,2 mg ' + (iv ? 'IV' : 'IM') + ' diberikan.', 'good');
      };
      choose('Metilergometrin', bp, [
        ['0,2 mg IM', () => give(false)],
        ['0,2 mg IV bolus cepat', () => give(true)],
        ['Jangan berikan pada pasien ini', () => log('Ergometrin tidak diberikan.')]
      ], S.c.htn ? 'HATI-HATI! Pasien ini memiliki hipertensi / preeklampsia — ergometrin KONTRAINDIKASI ABSOLUT!' : 'Metilergometrin 0,2 mg IM aman bila tidak ada hipertensi/preeklampsia; hindari bolus IV cepat.', S.c.htn ? 2 : 0);
    },

    carbo() {
      const S = OBSIM.S;
      if (S.did.carbo !== undefined) return toast('Sudah Diberikan', 'Carboprost 0,25 mg IM dapat diulang tiap 15 menit, maks 2 mg.');
      choose('Carboprost (PGF2α)', 'Hindari pada asma / penyakit saluran napas reaktif.', [
        ['0,25 mg IM', () => {
          if (S.c.asthma) {
            violate('Carboprost pada pasien asma', 'Risiko bronkospasme berat.');
            return;
          }
          mark('carbo'); spendActionTime('carbo'); fx('med', '💉 Carboprost 0,25 mg IM', '#ffe066'); log('Carboprost 0,25 mg IM diberikan.', 'good');
        }],
        ['0,25 mg IV bolus', () => {
          mark('carbo'); mark('carboIV'); spendActionTime('carbo');
          violate('Carboprost diberikan IV', 'Carboprost dilarang IV karena risiko bronkospasme dan kolaps kardiopulmoner.');
        }]
      ]);
    },

    calcium() {
      if (needIV()) return;
      OBSIM.S.ca++; mark('ca'); spendActionTime('calcium');
      fx('med', '💉 Kalsium IV Masuk', '#46dc8e');
      log('Kalsium IV (CaCl₂ 10% 10 mL atau Ca glukonas ekivalen) perlahan diberikan.', 'good');
    },

    kbi() { setView('kbi'); },

    evac() {
      const S = OBSIM.S;
      if (S.evac) return toast('Sudah Dilakukan', 'Kavum uteri sudah dievakuasi.');
      choose('Evakuasi Sisa Jaringan Kavum Uteri', 'Pilih pendekatan.', [
        ['Eksplorasi manual dengan analgesia adekuat + antibiotik profilaksis', () => {
          mark('evac');
          if (S.c.dx.tissue) {
            S.evac = true; spendActionTime('evac');
            fx('evac', '✓ Sisa Kotiledon Plasenta Dievakuasi', '#46dc8e');
            log('Sisa kotiledon (±4 cm) dan selaput berhasil dievakuasi.', 'good');
            finding('Hasil Eksplorasi Kavum Uteri', '<p>Dikeluarkan sisa kotiledon ±4 cm dan fragmen selaput. Uterus mulai berkontraksi lebih baik.</p>');
          } else {
            spendActionTime('evac');
            violate('Eksplorasi kavum tanpa indikasi', 'Kavum uteri bersih. Tindakan invasif tanpa indikasi meningkatkan risiko infeksi dan membuang waktu.');
          }
        }],
        ['Kuretase tajam segera tanpa analgesia', () => {
          mark('evac');
          S.evac = !!S.c.dx.tissue; spendActionTime('evac');
          violate('Kuretase tajam tanpa analgesia', 'Nyeri hebat dan risiko perforasi tinggi pada uterus pascasalin yang lunak.');
        }]
      ], 'Uterus pascasalin masih sangat lunak dan mudah perforasi! Pilih eksplorasi manual dengan analgesia adekuat + antibiotik profilaksis (bukan kuretase tajam tanpa analgesia).');
    },

    repair() { setView('spec'); },

    ubt() {
      const S = OBSIM.S;
      if (S.did.ubt !== undefined) return toast('UBT Sudah Terpasang', 'Pantau keluaran drape dan tinggi fundus.');
      choose('Tamponade Balon Uterus (Kondom Kateter / Bakri)', 'Pastikan trauma jalan lahir & sisa plasenta sudah disingkirkan.', [
        ['Isi 300–500 mL NaCl hangat sampai perdarahan berkurang, pantau drape & fundus', () => {
          mark('ubt'); spendActionTime('ubt');
          if (S.c.dx.tissue && !S.evac) {
            violate('UBT dipasang di atas sisa plasenta', 'Balon tamponade tidak efektif sebelum sisa jaringan dievakuasi.');
            return;
          }
          if (!S.c.dx.tone) {
            violate('UBT tanpa atonia uteri', 'Sumber perdarahan berada di jalan lahir (trauma), bukan kavum uteri.');
            return;
          }
          S.ubtTone = 0.55;
          fx('ubt', '🎈 Tamponade Balon Uterus (400 mL) Terpasang', '#46dc8e');
          log('Tamponade balon uterus terpasang (400 mL NaCl hangat).', 'good');
        }],
        ['Isi 100 mL NaCl saja', () => {
          mark('ubt'); spendActionTime('ubt');
          S.ubtTone = (S.c.dx.tissue && !S.evac) ? 0 : 0.18;
          fx('ubt', '🎈 UBT Diisi 100 mL (Kurang Optimal)', '#ffbd4a');
          toast('Volume Kurang', 'Umumnya butuh 300–500 mL agar dinding kavum terkompresi merata.');
          log('UBT diisi 100 mL (kurang optimal).', 'warn');
        }]
      ]);
    },

    aorta() {
      const S = OBSIM.S;
      S.aortaOn = !S.aortaOn;
      if (S.aortaOn) { mark('aorta'); spendActionTime('aorta'); fx('aorta', '✋ Kompresi Aorta Abdominalis Aktif', '#ff646c'); }
      else { returnToBay(); }
      log(S.aortaOn ? 'Kompresi aorta abdominalis aktif (pulsasi femoralis hilang).' : 'Kompresi aorta dilepas.', S.aortaOn ? 'good' : 'warn');
    },

    nasg() { mark('nasg'); spendActionTime('nasg'); fx('nasg', '🩹 Anti-Shock Garment (NASG) Terpasang', '#58bef5'); log('Non-pneumatic anti-shock garment (NASG) dipasang sebagai bridging.', 'good'); },

    theatre() {
      const S = OBSIM.S;
      choose('Eskalasi ke Kamar Operasi',
        'Pasien ditransfer ke tim Obsgyn & Anestesi untuk tata laksana bedah (jahitan kompresi B-Lynch, ligasi vaskular, atau histerektomi). Fase IGD/ruang resusitasi berakhir dan dilanjutkan ke debrief.', [
        ['Eskalasi & transfer ke kamar operasi sekarang', () => {
          const tried = S.did.oxy !== undefined && S.did.txa !== undefined &&
            (S.did.ubt !== undefined || S.kbiSec > 45 || S.did.miso !== undefined || S.did.carbo !== undefined || S.clamped);
          const traumaUnhandled = S.c.dx.trauma && !S.clamped && S.repair < 1;
          const okEsc = (tried && !controlled() && !traumaUnhandled) || (S.c.dx.trauma && S.clamped && S.did.help !== undefined);
          finish(okEsc ? 'surgery' : 'surgeryEarly');
        }],
        ['Belum — lanjutkan stabilisasi di ruang resusitasi', () => {}]
      ], 'Eskalasi ke OK dipilih bila perdarahan refrakter walau bundel awal, uterotonik, & bridging (KBI/UBT/klem) sudah dikerjakan, atau pasien tidak stabil.', -1);
    },

    cryst() {
      if (needIV()) return;
      const S = OBSIM.S;
      S.cryst += 500; mark('cryst'); spendActionTime('cryst');
      fx('fluid', `💧 Kristaloid Hangat +500 mL (Total ${S.cryst} mL)`, '#58bef5');
      log(`Kristaloid isotonik hangat 500 mL (total ${S.cryst} mL).`);
      if (S.cryst >= 2000 && !S.prc && !S.did.over) {
        mark('over');
        violate('Kristaloid ≥ 2 L tanpa produk darah', 'Risiko koagulopati dilusional dan hipotermia. Segera beralih ke resusitasi berbasis darah.');
      }
    },

    mtp() {
      const S = OBSIM.S;
      if (S.did.mtp !== undefined) return;
      mark('mtp'); spendActionTime('mtp');
      fx('mtp', '🚨 Protokol Transfusi Masif (MTP) Aktif!', '#ff646c');
      log('Protokol Transfusi Masif (MTP) diaktifkan (target rasio 1:1:1 atau 2:1:1).', 'warn');
      S.queue.forEach(q => { q.eta = Math.min(q.eta, S.t + 60); });
    },
    prc()  { if (!orderBlood('prc', 2, 'PRC 2 unit')) return; spendActionTime('prc'); fx('blood', '🩸 PRC 2 Unit Diminta', '#ff646c'); },
    ffp()  { if (!orderBlood('ffp', 2, 'FFP 2 unit')) return; spendActionTime('ffp'); fx('blood', '🟡 FFP 2 Unit Diminta', '#ffbd4a'); },
    tc()   { if (!orderBlood('tc', 1, 'Trombosit 1 dosis')) return; spendActionTime('tc'); fx('blood', '🟡 Trombosit Diminta', '#ffbd4a'); },
    cryo() { if (!orderBlood('cryo', 1, 'Kriopresipitat 10 unit')) return; spendActionTime('cryo'); fx('blood', '🟡 Kriopresipitat 10U Diminta', '#ffe066'); }
  };

  function run(k) {
    if (!OBSIM.S || OBSIM.S.over) return;
    if (ACT[k]) ACT[k]();
    renderAll();
  }

  /* ---------- Action Menu ---------- */
  const MENU = {
    periksa: ['Periksa', [
      ['Penilaian Awal', [
        ['abcde', 'Primary survey (ABCDE)', 'Airway sampai exposure'],
        ['history', 'Anamnesis & faktor risiko', 'Persalinan, komorbid, EBV'],
        ['pph', 'Nyatakan PPH (E-MOTIVE)', 'Konfirmasi trigger & mulai bundel'],
        ['meows', 'Lihat tabel MEOWS', 'Cek pemicu kuning/merah']
      ]],
      ['Cari Etiologi (4T)', [
        ['fundus', 'Palpasi fundus uteri', 'Tonus, tinggi fundus, kandung kemih'],
        ['genital', 'Inspekulo jalan lahir', 'Serviks 360°, vagina, perineum'],
        ['placenta', 'Periksa plasenta & selaput', 'Kelengkapan kotiledon'],
        ['usg', 'POCUS / USG bedside', 'Kavum uteri & cairan bebas RUQ'],
        ['labs', 'Lab & bedside clotting', 'DPL, koagulasi, fibrinogen']
      ]],
      ['Kuantifikasi Darah', [
        ['qbl', 'Estimasi visual & QBL', 'Drape + timbang linen (17/68/141 g)']
      ]]
    ]],
    obat: ['Obat', [
      ['Uterotonik', [
        ['oxytocin', 'Oksitosin', 'Lini pertama (IV lambat + rumatan)'],
        ['miso', 'Misoprostol', '800 µg SL (FIGO/WHO)'],
        ['ergo', 'Metilergometrin', '0,2 mg IM — cek TD/PEB'],
        ['carbo', 'Carboprost (PGF2α)', '0,25 mg IM — cek asma']
      ]],
      ['Hemostatik & Koreksi', [
        ['txa', 'Asam traneksamat (TXA)', '1 g IV ≤ 3 jam pascasalin'],
        ['calcium', 'Kalsium IV', 'Koreksi hipokalsemia saat transfusi']
      ]]
    ]],
    tindakan: ['Tindakan', [
      ['Bundel Awal & Suportif', [
        ['help', 'Panggil bantuan', 'Obsgyn, Anestesi, tim & bank darah'],
        ['iv', '2 jalur IV 16–18G + sampel', 'Akses resusitasi besar'],
        ['massage', 'Masase fundus uteri', 'Komponen M (≥ 1 menit)'],
        ['foley', 'Pasang kateter urin', 'Kosongkan vesika + pantau output'],
        ['o2', 'Oksigen 8–10 L/mnt', 'Sungkup / NRM'],
        ['warmer', 'Cegah hipotermia', 'Selimut & penghangat cairan']
      ]],
      ['Kontrol Sumber & Eskalasi', [
        ['kbi', 'Kompresi bimanual interna', 'Buka modul KBI'],
        ['evac', 'Evakuasi kavum uteri', 'Keluarkan sisa jaringan/kotiledon'],
        ['repair', 'Klem / jahit laserasi', 'Buka modul Inspekulo'],
        ['ubt', 'Tamponade balon (UBT)', 'Kondom kateter / Bakri'],
        ['aorta', 'Kompresi aorta', 'Kontrol temporer (toggle)'],
        ['nasg', 'Pasang NASG', 'Bridging syok / transfer'],
        ['theatre', 'Eskalasi ke kamar operasi', 'Transfer ke tim Obsgyn–OK', 'danger']
      ]]
    ]],
    darah: ['Cairan/Darah', [
      ['Kristaloid', [
        ['cryst', 'Kristaloid hangat 500 mL', 'Batasi < 2 L sebelum darah']
      ]],
      ['Produk Darah & MTP', [
        ['mtp', 'Aktifkan protokol MTP', 'Percepat suplai rasio 1:1:1 / 2:1:1'],
        ['prc', 'PRC 2 unit', 'Oxygen-carrying capacity'],
        ['ffp', 'FFP 2 unit', 'Faktor koagulasi'],
        ['tc', 'Trombosit 1 dosis', 'Target > 50.000/µL'],
        ['cryo', 'Kriopresipitat 10 unit', 'Target fibrinogen ≥ 2 g/L']
      ]]
    ]]
  };

  function doneLabel(k) {
    const S = OBSIM.S, d = S.did;
    const map = {
      abcde: d.abcde, history: d.history, fundus: d.fundus, genital: d.genital,
      placenta: d.placenta, usg: d.usg, help: d.help, iv: d.iv, foley: d.foley,
      o2: d.o2, warmer: d.warmer, txa: d.txa, miso: d.miso, ergo: d.ergoOk,
      carbo: d.carbo, ubt: d.ubt, nasg: d.nasg, mtp: d.mtp, oxytocin: d.oxy, pph: d.pph
    };
    if (k === 'labs') return S.labsShown ? 'Lihat hasil' : S.labsAt !== null ? 'Diproses…' : '';
    if (k === 'massage') return S.t < S.massageUntil ? 'Aktif' : (d.massage !== undefined ? '✓ ' + mmss(d.massage) : '');
    if (k === 'aorta') return S.aortaOn ? 'Aktif' : '';
    if (k === 'kbi') return S.kbiOn ? 'Aktif' : (d.kbi !== undefined ? '✓' : '');
    if (k === 'evac') return S.evac ? '✓' : '';
    if (k === 'repair') return S.repair >= 1 ? '✓ Jahit' : S.clamped ? 'Diklem' : '';
    if (k === 'cryst') return S.cryst ? S.cryst + ' mL' : '';
    if (k === 'calcium') return S.ca ? '×' + S.ca : '';
    if (['prc', 'ffp', 'tc', 'cryo'].includes(k)) {
      const inq = S.queue.filter(q => q.type === k).reduce((a, q) => a + q.n, 0);
      const u = k === 'cryo' ? '×10U' : k === 'tc' ? ' ds' : ' U';
      return (S[k] ? S[k] + u : '') + (inq ? ' · kirim…' : '');
    }
    if (k === 'txa' && d.txa2 !== undefined) return '✓✓';
    return map[k] !== undefined ? '✓ ' + mmss(map[k]) : '';
  }

  /* ---------- HUD & View Routing ---------- */
  const VIEWS = [
    ['bay',   'Ruang Resusitasi', false],
    ['spec',  'Inspekulo',        false],
    ['kbi',   'KBI',              false],
    ['usg',   'POCUS / USG',      false],
    ['scale', 'Timbangan QBL',    false]
  ];

  function setView(v) {
    // In Alt 3D mode, smoothly dive the 3D camera from Lithotomy bed straight into the Speculum POV!
    if (v === 'spec' && OBSIM.S.view === 'bay' && OBSIM.diveToSpeculum) {
      $('#finding').classList.add('hidden');
      OBSIM.diveToSpeculum(() => {
        OBSIM.S.view = 'spec';
        renderView();
        renderCoach();
      });
      return;
    }
    OBSIM.S.view = v;
    $('#finding').classList.add('hidden');
    if (isMobileApp()) setMobileTab('stage');
    renderView();
    renderCoach();
    if (!isMobileApp() && window.matchMedia('(max-width:1080px)').matches) {
      $('#left').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function renderView() {
    const S = OBSIM.S;
    $('#views').innerHTML = VIEWS.map(([k, n, isNew]) =>
      `<button role="tab" aria-selected="${S.view === k}" data-v="${k}">${n}${isNew ? '<span class="badge-new">BARU</span>' : ''}</button>`
    ).join('');
    $$('#views button').forEach(b => { b.onclick = () => setView(b.dataset.v); });
    const el = $('#view');
    const mod = OBSIM.VIEWS[S.view];
    if (mod && mod.render) mod.render(el);
    updateView();
  }

  function updateView() {
    const mod = OBSIM.VIEWS[OBSIM.S.view];
    if (mod && mod.update) mod.update();
  }

  function renderDock() {
    const S = OBSIM.S;
    $('#dtabs').innerHTML = Object.entries(MENU).map(([k, v]) =>
      `<button role="tab" aria-selected="${S.tab === k}" data-tab="${k}">${v[0]}</button>`
    ).join('');
    $$('#dtabs button').forEach(b => {
      b.onclick = () => { S.tab = b.dataset.tab; renderDock(); renderCoach(); $('#actions').scrollTop = 0; };
    });
    const box = $('#actions'), y = box.scrollTop;
    box.innerHTML = MENU[S.tab][1].map(([g, list]) =>
      `<div class="grp">${g}</div>` + list.map(([k, t, s, extraCls]) => {
        const d = doneLabel(k);
        const isDone = d && d !== 'Diproses…' && !d.includes('kirim');
        const dur = S.timeMode === 'action' ? fmtDur(actionSeconds(k)) : '';
        return `<button class="act${isDone ? ' done' : ''}${extraCls ? ' ' + extraCls : ''}" data-k="${k}">
          <span><b>${t}${dur ? `<span class="act-dur">${dur}</span>` : ''}</b><small>${s}</small></span><em data-d="${k}">${d}</em></button>`;
      }).join('')
    ).join('');
    $$('.act', box).forEach(b => { b.onclick = () => run(b.dataset.k); });
    box.scrollTop = y;
  }

  function renderDx() {
    const S = OBSIM.S;
    const names = { tone: 'Tone', trauma: 'Trauma', tissue: 'Tissue', thrombin: 'Thrombin' };
    const st = ['belum', 'positif', 'negatif'];
    $('#tees').innerHTML = Object.keys(names).map(k =>
      `<button class="${['', 'yes', 'no'][S.dxPick[k]]}" data-t="${k}">${names[k]}<span>${st[S.dxPick[k]]}</span></button>`
    ).join('');
    $$('#tees button').forEach(b => {
      b.onclick = () => { const k = b.dataset.t; S.dxPick[k] = (S.dxPick[k] + 1) % 3; renderDx(); renderCoach(); };
    });
  }

  function renderEmotive() {
    const S = OBSIM.S, box = $('#emotive');
    if (!box) return;
    if (!box.firstChild) {
      box.innerHTML = `<div class="emchips">${bundleItems().map((b, i) =>
        i === 0
          ? `<button class="em" id="em0"><b></b><span><i></i><small></small></span></button>`
          : `<div class="em" id="em${i}" tabindex="0" role="button"><b></b><span><i></i><small></small></span></div>`
      ).join('')}</div>
      <div class="eminfo"><span id="emClock"></span><span id="emFlags"></span></div>`;
      $('#em0').onclick = declarePPH;
      $$('div.em', box).forEach(e => {
        e.onclick = () => {
          const b = bundleItems()[+e.id.slice(2)];
          toast(`${b.l} · ${b.n}`, b.ok ? 'Komponen ini sudah terpenuhi.' : 'Status: ' + b.todo + '.');
        };
      });
    }
    const all = bundleItems();
    all.forEach((b, i) => {
      const e = $('#em' + i);
      const st = b.ok ? 'ok' : b.part ? 'part' : (i === 0 && triggerBasis()) ? 'alert' : '';
      e.className = 'em ' + st;
      e.querySelector('b').textContent = b.l;
      e.querySelector('i').textContent = b.n;
      e.querySelector('small').textContent = b.ok
        ? (i === 0 ? mmss(S.did.pph) : '✓')
        : (i === 0 && S.did.pph === undefined && triggerBasis() ? 'Trigger terpenuhi!' : b.todo);
    });
    const c = $('#emClock'), n = all.slice(1).filter(b => b.ok).length;
    if (refractory()) {
      c.className = 'c-bad';
      c.textContent = 'PPH REFRAKTER: cari 4T · bridging · eskalasi!';
    } else if (n === 5) {
      const late = bundleItems(CFG.BUNDLE_WINDOW_SEC).slice(1).some(b => !b.ok);
      c.className = late ? 'c-warn' : 'c-good';
      c.textContent = late ? 'Bundel MOTIVE lengkap (melewati 15 mnt)' : 'Bundel MOTIVE lengkap ≤ 15 mnt ✓';
    } else {
      const left = CFG.BUNDLE_WINDOW_SEC - S.t;
      c.className = left < 0 ? 'c-bad' : left < 300 ? 'c-warn' : '';
      c.textContent = left < 0 ? `Lewat 15 menit · MOTIVE ${n}/5` : `MOTIVE ${n}/5 · sisa ${mmss(left)}`;
    }
    const f = redFlags(), fe = $('#emFlags');
    fe.className = f.length ? 'c-bad' : 'muted';
    fe.textContent = f.length ? 'Red flag: ' + f.join(' · ') : 'Belum ada red flag mayor';
  }

  function updateHud() {
    const S = OBSIM.S, si = shockIndex(), m = meowsSummary(), q = chartedQbl();
    const open = S.items.filter(i => !i.done).length;
    const set = (id, v, cls) => {
      const e = $('#v-' + id);
      if (!e) return;
      e.querySelector('strong').innerHTML = v;
      e.className = 'vt ' + (cls || '');
    };
    set('hr', Math.round(S.hr) + '<i>/mnt</i>', S.hr > 120 ? 'r' : S.hr >= 100 ? 'y' : 'g');
    set('bp', Math.round(S.sbp) + '/' + Math.round(S.dbp), (S.sbp < 90 || S.sbp > 160 || S.dbp > 100) ? 'r' : (S.sbp <= 100 || S.sbp >= 150 || S.dbp >= 90) ? 'y' : 'g');
    set('rr', Math.round(S.rr) + '<i>/mnt</i>', (S.rr < 10 || S.rr > 30) ? 'r' : S.rr >= 21 ? 'y' : 'g');
    set('spo2', Math.round(S.spo2) + '<i>%</i>', S.spo2 < 95 ? 'r' : 'g');
    set('temp', S.temp.toFixed(1) + '<i>°C</i>', (S.temp < 35 || S.temp > 38) ? 'r' : S.temp < 36 ? 'y' : 'g');
    set('si', si.toFixed(2), si >= 1.2 ? 'r' : si >= 0.9 ? 'y' : 'g');
    set('meows', `${m.r}<i>merah</i> ${m.y}<i>kuning</i>`, m.cls);
    set('qbl', `${q}<i>mL${open ? ` · ${open} blm timbang` : ''}</i>`, triggerBasis() ? 'r' : q >= 300 ? 'y' : '');
    $('#clock').textContent = mmss(S.t);
    renderEmotive();

    /* Sync always-visible mobile sticky telemetry strip & bottom nav badges */
    if (isMobileApp()) {
      const mSet = (id, val, cls) => {
        const el = $('#m-' + id);
        if (!el) return;
        const b = el.querySelector('b');
        if (b) b.textContent = val;
        el.className = (el.tagName === 'BUTTON' ? 'mv mv-btn ' : 'mv ') + (cls || '');
      };
      mSet('hr', Math.round(S.hr), S.hr > 120 ? 'r' : S.hr >= 100 ? 'y' : 'g');
      mSet('bp', Math.round(S.sbp) + '/' + Math.round(S.dbp), (S.sbp < 90 || S.sbp > 160 || S.dbp > 100) ? 'r' : (S.sbp <= 100 || S.sbp >= 150 || S.dbp >= 90) ? 'y' : 'g');
      mSet('spo2', Math.round(S.spo2) + '%', S.spo2 < 95 ? 'r' : 'g');
      mSet('si', si.toFixed(2), si >= 1.2 ? 'r' : si >= 0.9 ? 'y' : 'g');
      mSet('qbl', q + 'mL', triggerBasis() ? 'r' : q >= 300 ? 'y' : '');
      mSet('meows', m.r ? `${m.r}M ${m.y}K` : `${m.y}K`, m.cls);

      const allB = bundleItems();
      const okB = allB.filter(x => x.ok).length;
      const eb = $('#m-em-badge');
      if (eb) {
        eb.textContent = `${okB}/6`;
        eb.className = 'm-nav-badge' + (okB === 6 ? ' ok' : (S.did.pph === undefined && triggerBasis()) ? ' alert' : '');
      }
      const marked4T = Object.values(S.dxPick).filter(v => v !== 0).length;
      const db = $('#m-dx-badge');
      if (db) {
        db.textContent = `${marked4T}/4`;
        db.className = 'm-nav-badge' + (marked4T === 4 ? ' ok' : '');
      }
    }
  }

  /* ---------- Step-by-Step Clinical Learning Mode Coach ---------- */
  function getCoachGuidance() {
    const S = OBSIM.S, c = S.c, d = S.did;
    if (!S || S.over) return null;

    // 1. Objective Blood Loss (QBL) first or early
    if (d.weigh === undefined) {
      return {
        tag: 'LANGKAH 1 · UKUR JUMLAH DARAH OBJEKTIF (QBL)',
        title: S.view === 'scale'
          ? (!S.visual ? 'Amati 4 gambar di bawah, geser taksiran visualmu, lalu klik "Kunci Taksiran"' : 'Klik "⚖ Timbang" atau "⚖ Timbang Semua" untuk mencatat QBL objektif!')
          : 'Buka tab "Timbangan QBL" untuk mengukur jumlah darah secara objektif',
        why: 'QBL kumulatif = isi drape (bebas ketuban/urin) + gravimetri linen/kasa (1 g ≈ 1 mL; ρ darah 1,05 g/mL). Taksiran mata sering underestimate 30–50% pada PPH berat.',
        view: 'scale',
        scaleScroll: S.view === 'scale' ? (!S.visual ? '#lockv' : '#weighAll, [data-w]') : null,
        btnText: S.view === 'scale' ? (!S.visual ? 'Ke Tombol Kunci ↓' : 'Ke Tombol Timbang ↓') : 'Buka Timbangan QBL'
      };
    }
    // 2. Declare PPH (E-MOTIVE)
    if (d.pph === undefined) {
      return {
        tag: 'LANGKAH 2 · E-MOTIVE (EARLY DETECTION)',
        title: 'Nyatakan PPH sekarang lewat chip "E · Deteksi dini" di panel kiri',
        why: 'Trigger WHO/FIGO 2025: penilaian klinis, ATAU QBL ≥ 300 mL dengan vital abnormal (nadi > 100, SI > 1), ATAU ≥ 500 mL. Jangan menunggu hipotensi karena ibu pascasalin mengkompensasi TD sampai syok berat.',
        tab: 'periksa', actionKey: 'pph', emId: 'em0',
        btnText: 'Nyatakan PPH'
      };
    }
    // 3. Call for help early (activates parallel team speed + OBGYN!)
    if (d.help === undefined) {
      return {
        tag: 'LANGKAH 3 · AKTIVASI TIM & DELEGASI',
        title: 'Klik "Panggil bantuan" di tab Tindakan',
        why: 'PPH adalah kegawatdaruratan berbasis tim. Memanggil Konsulen Obsgyn, Anestesi, dan bank darah sejak awal juga mengaktifkan delegasi paralel sehingga durasi tindakan rutin di simulasi lebih cepat ~30%.',
        tab: 'tindakan', actionKey: 'help',
        btnText: 'Ke Tab Tindakan'
      };
    }
    // 4. Two large-bore IV lines
    if (d.iv === undefined) {
      return {
        tag: 'LANGKAH 4 · AKSES RESUSITASI (IV)',
        title: 'Pasang "2 jalur IV 16–18G + sampel" di tab Tindakan',
        why: 'Dua jalur IV kaliber besar wajib terpasang lebih dulu agar oksitosin IV, TXA, cairan hangat, dan produk darah bisa masuk bersamaan sekaligus mengambil sampel DPL, fibrinogen, dan crossmatch.',
        tab: 'tindakan', actionKey: 'iv',
        btnText: 'Ke Tab Tindakan'
      };
    }
    // 5. Uterine massage (M)
    if (d.massage === undefined) {
      return {
        tag: 'LANGKAH 5 · BUNDEL E-MOTIVE (M: MASASE)',
        title: 'Lakukan "Masase fundus uteri" di tab Tindakan',
        why: 'Masase fundus termasuk bundel wajib E-MOTIVE pada semua kasus PPH — sekaligus memberi informasi instan apakah uterus lembek (TONE) atau sudah keras (curigai TRAUMA).',
        tab: 'tindakan', actionKey: 'massage',
        btnText: 'Ke Tab Tindakan'
      };
    }
    // 6. First-line Oxytocin (O)
    if (d.oxyOk === undefined) {
      return {
        tag: 'LANGKAH 6 · BUNDEL E-MOTIVE (O: OKSITOSIN)',
        title: 'Berikan "Oksitosin" di tab Obat (10 IU IV lambat ≥ 2 mnt + rumatan 20 IU/L)',
        why: 'Pilih 10 IU IV lambat ≥ 2 menit (atau infus 10 menit) diikuti rumatan 20 IU/1.000 mL selama 4 jam. Hindari bolus IV cepat 10 IU karena memicu vasodilatasi hebat dan hipotensi!',
        tab: 'obat', actionKey: 'oxytocin',
        btnText: 'Ke Tab Obat'
      };
    }
    // 7. Tranexamic acid (T)
    if (d.txa === undefined) {
      return {
        tag: 'LANGKAH 7 · BUNDEL E-MOTIVE (T: ASAM TRANEKSAMAT)',
        title: 'Berikan "Asam traneksamat (TXA) 1 g IV" di tab Obat',
        why: 'TXA menghambat fibrinolisis dan menurunkan mortalitas perdarahan bila diberikan sedini mungkin (≤ 3 jam pascasalin) BERSAMAAN dengan uterotonik — jangan ditunda menunggu uterotonik gagal.',
        tab: 'obat', actionKey: 'txa',
        btnText: 'Ke Tab Obat'
      };
    }
    // 8. Fluids / Early MTP in severe shock (IV component)
    if (d.cryst === undefined && d.blood === undefined) {
      if (c.dx.thrombin || S.sbp < 90) {
        return {
          tag: 'LANGKAH 8 · RESUSITASI SYOK & MTP (IV)',
          title: 'Buka tab Cairan/Darah → "Aktifkan protokol MTP" lalu minta "PRC 2 unit"',
          why: 'Pasien sudah dalam syok hipovolemik berat & koagulopati! Jangan guyur kristaloid ≥ 2 L karena memperparah dilusi faktor koagulasi — segera aktifkan MTP rasio 1:1:1 / 2:1:1.',
          tab: 'darah', actionKey: 'mtp',
          btnText: 'Ke Tab Cairan/Darah'
        };
      }
      return {
        tag: 'LANGKAH 8 · BUNDEL E-MOTIVE (IV: CAIRAN)',
        title: 'Berikan "Kristaloid hangat 500 mL" di tab Cairan/Darah',
        why: 'Lengkapi komponen IV bundel E-MOTIVE dengan cairan isotonik hangat secukupnya sambil memantau respons hemodinamik (ingat batas aman < 2 L kristaloid sebelum beralih ke produk darah).',
        tab: 'darah', actionKey: 'cryst',
        btnText: 'Ke Tab Cairan/Darah'
      };
    }
    // 9. Empty bladder (Foley), Palpate fundus, Inspect placenta (E terakhir)
    if (d.foley === undefined) {
      return {
        tag: 'LANGKAH 9 · KOMPONEN E (KOSONGKAN VESIKA)',
        title: 'Pasang "Kateter urin" di tab Tindakan',
        why: 'Kandung kemih yang penuh menggeser uterus ke atas/lateral dan menghambat kontraksi miometrium. Kateter juga memantau output urin sebagai penanda perfusi ginjal.',
        tab: 'tindakan', actionKey: 'foley',
        btnText: 'Ke Tab Tindakan'
      };
    }
    if (d.fundus === undefined) {
      return {
        tag: 'LANGKAH 10 · CARI 4T (NILAI TONUS)',
        title: 'Lakukan "Palpasi fundus uteri" di tab Periksa',
        why: 'Memastikan konsistensi fundus secara objektif: lembek (boggy) mengarah ke TONE/TISSUE, sedangkan fundus keras bulat di tengah perdarahan merah segar sangat khas TRAUMA jalan lahir.',
        tab: 'periksa', actionKey: 'fundus',
        btnText: 'Ke Tab Periksa'
      };
    }
    if (d.placenta === undefined) {
      return {
        tag: 'LANGKAH 11 · CARI 4T (PERIKSA PLASENTA)',
        title: 'Lakukan "Periksa plasenta & selaput" di tab Periksa',
        why: 'Selalu cek kelengkapan kotiledon maternal dan selaput ketuban. Satu kotiledon yang hilang (TISSUE) mencegah uterus berkontraksi penuh walau sudah diberi oksitosin.',
        tab: 'periksa', actionKey: 'placenta',
        btnText: 'Ke Tab Periksa'
      };
    }
    // 10. Systematic Speculum Exam 360°
    if (d.genital === undefined) {
      const obs = S.spec.obscure ?? (S.spec.swab ? 0 : 1);
      const needsSwab = !S.spec.swab || obs >= 0.72;
      const subHint = needsSwab
        ? 'Darah aktif menutupi lapangan! Klik "Kasa Tekan / Usap" dulu untuk membersihkan genangan darah.'
        : Object.keys(S.spec.walked).length < 6
          ? 'Klik "Pasang / Geser Klem Ring Forceps" berulang sampai 6/6 sektor porsio (mulut rahim) selesai dicek 360°.'
          : 'Klik titik kuning "Dinding & Hematoma" dan "Perineum" di gambar untuk menuntaskan pemeriksaan jalan lahir.';
      return {
        tag: 'LANGKAH 12 · INSPEKULO JALAN LAHIR 360°',
        title: S.view === 'spec' ? subHint : 'Buka tab "Inspekulo" untuk melihat sumber perdarahan langsung',
        why: 'Inspekulo pakai spekulum cocor bebek membedakan asal darah: keluar dari OUE (lubang mulut rahim → atonia/sisa plasenta) vs menyembur dari robekan dinding serviks/vagina (trauma). Saat perdarahan deras, darah akan kembali menggenang sehingga perlu kasa tekan ulang!',
        view: 'spec',
        btnText: S.view === 'spec' ? (needsSwab ? 'Klik Kasa Tekan / Usap' : 'Lanjutkan Inspekulo') : 'Buka Inspekulo'
      };
    }
    // 11. Etiology-Specific Definitive Source Control!
    if (c.dx.tissue && !S.evac) {
      return {
        tag: 'KONTROL SUMBER · TISSUE (SISA PLASENTA)',
        title: 'Lakukan "Evakuasi kavum uteri" di tab Tindakan (eksplorasi manual + analgesia)',
        why: 'Kotiledon plasenta yang tertinggal terlihat di OUE/USG dan mengganjal kontraksi uterus. Pilih eksplorasi manual dengan analgesia adekuat + antibiotik profilaksis (hindari kuretase tajam tanpa analgesia!).',
        tab: 'tindakan', actionKey: 'evac',
        btnText: 'Ke Tab Tindakan'
      };
    }
    if (c.dx.trauma && S.repair < 1) {
      return {
        tag: 'KONTROL SUMBER · TRAUMA JALAN LAHIR',
        title: S.view === 'spec'
          ? (!S.clamped ? 'Klik "Klem Laserasi" (bridging IGD) lalu "Jahit Repair" mulai dari ATAS APEKS' : 'Lanjutkan "Jahit Repair" (mulai di atas apeks) atau eskalasi ke tim Obsgyn')
          : 'Buka tab "Inspekulo" untuk klem bridging & jahit laserasi jam 3',
        why: 'Uterus sudah keras — sumbernya laserasi serviks jam 3 & dinding vagina kiri! Ring forceps dapat menjepit tepi luka sebagai bridging IGD, dan penjahitan definitif WAJIB dimulai di atas apeks.',
        view: 'spec',
        btnText: 'Buka Inspekulo'
      };
    }
    if (c.dx.thrombin) {
      if (d.mtp === undefined) {
        return {
          tag: 'KONTROL SUMBER · THROMBIN (MTP)',
          title: 'Aktifkan "Protokol MTP" di tab Cairan/Darah',
          why: 'Solusio plasenta sering memicu koagulopati konsumtif berat. Aktivasi MTP mempercepat kedatangan PRC, FFP, trombosit, dan kriopresipitat.',
          tab: 'darah', actionKey: 'mtp',
          btnText: 'Ke Tab Cairan/Darah'
        };
      }
      if (!S.cryo && !S.queue.some(q => q.type === 'cryo')) {
        return {
          tag: 'KONTROL SUMBER · THROMBIN (FIBRINOGEN < 2 g/L)',
          title: 'Minta "Kriopresipitat 10 unit" di tab Cairan/Darah',
          why: 'Pada PPH dengan solusio plasenta, fibrinogen turun paling awal (< 200 mg/dL / < 2 g/L). Penggantian fibrinogen dini (kriopresipitat) kunci menghentikan perdarahan koagulopati!',
          tab: 'darah', actionKey: 'cryo',
          btnText: 'Ke Tab Cairan/Darah'
        };
      }
      if (!S.prc && !S.queue.some(q => q.type === 'prc')) {
        return {
          tag: 'RESUSITASI DARAH · PRC & FFP',
          title: 'Minta "PRC 2 unit" dan "FFP 2 unit" di tab Cairan/Darah',
          why: 'Koreksi kapasitas angkut oksigen (Hb) dan faktor koagulasi secara seimbang (rasio 1:1:1 atau 2:1:1).',
          tab: 'darah', actionKey: 'prc',
          btnText: 'Ke Tab Cairan/Darah'
        };
      }
      if (d.warmer === undefined) {
        return {
          tag: 'CEGAH TRIAS LETAL · HIPOTERMIA',
          title: 'Aktifkan "Cegah hipotermia" di tab Tindakan (+ Oksigen 8–10 L/mnt)',
          why: 'Suhu < 35,5 °C memperburuk disfungsi trombosit & kaskade koagulasi. Selalu hangatkan pasien dan cairan/darah pada resusitasi masif.',
          tab: 'tindakan', actionKey: 'warmer',
          btnText: 'Ke Tab Tindakan'
        };
      }
    }
    // Ongoing atony control (second-line uterotonic / KBI / UBT)
    if (c.dx.tone && !controlled()) {
      if (d.miso === undefined && d.ergoOk === undefined && d.carbo === undefined) {
        return {
          tag: 'ATONIA PERSISTEN · UTEROTONIK LINI KEDUA',
          title: 'Berikan uterotonik lini kedua di tab Obat (Misoprostol 800 µg SL atau Metilergometrin 0,2 mg IM)',
          why: 'Bila uterus masih lembek setelah oksitosin, tambahkan uterotonik lini kedua (cek TD sebelum ergometrin; cek asma sebelum carboprost; pilih rute sublingual untuk misoprostol).',
          tab: 'obat', actionKey: 'miso',
          btnText: 'Ke Tab Obat'
        };
      }
      if (d.kbi === undefined && d.ubt === undefined) {
        return {
          tag: 'KONTROL MEKANIK · KBI ATAU UBT',
          title: 'Buka tab "KBI" (tekan 100–120 mmHg) atau pasang "Tamponade balon (UBT)" di Tindakan',
          why: 'Kompresi bimanual interna menghentikan perdarahan secara mekanis sambil menunggu uterotonik bekerja; bila masih berdarah setelah kavum bersih, pasang UBT (300–500 mL NaCl hangat).',
          view: 'kbi',
          btnText: 'Buka Modul KBI'
        };
      }
      if (S.queue.length > 0 || S.kbiOn) {
        return {
          tag: 'EVALUASI RESPONS TERAPI',
          title: S.kbiOn ? 'Klik "Tahan KBI (+1 mnt)" atau "+1 mnt" di atas untuk evaluasi respons' : 'Klik "+1 mnt" di header agar produk darah tiba & evaluasi perdarahan',
          why: 'Dalam Mode Aksi, majukan waktu +1 menit untuk melihat efek uterotonik, kompresi KBI, dan produk darah terhadap tonus uterus & hemodinamik.',
          btnText: '+1 mnt Observasi',
          doWait: true
        };
      }
    }
    // Mark 4T working diagnosis
    const unmarked4T = Object.values(S.dxPick).some(v => v === 0);
    if (unmarked4T) {
      return {
        tag: 'DOKUMENTASI DIAGNOSIS KERJA 4T',
        title: 'Tandai keempat tombol 4T (Tone, Trauma, Tissue, Thrombin) di kanan bawah sebagai positif / negatif',
        why: 'Di OSCE, menuliskan diagnosis kerja 4T secara eksplisit (termasuk menyingkirkan etiologi lain) masuk domain penilaian diagnosis & kendali sumber.',
        highlight4T: true,
        btnText: 'Tandai 4T di Kanan Bawah'
      };
    }
    // Cumulative QBL reminder if unweighed replacement pads / speculum swabs remain!
    const unweighedNew = S.items.filter(i => !i.done);
    if (unweighedNew.length > 0) {
      return {
        tag: 'QBL KUMULATIF · TIMBANG LINEN / KASA TAMBAHAN',
        title: `Ada ${unweighedNew.length} item baru (kasa inspekulo / underpad pengganti) belum ditimbang di Timbangan QBL`,
        why: 'Sesuai FIGO 2025, QBL wajib dicatat secara kumulatif seperti output urin — termasuk kasa tindakan dan linen pengganti selama perdarahan berlangsung.',
        view: 'scale',
        scaleScroll: S.view === 'scale' ? '#weighAll, [data-w]' : null,
        btnText: S.view === 'scale' ? 'Ke Tombol Timbang ↓' : 'Buka Timbangan QBL'
      };
    }
    if (!controlled() || S.sbp < 90) {
      return {
        tag: 'STABILISASI HEMODINAMIK',
        title: 'Klik "+1 mnt" untuk observasi respons resusitasi atau lengkapi cairan/darah & oksigen',
        why: 'Pastikan laju perdarahan terkendali (≤ 8 mL/mnt), TDS ≥ 90 mmHg, dan Shock Index < 1,2 sebelum mengakhiri kasus.',
        btnText: '+1 mnt Observasi',
        doWait: true
      };
    }
    return {
      tag: 'KASUS TERKENDALI ✓',
      title: 'Perdarahan terkendali & hemodinamik stabil — klik "Akhiri Kasus & Debrief OSCE"!',
      why: 'Anda sudah menuntaskan bundel E-MOTIVE dan kendali sumber 4T. Klik tombol merah di kanan bawah untuk melihat skor OSCE, timeline, dan poin belajar lengkap.',
      btnText: 'Buka Debrief OSCE',
      doFinish: true
    };
  }

  /* ---------- Viewport-Level Glowing Floating Pointer & Beginner Panel Tour ---------- */
  let activeCoachTarget = null;
  let activeCoachLabel = 'KLIK DI SINI';
  let tourIdx = -1;
  const TOUR_STORAGE_KEY = 'obsim_tour_done_v1';

  const tourOpen = () => {
    const ov = $('#tourOverlay');
    return !!(ov && !ov.classList.contains('hidden'));
  };

  function ensureCoachPointer() {
    let p = $('#coachPointer');
    if (!p) {
      p = document.createElement('div');
      p.id = 'coachPointer';
      p.className = 'coach-pointer hidden';
      p.setAttribute('aria-hidden', 'true');
      p.innerHTML = '<span class="coach-pointer-pill"></span><span class="coach-pointer-arrow"></span>';
      document.body.appendChild(p);
    }
    return p;
  }

  function pointerArrowSvg(dir) {
    const rot = dir === 'down' ? 0 : dir === 'up' ? 180 : dir === 'right' ? -90 : 90;
    return `<svg viewBox="0 0 24 24" width="22" height="22" style="transform:rotate(${rot}deg)">
      <path d="M12 2 L12 16 M5 11 L12 20 L19 11" fill="none" stroke="#fde047" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M12 2 L12 16 M5 11 L12 20 L19 11" fill="none" stroke="#fffbeb" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }

  function syncCoachPointer() {
    const p = ensureCoachPointer();
    const S = OBSIM.S;
    if (!S || !S.learningMode || S.over || modalOpen() || tourOpen() || !activeCoachTarget || !document.body.contains(activeCoachTarget)) {
      p.classList.add('hidden');
      return;
    }
    const r = activeCoachTarget.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) {
      p.classList.add('hidden');
      return;
    }

    let dir = 'down';
    if (!isMobileApp() && activeCoachTarget.closest('#telemetry') && (vw - r.right) > 150) {
      dir = 'left'; // sit to the right of left rail, point left into box
    } else if (!isMobileApp() && activeCoachTarget.closest('#dock') && r.left > 165) {
      dir = 'right'; // sit to the left of right rail, point right into box
    } else if (!isMobileApp() && activeCoachTarget.closest('#views')) {
      const stageCol = $('#left');
      const sr = stageCol ? stageCol.getBoundingClientRect() : null;
      if (sr && (sr.right - r.right) > 132) {
        dir = 'left'; // sit cleanly in open space to the right of view tabs, zero overlap with Coach Bar!
      } else if (r.top > 56) {
        dir = 'down'; // sit above tab so Coach Bar text below stays 100% readable
      } else {
        dir = 'up';
      }
    } else if (r.top < 70) {
      dir = 'up'; // sit below top header buttons, point up
    } else if (r.bottom > vh - 85) {
      dir = 'down'; // sit above bottom bar, point down
    } else {
      dir = 'down';
    }

    p.className = `coach-pointer dir-${dir}`;
    p.querySelector('.coach-pointer-pill').textContent = activeCoachLabel || 'KLIK DI SINI';
    p.querySelector('.coach-pointer-arrow').innerHTML = pointerArrowSvg(dir);
    p.classList.remove('hidden');

    const pr = p.getBoundingClientRect();
    const pw = Math.ceil(pr.width) || 120;
    const ph = Math.ceil(pr.height) || 44;
    let left = 0, top = 0;
    if (dir === 'down') {
      left = r.left + r.width / 2 - pw / 2;
      top = r.top - ph - 6;
    } else if (dir === 'up') {
      left = r.left + r.width / 2 - pw / 2;
      top = r.bottom + 6;
    } else if (dir === 'right') {
      left = r.left - pw - 8;
      top = r.top + r.height / 2 - ph / 2;
    } else {
      left = r.right + 8;
      top = r.top + r.height / 2 - ph / 2;
    }
    left = clamp(left, 8, Math.max(8, vw - pw - 8));
    top = clamp(top, 8, Math.max(8, vh - ph - 8));
    p.style.left = Math.round(left) + 'px';
    p.style.top = Math.round(top) + 'px';
  }

  function getTourSteps() {
    if (isMobileApp()) {
      return [
        {
          sel: '.m-vitals-strip',
          badge: 'LANGKAH 1 / 4 · PANEL ATAS',
          title: 'Monitor TTV, QBL & MEOWS Real-Time',
          body: 'Baris atas ini selalu terlihat di layar untuk memantau <b>Nadi, TD, SpO₂, Shock Index (SI), QBL, dan MEOWS</b>. Ketuk kotak <b>QBL</b> untuk menimbang darah atau <b>MEOWS</b> untuk melihat ambang peringatan dini.'
        },
        {
          sel: '#left',
          badge: 'LANGKAH 2 / 4 · LAYAR UTAMA',
          title: 'Ruang Resusitasi & 5 Tab Prosedur',
          body: 'Di sini Anda melihat kondisi pasien secara langsung. Geser tab di bagian atas untuk membuka <b>Inspekulo 360°</b>, <b>KBI</b>, <b>POCUS/USG</b>, atau <b>Timbangan QBL</b>.'
        },
        {
          sel: '.m-bottom-nav',
          badge: 'LANGKAH 3 / 4 · NAVIGASI BAWAH',
          title: '4 Panel Utama (Pasien, Aksi, E-MOTIVE, 4T)',
          body: 'Gunakan 4 tombol bawah ini untuk berpindah cepat:<ul><li><b>🏥 Pasien:</b> Ruang resusitasi & prosedur</li><li><b>⚡ Aksi:</b> Periksa, Obat, Tindakan, &amp; Cairan/Darah</li><li><b>📊 E-MOTIVE:</b> Checklist 6 komponen bundel ≤ 15 mnt</li><li><b>🎯 4T / OSCE:</b> Tandai diagnosis 4T &amp; akhiri kasus</li></ul>'
        },
        {
          sel: '#coachBar',
          badge: 'LANGKAH 4 / 4 · MODE BELAJAR',
          title: 'Ikuti Kotak Menyala & Panah Pemandu!',
          body: 'Saat <b>Mode Belajar</b> aktif, tombol atau tab berikutnya akan <b>menyala kuning-cyan disertai panah melompat</b>. Bila sudah mahir dan ingin latihan ujian mandiri, matikan lewat menu <b>⚙ → Belajar: ON</b>.'
        }
      ];
    }
    return [
      {
        sel: '#telemetry',
        badge: 'LANGKAH 1 / 4 · PANEL KIRI',
        title: 'Monitor Pasien, QBL & Bundel E-MOTIVE',
        body: 'Panel kiri adalah pusat pemantauan kondisi ibu secara <i>real-time</i>:<ul><li><b>Tanda Vital &amp; Shock Index:</b> Berubah dinamis sesuai laju perdarahan</li><li><b>MEOWS &amp; QBL:</b> Klik untuk tabel skor peringatan atau buka Timbangan QBL</li><li><b>Bundel E-MOTIVE:</b> 6 checklist wajib tuntas dalam <b>15 menit</b></li></ul>'
      },
      {
        sel: '#left',
        badge: 'LANGKAH 2 / 4 · LAYAR TENGAH',
        title: 'Ruang Resusitasi & 5 Tab Prosedur',
        body: 'Panggung utama tempat Anda mengamati pasien &amp; tim medis. Gunakan <b>5 tab di bagian atas</b> untuk berpindah antara <b>Ruang Resusitasi</b>, <b>Inspekulo 360°</b>, <b>KBI</b>, <b>POCUS / USG</b>, dan <b>Timbangan QBL</b>.'
      },
      {
        sel: '#dock',
        badge: 'LANGKAH 3 / 4 · PANEL KANAN',
        title: 'Panel Aksi Klinis, Obat & Diagnosis 4T',
        body: 'Semua keputusan medis Anda dieksekusi di sisi kanan:<ul><li><b>4 Tab Aksi:</b> <i>Periksa</i>, <i>Obat</i> (uterotonika &amp; TXA), <i>Tindakan</i>, dan <i>Cairan/Darah</i></li><li><b>Kanan Bawah:</b> Tandai <b>Diagnosis Kerja 4T</b> (+/−) dan klik tombol merah untuk <b>Debrief OSCE</b></li></ul>'
      },
      {
        sel: '#coachBar',
        badge: 'LANGKAH 4 / 4 · MODE BELAJAR',
        title: 'Ikuti Area Menyala & Panah Melompat!',
        body: 'Untuk pemain baru, <b>Mode Belajar</b> akan menyalakan kotak/tombol target dengan <b>cahaya kuning-cyan &amp; panah pemandu</b> di setiap langkah. Kapan pun siap simulasi mandiri (OSCE), klik <b>🎓 Belajar: ON</b> di kanan atas untuk mematikannya.'
      }
    ];
  }

  function ensureTourOverlay() {
    let ov = $('#tourOverlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'tourOverlay';
      ov.className = 'tour-overlay hidden';
      ov.innerHTML = `<div class="tour-spot" id="tourSpot"></div>
        <div class="tour-card" id="tourCard" role="dialog" aria-modal="true" aria-label="Tur pengenalan panel">
          <div class="tour-head">
            <span class="tour-badge" id="tourBadge"></span>
            <button class="tour-skip" id="tourSkip">Lewati</button>
          </div>
          <div class="tour-title" id="tourTitle"></div>
          <div class="tour-body" id="tourBody"></div>
          <div class="tour-foot">
            <div class="tour-dots" id="tourDots"></div>
            <div class="tour-btns">
              <button class="tour-btn" id="tourPrev">← Kembali</button>
              <button class="tour-btn primary" id="tourNext">Lanjut →</button>
            </div>
          </div>
        </div>`;
      document.body.appendChild(ov);
      $('#tourSkip').onclick = () => closePanelTour(true);
      $('#tourPrev').onclick = () => { if (tourIdx > 0) { tourIdx--; positionTourStep(); } };
      $('#tourNext').onclick = () => {
        const steps = getTourSteps();
        if (tourIdx < steps.length - 1) { tourIdx++; positionTourStep(); }
        else closePanelTour(true);
      };
      ov.onclick = e => { if (e.target === ov) closePanelTour(true); };
      window.addEventListener('keydown', e => {
        if (!tourOpen()) return;
        if (e.key === 'Escape') closePanelTour(true);
        else if (e.key === 'ArrowRight' || e.key === 'Enter') $('#tourNext').click();
        else if (e.key === 'ArrowLeft' && tourIdx > 0) $('#tourPrev').click();
      });
    }
    return ov;
  }

  function positionTourStep() {
    const ov = ensureTourOverlay();
    const steps = getTourSteps();
    if (tourIdx < 0 || tourIdx >= steps.length) return closePanelTour(true);
    const st = steps[tourIdx];
    const target = $(st.sel);
    const spot = $('#tourSpot'), card = $('#tourCard');
    const vw = window.innerWidth, vh = window.innerHeight;

    $('#tourBadge').textContent = st.badge;
    $('#tourTitle').textContent = st.title;
    $('#tourBody').innerHTML = st.body;
    $('#tourDots').innerHTML = steps.map((_, i) => `<span class="tour-dot${i === tourIdx ? ' active' : ''}"></span>`).join('');
    $('#tourPrev').classList.toggle('hidden', tourIdx === 0);
    $('#tourNext').textContent = tourIdx === steps.length - 1 ? 'Mulai Resusitasi 🚀' : 'Lanjut →';

    ov.classList.remove('hidden');
    syncCoachPointer();

    const pad = 5;
    let r = target ? target.getBoundingClientRect() : { left: vw * 0.2, top: vh * 0.2, width: vw * 0.6, height: vh * 0.4, right: vw * 0.8, bottom: vh * 0.6 };
    if (r.width < 10 || r.height < 10) {
      r = { left: vw * 0.15, top: vh * 0.15, width: vw * 0.7, height: 80, right: vw * 0.85, bottom: vh * 0.15 + 80 };
    }
    const sx = Math.max(4, r.left - pad);
    const sy = Math.max(4, r.top - pad);
    const sw = Math.min(vw - sx - 4, r.width + pad * 2);
    const sh = Math.min(vh - sy - 4, r.height + pad * 2);
    spot.style.left = Math.round(sx) + 'px';
    spot.style.top = Math.round(sy) + 'px';
    spot.style.width = Math.round(sw) + 'px';
    spot.style.height = Math.round(sh) + 'px';

    const cw = card.offsetWidth || Math.min(370, vw - 24);
    const ch = card.offsetHeight || 220;
    let cl = (vw - cw) / 2, ct = (vh - ch) / 2;

    if (!isMobileApp()) {
      if (st.sel === '#telemetry' && (vw - (sx + sw)) > cw + 24) {
        cl = sx + sw + 18;
        ct = clamp(sy + 48, 16, vh - ch - 16);
      } else if (st.sel === '#dock' && sx > cw + 24) {
        cl = sx - cw - 18;
        ct = clamp(sy + 48, 16, vh - ch - 16);
      } else if (st.sel === '#coachBar') {
        cl = clamp(sx + sw / 2 - cw / 2, 16, vw - cw - 16);
        ct = clamp(sy + sh + 16, 16, vh - ch - 16);
      } else {
        // Center stage (#left): place callout nicely inside bottom-center or right overlay without blocking view tabs
        cl = clamp(sx + sw / 2 - cw / 2, 16, vw - cw - 16);
        ct = clamp(sy + sh - ch - 28, 72, vh - ch - 16);
      }
    } else {
      cl = Math.max(12, (vw - cw) / 2);
      if (sy + sh + ch + 18 < vh) ct = sy + sh + 14;
      else if (sy - ch - 18 > 8) ct = sy - ch - 14;
      else ct = clamp((vh - ch) / 2, 12, vh - ch - 12);
    }
    card.style.left = Math.round(cl) + 'px';
    card.style.top = Math.round(ct) + 'px';
  }

  function startPanelTour(force) {
    if (!force) {
      try {
        if (localStorage.getItem(TOUR_STORAGE_KEY) === '1') return;
      } catch (e) {}
    }
    if (isMobileApp()) setMobileTab('stage');
    if (OBSIM.S && !OBSIM.S.learningMode && force) {
      OBSIM.S.learningMode = true;
      renderCoach();
    }
    tourIdx = 0;
    positionTourStep();
  }

  function closePanelTour(saveDone) {
    const ov = $('#tourOverlay');
    if (ov) ov.classList.add('hidden');
    tourIdx = -1;
    if (saveDone) {
      try { localStorage.setItem(TOUR_STORAGE_KEY, '1'); } catch (e) {}
    }
    requestAnimationFrame(syncCoachPointer);
  }

  function maybeAutoTour() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('notour') === '1') return;
    if (!OBSIM.S || !OBSIM.S.learningMode || modalOpen()) return;
    try {
      if (localStorage.getItem(TOUR_STORAGE_KEY) === '1') return;
    } catch (e) {}
    setTimeout(() => {
      if (OBSIM.S && OBSIM.S.learningMode && !modalOpen() && !OBSIM.S.over) {
        startPanelTour(false);
      }
    }, 260);
  }

  function renderCoach() {
    const S = OBSIM.S, bar = $('#coachBar');
    if (!bar || !S) return;
    // Clear previous highlights & zone halos
    $$('.coach-next').forEach(el => el.classList.remove('coach-next'));
    $$('.coach-zone').forEach(el => el.classList.remove('coach-zone'));
    activeCoachTarget = null;
    activeCoachLabel = 'KLIK DI SINI';

    const btnLearn = $('#learnBtn');
    if (btnLearn) {
      btnLearn.classList.toggle('on', !!S.learningMode);
      btnLearn.textContent = S.learningMode ? '🎓 Belajar: ON' : '🎓 Belajar: OFF';
    }

    if (!S.learningMode || S.over) {
      bar.classList.add('hidden');
      syncCoachPointer();
      return;
    }

    const g = getCoachGuidance();
    if (!g) { bar.classList.add('hidden'); syncCoachPointer(); return; }

    bar.classList.remove('hidden');
    bar.innerHTML = `
      <div>
        <div class="coach-step">🎓 MODE BELAJAR · ${g.tag}</div>
        <div class="coach-title">${g.title}</div>
        <div class="coach-why">${g.why}</div>
      </div>
      <button class="coach-go" id="coachGoBtn">${g.btnText || 'Arahkan'}</button>`;

    const markTarget = (el, label, zoneSel) => {
      if (!el) return;
      el.classList.add('coach-next');
      if (!activeCoachTarget) {
        activeCoachTarget = el;
        activeCoachLabel = label || 'KLIK DI SINI';
      }
      if (zoneSel) {
        const z = typeof zoneSel === 'string' ? $(zoneSel) : zoneSel;
        if (z) z.classList.add('coach-zone');
      }
    };

    const curMTab = isMobileApp() ? document.body.dataset.mtab : null;

    // Apply vivid glowing target + zone halo + floating arrow target
    if (g.emId) {
      if (isMobileApp() && curMTab !== 'status') {
        markTarget($('#m-nav-status'), 'BUKA E-MOTIVE', '.m-bottom-nav');
      } else {
        markTarget($('#' + g.emId), 'NYATAKAN PPH', '#emotive');
      }
    }
    if (g.view && S.view !== g.view) {
      if (isMobileApp() && curMTab !== 'stage') {
        markTarget($('#m-nav-stage'), 'BUKA PASIEN', '.m-bottom-nav');
      } else {
        const vt = $(`#views button[data-v="${g.view}"]`);
        if (vt && isMobileApp()) {
          vt.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
        }
        markTarget(vt, 'BUKA TAB INI', '#views');
      }
    } else if (g.scaleScroll && S.view === 'scale') {
      const scEl = $(g.scaleScroll, $('#view'));
      if (scEl) markTarget(scEl, scEl.id === 'lockv' ? 'KUNCI TEBAKAN' : 'TIMBANG DI SINI', '#stage');
    }
    if (g.tab) {
      if (isMobileApp() && curMTab !== 'actions') {
        markTarget($('#m-nav-actions'), 'BUKA PANEL AKSI', '.m-bottom-nav');
      } else if (S.tab !== g.tab) {
        const dt = $(`#dtabs button[data-tab="${g.tab}"]`);
        markTarget(dt, 'BUKA TAB INI', '#dock');
      } else if (g.actionKey) {
        const ab = $(`#actions button[data-k="${g.actionKey}"]`);
        markTarget(ab, 'KLIK TINDAKAN', '#dock');
      }
    }
    if (g.highlight4T) {
      if (isMobileApp() && curMTab !== 'dx') {
        markTarget($('#m-nav-dx'), 'TANDAI 4T', '.m-bottom-nav');
      } else {
        markTarget($('.dx'), 'TANDAI 4T DI SINI', '#dock');
      }
    }
    if (g.doWait && !activeCoachTarget) {
      markTarget($('#waitBtn'), 'MAJUKAN +1 MNT');
    }
    if (g.doFinish) {
      if (isMobileApp() && curMTab !== 'dx') {
        markTarget($('#m-nav-dx'), 'BUKA DEBRIEF', '.m-bottom-nav');
      } else {
        markTarget($('#endBtn'), 'AKHIRI & DEBRIEF', '.dx');
      }
    }

    /* Sync mobile bottom-nav coach guide dots & tap-to-expand */
    if (isMobileApp()) {
      const ds = $('#m-dot-stage'), da = $('#m-dot-actions');
      if (ds) ds.classList.toggle('hidden', !g.view);
      if (da) da.classList.toggle('hidden', !(g.tab && !g.view && g.emId !== 'em0'));
      bar.onclick = e => {
        if (e.target.closest('#coachGoBtn')) return;
        bar.classList.toggle('expanded');
        requestAnimationFrame(syncCoachPointer);
      };
    }

    $('#coachGoBtn').onclick = () => {
      if (g.doFinish) return finish('end');
      if (g.doWait) { advanceTime(60); log('Observasi & evaluasi ulang (+1 menit).'); renderAll(); return; }
      if (g.emId === 'em0') { declarePPH(); return; }
      if (g.scaleScroll && S.view === 'scale') {
        const tgt = $(g.scaleScroll, $('#view'));
        if (tgt) {
          tgt.scrollIntoView({ behavior: 'smooth', block: 'center' });
          tgt.classList.add('coach-next');
          activeCoachTarget = tgt;
          setTimeout(syncCoachPointer, 260);
        }
        return;
      }
      if (g.view) { setView(g.view); renderCoach(); return; }
      if (g.highlight4T && isMobileApp()) { setMobileTab('dx'); return; }
      if (g.tab) {
        S.tab = g.tab;
        if (isMobileApp()) setMobileTab('actions');
        renderDock();
        renderCoach();
        if (g.actionKey) {
          const ab = $(`#actions button[data-k="${g.actionKey}"]`);
          if (ab) {
            ab.scrollIntoView({ behavior: 'smooth', block: 'center' });
            setTimeout(syncCoachPointer, 260);
          }
        }
      }
    };

    requestAnimationFrame(syncCoachPointer);
  }

  function renderAll() { renderDock(); updateHud(); updateView(); renderCoach(); }

  function syncTimeModeUI() {
    const S = OBSIM.S;
    if (!S) return;
    const isAct = S.timeMode === 'action';
    $('#clockModeLbl').textContent = isAct ? 'Mode Aksi' : 'Real-time';
    $('#timeModeBtn').textContent = isAct ? 'Mode: Aksi' : 'Mode: Real-time';
    $('#timeModeBtn').classList.toggle('active', isAct);
    $('#waitBtn').classList.toggle('hidden', !isAct);
    $('#speed').classList.toggle('hidden', isAct);
    $('#pause').classList.toggle('hidden', isAct);
  }

  /* ---------- Case Flow & Debrief ---------- */
  function start(i, learnOpt) {
    const keepMode = OBSIM.S ? OBSIM.S.timeMode : (CFG.DEFAULT_TIME_MODE || 'action');
    const keepLearn = learnOpt !== undefined ? learnOpt : (OBSIM.S ? OBSIM.S.learningMode : true);
    OBSIM.S = newState(i);
    OBSIM.S.timeMode = keepMode;
    OBSIM.S.learningMode = keepLearn;
    closeModal();
    $('#toast').classList.add('hidden');
    $('#finding').classList.add('hidden');
    $('#ptName').textContent = OBSIM.S.c.pt;
    $('#ptSub').textContent = `${OBSIM.S.c.code} · ${OBSIM.S.c.head}`;
    $('#speed').textContent = '1×';
    $('#pause').textContent = 'Jeda';
    syncTimeModeUI();
    log(OBSIM.S.c.brief, 'warn');
    renderView();
    renderDx();
    renderAll();
    if (!OBSIM.S.learningMode) {
      finding('Laporan Awal', `<p>${OBSIM.S.c.brief}</p><p class="muted"><b>Mode Ujian aktif:</b> kelola kasus secara mandiri. Anda bisa menyalakan <b>🎓 Belajar</b> di kanan atas kapan saja.</p>`);
    } else {
      maybeAutoTour();
    }
  }

  function caseMenu() {
    const curLearn = OBSIM.S ? OBSIM.S.learningMode : true;
    openModal(`<h2>OB-SIM · Simulasi Perdarahan Pascasalin (PPH)</h2>
      <div>Anda memimpin resusitasi awal pasien PPH. Jalankan bundel <b>E-MOTIVE</b> (target deteksi ≤ 5 mnt, MOTIVE ≤ 15 mnt), identifikasi etiologi <b>4T</b>, dan lakukan kontrol sumber atau eskalasi tepat waktu.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <button class="hbtn learn-btn${curLearn ? ' on' : ''}" id="pickLearnOn">🎓 Mode Belajar (Dipandu step-by-step)</button>
        <button class="hbtn${!curLearn ? ' active' : ''}" id="pickLearnOff">📋 Mode Ujian (Mandiri tanpa panduan)</button>
        <button class="hbtn" id="pickTourBtn" title="Lihat penjelasan singkat panel kiri, tengah, dan kanan">🗺️ Tur Panel (Pemula)</button>
      </div>
      <div class="cases">${CASES.map((c, i) => `
        <button class="opt" data-c="${i}">
          <b>${c.code}: ${c.head}</b><span class="case-tag">${c.tag}</span>
          <small>${c.pt} — ${c.brief}</small>
        </button>`).join('')}
      </div>
      <div class="callout-note">${CFG.DISCLAIMER}</div>`, true);
    let chosenLearn = curLearn;
    const syncPick = () => {
      $('#pickLearnOn').classList.toggle('on', chosenLearn);
      $('#pickLearnOff').classList.toggle('active', !chosenLearn);
    };
    $('#pickLearnOn').onclick = () => { chosenLearn = true; syncPick(); };
    $('#pickLearnOff').onclick = () => { chosenLearn = false; syncPick(); };
    $('#pickTourBtn').onclick = () => { closeModal(); startPanelTour(true); };
    $$('#veil [data-c]').forEach(b => { b.onclick = () => start(+b.dataset.c, chosenLearn); });
  }

  function winPrompt() {
    openModal(`<h2>Perdarahan Terkendali</h2>
      <div>Laju perdarahan menetap rendah dan hemodinamik membaik. Akhiri kasus untuk melihat debrief OSCE, atau lanjutkan monitoring untuk melengkapi dokumentasi.</div>
      <div class="row">
        <button class="hbtn" data-a="go">Lanjutkan monitoring</button>
        <button class="cta" data-a="end">Akhiri &amp; Debrief</button>
      </div>`);
    $('#veil [data-a="go"]').onclick = closeModal;
    $('#veil [data-a="end"]').onclick = () => finish('end');
  }

  function finish(kind) {
    const S = OBSIM.S;
    if (S.over) return;
    S.over = true;
    S.outcome = kind;
    clearTimeout(toastTimer);
    $('#toast').classList.add('hidden');
    debrief();
  }

  function debrief() {
    const S = OBSIM.S, c = S.c, d = S.did, extra = Math.round(S.loss);
    const stable = controlled() && S.sbp >= 90 && shockIndex() < 1.2;
    const outcome = S.outcome === 'arrest' ? ['c-bad', 'Henti jantung hipovolemik']
      : S.outcome === 'surgery' ? ['c-warn', 'Eskalasi tepat waktu ke kamar operasi — bridging optimal, pasien selamat']
      : S.outcome === 'surgeryEarly' ? ['c-bad', 'Eskalasi ke kamar operasi terlalu dini sebelum stabilisasi awal/bridging adekuat']
      : stable ? (extra < 1000 ? ['c-good', 'Stabil, perdarahan terkendali'] : extra < 1500 ? ['c-warn', 'Stabil setelah PPH berat'] : ['c-warn', 'Stabil dengan morbiditas berat — perlu HCU/ICU'])
      : controlled() ? ['c-warn', 'Perdarahan terkendali, tetapi resusitasi hemodinamik belum selesai']
      : ['c-bad', 'Kasus diakhiri sebelum perdarahan terkendali'];

    const exams = ['abcde', 'history', 'fundus', 'genital', 'placenta', 'labs'].filter(k => d[k] !== undefined).length;
    const d1 = exams >= 5 ? 2 : exams >= 3 ? 1 : 0;
    const picks = Object.keys(S.dxPick).filter(k => S.dxPick[k] === (c.dx[k] ? 1 : 2)).length;
    const srcOk = (!c.dx.tissue || S.evac) && (!c.dx.trauma || S.repair >= 1 || (S.clamped && S.outcome === 'surgery')) && (!c.dx.thrombin || S.cryo + S.ffp > 0) && (S.outcome === 'surgery' || controlled());
    const d2 = (picks === 4 ? 1 : 0) + (srcOk ? 1 : 0);
    const bundle = bundleItems(CFG.BUNDLE_WINDOW_SEC);
    const nb = bundle.filter(b => b.ok).length;
    const d3 = nb === 6 ? 2 : nb >= 4 ? 1 : 0;
    const d4 = S.viol.length === 0 ? 2 : S.viol.length === 1 ? 1 : 0;
    const q = chartedQbl(), gap = Math.abs(q - S.loss), allW = S.items.every(i => i.done);
    const d5 = (d.weigh !== undefined && gap <= 200) ? 2 : (d.weigh !== undefined ? 1 : 0);
    const total = d1 + d2 + d3 + d4 + d5;

    const tl = [
      ['PPH dinyatakan (E)', 'pph'], ['Bantuan dipanggil', 'help'], ['Akses IV besar', 'iv'],
      ['Masase fundus (M)', 'massage'], ['Cairan IV', 'cryst'], ['Kateter urin', 'foley'],
      ['Oksitosin (O)', 'oxy'], ['Asam traneksamat (T)', 'txa'], ['Fundus dinilai', 'fundus'],
      ['Inspekulo 360°', 'genital'], ['Plasenta diperiksa', 'placenta'], ['Produk darah diminta', 'blood']
    ];
    const dom = [
      ['Penilaian sistematis', d1, `${exams}/6 komponen (ABCDE, anamnesis, fundus, inspekulo, plasenta, lab).`],
      ['Diagnosis 4T & kontrol sumber', d2, `${picks}/4 label 4T tepat. Sumber ${srcOk ? 'terkendali / ter-bridging tepat' : 'belum terkendali'}.`],
      ['Bundel E-MOTIVE (E ≤ 5 mnt, MOTIVE ≤ 15 mnt)', d3, bundle.map(b => `${b.ok ? '✓' : '✗'} ${b.l} ${b.n}${b.ok ? '' : ' (' + b.todo + ')'}`).join(' · ')],
      ['Keselamatan pasien', d4, S.viol.length ? S.viol.join('; ') + '.' : 'Tidak ada tindakan tidak aman.'],
      ['Dokumentasi QBL', d5, `Tercatat ${q} mL vs aktual ${extra} mL${allW ? '' : '; masih ada linen belum ditimbang'}.`]
    ];
    const vis = S.visual
      ? `${S.visual.guess} mL vs aktual ${S.visual.actual} mL (selisih ${Math.round((S.visual.guess - S.visual.actual) / S.visual.actual * 100)}%)`
      : 'belum diuji';

    openModal(`<h2>Debrief OSCE · ${c.code}</h2>
      <div><b class="${outcome[0]}">${outcome[1]}</b><br>Diagnosis akhir: <b>${c.dxName}</b></div>
      <div>Skor OSCE <span class="score" style="font-size:19px">${total}/10</span> · durasi ${mmss(S.t)} · kehilangan darah aktual <b>${extra} mL</b> (${Math.round(extra / c.ebv * 100)}% EBV) · estimasi visual: ${vis}</div>
      <div class="tscroll"><table><tr><th>Domain</th><th>Skor</th><th>Rincian</th></tr>${dom.map(x => `<tr><td>${x[0]}</td><td class="score ${x[1] === 2 ? 'c-good' : x[1] === 1 ? 'c-warn' : 'c-bad'}">${x[1]}/2</td><td>${x[2]}</td></tr>`).join('')}</table></div>
      <h3>Timeline Tindakan</h3>
      <div class="tscroll"><table>${tl.map(t => `<tr><td>${t[0]}</td><td class="num">${d[t[1]] !== undefined ? mmss(d[t[1]]) : '<span class="muted">tidak dilakukan</span>'}</td></tr>`).join('')}</table></div>
      <h3>Poin Pembelajaran Klinis</h3>
      <ul>${c.pearls.map(p => `<li>${p}</li>`).join('')}</ul>
      <h3>Perbedaan Pedoman (Transparan)</h3>
      <ul>${OBSIM.GUIDELINE_NOTES.map(g => `<li>${g}</li>`).join('')}</ul>
      <div class="muted">Sumber: ${OBSIM.SOURCES.join(' · ')}.</div>
      <div class="callout-note">${CFG.DISCLAIMER}</div>
      <div class="row">
        <button class="hbtn" data-a="log">Lihat Log</button>
        <button class="hbtn" data-a="again">Ulangi Kasus</button>
        <button class="cta" data-a="menu">Pilih Kasus Lain</button>
      </div>`, true);
    $('#veil [data-a="again"]').onclick = () => start(c.id);
    $('#veil [data-a="menu"]').onclick = caseMenu;
    $('#veil [data-a="log"]').onclick = () => showLog(debrief);
  }

  function showLog(back) {
    openModal(`<h2>Log Klinis</h2>
      <div class="tscroll"><table>${OBSIM.S.log.map(l => `<tr><td class="t-time">${mmss(l.t)}</td><td class="c-${l.tone}">${l.msg}</td></tr>`).join('')}</table></div>
      <div class="row"><button class="cta" data-close>${back ? 'Kembali' : 'Tutup'}</button></div>`, true);
    $('#veil [data-close]').onclick = back || closeModal;
  }

  /* ---------- Boot ---------- */
  function boot() {
    $('#learnBtn').onclick = () => {
      OBSIM.S.learningMode = !OBSIM.S.learningMode;
      renderCoach();
      toast(
        OBSIM.S.learningMode ? 'Mode Belajar Aktif' : 'Mode Belajar Dimatikan',
        OBSIM.S.learningMode
          ? 'Panduan langkah demi langkah, kotak menyala, & panah pemandu aktif.'
          : 'Layar panduan disembunyikan untuk latihan mandiri.',
        'good'
      );
    };
    const tourBtn = $('#tourBtn');
    if (tourBtn) tourBtn.onclick = () => startPanelTour(true);
    window.addEventListener('resize', () => {
      syncCoachPointer();
      if (tourOpen()) positionTourStep();
    });
    window.addEventListener('scroll', syncCoachPointer, true);
    $('#timeModeBtn').onclick = () => {
      OBSIM.S.timeMode = OBSIM.S.timeMode === 'action' ? 'realtime' : 'action';
      syncTimeModeUI();
      renderDock();
      toast(
        OBSIM.S.timeMode === 'action' ? 'Mode Aksi Aktif' : 'Mode Real-time Aktif',
        OBSIM.S.timeMode === 'action'
          ? 'Waktu maju sesuai durasi tiap tindakan klinis.'
          : 'Jam simulasi berjalan terus secara real-time.',
        'good'
      );
    };
    $('#waitBtn').onclick = () => {
      if (!OBSIM.S || OBSIM.S.over) return;
      advanceTime(60);
      log('Observasi & evaluasi ulang (+1 menit).');
      renderAll();
    };
    $('#speed').onclick = () => {
      OBSIM.S.speed = OBSIM.S.speed === 1 ? 2 : 1;
      $('#speed').textContent = OBSIM.S.speed + '×';
    };
    $('#pause').onclick = () => {
      OBSIM.S.paused = !OBSIM.S.paused;
      $('#pause').textContent = OBSIM.S.paused ? 'Lanjut' : 'Jeda';
      $('#pause').classList.toggle('active', OBSIM.S.paused);
    };
    $('#refBtn').onclick = showReference;
    $('#menu').onclick = caseMenu;
    $('#endBtn').onclick = () => {
      if (OBSIM.S.over) return debrief();
      openModal(`<h2>Akhiri Kasus &amp; Masuk Debrief?</h2>
        <div>Skor OSCE dihitung berdasarkan status klinis saat ini.</div>
        <div class="row"><button class="hbtn" data-a="no">Kembali</button><button class="cta" data-a="yes">Akhiri &amp; Debrief</button></div>`);
      $('#veil [data-a="no"]').onclick = closeModal;
      $('#veil [data-a="yes"]').onclick = () => finish('end');
    };
    $('#ticker').onclick = () => showLog();
    $('#v-meows').onclick = showMeows;
    $('#v-qbl').onclick = () => setView('scale');
    $('#disclaimerBar').textContent = CFG.DISCLAIMER;

    /* Mobile navigation & settings drawer bindings */
    if (isMobileApp()) {
      $$('.m-nav-btn').forEach(b => { b.onclick = () => setMobileTab(b.dataset.mtab); });
      $$('[data-jump-tab]').forEach(b => {
        b.onclick = () => {
          if (b.dataset.jumpTab === 'stage') returnToBay();
          else setMobileTab(b.dataset.jumpTab);
        };
      });
      const mq = $('#m-qbl'); if (mq) mq.onclick = () => setView('scale');
      const mm = $('#m-meows'); if (mm) mm.onclick = showMeows;
      const sheet = $('#mSheetBackdrop');
      const openSheet = () => sheet && sheet.classList.remove('hidden');
      const closeSheet = () => sheet && sheet.classList.add('hidden');
      const db = $('#mDrawerBtn'); if (db) db.onclick = openSheet;
      const sc = $('#mSheetClose'); if (sc) sc.onclick = closeSheet;
      if (sheet) {
        sheet.onclick = e => { if (e.target === sheet) closeSheet(); };
        $$('.hbtn', sheet).forEach(btn => {
          btn.addEventListener('click', () => { if (btn.id === 'refBtn' || btn.id === 'menu' || btn.id === 'tourBtn') closeSheet(); });
        });
      }
    }

    const params = new URLSearchParams(window.location.search);
    const caseParam = params.get('case');
    const learnParam = params.get('learn');
    const initLearn = learnParam === '0' ? false : true;

    OBSIM.S = newState(0);
    $('#ptName').textContent = OBSIM.S.c.pt;
    $('#ptSub').textContent = `${OBSIM.S.c.code} · ${OBSIM.S.c.head}`;
    syncTimeModeUI();
    renderView();
    renderDx();
    renderAll();

    if (caseParam !== null && !Number.isNaN(Number(caseParam)) && CASES[Number(caseParam)]) {
      start(Number(caseParam), initLearn);
    } else {
      caseMenu();
    }

    let n = 0;
    setInterval(() => {
      const S = OBSIM.S;
      if (!S || S.over || S.timeMode === 'action' || S.paused || modalOpen() || tourOpen() || document.hidden) return;
      step(CFG.TICK_SEC * CFG.TIMESCALE * S.speed);
      n++;
      updateHud();
      updateView();
      if (S.redraw) { S.redraw = false; if (S.view === 'scale') renderView(); }
      if (S.dirty) { S.dirty = false; renderDock(); }
      else if (n % 4 === 0) {
        $$('#actions em[data-d]').forEach(e => {
          const v = doneLabel(e.dataset.d);
          if (e.textContent !== v) {
            e.textContent = v;
            e.closest('.act').classList.toggle('done', !!v && v !== 'Diproses…' && !v.includes('kirim'));
          }
        });
      }
    }, CFG.TICK_SEC * 1000);
  }

  /* Export API for views */
  OBSIM.VIEWS = {};
  OBSIM.api = {
    log, toast, violate, mark, choose, finding,
    chartedQbl, shockIndex, controlled, labsNow, avpuNow,
    advanceTime, spendActionTime, actionSeconds, fmtDur,
    setView, renderView, renderDock, renderCoach, renderAll, run, modalOpen, startPanelTour, boot
  };
})(window);
