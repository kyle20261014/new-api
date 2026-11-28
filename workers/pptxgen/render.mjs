#!/usr/bin/env node
/*
Copyright (C) 2023-2026 QuantumNous

PptxGenJS multi-layout 16:9 presentation renderer aligned with Xuelang AI's
design architecture: reads GenerateDocRequest JSON from stdin, writes valid
.pptx OOXML binary to stdout.
*/
import PptxGenJS from 'pptxgenjs'

const SLIDE_W = 13.333
const SLIDE_H = 7.5
const DEFAULT_FONT = 'Microsoft YaHei'

const THEMES = {
  navy_teal: {
    name: 'Navy Teal',
    dark: false,
    bg: 'F7F9FB',
    wash: '0EA5E9',
    primary: '1E3A5F',
    accent: '12B0A0',
    ink: '0F172A',
    muted: '64748B',
    cardBg: 'FFFFFF',
    cardBorder: '1E3A5F',
    subtleBg: 'EEF4F8',
    closingBg: '0F172A',
    closingInk: 'FFFFFF',
    closingMuted: 'CBD5E1',
    chartColors: ['1E3A5F', '12B0A0', '0EA5E9', 'F59E0B', '6366F1', 'EC4899'],
  },
  dark_tech: {
    name: 'Dark Tech',
    dark: true,
    bg: '0B1120',
    wash: '38BDF8',
    primary: '38BDF8',
    accent: '818CF8',
    ink: 'F8FAFC',
    muted: '94A3B8',
    cardBg: '131C31',
    cardBorder: '38BDF8',
    subtleBg: '17223B',
    closingBg: '060A14',
    closingInk: 'FFFFFF',
    closingMuted: '94A3B8',
    chartColors: ['38BDF8', '818CF8', '2DD4BF', 'FBBF24', 'F472B6', '34D399'],
  },
  minimal_light: {
    name: 'Minimal Light',
    dark: false,
    bg: 'FFFFFF',
    wash: 'CBD5E1',
    primary: '111827',
    accent: '2563EB',
    ink: '111827',
    muted: '6B7280',
    cardBg: 'F8FAFC',
    cardBorder: 'CBD5E1',
    subtleBg: 'F1F5F9',
    closingBg: '111827',
    closingInk: 'FFFFFF',
    closingMuted: 'CBD5E1',
    chartColors: ['2563EB', '111827', '0EA5E9', '10B981', 'F59E0B', '8B5CF6'],
  },
  editorial_warm: {
    name: 'Editorial Warm',
    dark: false,
    bg: 'FAF8F5',
    wash: 'D97706',
    primary: '7C2D12',
    accent: 'D97706',
    ink: '1C1917',
    muted: '78716C',
    cardBg: 'FFFFFF',
    cardBorder: 'D6CFC7',
    subtleBg: 'F5EFE6',
    closingBg: '292524',
    closingInk: 'FFFFFF',
    closingMuted: 'D6D3D1',
    chartColors: ['7C2D12', 'D97706', '0D9488', 'B45309', '57534E', 'EA580C'],
  },
  pitch_bold: {
    name: 'Pitch Bold',
    dark: false,
    bg: 'F8FAFC',
    wash: '6366F1',
    primary: '1E1B4B',
    accent: 'F97316',
    ink: '0F172A',
    muted: '475569',
    cardBg: 'FFFFFF',
    cardBorder: '1E1B4B',
    subtleBg: 'EEF2FF',
    closingBg: '1E1B4B',
    closingInk: 'FFFFFF',
    closingMuted: 'C7D2FE',
    chartColors: ['F97316', '1E1B4B', '6366F1', '0EA5E9', '10B981', 'EC4899'],
  },
  gov_red: {
    name: 'Government Formal',
    dark: false,
    bg: 'FCFCFD',
    wash: '991B1B',
    primary: '991B1B',
    accent: 'B45309',
    ink: '111827',
    muted: '4B5563',
    cardBg: 'FFFFFF',
    cardBorder: '991B1B',
    subtleBg: 'FEF2F2',
    closingBg: '7F1D1D',
    closingInk: 'FFFFFF',
    closingMuted: 'FECACA',
    chartColors: ['991B1B', 'B45309', '1E3A5F', '0F766E', '4B5563', 'DC2626'],
  },
}

const THEME_ALIASES = {
  corporate: 'navy_teal',
  editorial: 'editorial_warm',
  minimal: 'minimal_light',
  business: 'navy_teal',
  tech: 'dark_tech',
  dark: 'dark_tech',
  light: 'minimal_light',
  official: 'gov_red',
}

function hex6(raw, fallback) {
  if (typeof raw !== 'string') return fallback
  const cleaned = raw.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase()
  }
  return fallback
}

function resolveTheme(req) {
  const rawKey = String(req.theme_preset || 'navy_teal')
    .trim()
    .toLowerCase()
    .replaceAll('-', '_')
  const key = THEME_ALIASES[rawKey] || rawKey
  const base = THEMES[key] || THEMES.navy_teal
  const primary = hex6(req.primary_color, base.primary)
  const accent = hex6(req.accent_color, base.accent)
  const bg = hex6(req.background_color, base.bg)
  const chartColors = [primary, accent, ...base.chartColors.slice(2)]
  return {
    ...base,
    primary,
    accent,
    bg,
    chartColors,
  }
}

function makeCardShadow(isDark) {
  return {
    type: 'outer',
    color: isDark ? '000000' : '0F172A',
    opacity: isDark ? 0.35 : 0.08,
    blur: 8,
    offset: 3,
    angle: 90,
  }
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

function cleanText(val) {
  return String(val ?? '').trim()
}

function normalizeSlideLayout(slide, idx, total) {
  const raw = cleanText(slide.layout).toLowerCase().replaceAll('_', '-')
  const valid = new Set([
    'title',
    'cover',
    'section',
    'cards-grid',
    'cards',
    'kpi-metrics',
    'kpi',
    'metrics',
    'two-column',
    'comparison',
    'bullets',
    'content',
    'timeline',
    'steps',
    'process',
    'table',
    'chart',
    'image-text',
    'image',
    'quote',
    'closing',
    'ending',
    'thank-you',
  ])
  if (valid.has(raw)) {
    if (raw === 'cover') return 'title'
    if (raw === 'cards') return 'cards-grid'
    if (raw === 'kpi' || raw === 'metrics') return 'kpi-metrics'
    if (raw === 'comparison') return 'two-column'
    if (raw === 'steps' || raw === 'process') return 'timeline'
    if (raw === 'image') return 'image-text'
    if (raw === 'ending' || raw === 'thank-you') return 'closing'
    if (raw !== 'content') return raw
  }
  // Smart layout auto-detection when layout is omitted or generic "content"
  if (slide.chart && Array.isArray(slide.chart.series) && slide.chart.series.length > 0) {
    return 'chart'
  }
  if (slide.table && (slide.table.headers?.length || slide.table.rows?.length)) {
    return 'table'
  }
  if (slide.image_base64) {
    return 'image-text'
  }
  if (Array.isArray(slide.cards) && slide.cards.length > 0) {
    return 'cards-grid'
  }
  if (Array.isArray(slide.metrics) && slide.metrics.length > 0) {
    return 'kpi-metrics'
  }
  if (Array.isArray(slide.columns) && slide.columns.length >= 2) {
    return 'two-column'
  }
  if (Array.isArray(slide.steps) && slide.steps.length > 0) {
    return 'timeline'
  }
  if (slide.quote && cleanText(slide.quote.text)) {
    return 'quote'
  }
  if (idx === 0 && !slide.bullets?.length && !slide.paragraphs?.length && total > 1) {
    return 'title'
  }
  return 'bullets'
}

/**
 * Draw Xuelang-inspired architectural canvas layer:
 * base fill, subtle wash, 9x5 dot matrix, top-right accent hairline,
 * footer hairline, L-corner crop marks, and optional top progress bar.
 */
function drawCanvasChrome(pres, slide, theme, opts) {
  const { isContent, slideNum, totalSlides, footerText, isDarkSurface } = opts
  const bgColor = isDarkSurface ? theme.closingBg : theme.bg
  slide.background = { color: bgColor }

  // Subtle atmosphere wash
  slide.addShape(pres.ShapeType.rect, {
    x: 0,
    y: 0,
    w: SLIDE_W,
    h: SLIDE_H,
    fill: { color: theme.wash, transparency: isDarkSurface ? 94 : 96 },
    line: { color: theme.wash, transparency: 100 },
  })

  // Architectural 9x5 subtle dot matrix
  const dotColor = isDarkSurface ? 'FFFFFF' : theme.primary
  const dotTrans = isDarkSurface ? 90 : 88
  for (let row = 0; row < 5; row += 1) {
    const dy = 0.5 + row * 1.4
    for (let col = 0; col < 9; col += 1) {
      const dx = 0.6 + col * 1.3
      slide.addShape(pres.ShapeType.ellipse, {
        x: dx,
        y: dy,
        w: 0.06,
        h: 0.06,
        fill: { color: dotColor, transparency: dotTrans },
        line: { color: dotColor, transparency: 100 },
      })
    }
  }

  // Top-right accent hairline
  slide.addShape(pres.ShapeType.line, {
    x: 9.0,
    y: 0.4,
    w: 2.8,
    h: 0,
    line: { color: theme.accent, width: 1, transparency: 82 },
  })

  // Bottom footer hairline
  slide.addShape(pres.ShapeType.line, {
    x: 0.72,
    y: 6.82,
    w: 11.89,
    h: 0,
    line: {
      color: isDarkSurface ? 'FFFFFF' : theme.muted,
      width: 1,
      transparency: isDarkSurface ? 84 : 84,
    },
  })

  // L-shaped architectural corner crop marks (top-left & bottom-right)
  const cropColor = isDarkSurface ? 'FFFFFF' : theme.primary
  const cropTrans = isDarkSurface ? 82 : 82
  slide.addShape(pres.ShapeType.line, {
    x: 0.42,
    y: 0.36,
    w: 0.42,
    h: 0,
    line: { color: cropColor, width: 1, transparency: cropTrans },
  })
  slide.addShape(pres.ShapeType.line, {
    x: 0.42,
    y: 0.36,
    w: 0,
    h: 0.42,
    line: { color: cropColor, width: 1, transparency: cropTrans },
  })
  slide.addShape(pres.ShapeType.line, {
    x: 12.49,
    y: 7.08,
    w: 0.42,
    h: 0,
    line: { color: cropColor, width: 1, transparency: cropTrans },
  })
  slide.addShape(pres.ShapeType.line, {
    x: 12.91,
    y: 6.66,
    w: 0,
    h: 0.42,
    line: { color: cropColor, width: 1, transparency: cropTrans },
  })

  // Top dual-tone progress bar on content slides
  if (isContent) {
    slide.addShape(pres.ShapeType.rect, {
      x: 0,
      y: 0,
      w: SLIDE_W,
      h: 0.045,
      fill: { color: theme.primary, transparency: 42 },
      line: { color: theme.primary, transparency: 100 },
    })
    const progressW = Math.min(
      SLIDE_W,
      Math.max(1.8, (slideNum / Math.max(1, totalSlides)) * SLIDE_W)
    )
    slide.addShape(pres.ShapeType.rect, {
      x: 0,
      y: 0,
      w: progressW,
      h: 0.045,
      fill: { color: theme.accent },
      line: { color: theme.accent, transparency: 100 },
    })
  }

  // Footer text + page number
  const footerColor = isDarkSurface ? theme.closingMuted : theme.muted
  if (footerText) {
    slide.addText(footerText, {
      x: 0.72,
      y: 6.97,
      w: 8.6,
      h: 0.24,
      fontFace: DEFAULT_FONT,
      fontSize: 8.5,
      color: footerColor,
      margin: 0,
      isTextBox: true,
    })
  }
  slide.addText(`${slideNum} / ${totalSlides}`, {
    x: 11.15,
    y: 6.97,
    w: 1.26,
    h: 0.24,
    align: 'right',
    fontFace: DEFAULT_FONT,
    fontSize: 8.5,
    color: footerColor,
    margin: 0,
    isTextBox: true,
  })
}

function drawSlideHeader(pres, slide, theme, spec) {
  // Small accent pill above slide title (exact Xuelang Slide 2 motif)
  slide.addShape(pres.ShapeType.roundRect, {
    x: 0.72,
    y: 0.5,
    w: 0.36,
    h: 0.075,
    rectRadius: 0.5,
    fill: { color: theme.accent },
    line: { color: theme.accent, transparency: 100 },
  })

  if (cleanText(spec.kicker)) {
    slide.addText(cleanText(spec.kicker).toUpperCase(), {
      x: 1.2,
      y: 0.43,
      w: 6.0,
      h: 0.22,
      fontFace: DEFAULT_FONT,
      fontSize: 9.5,
      bold: true,
      color: theme.accent,
      charSpacing: 1.2,
      margin: 0,
      isTextBox: true,
    })
  }

  const title = cleanText(spec.title) || 'Overview'
  const titlePt = fitFontSize(title, 11.85, 0.62, 26, 18)
  slide.addText(title, {
    x: 0.72,
    y: 0.68,
    w: 11.85,
    h: 0.62,
    fontFace: DEFAULT_FONT,
    fontSize: titlePt,
    bold: true,
    color: theme.ink,
    margin: 0,
    valign: 'middle',
    isTextBox: true,
  })

  const sub = cleanText(spec.subtitle)
  if (sub) {
    const subPt = fitFontSize(sub, 11.85, 0.34, 12.5, 10)
    slide.addText(sub, {
      x: 0.72,
      y: 1.28,
      w: 11.85,
      h: 0.34,
      fontFace: DEFAULT_FONT,
      fontSize: subPt,
      color: theme.muted,
      margin: 0,
      isTextBox: true,
    })
    return 1.72
  }
  return 1.5
}

/* =========================== LAYOUT RENDERERS =========================== */

function renderTitleSlide(pres, slide, theme, spec, req, ctx) {
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: false, isDarkSurface: theme.dark })

  // Soft accent wash overlay (matches Xuelang Slide 1)
  slide.addShape(pres.ShapeType.rect, {
    x: 0,
    y: 0,
    w: SLIDE_W,
    h: SLIDE_H,
    fill: { color: theme.wash, transparency: theme.dark ? 92 : 90 },
    line: { color: theme.wash, transparency: 100 },
  })

  // Left vertical rounded accent bar
  slide.addShape(pres.ShapeType.roundRect, {
    x: 1.0,
    y: 2.1,
    w: 0.12,
    h: 2.15,
    rectRadius: 0.5,
    fill: { color: theme.accent },
    line: { color: theme.accent, transparency: 100 },
  })

  const kicker = cleanText(spec.kicker) || 'PRESENTATION'
  slide.addText(kicker.toUpperCase(), {
    x: 1.32,
    y: 1.66,
    w: 9.8,
    h: 0.34,
    fontFace: DEFAULT_FONT,
    fontSize: 12,
    bold: true,
    color: theme.accent,
    charSpacing: 2.2,
    margin: 0,
    isTextBox: true,
  })

  const title = cleanText(spec.title) || cleanText(req.title) || 'Presentation'
  const titlePt = fitFontSize(title, 10.8, 1.55, 42, 26, 1.2)
  slide.addText(title, {
    x: 1.32,
    y: 2.12,
    w: 10.8,
    h: 1.55,
    fontFace: DEFAULT_FONT,
    fontSize: titlePt,
    bold: true,
    color: theme.ink,
    margin: 0,
    valign: 'middle',
    isTextBox: true,
  })

  const subtitle = cleanText(spec.subtitle) || cleanText(req.subtitle)
  if (subtitle) {
    const subPt = fitFontSize(subtitle, 10.2, 0.72, 18, 13)
    slide.addText(subtitle, {
      x: 1.32,
      y: 3.84,
      w: 10.2,
      h: 0.72,
      fontFace: DEFAULT_FONT,
      fontSize: subPt,
      color: theme.muted,
      margin: 0,
      isTextBox: true,
    })
  }

  const metaParts = [cleanText(req.author), cleanText(spec.meta)].filter(Boolean)
  if (metaParts.length > 0) {
    slide.addText(metaParts.join('  |  '), {
      x: 1.32,
      y: 4.86,
      w: 9.5,
      h: 0.34,
      fontFace: DEFAULT_FONT,
      fontSize: 11.5,
      color: theme.muted,
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderSectionSlide(pres, slide, theme, spec, ctx) {
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: false, isDarkSurface: true })

  const sectionNum = cleanText(spec.kicker) || String(ctx.slideNum).padStart(2, '0')
  const numWithLabel = sectionNum.match(/^(\d{1,2})\s*[/·\-—|:]\s*(.+)$/)
  if (numWithLabel) {
    // e.g. "01 / FROM ACCESS TO GOVERNANCE" -> giant "01" + sleek tracked label beside it
    slide.addText(numWithLabel[1], {
      x: 1.0,
      y: 1.5,
      w: 1.45,
      h: 1.0,
      fontFace: DEFAULT_FONT,
      fontSize: 52,
      bold: true,
      color: theme.accent,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })
    const labelText = numWithLabel[2].trim().toUpperCase()
    slide.addText(labelText, {
      x: 2.55,
      y: 1.82,
      w: 9.2,
      h: 0.42,
      fontFace: DEFAULT_FONT,
      fontSize: fitFontSize(labelText, 9.2, 0.42, 13.5, 10),
      bold: true,
      color: theme.closingMuted,
      charSpacing: 1.8,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })
  } else if (visualUnits(sectionNum) <= 5) {
    slide.addText(sectionNum, {
      x: 1.0,
      y: 1.55,
      w: 3.5,
      h: 1.05,
      fontFace: DEFAULT_FONT,
      fontSize: 54,
      bold: true,
      color: theme.accent,
      margin: 0,
      isTextBox: true,
    })
  } else {
    const kickerText = sectionNum.toUpperCase()
    slide.addText(kickerText, {
      x: 1.0,
      y: 2.08,
      w: 10.8,
      h: 0.48,
      fontFace: DEFAULT_FONT,
      fontSize: fitFontSize(kickerText, 10.8, 0.48, 15, 11),
      bold: true,
      color: theme.accent,
      charSpacing: 2.0,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })
  }

  const title = cleanText(spec.title) || 'Section'
  const titlePt = fitFontSize(title, 10.8, 1.3, 38, 24, 1.2)
  slide.addText(title, {
    x: 1.0,
    y: 2.75,
    w: 10.8,
    h: 1.3,
    fontFace: DEFAULT_FONT,
    fontSize: titlePt,
    bold: true,
    color: theme.closingInk,
    margin: 0,
    isTextBox: true,
  })

  slide.addShape(pres.ShapeType.roundRect, {
    x: 1.0,
    y: 4.18,
    w: 0.9,
    h: 0.08,
    rectRadius: 0.5,
    fill: { color: theme.accent },
    line: { color: theme.accent, transparency: 100 },
  })

  const sub = cleanText(spec.subtitle) || (spec.paragraphs?.[0] ? cleanText(spec.paragraphs[0]) : '')
  if (sub) {
    slide.addText(sub, {
      x: 1.0,
      y: 4.46,
      w: 10.4,
      h: 0.85,
      fontFace: DEFAULT_FONT,
      fontSize: fitFontSize(sub, 10.4, 0.85, 16, 12),
      color: theme.closingMuted,
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderCardsGridSlide(pres, slide, theme, spec, ctx) {
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)

  let cards = Array.isArray(spec.cards) ? spec.cards.filter((c) => c && (c.title || c.description || c.value)) : []
  // Fallback if model put card lines in bullets instead of cards[]
  if (cards.length === 0 && Array.isArray(spec.bullets) && spec.bullets.length > 0) {
    cards = spec.bullets.slice(0, 6).map((b, i) => {
      const parts = String(b).split(/[：:]/)
      if (parts.length >= 2) {
        return {
          badge: String(i + 1).padStart(2, '0'),
          title: parts[0].trim(),
          description: parts.slice(1).join('：').trim(),
        }
      }
      return {
        badge: String(i + 1).padStart(2, '0'),
        title: String(b).trim(),
        description: '',
      }
    })
  }
  if (cards.length === 0) {
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  const count = Math.min(cards.length, 8)
  const visible = cards.slice(0, count)

  // Smart symmetric grid (4 cards -> balanced 2x2 instead of Xuelang's lopsided 3+1!)
  let cols = 3
  if (count === 1) cols = 1
  else if (count === 2 || count === 4) cols = 2
  else if (count <= 6) cols = 3
  else cols = 4
  const rows = Math.ceil(count / cols)

  const areaX = 0.72
  const areaW = SLIDE_W - 1.44
  const areaY = topY + 0.12
  const areaH = 6.56 - areaY
  const gapX = cols >= 4 ? 0.22 : 0.32
  const gapY = 0.28
  const cardW = (areaW - gapX * (cols - 1)) / cols
  const hasAnyValue = visible.some((c) => Boolean(cleanText(c.value)))
  const singleRowMaxH = hasAnyValue ? 3.85 : 3.25
  const cardH = Math.min(rows === 1 ? singleRowMaxH : 2.35, (areaH - gapY * (rows - 1)) / rows)
  const totalGridH = cardH * rows + gapY * (rows - 1)
  const startY = areaY + Math.max(0, (areaH - totalGridH) * (rows === 1 ? 0.36 : 0.22))

  visible.forEach((card, i) => {
    const r = Math.floor(i / cols)
    const c = i % cols
    const itemsInRow = r === rows - 1 ? count - r * cols : cols
    const rowW = itemsInRow * cardW + (itemsInRow - 1) * gapX
    const rowStartX = areaX + (areaW - rowW) / 2
    const x = rowStartX + c * (cardW + gapX)
    const y = startY + r * (cardH + gapY)

    const barColor =
      card.accent === 'primary'
        ? theme.primary
        : card.accent === 'accent'
          ? theme.accent
          : i % 2 === 0
            ? theme.accent
            : theme.primary

    // Shadowed rounded card surface
    slide.addShape(pres.ShapeType.roundRect, {
      x,
      y,
      w: cardW,
      h: cardH,
      rectRadius: 0.07,
      fill: { color: theme.cardBg, transparency: theme.dark ? 4 : 3 },
      line: { color: theme.cardBorder, width: 1, transparency: theme.dark ? 72 : 82 },
      shadow: makeCardShadow(theme.dark),
    })

    // Top rounded bar inside card (matches Xuelang Slide 2 signature card style)
    slide.addShape(pres.ShapeType.roundRect, {
      x: x + 0.2,
      y: y + 0.16,
      w: cardW - 0.4,
      h: 0.075,
      rectRadius: 0.5,
      fill: { color: barColor },
      line: { color: barColor, transparency: 100 },
    })

    // Sequence index ("01", "02", ...)
    const badge = cleanText(card.badge) || String(i + 1).padStart(2, '0')
    slide.addText(badge, {
      x: x + 0.22,
      y: y + 0.34,
      w: 1.0,
      h: 0.36,
      fontFace: DEFAULT_FONT,
      fontSize: 16.5,
      bold: true,
      color: theme.accent,
      margin: 0,
      isTextBox: true,
    })

    // Optional pill tag on top-right of card
    const tag = cleanText(card.tag)
    if (tag) {
      const tagW = Math.min(cardW * 0.44, Math.max(0.9, visualUnits(tag) * 0.1 + 0.36))
      const tagX = x + cardW - 0.22 - tagW
      slide.addShape(pres.ShapeType.roundRect, {
        x: tagX,
        y: y + 0.35,
        w: tagW,
        h: 0.28,
        rectRadius: 0.5,
        fill: { color: theme.primary, transparency: theme.dark ? 76 : 86 },
        line: { color: theme.primary, width: 0.8, transparency: theme.dark ? 52 : 62 },
      })
      slide.addText(tag, {
        x: tagX + 0.06,
        y: y + 0.36,
        w: tagW - 0.12,
        h: 0.26,
        align: 'center',
        valign: 'middle',
        fontFace: DEFAULT_FONT,
        fontSize: 9.5,
        bold: true,
        color: theme.dark ? theme.primary : theme.primary,
        margin: 0,
        isTextBox: true,
      })
    }

    let cursorY = rows > 1 && cleanText(card.value) ? y + 0.68 : y + 0.78

    // Optional hero value inside card
    const val = cleanText(card.value)
    if (val) {
      const valH = rows === 1 ? 0.72 : 0.38
      slide.addText(val, {
        x: x + 0.22,
        y: cursorY,
        w: cardW - 0.44,
        h: valH,
        fontFace: DEFAULT_FONT,
        fontSize: fitFontSize(val, cardW - 0.44, valH, rows === 1 ? 30 : 19, 13, 1.12),
        bold: true,
        color: barColor,
        margin: 0,
        isTextBox: true,
      })
      cursorY += valH + (rows === 1 ? 0.06 : 0.04)
    }

    // Card title
    const cTitle = cleanText(card.title)
    if (cTitle) {
      const titleH = rows === 1 ? 0.48 : 0.34
      slide.addText(cTitle, {
        x: x + 0.22,
        y: cursorY,
        w: cardW - 0.44,
        h: titleH,
        fontFace: DEFAULT_FONT,
        fontSize: fitFontSize(cTitle, cardW - 0.44, titleH, rows === 1 ? 16.5 : 14, 11, 1.22),
        bold: true,
        color: theme.ink,
        margin: 0,
        isTextBox: true,
      })
      cursorY += titleH + (rows === 1 ? 0.06 : 0.04)
    }

    // Card description
    const cDesc = cleanText(card.description)
    if (cDesc) {
      const descH = Math.max(0.42, y + cardH - 0.16 - cursorY)
      slide.addText(cDesc, {
        x: x + 0.22,
        y: cursorY,
        w: cardW - 0.44,
        h: descH,
        fontFace: DEFAULT_FONT,
        fontSize: fitFontSize(cDesc, cardW - 0.44, descH, rows === 1 ? 13 : 11, 9, 1.32),
        color: theme.muted,
        margin: 0,
        valign: 'top',
        isTextBox: true,
      })
    }
  })
}

function renderKpiMetricsSlide(pres, slide, theme, spec, ctx) {
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)

  const metrics = Array.isArray(spec.metrics) && spec.metrics.length > 0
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
  const gap = 0.28
  const cardW = (areaW - gap * (count - 1)) / count
  const cardY = topY + 0.2
  const cardH = hasTakeaway ? 3.55 : 4.45

  visible.forEach((m, i) => {
    const x = areaX + i * (cardW + gap)
    const accentColor = i % 2 === 0 ? theme.accent : theme.primary

    slide.addShape(pres.ShapeType.roundRect, {
      x,
      y: cardY,
      w: cardW,
      h: cardH,
      rectRadius: 0.08,
      fill: { color: theme.cardBg },
      line: { color: theme.cardBorder, width: 1, transparency: theme.dark ? 70 : 84 },
      shadow: makeCardShadow(theme.dark),
    })

    // Top accent pill
    slide.addShape(pres.ShapeType.roundRect, {
      x: x + 0.24,
      y: cardY + 0.22,
      w: 0.52,
      h: 0.08,
      rectRadius: 0.5,
      fill: { color: accentColor },
      line: { color: accentColor, transparency: 100 },
    })

    const tag = cleanText(m.tag || m.delta)
    if (tag) {
      const tw = Math.min(cardW - 1.1, Math.max(0.85, visualUnits(tag) * 0.1 + 0.32))
      slide.addShape(pres.ShapeType.roundRect, {
        x: x + cardW - 0.24 - tw,
        y: cardY + 0.2,
        w: tw,
        h: 0.28,
        rectRadius: 0.5,
        fill: { color: accentColor, transparency: 84 },
        line: { color: accentColor, width: 0.8, transparency: 55 },
      })
      slide.addText(tag, {
        x: x + cardW - 0.2 - tw,
        y: cardY + 0.21,
        w: tw - 0.08,
        h: 0.26,
        align: 'center',
        valign: 'middle',
        fontFace: DEFAULT_FONT,
        fontSize: 9.5,
        bold: true,
        color: accentColor,
        margin: 0,
        isTextBox: true,
      })
    }

    const val = cleanText(m.value || m.badge || '--')
    slide.addText(val, {
      x: x + 0.24,
      y: cardY + 0.72,
      w: cardW - 0.48,
      h: 1.05,
      fontFace: DEFAULT_FONT,
      fontSize: fitFontSize(val, cardW - 0.48, 1.05, 38, 22, 1.1),
      bold: true,
      color: accentColor,
      margin: 0,
      valign: 'middle',
      isTextBox: true,
    })

    const label = cleanText(m.label || m.title)
    if (label) {
      slide.addText(label, {
        x: x + 0.24,
        y: cardY + 1.86,
        w: cardW - 0.48,
        h: 0.42,
        fontFace: DEFAULT_FONT,
        fontSize: fitFontSize(label, cardW - 0.48, 0.42, 14.5, 11),
        bold: true,
        color: theme.ink,
        margin: 0,
        isTextBox: true,
      })
    }

    const desc = cleanText(m.description)
    if (desc) {
      const dh = Math.max(0.5, cardY + cardH - 0.22 - (cardY + 2.34))
      slide.addText(desc, {
        x: x + 0.24,
        y: cardY + 2.34,
        w: cardW - 0.48,
        h: dh,
        fontFace: DEFAULT_FONT,
        fontSize: fitFontSize(desc, cardW - 0.48, dh, 11.5, 9.5),
        color: theme.muted,
        margin: 0,
        isTextBox: true,
      })
    }
  })

  if (hasTakeaway) {
    const summary = cleanText(spec.paragraphs?.[0] || spec.bullets?.[0])
    const barY = cardY + cardH + 0.28
    const barH = Math.min(0.95, 6.62 - barY)
    slide.addShape(pres.ShapeType.roundRect, {
      x: areaX,
      y: barY,
      w: areaW,
      h: barH,
      rectRadius: 0.08,
      fill: { color: theme.subtleBg },
      line: { color: theme.accent, width: 1, transparency: 65 },
    })
    slide.addText(summary, {
      x: areaX + 0.28,
      y: barY + 0.1,
      w: areaW - 0.56,
      h: barH - 0.2,
      fontFace: DEFAULT_FONT,
      fontSize: fitFontSize(summary, areaW - 0.56, barH - 0.2, 13, 10.5),
      color: theme.ink,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderTwoColumnSlide(pres, slide, theme, spec, ctx) {
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)

  let columns = Array.isArray(spec.columns) ? spec.columns.filter((c) => c && (c.title || c.items?.length)) : []
  if (columns.length < 2 && Array.isArray(spec.bullets) && spec.bullets.length >= 2) {
    const mid = Math.ceil(spec.bullets.length / 2)
    columns = [
      { title: '核心要点 A', items: spec.bullets.slice(0, mid) },
      { title: '核心要点 B', items: spec.bullets.slice(mid) },
    ]
  }
  if (columns.length === 0) {
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  const visible = columns.slice(0, 3)
  const count = visible.length
  const areaX = 0.72
  const areaW = SLIDE_W - 1.44
  const gap = 0.34
  const colW = (areaW - gap * (count - 1)) / count
  const colY = topY + 0.14
  const colH = 6.56 - colY

  visible.forEach((col, i) => {
    const x = areaX + i * (colW + gap)
    const accentColor = col.highlight || i % 2 === 1 ? theme.accent : theme.primary

    slide.addShape(pres.ShapeType.roundRect, {
      x,
      y: colY,
      w: colW,
      h: colH,
      rectRadius: 0.08,
      fill: { color: theme.cardBg },
      line: { color: accentColor, width: col.highlight ? 1.4 : 1, transparency: col.highlight ? 45 : 78 },
      shadow: makeCardShadow(theme.dark),
    })

    // Column header band
    slide.addShape(pres.ShapeType.roundRect, {
      x: x + 0.22,
      y: colY + 0.2,
      w: colW - 0.44,
      h: 0.08,
      rectRadius: 0.5,
      fill: { color: accentColor },
      line: { color: accentColor, transparency: 100 },
    })

    const colTitle = cleanText(col.title) || `Column ${i + 1}`
    slide.addText(colTitle, {
      x: x + 0.26,
      y: colY + 0.4,
      w: colW - 0.52,
      h: 0.44,
      fontFace: DEFAULT_FONT,
      fontSize: fitFontSize(colTitle, colW - 0.52, 0.44, 17, 13),
      bold: true,
      color: theme.ink,
      margin: 0,
      isTextBox: true,
    })

    if (cleanText(col.tag)) {
      slide.addText(cleanText(col.tag), {
        x: x + 0.26,
        y: colY + 0.84,
        w: colW - 0.52,
        h: 0.26,
        fontFace: DEFAULT_FONT,
        fontSize: 10,
        bold: true,
        color: accentColor,
        margin: 0,
        isTextBox: true,
      })
    }

    const items = Array.isArray(col.items) ? col.items.map(cleanText).filter(Boolean) : []
    if (items.length > 0) {
      const listY = cleanText(col.tag) ? colY + 1.18 : colY + 0.96
      const listH = colY + colH - 0.26 - listY
      const combined = items.join('\n')
      const bodyPt = fitFontSize(combined, colW - 0.65, listH, 13.5, 10.5, 1.55)
      const runs = items.map((item, idx) => ({
        text: item,
        options: {
          bullet: { indent: 14 },
          paraSpaceAfter: 8,
          breakLine: idx < items.length - 1,
          color: theme.ink,
          fontFace: DEFAULT_FONT,
          fontSize: bodyPt,
        },
      }))
      slide.addText(runs, {
        x: x + 0.26,
        y: listY,
        w: colW - 0.52,
        h: listH,
        valign: 'top',
        margin: 0,
        isTextBox: true,
      })
    }
  })
}

function renderBulletsBody(pres, slide, theme, spec, topY) {
  const areaX = 0.72
  const areaW = SLIDE_W - 1.44
  let cursorY = topY + 0.1

  const paragraphs = Array.isArray(spec.paragraphs)
    ? spec.paragraphs.map(cleanText).filter(Boolean)
    : []
  const bullets = Array.isArray(spec.bullets)
    ? spec.bullets.map(cleanText).filter(Boolean)
    : []

  if (paragraphs.length > 0) {
    const leadText = paragraphs.join('\n')
    const leadH = bullets.length > 0 ? 1.05 : 4.5
    slide.addShape(pres.ShapeType.roundRect, {
      x: areaX,
      y: cursorY,
      w: areaW,
      h: leadH,
      rectRadius: 0.08,
      fill: { color: theme.subtleBg },
      line: { color: theme.primary, width: 1, transparency: 82 },
    })
    slide.addText(leadText, {
      x: areaX + 0.28,
      y: cursorY + 0.14,
      w: areaW - 0.56,
      h: leadH - 0.28,
      fontFace: DEFAULT_FONT,
      fontSize: fitFontSize(leadText, areaW - 0.56, leadH - 0.28, 14.5, 11, 1.45),
      color: theme.ink,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
    cursorY += leadH + 0.24
  }

  if (bullets.length > 0) {
    const availH = 6.56 - cursorY
    const items = bullets.slice(0, 8)
    const twoCols = items.length >= 6
    const cols = twoCols ? 2 : 1
    const rows = Math.ceil(items.length / cols)
    const gapX = 0.28
    const gapY = 0.16
    const rowW = (areaW - gapX * (cols - 1)) / cols
    const rowH = Math.min(1.02, (availH - gapY * (rows - 1)) / rows)

    items.forEach((item, idx) => {
      const r = twoCols ? Math.floor(idx / 2) : idx
      const c = twoCols ? idx % 2 : 0
      const x = areaX + c * (rowW + gapX)
      const y = cursorY + r * (rowH + gapY)

      slide.addShape(pres.ShapeType.roundRect, {
        x,
        y,
        w: rowW,
        h: rowH,
        rectRadius: 0.08,
        fill: { color: theme.cardBg },
        line: { color: theme.cardBorder, width: 0.9, transparency: theme.dark ? 74 : 84 },
        shadow: makeCardShadow(theme.dark),
      })

      // Numbered circle badge
      const badgeSize = Math.min(0.4, rowH * 0.55)
      slide.addShape(pres.ShapeType.ellipse, {
        x: x + 0.18,
        y: y + (rowH - badgeSize) / 2,
        w: badgeSize,
        h: badgeSize,
        fill: { color: idx % 2 === 0 ? theme.accent : theme.primary },
        line: { color: theme.accent, transparency: 100 },
      })
      slide.addText(String(idx + 1).padStart(2, '0'), {
        x: x + 0.18,
        y: y + (rowH - badgeSize) / 2,
        w: badgeSize,
        h: badgeSize,
        align: 'center',
        valign: 'middle',
        fontFace: DEFAULT_FONT,
        fontSize: 9.5,
        bold: true,
        color: 'FFFFFF',
        margin: 0,
        isTextBox: true,
      })

      const textX = x + 0.18 + badgeSize + 0.16
      const textW = rowW - (textX - x) - 0.2
      slide.addText(item, {
        x: textX,
        y: y + 0.06,
        w: textW,
        h: rowH - 0.12,
        fontFace: DEFAULT_FONT,
        fontSize: fitFontSize(item, textW, rowH - 0.12, 14, 10.5, 1.3),
        color: theme.ink,
        valign: 'middle',
        margin: 0,
        isTextBox: true,
      })
    })
  }
}

function renderBulletsSlide(pres, slide, theme, spec, ctx) {
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)
  renderBulletsBody(pres, slide, theme, spec, topY)
}

function renderTimelineSlide(pres, slide, theme, spec, ctx) {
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
  const gap = 0.24
  const colW = (areaW - gap * (count - 1)) / count
  const lineY = topY + 0.88

  // Connecting horizontal track
  slide.addShape(pres.ShapeType.line, {
    x: areaX + colW / 2,
    y: lineY,
    w: areaW - colW,
    h: 0,
    line: { color: theme.accent, width: 2.2, transparency: 35 },
  })

  visible.forEach((st, i) => {
    const x = areaX + i * (colW + gap)
    const cx = x + colW / 2
    const nodeColor = i % 2 === 0 ? theme.accent : theme.primary

    // Optional date/stage label above track
    const stage = cleanText(st.date || st.stage)
    if (stage) {
      slide.addText(stage, {
        x,
        y: topY + 0.14,
        w: colW,
        h: 0.3,
        align: 'center',
        fontFace: DEFAULT_FONT,
        fontSize: 10.5,
        bold: true,
        color: nodeColor,
        margin: 0,
        isTextBox: true,
      })
    }

    // Circular step node
    const nodeD = 0.56
    slide.addShape(pres.ShapeType.ellipse, {
      x: cx - nodeD / 2,
      y: lineY - nodeD / 2,
      w: nodeD,
      h: nodeD,
      fill: { color: nodeColor },
      line: { color: theme.bg, width: 2.5 },
      shadow: makeCardShadow(theme.dark),
    })
    slide.addText(cleanText(st.step) || String(i + 1).padStart(2, '0'), {
      x: cx - nodeD / 2,
      y: lineY - nodeD / 2,
      w: nodeD,
      h: nodeD,
      align: 'center',
      valign: 'middle',
      fontFace: DEFAULT_FONT,
      fontSize: 12,
      bold: true,
      color: 'FFFFFF',
      margin: 0,
      isTextBox: true,
    })

    // Step card below node
    const cardY = lineY + 0.56
    const cardH = 6.52 - cardY
    slide.addShape(pres.ShapeType.roundRect, {
      x,
      y: cardY,
      w: colW,
      h: cardH,
      rectRadius: 0.08,
      fill: { color: theme.cardBg },
      line: { color: theme.cardBorder, width: 1, transparency: theme.dark ? 72 : 82 },
      shadow: makeCardShadow(theme.dark),
    })

    const title = cleanText(st.title)
    if (title) {
      slide.addText(title, {
        x: x + 0.18,
        y: cardY + 0.2,
        w: colW - 0.36,
        h: 0.58,
        fontFace: DEFAULT_FONT,
        fontSize: fitFontSize(title, colW - 0.36, 0.58, 14.5, 11, 1.25),
        bold: true,
        color: theme.ink,
        margin: 0,
        isTextBox: true,
      })
    }

    const desc = cleanText(st.description)
    if (desc) {
      const descY = cardY + 0.86
      const descH = cardY + cardH - 0.2 - descY
      slide.addText(desc, {
        x: x + 0.18,
        y: descY,
        w: colW - 0.36,
        h: descH,
        fontFace: DEFAULT_FONT,
        fontSize: fitFontSize(desc, colW - 0.36, descH, 11.5, 9.5, 1.35),
        color: theme.muted,
        margin: 0,
        valign: 'top',
        isTextBox: true,
      })
    }
  })
}

function renderTableSlide(pres, slide, theme, spec, ctx) {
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
  const colCount = Math.max(
    headers.length,
    ...bodyRows.map((r) => r.length),
    1
  )
  const cellFontPt = colCount >= 6 || bodyRows.length >= 6 ? 10 : 11.5
  const bodyPadY = bodyRows.length >= 6 ? 4 : 5

  const pptxRows = []
  if (headers.length > 0) {
    pptxRows.push(
      Array.from({ length: colCount }, (_, cIdx) => ({
        text: headers[cIdx] || '',
        options: {
          bold: true,
          fontFace: DEFAULT_FONT,
          fontSize: cellFontPt,
          color: 'FFFFFF',
          fill: { color: theme.primary },
          valign: 'middle',
          margin: [5, 7, 5, 7],
        },
      }))
    )
  }

  const zebraBg = theme.dark ? '19253D' : 'F1F5F9'
  const evenBg = theme.cardBg
  bodyRows.slice(0, 12).forEach((row, rIdx) => {
    pptxRows.push(
      Array.from({ length: colCount }, (_, cIdx) => ({
        text: row[cIdx] || '',
        options: {
          fontFace: DEFAULT_FONT,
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
  const maxTableH = takeaway ? 3.8 : 4.85
  const rowH = Math.min(0.5, maxTableH / Math.max(1, pptxRows.length))

  slide.addTable(pptxRows, {
    x: areaX,
    y: topY + 0.14,
    w: areaW,
    rowH,
    border: { type: 'solid', color: theme.dark ? '26334D' : 'CBD5E1', pt: 0.75 },
    autoPage: false,
  })

  if (takeaway) {
    const noteY = 5.9
    const noteH = 0.66
    slide.addShape(pres.ShapeType.roundRect, {
      x: areaX,
      y: noteY,
      w: areaW,
      h: noteH,
      rectRadius: 0.08,
      fill: { color: theme.subtleBg },
      line: { color: theme.accent, width: 1, transparency: 65 },
    })
    slide.addText(takeaway, {
      x: areaX + 0.24,
      y: noteY + 0.08,
      w: areaW - 0.48,
      h: noteH - 0.16,
      fontFace: DEFAULT_FONT,
      fontSize: fitFontSize(takeaway, areaW - 0.48, noteH - 0.16, 12, 9.5),
      color: theme.ink,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderChartSlide(pres, slide, theme, spec, ctx) {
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
  } else {
    chartType = pres.ChartType.bar
    barDir = 'col'
  }

  const insights = [
    ...(cleanText(ch.takeaway) ? [cleanText(ch.takeaway)] : []),
    ...(Array.isArray(spec.bullets) ? spec.bullets.map(cleanText).filter(Boolean) : []),
    ...(Array.isArray(spec.paragraphs) ? spec.paragraphs.map(cleanText).filter(Boolean) : []),
  ]
  const hasInsights = insights.length > 0
  const chartX = 0.72
  const chartY = topY + 0.16
  const chartW = hasInsights ? 7.55 : SLIDE_W - 1.44
  const chartH = 6.52 - chartY

  // Card backing behind chart
  slide.addShape(pres.ShapeType.roundRect, {
    x: chartX,
    y: chartY,
    w: chartW,
    h: chartH,
    rectRadius: 0.08,
    fill: { color: theme.cardBg },
    line: { color: theme.cardBorder, width: 1, transparency: theme.dark ? 72 : 84 },
    shadow: makeCardShadow(theme.dark),
  })

  const colorSlots = Math.max(chartData.length, isPieLike ? categories.length : 2)
  const palette = Array.from(
    { length: colorSlots },
    (_, idx) => theme.chartColors[idx % theme.chartColors.length]
  )

  const chartOpts = {
    x: chartX + 0.22,
    y: chartY + 0.22,
    w: chartW - 0.44,
    h: chartH - 0.44,
    chartColors: palette,
    showTitle: Boolean(cleanText(ch.title)),
    title: cleanText(ch.title) || undefined,
    titleColor: theme.ink,
    titleFontFace: DEFAULT_FONT,
    titleFontSize: 13,
    showLegend: isPieLike || chartData.length > 1,
    legendPos: isPieLike ? 'r' : 'b',
    legendColor: theme.muted,
    legendFontFace: DEFAULT_FONT,
    legendFontSize: 10,
    showValue: !isPieLike,
    showPercent: isPieLike,
    dataLabelColor: isPieLike ? 'FFFFFF' : theme.ink,
    dataLabelFontFace: DEFAULT_FONT,
    dataLabelFontSize: 10,
  }

  const hasDecimalVal = !isPieLike && chartData.some((s) => s.values.some((v) => !Number.isInteger(v)))
  if (hasDecimalVal) {
    chartOpts.dataLabelFormatCode = 'General'
  }

  // OOXML-compliant dataLabelPosition per chart type (outEnd is ONLY valid on bar/col charts!)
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
    // Doughnut charts in OOXML omit dLblPos to avoid schema mismatch across PowerPoint/WPS
  }

  if (!isPieLike) {
    chartOpts.catAxisLabelColor = theme.muted
    chartOpts.valAxisLabelColor = theme.muted
    chartOpts.catAxisLabelFontFace = DEFAULT_FONT
    chartOpts.valAxisLabelFontFace = DEFAULT_FONT
    chartOpts.catAxisLabelFontSize = 10
    chartOpts.valAxisLabelFontSize = 10
    chartOpts.valGridLine = { color: theme.dark ? '26334D' : 'E2E8F0', size: 0.75 }
    chartOpts.catGridLine = { style: 'none' }
  }

  slide.addChart(chartType, chartData, chartOpts)

  if (hasInsights) {
    const panelX = chartX + chartW + 0.3
    const panelW = SLIDE_W - 0.72 - panelX
    const hasCJK = /[\u4e00-\u9fff]/.test(`${spec.title || ''} ${insights.join(' ')}`)
    slide.addShape(pres.ShapeType.roundRect, {
      x: panelX,
      y: chartY,
      w: panelW,
      h: chartH,
      rectRadius: 0.08,
      fill: { color: theme.subtleBg },
      line: { color: theme.accent, width: 1, transparency: 70 },
    })
    slide.addText(hasCJK ? '核心洞察' : 'Key Insights', {
      x: panelX + 0.24,
      y: chartY + 0.24,
      w: panelW - 0.48,
      h: 0.36,
      fontFace: DEFAULT_FONT,
      fontSize: 14,
      bold: true,
      color: theme.accent,
      margin: 0,
      isTextBox: true,
    })
    const listY = chartY + 0.72
    const listH = chartH - 0.96
    const bodyPt = fitFontSize(insights.join('\n'), panelW - 0.56, listH, 13, 10, 1.55)
    const runs = insights.slice(0, 6).map((item, idx, arr) => ({
      text: item,
      options: {
        bullet: { indent: 12 },
        paraSpaceAfter: 9,
        breakLine: idx < arr.length - 1,
        color: theme.ink,
        fontFace: DEFAULT_FONT,
        fontSize: bodyPt,
      },
    }))
    slide.addText(runs, {
      x: panelX + 0.24,
      y: listY,
      w: panelW - 0.48,
      h: listH,
      valign: 'top',
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderImageTextSlide(pres, slide, theme, spec, ctx) {
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })
  const topY = drawSlideHeader(pres, slide, theme, spec)

  if (!cleanText(spec.image_base64)) {
    return renderBulletsBody(pres, slide, theme, spec, topY)
  }

  const areaX = 0.72
  const contentY = topY + 0.18
  const contentH = 6.5 - contentY
  const leftW = 5.95
  const rightX = areaX + leftW + 0.4
  const rightW = SLIDE_W - 0.72 - rightX

  // Left text card
  slide.addShape(pres.ShapeType.roundRect, {
    x: areaX,
    y: contentY,
    w: leftW,
    h: contentH,
    rectRadius: 0.08,
    fill: { color: theme.cardBg },
    line: { color: theme.cardBorder, width: 1, transparency: theme.dark ? 72 : 84 },
    shadow: makeCardShadow(theme.dark),
  })

  const lines = [
    ...(Array.isArray(spec.paragraphs) ? spec.paragraphs.map(cleanText).filter(Boolean) : []),
    ...(Array.isArray(spec.bullets) ? spec.bullets.map(cleanText).filter(Boolean) : []),
  ]
  if (lines.length > 0) {
    const pt = fitFontSize(lines.join('\n'), leftW - 0.6, contentH - 0.5, 14, 10.5, 1.55)
    const runs = lines.map((line, idx) => ({
      text: line,
      options: {
        bullet: spec.bullets?.includes(line) ? { indent: 14 } : false,
        paraSpaceAfter: 9,
        breakLine: idx < lines.length - 1,
        color: theme.ink,
        fontFace: DEFAULT_FONT,
        fontSize: pt,
      },
    }))
    slide.addText(runs, {
      x: areaX + 0.28,
      y: contentY + 0.24,
      w: leftW - 0.56,
      h: contentH - 0.48,
      valign: 'top',
      margin: 0,
      isTextBox: true,
    })
  }

  // Right framed image card
  const hasCap = Boolean(cleanText(spec.image_caption))
  const imgBoxH = hasCap ? contentH - 0.44 : contentH
  slide.addShape(pres.ShapeType.roundRect, {
    x: rightX,
    y: contentY,
    w: rightW,
    h: imgBoxH,
    rectRadius: 0.08,
    fill: { color: theme.cardBg },
    line: { color: theme.cardBorder, width: 1, transparency: theme.dark ? 72 : 84 },
    shadow: makeCardShadow(theme.dark),
  })

  let imgData = cleanText(spec.image_base64)
  if (!imgData.startsWith('data:') && !imgData.startsWith('image/')) {
    imgData = `image/png;base64,${imgData}`
  }
  slide.addImage({
    data: imgData,
    x: rightX + 0.16,
    y: contentY + 0.16,
    w: rightW - 0.32,
    h: imgBoxH - 0.32,
    sizing: { type: 'contain', w: rightW - 0.32, h: imgBoxH - 0.32 },
  })

  if (hasCap) {
    slide.addText(cleanText(spec.image_caption), {
      x: rightX,
      y: contentY + imgBoxH + 0.1,
      w: rightW,
      h: 0.3,
      align: 'center',
      fontFace: DEFAULT_FONT,
      fontSize: 10.5,
      color: theme.muted,
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderQuoteSlide(pres, slide, theme, spec, ctx) {
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: true, isDarkSurface: theme.dark })

  const quoteText = cleanText(spec.quote?.text || spec.title || spec.paragraphs?.[0])
  const author = cleanText(spec.quote?.author || spec.subtitle)
  const role = cleanText(spec.quote?.role)

  slide.addText('“', {
    x: 1.2,
    y: 1.25,
    w: 1.2,
    h: 1.1,
    fontFace: 'Georgia',
    fontSize: 82,
    bold: true,
    color: theme.accent,
    margin: 0,
    isTextBox: true,
  })

  slide.addText(quoteText, {
    x: 1.5,
    y: 2.25,
    w: 10.3,
    h: 2.35,
    align: 'center',
    valign: 'middle',
    fontFace: DEFAULT_FONT,
    fontSize: fitFontSize(quoteText, 10.3, 2.35, 28, 17, 1.4),
    bold: true,
    color: theme.ink,
    margin: 0,
    isTextBox: true,
  })

  slide.addShape(pres.ShapeType.roundRect, {
    x: (SLIDE_W - 0.8) / 2,
    y: 4.86,
    w: 0.8,
    h: 0.08,
    rectRadius: 0.5,
    fill: { color: theme.accent },
    line: { color: theme.accent, transparency: 100 },
  })

  const attrib = [author, role].filter(Boolean).join(' · ')
  if (attrib) {
    slide.addText(attrib, {
      x: 2.0,
      y: 5.14,
      w: 9.3,
      h: 0.42,
      align: 'center',
      fontFace: DEFAULT_FONT,
      fontSize: 13.5,
      color: theme.muted,
      margin: 0,
      isTextBox: true,
    })
  }
}

function renderClosingSlide(pres, slide, theme, spec, ctx) {
  // Deep high-contrast closing slide (fixes Xuelang's dark-on-dark closing text bug!)
  drawCanvasChrome(pres, slide, theme, { ...ctx, isContent: false, isDarkSurface: true })

  const bullets = Array.isArray(spec.bullets)
    ? spec.bullets.map(cleanText).filter(Boolean).slice(0, 4)
    : []
  const kicker = cleanText(spec.kicker)
  const hasBullets = bullets.length > 0
  const titleY = hasBullets ? 2.1 : 2.45

  if (kicker) {
    slide.addText(kicker.toUpperCase(), {
      x: 1.5,
      y: titleY - 0.44,
      w: 10.33,
      h: 0.32,
      align: 'center',
      fontFace: DEFAULT_FONT,
      fontSize: 11,
      bold: true,
      color: theme.accent,
      charSpacing: 2.2,
      margin: 0,
      isTextBox: true,
    })
  }

  const title = cleanText(spec.title) || '谢谢观看'
  const titlePt = fitFontSize(title, 10.8, 1.15, 38, 24, 1.2)
  slide.addText(title, {
    x: 1.25,
    y: titleY,
    w: 10.8,
    h: 1.15,
    align: 'center',
    valign: 'middle',
    fontFace: DEFAULT_FONT,
    fontSize: titlePt,
    bold: true,
    color: theme.closingInk,
    margin: 0,
    isTextBox: true,
  })

  // Centered accent pill divider (matches Xuelang Slide 3)
  const dividerY = titleY + 1.26
  slide.addShape(pres.ShapeType.roundRect, {
    x: (SLIDE_W - 0.72) / 2,
    y: dividerY,
    w: 0.72,
    h: 0.08,
    rectRadius: 0.5,
    fill: { color: theme.accent },
    line: { color: theme.accent, transparency: 100 },
  })

  const sub =
    cleanText(spec.subtitle) ||
    (Array.isArray(spec.paragraphs) && spec.paragraphs.length > 0
      ? cleanText(spec.paragraphs[0])
      : '')
  let nextY = dividerY + 0.28
  if (sub) {
    const subH = hasBullets ? 0.62 : 0.86
    slide.addText(sub, {
      x: 1.65,
      y: nextY,
      w: 10.0,
      h: subH,
      align: 'center',
      valign: 'top',
      fontFace: DEFAULT_FONT,
      fontSize: fitFontSize(sub, 10.0, subH, 15.5, 11.5, 1.4),
      color: theme.closingMuted,
      margin: 0,
      isTextBox: true,
    })
    nextY += subH + 0.2
  }

  if (hasBullets) {
    const count = bullets.length
    const gap = 0.22
    const maxTotalW = 10.6
    const pillW = Math.min(3.3, (maxTotalW - gap * (count - 1)) / count)
    const totalW = pillW * count + gap * (count - 1)
    const startX = (SLIDE_W - totalW) / 2
    const pillH = 0.62
    bullets.forEach((b, idx) => {
      const px = startX + idx * (pillW + gap)
      slide.addShape(pres.ShapeType.roundRect, {
        x: px,
        y: nextY,
        w: pillW,
        h: pillH,
        rectRadius: 0.14,
        fill: { color: 'FFFFFF', transparency: 91 },
        line: { color: theme.accent, width: 1, transparency: 55 },
      })
      slide.addText(b, {
        x: px + 0.14,
        y: nextY + 0.06,
        w: pillW - 0.28,
        h: pillH - 0.12,
        align: 'center',
        valign: 'middle',
        fontFace: DEFAULT_FONT,
        fontSize: fitFontSize(b, pillW - 0.28, pillH - 0.12, 11.5, 9, 1.25),
        color: theme.closingInk,
        margin: 0,
        isTextBox: true,
      })
    })
  }
}

async function buildPptxBuffer(req) {
  const theme = resolveTheme(req)
  const pres = new PptxGenJS()
  pres.layout = 'LAYOUT_WIDE'
  pres.title = cleanText(req.title) || 'Presentation'
  pres.subject = cleanText(req.subtitle) || ''
  pres.author = cleanText(req.author) || 'Mowan AI'

  const rawSlides = Array.isArray(req.slides) ? req.slides : []
  const slides = [...rawSlides]

  // Preserve exact page count when caller explicitly starts with a title/cover slide;
  // otherwise prepend a clean cover slide if slides is empty or missing cover.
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
  const footerText =
    cleanText(req.footer_text) ||
    `${cleanText(req.title) || 'Presentation'} · ${totalSlides} Pages`

  for (let i = 0; i < totalSlides; i += 1) {
    const spec = slides[i] || {}
    const slide = pres.addSlide()
    const layout = normalizeSlideLayout(spec, i, totalSlides)
    const ctx = {
      slideNum: i + 1,
      totalSlides,
      footerText,
    }

    switch (layout) {
      case 'title':
        renderTitleSlide(pres, slide, theme, spec, req, ctx)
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
        renderTwoColumnSlide(pres, slide, theme, spec, ctx)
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
      case 'image-text':
        renderImageTextSlide(pres, slide, theme, spec, ctx)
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
