"""Check the public directory, and optionally verify the same pages on a server."""
from argparse import ArgumentParser
from html.parser import HTMLParser
from pathlib import Path
import re
import json
import xml.etree.ElementTree as ET
from urllib.parse import urljoin, urldefrag
from urllib.request import Request, urlopen

from sync_pages import ROOT, SOURCE, import_page

PUBLIC = ROOT / 'public'
PAGES = {
    '': 'seep into mind', 'privacy/': 'Privacy Policy', 'support/': 'Seep Support',
    'dreams/': 'Stories have moved to Seep Read', 'dreams/for-agents/': 'Seep for agents',
}
READ_LINKS = {'https://read.seep.im/' + path for path in (
    '', 'for-agents/', 'v1/latest.json', 'v1/library.json', 'v1/archive.json',
    'feed.xml', 'openapi.json', 'llms.txt',
)}


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.links = []
        self.text = []
        self.in_main = False
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'main':
            self.in_main = True
        if attrs.get('rel') == 'canonical':
            return
        for key in ('src', 'href'):
            if key in attrs:
                self.links.append(attrs[key])
        for item in attrs.get('srcset', '').split(','):
            if item.strip():
                self.links.append(item.split()[0])

    def handle_endtag(self, tag):
        if tag == 'main':
            self.in_main = False

    def handle_data(self, data):
        if self.in_main:
            self.text.extend(data.split())


def check_links(path, links):
    for link in links:
        if link.startswith(('#', 'mailto:')):
            continue
        if link == 'https://read.seep.im/' and path == PUBLIC / 'index.html':
            continue
        if link in READ_LINKS and PUBLIC / 'dreams' in path.parents:
            continue
        target, _ = urldefrag(link)
        resource = (path.parent / target).resolve()
        if resource.is_dir():
            resource /= 'index.html'
        if not resource.is_relative_to(PUBLIC) or not resource.is_file():
            raise ValueError(f'{path}: missing or external asset {link}')


def check(base):
    for route, title in PAGES.items():
        path = PUBLIC / route / 'index.html'
        html = path.read_text(encoding='utf-8')
        page = Page(html)
        check_links(path, page.links)
        if not html.startswith('<!doctype html>\n<html lang="en">') or title not in ' '.join(page.text):
            raise ValueError(f'Unexpected content in {path}')
        if route in {'privacy/', 'support/'}:
            if html.count('<section>') != 6 or 'mailto:mily@qmm.ee' not in page.links:
                raise ValueError(f'Check sections and support email in {path}')
            if SOURCE.is_dir() and import_page(SOURCE / route / 'index.html') != html:
                raise ValueError(f'{path} differs from the App release pages')
        elif route == 'dreams/':
            if 'noindex,follow' not in html or 'nightly.js' not in page.links:
                raise ValueError('Missing legacy handoff')
        else:
            if not route and ('dreams/nightly.js' in page.links or 'https://read.seep.im/' not in page.links):
                raise ValueError('The homepage should link directly to Seep Read')
            url = 'https://seep.im/' + route
            metadata = re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S)
            if len(metadata) != 1 or json.loads(metadata[0]).get('url') != url:
                raise ValueError(f'Check structured data on {path}')
            if f'<link rel="canonical" href="{url}">' not in html:
                raise ValueError(f'Check canonical link on {path}')
        if base:
            for suffix in ('', 'index.html'):
                url = urljoin(base.rstrip('/') + '/', route + suffix)
                with urlopen(Request(url, headers={'User-Agent': 'SeepReleaseCheck/1.0'}), timeout=15) as response:
                    if route == 'dreams/' and response.geturl() == 'https://read.seep.im/' and response.status == 200:
                        continue
                    published = response.read().decode('utf-8')
                    live = Page(published)
                    expected = page.text
                    # Compare the edge's public placeholder only when every contact
                    # is protected. The rendered mailto links need a browser check.
                    if route in {'privacy/', 'support/'} and 'data-cfemail=' in published:
                        count = expected.count('mily@qmm.ee')
                        if published.count('data-cfemail=') != count or sum(
                                link.startswith('/cdn-cgi/l/email-protection#') for link in live.links) != count:
                            raise ValueError(f'{url} has unexpected contact markup')
                        expected = ' '.join(expected).replace('mily@qmm.ee', '[email protected]').split()
                    if response.status != 200 or live.text != expected:
                        raise ValueError(f'{url} has unexpected content. Check redirects and caching.')
        print(f'OK /{route}  {title}')
    for css in (PUBLIC / 'site.css', PUBLIC / 'dreams/nightly.css'):
        check_links(css, re.findall(r'url\("([^"]+)"\)', css.read_text()))
    sitemap = ET.parse(PUBLIC / 'sitemap.xml')
    locations = {node.text for node in sitemap.iter('{http://www.sitemaps.org/schemas/sitemap/0.9}loc')}
    if locations != {'https://seep.im/' + route for route in PAGES if route != 'dreams/'}:
        raise ValueError('Sitemap does not match the public pages')
    if 'Sitemap: https://seep.im/sitemap.xml' not in (PUBLIC / 'robots.txt').read_text():
        raise ValueError('Missing sitemap in robots.txt')
    discovery = (PUBLIC / 'llms.txt').read_text()
    if any(url not in discovery for url in locations | (READ_LINKS - {'https://read.seep.im/llms.txt'})):
        raise ValueError('Missing reader links in llms.txt')
    for clip in ('farther', 'closer', 'forest', 'city'):
        file = PUBLIC / 'assets/postcards' / (clip + '.mp4')
        with file.open('rb') as movie:
            if movie.read(8)[4:] != b'ftyp':
                raise ValueError(f'Invalid movie file: {file}')
    print('OK fonts, linked files and four MP4 headers')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--base', help='Also compare live page text with local HTML')
    check(parser.parse_args().base)
