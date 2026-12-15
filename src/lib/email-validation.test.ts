import test from "node:test";
import assert from "node:assert/strict";
import { isValidEmailAddress } from "./email-validation.ts";

test("accepts a normal email address", () => {
  assert.equal(isValidEmailAddress("khach.hang@example.com"), true);
  assert.equal(isValidEmailAddress("  khach@example.vn  "), true);
});

test("rejects malformed email addresses", () => {
  assert.equal(isValidEmailAddress(""), false);
  assert.equal(isValidEmailAddress("   "), false);
  assert.equal(isValidEmailAddress("no-at-sign"), false);
  assert.equal(isValidEmailAddress("@example.com"), false);
  assert.equal(isValidEmailAddress("a@b@example.com"), false);
  assert.equal(isValidEmailAddress("user@localhost"), false);
  assert.equal(isValidEmailAddress("user@.example.com"), false);
  assert.equal(isValidEmailAddress("user@example."), false);
  assert.equal(isValidEmailAddress("user name@example.com"), false);
});
