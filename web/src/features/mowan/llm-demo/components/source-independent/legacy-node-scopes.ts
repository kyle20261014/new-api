const SCOPES: Record<string, Record<string, string>> = {
  dianshang: {
    TanChuang_PeiZhi: 'data-v-cf3548b2',
    JieDian_ZhiXingZhuangTai: 'data-v-8042c03c',
    JieDian_DoneToggle: 'data-v-84fbe07a',
    JieDian_XiaoShouPingTaiFenXi: 'data-v-45d7386a',
    JieDian_FanKuiShuRu: 'data-v-bcd3dc0c',
    JieDian_ShangPinFenXi: 'data-v-1ca219ac',
    JieDian_BuChongZiLiao: 'data-v-3a5f3895',
    JieDian_TuPianFenXi: 'data-v-34ef8203',
    JieDian_ChuTuFangAn: 'data-v-a8203e6e',
    JieDian_MoXingXuanZe: 'data-v-e7d13cec',
    JieDian_TuPianPiChuLi: 'data-v-f0e2beba',
    JieDianMianBan: 'data-v-51c9615f',
    dianshang: 'data-v-b40941d4',
    CanKaoTu: 'data-v-c16610c0',
    ShuRuKuang: 'data-v-46b6b89f',
    ShuRuQu: 'data-v-417c2dd3',
  },
  dianshangshipin: {
    JieDian_ZhiXingZhuangTai: 'data-v-ddb1ebaf',
    JieDian_FanKuiShuRu: 'data-v-f108ed27',
    JieDian_ShangPinFenXi: 'data-v-2a09d5fc',
    JieDian_DoneToggle: 'data-v-4b55bb6d',
    JieDian_XiaoShouPingTaiFenXi: 'data-v-be476472',
    JieDian_BuChongZiLiao: 'data-v-27a498fa',
    JieDian_TuPianFenXi: 'data-v-0d17599c',
    JieDian_ShiPinFangAn: 'data-v-91032b77',
    JieDian_MoXingXuanZe: 'data-v-a24a577b',
    JieDian_ShouZhenTu: 'data-v-da61f028',
    JieDian_ShiPinShengCheng: 'data-v-7bf4158f',
    JieDian_CanKaoGuiHua: 'data-v-8da9157c',
    JieDian_CanKaoShengCheng: 'data-v-64c952d3',
    JieDian_CanKaoFenXi: 'data-v-82b77e9b',
    JieDian_CanKaoShiPin: 'data-v-fd73b92d',
    JieDianMianBan: 'data-v-1345d504',
    TanChuang_PeiZhi: 'data-v-6d85ae42',
    dianshangshipin: 'data-v-e277cd91',
    CanKaoTu: 'data-v-c16610c0',
    ShuRuKuang: 'data-v-46b6b89f',
    ShuRuQu: 'data-v-417c2dd3',
  },
  tongyongyijianshengtu: {
    TanChuang_PeiZhi: 'data-v-18d5dc76',
    JieDian_ZhiXingZhuangTai: 'data-v-c0896ac5',
    JieDian_FanKuiShuRu: 'data-v-3ea20b7f',
    JieDian_ShangPinFenXi: 'data-v-9591107b',
    JieDian_BuChongZiLiao: 'data-v-4ac59ff6',
    JieDian_TuPianFenXi: 'data-v-3a09ad6a',
    JieDian_ChuTuFangAn: 'data-v-1ae6e4cd',
    JieDian_MoXingXuanZe: 'data-v-0a806c99',
    JieDian_TuPianPiChuLi: 'data-v-1333aa42',
    JieDianMianBan: 'data-v-9adb6102',
    tongyongyijianshengtu: 'data-v-3d5d9120',
    CanKaoTu: 'data-v-c16610c0',
    ShuRuKuang: 'data-v-46b6b89f',
    ShuRuQu: 'data-v-417c2dd3',
  },
}
export function legacyScope(
  id: string,
  component: string
): Record<string, string> {
  const value = SCOPES[id]?.[component]
  return value ? { [value]: '' } : {}
}

const NODE_ROOTS: Record<string, Record<string, string>> = {
  dianshang: {
    JieDian_XiaoShouPingTaiFenXi: 'platform-analysis-node',
    JieDian_ShangPinFenXi: 'shangpin-fenxi-node',
    JieDian_BuChongZiLiao: 'buchong-ziliao-node',
    JieDian_TuPianFenXi: 'tupian-fenxi-node',
    JieDian_ChuTuFangAn: 'chutu-fangan-node',
    JieDian_MoXingXuanZe: 'moxing-xuanze-node',
    JieDian_TuPianPiChuLi: 'tupian-pichulli-node',
  },
  dianshangshipin: {
    JieDian_ShangPinFenXi: 'shangpin-fenxi-node',
    JieDian_XiaoShouPingTaiFenXi: 'platform-analysis-node',
    JieDian_BuChongZiLiao: 'buchong-ziliao-node',
    JieDian_TuPianFenXi: 'tupian-fenxi-node',
    JieDian_ShiPinFangAn: 'shipin-fangan-node',
    JieDian_MoXingXuanZe: 'moxing-xuanze-node',
    JieDian_ShouZhenTu: 'szt-node',
    JieDian_ShiPinShengCheng: 'ssc-node',
    JieDian_CanKaoGuiHua: 'ckg-node',
    JieDian_CanKaoShengCheng: 'cks-node',
    JieDian_CanKaoFenXi: 'ckf-node',
    JieDian_CanKaoShiPin: 'ssc-node',
  },
  tongyongyijianshengtu: {
    JieDian_ShangPinFenXi: 'shangpin-fenxi-node',
    JieDian_BuChongZiLiao: 'buchong-ziliao-node',
    JieDian_TuPianFenXi: 'tupian-fenxi-node',
    JieDian_ChuTuFangAn: 'chutu-fangan-node',
    JieDian_MoXingXuanZe: 'moxing-xuanze-node',
    JieDian_TuPianPiChuLi: 'tupian-pichulli-node',
  },
}
export function legacyNodeClass(id: string, component: string) {
  return NODE_ROOTS[id]?.[component] ?? 'legacy-node'
}
