import { Router } from 'express'
import { supabase, createAuthClient } from '../config/supabase.js'
import { requireAuth } from '../middleware/auth.js'
import { toProfile } from '../utils/profile.js'

const router = Router()

router.use(requireAuth)

const HTTP_URL_PATTERN = /^https?:\/\/.+/i
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function cleanAvatarUrl(value) {
  if (value === null || value === '') return null
  if (typeof value !== 'string') return undefined

  const trimmed = value.trim()

  if (!trimmed) return null
  if (trimmed.length > 1000 || !HTTP_URL_PATTERN.test(trimmed)) return undefined

  return trimmed
}

router.patch('/', async (req, res) => {
  const rawName = req.body?.full_name ?? req.body?.fullName
  const rawAvatar = req.body?.avatar_url !== undefined ? req.body.avatar_url : req.body?.avatarUrl

  const updates = {}

  if (rawName !== undefined) {
    const fullName = String(rawName).trim()

    if (fullName.length < 2 || fullName.length > 100) {
      return res.status(400).json({ message: 'Nama pengguna harus 2–100 karakter' })
    }

    updates.full_name = fullName
  }

  if (rawAvatar !== undefined) {
    const avatarUrl = cleanAvatarUrl(rawAvatar)

    if (avatarUrl === undefined) {
      return res.status(400).json({ message: 'URL avatar tidak valid' })
    }

    updates.avatar_url = avatarUrl
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ message: 'Tidak ada data profil yang diubah' })
  }

  const { data: updated, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', req.user.id)
    .select('*')
    .single()

  if (error) {
    if (error.code === '42703') {
      return res.status(500).json({
        message: 'Kolom avatar_url belum tersedia di database. Jalankan SQL migrasi profil terlebih dahulu.',
      })
    }

    throw error
  }

  if (updates.full_name) {
    supabase.auth.admin
      .updateUserById(req.user.id, {
        user_metadata: { ...(req.user.user_metadata || {}), full_name: updates.full_name },
      })
      .catch(() => {})
  }

  return res.json({
    profile: toProfile(updated, req.user),
    message: 'Profil berhasil diperbarui',
  })
})

router.post('/reset-password', async (req, res) => {
  const email = req.profile.email || req.user.email
  const redirectTo =
    typeof req.body?.redirectTo === 'string' && HTTP_URL_PATTERN.test(req.body.redirectTo)
      ? req.body.redirectTo
      : undefined

  if (!email) {
    return res.status(400).json({ message: 'Email akun tidak ditemukan' })
  }

  const { error } = await createAuthClient().auth.resetPasswordForEmail(
    email,
    redirectTo ? { redirectTo } : undefined
  )

  if (error) {
    return res.status(400).json({ message: error.message || 'Gagal mengirim email reset kata sandi' })
  }

  return res.json({
    message: `Link reset kata sandi telah dikirim ke ${email}`,
  })
})

router.post('/delete-request', async (req, res) => {
  const rawReason = String(req.body?.reason || '').trim().slice(0, 500)
  const fullName = req.profile.full_name || null
  const email = req.profile.email || req.user.email || ''
  const userId = req.user.id

  if (req.profile.role === 'admin') {
    return res.status(400).json({
      message: 'Akun admin tidak dapat diajukan penghapusan melalui halaman ini.',
    })
  }

  const { data: existingPending, error: checkError } = await supabase
    .from('account_deletion_requests')
    .select('id')
    .eq('user_id', userId)
    .eq('status', 'pending')
    .maybeSingle()

  if (checkError) {
    if (checkError.code === '42P01') {
      return res.status(500).json({
        message: 'Tabel account_deletion_requests belum tersedia. Jalankan SQL migrasi terlebih dahulu.',
      })
    }

    throw checkError
  }

  if (existingPending) {
    return res.status(409).json({
      message: 'Anda sudah memiliki permintaan penghapusan akun yang sedang ditinjau Admin.',
    })
  }

  const { data: created, error: insertError } = await supabase
    .from('account_deletion_requests')
    .insert({
      user_id: userId,
      user_email: email,
      user_name: fullName,
      reason: rawReason || null,
      status: 'pending',
    })
    .select('id, status, created_at')
    .single()

  if (insertError) {
    if (insertError.code === '23505') {
      return res.status(409).json({
        message: 'Anda sudah memiliki permintaan penghapusan akun yang sedang ditinjau Admin.',
      })
    }

    throw insertError
  }

  return res.status(201).json({
    data: created,
    message: 'Permintaan penghapusan akun berhasil dikirim ke Admin. Kami akan meninjaunya dalam 1x24 jam.',
  })
})

router.get('/delete-request/status', async (req, res) => {
  const { data, error } = await supabase
    .from('account_deletion_requests')
    .select('id, status, reason, admin_note, created_at, processed_at, user_notified')
    .eq('user_id', req.user.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) {
    if (error.code === '42P01') {
      return res.json({ data: null })
    }

    throw error
  }

  return res.json({
    data: data
      ? {
          id: data.id,
          status: data.status,
          reason: data.reason ?? null,
          admin_note: data.admin_note ?? null,
          created_at: data.created_at,
          processed_at: data.processed_at ?? null,
          user_notified: Boolean(data.user_notified),
        }
      : null,
  })
})

router.post('/delete-request/:id/dismiss', async (req, res) => {
  const { id } = req.params

  if (!UUID_PATTERN.test(id)) {
    return res.status(400).json({ message: 'ID permintaan tidak valid' })
  }

  const { data: updated, error } = await supabase
    .from('account_deletion_requests')
    .update({ user_notified: true })
    .eq('id', id)
    .eq('user_id', req.user.id)
    .eq('status', 'rejected')
    .select('id, status, user_notified')
    .maybeSingle()

  if (error) throw error
  if (!updated) {
    return res.status(404).json({ message: 'Pemberitahuan tidak ditemukan' })
  }

  return res.json({
    data: updated,
    message: 'Pemberitahuan ditutup',
  })
})

export default router
