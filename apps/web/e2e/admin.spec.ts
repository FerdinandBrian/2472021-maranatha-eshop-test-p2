import { test, expect } from '@playwright/test';
import { ADMIN_PASSWORD, createOrderViaApi } from './helpers';

test('password admin salah → pesan error', async ({ page }) => {
	await page.goto('/admin');
	await page.getByLabel('Password Admin').fill('password-salah');
	await page.getByRole('button', { name: 'Masuk' }).click();
	await expect(page.getByText('Password salah.')).toBeVisible();
});

test('login admin → approve order → halaman order menampilkan paid', async ({ page, request }) => {
	const code = await createOrderViaApi(request);

	await page.goto('/admin');
	await page.getByLabel('Password Admin').fill(ADMIN_PASSWORD);
	await page.getByRole('button', { name: 'Masuk' }).click();
	await expect(page.getByRole('button', { name: 'Logout admin' })).toBeVisible();

	const row = page.locator('main div.p-4').filter({ hasText: code });
	await expect(row).toBeVisible();
	await row.getByRole('button', { name: 'Approve' }).click();
	await expect(row).toHaveCount(0); // hilang dari daftar pending

	await page.goto(`/order/${code}`);
	await expect(page.getByText('Sudah Dibayar')).toBeVisible();
	await expect(page.getByText(/Pembayaran diterima/)).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Instruksi Pembayaran' })).toHaveCount(0);

	// logout admin → kembali ke form login
	await page.goto('/admin');
	await page.getByRole('button', { name: 'Logout admin' }).click();
	await expect(page.getByLabel('Password Admin')).toBeVisible();
});

test('admin cancel order → halaman order menampilkan Dibatalkan', async ({ page, request }) => {
	const code = await createOrderViaApi(request);

	await page.goto('/admin');
	await page.getByLabel('Password Admin').fill(ADMIN_PASSWORD);
	await page.getByRole('button', { name: 'Masuk' }).click();

	const row = page.locator('main div.p-4').filter({ hasText: code });
	await row.getByRole('button', { name: 'Cancel' }).click();
	await expect(row).toHaveCount(0);

	await page.goto(`/order/${code}`);
	await expect(page.getByText('Dibatalkan')).toBeVisible();
});
