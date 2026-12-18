import { useEffect, useRef, useState } from 'react'
import { apiFetch, getSession } from '../api.js'
import { useAuth } from '../context/AuthContext.jsx'
import Navbar from '../components/landing/Navbar.jsx'
import Footer from '../components/landing/Footer.jsx'
import { payWithSnap } from '../utils/midtrans.js'

/* =====================================================================
   Halaman Profil Pengguna (/profil)
   Seluruh styling ditulis di dalam blok <style> terisolasi dengan prefix .profile-*.
   ===================================================================== */

const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_AVATAR_BYTES = 2 * 1024 * 1024 // 2 MB
const DUET_TRIAL_TOTAL = 2
const THEME_STORAGE_KEY = 'jepretin-theme'

const THEME_PRESETS = [
  {
    id: 'rose',
    name: 'Rose Pink',
    tag: 'Default',
    bg: '#fff9fb',
    accent: '#e8799b',
    text: '#49313c',
    border: '#f3dfe7',
  },
  {
    id: 'matcha',
    name: 'Sage Matcha',
    tag: 'Segar',
    bg: '#f6faf7',
    accent: '#6fa37f',
    text: '#2d3e32',
    border: '#dbe8df',
  },
  {
    id: 'lavender',
    name: 'Soft Lavender',
    tag: 'Lembut',
    bg: '#f8f6fc',
    accent: '#9b82d6',
    text: '#362d4a',
    border: '#e5dff2',
  },
  {
    id: 'peach',
    name: 'Butter Peach',
    tag: 'Hangat',
    bg: '#fffaf5',
    accent: '#f29f73',
    text: '#4a3529',
    border: '#f5e2d5',
  },
  {
    id: 'dark',
    name: 'Midnight Dark',
    tag: 'Gelap',
    bg: '#1a1619',
    accent: '#e8799b',
    text: '#f8eff3',
    border: '#382e35',
  },
]

function readSavedTheme() {
  const fromAttr = document.documentElement.getAttribute('data-theme')
  if (THEME_PRESETS.some((preset) => preset.id === fromAttr)) return fromAttr

  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    if (THEME_PRESETS.some((preset) => preset.id === saved)) return saved
  } catch {
    // localStorage tidak tersedia
  }

  return 'rose'
}

function getInitials(fullName, email) {
  const source = String(fullName || email || 'J').trim()
  const parts = source.split(/\s+/).filter(Boolean)

  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }

  return source.slice(0, 2).toUpperCase()
}

function formatMonthYear(value) {
  if (!value) return ''

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function formatFullDate(value) {
  if (!value) return ''

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function readRecoveryTokens() {
  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : ''
  if (!hash) return null

  const params = new URLSearchParams(hash)
  if (params.get('type') !== 'recovery') return null

  const accessToken = params.get('access_token')
  const refreshToken = params.get('refresh_token')

  if (!accessToken || !refreshToken) return null

  return { accessToken, refreshToken }
}

async function createFrontendSupabase(accessToken) {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY

  if (!url || !key) return null

  const { createClient } = await import('@supabase/supabase-js')

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: accessToken
      ? { headers: { Authorization: `Bearer ${accessToken}` } }
      : undefined,
  })
}

function ProfileNameForm({ initialName, onSaved }) {
  const [fullName, setFullName] = useState(initialName || '')
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState(null)

  async function handleSubmit(event) {
    event.preventDefault()

    const trimmed = fullName.trim()
    if (trimmed.length < 2 || trimmed.length > 100) {
      setFeedback({ type: 'error', text: 'Nama pengguna harus antara 2 sampai 100 karakter.' })
      return
    }

    setSaving(true)
    setFeedback(null)

    try {
      const result = await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ full_name: trimmed }),
      })

      onSaved(result.profile)
      setFeedback({ type: 'success', text: result.message || 'Nama pengguna berhasil disimpan.' })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Gagal menyimpan perubahan nama.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="profile-form" onSubmit={handleSubmit}>
      <label className="profile-label" htmlFor="profile-fullname">
        Nama Pengguna
      </label>

      <div className="profile-name-row">
        <input
          id="profile-fullname"
          type="text"
          className="profile-input"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          placeholder="Masukkan nama pengguna"
          minLength={2}
          maxLength={100}
          required
        />

        <button type="submit" className="profile-btn" disabled={saving}>
          {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
        </button>
      </div>

      {feedback && (
        <p
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`profile-feedback ${feedback.type === 'error' ? 'is-error' : 'is-success'}`}
        >
          {feedback.text}
        </p>
      )}
    </form>
  )
}

function DeleteAccountModal({ onClose, onSubmitted }) {
  const [reason, setReason] = useState('')
  const [confirmWord, setConfirmWord] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const canConfirm = confirmWord.trim() === 'HAPUS' && !submitting

  async function handleConfirm(event) {
    event.preventDefault()

    if (!canConfirm) return

    setSubmitting(true)
    setError('')

    try {
      const response = await apiFetch('/api/profile/delete-request', {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      })

      setResult(response)
      onSubmitted?.(response.data)
    } catch (err) {
      setError(err.message || 'Gagal mengirim permintaan penghapusan akun.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="profile-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-delete-modal-title"
      >
        <div className="profile-modal-head">
          <span className="profile-danger-pill">KONFIRMASI HAPUS AKUN</span>
          <button
            type="button"
            className="profile-modal-close"
            onClick={onClose}
            aria-label="Tutup modal"
          >
            ×
          </button>
        </div>

        <h3 id="profile-delete-modal-title">Ajukan Penghapusan Akun</h3>

        {result ? (
          <div className="profile-modal-result">
            <p className="profile-feedback is-success" role="status">
              {result.message ||
                'Permintaan penghapusan akun berhasil dikirim ke Admin. Kami akan meninjaunya dalam 1x24 jam.'}
            </p>

            <button type="button" className="profile-btn profile-btn-ghost" onClick={onClose}>
              Tutup
            </button>
          </div>
        ) : (
          <form className="profile-modal-form" onSubmit={handleConfirm}>
            <p className="profile-modal-desc">
              Permintaan Anda akan masuk ke daftar peninjauan Admin untuk penghapusan akun beserta
              data pribadi Anda dalam 1x24 jam.
            </p>

            <div className="profile-field">
              <label className="profile-label" htmlFor="profile-delete-reason">
                Alasan singkat (opsional)
              </label>
              <textarea
                id="profile-delete-reason"
                className="profile-textarea"
                rows={3}
                maxLength={500}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Ceritakan alasanmu jika berkenan..."
              />
            </div>

            <div className="profile-field">
              <label className="profile-label" htmlFor="profile-delete-confirm">
                Ketik <strong>HAPUS</strong> untuk mengaktifkan tombol konfirmasi
              </label>
              <input
                id="profile-delete-confirm"
                type="text"
                className="profile-input"
                value={confirmWord}
                onChange={(event) => setConfirmWord(event.target.value)}
                placeholder="Ketik HAPUS"
                autoComplete="off"
                required
              />
            </div>

            {error && (
              <p role="alert" className="profile-feedback is-error">
                {error}
              </p>
            )}

            <div className="profile-modal-actions">
              <button
                type="button"
                className="profile-btn profile-btn-ghost"
                onClick={onClose}
                disabled={submitting}
              >
                Batal
              </button>
              <button
                type="submit"
                className="profile-btn profile-btn-danger"
                disabled={!canConfirm}
              >
                {submitting ? 'Mengirim...' : 'Kirim Permintaan ke Admin'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}

export default function ProfilePage() {
  const { profile, isLoggedIn, openAuth, updateProfile } = useAuth()

  const fileInputRef = useRef(null)
  const previewObjectUrlRef = useRef(null)

  const [avatarPreview, setAvatarPreview] = useState('')
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [avatarFeedback, setAvatarFeedback] = useState(null)

  const [paying, setPaying] = useState(false)
  const [planFeedback, setPlanFeedback] = useState(null)

  const [resetSending, setResetSending] = useState(false)
  const [resetFeedback, setResetFeedback] = useState(null)

  const [recoveryTokens, setRecoveryTokens] = useState(() => readRecoveryTokens())
  const [newPassword, setNewPassword] = useState('')
  const [updatingPassword, setUpdatingPassword] = useState(false)
  const [passwordUpdateFeedback, setPasswordUpdateFeedback] = useState(null)

  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [deleteStatus, setDeleteStatus] = useState(null)
  const [dismissingDeleteNotice, setDismissingDeleteNotice] = useState(false)
  const [activeTheme, setActiveTheme] = useState(() => readSavedTheme())

  useEffect(() => {
    if (!isLoggedIn) return undefined

    let cancelled = false

    apiFetch('/api/profile/delete-request/status')
      .then((result) => {
        if (!cancelled) {
          setDeleteStatus(result.data || null)
        }
      })
      .catch(() => {
        // abaikan jika endpoint/tabel belum tersedia
      })

    return () => {
      cancelled = true
    }
  }, [isLoggedIn])

  async function handleDismissDeleteNotice() {
    if (!deleteStatus?.id) return

    setDismissingDeleteNotice(true)

    try {
      await apiFetch(`/api/profile/delete-request/${deleteStatus.id}/dismiss`, {
        method: 'POST',
      })

      setDeleteStatus((current) => (current ? { ...current, user_notified: true } : current))
    } catch {
      // tetap sembunyikan sementara di UI jika terjadi kendala jaringan
      setDeleteStatus((current) => (current ? { ...current, user_notified: true } : current))
    } finally {
      setDismissingDeleteNotice(false)
    }
  }

  function handleSelectTheme(themeId) {
    setActiveTheme(themeId)
    document.documentElement.setAttribute('data-theme', themeId)

    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeId)
    } catch {
      // abaikan jika penyimpanan browser tidak tersedia
    }
  }

  useEffect(() => {
    const previousTitle = document.title
    document.title = 'Profil Pengguna – Jepret.in'

    return () => {
      document.title = previousTitle
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current)
      }
    }
  }, [])

  function handlePickPhoto() {
    setAvatarFeedback(null)
    fileInputRef.current?.click()
  }

  async function handleFileChange(event) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file || !profile) return

    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
      setAvatarFeedback({
        type: 'error',
        text: 'Format gambar harus JPG, PNG, atau WEBP.',
      })
      return
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarFeedback({
        type: 'error',
        text: 'Ukuran foto maksimal 2 MB.',
      })
      return
    }

    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current)
    }

    const objectUrl = URL.createObjectURL(file)
    previewObjectUrlRef.current = objectUrl
    setAvatarPreview(objectUrl)
    setAvatarUploading(true)
    setAvatarFeedback(null)

    try {
      const session = getSession()
      if (!session?.accessToken) {
        throw new Error('Sesi login berakhir. Silakan masuk kembali.')
      }

      const supabaseClient = await createFrontendSupabase(session.accessToken)
      if (!supabaseClient) {
        throw new Error(
          'Konfigurasi Supabase Storage frontend (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) belum tersedia.'
        )
      }

      const ext =
        file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
      const filePath = `${profile.id}/avatar-${Date.now()}.${ext}`

      const { error: uploadError } = await supabaseClient.storage
        .from('avatars')
        .upload(filePath, file, {
          cacheControl: '3600',
          contentType: file.type,
          upsert: true,
        })

      if (uploadError) {
        throw new Error(uploadError.message || 'Gagal mengunggah foto ke penyimpanan avatars.')
      }

      const { data: publicData } = supabaseClient.storage.from('avatars').getPublicUrl(filePath)
      const publicUrl = publicData?.publicUrl

      if (!publicUrl) {
        throw new Error('Gagal mendapatkan URL publik foto profil.')
      }

      const saved = await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatar_url: publicUrl }),
      })

      updateProfile(saved.profile)
      setAvatarFeedback({ type: 'success', text: 'Foto profil berhasil diperbarui.' })
    } catch (err) {
      setAvatarPreview('')
      setAvatarFeedback({
        type: 'error',
        text: err.message || 'Gagal mengganti foto profil.',
      })
    } finally {
      setAvatarUploading(false)
    }
  }

  async function handleUpgradeOrRenew() {
    setPlanFeedback(null)
    setPaying(true)

    try {
      const created = await apiFetch('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({ planId: 'premium' }),
      })

      const { orderId, token, snapJsUrl, clientKey } = created.data

      await payWithSnap({ token, snapJsUrl, clientKey })

      const synced = await apiFetch(`/api/transactions/${orderId}/sync`, {
        method: 'POST',
      })

      if (synced.data.profile) {
        updateProfile(synced.data.profile)
      }

      if (synced.data.status === 'settlement' && synced.data.profile?.isPremium) {
        setPlanFeedback({
          type: 'success',
          text: 'Pembayaran berhasil! Status Premium kamu sudah aktif. ✨',
        })
      } else if (synced.data.status === 'pending') {
        setPlanFeedback({
          type: 'error',
          text: 'Pembayaran belum selesai. Selesaikan pembayaran atau cek Riwayat Transaksi.',
        })
      } else {
        setPlanFeedback({
          type: 'error',
          text: 'Pembayaran tidak berhasil atau dibatalkan.',
        })
      }
    } catch (err) {
      setPlanFeedback({
        type: 'error',
        text: err.message || 'Gagal memproses transaksi Premium.',
      })
    } finally {
      setPaying(false)
    }
  }

  async function handleResetPassword() {
    if (!profile?.email) return

    setResetSending(true)
    setResetFeedback(null)

    try {
      const redirectTo = `${window.location.origin}/profil`
      const supabaseClient = await createFrontendSupabase()

      if (supabaseClient) {
        const { error } = await supabaseClient.auth.resetPasswordForEmail(profile.email, {
          redirectTo,
        })

        if (error) throw new Error(error.message)

        setResetFeedback({
          type: 'success',
          text: `Link reset kata sandi telah dikirim ke ${profile.email}. Cek kotak masuk atau folder spam Anda.`,
        })
      } else {
        const result = await apiFetch('/api/profile/reset-password', {
          method: 'POST',
          body: JSON.stringify({ redirectTo }),
        })

        setResetFeedback({
          type: 'success',
          text: result.message || `Link reset kata sandi telah dikirim ke ${profile.email}.`,
        })
      }
    } catch (err) {
      setResetFeedback({
        type: 'error',
        text: err.message || 'Gagal mengirim link reset kata sandi.',
      })
    } finally {
      setResetSending(false)
    }
  }

  async function handleUpdateRecoveredPassword(event) {
    event.preventDefault()

    if (newPassword.length < 8 || newPassword.length > 72) {
      setPasswordUpdateFeedback({
        type: 'error',
        text: 'Kata sandi baru harus 8–72 karakter.',
      })
      return
    }

    setUpdatingPassword(true)
    setPasswordUpdateFeedback(null)

    try {
      const supabaseClient = await createFrontendSupabase()
      if (!supabaseClient) {
        throw new Error('Konfigurasi Supabase frontend tidak tersedia.')
      }

      const { error: sessionError } = await supabaseClient.auth.setSession({
        access_token: recoveryTokens.accessToken,
        refresh_token: recoveryTokens.refreshToken,
      })

      if (sessionError) throw new Error(sessionError.message)

      const { error: updateError } = await supabaseClient.auth.updateUser({
        password: newPassword,
      })

      if (updateError) throw new Error(updateError.message)

      window.history.replaceState(null, '', '/profil')
      setRecoveryTokens(null)
      setNewPassword('')
      setPasswordUpdateFeedback({
        type: 'success',
        text: 'Kata sandi baru berhasil disimpan.',
      })
    } catch (err) {
      setPasswordUpdateFeedback({
        type: 'error',
        text: err.message || 'Gagal memperbarui kata sandi.',
      })
    } finally {
      setUpdatingPassword(false)
    }
  }

  const displayedAvatar = avatarPreview || profile?.avatarUrl || ''
  const joinedLabel = formatMonthYear(profile?.createdAt)
  const premiumEndLabel = formatFullDate(profile?.premiumUntil)
  const remainingTrial = Math.max(0, Number(profile?.duetTrialCount ?? 0))

  return (
    <main className="website" id="home">
      <Navbar
        onStart={() => {
          window.location.href = '/#templates'
        }}
      />

      <div className="profile-page">
        <header className="profile-header">
          <span className="profile-eyebrow">AKUN SAYA</span>
          <h1>
            Profil <span>Pengguna</span>
          </h1>
          <p className="profile-subtitle">
            Kelola identitas, status langganan, keamanan, dan preferensi akun Jepret.in kamu.
          </p>
        </header>

        {!isLoggedIn ? (
          <section className="profile-card profile-empty">
            <h2>Masuk untuk melihat profilmu</h2>
            <p>
              Silakan masuk ke akun Jepret.in terlebih dahulu untuk mengatur foto profil, nama
              pengguna, dan memantau kuota akun.
            </p>
            <div className="profile-empty-actions">
              <button type="button" className="profile-btn" onClick={() => openAuth('login')}>
                Masuk
              </button>
              <a href="/" className="profile-btn profile-btn-ghost">
                ← Kembali ke Beranda
              </a>
            </div>
          </section>
        ) : (
          <div className="profile-stack">
            {deleteStatus?.status === 'pending' && (
              <div className="profile-notice profile-notice-pending" role="status">
                <div className="profile-notice-body">
                  <strong>⏳ Pengajuan Hapus Akun Sedang Ditinjau</strong>
                  <p>
                    Permintaan penghapusan akun Anda
                    {deleteStatus.created_at
                      ? ` (${formatFullDate(deleteStatus.created_at)})`
                      : ''}{' '}
                    sedang ditinjau oleh tim Admin. Kami akan memprosesnya dalam 1x24 jam.
                  </p>
                </div>
              </div>
            )}

            {deleteStatus?.status === 'rejected' && !deleteStatus.user_notified && (
              <div className="profile-notice profile-notice-rejected" role="alert">
                <div className="profile-notice-body">
                  <strong>Permintaan Hapus Akun Ditolak</strong>
                  <p>
                    Pengajuan penghapusan akun Anda ditolak oleh Admin
                    {deleteStatus.processed_at
                      ? ` pada ${formatFullDate(deleteStatus.processed_at)}`
                      : ''}
                    .
                  </p>
                  {deleteStatus.admin_note && (
                    <div className="profile-notice-note">
                      <strong>Catatan Admin:</strong> {deleteStatus.admin_note}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className="profile-btn profile-btn-sm profile-btn-danger-outline"
                  onClick={handleDismissDeleteNotice}
                  disabled={dismissingDeleteNotice}
                >
                  {dismissingDeleteNotice ? 'Menutup...' : 'Mengerti / Tutup'}
                </button>
              </div>
            )}

            {/* 1. Foto Profil & Identitas Utama */}
            <section className="profile-card">
              <div className="profile-identity">
                <div className="profile-avatar-wrap">
                  <div className="profile-avatar">
                    {displayedAvatar ? (
                      <img src={displayedAvatar} alt={`Foto profil ${profile.fullName || 'pengguna'}`} />
                    ) : (
                      <span className="profile-avatar-initials" aria-hidden="true">
                        {getInitials(profile.fullName, profile.email)}
                      </span>
                    )}
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="profile-file-input"
                    onChange={handleFileChange}
                  />

                  <button
                    type="button"
                    className="profile-btn profile-btn-ghost profile-btn-sm"
                    onClick={handlePickPhoto}
                    disabled={avatarUploading}
                  >
                    {avatarUploading ? 'Mengunggah...' : 'Ganti Foto'}
                  </button>

                  <span className="profile-photo-hint">JPG, PNG, WEBP · Maks 2MB</span>
                </div>

                <div className="profile-identity-fields">
                  <ProfileNameForm
                    key={`${profile.id}:${profile.fullName || ''}`}
                    initialName={profile.fullName || ''}
                    onSaved={updateProfile}
                  />

                  <div className="profile-readonly-group">
                    <label className="profile-label" htmlFor="profile-email">
                      Alamat Email
                    </label>
                    <input
                      id="profile-email"
                      type="email"
                      className="profile-input profile-input-readonly"
                      value={profile.email || ''}
                      readOnly
                    />
                    <p className="profile-joined">
                      {joinedLabel ? `Bergabung sejak ${joinedLabel}` : 'Akun terdaftar Jepret.in'}
                    </p>
                  </div>
                </div>
              </div>

              {avatarFeedback && (
                <p
                  role={avatarFeedback.type === 'error' ? 'alert' : 'status'}
                  className={`profile-feedback ${
                    avatarFeedback.type === 'error' ? 'is-error' : 'is-success'
                  }`}
                >
                  {avatarFeedback.text}
                </p>
              )}
            </section>

            {/* 2. Badge Status Akun & Kuota */}
            <section className="profile-card">
              <div className="profile-section-head">
                <div>
                  <h2>Status Akun &amp; Kuota</h2>
                  <p className="profile-muted">
                    Ringkasan keanggotaan dan akses fitur photobooth kamu.
                  </p>
                </div>

                <span
                  className={`profile-status-badge ${
                    profile.isPremium ? 'is-premium' : 'is-free'
                  }`}
                >
                  {profile.isPremium ? '👑 Premium Aktif' : 'Akun Free'}
                </span>
              </div>

              <div className="profile-plan-box">
                {profile.isPremium ? (
                  <>
                    <div className="profile-plan-info">
                      <strong>Masa Aktif Premium (30 Hari)</strong>
                      <p>
                        {premiumEndLabel
                          ? `Berakhir pada ${premiumEndLabel}.`
                          : 'Akses penuh ke semua template & filter wajah aktif.'}{' '}
                        Room Duet / LDR tidak terbatas.
                      </p>
                    </div>

                    <button
                      type="button"
                      className="profile-btn"
                      onClick={handleUpgradeOrRenew}
                      disabled={paying}
                    >
                      {paying ? 'Memproses...' : 'Perpanjang Premium'}
                    </button>
                  </>
                ) : (
                  <>
                    <div className="profile-plan-info">
                      <strong>
                        Sisa percobaan Duet/LDR: {remainingTrial}/{DUET_TRIAL_TOTAL}
                      </strong>
                      <p>
                        Upgrade ke Premium untuk akses semua template bermotif, filter wajah, dan
                        buat room Duet/LDR tanpa batas selama 30 hari.
                      </p>
                    </div>

                    <button
                      type="button"
                      className="profile-btn"
                      onClick={handleUpgradeOrRenew}
                      disabled={paying}
                    >
                      {paying ? 'Memproses...' : 'Upgrade ke Premium'}
                    </button>
                  </>
                )}
              </div>

              {planFeedback && (
                <p
                  role={planFeedback.type === 'error' ? 'alert' : 'status'}
                  className={`profile-feedback ${
                    planFeedback.type === 'error' ? 'is-error' : 'is-success'
                  }`}
                >
                  {planFeedback.text}
                </p>
              )}
            </section>

            {/* 3. Tema Tampilan Website */}
            <section className="profile-card">
              <div className="profile-section-head">
                <div>
                  <h2>Tema Tampilan Website</h2>
                  <p className="profile-muted">
                    Pilih palet warna favoritmu. Perubahan langsung diterapkan ke seluruh halaman.
                  </p>
                </div>
              </div>

              <div className="profile-theme-grid" role="radiogroup" aria-label="Preset tema website">
                {THEME_PRESETS.map((preset) => {
                  const selected = activeTheme === preset.id

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`profile-theme-card ${selected ? 'is-active' : ''}`}
                      onClick={() => handleSelectTheme(preset.id)}
                    >
                      <span
                        className="profile-theme-swatch"
                        style={{
                          background: `linear-gradient(135deg, ${preset.bg} 48%, ${preset.accent} 52%)`,
                          borderColor: preset.border,
                        }}
                        aria-hidden="true"
                      >
                        {selected && <span className="profile-theme-check">✓</span>}
                      </span>

                      <span className="profile-theme-meta">
                        <strong>{preset.name}</strong>
                        <small>{preset.tag}</small>
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>

            {/* 4. Keamanan Akun */}
            <section className="profile-card">
              <div className="profile-section-head">
                <div>
                  <h2>Keamanan Akun</h2>
                  <p className="profile-muted">
                    Atur ulang kata sandi melalui tautan verifikasi yang dikirim ke email akunmu.
                  </p>
                </div>

                <button
                  type="button"
                  className="profile-btn profile-btn-ghost"
                  onClick={handleResetPassword}
                  disabled={resetSending}
                >
                  {resetSending ? 'Mengirim...' : 'Ganti Kata Sandi'}
                </button>
              </div>

              {resetFeedback && (
                <p
                  role={resetFeedback.type === 'error' ? 'alert' : 'status'}
                  className={`profile-feedback ${
                    resetFeedback.type === 'error' ? 'is-error' : 'is-success'
                  }`}
                >
                  {resetFeedback.text}
                </p>
              )}

              {recoveryTokens && (
                <form className="profile-recovery-form" onSubmit={handleUpdateRecoveredPassword}>
                  <label className="profile-label" htmlFor="profile-new-password">
                    Atur Kata Sandi Baru
                  </label>
                  <div className="profile-name-row">
                    <input
                      id="profile-new-password"
                      type="password"
                      className="profile-input"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      placeholder="Minimal 8 karakter"
                      minLength={8}
                      maxLength={72}
                      required
                    />
                    <button type="submit" className="profile-btn" disabled={updatingPassword}>
                      {updatingPassword ? 'Menyimpan...' : 'Simpan Kata Sandi'}
                    </button>
                  </div>
                </form>
              )}

              {passwordUpdateFeedback && (
                <p
                  role={passwordUpdateFeedback.type === 'error' ? 'alert' : 'status'}
                  className={`profile-feedback ${
                    passwordUpdateFeedback.type === 'error' ? 'is-error' : 'is-success'
                  }`}
                >
                  {passwordUpdateFeedback.text}
                </p>
              )}
            </section>

            {/* 4. Pintasan Cepat */}
            <section className="profile-card">
              <h2>Pintasan Cepat</h2>
              <div className="profile-shortcuts">
                <a href="/event-saya" className="profile-shortcut-card">
                  <span className="profile-shortcut-icon" aria-hidden="true">
                    ✿
                  </span>
                  <div>
                    <strong>Event Saya</strong>
                    <small>Pantau permintaan &amp; status custom event</small>
                  </div>
                  <span className="profile-shortcut-arrow" aria-hidden="true">
                    →
                  </span>
                </a>

                <a href="/riwayat-transaksi" className="profile-shortcut-card">
                  <span className="profile-shortcut-icon" aria-hidden="true">
                    ✦
                  </span>
                  <div>
                    <strong>Riwayat Transaksi</strong>
                    <small>Lihat pembayaran Premium dan event</small>
                  </div>
                  <span className="profile-shortcut-arrow" aria-hidden="true">
                    →
                  </span>
                </a>
              </div>
            </section>

            {/* 6. Zona Berbahaya (Permintaan Hapus Akun) */}
            <section className="profile-card profile-danger-card">
              <div className="profile-section-head">
                <div>
                  <h2>Zona Berbahaya</h2>
                  <p className="profile-muted">
                    {deleteStatus?.status === 'pending'
                      ? 'Pengajuan penghapusan akun Anda sedang dalam antrean peninjauan Admin.'
                      : 'Ingin menghapus akun dan seluruh data pribadi Anda? Ajukan permintaan ke tim admin Jepret.in untuk diproses secara manual.'}
                  </p>
                </div>

                <button
                  type="button"
                  className="profile-btn profile-btn-danger-outline"
                  disabled={deleteStatus?.status === 'pending'}
                  onClick={() => setDeleteModalOpen(true)}
                >
                  {deleteStatus?.status === 'pending'
                    ? 'Menunggu Tinjauan Admin'
                    : 'Ajukan Hapus Akun'}
                </button>
              </div>
            </section>
          </div>
        )}
      </div>

      {deleteModalOpen && (
        <DeleteAccountModal
          onClose={() => setDeleteModalOpen(false)}
          onSubmitted={(created) => {
            if (created) {
              setDeleteStatus({
                id: created.id,
                status: 'pending',
                reason: null,
                admin_note: null,
                created_at: created.created_at,
                processed_at: null,
                user_notified: false,
              })
            }
          }}
        />
      )}

      <Footer />

      <style>{PROFILE_CSS}</style>
    </main>
  )
}

const PROFILE_CSS = `
.profile-page {
  --profile-pink: var(--theme-accent, #e8799b);
  --profile-pink-dark: var(--theme-accent-dark, #d95f81);
  --profile-ink: var(--theme-text, #49313c);
  --profile-muted: var(--theme-muted, #8c727e);
  --profile-soft: var(--theme-accent-soft, #fff0f5);
  --profile-line: var(--theme-border, #f3dfe7);
  --profile-danger: #c73c57;
  --profile-danger-soft: #fff2f4;
  max-width: 840px;
  margin: 0 auto;
  padding: 44px 20px 84px;
  color: var(--profile-ink);
}

.profile-page * {
  box-sizing: border-box;
}

.profile-header {
  text-align: center;
  margin-bottom: 28px;
}

.profile-eyebrow {
  display: inline-block;
  padding: 5px 14px;
  border-radius: 999px;
  background: var(--profile-soft);
  border: 1px solid var(--profile-line);
  color: var(--profile-pink-dark);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.16em;
}

.profile-header h1 {
  margin: 12px 0 8px;
  font-family: var(--serif, 'Playfair Display', Georgia, serif);
  font-size: clamp(32px, 5vw, 44px);
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.8px;
  color: #3e2c34;
}

.profile-header h1 span {
  color: var(--profile-pink);
  font-style: italic;
}

.profile-subtitle {
  margin: 0 auto;
  max-width: 520px;
  color: var(--profile-muted);
  font-size: 14px;
  line-height: 1.7;
}

.profile-stack {
  display: grid;
  gap: 18px;
}

.profile-card {
  background: #ffffff;
  border: 1px solid var(--profile-line);
  border-radius: 24px;
  padding: 28px;
  box-shadow: 0 12px 32px rgba(237, 130, 157, 0.08);
}

.profile-card h2 {
  margin: 0 0 6px;
  font-family: var(--serif, 'Playfair Display', Georgia, serif);
  font-size: 21px;
  font-weight: 600;
  color: #3e2c34;
}

.profile-muted {
  margin: 0;
  color: var(--profile-muted);
  font-size: 13.5px;
  line-height: 1.65;
}

.profile-empty {
  text-align: center;
  padding: 36px 24px;
}

.profile-empty p {
  margin: 8px auto 22px;
  max-width: 440px;
  color: var(--profile-muted);
}

.profile-empty-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
}

.profile-identity {
  display: flex;
  align-items: flex-start;
  gap: 28px;
}

.profile-avatar-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  width: 140px;
}

.profile-avatar {
  width: 96px;
  height: 96px;
  border-radius: 50%;
  overflow: hidden;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #ffe2ec, #f7bfd1);
  border: 3px solid #ffffff;
  box-shadow: 0 0 0 2px var(--profile-line), 0 10px 24px rgba(237, 130, 157, 0.22);
}

.profile-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.profile-avatar-initials {
  font-family: var(--serif, 'Playfair Display', Georgia, serif);
  font-size: 32px;
  font-weight: 700;
  color: #a64667;
  letter-spacing: 0.5px;
}

.profile-file-input {
  display: none;
}

.profile-photo-hint {
  font-size: 11px;
  color: var(--profile-muted);
  text-align: center;
}

.profile-identity-fields {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 18px;
}

.profile-form,
.profile-readonly-group {
  display: grid;
  gap: 8px;
}

.profile-label {
  font-size: 12.5px;
  font-weight: 700;
  color: #5b444d;
}

.profile-name-row {
  display: flex;
  gap: 10px;
  align-items: center;
}

.profile-input,
.profile-textarea {
  width: 100%;
  min-height: 44px;
  padding: 10px 14px;
  border: 1px solid var(--profile-line);
  border-radius: 14px;
  background: #fffbfc;
  color: var(--profile-ink);
  font-size: 14px;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.profile-textarea {
  min-height: 86px;
  resize: vertical;
}

.profile-input:focus,
.profile-textarea:focus {
  outline: none;
  border-color: var(--profile-pink);
  box-shadow: 0 0 0 3px rgba(237, 130, 157, 0.18);
}

.profile-input-readonly {
  background: #fff6f9;
  color: #7c6670;
  cursor: default;
}

.profile-joined {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--profile-muted);
}

.profile-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 22px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: var(--profile-pink);
  color: #ffffff;
  font-size: 13.5px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 8px 18px rgba(237, 130, 157, 0.26);
  transition: background 0.2s ease, transform 0.15s ease, border-color 0.2s ease;
}

.profile-btn:hover:not(:disabled) {
  background: var(--profile-pink-dark);
  transform: translateY(-1px);
}

.profile-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
  box-shadow: none;
}

.profile-btn-sm {
  min-height: 38px;
  padding: 0 16px;
  font-size: 12.5px;
}

.profile-btn-ghost {
  background: #ffffff;
  color: var(--profile-pink-dark);
  border-color: var(--profile-line);
  box-shadow: none;
}

.profile-btn-ghost:hover:not(:disabled) {
  background: var(--profile-soft);
  border-color: var(--profile-pink);
}

.profile-btn-danger-outline {
  background: #ffffff;
  color: var(--profile-danger);
  border-color: #f1bcc6;
  box-shadow: none;
}

.profile-btn-danger-outline:hover:not(:disabled) {
  background: var(--profile-danger-soft);
  border-color: var(--profile-danger);
}

.profile-btn-danger {
  background: var(--profile-danger);
  color: #ffffff;
  box-shadow: 0 8px 18px rgba(199, 60, 87, 0.22);
}

.profile-btn-danger:hover:not(:disabled) {
  background: #a82e46;
}

.profile-feedback {
  margin: 12px 0 0;
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 13px;
  line-height: 1.5;
}

.profile-feedback.is-success {
  background: #edf9f1;
  border: 1px solid #bfe6cb;
  color: #1f6b3a;
}

.profile-feedback.is-error {
  background: #fdecef;
  border: 1px solid #f5c2cb;
  color: #a62b44;
}

.profile-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.profile-status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 700;
  white-space: nowrap;
}

.profile-status-badge.is-premium {
  background: linear-gradient(135deg, #fff1c9, #ffe2a3);
  border: 1px solid #f2ce78;
  color: #7d4e00;
}

.profile-status-badge.is-free {
  background: var(--profile-soft);
  border: 1px solid var(--profile-line);
  color: var(--profile-pink-dark);
}

.profile-plan-box {
  margin-top: 18px;
  padding: 18px 20px;
  border-radius: 18px;
  background: #fff8fa;
  border: 1px solid #f6dce5;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
}

.profile-plan-info strong {
  display: block;
  margin-bottom: 4px;
  font-size: 15px;
  color: #3e2c34;
}

.profile-plan-info p {
  margin: 0;
  color: var(--profile-muted);
  font-size: 13px;
  line-height: 1.6;
}

.profile-recovery-form {
  margin-top: 18px;
  padding-top: 18px;
  border-top: 1px solid #f7e4eb;
  display: grid;
  gap: 8px;
}

.profile-shortcuts {
  margin-top: 14px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.profile-shortcut-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
  border: 1px solid var(--profile-line);
  border-radius: 18px;
  background: #fff9fb;
  transition: background 0.2s ease, border-color 0.2s ease, transform 0.15s ease;
}

.profile-shortcut-card:hover {
  background: var(--profile-soft);
  border-color: var(--profile-pink);
  transform: translateY(-2px);
}

.profile-shortcut-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid var(--profile-line);
  color: var(--profile-pink-dark);
  font-size: 17px;
  flex-shrink: 0;
}

.profile-shortcut-card strong {
  display: block;
  font-size: 14.5px;
  color: #3e2c34;
}

.profile-shortcut-card small {
  display: block;
  color: var(--profile-muted);
  font-size: 12px;
  line-height: 1.4;
}

.profile-shortcut-arrow {
  margin-left: auto;
  color: var(--profile-pink-dark);
  font-weight: 700;
}

.profile-danger-card {
  border-color: #f3c4ce;
  background: linear-gradient(180deg, #ffffff 0%, #fff8f9 100%);
}

.profile-danger-card h2 {
  color: #9e2d43;
}

/* Banner status permintaan hapus akun */
.profile-notice {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 20px;
  border-radius: 20px;
  border: 1px solid;
}

.profile-notice-pending {
  background: #fffbeb;
  border-color: #f5d88a;
  color: #6e4e08;
}

.profile-notice-rejected {
  background: #fff2f4;
  border-color: #f3bcc7;
  color: #7e2236;
}

.profile-notice-body {
  display: grid;
  gap: 6px;
}

.profile-notice-body strong {
  font-size: 14.5px;
}

.profile-notice-body p {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.6;
}

.profile-notice-note {
  margin-top: 4px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid #f5ccd4;
  font-size: 13px;
  line-height: 1.55;
}

[data-theme="dark"] .profile-notice-pending {
  background: #2f2818;
  border-color: #6e5926;
  color: #fbe5a6;
}

[data-theme="dark"] .profile-notice-rejected {
  background: #331d23;
  border-color: #783a48;
  color: #ffd5de;
}

[data-theme="dark"] .profile-notice-note {
  background: rgba(0, 0, 0, 0.24);
  border-color: #783a48;
}

/* Pemilih Preset Tema Website (.profile-theme-*) */
.profile-theme-grid {
  margin-top: 18px;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
}

.profile-theme-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 14px 10px;
  border: 1.5px solid var(--profile-line);
  border-radius: 18px;
  background: var(--theme-bg, #fff9fb);
  color: var(--profile-ink);
  text-align: center;
  cursor: pointer;
  transition: border-color 0.2s ease, background 0.2s ease, transform 0.15s ease, box-shadow 0.2s ease;
}

.profile-theme-card:hover {
  border-color: var(--profile-pink);
  transform: translateY(-2px);
}

.profile-theme-card.is-active {
  border-color: var(--profile-pink);
  background: var(--profile-soft);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--profile-pink) 18%, transparent);
}

.profile-theme-swatch {
  position: relative;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 999px;
  border: 2px solid;
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.1);
}

.profile-theme-check {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.92);
  color: #2b1d24;
  font-size: 12px;
  font-weight: 800;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.18);
}

.profile-theme-meta {
  display: grid;
  gap: 2px;
}

.profile-theme-meta strong {
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.25;
}

.profile-theme-meta small {
  font-size: 11px;
  color: var(--profile-muted);
}

@media (max-width: 720px) {
  .profile-theme-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .profile-notice {
    flex-direction: column;
    align-items: stretch;
  }
}

/* Modal konfirmasi hapus akun */
.profile-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: grid;
  place-items: center;
  padding: 18px;
  background: rgba(54, 35, 43, 0.58);
  backdrop-filter: blur(6px);
}

.profile-modal {
  width: 100%;
  max-width: 460px;
  padding: 26px;
  border: 1px solid #f3c4ce;
  border-radius: 24px;
  background: #ffffff;
  box-shadow: 0 24px 60px rgba(33, 18, 28, 0.32);
}

.profile-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.profile-danger-pill {
  padding: 5px 12px;
  border-radius: 999px;
  background: var(--profile-danger-soft);
  color: var(--profile-danger);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
}

.profile-modal-close {
  width: 38px;
  height: 38px;
  border: 1px solid var(--profile-line);
  border-radius: 50%;
  background: #ffffff;
  color: #795967;
  font-size: 18px;
  display: grid;
  place-items: center;
  cursor: pointer;
}

.profile-modal-close:hover {
  background: var(--profile-soft);
}

.profile-modal h3 {
  margin: 0 0 8px;
  font-family: var(--serif, 'Playfair Display', Georgia, serif);
  font-size: 24px;
  color: #3e2c34;
}

.profile-modal-desc {
  margin: 0 0 16px;
  color: var(--profile-muted);
  font-size: 13.5px;
  line-height: 1.65;
}

.profile-modal-form,
.profile-modal-result {
  display: grid;
  gap: 14px;
}

.profile-field {
  display: grid;
  gap: 6px;
}

.profile-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 4px;
}

@media (max-width: 720px) {
  .profile-page {
    padding: 28px 16px 64px;
  }

  .profile-card {
    padding: 22px 18px;
    border-radius: 20px;
  }

  .profile-identity {
    flex-direction: column;
    align-items: center;
  }

  .profile-avatar-wrap {
    width: 100%;
  }

  .profile-identity-fields {
    width: 100%;
  }

  .profile-name-row,
  .profile-section-head,
  .profile-plan-box,
  .profile-modal-actions {
    flex-direction: column;
    align-items: stretch;
  }

  .profile-status-badge {
    align-self: flex-start;
  }

  .profile-shortcuts {
    grid-template-columns: 1fr;
  }

  .profile-btn {
    width: 100%;
  }

  .profile-btn-sm {
    width: auto;
    min-height: 44px;
    padding: 0 20px;
  }
}
`