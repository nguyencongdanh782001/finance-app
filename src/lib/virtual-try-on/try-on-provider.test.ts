import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TRY_ON_PROVIDER,
  isProviderBusyError,
  isProviderInferenceError,
  listConfiguredProviders,
  normalizeTryOnProvider,
  parseProviderList,
  providerSupportsCategory,
  resolveProviderPlan,
  unsupportedCategoryMessage,
} from "./try-on-provider.ts";

test("normalizeTryOnProvider maps aliases and rejects unknown values", () => {
  assert.equal(normalizeTryOnProvider("IDM"), "idm");
  assert.equal(normalizeTryOnProvider("idm-vton"), "idm");
  assert.equal(normalizeTryOnProvider(" FASHN "), "fashn");
  assert.equal(normalizeTryOnProvider("nope"), null);
  assert.equal(normalizeTryOnProvider(undefined), null);
});

test("parseProviderList splits, dedupes and ignores unknown providers", () => {
  assert.deepEqual(parseProviderList("fashn, kolors,unknown,fashn"), [
    "fashn",
    "kolors",
  ]);
  assert.deepEqual(parseProviderList(""), []);
});

test("listConfiguredProviders defaults primary to IDM and keeps order", () => {
  assert.equal(DEFAULT_TRY_ON_PROVIDER, "idm");
  assert.deepEqual(listConfiguredProviders({ primary: null }), [
    "idm",
    "fashn",
    "kolors",
  ]);
  assert.deepEqual(listConfiguredProviders({ primary: null, fallbacks: "" }), [
    "idm",
  ]);
  assert.deepEqual(
    listConfiguredProviders({ primary: "idm", fallbacks: "fashn,kolors,idm" }),
    ["idm", "fashn", "kolors"],
  );
});

test("providerSupportsCategory reflects each provider's garment support", () => {
  assert.equal(providerSupportsCategory("idm", "upper_body"), true);
  assert.equal(providerSupportsCategory("idm", "dresses"), true);
  assert.equal(providerSupportsCategory("idm", "lower_body"), false);
  assert.equal(providerSupportsCategory("idm", "accessory"), false);
  assert.equal(providerSupportsCategory("fashn", "lower_body"), true);
  assert.equal(providerSupportsCategory("fashn", "accessory"), false);
  assert.equal(providerSupportsCategory("gemini", "accessory"), true);
  assert.equal(providerSupportsCategory("gemini", "dresses"), false);
  assert.equal(providerSupportsCategory("kolors", "lower_body"), true);
  assert.equal(providerSupportsCategory("vton", "upper_body"), true);
  assert.equal(providerSupportsCategory("vton", "dresses"), false);
  assert.equal(
    providerSupportsCategory("vton", "dresses", { isVtonCategoryAware: true }),
    true,
  );
});

test("resolveProviderPlan picks providers that support the category in order", () => {
  assert.deepEqual(
    resolveProviderPlan({
      primary: "idm",
      fallbacks: "fashn,kolors",
      category: "upper_body",
      hasGeminiKey: false,
    }),
    ["idm", "fashn", "kolors"],
  );
  // Lower-body garments skip IDM-VTON and go straight to FASHN fallback.
  assert.deepEqual(
    resolveProviderPlan({
      primary: "idm",
      fallbacks: "fashn",
      category: "lower_body",
      hasGeminiKey: false,
    }),
    ["fashn"],
  );
  assert.deepEqual(
    resolveProviderPlan({
      primary: "idm",
      fallbacks: "fashn,gemini",
      category: "accessory",
      hasGeminiKey: true,
    }),
    ["gemini"],
  );
  // Gemini is only used when configured and the key is present.
  assert.deepEqual(
    resolveProviderPlan({
      primary: "idm",
      fallbacks: "gemini",
      category: "accessory",
      hasGeminiKey: false,
    }),
    [],
  );
  assert.deepEqual(
    resolveProviderPlan({
      primary: "kolors",
      fallbacks: "fashn",
      category: "upper_body",
      hasGeminiKey: false,
    }),
    ["kolors", "fashn"],
  );
});

test("resolveProviderPlan keeps legacy vton for Gemini-configured clothing", () => {
  assert.deepEqual(
    resolveProviderPlan({
      primary: "gemini",
      category: "upper_body",
      hasGeminiKey: true,
      fallbacks: "",
    }),
    ["vton"],
  );
  assert.deepEqual(
    resolveProviderPlan({
      primary: "gemini",
      category: "accessory",
      hasGeminiKey: false,
      fallbacks: "",
    }),
    [],
  );
});

test("unsupportedCategoryMessage explains missing provider support", () => {
  assert.match(
    unsupportedCategoryMessage(["idm"], "lower_body"),
    /FASHN/,
  );
  assert.match(
    unsupportedCategoryMessage(["fashn"], "accessory"),
    /chưa hỗ trợ nón/,
  );
  assert.match(
    unsupportedCategoryMessage([], "accessory", false),
    /GEMINI_API_KEY/,
  );
});

test("isProviderBusyError and isProviderInferenceError classify status text", () => {
  assert.equal(
    isProviderBusyError("Too many users, please try again later"),
    true,
  );
  assert.equal(isProviderBusyError(new Error("Rate limit exceeded")), true);
  assert.equal(
    isProviderBusyError(
      "You have exceeded your ZeroGPU quota (60s requested vs. 84s left).",
    ),
    true,
  );
  assert.equal(
    isProviderBusyError(
      "You have exceeded your ZeroGPU runs limit. Authenticate with a Hugging Face token for more quota",
    ),
    true,
  );
  assert.equal(isProviderBusyError("Cannot parse input image"), false);
  assert.equal(
    isProviderInferenceError(new Error("An error occurred while processing")),
    true,
  );
  assert.equal(isProviderInferenceError("ok"), false);
});
