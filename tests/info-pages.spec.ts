import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// Read-only checks for the new info pages (returns.html, contact.html)
// and the footer links that point at them. No form is submitted, no
// login is attempted, no order is placed.

test('returns page shows the 7-day return policy and free delivery', async ({
  page,
}) => {
  await page.goto('returns.html');
  await expect(page.locator('h1')).toContainText('Return Policy');
  await expect(page.locator('body')).toContainText('7 days after delivery');
  await expect(page.locator('body')).toContainText(
    'Delivery is FREE all over Pakistan',
  );
  await expect(page.locator('body')).toContainText(
    'delivery within 2 working days',
  );
  await expect(page.locator('body')).toContainText(
    'delivery within 4 working days',
  );
  await expect(page.locator('body')).toContainText(
    'Cash on Delivery (COD)',
  );
  // The returns page links on to the support page.
  await expect(page.locator('a[href="contact.html"]').first()).toBeVisible();
  // The supplier name must never appear on a customer-facing page.
  await expect(page.locator('body')).not.toContainText('Markaz');
});

test('contact page has the AI chat box and the support form', async ({
  page,
}) => {
  await page.goto('contact.html');
  await expect(page.locator('h1')).toContainText('Contact Us');

  // AI live chat box: until the Cloudflare Worker URL is configured,
  // chat.js shows a "being set up" message and disables the input
  // instead of fabricating a reply. Once the Worker is live the input
  // is enabled instead — either state is a pass, a fake reply is not.
  await expect(page.locator('#chat-box')).toBeVisible();
  await expect(page.locator('#chat-messages')).toBeVisible();
  await expect(page.locator('#chat-input')).toBeVisible();
  const chatText = (await page.locator('#chat-messages').innerText()) || '';
  if (chatText.includes('being set up')) {
    await expect(page.locator('#chat-input')).toBeDisabled();
  } else {
    await expect(page.locator('#chat-input')).toBeEnabled();
  }

  // Support form fields (name, phone/email, order number, issue).
  await expect(page.locator('#support-form')).toBeVisible();
  await expect(page.locator('#support-name')).toBeVisible();
  await expect(page.locator('#support-contact')).toBeVisible();
  await expect(page.locator('#support-order')).toBeVisible();
  await expect(page.locator('#support-issue')).toBeVisible();
  // Deliberately no form submission here.

  // Delivery info is repeated on the contact page, and no WhatsApp
  // number is ever shown to customers.
  await expect(page.locator('body')).toContainText(
    'Delivery is FREE all over Pakistan',
  );
  await expect(page.locator('body')).toContainText('Cash on Delivery (COD)');
  await expect(page.locator('body')).not.toContainText('WhatsApp');
  await expect(page.locator('body')).not.toContainText('Markaz');
});

test('privacy page states what is collected and that data is never sold', async ({
  page,
}) => {
  await page.goto('privacy.html');
  await expect(page.locator('h1')).toContainText('Privacy Policy');
  await expect(page.locator('body')).toContainText('Information We Collect');
  await expect(page.locator('body')).toContainText('Cash on Delivery (COD)');
  await expect(page.locator('body')).toContainText('never sell');
  await expect(page.locator('body')).toContainText('Contact Us page');
  // The supplier name must never appear on a customer-facing page.
  await expect(page.locator('body')).not.toContainText('Markaz');
  // Footer links back and forth.
  await expect(page.locator('a[href="terms.html"]').first()).toBeVisible();
});

test('terms page states COD, free delivery and the 7-day return', async ({
  page,
}) => {
  await page.goto('terms.html');
  await expect(page.locator('h1')).toContainText('Terms');
  await expect(page.locator('body')).toContainText('Cash on Delivery (COD) only');
  await expect(page.locator('body')).toContainText(
    'Delivery is FREE all over Pakistan',
  );
  await expect(page.locator('body')).toContainText('7 days after delivery');
  await expect(page.locator('body')).toContainText('Pakistani Rupees (PKR)');
  await expect(page.locator('body')).not.toContainText('Markaz');
  await expect(page.locator('a[href="returns.html"]').first()).toBeVisible();
});

test('custom 404 page is served for a missing URL', async ({ page }) => {
  const response = await page.goto('this-page-does-not-exist-xyz.html');
  await expect(page.locator('h1')).toContainText('Page Not Found');
  await expect(page.locator('body')).toContainText('Back to Homepage');
  await expect(page.locator('a[href="index.html"]').first()).toBeVisible();
  // GitHub Pages answers a missing URL with a 404 status.
  expect(response?.status()).toBe(404);
});

test('pages carry the social preview image meta', async ({ page }) => {
  await page.goto('index.html');
  const ogImage = await page
    .locator('meta[property="og:image"]')
    .getAttribute('content');
  expect(ogImage).toBe(
    'https://adeel1508.github.io/gharbazar-website/images/og-image.png',
  );
  const twitterCard = await page
    .locator('meta[name="twitter:card"]')
    .getAttribute('content');
  expect(twitterCard).toBe('summary_large_image');
});

test('home footer links to the returns and contact pages', async ({
  page,
}) => {
  await openHome(page);

  await expect(page.locator('.footer-inner')).toBeVisible();
  const returnsLink = page.locator(
    '.footer-inner a[href="returns.html"]',
  );
  const contactLink = page.locator(
    '.footer-inner a[href="contact.html"]',
  );
  await expect(returnsLink).toBeVisible();
  await expect(contactLink).toBeVisible();

  // The footer links actually land on the right pages.
  await returnsLink.click();
  await expect(page).toHaveURL(/returns\.html/);
  await expect(page.locator('h1')).toContainText('Return Policy');
});

test('home footer links to the privacy and terms pages', async ({
  page,
}) => {
  await openHome(page);

  await expect(page.locator('.footer-inner')).toBeVisible();
  const privacyLink = page.locator(
    '.footer-inner a[href="privacy.html"]',
  );
  const termsLink = page.locator('.footer-inner a[href="terms.html"]');
  await expect(privacyLink).toBeVisible();
  await expect(termsLink).toBeVisible();

  await privacyLink.click();
  await expect(page).toHaveURL(/privacy\.html/);
  await expect(page.locator('h1')).toContainText('Privacy Policy');
});
