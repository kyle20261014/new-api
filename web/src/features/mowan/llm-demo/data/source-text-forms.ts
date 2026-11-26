import type { SourceTextMessageKey } from '../i18n/source-text-messages'

export interface SourceTextOption {
  value: string
  label: SourceTextMessageKey
  hint?: SourceTextMessageKey
  phrase?: SourceTextMessageKey
}
export interface SourceTextField {
  id: string
  label: SourceTextMessageKey
  options: SourceTextOption[]
  multiple: boolean
  placeholder?: SourceTextMessageKey
}
export interface SourceTextIcon {
  attrs: Record<string, string>
  children: { tag: string; attrs: Record<string, string> }[]
}
export interface SourceTextDefinition {
  variant: string
  scope: string
  accent: string
  caps: { maxImages: number; maxDocuments: number; maxFiles: number }
  title: SourceTextMessageKey
  badge: SourceTextMessageKey
  placeholder: SourceTextMessageKey
  heading: SourceTextMessageKey
  description: SourceTextMessageKey
  materialLabel: SourceTextMessageKey
  materialHint: SourceTextMessageKey
  empty: SourceTextMessageKey
  capabilities: SourceTextMessageKey[]
  fields: SourceTextField[]
  sizes: Record<string, SourceTextOption[]>
  help: SourceTextMessageKey[]
  icons: SourceTextIcon[]
  note?: SourceTextMessageKey
}

export const SOURCE_TEXT_FORMS: Record<string, SourceTextDefinition> = {
  beikes2: {
    variant: 'beike',
    scope: 'data-v-0e907690',
    accent: '20, 184, 166',
    caps: {
      maxImages: 9,
      maxDocuments: 5,
      maxFiles: 9,
    },
    title: 'agent.wenBenS2.beike.ruKou.mingCheng',
    badge: 'agent.wenBenS2.beike.qiShiYe.badgeWenAn',
    placeholder: 'agent.wenBenS2.beike.qiShiYe.shuRuZhanWei',
    heading: 'agent.wenBenS2.beike.qiShiYe.caoZuoQu.biaoTi',
    description: 'agent.wenBenS2.beike.qiShiYe.caoZuoQu.fuBiaoTi',
    materialLabel: 'agent.wenBenS2.beike.qiShiYe.benRenZhaoPian',
    materialHint: 'agent.wenBenS2.beike.qiShiYe.shangChuanTiShi',
    empty: 'agent.wenBenS2.beike.qiShiYe.kongNeiRongJingGao',
    capabilities: [
      'agent.wenBenS2.beike.qiShiYe.nengLiTiao.suoLian',
      'agent.wenBenS2.beike.qiShiYe.nengLiTiao.zhenShi',
      'agent.wenBenS2.beike.qiShiYe.nengLiTiao.duoJi',
      'agent.wenBenS2.beike.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        id: 'type',
        label: 'agent.wenBenS2.beike.canShuQu.leiXing.biaoTi',
        options: [
          {
            value: '课时教案',
            label: 'agent.wenBenS2.beike.canShuQu.leiXingXiang.jiaoAn',
            hint: 'agent.wenBenS2.beike.canShuQu.leiXingXiang.jiaoAnTiShi',
          },
          {
            value: '单元整体设计',
            label: 'agent.wenBenS2.beike.canShuQu.leiXingXiang.danYuan',
            hint: 'agent.wenBenS2.beike.canShuQu.leiXingXiang.danYuanTiShi',
          },
          {
            value: '说课稿',
            label: 'agent.wenBenS2.beike.canShuQu.leiXingXiang.shuoKe',
            hint: 'agent.wenBenS2.beike.canShuQu.leiXingXiang.shuoKeTiShi',
          },
          {
            value: '单元测验卷',
            label: 'agent.wenBenS2.beike.canShuQu.leiXingXiang.shiJuan',
            hint: 'agent.wenBenS2.beike.canShuQu.leiXingXiang.shiJuanTiShi',
          },
          {
            value: '复习提纲',
            label: 'agent.wenBenS2.beike.canShuQu.leiXingXiang.fuXi',
            hint: 'agent.wenBenS2.beike.canShuQu.leiXingXiang.fuXiTiShi',
          },
        ],
        multiple: false,
      },
      {
        id: 'size',
        label: 'agent.wenBenS2.beike.canShuQu.guiMo.biaoTi',
        options: [],
        multiple: false,
      },
      {
        id: 'level',
        label: 'agent.wenBenS2.beike.canShuQu.xueDuan.biaoTi',
        options: [
          {
            value: '小学',
            label: 'agent.wenBenS2.beike.canShuQu.xueDuanXiang.xiaoXue',
          },
          {
            value: '初中',
            label: 'agent.wenBenS2.beike.canShuQu.xueDuanXiang.chuZhong',
          },
          {
            value: '高中',
            label: 'agent.wenBenS2.beike.canShuQu.xueDuanXiang.gaoZhong',
          },
        ],
        multiple: false,
      },
      {
        id: 'focus',
        label: 'agent.wenBenS2.beike.canShuQu.xueKe.biaoTi',
        options: [
          {
            value: '语文',
            label: 'agent.wenBenS2.beike.canShuQu.xueKeXiang.yuWen',
          },
          {
            value: '数学',
            label: 'agent.wenBenS2.beike.canShuQu.xueKeXiang.shuXue',
          },
          {
            value: '英语',
            label: 'agent.wenBenS2.beike.canShuQu.xueKeXiang.yingYu',
          },
          {
            value: '物理',
            label: 'agent.wenBenS2.beike.canShuQu.xueKeXiang.wuLi',
          },
          {
            value: '化学',
            label: 'agent.wenBenS2.beike.canShuQu.xueKeXiang.huaXue',
          },
          {
            value: '生物',
            label: 'agent.wenBenS2.beike.canShuQu.xueKeXiang.shengWu',
          },
          {
            value: '历史',
            label: 'agent.wenBenS2.beike.canShuQu.xueKeXiang.liShi',
          },
          {
            value: '道德与法治',
            label: 'agent.wenBenS2.beike.canShuQu.xueKeXiang.daoFa',
          },
        ],
        multiple: true,
        placeholder: 'agent.wenBenS2.beike.canShuQu.jiaoCaiZhanWei',
      },
    ],
    sizes: {
      课时教案: [
        {
          value: '3课时',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.jiaoAn1',
        },
        {
          value: '6课时',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.jiaoAn2',
        },
        {
          value: '10课时',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.jiaoAn3',
        },
      ],
      单元整体设计: [
        {
          value: '3篇',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.danYuan1',
        },
        {
          value: '5篇',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.danYuan2',
        },
        {
          value: '6篇',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.danYuan3',
        },
      ],
      说课稿: [
        {
          value: '1篇',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.shuoKe1',
        },
        {
          value: '2篇',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.shuoKe2',
        },
        {
          value: '3篇',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.shuoKe3',
        },
      ],
      单元测验卷: [
        {
          value: '1篇',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.shiJuan1',
        },
        {
          value: '2篇',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.shiJuan2',
        },
        {
          value: '3篇',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.shiJuan3',
        },
      ],
      复习提纲: [
        {
          value: '2篇',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.fuXi1',
        },
        {
          value: '3篇',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.fuXi2',
        },
        {
          value: '5篇',
          label: 'agent.wenBenS2.beike.canShuQu.guiMoDang.fuXi3',
        },
      ],
    },
    help: [
      'agent.wenBenS2.beike.qiShiYe.wanFaShuoMing.liuCheng.bu1BiaoTi',
      'agent.wenBenS2.beike.qiShiYe.wanFaShuoMing.liuCheng.bu1MiaoShu',
      'agent.wenBenS2.beike.qiShiYe.wanFaShuoMing.liuCheng.bu2BiaoTi',
      'agent.wenBenS2.beike.qiShiYe.wanFaShuoMing.liuCheng.bu2MiaoShu',
      'agent.wenBenS2.beike.qiShiYe.wanFaShuoMing.liuCheng.bu3BiaoTi',
      'agent.wenBenS2.beike.qiShiYe.wanFaShuoMing.liuCheng.bu3MiaoShu',
      'agent.wenBenS2.beike.qiShiYe.wanFaShuoMing.liuCheng.bu4BiaoTi',
      'agent.wenBenS2.beike.qiShiYe.wanFaShuoMing.liuCheng.bu4MiaoShu',
      'agent.wenBenS2.beike.qiShiYe.wanFaShuoMing.liuCheng.bu5BiaoTi',
      'agent.wenBenS2.beike.qiShiYe.wanFaShuoMing.liuCheng.bu5MiaoShu',
      'agent.wenBenS2.beike.qiShiYe.wanFaShuoMing.liuCheng.bu6BiaoTi',
      'agent.wenBenS2.beike.qiShiYe.wanFaShuoMing.liuCheng.bu6MiaoShu',
    ],
    icons: [
      {
        attrs: {
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '12',
              r: '9',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M12 7v5l3 3',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M22 10L12 5 2 10l10 5 10-5z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
      },
    ],
  },
  gongwens2: {
    variant: 'gongwen',
    scope: 'data-v-1baa8f82',
    accent: '37, 99, 235',
    caps: {
      maxImages: 9,
      maxDocuments: 5,
      maxFiles: 9,
    },
    title: 'agent.wenBenS2.gongwen.ruKou.mingCheng',
    badge: 'agent.wenBenS2.gongwen.qiShiYe.badgeWenAn',
    placeholder: 'agent.wenBenS2.gongwen.qiShiYe.shuRuZhanWei',
    heading: 'agent.wenBenS2.gongwen.qiShiYe.caoZuoQu.biaoTi',
    description: 'agent.wenBenS2.gongwen.qiShiYe.caoZuoQu.fuBiaoTi',
    materialLabel: 'agent.wenBenS2.gongwen.qiShiYe.benRenZhaoPian',
    materialHint: 'agent.wenBenS2.gongwen.qiShiYe.shangChuanTiShi',
    empty: 'agent.wenBenS2.gongwen.qiShiYe.kongNeiRongJingGao',
    capabilities: [
      'agent.wenBenS2.gongwen.qiShiYe.nengLiTiao.suoLian',
      'agent.wenBenS2.gongwen.qiShiYe.nengLiTiao.zhenShi',
      'agent.wenBenS2.gongwen.qiShiYe.nengLiTiao.duoJi',
      'agent.wenBenS2.gongwen.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        id: 'type',
        label: 'agent.wenBenS2.gongwen.canShuQu.leiXing.biaoTi',
        options: [
          {
            value: '讲话稿',
            label: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.jiangHua',
            hint: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.jiangHuaTiShi',
          },
          {
            value: '工作总结',
            label: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.zongJie',
            hint: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.zongJieTiShi',
          },
          {
            value: '述职报告',
            label: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.shuZhi',
            hint: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.shuZhiTiShi',
          },
          {
            value: '调研报告',
            label: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.diaoYan',
            hint: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.diaoYanTiShi',
          },
          {
            value: '汇报材料',
            label: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.huiBao',
            hint: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.huiBaoTiShi',
          },
          {
            value: '经验交流材料',
            label: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.jingYan',
            hint: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.jingYanTiShi',
          },
          {
            value: '实施方案',
            label: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.fangAn',
            hint: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.fangAnTiShi',
          },
          {
            value: '会议纪要',
            label: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.jiYao',
            hint: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.jiYaoTiShi',
          },
          {
            value: '短公文',
            label: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.duanGongWen',
            hint: 'agent.wenBenS2.gongwen.canShuQu.leiXingXiang.duanGongWenTiShi',
          },
        ],
        multiple: false,
      },
      {
        id: 'size',
        label: 'agent.wenBenS2.gongwen.canShuQu.guiMo.biaoTi',
        options: [],
        multiple: false,
      },
      {
        id: 'focus',
        label: 'agent.wenBenS2.gongwen.canShuQu.changJing.biaoTi',
        options: [
          {
            value: '党政机关',
            label: 'agent.wenBenS2.gongwen.canShuQu.changJingXiang.dangZheng',
          },
          {
            value: '国有企业',
            label: 'agent.wenBenS2.gongwen.canShuQu.changJingXiang.guoQi',
          },
          {
            value: '事业单位',
            label: 'agent.wenBenS2.gongwen.canShuQu.changJingXiang.shiYe',
          },
          {
            value: '民营企业',
            label: 'agent.wenBenS2.gongwen.canShuQu.changJingXiang.minQi',
          },
        ],
        multiple: true,
        placeholder: 'agent.wenBenS2.gongwen.canShuQu.changJingZhanWei',
      },
    ],
    sizes: {
      讲话稿: [
        {
          value: '3部分，全文约3000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.jiangHua1',
        },
        {
          value: '5部分，全文约6000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.jiangHua2',
        },
        {
          value: '6部分，全文约9000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.jiangHua3',
        },
      ],
      工作总结: [
        {
          value: '3部分，全文约3000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.zongJie1',
        },
        {
          value: '5部分，全文约7000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.zongJie2',
        },
        {
          value: '6部分，全文约10000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.zongJie3',
        },
      ],
      述职报告: [
        {
          value: '3部分，全文约3000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.shuZhi1',
        },
        {
          value: '4部分，全文约5000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.shuZhi2',
        },
        {
          value: '5部分，全文约7000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.shuZhi3',
        },
      ],
      调研报告: [
        {
          value: '5部分，全文约6000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.diaoYan1',
        },
        {
          value: '6部分，全文约9000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.diaoYan2',
        },
        {
          value: '8部分，全文约12000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.diaoYan3',
        },
      ],
      汇报材料: [
        {
          value: '3部分，全文约3000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.huiBao1',
        },
        {
          value: '4部分，全文约5000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.huiBao2',
        },
        {
          value: '5部分，全文约6000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.huiBao3',
        },
      ],
      经验交流材料: [
        {
          value: '3部分，全文约3000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.jingYan1',
        },
        {
          value: '4部分，全文约5000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.jingYan2',
        },
        {
          value: '5部分，全文约6000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.jingYan3',
        },
      ],
      实施方案: [
        {
          value: '4部分，全文约4000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.fangAn1',
        },
        {
          value: '6部分，全文约6000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.fangAn2',
        },
        {
          value: '8部分，全文约8000字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.fangAn3',
        },
      ],
      会议纪要: [
        {
          value: '1部分，约800字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.jiYao1',
        },
        {
          value: '2部分，约1600字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.jiYao2',
        },
        {
          value: '3部分，约2400字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.jiYao3',
        },
      ],
      短公文: [
        {
          value: '1部分，约600字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.duanGongWen1',
        },
        {
          value: '1部分，约800字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.duanGongWen2',
        },
        {
          value: '1部分，约1200字',
          label: 'agent.wenBenS2.gongwen.canShuQu.guiMoDang.duanGongWen3',
        },
      ],
    },
    help: [
      'agent.wenBenS2.gongwen.qiShiYe.wanFaShuoMing.liuCheng.bu1BiaoTi',
      'agent.wenBenS2.gongwen.qiShiYe.wanFaShuoMing.liuCheng.bu1MiaoShu',
      'agent.wenBenS2.gongwen.qiShiYe.wanFaShuoMing.liuCheng.bu2BiaoTi',
      'agent.wenBenS2.gongwen.qiShiYe.wanFaShuoMing.liuCheng.bu2MiaoShu',
      'agent.wenBenS2.gongwen.qiShiYe.wanFaShuoMing.liuCheng.bu3BiaoTi',
      'agent.wenBenS2.gongwen.qiShiYe.wanFaShuoMing.liuCheng.bu3MiaoShu',
      'agent.wenBenS2.gongwen.qiShiYe.wanFaShuoMing.liuCheng.bu4BiaoTi',
      'agent.wenBenS2.gongwen.qiShiYe.wanFaShuoMing.liuCheng.bu4MiaoShu',
      'agent.wenBenS2.gongwen.qiShiYe.wanFaShuoMing.liuCheng.bu5BiaoTi',
      'agent.wenBenS2.gongwen.qiShiYe.wanFaShuoMing.liuCheng.bu5MiaoShu',
      'agent.wenBenS2.gongwen.qiShiYe.wanFaShuoMing.liuCheng.bu6BiaoTi',
      'agent.wenBenS2.gongwen.qiShiYe.wanFaShuoMing.liuCheng.bu6MiaoShu',
    ],
    icons: [
      {
        attrs: {
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M14 2v6h6M9 13h6M9 17h6',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '12',
              r: '9',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M12 7v5l3 3',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6',
            },
          },
        ],
      },
    ],
  },
  gushis2: {
    variant: 'gushi',
    scope: 'data-v-e63008da',
    accent: '220, 38, 38',
    caps: {
      maxImages: 0,
      maxDocuments: 5,
      maxFiles: 5,
    },
    title: 'agent.wenBenS2.gushi.ruKou.mingCheng',
    badge: 'agent.wenBenS2.gushi.qiShiYe.badgeWenAn',
    placeholder: 'agent.wenBenS2.gushi.qiShiYe.shuRuZhanWei',
    heading: 'agent.wenBenS2.gushi.qiShiYe.caoZuoQu.biaoTi',
    description: 'agent.wenBenS2.gushi.qiShiYe.caoZuoQu.fuBiaoTi',
    materialLabel: 'agent.wenBenS2.gushi.qiShiYe.caiLiaoBiaoQian',
    materialHint: 'agent.wenBenS2.gushi.qiShiYe.shangChuanTiShi',
    empty: 'agent.wenBenS2.gushi.qiShiYe.kongNeiRongJingGao',
    capabilities: [
      'agent.wenBenS2.gushi.qiShiYe.nengLiTiao.suoLian',
      'agent.wenBenS2.gushi.qiShiYe.nengLiTiao.zhenShi',
      'agent.wenBenS2.gushi.qiShiYe.nengLiTiao.duoJi',
      'agent.wenBenS2.gushi.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        id: 'type',
        label: 'agent.wenBenS2.gushi.canShuQu.leiXing.biaoTi',
        options: [
          {
            value: '个股研报',
            label: 'agent.wenBenS2.gushi.canShuQu.leiXingXiang.geGu',
            hint: 'agent.wenBenS2.gushi.canShuQu.leiXingXiang.geGuTiShi',
          },
          {
            value: '行业研报',
            label: 'agent.wenBenS2.gushi.canShuQu.leiXingXiang.hangYe',
            hint: 'agent.wenBenS2.gushi.canShuQu.leiXingXiang.hangYeTiShi',
          },
          {
            value: '财报解读',
            label: 'agent.wenBenS2.gushi.canShuQu.leiXingXiang.caiBao',
            hint: 'agent.wenBenS2.gushi.canShuQu.leiXingXiang.caiBaoTiShi',
          },
          {
            value: '持仓复盘',
            label: 'agent.wenBenS2.gushi.canShuQu.leiXingXiang.chiCang',
            hint: 'agent.wenBenS2.gushi.canShuQu.leiXingXiang.chiCangTiShi',
          },
          {
            value: '投资知识科普',
            label: 'agent.wenBenS2.gushi.canShuQu.leiXingXiang.kePu',
            hint: 'agent.wenBenS2.gushi.canShuQu.leiXingXiang.kePuTiShi',
          },
        ],
        multiple: false,
      },
      {
        id: 'size',
        label: 'agent.wenBenS2.gushi.canShuQu.guiMo.biaoTi',
        options: [],
        multiple: false,
      },
      {
        id: 'subject',
        label: 'agent.wenBenS2.gushi.canShuQu.duiXiang.biaoTi',
        options: [],
        multiple: false,
        placeholder: 'agent.wenBenS2.gushi.canShuQu.duiXiangZhanWei',
      },
      {
        id: 'focus',
        label: 'agent.wenBenS2.gushi.canShuQu.ceZhong.biaoTi',
        options: [
          {
            value: '赚钱能力',
            label: 'agent.wenBenS2.gushi.canShuQu.ceZhongXiang.zhuanQian',
          },
          {
            value: '负债与现金流',
            label: 'agent.wenBenS2.gushi.canShuQu.ceZhongXiang.fuZhai',
          },
          {
            value: '分红',
            label: 'agent.wenBenS2.gushi.canShuQu.ceZhongXiang.fenHong',
          },
          {
            value: '成长性',
            label: 'agent.wenBenS2.gushi.canShuQu.ceZhongXiang.chengZhang',
          },
          {
            value: '估值水平',
            label: 'agent.wenBenS2.gushi.canShuQu.ceZhongXiang.guZhi',
          },
          {
            value: '行业格局',
            label: 'agent.wenBenS2.gushi.canShuQu.ceZhongXiang.hangYeDiWei',
          },
        ],
        multiple: true,
        placeholder: 'agent.wenBenS2.gushi.canShuQu.ceZhongZhanWei',
      },
    ],
    sizes: {
      个股研报: [
        {
          value: '3章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.geGu1',
        },
        {
          value: '5章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.geGu2',
        },
        {
          value: '8章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.geGu3',
        },
      ],
      行业研报: [
        {
          value: '4章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.hangYe1',
        },
        {
          value: '6章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.hangYe2',
        },
        {
          value: '8章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.hangYe3',
        },
      ],
      财报解读: [
        {
          value: '3章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.caiBao1',
        },
        {
          value: '5章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.caiBao2',
        },
        {
          value: '7章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.caiBao3',
        },
      ],
      持仓复盘: [
        {
          value: '4章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.chiCang1',
        },
        {
          value: '5章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.chiCang2',
        },
        {
          value: '7章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.chiCang3',
        },
      ],
      投资知识科普: [
        {
          value: '3章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.kePu1',
        },
        {
          value: '4章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.kePu2',
        },
        {
          value: '6章',
          label: 'agent.wenBenS2.gushi.canShuQu.guiMoDang.kePu3',
        },
      ],
    },
    help: [
      'agent.wenBenS2.gushi.qiShiYe.wanFaShuoMing.liuCheng.bu1BiaoTi',
      'agent.wenBenS2.gushi.qiShiYe.wanFaShuoMing.liuCheng.bu1MiaoShu',
      'agent.wenBenS2.gushi.qiShiYe.wanFaShuoMing.liuCheng.bu2BiaoTi',
      'agent.wenBenS2.gushi.qiShiYe.wanFaShuoMing.liuCheng.bu2MiaoShu',
      'agent.wenBenS2.gushi.qiShiYe.wanFaShuoMing.liuCheng.bu3BiaoTi',
      'agent.wenBenS2.gushi.qiShiYe.wanFaShuoMing.liuCheng.bu3MiaoShu',
      'agent.wenBenS2.gushi.qiShiYe.wanFaShuoMing.liuCheng.bu4BiaoTi',
      'agent.wenBenS2.gushi.qiShiYe.wanFaShuoMing.liuCheng.bu4MiaoShu',
      'agent.wenBenS2.gushi.qiShiYe.wanFaShuoMing.liuCheng.bu5BiaoTi',
      'agent.wenBenS2.gushi.qiShiYe.wanFaShuoMing.liuCheng.bu5MiaoShu',
      'agent.wenBenS2.gushi.qiShiYe.wanFaShuoMing.liuCheng.bu6BiaoTi',
      'agent.wenBenS2.gushi.qiShiYe.wanFaShuoMing.liuCheng.bu6MiaoShu',
    ],
    icons: [
      {
        attrs: {
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M3 3v18h18',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M7 15l4-6 3 3 5-7',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M14 2v6h6',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M8 17l2.5-3.5 2 2L16 11',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '12',
              r: '9',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M12 7v5l3 3',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'circle',
            attrs: {
              cx: '11',
              cy: '11',
              r: '7',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M21 21l-4.35-4.35',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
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
              r: '5',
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
      },
      {
        attrs: {
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          width: '13',
          height: '13',
          'aria-hidden': 'true',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
            },
          },
        ],
      },
    ],
    note: 'agent.wenBenS2.gushi.canShuQu.shuJuFanWeiTiShi',
  },
  jubens2: {
    variant: 'juben',
    scope: 'data-v-5ff0395b',
    accent: '245, 158, 11',
    caps: {
      maxImages: 0,
      maxDocuments: 5,
      maxFiles: 5,
    },
    title: 'agent.wenBenS2.juben.ruKou.mingCheng',
    badge: 'agent.wenBenS2.juben.qiShiYe.badgeWenAn',
    placeholder: 'agent.wenBenS2.juben.qiShiYe.shuRuZhanWei',
    heading: 'agent.wenBenS2.juben.qiShiYe.caoZuoQu.biaoTi',
    description: 'agent.wenBenS2.juben.qiShiYe.caoZuoQu.fuBiaoTi',
    materialLabel: 'agent.wenBenS2.juben.qiShiYe.benRenZhaoPian',
    materialHint: 'agent.wenBenS2.juben.qiShiYe.shangChuanTiShi',
    empty: 'agent.wenBenS2.juben.qiShiYe.kongNeiRongJingGao',
    capabilities: [
      'agent.wenBenS2.juben.qiShiYe.nengLiTiao.suoLian',
      'agent.wenBenS2.juben.qiShiYe.nengLiTiao.zhenShi',
      'agent.wenBenS2.juben.qiShiYe.nengLiTiao.duoJi',
      'agent.wenBenS2.juben.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        id: 'intent',
        label: 'agent.wenBenS2.juben.canShuQu.yiTu.biaoTi',
        options: [
          {
            value: '改编原著',
            label: 'agent.wenBenS2.juben.canShuQu.yiTu.gaiBian',
            phrase: 'agent.wenBenS2.juben.canShuQu.yiTu.huaShu.gaiBian',
          },
          {
            value: '原创新剧',
            label: 'agent.wenBenS2.juben.canShuQu.yiTu.yuanChuang',
            phrase: 'agent.wenBenS2.juben.canShuQu.yiTu.huaShu.yuanChuang',
          },
        ],
        multiple: false,
      },
      {
        id: 'type',
        label: 'agent.wenBenS2.juben.canShuQu.juXing.biaoTi',
        options: [
          {
            value: '竖屏短剧',
            label: 'agent.wenBenS2.juben.canShuQu.juXingXiang.duanJu',
            hint: 'agent.wenBenS2.juben.canShuQu.juXingXiang.duanJuTiShi',
          },
          {
            value: '长剧集',
            label: 'agent.wenBenS2.juben.canShuQu.juXingXiang.changJu',
            hint: 'agent.wenBenS2.juben.canShuQu.juXingXiang.changJuTiShi',
          },
          {
            value: '电影',
            label: 'agent.wenBenS2.juben.canShuQu.juXingXiang.dianYing',
            hint: 'agent.wenBenS2.juben.canShuQu.juXingXiang.dianYingTiShi',
          },
          {
            value: '广播剧',
            label: 'agent.wenBenS2.juben.canShuQu.juXingXiang.guangBo',
            hint: 'agent.wenBenS2.juben.canShuQu.juXingXiang.guangBoTiShi',
          },
        ],
        multiple: false,
      },
      {
        id: 'size',
        label: 'agent.wenBenS2.juben.canShuQu.guiMo.biaoTi',
        options: [],
        multiple: false,
      },
      {
        id: 'focus',
        label: 'agent.wenBenS2.juben.canShuQu.tiCai',
        options: [
          {
            value: '都市情感',
            label: 'agent.wenBenS2.juben.canShuQu.tiCaiXiang.duShiQingGan',
          },
          {
            value: '逆袭爽剧',
            label: 'agent.wenBenS2.juben.canShuQu.tiCaiXiang.niXi',
          },
          {
            value: '悬疑罪案',
            label: 'agent.wenBenS2.juben.canShuQu.tiCaiXiang.xuanYi',
          },
          {
            value: '古装',
            label: 'agent.wenBenS2.juben.canShuQu.tiCaiXiang.guZhuang',
          },
          {
            value: '科幻',
            label: 'agent.wenBenS2.juben.canShuQu.tiCaiXiang.keHuan',
          },
          {
            value: '喜剧',
            label: 'agent.wenBenS2.juben.canShuQu.tiCaiXiang.xiJu',
          },
          {
            value: '家庭伦理',
            label: 'agent.wenBenS2.juben.canShuQu.tiCaiXiang.jiaTing',
          },
          {
            value: '职场',
            label: 'agent.wenBenS2.juben.canShuQu.tiCaiXiang.zhiChang',
          },
        ],
        multiple: true,
        placeholder: 'agent.wenBenS2.juben.canShuQu.tiCaiZhanWei',
      },
    ],
    sizes: {
      竖屏短剧: [
        {
          value: '60集，每集约1分钟',
          label: 'agent.wenBenS2.juben.canShuQu.guiMoDang.duanJu1',
        },
        {
          value: '80集，每集约1分钟',
          label: 'agent.wenBenS2.juben.canShuQu.guiMoDang.duanJu2',
        },
        {
          value: '100集，每集约2分钟',
          label: 'agent.wenBenS2.juben.canShuQu.guiMoDang.duanJu3',
        },
      ],
      长剧集: [
        {
          value: '12集，每集约45分钟',
          label: 'agent.wenBenS2.juben.canShuQu.guiMoDang.changJu1',
        },
        {
          value: '24集，每集约45分钟',
          label: 'agent.wenBenS2.juben.canShuQu.guiMoDang.changJu2',
        },
        {
          value: '36集，每集约45分钟',
          label: 'agent.wenBenS2.juben.canShuQu.guiMoDang.changJu3',
        },
      ],
      电影: [
        {
          value: '约90分钟',
          label: 'agent.wenBenS2.juben.canShuQu.guiMoDang.dianYing1',
        },
        {
          value: '约100分钟',
          label: 'agent.wenBenS2.juben.canShuQu.guiMoDang.dianYing2',
        },
        {
          value: '约120分钟',
          label: 'agent.wenBenS2.juben.canShuQu.guiMoDang.dianYing3',
        },
      ],
      广播剧: [
        {
          value: '10集，每集约15分钟',
          label: 'agent.wenBenS2.juben.canShuQu.guiMoDang.guangBo1',
        },
        {
          value: '20集，每集约15分钟',
          label: 'agent.wenBenS2.juben.canShuQu.guiMoDang.guangBo2',
        },
        {
          value: '30集，每集约20分钟',
          label: 'agent.wenBenS2.juben.canShuQu.guiMoDang.guangBo3',
        },
      ],
    },
    help: [
      'agent.wenBenS2.juben.qiShiYe.wanFaShuoMing.liuCheng.bu1BiaoTi',
      'agent.wenBenS2.juben.qiShiYe.wanFaShuoMing.liuCheng.bu1MiaoShu',
      'agent.wenBenS2.juben.qiShiYe.wanFaShuoMing.liuCheng.bu2BiaoTi',
      'agent.wenBenS2.juben.qiShiYe.wanFaShuoMing.liuCheng.bu2MiaoShu',
      'agent.wenBenS2.juben.qiShiYe.wanFaShuoMing.liuCheng.bu3BiaoTi',
      'agent.wenBenS2.juben.qiShiYe.wanFaShuoMing.liuCheng.bu3MiaoShu',
      'agent.wenBenS2.juben.qiShiYe.wanFaShuoMing.liuCheng.bu4BiaoTi',
      'agent.wenBenS2.juben.qiShiYe.wanFaShuoMing.liuCheng.bu4MiaoShu',
      'agent.wenBenS2.juben.qiShiYe.wanFaShuoMing.liuCheng.bu5BiaoTi',
      'agent.wenBenS2.juben.qiShiYe.wanFaShuoMing.liuCheng.bu5MiaoShu',
      'agent.wenBenS2.juben.qiShiYe.wanFaShuoMing.liuCheng.bu6BiaoTi',
      'agent.wenBenS2.juben.qiShiYe.wanFaShuoMing.liuCheng.bu6MiaoShu',
    ],
    icons: [
      {
        attrs: {
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M17 3a2.4 2.4 0 0 1 3.4 3.4L7.5 19.3 3 21l1.7-4.5L17 3z',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'rect',
            attrs: {
              x: '2',
              y: '7',
              width: '20',
              height: '14',
              rx: '2',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M2 11l20-4M7 8.2L9.5 3M13 7.1L15.5 2',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '12',
              r: '9',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M12 7v5l3 3',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
      },
    ],
  },
  shangwus2: {
    variant: 'shangwu',
    scope: 'data-v-4b4d9c89',
    accent: '16, 185, 129',
    caps: {
      maxImages: 9,
      maxDocuments: 5,
      maxFiles: 9,
    },
    title: 'agent.wenBenS2.shangwu.ruKou.mingCheng',
    badge: 'agent.wenBenS2.shangwu.qiShiYe.badgeWenAn',
    placeholder: 'agent.wenBenS2.shangwu.qiShiYe.shuRuZhanWei',
    heading: 'agent.wenBenS2.shangwu.qiShiYe.caoZuoQu.biaoTi',
    description: 'agent.wenBenS2.shangwu.qiShiYe.caoZuoQu.fuBiaoTi',
    materialLabel: 'agent.wenBenS2.shangwu.qiShiYe.benRenZhaoPian',
    materialHint: 'agent.wenBenS2.shangwu.qiShiYe.shangChuanTiShi',
    empty: 'agent.wenBenS2.shangwu.qiShiYe.kongNeiRongJingGao',
    capabilities: [
      'agent.wenBenS2.shangwu.qiShiYe.nengLiTiao.suoLian',
      'agent.wenBenS2.shangwu.qiShiYe.nengLiTiao.zhenShi',
      'agent.wenBenS2.shangwu.qiShiYe.nengLiTiao.duoJi',
      'agent.wenBenS2.shangwu.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        id: 'type',
        label: 'agent.wenBenS2.shangwu.canShuQu.leiXing.biaoTi',
        options: [
          {
            value: '投标书',
            label: 'agent.wenBenS2.shangwu.canShuQu.leiXingXiang.touBiao',
            hint: 'agent.wenBenS2.shangwu.canShuQu.leiXingXiang.touBiaoTiShi',
          },
          {
            value: '商业计划书',
            label: 'agent.wenBenS2.shangwu.canShuQu.leiXingXiang.bp',
            hint: 'agent.wenBenS2.shangwu.canShuQu.leiXingXiang.bpTiShi',
          },
          {
            value: '项目申报书',
            label: 'agent.wenBenS2.shangwu.canShuQu.leiXingXiang.shenBao',
            hint: 'agent.wenBenS2.shangwu.canShuQu.leiXingXiang.shenBaoTiShi',
          },
          {
            value: '可行性研究报告',
            label: 'agent.wenBenS2.shangwu.canShuQu.leiXingXiang.keYan',
            hint: 'agent.wenBenS2.shangwu.canShuQu.leiXingXiang.keYanTiShi',
          },
          {
            value: '实施方案',
            label: 'agent.wenBenS2.shangwu.canShuQu.leiXingXiang.fangAn',
            hint: 'agent.wenBenS2.shangwu.canShuQu.leiXingXiang.fangAnTiShi',
          },
        ],
        multiple: false,
      },
      {
        id: 'size',
        label: 'agent.wenBenS2.shangwu.canShuQu.guiMo.biaoTi',
        options: [],
        multiple: false,
      },
      {
        id: 'focus',
        label: 'agent.wenBenS2.shangwu.canShuQu.hangYe.biaoTi',
        options: [
          {
            value: '建筑工程',
            label: 'agent.wenBenS2.shangwu.canShuQu.hangYeXiang.jianZhu',
          },
          {
            value: '信息技术',
            label: 'agent.wenBenS2.shangwu.canShuQu.hangYeXiang.xinXi',
          },
          {
            value: '医疗健康',
            label: 'agent.wenBenS2.shangwu.canShuQu.hangYeXiang.yiLiao',
          },
          {
            value: '教育培训',
            label: 'agent.wenBenS2.shangwu.canShuQu.hangYeXiang.jiaoYu',
          },
          {
            value: '智能制造',
            label: 'agent.wenBenS2.shangwu.canShuQu.hangYeXiang.zhiZao',
          },
          {
            value: '农业农村',
            label: 'agent.wenBenS2.shangwu.canShuQu.hangYeXiang.nongYe',
          },
          {
            value: '文旅消费',
            label: 'agent.wenBenS2.shangwu.canShuQu.hangYeXiang.wenLv',
          },
          {
            value: '新能源环保',
            label: 'agent.wenBenS2.shangwu.canShuQu.hangYeXiang.xinNengYuan',
          },
        ],
        multiple: true,
        placeholder: 'agent.wenBenS2.shangwu.canShuQu.hangYeZhanWei',
      },
    ],
    sizes: {
      投标书: [
        {
          value: '12章，全文约5万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.touBiao1',
        },
        {
          value: '18章，全文约7万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.touBiao2',
        },
        {
          value: '25章，全文约10万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.touBiao3',
        },
      ],
      商业计划书: [
        {
          value: '8章，全文约2万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.bp1',
        },
        {
          value: '10章，全文约2.5万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.bp2',
        },
        {
          value: '12章，全文约3.5万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.bp3',
        },
      ],
      项目申报书: [
        {
          value: '10章，全文约3万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.shenBao1',
        },
        {
          value: '12章，全文约3.6万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.shenBao2',
        },
        {
          value: '15章，全文约4.5万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.shenBao3',
        },
      ],
      可行性研究报告: [
        {
          value: '12章，全文约5万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.keYan1',
        },
        {
          value: '15章，全文约6万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.keYan2',
        },
        {
          value: '20章，全文约8万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.keYan3',
        },
      ],
      实施方案: [
        {
          value: '6章，全文约1.8万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.fangAn1',
        },
        {
          value: '8章，全文约2.4万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.fangAn2',
        },
        {
          value: '10章，全文约3万字',
          label: 'agent.wenBenS2.shangwu.canShuQu.guiMoDang.fangAn3',
        },
      ],
    },
    help: [
      'agent.wenBenS2.shangwu.qiShiYe.wanFaShuoMing.liuCheng.bu1BiaoTi',
      'agent.wenBenS2.shangwu.qiShiYe.wanFaShuoMing.liuCheng.bu1MiaoShu',
      'agent.wenBenS2.shangwu.qiShiYe.wanFaShuoMing.liuCheng.bu2BiaoTi',
      'agent.wenBenS2.shangwu.qiShiYe.wanFaShuoMing.liuCheng.bu2MiaoShu',
      'agent.wenBenS2.shangwu.qiShiYe.wanFaShuoMing.liuCheng.bu3BiaoTi',
      'agent.wenBenS2.shangwu.qiShiYe.wanFaShuoMing.liuCheng.bu3MiaoShu',
      'agent.wenBenS2.shangwu.qiShiYe.wanFaShuoMing.liuCheng.bu4BiaoTi',
      'agent.wenBenS2.shangwu.qiShiYe.wanFaShuoMing.liuCheng.bu4MiaoShu',
      'agent.wenBenS2.shangwu.qiShiYe.wanFaShuoMing.liuCheng.bu5BiaoTi',
      'agent.wenBenS2.shangwu.qiShiYe.wanFaShuoMing.liuCheng.bu5MiaoShu',
      'agent.wenBenS2.shangwu.qiShiYe.wanFaShuoMing.liuCheng.bu6BiaoTi',
      'agent.wenBenS2.shangwu.qiShiYe.wanFaShuoMing.liuCheng.bu6MiaoShu',
    ],
    icons: [
      {
        attrs: {
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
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
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M7 8h10M7 12h10M7 16h6',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '12',
              r: '9',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M12 7v5l3 3',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M20 7h-4V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zM10 5h4v2h-4z',
            },
          },
        ],
      },
    ],
  },
  shipincehuas2: {
    variant: 'shipincehua',
    scope: 'data-v-600b918e',
    accent: '139, 92, 246',
    caps: {
      maxImages: 9,
      maxDocuments: 5,
      maxFiles: 9,
    },
    title: 'agent.wenBenS2.shipincehua.ruKou.mingCheng',
    badge: 'agent.wenBenS2.shipincehua.qiShiYe.badgeWenAn',
    placeholder: 'agent.wenBenS2.shipincehua.qiShiYe.shuRuZhanWei',
    heading: 'agent.wenBenS2.shipincehua.qiShiYe.caoZuoQu.biaoTi',
    description: 'agent.wenBenS2.shipincehua.qiShiYe.caoZuoQu.fuBiaoTi',
    materialLabel: 'agent.wenBenS2.shipincehua.qiShiYe.caiLiaoBiaoQian',
    materialHint: 'agent.wenBenS2.shipincehua.qiShiYe.shangChuanTiShi',
    empty: 'agent.wenBenS2.shipincehua.qiShiYe.kongNeiRongJingGao',
    capabilities: [
      'agent.wenBenS2.shipincehua.qiShiYe.nengLiTiao.suoLian',
      'agent.wenBenS2.shipincehua.qiShiYe.nengLiTiao.zhenShi',
      'agent.wenBenS2.shipincehua.qiShiYe.nengLiTiao.duoJi',
      'agent.wenBenS2.shipincehua.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        id: 'type',
        label: 'agent.wenBenS2.shipincehua.canShuQu.leiXing.biaoTi',
        options: [
          {
            value: '企业宣传片',
            label: 'agent.wenBenS2.shipincehua.canShuQu.leiXingXiang.xuanChuan',
            hint: 'agent.wenBenS2.shipincehua.canShuQu.leiXingXiang.xuanChuanTiShi',
          },
          {
            value: '品牌TVC',
            label: 'agent.wenBenS2.shipincehua.canShuQu.leiXingXiang.tvc',
            hint: 'agent.wenBenS2.shipincehua.canShuQu.leiXingXiang.tvcTiShi',
          },
          {
            value: '纪录片',
            label: 'agent.wenBenS2.shipincehua.canShuQu.leiXingXiang.jiLu',
            hint: 'agent.wenBenS2.shipincehua.canShuQu.leiXingXiang.jiLuTiShi',
          },
          {
            value: '微短剧',
            label: 'agent.wenBenS2.shipincehua.canShuQu.leiXingXiang.duanJu',
            hint: 'agent.wenBenS2.shipincehua.canShuQu.leiXingXiang.duanJuTiShi',
          },
          {
            value: '账号代运营',
            label:
              'agent.wenBenS2.shipincehua.canShuQu.leiXingXiang.daiYunYing',
            hint: 'agent.wenBenS2.shipincehua.canShuQu.leiXingXiang.daiYunYingTiShi',
          },
          {
            value: '栏目综艺',
            label: 'agent.wenBenS2.shipincehua.canShuQu.leiXingXiang.lanMu',
            hint: 'agent.wenBenS2.shipincehua.canShuQu.leiXingXiang.lanMuTiShi',
          },
        ],
        multiple: false,
      },
      {
        id: 'size',
        label: 'agent.wenBenS2.shipincehua.canShuQu.guiMo.biaoTi',
        options: [],
        multiple: false,
      },
      {
        id: 'subject',
        label: 'agent.wenBenS2.shipincehua.canShuQu.xiangMu.biaoTi',
        options: [],
        multiple: false,
        placeholder: 'agent.wenBenS2.shipincehua.canShuQu.xiangMuZhanWei',
      },
      {
        id: 'focus',
        label: 'agent.wenBenS2.shipincehua.canShuQu.ceZhong.biaoTi',
        options: [
          {
            value: '创意概念',
            label: 'agent.wenBenS2.shipincehua.canShuQu.ceZhongXiang.chuangYi',
          },
          {
            value: '拍摄执行',
            label: 'agent.wenBenS2.shipincehua.canShuQu.ceZhongXiang.zhiXing',
          },
          {
            value: '报价明细',
            label: 'agent.wenBenS2.shipincehua.canShuQu.ceZhongXiang.baoJia',
          },
          {
            value: '排期计划',
            label: 'agent.wenBenS2.shipincehua.canShuQu.ceZhongXiang.paiQi',
          },
          {
            value: '平台打法',
            label: 'agent.wenBenS2.shipincehua.canShuQu.ceZhongXiang.pingTai',
          },
          {
            value: '数据与复盘',
            label: 'agent.wenBenS2.shipincehua.canShuQu.ceZhongXiang.fuPan',
          },
        ],
        multiple: true,
        placeholder: 'agent.wenBenS2.shipincehua.canShuQu.ceZhongZhanWei',
      },
    ],
    sizes: {
      企业宣传片: [
        {
          value: '8章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.xuanChuan1',
        },
        {
          value: '10章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.xuanChuan2',
        },
        {
          value: '13章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.xuanChuan3',
        },
      ],
      品牌TVC: [
        {
          value: '7章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.tvc1',
        },
        {
          value: '9章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.tvc2',
        },
        {
          value: '12章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.tvc3',
        },
      ],
      纪录片: [
        {
          value: '9章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.jiLu1',
        },
        {
          value: '12章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.jiLu2',
        },
        {
          value: '15章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.jiLu3',
        },
      ],
      微短剧: [
        {
          value: '8章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.duanJu1',
        },
        {
          value: '10章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.duanJu2',
        },
        {
          value: '13章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.duanJu3',
        },
      ],
      账号代运营: [
        {
          value: '9章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.daiYunYing1',
        },
        {
          value: '12章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.daiYunYing2',
        },
        {
          value: '15章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.daiYunYing3',
        },
      ],
      栏目综艺: [
        {
          value: '9章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.lanMu1',
        },
        {
          value: '12章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.lanMu2',
        },
        {
          value: '15章',
          label: 'agent.wenBenS2.shipincehua.canShuQu.guiMoDang.lanMu3',
        },
      ],
    },
    help: [
      'agent.wenBenS2.shipincehua.qiShiYe.wanFaShuoMing.liuCheng.bu1BiaoTi',
      'agent.wenBenS2.shipincehua.qiShiYe.wanFaShuoMing.liuCheng.bu1MiaoShu',
      'agent.wenBenS2.shipincehua.qiShiYe.wanFaShuoMing.liuCheng.bu2BiaoTi',
      'agent.wenBenS2.shipincehua.qiShiYe.wanFaShuoMing.liuCheng.bu2MiaoShu',
      'agent.wenBenS2.shipincehua.qiShiYe.wanFaShuoMing.liuCheng.bu3BiaoTi',
      'agent.wenBenS2.shipincehua.qiShiYe.wanFaShuoMing.liuCheng.bu3MiaoShu',
      'agent.wenBenS2.shipincehua.qiShiYe.wanFaShuoMing.liuCheng.bu4BiaoTi',
      'agent.wenBenS2.shipincehua.qiShiYe.wanFaShuoMing.liuCheng.bu4MiaoShu',
      'agent.wenBenS2.shipincehua.qiShiYe.wanFaShuoMing.liuCheng.bu5BiaoTi',
      'agent.wenBenS2.shipincehua.qiShiYe.wanFaShuoMing.liuCheng.bu5MiaoShu',
      'agent.wenBenS2.shipincehua.qiShiYe.wanFaShuoMing.liuCheng.bu6BiaoTi',
      'agent.wenBenS2.shipincehua.qiShiYe.wanFaShuoMing.liuCheng.bu6MiaoShu',
    ],
    icons: [
      {
        attrs: {
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M3 9h18',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M7 4l2 5',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M12 4l2 5',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M17 4l2 5',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'rect',
            attrs: {
              x: '2',
              y: '4',
              width: '20',
              height: '16',
              rx: '2',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M10 9l5 3-5 3z',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '12',
              r: '9',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M12 7v5l3 3',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M9 20h6',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M12 4v16',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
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
              r: '5',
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
      },
      {
        attrs: {
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          width: '13',
          height: '13',
          'aria-hidden': 'true',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
            },
          },
        ],
      },
    ],
  },
  xiaoshuos2: {
    variant: 'xiaoshuo',
    scope: 'data-v-1df046f7',
    accent: '99, 102, 241',
    caps: {
      maxImages: 0,
      maxDocuments: 5,
      maxFiles: 5,
    },
    title: 'agent.wenBenS2.xiaoshuo.ruKou.mingCheng',
    badge: 'agent.wenBenS2.xiaoshuo.qiShiYe.badgeWenAn',
    placeholder: 'agent.wenBenS2.xiaoshuo.qiShiYe.shuRuZhanWei',
    heading: 'agent.wenBenS2.xiaoshuo.qiShiYe.caoZuoQu.biaoTi',
    description: 'agent.wenBenS2.xiaoshuo.qiShiYe.caoZuoQu.fuBiaoTi',
    materialLabel: 'agent.wenBenS2.xiaoshuo.qiShiYe.benRenZhaoPian',
    materialHint: 'agent.wenBenS2.xiaoshuo.qiShiYe.shangChuanTiShi',
    empty: 'agent.wenBenS2.xiaoshuo.qiShiYe.kongNeiRongJingGao',
    capabilities: [
      'agent.wenBenS2.xiaoshuo.qiShiYe.nengLiTiao.suoLian',
      'agent.wenBenS2.xiaoshuo.qiShiYe.nengLiTiao.zhenShi',
      'agent.wenBenS2.xiaoshuo.qiShiYe.nengLiTiao.duoJi',
      'agent.wenBenS2.xiaoshuo.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        id: 'intent',
        label: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.biaoTi',
        options: [
          {
            value: '从头新写',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.congTou',
            phrase: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.huaShu.congTou',
          },
          {
            value: '续写旧稿',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.xuXie',
            phrase: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.huaShu.xuXie',
          },
          {
            value: '改写润色',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.gaiXie',
            phrase: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.huaShu.gaiXie',
          },
          {
            value: '前传番外',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.qianZhuan',
            phrase: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.huaShu.qianZhuan',
          },
          {
            value: '中间插写',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.chaXie',
            phrase: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.huaShu.chaXie',
          },
          {
            value: '拆书学文风',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.chaiShu',
            phrase: 'agent.wenBenS2.xiaoshuo.canShuQu.yiTu.huaShu.chaiShu',
          },
        ],
        multiple: false,
      },
      {
        id: 'focus',
        label: 'agent.wenBenS2.xiaoshuo.canShuQu.tiCai',
        options: [
          {
            value: '玄幻',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.tiCaiXiang.xuanHuan',
          },
          {
            value: '都市',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.tiCaiXiang.duShi',
          },
          {
            value: '言情',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.tiCaiXiang.yanQing',
          },
          {
            value: '悬疑',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.tiCaiXiang.xuanYi',
          },
          {
            value: '科幻',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.tiCaiXiang.keHuan',
          },
          {
            value: '历史',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.tiCaiXiang.liShi',
          },
          {
            value: '武侠',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.tiCaiXiang.wuXia',
          },
          {
            value: '游戏',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.tiCaiXiang.youXi',
          },
          {
            value: '现实',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.tiCaiXiang.xianShi',
          },
        ],
        multiple: true,
        placeholder: 'agent.wenBenS2.xiaoshuo.canShuQu.tiCaiZhanWei',
      },
      {
        id: 'size',
        label: 'agent.wenBenS2.xiaoshuo.canShuQu.muBiaoPianFu',
        options: [
          {
            value: '短篇（3万字内）',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.pianFu.duanPian',
          },
          {
            value: '中篇（约15万字）',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.pianFu.zhongPian',
          },
          {
            value: '长篇（50万字以上）',
            label: 'agent.wenBenS2.xiaoshuo.canShuQu.pianFu.changPian',
          },
        ],
        multiple: false,
      },
    ],
    sizes: {},
    help: [
      'agent.wenBenS2.xiaoshuo.qiShiYe.wanFaShuoMing.liuCheng.bu1BiaoTi',
      'agent.wenBenS2.xiaoshuo.qiShiYe.wanFaShuoMing.liuCheng.bu1MiaoShu',
      'agent.wenBenS2.xiaoshuo.qiShiYe.wanFaShuoMing.liuCheng.bu2BiaoTi',
      'agent.wenBenS2.xiaoshuo.qiShiYe.wanFaShuoMing.liuCheng.bu2MiaoShu',
      'agent.wenBenS2.xiaoshuo.qiShiYe.wanFaShuoMing.liuCheng.bu3BiaoTi',
      'agent.wenBenS2.xiaoshuo.qiShiYe.wanFaShuoMing.liuCheng.bu3MiaoShu',
      'agent.wenBenS2.xiaoshuo.qiShiYe.wanFaShuoMing.liuCheng.bu4BiaoTi',
      'agent.wenBenS2.xiaoshuo.qiShiYe.wanFaShuoMing.liuCheng.bu4MiaoShu',
      'agent.wenBenS2.xiaoshuo.qiShiYe.wanFaShuoMing.liuCheng.bu5BiaoTi',
      'agent.wenBenS2.xiaoshuo.qiShiYe.wanFaShuoMing.liuCheng.bu5MiaoShu',
      'agent.wenBenS2.xiaoshuo.qiShiYe.wanFaShuoMing.liuCheng.bu6BiaoTi',
      'agent.wenBenS2.xiaoshuo.qiShiYe.wanFaShuoMing.liuCheng.bu6MiaoShu',
    ],
    icons: [
      {
        attrs: {
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M17 3a2.4 2.4 0 0 1 3.4 3.4L7.5 19.3 3 21l1.7-4.5L17 3z',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
            },
          },
        ],
      },
    ],
  },
  zhiyuancanmous2: {
    variant: 'zhiyuancanmou',
    scope: 'data-v-0dafcc7f',
    accent: '217, 119, 6',
    caps: {
      maxImages: 9,
      maxDocuments: 5,
      maxFiles: 9,
    },
    title: 'agent.wenBenS2.zhiyuancanmou.ruKou.mingCheng',
    badge: 'agent.wenBenS2.zhiyuancanmou.qiShiYe.badgeWenAn',
    placeholder: 'agent.wenBenS2.zhiyuancanmou.qiShiYe.shuRuZhanWei',
    heading: 'agent.wenBenS2.zhiyuancanmou.qiShiYe.caoZuoQu.biaoTi',
    description: 'agent.wenBenS2.zhiyuancanmou.qiShiYe.caoZuoQu.fuBiaoTi',
    materialLabel: 'agent.wenBenS2.zhiyuancanmou.qiShiYe.benRenZhaoPian',
    materialHint: 'agent.wenBenS2.zhiyuancanmou.qiShiYe.shangChuanTiShi',
    empty: 'agent.wenBenS2.zhiyuancanmou.qiShiYe.kongNeiRongJingGao',
    capabilities: [
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.nengLiTiao.suoLian',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.nengLiTiao.zhenShi',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.nengLiTiao.duoJi',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.nengLiTiao.piLiang',
    ],
    fields: [
      {
        id: 'type',
        label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.leiXing.biaoTi',
        options: [
          {
            value: '志愿方案咨询',
            label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.leiXingXiang.fangAn',
            hint: 'agent.wenBenS2.zhiyuancanmou.canShuQu.leiXingXiang.fangAnTiShi',
          },
          {
            value: '专业与就业解读',
            label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.leiXingXiang.zhuanYe',
            hint: 'agent.wenBenS2.zhiyuancanmou.canShuQu.leiXingXiang.zhuanYeTiShi',
          },
          {
            value: '规则与流程科普',
            label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.leiXingXiang.guiZe',
            hint: 'agent.wenBenS2.zhiyuancanmou.canShuQu.leiXingXiang.guiZeTiShi',
          },
          {
            value: '选科规划',
            label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.leiXingXiang.xuanKe',
            hint: 'agent.wenBenS2.zhiyuancanmou.canShuQu.leiXingXiang.xuanKeTiShi',
          },
        ],
        multiple: false,
      },
      {
        id: 'size',
        label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMo.biaoTi',
        options: [],
        multiple: false,
      },
      {
        id: 'province',
        label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.shengFen.biaoTi',
        options: [
          {
            value: '四川',
            label:
              'agent.wenBenS2.zhiyuancanmou.canShuQu.shengFenXiang.siChuan',
          },
          {
            value: '河南',
            label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.shengFenXiang.heNan',
          },
          {
            value: '广东',
            label:
              'agent.wenBenS2.zhiyuancanmou.canShuQu.shengFenXiang.guangDong',
          },
          {
            value: '山东',
            label:
              'agent.wenBenS2.zhiyuancanmou.canShuQu.shengFenXiang.shanDong',
          },
          {
            value: '河北',
            label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.shengFenXiang.heBei',
          },
          {
            value: '湖南',
            label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.shengFenXiang.huNan',
          },
          {
            value: '安徽',
            label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.shengFenXiang.anHui',
          },
          {
            value: '江苏',
            label:
              'agent.wenBenS2.zhiyuancanmou.canShuQu.shengFenXiang.jiangSu',
          },
        ],
        multiple: false,
        placeholder: 'agent.wenBenS2.zhiyuancanmou.canShuQu.shengFenZhanWei',
      },
      {
        id: 'identity',
        label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.shenFen.biaoTi',
        options: [
          {
            value: '应届高三',
            label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.shenFenXiang.gaoSan',
          },
          {
            value: '高二提前规划',
            label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.shenFenXiang.gaoEr',
          },
          {
            value: '复读生',
            label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.shenFenXiang.fuDu',
          },
          {
            value: '家长代问',
            label:
              'agent.wenBenS2.zhiyuancanmou.canShuQu.shenFenXiang.jiaZhang',
          },
        ],
        multiple: false,
      },
    ],
    sizes: {
      志愿方案咨询: [
        {
          value: '3份',
          label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMoDang.fangAn1',
        },
        {
          value: '4份',
          label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMoDang.fangAn2',
        },
        {
          value: '5份',
          label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMoDang.fangAn3',
        },
      ],
      专业与就业解读: [
        {
          value: '2份',
          label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMoDang.zhuanYe1',
        },
        {
          value: '3份',
          label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMoDang.zhuanYe2',
        },
        {
          value: '4份',
          label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMoDang.zhuanYe3',
        },
      ],
      规则与流程科普: [
        {
          value: '1份',
          label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMoDang.guiZe1',
        },
        {
          value: '2份',
          label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMoDang.guiZe2',
        },
        {
          value: '3份',
          label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMoDang.guiZe3',
        },
      ],
      选科规划: [
        {
          value: '2份',
          label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMoDang.xuanKe1',
        },
        {
          value: '3份',
          label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMoDang.xuanKe2',
        },
        {
          value: '4份',
          label: 'agent.wenBenS2.zhiyuancanmou.canShuQu.guiMoDang.xuanKe3',
        },
      ],
    },
    help: [
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.wanFaShuoMing.liuCheng.bu1BiaoTi',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.wanFaShuoMing.liuCheng.bu1MiaoShu',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.wanFaShuoMing.liuCheng.bu2BiaoTi',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.wanFaShuoMing.liuCheng.bu2MiaoShu',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.wanFaShuoMing.liuCheng.bu3BiaoTi',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.wanFaShuoMing.liuCheng.bu3MiaoShu',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.wanFaShuoMing.liuCheng.bu4BiaoTi',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.wanFaShuoMing.liuCheng.bu4MiaoShu',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.wanFaShuoMing.liuCheng.bu5BiaoTi',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.wanFaShuoMing.liuCheng.bu5MiaoShu',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.wanFaShuoMing.liuCheng.bu6BiaoTi',
      'agent.wenBenS2.zhiyuancanmou.qiShiYe.wanFaShuoMing.liuCheng.bu6MiaoShu',
    ],
    icons: [
      {
        attrs: {
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M13 2L3 14h7l-1 8 11-13h-7l1-7z',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M22 10L12 5 2 10l10 5 10-5z',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M22 10v6',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '12',
              r: '9',
            },
          },
          {
            tag: 'path',
            attrs: {
              d: 'M12 7v5l3 3',
            },
          },
        ],
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z',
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
      },
      {
        attrs: {
          class: 'sts2-rukou-icon',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2',
            },
          },
          {
            tag: 'circle',
            attrs: {
              cx: '12',
              cy: '7',
              r: '4',
            },
          },
        ],
      },
    ],
  },
}

export function isSourceTextAgentId(id: string): boolean {
  return Object.hasOwn(SOURCE_TEXT_FORMS, id)
}
