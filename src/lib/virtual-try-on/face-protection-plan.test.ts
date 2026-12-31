import test from "node:test";
import assert from "node:assert/strict";
import {
  boxIoU,
  boxUnion,
  clampBox,
  dedupeFaceCandidates,
  expandBox,
  maskAllFaces,
  overlapOverSmaller,
  passesStrictFaceVerification,
  planFaceProtection,
  type BoundingBox,
  type DetectedFace,
} from "./face-protection-plan.ts";

const face = (box: BoundingBox, score = 0.9): DetectedFace => ({
  box,
  score,
});

test("overlapOverSmaller returns 1 for identical boxes and 0 for disjoint", () => {
  const box = { x1: 0, y1: 0, x2: 10, y2: 10 };
  assert.equal(overlapOverSmaller(box, box), 1);
  assert.equal(
    overlapOverSmaller(box, { x1: 20, y1: 20, x2: 30, y2: 30 }),
    0,
  );
  assert.equal(
    overlapOverSmaller({ x1: 0, y1: 0, x2: 0, y2: 0 }, box),
    0,
  );
});

test("boxIoU computes intersection over union", () => {
  const first = { x1: 0, y1: 0, x2: 10, y2: 10 };
  const second = { x1: 5, y1: 0, x2: 15, y2: 10 };
  assert.equal(boxIoU(first, second), 50 / 150);
  assert.equal(boxIoU(first, first), 1);
  assert.equal(boxIoU(first, { x1: 100, y1: 100, x2: 110, y2: 110 }), 0);
});

test("boxUnion, clampBox and expandBox keep boxes inside the frame", () => {
  const union = boxUnion(
    { x1: 10, y1: 10, x2: 20, y2: 20 },
    { x1: 15, y1: 5, x2: 30, y2: 18 },
  );
  assert.deepEqual(union, { x1: 10, y1: 5, x2: 30, y2: 20 });
  assert.deepEqual(clampBox({ x1: -5, y1: 2, x2: 200, y2: 99 }, 100, 100), {
    x1: 0,
    y1: 2,
    x2: 100,
    y2: 99,
  });
  assert.deepEqual(
    expandBox({ x1: 40, y1: 40, x2: 60, y2: 60 }, 0.5, 100, 100),
    { x1: 30, y1: 30, x2: 70, y2: 70 },
  );
});

test("dedupeFaceCandidates keeps the highest score and drops overlaps", () => {
  const kept = dedupeFaceCandidates([
    face({ x1: 0, y1: 0, x2: 20, y2: 20 }, 0.6),
    face({ x1: 2, y1: 2, x2: 21, y2: 21 }, 0.9),
    face({ x1: 100, y1: 100, x2: 120, y2: 120 }, 0.7),
  ]);
  assert.equal(kept.length, 2);
  assert.equal(kept[0].score, 0.9);
  assert.equal(kept[1].box.x1, 100);
});

test("planFaceProtection returns null when there are no faces", () => {
  assert.equal(planFaceProtection(100, 200, []), null);
  assert.equal(planFaceProtection(0, 200, [face({ x1: 1, y1: 1, x2: 2, y2: 2 })]), null);
});

test("planFaceProtection crops below the topmost face and keeps body", () => {
  const plan = planFaceProtection(1000, 2000, [
    face({ x1: 400, y1: 100, x2: 600, y2: 350 }),
  ]);
  assert.ok(plan);
  assert.equal(plan.maskOnly, false);
  assert.equal(plan.crop.x1, 0);
  assert.equal(plan.crop.y1, 380);
  assert.equal(plan.crop.x2, 1000);
  assert.equal(plan.crop.y2, 2000);
  assert.deepEqual(plan.masks, []);
});

test("planFaceProtection masks additional faces inside the kept body", () => {
  const plan = planFaceProtection(1000, 2000, [
    face({ x1: 400, y1: 300, x2: 600, y2: 600 }),
    face({ x1: 100, y1: 1500, x2: 200, y2: 1620 }),
  ]);
  assert.ok(plan);
  assert.equal(plan.maskOnly, false);
  assert.equal(plan.crop.y1, 636);
  assert.equal(plan.masks.length, 1);
  assert.ok(plan.masks[0].y1 >= plan.crop.y1);
  assert.ok(plan.masks[0].y2 > plan.masks[0].y1);
});

test("planFaceProtection drops masks that fall outside the kept crop", () => {
  const plan = planFaceProtection(1000, 2000, [
    face({ x1: 400, y1: 100, x2: 600, y2: 300 }),
    face({ x1: 100, y1: 100, x2: 150, y2: 140 }),
  ]);
  assert.ok(plan);
  assert.deepEqual(plan.masks, []);
});

test("planFaceProtection falls back to masking when the body is too small", () => {
  const plan = planFaceProtection(500, 500, [
    face({ x1: 100, y1: 250, x2: 400, y2: 480 }),
  ]);
  assert.ok(plan);
  assert.equal(plan.maskOnly, true);
  assert.deepEqual(plan.crop, { x1: 0, y1: 0, x2: 500, y2: 500 });
  assert.equal(plan.masks.length, 1);
});

test("maskAllFaces masks every face without cropping the image", () => {
  const plan = maskAllFaces(1000, 2000, [
    face({ x1: 400, y1: 100, x2: 600, y2: 350 }),
    face({ x1: 100, y1: 1500, x2: 200, y2: 1620 }),
  ]);
  assert.equal(plan.maskOnly, true);
  assert.deepEqual(plan.crop, { x1: 0, y1: 0, x2: 1000, y2: 2000 });
  assert.equal(plan.masks.length, 2);
  assert.ok(plan.masks[0].y1 < plan.masks[1].y1);
});

test("planFaceProtection ignores a low false-positive below the body", () => {
  const plan = planFaceProtection(1000, 2000, [
    face({ x1: 400, y1: 100, x2: 600, y2: 350 }),
    face({ x1: 100, y1: 1800, x2: 220, y2: 1950 }),
  ]);
  assert.ok(plan);
  assert.equal(plan.crop.y1, 380);
  assert.equal(plan.masks.length, 1);
  assert.ok(plan.masks[0].y1 >= plan.crop.y1);
});

test("passesStrictFaceVerification accepts confident mirror-stable detections", () => {
  assert.equal(passesStrictFaceVerification(0.99, 0.94), true);
  assert.equal(passesStrictFaceVerification(0.9, 0.8), true);
  // Real faces score high; text/clothing false positives hover around 0.6–0.8.
  assert.equal(passesStrictFaceVerification(0.77, 0.97), false);
  assert.equal(passesStrictFaceVerification(0.97, 0.0), false);
  assert.equal(passesStrictFaceVerification(0.89, 0.99), false);
  assert.equal(passesStrictFaceVerification(0.99, 0.79), false);
});
