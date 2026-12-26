import { useMemo } from 'react'
import { renderStrip } from '../../utils/stripRenderer.js'

export default function TemplatePreview({ template }) {
  const overlayImageUrl = template?.image_url || template?.imageUrl || ''
  const isOverlay = Boolean(overlayImageUrl && template?.config?.type === 'overlay')

  const src = useMemo(() => {
    if (isOverlay) return ''

    try {
      return renderStrip({ template, scale: 0.5 }).toDataURL('image/png')
    } catch {
      return ''
    }
  }, [template, isOverlay])

  if (isOverlay) {
    const canvasW = Number(template.config?.canvas?.width) || 720
    const canvasH = Number(template.config?.canvas?.height) || 1280
    const slots = Array.isArray(template.config?.slots) ? template.config.slots : []
    const isLandscape = canvasW > canvasH

    return (
      <>
        <div
          className={`template-preview-img tpl-overlay-preview ${isLandscape ? 'is-landscape' : ''}`}
          style={{ aspectRatio: `${canvasW} / ${canvasH}` }}
          aria-label={`Contoh template ${template.name}`}
        >
          <img
            className="tpl-overlay-bg"
            src={overlayImageUrl}
            alt={`Contoh template ${template.name}`}
          />

          {slots.map((slot, index) => {
            const x = Number(slot.x) || 0
            const y = Number(slot.y) || 0
            const w = Number(slot.width) || 0
            const h = Number(slot.height) || 0

            return (
              <div
                key={index}
                className="tpl-overlay-slot"
                style={{
                  left: `${(x / canvasW) * 100}%`,
                  top: `${(y / canvasH) * 100}%`,
                  width: `${(w / canvasW) * 100}%`,
                  height: `${(h / canvasH) * 100}%`,
                }}
              >
                <span>{index + 1}</span>
              </div>
            )
          })}
        </div>

        <style>{OVERLAY_PREVIEW_CSS}</style>
      </>
    )
  }

  if (!src) return null

  return (
    <img
      className="template-preview-img"
      src={src}
      alt={`Contoh template ${template.name}`}
    />
  )
}

const OVERLAY_PREVIEW_CSS = `
.template-art .tpl-overlay-preview {
  position: relative;
  overflow: hidden;
  background: #ffffff;
}

.template-art .tpl-overlay-preview.is-landscape {
  width: min(100%, 230px);
  height: auto;
}

.tpl-overlay-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: fill;
  display: block;
}

.tpl-overlay-slot {
  position: absolute;
  display: grid;
  place-items: center;
  border: 1.5px dashed rgba(217, 95, 129, 0.72);
  border-radius: 4px;
  background: rgba(255, 240, 245, 0.78);
  color: #b44c6d;
  font-size: 11px;
  font-weight: 700;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.55);
}

@media (max-width: 768px) {
  .template-art .tpl-overlay-preview.is-landscape {
    width: min(100%, 155px);
    height: auto;
  }

  .tpl-overlay-slot {
    font-size: 9.5px;
  }
}
`