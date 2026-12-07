/**
 * APEX FORMULA GP — AI Formula Grid, Spline Racing Brain, Overtaking & Collisions
 * Manages staggered 2x2 FIA starting grids, constructor/driver pairings, 120 Hz AI
 * corner-braking and DRS/apex racing lines, wheel-to-wheel overtaking, collisions,
 * cockpit GPS radar data, and live Championship position/gap standings.
 */
window.GroupBRally = window.GroupBRally || {};

(function (G) {
  'use strict';

  var DIFFICULTY_PRESETS = {
    rookie:  { cornerMult: 0.78, straightMult: 0.85, accelMult: 0.82 },
    clubman: { cornerMult: 0.87, straightMult: 0.92, accelMult: 0.90 },
    pro:     { cornerMult: 0.95, straightMult: 0.97, accelMult: 0.96 },
    legend:  { cornerMult: 1.03, straightMult: 1.01, accelMult: 1.02 }
  };

  function computeSurfaceHeight(cy, lateral, halfW, bankAngle) {
    var normLat = Math.abs(lateral) / Math.max(0.5, halfW);
    var profileH = 0.03 * (1 - Math.min(1, normLat));
    if (normLat > 1.0 && normLat <= 1.32) {
      profileH = 0.035 * ((normLat - 1.0) / 0.32);
    } else if (normLat > 1.32) {
      profileH = 0.035 + 0.165 * Math.min(1.2, (normLat - 1.32) / 0.53);
    }
    return cy + profileH - lateral * Math.sin(bankAngle);
  }

  function sampleSplineAtDist(track, dist) {
    var samples = track.samples;
    var n = samples.length;
    if (!n) return null;

    var clamped = Math.max(0, Math.min(track.totalLength, dist));
    var lo = 0;
    var hi = n - 1;
    while (lo + 1 < hi) {
      var mid = (lo + hi) >> 1;
      if (samples[mid].dist <= clamped) lo = mid;
      else hi = mid;
    }

    var s0 = samples[lo];
    var s1 = samples[Math.min(n - 1, lo + 1)];
    var segDist = Math.max(0.0001, s1.dist - s0.dist);
    var t = s1 === s0 ? 0 : Math.max(0, Math.min(1, (clamped - s0.dist) / segDist));

    var px = s0.pos.x + (s1.pos.x - s0.pos.x) * t;
    var py = s0.pos.y + (s1.pos.y - s0.pos.y) * t;
    var pz = s0.pos.z + (s1.pos.z - s0.pos.z) * t;

    var hx = s0.horizTan.x + (s1.horizTan.x - s0.horizTan.x) * t;
    var hz = s0.horizTan.z + (s1.horizTan.z - s0.horizTan.z) * t;
    var hLen = Math.hypot(hx, hz) || 1;
    hx /= hLen;
    hz /= hLen;

    var rx = s0.right.x + (s1.right.x - s0.right.x) * t;
    var rz = s0.right.z + (s1.right.z - s0.right.z) * t;
    var rLen = Math.hypot(rx, rz) || 1;
    rx /= rLen;
    rz /= rLen;

    return {
      dist: clamped,
      x: px,
      y: py,
      z: pz,
      tanX: hx,
      tanZ: hz,
      rightX: rx,
      rightZ: rz,
      width: s0.width + (s1.width - s0.width) * t,
      curvature: s0.curvature + (s1.curvature - s0.curvature) * t,
      bankAngle: s0.bankAngle + (s1.bankAngle - s0.bankAngle) * t,
      slope: s0.slope + (s1.slope - s0.slope) * t,
      surfaceId: t < 0.5 ? s0.surfaceId : s1.surfaceId
    };
  }

  function buildRivalPool(playerCarDef) {
    var cars = (G.CARS || []).slice();
    var others = cars.filter(function (c) { return c.id !== playerCarDef.id; });
    others.sort(function (a, b) {
      var sa = ((a.stats && a.stats.power) || 90) + ((a.stats && a.stats.handling) || 90);
      var sb = ((b.stats && b.stats.power) || 90) + ((b.stats && b.stats.handling) || 90);
      return sb - sa;
    });

    var pool = [];
    // Lead driver from each rival constructor
    for (var i = 0; i < others.length; i++) {
      pool.push({ carDef: others[i], driverIdx: 0 });
    }
    // Player's own constructor teammate
    if (playerCarDef.drivers && playerCarDef.drivers.length > 1) {
      var mateIdx = (playerCarDef.activeDriverIdx || 0) === 0 ? 1 : 0;
      pool.push({ carDef: playerCarDef, driverIdx: mateIdx });
    }
    // Second drivers from top constructors in case a larger grid is requested
    for (var j = 0; j < others.length; j++) {
      if (others[j].drivers && others[j].drivers.length > 1) {
        pool.push({ carDef: others[j], driverIdx: 1 });
      }
    }
    return pool;
  }

  function BotManager(trackInstance, playerCarDef, playerTyreDef, settings) {
    this.track = trackInstance;
    this.playerCar = playerCarDef;
    this.playerTyre = playerTyreDef;
    this.settings = settings || {};
    this.group = new THREE.Group();
    this.bots = [];

    var requestedBots = this.settings.botCount !== undefined ? parseInt(this.settings.botCount, 10) : 7;
    if (!isFinite(requestedBots) || requestedBots < 0) requestedBots = 7;
    this.botCount = Math.min(18, requestedBots);
    this.aiDifficulty = DIFFICULTY_PRESETS[this.settings.aiDifficulty] ? this.settings.aiDifficulty : 'pro';
    this.diffCfg = DIFFICULTY_PRESETS[this.aiDifficulty];

    this.totalCars = this.botCount + 1;
    this.playerGridSlot = this.botCount === 0
      ? 0
      : Math.min(this.totalCars - 1, Math.max(1, Math.floor(this.totalCars * 0.65)));

    this.frontRowDist = Math.max(24, Math.min(39, trackInstance.samples[13] ? trackInstance.samples[13].dist : 36));
    this.slotStep = this.totalCars <= 1
      ? 0
      : Math.min(3.15, Math.max(2.6, (this.frontRowDist - 4.0) / Math.max(9, this.totalCars - 1)));

    this.impactCooldown = 0;
    this.playerSpawn = this.computeGridTransform(this.playerGridSlot);

    this.spawnGridBots();
  }

  BotManager.prototype.computeGridTransform = function (slotIdx) {
    var dist = this.botCount === 0
      ? Math.min(14, this.frontRowDist)
      : Math.max(3.5, this.frontRowDist - slotIdx * this.slotStep);
    var sp = sampleSplineAtDist(this.track, dist);
    var halfW = sp.width * 0.5;
    var lat = this.botCount === 0
      ? 0
      : ((slotIdx % 2 === 0) ? -1 : 1) * Math.min(2.45, halfW * 0.37);
    var y = computeSurfaceHeight(sp.y, lat, halfW, sp.bankAngle);
    var yaw = Math.atan2(-sp.tanX, -sp.tanZ);

    return {
      dist: dist,
      lateral: lat,
      x: sp.x + sp.rightX * lat,
      y: y + 0.03,
      z: sp.z + sp.rightZ * lat,
      yaw: yaw,
      slope: sp.slope,
      bankAngle: sp.bankAngle
    };
  };

  BotManager.prototype.applyPlayerGridStart = function (phys) {
    if (!phys || !this.playerSpawn) return;
    var p = this.playerSpawn;
    phys.pos.set(p.x, p.y, p.z);
    phys.vel.set(0, 0, 0);
    phys.yaw = p.yaw;
    phys.yawRate = 0;
    phys.trackDist = p.dist;
    phys.maxTrackDist = p.dist;
    var q = this.track.queryAt(p.x, p.z);
    phys.sampleIdx = q.sampleIdx;
    phys.surfaceId = q.surfaceId;
  };

  BotManager.prototype.spawnGridBots = function () {
    if (this.botCount <= 0) return;

    var pool = buildRivalPool(this.playerCar);
    var aiSlots = [];
    for (var s = 0; s < this.totalCars; s++) {
      if (s !== this.playerGridSlot) aiSlots.push(s);
    }

    var botTyre = this.playerTyre;
    if (this.track.weather && this.track.weather.forceWetRoad && G.getTyre) {
      botTyre = G.getTyre(this.track.weather.id === 'storm' ? 'full_wet' : 'inter_wet');
    }

    for (var b = 0; b < this.botCount; b++) {
      var pick = pool[b % pool.length];
      var botCarDef = Object.assign({}, pick.carDef, { activeDriverIdx: pick.driverIdx });
      var driver = G.getActiveDriver
        ? G.getActiveDriver(botCarDef)
        : (botCarDef.drivers && botCarDef.drivers[pick.driverIdx]) || { name: 'Rival #' + (b + 1), code: 'BOT', number: String(b + 2), helmetColor: '#38bdf8' };

      var slot = aiSlots[b];
      var spawn = this.computeGridTransform(slot);
      var statPow = (botCarDef.stats && botCarDef.stats.power) ? botCarDef.stats.power : 90;
      var statHand = (botCarDef.stats && botCarDef.stats.handling) ? botCarDef.stats.handling : 90;
      var perfFactor = 0.94 + ((statPow + statHand - 180) / 40) * 0.06;

      var mesh = (typeof G.createExteriorCar === 'function')
        ? G.createExteriorCar(botCarDef, botTyre, { isBot: true })
        : new THREE.Group();

      mesh.position.set(spawn.x, spawn.y, spawn.z);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = spawn.yaw;
      this.group.add(mesh);

      this.bots.push({
        id: 'bot_' + b + '_' + driver.code,
        carDef: botCarDef,
        driver: driver,
        tyreDef: botTyre,
        gridSlot: slot,
        dist: spawn.dist,
        lateral: spawn.lateral,
        targetLateral: spawn.lateral,
        speed: 0,
        latVel: 0,
        yaw: spawn.yaw,
        pitch: 0,
        roll: spawn.bankAngle,
        steerAngle: 0,
        pos: new THREE.Vector3(spawn.x, spawn.y, spawn.z),
        drsActive: false,
        reactionDelay: 0.04 + slot * 0.015 + (b % 3) * 0.025,
        skill: perfFactor * (0.985 + ((b * 37) % 11) * 0.003),
        laneBias: ((b % 2 === 0) ? -1 : 1) * (0.25 + (b % 3) * 0.25),
        finished: false,
        finishTime: null,
        mesh: mesh
      });
    }
  };

  BotManager.prototype.step = function (dt, raceActive, stageTimer, playerPhys) {
    if (!this.bots.length) return;
    this.impactCooldown = Math.max(0, this.impactCooldown - dt);

    var weather = this.track.weather;
    var weatherGripScale = 1.0 - (weather ? (weather.gripPenalty || 0) * 0.65 : 0);
    var isWetRace = !!(weather && weather.forceWetRoad);
    var diff = this.diffCfg;
    var finishDist = this.track.finishDist || (this.track.totalLength * 0.96);
    var maxSplineDist = Math.max(10, this.track.totalLength - 4);

    for (var i = 0; i < this.bots.length; i++) {
      var bot = this.bots[i];
      var sCur = sampleSplineAtDist(this.track, bot.dist);
      if (!sCur) continue;

      if (!raceActive) {
        bot.speed = 0;
        bot.latVel = 0;
        bot.steerAngle = 0;
        bot.drsActive = false;
        continue;
      }

      if (stageTimer < bot.reactionDelay) {
        bot.speed = 0;
        continue;
      }

      // Sample curvature lookahead down the track
      var s26 = sampleSplineAtDist(this.track, bot.dist + 26);
      var s58 = sampleSplineAtDist(this.track, bot.dist + 58);
      var s98 = sampleSplineAtDist(this.track, bot.dist + 98);
      var s140 = sampleSplineAtDist(this.track, bot.dist + 140);

      var maxCurv = Math.max(
        Math.abs(sCur.curvature),
        Math.abs(s26.curvature) * 0.96,
        Math.abs(s58.curvature) * 0.90,
        Math.abs(s98.curvature) * 0.78,
        Math.abs(s140.curvature) * 0.62
      );

      var surfGrip = (sCur.surfaceId === 'wet_tarmac' || sCur.surfaceId === 'puddle') ? 0.86 : 1.0;
      var latGMax = 2.55 * diff.cornerMult * bot.skill * weatherGripScale * surfGrip;
      var cornerSpeed = maxCurv > 0.0018
        ? Math.sqrt((latGMax * 9.81) / maxCurv)
        : 98.0;

      var topSpeed = 91.5 * diff.straightMult * bot.skill;
      var onDrsZone = !isWetRace && sCur.surfaceId === 'drs_zone';
      bot.drsActive = !bot.finished && onDrsZone && bot.speed > 28 && maxCurv < 0.007;
      if (bot.drsActive) {
        topSpeed *= 1.045;
      }

      var targetSpeed = Math.min(topSpeed, Math.max(17.5, cornerSpeed));
      if (bot.finished) {
        targetSpeed = 38.0;
      }

      // Inside apex racing line from upcoming corner
      var halfW = sCur.width * 0.5;
      var apexShift = Math.max(-1, Math.min(1, s58.curvature * 30)) * (sCur.width * 0.28);
      var desiredLat = apexShift + bot.laneBias;

      // Traffic awareness & wheel-to-wheel overtaking scan (against all bots + player)
      var slowAheadSpeed = Infinity;
      var blockerCountLeft = 0;
      var blockerCountRight = 0;
      var blockedAhead = false;
      var pDist = playerPhys ? playerPhys.trackDist : -999;
      var pLat = 0;
      if (playerPhys) {
        var dxp = playerPhys.pos.x - sCur.x;
        var dzp = playerPhys.pos.z - sCur.z;
        pLat = dxp * sCur.rightX + dzp * sCur.rightZ;
      }

      for (var k = -1; k < this.bots.length; k++) {
        if (k === i) continue;
        var oDist, oLat, oSpd;
        if (k === -1) {
          if (!playerPhys) continue;
          oDist = pDist;
          oLat = pLat;
          oSpd = playerPhys.speedMs || 0;
        } else {
          oDist = this.bots[k].dist;
          oLat = this.bots[k].lateral;
          oSpd = this.bots[k].speed;
        }

        var dAhead = oDist - bot.dist;
        if (dAhead > -2.0 && dAhead < 25.0) {
          if (oLat < desiredLat) blockerCountLeft++;
          else blockerCountRight++;

          if (Math.abs(oLat - bot.lateral) < 2.2 && oSpd < bot.speed + 5.0) {
            blockedAhead = true;
            if (dAhead > 0.2 && dAhead < 7.2 && Math.abs(oLat - bot.lateral) < 1.65) {
              slowAheadSpeed = Math.min(slowAheadSpeed, Math.max(5.0, oSpd * 0.94));
            }
          }
        }
      }

      if (blockedAhead) {
        var maxPassLat = halfW * 0.68;
        var passLeft = oClearLat(this.bots, i, bot.dist, desiredLat - 3.2, playerPhys, pDist, pLat);
        var passRight = oClearLat(this.bots, i, bot.dist, desiredLat + 3.2, playerPhys, pDist, pLat);
        var chosenSide = (passLeft && !passRight) ? -1 : ((passRight && !passLeft) ? 1 : (blockerCountLeft <= blockerCountRight ? -1 : 1));
        desiredLat = Math.max(-maxPassLat, Math.min(maxPassLat, bot.lateral + chosenSide * 3.1));
      }

      if (slowAheadSpeed < targetSpeed) {
        targetSpeed = slowAheadSpeed;
      }

      // Clamp racing line cleanly inside track white lines
      var trackSafeHalf = halfW * 0.84;
      desiredLat = Math.max(-trackSafeHalf, Math.min(trackSafeHalf, desiredLat));
      bot.targetLateral = desiredLat;

      // Longitudinal acceleration / carbon braking
      if (bot.speed < targetSpeed) {
        var accel = 16.5 * diff.accelMult * bot.skill * (1.0 - 0.52 * Math.min(1, bot.speed / 95));
        bot.speed = Math.min(targetSpeed, bot.speed + Math.max(2.2, accel) * dt);
      } else {
        var decel = 31.5;
        bot.speed = Math.max(targetSpeed, bot.speed - decel * dt);
      }

      // Advance longitudinal distance along spline
      bot.dist = Math.min(maxSplineDist, bot.dist + bot.speed * dt);
      if (!bot.finished && bot.dist >= finishDist) {
        bot.finished = true;
        bot.finishTime = stageTimer;
      }

      // Lateral steering toward desired racing line
      var prevLat = bot.lateral;
      var latErr = bot.targetLateral - bot.lateral;
      var maxLatRate = Math.min(6.2, 2.2 + bot.speed * 0.09);
      var desiredLatVel = Math.max(-maxLatRate, Math.min(maxLatRate, latErr * 3.4));
      bot.latVel += (desiredLatVel - bot.latVel) * Math.min(1, dt * 8.5);
      bot.lateral = Math.max(-halfW * 0.88, Math.min(halfW * 0.88, bot.lateral + bot.latVel * dt));

      var sNew = sampleSplineAtDist(this.track, bot.dist);
      var yNew = computeSurfaceHeight(sNew.y, bot.lateral, sNew.width * 0.5, sNew.bankAngle);
      bot.pos.set(sNew.x + sNew.rightX * bot.lateral, yNew + 0.03, sNew.z + sNew.rightZ * bot.lateral);

      var splineYaw = Math.atan2(-sNew.tanX, -sNew.tanZ);
      var dLatRate = (bot.lateral - prevLat) / Math.max(0.0001, dt);
      var headingSlip = Math.atan2(dLatRate, Math.max(6.0, bot.speed));
      var targetYaw = splineYaw - headingSlip * 0.65;
      bot.yaw = targetYaw;

      bot.pitch = -sNew.slope * 0.45;
      bot.roll = sNew.bankAngle + Math.max(-0.04, Math.min(0.04, sNew.curvature * bot.speed * 0.015));

      var wb = (bot.carDef && bot.carDef.wheelbase) || 3.4;
      var steerRaw = -sNew.curvature * wb * 1.15 - (latErr * 0.045);
      bot.steerAngle = Math.max(-0.46, Math.min(0.46, steerRaw));
    }

    // Resolve Bot-vs-Bot & Player-vs-Bot collisions
    this.resolveCollisions(dt, playerPhys);
  };

  function oClearLat(bots, selfIdx, dist, candLat, playerPhys, pDist, pLat) {
    for (var k = -1; k < bots.length; k++) {
      if (k === selfIdx) continue;
      var oDist = k === -1 ? pDist : bots[k].dist;
      var oLat = k === -1 ? pLat : bots[k].lateral;
      if (k === -1 && !playerPhys) continue;
      if (Math.abs(oDist - dist) < 6.0 && Math.abs(oLat - candLat) < 2.15) return false;
    }
    return true;
  }

  BotManager.prototype.resolveCollisions = function (dt, playerPhys) {
    var n = this.bots.length;
    // 1. Bot vs Bot smooth separation
    for (var i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) {
        var a = this.bots[i];
        var b = this.bots[j];
        var dLong = a.dist - b.dist;
        var dLat = a.lateral - b.lateral;
        if (Math.abs(dLong) < 4.5 && Math.abs(dLat) < 1.95) {
          var ovLong = 4.5 - Math.abs(dLong);
          var ovLat = 1.95 - Math.abs(dLat);
          if (ovLat < ovLong) {
            var sLat = dLat >= 0 ? 1 : -1;
            var pushLat = ovLat * 0.5;
            a.lateral += sLat * pushLat;
            b.lateral -= sLat * pushLat;
          } else {
            var lead = dLong >= 0 ? a : b;
            var trail = dLong >= 0 ? b : a;
            var sep = ovLong * 0.5;
            lead.dist += sep;
            trail.dist = Math.max(0, trail.dist - sep);
            if (trail.speed > lead.speed) {
              var avg = (lead.speed + trail.speed) * 0.5;
              lead.speed = Math.min(98, avg + 1.0);
              trail.speed = Math.max(0, avg - 1.5);
            }
          }
        }
      }
    }

    // 2. Player vs Bot F1 wheel-to-wheel / nose-to-tail collision
    if (!playerPhys) return;
    for (var bIdx = 0; bIdx < n; bIdx++) {
      var bot = this.bots[bIdx];
      var dx = playerPhys.pos.x - bot.pos.x;
      var dz = playerPhys.pos.z - bot.pos.z;
      if (dx * dx + dz * dz > 36) continue; // Quick broad-phase skip > 6m

      var sinB = Math.sin(bot.yaw);
      var cosB = Math.cos(bot.yaw);
      var fwdX = -sinB, fwdZ = -cosB;
      var rgtX = cosB, rgtZ = -sinB;

      var dLongP = dx * fwdX + dz * fwdZ;
      var dLatP = dx * rgtX + dz * rgtZ;

      var hitLong = 4.15;
      var hitLat = 1.85;

      if (Math.abs(dLongP) < hitLong && Math.abs(dLatP) < hitLat) {
        var ovLongP = hitLong - Math.abs(dLongP);
        var ovLatP = hitLat - Math.abs(dLatP);

        var botVelX = fwdX * bot.speed;
        var botVelZ = fwdZ * bot.speed;
        var nX, nZ, pen;

        if (ovLatP < ovLongP * 0.85) {
          var sgnLat = dLatP >= 0 ? 1 : -1;
          nX = rgtX * sgnLat;
          nZ = rgtZ * sgnLat;
          pen = ovLatP;

          playerPhys.pos.x += nX * pen * 0.65;
          playerPhys.pos.z += nZ * pen * 0.65;
          bot.lateral -= sgnLat * pen * 0.35;
        } else {
          var sgnLong = dLongP >= 0 ? 1 : -1;
          nX = fwdX * sgnLong;
          nZ = fwdZ * sgnLong;
          pen = ovLongP;

          playerPhys.pos.x += nX * pen * 0.60;
          playerPhys.pos.z += nZ * pen * 0.60;
          bot.dist = Math.max(0, bot.dist - sgnLong * pen * 0.40);
        }

        // Relative velocity along contact normal (Player - Bot)
        var relVx = playerPhys.vel.x - botVelX;
        var relVz = playerPhys.vel.z - botVelZ;
        var relVn = relVx * nX + relVz * nZ;

        if (relVn < 0) {
          var restitution = 0.32;
          var impulse = -(1 + restitution) * relVn;
          playerPhys.vel.x += nX * impulse * 0.62;
          playerPhys.vel.z += nZ * impulse * 0.62;
          bot.speed = Math.max(0, Math.min(98, bot.speed - (impulse * (nX * fwdX + nZ * fwdZ)) * 0.38));

          var impactSpeed = Math.abs(relVn);
          if (impactSpeed > 3.2 && this.impactCooldown <= 0) {
            var str = Math.min(1.0, impactSpeed / 20);
            playerPhys.impactEvent = Math.max(playerPhys.impactEvent || 0, str);
            if (G.Audio && G.Audio.playImpact) G.Audio.playImpact(str);
            this.impactCooldown = 0.18;
          }
        }
      }
    }
  };

  BotManager.prototype.updateVisuals = function (dt, nowSec) {
    if (!this.bots.length) return;
    for (var i = 0; i < this.bots.length; i++) {
      var bot = this.bots[i];
      var m = bot.mesh;
      if (!m) continue;

      m.position.copy(bot.pos);
      m.rotation.set(0, 0, 0);
      m.rotateY(bot.yaw);
      m.rotateX(bot.pitch);
      m.rotateZ(bot.roll);

      if (m.userData && m.userData.wheels) {
        var wheels = m.userData.wheels;
        var sSign = m.userData.spinSign !== undefined ? m.userData.spinSign : -1;
        for (var w = 0; w < wheels.length; w++) {
          var wh = wheels[w];
          if (wh.isFront && wh.steer) wh.steer.rotation.y = bot.steerAngle;
          if (wh.spin) wh.spin.rotation.x += ((bot.speed * dt) / (wh.radius || 0.332)) * sSign;
        }
      }
      if (m.userData && m.userData.drsFlap) {
        m.userData.drsFlap.rotation.x = bot.drsActive ? 0.08 : 0.42;
      }
      if (m.userData && m.userData.rainLightMat) {
        var blinkOn = Math.floor((nowSec || 0) * 6) % 2 === 0;
        m.userData.rainLightMat.color.setHex(blinkOn ? 0xef4444 : 0x550808);
      }
    }
  };

  BotManager.prototype.getStandings = function (playerPhys, stageTimer, playerFinished, playerFinishTime) {
    var finishDist = this.track.finishDist || (this.track.totalLength * 0.96);
    var pCar = this.playerCar;
    var pDrv = G.getActiveDriver
      ? G.getActiveDriver(pCar)
      : { code: 'YOU', name: 'Player', number: '1' };

    var racers = [];
    var pDist = playerPhys ? playerPhys.trackDist : this.playerSpawn.dist;
    var pSpeed = playerPhys ? Math.max(12, playerPhys.speedMs || 0) : 12;

    racers.push({
      code: pDrv.code || 'YOU',
      name: pDrv.name || 'You',
      number: pDrv.number || '1',
      teamName: pCar.shortName || 'PLAYER',
      color: pCar.bodyColor || '#e10600',
      isPlayer: true,
      dist: pDist,
      speed: pSpeed,
      finished: !!playerFinished || pDist >= finishDist,
      finishTime: playerFinishTime || null
    });

    for (var i = 0; i < this.bots.length; i++) {
      var b = this.bots[i];
      racers.push({
        code: b.driver.code || ('B' + (i + 1)),
        name: b.driver.name || ('Rival ' + (i + 1)),
        number: b.driver.number || String(i + 2),
        teamName: b.carDef.shortName || 'TEAM',
        color: b.carDef.bodyColor || '#38bdf8',
        isPlayer: false,
        dist: b.dist,
        speed: Math.max(12, b.speed),
        finished: b.finished,
        finishTime: b.finishTime
      });
    }

    racers.sort(function (a, b) {
      if (a.finished && b.finished) {
        var ta = a.finishTime !== null ? a.finishTime : 99999;
        var tb = b.finishTime !== null ? b.finishTime : 99999;
        return ta - tb;
      }
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.dist - a.dist;
    });

    var leader = racers[0];
    var playerPos = 1;
    var entries = [];

    for (var r = 0; r < racers.length; r++) {
      var rec = racers[r];
      var pos = r + 1;
      if (rec.isPlayer) playerPos = pos;

      var gapStr = 'LEADER';
      if (pos > 1) {
        if (rec.finished && leader.finished && rec.finishTime !== null && leader.finishTime !== null) {
          gapStr = '+' + Math.max(0.01, rec.finishTime - leader.finishTime).toFixed(2) + 's';
        } else {
          var gapM = Math.max(0, leader.dist - rec.dist);
          var gapSec = gapM / Math.max(18, (leader.speed + rec.speed) * 0.5);
          gapStr = '+' + (gapSec < 10 ? gapSec.toFixed(1) : Math.round(gapSec)) + 's';
        }
      }

      entries.push({
        pos: pos,
        code: rec.code,
        name: rec.name,
        number: rec.number,
        teamName: rec.teamName,
        color: rec.color,
        isPlayer: rec.isPlayer,
        gapStr: gapStr,
        dist: rec.dist,
        finished: rec.finished,
        finishTime: rec.finishTime
      });
    }

    return {
      playerPos: playerPos,
      totalCars: racers.length,
      entries: entries
    };
  };

  G.BotManager = BotManager;
  G.sampleSplineAtDist = sampleSplineAtDist;
})(window.GroupBRally);
