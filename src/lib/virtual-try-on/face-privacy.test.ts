import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  BodyTooSmallError,
  FaceNotDetectedError,
  InvalidImageError,
  protectPersonImage,
  protectTryOnResult,
} from "./face-privacy.ts";
import { decodeNormalizedImage } from "./normalized-image.ts";

test("decodeNormalizedImage rejects corrupted buffers", async () => {
  await assert.rejects(
    () => decodeNormalizedImage(Buffer.from("not an image")),
    InvalidImageError,
  );
});

test("protectPersonImage rejects images without a detectable face", async () => {
  const blank = await sharp({
    create: {
      width: 640,
      height: 960,
      channels: 3,
      background: { r: 120, g: 130, b: 140 },
    },
  })
    .jpeg()
    .toBuffer();
  await assert.rejects(() => protectPersonImage(blank), FaceNotDetectedError);
});

test("protectTryOnResult strips metadata when no face is present", async () => {
  const blank = await sharp({
    create: {
      width: 120,
      height: 160,
      channels: 3,
      background: { r: 30, g: 90, b: 180 },
    },
  })
    .jpeg()
    .withMetadata({ orientation: 1 })
    .toBuffer();
  const result = await protectTryOnResult(blank);
  const metadata = await sharp(result.data).metadata();
  assert.equal(result.mimeType, "image/jpeg");
  assert.equal(result.width, 120);
  assert.equal(result.height, 160);
  assert.equal(metadata.format, "jpeg");
  assert.equal(metadata.exif, undefined);
});

test("BodyTooSmallError keeps its name", () => {
  assert.equal(new BodyTooSmallError().name, "BodyTooSmallError");
});
