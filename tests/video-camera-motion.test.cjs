'use strict';

const assert = require('node:assert/strict');
const camera = require('../video-camera-motion.js');

const edge = Array.from({ length: camera.WIDTH * camera.HEIGHT }, (_, index) =>
  (index * 73 + Math.floor(index / camera.WIDTH) * 41 + (index % 11) * 19) % 256);
const previous = { width: camera.WIDTH, height: camera.HEIGHT, edge, texture: 40 };
const dx = 2, dy = -1;
const shifted = Array.from({ length: edge.length }, (_, index) => {
  const x = index % camera.WIDTH, y = Math.floor(index / camera.WIDTH);
  const px = x - dx, py = y - dy;
  return px >= 0 && px < camera.WIDTH && py >= 0 && py < camera.HEIGHT
    ? edge[py * camera.WIDTH + px] : 0;
});
const current = { width: camera.WIDTH, height: camera.HEIGHT, edge: shifted, texture: 40 };
const estimate = camera.estimateShift(previous, current);
assert.equal(estimate.accepted, true);
assert.ok(Math.abs(estimate.dx - dx / camera.WIDTH) < 1e-9);
assert.ok(Math.abs(estimate.dy - dy / camera.HEIGHT) < 1e-9);

const lowTexture = camera.estimateShift(
  { width: camera.WIDTH, height: camera.HEIGHT, edge: Array(edge.length).fill(0), texture: 0 },
  { width: camera.WIDTH, height: camera.HEIGHT, edge: Array(edge.length).fill(0), texture: 0 }
);
assert.equal(lowTexture.accepted, false);
assert.equal(lowTexture.reason, 'insufficient_image_texture');
assert.throws(() => camera.estimateShift({ width: 2, height: 2, edge: [], texture: 0 }, current), /Invalid camera-motion/);
assert.deepEqual(camera.summarize([estimate, lowTexture]), {
  attempted: 2, accepted: 1, rejected: 1, meanConfidence: estimate.confidence
});

console.log('Camera motion estimator tests passed.');
