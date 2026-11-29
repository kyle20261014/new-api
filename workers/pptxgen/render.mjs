#!/usr/bin/env node
/*
Copyright (C) 2023-2026 QuantumNous

PptxGenJS multi-design-system 16:9 presentation renderer:
reads GenerateDocRequest JSON from stdin, writes valid .pptx OOXML binary to stdout.
Each Design System defines its own visual chrome, header structure, cover composition,
card/list language, and typography pairing — not mere color swaps.
*/
import PptxGenJS from 'pptxgenjs'

const SLIDE_W = 13.333
const SLIDE_H = 7.5

/* =========================== DESIGN SYSTEMS =========================== */

const DESIGN_SYSTEMS = {
  minimal_light: {
    key: 'minimal_light',
    name: 'Swiss Minimal',
    dark: false,
    bg: 'FFFFFF',
    primary: '111827',
    accent: '2563EB',
    ink: '111827',
    muted: '6B7280',
    cardBg: 'F8FAFC',
    cardBorder: 'E5E7EB',
    subtleBg: 'F3F4F6',
    closingBg: '111827',
    closingInk: 'FFFFFF',
    closingMuted: 'CBD5E1',
    chartColors: ['111827', '2563EB', '0EA5E9', '10B981', 'F59E0B', '6366F1'],
    fonts: {
      cjkHead: 'Microsoft YaHei',
      cjkBody: 'Microsoft YaHei',
      latinHead: 'Arial',
      latinBody: 'Calibri',
    },
    style: {
      chrome: 'swiss',
      header: 'swiss',
      cover: 'asymmetric',
      section: 'light_editorial',
      card: 'editorial_open',
      bullet: 'editorial_rows',
      closing: 'minimal_dark',
    },
  },
  consulting_clean: {
    key: 'consulting_clean',
    name: 'Consulting Clean',
    dark: false,
    bg: 'FFFFFF',
    primary: '1E3A5F',
    accent: '0284C7',
    ink: '0F172A',
    muted: '475569',
    cardBg: 'F8FAFC',
    cardBorder: 'CBD5E1',
    subtleBg: 'F1F5F9',
    closingBg: '1E3A5F',
    closingInk: 'FFFFFF',
    closingMuted: 'CBD5E1',
    chartColors: ['1E3A5F', '0284C7', '0F766E', 'D97706', '64748B', '6366F1'],
    fonts: {
      cjkHead: 'Microsoft YaHei',
      cjkBody: 'Microsoft YaHei',
      latinHead: 'Calibri',
      latinBody: 'Calibri',
    },
    style: {
      chrome: 'consulting',
      header: 'action_title',
      cover: 'executive_band',
      section: 'split_dark',
      card: 'flat_tinted',
      bullet: 'structured_list',
      closing: 'consulting_band',
    },
  },
  navy_teal: {
    key: 'navy_teal',
    name: 'Executive Sandwich',
    dark: false,
    bg: 'F7F9FB',
    primary: '1E3A5F',
    accent: '0D9488',
    ink: '0F172A',
    muted: '64748B',
    cardBg: 'FFFFFF',
    cardBorder: 'DCE4EE',
    subtleBg: 'EBF2F7',
    closingBg: '0F1D32',
    closingInk: 'FFFFFF',
    closingMuted: 'CBD5E1',
    chartColors: ['1E3A5F', '0D9488', '0EA5E9', 'F59E0B', '6366F1', 'EC4899'],
    fonts: {
      cjkHead: 'Microsoft YaHei',
      cjkBody: 'Microsoft YaHei',
      latinHead: 'Calibri',
      latinBody: 'Calibri',
    },
    style: {
      chrome: 'sandwich',
      header: 'clean_eyebrow',
      cover: 'dark_executive',
      section: 'dark_full',
      card: 'soft_elevated',
      bullet: 'clean_rows',
      closing: 'dark_center',
    },
  },
  dark_tech: {
    key: 'dark_tech',
    name: 'Dark Tech Bento',
    dark: true,
    bg: '0B1120',
    primary: '38BDF8',
    accent: '818CF8',
    ink: 'F8FAFC',
    muted: '94A3B8',
    cardBg: '131C31',
    cardBorder: '263554',
    subtleBg: '17223B',
    closingBg: '070C18',
    closingInk: 'FFFFFF',
    closingMuted: '94A3B8',
    chartColors: ['38BDF8', '818CF8', '2DD4BF', 'FBBF24', 'F472B6', '34D399'],
    fonts: {
      cjkHead: 'Microsoft YaHei',
      cjkBody: 'Microsoft YaHei',
      latinHead: 'Arial',
      latinBody: 'Calibri',
    },
    style: {
      chrome: 'bento_dark',
      header: 'tech_tag',
      cover: 'tech_hero',
      section: 'dark_bento',
      card: 'bento_tile',
      bullet: 'bento_rows',
      closing: 'dark_bento',
    },
  },
  editorial_warm: {
    key: 'editorial_warm',
    name: 'Editorial Warm',
    dark: false,
    bg: 'FAF6F0',
    primary: '7C2D12',
    accent: 'B45309',
    ink: '1C1917',
    muted: '78716C',
    cardBg: 'FFFFFF',
    cardBorder: 'DDD2C4',
    subtleBg: 'F2EAE0',
    closingBg: '291F1A',
    closingInk: 'FAF6F0',
    closingMuted: 'D6CBC0',
    chartColors: ['7C2D12', 'B45309', '2F5D50', '9A3412', '57534E', 'D97706'],
    fonts: {
      cjkHead: 'SimSun',
      cjkBody: 'Microsoft YaHei',
      latinHead: 'Georgia',
      latinBody: 'Calibri',
    },
    style: {
      chrome: 'magazine',
      header: 'editorial_serif',
      cover: 'magazine_centered',
      section: 'warm_editorial',
      card: 'editorial_open',
      bullet: 'editorial_rows',
      closing: 'warm_editorial',
    },
  },
  pitch_bold: {
    key: 'pitch_bold',
    name: 'Pitch Bold',
    dark: false,
    bg: 'F8FAFC',
    primary: '1E1B4B',
    accent: 'F97316',
    ink: '0F172A',
    muted: '475569',
    cardBg: 'FFFFFF',
    cardBorder: 'E2E8F0',
    subtleBg: 'EEF2FF',
    closingBg: '1E1B4B',
    closingInk: 'FFFFFF',
    closingMuted: 'C7D2FE',
    chartColors: ['F97316', '1E1B4B', '4F46E5', '0EA5E9', '10B981', 'EC4899'],
    fonts: {
      cjkHead: 'SimHei',
      cjkBody: 'Microsoft YaHei',
      latinHead: 'Arial',
      latinBody: 'Calibri',
    },
    style: {
      chrome: 'pitch',
      header: 'bold_impact',
      cover: 'bold_split',
      section: 'bold_indigo',
      card: 'bold_contrast',
      bullet: 'bold_blocks',
      closing: 'bold_indigo',
    },
  },
  gov_red: {
    key: 'gov_red',
    name: 'Government Formal',
    dark: false,
    bg: 'FCFCFD',
    primary: '991B1B',
    accent: 'B45309',
    ink: '111827',
    muted: '4B5563',
    cardBg: 'FFFFFF',
    cardBorder: 'D1D5DB',
    subtleBg: 'FEF2F2',
    closingBg: '7F1D1D',
    closingInk: 'FFFFFF',
    closingMuted: 'FECACA',
    chartColors: ['991B1B', 'B45309', '1E3A5F', '0F766E', '4B5563', 'DC2626'],
    fonts: {
      cjkHead: 'SimHei',
      cjkBody: 'Microsoft YaHei',
      latinHead: 'Cambria',
      latinBody: 'Calibri',
    },
    style: {
      chrome: 'gov_formal',
      header: 'formal_centered',
      cover: 'gov_ceremonial',
      section: 'gov_crimson',
      card: 'formal_framed',
      bullet: 'formal_list',
      closing: 'gov_crimson',
    },
  },
}

const THEME_ALIASES = {
  swiss_minimal: 'minimal_light',
  swiss: 'minimal_light',
  minimal: 'minimal_light',
  light: 'minimal_light',
  consulting: 'consulting_clean',
  mckinsey: 'consulting_clean',
  analyst: 'consulting_clean',
  corporate: 'navy_teal',
  business: 'navy_teal',
  executive: 'navy_teal',
  executive_sandwich: 'navy_teal',
  tech: 'dark_tech',
  dark: 'dark_tech',
  tech_bento: 'dark_tech',
  bento: 'dark_tech',
  editorial: 'editorial_warm',
  magazine: 'editorial_warm',
  magazine_editorial: 'editorial_warm',
  warm: 'editorial_warm',
  pitch: 'pitch_bold',
  bold_pitch: 'pitch_bold',
  startup: 'pitch_bold',
  official: 'gov_red',
  gov: 'gov_red',
  gov_formal: 'gov_red',
}

/* =========================== COLOR & TEXT UTILITIES =========================== */

function hex6(raw, fallback) {
  if (typeof raw !== 'string') return fallback
  const cleaned = raw.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase()
  }
  return fallback
}

function hexToRgb(h) {
  const clean = hex6(h, '000000')
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ]
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)))
  return [clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
}

function isDarkHex(h) {
  const [r, g, b] = hexToRgb(h)
  return 0.299 * r + 0.587 * g + 0.114 * b < 128
}

function mixHex(hexA, hexB, ratioB) {
  const [r1, g1, b1] = hexToRgb(hexA)
  const [r2, g2, b2] = hexToRgb(hexB)
  const t = Math.max(0, Math.min(1, ratioB))
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t)
}

function cleanText(val) {
  return String(val ?? '').trim()
}

function visualUnits(text) {
  let units = 0
  for (const ch of String(text || '')) {
    const code = ch.codePointAt(0) || 0
    units += code > 0x2e80 ? 1.85 : 1.0
  }
  return units
}

function fitFontSize(text, boxW, boxH, maxPt, minPt, lineHeight = 1.35) {
  const s = String(text || '').trim()
  if (!s) return maxPt
  const paragraphs = s.split(/\r?\n/)
  for (let pt = maxPt; pt >= minPt; pt -= 1) {
    const charsPerLine = Math.max(4, (boxW * 72) / (pt * 0.56))
    let totalLines = 0
    for (const p of paragraphs) {
      totalLines += Math.max(1, Math.ceil(visualUnits(p) / charsPerLine))
    }
    const neededH = (totalLines * pt * lineHeight) / 72
    if (neededH <= boxH * 0.96) {
      return pt
    }
  }
  return minPt
}

function deckHasCJK(req) {
  const sample = [
    req.title,
    req.subtitle,
    req.footer_text,
    ...(Array.isArray(req.slides)
      ? req.slides.slice(0, 6).flatMap((s) => [s?.title, s?.subtitle, ...(s?.bullets || []).slice(0, 2)])
      : []),
  ]
    .filter(Boolean)
    .join(' ')
  return /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(sample)
}

function makeSoftShadow(isDark) {
  return {
    type: 'outer',
    color: isDark ? '000000' : '0F172A',
    opacity: isDark ? 0.32 : 0.06,
    blur: 7,
    offset: 2,
    angle: 90,
  }
}

function normalizeImageData(raw) {
  const s = cleanText(raw)
  if (!s) return ''
  if (s.startsWith('data:') || s.startsWith('image/')) return s
  return `image/png;base64,${s}`
}

function resolveTheme(req) {
  const rawKey = String(req.theme_preset || '')
    .trim()
    .toLowerCase()
    .replaceAll('-', '_')
  const aliased = THEME_ALIASES[rawKey] || rawKey
  let base = DESIGN_SYSTEMS[aliased]
  if (!base) {
    const customBg = hex6(req.background_color, '')
    if (customBg) {
      base = isDarkHex(customBg) ? DESIGN_SYSTEMS.dark_tech : DESIGN_SYSTEMS.minimal_light
    } else if (hex6(req.primary_color, '') || hex6(req.accent_color, '')) {
      base = DESIGN_SYSTEMS.minimal_light
    } else {
      base = DESIGN_SYSTEMS.consulting_clean
    }
  }

  const primary = hex6(req.primary_color, base.primary)
  const accent = hex6(req.accent_color, base.accent)
  const customBg = hex6(req.background_color, '')
  const bg = customBg || base.bg
  const dark = isDarkHex(bg)

  // Auto-adapt surface & typography colors whenever caller provides custom light/dark bg
  let ink = base.ink
  let muted = base.muted
  let cardBg = base.cardBg
  let cardBorder = base.cardBorder
  let subtleBg = base.subtleBg
  let closingBg = base.closingBg
  let closingInk = base.closingInk
  let closingMuted = base.closingMuted

  if (customBg) {
    if (dark) {
      ink = 'F8FAFC'
      muted = '94A3B8'
      cardBg = mixHex(bg, 'FFFFFF', 0.07)
      subtleBg = mixHex(bg, 'FFFFFF', 0.11)
      cardBorder = mixHex(bg, 'FFFFFF', 0.2)
      closingBg = mixHex(bg, '000000', 0.25)
      closingInk = 'FFFFFF'
      closingMuted = 'CBD5E1'
    } else {
      ink = '0F172A'
      muted = '57534E'
      cardBg = bg === 'FFFFFF' ? 'F8FAFC' : 'FFFFFF'
      subtleBg = mixHex(bg, primary, 0.07)
      cardBorder = mixHex(bg, '0F172A', 0.14)
      closingBg = isDarkHex(primary) ? primary : '111827'
      closingInk = 'FFFFFF'
      closingMuted = 'CBD5E1'
    }
  } else if (hex6(req.primary_color, '') && !dark) {
    // Harmonize dark cover/closing with custom primary when primary is suitably dark
    if (isDarkHex(primary) && (base.key === 'navy_teal' || base.key === 'consulting_clean' || base.key === 'pitch_bold' || base.key === 'gov_red')) {
      closingBg = mixHex(primary, '000000', 0.18)
    }
    subtleBg = mixHex(bg, primary, 0.06)
  }

  // Ensure primary/accent remain legible on dark surface
  const effectivePrimary = dark && isDarkHex(primary) ? mixHex(primary, 'FFFFFF', 0.45) : primary
  const effectiveAccent = dark && isDarkHex(accent) ? mixHex(accent, 'FFFFFF', 0.4) : accent

  const isCJK = deckHasCJK(req)
  const bodyFont = cleanText(req.font_face) || (isCJK ? base.fonts.cjkBody : base.fonts.latinBody)
  const headingFont =
    cleanText(req.heading_font) ||
    cleanText(req.font_face) ||
    (isCJK ? base.fonts.cjkHead : base.fonts.latinHead)

  const chartColors = [effectivePrimary, effectiveAccent, ...base.chartColors.slice(2)]

  return {
    ...base,
    dark,
    isCJK,
    bg,
    primary: effectivePrimary,
    rawPrimary: primary,
    accent: effectiveAccent,
    ink,
    muted,
    cardBg,
    cardBorder,
    subtleBg,
    closingBg,
    closingInk,
    closingMuted,
    bodyFont,
    headingFont,
    chartColors,
    style: { ...base.style },
  }
}

// Per-slide surface override (`spec.surface: "dark" | "light"`)
function surfaceTheme(theme, specSurface) {
  const s = cleanText(specSurface).toLowerCase()
  if (s !== 'dark' && s !== 'light') return theme
  const wantDark = s === 'dark'
  if (wantDark === theme.dark) return theme
  if (wantDark) {
    const bg = theme.closingBg
    return {
      ...theme,
      dark: true,
      bg,
      ink: theme.closingInk,
      muted: theme.closingMuted,
      cardBg: mixHex(bg, 'FFFFFF', 0.08),
      subtleBg: mixHex(bg, 'FFFFFF', 0.12),
      cardBorder: mixHex(bg, 'FFFFFF', 0.22),
      primary: isDarkHex(theme.primary) ? mixHex(theme.primary, 'FFFFFF', 0.52) : theme.primary,
      accent: isDarkHex(theme.accent) ? mixHex(theme.accent, 'FFFFFF', 0.45) : theme.accent,
    }
  }
  return {
    ...theme,
    dark: false,
    bg: 'FFFFFF',
    ink: '0F172A',
    muted: '475569',
    cardBg: 'F8FAFC',
    subtleBg: 'F1F5F9',
    cardBorder: 'CBD5E1',
  }
}

/* =========================== LAYOUT NORMALIZATION =========================== */

function normalizeSlideLayout(slide, idx, total) {
  const raw = cleanText(slide.layout).toLowerCase().replaceAll('_', '-')
  const aliases = {
    title: 'title',
    cover: 'title',
    agenda: 'agenda',
    toc: 'agenda',
    contents: 'agenda',
    section: 'section',
    'cards-grid': 'cards-grid',
    cards: 'cards-grid',
    'kpi-metrics': 'kpi-metrics',
    kpi: 'kpi-metrics',
    metrics: 'kpi-metrics',
    'two-column': 'two-column',
    comparison: 'comparison',
    compare: 'comparison',
    vs: 'comparison',
    bullets: 'bullets',
    timeline: 'timeline',
    steps: 'timeline',
    process: 'timeline',
    table: 'table',
    chart: 'chart',
    'image-text': 'image-right',
    'image-right': 'image-right',
    'image-left': 'image-left',
    'hero-image': 'hero-image',
    'full-image': 'hero-image',
    image: 'hero-image',
    'split-bleed': 'split-bleed',
    quote: 'quote',
    'quote-data': 'quote',
    closing: 'closing',
    ending: 'closing',
    'thank-you': 'closing',
  }
  if (aliases[raw]) return aliases[raw]

  if (slide.chart && Array.isArray(slide.chart.series) && slide.chart.series.length > 0) {
    return 'chart'
  }
  if (slide.table && (slide.table.headers?.length || slide.table.rows?.length)) {
    return 'table'
  }
  if (cleanText(slide.image_base64)) {
    return idx === 0 ? 'title' : 'image-right'
  }
  if (Array.isArray(slide.cards) && slide.cards.length > 0) {
    return 'cards-grid'
  }
  if (Array.isArray(slide.metrics) && slide.metrics.length > 0) {
    return 'kpi-metrics'
  }
  if (Array.isArray(slide.columns) && slide.columns.length > 0) {
    return 'two-column'
  }
  if (Array.isArray(slide.steps) && slide.steps.length > 0) {
    return 'timeline'
  }
  if (slide.quote && cleanText(slide.quote.text)) {
    return 'quote'
  }
  if (idx === 0) return 'title'
  if (idx === total - 1 && /谢谢|感谢|致谢|thank|q&a|尾页|结束/i.test(cleanText(slide.title))) {
    return 'closing'
  }
  return 'bullets'
}

/* =========================== DESIGN-SYSTEM CHROME =========================== */

function drawFooter(slide, theme, opts) {
  const { slideNum, totalSlides, footerText, isDarkSurface, hideFooter } = opts
  if (hideFooter) return

  const chrome = theme.style.chrome
  const footerColor = isDarkSurface ? theme.closingMuted : theme.muted
  const ruleColor = isDarkSurface ? 'FFFFFF' : theme.cardBorder
  const ruleTrans = isDarkSurface ? 82 : 35

  if (chrome === 'magazine') {
    // Editorial centered folio: — 02 —
    const folio = `—  ${String(slideNum).padStart(2, '0')}  —`
    slide.addText(folio, {
      x: 5.2,
      y: 6.96,
      w: 2.933,
      h: 0.26,
      align: 'center',
      fontFace: theme.headingFont,
      fontSize: 9.5,
      color: footerColor,
      margin: 0,
      isTextBox: true,
    })
    return
  }

  if (chrome === 'gov_formal') {
    slide.addShape(opts.pres.ShapeType.line, {
      x: 0.72,
      y: 6.84,
      w: SLIDE_W - 1.44,
      h: 0,
      line: { color: isDarkSurface ? theme.accent : theme.primary, width: 0.9, transparency: isDarkSurface ? 45 : 65 },
    })
    if (footerText) {
      slide.addText(footerText, {
        x: 0.72,
        y: 6.96,
        w: 8.6,
        h: 0.24,
        fontFace: theme.bodyFont,
        fontSize: 8.5,
        color: footerColor,
        margin: 0,
        isTextBox: true,
      })
    }
    const pageLabel = theme.isCJK ? `第 ${slideNum} 页 / 共 ${totalSlides} 页` : `${slideNum} / ${totalSlides}`
    slide.addText(pageLabel, {
      x: 9.8,
      y: 6.96,
      w: 2.81,
      h: 0.24,
      align: 'right',
      fontFace: theme.bodyFont,
      fontSize: 8.5,
      color: footerColor,
      margin: 0,
      isTextBox: true,
    })
    return
  }

  // Swiss / Consulting / Sandwich / Bento / Pitch clean whisper-quiet footer
  if (chrome === 'swiss' || chrome === 'consulting' || chrome === 'sandwich') {
    slide.addShape(opts.pres.ShapeType.line, {
      x: 0.72,
      y: 6.86,
      w: SLIDE_W - 1.44,
      h: 0,
      line: { color: ruleColor, width: 0.6, transparency: ruleTrans },
    })
  }
  if (footerText) {
    slide.addText(footerText, {
      x: 0.72,
      y: 6.98,
      w: 8.8,
      h: 0.24,
      fontFace: theme.bodyFont,
      fontSize: 8.5,
      color: footerColor,
      margin: 0,
      isTextBox: true,
    })
  }
  slide.addText(`${String(slideNum).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`, {
    x: 11.2,
    y: 6.98,
    w: 1.41,
    h: 0.24,
    align: 'right',
    fontFace: theme.bodyFont,
    fontSize: 8.5,
    bold: chrome === 'swiss' || chrome === 'pitch',
    color: footerColor,
    margin: 0,
    isTextBox: true,
  })
}

function drawCanvasChrome(pres, slide, theme, opts) {
  const { isContent, isDarkSurface, footerText, deckTitle } = opts
  const bgColor = !isContent && isDarkSurface ? theme.closingBg : theme.bg
  slide.background = { color: bgColor }

  const chrome = theme.style.chrome

  if (chrome === 'bento_dark') {
    // Soft ambient geometric panel in upper-right corner (clamped strictly inside canvas)
    slide.addShape(pres.ShapeType.roundRect, {
      x: 8.75,
      y: 0.18,
      w: 4.4,
      h: 3.1,
      rectRadius: 0.25,
      fill: { color: theme.primary, transparency: 94 },
      line: { color: theme.primary, transparency: 100 },
    })
    if (!isContent) {
      slide.addShape(pres.ShapeType.roundRect, {
        x: 0.18,
        y: 4.35,
        w: 3.8,
        h: 2.95,
        rectRadius: 0.25,
        fill: { color: theme.accent, transparency: 94 },
        line: { color: theme.accent, transparency: 100 },
      })
    }
  } else if (chrome === 'magazine' && isContent && !isDarkSurface) {
    // Magazine running masthead hairline at top
    const masthead = cleanText(deckTitle) || cleanText(footerText) || 'EDITORIAL'
    slide.addText(masthead.toUpperCase(), {
      x: 0.72,
      y: 0.24,
      w: 7.5,
      h: 0.22,
      fontFace: theme.bodyFont,
      fontSize: 8,
      color: theme.muted,
      charSpacing: 1.4,
      margin: 0,
      isTextBox: true,
    })
    slide.addShape(pres.ShapeType.line, {
      x: 0.72,
      y: 0.5,
      w: SLIDE_W - 1.44,
      h: 0,
      line: { color: theme.cardBorder, width: 0.6 },
    })
  } else if (chrome === 'gov_formal' && !isDarkSurface) {
    // Dignified double ceremonial top hairline (crimson + gold)
    slide.addShape(pres.ShapeType.line, {
      x: 0.72,
      y: 0.3,
      w: SLIDE_W - 1.44,
      h: 0,
      line: { color: theme.primary, width: 1.6 },
    })
    slide.addShape(pres.ShapeType.line, {
      x: 0.72,
      y: 0.36,
      w: SLIDE_W - 1.44,
      h: 0,
      line: { color: theme.accent, width: 0.65 },
    })
  } else if (chrome === 'swiss' && isContent && !isDarkSurface) {
    // Crisp thin Swiss top margin hairline
    slide.addShape(pres.ShapeType.line, {
      x: 0.72,
      y: 0.34,
      w: SLIDE_W - 1.44,
      h: 0,
      line: { color: theme.cardBorder, width: 0.5 },
    })
  }

  drawFooter(slide, theme, { ...opts, pres })
}

/* =========================== DESIGN-SYSTEM HEADERS =========================== */

function drawSlideHeader(pres, slide, theme, spec) {
  const headerStyle = theme.style.header
  const kicker = cleanText(spec.kicker)
  const title = cleanText(spec.title) || 'Overview'
  const sub = cleanText(spec.subtitle)

  if (headerStyle === 'swiss') {
    if (kicker) {
      slide.addText(kicker.toUpperCase(), {
        x: 0.72,
        y: 0.44,
        w: 8.5,
        h: 0.24,
        fontFace: theme.bodyFont,
        fontSize: 9,
        bold: true,
        color: theme.accent,
        charSpacing: 1.8,
        margin: 0,
        isTextBox: true,
      })
    }
    const titleY = kicker ? 0.68 : 0.48
    const titlePt = fitFontSize(title, 11.89, 0.62, 28, 19)
    slide.addText(title, {
      x: 0.72,
      y: titleY,
      w: 11.89,
      h: 0.62,
      fontFace: theme.headingFont,
      fontSize: titlePt,
      bold: true,
      color: theme.ink,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })
    let bottomY = titleY + 0.66
    if (sub) {
      slide.addText(sub, {
        x: 0.72,
        y: bottomY,
        w: 11.89,
        h: 0.32,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(sub, 11.89, 0.32, 12.5, 10),
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
      bottomY += 0.38
    }
    slide.addShape(pres.ShapeType.line, {
      x: 0.72,
      y: bottomY + 0.04,
      w: SLIDE_W - 1.44,
      h: 0,
      line: { color: theme.ink, width: 0.75, transparency: 78 },
    })
    return bottomY + 0.18
  }

  if (headerStyle === 'action_title') {
    // Consulting Action Title: compact takeaway headline + crisp horizontal divider
    if (kicker) {
      slide.addText(kicker.toUpperCase(), {
        x: 0.72,
        y: 0.34,
        w: 6.0,
        h: 0.22,
        fontFace: theme.bodyFont,
        fontSize: 8.5,
        bold: true,
        color: theme.accent,
        charSpacing: 1.4,
        margin: 0,
        isTextBox: true,
      })
    }
    const titleY = kicker ? 0.56 : 0.4
    const titlePt = fitFontSize(title, 11.89, 0.62, 23, 17, 1.2)
    slide.addText(title, {
      x: 0.72,
      y: titleY,
      w: 11.89,
      h: 0.62,
      fontFace: theme.headingFont,
      fontSize: titlePt,
      bold: true,
      color: theme.primary,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })
    let bottomY = titleY + 0.64
    if (sub) {
      slide.addText(sub, {
        x: 0.72,
        y: bottomY,
        w: 11.89,
        h: 0.3,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(sub, 11.89, 0.3, 11.5, 9.5),
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
      bottomY += 0.34
    }
    slide.addShape(pres.ShapeType.line, {
      x: 0.72,
      y: bottomY + 0.04,
      w: SLIDE_W - 1.44,
      h: 0,
      line: { color: theme.primary, width: 0.9, transparency: 72 },
    })
    return bottomY + 0.18
  }

  if (headerStyle === 'tech_tag') {
    let titleY = 0.48
    if (kicker) {
      const kText = kicker.toUpperCase()
      const kw = Math.min(4.6, Math.max(1.2, visualUnits(kText) * 0.095 + 0.42))
      slide.addShape(pres.ShapeType.roundRect, {
        x: 0.72,
        y: 0.38,
        w: kw,
        h: 0.28,
        rectRadius: 0.45,
        fill: { color: theme.primary, transparency: 85 },
        line: { color: theme.primary, width: 0.8, transparency: 55 },
      })
      slide.addText(kText, {
        x: 0.82,
        y: 0.39,
        w: kw - 0.2,
        h: 0.26,
        align: 'center',
        valign: 'middle',
        fontFace: theme.bodyFont,
        fontSize: 8.5,
        bold: true,
        color: theme.primary,
        charSpacing: 1.2,
        margin: 0,
        isTextBox: true,
      })
      titleY = 0.74
    }
    slide.addText(title, {
      x: 0.72,
      y: titleY,
      w: 11.89,
      h: 0.6,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, 11.89, 0.6, 26, 18),
      bold: true,
      color: theme.ink,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })
    if (sub) {
      slide.addText(sub, {
        x: 0.72,
        y: titleY + 0.62,
        w: 11.89,
        h: 0.34,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(sub, 11.89, 0.34, 12, 10),
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
      return titleY + 1.06
    }
    return titleY + 0.76
  }

  if (headerStyle === 'editorial_serif') {
    const startY = 0.64
    if (kicker) {
      slide.addText(kicker.toUpperCase(), {
        x: 0.72,
        y: startY,
        w: 8.0,
        h: 0.24,
        fontFace: theme.bodyFont,
        fontSize: 9,
        bold: true,
        color: theme.accent,
        charSpacing: 2.0,
        margin: 0,
        isTextBox: true,
      })
    }
    const titleY = kicker ? startY + 0.26 : startY
    slide.addText(title, {
      x: 0.72,
      y: titleY,
      w: 11.89,
      h: 0.66,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, 11.89, 0.66, 28, 19),
      bold: true,
      color: theme.ink,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })
    if (sub) {
      slide.addText(sub, {
        x: 0.72,
        y: titleY + 0.68,
        w: 10.6,
        h: 0.34,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(sub, 10.6, 0.34, 12.5, 10),
        color: theme.muted,
        italic: !theme.isCJK,
        margin: 0,
        isTextBox: true,
      })
      return titleY + 1.14
    }
    return titleY + 0.84
  }

  if (headerStyle === 'formal_centered') {
    const titleY = kicker ? 0.74 : 0.56
    if (kicker) {
      slide.addText(kicker, {
        x: 0.72,
        y: 0.48,
        w: 11.89,
        h: 0.24,
        fontFace: theme.bodyFont,
        fontSize: 9.5,
        bold: true,
        color: theme.accent,
        margin: 0,
        isTextBox: true,
      })
    }
    slide.addText(title, {
      x: 0.72,
      y: titleY,
      w: 11.89,
      h: 0.58,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, 11.89, 0.58, 25, 18),
      bold: true,
      color: theme.primary,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })
    if (sub) {
      slide.addText(sub, {
        x: 0.72,
        y: titleY + 0.6,
        w: 11.89,
        h: 0.32,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(sub, 11.89, 0.32, 12, 10),
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
      return titleY + 1.04
    }
    return titleY + 0.74
  }

  // clean_eyebrow (navy_teal) & bold_impact (pitch_bold): clean typography, ZERO AI accent pill!
  const isBold = headerStyle === 'bold_impact'
  if (kicker) {
    slide.addText(kicker.toUpperCase(), {
      x: 0.72,
      y: 0.42,
      w: 8.5,
      h: 0.24,
      fontFace: theme.bodyFont,
      fontSize: isBold ? 10 : 9.5,
      bold: true,
      color: theme.accent,
      charSpacing: 1.6,
      margin: 0,
      isTextBox: true,
    })
  }
  const titleY = kicker ? 0.68 : 0.46
  slide.addText(title, {
    x: 0.72,
    y: titleY,
    w: 11.89,
    h: 0.64,
    fontFace: theme.headingFont,
    fontSize: fitFontSize(title, 11.89, 0.64, isBold ? 29 : 26, 18),
    bold: true,
    color: theme.ink,
    margin: 0,
    valign: 'middle',
    isTextBox: true,
  })
  if (sub) {
    slide.addText(sub, {
      x: 0.72,
      y: titleY + 0.66,
      w: 11.89,
      h: 0.34,
      fontFace: theme.bodyFont,
      fontSize: fitFontSize(sub, 11.89, 0.34, 12.5, 10),
      color: theme.muted,
      margin: 0,
      isTextBox: true,
    })
    return titleY + 1.12
  }
  return titleY + 0.8
}

/* =========================== SHARED SURFACE PRIMITIVES =========================== */

function drawCardSurface(pres, slide, theme, rect, opts = {}) {
  const { x, y, w, h } = rect
  const style = theme.style.card
  const accentColor = opts.accentColor || theme.accent
  const inverted = Boolean(opts.inverted)

  if (inverted) {
    slide.addShape(pres.ShapeType.roundRect, {
      x,
      y,
      w,
      h,
      rectRadius: style === 'formal_framed' || style === 'flat_tinted' ? 0.03 : 0.08,
      fill: { color: theme.rawPrimary || theme.primary },
      line: { color: theme.rawPrimary || theme.primary, transparency: 100 },
    })
    return { textColor: 'FFFFFF', mutedColor: 'E2E8F0', accentColor: theme.accent, isInverted: true }
  }

  if (style === 'editorial_open') {
    // Borderless open editorial grid: crisp top hairline rule, NO card rectangle!
    slide.addShape(pres.ShapeType.line, {
      x,
      y,
      w,
      h: 0,
      line: { color: opts.highlight ? accentColor : theme.cardBorder, width: opts.highlight ? 2.0 : 1.0 },
    })
    return { textColor: theme.ink, mutedColor: theme.muted, accentColor, isInverted: false }
  }

  if (style === 'flat_tinted') {
    slide.addShape(pres.ShapeType.roundRect, {
      x,
      y,
      w,
      h,
      rectRadius: 0.03,
      fill: { color: opts.highlight ? theme.subtleBg : theme.cardBg },
      line: { color: opts.highlight ? accentColor : theme.cardBorder, width: opts.highlight ? 1.2 : 0.75 },
    })
    return { textColor: theme.ink, mutedColor: theme.muted, accentColor, isInverted: false }
  }

  if (style === 'bento_tile') {
    slide.addShape(pres.ShapeType.roundRect, {
      x,
      y,
      w,
      h,
      rectRadius: 0.12,
      fill: { color: theme.cardBg },
      line: { color: opts.highlight ? accentColor : theme.cardBorder, width: opts.highlight ? 1.3 : 0.9, transparency: opts.highlight ? 30 : 25 },
    })
    return { textColor: theme.ink, mutedColor: theme.muted, accentColor, isInverted: false }
  }

  if (style === 'formal_framed') {
    slide.addShape(pres.ShapeType.roundRect, {
      x,
      y,
      w,
      h,
      rectRadius: 0.02,
      fill: { color: theme.cardBg },
      line: { color: opts.highlight ? theme.primary : theme.cardBorder, width: opts.highlight ? 1.2 : 0.85 },
    })
    return { textColor: theme.ink, mutedColor: theme.muted, accentColor, isInverted: false }
  }

  // soft_elevated (navy_teal) & bold_contrast (pitch_bold): clean modern card, NO AI top stripe!
  slide.addShape(pres.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: theme.cardBg },
    line: { color: opts.highlight ? accentColor : theme.cardBorder, width: opts.highlight ? 1.3 : 0.75 },
    shadow: makeSoftShadow(theme.dark),
  })
  return { textColor: theme.ink, mutedColor: theme.muted, accentColor, isInverted: false }
}

/* =========================== COVER (TITLE) RENDERER =========================== */

function renderTitleSlide(pres, slide, theme, spec, req, ctx) {
  const kicker = cleanText(spec.kicker)
  const title = cleanText(spec.title) || cleanText(req.title) || 'Presentation'
  const subtitle = cleanText(spec.subtitle) || cleanText(req.subtitle)
  const meta = [cleanText(req.author), cleanText(spec.meta)].filter(Boolean).join('  ·  ')
  const imgData = normalizeImageData(spec.image_base64)
  const requestedVariant = cleanText(spec.variant || req.cover_variant).toLowerCase().replaceAll('_', '-')

  // 1. Image-backed Cover (when cover slide provides image_asset_id / image_base64)
  if (imgData) {
    if (requestedVariant === 'full-bleed' || requestedVariant === 'hero') {
      slide.background = { color: '0A0F1A' }
      slide.addImage({
        data: imgData,
        x: 0,
        y: 0,
        w: SLIDE_W,
        h: SLIDE_H,
        sizing: { type: 'cover', w: SLIDE_W, h: SLIDE_H },
      })
      // Readability dark gradient-feel scrim
      slide.addShape(pres.ShapeType.rect, {
        x: 0,
        y: 0,
        w: SLIDE_W,
        h: SLIDE_H,
        fill: { color: '0A0F1A', transparency: 40 },
        line: { color: '0A0F1A', transparency: 100 },
      })
      if (kicker) {
        slide.addText(kicker.toUpperCase(), {
          x: 0.9,
          y: 1.9,
          w: 9.8,
          h: 0.34,
          fontFace: theme.bodyFont,
          fontSize: 11.5,
          bold: true,
          color: theme.accent,
          charSpacing: 2.2,
          margin: 0,
          isTextBox: true,
        })
      }
      slide.addText(title, {
        x: 0.9,
        y: 2.35,
        w: 10.6,
        h: 1.7,
        fontFace: theme.headingFont,
        fontSize: fitFontSize(title, 10.6, 1.7, 44, 28, 1.18),
        bold: true,
        color: 'FFFFFF',
        valign: 'middle',
        margin: 0,
        isTextBox: true,
      })
      if (subtitle) {
        slide.addText(subtitle, {
          x: 0.9,
          y: 4.2,
          w: 9.6,
          h: 0.85,
          fontFace: theme.bodyFont,
          fontSize: fitFontSize(subtitle, 9.6, 0.85, 17, 13),
          color: 'E2E8F0',
          margin: 0,
          isTextBox: true,
        })
      }
      if (meta) {
        slide.addText(meta, {
          x: 0.9,
          y: 6.55,
          w: 9.5,
          h: 0.34,
          fontFace: theme.bodyFont,
          fontSize: 11,
          color: 'CBD5E1',
          margin: 0,
          isTextBox: true,
        })
      }
      return
    }

    // Default split-image cover: left editorial typography + right edge-to-edge full-height image
    const isDark = theme.dark || theme.style.cover === 'dark_executive' || theme.style.cover === 'bold_split'
    const bgCol = isDark ? theme.closingBg : theme.bg
    const titleCol = isDark ? theme.closingInk : theme.ink
    const subCol = isDark ? theme.closingMuted : theme.muted
    slide.background = { color: bgCol }

    slide.addImage({
      data: imgData,
      x: 7.15,
      y: 0,
      w: SLIDE_W - 7.15,
      h: SLIDE_H,
      sizing: { type: 'cover', w: SLIDE_W - 7.15, h: SLIDE_H },
    })

    if (kicker) {
      slide.addText(kicker.toUpperCase(), {
        x: 0.82,
        y: 1.65,
        w: 5.8,
        h: 0.32,
        fontFace: theme.bodyFont,
        fontSize: 10.5,
        bold: true,
        color: theme.accent,
        charSpacing: 2.0,
        margin: 0,
        isTextBox: true,
      })
    }
    slide.addText(title, {
      x: 0.82,
      y: 2.1,
      w: 5.9,
      h: 2.0,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, 5.9, 2.0, 38, 24, 1.2),
      bold: true,
      color: titleCol,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
    if (subtitle) {
      slide.addText(subtitle, {
        x: 0.82,
        y: 4.25,
        w: 5.8,
        h: 1.0,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(subtitle, 5.8, 1.0, 15.5, 12, 1.4),
        color: subCol,
        margin: 0,
        isTextBox: true,
      })
    }
    if (meta) {
      slide.addShape(pres.ShapeType.line, {
        x: 0.82,
        y: 6.28,
        w: 2.4,
        h: 0,
        line: { color: theme.accent, width: 1.2 },
      })
      slide.addText(meta, {
        x: 0.82,
        y: 6.46,
        w: 5.8,
        h: 0.32,
        fontFace: theme.bodyFont,
        fontSize: 10.5,
        color: subCol,
        margin: 0,
        isTextBox: true,
      })
    }
    return
  }

  // 2. Design-System Specific Pure-Typographic Cover Compositions
  const coverStyle =
    requestedVariant === 'centered'
      ? 'magazine_centered'
      : requestedVariant === 'asymmetric'
        ? 'asymmetric'
        : theme.style.cover

  if (coverStyle === 'asymmetric') {
    // Swiss Minimal: crisp white canvas, top meta bar, bold lower-left display title
    drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: false, isDarkSurface: theme.dark, hideFooter: true })
    if (kicker) {
      slide.addText(kicker.toUpperCase(), {
        x: 0.82,
        y: 0.62,
        w: 6.0,
        h: 0.3,
        fontFace: theme.bodyFont,
        fontSize: 10,
        bold: true,
        color: theme.accent,
        charSpacing: 2.2,
        margin: 0,
        isTextBox: true,
      })
    }
    if (meta) {
      slide.addText(meta, {
        x: 7.2,
        y: 0.62,
        w: 5.3,
        h: 0.3,
        align: 'right',
        fontFace: theme.bodyFont,
        fontSize: 10,
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
    }
    slide.addShape(pres.ShapeType.line, {
      x: 0.82,
      y: 1.06,
      w: SLIDE_W - 1.64,
      h: 0,
      line: { color: theme.ink, width: 1.0, transparency: 78 },
    })
    slide.addText(title, {
      x: 0.82,
      y: 2.45,
      w: 11.4,
      h: 2.0,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, 11.4, 2.0, 46, 28, 1.15),
      bold: true,
      color: theme.ink,
      valign: 'bottom',
      margin: 0,
      isTextBox: true,
    })
    if (subtitle) {
      slide.addText(subtitle, {
        x: 0.82,
        y: 4.72,
        w: 9.8,
        h: 0.9,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(subtitle, 9.8, 0.9, 17, 13, 1.4),
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
    }
    slide.addText(ctx.footerText || '', {
      x: 0.82,
      y: 6.72,
      w: 8.5,
      h: 0.28,
      fontFace: theme.bodyFont,
      fontSize: 9,
      color: theme.muted,
      margin: 0,
      isTextBox: true,
    })
    return
  }

  if (coverStyle === 'executive_band') {
    // Consulting Clean: crisp white upper 60% title zone + solid deep primary lower 40% executive anchor
    slide.background = { color: theme.bg }
    const bandY = 4.55
    slide.addShape(pres.ShapeType.rect, {
      x: 0,
      y: bandY,
      w: SLIDE_W,
      h: SLIDE_H - bandY,
      fill: { color: theme.closingBg },
      line: { color: theme.closingBg, transparency: 100 },
    })
    if (kicker) {
      slide.addText(kicker.toUpperCase(), {
        x: 0.9,
        y: 1.05,
        w: 9.5,
        h: 0.32,
        fontFace: theme.bodyFont,
        fontSize: 10.5,
        bold: true,
        color: theme.accent,
        charSpacing: 2.0,
        margin: 0,
        isTextBox: true,
      })
    }
    slide.addText(title, {
      x: 0.9,
      y: 1.55,
      w: 11.4,
      h: 2.3,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, 11.4, 2.3, 42, 26, 1.18),
      bold: true,
      color: theme.ink,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
    if (subtitle) {
      slide.addText(subtitle, {
        x: 0.9,
        y: bandY + 0.52,
        w: 10.8,
        h: 0.95,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(subtitle, 10.8, 0.95, 17, 13, 1.4),
        color: theme.closingInk,
        margin: 0,
        isTextBox: true,
      })
    }
    const bottomMeta = meta || ctx.footerText
    if (bottomMeta) {
      slide.addText(bottomMeta, {
        x: 0.9,
        y: 6.66,
        w: 10.8,
        h: 0.3,
        fontFace: theme.bodyFont,
        fontSize: 10.5,
        color: theme.closingMuted,
        margin: 0,
        isTextBox: true,
      })
    }
    return
  }

  if (coverStyle === 'magazine_centered') {
    // Editorial Warm: refined thin inset border, centered serif display typography
    slide.background = { color: theme.bg }
    slide.addShape(pres.ShapeType.rect, {
      x: 0.48,
      y: 0.44,
      w: SLIDE_W - 0.96,
      h: SLIDE_H - 0.88,
      fill: { color: theme.bg, transparency: 100 },
      line: { color: theme.cardBorder, width: 0.85 },
    })
    if (kicker) {
      slide.addText(kicker.toUpperCase(), {
        x: 1.4,
        y: 1.2,
        w: SLIDE_W - 2.8,
        h: 0.32,
        align: 'center',
        fontFace: theme.bodyFont,
        fontSize: 10,
        bold: true,
        color: theme.accent,
        charSpacing: 3.0,
        margin: 0,
        isTextBox: true,
      })
    }
    slide.addText(title, {
      x: 1.2,
      y: 1.95,
      w: SLIDE_W - 2.4,
      h: 2.1,
      align: 'center',
      valign: 'middle',
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, SLIDE_W - 2.4, 2.1, 44, 28, 1.2),
      bold: true,
      color: theme.ink,
      margin: 0,
      isTextBox: true,
    })
    // Subtle delicate editorial rule (centered)
    slide.addShape(pres.ShapeType.line, {
      x: (SLIDE_W - 1.6) / 2,
      y: 4.28,
      w: 1.6,
      h: 0,
      line: { color: theme.accent, width: 1.1 },
    })
    if (subtitle) {
      slide.addText(subtitle, {
        x: 1.8,
        y: 4.58,
        w: SLIDE_W - 3.6,
        h: 0.9,
        align: 'center',
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(subtitle, SLIDE_W - 3.6, 0.9, 16, 12.5, 1.4),
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
    }
    const colophon = meta || ctx.footerText
    if (colophon) {
      slide.addText(colophon, {
        x: 1.8,
        y: 6.26,
        w: SLIDE_W - 3.6,
        h: 0.3,
        align: 'center',
        fontFace: theme.bodyFont,
        fontSize: 10,
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
    }
    return
  }

  if (coverStyle === 'gov_ceremonial') {
    // Formal Chinese Government/SOE Ceremonial Cover: symmetrical red+gold double rules, centered solemn layout
    slide.background = { color: theme.bg }
    slide.addShape(pres.ShapeType.line, {
      x: 0.82,
      y: 0.62,
      w: SLIDE_W - 1.64,
      h: 0,
      line: { color: theme.primary, width: 2.2 },
    })
    slide.addShape(pres.ShapeType.line, {
      x: 0.82,
      y: 0.72,
      w: SLIDE_W - 1.64,
      h: 0,
      line: { color: theme.accent, width: 0.85 },
    })
    slide.addShape(pres.ShapeType.line, {
      x: 0.82,
      y: 6.72,
      w: SLIDE_W - 1.64,
      h: 0,
      line: { color: theme.accent, width: 0.85 },
    })
    slide.addShape(pres.ShapeType.line, {
      x: 0.82,
      y: 6.82,
      w: SLIDE_W - 1.64,
      h: 0,
      line: { color: theme.primary, width: 2.2 },
    })

    if (kicker) {
      slide.addText(kicker, {
        x: 1.5,
        y: 1.4,
        w: SLIDE_W - 3.0,
        h: 0.36,
        align: 'center',
        fontFace: theme.bodyFont,
        fontSize: 12.5,
        bold: true,
        color: theme.accent,
        charSpacing: 1.8,
        margin: 0,
        isTextBox: true,
      })
    }
    slide.addText(title, {
      x: 1.1,
      y: 2.15,
      w: SLIDE_W - 2.2,
      h: 1.85,
      align: 'center',
      valign: 'middle',
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, SLIDE_W - 2.2, 1.85, 40, 26, 1.22),
      bold: true,
      color: theme.primary,
      margin: 0,
      isTextBox: true,
    })
    if (subtitle) {
      slide.addText(subtitle, {
        x: 1.6,
        y: 4.2,
        w: SLIDE_W - 3.2,
        h: 0.85,
        align: 'center',
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(subtitle, SLIDE_W - 3.2, 0.85, 17, 13, 1.4),
        color: theme.ink,
        margin: 0,
        isTextBox: true,
      })
    }
    const bottomInfo = meta || ctx.footerText
    if (bottomInfo) {
      slide.addText(bottomInfo, {
        x: 1.6,
        y: 5.75,
        w: SLIDE_W - 3.2,
        h: 0.38,
        align: 'center',
        fontFace: theme.bodyFont,
        fontSize: 12,
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
    }
    return
  }

  if (coverStyle === 'tech_hero') {
    // Dark Tech Bento Cover: obsidian canvas + subtle Bento geometric cluster on right
    drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: false, isDarkSurface: true, hideFooter: true })
    // Subtle dark Bento architectural tiles on right (pure dark-surface elevation, non-intrusive)
    slide.addShape(pres.ShapeType.roundRect, {
      x: 9.25,
      y: 0.9,
      w: 3.3,
      h: 2.55,
      rectRadius: 0.14,
      fill: { color: theme.cardBg },
      line: { color: theme.primary, width: 1.0, transparency: 55 },
    })
    slide.addShape(pres.ShapeType.roundRect, {
      x: 9.25,
      y: 3.72,
      w: 1.52,
      h: 2.85,
      rectRadius: 0.14,
      fill: { color: theme.primary, transparency: 88 },
      line: { color: theme.primary, width: 0.9, transparency: 50 },
    })
    slide.addShape(pres.ShapeType.roundRect, {
      x: 11.03,
      y: 3.72,
      w: 1.52,
      h: 2.85,
      rectRadius: 0.14,
      fill: { color: theme.accent, transparency: 86 },
      line: { color: theme.accent, width: 0.9, transparency: 50 },
    })

    if (kicker) {
      const kText = kicker.toUpperCase()
      const kw = Math.min(5.2, Math.max(1.5, visualUnits(kText) * 0.1 + 0.5))
      slide.addShape(pres.ShapeType.roundRect, {
        x: 0.85,
        y: 1.52,
        w: kw,
        h: 0.34,
        rectRadius: 0.45,
        fill: { color: theme.primary, transparency: 84 },
        line: { color: theme.primary, width: 0.9, transparency: 48 },
      })
      slide.addText(kText, {
        x: 0.95,
        y: 1.53,
        w: kw - 0.2,
        h: 0.32,
        align: 'center',
        valign: 'middle',
        fontFace: theme.bodyFont,
        fontSize: 9.5,
        bold: true,
        color: theme.primary,
        charSpacing: 1.4,
        margin: 0,
        isTextBox: true,
      })
    }
    slide.addText(title, {
      x: 0.85,
      y: 2.15,
      w: 7.9,
      h: 2.0,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, 7.9, 2.0, 42, 26, 1.18),
      bold: true,
      color: theme.ink,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
    if (subtitle) {
      slide.addText(subtitle, {
        x: 0.85,
        y: 4.3,
        w: 7.8,
        h: 0.95,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(subtitle, 7.8, 0.95, 16, 12.5, 1.4),
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
    }
    const bottomInfo = meta || ctx.footerText
    if (bottomInfo) {
      slide.addText(bottomInfo, {
        x: 0.85,
        y: 6.48,
        w: 7.8,
        h: 0.3,
        fontFace: theme.bodyFont,
        fontSize: 10,
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
    }
    return
  }

  if (coverStyle === 'bold_split') {
    // Pitch Bold Cover: deep indigo canvas + energetic right geometric mass + oversized punchy title
    slide.background = { color: theme.closingBg }
    slide.addShape(pres.ShapeType.rect, {
      x: 9.85,
      y: 0,
      w: SLIDE_W - 9.85,
      h: SLIDE_H,
      fill: { color: theme.accent },
      line: { color: theme.accent, transparency: 100 },
    })
    if (kicker) {
      slide.addText(kicker.toUpperCase(), {
        x: 0.92,
        y: 1.55,
        w: 8.2,
        h: 0.34,
        fontFace: theme.bodyFont,
        fontSize: 11,
        bold: true,
        color: theme.accent,
        charSpacing: 2.4,
        margin: 0,
        isTextBox: true,
      })
    }
    slide.addText(title, {
      x: 0.92,
      y: 2.08,
      w: 8.4,
      h: 2.15,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, 8.4, 2.15, 46, 28, 1.15),
      bold: true,
      color: 'FFFFFF',
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
    if (subtitle) {
      slide.addText(subtitle, {
        x: 0.92,
        y: 4.45,
        w: 8.2,
        h: 0.95,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(subtitle, 8.2, 0.95, 17, 13, 1.4),
        color: theme.closingMuted,
        margin: 0,
        isTextBox: true,
      })
    }
    const bottomInfo = meta || ctx.footerText
    if (bottomInfo) {
      slide.addText(bottomInfo, {
        x: 0.92,
        y: 6.45,
        w: 8.2,
        h: 0.32,
        fontFace: theme.bodyFont,
        fontSize: 10.5,
        color: theme.closingMuted,
        margin: 0,
        isTextBox: true,
      })
    }
    return
  }

  // Default: dark_executive (Executive Sandwich cover — deep navy, clean asymmetric layout, no left bar!)
  slide.background = { color: theme.closingBg }
  slide.addShape(pres.ShapeType.rect, {
    x: 8.9,
    y: 0,
    w: SLIDE_W - 8.9,
    h: SLIDE_H,
    fill: { color: theme.accent, transparency: 91 },
    line: { color: theme.accent, transparency: 100 },
  })
  if (kicker) {
    slide.addText(kicker.toUpperCase(), {
      x: 0.95,
      y: 1.72,
      w: 9.0,
      h: 0.34,
      fontFace: theme.bodyFont,
      fontSize: 11,
      bold: true,
      color: theme.accent,
      charSpacing: 2.4,
      margin: 0,
      isTextBox: true,
    })
  }
  slide.addText(title, {
    x: 0.95,
    y: 2.22,
    w: 10.6,
    h: 1.85,
    fontFace: theme.headingFont,
    fontSize: fitFontSize(title, 10.6, 1.85, 44, 26, 1.18),
    bold: true,
    color: theme.closingInk,
    valign: 'middle',
    margin: 0,
    isTextBox: true,
  })
  if (subtitle) {
    slide.addText(subtitle, {
      x: 0.95,
      y: 4.26,
      w: 9.6,
      h: 0.85,
      fontFace: theme.bodyFont,
      fontSize: fitFontSize(subtitle, 9.6, 0.85, 17, 13, 1.4),
      color: theme.closingMuted,
      margin: 0,
      isTextBox: true,
    })
  }
  const bottomInfo = meta || ctx.footerText
  if (bottomInfo) {
    slide.addShape(pres.ShapeType.line, {
      x: 0.95,
      y: 6.26,
      w: 11.4,
      h: 0,
      line: { color: 'FFFFFF', width: 0.6, transparency: 82 },
    })
    slide.addText(bottomInfo, {
      x: 0.95,
      y: 6.46,
      w: 10.0,
      h: 0.3,
      fontFace: theme.bodyFont,
      fontSize: 10.5,
      color: theme.closingMuted,
      margin: 0,
      isTextBox: true,
    })
  }
}

/* =========================== SECTION & AGENDA RENDERERS =========================== */

function renderSectionSlide(pres, slide, theme, spec, ctx) {
  const secStyle = theme.style.section
  const rawKicker = cleanText(spec.kicker) || String(ctx.slideNum).padStart(2, '0')
  const title = cleanText(spec.title) || 'Section'
  const sub = cleanText(spec.subtitle) || (spec.paragraphs?.[0] ? cleanText(spec.paragraphs[0]) : '')
  const imgData = normalizeImageData(spec.image_base64)

  // Half-bleed image section divider whenever image is attached
  if (imgData) {
    const useDark = cleanText(spec.surface).toLowerCase() !== 'light'
    slide.background = { color: useDark ? theme.closingBg : theme.bg }
    slide.addImage({
      data: imgData,
      x: 7.7,
      y: 0,
      w: SLIDE_W - 7.7,
      h: SLIDE_H,
      sizing: { type: 'cover', w: SLIDE_W - 7.7, h: SLIDE_H },
    })
    slide.addText(rawKicker.toUpperCase(), {
      x: 0.9,
      y: 1.8,
      w: 6.2,
      h: 0.72,
      fontFace: theme.headingFont,
      fontSize: visualUnits(rawKicker) <= 5 ? 52 : 14,
      bold: true,
      color: theme.accent,
      margin: 0,
      isTextBox: true,
    })
    slide.addText(title, {
      x: 0.9,
      y: 2.75,
      w: 6.3,
      h: 1.65,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, 6.3, 1.65, 36, 22, 1.2),
      bold: true,
      color: useDark ? theme.closingInk : theme.ink,
      margin: 0,
      isTextBox: true,
    })
    if (sub) {
      slide.addText(sub, {
        x: 0.9,
        y: 4.6,
        w: 6.2,
        h: 0.95,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(sub, 6.2, 0.95, 15, 11.5),
        color: useDark ? theme.closingMuted : theme.muted,
        margin: 0,
        isTextBox: true,
      })
    }
    return
  }

  if (secStyle === 'light_editorial' && cleanText(spec.surface).toLowerCase() !== 'dark') {
    // Swiss Minimal light editorial divider
    drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: false, isDarkSurface: false })
    slide.addText(rawKicker.toUpperCase(), {
      x: 0.92,
      y: 1.45,
      w: 11.4,
      h: 1.15,
      fontFace: theme.headingFont,
      fontSize: visualUnits(rawKicker) <= 5 ? 64 : 15,
      bold: true,
      color: theme.accent,
      margin: 0,
      isTextBox: true,
    })
    slide.addShape(pres.ShapeType.line, {
      x: 0.92,
      y: 2.78,
      w: 11.4,
      h: 0,
      line: { color: theme.ink, width: 1.0, transparency: 78 },
    })
    slide.addText(title, {
      x: 0.92,
      y: 3.05,
      w: 11.4,
      h: 1.4,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, 11.4, 1.4, 40, 24, 1.18),
      bold: true,
      color: theme.ink,
      margin: 0,
      isTextBox: true,
    })
    if (sub) {
      slide.addText(sub, {
        x: 0.92,
        y: 4.62,
        w: 10.2,
        h: 0.85,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(sub, 10.2, 0.85, 16, 12),
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
    }
    return
  }

  if (secStyle === 'split_dark') {
    // Consulting split section: left deep navy block + right clean white typography
    slide.background = { color: theme.bg }
    slide.addShape(pres.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 4.7,
      h: SLIDE_H,
      fill: { color: theme.closingBg },
      line: { color: theme.closingBg, transparency: 100 },
    })
    slide.addText(rawKicker.toUpperCase(), {
      x: 0.65,
      y: 2.45,
      w: 3.4,
      h: 1.6,
      align: 'center',
      valign: 'middle',
      fontFace: theme.headingFont,
      fontSize: visualUnits(rawKicker) <= 5 ? 68 : 20,
      bold: true,
      color: theme.closingInk,
      margin: 0,
      isTextBox: true,
    })
    slide.addText(title, {
      x: 5.45,
      y: 2.35,
      w: 7.1,
      h: 1.6,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, 7.1, 1.6, 36, 22, 1.2),
      bold: true,
      color: theme.ink,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
    if (sub) {
      slide.addText(sub, {
        x: 5.45,
        y: 4.18,
        w: 7.0,
        h: 1.0,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(sub, 7.0, 1.0, 15.5, 12),
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
    }
    drawFooter(slide, theme, { ...ctx, pres, isDarkSurface: false })
    return
  }

  // Dark full-surface section (navy_teal, dark_tech, editorial_warm, pitch_bold, gov_red)
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: false, isDarkSurface: true })
  const isCentered = secStyle === 'gov_crimson' || secStyle === 'warm_editorial'
  const numWithLabel = rawKicker.match(/^(\d{1,2})\s*[/·\-—|:]\s*(.+)$/)

  if (isCentered) {
    slide.addText(rawKicker.toUpperCase(), {
      x: 1.4,
      y: 1.7,
      w: SLIDE_W - 2.8,
      h: 0.9,
      align: 'center',
      fontFace: theme.headingFont,
      fontSize: visualUnits(rawKicker) <= 5 ? 54 : 14,
      bold: true,
      color: theme.accent,
      charSpacing: visualUnits(rawKicker) <= 5 ? 0 : 2.4,
      margin: 0,
      isTextBox: true,
    })
    slide.addText(title, {
      x: 1.2,
      y: 2.8,
      w: SLIDE_W - 2.4,
      h: 1.35,
      align: 'center',
      valign: 'middle',
      fontFace: theme.headingFont,
      fontSize: fitFontSize(title, SLIDE_W - 2.4, 1.35, 38, 24, 1.2),
      bold: true,
      color: theme.closingInk,
      margin: 0,
      isTextBox: true,
    })
    slide.addShape(pres.ShapeType.line, {
      x: (SLIDE_W - 1.5) / 2,
      y: 4.35,
      w: 1.5,
      h: 0,
      line: { color: theme.accent, width: 1.5 },
    })
    if (sub) {
      slide.addText(sub, {
        x: 1.8,
        y: 4.65,
        w: SLIDE_W - 3.6,
        h: 0.9,
        align: 'center',
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(sub, SLIDE_W - 3.6, 0.9, 16, 12),
        color: theme.closingMuted,
        margin: 0,
        isTextBox: true,
      })
    }
    return
  }

  if (numWithLabel) {
    slide.addText(numWithLabel[1], {
      x: 1.0,
      y: 1.5,
      w: 1.6,
      h: 1.05,
      fontFace: theme.headingFont,
      fontSize: 56,
      bold: true,
      color: theme.accent,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })
    const labelText = numWithLabel[2].trim().toUpperCase()
    slide.addText(labelText, {
      x: 2.65,
      y: 1.84,
      w: 9.2,
      h: 0.42,
      fontFace: theme.bodyFont,
      fontSize: fitFontSize(labelText, 9.2, 0.42, 13.5, 10),
      bold: true,
      color: theme.closingMuted,
      charSpacing: 1.8,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })
  } else if (visualUnits(rawKicker) <= 5) {
    slide.addText(rawKicker, {
      x: 1.0,
      y: 1.48,
      w: 3.5,
      h: 1.15,
      fontFace: theme.headingFont,
      fontSize: secStyle === 'bold_indigo' ? 68 : 58,
      bold: true,
      color: theme.accent,
      margin: 0,
      isTextBox: true,
    })
  } else {
    slide.addText(rawKicker.toUpperCase(), {
      x: 1.0,
      y: 2.02,
      w: 10.8,
      h: 0.46,
      fontFace: theme.bodyFont,
      fontSize: fitFontSize(rawKicker.toUpperCase(), 10.8, 0.46, 14, 11),
      bold: true,
      color: theme.accent,
      charSpacing: 2.0,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })
  }

  slide.addText(title, {
    x: 1.0,
    y: 2.8,
    w: 10.8,
    h: 1.35,
    fontFace: theme.headingFont,
    fontSize: fitFontSize(title, 10.8, 1.35, 40, 24, 1.18),
    bold: true,
    color: theme.closingInk,
    margin: 0,
    isTextBox: true,
  })
  if (sub) {
    slide.addText(sub, {
      x: 1.0,
      y: 4.35,
      w: 10.4,
      h: 0.9,
      fontFace: theme.bodyFont,
      fontSize: fitFontSize(sub, 10.4, 0.9, 16, 12),
      color: theme.closingMuted,
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderAgendaSlide(pres, slide, baseTheme, spec, ctx) {
  const theme = surfaceTheme(baseTheme, spec.surface)
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)

  let items = []
  if (Array.isArray(spec.steps) && spec.steps.length > 0) {
    items = spec.steps.slice(0, 6).map((s, i) => ({
      num: cleanText(s.step) || String(i + 1).padStart(2, '0'),
      title: cleanText(s.title) || cleanText(s.description),
      detail: cleanText(s.title) ? cleanText(s.description || s.date) : '',
    }))
  } else if (Array.isArray(spec.bullets) && spec.bullets.length > 0) {
    items = spec.bullets.slice(0, 6).map((b, i) => {
      const parts = String(b).split(/[：:|—]/)
      return {
        num: String(i + 1).padStart(2, '0'),
        title: parts[0].trim(),
        detail: parts.slice(1).join('：').trim(),
      }
    })
  }
  if (items.length === 0) {
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  const areaX = 0.72
  const areaW = SLIDE_W - 1.44
  const areaY = topY + 0.16
  const areaH = 6.56 - areaY
  const cols = items.length >= 5 ? 2 : 1
  const rows = Math.ceil(items.length / cols)
  const gapX = 0.56
  const gapY = 0.18
  const cellW = (areaW - gapX * (cols - 1)) / cols
  const cellH = Math.min(1.18, (areaH - gapY * (rows - 1)) / rows)

  items.forEach((it, idx) => {
    const r = cols === 2 ? Math.floor(idx / 2) : idx
    const c = cols === 2 ? idx % 2 : 0
    const x = areaX + c * (cellW + gapX)
    const y = areaY + r * (cellH + gapY)

    slide.addShape(pres.ShapeType.line, {
      x,
      y: y + cellH,
      w: cellW,
      h: 0,
      line: { color: theme.cardBorder, width: 0.75, transparency: theme.dark ? 45 : 15 },
    })

    slide.addText(it.num, {
      x,
      y: y + 0.08,
      w: 0.86,
      h: cellH - 0.16,
      fontFace: theme.headingFont,
      fontSize: cols === 2 ? 24 : 28,
      bold: true,
      color: idx % 2 === 0 ? theme.accent : theme.primary,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })

    const tx = x + 0.98
    const tw = cellW - 1.04
    if (it.detail) {
      slide.addText(it.title, {
        x: tx,
        y: y + 0.1,
        w: tw,
        h: cellH * 0.48,
        fontFace: theme.headingFont,
        fontSize: fitFontSize(it.title, tw, cellH * 0.48, 16, 12),
        bold: true,
        color: theme.ink,
        valign: 'bottom',
        margin: 0,
        isTextBox: true,
      })
      slide.addText(it.detail, {
        x: tx,
        y: y + cellH * 0.54,
        w: tw,
        h: cellH * 0.4,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(it.detail, tw, cellH * 0.4, 11.5, 9.5),
        color: theme.muted,
        valign: 'top',
        margin: 0,
        isTextBox: true,
      })
    } else {
      slide.addText(it.title, {
        x: tx,
        y: y + 0.08,
        w: tw,
        h: cellH - 0.16,
        fontFace: theme.headingFont,
        fontSize: fitFontSize(it.title, tw, cellH - 0.16, 17, 12.5),
        bold: true,
        color: theme.ink,
        valign: 'middle',
        margin: 0,
        isTextBox: true,
      })
    }
  })
}

/* =========================== CONTENT LAYOUT RENDERERS =========================== */

function renderCardsGridSlide(pres, slide, baseTheme, spec, ctx) {
  const theme = surfaceTheme(baseTheme, spec.surface)
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)

  let cards = Array.isArray(spec.cards) ? spec.cards.filter((c) => c && (c.title || c.description || c.value)) : []
  if (cards.length === 0 && Array.isArray(spec.bullets) && spec.bullets.length > 0) {
    cards = spec.bullets.slice(0, 6).map((b, i) => {
      const parts = String(b).split(/[：:]/)
      return {
        badge: String(i + 1).padStart(2, '0'),
        title: parts[0].trim(),
        description: parts.slice(1).join('：').trim(),
      }
    })
  }
  if (cards.length === 0) {
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  const count = Math.min(cards.length, 8)
  const visible = cards.slice(0, count)

  let cols = 3
  if (count === 1) cols = 1
  else if (count === 2 || count === 4) cols = 2
  else if (count <= 6) cols = 3
  else cols = 4
  const rows = Math.ceil(count / cols)

  const areaX = 0.72
  const areaW = SLIDE_W - 1.44
  const areaY = topY + 0.14
  const areaH = 6.56 - areaY
  const isOpen = theme.style.card === 'editorial_open'
  const gapX = cols >= 4 ? 0.24 : isOpen ? 0.44 : 0.32
  const gapY = isOpen ? 0.34 : 0.28
  const cardW = (areaW - gapX * (cols - 1)) / cols
  const hasAnyValue = visible.some((c) => Boolean(cleanText(c.value)))
  const singleRowMaxH = hasAnyValue ? 3.95 : 3.35
  const cardH = Math.min(rows === 1 ? singleRowMaxH : 2.38, (areaH - gapY * (rows - 1)) / rows)
  const totalGridH = cardH * rows + gapY * (rows - 1)
  const startY = areaY + Math.max(0, (areaH - totalGridH) * (rows === 1 ? 0.34 : 0.2))

  visible.forEach((card, i) => {
    const r = Math.floor(i / cols)
    const c = i % cols
    const itemsInRow = r === rows - 1 ? count - r * cols : cols
    const rowW = itemsInRow * cardW + (itemsInRow - 1) * gapX
    const rowStartX = areaX + (areaW - rowW) / 2
    const x = rowStartX + c * (cardW + gapX)
    const y = startY + r * (cardH + gapY)

    const accentColor =
      card.accent === 'primary'
        ? theme.primary
        : card.accent === 'accent'
          ? theme.accent
          : i % 2 === 0
            ? theme.accent
            : theme.primary

    // Pitch Bold highlights its first accented card with a solid inverted color block
    const invertCard = theme.style.card === 'bold_contrast' && (card.accent === 'primary' || (i === 0 && count >= 3 && !visible.some((v) => v.accent === 'primary')))
    const surface = drawCardSurface(pres, slide, theme, { x, y, w: cardW, h: cardH }, { accentColor, inverted: invertCard, highlight: i === 0 && isOpen })

    const padX = isOpen ? 0.04 : 0.24
    const innerW = cardW - padX * 2
    let cursorY = y + (isOpen ? 0.16 : 0.22)

    // Sequence badge + optional tag row
    const badge = cleanText(card.badge) || String(i + 1).padStart(2, '0')
    slide.addText(badge, {
      x: x + padX,
      y: cursorY,
      w: 0.9,
      h: 0.32,
      fontFace: theme.headingFont,
      fontSize: isOpen ? 18 : 15,
      bold: true,
      color: surface.isInverted ? theme.accent : accentColor,
      margin: 0,
      isTextBox: true,
    })

    const tag = cleanText(card.tag)
    if (tag) {
      const tagW = Math.min(innerW * 0.48, Math.max(0.88, visualUnits(tag) * 0.095 + 0.34))
      const tagX = x + cardW - padX - tagW
      if (isOpen) {
        slide.addText(tag.toUpperCase(), {
          x: tagX,
          y: cursorY + 0.03,
          w: tagW,
          h: 0.26,
          align: 'right',
          valign: 'middle',
          fontFace: theme.bodyFont,
          fontSize: 9,
          bold: true,
          color: surface.mutedColor,
          charSpacing: 0.8,
          margin: 0,
          isTextBox: true,
        })
      } else {
        slide.addShape(pres.ShapeType.roundRect, {
          x: tagX,
          y: cursorY + 0.02,
          w: tagW,
          h: 0.26,
          rectRadius: theme.style.card === 'formal_framed' ? 0.08 : 0.45,
          fill: { color: surface.isInverted ? 'FFFFFF' : accentColor, transparency: surface.isInverted ? 84 : theme.dark ? 78 : 88 },
          line: { color: surface.isInverted ? 'FFFFFF' : accentColor, transparency: 100 },
        })
        slide.addText(tag, {
          x: tagX + 0.05,
          y: cursorY + 0.03,
          w: tagW - 0.1,
          h: 0.24,
          align: 'center',
          valign: 'middle',
          fontFace: theme.bodyFont,
          fontSize: 9,
          bold: true,
          color: surface.isInverted ? 'FFFFFF' : accentColor,
          margin: 0,
          isTextBox: true,
        })
      }
    }

    cursorY += 0.42

    const val = cleanText(card.value)
    if (val) {
      const valH = rows === 1 ? 0.78 : 0.42
      slide.addText(val, {
        x: x + padX,
        y: cursorY,
        w: innerW,
        h: valH,
        fontFace: theme.headingFont,
        fontSize: fitFontSize(val, innerW, valH, rows === 1 ? 34 : 20, 14, 1.1),
        bold: true,
        color: surface.isInverted ? theme.accent : accentColor,
        margin: 0,
        isTextBox: true,
      })
      cursorY += valH + (rows === 1 ? 0.08 : 0.04)
    }

    const cTitle = cleanText(card.title)
    if (cTitle) {
      const titleH = rows === 1 ? 0.48 : 0.36
      slide.addText(cTitle, {
        x: x + padX,
        y: cursorY,
        w: innerW,
        h: titleH,
        fontFace: theme.headingFont,
        fontSize: fitFontSize(cTitle, innerW, titleH, rows === 1 ? 17 : 14.5, 11, 1.22),
        bold: true,
        color: surface.textColor,
        margin: 0,
        isTextBox: true,
      })
      cursorY += titleH + 0.06
    }

    const cDesc = cleanText(card.description)
    if (cDesc) {
      const descH = Math.max(0.42, y + cardH - 0.16 - cursorY)
      slide.addText(cDesc, {
        x: x + padX,
        y: cursorY,
        w: innerW,
        h: descH,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(cDesc, innerW, descH, rows === 1 ? 13 : 11.5, 9.5, 1.35),
        color: surface.mutedColor,
        margin: 0,
        valign: 'top',
        isTextBox: true,
      })
    }
  })
}

function renderKpiMetricsSlide(pres, slide, baseTheme, spec, ctx) {
  const theme = surfaceTheme(baseTheme, spec.surface)
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)

  const metrics =
    Array.isArray(spec.metrics) && spec.metrics.length > 0
      ? spec.metrics
      : Array.isArray(spec.cards)
        ? spec.cards
        : []
  if (metrics.length === 0) {
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  const visible = metrics.slice(0, 4)
  const count = visible.length
  const hasTakeaway = Boolean(cleanText(spec.paragraphs?.[0]) || cleanText(spec.bullets?.[0]))
  const areaX = 0.72
  const areaW = SLIDE_W - 1.44
  const isOpen = theme.style.card === 'editorial_open'
  const gap = isOpen ? 0.42 : 0.28
  const cardW = (areaW - gap * (count - 1)) / count
  const cardY = topY + 0.24
  const cardH = hasTakeaway ? 3.5 : 4.4

  visible.forEach((m, i) => {
    const x = areaX + i * (cardW + gap)
    const accentColor = i % 2 === 0 ? theme.accent : theme.primary
    const invertCard = theme.style.card === 'bold_contrast' && i === 0
    const surface = drawCardSurface(pres, slide, theme, { x, y: cardY, w: cardW, h: cardH }, { accentColor, inverted: invertCard, highlight: i === 0 })
    const padX = isOpen ? 0.04 : 0.26
    const innerW = cardW - padX * 2

    const tag = cleanText(m.tag || m.delta)
    if (tag) {
      slide.addText(tag, {
        x: x + padX,
        y: cardY + 0.22,
        w: innerW,
        h: 0.28,
        fontFace: theme.bodyFont,
        fontSize: 10.5,
        bold: true,
        color: surface.isInverted ? theme.accent : accentColor,
        margin: 0,
        isTextBox: true,
      })
    }

    const val = cleanText(m.value || m.badge || '--')
    const valMaxPt = theme.style.card === 'bold_contrast' ? 54 : 46
    slide.addText(val, {
      x: x + padX,
      y: cardY + 0.62,
      w: innerW,
      h: 1.25,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(val, innerW, 1.25, valMaxPt, 24, 1.08),
      bold: true,
      color: surface.isInverted ? 'FFFFFF' : accentColor,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })

    const label = cleanText(m.label || m.title)
    if (label) {
      slide.addText(label, {
        x: x + padX,
        y: cardY + 1.98,
        w: innerW,
        h: 0.44,
        fontFace: theme.headingFont,
        fontSize: fitFontSize(label, innerW, 0.44, 15.5, 11.5),
        bold: true,
        color: surface.textColor,
        margin: 0,
        isTextBox: true,
      })
    }

    const desc = cleanText(m.description)
    if (desc) {
      const dh = Math.max(0.5, cardY + cardH - 0.22 - (cardY + 2.48))
      slide.addText(desc, {
        x: x + padX,
        y: cardY + 2.48,
        w: innerW,
        h: dh,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(desc, innerW, dh, 12, 9.5, 1.38),
        color: surface.mutedColor,
        margin: 0,
        isTextBox: true,
      })
    }
  })

  if (hasTakeaway) {
    const summary = cleanText(spec.paragraphs?.[0] || spec.bullets?.[0])
    const barY = cardY + cardH + 0.28
    const barH = Math.min(0.92, 6.64 - barY)
    slide.addShape(pres.ShapeType.roundRect, {
      x: areaX,
      y: barY,
      w: areaW,
      h: barH,
      rectRadius: isOpen || theme.style.card === 'flat_tinted' ? 0.03 : 0.08,
      fill: { color: theme.subtleBg },
      line: { color: theme.cardBorder, width: 0.75 },
    })
    slide.addText(summary, {
      x: areaX + 0.28,
      y: barY + 0.1,
      w: areaW - 0.56,
      h: barH - 0.2,
      fontFace: theme.bodyFont,
      fontSize: fitFontSize(summary, areaW - 0.56, barH - 0.2, 13, 10.5),
      color: theme.ink,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderTwoColumnSlide(pres, slide, baseTheme, spec, ctx, isComparison = false) {
  const theme = surfaceTheme(baseTheme, spec.surface)
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)

  let columns = Array.isArray(spec.columns) ? spec.columns.filter((c) => c && (c.title || c.items?.length)) : []
  if (columns.length < 2 && Array.isArray(spec.bullets) && spec.bullets.length >= 2) {
    const mid = Math.ceil(spec.bullets.length / 2)
    columns = [
      { title: theme.isCJK ? '核心维度 A' : 'Dimension A', items: spec.bullets.slice(0, mid) },
      { title: theme.isCJK ? '核心维度 B' : 'Dimension B', items: spec.bullets.slice(mid), highlight: isComparison },
    ]
  }
  if (columns.length === 0) {
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  const visible = isComparison ? columns.slice(0, 2) : columns.slice(0, 3)
  const count = visible.length
  const areaX = 0.72
  const areaW = SLIDE_W - 1.44
  const gap = isComparison && count === 2 ? 0.76 : 0.36
  const colW = (areaW - gap * (count - 1)) / count
  const colY = topY + 0.16
  const colH = 6.56 - colY
  const isOpen = theme.style.card === 'editorial_open'

  visible.forEach((col, i) => {
    const x = areaX + i * (colW + gap)
    const isHighlight = Boolean(col.highlight) || (isComparison && i === 1)
    const accentColor = isHighlight ? theme.accent : theme.primary
    const invertCol = isComparison && theme.style.card === 'bold_contrast' && isHighlight
    const surface = drawCardSurface(
      pres,
      slide,
      theme,
      { x, y: colY, w: colW, h: colH },
      { accentColor, highlight: isHighlight, inverted: invertCol }
    )
    const padX = isOpen ? 0.06 : 0.28
    const innerW = colW - padX * 2

    if (theme.style.card === 'formal_framed') {
      slide.addShape(pres.ShapeType.rect, {
        x: x + 0.01,
        y: colY + 0.01,
        w: colW - 0.02,
        h: 0.72,
        fill: { color: theme.subtleBg },
        line: { color: theme.subtleBg, transparency: 100 },
      })
    }

    let cursorY = colY + (isOpen ? 0.18 : 0.22)
    const tag = cleanText(col.tag)
    if (tag) {
      slide.addText(tag.toUpperCase(), {
        x: x + padX,
        y: cursorY,
        w: innerW,
        h: 0.24,
        fontFace: theme.bodyFont,
        fontSize: 9.5,
        bold: true,
        color: surface.isInverted ? theme.accent : accentColor,
        charSpacing: 1.3,
        margin: 0,
        isTextBox: true,
      })
      cursorY += 0.26
    }

    const colTitle = cleanText(col.title) || `Column ${i + 1}`
    slide.addText(colTitle, {
      x: x + padX,
      y: cursorY,
      w: innerW,
      h: 0.44,
      fontFace: theme.headingFont,
      fontSize: fitFontSize(colTitle, innerW, 0.44, 18, 13),
      bold: true,
      color: surface.textColor,
      margin: 0,
      isTextBox: true,
    })
    cursorY += 0.52

    if (!isOpen && theme.style.card !== 'formal_framed') {
      slide.addShape(pres.ShapeType.line, {
        x: x + padX,
        y: cursorY,
        w: innerW,
        h: 0,
        line: { color: surface.isInverted ? 'FFFFFF' : theme.cardBorder, width: 0.75, transparency: surface.isInverted ? 75 : 20 },
      })
      cursorY += 0.16
    }

    const items = Array.isArray(col.items) ? col.items.map(cleanText).filter(Boolean) : []
    if (items.length > 0) {
      const listH = Math.max(0.8, colY + colH - 0.26 - cursorY)
      const bodyPt = fitFontSize(items.join('\n'), innerW - 0.12, listH, 14, 10.5, 1.58)
      const runs = items.map((item, idx) => ({
        text: item,
        options: {
          bullet: { indent: 14 },
          paraSpaceAfter: 9,
          breakLine: idx < items.length - 1,
          color: surface.textColor,
          fontFace: theme.bodyFont,
          fontSize: bodyPt,
        },
      }))
      slide.addText(runs, {
        x: x + padX,
        y: cursorY,
        w: innerW,
        h: listH,
        valign: 'top',
        margin: 0,
        isTextBox: true,
      })
    }
  })

  if (isComparison && count === 2) {
    const midX = areaX + colW + gap / 2
    const badgeD = 0.54
    const midY = colY + colH / 2
    slide.addShape(pres.ShapeType.line, {
      x: midX,
      y: colY + 0.2,
      w: 0,
      h: colH - 0.4,
      line: { color: theme.cardBorder, width: 0.85, transparency: 30 },
    })
    slide.addShape(pres.ShapeType.ellipse, {
      x: midX - badgeD / 2,
      y: midY - badgeD / 2,
      w: badgeD,
      h: badgeD,
      fill: { color: theme.accent },
      line: { color: theme.bg, width: 2 },
    })
    slide.addText('VS', {
      x: midX - badgeD / 2,
      y: midY - badgeD / 2,
      w: badgeD,
      h: badgeD,
      align: 'center',
      valign: 'middle',
      fontFace: theme.headingFont,
      fontSize: 11.5,
      bold: true,
      color: 'FFFFFF',
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderBulletsBody(pres, slide, theme, spec, topY) {
  const areaX = 0.72
  const areaW = SLIDE_W - 1.44
  let cursorY = topY + 0.12

  const paragraphs = Array.isArray(spec.paragraphs) ? spec.paragraphs.map(cleanText).filter(Boolean) : []
  const bullets = Array.isArray(spec.bullets) ? spec.bullets.map(cleanText).filter(Boolean) : []

  if (paragraphs.length > 0) {
    const leadText = paragraphs.join('\n')
    const leadH = bullets.length > 0 ? 1.0 : 4.5
    slide.addShape(pres.ShapeType.roundRect, {
      x: areaX,
      y: cursorY,
      w: areaW,
      h: leadH,
      rectRadius: theme.style.card === 'editorial_open' || theme.style.card === 'flat_tinted' ? 0.03 : 0.08,
      fill: { color: theme.subtleBg },
      line: { color: theme.cardBorder, width: 0.75 },
    })
    slide.addText(leadText, {
      x: areaX + 0.28,
      y: cursorY + 0.14,
      w: areaW - 0.56,
      h: leadH - 0.28,
      fontFace: theme.bodyFont,
      fontSize: fitFontSize(leadText, areaW - 0.56, leadH - 0.28, 14.5, 11, 1.45),
      color: theme.ink,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
    cursorY += leadH + 0.24
  }

  if (bullets.length === 0) return

  const availH = 6.56 - cursorY
  const items = bullets.slice(0, 8)
  const twoCols = items.length >= 6
  const cols = twoCols ? 2 : 1
  const rows = Math.ceil(items.length / cols)
  const bulletStyle = theme.style.bullet
  const gapX = twoCols ? 0.4 : 0
  const gapY = bulletStyle === 'editorial_rows' ? 0.12 : 0.16
  const rowW = (areaW - gapX * (cols - 1)) / cols
  const rowH = Math.min(1.04, (availH - gapY * (rows - 1)) / rows)

  items.forEach((item, idx) => {
    const r = twoCols ? Math.floor(idx / 2) : idx
    const c = twoCols ? idx % 2 : 0
    const x = areaX + c * (rowW + gapX)
    const y = cursorY + r * (rowH + gapY)
    const numStr = String(idx + 1).padStart(2, '0')
    const badgeColor = idx % 2 === 0 ? theme.accent : theme.primary

    if (bulletStyle === 'editorial_rows') {
      // Hairline ruled editorial rows — zero rounded cards!
      slide.addShape(pres.ShapeType.line, {
        x,
        y: y + rowH,
        w: rowW,
        h: 0,
        line: { color: theme.cardBorder, width: 0.7 },
      })
      slide.addText(numStr, {
        x,
        y: y + 0.04,
        w: 0.62,
        h: rowH - 0.08,
        fontFace: theme.headingFont,
        fontSize: 17,
        bold: true,
        color: badgeColor,
        valign: 'middle',
        margin: 0,
        isTextBox: true,
      })
      slide.addText(item, {
        x: x + 0.72,
        y: y + 0.04,
        w: rowW - 0.76,
        h: rowH - 0.08,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(item, rowW - 0.76, rowH - 0.08, 14.5, 10.5, 1.32),
        color: theme.ink,
        valign: 'middle',
        margin: 0,
        isTextBox: true,
      })
      return
    }

    if (bulletStyle === 'structured_list') {
      // Flat consulting structured rows
      slide.addShape(pres.ShapeType.rect, {
        x,
        y,
        w: rowW,
        h: rowH,
        fill: { color: idx % 2 === 0 ? theme.cardBg : theme.bg },
        line: { color: theme.cardBorder, width: 0.6 },
      })
      slide.addText(numStr, {
        x: x + 0.16,
        y: y + 0.04,
        w: 0.5,
        h: rowH - 0.08,
        fontFace: theme.headingFont,
        fontSize: 13.5,
        bold: true,
        color: theme.primary,
        valign: 'middle',
        margin: 0,
        isTextBox: true,
      })
      slide.addText(item, {
        x: x + 0.74,
        y: y + 0.06,
        w: rowW - 0.92,
        h: rowH - 0.12,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(item, rowW - 0.92, rowH - 0.12, 14, 10.5, 1.3),
        color: theme.ink,
        valign: 'middle',
        margin: 0,
        isTextBox: true,
      })
      return
    }

    // Card-backed rows for clean_rows, bento_rows, bold_blocks, formal_list
    drawCardSurface(pres, slide, theme, { x, y, w: rowW, h: rowH }, { accentColor: badgeColor })
    const badgeSize = Math.min(0.4, rowH * 0.54)
    const isSquareBadge = bulletStyle === 'bold_blocks' || bulletStyle === 'formal_list'
    if (isSquareBadge) {
      slide.addShape(pres.ShapeType.roundRect, {
        x: x + 0.18,
        y: y + (rowH - badgeSize) / 2,
        w: badgeSize,
        h: badgeSize,
        rectRadius: bulletStyle === 'formal_list' ? 0.08 : 0.16,
        fill: { color: badgeColor },
        line: { color: badgeColor, transparency: 100 },
      })
    } else {
      slide.addShape(pres.ShapeType.ellipse, {
        x: x + 0.18,
        y: y + (rowH - badgeSize) / 2,
        w: badgeSize,
        h: badgeSize,
        fill: { color: badgeColor },
        line: { color: badgeColor, transparency: 100 },
      })
    }
    slide.addText(numStr, {
      x: x + 0.18,
      y: y + (rowH - badgeSize) / 2,
      w: badgeSize,
      h: badgeSize,
      align: 'center',
      valign: 'middle',
      fontFace: theme.bodyFont,
      fontSize: 9.5,
      bold: true,
      color: 'FFFFFF',
      margin: 0,
      isTextBox: true,
    })

    const textX = x + 0.18 + badgeSize + 0.18
    const textW = rowW - (textX - x) - 0.22
    slide.addText(item, {
      x: textX,
      y: y + 0.06,
      w: textW,
      h: rowH - 0.12,
      fontFace: theme.bodyFont,
      fontSize: fitFontSize(item, textW, rowH - 0.12, 14, 10.5, 1.3),
      color: theme.ink,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
  })
}

function renderBulletsSlide(pres, slide, baseTheme, spec, ctx) {
  const theme = surfaceTheme(baseTheme, spec.surface)
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)
  renderBulletsBody(pres, slide, theme, spec, topY)
}

function renderTimelineSlide(pres, slide, baseTheme, spec, ctx) {
  const theme = surfaceTheme(baseTheme, spec.surface)
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)

  let steps = Array.isArray(spec.steps) ? spec.steps.filter((s) => s && (s.title || s.description)) : []
  if (steps.length === 0 && Array.isArray(spec.bullets) && spec.bullets.length > 0) {
    steps = spec.bullets.slice(0, 5).map((b, i) => ({
      step: `0${i + 1}`,
      title: String(b).trim(),
      description: '',
    }))
  }
  if (steps.length === 0) {
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  const visible = steps.slice(0, 5)
  const count = visible.length
  const areaX = 0.72
  const areaW = SLIDE_W - 1.44
  const gap = 0.26
  const colW = (areaW - gap * (count - 1)) / count
  const lineY = topY + 0.92
  const isOpen = theme.style.card === 'editorial_open'

  if (count > 1) {
    slide.addShape(pres.ShapeType.line, {
      x: areaX + colW / 2,
      y: lineY,
      w: areaW - colW,
      h: 0,
      line: { color: theme.accent, width: isOpen ? 1.2 : 2.0, transparency: 35 },
    })
  }

  visible.forEach((st, i) => {
    const x = areaX + i * (colW + gap)
    const cx = x + colW / 2
    const nodeColor = i % 2 === 0 ? theme.accent : theme.primary

    const stage = cleanText(st.date || st.stage)
    if (stage) {
      slide.addText(stage, {
        x,
        y: topY + 0.16,
        w: colW,
        h: 0.32,
        align: 'center',
        fontFace: theme.bodyFont,
        fontSize: 10.5,
        bold: true,
        color: nodeColor,
        margin: 0,
        isTextBox: true,
      })
    }

    const nodeD = 0.56
    slide.addShape(pres.ShapeType.ellipse, {
      x: cx - nodeD / 2,
      y: lineY - nodeD / 2,
      w: nodeD,
      h: nodeD,
      fill: { color: nodeColor },
      line: { color: theme.bg, width: 2.2 },
    })
    slide.addText(cleanText(st.step) || String(i + 1).padStart(2, '0'), {
      x: cx - nodeD / 2,
      y: lineY - nodeD / 2,
      w: nodeD,
      h: nodeD,
      align: 'center',
      valign: 'middle',
      fontFace: theme.headingFont,
      fontSize: 12,
      bold: true,
      color: 'FFFFFF',
      margin: 0,
      isTextBox: true,
    })

    const cardY = lineY + 0.56
    const cardH = 6.52 - cardY
    drawCardSurface(pres, slide, theme, { x, y: cardY, w: colW, h: cardH }, { accentColor: nodeColor })
    const padX = isOpen ? 0.04 : 0.18
    const innerW = colW - padX * 2

    const title = cleanText(st.title)
    if (title) {
      slide.addText(title, {
        x: x + padX,
        y: cardY + 0.2,
        w: innerW,
        h: 0.6,
        fontFace: theme.headingFont,
        fontSize: fitFontSize(title, innerW, 0.6, 14.5, 11, 1.25),
        bold: true,
        color: theme.ink,
        margin: 0,
        isTextBox: true,
      })
    }

    const desc = cleanText(st.description)
    if (desc) {
      const descY = cardY + 0.88
      const descH = Math.max(0.5, cardY + cardH - 0.18 - descY)
      slide.addText(desc, {
        x: x + padX,
        y: descY,
        w: innerW,
        h: descH,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(desc, innerW, descH, 11.5, 9.5, 1.35),
        color: theme.muted,
        margin: 0,
        valign: 'top',
        isTextBox: true,
      })
    }
  })
}

function renderTableSlide(pres, slide, baseTheme, spec, ctx) {
  const theme = surfaceTheme(baseTheme, spec.surface)
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)

  const tbl = spec.table
  if (!tbl || (!tbl.headers?.length && !tbl.rows?.length)) {
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  const headers = Array.isArray(tbl.headers) ? tbl.headers.map(cleanText) : []
  const bodyRows = Array.isArray(tbl.rows)
    ? tbl.rows.map((r) => (Array.isArray(r) ? r.map(cleanText) : [cleanText(r)]))
    : []
  const colCount = Math.max(headers.length, ...bodyRows.map((r) => r.length), 1)
  const cellFontPt = colCount >= 6 || bodyRows.length >= 6 ? 10 : 11.5
  const bodyPadY = bodyRows.length >= 6 ? 4 : 5
  const headerBg = theme.dark ? mixHex(theme.bg, theme.primary, 0.28) : theme.primary

  const pptxRows = []
  if (headers.length > 0) {
    pptxRows.push(
      Array.from({ length: colCount }, (_, cIdx) => ({
        text: headers[cIdx] || '',
        options: {
          bold: true,
          fontFace: theme.headingFont,
          fontSize: cellFontPt,
          color: 'FFFFFF',
          fill: { color: headerBg },
          valign: 'middle',
          margin: [5, 7, 5, 7],
        },
      }))
    )
  }

  const zebraBg = theme.dark ? mixHex(theme.bg, 'FFFFFF', 0.08) : theme.subtleBg
  const evenBg = theme.dark ? theme.cardBg : theme.bg === 'FFFFFF' ? 'FFFFFF' : theme.cardBg
  bodyRows.slice(0, 12).forEach((row, rIdx) => {
    pptxRows.push(
      Array.from({ length: colCount }, (_, cIdx) => ({
        text: row[cIdx] || '',
        options: {
          fontFace: theme.bodyFont,
          fontSize: cellFontPt,
          color: theme.ink,
          bold: cIdx === 0,
          fill: { color: rIdx % 2 === 1 ? zebraBg : evenBg },
          valign: 'middle',
          margin: [bodyPadY, 7, bodyPadY, 7],
        },
      }))
    )
  })

  const areaX = 0.72
  const areaW = SLIDE_W - 1.44
  const takeaway = cleanText(spec.paragraphs?.[0] || spec.bullets?.[0])
  const maxTableH = takeaway ? 3.85 : 4.85
  const rowH = Math.min(0.5, maxTableH / Math.max(1, pptxRows.length))

  slide.addTable(pptxRows, {
    x: areaX,
    y: topY + 0.16,
    w: areaW,
    rowH,
    border: { type: 'solid', color: theme.cardBorder, pt: 0.75 },
    autoPage: false,
  })

  if (takeaway) {
    const noteY = 5.92
    const noteH = 0.66
    slide.addShape(pres.ShapeType.roundRect, {
      x: areaX,
      y: noteY,
      w: areaW,
      h: noteH,
      rectRadius: 0.04,
      fill: { color: theme.subtleBg },
      line: { color: theme.cardBorder, width: 0.75 },
    })
    slide.addText(takeaway, {
      x: areaX + 0.24,
      y: noteY + 0.08,
      w: areaW - 0.48,
      h: noteH - 0.16,
      fontFace: theme.bodyFont,
      fontSize: fitFontSize(takeaway, areaW - 0.48, noteH - 0.16, 12, 9.5),
      color: theme.ink,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderChartSlide(pres, slide, baseTheme, spec, ctx) {
  const theme = surfaceTheme(baseTheme, spec.surface)
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)

  const ch = spec.chart
  if (!ch || !Array.isArray(ch.series) || ch.series.length === 0) {
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  const categories = Array.isArray(ch.categories)
    ? ch.categories.map((v) => String(v))
    : ch.series[0].values.map((_, i) => `Item ${i + 1}`)

  const chartData = ch.series.map((s, idx) => ({
    name: cleanText(s.name) || `Series ${idx + 1}`,
    labels: categories,
    values: Array.isArray(s.values) ? s.values.map((n) => Number(n) || 0) : [],
  }))

  const rawType = cleanText(ch.chart_type).toLowerCase()
  let chartType = pres.ChartType.bar
  let barDir = 'col'
  let isPieLike = false
  if (rawType === 'line') {
    chartType = pres.ChartType.line
  } else if (rawType === 'pie') {
    chartType = pres.ChartType.pie
    isPieLike = true
  } else if (rawType === 'doughnut' || rawType === 'donut') {
    chartType = pres.ChartType.doughnut
    isPieLike = true
  } else if (rawType === 'bar' || rawType === 'horizontal_bar') {
    chartType = pres.ChartType.bar
    barDir = 'bar'
  }

  const insights = [
    ...(cleanText(ch.takeaway) ? [cleanText(ch.takeaway)] : []),
    ...(Array.isArray(spec.bullets) ? spec.bullets.map(cleanText).filter(Boolean) : []),
    ...(Array.isArray(spec.paragraphs) ? spec.paragraphs.map(cleanText).filter(Boolean) : []),
  ]
  const hasInsights = insights.length > 0
  const chartX = 0.72
  const chartY = topY + 0.16
  const chartW = hasInsights ? 7.6 : SLIDE_W - 1.44
  const chartH = 6.52 - chartY

  if (theme.style.card !== 'editorial_open') {
    drawCardSurface(pres, slide, theme, { x: chartX, y: chartY, w: chartW, h: chartH })
  }

  const colorSlots = Math.max(chartData.length, isPieLike ? categories.length : 2)
  const palette = Array.from({ length: colorSlots }, (_, idx) => theme.chartColors[idx % theme.chartColors.length])

  const chartOpts = {
    x: chartX + (theme.style.card === 'editorial_open' ? 0 : 0.2),
    y: chartY + (theme.style.card === 'editorial_open' ? 0.08 : 0.2),
    w: chartW - (theme.style.card === 'editorial_open' ? 0.1 : 0.4),
    h: chartH - (theme.style.card === 'editorial_open' ? 0.16 : 0.4),
    chartColors: palette,
    showTitle: Boolean(cleanText(ch.title)),
    title: cleanText(ch.title) || undefined,
    titleColor: theme.ink,
    titleFontFace: theme.headingFont,
    titleFontSize: 13,
    showLegend: isPieLike || chartData.length > 1,
    legendPos: isPieLike ? 'r' : 'b',
    legendColor: theme.muted,
    legendFontFace: theme.bodyFont,
    legendFontSize: 10,
    showValue: !isPieLike,
    showPercent: isPieLike,
    dataLabelColor: isPieLike ? 'FFFFFF' : theme.ink,
    dataLabelFontFace: theme.bodyFont,
    dataLabelFontSize: 10,
  }

  const hasDecimalVal = !isPieLike && chartData.some((s) => s.values.some((v) => !Number.isInteger(v)))
  if (hasDecimalVal) {
    chartOpts.dataLabelFormatCode = 'General'
  }

  if (chartType === pres.ChartType.bar) {
    chartOpts.barDir = barDir
    chartOpts.barGrouping = 'clustered'
    chartOpts.dataLabelPosition = 'outEnd'
  } else if (chartType === pres.ChartType.line) {
    chartOpts.dataLabelPosition = 't'
    chartOpts.lineSize = 2.5
    chartOpts.lineSmooth = false
    chartOpts.lineDataSymbol = 'circle'
    chartOpts.lineDataSymbolSize = 6
  } else if (chartType === pres.ChartType.pie) {
    chartOpts.dataLabelPosition = 'ctr'
  } else if (chartType === pres.ChartType.doughnut) {
    chartOpts.holeSize = 52
  }

  if (!isPieLike) {
    chartOpts.catAxisLabelColor = theme.muted
    chartOpts.valAxisLabelColor = theme.muted
    chartOpts.catAxisLabelFontFace = theme.bodyFont
    chartOpts.valAxisLabelFontFace = theme.bodyFont
    chartOpts.catAxisLabelFontSize = 10
    chartOpts.valAxisLabelFontSize = 10
    chartOpts.valGridLine = { color: theme.dark ? '26334D' : 'E2E8F0', size: 0.75 }
    chartOpts.catGridLine = { style: 'none' }
  }

  slide.addChart(chartType, chartData, chartOpts)

  if (hasInsights) {
    const panelX = chartX + chartW + 0.32
    const panelW = SLIDE_W - 0.72 - panelX
    if (theme.style.card === 'editorial_open') {
      slide.addShape(pres.ShapeType.line, {
        x: panelX,
        y: chartY,
        w: panelW,
        h: 0,
        line: { color: theme.accent, width: 1.6 },
      })
    } else {
      slide.addShape(pres.ShapeType.roundRect, {
        x: panelX,
        y: chartY,
        w: panelW,
        h: chartH,
        rectRadius: theme.style.card === 'flat_tinted' || theme.style.card === 'formal_framed' ? 0.03 : 0.08,
        fill: { color: theme.subtleBg },
        line: { color: theme.cardBorder, width: 0.75 },
      })
    }
    const pad = theme.style.card === 'editorial_open' ? 0.04 : 0.24
    slide.addText(theme.isCJK ? '核心洞察' : 'Key Insights', {
      x: panelX + pad,
      y: chartY + 0.22,
      w: panelW - pad * 2,
      h: 0.36,
      fontFace: theme.headingFont,
      fontSize: 14,
      bold: true,
      color: theme.accent,
      margin: 0,
      isTextBox: true,
    })
    const listY = chartY + 0.7
    const listH = chartH - 0.92
    const bodyPt = fitFontSize(insights.join('\n'), panelW - pad * 2 - 0.1, listH, 13, 10, 1.55)
    const runs = insights.slice(0, 6).map((item, idx, arr) => ({
      text: item,
      options: {
        bullet: { indent: 12 },
        paraSpaceAfter: 9,
        breakLine: idx < arr.length - 1,
        color: theme.ink,
        fontFace: theme.bodyFont,
        fontSize: bodyPt,
      },
    }))
    slide.addText(runs, {
      x: panelX + pad,
      y: listY,
      w: panelW - pad * 2,
      h: listH,
      valign: 'top',
      margin: 0,
      isTextBox: true,
    })
  }
}

/* =========================== RICH IMAGE LAYOUT RENDERERS =========================== */

function drawImageBodyLines(slide, theme, spec, rect, textColor) {
  const lines = [
    ...(Array.isArray(spec.paragraphs) ? spec.paragraphs.map(cleanText).filter(Boolean) : []),
    ...(Array.isArray(spec.bullets) ? spec.bullets.map(cleanText).filter(Boolean) : []),
  ]
  if (lines.length === 0) return
  const pt = fitFontSize(lines.join('\n'), rect.w - 0.12, rect.h, 14.5, 10.5, 1.55)
  const bulletSet = new Set(Array.isArray(spec.bullets) ? spec.bullets.map(cleanText) : [])
  const runs = lines.map((line, idx) => ({
    text: line,
    options: {
      bullet: bulletSet.has(line) ? { indent: 14 } : false,
      paraSpaceAfter: 10,
      breakLine: idx < lines.length - 1,
      color: textColor || theme.ink,
      fontFace: theme.bodyFont,
      fontSize: pt,
    },
  }))
  slide.addText(runs, {
    x: rect.x,
    y: rect.y,
    w: rect.w,
    h: rect.h,
    valign: 'top',
    margin: 0,
    isTextBox: true,
  })
}

function renderSplitBleedSlide(pres, slide, baseTheme, spec, ctx, imageOnLeft = false) {
  const theme = surfaceTheme(baseTheme, spec.surface)
  const imgData = normalizeImageData(spec.image_base64)
  if (!imgData) {
    drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
    const topY = drawSlideHeader(pres, slide, theme, spec)
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  slide.background = { color: theme.bg }
  const halfW = 6.35
  const imgX = imageOnLeft ? 0 : SLIDE_W - halfW
  const txtX = imageOnLeft ? halfW + 0.68 : 0.78
  const txtW = SLIDE_W - halfW - 1.38

  slide.addImage({
    data: imgData,
    x: imgX,
    y: 0,
    w: halfW,
    h: SLIDE_H,
    sizing: { type: 'cover', w: halfW, h: SLIDE_H },
  })

  if (cleanText(spec.image_caption)) {
    slide.addShape(pres.ShapeType.rect, {
      x: imgX,
      y: SLIDE_H - 0.68,
      w: halfW,
      h: 0.68,
      fill: { color: '0A0F1A', transparency: 35 },
      line: { color: '0A0F1A', transparency: 100 },
    })
    slide.addText(cleanText(spec.image_caption), {
      x: imgX + 0.3,
      y: SLIDE_H - 0.56,
      w: halfW - 0.6,
      h: 0.44,
      fontFace: theme.bodyFont,
      fontSize: 10.5,
      color: 'F8FAFC',
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
  }

  let curY = 0.88
  if (cleanText(spec.kicker)) {
    slide.addText(cleanText(spec.kicker).toUpperCase(), {
      x: txtX,
      y: curY,
      w: txtW,
      h: 0.28,
      fontFace: theme.bodyFont,
      fontSize: 9.5,
      bold: true,
      color: theme.accent,
      charSpacing: 1.8,
      margin: 0,
      isTextBox: true,
    })
    curY += 0.34
  }

  const title = cleanText(spec.title) || 'Visual Highlight'
  slide.addText(title, {
    x: txtX,
    y: curY,
    w: txtW,
    h: 1.05,
    fontFace: theme.headingFont,
    fontSize: fitFontSize(title, txtW, 1.05, 28, 18, 1.2),
    bold: true,
    color: theme.ink,
    valign: 'top',
    margin: 0,
    isTextBox: true,
  })
  curY += 1.12

  if (cleanText(spec.subtitle)) {
    slide.addText(cleanText(spec.subtitle), {
      x: txtX,
      y: curY,
      w: txtW,
      h: 0.46,
      fontFace: theme.bodyFont,
      fontSize: fitFontSize(cleanText(spec.subtitle), txtW, 0.46, 13, 10.5),
      color: theme.muted,
      margin: 0,
      isTextBox: true,
    })
    curY += 0.56
  }

  slide.addShape(pres.ShapeType.line, {
    x: txtX,
    y: curY,
    w: 1.4,
    h: 0,
    line: { color: theme.accent, width: 1.4 },
  })
  curY += 0.28

  drawImageBodyLines(slide, theme, spec, { x: txtX, y: curY, w: txtW, h: 6.45 - curY }, theme.ink)

  // Compact folio page number on the text half only
  slide.addText(`${String(ctx.slideNum).padStart(2, '0')} / ${String(ctx.totalSlides).padStart(2, '0')}`, {
    x: txtX,
    y: 6.96,
    w: txtW,
    h: 0.24,
    align: imageOnLeft ? 'right' : 'left',
    fontFace: theme.bodyFont,
    fontSize: 8.5,
    color: theme.muted,
    margin: 0,
    isTextBox: true,
  })
}

function renderImageSideSlide(pres, slide, baseTheme, spec, ctx, imageOnLeft = false) {
  const variant = cleanText(spec.variant).toLowerCase().replaceAll('_', '-')
  if (variant === 'half-bleed' || variant === 'split-bleed') {
    return renderSplitBleedSlide(pres, slide, baseTheme, spec, ctx, imageOnLeft)
  }

  const theme = surfaceTheme(baseTheme, spec.surface)
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)

  const imgData = normalizeImageData(spec.image_base64)
  if (!imgData) {
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  const areaX = 0.72
  const contentY = topY + 0.18
  const contentH = 6.5 - contentY
  const textW = 5.75
  const gap = 0.44
  const imgW = SLIDE_W - 1.44 - textW - gap

  const imgX = imageOnLeft ? areaX : areaX + textW + gap
  const textX = imageOnLeft ? areaX + imgW + gap : areaX

  const isOpen = theme.style.card === 'editorial_open' || variant === 'clean'
  if (!isOpen) {
    drawCardSurface(pres, slide, theme, { x: textX, y: contentY, w: textW, h: contentH })
  } else {
    slide.addShape(pres.ShapeType.line, {
      x: textX,
      y: contentY,
      w: textW,
      h: 0,
      line: { color: theme.accent, width: 1.5 },
    })
  }

  const padX = isOpen ? 0.04 : 0.28
  const padY = isOpen ? 0.22 : 0.26
  drawImageBodyLines(
    slide,
    theme,
    spec,
    { x: textX + padX, y: contentY + padY, w: textW - padX * 2, h: contentH - padY * 2 },
    theme.ink
  )

  const hasCap = Boolean(cleanText(spec.image_caption))
  const imgBoxH = hasCap ? contentH - 0.42 : contentH

  if (!isOpen) {
    drawCardSurface(pres, slide, theme, { x: imgX, y: contentY, w: imgW, h: imgBoxH })
    slide.addImage({
      data: imgData,
      x: imgX + 0.14,
      y: contentY + 0.14,
      w: imgW - 0.28,
      h: imgBoxH - 0.28,
      sizing: { type: 'contain', w: imgW - 0.28, h: imgBoxH - 0.28 },
    })
  } else {
    slide.addImage({
      data: imgData,
      x: imgX,
      y: contentY,
      w: imgW,
      h: imgBoxH,
      sizing: { type: 'contain', w: imgW, h: imgBoxH },
    })
  }

  if (hasCap) {
    slide.addText(cleanText(spec.image_caption), {
      x: imgX,
      y: contentY + imgBoxH + 0.08,
      w: imgW,
      h: 0.3,
      align: isOpen ? 'left' : 'center',
      fontFace: theme.bodyFont,
      fontSize: 10,
      color: theme.muted,
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderHeroImageSlide(pres, slide, baseTheme, spec, ctx) {
  const theme = surfaceTheme(baseTheme, spec.surface)
  const imgData = normalizeImageData(spec.image_base64)
  if (!imgData) {
    drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
    const topY = drawSlideHeader(pres, slide, theme, spec)
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  const variant = cleanText(spec.variant).toLowerCase().replaceAll('_', '-')
  if (variant === 'full-bleed') {
    slide.background = { color: '0A0F1A' }
    slide.addImage({
      data: imgData,
      x: 0,
      y: 0,
      w: SLIDE_W,
      h: SLIDE_H,
      sizing: { type: 'cover', w: SLIDE_W, h: SLIDE_H },
    })
    // Sleek bottom caption scrim overlay
    const barH = 2.05
    slide.addShape(pres.ShapeType.rect, {
      x: 0,
      y: SLIDE_H - barH,
      w: SLIDE_W,
      h: barH,
      fill: { color: '0A0F1A', transparency: 28 },
      line: { color: '0A0F1A', transparency: 100 },
    })
    const title = cleanText(spec.title)
    if (title) {
      slide.addText(title, {
        x: 0.82,
        y: SLIDE_H - barH + 0.24,
        w: 11.7,
        h: 0.62,
        fontFace: theme.headingFont,
        fontSize: fitFontSize(title, 11.7, 0.62, 26, 18),
        bold: true,
        color: 'FFFFFF',
        margin: 0,
        isTextBox: true,
      })
    }
    const detail = [
      cleanText(spec.subtitle),
      cleanText(spec.image_caption),
      ...(Array.isArray(spec.paragraphs) ? spec.paragraphs.map(cleanText) : []),
      ...(Array.isArray(spec.bullets) ? spec.bullets.map(cleanText) : []),
    ]
      .filter(Boolean)
      .join('  ·  ')
    if (detail) {
      slide.addText(detail, {
        x: 0.82,
        y: SLIDE_H - barH + 0.94,
        w: 11.7,
        h: 0.78,
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(detail, 11.7, 0.78, 13.5, 10.5),
        color: 'E2E8F0',
        margin: 0,
        isTextBox: true,
      })
    }
    return
  }

  // Widescreen gallery showcase with clean header + large centered hero visual + bottom caption
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = cleanText(spec.title) ? drawSlideHeader(pres, slide, theme, spec) : 0.6
  const areaX = 0.72
  const areaW = SLIDE_W - 1.44
  const capParts = [
    cleanText(spec.image_caption),
    ...(Array.isArray(spec.paragraphs) ? spec.paragraphs.map(cleanText) : []),
    ...(Array.isArray(spec.bullets) ? spec.bullets.map(cleanText) : []),
  ].filter(Boolean)
  const capText = capParts.join('  ·  ')
  const imgY = topY + 0.12
  const imgH = (capText ? 5.95 : 6.52) - imgY

  slide.addImage({
    data: imgData,
    x: areaX,
    y: imgY,
    w: areaW,
    h: imgH,
    sizing: { type: 'contain', w: areaW, h: imgH },
  })

  if (capText) {
    slide.addText(capText, {
      x: areaX,
      y: imgY + imgH + 0.14,
      w: areaW,
      h: 0.44,
      align: 'center',
      fontFace: theme.bodyFont,
      fontSize: fitFontSize(capText, areaW, 0.44, 12, 9.5),
      color: theme.muted,
      margin: 0,
      isTextBox: true,
    })
  }
}

/* =========================== QUOTE & CLOSING RENDERERS =========================== */

function renderQuoteSlide(pres, slide, baseTheme, spec, ctx) {
  const theme = surfaceTheme(baseTheme, spec.surface)
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })

  const quoteText = cleanText(spec.quote?.text || spec.title || spec.paragraphs?.[0])
  const author = cleanText(spec.quote?.author || spec.subtitle)
  const role = cleanText(spec.quote?.role)
  const isLeftAligned = theme.style.chrome === 'swiss' || theme.style.chrome === 'consulting'

  slide.addText('“', {
    x: isLeftAligned ? 1.0 : 1.2,
    y: 1.2,
    w: 1.2,
    h: 1.1,
    fontFace: 'Georgia',
    fontSize: 84,
    bold: true,
    color: theme.accent,
    margin: 0,
    isTextBox: true,
  })

  slide.addText(quoteText, {
    x: isLeftAligned ? 1.05 : 1.5,
    y: 2.2,
    w: isLeftAligned ? 11.1 : 10.3,
    h: 2.45,
    align: isLeftAligned ? 'left' : 'center',
    valign: 'middle',
    fontFace: theme.headingFont,
    fontSize: fitFontSize(quoteText, 10.3, 2.45, 30, 17, 1.38),
    bold: true,
    color: theme.ink,
    margin: 0,
    isTextBox: true,
  })

  slide.addShape(pres.ShapeType.line, {
    x: isLeftAligned ? 1.05 : (SLIDE_W - 1.2) / 2,
    y: 4.88,
    w: 1.2,
    h: 0,
    line: { color: theme.accent, width: 1.6 },
  })

  const attrib = [author, role].filter(Boolean).join(' · ')
  if (attrib) {
    slide.addText(attrib, {
      x: isLeftAligned ? 1.05 : 2.0,
      y: 5.14,
      w: isLeftAligned ? 10.8 : 9.3,
      h: 0.42,
      align: isLeftAligned ? 'left' : 'center',
      fontFace: theme.bodyFont,
      fontSize: 13.5,
      color: theme.muted,
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderClosingSlide(pres, slide, theme, spec, ctx) {
  const closingStyle = theme.style.closing
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: false, isDarkSurface: true })

  const bullets = Array.isArray(spec.bullets) ? spec.bullets.map(cleanText).filter(Boolean).slice(0, 4) : []
  const kicker = cleanText(spec.kicker)
  const title = cleanText(spec.title) || (theme.isCJK ? '谢谢观看' : 'Thank You')
  const sub =
    cleanText(spec.subtitle) ||
    (Array.isArray(spec.paragraphs) && spec.paragraphs.length > 0 ? cleanText(spec.paragraphs[0]) : '')

  const isLeftAligned = closingStyle === 'consulting_band' || closingStyle === 'bold_indigo'
  const align = isLeftAligned ? 'left' : 'center'
  const blockX = isLeftAligned ? 1.0 : 1.25
  const blockW = isLeftAligned ? 11.2 : 10.8
  const titleY = bullets.length > 0 ? 2.05 : 2.45

  if (kicker) {
    slide.addText(kicker.toUpperCase(), {
      x: blockX,
      y: titleY - 0.44,
      w: blockW,
      h: 0.32,
      align,
      fontFace: theme.bodyFont,
      fontSize: 11,
      bold: true,
      color: theme.accent,
      charSpacing: 2.2,
      margin: 0,
      isTextBox: true,
    })
  }

  slide.addText(title, {
    x: blockX,
    y: titleY,
    w: blockW,
    h: 1.2,
    align,
    valign: 'middle',
    fontFace: theme.headingFont,
    fontSize: fitFontSize(title, blockW, 1.2, 40, 24, 1.2),
    bold: true,
    color: theme.closingInk,
    margin: 0,
    isTextBox: true,
  })

  const dividerY = titleY + 1.3
  slide.addShape(pres.ShapeType.line, {
    x: isLeftAligned ? blockX : (SLIDE_W - 1.2) / 2,
    y: dividerY,
    w: 1.2,
    h: 0,
    line: { color: theme.accent, width: 2.0 },
  })

  let nextY = dividerY + 0.28
  if (sub) {
    const subH = bullets.length > 0 ? 0.65 : 0.9
    slide.addText(sub, {
      x: isLeftAligned ? blockX : 1.65,
      y: nextY,
      w: isLeftAligned ? 10.2 : 10.0,
      h: subH,
      align,
      valign: 'top',
      fontFace: theme.bodyFont,
      fontSize: fitFontSize(sub, 10.0, subH, 16, 11.5, 1.4),
      color: theme.closingMuted,
      margin: 0,
      isTextBox: true,
    })
    nextY += subH + 0.24
  }

  if (bullets.length > 0) {
    const count = bullets.length
    const gap = 0.22
    const maxTotalW = isLeftAligned ? 11.2 : 10.6
    const pillW = Math.min(3.3, (maxTotalW - gap * (count - 1)) / count)
    const totalW = pillW * count + gap * (count - 1)
    const startX = isLeftAligned ? blockX : (SLIDE_W - totalW) / 2
    const pillH = 0.62
    bullets.forEach((b, idx) => {
      const px = startX + idx * (pillW + gap)
      slide.addShape(pres.ShapeType.roundRect, {
        x: px,
        y: nextY,
        w: pillW,
        h: pillH,
        rectRadius: closingStyle === 'gov_crimson' ? 0.04 : 0.12,
        fill: { color: 'FFFFFF', transparency: 90 },
        line: { color: theme.accent, width: 1, transparency: 48 },
      })
      slide.addText(b, {
        x: px + 0.14,
        y: nextY + 0.06,
        w: pillW - 0.28,
        h: pillH - 0.12,
        align: 'center',
        valign: 'middle',
        fontFace: theme.bodyFont,
        fontSize: fitFontSize(b, pillW - 0.28, pillH - 0.12, 11.5, 9, 1.25),
        color: theme.closingInk,
        margin: 0,
        isTextBox: true,
      })
    })
  }
}

/* =========================== DECK BUILDER =========================== */

async function buildPptxBuffer(req) {
  const theme = resolveTheme(req)
  const pres = new PptxGenJS()
  pres.layout = 'LAYOUT_WIDE'
  pres.theme = {
    headFontFace: theme.headingFont,
    bodyFontFace: theme.bodyFont,
  }
  pres.title = cleanText(req.title) || 'Presentation'
  pres.subject = cleanText(req.subtitle) || ''
  pres.author = cleanText(req.author) || 'Mowan AI'

  const rawSlides = Array.isArray(req.slides) ? req.slides : []
  const slides = [...rawSlides]

  const firstLayout = slides.length > 0 ? cleanText(slides[0].layout).toLowerCase() : ''
  const hasExplicitCover = firstLayout === 'title' || firstLayout === 'cover'
  if (slides.length === 0) {
    slides.push({
      layout: 'title',
      title: cleanText(req.title) || 'Presentation',
      subtitle: cleanText(req.subtitle),
    })
  } else if (!hasExplicitCover && req.auto_cover === true) {
    slides.unshift({
      layout: 'title',
      title: cleanText(req.title) || 'Presentation',
      subtitle: cleanText(req.subtitle),
    })
  }

  const totalSlides = slides.length
  const deckTitle = cleanText(req.title) || 'Presentation'
  const footerText = cleanText(req.footer_text) || `${deckTitle} · ${totalSlides} Pages`

  for (let i = 0; i < totalSlides; i += 1) {
    const spec = slides[i] || {}
    const slide = pres.addSlide()
    const layout = normalizeSlideLayout(spec, i, totalSlides)
    const ctx = {
      slideNum: i + 1,
      totalSlides,
      footerText,
      deckTitle,
    }

    switch (layout) {
      case 'title':
        renderTitleSlide(pres, slide, theme, spec, req, ctx)
        break
      case 'agenda':
        renderAgendaSlide(pres, slide, theme, spec, ctx)
        break
      case 'section':
        renderSectionSlide(pres, slide, theme, spec, ctx)
        break
      case 'cards-grid':
        renderCardsGridSlide(pres, slide, theme, spec, ctx)
        break
      case 'kpi-metrics':
        renderKpiMetricsSlide(pres, slide, theme, spec, ctx)
        break
      case 'two-column':
        renderTwoColumnSlide(pres, slide, theme, spec, ctx, false)
        break
      case 'comparison':
        renderTwoColumnSlide(pres, slide, theme, spec, ctx, true)
        break
      case 'timeline':
        renderTimelineSlide(pres, slide, theme, spec, ctx)
        break
      case 'table':
        renderTableSlide(pres, slide, theme, spec, ctx)
        break
      case 'chart':
        renderChartSlide(pres, slide, theme, spec, ctx)
        break
      case 'image-right':
        renderImageSideSlide(pres, slide, theme, spec, ctx, false)
        break
      case 'image-left':
        renderImageSideSlide(pres, slide, theme, spec, ctx, true)
        break
      case 'hero-image':
        renderHeroImageSlide(pres, slide, theme, spec, ctx)
        break
      case 'split-bleed':
        renderSplitBleedSlide(pres, slide, theme, spec, ctx, cleanText(spec.variant).toLowerCase() === 'left')
        break
      case 'quote':
        renderQuoteSlide(pres, slide, theme, spec, ctx)
        break
      case 'closing':
        renderClosingSlide(pres, slide, theme, spec, ctx)
        break
      case 'bullets':
      default:
        renderBulletsSlide(pres, slide, theme, spec, ctx)
        break
    }

    if (cleanText(spec.notes)) {
      slide.addNotes(cleanText(spec.notes))
    }
  }

  const output = await pres.write({ outputType: 'nodebuffer' })
  return Buffer.isBuffer(output) ? output : Buffer.from(output)
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

try {
  const rawInput = await readStdin()
  if (!rawInput.trim()) {
    throw new Error('Empty PPTX specification on stdin')
  }
  const req = JSON.parse(rawInput)
  const buf = await buildPptxBuffer(req)
  process.stdout.write(buf)
} catch (err) {
  const message = err instanceof Error ? err.stack || err.message : String(err)
  process.stderr.write(`pptxgen render error: ${message}\n`)
  process.exit(1)
}
