"""Import Seep's English App Store pages. Keep their offline, self-contained layout."""
from argparse import ArgumentParser
from html import escape
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
RELEASE = '1.4.0'
SOURCE = ROOT / 'releases' / RELEASE / 'pages'
IOS_PAGES = ROOT.parent / 'seep/harness/.build/app-store' / RELEASE / 'pages'
SECTIONS = {'privacy': 10, 'support': 14}
NOTICE = 'https://api.seep.im/v3/enhance/privacy'
EMAIL = 'mily@qmm.ee'
INFO = {
    'privacy': ('Privacy Policy', 'See what stays on your iPhone, how optional Dream Studio uses Seep Guru and OpenAI, and how to delete your copies.', 'a lantern in a misty forest'),
    'support': ('Seep Support', 'Get help with Dream Studio, request recovery and deletion, offline reading, journal entries and postcard exports on iPhone.', 'a lantern above the rooftops'),
}


def metadata(route, title):
    name, description, artwork = INFO[route]
    url = f'https://seep.im/{route}/'
    image = f'https://seep.im/assets/share/{route}.jpg'
    data = {
        '@context': 'https://schema.org', '@type': 'WebPage', 'name': name, 'url': url,
        'inLanguage': 'en', 'description': description, 'image': image,
        'isPartOf': {'@id': 'https://seep.im/#site'},
    }
    return f'''<meta name="referrer" content="no-referrer">
<meta name="description" content="{escape(description)}">
<link rel="canonical" href="{url}">
<meta property="og:title" content="{escape(title)}">
<meta property="og:type" content="website">
<meta property="og:url" content="{url}">
<meta property="og:description" content="{escape(description)}">
<meta property="og:image" content="{image}">
<meta property="og:image:alt" content="{name} with {artwork}.">
<script type="application/ld+json">
{json.dumps(data, indent=2, ensure_ascii=False)}
</script>'''


def import_page(path):
    route = path.parent.name
    html = path.read_text(encoding='utf-8')
    title = re.findall(r'<title>([^<]+)</title>', html)
    if len(title) != 1 or html.count('</head>') != 1 or 'rel="canonical"' in html:
        raise ValueError(f'Unexpected metadata in {path}')
    if html.count('<section>') != SECTIONS[route] or f'iPhone {RELEASE}</p>' not in html:
        raise ValueError(f'{path} does not match the reviewed {RELEASE} release. Check the policy baseline first.')
    if html != (SOURCE / route / 'index.html').read_text(encoding='utf-8'):
        raise ValueError(f'{path} differs from the versioned release. Review the changes in {SOURCE} first.')
    if route == 'privacy' and html.count(f'href="{NOTICE}"') != 1:
        raise ValueError('Missing or duplicate Dream Studio notice link')
    # Keep these public addresses readable even when JavaScript is disabled.
    contact = f'<a href="mailto:{EMAIL}">{EMAIL}</a>'
    if html.count(contact) != (2 if route == 'privacy' else 1):
        raise ValueError(f'Unexpected contact markup in {path}')
    html = html.replace(contact, f'<!--email_off-->{contact}<!--/email_off-->')
    html = html.replace('</head>', metadata(route, title[0]) + '\n</head>')
    if route == 'support':
        # Keep the approved FAQ intact. Storefront availability is a website note.
        if html.count('</main>') != 1:
            raise ValueError(f'Unexpected support page structure in {path}')
        html = html.replace('</main>', '''</main>
<aside style="margin-bottom:1.4rem">
  <strong>App Store</strong> · Availability varies by country or region.
  <a href="../index.html#app">Explore Seep for iPhone and Seep Read</a>
</aside>''')
    if html.count('<span class="brand">') != 1 or html.count('Seep</span>') != 1:
        raise ValueError(f'Unexpected header in {path}. Check the upstream template.')
    return (html.replace('<span class="brand">', '<a href="../index.html" class="brand" aria-label="Seep home">')
            .replace('Seep</span>', 'Seep</a>')
            .replace('.brand{display:', '.brand{text-decoration:none;display:'))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', nargs='?', type=Path, default=SOURCE)
    parser.add_argument('--export-ios', action='store_true',
                        help='Also stage the two reviewed source files for the sibling iOS release')
    args = parser.parse_args()
    results = {page: import_page(args.source / page / 'index.html') for page in SECTIONS}
    if args.export_ios:
        if not (ROOT.parent / 'seep/harness/store').is_dir():
            parser.error('No sibling Seep iOS checkout found')
        for page in SECTIONS:
            target = IOS_PAGES / page / 'index.html'
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes((SOURCE / page / 'index.html').read_bytes())
            print(target)
    for page, html in results.items():
        target = ROOT / 'public' / page / 'index.html'
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(html, encoding='utf-8')
        print(target.relative_to(ROOT))
