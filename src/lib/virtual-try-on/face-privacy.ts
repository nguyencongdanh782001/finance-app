import sharp from "sharp";
import { detectFaces } from "./blazeface-face-detector.ts";
import {
  maskAllFaces,
  planFaceProtection,
  type BoundingBox,
  type FaceProtectionPlan,
} from "./face-protection-plan.ts";
import {
  decodeNormalizedImage,
  InvalidImageError,
  rawImageInput,
  type NormalizedImage,
} from "./normalized-image.ts";

export { InvalidImageError };

export const PROTECTED_IMAGE_MIME_TYPE = "image/jpeg";
const JPEG_QUALITY = 90;
const MASK_COLOR = { red: 140, green: 140, blue: 140 };

export class FaceNotDetectedError extends Error {
  constructor() {
    super("No face was detected to remove before sending the image");
    this.name = "FaceNotDetectedError";
  }
}

export class BodyTooSmallError extends Error {
  constructor() {
    super("Image has no usable body area below the face");
    this.name = "BodyTooSmallError";
  }
}

export type ProtectedImage = {
  data: Buffer;
  mimeType: typeof PROTECTED_IMAGE_MIME_TYPE;
  width: number;
  height: number;
};

const fillBox = (data: Buffer, image: NormalizedImage, box: BoundingBox) => {
  const left = Math.max(0, Math.floor(box.x1));
  const top = Math.max(0, Math.floor(box.y1));
  const right = Math.min(image.width, Math.ceil(box.x2));
  const bottom = Math.min(image.height, Math.ceil(box.y2));
  if (right <= left || bottom <= top) return;
  const row = Buffer.alloc((right - left) * 3);
  for (let offset = 0; offset < row.length; offset += 3) {
    row[offset] = MASK_COLOR.red;
    row[offset + 1] = MASK_COLOR.green;
    row[offset + 2] = MASK_COLOR.blue;
  }
  for (let y = top; y < bottom; y += 1) {
    row.copy(data, (y * image.width + left) * 3);
  }
};

const renderProtectedImage = async (
  image: NormalizedImage,
  plan: FaceProtectionPlan,
): Promise<ProtectedImage> => {
  const source = plan.masks.length > 0 ? Buffer.from(image.data) : image.data;
  for (const mask of plan.masks) fillBox(source, image, mask);

  const left = Math.max(0, Math.round(plan.crop.x1));
  const top = Math.max(0, Math.round(plan.crop.y1));
  const width = Math.max(
    1,
    Math.min(image.width - left, Math.round(plan.crop.x2 - plan.crop.x1)),
  );
  const height = Math.max(
    1,
    Math.min(image.height - top, Math.round(plan.crop.y2 - plan.crop.y1)),
  );
  const data = await sharp(source, rawImageInput(image))
    .extract({ left, top, width, height })
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();
  return {
    data,
    mimeType: PROTECTED_IMAGE_MIME_TYPE,
    width,
    height,
  };
};

/**
 * Sanitizes the customer photo before it is sent to any AI provider:
 * detects faces, removes the head/face area (keeps only the body from the chin
 * down), covers any remaining face, strips EXIF and re-encodes as JPEG.
 *
 * Fails closed: when no face can be located, or the photo has no usable body
 * below the face, callers receive an error instead of the original photo.
 */
export const protectPersonImage = async (
  input: Buffer,
): Promise<ProtectedImage> => {
  const image = await decodeNormalizedImage(input);
  const faces = await detectFaces(image);
  const plan = planFaceProtection(image.width, image.height, faces);
  if (!plan) throw new FaceNotDetectedError();
  if (plan.maskOnly) throw new BodyTooSmallError();
  return renderProtectedImage(image, plan);
};

/**
 * Defense-in-depth for the AI result: re-encodes the image without metadata
 * and, if the generator still produced any face (for example a synthetic head
 * drawn above the cropped body), covers it before the image is stored or shown
 * to the customer. We mask instead of cropping here so that a false positive
 * on the clothing can never delete a large part of the result; every detected
 * face region (real or not) is hidden either way.
 */
export const protectTryOnResult = async (
  input: Buffer,
): Promise<ProtectedImage> => {
  const image = await decodeNormalizedImage(input);
  // Result images use the strict check: a minted face still scores ~0.95+ so
  // it gets masked, while BlazeFace false positives on printed text or fabric
  // patterns (0.6–0.8) no longer paint grey boxes over the outfit.
  const faces = await detectFaces(image, { strict: true });
  const plan =
    faces.length > 0
      ? maskAllFaces(image.width, image.height, faces)
      : {
          crop: { x1: 0, y1: 0, x2: image.width, y2: image.height },
          masks: [],
          maskOnly: false,
        };
  return renderProtectedImage(image, plan);
};
