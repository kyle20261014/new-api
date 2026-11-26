import { describe, expect, it } from 'vitest'

import {
  cameraPresetLabel,
  materialLabel,
  paramHint,
  paramLabel,
  paramOption,
} from '../lib/param-display'
import type { ParamField } from '../types'

const field: ParamField = {
  key: 'ratio',
  label: '图片比例',
  kind: 'select',
  options: ['自适应', '16:9 横屏'],
  defaultValue: '自适应',
  hint: '生成图片的画幅比例。选「自适应」时由模型按提示词或参考图自行决定画幅。',
  evidence: 'observed',
}

const A24_OPTIONS = [
  '9:21 超长竖幅',
  '透明背景',
  '3:1 超宽横幅',
  '1:3 超长竖幅',
  '9:16 手机竖屏',
  '21:9 超宽屏',
  '1:4 超竖版',
  '4:1 超横版',
  '1:8 极竖版',
  '8:1 极横版',
  '1K 标清',
  '2K 高清',
  '4K 超清',
  '0.5K 极速',
  '0.25 快速',
  '0.5 标准',
  '1 高清',
  '2 超清',
  '0 写实',
  '50 轻微',
  '100 默认',
  '250 中等',
  '500 强烈',
  '750 极强',
  '1000 极致',
  '0 稳定',
  '25 轻微变化',
  '50 中等变化',
  '75 大变化',
  '100 最大变化',
  '4K 超高清',
  '极速 Turbo',
  '高清 HD',
  'V4.5 最新（推荐）',
  '2:1 超宽横版',
  '1:2 超长竖版',
  '正方形 (1:1)',
  '竖版 (2:3)',
  '2K 竖版 (9:16)',
  '横版 16:9',
  '超宽 21:9',
]

describe('parameter display localization', () => {
  it('keeps the frozen source copy in Chinese', () => {
    expect(paramLabel(field, 'zhCN')).toBe('图片比例')
    expect(paramOption('自适应', 'zhCN')).toBe('自适应')
    expect(paramHint(field, 'zhCN')).toBe(field.hint)
  })

  it('localizes the video audit labels, options and material roles', () => {
    const labels = [
      '语言',
      '对口型',
      '字幕',
      '错峰模式',
      '多镜头',
      '帧率',
      '源类型',
      '参考链接',
      '保留原声',
      '朝向',
    ]
    const options = [
      '标准模式',
      '高品质模式',
      '专业模式',
      '视频参考',
      '编辑视频',
      '与图片一致',
      '与视频一致',
      '保留原声',
      '不选择预设',
      '真人写实',
      '动漫',
      '中文',
      '英文',
      '保持原帧率',
      '保持原分辨率',
      '自然',
      '电影感',
      'AI 生成视频',
      '实拍视频',
    ]
    const materials = [
      '人像形象',
      '首帧',
      '尾帧',
      '文档/链接',
      '资产',
      '口型参考',
    ]
    for (const language of ['en', 'fr', 'ru', 'vi'] as const) {
      for (const label of labels) {
        expect(
          paramLabel({ ...field, label }, language),
          `${language}:${label}`
        ).not.toMatch(/[\u4e00-\u9fff]/)
      }
      for (const option of options) {
        expect(
          paramOption(option, language),
          `${language}:${option}`
        ).not.toMatch(/[\u4e00-\u9fff]/)
      }
      for (const label of materials) {
        expect(
          materialLabel(label, language),
          `${language}:${label}`
        ).not.toMatch(/[\u4e00-\u9fff]/)
      }
    }
  })

  it('localizes labels and enum display words without changing identifiers', () => {
    expect(paramLabel(field, 'en')).toBe('Image ratio')
    expect(paramOption('自适应', 'en')).toBe('Adaptive')
    expect(paramOption('16:9 横屏', 'en')).toBe('16:9 Landscape')
    expect(paramOption('16:9', 'en')).toBe('16:9')
    expect(paramHint(field, 'en')).toContain('aspect ratio')
  })

  it('localizes camera presets while retaining the Chinese machine value', () => {
    expect(cameraPresetLabel('推镜', 'zhCN')).toBe('推镜')
    expect(cameraPresetLabel('推镜', 'en')).toBe('Push in')
    expect(cameraPresetLabel('推镜', 'ja')).toBe('寄り')
  })

  it('renders every audited parameter enum without Chinese residue', () => {
    for (const language of ['en', 'fr', 'ru', 'vi'] as const) {
      for (const value of A24_OPTIONS) {
        expect(
          paramOption(value, language),
          `${language}: ${value}`
        ).not.toMatch(/[\u4e00-\u9fff]/)
      }
    }
  })

  it('localizes labels and options to Traditional Chinese for zhTW', () => {
    expect(paramLabel({ ...field, label: '图片比例' }, 'zhTW')).toBe('圖片比例')
    expect(paramLabel({ ...field, label: '输出格式' }, 'zhTW')).toBe('輸出格式')
    expect(paramLabel({ ...field, label: '数量' }, 'zhTW')).toBe('數量')
    expect(paramLabel({ ...field, label: '透明背景' }, 'zhTW')).toBe('透明背景')
    expect(paramOption('9:16 手机竖屏', 'zhTW')).toBe('9:16 手機豎屏')
    expect(paramOption('16:9 横屏', 'zhTW')).toBe('16:9 橫屏')
    expect(cameraPresetLabel('推镜', 'zhTW')).toBe('推鏡')
  })

  it('localizes recommendation and quality parentheticals per language', () => {
    expect(paramOption('V6（推荐）', 'fr')).toBe('V6 (recommandé)')
    expect(paramOption('V6（推荐）', 'vi')).toBe('V6 (khuyến nghị)')
    expect(paramOption('V6（推荐）', 'ja')).toBe('V6（推奨）')
    expect(paramOption('模型（实验）', 'fr')).toBe('模型 (expérimental)')
    expect(paramOption('音质（CD 品质）', 'fr')).toBe('音质 (qualité CD)')
    expect(paramOption('画质（高品质）', 'vi')).toBe('画质 (chất lượng cao)')
  })

  it('localizes the new reference-link hint in every display language', () => {
    const link: ParamField = {
      key: 'referenceLink',
      label: '参考链接',
      kind: 'text',
      options: [],
      defaultValue: '',
      hint: '仅保存并回显，不发起外部网络请求。',
      evidence: 'observed',
    }
    expect(paramHint(link, 'en')).toContain('locally')
    expect(paramHint(link, 'fr')).toContain('localement')
    expect(paramHint(link, 'ru')).toContain('локально')
    expect(paramHint(link, 'ja')).toContain('ローカル')
    expect(paramHint(link, 'vi')).toContain('cục bộ')
    expect(paramHint(link, 'zhTW')).toBe('僅儲存並回顯，不發起外部網路請求。')
  })
})
