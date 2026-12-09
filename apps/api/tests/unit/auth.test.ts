import { describe, test, expect } from "bun:test";
import { Hono } from "hono";
import {
  ADMIN_COOKIE,
  adminToken,
  adminPasswordMatches,
  requireAdmin,
} from "../../src/lib/auth";
import type { Env } from "../../src/env";

const env: Env = {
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

describe("adminToken", () => {
  test("stabil untuk secret yang sama", () => {
    expect(adminToken("abc")).toBe(adminToken("abc"));
  });

  test("berbeda untuk secret yang berbeda", () => {
    expect(adminToken("abc")).not.toBe(adminToken("abd"));
  });

  test("berbentuk base64url (tanpa +, /, =) sepanjang 43 karakter (SHA-256)", () => {
    const token = adminToken("test-secret");
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test("tidak membocorkan secret di dalam token", () => {
    expect(adminToken("super-rahasia")).not.toContain("super-rahasia");
  });
});

describe("adminPasswordMatches", () => {
  test("true untuk password yang persis sama", () => {
    expect(adminPasswordMatches("secret-admin", "secret-admin")).toBe(true);
  });

  test("false untuk password salah dengan panjang sama", () => {
    expect(adminPasswordMatches("secret-admiN", "secret-admin")).toBe(false);
  });

  test("false (tidak throw) saat panjang berbeda", () => {
    expect(() => adminPasswordMatches("short", "secret-admin")).not.toThrow();
    expect(adminPasswordMatches("short", "secret-admin")).toBe(false);
    expect(adminPasswordMatches("secret-admin-plus", "secret-admin")).toBe(false);
  });

  test("false untuk input kosong", () => {
    expect(adminPasswordMatches("", "secret-admin")).toBe(false);
  });

  test("case-sensitive", () => {
    expect(adminPasswordMatches("SECRET-ADMIN", "secret-admin")).toBe(false);
  });

  test("membandingkan byte UTF-8, bukan jumlah karakter", () => {
    // "é" = 2 byte; panjang string sama tetapi panjang byte berbeda → false, tidak throw
    expect(adminPasswordMatches("é", "e")).toBe(false);
    expect(adminPasswordMatches("kata-sandi-é", "kata-sandi-é")).toBe(true);
  });
});

describe("requireAdmin (middleware, in-process tanpa DB)", () => {
  const app = new Hono();
  app.use("/secret", requireAdmin(env));
  app.get("/secret", (c) => c.json({ ok: true }));

  test("tanpa cookie → 401 UNAUTHORIZED", async () => {
    const res = await app.request("/secret");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "UNAUTHORIZED" });
  });

  test("cookie dari secret lain → 401 UNAUTHORIZED", async () => {
    const res = await app.request("/secret", {
      headers: { Cookie: `${ADMIN_COOKIE}=${adminToken("secret-lain")}` },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "UNAUTHORIZED" });
  });

  test("cookie valid → lolos ke handler", async () => {
    const res = await app.request("/secret", {
      headers: { Cookie: `${ADMIN_COOKIE}=${adminToken(env.adminSessionSecret)}` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
