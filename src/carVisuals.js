/**
 * APEX FORMULA GP — 3D Formula 1 Car Exterior Builder & 1st-Person Open-Wheel Cockpit Rig
 * Exterior: 18-inch exposed open wheels with compound sidewalls & aero covers, carbon
 *           double-wishbones + pushrods, Venturi floor/diffuser, tapered livery needle nose,
 *           3-element front wing, sculpted sidepods, airbox + T-Cam (black/yellow by driver),
 *           shark fin, 3D driver helmet, Titanium Halo, swan-neck DRS rear wing & rain light.
 * Cockpit:  Centered F1 driver POV with visible front wing/nose cone, steering & spinning
 *           front open wheels + wishbones, Halo + mirrors, carbon butterfly wheel with live
 *           15-LED shift strip + LCD telemetry, right-cowl 2D GPS track map, and visor tear-off.
 */
(function () {
  const G = (window.GroupBRally = window.GroupBRally || {});

  function createCompoundTireTexture(sidewallColor) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#15181e';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle slick rubber sheen & center mould seam
    ctx.fillStyle = '#1c2028';
    ctx.fillRect(24, 0, 208, 256);
    ctx.fillStyle = '#0d1014';
    ctx.fillRect(126, 0, 4, 256);

    // Painted outer & inner compound sidewall accent bands
    ctx.fillStyle = sidewallColor || '#ef4444';
    ctx.fillRect(6, 0, 14, 256);
    ctx.fillRect(236, 0, 14, 256);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createF1WheelAssembly(radius, width, sidewallColor, isRight, isCockpit) {
    const steerGroup = new THREE.Group();
    const spinGroup = new THREE.Group();

    const segs = isCockpit ? 28 : 24;
    const rubberTex = createCompoundTireTexture(sidewallColor);
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e24,
      map: rubberTex,
      roughness: 0.72,
      metalness: 0.08
    });
    const aeroCoverMat = new THREE.MeshStandardMaterial({
      color: 0x14171d,
      roughness: 0.36,
      metalness: 0.65
    });
    const compoundRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(sidewallColor || '#ef4444')
    });
    const nutColor = isRight ? 0x0284c7 : 0xef4444; // FIA LH=red / RH=blue center-lock nuts
    const nutMat = new THREE.MeshStandardMaterial({
      color: nutColor,
      roughness: 0.25,
      metalness: 0.85
    });

    // Main slick cylinder (CylinderGeometry rotated Z 90 deg)
    const tireGeo = new THREE.CylinderGeometry(radius, radius, width, segs, 1, false);
    tireGeo.rotateZ(Math.PI / 2);
    const tireMesh = new THREE.Mesh(tireGeo, tireMat);
    tireMesh.castShadow = !isCockpit;
    tireMesh.receiveShadow = true;
    spinGroup.add(tireMesh);

    // 18-inch recessed aero wheel cover & crisp colored compound ring on outer face
    const sideSign = isRight ? 1 : -1;
    const faceX = sideSign * (width * 0.5 + 0.004);
    const rimRadius = radius * 0.64;

    const coverMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(rimRadius, rimRadius, 0.015, segs),
      aeroCoverMat
    );
    coverMesh.rotation.z = Math.PI / 2;
    coverMesh.position.x = sideSign * (width * 0.49);
    spinGroup.add(coverMesh);

    // Compound sidewall neon/painted stripe ring visible when wheel spins
    const ringGeo = new THREE.RingGeometry(rimRadius * 1.03, rimRadius * 1.21, segs);
    const outerRing = new THREE.Mesh(ringGeo, compoundRingMat);
    outerRing.rotation.y = isRight ? Math.PI / 2 : -Math.PI / 2;
    outerRing.position.x = faceX;
    spinGroup.add(outerRing);

    // Aero cover directional ribs so wheel spin is unmistakably visible
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x2f3744, roughness: 0.4, metalness: 0.7 });
    for (let s = 0; s < 5; s++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.016, rimRadius * 0.88, 0.022), ribMat);
      rib.position.x = sideSign * (width * 0.502);
      const ang = (s / 5) * Math.PI * 2;
      rib.position.y = Math.cos(ang) * rimRadius * 0.46;
      rib.position.z = Math.sin(ang) * rimRadius * 0.46;
      rib.rotation.x = ang;
      spinGroup.add(rib);
    }

    // Center-lock axle nut
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.036, 12), nutMat);
    nut.rotation.z = Math.PI / 2;
    nut.position.x = sideSign * (width * 0.508);
    spinGroup.add(nut);

    // Brake duct shroud & carbon wheel wake deflector on inner shoulder (stationary with steerGroup)
    const ductMat = new THREE.MeshStandardMaterial({ color: 0x0f1218, roughness: 0.5, metalness: 0.35 });
    const innerX = -sideSign * (width * 0.51);
    const brakeScoop = new THREE.Mesh(new THREE.BoxGeometry(0.05, radius * 0.92, radius * 0.66), ductMat);
    brakeScoop.position.set(innerX, 0.01, 0.02);
    steerGroup.add(brakeScoop);

    steerGroup.add(spinGroup);
    return { steerGroup, spinGroup };
  }

  function createSuspensionArm(x1, y1, z1, x2, y2, z2, mat, thickness) {
    const p1 = new THREE.Vector3(x1, y1, z1);
    const p2 = new THREE.Vector3(x2, y2, z2);
    const dir = new THREE.Vector3().subVectors(p2, p1);
    const len = dir.length();
    const arm = new THREE.Mesh(new THREE.BoxGeometry(thickness, thickness * 0.55, len), mat);
    arm.position.copy(p1).addScaledVector(dir, 0.5);
    arm.lookAt(p2);
    return arm;
  }

  // ── 1. 3D FORMULA 1 EXTERIOR CAR (GLB + TEAM LIVERIES) ────────────────────────────
  G.createExteriorCar = function (carDef, tyreDef, opts) {
    opts = opts || {};
    if (G.CAR_GLB_TEMPLATE && G.instantiateF1CarFromGLB && G.getTeamLiveryMaterialSet) {
      const tpl = G.CAR_GLB_TEMPLATE;
      const isCockpit = !!opts.isCockpit;
      const livery = G.getTeamLiveryMaterialSet(carDef, tyreDef, tpl, isCockpit);
      let cockpitHaloMatte = null;
      if (isCockpit && tpl.baseMaterials && tpl.baseMaterials[1]) {
        cockpitHaloMatte = tpl.baseMaterials[1].clone();
        cockpitHaloMatte.transparent = true;
        cockpitHaloMatte.opacity = 0.42;
      }

      const glbCar = G.instantiateF1CarFromGLB(function (nodeName, _meshName, matIdx, baseMat) {
        if (nodeName.indexOf('Chassis_Monocoque_00') === 0) return livery.noseMat;
        if (nodeName.indexOf('Chassis_Monocoque_01') === 0 || nodeName.indexOf('Chassis_Monocoque_03') === 0) return livery.tubMat;
        if (nodeName.indexOf('Chassis_Monocoque_02') === 0) return livery.engineCoverMat;
        if (nodeName.indexOf('Sidepods_Left_00') === 0 || nodeName.indexOf('Sidepods_Right_00') === 0) return livery.sidepodMat;
        if (nodeName.indexOf('FrontWing_Assembly_00') === 0 || nodeName.indexOf('RearWing_Assembly_00') === 0) return livery.wingMat;
        if (nodeName.indexOf('Halo_Assembly_00') === 0) return livery.haloMat;
        if (isCockpit && cockpitHaloMatte && nodeName.indexOf('Halo_Assembly_01') === 0) return cockpitHaloMatte;
        if (nodeName.indexOf('Mirrors_And_Camera_00') === 0) return livery.mirrorGroupMats;
        if (matIdx === 11) return livery.tireMat;
        if (matIdx === 15) return livery.caliperMat;
        if (matIdx === 10 && baseMat) return baseMat.clone();
        return baseMat;
      }, !!opts.isBot);

      // Add driver 3D helmet inside the open cockpit for exterior & AI bot cars
      if (glbCar && !isCockpit) {
        const driver = G.getActiveDriver ? G.getActiveDriver(carDef) : { helmetColor: '#ef4444', visorColor: '#0f172a' };
        const helmetMat = new THREE.MeshStandardMaterial({
          color: driver.helmetColor || '#ef4444',
          roughness: 0.18,
          metalness: 0.45
        });
        const visorMat = new THREE.MeshStandardMaterial({
          color: driver.visorColor || '#0f172a',
          roughness: 0.08,
          metalness: 0.90
        });
        const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.132, 18, 14), helmetMat);
        helmet.position.set(0, 0.59, 0.02);
        helmet.scale.set(0.92, 0.96, 1.08);
        glbCar.add(helmet);

        const visor = new THREE.Mesh(new THREE.SphereGeometry(0.136, 14, 10, -Math.PI * 0.32, Math.PI * 0.64, 0.28, 0.42), visorMat);
        visor.position.set(0, 0.59, 0.015);
        visor.rotation.y = Math.PI;
        glbCar.add(visor);
      }

      if (glbCar) return glbCar;
    }

    const root = new THREE.Group();
    const wheels = [];
    const driver = G.getActiveDriver ? G.getActiveDriver(carDef) : { helmetColor: '#ef4444', visorColor: '#0f172a', number: '16' };
    const tIdx = carDef.activeDriverIdx || 0;

    const liveryTex = G.createHoodLiveryTexture ? G.createHoodLiveryTexture(carDef) : null;
    const bodyPaintMat = new THREE.MeshStandardMaterial({
      color: carDef.bodyColor || '#dc2626',
      roughness: 0.24,
      metalness: 0.42
    });
    const noseLiveryMat = new THREE.MeshStandardMaterial({
      map: liveryTex || null,
      color: liveryTex ? 0xffffff : carDef.bodyColor || '#dc2626',
      roughness: 0.26,
      metalness: 0.36
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x12151b,
      roughness: 0.44,
      metalness: 0.38
    });
    const accentPrimaryMat = new THREE.MeshStandardMaterial({
      color: carDef.accentPrimary || '#ffffff',
      roughness: 0.28,
      metalness: 0.35
    });
    const accentSecondaryMat = new THREE.MeshStandardMaterial({
      color: carDef.accentSecondary || '#facc15',
      roughness: 0.28,
      metalness: 0.40
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: carDef.cageColor || '#1e293b',
      roughness: 0.26,
      metalness: 0.78
    });

    // 1A. Venturi Underfloor + Edge Wings + Straked Rear Diffuser
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.045, 3.15), carbonMat);
    floor.position.set(0, 0.095, 0.28);
    floor.castShadow = true;
    floor.receiveShadow = true;
    root.add(floor);

    // Side floor edge trims
    for (const s of [-1, 1]) {
      const floorEdge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, 2.35), accentPrimaryMat);
      floorEdge.position.set(s * 0.78, 0.10, 0.25);
      root.add(floorEdge);
    }

    // Venturi tunnel strakes & upward rear diffuser
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.14, 0.62), carbonMat);
    diffuser.position.set(0, 0.15, 1.98);
    diffuser.rotation.x = -0.26;
    root.add(diffuser);
    for (let v = -2; v <= 2; v++) {
      const strake = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.16, 0.56), carbonMat);
      strake.position.set(v * 0.20, 0.16, 1.98);
      root.add(strake);
    }

    // 1B. Monocoque Survival Cell & Tapered Needle Nose Cone
    const cockpitTub = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 1.15), bodyPaintMat);
    cockpitTub.position.set(0, 0.35, -0.18);
    cockpitTub.castShadow = true;
    root.add(cockpitTub);

    // Dark recessed driver cockpit pit
    const cockpitWell = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.78), carbonMat);
    cockpitWell.position.set(0, 0.51, -0.05);
    root.add(cockpitWell);

    // Forward tapered needle nose (from bulkhead z=-0.75 out to z=-2.66)
    const noseMid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.96), noseLiveryMat);
    noseMid.position.set(0, 0.31, -1.22);
    noseMid.rotation.x = 0.065;
    noseMid.castShadow = true;
    root.add(noseMid);

    const noseTip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.13, 0.96), noseLiveryMat);
    noseTip.position.set(0, 0.21, -2.14);
    noseTip.rotation.x = 0.085;
    noseTip.castShadow = true;
    root.add(noseTip);

    // Nose cone bumper cap
    const noseCap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.11, 0.18, 12), carbonMat);
    noseCap.rotation.x = Math.PI / 2;
    noseCap.position.set(0, 0.17, -2.66);
    root.add(noseCap);

    // 1C. 3-Element Front Wing + Curved Endplates
    const fwMain = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.032, 0.34), carbonMat);
    fwMain.position.set(0, 0.115, -2.42);
    fwMain.castShadow = true;
    root.add(fwMain);

    const fwFlap1 = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.025, 0.22), accentPrimaryMat);
    fwFlap1.position.set(0, 0.16, -2.26);
    fwFlap1.rotation.x = 0.18;
    root.add(fwFlap1);

    const fwFlap2 = new THREE.Mesh(new THREE.BoxGeometry(1.80, 0.022, 0.16), bodyPaintMat);
    fwFlap2.position.set(0, 0.205, -2.13);
    fwFlap2.rotation.x = 0.26;
    root.add(fwFlap2);

    for (const s of [-1, 1]) {
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 0.56), bodyPaintMat);
      endplate.position.set(s * 0.99, 0.20, -2.30);
      endplate.castShadow = true;
      root.add(endplate);

      const diveplane = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.022, 0.34), accentSecondaryMat);
      diveplane.position.set(s * 0.96, 0.23, -2.30);
      root.add(diveplane);
    }

    // 1D. Sculpted Sidepods & Undercut Cooling Louvers
    for (const s of [-1, 1]) {
      // Forward undercut intake cheek
      const intakeLip = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.26, 0.24), accentPrimaryMat);
      intakeLip.position.set(s * 0.48, 0.34, -0.52);
      root.add(intakeLip);

      const intakeDark = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), carbonMat);
      intakeDark.position.set(s * 0.48, 0.33, -0.62);
      root.add(intakeDark);

      // Main sculpted downwash sidepod
      const sidepod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 1.38), bodyPaintMat);
      sidepod.position.set(s * 0.48, 0.34, 0.25);
      sidepod.rotation.y = -s * 0.11;
      sidepod.castShadow = true;
      root.add(sidepod);

      // Sidepod top stripe accent
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 1.25), accentSecondaryMat);
      stripe.position.set(s * 0.49, 0.49, 0.22);
      stripe.rotation.y = -s * 0.11;
      root.add(stripe);

      // Wing mirror on cockpit shoulder stalk
      const mirrorStalk = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.024, 0.05), carbonMat);
      mirrorStalk.position.set(s * 0.43, 0.56, -0.56);
      root.add(mirrorStalk);
      const mirrorPod = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.12), accentPrimaryMat);
      mirrorPod.position.set(s * 0.55, 0.59, -0.56);
      root.add(mirrorPod);
    }

    // 1E. Engine Cover, Roll-Hoop Airbox, T-Cam & Dorsal Shark Fin
    const engineCover = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 1.48), bodyPaintMat);
    engineCover.position.set(0, 0.44, 0.92);
    engineCover.castShadow = true;
    root.add(engineCover);

    const gearboxTail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.72), carbonMat);
    gearboxTail.position.set(0, 0.32, 1.82);
    root.add(gearboxTail);

    // Roll-hoop airbox scoop
    const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.62), bodyPaintMat);
    airbox.position.set(0, 0.79, 0.38);
    airbox.castShadow = true;
    root.add(airbox);

    const airboxHole = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.18, 0.06), carbonMat);
    airboxHole.position.set(0, 0.81, 0.06);
    root.add(airboxHole);

    // Slender dorsal shark fin
    const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.32, 0.98), accentPrimaryMat);
    sharkFin.position.set(0, 0.72, 1.05);
    sharkFin.rotation.x = 0.12;
    root.add(sharkFin);

    // Authentic F1 T-Cam: Black for Car #1 (idx 0), Fluorescent Yellow for Car #2 (idx 1)
    const tCamColor = tIdx === 1 ? 0xfacc15 : 0x111827;
    const tCamMat = new THREE.MeshStandardMaterial({ color: tCamColor, roughness: 0.3, metalness: 0.4 });
    const tCamStem = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.06), tCamMat);
    tCamStem.position.set(0, 0.98, 0.26);
    root.add(tCamStem);
    const tCamBar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.05), tCamMat);
    tCamBar.position.set(0, 1.05, 0.26);
    root.add(tCamBar);

    // 1F. 3D Driver Helmet & Curved 3-Point Titanium Halo
    const helmetMat = new THREE.MeshStandardMaterial({
      color: driver.helmetColor || '#ef4444',
      roughness: 0.18,
      metalness: 0.45
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: driver.visorColor || '#0f172a',
      roughness: 0.08,
      metalness: 0.90
    });
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.145, 18, 14), helmetMat);
    helmet.position.set(0, 0.64, -0.02);
    helmet.scale.set(0.92, 0.96, 1.08);
    root.add(helmet);

    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.149, 14, 10, -Math.PI * 0.32, Math.PI * 0.64, 0.28, 0.42), visorMat);
    visor.position.set(0, 0.64, -0.025);
    visor.rotation.y = Math.PI;
    root.add(visor);

    // Signature Titanium Halo: Central forward pillar + swept hoop arms
    const haloCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.34, 10), titaniumMat);
    haloCenter.position.set(0, 0.64, -0.44);
    haloCenter.rotation.x = 0.56;
    root.add(haloCenter);

    for (const s of [-1, 1]) {
      const haloArmF = createSuspensionArm(0, 0.77, -0.34, s * 0.25, 0.77, -0.10, titaniumMat, 0.044);
      root.add(haloArmF);
      const haloArmR = createSuspensionArm(s * 0.25, 0.77, -0.10, s * 0.20, 0.74, 0.20, titaniumMat, 0.044);
      root.add(haloArmR);
    }

    // 1G. Dual Swan-Neck Pylon Rear Wing + Hinged DRS Flap + Flashing Rain/ERS Light
    for (const s of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.50, 0.16), carbonMat);
      pylon.position.set(s * 0.13, 0.60, 2.02);
      pylon.rotation.x = -0.15;
      root.add(pylon);

      const rearEndplate = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.58, 0.44), bodyPaintMat);
      rearEndplate.position.set(s * 0.52, 0.64, 2.15);
      rearEndplate.castShadow = true;
      root.add(rearEndplate);
    }

    const beamWing = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.035, 0.22), carbonMat);
    beamWing.position.set(0, 0.42, 2.14);
    beamWing.rotation.x = 0.16;
    root.add(beamWing);

    const rwMain = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.04, 0.28), carbonMat);
    rwMain.position.set(0, 0.80, 2.14);
    rwMain.rotation.x = 0.18;
    rwMain.castShadow = true;
    root.add(rwMain);

    const rwDrsFlap = new THREE.Mesh(new THREE.BoxGeometry(1.00, 0.036, 0.22), accentPrimaryMat);
    rwDrsFlap.position.set(0, 0.89, 2.25);
    rwDrsFlap.rotation.x = 0.42;
    root.add(rwDrsFlap);

    // Center FIA flashing rain / ERS recharge red tail light
    const rainLightMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.095, 0.05), rainLightMat);
    rainLight.position.set(0, 0.28, 2.22);
    root.add(rainLight);

    // 1H. 4 Exposed 18-inch Open Wheels + Exposed Double-Wishbone Suspension
    const halfWB = (carDef.wheelbase || 3.40) * 0.5;
    const fRadius = 0.355;
    const rRadius = 0.365;
    const sidewall = tyreDef ? tyreDef.sidewallColor : '#ef4444';

    const wheelSpecs = [
      { x: -0.92, y: fRadius, z: -halfWB, r: fRadius, w: 0.34, right: false, front: true },
      { x: 0.92, y: fRadius, z: -halfWB, r: fRadius, w: 0.34, right: true, front: true },
      { x: -0.94, y: rRadius, z: halfWB, r: rRadius, w: 0.42, right: false, front: false },
      { x: 0.94, y: rRadius, z: halfWB, r: rRadius, w: 0.42, right: true, front: false }
    ];

    wheelSpecs.forEach((ws) => {
      const { steerGroup, spinGroup } = createF1WheelAssembly(ws.r, ws.w, sidewall, ws.right, false);
      steerGroup.position.set(ws.x, ws.y, ws.z);
      root.add(steerGroup);
      wheels.push({ steer: steerGroup, spin: spinGroup, isFront: ws.front, radius: ws.r });

      // Double-wishbone upper + lower carbon A-arms + pushrod
      const sSign = ws.right ? 1 : -1;
      const bodyX = sSign * 0.22;
      const hubX = sSign * (Math.abs(ws.x) - ws.w * 0.52);
      const axZ = ws.z;
      root.add(createSuspensionArm(bodyX, ws.y + 0.09, axZ - 0.18, hubX, ws.y + 0.08, axZ, carbonMat, 0.026));
      root.add(createSuspensionArm(bodyX, ws.y + 0.09, axZ + 0.18, hubX, ws.y + 0.08, axZ, carbonMat, 0.026));
      root.add(createSuspensionArm(bodyX, ws.y - 0.12, axZ - 0.14, hubX, ws.y - 0.10, axZ, carbonMat, 0.026));
      root.add(createSuspensionArm(bodyX, ws.y - 0.12, axZ + 0.14, hubX, ws.y - 0.10, axZ, carbonMat, 0.026));
      // Pushrod / pullrod diagonal strut
      root.add(createSuspensionArm(bodyX, ws.y + (ws.front ? 0.15 : -0.14), axZ, hubX, ws.y + (ws.front ? -0.06 : 0.08), axZ, titaniumMat, 0.022));
    });

    root.userData.wheels = wheels;
    root.userData.drsFlap = rwDrsFlap;
    root.userData.rainLightMat = rainLightMat;
    return root;
  };

  // ── 2. 1ST-PERSON F1 OPEN-WHEEL COCKPIT RIG ───────────────────────────────────────
  // Uses the real GLB F1_2018_Car with driver camera at (0.0, 0.72, 0.06) looking forward along -Z.
  G.createCockpitRig = function (carDef, tyreDef, trackInstance) {
    const rig = new THREE.Group();

    const gaugeCanvas = document.createElement('canvas');
    gaugeCanvas.width = 512;
    gaugeCanvas.height = 280;
    const gaugeCtx = gaugeCanvas.getContext('2d');
    const gaugeTex = new THREE.CanvasTexture(gaugeCanvas);
    if ('colorSpace' in gaugeTex && THREE.SRGBColorSpace) gaugeTex.colorSpace = THREE.SRGBColorSpace;

    const mapCanvas = document.createElement('canvas');
    mapCanvas.width = 256;
    mapCanvas.height = 256;
    const mapCtx = mapCanvas.getContext('2d');
    const mapTex = new THREE.CanvasTexture(mapCanvas);
    if ('colorSpace' in mapTex && THREE.SRGBColorSpace) mapTex.colorSpace = THREE.SRGBColorSpace;

    const dropCanvas = document.createElement('canvas');
    dropCanvas.width = 512;
    dropCanvas.height = 256;
    const dropCtx = dropCanvas.getContext('2d');
    const dropTex = new THREE.CanvasTexture(dropCanvas);

    if (G.CAR_GLB_TEMPLATE && G.instantiateF1CarFromGLB) {
      const cockpitCar = G.createExteriorCar(carDef, tyreDef, { isCockpit: true });
      rig.add(cockpitCar);

      // Bind live CanvasTexture onto the GLB steering wheel HUD (flipY = false for glTF UVs)
      if (cockpitCar.userData && cockpitCar.userData.steeringHudMesh) {
        gaugeTex.flipY = false;
        gaugeTex.needsUpdate = true;
        cockpitCar.userData.steeringHudMesh.material = new THREE.MeshBasicMaterial({ map: gaugeTex });
      }

      // Mount compact right-cowl 2D GPS Circuit Map MFD inside the GLB cockpit
      const mfdMat = new THREE.MeshStandardMaterial({ color: 0x11141a, roughness: 0.45, metalness: 0.35 });
      const mapFrame = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.132, 0.016), mfdMat);
      mapFrame.position.set(0.205, 0.565, -0.335);
      mapFrame.rotation.set(-0.24, -0.34, 0);
      rig.add(mapFrame);

      const mapScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.130, 0.118),
        new THREE.MeshBasicMaterial({ map: mapTex })
      );
      mapScreen.position.set(0, 0, 0.010);
      mapFrame.add(mapScreen);

      // Helmet visor droplets & tear-off plane aligned to (0, 0.72, 0.06) eyeline
      const dropMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.95, 0.50),
        new THREE.MeshBasicMaterial({ map: dropTex, transparent: true, opacity: 0.90, depthTest: false, depthWrite: false })
      );
      dropMesh.position.set(0, 0.71, -0.22);
      dropMesh.renderOrder = 10;
      rig.add(dropMesh);

      const wheels = (cockpitCar.userData && cockpitCar.userData.wheels) || [];
      const leftFW = wheels[0] ? { steerGroup: wheels[0].steer, spinGroup: wheels[0].spin, radius: wheels[0].radius } : null;
      const rightFW = wheels[1] ? { steerGroup: wheels[1].steer, spinGroup: wheels[1].spin, radius: wheels[1].radius } : null;

      const state = {
        rig,
        wheelPivot: null,
        wipers: [],
        leftFrontWheel: leftFW,
        rightFrontWheel: rightFW,
        frontWheels: [leftFW, rightFW].filter(Boolean),
        rearWheels: wheels.slice(2),
        spinSign: (cockpitCar.userData && cockpitCar.userData.spinSign) || 1,
        frontTireMeshes: [leftFW && leftFW.spinGroup, rightFW && rightFW.spinGroup].filter(Boolean),
        wiperAngle: 0,
        wiperActiveTimer: 0,
        wiperContinuous: false,
        droplets: [],
        dropCanvas,
        dropCtx,
        dropTex,
        gaugeCanvas,
        gaugeCtx,
        gaugeTex,
        mapCanvas,
        mapCtx,
        mapTex,
        mapBounds: computeMapBounds(trackInstance),
        trackInstance,
        carDef,
        tyreDef,
        headlight: null,
        lightsOn: false,
        lightGlows: [],
        callGestureTimer: 0,
        callGestureDir: 0,
        lastGaugeDraw: -1,
        lastMapDraw: -1
      };

      drawDashboardGauges(state, {
        gear: 1, rpm: carDef.idleRpm || 4000, speedKmh: 0, boost: 0,
        drsActive: false, drsAvailable: false, ersEnergy: 1.0, ersActive: false,
        tyreTemp: 82, tyreHealth: 1.0
      });
      drawDashboardMap(state, { pos: { x: 0, z: 0 }, yaw: 0, sampleIdx: 0 });
      return state;
    }

    const liveryTex = G.createHoodLiveryTexture ? G.createHoodLiveryTexture(carDef) : null;
    const sidewall = tyreDef ? tyreDef.sidewallColor : '#ef4444';

    const bodyMat = new THREE.MeshStandardMaterial({
      color: carDef.bodyColor || '#dc2626',
      roughness: 0.26,
      metalness: 0.40
    });
    const noseMat = new THREE.MeshStandardMaterial({
      map: liveryTex || null,
      color: liveryTex ? 0xffffff : carDef.bodyColor || '#dc2626',
      roughness: 0.28,
      metalness: 0.34
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x11141a,
      roughness: 0.45,
      metalness: 0.35
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: carDef.accentPrimary || '#ffffff',
      roughness: 0.28,
      metalness: 0.42
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: carDef.cageColor || '#1e293b',
      roughness: 0.28,
      metalness: 0.78
    });

    // 2A. Cockpit Surround Tub + Forward Tapered Nose Cone & Front Wing Hints
    const leftCoaming = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.88), carbonMat);
    leftCoaming.position.set(-0.32, 0.61, -0.25);
    rig.add(leftCoaming);

    const rightCoaming = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.88), carbonMat);
    rightCoaming.position.set(0.32, 0.61, -0.25);
    rig.add(rightCoaming);

    // Tapered nose cowl stretching from cockpit (-0.45) out to -2.25
    const forwardNose = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 1.15), noseMat);
    forwardNose.position.set(0, 0.47, -1.04);
    forwardNose.rotation.x = 0.085;
    rig.add(forwardNose);

    const tipNose = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.85), noseMat);
    tipNose.position.set(0, 0.36, -1.98);
    tipNose.rotation.x = 0.085;
    rig.add(tipNose);

    // Subtle front wing endplate tops visible at lower corners
    for (const s of [-1, 1]) {
      const fwEnd = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.42), accentMat);
      fwEnd.position.set(s * 0.98, 0.23, -2.20);
      rig.add(fwEnd);
    }

    // 2B. Overhead Slim Semi-Translucent Halo (pro-sim look so apex sightline stays crisp) + Mirrors
    const cockpitHaloMat = new THREE.MeshStandardMaterial({
      color: carDef.cageColor || '#1e293b',
      roughness: 0.30,
      metalness: 0.72,
      transparent: true,
      opacity: 0.34
    });
    const haloPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.44, 10), cockpitHaloMat);
    haloPillar.position.set(0, 0.80, -0.45);
    haloPillar.rotation.x = 0.48;
    rig.add(haloPillar);

    for (const s of [-1, 1]) {
      rig.add(createSuspensionArm(0, 0.96, -0.35, s * 0.30, 0.96, -0.04, titaniumMat, 0.030));
      rig.add(createSuspensionArm(s * 0.30, 0.96, -0.04, s * 0.25, 0.90, 0.22, titaniumMat, 0.030));

      // Mirror pod & reflective glass on side coaming
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.04), carbonMat);
      stalk.position.set(s * 0.44, 0.70, -0.48);
      rig.add(stalk);

      const mirrorPod = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.068, 0.10), bodyMat);
      mirrorPod.position.set(s * 0.56, 0.72, -0.48);
      rig.add(mirrorPod);

      const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.06, metalness: 0.95 });
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.048), glassMat);
      glass.position.set(s * 0.56, 0.72, -0.428);
      rig.add(glass);
    }

    // 2C. Exposed Steering & Spinning Front Open Wheels + Wishbones
    const leftFW = createF1WheelAssembly(0.355, 0.34, sidewall, false, true);
    leftFW.steerGroup.position.set(-0.92, 0.355, -1.68);
    rig.add(leftFW.steerGroup);

    const rightFW = createF1WheelAssembly(0.355, 0.34, sidewall, true, true);
    rightFW.steerGroup.position.set(0.92, 0.355, -1.68);
    rig.add(rightFW.steerGroup);

    for (const s of [-1, 1]) {
      rig.add(createSuspensionArm(s * 0.20, 0.44, -1.52, s * 0.74, 0.43, -1.68, carbonMat, 0.025));
      rig.add(createSuspensionArm(s * 0.20, 0.44, -1.84, s * 0.74, 0.43, -1.68, carbonMat, 0.025));
      rig.add(createSuspensionArm(s * 0.20, 0.27, -1.68, s * 0.74, 0.48, -1.68, titaniumMat, 0.020));
    }

    // 2D. Carbon Butterfly F1 Steering Wheel + Live 15-LED Strip & LCD Telemetry
    const wheelCol = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.22, 10), carbonMat);
    wheelCol.rotation.x = Math.PI / 2 - 0.16;
    wheelCol.position.set(0, 0.55, -0.38);
    rig.add(wheelCol);

    const wheelPivot = new THREE.Group();
    wheelPivot.position.set(0, 0.625, -0.27);
    wheelPivot.rotation.x = -0.22; // Tilted ergonomically toward driver

    // Butterfly steering wheel main carbon plate
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.155, 0.018), carbonMat);
    wheelPivot.add(plate);

    // Side suede/alcantara grips
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.92 });
    for (const s of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.145, 0.032), gripMat);
      grip.position.set(s * 0.132, -0.005, 0.006);
      grip.rotation.z = s * -0.10;
      wheelPivot.add(grip);

      // Carbon shift paddle behind wheel
      const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.032, 0.008), accentMat);
      paddle.position.set(s * 0.095, 0.015, -0.018);
      wheelPivot.add(paddle);
    }

    // Colorful rotary dials on wheel
    const dialColors = [0xef4444, 0xfacc15, 0x38bdf8, 0x22c55e];
    dialColors.forEach((col, i) => {
      const dial = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, 0.012, 10),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.3, metalness: 0.4 })
      );
      dial.rotation.x = Math.PI / 2;
      dial.position.set(-0.072 + i * 0.048, -0.048, 0.012);
      wheelPivot.add(dial);
    });

    // Integrated Steering Wheel Telemetry Screen + 15-LED Shift Light Strip
    const lcdScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.185, 0.105),
      new THREE.MeshBasicMaterial({ map: gaugeTex })
    );
    lcdScreen.position.set(0, 0.020, 0.015);
    wheelPivot.add(lcdScreen);
    rig.add(wheelPivot);

    // 2E. Right Cockpit Cowl 2D GPS Circuit Map MFD
    const mapFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.145, 0.018), carbonMat);
    mapFrame.position.set(0.24, 0.65, -0.35);
    mapFrame.rotation.set(-0.24, -0.34, 0);
    rig.add(mapFrame);

    const mapScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.142, 0.128),
      new THREE.MeshBasicMaterial({ map: mapTex })
    );
    mapScreen.position.set(0, 0, 0.011);
    mapFrame.add(mapScreen);

    // 2F. Helmet Visor Droplets & Tear-Off Overlay
    const dropMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.50),
      new THREE.MeshBasicMaterial({ map: dropTex, transparent: true, opacity: 0.90, depthTest: false, depthWrite: false })
    );
    dropMesh.position.set(0, 0.85, -0.22);
    dropMesh.renderOrder = 10;
    rig.add(dropMesh);

    const lightGlows = [];
    const headlight = null; // Open-wheel GP cars do not mount rally headlights

    const state = {
      rig,
      wheelPivot,
      wipers: [],
      leftFrontWheel: leftFW,
      rightFrontWheel: rightFW,
      frontWheels: [leftFW, rightFW],
      frontTireMeshes: [leftFW.spinGroup, rightFW.spinGroup],
      wiperAngle: 0,
      wiperActiveTimer: 0,
      wiperContinuous: false,
      droplets: [],
      dropCanvas,
      dropCtx,
      dropTex,
      gaugeCanvas,
      gaugeCtx,
      gaugeTex,
      mapCanvas,
      mapCtx,
      mapTex,
      mapBounds: computeMapBounds(trackInstance),
      trackInstance,
      carDef,
      tyreDef,
      headlight,
      lightsOn: false,
      lightGlows,
      callGestureTimer: 0,
      callGestureDir: 0,
      lastGaugeDraw: -1,
      lastMapDraw: -1
    };

    drawDashboardGauges(state, {
      gear: 1, rpm: carDef.idleRpm || 4000, speedKmh: 0, boost: 0,
      drsActive: false, drsAvailable: false, ersEnergy: 1.0, ersActive: false,
      tyreTemp: 82, tyreHealth: 1.0
    });
    drawDashboardMap(state, { pos: { x: 0, z: 0 }, yaw: 0, sampleIdx: 0 });
    return state;
  };

  function computeMapBounds(trackInstance) {
    const pts = trackInstance && trackInstance.samples ? trackInstance.samples : [];
    if (!pts.length) return { minX: -100, maxX: 100, minZ: -100, maxZ: 100, scale: 1, cx: 0, cz: 0 };
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < pts.length; i += 4) {
      const p = pts[i].pos;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const span = Math.max(40, Math.max(maxX - minX, maxZ - minZ));
    return {
      minX, maxX, minZ, maxZ,
      cx: (minX + maxX) * 0.5,
      cz: (minZ + maxZ) * 0.5,
      scale: 204 / span
    };
  }

  function drawDashboardMap(cs, physState, bots) {
    const ctx = cs.mapCtx;
    const b = cs.mapBounds;
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(225, 6, 0, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, 248, 248);

    const pts = cs.trackInstance && cs.trackInstance.samples ? cs.trackInstance.samples : [];
    if (pts.length > 2) {
      // Base grey circuit loop
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 4) {
        const s = pts[i];
        const mx = 128 + (s.pos.x - b.cx) * b.scale;
        const my = 128 + (s.pos.z - b.cz) * b.scale;
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      }
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Highlight DRS sectors in vibrant green
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 4;
      let drawingDrs = false;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 4) {
        const s = pts[i];
        const mx = 128 + (s.pos.x - b.cx) * b.scale;
        const my = 128 + (s.pos.z - b.cz) * b.scale;
        if (s.surfaceId === 'drs_zone') {
          if (!drawingDrs) {
            ctx.moveTo(mx, my);
            drawingDrs = true;
          } else {
            ctx.lineTo(mx, my);
          }
        } else {
          drawingDrs = false;
        }
      }
      ctx.stroke();

      // Finish pin
      const fin = pts[cs.trackInstance.finishSampleIdx || pts.length - 1];
      if (fin) {
        const fx = 128 + (fin.pos.x - b.cx) * b.scale;
        const fy = 128 + (fin.pos.z - b.cz) * b.scale;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(fx - 4, fy - 4, 8, 8);
      }
    }

    // Rival AI Formula cars rendered as colored constructor dots
    if (bots && bots.length) {
      for (let i = 0; i < bots.length; i++) {
        const bot = bots[i];
        if (!bot || !bot.pos) continue;
        const bx = 128 + (bot.pos.x - b.cx) * b.scale;
        const by = 128 + (bot.pos.z - b.cz) * b.scale;
        ctx.fillStyle = (bot.carDef && bot.carDef.bodyColor) || '#38bdf8';
        ctx.beginPath();
        ctx.arc(bx, by, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    // Player car GPS triangle
    const px = 128 + (physState.pos.x - b.cx) * b.scale;
    const py = 128 + (physState.pos.z - b.cz) * b.scale;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-physState.yaw);
    ctx.fillStyle = '#e10600';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    cs.mapTex.needsUpdate = true;
  }

  function drawDashboardGauges(cs, physState) {
    const ctx = cs.gaugeCtx;
    const car = cs.carDef;
    const rpm = physState.rpm || 4000;
    const redline = car.redlineRpm || 12500;
    const rpmFrac = Math.max(0, Math.min(1, (rpm - 3500) / Math.max(1000, redline - 3500)));

    ctx.fillStyle = '#06090f';
    ctx.fillRect(0, 0, 512, 280);

    // 15-LED Sequential Shift Light Strip across top
    for (let i = 0; i < 15; i++) {
      const lx = 26 + i * 31;
      const lit = rpmFrac >= (i + 1) / 16;
      let col = '#1e293b';
      if (lit) {
        col = i < 5 ? '#22c55e' : i < 10 ? '#ef4444' : '#a855f7';
      }
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(lx, 24, 9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Big Center Gear Readout
    const gearStr = physState.gear === -1 ? 'R' : physState.gear === 0 ? 'N' : String(physState.gear);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 108px monospace';
    ctx.fillText(gearStr, 256, 154);

    // Left Box: Speed KM/H & Tyre Temp
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(18, 56, 152, 138);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 20px monospace';
    ctx.fillText('KM/H', 94, 84);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 46px monospace';
    ctx.fillText(String(Math.round(physState.speedKmh || 0)), 94, 136);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 20px monospace';
    ctx.fillText(`TYRE ${Math.round(physState.tyreTemp || 85)}C`, 94, 178);

    // Right Box: DRS & ERS Status
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(342, 56, 152, 138);
    const drsColor = physState.drsActive ? '#22c55e' : physState.drsAvailable ? '#38bdf8' : '#475569';
    ctx.fillStyle = drsColor;
    ctx.fillRect(352, 66, 132, 42);
    ctx.fillStyle = physState.drsActive ? '#052e16' : '#f8fafc';
    ctx.font = '900 24px monospace';
    ctx.fillText(physState.drsActive ? 'DRS OPEN' : physState.drsAvailable ? 'DRS RDY' : 'DRS OFF', 418, 95);

    const ersPct = Math.round((physState.ersEnergy !== undefined ? physState.ersEnergy : 1) * 100);
    ctx.fillStyle = physState.ersActive ? '#facc15' : '#cbd5e1';
    ctx.font = '700 22px monospace';
    ctx.fillText(`ERS ${ersPct}%`, 418, 146);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(354, 160, 128, 18);
    ctx.fillStyle = physState.ersActive ? '#facc15' : '#eab308';
    ctx.fillRect(354, 160, Math.round(128 * (ersPct / 100)), 18);

    // Bottom RPM & Driver Code Bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(18, 214, 476, 20);
    ctx.fillStyle = rpmFrac > 0.88 ? '#ef4444' : '#22c55e';
    ctx.fillRect(18, 214, Math.round(476 * rpmFrac), 20);

    const driver = G.getActiveDriver ? G.getActiveDriver(car) : { code: 'F1', number: '1' };
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 20px monospace';
    ctx.fillText(`${driver.code} #${driver.number}  •  ${Math.round(rpm)} RPM`, 256, 262);

    cs.gaugeTex.needsUpdate = true;
  }

  // ── 3. PER-FRAME COCKPIT ANIMATION UPDATE ─────────────────────────────────────────
  G.updateCockpitRig = function (cs, physState, activePacenote, settings, dt, nowSec, bots) {
    if (!cs) return;

    // Rotate F1 butterfly wheel (if separate fallback pivot exists)
    if (cs.wheelPivot) {
      const targetRotZ = -(physState.steerWheelVis || 0) * 1.15;
      cs.wheelPivot.rotation.z += (targetRotZ - cs.wheelPivot.rotation.z) * Math.min(1, dt * 18);
    }

    // Steer & spin exposed open front & rear wheels!
    const steerAng = physState.steerAngle || 0;
    const wheelR = (cs.leftFrontWheel && cs.leftFrontWheel.radius) || 0.332;
    const sSign = cs.spinSign !== undefined ? cs.spinSign : -1;
    const rollDelta = (((physState.speedMs || 0) * dt) / wheelR) * sSign;
    if (cs.leftFrontWheel) {
      cs.leftFrontWheel.steerGroup.rotation.y = steerAng;
      cs.leftFrontWheel.spinGroup.rotation.x += rollDelta;
    }
    if (cs.rightFrontWheel) {
      cs.rightFrontWheel.steerGroup.rotation.y = steerAng;
      cs.rightFrontWheel.spinGroup.rotation.x += rollDelta;
    }
    if (cs.rearWheels && cs.rearWheels.length) {
      for (let rw = 0; rw < cs.rearWheels.length; rw++) {
        if (cs.rearWheels[rw] && cs.rearWheels[rw].spin) {
          cs.rearWheels[rw].spin.rotation.x += rollDelta;
        }
      }
    }

    // Visor Rain Droplets + Tear-Off Sweep ('V' key or auto wipe in rain)
    const isRaining = cs.trackInstance && cs.trackInstance.weather &&
      (cs.trackInstance.weather.rainRate > 0.1 || cs.trackInstance.weather.id === 'storm');

    if (isRaining && Math.random() < dt * 8) {
      cs.droplets.push({
        x: Math.random() * 512,
        y: Math.random() * 220,
        r: 2 + Math.random() * 4.5,
        vy: 14 + Math.random() * 26
      });
    }
    if (physState.justSplashed) {
      for (let i = 0; i < 24; i++) {
        cs.droplets.push({
          x: Math.random() * 512,
          y: Math.random() * 256,
          r: 3 + Math.random() * 6,
          vy: 25 + Math.random() * 45
        });
      }
      cs.wiperActiveTimer = Math.max(cs.wiperActiveTimer, 1.1);
    }

    // Tear-off strip wipe animation when active
    if (cs.wiperActiveTimer > 0) {
      cs.wiperActiveTimer = Math.max(0, cs.wiperActiveTimer - dt);
      cs.wiperAngle += dt * 4.5;
    } else if (cs.wiperContinuous && isRaining) {
      cs.wiperAngle += dt * 2.2;
    }

    const tearSweepX = cs.wiperActiveTimer > 0 || (cs.wiperContinuous && isRaining)
      ? ((cs.wiperAngle % 1.0) * 512)
      : -100;

    if (tearSweepX >= 0) {
      cs.droplets = cs.droplets.filter((d) => Math.abs(d.x - tearSweepX) > 42);
    }

    const dCtx = cs.dropCtx;
    dCtx.clearRect(0, 0, 512, 256);
    for (let i = cs.droplets.length - 1; i >= 0; i--) {
      const d = cs.droplets[i];
      d.y += d.vy * dt + (physState.speedMs || 0) * 0.28 * dt;
      if (d.y > 260) {
        cs.droplets.splice(i, 1);
        continue;
      }
      dCtx.fillStyle = 'rgba(200, 225, 255, 0.42)';
      dCtx.beginPath();
      dCtx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      dCtx.fill();
    }
    if (tearSweepX >= 0 && tearSweepX <= 512) {
      // Translucent tear-off film edge passing across visor
      const filmGrad = dCtx.createLinearGradient(tearSweepX - 28, 0, tearSweepX + 6, 0);
      filmGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      filmGrad.addColorStop(0.7, 'rgba(220, 238, 255, 0.25)');
      filmGrad.addColorStop(1, 'rgba(255, 255, 255, 0.50)');
      dCtx.fillStyle = filmGrad;
      dCtx.fillRect(Math.max(0, tearSweepX - 28), 0, 34, 256);
    }
    cs.dropTex.needsUpdate = true;

    // Throttle steering wheel LCD updates (~20 Hz) and GPS map (~12 Hz)
    if (nowSec - cs.lastGaugeDraw > 0.048) {
      cs.lastGaugeDraw = nowSec;
      drawDashboardGauges(cs, physState);
    }
    if (nowSec - cs.lastMapDraw > 0.085) {
      cs.lastMapDraw = nowSec;
      drawDashboardMap(cs, physState, bots);
    }
  };
})();
