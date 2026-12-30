import withPWA from "next-pwa";
import defaultRuntimeCaching from "next-pwa/cache";

const runtimeCaching = [
  {
    urlPattern: /\/api\/recommendations(?:\/|$)/i,
    handler: "NetworkOnly" as const,
    method: "GET" as const,
  },
  ...defaultRuntimeCaching,
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {},
  // Native/wasm-heavy packages must stay outside the webpack bundle.
  serverExternalPackages: [
    "sharp",
    "@tensorflow/tfjs-core",
    "@tensorflow/tfjs-converter",
    "@tensorflow/tfjs-backend-cpu",
    "@tensorflow-models/blazeface",
  ],
  // The face-privacy model files are read with fs from process.cwd().
  outputFileTracingIncludes: {
    "/api/virtual-try-on": [
      "./src/lib/virtual-try-on/models/blazeface/**/*",
    ],
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts"],
  },
};

export default withPWA({
  dest: "public",
  register: true,
  skipWaiting: true,
  cacheStartUrl: false,
  dynamicStartUrl: false,
  runtimeCaching,
  customWorkerDir: "worker",
  buildExcludes: [/\.js$/],
  disable: process.env.NODE_ENV === "development",
})(nextConfig);
