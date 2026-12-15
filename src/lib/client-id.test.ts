import test from "node:test";
import assert from "node:assert/strict";
import { createClientId } from "./client-id.ts";

test("generates unique ids with and without prefix", () => {
  const first = createClientId();
  const second = createClientId();
  assert.ok(first.length > 0);
  assert.notEqual(first, second);
  assert.ok(createClientId("variant").startsWith("variant-"));
});
