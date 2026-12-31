import sharp from "sharp";
import {
  getFaceModel,
  predictFaces,
  type FaceModel,
} from "./blazeface-model.ts";
import {
  boxIoU,
  boxUnion,
  clampBox,
  dedupeFaceCandidates,
  passesStrictFaceVerification,
  type BoundingBox,
  type DetectedFace,
} from "./face-protection-plan.ts";
import { rawImageInput, type NormalizedImage } from "./normalized-image.ts";

// BlazeFace expects roughly square, face-sized inputs, so we run a full-frame
// pass plus a 3×3 grid of overlapping tiles (catching small/far faces), then
// re-check every candidate on a tight crop to drop false positives such as
// clothing patterns or background objects.
const DETECTION_MAX_SIDE = 1024;
const TILE_GRID = 3;
const TILE_OVERLAP = 0.25;
const MIN_TILE_SIDE = 192;
const CANDIDATE_SCORE_THRESHOLD = 0.35;
const VERIFY_SCORE_THRESHOLD = 0.55;
const VERIFY_IOU_THRESHOLD = 0.3;
const VERIFY_SIZE = 256;
const VERIFY_PADDING_RATIO = 0.35;
const MIN_FACE_SIDE = 4;

type RgbRegion = { data: Buffer; width: number; height: number };

const cropRgbRegion = async (
  base: Buffer,
  baseWidth: number,
  baseHeight: number,
  left: number,
  top: number,
  width: number,
  height: number,
): Promise<RgbRegion> => {
  if (left === 0 && top === 0 && width === baseWidth && height === baseHeight) {
    return { data: base, width, height };
  }
  const data = await sharp(base, {
    raw: { width: baseWidth, height: baseHeight, channels: 3 },
  })
    .extract({ left, top, width, height })
    .raw()
    .toBuffer();
  return { data, width, height };
};

const tileStarts = (size: number, tileSize: number): number[] => {
  if (tileSize >= size) return [0];
  return [
    ...new Set(
      Array.from({ length: TILE_GRID }, (_, index) =>
        Math.max(
          0,
          Math.round((index * (size - tileSize)) / (TILE_GRID - 1)),
        ),
      ),
    ),
  ];
};

type VerifiedFace = { box: BoundingBox; score: number };

const verifyCandidate = async (
  model: FaceModel,
  image: NormalizedImage,
  candidateBox: BoundingBox,
  mirror = false,
): Promise<VerifiedFace | null> => {
  const box = clampBox(candidateBox, image.width, image.height);
  const boxWidth = box.x2 - box.x1;
  const boxHeight = box.y2 - box.y1;
  if (boxWidth < MIN_FACE_SIDE || boxHeight < MIN_FACE_SIDE) return null;

  const padding = Math.max(boxWidth, boxHeight) * VERIFY_PADDING_RATIO;
  const region = clampBox(
    {
      x1: box.x1 - padding,
      y1: box.y1 - padding,
      x2: box.x2 + padding,
      y2: box.y2 + padding,
    },
    image.width,
    image.height,
  );
  const left = Math.floor(region.x1);
  const top = Math.floor(region.y1);
  const width = Math.max(1, Math.ceil(region.x2) - left);
  const height = Math.max(1, Math.ceil(region.y2) - top);
  const extractor = sharp(image.data, rawImageInput(image)).extract({
    left,
    top,
    width,
    height,
  });
  const crop = await (mirror ? extractor.flop() : extractor)
    .resize({ width: VERIFY_SIZE, height: VERIFY_SIZE, fit: "inside" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const predictions = await predictFaces(
    model,
    crop.data,
    crop.info.width,
    crop.info.height,
  );
  const scaleX = width / crop.info.width;
  const scaleY = height / crop.info.height;

  let best: VerifiedFace | null = null;
  for (const prediction of predictions) {
    if (prediction.score < VERIFY_SCORE_THRESHOLD) continue;
    // A mirrored crop flips x back into the original frame.
    const mappedX1 = mirror
      ? left + width - prediction.box.x2 * scaleX
      : left + prediction.box.x1 * scaleX;
    const mappedX2 = mirror
      ? left + width - prediction.box.x1 * scaleX
      : left + prediction.box.x2 * scaleX;
    const mapped = clampBox(
      {
        x1: mappedX1,
        y1: top + prediction.box.y1 * scaleY,
        x2: mappedX2,
        y2: top + prediction.box.y2 * scaleY,
      },
      image.width,
      image.height,
    );
    const iou = boxIoU(mapped, box);
    if (iou >= VERIFY_IOU_THRESHOLD && (!best || prediction.score > best.score)) {
      best = { box: mapped, score: prediction.score };
    }
  }
  return best;
};

export type DetectFacesOptions = {
  /**
   * Require a stronger, mirror-stable match (used on AI result images). The
   * customer photo keeps the lenient check so a real face is never missed and
   * the fail-closed crop still happens; on result images we only want to mask
   * things that are confidently a face, avoiding grey boxes on clothing or
   * background text.
   */
  strict?: boolean;
};

export const detectFaces = async (
  image: NormalizedImage,
  options: DetectFacesOptions = {},
): Promise<DetectedFace[]> => {
  const model = await getFaceModel();
  const detectionScale = Math.min(
    1,
    DETECTION_MAX_SIDE / Math.max(image.width, image.height),
  );
  const detectionWidth = Math.max(1, Math.round(image.width * detectionScale));
  const detectionHeight = Math.max(
    1,
    Math.round(image.height * detectionScale),
  );
  const detectionBase =
    detectionScale < 1
      ? await sharp(image.data, rawImageInput(image))
          .resize({
            width: detectionWidth,
            height: detectionHeight,
            fit: "fill",
          })
          .raw()
          .toBuffer()
      : image.data;

  const candidates: DetectedFace[] = [];
  const collect = async (
    left: number,
    top: number,
    width: number,
    height: number,
  ) => {
    if (width < 1 || height < 1) return;
    const region = await cropRgbRegion(
      detectionBase,
      detectionWidth,
      detectionHeight,
      left,
      top,
      width,
      height,
    );
    const predictions = await predictFaces(
      model,
      region.data,
      region.width,
      region.height,
    );
    for (const prediction of predictions) {
      if (prediction.score < CANDIDATE_SCORE_THRESHOLD) continue;
      candidates.push({
        box: {
          x1: (prediction.box.x1 + left) / detectionScale,
          y1: (prediction.box.y1 + top) / detectionScale,
          x2: (prediction.box.x2 + left) / detectionScale,
          y2: (prediction.box.y2 + top) / detectionScale,
        },
        score: prediction.score,
      });
    }
  };

  await collect(0, 0, detectionWidth, detectionHeight);
  if (Math.min(detectionWidth, detectionHeight) >= MIN_TILE_SIDE) {
    const tileWidth = Math.ceil(
      (detectionWidth * (1 + TILE_OVERLAP * (TILE_GRID - 1))) / TILE_GRID,
    );
    const tileHeight = Math.ceil(
      (detectionHeight * (1 + TILE_OVERLAP * (TILE_GRID - 1))) / TILE_GRID,
    );
    for (const top of tileStarts(detectionHeight, tileHeight)) {
      for (const left of tileStarts(detectionWidth, tileWidth)) {
        await collect(
          left,
          top,
          Math.min(tileWidth, detectionWidth - left),
          Math.min(tileHeight, detectionHeight - top),
        );
      }
    }
  }

  const faces: DetectedFace[] = [];
  for (const candidate of dedupeFaceCandidates(candidates)) {
    const verified = await verifyCandidate(model, image, candidate.box);
    if (!verified) continue;
    if (options.strict) {
      const mirrored = await verifyCandidate(model, image, candidate.box, true);
      if (
        !mirrored ||
        !passesStrictFaceVerification(verified.score, mirrored.score)
      ) {
        continue;
      }
    }
    faces.push({
      box: boxUnion(candidate.box, verified.box),
      score: candidate.score,
    });
  }
  return faces;
};
