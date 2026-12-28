import test from "node:test";
import assert from "node:assert/strict";
import {
  FIXED_CAMPUS_CAMERA,
  clampPanX,
  clampZoom,
  computeHorizontalPanMetrics,
  getFixedCameraVectors,
} from "./campusMapPan";

test("computeHorizontalPanMetrics locks pan to 0 on ultra-wide desktop when full campus fits", () => {
  const metrics = computeHorizontalPanMetrics(1440, 480, 1.0);
  assert.equal(metrics.canPan, false);
  assert.equal(metrics.maxPanX, 0);
  assert.equal(clampPanX(12, metrics.maxPanX), 0);
});

test("computeHorizontalPanMetrics enables left-right pan on narrow/mobile viewports", () => {
  const mobile = computeHorizontalPanMetrics(390, 360, 1.0);
  assert.equal(mobile.canPan, true);
  assert.ok(mobile.maxPanX > 9, `expected maxPanX > 9 on mobile, got ${mobile.maxPanX}`);
  assert.equal(clampPanX(-999, mobile.maxPanX), -mobile.maxPanX);
  assert.equal(clampPanX(999, mobile.maxPanX), mobile.maxPanX);
});

test("computeHorizontalPanMetrics enables left-right pan on desktop when zoomed in", () => {
  const wideZoomed = computeHorizontalPanMetrics(1200, 480, 1.6);
  assert.equal(wideZoomed.canPan, true);
  assert.ok(wideZoomed.maxPanX > 4, `expected zoomed desktop maxPanX > 4, got ${wideZoomed.maxPanX}`);
});

test("getFixedCameraVectors keeps Y/Z viewing angle locked while panning X", () => {
  const left = getFixedCameraVectors(-8, 1.0);
  const center = getFixedCameraVectors(0, 1.0);
  const right = getFixedCameraVectors(8, 1.0);

  // Camera and target share identical X so yaw/azimuth never rotates
  assert.equal(left.position[0], left.target[0]);
  assert.equal(center.position[0], center.target[0]);
  assert.equal(right.position[0], right.target[0]);

  // Y and Z remain identical across horizontal pans (zero tilt or 360° orbit)
  assert.equal(left.position[1], right.position[1]);
  assert.equal(left.position[2], right.position[2]);
  assert.equal(left.target[1], FIXED_CAMPUS_CAMERA.targetY);
  assert.equal(left.target[2], FIXED_CAMPUS_CAMERA.targetZ);
});

test("clampZoom stays within configured safe bounds", () => {
  assert.equal(clampZoom(0.2), FIXED_CAMPUS_CAMERA.minZoom);
  assert.equal(clampZoom(5.0), FIXED_CAMPUS_CAMERA.maxZoom);
  assert.equal(clampZoom(1.25), 1.25);
});
