'use strict';

(function (root) {
  function finiteNumber(value) {
    if (value === null || value === undefined || typeof value === 'boolean') return null;
    if (typeof value === 'string' && value.trim() === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function normalizeDetection(detection) {
    if (!detection || typeof detection !== 'object' || Array.isArray(detection)) return null;
    const sourceLabel = String(detection.label || '').trim().toLowerCase();
    const score = finiteNumber(detection.score);
    const raw = detection.box;
    if (score === null || score < 0 || score > 1 || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const values = ['xmin', 'ymin', 'xmax', 'ymax'].map(key => finiteNumber(raw[key]));
    if (values.some(value => value === null)) return null;
    const [xmin, ymin, xmax, ymax] = values;
    const box = { xmin, ymin, xmax, ymax };
    if (xmin < 0 || ymin < 0 || xmax > 100 || ymax > 100 || xmax <= xmin || ymax <= ymin) return null;
    if (['person', 'player', 'goalkeeper', 'referee'].includes(sourceLabel)) {
      return { ...detection, score, box, label: 'person', sourceLabel,
        role: sourceLabel === 'person' ? (detection.role || 'person') : sourceLabel };
    }
    if (['sports ball', 'ball'].includes(sourceLabel)) {
      return { ...detection, score, box, label: 'sports ball', sourceLabel, role: 'ball' };
    }
    return null;
  }

  function intersectionOverUnion(a, b) {
    if (!a || !b) return 0;
    const x1 = Math.max(a.xmin, b.xmin), y1 = Math.max(a.ymin, b.ymin);
    const x2 = Math.min(a.xmax, b.xmax), y2 = Math.min(a.ymax, b.ymax);
    const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
    const areaA = Math.max(0, a.xmax - a.xmin) * Math.max(0, a.ymax - a.ymin);
    const areaB = Math.max(0, b.xmax - b.xmin) * Math.max(0, b.ymax - b.ymin);
    const union = areaA + areaB - intersection;
    return union > 0 ? intersection / union : 0;
  }

  function intersectionOverSmaller(a, b) {
    if (!a || !b) return 0;
    const x1 = Math.max(a.xmin, b.xmin), y1 = Math.max(a.ymin, b.ymin);
    const x2 = Math.min(a.xmax, b.xmax), y2 = Math.min(a.ymax, b.ymax);
    const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
    const areaA = Math.max(0, a.xmax - a.xmin) * Math.max(0, a.ymax - a.ymin);
    const areaB = Math.max(0, b.xmax - b.xmin) * Math.max(0, b.ymax - b.ymin);
    const smaller = Math.min(areaA, areaB);
    return smaller > 0 ? intersection / smaller : 0;
  }

  function validNormalizedBox(box) {
    return !!box && ['xmin', 'ymin', 'xmax', 'ymax'].every(key => Number.isFinite(box[key])) &&
      box.xmin >= 0 && box.ymin >= 0 && box.xmax <= 100 && box.ymax <= 100 &&
      box.xmax > box.xmin && box.ymax > box.ymin;
  }

  function isDuplicate(candidate, existing, iouThreshold) {
    if (intersectionOverUnion(existing.box, candidate.box) > iouThreshold) return true;
    // Overlapping detector tiles can return clipped boxes for the same object.
    // Containment is only used with close centres to avoid suppressing adjacent players.
    const containment = intersectionOverSmaller(existing.box, candidate.box);
    if (containment < 0.92) return false;
    const center = box => ({ x: (box.xmin + box.xmax) / 2, y: (box.ymin + box.ymax) / 2 });
    const a = center(existing.box), b = center(candidate.box);
    const diagonal = box => Math.hypot(box.xmax - box.xmin, box.ymax - box.ymin);
    const scale = Math.max(0.001, diagonal(existing.box), diagonal(candidate.box));
    return Math.hypot(a.x - b.x, a.y - b.y) / scale <= 0.3;
  }

  function suppressDuplicates(detections, iouThreshold = 0.5) {
    if (!Number.isFinite(iouThreshold) || iouThreshold < 0 || iouThreshold > 1) {
      throw new RangeError('IoU threshold must be between 0 and 1');
    }
    const sorted = (Array.isArray(detections) ? detections : [])
      .map((item, index) => ({ item, index }))
      .filter(entry => entry.item && ['person', 'sports ball'].includes(entry.item.label) &&
        Number.isFinite(entry.item.score) && entry.item.score >= 0 && entry.item.score <= 1 &&
        validNormalizedBox(entry.item.box))
      .sort((a, b) => b.item.score - a.item.score || a.index - b.index);
    const kept = [];
    for (const entry of sorted) {
      const candidate = entry.item;
      if (kept.some(existing => existing.label === candidate.label &&
          isDuplicate(candidate, existing, iouThreshold))) continue;
      kept.push(candidate);
    }
    return kept;
  }

  const api = Object.freeze({ normalizeDetection, intersectionOverUnion, intersectionOverSmaller, suppressDuplicates });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoDetectionValidation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
