import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { once } from 'node:events';

const root = resolve(process.argv[2] ?? 'dist/client');
const runs = Number(process.argv[3] ?? 7);
const thumb = await readFile('public/image/mascot/base/robot-body-core.webp');
const catalog = Array.from({ length: 500 }, (_, i) => ({
  productId: 'p' + i,
  productName: 'Nước trái cây ' + i,
  productType: 'QUANTITY',
  avatarType: 'IMAGE',
  mediaId: 'img' + i,
  categoryId: 'c' + Math.floor(i / 50),
  categoryName: 'Nhóm ' + Math.floor(i / 50),
  unitName: 'Ly',
  isPopular: i < 3,
  variants: [{ id: 'v' + i, name: 'Mặc định', salePriceVnd: 20000, promptPrice: 0 }],
}));
const context = {
  storeId: 's',
  storeName: 'Local',
  employeeId: 'e',
  employeeName: 'Local',
  permissions: ['order.create', 'order.manage', 'table.view'],
  capabilities: { posRealtime: false },
};
const auth = {
  actor: { kind: 'EMPLOYEE', id: 'e', storeId: 's', displayName: 'Local' },
  csrfToken: 'fixture',
};
const api = {
  '/app/bootstrap': { auth, pos: { context, overview: null } },
  '/auth/context': auth,
  '/pos/context': context,
  '/pos/catalog': catalog,
  '/pos/overview': { orders: [], tables: [] },
  '/pos/broadcasts/active': null,
  '/pos/qr-orders/audit': { items: [], retentionDays: 3 },
  '/pos/qr-orders/summary': {
    guestOrders: [],
    tableOpenRequests: [],
    serviceRequests: [],
    counts: { guestOrders: 0, tableOpenRequests: 0, serviceRequests: 0 },
  },
};
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/v1/media/')) {
    setTimeout(() => {
      res.writeHead(200, {
        'Content-Type': 'image/webp',
        'Cache-Control': 'private, max-age=86400, immutable',
        Vary: 'Cookie',
      });
      res.end(thumb);
    }, 80);
    return;
  }
  if (path.startsWith('/api/')) {
    const key = path.slice('/api/v1'.length);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: Object.hasOwn(api, key) ? api[key] : [] }));
    return;
  }
  const file = resolve(root, '.' + (path.startsWith('/pos/') ? '/index.html' : path));
  if (!file.startsWith(root + '/')) {
    res.writeHead(403).end();
    return;
  }
  try {
    const bytes = await readFile(file);
    res.writeHead(200, {
      'Content-Type':
        {
          '.html': 'text/html',
          '.js': 'text/javascript',
          '.css': 'text/css',
          '.png': 'image/png',
          '.mp3': 'audio/mpeg',
          '.webp': 'image/webp',
        }[extname(file)] ?? 'application/octet-stream',
    });
    res.end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url =
  'http://127.0.0.1:' + server.address().port + '/pos/orders/new?type=TAKEAWAY&view=products';
if (process.env.SERVE_ONLY) {
  console.log(url);
  await once(server, 'close');
}
const browser = await chromium.launch({ channel: 'chrome' });
const samples = [];
try {
  for (let i = 0; i < runs; i++) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    });
    page.on('pageerror', (error) => console.error(error.message));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU_RATE ?? 4) });
    await page.addInitScript(() => {
      localStorage.setItem('propos:push:user-disabled', 'true');
      window.metrics = { cls: 0 };
      const firstRows = '.staff-product-compact-row img';
      const checkImages = () => {
        const imgs = [...document.querySelectorAll(firstRows)].slice(0, 6);
        if (imgs.length === 6 && imgs.every((img) => img.naturalWidth > 0))
          window.metrics.sixImages = performance.now();
        else requestAnimationFrame(checkImages);
      };
      requestAnimationFrame(checkImages);
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) window.metrics.cls += e.value;
      }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.metrics.lcp = e.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      const observer = new MutationObserver(() => {
        const img = document.querySelector('.staff-product-compact-row img');
        if (!img) return;
        observer.disconnect();
        window.metrics.menu = performance.now();
        img.decode().then(() => {
          window.metrics.firstImage = performance.now();
        });
      });
      observer.observe(document, { childList: true, subtree: true });
    });
    await page.goto(url);
    try {
      await page.waitForFunction(
        () => window.metrics.firstImage > 0 && window.metrics.sixImages > 0,
        null,
        { timeout: 5000 },
      );
    } catch (e) {
      console.error((await page.locator('body').innerText()).slice(0, 550));
      throw e;
    }
    await page.waitForTimeout(400);
    const sample = await page.evaluate(async () => {
      const rows = document.querySelectorAll('.staff-product-compact-row').length;
      const images = performance
        .getEntriesByType('resource')
        .filter((e) => e.name.includes('/media/')).length;
      const start = performance.now();
      await new Promise((done, fail) => {
        const timeout = setTimeout(() => fail(new Error('Quantity did not change')), 2500);
        const observer = new MutationObserver(() => {
          if (!document.querySelector('.staff-product-compact-stepper__count')) return;
          clearTimeout(timeout);
          observer.disconnect();
          done();
        });
        observer.observe(document.body, { childList: true, subtree: true });
        document.querySelector('.staff-product-compact-add-btn').click();
      });
      return { ...window.metrics, rows, images, tap: performance.now() - start };
    });
    const list = page.locator('.staff-product-picker-mobile__products-list');
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.getByLabel('Chọn Nước trái cây 499', { exact: true }).waitFor({ timeout: 2500 });
    await page.locator('.staff-product-picker-mobile__search input').fill('499');
    await page.waitForFunction(
      () => document.querySelectorAll('.staff-product-compact-row').length === 1,
    );
    await page
      .locator('.staff-product-picker-mobile__search .ant-input-clear-icon')
      .first()
      .click({ timeout: 2000 });
    await page.getByLabel('Giảm Nước trái cây 0', { exact: true }).waitFor({ timeout: 2500 });
    samples.push(sample);
    console.log(sample);
    await page.close();
  }
  console.log(
    'Chromium',
    browser.version(),
    'median',
    Object.fromEntries(
      Object.keys(samples[0]).map((k) => [
        k,
        samples.map((r) => r[k]).toSorted((a, b) => a - b)[Math.floor(samples.length / 2)],
      ]),
    ),
  );
} finally {
  server.close();
  await browser.close();
}
