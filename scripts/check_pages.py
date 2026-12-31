"""Check the actual CDN responses on a Pages preview or the public domain."""
from argparse import ArgumentParser
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request, urlopen

from check_site import BADGE, PUBLIC, READER, SITE, PAGES, Page, check_store


def release_request(url, method='GET', **headers):
    return Request(url, method=method, headers={'User-Agent': 'SeepReleaseCheck/1.0', **headers})


class FirstHop(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def check_hop(args):
    method, url, expected = args
    try:
        response = build_opener(FirstHop).open(release_request(url, method=method), timeout=20)
    except HTTPError as error:
        response = error
    with response:
        headers = response.headers
        if expected is None:
            assert response.status == 200 and not headers.get('Location'), (url, response.status)
            assert b'noindex,follow' in response.read(), url
        else:
            assert response.status == 308 and headers.get('Location') == READER + expected, (
                method, url, response.status, headers.get('Location'))
            assert headers.get('Referrer-Policy') == 'no-referrer', url
            assert 'no-store' in headers.get('Cache-Control', ''), url


def check_movie(base, route, preview):
    local = (PUBLIC / route).read_bytes()
    # pages.dev may serve the whole asset for a Range request. Require an
    # identical deployed movie and real partial reads on the custom domain.
    for host in ([base, SITE] if preview else [base]):
        url = host + route
        with urlopen(release_request(url), timeout=30) as response:
            assert response.status == 200 and response.geturl() == url, url
            assert response.headers.get_content_type() == 'video/mp4' and response.read() == local, url
        for start, end in [(0, 31), (len(local) - 1024, len(local) - 1)]:
            req = release_request(url, Range=f'bytes={start}-{end}')
            with urlopen(req, timeout=30) as response:
                if preview and host == base and response.status == 200:
                    assert response.read() == local, url
                    continue
                assert response.status == 206, url
                assert response.headers.get('Content-Range') == f'bytes {start}-{end}/{len(local)}', url
                assert response.read() == local[start:end+1], url


def check_pages(base):
    preview = urlsplit(base).hostname.endswith('.pages.dev')
    with ThreadPoolExecutor(max_workers=4) as pool:
        cases = [
            ('', ''), ('?utm_source=chatgpt.com', ''),
            ('?edition=pw-16-v1&utm_source=chatgpt.com', 'dreams/pw-16-v1/'),
            ('?utm_source=chatgpt.com&edition=nt-01-v1&via=agent', 'dreams/nt-01-v1/'),
        ]
        checks = [(method, base+entry+query, expected)
                  for method in ('GET', 'HEAD') for entry in ('dreams', 'dreams/', 'dreams/index.html')
                  for query, expected in cases]
        checks += [('GET', base+'dreams/?edition=pw-16-v1&utm_source=chatgpt.com&'+extra, None)
                   for extra in ('choice=1', 'utm_source=chatgpt.com', 'edition=nt-01-v1', 'via=other')]
        list(pool.map(check_hop, checks))
        print('OK', len(checks), 'edge checks, first hop and invalid queries')

        def check_asset(route):
            url = base + route
            if route.endswith('.mp4'):
                check_movie(base, route, preview)
                return
            with urlopen(release_request(url), timeout=20) as response:
                assert response.status == 200 and response.geturl() == url, url
                data = response.read()
                if route.endswith('/') or not route:
                    assert ('noindex' in response.headers.get('X-Robots-Tag', '')) == preview, url
                    assert response.headers.get('Referrer-Policy') == 'no-referrer', url
                    policy = response.headers.get('Content-Security-Policy', '').split(';')
                    assert {"script-src 'self'", "connect-src 'none'"} <= {rule.strip() for rule in policy}, url
                    assert 'no-transform' in response.headers.get('Cache-Control', ''), url
                    assert b'static.cloudflareinsights.com/' not in data, url
                    page = Page(data.decode())
                    check_store(route, page)
                    assert page.canonicals == [SITE + route] and page.h1 == [PAGES[route]], url
                elif route == 'robots.txt':
                    assert 'Sitemap: '+SITE+'sitemap.xml' in data.decode(), url
                else:
                    if route.endswith('.jpg'):
                        assert response.headers.get_content_type() == 'image/jpeg', url
                    if route == BADGE:
                        assert response.headers.get_content_type() == 'image/svg+xml', url
                    assert data == (PUBLIC / route).read_bytes(), url

        items = [r for r in PAGES if r != 'dreams/'] + ['robots.txt', 'sitemap.xml', 'llms.txt', BADGE]
        items += [p.relative_to(PUBLIC).as_posix() for folder in ('share','postcards')
                  for p in (PUBLIC / 'assets' / folder).glob('*') if p.suffix in ('.jpg', '.mp4')]
        list(pool.map(check_asset, items))
        print('OK indexing, App Store links and badge, discovery files, share images, matching MP4s and custom domain 206 ranges')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('base')
    check_pages(parser.parse_args().base.rstrip('/') + '/')
