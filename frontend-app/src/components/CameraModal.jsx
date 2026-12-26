import { useState } from 'react'
import gifshot from 'gifshot'
import { FILTERS } from '../utils/faceFilters.js'
import { COLOR_FILTERS } from '../hooks/usePhotobooth.js'
import { QRCodeCanvas } from 'qrcode.react'

export default function CameraModal({ camera, activeTemplate, canUseFilters, onNeedPremium }) {
  const [gifLoading, setGifLoading] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [resultMessage, setResultMessage] = useState('')

  const {
    videoRef,
    canvasRef,
    overlayRef,
    filterId,
    setFilterId,
    colorFilterId,
    setColorFilterId,
    activeColorFilter,
    filterStatus,
    faceFound,
    cameraLoading,
    cameraError,
    photos,
    totalShots,
    retakeIndex,
    countdown,
    counting,
    finalPhoto,
    soundMuted,
    toggleSoundMute,
    closeCamera,
    takePhoto,
    retakePhoto,
    retakeSlot,
    cancelRetakeSlot,
    downloadPhoto,
  } = camera

  const totalSlots = totalShots || 4
  const isRetakingSlot = retakeIndex !== null
  const showFinalView = Boolean(finalPhoto) && !isRetakingSlot
  const activeSlotNumber = isRetakingSlot ? retakeIndex + 1 : Math.min(photos.length + 1, totalSlots)

  async function sharePhoto() {
    setResultMessage('')

    if (!navigator.share) {
      setResultMessage('Browser ini belum mendukung fitur berbagi. Silakan unduh photostrip PNG.')
      return
    }

    try {
      const [header, encodedData] = finalPhoto.split(',')
      const mimeType = header.match(/data:(.*?);base64/)?.[1] || 'image/png'
      const binary = atob(encodedData)
      const bytes = new Uint8Array(binary.length)

      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index)
      }

      const file = new File([bytes], 'jepret-in-photostrip.png', { type: mimeType })

      if (navigator.canShare && !navigator.canShare({ files: [file] })) {
        setResultMessage('Browser ini belum mendukung berbagi file. Silakan unduh photostrip PNG.')
        return
      }

      await navigator.share({
        title: 'Photostrip Jepret.in',
        text: 'Photostrip hasil fotoku di Jepret.in',
        files: [file],
      })
    } catch (error) {
      if (error.name !== 'AbortError') {
        setResultMessage(error.message || 'Photostrip gagal dibagikan. Silakan unduh PNG.')
      }
    }
  }

  function downloadGif() {
    if (photos.length !== totalSlots || gifLoading) return

    setGifLoading(true)
    setResultMessage('')

    try {
      gifshot.createGIF(
        {
          images: photos,
          interval: 0.5,
          gifWidth: 480,
          gifHeight: 360,
          numWorkers: 2,
        },
        (result) => {
          setGifLoading(false)

          if (result.error || !result.image) {
            setResultMessage(result.errorMsg || 'GIF gagal dibuat. Silakan coba lagi.')
            return
          }

          const link = document.createElement('a')
          link.href = result.image
          link.download = `jepret-in-${activeTemplate.className}-${Date.now()}.gif`
          document.body.appendChild(link)
          link.click()
          link.remove()
        },
      )
    } catch (error) {
      setGifLoading(false)
      setResultMessage(error.message || 'GIF gagal dibuat. Silakan coba lagi.')
    }
  }

  return (
    <div className="camera-overlay">
      <section className="camera-panel">
        <div className="camera-header">
          <span className="section-label">JEPRET.IN PHOTOBOOTH</span>

          <div className="cam-ext-header-actions">
            <button
              type="button"
              className={`cam-ext-sound-btn ${soundMuted ? 'is-muted' : ''}`}
              onClick={toggleSoundMute}
              aria-label={soundMuted ? 'Nyalakan suara kamera' : 'Matikan suara kamera'}
              aria-pressed={!soundMuted}
              title={soundMuted ? 'Suara mati (klik untuk nyalakan)' : 'Suara aktif (klik untuk mute)'}
            >
              <span aria-hidden="true">{soundMuted ? '🔇' : '🔊'}</span>
              <span className="cam-ext-sound-label">{soundMuted ? 'Mute' : 'Suara'}</span>
            </button>

            <button
              type="button"
              className="camera-close"
              onClick={closeCamera}
              aria-label="Tutup kamera"
            >
              ×
            </button>
          </div>
        </div>

        <div className="camera-title">
          <h2>
            {showFinalView ? (
              <>
                Your <span>photostrip</span> ♡
              </>
            ) : isRetakingSlot ? (
              <>
                Ulangi <span>slot {retakeIndex + 1}</span>
              </>
            ) : (
              <>
                Ready, <span>smile!</span>
              </>
            )}
          </h2>

          <p>
            Frame pilihan: <strong>{activeTemplate.name}</strong>
          </p>
        </div>

        <div className={`camera-view ${activeTemplate.className}`}>
          {showFinalView ? (
            <img
              className="captured-image photostrip-preview"
              src={finalPhoto}
              alt="Hasil photostrip empat foto"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                className="live-video"
                style={{ filter: activeColorFilter?.css || 'none' }}
                autoPlay
                muted
                playsInline
              />

              <canvas ref={overlayRef} className="filter-overlay" />

              {!cameraLoading && !cameraError && (
                <div className="camera-live-label">
                  <span />
                  LIVE
                </div>
              )}

              {counting && (
                <div className="countdown-number">
                  {countdown > 0 ? countdown : '♡'}
                </div>
              )}

              {!cameraLoading && !cameraError && (
                <div className="photo-progress">
                  Foto {activeSlotNumber} dari {totalSlots}
                </div>
              )}
            </>
          )}
        </div>

        {/* Filter Warna Real-Time (Gratis untuk semua akun) & Filter Wajah (Premium) */}
        {!showFinalView && (
          <>
            <div className="cam-ext-filter-block">
              <span className="cam-ext-filter-title">Filter Warna</span>
              <div className="filter-row">
                {COLOR_FILTERS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`filter-chip ${colorFilterId === item.id ? 'active' : ''}`}
                    onClick={() => setColorFilterId(item.id)}
                    disabled={counting}
                    aria-pressed={colorFilterId === item.id}
                  >
                    <span>{item.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="filter-picker">
              <span className="cam-ext-filter-title">Filter Wajah</span>
              <div className="filter-row">
                {FILTERS.map((filter) => {
                  const locked = !canUseFilters && filter.id !== 'none'

                  return (
                    <button
                      key={filter.id}
                      type="button"
                      className={`filter-chip ${
                        filterId === filter.id && !locked ? 'active' : ''
                      } ${locked ? 'locked' : ''}`}
                      onClick={() => (locked ? onNeedPremium() : setFilterId(filter.id))}
                      disabled={counting}
                      title={locked ? 'Khusus Premium' : filter.name}
                    >
                      <span className="filter-icon">{filter.icon}</span>
                      <span>{filter.name}</span>
                      {locked && <span className="filter-lock">🔒</span>}
                    </button>
                  )
                })}
              </div>

              {!canUseFilters && (
                <p className="filter-hint">Filter wajah khusus Premium 🔒</p>
              )}

              {canUseFilters && filterId !== 'none' && filterStatus === 'loading' && (
                <p className="filter-hint">Memuat filter wajah...</p>
              )}

              {canUseFilters && filterId !== 'none' && filterStatus === 'error' && (
                <p className="filter-hint">
                  Filter wajah tidak dapat dimuat (periksa koneksi). Foto tetap bisa diambil tanpa filter.
                </p>
              )}

              {canUseFilters && filterId !== 'none' && filterStatus === 'ready' && !faceFound && (
                <p className="filter-hint">Wajah belum terdeteksi. Hadapkan wajah ke kamera.</p>
              )}
            </div>
          </>
        )}

        {/* Pratinjau slot foto dengan tombol Ulangi per slot */}
        {photos.length > 0 && (
          <div
            className="cam-ext-slots"
            style={{ gridTemplateColumns: `repeat(${Math.min(totalSlots, 4)}, minmax(0, 1fr))` }}
            aria-label="Daftar slot foto"
          >
            {Array.from({ length: totalSlots }, (_, index) => {
              const photoSrc = photos[index]
              const isCurrentRetake = retakeIndex === index

              return (
                <div
                  key={index}
                  className={`cam-ext-slot ${isCurrentRetake ? 'is-retaking' : ''}`}
                >
                  {photoSrc ? (
                    <>
                      <img src={photoSrc} alt={`Foto slot ${index + 1}`} />
                      <span className="cam-ext-slot-num">{index + 1}</span>
                      <button
                        type="button"
                        className="cam-ext-slot-retake"
                        disabled={counting || isCurrentRetake}
                        onClick={() => retakeSlot(index)}
                      >
                        {isCurrentRetake ? 'Aktif' : 'Ulangi'}
                      </button>
                    </>
                  ) : (
                    <span className="cam-ext-slot-empty">{index + 1}</span>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <canvas ref={canvasRef} className="camera-canvas" />

        {cameraLoading && (
          <div className="camera-message">
            <span className="camera-loading">♡</span>
            <p>Membuka kamera...</p>
          </div>
        )}

        {cameraError && (
          <div className="camera-error">
            <p>{cameraError}</p>

            <button
              type="button"
              className="primary-button"
              onClick={retakePhoto}
            >
              Coba lagi
            </button>
          </div>
        )}

        {photos.length === totalSlots && !finalPhoto && !isRetakingSlot && !cameraError && (
          <div className="camera-message">
            <span className="camera-loading">♡</span>
            <p>Menyusun photostrip kamu...</p>
          </div>
        )}

        <div className="camera-controls">
          {showFinalView ? (
            <>
              <button
                type="button"
                className="secondary-button"
                onClick={retakePhoto}
              >
                ↺ Ulangi semua
              </button>

              <button
                type="button"
                className="primary-button"
                onClick={downloadPhoto}
              >
                ↓ Unduh photostrip PNG
              </button>
              <button
                type="button"
                className="secondary-button cam-ext-result-action"
                onClick={sharePhoto}
              >
                ↗ Bagikan
              </button>
              <button
                type="button"
                className="secondary-button cam-ext-result-action"
                onClick={downloadGif}
                disabled={gifLoading}
              >
                {gifLoading ? 'Membuat GIF...' : '▣ Download GIF'}
              </button>
              <button
                type="button"
                className="secondary-button cam-ext-result-action"
                onClick={() => setQrOpen(true)}
              >
                ▦ QR Code
              </button>
            </>
          ) : (
            <>
              {isRetakingSlot && photos.length === totalSlots && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={cancelRetakeSlot}
                  disabled={counting}
                >
                  Batal ulangi
                </button>
              )}

              <button
                type="button"
                className="primary-button shutter-button"
                onClick={takePhoto}
                disabled={
                  cameraLoading ||
                  counting ||
                  !!cameraError ||
                  (photos.length >= totalSlots && !isRetakingSlot)
                }
              >
                {counting
                  ? `Bersiap... ${countdown || ''}`
                  : isRetakingSlot
                    ? `◎ Ambil ulang slot ${retakeIndex + 1}`
                    : `◎ Ambil foto ${photos.length + 1}/${totalSlots}`}
              </button>
            </>
          )}
        </div>

        {showFinalView && resultMessage && (
          <p className="cam-ext-result-message" role="status">
            {resultMessage}
          </p>
        )}

        {showFinalView && gifLoading && (
          <p className="cam-ext-result-message" role="status" aria-live="polite">
            Membuat GIF animasi dari {totalSlots} foto...
          </p>
        )}

        <p className="camera-tip">
          {showFinalView
            ? '✨ Photostrip siap! Unduh PNG, atau klik "Ulangi" di slot foto mana pun untuk menggantinya.'
            : isRetakingSlot
              ? `Mengulang foto slot ${retakeIndex + 1}. Foto pada slot lain tetap tersimpan.`
              : `${photos.length} dari ${totalSlots} foto tersimpan. Setiap foto memakai hitung mundur 3 detik.`}
        </p>
      </section>

      {qrOpen && (
        <div
          className="cam-ext-qr-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setQrOpen(false)
          }}
        >
          <section
            className="cam-ext-qr-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cam-ext-qr-title"
          >
            <button
              type="button"
              className="cam-ext-qr-close"
              onClick={() => setQrOpen(false)}
              aria-label="Tutup QR Code"
            >
              ×
            </button>
            <h3 id="cam-ext-qr-title">Buka Jepret.in di ponsel</h3>
            <p>Pindai kode ini untuk membuka halaman Jepret.in di perangkat lain.</p>
            <QRCodeCanvas
              value={window.location.href}
              size={220}
              level="M"
              marginSize={4}
              title="QR Code halaman Jepret.in"
            />
          </section>
        </div>
      )}

      <style>{CAMERA_EXT_CSS}</style>
    </div>
  )
}

const CAMERA_EXT_CSS = `
.cam-ext-header-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.cam-ext-sound-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 39px;
  padding: 0 13px;
  border: 1px solid #efdce2;
  border-radius: 999px;
  background: #ffffff;
  color: #6b4e5a;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}

.cam-ext-sound-btn:hover {
  background: #ffeaf0;
  border-color: #ed829d;
}

.cam-ext-sound-btn.is-muted {
  color: #9e8790;
  background: #faf4f6;
}

.cam-ext-filter-block {
  margin-top: 14px;
}

.cam-ext-filter-title {
  display: block;
  margin-bottom: 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #9a6b7c;
}

.cam-ext-slots {
  margin-top: 14px;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

.cam-ext-slot {
  position: relative;
  aspect-ratio: 4 / 3;
  border-radius: 12px;
  overflow: hidden;
  border: 2px solid #f0dbe2;
  background: #fff5f8;
  display: grid;
  place-items: center;
}

.cam-ext-slot.is-retaking {
  border-color: #d95f81;
  box-shadow: 0 0 0 2px rgba(217, 95, 129, 0.22);
}

.cam-ext-slot img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cam-ext-slot-num {
  position: absolute;
  top: 5px;
  left: 5px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: rgba(45, 30, 36, 0.68);
  color: #ffffff;
  font-size: 10px;
  font-weight: 700;
  display: grid;
  place-items: center;
}

.cam-ext-slot-empty {
  font-size: 13px;
  font-weight: 700;
  color: #c2a4b0;
}

.cam-ext-slot-retake {
  position: absolute;
  right: 5px;
  bottom: 5px;
  min-height: 24px;
  padding: 2px 8px;
  border: 1px solid rgba(255, 255, 255, 0.7);
  border-radius: 999px;
  background: rgba(45, 30, 36, 0.78);
  color: #ffffff;
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s ease;
}

.cam-ext-slot-retake:hover:not(:disabled) {
  background: #d95f81;
}

.cam-ext-slot-retake:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.cam-ext-result-action {
  flex: 1 1 145px;
}

.cam-ext-result-message {
  margin: 10px 0 0;
  color: #8a5368;
  font-size: 13px;
  text-align: center;
}

.cam-ext-qr-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(37, 25, 30, 0.62);
}

.cam-ext-qr-dialog {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  width: min(100%, 360px);
  padding: 32px 24px 24px;
  border: 1px solid #f0dbe2;
  border-radius: 22px;
  background: #fffafc;
  box-shadow: 0 18px 60px rgba(34, 20, 27, 0.28);
  text-align: center;
}

.cam-ext-qr-dialog h3 {
  margin: 0;
  color: #49353d;
  font-size: 20px;
}

.cam-ext-qr-dialog p {
  margin: 0 0 4px;
  color: #8a7480;
  font-size: 13px;
  line-height: 1.5;
}

.cam-ext-qr-close {
  position: absolute;
  top: 8px;
  right: 10px;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #6b4e5a;
  font-size: 25px;
  cursor: pointer;
}

@media (max-width: 768px) {
  .cam-ext-sound-btn {
    min-height: 44px;
    padding: 0 14px;
  }

  .cam-ext-slot-retake {
    min-height: 28px;
    padding: 3px 10px;
    font-size: 11px;
  }

  .cam-ext-result-action {
    flex-basis: 100%;
  }
}
`