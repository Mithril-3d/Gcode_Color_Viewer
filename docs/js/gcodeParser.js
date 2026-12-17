/**
 * G-code Parser (ported from gcode_parser.py)
 * Extracts continuous extrusion paths with widths, supporting G0/G1/G2/G3,
 * M82/M83, G90/G91, G92, ;TYPE:, and ;LAYER_CHANGE.
 */

export function parseGcodeText(text) {
  const lines = text.split(/\r?\n/);

  let currentX = 0.0;
  let currentY = 0.0;
  let currentZ = 0.0;
  let currentE = 0.0;

  const allPaths = [];
  let currentPoints = [];
  let currentWidths = [];
  let currentHeights = [];

  let isExtruding = false;
  let relativeE = false;
  let relativePos = false;
  let currentType = 'Normal';
  let currentLayerH = 0.2;
  let commentWidth = null;

  let minZ = Infinity;
  let maxZ = -Infinity;
  let totalPoints = 0;

  const flushPath = () => {
    if (currentPoints.length > 3) { // > 1 point (3 floats per point)
      allPaths.push({
        points: new Float32Array(currentPoints),
        widths: new Float32Array(currentWidths),
        heights: new Float32Array(currentHeights),
      });
      totalPoints += currentWidths.length;
    }
    currentPoints = [];
    currentWidths = [];
    currentHeights = [];
    isExtruding = false;
  };

  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (trimmed.charCodeAt(0) === 59) { // ';'
      if (trimmed.startsWith(';TYPE:')) {
        currentType = trimmed.slice(6).trim();
      } else if (trimmed.startsWith(';HEIGHT:')) {
        const h = parseFloat(trimmed.slice(8).trim());
        if (!Number.isNaN(h) && h > 0.02 && h < 5.0) currentLayerH = h;
      } else if (trimmed.startsWith(';WIDTH:')) {
        const w = parseFloat(trimmed.slice(7).trim());
        if (!Number.isNaN(w) && w > 0.05 && w < 6.0) commentWidth = w;
      } else if (trimmed.startsWith(';LAYER_CHANGE')) {
        currentType = 'Normal';
        commentWidth = null;
      }
      continue;
    }

    const semiIdx = trimmed.indexOf(';');
    const codePart = semiIdx >= 0 ? trimmed.slice(0, semiIdx).trim() : trimmed;
    if (!codePart) continue;

    const parts = codePart.split(/\s+/);
    const cmd = parts[0];

    if (cmd === 'M82') {
      relativeE = false;
      continue;
    } else if (cmd === 'M83') {
      relativeE = true;
      continue;
    } else if (cmd === 'G90') {
      relativePos = false;
      continue;
    } else if (cmd === 'G91') {
      relativePos = true;
      continue;
    } else if (cmd === 'G92') {
      for (let i = 1; i < parts.length; i++) {
        const p = parts[i];
        if (p.charCodeAt(0) === 69) { // 'E'
          const v = parseFloat(p.slice(1));
          if (!Number.isNaN(v)) currentE = v;
        }
      }
      continue;
    }

    if (cmd !== 'G0' && cmd !== 'G1' && cmd !== 'G2' && cmd !== 'G3') {
      continue;
    }

    let newX = currentX;
    let newY = currentY;
    let newZ = currentZ;
    let newEVal = 0.0;
    let hasMove = false;
    let hasE = false;
    let iVal = 0.0;
    let jVal = 0.0;
    let hasArc = false;

    for (let i = 1; i < parts.length; i++) {
      const p = parts[i];
      if (p.length < 2) continue;
      const ch = p.charCodeAt(0);
      if (ch === 88) { // 'X'
        const val = parseFloat(p.slice(1));
        if (!Number.isNaN(val)) {
          newX = relativePos ? currentX + val : val;
          hasMove = true;
        }
      } else if (ch === 89) { // 'Y'
        const val = parseFloat(p.slice(1));
        if (!Number.isNaN(val)) {
          newY = relativePos ? currentY + val : val;
          hasMove = true;
        }
      } else if (ch === 90) { // 'Z'
        const val = parseFloat(p.slice(1));
        if (!Number.isNaN(val)) {
          newZ = relativePos ? currentZ + val : val;
          hasMove = true;
        }
      } else if (ch === 69) { // 'E'
        const val = parseFloat(p.slice(1));
        if (!Number.isNaN(val)) {
          newEVal = val;
          hasE = true;
        }
      } else if (ch === 73) { // 'I'
        const val = parseFloat(p.slice(1));
        if (!Number.isNaN(val)) {
          iVal = val;
          hasArc = true;
        }
      } else if (ch === 74) { // 'J'
        const val = parseFloat(p.slice(1));
        if (!Number.isNaN(val)) {
          jVal = val;
          hasArc = true;
        }
      }
    }

    if (!hasMove && !hasArc) {
      if (hasE) {
        if (relativeE) currentE += newEVal;
        else currentE = newEVal;
      }
      continue;
    }

    let dist = 0.0;
    let cx = 0.0;
    let cy = 0.0;
    let r = 0.0;
    let startAngle = 0.0;
    let endAngle = 0.0;
    const isArcCmd = (cmd === 'G2' || cmd === 'G3') && hasArc;

    if (isArcCmd) {
      hasMove = true;
      cx = currentX + iVal;
      cy = currentY + jVal;
      r = Math.hypot(iVal, jVal);

      if (Math.abs(newX - currentX) < 0.0001 && Math.abs(newY - currentY) < 0.0001) {
        startAngle = Math.atan2(-jVal, -iVal);
        endAngle = cmd === 'G2' ? startAngle - 2 * Math.PI : startAngle + 2 * Math.PI;
        dist = Math.max(r * 2 * Math.PI, 0.0001);
      } else {
        startAngle = Math.atan2(-jVal, -iVal);
        endAngle = Math.atan2(newY - cy, newX - cx);
        if (cmd === 'G2') {
          if (endAngle >= startAngle) endAngle -= 2 * Math.PI;
        } else {
          if (endAngle <= startAngle) endAngle += 2 * Math.PI;
        }
        dist = Math.max(r * Math.abs(endAngle - startAngle), 0.0001);
      }
    } else {
      dist = Math.hypot(newX - currentX, newY - currentY, newZ - currentZ);
    }

    let eDiff = 0.0;
    if (hasE) {
      if (relativeE) {
        eDiff = newEVal;
        currentE += newEVal;
      } else {
        eDiff = newEVal - currentE;
        currentE = newEVal;
      }
    }

    if (eDiff > 0.0001 && dist > 0.0001) {
      // Cross-sectional area of 1.75mm filament = pi * (1.75/2)^2 = 2.40528 mm^2
      const area = (eDiff * 2.40528) / dist;
      let h = currentLayerH;
      let width = commentWidth !== null ? commentWidth : area / h;
      // For thick / over-extruded paths (e.g. 2.0mm thick BraidExplorer G-code where ;HEIGHT:0.20
      // is nominal layer pitch but extrusion volume is ~5x normal), keep the true width (area/h)
      // while giving the bead realistic vertical thickness so it doesn't render paper-thin.
      if (commentWidth === null && width > h * 3.0) {
        h = Math.max(h, Math.min(width * 0.4, Math.sqrt(area)));
      }
      if (width < 0.1) width = 0.1;
      else if (width > 5.0) width = 5.0;
      if (h < 0.05) h = 0.05;
      else if (h > 4.0) h = 4.0;

      if (newZ >= 0.1 && currentType !== 'Custom') {
        if (!isExtruding) {
          if (currentPoints.length > 0) flushPath();
          currentPoints.push(currentX, currentY, currentZ);
          currentWidths.push(width);
          currentHeights.push(h);
          isExtruding = true;
          if (currentZ < minZ) minZ = currentZ;
          if (currentZ > maxZ) maxZ = currentZ;
        }

        if (isArcCmd) {
          const segs = Math.max(2, Math.floor((r * Math.abs(endAngle - startAngle)) / 0.5));
          for (let s = 1; s <= segs; s++) {
            const t = s / segs;
            const ang = startAngle + (endAngle - startAngle) * t;
            const ix = cx + r * Math.cos(ang);
            const iy = cy + r * Math.sin(ang);
            currentPoints.push(ix, iy, currentZ);
            currentWidths.push(width);
            currentHeights.push(h);
          }
        } else {
          currentPoints.push(newX, newY, newZ);
          currentWidths.push(width);
          currentHeights.push(h);
          if (newZ < minZ) minZ = newZ;
          if (newZ > maxZ) maxZ = newZ;
        }
      } else if (isExtruding) {
        flushPath();
      }
    } else if (isExtruding) {
      flushPath();
    }

    currentX = newX;
    currentY = newY;
    currentZ = newZ;
  }

  if (isExtruding) {
    flushPath();
  }

  return {
    paths: allPaths,
    stats: {
      pathCount: allPaths.length,
      pointCount: totalPoints,
      minZ: minZ === Infinity ? 0 : minZ,
      maxZ: maxZ === -Infinity ? 0 : maxZ,
    },
  };
}
