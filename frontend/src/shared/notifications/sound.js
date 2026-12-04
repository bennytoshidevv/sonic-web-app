// A short "ding" and a phone vibration for things that need attention right away
// (a new delivery for a rider, a new order for staff). In-app only: no push notifications.
//
// The sound is made with the browser's Web Audio API, so no sound file or npm package is needed.
// Browsers block sound until the user has tapped or clicked the page once. unlockSound() runs on the
// first tap; before that, playAlert() simply stays quiet. Every step is in try/catch: a browser without
// sound or vibration support must never break the page.

const SOUND_KEY = 'sonic_alert_sound' // "on" / "off", saved in this browser only

let audio = null

export function soundEnabled() {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off'
  } catch {
    return true // private mode or blocked storage: default on
  }
}

export function saveSoundEnabled(on) {
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off')
  } catch {
    // storage blocked: the switch still works until the page reloads
  }
}

// Call once from a user tap/click: browsers only allow audio that a user started.
export function unlockSound() {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)()
    if (audio.state === 'suspended') audio.resume()
  } catch {
    audio = null
  }
}

// Two quick rising beeps, then a short vibration on phones.
export function playAlert() {
  try {
    if (audio && audio.state === 'running') {
      const start = audio.currentTime
      ;[880, 1320].forEach((frequency, i) => {
        const tone = audio.createOscillator()
        const volume = audio.createGain()
        tone.frequency.value = frequency
        volume.gain.setValueAtTime(0.0001, start + i * 0.18)
        volume.gain.exponentialRampToValueAtTime(0.25, start + i * 0.18 + 0.02)
        volume.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.18 + 0.16)
        tone.connect(volume).connect(audio.destination)
        tone.start(start + i * 0.18)
        tone.stop(start + i * 0.18 + 0.17)
      })
    }
  } catch {
    // no sound: fine
  }
  try {
    navigator.vibrate?.([200, 100, 200])
  } catch {
    // no vibration: fine
  }
}
