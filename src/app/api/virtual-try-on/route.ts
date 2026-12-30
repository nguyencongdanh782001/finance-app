import { Client, handle_file } from "@gradio/client";
import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { uploadImageToCloudinary } from "@/lib/cloudinary-upload";
import {
  BodyTooSmallError,
  FaceNotDetectedError,
  InvalidImageError,
  protectPersonImage,
  protectTryOnResult,
} from "@/lib/virtual-try-on/face-privacy";
import {
  resolveTryOnCategory,
  type TryOnCategoryValue,
} from "@/lib/virtual-try-on/try-on-category";

export const runtime = "nodejs";
// The public Gradio Space can spend several minutes waking up and processing
// a queued request. Keep this above the application timeout so the route does
// not cancel a job while the configured hosting platform still allows it.
export const maxDuration = 300;

const DEFAULT_VTON_SPACE = "https://yisol-idm-vton.hf.space";
const DEFAULT_KOLORS_SPACE = "Kwai-Kolors/Kolors-Virtual-Try-On";
const DEFAULT_FASHN_SPACE = "merve/fashn-vton-1.5";
const MAX_PERSON_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PRODUCT_IMAGE_BYTES = 8 * 1024 * 1024;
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

type GarmentCategory =
  | "upper_body"
  | "lower_body"
  | "dresses"
  | "accessory";

type RateBucket = { count: number; resetAt: number };
type JsonObject = Record<string, unknown>;

const rateBuckets = new Map<string, RateBucket>();
let clientPromise: Promise<Client> | null = null;
let fashnClientPromise: Promise<Client> | null = null;

const consumeRateLimit = (key: string) => {
  const now = Date.now();
  const current = rateBuckets.get(key);
  if (!current || current.resetAt <= now) {
    if (rateBuckets.size > 1_000) rateBuckets.clear();
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (current.count >= 3) return false;
  current.count += 1;
  return true;
};

const getClientKey = (request: Request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
  request.headers.get("x-real-ip") ||
  "unknown";

const supportedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const jpegProductUrl = (url: string) =>
  url.includes("/upload/")
    ? url.replace("/upload/", "/upload/f_jpg,q_auto/")
    : url;

const getVtonClient = () => {
  if (!clientPromise) {
    const provider = process.env.VTON_PROVIDER?.trim().toLowerCase();
    const space =
      process.env.VTON_SPACE_ID?.trim() ||
      (provider === "kolors" ? DEFAULT_KOLORS_SPACE : DEFAULT_VTON_SPACE);
    clientPromise = Client.connect(space).catch((error) => {
      clientPromise = null;
      throw error;
    });
  }
  return clientPromise;
};

const getFashnClient = () => {
  if (!fashnClientPromise) {
    const space =
      process.env.FASHN_VTON_SPACE_ID?.trim() || DEFAULT_FASHN_SPACE;
    fashnClientPromise = Client.connect(space).catch((error) => {
      fashnClientPromise = null;
      throw error;
    });
  }
  return fashnClientPromise;
};

const isMiragicSpace = (space: string) =>
  space.toLowerCase().includes("miragic-ai/miragic-virtual-try-on") ||
  space.toLowerCase().includes("miragic-ai-miragic-virtual-try-on");

// The public IDM-VTON Space only exposes the original upper-body schema.
// Miragic's known Space is category-aware; accept it automatically so a
// missing/quoted environment flag cannot silently downgrade the provider to
// upper-body-only mode.
const isCategoryAwareSpace = (space: string) =>
  space !== DEFAULT_VTON_SPACE &&
  (process.env.VTON_CATEGORY_MODE?.trim().toLowerCase() === "true" ||
    isMiragicSpace(space));

const miragicGarmentType: Record<GarmentCategory, string> = {
  upper_body: "Top",
  lower_body: "Bottom",
  dresses: "Dress/Suit",
  accessory: "Accessory",
};

const fashnGarmentCategory: Record<GarmentCategory, string | null> = {
  upper_body: "tops",
  lower_body: "bottoms",
  dresses: "one-pieces",
  accessory: null,
};

const generateWithFashnApi = async ({
  personBlob,
  garmentBlob,
  garmentCategory,
}: {
  personBlob: Blob;
  garmentBlob: Blob;
  garmentCategory: GarmentCategory;
}) => {
  const apiUrl = process.env.FASHN_VTON_API_URL?.trim();
  const category = fashnGarmentCategory[garmentCategory];
  if (!apiUrl || !category) {
    throw new Error("FASHN self-hosted API is not configured");
  }

  const body = new FormData();
  body.append("person_image", personBlob, "person-image");
  body.append("garment_image", garmentBlob, "garment-image");
  body.append("category", category);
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
  return {
    bytes: await response.arrayBuffer(),
    mimeType: response.headers.get("content-type")?.split(";")[0] || "image/png",
  };
};

const garmentCategoryLabel: Record<GarmentCategory, string> = {
  upper_body: "áo",
  lower_body: "quần hoặc chân váy",
  dresses: "đầm hoặc váy liền",
  accessory: "nón hoặc phụ kiện",
};

const GEMINI_IMAGE_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_GEMINI_IMAGE_MODEL = "gemini-3.1-flash-image";

const getGeminiImageModel = () => {
  const configured = process.env.GEMINI_IMAGE_MODEL?.trim();
  // Do not accidentally use the text-only GEMINI_MODEL in Production.
  return configured &&
    configured.toLowerCase().includes("image") &&
    !configured.toLowerCase().includes("gemini-2.5-flash-image")
    ? configured
    : DEFAULT_GEMINI_IMAGE_MODEL;
};

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null;

const getOutputUrl = (value: unknown): string | null => {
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

const getInlineImage = (value: unknown): { data: string; mimeType: string } | null => {
  if (!isObject(value)) return null;
  const inlineData = value.inlineData;
  if (!isObject(inlineData) || typeof inlineData.data !== "string") return null;
  return {
    data: inlineData.data,
    mimeType:
      typeof inlineData.mimeType === "string"
        ? inlineData.mimeType
        : "image/png",
  };
};

const generateWithGemini = async ({
  personBytes,
  personMimeType,
  productBytes,
  productMimeType,
  productTitle,
  garmentCategory,
}: {
  personBytes: ArrayBuffer;
  personMimeType: string;
  productBytes: ArrayBuffer;
  productMimeType: string;
  productTitle: string;
  garmentCategory: GarmentCategory;
}) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Gemini image provider is not configured");
  }

  const model = getGeminiImageModel();
  const itemKind =
    garmentCategory === "accessory"
      ? "fashion accessory or hat"
      : "garment or clothing item";
  const prompt = `
Edit the provided body-only person photo to show the person wearing the exact
${itemKind} shown in the second reference image. The product is:
"${productTitle}".

This is a virtual try-on preview for an online fashion store.
- The first image has been privacy-filtered: the customer's head and face are
  already cropped out. Keep the same body-only framing (from the shoulders or
  neck down). Never draw, reconstruct, or add a head, face, or facial features;
  the output must not contain any face at all, even if the product is headwear
  or an accessory (in that case show the item on the body/torso or flat without
  any face).
- Preserve the person's body, pose, skin tone, hands, clothing, lighting,
  camera angle, background, and image framing.
- Add or replace only the clothing/accessory from the product reference. If it
  is a top, bottom, skirt, dress, one-piece garment, or bag, fit it naturally
  to the person's body while preserving the person's pose and proportions.
- Reproduce the product's real color, material, shape, logo placement, and
  details. Do not invent a different product.
- Do not add text, watermark, extra people, extra accessories, or change the
  background. Return one photorealistic edited image only.
`;
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    Math.max(60_000, Number(process.env.VTON_GEMINI_TIMEOUT_MS) || 180_000),
  );

  try {
    const response = await fetch(
      `${GEMINI_IMAGE_ENDPOINT}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: personMimeType,
                    data: Buffer.from(personBytes).toString("base64"),
                  },
                },
                {
                  inlineData: {
                    mimeType: productMimeType,
                    data: Buffer.from(productBytes).toString("base64"),
                  },
                },
              ],
            },
          ],
          generationConfig: {
          responseModalities: ["TEXT", "IMAGE"],
            imageConfig: { aspectRatio: "3:4" },
          },
        }),
        signal: controller.signal,
      },
    );
    const payload = (await response.json().catch(() => null)) as JsonObject | null;
    if (!response.ok) {
      const providerMessage =
        isObject(payload?.error) && typeof payload.error.message === "string"
          ? payload.error.message
          : `Gemini image request failed with ${response.status}`;
      const providerError = new Error(providerMessage) as Error & {
        providerStatus?: number;
      };
      providerError.name = "GeminiProviderError";
      providerError.providerStatus = response.status;
      throw providerError;
    }
    const candidates = Array.isArray(payload?.candidates)
      ? payload.candidates
      : [];
    const parts = isObject(candidates[0])
      ? (candidates[0] as JsonObject).content
      : null;
    const responseParts = isObject(parts) ? parts.parts : null;
    if (!Array.isArray(responseParts)) {
      throw new Error("Gemini did not return an image");
    }
    for (const part of responseParts) {
      const image = getInlineImage(part);
      if (image) return image;
    }
    throw new Error("Gemini did not return an image");
  } finally {
    clearTimeout(timeoutId);
  }
};

const isTimeoutError = (error: unknown) =>
  error instanceof Error &&
  (error.name === "AbortError" ||
    error.message.toLowerCase().includes("timeout"));

const isSpaceBusyError = (error: unknown) => {
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === "string"
        ? error.toLowerCase()
        : "";
  return [
    "queue",
    "overloaded",
    "loading",
    "sleeping",
    "unavailable",
    "too many users",
    "too many requests",
    "rate limit",
    "try again later",
  ].some((term) => message.includes(term));
};

// Some public Gradio Spaces (Kolors included) answer with a plain text
// message such as "Too many users, please try again later" instead of an
// image URL when they are saturated. Surface that status text so callers can
// classify it (busy -> 503) instead of trying to fetch the text as a URL.
const getProviderText = (data: unknown): string =>
  Array.isArray(data)
    ? data.filter((item) => typeof item === "string").join(" ")
    : typeof data === "string"
      ? data
      : "";

const isSpaceInferenceError = (error: unknown) =>
  error instanceof Error &&
  error.message.toLowerCase().includes("an error occurred");

export async function POST(request: Request) {
  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  let stage = "validate-request";
  if (!consumeRateLimit(getClientKey(request))) {
    return NextResponse.json(
      { message: "Bạn đã thử quá nhiều lần. Vui lòng chờ một phút." },
      { status: 429 },
    );
  }

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  const productId = Number(formData?.get("productId"));

  if (!(file instanceof File)) {
    return NextResponse.json(
      { message: "Vui lòng tải lên một ảnh toàn thân." },
      { status: 400 },
    );
  }
  if (!Number.isInteger(productId) || productId <= 0) {
    return NextResponse.json(
      { message: "Sản phẩm được chọn không hợp lệ." },
      { status: 400 },
    );
  }
  if (!supportedMimeTypes.has(file.type)) {
    return NextResponse.json(
      { message: "Chỉ hỗ trợ ảnh JPG hoặc PNG." },
      { status: 400 },
    );
  }
  if (file.size === 0 || file.size > MAX_PERSON_IMAGE_BYTES) {
    return NextResponse.json(
      { message: "Ảnh khách hàng phải có dung lượng tối đa 8MB." },
      { status: 413 },
    );
  }

  const product = await prisma.product.findFirst({
    where: { id: productId, status: "PUBLIC" },
    select: {
      id: true,
      title: true,
      imageUrl: true,
      category: {
        select: {
          name: true,
          tryOnCategory: true,
          parent: { select: { name: true } },
        },
      },
      images: {
        where: { variantId: null },
        orderBy: [{ isPrimary: "desc" }, { position: "asc" }],
        take: 1,
        select: { url: true },
      },
    },
  });

  const productImageUrl = product?.images[0]?.url || product?.imageUrl;
  if (!product || !productImageUrl) {
    return NextResponse.json(
      { message: "Sản phẩm này chưa có ảnh để thử đồ." },
      { status: 404 },
    );
  }

  const garmentCategoryMap: Record<TryOnCategoryValue, GarmentCategory | null> = {
    UPPER_BODY: "upper_body",
    LOWER_BODY: "lower_body",
    DRESSES: "dresses",
    SHOES: null,
    ACCESSORIES: "accessory",
    NOT_SUPPORTED: null,
  };
  // Categories saved before the try-on field existed default to NOT_SUPPORTED;
  // fall back to inferring the type from the category name.
  const resolvedTryOnCategory = resolveTryOnCategory(
    product.category.tryOnCategory,
    product.category.name,
  );
  const garmentCategory = garmentCategoryMap[resolvedTryOnCategory];
  const configuredSpace = process.env.VTON_SPACE_ID?.trim() || DEFAULT_VTON_SPACE;
  const provider = process.env.VTON_PROVIDER?.trim().toLowerCase() || "vton";
  const useFashn = provider === "fashn";
  const useKolors = provider === "kolors";
  // Gemini is opt-in for accessories; FASHN handles clothing categories.
  const useGemini = provider === "gemini" && garmentCategory === "accessory";
  const categoryAwareVton =
    useFashn || useKolors || isCategoryAwareSpace(configuredSpace);
  const miragicSpace = isMiragicSpace(configuredSpace);

  if (!garmentCategory) {
    return NextResponse.json(
      {
        message: "Loại sản phẩm này chưa được AI thử đồ hỗ trợ.",
        garmentCategory: resolvedTryOnCategory,
      },
      { status: 422 },
    );
  }
  if (useFashn && !fashnGarmentCategory[garmentCategory]) {
    return NextResponse.json(
      {
        message:
          "FASHN hiện hỗ trợ áo, quần/chân váy và đầm/váy liền; chưa hỗ trợ nón hoặc phụ kiện.",
        garmentCategory,
      },
      { status: 422 },
    );
  }
  if (!useGemini && garmentCategory !== "upper_body" && !categoryAwareVton) {
    return NextResponse.json(
      {
        message:
          `Sản phẩm này thuộc nhóm ${garmentCategoryLabel[garmentCategory]}. ` +
          "Backend AI hiện tại mới hỗ trợ áo; hãy cấu hình VTON_SPACE_ID tới Space đa danh mục để thử sản phẩm này.",
        garmentCategory,
      },
      { status: 422 },
    );
  }

  if (useGemini && !process.env.GEMINI_API_KEY?.trim()) {
    return NextResponse.json(
      {
        message:
          "Để thử đồ bằng Gemini, quản trị viên cần cấu hình GEMINI_API_KEY và GEMINI_IMAGE_MODEL ở server.",
        garmentCategory,
      },
      { status: 503 },
    );
  }

  const productController = new AbortController();
  stage = "download-product-image";
  const productTimeoutId = setTimeout(
    () => productController.abort(),
    20_000,
  );
  let predictionTimeoutId: ReturnType<typeof setTimeout> | undefined;

  try {
    // Privacy first: the original upload never reaches any AI provider. We
    // detect the customer's face, crop it out (keep the body only), mask any
    // remaining face, then re-encode as JPEG with metadata stripped.
    stage = "protect-person-image";
    const rawPersonBytes = Buffer.from(await file.arrayBuffer());
    let protectedPerson: Awaited<ReturnType<typeof protectPersonImage>>;
    try {
      protectedPerson = await protectPersonImage(rawPersonBytes);
    } catch (error) {
      if (error instanceof FaceNotDetectedError) {
        return NextResponse.json(
          {
            code: "FACE_NOT_DETECTED",
            message:
              "Không tìm thấy khuôn mặt trong ảnh để bảo vệ quyền riêng tư. Vui lòng gửi ảnh toàn thân rõ khuôn mặt; hệ thống sẽ tự động cắt bỏ phần mặt trước khi gửi AI.",
          },
          { status: 422 },
        );
      }
      if (error instanceof BodyTooSmallError) {
        return NextResponse.json(
          {
            code: "BODY_TOO_SMALL",
            message:
              "Ảnh chụp quá cận cảnh, không còn đủ phần thân sau khi cắt bỏ khuôn mặt. Vui lòng gửi ảnh toàn thân (từ đầu đến chân).",
          },
          { status: 422 },
        );
      }
      if (error instanceof InvalidImageError) {
        return NextResponse.json(
          {
            code: "INVALID_IMAGE",
            message: "Ảnh không hợp lệ hoặc không đọc được. Vui lòng chọn ảnh JPG/PNG khác.",
          },
          { status: 400 },
        );
      }
      throw error;
    }

    const productImageResponse = await fetch(jpegProductUrl(productImageUrl), {
      signal: productController.signal,
    });
    if (!productImageResponse.ok) {
      return NextResponse.json(
        { message: "Không thể tải ảnh sản phẩm." },
        { status: 502 },
      );
    }

    const productContentType =
      productImageResponse.headers.get("content-type")?.split(";")[0] ||
      "image/jpeg";
    if (!supportedMimeTypes.has(productContentType)) {
      return NextResponse.json(
        { message: "Ảnh sản phẩm chưa ở định dạng JPG hoặc PNG." },
        { status: 422 },
      );
    }
    const productBytes = await productImageResponse.arrayBuffer();
    if (productBytes.byteLength > MAX_PRODUCT_IMAGE_BYTES) {
      return NextResponse.json(
        { message: "Ảnh sản phẩm quá lớn để xử lý." },
        { status: 413 },
      );
    }

    const personBytes = protectedPerson.data.buffer.slice(
      protectedPerson.data.byteOffset,
      protectedPerson.data.byteOffset + protectedPerson.data.byteLength,
    ) as ArrayBuffer;
    const personBlob = new Blob([personBytes], {
      type: protectedPerson.mimeType,
    });
    const garmentBlob = new Blob([productBytes], {
      type: productContentType,
    });
    const personImage = handle_file(personBlob);
    const garmentImage = handle_file(garmentBlob);

    let imageUrl: string | null = null;
    let outputBytes: ArrayBuffer | null = null;
    if (useGemini) {
      stage = "gemini-image-generation";
      const prediction = await generateWithGemini({
        personBytes,
        personMimeType: protectedPerson.mimeType,
        productBytes,
        productMimeType: productContentType,
        productTitle: product.title,
        garmentCategory,
      });
      const decoded = Buffer.from(prediction.data, "base64");
      outputBytes = decoded.buffer.slice(
        decoded.byteOffset,
        decoded.byteOffset + decoded.byteLength,
      ) as ArrayBuffer;
    } else {
      stage = "vton-image-generation";
      const prediction = await Promise.race([
        (async () => {
          if (useFashn && process.env.FASHN_VTON_API_URL?.trim()) {
            const result = await generateWithFashnApi({
              personBlob,
              garmentBlob,
              garmentCategory,
            });
            return { selfHosted: true, result };
          }
          if (useFashn) {
            const client = await getFashnClient();
            return client.predict("/try_on", {
              person_image: personImage,
              garment_image: garmentImage,
              category: fashnGarmentCategory[garmentCategory],
              garment_photo_type: "flat-lay",
              num_timesteps: boundedNumber(
                process.env.FASHN_NUM_TIMESTEPS,
                20,
                10,
                50,
              ),
              guidance_scale: boundedNumber(
                process.env.FASHN_GUIDANCE_SCALE,
                2,
                1,
                3,
              ),
              seed: 42,
              segmentation_free: true,
            });
          }
          const client = await getVtonClient();
          if (useKolors) {
            // This Space has no named API endpoint. Its public Gradio config
            // exposes the try-on action as dependency/function index 2 with
            // [person image, garment image, seed, random-seed] inputs.
            return client.predict(2, [personImage, garmentImage, 0, true]);
          }
          // Keep the ImageEditor input in the shape expected by the public
          // yisol Space. Its composite layer is optional; sending the person
          // image there as well causes some Gradio versions to reject the job.
          if (miragicSpace) {
            return client.predict("/virtual_tryon", {
              human_img: personImage,
              garment_img: garmentImage,
              garment_type: miragicGarmentType[garmentCategory],
            });
          }

          const inputs: Record<string, unknown> = {
            dict: {
              background: personImage,
              layers: [],
              composite: null,
            },
            garm_img: garmentImage,
            garment_des: product.title,
            is_checked: true,
            is_checked_crop: false,
            denoise_steps: DENOISE_STEPS,
            seed: 42,
          };
          // Only add this field when a custom Space explicitly supports it.
          if (categoryAwareVton) inputs.category = garmentCategory;
          return client.predict("/tryon", inputs);
        })(),
        new Promise<never>((_, reject) => {
          predictionTimeoutId = setTimeout(
            () => reject(new Error("Virtual try-on request timeout")),
            REQUEST_TIMEOUT_MS,
          );
        }),
      ]);
      if (!("data" in prediction)) {
        outputBytes = prediction.result.bytes;
      } else {
        imageUrl = getOutputUrl(prediction.data);
        if (!imageUrl) {
          // No image in the provider answer: it is usually a plain-text
          // status message (busy / rate limited / inference error).
          const providerMessage = getProviderText(prediction.data);
          if (isSpaceBusyError(providerMessage)) {
            throw new Error(providerMessage);
          }
          if (isSpaceInferenceError(new Error(providerMessage))) {
            throw new Error(providerMessage);
          }
        }
      }
    }
    if (!imageUrl && !outputBytes) {
      console.error("Virtual try-on provider returned no image", {
        requestId,
        stage,
        provider: useGemini ? "gemini" : "vton",
      });
      return NextResponse.json(
        { message: "AI không trả về được ảnh thử đồ." },
        { status: 502 },
      );
    }

    stage = "download-ai-result";
    if (!outputBytes && imageUrl) {
      const outputResponse = await fetch(imageUrl);
      if (!outputResponse.ok) {
        return NextResponse.json(
          { message: "Không thể tải ảnh thử đồ từ AI." },
          { status: 502 },
        );
      }
      outputBytes = await outputResponse.arrayBuffer();
    }
    stage = "protect-ai-result";
    let protectedResult: Awaited<ReturnType<typeof protectTryOnResult>>;
    try {
      if (!outputBytes) throw new Error("AI result is empty");
      protectedResult = await protectTryOnResult(Buffer.from(outputBytes));
    } catch (error) {
      console.error("Could not privacy-filter AI result", {
        requestId,
        error,
      });
      return NextResponse.json(
        {
          code: "AI_RESULT_PRIVACY_FAILED",
          message:
            "Không thể kiểm tra quyền riêng tư của ảnh AI nên ảnh chưa được hiển thị. Vui lòng thử lại.",
          requestId,
        },
        { status: 502 },
      );
    }

    stage = "persist-ai-result";
    const outputFile = new File(
      [new Uint8Array(protectedResult.data)],
      `try-on-${product.id}.jpg`,
      { type: protectedResult.mimeType },
    );
    // Never fall back to the raw provider URL: it may still contain a face.
    // If persistence fails, return the privacy-filtered image inline.
    let persistedImageUrl = `data:${protectedResult.mimeType};base64,${protectedResult.data.toString("base64")}`;
    try {
      const uploaded = await uploadImageToCloudinary(
        outputFile,
        "finance-app/try-on",
      );
      persistedImageUrl = uploaded.url;
    } catch (error) {
      console.warn("Could not persist try-on image to Cloudinary", error);
    }

    return NextResponse.json({
      imageUrl: persistedImageUrl,
      product: { id: product.id, title: product.title, garmentCategory },
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      return NextResponse.json(
        { message: "AI đang xử lý quá lâu. Vui lòng thử lại sau ít phút." },
        { status: 504 },
      );
    }
    if (isSpaceBusyError(error)) {
      return NextResponse.json(
        {
          message:
            "AI miễn phí đang bận hoặc đang khởi động. Vui lòng thử lại sau ít phút.",
        },
        { status: 503 },
      );
    }
    if (isSpaceInferenceError(error)) {
      return NextResponse.json(
        {
          message:
            "AI provider hiện đang lỗi khi tạo ảnh. Vui lòng thử lại sau hoặc liên hệ quản trị viên để đổi provider.",
        },
        { status: 503 },
      );
    }
    console.error("Virtual try-on request failed", {
      requestId,
      stage,
      provider: useGemini ? "gemini" : "vton",
      error,
    });
    if (stage === "protect-person-image") {
      return NextResponse.json(
        {
          code: "FACE_PRIVACY_FILTER_FAILED",
          message:
            "Không thể kiểm tra và che khuôn mặt lúc này nên ảnh chưa được gửi đi. Vui lòng thử lại.",
          requestId,
        },
        { status: 503 },
      );
    }
    if (stage === "gemini-image-generation") {
      const providerStatus =
        error instanceof Error &&
        typeof (error as Error & { providerStatus?: unknown }).providerStatus ===
          "number"
          ? (error as Error & { providerStatus: number }).providerStatus
          : undefined;
      return NextResponse.json(
        {
          code: "GEMINI_IMAGE_GENERATION_FAILED",
          message:
            "Gemini không tạo được ảnh thử đồ. Vui lòng kiểm tra Gemini API key/model trong môi trường Production.",
          requestId,
          ...(providerStatus ? { providerStatus } : {}),
        },
        { status: 502 },
      );
    }
    return NextResponse.json(
      {
        code: "VIRTUAL_TRY_ON_FAILED",
        message: "Không thể tạo ảnh thử đồ lúc này. Vui lòng thử lại.",
        requestId,
      },
      { status: 502 },
    );
  } finally {
    clearTimeout(productTimeoutId);
    if (predictionTimeoutId) clearTimeout(predictionTimeoutId);
  }
}
