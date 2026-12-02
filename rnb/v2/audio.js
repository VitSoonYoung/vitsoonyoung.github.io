// Short pitch bends give each cue a rubbery attack and a liquid release.
let context;
let master;
export const muteKey = 'ring-and-balls-v2-muted';
export let muted = false;
try { muted = localStorage.getItem(muteKey) === 'true'; } catch {}
const samples = {stretch: [], explode: [], pop: []};

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, .012);
  try { localStorage.setItem(muteKey, String(muted)); } catch {}
}

export function enableAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  if (!context) {
    context = new Audio();
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(context.destination);
    for (const [kind, count] of [['stretch', 5], ['explode', 3], ['pop', 9]]) {
      for (let i = 1; i <= count; i++) {
        const url = new URL('./sounds/' + kind + i + '.wav', import.meta.url);
        samples[kind].push(fetch(url).then(r => r.arrayBuffer()).then(bytes => context.decodeAudioData(bytes)).catch(() => null));
      }
    }
  }
  if (context.state !== 'running') context.resume().catch(() => {});
}

let stretchToken = 0;
let stretchVoice;
export function stopStretch() {
  stretchToken++;
  if (stretchVoice) {
    stretchVoice.stop();
    stretchVoice = undefined;
  }
}

export async function playSample(kind) {
  const token = stretchToken;
  if (!context || muted || document.hidden) return;
  const variants = samples[kind];
  const buffer = await variants[Math.floor(Math.random() * variants.length)];
  if (!buffer || muted || document.hidden || (kind === 'stretch' && token !== stretchToken)) return;
  const voice = context.createBufferSource();
  const gain = context.createGain();
  voice.buffer = buffer;
  if (kind === 'pop') gain.gain.value = .3;
  if (kind === 'stretch') {
    stretchVoice = voice;
    voice.playbackRate.value = .8 + Math.random() * .4;
    gain.gain.value = .5;
  }
  voice.connect(gain).connect(master);
  voice.onended = () => { if (stretchVoice === voice) stretchVoice = undefined; voice.disconnect(); gain.disconnect(); };
  voice.start();
  return true;
}

const cues = {
  unlock: [[0, 340, 510, .16], [.12, 520, 790, .26]],
  victory: [[0, 310, 390, .2], [.15, 395, 495, .21], [.32, 490, 590, .22], [.52, 620, 785, .48]]
};

export function playCue(name) {
  if (muted || !context || context.state !== 'running' || document.hidden) return;
  for (const [delay, start, end, duration] of cues[name]) {
    const time = context.currentTime + delay;
    const voice = context.createOscillator();
    const envelope = context.createGain();
    voice.type = 'sine';
    voice.frequency.setValueAtTime(start, time);
    voice.frequency.exponentialRampToValueAtTime(end, time + duration * .74);
    envelope.gain.setValueAtTime(.0001, time);
    envelope.gain.exponentialRampToValueAtTime(.13, time + .014);
    envelope.gain.exponentialRampToValueAtTime(.0001, time + duration);
    voice.connect(envelope).connect(master);
    voice.onended = () => { voice.disconnect(); envelope.disconnect(); };
    voice.start(time);
    voice.stop(time + duration);
  }
}
