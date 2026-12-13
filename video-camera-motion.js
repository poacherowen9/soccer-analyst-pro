'use strict';

(function (root) {
  const FORMAT = 'soccer-performance-lab-camera-motion-estimate';
  const VERSION = 1;
  const WIDTH = 48;
  const HEIGHT = 27;
  const PIXELS = WIDTH * HEIGHT;

  function rejected(reason, cost = null, confidence = 0) {
    return { format: FORMAT, version: VERSION, attempted: true, accepted: false,
      dx: 0, dy: 0, confidence, cost, reason };
  }
  function extractEdgeMap(sourceCanvas, canvasFactory) {
    try {
      if (!sourceCanvas || !Number.isSafeInteger(sourceCanvas.width) || !Number.isSafeInteger(sourceCanvas.height) ||
          sourceCanvas.width < 1 || sourceCanvas.height < 1) return null;
      const canvas = canvasFactory ? canvasFactory() : root.document.createElement('canvas');
      canvas.width = WIDTH;
      canvas.height = HEIGHT;
      const context = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
      if (!context) return null;
      context.drawImage(sourceCanvas, 0, 0, WIDTH, HEIGHT);
      const rgba = context.getImageData(0, 0, WIDTH, HEIGHT).data;
      const gray = new Float32Array(PIXELS);
      const edge = new Array(PIXELS).fill(0);
      for (let i = 0, p = 0; i < PIXELS; i++, p += 4) {
        gray[i] = rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114;
      }
      let texture = 0;
      for (let y = 1; y < HEIGHT - 1; y++) {
        for (let x = 1; x < WIDTH - 1; x++) {
          const i = y * WIDTH + x;
          const gx = gray[i + 1] - gray[i - 1];
          const gy = gray[i + WIDTH] - gray[i - WIDTH];
          const magnitude = Math.min(255, Math.hypot(gx, gy));
          edge[i] = Math.round(magnitude);
          texture += magnitude;
        }
      }
      return { width: WIDTH, height: HEIGHT, edge, texture: texture / ((WIDTH - 2) * (HEIGHT - 2)) };
    } catch {
      return null;
    }
  }
  function validateEdgeMap(value) {
    if (!value || typeof value !== 'object' || value.width !== WIDTH || value.height !== HEIGHT ||
        !Array.isArray(value.edge) || value.edge.length !== PIXELS ||
        !value.edge.every(item => Number.isInteger(item) && item >= 0 && item <= 255) ||
        !Number.isFinite(value.texture) || value.texture < 0) {
      throw new TypeError('Invalid camera-motion edge map');
    }
    return value;
  }
  function estimateShift(previousInput, currentInput) {
    const previous = validateEdgeMap(previousInput), current = validateEdgeMap(currentInput);
    if (previous.texture < 2 || current.texture < 2) return rejected('insufficient_image_texture');
    let best = Infinity, bestDx = 0, bestDy = 0;
    const candidates = [];
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        let total = 0, count = 0;
        for (let y = 4; y < HEIGHT - 4; y += 2) {
          for (let x = 4; x < WIDTH - 4; x += 2) {
            const px = x - dx, py = y - dy;
            if (px < 1 || px >= WIDTH - 1 || py < 1 || py >= HEIGHT - 1) continue;
            total += Math.abs(current.edge[y * WIDTH + x] - previous.edge[py * WIDTH + px]);
            count++;
          }
        }
        const cost = count ? total / count : Infinity;
        candidates.push({ dx, dy, cost });
        if (cost < best) { best = cost; bestDx = dx; bestDy = dy; }
      }
    }
    const distinctPeakRadius = 2.5;
    const second = candidates.reduce((value, candidate) =>
      Math.hypot(candidate.dx - bestDx, candidate.dy - bestDy) >= distinctPeakRadius
        ? Math.min(value, candidate.cost) : value, Infinity);
    const confidence = Number.isFinite(second) ? Math.max(0, (second - best) / Math.max(second, 1)) : 0;
    if (!Number.isFinite(best) || best > 24) return rejected('high_matching_cost', best, confidence);
    if (confidence < 0.06) return rejected('ambiguous_motion_peak', best, confidence);
    return {
      format: FORMAT, version: VERSION, attempted: true, accepted: true,
      dx: bestDx / WIDTH, dy: bestDy / HEIGHT, confidence,
      cost: best, reason: null
    };
  }
  function summarize(shifts) {
    const values = Array.isArray(shifts) ? shifts.filter(item => item && item.attempted) : [];
    const accepted = values.filter(item => item.accepted === true);
    return {
      attempted: values.length,
      accepted: accepted.length,
      rejected: values.length - accepted.length,
      meanConfidence: accepted.length ? accepted.reduce((sum, item) => sum + item.confidence, 0) / accepted.length : 0
    };
  }
  const api = { FORMAT, VERSION, WIDTH, HEIGHT, extractEdgeMap, validateEdgeMap, estimateShift, summarize };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoCameraMotion = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
