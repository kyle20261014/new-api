import type { SourceDesktopMessageKey } from '../i18n/source-desktop-messages'

export interface DesktopSvgNode {
  tag: string
  attrs: Record<string, string>
  children: DesktopSvgNode[]
}
export type DesktopText =
  | { key: SourceDesktopMessageKey }
  | { literal: string }
  | { systems: true }
  | { systemLabels: true }
export interface DesktopFeature {
  title: DesktopText
  brief: DesktopText
  description: DesktopText
  tags: DesktopText[]
  icon: DesktopSvgNode
}
export interface DesktopDefinition {
  name: string
  title: DesktopText
  rootClass: string
  scope: string
  icon: string
  sourceUrl: string
  softwareName: string
  persistentPlatforms: boolean
  badge: SourceDesktopMessageKey
  mode: SourceDesktopMessageKey
  loading: SourceDesktopMessageKey
  unavailable: SourceDesktopMessageKey
  install: SourceDesktopMessageKey
  heroTags: { text: DesktopText; icon: DesktopSvgNode }[]
  features: DesktopFeature[]
  decorations: DesktopSvgNode[]
}

export const SOURCE_DESKTOP_PAGES: Record<string, DesktopDefinition> = {
  aichat: {
    name: 'AIChat',
    title: {
      literal: 'AIChat',
    },
    rootClass: 'aichat-container',
    scope: 'data-v-8607ec1b',
    icon: '/llm-demo/source/aichat.svg',
    sourceUrl: 'https://ai.lk888.ai/home?menu=zhinengti&agent=aichat',
    softwareName: 'AIChat',
    persistentPlatforms: false,
    badge: 'agent.aiChat.aiChat.badge',
    mode: 'agent.aiChat.aiChat.desktopClient',
    loading: 'agent.aiChat.aiChat.fetchingVersion',
    unavailable: 'agent.aiChat.aiChat.noVersionAvailable',
    install: 'agent.aiChat.aiChat.installClient',
    heroTags: [
      {
        text: {
          systems: true,
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'rect',
              attrs: {
                x: '2',
                y: '3',
                width: '12',
                height: '8.5',
                rx: '1',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M5.5 13.5h5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.aiChat.aiChat.heroTags.keyLogin',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M13 2.5l-1.3 1.3M7.6 7.9a3.6 3.6 0 11-5 5 3.6 3.6 0 015-5zm0 0l2.4-2.4m0 0l2 2 2.2-2.2-2-2',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.aiChat.aiChat.heroTags.autoEnableModels',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 1.8l1.6 4.6 4.6 1.6-4.6 1.6L8 14.2l-1.6-4.6L1.8 8l4.6-1.6z',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.aiChat.aiChat.heroTags.localFirst',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 1.8l5 2v4c0 3-2.1 5.4-5 6.4-2.9-1-5-3.4-5-6.4v-4l5-2z',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    features: [
      {
        title: {
          key: 'agent.aiChat.aiChat.features.login.title',
        },
        brief: {
          key: 'agent.aiChat.aiChat.features.login.brief',
        },
        description: {
          key: 'agent.aiChat.aiChat.features.login.desc',
        },
        tags: [
          {
            key: 'agent.aiChat.aiChat.featureTags.skKey',
          },
          {
            key: 'agent.aiChat.aiChat.featureTags.pasteToUse',
          },
          {
            key: 'agent.aiChat.aiChat.featureTags.autoEnableModels',
          },
          {
            key: 'agent.aiChat.aiChat.featureTags.sameAccountBilling',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.78 7.78 5.5 5.5 0 017.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.aiChat.aiChat.features.multiWindow.title',
        },
        brief: {
          key: 'agent.aiChat.aiChat.features.multiWindow.brief',
        },
        description: {
          key: 'agent.aiChat.aiChat.features.multiWindow.desc',
        },
        tags: [
          {
            key: 'agent.aiChat.aiChat.featureTags.multiWindow',
          },
          {
            key: 'agent.aiChat.aiChat.featureTags.multiTab',
          },
          {
            key: 'agent.aiChat.aiChat.featureTags.parallelSessions',
          },
          {
            key: 'agent.aiChat.aiChat.featureTags.resumable',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'rect',
              attrs: {
                x: '2',
                y: '4',
                width: '13',
                height: '10',
                rx: '1.5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
            {
              tag: 'rect',
              attrs: {
                x: '9',
                y: '10',
                width: '13',
                height: '10',
                rx: '1.5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.aiChat.aiChat.features.skills.title',
        },
        brief: {
          key: 'agent.aiChat.aiChat.features.skills.brief',
        },
        description: {
          key: 'agent.aiChat.aiChat.features.skills.desc',
        },
        tags: [
          {
            key: 'agent.aiChat.aiChat.featureTags.builtInSkills',
          },
          {
            key: 'agent.aiChat.aiChat.featureTags.mcpTools',
          },
          {
            key: 'agent.aiChat.aiChat.featureTags.enableOnDemand',
          },
          {
            key: 'agent.aiChat.aiChat.featureTags.importExport',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M14.7 6.3a4.5 4.5 0 01-5.9 5.9L4 17v3h3l4.8-4.8a4.5 4.5 0 015.9-5.9l-3 3-2-2 3-3z',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.aiChat.aiChat.features.localFirst.title',
        },
        brief: {
          key: 'agent.aiChat.aiChat.features.localFirst.brief',
        },
        description: {
          key: 'agent.aiChat.aiChat.features.localFirst.desc',
        },
        tags: [
          {
            key: 'agent.aiChat.aiChat.featureTags.localStorage',
          },
          {
            key: 'agent.aiChat.aiChat.featureTags.privacyControlled',
          },
          {
            key: 'agent.aiChat.aiChat.featureTags.proxySupport',
          },
          {
            key: 'agent.aiChat.aiChat.featureTags.chineseInterface',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 2.5l8 3v6c0 4.6-3.3 8.3-8 10-4.7-1.7-8-5.4-8-10v-6l8-3z',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M9 12l2 2 4-4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    decorations: [
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M0 70 L0 100 L30 100',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '0',
              cy: '100',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M70 0 L100 0 L100 30',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '100',
              cy: '0',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
    ],
  },
  codex: {
    name: 'Codex',
    title: {
      key: 'agent.codex.codex.displayName',
    },
    rootClass: 'codex-container',
    scope: 'data-v-7ce64a28',
    icon: '/llm-demo/source/codex.svg',
    sourceUrl: 'https://ai.lk888.ai/home?menu=zhinengti&agent=codex',
    softwareName: 'Codex一键安装',
    persistentPlatforms: false,
    badge: 'agent.codex.codex.badge',
    mode: 'agent.codex.codex.modeTag',
    loading: 'agent.codex.codex.fetchingVersion',
    unavailable: 'agent.codex.codex.noVersionAvailable',
    install: 'agent.codex.codex.installClient',
    heroTags: [
      {
        text: {
          systems: true,
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'rect',
              attrs: {
                x: '2',
                y: '3',
                width: '12',
                height: '8.5',
                rx: '1',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M5.5 13.5h5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.codex.codex.heroTags.officialChannel',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 1.8l5 2v4c0 3-2.1 5.4-5 6.4-2.9-1-5-3.4-5-6.4v-4l5-2z',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M6 8l1.5 1.5L10.5 6.5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.codex.codex.heroTags.keyToConfigure',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M13 2.5l-1.3 1.3M7.6 7.9a3.6 3.6 0 11-5 5 3.6 3.6 0 015-5zm0 0l2.4-2.4m0 0l2 2 2.2-2.2-2-2',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.codex.codex.heroTags.topModels',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 1.8l1.6 4.6 4.6 1.6-4.6 1.6L8 14.2l-1.6-4.6L1.8 8l4.6-1.6z',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    features: [
      {
        title: {
          key: 'agent.codex.codex.features.install.title',
        },
        brief: {
          key: 'agent.codex.codex.features.install.brief',
        },
        description: {
          key: 'agent.codex.codex.features.install.desc',
        },
        tags: [
          {
            key: 'agent.codex.codex.featureTags.winget',
          },
          {
            key: 'agent.codex.codex.featureTags.msStore',
          },
          {
            key: 'agent.codex.codex.featureTags.officialDirect',
          },
          {
            key: 'agent.codex.codex.featureTags.skipIfInstalled',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 3v11m0 0l-4-4m4 4l4-4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M4 16v2.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V16',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.codex.codex.features.configure.title',
        },
        brief: {
          key: 'agent.codex.codex.features.configure.brief',
        },
        description: {
          key: 'agent.codex.codex.features.configure.desc',
        },
        tags: [
          {
            key: 'agent.codex.codex.featureTags.skKey',
          },
          {
            key: 'agent.codex.codex.featureTags.upstreamOnly',
          },
          {
            key: 'agent.codex.codex.featureTags.keepExisting',
          },
          {
            key: 'agent.codex.codex.featureTags.autoBackup',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.78 7.78 5.5 5.5 0 017.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.codex.codex.features.models.title',
        },
        brief: {
          key: 'agent.codex.codex.features.models.brief',
        },
        description: {
          key: 'agent.codex.codex.features.models.desc',
        },
        tags: [
          {
            key: 'agent.codex.codex.featureTags.officialModelNames',
          },
          {
            key: 'agent.codex.codex.featureTags.siteChannel',
          },
          {
            key: 'agent.codex.codex.featureTags.sameAccountBilling',
          },
          {
            key: 'agent.codex.codex.featureTags.lowCost',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 2.5l2.4 6.6 6.6 2.4-6.6 2.4L12 20.5l-2.4-6.6L3 11.5l6.6-2.4z',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.codex.codex.features.reconfigure.title',
        },
        brief: {
          key: 'agent.codex.codex.features.reconfigure.brief',
        },
        description: {
          key: 'agent.codex.codex.features.reconfigure.desc',
        },
        tags: [
          {
            key: 'agent.codex.codex.featureTags.rerunnable',
          },
          {
            key: 'agent.codex.codex.featureTags.backedUp',
          },
          {
            key: 'agent.codex.codex.featureTags.revertible',
          },
          {
            key: 'agent.codex.codex.featureTags.tinyFootprint',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M20 12a8 8 0 11-2.3-5.6',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M20 3v5h-5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    decorations: [
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M0 70 L0 100 L30 100',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '0',
              cy: '100',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M70 0 L100 0 L100 30',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '100',
              cy: '0',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
    ],
  },
  claude: {
    name: 'Claude',
    title: {
      key: 'agent.claude.claude.displayName',
    },
    rootClass: 'claude-container',
    scope: 'data-v-67bf1e43',
    icon: '/llm-demo/source/claude.png',
    sourceUrl: 'https://ai.lk888.ai/home?menu=zhinengti&agent=claude',
    softwareName: 'Claude一键安装',
    persistentPlatforms: false,
    badge: 'agent.claude.claude.badge',
    mode: 'agent.claude.claude.modeTag',
    loading: 'agent.claude.claude.fetchingVersion',
    unavailable: 'agent.claude.claude.noVersionAvailable',
    install: 'agent.claude.claude.installClient',
    heroTags: [
      {
        text: {
          systems: true,
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'rect',
              attrs: {
                x: '2',
                y: '3',
                width: '12',
                height: '8.5',
                rx: '1',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M5.5 13.5h5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.claude.claude.heroTags.officialChannel',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 1.8l5 2v4c0 3-2.1 5.4-5 6.4-2.9-1-5-3.4-5-6.4v-4l5-2z',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M6 8l1.5 1.5L10.5 6.5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.claude.claude.heroTags.keyToConfigure',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M13 2.5l-1.3 1.3M7.6 7.9a3.6 3.6 0 11-5 5 3.6 3.6 0 015-5zm0 0l2.4-2.4m0 0l2 2 2.2-2.2-2-2',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.claude.claude.heroTags.topModels',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 1.8l1.6 4.6 4.6 1.6-4.6 1.6L8 14.2l-1.6-4.6L1.8 8l4.6-1.6z',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    features: [
      {
        title: {
          key: 'agent.claude.claude.features.install.title',
        },
        brief: {
          key: 'agent.claude.claude.features.install.brief',
        },
        description: {
          key: 'agent.claude.claude.features.install.desc',
        },
        tags: [
          {
            key: 'agent.claude.claude.featureTags.siteDownload',
          },
          {
            key: 'agent.claude.claude.featureTags.resume',
          },
          {
            key: 'agent.claude.claude.featureTags.offlinePack',
          },
          {
            key: 'agent.claude.claude.featureTags.skipIfInstalled',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 3v11m0 0l-4-4m4 4l4-4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M4 16v2.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V16',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.claude.claude.features.configure.title',
        },
        brief: {
          key: 'agent.claude.claude.features.configure.brief',
        },
        description: {
          key: 'agent.claude.claude.features.configure.desc',
        },
        tags: [
          {
            key: 'agent.claude.claude.featureTags.skKey',
          },
          {
            key: 'agent.claude.claude.featureTags.officialNames',
          },
          {
            key: 'agent.claude.claude.featureTags.writeReady',
          },
          {
            key: 'agent.claude.claude.featureTags.autoBackup',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.78 7.78 5.5 5.5 0 017.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.claude.claude.features.models.title',
        },
        brief: {
          key: 'agent.claude.claude.features.models.brief',
        },
        description: {
          key: 'agent.claude.claude.features.models.desc',
        },
        tags: [
          {
            key: 'agent.claude.claude.featureTags.noneSelected',
          },
          {
            key: 'agent.claude.claude.featureTags.selectAll',
          },
          {
            key: 'agent.claude.claude.featureTags.newestFirst',
          },
          {
            key: 'agent.claude.claude.featureTags.firstDefault',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 2.5l2.4 6.6 6.6 2.4-6.6 2.4L12 20.5l-2.4-6.6L3 11.5l6.6-2.4z',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.claude.claude.features.reconfigure.title',
        },
        brief: {
          key: 'agent.claude.claude.features.reconfigure.brief',
        },
        description: {
          key: 'agent.claude.claude.features.reconfigure.desc',
        },
        tags: [
          {
            key: 'agent.claude.claude.featureTags.rerunnable',
          },
          {
            key: 'agent.claude.claude.featureTags.configOnly',
          },
          {
            key: 'agent.claude.claude.featureTags.noRedownload',
          },
          {
            key: 'agent.claude.claude.featureTags.changeKey',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M20 12a8 8 0 11-2.3-5.6',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M20 3v5h-5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    decorations: [
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M0 70 L0 100 L30 100',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '0',
              cy: '100',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M70 0 L100 0 L100 30',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '100',
              cy: '0',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
    ],
  },
  workbuddy: {
    name: 'WorkBuddy',
    title: {
      key: 'agent.workBuddy.workBuddy.displayName',
    },
    rootClass: 'workbuddy-container',
    scope: 'data-v-7ef88f79',
    icon: '/llm-demo/source/workbuddy.svg',
    sourceUrl: 'https://ai.lk888.ai/home?menu=zhinengti&agent=workbuddy',
    softwareName: 'WorkBuddy一键安装',
    persistentPlatforms: false,
    badge: 'agent.workBuddy.workBuddy.badge',
    mode: 'agent.workBuddy.workBuddy.modeTag',
    loading: 'agent.workBuddy.workBuddy.fetchingVersion',
    unavailable: 'agent.workBuddy.workBuddy.noVersionAvailable',
    install: 'agent.workBuddy.workBuddy.installClient',
    heroTags: [
      {
        text: {
          systems: true,
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'rect',
              attrs: {
                x: '2',
                y: '3',
                width: '12',
                height: '8.5',
                rx: '1',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M5.5 13.5h5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.workBuddy.workBuddy.heroTags.officialInstaller',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 2v7m0 0L5.5 6.5M8 9l2.5-2.5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M3 10.5v2A1.5 1.5 0 004.5 14h7a1.5 1.5 0 001.5-1.5v-2',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.workBuddy.workBuddy.heroTags.keyToConfigure',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M13 2.5l-1.3 1.3M7.6 7.9a3.6 3.6 0 11-5 5 3.6 3.6 0 015-5zm0 0l2.4-2.4m0 0l2 2 2.2-2.2-2-2',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.workBuddy.workBuddy.heroTags.multiModel',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'rect',
              attrs: {
                x: '2',
                y: '2.5',
                width: '4.5',
                height: '4.5',
                rx: '1',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'rect',
              attrs: {
                x: '9.5',
                y: '2.5',
                width: '4.5',
                height: '4.5',
                rx: '1',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'rect',
              attrs: {
                x: '2',
                y: '9',
                width: '4.5',
                height: '4.5',
                rx: '1',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M10 11.2l1.4 1.4 2.6-2.8',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    features: [
      {
        title: {
          key: 'agent.workBuddy.workBuddy.features.install.title',
        },
        brief: {
          key: 'agent.workBuddy.workBuddy.features.install.brief',
        },
        description: {
          key: 'agent.workBuddy.workBuddy.features.install.desc',
        },
        tags: [
          {
            key: 'agent.workBuddy.workBuddy.featureTags.latestOfficial',
          },
          {
            key: 'agent.workBuddy.workBuddy.featureTags.silentInstall',
          },
          {
            key: 'agent.workBuddy.workBuddy.featureTags.noClicks',
          },
          {
            key: 'agent.workBuddy.workBuddy.featureTags.skipIfInstalled',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 3v11m0 0l-4-4m4 4l4-4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M4 16v2.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V16',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.workBuddy.workBuddy.features.configure.title',
        },
        brief: {
          key: 'agent.workBuddy.workBuddy.features.configure.brief',
        },
        description: {
          key: 'agent.workBuddy.workBuddy.features.configure.desc',
        },
        tags: [
          {
            key: 'agent.workBuddy.workBuddy.featureTags.skKey',
          },
          {
            key: 'agent.workBuddy.workBuddy.featureTags.mergeById',
          },
          {
            key: 'agent.workBuddy.workBuddy.featureTags.reasoningOn',
          },
          {
            key: 'agent.workBuddy.workBuddy.featureTags.autoBackup',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.78 7.78 5.5 5.5 0 017.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.workBuddy.workBuddy.features.multiSelect.title',
        },
        brief: {
          key: 'agent.workBuddy.workBuddy.features.multiSelect.brief',
        },
        description: {
          key: 'agent.workBuddy.workBuddy.features.multiSelect.desc',
        },
        tags: [
          {
            key: 'agent.workBuddy.workBuddy.featureTags.multiSelect',
          },
          {
            key: 'agent.workBuddy.workBuddy.featureTags.autoRestore',
          },
          {
            key: 'agent.workBuddy.workBuddy.featureTags.untickToRemove',
          },
          {
            key: 'agent.workBuddy.workBuddy.featureTags.manualAdd',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'rect',
              attrs: {
                x: '3',
                y: '4',
                width: '7',
                height: '7',
                rx: '1.5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
            {
              tag: 'rect',
              attrs: {
                x: '14',
                y: '4',
                width: '7',
                height: '7',
                rx: '1.5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
            {
              tag: 'rect',
              attrs: {
                x: '3',
                y: '14',
                width: '7',
                height: '7',
                rx: '1.5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M15 17.5l2 2 3.5-4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.workBuddy.workBuddy.features.models.title',
        },
        brief: {
          key: 'agent.workBuddy.workBuddy.features.models.brief',
        },
        description: {
          key: 'agent.workBuddy.workBuddy.features.models.desc',
        },
        tags: [
          {
            key: 'agent.workBuddy.workBuddy.featureTags.ttSeries',
          },
          {
            key: 'agent.workBuddy.workBuddy.featureTags.deepseek',
          },
          {
            key: 'agent.workBuddy.workBuddy.featureTags.doubao',
          },
          {
            key: 'agent.workBuddy.workBuddy.featureTags.qwen',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 2.5l2.4 6.6 6.6 2.4-6.6 2.4L12 20.5l-2.4-6.6L3 11.5l6.6-2.4z',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    decorations: [
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M0 70 L0 100 L30 100',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '0',
              cy: '100',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M70 0 L100 0 L100 30',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '100',
              cy: '0',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
    ],
  },
  zcode: {
    name: 'ZCode',
    title: {
      key: 'agent.zcode.zcode.displayName',
    },
    rootClass: 'zcode-container',
    scope: 'data-v-7f184cfe',
    icon: '/llm-demo/source/zcode.svg',
    sourceUrl: 'https://ai.lk888.ai/home?menu=zhinengti&agent=zcode',
    softwareName: 'ZCode一键配置',
    persistentPlatforms: false,
    badge: 'agent.zcode.zcode.badge',
    mode: 'agent.zcode.zcode.modeTag',
    loading: 'agent.zcode.zcode.fetchingVersion',
    unavailable: 'agent.zcode.zcode.noVersionAvailable',
    install: 'agent.zcode.zcode.installClient',
    heroTags: [
      {
        text: {
          systems: true,
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'rect',
              attrs: {
                x: '2',
                y: '3',
                width: '12',
                height: '8.5',
                rx: '1',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M5.5 13.5h5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.zcode.zcode.heroTags.officialInstaller',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 2l4.5 2v3.6c0 2.7-1.8 4.5-4.5 5.4-2.7-.9-4.5-2.7-4.5-5.4V4L8 2z',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M6.2 7.6l1.3 1.3 2.4-2.5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.zcode.zcode.heroTags.keyToConfigure',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M13 2.5l-1.3 1.3M7.6 7.9a3.6 3.6 0 11-5 5 3.6 3.6 0 015-5zm0 0l2.4-2.4m0 0l2 2 2.2-2.2-2-2',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.zcode.zcode.heroTags.formatAware',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M2.5 8h3m0 0c0-2.6 1.3-4 4-4h3m-7 4h7m-7 0c0 2.6 1.3 4 4 4h3',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    features: [
      {
        title: {
          key: 'agent.zcode.zcode.features.configure.title',
        },
        brief: {
          key: 'agent.zcode.zcode.features.configure.brief',
        },
        description: {
          key: 'agent.zcode.zcode.features.configure.desc',
        },
        tags: [
          {
            key: 'agent.zcode.zcode.featureTags.skKey',
          },
          {
            key: 'agent.zcode.zcode.featureTags.appendOnly',
          },
          {
            key: 'agent.zcode.zcode.featureTags.keepBuiltin',
          },
          {
            key: 'agent.zcode.zcode.featureTags.autoBackup',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.78 7.78 5.5 5.5 0 017.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.zcode.zcode.features.format.title',
        },
        brief: {
          key: 'agent.zcode.zcode.features.format.brief',
        },
        description: {
          key: 'agent.zcode.zcode.features.format.desc',
        },
        tags: [
          {
            key: 'agent.zcode.zcode.featureTags.chatCompletions',
          },
          {
            key: 'agent.zcode.zcode.featureTags.anthropicMessages',
          },
          {
            key: 'agent.zcode.zcode.featureTags.responses',
          },
          {
            key: 'agent.zcode.zcode.featureTags.autoGroup',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M3.5 12h4m0 0c0-4 2-6 6-6h4m-10 6h10m-10 0c0 4 2 6 6 6h4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
              },
              children: [],
            },
            {
              tag: 'circle',
              attrs: {
                cx: '19.5',
                cy: '6',
                r: '1.8',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
            {
              tag: 'circle',
              attrs: {
                cx: '19.5',
                cy: '12',
                r: '1.8',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
            {
              tag: 'circle',
              attrs: {
                cx: '19.5',
                cy: '18',
                r: '1.8',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.zcode.zcode.features.install.title',
        },
        brief: {
          key: 'agent.zcode.zcode.features.install.brief',
        },
        description: {
          key: 'agent.zcode.zcode.features.install.desc',
        },
        tags: [
          {
            key: 'agent.zcode.zcode.featureTags.officialSource',
          },
          {
            key: 'agent.zcode.zcode.featureTags.shaVerified',
          },
          {
            key: 'agent.zcode.zcode.featureTags.silentInstall',
          },
          {
            key: 'agent.zcode.zcode.featureTags.skipIfInstalled',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 3l7.5 3.2V12c0 4.5-3 7.6-7.5 9-4.5-1.4-7.5-4.5-7.5-9V6.2L12 3z',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M8.8 11.8l2.3 2.3 4.1-4.4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.zcode.zcode.features.models.title',
        },
        brief: {
          key: 'agent.zcode.zcode.features.models.brief',
        },
        description: {
          key: 'agent.zcode.zcode.features.models.desc',
        },
        tags: [
          {
            key: 'agent.zcode.zcode.featureTags.ttSeries',
          },
          {
            key: 'agent.zcode.zcode.featureTags.claude',
          },
          {
            key: 'agent.zcode.zcode.featureTags.glm',
          },
          {
            key: 'agent.zcode.zcode.featureTags.kimi',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 2.5l2.4 6.6 6.6 2.4-6.6 2.4L12 20.5l-2.4-6.6L3 11.5l6.6-2.4z',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    decorations: [
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M0 70 L0 100 L30 100',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '0',
              cy: '100',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M70 0 L100 0 L100 30',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '100',
              cy: '0',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
    ],
  },
  'deepseek-harness': {
    name: 'DeepSeekHarness',
    title: {
      key: 'agent.deepseekHarness.deepseekHarness.displayName',
    },
    rootClass: 'dsh-container',
    scope: 'data-v-de404f80',
    icon: '/llm-demo/source/dsh.svg',
    sourceUrl: 'https://ai.lk888.ai/home?menu=zhinengti&agent=deepseek-harness',
    softwareName: 'DeepSeek Harness助手',
    persistentPlatforms: true,
    badge: 'agent.deepseekHarness.deepseekHarness.badge',
    mode: 'agent.deepseekHarness.deepseekHarness.modeTag',
    loading: 'agent.deepseekHarness.deepseekHarness.fetchingVersion',
    unavailable: 'agent.deepseekHarness.deepseekHarness.noVersionAvailable',
    install: 'agent.deepseekHarness.deepseekHarness.installClient',
    heroTags: [
      {
        text: {
          systems: true,
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'rect',
              attrs: {
                x: '2',
                y: '3',
                width: '12',
                height: '8.5',
                rx: '1',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M5.5 13.5h5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.deepseekHarness.deepseekHarness.heroTags.bundledRuntime',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 2l5.5 3v6L8 14l-5.5-3V5L8 2z',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M2.5 5L8 8l5.5-3M8 8v6',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.deepseekHarness.deepseekHarness.heroTags.keyToConfigure',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M13 2.5l-1.3 1.3M7.6 7.9a3.6 3.6 0 11-5 5 3.6 3.6 0 015-5zm0 0l2.4-2.4m0 0l2 2 2.2-2.2-2-2',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.deepseekHarness.deepseekHarness.heroTags.openSource',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 2l1.6 4.4L14 8l-4.4 1.6L8 14l-1.6-4.4L2 8l4.4-1.6z',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    features: [
      {
        title: {
          key: 'agent.deepseekHarness.deepseekHarness.features.install.title',
        },
        brief: {
          key: 'agent.deepseekHarness.deepseekHarness.features.install.brief',
        },
        description: {
          key: 'agent.deepseekHarness.deepseekHarness.features.install.desc',
        },
        tags: [
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.bundledRuntime',
          },
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.noCommandLine',
          },
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.keyOnce',
          },
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.noOfficialPrompt',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 3v11m0 0l-4-4m4 4l4-4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M4 16v2.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V16',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.deepseekHarness.deepseekHarness.features.configure.title',
        },
        brief: {
          key: 'agent.deepseekHarness.deepseekHarness.features.configure.brief',
        },
        description: {
          key: 'agent.deepseekHarness.deepseekHarness.features.configure.desc',
        },
        tags: [
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.skKey',
          },
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.allModels',
          },
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.defaultFlash',
          },
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.localOnly',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.78 7.78 5.5 5.5 0 017.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.deepseekHarness.deepseekHarness.features.agent.title',
        },
        brief: {
          key: 'agent.deepseekHarness.deepseekHarness.features.agent.brief',
        },
        description: {
          key: 'agent.deepseekHarness.deepseekHarness.features.agent.desc',
        },
        tags: [
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.workspaceIo',
          },
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.runCommands',
          },
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.subagents',
          },
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.traces',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'rect',
              attrs: {
                x: '3',
                y: '4',
                width: '18',
                height: '16',
                rx: '2',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M7 9l3 3-3 3M12.5 15H17',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.deepseekHarness.deepseekHarness.features.update.title',
        },
        brief: {
          key: 'agent.deepseekHarness.deepseekHarness.features.update.brief',
        },
        description: {
          key: 'agent.deepseekHarness.deepseekHarness.features.update.desc',
        },
        tags: [
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.autoCheck',
          },
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.backgroundDownload',
          },
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.silentReplace',
          },
          {
            key: 'agent.deepseekHarness.deepseekHarness.featureTags.errorReport',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M20 12a8 8 0 01-14.9 4M4 12a8 8 0 0114.9-4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M19 4v4h-4M5 20v-4h4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    decorations: [
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M0 70 L0 100 L30 100',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '0',
              cy: '100',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M70 0 L100 0 L100 30',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '100',
              cy: '0',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
    ],
  },
  opencode: {
    name: 'OpenCode',
    title: {
      key: 'agent.openCode.openCode.displayName',
    },
    rootClass: 'opencode-container',
    scope: 'data-v-bb8da20c',
    icon: '/llm-demo/source/opencode.svg',
    sourceUrl: 'https://ai.lk888.ai/home?menu=zhinengti&agent=opencode',
    softwareName: 'OpenCode一键安装',
    persistentPlatforms: false,
    badge: 'agent.openCode.openCode.badge',
    mode: 'agent.openCode.openCode.modeTag',
    loading: 'agent.openCode.openCode.fetchingVersion',
    unavailable: 'agent.openCode.openCode.noVersionAvailable',
    install: 'agent.openCode.openCode.installClient',
    heroTags: [
      {
        text: {
          systems: true,
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'rect',
              attrs: {
                x: '2',
                y: '3',
                width: '12',
                height: '8.5',
                rx: '1',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M5.5 13.5h5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.openCode.openCode.heroTags.officialInstaller',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 2l4.5 2v3.6c0 2.7-1.8 4.5-4.5 5.4-2.7-.9-4.5-2.7-4.5-5.4V4L8 2z',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M6.2 7.6l1.3 1.3 2.4-2.5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.openCode.openCode.heroTags.keyToConfigure',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M13 2.5l-1.3 1.3M7.6 7.9a3.6 3.6 0 11-5 5 3.6 3.6 0 015-5zm0 0l2.4-2.4m0 0l2 2 2.2-2.2-2-2',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.openCode.openCode.heroTags.protocolAware',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M5.5 4.5L2.5 8l3 3.5m5-7l3 3.5-3 3.5M9.4 3.2L6.6 12.8',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    features: [
      {
        title: {
          key: 'agent.openCode.openCode.features.configure.title',
        },
        brief: {
          key: 'agent.openCode.openCode.features.configure.brief',
        },
        description: {
          key: 'agent.openCode.openCode.features.configure.desc',
        },
        tags: [
          {
            key: 'agent.openCode.openCode.featureTags.skKey',
          },
          {
            key: 'agent.openCode.openCode.featureTags.appendOnly',
          },
          {
            key: 'agent.openCode.openCode.featureTags.keepOthers',
          },
          {
            key: 'agent.openCode.openCode.featureTags.autoBackup',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.78 7.78 5.5 5.5 0 017.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.openCode.openCode.features.protocol.title',
        },
        brief: {
          key: 'agent.openCode.openCode.features.protocol.brief',
        },
        description: {
          key: 'agent.openCode.openCode.features.protocol.desc',
        },
        tags: [
          {
            key: 'agent.openCode.openCode.featureTags.protocolCheck',
          },
          {
            key: 'agent.openCode.openCode.featureTags.chatCompletions',
          },
          {
            key: 'agent.openCode.openCode.featureTags.greyOut',
          },
          {
            key: 'agent.openCode.openCode.featureTags.reasonShown',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 6.5L3 12l5 5.5m8-11L21 12l-5 5.5M14.2 4L9.8 20',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.openCode.openCode.features.install.title',
        },
        brief: {
          key: 'agent.openCode.openCode.features.install.brief',
        },
        description: {
          key: 'agent.openCode.openCode.features.install.desc',
        },
        tags: [
          {
            key: 'agent.openCode.openCode.featureTags.officialSource',
          },
          {
            key: 'agent.openCode.openCode.featureTags.shaVerified',
          },
          {
            key: 'agent.openCode.openCode.featureTags.silentInstall',
          },
          {
            key: 'agent.openCode.openCode.featureTags.optionalUpgrade',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 3l7.5 3.2V12c0 4.5-3 7.6-7.5 9-4.5-1.4-7.5-4.5-7.5-9V6.2L12 3z',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M8.8 11.8l2.3 2.3 4.1-4.4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.openCode.openCode.features.models.title',
        },
        brief: {
          key: 'agent.openCode.openCode.features.models.brief',
        },
        description: {
          key: 'agent.openCode.openCode.features.models.desc',
        },
        tags: [
          {
            key: 'agent.openCode.openCode.featureTags.ttSeries',
          },
          {
            key: 'agent.openCode.openCode.featureTags.deepseek',
          },
          {
            key: 'agent.openCode.openCode.featureTags.kimi',
          },
          {
            key: 'agent.openCode.openCode.featureTags.sameAccount',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 2.5l2.4 6.6 6.6 2.4-6.6 2.4L12 20.5l-2.4-6.6L3 11.5l6.6-2.4z',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    decorations: [
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M0 70 L0 100 L30 100',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '0',
              cy: '100',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M70 0 L100 0 L100 30',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '100',
              cy: '0',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
    ],
  },
  openclaw: {
    name: 'OpenClaw',
    title: {
      literal: 'OpenClaw',
    },
    rootClass: 'qishiye-container',
    scope: 'data-v-2dde959f',
    icon: '/llm-demo/source/longxia.svg',
    sourceUrl: 'https://ai.lk888.ai/home?menu=zhinengti&agent=openclaw',
    softwareName: 'OpenClaw',
    persistentPlatforms: false,
    badge: 'agent.openClaw.openClaw.newReleaseFreeTrial',
    mode: 'agent.openClaw.openClaw.freeDeployment',
    loading: 'sourceDesktop.loading',
    unavailable: 'sourceDesktop.unavailable',
    install: 'agent.openClaw.openClaw.deployOpenClawWithOneClick',
    heroTags: [
      {
        text: {
          key: 'agent.openClaw.openClaw.oneClickLocalDeployment',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M8 2v8m-3-3l3 3 3-3M3 12h10',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.openClaw.openClaw.fullChineseInterface',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M2 4h8M6 2v2m.7 6.3A12 12 0 014.3 6m4 6h5M7 14l3.3-6.7 3.3 6.7M8.5 3.3C7.9 7.2 5.4 10.4 2 12',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.openClaw.openClaw.TopLargeModels',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'circle',
              attrs: {
                cx: '5',
                cy: '5',
                r: '2.5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'circle',
              attrs: {
                cx: '11',
                cy: '11',
                r: '2.5',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M7 7l2 2',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-dasharray': '1.5 1.5',
              },
              children: [],
            },
          ],
        },
      },
      {
        text: {
          key: 'agent.openClaw.openClaw.freeDeployment',
        },
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 16 16',
            fill: 'none',
          },
          children: [
            {
              tag: 'circle',
              attrs: {
                cx: '8',
                cy: '8',
                r: '6',
                stroke: 'currentColor',
                'stroke-width': '1.2',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M8 5v6M6 7h4M6 9h4',
                stroke: 'currentColor',
                'stroke-width': '1.2',
                'stroke-linecap': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    features: [
      {
        title: {
          key: 'agent.openClaw.openClaw.oneClickDeploymentZeroThreshold',
        },
        brief: {
          key: 'agent.openClaw.openClaw.downloadAndUseAutomaticConfigurationNoTechnicalS',
        },
        description: {
          key: 'agent.openClaw.openClaw.afterDownloadingTheInstallationPackageClickAButt',
        },
        tags: [
          {
            systemLabels: true,
          },
          {
            key: 'agent.openClaw.openClaw.featureTags.autoConfiguration',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M13 2L3 14h9l-1 8 10-12h-9l1-8z',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.openClaw.openClaw.globalTopModelMatrix',
        },
        brief: {
          literal: 'DeepSeek · Qwen · Kimi · GLM',
        },
        description: {
          key: 'agent.openClaw.openClaw.integrateOpenAiGpt54ProAnthropicOpus46GoogleGemi',
        },
        tags: [
          {
            literal: 'DeepSeek',
          },
          {
            literal: 'Qwen',
          },
          {
            literal: 'Kimi',
          },
          {
            literal: 'GLM',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'rect',
              attrs: {
                x: '2',
                y: '2',
                width: '8',
                height: '8',
                rx: '1.5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
            {
              tag: 'rect',
              attrs: {
                x: '14',
                y: '2',
                width: '8',
                height: '8',
                rx: '1.5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
            {
              tag: 'rect',
              attrs: {
                x: '2',
                y: '14',
                width: '8',
                height: '8',
                rx: '1.5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
            {
              tag: 'rect',
              attrs: {
                x: '14',
                y: '14',
                width: '8',
                height: '8',
                rx: '1.5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
            {
              tag: 'circle',
              attrs: {
                cx: '12',
                cy: '12',
                r: '4',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-dasharray': '2 2',
              },
              children: [],
            },
            {
              tag: 'circle',
              attrs: {
                cx: '12',
                cy: '12',
                r: '1.5',
                fill: 'currentColor',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.openClaw.openClaw.fillOutThisSiteWithOneClickUseGlobalModelsFreely',
        },
        brief: {
          key: 'agent.openClaw.openClaw.fillInTheApiKeyOfThisWebsiteWithOneClickCallTheW',
        },
        description: {
          key: 'agent.openClaw.openClaw.afterTheDeploymentIsCompletedFillInTheApiKeyOfTh',
        },
        tags: [
          {
            key: 'agent.openClaw.openClaw.featureTags.oneClickFill',
          },
          {
            key: 'agent.openClaw.openClaw.featureTags.directSiteConnection',
          },
          {
            key: 'agent.openClaw.openClaw.featureTags.lowCostGlobalModels',
          },
          {
            key: 'agent.openClaw.openClaw.featureTags.fillAndUse',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1',
                stroke: 'currentColor',
                'stroke-width': '1.5',
              },
              children: [],
            },
          ],
        },
      },
      {
        title: {
          key: 'agent.openClaw.openClaw.fullChineseFreeDeployment',
        },
        brief: {
          key: 'agent.openClaw.openClaw.chineseInterfaceFreeDeploymentContinuousUpdates',
        },
        description: {
          key: 'agent.openClaw.openClaw.fromTheInterfaceToTheInteractionEverythingIsChin',
        },
        tags: [
          {
            key: 'agent.openClaw.openClaw.featureTags.fullChineseInterface',
          },
          {
            key: 'agent.openClaw.openClaw.featureTags.freeDeployment',
          },
          {
            key: 'agent.openClaw.openClaw.featureTags.continuousUpdates',
          },
          {
            key: 'agent.openClaw.openClaw.featureTags.syncLatest',
          },
        ],
        icon: {
          tag: 'svg',
          attrs: {
            viewBox: '0 0 24 24',
            fill: 'none',
          },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M12 2L2 7l10 5 10-5-10-5z',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M2 17l10 5 10-5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
            {
              tag: 'path',
              attrs: {
                d: 'M2 12l10 5 10-5',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round',
              },
              children: [],
            },
          ],
        },
      },
    ],
    decorations: [
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M0 70 L0 100 L30 100',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '0',
              cy: '100',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
      {
        tag: 'svg',
        attrs: {
          viewBox: '0 0 100 100',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M70 0 L100 0 L100 30',
              stroke: 'currentColor',
              fill: 'none',
              'stroke-width': '1',
            },
            children: [],
          },
          {
            tag: 'circle',
            attrs: {
              cx: '100',
              cy: '0',
              r: '3',
              fill: 'currentColor',
            },
            children: [],
          },
        ],
      },
    ],
  },
}

export function isSourceDesktopAgentId(id: string): boolean {
  return Object.hasOwn(SOURCE_DESKTOP_PAGES, id)
}
