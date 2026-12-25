export const themeRegistry = {
  'flower-garden': {
    name: 'Vườn dịu dàng',
    description: 'Hồng phấn, kem bơ và xanh lá dịu mắt.',
    palette: {
      rose: '#D8A2A2',
      blossom: '#FFDCDC',
      butter: '#FFF9D6',
      sage: '#8EA66B',
    },
    tokens: {
      background: '#FBF8F6',
      surface: '#FFFFFF',
      surfaceMuted: '#FFF9F6',
      foreground: '#302827',
      foregroundMuted: '#6C6260',
      border: '#ECE1DD',
      borderStrong: '#DED1CC',
      primary: '#9E5758',
      primaryHover: '#8A494A',
      primaryLink: '#8F4C4D',
      primarySoft: '#FFDCDC',
      onPrimary: '#FFFFFF',
      tonal: '#FBE5E5',
      tonalHover: '#F5D4D4',
      tonalForeground: '#6B3536',
      tonalBorder: '#EBC3C3',
      secondary: '#EFE7E2',
      secondaryHover: '#E5DAD3',
      secondaryBorder: '#DFD3CC',
      accent: '#FFF9D6',
      success: '#556B3B',
      successHover: '#475A31',
      successSoft: '#EEF2E7',
      successSoftHover: '#E2E9D6',
      successForeground: '#384A24',
      successBorder: '#CBD8B8',
      warning: '#9A6B16',
      warningSoft: '#FFF6CC',
      warningHover: '#F9EBAC',
      warningForeground: '#5C440F',
      warningBorder: '#E6D79A',
      info: '#3B6D75',
      infoSoft: '#E8F1F2',
      infoHover: '#D9E8EA',
      infoForeground: '#2C535A',
      infoBorder: '#C4DCE0',
      danger: '#9E4743',
      dangerHover: '#883B38',
      dangerSoft: '#F8E6E4',
      dangerSoftHover: '#F2D6D3',
      dangerForeground: '#873D38',
      dangerBorder: '#E7BDBA',
      neutral: '#F2ECE8',
      neutralForeground: '#4A3F3D',
      neutralBorder: '#DFD5CF',
      sidebar: '#F7F0ED',
    },
  },
} as const

export type ThemeId = keyof typeof themeRegistry
export type ThemeDefinition = (typeof themeRegistry)[ThemeId]

export const DEFAULT_THEME_ID: ThemeId = 'flower-garden'
export const THEME_STORAGE_KEY = 'flower-shop-theme'

export function isThemeId(value: string): value is ThemeId {
  return Object.prototype.hasOwnProperty.call(themeRegistry, value)
}
