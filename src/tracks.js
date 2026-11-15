/**
 * APEX FORMULA GP — 3D Grand Prix Circuit Builder, Spline Query, Race Engineer Notes & Venue Scenery
 * Builds flat crowned high-grip GP asphalt with FIA kerbs, DRS boards, 5-light F1 start gantry,
 * Sector gates, TecPro red/white safety barriers, tiered grandstands, stadium floodlights,
 * parkland trees, weather particles, and wheel spray.
 */
window.GroupBRally = window.GroupBRally || {};

(function (G) {
  'use strict';

  var UP = new THREE.Vector3(0, 1, 0);

  function TrackInstance(trackDef, quality, weatherDef) {
    this.def = trackDef;
    this.quality = quality || 'high';
    this.weather = weatherDef || (G.getWeather ? G.getWeather('auto', trackDef) : null);
    this.group = new THREE.Group();
    this.samples = [];
    this.totalLength = 0;
    this.pacenotes = [];
    this.obstacles = [];
    this.startLightBulbs = [];
    this.weatherSystem = null;
    this.wheelSpraySystem = null;
    this.wheelSprayData = [];
  }

  function getSurfaceAtT(def, t) {
    for (var i = 0; i < def.surfaces.length; i++) {
      var s = def.surfaces[i];
      if (t >= s.tStart && t <= s.tEnd) return s.type;
    }
    return def.surfaces[def.surfaces.length - 1].type;
  }

  function getWidthAtT(def, t) {
    if (def.widthOverrides) {
      for (var i = 0; i < def.widthOverrides.length; i++) {
        var w = def.widthOverrides[i];
        if (t >= w.tStart && t <= w.tEnd) {
          var edge = 0.015;
          if (t < w.tStart + edge) {
            var a = (t - w.tStart) / edge;
            return def.defaultWidth * (1 - a) + w.width * a;
          }
          if (t > w.tEnd - edge) {
            var b = (w.tEnd - t) / edge;
            return def.defaultWidth * (1 - b) + w.width * b;
          }
          return w.width;
        }
      }
    }
    return def.defaultWidth;
  }

  function seededRandom(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  TrackInstance.prototype.build = function () {
    var def = this.def;
    var ctrlPts = def.points.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
    var curve = new THREE.CatmullRomCurve3(ctrlPts, false, 'catmullrom', 0.45);
    var numSamples = 900;

    var rawPts = [];
    for (var i = 0; i <= numSamples; i++) {
      rawPts.push(curve.getPointAt(i / numSamples));
    }

    var cumDist = 0;
    for (var i = 0; i <= numSamples; i++) {
      var t = i / numSamples;
      var pos = rawPts[i];
      if (i > 0) cumDist += pos.distanceTo(rawPts[i - 1]);

      var prev = rawPts[Math.max(0, i - 1)];
      var next = rawPts[Math.min(numSamples, i + 1)];
      var tangent = new THREE.Vector3().subVectors(next, prev).normalize();

      var horizTan = new THREE.Vector3(tangent.x, 0, tangent.z);
      if (horizTan.lengthSq() < 1e-6) horizTan.set(0, 0, -1);
      horizTan.normalize();

      var right = new THREE.Vector3().crossVectors(horizTan, UP).normalize();
      var roadUp = new THREE.Vector3().crossVectors(right, tangent).normalize();

      this.samples.push({
        idx: i,
        t: t,
        dist: cumDist,
        pos: pos,
        tangent: tangent,
        horizTan: horizTan,
        right: right,
        up: roadUp,
        width: getWidthAtT(def, t),
        surfaceId: getSurfaceAtT(def, t),
        curvature: 0,
        bankAngle: 0,
        slope: tangent.y
      });
    }

    this.totalLength = cumDist;

    // Curvature & subtle GP cambered banking
    for (var i = 0; i <= numSamples; i++) {
      var i0 = Math.max(0, i - 8);
      var i1 = Math.min(numSamples, i + 8);
      var t0 = this.samples[i0].horizTan;
      var t1 = this.samples[i1].horizTan;
      var ds = Math.max(1, this.samples[i1].dist - this.samples[i0].dist);

      var dot = Math.max(-1, Math.min(1, t0.x * t1.x + t0.z * t1.z));
      var crossY = t0.z * t1.x - t0.x * t1.z;
      var dAngle = Math.acos(dot) * (crossY >= 0 ? -1 : 1);
      var curv = dAngle / ds;
      this.samples[i].curvature = curv;

      var bankLimit = 0.095; // subtle GP camber (~5.4 deg max)
      this.samples[i].bankAngle = Math.max(-bankLimit, Math.min(bankLimit, curv * 1.45));
    }

    // Weather rain/wet road override
    var weather = this.weather;
    if (weather && weather.forceWetRoad) {
      for (var w = 0; w < this.samples.length; w++) {
        if (this.samples[w].surfaceId === 'tarmac' || this.samples[w].surfaceId === 'street_tarmac' || this.samples[w].surfaceId === 'kerb_zone' || this.samples[w].surfaceId === 'drs_zone') {
          this.samples[w].surfaceId = 'wet_tarmac';
        }
      }
    }

    this.buildRoadMesh();
    this.buildTerrainSkirt();
    this.buildGantriesAndBridges();
    this.generatePacenotes();
    this.buildCornerSigns();
    this.buildBiomeProps();
    this.buildWeatherAndSpray();

    return this;
  };

  TrackInstance.prototype.buildRoadMesh = function () {
    var def = this.def;
    var samples = this.samples;

    // 7-column symmetric profile aligned with createRoadTexture UVs:
    //   c=0 -> -1.85*halfW (outer runoff edge, u=0.0)
    //   c=1 -> -1.32*halfW (outer kerb shoulder, u=0.167)
    //   c=2 -> -1.00*halfW (white line left, u=0.333)
    //   c=3 ->  0.00       (center crown, u=0.500)
    //   c=4 -> +1.00*halfW (white line right, u=0.667)
    //   c=5 -> +1.32*halfW (outer kerb shoulder, u=0.833)
    //   c=6 -> +1.85*halfW (outer runoff edge, u=1.0)
    var profileX = [-1.85, -1.32, -1.0, 0.0, 1.0, 1.32, 1.85];
    var profileY = [0.20, 0.035, 0.0, 0.03, 0.0, 0.035, 0.20];
    var cols = profileX.length;

    var positions = [];
    var colors = [];
    var uvs = [];
    var indices = [];

    var cRoadBase = new THREE.Color('#c8d0dc');
    var cVerge = new THREE.Color(def.vergeColor || '#4b633c').lerp(new THREE.Color('#94a3b8'), 0.35);
    var cTarmac = new THREE.Color('#d2dae6');
    var cWetTarmac = new THREE.Color('#8ca0b8');
    var cStreet = new THREE.Color('#bec7d6');
    var cNight = new THREE.Color('#98a4b8');
    var cPuddle = new THREE.Color('#5a86a3');

    var isStreet = def.biome === 'street' || def.biome === 'night_street';
    var baseRoadMode = def.biome === 'night_street' ? 'night_street' : (def.biome === 'street' ? 'street' : 'tarmac');

    function getSurfaceMatIndex(surfId) {
      if (surfId === 'wet_tarmac' || surfId === 'puddle') return 1;
      return 0;
    }

    var tmpColor = new THREE.Color();
    var groups = [];
    var curMatIdx = -1;
    var curStart = 0;

    for (var i = 0; i < samples.length; i++) {
      var s = samples[i];
      var halfW = s.width * 0.5;
      var bankSin = Math.sin(s.bankAngle);
      var surfId = s.surfaceId;

      var surfColor = isStreet ? (def.biome === 'night_street' ? cNight : cStreet) : cTarmac;
      if (surfId === 'wet_tarmac') surfColor = cWetTarmac;
      else if (surfId === 'puddle') surfColor = cPuddle;

      for (var c = 0; c < cols; c++) {
        var lat = profileX[c] * halfW;
        var bankY = -lat * bankSin;
        var localY = profileY[c] + bankY;

        var px = s.pos.x + s.right.x * lat;
        var py = s.pos.y + localY;
        var pz = s.pos.z + s.right.z * lat;

        positions.push(px, py, pz);
        uvs.push(c / (cols - 1), s.dist * 0.14);

        if (c === 0 || c === cols - 1) {
          tmpColor.copy(cVerge);
        } else if (c === 1 || c === cols - 2) {
          // Keep kerb area (c=1..2 and c=4..5) light & neutral so red/white kerbs pop cleanly
          tmpColor.copy(surfColor).lerp(cRoadBase, 0.45);
        } else {
          tmpColor.copy(surfColor);
        }
        colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
      }

      if (i < samples.length - 1) {
        var segMatIdx = getSurfaceMatIndex(surfId);
        var idxStart = indices.length;
        var row0 = i * cols;
        var row1 = (i + 1) * cols;
        for (var c = 0; c < cols - 1; c++) {
          indices.push(row0 + c, row0 + c + 1, row1 + c);
          indices.push(row0 + c + 1, row1 + c + 1, row1 + c);
        }
        if (segMatIdx !== curMatIdx) {
          if (curMatIdx !== -1) {
            groups.push({ start: curStart, count: idxStart - curStart, matIndex: curMatIdx });
          }
          curMatIdx = segMatIdx;
          curStart = idxStart;
        }
      }
    }
    if (curMatIdx !== -1 && indices.length > curStart) {
      groups.push({ start: curStart, count: indices.length - curStart, matIndex: curMatIdx });
    }

    var geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    for (var g = 0; g < groups.length; g++) {
      geom.addGroup(groups[g].start, groups[g].count, groups[g].matIndex);
    }
    geom.computeVertexNormals();

    var isHigh = this.quality === 'high';
    var materials = [
      // 0: Dry Grand Prix Asphalt (circuit or street)
      new THREE.MeshStandardMaterial({
        map: G.createRoadTexture(baseRoadMode),
        bumpMap: isHigh ? G.createRoadBumpMap(baseRoadMode) : null,
        bumpScale: isHigh ? 0.025 : 0,
        vertexColors: true,
        roughness: 0.72,
        metalness: 0.08,
        side: THREE.DoubleSide
      }),
      // 1: Wet / Spray Asphalt
      new THREE.MeshStandardMaterial({
        map: G.createRoadTexture('wet_tarmac'),
        bumpMap: isHigh ? G.createRoadBumpMap('wet_tarmac') : null,
        bumpScale: isHigh ? 0.022 : 0,
        roughnessMap: isHigh ? G.createWetRoughnessMap() : null,
        vertexColors: true,
        roughness: isHigh ? 0.45 : 0.16,
        metalness: isHigh ? 0.30 : 0.36,
        side: THREE.DoubleSide
      })
    ];

    var mesh = new THREE.Mesh(geom, materials);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  };

  TrackInstance.prototype.buildTerrainSkirt = function () {
    var def = this.def;
    var samples = this.samples;
    var step = 5;
    var latOffsets = [-42, -26, -15, -8.5, -5.5, 5.5, 8.5, 15, 26, 42];
    var cols = latOffsets.length;

    var positions = [];
    var uvs = [];
    var indices = [];

    var rowCount = 0;
    for (var i = 0; i < samples.length; i += step) {
      var s = samples[i];
      for (var c = 0; c < cols; c++) {
        var lat = latOffsets[c];
        var px = s.pos.x + s.right.x * lat;
        var pz = s.pos.z + s.right.z * lat;

        var absLat = Math.abs(lat);
        var py = s.pos.y - 0.35;
        if (absLat > 11) {
          var tOut = Math.min(1, (absLat - 11) / 31);
          var wave = Math.sin(px * 0.025 + pz * 0.02) * 2.4 + Math.cos(px * 0.05 - pz * 0.04) * 1.2;
          var ridge = (def.biome === 'street' || def.biome === 'night_street') ? 0.3 : 3.2 * tOut;
          py = s.pos.y - 0.30 + tOut * (ridge + (def.biome === 'street' || def.biome === 'night_street' ? 0 : wave));
        }

        // Prevent terrain vertices from ever cutting through adjacent road segments
        for (var k = 0; k < samples.length; k += 8) {
          var other = samples[k];
          var dx = px - other.pos.x;
          var dz = pz - other.pos.z;
          if (dx * dx + dz * dz < 196) {
            py = Math.min(py, other.pos.y - 0.45);
          }
        }

        positions.push(px, py, pz);
        uvs.push(px * 0.03, pz * 0.03);
      }

      if (rowCount > 0) {
        var r0 = (rowCount - 1) * cols;
        var r1 = rowCount * cols;
        for (var c = 0; c < cols - 1; c++) {
          indices.push(r0 + c, r0 + c + 1, r1 + c);
          indices.push(r0 + c + 1, r1 + c + 1, r1 + c);
        }
      }
      rowCount++;
    }

    var geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();

    var groundTex = G.createGroundTexture(def.biome);
    groundTex.repeat.set(1, 1);
    var mat = new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 0.94,
      metalness: 0.02,
      side: THREE.DoubleSide
    });
    var skirt = new THREE.Mesh(geom, mat);
    skirt.receiveShadow = true;
    this.group.add(skirt);

    // Wide ground plane underneath the circuit biome
    var minY = Infinity;
    for (var j = 0; j < samples.length; j += 15) {
      if (samples[j].pos.y < minY) minY = samples[j].pos.y;
    }
    var basePlaneTex = G.createGroundTexture(def.biome);
    var planeMat = new THREE.MeshStandardMaterial({
      map: basePlaneTex,
      roughness: 0.96,
      metalness: 0.01
    });
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600), planeMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = minY - 4.5;
    floor.receiveShadow = true;
    this.group.add(floor);
  };

  TrackInstance.prototype.buildGantriesAndBridges = function () {
    var def = this.def;
    var samples = this.samples;
    var self = this;

    function createGate(sample, title, subtitle, bg, accent, isStartGrid) {
      var g = new THREE.Group();
      var half = sample.width * 0.5 + 1.25;
      var postMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.55, roughness: 0.35 });
      var postGeom = new THREE.CylinderGeometry(0.18, 0.20, 5.4, 8);

      var leftPost = new THREE.Mesh(postGeom, postMat);
      leftPost.position.set(-half, 2.7, 0);
      var rightPost = new THREE.Mesh(postGeom, postMat);
      rightPost.position.set(half, 2.7, 0);

      var tex = G.createBannerTexture(title, subtitle, bg, accent);
      var bannerMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42 });
      var banner = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.6, 1.45, 0.28), bannerMat);
      banner.position.set(0, 4.65, 0);

      // Authentic 5-Light Formula 1 Start Gantry Cluster!
      if (isStartGrid) {
        var lightHousing = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 0.62, 0.38),
          new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.4, metalness: 0.6 })
        );
        lightHousing.position.set(0, 3.62, 0.12);
        g.add(lightHousing);

        self.startLightBulbs = [];
        for (var b = 0; b < 5; b++) {
          var bulbMat = new THREE.MeshBasicMaterial({ color: 0x260808 });
          var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), bulbMat);
          bulb.position.set((b - 2) * 0.56, 3.62, 0.32);
          g.add(bulb);
          self.startLightBulbs.push(bulbMat);
        }
      }

      g.add(leftPost, rightPost, banner);
      g.position.copy(sample.pos);
      g.rotation.y = Math.atan2(-sample.horizTan.x, -sample.horizTan.z);
      self.group.add(g);
    }

    // Start Grid Gantry (5 red lights!) placed ahead of the 10-car staggered grid
    var startGantryIdx = Math.min(samples.length - 1, 14);
    createGate(samples[startGantryIdx], 'FORMULA GP GRID', def.name, '#0b101b', '#e10600', true);

    // Painted white FIA 2x2 starting grid boxes along samples[1..13]
    var gridBoxMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
    var frontSample = samples[Math.min(samples.length - 1, 13)];
    var frontDist = Math.max(24, Math.min(39, frontSample ? frontSample.dist : 36));
    var boxStep = Math.min(3.15, Math.max(2.6, (frontDist - 4.0) / 9));
    for (var gb = 0; gb < 10; gb++) {
      var gbDist = Math.max(3.5, frontDist - gb * boxStep);
      // Locate enclosing sample
      var gs = samples[0];
      for (var si = 1; si < samples.length && si <= 22; si++) {
        if (samples[si].dist >= gbDist) { gs = samples[si - 1]; break; }
      }
      var halfW = gs.width * 0.5;
      var gbLat = ((gb % 2 === 0) ? -1 : 1) * Math.min(2.45, halfW * 0.37);
      var bx = gs.pos.x + gs.right.x * gbLat;
      var bz = gs.pos.z + gs.right.z * gbLat;
      var by = gs.pos.y + 0.038 - gbLat * Math.sin(gs.bankAngle);
      var boxGrp = new THREE.Group();
      var frontLine = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.14), gridBoxMat);
      frontLine.rotation.x = -Math.PI / 2;
      frontLine.position.set(0, 0, -2.55);
      var leftRail = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 1.55), gridBoxMat);
      leftRail.rotation.x = -Math.PI / 2;
      leftRail.position.set(-0.92, 0, -1.78);
      var rightRail = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 1.55), gridBoxMat);
      rightRail.rotation.x = -Math.PI / 2;
      rightRail.position.set(0.92, 0, -1.78);
      boxGrp.add(frontLine, leftRail, rightRail);
      boxGrp.position.set(bx, by, bz);
      boxGrp.rotation.y = Math.atan2(-gs.horizTan.x, -gs.horizTan.z);
      self.group.add(boxGrp);
    }
    // Sector Split Gates
    createGate(samples[Math.floor(samples.length * 0.33)], 'SECTOR 1 SPLIT', 'WMC LIVE TIMING', '#0f172a', '#22c55e', false);
    createGate(samples[Math.floor(samples.length * 0.66)], 'SECTOR 2 SPLIT', 'WMC LIVE TIMING', '#0f172a', '#38bdf8', false);
    // Grand Prix Checkered Finish Gantry at 96%
    this.finishSampleIdx = Math.floor(samples.length * 0.96);
    this.finishDist = samples[this.finishSampleIdx].dist;
    createGate(samples[this.finishSampleIdx], 'GRAND PRIX FINISH', 'CHECKERED FLAG LINE', '#18181b', '#facc15', false);

    // DRS Detection / Activation Marker Boards at each DRS zone start
    var drsMat = new THREE.MeshStandardMaterial({
      map: G.createBannerTexture('DRS', 'ZONE OPEN', '#052e16', '#22c55e'),
      roughness: 0.4
    });
    var drsPoleMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 });
    for (var sIdx = 12; sIdx < samples.length - 12; sIdx++) {
      var prevS = samples[sIdx - 1];
      var curS = samples[sIdx];
      if (curS.surfaceId === 'drs_zone' && prevS.surfaceId !== 'drs_zone') {
        var lat = curS.width * 0.5 + 1.45;
        var brdGrp = new THREE.Group();
        var brd = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.85, 0.14), drsMat);
        brd.position.y = 2.05;
        var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), drsPoleMat);
        pole.position.y = 1.1;
        brdGrp.add(brd, pole);
        brdGrp.position.set(curS.pos.x + curS.right.x * lat, curS.pos.y, curS.pos.z + curS.right.z * lat);
        brdGrp.rotation.y = Math.atan2(-curS.horizTan.x, -curS.horizTan.z);
        self.group.add(brdGrp);
      }
    }
  };

  /**
   * Race Engineer callout scanner: detects chicanes, hairpins, sweepers, DRS activation zones, and heavy braking zones.
   */
  TrackInstance.prototype.generatePacenotes = function () {
    var samples = this.samples;
    var def = this.def;
    var notes = [];

    var i = 15;
    while (i < samples.length - 25) {
      var curv = Math.abs(samples[i].curvature);
      if (curv > 0.0046) {
        var dir = samples[i].curvature >= 0 ? 'RIGHT' : 'LEFT';
        var startIdx = i;
        var peakCurv = curv;
        var sumAngle = 0;
        var j = i;

        while (j < samples.length - 10) {
          var c = Math.abs(samples[j].curvature);
          var d = samples[j].curvature >= 0 ? 'RIGHT' : 'LEFT';
          if (c < 0.0028 || d !== dir) break;
          if (c > peakCurv) peakCurv = c;
          var segDs = j > 0 ? (samples[j].dist - samples[j - 1].dist) : 3;
          sumAngle += c * segDs;
          j++;
        }

        var cornerDist = samples[startIdx].dist;
        var endDist = samples[j].dist;
        var surfId = samples[startIdx].surfaceId;
        var surf = G.SURFACES[surfId] || G.SURFACES.tarmac;

        var grade = 5;
        var gradeText = '5';
        var spokenSpeed = 'flat out';
        var urgency = 'info';

        if (peakCurv > 0.042 || (sumAngle > 1.85 && peakCurv > 0.025)) {
          grade = 'HP';
          gradeText = 'HAIRPIN';
          spokenSpeed = 'first gear hairpin';
          urgency = 'danger';
        } else if (peakCurv > 0.030) {
          grade = 1;
          gradeText = '1';
          spokenSpeed = 'heavy braking, gear one';
          urgency = 'danger';
        } else if (peakCurv > 0.021) {
          grade = 2;
          gradeText = '2';
          spokenSpeed = 'hard brake, gear two';
          urgency = 'warn';
        } else if (peakCurv > 0.014) {
          grade = 3;
          gradeText = '3';
          spokenSpeed = 'trail brake apex';
          urgency = 'warn';
        } else if (peakCurv > 0.009) {
          grade = 4;
          gradeText = '4';
          spokenSpeed = 'fast sweeper';
          urgency = 'info';
        } else if (peakCurv > 0.0062) {
          grade = 5;
          gradeText = '5';
          spokenSpeed = 'lift entry';
          urgency = 'info';
        } else {
          grade = 6;
          gradeText = '6';
          spokenSpeed = 'flat';
          urgency = 'info';
        }

        var extra = '';
        if (samples[Math.floor((startIdx + j) / 2)].slope > 0.05) extra = 'UPHILL CLIMB';
        else if (samples[Math.floor((startIdx + j) / 2)].slope < -0.05) extra = 'DOWNHILL BRAKE';
        if (surfId === 'kerb_zone') extra = extra ? extra + ' / ATTACK KERB' : 'ATTACK KERBS';
        if (surfId === 'wet_tarmac' || surfId === 'puddle') extra = extra ? extra + ' / LOW GRIP' : 'WET TRACK';

        notes.push({
          id: notes.length,
          triggerDist: Math.max(25, cornerDist - 125),
          cornerDist: cornerDist,
          endDist: endDist,
          cornerPos: samples[startIdx].pos.clone(),
          dir: dir,
          grade: grade,
          title: grade === 'HP' ? (dir + ' HAIRPIN') : (gradeText + ' ' + dir),
          extra: extra,
          statusLabel: surf.label,
          statusClass: surf.badgeClass,
          urgency: urgency,
          spoken: spokenSpeed + ', ' + dir.toLowerCase() + ' ' + (grade === 'HP' ? 'hairpin' : gradeText)
        });

        i = j + 6;
      } else {
        i++;
      }
    }

    // Add circuit special corner/DRS race engineer calls
    if (def.specialCalls) {
      for (var sc = 0; sc < def.specialCalls.length; sc++) {
        var call = def.specialCalls[sc];
        var sIdx = Math.min(samples.length - 1, Math.floor(call.t * (samples.length - 1)));
        var sSample = samples[sIdx];
        notes.push({
          id: 900 + sc,
          triggerDist: Math.max(20, sSample.dist - 95),
          cornerDist: sSample.dist,
          endDist: sSample.dist + 95,
          cornerPos: sSample.pos.clone(),
          dir: 'HAZARD',
          grade: '!',
          title: call.note,
          extra: call.status,
          statusLabel: call.status,
          statusClass: 'badge-drs',
          urgency: call.status.indexOf('DRS') !== -1 ? 'good' : 'warn',
          spoken: call.note.toLowerCase() + ', ' + call.status.toLowerCase()
        });
      }
    }

    var firstSurf = G.SURFACES[samples[10].surfaceId] || G.SURFACES.tarmac;
    notes.unshift({
      id: -1,
      triggerDist: 0,
      cornerDist: 35,
      endDist: 100,
      cornerPos: samples[15].pos.clone(),
      dir: 'STRAIGHT',
      grade: 'GO',
      title: 'LIGHTS OUT!',
      extra: 'PUSH NOW',
      statusLabel: firstSurf.label,
      statusClass: firstSurf.badgeClass,
      urgency: 'good',
      spoken: 'lights out and away we go!'
    });

    notes.sort(function (a, b) { return a.triggerDist - b.triggerDist; });
    for (var n = 1; n < notes.length; n++) {
      if (notes[n].triggerDist < notes[n - 1].triggerDist + 24) {
        notes[n].triggerDist = notes[n - 1].triggerDist + 24;
      }
    }

    this.pacenotes = notes;
  };

  TrackInstance.prototype.buildCornerSigns = function () {
    var rightTex = G.createChevronTexture('R');
    var leftTex = G.createChevronTexture('L');
    var rightMat = new THREE.MeshStandardMaterial({ map: rightTex, roughness: 0.4 });
    var leftMat = new THREE.MeshStandardMaterial({ map: leftTex, roughness: 0.4 });
    var poleMat = new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.65 });

    var boardGeom = new THREE.BoxGeometry(2.6, 1.2, 0.14);
    var poleGeom = new THREE.CylinderGeometry(0.06, 0.06, 2.3, 6);

    for (var i = 0; i < this.pacenotes.length; i++) {
      var note = this.pacenotes[i];
      if (note.grade === 'HP' || note.grade === 1 || note.grade === 2 || note.grade === 3) {
        var sampleIdx = Math.min(this.samples.length - 1, Math.floor((note.cornerDist / this.totalLength) * (this.samples.length - 1)));
        var offsets = [2, 10];
        for (var o = 0; o < offsets.length; o++) {
          var s = this.samples[Math.min(this.samples.length - 1, sampleIdx + offsets[o])];
          var side = note.dir === 'RIGHT' ? -1 : 1;
          var lat = side * (s.width * 0.5 + 2.2);

          var signGroup = new THREE.Group();
          var board = new THREE.Mesh(boardGeom, note.dir === 'RIGHT' ? rightMat : leftMat);
          board.position.y = 1.7;
          var pole = new THREE.Mesh(poleGeom, poleMat);
          pole.position.y = 1.1;
          signGroup.add(board, pole);

          signGroup.position.set(s.pos.x + s.right.x * lat, s.pos.y, s.pos.z + s.right.z * lat);
          signGroup.rotation.y = Math.atan2(-s.horizTan.x, -s.horizTan.z);
          this.group.add(signGroup);
        }
      }
    }
  };

  TrackInstance.prototype.buildBiomeProps = function () {
    var def = this.def;
    var samples = this.samples;
    var seedMap = { monza: 101, spa: 202, monaco: 303, silverstone: 404, suzuka: 505, interlagos: 606, singapore: 707, austria: 808 };
    var rand = seededRandom(seedMap[def.id] || 909);
    var isHigh = this.quality === 'high';
    var densityMult = this.quality === 'low' ? 0.5 : (this.quality === 'medium' ? 0.78 : 1.15);
    var isStreet = def.biome === 'street' || def.biome === 'night_street';
    var dummy = new THREE.Object3D();

    // 1. Red & White FIA TecPro / Armco Safety Barriers flanking track edges
    var barrierStep = isStreet ? 2 : 5;
    var barrierSamples = Math.floor((samples.length - 16) / barrierStep);
    var barrierCount = barrierSamples * 2;
    var redBarrierMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
    var whiteBarrierMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 });

    var segLen = isStreet ? 3.8 : 4.4;
    var redMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.92, segLen), redBarrierMat, Math.ceil(barrierCount * 0.5) + 4);
    var whiteMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.92, segLen), whiteBarrierMat, Math.ceil(barrierCount * 0.5) + 4);

    var rIdx = 0, wIdx = 0;
    for (var i = 8; i < samples.length - 8; i += barrierStep) {
      var s = samples[i];
      var barrierLat = s.width * 0.5 + (isStreet ? 1.55 : 4.2);
      var angY = Math.atan2(-s.horizTan.x, -s.horizTan.z);
      var isRed = Math.floor(i / barrierStep) % 2 === 0;

      for (var sideIdx = 0; sideIdx < 2; sideIdx++) {
        var side = sideIdx === 0 ? -1 : 1;
        var bx = s.pos.x + s.right.x * barrierLat * side;
        var bz = s.pos.z + s.right.z * barrierLat * side;
        dummy.position.set(bx, s.pos.y + 0.48, bz);
        dummy.rotation.set(0, angY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        if (isRed && rIdx < redMesh.count) redMesh.setMatrixAt(rIdx++, dummy.matrix);
        else if (!isRed && wIdx < whiteMesh.count) whiteMesh.setMatrixAt(wIdx++, dummy.matrix);
      }
    }
    redMesh.count = rIdx;
    whiteMesh.count = wIdx;
    redMesh.instanceMatrix.needsUpdate = true;
    whiteMesh.instanceMatrix.needsUpdate = true;
    this.group.add(redMesh, whiteMesh);

    // 2. Tiered Grandstands along pit straight & fast spectator zones
    var gsCount = Math.floor(14 * densityMult);
    var gsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.18 });
    var roofMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.3 });
    var gsBody = new THREE.InstancedMesh(new THREE.BoxGeometry(11.5, 5.2, 26), gsMat, gsCount + 4);
    var gsRoof = new THREE.InstancedMesh(new THREE.BoxGeometry(12.2, 0.45, 26.8), roofMat, gsCount + 4);
    var gsIdx = 0;

    for (var i = 18; i < samples.length - 30 && gsIdx < gsCount; i += Math.floor(samples.length / gsCount)) {
      var s = samples[i];
      var side = gsIdx % 2 === 0 ? 1 : -1;
      var lat = s.width * 0.5 + (isStreet ? 12.5 : 15.5);
      var gx = s.pos.x + s.right.x * lat * side;
      var gz = s.pos.z + s.right.z * lat * side;

      var clear = true;
      for (var k = 0; k < samples.length; k += 10) {
        var o = samples[k];
        if ((gx - o.pos.x) * (gx - o.pos.x) + (gz - o.pos.z) * (gz - o.pos.z) < 280) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;

      var ang = Math.atan2(-s.horizTan.x, -s.horizTan.z);
      dummy.position.set(gx, s.pos.y + 2.5, gz);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      gsBody.setMatrixAt(gsIdx, dummy.matrix);

      dummy.position.set(gx, s.pos.y + 5.6, gz);
      dummy.updateMatrix();
      gsRoof.setMatrixAt(gsIdx, dummy.matrix);
      gsIdx++;
    }
    gsBody.count = gsIdx;
    gsRoof.count = gsIdx;
    gsBody.instanceMatrix.needsUpdate = true;
    gsRoof.instanceMatrix.needsUpdate = true;
    this.group.add(gsBody, gsRoof);

    // 3. Stadium Floodlight Towers for night & twilight street circuits
    if (isStreet) {
      var towerCount = def.biome === 'night_street' ? 38 : 16;
      var postMesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.18, 0.25, 11.5, 6),
        new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7 }),
        towerCount
      );
      var headMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(2.6, 0.85, 0.45),
        new THREE.MeshBasicMaterial({ color: def.biome === 'night_street' ? 0xf8fafc : 0xe2e8f0 }),
        towerCount
      );
      var tIdx = 0;
      var tStep = Math.floor((samples.length - 20) / towerCount);
      for (var i = 10; i < samples.length - 10 && tIdx < towerCount; i += tStep) {
        var s = samples[i];
        var side = tIdx % 2 === 0 ? -1 : 1;
        var lat = s.width * 0.5 + 3.6;
        var tx = s.pos.x + s.right.x * lat * side;
        var tz = s.pos.z + s.right.z * lat * side;
        var ang = Math.atan2(-s.horizTan.x, -s.horizTan.z);

        dummy.position.set(tx, s.pos.y + 5.75, tz);
        dummy.rotation.set(0, ang, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postMesh.setMatrixAt(tIdx, dummy.matrix);

        dummy.position.set(tx, s.pos.y + 11.4, tz);
        dummy.rotation.set(0.35, ang + (side > 0 ? Math.PI / 2 : -Math.PI / 2), 0);
        dummy.updateMatrix();
        headMesh.setMatrixAt(tIdx, dummy.matrix);
        tIdx++;
      }
      postMesh.count = tIdx;
      headMesh.count = tIdx;
      postMesh.instanceMatrix.needsUpdate = true;
      headMesh.instanceMatrix.needsUpdate = true;
      this.group.add(postMesh, headMesh);
    }

    // 4. Parkland Pine & Leafy Trees on non-night permanent circuits
    if (def.biome !== 'night_street') {
      var treeCount = Math.floor((isStreet ? 65 : 220) * densityMult);
      var trunkMesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.24, 0.36, 4.2, 6),
        new THREE.MeshStandardMaterial({ color: 0x4b3421, roughness: 0.92 }),
        treeCount
      );
      var crownColor = def.biome === 'forest' ? 0x1e4620 : 0x2d5a27;
      var crownMesh = new THREE.InstancedMesh(
        new THREE.ConeGeometry(2.6, 8.5, 7),
        new THREE.MeshStandardMaterial({ color: crownColor, roughness: 0.86 }),
        treeCount
      );
      var trIdx = 0;
      for (var n = 0; n < treeCount * 2 && trIdx < treeCount; n++) {
        var sIdx = Math.floor(rand() * samples.length);
        var s = samples[sIdx];
        var side = rand() > 0.5 ? 1 : -1;
        var lat = s.width * 0.5 + 14 + rand() * 34;
        var px = s.pos.x + s.right.x * lat * side;
        var pz = s.pos.z + s.right.z * lat * side;

        var tooClose = false;
        for (var k = 0; k < samples.length; k += 8) {
          var o = samples[k];
          if ((px - o.pos.x) * (px - o.pos.x) + (pz - o.pos.z) * (pz - o.pos.z) < (o.width * 0.5 + 11) * (o.width * 0.5 + 11)) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        var scale = 0.78 + rand() * 0.75;
        dummy.position.set(px, s.pos.y + 1.9 * scale, pz);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.set(scale, scale, scale);
        dummy.updateMatrix();
        trunkMesh.setMatrixAt(trIdx, dummy.matrix);

        dummy.position.set(px, s.pos.y + 6.4 * scale, pz);
        dummy.updateMatrix();
        crownMesh.setMatrixAt(trIdx, dummy.matrix);
        trIdx++;
      }
      trunkMesh.count = trIdx;
      crownMesh.count = trIdx;
      trunkMesh.instanceMatrix.needsUpdate = true;
      crownMesh.instanceMatrix.needsUpdate = true;
      this.group.add(trunkMesh, crownMesh);
    }
  };

  TrackInstance.prototype.buildWeatherAndSpray = function () {
    var w = this.weather;
    var pType = w ? w.particleType : 'none';
    if (pType === 'rain' || pType === 'storm') {
      var count = pType === 'storm' ? 950 : 620;
      var positions = new Float32Array(count * 3);
      for (var i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 44;
        positions[i * 3 + 1] = Math.random() * 18;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 44;
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      var mat = new THREE.PointsMaterial({
        color: w ? w.particleColor : 0xbae6fd,
        size: pType === 'storm' ? 0.20 : 0.14,
        transparent: true,
        opacity: pType === 'storm' ? 0.78 : 0.58
      });
      this.weatherSystem = new THREE.Points(geo, mat);
      this.group.add(this.weatherSystem);
    }

    // F1 Rooster-Tail Wet Spray / Kerb Smoke Particle Pool
    var sprayCount = 120;
    var sprayPos = new Float32Array(sprayCount * 3);
    for (var j = 0; j < sprayCount; j++) {
      sprayPos[j * 3 + 1] = -9999;
      this.wheelSprayData.push({ x: 0, y: -9999, z: 0, vx: 0, vy: 0, vz: 0, life: 0 });
    }
    var sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
    var sMat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 0.42,
      transparent: true,
      opacity: 0.55
    });
    this.wheelSpraySystem = new THREE.Points(sGeo, sMat);
    this.group.add(this.wheelSpraySystem);
    this.sprayNextIdx = 0;
  };

  TrackInstance.prototype.emitSpray = function (x, y, z, vx, vy, vz, colorHex) {
    if (!this.wheelSpraySystem || !this.wheelSprayData.length) return;
    if (colorHex && this.wheelSpraySystem.material) {
      this.wheelSpraySystem.material.color.setHex(colorHex);
    }
    var p = this.wheelSprayData[this.sprayNextIdx];
    this.sprayNextIdx = (this.sprayNextIdx + 1) % this.wheelSprayData.length;
    p.x = x;
    p.y = y + 0.18;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = 0.48 + Math.random() * 0.25;
  };

  TrackInstance.prototype.updateEffects = function (carPos, dt) {
    if (this.weatherSystem) {
      this.weatherSystem.position.set(carPos.x, carPos.y, carPos.z);
      var posAttr = this.weatherSystem.geometry.attributes.position;
      var arr = posAttr.array;
      var w = this.weather;
      var fallSpeed = w ? w.fallSpeed : 11.0;
      var drift = w ? w.drift : 0.4;
      var isStorm = w && w.particleType === 'storm';
      for (var i = 0; i < arr.length; i += 3) {
        arr[i] += (isStorm ? drift : Math.sin(arr[i + 1] + i) * drift) * dt;
        arr[i + 1] -= fallSpeed * dt;
        if (arr[i + 1] < -1.5) {
          arr[i + 1] = 16.5;
          arr[i] = (Math.random() - 0.5) * 44;
          arr[i + 2] = (Math.random() - 0.5) * 44;
        }
      }
      posAttr.needsUpdate = true;
    }

    if (this.wheelSpraySystem) {
      var sAttr = this.wheelSpraySystem.geometry.attributes.position;
      var sArr = sAttr.array;
      for (var j = 0; j < this.wheelSprayData.length; j++) {
        var p = this.wheelSprayData[j];
        if (p.life > 0) {
          p.life -= dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          p.vy -= 9.0 * dt;
          sArr[j * 3] = p.x;
          sArr[j * 3 + 1] = p.y;
          sArr[j * 3 + 2] = p.z;
        } else {
          sArr[j * 3 + 1] = -9999;
        }
      }
      sAttr.needsUpdate = true;
    }
  };

  TrackInstance.prototype.queryAt = function (x, z, hintIdx) {
    var samples = this.samples;
    var n = samples.length;
    var start = hintIdx !== undefined ? Math.max(0, hintIdx - 40) : 0;
    var end = hintIdx !== undefined ? Math.min(n - 1, hintIdx + 45) : n - 1;

    var bestIdx = start;
    var bestD2 = Infinity;

    for (var i = start; i <= end; i++) {
      var s = samples[i];
      var dx = x - s.pos.x;
      var dz = z - s.pos.z;
      var d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }

    if (bestD2 > 900 && hintIdx !== undefined) {
      for (var i = 0; i < n; i++) {
        var s = samples[i];
        var dx = x - s.pos.x;
        var dz = z - s.pos.z;
        var d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
      }
    }

    var s0 = samples[bestIdx];
    var s1 = samples[Math.min(n - 1, bestIdx + 1)];
    if (bestIdx > 0) {
      var sPrev = samples[bestIdx - 1];
      var vx = x - s0.pos.x;
      var vz = z - s0.pos.z;
      if (vx * s0.horizTan.x + vz * s0.horizTan.z < 0) {
        s1 = s0;
        s0 = sPrev;
      }
    }

    var segDx = s1.pos.x - s0.pos.x;
    var segDz = s1.pos.z - s0.pos.z;
    var segLen2 = Math.max(0.0001, segDx * segDx + segDz * segDz);
    var proj = ((x - s0.pos.x) * segDx + (z - s0.pos.z) * segDz) / segLen2;
    proj = Math.max(0, Math.min(1, proj));

    var cx = s0.pos.x + segDx * proj;
    var cy = s0.pos.y + (s1.pos.y - s0.pos.y) * proj;
    var cz = s0.pos.z + segDz * proj;

    var rx = s0.right.x * (1 - proj) + s1.right.x * proj;
    var rz = s0.right.z * (1 - proj) + s1.right.z * proj;
    var lateral = (x - cx) * rx + (z - cz) * rz;

    var width = s0.width * (1 - proj) + s1.width * proj;
    var bankAngle = s0.bankAngle * (1 - proj) + s1.bankAngle * proj;
    var slope = s0.slope * (1 - proj) + s1.slope * proj;
    var dist = s0.dist + (s1.dist - s0.dist) * proj;

    // Formula 1 profile: near-flat asphalt crown, slight +3.5cm raised sawtooth kerbs (1.0..1.32),
    // and flat +20cm outer apron/verge beyond 1.32*halfW
    var halfW = width * 0.5;
    var normLat = Math.abs(lateral) / halfW;
    var profileH = 0.03 * (1 - Math.min(1, normLat));
    if (normLat > 1.0 && normLat <= 1.32) {
      var dt = (normLat - 1.0) / 0.32;
      profileH = 0.035 * dt;
    } else if (normLat > 1.32) {
      var bt = Math.min(1.2, (normLat - 1.32) / 0.53);
      profileH = 0.035 + 0.165 * bt;
    }
    var groundY = cy + profileH - lateral * Math.sin(bankAngle);

    return {
      sampleIdx: bestIdx,
      dist: dist,
      t: dist / Math.max(1, this.totalLength),
      centerPos: { x: cx, y: cy, z: cz },
      groundY: groundY,
      lateral: lateral,
      halfWidth: halfW,
      offRoad: Math.max(0, normLat - 1.0),
      surfaceId: s0.surfaceId,
      slope: slope,
      bankAngle: bankAngle,
      tangent: s0.horizTan,
      right: s0.right
    };
  };

  G.TrackInstance = TrackInstance;
})(window.GroupBRally);
