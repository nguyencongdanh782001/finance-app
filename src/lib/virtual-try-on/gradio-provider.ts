// Gradio / Hugging Face Space provider runners for virtual try-on. Keeps the
// per-Space request shapes (IDM-VTON, FASHN, Kolors, generic vton/miragic)
// and the client cache in one place so the route can try an ordered list of
// providers when the primary one is busy.

import { Client, handle_file } from "@gradio/client";
import type {
  TryOnGarmentCategory,
  TryOnProvider,
} from "./try-on-provider";

export const DEFAULT_VTON_SPACE = "https://yisol-idm-vton.hf.space";
export const DEFAULT_KOLORS_SPACE = "Kwai-Kolors/Kolors-Virtual-Try-On";
export const DEFAULT_FASHN_SPACE = "merve/fashn-vton-1.5";

const REQUEST_TIMEOUT_MS = Math.max(
  60_000,
  Number(process.env.VTON_TIMEOUT_MS) || 240_000,
);
const DENOISE_STEPS = Math.max(
  10,
  Math.min(30, Number(process.env.VTON_DENOISE_STEPS) || 20),
);

const boundedNumber = (
  value: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
) => {
  const parsed = Number(value);
  return Number.isFinite(parsed)
    ? Math.max(minimum, Math.min(maximum, parsed))
    : fallback;
};

const MIRAGIC_GARMENT_TYPE: Record<TryOnGarmentCategory, string> = {
  upper_body: "Top",
  lower_body: "Bottom",
  dresses: "Dress/Suit",
  accessory: "Accessory",
};

const FASHN_GARMENT_CATEGORY: Record<TryOnGarmentCategory, string | null> = {
  upper_body: "tops",
  lower_body: "bottoms",
  dresses: "one-pieces",
  accessory: null,
};

const isMiragicSpace = (space: string) =>
  space.toLowerCase().includes("miragic-ai/miragic-virtual-try-on") ||
  space.toLowerCase().includes("miragic-ai-miragic-virtual-try-on");

// The public IDM-VTON Space only exposes the original upper-body schema.
// Miragic's known Space is category-aware; accept it automatically so a
// missing/quoted environment flag cannot silently downgrade the provider to
// upper-body-only mode.
export const isCategoryAwareSpace = (space: string) =>
  space !== DEFAULT_VTON_SPACE &&
  (process.env.VTON_CATEGORY_MODE?.trim().toLowerCase() === "true" ||
    isMiragicSpace(space));

export const resolveVtonSpace = (provider: TryOnProvider): string => {
  switch (provider) {
    case "idm":
      return process.env.IDM_VTON_SPACE_ID?.trim() || DEFAULT_VTON_SPACE;
    case "fashn":
      return process.env.FASHN_VTON_SPACE_ID?.trim() || DEFAULT_FASHN_SPACE;
    case "kolors":
      return process.env.VTON_SPACE_ID?.trim() || DEFAULT_KOLORS_SPACE;
    default:
      return process.env.VTON_SPACE_ID?.trim() || DEFAULT_VTON_SPACE;
  }
};

const clientCache = new Map<string, Promise<Client>>();

// Anonymous ZeroGPU Spaces share a small per-IP quota; a Hugging Face token
// (HF_TOKEN) raises it. Pass the token when configured.
const getGradioToken = (): `hf_${string}` | undefined => {
  const token = process.env.HF_TOKEN?.trim();
  return token && token.startsWith("hf_")
    ? (token as `hf_${string}`)
    : undefined;
};

const getGradioClient = (space: string) => {
  let promise = clientCache.get(space);
  if (!promise) {
    const token = getGradioToken();
    promise = Client.connect(space, token ? { token } : undefined).catch(
      (error) => {
        clientCache.delete(space);
        throw error;
      },
    );
    clientCache.set(space, promise);
  }
  return promise;
};

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null;

export const getOutputUrl = (value: unknown): string | null => {
  if (typeof value === "string") {
    return value.startsWith("http") || value.startsWith("data:")
      ? value
      : null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const url = getOutputUrl(item);
      if (url) return url;
    }
    return null;
  }
  if (!isObject(value)) return null;
  for (const key of ["url", "data", "path"]) {
    const url = getOutputUrl(value[key]);
    if (url) return url;
  }
  return null;
};

// Some public Gradio Spaces (Kolors included) answer with a plain text
// message such as "Too many users, please try again later" instead of an
// image URL when they are saturated. Surface that status text so callers can
// classify it (busy -> 503) instead of trying to fetch the text as a URL.
export const getProviderText = (data: unknown): string =>
  Array.isArray(data)
    ? data.filter((item) => typeof item === "string").join(" ")
    : typeof data === "string"
      ? data
      : "";

export class ProviderNoImageError extends Error {
  constructor(message = "AI không trả về được ảnh thử đồ.") {
    super(message);
    this.name = "ProviderNoImageError";
  }
}

export type GradioTryOnResult = {
  imageUrl: string | null;
  outputBytes: ArrayBuffer | null;
  provider: TryOnProvider;
};

type GradioTryOnInput = {
  provider: TryOnProvider;
  personBlob: Blob;
  garmentBlob: Blob;
  productTitle: string;
  category: TryOnGarmentCategory;
};

const generateWithFashnApi = async ({
  personBlob,
  garmentBlob,
  category,
}: {
  personBlob: Blob;
  garmentBlob: Blob;
  category: TryOnGarmentCategory;
}) => {
  const apiUrl = process.env.FASHN_VTON_API_URL?.trim();
  const fashnCategory = FASHN_GARMENT_CATEGORY[category];
  if (!apiUrl || !fashnCategory) {
    throw new Error("FASHN self-hosted API is not configured");
  }

  const body = new FormData();
  body.append("person_image", personBlob, "person-image");
  body.append("garment_image", garmentBlob, "garment-image");
  body.append("category", fashnCategory);
  body.append("garment_photo_type", "flat-lay");
  body.append("num_timesteps", process.env.FASHN_NUM_TIMESTEPS?.trim() || "30");
  body.append("guidance_scale", process.env.FASHN_GUIDANCE_SCALE?.trim() || "1.5");
  body.append("seed", "42");
  body.append("segmentation_free", "true");

  const response = await fetch(`${apiUrl.replace(/\/$/, "")}/try-on`, {
    method: "POST",
    body,
  });
  if (!response.ok) {
    throw new Error(`FASHN self-hosted API failed with ${response.status}`);
  }
  const bytes = await response.arrayBuffer();
  return { bytes };
};

const predictWithGradio = async (
  input: GradioTryOnInput,
): Promise<{ data?: unknown; bytes?: ArrayBuffer }> => {
  const { provider, personBlob, garmentBlob, productTitle, category } = input;
  const personImage = handle_file(personBlob);
  const garmentImage = handle_file(garmentBlob);
  const space = resolveVtonSpace(provider);
  const client = await getGradioClient(space);

  if (provider === "fashn") {
    // FASHN Space exposes a named /try_on endpoint with category-aware inputs.
    const result = await client.predict("/try_on", {
      person_image: personImage,
      garment_image: garmentImage,
      category: FASHN_GARMENT_CATEGORY[category] ?? "tops",
      garment_photo_type: "flat-lay",
      num_timesteps: boundedNumber(process.env.FASHN_NUM_TIMESTEPS, 20, 10, 50),
      guidance_scale: boundedNumber(process.env.FASHN_GUIDANCE_SCALE, 2, 1, 3),
      seed: 42,
      segmentation_free: true,
    });
    return { data: result?.data };
  }

  if (provider === "kolors") {
    // This Space has no named API endpoint. Its public Gradio config exposes
    // the try-on action as dependency/function index 2 with
    // [person image, garment image, seed, random-seed] inputs.
    const result = await client.predict(2, [personImage, garmentImage, 0, true]);
    return { data: result?.data };
  }

  if (provider === "idm") {
    // The public yisol/IDM-VTON Space accepts the original upper-body +
    // one-piece schema (no category field). Its composite layer is optional;
    // sending the person image there as well breaks some Gradio versions.
    const result = await client.predict("/tryon", {
      dict: {
        background: personImage,
        layers: [],
        composite: null,
      },
      garm_img: garmentImage,
      garment_des: productTitle,
      is_checked: true,
      is_checked_crop: false,
      denoise_steps: DENOISE_STEPS,
      seed: 42,
    });
    return { data: result?.data };
  }

  // Generic category-aware vton Space (Miragic or custom).
  if (isMiragicSpace(space)) {
    const result = await client.predict("/virtual_tryon", {
      human_img: personImage,
      garment_img: garmentImage,
      garment_type: MIRAGIC_GARMENT_TYPE[category],
    });
    return { data: result?.data };
  }

  const inputs: Record<string, unknown> = {
    dict: {
      background: personImage,
      layers: [],
      composite: null,
    },
    garm_img: garmentImage,
    garment_des: productTitle,
    is_checked: true,
    is_checked_crop: false,
    denoise_steps: DENOISE_STEPS,
    seed: 42,
  };
  if (isCategoryAwareSpace(space)) inputs.category = category;
  const result = await client.predict("/tryon", inputs);
  return { data: result?.data };
};

// Runs one provider and normalizes its answer. Throws ProviderNoImageError
// when the provider answered without an image, and re-throws the provider's
// status text (busy / inference error) as a normal Error so the route can
// classify and fall back.
export const runGradioProvider = async (
  input: GradioTryOnInput,
): Promise<GradioTryOnResult> => {
  const { provider, personBlob, garmentBlob, category } = input;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const prediction = await Promise.race([
    (async (): Promise<{ data?: unknown; bytes?: ArrayBuffer }> => {
      if (provider === "fashn" && process.env.FASHN_VTON_API_URL?.trim()) {
        return generateWithFashnApi({ personBlob, garmentBlob, category });
      }
      return predictWithGradio(input);
    })(),
    new Promise<never>((_, reject) => {
      timeoutId = setTimeout(
        () => reject(new Error("Virtual try-on request timeout")),
        REQUEST_TIMEOUT_MS,
      );
    }),
  ]).finally(() => {
    if (timeoutId) clearTimeout(timeoutId);
  });

  if (prediction.bytes) {
    return { imageUrl: null, outputBytes: prediction.bytes, provider };
  }
  const imageUrl = getOutputUrl(prediction.data);
  if (imageUrl) {
    return { imageUrl, outputBytes: null, provider };
  }
  // No image in the provider answer: it is usually a plain-text status
  // message (busy / rate limited / inference error).
  const providerMessage = getProviderText(prediction.data);
  if (providerMessage) throw new Error(providerMessage);
  throw new ProviderNoImageError();
};
