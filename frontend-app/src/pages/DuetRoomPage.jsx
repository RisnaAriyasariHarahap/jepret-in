import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiFetch } from '../api.js'
import { useAuth } from '../context/AuthContext.jsx'
import Navbar from '../components/landing/Navbar.jsx'
import Footer from '../components/landing/Footer.jsx'
import { buildPhotostrip } from '../utils/photostrip.js'

/* =====================================================================
   Duet / LDR Photo Room
   Halaman: /duet (buat room) dan /duet/:kode (gabung, foto, hasil).
   Semua gaya ada di bawah (blok <style> berprefix .duet-*); tidak memakai App.css.
   ===================================================================== */

const SHOTS = 4 // foto per peserta = jumlah kotak foto di photostrip
const BOX_W = 1200 // ukuran kerja satu kotak foto (rasio 3:2 ~ kotak di template)
const BOX_H = 800
const BOX_GAP = 8

const LAYOUTS = [
  { id: '2-horizontal', label: '2 Slot Horizontal', desc: 'Kiri – Kanan' },
  { id: '2-vertical', label: '2 Slot Vertikal', desc: 'Atas – Bawah' },
  { id: '3-grid', label: '3 Slot Grid', desc: '1 besar + 2 kecil' },
  { id: '4-grid', label: '4 Slot Grid', desc: 'Kotak 2 × 2' },
]

const MODES = [
  { id: 'live', label: 'Live Bareng', desc: 'Hitung mundur 3·2·1 dan jepret serentak di semua layar.' },
  { id: 'async', label: 'Gantian', desc: 'Foto duluan, lalu kirim tautan. Teman menyusul kapan saja.' },
]

const FALLBACK_TEMPLATE = {
  name: 'Duet',
  background: '#fff0f5',
  accent: '#e87fa0',
  decoration: '♡',
  tag: 'DUET',
  config: null,
}

/* ---------- Geometri layout & kanvas ---------- */

// Posisi tiap slot di dalam satu kotak foto template
function getSlotRects(type, w, h, gap) {
  const halfW = (w - gap) / 2
  const halfH = (h - gap) / 2

  if (type === '2-horizontal') {
    return [
      { x: 0, y: 0, w: halfW, h },
      { x: halfW + gap, y: 0, w: halfW, h },
    ]
  }

  if (type === '2-vertical') {
    return [
      { x: 0, y: 0, w, h: halfH },
      { x: 0, y: halfH + gap, w, h: halfH },
    ]
  }

  if (type === '3-grid') {
    return [
      { x: 0, y: 0, w: halfW, h },
      { x: halfW + gap, y: 0, w: halfW, h: halfH },
      { x: halfW + gap, y: halfH + gap, w: halfW, h: halfH },
    ]
  }

  return [
    { x: 0, y: 0, w: halfW, h: halfH },
    { x: halfW + gap, y: 0, w: halfW, h: halfH },
    { x: 0, y: halfH + gap, w: halfW, h: halfH },
    { x: halfW + gap, y: halfH + gap, w: halfW, h: halfH },
  ]
}

function slotAspect(type, slotIndex) {
  const rect = getSlotRects(type, BOX_W, BOX_H, BOX_GAP)[slotIndex]

  return rect ? rect.w / rect.h : 1
}

// object-fit: cover di kanvas: gambar memenuhi kotak, dipotong dari tengah, tidak gepeng
function drawCover(ctx, image, x, y, w, h) {
  const fit = Math.max(w / image.width, h / image.height)
  const drawW = image.width * fit
  const drawH = image.height * fit

  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.drawImage(image, x + (w - drawW) / 2, y + (h - drawH) / 2, drawW, drawH)
  ctx.restore()
}

function drawPlaceholder(ctx, rect, label) {
  ctx.save()
  ctx.fillStyle = '#fdeef3'
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
  ctx.strokeStyle = '#e9a9bd'
  ctx.lineWidth = 4
  ctx.setLineDash([16, 12])
  ctx.strokeRect(rect.x + 10, rect.y + 10, rect.w - 20, rect.h - 20)
  ctx.setLineDash([])
  ctx.fillStyle = '#b86a85'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `bold ${Math.round(Math.min(rect.w, rect.h) * 0.16)}px Arial`
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2)
  ctx.restore()
}

// Menggabungkan foto semua peserta untuk SATU kotak foto. images[slot] boleh null.
function composeBox(layoutType, images, width = BOX_W, height = BOX_H) {
  const canvas = document.createElement('canvas')

  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  const scale = width / BOX_W

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)

  getSlotRects(layoutType, width, height, BOX_GAP * scale).forEach((rect, index) => {
    const image = images[index]

    if (image) drawCover(ctx, image, rect.x, rect.y, rect.w, rect.h)
    else drawPlaceholder(ctx, rect, `Slot ${index + 1}`)
  })

  return canvas
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()

    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = src
  })
}

// Foto dari kamera dipotong persis sebesar slot (tengah), dipantulkan seperti selfie,
// lalu dikecilkan agar unggahan ringan.
function captureFrame(video, aspect, maxSide = 640) {
  const vw = video.videoWidth
  const vh = video.videoHeight
  let cropW = vw
  let cropH = vw / aspect

  if (cropH > vh) {
    cropH = vh
    cropW = vh * aspect
  }

  const scale = Math.min(1, maxSide / Math.max(cropW, cropH))
  const canvas = document.createElement('canvas')

  canvas.width = Math.round(cropW * scale)
  canvas.height = Math.round(cropH * scale)

  const ctx = canvas.getContext('2d')

  ctx.translate(canvas.width, 0)
  ctx.scale(-1, 1)
  ctx.drawImage(video, (vw - cropW) / 2, (vh - cropH) / 2, cropW, cropH, 0, 0, canvas.width, canvas.height)

  // Server menolak foto > ~110 KB; turunkan kualitas bila perlu
  let quality = 0.82
  let url = canvas.toDataURL('image/jpeg', quality)

  while (url.length > 140000 && quality > 0.4) {
    quality -= 0.1
    url = canvas.toDataURL('image/jpeg', quality)
  }

  return url
}

// Menyusun photostrip akhir memakai pembuat photostrip yang sudah ada di aplikasi
async function composeFinalStrip(room, slotPhotos) {
  const images = await Promise.all(
    Array.from({ length: room.maxParticipants }, async (_, slot) => {
      const photos = slotPhotos.find((item) => item.index === slot)?.photos || []

      return Promise.all(photos.map(loadImage))
    })
  )

  const boxes = []

  for (let shot = 0; shot < SHOTS; shot += 1) {
    const canvas = composeBox(room.layoutType, images.map((slotImages) => slotImages[shot] || null))

    boxes.push(canvas.toDataURL('image/jpeg', 0.92))
  }

  return buildPhotostrip(boxes, room.template || FALLBACK_TEMPLATE)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function getCodeFromUrl() {
  const parts = window.location.pathname.split('/').filter(Boolean)

  return parts[0] === 'duet' && parts[1] ? parts[1].toUpperCase() : null
}

function formatTimeLeft(expiresAt, now) {
  const ms = new Date(expiresAt).getTime() - now

  if (ms <= 0) return 'berakhir'

  const hours = Math.floor(ms / 3600000)
  const minutes = Math.floor((ms % 3600000) / 60000)

  return hours > 0 ? `${hours} jam ${minutes} menit` : `${minutes} menit`
}

/* ---------- Kamera ---------- */

function useCamera() {
  const videoRef = useRef(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    let stream = null

    async function start() {
      setReady(false)
      setError('')

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Browser tidak mendukung kamera.')
        }

        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        })

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        if (!videoRef.current) throw new Error('Tampilan kamera belum siap.')

        videoRef.current.srcObject = stream
        await videoRef.current.play()

        if (!cancelled) setReady(true)
      } catch (err) {
        if (!cancelled) {
          setError(
            err?.name === 'NotAllowedError'
              ? 'Akses kamera ditolak. Izinkan kamera di browser lalu coba lagi.'
              : 'Kamera tidak dapat dibuka. Periksa izin kamera dan coba lagi.'
          )
        }
      }
    }

    start()

    return () => {
      cancelled = true
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [attempt])

  return { videoRef, ready, error, retry: () => setAttempt((value) => value + 1) }
}

/* ---------- Realtime (mode Live): Supabase Broadcast + Presence ---------- */

function useDuetRealtime({ enabled, roomCode, presenceKey, meta, onStart, onUploaded }) {
  const [online, setOnline] = useState({})
  const [status, setStatus] = useState('idle')
  const channelRef = useRef(null)
  const metaRef = useRef(meta)
  const onStartRef = useRef(onStart)
  const onUploadedRef = useRef(onUploaded)

  useEffect(() => {
    metaRef.current = meta
    onStartRef.current = onStart
    onUploadedRef.current = onUploaded
  })

  useEffect(() => {
    if (!enabled) return undefined

    const url = import.meta.env.VITE_SUPABASE_URL
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY

    if (!url || !key) {
      setStatus('unconfigured')
      return undefined
    }

    let cancelled = false
    let client = null
    let channel = null

    setStatus('connecting')

    // Dimuat saat dibutuhkan saja, supaya halaman lain tidak ikut berat
    import('@supabase/supabase-js')
      .then(({ createClient }) => {
        if (cancelled) return

        client = createClient(url, key, {
          auth: { persistSession: false, autoRefreshToken: false },
        })

        channel = client.channel(`duet:${roomCode}`, {
          config: { broadcast: { self: true }, presence: { key: presenceKey } },
        })

        channel
          .on('broadcast', { event: 'start' }, ({ payload }) => onStartRef.current?.(payload))
          .on('broadcast', { event: 'uploaded' }, ({ payload }) => onUploadedRef.current?.(payload))
          .on('presence', { event: 'sync' }, () => {
            const next = {}

            Object.values(channel.presenceState()).forEach((entries) => {
              entries.forEach((entry) => {
                if (entry.slot !== undefined) next[entry.slot] = entry
              })
            })
            setOnline(next)
          })
          .subscribe((state) => {
            if (cancelled) return

            if (state === 'SUBSCRIBED') {
              setStatus('connected')
              channel.track(metaRef.current)
            } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
              setStatus('error')
            }
          })

        channelRef.current = channel
      })
      .catch(() => {
        if (!cancelled) setStatus('error')
      })

    return () => {
      cancelled = true
      channelRef.current = null

      if (client && channel) client.removeChannel(channel)
    }
  }, [enabled, roomCode, presenceKey])

  // Kabari peserta lain setiap kali status kita berubah (mis. kamera siap)
  const metaKey = JSON.stringify(meta)

  useEffect(() => {
    if (status === 'connected') channelRef.current?.track(metaRef.current)
  }, [metaKey, status])

  const send = useCallback((event, payload) => {
    channelRef.current?.send({ type: 'broadcast', event, payload })
  }, [])

  return { online, status, send }
}

/* ---------- Komponen kecil ---------- */

function LayoutThumb({ type, hostSlot = null, slots = null, onPick, pickLabel }) {
  const rects = getSlotRects(type, 1, 1, 0.03)

  return (
    <div className="duet-thumb" role="group" aria-label={`Layout ${type}`}>
      {rects.map((rect, index) => {
        const slot = slots?.[index]
        const classes = ['duet-thumb-slot']

        if (hostSlot === index) classes.push('is-picked')
        if (slot?.taken) classes.push('is-taken')
        if (slot?.isMe) classes.push('is-me')

        const style = {
          left: `${rect.x * 100}%`,
          top: `${rect.y * 100}%`,
          width: `${rect.w * 100}%`,
          height: `${rect.h * 100}%`,
        }

        return onPick ? (
          <button
            type="button"
            key={index}
            className={classes.join(' ')}
            style={style}
            onClick={() => onPick(index)}
            aria-label={`${pickLabel || 'Pilih'} slot ${index + 1}`}
            aria-pressed={hostSlot === index}
          >
            {index + 1}
          </button>
        ) : (
          <div key={index} className={classes.join(' ')} style={style}>
            {index + 1}
          </div>
        )
      })}
    </div>
  )
}

function UpgradeModal({ onClose, message }) {
  return (
    <div className="duet-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="duet-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="duet-upgrade-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="duet-modal-icon" aria-hidden="true">✨</div>
        <h2 id="duet-upgrade-title">Upgrade ke Premium</h2>
        <p>{message || 'Kuota percobaan Duet kamu sudah habis. Dengan Premium kamu bisa membuat room Duet tanpa batas.'}</p>
        <div className="duet-modal-actions">
          <a className="duet-btn" href="/#pricing">Lihat paket Premium</a>
          <button type="button" className="duet-btn duet-btn-ghost" onClick={onClose}>Nanti saja</button>
        </div>
      </div>
    </div>
  )
}

// Foto gabungan sementara (placeholder untuk slot yang belum terisi)
function StripPreview({ room, slotPhotos }) {
  const [urls, setUrls] = useState([])
  const signature = useMemo(
    () => (slotPhotos || []).map((slot) => `${slot.index}:${slot.photos.map((p) => (p ? p.length : 0)).join(',')}`).join('|'),
    [slotPhotos]
  )

  useEffect(() => {
    let cancelled = false

    async function build() {
      const images = await Promise.all(
        Array.from({ length: room.maxParticipants }, async (_, slot) => {
          const photos = slotPhotos?.find((item) => item.index === slot)?.photos || []

          return Promise.all(photos.map((photo) => (photo ? loadImage(photo).catch(() => null) : null)))
        })
      )

      const next = []

      for (let shot = 0; shot < SHOTS; shot += 1) {
        next.push(
          composeBox(room.layoutType, images.map((slotImages) => slotImages[shot] || null), 480, 320).toDataURL(
            'image/jpeg',
            0.8
          )
        )
      }

      if (!cancelled) setUrls(next)
    }

    build()

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.layoutType, room.maxParticipants, signature])

  return (
    <div className="duet-preview-grid">
      {urls.map((url, index) => (
        <img key={index} src={url} alt={`Pratinjau foto ${index + 1}`} />
      ))}
    </div>
  )
}

/* ---------- Kamera + hitung mundur + jepret ---------- */

function CaptureStage({
  aspect,
  mode,
  externalStart,
  mine,
  onReadyChange,
  onCaptured,
  onSequenceStart,
  onSequenceEnd,
  onRetryUpload,
}) {
  const { videoRef, ready, error, retry } = useCamera()
  const [localStart, setLocalStart] = useState(0)
  const [count, setCount] = useState(null)
  const [flash, setFlash] = useState(false)
  const [running, setRunning] = useState(false)
  const [shotNumber, setShotNumber] = useState(0)
  const callbacks = useRef({})

  useEffect(() => {
    callbacks.current = { onCaptured, onSequenceStart, onSequenceEnd, onReadyChange }
  })

  useEffect(() => {
    callbacks.current.onReadyChange?.(ready)
  }, [ready])

  const trigger = mode === 'live' ? externalStart : localStart

  useEffect(() => {
    if (!trigger || !ready) return undefined

    let cancelled = false

    async function run() {
      setRunning(true)
      callbacks.current.onSequenceStart?.()

      for (let shot = 0; shot < SHOTS; shot += 1) {
        setShotNumber(shot + 1)

        for (let n = 3; n >= 1; n -= 1) {
          setCount(n)
          await sleep(1000)

          if (cancelled) return
        }

        setCount(null)

        const video = videoRef.current

        if (!video?.videoWidth) break

        const url = captureFrame(video, aspect)

        setFlash(true)
        setTimeout(() => setFlash(false), 180)
        callbacks.current.onCaptured?.(shot, url)

        await sleep(1300)

        if (cancelled) return
      }

      setRunning(false)
      setShotNumber(0)
      callbacks.current.onSequenceEnd?.()
    }

    run()

    return () => {
      cancelled = true
      setRunning(false)
      setCount(null)
    }
  }, [trigger, ready, aspect, videoRef])

  const maxWidth = aspect >= 1 ? 560 : Math.round(420 * aspect + 120)

  return (
    <div className="duet-stage">
      <div className="duet-cam" style={{ aspectRatio: String(aspect), maxWidth }}>
        <video ref={videoRef} playsInline muted aria-label="Kamera" />
        {!ready && !error && <div className="duet-cam-note">Membuka kamera…</div>}
        {error && (
          <div className="duet-cam-note">
            <p>{error}</p>
            <button type="button" className="duet-btn duet-btn-small" onClick={retry}>Coba lagi</button>
          </div>
        )}
        {count !== null && <div className="duet-count" aria-live="assertive">{count}</div>}
        {running && count === null && <div className="duet-count duet-count-smile">📸</div>}
        {flash && <div className="duet-flash" />}
        {running && <div className="duet-cam-badge">Foto {shotNumber} / {SHOTS}</div>}
      </div>

      <div className="duet-thumbs" aria-label="Foto kamu">
        {Array.from({ length: SHOTS }, (_, index) => {
          const shot = mine[index]

          return (
            <div key={index} className={`duet-thumb-photo ${shot?.status === 'error' ? 'is-error' : ''}`}>
              {shot?.url ? <img src={shot.url} alt={`Fotomu ${index + 1}`} /> : <span>{index + 1}</span>}
              {shot?.status === 'uploading' && <em>Mengirim…</em>}
              {shot?.status === 'ok' && <em className="is-ok">✓</em>}
              {shot?.status === 'error' && (
                <button type="button" onClick={() => onRetryUpload(index)}>Kirim ulang</button>
              )}
            </div>
          )
        })}
      </div>

      {mode === 'async' && (
        <button
          type="button"
          className="duet-btn"
          disabled={!ready || running}
          onClick={() => setLocalStart((value) => value + 1)}
        >
          {running ? 'Sedang memotret…' : mine.some((shot) => shot?.url) ? 'Foto ulang' : 'Mulai foto (3 · 2 · 1)'}
        </button>
      )}
    </div>
  )
}

/* ---------- Halaman utama ---------- */

export default function DuetRoomPage() {
  const { profile, isLoggedIn, openAuth, updateProfile } = useAuth()
  const [roomCode, setRoomCode] = useState(getCodeFromUrl)
  const [room, setRoom] = useState(null)
  const [fatal, setFatal] = useState('')
  const [notice, setNotice] = useState('')
  const [upgrade, setUpgrade] = useState(null)
  const [now, setNow] = useState(() => Date.now())

  // Form pembuatan room
  const [templates, setTemplates] = useState([])
  const [layoutType, setLayoutType] = useState('2-horizontal')
  const [captureMode, setCaptureMode] = useState('live')
  const [templateId, setTemplateId] = useState('')
  const [hostSlot, setHostSlot] = useState(0)
  const [creating, setCreating] = useState(false)

  // Pengambilan foto
  const [capturing, setCapturing] = useState(false)
  const [mine, setMine] = useState(() => Array.from({ length: SHOTS }, () => null))
  const [liveStart, setLiveStart] = useState(0)
  const [cameraReady, setCameraReady] = useState(false)
  const [sequenceRunning, setSequenceRunning] = useState(false)
  const [slotPhotos, setSlotPhotos] = useState(null)
  const [result, setResult] = useState('')
  const [composeError, setComposeError] = useState('')
  const [copied, setCopied] = useState(false)

  const completedRef = useRef(false)
  const hostRefreshedRef = useRef(false)
  const roomRef = useRef(null)
  const cameraReadyRef = useRef(false)

  useEffect(() => {
    roomRef.current = room
  }, [room])

  const isLive = room?.captureMode === 'live'
  const joined = room?.mySlot !== null && room?.mySlot !== undefined
  const finished = Boolean(room && (room.allPhotosReady || room.status === 'completed'))
  const isUnlimited = Boolean(profile?.isPremium || profile?.role === 'admin')
  const trialLeft = profile?.duetTrialCount

  const inviteLink = roomCode ? `${window.location.origin}/duet/${roomCode}` : ''

  /* --- memuat room --- */

  const loadRoom = useCallback(async () => {
    if (!roomCode) return null

    try {
      const result = await apiFetch(`/api/duet/rooms/${roomCode}`)

      setRoom(result.data)
      setFatal('')

      return result.data
    } catch (err) {
      if (err.status === 404 || err.status === 410) {
        setFatal(err.status === 404 ? 'Room tidak ditemukan. Periksa lagi tautannya.' : 'Room ini sudah kedaluwarsa atau selesai.')
      } else if (err.status !== 401) {
        setNotice(err.message || 'Gagal memuat room')
      }

      return null
    }
  }, [roomCode])

  useEffect(() => {
    if (isLoggedIn && roomCode) loadRoom()
  }, [isLoggedIn, roomCode, loadRoom])

  // Sinkronisasi berkala (mode Live memakai Realtime, polling jadi cadangan)
  useEffect(() => {
    if (!isLoggedIn || !roomCode || fatal || finished) return undefined

    const timer = setInterval(() => {
      if (!document.hidden) loadRoom()
    }, isLive ? 5000 : 7000)

    return () => clearInterval(timer)
  }, [isLoggedIn, roomCode, fatal, finished, isLive, loadRoom])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000)

    return () => clearInterval(timer)
  }, [])

  // Daftar template untuk form pembuatan room
  useEffect(() => {
    if (roomCode) return undefined

    let cancelled = false

    apiFetch('/api/templates')
      .then((result) => {
        if (cancelled) return

        setTemplates(result.data || [])
        setTemplateId((current) => current || result.data?.find((item) => !item.locked)?.id || '')
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [roomCode, isLoggedIn])

  /* --- pratinjau foto peserta lain --- */

  const photoSignature = room?.slots?.map((slot) => `${slot.index}:${slot.photoCount}`).join('|')

  useEffect(() => {
    if (!room || !roomCode) return undefined

    if (!room.slots.some((slot) => slot.photoCount > 0)) {
      setSlotPhotos([])
      return undefined
    }

    let cancelled = false

    apiFetch(`/api/duet/rooms/${roomCode}/photos`)
      .then((result) => {
        if (!cancelled) setSlotPhotos(result.data.slots)
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode, photoSignature, room?.id])

  /* --- hasil akhir --- */

  useEffect(() => {
    if (!finished || result || !room) return undefined

    let cancelled = false

    async function compose() {
      try {
        const photos = await apiFetch(`/api/duet/rooms/${room.roomCode}/photos`)
        const strip = await composeFinalStrip(room, photos.data.slots)

        if (cancelled) return

        setResult(strip)

        // Tandai selesai (kuota host berkurang sekali, aman dipanggil berulang)
        if (joined && room.status !== 'completed' && !completedRef.current) {
          completedRef.current = true

          const done = await apiFetch('/api/duet/complete', {
            method: 'POST',
            body: JSON.stringify({ roomCode: room.roomCode }),
          })

          if (done.profile) updateProfile(done.profile)

          loadRoom()
        }
      } catch (err) {
        if (!cancelled) setComposeError(err.message || 'Gagal menyusun photostrip.')
      }
    }

    compose()

    return () => {
      cancelled = true
    }
  }, [finished, result, room, joined, updateProfile, loadRoom])

  // Host yang tidak menutup room sendiri (mis. tamu yang menyelesaikan): segarkan kuota di layarnya
  useEffect(() => {
    if (room?.status !== 'completed' || !room.isHost || hostRefreshedRef.current) return

    hostRefreshedRef.current = true

    apiFetch('/api/auth/me')
      .then((me) => {
        if (me.profile) updateProfile(me.profile)
      })
      .catch(() => {})
  }, [room?.status, room?.isHost, updateProfile])

  /* --- aksi --- */

  async function handleCreate() {
    setNotice('')

    if (!isLoggedIn) {
      openAuth('login')
      return
    }

    if (!isUnlimited && trialLeft === 0) {
      setUpgrade('')
      return
    }

    setCreating(true)

    try {
      const created = await apiFetch('/api/duet/create', {
        method: 'POST',
        body: JSON.stringify({ layoutType, captureMode, templateId, hostSlot }),
      })

      window.history.pushState({}, '', `/duet/${created.data.roomCode}`)
      setRoom(created.data)
      setRoomCode(created.data.roomCode)
    } catch (err) {
      if (err.status === 403 && err.code === 'DUET_QUOTA_EXHAUSTED') {
        setUpgrade(err.message)
      } else if (err.status === 403 && err.code === 'DUET_TEMPLATE_PREMIUM') {
        setUpgrade('Template ini khusus Premium. Pilih template lain atau upgrade ke Premium.')
      } else {
        setNotice(err.message || 'Gagal membuat room')
      }
    } finally {
      setCreating(false)
    }
  }

  async function handleJoin(slotIndex) {
    setNotice('')

    try {
      const joinedRoom = await apiFetch('/api/duet/join', {
        method: 'POST',
        body: JSON.stringify({ roomCode, slotIndex }),
      })

      setRoom(joinedRoom.data)
    } catch (err) {
      setNotice(err.message || 'Gagal bergabung')
      loadRoom()
    }
  }

  async function uploadShot(shot, url) {
    setMine((current) => current.map((item, index) => (index === shot ? { url, status: 'uploading' } : item)))

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await apiFetch('/api/duet/photo', {
          method: 'POST',
          body: JSON.stringify({ roomCode, shotIndex: shot, image: url }),
        })

        setMine((current) => current.map((item, index) => (index === shot ? { url, status: 'ok' } : item)))
        sendRef.current?.('uploaded', { slot: roomRef.current?.mySlot, shot })

        return
      } catch (err) {
        if (err.status && err.status < 500 && err.status !== 429) break

        await sleep(600 * (attempt + 1))
      }
    }

    setMine((current) => current.map((item, index) => (index === shot ? { url, status: 'error' } : item)))
  }

  function handleCaptured(shot, url) {
    uploadShot(shot, url)
  }

  function handleRetryUpload(shot) {
    const url = mine[shot]?.url

    if (url) uploadShot(shot, url)
  }

  function handleSequenceEnd() {
    setSequenceRunning(false)
    loadRoom()
  }

  function handleSequenceStart() {
    setSequenceRunning(true)
    setMine(Array.from({ length: SHOTS }, () => null))
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(inviteLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setNotice('Tidak bisa menyalin otomatis. Salin tautan secara manual.')
    }
  }

  async function shareLink() {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Duet Jepret.in', text: 'Yuk foto bareng di Jepret.in!', url: inviteLink })
        return
      } catch {
        // dibatalkan pengguna
      }
    }

    copyLink()
  }

  /* --- realtime (mode Live) --- */

  const sendRef = useRef(null)

  const realtimeMeta = useMemo(
    () => ({ slot: room?.mySlot ?? -1, name: profile?.fullName || 'Peserta', ready: cameraReady }),
    [room?.mySlot, profile?.fullName, cameraReady]
  )

  const realtime = useDuetRealtime({
    enabled: Boolean(isLive && joined && !finished && isLoggedIn),
    roomCode,
    presenceKey: `${profile?.id || 'u'}-${room?.mySlot ?? 'x'}`,
    meta: realtimeMeta,
    onStart: () => {
      if (cameraReadyRef.current) setLiveStart((value) => value + 1)
    },
    onUploaded: () => loadRoom(),
  })

  useEffect(() => {
    sendRef.current = realtime.send
  }, [realtime.send])

  useEffect(() => {
    cameraReadyRef.current = cameraReady
  }, [cameraReady])

  // Ada peserta yang baru online (bergabung): segarkan daftar slot tanpa menunggu polling
  const onlineKey = Object.keys(realtime.online).sort().join(',')

  useEffect(() => {
    if (isLive && onlineKey) loadRoom()
  }, [isLive, onlineKey, loadRoom])

  const everyoneReady =
    room &&
    room.slots.length > 0 &&
    room.slots.every((slot) => realtime.online[slot.index]?.ready)

  function startLiveSession() {
    realtime.send('start', { id: Date.now() })
  }

  /* --- tampilan --- */

  const needsLogin = !isLoggedIn

  const quotaText = isUnlimited
    ? 'Premium: Duet tanpa batas'
    : typeof trialLeft === 'number'
      ? `Sisa percobaan gratis: ${trialLeft}×`
      : ''

  return (
    <main className="website">
      <style>{DUET_CSS}</style>
      <Navbar />

      <div className="duet-page">
        <header className="duet-header">
          <span className="duet-eyebrow">DUET · LDR PHOTO ROOM</span>
          <h1>
            Foto bareng, <span>walau jauh</span> ♡
          </h1>
          <p>Satu bingkai photostrip untuk 2–4 orang di tempat yang berbeda.</p>
          {isLoggedIn && quotaText && <span className="duet-chip">{quotaText}</span>}
        </header>

        {notice && (
          <div className="duet-alert" role="alert">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} aria-label="Tutup pesan">×</button>
          </div>
        )}

        {fatal ? (
          <section className="duet-card duet-center">
            <p>{fatal}</p>
            <a className="duet-btn" href="/duet">Buat room baru</a>
          </section>
        ) : needsLogin ? (
          <section className="duet-card duet-center">
            <h2>Masuk dulu ya</h2>
            <p>
              {roomCode
                ? 'Masuk atau daftar gratis untuk bergabung ke room Duet ini.'
                : 'Kamu perlu masuk untuk membuat room Duet.'}
            </p>
            <div className="duet-row duet-row-center">
              <button type="button" className="duet-btn" onClick={() => openAuth('login')}>Masuk</button>
              <button type="button" className="duet-btn duet-btn-ghost" onClick={() => openAuth('register')}>Daftar gratis</button>
            </div>
          </section>
        ) : !roomCode ? (
          /* ---------- FORM BUAT ROOM ---------- */
          <section className="duet-card">
            <h2>1. Pilih layout</h2>
            <div className="duet-options">
              {LAYOUTS.map((layout) => (
                <button
                  type="button"
                  key={layout.id}
                  className={`duet-option ${layoutType === layout.id ? 'is-active' : ''}`}
                  onClick={() => {
                    setLayoutType(layout.id)
                    setHostSlot(0)
                  }}
                  aria-pressed={layoutType === layout.id}
                >
                  <LayoutThumb type={layout.id} />
                  <strong>{layout.label}</strong>
                  <small>{layout.desc}</small>
                </button>
              ))}
            </div>

            <h2>2. Posisi kamu</h2>
            <p className="duet-hint">Klik slot yang akan kamu isi. Sisanya untuk teman-temanmu.</p>
            <LayoutThumb type={layoutType} hostSlot={hostSlot} onPick={setHostSlot} pickLabel="Posisikan aku di" />

            <h2>3. Cara foto</h2>
            <div className="duet-options duet-options-2">
              {MODES.map((mode) => (
                <button
                  type="button"
                  key={mode.id}
                  className={`duet-option duet-option-text ${captureMode === mode.id ? 'is-active' : ''}`}
                  onClick={() => setCaptureMode(mode.id)}
                  aria-pressed={captureMode === mode.id}
                >
                  <strong>{mode.label}</strong>
                  <small>{mode.desc}</small>
                </button>
              ))}
            </div>

            <h2>4. Template</h2>
            <div className="duet-templates">
              {templates.length === 0 && <p className="duet-hint">Memuat template…</p>}
              {templates.map((template) => (
                <button
                  type="button"
                  key={template.id}
                  disabled={template.locked}
                  className={`duet-template ${templateId === template.id ? 'is-active' : ''}`}
                  onClick={() => setTemplateId(template.id)}
                  aria-pressed={templateId === template.id}
                >
                  <span
                    className="duet-swatch"
                    style={{ background: `linear-gradient(135deg, ${template.background}, ${template.accent})` }}
                    aria-hidden="true"
                  />
                  <span>{template.name}</span>
                  {template.locked && <em>🔒 Premium</em>}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="duet-btn duet-btn-big"
              onClick={handleCreate}
              disabled={creating || !templateId}
            >
              {creating ? 'Membuat room…' : 'Buat room & dapatkan tautan'}
            </button>
          </section>
        ) : !room ? (
          <section className="duet-card duet-center"><p>Memuat room…</p></section>
        ) : finished ? (
          /* ---------- HASIL ---------- */
          <section className="duet-card duet-center">
            <h2>Hasil Duet kalian ✨</h2>
            {composeError && <p className="duet-error">{composeError}</p>}
            {!result && !composeError && <p>Menyusun photostrip…</p>}
            {result && (
              <>
                <img className="duet-result" src={result} alt="Photostrip Duet" />
                <div className="duet-row duet-row-center">
                  <a className="duet-btn" href={result} download={`jepret-duet-${room.roomCode}.png`}>Unduh PNG</a>
                  <a className="duet-btn duet-btn-ghost" href="/duet">Buat room baru</a>
                </div>
              </>
            )}
          </section>
        ) : (
          /* ---------- LOBBY / FOTO ---------- */
          <>
            <section className="duet-card">
              <div className="duet-meta">
                <span className="duet-chip">{isLive ? '● Live Bareng' : 'Gantian'}</span>
                <span className="duet-chip">{LAYOUTS.find((item) => item.id === room.layoutType)?.label}</span>
                <span className="duet-chip duet-chip-soft">Berlaku {formatTimeLeft(room.expiresAt, now)}</span>
              </div>

              <h2>Undang teman</h2>
              <div className="duet-share">
                <input readOnly value={inviteLink} aria-label="Tautan undangan" onFocus={(event) => event.target.select()} />
                <button type="button" className="duet-btn duet-btn-small" onClick={copyLink}>{copied ? 'Tersalin ✓' : 'Salin'}</button>
                <button type="button" className="duet-btn duet-btn-small duet-btn-ghost" onClick={shareLink}>Bagikan</button>
              </div>
              <p className="duet-hint">Kode room: <strong>{room.roomCode}</strong></p>
            </section>

            <section className="duet-card">
              <h2>Slot & peserta</h2>
              <div className="duet-slots">
                <LayoutThumb
                  type={room.layoutType}
                  slots={room.slots}
                  onPick={!joined ? (index) => !room.slots[index].taken && handleJoin(index) : undefined}
                  pickLabel="Ambil"
                />
                <ul className="duet-people">
                  {room.slots.map((slot) => (
                    <li key={slot.index} className={slot.isMe ? 'is-me' : ''}>
                      <b>{slot.index + 1}</b>
                      <span>
                        {slot.taken ? slot.name : 'Kosong'}
                        {slot.isMe ? ' (kamu)' : ''}
                        {slot.isHost ? ' · host' : ''}
                      </span>
                      <small>
                        {slot.taken ? `${slot.photoCount}/${SHOTS} foto` : !joined ? 'Klik slot untuk bergabung' : 'Menunggu…'}
                        {isLive && slot.taken && realtime.online[slot.index] ? (realtime.online[slot.index].ready ? ' · kamera siap' : ' · online') : ''}
                      </small>
                    </li>
                  ))}
                </ul>
              </div>
              {!joined && <p className="duet-hint">Pilih salah satu slot kosong di atas untuk bergabung.</p>}
            </section>

            {joined && (
              <section className="duet-card">
                <h2>{isLive ? 'Ambil foto bersama' : 'Ambil fotomu'}</h2>

                {isLive && realtime.status === 'unconfigured' && (
                  <p className="duet-error">
                    Mode Live belum dikonfigurasi (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY belum diisi).
                  </p>
                )}
                {isLive && realtime.status === 'error' && (
                  <p className="duet-error">Koneksi realtime bermasalah. Muat ulang halaman ini.</p>
                )}

                {(isLive || capturing) ? (
                  <CaptureStage
                    aspect={slotAspect(room.layoutType, room.mySlot)}
                    mode={room.captureMode}
                    externalStart={liveStart}
                    mine={mine}
                    onReadyChange={setCameraReady}
                    onCaptured={handleCaptured}
                    onSequenceStart={handleSequenceStart}
                    onSequenceEnd={handleSequenceEnd}
                    onRetryUpload={handleRetryUpload}
                  />
                ) : (
                  <button type="button" className="duet-btn duet-btn-big" onClick={() => setCapturing(true)}>
                    Buka kamera
                  </button>
                )}

                {isLive && (
                  <div className="duet-live">
                    {room.isHost ? (
                      <button
                        type="button"
                        className="duet-btn duet-btn-big"
                        disabled={!everyoneReady || sequenceRunning || realtime.status !== 'connected'}
                        onClick={startLiveSession}
                      >
                        {sequenceRunning ? 'Sedang memotret…' : liveStart > 0 ? 'Ulangi sesi foto' : 'Mulai hitung mundur bareng'}
                      </button>
                    ) : (
                      <p className="duet-hint">Menunggu host memulai hitung mundur…</p>
                    )}
                    {!everyoneReady && (
                      <p className="duet-hint">
                        Semua peserta harus sudah bergabung dan menyalakan kamera sebelum dimulai.
                      </p>
                    )}
                  </div>
                )}

                {!isLive && mine.every((shot) => shot?.status === 'ok') && !sequenceRunning && (
                  <p className="duet-hint">
                    Fotomu sudah tersimpan. Bagikan tautan di atas; hasil akhir muncul otomatis di halaman ini setelah semua slot terisi.
                  </p>
                )}
              </section>
            )}

            {slotPhotos && slotPhotos.length > 0 && (
              <section className="duet-card">
                <h2>Pratinjau</h2>
                <p className="duet-hint">Slot yang belum terisi akan diisi teman-temanmu.</p>
                <StripPreview room={room} slotPhotos={slotPhotos} />
              </section>
            )}
          </>
        )}
      </div>

      {upgrade !== null && <UpgradeModal message={upgrade} onClose={() => setUpgrade(null)} />}

      <Footer />
    </main>
  )
}

/* ---------- Gaya (terisolasi dengan prefix .duet-*) ---------- */

const DUET_CSS = `
.duet-page {
  --duet-pink: #ed829d;
  --duet-pink-dark: #d95f81;
  --duet-ink: #3e2c34;
  --duet-muted: #8a7480;
  --duet-soft: #fff0f5;
  --duet-line: #f3d3de;
  max-width: 880px;
  margin: 0 auto;
  padding: 56px 20px 80px;
  color: var(--duet-ink);
}
.duet-page * { box-sizing: border-box; }
.duet-header { text-align: center; margin-bottom: 28px; }
.duet-eyebrow { display: inline-block; font-size: 12px; font-weight: 700; letter-spacing: 0.18em; color: var(--duet-pink-dark); }
.duet-header h1 { margin: 10px 0 8px; font-family: var(--serif, Georgia, serif); font-size: clamp(34px, 6vw, 56px); font-weight: 600; letter-spacing: -1.5px; line-height: 1.1; }
.duet-header h1 span { color: var(--duet-pink); font-style: italic; }
.duet-header p { margin: 0 0 14px; color: var(--duet-muted); }
.duet-chip { display: inline-block; padding: 6px 12px; border-radius: 999px; background: var(--duet-soft); color: var(--duet-pink-dark); font-size: 12px; font-weight: 700; border: 1px solid var(--duet-line); }
.duet-chip-soft { background: #fff; color: var(--duet-muted); }
.duet-card { background: #fff; border: 1px solid var(--duet-line); border-radius: 24px; padding: 26px; margin-bottom: 18px; box-shadow: 0 10px 30px rgba(237, 130, 157, 0.08); }
.duet-card h2 { margin: 22px 0 10px; font-size: 18px; }
.duet-card h2:first-child { margin-top: 0; }
.duet-center { text-align: center; }
.duet-hint { margin: 6px 0 12px; font-size: 13px; color: var(--duet-muted); }
.duet-error { color: #b3374f; background: #fde6ea; padding: 10px 14px; border-radius: 12px; font-size: 14px; }
.duet-alert { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 16px; padding: 12px 16px; border-radius: 14px; background: #fde6ea; color: #8f2a40; font-size: 14px; }
.duet-alert button { border: 0; background: none; font-size: 20px; line-height: 1; cursor: pointer; color: inherit; }
.duet-row { display: flex; flex-wrap: wrap; gap: 10px; }
.duet-row-center { justify-content: center; margin-top: 14px; }
.duet-meta { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }

.duet-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 46px; padding: 0 24px; border: 0; border-radius: 999px; background: var(--duet-pink); color: #fff; font-weight: 700; font-size: 14px; text-decoration: none; cursor: pointer; box-shadow: 0 8px 18px rgba(237, 130, 157, 0.3); transition: transform 0.15s ease, background 0.15s ease; }
.duet-btn:hover:not(:disabled) { background: var(--duet-pink-dark); transform: translateY(-1px); }
.duet-btn:disabled { opacity: 0.5; cursor: not-allowed; box-shadow: none; }
.duet-btn-ghost { background: #fff; color: var(--duet-pink-dark); border: 1px solid var(--duet-line); box-shadow: none; }
.duet-btn-ghost:hover:not(:disabled) { background: var(--duet-soft); }
.duet-btn-small { min-height: 38px; padding: 0 16px; }
.duet-btn-big { width: 100%; min-height: 54px; margin-top: 18px; font-size: 16px; }

.duet-options { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.duet-options-2 { grid-template-columns: repeat(2, 1fr); }
.duet-option { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 14px 10px; border: 2px solid var(--duet-line); border-radius: 18px; background: #fff; cursor: pointer; text-align: center; color: inherit; }
.duet-option-text { align-items: flex-start; text-align: left; padding: 16px; }
.duet-option.is-active { border-color: var(--duet-pink); background: var(--duet-soft); }
.duet-option small { color: var(--duet-muted); font-size: 12px; }
.duet-option strong { font-size: 14px; }

.duet-thumb { position: relative; width: 100%; max-width: 150px; aspect-ratio: 3 / 2; background: var(--duet-line); border-radius: 10px; overflow: hidden; }
.duet-thumb-slot { position: absolute; display: grid; place-items: center; border: 0; padding: 0; background: #f7bfd0; color: #fff; font-weight: 700; font-size: 14px; cursor: default; }
button.duet-thumb-slot { cursor: pointer; }
.duet-thumb-slot.is-picked { background: var(--duet-pink-dark); outline: 3px solid #fff; outline-offset: -3px; }
.duet-thumb-slot.is-taken { background: #c9b3bd; }
.duet-thumb-slot.is-me { background: var(--duet-pink-dark); }
.duet-slots .duet-thumb { max-width: 240px; }
.duet-card > .duet-thumb { max-width: 240px; }

.duet-templates { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 10px; }
.duet-template { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 2px solid var(--duet-line); border-radius: 14px; background: #fff; cursor: pointer; font-size: 13px; text-align: left; color: inherit; }
.duet-template:disabled { opacity: 0.55; cursor: not-allowed; }
.duet-template.is-active { border-color: var(--duet-pink); background: var(--duet-soft); }
.duet-template em { margin-left: auto; font-style: normal; font-size: 11px; color: var(--duet-muted); }
.duet-swatch { width: 28px; height: 28px; border-radius: 8px; flex: 0 0 auto; }

.duet-share { display: flex; flex-wrap: wrap; gap: 8px; }
.duet-share input { flex: 1 1 240px; min-height: 38px; padding: 0 14px; border: 1px solid var(--duet-line); border-radius: 999px; background: var(--duet-soft); color: var(--duet-ink); font-size: 13px; }

.duet-slots { display: flex; flex-wrap: wrap; align-items: center; gap: 22px; }
.duet-people { flex: 1 1 260px; margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
.duet-people li { display: grid; grid-template-columns: 28px 1fr; column-gap: 10px; padding: 10px 12px; border-radius: 14px; background: var(--duet-soft); font-size: 14px; }
.duet-people li.is-me { outline: 2px solid var(--duet-pink); }
.duet-people b { grid-row: span 2; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--duet-pink); color: #fff; font-size: 13px; }
.duet-people small { color: var(--duet-muted); }

.duet-stage { display: grid; gap: 14px; justify-items: center; }
.duet-cam { position: relative; width: 100%; overflow: hidden; border-radius: 18px; background: #2b1d24; }
.duet-cam video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transform: scaleX(-1); }
.duet-cam-note { position: absolute; inset: 0; display: grid; place-content: center; gap: 10px; padding: 16px; text-align: center; color: #fff; font-size: 14px; }
.duet-cam-note p { margin: 0; }
.duet-count { position: absolute; inset: 0; display: grid; place-items: center; font-family: var(--serif, Georgia, serif); font-size: clamp(80px, 22vw, 160px); font-weight: 700; color: #fff; text-shadow: 0 6px 30px rgba(0, 0, 0, 0.5); pointer-events: none; }
.duet-count-smile { font-size: clamp(48px, 14vw, 90px); }
.duet-flash { position: absolute; inset: 0; background: #fff; animation: duet-flash 0.18s ease-out; }
@keyframes duet-flash { from { opacity: 1; } to { opacity: 0; } }
.duet-cam-badge { position: absolute; top: 10px; left: 10px; padding: 4px 10px; border-radius: 999px; background: rgba(0, 0, 0, 0.55); color: #fff; font-size: 12px; font-weight: 700; }

.duet-thumbs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; width: 100%; max-width: 560px; }
.duet-thumb-photo { position: relative; display: grid; place-items: center; aspect-ratio: 1; overflow: hidden; border-radius: 12px; background: var(--duet-soft); color: var(--duet-muted); font-weight: 700; border: 2px solid transparent; }
.duet-thumb-photo.is-error { border-color: #d6455f; }
.duet-thumb-photo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.duet-thumb-photo em { position: absolute; bottom: 4px; right: 4px; padding: 2px 6px; border-radius: 999px; background: rgba(0, 0, 0, 0.55); color: #fff; font-size: 10px; font-style: normal; }
.duet-thumb-photo em.is-ok { background: #2e9d57; }
.duet-thumb-photo button { position: absolute; inset: auto 4px 4px 4px; border: 0; border-radius: 8px; padding: 4px; background: #d6455f; color: #fff; font-size: 11px; font-weight: 700; cursor: pointer; }
.duet-live { width: 100%; }

.duet-preview-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
.duet-preview-grid img { width: 100%; border-radius: 12px; border: 1px solid var(--duet-line); }
.duet-result { display: block; max-width: 100%; max-height: 80vh; margin: 12px auto; border-radius: 12px; box-shadow: 0 12px 32px rgba(62, 44, 52, 0.2); }

.duet-modal-backdrop { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 20px; background: rgba(62, 44, 52, 0.55); }
.duet-modal { width: 100%; max-width: 420px; padding: 30px 26px; border-radius: 24px; background: #fff; text-align: center; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.3); }
.duet-modal-icon { font-size: 40px; }
.duet-modal h2 { margin: 8px 0; }
.duet-modal p { margin: 0 0 20px; color: var(--duet-muted); font-size: 14px; line-height: 1.6; }
.duet-modal-actions { display: grid; gap: 10px; }

@media (max-width: 720px) {
  .duet-page { padding-top: 36px; }
  .duet-card { padding: 20px 16px; border-radius: 20px; }
  .duet-options { grid-template-columns: repeat(2, 1fr); }
}
`