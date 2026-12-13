(() => {
  const MUSIC_VOLUME = 0.15, CLOCK_VOLUME = 0.08;
  const KEY = 'campus-sound-enabled';
  const button = document.getElementById('sound');
  if (!button) return;
  const statePath = button.querySelector('[data-sound-state]');
  const ON = 'M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14';
  const OFF = 'm16 9 6 6m0-6-6 6';
  const music = new Audio('assets/audio/dream-culture.mp3');
  music.preload = 'auto';
  music.loop = true;
  let enabled = true, playing = false, generation = 0;
  let context, musicGain, clockGain, clockBuffer, clockLoading, clockSource;
  try { enabled = localStorage.getItem(KEY) !== 'false'; } catch {}
  function audible() {
    return enabled && playing && !music.paused && !music.muted &&
      !document.hidden && context?.state === 'running';
  }
  function render() {
    button.setAttribute('aria-pressed', String(enabled));
    const label = !enabled ? 'Enable sound' : audible() ? 'Mute sound' : 'Sound on; click to start playback';
    button.setAttribute('aria-label', label);
    button.title = label;
    statePath.setAttribute('d', enabled ? ON : OFF);
    if (!audible()) stopClock();
  }
  function initialise() {
    if (context) return;
    const Engine = window.AudioContext || window.webkitAudioContext;
    if (!Engine) throw new Error('Web Audio unavailable');
    context = new Engine();
    musicGain = context.createGain();
    musicGain.gain.value = MUSIC_VOLUME;
    clockGain = context.createGain();
    clockGain.gain.value = CLOCK_VOLUME;
    context.createMediaElementSource(music).connect(musicGain);
    musicGain.connect(context.destination);
    clockGain.connect(context.destination);
    context.addEventListener('statechange', render);
  }
  function loadClock() {
    if (clockBuffer || clockLoading) return;
    clockLoading = fetch('assets/audio/clock-tick.mp3')
      .then(r => { if (!r.ok) throw new Error('Clock sound unavailable'); return r.arrayBuffer(); })
      .then(b => context.decodeAudioData(b))
      .then(b => { clockBuffer = b; })
      .catch(e => console.warn('Campus clock:', e))
      .finally(() => { clockLoading = null; });
  }
  function stopClock() {
    if (!clockSource) return;
    const source = clockSource;
    clockSource = null;
    try { source.stop(); } catch {}
    source.disconnect();
  }
  function start() {
    if (!enabled || document.hidden || audible()) return;
    const attempt = ++generation;
    try {
      initialise();
      music.muted = false;
      musicGain.gain.setValueAtTime(MUSIC_VOLUME, context.currentTime);
      // Do not await either call: both must be initiated in the trusted gesture.
      context.resume().then(render).catch(e => console.warn('Campus audio context:', e));
      music.play().then(() => {
        if (attempt !== generation || !enabled || document.hidden) return;
        playing = !music.paused;
        render();
      }).catch(error => {
        if (attempt !== generation) return;
        playing = false;
        render();
        if (!['NotAllowedError', 'AbortError'].includes(error.name)) console.warn('Campus music:', error);
      });
      loadClock();
    } catch (error) {
      playing = false;
      render();
      console.warn('Campus audio:', error);
    }
  }
  function stop() {
    generation++;
    playing = false;
    music.muted = true;
    music.pause();
    if (musicGain && context) musicGain.gain.setValueAtTime(0, context.currentTime);
    stopClock();
    render();
  }
  function save() {
    try { localStorage.setItem(KEY, String(enabled)); } catch {}
  }
  // Capture before a pointer gesture can unlock previously suspended autoplay.
  let pointerWasAudible = null;
  button.addEventListener('pointerdown', () => { pointerWasAudible = audible(); });
  button.addEventListener('pointercancel', () => { pointerWasAudible = null; });
  button.addEventListener('keydown', () => { pointerWasAudible = null; });
  button.addEventListener('click', () => {
    const wasAudible = pointerWasAudible ?? audible();
    pointerWasAudible = null;
    if (enabled && wasAudible) {
      enabled = false;
      save();
      stop();
    } else {
      enabled = true;
      save();
      render();
      start();
    }
  });
  music.addEventListener('playing', () => {
    playing = enabled && !document.hidden && !music.paused;
    render();
  });
  for (const event of ['pause', 'waiting', 'ended', 'error']) {
    music.addEventListener(event, () => {
      if (event === 'pause' && !music.paused) return;
      playing = false;
      render();
    });
  }
  function firstInteraction(event) {
    if (!event.isTrusted || event.target.closest?.('[data-sound-toggle]')) return;
    if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
    if (enabled && !audible()) start();
  }
  document.addEventListener('click', firstInteraction, true);
  document.addEventListener('keydown', firstInteraction, true);
  document.addEventListener('campus:tick', event => {
    if (!audible() || !clockBuffer) return;
    stopClock();
    const source = context.createBufferSource();
    source.buffer = clockBuffer;
    source.connect(clockGain);
    const offset = event.detail % 2 ? 0 : clockBuffer.duration / 2;
    source.start(0, offset, Math.min(1, clockBuffer.duration - offset));
    clockSource = source;
    source.onended = () => {
      if (clockSource === source) clockSource = null;
      source.disconnect();
    };
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (enabled) start();
  });
  render();
  if (enabled) start();
})();
