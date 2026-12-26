import { useEffect, useState } from 'react'
import './App.css'
import { apiFetch, getSession } from './api.js'
import { useAuth } from './context/AuthContext.jsx'
import { defaultTemplates } from './data/templates.js'
import { usePhotobooth } from './hooks/usePhotobooth.js'
import Navbar from './components/landing/Navbar.jsx'
import Hero from './components/landing/Hero.jsx'
import HowItWorks from './components/landing/HowItWorks.jsx'
import TemplatesSection from './components/landing/TemplatesSection.jsx'
import Showcase from './components/landing/Showcase.jsx'
import CustomEventCta from './components/landing/CustomEventCta.jsx'
import Pricing from './components/landing/Pricing.jsx'
import Footer from './components/landing/Footer.jsx'
import CameraModal from './components/CameraModal.jsx'

function normalizeKey(value) {
  return String(value || '').trim().toLowerCase()
}

function mapSupabaseTemplateRow(row, hasPremiumAccess) {
  const isPremium = Boolean(row.is_premium)

  return {
    id: row.id,
    name: row.name,
    className: row.slug,
    category: row.category,
    description: row.description,
    background: row.background,
    accent: row.accent,
    decoration: row.decoration,
    tag: row.tag,
    imageUrl: row.image_url,
    isPremium,
    locked: isPremium && !hasPremiumAccess,
    isEvent: Boolean(row.owner_id),
    activeUntil: row.active_until ?? null,
    config: row.config ?? null,
  }
}

function mergeTemplatesWithIds(incomingTemplates, fallbackList = defaultTemplates) {
  const bySlug = new Map()
  const byName = new Map()

  for (const item of incomingTemplates) {
    if (!item?.id) continue

    const slugKey = normalizeKey(item.className || item.slug)
    const nameKey = normalizeKey(item.name)

    if (slugKey) bySlug.set(slugKey, item)
    if (nameKey) byName.set(nameKey, item)
  }

  // Jika data dari API/DB sudah lengkap, pastikan setiap item memiliki id dan className valid
  const normalizedIncoming = incomingTemplates.map((item) => {
    const slugKey = normalizeKey(item.className || item.slug)
    const nameKey = normalizeKey(item.name)
    const matched = bySlug.get(slugKey) || byName.get(nameKey)

    return {
      ...item,
      id: item.id || matched?.id || null,
      className: item.className || item.slug || matched?.className || '',
    }
  })

  if (normalizedIncoming.length > 0 && normalizedIncoming.every((item) => Boolean(item.id))) {
    return normalizedIncoming
  }

  // Cocokkan template lokal (defaultTemplates) dengan UUID asli dari database via slug/className
  return fallbackList.map((localItem) => {
    const slugKey = normalizeKey(localItem.className)
    const nameKey = normalizeKey(localItem.name)
    const matched = bySlug.get(slugKey) || byName.get(nameKey)

    return matched ? { ...localItem, ...matched, id: matched.id } : localItem
  })
}

async function fetchTemplatesFromSupabase(profile) {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY

  if (!url || !key) return []

  const accessToken = getSession()?.accessToken
  const { createClient } = await import('@supabase/supabase-js')

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
  })

  const hasPremiumAccess = Boolean(profile?.isPremium || profile?.role === 'admin')
  const nowIso = new Date().toISOString()

  const { data: publicRows, error } = await client
    .from('templates')
    .select(
      'id, name, slug, category, description, background, accent, decoration, tag, image_url, is_premium, is_active, owner_id, active_from, active_until, config'
    )
    .eq('is_active', true)
    .is('owner_id', null)
    .order('is_premium', { ascending: true })
    .order('created_at', { ascending: true })

  if (error || !Array.isArray(publicRows)) return []

  let eventRows = []

  if (profile?.id && accessToken) {
    const { data: ownedRows } = await client
      .from('templates')
      .select(
        'id, name, slug, category, description, background, accent, decoration, tag, image_url, is_premium, is_active, owner_id, active_from, active_until, config'
      )
      .eq('is_active', true)
      .eq('owner_id', profile.id)
      .lte('active_from', nowIso)
      .gte('active_until', nowIso)
      .order('created_at', { ascending: false })

    if (Array.isArray(ownedRows)) {
      eventRows = ownedRows
    }
  }

  return [
    ...eventRows.map((row) => mapSupabaseTemplateRow(row, true)),
    ...publicRows.map((row) => mapSupabaseTemplateRow(row, hasPremiumAccess)),
  ]
}

export default function App() {
  const { profile } = useAuth()
  const [templates, setTemplates] = useState(defaultTemplates)
  const [selectedTemplate, setSelectedTemplate] = useState(0)

  const canUseFilters = Boolean(profile?.isPremium || profile?.role === 'admin')

  const activeTemplate = templates[selectedTemplate] || templates[0]
  const camera = usePhotobooth(activeTemplate, canUseFilters)

  // Mengambil template dari backend (fallback langsung ke Supabase jika backend tidak aktif)
  useEffect(() => {
    let cancelled = false

    async function loadTemplates() {
      let loaded = []

      try {
        const result = await apiFetch('/api/templates')

        if (Array.isArray(result.data) && result.data.length > 0) {
          loaded = result.data
        }
      } catch {
        // Jika backend belum aktif, lanjutkan fallback ke Supabase
      }

      if (loaded.length === 0 || loaded.some((item) => !item.id)) {
        try {
          const directRows = await fetchTemplatesFromSupabase(profile)

          if (directRows.length > 0) {
            loaded = loaded.length > 0 ? mergeTemplatesWithIds(directRows, loaded) : directRows
          }
        } catch {
          // Biarkan memakai template bawaan jika keduanya gagal
        }
      }

      if (!cancelled && loaded.length > 0) {
        setTemplates(mergeTemplatesWithIds(loaded, defaultTemplates))
      }
    }

    loadTemplates()

    return () => {
      cancelled = true
    }
  }, [profile])

  function scrollToTemplates() {
    document.getElementById('templates')?.scrollIntoView({
      behavior: 'smooth',
    })
  }

  function scrollToPricing() {
    document.getElementById('pricing')?.scrollIntoView({
      behavior: 'smooth',
    })
  }

  function startBooth() {
    if (activeTemplate.locked) {
      scrollToPricing()
      return
    }

    camera.openCamera()
  }

  function needPremium() {
    camera.closeCamera()

    requestAnimationFrame(scrollToPricing)
  }

  return (
    <main className="website">
      <Navbar onStart={startBooth} />

      <Hero onStart={startBooth} onScrollToTemplates={scrollToTemplates} />

      <HowItWorks />

      <TemplatesSection
        templates={templates}
        selectedIndex={selectedTemplate}
        onSelect={setSelectedTemplate}
        activeTemplate={activeTemplate}
        onStart={startBooth}
      />

      <Showcase onStart={startBooth} />

      <CustomEventCta />

      <Pricing />

      <Footer />

      {camera.cameraOpen && (
        <CameraModal
          camera={camera}
          activeTemplate={activeTemplate}
          canUseFilters={canUseFilters}
          onNeedPremium={needPremium}
        />
      )}
    </main>
  )
}