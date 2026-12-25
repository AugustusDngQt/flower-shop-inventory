'use client'

import { themeRegistry, type ThemeId } from '@/lib/themes/registry'
import { useTheme } from './theme-provider'

const paletteLabels: Record<keyof (typeof themeRegistry)[ThemeId]['palette'], string> = {
  rose: 'Hồng đất',
  blossom: 'Hồng phấn',
  butter: 'Kem bơ',
  sage: 'Xanh lá',
}

function toRgb(hex: string) {
  const value = hex.slice(1)
  const channels = value.match(/.{2}/g) ?? []
  return channels.map((channel) => Number.parseInt(channel, 16)).join(', ')
}

export function ThemePalettePreview() {
  const { themeId } = useTheme()
  const theme = themeRegistry[themeId]
  const colors = Object.entries(theme.palette) as [keyof typeof theme.palette, string][]

  return (
    <section className="palette-section" id="palette">
      <div className="palette-section-heading">
        <div>
          <p className="eyebrow">HỆ THỐNG GIAO DIỆN <span>·</span> BỘ MÀU ĐANG DÙNG</p>
          <h2>{theme.name}</h2>
        </div>
        <p>Bộ màu này được ánh xạ vào các token ngữ nghĩa, sẵn sàng mở rộng thêm theme mà không sửa từng component.</p>
      </div>
      <div className="palette-grid">
        {colors.map(([key, color], index) => (
          <article className="palette-card" key={key}>
            <div className="palette-swatch" style={{ backgroundColor: color }}>
              <span>{String(index + 1).padStart(2, '0')}</span>
            </div>
            <div className="palette-card-copy">
              <div><strong>{paletteLabels[key]}</strong><code>{color.toUpperCase()}</code></div>
              <small>rgb({toRgb(color)})</small>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
