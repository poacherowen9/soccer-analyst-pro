'use strict';

(function (root) {
  const BINS = 12;

  function histogramFromImageData(imageData) {
    const data = imageData && imageData.data;
    if (!data || typeof data.length !== 'number' || data.length === 0 || data.length % 4 !== 0) return null;
    const histogram = Array(BINS).fill(0);
    let pixels = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
      if (![r, g, b].every(Number.isFinite)) continue;
      const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
      const saturation = max > 0 ? delta / max : 0;
      if (saturation < 0.18) histogram[11]++;
      else {
        let hue;
        if (max === r) hue = ((g - b) / delta) % 6;
        else if (max === g) hue = (b - r) / delta + 2;
        else hue = (r - g) / delta + 4;
        hue = (hue * 60 + 360) % 360;
        histogram[Math.min(7, Math.floor(hue / 45))]++;
      }
      histogram[8 + Math.min(2, Math.floor(max * 3))]++;
      pixels++;
    }
    const total = histogram.reduce((sum, value) => sum + value, 0);
    return pixels && total ? histogram.map(value => value / total) : null;
  }

  function extractUpperBodyHistogram(canvas, box) {
    if (!canvas || typeof canvas.getContext !== 'function' || !box ||
        !['xmin', 'ymin', 'xmax', 'ymax'].every(key => Number.isFinite(box[key]))) return null;
    const width = Number(canvas.width), height = Number(canvas.height);
    if (!(width > 0 && height > 0) || box.xmin < 0 || box.ymin < 0 ||
        box.xmax > 100 || box.ymax > 100 || box.xmax <= box.xmin || box.ymax <= box.ymin) return null;
    const left = Math.max(0, Math.floor(box.xmin / 100 * width + (box.xmax - box.xmin) / 100 * width * 0.25));
    const right = Math.min(width, Math.ceil(box.xmax / 100 * width - (box.xmax - box.xmin) / 100 * width * 0.25));
    const top = Math.max(0, Math.floor(box.ymin / 100 * height + (box.ymax - box.ymin) / 100 * height * 0.18));
    const bottom = Math.min(height, Math.ceil(box.ymin / 100 * height + (box.ymax - box.ymin) / 100 * height * 0.62));
    if (right <= left || bottom <= top) return null;
    const sampleWidth = right - left, sampleHeight = bottom - top;
    const step = Math.max(1, Math.ceil(Math.sqrt(sampleWidth * sampleHeight / 512)));
    try {
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return null;
      const sampled = context.getImageData(left, top, sampleWidth, sampleHeight);
      if (step === 1) return histogramFromImageData(sampled);
      const reduced = [];
      for (let y = 0; y < sampleHeight; y += step) {
        for (let x = 0; x < sampleWidth; x += step) {
          const index = (y * sampleWidth + x) * 4;
          reduced.push(sampled.data[index], sampled.data[index + 1], sampled.data[index + 2], sampled.data[index + 3]);
        }
      }
      return histogramFromImageData({ data: reduced });
    } catch (_) {
      return null;
    }
  }

  function validDescriptor(value) {
    return Array.isArray(value) && value.length === BINS &&
      value.every(item => Number.isFinite(item) && item >= 0 && item <= 1) &&
      Math.abs(value.reduce((sum, item) => sum + item, 0) - 1) <= 0.001;
  }

  const api = Object.freeze({ BINS, histogramFromImageData, extractUpperBodyHistogram, validDescriptor });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoAppearance = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
