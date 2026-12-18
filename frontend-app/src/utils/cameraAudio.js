// Utilitas audio berbasis Web Audio API (tanpa file audio eksternal)

let sharedContext = null

function getAudioContext() {
  if (typeof window === 'undefined') return null

  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return null

  if (!sharedContext || sharedContext.state === 'closed') {
    sharedContext = new AudioCtx()
  }

  return sharedContext
}

export function unlockAudio() {
  const ctx = getAudioContext()
  if (!ctx) return null

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {})
  }

  return ctx
}

export function playCountdownBeep(secondsLeft = 3) {
  const ctx = unlockAudio()
  if (!ctx) return

  try {
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(secondsLeft === 1 ? 1046.5 : 880, now)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(now)
    osc.stop(now + 0.13)
  } catch {
    // Abaikan jika browser memblokir AudioContext
  }
}

export function playShutterSound() {
  const ctx = unlockAudio()
  if (!ctx) return

  try {
    const now = ctx.currentTime

    // Buat buffer white noise singkat untuk efek mekanis "cek-rek"
    const sampleCount = Math.floor(ctx.sampleRate * 0.06)
    const noiseBuffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate)
    const channelData = noiseBuffer.getChannelData(0)

    for (let i = 0; i < sampleCount; i += 1) {
      channelData[i] = Math.random() * 2 - 1
    }

    function triggerClick(startTime, freqStart, noiseGainPeak) {
      const noise = ctx.createBufferSource()
      noise.buffer = noiseBuffer

      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(2000, startTime)
      filter.Q.setValueAtTime(1.4, startTime)

      const noiseGain = ctx.createGain()
      noiseGain.gain.setValueAtTime(0.001, startTime)
      noiseGain.gain.exponentialRampToValueAtTime(noiseGainPeak, startTime + 0.004)
      noiseGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.045)

      noise.connect(filter)
      filter.connect(noiseGain)
      noiseGain.connect(ctx.destination)

      noise.start(startTime)
      noise.stop(startTime + 0.05)

      const thump = ctx.createOscillator()
      const thumpGain = ctx.createGain()

      thump.type = 'triangle'
      thump.frequency.setValueAtTime(freqStart, startTime)
      thump.frequency.exponentialRampToValueAtTime(55, startTime + 0.035)

      thumpGain.gain.setValueAtTime(0.001, startTime)
      thumpGain.gain.exponentialRampToValueAtTime(0.18, startTime + 0.004)
      thumpGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.04)

      thump.connect(thumpGain)
      thumpGain.connect(ctx.destination)

      thump.start(startTime)
      thump.stop(startTime + 0.045)
    }

    // "Cek" + "rek"
    triggerClick(now, 190, 0.28)
    triggerClick(now + 0.06, 240, 0.2)
  } catch {
    // Abaikan jika browser memblokir AudioContext
  }
}