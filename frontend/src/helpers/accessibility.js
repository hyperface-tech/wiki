const protanopia = {
  negative: '#fb8c00',
  positive: '#2196f3',
  primary: '#1976D2',
  secondary: '#2196f3'
}

const deuteranopia = {
  negative: '#ef6c00',
  positive: '#2196f3',
  primary: '#1976D2',
  secondary: '#2196f3'
}

const tritanopia = {
  primary: '#e91e63',
  secondary: '#02C39A'
}

export function getAccessibleColor (name, base, cvd) {
  switch (cvd) {
    case 'protanopia': {
      return protanopia[name] ?? base
    }
    case 'deuteranopia': {
      return deuteranopia[name] ?? base
    }
    case 'tritanopia': {
      return tritanopia[name] ?? base
    }
  }
  return base
}

/**
 * Whether a `#rgb` / `#rrggbb` colour is light enough that text on it has to be dark: relative
 * luminance (WCAG) past the middle of the scale -- pale greys and white, not a brand colour that white
 * text still reads on.
 */
export function isLightColor(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex?.trim() ?? '')
  if (!m) {
    return false
  }
  const full = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = Number.parseInt(full.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5
}
