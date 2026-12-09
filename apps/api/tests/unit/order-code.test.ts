import { describe, test, expect } from "bun:test";
import { generateOrderCode } from "../../src/lib/order-code";

// Alphabet tanpa I, O, 0, 1 (mudah tertukar saat dibaca/diketik)
const ORDER_CODE_RE = /^ORD-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;
const SAMPLES = 2000;

describe("generateOrderCode", () => {
  test("berformat ORD- + 8 karakter", () => {
    const code = generateOrderCode();
    expect(code).toStartWith("ORD-");
    expect(code).toHaveLength(12);
    expect(code).toMatch(ORDER_CODE_RE);
  });

  test("banyak sampel selalu cocok dengan alphabet yang diizinkan", () => {
    for (let i = 0; i < SAMPLES; i++) {
      expect(generateOrderCode()).toMatch(ORDER_CODE_RE);
    }
  });

  test("tidak pernah memuat I, O, 0, atau 1", () => {
    for (let i = 0; i < SAMPLES; i++) {
      const body = generateOrderCode().slice(4);
      expect(body).not.toMatch(/[IO01]/);
    }
  });

  test("hanya huruf kapital dan angka (tanpa huruf kecil/simbol)", () => {
    for (let i = 0; i < 200; i++) {
      expect(generateOrderCode().slice(4)).toMatch(/^[A-Z0-9]+$/);
    }
  });

  test("acak: sampel besar praktis unik", () => {
    const codes = new Set<string>();
    for (let i = 0; i < SAMPLES; i++) codes.add(generateOrderCode());
    // 32^8 ≈ 1.1e12 kombinasi; tabrakan di 2000 sampel praktis mustahil
    expect(codes.size).toBe(SAMPLES);
  });

  test("seluruh alphabet bisa muncul (distribusi tidak terpotong)", () => {
    const seen = new Set<string>();
    for (let i = 0; i < SAMPLES; i++) {
      for (const ch of generateOrderCode().slice(4)) seen.add(ch);
    }
    expect(seen.size).toBe(32);
  });
});
