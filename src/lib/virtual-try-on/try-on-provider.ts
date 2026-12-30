// Resolves which virtual try-on provider(s) handle a request and in what
// order. Public Hugging Face Spaces are shared and can answer "Too many
// users"; an ordered fallback keeps the try-on page working when the primary
// provider is busy. The logic is pure so it can be unit tested without network.

export type TryOnProvider = "idm" | "fashn" | "kolors" | "gemini" | "vton";

export type TryOnGarmentCategory =
  | "upper_body"
  | "lower_body"
  | "dresses"
  | "accessory";

const PROVIDER_ALIASES: Record<string, TryOnProvider> = {
  idm: "idm",
  "idm-vton": "idm",
  idm_vton: "idm",
  fashn: "fashn",
  kolors: "kolors",
  gemini: "gemini",
  vton: "vton",
};

// IDM-VTON gives the best quality among the free public Spaces and accepts
// upper-body garments and one-piece dresses.
export const DEFAULT_TRY_ON_PROVIDER: TryOnProvider = "idm";

export const normalizeTryOnProvider = (
  value: string | null | undefined,
): TryOnProvider | null => {
  if (!value) return null;
  return PROVIDER_ALIASES[value.trim().toLowerCase()] ?? null;
};

export const parseProviderList = (
  value: string | null | undefined,
): TryOnProvider[] => {
  if (!value) return [];
  const parsed: TryOnProvider[] = [];
  for (const part of value.split(",")) {
    const provider = normalizeTryOnProvider(part);
    if (provider && !parsed.includes(provider)) parsed.push(provider);
  }
  return parsed;
};

// Fallback order used when VTON_FALLBACK_PROVIDERS is not configured, so a
// deployment that only sets VTON_PROVIDER still survives a busy primary Space.
export const DEFAULT_FALLBACK_PROVIDERS: TryOnProvider[] = ["fashn", "kolors"];

// Providers named in env, in priority order (primary first, duplicates removed).
export const listConfiguredProviders = ({
  primary,
  fallbacks,
}: {
  primary?: string | null;
  fallbacks?: string | null;
}): TryOnProvider[] => {
  const normalizedPrimary =
    normalizeTryOnProvider(primary) ?? DEFAULT_TRY_ON_PROVIDER;
  const fallbackList =
    fallbacks === undefined || fallbacks === null
      ? DEFAULT_FALLBACK_PROVIDERS
      : parseProviderList(fallbacks);
  const requested = [normalizedPrimary, ...fallbackList];
  return requested.filter(
    (provider, index) => requested.indexOf(provider) === index,
  );
};

// IDM-VTON is trained for upper-body garments and one-piece dresses; FASHN
// handles tops, bottoms and one-pieces; Gemini only fills the accessory gap.
export const providerSupportsCategory = (
  provider: TryOnProvider,
  category: TryOnGarmentCategory,
  options: { isVtonCategoryAware?: boolean } = {},
): boolean => {
  switch (provider) {
    case "idm":
      return category === "upper_body" || category === "dresses";
    case "fashn":
      return category !== "accessory";
    case "gemini":
      return category === "accessory";
    case "kolors":
      return true;
    case "vton":
      return category === "upper_body" || options.isVtonCategoryAware === true;
  }
};

// Ordered list of providers able to serve this category. Gemini needs a key
// and is limited to accessories. When VTON_PROVIDER=gemini is configured for a
// clothing item, keep the legacy behaviour of using the generic vton Space.
export const resolveProviderPlan = ({
  primary,
  fallbacks,
  category,
  hasGeminiKey,
  isVtonCategoryAware,
}: {
  primary?: string | null;
  fallbacks?: string | null;
  category: TryOnGarmentCategory;
  hasGeminiKey: boolean;
  isVtonCategoryAware?: boolean;
}): TryOnProvider[] => {
  const configured = listConfiguredProviders({ primary, fallbacks });
  const plan: TryOnProvider[] = [];
  for (const provider of configured) {
    if (provider === "gemini") {
      if (category === "accessory" && hasGeminiKey) plan.push(provider);
      continue;
    }
    if (providerSupportsCategory(provider, category, { isVtonCategoryAware })) {
      plan.push(provider);
    }
  }
  if (
    plan.length === 0 &&
    normalizeTryOnProvider(primary) === "gemini" &&
    category !== "accessory" &&
    providerSupportsCategory("vton", category, { isVtonCategoryAware })
  ) {
    plan.push("vton");
  }
  return plan;
};

// User-facing reason when no configured provider can handle the category.
export const unsupportedCategoryMessage = (
  providers: TryOnProvider[],
  category: TryOnGarmentCategory,
  hasGeminiKey = false,
): string => {
  if (category === "accessory") {
    if (hasGeminiKey) {
      return "Loại phụ kiện này chưa được AI thử đồ hỗ trợ.";
    }
    return providers.includes("fashn")
      ? "AI thử đồ hiện hỗ trợ áo, quần/chân váy và đầm/váy liền; chưa hỗ trợ nón hoặc phụ kiện."
      : "Thử đồ bằng AI cho nón hoặc phụ kiện cần cấu hình GEMINI_API_KEY và GEMINI_IMAGE_MODEL ở server.";
  }
  if (category === "lower_body" && providers.includes("idm")) {
    return "IDM-VTON hiện hỗ trợ áo và đầm/váy liền; chưa hỗ trợ quần riêng. Hãy cấu hình thêm FASHN để thử sản phẩm này.";
  }
  return "Loại sản phẩm này chưa được AI thử đồ hỗ trợ với cấu hình provider hiện tại.";
};

// Busy / rate-limit signals (HTTP 503) shared by all Gradio Spaces.
export const isProviderBusyError = (error: unknown): boolean => {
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
    "quota",
    "zero gpu",
    "exceeded your",
    "authenticate with a hugging face token",
  ].some((term) => message.includes(term));
};

export const isProviderInferenceError = (error: unknown): boolean => {
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === "string"
        ? error.toLowerCase()
        : "";
  return message.includes("an error occurred");
};
