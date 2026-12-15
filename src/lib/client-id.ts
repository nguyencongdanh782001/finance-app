let fallbackCounter = 0;

const randomFallback = () => {
  if (
    typeof globalThis.crypto === "object" &&
    typeof globalThis.crypto.getRandomValues === "function"
  ) {
    const buffer = new Uint8Array(8);
    globalThis.crypto.getRandomValues(buffer);
    return Array.from(buffer, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  fallbackCounter += 1;
  return `${Date.now().toString(36)}-${fallbackCounter.toString(36)}`;
};

export const createClientId = (prefix?: string) => {
  const generated =
    typeof globalThis.crypto === "object" &&
    typeof globalThis.crypto.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : randomFallback();
  return prefix ? `${prefix}-${generated}` : generated;
};
