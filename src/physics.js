/**
 * APEX FORMULA GP — 120 Hz Formula 1 Vehicle Physics Engine
 * Models Speed-Squared Venturi Ground-Effect Downforce, 8-Speed Seamless Gearbox,
 * 12,500 RPM Hybrid V6 Powertrain, Active DRS Drag Reduction, MGU-K ERS Overtake Boost
 * & Regenerative Braking Harvest, Carbon-Ceramic Brakes, Tyre Thermal/Wear Window,
 * and FIA Track-Limit / Barrier Physics.
 */
window.GroupBRally = window.GroupBRally || {};

(function (G) {
  'use strict';

  var GRAVITY = 9.81;

  function FormulaPhysics(carDef, tyreDef, trackInstance, settings) {
    this.car = carDef;
    this.tyre = tyreDef;
    this.track = trackInstance;
    this.settings = settings || {};
    this.weather = trackInstance.weather || (G.getWeather ? G.getWeather(this.settings.weather, trackInstance.def) : null);

    this.reset();
  }

  FormulaPhysics.prototype.reset = function () {
    var startSample = this.track.samples[3];
    var yaw = Math.atan2(-startSample.horizTan.x, -startSample.horizTan.z);

    this.pos = new THREE.Vector3(startSample.pos.x, startSample.pos.y + 0.03, startSample.pos.z);
    this.vel = new THREE.Vector3(0, 0, 0);
    this.yaw = yaw;
    this.yawRate = 0;

    this.steerAngle = 0;
    this.steerWheelVis = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = false; // Bound to ERS Overtake Deploy

    this.gear = 1;
    this.rpm = this.car.idleRpm || 4000;
    this.boost = 0;
    this.shiftCooldown = 0;

    // Formula 1 Aero & Hybrid systems
    this.drsAvailable = false;
    this.drsActive = false;
    this.ersEnergy = 1.0;
    this.ersActive = false;
    this.aeroDownforceKg = 0;
    this.drsOpenTime = 0;
    this.ersUsedTime = 0;
    this.onKerb = false;

    // Suspension & load transfer
    this.pitch = 0;
    this.roll = 0;
    this.vertVel = 0;
    this.airborne = false;
    this.loadFactor = 1.0;
    this.longG = 0;
    this.latG = 0;

    // Tyre thermal & degradation state (warmed out of tyre blankets ~72 C)
    var ambient = this.track.def.biome === 'night_street' ? 24 : 32;
    this.ambientTemp = ambient;
    this.tyreTemp = 72;
    this.tyreHealth = 1.0;

    // Track progress & telemetry
    this.sampleIdx = 3;
    this.trackDist = startSample.dist;
    this.maxTrackDist = startSample.dist;
    this.surfaceId = startSample.surfaceId;
    this.effectiveGrip = 1.25;
    this.speedMs = 0;
    this.speedKmh = 0;
    this.slipAngleDeg = 0;
    this.maxDriftDeg = 0;
    this.topSpeedKmh = 0;
    this.slipIntensity = 0;
    this.offRoad = 0;
    this.justSplashed = false;
    this.splashCooldown = 0;
    this.impactEvent = 0;
    this.offTrackPenaltyCount = 0;
    this.wasWayOffTrack = false;
  };

  FormulaPhysics.prototype.shiftUp = function () {
    if (this.gear < this.car.gearRatios.length && this.shiftCooldown <= 0) {
      this.gear++;
      this.shiftCooldown = 0.08;
      if (G.Audio && G.Audio.playShiftPop) G.Audio.playShiftPop();
    }
  };

  FormulaPhysics.prototype.shiftDown = function () {
    if (this.gear > -1 && this.shiftCooldown <= 0) {
      this.gear--;
      if (this.gear === 0) this.gear = -1;
      this.shiftCooldown = 0.08;
      if (G.Audio && G.Audio.playShiftPop) G.Audio.playShiftPop();
    }
  };

  FormulaPhysics.prototype.recoverToTrack = function () {
    var s = this.track.samples[Math.max(2, this.sampleIdx)];
    this.pos.set(s.pos.x, s.pos.y + 0.12, s.pos.z);
    this.vel.set(0, 0, 0);
    this.yaw = Math.atan2(-s.horizTan.x, -s.horizTan.z);
    this.yawRate = 0;
    this.vertVel = 0;
    this.pitch = 0;
    this.roll = 0;
    this.gear = 1;
    this.rpm = this.car.idleRpm || 4000;
    this.boost = 0;
    this.drsActive = false;
    this.ersActive = false;
  };

  FormulaPhysics.prototype.step = function (input, dt, raceActive) {
    var car = this.car;
    var tyre = this.tyre;
    var track = this.track;

    this.justSplashed = false;
    this.impactEvent = 0;
    this.splashCooldown = Math.max(0, this.splashCooldown - dt);
    this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);

    // 1. Track spline & surface lookup
    var q = track.queryAt(this.pos.x, this.pos.z, this.sampleIdx);
    this.sampleIdx = q.sampleIdx;
    this.trackDist = q.dist;
    if (q.dist > this.maxTrackDist) this.maxTrackDist = q.dist;
    this.surfaceId = q.surfaceId;
    this.offRoad = q.offRoad;
    this.onKerb = (q.surfaceId === 'kerb_zone') || (q.offRoad > 0.015 && q.offRoad < 0.36);

    var surf = G.SURFACES[q.surfaceId] || G.SURFACES.tarmac;

    // FIA Track-Limits warning counter when all 4 wheels stray outside white line
    if (q.offRoad > 0.45) {
      if (!this.wasWayOffTrack) {
        this.wasWayOffTrack = true;
        this.offTrackPenaltyCount++;
      }
    } else if (q.offRoad < 0.12) {
      this.wasWayOffTrack = false;
    }

    // Input smoothing
    var sens = this.settings.steerSens !== undefined ? this.settings.steerSens : 1.0;
    var targetThrottle = raceActive ? input.throttle : (input.throttle * 0.72);
    var targetBrake = raceActive ? input.brake : 0;
    var ersButton = raceActive ? !!input.handbrake : false;

    this.throttle += (targetThrottle - this.throttle) * Math.min(1, dt * 18);
    this.brake += (targetBrake - this.brake) * Math.min(1, dt * 20);

    var sinY = Math.sin(this.yaw);
    var cosY = Math.cos(this.yaw);
    var fwdX = -sinY, fwdZ = -cosY;
    var rgtX = cosY, rgtZ = -sinY;

    var vFwd = this.vel.x * fwdX + this.vel.z * fwdZ;
    var vRgt = this.vel.x * rgtX + this.vel.z * rgtZ;
    var speed = Math.hypot(vFwd, vRgt);
    this.speedMs = speed;
    this.speedKmh = speed * 3.6;
    if (this.speedKmh > this.topSpeedKmh) this.topSpeedKmh = this.speedKmh;

    // 2. ERS Overtake Deploy & Regenerative MGU-K Braking Harvest
    if (raceActive && ersButton && this.throttle > 0.25 && this.ersEnergy > 0.02) {
      this.ersActive = true;
      this.ersEnergy = Math.max(0, this.ersEnergy - 0.175 * dt);
      this.ersUsedTime += dt;
    } else {
      this.ersActive = false;
      if (raceActive && speed > 10) {
        if (this.brake > 0.12) {
          this.ersEnergy = Math.min(1.0, this.ersEnergy + 0.26 * this.brake * dt);
        } else if (this.throttle < 0.08) {
          this.ersEnergy = Math.min(1.0, this.ersEnergy + 0.065 * dt);
        } else {
          this.ersEnergy = Math.min(1.0, this.ersEnergy + 0.015 * dt);
        }
      }
    }
    this.handbrake = this.ersActive;

    // 3. Active DRS (Drag Reduction System) in GP DRS zones
    var isArcade = (this.settings.assists || 'arcade') === 'arcade';
    var assistMode = this.settings.assists || 'arcade';
    var isWet = this.weather && this.weather.forceWetRoad;
    this.drsAvailable = (q.surfaceId === 'drs_zone') && (!isWet || isArcade);
    this.drsActive = raceActive && this.drsAvailable && this.throttle > 0.60 && this.brake < 0.08 && Math.abs(this.slipAngleDeg) < 14 && speed > 28;
    if (this.drsActive) this.drsOpenTime += dt;

    // 4. Precision High-Speed F1 Steering Geometry
    var speedSteerLimit = isArcade
      ? 1.0 / (1.0 + (speed / 72.0) * (speed / 72.0))
      : 1.0 / (1.0 + (speed / 48.0) * (speed / 48.0));
    var maxSteer = car.maxSteerAngle * ((isArcade ? 0.56 : 0.34) + (isArcade ? 0.44 : 0.66) * speedSteerLimit);

    var counterAssist = 0;
    if (!isArcade && assistMode !== 'off' && speed > 8) {
      var slipDir = Math.atan2(vRgt, Math.max(2, Math.abs(vFwd)));
      var assistWeight = assistMode === 'medium' ? 0.40 : 0.18;
      counterAssist = Math.max(-0.20, Math.min(0.20, -slipDir * assistWeight));
    }

    var desiredSteer = input.steer * maxSteer * sens + counterAssist;
    desiredSteer = Math.max(-car.maxSteerAngle, Math.min(car.maxSteerAngle, desiredSteer));
    var steerRate = car.steerSpeed * tyre.turnInSharpness * (isArcade ? 1.45 : 1.05);
    this.steerAngle += (desiredSteer - this.steerAngle) * Math.min(1, dt * steerRate);

    var kerbKick = this.onKerb ? Math.sin(q.dist * 11.5) * Math.min(0.055, speed * 0.0012) : 0;
    this.steerWheelVis += (this.steerAngle * 1.18 + kerbKick - this.steerWheelVis) * Math.min(1, dt * 18);

    // 5. Stiff Ground-Effect Suspension, Kerb Chatter & Elevation
    var roadBump = Math.sin(q.dist * surf.bumpFreq) * surf.bumpAmp * Math.min(1.2, speed / 35);
    if (this.onKerb) {
      roadBump += Math.sin(q.dist * 14.0) * 0.018 * Math.min(1.3, speed / 30);
    } else if (q.offRoad > 0.36) {
      roadBump += Math.sin(q.dist * 6.5) * 0.045 * Math.min(1.2, q.offRoad);
    }
    var targetY = q.groundY + roadBump;

    if (this.pos.y > targetY + 0.06) {
      this.airborne = true;
      this.vertVel -= GRAVITY * dt;
      this.pos.y += this.vertVel * dt;
      this.loadFactor = 0.0;
      if (this.pos.y <= targetY) {
        var impactVel = Math.abs(this.vertVel);
        this.pos.y = targetY;
        this.vertVel = 0;
        this.airborne = false;
        this.loadFactor = Math.min(1.75, 1.0 + impactVel * 0.12);
        if (impactVel > 2.5 && G.Audio && G.Audio.playImpact) {
          G.Audio.playImpact(Math.min(1.0, impactVel * 0.14));
          this.impactEvent = Math.min(1.0, impactVel * 0.14);
        }
      }
    } else {
      var prevY = this.pos.y;
      var requiredVertVel = (targetY - prevY) / dt;
      if (requiredVertVel < this.vertVel - 5.2 && speed > 32) {
        this.airborne = true;
        this.pos.y = prevY + this.vertVel * dt;
        this.loadFactor = 0.12;
      } else {
        this.airborne = false;
        this.vertVel = this.vertVel * 0.72 + Math.max(-14, Math.min(14, requiredVertVel)) * 0.28;
        this.pos.y = targetY;
        var vertAccel = (this.vertVel - requiredVertVel) / Math.max(0.01, dt);
        this.loadFactor = Math.max(0.45, Math.min(1.85, 1.0 - (q.slope * speed * 0.010) - vertAccel * 0.0018));
      }
    }

    // 6. 12,500 RPM Hybrid V6 Powertrain & 8-Speed Seamless Gearbox
    var wheelRadius = 0.355;
    // Calibrated GP effective final drive so 8th gear reaches 11,800 RPM cleanly around 330 km/h
    var effectiveFinalDrive = (car.finalDrive || 3.65) * 1.48;
    var currentRatio = this.gear === -1 ? -3.40 : car.gearRatios[Math.max(0, this.gear - 1)];
    var wheelRpm = (Math.abs(vFwd) / (2 * Math.PI * wheelRadius)) * 60;
    var coupledRpm = wheelRpm * Math.abs(currentRatio) * effectiveFinalDrive;

    var targetRpm = raceActive
      ? Math.max((car.idleRpm || 4000) + this.throttle * 2400, coupledRpm)
      : ((car.idleRpm || 4000) + this.throttle * (car.redlineRpm * 0.78));

    if (!raceActive) {
      targetRpm = Math.max(targetRpm, (car.idleRpm || 4000) + this.throttle * (car.redlineRpm * 0.84));
    }
    targetRpm = Math.min(car.redlineRpm, targetRpm);
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * (this.throttle > 0.2 ? 15 : 8.5));

    // Seamless automatic upshift/downshift
    if (raceActive && this.settings.transmission !== 'manual' && this.shiftCooldown <= 0) {
      if (this.gear >= 1 && this.rpm > car.redlineRpm * 0.94 && this.gear < car.gearRatios.length && vFwd > 5) {
        this.gear++;
        this.shiftCooldown = 0.09;
        if (G.Audio && G.Audio.playShiftPop) G.Audio.playShiftPop();
      } else if (this.gear > 1 && this.rpm < car.redlineRpm * 0.56 && (this.brake > 0.08 || this.throttle < 0.2)) {
        this.gear--;
        this.shiftCooldown = 0.09;
      } else if (this.gear === 1 && vFwd < 0.6 && this.brake > 0.45 && this.throttle < 0.1) {
        this.gear = -1;
        this.shiftCooldown = 0.25;
      } else if (this.gear === -1 && this.throttle > 0.25 && vFwd > -1.0) {
        this.gear = 1;
        this.shiftCooldown = 0.20;
      }
    }

    // MGU-H + Turbocharger + ERS Boost telemetry
    var rpmFrac = Math.max(0, (this.rpm - 3500) / Math.max(1000, car.redlineRpm - 3500));
    var ersBoostAdd = this.ersActive ? 0.55 : 0;
    var targetBoost = this.throttle * (car.maxBoostBar || 3.5) * Math.min(1.0, 0.35 + rpmFrac * 0.72) + ersBoostAdd;
    this.boost += (targetBoost - this.boost) * Math.min(1, dt * (targetBoost > this.boost ? (car.turboSpool || 9.2) : 8.5));

    var torqueCurve = 0.68 + 0.32 * Math.sin(Math.min(1, this.rpm / car.redlineRpm) * Math.PI * 0.88);
    var boostBonus = 0.82 + 0.26 * (this.boost / Math.max(1, car.maxBoostBar || 3.5));
    var ersMult = this.ersActive ? 1.22 : 1.0;
    var engineTorque = this.throttle * car.peakTorqueNm * torqueCurve * boostBonus * ersMult;
    if (this.rpm >= car.redlineRpm * 0.992) engineTorque *= 0.22;

    var driveForce = 0;
    var brakeForce = 0;
    if (raceActive) {
      if (this.gear === -1 && this.brake > 0.1 && vFwd <= 1.2) {
        driveForce = -this.brake * car.peakTorqueNm * 3.0 * effectiveFinalDrive / wheelRadius * 0.42;
      } else {
        driveForce = (engineTorque * Math.abs(currentRatio) * effectiveFinalDrive * 0.78) / wheelRadius;
        if (this.gear === -1) driveForce = -Math.abs(driveForce) * 0.45;
        if (vFwd < -0.5 && this.throttle > 0.1) {
          brakeForce = this.throttle * car.massKg * 18.0;
        } else {
          // Carbon-ceramic GP deceleration (~4.5G+ with aero downforce)
          brakeForce = this.brake * car.massKg * (isArcade ? 32.0 : 27.5);
        }
      }
    }

    // 7. Speed-Squared Venturi Aero Downforce + Pirelli-Compound Grip
    var tyreGripMult = tyre.surfaceGrip[q.surfaceId] || 1.0;
    var offRoadFactor = q.offRoad > 0.32
      ? Math.max(isArcade ? 0.90 : 0.72, 1.0 - (q.offRoad - 0.32) * (isArcade ? 0.12 : 0.38))
      : 1.0;

    // Tyre thermal envelope (85 - 108 C optimal operating window)
    var heatGen = (this.slipIntensity * 14.0 + (speed / 65) * 3.2) * dt;
    this.tyreTemp += heatGen - (this.tyreTemp - this.ambientTemp) * 0.022 * dt;
    this.tyreTemp = Math.max(this.ambientTemp, Math.min(130, this.tyreTemp));

    var mismatchPenalty = tyreGripMult < 0.75 ? 1.7 : 1.0;
    this.tyreHealth = Math.max(0.55, this.tyreHealth - tyre.wearRate * mismatchPenalty * (0.25 + this.slipIntensity) * dt);

    var tempDiff = Math.abs(this.tyreTemp - tyre.optimalTemp);
    var tempMod = Math.max(0.88, 1.04 - tempDiff * 0.0020);
    var wearMod = 0.76 + 0.24 * this.tyreHealth;
    var weatherMult = 1.0 - (this.weather ? (this.weather.gripPenalty || 0) : 0);

    var mu = surf.baseGrip * tyreGripMult * offRoadFactor * tempMod * wearMod * weatherMult;
    if (isArcade) {
      mu = Math.max(1.65 * weatherMult, mu * 1.38);
    } else if (assistMode === 'medium') {
      mu = Math.max(1.30 * weatherMult, mu * 1.15);
    }
    this.effectiveGrip = mu;

    // Wet rooster spray / puddle visor splash
    if ((q.surfaceId === 'puddle' && speed > 18 || q.surfaceId === 'wet_tarmac' && speed > 30) && this.splashCooldown <= 0 && !this.airborne) {
      this.justSplashed = true;
      this.splashCooldown = q.surfaceId === 'puddle' ? 1.8 : 4.2;
      if (q.surfaceId === 'puddle' && G.Audio && G.Audio.playSplash) G.Audio.playSplash();
    }

    // Venturi Ground-Effect Downforce (reduces slightly by 14% when DRS rear wing stalls)
    var drsDownforceScale = this.drsActive ? 0.86 : 1.0;
    var aeroDownforceKg = (car.aeroDownforce || 1.45) * 0.145 * speed * speed * drsDownforceScale;
    this.aeroDownforceKg = aeroDownforceKg;

    var mechanicalNormal = car.massKg * GRAVITY * this.loadFactor;
    var totalNormal = mechanicalNormal + aeroDownforceKg * GRAVITY;
    var hCg = 0.31; // Ultra-low GP center of gravity!
    var dWeightLong = car.massKg * (this.longG * GRAVITY) * (hCg / (car.wheelbase || 3.4));
    var fzFront = Math.max(mechanicalNormal * 0.20, totalNormal * (car.frontWeightBias || 0.45) - dWeightLong);
    var fzRear = Math.max(mechanicalNormal * 0.20, totalNormal * (1 - (car.frontWeightBias || 0.45)) + dWeightLong);

    var lf = (car.wheelbase || 3.4) * (1 - (car.frontWeightBias || 0.45));
    var lr = (car.wheelbase || 3.4) * (car.frontWeightBias || 0.45);
    var absFwd = Math.max(1.5, Math.abs(vFwd));

    if (!this.airborne) {
      var vRightFront = vRgt - this.yawRate * lf;
      var vRightRear = vRgt + this.yawRate * lr;

      var slipFront = Math.atan2(vRightFront, absFwd) + (vFwd >= 0 ? this.steerAngle : -this.steerAngle);
      var slipRear = Math.atan2(vRightRear, absFwd);

      this.slipAngleDeg = Math.atan2(vRgt, Math.max(2.5, Math.abs(vFwd))) * (180 / Math.PI);
      if (speed > 10 && Math.abs(this.slipAngleDeg) > this.maxDriftDeg) {
        this.maxDriftDeg = Math.min(85, Math.abs(this.slipAngleDeg));
      }

      function lateralCoeff(slip, peak) {
        var norm = slip / peak;
        return (1.68 * norm) / (1.0 + 0.68 * norm * norm);
      }

      var frontGripMax = mu * fzFront * 1.15;
      var rearGripMax = mu * fzRear * 1.18;

      var latForceF = -Math.max(-1.05, Math.min(1.05, lateralCoeff(slipFront, tyre.slipPeak))) * frontGripMax;
      var latForceR = -Math.max(-1.05, Math.min(1.05, lateralCoeff(slipRear, tyre.slipPeak))) * rearGripMax;

      var rearDrive = driveForce;
      var maxDriveR = rearGripMax * 1.08;
      if (Math.abs(rearDrive) > maxDriveR) {
        rearDrive = Math.sign(rearDrive) * maxDriveR;
        if (!isArcade) latForceR *= (assistMode === 'medium' ? 0.88 : 0.72);
      }

      // Brake bias 58% front / 42% rear
      var brkDir = vFwd >= 0 ? -1 : 1;
      var netLongF = brkDir * brakeForce * 0.58;
      var netLongR = rearDrive + brkDir * brakeForce * 0.42;

      if (Math.abs(vFwd) < 0.7 && this.throttle < 0.05 && this.brake > 0.1) {
        netLongF = 0; netLongR = 0;
        vFwd *= 0.5;
        vRgt *= 0.5;
      }

      // Rolling drag + F1 aero drag (reduced 27% when DRS is OPEN!)
      var offDrag = q.offRoad > 0.35 ? (q.offRoad - 0.35) * (isArcade ? 0.04 : 0.14) : 0;
      var rollDrag = (surf.rollingDrag + offDrag) * totalNormal * Math.sign(vFwd);
      var dragCoeff = this.drsActive ? 0.53 : 0.73;
      var aeroDrag = dragCoeff * vFwd * Math.abs(vFwd);

      var slopeGrav = -car.massKg * GRAVITY * q.slope * 0.85;
      var bankPull = car.massKg * GRAVITY * Math.sin(q.bankAngle) * 0.55;

      var fxTotal = netLongF + netLongR - rollDrag - aeroDrag + slopeGrav;
      var fyTotal = latForceF + latForceR + bankPull;

      var Iz = 0.21 * car.massKg * (car.wheelbase || 3.4) * (car.wheelbase || 3.4);
      var tauYaw = (-latForceF * lf + latForceR * lr);
      var yawDamp = isArcade ? 0.24 : (assistMode === 'medium' ? 0.20 : 0.08);
      tauYaw -= this.yawRate * Iz * yawDamp * 8.0;

      var axLocal = fxTotal / car.massKg;
      var ayLocal = fyTotal / car.massKg;
      this.longG = this.longG * 0.78 + (axLocal / GRAVITY) * 0.22;
      this.latG = this.latG * 0.78 + (ayLocal / GRAVITY) * 0.22;

      var newVFwd = vFwd + axLocal * dt;
      var newVRgt = vRgt + ayLocal * dt;

      if (isArcade) {
        newVRgt *= Math.max(0, 1 - dt * 13.5);
        if (q.offRoad > 0.45 && speed > 6) {
          var signLat = q.lateral > 0 ? 1 : -1;
          this.vel.x -= q.right.x * signLat * 6.5 * dt;
          this.vel.z -= q.right.z * signLat * 6.5 * dt;
        }
      } else if (assistMode === 'medium') {
        newVRgt *= Math.max(0, 1 - dt * 4.5);
      }

      if (speed < 1.2 && Math.abs(this.throttle) < 0.05) {
        newVRgt *= Math.max(0, 1 - dt * 10);
      }

      this.vel.x = newVFwd * fwdX + newVRgt * rgtX;
      this.vel.z = newVFwd * fwdZ + newVRgt * rgtZ;

      this.yawRate += (tauYaw / Iz) * dt;
      if (isArcade && speed > 1.8) {
        var steerNorm = this.steerAngle / Math.max(0.01, car.maxSteerAngle);
        var arcadeYawTarget = steerNorm * Math.min(2.65, 1.05 + speed * 0.042) * (vFwd >= 0 ? 1 : -1);
        this.yawRate += (arcadeYawTarget - this.yawRate) * Math.min(1, dt * 11.5);
      }
      var maxYaw = isArcade ? 2.8 : 3.2;
      this.yawRate = Math.max(-maxYaw, Math.min(maxYaw, this.yawRate));

      this.slipIntensity = Math.min(1.5, (Math.abs(slipFront) + Math.abs(slipRear)) * 1.4);
    } else {
      this.vel.x *= (1 - 0.10 * dt);
      this.vel.z *= (1 - 0.10 * dt);
      this.slipIntensity = 0;
    }

    // 8. Position & Yaw integration
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.yaw += this.yawRate * dt;

    // Stiff GP suspension pitch/roll
    var targetPitch = Math.max(-0.04, Math.min(0.04, -this.longG * 0.012 + q.slope * 0.45));
    var targetRoll = Math.max(-0.05, Math.min(0.05, this.latG * 0.014 + q.bankAngle));
    this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 12);
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 12);

    // 9. Street & Circuit TecPro Barrier Wall Containment
    var isStreet = track.def.biome === 'street' || track.def.biome === 'night_street';
    var maxLat = q.halfWidth * (isStreet ? 1.24 : 1.72);
    if (Math.abs(q.lateral) > maxLat) {
      var sign = q.lateral > 0 ? 1 : -1;
      var push = Math.abs(q.lateral) - maxLat;
      this.pos.x -= q.right.x * sign * push;
      this.pos.z -= q.right.z * sign * push;
      var vOut = (this.vel.x * q.right.x + this.vel.z * q.right.z) * sign;
      if (vOut > 0) {
        this.vel.x -= q.right.x * sign * vOut * 1.20;
        this.vel.z -= q.right.z * sign * vOut * 1.20;
        this.vel.x *= 0.86;
        this.vel.z *= 0.86;
        if (vOut > 5.0 && G.Audio && G.Audio.playImpact) {
          var impactStr = Math.min(1.0, vOut / 20);
          G.Audio.playImpact(impactStr);
          this.impactEvent = Math.max(this.impactEvent, impactStr);
        }
      }
    }

    // Wet rooster-tail spray or tyre smoke on heavy lock/kerbs
    if (!this.airborne && speed > 10 && (this.slipIntensity > 0.35 || q.surfaceId === 'puddle' || (q.surfaceId === 'wet_tarmac' && speed > 14))) {
      if (Math.random() < 0.65) {
        var rearX = this.pos.x - fwdX * 1.45 + rgtX * ((Math.random() > 0.5 ? 1 : -1) * 0.78);
        var rearZ = this.pos.z - fwdZ * 1.45 + rgtZ * ((Math.random() > 0.5 ? 1 : -1) * 0.78);
        track.emitSpray(
          rearX, this.pos.y + 0.16, rearZ,
          -fwdX * (3 + Math.random() * 4) + (Math.random() - 0.5) * 2.5,
          1.6 + Math.random() * 2.6,
          -fwdZ * (3 + Math.random() * 4) + (Math.random() - 0.5) * 2.5,
          surf.particleColor
        );
      }
    }
  };

  G.FormulaPhysics = FormulaPhysics;
  G.RallyPhysics = FormulaPhysics;
})(window.GroupBRally);
