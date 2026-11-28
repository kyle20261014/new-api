/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
const ICON_BASE = '/images/mowan/workspace/icons'

/**
 * Resolves a real model's brand SVG icon from admin-configured `iconUrl` first,
 * falling back to known brand SVGs matching the prototype icon set before using
 * an initial-letter badge.
 */
export function resolveModelBrandIcon(
  displayName: string,
  modelName?: string,
  vendor?: string
): string | null {
  const hay = `${displayName} ${modelName ?? ''} ${vendor ?? ''}`.toLowerCase()
  if (hay.includes('deepseek') || hay.startsWith('ds-')) {
    return `${ICON_BASE}/deepseek.svg`
  }
  if (
    hay.includes('kimi') ||
    hay.includes('moonshot') ||
    hay.includes('月之暗面')
  ) {
    return `${ICON_BASE}/kimi.svg`
  }
  if (
    hay.includes('minimax') ||
    hay.includes('海螺') ||
    hay.includes('hailuo')
  ) {
    return `${ICON_BASE}/minimax.svg`
  }
  if (hay.includes('jimeng') || hay.includes('即梦')) {
    return `${ICON_BASE}/jimeng.svg`
  }
  if (
    hay.includes('doubao') ||
    hay.includes('豆包') ||
    hay.includes('seedream') ||
    hay.includes('seedance') ||
    hay.includes('字节') ||
    hay.includes('bytedance')
  ) {
    return `${ICON_BASE}/doubao.svg`
  }
  if (
    hay.includes('hunyuan') ||
    hay.includes('混元') ||
    /\bhy[34]\b/.test(hay)
  ) {
    return `${ICON_BASE}/hunyuan.svg`
  }
  if (hay.includes('glm') || hay.includes('智谱') || hay.includes('zhipu')) {
    return `${ICON_BASE}/glm.svg`
  }
  if (hay.includes('kling') || hay.includes('可灵') || hay.includes('快手')) {
    return `${ICON_BASE}/kling.svg`
  }
  if (
    hay.includes('qwen') ||
    hay.includes('千问') ||
    hay.includes('wan') ||
    hay.includes('阿里')
  ) {
    return `${ICON_BASE}/qwen.svg`
  }
  if (hay.includes('suno')) {
    return `${ICON_BASE}/suno.svg`
  }
  if (hay.includes('vidu')) {
    return `${ICON_BASE}/vidu-icon.svg`
  }
  if (hay.includes('midjourney') || /\bmj\b/.test(hay)) {
    return `${ICON_BASE}/Mj.svg`
  }
  if (hay.includes('step') || hay.includes('阶跃')) {
    return `${ICON_BASE}/step.svg`
  }
  if (hay.includes('banana') || hay.includes('纳米香蕉')) {
    return `${ICON_BASE}/banana.svg`
  }
  if (hay.includes('tt image') || hay.includes('gpt-image')) {
    return `${ICON_BASE}/tt.svg`
  }
  if (hay.includes('mimo') || hay.includes('小米')) {
    return `${ICON_BASE}/mimo_bai.svg`
  }
  return null
}

/**
 * Fallback `@lobehub/icons` key resolver for international providers (Anthropic/Claude,
 * OpenAI/GPT, Google/Gemini, xAI/Grok, Meta/Llama, Mistral, etc.) so sidebar & hero
 * avatars render crisp brand logos instead of plain initial-letter squares.
 */
export function resolveLobeIconKey(
  displayName: string,
  modelName?: string,
  vendor?: string
): string | null {
  const hay = `${displayName} ${modelName ?? ''} ${vendor ?? ''}`.toLowerCase()
  if (hay.includes('claude') || hay.includes('anthropic')) {
    return 'Claude.Color'
  }
  if (
    hay.includes('openai') ||
    /\bgpt[\s-]/.test(hay) ||
    hay.includes('chatgpt') ||
    /\bo[134](-|\b)/.test(hay) ||
    hay.includes('dall-e') ||
    hay.includes('sora') ||
    hay.includes('whisper') ||
    hay.includes('tts-1')
  ) {
    return 'OpenAI'
  }
  if (
    hay.includes('gemini') ||
    hay.includes('google') ||
    hay.includes('gemma') ||
    hay.includes('imagen') ||
    hay.includes('veo')
  ) {
    return 'Gemini.Color'
  }
  if (hay.includes('grok') || hay.includes('xai')) {
    return 'Grok'
  }
  if (hay.includes('llama') || hay.includes('meta')) {
    return 'Meta.Color'
  }
  if (hay.includes('mistral') || hay.includes('mixtral') || hay.includes('codestral')) {
    return 'Mistral.Color'
  }
  if (hay.includes('perplexity') || hay.includes('sonar')) {
    return 'Perplexity.Color'
  }
  if (hay.includes('cohere') || hay.includes('command-r')) {
    return 'Cohere.Color'
  }
  return null
}
