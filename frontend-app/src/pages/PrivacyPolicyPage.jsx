import { useEffect } from 'react'
import Navbar from '../components/landing/Navbar.jsx'
import Footer from '../components/landing/Footer.jsx'

/* =====================================================================
   Kebijakan Privasi & Ketentuan Pengguna
   Halaman: /kebijakan-privasi
   Seluruh gaya ditulis di dalam blok <style> terisolasi dengan prefix .privacy-*.
   ===================================================================== */

export default function PrivacyPolicyPage() {
  useEffect(() => {
    const previousTitle = document.title
    document.title = 'Kebijakan Privasi & Ketentuan Pengguna – Jepret.in'
    return () => {
      document.title = previousTitle
    }
  }, [])

  return (
    <main className="website" id="home">
      <Navbar
        onStart={() => {
          window.location.href = '/#templates'
        }}
      />

      <div className="privacy-page">
        <div className="privacy-topbar">
          <a href="/" className="privacy-back-btn">
            ← Kembali ke Beranda
          </a>
        </div>

        <header className="privacy-header">
          <span className="privacy-eyebrow">LEGAL &amp; PRIVASI</span>
          <h1>Kebijakan Privasi &amp; Ketentuan Pengguna</h1>
          <p className="privacy-updated">Terakhir diperbarui: Desember 2026</p>
        </header>

        <article className="privacy-card">
          <p className="privacy-intro">
            Selamat datang di Jepret.in. Kami menghargai privasi Anda dan berkomitmen melindungi data
            pribadi serta momen yang Anda abadikan bersama kami. Dengan menggunakan layanan Jepret.in,
            Anda menyetujui ketentuan berikut.
          </p>

          <section className="privacy-section">
            <h2>1. Penggunaan Kamera &amp; Pengolahan Foto</h2>
            <ul className="privacy-list">
              <li>
                <strong>Akses Kamera:</strong> Izin kamera hanya diminta saat Anda memulai sesi
                photobooth. Kami tidak merekam atau mengaktifkan kamera di luar sesi foto.
              </li>
              <li>
                <strong>Mode Foto Solo (Sendiri):</strong> Foto yang diambil diproses sepenuhnya secara
                lokal di browser perangkat Anda menggunakan teknologi HTML5 Canvas. Foto solo tidak
                diunggah dan tidak disimpan di server kami. Begitu Anda menutup halaman atau selesai
                mengunduh file PNG, gambar akan langsung terhapus dari memori browser.
              </li>
              <li>
                <strong>Mode Foto Bersama (Duet / LDR Room):</strong> Agar peserta lain dalam room yang
                sama dapat melihat dan menggabungkan foto dalam satu bingkai, foto diunggah sementara ke
                penyimpanan cloud terenkripsi kami. Seluruh foto pada room akan dihapus otomatis dalam
                waktu 24 jam.
              </li>
            </ul>
          </section>

          <section className="privacy-section">
            <h2>2. Informasi yang Kami Kumpulkan</h2>
            <ul className="privacy-list">
              <li>
                <strong>Data Akun:</strong> Nama, alamat email, status keanggotaan (Free atau Premium),
                serta sisa kuota percobaan (trial) fitur Duet / LDR Room.
              </li>
              <li>
                <strong>Permintaan Custom Event:</strong> Detail acara, tema yang diminta, dan kontak
                email yang Anda kirimkan untuk keperluan penawaran dan komunikasi.
              </li>
              <li>
                <strong>Riwayat Transaksi:</strong> Status pembayaran, nominal, dan jenis paket yang
                dibeli. Kami tidak pernah menyimpan data sensitif seperti nomor kartu kredit, PIN, atau
                kata sandi perbankan Anda karena seluruh pembayaran diproses melalui layanan payment
                gateway resmi pihak ketiga.
              </li>
            </ul>
          </section>

          <section className="privacy-section">
            <h2>3. Penggunaan Data</h2>
            <p className="privacy-lead">Data yang dikumpulkan hanya digunakan untuk:</p>
            <ul className="privacy-list">
              <li>Menyediakan akses fitur akun, template Premium, dan kuota room Duet/LDR.</li>
              <li>Memproses konfirmasi pembayaran dan aktivasi masa aktif Premium (30 hari).</li>
              <li>Menghubungi Anda terkait pengajuan Custom Event atau dukungan teknis.</li>
            </ul>
          </section>

          <section className="privacy-section">
            <h2>4. Ketentuan Layanan</h2>
            <ul className="privacy-list">
              <li>
                <strong>Penggunaan yang Diperbolehkan:</strong> Anda dilarang menggunakan
                Jepret.in—khususnya tautan undangan Duet / LDR Room—untuk membuat, mengunggah, atau
                menyebarkan konten yang melanggar hukum, mengandung kekerasan, pornografi, atau merugikan
                pihak lain.
              </li>
              <li>
                <strong>Layanan Premium &amp; Custom Event:</strong> Paket Premium memberikan akses
                penuh selama 30 hari sesuai harga yang tertera. Harga dan jadwal untuk layanan Custom
                Event dikonfirmasi secara terpisah melalui email.
              </li>
              <li>
                <strong>Kuota Percobaan:</strong> Akun baru (Free) mendapatkan 2x kesempatan percobaan
                gratis untuk membuat room Duet / LDR. Setelah kuota habis, pembuatan room baru
                memerlukan langganan Premium.
              </li>
            </ul>
          </section>

          <section className="privacy-section">
            <h2>5. Hak Pengguna &amp; Penghapusan Data</h2>
            <p>
              Anda berhak mengakses, memperbarui, atau meminta penghapusan akun beserta seluruh data
              pribadi yang tersimpan di sistem kami kapan saja melalui kontak di bawah ini.
            </p>
          </section>

          <section className="privacy-section">
            <h2>6. Hubungi Kami</h2>
            <p>
              Jika Anda memiliki pertanyaan terkait kebijakan privasi atau kendala pada akun Anda,
              silakan hubungi tim Jepret.in melalui email:{' '}
              <a href="mailto:jepretin.admin@gmail.com" className="privacy-email">
                jepretin.admin@gmail.com
              </a>
              .
            </p>
          </section>

          <div className="privacy-actions">
            <a href="/" className="privacy-home-btn">
              ← Kembali ke Beranda
            </a>
          </div>
        </article>
      </div>

      <Footer />

      <style>{PRIVACY_CSS}</style>
    </main>
  )
}

const PRIVACY_CSS = `
.privacy-page {
  --privacy-pink: #ed829d;
  --privacy-pink-dark: #d95f81;
  --privacy-ink: #49353d;
  --privacy-muted: #907b83;
  --privacy-soft: #fff0f5;
  --privacy-line: #f3d3de;
  max-width: 860px;
  margin: 0 auto;
  padding: 40px 20px 84px;
  color: var(--privacy-ink);
}

.privacy-page * {
  box-sizing: border-box;
}

.privacy-topbar {
  margin-bottom: 22px;
}

.privacy-back-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 18px;
  border: 1px solid var(--privacy-line);
  border-radius: 999px;
  background: #ffffff;
  color: var(--privacy-pink-dark);
  font-size: 13px;
  font-weight: 600;
  transition: background 0.2s ease, transform 0.15s ease, border-color 0.2s ease;
}

.privacy-back-btn:hover {
  background: var(--privacy-soft);
  border-color: var(--privacy-pink);
  transform: translateY(-1px);
}

.privacy-header {
  text-align: center;
  margin-bottom: 28px;
}

.privacy-eyebrow {
  display: inline-block;
  padding: 5px 14px;
  border-radius: 999px;
  background: var(--privacy-soft);
  border: 1px solid var(--privacy-line);
  color: var(--privacy-pink-dark);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.16em;
}

.privacy-header h1 {
  margin: 14px 0 8px;
  font-family: var(--serif, 'Playfair Display', Georgia, serif);
  font-size: clamp(28px, 4.6vw, 42px);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.6px;
  color: var(--privacy-ink);
}

.privacy-updated {
  margin: 0;
  color: var(--privacy-muted);
  font-size: 13px;
  font-weight: 500;
}

.privacy-card {
  background: #ffffff;
  border: 1px solid var(--privacy-line);
  border-radius: 26px;
  padding: 36px 40px;
  box-shadow: 0 14px 36px rgba(237, 130, 157, 0.09);
}

.privacy-intro {
  margin: 0 0 28px;
  padding: 18px 22px;
  border-left: 4px solid var(--privacy-pink);
  border-radius: 14px;
  background: var(--privacy-soft);
  color: var(--privacy-ink);
  font-size: 15px;
  line-height: 1.75;
}

.privacy-section {
  padding-top: 22px;
  margin-top: 22px;
  border-top: 1px solid #f7e4eb;
}

.privacy-section:first-of-type {
  padding-top: 0;
  margin-top: 0;
  border-top: 0;
}

.privacy-section h2 {
  margin: 0 0 12px;
  font-family: var(--serif, 'Playfair Display', Georgia, serif);
  font-size: 20px;
  font-weight: 600;
  line-height: 1.35;
  color: #3e2c34;
}

.privacy-section p {
  margin: 0;
  color: #5b444d;
  font-size: 14.5px;
  line-height: 1.8;
}

.privacy-lead {
  margin-bottom: 10px !important;
}

.privacy-list {
  margin: 0;
  padding-left: 20px;
  display: grid;
  gap: 10px;
  color: #5b444d;
  font-size: 14.5px;
  line-height: 1.8;
}

.privacy-list li::marker {
  color: var(--privacy-pink-dark);
}

.privacy-list strong {
  color: #3e2c34;
  font-weight: 700;
}

.privacy-email {
  color: var(--privacy-pink-dark);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.privacy-email:hover {
  color: #b84267;
}

.privacy-actions {
  margin-top: 32px;
  padding-top: 24px;
  border-top: 1px solid #f7e4eb;
  display: flex;
  justify-content: center;
}

.privacy-home-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 26px;
  border-radius: 999px;
  background: var(--privacy-pink);
  color: #ffffff;
  font-size: 14px;
  font-weight: 700;
  box-shadow: 0 8px 18px rgba(237, 130, 157, 0.28);
  transition: background 0.2s ease, transform 0.15s ease;
}

.privacy-home-btn:hover {
  background: var(--privacy-pink-dark);
  transform: translateY(-1px);
}

@media (max-width: 720px) {
  .privacy-page {
    padding: 26px 16px 64px;
  }

  .privacy-card {
    padding: 24px 20px;
    border-radius: 20px;
  }

  .privacy-intro {
    padding: 15px 16px;
    font-size: 14px;
  }

  .privacy-section h2 {
    font-size: 18px;
  }

  .privacy-section p,
  .privacy-list {
    font-size: 14px;
  }
}
`
