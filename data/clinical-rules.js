/* ============================================================================
 * OB-SIM PPH — Clinical Rules & Case Data (Single Source of Truth)
 * Edit doses, thresholds, dry weights, and cases here without touching engine.
 *
 * Sources:
 * - Coomarasamy et al., Lancet 2026;408:83-92 (E-MOTIVE)
 * - SOGC Clinical Practice Guideline No. 431 (2022)
 * - Tasillo & Healy, Emerg Med Clin N Am 2026;44:745-757
 * - Clinical Advisor, Postpartum Hemorrhage chapter
 * - dr. Yudianto Budi Saroyo, Estimasi Perdarahan & MEOWS, RS Hermina Ciledug, 12 Mar 2025
 * ============================================================================ */
(function (global) {
  'use strict';
  const OBSIM = (global.OBSIM = global.OBSIM || {});

  OBSIM.CONFIG = {
    DEFAULT_TIME_MODE: 'action', // 'action' (elapsed time per clinical action) or 'realtime'
    TIMESCALE: 1.5,              // Real-time 1x speed = 1.5x real seconds (less frantic if user switches to Real-time)
    TICK_SEC: 0.25,              // Engine tick interval (real seconds)
    DETECT_TARGET_SEC: 300,      // E-MOTIVE "E" early detection target: 5 min (game target, not a guideline figure)
    BUNDLE_WINDOW_SEC: 900,      // MOTIVE bundle target window: 15 min
    REFRACTORY_SEC: 300,         // Refractory PPH threshold: >= 5 min after M+O+T+IV (game threshold)
    TXA_REPEAT_MIN_SEC: 1800,    // 30 min minimum before 2nd TXA 1 g IV dose
    STABLE_HOLD_SEC: 120,        // Sustained hemodynamic control before win prompt
    DISCLAIMER: 'Model fisiologi bersifat ilustratif dan belum tervalidasi secara klinis. Gunakan untuk latihan edukasi; ikuti protokol PPH dan transfusi institusi Anda.'
  };

  /* Realistic elapsed clinical durations (seconds) in Action Mode — editable here! */
  OBSIM.ACTION_TIMES = {
    abcde: 30, history: 45, fundus: 20, placenta: 30, labs: 30, meows: 0, pph: 0,
    help: 20, iv: 90, o2: 20, foley: 90, massage: 60, warmer: 30,
    oxytocin: 60, txa: 45, miso: 30, ergo: 30, carbo: 30, calcium: 45,
    evac: 150, ubt: 150, aorta: 20, nasg: 90,
    cryst: 45, mtp: 20, prc: 30, ffp: 30, tc: 30, cryo: 30,
    spec_swab: 20, spec_walk: 20, spec_spot: 15, spec_clamp: 45, spec_suture: 180,
    kbi_start: 45, kbi_hold: 60, weigh_item: 20, usg_read: 45
  };
  /* Actions that speed up (~30% faster) via parallel delegation after "Panggil bantuan" */
  OBSIM.PARALLEL_ACTIONS = ['iv', 'o2', 'foley', 'warmer', 'labs', 'cryst', 'oxytocin', 'txa'];

  /* Reference dry weights — slide dr. Yudianto Budi Saroyo (RS Hermina Ciledug, 12 Mar 2025) + FIGO 2025 */
  OBSIM.DRY_WEIGHTS = {
    maternity_pad: { label: 'Pembalut bersalin', dry: 17 },
    underpad:      { label: 'Underpad persalinan', dry: 68 },
    kidney_dish:   { label: 'Bengkok (baki ginjal)', dry: 141 },
    gauze_10x10:   { label: 'Kasa tindakan 10×10 cm', dry: 5 }
  };

  /* Blood specific gravity — Slide 77 Dr. Yudianto (1.030–1.060 g/cm³) & FIGO 2025 Table 1 (1.05 g/mL) */
  OBSIM.BLOOD_DENSITY = 1.05;

  /* Obstetric Hemorrhage Classification — Slide 82 Dr. Yudianto (Benedetti / B-Lynch; EBV hamil = 100 mL/kgBB) */
  OBSIM.QBL_CLASSES = [
    { cls: 0, maxMl: 499,  pct: '< 10%',   line: 'Di bawah Alert Line', tone: 'good', desc: 'Kehilangan darah fisiologis — tetap pantau kumulatif' },
    { cls: 1, maxMl: 1199, pct: '10–19%',  line: 'Alert Line (≥ 500 mL)', tone: 'warn', desc: 'Tanda klinis minimal — observasi ketat & aktifkan bundel awal' },
    { cls: 2, maxMl: 1799, pct: '20–29%',  line: 'Action Line (≥ 1.200 mL)', tone: 'bad', desc: 'Takikardia, takipnea, ↓ urin, hipotensi postural — resusitasi aktif' },
    { cls: 3, maxMl: 2399, pct: '30–39%',  line: 'Syok Nyata (≥ 1.800 mL)', tone: 'bad', desc: 'Hipotensi, akral dingin lembap — transfusi & kontrol sumber segera' },
    { cls: 4, maxMl: 99999,pct: '≥ 40%',   line: 'Syok Berat (> 2.400 mL)', tone: 'bad', desc: 'Mortalitas tinggi (hingga 50%) bila tidak ditangani aktif segera' }
  ];

  /* Trigger thresholds for declaring PPH (WHO/FIGO/ICM 2025) */
  OBSIM.PPH_TRIGGER = {
    qblWithAbnormalVitals: 300,
    qblSafetyNet: 500,
    abnormalHR: 100,
    abnormalSBP: 100,
    abnormalDBP: 60,
    abnormalSI: 1.0
  };

  /* MEOWS trigger table: 1 Red or 2 Yellow prompts immediate physician evaluation */
  OBSIM.MEOWS_RULES = [
    { key: 'rr',   label: 'Laju napas',  unit: '/mnt', yellowTxt: '21–30',          redTxt: '< 10 atau > 30',
      eval: v => (v < 10 || v > 30) ? 2 : (v >= 21 && v <= 30) ? 1 : 0 },
    { key: 'spo2', label: 'SpO₂',        unit: '%',    yellowTxt: '–',              redTxt: '< 95',
      eval: v => (v < 95) ? 2 : 0 },
    { key: 'temp', label: 'Suhu',        unit: '°C',   yellowTxt: '35–36',          redTxt: '< 35 atau > 38',
      eval: v => (v < 35 || v > 38) ? 2 : (v >= 35 && v < 36) ? 1 : 0 },
    { key: 'sbp',  label: 'TD sistolik', unit: 'mmHg', yellowTxt: '90–100 / 150–160', redTxt: '< 90 atau > 160',
      eval: v => (v < 90 || v > 160) ? 2 : ((v >= 90 && v <= 100) || (v >= 150 && v <= 160)) ? 1 : 0 },
    { key: 'dbp',  label: 'TD diastolik',unit: 'mmHg', yellowTxt: '90–100',         redTxt: '> 100',
      eval: v => (v > 100) ? 2 : (v >= 90 && v <= 100) ? 1 : 0 },
    { key: 'hr',   label: 'Nadi',        unit: '/mnt', yellowTxt: '40–50 / 100–120',redTxt: '< 40 atau > 120',
      eval: v => (v < 40 || v > 120) ? 2 : ((v >= 40 && v <= 50) || (v >= 100 && v <= 120)) ? 1 : 0 },
    { key: 'avpu', label: 'Kesadaran',   unit: '',     yellowTxt: 'Voice (V)',      redTxt: 'Pain / Unresp (P/U)',
      eval: v => (v === 'P' || v === 'U') ? 2 : (v === 'V') ? 1 : 0 }
  ];

  /* Where clinical guidelines differ — kept visible in Reference & Debrief */
  OBSIM.GUIDELINE_NOTES = [
    'Definisi PPH: WHO/FIGO/ICM 2025 memakai ≥ 300 mL dengan tanda vital abnormal (atau atonia) atau ≥ 500 mL; Clinical Advisor (ACOG) memakai ≥ 1.000 mL atau tanda hipovolemia; POGI 2016 (dikutip pada kuliah dr. Yudianto) memakai > 500 mL pervaginam atau > 1.000 mL sesar.',
    'Oksitosin IV: E-MOTIVE 10 IU IV lambat ≥ 2 menit atau infus 10 menit lalu rumatan 20 IU/1.000 mL dalam 4 jam; SOGC 431 membatasi bolus IV cepat maksimal 3 IU.',
    'Kecepatan TXA: WHO/E-MOTIVE 1 g IV selama 10 menit; SOGC 431 membolehkan 30–60 detik. Game ini tidak mempenalti pemberian yang lebih cepat.',
    'Misoprostol: 800 µg sublingual (FIGO/WHO) vs 200–400 µg (SOGC). SOGC tidak merekomendasikan rute rektal karena onset lambat.',
    'Cairan IV: diagram bundel Lancet 2026 menuliskan "bila ada indikasi klinis", sementara teksnya menerapkan semua komponen bundel pada seluruh pasien PPH.'
  ];

  OBSIM.SOURCES = [
    'Coomarasamy et al., Lancet 2026;408:83–92 (E-MOTIVE)',
    'Begum et al., Int J Gynecol Obstet 2025;171:933–950 (FIGO Objective Blood Loss)',
    'Bose P, Regan F, Paterson-Brown S, BJOG 2006;113:919–924 (Pictorial EBL)',
    'SOGC Clinical Practice Guideline No. 431 (2022)',
    'Tasillo & Healy, Emerg Med Clin N Am 2026;44:745–757',
    'Clinical Advisor, Postpartum Hemorrhage chapter',
    'Dr. dr. Yudianto Budi Saroyo, Sp.OG, Subsp. K.Fm, MPH — Estimasi Jumlah Perdarahan & MEOWS, RS Hermina Ciledug, 12 Maret 2025'
  ];

  /* 3 Polished Core Cases (covering all 4Ts: Tone, Trauma, Tissue, Thrombin) */
  OBSIM.CASES = [
    {
      id: 0,
      code: 'KASUS 01',
      tag: 'TONE + TISSUE',
      pt: 'Ny. R · 29 th · G2P2A0 · 64 kg',
      head: 'Perdarahan pascapartus setelah induksi oksitosin',
      brief: '10 menit setelah partus spontan, bidan melapor: darah di underpad dan drape terus bertambah, pasien mulai gelisah dan berkeringat.',
      ebv: 6400,
      rate: 62,
      hr: 114, sbp: 106, dbp: 64, rr: 22, spo2: 96, temp: 36.5, avpu: 'A',
      loss0: 360,
      drape0: 170,
      items: [
        { name: 'Underpad persalinan #1', dry: 68, wet: 168 },
        { name: 'Pembalut bersalin (2 lbr)', dry: 34, wet: 84 },
        { name: 'Bengkok + bekuan darah', dry: 141, wet: 181 }
      ],
      hb: 9.8, plt: 215, fib: 340,
      w: { tone: 0.60, tissue: 0.40 },
      dx: { tone: true, trauma: false, tissue: true, thrombin: false },
      htn: false, asthma: false,
      abcde: '<b>A</b> paten. <b>B</b> RR 22/mnt, SpO₂ 96% udara ruang, vesikuler. <b>C</b> akral hangat-lembap, CRT 2,5 dtk, perdarahan pervaginam aktif gelap disertai bekuan. <b>D</b> compos mentis, gelisah. <b>E</b> suhu 36,5 °C.',
      history: 'Induksi oksitosin 12 jam, BBL 4.100 g (makrosomia). Plasenta lahir dengan PTT. Tidak ada riwayat hipertensi, preeklampsia, asma, atau gangguan koagulasi.',
      fundus: 'Fundus lembek (boggy), setinggi 2 jari di atas pusat. Kandung kemih teraba penuh dan mendorong uterus ke kanan.',
      placenta: 'Permukaan maternal tidak utuh: tampak satu defek kotiledon (±4 cm) dan sebagian selaput ketuban robek/tidak lengkap.',
      usg: 'mass',
      dxName: 'Atonia uteri (TONE) disertai retensi sisa plasenta (TISSUE)',
      pearls: [
        'Uterotonik tidak akan mencapai kontraksi optimal selama jaringan plasenta masih tertahan di kavum uteri: evakuasi manual (dengan analgesia + antibiotik profilaksis) adalah terapi definitif komponen TISSUE.',
        'Kandung kemih penuh menghambat kontraksi miometrium — pemasangan kateter urin adalah bagian wajib komponen E terakhir pada E-MOTIVE.',
        'Atonia dan sisa jaringan sering terjadi bersamaan; jangan berhenti mencari 4T setelah menemukan etiologi pertama.'
      ]
    },
    {
      id: 1,
      code: 'KASUS 02',
      tag: 'TRAUMA',
      pt: 'Ny. S · 26 th · G1P1A0 · 58 kg',
      head: 'Perdarahan merah segar pascapersalinan vakum',
      brief: 'Lahir pervaginam dengan ekstraksi vakum atas indikasi kala II memanjang. Uterus terasa keras, tetapi darah merah segar terus mengalir deras.',
      ebv: 5800,
      rate: 72,
      hr: 118, sbp: 102, dbp: 60, rr: 24, spo2: 96, temp: 36.4, avpu: 'A',
      loss0: 380,
      drape0: 190,
      items: [
        { name: 'Underpad persalinan #1', dry: 68, wet: 168 },
        { name: 'Pembalut bersalin (2 lbr)', dry: 34, wet: 74 },
        { name: 'Bengkok tindakan', dry: 141, wet: 191 }
      ],
      hb: 10.1, plt: 240, fib: 365,
      w: { trauma: 1.0 },
      dx: { tone: false, trauma: true, tissue: false, thrombin: false },
      htn: false, asthma: false,
      abcde: '<b>A</b> paten. <b>B</b> RR 24/mnt, SpO₂ 96% udara ruang. <b>C</b> darah merah segar mengalir kontinu (curiga arterial), akral mulai dingin. <b>D</b> compos mentis, tampak cemas dan nyeri. <b>E</b> suhu 36,4 °C.',
      history: 'Primigravida, kala II memanjang, ekstraksi vakum. Plasenta lahir spontan lengkap 5 menit pascabayi. Tidak ada riwayat hipertensi atau asma.',
      fundus: 'Fundus teraba keras, bulat, berkontraksi baik 2 jari di bawah pusat. Kandung kemih tidak penuh.',
      placenta: 'Kotiledon dan selaput ketuban utuh/lengkap.',
      usg: 'empty',
      dxName: 'Laserasi serviks arah jam 3 & robekan dinding vagina kiri (TRAUMA)',
      pearls: [
        'Perdarahan merah terang berkelanjutan dengan fundus yang keras dan berkontraksi baik sangat khas untuk TRAUMA jalan lahir — segera lakukan pemeriksaan inspekulo dengan pencahayaan, retraktor, dan asisten.',
        'Di IGD, pemasangan klem atraumatik (ring forceps) pada tepi laserasi serviks adalah tindakan bridging efektif untuk mengurangi perdarahan sambil menyiapkan penjahitan definitif atau tim Obsgyn.',
        'Penjahitan laserasi serviks wajib dimulai di atas apeks luka agar pembuluh darah yang retraksi tidak membentuk hematoma retroperitoneal/parametrium.'
      ]
    },
    {
      id: 2,
      code: 'KASUS 03',
      tag: 'THROMBIN + TONE',
      pt: 'Ny. M · 37 th · G4P4A0 · 60 kg',
      head: 'Rujukan solusio plasenta dengan syok & koagulopati',
      brief: 'Pasien rujukan faskes primer dengan riwayat solusio plasenta; perdarahan berlangsung > 25 menit. Tiba di IGD dalam kondisi somnolen, pucat, hipotensi, dan darah merembes encer.',
      ebv: 6000,
      rate: 92,
      hr: 134, sbp: 78, dbp: 44, rr: 28, spo2: 91, temp: 35.8, avpu: 'V',
      loss0: 1050,
      drape0: 380,
      items: [
        { name: 'Underpad rujukan #1', dry: 68, wet: 468 },
        { name: 'Pembalut bersalin (2 lbr)', dry: 34, wet: 204 },
        { name: 'Bengkok rujukan + bekuan', dry: 141, wet: 241 }
      ],
      hb: 6.4, plt: 58, fib: 92,
      w: { tone: 0.55, thrombin: 0.45 },
      dx: { tone: true, trauma: false, tissue: false, thrombin: true },
      htn: false, asthma: false,
      abcde: '<b>A</b> paten. <b>B</b> takipnea 28/mnt, SpO₂ 91% udara ruang. <b>C</b> nadi 134 lemah, TD 78/44, akral dingin pucat, darah encer tidak menggumpal, tampak rembesan dari bekas pungsi IV. <b>D</b> respons terhadap suara (V). <b>E</b> suhu 35,8 °C.',
      history: 'G4P4A0 rujukan dengan solusio plasenta; bayi lahir di faskes asal. Perujuk memperkirakan perdarahan > 1.000 mL. Tidak ada riwayat hipertensi atau asma.',
      fundus: 'Fundus lembek (atonia sekunder / uterus Couvelaire).',
      placenta: 'Plasenta lahir lengkap dengan bekuan retroplasenta masif.',
      usg: 'clot',
      dxName: 'Koagulopati konsumtif (THROMBIN) pascasolusio disertai atonia uteri (TONE)',
      pearls: [
        'Pada solusio plasenta dengan fibrinogen < 2 g/L (< 200 mg/dL), segera ganti fibrinogen (kriopresipitat atau konsentrat fibrinogen) bersamaan dengan aktivasi MTP (rasio 1:1:1 atau 2:1:1).',
        'Cegah trias letal (hipotermia, asidosis, koagulopati): batasi kristaloid < 2 L sebelum darah, hangatkan cairan/pasien, dan berikan kalsium IV saat transfusi masif.',
        'Jangan menunda eskalasi ke kamar operasi/histerektomi pada pasien tidak stabil dengan perdarahan refrakter.'
      ]
    }
  ];
})(window);
