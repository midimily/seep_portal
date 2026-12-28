// This resolver runs on the edge and on static-only hosts. No catalog fetch.
export function destination(query) {
  const origin = 'https://read.seep.im/';
  const params = new URLSearchParams(query);
  const sources = params.getAll('utm_source');
  if (sources.length === 1 && sources[0] === 'chatgpt.com') params.delete('utm_source');
  const ids = params.getAll('edition');
  const via = params.getAll('via');
  if ([...params.keys()].some(key => key !== 'edition' && key !== 'via')) return null;
  if (!ids.length && !via.length) return origin;
  if (ids.length !== 1 || !/^(?:nt-0[1-7]|pw-(?:0[1-9]|[1-9][0-9]{1,3}|10000))-v1$/.test(ids[0])) return null;
  if (via.length > 1 || (via.length && via[0] !== 'agent')) return null;
  return origin + 'dreams/' + ids[0] + '/';
}

if (typeof document !== 'undefined' && document.getElementById('handoff')) {
  const target = destination(new URLSearchParams(location.search));
  if (target) {
    document.getElementById('continue').href = target;
    location.replace(target);
  } else {
    document.getElementById('status').textContent = 'This link is incomplete or has unexpected parameters. Find the story in the library.';
  }
}
