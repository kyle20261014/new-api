export interface ReportPreview {
  jieDuan: '解析' | '规划' | '抽取' | '核验' | '撰写' | '完成'
  zhuangTai: string
  wenDang: { id: number; xuHao: number; yeShu: number; leiXing: string }[]
  kuai: {
    id: number
    wenDangId: number
    zhuangTai: string
    shuJu: number
    faXian: number
  }[]
  zhengJu: number
  chongTu: number
  zhuanXie: number
  tick: number
}

// Public QiShiYe I/L marketing animation; never document extraction or billing data.
export function createReportPreview(): ReportPreview {
  let id = 1
  return {
    jieDuan: '解析',
    zhuangTai: '',
    tick: 0,
    zhengJu: 0,
    chongTu: 0,
    zhuanXie: 0,
    wenDang: [
      { id: 1, xuHao: 1, yeShu: 286, leiXing: 'pdf' },
      { id: 2, xuHao: 2, yeShu: 198, leiXing: 'pdf' },
      { id: 3, xuHao: 3, yeShu: 4, leiXing: 'xlsx' },
    ],
    kuai: [44, 32, 12].flatMap((count, index) =>
      Array.from({ length: count }, () => ({
        id: id++,
        wenDangId: index + 1,
        zhuangTai: '待抽取',
        shuJu: 0,
        faXian: 0,
      }))
    ),
  }
}

export function reportSceneState(state: ReportPreview) {
  return {
    jieDuan: state.jieDuan,
    zhuangTai: state.zhuangTai,
    wenDang: state.wenDang,
    kuai: state.kuai,
    zhengJu: state.zhengJu,
    chongTu: state.chongTu,
    zhuanXie: state.zhuanXie,
  }
}

export function advanceReportPreview(
  previous: ReportPreview,
  random = Math.random
): ReportPreview {
  const next = { ...previous, tick: previous.tick + 1 }
  if (next.jieDuan === '解析' && next.tick > 6) next.jieDuan = '抽取'
  if (next.jieDuan === '抽取') {
    next.kuai = previous.kuai.map((item) => ({ ...item }))
    for (const item of next.kuai.filter(
      (item) => item.zhuangTai === '抽取中'
    )) {
      if (random() < 0.45) {
        item.zhuangTai = random() < 0.03 ? '失败' : '已完成'
        item.shuJu = Math.floor(random() * 6)
        item.faXian = 1 + Math.floor(random() * 3)
        next.zhengJu += item.shuJu + item.faXian
      }
    }
    const active = next.kuai.filter(
      (item) => item.zhuangTai === '抽取中'
    ).length
    for (const item of next.kuai
      .filter((item) => item.zhuangTai === '待抽取')
      .slice(0, Math.max(0, 5 - active))) {
      item.zhuangTai = '抽取中'
    }
    if (
      !next.kuai.some(
        (item) => item.zhuangTai === '待抽取' || item.zhuangTai === '抽取中'
      )
    ) {
      next.jieDuan = '核验'
      next.tick = 0
    }
  } else if (next.jieDuan === '核验') {
    if (next.tick === 3) next.chongTu = 3
    if (next.tick > 10) {
      next.jieDuan = '撰写'
      next.tick = 0
    }
  } else if (next.jieDuan === '撰写') {
    next.zhuanXie = Math.min(1, previous.zhuanXie + 0.07)
    if (next.zhuanXie >= 1) {
      next.jieDuan = '完成'
      next.tick = 0
    }
  } else if (next.jieDuan === '完成' && next.tick > 12) {
    return createReportPreview()
  }
  return next
}
