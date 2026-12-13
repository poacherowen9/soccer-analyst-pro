'use strict';

const assert = require('node:assert/strict');
const appearance = require('../video-appearance.js');

function pixels(rgb, count = 16) {
  const data = [];
  for (let i = 0; i < count; i++) data.push(rgb[0], rgb[1], rgb[2], 255);
  return { data };
}
const red = appearance.histogramFromImageData(pixels([255, 0, 0]));
const blue = appearance.histogramFromImageData(pixels([0, 0, 255]));
const white = appearance.histogramFromImageData(pixels([255, 255, 255]));
assert.ok(appearance.validDescriptor(red));
assert.ok(appearance.validDescriptor(blue));
assert.ok(appearance.validDescriptor(white));
assert.notDeepEqual(red, blue, 'different kit hues should produce different compact appearance signatures');
assert.notDeepEqual(red, white, 'chromatic and low-saturation kits should remain distinguishable');
assert.equal(appearance.histogramFromImageData({ data: [] }), null);
assert.equal(appearance.validDescriptor([1, 0]), false);
assert.equal(appearance.validDescriptor(Array(12).fill(1)), false);

const canvas = {
  width: 100, height: 100,
  getContext() {
    return { getImageData(x, y, width, height) { return pixels([0, 255, 0], width * height); } };
  }
};
const extracted = appearance.extractUpperBodyHistogram(canvas, { xmin: 10, ymin: 10, xmax: 50, ymax: 90 });
assert.ok(appearance.validDescriptor(extracted));
assert.equal(appearance.extractUpperBodyHistogram(canvas, { xmin: -1, ymin: 0, xmax: 50, ymax: 90 }), null);
assert.equal(appearance.extractUpperBodyHistogram(null, { xmin: 0, ymin: 0, xmax: 1, ymax: 1 }), null);

console.log('Player appearance descriptor tests passed.');
