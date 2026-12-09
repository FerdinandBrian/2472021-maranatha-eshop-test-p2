import { defineConfig, devices } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Muat ../../.env ke process.env (tanpa menimpa yang sudah ada, mis. env dari CI)
// supaya spec bisa membaca ADMIN_PASSWORD dsb.
const ROOT_ENV = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(ROOT_ENV)) {
	for (const line of readFileSync(ROOT_ENV, 'utf8').split(/\r?\n/)) {
		const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
		if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!;
	}
}

const isCI = !!process.env.CI;

export default defineConfig({
	testDir: './e2e',
	// Semua spec memakai DB dev yang sama → jalankan berurutan agar tidak saling ganggu
	fullyParallel: false,
	workers: 1,
	forbidOnly: isCI,
	retries: isCI ? 1 : 0,
	timeout: 30_000,
	expect: { timeout: 10_000 },
	reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: 'http://localhost:5173',
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: [
		{
			// API: `bun run dev` di root tidak meneruskan .env ke workspace, jadi muat eksplisit.
			// Di CI tanpa file .env, variabel diambil dari env job.
			command: existsSync(ROOT_ENV)
				? 'bun --env-file=../../.env run src/index.ts'
				: 'bun run src/index.ts',
			cwd: '../api',
			url: 'http://localhost:8787/health',
			reuseExistingServer: !isCI,
			timeout: 60_000
		},
		{
			command: 'bun run dev',
			url: 'http://localhost:5173',
			reuseExistingServer: !isCI,
			timeout: 120_000
		}
	]
});
