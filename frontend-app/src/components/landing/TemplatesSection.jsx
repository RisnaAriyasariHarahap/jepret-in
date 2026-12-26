import { useEffect, useState } from 'react'
import { getSession } from '../../api.js'
import { useAuth } from '../../context/AuthContext.jsx'
import TemplatePreview from './TemplatePreview.jsx'

async function getSupabaseClient() {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY
  const accessToken = getSession()?.accessToken

  if (!url || !key) return null

  const { createClient } = await import('@supabase/supabase-js')

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
  })
}

function normalizeKey(value) {
  return String(value || '').trim().toLowerCase()
}

export default function TemplatesSection({
  templates,
  selectedIndex,
  onSelect,
  activeTemplate,
  onStart,
}) {
  const { profile, isLoggedIn, openAuth } = useAuth()
  const [selectedCategory, setSelectedCategory] = useState('Semua')
  const [favoriteIdsByUser, setFavoriteIdsByUser] = useState({})
  const [resolvedIdsBySlug, setResolvedIdsBySlug] = useState({})
  const [togglingId, setTogglingId] = useState('')
  const [favError, setFavError] = useState('')
  const favoriteIds = profile?.id ? favoriteIdsByUser[profile.id] || new Set() : new Set()
  const hasMissingTemplateId = templates.some((template) => !template.id)

  function getResolvedTemplateId(template) {
    if (template.id) return String(template.id)

    const slugKey = normalizeKey(template.className || template.slug)
    const nameKey = normalizeKey(template.name)

    return resolvedIdsBySlug[slugKey] || resolvedIdsBySlug[nameKey] || ''
  }

  // Sinkronkan UUID template dari Supabase jika prop templates belum memiliki id
  useEffect(() => {
    if (!hasMissingTemplateId) return undefined

    let cancelled = false

    async function resolveMissingIds() {
      try {
        const client = await getSupabaseClient()
        if (!client) return

        const { data, error } = await client
          .from('templates')
          .select('id, slug, name')
          .eq('is_active', true)

        if (cancelled || error || !Array.isArray(data)) return

        const nextMap = {}

        for (const row of data) {
          const slugKey = normalizeKey(row.slug)
          const nameKey = normalizeKey(row.name)

          if (slugKey) nextMap[slugKey] = String(row.id)
          if (nameKey) nextMap[nameKey] = String(row.id)
        }

        setResolvedIdsBySlug((prev) => ({ ...prev, ...nextMap }))
      } catch {
        // Abaikan jika Supabase belum dapat dihubungi
      }
    }

    resolveMissingIds()

    return () => {
      cancelled = true
    }
  }, [hasMissingTemplateId, isLoggedIn])

  // Muat daftar template favorit user dari Supabase saat login
  useEffect(() => {
    if (!isLoggedIn || !profile?.id) return undefined

    let cancelled = false

    async function loadFavorites() {
      try {
        const accessToken = getSession()?.accessToken
        const client = accessToken ? await getSupabaseClient() : null
        if (!client) {
          throw new Error('Konfigurasi Supabase frontend belum lengkap.')
        }

        const { data, error } = await client
          .from('template_favorites')
          .select('template_id')
          .eq('user_id', profile.id)

        if (error) throw error

        if (!cancelled && Array.isArray(data)) {
          setFavoriteIdsByUser((current) => ({
            ...current,
            [profile.id]: new Set(data.map((row) => String(row.template_id))),
          }))
        }
      } catch (error) {
        if (!cancelled) {
          setFavError(error.message || 'Gagal memuat template favorit.')
        }
      }
    }

    loadFavorites()

    return () => {
      cancelled = true
    }
  }, [isLoggedIn, profile?.id])

  const effectiveFavorites = isLoggedIn ? favoriteIds : new Set()

  const categories = [
    'Semua',
    'Favorit',
    ...new Set(templates.map((template) => template.category)),
  ]

  const visibleTemplates = templates
    .map((template, index) => ({ ...template, index }))
    .filter((template) => {
      const key = getResolvedTemplateId(template) || String(template.className)

      if (selectedCategory === 'Semua') return true
      if (selectedCategory === 'Favorit') return effectiveFavorites.has(key)

      return template.category === selectedCategory
    })

  function handleCategorySelect(category) {
    if (category === 'Favorit' && !isLoggedIn) {
      openAuth('login')
      return
    }

    setSelectedCategory(category)
  }

  async function handleToggleFavorite(event, template) {
    event.stopPropagation()
    setFavError('')

    if (!isLoggedIn || !profile?.id) {
      openAuth('login')
      return
    }

    const accessToken = getSession()?.accessToken
    const client = accessToken ? await getSupabaseClient() : null
    if (!client) {
      setFavError('Konfigurasi Supabase frontend belum lengkap.')
      return
    }

    let resolvedId = getResolvedTemplateId(template)

    // Jika UUID masih belum tersedia di state, cari langsung ke tabel templates lewat slug/name
    if (!resolvedId) {
      const slug = String(template.className || template.slug || '').trim()
      let found = null

      if (slug) {
        const { data } = await client
          .from('templates')
          .select('id, slug, name')
          .ilike('slug', slug)
          .limit(1)
          .maybeSingle()

        found = data
      }

      if (!found && template.name) {
        const { data } = await client
          .from('templates')
          .select('id, slug, name')
          .ilike('name', template.name)
          .limit(1)
          .maybeSingle()

        found = data
      }

      if (found?.id) {
        resolvedId = String(found.id)
        const slugKey = normalizeKey(found.slug || slug)
        const nameKey = normalizeKey(found.name || template.name)

        setResolvedIdsBySlug((prev) => ({
          ...prev,
          ...(slugKey ? { [slugKey]: resolvedId } : {}),
          ...(nameKey ? { [nameKey]: resolvedId } : {}),
        }))
      }
    }

    if (!resolvedId) {
      setFavError('Template belum ditemukan di database untuk disimpan ke favorit.')
      return
    }

    const alreadyFavorite = favoriteIds.has(resolvedId)

    // Pembaruan optimistis di UI
    setFavoriteIdsByUser((current) => {
      const next = new Set(current[profile.id] || [])
      if (alreadyFavorite) next.delete(resolvedId)
      else next.add(resolvedId)
      return { ...current, [profile.id]: next }
    })
    setTogglingId(resolvedId)

    try {
      if (alreadyFavorite) {
        const { error } = await client
          .from('template_favorites')
          .delete()
          .eq('user_id', profile.id)
          .eq('template_id', resolvedId)

        if (error) throw error
      } else {
        const { error } = await client
          .from('template_favorites')
          .insert({ user_id: profile.id, template_id: resolvedId })

        if (error && error.code !== '23505') throw error
      }
    } catch (err) {
      // Kembalikan state jika gagal
      setFavoriteIdsByUser((current) => {
        const next = new Set(current[profile.id] || [])
        if (alreadyFavorite) next.add(resolvedId)
        else next.delete(resolvedId)
        return { ...current, [profile.id]: next }
      })
      setFavError(err.message || 'Gagal memperbarui template favorit.')
    } finally {
      setTogglingId('')
    }
  }

  return (
    <section className="templates-section" id="templates">
      <div className="template-heading">
        <div>
          <span className="section-label">FIND YOUR FAVORITE</span>
          <h2>
            Jelajahi <span>Template</span>
          </h2>
          <p>Pilih template favoritmu dan mulai abadikan momenmu!</p>
        </div>

        <div className="template-decoration">♡ ✧ ♡</div>
      </div>

      <div className="template-categories">
        {categories.map((category) => (
          <button
            key={category}
            type="button"
            className={`category-chip ${selectedCategory === category ? 'active' : ''}`}
            onClick={() => handleCategorySelect(category)}
          >
            {category === 'Favorit' ? `♥ Favorit (${effectiveFavorites.size})` : category}
          </button>
        ))}
      </div>

      {favError && (
        <p className="tpl-ext-fav-error" role="alert">
          {favError}
        </p>
      )}

      {visibleTemplates.length === 0 ? (
        <div className="tpl-ext-empty">
          <p>
            {selectedCategory === 'Favorit'
              ? isLoggedIn
                ? 'Belum ada template favorit. Klik ikon hati ♡ di sudut kanan atas kartu template untuk menyimpannya.'
                : 'Masuk terlebih dahulu untuk menyimpan dan melihat template favoritmu.'
              : 'Belum ada template pada kategori ini.'}
          </p>
        </div>
      ) : (
        <div className="template-grid">
          {visibleTemplates.map((template) => {
            const templateKey = getResolvedTemplateId(template) || String(template.className)
            const isFavorited = effectiveFavorites.has(templateKey)

            return (
              <div
                key={template.id || template.className}
                role="button"
                tabIndex={0}
                className={`template-card ${template.className} ${
                  selectedIndex === template.index ? 'selected' : ''
                }`}
                onClick={() => onSelect(template.index)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelect(template.index)
                  }
                }}
              >
                <div
                  className="template-art"
                  style={template.config ? { background: template.background } : undefined}
                >
                  <span className="template-tag">{template.tag}</span>

                  {template.isPremium && (
                    <span className="template-premium-badge tpl-ext-premium-shifted">
                      {template.locked ? '🔒' : '👑'} PREMIUM
                    </span>
                  )}

                  <button
                    type="button"
                    className={`tpl-ext-fav-btn ${isFavorited ? 'is-favorited' : ''}`}
                    aria-label={
                      isFavorited
                        ? `Hapus ${template.name} dari favorit`
                        : `Simpan ${template.name} ke favorit`
                    }
                    aria-pressed={isFavorited}
                    disabled={togglingId === templateKey}
                    onClick={(event) => handleToggleFavorite(event, template)}
                    title={isFavorited ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                  >
                    {isFavorited ? '♥' : '♡'}
                  </button>

                  {template.config ? (
                    <TemplatePreview template={template} />
                  ) : (
                    <div className="mini-strip">
                      <div>♡</div>
                      <div>✿</div>
                      <div>✧</div>
                      <div className="mini-strip-label">JEPRET.IN</div>
                    </div>
                  )}

                  <span className="art-sparkle">✧</span>
                </div>

                <div className="template-info">
                  <h3>{template.name}</h3>
                  <p>{template.description}</p>

                  <span className="template-select">
                    {selectedIndex === template.index
                      ? '✓ Template dipilih'
                      : 'Pilih template ♡'}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="template-cta">
        <div className="template-cta-copy">
          <div className="selected-indicator">♡</div>
          <div>
            <strong>{activeTemplate.name}</strong>
            <p>
              {activeTemplate.locked
                ? 'Template ini khusus pengguna Premium.'
                : 'Template pilihanmu siap digunakan.'}
            </p>
          </div>
        </div>

        <button className="primary-button" onClick={onStart}>
          {activeTemplate.locked ? '🔒 Buka dengan Premium' : 'Mulai Foto →'}
        </button>
      </div>

      <style>{TEMPLATE_FAVORITE_CSS}</style>
    </section>
  )
}

const TEMPLATE_FAVORITE_CSS = `
.template-card {
  cursor: pointer;
}

.tpl-ext-fav-btn {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 3;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.85);
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.88);
  color: #a96d83;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(73, 53, 61, 0.14);
  transition: transform 0.15s ease, background 0.15s ease, color 0.15s ease;
}

.tpl-ext-fav-btn:hover:not(:disabled) {
  transform: scale(1.08);
  background: #ffffff;
  color: #d95f81;
}

.tpl-ext-fav-btn.is-favorited {
  background: #fff0f5;
  border-color: #f3c2d2;
  color: #d95f81;
}

.tpl-ext-fav-btn:disabled {
  opacity: 0.65;
  cursor: wait;
}

.template-art .template-premium-badge.tpl-ext-premium-shifted {
  right: 52px;
}

.tpl-ext-fav-error {
  margin: 0 auto 16px;
  max-width: 520px;
  padding: 10px 14px;
  border-radius: 12px;
  background: #fdecef;
  border: 1px solid #f5c2cb;
  color: #a62b44;
  font-size: 13px;
  text-align: center;
}

.tpl-ext-empty {
  margin: 18px auto 26px;
  max-width: 520px;
  padding: 26px 20px;
  border: 1px dashed #e6c6d2;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.72);
  text-align: center;
  color: #8a7480;
  font-size: 14px;
  line-height: 1.65;
}

@media (max-width: 768px) {
  .tpl-ext-fav-btn {
    top: 8px;
    right: 8px;
    width: 32px;
    height: 32px;
    font-size: 15px;
  }

  .template-art .template-premium-badge.tpl-ext-premium-shifted {
    right: 44px;
  }
}
`