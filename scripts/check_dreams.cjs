// Offline integration test. Browser requests are fulfilled from local files only.
// Optional argument: a generated Seep Read tree with at least two published editions.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const portal = 'https://seep.im';
const read = 'https://read.seep.im';
const root = path.join(__dirname, '../public');
const fixtures = {};

function sample(n) {
  const id = 'nt-0' + n + '-v1';
  return {
    schema: 'seep-edition/1', series_id: 'night-train', locale: 'en', edition_id: id, issue_no: n,
    author: 'Seep Dreamer', source_kind: 'official_ai', title: 'A fixture ' + n,
    published_at: '2000-01-01T22:00:00Z', canonical_url: read + '/dreams/' + id + '/',
    api_url: read + '/v1/editions/' + id + '.json', summary: 'A sample.', beats: ['A sample.', 'Again?'],
    choices: [{ id: 'a', label: 'Yes', feedback: 'First' }, { id: 'b', label: 'No', feedback: 'Second' }],
    previous: n === 2 ? { edition_id: 'nt-01-v1', openings: { a: 'Opening A', b: 'Opening B' } } : null,
  };
}

const index = { schema: 'seep-index/1', series_id: 'night-train', locale: 'en' };
if (process.argv[2]) {
  for (const name of ['latest', 'archive']) {
    fixtures[name] = JSON.parse(fs.readFileSync(path.join(process.argv[2], 'v1', name + '.json')));
  }
  const combined = path.join(process.argv[2], 'v1/library.json');
  if (fs.existsSync(combined)) fixtures.library = JSON.parse(fs.readFileSync(combined));
  for (const info of (fixtures.library || fixtures.archive).editions) {
    const name = 'editions/' + info.edition_id;
    assert.match(name, /^editions\/(?:nt-0[1-7]|pw-[0-9]{2})-v1$/);
    fixtures[name] = JSON.parse(fs.readFileSync(path.join(process.argv[2], 'v1', name + '.json')));
  }
} else {
  fixtures.latest = { ...index, edition: sample(2) };
  fixtures.archive = { ...index, editions: [sample(2), sample(1)] };
  for (const i of [1, 2]) fixtures['editions/nt-0' + i + '-v1'] = sample(i);
}
const first = fixtures['editions/nt-01-v1'];
const second = fixtures['editions/nt-02-v1'];

async function check(browser, width) {
  let mode = 'normal';
  const page = await browser.newPage({ viewport: { width, height: 920 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(3500);
  const problems = [];
  const apiRequests = [];
  page.on('pageerror', e => problems.push(String(e)));
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== 'GET') problems.push(request.method());
    if (url.origin === portal) {
      const file = path.join(root, url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
      if (file.startsWith(root + '/') && fs.existsSync(file)) return route.fulfill({path: file});
    }
    if (url.origin === read) {
      if (request.headers().referer || request.headers().cookie || url.search) problems.push('unexpected API data');
      if (/^\/art\/pw-[0-9]{2}-v1\.svg$/.test(url.pathname)) {
        return route.fulfill({path:path.join(process.argv[2], url.pathname)});
      }
      const key = url.pathname.slice(4, -5);
      apiRequests.push(key);
      const headers = { 'Access-Control-Allow-Origin': portal };
      if (mode === 'offline') return route.abort();
      if (mode === 'empty') return route.fulfill({headers, json: {...index, schema:key === 'library' ? 'seep-library/1' : index.schema, edition:null, editions:[]}});
      if (mode === 'wrong' && key.startsWith('editions/')) return route.fulfill({headers, json:second});
      if (fixtures[key]) return route.fulfill({headers, json:fixtures[key]});
      return route.fulfill({headers, status:404, body:''});
    }
    problems.push(url.href);
    return route.abort();
  });
  const fit = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const snap = async name => {
    await fit();
    if (process.env.SCREEN_DIR) await page.screenshot({path: path.join(process.env.SCREEN_DIR, name + '-' + width + '.png'), fullPage: true});
  };
  await page.goto(portal + '/');
  await page.waitForSelector('#nightly-teaser');
  const featured = fixtures.library?.editions[0] || fixtures.latest.edition;
  assert.equal(await page.textContent('#nightly-line'), '“' + featured.summary + '”');
  assert.equal(new URL(await page.locator('#nightly-open').evaluate(el => el.href)).searchParams.get('edition'), featured.edition_id);
  await snap('home');
  assert.equal(await page.getAttribute('#nightly-teaser .library-link','href'), read + '/');
  for (const row of fixtures.library?.editions || []) {
    if (row.series_id !== 'pocket-worlds') continue;
    const item = fixtures['editions/' + row.edition_id];
    await page.goto(portal + '/dreams/?edition=' + row.edition_id);
    await page.waitForSelector('#story-art');
    assert.equal(await page.getAttribute('#same-story','href'),item.canonical_url);
    assert.equal(await page.getAttribute('#source','href'),item.canonical_url);
    assert.equal(await page.textContent('#series'),'Pocket Worlds');
    for (const ch of item.choices) {
      await page.click('#answers [data-id="' + ch.id + '"]');
      assert.equal(await page.textContent('#answer'),ch.feedback);
    }
    await page.click('#clear-choices');
    if (row === featured) await snap('world');
    await fit();
  }
  await page.goto(portal + '/dreams/for-agents/');
  await snap('guide');
  const reader = portal + '/dreams/?edition=';
  for (const i of [0, 1]) {
    await page.goto(reader + first.edition_id + '&via=agent');
    await page.waitForSelector('#edition');
    assert.equal(page.url(), reader + first.edition_id);
    assert.equal(await page.getAttribute('[rel=canonical]', 'href'), first.canonical_url);
    assert.deepEqual(await page.locator('#lines p').allTextContents(), first.beats);
    await page.waitForSelector('#next-night');
    const before = apiRequests.length;
    await page.locator('#answers button').nth(i).click();
    assert.equal(await page.textContent('#answer'), first.choices[i].feedback);
    assert.equal(apiRequests.length, before);
    await page.click('#next-night');
    await page.waitForSelector('#echo');
    assert.equal(await page.textContent('#echo'), second.previous.openings[first.choices[i].id]);
    if (!i) await snap('reader');
    await page.evaluate(() => localStorage.setItem('other', 'keep'));
    await page.click('#clear-choices');
    assert.equal(await page.locator('#echo').isVisible(), false);
    assert.equal(await page.evaluate(() => localStorage.getItem('other')), 'keep');
  }
  // Check both complete paths, including every available opening and all feedback.
  for (const i of [0, 1]) {
    let last;
    for (const item of fixtures.archive.editions.slice().reverse()) {
      const edition = fixtures['editions/' + item.edition_id];
      await page.goto(reader + item.edition_id);
      await page.waitForSelector('#edition');
      assert.equal(await page.textContent('#ending'), item.title);
      assert.equal(await page.getAttribute('#source', 'href'), item.canonical_url);
      assert.deepEqual(await page.locator('#lines p').allTextContents(), edition.beats);
      if (last) assert.equal(await page.textContent('#echo'), edition.previous.openings[last.choices[i].id]);
      const choice = page.locator('#answers button').nth(i);
      assert.equal(await choice.textContent(), edition.choices[i].label);
      await choice.click();
      assert.equal(await page.textContent('#answer'), edition.choices[i].feedback);
      await fit();
      last = edition;
    }
    await page.click('#clear-choices');
  }
  await page.goto(reader + first.edition_id + '&edition=nt-02-v1');
  assert.match(await page.textContent('#load-status'), /invalid/);
  mode = 'wrong';
  await page.goto(reader + first.edition_id);
  await page.waitForFunction(() => document.querySelector('#load-status').textContent.includes('unavailable'));
  mode = 'empty';
  await page.goto(portal + '/dreams/');
  await page.waitForFunction(() => document.querySelector('#load-status').textContent.includes('not available'));
  mode = 'offline';
  await page.goto(portal + '/');
  await page.waitForLoadState('networkidle');
  assert.equal(await page.isVisible('#nightly-teaser'), false);
  assert.equal(await page.isVisible('#app'), true);
  mode = 'normal';
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get(){throw Error('blocked');} }));
  await page.goto(reader + first.edition_id);
  await page.click('#answers button:first-child');
  assert.equal(await page.textContent('#answer'), first.choices[0].feedback);
  assert.match(await page.textContent('#choice-note'), /unavailable/);
  assert.deepEqual(problems, []);
  await page.close();
  console.log(width, 'px OK');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    for (const width of [1280, 390, 320]) await check(browser, width);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
