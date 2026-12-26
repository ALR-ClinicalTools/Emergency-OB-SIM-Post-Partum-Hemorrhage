/* ============================================================================
 * OB-SIM PPH — Smooth Anatomical 3D KBI (Kompresi Bimanual Interna) Model
 * Styled after clinical 3D obstetric medical animations (zero boxy primitives!):
 * - Smooth sculpted mid-sagittal maternal abdomen/pelvis cutaway + elevated
 *   lithotomy thigh (beveled Bezier ExtrudeGeometry, smooth MeshStandardMaterial)
 * - Hollow sculpted anteverted postpartum uterus with fibrous myometrial wall
 *   texture & deep concave uterine cavity that PHYSICALLY flattens & closes
 *   when compressed between the two gloved hands!
 * - Smooth articulated surgical-gloved hands:
 *   * External top hand resting smoothly along the curved abdominal wall
 *   * Internal vaginal hand entering from right, fingers curling smoothly into
 *     an anatomical fist pressing upward in the anterior vaginal fornix
 * - Live retained placental cotyledon inside cavity (Kasus 01), bladder state
 *   (full vs Foley-emptied), animated blood stream, orbitable 3D camera,
 *   plus 1-click toggle to Bedside 3D KBI or 2D Netter plate!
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

  const KBI_2D = OBSIM.VIEWS.kbi;

  const cam = {
    theta: 0.10, phi: 1.50, radius: 4.55,
    goalTheta: 0.10, goalPhi: 1.50, goalRadius: 4.55,
    dragging: false, lx: 0, ly: 0
  };

  /* High-res organic fibrous myometrium CanvasTexture (subtle muscle striations!) */
  function createMyometriumTex(THREE) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#f2a58c');
    g.addColorStop(0.5, '#e2846e');
    g.addColorStop(1, '#c96856');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    // Delicate smooth muscle fiber streaks
    for (let i = 0; i < 65; i++) {
      ctx.strokeStyle = i % 2 ? 'rgba(255,220,205,0.22)' : 'rgba(145,52,44,0.18)';
      ctx.lineWidth = 1.6 + (i % 3);
      ctx.beginPath();
      const y = (i / 65) * 260;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y - 14, 170, y + 14, 256, y - 4);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.45, 0.45);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* Smooth tapered curved finger made from 3-segment smooth Lathe / Tube */
  function buildSmoothFinger(THREE, mat, seg1, seg2, seg3, rBase) {
    const base = new THREE.Group();
    const mkSeg = (len, r0, r1) => {
      const g = new THREE.Group();
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 14), mat);
      cyl.position.y = len / 2;
      cyl.castShadow = true;
      g.add(cyl);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(r1, 12, 10), mat);
      cap.position.y = len;
      g.add(cap);
      return g;
    };
    const p1 = mkSeg(seg1, rBase, rBase * 0.90);
    base.add(p1);
    const j2 = new THREE.Group();
    j2.position.y = seg1;
    p1.add(j2);
    const p2 = mkSeg(seg2, rBase * 0.89, rBase * 0.78);
    j2.add(p2);
    const j3 = new THREE.Group();
    j3.position.y = seg2;
    p2.add(j3);
    const p3 = mkSeg(seg3, rBase * 0.77, rBase * 0.62);
    j3.add(p3);
    return { base, j2, j3 };
  }

  /* Smooth Sculpted Translucent Surgical-Gloved Hand (Zero boxy blocks!) */
  function buildAnatomicalHand(THREE, isInternal) {
    const grp = new THREE.Group();

    // Realistic translucent pale surgical latex glove over warm skin tone (matches reference GIF!)
    const gloveMat = new THREE.MeshStandardMaterial({
      color: isInternal ? 0xd2d8de : 0xd8dce0,
      roughness: 0.36,
      metalness: 0.04
    });
    const armSkinMat = new THREE.MeshStandardMaterial({
      color: 0xc28366,
      roughness: 0.56,
      metalness: 0.02
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: 0xe6ecf0,
      roughness: 0.32,
      metalness: 0.05
    });

    // Smooth tapered forearm entering from right (+X)
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.215, 1.55, 24), armSkinMat);
    forearm.rotation.z = Math.PI / 2;
    forearm.position.set(1.28, 0.02, 0);
    forearm.castShadow = true;
    grp.add(forearm);

    // Gloved distal forearm + smooth rolled cuff transition
    const gloveArm = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.172, 0.72, 24), gloveMat);
    gloveArm.rotation.z = Math.PI / 2;
    gloveArm.position.set(0.46, 0.0, 0);
    gloveArm.castShadow = true;
    grp.add(gloveArm);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.014, 10, 24), cuffMat);
    cuff.rotation.y = Math.PI / 2;
    cuff.position.set(0.81, 0.0, 0);
    grp.add(cuff);

    // Smooth beveled palm (organic rounded Shape extruded cleanly)
    const wrist = new THREE.Group();
    wrist.position.set(0.10, 0, 0);
    grp.add(wrist);

    const palmShape = new THREE.Shape();
    palmShape.moveTo(0.06, -0.07);
    palmShape.quadraticCurveTo(-0.18, -0.09, -0.34, -0.05);
    palmShape.quadraticCurveTo(-0.40, 0.0, -0.34, 0.06);
    palmShape.quadraticCurveTo(-0.16, 0.09, 0.06, 0.07);
    palmShape.quadraticCurveTo(0.12, 0.0, 0.06, -0.07);

    const palmGeo = new THREE.ExtrudeGeometry(palmShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.040,
      bevelSegments: 8,
      curveSegments: 16
    });
    palmGeo.translate(0, 0, -0.14);
    const palm = new THREE.Mesh(palmGeo, gloveMat);
    palm.castShadow = true;
    wrist.add(palm);

    // 4 Smooth Articulated Fingers (Curl smoothly from relaxed -> firm fist for internal hand, or gentle arch for external hand!)
    const fingers = [];
    const fLengths = [
      [0.15, 0.11, 0.085, 0.036,  0.115],
      [0.17, 0.12, 0.090, 0.038,  0.038],
      [0.16, 0.11, 0.085, 0.036, -0.038],
      [0.13, 0.09, 0.075, 0.032, -0.112]
    ];
    for (const [s1, s2, s3, r, zOff] of fLengths) {
      const f = buildSmoothFinger(THREE, gloveMat, s1, s2, s3, r);
      f.base.position.set(-0.35, 0.0, zOff);
      f.base.rotation.z = Math.PI / 2; // Point toward -X initially
      wrist.add(f.base);
      fingers.push(f);
    }

    // Articulated Thumb wrapping naturally
    const thumb = buildSmoothFinger(THREE, gloveMat, 0.13, 0.11, 0.075, 0.040);
    thumb.base.position.set(-0.14, -0.04, 0.155);
    thumb.base.rotation.set(-0.35, 0.25, Math.PI * 0.65);
    wrist.add(thumb.base);

    return { grp, wrist, fingers, thumb };
  }

  /* Smooth Sculpted Sagittal Maternal Torso + Cutaway Pelvis + Elevated Lithotomy Thigh */
  function buildMaternalCutaway(THREE) {
    const grp = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xc9886b,
      roughness: 0.62,
      metalness: 0.02
    });
    const cutFaceMat = new THREE.MeshStandardMaterial({
      color: 0xd49578,
      roughness: 0.68,
      metalness: 0.01
    });

    // 1. Mid-sagittal rounded abdomen & pelvis block (curves smoothly on top & right just like reference GIF!)
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-2.15, -1.10);
    bodyShape.lineTo(-2.15,  0.86);
    // Smooth gently domed maternal abdomen curve (top)
    bodyShape.bezierCurveTo(-1.45, 1.04, -0.65, 1.00, 0.15, 0.64);
    // Suprapubic slope curving smoothly down to introitus
    bodyShape.bezierCurveTo(0.48, 0.48, 0.64, 0.18, 0.64, -0.16);
    // Vaginal opening indentation
    bodyShape.lineTo(0.56, -0.22);
    bodyShape.lineTo(0.60, -0.58);
    // Perineal & gluteal underside
    bodyShape.bezierCurveTo(0.64, -0.92, 0.22, -1.14, -0.55, -1.14);
    bodyShape.lineTo(-2.15, -1.10);

    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.82,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.08,
      bevelSegments: 10,
      curveSegments: 28
    });
    // Place cutaway face right at z = -0.06 so uterus & hands sit cleanly in foreground cutaway plane!
    bodyGeo.translate(0, 0, -0.96);
    const bodyMesh = new THREE.Mesh(bodyGeo, [cutFaceMat, skinMat]);
    bodyMesh.receiveShadow = true;
    grp.add(bodyMesh);

    // 2. Smooth Elevated Lithotomy Thigh extending up-right behind cutaway (matches reference GIF composition!)
    const thighMat = new THREE.MeshStandardMaterial({ color: 0xb5765a, roughness: 0.64 });
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 1.65, 14, 24), thighMat);
    thigh.position.set(1.02, 0.24, -0.82);
    thigh.rotation.set(0.18, 0.12, -0.78);
    thigh.receiveShadow = true;
    grp.add(thigh);

    return grp;
  }

  /* Smooth Sculpted Hollow Sagittal Half-Uterus + Cervical & Vaginal Canal (Zero spheres/boxes!) */
  function buildHollowUterus(THREE) {
    const utRoot = new THREE.Group();
    const myoTex = createMyometriumTex(THREE);
    const myoMat = new THREE.MeshStandardMaterial({
      map: myoTex,
      color: 0xf4a892,
      roughness: 0.48,
      metalness: 0.03
    });
    const cavityMat = new THREE.MeshStandardMaterial({
      color: 0x8c2824,
      roughness: 0.35,
      metalness: 0.06
    });
    const vagMat = new THREE.MeshStandardMaterial({
      color: 0xe69584,
      roughness: 0.45
    });

    // Outer pear-shaped uterine cutaway silhouette (tilted anteverted ~40 deg like reference GIF!)
    const utShape = new THREE.Shape();
    utShape.moveTo(0.0, -0.72); // External os / lower cervix
    utShape.bezierCurveTo(-0.22, -0.58, -0.36, -0.25, -0.44, 0.12);
    utShape.bezierCurveTo(-0.54,  0.58, -0.34,  0.94,  0.00, 0.96); // Broad rounded fundus dome
    utShape.bezierCurveTo( 0.34,  0.94,  0.54,  0.58,  0.44, 0.12);
    utShape.bezierCurveTo( 0.36, -0.25,  0.22, -0.58,  0.00, -0.72);

    // Inner hollow endometrial cavity cutout hole!
    const cavHole = new THREE.Path();
    cavHole.moveTo(0.0, -0.62);
    cavHole.bezierCurveTo(-0.08, -0.44, -0.18, -0.14, -0.24, 0.16);
    cavHole.bezierCurveTo(-0.30,  0.48, -0.18,  0.72,  0.00, 0.74);
    cavHole.bezierCurveTo( 0.18,  0.72,  0.30,  0.48,  0.24, 0.16);
    cavHole.bezierCurveTo( 0.18, -0.14,  0.08, -0.44,  0.00, -0.62);
    utShape.holes.push(cavHole);

    const wallGeo = new THREE.ExtrudeGeometry(utShape, {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.035,
      bevelSegments: 8,
      curveSegments: 28
    });
    wallGeo.translate(0, 0, -0.36);
    const wallMesh = new THREE.Mesh(wallGeo, myoMat);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    utRoot.add(wallMesh);

    // Smooth concave inner endometrial back-wall lining (so the hollow cavity has real 3D depth!)
    const cavShape = new THREE.Shape(cavHole.getPoints(28));
    const cavGeo = new THREE.ExtrudeGeometry(cavShape, {
      depth: 0.12,
      bevelEnabled: false,
      curveSegments: 24
    });
    cavGeo.translate(0, 0, -0.34);
    const cavMesh = new THREE.Mesh(cavGeo, cavityMat);
    utRoot.add(cavMesh);

    // Retained Placental Tissue Mass nestled inside the upper hollow cavity (Kasus 01!)
    const tissueMat = new THREE.MeshStandardMaterial({ color: 0x610c14, roughness: 0.38 });
    const tissue = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 2), tissueMat);
    tissue.position.set(-0.03, 0.44, -0.12);
    tissue.scale.set(1.15, 1.35, 0.65);
    utRoot.add(tissue);

    // Smooth Vaginal Canal cutaway lining extending toward introitus (+X, -Y)
    const vagGrp = new THREE.Group();
    const vagTop = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.68, 8, 14), vagMat);
    vagTop.position.set(0.32, -0.24, -0.10);
    vagTop.rotation.z = 1.24;
    vagGrp.add(vagTop);
    const vagBot = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.68, 8, 14), vagMat);
    vagBot.position.set(0.36, -0.62, -0.10);
    vagBot.rotation.z = 1.28;
    vagGrp.add(vagBot);
    // Dark inner vaginal channel shadow
    const vagBg = new THREE.Mesh(new THREE.PlaneGeometry(0.70, 0.34), cavityMat);
    vagBg.position.set(0.34, -0.43, -0.24);
    vagBg.rotation.z = -0.30;
    vagGrp.add(vagBg);

    return { utRoot, wallMesh, myoMat, tissue, vagGrp };
  }

  function buildKbiScene(THREE, canvas) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    // Clean medical-animation slate-blue studio background
    scene.background = new THREE.Color(0x0c1b2c);

    camera = new THREE.PerspectiveCamera(32, 16 / 10, 0.1, 30);

    // Soft medical-studio 3-point lighting (smooth gradients, zero harsh shadows!)
    scene.add(new THREE.HemisphereLight(0xf0f6ff, 0x354d69, 1.22));
    const key = new THREE.DirectionalLight(0xfff7f0, 1.15);
    key.position.set(2.4, 3.8, 4.4);
    key.castShadow = true;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x88c8ff, 0.50);
    rim.position.set(-3.0, 2.0, 1.5);
    scene.add(rim);

    const root = new THREE.Group();
    root.position.set(0.05, 0.04, 0);
    scene.add(root);

    // 1. Smooth Maternal Sagittal Torso Cutaway + Elevated Thigh
    const body = buildMaternalCutaway(THREE);
    root.add(body);

    // 2. Smooth Hollow Anteverted Postpartum Uterus + Vaginal Canal
    const ut = buildHollowUterus(THREE);
    ut.utRoot.position.set(-0.56, 0.04, 0.02);
    ut.utRoot.rotation.z = 0.72; // Anteverted natural angle matching reference GIF!
    root.add(ut.utRoot);
    ut.vagGrp.position.set(0.0, -0.02, 0.0);
    root.add(ut.vagGrp);

    // 3. Smooth Translucent Urinary Bladder (sits anteriorly between abdomen wall & lower uterus)
    const bladderMat = new THREE.MeshStandardMaterial({
      color: 0xffbd4a, transparent: true, opacity: 0.62, roughness: 0.30
    });
    const bladder = new THREE.Mesh(new THREE.SphereGeometry(0.20, 24, 18), bladderMat);
    bladder.position.set(0.18, 0.06, -0.08);
    bladder.scale.set(1.2, 0.85, 0.7);
    root.add(bladder);

    // 4. Smooth Anatomical Surgical-Gloved Hands (Matching Reference GIF!)
    const extHand = buildAnatomicalHand(THREE, false);
    extHand.grp.position.set(-0.22, 1.06, 0.16);
    extHand.grp.rotation.z = 0.08;
    root.add(extHand.grp);

    const intHand = buildAnatomicalHand(THREE, true);
    intHand.grp.position.set(0.76, -0.44, 0.18);
    intHand.grp.rotation.z = 0.24;
    root.add(intHand.grp);

    // 5. Sleek Compression Vector Arrows (only shown when KBI active)
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0x46dc8e });
    const mkArrow = () => {
      const g = new THREE.Group();
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.20, 12), arrowMat);
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.12, 14), arrowMat);
      c.position.y = 0.15;
      g.add(s, c);
      return g;
    };
    const arrExt = mkArrow(); // Downward-inward force from external hand onto posterior fundus
    arrExt.position.set(-0.78, 0.82, 0.36);
    arrExt.rotation.z = Math.PI - 0.32;
    root.add(arrExt);

    const arrInt = mkArrow(); // Upward-left force from internal fist in anterior fornix
    arrInt.position.set(0.16, -0.22, 0.36);
    arrInt.rotation.z = 0.66;
    root.add(arrInt);

    // 6. Smooth Crimson Blood Trickle from Vaginal Introitus into Calibrated Beaker
    const bloodMat = new THREE.MeshStandardMaterial({ color: 0xb31420, roughness: 0.18, metalness: 0.08 });
    const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.016, 0.56, 12), bloodMat);
    stream.position.set(0.68, -0.78, -0.02);
    root.add(stream);
    const drops = [];
    for (let i = 0; i < 4; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), bloodMat);
      d.position.set(0.68, -0.58 - i * 0.14, -0.02);
      root.add(d);
      drops.push(d);
    }

    return {
      utRoot: ut.utRoot, myoMat: ut.myoMat, tissue: ut.tissue,
      bladder, bladderMat,
      extHand, intHand,
      arrExt, arrInt, arrowMat,
      stream, drops
    };
  }

  function renderFrame(ts) {
    if (!renderer || !scene || !camera || !refs) return;
    const S = OBSIM.S;
    if (!S || S.view !== 'kbi' || use2DPlate) { rafId = null; return; }

    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    clockT += dt;
    const ease = 1 - Math.exp(-dt * 6.5);

    cam.theta  += (cam.goalTheta  - cam.theta)  * ease;
    cam.phi    += (cam.goalPhi    - cam.phi)    * ease;
    cam.radius += (cam.goalRadius - cam.radius) * ease;
    camera.position.set(
      cam.radius * Math.sin(cam.phi) * Math.sin(cam.theta),
      cam.radius * Math.cos(cam.phi),
      cam.radius * Math.sin(cam.phi) * Math.cos(cam.theta)
    );
    camera.lookAt(-0.18, 0.02, -0.10);

    const clamp = OBSIM.dom.clamp;
    const comp = S.kbiOn ? clamp((kbiPressure - 40) / 110, 0.15, 1) : 0;
    const breathe = Math.sin(clockT * 2.2) * 0.012;
    const sqPulse = S.kbiOn ? Math.sin(clockT * 4.4) * 0.016 * comp : 0;

    // 1. Animate External Top Hand resting smoothly over abdominal curve & pressing posterior fundus downward!
    const tgtExtX = S.kbiOn ? (-0.34 - comp * 0.10) : -0.16;
    const tgtExtY = S.kbiOn ? (0.94 - comp * 0.22 + sqPulse) : (1.10 + breathe);
    refs.extHand.grp.position.x += (tgtExtX - refs.extHand.grp.position.x) * ease;
    refs.extHand.grp.position.y += (tgtExtY - refs.extHand.grp.position.y) * ease;
    refs.extHand.grp.rotation.z += ((S.kbiOn ? (0.14 + comp * 0.14) : 0.06) - refs.extHand.grp.rotation.z) * ease;
    // Fingers curve gently around the top of the abdomen/fundus
    refs.extHand.fingers.forEach((f, idx) => {
      const c = S.kbiOn ? (0.34 + comp * 0.24) : 0.16;
      f.base.rotation.z = Math.PI / 2 + c * 0.45;
      f.j2.rotation.z = c * 0.65;
      f.j3.rotation.z = c * 0.50;
    });

    // 2. Animate Internal Hand entering vaginal canal & smoothly curling fingers into a firm anatomical fist in anterior fornix!
    const tgtIntX = S.kbiOn ? (0.48 - comp * 0.22) : 0.96;
    const tgtIntY = S.kbiOn ? (-0.34 + comp * 0.24 - sqPulse) : (-0.48 + breathe * 0.5);
    refs.intHand.grp.position.x += (tgtIntX - refs.intHand.grp.position.x) * ease;
    refs.intHand.grp.position.y += (tgtIntY - refs.intHand.grp.position.y) * ease;
    refs.intHand.grp.rotation.z += ((S.kbiOn ? (0.28 + comp * 0.18) : 0.12) - refs.intHand.grp.rotation.z) * ease;
    // Smooth progressive fist curl (matches GIF: fingers curl gracefully into a tight fist as hand enters fornix!)
    const curl = S.kbiOn ? (0.78 + comp * 0.34) : 0.42;
    refs.intHand.fingers.forEach((f, idx) => {
      f.base.rotation.z = Math.PI / 2 + curl * 0.85;
      f.j2.rotation.z   = curl * 1.15;
      f.j3.rotation.z   = curl * 0.95;
    });
    refs.intHand.thumb.j2.rotation.z = curl * 0.72;

    // 3. Physically compress & flatten the hollow anteverted uterus between the two hands!
    const T = S.tone;
    const boggy = 1 - T;
    // Compress along local X axis (perpendicular to anteverted long axis -> flattens cavity shut!)
    const scaleWidth  = (1.02 + boggy * 0.16) * (1 - comp * 0.34);
    const scaleLength = (1.00 + boggy * 0.08) * (1 - comp * 0.06);
    refs.utRoot.scale.set(scaleWidth, scaleLength, 1.0);
    refs.utRoot.rotation.z = 0.72 - comp * 0.12;
    const utTint = T >= 0.8 ? 0xf2b5a8 : T >= 0.5 ? 0xf09c86 : 0xe36b68;
    refs.myoMat.color.lerp(new global.THREE.Color(utTint), ease);

    // 4. Retained Tissue (Kasus 01) & Distended Bladder (until Foley!)
    refs.tissue.visible = !!(S.c.dx.tissue && !S.evac);
    if (refs.tissue.visible) refs.tissue.rotation.y = clockT * 0.6;

    const fullBladder = S.did.foley === undefined;
    const bt = fullBladder ? 1.0 : 0.32;
    refs.bladder.scale.x += (bt * 1.2 - refs.bladder.scale.x) * ease;
    refs.bladder.scale.y += (bt * 0.85 - refs.bladder.scale.y) * ease;
    refs.bladder.scale.z += (bt * 0.7 - refs.bladder.scale.z) * ease;
    refs.bladderMat.color.lerp(new global.THREE.Color(fullBladder ? 0xffbd4a : 0x46dc8e), ease);

    // 5. Force Arrows
    refs.arrExt.visible = !!S.kbiOn;
    refs.arrInt.visible = !!S.kbiOn;
    if (S.kbiOn) {
      const col = (kbiPressure >= 100 && kbiPressure <= 125) ? 0x46dc8e : kbiPressure > 135 ? 0xff646c : 0xffbd4a;
      refs.arrowMat.color.setHex(col);
      const bob = Math.sin(clockT * 5) * 0.04;
      refs.arrExt.position.y = 0.80 - bob;
      refs.arrInt.position.y = -0.22 + bob;
    }

    // 6. Blood Outflow Trickle
    const bleeding = !OBSIM.api.controlled();
    refs.stream.visible = bleeding;
    const flowFactor = clamp(S.rate / Math.max(10, S.c.rate), 0.15, 1.15);
    refs.stream.scale.set(flowFactor, 1, flowFactor);
    refs.drops.forEach((d, i) => {
      d.visible = bleeding;
      if (bleeding) {
        const p = (clockT * (1.2 + flowFactor * 1.4) + i * 0.25) % 1;
        d.position.y = -0.52 - p * 0.56;
      }
    });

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
          <canvas class="bay3d-canvas" id="kbi3dCanvas" style="width:100%;height:100%;display:block" aria-label="Model 3D Anatomis Kompresi Bimanual Interna (KBI)"></canvas>

          <div class="kbi-hud-tl">
            <div class="kbi-hud-title">Animasi 3D KBI · Sagital</div>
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

          <div class="spec-drape-badge" title="Volume darah di drape terkalibrasi">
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
          cam.goalTheta = OBSIM.dom.clamp(cam.goalTheta - dx * 0.008, -0.85, 0.85);
          cam.goalPhi   = OBSIM.dom.clamp(cam.goalPhi - dy * 0.007, 0.95, 1.95);
        });
        const stopD = () => { cam.dragging = false; };
        canvas.addEventListener('pointerup', stopD);
        canvas.addEventListener('pointercancel', stopD);
        canvas.addEventListener('wheel', e => {
          e.preventDefault();
          cam.goalRadius = OBSIM.dom.clamp(cam.goalRadius + e.deltaY * 0.0025, 2.8, 6.2);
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
        ? 'Klik "Mulai Kompresi (KBI)" — tangan dalam mengepal di forniks anterior & menekan uterus.'
        : (S.c.dx.tissue && !S.evac)
          ? 'Tampak sisa jaringan di kavum uteri — evakuasi dahulu agar kontraksi penuh!'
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
