// Run against built assets. All order and checkout endpoints stay on localhost.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';

const root = process.argv[2] ?? 'dist/client';
const runs = Number(process.argv[3] ?? 7);
const fixture = spawn(process.execPath, ['scripts/benchmark-pos-picker.mjs', root], {
  env: { ...process.env, SERVE_ONLY: '1' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const browser = await chromium.launch({ channel: 'chrome' });
const samples = [];
try {
  const [bytes] = await once(fixture.stdout, 'data');
  const url = String(bytes).trim();
  assert.equal(new URL(url).hostname, '127.0.0.1');
  const order = {
    id: 'local-order',
    orderType: 'TAKEAWAY',
    displayCode: 'T001',
    openedAt: Date.now(),
    version: 1,
    status: 'OPEN',
    guestCount: 1,
    hasCallHistory: false,
  };
  const item = {
    id: 'item',
    productId: 'p0',
    variantId: 'v0',
    productType: 'QUANTITY',
    productName: 'Nước trái cây 0',
    unitPriceVnd: 20000,
    quantityMilli: 1000,
    grossLineTotalVnd: 20000,
    discountAmountVnd: 0,
    netLineTotalVnd: 20000,
  };
  const quote = {
    order,
    items: [item],
    time: null,
    totalVnd: 20000,
    subtotalVnd: 20000,
    discountTotalVnd: 0,
    itemDiscountTotalVnd: 0,
    promotionDiscountVnd: 0,
    promotions: [],
    promotionOptions: [],
    bankAccounts: [],
  };
  const routes = {
    '/pos/orders/open': {
      order,
      quote,
      items: quote.items,
      tableSummaries: [],
      serverNowMs: Date.now(),
    },
    '/pos/orders/local-order/quote': quote,
    '/pos/orders/local-order/checkout': {
      invoiceId: 'invoice',
      displayCode: 'T001',
      tableSummaries: [],
    },
    '/pos/print-settings': {},
    '/pos/tables': [],
    '/auth/context': { actor: { kind: 'EMPLOYEE', storeId: 's', id: 'e' }, csrfToken: 'fixture' },
  };
  for (let i = 0; i < runs; i++) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(6000);
    page.on('pageerror', (e) => console.error(e.message));
    await page.addInitScript(() => localStorage.setItem('propos:push:user-disabled', 'true'));
    const requests = [];
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/api/v1/**', async (route) => {
      const req = route.request();
      const key = new URL(req.url()).pathname.slice('/api/v1'.length);
      if (key === '/pos/print-jobs') errors.push('Unexpected print request');
      if (!Object.hasOwn(routes, key)) return route.continue();
      requests.push(key);
      await wait(100);
      await route.fulfill({ json: { data: routes[key] } });
    });
    try {
      await page.goto(url);
      await page.locator('.staff-product-card').first().click();
      if (i === 0 && process.env.CHECK_DRAFT) {
        await page.waitForTimeout(250);
        await page.reload();
        await page.getByText('Tiếp tục nháp', { exact: true }).click();
        await page
          .locator('.staff-cart-panel')
          .getByText('Nước trái cây 0', { exact: true })
          .first()
          .waitFor();
      }
      await page.locator('.staff-order-desktop-save-btn').click();
      await page.waitForURL('**/pos/orders/local-order');
      await page
        .locator('.staff-cart-panel')
        .getByRole('button', { name: 'Thanh toán', exact: true })
        .click();
      await page.locator('.payment-workspace__submit button:enabled').waitFor();
      await page.getByLabel('Tùy chọn thanh toán').click();
      const pay = page.getByText('Thanh toán không in', { exact: true });
      await pay.waitFor();
      const start = performance.now();
      await pay.evaluate((option) => option.click());
      await page.waitForURL('**/pos/areas**');
      const ms = performance.now() - start;
      assert.equal(requests.filter((k) => k.endsWith('/checkout')).length, 1);
      assert.equal(requests.filter((k) => k.endsWith('/open')).length, 1);
      await wait(175);
      assert.ok(requests.includes('/pos/orders/local-order/quote'));
      if (process.env.CHECK_DRAFT) {
        assert.equal(requests.filter((k) => k.endsWith('/quote')).length, 1);
        assert.ok(!requests.includes('/auth/context'));
      }
      assert.equal(
        await page.evaluate(
          () => Object.keys(sessionStorage).filter((k) => k.startsWith('propos:new-draft:')).length,
        ),
        0,
      );
      assert.deepEqual(errors, []);
      samples.push(ms);
      console.log(Math.round(ms), requests.join(' '));
    } catch (error) {
      console.error((await page.locator('body').innerText()).slice(-400), requests);
      throw error;
    } finally {
      await page.close();
    }
  }
  console.log(
    'Median checkout to areas route (ms)',
    samples.toSorted((a, b) => a - b)[Math.floor(samples.length / 2)],
  );
} finally {
  fixture.kill();
  await browser.close();
}
