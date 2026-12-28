import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { encryptSecret, decryptSecret, verifyMetaSignature } from "@/lib/crypto";

describe("token encryption", () => {
  it("round-trips a secret and does not store it in plain text", () => {
    const enc = encryptSecret("EAAG-secret-token");
    expect(enc.startsWith("v1:")).toBe(true);
    expect(enc).not.toContain("EAAG");
    expect(decryptSecret(enc)).toBe("EAAG-secret-token");
  });

  it("throws when the ciphertext is tampered with", () => {
    const [v, iv, tag, ct] = encryptSecret("abc").split(":");
    const flipped = Buffer.from(ct, "base64");
    flipped[0] ^= 1;
    expect(() => decryptSecret([v, iv, tag, flipped.toString("base64")].join(":"))).toThrow();
  });
});

describe("meta signature", () => {
  const body = '{"object":"whatsapp_business_account"}';
  const sig = (secret: string) => "sha256=" + createHmac("sha256", secret).update(body).digest("hex");

  it("accepts a valid signature", () => {
    expect(verifyMetaSignature(body, sig("s3cret"), "s3cret")).toBe(true);
  });
  it("rejects a signature made with another secret", () => {
    expect(verifyMetaSignature(body, sig("other"), "s3cret")).toBe(false);
  });
  it("rejects missing or malformed headers", () => {
    expect(verifyMetaSignature(body, null, "s3cret")).toBe(false);
    expect(verifyMetaSignature(body, "md5=abc", "s3cret")).toBe(false);
    expect(verifyMetaSignature(body, "sha256=zz", "s3cret")).toBe(false);
  });
});
