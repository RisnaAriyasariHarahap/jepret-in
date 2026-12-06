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

const currentPath = window.location.pathname.replace(/\/+$/, '') || '/'

const isAdminRoute =
  currentPath === '/admin' || currentPath.startsWith('/admin/')

const isCustomEventRoute = currentPath === '/form-custom-event'
const isMyEventsRoute = currentPath === '/event-saya'
const isTransactionHistoryRoute = currentPath === '/riwayat-transaksi'
const isDuetRoute = currentPath === '/duet' || currentPath.startsWith('/duet/')

function renderPage() {
  if (isAdminRoute) return <AdminApp />
  if (isCustomEventRoute) return <CustomEventPage />
  if (isMyEventsRoute) return <MyEventsPage />
  if (isTransactionHistoryRoute) return <TransactionHistoryPage />
  if (isDuetRoute) return <DuetRoomPage />
  return <App />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>{renderPage()}</AuthProvider>
  </StrictMode>,
)