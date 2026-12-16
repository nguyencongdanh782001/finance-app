import test from "node:test";
import assert from "node:assert/strict";
import { createClientId } from "./client-id.ts";

const withCrypto = (
  value: Crypto | undefined,
  run: () => void,
) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", {
    value,
    configurable: true,
    writable: true,
  });
  try {
    run();
  } finally {
    if (original) Object.defineProperty(globalThis, "crypto", original);
    else delete (globalThis as { crypto?: Crypto }).crypto;
  }
};

test("generates unique ids with and without prefix", () => {
  const first = createClientId();
  const second = createClientId();
  assert.ok(first.length > 0);
  assert.notEqual(first, second);
  assert.ok(createClientId("variant").startsWith("variant-"));
});

test("falls back to random bytes when randomUUID is unavailable", () => {
  const cryptoLike = {
    getRandomValues: (buffer: Uint8Array) => {
      buffer.fill(0xab);
      return buffer;
    },
  } as unknown as Crypto;
  withCrypto(cryptoLike, () => {
    const id = createClientId("order");
    assert.equal(id, "order-abababababababab");
  });
});

test("falls back to timestamp counter when crypto is unavailable", () => {
  withCrypto(undefined, () => {
    const first = createClientId();
    const second = createClientId("prefix");
    assert.match(first, /^[a-z0-9]+-[0-9a-z]+$/);
    assert.match(second, /^prefix-[a-z0-9]+-[0-9a-z]+$/);
    assert.notEqual(first, second);
  });
});
