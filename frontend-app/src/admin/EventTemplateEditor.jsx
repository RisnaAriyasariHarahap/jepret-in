import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiFetch, clearSession } from '../api.js'
import { drawStripToCanvas, STRIP } from '../utils/stripRenderer.js'
import { drawSticker } from '../utils/stickers.js'
import { formatDateTime } from '../utils/eventPricing.js'

const EDITOR_STICKER_OPTIONS = [
  { type: 'bow', label: 'Pita' },
  { type: 'heart', label: 'Hati' },
  { type: 'star', label: 'Bintang' },
  { type: 'sparkle', label: 'Kilau' },
  { type: 'flower', label: 'Bunga' },
  { type: 'daisy', label: 'Daisy' },
  { type: 'butterfly', label: 'Kupu-kupu' },
  { type: 'cherry', label: 'Ceri' },
  { type: 'cloud', label: 'Awan' },
  { type: 'moon', label: 'Bulan' },
  { type: 'crown', label: 'Mahkota' },
  { type: 'glasses', label: 'Kacamata' },
  { type: 'twinkle', label: 'Sparkle' },
]

const LEGACY_STICKER_LABELS = {
  smiley: 'Smiley',
  lightning: 'Petir',
  sun: 'Matahari',
  leaf: 'Daun',
}

const ALL_STICKER_LABELS = {
  ...Object.fromEntries(EDITOR_STICKER_OPTIONS.map((item) => [item.type, item.label])),
  ...LEGACY_STICKER_LABELS,
}

const patternOptions = [
  ['none', 'Tanpa pola'],
  ['dots', 'Titik'],
  ['stripes', 'Garis miring'],
  ['checker', 'Kotak-kotak'],
  ['gingham', 'Gingham'],
  ['grid', 'Grid'],
  ['stars', 'Bintang kecil'],
]

const borderOptions = [
  ['none', 'Tanpa bingkai'],
  ['scallop', 'Bergelombang'],
  ['dashed', 'Garis putus'],
  ['double', 'Garis ganda'],
  ['solid', 'Garis tebal'],
  ['film', 'Roll film'],
]

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function roundTo(value, decimals = 2) {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function normalizeAngle(deg) {
  let angle = ((deg + 180) % 360 + 360) % 360 - 180
  if (angle === -180 && deg > 0) angle = 180
  return Math.round(angle)
}

function makeSticker(type = 'heart', index = 0, overrides = {}) {
  return {
    id: `stk-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    x: 50,
    y: 50,
    scale: 1,
    rotation: 0,
    color: '#ed829d',
    layer: 'front',
    ...overrides,
  }
}

function normalizeSticker(item, index = 0) {
  return {
    id: String(item?.id || makeSticker('heart', index).id),
    type: ALL_STICKER_LABELS[item?.type] ? item.type : 'heart',
    x: roundTo(clamp(Number(item?.x ?? 50), 0, 100), 2),
    y: roundTo(clamp(Number(item?.y ?? 50), 0, 100), 2),
    scale: roundTo(clamp(Number(item?.scale ?? 1), 0.4, 2.5), 2),
    rotation: normalizeAngle(Number(item?.rotation ?? 0)),
    color: /^#[0-9a-f]{6}$/i.test(String(item?.color ?? '')) ? item.color.toLowerCase() : '#ed829d',
    layer: item?.layer === 'back' ? 'back' : 'front',
  }
}

function getPhotoSlotTop(index) {
  return STRIP.padding + STRIP.headerHeight + index * (STRIP.photoHeight + STRIP.gap)
}

function createPhotoCornerStickers(type = 'bow', color = '#ed829d') {
  const xPercent = roundTo(((STRIP.padding + 6) / STRIP.width) * 100, 2)

  return Array.from({ length: STRIP.count }, (_, index) => {
    const yPercent = roundTo(((getPhotoSlotTop(index) + 6) / STRIP.height) * 100, 2)
    return makeSticker(type, index, {
      x: xPercent,
      y: yPercent,
      scale: 0.9,
      rotation: -14,
      color,
      layer: 'front',
    })
  })
}

function generateRandomStickers({ types, colors, count = 12 }) {
  const palette = colors?.length ? colors : ['#ed829d', '#f6c453', '#ffffff']
  const pool = types?.length ? types : EDITOR_STICKER_OPTIONS.map((item) => item.type)

  // Zona dekoratif di sekitar tepi, header, footer, dan sela antar foto
  const zones = [
    { x: [2.5, 6.8], y: [4, 96] },
    { x: [93.2, 97.5], y: [4, 96] },
    { x: [10, 23], y: [2.5, 8.2] },
    { x: [77, 90], y: [2.5, 8.2] },
    { x: [10, 24], y: [92.5, 97.5] },
    { x: [76, 90], y: [92.5, 97.5] },
  ]

  for (let i = 0; i < STRIP.count - 1; i += 1) {
    const gapTop = getPhotoSlotTop(i) + STRIP.photoHeight
    const yMin = ((gapTop + 8) / STRIP.height) * 100
    const yMax = ((gapTop + STRIP.gap - 8) / STRIP.height) * 100
    zones.push({ x: [14, 86], y: [yMin, yMax] })
  }

  return Array.from({ length: count }, (_, index) => {
    const zone = zones[Math.floor(Math.random() * zones.length)]
    const x = zone.x[0] + Math.random() * (zone.x[1] - zone.x[0])
    const y = zone.y[0] + Math.random() * (zone.y[1] - zone.y[0])
    const type = pool[Math.floor(Math.random() * pool.length)]
    const color = palette[Math.floor(Math.random() * palette.length)]

    return makeSticker(type, index, {
      x: roundTo(x, 2),
      y: roundTo(y, 2),
      scale: roundTo(0.48 + Math.random() * 0.36, 2),
      rotation: Math.round(-35 + Math.random() * 70),
      color,
      layer: 'front',
    })
  })
}

function extractLegacyStickers(config) {
  const result = []

  if (Array.isArray(config?.photoCorners)) {
    for (let index = 0; index < STRIP.count; index += 1) {
      const top = getPhotoSlotTop(index)
      const bottom = top + STRIP.photoHeight
      const anchors = {
        tl: [STRIP.padding + 6, top + 6],
        tr: [STRIP.width - STRIP.padding - 6, top + 6],
        bl: [STRIP.padding + 6, bottom - 6],
        br: [STRIP.width - STRIP.padding - 6, bottom - 6],
      }

      config.photoCorners.forEach((corner, cIndex) => {
        const anchor = anchors[corner.corner]
        if (!anchor) return

        result.push(
          normalizeSticker(
            {
              id: `legacy-corner-${index}-${cIndex}`,
              type: corner.type,
              x: (anchor[0] / STRIP.width) * 100,
              y: (anchor[1] / STRIP.height) * 100,
              scale: (corner.size ?? 64) / 72,
              rotation: corner.rotate ?? 0,
              color: corner.color,
              layer: 'front',
            },
            result.length
          )
        )
      })
    }
  }

  return result
}

const DEFAULT_STATE = {
  name: '',
  tag: 'CUSTOM EVENT',
  decoration: '♡ ✦ ♡',
  tagline: 'our little moments',
  stickers: [
    makeSticker('bow', 0, { x: 8.61, y: 10.46, scale: 0.9, rotation: -14, color: '#ed829d', layer: 'front' }),
    makeSticker('sparkle', 1, { x: 82, y: 6.2, scale: 0.7, rotation: 10, color: '#f6c453', layer: 'front' }),
    makeSticker('heart', 2, { x: 16, y: 94.5, scale: 0.75, rotation: -12, color: '#ed829d', layer: 'front' }),
  ],
  background: '#fff1f5',
  accent: '#ed829d',
  textColor: '#49353d',
  patternType: 'dots',
  patternColor: '#ffffff',
  patternOpacity: 0.5,
  patternSize: 30,
  borderStyle: 'scallop',
  borderColor: '#ed829d',
  frameColor: '#ffffff',
  frameRadius: 14,
  frameMatting: 10,
}

// Harus sama dengan CATEGORIES di backend/src/routes/adminTemplates.js
export const TEMPLATE_CATEGORIES = [
  'Birthday', 'Graduation', 'Friendship', 'Couple',
  'Wedding', 'Travel', 'Minimalist', 'Lainnya',
]

const PRESETS = [
  {
    label: 'Wedding',
    values: {
      tag: 'THE WEDDING',
      decoration: '♡ ✦ ♡',
      tagline: 'happily ever after',
      background: '#fbf3e4',
      accent: '#b8892b',
      textColor: '#4a3b2a',
      patternType: 'dots',
      patternColor: '#ffffff',
      patternOpacity: 0.6,
      patternSize: 30,
      borderStyle: 'double',
      borderColor: '#b8892b',
      frameColor: '#ffffff',
      frameRadius: 6,
      frameMatting: 10,
      stickers: [
        ...createPhotoCornerStickers('flower', '#b8892b'),
        makeSticker('twinkle', 10, { x: 18, y: 5.5, scale: 0.65, rotation: -10, color: '#e8c872' }),
        makeSticker('twinkle', 11, { x: 82, y: 5.5, scale: 0.65, rotation: 15, color: '#e8c872' }),
        makeSticker('heart', 12, { x: 88, y: 94.5, scale: 0.65, rotation: 12, color: '#b8892b' }),
      ],
    },
  },
  {
    label: 'Wisuda',
    values: {
      tag: 'GRADUATION DAY',
      decoration: '★ ✦ ★',
      tagline: 'we did it!',
      background: '#1f2f54',
      accent: '#e8c872',
      textColor: '#ffffff',
      patternType: 'stars',
      patternColor: '#e8c872',
      patternOpacity: 0.35,
      patternSize: 34,
      borderStyle: 'solid',
      borderColor: '#e8c872',
      frameColor: '#ffffff',
      frameRadius: 8,
      frameMatting: 10,
      stickers: [
        ...createPhotoCornerStickers('crown', '#e8c872'),
        makeSticker('star', 10, { x: 18, y: 5.5, scale: 0.7, rotation: -15, color: '#e8c872' }),
        makeSticker('twinkle', 11, { x: 83, y: 6, scale: 0.7, rotation: 8, color: '#ffffff' }),
      ],
    },
  },
  {
    label: 'Ulang tahun',
    values: {
      tag: 'BIRTHDAY PARTY',
      decoration: '✿ ♡ ✿',
      tagline: 'make a wish!',
      background: '#fff0f6',
      accent: '#ff6fa3',
      textColor: '#49353d',
      patternType: 'dots',
      patternColor: '#ffd1e3',
      patternOpacity: 0.8,
      patternSize: 32,
      borderStyle: 'scallop',
      borderColor: '#ff9ec4',
      frameColor: '#ffffff',
      frameRadius: 20,
      frameMatting: 10,
      stickers: [
        ...createPhotoCornerStickers('bow', '#ff6fa3'),
        makeSticker('crown', 10, { x: 84, y: 5.2, scale: 0.72, rotation: 14, color: '#f6c453' }),
        makeSticker('cherry', 11, { x: 16, y: 94.5, scale: 0.75, rotation: -12, color: '#ff6fa3' }),
        makeSticker('butterfly', 12, { x: 85, y: 94.5, scale: 0.75, rotation: 15, color: '#c8a2ff' }),
      ],
    },
  },
  {
    label: 'Kampus',
    values: {
      tag: 'CAMPUS EVENT',
      decoration: '✦ ⚡ ✦',
      tagline: 'good times together',
      background: '#eaf6ff',
      accent: '#3b82c4',
      textColor: '#223a52',
      patternType: 'grid',
      patternColor: '#ffffff',
      patternOpacity: 0.7,
      patternSize: 32,
      borderStyle: 'dashed',
      borderColor: '#3b82c4',
      frameColor: '#ffffff',
      frameRadius: 10,
      frameMatting: 10,
      stickers: [
        ...createPhotoCornerStickers('star', '#3b82c4'),
        makeSticker('glasses', 10, { x: 83, y: 5.5, scale: 0.8, rotation: 10, color: '#3b82c4' }),
        makeSticker('twinkle', 11, { x: 16, y: 94.5, scale: 0.65, rotation: -10, color: '#f6c453' }),
      ],
    },
  },
]

function toPayload(state) {
  return {
    name: state.name,
    tag: state.tag,
    decoration: state.decoration,
    background: state.background,
    accent: state.accent,
    config: {
      stickers: state.stickers.map((item, index) => normalizeSticker(item, index)),
      textColor: state.textColor,
      tagline: state.tagline,
      pattern: {
        type: state.patternType,
        color: state.patternColor,
        opacity: Number(state.patternOpacity),
        size: Number(state.patternSize),
      },
      border: { style: state.borderStyle, color: state.borderColor },
      photoFrame: {
        color: state.frameColor,
        radius: Number(state.frameRadius),
        matting: Number(state.frameMatting),
      },
      scatter: {
        types: [],
        colors: [],
        count: 0,
        seed: 1,
      },
      photoCorners: [],
    },
  }
}

function fromTemplate(template) {
  const config = template.config || {}
  const stickers = Array.isArray(config.stickers)
    ? config.stickers.map((item, index) => normalizeSticker(item, index))
    : extractLegacyStickers(config)

  return {
    ...DEFAULT_STATE,
    stickers,
    name: template.name,
    tag: template.tag ?? DEFAULT_STATE.tag,
    decoration: template.decoration ?? '',
    background: template.background,
    accent: template.accent,
    textColor: config.textColor ?? DEFAULT_STATE.textColor,
    tagline: config.tagline ?? '',
    patternType: config.pattern?.type ?? 'none',
    patternColor: config.pattern?.color ?? '#ffffff',
    patternOpacity: config.pattern?.opacity ?? 0.5,
    patternSize: config.pattern?.size ?? 30,
    borderStyle: config.border?.style ?? 'none',
    borderColor: config.border?.color ?? '#ffffff',
    frameColor: config.photoFrame?.color ?? '#ffffff',
    frameRadius: config.photoFrame?.radius ?? 14,
    frameMatting: config.photoFrame?.matting ?? 10,
  }
}

function StickerIcon({ type, color }) {
  const iconCanvasRef = useRef(null)

  useEffect(() => {
    const canvas = iconCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    drawSticker(ctx, type, canvas.width / 2, canvas.height / 2, 18, color || '#ed829d', 0)
  }, [type, color])

  return <canvas ref={iconCanvasRef} width={28} height={28} className="tpl-canvas-chip-icon" aria-hidden="true" />
}

// Dua mode:
// - event diisi  -> template khusus event milik pelanggan
// - event kosong -> template umum; template diisi = ubah, kosong = buat baru
export default function EventTemplateEditor({ event = null, template = null, onClose, onSaved }) {
  const isEventMode = Boolean(event)
  const [state, setState] = useState(() => {
    if (isEventMode) return { ...DEFAULT_STATE, name: event.eventName }
    if (template) return fromTemplate(template)

    return { ...DEFAULT_STATE, tag: 'JEPRET.IN' }
  })
  const [meta, setMeta] = useState({
    category: template?.category ?? 'Birthday',
    description: template?.description ?? '',
    isPremium: template?.isPremium ?? false,
    isActive: template?.isActive ?? true,
  })
  const [loading, setLoading] = useState(isEventMode)
  const [hasTemplate, setHasTemplate] = useState(Boolean(template))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedStickerId, setSelectedStickerId] = useState(null)

  const stageRef = useRef(null)
  const previewCanvasRef = useRef(null)
  const interactionRef = useRef(null)

  function set(key, value) {
    setState((current) => ({ ...current, [key]: value }))
    setNotice('')
  }

  function handleUnauthorized(err) {
    if (err.status === 401 || err.status === 403) {
      clearSession()
      window.location.replace('/admin/login')
      return true
    }

    return false
  }

  function setMetaField(key, value) {
    setMeta((current) => ({ ...current, [key]: value }))
    setNotice('')
  }

  useEffect(() => {
    if (!event) return undefined

    let cancelled = false

    async function loadTemplate() {
      try {
        const result = await apiFetch(`/api/admin/custom-events/${event.id}/template`)

        if (cancelled) return

        if (result.data) {
          setState(fromTemplate(result.data))
          setHasTemplate(true)
        }
      } catch (err) {
        if (!cancelled && !handleUnauthorized(err)) {
          setError(err.message || 'Gagal memuat template event')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadTemplate()

    return () => {
      cancelled = true
    }
  }, [event])

  const payload = useMemo(() => toPayload(state), [state])

  const previewTemplate = useMemo(
    () => ({
      ...payload,
      config: {
        ...payload.config,
        border: {
          ...payload.config.border,
          holeColor: payload.background,
        },
      },
    }),
    [payload]
  )

  useEffect(() => {
    if (loading || !previewCanvasRef.current) return

    try {
      drawStripToCanvas(previewCanvasRef.current, { template: previewTemplate, scale: 0.5 })
    } catch {
      // Abaikan render error sementara saat input warna tidak valid
    }
  }, [loading, previewTemplate])

  const selectedSticker = useMemo(
    () => state.stickers.find((item) => item.id === selectedStickerId) || null,
    [state.stickers, selectedStickerId]
  )

  const updateSticker = useCallback((id, patch) => {
    setState((current) => ({
      ...current,
      stickers: current.stickers.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }))
    setNotice('')
  }, [])

  function addSticker(type = 'heart', overrides = {}) {
    const sticker = makeSticker(type, state.stickers.length, {
      color: state.accent,
      ...overrides,
    })
    setState((current) => ({ ...current, stickers: [...current.stickers, sticker] }))
    setSelectedStickerId(sticker.id)
    setNotice('')
  }

  const deleteSticker = useCallback(
    (id = selectedStickerId) => {
      if (!id) return
      setState((current) => ({
        ...current,
        stickers: current.stickers.filter((item) => item.id !== id),
      }))
      setSelectedStickerId((currentId) => (currentId === id ? null : currentId))
      setNotice('')
    },
    [selectedStickerId]
  )

  function addAllPhotoCornerStickers() {
    const type = selectedSticker?.type || 'bow'
    const color = selectedSticker?.color || state.accent
    const added = createPhotoCornerStickers(type, color)

    setState((current) => ({
      ...current,
      stickers: [...current.stickers, ...added],
    }))
    setSelectedStickerId(added[0]?.id || null)
    setNotice('')
  }

  function randomizeStickers() {
    const generated = generateRandomStickers({
      types: EDITOR_STICKER_OPTIONS.map((item) => item.type),
      colors: [state.accent, state.borderColor, '#f6c453', '#ffffff'],
      count: 12,
    })

    setState((current) => ({ ...current, stickers: generated }))
    setSelectedStickerId(generated[0]?.id || null)
    setNotice('')
  }

  function clearAllStickers() {
    setState((current) => ({ ...current, stickers: [] }))
    setSelectedStickerId(null)
    setNotice('')
  }

  function duplicateSelectedSticker() {
    if (!selectedSticker) return
    addSticker(selectedSticker.type, {
      color: selectedSticker.color,
      scale: selectedSticker.scale,
      rotation: selectedSticker.rotation,
      x: roundTo(clamp(selectedSticker.x + 5, 4, 96), 2),
      y: roundTo(clamp(selectedSticker.y + 3, 4, 96), 2),
      layer: selectedSticker.layer,
    })
  }

  function beginStickerInteraction(pointerEvent, sticker, mode = 'move') {
    pointerEvent.preventDefault()
    pointerEvent.stopPropagation()

    const stage = stageRef.current
    if (!stage) return

    const rect = stage.getBoundingClientRect()
    const centerX = rect.left + (sticker.x / 100) * rect.width
    const centerY = rect.top + (sticker.y / 100) * rect.height
    const startAngle = Math.atan2(pointerEvent.clientY - centerY, pointerEvent.clientX - centerX)
    const startDist = Math.max(8, Math.hypot(pointerEvent.clientX - centerX, pointerEvent.clientY - centerY))

    setSelectedStickerId(sticker.id)
    interactionRef.current = {
      mode,
      id: sticker.id,
      rect,
      centerX,
      centerY,
      startX: pointerEvent.clientX,
      startY: pointerEvent.clientY,
      startAngle,
      startDist,
      sticker: { ...sticker },
    }

    function onWindowPointerMove(moveEvent) {
      const action = interactionRef.current
      if (!action) return

      if (action.mode === 'move') {
        const dx = ((moveEvent.clientX - action.startX) / action.rect.width) * 100
        const dy = ((moveEvent.clientY - action.startY) / action.rect.height) * 100
        updateSticker(action.id, {
          x: roundTo(clamp(action.sticker.x + dx, 0, 100), 2),
          y: roundTo(clamp(action.sticker.y + dy, 0, 100), 2),
        })
      } else if (action.mode === 'scale') {
        const currentDist = Math.hypot(moveEvent.clientX - action.centerX, moveEvent.clientY - action.centerY)
        const nextScale = action.sticker.scale * (currentDist / action.startDist)
        updateSticker(action.id, {
          scale: roundTo(clamp(nextScale, 0.4, 2.5), 2),
        })
      } else if (action.mode === 'rotate') {
        const currentAngle = Math.atan2(moveEvent.clientY - action.centerY, moveEvent.clientX - action.centerX)
        const deltaDeg = ((currentAngle - action.startAngle) * 180) / Math.PI
        updateSticker(action.id, {
          rotation: normalizeAngle(action.sticker.rotation + deltaDeg),
        })
      }
    }

    function onWindowPointerUp() {
      interactionRef.current = null
      window.removeEventListener('pointermove', onWindowPointerMove)
      window.removeEventListener('pointerup', onWindowPointerUp)
      window.removeEventListener('pointercancel', onWindowPointerUp)
    }

    window.addEventListener('pointermove', onWindowPointerMove)
    window.addEventListener('pointerup', onWindowPointerUp)
    window.addEventListener('pointercancel', onWindowPointerUp)
  }

  useEffect(() => {
    function onKeyDown(keyEvent) {
      const target = keyEvent.target
      const isEditingField =
        target &&
        (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable)

      if (isEditingField) return

      if ((keyEvent.key === 'Delete' || keyEvent.key === 'Backspace') && selectedStickerId) {
        keyEvent.preventDefault()
        deleteSticker(selectedStickerId)
      } else if (keyEvent.key === 'Escape' && selectedStickerId) {
        setSelectedStickerId(null)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedStickerId, deleteSticker])

  function applyPreset(preset) {
    setState((current) => ({
      ...current,
      ...preset.values,
      stickers: preset.values.stickers.map((item, index) => makeSticker(item.type, index, item)),
    }))
    setSelectedStickerId(null)
    setNotice('')
  }

  async function handleSave() {
    setSaving(true)
    setError('')
    setNotice('')

    try {
      if (!isEventMode) {
        const result = await apiFetch(
          template ? `/api/admin/templates/${template.id}` : '/api/admin/templates',
          {
            method: template ? 'PUT' : 'POST',
            body: JSON.stringify({ ...payload, ...meta }),
          }
        )

        onSaved?.(result.data, template ? 'Template diperbarui.' : 'Template baru dibuat.')
        return
      }

      const result = await apiFetch(`/api/admin/custom-events/${event.id}/template`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      })

      setHasTemplate(true)
      setNotice(
        `Template disimpan. Pelanggan melihatnya di halaman Templates sampai ${formatDateTime(new Date(result.data.activeUntil))}.`
      )
    } catch (err) {
      if (handleUnauthorized(err)) return

      setError(err.message || 'Gagal menyimpan template')
    } finally {
      setSaving(false)
    }
  }

  const stickerMenuOptions = useMemo(() => {
    if (
      selectedSticker &&
      !EDITOR_STICKER_OPTIONS.some((item) => item.type === selectedSticker.type)
    ) {
      return [
        ...EDITOR_STICKER_OPTIONS,
        {
          type: selectedSticker.type,
          label: ALL_STICKER_LABELS[selectedSticker.type] ?? selectedSticker.type,
        },
      ]
    }
    return EDITOR_STICKER_OPTIONS
  }, [selectedSticker])

  return (
    <div
      className="admin-template-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose()
      }}
    >
      <section className="admin-template-modal admin-tpl-editor" role="dialog" aria-modal="true" aria-labelledby="admin-tpl-editor-title">
        <div className="admin-template-modal-header">
          <div>
            <span className="admin-eyebrow">{isEventMode ? 'TEMPLATE EVENT' : 'TEMPLATE UMUM'}</span>
            <h2 id="admin-tpl-editor-title">
              {hasTemplate ? 'Ubah template' : 'Buat template'}: {isEventMode ? event.eventName : state.name || 'Baru'}
            </h2>
            {isEventMode ? (
              <p>
                Pemilik: {event.name} ({event.email}). Aktif {formatDateTime(new Date(event.startsAt))} sampai{' '}
                {formatDateTime(new Date(event.endsAt))}.
              </p>
            ) : (
              <p>Template ini tampil untuk semua pengunjung di halaman Templates.</p>
            )}
          </div>
          <button type="button" className="admin-template-close" onClick={onClose} aria-label="Tutup">×</button>
        </div>

        {loading ? (
          <p>Memuat...</p>
        ) : (
          <div className="admin-tpl-editor-body">
            <div className="admin-tpl-editor-form">
              <div className="admin-tpl-presets">
                <span>Mulai dari:</span>
                {PRESETS.map((preset) => (
                  <button key={preset.label} type="button" onClick={() => applyPreset(preset)}>{preset.label}</button>
                ))}
              </div>

              {!isEventMode && (
                <fieldset>
                  <legend>Pengaturan template</legend>
                  <label>Kategori
                    <select value={meta.category} onChange={(e) => setMetaField('category', e.target.value)}>
                      {TEMPLATE_CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </label>
                  <label>Deskripsi singkat
                    <input type="text" maxLength={120} value={meta.description} onChange={(e) => setMetaField('description', e.target.value)} />
                  </label>
                  <div className="admin-tpl-row">
                    <label><input type="checkbox" checked={meta.isPremium} onChange={(e) => setMetaField('isPremium', e.target.checked)} /> Khusus Premium</label>
                    <label><input type="checkbox" checked={meta.isActive} onChange={(e) => setMetaField('isActive', e.target.checked)} /> Tampilkan di website</label>
                  </div>
                </fieldset>
              )}

              <fieldset>
                <legend>Teks</legend>
                <label>Nama template<input type="text" maxLength={60} value={state.name} onChange={(e) => set('name', e.target.value)} /></label>
                <label>Label kecil<input type="text" maxLength={30} value={state.tag} onChange={(e) => set('tag', e.target.value)} /></label>
                <label>Dekorasi<input type="text" maxLength={20} value={state.decoration} onChange={(e) => set('decoration', e.target.value)} /></label>
                <label>Tagline bawah<input type="text" maxLength={40} value={state.tagline} onChange={(e) => set('tagline', e.target.value)} /></label>
              </fieldset>

              <fieldset>
                <legend>Warna</legend>
                <div className="admin-tpl-row">
                  <label>Latar<input type="color" value={state.background} onChange={(e) => set('background', e.target.value)} /></label>
                  <label>Aksen<input type="color" value={state.accent} onChange={(e) => set('accent', e.target.value)} /></label>
                  <label>Teks<input type="color" value={state.textColor} onChange={(e) => set('textColor', e.target.value)} /></label>
                </div>
              </fieldset>

              <fieldset>
                <legend>Pola latar</legend>
                <label>Jenis
                  <select value={state.patternType} onChange={(e) => set('patternType', e.target.value)}>
                    {patternOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <div className="admin-tpl-row">
                  <label>Warna<input type="color" value={state.patternColor} onChange={(e) => set('patternColor', e.target.value)} /></label>
                  <label>Transparansi<input type="range" min="0.1" max="1" step="0.05" value={state.patternOpacity} onChange={(e) => set('patternOpacity', e.target.value)} /></label>
                  <label>Ukuran<input type="range" min="16" max="70" value={state.patternSize} onChange={(e) => set('patternSize', e.target.value)} /></label>
                </div>
              </fieldset>

              <fieldset>
                <legend>Bingkai</legend>
                <label>Tepi strip
                  <select value={state.borderStyle} onChange={(e) => set('borderStyle', e.target.value)}>
                    {borderOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <div className="admin-tpl-row">
                  <label>Warna tepi<input type="color" value={state.borderColor} onChange={(e) => set('borderColor', e.target.value)} /></label>
                  <label>Warna bingkai foto<input type="color" value={state.frameColor} onChange={(e) => set('frameColor', e.target.value)} /></label>
                  <label>Sudut foto<input type="range" min="0" max="40" value={state.frameRadius} onChange={(e) => set('frameRadius', e.target.value)} /></label>
                </div>
              </fieldset>

              <fieldset>
                <legend>Stiker &amp; Aksesoris ({state.stickers.length})</legend>
                <div className="tpl-canvas-toolbar">
                  <button type="button" className="tpl-canvas-btn is-primary" onClick={() => addSticker()}>
                    + Tambah Stiker
                  </button>
                  <button type="button" className="tpl-canvas-btn" onClick={addAllPhotoCornerStickers}>
                    + Pasang di Semua Sudut Foto
                  </button>
                  <button type="button" className="tpl-canvas-btn" onClick={randomizeStickers}>
                    Acak Posisi
                  </button>
                  {state.stickers.length > 0 && (
                    <button type="button" className="tpl-canvas-btn is-ghost" onClick={clearAllStickers}>
                      Hapus Semua
                    </button>
                  )}
                </div>

                {selectedSticker ? (
                  <div className="tpl-canvas-controls">
                    <div className="tpl-canvas-controls-head">
                      <strong>
                        Edit Stiker: {ALL_STICKER_LABELS[selectedSticker.type] ?? selectedSticker.type}
                      </strong>
                      <button
                        type="button"
                        className="tpl-canvas-deselect"
                        onClick={() => setSelectedStickerId(null)}
                      >
                        Selesai
                      </button>
                    </div>

                    <div className="tpl-canvas-field">
                      <span>Jenis aksesoris</span>
                      <div className="tpl-canvas-type-grid">
                        {stickerMenuOptions.map((option) => (
                          <button
                            key={option.type}
                            type="button"
                            className={`tpl-canvas-type-chip ${selectedSticker.type === option.type ? 'is-active' : ''}`}
                            onClick={() => updateSticker(selectedSticker.id, { type: option.type })}
                          >
                            <StickerIcon type={option.type} color={selectedSticker.color} />
                            <span>{option.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="tpl-canvas-props-grid">
                      <label className="tpl-canvas-field">
                        <span>Warna stiker ({selectedSticker.color})</span>
                        <input
                          type="color"
                          value={selectedSticker.color}
                          onChange={(e) => updateSticker(selectedSticker.id, { color: e.target.value })}
                        />
                      </label>

                      <div className="tpl-canvas-field">
                        <span>Posisi layer</span>
                        <div className="tpl-canvas-layer-toggle">
                          <button
                            type="button"
                            className={selectedSticker.layer === 'front' ? 'is-active' : ''}
                            onClick={() => updateSticker(selectedSticker.id, { layer: 'front' })}
                          >
                            Di depan bingkai foto
                          </button>
                          <button
                            type="button"
                            className={selectedSticker.layer === 'back' ? 'is-active' : ''}
                            onClick={() => updateSticker(selectedSticker.id, { layer: 'back' })}
                          >
                            Di belakang bingkai foto
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="tpl-canvas-sliders">
                      <label className="tpl-canvas-field">
                        <span>Ukuran: {selectedSticker.scale.toFixed(2)}x</span>
                        <input
                          type="range"
                          min="0.4"
                          max="2.5"
                          step="0.05"
                          value={selectedSticker.scale}
                          onChange={(e) =>
                            updateSticker(selectedSticker.id, { scale: roundTo(Number(e.target.value), 2) })
                          }
                        />
                      </label>

                      <label className="tpl-canvas-field">
                        <span>Kemiringan: {Math.round(selectedSticker.rotation)}°</span>
                        <input
                          type="range"
                          min="-180"
                          max="180"
                          step="1"
                          value={selectedSticker.rotation}
                          onChange={(e) =>
                            updateSticker(selectedSticker.id, { rotation: normalizeAngle(Number(e.target.value)) })
                          }
                        />
                      </label>
                    </div>

                    <div className="tpl-canvas-controls-actions">
                      <button type="button" className="tpl-canvas-btn" onClick={duplicateSelectedSticker}>
                        Duplikat
                      </button>
                      <button
                        type="button"
                        className="tpl-canvas-btn is-danger"
                        onClick={() => deleteSticker(selectedSticker.id)}
                      >
                        Hapus Stiker
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="tpl-canvas-hint">
                    Klik stiker langsung pada pratinjau di kanan untuk memilih, menggeser, mengubah ukuran, memutar, atau mengganti jenisnya. Tekan <strong>Delete</strong> / <strong>Backspace</strong> untuk menghapus stiker terpilih.
                  </p>
                )}
              </fieldset>
            </div>

            <div className="admin-tpl-editor-preview">
              <div className="tpl-canvas-preview-head">
                <strong>Pratinjau Interaktif</strong>
                <span>{state.stickers.length} stiker</span>
              </div>

              <div
                className="tpl-canvas-stage"
                ref={stageRef}
                onPointerDown={() => setSelectedStickerId(null)}
              >
                <canvas ref={previewCanvasRef} className="tpl-canvas-output" />

                {state.stickers.map((sticker) => {
                  const isSelected = selectedStickerId === sticker.id
                  const boxWidthPct = ((72 * sticker.scale) / STRIP.width) * 100
                  const boxHeightPct = ((72 * sticker.scale) / STRIP.height) * 100

                  return (
                    <div
                      key={sticker.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Stiker ${ALL_STICKER_LABELS[sticker.type] ?? sticker.type}`}
                      aria-pressed={isSelected}
                      className={`tpl-canvas-sticker ${isSelected ? 'is-selected' : ''}`}
                      style={{
                        left: `${sticker.x}%`,
                        top: `${sticker.y}%`,
                        width: `${boxWidthPct}%`,
                        height: `${boxHeightPct}%`,
                        transform: `translate(-50%, -50%) rotate(${sticker.rotation}deg)`,
                        zIndex: isSelected ? 10 : sticker.layer === 'back' ? 1 : 2,
                      }}
                      onPointerDown={(e) => beginStickerInteraction(e, sticker, 'move')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setSelectedStickerId(sticker.id)
                        }
                      }}
                    >
                      {isSelected && (
                        <>
                          <span className="tpl-canvas-stem" aria-hidden="true" />
                          <button
                            type="button"
                            className="tpl-canvas-rotate"
                            title="Putar stiker"
                            aria-label="Putar stiker"
                            onPointerDown={(e) => beginStickerInteraction(e, sticker, 'rotate')}
                          >
                            ↻
                          </button>
                          <button
                            type="button"
                            className="tpl-canvas-resize"
                            title="Ubah ukuran stiker"
                            aria-label="Ubah ukuran stiker"
                            onPointerDown={(e) => beginStickerInteraction(e, sticker, 'scale')}
                          />
                        </>
                      )}
                    </div>
                  )
                })}
              </div>

              <style>{`
                .tpl-canvas-toolbar {
                  display: flex;
                  flex-wrap: wrap;
                  gap: 6px;
                }
                .tpl-canvas-btn {
                  padding: 7px 11px;
                  border: 1px solid #e7ccd7;
                  border-radius: 8px;
                  background: #ffffff;
                  color: #49313c;
                  font: inherit;
                  font-size: 11px;
                  font-weight: 700;
                  cursor: pointer;
                  transition: background 0.15s ease, border-color 0.15s ease;
                }
                .tpl-canvas-btn:hover {
                  background: #fff3f8;
                  border-color: #ed3f83;
                }
                .tpl-canvas-btn.is-primary {
                  background: #ed3f83;
                  border-color: #ed3f83;
                  color: #ffffff;
                }
                .tpl-canvas-btn.is-primary:hover {
                  background: #d82d70;
                }
                .tpl-canvas-btn.is-danger {
                  color: #b3374f;
                  border-color: #f0c2cc;
                  background: #fff7f9;
                }
                .tpl-canvas-btn.is-danger:hover {
                  background: #ffe8ee;
                  border-color: #b3374f;
                }
                .tpl-canvas-btn.is-ghost {
                  color: #846a76;
                }
                .tpl-canvas-hint {
                  margin: 4px 0 0;
                  padding: 8px 10px;
                  border-radius: 8px;
                  background: #fff7fa;
                  border: 1px dashed #ecc8d6;
                  color: #7d626f;
                  font-size: 11px;
                  line-height: 1.5;
                }
                .tpl-canvas-controls {
                  display: grid;
                  gap: 10px;
                  margin-top: 4px;
                  padding: 12px;
                  border: 1px solid #f2b3c8;
                  border-radius: 10px;
                  background: #fff9fb;
                }
                .tpl-canvas-controls-head {
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                  gap: 8px;
                  font-size: 12px;
                  color: #49313c;
                }
                .tpl-canvas-deselect {
                  padding: 3px 8px;
                  border: 1px solid #e7ccd7;
                  border-radius: 6px;
                  background: #ffffff;
                  color: #7d626f;
                  font: inherit;
                  font-size: 11px;
                  cursor: pointer;
                }
                .tpl-canvas-field {
                  display: grid;
                  gap: 5px;
                  font-size: 11px;
                  color: #7d626f;
                }
                .tpl-canvas-field > span {
                  font-weight: 600;
                }
                .tpl-canvas-type-grid {
                  display: grid;
                  grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
                  gap: 5px;
                }
                .tpl-canvas-type-chip {
                  display: flex;
                  flex-direction: column;
                  align-items: center;
                  gap: 2px;
                  padding: 5px 4px;
                  border: 1px solid #ead5df;
                  border-radius: 8px;
                  background: #ffffff;
                  color: #49313c;
                  font: inherit;
                  font-size: 10px;
                  font-weight: 600;
                  cursor: pointer;
                }
                .tpl-canvas-type-chip:hover {
                  border-color: #ed3f83;
                  background: #fff3f8;
                }
                .tpl-canvas-type-chip.is-active {
                  border-color: #ed3f83;
                  background: #ffe9f2;
                  color: #b41e5a;
                  box-shadow: 0 0 0 1px #ed3f83;
                }
                .tpl-canvas-chip-icon {
                  display: block;
                  width: 24px;
                  height: 24px;
                }
                .tpl-canvas-props-grid,
                .tpl-canvas-sliders {
                  display: grid;
                  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
                  gap: 10px;
                }
                .tpl-canvas-layer-toggle {
                  display: grid;
                  grid-template-columns: 1fr 1fr;
                  gap: 4px;
                }
                .tpl-canvas-layer-toggle button {
                  padding: 6px 6px;
                  border: 1px solid #ead5df;
                  border-radius: 7px;
                  background: #ffffff;
                  color: #5b434e;
                  font: inherit;
                  font-size: 10px;
                  font-weight: 600;
                  cursor: pointer;
                  line-height: 1.25;
                }
                .tpl-canvas-layer-toggle button.is-active {
                  border-color: #ed3f83;
                  background: #ed3f83;
                  color: #ffffff;
                }
                .tpl-canvas-controls-actions {
                  display: flex;
                  gap: 8px;
                  justify-content: flex-end;
                }
                .tpl-canvas-preview-head {
                  width: 100%;
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                  font-size: 12px;
                }
                .tpl-canvas-preview-head span {
                  padding: 2px 8px;
                  border-radius: 999px;
                  background: #fff0f6;
                  color: #c22e68;
                  font-size: 11px;
                  font-weight: 700;
                }
                .tpl-canvas-stage {
                  position: relative;
                  width: 100%;
                  max-width: 320px;
                  margin: 4px auto 0;
                  touch-action: none;
                  user-select: none;
                }
                .tpl-canvas-output {
                  display: block;
                  width: 100%;
                  height: auto;
                  border-radius: 10px;
                  box-shadow: 0 6px 20px rgba(60, 30, 40, 0.18);
                }
                .tpl-canvas-sticker {
                  position: absolute;
                  min-width: 24px;
                  min-height: 24px;
                  border: 1.5px solid transparent;
                  border-radius: 4px;
                  background: transparent;
                  cursor: grab;
                  touch-action: none;
                  box-sizing: border-box;
                }
                .tpl-canvas-sticker:hover {
                  border-color: rgba(237, 63, 131, 0.5);
                }
                .tpl-canvas-sticker.is-selected {
                  border: 1.5px solid #ed3f83;
                  background: rgba(237, 63, 131, 0.06);
                  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.85);
                }
                .tpl-canvas-sticker:active {
                  cursor: grabbing;
                }
                .tpl-canvas-stem {
                  position: absolute;
                  left: 50%;
                  top: -14px;
                  width: 1.5px;
                  height: 14px;
                  background: #ed3f83;
                  transform: translateX(-50%);
                  pointer-events: none;
                }
                .tpl-canvas-rotate,
                .tpl-canvas-resize {
                  position: absolute;
                  padding: 0;
                  border: 2px solid #ffffff;
                  background: #ed3f83;
                  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
                  touch-action: none;
                }
                .tpl-canvas-rotate {
                  left: 50%;
                  top: -26px;
                  width: 16px;
                  height: 16px;
                  border-radius: 50%;
                  transform: translateX(-50%);
                  color: #ffffff;
                  font-size: 10px;
                  font-weight: 700;
                  line-height: 12px;
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  cursor: grab;
                }
                .tpl-canvas-resize {
                  right: -7px;
                  bottom: -7px;
                  width: 12px;
                  height: 12px;
                  border-radius: 3px;
                  cursor: nwse-resize;
                }
              `}</style>
            </div>
          </div>
        )}

        {error && <div className="admin-template-form-note" role="alert">{error}</div>}
        {notice && <div className="admin-template-form-note" role="status">{notice}</div>}

        <div className="admin-template-form-actions">
          <button type="button" className="admin-template-cancel" onClick={onClose} disabled={saving}>Tutup</button>
          <button type="button" className="admin-template-add" onClick={handleSave} disabled={saving || loading || state.name.trim().length < 2}>
            {saving ? 'Menyimpan...' : hasTemplate ? 'Simpan perubahan' : 'Simpan template'}
          </button>
        </div>
      </section>
    </div>
  )
}