import sharp from "sharp";

/**
 * Decoded, EXIF-normalized RGBA-free RGB buffer used by the face detector and
 * by the privacy renderer. Capping the long side keeps CPU/memory bounded for
 * large phone photos while staying above the resolution AI providers need.
 */
export type NormalizedImage = {
  data: Buffer;
  width: number;
  height: number;
};

export const NORMALIZED_IMAGE_MAX_SIDE = 1536;

export class InvalidImageError extends Error {
  constructor() {
    super("Invalid or unreadable image");
    this.name = "InvalidImageError";
  }
}

export const rawImageInput = (image: NormalizedImage) => ({
  raw: {
    width: image.width,
    height: image.height,
    channels: 3 as const,
  },
});

export async function decodeNormalizedImage(
  input: Buffer,
  maxSide = NORMALIZED_IMAGE_MAX_SIDE,
): Promise<NormalizedImage> {
  try {
    const metadata = await sharp(input).metadata();
    const swapped = (metadata.orientation ?? 1) >= 5;
    const sourceWidth = swapped ? metadata.height : metadata.width;
    const sourceHeight = swapped ? metadata.width : metadata.height;
    if (!sourceWidth || !sourceHeight) throw new InvalidImageError();

    const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const { data, info } = await sharp(input)
      .rotate()
      .resize({ width, height, fit: "fill" })
      .flatten({ background: "#ffffff" })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    return { data, width: info.width, height: info.height };
  } catch (error) {
    if (error instanceof InvalidImageError) throw error;
    throw new InvalidImageError();
  }
}
