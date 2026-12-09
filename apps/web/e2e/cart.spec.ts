import { test, expect } from '@playwright/test';
import { firstProduct, waitForHydration } from './helpers';

test('tambah ke cart → badge bertambah → qty tetap setelah reload', async ({ page, request }) => {
	const product = await firstProduct(request);

	await page.goto(`/products/${product.id}`);
	await waitForHydration(page);
	const badge = page.getByTestId('cart-badge');
	await expect(badge).toHaveCount(0); // cart kosong di awal

	await page.getByLabel('Jumlah').fill('2');
	await page.getByRole('button', { name: 'Tambah ke Cart' }).click();
	await expect(badge).toHaveText('2');

	await page.getByLabel('Jumlah').fill('1');
	await page.getByRole('button', { name: 'Tambah ke Cart' }).click();
	await expect(badge).toHaveText('3');

	// localStorage bertahan setelah reload
	await page.reload();
	await waitForHydration(page);
	await expect(badge).toHaveText('3');

	// halaman cart menampilkan produk & qty yang sama
	await page.getByRole('navigation').getByRole('link', { name: /Cart/ }).click();
	await expect(page).toHaveURL(/\/cart$/);
	await expect(page.getByText(product.name)).toBeVisible();
	await expect(page.locator('main input[type="number"]')).toHaveValue('3');

	// hapus → cart kosong, badge hilang
	await page.getByRole('button', { name: 'Hapus' }).click();
	await expect(page.getByText('Cart kosong.')).toBeVisible();
	await expect(badge).toHaveCount(0);
});
