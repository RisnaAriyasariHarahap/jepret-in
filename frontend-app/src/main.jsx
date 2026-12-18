import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import './App.css'
import AdminApp from './admin/AdminApp.jsx'
import CustomEventPage from './pages/CustomEventPage.jsx'
import MyEventsPage from './pages/MyEventsPage.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import TransactionHistoryPage from './pages/TransactionHistoryPage.jsx'
import DuetRoomPage from './pages/DuetRoomPage.jsx'
import PrivacyPolicyPage from './pages/PrivacyPolicyPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import './mobile-fixes.css'
import './themes.css'

const THEME_STORAGE_KEY = 'jepretin-theme'
const VALID_THEMES = ['rose', 'matcha', 'lavender', 'peach', 'dark']

function applyInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    const theme = VALID_THEMES.includes(saved) ? saved : 'rose'
    document.documentElement.setAttribute('data-theme', theme)
  } catch {
    document.documentElement.setAttribute('data-theme', 'rose')
  }
}

applyInitialTheme()

const currentPath = window.location.pathname.replace(/\/+$/, '') || '/'

const isAdminRoute =
  currentPath === '/admin' || currentPath.startsWith('/admin/')

const isCustomEventRoute = currentPath === '/form-custom-event'
const isMyEventsRoute = currentPath === '/event-saya'
const isTransactionHistoryRoute = currentPath === '/riwayat-transaksi'
const isDuetRoute = currentPath === '/duet' || currentPath.startsWith('/duet/')
const isPrivacyPolicyRoute = currentPath === '/kebijakan-privasi'
const isProfileRoute = currentPath === '/profil'

function renderPage() {
  if (isAdminRoute) return <AdminApp />
  if (isCustomEventRoute) return <CustomEventPage />
  if (isMyEventsRoute) return <MyEventsPage />
  if (isTransactionHistoryRoute) return <TransactionHistoryPage />
  if (isDuetRoute) return <DuetRoomPage />
  if (isPrivacyPolicyRoute) return <PrivacyPolicyPage />
  if (isProfileRoute) return <ProfilePage />
  return <App />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>{renderPage()}</AuthProvider>
  </StrictMode>,
)