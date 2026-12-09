import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { envFromProcess } from "../../src/env";

const REQUIRED = {
  ADMIN_PASSWORD: "secret-admin",
  ADMIN_SESSION_SECRET: "test-secret",
  BANK_NAME: "BCA",
  BANK_ACCOUNT_NUMBER: "1234567890",
  BANK_ACCOUNT_HOLDER: "PT Test",
  S3_BUCKET: "maranatha",
  S3_PUBLIC_BASE_URL: "http://localhost:9000/maranatha",
  S3_ACCESS_KEY_ID: "ak",
  S3_SECRET_ACCESS_KEY: "sk",
} as const;

const OPTIONAL = ["SHIPPING_FLAT_FEE", "S3_REGION", "S3_ENDPOINT"] as const;
const ALL_KEYS = [...Object.keys(REQUIRED), ...OPTIONAL];

// Simpan & pulihkan process.env agar test tidak saling bocor (atau merusak test lain)
let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = Object.fromEntries(ALL_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ALL_KEYS) delete process.env[k];
  Object.assign(process.env, REQUIRED);
});

afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("envFromProcess", () => {
  test("env lengkap → objek Env valid dengan default", () => {
    expect(envFromProcess()).toEqual({
      adminPassword: "secret-admin",
      adminSessionSecret: "test-secret",
      shippingFlatFee: 0,
      bankName: "BCA",
      bankAccountNumber: "1234567890",
      bankAccountHolder: "PT Test",
      s3Bucket: "maranatha",
      s3Region: "us-east-1",
      s3Endpoint: undefined,
      s3PublicBaseUrl: "http://localhost:9000/maranatha",
      awsAccessKeyId: "ak",
      awsSecretAccessKey: "sk",
    });
  });

  test("variabel opsional dipakai bila ada", () => {
    process.env.SHIPPING_FLAT_FEE = "15000";
    process.env.S3_REGION = "ap-southeast-1";
    process.env.S3_ENDPOINT = "http://minio:9000";
    const env = envFromProcess();
    expect(env.shippingFlatFee).toBe(15000);
    expect(typeof env.shippingFlatFee).toBe("number");
    expect(env.s3Region).toBe("ap-southeast-1");
    expect(env.s3Endpoint).toBe("http://minio:9000");
  });

  for (const key of Object.keys(REQUIRED)) {
    test(`${key} hilang → throw "env ${key} is required"`, () => {
      delete process.env[key];
      expect(() => envFromProcess()).toThrow(`env ${key} is required`);
    });

    test(`${key} string kosong → dianggap hilang`, () => {
      process.env[key] = "";
      expect(() => envFromProcess()).toThrow(`env ${key} is required`);
    });
  }
});
