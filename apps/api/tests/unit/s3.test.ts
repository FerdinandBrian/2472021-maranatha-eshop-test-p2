import { describe, test, expect } from "bun:test";
import { createS3Presigner } from "../../src/lib/s3";
import type { Env } from "../../src/env";

// Presigned POST hanya menandatangani policy secara lokal (HMAC) — tidak ada request jaringan,
// jadi kredensial palsu cukup.
const baseEnv: Env = {
  adminPassword: "secret-admin",
  adminSessionSecret: "test-secret",
  shippingFlatFee: 15000,
  bankName: "BCA",
  bankAccountNumber: "1234567890",
  bankAccountHolder: "PT Test",
  s3Bucket: "maranatha",
  s3Region: "us-east-1",
  s3PublicBaseUrl: "http://localhost:9000/maranatha",
  awsAccessKeyId: "test",
  awsSecretAccessKey: "test",
};

const minioEnv: Env = { ...baseEnv, s3Endpoint: "http://minio:9000" };

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

function decodePolicy(fields: Record<string, string>) {
  const raw = fields.Policy ?? fields.policy;
  expect(raw).toBeDefined();
  return JSON.parse(Buffer.from(raw!, "base64").toString("utf8")) as {
    expiration: string;
    conditions: unknown[];
  };
}

describe("createS3Presigner — validasi content-type", () => {
  const presigner = createS3Presigner(minioEnv);

  for (const contentType of ["text/plain", "application/pdf", "image/gif", "image/svg+xml", "", "IMAGE/PNG"]) {
    test(`tolak ${JSON.stringify(contentType)} → INVALID_CONTENT_TYPE`, async () => {
      await expect(
        presigner.createPresignedUpload({ filename: "x.bin", contentType })
      ).rejects.toThrow("INVALID_CONTENT_TYPE");
    });
  }

  for (const contentType of ["image/jpeg", "image/png", "image/webp"]) {
    test(`terima ${contentType}`, async () => {
      const out = await presigner.createPresignedUpload({ filename: "a.img", contentType });
      expect(out.fields["Content-Type"]).toBe(contentType);
    });
  }
});

describe("createS3Presigner — key & URL", () => {
  test("key berbentuk products/<uuid>-<nama file>", async () => {
    const out = await createS3Presigner(minioEnv).createPresignedUpload({
      filename: "kopi.png",
      contentType: "image/png",
    });
    expect(out.fields.key).toMatch(new RegExp(`^products/${UUID}-kopi\\.png$`));
  });

  test("publicUrl = S3_PUBLIC_BASE_URL + '/' + key", async () => {
    const out = await createS3Presigner(minioEnv).createPresignedUpload({
      filename: "kopi.png",
      contentType: "image/png",
    });
    expect(out.publicUrl).toBe(`${minioEnv.s3PublicBaseUrl}/${out.fields.key}`);
  });

  test("setiap upload mendapat key unik", async () => {
    const p = createS3Presigner(minioEnv);
    const a = await p.createPresignedUpload({ filename: "a.png", contentType: "image/png" });
    const b = await p.createPresignedUpload({ filename: "a.png", contentType: "image/png" });
    expect(a.fields.key).not.toBe(b.fields.key);
  });

  test("dengan S3_ENDPOINT (MinIO) → path-style URL ke endpoint", async () => {
    const out = await createS3Presigner(minioEnv).createPresignedUpload({
      filename: "a.png",
      contentType: "image/png",
    });
    expect(out.uploadUrl).toBe("http://minio:9000/maranatha");
  });

  test("tanpa S3_ENDPOINT (AWS) → virtual-hosted URL bucket", async () => {
    const out = await createS3Presigner(baseEnv).createPresignedUpload({
      filename: "a.png",
      contentType: "image/png",
    });
    expect(out.uploadUrl).toContain("maranatha.s3");
    expect(out.uploadUrl).toContain("amazonaws.com");
  });
});

describe("createS3Presigner — policy", () => {
  test("membatasi ukuran 1 byte s/d 5 MB dan mengunci content-type", async () => {
    const out = await createS3Presigner(minioEnv).createPresignedUpload({
      filename: "a.webp",
      contentType: "image/webp",
    });
    const policy = decodePolicy(out.fields);
    expect(policy.conditions).toContainEqual(["content-length-range", 1, 5 * 1024 * 1024]);
    expect(policy.conditions).toContainEqual({ "Content-Type": "image/webp" });
    expect(policy.conditions).toContainEqual({ bucket: "maranatha" });
  });

  test("kedaluwarsa ±600 detik", async () => {
    const before = Date.now();
    const out = await createS3Presigner(minioEnv).createPresignedUpload({
      filename: "a.jpg",
      contentType: "image/jpeg",
    });
    const expiresInSec = (Date.parse(decodePolicy(out.fields).expiration) - before) / 1000;
    expect(expiresInSec).toBeGreaterThan(590);
    expect(expiresInSec).toBeLessThanOrEqual(601);
  });
});
