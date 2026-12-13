'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const externalRequests = [];
    page.on('request', request => {
      const url = request.url();
      if (!url.startsWith('http://127.0.0.1:4174/') && !url.startsWith('blob:') && !url.startsWith('data:')) externalRequests.push(url);
    });
    await page.goto('http://127.0.0.1:4174/tests/runner-browser-fixture.html');
    const result = await page.evaluate(async () => {
      if (!HTMLCanvasElement.prototype.captureStream || typeof MediaRecorder !== 'function' ||
          !MediaRecorder.isTypeSupported('video/webm;codecs=vp8')) {
        return { skipped: true, reason: 'Chromium MediaRecorder VP8 unavailable' };
      }
      const sourceCanvas = document.createElement('canvas');
      sourceCanvas.width = 320;
      sourceCanvas.height = 180;
      const context = sourceCanvas.getContext('2d');
      const stream = sourceCanvas.captureStream(10);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
      const chunks = [];
      recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
      const stopped = new Promise(resolve => recorder.addEventListener('stop', resolve, { once: true }));
      recorder.start();
      for (let index = 0; index < 15; index++) {
        context.fillStyle = index % 2 ? '#246' : '#642';
        context.fillRect(0, 0, 320, 180);
        context.fillStyle = '#fff';
        context.fillRect(index * 10, 50, 30, 30);
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      recorder.stop();
      await stopped;
      stream.getTracks().forEach(track => track.stop());
      const file = new Blob(chunks, { type: 'video/webm' });
      const objectUrl = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.muted = true;
      video.preload = 'auto';
      video.src = objectUrl;
      await new Promise((resolve, reject) => {
        video.addEventListener('loadedmetadata', resolve, { once: true });
        video.addEventListener('error', () => reject(new Error('Generated WebM could not be decoded')), { once: true });
      });
      await new Promise(resolve => {
        if (video.readyState >= 2) resolve();
        else video.addEventListener('loadeddata', resolve, { once: true });
      });
      const plan = SoccerVideoSamplePlanner.createPlan({
        durationSeconds: video.duration, targetFps: 1, chunkSeconds: 5
      });
      const store = await SoccerVideoAnalysisRunner.openLocalStore();
      let inferenceCalls = 0;
      const result = await SoccerVideoAnalysisRunner.runVideoAnalysis({
        video, file, plan, store,
        modelVersion: 'decoder-test-model@1',
        runtimeVersion: 'chromium-local-test@1',
        inferenceSettings: { threshold: 0.5 },
        inferFrame: async frame => {
          inferenceCalls++;
          return { detections: [{
            label: 'person', score: 0.9,
            box: { xmin: 10, ymin: 10, xmax: Math.min(80, frame.width), ymax: Math.min(120, frame.height) }
          }] };
        }
      });
      store.close();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
      return {
        skipped: false,
        duration: video.duration,
        status: result.status,
        processedSamples: result.processedSamples,
        inferredSamples: result.inferredSamples,
        inferenceCalls,
        timestampSources: result.timestampSourceCounts,
        trackingStatus: result.trackletStatus
      };
    });
    if (result.skipped) {
      console.log('Real decoder browser test skipped:', result.reason);
    } else {
      assert.equal(result.status, 'complete');
      assert.ok(result.processedSamples >= 2);
      assert.ok(result.inferredSamples >= 2);
      assert.equal(result.inferenceCalls, result.inferredSamples);
      assert.equal(result.trackingStatus, 'provisional_anonymous_screen_space_tracklets');
      assert.ok(result.timestampSources['request-video-frame-callback'] >= 1);
      assert.deepEqual(externalRequests, [], 'local analysis must not request external services or transmit media');
      console.log('Real local WebM decoder, presented-frame timestamp, and no-external-request tests passed.');
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
