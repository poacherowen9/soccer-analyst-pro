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

      const resumeFile = new Blob([new Uint8Array(96 * 1024).fill(17)], { type: 'video/mp4' });
      const resumeUrl = URL.createObjectURL(resumeFile);
      const resumeVideo = new FakeVideo(10, resumeUrl);
      const resumePlan = SoccerVideoSamplePlanner.createPlan({ durationSeconds: 10, targetFps: 1, chunkSeconds: 5 });
      if (resumePlan.chunkCount !== 2) throw new Error('Resume scenario should contain two independently checkpointed chunks');
      let resumeCalls = 0;
      let pauseAfterFirstChunk = false;
      const interruptedController = new AbortController();
      const resumeOptions = {
        video: resumeVideo, file: resumeFile, plan: resumePlan, store,
        signal: interruptedController.signal,
        modelVersion: 'browser-test-model@resume-1',
        runtimeVersion: 'browser-test-runtime@resume-1',
        inferenceSettings: { scoreThreshold: 0.5 },
        captureFrame: async () => ({ width: 640, height: 360, canvas: null }),
        inferFrame: async () => {
          resumeCalls++;
          return { detections: [{
            label: 'person', score: 0.9,
            box: { xmin: 12, ymin: 12, xmax: 42, ymax: 102 }
          }] };
        },
        isPaused: () => pauseAfterFirstChunk,
        waitWhilePaused: () => new Promise(() => {}),
        onProgress: progress => {
          if (progress.status === 'running' && progress.completedSamples === 5) pauseAfterFirstChunk = true;
          if (progress.status === 'paused' && progress.completedSamples === 5) interruptedController.abort();
        }
      };
      let interrupted = false;
      try {
        await SoccerVideoAnalysisRunner.runVideoAnalysis(resumeOptions);
      } catch (error) {
        interrupted = error?.name === 'AbortError';
      }
      const callsBeforeResume = resumeCalls;
      const resumedProgress = [];
      const resumed = await SoccerVideoAnalysisRunner.runVideoAnalysis({
        ...resumeOptions,
        signal: new AbortController().signal,
        isPaused: () => false,
        waitWhilePaused: async () => {},
        onProgress: progress => resumedProgress.push(progress)
      });
      URL.revokeObjectURL(resumeUrl);
      store.close();
      URL.revokeObjectURL(objectUrl);
      return {
        firstStatus: first.status,
        secondStatus: second.status,
        processedSamples: first.processedSamples,
        tracklets: first.trackletCount,
        firstCalls,
        totalCalls: calls,
        identityStatus: first.identityStatus,
        resume: {
          interrupted,
          callsBeforeResume,
          callsAfterResume: resumeCalls,
          status: resumed.status,
          processedSamples: resumed.processedSamples,
          initialResumeProgress: resumedProgress[0]?.completedSamples
        }
      };
    });
    assert.equal(result.firstStatus, 'complete');
    assert.equal(result.secondStatus, 'complete');
    assert.equal(result.processedSamples, 2);
    assert.equal(result.tracklets, 1);
    assert.equal(result.firstCalls, 2);
    assert.equal(result.totalCalls, 2, 'IndexedDB resume must not rerun completed inference');
    assert.equal(result.identityStatus, 'not_established');

    assert.equal(result.resume.interrupted, true, 'the first run should stop after its first completed chunk is checkpointed');
    assert.equal(result.resume.callsBeforeResume, 5, 'only the first chunk should be inferred before interruption');
    assert.equal(result.resume.status, 'complete');
    assert.equal(result.resume.processedSamples, 10);
    assert.equal(result.resume.callsAfterResume, 10, 'resuming must infer only the remaining chunk, not repeat completed inference');
    assert.equal(result.resume.initialResumeProgress, 5,
      'resume progress should begin at the saved five-sample checkpoint');
    console.log('Browser IndexedDB/local Blob runner test passed, including interrupted checkpoint resume without repeated inference.');

  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
