import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext.jsx'
import './Navbar.css'

const FEATURE_LINKS = [
  { href: '/#templates', title: 'Templates', desc: 'Pilih frame photostrip favoritmu' },
  { href: '/form-custom-event', title: 'Custom Event', desc: 'Photobooth khusus untuk acaramu' },
  { href: '/duet', title: 'Duet · LDR Photo Room', desc: 'Foto bareng walau berjauhan' },
]

const ACCOUNT_LINKS = [
  { href: '/profil', title: 'Profil Saya', desc: 'Atur foto, nama, dan status akun' },
  { href: '/event-saya', title: 'Event Saya', desc: 'Pantau permintaan custom event' },
  { href: '/riwayat-transaksi', title: 'Riwayat Transaksi', desc: 'Pembayaran Premium dan event' },
  { href: '/kebijakan-privasi', title: 'Kebijakan Privasi', desc: 'Privasi & ketentuan pengguna' },
]

// Tombol grup + isi menu yang terbuka saat diklik
function NavGroup({ id, label, links, openId, onToggle }) {
  const open = openId === id
  const path = window.location.pathname.replace(/\/+$/, '') || '/'
  const isCurrent = links.some((link) => link.href === path)

  return (
    <div className={`nav-group ${open ? 'is-open' : ''} ${isCurrent ? 'is-current' : ''}`}>
      <button
        type="button"
        className="nav-group-toggle"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation()
          onToggle(id)
        }}
      >
        {label}
        <span className="nav-group-caret" aria-hidden="true">▾</span>
      </button>

      <div className="nav-group-menu">
        {links.map((link) => (
          <a key={link.href} href={link.href}>
            <strong>{link.title}</strong>
            <small>{link.desc}</small>
          </a>
        ))}
      </div>
    </div>
  )
}

export default function Navbar() {
  const { profile, isLoggedIn, openAuth, logout } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [openGroup, setOpenGroup] = useState(null)
  const navRef = useRef(null)

  const isAdmin = profile?.role === 'admin'

  function closeAll() {
    setMenuOpen(false)
    setOpenGroup(null)
  }

  function toggleGroup(id) {
    setOpenGroup((current) => (current === id ? null : id))
  }

  // Tutup dropdown saat klik di luar navbar atau menekan Escape
  useEffect(() => {
    if (!openGroup) return undefined

    function handlePointer(event) {
      if (!navRef.current?.contains(event.target)) setOpenGroup(null)
    }

    function handleKey(event) {
      if (event.key === 'Escape') setOpenGroup(null)
    }

    document.addEventListener('pointerdown', handlePointer)
    document.addEventListener('keydown', handleKey)

    return () => {
      document.removeEventListener('pointerdown', handlePointer)
      document.removeEventListener('keydown', handleKey)
    }
  }, [openGroup])

  return (
    <nav ref={navRef} className={`navbar ${menuOpen ? 'is-open' : ''}`}>
      <a className="brand" href="/">
        <span className="brand-icon">
          <span className="admin-brand-camera">
            <span className="admin-brand-lens"></span>
          </span>
        </span>
        <span>Jepret<span className="pink">.in</span></span>
      </a>

      <button
        type="button"
        className="nav-toggle"
        aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'}
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
      >
        {menuOpen ? '✕' : '☰'}
      </button>

      <div className="nav-links" onClick={closeAll}>
        <a href="/#home">Home</a>
        <a href="/#cara-kerja">Cara Kerja</a>

        <NavGroup id="fitur" label="Fitur" links={FEATURE_LINKS} openId={openGroup} onToggle={toggleGroup} />

        <a href="/#pricing">Pricing</a>

        {isAdmin && <a href="/admin">Dashboard Admin</a>}

        {isLoggedIn && !isAdmin && (
          <NavGroup id="akun" label="Akun" links={ACCOUNT_LINKS} openId={openGroup} onToggle={toggleGroup} />
        )}
      </div>

      <div className="nav-actions">
        {isLoggedIn ? (
          <button
            type="button"
            className="nav-button"
            onClick={() => {
              closeAll()
              logout()
            }}
          >
            Keluar
          </button>
        ) : (
          <>
            <button
              type="button"
              className="nav-auth-button"
              onClick={() => {
                closeAll()
                openAuth('login')
              }}
            >
              Masuk
            </button>

            <button
              type="button"
              className="nav-button"
              onClick={() => {
                closeAll()
                openAuth('register')
              }}
            >
              Daftar gratis
            </button>
          </>
        )}
      </div>
    </nav>
  )
}