"""Maintenance-only smoke test of the public reader. Never runs on the website."""
from html.parser import HTMLParser
import json
import re
from urllib.request import Request, urlopen

ORIGIN = 'https://read.seep.im'
VERSION = '2025-11-25'
SAMPLE = 'pw-16-v1'
ENTRIES = {
    '/series/pocket-worlds/': ('One-minute stories with three endings', 'pw'),
    '/series/the-night-train/': ('The Night Train', 'nt'),
    '/collections/before-bed/': ('Quiet stories to read before bed', 'pw|nt'),
    '/collections/read-together/': ('Short stories to read together', 'pw|nt'),
}


class ReaderPage(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.links, self.ids, self.canonicals, self.heading = [], [], [], []
        self.in_heading = False
        url = ORIGIN + path
        with urlopen(url, timeout=18) as response:
            assert response.status == 200 and response.geturl() == url, url
            self.feed(response.read().decode())
        self.close()
        assert self.canonicals == [url], (url, self.canonicals)
        assert self.lang == 'en' and self.heading, url
        print('OK', url, self.title)

    @property
    def title(self):
        return ' '.join(''.join(self.heading).split())

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.ids.append(attrs.get('id'))
        if tag == 'html':
            self.lang = attrs.get('lang')
        if tag == 'link' and attrs.get('rel') == 'canonical':
            self.canonicals.append(attrs['href'])
        if tag == 'a':
            self.links.append(attrs.get('href', '').removeprefix(ORIGIN))
        if tag == 'h1':
            self.in_heading = True

    def handle_endtag(self, tag):
        if tag == 'h1':
            self.in_heading = False

    def handle_data(self, data):
        if self.in_heading:
            self.heading.append(data)


def rpc(method, params, seq=None):
    message = dict(jsonrpc='2.0', method=method, params=params)
    if seq is not None:
        message['id'] = seq
    request = Request('https://go.seep.im/reader/mcp', data=json.dumps(message).encode(), headers={
        'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream',
        'MCP-Protocol-Version': VERSION,
    })
    with urlopen(request, timeout=18) as response:
        if seq is None:
            assert response.status in (200, 202, 204)
            return
        if response.headers.get_content_type() == 'text/event-stream':
            reply = next(json.loads(line[5:]) for line in response if line.startswith(b'data:'))
        else:
            reply = json.load(response)
    assert reply['id'] == seq and 'result' in reply, method
    result = reply['result']
    assert not result.get('isError'), method
    return result['structuredContent'] if method == 'tools/call' else result


def check_reader():
    home = ReaderPage('/')
    assert {'pocket-worlds', 'night-train'} <= set(home.ids)
    assert ReaderPage('/for-agents/').title == 'Reading with agents'
    for path, (title, series) in ENTRIES.items():
        entry = ReaderPage(path)
        assert entry.title == title, path
        original = next(link for link in entry.links if re.fullmatch(rf'/dreams/(?:{series})-[0-9]+-v1/', link))
        ReaderPage(original)
    with urlopen(ORIGIN + '/v1/library.json', timeout=18) as response:
        example = next(item for item in json.load(response)['editions'] if item['edition_id'] == SAMPLE)
    assert example['canonical_url'] == f'{ORIGIN}/dreams/{SAMPLE}/'
    assert example['api_url'] == f'{ORIGIN}/v1/editions/{SAMPLE}.json'
    assert example['title'] == 'Quiet on the Roof' and example['published_at'].startswith('2026-12-26')
    with urlopen(example['api_url'], timeout=18) as response:
        story = json.load(response)
        assert story['edition_id'] == SAMPLE and story['canonical_url'] == example['canonical_url']
    info = rpc('initialize', dict(protocolVersion=VERSION, capabilities={},
                                  clientInfo=dict(name='portal-check', version='1')), 1)
    assert info['protocolVersion'] == VERSION
    rpc('notifications/initialized', {})
    assert sorted(t['name'] for t in rpc('tools/list', {}, 2)['tools']) == ['get_dream', 'search_dreams']
    found = rpc('tools/call', dict(name='search_dreams', arguments=dict(motifs=['stars'], limit=3)), 3)
    assert 1 <= len(found['editions']) <= 3
    for seq, edition in enumerate((found['editions'][0]['edition_id'], SAMPLE), 4):
        result = rpc('tools/call', dict(name='get_dream', arguments=dict(edition_id=edition)), seq)
        assert result['edition_id'] == edition and result['canonical_url'] == f'{ORIGIN}/dreams/{edition}/'
        assert all(isinstance(label, str) and label for label in result['choice_labels'])
        if edition == SAMPLE:
            assert len(result['choice_labels']) == result['choice_count'] == 3
            assert result['title'] == example['title'] and result['author'] == 'Seep Dreamer'
        print('OK Reader', info['serverInfo']['version'], edition, len(result['choice_labels']), 'labels')


if __name__ == '__main__':
    check_reader()
