import { CAMPUS_MAP_WORLD_WIDTH } from "./campusBuildingStats";

/**
 * Fixed aerial perspective geometry for the Overview 3D Campus Map.
 * Camera rotation (360° orbit / polar tilt) is intentionally disabled;
 * only horizontal left-right panning (X axis) and bounded zoom are permitted.
 */
export const FIXED_CAMPUS_CAMERA = {
  fovDeg: 36,
  targetY: 0.2,
  targetZ: 1.0,
  offsetY: 19.3,
  offsetZ: 24.5,
  minZoom: 1.0,
  maxZoom: 1.8,
  zoomStep: 0.25,
  /** World half-width of the campus slab + small visual margin for edge labels */
  contentHalfWidth: CAMPUS_MAP_WORLD_WIDTH * 0.5 + 0.8,
} as const;

export interface HorizontalPanMetrics {
  visibleHalfWidth: number;
  maxPanX: number;
  canPan: boolean;
  worldPerPixel: number;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return FIXED_CAMPUS_CAMERA.minZoom;
  return Math.max(
    FIXED_CAMPUS_CAMERA.minZoom,
    Math.min(FIXED_CAMPUS_CAMERA.maxZoom, zoom)
  );
}

/**
 * Computes how much horizontal (X-axis) panning is needed so the user can view
 * the entire campus left-to-right whenever the viewport is narrower than the map
 * or when zoomed in. Returns maxPanX = 0 when the full campus already fits.
 */
export function computeHorizontalPanMetrics(
  viewportWidth: number,
  viewportHeight: number,
  zoom = 1.0
): HorizontalPanMetrics {
  const safeW = Math.max(1, viewportWidth);
  const safeH = Math.max(1, viewportHeight);
  const safeZoom = clampZoom(zoom);
  const aspect = safeW / safeH;

  const camDist = Math.hypot(
    FIXED_CAMPUS_CAMERA.offsetY / safeZoom,
    FIXED_CAMPUS_CAMERA.offsetZ / safeZoom
  );
  const halfFovRad = ((FIXED_CAMPUS_CAMERA.fovDeg * Math.PI) / 180) * 0.5;
  const visibleHalfHeight = camDist * Math.tan(halfFovRad);
  const visibleHalfWidth = visibleHalfHeight * aspect;

  const rawMaxPan = FIXED_CAMPUS_CAMERA.contentHalfWidth - visibleHalfWidth;
  const maxPanX = rawMaxPan > 0.15 ? rawMaxPan : 0;
  const worldPerPixel = (visibleHalfWidth * 2) / safeW;

  return {
    visibleHalfWidth,
    maxPanX,
    canPan: maxPanX > 0,
    worldPerPixel,
  };
}

export function clampPanX(panX: number, maxPanX: number): number {
  if (!Number.isFinite(panX) || maxPanX <= 0) return 0;
  return Math.max(-maxPanX, Math.min(maxPanX, panX));
}

export function getFixedCameraVectors(panX: number, zoom = 1.0): {
  position: [number, number, number];
  target: [number, number, number];
} {
  const safeZoom = clampZoom(zoom);
  return {
    position: [
      panX,
      FIXED_CAMPUS_CAMERA.targetY + FIXED_CAMPUS_CAMERA.offsetY / safeZoom,
      FIXED_CAMPUS_CAMERA.targetZ + FIXED_CAMPUS_CAMERA.offsetZ / safeZoom,
    ],
    target: [panX, FIXED_CAMPUS_CAMERA.targetY, FIXED_CAMPUS_CAMERA.targetZ],
  };
}
