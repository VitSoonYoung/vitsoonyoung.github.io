(() => {
  'use strict';

  const t = window.rabbitTranslate;
  const passage = document.createElement('div');
  passage.id = 'passage';
  const byId = id => document.getElementById(id);
  const ui = Object.fromEntries([
    'reading', 'words', 'message', 'hint', 'candidates', 'keys', 'clock',
    'speed', 'accuracy', 'progress', 'theme', 'audio', 'reset', 'toggle',
  ].map(id => [id, byId(id)]));
  const languages = [...document.querySelectorAll('[data-locale]')];
  let preview = true;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const audio = window.AudioContext ? new AudioContext() : null;
  const sounds = new Map();
  const voices = new Map();
  let pitch = 0.3;
  if (audio) {
    for (const [name, file] of Object.entries({ correct: 'CORRECT', wrong: 'WRONG', cleared: 'CLEAR' })) {
      sounds.set(name, fetch('audio/' + file + '_INPUT.wav')
        .then(response => response.arrayBuffer())
        .then(bytes => audio.decodeAudioData(bytes))
        .catch(() => null));
    }
  }

  let locale = 'en-US';
  let layout;
  const layoutChoices = new Map();
  let segmenter;
  let prompts;
  let courseWords;
  let nextWord;
  let index;
  let entry;
  let phase;
  let activeTime;
  let startedAt;
  let clock;
  let accepted;
  let mistakes;
  let completedCharacters;
  let shifted;
  let symbols;
  let keyMenu;
  let mistakeTimer;
  let menuAnchor;
  const keys = new Map();
  const flights = new Set();
  let muted = readPreference('rabbit-sound') === 'off';

  function readPreference(name) {
    try { return localStorage.getItem(name); } catch { return null; }
  }

  function savePreference(name, value) {
    try { localStorage.setItem(name, value); } catch { /* Storage is optional. */ }
  }

  function setIcon(button, icon, label) {
    button.querySelector('use').setAttribute('href', `#${icon}`);
    button.setAttribute('aria-label', t(label));
  }

  function setTheme(dark) {
    document.documentElement.classList.toggle('dark', dark);
    setIcon(ui.theme, dark ? 'sun' : 'moon', dark ? 'Switch to light mode' : 'Switch to dark mode');
  }

  function updateSoundButton() {
    setIcon(ui.audio, muted ? 'silent' : 'sound', muted ? 'Unmute sounds' : 'Mute sounds');
  }

  function stopSounds(kind) {
    for (const [source, {name, gain}] of voices) {
      if (!kind || kind === name) {
        if (source.buffer) {
          const now = audio.currentTime;
          const level = gain.gain.value;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(level, now);
          gain.gain.linearRampToValueAtTime(0, now + .012);
          source.stop(now + .013);
        }
        voices.delete(source);
      }
    }
  }

  function play(name) {
    pitch = name === 'correct' ? Math.min(2, pitch + 0.02) : 0.3;
    if (name === 'wrong') stopSounds('correct');
    if (muted || !audio) return;
    if (audio.state !== 'running') audio.resume().catch(() => {});
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    source.playbackRate.value = name === 'wrong' ? 0.8 + Math.random() * 0.4 :
      name === 'correct' ? pitch : 1;
    const filter = audio.createBiquadFilter();
    filter.frequency.value = 5200;
    source.connect(filter).connect(gain).connect(audio.destination);
    // A separate source allows fast keystrokes to overlap.
    voices.set(source, {name, gain});
    source.onended = () => voices.delete(source);
    sounds.get(name).then(buffer => {
      if (!buffer || !voices.has(source)) return voices.delete(source);
      source.buffer = buffer;
      const now = audio.currentTime;
      const end = now + buffer.duration / source.playbackRate.value;
      const level = name === 'correct' ? 0.4 : 0.8;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(level, now + .004);
      gain.gain.setValueAtTime(level, end - .025);
      gain.gain.linearRampToValueAtTime(0, end);
      source.start();
    });
  }

  function button(label, className) {
    const result = document.createElement('button');
    result.type = 'button';
    result.className = className;
    result.textContent = t(label);
    return result;
  }

  function engine(action, value = '', target = prompts?.[index] ?? '') {
    return JSON.parse(window.rabbitInput(action, value, target));
  }

  function characters(text) {
    return segmenter ? [...segmenter.segment(text)].map(part => part.segment) : Array.from(text);
  }

  function extendPrompts() {
    while (prompts.length < index + 31) {
      prompts.push(courseWords[nextWord]);
      nextWord = (nextWord + 1) % courseWords.length;
    }
  }

  function enterLayout(id) {
    stopSounds();
    pitch = 0.3;
    layout = engine('init', locale, id ?? '');
    layoutChoices.set(locale, layout.id);
    shifted = symbols = false;
    entry = engine('reset');
    renderKeyboard();
  }

  function reset(language = locale, focus = true) {
    clearInterval(clock);
    clearTimeout(mistakeTimer);
    clearFlights();
    locale = language;
    segmenter = typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter(locale, { granularity: 'grapheme' })
      : null;
    index = activeTime = accepted = mistakes = completedCharacters = nextWord = 0;
    courseWords = window.practiceWords[locale].join(' ').trim().split(/\s+/u);
    preview = true;
    prompts = [...window.practiceSentences[locale]];
    passage.replaceChildren();
    passage.style.transform = '';
    ui.words.replaceChildren(passage);
    phase = 'ready';
    startedAt = null;
    ui.reading.classList.remove('is-mistake');
    ui.reading.closest('.book').setAttribute('aria-label',t('One sentence of typing practice'));
    enterLayout(layoutChoices.get(locale));
    for (const control of languages) {
      control.setAttribute('aria-pressed', String(control.dataset.locale === locale));
    }
    ui.words.lang = locale;
    ui.candidates.lang = locale;
    renderPrompt();
    updateStatus();
    updateClock();
    if (focus) focusPractice();
  }

  function elapsed() {
    return activeTime + (startedAt === null ? 0 : performance.now() - startedAt);
  }

  function startClock() {
    phase = 'running';
    startedAt = performance.now();
    clock = setInterval(updateClock, 120);
    updateStatus();
  }

  function stopClock() {
    activeTime = elapsed();
    startedAt = null;
    clearInterval(clock);
  }

  function updateClock() {
    const time = elapsed();
    const seconds = Math.floor(time / 1000);
    ui.clock.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    const total = prompts.reduce((sum, word) => sum + word.length, 0);
    const typed = prompts.slice(0,index).reduce((sum, word) => sum + word.length, 0) + entry.text.length;
    ui.progress.style.width = preview ? `${Math.min(100, 100 * typed / total)}%` : '0%';
    const correct = completedCharacters + matchedCharacters(entry);
    ui.speed.textContent = time >= 1000 ? Math.round(correct * 12000 / time) : '0';
    ui.accuracy.textContent = `${accepted + mistakes ? Math.round(accepted * 100 / (accepted + mistakes)) : 100}%`;
  }

  function updateStatus() {
    const paused = phase === 'paused';
    const finished = phase === 'finished';
    ui.reading.classList.toggle('is-paused', paused);
    ui.reading.classList.toggle('is-finished', finished);
    ui.keys.inert = ui.candidates.inert = paused || finished;
    ui.toggle.disabled = phase === 'ready' || finished;
    setIcon(ui.toggle, paused ? 'play' : 'pause', paused ? 'Resume practice' : 'Pause practice');
    ui.hint.textContent = t({
      ready: 'Start typing to begin',
      running: 'Press Space after each word',
      paused: 'Practice paused',
      finished: 'Sentence complete!',
    }[phase]);
    ui.message.replaceChildren();
    if (paused) ui.message.textContent = t('Paused');
    if (finished) {
      const summary = document.createElement('span');
      summary.className = 'round-summary';
      summary.textContent = `${ui.speed.textContent} WPM · ${ui.accuracy.textContent} ${t('accuracy')}`;
      const more = button('Continue typing freely', 'round-restart');
      const store = document.querySelector('.cta button').cloneNode(true);
      store.querySelector('span').firstChild.data = t('Get Type Rabbit on Appstore');
      const choices = document.createElement('div');
      choices.className = 'cta choices';
      choices.append(more, store);
      more.addEventListener('click', () => {
        preview = false;
        index++;
        completedCharacters += characters(prompts[index-1]).length;
        extendPrompts();
        entry = engine('reset');
        ui.reading.closest('.book').setAttribute('aria-label',t('Free typing practice'));
        phase = 'ready';
        updateStatus();
        renderPrompt();
        updateClock();
        focusPractice();
      });
      ui.message.append(summary, choices);
    }
  }

  function togglePause() {
    if (phase === 'running') {

      stopClock();
      phase = 'paused';
      closeMenu();
      clearFlights();
      updateClock();
      updateStatus();
    } else if (phase === 'paused') {
      startClock();
      focusPractice();
    }
  }

  function matchedCharacters(input) {
    const text = characters(input.text.slice(0, input.text.length - input.composing.length));
    const goal = characters(prompts[index]);
    return goal.filter((letter, i) => letter.normalize() === text[i]?.normalize()).length;
  }

  function positionPassage() {
    const current = passage.children[index];
    if (!current) return;
    const row = parseFloat(getComputedStyle(ui.words).lineHeight);
    const activeY = current.offsetTop;
    const shift = Math.max(0, activeY - passage.firstElementChild.offsetTop - row);
    passage.style.transform = 'translateY(' + -shift + 'px)';
    const nearby = Array.from(passage.children).slice(Math.max(0, index - 50), index + 31);
    const distances = nearby.map(el => Math.abs(el.offsetTop - activeY));
    nearby.forEach((el, i) => el.classList.toggle('distant', distances[i] > row * .8));
  }
  new ResizeObserver(positionPassage).observe(ui.words);
  document.fonts.ready.then(positionPassage);

  function renderPrompt() {
    // Keep completed words in their original lines. Move the paper by whole
    // rows only when the active word would leave the middle of the viewport.
    const old = passage.querySelector('.is-current');
    const moved = old !== passage.children[index] || !old;
    if (old && moved) {
      old.classList.replace('is-current', 'is-complete');
      old.removeAttribute('aria-current');
      old.textContent = old.getAttribute('aria-label');
    }
    while (passage.childElementCount < prompts.length) {
      const item = document.createElement('span');
      item.className = 'prompt-word';
      item.textContent = prompts[passage.childElementCount];
      passage.append(item, ' ');
    }
    const goal = characters(prompts[index]);
    const committed = characters(entry.text.slice(0, entry.text.length - entry.composing.length));
    const exactAt = (letter, i) => letter.normalize() === committed[i]?.normalize();
    const next = goal.findIndex((letter, i) => !exactAt(letter, i));
    const word = passage.children[index];
    word.replaceChildren();
    word.classList.add('is-current');
    word.setAttribute('aria-current', 'true');
    word.setAttribute('aria-label', prompts[index]);
    for (const [i, letter] of goal.entries()) {
      const span = document.createElement('span');
      span.textContent = letter;
      if (exactAt(letter, i)) span.className = 'is-typed';
      if (i === next) span.classList.add('is-next');
      span.setAttribute('aria-hidden', 'true');
      word.append(span);
    }
    const pending = entry.composing || committed.filter((_, i) => !exactAt(goal[i] ?? '', i)).join('');
    const stage = byId('composition');
    stage.textContent = pending;
    stage.closest('#hints').classList.toggle('combining', Boolean(pending));
    if (moved) positionPassage();
    ui.candidates.replaceChildren(...entry.candidates.map(value => {
      const candidate = button(value, 'candidate');
      candidate.addEventListener('click', () => {
        processInput('choose', value, candidate);
        focusPractice();
      });
      return candidate;
    }));
    ui.hint.hidden = entry.candidates.length > 0;
    if (locale === 'vi-VN' && (phase === 'running' || phase === 'ready')) {
      const guide = vietnameseHint(goal[next], committed[next]);
      ui.hint.textContent = guide || t(phase === 'ready' ? 'Start typing to begin' : 'Press Space after each word');
    }
  }

  // Show the actual intermediate vowel and only the modifiers still needed.
  function vietnameseHint(goal, current) {
    if (!goal) return '';
    const vni = layout.id === 'vni';
    const [base, ...marks] = Array.from(goal.normalize('NFD'));
    const stroke = base.toLowerCase() === 'đ';
    if (!marks.length && !stroke) return '';
    const plain = stroke ? (base === 'Đ' ? 'D' : 'd') : base;
    const modifiers = {
      '\u0302': vni ? '6' : plain.toLowerCase(), '\u031b': vni ? '7' : 'w',
      '\u0306': vni ? '8' : 'w', '\u0301': vni ? '1' : 's',
      '\u0300': vni ? '2' : 'f', '\u0309': vni ? '3' : 'r',
      '\u0303': vni ? '4' : 'x', '\u0323': vni ? '5' : 'j',
    };
    const missing = marks.filter(mark => !current?.normalize('NFD').includes(mark));
    const keys = stroke ? (vni ? '9' : 'd') : missing
      .sort((a,b) => Number(a === '\u0323') - Number(b === '\u0323'))
      .map(mark => modifiers[mark]).join('');
    return (current ? current + ' + ' : plain) + keys + ' → ' + goal;
  }

  function clearFlights() {
    for (const flight of flights) flight.cancel();
    flights.clear();
  }

  function sendFlight(label, origin, destination) {
    if (!label || !origin || !destination || reducedMotion.matches) return;
    const glyph = document.createElement('span');
    glyph.className = 'letter-flight';
    glyph.textContent = label;
    glyph.setAttribute('aria-hidden', 'true');
    const x = origin.left + origin.width / 2;
    const y = origin.top + origin.height / 2;
    const dx = destination.left + destination.width / 2 - x;
    const dy = destination.top + destination.height / 2 - y;
    const style = getComputedStyle(ui.reading);
    Object.assign(glyph.style, {
      position: 'fixed', left: `${x}px`, top: `${y}px`, pointerEvents: 'none',
      fontSize: '1.15rem', fontWeight: '700', color: style.color, zIndex: '3',
    });
    document.body.append(glyph);
    const center = 'translate(-50%, -50%)';
    const motion = glyph.animate([
      { transform: `${center} scale(.72)`, opacity: .7 },
      { transform: `${center} translate(${dx * .54}px, ${dy * .6 - 10}px)`, opacity: 1, offset: .55 },
      { transform: `${center} translate(${dx}px, ${dy}px) scale(.95)`, opacity: 0 },
    ], { duration: 270, easing: 'cubic-bezier(.215,.61,.355,1)' });
    flights.add(motion);
    const cleanup = () => { flights.delete(motion); glyph.remove(); };
    motion.addEventListener('finish', cleanup);
    motion.addEventListener('cancel', cleanup);
    return motion;
  }

  function showMistake() {
    ui.reading.classList.remove('is-mistake');
    clearTimeout(mistakeTimer);
    if (!reducedMotion.matches) void ui.reading.offsetWidth;
    ui.reading.classList.add('is-mistake');
    mistakeTimer = setTimeout(() => ui.reading.classList.remove('is-mistake'), 260);
    play('wrong');
  }

  function processInput(action, value = '', origin = null) {
    if (phase === 'paused' || phase === 'finished') return;

    if (phase === 'ready') {
      if (action !== 'key') return;
      startClock();
    }
    if (action === 'commit' && !entry.text) return;
    const from = origin?.getBoundingClientRect();
    const previous = (ui.words.querySelector('.is-next') ??
      ui.words.querySelector('.is-current'))?.getBoundingClientRect();
    const stage = byId('composition');
    const previousComposition = stage.textContent;
    const before = entry.text;
    entry = engine(action, value);
    if (action === 'back') {
      renderPrompt();
      updateClock();
      return;
    }
    if (entry.mistake || (action === 'commit' && !entry.exact)) {
      mistakes++;
      showMistake();
    } else {
      accepted++;
      if (preview && index === prompts.length - 1 && entry.exact) {
        play('cleared');
        stopClock();
        phase = 'finished';
        renderPrompt();
        updateClock();
        updateStatus();
        return;
      }
      if (action === 'commit') {
        play('cleared');
        completedCharacters += characters(prompts[index]).length;
        index++;
        if (!preview) extendPrompts();
        entry = engine('reset');
      } else {
        if (entry.text && !before.startsWith(entry.text)) play('correct');
        const letters = characters(entry.text);
        const prior = characters(before);
        const changed = letters.findLastIndex((letter, i) => letter !== prior[i]);
        const destination = ui.words.querySelectorAll('.is-current > span')[changed];
        const target = destination?.getBoundingClientRect() ?? previous;
        renderPrompt();
        if (stage.textContent || previousComposition) {
          const box = byId('hints').getBoundingClientRect();
          const center = {left:box.left + box.width/2, top:box.top + box.height/2, width:0, height:0};
          const hit = sendFlight(value, from, center);
          const complete = letters[changed] === characters(prompts[index])[changed];
          const round = prompts;
          const impact = () => {
            if (round !== prompts || reducedMotion.matches) return;
            stage.animate([{transform:'scale(1)'},{transform:'translateY(-4px) scale(1.22,.91)'},{transform:'scale(.96,1.06)'},{transform:'none'}],
              {duration:215,easing:'cubic-bezier(.215,.61,.355,1)'});
            if (complete) sendFlight(letters[changed], center, target);
          };
          if (hit) hit.addEventListener('finish',impact); else impact();
        } else sendFlight(letters[changed] ?? value, from, target);
        updateClock();
        return;
      }
    }
    renderPrompt();
    updateClock();
  }

  function closeMenu(restore = false) {
    if (!keyMenu) return;
    keyMenu.remove();
    keyMenu = null;
    menuAnchor.setAttribute('aria-expanded', 'false');
    if (restore) menuAnchor.focus({ preventScroll: true });
    menuAnchor = null;
  }

  function showMenu(anchor, options, choose) {
    if (keyMenu && menuAnchor === anchor) {
      closeMenu(true);
      return;
    }
    closeMenu();
    keyMenu = document.createElement('div');
    keyMenu.className = 'key-menu';
    keyMenu.setAttribute('role', 'group');
    keyMenu.setAttribute('aria-label', anchor.getAttribute('aria-label'));
    for (const [value, label] of options) {
      const option = button(label, 'key-option');
      option.addEventListener('click', () => {
        choose(value, option);
        closeMenu();
        focusPractice();
      });
      keyMenu.append(option);
    }
    menuAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    ui.keys.append(keyMenu);
    const board = ui.keys.getBoundingClientRect();
    const key = anchor.getBoundingClientRect();
    const x = Math.min(Math.max(0, key.left - board.left), Math.max(0, board.width - keyMenu.offsetWidth));
    keyMenu.style.left = `${x}px`;
    keyMenu.style.bottom = `${board.bottom - key.top + 6}px`;
    keyMenu.firstElementChild.focus({ preventScroll: true });
  }

  function insertKey(value, origin) {
    processInput('key', value, origin);
    if (shifted) {
      shifted = false;
      renderKeyboard();
    }
  }

  function layoutKey(anchor) {
    showMenu(anchor, layout.layouts, id => {
      if (layout.id === id) return;
      enterLayout(id);
      renderPrompt();
      updateClock();
    });
  }

  function trackingKey(label, value, width = 1, options = {}) {
    const { name = label, classes = '', alternates = [], use = insertKey } = options;
    const key = button(label, `key ${classes}`.trim());
    key.style.setProperty('--key-width', width);
    key.dataset.key = value;
    key.setAttribute('aria-label', t(name));
    keys.set(value, key);
    let longPress;
    let menuOpened = false;
    if (alternates.length > 0) {
      key.setAttribute('aria-expanded', 'false');
      const open = () => {
        if (!key.isConnected) return;
        menuOpened = true;
        showMenu(key, alternates.map(alt => [alt, alt]), (alt, option) => insertKey(alt, option));
      };
      const cancel = () => clearTimeout(longPress);
      key.addEventListener('pointerdown', () => {
        menuOpened = false;
        longPress = setTimeout(open, 440);
      });
      for (const event of ['pointerup', 'pointercancel', 'pointerleave']) {
        key.addEventListener(event, cancel);
      }
      key.addEventListener('contextmenu', event => {
        event.preventDefault();
        cancel();
        if (!menuOpened) open();
      });
      key.addEventListener('keydown', event => {
        if (event.altKey && event.key === 'ArrowDown') {
          event.preventDefault();
          open();
        }
      });
      for (const alt of alternates) {
        if (!keys.has(alt)) keys.set(alt, key);
      }
    }
    key.addEventListener('click', event => {
      if (menuOpened && event.detail !== 0) return;
      use(value, key);
      if (!keyMenu && (event.detail !== 0 || !key.isConnected)) focusPractice();
    });
    return key;
  }

  function renderKeyboard() {
    closeMenu();
    keys.clear();
    const rows = engine('rows', shifted ? '1' : '0', symbols ? '1' : '0');
    const widest = Math.max(layout.id === 'kana' && !symbols ? 6 : 10,
      ...rows.map((row, i) => row.length + (i === rows.length - 1 ? 2.8 : 0)));
    const addRow = (children, width = widest) => {
      const row = document.createElement('div');
      row.className = 'key-row';
      row.style.setProperty('--key-units', width);
      row.append(...children);
      return row;
    };
    const keyboard = rows.map((row, i) => {
      const caps = row.map(([value, label, alternates]) => trackingKey(label, value, 1, { alternates }));
      if (i === rows.length - 1) {
        const shift = trackingKey('⇧', 'Shift', 1.4, {
          name: 'Shift', classes: 'key-control', use: () => {
            shifted = !shifted;
            renderKeyboard();
          },
        });
        shift.setAttribute('aria-pressed', String(shifted));
        caps.unshift(shift);
        caps.push(trackingKey('⌫', 'Backspace', 1.4, {
          name: 'Backspace', classes: 'key-control', use: (_, origin) => processInput('back', '', origin),
        }));
      }
      return addRow(caps);
    });
    const bottom = [trackingKey(symbols ? 'ABC' : '123', 'Symbols', 1.25, {
      name: symbols ? 'Letters' : 'Symbols', classes: 'key-control', use: () => {
        symbols = !symbols;
        shifted = false;
        renderKeyboard();
      },
    })];
    const hasSelector = layout.layouts.length > 1;
    if (hasSelector) {
      const selected = layout.layouts.find(([id]) => id === layout.id);
      const control = trackingKey(`${selected[1]} ▾`, 'Layout', 1.95, {
        name: `${t('Keyboard layout, ')}${selected[1]}`, classes: 'key-control key-layout', use: (_, anchor) => layoutKey(anchor),
      });
      control.setAttribute('aria-expanded', 'false');
      bottom.push(control);
    }
    const comma = locale === 'ja-JP' ? '、' : ',';
    const period = locale === 'ja-JP' ? '。' : '.';
    bottom.push(trackingKey(comma, comma));
    bottom.push(trackingKey('Space', ' ', hasSelector ? 2.75 : 4.7, {
      use: (_, origin) => processInput('commit', '', origin),
    }));
    bottom.push(trackingKey(period, period));
    bottom.push(trackingKey('Return', 'Enter', 2.05, {
      classes: 'key-control key-accent', use: (_, origin) => processInput('commit', '', origin),
    }));
    keyboard.push(addRow(bottom, 10));
    ui.keys.replaceChildren(...keyboard);
  }

  function flash(key) {
    if (!key) return;
    key.classList.add('is-pressed');
    clearTimeout(key.flashTimer);
    key.flashTimer = setTimeout(() => key.classList.remove('is-pressed'), 110);
  }

  const nativeInput = document.createElement('textarea');
  nativeInput.inputMode = 'none';
  nativeInput.autocomplete = 'off';
  nativeInput.spellcheck = false;
  nativeInput.tabIndex = -1;
  nativeInput.setAttribute('aria-label', t('Type the highlighted word'));
  Object.assign(nativeInput.style, {
    position: 'absolute', top: '0', left: '0', width: '1px', height: '1px',
    margin: '0', padding: '0',
    border: '0', opacity: '0', pointerEvents: 'none',
  });
  ui.reading.append(nativeInput);

  function focusPractice() {
    nativeInput.focus({ preventScroll: true });
  }

  function consumeNativeInput() {
    const value = nativeInput.value;
    nativeInput.value = '';
    for (const letter of characters(value)) {
      if (letter.trim()) processInput('key', letter);
      else processInput('commit');
    }
  }

  ui.reading.addEventListener('focus', focusPractice);
  ui.reading.addEventListener('click', event => {
    if (!event.target.closest('button')) focusPractice();
  });
  nativeInput.addEventListener('input', event => {
    if (!event.isComposing && event.inputType !== 'insertFromPaste') consumeNativeInput();
  });
  nativeInput.addEventListener('compositionend', consumeNativeInput);
  nativeInput.addEventListener('paste', event => event.preventDefault());
  nativeInput.addEventListener('drop', event => event.preventDefault());

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && keyMenu) {
      closeMenu(true);
      return;
    }
    if (keyMenu || phase === 'paused' || phase === 'finished' || event.isComposing ||
        (event.ctrlKey && !event.getModifierState('AltGraph')) || event.metaKey ||
        (event.altKey && !event.getModifierState('AltGraph'))) return;
    const target = event.target;
    const surface = ui.reading.getBoundingClientRect();
    if (surface.bottom < 0 || surface.top > innerHeight) return;
    if (target !== nativeInput && (target.matches('input, textarea, select, [contenteditable]') ||
        (target.closest('button, a, summary') && ['Enter', ' '].includes(event.key)))) return;
    if (target !== document.body && target !== nativeInput && !target.closest('.book, .languages')) return;
    const action = event.key === 'Backspace' ? 'back' : [' ', 'Enter'].includes(event.key) ? 'commit' : 'key';
    if (action === 'key' && characters(event.key).length !== 1) return;
    event.preventDefault();
    const punctuation = locale === 'ja-JP' ? { ',': '、', '.': '。' } : {};
    const physical = punctuation[event.key] ?? event.key;
    const value = action === 'key' ? window.rabbitInput('physical', physical, '') : event.key;
    const key = keys.get(value) ?? keys.get(value.toLowerCase()) ?? keys.get(value.toUpperCase());
    flash(key);
    processInput(action, value, key);
  });

  document.addEventListener('pointerdown', event => {
    if (keyMenu && !keyMenu.contains(event.target) && !menuAnchor.contains(event.target)) closeMenu();
  });
  for (const control of languages) {
    control.addEventListener('click', () => reset(control.dataset.locale));
  }
  ui.reset.addEventListener('click', () => reset());
  ui.toggle.addEventListener('click', togglePause);
  ui.audio.addEventListener('click', () => {
    muted = !muted;
    savePreference('rabbit-sound', muted ? 'off' : 'on');
    if (muted) stopSounds();
    updateSoundButton();
    focusPractice();
  });
  ui.theme.addEventListener('click', () => {
    const dark = !document.documentElement.classList.contains('dark');
    setTheme(dark);
    savePreference('rabbit-theme', dark ? 'dark' : 'light');
    focusPractice();
  });
  window.addEventListener('rabbit-language', () => {
    nativeInput.setAttribute('aria-label', t('Type the highlighted word'));
    setTheme(document.documentElement.classList.contains('dark'));
    updateSoundButton();
    updateStatus();
    renderPrompt();
    renderKeyboard();
    positionPassage();
  });
  setTheme(readPreference('rabbit-theme') === 'dark');
  updateSoundButton();
  if (typeof window.rabbitInput === 'function' && window.practiceWords?.['en-US']?.length) {
    const linkLocale = new URLSearchParams(location.search).get('lang');
    reset(languages.some(control => control.dataset.locale === linkLocale) &&
      window.practiceWords[linkLocale]?.length ? linkLocale : 'en-US', false);
  } else {
    ui.message.textContent = t('Practice could not load. Reload the page to try again.');
  }
})();
