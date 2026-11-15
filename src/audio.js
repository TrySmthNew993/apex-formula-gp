/**
 * APEX FORMULA GP — Procedural Web Audio Engine
 * Synthesizes high-revving 12,500 RPM V6 Hybrid power units, MGU-H/turbo whistle,
 * ERS electric whine, ignition-cut seamless shifts, sawtooth kerb rumble,
 * slick tire scrub, wet spray splashes, and Race Engineer radio comms.
 */
window.GroupBRally = window.GroupBRally || {};

(function (G) {
  'use strict';

  function FormulaAudio() {
    this.ctx = null;
    this.masterGain = null;
    this.engineGain = null;
    this.sfxGain = null;

    this.running = false;
    this.muted = false;
    this.masterVol = 0.75;
    this.engineVol = 0.80;
    this.sfxVol = 0.85;
    this.voiceEnabled = true;

    this.osc1 = null;
    this.osc2 = null;
    this.subOsc = null;
    this.turboOsc = null;
    this.superOsc = null;
    this.engineFilter = null;
    this.turboGain = null;
    this.superGain = null;

    this.surfaceSource = null;
    this.surfaceFilter = null;
    this.surfaceGain = null;

    this.noiseBuffer = null;
    this.lastBoost = 0;
    this.flutterCooldown = 0;
    this.currentCarProfile = { cylinders: 6, baseFreq: 72, supercharger: 0.35, turboWhine: 1.0, flutter: 0.30 };
  }

  FormulaAudio.prototype.init = function () {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(function () {});
      }
      return;
    }

    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.masterVol;
    this.masterGain.connect(this.ctx.destination);

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineGain.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxVol;
    this.sfxGain.connect(this.masterGain);

    // 2-second pink/white noise buffer for asphalt scrub, kerb rumble & radio static
    var sr = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, sr * 2, sr);
    var data = this.noiseBuffer.getChannelData(0);
    var b0 = 0, b1 = 0, b2 = 0;
    for (var i = 0; i < data.length; i++) {
      var white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.35) * 0.45;
    }

    // Crisp V6 exhaust saturation curve
    var shaper = this.ctx.createWaveShaper();
    var curve = new Float32Array(256);
    for (var j = 0; j < 256; j++) {
      var x = (j * 2) / 256 - 1;
      curve[j] = ((3 + 14) * x * 20 * (Math.PI / 180)) / (Math.PI + 14 * Math.abs(x));
    }
    shaper.curve = curve;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 720;
    this.engineFilter.Q.value = 3.2;

    shaper.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);

    this.osc1 = this.ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = this.ctx.createOscillator();
    this.osc2.type = 'triangle';
    this.subOsc = this.ctx.createOscillator();
    this.subOsc.type = 'sine';

    var g1 = this.ctx.createGain(); g1.gain.value = 0.34;
    var g2 = this.ctx.createGain(); g2.gain.value = 0.28;
    var gSub = this.ctx.createGain(); gSub.gain.value = 0.28;

    this.osc1.connect(g1); g1.connect(shaper);
    this.osc2.connect(g2); g2.connect(shaper);
    this.subOsc.connect(gSub); gSub.connect(shaper);

    // MGU-H / Turbo high-frequency whistle
    this.turboOsc = this.ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboGain = this.ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.engineGain);

    // MGU-K Hybrid electric whine (boosted during ERS Deploy)
    this.superOsc = this.ctx.createOscillator();
    this.superOsc.type = 'triangle';
    this.superGain = this.ctx.createGain();
    this.superGain.gain.value = 0;
    this.superOsc.connect(this.superGain);
    this.superGain.connect(this.engineGain);

    // Road / Kerb / Wet spray loop
    this.surfaceSource = this.ctx.createBufferSource();
    this.surfaceSource.buffer = this.noiseBuffer;
    this.surfaceSource.loop = true;

    this.surfaceFilter = this.ctx.createBiquadFilter();
    this.surfaceFilter.type = 'bandpass';
    this.surfaceFilter.frequency.value = 720;
    this.surfaceFilter.Q.value = 1.0;

    this.surfaceGain = this.ctx.createGain();
    this.surfaceGain.gain.value = 0;

    this.surfaceSource.connect(this.surfaceFilter);
    this.surfaceFilter.connect(this.surfaceGain);
    this.surfaceGain.connect(this.sfxGain);

    this.osc1.start();
    this.osc2.start();
    this.subOsc.start();
    this.turboOsc.start();
    this.superOsc.start();
    this.surfaceSource.start();

    this.running = true;
  };

  FormulaAudio.prototype.setCarProfile = function (car) {
    if (car && car.audio) {
      this.currentCarProfile = car.audio;
    }
  };

  FormulaAudio.prototype.applyVolumes = function (settings) {
    if (settings) {
      this.masterVol = settings.masterVol !== undefined ? settings.masterVol : this.masterVol;
      this.engineVol = settings.engineVol !== undefined ? settings.engineVol : this.engineVol;
      this.sfxVol = settings.sfxVol !== undefined ? settings.sfxVol : this.sfxVol;
      this.voiceEnabled = settings.voiceEnabled !== undefined ? settings.voiceEnabled : this.voiceEnabled;
    }
    if (!this.ctx) return;
    var now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVol, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol, now, 0.04);
  };

  FormulaAudio.prototype.setPaused = function (paused) {
    if (!this.ctx || !this.running) return;
    var now = this.ctx.currentTime;
    if (paused) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.06);
      this.surfaceGain.gain.setTargetAtTime(0, now, 0.06);
    }
  };

  FormulaAudio.prototype.update = function (state, dt) {
    if (!this.ctx || !this.running || this.ctx.state !== 'running') return;

    var now = this.ctx.currentTime;
    var prof = this.currentCarProfile;
    var rpmRatio = Math.max(0.18, Math.min(1.12, state.rpm / Math.max(1000, state.redline || 12500)));

    // 12,500 RPM V6 Hybrid screaming frequency curve
    var baseHz = (prof.baseFreq || 72) * (0.85 + rpmRatio * 4.45);
    var harmonicRatio = 1.5; // Even-fire V6 fifths harmonic

    this.osc1.frequency.setTargetAtTime(baseHz, now, 0.02);
    this.osc2.frequency.setTargetAtTime(baseHz * harmonicRatio, now, 0.02);
    this.subOsc.frequency.setTargetAtTime(baseHz * 0.5, now, 0.02);

    var throttleLoad = 0.38 + state.throttle * 0.62;
    this.engineFilter.frequency.setTargetAtTime(420 + rpmRatio * 2400 + state.throttle * 950, now, 0.025);
    this.engineGain.gain.setTargetAtTime(0.24 * this.engineVol * throttleLoad, now, 0.035);

    // MGU-H Turbocharger spool whine
    var boostNorm = Math.max(0, Math.min(1, (state.boost || 0) / 3.2));
    this.turboOsc.frequency.setTargetAtTime(2200 + boostNorm * 3600, now, 0.04);
    this.turboGain.gain.setTargetAtTime((prof.turboWhine || 1.0) * boostNorm * 0.040 * this.engineVol, now, 0.04);

    // MGU-K Hybrid electric deploy pitch
    var ersAdd = state.ersActive ? 1.8 : 1.0;
    this.superOsc.frequency.setTargetAtTime(1100 + rpmRatio * 3400 + (state.ersActive ? 850 : 0), now, 0.03);
    this.superGain.gain.setTargetAtTime((prof.supercharger || 0.35) * ersAdd * (0.015 + rpmRatio * 0.045) * this.engineVol, now, 0.04);

    // Light turbo blow-off on high-boost lift
    this.flutterCooldown = Math.max(0, this.flutterCooldown - dt);
    if ((prof.flutter || 0.3) > 0.2 && this.lastBoost > 1.8 && state.throttle < 0.15 && this.flutterCooldown <= 0) {
      this.playTurboFlutter(prof.flutter || 0.3);
      this.flutterCooldown = 0.65;
    }
    this.lastBoost = state.boost || 0;

    // Surface / Kerb chatter / Wet spray / Slick tire scrub
    var speedNorm = Math.min(1, (state.speedKmh || 0) / 280);
    var slipNorm = Math.min(1, state.slipIntensity || 0);
    var surfVol = (speedNorm * 0.09 + slipNorm * 0.24) * (state.airborne ? 0 : 1);

    var freq = 720;
    var q = 0.8;
    if (state.onKerb) {
      // Iconic sawtooth kerb brrrrrt vibration!
      freq = 165 + speedNorm * 120;
      q = 3.6;
      surfVol = (0.14 + speedNorm * 0.22) * (state.airborne ? 0 : 1);
    } else if (state.surfaceId === 'puddle') {
      freq = 1350 + speedNorm * 700;
      q = 0.65;
      surfVol *= 1.5;
    } else if (state.surfaceId === 'wet_tarmac') {
      freq = 1550 + speedNorm * 750 + slipNorm * 400;
      q = 0.85;
      surfVol = (speedNorm * 0.16 + slipNorm * 0.22) * (state.airborne ? 0 : 1);
    } else if (slipNorm > 0.28) {
      freq = 1950 + slipNorm * 950;
      q = 4.4;
      surfVol = (speedNorm * 0.06 + slipNorm * 0.28) * (state.airborne ? 0 : 1);
    } else {
      freq = 640 + speedNorm * 480;
      q = 0.7;
    }

    this.surfaceFilter.frequency.setTargetAtTime(freq, now, 0.03);
    this.surfaceFilter.Q.setTargetAtTime(q, now, 0.03);
    this.surfaceGain.gain.setTargetAtTime(surfVol, now, 0.04);
  };

  FormulaAudio.prototype.playTurboFlutter = function (intensity) {
    if (!this.ctx || !this.running) return;
    var now = this.ctx.currentTime;
    var osc = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(3600, now);
    osc.frequency.exponentialRampToValueAtTime(1900, now + 0.11);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.04 * intensity * this.engineVol, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.12);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  };

  FormulaAudio.prototype.playShiftPop = function () {
    if (!this.ctx || !this.running || !this.noiseBuffer) return;
    var now = this.ctx.currentTime;
    // Brief ignition cut thump + crisp seamless pop
    var osc = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.045);
    g.gain.setValueAtTime(0.14 * this.engineVol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  };

  FormulaAudio.prototype.playSplash = function () {
    if (!this.ctx || !this.running || !this.noiseBuffer) return;
    var now = this.ctx.currentTime;
    var src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    var filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1450, now);
    filt.frequency.exponentialRampToValueAtTime(480, now + 0.32);
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(0.30, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0.1, 0.36);
  };

  FormulaAudio.prototype.playImpact = function (strength) {
    if (!this.ctx || !this.running) return;
    var now = this.ctx.currentTime;
    var osc = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.16);
    g.gain.setValueAtTime(Math.min(0.45, strength * 0.35), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.22);
  };

  FormulaAudio.prototype.playCountdownBeep = function (isGo) {
    if (!this.ctx || !this.running) return;
    var now = this.ctx.currentTime;
    var osc = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = isGo ? 920 : 520;
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.38 : 0.14));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.40 : 0.16));
  };

  FormulaAudio.prototype.playRadioCall = function (urgency, spokenText) {
    if (!this.ctx || !this.running) return;
    var now = this.ctx.currentTime;

    if (this.noiseBuffer) {
      var src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      var filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 2600;
      filt.Q.value = 2.2;
      var ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.10, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      src.connect(filt);
      filt.connect(ng);
      ng.connect(this.sfxGain);
      src.start(now, Math.random() * 0.5, 0.08);
    }

    var osc = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = urgency === 'danger' ? 1240 : (urgency === 'warn' ? 960 : 760);
    g.gain.setValueAtTime(0.065, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now + 0.02);
    osc.stop(now + 0.13);

    if (this.voiceEnabled && spokenText && typeof window.speechSynthesis !== 'undefined') {
      try {
        window.speechSynthesis.cancel();
        var utter = new SpeechSynthesisUtterance(spokenText);
        utter.rate = 1.24;
        utter.pitch = 0.98;
        utter.volume = Math.min(1, this.masterVol * this.sfxVol);
        window.speechSynthesis.speak(utter);
      } catch (e) {}
    }
  };

  G.Audio = new FormulaAudio();
})(window.GroupBRally);
