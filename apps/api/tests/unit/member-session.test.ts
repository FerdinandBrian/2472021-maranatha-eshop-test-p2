import { describe, test, expect } from "bun:test";
import { Hono } from "hono";
import {
  MEMBER_COOKIE,
  memberToken,
  memberIdFromCookie,
} from "../../src/lib/member-session";
import { adminToken } from "../../src/lib/auth";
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

// memberIdFromCookie butuh Context Hono → bungkus di app kecil, panggil via app.request (tanpa jaringan)
const app = new Hono();
app.get("/whoami", (c) => c.json({ id: memberIdFromCookie(c, env) }));

async function whoami(cookie?: string): Promise<number | null> {
  const res = await app.request("/whoami", cookie ? { headers: { Cookie: cookie } } : {});
  const body = (await res.json()) as { id: number | null };
  return body.id;
}

describe("memberToken", () => {
  test("konsisten untuk secret + id yang sama", () => {
    expect(memberToken("s", 7)).toBe(memberToken("s", 7));
  });

  test("berbeda untuk id berbeda", () => {
    expect(memberToken("s", 1)).not.toBe(memberToken("s", 2));
  });

  test("berbeda untuk secret berbeda", () => {
    expect(memberToken("s1", 1)).not.toBe(memberToken("s2", 1));
  });

  test("berbentuk base64url", () => {
    expect(memberToken("s", 1)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test("tidak sama dengan token admin untuk secret yang sama", () => {
    expect(memberToken(env.adminSessionSecret, 1)).not.toBe(adminToken(env.adminSessionSecret));
  });
});

describe("memberIdFromCookie", () => {
  test("mengembalikan id yang benar untuk cookie valid", async () => {
    expect(await whoami(`${MEMBER_COOKIE}=${memberToken(env.adminSessionSecret, 1)}`)).toBe(1);
    expect(await whoami(`${MEMBER_COOKIE}=${memberToken(env.adminSessionSecret, 42)}`)).toBe(42);
  });

  test("batas atas 10000 masih dikenali", async () => {
    expect(await whoami(`${MEMBER_COOKIE}=${memberToken(env.adminSessionSecret, 10000)}`)).toBe(10000);
  });

  test("id di atas 10000 → null (batas brute-force)", async () => {
    expect(await whoami(`${MEMBER_COOKIE}=${memberToken(env.adminSessionSecret, 10001)}`)).toBeNull();
  });

  test("tanpa cookie → null", async () => {
    expect(await whoami()).toBeNull();
  });

  test("cookie sampah → null", async () => {
    expect(await whoami(`${MEMBER_COOKIE}=bukan-token-valid`)).toBeNull();
  });

  test("token dari secret lain → null", async () => {
    expect(await whoami(`${MEMBER_COOKIE}=${memberToken("secret-lain", 5)}`)).toBeNull();
  });

  test("token admin di cookie member → null", async () => {
    expect(await whoami(`${MEMBER_COOKIE}=${adminToken(env.adminSessionSecret)}`)).toBeNull();
  });

  test("token valid di nama cookie lain → null", async () => {
    expect(await whoami(`other_cookie=${memberToken(env.adminSessionSecret, 3)}`)).toBeNull();
  });
});
