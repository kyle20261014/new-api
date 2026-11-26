import {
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
import { SOURCE_AVATAR_MESSAGES } from '../../../i18n/source-avatar-messages'
import { useDemoStore } from '../../../store'
import { avatarProductIds, avatarScriptSegments } from '../avatar-helpers'
import { AvatarWorkspace } from '../avatar-workspace'

const text = (key: keyof typeof SOURCE_AVATAR_MESSAGES) =>
  SOURCE_AVATAR_MESSAGES[key][0]
const generate = vi.fn(),
  upload = vi.fn(),
  assets = vi.fn()
function openNewAvatar() {
  const action = screen.getAllByRole('button', {
    name: text('agent.shuZiRen.shouYe.xinJianShuZiRen'),
  })[0]
  if (!action) throw new Error('Expected new avatar action')
  fireEvent.click(action)
}
function Harness(props: {
  saved?: boolean
  material?: boolean
  uploading?: boolean
}) {
  const [state, setState] = useState<SourceIndependentSnapshot>(() => {
    const initial = independentInitial('shuziren')
    if (props.saved) {
      Object.assign(initial.form, {
        avatarSaved: true,
        avatarName: 'Local host',
        avatarSelected: 'avatar-local-sample',
        avatarType: 'virtual',
        avatarDeclaration: true,
        consent: true,
        voice: 'local-sample',
      })
    }
    if (props.material) {
      initial.form.avatarPortraitId = 'portrait'
      initial.materials = [
        {
          id: 'portrait',
          name: 'Portrait',
          url: '/llm-demo/fixtures/portrait.jpg',
          mime: 'image/jpeg',
          size: 100,
          kind: 'image',
        },
      ]
    }
    return initial
  })
  return (
    <>
      <AvatarWorkspace
        id='shuziren'
        state={state}
        patch={(patch) => setState((current) => ({ ...current, ...patch }))}
        field={(key, value) =>
          setState((current) => ({
            ...current,
            form: { ...current.form, [key]: value },
          }))
        }
        materials={state.materials}
        onRequestGenerate={generate}
        onOpenUpload={upload}
        onOpenAssets={assets}
        isUploading={props.uploading}
      />
      <output data-testid='current'>{JSON.stringify(state)}</output>
    </>
  )
}
beforeEach(() => {
  useDemoStore.setState({ language: 'en' })
  vi.clearAllMocks()
})
afterEach(cleanup)

describe('Source avatar local interaction', () => {
  it('keeps Source segment sentence boundaries, limits and unique product references', () => {
    const split = avatarScriptSegments(
      'First sentence! Next sentence?\n\nThird paragraph.'
    )
    expect(split.map((node) => node.text)).toEqual([
      'First sentence! Next sentence?',
      'Third paragraph.',
    ])
    expect(
      avatarScriptSegments(Array(25).fill('A paragraph.').join('\n\n'))
    ).toHaveLength(20)
    expect(avatarScriptSegments('字'.repeat(400))[0]?.text).toHaveLength(300)
    expect(
      avatarProductIds('["portrait","product","product","third"]')
    ).toEqual(['portrait', 'product'])
    expect(avatarProductIds('{"unsafe":true}')).toEqual([])
    const paragraphs = ['One.', 'Two.'].join(String.fromCharCode(10, 10))
    expect(avatarScriptSegments(paragraphs).map((node) => node.text)).toEqual([
      'One.',
      'Two.',
    ])
  })
  it('requires a name, sample look, voice and both declarations before saving a virtual avatar', () => {
    const view = render(<Harness />)
    openNewAvatar()
    const dialog = screen.getByRole('dialog', {
      name: text('agent.shuZiRen.shuZiRen.biaoTiXinJian'),
    })
    expect(
      dialog.querySelector(
        '.szr-bd[data-v-764d0d68] .szr-bd-hang[data-v-764d0d68]'
      )
    ).toBeInTheDocument()
    const save = within(dialog).getByRole('button', {
      name: text('agent.shuZiRen.shuZiRen.baoCun'),
    })
    expect(save).toBeDisabled()
    const name = within(dialog).getByRole('textbox', {
      name: text('agent.shuZiRen.shuZiRen.mingCheng'),
    })
    expect(name).toHaveAttribute('maxlength', '30')
    fireEvent.change(name, { target: { value: 'Local host' } })
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: text('agent.shuZiRen.shuZiRen.xuanXingXiang'),
      })
    )
    const library = screen.getByRole('dialog', {
      name: text('agent.shuZiRen.shuZiRen.xuanXingXiang'),
    })
    fireEvent.click(
      within(library).getByRole('button', { name: text('avatar.sample') })
    )
    fireEvent.click(
      within(library).getByRole('button', { name: text('avatar.confirm') })
    )
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: text('agent.shuZiRen.shuZiRen.xuanShengYin'),
      })
    )
    const voices = screen.getByRole('dialog', {
      name: text('agent.shuZiRen.shuZiRen.xuanShengYin'),
    })
    fireEvent.click(
      within(voices).getByRole('button', { name: text('avatar.confirm') })
    )
    expect(save).toBeDisabled()
    fireEvent.click(
      within(dialog).getByRole('checkbox', {
        name: text('agent.shuZiRen.shuZiRen.xuNiShengMing'),
      })
    )
    expect(save).toBeDisabled()
    fireEvent.click(
      within(dialog).getByRole('checkbox', {
        name: text('agent.shuZiRen.shuZiRen.shouQuanShengMing'),
      })
    )
    expect(save).toBeEnabled()
    view.rerender(<Harness uploading />)
    expect(save).toBeDisabled()
    fireEvent.click(save)
    expect(
      screen.queryByRole('button', {
        name: text('agent.shuZiRen.shouYe.zuoShiPin'),
      })
    ).not.toBeInTheDocument()
    view.rerender(<Harness uploading={false} />)
    fireEvent.click(save)
    expect(
      screen.getByRole('button', {
        name: text('agent.shuZiRen.shouYe.zuoShiPin'),
      })
    ).toBeInTheDocument()
  })
  it('filters local avatar assets and delegates portrait upload without generating or authenticating', () => {
    render(<Harness material />)
    openNewAvatar()
    fireEvent.click(
      screen.getByRole('button', {
        name: text('agent.shuZiRen.shuZiRen.xuanXingXiang'),
      })
    )
    const library = screen.getByRole('dialog', {
      name: text('agent.shuZiRen.shuZiRen.xuanXingXiang'),
    })
    fireEvent.click(
      within(library).getByRole('button', {
        name: text('video.seedance2XingXiang.real'),
      })
    )
    expect(
      within(library).queryByRole('button', { name: text('avatar.sample') })
    ).not.toBeInTheDocument()
    expect(
      within(library).getByRole('button', { name: 'Portrait' })
    ).toBeInTheDocument()
    fireEvent.click(
      within(library).getByRole('button', {
        name: text('video.seedance2XingXiang.add'),
      })
    )
    const portrait = screen.getByRole('dialog', {
      name: text('video.seedance2XingXiang.newTitle'),
    })
    expect(
      within(portrait).getByRole('textbox', {
        name: text('video.seedance2XingXiang.name'),
      })
    ).toHaveAttribute('maxlength', '50')
    fireEvent.click(
      within(portrait).getByRole('button', {
        name: text('video.seedance2XingXiang.real'),
      })
    )
    expect(
      within(portrait).getByRole('button', {
        name: text('video.seedance2XingXiang.startAuth'),
      })
    ).toBeDisabled()
    fireEvent.click(
      within(portrait).getByRole('button', { name: text('avatar.library') })
    )
    expect(assets).toHaveBeenCalledOnce()
    expect(generate).not.toHaveBeenCalled()
  })
  it('supports manual two-stage script edit, ratio and bounded product upload through the shared callback', () => {
    render(<Harness saved />)
    fireEvent.click(
      screen.getByRole('button', {
        name: text('agent.shuZiRen.shouYe.zuoShiPin'),
      })
    )
    const dialog = screen.getByRole('dialog', {
      name: text('agent.shuZiRen.xinJian.biaoTi'),
    })
    expect(
      dialog.querySelector(
        '.szr-xj[data-v-34a8ee8d] .szr-xj-zu[data-v-34a8ee8d]'
      )
    ).toBeInTheDocument()
    expect(
      within(dialog)
        .getAllByRole('option')
        .filter((option) =>
          ['15s', '30s', '60s', '90s', '120s'].includes(
            option.textContent ?? ''
          )
        )
    ).toHaveLength(5)
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: text('agent.shuZiRen.leiXing.daiHuo'),
      })
    )
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: text('agent.shuZiRen.xinJian.shangChuan'),
      })
    )
    expect(upload).toHaveBeenCalledOnce()
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: text('agent.shuZiRen.xinJian.ziJiXie'),
      })
    )
    const input = within(dialog).getByRole('textbox', {
      name: text('agent.shuZiRen.xinJian.taiCiQuanWen'),
    })
    expect(input).toHaveAttribute('maxlength', '6000')
    fireEvent.change(input, { target: { value: 'Hello!\n\nA second shot.' } })
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: text('agent.shuZiRen.xinJian.xiaYiBu'),
      })
    )
    expect(
      within(dialog).getByRole('textbox', {
        name: text('agent.shuZiRen.xinJian.zuoPinBiaoTi'),
      })
    ).toHaveAttribute('maxlength', '50')
    expect(
      within(dialog).getByRole('textbox', {
        name: `${text('agent.shuZiRen.xinJian.taiCiQuanWen')} 1`,
      })
    ).toHaveAttribute('maxlength', '300')
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: text('agent.shuZiRen.xinJian.chuangJian'),
      })
    )
    expect(generate).toHaveBeenCalledWith('video')
  })
  it('renders accessible avatar detail and preserves saved form after a local remount', () => {
    const view = render(<Harness saved />)
    fireEvent.click(
      screen.getByRole('button', { name: text('avatar.preview') })
    )
    const detail = screen.getByRole('dialog', { name: text('avatar.preview') })
    expect(
      within(detail).getByRole('img', { name: 'Local host' })
    ).toHaveAttribute('src', '/llm-demo/fixtures/portrait.jpg')
    expect(within(detail).getAllByRole('heading', { level: 2 })).toHaveLength(1)
    view.unmount()
    render(<Harness saved />)
    expect(screen.getByText('Local host')).toBeInTheDocument()
  })
  it('keeps exact Source hero and example scopes and blocks work creation during upload', () => {
    const view = render(<Harness saved uploading />)
    expect(
      view.container.querySelector('.szr-hero-bj[data-v-b906d6a3] img')
    ).toHaveAttribute('src', '/llm-demo/source/avatar/hero_bg.webp')
    expect(
      view.container.querySelectorAll('.szr-hero-ka[data-v-b906d6a3]')
    ).toHaveLength(3)
    expect(
      view.container.querySelectorAll('.szr-hero-qianjing .szr-hero-wujian')
    ).toHaveLength(3)
    expect(
      view.container.querySelectorAll('.szr-al[data-v-871f3174] .szr-al-bu li')
    ).toHaveLength(5)
    const create = screen.getByRole('button', {
      name: text('agent.shuZiRen.shouYe.zuoShiPin'),
    })
    expect(create).toBeDisabled()
    fireEvent.click(create)
    expect(
      screen.queryByRole('dialog', {
        name: text('agent.shuZiRen.xinJian.biaoTi'),
      })
    ).not.toBeInTheDocument()
    expect(generate).not.toHaveBeenCalled()
    view.rerender(<Harness saved uploading={false} />)
    fireEvent.click(create)
    const dialog = screen.getByRole('dialog', {
      name: text('agent.shuZiRen.xinJian.biaoTi'),
    })
    fireEvent.change(
      within(dialog).getByRole('textbox', {
        name: text('agent.shuZiRen.xinJian.xuQiu'),
      }),
      { target: { value: 'A local script.' } }
    )
    fireEvent.click(
      within(dialog).getByRole('button', { name: text('avatar.localScript') })
    )
    view.rerender(<Harness saved uploading />)
    const generateAction = within(dialog).getByRole('button', {
      name: text('agent.shuZiRen.xinJian.chuangJian'),
    })
    expect(generateAction).toBeDisabled()
    fireEvent.click(generateAction)
    expect(generate).not.toHaveBeenCalled()
    view.rerender(<Harness saved uploading={false} />)
    fireEvent.click(generateAction)
    expect(generate).toHaveBeenCalledWith('video')
  })
})
