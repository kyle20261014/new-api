import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  independentInitial,
  type SourceIndependentSnapshot,
} from '../../../data/source-independent-state'
import { translate } from '../../../i18n/messages'
import { useDemoStore } from '../../../store'
import type { AttachmentRef } from '../../../types'
import {
  productBatchError,
  productRecords,
  productSelectedIds,
  productTemplates,
} from '../product-studio-helpers'
import { ProductStudioWorkspace } from '../product-studio-workspace'

const P = 'agent.shangPinTuGongFang'
const copy = (suffix: string) =>
  translate(
    `${P}.${suffix}` as keyof typeof import('../../../i18n/source-product-studio-messages').SOURCE_PRODUCT_STUDIO_MESSAGES,
    'en'
  )
const material = (index: number): AttachmentRef => ({
  id: `ref-${index}`,
  assetId: `asset-${index}`,
  name: `Photo ${index}`,
  kind: 'image',
  mime: 'image/png',
  size: 17051,
  url: '/llm-demo/fixtures/result-landscape.png',
})
const item = (index: number) => ({
  id: `product-${index}`,
  name: `Product ${index}`,
  category: 'beauty',
  sellingPoints: '',
  assetIds: [`asset-${index}`],
})
const seed = (count = 2) => {
  const state = independentInitial('shangpintugongfang')
  state.materials = Array.from({ length: count }, (_, i) => material(i))
  state.form = {
    ...state.form,
    productItemsJSON: JSON.stringify(
      Array.from({ length: count }, (_, i) => item(i))
    ),
    productSourceId: 'product-0',
  }
  return state
}
const generate = vi.fn(),
  upload = vi.fn(),
  assets = vi.fn(),
  history = vi.fn()
let current: SourceIndependentSnapshot
const original = useDemoStore.getState()
function Harness(props: {
  initial?: SourceIndependentSnapshot
  pending?: boolean
}) {
  const [state, setState] = useState(() => props.initial || seed())
  current = state
  return (
    <ProductStudioWorkspace
      id='shangpintugongfang'
      state={state}
      materials={state.materials}
      patch={(patch) => setState((before) => ({ ...before, ...patch }))}
      field={(key, value) =>
        setState((before) => ({
          ...before,
          form: { ...before.form, [key]: value },
        }))
      }
      onRequestGenerate={generate}
      onOpenUpload={upload}
      onOpenAssets={assets}
      onOpenHistory={history}
      isUploading={props.pending}
    />
  )
}
beforeEach(() => {
  useDemoStore.setState({ language: 'en' })
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
  useDemoStore.setState(original)
  localStorage.clear()
})
describe('Source product studio', () => {
  it('normalizes only canonical image references and enforces real product/template limits', () => {
    const refs = Array.from({ length: 9 }, (_, i) => material(i))
    expect(
      productSelectedIds('["ref-0","asset-0",false,"unknown"]', refs)
    ).toEqual(['asset-0'])
    expect(productSelectedIds('{"id":"asset-0"}', refs)).toEqual([])
    const records = productRecords(
      JSON.stringify([
        {
          ...item(0),
          name: 'x'.repeat(70),
          sellingPoints: 'a'.repeat(600),
          assetIds: refs.map((ref) => ref.id),
        },
      ]),
      refs
    )
    expect(records[0]?.id).toBe('product-0')
    expect(records[0]?.name).toHaveLength(60)
    expect(records[0]?.sellingPoints).toHaveLength(500)
    expect(records[0]?.assetIds).toHaveLength(8)
    expect(
      productTemplates(
        JSON.stringify([
          {
            id: 't',
            name: 'x'.repeat(40),
            prompt: 'y'.repeat(1100),
            tools: ['scene', 'model', 'invalid'],
          },
        ])
      )[0]?.tools
    ).toEqual(['scene', 'model'])
    expect(productBatchError(1, 1)).toBe('minimum')
    expect(productBatchError(51, 1)).toBe('maximum')
    expect(productBatchError(26, 4)).toBe('total')
    expect(productBatchError(25, 4)).toBeUndefined()
  })
  it('confirms template deletion above the open library and preserves cancel and pending guards', () => {
    const initial = seed()
    initial.form.productTemplatesJSON = JSON.stringify([
      {
        id: 'template-one',
        name: 'Saved scene',
        prompt: 'Window light',
        tools: ['scene'],
      },
    ])
    initial.form.productTemplate = 'template-one'
    const view = render(<Harness initial={initial} />)
    const categories = screen.getByRole('group', {
      name: copy('gongZuoTai.changJingMoBan'),
    })
    expect(within(categories).getAllByRole('button')).toHaveLength(8)
    fireEvent.click(
      within(categories).getByRole('button', {
        name: copy('moBanFenLei.studio'),
      })
    )
    expect(
      screen.queryByRole('button', { name: 'Saved scene' })
    ).not.toBeInTheDocument()
    fireEvent.click(
      within(categories).getByRole('button', { name: copy('moBanFenLei.mine') })
    )
    expect(screen.getByRole('button', { name: 'Saved scene' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    fireEvent.click(
      screen.getByRole('button', { name: copy('dingLan.woDeMoBan') })
    )
    fireEvent.click(
      screen.getByRole('button', { name: copy('moBan.shanChuBiaoTi') })
    )
    const confirmation = screen.getByRole('alertdialog')
    expect(confirmation).toHaveClass('source-product-confirm')
    expect(
      confirmation.closest('[data-slot="alert-dialog-portal"]')
    ).not.toBeNull()
    fireEvent.click(
      within(confirmation).getByRole('button', {
        name: copy('tongYong.quXiao'),
      })
    )
    expect(JSON.parse(String(current.form.productTemplatesJSON))).toHaveLength(
      1
    )
    fireEvent.click(
      screen.getByRole('button', { name: copy('moBan.shanChuBiaoTi') })
    )
    view.rerender(<Harness initial={initial} pending />)
    const pending = screen.getByRole('alertdialog')
    expect(
      within(pending).getByRole('button', { name: copy('tongYong.shanChu') })
    ).toBeDisabled()
    fireEvent.click(
      within(pending).getByRole('button', { name: copy('tongYong.shanChu') })
    )
    expect(JSON.parse(String(current.form.productTemplatesJSON))).toHaveLength(
      1
    )
    view.rerender(<Harness initial={initial} />)
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: copy('tongYong.shanChu'),
      })
    )
    expect(JSON.parse(String(current.form.productTemplatesJSON))).toEqual([])
    expect(current.form.productTemplate).toBe('')
  })
  it('switches all five Source tools, toggles persona only for model and generates using the selected saved product', () => {
    render(<Harness />)
    fireEvent.click(
      screen.getByRole('button', { name: copy('gongJu.model.ming') })
    )
    const persona = screen.getByRole('group', { name: copy('renShe.biaoTi') })
    fireEvent.click(
      within(persona).getByRole('button', { name: copy('renShe.hands') })
    )
    expect(current.form.productPersona).toBe('hands')
    for (const tool of ['whitebg', 'resize', 'enhance'] as const) {
      fireEvent.click(
        screen.getByRole('button', { name: copy(`gongJu.${tool}.ming`) })
      )
      expect(
        screen.queryByRole('group', { name: copy('renShe.biaoTi') })
      ).not.toBeInTheDocument()
    }
    fireEvent.change(
      screen.getByRole('textbox', { name: copy('gongZuoTai.tiShiCi') }),
      {
        target: { value: 'Warm side lighting' },
      }
    )
    fireEvent.keyDown(
      screen.getByRole('textbox', { name: copy('gongZuoTai.tiShiCi') }),
      {
        key: 'Enter',
        ctrlKey: true,
      }
    )
    expect(generate).toHaveBeenCalledWith('image')
    expect(current.form.productSourceId).toBe('product-0')
    expect(current.form.tool).toBe('enhance')
  })
  it('counts batch products rather than asset references and blocks totals above 100', () => {
    render(<Harness initial={seed(26)} />)
    fireEvent.click(
      screen.getByRole('button', { name: copy('gongJu.piLiang') })
    )
    fireEvent.click(
      screen.getByRole('button', { name: copy('piLiang.quanXuan') })
    )
    const counts = screen.getByRole('combobox', {
      name: copy('piLiang.meiGeZhangShu'),
    })
    fireEvent.change(counts, { target: { value: '4' } })
    expect(
      screen.getByRole('button', { name: copy('piLiang.kaiShi') })
    ).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Product 25' }))
    expect(
      screen.getByRole('button', { name: copy('piLiang.kaiShi') })
    ).toBeEnabled()
    fireEvent.click(
      screen.getByRole('button', { name: copy('piLiang.kaiShi') })
    )
    expect(generate).toHaveBeenCalledOnce()
    expect(JSON.parse(String(current.form.productBatchIds))).toHaveLength(25)
    expect(current.materials).toHaveLength(26)
  })
  it('saves name60/selling points500 and one-to-eight images in an explicit local product record', () => {
    render(<Harness initial={seed(9)} />)
    fireEvent.click(
      within(screen.getByRole('navigation')).getByRole('button', {
        name: copy('dingLan.shangPinKu'),
      })
    )
    fireEvent.click(
      screen.getByRole('button', { name: copy('shangPin.xinJian') })
    )
    const dialog = screen.getByRole('dialog', {
      name: copy('shangPin.xinJian'),
    })
    const name = within(dialog).getByRole('textbox', {
      name: copy('shangPin.mingCheng'),
    })
    expect(name).toHaveAttribute('maxlength', '60')
    fireEvent.change(name, { target: { value: 'Local perfume' } })
    for (let i = 1; i < 8; i++) {
      fireEvent.click(
        within(dialog).getByRole('button', { name: `Photo ${i}` })
      )
    }
    expect(
      within(dialog).getByRole('button', { name: 'Photo 8' })
    ).toBeDisabled()
    fireEvent.click(
      within(dialog).getByRole('button', { name: copy('tongYong.baoCun') })
    )
    const saved = productRecords(
      current.form.productItemsJSON,
      current.materials
    ).find((record) => record.name === 'Local perfume')
    expect(saved?.assetIds).toHaveLength(8)
    expect(saved?.assetIds[0]).toBe('asset-0')
  })
  it('requires Source template name/prompt/tools and preserves draft rollback', () => {
    render(<Harness />)
    fireEvent.click(
      within(screen.getByRole('navigation')).getByRole('button', {
        name: copy('dingLan.woDeMoBan'),
      })
    )
    fireEvent.click(screen.getByRole('button', { name: copy('moBan.xinJian') }))
    const dialog = screen.getByRole('dialog', { name: copy('moBan.xinJian') })
    expect(
      within(dialog).getByRole('button', { name: copy('tongYong.baoCun') })
    ).toBeDisabled()
    const name = within(dialog).getByRole('textbox', {
      name: copy('moBan.mingCheng'),
    })
    expect(name).toHaveAttribute('maxlength', '30')
    fireEvent.change(name, { target: { value: 'Marble side light' } })
    fireEvent.change(
      within(dialog).getByRole('textbox', { name: copy('moBan.tiShiCi') }),
      {
        target: { value: 'White marble, warm golden side lighting' },
      }
    )
    const tools = within(dialog).getByRole('group', {
      name: copy('moBan.shiYongGongJu'),
    })
    fireEvent.click(
      within(tools).getByRole('button', { name: copy('gongJu.model.ming') })
    )
    fireEvent.click(
      within(dialog).getByRole('button', { name: copy('tongYong.baoCun') })
    )
    expect(
      productTemplates(current.form.productTemplatesJSON)[0]?.tools
    ).toEqual(['scene', 'model'])
  })
  it('keeps read-only help/history available while upload disables every write and generation', () => {
    const view = render(<Harness pending />)
    expect(
      screen.getByRole('button', { name: copy('gongZuoTai.tiJiaoZhong') })
    ).toBeDisabled()
    expect(
      screen.getByRole('textbox', { name: copy('gongZuoTai.tiShiCi') })
    ).toBeDisabled()
    fireEvent.keyDown(
      screen.getByRole('textbox', { name: copy('gongZuoTai.tiShiCi') }),
      {
        key: 'Enter',
        metaKey: true,
      }
    )
    expect(generate).not.toHaveBeenCalled()
    fireEvent.click(
      within(screen.getByRole('navigation')).getByRole('button', {
        name: copy('dingLan.liShi'),
      })
    )
    expect(history).toHaveBeenCalledOnce()
    fireEvent.click(
      within(screen.getByRole('navigation')).getByRole('button', {
        name: copy('dingLan.jiaoCheng'),
      })
    )
    expect(
      screen.getByRole('dialog', { name: copy('jiaoCheng.biaoTi') })
    ).toBeInTheDocument()
    expect(
      view.container.querySelector('.sptg-gjl[data-v-f5810d21]')
    ).toBeInTheDocument()
  })
  it('restores saved products/templates from the real persistent snapshot without copying a store', async () => {
    const state = seed()
    state.form.productTemplatesJSON = JSON.stringify([
      {
        id: 'template',
        name: 'Saved scene',
        prompt: 'Side light',
        tools: ['scene'],
      },
    ])
    const record = {
      id: 'product-run',
      agentId: 'shangpintugongfang',
      input: 'Local product',
      stage: 1,
      status: 'complete' as const,
      automatic: true,
      createdAt: 1,
      pages: 0,
      independent: state,
    }
    useDemoStore.setState({ agentRuns: [record], activeAgentRunId: record.id })
    const key = useDemoStore.persist.getOptions().name
    if (!key) throw new Error('Expected actual persistence key')
    const persisted = localStorage.getItem(key)
    if (!persisted) throw new Error('Expected actual persisted Run')
    useDemoStore.setState({ agentRuns: [], activeAgentRunId: null })
    localStorage.setItem(key, persisted)
    await act(async () => {
      await useDemoStore.persist.rehydrate()
    })
    const restored = useDemoStore
      .getState()
      .agentRuns.find((run) => run.id === record.id)?.independent
    if (!restored) throw new Error('Expected restored independent snapshot')
    render(<Harness initial={restored} />)
    expect(screen.getByRole('button', { name: 'Product 0' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(productTemplates(current.form.productTemplatesJSON)[0]?.name).toBe(
      'Saved scene'
    )
  })
  it('preserves Source template columns and optional cover selection without automatic upload association', () => {
    render(<Harness />)
    fireEvent.click(
      within(screen.getByRole('navigation')).getByRole('button', {
        name: copy('dingLan.woDeMoBan'),
      })
    )
    fireEvent.click(screen.getByRole('button', { name: copy('moBan.xinJian') }))
    const dialog = screen.getByRole('dialog', { name: copy('moBan.xinJian') })
    expect(
      dialog.querySelector('.sptg-wmb-biaodan[data-v-b12cabc3] > .sptg-wmb-zuo')
    ).toBeInTheDocument()
    expect(
      dialog.querySelector('.sptg-wmb-you .sptg-wmb-ming')
    ).toBeInTheDocument()
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: copy('moBan.fengMianShuoMing'),
      })
    )
    const picker = screen.getByRole('dialog', { name: copy('moBan.fengMian') })
    fireEvent.click(within(picker).getByRole('button', { name: 'Photo 1' }))
    expect(
      within(dialog).getByRole('button', { name: copy('moBan.yiChuFengMian') })
    ).toBeInTheDocument()
    expect(current.form.productTemplatesJSON).toBeUndefined()
    fireEvent.click(
      within(dialog).getByRole('button', { name: copy('tongYong.fanHui') })
    )
    expect(current.form.productTemplatesJSON).toBeUndefined()
    expect(upload).not.toHaveBeenCalled()
  })
  it('navigates all five real tutorial steps, screenshots and four batch outcomes with original scoped markup', () => {
    render(<Harness />)
    fireEvent.click(
      within(screen.getByRole('navigation')).getByRole('button', {
        name: copy('dingLan.jiaoCheng'),
      })
    )
    const dialog = screen.getByRole('dialog', {
      name: copy('jiaoCheng.biaoTi'),
    })
    expect(dialog).toHaveClass('gs-tanchuang--chao')
    expect(dialog).toHaveAttribute('data-v-3313d65b')
    const nav = within(dialog).getByRole('navigation', {
      name: copy('jiaoCheng.biaoTi'),
    })
    expect(within(nav).getAllByRole('button')).toHaveLength(5)
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: copy('jiaoCheng.bu.shangPinKu.jieTu2'),
      })
    )
    expect(dialog.querySelector('.sptg-jc-jietu img')).toHaveAttribute(
      'src',
      '/llm-demo/source/product-studio/jt_02_shangpinku.webp'
    )
    fireEvent.click(
      within(dialog).getByRole('button', { name: copy('jiaoCheng.xiaYiBu') })
    )
    expect(dialog.querySelector('.sptg-jc-jietu img')).toHaveAttribute(
      'src',
      '/llm-demo/source/product-studio/jt_05_changjing_jieguo_v2.webp'
    )
    for (let i = 0; i < 3; i++) {
      fireEvent.click(
        within(dialog).getByRole('button', { name: copy('jiaoCheng.xiaYiBu') })
      )
    }
    expect(dialog.querySelectorAll('.sptg-jc-chengpin-hang img')).toHaveLength(
      4
    )
    expect(
      dialog.querySelector('img[src$="piliang_candle.webp"]')
    ).toBeInTheDocument()
    fireEvent.click(
      within(dialog).getByRole('button', { name: copy('jiaoCheng.kaiShi') })
    )
    expect(current.tab).toBe('workspace')
    expect(generate).not.toHaveBeenCalled()
  })
  it('measures actual loaded image properties only on request and invalidates the report for another platform', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: copy('gongJu.heGui') }))
    const check = screen.getByRole('button', {
      name: copy('heGui.kaiShiJianCe'),
    })
    expect(check).toBeDisabled()
    const image = screen.getByRole('img', { name: copy('heGui.xuanTu') })
    Object.defineProperties(image, {
      naturalWidth: { configurable: true, value: 864 },
      naturalHeight: { configurable: true, value: 1080 },
    })
    fireEvent.load(image)
    expect(check).toBeEnabled()
    expect(document.querySelector('.sptg-jcb-hang')).not.toBeInTheDocument()
    fireEvent.click(check)
    expect(screen.getByText('864 × 1,080')).toBeInTheDocument()
    expect(document.querySelectorAll('.sptg-jcb-hang')).toHaveLength(3)
    expect(document.querySelector('.sptg-jcb-defen')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: copy('pingTai.jd') }))
    expect(document.querySelector('.sptg-jcb-hang')).not.toBeInTheDocument()
  })
  it('reuses a real generated asset for Source resize without changing product identity or creating an engine', () => {
    const state = seed()
    const asset = {
      id: 'generated-local',
      name: 'Generated.png',
      mime: 'image/png',
      size: 17051,
      kind: 'image' as const,
      createdAt: 1,
      url: '/llm-demo/fixtures/result-landscape.png',
      source: 'generated' as const,
    }
    useDemoStore.setState({ assets: [asset] })
    state.outputs = [
      {
        id: 'output',
        kind: 'image',
        url: asset.url,
        mime: asset.mime,
        assetId: asset.id,
      },
    ]
    render(<Harness initial={state} />)
    const resultPanel = document.querySelector<HTMLElement>('.sptg-jgl')
    if (!resultPanel) throw new Error('Expected actual Source result panel')
    fireEvent.click(
      within(resultPanel).getByRole('button', {
        name: copy('jieGuo.gongJuTiao.kuoTu'),
      })
    )
    expect(current.form.tool).toBe('resize')
    expect(current.form.productSourceId).toBe(asset.id)
    expect(current.materials).toHaveLength(3)
    expect(
      productRecords(current.form.productItemsJSON, current.materials)[0]?.id
    ).toBe('product-0')
    expect(generate).not.toHaveBeenCalled()
  })
})
