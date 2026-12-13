(() => {
  const MUSIC_VOLUME = 0.15, CLOCK_VOLUME = 0.08;
  const KEY = 'campus-sound-enabled';
  const buttons = [...document.querySelectorAll('[data-sound-toggle]')];
  const music = new Audio();
  music.preload = 'none';
  music.src = 'assets/audio/dream-culture.mp3';
  music.loop = true;
  let enabled = true, activated = false, playing = false, pending = false;
  let generation = 0, pauseTimer, context, musicGain, clockGain;
  let clockBuffer, clockLoading, clockSource;
  try { enabled = localStorage.getItem(KEY) !== 'false'; } catch {}
  function updateButtons() {
    const on = enabled;
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
      button.title = on ? 'Turn sound off' : 'Turn sound on';
      button.querySelector('[data-sound-label]').textContent = on ? 'Sound on' : 'Sound off';
      button.querySelector('.sound-symbol').textContent = on ? '♫' : '♪';
    }
  }
  function initialise() {
    if (context) return;
    const Engine = window.AudioContext || window.webkitAudioContext;
    if (!Engine) throw new Error('Web Audio unavailable');
    context = new Engine();
    musicGain = context.createGain();
    musicGain.gain.value = 0;
    clockGain = context.createGain();
    clockGain.gain.value = CLOCK_VOLUME;
    context.createMediaElementSource(music).connect(musicGain);
    musicGain.connect(context.destination);
    clockGain.connect(context.destination);
  }
  function loadClock() {
    if (clockBuffer || clockLoading) return;
    clockLoading = fetch('assets/audio/clock-tick.mp3')
      .then(r => { if (!r.ok) throw new Error('Clock audio unavailable'); return r.arrayBuffer(); })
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
    if (!enabled || document.hidden || playing || pending) return;
    clearTimeout(pauseTimer);
    const attempt = ++generation;
    pending = true;
    activated = true;
    updateButtons();
    try {
      initialise();
      const resume = context.resume();
      const playback = music.play();
      loadClock();
      Promise.all([resume, playback]).then(() => {
        if (attempt !== generation) return;
        pending = false;
        playing = true;
        const now = context.currentTime;
        musicGain.gain.cancelScheduledValues(now);
        musicGain.gain.setTargetAtTime(MUSIC_VOLUME, now, 0.25);
      }).catch(fail);
    } catch (e) { fail(e); }
    function fail(error) {
      if (attempt !== generation) return;
      pending = playing = activated = false;
      music.pause();
      updateButtons();
      console.warn('Campus audio:', error);
    }
  }
  function stop(immediate = false) {
    generation++;
    pending = playing = false;
    clearTimeout(pauseTimer);
    stopClock();
    if (musicGain && context) {
      const now = context.currentTime;
      musicGain.gain.cancelScheduledValues(now);
      musicGain.gain.setTargetAtTime(0, now, 0.04);
    }
    if (immediate) music.pause();
    else pauseTimer = setTimeout(() => music.pause(), 200);
  }
  function toggle() {
    enabled = !enabled;
    try { localStorage.setItem(KEY, String(enabled)); } catch {}
    if (enabled) start();
    else { activated = false; stop(); }
    updateButtons();
  }
  for (const button of buttons) button.addEventListener('click', toggle);
  function firstInteraction(event) {
    if (!event.isTrusted || event.target.closest?.('[data-sound-toggle]')) return;
    if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
    if (!enabled || playing) return;
    if (pending && context) {
      // A browser may hold the initial autoplay attempt until a gesture.
      context.resume().catch(() => {});
      music.play().catch(() => {});
    } else {
      start();
    }
  }
  document.addEventListener('click', firstInteraction, true);
  document.addEventListener('keydown', firstInteraction, true);
  document.addEventListener('campus:tick', event => {
    if (!enabled || !playing || document.hidden || !clockBuffer || context.state !== 'running') return;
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
    if (document.hidden) stop(true);
    else if (enabled) start();
  });
  updateButtons();
  // Try audible playback immediately where permitted; otherwise retry on interaction.
  if (enabled) start();
})();
