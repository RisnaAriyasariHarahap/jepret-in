import crypto from 'node:crypto'
import { Router } from 'express'
import { supabase } from '../config/supabase.js'
import { requireAuth } from '../middleware/auth.js'
import { toProfile } from '../utils/profile.js'
import { toTemplate } from '../utils/template.js'

const router = Router()

router.use(requireAuth)

const SHOTS = 4 // jumlah foto per peserta = jumlah kotak foto di photostrip
const LAYOUT_SLOTS = { '2-horizontal': 2, '2-vertical': 2, '3-grid': 3, '4-grid': 4 }
const CAPTURE_MODES = ['live', 'async']
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // tanpa 0/O/1/I agar mudah diketik
const CODE_LENGTH = 8
const MAX_ACTIVE_ROOMS_UNLIMITED = 10
const MAX_IMAGE_CHARS = 150_000 // sekitar 110 KB biner; batas body server 200 KB
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function fail(res, status, code, message, extra = {}) {
  return res.status(status).json({ code, message, ...extra })
}

function generateRoomCode() {
  let code = ''

  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]
  }

  return code
}

function normalizeCode(value) {
  const code = String(value ?? '').trim().toUpperCase()

  return /^[A-Z0-9]{6,12}$/.test(code) ? code : null
}

function displayName(profile) {
  const name = profile.full_name || profile.email?.split('@')[0] || 'Peserta'

  return String(name).trim().slice(0, 40)
}

// Premium aktif, atau admin, tidak dibatasi kuota
function hasUnlimitedDuet(profile) {
  return profile.role === 'admin' || toProfile(profile).isPremium
}

function isValidJpegDataUrl(value) {
  if (typeof value !== 'string' || value.length > MAX_IMAGE_CHARS) return false

  const prefix = 'data:image/jpeg;base64,'

  if (!value.startsWith(prefix)) return false

  const base64 = value.slice(prefix.length)

  if (base64.length < 1000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return false

  // JPEG selalu diawali FF D8 FF
  const head = Buffer.from(base64.slice(0, 8), 'base64')

  return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff
}

// Memuat template untuk ditampilkan ke semua peserta (tanpa cek hak akses)
async function loadTemplate(templateId) {
  if (!UUID_PATTERN.test(templateId)) return null

  const { data, error } = await supabase
    .from('templates')
    .select('*')
    .eq('id', templateId)
    .maybeSingle()

  if (error) throw error

  return data ? toTemplate(data) : null
}

// Host hanya boleh memakai template yang memang bisa ia pakai di halaman Templates
async function checkHostTemplate(templateId, profile) {
  if (typeof templateId !== 'string' || !UUID_PATTERN.test(templateId)) {
    return { status: 400, code: 'DUET_BAD_TEMPLATE', message: 'Template tidak valid' }
  }

  const { data: template, error } = await supabase
    .from('templates')
    .select('*')
    .eq('id', templateId)
    .eq('is_active', true)
    .maybeSingle()

  if (error) throw error

  if (!template) {
    return { status: 400, code: 'DUET_BAD_TEMPLATE', message: 'Template tidak ditemukan' }
  }

  if (template.owner_id) {
    const now = Date.now()
    const withinWindow =
      template.owner_id === profile.id &&
      new Date(template.active_from).getTime() <= now &&
      new Date(template.active_until).getTime() >= now

    if (!withinWindow) {
      return { status: 400, code: 'DUET_BAD_TEMPLATE', message: 'Template tidak tersedia' }
    }
  }

  if (template.is_premium && !hasUnlimitedDuet(profile)) {
    return {
      status: 403,
      code: 'DUET_TEMPLATE_PREMIUM',
      message: 'Template ini khusus Premium',
    }
  }

  return { ok: true }
}

// Status ringan room (tanpa isi foto). null bila tidak ada.
async function loadRoomState(code) {
  const { data, error } = await supabase.rpc('duet_room_state', { p_room_code: code })

  if (error) throw error

  return data ?? null
}

// Mengambil room yang masih berlaku; jika tidak, langsung membalas error ke klien.
async function requireRoom(req, res) {
  const code = normalizeCode(req.params.code ?? req.body?.roomCode)

  if (!code) {
    fail(res, 400, 'DUET_BAD_CODE', 'Kode room tidak valid')

    return null
  }

  const state = await loadRoomState(code)

  if (!state) {
    fail(res, 404, 'DUET_NOT_FOUND', 'Room tidak ditemukan')

    return null
  }

  if (new Date(state.expires_at) <= new Date() || state.status === 'expired') {
    if (state.status === 'waiting' || state.status === 'in_progress') {
      await supabase.from('photo_rooms').update({ status: 'expired' }).eq('id', state.id)
    }

    fail(res, 410, 'DUET_EXPIRED', 'Room sudah kedaluwarsa')

    return null
  }

  return state
}

function buildRoomView(state, userId, template) {
  const slots = (state.slots || []).map((slot) => {
    const shots = slot.shots || []

    return {
      index: slot.index,
      taken: Boolean(slot.participant_id),
      name: slot.name ?? null,
      isMe: slot.participant_id === userId,
      isHost: slot.participant_id === state.host_id,
      shots,
      photoCount: shots.filter(Boolean).length,
    }
  })

  const allJoined = slots.length === state.max_participants && slots.every((slot) => slot.taken)
  const allPhotosReady =
    allJoined && slots.every((slot) => slot.shots.length === SHOTS && slot.shots.every(Boolean))

  return {
    id: state.id,
    roomCode: state.room_code,
    layoutType: state.layout_type,
    captureMode: state.capture_mode,
    maxParticipants: state.max_participants,
    templateId: state.template_id,
    template,
    status: state.status,
    expiresAt: state.expires_at,
    isHost: state.host_id === userId,
    mySlot: slots.find((slot) => slot.isMe)?.index ?? null,
    shotsPerSlot: SHOTS,
    slots,
    allJoined,
    allPhotosReady,
  }
}

// ---------- Buat room ----------

router.post('/create', async (req, res) => {
  const { layoutType, captureMode, templateId } = req.body || {}
  const slotCount = LAYOUT_SLOTS[layoutType]

  if (!slotCount) {
    return fail(res, 400, 'DUET_BAD_LAYOUT', 'Layout tidak valid')
  }

  if (!CAPTURE_MODES.includes(captureMode)) {
    return fail(res, 400, 'DUET_BAD_MODE', 'Mode pengambilan foto tidak valid')
  }

  const hostSlot = Number.isInteger(req.body.hostSlot) ? req.body.hostSlot : 0

  if (hostSlot < 0 || hostSlot >= slotCount) {
    return fail(res, 400, 'DUET_BAD_SLOT', 'Posisi slot tidak valid')
  }

  const profile = req.profile
  const unlimited = hasUnlimitedDuet(profile)
  const trialCount = profile.duet_trial_count ?? 0

  // Kuota habis dan bukan Premium: frontend menampilkan modal upgrade
  if (!unlimited && trialCount <= 0) {
    return fail(
      res,
      403,
      'DUET_QUOTA_EXHAUSTED',
      'Kuota percobaan Duet kamu sudah habis. Upgrade ke Premium untuk Duet tanpa batas.'
    )
  }

  // Kuota baru berkurang saat room selesai, jadi jumlah room aktif dibatasi
  // supaya satu kuota tidak bisa dipakai untuk banyak room sekaligus.
  const { count: activeRooms, error: countError } = await supabase
    .from('photo_rooms')
    .select('id', { count: 'exact', head: true })
    .eq('host_id', profile.id)
    .in('status', ['waiting', 'in_progress'])
    .gt('expires_at', new Date().toISOString())

  if (countError) throw countError

  const activeLimit = unlimited ? MAX_ACTIVE_ROOMS_UNLIMITED : trialCount

  if ((activeRooms ?? 0) >= activeLimit) {
    return fail(
      res,
      409,
      'DUET_ACTIVE_ROOM_LIMIT',
      unlimited
        ? 'Kamu sudah punya terlalu banyak room aktif. Selesaikan salah satunya dulu.'
        : 'Kamu masih punya room yang belum selesai. Selesaikan dulu sebelum membuat yang baru.'
    )
  }

  const templateCheck = await checkHostTemplate(templateId, profile)

  if (!templateCheck.ok) {
    return fail(res, templateCheck.status, templateCheck.code, templateCheck.message)
  }

  const name = displayName(profile)
  const slots = Array.from({ length: slotCount }, (_, index) => ({
    index,
    participant_id: index === hostSlot ? profile.id : null,
    name: index === hostSlot ? name : null,
    photos: Array.from({ length: SHOTS }, () => null),
  }))

  let created = null

  // Kode acak bisa (sangat jarang) bentrok; coba lagi dengan kode baru
  for (let attempt = 0; attempt < 5 && !created; attempt += 1) {
    const { data, error } = await supabase
      .from('photo_rooms')
      .insert({
        room_code: generateRoomCode(),
        host_id: profile.id,
        template_id: templateId,
        layout_type: layoutType,
        capture_mode: captureMode,
        max_participants: slotCount,
        slots_data: { slots },
        status: 'waiting',
      })
      .select('room_code')
      .single()

    if (!error) {
      created = data
    } else if (error.code !== '23505') {
      throw error
    }
  }

  if (!created) {
    return fail(res, 500, 'DUET_CODE_FAILED', 'Gagal membuat kode room. Coba lagi.')
  }

  const state = await loadRoomState(created.room_code)

  res.status(201).json({
    message: 'Room dibuat',
    data: buildRoomView(state, profile.id, await loadTemplate(templateId)),
  })
})

// ---------- Lihat room ----------

router.get('/rooms/:code', async (req, res) => {
  const state = await requireRoom(req, res)

  if (!state) return

  res.json({
    data: buildRoomView(state, req.profile.id, await loadTemplate(state.template_id)),
  })
})

// Isi foto semua slot (atau satu slot lewat ?slot=). Dipakai untuk pratinjau dan hasil akhir.
router.get('/rooms/:code/photos', async (req, res) => {
  const state = await requireRoom(req, res)

  if (!state) return

  const { data, error } = await supabase
    .from('photo_rooms')
    .select('slots_data')
    .eq('id', state.id)
    .single()

  if (error) throw error

  const only = req.query.slot === undefined ? null : Number.parseInt(req.query.slot, 10)

  const slots = (data.slots_data?.slots || [])
    .filter((slot) => only === null || slot.index === only)
    .map((slot) => ({ index: slot.index, photos: slot.photos }))

  res.json({ data: { slots } })
})

// ---------- Gabung ----------

router.post('/join', async (req, res) => {
  const state = await requireRoom(req, res)

  if (!state) return

  const slotIndex = req.body?.slotIndex

  if (!Number.isInteger(slotIndex)) {
    return fail(res, 400, 'DUET_BAD_SLOT', 'Pilih slot terlebih dahulu')
  }

  const { data: result, error } = await supabase.rpc('duet_claim_slot', {
    p_room_id: state.id,
    p_user: req.profile.id,
    p_name: displayName(req.profile),
    p_slot: slotIndex,
  })

  if (error) throw error

  const errors = {
    not_found: [404, 'DUET_NOT_FOUND', 'Room tidak ditemukan'],
    closed: [410, 'DUET_EXPIRED', 'Room sudah selesai atau kedaluwarsa'],
    bad_slot: [400, 'DUET_BAD_SLOT', 'Slot tidak valid'],
    slot_taken: [409, 'DUET_SLOT_TAKEN', 'Slot itu baru saja diambil. Pilih slot lain.'],
  }

  // already_joined dianggap berhasil (mis. tombol ditekan dua kali)
  if (result !== 'ok' && result !== 'already_joined') {
    const [status, code, message] = errors[result] ?? [500, 'DUET_JOIN_FAILED', 'Gagal bergabung']

    return fail(res, status, code, message)
  }

  const fresh = await loadRoomState(state.room_code)

  res.json({
    message: 'Berhasil bergabung',
    data: buildRoomView(fresh, req.profile.id, await loadTemplate(fresh.template_id)),
  })
})

// ---------- Simpan satu foto ----------

router.post('/photo', async (req, res) => {
  const state = await requireRoom(req, res)

  if (!state) return

  const { shotIndex, image } = req.body || {}

  if (!Number.isInteger(shotIndex) || shotIndex < 0 || shotIndex >= SHOTS) {
    return fail(res, 400, 'DUET_BAD_SHOT', 'Nomor foto tidak valid')
  }

  if (!isValidJpegDataUrl(image)) {
    return fail(res, 400, 'DUET_BAD_IMAGE', 'Foto tidak valid atau terlalu besar')
  }

  const { data: result, error } = await supabase.rpc('duet_set_photo', {
    p_room_id: state.id,
    p_user: req.profile.id,
    p_shot: shotIndex,
    p_image: image,
  })

  if (error) throw error

  const errors = {
    not_found: [404, 'DUET_NOT_FOUND', 'Room tidak ditemukan'],
    closed: [410, 'DUET_EXPIRED', 'Room sudah selesai atau kedaluwarsa'],
    not_participant: [403, 'DUET_NOT_PARTICIPANT', 'Kamu belum bergabung di room ini'],
    bad_shot: [400, 'DUET_BAD_SHOT', 'Nomor foto tidak valid'],
  }

  if (result !== 'ok') {
    const [status, code, message] = errors[result] ?? [500, 'DUET_PHOTO_FAILED', 'Gagal menyimpan foto']

    return fail(res, status, code, message)
  }

  res.json({ message: 'Foto tersimpan', data: { shotIndex } })
})

// ---------- Selesai ----------

router.post('/complete', async (req, res) => {
  const state = await requireRoom(req, res)

  // Room yang sudah completed tetap lolos requireRoom selama belum kedaluwarsa,
  // sehingga pemanggilan berulang aman (kuota host hanya berkurang sekali).
  if (!state) return

  const { data: result, error } = await supabase.rpc('duet_complete', {
    p_room_id: state.id,
    p_user: req.profile.id,
  })

  if (error) throw error

  const errors = {
    not_found: [404, 'DUET_NOT_FOUND', 'Room tidak ditemukan'],
    closed: [410, 'DUET_EXPIRED', 'Room sudah kedaluwarsa'],
    not_participant: [403, 'DUET_NOT_PARTICIPANT', 'Kamu belum bergabung di room ini'],
    incomplete: [409, 'DUET_INCOMPLETE', 'Masih ada slot atau foto yang belum lengkap'],
  }

  if (result?.result !== 'ok') {
    const [status, code, message] =
      errors[result?.result] ?? [500, 'DUET_COMPLETE_FAILED', 'Gagal menyelesaikan room']

    return fail(res, status, code, message)
  }

  // Profil terbaru (kuota trial) untuk pemanggil, agar tampilan kuota ikut diperbarui
  const { data: freshProfile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', req.profile.id)
    .single()

  if (profileError) throw profileError

  res.json({
    message: 'Room selesai',
    data: { status: 'completed', alreadyCompleted: Boolean(result.already) },
    profile: toProfile(freshProfile),
  })
})

export default router