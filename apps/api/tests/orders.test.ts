import { describe, test, expect, beforeAll, afterAll, afterEach, spyOn } from "bun:test";
import type { Pool } from "mysql2/promise";
import { createPool } from "mysql2/promise";
import { setupTestDb, getTestPool, teardownTestDb, resetToSeed, type Rows } from "./setup";
import { buildApp } from "../src/app";
import { memberToken, MEMBER_COOKIE } from "../src/lib/member-session";
import { adminToken, ADMIN_COOKIE } from "../src/lib/auth";
import * as orderCode from "../src/lib/order-code";
import type { Env } from "../src/env";

let pool: ReturnType<typeof getTestPool>;

beforeAll(async () => {
  await setupTestDb();
  pool = getTestPool();
});

afterAll(async () => {
  await teardownTestDb();
});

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

type ProductRow = { id: number; name: string; price: number; stock: number; is_active: number };

async function getProducts(): Promise<ProductRow[]> {
  const [rows] = await pool.query<Rows<ProductRow>>(
    "SELECT id, name, price, stock, is_active FROM products ORDER BY id"
  );
  return rows;
}

const validCustomer = {
  customerName: "Budi Santoso",
  customerEmail: "budi@example.com",
  customerPhone: "081234567890",
  shippingAddress: "Jl. Melati No. 10, Bandung, Jawa Barat",
};

describe("POST /api/orders", () => {
  test("valid order -> 201, server-computed totals, item snapshots", async () => {
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const a = products[0]!;
    const b = products[2]!;

    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        items: [
          { productId: a.id, qty: 2 },
          { productId: b.id, qty: 1 },
        ],
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { code: string };
    expect(body.code).toMatch(/^ORD-[A-Z0-9]{8}$/);

    // lookup
    const lookup = await app.request(`/api/orders/${body.code}`);
    expect(lookup.status).toBe(200);
    const order = (await lookup.json()) as {
      code: string;
      status: string;
      subtotal: number;
      shippingFee: number;
      total: number;
      items: { productName: string; unitPrice: number; qty: number; lineTotal: number }[];
      payment: { bankName: string; accountNumber: string; accountHolder: string };
      customerEmail?: string;
      customerPhone?: string;
    };
    const expectedSubtotal = a.price * 2 + b.price * 1;
    expect(order.subtotal).toBe(expectedSubtotal);
    expect(order.shippingFee).toBe(env.shippingFlatFee);
    expect(order.total).toBe(expectedSubtotal + env.shippingFlatFee);
    expect(order.status).toBe("pending");
    expect(order.items).toEqual([
      { productName: a.name, unitPrice: a.price, qty: 2, lineTotal: a.price * 2 },
      { productName: b.name, unitPrice: b.price, qty: 1, lineTotal: b.price * 1 },
    ]);
    expect(order.payment).toEqual({
      bankName: env.bankName,
      accountNumber: env.bankAccountNumber,
      accountHolder: env.bankAccountHolder,
    });
    // data sensitif tidak bocor di endpoint publik
    expect(order.customerEmail).toBeUndefined();
    expect(order.customerPhone).toBeUndefined();
  });

  test("member session links order to member", async () => {
    const demoId = await resetToSeed();
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `${MEMBER_COOKIE}=${memberToken(env.adminSessionSecret, demoId)}`,
      },
      body: JSON.stringify({
        ...validCustomer,
        items: [{ productId: products[0]!.id, qty: 1 }],
      }),
    });
    expect(res.status).toBe(201);
    const [rows] = await pool.query<Rows<{ member_id: number | null }>>(
      "SELECT member_id FROM orders ORDER BY id DESC LIMIT 1"
    );
    expect(rows[0]!.member_id).toBe(demoId);
  });

  test("unknown product -> 400 PRODUCT_UNAVAILABLE", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        items: [{ productId: 9999, qty: 1 }],
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("PRODUCT_UNAVAILABLE");
  });

  test("inactive product -> 400 PRODUCT_UNAVAILABLE", async () => {
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const p = products[0]!;
    await pool.query("UPDATE products SET is_active = 0 WHERE id = ?", [p.id]);
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        items: [{ productId: p.id, qty: 1 }],
      }),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("PRODUCT_UNAVAILABLE");
    await pool.query("UPDATE products SET is_active = 1 WHERE id = ?", [p.id]);
  });

  test("qty exceeds stock -> 409 OUT_OF_STOCK with available list", async () => {
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const p = products[0]!;
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        items: [{ productId: p.id, qty: p.stock + 10 }],
      }),
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string; items: { productId: number; available: number }[] };
    expect(body.error).toBe("OUT_OF_STOCK");
    expect(body.items).toEqual([{ productId: p.id, available: p.stock }]);
  });

  test("invalid body -> 400 VALIDATION (price fields stripped)", async () => {
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        customerName: "",
        items: [{ productId: products[0]!.id, qty: 1, unitPrice: 1 }],
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("VALIDATION");
  });

  test("unknown code -> 404", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/orders/ORD-UNKNOWNX");
    expect(res.status).toBe(404);
  });
});

// --- helper untuk test tambahan di bawah ---

function postOrder(app: ReturnType<typeof buildApp>, body: unknown, headers: Record<string, string> = {}) {
  return app.request("/api/orders", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

async function memberIdOfOrder(code: string): Promise<number | null> {
  const [rows] = await pool.query<Rows<{ member_id: number | null }>>(
    "SELECT member_id FROM orders WHERE code = ?",
    [code]
  );
  return rows[0]!.member_id;
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describe("POST /api/orders — kode order tabrakan (ER_DUP_ENTRY)", () => {
  afterEach(async () => {
    // spy dipulihkan oleh mockRestore di tiap test; bersihkan order yang dibuat
    await resetToSeed();
  });

  test("kode pertama sudah dipakai → retry dengan kode baru → 201", async () => {
    await resetToSeed();
    const app = buildApp({ pool, env });
    const products = await getProducts();

    // tanam order dengan kode yang akan "ditabrak"
    await pool.query(
      "INSERT INTO orders (code, customer_name, customer_email, customer_phone, shipping_address, subtotal, shipping_fee, total, status) VALUES ('ORD-AAAAAAAA', 'X', 'x@x.co', '081234', 'Jl Test 12345', 1, 0, 1, 'pending')"
    );

    const spy = spyOn(orderCode, "generateOrderCode")
      .mockReturnValueOnce("ORD-AAAAAAAA") // tabrakan
      .mockReturnValueOnce("ORD-BBBBBBBB"); // berhasil
    try {
      const res = await postOrder(app, {
        ...validCustomer,
        items: [{ productId: products[0]!.id, qty: 1 }],
      });
      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({ code: "ORD-BBBBBBBB" });
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      spy.mockRestore();
    }

    // order lama tidak tertimpa; order baru lengkap dengan item-nya
    const [rows] = await pool.query<Rows<{ code: string; customer_name: string; items: number }>>(
      "SELECT o.code, o.customer_name, (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) AS items FROM orders o ORDER BY o.code"
    );
    expect(rows.map((r) => [r.code, r.customer_name, Number(r.items)])).toEqual([
      ["ORD-AAAAAAAA", "X", 0],
      ["ORD-BBBBBBBB", validCustomer.customerName, 1],
    ]);
  });

  test("tabrakan 3x berturut-turut → menyerah (500), tidak ada order baru", async () => {
    await resetToSeed();
    const app = buildApp({ pool, env });
    const products = await getProducts();
    await pool.query(
      "INSERT INTO orders (code, customer_name, customer_email, customer_phone, shipping_address, subtotal, shipping_fee, total, status) VALUES ('ORD-AAAAAAAA', 'X', 'x@x.co', '081234', 'Jl Test 12345', 1, 0, 1, 'pending')"
    );

    const spy = spyOn(orderCode, "generateOrderCode").mockReturnValue("ORD-AAAAAAAA");
    try {
      const res = await postOrder(app, {
        ...validCustomer,
        items: [{ productId: products[0]!.id, qty: 1 }],
      });
      expect(res.status).toBe(500);
      expect(spy).toHaveBeenCalledTimes(3);
    } finally {
      spy.mockRestore();
    }

    const [[count]] = await pool.query<Rows<{ c: number }>>("SELECT COUNT(*) AS c FROM orders");
    expect(Number(count!.c)).toBe(1);
  });
});

describe("POST /api/orders — memberId", () => {
  test("order guest (tanpa cookie) → member_id NULL", async () => {
    await resetToSeed();
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const res = await postOrder(app, {
      ...validCustomer,
      items: [{ productId: products[0]!.id, qty: 1 }],
    });
    expect(res.status).toBe(201);
    const { code } = (await res.json()) as { code: string };
    expect(await memberIdOfOrder(code)).toBeNull();
  });

  test("cookie member tidak valid → diperlakukan sebagai guest (member_id NULL)", async () => {
    await resetToSeed();
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const res = await postOrder(
      app,
      { ...validCustomer, items: [{ productId: products[0]!.id, qty: 1 }] },
      { cookie: `${MEMBER_COOKIE}=${memberToken("secret-lain", 1)}` }
    );
    expect(res.status).toBe(201);
    const { code } = (await res.json()) as { code: string };
    expect(await memberIdOfOrder(code)).toBeNull();
  });

  test("order member login → member_id = id member (dicek per kode order)", async () => {
    const demoId = await resetToSeed();
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const res = await postOrder(
      app,
      { ...validCustomer, items: [{ productId: products[0]!.id, qty: 1 }] },
      { cookie: `${MEMBER_COOKIE}=${memberToken(env.adminSessionSecret, demoId)}` }
    );
    expect(res.status).toBe(201);
    const { code } = (await res.json()) as { code: string };
    expect(await memberIdOfOrder(code)).toBe(demoId);
  });
});

describe("POST /api/orders — batas validasi", () => {
  test("qty 99 diterima (201)", async () => {
    await resetToSeed();
    const app = buildApp({ pool, env });
    const p = (await getProducts())[0]!;
    await pool.query("UPDATE products SET stock = 200 WHERE id = ?", [p.id]); // pastikan stok cukup
    const res = await postOrder(app, { ...validCustomer, items: [{ productId: p.id, qty: 99 }] });
    expect(res.status).toBe(201);
    await resetToSeed();
  });

  test("qty 100 ditolak → 400 VALIDATION (sebelum cek stok)", async () => {
    const app = buildApp({ pool, env });
    const p = (await getProducts())[0]!;
    const res = await postOrder(app, { ...validCustomer, items: [{ productId: p.id, qty: 100 }] });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "VALIDATION" });
  });

  test("qty 0 ditolak → 400 VALIDATION", async () => {
    const app = buildApp({ pool, env });
    const p = (await getProducts())[0]!;
    const res = await postOrder(app, { ...validCustomer, items: [{ productId: p.id, qty: 0 }] });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "VALIDATION" });
  });

  for (const productId of [0, -1]) {
    test(`productId ${productId} → 400 VALIDATION`, async () => {
      const app = buildApp({ pool, env });
      const res = await postOrder(app, { ...validCustomer, items: [{ productId, qty: 1 }] });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "VALIDATION" });
    });
  }

  test("body bukan JSON → 400 VALIDATION", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bukan json",
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "VALIDATION" });
  });

  test("validasi gagal tidak membuat order apa pun", async () => {
    await resetToSeed();
    const app = buildApp({ pool, env });
    const p = (await getProducts())[0]!;
    await postOrder(app, { ...validCustomer, items: [{ productId: p.id, qty: 100 }] });
    const [[count]] = await pool.query<Rows<{ c: number }>>("SELECT COUNT(*) AS c FROM orders");
    expect(Number(count!.c)).toBe(0);
  });
});

describe("tanggal createdAt/paidAt berupa ISO string", () => {
  const adminCookie = `${ADMIN_COOKIE}=${adminToken(env.adminSessionSecret)}`;

  test("pending: createdAt ISO, paidAt null; setelah approve: paidAt ISO (publik & admin)", async () => {
    await resetToSeed();
    const app = buildApp({ pool, env });
    const p = (await getProducts())[0]!;
    const res = await postOrder(app, { ...validCustomer, items: [{ productId: p.id, qty: 1 }] });
    const { code } = (await res.json()) as { code: string };

    type Dated = { createdAt: string; paidAt: string | null };

    // publik, status pending
    const pending = (await (await app.request(`/api/orders/${code}`)).json()) as Dated;
    expect(pending.createdAt).toMatch(ISO_RE);
    expect(new Date(pending.createdAt).toISOString()).toBe(pending.createdAt);
    expect(pending.paidAt).toBeNull();

    // approve lewat admin
    const [[row]] = await pool.query<Rows<{ id: number }>>("SELECT id FROM orders WHERE code = ?", [code]);
    const approve = await app.request(`/api/admin/orders/${row!.id}/approve`, {
      method: "POST",
      headers: { cookie: adminCookie },
    });
    expect(approve.status).toBe(200);

    // publik, status paid
    const paid = (await (await app.request(`/api/orders/${code}`)).json()) as Dated & { status: string };
    expect(paid.status).toBe("paid");
    expect(paid.createdAt).toBe(pending.createdAt);
    expect(paid.paidAt).toMatch(ISO_RE);
    expect(Date.parse(paid.paidAt!)).toBeGreaterThanOrEqual(Date.parse(paid.createdAt) - 1000);

    // admin detail
    const detail = (await (
      await app.request(`/api/admin/orders/${row!.id}`, { headers: { cookie: adminCookie } })
    ).json()) as Dated;
    expect(detail.createdAt).toBe(paid.createdAt);
    expect(detail.paidAt).toBe(paid.paidAt);

    // admin list
    const list = (await (
      await app.request("/api/admin/orders", { headers: { cookie: adminCookie } })
    ).json()) as { items: (Dated & { code: string })[] };
    const inList = list.items.find((o) => o.code === code)!;
    expect(inList.createdAt).toMatch(ISO_RE);
    expect(inList.paidAt).toBe(paid.paidAt);
  });
});
