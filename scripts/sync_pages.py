"""Import Seep's English App Store pages. Keep their offline, self-contained layout."""
from argparse import ArgumentParser
from html import escape
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / 'seep/harness/.build/app-store/1.0.0/pages'
INFO = {
    'privacy': ('Privacy Policy', 'Learn what Seep keeps on your iPhone, how device backups work and what happens when you share a postcard or delete a dream.', 'a lantern in a misty forest'),
    'support': ('Seep Support', 'Get help saving and finding a dream, choosing a scene, exporting a wallpaper or video, and deleting an entry in Seep for iPhone.', 'a lantern above the rooftops'),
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
    html = path.read_text(encoding='utf-8')
    title = re.findall(r'<title>([^<]+)</title>', html)
    if len(title) != 1 or html.count('</head>') != 1 or 'rel="canonical"' in html:
        raise ValueError(f'Unexpected metadata in {path}')
    if html.count('<section>') != 6 or 'iPhone 1.0</p>' not in html:
        raise ValueError(f'{path} is not the reviewed 1.0 release. Check the policy baseline first.')
    html = html.replace('</head>', metadata(path.parent.name, title[0]) + '\n</head>')
    if html.count('<span class="brand">') != 1 or html.count('Seep</span>') != 1:
        raise ValueError(f'Unexpected header in {path}. Check the upstream template.')
    return (html.replace('<span class="brand">', '<a href="../index.html" class="brand" aria-label="Seep home">')
            .replace('Seep</span>', 'Seep</a>')
            .replace('.brand{display:', '.brand{text-decoration:none;display:'))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', nargs='?', type=Path, default=SOURCE)
    args = parser.parse_args()
    results = {page: import_page(args.source / page / 'index.html') for page in ('privacy', 'support')}
    for page, html in results.items():
        target = ROOT / 'public' / page / 'index.html'
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(html, encoding='utf-8')
        print(target.relative_to(ROOT))
