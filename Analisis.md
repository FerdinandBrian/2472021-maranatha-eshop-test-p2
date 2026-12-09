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