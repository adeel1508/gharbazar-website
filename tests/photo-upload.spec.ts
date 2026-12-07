import { test, expect, type Page } from '@playwright/test';

// Direct photo upload on the admin add/edit form (Dec 2026): picking
// files uploads each one to Cloudinary (unsigned preset
// gharbazar-products) and appends the returned plain secure_url to the
// gallery textarea (#edit-image-uris); the first URL stays the cover via
// the existing save logic. The manual URL fields remain as fallback.
// Read-only: the form markup is in the DOM even before admin login, and
// the Cloudinary endpoint is MOCKED here — no real upload ever happens.
// No product is saved in any test.

const CLOUDINARY_UPLOAD_URL =
  'https://api.cloudinary.com/v1_1/mlfzivam/image/upload';

async function mockCloudinaryUpload(
  page: Page,
  urls: string[],
  status = 200,
) {
  let n = 0;
  await page.route(CLOUDINARY_UPLOAD_URL, async (route) => {
    const url = urls[Math.min(n, urls.length - 1)];
    n += 1;
    if (status === 200) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ secure_url: url }),
      });
    } else {
      await route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { message: 'Invalid image file' },
        }),
      });
    }
  });
}

test('admin form has a photo upload picker next to the URL fields', async ({
  page,
}) => {
  await page.goto('admin.html?cb=' + Date.now());
  const picker = page.locator('#edit-photo-upload');
  await expect(picker).toHaveCount(1);
  await expect(picker).toHaveAttribute('type', 'file');
  await expect(picker).toHaveAttribute('accept', 'image/*');
  await expect(picker).toHaveAttribute('multiple', '');
  // Per-file status line with its hint text.
  await expect(page.locator('#edit-photo-upload-status')).toHaveText(
    'Uploaded photos are added to the Photo URLs above (first one = cover). You can still paste URLs by hand instead.',
  );
  // Manual URL fields are still there as fallback.
  await expect(page.locator('#edit-image-uri')).toHaveCount(1);
  await expect(page.locator('#edit-image-uris')).toHaveCount(1);
});

test('mocked upload fills the gallery and the single-image field', async ({
  page,
}) => {
  await page.goto('admin.html?cb=' + Date.now());
  await mockCloudinaryUpload(page, [
    'https://res.cloudinary.com/mlfzivam/image/upload/v1/blanket_a.jpg',
    'https://res.cloudinary.com/mlfzivam/image/upload/v1/blanket_b.jpg',
  ]);
  // An existing pasted URL stays first (cover) — uploads append.
  await page.evaluate(() => {
    const gallery = document.getElementById(
      'edit-image-uris',
    ) as HTMLTextAreaElement;
    gallery.value = 'https://example.com/existing.jpg';
  });
  await page.setInputFiles('#edit-photo-upload', [
    {
      name: 'blanket_a.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('fake-jpeg-a'),
    },
    {
      name: 'blanket_b.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('fake-jpeg-b'),
    },
  ]);
  const gallery = page.locator('#edit-image-uris');
  await expect(gallery).toHaveValue(
    'https://example.com/existing.jpg\n' +
      'https://res.cloudinary.com/mlfzivam/image/upload/v1/blanket_a.jpg\n' +
      'https://res.cloudinary.com/mlfzivam/image/upload/v1/blanket_b.jpg',
  );
  // Single-image field was empty, so the first upload fills it; the
  // stored URLs are PLAIN secure_urls (no w_640/w_1000 transform).
  await expect(page.locator('#edit-image-uri')).toHaveValue(
    'https://res.cloudinary.com/mlfzivam/image/upload/v1/blanket_a.jpg',
  );
  await expect(page.locator('#edit-photo-upload-status')).toHaveText(
    'Uploaded blanket_b.jpg ✓',
  );
});

test('failed upload names the file and keeps the form intact', async ({
  page,
}) => {
  await page.goto('admin.html?cb=' + Date.now());
  await mockCloudinaryUpload(
    page,
    ['https://res.cloudinary.com/mlfzivam/image/upload/v1/never.jpg'],
    400,
  );
  await page.evaluate(() => {
    const gallery = document.getElementById(
      'edit-image-uris',
    ) as HTMLTextAreaElement;
    gallery.value = 'https://example.com/kept.jpg';
    const name = document.getElementById('edit-name') as HTMLInputElement;
    name.value = 'Do not lose me';
  });
  await page.setInputFiles('#edit-photo-upload', [
    {
      name: 'broken.png',
      mimeType: 'image/png',
      buffer: Buffer.from('not-an-image'),
    },
  ]);
  await expect(page.locator('#edit-photo-upload-status')).toHaveText(
    'Failed to upload broken.png: Invalid image file. Already-uploaded photos and the rest of the form are unchanged — try again or paste a URL instead.',
  );
  // Gallery, single-image field and the rest of the form are untouched.
  await expect(page.locator('#edit-image-uris')).toHaveValue(
    'https://example.com/kept.jpg',
  );
  await expect(page.locator('#edit-image-uri')).toHaveValue('');
  await expect(page.locator('#edit-name')).toHaveValue('Do not lose me');
});
