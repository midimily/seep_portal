'use strict';
// Standalone render checks against a local server, Pages preview or production.
const {chromium} = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const base = new URL(process.argv[2] || 'http://127.0.0.1:4173/');
const dir = process.env.SCREEN_DIR;
const pages = {
  home:'', journal:'guides/keep-a-dream-journal/', postcard:'guides/dream-postcard/',
  privacy:'privacy/', support:'support/', agents:'dreams/for-agents/',
};
const screen = (page, key) => dir && page.screenshot({path:path.join(dir, key+'.png'),fullPage:true});

async function check() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  try {
    const context = await browser.newContext({reducedMotion:'reduce'});
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [], media = [], outgoing = [];
    let failVideo = false;
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
    await context.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== base.origin) {
        outgoing.push([url.href, req.isNavigationRequest(), req.headers().referer]);
        return route.fulfill({body:'<title>External destination</title>',contentType:'text/html'});
      }
      if (url.pathname.endsWith('.mp4')) {
        media.push(url.pathname);
        if (failVideo) return route.abort();
      }
      return route.continue();
    });
    for (const [key, slug] of Object.entries(pages)) {
      const url = new URL(slug,base).href;
      media.length = 0;
      await page.goto(url);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images, img => {img.loading='eager'; return img.decode();}));
      });
      assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), 'https://seep.im/'+slug);
      assert.equal(await page.locator('h1').count(),1);
      if (['privacy','support'].includes(key)) {
        await page.locator('a[href="mailto:mily@qmm.ee"]').first().waitFor();
        assert.equal(await page.locator('a[href="mailto:mily@qmm.ee"]').count(),key==='privacy'?2:1);
      }
      for (const width of [320,390,1280]) {
        await page.setViewportSize({width,height:width===320?660:844});
        await page.evaluate(async () => {
          await Promise.all(Array.from(document.images, img => img.decode()));
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        const size = await page.evaluate(() => document.documentElement.scrollWidth);
        assert.equal(size,width, key+' layout at '+width);
        await screen(page, key+'-'+width);
      }
      assert.deepEqual(media, [], 'Unexpected media load on '+key);
      assert.deepEqual(outgoing, [], 'Unexpected cross-site request on '+key);
      await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => document.activeElement.matches(':focus-visible')));
      if (key==='home') {
        for (const tab of ['Explore','Keep','Write']) {
          await page.getByRole('button',{name:tab,exact:true}).click();
          assert.equal(await page.locator('.phone img:visible').count(),1);
          assert.equal(await page.locator('.guide-links a:visible').count(),2);
        }
      }
      if (key==='home' || key==='postcard') {
        await page.setViewportSize({width:390,height:844});
        const opener = page.locator(key==='home'?'#postcard':'[data-clip=closer]');
        await opener.focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.querySelector('video').currentTime > 0);
        const clip = key==='home'?'farther':'closer';
        assert.ok(media.every(url => url==='/assets/postcards/'+clip+'.mp4') && media.length);
        assert.ok(await page.locator('video').evaluate(v => v.muted && Math.abs(v.duration - 7)<.1));
        assert.ok(await page.locator('.directions [aria-pressed=true]').getAttribute('data-direction')===clip);
        await page.locator('.directions [aria-pressed=false]').click();
        await page.waitForFunction(() => document.querySelector('video').currentTime > 0);
        await page.keyboard.press('Escape');
        await page.locator('dialog').waitFor({state:'hidden'});
        assert.ok(await opener.evaluate(link => link===document.activeElement));
        if (key==='postcard') {
          failVideo=true;
          await page.locator('[data-clip=farther]').click();
          await page.locator('.problem').waitFor();
          assert.equal(await page.locator('.problem a').getAttribute('href'),base.href+'assets/postcards/farther.mp4');
          if (dir) await page.screenshot({path:path.join(dir,'postcard-error-390.png')});
          await page.locator('.close').click();
          failVideo=false;
        }
      }
      assert.deepEqual(outgoing, []);
      if (key==='home' || key==='postcard') {
        await page.locator(key==='home'?'#nightly-open':'a[href^="https://read."]').first().click();
        assert.deepEqual(outgoing.splice(0),[['https://read.seep.im/'+(key==='home'?'':'series/pocket-worlds/'),true,undefined]]);
      }
      console.log('OK',key,'320, 390, 1280');
    }
    assert.deepEqual(errors, []);
    const offline = await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:680}});
    for (const key of ['home','journal','postcard']) {
      await offline.goto(new URL(pages[key],base).href);
      assert.ok(await offline.locator('h1').isVisible());
      if(key==='home') assert.equal(await offline.locator('.guide-links a:visible').count(),2);
      if(key==='postcard') assert.equal(await offline.locator('.samples a[href$=".mp4"]:visible').count(),2);
    }
    console.log('OK no-script navigation, on-demand silent playback, errors, focus and referrer');
  } finally { await browser.close(); }
}
check().catch(e=>{console.error(e);process.exitCode=1;});
