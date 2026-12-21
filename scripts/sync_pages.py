"""Import Seep's English App Store pages. Keep their offline, self-contained layout."""
from argparse import ArgumentParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / 'seep/harness/.build/app-store/1.0.0/pages'


def import_page(path):
    html = path.read_text(encoding='utf-8')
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
