// Offline test of the edge redirect and the static fallback, without a reader API.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const portal = 'https://seep.im';
const read = 'https://read.seep.im';
const root = path.join(__dirname, '../public');
const cases = [['', read + '/']];
for (const [series, count] of [['nt', 7], ['pw', 5]]) {
  for (let i = 1; i <= count; ++i) {
    const id = series + '-0' + i + '-v1';
    for (const suffix of ['', '&via=agent']) {
      cases.push(['?edition=' + id + suffix, read + '/dreams/' + id + '/']);
    }
  }
}
const rejected = ['?edition=nt-08-v1', '?edition=pw-00-v1', '?edition=', '?edition=//example.invalid/',
  '?via=agent', '?edition=nt-01-v1&via=x', '?edition=nt-01-v1&via=agent&via=agent',
  '?edition=nt-01-v1&edition=pw-02-v1', '?edition=pw-02-v1&id=2', '?edition=pw-02-v1%2F..'];

async function check() {
  const {onRequest} = await import('../functions/dreams/index.js');
  const edge = (url, method='GET') => onRequest({request:new Request(portal + url, {method}), next:() => null});
  for (const [query, target] of cases) {
    const response = await edge('/dreams/' + query);
    assert.equal(response.status, 308);
    assert.equal(response.headers.get('Location'), target);
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
  }
  for (const query of rejected) assert.equal(await edge('/dreams/' + query), null);
  assert.equal(await edge('/dreams/for-agents/'), null);
  assert.equal(await edge('/dreams/', 'POST'), null);
  const executablePath = process.env.CHROME_PATH || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
  const browser = await chromium.launch({executablePath});
  try {
    const ctx = await browser.newContext({viewport: {width: 375, height: 812}, reducedMotion: 'reduce'});
    const visits = [], errors = [];
    await ctx.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === read && req.isNavigationRequest()) {
        visits.push([url.href, req.headers().referer]);
        return route.fulfill({contentType: 'text/html', body: '<title>Seep Read</title>'});
      }
      const file = path.join(root, url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
      if (url.origin === portal && fs.existsSync(file)) return route.fulfill({path:file});
      errors.push(url.href);
      return route.abort();
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(4000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(portal + '/');
    assert.deepEqual(visits, []);
    assert.equal(await page.locator('html').evaluate(el => el.scrollWidth <= innerWidth), true);
    if (process.env.SCREEN_DIR) {
      for (const width of [375, 1280]) {
        await page.setViewportSize({width,height:812});
        await page.locator('#nightly-teaser').screenshot({path:path.join(process.env.SCREEN_DIR,'gateway-'+width+'.png')});
      }
    }
    await page.locator('#nightly-open').click();
    assert.deepEqual(visits.pop(), [read + '/', undefined]);
    for (const [query, target] of cases) {
      await page.goto(portal + '/dreams/' + query + '#old', {waitUntil:'commit'});
      await page.waitForURL(target);
      assert.deepEqual(visits.pop(), [target, undefined]);
    }
    for (const query of rejected) {
      await page.goto(portal + '/dreams/' + query);
      assert.match(await page.innerText('#status'), /unexpected parameters/);
    }
    await page.goto(portal + '/dreams/for-agents/');
    assert.ok(!(await page.content()).includes('via=agent'));
    assert.deepEqual(visits, []);
    assert.deepEqual(errors, []);
    console.log('OK static portal, 25 edge and browser routes, 10 rejected queries, no reader fetches');
  } finally { await browser.close(); }
}
check().catch(e => {console.error(e); process.exitCode=1});
