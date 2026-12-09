import { describe, test, expect } from "bun:test";
import { createOrderSchema } from "shared";

const valid = {
  customerName: "Budi Santoso",
  customerEmail: "budi@example.com",
  customerPhone: "081234567890",
  shippingAddress: "Jl. Surya Sumantri No. 65, Bandung",
  items: [{ productId: 1, qty: 2 }],
};

function withItem(item: Record<string, unknown>) {
  return { ...valid, items: [item] };
}

describe("createOrderSchema", () => {
  test("payload valid diterima", () => {
    const r = createOrderSchema.safeParse(valid);
    expect(r.success).toBe(true);
  });

  describe("customerEmail", () => {
    for (const email of ["bukan-email", "budi@", "@example.com", "budi example.com", ""]) {
      test(`ditolak: ${JSON.stringify(email)}`, () => {
        expect(createOrderSchema.safeParse({ ...valid, customerEmail: email }).success).toBe(false);
      });
    }
  });

  describe("shippingAddress", () => {
    test("< 10 karakter ditolak", () => {
      expect(createOrderSchema.safeParse({ ...valid, shippingAddress: "Jl. Abc 1" }).success).toBe(false);
    });

    test("tepat 10 karakter diterima", () => {
      expect(createOrderSchema.safeParse({ ...valid, shippingAddress: "1234567890" }).success).toBe(true);
    });

    test("> 500 karakter ditolak", () => {
      expect(
        createOrderSchema.safeParse({ ...valid, shippingAddress: "a".repeat(501) }).success
      ).toBe(false);
    });
  });

  describe("items.qty", () => {
    test("99 diterima", () => {
      expect(createOrderSchema.safeParse(withItem({ productId: 1, qty: 99 })).success).toBe(true);
    });

    test("100 ditolak", () => {
      expect(createOrderSchema.safeParse(withItem({ productId: 1, qty: 100 })).success).toBe(false);
    });

    for (const qty of [0, -1, 1.5]) {
      test(`${qty} ditolak`, () => {
        expect(createOrderSchema.safeParse(withItem({ productId: 1, qty })).success).toBe(false);
      });
    }

    test("string angka ditolak (tidak di-coerce)", () => {
      expect(createOrderSchema.safeParse(withItem({ productId: 1, qty: "2" })).success).toBe(false);
    });
  });

  describe("items.productId", () => {
    for (const productId of [0, -5, 1.5]) {
      test(`${productId} ditolak`, () => {
        expect(createOrderSchema.safeParse(withItem({ productId, qty: 1 })).success).toBe(false);
      });
    }
  });

  describe("items (array)", () => {
    test("kosong ditolak", () => {
      expect(createOrderSchema.safeParse({ ...valid, items: [] }).success).toBe(false);
    });

    test("lebih dari 50 item ditolak", () => {
      const items = Array.from({ length: 51 }, (_, i) => ({ productId: i + 1, qty: 1 }));
      expect(createOrderSchema.safeParse({ ...valid, items }).success).toBe(false);
    });
  });

  describe("field wajib lain", () => {
    test("customerName kosong ditolak", () => {
      expect(createOrderSchema.safeParse({ ...valid, customerName: "" }).success).toBe(false);
    });

    test("customerPhone < 6 karakter ditolak", () => {
      expect(createOrderSchema.safeParse({ ...valid, customerPhone: "12345" }).success).toBe(false);
    });

    for (const key of Object.keys(valid)) {
      test(`${key} hilang ditolak`, () => {
        const { [key as keyof typeof valid]: _omit, ...rest } = valid;
        expect(createOrderSchema.safeParse(rest).success).toBe(false);
      });
    }
  });

  describe("field harga dari client di-strip", () => {
    test("subtotal/shipping/total/status di level order dibuang", () => {
      const r = createOrderSchema.safeParse({
        ...valid,
        subtotal: 1,
        shippingFee: 0,
        total: 1,
        status: "paid",
      });
      expect(r.success).toBe(true);
      if (!r.success) return;
      expect(r.data).not.toHaveProperty("subtotal");
      expect(r.data).not.toHaveProperty("shippingFee");
      expect(r.data).not.toHaveProperty("total");
      expect(r.data).not.toHaveProperty("status");
      expect(r.data).toEqual(valid);
    });

    test("unitPrice/price di level item dibuang", () => {
      const r = createOrderSchema.safeParse(
        withItem({ productId: 1, qty: 2, unitPrice: 1, price: 1, productName: "Palsu" })
      );
      expect(r.success).toBe(true);
      if (!r.success) return;
      expect(r.data.items[0]).toEqual({ productId: 1, qty: 2 });
    });
  });
});
