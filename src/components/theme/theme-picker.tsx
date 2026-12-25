'use client'

import { themeRegistry, type ThemeId } from '@/lib/themes/registry'
import { useTheme } from './theme-provider'

const paletteLabels = [
  ['rose', 'Hồng đất'],
  ['blossom', 'Hồng phấn'],
  ['butter', 'Kem bơ'],
  ['sage', 'Xanh lá'],
] as const

export function ThemePicker() {
  const { themeId, setTheme } = useTheme()
  const activeTheme = themeRegistry[themeId]

  return (
    <section className="theme-panel" aria-labelledby="theme-panel-title">
      <div className="theme-panel-heading">
        <div>
          <p className="eyebrow">CÁ NHÂN HÓA</p>
          <h2 id="theme-panel-title">Màu giao diện</h2>
        </div>
        <span className="theme-panel-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M12 3.5c1.2 0 2 2.1 2.6 3.1 1.1-.4 3.3-1.1 4.1-.3.8.8.1 3-0.3 4.1 1 .6 3.1 1.4 3.1 2.6s-2.1 2-3.1 2.6c.4 1.1 1.1 3.3.3 4.1-.8.8-3 .1-4.1-.3-.6 1-1.4 3.1-2.6 3.1s-2-2.1-2.6-3.1c-1.1.4-3.3 1.1-4.1.3-.8-.8-.1-3 .3-4.1-1-.6-3.1-1.4-3.1-2.6s2.1-2 3.1-2.6c-.4-1.1-1.1-3.3-.3-4.1.8-.8 3-.1 4.1.3.6-1 1.4-3.1 2.6-3.1Z" />
            <circle cx="12" cy="13" r="2.2" />
          </svg>
        </span>
      </div>

      <div className="theme-options" role="group" aria-label="Chọn bộ màu">
        {(Object.keys(themeRegistry) as ThemeId[]).map((id) => {
          const theme = themeRegistry[id]
          const selected = id === themeId

          return (
            <button
              key={id}
              type="button"
              className={`theme-option${selected ? ' is-selected' : ''}`}
              aria-pressed={selected}
              onClick={() => setTheme(id)}
            >
              <span className="theme-option-swatches" aria-hidden="true">
                {Object.values(theme.palette).map((color) => (
                  <span key={color} style={{ backgroundColor: color }} />
                ))}
              </span>
              <span className="theme-option-copy">
                <strong>{theme.name}</strong>
                <small>{selected ? 'Đang sử dụng' : 'Chọn bộ màu'}</small>
              </span>
              <span className="theme-option-check" aria-hidden="true">
                {selected ? '✓' : ''}
              </span>
            </button>
          )
        })}
      </div>

      <div className="theme-palette" aria-label={`Màu trong bộ ${activeTheme.name}`}>
        {paletteLabels.map(([key, label]) => {
          const color = activeTheme.palette[key]
          return (
            <div className="palette-chip" key={key} title={`${label}: ${color}`}>
              <span style={{ backgroundColor: color }} aria-hidden="true" />
              <span className="sr-only">{label}, {color}</span>
            </div>
          )
        })}
      </div>

      <p className="theme-panel-note">{activeTheme.description}</p>
    </section>
  )
}
