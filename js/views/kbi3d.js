/* ============================================================================
 * OB-SIM PPH — Anatomically Accurate 3D KBI (Kompresi Bimanual Interna) View
 * Directly modeled on clinical sagittal 3D bimanual compression animations:
 * - Carved-open sagittal maternal abdomen/pelvis cutaway with a REAL 3D open
 *   vaginal introitus, 3D concave vaginal lumen, posterior & anterior fornices,
 *   and ectocervix/cervical canal — the hand NEVER clips through solid skin!
 * - Continuous anatomical pink mucosal lining from vulvar introitus -> vaginal
 *   walls -> anterior/posterior fornices -> cervix -> hollow striated uterus.
 * - Real 3-stage clinical KBI animation:
 *   1) Siaga di Introitus: fingers tapered ("tangan kuncup / obstetric cone")
 *      poised right at the open vaginal introitus
 *   2) Insersi Transvaginal: hand glides smoothly THROUGH the introitus along
 *      the open 3D vaginal canal (distending the vaginal walls tangibly!)
 *   3) Kepalan di Forniks Anterior & Kompresi Bimanual: fingers curl into a
 *      firm fist inside the anterior fornix, tenting the anterior vaginal wall
 *      against the anterior uterus while the external hand indents the top
 *      abdominal wall over the fundus — visibly squeezing the hollow uterine
 *      cavity shut!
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

  /* Smooth 0..1 insertion & compression choreography progress:
   * 0.00 = poised at vaginal introitus (obstetric cone fingers)
   * 0.00 -> 0.55 = gliding inside through introitus along vaginal canal
   * 0.55 -> 1.00 = curling into fist in anterior fornix + bimanual squeeze! */
  let insertProg = 0;

  const KBI_2D = OBSIM.VIEWS.kbi;

  const cam = {
    theta: 0.08, phi: 1.52, radius: 4.35,
    goalTheta: 0.08, goalPhi: 1.52, goalRadius: 4.35,
    dragging: false, lx: 0, ly: 0
  };

  /* Striated smooth-muscle myometrium texture */
  function createMyometriumTex(THREE) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#f4ab95');
    g.addColorStop(0.5, '#e78d76');
    g.addColorStop(1, '#cf725e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 64; i++) {
      ctx.strokeStyle = i % 2 ? 'rgba(255,226,214,0.24)' : 'rgba(155,58,48,0.18)';
      ctx.lineWidth = 1.6 + (i % 3);
      ctx.beginPath();
      const y = (i / 64) * 260;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y - 12, 170, y + 12, 256, y - 3);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.42, 0.42);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* 3-Segment Smooth Articulated Finger */
  function buildSmoothFinger(THREE, mat, seg1, seg2, seg3, rBase) {
    const base = new THREE.Group();
    const mkSeg = (len, r0, r1) => {
      const g = new THREE.Group();
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 16), mat);
      cyl.position.y = len / 2;
      cyl.castShadow = true;
      g.add(cyl);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(r1, 14, 12), mat);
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

  /* Smooth Sculpted Translucent Surgical-Gloved Hand (Matches Reference GIF!) */
  function buildAnatomicalHand(THREE, isInternal) {
    const grp = new THREE.Group();

    const gloveMat = new THREE.MeshStandardMaterial({
      color: isInternal ? 0xd5dce2 : 0xdbe1e6,
      roughness: 0.34,
      metalness: 0.04
    });
    const armSkinMat = new THREE.MeshStandardMaterial({
      color: 0xc28366,
      roughness: 0.56,
      metalness: 0.02
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: 0xeaf0f4,
      roughness: 0.30,
      metalness: 0.05
    });

    // Smooth tapered bare forearm extending right (+X)
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.205, 1.50, 24), armSkinMat);
    forearm.rotation.z = Math.PI / 2;
    forearm.position.set(1.26, 0.0, 0);
    forearm.castShadow = true;
    grp.add(forearm);

    // Surgical glove sleeve + rolled cuff bead
    const gloveArm = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.160, 0.72, 24), gloveMat);
    gloveArm.rotation.z = Math.PI / 2;
    gloveArm.position.set(0.45, 0.0, 0);
    gloveArm.castShadow = true;
    grp.add(gloveArm);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.160, 0.013, 10, 24), cuffMat);
    cuff.rotation.y = Math.PI / 2;
    cuff.position.set(0.80, 0.0, 0);
    grp.add(cuff);

    // Articulated wrist + smooth beveled palm
    const wrist = new THREE.Group();
    wrist.position.set(0.09, 0, 0);
    grp.add(wrist);

    const palmShape = new THREE.Shape();
    palmShape.moveTo(0.05, -0.065);
    palmShape.quadraticCurveTo(-0.16, -0.082, -0.31, -0.048);
    palmShape.quadraticCurveTo(-0.37, 0.0, -0.31, 0.055);
    palmShape.quadraticCurveTo(-0.15, 0.082, 0.05, 0.065);
    palmShape.quadraticCurveTo(0.11, 0.0, 0.05, -0.065);

    const palmGeo = new THREE.ExtrudeGeometry(palmShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.040,
      bevelSize: 0.036,
      bevelSegments: 8,
      curveSegments: 16
    });
    palmGeo.translate(0, 0, -0.12);
    const palm = new THREE.Mesh(palmGeo, gloveMat);
    palm.castShadow = true;
    wrist.add(palm);

    // 4 Smooth Articulated Fingers
    const fingers = [];
    const fSpecs = [
      [0.145, 0.105, 0.080, 0.033,  0.096],
      [0.165, 0.115, 0.085, 0.035,  0.032],
      [0.155, 0.105, 0.080, 0.033, -0.032],
      [0.125, 0.088, 0.070, 0.030, -0.094]
    ];
    for (const [s1, s2, s3, r, zOff] of fSpecs) {
      const f = buildSmoothFinger(THREE, gloveMat, s1, s2, s3, r);
      f.base.position.set(-0.32, 0.0, zOff);
      f.base.rotation.z = Math.PI / 2;
      wrist.add(f.base);
      fingers.push(f);
    }

    // Articulated Thumb
    const thumb = buildSmoothFinger(THREE, gloveMat, 0.125, 0.10, 0.072, 0.036);
    thumb.base.position.set(-0.13, -0.035, 0.135);
    thumb.base.rotation.set(-0.30, 0.25, Math.PI * 0.64);
    wrist.add(thumb.base);

    return { grp, wrist, fingers, thumb };
  }

  /* ==========================================================================
   * Dynamic Sagittal Anatomy Builder (Rebuilds Clean Extruded Meshes smoothly
   * whenever indentation / vaginal distension / uterine squeeze changes!)
   * ========================================================================== */

  /* 1. Maternal Abdomen & Pelvis Cutaway WITH CARVED-OPEN VAGINAL CANAL!
   *    Look at the path:
   *    - Top abdominal skin indents smoothly (`abdIndent`) directly under external hand!
   *    - Suprapubic mound curves down to anterior introitus lip at (0.64, -0.26)
   *    - CARVES DEEP INWARD along the upper vaginal roof to (-0.28, -0.10) & around uterus bed,
   *      then back out along the lower vaginal floor to posterior introitus lip at (0.62, -0.78)!
   *    -> ZERO solid skin across the vaginal entrance! The vaginal canal is genuinely OPEN in 3D! */
  function createMaternalBodyGeo(THREE, abdIndent, fornixTent) {
    const s = new THREE.Shape();
    s.moveTo(-2.15, -1.12);
    s.lineTo(-2.15,  0.88);
    // Smooth domed maternal abdomen (indents downward under external hand!)
    s.bezierCurveTo(
      -1.50, 1.06 - abdIndent * 0.16,
      -0.78, 1.00 - abdIndent * 0.36,
      -0.12, 0.72 - abdIndent * 0.18
    );
    // Suprapubic & mons pubis curve down to UPPER LIP OF VAGINAL INTROITUS (0.64, -0.25)
    s.bezierCurveTo(0.36, 0.52, 0.64, 0.18, 0.64, -0.25);

    // CARVE INWARD ALONG ANTERIOR VAGINAL ROOF -> ANTERIOR FORNIX! (Open tunnel!)
    s.bezierCurveTo(
      0.42, -0.20 + fornixTent * 0.12,
      0.20, -0.10 + fornixTent * 0.24,
      0.02, -0.18 + fornixTent * 0.20
    );
    // Curve behind cervical/posterior fornix seat down to POSTERIOR VAGINAL FLOOR
    s.bezierCurveTo(-0.22, -0.34, -0.22, -0.68, 0.02, -0.74);
    // Run outward along posterior vaginal floor to LOWER LIP OF VAGINAL INTROITUS (0.60, -0.78)
    s.bezierCurveTo(0.24, -0.78, 0.44, -0.78, 0.60, -0.78);

    // Perineal body & gluteal lower contour
    s.bezierCurveTo(0.62, -1.00, 0.26, -1.14, -0.45, -1.14);
    s.lineTo(-2.15, -1.12);

    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.78,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.05,
      bevelSegments: 7,
      curveSegments: 24
    });
    // Position cut plane at z = -0.02 so internal hand (z = +0.02) sits right inside the carved canal!
    geo.translate(0, 0, -0.84);
    return geo;
  }

  /* 2. Continuous Pink Mucosal Vaginal Walls (Anterior Wall + Anterior Fornix + Posterior Wall)
   *    + Dark-Crimson 3D Concave Vaginal Lumen Back-Trough + 3D Oval Vulvar Introitus Rim!
   *    Stretches tangibly as the hand enters the introitus and tents the anterior fornix upward! */
  function createVaginaWallGeo(THREE, canalOpen, fornixTent) {
    const results = {};

    // A. Anterior Vaginal Wall + Anterior Fornix Arch (pink mucosa wrapping SNUGLY over the gloved hand & knuckles!)
    const ant = new THREE.Shape();
    // Starts at upper introitus (0.64, -0.25) -> arches snugly over knuckles -> joins anterior cervix (-0.06, -0.30)
    const fy = -0.21 + fornixTent * 0.19 + canalOpen * 0.03;
    ant.moveTo(0.65, -0.24 + canalOpen * 0.02);
    ant.bezierCurveTo(0.42, -0.19 + canalOpen * 0.04, 0.20, fy + 0.06, -0.05, -0.26 + fornixTent * 0.13);
    ant.lineTo(-0.10, -0.35 + fornixTent * 0.11);
    ant.bezierCurveTo(0.18, fy - 0.02, 0.40, -0.26 + canalOpen * 0.03, 0.63, -0.31 + canalOpen * 0.02);
    ant.closePath();

    results.antGeo = new THREE.ExtrudeGeometry(ant, {
      depth: 0.34, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 5, curveSegments: 22
    });
    results.antGeo.translate(0, 0, -0.32);

    // B. Posterior Vaginal Wall + Posterior Fornix (pink mucosa curving UNDER the gloved hand & wrist!)
    const post = new THREE.Shape();
    const py = -0.70 - canalOpen * 0.05;
    post.moveTo(0.62, -0.72 - canalOpen * 0.04);
    post.bezierCurveTo(0.40, py, 0.16, py - 0.02, -0.12, -0.60);
    post.lineTo(-0.16, -0.68);
    post.bezierCurveTo(0.15, py - 0.10, 0.40, py - 0.08, 0.60, -0.80 - canalOpen * 0.04);
    post.closePath();

    results.postGeo = new THREE.ExtrudeGeometry(post, {
      depth: 0.34, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 5, curveSegments: 22
    });
    results.postGeo.translate(0, 0, -0.32);

    // C. Deep Dark-Crimson Concave Vaginal Lumen Back Wall (behind the hand, z = -0.31, so the open canal is unmistakably a hollow 3D cavity!)
    const lum = new THREE.Shape();
    lum.moveTo(0.64, -0.28 + canalOpen * 0.03);
    lum.bezierCurveTo(0.40, -0.20 + canalOpen * 0.04, 0.18, fy + 0.02, -0.08, -0.30 + fornixTent * 0.12);
    lum.lineTo(-0.14, -0.64);
    lum.bezierCurveTo(0.16, py - 0.04, 0.40, py - 0.02, 0.61, -0.76 - canalOpen * 0.04);
    lum.closePath();

    results.lumGeo = new THREE.ExtrudeGeometry(lum, { depth: 0.10, bevelEnabled: false, curveSegments: 20 });
    results.lumGeo.translate(0, 0, -0.38);

    return results;
  }

  /* 3. Dynamic Hollow Anteverted Postpartum Uterus + Cervix Opening Directly into Vagina!
   *    - External cervical os sits at (-0.09, -0.47), opening straight into the vaginal canal!
   *    - Anterior lower uterine wall indents inward where the internal fist presses the anterior fornix!
   *    - Posterior & fundal wall indents downward where the external hand presses the abdomen!
   *    - Inner hollow endometrial cavity visibly narrows & closes shut as `squeeze` (0..1) increases! */
  function createDynamicUterusGeo(THREE, squeeze, boggy) {
    // Uterus centerline runs diagonally from cervix (-0.10, -0.46) up-left to fundus (-1.08, 0.56)
    const expand = boggy * 0.10 * (1 - squeeze * 0.7);
    const antPush = squeeze * 0.19; // Anterior wall pushed inward-left by internal fist in anterior fornix!
    const postPush = squeeze * 0.16; // Posterior/fundal wall pushed downward-right by external hand!

    const ut = new THREE.Shape();
    // Start at Anterior Cervical Lip (-0.06, -0.32) — connects seamlessly to Anterior Vaginal Fornix!
    ut.moveTo(-0.06 - antPush * 0.25, -0.31 + antPush * 0.35);
    // Anterior uterine wall curving up to fundus (indents visibly above anterior fornix!)
    ut.bezierCurveTo(
      -0.18 - antPush * 0.95,  0.02 + antPush * 0.30,
      -0.46 - antPush * 0.55 + expand, 0.54 - postPush * 0.25 + expand,
      -0.96 + postPush * 0.20, 0.68 - postPush * 0.32 + expand
    );
    // Broad rounded Uterine Fundus dome at top-left
    ut.bezierCurveTo(
      -1.26 + postPush * 0.25 - expand, 0.66 - postPush * 0.35 + expand,
      -1.36 + postPush * 0.30 - expand, 0.32 - postPush * 0.25,
      -1.16 + postPush * 0.35, -0.02 - postPush * 0.15
    );
    // Posterior uterine wall sloping down to Posterior Cervical Lip (-0.15, -0.62) — connects to Posterior Fornix!
    ut.bezierCurveTo(
      -0.88 + postPush * 0.28, -0.36,
      -0.46, -0.58,
      -0.14, -0.62
    );
    // Cervical external os opening (leaves a real cervical canal channel into the vagina!)
    ut.lineTo(-0.11, -0.53);
    // Inner Posterior Endometrial Cavity Wall going up to fundus
    const cavClose = squeeze * 0.78; // 0 -> 0.78 closes the hollow cavity dramatically!
    const pCx1 = -0.45 * (1 - cavClose * 0.22) - 0.10 * cavClose;
    const pCy1 = -0.40 * (1 - cavClose * 0.25) + 0.02 * cavClose;
    ut.bezierCurveTo(
      pCx1, pCy1,
      -0.88 + cavClose * 0.16, -0.10 + cavClose * 0.12,
      -1.04 + postPush * 0.22 + cavClose * 0.10, 0.22 - postPush * 0.20
    );
    // Inner Fundal Cavity Dome
    ut.bezierCurveTo(
      -1.12 + postPush * 0.22 + cavClose * 0.12, 0.44 - postPush * 0.28,
      -0.96 + postPush * 0.20, 0.50 - postPush * 0.30 - cavClose * 0.08,
      -0.78 - antPush * 0.25, 0.36 - postPush * 0.22 - cavClose * 0.10
    );
    // Inner Anterior Endometrial Cavity Wall coming back down to Anterior Cervical Canal (-0.08, -0.42)
    ut.bezierCurveTo(
      -0.50 - antPush * 0.65, 0.14 - cavClose * 0.12,
      -0.26 - antPush * 0.75, -0.14 - cavClose * 0.06,
      -0.08 - antPush * 0.20, -0.41 + antPush * 0.25
    );
    ut.closePath();

    const wallGeo = new THREE.ExtrudeGeometry(ut, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.038,
      bevelSize: 0.028,
      bevelSegments: 7,
      curveSegments: 26
    });
    wallGeo.translate(0, 0, -0.32);

    // Dark-red inner endometrial cavity back-plate (recessed behind wallGeo so hollow lumen & cervical canal read clearly!)
    const back = new THREE.Shape();
    back.moveTo(-0.08, -0.38);
    back.bezierCurveTo(-0.34, 0.04, -0.68, 0.48, -1.02, 0.48 - postPush * 0.28);
    back.bezierCurveTo(-1.20, 0.42 - postPush * 0.25, -1.16, 0.10, -0.92, -0.20);
    back.bezierCurveTo(-0.62, -0.48, -0.32, -0.56, -0.12, -0.56);
    back.closePath();
    const cavBackGeo = new THREE.ExtrudeGeometry(back, { depth: 0.08, bevelEnabled: false, curveSegments: 20 });
    cavBackGeo.translate(0, 0, -0.36);

    return { wallGeo, cavBackGeo };
  }

  function buildKbiScene(THREE, canvas) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c1b2c);

    camera = new THREE.PerspectiveCamera(32, 16 / 10, 0.1, 30);

    scene.add(new THREE.HemisphereLight(0xf2f7ff, 0x38506e, 1.24));
    const key = new THREE.DirectionalLight(0xfff7f0, 1.15);
    key.position.set(2.2, 3.8, 4.5);
    key.castShadow = true;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x88c8ff, 0.48);
    rim.position.set(-3.0, 2.0, 1.5);
    scene.add(rim);

    const root = new THREE.Group();
    root.position.set(0.12, 0.06, 0);
    scene.add(root);

    /* Materials matching clinical sagittal medical animation */
    const skinOuterMat = new THREE.MeshStandardMaterial({ color: 0xc58367, roughness: 0.62 });
    const skinCutMat   = new THREE.MeshStandardMaterial({ color: 0xd39478, roughness: 0.68 });
    const myoTex       = createMyometriumTex(THREE);
    const myoMat       = new THREE.MeshStandardMaterial({ map: myoTex, color: 0xf4a892, roughness: 0.46 });
    const mucosaMat    = new THREE.MeshStandardMaterial({ color: 0xf2a18c, roughness: 0.42 });
    const lumenMat     = new THREE.MeshStandardMaterial({ color: 0x781d1b, roughness: 0.36 });
    const introitusMat = new THREE.MeshStandardMaterial({ color: 0xa44238, roughness: 0.48 });

    // 1. Far-side Elevated Right Lithotomy Thigh (matches reference GIF background leg!)
    const thighMat = new THREE.MeshStandardMaterial({ color: 0xb6765a, roughness: 0.64 });
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 1.75, 14, 24), thighMat);
    thigh.position.set(1.06, 0.28, -0.82);
    thigh.rotation.set(0.16, 0.10, -0.80);
    root.add(thigh);

    // 2. Dynamic Maternal Cutaway Body (with carved-open vaginal canal!)
    const bodyMesh = new THREE.Mesh(createMaternalBodyGeo(THREE, 0, 0), [skinCutMat, skinOuterMat]);
    bodyMesh.receiveShadow = true;
    root.add(bodyMesh);

    // 3. Dynamic Vaginal Walls (Anterior wall + Posterior wall + Deep 3D Concave Lumen + 3D Oval Introitus Ring!)
    const vg0 = createVaginaWallGeo(THREE, 0, 0);
    const vagAntMesh  = new THREE.Mesh(vg0.antGeo, mucosaMat);
    const vagPostMesh = new THREE.Mesh(vg0.postGeo, mucosaMat);
    const vagLumMesh  = new THREE.Mesh(vg0.lumGeo, lumenMat);
    root.add(vagLumMesh, vagAntMesh, vagPostMesh);

    // 3D Oval Vulvar / Vaginal Introitus Rim at x = 0.63 (back-arc behind hand + subtle foreground lower/upper cuff so you SEE the hand enter INTO an anatomical opening!)
    const introitusBack = new THREE.Mesh(
      new THREE.TorusGeometry(0.25, 0.042, 12, 28, Math.PI * 1.15),
      introitusMat
    );
    introitusBack.position.set(0.62, -0.51, -0.04);
    introitusBack.rotation.set(0, Math.PI / 2, Math.PI * 0.42);
    introitusBack.scale.set(0.68, 1.05, 1.0);
    root.add(introitusBack);

    // Foreground translucent mucosal rim arc at introitus (subtle half-ring framing the wrist entering the vagina!)
    const introitusFrontMat = new THREE.MeshStandardMaterial({
      color: 0xd97d6c, roughness: 0.44, transparent: true, opacity: 0.55
    });
    const introitusFront = new THREE.Mesh(
      new THREE.TorusGeometry(0.25, 0.030, 10, 24, Math.PI * 0.92),
      introitusFrontMat
    );
    introitusFront.position.set(0.63, -0.51, 0.02);
    introitusFront.rotation.set(0, -Math.PI / 2, -Math.PI * 0.46);
    introitusFront.scale.set(0.62, 1.05, 1.0);
    root.add(introitusFront);

    // 4. Dynamic Hollow Uterus + Endometrial Cavity + Retained Tissue
    const ut0 = createDynamicUterusGeo(THREE, 0, 0.7);
    const utWallMesh = new THREE.Mesh(ut0.wallGeo, myoMat);
    utWallMesh.castShadow = true;
    const utCavMesh  = new THREE.Mesh(ut0.cavBackGeo, lumenMat);
    root.add(utCavMesh, utWallMesh);

    // Retained Placental Cotyledon inside upper uterine cavity (Kasus 01)
    const tissue = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.12, 2),
      new THREE.MeshStandardMaterial({ color: 0x590b12, roughness: 0.36 })
    );
    tissue.position.set(-0.82, 0.24, -0.14);
    tissue.scale.set(1.25, 0.95, 0.65);
    root.add(tissue);

    // 5. Translucent Urinary Bladder nestled anteriorly above anterior vaginal wall (recessed cleanly)
    const bladderMat = new THREE.MeshStandardMaterial({
      color: 0xffbd4a, transparent: true, opacity: 0.40, roughness: 0.30
    });
    const bladder = new THREE.Mesh(new THREE.SphereGeometry(0.16, 22, 16), bladderMat);
    bladder.position.set(0.28, 0.10, -0.24);
    bladder.scale.set(1.18, 0.76, 0.65);
    root.add(bladder);

    // 6. Smooth Articulated Surgical-Gloved Hands (Positioned inside the z = 0.02 sagittal lumen plane!)
    const extHand = buildAnatomicalHand(THREE, false);
    extHand.grp.position.set(-0.42, 0.98, -0.02);
    root.add(extHand.grp);

    const intHand = buildAnatomicalHand(THREE, true);
    intHand.grp.position.set(1.12, -0.52, -0.02); // Starts outside/at vaginal introitus!
    root.add(intHand.grp);

    // 7. Sleek Force Vector Arrows
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0x46dc8e });
    const mkArrow = () => {
      const g = new THREE.Group();
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 12), arrowMat);
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.11, 14), arrowMat);
      c.position.y = 0.14;
      g.add(s, c);
      return g;
    };
    const arrExt = mkArrow();
    arrExt.position.set(-0.78, 0.76, 0.22);
    arrExt.rotation.z = Math.PI - 0.28;
    root.add(arrExt);

    const arrInt = mkArrow();
    arrInt.position.set(0.05, -0.22, 0.22);
    arrInt.rotation.z = 0.62;
    root.add(arrInt);

    // 8. Active Crimson Blood Trickle Flowing from Cervix -> Along Posterior Vaginal Floor -> Out of Introitus!
    const bloodMat = new THREE.MeshStandardMaterial({ color: 0xb5131f, roughness: 0.18 });
    const vagPool = new THREE.Mesh(new THREE.CapsuleGeometry(0.020, 0.62, 8, 12), bloodMat);
    vagPool.position.set(0.24, -0.64, -0.10);
    vagPool.rotation.z = 1.38;
    root.add(vagPool);

    const drops = [];
    for (let i = 0; i < 4; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), bloodMat);
      d.position.set(0.63, -0.76 - i * 0.12, -0.04);
      root.add(d);
      drops.push(d);
    }

    return {
      bodyMesh, vagAntMesh, vagPostMesh, vagLumMesh, introitusBack, introitusFront,
      utWallMesh, utCavMesh, myoMat, tissue,
      bladder, bladderMat,
      extHand, intHand,
      arrExt, arrInt, arrowMat,
      vagPool, drops,
      lastMorphKey: ''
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
    const THREE = global.THREE;
    const clamp = OBSIM.dom.clamp;

    // Orbit camera
    cam.theta  += (cam.goalTheta  - cam.theta)  * ease;
    cam.phi    += (cam.goalPhi    - cam.phi)    * ease;
    cam.radius += (cam.goalRadius - cam.radius) * ease;
    camera.position.set(
      cam.radius * Math.sin(cam.phi) * Math.sin(cam.theta),
      cam.radius * Math.cos(cam.phi),
      cam.radius * Math.sin(cam.phi) * Math.cos(cam.theta)
    );
    camera.lookAt(-0.18, -0.04, -0.10);

    /* Smooth 3-Stage Insertion & Fist-Curling Choreography!
     * When S.kbiOn becomes true: insertProg advances smoothly 0 -> 1 over ~1.15 seconds:
     *   0.00..0.52: tapered fingers ("tangan kuncup") enter THROUGH the vaginal introitus into the canal!
     *   0.52..1.00: fingers curl into a tight fist inside the anterior fornix & squeeze uterus! */
    if (S.kbiOn) {
      insertProg = Math.min(1, insertProg + dt * 0.88);
    } else {
      insertProg = Math.max(0, insertProg - dt * 1.35);
    }

    const slidePhase = clamp(insertProg / 0.55, 0, 1);              // 0->1: gliding through introitus into canal
    const fistPhase  = clamp((insertProg - 0.42) / 0.58, 0, 1);     // 0->1: curling fist & pressing anterior fornix
    const smoothSlide = slidePhase * slidePhase * (3 - 2 * slidePhase);
    const smoothFist  = fistPhase * fistPhase * (3 - 2 * fistPhase);

    const pFactor = clamp((kbiPressure - 40) / 110, 0.18, 1);
    const comp = smoothFist * pFactor;
    const sqPulse = (S.kbiOn && fistPhase > 0.8) ? Math.sin(clockT * 4.2) * 0.014 * comp : 0;
    const breathe = Math.sin(clockT * 2.1) * 0.008;

    /* 1. Animate Internal Vaginal Hand:
     *    - Starts at (1.06, -0.53) right at the open vaginal introitus with tapered cone fingers!
     *    - Glides smoothly THROUGH the introitus (x = 0.63) along the open vaginal lumen!
     *    - Curls fingers into a compact tight fist & presses SNUGLY UP-LEFT into the anterior fornix! */
    const intX = 1.06 - smoothSlide * 0.58 - comp * 0.18;
    const intY = -0.52 + smoothSlide * 0.14 + comp * 0.21 - sqPulse;
    const intRot = 0.05 + smoothSlide * 0.14 + comp * 0.16;
    refs.intHand.grp.position.set(intX, intY, -0.04);
    refs.intHand.grp.rotation.z = intRot;

    // Finger kinematics: starts gently tapered together ("tangan kuncup"), then curls tightly into compact fist!
    const curl = 0.14 + smoothFist * (0.82 + pFactor * 0.18);
    refs.intHand.fingers.forEach((f, idx) => {
      const coneSpread = (1 - smoothFist) * (1.5 - idx) * 0.06;
      f.base.rotation.y = coneSpread;
      f.base.rotation.z = Math.PI / 2 + curl * 1.18;
      f.j2.rotation.z   = curl * 1.58;
      f.j3.rotation.z   = curl * 1.42;
    });
    refs.intHand.thumb.base.rotation.set(-0.12, 0.18, Math.PI * 0.92 + smoothFist * 0.38);
    refs.intHand.thumb.j2.rotation.z   = 0.35 + curl * 0.95;

    /* 2. Animate External Abdominal Hand:
     *    - Rests FLUSH & tangibly right on the curved maternal abdominal skin!
     *    - Presses downward-inward behind the uterine fundus in sync with internal fist! */
    const extX = -0.38 - comp * 0.12;
    const extY = 0.92 - comp * 0.20 + sqPulse + breathe * (1 - comp);
    refs.extHand.grp.position.set(extX, extY, -0.04);
    refs.extHand.grp.rotation.z = 0.23 + comp * 0.12;
    refs.extHand.fingers.forEach(f => {
      const ec = 0.24 + comp * 0.24;
      f.base.rotation.z = Math.PI / 2 + ec * 0.48;
      f.j2.rotation.z   = ec * 0.62;
      f.j3.rotation.z   = ec * 0.50;
    });

    /* 3. Dynamically Morph the Extruded Sagittal Anatomy Meshes (Vaginal Distension + Fornix Tenting + Uterine Squeeze!) */
    const T = S.tone;
    const boggy = 1 - T;
    const canalOpen  = smoothSlide;                       // Vagina opens tangibly around entering wrist/hand!
    const fornixTent = comp + sqPulse * 1.5;              // Anterior vaginal fornix tents upward over knuckles!
    const abdIndent  = comp - sqPulse * 1.2;              // Top abdominal skin indents under external hand!
    const utSqueeze  = comp + sqPulse * 1.5;              // Uterine walls flatten & cavity closes shut!

    // Quantize slightly so we only regenerate geometry when visibly moving (~60 FPS smooth, zero GC stutter!)
    const mKey = `${Math.round(canalOpen * 40)}|${Math.round(fornixTent * 45)}|${Math.round(abdIndent * 45)}|${Math.round(boggy * 25)}`;
    if (mKey !== refs.lastMorphKey) {
      refs.lastMorphKey = mKey;

      refs.bodyMesh.geometry.dispose();
      refs.bodyMesh.geometry = createMaternalBodyGeo(THREE, abdIndent, fornixTent);

      const vg = createVaginaWallGeo(THREE, canalOpen, fornixTent);
      refs.vagAntMesh.geometry.dispose();  refs.vagAntMesh.geometry  = vg.antGeo;
      refs.vagPostMesh.geometry.dispose(); refs.vagPostMesh.geometry = vg.postGeo;
      refs.vagLumMesh.geometry.dispose();  refs.vagLumMesh.geometry  = vg.lumGeo;

      const ug = createDynamicUterusGeo(THREE, utSqueeze, boggy);
      refs.utWallMesh.geometry.dispose(); refs.utWallMesh.geometry = ug.wallGeo;
      refs.utCavMesh.geometry.dispose();  refs.utCavMesh.geometry  = ug.cavBackGeo;
    }

    // Introitus oval ring dilates subtly as wrist passes through it!
    const dilate = 1 + canalOpen * 0.14;
    refs.introitusBack.scale.set(0.68, 1.05 * dilate, 1.0);
    refs.introitusFront.scale.set(0.62, 1.05 * dilate, 1.0);

    // Uterus myometrium keeps crisp salmon-pink contrast against the deep dark-crimson hollow cavity (like reference GIF!)
    const utTint = T >= 0.8 ? 0xffcfc0 : T >= 0.5 ? 0xfabaa6 : 0xf4a490;
    refs.myoMat.color.lerp(new THREE.Color(utTint), ease);

    // 4. Retained Tissue (Kasus 01) & Urinary Bladder
    refs.tissue.visible = !!(S.c.dx.tissue && !S.evac);
    if (refs.tissue.visible) {
      refs.tissue.position.set(-0.82 + utSqueeze * 0.08, 0.24 - utSqueeze * 0.08, -0.14);
      refs.tissue.rotation.z = clockT * 0.5;
    }

    const fullBladder = S.did.foley === undefined;
    const bt = fullBladder ? 1.0 : 0.34;
    refs.bladder.scale.x += (bt * 1.22 - refs.bladder.scale.x) * ease;
    refs.bladder.scale.y += (bt * 0.80 - refs.bladder.scale.y) * ease;
    refs.bladder.scale.z += (bt * 0.72 - refs.bladder.scale.z) * ease;
    refs.bladder.position.y = 0.08 + fornixTent * 0.08;
    refs.bladderMat.color.lerp(new THREE.Color(fullBladder ? 0xffbd4a : 0x46dc8e), ease);

    // 5. Force Arrows (appear once hand reaches anterior fornix)
    const showArr = S.kbiOn && fistPhase > 0.5;
    refs.arrExt.visible = showArr;
    refs.arrInt.visible = showArr;
    if (showArr) {
      const col = (kbiPressure >= 100 && kbiPressure <= 125) ? 0x46dc8e : kbiPressure > 135 ? 0xff646c : 0xffbd4a;
      refs.arrowMat.color.setHex(col);
      const bob = Math.sin(clockT * 5) * 0.035;
      refs.arrExt.position.y = 0.74 - comp * 0.14 - bob;
      refs.arrInt.position.y = -0.20 + comp * 0.12 + bob;
    }

    // 6. Active Blood Trickle Along Posterior Vaginal Floor & Out of Introitus
    const bleeding = !OBSIM.api.controlled();
    refs.vagPool.visible = bleeding;
    const flowFactor = clamp(S.rate / Math.max(10, S.c.rate), 0.15, 1.15);
    refs.vagPool.scale.set(flowFactor, 1, flowFactor);
    refs.drops.forEach((d, i) => {
      d.visible = bleeding;
      if (bleeding) {
        const p = (clockT * (1.1 + flowFactor * 1.4) + i * 0.25) % 1;
        d.position.y = -0.74 - p * 0.42;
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

      // Start at 0 if KBI off, or replay smooth entry from 0.15 if already on so player sees vaginal entry!
      insertProg = OBSIM.S && OBSIM.S.kbiOn ? 0.20 : 0;

      el.innerHTML = `<div class="kbi-shell">
        <div class="kbi-stage" id="kbi3dStage">
          <canvas class="bay3d-canvas" id="kbi3dCanvas" style="width:100%;height:100%;display:block" aria-label="Model 3D Anatomis Kompresi Bimanual Interna (KBI)"></canvas>

          <div class="kbi-hud-tl">
            <div class="kbi-hud-title">Animasi 3D KBI · Potongan Sagital</div>
            <div class="mlabel"><span>Tonus Uterus</span><b id="kton">0%</b></div>
            <div class="meter"><i id="ktonb"></i></div>
            <div class="muted" id="ktonlbl" style="font-size:0.8em">Lembek (atonia)</div>
            <div class="mlabel" style="margin-top:2px"><span>Tekanan KBI</span><b id="kpres">${kbiPressure} mmHg</b></div>
            <div class="meter"><i id="kpresb"></i><div class="tzone" title="Zona target 100–120 mmHg"></div></div>
            <div class="muted" id="kpresMsg" style="font-size:0.8em">Target optimal: 100–120 mmHg</div>
          </div>

          <div class="kbi-hud-tr">
            <div class="kbi-hud-title">Anatomi Vagina &amp; Uterus</div>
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
            <button class="sbtn" id="kbiReplayBtn" title="Ulang animasi tangan masuk introitus vagina hingga mengepal di forniks anterior">🔄 Ulang Insersi</button>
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
          cam.goalTheta = OBSIM.dom.clamp(cam.goalTheta - dx * 0.008, -0.75, 0.75);
          cam.goalPhi   = OBSIM.dom.clamp(cam.goalPhi - dy * 0.007, 1.05, 1.95);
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
          insertProg = 0; // Play full transvaginal entry -> anterior fornix fist animation!
          api.mark('kbi');
          api.spendActionTime('kbi_start');
          api.log(`Tangan dalam masuk melalui introitus vagina ke forniks anterior & memulai KBI (${kbiPressure} mmHg).`, 'good');
        } else {
          api.log('Kompresi bimanual interna dilepas & tangan ditarik perlahan — evaluasi tonus.', 'warn');
        }
        api.renderAll();
      };
      $('#kbiReplayBtn', el).onclick = () => {
        const S = OBSIM.S;
        insertProg = 0;
        if (!S.kbiOn) {
          S.kbiOn = true;
          api.mark('kbi');
          api.spendActionTime('kbi_start');
          api.log(`Insersi transvaginal & KBI dimulai (${kbiPressure} mmHg).`, 'good');
          api.renderAll();
        }
      };
      $('#kbiHoldBtn', el).onclick = () => {
        const S = OBSIM.S;
        if (!S.kbiOn) return api.toast('Aktifkan KBI Dulu', 'Klik "Mulai Kompresi (KBI)" agar tangan masuk ke forniks anterior.');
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
      $('#kpres').textContent = S.kbiOn ? `${kbiPressure} mmHg` : 'Siaga di Introitus';
      $('#kpresb').style.width = (S.kbiOn ? presPct : 0) + '%';
      $('#kpresb').style.background = pCol;
      $('#kpresMsg').textContent = !S.kbiOn ? 'Tangan kuncup di introitus — klik Mulai KBI'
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
        ? 'Klik "Mulai Kompresi (KBI)" untuk melihat tangan masuk ke liang vagina → mengepal di forniks anterior.'
        : (S.c.dx.tissue && !S.evac)
          ? 'Tampak sisa jaringan di kavum uteri — evakuasi dahulu agar kontraksi penuh!'
          : (OBSIM.api.controlled() && T >= 0.8)
            ? 'Perdarahan terkendali & tonus keras.'
            : 'Kepalan menekan forniks anterior! Gunakan "Tahan KBI (+1 mnt)" atau "🔄 Ulang Insersi".';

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
