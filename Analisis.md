a. Struktur repository

1. Frontend: apps/web/ (src/routes/, src/lib/, vite.config.ts)
2. Backend: apps/api/ (src/routes/, src/db/, src/lib/, tests/, drizzle/)
3. Shared package: packages/shared/src/index.ts
4. Konfigurasi database: apps/api/src/db/schema.ts, drizzle.config.ts, folder drizzle, src/seed.ts
5. Environment: .env, apps/api/src/env.ts
6. Docker: docker-compose.yml, apps/api/Dockerfile, apps/web/Dockerfile
7. Dokumentasi: README.md, AGENTS.md, TASK_FOR_YOU.md, docs/superpowers/

b. Teknologi

1. Frontend: SvelteKit + Svelte, Tailwind CSS, Vite
2. Backend: Hono, zod
3. Database: MySQL 
4. ORM: Drizzle ORM + drizzle-kit
5. Runtime dan package manager: Bun (sekaligus test runner bun:test)
6. Storage: S3/MinIO 
7. Docker: menjalankan MySQL dev (3306) dan test (3308), MinIO, dan deploy api+web

c. Kendala yang saya alami
1. Saat bun test ada 1 test yang gagal yaitu (db.test.ts) yang disebabkan karena data produk sisa dari admin-product.test.ts. File test yang dijalankan berurutan sesuai dengan abjad dan db yang sama. Solusi yang dicoba adalah me-reset container lalu jalankan test secara terpisah dan bun test --randomize --seed 2 yang akhirnya lolos test (42/42)
2. Test gagal semua jika dijalankan saat container berstatus "healthy". Solusi yang dicoba adalah menunggu sekitar 15-20 detik
3. Test harus dijalankan di foldear apps/api, bukan dari root