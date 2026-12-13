(function installAudio(document, window, Audio, localStorage, fetch, console) {
  const MUSIC_VOLUME = 0.15, CLOCK_VOLUME = 0.08;
  const KEY = 'campus-sound-enabled';
  const button = document.getElementById('sound');
  if (!button) return;
  const statePath = button.querySelector('[data-sound-state]');
  const ON = 'M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14';
  const OFF = 'm16 9 6 6m0-6-6 6';
  const music = new Audio();
  music.preload = 'none';
  music.src = 'assets/audio/dream-culture.mp3';
  music.loop = true;
  let enabled = true, mediaPlaying = false, generation = 0;
  let gestureRequested = false;
  let context, musicGain, clockGain, clockBuffer, clockLoading, clockSource;
  try { enabled = localStorage.getItem(KEY) !== 'false'; } catch {}
  function audible() {
    return enabled && mediaPlaying && !music.paused && !music.muted &&
      !document.hidden && context?.state === 'running';
  }
  function updateButton() {
    // The icon represents the visitor's selected sound setting, not autoplay permission.
    button.setAttribute('aria-pressed', String(enabled));
    const label = !enabled ? 'Enable sound' : audible() || gestureRequested ? 'Mute sound' : 'Sound on; click to start playback';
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
    context.addEventListener('statechange', updateButton);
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
      const now = context.currentTime;
      musicGain.gain.cancelScheduledValues(now);
      musicGain.gain.setTargetAtTime(MUSIC_VOLUME, now, 0.12);
      // Both calls run inside the gesture when the visitor presses the button.
      // Do not wait for a suspended context before asking the media element to play.
      context.resume().then(updateButton).catch(error => {
        if (attempt === generation) {
          updateButton();
          console.warn('Campus audio context:', error);
        }
      });
      music.play().then(() => {
        if (attempt !== generation || !enabled || document.hidden) return;
        mediaPlaying = !music.paused;
        updateButton();
      }).catch(error => {
        if (attempt !== generation) return;
        mediaPlaying = false;
        gestureRequested = false;
        updateButton();
        if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') console.warn('Campus music:', error);
      });
      loadClock();
    } catch (error) {
      mediaPlaying = false;
      gestureRequested = false;
      updateButton();
      console.warn('Campus audio:', error);
    }
  }
  function stop() {
    generation++;
    gestureRequested = false;
    mediaPlaying = false;
    stopClock();
    music.muted = true;
    music.pause();
    if (musicGain && context) {
      const now = context.currentTime;
      musicGain.gain.cancelScheduledValues(now);
      musicGain.gain.setValueAtTime(0, now);
    }
    updateButton();
  }
  function save() {
    try { localStorage.setItem(KEY, String(enabled)); } catch {}
  }
  button.addEventListener('click', () => {
    // First click starts pending autoplay; subsequent clicks mute or unmute both sources.
    if (enabled && (audible() || gestureRequested)) {
      enabled = false;
      save();
      stop();
    } else {
      enabled = true;
      gestureRequested = true;
      save();
      updateButton();
      start();
    }
  });
  music.addEventListener('playing', () => {
    mediaPlaying = enabled && !document.hidden && !music.paused;
    updateButton();
  });
  for (const event of ['pause', 'waiting', 'ended', 'error']) {
    music.addEventListener(event, () => {
      mediaPlaying = false;
      if (event === 'error' || event === 'ended') gestureRequested = false;
      updateButton();
    });
  }
  function firstInteraction(event) {
    if (!event.isTrusted || event.target.closest?.('[data-sound-toggle]')) return;
    if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
    if (enabled && !audible() && !gestureRequested) {
      gestureRequested = true;
      updateButton();
      start();
    }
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
  updateButton();
  if (enabled) start();
})(document, window, Audio, localStorage, fetch, console);
