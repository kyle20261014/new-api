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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import * as workspaceApi from '@/features/mowan/workspace/api'
import * as usersApi from '@/features/users/api'
import i18n, { resources } from '@/i18n/config'

import { WorkspaceAdminPage } from '../WorkspaceAdminPage'

async function renderAdminPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree: createRootRoute({ component: WorkspaceAdminPage }),
    history: createMemoryHistory({
      initialEntries: ['/console/mowan/workspace/admin'],
    }),
  })
  await router.load()

  return render(
    <QueryClientProvider client={client}>
      <SidebarProvider>
        <RouterProvider router={router} />
      </SidebarProvider>
    </QueryClientProvider>
  )
}

beforeEach(async () => {
  i18n.addResourceBundle(
    'en',
    'translation',
    resources.en.translation,
    true,
    true
  )
  await i18n.changeLanguage('en')
  vi.spyOn(workspaceApi, 'adminGetDisabledModels').mockResolvedValue({
    patterns: [],
  })
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('WorkspaceAdminPage operations UI', () => {
  it('filters models by search and category, validates param_schema_json, and confirms before resetting metadata', async () => {
    vi.spyOn(workspaceApi, 'adminGetWorkspaceModels').mockResolvedValue([
      {
        model_name: 'gpt-4o',
        configured_active: true,
        meta: {
          id: 101,
          model_name: 'gpt-4o',
          category: 'chat',
          display_name: 'GPT-4o',
          vendor: 'OpenAI',
          icon_url: '',
          summary: 'Flagship multimodal chat model',
          guide_markdown: '## Usage',
          is_new: true,
          sort_order: 1,
          param_schema_json: '{"fields":[]}',
          enabled: true,
          created_at: 1,
          updated_at: 2,
        },
      },
      {
        model_name: 'flux-pro',
        configured_active: false,
        meta: {
          id: 102,
          model_name: 'flux-pro',
          category: 'image',
          display_name: 'Flux Pro',
          vendor: 'Black Forest',
          icon_url: '',
          summary: 'High fidelity image generation',
          guide_markdown: '',
          is_new: false,
          sort_order: 2,
          param_schema_json: '',
          enabled: false,
          created_at: 1,
          updated_at: 2,
        },
      },
    ])
    const deleteMetaSpy = vi
      .spyOn(workspaceApi, 'adminDeleteWorkspaceModelMeta')
      .mockResolvedValue(undefined)

    await renderAdminPage()

    expect(
      await screen.findByTestId('admin-model-card-gpt-4o')
    ).toBeInTheDocument()
    expect(screen.getByTestId('admin-model-card-flux-pro')).toBeInTheDocument()

    // Search filters the grid and Reset Filters restores it
    const searchInput = screen.getByTestId('admin-models-search')
    fireEvent.change(searchInput, { target: { value: 'nonexistent-model' } })
    expect(await screen.findByText('No matching records')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reset Filters' }))
    expect(
      await screen.findByTestId('admin-model-card-gpt-4o')
    ).toBeInTheDocument()

    // Category filter isolates Image models
    fireEvent.click(screen.getByRole('button', { name: /^Image/ }))
    expect(
      screen.queryByTestId('admin-model-card-gpt-4o')
    ).not.toBeInTheDocument()
    expect(screen.getByTestId('admin-model-card-flux-pro')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^All/ }))

    // Invalid JSON blocks save with aria-invalid and alert feedback
    const gptCard = await screen.findByTestId('admin-model-card-gpt-4o')
    fireEvent.click(within(gptCard).getByRole('button', { name: 'Configure' }))
    const dialog = await screen.findByRole('dialog')
    const schemaInput = within(dialog).getByLabelText('Parameter Schema (JSON)')
    fireEvent.change(schemaInput, { target: { value: '{broken json' } })

    expect(schemaInput).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog).getByRole('alert')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    // Reset requires explicit confirmation dialog before calling delete API
    fireEvent.click(within(gptCard).getByRole('button', { name: 'Reset' }))
    expect(deleteMetaSpy).not.toHaveBeenCalled()

    const confirmDialog = await screen.findByRole('alertdialog')
    fireEvent.click(
      within(confirmDialog).getByRole('button', { name: 'Reset' })
    )
    await waitFor(() => {
      expect(deleteMetaSpy).toHaveBeenCalledWith(101)
    })
  })

  it('requires confirmation before broadcasting site messages and displays sent message bodies', async () => {
    vi.spyOn(workspaceApi, 'adminGetWorkspaceModels').mockResolvedValue([])
    vi.spyOn(workspaceApi, 'adminGetSiteMessages').mockResolvedValue([
      {
        id: 7,
        user_id: 0,
        category: 'account',
        title: 'Scheduled Maintenance',
        content: 'Gateway maintenance begins at 02:00 UTC.',
        created_by: 1,
        created_at: 1700000000,
      },
    ])
    const createMsgSpy = vi
      .spyOn(workspaceApi, 'adminCreateSiteMessage')
      .mockResolvedValue({
        id: 8,
        user_id: 0,
        category: 'account',
        title: 'Release Notes',
        content: 'New models are live.',
        created_by: 1,
        created_at: 1700000100,
      })

    await renderAdminPage()

    fireEvent.click(screen.getByRole('tab', { name: 'Site Messages' }))
    expect(
      await screen.findByText('Gateway maintenance begins at 02:00 UTC.')
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Release Notes' },
    })
    fireEvent.change(screen.getByLabelText('Details'), {
      target: { value: 'New models are live.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send Message' }))

    // Broadcast requires confirmation dialog before dispatch
    expect(createMsgSpy).not.toHaveBeenCalled()
    const confirmDialog = await screen.findByRole('alertdialog')
    fireEvent.click(
      within(confirmDialog).getByRole('button', { name: 'Send Message' })
    )

    await waitFor(() => {
      expect(createMsgSpy).toHaveBeenCalledWith({
        user_id: 0,
        category: 'account',
        title: 'Release Notes',
        content: 'New models are live.',
      })
    })
  })

  it('exposes ticket status filtering, official reply history, and contextual reply submission', async () => {
    vi.spyOn(workspaceApi, 'adminGetWorkspaceModels').mockResolvedValue([])
    vi.spyOn(workspaceApi, 'adminGetComplaints').mockResolvedValue([
      {
        id: 15,
        user_id: 42,
        category: 'billing',
        title: 'Quota discrepancy',
        content: 'Charged twice for one image call.',
        contact: 'user42@example.com',
        evidence_urls: ['https://cdn.example.com/proof.png'],
        status: 'pending',
        admin_reply: '',
        replied_by: 0,
        replied_at: 0,
        created_at: 1700000000,
        updated_at: 1700000000,
      },
      {
        id: 14,
        user_id: 41,
        category: 'service',
        title: 'Slow response',
        content: 'Latency spiked briefly.',
        contact: '',
        evidence_urls: [],
        status: 'resolved',
        admin_reply: 'Switched upstream channel.',
        replied_by: 1,
        replied_at: 1700000500,
        created_at: 1700000000,
        updated_at: 1700000500,
      },
    ])
    const replySpy = vi
      .spyOn(workspaceApi, 'adminReplyComplaint')
      .mockResolvedValue({
        id: 15,
        user_id: 42,
        category: 'billing',
        title: 'Quota discrepancy',
        content: 'Charged twice for one image call.',
        contact: 'user42@example.com',
        evidence_urls: ['https://cdn.example.com/proof.png'],
        status: 'resolved',
        admin_reply: 'Refunded duplicate charge.',
        replied_by: 1,
        replied_at: 1700000900,
        created_at: 1700000000,
        updated_at: 1700000900,
      })

    await renderAdminPage()

    fireEvent.click(screen.getByRole('tab', { name: 'Complaints & Feedback' }))
    expect(await screen.findByText('Quota discrepancy')).toBeInTheDocument()
    expect(screen.getByText('Switched upstream channel.')).toBeInTheDocument()
    expect(screen.getByText('user42@example.com')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Attachment 1' })).toHaveAttribute(
      'href',
      'https://cdn.example.com/proof.png'
    )

    // Filter to Pending tickets only
    const statusGroup = screen.getByRole('group', { name: 'Status' })
    fireEvent.click(
      within(statusGroup).getByRole('button', { name: 'Pending' })
    )
    expect(screen.queryByText('Slow response')).not.toBeInTheDocument()
    expect(screen.getByText('Quota discrepancy')).toBeInTheDocument()

    // Reply dialog shows original ticket content and submits reply
    fireEvent.click(screen.getByRole('button', { name: 'Reply' }))
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText('Charged twice for one image call.')
    ).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText('Official Reply'), {
      target: { value: 'Refunded duplicate charge.' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(replySpy).toHaveBeenCalledWith(15, {
        status: 'resolved',
        admin_reply: 'Refunded duplicate charge.',
      })
    })
  })

  it('edits full support config including online toggle, QR URL, and custom channels with live preview', async () => {
    vi.spyOn(workspaceApi, 'adminGetWorkspaceModels').mockResolvedValue([])
    vi.spyOn(workspaceApi, 'adminGetSupportConfig').mockResolvedValue({
      online_enabled: true,
      hours: '09:00 - 21:00',
      channels: [{ name: 'Telegram', value: '@mowan_help', url: '' }],
      contact_wechat: 'mowan_wx',
      contact_email: 'help@mowan.ai',
      qr_url: '',
      notice: 'Welcome!',
    })
    const updateSupportSpy = vi
      .spyOn(workspaceApi, 'adminUpdateSupportConfig')
      .mockResolvedValue({
        online_enabled: false,
        hours: '09:00 - 21:00',
        channels: [
          { name: 'Telegram', value: '@mowan_help', url: undefined },
          {
            name: 'Discord',
            value: 'discord.gg/mowan',
            url: 'https://discord.gg/mowan',
          },
        ],
        contact_wechat: 'mowan_wx',
        contact_email: 'help@mowan.ai',
        qr_url: 'https://cdn.example.com/qr.png',
        notice: 'Welcome!',
      })

    await renderAdminPage()

    fireEvent.click(screen.getByRole('tab', { name: 'Support Config' }))
    expect(await screen.findByLabelText('Service Hours')).toHaveValue(
      '09:00 - 21:00'
    )

    fireEvent.click(
      screen.getByRole('switch', { name: 'Enable Online Support' })
    )
    expect(screen.getByText('Offline')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Support QR Code URL'), {
      target: { value: 'https://cdn.example.com/qr.png' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add Channel' }))

    const nameInputs = screen.getAllByPlaceholderText('Channel (e.g. Discord)')
    const valueInputs = screen.getAllByPlaceholderText('Handle or ID')
    const urlInputs = screen.getAllByPlaceholderText('Link URL (optional)')
    fireEvent.change(nameInputs[1], { target: { value: 'Discord' } })
    fireEvent.change(valueInputs[1], { target: { value: 'discord.gg/mowan' } })
    fireEvent.change(urlInputs[1], {
      target: { value: 'https://discord.gg/mowan' },
    })

    // Live preview reflects added channel
    expect(screen.getByText('discord.gg/mowan')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(updateSupportSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          online_enabled: false,
          qr_url: 'https://cdn.example.com/qr.png',
          channels: [
            { name: 'Telegram', value: '@mowan_help', url: undefined },
            {
              name: 'Discord',
              value: 'discord.gg/mowan',
              url: 'https://discord.gg/mowan',
            },
          ],
        })
      )
    })
  })

  it('shows ErrorState and retries when loading models fails', async () => {
    const modelsSpy = vi
      .spyOn(workspaceApi, 'adminGetWorkspaceModels')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce([])

    await renderAdminPage()

    expect(await screen.findByText('Failed to load data')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    await waitFor(() => {
      expect(modelsSpy).toHaveBeenCalledTimes(2)
    })
    expect(
      await screen.findByText('No gateway models available yet.')
    ).toBeInTheDocument()
  })

  it('configures skills using multi-select required-tool chips, emoji presets, and quick moderation notes', async () => {
    vi.spyOn(workspaceApi, 'adminGetWorkspaceModels').mockResolvedValue([])
    vi.spyOn(workspaceApi, 'adminGetSkills').mockResolvedValue([])
    vi.spyOn(workspaceApi, 'adminGetSkillReports').mockResolvedValue([
      {
        id: 9,
        skill_id: 'sk-1',
        skill_name: 'Sample Community Skill',
        skill_status: 'active',
        reporter_user_id: 22,
        reason: 'spam',
        detail: 'Promotional link spam',
        status: 'pending',
        admin_note: '',
        reviewed_by: 0,
        reviewed_at: 0,
        created_at: 1700000000,
      },
    ])
    const createSkillSpy = vi
      .spyOn(workspaceApi, 'adminCreateOfficialSkill')
      .mockResolvedValue({
        id: 'sk-new',
        source: 'official',
        name: 'Research Brief',
        avatar: '🔍',
        category: 'writing',
        author_name: '魔丸官方',
        author_user_id: 0,
        description: 'Summarizes web research',
        content: 'Use web_search and image_gen.',
        content_hidden: false,
        required_tools: ['web_search', 'image_gen'],
        score: 95,
        install_count: 0,
        status: 'active',
        is_public: true,
        check_only: false,
        created_at: 1,
        updated_at: 1,
      })

    await renderAdminPage()

    fireEvent.click(screen.getByRole('tab', { name: 'Skills & Moderation' }))
    await screen.findByTestId('admin-skills-section')

    // Quick moderation note template fills report note input
    const reportCard = await screen.findByTestId('admin-skill-report-9')
    fireEvent.click(
      within(reportCard).getByRole('button', { name: 'Hidden for violation' })
    )
    expect(
      within(reportCard).getByPlaceholderText('Moderation note...')
    ).toHaveValue(
      'Policy violation confirmed. The skill has been hidden from the marketplace.'
    )

    // Create official skill via option pickers instead of comma-separated text
    fireEvent.click(screen.getByTestId('admin-new-skill-btn'))
    const dialog = await screen.findByRole('dialog')

    fireEvent.change(within(dialog).getByLabelText('Name'), {
      target: { value: 'Research Brief' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: '🔍' }))
    fireEvent.click(within(dialog).getByRole('button', { name: '95' }))
    fireEvent.click(within(dialog).getByRole('button', { name: /web_search/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: /image_gen/ }))
    fireEvent.change(within(dialog).getByLabelText('Skill Prompt Content'), {
      target: { value: 'Use web_search and image_gen.' },
    })

    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(createSkillSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Research Brief',
          avatar: '🔍',
          score: 95,
          required_tools: ['web_search', 'image_gen'],
        })
      )
    })
  })

  it('configures prompt experts with slot multi-select chips and auto-enables reference input', async () => {
    vi.spyOn(workspaceApi, 'adminGetWorkspaceModels').mockResolvedValue([])
    vi.spyOn(workspaceApi, 'adminGetPromptExperts').mockResolvedValue([])
    const createExpertSpy = vi
      .spyOn(workspaceApi, 'adminCreatePromptExpert')
      .mockResolvedValue({
        id: 'exp-1',
        scope: 'official',
        user_id: 0,
        kind: 'image',
        name: 'Storyboard Transition',
        description: '',
        category: '摄影写实',
        system_prompt: 'Build smooth transitions.',
        requires_ref: true,
        min_ref_images: 2,
        required_slots: ['firstFrame', 'lastFrame'],
        supports_camera_rec: false,
        sort_order: 20,
        enabled: true,
        created_at: 1,
        updated_at: 1,
      })

    await renderAdminPage()

    fireEvent.click(screen.getByRole('tab', { name: 'Prompt Experts' }))
    await screen.findByTestId('admin-experts-section')

    fireEvent.click(screen.getByTestId('admin-new-expert-btn'))
    const dialog = await screen.findByRole('dialog')

    fireEvent.change(within(dialog).getByLabelText('Name'), {
      target: { value: 'Storyboard Transition' },
    })
    fireEvent.change(within(dialog).getByLabelText('Category'), {
      target: { value: '摄影写实' },
    })
    fireEvent.change(within(dialog).getByLabelText('System Prompt'), {
      target: { value: 'Build smooth transitions.' },
    })

    const minRefGroup = within(dialog).getByRole('group', {
      name: /Min Reference Images/,
    })
    fireEvent.click(within(minRefGroup).getByRole('button', { name: '2' }))

    const sortGroup = within(dialog).getByRole('group', {
      name: /Sort Order/,
    })
    fireEvent.click(within(sortGroup).getByRole('button', { name: '20' }))

    fireEvent.click(within(dialog).getByRole('button', { name: /firstFrame/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: /lastFrame/ }))

    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(createExpertSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Storyboard Transition',
          category: '摄影写实',
          min_ref_images: 2,
          sort_order: 20,
          requires_ref: true,
          required_slots: ['firstFrame', 'lastFrame'],
        })
      )
    })
  })

  it('picks built-in brand icons and syncs visual model capability options to JSON schema', async () => {
    vi.spyOn(workspaceApi, 'adminGetWorkspaceModels').mockResolvedValue([
      {
        model_name: 'flux-pro',
        configured_active: true,
        meta: {
          id: 201,
          model_name: 'flux-pro',
          category: 'image',
          display_name: 'Flux Pro',
          vendor: 'Black Forest Labs',
          icon_url: '',
          summary: '',
          guide_markdown: '',
          is_new: false,
          sort_order: 0,
          param_schema_json: '',
          enabled: true,
          created_at: 1,
          updated_at: 1,
        },
      },
    ])
    const upsertSpy = vi
      .spyOn(workspaceApi, 'adminUpsertWorkspaceModelMeta')
      .mockResolvedValue({
        id: 201,
        model_name: 'flux-pro',
        category: 'image',
        display_name: 'Flux Pro',
        vendor: 'Black Forest Labs',
        icon_url: '/images/mowan/workspace/icons/deepseek.svg',
        summary: '',
        guide_markdown: '',
        is_new: false,
        sort_order: 0,
        param_schema_json: '{"resolutions":["4K"],"supports_transparent":true}',
        enabled: true,
        created_at: 1,
        updated_at: 2,
      })

    await renderAdminPage()

    const card = await screen.findByTestId('admin-model-card-flux-pro')
    fireEvent.click(within(card).getByRole('button', { name: 'Configure' }))
    const dialog = await screen.findByRole('dialog')

    // Click built-in brand icon preset
    fireEvent.click(within(dialog).getByRole('button', { name: 'DeepSeek' }))
    expect(within(dialog).getByLabelText('Icon URL')).toHaveValue(
      '/images/mowan/workspace/icons/deepseek.svg'
    )

    // Toggle visual capability options and verify synced JSON
    const resGroup = within(dialog).getByRole('group', { name: 'Resolutions' })
    fireEvent.click(within(resGroup).getByRole('button', { name: '4K' }))
    const transGroup = within(dialog).getByRole('group', {
      name: 'Transparent Background',
    })
    fireEvent.click(within(transGroup).getByRole('button', { name: 'On' }))

    const schemaTextarea = within(dialog).getByLabelText(
      'Parameter Schema (JSON)'
    ) as HTMLTextAreaElement
    expect(JSON.parse(schemaTextarea.value)).toEqual({
      resolutions: ['4K'],
      supports_transparent: true,
    })

    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(upsertSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          model_name: 'flux-pro',
          icon_url: '/images/mowan/workspace/icons/deepseek.svg',
        })
      )
    })
  })

  it('selects a target user via searchable user picker when sending a targeted site message', async () => {
    vi.spyOn(workspaceApi, 'adminGetWorkspaceModels').mockResolvedValue([])
    vi.spyOn(workspaceApi, 'adminGetSiteMessages').mockResolvedValue([])
    vi.spyOn(usersApi, 'getUsers').mockResolvedValue({
      success: true,
      data: {
        items: [
          {
            id: 42,
            username: 'alice',
            display_name: 'Alice Chen',
            quota: 0,
            used_quota: 0,
            request_count: 0,
            group: 'default',
            status: 1,
            role: 1,
          },
        ],
        total: 1,
        page: 1,
        page_size: 20,
      },
    })
    const createMsgSpy = vi
      .spyOn(workspaceApi, 'adminCreateSiteMessage')
      .mockResolvedValue({
        id: 99,
        user_id: 42,
        category: 'account',
        title: 'Account Update',
        content: 'Your quota has been refreshed.',
        created_by: 1,
        created_at: 1700000200,
      })

    await renderAdminPage()

    fireEvent.click(screen.getByRole('tab', { name: 'Site Messages' }))
    await screen.findByTestId('admin-messages-section')

    fireEvent.click(
      screen.getByRole('button', { name: /Deliver to one user ID/ })
    )
    const userPicker = await screen.findByLabelText('Target User ID')
    fireEvent.focus(userPicker)

    const aliceOption = await screen.findByRole('option', {
      name: /Alice Chen \(@alice\) · #42/,
    })
    fireEvent.mouseDown(aliceOption)

    expect(screen.getByText('Target user ID: #42')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Account Update' },
    })
    fireEvent.change(screen.getByLabelText('Details'), {
      target: { value: 'Your quota has been refreshed.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send Message' }))

    await waitFor(() => {
      expect(createMsgSpy).toHaveBeenCalledWith({
        user_id: 42,
        category: 'account',
        title: 'Account Update',
        content: 'Your quota has been refreshed.',
      })
    })
  })

  it('supports expert/skill category filter pills, local image upload, duplicate-as-new, and multi-select batch updates', async () => {
    vi.spyOn(workspaceApi, 'adminGetWorkspaceModels').mockResolvedValue([])
    vi.spyOn(workspaceApi, 'adminGetPromptExperts').mockResolvedValue([
      {
        id: 'exp_a',
        kind: 'image',
        scope: 'official',
        user_id: 0,
        name: 'General Illustrator',
        description: 'Clean illustration',
        category: '通用',
        cover_url: '/images/mowan/workspace/experts/a.jpg',
        avatar_url: '/images/mowan/workspace/experts/a-av.jpg',
        tags: ['插画'],
        ref_note: '可上传风格参考图',
        system_prompt: 'Illustrate vividly',
        requires_ref: false,
        min_ref_images: 0,
        max_ref_images: 4,
        required_slots: [],
        supports_camera_rec: false,
        sort_order: 1,
        enabled: true,
        created_at: 1,
        updated_at: 1,
      },
      {
        id: 'exp_b',
        kind: 'video',
        scope: 'official',
        user_id: 0,
        name: 'Task Storyboard',
        description: 'Shot planning',
        category: '任务型',
        cover_url: '',
        avatar_url: '🎬',
        tags: ['分镜'],
        ref_note: '上传角色图',
        system_prompt: 'Plan shots',
        requires_ref: true,
        min_ref_images: 1,
        max_ref_images: 6,
        required_slots: ['firstFrame'],
        supports_camera_rec: true,
        sort_order: 2,
        enabled: true,
        created_at: 1,
        updated_at: 1,
      },
    ])
    vi.spyOn(workspaceApi, 'adminGetSkills').mockResolvedValue([
      {
        id: 'sk_1',
        author_user_id: 0,
        author_name: '魔丸官方',
        source: 'official',
        category: 'writing',
        name: 'Copywriter Pro',
        avatar: '/images/mowan/workspace/skills/copywriter.png',
        description: 'High conversion copy',
        content: 'Write copy',
        content_hidden: false,
        required_tools: [],
        is_public: true,
        check_only: true,
        recommend_resident: true,
        install_count: 10,
        score: 95,
        status: 'active',
        created_at: 1,
        updated_at: 1,
      },
      {
        id: 'sk_2',
        author_user_id: 0,
        author_name: '魔丸官方',
        source: 'official',
        category: 'coding',
        name: 'Code Reviewer',
        avatar: '/images/mowan/workspace/skills/coder.png',
        description: 'Reviews PRs',
        content: 'Review code',
        content_hidden: false,
        required_tools: [],
        is_public: true,
        check_only: true,
        recommend_resident: false,
        install_count: 20,
        score: 92,
        status: 'active',
        created_at: 1,
        updated_at: 1,
      },
    ])
    vi.spyOn(workspaceApi, 'adminGetSkillReports').mockResolvedValue([])

    const uploadSpy = vi
      .spyOn(workspaceApi, 'adminUploadWorkspaceAsset')
      .mockResolvedValue({
        id: 'up_admin_1',
        url: '/api/mowan/workspace/uploads/up_admin_1',
        preview_url: '/api/mowan/workspace/uploads/up_admin_1?sig=1',
        mime_type: 'image/png',
        size_bytes: 256,
      })
    const createExpertSpy = vi
      .spyOn(workspaceApi, 'adminCreatePromptExpert')
      .mockResolvedValue({
        id: 'exp_dup',
        kind: 'image',
        scope: 'official',
        user_id: 0,
        name: 'General Illustrator (Copy)',
        description: 'Clean illustration',
        category: '通用',
        cover_url: '/api/mowan/workspace/uploads/up_admin_1',
        avatar_url: '/images/mowan/workspace/experts/a-av.jpg',
        tags: ['插画'],
        ref_note: '可上传风格参考图',
        system_prompt: 'Illustrate vividly',
        requires_ref: false,
        min_ref_images: 0,
        max_ref_images: 4,
        required_slots: [],
        supports_camera_rec: false,
        sort_order: 2,
        enabled: true,
        created_at: 2,
        updated_at: 2,
      })
    const batchExpertsSpy = vi
      .spyOn(workspaceApi, 'adminBatchUpdatePromptExperts')
      .mockResolvedValue({ updated: 2 })
    const batchSkillsSpy = vi
      .spyOn(workspaceApi, 'adminBatchUpdateSkills')
      .mockResolvedValue({ updated: 2 })
    const createSkillSpy = vi
      .spyOn(workspaceApi, 'adminCreateOfficialSkill')
      .mockResolvedValue({
        id: 'sk_dup',
        author_user_id: 0,
        author_name: '魔丸官方',
        source: 'official',
        category: 'writing',
        name: 'Copywriter Pro (Copy)',
        avatar: '/images/mowan/workspace/skills/copywriter.png',
        description: 'High conversion copy',
        content: 'Write copy',
        content_hidden: false,
        required_tools: [],
        is_public: true,
        check_only: true,
        recommend_resident: true,
        install_count: 0,
        score: 95,
        status: 'active',
        created_at: 2,
        updated_at: 2,
      })

    await renderAdminPage()

    // 1. Prompt Experts: category pill filter, duplicate-as-new with cover upload, and batch disable
    fireEvent.click(screen.getByRole('tab', { name: 'Prompt Experts' }))
    await screen.findByTestId('admin-expert-row-exp_a')
    expect(screen.getByTestId('admin-expert-row-exp_b')).toBeInTheDocument()

    const expCatGroup = screen.getByRole('group', { name: 'Category' })
    fireEvent.click(
      within(expCatGroup).getByRole('button', { name: /Task-Oriented/ })
    )
    expect(
      screen.queryByTestId('admin-expert-row-exp_a')
    ).not.toBeInTheDocument()
    expect(screen.getByTestId('admin-expert-row-exp_b')).toBeInTheDocument()
    fireEvent.click(within(expCatGroup).getByRole('button', { name: /^All/ }))

    // Duplicate expert + upload local cover image
    fireEvent.click(screen.getByTestId('admin-expert-duplicate-exp_a'))
    const expDialog = await screen.findByRole('dialog')
    expect(within(expDialog).getByLabelText('Name')).toHaveValue(
      'General Illustrator (Copy)'
    )
    const coverInput = screen.getByTestId('admin-expert-cover-upload-input')
    fireEvent.change(coverInput, {
      target: {
        files: [new File(['png'], 'cover.png', { type: 'image/png' })],
      },
    })
    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1)
    })
    fireEvent.click(within(expDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(createExpertSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'General Illustrator (Copy)',
          cover_url: '/api/mowan/workspace/uploads/up_admin_1',
        })
      )
    })

    // Select all filtered experts & batch disable
    fireEvent.click(screen.getByTestId('admin-experts-select-all'))
    fireEvent.click(screen.getByTestId('admin-experts-batch-disable'))
    await waitFor(() => {
      expect(batchExpertsSpy).toHaveBeenCalledWith({
        ids: ['exp_a', 'exp_b'],
        enabled: false,
      })
    })

    // 2. Skills: 9 category pills, WYSIWYG recommend_resident badge, duplicate, and batch check_only toggle
    fireEvent.click(screen.getByRole('tab', { name: 'Skills & Moderation' }))
    await screen.findByTestId('admin-skill-row-sk_1')
    expect(screen.getByTestId('admin-skill-recommend-sk_1')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('admin-skills-cat-coding'))
    expect(screen.queryByTestId('admin-skill-row-sk_1')).not.toBeInTheDocument()
    expect(screen.getByTestId('admin-skill-row-sk_2')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('admin-skills-cat-all'))

    fireEvent.click(screen.getByTestId('admin-skill-duplicate-sk_1'))
    const skDialog = await screen.findByRole('dialog')
    expect(within(skDialog).getByLabelText('Name')).toHaveValue(
      'Copywriter Pro (Copy)'
    )
    fireEvent.click(within(skDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(createSkillSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Copywriter Pro (Copy)',
          recommend_resident: true,
        })
      )
    })

    fireEvent.click(screen.getByTestId('admin-skills-select-all'))
    fireEvent.click(screen.getByTestId('admin-skills-batch-checkonly-off'))
    await waitFor(() => {
      expect(batchSkillsSpy).toHaveBeenCalledWith({
        ids: ['sk_1', 'sk_2'],
        check_only: false,
      })
    })
  })

  it('manages workspace disabled models via card quick actions, model picker, rule editor, and clear confirmation', async () => {
    let serverPatterns = ['text-embedding-*']
    vi.spyOn(workspaceApi, 'adminGetWorkspaceModels').mockResolvedValue([
      {
        model_name: 'gpt-4o',
        configured_active: true,
        meta: {
          id: 201,
          model_name: 'gpt-4o',
          category: 'chat',
          display_name: 'GPT-4o',
          vendor: 'OpenAI',
          icon_url: '',
          summary: 'Flagship chat model',
          guide_markdown: '',
          is_new: false,
          sort_order: 1,
          param_schema_json: '',
          enabled: true,
          created_at: 1,
          updated_at: 1,
        },
      },
      {
        model_name: 'text-embedding-3-small',
        configured_active: true,
      },
      {
        model_name: 'bge-rerank',
        configured_active: true,
      },
    ])
    vi.spyOn(workspaceApi, 'adminGetDisabledModels').mockImplementation(
      async () => ({ patterns: [...serverPatterns] })
    )
    const updateDisabledSpy = vi
      .spyOn(workspaceApi, 'adminUpdateDisabledModels')
      .mockImplementation(async (payload) => {
        serverPatterns = [...payload.patterns]
        return { patterns: [...serverPatterns] }
      })

    await renderAdminPage()

    // 1. Existing wildcard rule renders in the disabled-models card and marks matching model card
    expect(
      await screen.findByTestId('disabled-model-rule-text-embedding-*')
    ).toBeInTheDocument()
    const embedCard = await screen.findByTestId(
      'admin-model-card-text-embedding-3-small'
    )
    expect(within(embedCard).getByText('Disabled')).toBeInTheDocument()
    expect(
      within(embedCard).getByRole('button', { name: 'Edit Rules' })
    ).toBeInTheDocument()

    // 2. Quick-disable an exact model directly from its card
    const gptCard = screen.getByTestId('admin-model-card-gpt-4o')
    fireEvent.click(within(gptCard).getByRole('button', { name: 'Disable' }))
    await waitFor(() => {
      expect(updateDisabledSpy).toHaveBeenLastCalledWith({
        patterns: ['text-embedding-*', 'gpt-4o'],
      })
    })
    expect(
      await within(gptCard).findByRole('button', { name: 'Restore' })
    ).toBeInTheDocument()

    // 3. Quick-restore removes only the exact rule while preserving wildcard rules
    fireEvent.click(within(gptCard).getByRole('button', { name: 'Restore' }))
    await waitFor(() => {
      expect(updateDisabledSpy).toHaveBeenLastCalledWith({
        patterns: ['text-embedding-*'],
      })
    })

    // 4. Select Models dialog checks an exact model while preserving wildcard rule
    fireEvent.click(screen.getByTestId('admin-disabled-models-pick-btn'))
    const pickDialog = await screen.findByRole('dialog')
    fireEvent.click(within(pickDialog).getByLabelText('bge-rerank'))
    fireEvent.click(screen.getByTestId('admin-disabled-models-pick-save'))
    await waitFor(() => {
      expect(updateDisabledSpy).toHaveBeenLastCalledWith({
        patterns: ['text-embedding-*', 'bge-rerank'],
      })
    })

    // 5. Edit Rules dialog rejects whitespace patterns and saves valid newline/comma rules
    fireEvent.click(screen.getByTestId('admin-disabled-models-edit-btn'))
    const editDialog = await screen.findByRole('dialog')
    const rulesTextarea = screen.getByTestId('admin-disabled-models-textarea')
    fireEvent.change(rulesTextarea, {
      target: { value: 'bad model name\n*-rerank' },
    })
    expect(rulesTextarea).toHaveAttribute('aria-invalid', 'true')
    expect(within(editDialog).getByRole('alert')).toBeInTheDocument()
    expect(screen.getByTestId('admin-disabled-models-edit-save')).toBeDisabled()

    fireEvent.change(rulesTextarea, {
      target: { value: 'text-embedding-*, *-rerank\ngpt-3.5-turbo' },
    })
    fireEvent.click(screen.getByTestId('admin-disabled-models-edit-save'))
    await waitFor(() => {
      expect(updateDisabledSpy).toHaveBeenLastCalledWith({
        patterns: ['text-embedding-*', '*-rerank', 'gpt-3.5-turbo'],
      })
    })

    // 6. Clear All requires confirmation before saving empty list
    fireEvent.click(screen.getByTestId('admin-disabled-models-clear-btn'))
    const confirmDialog = await screen.findByRole('alertdialog')
    fireEvent.click(
      within(confirmDialog).getByRole('button', { name: 'Clear All' })
    )
    await waitFor(() => {
      expect(updateDisabledSpy).toHaveBeenLastCalledWith({ patterns: [] })
    })

    // 7. Failed rule save keeps Edit Rules dialog open with draft intact without unhandled rejection
    updateDisabledSpy.mockRejectedValueOnce(new Error('save failed'))
    fireEvent.click(screen.getByTestId('admin-disabled-models-edit-btn'))
    const retryDialog = await screen.findByRole('dialog')
    const retryTextarea = screen.getByTestId('admin-disabled-models-textarea')
    fireEvent.change(retryTextarea, { target: { value: 'o1-preview' } })
    fireEvent.click(screen.getByTestId('admin-disabled-models-edit-save'))
    await waitFor(() => {
      expect(updateDisabledSpy).toHaveBeenLastCalledWith({
        patterns: ['o1-preview'],
      })
    })
    expect(retryDialog).toBeInTheDocument()
    expect(retryTextarea).toHaveValue('o1-preview')
  })
})
