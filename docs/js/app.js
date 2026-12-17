import { parseGcodeText } from './gcodeParser.js?v=13';
import { GcodeViewer3D } from './gcodeViewer.js?v=13';

const PRESETS = {
  Single: [
    { name: 'Black', colors: [[30, 30, 30]] },
    { name: 'White', colors: [[240, 240, 240]] },
    { name: 'Blue', colors: [[0, 0, 255]] },
    { name: 'Purple', colors: [[128, 0, 128]] },
    { name: 'Green', colors: [[0, 128, 0]] },
    { name: 'Red', colors: [[255, 0, 0]] },
    { name: 'Yellow', colors: [[255, 255, 0]] },
    { name: 'Orange', colors: [[255, 165, 0]] },
  ],
  Dual: [
    { name: 'Gold & Silver', colors: [[212, 175, 55], [192, 192, 192]] },
    { name: 'Magenta & Light Blue', colors: [[255, 0, 255], [100, 149, 237]] },
    { name: 'Green & Blue', colors: [[0, 255, 0], [0, 0, 255]] },
    { name: 'Red & Green', colors: [[255, 0, 0], [0, 255, 0]] },
    { name: 'Gold & Purple', colors: [[212, 175, 55], [128, 0, 128]] },
    { name: 'Black & Red', colors: [[30, 30, 30], [255, 0, 0]] },
    { name: 'Blue & Purple', colors: [[0, 0, 255], [128, 0, 128]] },
    { name: 'Pink & Yellow', colors: [[255, 192, 203], [255, 255, 0]] },
    { name: 'Blue & Magenta (Bambu)', colors: [[100, 149, 237], [255, 0, 255]] },
    { name: 'Pink & Gold (Bambu)', colors: [[255, 105, 180], [212, 175, 55]] },
    { name: 'Black & Gold (Overture)', colors: [[30, 30, 30], [212, 175, 55]] },
    { name: 'Purple & Pink (Overture)', colors: [[128, 0, 128], [255, 105, 180]] },
    { name: 'Rose & Green (Overture)', colors: [[255, 0, 127], [0, 180, 0]] },
    { name: 'Blue & Yellow (Overture)', colors: [[0, 0, 255], [255, 255, 0]] },
    { name: 'Red & Gold (Overture)', colors: [[255, 0, 0], [212, 175, 55]] },
    { name: 'Green & Silver (Overture)', colors: [[0, 180, 0], [192, 192, 192]] },
    { name: 'Green & Magenta (Overture)', colors: [[0, 180, 0], [255, 0, 255]] },
    { name: 'Blue & Silver (Overture)', colors: [[0, 0, 255], [192, 192, 192]] },
  ],
  Triple: [
    { name: 'Red / Blue / Green', colors: [[255, 0, 0], [0, 0, 255], [0, 255, 0]] },
    { name: 'Gold / Purple / Black', colors: [[212, 175, 55], [128, 0, 128], [30, 30, 30]] },
    { name: 'Gold / Red / Green', colors: [[212, 175, 55], [255, 0, 0], [0, 255, 0]] },
    { name: 'Blue / Orange / Green', colors: [[0, 0, 255], [255, 165, 0], [0, 255, 0]] },
    { name: 'Copper / Purple / Green', colors: [[184, 115, 51], [128, 0, 128], [0, 255, 0]] },
    { name: 'Red / Gold / Black', colors: [[255, 0, 0], [212, 175, 55], [30, 30, 30]] },
    { name: 'Black / Gold / Silver', colors: [[30, 30, 30], [212, 175, 55], [192, 192, 192]] },
    { name: 'Purple / Gold / Red', colors: [[128, 0, 128], [212, 175, 55], [255, 0, 0]] },
  ],
};

const I18N = {
  en: {
    openGcode: 'Open G-code',
    loadSample: 'Sample',
    resetView: 'Reset View',
    filamentType: 'Filament Type',
    orientation: 'Filament Orientation',
    orientationHint: 'Click pie slice to change color',
    rotation: 'Rotation',
    material: 'Material & Optics',
    brightness: 'Brightness',
    colors: 'Filament Colors',
    presets: 'Color Presets',
    layerSlice: 'Z-Height Preview',
    dropTitle: 'Drop .gcode file here',
    dropSub: 'Runs 100% locally in your browser — nothing is uploaded',
    loading: 'Parsing G-code...',
    colorLabels: {
      1: ['Color 1'],
      2: ['Color 1 (Right)', 'Color 2 (Left)'],
      3: ['Color 1 (Top Right)', 'Color 2 (Top Left)', 'Color 3 (Bottom)'],
    },
    bgcodeError: 'Binary G-code (.bgcode) is not supported. Please disable Binary G-code in your slicer and export as text .gcode.',
    emptyError: 'No extrusion paths found in this file.',
    localNote: '100% client-side · No data uploaded',
  },
  ja: {
    openGcode: 'G-code を開く',
    loadSample: 'サンプル',
    resetView: '視点リセット',
    filamentType: 'フィラメント種別',
    orientation: 'フィラメント断面・回転角',
    orientationHint: '断面をクリックして色を変更',
    rotation: '回転角',
    material: '質感・光学設定',
    brightness: '明るさ',
    colors: 'フィラメント色',
    presets: 'カラープリセット',
    layerSlice: 'Z高さプレビュー',
    dropTitle: '.gcode ファイルをドロップ',
    dropSub: 'すべてブラウザ内でローカル処理されます（アップロードなし）',
    loading: 'G-code を解析中...',
    colorLabels: {
      1: ['カラー 1'],
      2: ['カラー 1 (右)', 'カラー 2 (左)'],
      3: ['カラー 1 (右上)', 'カラー 2 (左上)', 'カラー 3 (下)'],
    },
    bgcodeError: 'バイナリ G-code (.bgcode) は未対応です。スライサーでバイナリ出力を OFF にしてテキスト .gcode で書き出してください。',
    emptyError: '押出パスが見つかりませんでした。',
    localNote: '完全ローカル処理・データ送信なし',
  },
};

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

const state = {
  lang: 'en',
  theme: 'light',
  mode: 'Dual',
  material: 'Silk',
  colors: [[255, 0, 255], [100, 149, 237], [0, 255, 0]],
  rotation: 0,
  brightness: 1.0,
  minZ: 0,
  maxZ: 100,
  currentMaxZ: 100,
  fileName: '',
  stats: null,
};

let viewer;

// Elements
const elViewport = document.getElementById('viewport');
const elFileInput = document.getElementById('file-input');
const elDropOverlay = document.getElementById('drop-overlay');
const elLoading = document.getElementById('loading-overlay');
const elStatusFile = document.getElementById('status-file');
const elStatusStats = document.getElementById('status-stats');
const elPieCanvas = document.getElementById('pie-canvas');
const elRotSlider = document.getElementById('rot-slider');
const elRotVal = document.getElementById('rot-val');
const elBrightSlider = document.getElementById('bright-slider');
const elBrightVal = document.getElementById('bright-val');
const elColorsWrap = document.getElementById('colors-wrap');
const elPresetsWrap = document.getElementById('presets-wrap');
const elZSlider = document.getElementById('z-slider');
const elZVal = document.getElementById('z-val');
const elLangBtn = document.getElementById('btn-lang');
const elThemeBtn = document.getElementById('btn-theme');

function getActiveColors() {
  const count = state.mode === 'Single' ? 1 : state.mode === 'Dual' ? 2 : 3;
  return state.colors.slice(0, count);
}

function syncViewer() {
  viewer.updateConfig({
    mode: state.mode,
    material: state.material,
    colors: getActiveColors(),
    rotation: state.rotation,
    brightness: state.brightness,
    maxZ: state.currentMaxZ,
  });
}

function drawPiePreview() {
  const ctx = elPieCanvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const cssSize = 92;
  if (elPieCanvas.width !== cssSize * dpr) {
    elPieCanvas.width = cssSize * dpr;
    elPieCanvas.height = cssSize * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssSize, cssSize);

  const cx = cssSize / 2;
  const cy = cssSize / 2;
  const r = cssSize / 2 - 6;
  const cols = getActiveColors();

  // Match PyQt painter angle convention (0° = East, CCW positive)
  const drawSlice = (startDegCCW, spanDegCCW, rgb) => {
    const a0 = (-startDegCCW * Math.PI) / 180;
    const a1 = (-(startDegCCW + spanDegCCW) * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, a0, a1, true);
    ctx.closePath();
    ctx.fillStyle = rgbToHex(rgb);
    ctx.fill();
  };

  if (state.mode === 'Single') {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = rgbToHex(cols[0]);
    ctx.fill();
  } else if (state.mode === 'Dual') {
    drawSlice(-90 + state.rotation, 180, cols[0]);
    drawSlice(90 + state.rotation, 180, cols[1]);
  } else {
    const starts = [-30, 90, 210];
    for (let i = 0; i < 3; i++) {
      drawSlice(starts[i] + state.rotation, 120, cols[i]);
    }
  }

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = state.theme === 'dark' ? 'rgba(255,255,255,0.32)' : 'rgba(24,24,27,0.28)';
  ctx.stroke();
}

function renderColorPickers() {
  const count = state.mode === 'Single' ? 1 : state.mode === 'Dual' ? 2 : 3;
  const labels = I18N[state.lang].colorLabels[count];
  elColorsWrap.innerHTML = '';

  for (let i = 0; i < count; i++) {
    const row = document.createElement('label');
    row.className = 'color-row';

    const span = document.createElement('span');
    span.textContent = labels[i];

    const inputWrap = document.createElement('div');
    inputWrap.className = 'color-input-wrap';

    const hexTxt = document.createElement('code');
    hexTxt.textContent = rgbToHex(state.colors[i]).toUpperCase();

    const swatchWrap = document.createElement('span');
    swatchWrap.className = 'color-swatch-wrap';
    swatchWrap.style.background = rgbToHex(state.colors[i]);

    const inp = document.createElement('input');
    inp.type = 'color';
    inp.value = rgbToHex(state.colors[i]);
    inp.dataset.idx = String(i);
    inp.addEventListener('input', (e) => {
      state.colors[i] = hexToRgb(e.target.value);
      hexTxt.textContent = e.target.value.toUpperCase();
      swatchWrap.style.background = e.target.value;
      drawPiePreview();
      syncViewer();
    });

    swatchWrap.appendChild(inp);
    inputWrap.appendChild(hexTxt);
    inputWrap.appendChild(swatchWrap);
    row.appendChild(span);
    row.appendChild(inputWrap);
    elColorsWrap.appendChild(row);
  }
}

function makeSwatchSvg(mode, colors) {
  const hexes = colors.map(rgbToHex);
  const stroke = 'rgba(128,128,128,0.45)';
  if (mode === 'Single') {
    return `<svg viewBox="0 0 28 28"><circle cx="14" cy="14" r="12" fill="${hexes[0]}" stroke="${stroke}" stroke-width="1.5"/></svg>`;
  }
  if (mode === 'Dual') {
    return `<svg viewBox="0 0 28 28">
      <path d="M14,2 A12,12 0 0,1 14,26 Z" fill="${hexes[0]}"/>
      <path d="M14,2 A12,12 0 0,0 14,26 Z" fill="${hexes[1]}"/>
      <circle cx="14" cy="14" r="12" fill="none" stroke="${stroke}" stroke-width="1.5"/>
    </svg>`;
  }
  // Triple: 120 deg sectors
  return `<svg viewBox="0 0 28 28">
    <path d="M14,14 L24.39,20 A12,12 0 0,0 14,2 Z" fill="${hexes[0]}"/>
    <path d="M14,14 L14,2 A12,12 0 0,0 3.61,20 Z" fill="${hexes[1]}"/>
    <path d="M14,14 L3.61,20 A12,12 0 0,0 24.39,20 Z" fill="${hexes[2]}"/>
    <circle cx="14" cy="14" r="12" fill="none" stroke="${stroke}" stroke-width="1.5"/>
  </svg>`;
}

function renderPresets() {
  const list = PRESETS[state.mode];
  elPresetsWrap.innerHTML = '';
  for (const item of list) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn';
    btn.title = item.name;
    btn.innerHTML = makeSwatchSvg(state.mode, item.colors);
    btn.addEventListener('click', () => {
      for (let i = 0; i < item.colors.length; i++) {
        state.colors[i] = [...item.colors[i]];
      }
      renderColorPickers();
      drawPiePreview();
      syncViewer();
    });
    elPresetsWrap.appendChild(btn);
  }
}

function applyI18n() {
  const t = I18N[state.lang];
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n;
    if (t[key]) el.textContent = t[key];
  });
  elLangBtn.textContent = state.lang === 'en' ? '日本語' : 'EN';
  renderColorPickers();
}

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('.mode-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
  const isMulti = mode !== 'Single';
  elRotSlider.disabled = !isMulti;
  document.querySelectorAll('.rot-quick').forEach((b) => { b.disabled = !isMulti; });
  renderColorPickers();
  renderPresets();
  drawPiePreview();
  syncViewer();
}

async function loadGcodeContent(text, fileName) {
  elLoading.classList.remove('hidden');
  // Yield one frame so overlay renders
  await new Promise((r) => requestAnimationFrame(r));

  try {
    if (text.startsWith('GCDE') || fileName.toLowerCase().endsWith('.bgcode')) {
      elStatusFile.textContent = fileName;
      elStatusStats.textContent = I18N[state.lang].bgcodeError;
      alert(I18N[state.lang].bgcodeError);
      return;
    }

    const t0 = performance.now();
    const { paths, stats } = parseGcodeText(text);
    if (!paths || paths.length === 0) {
      elStatusFile.textContent = fileName;
      elStatusStats.textContent = I18N[state.lang].emptyError;
      return;
    }

    const meshInfo = viewer.setGcodeData(paths, {
      mode: state.mode,
      material: state.material,
      colors: getActiveColors(),
      rotation: state.rotation,
      brightness: state.brightness,
      maxZ: stats.maxZ + 1,
    });
    const elapsed = Math.round(performance.now() - t0);

    state.fileName = fileName;
    state.minZ = stats.minZ;
    state.maxZ = Math.max(stats.maxZ, 0.2);
    state.currentMaxZ = state.maxZ + 0.5;
    state.stats = { ...stats, ...meshInfo, elapsed };

    elZSlider.min = String(state.minZ.toFixed(1));
    elZSlider.max = String((state.maxZ + 0.5).toFixed(1));
    elZSlider.step = '0.2';
    elZSlider.value = String((state.maxZ + 0.5).toFixed(1));
    elZVal.textContent = `${state.maxZ.toFixed(1)} mm`;

    elStatusFile.textContent = fileName;
    elStatusStats.textContent = `${stats.pathCount.toLocaleString()} paths · ${(meshInfo.triangles / 1000).toFixed(1)}k tris · ${elapsed} ms`;
  } catch (err) {
    elStatusFile.textContent = fileName;
    elStatusStats.textContent = `Error: ${err.message}`;
  } finally {
    elLoading.classList.add('hidden');
  }
}

async function loadSampleGcode() {
  elLoading.classList.remove('hidden');
  try {
    const res = await fetch('./samples/wave_vase.gcode');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    await loadGcodeContent(text, 'Wave Vase (Sample)');
  } catch (err) {
    elStatusFile.textContent = `Sample load failed: ${err.message}`;
    elLoading.classList.add('hidden');
  }
}

function handleFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => loadGcodeContent(String(ev.target.result || ''), file.name);
  reader.readAsText(file);
}

function init() {
  viewer = new GcodeViewer3D(elViewport);
  window.__viewer = viewer;

  // Mode buttons
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });

  // Rotation slider + quick angle buttons
  elRotSlider.addEventListener('input', () => {
    state.rotation = Number(elRotSlider.value);
    elRotVal.textContent = `${state.rotation}°`;
    drawPiePreview();
    syncViewer();
  });
  document.querySelectorAll('.rot-quick').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.rotation = Number(btn.dataset.deg);
      elRotSlider.value = String(state.rotation);
      elRotVal.textContent = `${state.rotation}°`;
      drawPiePreview();
      syncViewer();
    });
  });

  // Pie canvas click -> open corresponding color picker
  elPieCanvas.addEventListener('click', (e) => {
    const rect = elPieCanvas.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    if (Math.hypot(dx, dy) > rect.width / 2) return;

    let idx = 0;
    if (state.mode !== 'Single') {
      let deg = (Math.atan2(-dy, dx) * 180) / Math.PI;
      if (deg < 0) deg += 360;
      const base = ((deg - state.rotation) % 360 + 360) % 360;
      if (state.mode === 'Dual') {
        idx = base >= 90 && base < 270 ? 1 : 0;
      } else {
        if (base >= 90 && base < 210) idx = 1;
        else if (base >= 210 && base < 330) idx = 2;
        else idx = 0;
      }
    }
    const picker = elColorsWrap.querySelector(`input[type="color"][data-idx="${idx}"]`);
    if (picker) picker.click();
  });

  // Material chips & brightness
  document.querySelectorAll('.mat-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.material = btn.dataset.mat;
      document.querySelectorAll('.mat-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.mat === state.material);
      });
      syncViewer();
    });
  });
  elBrightSlider.addEventListener('input', () => {
    state.brightness = Number(elBrightSlider.value) / 100;
    elBrightVal.textContent = `${state.brightness.toFixed(2)}×`;
    syncViewer();
  });

  // Z-height slice slider
  elZSlider.addEventListener('input', () => {
    state.currentMaxZ = Number(elZSlider.value);
    const shown = Math.min(state.currentMaxZ, state.maxZ);
    elZVal.textContent = `${shown.toFixed(1)} mm`;
    viewer.setMaxZ(state.currentMaxZ);
  });

  // File open / sample / reset view
  document.getElementById('btn-open').addEventListener('click', () => elFileInput.click());
  elFileInput.addEventListener('change', (e) => {
    handleFile(e.target.files[0]);
    elFileInput.value = '';
  });
  document.getElementById('btn-sample').addEventListener('click', loadSampleGcode);
  document.getElementById('btn-reset').addEventListener('click', () => viewer.fitCamera());

  // Language & Theme
  elLangBtn.addEventListener('click', () => {
    state.lang = state.lang === 'en' ? 'ja' : 'en';
    applyI18n();
  });
  elThemeBtn.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', state.theme);
    elThemeBtn.textContent = state.theme === 'dark' ? '☀' : '☾';
    viewer.setTheme(state.theme);
    drawPiePreview();
  });

  // Drag & Drop anywhere on window
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    elDropOverlay.classList.remove('hidden');
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) elDropOverlay.classList.add('hidden');
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    elDropOverlay.classList.add('hidden');
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFile(e.dataTransfer.files[0]);
    }
  });

  setMode('Dual');
  applyI18n();
  loadSampleGcode();
}

init();
