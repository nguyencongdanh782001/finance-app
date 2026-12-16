import test from "node:test";
import assert from "node:assert/strict";
import { normalizeEnv } from "./cloudinary.ts";

test("normalizeEnv returns undefined for missing value", () => {
  assert.equal(normalizeEnv(undefined), undefined);
});

test("normalizeEnv trims quotes and commas around the value", () => {
  assert.equal(normalizeEnv("  cloud-name  "), "cloud-name");
  assert.equal(normalizeEnv("'quoted-value'"), "quoted-value");
  assert.equal(normalizeEnv('"quoted-value"'), "quoted-value");
  assert.equal(normalizeEnv(",,leading-commas"), "leading-commas");
  assert.equal(normalizeEnv("trailing-commas,,,"), "trailing-commas");
});

test("normalizeEnv handles empty input", () => {
  assert.equal(normalizeEnv(""), "");
  assert.equal(normalizeEnv(",,"), "");
});
