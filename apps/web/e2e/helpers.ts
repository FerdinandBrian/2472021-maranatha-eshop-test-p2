import { expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * SvelteKit: tombol baru berfungsi setelah hidrasi. Header menampilkan link "Login"
 * atau tombol "Logout" hanya setelah `member.refresh()` jalan di client → tanda halaman siap diklik.
 */
export async function waitForHydration(page: Page) {
	const nav = page.getByRole('navigation');
	await expect(
		nav.getByRole('link', { name: 'Login' }).or(nav.getByRole('button', { name: 'Logout' }))
	).toBeVisible();
}

/** Kartu produk (ProductCard) = link ke /products/:id di dalam <main>. */
export function productCards(page: Page) {
	return page.locator('main a[href^="/products/"]');
}

export const customer = {
	name: 'Budi E2E',
	email: 'budi.e2e@example.com',
	phone: '081234567890',
	address: 'Jl. Surya Sumantri No. 65, Bandung'
};

/** Ambil produk aktif pertama yang stoknya cukup (via API publik). */
export async function firstProduct(request: APIRequestContext, minStock = 5) {
	const res = await request.get('/api/products');
	expect(res.ok()).toBeTruthy();
	const { items } = (await res.json()) as {
		items: { id: number; name: string; price: number; stock: number }[];
	};
	const p = items.find((x) => x.stock >= minStock);
	if (!p) throw new Error('Tidak ada produk dengan stok cukup — jalankan db:seed ulang');
	return p;
}

/** Buat order langsung via API (untuk setup skenario admin; checkout via UI diuji di spec lain). */
export async function createOrderViaApi(request: APIRequestContext): Promise<string> {
	const product = await firstProduct(request);
	const res = await request.post('/api/orders', {
		data: {
			customerName: customer.name,
			customerEmail: customer.email,
			customerPhone: customer.phone,
			shippingAddress: customer.address,
			items: [{ productId: product.id, qty: 1 }]
		}
	});
	expect(res.status()).toBe(201);
	return ((await res.json()) as { code: string }).code;
}

export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'admin123';
