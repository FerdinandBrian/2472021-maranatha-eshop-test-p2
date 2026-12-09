# Panduan Testing — Maranatha

Dokumen ini cukup untuk **menjalankan** dan **menambah** test tanpa perlu bertanya. Semua perintah di sini sudah dicoba dan berjalan.

Proyek ini mengikuti **piramida testing**:

```
        /\        E2E          — Playwright, alur utama lewat browser (13 test)
       /  \       Integration  — API + MySQL sungguhan (61 test)
      /____\      Unit         — fungsi murni, tanpa DB/jaringan (97 test)
```

| Jenis | Framework | Lokasi | Waktu kira-kira |
|---|---|---|---|
| Unit | `bun:test` | `apps/api/tests/unit/*.test.ts` | < 1 detik |
| Integration | `bun:test` | `apps/api/tests/*.test.ts` | ± 5–10 detik |
| E2E | Playwright | `apps/web/e2e/*.spec.ts` | ± 20 detik (+ start server) |

---

## 1. Peta Test

### Unit — `apps/api/tests/unit/` (tanpa DB, tanpa jaringan)

| File | Yang diuji | Modul |
|---|---|---|
| `order-code.test.ts` | Format `ORD-` + 8 karakter, alphabet tanpa `I/O/0/1`, keacakan (2000 sampel) | `src/lib/order-code.ts` |
| `auth.test.ts` | `adminToken` stabil/beda per secret, `adminPasswordMatches` (termasuk beda panjang & UTF-8), middleware `requireAdmin` | `src/lib/auth.ts` |
| `member-session.test.ts` | `memberToken` konsisten, `memberIdFromCookie` → id / `null` (cookie salah, secret lain, id > 10000) | `src/lib/member-session.ts` |
| `s3.test.ts` | Tolak content-type selain jpeg/png/webp (`INVALID_CONTENT_TYPE`), key `products/<uuid>-<nama>`, URL MinIO vs AWS, policy 5 MB & 600 detik | `src/lib/s3.ts` |
| `env.test.ts` | Env lengkap → objek `Env`; variabel wajib hilang/kosong → `env <KEY> is required` | `src/env.ts` |
| `shared-schemas.test.ts` | `createOrderSchema`: email, qty 1–99, alamat ≥ 10 karakter, `productId` positif, field harga dari client dibuang | `packages/shared` |

### Integration — `apps/api/tests/` (butuh MySQL `:3308`)

| File | Yang diuji |
|---|---|
| `db.test.ts` | Migrasi + seed (8 produk, member demo), seed idempoten, `orders.code` unik |
| `products.test.ts` | `GET /api/products` hanya produk aktif, detail, 404 untuk id tak dikenal/nonaktif, `/health` |
| `orders.test.ts` | Buat order (total dihitung server, snapshot item), `PRODUCT_UNAVAILABLE`, `OUT_OF_STOCK`, `VALIDATION` (qty 99 vs 100, `productId` ≤ 0, body bukan JSON), retry saat kode order tabrakan, `memberId` member vs guest, tanggal ISO |
| `admin-auth.test.ts` | Login admin (cookie HttpOnly + SameSite), `WRONG_PASSWORD`, endpoint terlindungi, logout |
| `admin-orders.test.ts` | Approve (stok berkurang, `paidAt` terisi), approve kedua → `INVALID_STATE`, stok kurang → `OUT_OF_STOCK`, cancel, list + filter status |
| `admin-products.test.ts` | CRUD produk, update/arsip tampil benar di publik, validasi patch, presign upload |
| `member-auth.test.ts` | Register (+ auto-login), login, `/me`, logout |

File pendukung: `tests/setup.ts` (koneksi DB, `resetToSeed`, tipe `Rows<T>`).

### E2E — `apps/web/e2e/` (butuh MySQL `:3306` + API + web)

| File | Skenario |
|---|---|
| `storefront.spec.ts` | Home & `/products` menampilkan kartu produk **dengan JavaScript dimatikan** (bukti SSR), klik kartu → detail, produk tak dikenal → 404 |
| `cart.spec.ts` | Tambah ke cart → badge bertambah → reload, qty tetap (localStorage) → hapus |
| `checkout.spec.ts` | Checkout → `/order/ORD-…` → status "Menunggu Pembayaran" + instruksi transfer; checkout cart kosong |
| `admin.spec.ts` | Password salah; login → approve → order "Sudah Dibayar"; cancel → "Dibatalkan" |
| `member.spec.ts` | Register → logout → login → reload (sesi bertahan) → logout; password salah; email sudah dipakai |

File pendukung: `e2e/helpers.ts`.

---

## 2. Cara Menjalankan

### Prasyarat

```bash
bun install                          # sekali, dari root repo
docker compose up -d mysql-test      # DB test di port 3308 (untuk integration)
docker compose up -d mysql           # DB dev di port 3306 (untuk E2E)
```

### Unit + integration (API)

> **Selalu jalankan dari `apps/api`.** Migrasi dicari di `./drizzle` relatif terhadap folder tempat perintah dijalankan (lihat [Pemecahan Masalah](#6-pemecahan-masalah)).

```bash
cd apps/api

bun test                             # semua: unit + integration
bun test tests/unit                  # hanya unit (tidak butuh Docker)
bun test order-code                  # filter berdasarkan nama file
bun test tests/unit -t "adminPasswordMatches"   # filter berdasarkan nama test/describe
```

**Koneksi DB test** di-hardcode di `apps/api/tests/setup.ts`:

```
mysql://root:root@localhost:3308/maranatha_test
```

Variabel `DATABASE_URL_TEST` di `.env.example` **tidak dibaca** oleh test. Kalau mau DB lain, ubah `TEST_URL` di `setup.ts`. Test tidak butuh file `.env` karena setiap file test membuat objek `env` sendiri.

### E2E (web)

E2E memakai **DB dev** (`:3306`, database `maranatha`), bukan DB test. Pastikan sudah dimigrasi dan di-seed:

```bash
bun run db:migrate && bun run db:seed      # Linux/macOS/Git Bash
```

Di Windows (PowerShell/cmd), script di atas gagal karena sintaks `${DATABASE_URL:-...}` tidak dikenali. Jalankan langsung:

```bash
cd apps/api
DATABASE_URL=mysql://root:root@localhost:3306/maranatha bun run src/db/migrate.ts   # Git Bash
DATABASE_URL=mysql://root:root@localhost:3306/maranatha bun run src/seed.ts
```

Lalu:

```bash
cd apps/web
bunx playwright install chromium     # sekali saja: unduh browser
bunx playwright test                 # atau: bun run test:e2e
bunx playwright test cart            # satu file
bunx playwright test --headed        # lihat browser-nya
bunx playwright test --ui            # mode interaktif untuk debugging
bunx playwright show-report          # buka laporan HTML (dibuat saat CI=true)
```

Kamu **tidak perlu** menyalakan API/web sendiri. `playwright.config.ts` punya `webServer` yang menyalakan:

1. API (`:8787`) dengan `bun --env-file=../../.env run src/index.ts`. Kalau `.env` tidak ada (misalnya di CI), env diambil dari environment shell.
2. Web (`:5173`) dengan `bun run dev`.

Kalau server sudah jalan di port tersebut, Playwright memakainya ulang (kecuali di CI). Password admin dibaca dari `ADMIN_PASSWORD` di `.env`, default `admin123`.

> E2E menambah data ke DB dev: order baru, member `e2e-<timestamp>@example.com`, dan stok berkurang saat approve. Kalau stok produk habis setelah banyak run, reset DB dev (`docker compose down -v` lalu migrate + seed ulang).

### Typecheck

```bash
bun run typecheck                    # tsc --noEmit untuk apps/api (src + tests)
bun run --filter web check           # svelte-check untuk apps/web
```

### CI

`.github/workflows/ci.yml` menjalankan semua langkah di atas pada setiap push ke `main` dan setiap pull request:

| Job | Langkah |
|---|---|
| `api` | typecheck → unit → integration (service MySQL `:3308`) |
| `web` | svelte-check |
| `e2e` | migrate + seed (service MySQL `:3306`) → Playwright; report & trace di-upload sebagai artifact kalau gagal |
| `docker` | hanya push ke `main` & semua job hijau: build + push image ke GHCR |

---

## 3. Cara Menulis Test Baru

### Unit test

Untuk kode yang **tidak butuh database**. Aturannya:

- Satu file per modul: `apps/api/tests/unit/<modul>.test.ts`.
- Jangan impor `src/index.ts`, karena file itu butuh env dan membuka koneksi DB.
- Jangan menyentuh DB atau jaringan.

```ts
import { describe, test, expect } from "bun:test";
import { generateOrderCode } from "../../src/lib/order-code";

describe("generateOrderCode", () => {
  test("berformat ORD- + 8 karakter", () => {
    expect(generateOrderCode()).toMatch(/^ORD-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
  });
});
```

Kalau fungsi butuh `Context` Hono (contoh: `memberIdFromCookie`), bungkus dalam app Hono kecil lalu panggil dengan `app.request(...)`. Ini tetap in-process, tanpa jaringan. Contohnya ada di `tests/unit/member-session.test.ts`.

Kalau test mengubah `process.env`, simpan dan pulihkan nilainya di `beforeEach`/`afterEach`. Contohnya ada di `tests/unit/env.test.ts`.

### Integration test

**Pakai pola yang sudah ada. Jangan membuat pola kedua.** Kerangka dari `tests/admin-auth.test.ts`:

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { setupTestDb, getTestPool, teardownTestDb, resetToSeed, type Rows } from "./setup";
import { buildApp } from "../src/app";
import { adminToken, ADMIN_COOKIE } from "../src/lib/auth";
import type { Env } from "../src/env";

let pool: ReturnType<typeof getTestPool>;

beforeAll(async () => {
  await setupTestDb();          // migrasi + seed + buka pool
  pool = getTestPool();
});

afterAll(async () => {
  await teardownTestDb();       // tutup pool
});

// env dibuat literal di tiap file test — bukan dari .env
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

describe("admin auth", () => {
  test("wrong password -> 401 without cookie", async () => {
    const app = buildApp({ pool, env });            // app in-process, tanpa port
    const res = await app.request("/api/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "wrong" }),
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "WRONG_PASSWORD" });
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  test("protected endpoint 200 with valid cookie", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/me", {
      // token dipalsukan langsung — tidak perlu login dulu
      headers: { cookie: `${ADMIN_COOKIE}=${adminToken(env.adminSessionSecret)}` },
    });
    expect(res.status).toBe(200);
  });
});
```

Poin penting:

- **`buildApp({ pool, env })`**: `uploads` opsional. Default-nya presigner S3 dari `env`, yang tidak menghubungi jaringan. Kirim `uploads` sendiri hanya kalau ingin mock.
- **Memalsukan login** (forging token):
  - Admin: `` cookie: `${ADMIN_COOKIE}=${adminToken(env.adminSessionSecret)}` ``
  - Member: `` cookie: `${MEMBER_COOKIE}=${memberToken(env.adminSessionSecret, memberId)}` `` (impor dari `../src/lib/member-session`).
  - Member demo: `const demoId = await resetToSeed();` mengembalikan id `demo@maranatha.dev`.
- **Isolasi data**: panggil `await resetToSeed()` di awal test yang butuh kondisi DB pasti (jumlah baris, stok, dsb.). Fungsi ini menghapus semua order, produk, dan member lalu seed ulang. Jangan dipanggil di setiap test kalau tidak perlu, karena memperlambat suite.
- **Query langsung ke DB** untuk assert: gunakan `Rows<T>` supaya lolos typecheck.
  ```ts
  const [rows] = await pool.query<Rows<{ member_id: number | null }>>(
    "SELECT member_id FROM orders WHERE code = ?", [code]
  );
  expect(rows[0]!.member_id).toBeNull();
  ```
- **Mock fungsi modul**: gunakan `spyOn` dari `bun:test` pada namespace import, dan selalu `mockRestore()` di `finally`. Contohnya ada di test retry kode order, `tests/orders.test.ts`:
  ```ts
  import * as orderCode from "../src/lib/order-code";
  const spy = spyOn(orderCode, "generateOrderCode").mockReturnValueOnce("ORD-AAAAAAAA");
  try { /* ... */ } finally { spy.mockRestore(); }
  ```
  Jangan pakai `mock.module()`. Efeknya bocor ke file test lain karena Bun menjalankan semua file test dalam satu proses.

### E2E (Playwright)

Tambahkan `apps/web/e2e/<fitur>.spec.ts`. Prinsipnya: **klik seperti pengguna, assert apa yang terlihat**, jangan assert state internal.

```ts
import { test, expect } from '@playwright/test';
import { firstProduct, waitForHydration } from './helpers';

test('tambah ke cart menaikkan badge', async ({ page, request }) => {
  const product = await firstProduct(request);   // data dari API, bukan hardcode id
  await page.goto(`/products/${product.id}`);
  await waitForHydration(page);                  // WAJIB sebelum klik tombol
  await page.getByRole('button', { name: 'Tambah ke Cart' }).click();
  await expect(page.getByTestId('cart-badge')).toHaveText('1');
});
```

- **`waitForHydration(page)`**: SvelteKit merender HTML di server. Tombol baru berfungsi setelah JavaScript client aktif (hidrasi). Kalau diklik terlalu cepat, kliknya hilang dan test jadi flaky. Helper ini menunggu link "Login" atau tombol "Logout" muncul di header, yang hanya terjadi setelah hidrasi.
- **Selector**: utamakan `getByRole`, `getByLabel`, `getByText`. Pakai `data-testid` hanya kalau tidak ada teks/role yang jelas (contoh: `cart-badge`).
- **Setup data**: kalau yang diuji bukan alur pembuatannya, buat data lewat API (`createOrderViaApi(request)`). Contohnya `admin.spec.ts` membuat order via API lalu menguji approve lewat UI.
- **Data unik**: DB dev dipakai berulang, jadi buat email/nama unik, misalnya `` `e2e-${Date.now()}@example.com` ``.
- **Uji SSR**: `test.use({ javaScriptEnabled: false })` memastikan konten berasal dari render server.

---

## 4. Konvensi Penamaan & Struktur

| Jenis | Pola nama | Lokasi | Runner |
|---|---|---|---|
| Unit | `<modul>.test.ts` | `apps/api/tests/unit/` | `bun test` |
| Integration | `<route-atau-fitur>.test.ts` | `apps/api/tests/` | `bun test` |
| E2E | `<fitur>.spec.ts` | `apps/web/e2e/` | `bunx playwright test` |

- `*.test.ts` untuk `bun:test`, `*.spec.ts` untuk Playwright.
- **Jangan jalankan `bun test` di `apps/web`.** Bun juga mengenali `*.spec.ts` sebagai file test, lalu gagal dengan `Playwright Test did not expect test() to be called here`. Test web dijalankan dengan `bunx playwright test`, sedangkan `bun test` hanya dari `apps/api`.
- Helper yang bukan test **tidak boleh** berakhiran `.test.ts`/`.spec.ts` (contoh: `setup.ts`, `helpers.ts`).
- Nama `describe`/`test` boleh Bahasa Indonesia atau Inggris, dengan pola `"kondisi → hasil"`. Contoh: `"qty 100 ditolak → 400 VALIDATION"`.

---

## 5. Kontrak Error API

Semua error API berbentuk JSON **persis**:

```json
{ "error": "KODE" }
```

Assert seluruh body, bukan hanya status:

```ts
expect(res.status).toBe(400);
expect(await res.json()).toEqual({ error: "VALIDATION" });
```

| Kode | Status | Kapan |
|---|---|---|
| `VALIDATION` | 400 | Body gagal validasi zod atau bukan JSON (order, register, produk admin, presign tanpa field) |
| `PRODUCT_UNAVAILABLE` | 400 | Order berisi produk yang tidak ada atau nonaktif |
| `INVALID_CONTENT_TYPE` | 400 | Presign upload dengan tipe selain `image/jpeg`, `image/png`, `image/webp` |
| `UNAUTHORIZED` | 401 | Tanpa cookie atau cookie tidak valid di `/api/admin/*` dan `/api/auth/me` |
| `WRONG_PASSWORD` | 401 | Login admin dengan password salah |
| `WRONG_CREDENTIALS` | 401 | Login member dengan email/password salah |
| `NOT_FOUND` | 404 | Produk, order, atau id admin tidak ditemukan |
| `OUT_OF_STOCK` | 409 | Stok tidak cukup. Saat **buat order**, body berisi tambahan `items: [{ productId, available }]`. Saat **approve**, hanya `{ error }` |
| `INVALID_STATE` | 409 | Transisi status tidak sah (approve/cancel order yang bukan `pending`) |
| `EMAIL_TAKEN` | 409 | Register dengan email yang sudah terdaftar |

Catatan: error yang tidak ditangani (exception) menghasilkan **500 dengan body teks biasa** dari Hono, bukan JSON. Untuk kasus itu, assert status saja.

---

## 6. Pemecahan Masalah

| Gejala | Penyebab | Solusi |
|---|---|---|
| `error: Can't find meta/_journal.json file` | Test dijalankan dari root (`bun run test`) sehingga `./drizzle` tidak ditemukan | `cd apps/api && bun test` |
| `ECONNREFUSED` atau `Connection lost: The server closed the connection` | Container `mysql-test` mati atau belum siap | `docker compose up -d mysql-test`, tunggu beberapa detik, ulangi |
| `ER_ACCESS_DENIED_ERROR Access denied for user 'root'` | Password MySQL beda dengan yang di `TEST_URL` | Pakai container dari `docker-compose.yml` (password `root`), atau sesuaikan `TEST_URL` di `tests/setup.ts` |
| `Bind for 0.0.0.0:3308 failed: port is already allocated` | Port 3308 dipakai proses/container lain | Hentikan yang memakai port itu, atau ganti port di `docker-compose.yml` **dan** `TEST_URL` |
| `expect(products.length).toBe(8)` dapat angka lain | Test lain meninggalkan data, jadi hasil bergantung urutan file | Panggil `resetToSeed()` di awal test yang menghitung baris |
| E2E: tombol diklik tapi tidak terjadi apa-apa | Klik sebelum hidrasi | Tambahkan `await waitForHydration(page)` setelah `goto`/`reload` |
| E2E: API gagal start, `DATABASE_URL is required` | API dijalankan tanpa env (misalnya `bun run dev` dari root tidak meneruskan `.env`) | Biarkan Playwright yang menyalakan API, atau jalankan `cd apps/api && bun --env-file=../../.env run src/index.ts` |
| E2E: `Tidak ada produk dengan stok cukup` | Stok DB dev habis setelah banyak run approve | Reset DB dev: `docker compose down -v`, `up -d mysql`, migrate + seed |
| `Playwright Test did not expect test() to be called here` | `bun test` dijalankan di `apps/web` sehingga ikut membaca `*.spec.ts` | Di `apps/web` pakai `bunx playwright test` |
| E2E: `Executable doesn't exist` | Browser Playwright belum diunduh | `cd apps/web && bunx playwright install chromium` |
| `bun run db:seed` → `Invalid URL ... ${DATABASE_URL:-...}` (Windows) | Sintaks shell POSIX tidak didukung di Windows | Jalankan via Git Bash, atau langsung (lihat [E2E](#e2e-web)) |
| Test lulus sendiri, gagal saat bersama | State bocor: data DB, `process.env`, atau mock tidak dipulihkan | `resetToSeed()`, pulihkan env di `afterEach`, `spy.mockRestore()` di `finally` |

Tips debugging: tambahkan `.only` (`test.only(...)`) untuk sementara supaya hanya satu test yang jalan. Jangan sampai ter-commit, karena CI Playwright gagal kalau ada `.only` (`forbidOnly`).
