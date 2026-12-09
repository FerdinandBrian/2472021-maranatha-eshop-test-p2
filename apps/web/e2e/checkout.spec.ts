import { test, expect } from '@playwright/test';
import { customer, firstProduct, waitForHydration } from './helpers';

test('checkout → redirect ke /order/:code → status pending + instruksi transfer', async ({
	page,
	request
}) => {
	const product = await firstProduct(request);

	await page.goto(`/products/${product.id}`);
	await waitForHydration(page);
	await page.getByRole('button', { name: 'Tambah ke Cart' }).click();
	await expect(page.getByTestId('cart-badge')).toHaveText('1');

	await page.goto('/cart');
	await page.getByRole('link', { name: 'Lanjut ke Checkout' }).click();
	await expect(page).toHaveURL(/\/checkout$/);

	await page.getByLabel('Nama').fill(customer.name);
	await page.getByLabel('Email').fill(customer.email);
	await page.getByLabel('Telepon').fill(customer.phone);
	await page.getByLabel('Alamat Pengiriman').fill(customer.address);
	await page.getByRole('button', { name: 'Buat Pesanan' }).click();

	await expect(page).toHaveURL(/\/order\/ORD-[A-Z2-9]{8}$/);
	await expect(page.getByText('Menunggu Pembayaran')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Instruksi Pembayaran' })).toBeVisible();
	await expect(page.getByText(/a\.n\./)).toBeVisible(); // rekening tujuan transfer
	await expect(page.getByText(`${product.name} × 1`)).toBeVisible();

	// cart dikosongkan setelah order dibuat
	await expect(page.getByTestId('cart-badge')).toHaveCount(0);
});

test('checkout dengan cart kosong menampilkan pesan', async ({ page }) => {
	await page.goto('/checkout');
	await expect(page.getByText('Cart kosong.')).toBeVisible();
});
