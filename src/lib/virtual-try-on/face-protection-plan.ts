// Pure geometry + planning helpers for face privacy. Kept free of Node/Sharp
// imports so they can be unit tested directly and reused by the detector.

export type BoundingBox = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

export type DetectedFace = {
  box: BoundingBox;
  score: number;
};

export type FaceProtectionPlan = {
  /** Region of the image that is kept (body only, face/head removed). */
  crop: BoundingBox;
  /** Face regions still present inside the kept crop; they get covered. */
  masks: BoundingBox[];
  /** True when no usable body crop exists and every face is masked instead. */
  maskOnly: boolean;
};

export const maskAllFaces = (
  width: number,
  height: number,
  faces: DetectedFace[],
): FaceProtectionPlan => ({
  crop: { x1: 0, y1: 0, x2: width, y2: height },
  masks: [...faces]
    .sort((first, second) => first.box.y1 - second.box.y1)
    .map((face) =>
      roundBox(expandBox(face.box, MASK_PADDING_RATIO, width, height)),
    ),
  maskOnly: true,
});

export const DEDUPE_OVERLAP_RATIO = 0.4;
export const FACE_MARGIN_RATIO = 0.12;
export const MASK_PADDING_RATIO = 0.2;
export const MINIMUM_BODY_HEIGHT_RATIO = 0.25;

// Stricter bar for AI result images: BlazeFace can score moderately (0.6–0.8)
// on printed text or clothing patterns in a single view, while real faces
// score ~0.95+ and stay detectable when the crop is mirrored.
export const STRICT_VERIFY_SCORE_THRESHOLD = 0.9;
export const STRICT_MIRROR_VERIFY_SCORE_THRESHOLD = 0.8;

export const passesStrictFaceVerification = (
  directScore: number,
  mirrorScore: number,
) =>
  directScore >= STRICT_VERIFY_SCORE_THRESHOLD &&
  mirrorScore >= STRICT_MIRROR_VERIFY_SCORE_THRESHOLD;

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

const roundBox = (box: BoundingBox): BoundingBox => ({
  x1: Math.round(box.x1),
  y1: Math.round(box.y1),
  x2: Math.round(box.x2),
  y2: Math.round(box.y2),
});

export const boxArea = (box: BoundingBox) =>
  Math.max(0, box.x2 - box.x1) * Math.max(0, box.y2 - box.y1);

export const overlapOverSmaller = (first: BoundingBox, second: BoundingBox) => {
  const width = Math.max(
    0,
    Math.min(first.x2, second.x2) - Math.max(first.x1, second.x1),
  );
  const height = Math.max(
    0,
    Math.min(first.y2, second.y2) - Math.max(first.y1, second.y1),
  );
  const smallerArea = Math.min(boxArea(first), boxArea(second));
  return smallerArea > 0 ? (width * height) / smallerArea : 0;
};

export const boxIoU = (first: BoundingBox, second: BoundingBox) => {
  const width = Math.max(
    0,
    Math.min(first.x2, second.x2) - Math.max(first.x1, second.x1),
  );
  const height = Math.max(
    0,
    Math.min(first.y2, second.y2) - Math.max(first.y1, second.y1),
  );
  const intersection = width * height;
  const union = boxArea(first) + boxArea(second) - intersection;
  return union > 0 ? intersection / union : 0;
};

export const boxUnion = (first: BoundingBox, second: BoundingBox) => ({
  x1: Math.min(first.x1, second.x1),
  y1: Math.min(first.y1, second.y1),
  x2: Math.max(first.x2, second.x2),
  y2: Math.max(first.y2, second.y2),
});

export const clampBox = (
  box: BoundingBox,
  width: number,
  height: number,
): BoundingBox => ({
  x1: clamp(Math.min(box.x1, box.x2), 0, width),
  x2: clamp(Math.max(box.x1, box.x2), 0, width),
  y1: clamp(Math.min(box.y1, box.y2), 0, height),
  y2: clamp(Math.max(box.y1, box.y2), 0, height),
});

export const expandBox = (
  box: BoundingBox,
  ratio: number,
  width: number,
  height: number,
): BoundingBox => {
  const padding = Math.max(box.x2 - box.x1, box.y2 - box.y1) * ratio;
  return clampBox(
    {
      x1: box.x1 - padding,
      y1: box.y1 - padding,
      x2: box.x2 + padding,
      y2: box.y2 + padding,
    },
    width,
    height,
  );
};

/**
 * Drops duplicate detections (same face found on overlapping tiles) while
 * keeping the highest scoring box.
 */
export const dedupeFaceCandidates = <T extends DetectedFace>(
  candidates: T[],
): T[] => {
  const ordered = [...candidates].sort(
    (first, second) => second.score - first.score,
  );
  const kept: T[] = [];
  for (const candidate of ordered) {
    const duplicate = kept.some(
      (existing) =>
        overlapOverSmaller(existing.box, candidate.box) >
        DEDUPE_OVERLAP_RATIO,
    );
    if (!duplicate) kept.push(candidate);
  }
  return kept;
};

/**
 * Builds the body-only privacy plan for a photo:
 * - crop starts just below the topmost face (with a small chin margin), so the
 *   whole head is removed before the image leaves our server;
 * - any other face that remains inside the kept crop is covered by a mask;
 * - when the crop would leave too little body (selfie / close-up), the plan
 *   falls back to masking every face on the full image (`maskOnly: true`).
 *
 * A low-confidence false positive in the lower frame therefore never pushes
 * the crop line past the real body: it only gets masked inside the crop.
 */
export const planFaceProtection = (
  width: number,
  height: number,
  faces: DetectedFace[],
  minimumBodyHeightRatio = MINIMUM_BODY_HEIGHT_RATIO,
): FaceProtectionPlan | null => {
  if (width <= 0 || height <= 0 || faces.length === 0) return null;
  const ordered = [...faces].sort(
    (first, second) => first.box.y1 - second.box.y1,
  );
  const topmost = ordered[0];
  const topmostHeight = topmost.box.y2 - topmost.box.y1;
  const margin = Math.max(4, Math.round(topmostHeight * FACE_MARGIN_RATIO));
  const cropTop = clamp(Math.round(topmost.box.y2) + margin, 0, height);
  const minimumHeight = Math.round(height * minimumBodyHeightRatio);

  if (height - cropTop < minimumHeight) {
    return {
      crop: { x1: 0, y1: 0, x2: width, y2: height },
      masks: ordered.map((face) =>
        roundBox(
          expandBox(face.box, MASK_PADDING_RATIO, width, height),
        ),
      ),
      maskOnly: true,
    };
  }

  const masks: BoundingBox[] = [];
  for (const face of ordered.slice(1)) {
    const padded = expandBox(face.box, MASK_PADDING_RATIO, width, height);
    const mask = {
      x1: Math.round(padded.x1),
      y1: Math.max(cropTop, Math.round(padded.y1)),
      x2: Math.round(padded.x2),
      y2: Math.round(padded.y2),
    };
    if (mask.y2 > mask.y1 && mask.x2 > mask.x1) masks.push(mask);
  }

  return {
    crop: { x1: 0, y1: cropTop, x2: width, y2: height },
    masks,
    maskOnly: false,
  };
};
