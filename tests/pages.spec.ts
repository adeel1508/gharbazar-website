import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// All of these are read-only page-load checks. No login is attempted,
// no form is submitted, no order is placed.

test('product detail page loads with name and price', async ({ page }) => {
  await openHome(page);

  // Open the first product's Details page.
  await page.locator('.product-card').first().locator('a', { hasText: 'Details' }).click();
  await expect(page).toHaveURL(/product\.html\?id=/);
  await expect(page.locator('.detail-title')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.detail-price')).toHaveText(/^Rs [\d,]+$/);

  // Redesign: the detail page also shows the struck-through original
  // price (sale / 0.75, rounded) and the 25% OFF badge — and the sale
  // price itself is unchanged.
  const sale = Number(
    ((await page.locator('.detail-price').textContent()) || '').replace(
      /[^\d]/g,
      '',
    ),
  );
  const original = Number(
    (
      (await page.locator('.product-original-price').first().textContent()) ||
      ''
    ).replace(/[^\d]/g, ''),
  );
  expect(original).toBe(Math.round(sale / 0.75));
  expect(original).toBeGreaterThan(sale);
  await expect(page.locator('.discount-badge').first()).toHaveText('25% OFF');

  // Reviews section renders (heading + "No reviews yet" when the product
  // has no approved reviews yet — never a fake rating).
  await expect(page.locator('#reviews-section')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('#reviews-section')).toContainText(
    'Customer Reviews',
  );

  // The supplier name must never appear on a customer-facing page.
  await expect(page.locator('body')).not.toContainText('Markaz');
});

test('auth page loads with the login form', async ({ page }) => {
  await page.goto('auth.html');
  await expect(page.locator('#login-form')).toBeVisible();
  await expect(page.locator('#login-email')).toBeVisible();
  await expect(page.locator('#btn-login-submit')).toBeVisible();
  // Deliberately no login attempt here.
});

test('auth page shows the forgot-password reset form', async ({ page }) => {
  await page.goto('auth.html');
  await expect(page.locator('#forgot-password-link')).toBeVisible();
  await expect(page.locator('#reset-form')).toBeHidden();
  await page.locator('#forgot-password-link').click();
  await expect(page.locator('#reset-form')).toBeVisible();
  await expect(page.locator('#login-form')).toBeHidden();
  await expect(page.locator('#reset-email')).toBeVisible();
  // Pre-filled from the login field when the user already typed an email.
  await page.locator('#back-to-login-link').click();
  await expect(page.locator('#login-form')).toBeVisible();
  await page.locator('#login-email').fill('someone@example.com');
  await page.locator('#forgot-password-link').click();
  await expect(page.locator('#reset-email')).toHaveValue('someone@example.com');
  // Invalid email shows an error and sends nothing.
  await page.locator('#reset-email').fill('not-an-email');
  await page.locator('#btn-reset-submit').click();
  await expect(page.locator('#auth-alert')).toContainText(
    'valid email address',
  );
  // Back to login restores the login form.
  await page.locator('#back-to-login-link').click();
  await expect(page.locator('#login-form')).toBeVisible();
  await expect(page.locator('#reset-form')).toBeHidden();
});

test('admin page shows the login gate when signed out', async ({ page }) => {
  await page.goto('admin.html');
  // Signed-out visitors get the admin login form, not the dashboard.
  await expect(page.locator('#admin-login-form')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('#admin-email')).toBeVisible();
  // Deliberately no login attempt here.
});

test('checkout page loads (login gate, no order placed)', async ({ page }) => {
  await page.goto('checkout.html');
  // Signed-out visitors are redirected to the login page.
  await expect(page).toHaveURL(/auth\.html\?redirect=checkout\.html/, {
    timeout: 30_000,
  });
  await expect(page.locator('#login-form')).toBeVisible();
});
