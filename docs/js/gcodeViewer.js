/**
 * Three.js 3D G-code Color Viewer (ported from viewer3d.py)
 * Replicates exact co-extrusion cross-section orientation and Kajiya-Kay
 * anisotropic silk shading in WebGL with 60fps uniform updates.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const VERTEX_SHADER = /* glsl */ `
  attribute vec2 aNozzleVec;
  attribute vec2 aPathTangent;
  attribute vec3 aFlatNormal;

  varying vec3 vNormalEye;
  varying vec3 vFlatNormalEye;
  varying vec3 vTangentEye;
  varying vec2 vNozzleVec;
  varying vec3 vWorldPos;

  void main() {
    vNormalEye = normalize(normalMatrix * normal);
    vFlatNormalEye = normalize(normalMatrix * aFlatNormal);

    vec3 pathTangent = normalize(vec3(aPathTangent.x, aPathTangent.y, 0.0));
    vTangentEye = normalize(normalMatrix * pathTangent);

    vNozzleVec = aNozzleVec;
    vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform int uMode;       // 0: Single, 1: Dual, 2: Triple
  uniform int uMaterial;   // 0: Normal, 1: Silk, 2: Matte, 3: Transparent
  uniform vec3 uColor0;
  uniform vec3 uColor1;
  uniform vec3 uColor2;
  uniform float uRotation;
  uniform float uBrightness;
  uniform float uMaxZ;

  varying vec3 vNormalEye;
  varying vec3 vFlatNormalEye;
  varying vec3 vTangentEye;
  varying vec2 vNozzleVec;
  varying vec3 vWorldPos;

  void main() {
    if (vWorldPos.z > uMaxZ) discard;

    vec3 baseColor = uColor0;
    if (uMode > 0) {
      // Combine world-space horizontal view direction (camera -> surface) with
      // horizontal wall normal so viewing from right shows Color 1 uniformly,
      // viewing from left shows Color 2 uniformly, and front waves shift smoothly.
      vec2 viewXY = cameraPosition.xy - vWorldPos.xy;
      float vLen = length(viewXY);
      vec2 vDir = vLen > 1e-4 ? (viewXY / vLen) : vec2(0.0, -1.0);
      vec2 nDir = length(vNozzleVec) > 1e-4 ? normalize(vNozzleVec) : vDir;
      vec2 effDir = normalize(vDir * 0.75 + nDir * 0.25);

      float angle = degrees(atan(effDir.y, effDir.x));
      if (angle < 0.0) angle += 360.0;
      float shifted = mod(angle - uRotation + 360.0, 360.0);

      if (uMode == 1) {
        // Smooth transition across the 90° and 270° boundaries
        float w1 = smoothstep(84.0, 96.0, shifted) * (1.0 - smoothstep(264.0, 276.0, shifted));
        baseColor = mix(uColor0, uColor1, w1);
      } else {
        float w1 = smoothstep(84.0, 96.0, shifted) * (1.0 - smoothstep(204.0, 216.0, shifted));
        float w2 = smoothstep(204.0, 216.0, shifted) * (1.0 - smoothstep(324.0, 336.0, shifted));
        float w0 = clamp(1.0 - w1 - w2, 0.0, 1.0);
        baseColor = uColor0 * w0 + uColor1 * w1 + uColor2 * w2;
      }
    }

    // Distance-adaptive anti-moire: when a single screen pixel spans a large fraction
    // of the 0.2mm layer pitch, blend bead normal toward the smooth horizontal wall normal.
    float pixelZ = fwidth(vWorldPos.z);
    float moireBlend = smoothstep(0.035, 0.16, pixelZ);
    vec3 nRaw = normalize(mix(normalize(vNormalEye), normalize(vFlatNormalEye), moireBlend));
    vec3 n = gl_FrontFacing ? nRaw : -nRaw;

    vec3 l = normalize(vec3(0.45, 0.5, 1.0));
    vec3 v = vec3(0.0, 0.0, 1.0);
    float diff = max(dot(n, l), 0.0);

    if (uMaterial == 1) {
      // Kajiya-Kay anisotropic silk highlight
      vec3 h = normalize(l + v);
      float dotTH = dot(normalize(vTangentEye), h);
      float sinTH = sqrt(max(1.0 - dotTH * dotTH, 0.0));
      float spec = pow(sinTH, 48.0) * 1.35;

      vec3 highlightColor = mix(vec3(1.0), baseColor + vec3(0.55), 0.35);
      vec3 finalColor = baseColor * (0.40 + diff * 0.60) * uBrightness
                      + highlightColor * spec * uBrightness;
      finalColor = finalColor / (1.0 + finalColor * 0.22);
      gl_FragColor = vec4(finalColor, 1.0);
    } else if (uMaterial == 2) {
      // Matte
      vec3 finalColor = baseColor * (0.58 + diff * 0.42) * uBrightness;
      gl_FragColor = vec4(finalColor, 1.0);
    } else if (uMaterial == 3) {
      // Transparent
      vec3 h = normalize(l + v);
      float spec = pow(max(dot(n, h), 0.0), 32.0) * 0.4;
      vec3 finalColor = baseColor * (0.35 + diff * 0.65) * uBrightness + vec3(spec);
      gl_FragColor = vec4(finalColor, 0.42);
    } else {
      // Normal PLA
      vec3 h = normalize(l + v);
      float spec = pow(max(dot(n, h), 0.0), 16.0) * 0.2;
      vec3 finalColor = baseColor * (0.38 + diff * 0.62) * uBrightness + vec3(spec);
      gl_FragColor = vec4(finalColor, 1.0);
    }
  }
`;

const MODE_MAP = { Single: 0, Dual: 1, Triple: 2 };
const MATERIAL_MAP = { Normal: 0, Silk: 1, Matte: 2, Transparent: 3 };

export class GcodeViewer3D {
  constructor(container) {
    this.container = container;
    this.currentMesh = null;
    this.modelBounds = null;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf4f5f7);

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 4000);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(125, -140, 140);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(125, 125, 20);
    this.controls.update();

    this.uniforms = {
      uMode: { value: 1 },
      uMaterial: { value: 1 },
      uColor0: { value: new THREE.Vector3(1.0, 0.0, 1.0) },
      uColor1: { value: new THREE.Vector3(100 / 255, 149 / 255, 237 / 255) },
      uColor2: { value: new THREE.Vector3(0.0, 1.0, 0.0) },
      uRotation: { value: 90.0 },
      uBrightness: { value: 1.0 },
      uMaxZ: { value: 1e6 },
    };

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: this.uniforms,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
    });

    this.bedGroup = this._createBedAndAxes();
    this.scene.add(this.bedGroup);

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);

    this._animate = () => {
      requestAnimationFrame(this._animate);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    this._animate();
  }

  _createBedAndAxes() {
    const group = new THREE.Group();

    // 250x250 build plate grid on XY plane (Z=0), origin at (0,0,0)
    this.gridLight = new THREE.GridHelper(250, 25, 0xb8bec8, 0xdce0e6);
    this.gridLight.rotation.x = Math.PI / 2;
    this.gridLight.position.set(125, 125, -0.05);
    group.add(this.gridLight);

    this.gridDark = new THREE.GridHelper(250, 25, 0x383b42, 0x22242a);
    this.gridDark.rotation.x = Math.PI / 2;
    this.gridDark.position.set(125, 125, -0.05);
    this.gridDark.visible = false;
    group.add(this.gridDark);

    // Subtle build plate border
    const borderGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(250, 250));
    this.borderMat = new THREE.LineBasicMaterial({ color: 0x9ca3af });
    const border = new THREE.LineSegments(borderGeo, this.borderMat);
    border.position.set(125, 125, -0.02);
    group.add(border);

    // X / Y / Z axes at origin
    const axes = new THREE.AxesHelper(40);
    group.add(axes);

    // Cones indicating +X (red) and +Y (green) at bed edge
    const coneGeo = new THREE.ConeGeometry(3.2, 14, 16);
    const arrowX = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    arrowX.rotation.z = -Math.PI / 2;
    arrowX.position.set(257, 0, 0);
    group.add(arrowX);

    const arrowY = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    arrowY.position.set(0, 257, 0);
    group.add(arrowY);

    return group;
  }

  setTheme(theme) {
    if (theme === 'light') {
      this.scene.background = new THREE.Color(0xf4f5f7);
      if (this.gridLight) this.gridLight.visible = true;
      if (this.gridDark) this.gridDark.visible = false;
      if (this.borderMat) this.borderMat.color.setHex(0x9ca3af);
    } else {
      this.scene.background = new THREE.Color(0x141517);
      if (this.gridLight) this.gridLight.visible = false;
      if (this.gridDark) this.gridDark.visible = true;
      if (this.borderMat) this.borderMat.color.setHex(0x4b5563);
    }
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  updateConfig(config) {
    this.uniforms.uMode.value = MODE_MAP[config.mode] ?? 1;
    this.uniforms.uMaterial.value = MATERIAL_MAP[config.material] ?? 1;
    this.uniforms.uRotation.value = Number(config.rotation) || 0;
    this.uniforms.uBrightness.value = Number(config.brightness) || 1.0;

    const cols = config.colors || [[255, 0, 255], [100, 149, 237]];
    const c0 = cols[0] || [200, 200, 200];
    const c1 = cols[1] || c0;
    const c2 = cols[2] || c0;
    this.uniforms.uColor0.value.set(c0[0] / 255, c0[1] / 255, c0[2] / 255);
    this.uniforms.uColor1.value.set(c1[0] / 255, c1[1] / 255, c1[2] / 255);
    this.uniforms.uColor2.value.set(c2[0] / 255, c2[1] / 255, c2[2] / 255);

    const isTransparent = config.material === 'Transparent';
    if (this.material.transparent !== isTransparent) {
      this.material.transparent = isTransparent;
      this.material.depthWrite = !isTransparent;
      this.material.needsUpdate = true;
    }

    if (typeof config.maxZ === 'number') {
      this.uniforms.uMaxZ.value = config.maxZ;
    }
  }

  setMaxZ(z) {
    this.uniforms.uMaxZ.value = z;
  }

  setGcodeData(paths, config) {
    if (this.currentMesh) {
      this.scene.remove(this.currentMesh);
      this.currentMesh.geometry.dispose();
      this.currentMesh = null;
    }

    if (!paths || paths.length === 0) {
      this.modelBounds = null;
      return { triangles: 0, vertices: 0 };
    }

    const segments = 6;
    // For a 6-sided bead, max |sin(60°)| = 0.866; layerH = 0.26 ensures actual Z height
    // (0.26 * 0.866 = 0.225mm) overlaps the 0.20mm layer pitch with zero gaps.
    const layerH = 0.26;
    const halfH = layerH * 0.5;

    // Pre-calculate total vertices & indices for zero-GC TypedArray allocation
    let totalVerts = 0;
    let totalIndices = 0;
    for (let p = 0; p < paths.length; p++) {
      const nPts = paths[p].widths.length;
      if (nPts < 2) continue;
      totalVerts += nPts * segments;
      totalIndices += (nPts - 1) * segments * 6;
    }

    if (totalVerts === 0) return { triangles: 0, vertices: 0 };

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const flatNormals = new Float32Array(totalVerts * 3);
    const nozzleVecs = new Float32Array(totalVerts * 2);
    const pathTangents = new Float32Array(totalVerts * 2);
    const indices = new Uint32Array(totalIndices);

    const cosA = new Float32Array(segments);
    const sinA = new Float32Array(segments);
    const angA = new Float32Array(segments);
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * Math.PI * 2;
      angA[j] = a;
      cosA[j] = Math.cos(a);
      sinA[j] = Math.sin(a);
    }

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    let vCursor = 0;
    let iCursor = 0;

    for (let p = 0; p < paths.length; p++) {
      const pts = paths[p].points;
      const widths = paths[p].widths;
      const nPts = widths.length;
      if (nPts < 2) continue;

      const baseVertex = vCursor;

      for (let i = 0; i < nPts; i++) {
        const px = pts[i * 3];
        const py = pts[i * 3 + 1];
        const pz = pts[i * 3 + 2];

        let dx, dy, dz;
        if (i < nPts - 1) {
          dx = pts[(i + 1) * 3] - px;
          dy = pts[(i + 1) * 3 + 1] - py;
          dz = pts[(i + 1) * 3 + 2] - pz;
        } else {
          dx = px - pts[(i - 1) * 3];
          dy = py - pts[(i - 1) * 3 + 1];
          dz = pz - pts[(i - 1) * 3 + 2];
        }

        const len = Math.hypot(dx, dy, dz);
        if (len >= 1e-4) {
          dx /= len; dy /= len; dz /= len;
        } else {
          dx = 1; dy = 0; dz = 0;
        }

        // right = cross(dir, (0, 0, 1)) = (dy, -dx, 0)
        let rx = dy;
        let ry = -dx;
        let rz = 0;
        const rLen = Math.hypot(rx, ry);
        if (rLen >= 1e-4) {
          rx /= rLen; ry /= rLen;
        } else {
          rx = 1; ry = 0; rz = 0;
        }

        // up_vec = cross(right, dir)
        let ux = ry * dz - rz * dy;
        let uy = rz * dx - rx * dz;
        let uz = rx * dy - ry * dx;
        const uLen = Math.hypot(ux, uy, uz);
        if (uLen >= 1e-4) {
          ux /= uLen; uy /= uLen; uz /= uLen;
        } else {
          ux = 0; uy = 0; uz = 1;
        }

        let rad = widths[i] * 0.5;
        if (rad < 0.05) rad = 0.05;
        else if (rad > 0.4) rad = 0.4;

        const P = Math.atan2(dy, dx);

        for (let j = 0; j < segments; j++) {
          const rc = rad * cosA[j];
          const hs = halfH * sinA[j];

          const offX = rx * rc + ux * hs;
          const offY = ry * rc + uy * hs;
          const offZ = rz * rc + uz * hs;

          const vx = px + offX;
          const vy = py + offY;
          const vz = pz + offZ;

          if (vx < minX) minX = vx; if (vx > maxX) maxX = vx;
          if (vy < minY) minY = vy; if (vy > maxY) maxY = vy;
          if (vz < minZ) minZ = vz; if (vz > maxZ) maxZ = vz;

          const v3 = vCursor * 3;
          positions[v3] = vx;
          positions[v3 + 1] = vy;
          positions[v3 + 2] = vz;

          const nLen = Math.hypot(offX, offY, offZ) || 1.0;
          normals[v3] = offX / nLen;
          normals[v3 + 1] = offY / nLen;
          normals[v3 + 2] = offZ / nLen;

          // Smooth horizontal wall normal (sign of cosA keeps inner vs outer side)
          const sideSign = cosA[j] >= 0 ? 1.0 : -1.0;
          const wallNx = rx * sideSign;
          const wallNy = ry * sideSign;
          flatNormals[v3] = wallNx;
          flatNormals[v3 + 1] = wallNy;
          flatNormals[v3 + 2] = 0.0;

          // Physical co-extrusion orientation: color depends on the world-space XY
          // outward direction of the bead surface (not vertical Z angle around the bead).
          const v2 = vCursor * 2;
          nozzleVecs[v2] = wallNx;
          nozzleVecs[v2 + 1] = wallNy;

          pathTangents[v2] = dx;
          pathTangents[v2 + 1] = dy;

          vCursor++;
        }
      }

      for (let i = 0; i < nPts - 1; i++) {
        const idxStart = baseVertex + i * segments;
        for (let j = 0; j < segments; j++) {
          const jNext = (j + 1) % segments;
          const v0 = idxStart + j;
          const v1 = idxStart + jNext;
          const v2 = idxStart + segments + j;
          const v3 = idxStart + segments + jNext;

          indices[iCursor++] = v0;
          indices[iCursor++] = v1;
          indices[iCursor++] = v2;
          indices[iCursor++] = v1;
          indices[iCursor++] = v3;
          indices[iCursor++] = v2;
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('aFlatNormal', new THREE.BufferAttribute(flatNormals, 3));
    geometry.setAttribute('aNozzleVec', new THREE.BufferAttribute(nozzleVecs, 2));
    geometry.setAttribute('aPathTangent', new THREE.BufferAttribute(pathTangents, 2));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));

    this.currentMesh = new THREE.Mesh(geometry, this.material);
    this.scene.add(this.currentMesh);

    this.modelBounds = {
      min: new THREE.Vector3(minX, minY, minZ),
      max: new THREE.Vector3(maxX, maxY, maxZ),
    };

    this.fitCamera();
    if (config) this.updateConfig(config);

    return {
      triangles: Math.floor(totalIndices / 3),
      vertices: totalVerts,
    };
  }

  fitCamera() {
    if (!this.modelBounds) return;
    const center = new THREE.Vector3().addVectors(this.modelBounds.min, this.modelBounds.max).multiplyScalar(0.5);
    const sizeVec = new THREE.Vector3().subVectors(this.modelBounds.max, this.modelBounds.min);
    const maxDim = Math.max(sizeVec.x, sizeVec.y, sizeVec.z, 20);
    const dist = maxDim * 1.75;

    this.controls.target.copy(center);
    this.camera.position.set(
      center.x + dist * 0.62,
      center.y - dist * 0.78,
      center.z + dist * 0.55
    );
    this.controls.update();
  }
}
