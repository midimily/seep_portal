// A double-click preview has no HTTP server to resolve directory indexes.
if (location.protocol === 'file:') {
  document.querySelectorAll('a[href]').forEach(link => {
    if (link.protocol === 'file:' && link.pathname.endsWith('/')) link.pathname += 'index.html';
  });
}

const modes = document.querySelector('.modes');
if (modes) initSteps();

function initSteps() {
  const viewButtons = modes.querySelectorAll('button');
  const steps = document.querySelectorAll('.step');
  const screenshots = document.querySelectorAll('.phone img');

  function showStep(index) {
    viewButtons.forEach((button, i) => {
      button.setAttribute('aria-pressed', i === index);
      steps[i].hidden = screenshots[i].hidden = i !== index;
    });
  }

  viewButtons.forEach((button, i) => button.addEventListener('click', () => showStep(i)));
  showStep(0);
  modes.hidden = false;
}

const player = document.querySelector('#player');
if (player && typeof player.showModal === 'function') initPlayer();

function initPlayer() {
  const video = player.querySelector('video');
  const directions = player.querySelector('.directions');
  const problem = player.querySelector('.problem');
  const captions = {
    farther: 'The more I rowed, the farther the house drifted.',
    closer: 'With every stroke the shore grew closer.',
    forest: 'I brushed the mist away in a forest. A little light shone through.',
    city: 'A single lantern floated above the rooftops of the city.',
  };
  const scenes = {
    sea:  { title: 'House by the sea', clip: 'farther', art: 'sea' },
    forest: { title: 'Misty forest', clip: 'forest', art: 'reveal' },
    city: { title: 'Floating city', clip: 'city', art: 'float' },
  };

  let opener;
  function playClip(clip) {
    problem.hidden = true;
    directions.querySelectorAll('button').forEach(button => {
      button.setAttribute('aria-pressed', button.dataset.direction === clip);
    });
    player.querySelector('#caption').textContent = '“' + captions[clip] + '”';
    video.src = new URL(clip + '.mp4', opener.href).href;
    problem.querySelector('a').href = video.src;
    // Native controls remain available if the browser requires a second tap.
    video.play().catch(() => {
      if (player.open && video.error) problem.hidden = false;
    });
  }

  document.querySelectorAll('[data-postcard]').forEach(link => {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const scene = scenes[link.dataset.postcard];
      player.querySelector('#player-title').textContent = scene.title;
      opener = link;
      video.poster = new URL('../scenes/' + scene.art + '.webp', link.href).href;
      video.setAttribute('aria-label', scene.title + ' silent postcard');
      directions.hidden = link.dataset.postcard !== 'sea';
      player.showModal();
      playClip(link.dataset.clip || scene.clip);
    });
  });
  directions.querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => playClip(button.dataset.direction));
  });
  video.addEventListener('error', () => { problem.hidden = !player.open; });
  player.querySelector('.close').addEventListener('click', () => player.close());
  player.addEventListener('click', event => {
    if (event.target === player) player.close();
  });
  player.addEventListener('close', () => {
    if (player.open) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
    // Some touch browsers don't focus a tapped link before opening the dialog.
    opener?.focus({preventScroll: true});
    opener = null;
  });
}
