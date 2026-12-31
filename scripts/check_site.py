"""Check the public directory, and optionally verify the same pages on a server."""
from argparse import ArgumentParser
from html.parser import HTMLParser
from pathlib import Path
import re
import json
import xml.etree.ElementTree as ET
from urllib.parse import urljoin, urldefrag, urlsplit
from urllib.request import Request, urlopen

from sync_pages import EMAIL, NOTICE, RELEASE, ROOT, SECTIONS, SOURCE, import_page

PUBLIC = ROOT / 'public'
SITE = 'https://seep.im/'
READER = 'https://read.seep.im/'
STORE = 'https://apps.apple.com/app/id6849836856'
BADGE = 'assets/app-store.svg'
AVAILABILITY = 'Availability varies by country or region.'
STORE_AREAS = {
    '': {'hero', 'app', 'player', 'footer'},
    'guides/keep-a-dream-journal/': {'main'},
    'guides/dream-postcard/': {'main', 'player'},
}
PAGES = {
    '': 'seep into mind', 'privacy/': 'Privacy Policy', 'support/': 'Seep Support',
    'dreams/': 'Stories have moved to Seep Read', 'dreams/for-agents/': 'Seep for agents',
    'guides/keep-a-dream-journal/': 'How to Keep a Dream Journal on iPhone',
    'guides/dream-postcard/': 'Make a Seven-Second Dream Postcard',
}
SERIES = {READER + 'series/' + name + '/' for name in ('pocket-worlds', 'the-night-train')}
LISTS = {READER + 'collections/' + name + '/' for name in ('before-bed', 'read-together')}
READ_LINKS = {READER + path for path in (
    '', 'for-agents/', 'v1/latest.json', 'v1/library.json', 'v1/archive.json',
    'feed.xml', 'openapi.json', 'llms.txt',
)}
ALLOWED = {
    'privacy/': {NOTICE},
    '': SERIES | {READER, STORE},
    'dreams/': {READER},
    'dreams/for-agents/': READ_LINKS | SERIES | LISTS | {READER + 'dreams/pw-16-v1/'},
    'guides/keep-a-dream-journal/': {STORE},
    'guides/dream-postcard/': {READER + 'series/pocket-worlds/', STORE},
}


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.links = []
        self.anchors = []
        self.text = []
        self.in_main = False
        self.tags, self.canonicals = {}, []
        self.h1, self.titles = [], []
        self.capture = None
        self.areas, self.store_areas, self.badges = [None], [], []
        self.anchor = None
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in ('main', 'section', 'dialog', 'footer'):
            area = 'hero' if 'hero' in attrs.get('class', '').split() else attrs.get('id')
            if tag == 'section' and area not in ('hero', 'app'):
                area = self.areas[-1]
            self.areas.append(tag if tag in ('main', 'footer') else area)
        if tag == 'a':
            self.anchor = attrs.get('href')
            self.anchors.append(self.anchor)
            if self.anchor == STORE:
                self.store_areas.append(self.areas[-1])
        if tag == 'img' and attrs.get('src', '').endswith('app-store.svg'):
            self.badges.append((self.anchor, self.areas[-1], attrs['src']))
        if tag in ('h1', 'title'):
            self.capture = self.h1 if tag == 'h1' else self.titles
            self.capture.append('')
        if tag == 'meta':
            key = attrs.get('name') or attrs.get('property')
            if key in ('description', 'referrer', 'robots') or (key and key.startswith('og:')):
                if key in self.tags:
                    raise ValueError(f'Duplicate meta {key}')
                self.tags[key] = attrs.get('content', '').strip()
        if tag == 'main':
            self.in_main = True
        if attrs.get('rel') == 'canonical':
            self.canonicals.append(attrs['href'])
            return
        for key in ('src', 'href'):
            if key in attrs:
                self.links.append(attrs[key])
        for item in attrs.get('srcset', '').split(','):
            if item.strip():
                self.links.append(item.split()[0])

    def handle_endtag(self, tag):
        if tag in ('main', 'section', 'dialog', 'footer'):
            if len(self.areas) == 1:
                raise ValueError(f'Unmatched closing tag </{tag}>')
            self.areas.pop()
        if tag == 'a':
            self.anchor = None
        if tag in ('h1', 'title'):
            self.capture = None
        if tag == 'main':
            self.in_main = False

    def handle_data(self, data):
        if self.capture is not None:
            self.capture[-1] += data
        if self.in_main:
            self.text.extend(data.split())


def check_store(route, page):
    # Count every occurrence, including the footer and dialog outside <main>.
    expected = STORE_AREAS.get(route, set())
    store_links = [link for link in page.links if 'apps.apple.com' in link.lower()]
    if (set(page.store_areas) != expected or len(page.store_areas) != len(expected)
            or store_links != [STORE] * len(expected)):
        raise ValueError(f'Unexpected App Store destination or location on /{route}')
    if page.badges != ([(STORE, 'hero', BADGE)] if not route else []):
        raise ValueError(f'Expected a single self-hosted App Store badge in the homepage hero, check /{route}')


def check_studio_copy(route, text):
    # A statement specific to the public reader is valid. A blanket denial of
    # AI transfers contradicts the optional, consent-based Studio workflow.
    denial = (r"\b(?:never|not|no|cannot|\w+n['’]t)\b[^.!?]{0,55}"
              r"\b(?:(?:upload|send|share|transmit|transfer)s?|uploaded|sent|shared|transmitted|transferred)"
              r"\b[^.!?]{0,100}\b(?:AI|OpenAI|Seep Guru)\b")
    if re.search(denial, text, re.I):
        raise ValueError(f'Check for an outdated no-AI-upload claim on /{route}')
    required = {
        '': ['You choose what to share.', 'Dream Studio', 'give permission', 'Seep Guru and OpenAI',
             'does not sync to Seep Read', 'Studio copies are excluded from device backup'],
        'guides/keep-a-dream-journal/': ['Dream Studio', 'separate copy', 'Seep Guru and OpenAI',
                                        'Deleting the original', 'Keep the original phone', 'Create a scene'],
        'guides/dream-postcard/': ['local scene', 'Dream Studio', 'AI narration', 'separate controls'],
        'llms.txt': ['offline journaling', 'Dream Studio', 'Seep Guru and OpenAI', 'explicit permission',
                     'cannot read your journal'],
    }
    for marker in required.get(route, ()):
        if marker not in text:
            raise ValueError(f'/{route} is missing "{marker}"')


def check_release(route, page, html):
    name = route.rstrip('/')
    contacts = 2 if name == 'privacy' else 1
    if (html.count('<section>') != SECTIONS[name] or page.anchors.count('mailto:' + EMAIL) != contacts
            or 'data-cfemail' in html or 'Shenzhen Midi Consulting Co., Ltd.' not in html):
        raise ValueError(f'Check sections and support email on /{route}')
    other = 'support' if name == 'privacy' else 'privacy'
    if '../index.html' not in page.anchors or f'../{other}/index.html' not in page.anchors:
        raise ValueError(f'Check home and cross-page navigation on /{route}')
    markers = [f'iPhone {RELEASE}', 'reading position', 'choices', 'bookmarks', 'backups',
               'Clear reading data', 'Your draft and Collection stay as they are.', 'Delete dream',
               'Dream Studio', 'Save & review', 'Keep on this iPhone only', 'Seep Guru and OpenAI',
               'permission to share', 'Send for AI reading', 'AI narration are separate choices, both off by default',
               '24 hours', 'Keep work', 'Studio copies are excluded from device backup',
               'Discard request', 'Disconnect this iPhone from Guru', 'Delete saved work',
               'Delete local copy only', 'It does not cancel a server job.', 'credentials and keys']
    if name == 'support':
        markers += ['completion records', 'The Night Train', 'work offline', 'Continue with text only',
                    'Create with selected media', 'Resume request', 'Finish receipt', 'Finish discarding',
                    'eligible short passages', 'original installation key', 'Create from these words']
        if AVAILABILITY not in html or '../index.html#app' not in page.anchors:
            raise ValueError('Missing App Store availability note on the support page')
    else:
        if page.anchors.count(NOTICE) != 1 or page.links.count(NOTICE) != 1:
            raise ValueError('Check the exact public Dream Studio notice link')
        markers += ['Effective 31 December 2026', 'which stories you finish and when',
                    'Seep does not send this information to us.', 'Seep Guru in Tokyo',
                    'illustration brief', 'displayed script', 'save receipt', 'within a minute after expiry',
                    '30 days after the credential', '30 days after the request', '90 days after reconciliation',
                    'outside Japan', 'abuse monitoring logs for up to 30 days', 'safety or legal reasons',
                    'Deletion at Guru does not remove those records.', 'withdrawing consent']
    body = ' '.join(page.text)
    for marker in markers:
        if marker not in body:
            raise ValueError(f'/{route} is missing "{marker}"')


def check_links(path, links):
    route = path.relative_to(PUBLIC).as_posix().removesuffix('index.html')
    for link in links:
        if link == 'mailto:' + EMAIL and route in ('privacy/', 'support/'):
            continue
        if link in ALLOWED.get(route, set()):
            continue
        target, fragment = urldefrag(link)
        resource = (path.parent / target).resolve() if target else path
        if resource.is_dir():
            resource /= 'index.html'
        if not resource.is_relative_to(PUBLIC) or not resource.is_file():
            raise ValueError(f'{path}: missing or external asset {link}')
        if fragment and f'id="{fragment}"' not in resource.read_text():
            raise ValueError(f'{path}: missing anchor {link}')


def check_metadata(route, page, html):
    url = SITE + route
    tags = page.tags
    if page.h1 != [PAGES[route]] or len(page.titles) != 1 or not page.titles[0].strip():
        raise ValueError(f'{url} expected a unique title and correct H1')
    if page.canonicals != [url] or 'noindex' in tags.get('robots', ''):
        raise ValueError(f'Check canonical and indexing on {url}')
    if not tags.get('description') or tags.get('referrer') != 'no-referrer':
        raise ValueError(f'Check description and referrer on {url}')
    schema = {'': 'WebSite', 'dreams/for-agents/': 'TechArticle'}.get(route,
              'Article' if route.startswith('guides/') else 'WebPage')
    expected = {'og:url': url, 'og:title': page.titles[0], 'og:description': tags['description'],
                'og:type': 'article' if schema.endswith('Article') else 'website'}
    if not tags.get('og:image:alt') or any(tags.get(k) != v for k, v in expected.items()):
        raise ValueError(f'Incomplete sharing data on {url}')
    image = tags.get('og:image', '')
    if not re.fullmatch(r'https://seep\.im/assets/share/[a-z]+\.jpg', image):
        raise ValueError(f'Invalid share image on {url}')
    asset = PUBLIC / image.removeprefix(SITE)
    if not asset.read_bytes().startswith(b'\xff\xd8\xff'):
        raise ValueError(f'{asset} is not a JPEG')
    metadata = re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S)
    if len(metadata) != 1:
        raise ValueError(f'Check structured data on {url}')
    data = json.loads(metadata[0])
    fields = {'@context': 'https://schema.org', '@type': schema, 'url': url, 'inLanguage': 'en',
              'name': PAGES[route] if route else 'Seep', 'description': tags['description'], 'image': image}
    if any(data.get(k) != v for k, v in fields.items()):
        raise ValueError(f'Inconsistent structured data on {url}')


def check(base):
    badge = ET.parse(PUBLIC / BADGE).getroot()
    if (badge.tag != '{http://www.w3.org/2000/svg}svg' or
            not badge.findtext('{*}title', '').startswith('Download_on_the_App_Store_Badge_US-UK_')):
        raise ValueError('Expected the English App Store download badge')
    titles, descriptions = set(), set()
    for route, title in PAGES.items():
        path = PUBLIC / route / 'index.html'
        html = path.read_text(encoding='utf-8')
        page = Page(html)
        check_studio_copy(route, ' '.join(page.text))
        check_studio_copy('metadata', '. '.join(page.titles + list(page.tags.values())))
        check_links(path, page.links)
        check_store(route, page)
        if set(ALLOWED.get(route, ())) - set(page.links):
            raise ValueError(f'Missing external links on {path}')
        if route != 'dreams/':
            check_metadata(route, page, html)
            if page.titles[0] in titles or page.tags['description'] in descriptions:
                raise ValueError(f'Duplicate title or description on {path}')
            titles.add(page.titles[0])
            descriptions.add(page.tags['description'])
            if 'https://go.seep.im/reader/mcp' in html and route != 'dreams/for-agents/':
                raise ValueError('Reader connection instructions belong on the agent page only')
        if not html.startswith('<!doctype html>\n<html lang="en">') or title not in ' '.join(page.text):
            raise ValueError(f'Unexpected content in {path}')
        if route in {'privacy/', 'support/'}:
            check_release(route, page, html)
            if import_page(SOURCE / route / 'index.html') != html:
                raise ValueError(f'/{route} differs from the reviewed release source')
        elif route == 'dreams/':
            if 'noindex,follow' not in html or 'nightly.js' not in page.links:
                raise ValueError('Missing legacy handoff')
        elif not route:
            if 'dreams/nightly.js' in page.links or READER not in page.links:
                raise ValueError('The homepage should link directly to Seep Read')
            if not all(r in page.links for r in PAGES if r.startswith('guides/')):
                raise ValueError('Missing homepage guide link')
        elif route.startswith('guides/'):
            marker = 'Save only' if 'journal' in route else 'Row a step'
            if marker not in ' '.join(page.text):
                raise ValueError(f'Missing guide steps on {route}')
        if base:
            for suffix in ('', 'index.html'):
                url = urljoin(base.rstrip('/') + '/', route + suffix)
                with urlopen(Request(url, headers={'User-Agent': 'SeepReleaseCheck/1.0'}), timeout=15) as response:
                    if route == 'dreams/' and response.geturl() == 'https://read.seep.im/' and response.status == 200:
                        continue
                    published = response.read().decode('utf-8')
                    live = Page(published)
                    check_store(route, live)
                    if route in {'privacy/', 'support/'}:
                        check_release(route, live, published)
                    if route != 'dreams/':
                        check_metadata(route, live, published)
                        final = urlsplit(response.geturl())
                        requested = urlsplit(url)
                        if (final.scheme != requested.scheme or final.netloc != requested.netloc
                                or final.path.removesuffix('index.html') != '/' + route
                                or live.tags != page.tags or live.titles != page.titles):
                            raise ValueError(f'{url} has unexpected final address or metadata')
                    if response.status != 200 or live.text != page.text:
                        raise ValueError(f'{url} has unexpected content. Check redirects and caching.')
        print(f'OK /{route}  {title}')
    for css in PUBLIC.rglob('*.css'):
        check_links(css, re.findall(r'url\("([^"]+)"\)', css.read_text()))
    sitemap = ET.parse(PUBLIC / 'sitemap.xml')
    locations = {node.text for node in sitemap.iter('{http://www.sitemaps.org/schemas/sitemap/0.9}loc')}
    if len(list(sitemap.getroot())) != len(locations) or locations != {SITE + route for route in PAGES if route != 'dreams/'}:
        raise ValueError('Sitemap does not match the public pages')
    if 'Sitemap: https://seep.im/sitemap.xml' not in (PUBLIC / 'robots.txt').read_text():
        raise ValueError('Missing sitemap in robots.txt')
    discovery = (PUBLIC / 'llms.txt').read_text()
    check_studio_copy('llms.txt', discovery)
    if 'apps.apple.com' in discovery.lower():
        raise ValueError('Keep the App Store URL on the homepage and guides only')
    required = locations | SERIES | LISTS | (READ_LINKS - {READER + 'llms.txt'})
    if not required <= set(re.findall(r'\]\((https://[^)]+)\)', discovery)) or 'go.seep.im' in discovery:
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
