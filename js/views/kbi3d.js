/* ============================================================================
 * OB-SIM PPH — High-Fidelity Sagittal 3D KBI (Kompresi Bimanual Interna) View
 * Modeled 1:1 on clinical obstetric sagittal bimanual compression animations:
 * - Maternal abdominal dome completely encloses the uterus (never pokes out!),
 *   indenting smoothly beneath the flat cupping external abdominal hand.
 * - Anatomically angled (-15°) carved-open vaginal canal with snug continuous
 *   salmon-pink vaginal mucosal walls (anterior wall + anterior fornix +
 *   posterior wall + posterior fornix) and dark-terracotta vulvar cleft/rim.
 * - Organic human 3D surgical-gloved hands (warm ivory latex sheen, sculpted
 *   metacarpal dorsal arch, rounded C-curve fist in the anterior fornix, and
 *   anatomical radial thumb resting snugly against the curled index finger).
 * - Smooth 3-stage clinical animation:
 *   1) Siaga di Introitus: obstetric cone ("tangan kuncup") at open introitus
 *   2) Insersi Transvaginal: glides smoothly INTO the open vaginal canal
 *   3) Kepalan Forniks Anterior & Kompresi Bimanual: curls into compact fist
 *      pressing the anterior fornix & lower anterior uterine wall against the
 *      external fundal hand, visibly coapting/closing the uterine cavity!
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

  /* 0.00 = poised at vaginal introitus (tapered obstetric cone)
   * 0.00 -> 0.52 = gliding smoothly through introitus along vaginal canal
   * 0.45 -> 1.00 = curling into compact fist in anterior fornix + bimanual squeeze */
  let insertProg = 0;

  const KBI_2D = OBSIM.VIEWS.kbi;

  const cam = {
    theta: 0.04, phi: 1.54, radius: 4.55,
    goalTheta: 0.04, goalPhi: 1.54, goalRadius: 4.55,
    dragging: false, lx: 0, ly: 0
  };

  /* Striated smooth-muscle postpartum myometrium texture */
  function createMyometriumTex(THREE) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#f7b7a1');
    g.addColorStop(0.5, '#ee9b83');
    g.addColorStop(1, '#da8069');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 72; i++) {
      ctx.strokeStyle = i % 2 ? 'rgba(255,232,222,0.26)' : 'rgba(165,64,50,0.16)';
      ctx.lineWidth = 1.5 + (i % 3) * 0.8;
      ctx.beginPath();
      const y = (i / 72) * 260;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y - 10, 170, y + 10, 256, y - 2);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.45, 0.45);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* 3-Segment Smooth Organic Articulated Finger (with spherical knuckle & joint caps) */
  function buildSmoothFinger(THREE, mat, seg1, seg2, seg3, rBase) {
    const base = new THREE.Group();
    const mcp = new THREE.Mesh(new THREE.SphereGeometry(rBase * 1.02, 14, 12), mat);
    base.add(mcp);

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

    const p1 = mkSeg(seg1, rBase, rBase * 0.89);
    base.add(p1);
    const j2 = new THREE.Group();
    j2.position.y = seg1;
    p1.add(j2);
    const p2 = mkSeg(seg2, rBase * 0.88, rBase * 0.77);
    j2.add(p2);
    const j3 = new THREE.Group();
    j3.position.y = seg2;
    p2.add(j3);
    const p3 = mkSeg(seg3, rBase * 0.76, rBase * 0.62);
    j3.add(p3);
    return { base, j2, j3 };
  }

  /* Organic Human 3D Surgical-Gloved Hand (Warm Ivory Latex Sheen + Sculpted Metacarpal Arch!)
   * Local origin (0,0,0) = Wrist Joint Center; Forearm extends +X; Hand/Fingers extend -X. */
  function buildAnatomicalHand(THREE, isInternal) {
    const grp = new THREE.Group();

    // Warm ivory-latex surgical glove material (subtle skin warmth showing through like reference GIF!)
    const gloveMat = new THREE.MeshStandardMaterial({
      color: isInternal ? 0xe7dcd4 : 0xebe1d9,
      roughness: 0.36,
      metalness: 0.03
    });
    const armSkinMat = new THREE.MeshStandardMaterial({
      color: 0xc98b6d,
      roughness: 0.56,
      metalness: 0.02
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: 0xf4ece6,
      roughness: 0.32,
      metalness: 0.04
    });

    // Smooth tapered bare forearm (x = +0.74 .. +1.98)
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.136, 0.184, 1.28, 24), armSkinMat);
    forearm.rotation.z = Math.PI / 2;
    forearm.position.set(1.36, 0, 0);
    forearm.castShadow = true;
    grp.add(forearm);

    // Form-fitting surgical latex glove sleeve (x = 0.00 .. +0.75) + crisp rolled cuff bead
    const gloveArm = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.138, 0.76, 24), gloveMat);
    gloveArm.rotation.z = Math.PI / 2;
    gloveArm.position.set(0.38, 0, 0);
    gloveArm.castShadow = true;
    grp.add(gloveArm);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.138, 0.010, 10, 26), cuffMat);
    cuff.rotation.y = Math.PI / 2;
    cuff.position.set(0.75, 0, 0);
    grp.add(cuff);

    // Articulated Wrist Pivot at (0, 0, 0)
    const wrist = new THREE.Group();
    grp.add(wrist);

    // Rounded carpal wrist transition
    const carpus = new THREE.Mesh(new THREE.SphereGeometry(0.096, 18, 14), gloveMat);
    carpus.scale.set(1.10, 0.74, 1.05);
    wrist.add(carpus);

    // Sculpted 4-Ray Metacarpal Palm (natural dorsal arch on top + hollow palmar concavity underneath!)
    const fSpecs = [
      // [s1,    s2,    s3,    rBase, zOff,   mcpX,  mcpY]
      [0.138, 0.094, 0.068, 0.032,  0.074, -0.255, 0.012], // Index (closest to viewer in sagittal view!)
      [0.150, 0.102, 0.072, 0.034,  0.025, -0.268, 0.016], // Middle
      [0.140, 0.094, 0.068, 0.032, -0.025, -0.258, 0.013], // Ring
      [0.114, 0.078, 0.058, 0.028, -0.072, -0.238, 0.006]  // Pinky
    ];

    // Smooth dorsal-palmar bridge & metacarpal rays
    const palmBridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.115, 10, 16), gloveMat);
    palmBridge.rotation.x = Math.PI / 2;
    palmBridge.position.set(-0.14, 0.008, 0.002);
    palmBridge.scale.set(1.95, 1.0, 0.76);
    palmBridge.castShadow = true;
    wrist.add(palmBridge);

    // Soft muscular thenar eminence at radial thumb base
    const thenar = new THREE.Mesh(new THREE.SphereGeometry(0.056, 16, 12), gloveMat);
    thenar.position.set(-0.105, -0.026, 0.062);
    thenar.scale.set(1.48, 0.84, 0.88);
    wrist.add(thenar);

    const fingers = [];
    for (const [s1, s2, s3, r, zOff, mx, my] of fSpecs) {
      // Individual metacarpal bone ray from carpus to MCP knuckle
      const rayLen = Math.hypot(mx, my);
      const ray = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.04, r * 1.18, rayLen, 14), gloveMat);
      ray.position.set(mx * 0.5, my * 0.5 + 0.006, zOff * 0.88);
      ray.rotation.z = Math.PI / 2 - Math.atan2(my, -mx);
      ray.castShadow = true;
      wrist.add(ray);

      const f = buildSmoothFinger(THREE, gloveMat, s1, s2, s3, r);
      f.base.position.set(mx, my, zOff);
      f.base.rotation.z = Math.PI / 2;
      wrist.add(f.base);
      fingers.push(f);
    }

    // Anatomical Radial Thumb (arises from radial-palmar CMC joint and curls naturally beside the index finger!)
    const thumb = buildSmoothFinger(THREE, gloveMat, 0.118, 0.088, 0.064, 0.034);
    thumb.base.position.set(-0.088, -0.028, 0.082);
    thumb.base.rotation.set(0.10, -0.15, Math.PI * 0.58);
    wrist.add(thumb.base);

    return { grp, wrist, fingers, thumb };
  }

  /* ==========================================================================
   * Precision Coupled Sagittal Anatomy (Maternal Abdomen + Snug Vaginal Sleeve
   * + Hollow Postpartum Uterus & Open Cervical Os)
   * ========================================================================== */

  /* 1. Maternal Abdomen & Pelvis Cutaway:
   *    - Top abdominal dome curves COMPLETELY OVER the entire uterine fundus
   *      (0.32+ clearance so uterus NEVER pokes out of the abdomen!).
   *    - Right pelvic face carves inward along the exact outer contour of the
   *      angled (-15°) vaginal canal so the vaginal mucosa sits 100% flush! */
  function createMaternalBodyGeo(THREE, canalOpen, fornixTent, abdIndent) {
    const s = new THREE.Shape();
    s.moveTo(-2.18, -1.16);
    s.lineTo(-2.18,  0.92);

    // Smooth domed maternal abdominal wall enclosing the entire uterine fundus!
    s.bezierCurveTo(
      -1.56, 1.06 - abdIndent * 0.12,
      -0.94, 1.04 - abdIndent * 0.22,
      -0.32, 0.86 - abdIndent * 0.18
    );
    // Suprapubic slope & rounded mons pubis down to UPPER VAGINAL INTROITUS (0.58, -0.22)
    s.bezierCurveTo(0.24, 0.68 - abdIndent * 0.06, 0.60, 0.26, 0.58, -0.22 + canalOpen * 0.02);

    // SMOOTH SLOPED ANTERIOR VAGINAL ROOF -> ANTERIOR FORNIX (hugs sloped dorsum of wrist & fist, NO boxy corner!)
    const fx = -0.10 - fornixTent * 0.06;
    const fy = -0.46 + fornixTent * 0.09;
    s.bezierCurveTo(
      0.34, -0.27 + canalOpen * 0.02,
      0.08, -0.35 + fornixTent * 0.08,
      fx,   fy
    );
    // Smooth curve around anterior/posterior cervix seat down to POSTERIOR VAGINAL FLOOR
    s.bezierCurveTo(
      -0.25, -0.58,
      -0.28, -0.80,
      -0.14, -0.81
    );
    // Run up-right along posterior vaginal floor to LOWER VAGINAL INTROITUS (0.56, -0.62)
    s.bezierCurveTo(
      0.08, -0.77 - canalOpen * 0.03,
      0.34, -0.69 - canalOpen * 0.03,
      0.56, -0.62 - canalOpen * 0.03
    );

    // Vertical perineal & lower gluteal contour matching reference GIF right edge!
    s.bezierCurveTo(0.57, -0.92, 0.48, -1.14, -0.35, -1.16);
    s.closePath();

    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.78,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.045,
      bevelSegments: 7,
      curveSegments: 26
    });
    geo.translate(0, 0, -0.83);
    return geo;
  }

  /* 2. Snug Anatomical Salmon-Pink Vaginal Mucosal Lining & Concave Vaginal Lumen:
   *    - Smooth diagonal curve hugging the dorsum of the wrist & knuckles right into the anterior cervix! */
  function createVaginaWallGeo(THREE, canalOpen, fornixTent) {
    const fx = -0.09 - fornixTent * 0.06;
    const fy = -0.47 + fornixTent * 0.09;

    // A. Smooth Curved Anterior Vaginal Mucosal Wall + Anterior Fornix Arch (NO sharp 90-degree corner!)
    const ant = new THREE.Shape();
    ant.moveTo(0.58, -0.22 + canalOpen * 0.02);
    ant.bezierCurveTo(
      0.34, -0.27 + canalOpen * 0.02,
      0.08, -0.34 + fornixTent * 0.08,
      fx,   fy + 0.02
    );
    ant.quadraticCurveTo(
      fx - 0.08, fy - 0.06,
      -0.14 - fornixTent * 0.05, -0.60 + fornixTent * 0.06
    );
    // Inner mucosal surface hugging dorsum of hand back out to upper introitus
    ant.lineTo(-0.10 - fornixTent * 0.05, -0.61 + fornixTent * 0.06);
    ant.quadraticCurveTo(
      fx - 0.03, fy - 0.07,
      fx + 0.04, fy - 0.02
    );
    ant.bezierCurveTo(
      0.10, -0.38 + fornixTent * 0.08,
      0.34, -0.31 + canalOpen * 0.02,
      0.57, -0.26 + canalOpen * 0.02
    );
    ant.closePath();

    const antGeo = new THREE.ExtrudeGeometry(ant, {
      depth: 0.33, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.012, bevelSegments: 4, curveSegments: 26
    });
    antGeo.translate(0, 0, -0.31);

    // B. Snug Posterior Vaginal Mucosal Wall + Posterior Fornix
    const post = new THREE.Shape();
    post.moveTo(-0.19, -0.74);
    post.bezierCurveTo(0.05, -0.72 - canalOpen * 0.03, 0.33, -0.64 - canalOpen * 0.03, 0.56, -0.58 - canalOpen * 0.03);
    post.lineTo(0.56, -0.62 - canalOpen * 0.03);
    post.bezierCurveTo(0.33, -0.68 - canalOpen * 0.03, 0.05, -0.77 - canalOpen * 0.03, -0.21, -0.79);
    post.closePath();

    const postGeo = new THREE.ExtrudeGeometry(post, {
      depth: 0.33, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.012, bevelSegments: 4, curveSegments: 26
    });
    postGeo.translate(0, 0, -0.31);

    // C. Recessed Dark-Terracotta Vaginal & Cervical Fornix Lumen Back-Wall
    const lum = new THREE.Shape();
    lum.moveTo(0.57, -0.25 + canalOpen * 0.02);
    lum.bezierCurveTo(0.34, -0.30 + canalOpen * 0.02, 0.08, -0.37 + fornixTent * 0.08, fx - 0.02, fy - 0.02);
    lum.quadraticCurveTo(fx - 0.08, fy - 0.08, -0.15, -0.62);
    lum.lineTo(-0.20, -0.76);
    lum.bezierCurveTo(0.05, -0.74 - canalOpen * 0.03, 0.33, -0.66 - canalOpen * 0.03, 0.56, -0.60 - canalOpen * 0.03);
    lum.closePath();

    const lumGeo = new THREE.ExtrudeGeometry(lum, { depth: 0.09, bevelEnabled: false, curveSegments: 24 });
    lumGeo.translate(0, 0, -0.37);

    return { antGeo, postGeo, lumGeo };
  }

  /* 3. Dynamic Hollow Postpartum Uterus + Cervix (100% Enclosed Inside Maternal Abdomen!):
   *    - Runs diagonally (~44°) from cervix (-0.16, -0.68) up-left to broad pear fundus (-1.18, +0.46).
   *    - Lower anterior uterine wall indents inward-left right where the internal fist tents the anterior fornix!
   *    - Upper fundal/posterior wall indents downward-right beneath the external abdominal hand!
   *    - Hollow inner endometrial cavity tapers into an open cervical canal & visibly coapts/closes under KBI! */
  function createDynamicUterusGeo(THREE, squeeze, boggy) {
    const exp = boggy * 0.07 * (1 - squeeze * 0.75);
    const antPush  = squeeze * 0.17; // Pushed up-left by internal fist in anterior fornix
    const postPush = squeeze * 0.15; // Pushed down-right by external hand on abdominal fundus
    const cavClose = squeeze * 0.76; // Coapts inner hollow endometrial cavity

    const ut = new THREE.Shape();
    // Start at Anterior Cervical Lip (-0.12, -0.59) — joins anterior vaginal fornix seamlessly!
    ut.moveTo(-0.12 - antPush * 0.24, -0.59 + antPush * 0.28);

    // Lower & Mid Anterior Uterine Wall (indented directly by the curled fist in the anterior fornix!)
    ut.bezierCurveTo(
      -0.20 - antPush * 0.95, -0.24 + antPush * 0.24,
      -0.48 - antPush * 0.45 + exp, 0.34 - postPush * 0.26 + exp,
      -0.98 + postPush * 0.18, 0.56 - postPush * 0.34 + exp
    );
    // Broad Rounded Pear-Shaped Fundus Dome (stays well below y = 0.85 abdominal skin!)
    ut.bezierCurveTo(
      -1.28 + postPush * 0.22 - exp, 0.56 - postPush * 0.34 + exp,
      -1.42 + postPush * 0.26 - exp, 0.24 - postPush * 0.22,
      -1.22 + postPush * 0.30, -0.10 - postPush * 0.12
    );
    // Posterior Uterine Wall sloping smoothly down to Posterior Cervical Lip (-0.20, -0.77)
    ut.bezierCurveTo(
      -0.94 + postPush * 0.24, -0.46,
      -0.52, -0.72,
      -0.20, -0.77
    );

    // Open Cervical Canal Posterior Lip -> Inner Endometrial Cavity Posterior Wall
    ut.lineTo(-0.18, -0.70);
    ut.bezierCurveTo(
      -0.50 + cavClose * 0.06, -0.54 + cavClose * 0.10,
      -0.90 + cavClose * 0.14, -0.22 + cavClose * 0.14,
      -1.08 + postPush * 0.22 + cavClose * 0.10, 0.12 - postPush * 0.16
    );
    // Inner Fundal Cavity Arch
    ut.bezierCurveTo(
      -1.18 + postPush * 0.22 + cavClose * 0.12, 0.34 - postPush * 0.26,
      -1.02 + postPush * 0.18, 0.38 - postPush * 0.28 - cavClose * 0.08,
      -0.82 - antPush * 0.22, 0.24 - postPush * 0.22 - cavClose * 0.10
    );
    // Inner Endometrial Cavity Anterior Wall tapering down to Anterior Cervical Canal (-0.14, -0.64)
    ut.bezierCurveTo(
      -0.54 - antPush * 0.55, -0.02 - cavClose * 0.10,
      -0.30 - antPush * 0.65, -0.34 - cavClose * 0.04,
      -0.14 - antPush * 0.22, -0.64 + antPush * 0.26
    );
    ut.closePath();

    const wallGeo = new THREE.ExtrudeGeometry(ut, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.036,
      bevelSize: 0.026,
      bevelSegments: 7,
      curveSegments: 28
    });
    wallGeo.translate(0, 0, -0.31);

    // Deep warm crimson-terracotta 3D concave inner cavity back-wall (matches hollow uterus shading in reference GIF!)
    const back = new THREE.Shape();
    back.moveTo(-0.14, -0.63);
    back.bezierCurveTo(-0.36, -0.18, -0.70, 0.38, -1.04, 0.38 - postPush * 0.26);
    back.bezierCurveTo(-1.22, 0.32 - postPush * 0.22, -1.18, 0.00, -0.94, -0.30);
    back.bezierCurveTo(-0.64, -0.58, -0.36, -0.70, -0.18, -0.72);
    back.closePath();
    const cavBackGeo = new THREE.ExtrudeGeometry(back, { depth: 0.09, bevelEnabled: false, curveSegments: 22 });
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
    scene.background = new THREE.Color(0x0f2133);

    camera = new THREE.PerspectiveCamera(31, 16 / 10, 0.1, 30);

    // Soft warm anatomical studio lighting (eliminates harsh shadows, highlights cavity depth & smooth knuckles!)
    scene.add(new THREE.HemisphereLight(0xf6f9ff, 0x465d78, 1.32));
    const key = new THREE.DirectionalLight(0xfff6ed, 1.12);
    key.position.set(2.0, 3.6, 4.6);
    key.castShadow = true;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffdfd0, 0.38);
    fill.position.set(-2.4, -1.2, 3.2);
    scene.add(fill);

    const root = new THREE.Group();
    root.position.set(0.10, 0.04, 0);
    scene.add(root);

    /* Warm Clinical Sagittal Palette (Matched to Reference Medical Animation!) */
    const skinOuterMat = new THREE.MeshStandardMaterial({ color: 0xcf9174, roughness: 0.58 });
    const skinCutMat   = new THREE.MeshStandardMaterial({ color: 0xdc9f82, roughness: 0.64 });
    const myoTex       = createMyometriumTex(THREE);
    const myoMat       = new THREE.MeshStandardMaterial({ map: myoTex, color: 0xf5ad96, roughness: 0.44 });
    const mucosaMat    = new THREE.MeshStandardMaterial({ color: 0xf7b9a4, roughness: 0.40 });
    const lumenMat     = new THREE.MeshStandardMaterial({ color: 0x9c3223, roughness: 0.42 });
    const cleftMat     = new THREE.MeshStandardMaterial({ color: 0x9e3829, roughness: 0.50 });

    // 1. Far-side Elevated Right Lithotomy Thigh rising smoothly behind maternal abdomen
    const thighMat = new THREE.MeshStandardMaterial({ color: 0xc48468, roughness: 0.60 });
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 1.85, 14, 24), thighMat);
    thigh.position.set(1.02, 0.36, -0.80);
    thigh.rotation.set(0.14, 0.08, -0.94);
    root.add(thigh);

    // 2. Dynamic Maternal Abdomen & Pelvis Cutaway (completely enclosing uterus + open vaginal canal!)
    const bodyMesh = new THREE.Mesh(createMaternalBodyGeo(THREE, 0, 0, 0), [skinCutMat, skinOuterMat]);
    bodyMesh.receiveShadow = true;
    root.add(bodyMesh);

    // Vertical dark-terracotta vulvar/perineal cleft shading recessed cleanly below posterior introitus (matches reference GIF!)
    const vulvarCleft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.42), cleftMat);
    vulvarCleft.position.set(0.54, -0.85, -0.36);
    root.add(vulvarCleft);

    // 3. Snug Salmon-Pink Vaginal Mucosal Walls + 3D Concave Lumen (clean sagittal cut — NO rubber O-ring collar!)
    const vg0 = createVaginaWallGeo(THREE, 0, 0);
    const vagAntMesh  = new THREE.Mesh(vg0.antGeo, mucosaMat);
    const vagPostMesh = new THREE.Mesh(vg0.postGeo, mucosaMat);
    const vagLumMesh  = new THREE.Mesh(vg0.lumGeo, lumenMat);
    root.add(vagLumMesh, vagAntMesh, vagPostMesh);

    // 4. Dynamic Hollow Postpartum Uterus + Endometrial Cavity + Retained Tissue (Kasus 01)
    const ut0 = createDynamicUterusGeo(THREE, 0, 0.7);
    const utWallMesh = new THREE.Mesh(ut0.wallGeo, myoMat);
    utWallMesh.castShadow = true;
    const utCavMesh  = new THREE.Mesh(ut0.cavBackGeo, lumenMat);
    root.add(utCavMesh, utWallMesh);

    const tissue = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.105, 2),
      new THREE.MeshStandardMaterial({ color: 0x5c0d14, roughness: 0.36 })
    );
    tissue.position.set(-0.88, 0.12, -0.14);
    tissue.scale.set(1.22, 0.92, 0.62);
    root.add(tissue);

    // 5. Subtle Translucent Retropubic Urinary Bladder (tucked neatly inside anterior pelvic tissue)
    const bladderMat = new THREE.MeshStandardMaterial({
      color: 0xffbd4a, transparent: true, opacity: 0.28, roughness: 0.32
    });
    const bladder = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), bladderMat);
    bladder.position.set(0.26, 0.02, -0.24);
    bladder.scale.set(1.20, 0.72, 0.60);
    root.add(bladder);

    // 6. Full-Sized Organic Human 3D Surgical-Gloved Hands (External Fundal Hand + Internal Vaginal Hand)
    const extHand = buildAnatomicalHand(THREE, false);
    extHand.grp.scale.setScalar(1.18);
    extHand.grp.position.set(-0.48, 1.08, -0.04);
    root.add(extHand.grp);

    const intHand = buildAnatomicalHand(THREE, true);
    intHand.grp.scale.setScalar(1.22);
    intHand.grp.position.set(1.14, -0.22, -0.04);
    root.add(intHand.grp);

    // 7. Compact Force Vector Indicators (subtle & non-obstructive)
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0x46dc8e, transparent: true, opacity: 0.88 });
    const mkArrow = () => {
      const g = new THREE.Group();
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 12), arrowMat);
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.040, 0.088, 14), arrowMat);
      c.position.y = 0.11;
      g.add(s, c);
      return g;
    };
    const arrExt = mkArrow();
    arrExt.position.set(-0.92, 1.14, 0.16);
    arrExt.rotation.z = Math.PI - 0.34;
    root.add(arrExt);

    const arrInt = mkArrow();
    arrInt.position.set(-0.02, -0.24, 0.16);
    arrInt.rotation.z = 0.56;
    root.add(arrInt);

    // 8. Active Crimson Blood Trickle from External Os -> Posterior Vaginal Floor -> Perineum
    const bloodMat = new THREE.MeshStandardMaterial({ color: 0xb01620, roughness: 0.20 });
    const vagPool = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.58, 8, 12), bloodMat);
    vagPool.position.set(0.19, -0.68, -0.10);
    vagPool.rotation.z = -1.34;
    root.add(vagPool);

    const drops = [];
    for (let i = 0; i < 4; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 8), bloodMat);
      d.position.set(0.57, -0.64 - i * 0.12, -0.04);
      root.add(d);
      drops.push(d);
    }

    return {
      bodyMesh, vagAntMesh, vagPostMesh, vagLumMesh,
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

    // Smooth orbit camera
    cam.theta  += (cam.goalTheta  - cam.theta)  * ease;
    cam.phi    += (cam.goalPhi    - cam.phi)    * ease;
    cam.radius += (cam.goalRadius - cam.radius) * ease;
    camera.position.set(
      cam.radius * Math.sin(cam.phi) * Math.sin(cam.theta),
      cam.radius * Math.cos(cam.phi),
      cam.radius * Math.sin(cam.phi) * Math.cos(cam.theta)
    );
    camera.lookAt(-0.18, -0.06, -0.10);

    /* 3-Stage Smooth Insertion & Anterior Fornix Fist Choreography */
    if (S.kbiOn) {
      insertProg = Math.min(1, insertProg + dt * 0.85);
    } else {
      insertProg = Math.max(0, insertProg - dt * 1.30);
    }

    const slidePhase  = clamp(insertProg / 0.54, 0, 1);
    const fistPhase   = clamp((insertProg - 0.42) / 0.58, 0, 1);
    const smoothSlide = slidePhase * slidePhase * (3 - 2 * slidePhase);
    const smoothFist  = fistPhase * fistPhase * (3 - 2 * fistPhase);

    const pFactor = clamp((kbiPressure - 40) / 110, 0.20, 1);
    const comp    = smoothFist * pFactor;
    const sqPulse = (S.kbiOn && fistPhase > 0.82) ? Math.sin(clockT * 4.0) * 0.012 * comp : 0;
    const breathe = Math.sin(clockT * 2.0) * 0.006;

    /* 1. Internal Vaginal Hand Kinematics (Full-Sized 1.22x Hand Snug in Anterior Fornix!):
     *    - Starts at wrist (1.16, -0.22) tilted +14° downward-left so tapered obstetric cone
     *      points directly into the open vaginal introitus at (0.57, -0.40)!
     *    - Glides smoothly down-left along the -14° vaginal axis into the canal!
     *    - Curls into a rounded C-curve fist & presses snugly into the Anterior Fornix (0.21, -0.44),
     *      hugging the anterior vaginal mucosa right against the lower anterior uterine wall! */
    const intX   = 1.16 - smoothSlide * 0.77 - comp * 0.13;
    const intY   = -0.22 - smoothSlide * 0.24 + comp * 0.04 + sqPulse * 0.8;
    const intRot = 0.23 - smoothFist * 0.06 - comp * 0.02;
    refs.intHand.grp.position.set(intX, intY, -0.04);
    refs.intHand.grp.rotation.z = intRot;

    // Natural C-curve fist flexion (proximal ~136°, middle +76°, distal +74° -> rounded knuckles, zero boxy block!)
    const fCurl = smoothFist * (0.86 + pFactor * 0.14);
    refs.intHand.fingers.forEach((f, idx) => {
      const coneConverge = (1 - smoothFist) * (1.5 - idx) * 0.055;
      f.base.rotation.y = coneConverge;
      f.base.rotation.z = Math.PI * 0.54 + fCurl * 0.72;
      f.j2.rotation.z   = 0.16 + fCurl * 1.18;
      f.j3.rotation.z   = 0.12 + fCurl * 1.14;
    });
    // Radial Thumb: tucks cleanly alongside index cone during entry, then rests snugly against curled index finger!
    refs.intHand.thumb.base.rotation.set(
      0.10 + smoothFist * 0.04,
      -0.16 + smoothFist * 0.05,
      Math.PI * 0.55 + smoothFist * 0.09
    );
    refs.intHand.thumb.j2.rotation.z = 0.18 + fCurl * 0.42;
    refs.intHand.thumb.j3.rotation.z = 0.12 + fCurl * 0.38;

    /* 2. External Abdominal Hand Kinematics (Draped Smoothly Over the Uterine Fundus Dome!):
     *    - Rests flush ON TOP of the abdominal dome above the fundus (never clips into uterus!).
     *    - Indents the abdominal wall & fundus smoothly downward during bimanual squeeze! */
    const extX = -0.50 - comp * 0.06;
    const extY = 1.04 - comp * 0.17 - sqPulse + breathe * (1 - comp);
    refs.extHand.grp.position.set(extX, extY, -0.04);
    refs.extHand.grp.rotation.z = 0.04 + comp * 0.05;
    refs.extHand.wrist.rotation.z = 0.08 + comp * 0.06;
    refs.extHand.fingers.forEach(f => {
      const ec = 0.08 + comp * 0.10;
      f.base.rotation.z = Math.PI * 0.50 + ec * 0.32;
      f.j2.rotation.z   = ec * 0.42;
      f.j3.rotation.z   = ec * 0.34;
    });
    refs.extHand.thumb.base.rotation.set(0.08, -0.14, Math.PI * 0.52);
    refs.extHand.thumb.j2.rotation.z = 0.18;
    refs.extHand.thumb.j3.rotation.z = 0.12;

    /* 3. Coupled Sagittal Anatomy Morphing (Snug Vaginal Sleeve + Fornix Tenting + Uterine Cavity Coaptation) */
    const T = S.tone;
    const boggy      = 1 - T;
    const canalOpen  = smoothSlide;
    const fornixTent = comp + sqPulse * 1.4;
    const abdIndent  = comp + sqPulse * 1.2;
    const utSqueeze  = comp + sqPulse * 1.4;

    const mKey = `${Math.round(canalOpen * 40)}|${Math.round(fornixTent * 45)}|${Math.round(abdIndent * 45)}|${Math.round(boggy * 25)}`;
    if (mKey !== refs.lastMorphKey) {
      refs.lastMorphKey = mKey;

      refs.bodyMesh.geometry.dispose();
      refs.bodyMesh.geometry = createMaternalBodyGeo(THREE, canalOpen, fornixTent, abdIndent);

      const vg = createVaginaWallGeo(THREE, canalOpen, fornixTent);
      refs.vagAntMesh.geometry.dispose();  refs.vagAntMesh.geometry  = vg.antGeo;
      refs.vagPostMesh.geometry.dispose(); refs.vagPostMesh.geometry = vg.postGeo;
      refs.vagLumMesh.geometry.dispose();  refs.vagLumMesh.geometry  = vg.lumGeo;

      const ug = createDynamicUterusGeo(THREE, utSqueeze, boggy);
      refs.utWallMesh.geometry.dispose(); refs.utWallMesh.geometry = ug.wallGeo;
      refs.utCavMesh.geometry.dispose();  refs.utCavMesh.geometry  = ug.cavBackGeo;
    }

    const utTint = T >= 0.8 ? 0xffcfc0 : T >= 0.5 ? 0xf9baa6 : 0xf4a892;
    refs.myoMat.color.lerp(new THREE.Color(utTint), ease);

    // 4. Retained Tissue (Kasus 01) & Subtle Retropubic Bladder
    refs.tissue.visible = !!(S.c.dx.tissue && !S.evac);
    if (refs.tissue.visible) {
      refs.tissue.position.set(-0.88 + utSqueeze * 0.08, 0.10 - utSqueeze * 0.06, -0.14);
      refs.tissue.rotation.z = clockT * 0.45;
    }

    const fullBladder = S.did.foley === undefined;
    const bt = fullBladder ? 1.0 : 0.35;
    refs.bladder.scale.x += (bt * 1.15 - refs.bladder.scale.x) * ease;
    refs.bladder.scale.y += (bt * 0.70 - refs.bladder.scale.y) * ease;
    refs.bladder.scale.z += (bt * 0.58 - refs.bladder.scale.z) * ease;
    refs.bladder.position.y = 0.02 + fornixTent * 0.05;
    refs.bladderMat.color.lerp(new THREE.Color(fullBladder ? 0xffbd4a : 0x46dc8e), ease);

    // 5. Force Vector Indicators
    const showArr = S.kbiOn && fistPhase > 0.55;
    refs.arrExt.visible = showArr;
    refs.arrInt.visible = showArr;
    if (showArr) {
      const col = (kbiPressure >= 100 && kbiPressure <= 125) ? 0x46dc8e : kbiPressure > 135 ? 0xff646c : 0xffbd4a;
      refs.arrowMat.color.setHex(col);
      const bob = Math.sin(clockT * 5) * 0.028;
      refs.arrExt.position.y = 1.12 - comp * 0.14 - bob;
      refs.arrInt.position.y = -0.24 + comp * 0.08 + bob;
    }

    // 6. Active Blood Trickle Along Posterior Vagina & Perineum
    const bleeding = !OBSIM.api.controlled();
    refs.vagPool.visible = bleeding;
    const flowFactor = clamp(S.rate / Math.max(10, S.c.rate), 0.15, 1.15);
    refs.vagPool.scale.set(flowFactor, 1, flowFactor);
    refs.drops.forEach((d, i) => {
      d.visible = bleeding;
      if (bleeding) {
        const p = (clockT * (1.1 + flowFactor * 1.4) + i * 0.25) % 1;
        d.position.y = -0.62 - p * 0.42;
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

      insertProg = OBSIM.S && OBSIM.S.kbiOn ? 0.18 : 0;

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
          insertProg = 0;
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
