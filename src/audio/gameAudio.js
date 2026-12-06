const STORAGE = {
  musicEnabled: 'wmr-music-enabled',
  sfxEnabled: 'wmr-sfx-enabled',
  musicVolume: 'wmr-music-volume',
}

const RACE_BASS = [40, 40, 0, 40, 43, 43, 0, 45, 40, 40, 47, 0, 45, 43, 0, 40]
const RACE_LEAD = [76, 0, 79, 81, 0, 79, 76, 0, 84, 0, 81, 79, 0, 76, 72, 0]
const ROAM_BASS = [48, 0, 0, 48, 0, 0, 52, 0, 45, 0, 0, 45, 0, 47, 0, 45]
const ROAM_LEAD = [0, 0, 72, 0, 0, 76, 0, 74, 0, 0, 72, 0, 69, 0, 67, 0]
const ROAM_CHORDS = [
  [60, 64, 67],
  [57, 60, 64],
  [53, 57, 60],
  [55, 59, 62],
]

let ctx
let musicGain
let sfxGain
let noiseBuffer
let schedulerId
let nextNoteTime = 0
let step = 0
let currentMode = 'roam'
let musicWanted = false
let settings = loadAudioSettings()
let unlockBound = false

function readBool(key, fallback) {
  try {
    const value = localStorage.getItem(key)
    if (value === null) return fallback
    return value === 'true'
  } catch {
    return fallback
  }
}

export function loadAudioSettings() {
  let musicVolume = 70
  try {
    const stored = localStorage.getItem(STORAGE.musicVolume)
    if (stored !== null) {
      musicVolume = Math.min(100, Math.max(0, Number(stored) || 0))
    }
  } catch {
    musicVolume = 70
  }

  return {
    musicEnabled: readBool(STORAGE.musicEnabled, true),
    sfxEnabled: readBool(STORAGE.sfxEnabled, true),
    musicVolume,
  }
}

export function saveAudioSettings(next) {
  settings = { ...settings, ...next }
  try {
    localStorage.setItem(STORAGE.musicEnabled, String(settings.musicEnabled))
    localStorage.setItem(STORAGE.sfxEnabled, String(settings.sfxEnabled))
    localStorage.setItem(STORAGE.musicVolume, String(settings.musicVolume))
  } catch {
    // Ignore private-mode storage failures; audio still works for this session.
  }
  applySettings()
}

function midiToFreq(midi) {
  return 440 * 2 ** ((midi - 69) / 12)
}

function ensureContext() {
  if (ctx) return ctx

  const AudioCtx = window.AudioContext || window.webkitAudioContext
  ctx = new AudioCtx()
  musicGain = ctx.createGain()
  sfxGain = ctx.createGain()
  musicGain.connect(ctx.destination)
  sfxGain.connect(ctx.destination)

  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate)
  const data = noiseBuffer.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) {
    data[i] = Math.random() * 2 - 1
  }

  applySettings()
  return ctx
}

function applySettings() {
  if (!ctx) return
  const musicLevel = settings.musicEnabled ? settings.musicVolume / 100 : 0
  musicGain.gain.setTargetAtTime(musicLevel * 0.22, ctx.currentTime, 0.05)
  sfxGain.gain.setTargetAtTime(settings.sfxEnabled ? 0.9 : 0, ctx.currentTime, 0.03)

  if (musicWanted && settings.musicEnabled && settings.musicVolume > 0) {
    startScheduler()
  } else {
    stopScheduler()
  }
}

export function bindAudioUnlock() {
  if (unlockBound) return
  unlockBound = true

  const unlock = () => {
    ensureContext()
    if (ctx.state === 'suspended') {
      ctx.resume()
    }
    applySettings()
  }

  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
}

function playOsc(dest, { type, freq, freqEnd, start, duration, peak = 0.12, attack = 0.012 }) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, start)
  if (freqEnd) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), start + duration)
  }
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(peak, start + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  osc.connect(gain)
  gain.connect(dest)
  osc.start(start)
  osc.stop(start + duration + 0.02)
}

function playNoise(dest, { start, duration, peak = 0.08, highpass = 0, lowpass = 0 }) {
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)

  let node = src
  if (highpass) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.value = highpass
    src.connect(filter)
    node = filter
  }
  if (lowpass) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = lowpass
    node.connect(filter)
    node = filter
  }

  node.connect(gain)
  gain.connect(dest)
  src.start(start)
  src.stop(start + duration + 0.02)
}

function scheduleStep(time) {
  const isRace = currentMode === 'race'
  const index = step % 16
  const bar = Math.floor(step / 16) % 4

  if (isRace) {
    playNoise(musicGain, {
      start: time,
      duration: index % 2 === 0 ? 0.04 : 0.025,
      peak: index % 2 === 0 ? 0.045 : 0.02,
      highpass: 7000,
    })

    if (index === 0 || index === 6 || index === 8 || index === 14) {
      playOsc(musicGain, {
        type: 'sine',
        freq: 150,
        freqEnd: 38,
        start: time,
        duration: 0.16,
        peak: 0.55,
        attack: 0.004,
      })
    }

    if (index === 4 || index === 12) {
      playNoise(musicGain, {
        start: time,
        duration: 0.12,
        peak: 0.22,
        highpass: 1200,
        lowpass: 5000,
      })
      playOsc(musicGain, {
        type: 'triangle',
        freq: 190,
        freqEnd: 110,
        start: time,
        duration: 0.1,
        peak: 0.12,
      })
    }

    if (RACE_BASS[index]) {
      playOsc(musicGain, {
        type: 'square',
        freq: midiToFreq(RACE_BASS[index]),
        start: time,
        duration: 0.12,
        peak: 0.09,
      })
    }

    if (RACE_LEAD[index]) {
      playOsc(musicGain, {
        type: 'sawtooth',
        freq: midiToFreq(RACE_LEAD[index]),
        start: time,
        duration: 0.14,
        peak: 0.05,
      })
    }
    return
  }

  if (index % 2 === 0) {
    playNoise(musicGain, {
      start: time,
      duration: 0.05,
      peak: 0.018,
      highpass: 5000,
    })
  }

  if (index === 0 || index === 10) {
    playOsc(musicGain, {
      type: 'sine',
      freq: 110,
      freqEnd: 42,
      start: time,
      duration: 0.22,
      peak: 0.28,
      attack: 0.01,
    })
  }

  if (index === 8) {
    playNoise(musicGain, {
      start: time,
      duration: 0.14,
      peak: 0.08,
      highpass: 900,
      lowpass: 2800,
    })
  }

  if (index === 0) {
    ROAM_CHORDS[bar].forEach((midi) => {
      playOsc(musicGain, {
        type: 'triangle',
        freq: midiToFreq(midi),
        start: time,
        duration: 1.6,
        peak: 0.035,
        attack: 0.04,
      })
    })
  }

  if (ROAM_BASS[index]) {
    playOsc(musicGain, {
      type: 'sine',
      freq: midiToFreq(ROAM_BASS[index]),
      start: time,
      duration: 0.28,
      peak: 0.12,
    })
  }

  if (ROAM_LEAD[index]) {
    playOsc(musicGain, {
      type: 'sine',
      freq: midiToFreq(ROAM_LEAD[index]),
      start: time,
      duration: 0.35,
      peak: 0.07,
      attack: 0.02,
    })
  }
}

function schedulerTick() {
  if (!ctx) return
  const secondsPerStep = currentMode === 'race' ? 60 / 140 / 4 : 60 / 90 / 4
  while (nextNoteTime < ctx.currentTime + 0.12) {
    scheduleStep(nextNoteTime)
    nextNoteTime += secondsPerStep
    step += 1
  }
}

function startScheduler() {
  ensureContext()
  if (schedulerId || ctx.state === 'suspended') return
  if (!settings.musicEnabled || settings.musicVolume <= 0) return
  nextNoteTime = ctx.currentTime + 0.05
  schedulerTick()
  schedulerId = window.setInterval(schedulerTick, 25)
}

function stopScheduler() {
  if (schedulerId) {
    window.clearInterval(schedulerId)
    schedulerId = null
  }
}

export function startBackground(mode) {
  currentMode = mode === 'race' ? 'race' : 'roam'
  musicWanted = true
  step = 0
  bindAudioUnlock()
  ensureContext()
  stopScheduler()
  applySettings()
}

export function stopBackground() {
  musicWanted = false
  stopScheduler()
}

export function playCollectSound() {
  if (!settings.sfxEnabled) return
  bindAudioUnlock()
  ensureContext()
  if (ctx.state === 'suspended') {
    ctx.resume()
  }

  const start = ctx.currentTime
  playOsc(sfxGain, {
    type: 'square',
    freq: 880,
    start,
    duration: 0.09,
    peak: 0.18,
    attack: 0.005,
  })
  playOsc(sfxGain, {
    type: 'square',
    freq: 1320,
    start: start + 0.07,
    duration: 0.12,
    peak: 0.16,
    attack: 0.005,
  })
  playOsc(sfxGain, {
    type: 'sine',
    freq: 1760,
    start: start + 0.12,
    duration: 0.16,
    peak: 0.1,
  })
  playNoise(sfxGain, {
    start,
    duration: 0.08,
    peak: 0.05,
    highpass: 2500,
  })
}
