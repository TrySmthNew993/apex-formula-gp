/**
 * APEX FORMULA GP — Desktop / Adaptive Main UI & Input Controller
 */
window.GroupBRally = window.GroupBRally || {};

(function (G) {
  'use strict';

  var STORAGE_SETTINGS = 'apex_formula_gp_settings_v1';
  var STORAGE_RECORDS = 'apex_formula_gp_records_v1';

  var defaultSettings = {
    botCount: 7,
    aiDifficulty: 'pro',
    controlMode: 'auto',
    assists: 'arcade',
    transmission: 'auto',
    steerSens: 1.0,
    fov: 72,
    units: 'kmh',
    quality: 'high',
    weather: 'auto',
    masterVol: 0.75,
    engineVol: 0.80,
    sfxVol: 0.85,
    voiceEnabled: true
  };

  function getBaseFov() {
    var aspect = window.innerWidth / Math.max(1, window.innerHeight);
    if (aspect < 1.0) {
      return Math.min(104, Math.round(settings.fov / Math.max(0.55, aspect * 1.15)));
    }
    return settings.fov;
  }

  var settings = G.loadJSON(STORAGE_SETTINGS, defaultSettings);
  var records = G.loadJSON(STORAGE_RECORDS, {});

  var selectedTrackId = 'monza';
  var selectedCarId = 'scuderia_maranello';
  var selectedTyreId = 'soft_c5';

  var canvas = document.getElementById('game-canvas');
  var gfx = G.createRallyRenderer(canvas, settings, window.innerWidth, window.innerHeight, true);
  var garage = new G.GarageShowcase({
    fov: 44,
    width: window.innerWidth,
    height: window.innerHeight,
    cameraPos: [4.8, 2.35, 6.0],
    lookAt: [0, -0.32, 0],
    castShadow: true,
    overheadLight: true,
    redAccent: true,
    includeTruss: true
  });
  var engine = new G.StageEngine(gfx.renderer, gfx.reshade, settings.fov);

  garage.rebuildCar(selectedCarId, selectedTyreId);
  if (G.loadCarGLBTemplate) {
    G.loadCarGLBTemplate('assets/models/f1_2018_car.glb').then(function (tpl) {
      if (tpl && engine.mode === 'MENU') {
        garage.rebuildCar(selectedCarId, selectedTyreId);
      }
    });
  }

  var isDraggingGarage = false;
  var lastDragX = 0;
  var sectorToastTimer = 0;
  var countdownHideTimer = null;
  var lastLeaderboardDraw = -1;

  var keys = {};
  var touchState = { left: false, right: false, gas: false, brake: false, hb: false };
  var glanceToggle = false;
  var input = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  function renderMenuUI() {
    var trackListEl = document.getElementById('track-list');
    trackListEl.innerHTML = '';
    G.TRACKS.forEach(function (tr) {
      var card = document.createElement('div');
      card.className = 'track-card' + (tr.id === selectedTrackId ? ' selected' : '');
      var best = records[tr.id] ? G.formatTime(records[tr.id].time) : '--:--.--';
      card.innerHTML =
        '<div class="track-card-top">' +
          '<span class="track-title">' + tr.name + '</span>' +
          '<span class="biome-pill biome-' + tr.biome + '">' + tr.biomeLabel + '</span>' +
        '</div>' +
        '<div class="track-desc">' + tr.description + '</div>' +
        '<div class="track-meta">' +
          '<span>GOLD: ' + G.formatTime(tr.targetTimes.gold) + '</span>' +
          '<span>BEST: ' + best + '</span>' +
        '</div>';
      card.addEventListener('click', function () {
        selectedTrackId = tr.id;
        renderMenuUI();
      });
      trackListEl.appendChild(card);
    });

    var track = G.getTrack(selectedTrackId);

    var tyreListEl = document.getElementById('tyre-list');
    tyreListEl.innerHTML = '';
    G.TYRES.forEach(function (ty) {
      var card = document.createElement('div');
      var isRec = ty.id === track.recommendedTyre;
      card.className = 'tyre-card' + (ty.id === selectedTyreId ? ' selected' : '');
      card.innerHTML =
        '<div class="tyre-top">' +
          '<span class="tyre-name"><span class="tyre-dot" style="background:' + ty.sidewallColor + '"></span>' + ty.name + '</span>' +
          '<span class="tyre-tag">' + (isRec ? '★ ' + ty.tag : ty.tag) + '</span>' +
        '</div>' +
        '<div class="tyre-desc">' + ty.description + '</div>';
      card.addEventListener('click', function () {
        selectedTyreId = ty.id;
        garage.rebuildCar(selectedCarId, selectedTyreId);
        renderMenuUI();
      });
      tyreListEl.appendChild(card);
    });

    var carListEl = document.getElementById('car-list');
    carListEl.innerHTML = '';
    G.CARS.forEach(function (c) {
      var card = document.createElement('div');
      card.className = 'car-chip' + (c.id === selectedCarId ? ' selected' : '');
      card.innerHTML =
        '<div class="car-chip-name" style="display:flex;align-items:center;gap:6px;">' +
          '<span class="tyre-dot" style="background:' + c.bodyColor + ';border:1px solid ' + c.accentPrimary + '"></span>' +
          '<span>' + c.shortName + '</span>' +
        '</div>' +
        '<div class="car-chip-meta">' + c.powerHp + ' HP • ' + c.massKg + ' KG</div>';
      card.addEventListener('click', function () {
        selectedCarId = c.id;
        garage.rebuildCar(selectedCarId, selectedTyreId);
        renderMenuUI();
      });
      carListEl.appendChild(card);
    });

    var car = G.getCar(selectedCarId);
    var tyre = G.getTyre(selectedTyreId);
    var activeDriver = G.getActiveDriver(car);

    // Populate Constructor's 2-Driver Lineup Selector
    var driverListEl = document.getElementById('driver-list');
    if (driverListEl && car.drivers) {
      driverListEl.innerHTML = '';
      car.drivers.forEach(function (drv, idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'driver-pill' + ((car.activeDriverIdx || 0) === idx ? ' active' : '');
        btn.innerHTML =
          '<span class="driver-pill-left">' +
            '<span class="driver-helmet-dot" style="background:' + drv.helmetColor + '"></span>' +
            '<span class="driver-name">' + drv.name + '</span>' +
          '</span>' +
          '<span class="driver-num">#' + drv.number + '</span>';
        btn.addEventListener('click', function () {
          car.activeDriverIdx = idx;
          garage.rebuildCar(selectedCarId, selectedTyreId);
          renderMenuUI();
        });
        driverListEl.appendChild(btn);
      });
    }

    document.getElementById('car-era-label').textContent = car.era;
    document.getElementById('car-name-label').textContent = car.name;
    document.getElementById('car-drivetrain-badge').textContent = car.drivetrain + ' • ' + car.massKg + ' KG';
    document.getElementById('car-summary').textContent = car.summary;

    document.getElementById('summary-track').textContent = track.name;
    document.getElementById('summary-car').textContent = car.shortName;
    document.getElementById('summary-driver').textContent = '#' + activeDriver.number + ' ' + activeDriver.name.toUpperCase();
    document.getElementById('summary-tyre').textContent = tyre.name;
    document.getElementById('summary-best').textContent = records[track.id] ? G.formatTime(records[track.id].time) : '--:--.--';

    document.getElementById('stat-power').style.width = car.stats.power + '%';
    document.getElementById('spec-power-val').textContent = car.powerHp + ' HP';
    document.getElementById('stat-weight').style.width = car.stats.weight + '%';
    document.getElementById('spec-weight-val').textContent = car.massKg + ' KG';
    document.getElementById('stat-handling').style.width = car.stats.handling + '%';
    var fPct = Math.round(car.frontWeightBias * 100);
    document.getElementById('spec-bias-val').textContent = fPct + '/' + (100 - fPct) + ' F/R';

    var dominantSurf = track.biome === 'wet_tarmac' ? 'wet_tarmac'
      : ((track.biome === 'street' || track.biome === 'night_street') ? 'street_tarmac' : 'tarmac');
    var matchScore = Math.round(Math.min(100, (tyre.surfaceGrip[dominantSurf] || 0.8) * 78));
    document.getElementById('stat-grip').style.width = matchScore + '%';
    document.getElementById('spec-grip-val').textContent = matchScore >= 82 ? 'OPTIMAL' : (matchScore >= 65 ? 'FAIR' : 'RISKY!');
  }

  function applyControlModeUI() {
    var phoneMode = G.isPhoneControlsActive(settings);
    document.getElementById('touch-controls-layer').classList.toggle('hidden', !phoneMode);
    document.getElementById('touch-action-pills').classList.toggle('hidden', !phoneMode);
    document.getElementById('t-pad-shift-up').classList.toggle('hidden', settings.transmission !== 'manual');
    document.getElementById('t-pad-shift-down').classList.toggle('hidden', settings.transmission !== 'manual');
  }

  function bindSettingsControls() {
    var elBots = document.getElementById('set-bots');
    var elAiDiff = document.getElementById('set-ai-diff');
    var elControlMode = document.getElementById('set-control-mode');
    var elAssists = document.getElementById('set-assists');
    var elTrans = document.getElementById('set-trans');
    var elSteer = document.getElementById('set-steer-sens');
    var elFov = document.getElementById('set-fov');
    var elUnits = document.getElementById('set-units');
    var elQuality = document.getElementById('set-quality');
    var elWeather = document.getElementById('set-weather');
    var elMaster = document.getElementById('set-master-vol');
    var elEngine = document.getElementById('set-engine-vol');
    var elSfx = document.getElementById('set-sfx-vol');
    var elVoice = document.getElementById('set-voice');

    elBots.value = String(settings.botCount !== undefined ? settings.botCount : 7);
    elAiDiff.value = settings.aiDifficulty || 'pro';
    elControlMode.value = settings.controlMode || 'auto';
    elAssists.value = settings.assists;
    elTrans.value = settings.transmission;
    elSteer.value = settings.steerSens;
    elFov.value = settings.fov;
    elUnits.value = settings.units;
    elQuality.value = settings.quality;
    elWeather.value = settings.weather || 'auto';
    elMaster.value = settings.masterVol;
    elEngine.value = settings.engineVol;
    elSfx.value = settings.sfxVol;
    elVoice.checked = !!settings.voiceEnabled;

    function syncLabels() {
      document.getElementById('val-steer-sens').textContent = Number(settings.steerSens).toFixed(2);
      document.getElementById('val-fov').textContent = settings.fov;
      document.getElementById('val-master-vol').textContent = Math.round(settings.masterVol * 100);
      document.getElementById('val-engine-vol').textContent = Math.round(settings.engineVol * 100);
      document.getElementById('val-sfx-vol').textContent = Math.round(settings.sfxVol * 100);
    }
    syncLabels();

    function onChange() {
      var prevQuality = settings.quality;
      settings.botCount = parseInt(elBots.value, 10);
      settings.aiDifficulty = elAiDiff.value;
      settings.controlMode = elControlMode.value;
      settings.assists = elAssists.value;
      settings.transmission = elTrans.value;
      settings.steerSens = parseFloat(elSteer.value);
      settings.fov = parseInt(elFov.value, 10);
      settings.units = elUnits.value;
      settings.quality = elQuality.value;
      settings.weather = elWeather.value;
      settings.masterVol = parseFloat(elMaster.value);
      settings.engineVol = parseFloat(elEngine.value);
      settings.sfxVol = parseFloat(elSfx.value);
      settings.voiceEnabled = elVoice.checked;

      G.setTextureQuality(settings.quality);
      gfx.renderer.shadowMap.enabled = settings.quality !== 'low';
      if (settings.quality !== prevQuality) {
        garage.rebuildCar(selectedCarId, selectedTyreId);
      }
      engine.raceCamera.fov = getBaseFov();
      engine.raceCamera.updateProjectionMatrix();
      G.Audio.applyVolumes(settings);
      applyControlModeUI();
      G.saveJSON(STORAGE_SETTINGS, settings);
      syncLabels();
    }

    [elBots, elAiDiff, elControlMode, elAssists, elTrans, elSteer, elFov, elUnits, elQuality, elWeather, elMaster, elEngine, elSfx, elVoice].forEach(function (el) {
      el.addEventListener('change', onChange);
      el.addEventListener('input', onChange);
    });
    applyControlModeUI();
  }

  function displayRadioPacenote(note, nextNote, playSound) {
    var panel = document.getElementById('radio-panel');
    panel.classList.remove('urgency-info', 'urgency-warn', 'urgency-danger');
    panel.classList.add('urgency-' + note.urgency);

    panel.classList.remove('pulse');
    void panel.offsetWidth;
    panel.classList.add('pulse');

    document.getElementById('radio-turn-icon').innerHTML = G.buildTurnSvg(note, 52);
    document.getElementById('radio-grade-badge').textContent = note.grade;
    document.getElementById('radio-call-title').textContent = note.title;
    document.getElementById('radio-extra-note').textContent = note.extra || 'ON RACING LINE';

    var statusEl = document.getElementById('radio-road-status');
    statusEl.textContent = note.statusLabel;
    statusEl.className = 'road-status ' + (note.statusClass || 'status-ok');

    var nextText = nextNote ? (nextNote.title + ' • ' + nextNote.statusLabel) : 'CHECKERED FLAG AHEAD';
    document.getElementById('radio-next-text').textContent = nextText;

    if (playSound) {
      G.Audio.playRadioCall(note.urgency, note.spoken);
    }
  }

  function showSectorToast(label, splitTime, targetFraction) {
    var toast = document.getElementById('sector-toast');
    var refTime = records[selectedTrackId]
      ? records[selectedTrackId].time * targetFraction
      : G.getTrack(selectedTrackId).targetTimes.gold * targetFraction;
    var delta = splitTime - refTime;
    var sign = delta <= 0 ? '-' : '+';
    toast.textContent = label + ' ' + G.formatTime(splitTime) + ' (' + sign + Math.abs(delta).toFixed(2) + 's)';
    toast.className = 'sector-toast' + (delta > 0 ? ' slow' : '');
    toast.classList.remove('hidden');
    sectorToastTimer = 3.4;
  }

  function updateAeroTelemetryHud() {
    if (!engine.phys) return;
    var drsEl = document.getElementById('hud-drs-pill');
    var ersEl = document.getElementById('hud-ers-pill');
    if (drsEl) {
      if (engine.phys.drsActive) {
        drsEl.textContent = 'DRS OPEN';
        drsEl.className = 'hud-aero-pill drs-open';
      } else if (engine.phys.drsAvailable) {
        drsEl.textContent = 'DRS READY';
        drsEl.className = 'hud-aero-pill drs-ready';
      } else {
        drsEl.textContent = 'DRS CLOSED';
        drsEl.className = 'hud-aero-pill';
      }
    }
    if (ersEl) {
      var pct = Math.round((engine.phys.ersEnergy || 0) * 100);
      ersEl.textContent = engine.phys.ersActive ? ('ERS BOOST ' + pct + '%') : ('ERS ' + pct + '%');
      ersEl.className = 'hud-aero-pill' + (engine.phys.ersActive ? ' ers-active' : '');
    }
  }

  function updateStandingsHud(standings, force) {
    if (!standings) return;
    var nowS = performance.now() / 1000;
    if (!force && nowS - lastLeaderboardDraw < 0.12) return;
    lastLeaderboardDraw = nowS;

    var posEl = document.getElementById('hud-pos-badge');
    var lbEl = document.getElementById('hud-leaderboard');
    if (standings.totalCars <= 1) {
      if (posEl) posEl.innerHTML = 'SOLO <strong>TIME TRIAL</strong>';
      if (lbEl) lbEl.classList.add('hidden');
      return;
    }

    if (posEl) {
      posEl.innerHTML = 'POS <strong>P' + standings.playerPos + '</strong> / ' + standings.totalCars;
    }
    if (!lbEl) return;
    lbEl.classList.remove('hidden');

    // Display up to 6 entries: P1..P3 + player neighborhood if further back
    var entries = standings.entries || [];
    var picked = [];
    var seenPos = {};
    for (var i = 0; i < Math.min(3, entries.length); i++) {
      picked.push(entries[i]);
      seenPos[entries[i].pos] = true;
    }
    var pIdx = standings.playerPos - 1;
    for (var j = Math.max(0, pIdx - 1); j <= Math.min(entries.length - 1, pIdx + 1) && picked.length < 6; j++) {
      if (!seenPos[entries[j].pos]) {
        picked.push(entries[j]);
        seenPos[entries[j].pos] = true;
      }
    }
    for (var k = 0; k < entries.length && picked.length < Math.min(6, entries.length); k++) {
      if (!seenPos[entries[k].pos]) {
        picked.push(entries[k]);
        seenPos[entries[k].pos] = true;
      }
    }
    picked.sort(function (a, b) { return a.pos - b.pos; });

    var html = '';
    for (var r = 0; r < picked.length; r++) {
      var e = picked[r];
      html +=
        '<div class="hud-lb-row' + (e.isPlayer ? ' is-player' : '') + '">' +
          '<span class="hud-lb-pos">P' + e.pos + '</span>' +
          '<span class="hud-lb-bar" style="background:' + e.color + '"></span>' +
          '<span class="hud-lb-code">' + (e.isPlayer ? 'YOU (' + e.code + ')' : e.code) + '</span>' +
          '<span class="hud-lb-gap">' + e.gapStr + '</span>' +
        '</div>';
    }
    lbEl.innerHTML = html;
  }

  function handleFinish(stageTimer, standings) {
    var trackDef = G.getTrack(selectedTrackId);
    var prevBest = records[trackDef.id] ? records[trackDef.id].time : Infinity;
    var isNewPB = stageTimer < prevBest;
    if (isNewPB) {
      records[trackDef.id] = { time: stageTimer, car: selectedCarId, tyre: selectedTyreId };
      G.saveJSON(STORAGE_RECORDS, records);
    }

    var medalEl = document.getElementById('finish-medal-badge');
    if (standings && standings.totalCars > 1) {
      var pPos = standings.playerPos;
      if (pPos === 1) {
        medalEl.textContent = '★ P1 GRAND PRIX VICTORY ★';
        medalEl.className = 'finish-medal gold';
      } else if (pPos <= 3) {
        medalEl.textContent = 'P' + pPos + ' PODIUM FINISH (' + pPos + '/' + standings.totalCars + ')';
        medalEl.className = 'finish-medal silver';
      } else {
        medalEl.textContent = 'CLASSIFIED P' + pPos + ' / ' + standings.totalCars;
        medalEl.className = 'finish-medal bronze';
      }
    } else if (stageTimer <= trackDef.targetTimes.gold) {
      medalEl.textContent = '★ POLE POSITION GOLD LAP ★';
      medalEl.className = 'finish-medal gold';
    } else if (stageTimer <= trackDef.targetTimes.silver) {
      medalEl.textContent = 'FRONT ROW SILVER LAP';
      medalEl.className = 'finish-medal silver';
    } else {
      medalEl.textContent = 'POINTS FINISH BRONZE LAP';
      medalEl.className = 'finish-medal bronze';
    }

    document.getElementById('finish-stage-title').textContent = trackDef.name;
    document.getElementById('finish-total-time').textContent = G.formatTime(stageTimer);
    document.getElementById('finish-pb-banner').classList.toggle('hidden', !isNewPB);

    document.getElementById('fin-s1').textContent = G.formatTime(engine.sector1Time);
    document.getElementById('fin-s2').textContent = G.formatTime(engine.sector2Time);
    var unitFactor = settings.units === 'mph' ? 0.621371 : 1.0;
    var unitLbl = settings.units === 'mph' ? ' MPH' : ' KM/H';
    document.getElementById('fin-top-spd').textContent = Math.round(engine.phys.topSpeedKmh * unitFactor) + unitLbl;
    document.getElementById('fin-drift').textContent = (engine.phys.drsOpenTime || 0).toFixed(1) + 's / ' + (engine.phys.ersUsedTime || 0).toFixed(1) + 's';
    document.getElementById('fin-tyre').textContent = Math.round(engine.phys.tyreHealth * 100) + '%';
    document.getElementById('fin-off').textContent = String(engine.phys.offTrackPenaltyCount);

    var finLbEl = document.getElementById('finish-standings-list');
    if (finLbEl) {
      if (standings && standings.totalCars > 1) {
        finLbEl.classList.remove('hidden');
        finLbEl.innerHTML = standings.entries.map(function (e) {
          return '<div class="fin-lb-row' + (e.isPlayer ? ' is-player' : '') + '">' +
            '<span>P' + e.pos + '</span>' +
            '<span class="hud-lb-bar" style="background:' + e.color + '"></span>' +
            '<span>' + e.code + '</span>' +
            '<span>' + (e.isPlayer ? 'YOU — ' + e.name : e.name) + '</span>' +
            '<span>' + e.gapStr + '</span>' +
          '</div>';
        }).join('');
      } else {
        finLbEl.classList.add('hidden');
      }
    }

    document.getElementById('finish-modal').classList.remove('hidden');
  }

  var stageCallbacks = {
    onPacenote: displayRadioPacenote,
    onSector: showSectorToast,
    onFinish: handleFinish,
    onStandings: function (standings) {
      updateStandingsHud(standings, false);
    },
    onTimer: function (t, dt, standings) {
      document.getElementById('hud-timer').textContent = G.formatTime(t);
      updateAeroTelemetryHud();
      if (standings) updateStandingsHud(standings, false);
      if (sectorToastTimer > 0) {
        sectorToastTimer -= dt;
        if (sectorToastTimer <= 0) document.getElementById('sector-toast').classList.add('hidden');
      }
    },
    onCountdown: function (litLights, isGo) {
      var lights = [
        document.getElementById('cd-l1'),
        document.getElementById('cd-l2'),
        document.getElementById('cd-l3'),
        document.getElementById('cd-l4'),
        document.getElementById('cd-l5')
      ];
      var cdText = document.getElementById('countdown-text');
      if (!isGo) {
        cdText.textContent = litLights > 0 ? ('LIGHTS ' + litLights + '/5') : 'HOLD CLUTCH';
        for (var i = 0; i < 5; i++) {
          if (lights[i]) lights[i].className = 'cd-light' + (i < litLights ? ' red' : '');
        }
      } else {
        cdText.textContent = 'LIGHTS OUT!';
        for (var i = 0; i < 5; i++) {
          if (lights[i]) lights[i].className = 'cd-light green';
        }
        if (countdownHideTimer) clearTimeout(countdownHideTimer);
        countdownHideTimer = setTimeout(function () {
          document.getElementById('countdown-banner').classList.add('hidden');
        }, 700);
      }
    }
  };

  function startStage() {
    G.Audio.init();
    if (G.loadCarGLBTemplate && !G.CAR_GLB_TEMPLATE && G.whenCarGLBReady) {
      G.loadCarGLBTemplate('assets/models/f1_2018_car.glb');
      G.whenCarGLBReady(function () { startStage(); });
      return;
    }
    if (countdownHideTimer) { clearTimeout(countdownHideTimer); countdownHideTimer = null; }
    var trackDef = G.getTrack(selectedTrackId);
    sectorToastTimer = 0;
    lastLeaderboardDraw = -1;

    engine.startStage(selectedTrackId, selectedCarId, selectedTyreId, settings, getBaseFov(), stageCallbacks);
    if (engine.botManager) {
      updateStandingsHud(engine.botManager.getStandings(engine.phys, 0, false, null), true);
    }

    document.getElementById('hud-stage-name').textContent = trackDef.name;
    document.getElementById('hud-timer').textContent = '00:00.00';
    document.getElementById('hud-gold-target').textContent = G.formatTime(trackDef.targetTimes.gold);
    document.getElementById('hud-best-time').textContent = records[trackDef.id] ? G.formatTime(records[trackDef.id].time) : '--:--.--';
    document.getElementById('sector-toast').classList.add('hidden');

    applyControlModeUI();
    glanceToggle = false;
    touchState.left = false;
    touchState.right = false;
    touchState.gas = false;
    touchState.brake = false;
    touchState.hb = false;
    document.getElementById('t-btn-glance').classList.remove('active');
    document.getElementById('t-btn-lights').classList.toggle('active', engine.cockpitState.lightsOn);
    document.getElementById('main-menu').classList.add('hidden');
    document.getElementById('pause-modal').classList.add('hidden');
    document.getElementById('finish-modal').classList.add('hidden');
    document.getElementById('race-overlay').classList.remove('hidden');
    document.getElementById('countdown-banner').classList.remove('hidden');
  }

  function returnToMenu() {
    engine.returnToMenu();
    document.getElementById('race-overlay').classList.add('hidden');
    document.getElementById('pause-modal').classList.add('hidden');
    document.getElementById('finish-modal').classList.add('hidden');
    document.getElementById('main-menu').classList.remove('hidden');
    renderMenuUI();
  }

  function togglePause() {
    var paused = engine.togglePause();
    if (paused === true) {
      document.getElementById('pause-stage-info').textContent = G.getTrack(selectedTrackId).name;
      document.getElementById('pause-modal').classList.remove('hidden');
    } else if (paused === false) {
      document.getElementById('pause-modal').classList.add('hidden');
    }
  }

  window.addEventListener('keydown', function (e) {
    if (keys[e.code]) return;
    keys[e.code] = true;

    if (e.code === 'Escape') {
      if (engine.mode === 'RACING' || engine.mode === 'COUNTDOWN' || engine.mode === 'PAUSED') {
        togglePause();
      }
      return;
    }
    if (engine.mode !== 'RACING' && engine.mode !== 'COUNTDOWN') return;

    if (e.code === 'KeyE' && settings.transmission === 'manual' && engine.phys) {
      engine.phys.shiftUp();
    } else if (e.code === 'KeyQ' && settings.transmission === 'manual' && engine.phys) {
      engine.phys.shiftDown();
    } else if (e.code === 'KeyV') {
      engine.toggleWipers();
    } else if (e.code === 'KeyL') {
      engine.toggleLights();
    } else if (e.code === 'KeyR' && engine.phys && engine.mode === 'RACING') {
      engine.phys.recoverToTrack();
    }
  });

  window.addEventListener('keyup', function (e) { keys[e.code] = false; });

  G.bindTouchPad(document.getElementById('t-pad-left'), touchState, 'left');
  G.bindTouchPad(document.getElementById('t-pad-right'), touchState, 'right');
  G.bindTouchPad(document.getElementById('t-pad-gas'), touchState, 'gas');
  G.bindTouchPad(document.getElementById('t-pad-brake'), touchState, 'brake');
  G.bindTouchPad(document.getElementById('t-pad-hb'), touchState, 'hb');

  document.getElementById('t-pad-shift-up').addEventListener('pointerdown', function (e) {
    e.preventDefault();
    if (engine.phys && settings.transmission === 'manual') engine.phys.shiftUp();
  });
  document.getElementById('t-pad-shift-down').addEventListener('pointerdown', function (e) {
    e.preventDefault();
    if (engine.phys && settings.transmission === 'manual') engine.phys.shiftDown();
  });
  document.getElementById('t-btn-glance').addEventListener('click', function () {
    glanceToggle = !glanceToggle;
    this.classList.toggle('active', glanceToggle);
  });
  document.getElementById('t-btn-wipers').addEventListener('click', function () {
    this.classList.toggle('active', engine.toggleWipers());
  });
  document.getElementById('t-btn-lights').addEventListener('click', function () {
    this.classList.toggle('active', engine.toggleLights());
  });
  document.getElementById('t-btn-recover').addEventListener('click', function () {
    if (engine.phys && engine.mode === 'RACING') engine.phys.recoverToTrack();
  });
  document.getElementById('t-btn-pause').addEventListener('click', togglePause);

  document.querySelectorAll('.tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.tab-btn').forEach(function (b) { b.classList.remove('active'); });
      document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
      btn.classList.add('active');
      document.getElementById(btn.getAttribute('data-tab')).classList.add('active');
    });
  });

  var spacer = document.querySelector('.showcase-spacer');
  spacer.addEventListener('mousedown', function (e) { isDraggingGarage = true; lastDragX = e.clientX; });
  window.addEventListener('mousemove', function (e) {
    if (isDraggingGarage && engine.mode === 'MENU') {
      garage.turntableYaw += (e.clientX - lastDragX) * 0.01;
      lastDragX = e.clientX;
    }
  });
  window.addEventListener('mouseup', function () { isDraggingGarage = false; });

  document.getElementById('btn-start-stage').addEventListener('click', startStage);
  document.getElementById('btn-resume').addEventListener('click', togglePause);
  document.getElementById('btn-restart').addEventListener('click', startStage);
  document.getElementById('btn-quit-menu').addEventListener('click', returnToMenu);
  document.getElementById('btn-finish-retry').addEventListener('click', startStage);
  document.getElementById('btn-finish-menu').addEventListener('click', returnToMenu);
  document.getElementById('btn-finish-next').addEventListener('click', function () {
    var idx = G.TRACKS.findIndex(function (t) { return t.id === selectedTrackId; });
    selectedTrackId = G.TRACKS[(idx + 1) % G.TRACKS.length].id;
    startStage();
  });

  window.addEventListener('resize', function () {
    var w = window.innerWidth, h = window.innerHeight;
    gfx.renderer.setSize(w, h);
    garage.resize(w, h);
    engine.resize(w, h, getBaseFov());
  });

  var lastTime = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    var dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (engine.mode === 'MENU') {
      garage.update(dt, isDraggingGarage);
      engine.renderScene(garage.scene, garage.camera, settings.quality);
      return;
    }

    input.throttle = (keys.KeyW || keys.ArrowUp || touchState.gas) ? 1 : 0;
    input.brake = (keys.KeyS || keys.ArrowDown || touchState.brake) ? 1 : 0;
    input.steer = ((keys.KeyA || keys.ArrowLeft || touchState.left) ? 1 : 0) -
                  ((keys.KeyD || keys.ArrowRight || touchState.right) ? 1 : 0);
    input.handbrake = !!(keys.Space || touchState.hb);

    var targetGlance = (keys.KeyC || glanceToggle) ? 1.0 : 0.0;
    engine.stepFrame(dt, now, input, targetGlance, getBaseFov(), settings, stageCallbacks);
  }

  renderMenuUI();
  bindSettingsControls();
  requestAnimationFrame(tick);
})(window.GroupBRally);
