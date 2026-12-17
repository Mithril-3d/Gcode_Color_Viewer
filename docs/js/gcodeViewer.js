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
  varying float vWorldZ;

  void main() {
    vNormalEye = normalize(normalMatrix * normal);
    vFlatNormalEye = normalize(normalMatrix * aFlatNormal);

    vec3 pathTangent = normalize(vec3(aPathTangent.x, aPathTangent.y, 0.0));
    vTangentEye = normalize(normalMatrix * pathTangent);

    vNozzleVec = aNozzleVec;
    vWorldZ = position.z;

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
  varying float vWorldZ;

  void main() {
    if (vWorldZ > uMaxZ) discard;

    vec3 baseColor = uColor0;
    if (uMode > 0) {
      // Purely physical world-space XY co-extrusion angle (Z-axis rotation in nozzle).
      // Independent of camera angle so each bead splits cleanly into 2 or 3 colors.
      float angle = degrees(atan(vNozzleVec.y, vNozzleVec.x));
      if (angle < 0.0) angle += 360.0;
      float shifted = mod(angle - uRotation + 360.0, 360.0);

      if (uMode == 1) {
        // Smooth physical transition across the 90° and 270° co-extrusion seam
        // (eliminates harsh cow-spot binary banding on shallow waves while keeping
        // opposite sides of every bead 100% distinct colors)
        float w1 = smoothstep(72.0, 108.0, shifted) * (1.0 - smoothstep(252.0, 288.0, shifted));
        baseColor = mix(uColor0, uColor1, w1);
      } else {
        float w1 = smoothstep(72.0, 108.0, shifted) * (1.0 - smoothstep(192.0, 228.0, shifted));
        float w2 = smoothstep(192.0, 228.0, shifted) * (1.0 - smoothstep(312.0, 348.0, shifted));
        float w0 = clamp(1.0 - w1 - w2, 0.0, 1.0);
        baseColor = uColor0 * w0 + uColor1 * w1 + uColor2 * w2;
      }
    }

    // Distance-adaptive anti-moire: when a single screen pixel spans a large fraction
    // of the 0.2mm layer pitch, blend bead normal toward the smooth horizontal wall normal.
    float pixelZ = fwidth(vWorldZ);
    float moireBlend = smoothstep(0.035, 0.16, pixelZ);
    vec3 nRaw = normalize(mix(normalize(vNormalEye), normalize(vFlatNormalEye), moireBlend));
    vec3 n = gl_FrontFacing ? nRaw : -nRaw;

    vec3 l = normalize(vec3(0.45, 0.5, 1.0));
    vec3 v = vec3(0.0, 0.0, 1.0);
    float diff = max(dot(n, l), 0.0);

    if (uMaterial == 1) {
      // Kajiya-Kay anisotropic silk highlight (rich glossy sheen across curved waves)
      vec3 h = normalize(l + v);
      float dotTH = dot(normalize(vTangentEye), h);
      float sinTH = sqrt(max(1.0 - dotTH * dotTH, 0.0));
      float spec = pow(sinTH, 22.0) * 1.10;

      vec3 highlightColor = mix(vec3(1.0), baseColor + vec3(0.4), 0.50);
      vec3 finalColor = baseColor * (0.46 + diff * 0.54) * uBrightness
                      + highlightColor * spec * uBrightness;
      finalColor = finalColor / (1.0 + finalColor * 0.38);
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

    this.camera = new THREE.PerspectiveCamera(45, width / height, 2.0, 2000);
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

    // 8-vertex split-ridge bead profile (normalized z in [-1, +1] scaled by per-segment halfH):
    // - Outer/inner walls span z = [-1, +1] at r = +/-1.0 (overlaps layer pitch by 2% so zero white gaps)
    // - Top and bottom ridges at r = 0 are split into separate right (s=+1) and left (s=-1)
    //   vertices so every single bead splits cleanly into 2 colors when viewed from underneath/above
    //   and top/bottom caps never intersect or Z-fight with the outer walls.
    const profile = [
      { r:  1.0, z: -1.0, nr:  0.96, nz: -0.28, s:  1.0 }, // 0: outer bottom
      { r:  1.0, z:  1.0, nr:  0.96, nz:  0.28, s:  1.0 }, // 1: outer top
      { r:  0.0, z:  1.0, nr:  0.15, nz:  0.99, s:  1.0 }, // 2: top ridge (right half)
      { r:  0.0, z:  1.0, nr: -0.15, nz:  0.99, s: -1.0 }, // 3: top ridge (left half)
      { r: -1.0, z:  1.0, nr: -0.96, nz:  0.28, s: -1.0 }, // 4: inner top
      { r: -1.0, z: -1.0, nr: -0.96, nz: -0.28, s: -1.0 }, // 5: inner bottom
      { r:  0.0, z: -1.0, nr: -0.15, nz: -0.99, s: -1.0 }, // 6: bottom ridge (left half)
      { r:  0.0, z: -1.0, nr:  0.15, nz: -0.99, s:  1.0 }, // 7: bottom ridge (right half)
    ];
    // Connect only the 6 real faces (skip zero-width seam between 2-3 and 6-7)
    const facePairs = [
      [0, 1], // outer wall
      [1, 2], // top-right half
      [3, 4], // top-left half
      [4, 5], // inner wall
      [5, 6], // bottom-left half
      [7, 0], // bottom-right half
    ];
    const segments = profile.length;
    const facesPerSeg = facePairs.length;

    // Build each extrusion segment independently using its own exact direction vector.
    let totalSegs = 0;
    for (let p = 0; p < paths.length; p++) {
      const nPts = paths[p].widths.length;
      if (nPts < 2) continue;
      totalSegs += (nPts - 1);
    }

    if (totalSegs === 0) return { triangles: 0, vertices: 0 };

    const totalVerts = totalSegs * segments * 2;
    const totalIndices = totalSegs * facesPerSeg * 6;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const flatNormals = new Float32Array(totalVerts * 3);
    const nozzleVecs = new Float32Array(totalVerts * 2);
    const pathTangents = new Float32Array(totalVerts * 2);
    const indices = new Uint32Array(totalIndices);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    let vCursor = 0;
    let iCursor = 0;

    for (let p = 0; p < paths.length; p++) {
      const pts = paths[p].points;
      const widths = paths[p].widths;
      const heights = paths[p].heights;
      const nPts = widths.length;
      if (nPts < 2) continue;

      for (let i = 0; i < nPts - 1; i++) {
        const x0 = pts[i * 3];
        const y0 = pts[i * 3 + 1];
        const z0 = pts[i * 3 + 2];
        const x1 = pts[(i + 1) * 3];
        const y1 = pts[(i + 1) * 3 + 1];
        const z1 = pts[(i + 1) * 3 + 2];

        let dx = x1 - x0;
        let dy = y1 - y0;
        let dz = z1 - z0;
        const len = Math.hypot(dx, dy, dz);
        if (len >= 1e-4) {
          dx /= len; dy /= len; dz /= len;
        } else {
          dx = 1; dy = 0; dz = 0;
        }

        // right = cross(dir, (0, 0, 1)) = (dy, -dx, 0)
        let rx = dy;
        let ry = -dx;
        const rLen = Math.hypot(rx, ry);
        if (rLen >= 1e-4) {
          rx /= rLen; ry /= rLen;
        } else {
          rx = 1; ry = 0;
        }

        // up_vec = cross(right, dir)
        let ux = ry * dz;
        let uy = -rx * dz;
        let uz = rx * dy - ry * dx;
        const uLen = Math.hypot(ux, uy, uz);
        if (uLen >= 1e-4) {
          ux /= uLen; uy /= uLen; uz /= uLen;
        } else {
          ux = 0; uy = 0; uz = 1;
        }

        const wAvg = 0.5 * (widths[i] + widths[i + 1]);
        let rad = wAvg * 0.5;
        if (rad < 0.05) rad = 0.05;
        else if (rad > 2.5) rad = 2.5;

        const hAvg = heights ? 0.5 * (heights[i] + heights[i + 1]) : 0.2;
        const halfH = Math.max(0.03, Math.min(2.0, hAvg * 0.51));

        const baseVertex = vCursor;

        // Emit start ring (k=0) and end ring (k=1) with identical frame -> zero twisting
        for (let k = 0; k < 2; k++) {
          const px = k === 0 ? x0 : x1;
          const py = k === 0 ? y0 : y1;
          const pz = k === 0 ? z0 : z1;

          for (let j = 0; j < segments; j++) {
            const pf = profile[j];
            const rc = rad * pf.r;
            const hs = halfH * pf.z;

            const vx = px + rx * rc + ux * hs;
            const vy = py + ry * rc + uy * hs;
            const vz = pz + uz * hs;

            if (vx < minX) minX = vx; if (vx > maxX) maxX = vx;
            if (vy < minY) minY = vy; if (vy > maxY) maxY = vy;
            if (vz < minZ) minZ = vz; if (vz > maxZ) maxZ = vz;

            const v3 = vCursor * 3;
            positions[v3] = vx;
            positions[v3 + 1] = vy;
            positions[v3 + 2] = vz;

            const nx = rx * pf.nr + ux * pf.nz;
            const ny = ry * pf.nr + uy * pf.nz;
            const nz = uz * pf.nz;
            const nLen = Math.hypot(nx, ny, nz) || 1.0;
            normals[v3] = nx / nLen;
            normals[v3 + 1] = ny / nLen;
            normals[v3 + 2] = nz / nLen;

            const wallNx = rx * pf.s;
            const wallNy = ry * pf.s;
            flatNormals[v3] = wallNx;
            flatNormals[v3 + 1] = wallNy;
            flatNormals[v3 + 2] = 0.0;

            const v2 = vCursor * 2;
            nozzleVecs[v2] = wallNx;
            nozzleVecs[v2 + 1] = wallNy;

            pathTangents[v2] = dx;
            pathTangents[v2 + 1] = dy;

            vCursor++;
          }
        }

        for (let f = 0; f < facesPerSeg; f++) {
          const j = facePairs[f][0];
          const jNext = facePairs[f][1];
          const v0 = baseVertex + j;
          const v1 = baseVertex + jNext;
          const v2 = baseVertex + segments + j;
          const v3 = baseVertex + segments + jNext;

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
