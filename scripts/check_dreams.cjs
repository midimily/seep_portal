// Offline test of the edge redirect and the static fallback, without a reader API.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const portal = 'https://seep.im';
const read = 'https://read.seep.im';
const root = path.join(__dirname, '../public');
const source = 'utm_source=chatgpt.com';
const cases = [['', read + '/'], ['?' + source, read + '/']];
const issues = {
  nt: [1, 2, 3, 4, 5, 6, 7],
  pw: [1, 2, 3, 4, 5, 9, 10, 99, 100, 101, 999, 1000, 9999, 10000],
};
for (const [series, numbers] of Object.entries(issues)) {
  for (const i of numbers) {
    const id = series + '-' + String(i).padStart(2, '0') + '-v1';
    for (const query of [`edition=${id}`, `edition=${id}&via=agent`,
      `edition=${id}&${source}`, `${source}&edition=${id}&via=agent`]) {
      cases.push(['?' + query, read + '/dreams/' + id + '/']);
    }
  }
}
const rejected = ['?edition=nt-08-v1', '?edition=pw-00-v1', '?edition=', '?edition=//example.invalid/',
  '?edition=pw-1-v1', '?edition=pw-001-v1', '?edition=pw-0100-v1', '?edition=pw-10001-v1',
  '?edition=pw-99999-v1', '?edition=pw-100000-v1', '?edition=pw-100-v2', '?edition=nt-100-v1',
  '?via=agent', '?edition=nt-01-v1&via=x', '?edition=nt-01-v1&via=agent&via=agent',
  '?edition=nt-01-v1&edition=pw-02-v1', '?edition=pw-02-v1&id=2', '?edition=pw-02-v1%2F..'];
rejected.push('?' + source + '&' + source, '?utm_source=', '?utm_source=CHATGPT.COM',
  '?utm_source=chatgpt.com.example', '?utm_source=other&edition=nt-01-v1',
  ...['choice=1', 'user=1', 'redirect=https://example.invalid/', 'extra=1', 'via=web',
    'edition=pw-16-v1', 'utm_source=other', source].map(key => '?edition=pw-16-v1&' + source + '&' + key),
  ...rejected.map(query => query + '&' + source));

async function check() {
  // Keep the runnable example in the agent guide in sync with both resolvers.
  const guide = fs.readFileSync(path.join(root, 'dreams/for-agents/index.html'), 'utf8');
  const example = new RegExp(guide.match(/if \(!\/(.+)\/\.test\(id\)\)/)[1]);
  const {destination} = await import('../public/dreams/nightly.js');
  for (let i = 1; i <= 10000; ++i) {
    const id = 'pw-' + String(i).padStart(2, '0') + '-v1';
    assert.ok(example.test(id), id);
    assert.equal(destination(new URLSearchParams({edition: id})), read + '/dreams/' + id + '/');
  }
  for (const [query, target] of cases) {
    const params = new URLSearchParams(query);
    if (params.has('edition')) assert.ok(example.test(params.get('edition')));
    const original = params.toString();
    assert.equal(destination(params), target);
    assert.equal(params.toString(), original);
  }
  for (const query of rejected) {
    const params = new URLSearchParams(query);
    if (params.size === 1 && params.has('edition')) assert.ok(!example.test(params.get('edition')), query);
  }
  const {onRequest} = await import('../functions/dreams/index.js');
  assert.equal((await import('../functions/dreams/index.html.js')).onRequest, onRequest);
  const edge = (url, method='GET') => onRequest({request:new Request(portal + url, {method}), next:() => null});
  const paths = ['/dreams', '/dreams/', '/dreams/index.html'];
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, '_routes.json'))).include, paths);
  for (const entry of paths) {
    for (const method of ['GET', 'HEAD']) {
      for (const [query, target] of cases) {
        const response = await edge(entry + query, method);
        assert.equal(response.status, 308);
        assert.equal(response.headers.get('Location'), target);
        assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
        assert.equal(response.headers.get('Cache-Control'), 'no-store');
      }
      for (const query of rejected) assert.equal(await edge(entry + query, method), null);
    }
  }
  assert.equal(await edge('/guides/dream-postcard/'), null);
  assert.equal(await edge('/guides/keep-a-dream-journal/'), null);
  assert.equal(await edge('/dreams/for-agents/'), null);
  assert.equal(await edge('/dreams/', 'POST'), null);
  const executablePath = process.env.CHROME_PATH || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
  const browser = await chromium.launch({executablePath});
  try {
    const ctx = await browser.newContext({viewport: {width: 375, height: 812}, reducedMotion: 'reduce'});
    const visits = [], errors = [];
    const serve = route => {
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
    };
    await ctx.route('**/*', serve);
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
    const plain = await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:640}});
    await plain.route('**/*', serve);
    await plain.goto(portal + '/dreams/?edition=pw-16-v1&' + source);
    assert.equal(await plain.getAttribute('#continue', 'href'), read + '/');
    assert.ok(await plain.locator('#continue').isVisible());
    assert.match(await plain.innerText('main'), /enable JavaScript/);
    assert.deepEqual(visits, []);
    assert.deepEqual(errors, []);
    console.log('OK agent example and 10,000 IDs,', cases.length, 'edge and browser routes,',
      rejected.length, 'rejected queries, no reader fetches');
  } finally { await browser.close(); }
}
check().catch(e => {console.error(e); process.exitCode=1});
