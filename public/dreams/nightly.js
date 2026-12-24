// Static pages use public JSON only. No choice, visitor token or referrer is sent.
(() => {
  'use strict';
  const api = 'https://read.seep.im';
  const series = 'night-train';
  const pocket = 'pocket-worlds';
  const isWorld = id => id.startsWith('pw-');
  const collection = id => isWorld(id) ? pocket : series;
  const title = id => isWorld(id) ? 'Pocket Worlds' : 'The Night Train';
  const prefix = id => 'seep.web.' + collection(id) + '.en.';
  const art = id => api + '/art/' + id + '.svg';
  function picture(element, e) {
    if (!isWorld(e.edition_id)) return;
    element.onerror = () => { element.hidden = true; };
    element.src = art(e.edition_id);
    element.hidden = false;
  }
  const idPattern = /^(?:nt-0[1-7]|pw-(?:0[1-9]|[1-9][0-9]))-v1$/;
  const $ = id => document.getElementById(id);
  const text = value => typeof value === 'string' && value.trim() !== '';
  const number = issue => 'Night ' + String(issue).padStart(2, '0');
  const source = id => api + '/dreams/' + id + '/';
  const date = stamp => new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
  }).format(new Date(stamp));
  const credit = e => e.author + ' · AI fiction · ' + date(e.published_at) + ' UTC';
  const url = id => (location.protocol === 'file:' ? 'index.html' : './') + '?edition=' + id;

  function validSummary(e) {
    return e && text(e.edition_id) && idPattern.test(e.edition_id)
      && Number(e.edition_id.slice(3, 5)) === e.issue_no
      && text(e.title) && text(e.summary) && e.author === 'Seep Dreamer'
      && e.source_kind === 'official_ai' && text(e.published_at) && Number.isFinite(Date.parse(e.published_at))
      && (!isWorld(e.edition_id) || (e.art_url === art(e.edition_id) && ['sea','woods','orbit'].includes(e.scene)))
      && e.canonical_url === source(e.edition_id)
      && e.api_url === api + '/v1/editions/' + e.edition_id + '.json';
  }

  function validEdition(e, id) {
    const previous = e?.previous;
    return validSummary(e) && e.edition_id === id && e.schema === (isWorld(id) ? 'seep-edition/2' : 'seep-edition/1')
      && e.series_id === collection(id) && e.locale === 'en'
      && Array.isArray(e.beats) && e.beats.length && e.beats.every(text)
      && Array.isArray(e.choices) && e.choices.length === (isWorld(id) ? 3 : 2)
      && e.choices.every(c => c && text(c.id) && text(c.label) && text(c.feedback))
      && new Set(e.choices.map(c => c.id)).size === e.choices.length
      && (!previous || (!isWorld(id) && idPattern.test(previous.edition_id) && !isWorld(previous.edition_id)
        && Number(previous.edition_id.slice(3, 5)) < e.issue_no
        && previous.openings && Object.values(previous.openings).every(text)));
  }

  async function request(path) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(api + '/v1/' + path + '.json', {
        credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
        signal: controller.signal, cache: 'no-store',
      });
      if (path === 'library' && response.status === 404) return null;
      if (!response.ok) throw new Error('Edition unavailable');
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function library() {
    let data = await request('library');
    if (data === null) {
      data = await request('archive');
      if (data?.schema !== 'seep-index/1' || data.series_id !== series) throw new Error('Bad fallback');
    } else if (data?.schema !== 'seep-library/1') throw new Error('Unknown catalog');
    if (data.locale !== 'en' || !Array.isArray(data.editions) || data.editions.length > 106 ||
        !data.editions.every(e => validSummary(e) && (data.schema === 'seep-index/1' ||
          (e.series_id === collection(e.edition_id) && e.series_title === title(e.edition_id)))) ||
        new Set(data.editions.map(e => e.edition_id)).size !== data.editions.length) throw new Error('Bad catalog');
    return data.editions;
  }

  if ($('nightly-teaser')) {
    library().then(items => {
      const [e] = items;
      if (!e) return;
      $('nightly-number').textContent = title(e.edition_id);
      $('nightly-line').textContent = '“' + e.summary + '”';
      $('nightly-credit').textContent = credit(e);
      $('nightly-open').href = 'dreams/?edition=' + e.edition_id;
      picture($('nightly-art'), e);
      const extra = items.slice(1).filter(entry => isWorld(entry.edition_id)).slice(0, 2);
      const start = items.find(entry => entry.edition_id === 'nt-01-v1');
      if (start && start !== e) extra.push(start);
      for (const item of extra) {
        const a = document.createElement('a');
        a.href = 'dreams/?edition=' + item.edition_id;
        const label = document.createElement('span');
        label.textContent = isWorld(item.edition_id) ? item.scene : 'Start the series';
        a.append(label, isWorld(item.edition_id) ? item.title + ' →' : 'The Night Train →');
        $('more-dreams').append(a);
      }
      $('more-dreams').hidden = !extra.length;
      $('nightly-teaser').hidden = false;
    }).catch(() => {});
    return;
  }

  if (!$('edition')) return;
  const requested = new URLSearchParams(location.search);
  const ids = requested.getAll('edition');
  const tags = requested.getAll('via');
  const invalid = ids.length > 1 || (ids.length === 1 && !idPattern.test(ids[0]))
    || tags.length > 1 || (tags.length === 1 && (tags[0] !== 'agent' || ids.length !== 1))
    || [...requested.keys()].some(k => !['edition', 'via'].includes(k));
  // The shared agent entry is a route hint, never an identifier or a storage key.
  if (!invalid && tags.length && location.protocol === 'https:') history.replaceState(null, '', url(ids[0]));
  let current;
  let archive = [];

  function stored(id) {
    try { return localStorage.getItem(prefix(id) + id); } catch { return null; }
  }

  function updateChoice(id) {
    const chosen = current.choices.find(c => c.id === id);
    for (const button of $('answers').querySelectorAll('button[data-id]')) {
      button.setAttribute('aria-pressed', String(button.dataset.id === chosen?.id));
    }
    $('answer').textContent = chosen?.feedback || '';
    $('skip').textContent = chosen ? 'Clear choice' : 'Skip';
  }

  function choose(id) {
    updateChoice(id);
    try {
      if (id === null) localStorage.removeItem(prefix(current.edition_id) + current.edition_id);
      else localStorage.setItem(prefix(current.edition_id) + current.edition_id, id);
      $('choice-note').textContent = id === null ? 'No choice saved for this night.' : 'Choice saved in this browser only.';
    } catch {
      $('choice-note').textContent = 'Browser storage is unavailable. Your saved choices could not be updated.';
    }
  }

  function updateEcho() {
    const previous = current.previous;
    const key = previous && stored(previous.edition_id);
    const echo = key && Object.prototype.hasOwnProperty.call(previous.openings, key) ? previous.openings[key] : '';
    $('echo').textContent = echo;
    $('echo').hidden = !echo;
  }

  function renderArchive() {
    const list = $('editions');
    list.replaceChildren();
    const worlds = $('worlds');
    worlds.replaceChildren();
    $('next-night').hidden = true;
    archive.forEach((item, i) => {
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.href = url(item.edition_id);
      const issue = document.createElement('span');
      issue.textContent = isWorld(item.edition_id) ? item.scene : number(item.issue_no);
      const title = document.createElement('strong');
      title.textContent = item.title;
      const stamp = document.createElement('time');
      stamp.dateTime = item.published_at;
      stamp.textContent = date(item.published_at);
      if (current?.edition_id === item.edition_id) {

        link.setAttribute('aria-current', 'page');
      }
      link.append(issue, title, stamp);
      li.append(link);
      (isWorld(item.edition_id) ? worlds : list).append(li);
    });
    $('world-group').hidden = worlds.childElementCount === 0;
    if (!current) return;
    const matches = archive.filter(e => collection(e.edition_id) === current.series_id);
    const at = matches.findIndex(e => e.edition_id === current.edition_id);
    if (at < 0) return;
    const next = isWorld(current.edition_id) ? matches[(at+1)%matches.length] : matches[at-1];
    if (next && next.edition_id !== current.edition_id) {
      $('next-night').href = url(next.edition_id);
      $('next-night').textContent = isWorld(current.edition_id) ? 'Another dream →' : 'Read the next night →';
      $('next-night').hidden = false;
    }
  }

  function render(e) {
    current = e;
    const name = title(e.edition_id);
    document.title = e.title + ' · ' + name + ' · Seep';
    $('series').textContent = name;
    $('same-story').href = source(e.edition_id);
    $('same-story').textContent = 'This story on Seep Read ↗';
    picture($('story-art'), e);
    if (ids.length) {
      document.querySelector('link[rel="canonical"]').href = source(e.edition_id);
      $('nightly-schema').textContent = JSON.stringify({
        '@context': 'https://schema.org', '@type': 'CreativeWork',
        name: e.title, url: source(e.edition_id), inLanguage: 'en',
        datePublished: e.published_at, description: e.summary,
        genre: 'AI fiction', author: { '@type':'Organization', name: e.author, description:'Seep’s AI fiction author' },
        isPartOf: { '@type': 'CreativeWorkSeries', name },
      });
    }
    $('credit').textContent = (isWorld(e.edition_id) ? e.scene.toUpperCase() : number(e.issue_no)) + ' · ' + credit(e);
    $('source').href = source(e.edition_id);
    updateEcho();
    for (const line of e.beats) {
      const p = document.createElement('p');
      p.textContent = line;
      $('lines').append(p);
    }
    $('ending').textContent = e.title;
    for (const choice of e.choices) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = choice.label;
      button.dataset.id = choice.id;
      button.addEventListener('click', () => choose(choice.id));
      $('answers').append(button);
    }
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.id = 'skip';
    skip.addEventListener('click', () => choose(null));
    $('answers').append(skip);
    updateChoice(stored(e.edition_id));
    $('edition').hidden = false;
    $('load-status').hidden = true;
    renderArchive();
  }

  $('clear-choices').hidden = false;
  $('clear-choices').addEventListener('click', () => {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(prefix("pw-")) || key.startsWith(prefix("nt-"))) localStorage.removeItem(key);
      }
      if (current) {
        updateEcho();
        updateChoice(null);
        $('choice-note').textContent = 'You can skip the choice. It stays in this browser.';
      }
      $('clear-status').textContent = 'Story choices have been cleared from this browser.';
    } catch {
      $('clear-status').textContent = 'Browser storage is unavailable. Please clear site data in your browser settings.';
    }
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload(); // Recheck publication status and the previous choice.
  });
  const catalog = library();
  catalog.then(items => {
    archive = items;
    if (!items.length) $('archive-status').textContent = 'No editions are available yet.';
    else $('archive-status').hidden = true;
    renderArchive();
  }).catch(() => {}); // Static source link survives.
  async function load() {
    if (invalid) {
      $('load-status').textContent = 'This link is invalid. Choose an available night from the archive.';
      return;
    }
    $('load-status').textContent = 'Opening the story…';
    const id = ids[0] || (await catalog)[0]?.edition_id;
    if (!id) {
      $('load-status').textContent = 'The first night is not available yet. Please check back later.';
      return;
    }
    const e = await request('editions/' + id);
    if (!validEdition(e, id)) throw new Error('Edition mismatch');
    render(e);
  }
  load().catch(() => {
    $('load-status').textContent = 'This edition is unavailable. Try again later or browse the archive below.';
  });
})();
