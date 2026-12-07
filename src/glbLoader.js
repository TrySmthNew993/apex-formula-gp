/**
 * APEX FORMULA GP — Zero-Dependency glTF 2.0 Binary (.glb) Loader & UV Livery Projector
 * Parses assets/models/f1_2018_car.glb offline, preserves embedded PBR textures/normal maps,
 * projects un-mirrored car-space livery UVs onto painted aerodynamic body panels, splits T-Cam
 * material groups by driver, and shares BufferGeometries across player & AI rival cars.
 */
window.GroupBRally = window.GroupBRally || {};

(function (G) {
  'use strict';

  var COMPONENT_TYPES = {
    5120: { size: 1, array: Int8Array },
    5121: { size: 1, array: Uint8Array },
    5122: { size: 2, array: Int16Array },
    5123: { size: 2, array: Uint16Array },
    5125: { size: 4, array: Uint32Array },
    5126: { size: 4, array: Float32Array }
  };

  var TYPE_COMPONENTS = {
    SCALAR: 1,
    VEC2: 2,
    VEC3: 3,
    VEC4: 4,
    MAT4: 16
  };

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function readAccessor(gltf, binBuffer, accIdx) {
    var acc = gltf.accessors[accIdx];
    var bv = gltf.bufferViews[acc.bufferView];
    var compInfo = COMPONENT_TYPES[acc.componentType];
    var numComp = TYPE_COMPONENTS[acc.type] || 1;
    var count = acc.count;
    var baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    var stride = bv.byteStride || (compInfo.size * numComp);

    var out = new compInfo.array(count * numComp);
    if (stride === compInfo.size * numComp && (baseOffset % compInfo.size === 0)) {
      var view = new compInfo.array(binBuffer, baseOffset, count * numComp);
      out.set(view);
      return out;
    }

    var dv = new DataView(binBuffer);
    for (var i = 0; i < count; i++) {
      var off = baseOffset + i * stride;
      for (var c = 0; c < numComp; c++) {
        var elemOff = off + c * compInfo.size;
        if (acc.componentType === 5126) out[i * numComp + c] = dv.getFloat32(elemOff, true);
        else if (acc.componentType === 5125) out[i * numComp + c] = dv.getUint32(elemOff, true);
        else if (acc.componentType === 5123) out[i * numComp + c] = dv.getUint16(elemOff, true);
        else if (acc.componentType === 5121) out[i * numComp + c] = dv.getUint8(elemOff);
      }
    }
    return out;
  }

  function buildGeometryFromPrimitive(gltf, binBuffer, prim, meshName) {
    var geom = new THREE.BufferGeometry();
    var attrs = prim.attributes || {};

    if (attrs.POSITION !== undefined) {
      var pos = readAccessor(gltf, binBuffer, attrs.POSITION);
      geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    }
    if (attrs.NORMAL !== undefined) {
      var nrm = readAccessor(gltf, binBuffer, attrs.NORMAL);
      geom.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    }
    if (attrs.TEXCOORD_0 !== undefined) {
      var uv = readAccessor(gltf, binBuffer, attrs.TEXCOORD_0);
      geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    if (prim.indices !== undefined) {
      var idxData = readAccessor(gltf, binBuffer, prim.indices);
      geom.setIndex(new THREE.BufferAttribute(idxData, 1));
    }

    geom = applyCarSpaceLiveryUVs(meshName, geom);
    if (!geom.attributes.normal) geom.computeVertexNormals();
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    geom.userData = { sharedTemplate: true };
    return geom;
  }

  function applyCarSpaceLiveryUVs(meshName, geom) {
    var needsDualSide = (meshName === 'Chassis_Monocoque_02_carbon_gloss_geom');
    var needsTCamSplit = (meshName === 'Mirrors_And_Camera_00_carbon_gloss_geom');
    var projectMode = null;

    if (meshName === 'Chassis_Monocoque_00_carbon_gloss_geom') projectMode = 'nose';
    else if (meshName === 'Chassis_Monocoque_01_carbon_gloss_geom') projectMode = 'tub';
    else if (meshName === 'Chassis_Monocoque_02_carbon_gloss_geom') projectMode = 'engine_cover';
    else if (meshName === 'Sidepods_Left_00_carbon_gloss_geom') projectMode = 'sidepod_left';
    else if (meshName === 'Sidepods_Right_00_carbon_gloss_geom') projectMode = 'sidepod_right';
    else if (meshName === 'FrontWing_Assembly_00_carbon_gloss_geom') projectMode = 'front_wing';
    else if (meshName === 'RearWing_Assembly_00_carbon_gloss_geom') projectMode = 'rear_wing';
    else if (
      meshName === 'Chassis_Monocoque_03_carbon_gloss_geom' ||
      meshName === 'Halo_Assembly_00_carbon_gloss_geom' ||
      meshName === 'Mirrors_And_Camera_00_carbon_gloss_geom'
    ) {
      projectMode = 'solid_wrap';
    }

    if (!projectMode) return geom;

    if ((needsDualSide || needsTCamSplit) && geom.index) {
      geom = geom.toNonIndexed();
    }

    var posAttr = geom.attributes.position;
    var uvArr = new Float32Array(posAttr.count * 2);

    if (needsDualSide) {
      // Un-mirrored left vs right projection for Engine Cover & Shark Fin
      for (var i = 0; i < posAttr.count; i += 3) {
        var x0 = posAttr.getX(i), y0 = posAttr.getY(i), z0 = posAttr.getZ(i);
        var x1 = posAttr.getX(i + 1), y1 = posAttr.getY(i + 1), z1 = posAttr.getZ(i + 1);
        var x2 = posAttr.getX(i + 2), y2 = posAttr.getY(i + 2), z2 = posAttr.getZ(i + 2);

        var ux = x1 - x0, uy = y1 - y0, uz = z1 - z0;
        var vx = x2 - x0, vy = y2 - y0, vz = z2 - z0;
        var nx = uy * vz - uz * vy;
        var cx = (x0 + x1 + x2) / 3;
        var isLeft = Math.abs(nx) > 1e-4 ? (nx >= 0) : (cx >= 0);

        for (var k = 0; k < 3; k++) {
          var vx_k = posAttr.getX(i + k);
          var vy_k = posAttr.getY(i + k);
          var vz_k = posAttr.getZ(i + k);
          var u = isLeft ? clamp01((0.0 - vz_k) / 2.10) : clamp01((vz_k + 2.10) / 2.10);
          var v = clamp01((vy_k - 0.05) / 0.92);
          if (Math.abs(nx) < 0.05 && vy_k > 0.85) {
            u = clamp01((vx_k + 0.25) / 0.50);
          }
          uvArr[(i + k) * 2] = u;
          uvArr[(i + k) * 2 + 1] = v;
        }
      }
      geom.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      return geom;
    }

    if (needsTCamSplit) {
      // Partition triangles: T-Cam overhead (cy > 0.86) -> group 1, Mirrors/NoseCam -> group 0
      var lowTris = [];
      var highTris = [];
      var nrmAttr = geom.attributes.normal;
      var hasNrm = !!nrmAttr;

      for (var t = 0; t < posAttr.count; t += 3) {
        var avgY = (posAttr.getY(t) + posAttr.getY(t + 1) + posAttr.getY(t + 2)) / 3;
        var target = avgY > 0.86 ? highTris : lowTris;
        for (var q = 0; q < 3; q++) {
          var idx = t + q;
          var px = posAttr.getX(idx), py = posAttr.getY(idx), pz = posAttr.getZ(idx);
          target.push({
            px: px, py: py, pz: pz,
            nx: hasNrm ? nrmAttr.getX(idx) : 0,
            ny: hasNrm ? nrmAttr.getY(idx) : 1,
            nz: hasNrm ? nrmAttr.getZ(idx) : 0,
            u: clamp01((px + 0.55) / 1.10),
            v: clamp01((pz + 0.35) / 2.45)
          });
        }
      }

      var merged = lowTris.concat(highTris);
      var newPos = new Float32Array(merged.length * 3);
      var newNrm = new Float32Array(merged.length * 3);
      var newUv = new Float32Array(merged.length * 2);
      for (var m = 0; m < merged.length; m++) {
        var o = merged[m];
        newPos[m * 3] = o.px; newPos[m * 3 + 1] = o.py; newPos[m * 3 + 2] = o.pz;
        newNrm[m * 3] = o.nx; newNrm[m * 3 + 1] = o.ny; newNrm[m * 3 + 2] = o.nz;
        newUv[m * 2] = o.u; newUv[m * 2 + 1] = o.v;
      }
      var splitGeom = new THREE.BufferGeometry();
      splitGeom.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
      splitGeom.setAttribute('normal', new THREE.BufferAttribute(newNrm, 3));
      splitGeom.setAttribute('uv', new THREE.BufferAttribute(newUv, 2));
      splitGeom.clearGroups();
      splitGeom.addGroup(0, lowTris.length, 0);
      splitGeom.addGroup(lowTris.length, highTris.length, 1);
      return splitGeom;
    }

    for (var j = 0; j < posAttr.count; j++) {
      var x = posAttr.getX(j);
      var y = posAttr.getY(j);
      var z = posAttr.getZ(j);
      var u = 0.5;
      var v = 0.5;

      if (projectMode === 'nose') {
        u = clamp01((x + 0.30) / 0.60);
        v = clamp01((2.64 - z) / 2.12);
      } else if (projectMode === 'tub') {
        u = clamp01((x + 0.31) / 0.62);
        v = clamp01((0.60 - z) / 0.86);
      } else if (projectMode === 'sidepod_left') {
        u = clamp01((0.70 - z) / 2.30);
        v = clamp01((y - 0.08) / 0.52);
      } else if (projectMode === 'sidepod_right') {
        u = clamp01((z + 1.60) / 2.30);
        v = clamp01((y - 0.08) / 0.52);
      } else if (projectMode === 'front_wing') {
        u = clamp01((x + 0.90) / 1.80);
        v = clamp01((2.80 - z) / 0.72);
      } else if (projectMode === 'rear_wing') {
        u = clamp01((x + 0.48) / 0.96);
        v = clamp01((y - 0.56) / 0.26);
      } else {
        u = clamp01((x + 0.55) / 1.10);
        v = clamp01((z + 0.35) / 2.45);
      }

      uvArr[j * 2] = u;
      uvArr[j * 2 + 1] = v;
    }
    geom.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    return geom;
  }

  function loadEmbeddedTexture(gltf, binBuffer, texIdx, isSRGB, repeatWrap) {
    return new Promise(function (resolve) {
      var texDef = gltf.textures[texIdx];
      var imgDef = gltf.images[texDef.source];
      var bv = gltf.bufferViews[imgDef.bufferView];
      var slice = new Uint8Array(binBuffer, bv.byteOffset || 0, bv.byteLength);
      var blob = new Blob([slice], { type: imgDef.mimeType || 'image/png' });
      var objectUrl = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(objectUrl);
        var tex = new THREE.Texture(img);
        tex.flipY = false;
        tex.wrapS = repeatWrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.wrapT = repeatWrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        if (isSRGB && 'colorSpace' in tex && THREE.SRGBColorSpace) {
          tex.colorSpace = THREE.SRGBColorSpace;
        }
        tex.userData = { sharedTemplate: true };
        tex.needsUpdate = true;
        resolve(tex);
      };
      img.onerror = function () {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      };
      img.src = objectUrl;
    });
  }

  function buildBaseMaterial(matDef, textures) {
    var pbr = matDef.pbrMetallicRoughness || {};
    var opts = {
      name: matDef.name || '',
      roughness: pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.6,
      metalness: pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.2,
      side: matDef.doubleSided ? THREE.DoubleSide : THREE.FrontSide
    };
    if (pbr.baseColorFactor) {
      opts.color = new THREE.Color(pbr.baseColorFactor[0], pbr.baseColorFactor[1], pbr.baseColorFactor[2]);
    }
    if (pbr.baseColorTexture) {
      opts.map = textures[pbr.baseColorTexture.index] || null;
    }
    if (pbr.metallicRoughnessTexture) {
      var mrTex = textures[pbr.metallicRoughnessTexture.index] || null;
      if (mrTex) {
        opts.roughnessMap = mrTex;
        opts.metalnessMap = mrTex;
      }
    }
    if (matDef.normalTexture) {
      opts.normalMap = textures[matDef.normalTexture.index] || null;
    }
    if (matDef.emissiveFactor) {
      opts.emissive = new THREE.Color(matDef.emissiveFactor[0], matDef.emissiveFactor[1], matDef.emissiveFactor[2]);
    }
    if (matDef.emissiveTexture) {
      opts.emissiveMap = textures[matDef.emissiveTexture.index] || null;
    }
    var mat = new THREE.MeshStandardMaterial(opts);
    mat.userData = { sharedTemplate: true };
    return mat;
  }

  G.CAR_GLB_TEMPLATE = null;
  var loadingPromise = null;
  var readyCallbacks = [];

  G.whenCarGLBReady = function (cb) {
    if (G.CAR_GLB_TEMPLATE) {
      cb(G.CAR_GLB_TEMPLATE);
      return;
    }
    if (typeof cb === 'function') readyCallbacks.push(cb);
  };

  G.loadCarGLBTemplate = function (url) {
    if (G.CAR_GLB_TEMPLATE) return Promise.resolve(G.CAR_GLB_TEMPLATE);
    if (loadingPromise) return loadingPromise;

    loadingPromise = fetch(url)
      .then(function (resp) {
        if (!resp.ok) throw new Error('Failed to load GLB ' + url + ' (' + resp.status + ')');
        return resp.arrayBuffer();
      })
      .then(function (buf) {
        var dv = new DataView(buf);
        var magic = dv.getUint32(0, true);
        if (magic !== 0x46546C67) throw new Error('Invalid GLB magic');

        var jsonLen = dv.getUint32(12, true);
        var jsonChunkType = dv.getUint32(16, true);
        if (jsonChunkType !== 0x4E4F534A) throw new Error('Expected JSON chunk in GLB');

        var decoder = new TextDecoder('utf-8');
        var jsonText = decoder.decode(new Uint8Array(buf, 20, jsonLen));
        var gltf = JSON.parse(jsonText);

        var binHeaderOffset = 20 + jsonLen;
        var binLen = dv.getUint32(binHeaderOffset, true);
        var binBuffer = buf.slice(binHeaderOffset + 8, binHeaderOffset + 8 + binLen);

        // Identify which textures need sRGB vs Linear + RepeatWrapping
        var srgbTexIdx = {};
        var clampTexIdx = {};
        (gltf.materials || []).forEach(function (m) {
          var pbr = m.pbrMetallicRoughness || {};
          if (pbr.baseColorTexture) srgbTexIdx[pbr.baseColorTexture.index] = true;
          if (m.emissiveTexture) srgbTexIdx[m.emissiveTexture.index] = true;
          if (m.name === 'SteeringWheel_Telemetry_HUD' || m.name === 'Pirelli_PZero_Supersoft_Slick') {
            if (pbr.baseColorTexture) clampTexIdx[pbr.baseColorTexture.index] = true;
            if (pbr.metallicRoughnessTexture) clampTexIdx[pbr.metallicRoughnessTexture.index] = true;
            if (m.normalTexture) clampTexIdx[m.normalTexture.index] = true;
            if (m.emissiveTexture) clampTexIdx[m.emissiveTexture.index] = true;
          }
        });

        var texPromises = (gltf.textures || []).map(function (_t, idx) {
          return loadEmbeddedTexture(gltf, binBuffer, idx, !!srgbTexIdx[idx], !clampTexIdx[idx]);
        });

        return Promise.all(texPromises).then(function (textures) {
          var baseMaterials = (gltf.materials || []).map(function (matDef) {
            return buildBaseMaterial(matDef, textures);
          });

          var meshGeomCache = (gltf.meshes || []).map(function (m) {
            var prim = m.primitives[0];
            return {
              name: m.name || '',
              geometry: buildGeometryFromPrimitive(gltf, binBuffer, prim, m.name || ''),
              materialIndex: prim.material !== undefined ? prim.material : 0
            };
          });

          var template = {
            gltf: gltf,
            textures: textures,
            baseMaterials: baseMaterials,
            meshGeomCache: meshGeomCache
          };
          G.CAR_GLB_TEMPLATE = template;

          var cbs = readyCallbacks.slice();
          readyCallbacks.length = 0;
          cbs.forEach(function (fn) {
            try { fn(template); } catch (e) { console.error(e); }
          });

          return template;
        });
      })
      .catch(function (err) {
        console.error('GLB preload error:', err);
        loadingPromise = null;
        return null;
      });

    return loadingPromise;
  };

  /**
   * Instantiates the 3D F1 GLB model sharing BufferGeometries and applying custom team materials.
   * Rotated Math.PI around Y so forward aligns with -Z (matching FormulaPhysics & StageEngine).
   * Front/Rear wheels are wrapped in steerGroup + spinGroup pivots and front Brake_Uprights
   * track front wheel steering.
   */
  G.instantiateF1CarFromGLB = function (materialResolver, isBot) {
    var tpl = G.CAR_GLB_TEMPLATE;
    if (!tpl) return null;

    var gltf = tpl.gltf;
    var root = new THREE.Group();
    var carAlign = new THREE.Group();
    carAlign.rotation.y = Math.PI;
    root.add(carAlign);

    var wheels = [];
    var frontSteerBySide = {};
    var uprightNodes = {};
    var steeringPivot = null;
    var steeringHudMesh = null;
    var rainLightMat = null;

    var WHEEL_PIVOTS = {
      Wheel_FL: { x: 0.8475, y: 0.332, z: 1.76, isFront: true, side: 'FL', radius: 0.332 },
      Wheel_FR: { x: -0.8475, y: 0.332, z: 1.76, isFront: true, side: 'FR', radius: 0.332 },
      Wheel_RL: { x: 0.7975, y: 0.332, z: -1.86, isFront: false, side: 'RL', radius: 0.332 },
      Wheel_RR: { x: -0.7975, y: 0.332, z: -1.86, isFront: false, side: 'RR', radius: 0.332 }
    };

    function createNodeObj(nodeIdx, parentObj) {
      var n = gltf.nodes[nodeIdx];
      var nodeName = n.name || ('Node_' + nodeIdx);
      var wp = WHEEL_PIVOTS[nodeName];

      var obj;
      if (wp) {
        var steerGroup = new THREE.Group();
        steerGroup.name = nodeName + '_SteerPivot';
        steerGroup.position.set(wp.x, wp.y, wp.z);
        parentObj.add(steerGroup);

        var spinGroup = new THREE.Group();
        spinGroup.name = nodeName + '_SpinPivot';
        steerGroup.add(spinGroup);

        wheels.push({ steer: steerGroup, spin: spinGroup, isFront: wp.isFront, radius: wp.radius });
        if (wp.isFront) frontSteerBySide[wp.side] = steerGroup;
        obj = spinGroup;
      } else {
        obj = new THREE.Group();
        obj.name = nodeName;
        if (n.matrix && !wp) {
          var mat = new THREE.Matrix4();
          mat.fromArray(n.matrix);
          mat.decompose(obj.position, obj.quaternion, obj.scale);
        } else {
          if (n.translation) obj.position.set(n.translation[0], n.translation[1], n.translation[2]);
          if (n.rotation) obj.quaternion.set(n.rotation[0], n.rotation[1], n.rotation[2], n.rotation[3]);
          if (n.scale) obj.scale.set(n.scale[0], n.scale[1], n.scale[2]);
        }

        if (nodeName === 'Brake_Upright_FL' || nodeName === 'Brake_Upright_FR') {
          uprightNodes[nodeName === 'Brake_Upright_FL' ? 'FL' : 'FR'] = obj;
        }
        parentObj.add(obj);
      }

      if (n.mesh !== undefined && n.mesh !== null) {
        var mInfo = tpl.meshGeomCache[n.mesh];
        var baseMat = tpl.baseMaterials[mInfo.materialIndex];
        var resolvedMat = materialResolver ? materialResolver(nodeName, mInfo.name, mInfo.materialIndex, baseMat) : baseMat;

        var mesh = new THREE.Mesh(mInfo.geometry, resolvedMat);
        mesh.name = mInfo.name;
        var smallPart = isBot && (
          nodeName.indexOf('Brake_Upright') === 0 ||
          nodeName.indexOf('Cockpit_Interior') === 0 ||
          nodeName.indexOf('Suspension_') === 0
        );
        mesh.castShadow = !smallPart;
        mesh.receiveShadow = true;

        if (nodeName.indexOf('Cockpit_Interior_03_steering_hud') === 0) {
          steeringHudMesh = mesh;
        }
        if (nodeName.indexOf('Undertray_Floor_Diffuser_03_rain_light') === 0 && resolvedMat) {
          rainLightMat = resolvedMat;
        }
        obj.add(mesh);
      }

      if (n.children) {
        for (var c = 0; c < n.children.length; c++) {
          createNodeObj(n.children[c], obj);
        }
      }
    }

    var sceneRootIdx = (gltf.scenes && gltf.scenes[0] && gltf.scenes[0].nodes && gltf.scenes[0].nodes[0]) || 0;
    createNodeObj(sceneRootIdx, carAlign);

    // Parent front brake uprights under front steer pivots so calipers turn cleanly with front wheels
    ['FL', 'FR'].forEach(function (side) {
      var upObj = uprightNodes[side];
      var stGrp = frontSteerBySide[side];
      var wp = WHEEL_PIVOTS['Wheel_' + side];
      if (upObj && stGrp && wp) {
        stGrp.add(upObj);
        upObj.position.set(-wp.x, -wp.y, -wp.z);
      }
    });

    root.userData.wheels = wheels;
    root.userData.spinSign = 1;
    root.userData.drsFlap = null;
    root.userData.rainLightMat = rainLightMat;
    root.userData.steeringHudMesh = steeringHudMesh;
    root.userData.steeringPivot = steeringPivot;
    root.userData.isGLBCar = true;
    return root;
  };
})(window.GroupBRally);
