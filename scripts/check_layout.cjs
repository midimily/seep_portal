'use strict';
// Browser checks against a local server, Pages preview or production.
// Intercept external destinations. Real App Store identity and device handoff
// must be checked separately with a supported storefront.
const {chromium} = require('playwright');
const path = require('node:path');
const assert = require('node:assert/strict');
const base = new URL(process.argv[2] || 'http://127.0.0.1:4173/');
const dir = process.env.SCREEN_DIR;
const store = 'https://apps.apple.com/app/id6849836856';
const read = 'https://read.seep.im/';
const notice = 'https://api.seep.im/v3/enhance/privacy';
const noticeLink = 'main a[href="' + notice + '"]';
const contact = 'mily@qmm.ee';
const sections = {privacy:10, support:14};
const download = 'a[href="' + store + '"]';
const badge = '.hero .actions ' + download;
const appLink = '#app .steps ' + download;
const playerLink = '#player ' + download;
const viewports = [{width:320,height:568}, {width:390,height:844}, {width:1280,height:800}];
const pages = {
  home:'', journal:'guides/keep-a-dream-journal/', postcard:'guides/dream-postcard/',
  privacy:'privacy/', support:'support/', agents:'dreams/for-agents/',
};
const screen = (page, key, fullPage = false) => dir &&
  page.screenshot({path:path.join(dir, key+'.png'),fullPage});

// Playwright's click() scrolls a target into view. Check the original viewport first.
async function inView(page, selector) {
  const link = page.locator(selector);
  assert.equal(await link.count(), 1, selector);
  assert.ok(await link.isVisible(), selector + ' is hidden');
  const issue = await link.evaluate(el => {
    const {left, top, right, bottom} = el.getBoundingClientRect();
    const center = document.elementFromPoint((left+right)/2,(top+bottom)/2);
    if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight || !el.contains(center))
      return {left, top, right, bottom, center:center?.tagName};
    return null;
  });
  assert.equal(issue, null, selector+' must fit without scrolling at '+page.viewportSize().width+'px');
}

async function firstScreen(page) {
  assert.equal(await page.evaluate(() => scrollY), 0);
  for (const selector of ['.hero h1', '.hero .subtitle', badge, '#postcard', '.hero .private']) await inView(page, selector);
  assert.ok(await page.locator(badge+' img').evaluate(img => img.naturalWidth && img.height >= 40));
  assert.equal(await page.locator('.hero .actions a').first().getAttribute('href'), store);
  assert.equal(await page.locator('.hero').getByRole('link', {name: /(?=.*Seep)(?=.*App Store)/i}).count(), 1);
  assert.match(await page.locator('.hero .private').innerText(), /No account needed.*iOS 17\+/);
}

async function tabTo(page, selector) {
  const target = page.locator(selector);
  const limit = await page.locator('a,button,[tabindex]').count() + 1;
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate(el => el === document.activeElement)) {
      assert.ok(await target.evaluate(el => el.matches(':focus-visible')), selector+' lacks visible focus');
      return;
    }
    await page.keyboard.press('Tab');
  }
  assert.fail(selector+' not reachable with Tab');
}

async function checkPolicy(page, key) {
  const main = page.locator('main');
  assert.equal(await main.locator('section').count(), sections[key]);
  const text = await main.innerText();
  assert.match(text,/iPhone 1\.4\.0\b/i);
  for (const phrase of ['Clear reading data', 'Dream Studio', 'OpenAI', 'Send for AI reading']) {
    assert.ok(text.includes(phrase), key+' missing '+phrase);
  }
  // Verify the actual mailto destination and the accessible address, even
  // when the browser can't run Cloudflare's email decoder.
  const emails = main.getByRole('link', {name:contact, exact:true});
  await emails.first().waitFor();
  const count = key==='privacy' ? 2 : 1;
  assert.equal(await emails.count(), count);
  assert.equal(await page.locator('a[href^="mailto:"]').count(), count);
  for (let i=0; i<count; i++) {
    const link = emails.nth(i);
    assert.ok(await link.isVisible());
    assert.equal((await link.innerText()).trim(), contact);
    assert.equal(await link.getAttribute('href'), 'mailto:'+contact);
  }
  if (key==='privacy') {
    const link = page.locator(noticeLink);
    assert.equal(await link.count(),1);
    assert.ok(await link.isVisible());
    assert.match(await link.innerText(), /notice/i);
  }
}

async function checkParagraphs(page, key) {
  const clipped = await page.locator('main section p').evaluateAll(items =>
    items.filter(p => !p.clientHeight || p.scrollHeight > p.clientHeight + 1 ||
      p.scrollWidth > p.clientWidth + 1 || getComputedStyle(p).visibility !== 'visible')
      .map(p => p.closest('section').querySelector('h2')?.innerText));
  assert.deepEqual(clipped, [], key+' clipped paragraphs at '+page.viewportSize().width+'px');
}

async function play(page, clip, media) {
  await inView(page, playerLink);
  await page.waitForFunction(name => {
    const v = document.querySelector('#player video');
    return v.currentSrc.endsWith('/'+name+'.mp4') && v.currentTime > 0;
  }, clip);
  assert.ok(media.length && media.every(url => url==='/assets/postcards/'+clip+'.mp4'), clip);
  const video = page.locator('#player video');
  assert.ok(await video.evaluate(v => v.muted && Math.abs(v.duration - 7)<.1));
  if (clip==='closer' || clip==='farther') {
    assert.equal(await page.locator('.directions [aria-pressed=true]').getAttribute('data-direction'),clip);
  }
  // Exercise the real ended event even on static servers without range support.
  await video.evaluate(v => {v.playbackRate=8;});
  await page.waitForFunction(() => document.querySelector('#player video').ended);
  await inView(page, playerLink);
  await video.evaluate(v => {v.playbackRate=1;});
}

async function check() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  try {
    const errors = [], media = [], outgoing = [];
    let failVideo = false;
    async function newPage(javaScriptEnabled) {
      const context = await browser.newContext({javaScriptEnabled, reducedMotion:'reduce', viewport:viewports[0]});
      await context.route('**/*', route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== base.origin) {
          outgoing.push([url.href, req.isNavigationRequest(), req.headers().referer]);
          const body = url.origin===new URL(read).origin ?
            '<a href="'+base.href+'#app">Seep for iPhone</a>' : '<title>External destination</title>';
          return route.fulfill({body,contentType:'text/html'});
        }
        if (url.pathname.endsWith('.mp4')) {
          media.push(url.pathname);
          if (failVideo) return route.abort();
          if (!javaScriptEnabled && req.isNavigationRequest()) {
            return route.fulfill({body:'Direct video navigation',contentType:'text/plain'});
          }
        }
        return route.continue();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
      return page;
    }
    const page = await newPage(true);
    async function leave(tab, trigger, target) {
      assert.deepEqual(outgoing, []);
      await Promise.all([tab.waitForURL(target), trigger()]);
      assert.deepEqual(outgoing.splice(0),[[target,true,undefined]]);
    }
    async function visitNotice(tab) {
      const privacy = tab.url();
      await tabTo(tab, noticeLink);
      await leave(tab,()=>tab.keyboard.press('Enter'),notice);
      await tab.goBack();
      assert.equal(tab.url(),privacy);
      await checkPolicy(tab,'privacy');
    }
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
      if (key in sections) await checkPolicy(page,key);
      if (key==='home' || key==='journal' || key==='postcard') {
        const copy = await page.locator(key==='home' ? '.storage' : '.instructions').innerText();
        assert.match(copy,/Dream Studio/);
        if (key==='home') {
          assert.match(copy,/Seep Guru/);
          assert.match(copy,/OpenAI/);
        }
      }
      const readerLinks = page.locator('a[href^="'+read+'"]');
      assert.ok(await readerLinks.evaluateAll(links => links.every(link =>
        !link.textContent.includes('↗') && [...link.querySelectorAll('svg')].every(svg =>
          svg.closest('[aria-hidden=true]') && getComputedStyle(svg).stroke===getComputedStyle(link).color))));
      for (const viewport of viewports) {
        await page.setViewportSize(viewport);
        await page.evaluate(async () => {
          await Promise.all(Array.from(document.images, img => img.decode()));
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        const size = await page.evaluate(() => document.documentElement.scrollWidth);
        assert.equal(size,viewport.width, key+' layout at '+viewport.width);
        if (key in sections) await checkParagraphs(page,key);
        if (key==='home') {
          await firstScreen(page);
          await screen(page,'hero-'+viewport.width);
        }
        await screen(page, key+'-'+viewport.width, true);
      }
      assert.deepEqual(media, [], 'Unexpected media load on '+key);
      assert.deepEqual(outgoing, [], 'Unexpected cross-site request on '+key);
      await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => document.activeElement.matches(':focus-visible')));
      if (key==='privacy') await visitNotice(page);
      if (key==='home') {
        await tabTo(page,badge);
        await leave(page,()=>page.keyboard.press('Enter'),store);
        await page.goBack();
        assert.equal(page.url(),url);
        assert.ok(await page.locator('footer '+download).isVisible());
        assert.ok(await page.locator(appLink).evaluate(link => {
          const before = (a,b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
          return before(document.querySelector('#app h2'),link) && before(link,document.querySelector('#app .modes'));
        }), 'Download must follow the App heading and precede the step controls');
        for (const tab of ['Explore','Keep','Write']) {
          await page.getByRole('button',{name:tab,exact:true}).click();
          assert.equal(await page.locator('.phone img:visible').count(),1);
          assert.equal(await page.locator('.guide-links a:visible').count(),2);
          assert.ok(await page.locator(appLink).isVisible());
        }
      }
      if (key==='journal' || key==='postcard') {
        await page.locator('.instructions '+download).click({trial:true});
      }
      if (key==='home' || key==='postcard') {
        const clips = key==='home' ?
          [['#postcard','farther',1], ['[data-postcard=forest]','forest',0], ['[data-postcard=city]','city',2]] :
          [['[data-clip=closer]','closer',1], ['[data-clip=farther]','farther',0]];
        for (const [selector,clip,index] of clips) {
          await page.setViewportSize(viewports[index]);
          media.length = 0;
          const opener = page.locator(selector);
          await opener.focus();
          await page.keyboard.press('Enter');
          await play(page,clip,media);
          await screen(page,key+'-'+clip+'-'+viewports[index].width);
          if (index===1) {
            media.length=0;
            await page.locator('.directions [aria-pressed=false]').click();
            await play(page,clip==='farther'?'closer':'farther',media);
          }
          await page.locator(playerLink).click({trial:true});
          await page.keyboard.press('Escape');
          await page.locator('dialog').waitFor({state:'hidden'});
          assert.ok(await opener.evaluate(link => link===document.activeElement));
        }
        await page.setViewportSize(viewports[1]);
        failVideo=true;
        await page.locator(key==='home'?'#postcard':'[data-clip=farther]').click();
        await page.locator('.problem').waitFor();
        assert.equal(await page.locator('.problem a').getAttribute('href'),base.href+'assets/postcards/farther.mp4');
        await inView(page,playerLink);
        await screen(page,key+'-error-390');
        if (key==='home') {
          await leave(page,()=>page.locator(playerLink).click(),store);
          await page.goBack();
        } else {
          await page.locator('.close').click();
        }
        failVideo=false;
        assert.deepEqual(outgoing, []);
        await leave(page,()=>page.locator(key==='home'?'#nightly-open':'a[href^="https://read."]').first().click(),
          read+(key==='home'?'':'series/pocket-worlds/'));
      }
      assert.deepEqual(outgoing, []);
      console.log('OK',key,'320×568, 390×844, 1280×800');
    }
    // Use intercepted reader origins to check deep links and history without
    // making a real reader or store request or depending on the live catalog.
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      const source = viewport.width===320 ? read : read+'dreams/pw-16-v1/';
      await page.goto(source);
      assert.deepEqual(outgoing.splice(0),[[source,true,undefined]]);
      await page.getByRole('link',{name:'Seep for iPhone'}).click();
      await page.waitForURL(base.href+'#app');
      await page.evaluate(() => document.fonts.ready);
      await inView(page,appLink);
      await inView(page,'#app a[href="'+read+'"]');
      assert.match(await page.locator('#app').innerText(),/four stories offline/i);
      await screen(page,'app-'+viewport.width);
      if (viewport.width===390) {
        await leave(page,()=>page.locator(appLink).click(),store);
        await page.goBack();
        assert.equal(page.url(),base.href+'#app');
      }
      assert.deepEqual(outgoing, []);
      await page.goBack();
      assert.equal(page.url(),source);
      assert.deepEqual(outgoing.splice(0),[[source,true,undefined]]);
    }
    const offline = await newPage(false);
    for (const key of Object.keys(sections)) {
      await offline.goto(new URL(pages[key],base).href);
      await checkPolicy(offline,key);
      if (key==='privacy') await visitNotice(offline);
      assert.deepEqual(outgoing, []);
    }
    for (const key of ['home','journal','postcard']) {
      media.length = 0;
      await offline.goto(new URL(pages[key],base).href);
      assert.ok(await offline.locator('h1').isVisible());
      if(key==='home') {
        await firstScreen(offline);
        assert.equal(await offline.locator('.guide-links a:visible').count(),2);
        assert.equal(await offline.locator('#postcard').getAttribute('href'),'assets/postcards/farther.mp4');
        assert.deepEqual(media,[]);
        await offline.locator('#postcard').click();
        assert.deepEqual(media,['/assets/postcards/farther.mp4']);
        await offline.goBack();
        media.length=0;
      }
      if(key==='postcard') assert.equal(await offline.locator('.samples a[href$=".mp4"]:visible').count(),2);
      assert.deepEqual(media,[]);
      await leave(offline,()=>offline.locator(key==='home'?badge:'.instructions '+download).click(),store);
    }
    assert.deepEqual(errors, []);
    console.log('OK first screen, reader history, 1.4.0 contacts and notice with/without JS, playback, errors, focus and referrer');
  } finally { await browser.close(); }
}
check().catch(e=>{console.error(e); process.exitCode=1;});
