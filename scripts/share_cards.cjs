// Render static Open Graph previews from the site's own artwork and web fonts.
'use strict';
const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname, '../public');
const cards = [
  ['home', 'sea', 'A private dream<br>journal for <em>iPhone</em>'],
  ['journal', 'reveal', 'How to keep a<br><em>dream journal</em><br>on iPhone'],
  ['postcard', 'approach', 'Make a seven-<br>second <em>dream<br>postcard</em>'],
  ['privacy', 'reveal', 'Privacy <em>Policy</em>'],
  ['support', 'float', 'Seep <em>Support</em>'],
  ['agents', 'float', 'Seep for <em>agents</em>'],
];

async function render() {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH});
  try {
    fs.mkdirSync(path.join(root, 'assets/share'), {recursive:true});
    const page = await browser.newPage({viewport:{width:1200,height:630}, reducedMotion:'reduce'});
    await page.goto(pathToFileURL(path.join(root, 'index.html')).href);
    await page.addStyleTag({content:`
      .hero { height:630px; display:flex; align-items:center; padding:0 76px; }
      .brand { font-size:58px; gap:15px; }
      .hero h1 { font-size:82px; margin:44px 0; }
      .source { font-size:25px; color:var(--violet); letter-spacing:4px; }
      .arch { position:absolute; right:78px; bottom:0; width:415px; height:530px; }
      .arch img { object-position:50% 38%; }
      .stars { left:-27%; width:152%; }
    `});
    for (const [slug, art, heading] of cards) {
      await page.evaluate(async ({art,heading}) => {
        const hero = document.querySelector('.hero');
        if (document.querySelector('.hero-inner')) {
          const text = document.createElement('div');
          text.append(document.querySelector('.brand'), hero.querySelector('h1'));
          text.insertAdjacentHTML('beforeend','<p class="source">SEEP.IM</p>');
          hero.append(text, hero.querySelector('.arch'));
          hero.querySelector('.hero-inner').remove();
          document.body.replaceChildren(document.querySelector('.symbols'),hero);
        }
        hero.querySelector('h1').innerHTML = heading;
        const image = hero.querySelector('.arch img');
        image.src = 'assets/scenes/' + art + '.webp';
        await image.decode();
        await document.fonts.ready;
      }, {art,heading});
      await page.screenshot({path:path.join(root,'assets/share',slug+'.jpg'),quality:91});
    }
  } finally { await browser.close(); }
}
render().catch(error => { console.error(error); process.exitCode = 1; });
