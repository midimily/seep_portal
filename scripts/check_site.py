"""Check the public directory, and optionally verify the same pages on a server."""
from argparse import ArgumentParser
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import urljoin
from urllib.request import urlopen

from sync_pages import ROOT, SOURCE, import_page

PUBLIC = ROOT / 'public'
PAGES = {'': 'seep into mind', 'privacy/': 'Privacy Policy', 'support/': 'Seep Support'}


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
        resource = (path.parent / link).resolve()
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
        if route:
            if html.count('<section>') != 6 or 'mailto:mily@qmm.ee' not in page.links:
                raise ValueError(f'Check sections and support email in {path}')
            if SOURCE.is_dir() and import_page(SOURCE / route / 'index.html') != html:
                raise ValueError(f'{path} differs from the App release pages')
        if base:
            for suffix in ('', 'index.html'):
                url = urljoin(base.rstrip('/') + '/', route + suffix)
                with urlopen(url, timeout=12) as response:
                    live = Page(response.read().decode('utf-8'))
                    if response.status != 200 or live.text != page.text:
                        raise ValueError(f'{url} has unexpected content. Check redirects and caching.')
        print(f'OK /{route}  {title}')
    css = PUBLIC / 'site.css'
    check_links(css, re.findall(r'url\("([^"]+)"\)', css.read_text()))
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
