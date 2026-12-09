import { test, expect } from '@playwright/test';
import { waitForHydration } from './helpers';

test('register member → logout → login → logout', async ({ page }) => {
	// email unik per run agar tidak bentrok EMAIL_TAKEN di DB dev
	const email = `e2e-${Date.now()}@example.com`;
	const name = 'Member E2E';
	const password = 'rahasia123';
	const nav = page.getByRole('navigation');

	// register → auto-login → kembali ke home
	await page.goto('/register');
	await waitForHydration(page);
	await page.getByLabel('Nama').fill(name);
	await page.getByLabel('Email').fill(email);
	await page.getByLabel(/Password/).fill(password);
	await page.getByRole('button', { name: 'Daftar' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(nav.getByText(name)).toBeVisible();

	// logout
	await nav.getByRole('button', { name: 'Logout' }).click();
	await expect(nav.getByRole('link', { name: 'Login' })).toBeVisible();

	// login lagi dengan akun yang sama
	await nav.getByRole('link', { name: 'Login' }).click();
	await expect(page).toHaveURL(/\/login$/);
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(password);
	await page.locator('main').getByRole('button', { name: 'Login' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(nav.getByText(name)).toBeVisible();

	// sesi bertahan setelah reload (cookie httpOnly)
	await page.reload();
	await expect(nav.getByText(name)).toBeVisible();

	await nav.getByRole('button', { name: 'Logout' }).click();
	await expect(nav.getByRole('link', { name: 'Login' })).toBeVisible();
});

test('login dengan password salah → pesan error', async ({ page }) => {
	await page.goto('/login');
	await waitForHydration(page);
	await page.getByLabel('Email').fill('demo@maranatha.dev');
	await page.getByLabel('Password').fill('password-salah');
	await page.locator('main').getByRole('button', { name: 'Login' }).click();
	await expect(page.getByText('Email atau password salah.')).toBeVisible();
});

test('register dengan email yang sudah dipakai → pesan error', async ({ page }) => {
	await page.goto('/register');
	await waitForHydration(page);
	await page.getByLabel('Nama').fill('Siapa Saja');
	await page.getByLabel('Email').fill('demo@maranatha.dev');
	await page.getByLabel(/Password/).fill('rahasia123');
	await page.getByRole('button', { name: 'Daftar' }).click();
	await expect(page.getByText('Email sudah terdaftar.')).toBeVisible();
});
