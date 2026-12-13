'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:4175/tests/runner-browser-fixture.html');
    const result = await page.evaluate(async () => {
      class FakeVideo extends EventTarget {
        constructor(duration, sourceUrl) {
          super();
          this.duration = duration;
          this.readyState = 2;
          this.videoWidth = 640;
          this.videoHeight = 360;
          this.currentSrc = sourceUrl;
          this.error = null;
          this._currentTime = 0;
        }
        get currentTime() { return this._currentTime; }
        set currentTime(value) {
          this._currentTime = value;
          queueMicrotask(() => this.dispatchEvent(new Event('seeked')));
        }
      }
      const file = new Blob([new Uint8Array(96 * 1024)], { type: 'video/mp4' });
      const objectUrl = URL.createObjectURL(file);
      const video = new FakeVideo(2, objectUrl);
      const plan = SoccerVideoSamplePlanner.createPlan({ durationSeconds: 2, targetFps: 1, chunkSeconds: 5 });
      const store = await SoccerVideoAnalysisRunner.openLocalStore();
      let calls = 0;
      const options = {
        video, file, plan, store,
        modelVersion: 'browser-test-model@1',
        runtimeVersion: 'browser-test-runtime@1',
        inferenceSettings: { scoreThreshold: 0.5 },
        captureFrame: async () => ({ width: 640, height: 360, canvas: null }),
        inferFrame: async () => {
          calls++;
          return { detections: [{
            label: 'person', score: 0.9,
            box: { xmin: 10, ymin: 10, xmax: 40, ymax: 100 }
          }] };
        }
      };
      const first = await SoccerVideoAnalysisRunner.runVideoAnalysis(options);
      const firstCalls = calls;
      const second = await SoccerVideoAnalysisRunner.runVideoAnalysis(options);
      store.close();
      URL.revokeObjectURL(objectUrl);
      return {
        firstStatus: first.status,
        secondStatus: second.status,
        processedSamples: first.processedSamples,
        tracklets: first.trackletCount,
        firstCalls,
        totalCalls: calls,
        identityStatus: first.identityStatus
      };
    });
    assert.equal(result.firstStatus, 'complete');
    assert.equal(result.secondStatus, 'complete');
    assert.equal(result.processedSamples, 2);
    assert.equal(result.tracklets, 1);
    assert.equal(result.firstCalls, 2);
    assert.equal(result.totalCalls, 2, 'IndexedDB resume must not rerun completed inference');
    assert.equal(result.identityStatus, 'not_established');
    console.log('Browser IndexedDB/local Blob runner test passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
