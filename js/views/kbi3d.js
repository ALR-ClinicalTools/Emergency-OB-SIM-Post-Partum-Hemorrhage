/* ============================================================================
 * OB-SIM PPH — Interactive 3D Anatomical KBI (Kompresi Bimanual Interna) View
 * - Orbitable 3D sagittal pelvic cutaway with translucent postpartum uterus
 * - Live animated 3D internal blue-gloved fist in the anterior vaginal fornix
 * - Live animated 3D external blue-gloved hand pressing posterior uterine fundus
 * - Real-time physical 3D uterine compression driven by 40–150 mmHg slider
 * - Visible 3D retained placental cotyledon (Kasus 01) & distended bladder
 * - Animated 3D crimson blood outflow into graduated cylinder below
 * - 1-click switch to Bedside 3D KBI posture OR classic 2D Netter plate!
 * ============================================================================ */
(function (global) {
  'use strict';
  const OBSIM = (global.OBSIM = global.OBSIM || {});

  let rafId = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let resizeObs = null;
  let refs = null;
  let clockT = 0;
  let lastTs = 0;
  let kbiPressure = 110;
  let use2DPlate = false;

  // Save classic 2D KBI view before wrapping it so user can toggle 3D <-> 2D anytime!
  const KBI_2D = OBSIM.VIEWS.kbi;

  const cam = {
    theta: 0.14, phi: 1.44, radius: 4.15,
    goalTheta: 0.14, goalPhi: 1.44, goalRadius: 4.15,
    dragging: false, lx: 0, ly: 0
  };

  function makeToonGrad(THREE) {
    const data = new Uint8Array([
      125, 130, 150, 255,
      180, 186, 204, 255,
      230, 234, 244, 255,
      255, 255, 255, 255
    ]);
    const t = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
    t.minFilter = THREE.NearestFilter;
    t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    return t;
  }

  function addM(THREE, parent, geo, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  /* Sculpted 3D Blue-Gloved Internal Fist (forearm + wrist + curled knuckles + tucked thumb) */
  function buildGlovedFist(THREE, gloveMat, armMat) {
    const grp = new THREE.Group();
    // Forearm extending to +X (out through vaginal introitus)
    const arm = addM(THREE, grp, new THREE.CapsuleGeometry(0.14, 0.95, 8, 16), armMat, 0.62, -0.02, 0);
    arm.rotation.z = Math.PI / 2;
    // Gloved cuff + wrist
    const cuff = addM(THREE, grp, new THREE.CylinderGeometry(0.165, 0.155, 0.24, 16), gloveMat, 0.34, -0.02, 0);
    cuff.rotation.z = Math.PI / 2;
    // Clenched fist core (palm)
    const fist = addM(THREE, grp, new THREE.SphereGeometry(0.19, 20, 16), gloveMat, 0.02, 0.01, 0);
    fist.scale.set(1.18, 0.96, 1.05);
    // 4 sculpted curled finger knuckles on the anterior pressing face (-X / +Y)
    for (let i = 0; i < 4; i++) {
      const zOff = -0.115 + i * 0.076;
      const kn = addM(THREE, grp, new THREE.CapsuleGeometry(0.052, 0.08, 6, 10), gloveMat, -0.14, 0.05 - Math.abs(i - 1.5) * 0.012, zOff);
      kn.rotation.z = 0.65;
    }
    // Tucked thumb pressing firmly across knuckles
    const thumb = addM(THREE, grp, new THREE.CapsuleGeometry(0.050, 0.13, 6, 10), gloveMat, -0.02, 0.14, 0.12);
    thumb.rotation.set(0.35, 0.2, 1.15);
    return grp;
  }

  /* Sculpted 3D Blue-Gloved External Fundal Hand (cupping posterior uterine fundus) */
  function buildExternalHand(THREE, gloveMat, armMat) {
    const grp = new THREE.Group();
    // External forearm angled from upper-right (+X, +Y)
    const arm = addM(THREE, grp, new THREE.CapsuleGeometry(0.125, 0.95, 8, 16), armMat, 0.56, 0.38, 0);
    arm.rotation.z = -0.96;
    const cuff = addM(THREE, grp, new THREE.CylinderGeometry(0.148, 0.140, 0.22, 16), gloveMat, 0.32, 0.22, 0);
    cuff.rotation.z = -0.96;
    // Cupped palm
    const palm = addM(THREE, grp, new THREE.SphereGeometry(0.18, 20, 14), gloveMat, -0.02, 0.02, 0);
    palm.scale.set(1.32, 0.58, 1.12);
    // 4 curved fingers wrapping behind posterior uterine fundus (-X downward!)
    for (let i = 0; i < 4; i++) {
      const zOff = -0.12 + i * 0.08;
      const fg = addM(THREE, grp, new THREE.CapsuleGeometry(0.040, 0.24, 6, 10), gloveMat, -0.25, -0.12, zOff);
      fg.rotation.z = -0.45;
    }
    // Thumb counter-gripping anteriorly
    const thumb = addM(THREE, grp, new THREE.CapsuleGeometry(0.042, 0.16, 6, 10), gloveMat, 0.12, -0.08, 0.15);
    thumb.rotation.z = 0.42;
    return grp;
  }

  function buildKbiScene(THREE, canvas) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x091624);

    camera = new THREE.PerspectiveCamera(34, 16 / 10, 0.1, 25);

    const grad = makeToonGrad(THREE);
    const tMat = (c, opts = {}) => new THREE.MeshToonMaterial(Object.assign({ color: c, gradientMap: grad }, opts));

    scene.add(new THREE.HemisphereLight(0xe4f1ff, 0x243b54, 1.15));
    const key = new THREE.DirectionalLight(0xfff6ec, 1.25);
    key.position.set(2.5, 4.2, 3.6);
    scene.add(key);
    const back = new THREE.DirectionalLight(0x5eb8ff, 0.55);
    back.position.set(-3, 2, -2.5);
    scene.add(back);

    const root = new THREE.Group();
    root.position.set(-0.08, -0.05, 0);
    scene.add(root);

    /* 1. Translucent Sagittal Pelvic Shell & Landmarks */
    const skinWallMat = new THREE.MeshStandardMaterial({
      color: 0xd9a88e, transparent: true, opacity: 0.22, roughness: 0.65, side: THREE.DoubleSide
    });
    // Anterior abdominal wall arc
    const abdCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.35, 0.92, 0),
      new THREE.Vector3(-0.35, 1.18, 0),
      new THREE.Vector3(0.62, 0.92, 0),
      new THREE.Vector3(0.95, 0.35, 0)
    ]);
    addM(THREE, root, new THREE.TubeGeometry(abdCurve, 26, 0.08, 12, false), skinWallMat, 0, 0, -0.22);

    // Posterior Sacrum / Vertebrae column curving behind uterus (left side -X)
    const boneMat = tMat(0xe7dfd1);
    for (let i = 0; i < 6; i++) {
      const a = -0.35 + i * 0.22;
      const vx = -1.12 + Math.sin(a) * 0.28;
      const vy = 0.32 - i * 0.21;
      const vert = addM(THREE, root, new THREE.BoxGeometry(0.18, 0.15, 0.26), boneMat, vx, vy, -0.18);
      vert.rotation.z = -a * 0.7;
    }

    // Symphysis Pubis (bone landmark anteriorly at +X, lower-mid)
    const pubis = addM(THREE, root, new THREE.SphereGeometry(0.15, 16, 12), boneMat, 0.66, 0.14, -0.10);
    pubis.scale.set(0.85, 1.25, 0.9);

    // Vaginal Canal Translucent Tunnel (leading from introitus at +X into anterior fornix)
    const vagMat = new THREE.MeshStandardMaterial({
      color: 0xc96578, transparent: true, opacity: 0.32, roughness: 0.5, side: THREE.DoubleSide
    });
    const vag = addM(THREE, root, new THREE.CylinderGeometry(0.24, 0.22, 0.92, 20, 1, true), vagMat, 0.42, -0.46, 0);
    vag.rotation.z = 1.38;

    /* 2. 3D Urinary Bladder (Vesika Urinaria — swells amber if Foley not placed!) */
    const bladderMat = new THREE.MeshStandardMaterial({
      color: 0xffbd4a, transparent: true, opacity: 0.58, roughness: 0.35
    });
    const bladder = addM(THREE, root, new THREE.SphereGeometry(0.24, 20, 16), bladderMat, 0.44, 0.12, -0.02);
    bladder.scale.set(1.15, 0.92, 0.95);

    /* 3. Sculpted 3D Translucent Postpartum Uterus + Inner Cavity */
    const uterusGrp = new THREE.Group();
    uterusGrp.position.set(-0.22, 0.26, 0);
    uterusGrp.rotation.z = -0.22;
    root.add(uterusGrp);

    const utMat = new THREE.MeshStandardMaterial({
      color: 0xd94b5b, transparent: true, opacity: 0.74, roughness: 0.42, metalness: 0.05
    });
    // Pear-shaped fundus + corpus + cervix
    const utBody = addM(THREE, uterusGrp, new THREE.SphereGeometry(0.46, 28, 22), utMat, 0, 0.16, 0);
    utBody.scale.set(0.95, 1.25, 0.85);
    const utLower = addM(THREE, uterusGrp, new THREE.CylinderGeometry(0.26, 0.18, 0.55, 22), utMat, 0.06, -0.40, 0);
    utLower.rotation.z = 0.22;
    // Dark inner endometrial cavity core (visible through translucent myometrium!)
    const cavity = addM(THREE, uterusGrp, new THREE.SphereGeometry(0.25, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0x5c0c18, transparent: true, opacity: 0.72 }), 0, 0.12, 0.04);
    cavity.scale.set(0.62, 1.28, 0.45);

    // Retained Placental Tissue (Cotyledon) inside cavity (visible in Kasus 01 before evacuation!)
    const tissue = addM(THREE, uterusGrp, new THREE.DodecahedronGeometry(0.15, 1),
      tMat(0x6e0e1e), -0.04, 0.22, 0.08);
    tissue.scale.set(1.1, 1.35, 0.75);

    /* 4. Live 3D Blue-Gloved Hands (Internal Fist + External Fundal Hand!) */
    const gloveMat = tMat(0x52b6eb);
    const armMat   = tMat(0xe2ae88);
    const intFist  = buildGlovedFist(THREE, gloveMat, armMat);
    intFist.position.set(0.56, -0.34, 0.04);
    root.add(intFist);

    const extHand  = buildExternalHand(THREE, gloveMat, armMat);
    extHand.position.set(-0.24, 1.08, 0.04);
    root.add(extHand);

    /* 5. Live 3D Compression Force Arrows (Color-coded: Amber / Green 100-120 / Red) */
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0x46dc8e });
    const makeArrow = () => {
      const g = new THREE.Group();
      addM(THREE, g, new THREE.CylinderGeometry(0.025, 0.025, 0.22, 10), arrowMat, 0, 0, 0);
      addM(THREE, g, new THREE.ConeGeometry(0.07, 0.14, 12), arrowMat, 0, 0.16, 0);
      return g;
    };
    const arrInt = makeArrow(); // pushes UP-LEFT from internal fist into uterus
    arrInt.position.set(0.18, -0.08, 0.36);
    arrInt.rotation.z = 0.62;
    root.add(arrInt);

    const arrExt = makeArrow(); // pushes DOWN-RIGHT from external hand onto fundus
    arrExt.position.set(-0.36, 0.78, 0.36);
    arrExt.rotation.z = Math.PI + 0.48;
    root.add(arrExt);

    /* 6. Active 3D Blood Outflow Stream + Graduated Cylinder Beaker Below! */
    const bloodStreamMat = new THREE.MeshStandardMaterial({ color: 0xb81322, roughness: 0.2, metalness: 0.1 });
    const stream = addM(THREE, root, new THREE.CylinderGeometry(0.032, 0.024, 0.68, 12), bloodStreamMat, 0.56, -0.82, 0.02);
    const drops = [];
    for (let i = 0; i < 4; i++) {
      drops.push(addM(THREE, root, new THREE.SphereGeometry(0.028, 10, 8), bloodStreamMat, 0.56, -0.60 - i * 0.16, 0.02));
    }
    // Translucent Graduated Cylinder Beaker at bottom right
    const beaker = new THREE.Group();
    beaker.position.set(0.56, -1.14, 0.02);
    root.add(beaker);
    addM(THREE, beaker, new THREE.CylinderGeometry(0.22, 0.20, 0.44, 20, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xc8e4f8, transparent: true, opacity: 0.32, side: THREE.DoubleSide }), 0, 0, 0);
    addM(THREE, beaker, new THREE.TorusGeometry(0.21, 0.008, 6, 22), new THREE.MeshBasicMaterial({ color: 0xffbd4a }), 0, -0.06, 0).rotation.x = Math.PI / 2;
    addM(THREE, beaker, new THREE.TorusGeometry(0.215, 0.008, 6, 22), new THREE.MeshBasicMaterial({ color: 0xff646c }), 0, 0.06, 0).rotation.x = Math.PI / 2;
    const beakerBlood = addM(THREE, beaker, new THREE.CylinderGeometry(0.19, 0.18, 0.38, 18), bloodStreamMat, 0, -0.10, 0);

    return {
      uterusGrp, utMat, tissue, bladder, bladderMat,
      intFist, extHand, arrInt, arrExt, arrowMat,
      stream, drops, beakerBlood
    };
  }

  function renderFrame(ts) {
    if (!renderer || !scene || !camera || !refs) return;
    const S = OBSIM.S;
    if (!S || S.view !== 'kbi' || use2DPlate) { rafId = null; return; }

    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    clockT += dt;
    const ease = 1 - Math.exp(-dt * 7);

    cam.theta  += (cam.goalTheta  - cam.theta)  * ease;
    cam.phi    += (cam.goalPhi    - cam.phi)    * ease;
    cam.radius += (cam.goalRadius - cam.radius) * ease;
    camera.position.set(
      cam.radius * Math.sin(cam.phi) * Math.sin(cam.theta),
      cam.radius * Math.cos(cam.phi),
      cam.radius * Math.sin(cam.phi) * Math.cos(cam.theta)
    );
    camera.lookAt(0.02, 0.02, 0);

    const clamp = OBSIM.dom.clamp;
    const comp = S.kbiOn ? clamp((kbiPressure - 40) / 110, 0.15, 1) : 0;
    const pulse = S.kbiOn ? Math.sin(clockT * 4.5) * 0.015 * comp : Math.sin(clockT * 1.8) * 0.008;

    // 1. Animate Internal Fist sliding into anterior fornix & pressing UP-LEFT against uterus!
    const tgtFistX = S.kbiOn ? (0.28 - comp * 0.16) : 0.64;
    const tgtFistY = S.kbiOn ? (-0.16 + comp * 0.15) : -0.36;
    refs.intFist.position.x += (tgtFistX - refs.intFist.position.x) * ease;
    refs.intFist.position.y += (tgtFistY + pulse - refs.intFist.position.y) * ease;
    refs.intFist.rotation.z = S.kbiOn ? (0.12 + comp * 0.22) : -0.05;

    // 2. Animate External Hand pressing DOWN-RIGHT behind posterior uterine fundus!
    const tgtExtX = S.kbiOn ? (-0.28 + comp * 0.10) : -0.34;
    const tgtExtY = S.kbiOn ? (0.94 - comp * 0.24) : 1.18;
    refs.extHand.position.x += (tgtExtX - refs.extHand.position.x) * ease;
    refs.extHand.position.y += (tgtExtY - pulse - refs.extHand.position.y) * ease;
    refs.extHand.rotation.z = S.kbiOn ? (-0.12 - comp * 0.18) : 0.06;

    // 3. Physically compress & firm up the 3D Uterus between both hands!
    const T = S.tone;
    const boggy = 1 - T;
    const sqX = (1.0 + boggy * 0.18) * (1 - comp * 0.24);
    const sqY = (1.0 + boggy * 0.12) * (1 - comp * 0.14);
    const sqZ = 1.0 + comp * 0.10;
    refs.uterusGrp.scale.set(sqX, sqY, sqZ);
    refs.uterusGrp.rotation.z = -0.22 - comp * 0.16;
    const utColor = T >= 0.8 ? 0x46dc8e : T >= 0.5 ? 0xe89852 : 0xd94456;
    refs.utMat.color.lerp(new global.THREE.Color(utColor), ease);

    // 4. Retained Tissue (Kasus 01) & Distended Bladder (until Foley!)
    refs.tissue.visible = !!(S.c.dx.tissue && !S.evac);
    if (refs.tissue.visible) refs.tissue.rotation.y = clockT * 0.8;

    const fullBladder = S.did.foley === undefined;
    const bTarget = fullBladder ? 1.15 : 0.38;
    refs.bladder.scale.x += (bTarget * 1.1 - refs.bladder.scale.x) * ease;
    refs.bladder.scale.y += (bTarget * 0.9 - refs.bladder.scale.y) * ease;
    refs.bladder.scale.z += (bTarget * 0.9 - refs.bladder.scale.z) * ease;
    refs.bladderMat.color.lerp(new global.THREE.Color(fullBladder ? 0xffbd4a : 0x46dc8e), ease);

    // 5. Force Arrows
    refs.arrInt.visible = !!S.kbiOn;
    refs.arrExt.visible = !!S.kbiOn;
    if (S.kbiOn) {
      const col = (kbiPressure >= 100 && kbiPressure <= 125) ? 0x46dc8e : kbiPressure > 135 ? 0xff646c : 0xffbd4a;
      refs.arrowMat.color.setHex(col);
      const bob = Math.sin(clockT * 5) * 0.04;
      refs.arrInt.position.y = -0.06 + bob;
      refs.arrExt.position.y = 0.78 - bob;
    }

    // 6. Blood Outflow Stream & Beaker Level
    const bleeding = !OBSIM.api.controlled();
    refs.stream.visible = bleeding;
    const flowFactor = clamp(S.rate / Math.max(10, S.c.rate), 0.15, 1.2);
    refs.stream.scale.set(flowFactor, 1, flowFactor);
    refs.drops.forEach((d, i) => {
      d.visible = bleeding;
      if (bleeding) {
        const p = (clockT * (1.2 + flowFactor * 1.4) + i * 0.25) % 1;
        d.position.y = -0.50 - p * 0.58;
      }
    });
    const fillPct = clamp(S.drape / 1200, 0.08, 0.95);
    refs.beakerBlood.scale.y = fillPct;
    refs.beakerBlood.position.y = -0.21 + fillPct * 0.19;

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(renderFrame);
  }

  function syncSize(stageEl) {
    if (!renderer || !camera || !stageEl) return;
    const w = stageEl.clientWidth, h = stageEl.clientHeight;
    if (w < 40 || h < 40) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  OBSIM.VIEWS.kbi = {
    render(el) {
      if (use2DPlate && KBI_2D) {
        KBI_2D.render(el);
        const tb = el.querySelector('.kbi-toolbar-btns');
        if (tb && !tb.querySelector('#kbiTo3d')) {
          const b = document.createElement('button');
          b.className = 'sbtn primary';
          b.id = 'kbiTo3d';
          b.textContent = '🧊 Model 3D KBI';
          b.onclick = () => { use2DPlate = false; OBSIM.api.renderView(); };
          tb.prepend(b);
        }
        return;
      }

      const THREE = global.THREE;
      const { $ } = OBSIM.dom;
      const api = OBSIM.api;

      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      if (resizeObs) { resizeObs.disconnect(); resizeObs = null; }
      if (renderer) { renderer.dispose(); renderer = null; }

      el.innerHTML = `<div class="kbi-shell">
        <div class="kbi-stage" id="kbi3dStage">
          <canvas class="bay3d-canvas" id="kbi3dCanvas" style="width:100%;height:100%;display:block" aria-label="Model 3D Kompresi Bimanual Interna (KBI)"></canvas>

          <div class="kbi-hud-tl">
            <div class="kbi-hud-title">Model 3D KBI · Putar Bebas</div>
            <div class="mlabel"><span>Tonus Uterus</span><b id="kton">0%</b></div>
            <div class="meter"><i id="ktonb"></i></div>
            <div class="muted" id="ktonlbl" style="font-size:0.8em">Lembek (atonia)</div>
            <div class="mlabel" style="margin-top:2px"><span>Tekanan KBI</span><b id="kpres">${kbiPressure} mmHg</b></div>
            <div class="meter"><i id="kpresb"></i><div class="tzone" title="Zona target 100–120 mmHg"></div></div>
            <div class="muted" id="kpresMsg" style="font-size:0.8em">Target optimal: 100–120 mmHg</div>
          </div>

          <div class="kbi-hud-tr">
            <div class="kbi-hud-title">Status Anatomi &amp; Aliran</div>
            <div class="mlabel"><span>Laju Darah</span><b id="kflow">0 mL/mnt</b></div>
            <div class="meter"><i id="kflowb"></i></div>
            <div class="mlabel" style="margin-top:2px"><span>Durasi KBI</span><b id="kdur">00:00</b></div>
            <div id="kbiAnatFlags" style="font-size:0.78em;margin-top:2px"></div>
            <div class="muted" id="khint" style="font-size:0.8em;line-height:1.3;margin-top:2px"></div>
          </div>

          <div class="spec-drape-badge" title="Volume darah di gelas ukur / drape">
            <div class="spec-drape-bar"><i id="kbiDrapeFill"></i></div>
            <div>
              <div class="muted" style="font-size:0.82em">Drape</div>
              <b class="num" id="kbiDrapeVal">0 mL</b>
            </div>
          </div>
        </div>

        <div class="kbi-toolbar">
          <div class="kbi-slider-wrap">
            <span class="muted">Tekanan:</span>
            <input type="range" id="kbiSlider" min="40" max="150" step="5" value="${kbiPressure}" aria-label="Tekanan kompresi bimanual dalam mmHg">
            <b class="num" id="kbiSliderVal">${kbiPressure} mmHg</b>
          </div>
          <div class="kbi-toolbar-btns">
            <button class="sbtn primary" id="kbiBtn"></button>
            <button class="sbtn warn" id="kbiHoldBtn">Tahan KBI (+1 mnt)</button>
            <button class="sbtn" id="kbiBed3d" title="Lihat posisi dokter & pasien KBI 3D di bed">🦵 Bed 3D</button>
            <button class="sbtn" id="kbiTo2d" title="Ganti ke ilustrasi plat medis 2D">📖 Plat 2D</button>
            <button class="sbtn" id="kbiBack">Kembali</button>
          </div>
        </div>
      </div>`;

      const stageEl = $('#kbi3dStage', el);
      const canvas = $('#kbi3dCanvas', el);
      if (THREE) {
        refs = buildKbiScene(THREE, canvas);
        syncSize(stageEl);
        if (typeof ResizeObserver !== 'undefined') {
          resizeObs = new ResizeObserver(() => syncSize(stageEl));
          resizeObs.observe(stageEl);
        }
        canvas.addEventListener('pointerdown', e => {
          cam.dragging = true; cam.lx = e.clientX; cam.ly = e.clientY;
          canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
        });
        canvas.addEventListener('pointermove', e => {
          if (!cam.dragging) return;
          const dx = e.clientX - cam.lx, dy = e.clientY - cam.ly;
          cam.lx = e.clientX; cam.ly = e.clientY;
          cam.goalTheta = OBSIM.dom.clamp(cam.goalTheta - dx * 0.008, -1.2, 1.2);
          cam.goalPhi   = OBSIM.dom.clamp(cam.goalPhi - dy * 0.007, 0.75, 2.05);
        });
        const stopD = () => { cam.dragging = false; };
        canvas.addEventListener('pointerup', stopD);
        canvas.addEventListener('pointercancel', stopD);
        canvas.addEventListener('wheel', e => {
          e.preventDefault();
          cam.goalRadius = OBSIM.dom.clamp(cam.goalRadius + e.deltaY * 0.0025, 2.4, 5.8);
        }, { passive: false });

        lastTs = 0;
        rafId = requestAnimationFrame(renderFrame);
      }

      $('#kbiSlider', el).oninput = e => {
        kbiPressure = +e.target.value;
        $('#kbiSliderVal', el).textContent = kbiPressure + ' mmHg';
        OBSIM.VIEWS.kbi.update();
      };
      $('#kbiBtn', el).onclick = () => {
        const S = OBSIM.S;
        S.kbiOn = !S.kbiOn;
        if (S.kbiOn) {
          api.mark('kbi');
          api.spendActionTime('kbi_start');
          api.log(`Kompresi bimanual interna (KBI) dimulai (${kbiPressure} mmHg).`, 'good');
        } else {
          api.log('Kompresi bimanual interna dilepas — evaluasi ulang tonus uterus.', 'warn');
        }
        api.renderAll();
      };
      $('#kbiHoldBtn', el).onclick = () => {
        const S = OBSIM.S;
        if (!S.kbiOn) return api.toast('Aktifkan KBI Dulu', 'Klik "Mulai Kompresi (KBI)" sebelum menahan kompresi.');
        api.advanceTime(60);
        api.log(`KBI dipertahankan 1 menit (${kbiPressure} mmHg) — evaluasi kontraksi uterus.`, 'good');
        api.renderAll();
      };
      $('#kbiBed3d', el).onclick = () => {
        if (OBSIM.setBay3dMode) OBSIM.setBay3dMode('kbi');
        api.setView('bay');
      };
      $('#kbiTo2d', el).onclick = () => {
        use2DPlate = true;
        api.renderView();
      };
      $('#kbiBack', el).onclick = () => {
        if (OBSIM.setBay3dMode) OBSIM.setBay3dMode('suite');
        api.setView('bay');
      };
    },

    update() {
      if (use2DPlate && KBI_2D) { KBI_2D.update(); return; }
      const S = OBSIM.S, { $, clamp, mmss } = OBSIM.dom;
      if (!$('#kton')) return;

      const T = S.tone;
      const pct = Math.round(T * 100);
      const col = T >= 0.8 ? '#46dc8e' : T >= 0.5 ? '#ffbd4a' : '#ff646c';
      $('#kton').textContent = pct + '%';
      $('#ktonb').style.width = pct + '%';
      $('#ktonb').style.background = col;
      $('#ktonlbl').textContent = T >= 0.8 ? 'Keras (kontraksi baik)' : T >= 0.5 ? 'Mulai mengeras' : 'Lembek (boggy)';

      const presPct = clamp((kbiPressure - 40) / 110 * 100, 0, 100);
      const inTarget = kbiPressure >= 100 && kbiPressure <= 125;
      const pCol = inTarget ? '#46dc8e' : kbiPressure > 135 ? '#ff646c' : '#ffbd4a';
      $('#kpres').textContent = S.kbiOn ? `${kbiPressure} mmHg` : 'Siaga';
      $('#kpresb').style.width = (S.kbiOn ? presPct : 0) + '%';
      $('#kpresb').style.background = pCol;
      $('#kpresMsg').textContent = !S.kbiOn ? 'Klik Mulai Kompresi — target 100–120 mmHg'
        : inTarget ? '✓ Zona kompresi optimal (100–120 mmHg)'
        : kbiPressure > 135 ? '⚠ Tekanan terlalu keras — hindari trauma jaringan'
        : 'Tekanan kurang optimal — naikkan ke 100–120 mmHg';

      $('#kflow').textContent = Math.round(S.rate) + ' mL/mnt';
      $('#kflowb').style.width = Math.min(100, S.rate / Math.max(10, S.c.rate) * 100) + '%';
      $('#kflowb').style.background = S.rate > 25 ? '#ff646c' : S.rate > 10 ? '#ffbd4a' : '#46dc8e';
      $('#kdur').textContent = mmss(S.kbiSec);

      const flags = [];
      if (S.c.dx.tissue && !S.evac) flags.push('<span class="c-bad">● Sisa plasenta di kavum!</span>');
      flags.push(S.did.foley === undefined
        ? '<span class="c-warn">● Vesika penuh (pasang kateter)</span>'
        : '<span class="c-good">✓ Vesika kosong</span>');
      $('#kbiAnatFlags').innerHTML = flags.join('<br>');

      $('#khint').textContent = !S.kbiOn
        ? 'Putar kamera 3D bebas. Klik "Mulai Kompresi (KBI)" untuk menekan uterus.'
        : (S.c.dx.tissue && !S.evac)
          ? 'Tampak sisa jaringan di kavum uteri 3D — evakuasi dahulu!'
          : (OBSIM.api.controlled() && T >= 0.8)
            ? 'Perdarahan terkendali & tonus keras.'
            : 'Kompresi bimanual aktif! Gunakan "Tahan KBI (+1 mnt)" untuk evaluasi.';

      const b = $('#kbiBtn');
      b.textContent = S.kbiOn ? 'Lepaskan Kompresi' : 'Mulai Kompresi (KBI)';
      b.className = 'sbtn ' + (S.kbiOn ? 'stop' : 'primary');

      const hb = $('#kbiHoldBtn');
      if (hb) {
        hb.disabled = !S.kbiOn;
        hb.style.display = S.timeMode === 'action' ? '' : 'none';
      }
      const df = $('#kbiDrapeFill'), dv = $('#kbiDrapeVal');
      if (df) df.style.height = (clamp(S.drape / 1200, 0, 1) * 100).toFixed(1) + '%';
      if (dv) dv.textContent = Math.round(S.drape) + ' mL';
    }
  };
})(window);
