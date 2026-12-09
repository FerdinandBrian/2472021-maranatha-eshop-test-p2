import { test, expect } from '@playwright/test';
import { productCards } from './helpers';

test.describe('storefront (SSR)', () => {
	// Tanpa JavaScript: kartu produk yang tampil pasti hasil render server
	test.use({ javaScriptEnabled: false });

	test('home menampilkan kartu produk terbaru', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByRole('heading', { name: 'Produk Terbaru' })).toBeVisible();
		const cards = productCards(page);
		await expect(cards.first()).toBeVisible();
		expect(await cards.count()).toBeGreaterThan(0);
		expect(await cards.count()).toBeLessThanOrEqual(4);
		// setiap kartu punya gambar dan harga rupiah
		await expect(cards.first().locator('img')).toHaveAttribute('src', /^https?:\/\//);
		await expect(cards.first()).toContainText('Rp');
	});

	test('halaman /products menampilkan semua produk', async ({ page }) => {
		await page.goto('/products');
		await expect(page.getByRole('heading', { name: 'Semua Produk' })).toBeVisible();
		expect(await productCards(page).count()).toBeGreaterThan(0);
	});

	test('klik kartu produk membuka halaman detail', async ({ page }) => {
		await page.goto('/products');
		const first = productCards(page).first();
		const name = (await first.locator('h3').innerText()).trim();
		await first.click();
		await expect(page).toHaveURL(/\/products\/\d+$/);
		await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
	});

	test('produk tidak dikenal → 404', async ({ page }) => {
		const res = await page.goto('/products/999999');
		expect(res?.status()).toBe(404);
	});
});
