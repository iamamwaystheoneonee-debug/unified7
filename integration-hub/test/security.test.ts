import test from "node:test";
import assert from "node:assert/strict";
import { constantTimeBearer, decryptSecret, encryptSecret } from "../src/security.js";

test("AES-256-GCM encrypts and decrypts credentials", () => {
  process.env.HUB_ENCRYPTION_KEY = "0123456789abcdef".repeat(4);
  const encrypted = encryptSecret("provider-token-secret");
  assert.notEqual(encrypted, "provider-token-secret");
  assert.equal(decryptSecret(encrypted), "provider-token-secret");
});

test("AES-256-GCM rejects modified ciphertext", () => {
  process.env.HUB_ENCRYPTION_KEY = "0123456789abcdef".repeat(4);
  const encrypted = encryptSecret("provider-token-secret");
  const parts = encrypted.split(".");
  const last = parts[2] ?? "";
  parts[2] = (last.endsWith("A") ? last.slice(0, -1) + "B" : last.slice(0, -1) + "A");
  assert.throws(() => decryptSecret(parts.join(".")));
});

test("encryption key must be exactly 32 bytes encoded as hex", () => {
  process.env.HUB_ENCRYPTION_KEY = "not-a-valid-key";
  assert.throws(() => encryptSecret("provider-token-secret"), /64 hex characters/);
  process.env.HUB_ENCRYPTION_KEY = "0123456789abcdef".repeat(4);
});

test("bearer comparison accepts only exact credentials", () => {
  assert.equal(constantTimeBearer("Bearer abc123", "abc123"), true);
  assert.equal(constantTimeBearer("Bearer abc124", "abc123"), false);
  assert.equal(constantTimeBearer("abc123", "abc123"), false);
  assert.equal(constantTimeBearer(undefined, "abc123"), false);
});
