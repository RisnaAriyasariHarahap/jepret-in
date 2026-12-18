export default function Footer() {
  return (
    <footer className="footer">
      <a className="brand" href="/#home">
        <span className="brand-icon">♡</span>
        <span>Jepret<span className="pink">.in</span></span>
      </a>

      <p>Made with love ♡ Jepret.in</p>

      <div className="privacy-footer-nav">
        <a className="privacy-footer-link" href="/kebijakan-privasi">
          Kebijakan Privasi
        </a>
        <span className="privacy-footer-sep" aria-hidden="true">·</span>
        <a className="back-top" href="#home">
          Kembali ke atas ↑
        </a>
      </div>

      <style>{FOOTER_PRIVACY_CSS}</style>
    </footer>
  )
}

const FOOTER_PRIVACY_CSS = `
.privacy-footer-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.privacy-footer-link {
  color: var(--muted, #907b83);
  font-size: 11px;
  font-weight: 500;
  transition: color 0.2s ease;
}

.privacy-footer-link:hover {
  color: var(--pink-dark, #d95f81);
}

.privacy-footer-sep {
  color: #e4c7d2;
  font-size: 11px;
  user-select: none;
}
`