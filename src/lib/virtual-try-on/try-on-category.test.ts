import test from "node:test";
import assert from "node:assert/strict";
import { resolveTryOnCategory } from "./try-on-category.ts";

test("resolveTryOnCategory keeps an explicit stored category", () => {
  assert.equal(resolveTryOnCategory("DRESSES", "Áo thun"), "DRESSES");
  assert.equal(resolveTryOnCategory("ACCESSORIES", null), "ACCESSORIES");
});

test("resolveTryOnCategory infers from Vietnamese category names", () => {
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Áo thun"), "UPPER_BODY");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Áo khoác"), "UPPER_BODY");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Quần jean"), "LOWER_BODY");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Chân váy"), "LOWER_BODY");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Váy"), "DRESSES");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Đầm"), "DRESSES");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Set đồ"), "DRESSES");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Nón"), "ACCESSORIES");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Phụ kiện"), "ACCESSORIES");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Túi"), "ACCESSORIES");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Giày"), "SHOES");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Đồ lót"), "NOT_SUPPORTED");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Nước hoa"), "NOT_SUPPORTED");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Vớ"), "NOT_SUPPORTED");
});

test("resolveTryOnCategory returns NOT_SUPPORTED when nothing matches", () => {
  assert.equal(resolveTryOnCategory(undefined, null), "NOT_SUPPORTED");
  assert.equal(resolveTryOnCategory("NOT_SUPPORTED", "Khác"), "NOT_SUPPORTED");
});
