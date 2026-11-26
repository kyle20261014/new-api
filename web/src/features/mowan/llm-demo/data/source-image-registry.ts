import type { SourceImageMessageKey } from '../i18n/source-image-messages'

export interface SourceImageSvgShape {
  tag: 'path' | 'rect' | 'circle' | 'polyline' | 'line' | 'polygon' | 'ellipse'
  attrs: Record<string, string>
}
export interface SourceImageField {
  key: string
  label: SourceImageMessageKey
  icon: SourceImageSvgShape[]
  placeholder?: SourceImageMessageKey
  single: boolean
  options: { value: string; label: SourceImageMessageKey }[]
  max: number
  customMax?: number
  defaults?: string[]
  locked?: string[]
  minimum?: number
  dependsOn?: { key: string; value: string }
}
export interface SourceImageDefinition {
  id: string
  variant: string
  scope: string
  backgroundScope: string
  source: string
  accent: string
  theme: Record<string, string>
  maxImages: number
  label: SourceImageMessageKey
  placeholder: SourceImageMessageKey
  title: SourceImageMessageKey
  badge: SourceImageMessageKey
  version: SourceImageMessageKey
  heading: SourceImageMessageKey
  subheading: SourceImageMessageKey
  operationIcon: SourceImageSvgShape[]
  capabilities: SourceImageMessageKey[]
  fields: SourceImageField[]
}
// The 15 starter registries keep their exact Source machine values and independent fields.
export const SOURCE_IMAGE_AGENTS: SourceImageDefinition[] = [
  {
    id: 'baozhuangs2',
    variant: 'baozhuang',
    scope: 'data-v-a0cc6a6c',
    maxImages: 9,
    accent: '132, 204, 22',
    source: 'baozhuang.js',
    backgroundScope: 'data-v-00862e97',
    theme: {
      '--s2-accent-rgb': '132, 204, 22',
      '--s2-accent': 'rgb(132, 204, 22)',
      '--s2-accent-hover': 'rgb(154, 213, 64)',
      '--s2-accent-active': 'rgb(114, 175, 19)',
      '--s2-accent-soft': 'rgba(132, 204, 22, 0.10)',
      '--s2-accent-border': 'rgba(132, 204, 22, 0.40)',
      '--s2-accent-text': 'rgb(166, 218, 87)',
      '--s2-accent-text-qian': 'rgb(82, 126, 14)',
      '--s2-on-accent': 'rgb(20, 31, 3)',
      '--s2-tone-0-rgb': '132, 204, 22',
      '--s2-tone-1-rgb': '131, 236, 21',
      '--s2-tone-2-rgb': '128, 177, 16',
      '--s2-tone-3-rgb': '117, 142, 17',
      '--qsy-zhuse-rgb': '132, 204, 22',
      '--qsy-liang-rgb': '131, 236, 21',
      '--qsy-shen-rgb': '128, 177, 16',
      '--qsy-anse-rgb': '117, 142, 17',
    },
    label: 'agent.shengTuS2.baozhuang.qiShiYe.shangPinTu',
    placeholder: 'agent.shengTuS2.baozhuang.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.baozhuang.ruKou.mingCheng',
    badge: 'agent.shengTuS2.baozhuang.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.baozhuang.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.baozhuang.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.baozhuang.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.baozhuang.qiShiYe.nengLiTiao.liJie',
      'agent.shengTuS2.baozhuang.qiShiYe.nengLiTiao.zhuiWen',
      'agent.shengTuS2.baozhuang.qiShiYe.nengLiTiao.jingXiu',
      'agent.shengTuS2.baozhuang.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        key: '包装品类',
        label: 'agent.shengTuS2.baozhuang.canShuQu.baoZhuangPinLei',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z',
            },
          },
          {
            tag: 'polyline',
            attrs: {
              points: '3.27 6.96 12 12.01 20.73 6.96',
            },
          },
          {
            tag: 'line',
            attrs: {
              x1: '12',
              y1: '22.08',
              x2: '12',
              y2: '12',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '食品零食',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.shiPinLingShi',
          },
          {
            value: '饮料酒水',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.yinLiaoJiuShui',
          },
          {
            value: '茶叶滋补',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.chaYeZiBu',
          },
          {
            value: '美妆个护',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.meiZhuangGeHu',
          },
          {
            value: '母婴儿童',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.muYingErTong',
          },
          {
            value: '日化清洁',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.riHuaQingJie',
          },
          {
            value: '3C配件',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.shuMaPeiJian',
          },
          {
            value: '宠物用品',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.chongWuYongPin',
          },
          {
            value: '农产土特产',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.nongChanTuTe',
          },
          {
            value: '文创礼品',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.wenChuangLiPin',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.baozhuang.canShuQu.pinLeiZhanWei',
      },
      {
        key: '包装载体',
        label: 'agent.shengTuS2.baozhuang.canShuQu.baoZhuangZaiTi',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z',
            },
          },
          {
            tag: 'line',
            attrs: {
              x1: '3',
              y1: '6',
              x2: '21',
              y2: '6',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M16 10a4 4 0 0 1-8 0',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '折叠彩盒',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.zheDieCaiHe',
          },
          {
            value: '天地盖礼盒',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.tianDiGaiLiHe',
          },
          {
            value: '开窗盒',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.kaiChuangHe',
          },
          {
            value: '飞机盒',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.feiJiHe',
          },
          {
            value: '手提袋',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.shouTiDai',
          },
          {
            value: '自立袋/八边封',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.ziLiDai',
          },
          {
            value: '瓶贴标签',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.pingTieBiaoQian',
          },
          {
            value: '软管',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.ruanGuan',
          },
          {
            value: '马口铁罐',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.maKouTieGuan',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.baozhuang.canShuQu.zaiTiZhanWei',
      },
      {
        key: '设计风格',
        label: 'agent.shengTuS2.baozhuang.canShuQu.sheJiFengGe',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '高级简约',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.gaoJiJianYue',
          },
          {
            value: '国潮新中式',
            label:
              'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.guoChaoXinZhongShi',
          },
          {
            value: '插画叙事',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.chaHuaXuShi',
          },
          {
            value: '复古怀旧',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.fuGuHuaiJiu',
          },
          {
            value: '货架冲击',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.huoJiaChongJi',
          },
          {
            value: '极简科技',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.jiJianKeJi',
          },
          {
            value: '日式清新',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.riShiQingXin',
          },
          {
            value: 'IP萌系',
            label: 'agent.shengTuS2.baozhuang.canShuQu.kuaiJie.ipMengXi',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.baozhuang.canShuQu.fengGeZhanWei',
      },
    ],
  },
  {
    id: 'canyins2',
    variant: 'canyin',
    scope: 'data-v-3588bb9f',
    maxImages: 9,
    accent: '234, 88, 12',
    source: 'canyin.js',
    backgroundScope: 'data-v-2ffc8f1a',
    theme: {
      '--s2-accent-rgb': '234, 88, 12',
      '--s2-accent': 'rgb(234, 88, 12)',
      '--s2-accent-hover': 'rgb(238, 118, 56)',
      '--s2-accent-active': 'rgb(201, 76, 10)',
      '--s2-accent-soft': 'rgba(234, 88, 12, 0.10)',
      '--s2-accent-border': 'rgba(234, 88, 12, 0.40)',
      '--s2-accent-text': 'rgb(240, 135, 80)',
      '--s2-accent-text-qian': 'rgb(145, 55, 7)',
      '--s2-on-accent': '#FFFFFF',
      '--s2-tone-0-rgb': '234, 88, 12',
      '--s2-tone-1-rgb': '249, 124, 28',
      '--s2-tone-2-rgb': '205, 57, 8',
      '--s2-tone-3-rgb': '169, 34, 10',
      '--qsy-zhuse-rgb': '234, 88, 12',
      '--qsy-liang-rgb': '249, 124, 28',
      '--qsy-shen-rgb': '205, 57, 8',
      '--qsy-anse-rgb': '169, 34, 10',
    },
    label: 'agent.shengTuS2.canyin.qiShiYe.suCaiTu',
    placeholder: 'agent.shengTuS2.canyin.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.canyin.ruKou.mingCheng',
    badge: 'agent.shengTuS2.canyin.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.canyin.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.canyin.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.canyin.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.canyin.qiShiYe.nengLiTiao.liJie',
      'agent.shengTuS2.canyin.qiShiYe.nengLiTiao.zhuiWen',
      'agent.shengTuS2.canyin.qiShiYe.nengLiTiao.jingXiu',
      'agent.shengTuS2.canyin.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        key: '用途渠道',
        label: 'agent.shengTuS2.canyin.canShuQu.yongTuQuDao',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M22 2L11 13',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M22 2l-7 20-4-9-9-4 20-7z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '外卖平台（美团/饿了么）',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.waiMai',
          },
          {
            value: '大众点评/地图',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.dianPing',
          },
          {
            value: '菜单/点餐牌',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.caiDan',
          },
          {
            value: '小红书',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.xiaoHongShu',
          },
          {
            value: '抖音团购',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.douYin',
          },
          {
            value: '朋友圈/社群',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.pengYouQuan',
          },
          {
            value: '公众号',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.gongZhongHao',
          },
          {
            value: '门店物料（灯箱/立牌/桌卡）',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.menDianWuLiao',
          },
          {
            value: 'Google 商家/地图',
            label: 'sourceImage.literal.Google 商家',
          },
          {
            value: 'Instagram',
            label: 'sourceImage.literal.Instagram',
          },
          {
            value: '海外外卖平台',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.haiWaiWaiMai',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.canyin.canShuQu.quDaoZhanWei',
      },
      {
        key: '餐饮品类',
        label: 'agent.shengTuS2.canyin.canShuQu.canYinPinLei',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M3 11h18a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M7 7c0-1.5 1-2 1-3M12 7c0-1.5 1-2 1-3M17 7c0-1.5 1-2 1-3',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '火锅',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.huoGuo',
          },
          {
            value: '烧烤/铁板',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.shaoKao',
          },
          {
            value: '快餐/小吃',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.kuaiCan',
          },
          {
            value: '中式正餐/地方菜',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.zhongShiZhengCan',
          },
          {
            value: '面馆/米粉',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.mianGuan',
          },
          {
            value: '西餐/牛排',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.xiCan',
          },
          {
            value: '日料/寿司',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.riLiao',
          },
          {
            value: '咖啡/茶饮',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.kaFeiChaYin',
          },
          {
            value: '烘焙/甜品',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.hongBeiTianPin',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.canyin.canShuQu.pinLeiZhanWei',
      },
      {
        key: '出图重点',
        label: 'agent.shengTuS2.canyin.canShuQu.chuTuZhongDian',
        icon: [
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '12',
              r: '9',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '12',
              r: '4.5',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '12',
              r: '1',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '菜品图',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.caiPinTu',
          },
          {
            value: '门店视觉（门头/环境）',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.menDianShiJue',
          },
          {
            value: '后厨/制作过程',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.houChuGuoQi',
          },
          {
            value: '套餐/活动海报',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.taoCanHaiBao',
          },
          {
            value: '食材摆拍',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.shiCaiBaiPai',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.canyin.canShuQu.zhongDianZhanWei',
      },
      {
        key: '画面风格',
        label: 'agent.shengTuS2.canyin.canShuQu.huaMianFengGe',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '干净商业风',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.ganJingShangYe',
          },
          {
            value: '暗调高级感',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.anDiaoGaoJi',
          },
          {
            value: '烟火市井气',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.yanHuoShiJing',
          },
          {
            value: 'ins清新俯拍',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.insQingXin',
          },
          {
            value: '国潮新中式',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.guoChaoZhongShi',
          },
          {
            value: '日式侘寂',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.riShiChaJi',
          },
          {
            value: '复古港风',
            label: 'agent.shengTuS2.canyin.canShuQu.kuaiJie.fuGuGangFeng',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.canyin.canShuQu.fengGeZhanWei',
      },
    ],
  },
  {
    id: 'chongwus2',
    variant: 'chongwu',
    scope: 'data-v-86bc9ebb',
    maxImages: 9,
    accent: '22, 163, 74',
    source: 'chongwu.js',
    backgroundScope: 'data-v-42ac075c',
    theme: {
      '--s2-accent-rgb': '22, 163, 74',
      '--s2-accent': 'rgb(22, 163, 74)',
      '--s2-accent-hover': 'rgb(64, 180, 107)',
      '--s2-accent-active': 'rgb(19, 140, 64)',
      '--s2-accent-soft': 'rgba(22, 163, 74, 0.10)',
      '--s2-accent-border': 'rgba(22, 163, 74, 0.40)',
      '--s2-accent-text': 'rgb(87, 189, 125)',
      '--s2-accent-text-qian': 'rgb(14, 101, 46)',
      '--s2-on-accent': '#FFFFFF',
      '--s2-tone-0-rgb': '22, 163, 74',
      '--s2-tone-1-rgb': '21, 195, 101',
      '--s2-tone-2-rgb': '16, 136, 49',
      '--s2-tone-3-rgb': '15, 103, 30',
      '--qsy-zhuse-rgb': '22, 163, 74',
      '--qsy-liang-rgb': '21, 195, 101',
      '--qsy-shen-rgb': '16, 136, 49',
      '--qsy-anse-rgb': '15, 103, 30',
    },
    label: 'agent.shengTuS2.chongwu.qiShiYe.chongWuZhaoPian',
    placeholder: 'agent.shengTuS2.chongwu.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.chongwu.ruKou.mingCheng',
    badge: 'agent.shengTuS2.chongwu.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.chongwu.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.chongwu.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.chongwu.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.chongwu.qiShiYe.nengLiTiao.suoLian',
      'agent.shengTuS2.chongwu.qiShiYe.nengLiTiao.zhenShi',
      'agent.shengTuS2.chongwu.qiShiYe.nengLiTiao.duoJi',
      'agent.shengTuS2.chongwu.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        key: '拍摄风格',
        label: 'agent.shengTuS2.chongwu.canShuQu.paiSheFengGe',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '棚拍质感',
            label: 'agent.shengTuS2.chongwu.canShuQu.kuaiJie.pengPaiZhiGan',
          },
          {
            value: '生活日常',
            label: 'agent.shengTuS2.chongwu.canShuQu.kuaiJie.shengHuoRiChang',
          },
          {
            value: '户外自然',
            label: 'agent.shengTuS2.chongwu.canShuQu.kuaiJie.huWaiZiRan',
          },
          {
            value: '逆光氛围',
            label: 'agent.shengTuS2.chongwu.canShuQu.kuaiJie.niGuangFenWei',
          },
          {
            value: '胶片复古',
            label: 'agent.shengTuS2.chongwu.canShuQu.kuaiJie.jiaoPianFuGu',
          },
          {
            value: '节日主题',
            label: 'agent.shengTuS2.chongwu.canShuQu.kuaiJie.jieRiZhuTi',
          },
          {
            value: '职业扮演',
            label: 'agent.shengTuS2.chongwu.canShuQu.kuaiJie.zhiYeBanYan',
          },
          {
            value: '古典油画',
            label: 'agent.shengTuS2.chongwu.canShuQu.kuaiJie.guDianYouHua',
          },
          {
            value: '水彩插画',
            label: 'agent.shengTuS2.chongwu.canShuQu.kuaiJie.shuiCaiChaHua',
          },
          {
            value: '雪景冬日',
            label: 'agent.shengTuS2.chongwu.canShuQu.kuaiJie.xueJingDongRi',
          },
          {
            value: '生日纪念',
            label: 'agent.shengTuS2.chongwu.canShuQu.kuaiJie.shengRiJiNian',
          },
          {
            value: '年味喜庆',
            label: 'agent.shengTuS2.chongwu.canShuQu.kuaiJie.nianWeiXiQing',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.chongwu.canShuQu.fengGeZhanWei',
      },
      {
        key: '用途场景',
        label: 'agent.shengTuS2.chongwu.canShuQu.yongTuChangJing',
        icon: [
          {
            tag: 'rect',
            attrs: {
              x: '3',
              y: '3',
              width: '18',
              height: '18',
              rx: '2',
              ry: '2',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '8.5',
              cy: '8.5',
              r: '1.5',
            },
          },
          {
            tag: 'polyline',
            attrs: {
              points: '21 15 16 10 5 21',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '社交头像',
            label: 'agent.shengTuS2.chongwu.canShuQu.yongTu.sheJiaoTouXiang',
          },
          {
            value: '手机壁纸',
            label: 'agent.shengTuS2.chongwu.canShuQu.yongTu.shouJiBiZhi',
          },
          {
            value: '朋友圈晒图',
            label: 'agent.shengTuS2.chongwu.canShuQu.yongTu.pengYouQuan',
          },
          {
            value: '纪念册',
            label: 'agent.shengTuS2.chongwu.canShuQu.yongTu.jiNianCe',
          },
          {
            value: '挂画装饰',
            label: 'agent.shengTuS2.chongwu.canShuQu.yongTu.guaHuaZhuangShi',
          },
          {
            value: '表情包素材',
            label: 'agent.shengTuS2.chongwu.canShuQu.yongTu.biaoQingBao',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.chongwu.canShuQu.yongTuZhanWei',
      },
    ],
  },
  {
    id: 'dianshangs2',
    variant: 'dianshang',
    scope: 'data-v-28e84f8b',
    maxImages: 9,
    accent: '245, 158, 11',
    source: 'dianshang.js',
    backgroundScope: 'data-v-b8e89c86',
    theme: {
      '--s2-accent-rgb': '245, 158, 11',
      '--s2-accent': 'rgb(245, 158, 11)',
      '--s2-accent-hover': 'rgb(247, 175, 55)',
      '--s2-accent-active': 'rgb(211, 136, 9)',
      '--s2-accent-soft': 'rgba(245, 158, 11, 0.10)',
      '--s2-accent-border': 'rgba(245, 158, 11, 0.40)',
      '--s2-accent-text': 'rgb(248, 185, 79)',
      '--s2-accent-text-qian': 'rgb(152, 98, 7)',
      '--s2-on-accent': 'rgb(37, 24, 2)',
      '--s2-tone-0-rgb': '245, 158, 11',
      '--s2-tone-1-rgb': '251, 191, 36',
      '--s2-tone-2-rgb': '217, 119, 6',
      '--s2-tone-3-rgb': '180, 83, 9',
      '--qsy-zhuse-rgb': '245, 158, 11',
      '--qsy-liang-rgb': '251, 191, 36',
      '--qsy-shen-rgb': '217, 119, 6',
      '--qsy-anse-rgb': '180, 83, 9',
    },
    label: 'agent.shengTuS2.dianshang.qiShiYe.shangPinTu',
    placeholder: 'agent.shengTuS2.dianshang.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.dianshang.qiShiYe.heroBiaoTi',
    badge: 'agent.shengTuS2.dianshang.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.dianshang.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.dianshang.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.dianshang.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.dianshang.qiShiYe.nengLiTiao.liJie',
      'agent.shengTuS2.dianshang.qiShiYe.nengLiTiao.zhuiWen',
      'agent.shengTuS2.dianshang.qiShiYe.nengLiTiao.jingXiu',
      'agent.shengTuS2.dianshang.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        key: '销售平台',
        label: 'agent.shengTuS2.dianshang.canShuQu.muBiaoPingTai',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '抖音',
            label: 'agent.shengTuS2.pingTai.douYin',
          },
          {
            value: '快手',
            label: 'agent.shengTuS2.pingTai.kuaiShou',
          },
          {
            value: '拼多多',
            label: 'agent.shengTuS2.pingTai.pinDuoDuo',
          },
          {
            value: '淘宝天猫',
            label: 'agent.shengTuS2.pingTai.taoBaoTianMao',
          },
          {
            value: '京东',
            label: 'agent.shengTuS2.pingTai.jingDong',
          },
          {
            value: '小红书',
            label: 'agent.shengTuS2.pingTai.xiaoHongShu',
          },
          {
            value: '微信小店',
            label: 'agent.shengTuS2.pingTai.weiXinXiaoDian',
          },
          {
            value: 'TikTok',
            label: 'agent.shengTuS2.pingTai.tikTok',
          },
          {
            value: '亚马逊',
            label: 'agent.shengTuS2.pingTai.yaMaXun',
          },
          {
            value: 'Shopee',
            label: 'agent.shengTuS2.pingTai.shopee',
          },
          {
            value: 'Lazada',
            label: 'agent.shengTuS2.pingTai.lazada',
          },
          {
            value: '速卖通',
            label: 'agent.shengTuS2.pingTai.suMaiTong',
          },
          {
            value: 'Temu',
            label: 'agent.shengTuS2.pingTai.temu',
          },
          {
            value: '独立站',
            label: 'agent.shengTuS2.pingTai.duLiZhan',
          },
        ],
        max: 99,
        placeholder: 'sourceImage.customPlatform',
        customMax: 30,
      },
      {
        key: '交付内容',
        label: 'agent.shengTuS2.dianshang.canShuQu.jiaoFuNeiRong',
        icon: [
          {
            tag: 'rect',
            attrs: {
              x: '3',
              y: '3',
              width: '18',
              height: '18',
              rx: '2',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '8.5',
              cy: '8.5',
              r: '1.5',
              fill: 'currentColor',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M21 15l-5-5L5 21',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '图片',
            label: 'agent.shengTuS2.dianshang.canShuQu.tuPianBiaoTi',
          },
          {
            value: '文案',
            label: 'agent.shengTuS2.dianshang.canShuQu.wenAnBiaoTi',
          },
          {
            value: 'Word文档',
            label: 'agent.shengTuS2.dianshang.canShuQu.wordBiaoTi',
          },
        ],
        max: 99,
        defaults: ['图片', '文案'],
        locked: ['图片'],
      },
      {
        key: '风格倾向',
        label: 'agent.shengTuS2.dianshang.canShuQu.fengGeQingXiang',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '简约清新',
            label: 'agent.shengTuS2.dianshang.canShuQu.kuaiJie.jianYueQingXin',
          },
          {
            value: '高级质感',
            label: 'agent.shengTuS2.dianshang.canShuQu.kuaiJie.gaoJiZhiGan',
          },
          {
            value: '活力促销',
            label: 'agent.shengTuS2.dianshang.canShuQu.kuaiJie.huoLiCuXiao',
          },
          {
            value: '国潮风',
            label: 'agent.shengTuS2.dianshang.canShuQu.kuaiJie.guoChaoFeng',
          },
          {
            value: 'ins风',
            label: 'agent.shengTuS2.dianshang.canShuQu.kuaiJie.insFeng',
          },
          {
            value: '日系简约',
            label: 'agent.shengTuS2.dianshang.canShuQu.kuaiJie.riXiJianYue',
          },
          {
            value: '复古怀旧',
            label: 'agent.shengTuS2.dianshang.canShuQu.kuaiJie.fuGuHuaiJiu',
          },
          {
            value: '科技感',
            label: 'agent.shengTuS2.dianshang.canShuQu.kuaiJie.keJiGan',
          },
          {
            value: '可爱萌系',
            label: 'agent.shengTuS2.dianshang.canShuQu.kuaiJie.keAiMengXi',
          },
          {
            value: '轻奢格调',
            label: 'agent.shengTuS2.dianshang.canShuQu.kuaiJie.qingSheGeDiao',
          },
          {
            value: '自然有机',
            label: 'agent.shengTuS2.dianshang.canShuQu.kuaiJie.ziRanYouJi',
          },
          {
            value: '暗调氛围',
            label: 'agent.shengTuS2.dianshang.canShuQu.kuaiJie.anDiaoFenWei',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.dianshang.canShuQu.fengGeZhanWei',
      },
    ],
  },
  {
    id: 'gongzhonghaos2',
    variant: 'gongzhonghao',
    scope: 'data-v-5093bc98',
    maxImages: 9,
    accent: '7, 193, 96',
    source: 'gongzhonghao.js',
    backgroundScope: 'data-v-69b7ca0b',
    theme: {
      '--s2-accent-rgb': '7, 193, 96',
      '--s2-accent': 'rgb(7, 193, 96)',
      '--s2-accent-hover': 'rgb(52, 204, 125)',
      '--s2-accent-active': 'rgb(6, 166, 83)',
      '--s2-accent-soft': 'rgba(7, 193, 96, 0.10)',
      '--s2-accent-border': 'rgba(7, 193, 96, 0.40)',
      '--s2-accent-text': 'rgb(76, 210, 141)',
      '--s2-accent-text-qian': 'rgb(4, 120, 60)',
      '--s2-on-accent': '#FFFFFF',
      '--s2-tone-0-rgb': '7, 193, 96',
      '--s2-tone-1-rgb': '3, 228, 132',
      '--s2-tone-2-rgb': '4, 163, 65',
      '--s2-tone-3-rgb': '6, 127, 40',
      '--qsy-zhuse-rgb': '7, 193, 96',
      '--qsy-liang-rgb': '3, 228, 132',
      '--qsy-shen-rgb': '4, 163, 65',
      '--qsy-anse-rgb': '6, 127, 40',
    },
    label: 'agent.shengTuS2.gongzhonghao.qiShiYe.shangPinTu',
    placeholder: 'agent.shengTuS2.gongzhonghao.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.gongzhonghao.ruKou.mingCheng',
    badge: 'agent.shengTuS2.gongzhonghao.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.gongzhonghao.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.gongzhonghao.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.gongzhonghao.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.gongzhonghao.qiShiYe.nengLiTiao.xuanTi',
      'agent.shengTuS2.gongzhonghao.qiShiYe.nengLiTiao.tuWen',
      'agent.shengTuS2.gongzhonghao.qiShiYe.nengLiTiao.yuLan',
      'agent.shengTuS2.gongzhonghao.qiShiYe.nengLiTiao.xuGeng',
    ],
    fields: [
      {
        key: '账号领域',
        label: 'agent.shengTuS2.gongzhonghao.canShuQu.zhangHaoLingYu',
        icon: [
          {
            tag: 'rect',
            attrs: {
              x: '3',
              y: '3',
              width: '7',
              height: '7',
              rx: '1.5',
            },
          },
          {
            tag: 'rect',
            attrs: {
              x: '14',
              y: '3',
              width: '7',
              height: '7',
              rx: '1.5',
            },
          },
          {
            tag: 'rect',
            attrs: {
              x: '3',
              y: '14',
              width: '7',
              height: '7',
              rx: '1.5',
            },
          },
          {
            tag: 'rect',
            attrs: {
              x: '14',
              y: '14',
              width: '7',
              height: '7',
              rx: '1.5',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '科技数码',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.keJi',
          },
          {
            value: '职场成长',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.zhiChang',
          },
          {
            value: '教育培训',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.jiaoYu',
          },
          {
            value: '母婴亲子',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.muYing',
          },
          {
            value: '财经商业',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.caiJing',
          },
          {
            value: '健康生活',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.jianKang',
          },
          {
            value: '情感文化',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.qingGan',
          },
          {
            value: '企业官微',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.qiYe',
          },
          {
            value: '餐饮零售',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.canYin',
          },
          {
            value: '文旅出行',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.wenLv',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.gongzhonghao.canShuQu.lingYuZhanWei',
      },
      {
        key: '目标读者',
        label: 'agent.shengTuS2.gongzhonghao.canShuQu.muBiaoDuZhe',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '9',
              cy: '7',
              r: '4',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '行业从业者',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.congYeZhe',
          },
          {
            value: '企业决策者',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.jueCeZhe',
          },
          {
            value: '职场新人',
            label:
              'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.zhiChangXinRen',
          },
          {
            value: '学生',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.xueSheng',
          },
          {
            value: '宝妈家长',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.jiaZhang',
          },
          {
            value: '泛兴趣读者',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.fanXingQu',
          },
          {
            value: '老客户与会员',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.laoKeHu',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.gongzhonghao.canShuQu.duZheZhanWei',
      },
      {
        key: '文章体裁',
        label: 'agent.shengTuS2.gongzhonghao.canShuQu.wenZhangTiCai',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M14 2v6h6M8 13h8M8 17h5',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '干货教程',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.ganHuo',
          },
          {
            value: '观点评论',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.guanDian',
          },
          {
            value: '故事叙述',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.guShi',
          },
          {
            value: '清单盘点',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.qingDan',
          },
          {
            value: '深度分析',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.shenDu',
          },
          {
            value: '热点解读',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.reDian',
          },
          {
            value: '品牌软文',
            label: 'agent.shengTuS2.gongzhonghao.canShuQu.kuaiJie.ruanWen',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.gongzhonghao.canShuQu.tiCaiZhanWei',
      },
    ],
  },
  {
    id: 'haibaos2',
    variant: 'haibao',
    scope: 'data-v-bb4a4370',
    maxImages: 9,
    accent: '139, 92, 246',
    source: 'haibao.js',
    backgroundScope: 'data-v-98ffff83',
    theme: {
      '--s2-accent-rgb': '139, 92, 246',
      '--s2-accent': 'rgb(139, 92, 246)',
      '--s2-accent-hover': 'rgb(160, 121, 248)',
      '--s2-accent-active': 'rgb(120, 79, 212)',
      '--s2-accent-soft': 'rgba(139, 92, 246, 0.10)',
      '--s2-accent-border': 'rgba(139, 92, 246, 0.40)',
      '--s2-accent-text': 'rgb(171, 138, 249)',
      '--s2-accent-text-qian': 'rgb(86, 57, 153)',
      '--s2-on-accent': '#FFFFFF',
      '--s2-tone-0-rgb': '139, 92, 246',
      '--s2-tone-1-rgb': '171, 118, 251',
      '--s2-tone-2-rgb': '98, 58, 247',
      '--s2-tone-3-rgb': '54, 30, 241',
      '--qsy-zhuse-rgb': '139, 92, 246',
      '--qsy-liang-rgb': '171, 118, 251',
      '--qsy-shen-rgb': '98, 58, 247',
      '--qsy-anse-rgb': '54, 30, 241',
    },
    label: 'agent.shengTuS2.haibao.qiShiYe.shangPinTu',
    placeholder: 'agent.shengTuS2.haibao.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.haibao.ruKou.mingCheng',
    badge: 'agent.shengTuS2.haibao.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.haibao.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.haibao.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.haibao.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.haibao.qiShiYe.nengLiTiao.liJie',
      'agent.shengTuS2.haibao.qiShiYe.nengLiTiao.zhuiWen',
      'agent.shengTuS2.haibao.qiShiYe.nengLiTiao.jingXiu',
      'agent.shengTuS2.haibao.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        key: '投放渠道',
        label: 'agent.shengTuS2.haibao.canShuQu.touFangQuDao',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M22 2L11 13',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M22 2l-7 20-4-9-9-4 20-7z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '小红书',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.xiaoHongShu',
          },
          {
            value: '朋友圈',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.pengYouQuan',
          },
          {
            value: '抖音/视频号',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.douYin',
          },
          {
            value: '公众号',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.gongZhongHao',
          },
          {
            value: '电商主图',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.dianShangZhuTu',
          },
          {
            value: '电商详情页',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.dianShangXiangQing',
          },
          {
            value: 'Instagram',
            label: 'sourceImage.literal.Instagram',
          },
          {
            value: 'Facebook',
            label: 'sourceImage.literal.Facebook',
          },
          {
            value: 'TikTok',
            label: 'sourceImage.literal.TikTok',
          },
          {
            value: '亚马逊主图',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.yaMaXunZhuTu',
          },
          {
            value: '线下物料',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.xianXiaWuLiao',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.haibao.canShuQu.quDaoZhanWei',
      },
      {
        key: '活动类型',
        label: 'agent.shengTuS2.haibao.canShuQu.huoDongLeiXing',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '7',
              cy: '7',
              r: '1.2',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '促销打折',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.cuXiaoDaZhe',
          },
          {
            value: '新品上市',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.xinPinShangShi',
          },
          {
            value: '节日营销',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.jieRiYingXiao',
          },
          {
            value: '开业/周年庆',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.kaiYeZhouNian',
          },
          {
            value: '招聘/招生',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.zhaoPinZhaoSheng',
          },
          {
            value: '品牌宣传',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.pinPaiXuanChuan',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.haibao.canShuQu.huoDongZhanWei',
      },
      {
        key: '海报风格',
        label: 'agent.shengTuS2.haibao.canShuQu.haiBaoFengGe',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '大促热闹',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.daCuReNao',
          },
          {
            value: '高级简约',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.gaoJiJianYue',
          },
          {
            value: '国潮新中式',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.guoChaoXinZhongShi',
          },
          {
            value: '酸性潮流',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.suanXingChaoLiu',
          },
          {
            value: '手绘插画',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.shouHuiChaHua',
          },
          {
            value: 'ins风清新',
            label: 'agent.shengTuS2.haibao.canShuQu.kuaiJie.insFengQingXin',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.haibao.canShuQu.fengGeZhanWei',
      },
    ],
  },
  {
    id: 'huibens2',
    variant: 'huiben',
    scope: 'data-v-2ac7ba8f',
    maxImages: 9,
    accent: '56, 189, 248',
    source: 'huiben.js',
    backgroundScope: 'data-v-682a27ab',
    theme: {
      '--s2-accent-rgb': '56, 189, 248',
      '--s2-accent': 'rgb(56, 189, 248)',
      '--s2-accent-hover': 'rgb(92, 201, 249)',
      '--s2-accent-active': 'rgb(48, 163, 213)',
      '--s2-accent-soft': 'rgba(56, 189, 248, 0.10)',
      '--s2-accent-border': 'rgba(56, 189, 248, 0.40)',
      '--s2-accent-text': 'rgb(112, 207, 250)',
      '--s2-accent-text-qian': 'rgb(35, 117, 154)',
      '--s2-on-accent': 'rgb(8, 28, 37)',
      '--s2-tone-0-rgb': '56, 189, 248',
      '--s2-tone-1-rgb': '82, 185, 253',
      '--s2-tone-2-rgb': '21, 201, 250',
      '--s2-tone-3-rgb': '10, 203, 227',
      '--qsy-zhuse-rgb': '56, 189, 248',
      '--qsy-liang-rgb': '82, 185, 253',
      '--qsy-shen-rgb': '21, 201, 250',
      '--qsy-anse-rgb': '10, 203, 227',
    },
    label: 'agent.shengTuS2.huiben.qiShiYe.shangPinTu',
    placeholder: 'agent.shengTuS2.huiben.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.huiben.ruKou.mingCheng',
    badge: 'agent.shengTuS2.huiben.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.huiben.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.huiben.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.huiben.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.huiben.qiShiYe.nengLiTiao.xuanTi',
      'agent.shengTuS2.huiben.qiShiYe.nengLiTiao.tuWen',
      'agent.shengTuS2.huiben.qiShiYe.nengLiTiao.yuLan',
      'agent.shengTuS2.huiben.qiShiYe.nengLiTiao.xuGeng',
    ],
    fields: [
      {
        key: '读者年龄段',
        label: 'agent.shengTuS2.huiben.canShuQu.duZheNianLing',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M3 3v18h18',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M7 14l4-4 4 3 5-6',
            },
          },
        ],
        single: true,
        options: [
          {
            value: '0-3岁',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.l0_3',
          },
          {
            value: '3-4岁',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.l3_4',
          },
          {
            value: '4-5岁',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.l4_5',
          },
          {
            value: '5-6岁',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.l5_6',
          },
          {
            value: '6-8岁',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.l6_8',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.huiben.canShuQu.nianLingZhanWei',
      },
      {
        key: '绘本类型',
        label: 'agent.shengTuS2.huiben.canShuQu.huiBenLeiXing',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '9',
              cy: '7',
              r: '4',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '睡前故事',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.shuiQian',
          },
          {
            value: '情绪安抚',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.qingXu',
          },
          {
            value: '习惯养成',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.xiGuan',
          },
          {
            value: '认知科普',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.renZhi',
          },
          {
            value: '冒险成长',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.maoXian',
          },
          {
            value: '亲情陪伴',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.qinQing',
          },
          {
            value: '安全教育',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.anQuan',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.huiben.canShuQu.leiXingZhanWei',
      },
      {
        key: '画风倾向',
        label: 'agent.shengTuS2.huiben.canShuQu.huaFengQingXiang',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '水彩柔和',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.shuiCai',
          },
          {
            value: '厚涂立体',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.houTu',
          },
          {
            value: '扁平简约',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.bianPing',
          },
          {
            value: '手绘蜡笔',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.laBi',
          },
          {
            value: '拼贴纸艺',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.pinTie',
          },
          {
            value: '三维立体',
            label: 'agent.shengTuS2.huiben.canShuQu.kuaiJie.sanWei',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.huiben.canShuQu.huaFengZhanWei',
      },
    ],
  },
  {
    id: 'hunshas2',
    variant: 'hunsha',
    scope: 'data-v-ca1b0878',
    maxImages: 9,
    accent: '219, 39, 119',
    source: 'hunsha.js',
    backgroundScope: 'data-v-d136b04f',
    theme: {
      '--s2-accent-rgb': '219, 39, 119',
      '--s2-accent': 'rgb(219, 39, 119)',
      '--s2-accent-hover': 'rgb(225, 78, 143)',
      '--s2-accent-active': 'rgb(188, 34, 102)',
      '--s2-accent-soft': 'rgba(219, 39, 119, 0.10)',
      '--s2-accent-border': 'rgba(219, 39, 119, 0.40)',
      '--s2-accent-text': 'rgb(229, 99, 157)',
      '--s2-accent-text-qian': 'rgb(136, 24, 74)',
      '--s2-on-accent': '#FFFFFF',
      '--s2-tone-0-rgb': '219, 39, 119',
      '--s2-tone-1-rgb': '228, 61, 120',
      '--s2-tone-2-rgb': '196, 29, 119',
      '--s2-tone-3-rgb': '162, 29, 114',
      '--qsy-zhuse-rgb': '219, 39, 119',
      '--qsy-liang-rgb': '228, 61, 120',
      '--qsy-shen-rgb': '196, 29, 119',
      '--qsy-anse-rgb': '162, 29, 114',
    },
    label: 'agent.shengTuS2.hunsha.qiShiYe.suCaiTuPian',
    placeholder: 'agent.shengTuS2.hunsha.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.hunsha.ruKou.mingCheng',
    badge: 'agent.shengTuS2.hunsha.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.hunsha.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.hunsha.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.hunsha.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.hunsha.qiShiYe.nengLiTiao.daPian',
      'agent.shengTuS2.hunsha.qiShiYe.nengLiTiao.xinRen',
      'agent.shengTuS2.hunsha.qiShiYe.nengLiTiao.wuLiao',
      'agent.shengTuS2.hunsha.qiShiYe.nengLiTiao.baoZhen',
    ],
    fields: [
      {
        key: '婚纱风格',
        label: 'agent.shengTuS2.hunsha.canShuQu.hunShaFengGe',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 3l1.8 3.6L12 9l-1.8-2.4L12 3z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M9 9l-4 11h14L15 9',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M9 9h6',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '韩式简约',
            label: 'agent.shengTuS2.hunsha.canShuQu.fengGe.hanShiJianYue',
          },
          {
            value: '法式复古',
            label: 'agent.shengTuS2.hunsha.canShuQu.fengGe.faShiFuGu',
          },
          {
            value: '中式秀禾',
            label: 'agent.shengTuS2.hunsha.canShuQu.fengGe.zhongShiXiuHe',
          },
          {
            value: '森系户外',
            label: 'agent.shengTuS2.hunsha.canShuQu.fengGe.senXiHuWai',
          },
          {
            value: '城市夜景',
            label: 'agent.shengTuS2.hunsha.canShuQu.fengGe.chengShiYeJing',
          },
          {
            value: '复古港风',
            label: 'agent.shengTuS2.hunsha.canShuQu.fengGe.fuGuGangFeng',
          },
          {
            value: '轻奢油画',
            label: 'agent.shengTuS2.hunsha.canShuQu.fengGe.qingTouShaLong',
          },
          {
            value: '教堂庄重',
            label: 'agent.shengTuS2.hunsha.canShuQu.fengGe.jiaoTangZhuangZhong',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.hunsha.canShuQu.fengGeZhanWei',
      },
      {
        key: '场地类型',
        label: 'agent.shengTuS2.hunsha.canShuQu.changDiLeiXing',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M3 21h18',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M5 21V7l7-4 7 4v14',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M9 21v-6h6v6',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '影棚内景',
            label: 'agent.shengTuS2.hunsha.canShuQu.changDi.yingPengNeiJing',
          },
          {
            value: '海边沙滩',
            label: 'agent.shengTuS2.hunsha.canShuQu.changDi.haiBianShaTan',
          },
          {
            value: '森林草坪',
            label: 'agent.shengTuS2.hunsha.canShuQu.changDi.senLinCaoPing',
          },
          {
            value: '教堂礼堂',
            label: 'agent.shengTuS2.hunsha.canShuQu.changDi.jiaoTangLiTang',
          },
          {
            value: '城市街景',
            label: 'agent.shengTuS2.hunsha.canShuQu.changDi.chengShiJieJing',
          },
          {
            value: '中式园林',
            label: 'agent.shengTuS2.hunsha.canShuQu.changDi.zhongShiYuanLin',
          },
          {
            value: '星空夜景',
            label: 'agent.shengTuS2.hunsha.canShuQu.changDi.xingKongYeJing',
          },
          {
            value: '民宿庭院',
            label: 'agent.shengTuS2.hunsha.canShuQu.changDi.minSuTingYuan',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.hunsha.canShuQu.changDiZhanWei',
      },
      {
        key: '附加物料',
        label: 'agent.shengTuS2.hunsha.canShuQu.fuJiaWuLiao',
        icon: [
          {
            tag: 'rect',
            attrs: {
              x: '3',
              y: '3',
              width: '7',
              height: '9',
              rx: '1',
            },
          },
          {
            tag: 'rect',
            attrs: {
              x: '14',
              y: '3',
              width: '7',
              height: '5',
              rx: '1',
            },
          },
          {
            tag: 'rect',
            attrs: {
              x: '14',
              y: '12',
              width: '7',
              height: '9',
              rx: '1',
            },
          },
          {
            tag: 'rect',
            attrs: {
              x: '3',
              y: '16',
              width: '7',
              height: '5',
              rx: '1',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '迎宾牌',
            label: 'agent.shengTuS2.hunsha.canShuQu.wuLiao.yingBinPai',
          },
          {
            value: '婚礼海报',
            label: 'agent.shengTuS2.hunsha.canShuQu.wuLiao.hunLiHaiBao',
          },
          {
            value: '请柬视觉',
            label: 'agent.shengTuS2.hunsha.canShuQu.wuLiao.qingJianShiJue',
          },
          {
            value: '朋友圈官宣图',
            label: 'agent.shengTuS2.hunsha.canShuQu.wuLiao.guanXuanTu',
          },
          {
            value: '答谢卡',
            label: 'agent.shengTuS2.hunsha.canShuQu.wuLiao.ganXieKa',
          },
          {
            value: '舞台背景板',
            label: 'agent.shengTuS2.hunsha.canShuQu.wuLiao.hunLiBeiJingBan',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.hunsha.canShuQu.wuLiaoZhanWei',
      },
    ],
  },
  {
    id: 'jiaopeis2',
    variant: 'jiaopei',
    scope: 'data-v-31d97705',
    maxImages: 9,
    accent: '79, 70, 229',
    source: 'jiaopei.js',
    backgroundScope: 'data-v-f65d4856',
    theme: {
      '--s2-accent-rgb': '79, 70, 229',
      '--s2-accent': 'rgb(79, 70, 229)',
      '--s2-accent-hover': 'rgb(111, 103, 234)',
      '--s2-accent-active': 'rgb(68, 60, 197)',
      '--s2-accent-soft': 'rgba(79, 70, 229, 0.10)',
      '--s2-accent-border': 'rgba(79, 70, 229, 0.40)',
      '--s2-accent-text': 'rgb(128, 122, 236)',
      '--s2-accent-text-qian': 'rgb(49, 43, 142)',
      '--s2-on-accent': '#FFFFFF',
      '--s2-tone-0-rgb': '79, 70, 229',
      '--s2-tone-1-rgb': '115, 93, 237',
      '--s2-tone-2-rgb': '38, 45, 228',
      '--s2-tone-3-rgb': '31, 54, 201',
      '--qsy-zhuse-rgb': '79, 70, 229',
      '--qsy-liang-rgb': '115, 93, 237',
      '--qsy-shen-rgb': '38, 45, 228',
      '--qsy-anse-rgb': '31, 54, 201',
    },
    label: 'agent.shengTuS2.jiaopei.qiShiYe.suCaiTuPian',
    placeholder: 'agent.shengTuS2.jiaopei.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.jiaopei.ruKou.mingCheng',
    badge: 'agent.shengTuS2.jiaopei.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.jiaopei.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.jiaopei.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.jiaopei.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.jiaopei.qiShiYe.nengLiTiao.fengMian',
      'agent.shengTuS2.jiaopei.qiShiYe.nengLiTiao.zhiShiKa',
      'agent.shengTuS2.jiaopei.qiShiYe.nengLiTiao.haiBao',
      'agent.shengTuS2.jiaopei.qiShiYe.nengLiTiao.baoZhen',
    ],
    fields: [
      {
        key: '课程领域',
        label: 'agent.shengTuS2.jiaopei.canShuQu.keChengLingYu',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M22 10L12 4 2 10l10 6 10-6z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M6 12.5V17c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5',
            },
          },
        ],
        single: true,
        options: [
          {
            value: '职场技能',
            label: 'agent.shengTuS2.jiaopei.canShuQu.lingYu.zhiChangJiNeng',
          },
          {
            value: '考试考证',
            label: 'agent.shengTuS2.jiaopei.canShuQu.lingYu.kaoShiKaoZheng',
          },
          {
            value: '副业变现',
            label: 'agent.shengTuS2.jiaopei.canShuQu.lingYu.fuYeBianXian',
          },
          {
            value: '少儿素质',
            label: 'agent.shengTuS2.jiaopei.canShuQu.lingYu.shaoErSuZhi',
          },
          {
            value: '情感成长',
            label: 'agent.shengTuS2.jiaopei.canShuQu.lingYu.qingGanChengZhang',
          },
          {
            value: '理财投资',
            label: 'agent.shengTuS2.jiaopei.canShuQu.lingYu.liCaiTouZi',
          },
          {
            value: '健康养生',
            label: 'agent.shengTuS2.jiaopei.canShuQu.lingYu.jianKangYangSheng',
          },
          {
            value: '艺术兴趣',
            label: 'agent.shengTuS2.jiaopei.canShuQu.lingYu.yiShuXingQu',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.jiaopei.canShuQu.lingYuZhanWei',
      },
      {
        key: '目标受众',
        label: 'agent.shengTuS2.jiaopei.canShuQu.muBiaoShouZhong',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '9',
              cy: '7',
              r: '4',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
            },
          },
        ],
        single: true,
        options: [
          {
            value: '职场人',
            label: 'agent.shengTuS2.jiaopei.canShuQu.shouZhong.zhiChangRen',
          },
          {
            value: '宝妈家长',
            label: 'agent.shengTuS2.jiaopei.canShuQu.shouZhong.baoMaJiaZhang',
          },
          {
            value: '大学生',
            label: 'agent.shengTuS2.jiaopei.canShuQu.shouZhong.daXueSheng',
          },
          {
            value: '创业者',
            label: 'agent.shengTuS2.jiaopei.canShuQu.shouZhong.chuangYeZhe',
          },
          {
            value: '中老年人',
            label: 'agent.shengTuS2.jiaopei.canShuQu.shouZhong.zhongLaoNian',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.jiaopei.canShuQu.shouZhongZhanWei',
      },
      {
        key: '投放平台',
        label: 'agent.shengTuS2.jiaopei.canShuQu.touFangPingTai',
        icon: [
          {
            tag: 'rect',
            attrs: {
              x: '2',
              y: '3',
              width: '20',
              height: '14',
              rx: '2',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M8 21h8M12 17v4',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '朋友圈',
            label: 'agent.shengTuS2.jiaopei.canShuQu.pingTai.pengYouQuan',
          },
          {
            value: '小鹅通',
            label: 'agent.shengTuS2.jiaopei.canShuQu.pingTai.xiaoETong',
          },
          {
            value: '公众号',
            label: 'agent.shengTuS2.jiaopei.canShuQu.pingTai.gongZhongHao',
          },
          {
            value: '视频号',
            label: 'agent.shengTuS2.jiaopei.canShuQu.pingTai.shiPinHao',
          },
          {
            value: '小红书',
            label: 'agent.shengTuS2.jiaopei.canShuQu.pingTai.xiaoHongShu',
          },
          {
            value: '抖音',
            label: 'agent.shengTuS2.jiaopei.canShuQu.pingTai.douYin',
          },
          {
            value: '千聊',
            label: 'agent.shengTuS2.jiaopei.canShuQu.pingTai.qianLiao',
          },
          {
            value: '线下物料',
            label: 'agent.shengTuS2.jiaopei.canShuQu.pingTai.xianXiaWuLiao',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.jiaopei.canShuQu.pingTaiZhanWei',
      },
      {
        key: '物料类型',
        label: 'agent.shengTuS2.jiaopei.canShuQu.wuLiaoLeiXing',
        icon: [
          {
            tag: 'rect',
            attrs: {
              x: '3',
              y: '3',
              width: '7',
              height: '9',
              rx: '1',
            },
          },
          {
            tag: 'rect',
            attrs: {
              x: '14',
              y: '3',
              width: '7',
              height: '5',
              rx: '1',
            },
          },
          {
            tag: 'rect',
            attrs: {
              x: '14',
              y: '12',
              width: '7',
              height: '9',
              rx: '1',
            },
          },
          {
            tag: 'rect',
            attrs: {
              x: '3',
              y: '16',
              width: '7',
              height: '5',
              rx: '1',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '课程封面',
            label: 'agent.shengTuS2.jiaopei.canShuQu.wuLiao.keChengFengMian',
          },
          {
            value: '知识卡片',
            label: 'agent.shengTuS2.jiaopei.canShuQu.wuLiao.zhiShiKaPian',
          },
          {
            value: '招生海报',
            label: 'agent.shengTuS2.jiaopei.canShuQu.wuLiao.zhaoShengHaiBao',
          },
          {
            value: '开课倒计时',
            label: 'agent.shengTuS2.jiaopei.canShuQu.wuLiao.kaiKeDaoJiShi',
          },
          {
            value: '讲师形象照',
            label: 'agent.shengTuS2.jiaopei.canShuQu.wuLiao.jiangShiXingXiang',
          },
          {
            value: '详情页长图',
            label: 'agent.shengTuS2.jiaopei.canShuQu.wuLiao.xiangQingYeChangTu',
          },
          {
            value: '金句卡',
            label: 'agent.shengTuS2.jiaopei.canShuQu.wuLiao.jinJuKa',
          },
          {
            value: '直播预告',
            label: 'agent.shengTuS2.jiaopei.canShuQu.wuLiao.zhiBoYuGao',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.jiaopei.canShuQu.wuLiaoZhanWei',
      },
    ],
  },
  {
    id: 'jiazhuangs2',
    variant: 'jiazhuang',
    scope: 'data-v-0c10616e',
    maxImages: 9,
    accent: '124, 160, 90',
    source: 'jiazhuang.js',
    backgroundScope: 'data-v-ba13698c',
    theme: {
      '--s2-accent-rgb': '124, 160, 90',
      '--s2-accent': 'rgb(124, 160, 90)',
      '--s2-accent-hover': 'rgb(148, 177, 120)',
      '--s2-accent-active': 'rgb(107, 138, 77)',
      '--s2-accent-soft': 'rgba(124, 160, 90, 0.10)',
      '--s2-accent-border': 'rgba(124, 160, 90, 0.40)',
      '--s2-accent-text': 'rgb(161, 187, 136)',
      '--s2-accent-text-qian': 'rgb(77, 99, 56)',
      '--s2-on-accent': '#FFFFFF',
      '--s2-tone-0-rgb': '124, 160, 90',
      '--s2-tone-1-rgb': '133, 177, 104',
      '--s2-tone-2-rgb': '114, 142, 75',
      '--s2-tone-3-rgb': '100, 116, 67',
      '--qsy-zhuse-rgb': '124, 160, 90',
      '--qsy-liang-rgb': '133, 177, 104',
      '--qsy-shen-rgb': '114, 142, 75',
      '--qsy-anse-rgb': '100, 116, 67',
    },
    label: 'agent.shengTuS2.jiazhuang.qiShiYe.fangWuZhaoPian',
    placeholder: 'agent.shengTuS2.jiazhuang.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.jiazhuang.ruKou.mingCheng',
    badge: 'agent.shengTuS2.jiazhuang.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.jiazhuang.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.jiazhuang.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.jiazhuang.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.jiazhuang.qiShiYe.nengLiTiao.suoLian',
      'agent.shengTuS2.jiazhuang.qiShiYe.nengLiTiao.zhenShi',
      'agent.shengTuS2.jiazhuang.qiShiYe.nengLiTiao.duoJi',
      'agent.shengTuS2.jiazhuang.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        key: '空间类型',
        label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJianLeiXing',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M3 10.5L12 3l9 7.5',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M5 9.5V21h14V9.5',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M10 21v-6h4v6',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '全屋',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJian.quanWu',
          },
          {
            value: '客厅',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJian.keTing',
          },
          {
            value: '餐厅',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJian.canTing',
          },
          {
            value: '厨房',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJian.chuFang',
          },
          {
            value: '主卧',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJian.zhuWo',
          },
          {
            value: '次卧',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJian.ciWo',
          },
          {
            value: '儿童房',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJian.erTongFang',
          },
          {
            value: '卫生间',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJian.weiShengJian',
          },
          {
            value: '书房',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJian.shuFang',
          },
          {
            value: '阳台',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJian.yangTai',
          },
          {
            value: '玄关',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJian.xuanGuan',
          },
          {
            value: '衣帽间',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kongJian.yiMaoJian',
          },
        ],
        max: 12,
        placeholder: 'agent.shengTuS2.jiazhuang.canShuQu.kongJianZhanWei',
      },
      {
        key: '房屋现状',
        label: 'agent.shengTuS2.jiazhuang.canShuQu.fangWuXianZhuang',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M4 21V8l8-5 8 5v13',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M4 13h16M12 3v18',
            },
          },
        ],
        single: true,
        options: [
          {
            value: '毛坯房（还没装）',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.xianZhuang.maoPi',
          },
          {
            value: '老房翻新（要拆改）',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.xianZhuang.laoFang',
          },
          {
            value: '精装房只换软装',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.xianZhuang.ruanZhuang',
          },
          {
            value: '局部改造（只改一个空间）',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.xianZhuang.juBu',
          },
          {
            value: '空房出租/出售包装',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.xianZhuang.kongFang',
          },
          {
            value: '还没买房（只看效果）',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.xianZhuang.weiMaiFang',
          },
        ],
        max: 99,
      },
      {
        key: '装修风格',
        label: 'agent.shengTuS2.jiazhuang.canShuQu.zhuangXiuFengGe',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '现代简约',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.xianDaiJianYue',
          },
          {
            value: '奶油风',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.naiYouFeng',
          },
          {
            value: '原木日式',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.yuanMuRiXi',
          },
          {
            value: '新中式',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.xinZhongShi',
          },
          {
            value: '法式复古',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.faShiFuGu',
          },
          {
            value: '中古风',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.zhongGuFeng',
          },
          {
            value: '北欧极简',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.beiOuJiJian',
          },
          {
            value: '轻奢现代',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.qingSheXianDai',
          },
          {
            value: '意式极简',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.yiShiJiJian',
          },
          {
            value: '侘寂风',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.chaJiFeng',
          },
          {
            value: '工业风',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.gongYeFeng',
          },
          {
            value: '美式田园',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.meiShiTianYuan',
          },
          {
            value: '地中海',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.diZhongHai',
          },
          {
            value: '奶咖治愈',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.naiKaZhiYu',
          },
          {
            value: '暗黑系',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.anHeiXi',
          },
          {
            value: '法式奶油',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.faShiNaiYou',
          },
          {
            value: '现代中式',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.xianDaiZhongShi',
          },
          {
            value: '纯粹白色系',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.chunBaiXi',
          },
          {
            value: '森系自然',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.senXiZiRan',
          },
          {
            value: '亲子温馨',
            label: 'agent.shengTuS2.jiazhuang.canShuQu.kuaiJie.qinZiWenXin',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.jiazhuang.canShuQu.fengGeZhanWei',
      },
    ],
  },
  {
    id: 'pinpais2',
    variant: 'pinpai',
    scope: 'data-v-469c5fa9',
    maxImages: 9,
    accent: '37, 99, 235',
    source: 'pinpai.js',
    backgroundScope: 'data-v-b998395c',
    theme: {
      '--s2-accent-rgb': '37, 99, 235',
      '--s2-accent': 'rgb(37, 99, 235)',
      '--s2-accent-hover': 'rgb(76, 127, 239)',
      '--s2-accent-active': 'rgb(32, 85, 202)',
      '--s2-accent-soft': 'rgba(37, 99, 235, 0.10)',
      '--s2-accent-border': 'rgba(37, 99, 235, 0.40)',
      '--s2-accent-text': 'rgb(98, 143, 241)',
      '--s2-accent-text-qian': 'rgb(23, 61, 146)',
      '--s2-on-accent': '#FFFFFF',
      '--s2-tone-0-rgb': '37, 99, 235',
      '--s2-tone-1-rgb': '61, 101, 242',
      '--s2-tone-2-rgb': '17, 100, 222',
      '--s2-tone-3-rgb': '19, 104, 186',
      '--qsy-zhuse-rgb': '37, 99, 235',
      '--qsy-liang-rgb': '61, 101, 242',
      '--qsy-shen-rgb': '17, 100, 222',
      '--qsy-anse-rgb': '19, 104, 186',
    },
    label: 'agent.shengTuS2.pinpai.qiShiYe.shangPinTu',
    placeholder: 'agent.shengTuS2.pinpai.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.pinpai.ruKou.mingCheng',
    badge: 'agent.shengTuS2.pinpai.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.pinpai.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.pinpai.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.pinpai.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.pinpai.qiShiYe.nengLiTiao.liJie',
      'agent.shengTuS2.pinpai.qiShiYe.nengLiTiao.zhuiWen',
      'agent.shengTuS2.pinpai.qiShiYe.nengLiTiao.jingXiu',
      'agent.shengTuS2.pinpai.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        key: '所属行业',
        label: 'agent.shengTuS2.pinpai.canShuQu.suoShuHangYe',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M3 9l1.5-5h15L21 9',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M4 9h16v11H4z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '餐饮/咖啡/烘焙',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.canYinKaFei',
          },
          {
            value: '服装/鞋包/饰品',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.fuZhuangPeiShi',
          },
          {
            value: '美妆/个护',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.meiZhuangGeHu',
          },
          {
            value: '科技/互联网',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.keJiHuLianWang',
          },
          {
            value: '教育/培训',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.jiaoYuPeiXun',
          },
          {
            value: '医疗/健康',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.yiLiaoJianKang',
          },
          {
            value: '宠物/亲子',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.chongWuQinZi',
          },
          {
            value: '农产品/食品',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.nongChanShiPin',
          },
          {
            value: '商务/咨询/金融',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.shangWuZiXun',
          },
          {
            value: '健身/运动',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.jianShenYunDong',
          },
          {
            value: '个人品牌/工作室',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.geRenGongZuoShi',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.pinpai.canShuQu.hangYeZhanWei',
      },
      {
        key: '标志类型偏好',
        label: 'agent.shengTuS2.pinpai.canShuQu.biaoZhiLeiXing',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l8.66 5v10L12 22l-8.66-5V7z',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '12',
              r: '3.2',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '图文组合标（图形+品牌名）',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.tuWenZuHe',
          },
          {
            value: '纯图形标（无文字）',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.chunTuXing',
          },
          {
            value: '字标（品牌名做设计）',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.ziBiao',
          },
          {
            value: '字母组合标（首字母）',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.ziMuZuHe',
          },
          {
            value: '徽章型（圆框/盾形）',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.huiZhangXing',
          },
          {
            value: '吉祥物IP型',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.jiXiangWu',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.pinpai.canShuQu.biaoZhiZhanWei',
      },
      {
        key: '品牌风格',
        label: 'agent.shengTuS2.pinpai.canShuQu.pinPaiFengGe',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '极简现代',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.jiJianXianDai',
          },
          {
            value: '国潮新中式',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.guoChaoXinZhongShi',
          },
          {
            value: '复古经典',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.fuGuJingDian',
          },
          {
            value: '科技未来',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.keJiWeiLai',
          },
          {
            value: '亲和手绘',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.qinHeShouHui',
          },
          {
            value: '轻奢高级',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.qingSheGaoJi',
          },
          {
            value: '活力年轻',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.huoLiNianQing',
          },
          {
            value: '自然有机',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.ziRanYouJi',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.pinpai.canShuQu.fengGeZhanWei',
      },
      {
        key: '要做的VI应用物料',
        label: 'agent.shengTuS2.pinpai.canShuQu.yingYongWuLiao',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l9 5-9 5-9-5 9-5z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M3 12l9 5 9-5',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M3 17l9 5 9-5',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '标志规范板与色卡',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.biaoZhiGuiFanBan',
          },
          {
            value: '名片/信纸/工牌',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.banGongSanJianTao',
          },
          {
            value: '包装盒袋/纸杯/贴纸',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.baoZhuangWuLiao',
          },
          {
            value: '手提袋/帆布袋',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.shouTiDai',
          },
          {
            value: '门头招牌/形象墙',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.menTouDaoShi',
          },
          {
            value: '工服/围裙/周边',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.gongFuZhouBian',
          },
          {
            value: '社媒头像/封面',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.sheMeiShuZi',
          },
          {
            value: 'VI全景拼贴板',
            label: 'agent.shengTuS2.pinpai.canShuQu.kuaiJie.quanJingPinTieBan',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.pinpai.canShuQu.wuLiaoZhanWei',
      },
    ],
  },
  {
    id: 'shiyijians2',
    variant: 'shiyijian',
    scope: 'data-v-3fea4a61',
    maxImages: 9,
    accent: '244, 63, 94',
    source: 'shiyijian.js',
    backgroundScope: 'data-v-4a9e7f0d',
    theme: {
      '--s2-accent-rgb': '244, 63, 94',
      '--s2-accent': 'rgb(244, 63, 94)',
      '--s2-accent-hover': 'rgb(246, 98, 123)',
      '--s2-accent-active': 'rgb(210, 54, 81)',
      '--s2-accent-soft': 'rgba(244, 63, 94, 0.10)',
      '--s2-accent-border': 'rgba(244, 63, 94, 0.40)',
      '--s2-accent-text': 'rgb(247, 117, 139)',
      '--s2-accent-text-qian': 'rgb(151, 39, 58)',
      '--s2-on-accent': '#FFFFFF',
      '--s2-tone-0-rgb': '244, 63, 94',
      '--s2-tone-1-rgb': '249, 89, 101',
      '--s2-tone-2-rgb': '245, 29, 86',
      '--s2-tone-3-rgb': '225, 15, 92',
      '--qsy-zhuse-rgb': '244, 63, 94',
      '--qsy-liang-rgb': '249, 89, 101',
      '--qsy-shen-rgb': '245, 29, 86',
      '--qsy-anse-rgb': '225, 15, 92',
    },
    label: 'agent.shengTuS2.shiyijian.qiShiYe.shangPinTu',
    placeholder: 'agent.shengTuS2.shiyijian.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.shiyijian.ruKou.mingCheng',
    badge: 'agent.shengTuS2.shiyijian.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.shiyijian.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.shiyijian.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.shiyijian.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.shiyijian.qiShiYe.nengLiTiao.liJie',
      'agent.shengTuS2.shiyijian.qiShiYe.nengLiTiao.zhuiWen',
      'agent.shengTuS2.shiyijian.qiShiYe.nengLiTiao.jingXiu',
      'agent.shengTuS2.shiyijian.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        key: '场景偏好',
        label: 'agent.shengTuS2.shiyijian.canShuQu.changJingPianHao',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '10',
              r: '3',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '对镜自拍',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.duiJingZiPai',
          },
          {
            value: '街拍',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.jiePai',
          },
          {
            value: '咖啡馆',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.kaFeiGuan',
          },
          {
            value: '居家',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.juJia',
          },
          {
            value: '纯色棚拍',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.chunSePengPai',
          },
          {
            value: '户外自然',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.huWaiZiRan',
          },
          {
            value: '极简背景',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.jiJianBeiJing',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.shiyijian.canShuQu.changJingZhanWei',
      },
      {
        key: '风格倾向',
        label: 'agent.shengTuS2.shiyijian.canShuQu.fengGeQingXiang',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '日系清新',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.riXiQingXin',
          },
          {
            value: '欧美高街',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.ouMeiGaoJie',
          },
          {
            value: '韩系极简',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.hanXiJiJian',
          },
          {
            value: '复古港风',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.fuGuGangFeng',
          },
          {
            value: '运动活力',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.yunDongHuoLi',
          },
          {
            value: '优雅通勤',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.youYaTongQin',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.shiyijian.canShuQu.fengGeZhanWei',
      },
      {
        key: '拍摄偏好',
        label: 'agent.shengTuS2.shiyijian.canShuQu.paiShePianHao',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '13',
              r: '4',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '全身',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.quanShen',
          },
          {
            value: '半身',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.banShen',
          },
          {
            value: '细节特写',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.xiJieTeXie',
          },
          {
            value: '混合多角度',
            label: 'agent.shengTuS2.shiyijian.canShuQu.kuaiJie.hunHeDuoJiaoDu',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.shiyijian.canShuQu.paiSheZhanWei',
      },
    ],
  },
  {
    id: 'wannengs2',
    variant: 'wanneng',
    scope: 'data-v-f389b0cb',
    maxImages: 9,
    accent: '148, 163, 184',
    source: 'wanneng.js',
    backgroundScope: 'data-v-3583d903',
    theme: {
      '--s2-accent-rgb': '148, 163, 184',
      '--s2-accent': 'rgb(148, 163, 184)',
      '--s2-accent-hover': 'rgb(167, 180, 197)',
      '--s2-accent-active': 'rgb(127, 140, 158)',
      '--s2-accent-soft': 'rgba(148, 163, 184, 0.10)',
      '--s2-accent-border': 'rgba(148, 163, 184, 0.40)',
      '--s2-accent-text': 'rgb(178, 189, 204)',
      '--s2-accent-text-qian': 'rgb(92, 101, 114)',
      '--s2-on-accent': 'rgb(22, 24, 28)',
      '--s2-tone-0-rgb': '148, 163, 184',
      '--s2-tone-1-rgb': '163, 175, 200',
      '--s2-tone-2-rgb': '126, 150, 173',
      '--s2-tone-3-rgb': '110, 138, 155',
      '--qsy-zhuse-rgb': '148, 163, 184',
      '--qsy-liang-rgb': '163, 175, 200',
      '--qsy-shen-rgb': '126, 150, 173',
      '--qsy-anse-rgb': '110, 138, 155',
    },
    label: 'agent.shengTuS2.wanneng.qiShiYe.canKaoTuPian',
    placeholder: 'agent.shengTuS2.wanneng.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.wanneng.ruKou.mingCheng',
    badge: 'agent.shengTuS2.wanneng.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.wanneng.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.wanneng.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.wanneng.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.wanneng.qiShiYe.nengLiTiao.quanSuo',
      'agent.shengTuS2.wanneng.qiShiYe.nengLiTiao.zhenShi',
      'agent.shengTuS2.wanneng.qiShiYe.nengLiTiao.duoJi',
      'agent.shengTuS2.wanneng.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        key: '画面用途',
        label: 'agent.shengTuS2.wanneng.canShuQu.huaMianYongTu',
        icon: [
          {
            tag: 'rect',
            attrs: {
              x: '3',
              y: '3',
              width: '18',
              height: '18',
              rx: '2',
              ry: '2',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '8.5',
              cy: '8.5',
              r: '1.5',
            },
          },
          {
            tag: 'polyline',
            attrs: {
              points: '21 15 16 10 5 21',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '社交头像',
            label: 'agent.shengTuS2.wanneng.canShuQu.yongTu.sheJiaoTouXiang',
          },
          {
            value: '手机壁纸',
            label: 'agent.shengTuS2.wanneng.canShuQu.yongTu.shouJiBiZhi',
          },
          {
            value: '电商配图',
            label: 'agent.shengTuS2.wanneng.canShuQu.yongTu.dianShangPeiTu',
          },
          {
            value: '海报印刷',
            label: 'agent.shengTuS2.wanneng.canShuQu.yongTu.haiBaoYinShua',
          },
          {
            value: '文章配图',
            label: 'agent.shengTuS2.wanneng.canShuQu.yongTu.wenZhangPeiTu',
          },
          {
            value: 'PPT配图',
            label: 'agent.shengTuS2.wanneng.canShuQu.yongTu.pptPeiTu',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.wanneng.canShuQu.yongTuZhanWei',
      },
      {
        key: '画面风格',
        label: 'agent.shengTuS2.wanneng.canShuQu.huaMianFengGe',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '写实摄影',
            label: 'agent.shengTuS2.wanneng.canShuQu.fengGe.xieShiSheYing',
          },
          {
            value: '插画',
            label: 'agent.shengTuS2.wanneng.canShuQu.fengGe.chaHua',
          },
          {
            value: '3D渲染',
            label: 'agent.shengTuS2.wanneng.canShuQu.fengGe.sanDRenDer',
          },
          {
            value: '平面设计',
            label: 'agent.shengTuS2.wanneng.canShuQu.fengGe.pingMianSheJi',
          },
          {
            value: '国风',
            label: 'agent.shengTuS2.wanneng.canShuQu.fengGe.guoFeng',
          },
          {
            value: '极简',
            label: 'agent.shengTuS2.wanneng.canShuQu.fengGe.jiJian',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.wanneng.canShuQu.fengGeZhanWei',
      },
    ],
  },
  {
    id: 'xiaohongshus2',
    variant: 'xiaohongshu',
    scope: 'data-v-f240ca2a',
    maxImages: 9,
    accent: '255, 39, 65',
    source: 'xiaohongshu.js',
    backgroundScope: 'data-v-73f7b62c',
    theme: {
      '--s2-accent-rgb': '255, 39, 65',
      '--s2-accent': 'rgb(255, 39, 65)',
      '--s2-accent-hover': 'rgb(255, 78, 99)',
      '--s2-accent-active': 'rgb(219, 34, 56)',
      '--s2-accent-soft': 'rgba(255, 39, 65, 0.10)',
      '--s2-accent-border': 'rgba(255, 39, 65, 0.40)',
      '--s2-accent-text': 'rgb(255, 99, 118)',
      '--s2-accent-text-qian': 'rgb(158, 24, 40)',
      '--s2-on-accent': '#FFFFFF',
      '--s2-tone-0-rgb': '255, 39, 65',
      '--s2-tone-1-rgb': '255, 70, 75',
      '--s2-tone-2-rgb': '255, 6, 59',
      '--s2-tone-3-rgb': '225, 2, 72',
      '--qsy-zhuse-rgb': '255, 39, 65',
      '--qsy-liang-rgb': '255, 70, 75',
      '--qsy-shen-rgb': '255, 6, 59',
      '--qsy-anse-rgb': '225, 2, 72',
    },
    label: 'agent.shengTuS2.xiaohongshu.qiShiYe.shangPinTu',
    placeholder: 'agent.shengTuS2.xiaohongshu.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.xiaohongshu.ruKou.mingCheng',
    badge: 'agent.shengTuS2.xiaohongshu.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.xiaohongshu.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.xiaohongshu.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.xiaohongshu.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.xiaohongshu.qiShiYe.nengLiTiao.xuanTi',
      'agent.shengTuS2.xiaohongshu.qiShiYe.nengLiTiao.tuWen',
      'agent.shengTuS2.xiaohongshu.qiShiYe.nengLiTiao.yuLan',
      'agent.shengTuS2.xiaohongshu.qiShiYe.nengLiTiao.xuGeng',
    ],
    fields: [
      {
        key: '账号赛道',
        label: 'agent.shengTuS2.xiaohongshu.canShuQu.zhangHaoSaiDao',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M3 3v18h18',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M7 14l4-4 4 3 5-6',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '穿搭',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.chuanDa',
          },
          {
            value: '美妆护肤',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.meiZhuang',
          },
          {
            value: '美食探店',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.meiShi',
          },
          {
            value: '家居好物',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.jiaJu',
          },
          {
            value: '母婴育儿',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.muYing',
          },
          {
            value: '数码测评',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.shuMa',
          },
          {
            value: '旅行',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.lvXing',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.xiaohongshu.canShuQu.saiDaoZhanWei',
      },
      {
        key: '目标人群',
        label: 'agent.shengTuS2.xiaohongshu.canShuQu.muBiaoRenQun',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '9',
              cy: '7',
              r: '4',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '学生党',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.xueShengDang',
          },
          {
            value: '上班族',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.shangBanZu',
          },
          {
            value: '宝妈',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.baoMa',
          },
          {
            value: '精致女生',
            label:
              'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.jingZhiNvSheng',
          },
          {
            value: '健身人群',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.jianShen',
          },
          {
            value: '新手小白',
            label:
              'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.xinShouXiaoBai',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.xiaohongshu.canShuQu.renQunZhanWei',
      },
      {
        key: '笔记风格',
        label: 'agent.shengTuS2.xiaohongshu.canShuQu.biJiFengGe',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '干货测评',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.ganHuoCePing',
          },
          {
            value: '氛围感大片',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.fenWeiGan',
          },
          {
            value: '真实生活流',
            label:
              'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.zhenShiShengHuo',
          },
          {
            value: '治愈清新',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.zhiYuQingXin',
          },
          {
            value: '高级简约',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.gaoJiJianYue',
          },
          {
            value: '活泼元气',
            label: 'agent.shengTuS2.xiaohongshu.canShuQu.kuaiJie.huoPoYuanQi',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.xiaohongshu.canShuQu.fengGeZhanWei',
      },
    ],
  },
  {
    id: 'xiezhens2',
    variant: 'xiezhen',
    scope: 'data-v-96180ba6',
    maxImages: 9,
    accent: '20, 184, 166',
    source: 'xiezhen.js',
    backgroundScope: 'data-v-fee551d0',
    theme: {
      '--s2-accent-rgb': '20, 184, 166',
      '--s2-accent': 'rgb(20, 184, 166)',
      '--s2-accent-hover': 'rgb(62, 197, 182)',
      '--s2-accent-active': 'rgb(17, 158, 143)',
      '--s2-accent-soft': 'rgba(20, 184, 166, 0.10)',
      '--s2-accent-border': 'rgba(20, 184, 166, 0.40)',
      '--s2-accent-text': 'rgb(86, 204, 191)',
      '--s2-accent-text-qian': 'rgb(12, 114, 103)',
      '--s2-on-accent': '#FFFFFF',
      '--s2-tone-0-rgb': '20, 184, 166',
      '--s2-tone-1-rgb': '18, 217, 214',
      '--s2-tone-2-rgb': '15, 156, 128',
      '--s2-tone-3-rgb': '15, 122, 90',
      '--qsy-zhuse-rgb': '20, 184, 166',
      '--qsy-liang-rgb': '18, 217, 214',
      '--qsy-shen-rgb': '15, 156, 128',
      '--qsy-anse-rgb': '15, 122, 90',
    },
    label: 'agent.shengTuS2.xiezhen.qiShiYe.benRenZhaoPian',
    placeholder: 'agent.shengTuS2.xiezhen.qiShiYe.shuRuZhanWei',
    title: 'agent.shengTuS2.xiezhen.ruKou.mingCheng',
    badge: 'agent.shengTuS2.xiezhen.qiShiYe.badgeWenAn',
    version: 'agent.shengTuS2.xiezhen.qiShiYe.banBenJiaoBiao',
    heading: 'agent.shengTuS2.xiezhen.qiShiYe.caoZuoQu.biaoTi',
    subheading: 'agent.shengTuS2.xiezhen.qiShiYe.caoZuoQu.fuBiaoTi',
    operationIcon: [
      {
        tag: 'path',
        attrs: {
          d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
        },
      },
    ],
    capabilities: [
      'agent.shengTuS2.xiezhen.qiShiYe.nengLiTiao.suoLian',
      'agent.shengTuS2.xiezhen.qiShiYe.nengLiTiao.zhenShi',
      'agent.shengTuS2.xiezhen.qiShiYe.nengLiTiao.duoJi',
      'agent.shengTuS2.xiezhen.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        key: '写真类型',
        label: 'agent.shengTuS2.xiezhen.canShuQu.xieZhenLeiXing',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '13',
              r: '4',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '写真',
            label: 'agent.shengTuS2.xiezhen.canShuQu.leiXing.xieZhen',
          },
          {
            value: '职业照',
            label: 'agent.shengTuS2.xiezhen.canShuQu.leiXing.zhiYeZhao',
          },
          {
            value: '证件照',
            label: 'agent.shengTuS2.xiezhen.canShuQu.leiXing.zhengJianZhao',
          },
        ],
        max: 99,
        defaults: ['写真'],
        minimum: 1,
      },
      {
        key: '证件照底色',
        label: 'agent.shengTuS2.xiezhen.canShuQu.zhengJianDiSe',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z',
            },
          },
        ],
        single: true,
        options: [
          {
            value: '白底',
            label: 'agent.shengTuS2.xiezhen.canShuQu.diSe.bai',
          },
          {
            value: '蓝底',
            label: 'agent.shengTuS2.xiezhen.canShuQu.diSe.lan',
          },
          {
            value: '红底',
            label: 'agent.shengTuS2.xiezhen.canShuQu.diSe.hong',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.xiezhen.canShuQu.diSeZhanWei',
        dependsOn: {
          key: '写真类型',
          value: '证件照',
        },
      },
      {
        key: '风格倾向',
        label: 'agent.shengTuS2.xiezhen.canShuQu.fengGeQingXiang',
        icon: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
        single: false,
        options: [
          {
            value: '影棚质感',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.yingPengZhiGan',
          },
          {
            value: '杂志大片',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.zaZhiDaPian',
          },
          {
            value: '黑白艺术',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.heiBaiYiShu',
          },
          {
            value: '韩系简约',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.hanXiJianYue',
          },
          {
            value: '日系清新',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.riXiQingXin',
          },
          {
            value: '港风胶片',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.gangFengJiaoPian',
          },
          {
            value: '法式复古',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.faShiFuGu',
          },
          {
            value: '美式复古',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.meiShiFuGu',
          },
          {
            value: '国风古装',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.guoFengGuZhuang',
          },
          {
            value: '旗袍风情',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.qiPaoFengQing',
          },
          {
            value: '新中式',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.xinZhongShi',
          },
          {
            value: '森系文艺',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.senXiWenYi',
          },
          {
            value: '咖啡馆日常',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.kaFeiGuanRiChang',
          },
          {
            value: '都市夜景',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.duShiYeJing',
          },
          {
            value: '海边度假',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.haiBianDuJia',
          },
          {
            value: '校园青春',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.xiaoYuanQingChun',
          },
          {
            value: '轻奢名媛',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.qingSheMingYuan',
          },
          {
            value: '甜美少女',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.tianMeiShaoNv',
          },
          {
            value: '酷飒街头',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.kuSaJieTou',
          },
          {
            value: '运动活力',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.yunDongHuoLi',
          },
          {
            value: '赛博霓虹',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.saiBoNiHong',
          },
          {
            value: '暗调情绪',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.anDiaoQingXu',
          },
          {
            value: '户外自然',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.huWaiZiRan',
          },
          {
            value: '婚纱浪漫',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.hunShaLangMan',
          },
          {
            value: '雪景冬日',
            label: 'agent.shengTuS2.xiezhen.canShuQu.kuaiJie.xueJingDongRi',
          },
        ],
        max: 99,
        placeholder: 'agent.shengTuS2.xiezhen.canShuQu.fengGeZhanWei',
      },
    ],
  },
]

export function isSourceImageAgentId(id: string): boolean {
  return SOURCE_IMAGE_AGENTS.some((agent) => agent.id === id)
}
