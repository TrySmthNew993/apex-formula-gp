/**
 * APEX FORMULA GP — Shared Engine Core & WebGL Resource Manager
 * - Centralized GPU resource disposal
 * - Shared WebGLRenderer & ReShade pipeline wrapper
 * - Formula Paddock Garage Showcase with 3.15m F1 turntable & dynamic constructor/driver rebuild
 * - Centered open-wheel F1 cockpit camera, 5-light GP start sequence & 120 Hz substepping
 */
window.GroupBRally = window.GroupBRally || {};

(function (G) {
  'use strict';

  var TEXTURE_SLOTS = ['map', 'bumpMap', 'roughnessMap', 'metalnessMap', 'normalMap', 'emissiveMap', 'alphaMap'];

  function isSharedObj(obj) {
    return !!(obj && obj.userData && obj.userData.sharedTemplate);
  }

  G.disposeHierarchy = function (root) {
    if (!root) return;
    var seenGeom = typeof Set !== 'undefined' ? new Set() : null;
    var seenMat = typeof Set !== 'undefined' ? new Set() : null;
    var seenTex = typeof Set !== 'undefined' ? new Set() : null;

    function disposeMaterial(mat) {
      if (!mat || isSharedObj(mat)) return;
      if (seenMat) {
        if (seenMat.has(mat)) return;
        seenMat.add(mat);
      }
      for (var i = 0; i < TEXTURE_SLOTS.length; i++) {
        var tex = mat[TEXTURE_SLOTS[i]];
        if (tex && !isSharedObj(tex) && typeof tex.dispose === 'function') {
          if (!seenTex || !seenTex.has(tex)) {
            if (seenTex) seenTex.add(tex);
            tex.dispose();
          }
        }
      }
      if (typeof mat.dispose === 'function') mat.dispose();
    }

    if (typeof root.traverse === 'function') {
      root.traverse(function (node) {
        if (node.geometry && !isSharedObj(node.geometry) && typeof node.geometry.dispose === 'function') {
          if (!seenGeom || !seenGeom.has(node.geometry)) {
            if (seenGeom) seenGeom.add(node.geometry);
            node.geometry.dispose();
          }
        }
        if (node.material) {
          if (Array.isArray(node.material)) {
            for (var m = 0; m < node.material.length; m++) disposeMaterial(node.material[m]);
          } else {
            disposeMaterial(node.material);
          }
        }
      });
    }
  };

  G.formatTime = function (sec) {
    if (sec === null || sec === undefined || !isFinite(sec)) return '--:--.--';
    var mins = Math.floor(sec / 60);
    var rem = sec - mins * 60;
    var secs = Math.floor(rem);
    var cs = Math.floor((rem - secs) * 100);
    return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0') + '.' + String(cs).padStart(2, '0');
  };

  G.loadJSON = function (key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return Object.assign({}, fallback);
      return Object.assign({}, fallback, JSON.parse(raw));
    } catch (e) {
      return Object.assign({}, fallback);
    }
  };

  G.saveJSON = function (key, obj) {
    try {
      localStorage.setItem(key, JSON.stringify(obj));
    } catch (e) {}
  };

  G.detectIsMobile = function () {
    var uaMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || '');
    var touchDevice = (navigator.maxTouchPoints || 0) > 1;
    var coarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    return uaMobile || touchDevice || coarsePointer;
  };

  G.isPhoneControlsActive = function (settings) {
    if (settings.controlMode === 'phone') return true;
    if (settings.controlMode === 'pc') return false;
    return G.detectIsMobile();
  };

  G.bindTouchPad = function (el, touchState, keyName) {
    if (!el) return;
    function down(e) {
      e.preventDefault();
      touchState[keyName] = true;
      el.classList.add('pressed');
      if (el.setPointerCapture && e.pointerId !== undefined) {
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
      }
    }
    function up(e) {
      e.preventDefault();
      touchState[keyName] = false;
      el.classList.remove('pressed');
    }
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
    el.addEventListener('touchend', function (e) { e.preventDefault(); }, { passive: false });
  };

  G.buildTurnSvg = function (note, sizePx) {
    var sz = sizePx || 52;
    var col = note.urgency === 'danger' ? '#ef4444' : (note.urgency === 'warn' ? '#facc15' : (note.urgency === 'good' ? '#22c55e' : '#38bdf8'));
    if (note.dir === 'CAUTION' || note.dir === 'HAZARD') {
      return '<svg viewBox="0 0 64 64" width="' + sz + '" height="' + sz + '"><polygon points="32,8 58,54 6,54" fill="none" stroke="' + col + '" stroke-width="5" stroke-linejoin="round"/><text x="32" y="47" text-anchor="middle" fill="' + col + '" font-size="26" font-weight="900">!</text></svg>';
    }
    if (note.dir === 'STRAIGHT') {
      return '<svg viewBox="0 0 64 64" width="' + sz + '" height="' + sz + '"><path d="M32 54 V12 M32 12 L20 24 M32 12 L44 24" fill="none" stroke="' + col + '" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    var flip = note.dir === 'LEFT' ? 'transform="translate(64,0) scale(-1,1)"' : '';
    var path = '';
    if (note.grade === 'HP') {
      path = 'M20 52 V24 C20 12 44 12 44 24 V44 M44 44 L35 35 M44 44 L53 35';
    } else if (note.grade === 1 || note.grade === 2) {
      path = 'M22 54 V30 Q22 18 34 18 H50 M50 18 L40 9 M50 18 L40 27';
    } else if (note.grade === 3 || note.grade === 4) {
      path = 'M24 54 V34 Q24 22 48 14 M48 14 L36 11 M48 14 L43 24';
    } else {
      path = 'M28 54 Q28 32 42 12 M42 12 L31 15 M42 12 L45 23';
    }
    return '<svg viewBox="0 0 64 64" width="' + sz + '" height="' + sz + '"><g ' + flip + '><path d="' + path + '" fill="none" stroke="' + col + '" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></g></svg>';
  };

  G.createRallyRenderer = function (canvas, settings, width, height, updateStyle) {
    G.setTextureQuality(settings.quality);
    var renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(width, height, updateStyle !== false);
    if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    } else if (THREE.sRGBEncoding) {
      renderer.outputEncoding = THREE.sRGBEncoding;
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = settings.quality !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    var reshade = G.ReshadePipeline ? new G.ReshadePipeline(renderer) : null;
    return { renderer: renderer, reshade: reshade };
  };

  // ── FORMULA PADDOCK 3D GARAGE SHOWCASE ─────────────────────────────────────────────
  G.GarageShowcase = function (opts) {
    opts = opts || {};
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090c12);
    this.scene.fog = new THREE.FogExp2(0x090c12, 0.040);

    var w = opts.width || window.innerWidth;
    var h = opts.height || Math.max(1, window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(opts.fov || 44, w / h, 0.1, 100);
    if (opts.cameraPos) {
      this.camera.position.set(opts.cameraPos[0], opts.cameraPos[1], opts.cameraPos[2]);
    } else {
      this.camera.position.set(4.5, 2.0, 5.6);
    }
    if (opts.lookAt) {
      this.camera.lookAt(opts.lookAt[0], opts.lookAt[1], opts.lookAt[2]);
    } else {
      this.camera.lookAt(0, 0.52, 0);
    }

    this.pivot = new THREE.Group();
    this.carMesh = null;
    this.turntableYaw = 0.68;

    this.scene.add(new THREE.AmbientLight(0x94a3b8, 0.48));
    this.scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.52));

    var keySpot = new THREE.SpotLight(0xfff5e4, opts.castShadow ? 2.8 : 2.6, 28, Math.PI / 4, 0.42, 1.0);
    keySpot.position.set(4.8, 6.4, 4.8);
    if (opts.castShadow) {
      keySpot.castShadow = true;
      keySpot.shadow.mapSize.set(2048, 2048);
      keySpot.shadow.bias = -0.0005;
    }
    this.scene.add(keySpot);

    var rimSpot = new THREE.SpotLight(0x38bdf8, 1.9, 24, Math.PI / 3.5, 0.45, 1.0);
    rimSpot.position.set(-5.2, 3.8, -4.4);
    this.scene.add(rimSpot);

    if (opts.overheadLight) {
      var overheadSpot = new THREE.SpotLight(0xe2e8f0, 1.35, 22, Math.PI / 3.2, 0.6, 1.0);
      overheadSpot.position.set(0, 7.5, 1.0);
      this.scene.add(overheadSpot);
    }

    if (opts.redAccent) {
      var redAccent = new THREE.PointLight(0xe10600, 1.25, 14);
      redAccent.position.set(-3.5, 1.2, 3.5);
      this.scene.add(redAccent);
    }

    var floorSize = opts.floorSize || 48;
    var floor = new THREE.Mesh(
      new THREE.PlaneGeometry(floorSize, floorSize),
      new THREE.MeshStandardMaterial({ color: 0x12161f, roughness: 0.34, metalness: 0.40 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    var plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(3.15, 3.35, 0.14, 56),
      new THREE.MeshStandardMaterial({ color: 0x1e2532, roughness: 0.32, metalness: 0.58 })
    );
    plinth.position.y = 0.07;
    plinth.receiveShadow = true;
    this.pivot.add(plinth);

    var ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.16, 0.028, 8, 72),
      new THREE.MeshBasicMaterial({ color: 0xe10600 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.145;
    this.pivot.add(ring);

    if (opts.includeTruss) {
      var trussMat = new THREE.MeshStandardMaterial({ color: 0x272e3a, roughness: 0.55, metalness: 0.55 });
      [-4.8, 4.8].forEach(function (px) {
        var col = new THREE.Mesh(new THREE.BoxGeometry(0.25, 6.2, 0.25), trussMat);
        col.position.set(px, 3.1, -4.8);
        this.scene.add(col);
      }.bind(this));
      var cross = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.28, 0.28), trussMat);
      cross.position.set(0, 5.4, -4.8);
      this.scene.add(cross);

      var bannerTex = G.createBannerTexture('WMC FORMULA PADDOCK', '2026 GRAND PRIX CONSTRUCTORS', '#0b101b', '#e10600');
      var backBanner = new THREE.Mesh(
        new THREE.PlaneGeometry(7.2, 1.5),
        new THREE.MeshBasicMaterial({ map: bannerTex })
      );
      backBanner.position.set(0, 3.7, -4.65);
      this.scene.add(backBanner);
    }

    this.scene.add(this.pivot);
  };

  G.GarageShowcase.prototype.rebuildCar = function (carId, tyreId) {
    if (this.carMesh) {
      this.pivot.remove(this.carMesh);
      G.disposeHierarchy(this.carMesh);
      this.carMesh = null;
    }
    var car = G.getCar(carId);
    var tyre = G.getTyre(tyreId);
    this.carMesh = G.createExteriorCar(car, tyre);
    this.carMesh.position.y = 0.14;
    this.pivot.add(this.carMesh);
  };

  G.GarageShowcase.prototype.update = function (dt, isDragging) {
    if (!isDragging) this.turntableYaw += dt * 0.34;
    this.pivot.rotation.y = this.turntableYaw;
  };

  G.GarageShowcase.prototype.resize = function (w, h) {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  };

  // ── FORMULA GP STAGE SIMULATION & 1ST-PERSON OPEN-WHEEL COCKPIT CAMERA ───────────
  G.StageEngine = function (renderer, reshade, initialFov) {
    this.renderer = renderer;
    this.reshade = reshade;
    this.raceScene = null;
    this.raceCamera = new THREE.PerspectiveCamera(initialFov || 72, window.innerWidth / Math.max(1, window.innerHeight), 0.06, 750);
    this.sunOffset = new THREE.Vector3(105, 145, 70);
    this.sunFrustumHalf = 85;
    this.sunLight = null;
    this.skyMesh = null;
    this.activeTrack = null;
    this.carPivot = null;
    this.cockpitState = null;
    this.phys = null;
    this.botManager = null;

    this.mode = 'MENU'; // 'MENU' | 'COUNTDOWN' | 'RACING' | 'PAUSED' | 'FINISHED'
    this.stageTimer = 0;
    this.countdownTimer = 0;
    this.lastLitCount = 0;
    this.sector1Time = null;
    this.sector2Time = null;
    this.pacenoteCursor = 0;
    this.activePacenote = null;
    this.glanceFactor = 0;
    this.physAccumulator = 0;
    this.FIXED_DT = 1 / 120;
  };

  G.StageEngine.prototype.disposeStage = function () {
    if (this.raceScene) {
      G.disposeHierarchy(this.raceScene);
      this.raceScene = null;
    }
    this.activeTrack = null;
    this.cockpitState = null;
    this.carPivot = null;
    this.phys = null;
    this.botManager = null;
    this.sunLight = null;
    this.skyMesh = null;
    this.activePacenote = null;
  };

  G.StageEngine.prototype.startStage = function (trackId, carId, tyreId, settings, baseFov, callbacks) {
    this.disposeStage();
    G.setTextureQuality(settings.quality);
    this.renderer.shadowMap.enabled = settings.quality !== 'low';

    var trackDef = G.getTrack(trackId);
    var carDef = G.getCar(carId);
    var tyreDef = G.getTyre(tyreId);
    var weatherDef = G.getWeather ? G.getWeather(settings.weather, trackDef) : null;
    var isHigh = settings.quality === 'high';
    var isNight = trackDef.biome === 'night_street';

    G.Audio.setCarProfile(carDef);
    G.Audio.setPaused(false);
    G.Audio.applyVolumes(settings);

    this.raceScene = new THREE.Scene();
    this.raceScene.background = new THREE.Color(trackDef.skyHorizon);
    this.raceScene.fog = new THREE.FogExp2(trackDef.fogColor, trackDef.fogDensity * (weatherDef ? weatherDef.fogMult : 1));

    this.skyMesh = G.createSkyDomeMesh
      ? G.createSkyDomeMesh(trackDef, this.sunOffset, isHigh)
      : new THREE.Mesh(
          new THREE.SphereGeometry(560, 24, 16),
          new THREE.ShaderMaterial({
            side: THREE.BackSide,
            depthWrite: false,
            uniforms: {
              topColor: { value: new THREE.Color(trackDef.skyTop) },
              bottomColor: { value: new THREE.Color(trackDef.skyHorizon) }
            },
            vertexShader: 'varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
            fragmentShader: 'uniform vec3 topColor; uniform vec3 bottomColor; varying vec3 vPos; void main() { float h = clamp(normalize(vPos).y * 1.4, 0.0, 1.0); gl_FragColor = vec4(mix(bottomColor, topColor, pow(h, 0.65)), 1.0); }'
          })
        );
    this.raceScene.add(this.skyMesh);

    this.raceScene.add(new THREE.HemisphereLight(trackDef.skyTop, trackDef.ambientColor, isNight ? 1.15 : (isHigh ? 0.94 : 0.80)));

    var sunMult = weatherDef ? weatherDef.sunMult : 1;
    this.sunLight = new THREE.DirectionalLight(trackDef.sunColor, (isHigh ? trackDef.sunIntensity * 1.15 : trackDef.sunIntensity) * sunMult);
    this.sunLight.position.copy(this.sunOffset);
    if (settings.quality !== 'low') {
      this.sunLight.castShadow = true;
      var maxTex = (this.renderer.capabilities && this.renderer.capabilities.maxTextureSize) ? this.renderer.capabilities.maxTextureSize : 2048;
      var smSize = isHigh ? Math.min(4096, maxTex) : 1024;
      this.sunLight.shadow.mapSize.set(smSize, smSize);
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 520;
      this.sunFrustumHalf = isHigh ? 80 : 110;
      this.sunLight.shadow.camera.left = -this.sunFrustumHalf;
      this.sunLight.shadow.camera.right = this.sunFrustumHalf;
      this.sunLight.shadow.camera.top = this.sunFrustumHalf;
      this.sunLight.shadow.camera.bottom = -this.sunFrustumHalf;
      this.sunLight.shadow.bias = -0.0004;
      this.sunLight.shadow.normalBias = 0.035;
    }
    this.raceScene.add(this.sunLight);
    this.raceScene.add(this.sunLight.target);

    if (isHigh) {
      var bounceLight = new THREE.DirectionalLight(trackDef.skyHorizon, trackDef.sunIntensity * (isNight ? 0.42 : 0.28));
      bounceLight.position.set(-this.sunOffset.x, this.sunOffset.y * 0.45, -this.sunOffset.z);
      this.raceScene.add(bounceLight);
    }

    this.activeTrack = new G.TrackInstance(trackDef, settings.quality, weatherDef).build();
    this.raceScene.add(this.activeTrack.group);

    this.carPivot = new THREE.Group();
    this.cockpitState = G.createCockpitRig(carDef, tyreDef, this.activeTrack);
    // Optional floodlight helper on night street circuit for crisp surface illumination
    if (isNight) {
      var nightFill = new THREE.SpotLight(0xe2e8f0, 1.45, 75, Math.PI / 3.5, 0.55, 1.0);
      nightFill.position.set(0, 1.4, -0.5);
      nightFill.target.position.set(0, 0.2, -32);
      this.cockpitState.headlight = nightFill;
      this.cockpitState.lightsOn = true;
      this.carPivot.add(nightFill);
      this.carPivot.add(nightFill.target);
    }
    this.carPivot.add(this.cockpitState.rig);
    this.carPivot.add(this.raceCamera);
    this.raceScene.add(this.carPivot);

    this.raceCamera.fov = baseFov;
    this.raceCamera.updateProjectionMatrix();

    this.phys = new G.FormulaPhysics(carDef, tyreDef, this.activeTrack, settings);
    if (G.BotManager) {
      this.botManager = new G.BotManager(this.activeTrack, carDef, tyreDef, settings);
      this.raceScene.add(this.botManager.group);
      this.botManager.applyPlayerGridStart(this.phys);
    }

    this.stageTimer = 0;
    this.countdownTimer = 4.2;
    this.lastLitCount = 0;
    this.sector1Time = null;
    this.sector2Time = null;
    this.pacenoteCursor = 0;
    this.glanceFactor = 0;
    this.physAccumulator = 0;

    if (this.activeTrack.pacenotes.length > 0 && callbacks && callbacks.onPacenote) {
      this.activePacenote = this.activeTrack.pacenotes[0];
      callbacks.onPacenote(this.activeTrack.pacenotes[0], this.activeTrack.pacenotes[1] || null, false);
      this.pacenoteCursor = 1;
    }

    if (callbacks && callbacks.onStandings && this.botManager) {
      callbacks.onStandings(this.botManager.getStandings(this.phys, 0, false, null));
    }

    this.mode = 'COUNTDOWN';
  };

  G.StageEngine.prototype.returnToMenu = function () {
    this.mode = 'MENU';
    G.Audio.setPaused(true);
    this.disposeStage();
  };

  G.StageEngine.prototype.togglePause = function () {
    if (this.mode === 'RACING' || this.mode === 'COUNTDOWN') {
      this.mode = 'PAUSED';
      G.Audio.setPaused(true);
      return true;
    }
    if (this.mode === 'PAUSED') {
      this.mode = this.countdownTimer > 0 ? 'COUNTDOWN' : 'RACING';
      G.Audio.setPaused(false);
      return false;
    }
    return null;
  };

  G.StageEngine.prototype.toggleLights = function () {
    if (!this.cockpitState) return false;
    this.cockpitState.lightsOn = !this.cockpitState.lightsOn;
    if (this.cockpitState.headlight) {
      this.cockpitState.headlight.intensity = this.cockpitState.lightsOn ? 1.65 : 0.0;
    }
    return this.cockpitState.lightsOn;
  };

  G.StageEngine.prototype.toggleWipers = function () {
    if (!this.cockpitState) return false;
    this.cockpitState.wiperContinuous = !this.cockpitState.wiperContinuous;
    if (this.cockpitState.wiperContinuous) this.cockpitState.wiperActiveTimer = 0.85;
    return this.cockpitState.wiperContinuous;
  };

  G.StageEngine.prototype.resize = function (w, h, baseFov) {
    this.raceCamera.aspect = w / Math.max(1, h);
    if (baseFov) this.raceCamera.fov = baseFov;
    this.raceCamera.updateProjectionMatrix();
  };

  G.StageEngine.prototype.renderScene = function (scene, camera, quality) {
    if (this.reshade) {
      this.reshade.render(scene, camera, quality === 'high');
    } else {
      this.renderer.render(scene, camera);
    }
  };

  G.StageEngine.prototype.stepFrame = function (dt, nowMs, input, targetGlance, baseFov, settings, callbacks) {
    if (this.mode === 'PAUSED' || this.mode === 'FINISHED') {
      this.renderScene(this.raceScene, this.raceCamera, settings.quality);
      return;
    }

    // Authentic 5-Red-Lights-Out Formula 1 Start Procedure
    if (this.mode === 'COUNTDOWN') {
      this.countdownTimer -= dt;
      if (this.countdownTimer > 0) {
        var elapsed = 4.2 - this.countdownTimer;
        var litLights = Math.min(5, Math.max(0, Math.floor(elapsed / 0.72) + (elapsed > 0.25 ? 1 : 0)));
        if (this.activeTrack && this.activeTrack.startLightBulbs) {
          for (var b = 0; b < this.activeTrack.startLightBulbs.length; b++) {
            this.activeTrack.startLightBulbs[b].color.setHex(b < litLights ? 0xef4444 : 0x260808);
          }
        }
        if (litLights > this.lastLitCount) {
          this.lastLitCount = litLights;
          G.Audio.playCountdownBeep(false);
        }
        if (callbacks && callbacks.onCountdown) callbacks.onCountdown(litLights, false);
      } else {
        this.mode = 'RACING';
        if (this.activeTrack && this.activeTrack.startLightBulbs) {
          this.activeTrack.startLightBulbs.forEach(function (m) { m.color.setHex(0x111827); });
        }
        G.Audio.playCountdownBeep(true);
        if (callbacks && callbacks.onCountdown) callbacks.onCountdown(0, true);
      }
    }

    // 120 Hz fixed-timestep simulation
    this.physAccumulator += dt;
    while (this.physAccumulator >= this.FIXED_DT) {
      this.phys.step(input, this.FIXED_DT, this.mode === 'RACING');
      if (this.botManager) {
        this.botManager.step(this.FIXED_DT, this.mode === 'RACING', this.stageTimer, this.phys);
      }
      this.physAccumulator -= this.FIXED_DT;
    }

    if (this.botManager) {
      this.botManager.updateVisuals(dt, nowMs / 1000);
    }

    var liveStandings = this.botManager
      ? this.botManager.getStandings(this.phys, this.stageTimer, this.mode === 'FINISHED', null)
      : null;

    if (this.mode === 'COUNTDOWN' && callbacks && callbacks.onStandings && liveStandings) {
      callbacks.onStandings(liveStandings);
    }

    if (this.mode === 'RACING') {
      this.stageTimer += dt;
      if (callbacks && callbacks.onTimer) callbacks.onTimer(this.stageTimer, dt, liveStandings);

      if (this.sector1Time === null && this.phys.trackDist >= this.activeTrack.totalLength * 0.33) {
        this.sector1Time = this.stageTimer;
        if (callbacks && callbacks.onSector) callbacks.onSector('S1', this.sector1Time, 0.33);
      }
      if (this.sector2Time === null && this.phys.trackDist >= this.activeTrack.totalLength * 0.66) {
        this.sector2Time = this.stageTimer;
        if (callbacks && callbacks.onSector) callbacks.onSector('S2', this.sector2Time, 0.66);
      }

      while (
        this.pacenoteCursor < this.activeTrack.pacenotes.length &&
        this.phys.trackDist >= this.activeTrack.pacenotes[this.pacenoteCursor].triggerDist
      ) {
        var note = this.activeTrack.pacenotes[this.pacenoteCursor];
        var nextNote = this.activeTrack.pacenotes[this.pacenoteCursor + 1] || null;
        this.activePacenote = note;
        if (callbacks && callbacks.onPacenote) callbacks.onPacenote(note, nextNote, true);
        this.pacenoteCursor++;
      }

      if (this.phys.trackDist >= this.activeTrack.finishDist) {
        this.mode = 'FINISHED';
        G.Audio.setPaused(true);
        var finalStandings = this.botManager
          ? this.botManager.getStandings(this.phys, this.stageTimer, true, this.stageTimer)
          : null;
        if (callbacks && callbacks.onFinish) callbacks.onFinish(this.stageTimer, finalStandings);
      }
    }

    this.carPivot.position.copy(this.phys.pos);
    this.carPivot.rotation.set(0, 0, 0);
    this.carPivot.rotateY(this.phys.yaw);
    this.carPivot.rotateX(this.phys.pitch);
    this.carPivot.rotateZ(this.phys.roll);

    // Centered F1 Driver Eyeline aligned to the GLB F1_2018_Car cockpit & Halo opening
    this.glanceFactor += (targetGlance - this.glanceFactor) * Math.min(1, dt * 10);
    var isGlbCockpit = !!(G.CAR_GLB_TEMPLATE && G.instantiateF1CarFromGLB);
    var headSwayX = Math.max(-0.032, Math.min(0.032, -this.phys.latG * 0.012));
    var headJoltY = Math.max(-0.025, Math.min(0.025, -this.phys.vertVel * 0.005)) +
      (this.phys.impactEvent * (Math.random() - 0.5) * 0.04);
    var headSwayZ = Math.max(-0.025, Math.min(0.025, this.phys.longG * 0.014));

    this.raceCamera.position.set(
      0.0 + headSwayX + this.glanceFactor * 0.10,
      (isGlbCockpit ? 0.72 : 0.86) + headJoltY,
      (isGlbCockpit ? 0.06 : 0.08) + headSwayZ
    );
    this.raceCamera.rotation.order = 'YXZ';
    this.raceCamera.rotation.y = 0.0 - this.glanceFactor * 0.42;
    this.raceCamera.rotation.x = (isGlbCockpit ? -0.10 : -0.055) - this.glanceFactor * 0.03;
    this.raceCamera.rotation.z = -this.phys.latG * 0.008;

    // Speed-sensitive FOV rush at 330+ km/h
    var desiredFov = baseFov + Math.min(10, this.phys.speedKmh * 0.030);
    if (Math.abs(this.raceCamera.fov - desiredFov) > 0.1) {
      this.raceCamera.fov += (desiredFov - this.raceCamera.fov) * Math.min(1, dt * 6);
      this.raceCamera.updateProjectionMatrix();
    }

    G.updateCockpitRig(
      this.cockpitState,
      this.phys,
      this.activePacenote,
      settings,
      dt,
      nowMs / 1000,
      this.botManager ? this.botManager.bots : null
    );
    this.activeTrack.updateEffects(this.phys.pos, dt);

    if (this.skyMesh) {
      this.skyMesh.position.set(this.phys.pos.x, this.phys.pos.y * 0.2, this.phys.pos.z);
    }
    if (this.sunLight && this.sunLight.castShadow) {
      var texel = (this.sunFrustumHalf * 2) / (this.sunLight.shadow.mapSize.width || 2048);
      var sx = Math.round(this.phys.pos.x / texel) * texel;
      var sz = Math.round(this.phys.pos.z / texel) * texel;
      this.sunLight.target.position.set(sx, this.phys.pos.y, sz);
      this.sunLight.position.set(sx + this.sunOffset.x, this.phys.pos.y + this.sunOffset.y, sz + this.sunOffset.z);
      this.sunLight.target.updateMatrixWorld();
    }

    G.Audio.update({
      rpm: this.phys.rpm,
      redline: this.phys.car.redlineRpm,
      throttle: this.phys.throttle,
      boost: this.phys.boost,
      ersActive: this.phys.ersActive,
      speedKmh: this.phys.speedKmh,
      slipIntensity: this.phys.slipIntensity,
      surfaceId: this.phys.surfaceId,
      onKerb: this.phys.onKerb,
      airborne: this.phys.airborne
    }, dt);

    this.renderScene(this.raceScene, this.raceCamera, settings.quality);
  };
})(window.GroupBRally);
