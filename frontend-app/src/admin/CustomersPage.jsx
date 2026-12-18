import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../api.js'
import { formatDateTime } from '../utils/eventPricing.js'
import { Pager, handleAdminAuthError, useAdminList } from './adminShared.jsx'

const DELETION_STATUS_INFO = {
  pending: { label: 'Menunggu', className: 'is-pending' },
  approved: { label: 'Disetujui', className: 'is-approved' },
  rejected: { label: 'Ditolak', className: 'is-rejected' },
}

export default function CustomersPage() {
  const [activeTab, setActiveTab] = useState('customers')
  const [search, setSearch] = useState('')
  const [plan, setPlan] = useState('')
  const [customerReloadTick, setCustomerReloadTick] = useState(0)

  const list = useAdminList('/api/admin/customers', {
    q: search.trim(),
    plan,
    _r: customerReloadTick || undefined,
  })

  const [requests, setRequests] = useState([])
  const [pendingCount, setPendingCount] = useState(0)
  const [reqLoading, setReqLoading] = useState(true)
  const [reqError, setReqError] = useState('')
  const [reqStatusFilter, setReqStatusFilter] = useState('')
  const [actionMessage, setActionMessage] = useState(null)
  const [busyId, setBusyId] = useState('')
  const [confirmTarget, setConfirmTarget] = useState(null)
  const [rejectTarget, setRejectTarget] = useState(null)
  const [rejectNote, setRejectNote] = useState('')

  const [reqRefreshTick, setReqRefreshTick] = useState(0)

  const refreshDeletionRequests = useCallback(() => {
    setReqLoading(true)
    setReqError('')
    setReqRefreshTick((n) => n + 1)
  }, [])

  useEffect(() => {
    let cancelled = false

    async function fetchDeletionRequests() {
      try {
        const params = new URLSearchParams()
        if (reqStatusFilter) params.set('status', reqStatusFilter)
        const qs = params.toString()

        const result = await apiFetch(`/api/admin/deletion-requests${qs ? `?${qs}` : ''}`)

        if (!cancelled) {
          setRequests(result.data || [])
          setPendingCount(result.pendingCount ?? 0)
          setReqError('')
        }
      } catch (err) {
        if (cancelled || handleAdminAuthError(err)) return
        setReqError(err.message || 'Gagal memuat permintaan penghapusan akun')
      } finally {
        if (!cancelled) setReqLoading(false)
      }
    }

    fetchDeletionRequests()

    return () => {
      cancelled = true
    }
  }, [reqStatusFilter, reqRefreshTick])

  function openRejectModal(item) {
    setRejectTarget(item)
    setRejectNote('')
  }

  async function handleConfirmReject(event) {
    event.preventDefault()
    if (!rejectTarget) return

    const target = rejectTarget
    setActionMessage(null)
    setBusyId(target.id)

    try {
      const result = await apiFetch(`/api/admin/deletion-requests/${target.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ adminNote: rejectNote.trim() }),
      })
      setRejectTarget(null)
      setRejectNote('')
      setActionMessage({ type: 'success', text: result.message || 'Permintaan ditolak.' })
      refreshDeletionRequests()
    } catch (err) {
      if (handleAdminAuthError(err)) return
      setActionMessage({ type: 'error', text: err.message || 'Gagal menolak permintaan.' })
    } finally {
      setBusyId('')
    }
  }

  async function handleConfirmApprove() {
    if (!confirmTarget) return

    const target = confirmTarget
    setActionMessage(null)
    setBusyId(target.id)

    try {
      const result = await apiFetch(`/api/admin/deletion-requests/${target.id}/approve`, {
        method: 'POST',
      })
      setConfirmTarget(null)
      setActionMessage({
        type: 'success',
        text: result.message || 'Akun pengguna berhasil dihapus.',
      })
      setCustomerReloadTick((n) => n + 1)
      refreshDeletionRequests()
    } catch (err) {
      if (handleAdminAuthError(err)) return
      setActionMessage({ type: 'error', text: err.message || 'Gagal menghapus akun.' })
    } finally {
      setBusyId('')
    }
  }

  return (
    <section className="admin-template-page">
      {pendingCount > 0 && (
        <div className="admin-del-banner" role="status">
          <div className="admin-del-banner-copy">
            <span className="admin-del-banner-dot" aria-hidden="true">
              !
            </span>
            <div>
              <strong>{pendingCount} permintaan penghapusan akun menunggu tinjauan</strong>
              <p>Tinjau pengajuan dari pengguna dan tentukan untuk menolak atau menghapus akun.</p>
            </div>
          </div>

          {activeTab !== 'deletions' && (
            <button
              type="button"
              className="admin-del-banner-btn"
              onClick={() => setActiveTab('deletions')}
            >
              Lihat Permintaan →
            </button>
          )}
        </div>
      )}

      <div className="admin-del-tabs" role="tablist" aria-label="Kategori halaman pelanggan">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'customers'}
          className={`admin-del-tab ${activeTab === 'customers' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('customers')}
        >
          Daftar Pelanggan
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'deletions'}
          className={`admin-del-tab ${activeTab === 'deletions' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('deletions')}
        >
          Permintaan Hapus
          {pendingCount > 0 && <span className="admin-del-tab-badge">{pendingCount}</span>}
        </button>
      </div>

      {activeTab === 'customers' ? (
        <>
          <div className="admin-template-toolbar">
            <label className="admin-template-search">
              <span>⌕</span>
              <input
                type="search"
                placeholder="Cari nama atau email"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <label className="admin-template-filter">
              <span>Paket</span>
              <select value={plan} onChange={(e) => setPlan(e.target.value)}>
                <option value="">Semua</option>
                <option value="premium">Premium aktif</option>
                <option value="free">Free</option>
              </select>
            </label>
          </div>

          {list.error && (
            <div className="admin-template-form-note" role="alert">
              {list.error}
            </div>
          )}

          <div className="admin-template-table-wrap">
            <table className="admin-template-table">
              <thead>
                <tr>
                  <th>PELANGGAN</th>
                  <th>PAKET</th>
                  <th>PREMIUM SAMPAI</th>
                  <th>BERGABUNG</th>
                </tr>
              </thead>
              <tbody>
                {list.loading && list.data.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="admin-template-empty-cell">
                      <div className="admin-template-empty-content">
                        <p>Memuat pelanggan...</p>
                      </div>
                    </td>
                  </tr>
                ) : list.data.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="admin-template-empty-cell">
                      <div className="admin-template-empty-content">
                        <h3>Belum ada pelanggan</h3>
                        <p>Pelanggan yang cocok dengan filter akan tampil di sini.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  list.data.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="admin-tpl-cell">
                          <div>
                            <strong>{item.fullName || '-'}</strong>
                            <small>{item.email}</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`admin-tpl-badge ${item.isPremium ? 'is-premium' : ''}`}>
                          {item.isPremium ? 'Premium' : 'Free'}
                        </span>
                      </td>
                      <td>
                        {item.isPremium && item.premiumUntil
                          ? formatDateTime(new Date(item.premiumUntil))
                          : '-'}
                      </td>
                      <td>{item.createdAt ? formatDateTime(new Date(item.createdAt)) : '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <Pager
            page={list.page}
            pageCount={list.pageCount}
            total={list.total}
            onChange={list.setPage}
          />
        </>
      ) : (
        <>
          <div className="admin-template-toolbar">
            <label className="admin-template-filter">
              <span>Status</span>
              <select
                value={reqStatusFilter}
                onChange={(e) => {
                  setReqLoading(true)
                  setReqStatusFilter(e.target.value)
                }}
              >
                <option value="">Semua</option>
                <option value="pending">Menunggu</option>
                <option value="approved">Disetujui</option>
                <option value="rejected">Ditolak</option>
              </select>
            </label>

            <button
              type="button"
              className="admin-del-refresh-btn"
              onClick={refreshDeletionRequests}
              disabled={reqLoading}
            >
              {reqLoading ? 'Memuat...' : 'Muat Ulang'}
            </button>
          </div>

          {reqError && (
            <div className="admin-template-form-note" role="alert">
              {reqError}
            </div>
          )}

          {actionMessage && (
            <div
              role={actionMessage.type === 'error' ? 'alert' : 'status'}
              className={`admin-del-feedback ${
                actionMessage.type === 'error' ? 'is-error' : 'is-success'
              }`}
            >
              {actionMessage.text}
            </div>
          )}

          <div className="admin-template-table-wrap">
            <table className="admin-template-table">
              <thead>
                <tr>
                  <th>NAMA &amp; EMAIL</th>
                  <th>ALASAN</th>
                  <th>TANGGAL PENGAJUAN</th>
                  <th>STATUS</th>
                  <th>AKSI</th>
                </tr>
              </thead>
              <tbody>
                {reqLoading && requests.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="admin-template-empty-cell">
                      <div className="admin-template-empty-content">
                        <p>Memuat permintaan penghapusan akun...</p>
                      </div>
                    </td>
                  </tr>
                ) : requests.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="admin-template-empty-cell">
                      <div className="admin-template-empty-content">
                        <h3>Belum ada permintaan hapus akun</h3>
                        <p>Pengajuan penghapusan akun dari pengguna akan tampil di sini.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  requests.map((item) => {
                    const statusMeta = DELETION_STATUS_INFO[item.status] || {
                      label: item.status,
                      className: '',
                    }
                    const isBusy = busyId === item.id

                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="admin-tpl-cell">
                            <div>
                              <strong>{item.fullName || '-'}</strong>
                              <small>{item.email || '-'}</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="admin-del-reason">
                            {item.reason || 'Tidak disebutkan'}
                          </span>
                        </td>
                        <td>
                          {item.createdAt ? formatDateTime(new Date(item.createdAt)) : '-'}
                        </td>
                        <td>
                          <div className="admin-del-status-col">
                            <span className={`admin-del-status ${statusMeta.className}`}>
                              {statusMeta.label}
                            </span>
                            {item.processedAt && (
                              <small className="admin-del-processed">
                                {formatDateTime(new Date(item.processedAt))}
                              </small>
                            )}
                            {item.adminNote && (
                              <small className="admin-del-admin-note">
                                Catatan: {item.adminNote}
                              </small>
                            )}
                          </div>
                        </td>
                        <td>
                          {item.status === 'pending' ? (
                            <div className="admin-del-actions">
                              <button
                                type="button"
                                className="admin-del-btn-reject"
                                disabled={isBusy}
                                onClick={() => openRejectModal(item)}
                              >
                                Tolak
                              </button>
                              <button
                                type="button"
                                className="admin-del-btn-approve"
                                disabled={isBusy}
                                onClick={() => setConfirmTarget(item)}
                              >
                                Hapus Akun
                              </button>
                            </div>
                          ) : (
                            <span className="admin-del-done">Selesai</span>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {confirmTarget && (
        <div
          className="admin-del-modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && busyId !== confirmTarget.id) {
              setConfirmTarget(null)
            }
          }}
        >
          <section
            className="admin-del-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-del-confirm-title"
          >
            <span className="admin-del-modal-tag">KONFIRMASI HAPUS AKUN</span>
            <h3 id="admin-del-confirm-title">Hapus akun pengguna ini?</h3>
            <p>
              Anda akan menyetujui permintaan penghapusan akun untuk{' '}
              <strong>{confirmTarget.fullName || confirmTarget.email}</strong> (
              {confirmTarget.email}). Tindakan ini tidak dapat dibatalkan.
            </p>

            <div className="admin-del-modal-actions">
              <button
                type="button"
                className="admin-del-btn-reject"
                disabled={busyId === confirmTarget.id}
                onClick={() => setConfirmTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="admin-del-btn-approve"
                disabled={busyId === confirmTarget.id}
                onClick={handleConfirmApprove}
              >
                {busyId === confirmTarget.id ? 'Menghapus...' : 'Ya, Hapus Akun'}
              </button>
            </div>
          </section>
        </div>
      )}

      {rejectTarget && (
        <div
          className="admin-del-modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && busyId !== rejectTarget.id) {
              setRejectTarget(null)
            }
          }}
        >
          <section
            className="admin-del-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-del-reject-title"
          >
            <span className="admin-del-modal-tag">TOLAK PERMINTAAN</span>
            <h3 id="admin-del-reject-title">Tolak permintaan hapus akun?</h3>
            <p>
              Pengguna <strong>{rejectTarget.fullName || rejectTarget.email}</strong> (
              {rejectTarget.email}) akan melihat pemberitahuan penolakan ini di halaman Profilnya.
            </p>

            <form className="admin-del-modal-form" onSubmit={handleConfirmReject}>
              <label className="admin-del-modal-label" htmlFor="admin-del-reject-note">
                Catatan / alasan penolakan (opsional)
              </label>
              <textarea
                id="admin-del-reject-note"
                className="admin-del-modal-textarea"
                rows={3}
                maxLength={500}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="Contoh: Anda masih memiliki langganan Premium aktif atau transaksi berjalan..."
              />

              <div className="admin-del-modal-actions">
                <button
                  type="button"
                  className="admin-del-btn-reject"
                  disabled={busyId === rejectTarget.id}
                  onClick={() => setRejectTarget(null)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="admin-del-btn-approve"
                  disabled={busyId === rejectTarget.id}
                >
                  {busyId === rejectTarget.id ? 'Menolak...' : 'Konfirmasi Tolak'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <style>{CUSTOMERS_DELETION_CSS}</style>
    </section>
  )
}

const CUSTOMERS_DELETION_CSS = `
.admin-del-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
  padding: 14px 18px;
  border: 1px solid #f4c2ce;
  border-radius: 16px;
  background: #fff3f6;
  color: #5b2535;
}

.admin-del-banner-copy {
  display: flex;
  align-items: center;
  gap: 12px;
}

.admin-del-banner-dot {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: #d95f81;
  color: #ffffff;
  font-size: 14px;
  font-weight: 800;
  flex-shrink: 0;
}

.admin-del-banner-copy strong {
  display: block;
  font-size: 14px;
}

.admin-del-banner-copy p {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: #875565;
}

.admin-del-banner-btn {
  flex-shrink: 0;
  min-height: 38px;
  padding: 0 16px;
  border: 0;
  border-radius: 999px;
  background: #d95f81;
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}

.admin-del-banner-btn:hover {
  background: #bf4a6c;
}

.admin-del-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.admin-del-tab {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 18px;
  border: 1px solid #efd5df;
  border-radius: 999px;
  background: #ffffff;
  color: #705561;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.admin-del-tab:hover {
  background: #fff4f7;
  border-color: #e4a3b8;
}

.admin-del-tab.is-active {
  border-color: #ed829d;
  background: #ed829d;
  color: #ffffff;
}

.admin-del-tab-badge {
  display: inline-grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  border-radius: 999px;
  background: #c73c57;
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
}

.admin-del-tab.is-active .admin-del-tab-badge {
  background: #ffffff;
  color: #c73c57;
}

.admin-del-refresh-btn {
  min-height: 38px;
  padding: 0 16px;
  border: 1px solid #ebd0da;
  border-radius: 12px;
  background: #ffffff;
  color: #6f5460;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.admin-del-refresh-btn:hover:not(:disabled) {
  background: #fff4f7;
}

.admin-del-feedback {
  margin-bottom: 14px;
  padding: 12px 16px;
  border-radius: 12px;
  font-size: 13.5px;
}

.admin-del-feedback.is-success {
  background: #edf9f1;
  border: 1px solid #bfe6cb;
  color: #1f6b3a;
}

.admin-del-feedback.is-error {
  background: #fdecef;
  border: 1px solid #f5c2cb;
  color: #a62b44;
}

.admin-del-reason {
  display: block;
  max-width: 280px;
  font-size: 13px;
  color: #5b444d;
  line-height: 1.5;
  white-space: pre-wrap;
}

.admin-del-status-col {
  display: grid;
  gap: 3px;
}

.admin-del-status {
  display: inline-block;
  width: fit-content;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
}

.admin-del-status.is-pending {
  background: #fff3e0;
  color: #c76300;
}

.admin-del-status.is-approved {
  background: #e8f5e9;
  color: #2e7d32;
}

.admin-del-status.is-rejected {
  background: #ffebee;
  color: #c62828;
}

.admin-del-processed {
  font-size: 11px;
  color: #907b83;
}

.admin-del-admin-note {
  display: block;
  max-width: 240px;
  font-size: 11.5px;
  color: #7c3b4c;
  line-height: 1.4;
}

.admin-del-modal-form {
  display: grid;
  gap: 10px;
}

.admin-del-modal-label {
  font-size: 12.5px;
  font-weight: 700;
  color: #5b444d;
}

.admin-del-modal-textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border: 1px solid #ead4de;
  border-radius: 12px;
  background: #fffbfc;
  color: #49353d;
  font: inherit;
  font-size: 13.5px;
  resize: vertical;
}

.admin-del-modal-textarea:focus {
  outline: none;
  border-color: #d95f81;
  box-shadow: 0 0 0 3px rgba(217, 95, 129, 0.16);
}

.admin-del-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.admin-del-btn-reject,
.admin-del-btn-approve {
  min-height: 36px;
  padding: 0 14px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}

.admin-del-btn-reject {
  border: 1px solid #e7cfd8;
  background: #ffffff;
  color: #6b525d;
}

.admin-del-btn-reject:hover:not(:disabled) {
  background: #fff4f7;
}

.admin-del-btn-approve {
  border: 0;
  background: #c73c57;
  color: #ffffff;
}

.admin-del-btn-approve:hover:not(:disabled) {
  background: #a92e46;
}

.admin-del-btn-reject:disabled,
.admin-del-btn-approve:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.admin-del-done {
  font-size: 12px;
  color: #907b83;
}

.admin-del-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(54, 35, 43, 0.55);
  backdrop-filter: blur(4px);
}

.admin-del-modal {
  width: 100%;
  max-width: 430px;
  padding: 24px;
  border: 1px solid #f4c2ce;
  border-radius: 20px;
  background: #ffffff;
  box-shadow: 0 22px 54px rgba(33, 18, 28, 0.28);
}

.admin-del-modal-tag {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 999px;
  background: #fdecef;
  color: #c73c57;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.admin-del-modal h3 {
  margin: 10px 0 8px;
  font-size: 20px;
  color: #3e2c34;
}

.admin-del-modal p {
  margin: 0 0 20px;
  font-size: 13.5px;
  color: #6b525d;
  line-height: 1.6;
}

.admin-del-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

@media (max-width: 720px) {
  .admin-del-banner {
    flex-direction: column;
    align-items: flex-start;
  }
}
`