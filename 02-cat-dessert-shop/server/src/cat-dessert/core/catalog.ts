// AUTO-SYNCED FROM shared/cat-dessert-core/catalog.ts — DO NOT EDIT DIRECTLY (run `node scripts/sync-shared.mjs`)
/**
 * 《猫猫甜品屋》全量物品目录、合成链、母体配置、店铺 5 区域、6 只猫咪、成就与每日确定性配置
 * 最大程度复用原项目 catalog.js 成熟数值与设定，零平台耦合。
 */
import type {
  AchievementDef,
  AreaDef,
  CardDailyDemoConfig,
  CardDailyDemoTile,
  CatDef,
  ChainCode,
  ChainMeta,
  DailyMenu,
  GeneratorDef,
  GeneratorId,
  ItemDef,
  MealSlotDef,
  PhotoFilterDef,
  PhotoStickerDef,
  ShareTemplateDef,
  ShopTitleDef,
  VipCustomerDef,
} from './types';

export const BOARD_COLS = 6;
export const BOARD_ROWS = 7;
export const BOARD_SIZE = BOARD_COLS * BOARD_ROWS;

/** 高精水彩图集 sprites.png（7列×4行，每格 128×128）的固定排列顺序 */
export const WATERCOLOR_SPRITE_ORDER: readonly string[] = [
  'G1', 'G2', 'A1', 'A2', 'A3', 'A4', 'A5',
  'A6', 'A7', 'B1', 'B2', 'B3', 'B4', 'B5',
  'B6', 'E1', 'E2', 'E3', 'C1', 'C2', 'C3',
  'C4', 'C5', 'C6', 'S1', 'T1', 'T2', 'T3',
];

export const WATERCOLOR_SPRITE_SLOT: Record<string, { col: number; row: number }> = Object.fromEntries(
  WATERCOLOR_SPRITE_ORDER.map((id, idx) => [id, { col: idx % 7, row: Math.floor(idx / 7) }]),
);

export const ITEMS: Record<string, ItemDef> = {
  // 链 A：烘焙烤箱链（7 阶）
  A1: { id: 'A1', chain: 'A', level: 1, maxLevel: 7, name: '麦香面团', sellCoin: 2, starVal: 4, gen: 'G1', next: 'A2', color: '#F3D299', accent: '#FFF6E3' },
  A2: { id: 'A2', chain: 'A', level: 2, maxLevel: 7, name: '羊角可颂', sellCoin: 4, starVal: 8, gen: 'G1', next: 'A3', color: '#E39A49', accent: '#F8D49A' },
  A3: { id: 'A3', chain: 'A', level: 3, maxLevel: 7, name: '焦糖蛋挞', sellCoin: 9, starVal: 16, gen: 'G1', next: 'A4', color: '#F2B84B', accent: '#A65424' },
  A4: { id: 'A4', chain: 'A', level: 4, maxLevel: 7, name: '肉桂苹果派', sellCoin: 18, starVal: 32, gen: 'G1', next: 'A5', color: '#D9863B', accent: '#C8553D' },
  A5: { id: 'A5', chain: 'A', level: 5, maxLevel: 7, name: '提拉米苏杯', sellCoin: 38, starVal: 62, gen: 'G1', next: 'A6', color: '#8A5A44', accent: '#FFF8ED' },
  A6: { id: 'A6', chain: 'A', level: 6, maxLevel: 7, name: '焦糖布蕾千层', sellCoin: 78, starVal: 115, gen: 'G1', next: 'A7', color: '#E8A856', accent: '#9E4B23' },
  A7: { id: 'A7', chain: 'A', level: 7, maxLevel: 7, name: '皇冠猫耳大蛋糕', sellCoin: 160, starVal: 210, gen: 'G1', next: null, color: '#FFF4E4', accent: '#F07C8C' },

  // 链 B：精品咖啡饮品链（6 阶）
  B1: { id: 'B1', chain: 'B', level: 1, maxLevel: 6, name: '烘焙咖啡豆', sellCoin: 2, starVal: 4, gen: 'G2', next: 'B2', color: '#7D4E38', accent: '#B07B5E' },
  B2: { id: 'B2', chain: 'B', level: 2, maxLevel: 6, name: '意式浓缩液', sellCoin: 4, starVal: 8, gen: 'G2', next: 'B3', color: '#6D422E', accent: '#D8A474' },
  B3: { id: 'B3', chain: 'B', level: 3, maxLevel: 6, name: '丝绒拿铁', sellCoin: 9, starVal: 16, gen: 'G2', next: 'B4', color: '#C28D62', accent: '#FFF9F0' },
  B4: { id: 'B4', chain: 'B', level: 4, maxLevel: 6, name: '焦糖玛奇朵', sellCoin: 18, starVal: 34, gen: 'G2', next: 'B5', color: '#B57B4C', accent: '#F2C179' },
  B5: { id: 'B5', chain: 'B', level: 5, maxLevel: 6, name: '宇治抹茶猫爪拿铁', sellCoin: 40, starVal: 68, gen: 'G2', next: 'B6', color: '#7BB68D', accent: '#FFFBF5' },
  B6: { id: 'B6', chain: 'B', level: 6, maxLevel: 6, name: '云朵拉花下午茶', sellCoin: 88, starVal: 130, gen: 'G2', next: null, color: '#9CC7B2', accent: '#FFE6B8' },

  // 链 C：草莓莓果甜点链（6 阶，双母体副产物）
  C1: { id: 'C1', chain: 'C', level: 1, maxLevel: 6, name: '新鲜红草莓', sellCoin: 2, starVal: 5, gen: 'G1', next: 'C2', color: '#EB5E74', accent: '#7CB798' },
  C2: { id: 'C2', chain: 'C', level: 2, maxLevel: 6, name: '草莓果酱罐', sellCoin: 5, starVal: 10, gen: 'G1', next: 'C3', color: '#E86A7E', accent: '#FFD6DF' },
  C3: { id: 'C3', chain: 'C', level: 3, maxLevel: 6, name: '草莓雪媚娘', sellCoin: 11, starVal: 20, gen: 'G1', next: 'C4', color: '#FFF5F7', accent: '#EE6980' },
  C4: { id: 'C4', chain: 'C', level: 4, maxLevel: 6, name: '法式草莓水果塔', sellCoin: 24, starVal: 40, gen: 'G1', next: 'C5', color: '#E8A555', accent: '#EB5E74' },
  C5: { id: 'C5', chain: 'C', level: 5, maxLevel: 6, name: '粉红马卡龙礼盒', sellCoin: 52, starVal: 80, gen: 'G1', next: 'C6', color: '#F59BB0', accent: '#A6D8B8' },
  C6: { id: 'C6', chain: 'C', level: 6, maxLevel: 6, name: '梦幻草莓巴菲塔', sellCoin: 112, starVal: 155, gen: 'G1', next: null, color: '#F48297', accent: '#FFF4DE' },

  // 纪念甜品（第 20 枚图鉴，全店满级解锁）
  S1: { id: 'S1', chain: 'S', level: 1, maxLevel: 1, name: '猫猫庆典三层蛋糕', sellCoin: 0, starVal: 0, gen: null, next: null, color: '#FFE9C6', accent: '#F07C8C', commemorative: true },

  // 母体生成器（不可卖）
  G1: { id: 'G1', chain: 'G', level: 1, maxLevel: 3, name: '复古法式烤箱', sellCoin: 0, starVal: 0, isGenerator: true, color: '#E89B4C', accent: '#FFF1D6' },
  G2: { id: 'G2', chain: 'G', level: 1, maxLevel: 3, name: '奶油意式咖啡机', sellCoin: 0, starVal: 0, isGenerator: true, color: '#7CB798', accent: '#E8F7EE' },

  // 辅助链 E：回体奶瓶（点击使用，不可卖）
  E1: { id: 'E1', chain: 'E', level: 1, maxLevel: 3, name: '小猫奶瓶', sellCoin: 0, starVal: 0, isConsumable: true, consumeType: 'energy', value: 10, next: 'E2', color: '#FFFDF8', accent: '#8CC5E8' },
  E2: { id: 'E2', chain: 'E', level: 2, maxLevel: 3, name: '鲜奶壶', sellCoin: 0, starVal: 0, isConsumable: true, consumeType: 'energy', value: 25, next: 'E3', color: '#FFFDF8', accent: '#6DB1DE' },
  E3: { id: 'E3', chain: 'E', level: 3, maxLevel: 3, name: '满格奶桶', sellCoin: 0, starVal: 0, isConsumable: true, consumeType: 'energy', value: 60, next: null, color: '#FFFDF8', accent: '#4C9ED4' },

  // 辅助链 T：装潢星罐（点击使用，不可卖）
  T1: { id: 'T1', chain: 'T', level: 1, maxLevel: 3, name: '铜星糖', sellCoin: 0, starVal: 0, isConsumable: true, consumeType: 'star', value: 5, next: 'T2', color: '#F4C361', accent: '#FFF2C2' },
  T2: { id: 'T2', chain: 'T', level: 2, maxLevel: 3, name: '银星罐', sellCoin: 0, starVal: 0, isConsumable: true, consumeType: 'star', value: 12, next: 'T3', color: '#F5B841', accent: '#FFF5D1' },
  T3: { id: 'T3', chain: 'T', level: 3, maxLevel: 3, name: '金星礼罐', sellCoin: 0, starVal: 0, isConsumable: true, consumeType: 'star', value: 30, next: null, color: '#F09D2B', accent: '#FFF9DF' },
};

export const CHAINS: Record<'A' | 'B' | 'C' | 'E' | 'T', string[]> = {
  A: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'],
  B: ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'],
  C: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'],
  E: ['E1', 'E2', 'E3'],
  T: ['T1', 'T2', 'T3'],
};

export const DEX_IDS: string[] = [...CHAINS.A, ...CHAINS.B, ...CHAINS.C, 'S1'];

export const CHAIN_META: Record<'A' | 'B' | 'C' | 'S', ChainMeta> = {
  A: { label: '烘焙烤箱线', badge: '烘焙', color: '#E89B4C', genId: 'G1', genName: '复古法式烤箱' },
  B: { label: '精品咖啡线', badge: '咖啡', color: '#7CB798', genId: 'G2', genName: '奶油意式咖啡机' },
  C: { label: '草莓莓果线', badge: '草莓', color: '#F07C8C', genId: 'G1', genName: '烤箱/咖啡机副产' },
  S: { label: '庆典纪念', badge: '纪念', color: '#D98E4E', genId: null, genName: '全店满级赠送' },
};

export const GENERATORS: Record<GeneratorId, GeneratorDef> = {
  G1: {
    id: 'G1',
    name: '复古法式烤箱',
    mainChain: 'A',
    levels: [
      { lv: 1, cap: 18, regenMs: 8000, drops: [['A1', 62], ['A2', 10], ['C1', 24], ['C2', 4]] },
      { lv: 2, cap: 24, regenMs: 6000, drops: [['A1', 54], ['A2', 16], ['C1', 22], ['C2', 8]] },
      { lv: 3, cap: 30, regenMs: 5000, drops: [['A1', 44], ['A2', 22], ['A3', 4], ['C1', 20], ['C2', 10]] },
    ],
  },
  G2: {
    id: 'G2',
    name: '奶油意式咖啡机',
    mainChain: 'B',
    levels: [
      { lv: 1, cap: 16, regenMs: 8000, drops: [['B1', 66], ['B2', 12], ['C1', 18], ['C2', 4]] },
      { lv: 2, cap: 22, regenMs: 6000, drops: [['B1', 56], ['B2', 20], ['C1', 16], ['C2', 8]] },
      { lv: 3, cap: 28, regenMs: 5000, drops: [['B1', 46], ['B2', 24], ['B3', 4], ['C1', 16], ['C2', 10]] },
    ],
  },
};

export const AREAS: AreaDef[] = [
  {
    index: 0,
    name: '落地橱窗与门面',
    lv0: '积灰旧木窗与歪斜店牌',
    lv1: { cost: 25, title: '奶油法式拱形窗', desc: '装上暖阳拱窗与原木招牌，解锁蓝白猫「奶泡」', unlockCat: 2, perk: '解锁猫猫 #2 奶泡' },
    lv2: { cost: 45, title: '焦糖条纹遮阳棚', desc: '法式条纹雨棚 + 白纱窗帘 + 窗台盆栽', perk: '橱窗高级质感升级' },
  },
  {
    index: 1,
    name: '中央法式甜品柜',
    lv0: '空荡褪色旧木桌',
    lv1: { cost: 60, title: '弧形玻璃甜品柜', desc: '自动陈列已解锁甜品，烤箱升 Lv.2 + 冰箱扩至 6 格', unlockCat: 3, perk: '烤箱 Lv.2 · 冰箱 6 格 · 解锁布丁' },
    lv2: { cost: 90, title: '鎏金三层甜品塔', desc: '暖黄灯带 + 小黑板今日特供', perk: '甜品柜高级陈列升级' },
  },
  {
    index: 2,
    name: '露天花园猫爬架',
    lv0: '杂草露台与空花盆',
    lv1: { cost: 110, title: '原木三层猫爬架', desc: '剑麻抓柱与观景跳台，咖啡机升 Lv.2', unlockCat: 4, perk: '咖啡机 Lv.2 · 解锁摩卡' },
    lv2: { cost: 150, title: '藤编双人下午茶', desc: '奶油遮阳伞 + 铃兰草莓花境', perk: '花园打卡场景升级' },
  },
  {
    index: 3,
    name: '复古烘焙手冲角',
    lv0: '简陋折叠铁桌',
    lv1: { cost: 180, title: '奶油珐琅烘焙岛台', desc: '壁挂手冲杯架，烤箱升 Lv.3 + 冰箱扩至 8 格', unlockCat: 5, perk: '烤箱 Lv.3 · 冰箱 8 格 · 解锁雪球' },
    lv2: { cost: 220, title: '黄铜黑胶留声机', desc: '旋转唱片与音符微粒氛围', perk: '氛围动效升级' },
  },
  {
    index: 4,
    name: '阁楼猫窝与灯海',
    lv0: '昏暗顶梁与旧吊线',
    lv1: { cost: 260, title: '云朵软垫空中猫窝', desc: '暖色布艺吊灯，咖啡机升 Lv.3', unlockCat: 6, perk: '咖啡机 Lv.3 · 解锁草莓糖' },
    lv2: { cost: 320, title: '全店星空灯海盛典', desc: '盛典灯串全亮，赠纪念甜品「猫猫庆典三层蛋糕」', perk: '解锁纪念甜品 S1' },
  },
];

export const CATS: CatDef[] = [
  {
    id: 1,
    name: '蛋挞',
    breed: '橘白虎斑 · 首席试吃官',
    bodyColor: '#F3A852',
    bellyColor: '#FFF8EE',
    stripeColor: '#D67C2B',
    eyeColor: '#5B3E31',
    accessory: 'chef_hat',
    homePos: { x: 0.24, y: 0.72 },
    story: [
      '你推开旧店门时，这只圆滚滚的橘猫早已霸占了唯一完好的烘焙垫。',
      '它歪着头嗅了嗅刚烤出的黄油香气，轻轻发出呼噜声。',
      '「蛋挞」正式上任首席试吃官！摸摸它可以回复体力哦~',
    ],
    barks: ['刚烤的可颂分我一口嘛~', '呼噜呼噜，黄油香打满分！', '今天也要开心烘焙呀'],
  },
  {
    id: 2,
    name: '奶泡',
    breed: '蓝白英短 · 拉花小学徒',
    bodyColor: '#9EAAB5',
    bellyColor: '#FDFBF7',
    stripeColor: '#7B8894',
    eyeColor: '#C98A3C',
    accessory: 'mint_bow',
    homePos: { x: 0.44, y: 0.64 },
    story: [
      '新装好的法式拱窗外飘起小雨，一只蓝白猫怯生生敲了敲玻璃。',
      '喝完温牛奶后，它用毛茸茸的小脑袋蹭了你三下。',
      '「奶泡」决定留下来当拉花小学徒，每 15 分钟可摸摸回体 +5⚡！',
    ],
    barks: ['窗台晒太阳好舒服呀…', '围裙闻起来像香草奶泡！', '雨停啦，今天会有好多客人~'],
  },
  {
    id: 3,
    name: '布丁',
    breed: '暖色三花 · 柜台监工',
    bodyColor: '#FFF5E8',
    bellyColor: '#FFFBF5',
    stripeColor: '#EC9A49',
    patchColor: '#5A4035',
    eyeColor: '#5B3E31',
    accessory: 'berry_clip',
    homePos: { x: 0.60, y: 0.74 },
    story: [
      '玻璃甜品柜刚亮起暖灯，三花猫把粉鼻子贴在玻璃上哈出一团白雾。',
      '它绕着蛋挞转了两圈，郑重其事地按下一个小肉垫章。',
      '「布丁」成为柜台质检监工，随时督促你摆盘出片！',
    ],
    barks: ['这排蛋挞摆得超整齐，批准营业！', '叮咚！有新客人推门啦~', '草莓雪媚娘要放最显眼的位置！'],
  },
  {
    id: 4,
    name: '摩卡',
    breed: '重点色暹罗 · 咖啡总监',
    bodyColor: '#EFE2D0',
    bellyColor: '#F7EFE4',
    stripeColor: '#5C4338',
    eyeColor: '#5B8FB9',
    accessory: 'apron',
    homePos: { x: 0.78, y: 0.56 },
    story: [
      '它在露天猫爬架最高处冷眼观察了一周，终于被拿铁香气俘获。',
      '跳进怀里时还假装只是顺路歇脚。',
      '傲娇的「摩卡」加入小店，咖啡出品更有仪式感啦！',
    ],
    barks: ['勉强认可这杯拿铁的油脂厚度。', '才不是等你摸我，只是路过…', '抹茶猫爪拉花不错，加分。'],
  },
  {
    id: 5,
    name: '雪球',
    breed: '长毛纯白异瞳 · 门面担当',
    bodyColor: '#FFFFFF',
    bellyColor: '#FFFBF5',
    stripeColor: '#ECE4DA',
    eyeColor: '#6AA7D8',
    eyeColorRight: '#E09F3E',
    accessory: 'pink_ribbon',
    homePos: { x: 0.34, y: 0.78 },
    story: [
      '岛台留声机响起轻快圆舞曲，纯白长毛猫踩着猫步优雅穿过阳光。',
      '它在羊毛垫上揣好小手，眨了眨一蓝一琥珀的异瞳。',
      '「雪球」正式入驻，拍照模式颜值直接拉满！',
    ],
    barks: ['毛发蓬松，拍照才上镜哦。', '这首圆舞曲很配草莓塔呢~', '快帮我拍一张法式探店大片！'],
  },
  {
    id: 6,
    name: '草莓糖',
    breed: '银渐层团子 · 全店团宠',
    bodyColor: '#DDE2E8',
    bellyColor: '#FFFFFF',
    stripeColor: '#AEB7C2',
    eyeColor: '#5F9E7E',
    accessory: 'berry_cape',
    homePos: { x: 0.72, y: 0.76 },
    story: [
      '清晨送草莓的竹篮里突然探出两只毛茸茸的小耳朵。',
      '原来是偷躲进来的银渐层小奶猫，脸上还沾着一点点奶油！',
      '全店 6 只流浪猫集齐啦！阁楼灯海为你们亮起~',
    ],
    barks: ['我是小店长，要多夸夸我！', '阁楼的星星灯亮起来像梦一样！', '贴贴！今天也要甜度 100%！'],
  },
];

export const PHOTO_FILTERS: PhotoFilterDef[] = [
  { id: 0, name: '暖阳法式', tint: 'rgba(255, 232, 194, 0.14)', vignette: 'rgba(138, 92, 54, 0.14)' },
  { id: 1, name: '草莓胶片', tint: 'rgba(255, 204, 218, 0.16)', vignette: 'rgba(164, 88, 108, 0.13)' },
  { id: 2, name: '抹茶清晨', tint: 'rgba(216, 240, 224, 0.15)', vignette: 'rgba(72, 118, 92, 0.12)' },
  { id: 3, name: '星光夜店', tint: 'rgba(58, 74, 107, 0.22)', vignette: 'rgba(32, 42, 68, 0.22)' },
];

export const PHOTO_STICKERS: PhotoStickerDef[] = [
  { id: 0, text: '今日营业中', bg: '#FFF7E8', border: '#E89B4C', fg: '#5B3E31' },
  { id: 1, text: '猫猫督工中', bg: '#FFEBF0', border: '#F07C8C', fg: '#7A3443' },
  { id: 2, text: '刚出炉热乎', bg: '#FFF2DC', border: '#D9863B', fg: '#6B3D1C' },
  { id: 3, text: '甜度 100%', bg: '#FFE8EE', border: '#EB5E74', fg: '#802B3B' },
  { id: 4, text: '禁止偷吃!', bg: '#E9F6EE', border: '#7CB798', fg: '#2F5C45' },
  { id: 5, text: '草莓季限定', bg: '#FFF0F3', border: '#F07C8C', fg: '#8B3345' },
  { id: 6, text: '肉垫质检章', bg: '#FBF1E3', border: '#9C7A65', fg: '#5B3E31' },
  { id: 7, text: '来串门撸猫', bg: '#FFF8E6', border: '#E89B4C', fg: '#5B3E31' },
];

export const CAT_POSES: readonly string[] = ['打盹', '踩奶', '伸懒腰', '看甜品'];

export const SHARE_TEMPLATES: ShareTemplateDef[] = [
  {
    title: '我的猫猫甜品屋营业啦',
    content: '在「{shopName}」已收留 {cats}/6 只流浪猫店员，解锁 {dex}/20 款法式甜品！招牌「{signature}」刚出炉，快来看看我家小店~',
  },
  {
    title: '手搓治愈系猫猫甜品店',
    content: '一边二合做可颂蛋挞，一边看橘猫「蛋挞」在橱窗打盹踩奶太解压了！累计 {stars} 颗装潢星，今天又解锁「{signature}」~',
  },
  {
    title: '今日招牌{signature}出炉',
    content: '叮！刚在「{shopName}」亲手合出「{signature}」，奶油香气溢出屏幕，店里 {cats} 只小猫围着甜品柜转圈圈太可爱了~',
  },
  {
    title: '下班解压撸猫做甜品',
    content: '摸鱼五分钟直接上头！15 秒猫猫踩奶时间狂出甜品太爽啦，图鉴进度 {dex}/20，离全店星空灯海又近一步~',
  },
];

export const MEAL_SLOTS: MealSlotDef[] = [
  { id: 'morning', name: '早安暖茶', startHour: 7, endHour: 12, energy: 30, giftItem: 'E1', desc: '07:00–11:59 领取 +30⚡ & 奶瓶' },
  { id: 'afternoon', name: '午后甜点', startHour: 12, endHour: 18, energy: 30, giftItem: 'E1', desc: '12:00–17:59 领取 +30⚡ & 奶瓶' },
  { id: 'evening', name: '晚安热奶', startHour: 18, endHour: 24, energy: 30, giftItem: 'E1', desc: '18:00–23:59 领取 +30⚡ & 奶瓶' },
];

export const VIP_CUSTOMERS: VipCustomerDef[] = [
  { id: 'bear', name: '探店博主·栗子熊', tag: '2倍星', reqPool: ['A3', 'A4', 'B3', 'C3'] },
  { id: 'bunny', name: '甜品评委·奶油兔', tag: '2倍星', reqPool: ['B3', 'B4', 'C3', 'C4'] },
  { id: 'fox', name: '摄影达人·焦糖狐', tag: '2倍星', reqPool: ['A4', 'B4', 'C3', 'A3'] },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'mrg_10', title: '初次揉面', desc: '累计完成 10 次合成', metric: 'mrgSum', target: 10, star: 6, energy: 10, coin: 12 },
  { id: 'mrg_50', title: '合成小能手', desc: '累计完成 50 次合成', metric: 'mrgSum', target: 50, star: 12, energy: 20, coin: 22 },
  { id: 'mrg_150', title: '法式烘焙大师', desc: '累计完成 150 次合成', metric: 'mrgSum', target: 150, star: 22, energy: 30, coin: 40 },
  { id: 'web_5', title: '扫除蛛网', desc: '解开 5 格薄尘蛛网或挂锁', metric: 'webBrokenSum', target: 5, star: 6, energy: 10, coin: 15 },
  { id: 'web_14', title: '焕然一新', desc: '解开全部 14 格初始封锁', metric: 'webBrokenSum', target: 14, star: 18, energy: 25, coin: 35 },
  { id: 'ord_3', title: '开张大吉', desc: '累计交付 3 笔顾客订单', metric: 'ordSum', target: 3, star: 6, energy: 10, coin: 12 },
  { id: 'ord_15', title: '人气小店', desc: '累计交付 15 笔顾客订单', metric: 'ordSum', target: 15, star: 14, energy: 20, coin: 28 },
  { id: 'ord_40', title: '排队网红店', desc: '累计交付 40 笔顾客订单', metric: 'ordSum', target: 40, star: 26, energy: 35, coin: 55 },
  { id: 'ren_1', title: '首处翻新', desc: '完成 1 次店铺装潢升级', metric: 'areaProg', target: 1, star: 8, energy: 15, coin: 18 },
  { id: 'ren_5', title: '奶油装修控', desc: '完成 5 次店铺装潢升级', metric: 'areaProg', target: 5, star: 18, energy: 25, coin: 38 },
  { id: 'ren_10', title: '星空盛典开业', desc: '全部 5 大区域升至满级', metric: 'areaProg', target: 10, star: 40, energy: 50, coin: 80 },
  { id: 'cat_3', title: '猫猫收留所', desc: '收留 3 只流浪猫店员', metric: 'catCount', target: 3, star: 12, energy: 20, coin: 25 },
  { id: 'cat_6', title: '满屋呼噜声', desc: '集齐全部 6 只猫猫店员', metric: 'catCount', target: 6, star: 30, energy: 40, coin: 65 },
  { id: 'fever_1', title: '踩奶狂欢', desc: '触发 1 次猫猫踩奶时间', metric: 'feverSum', target: 1, star: 8, energy: 15, coin: 18 },
  { id: 'dex_10', title: '半壁甜品图鉴', desc: '解锁 10 款法式甜品图鉴', metric: 'dexCount', target: 10, star: 16, energy: 25, coin: 32 },
];

/** 店铺头衔（已清除原小红书专属称谓，保持温暖法式猫咖风格） */
export const SHOP_TITLES: ShopTitleDef[] = [
  { minAch: 0, title: '见习烘焙师' },
  { minAch: 2, title: '奶油甜品学徒' },
  { minAch: 5, title: '人气猫咖主理人' },
  { minAch: 8, title: '法式烘焙名厨' },
  { minAch: 11, title: '明星甜品店主' },
  { minAch: 14, title: '五星猫咖传奇' },
];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function nextRandom() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getBeijingDateKey(nowMs?: number): string {
  const ms = typeof nowMs === 'number' ? nowMs : Date.now();
  const bj = new Date(ms + 8 * 3600 * 1000);
  const y = bj.getUTCFullYear();
  const m = String(bj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(bj.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export function getBeijingHour(nowMs?: number): number {
  const ms = typeof nowMs === 'number' ? nowMs : Date.now();
  const bj = new Date(ms + 8 * 3600 * 1000);
  return bj.getUTCHours();
}

export function formatDateBadge(dateKey: string): string {
  if (!dateKey || dateKey.length !== 8) return '今日特供';
  return `${dateKey.slice(4, 6)}.${dateKey.slice(6, 8)} 金牌猫店长`;
}

export function getDailySpecialMenu(dateKey?: string): DailyMenu {
  const key = dateKey || getBeijingDateKey();
  const seed = Number(key) || 20261128;
  const rng = mulberry32(seed ^ 0x51a7f3);
  const themes = ['焦糖黄油季', '草莓奶油日', '午后手冲节', '猫爪拿铁日', '法式千层祭', '暖阳烘焙日'];
  const theme = themes[Math.floor(rng() * themes.length)];
  const poolA = ['A3', 'A4', 'A4', 'A5'];
  const poolB = ['B3', 'B4', 'B4', 'B5'];
  const poolC = ['C3', 'C4', 'C4'];
  const reqA = poolA[Math.floor(rng() * poolA.length)];
  const reqB = poolB[Math.floor(rng() * poolB.length)];
  const reqC = poolC[Math.floor(rng() * poolC.length)];
  return {
    dateKey: key,
    theme,
    stampLabel: formatDateBadge(key),
    reqs: [reqA, reqB, reqC],
    rewardStar: 55,
    rewardEnergy: 25,
  };
}

export function getDexDiscoveryReward(itemId: string): { star: number; energy: number; coin: number } {
  const def = ITEMS[itemId];
  if (!def) return { star: 3, energy: 0, coin: 8 };
  if (def.commemorative || def.level >= 6) return { star: 12, energy: 20, coin: 24 };
  if (def.level >= 4) return { star: 6, energy: 10, coin: 14 };
  return { star: 3, energy: 0, coin: 8 };
}

export function getChainList(itemId: string): string[] {
  const def = ITEMS[itemId];
  if (!def) return [];
  const list = CHAINS[def.chain as keyof typeof CHAINS];
  return list ? list.slice() : [];
}

function makeDemoTile(slotIndex: number, itemId: string): CardDailyDemoTile {
  const def = ITEMS[itemId] || ITEMS.A1;
  const slot = WATERCOLOR_SPRITE_SLOT[def.id] || { col: 2, row: 0 };
  return {
    slotIndex,
    itemId: def.id,
    name: def.name,
    level: def.level,
    chain: def.chain as ChainCode,
    color: def.color,
    accent: def.accent,
    spriteCol: slot.col,
    spriteRow: slot.row,
  };
}

/**
 * 兴趣卡卡面「帮小猫合出今日招牌甜品」两步轻互动配方（基于北京时间日期确定性轮换 A/B/C 三条甜品链）
 * 用户在 4 格迷你烘焙盘上通过 2 次点击配对即可体验完整 Merge-2 升级闭环：
 * - 第 1 步：选两枚 Lv.1 食材 -> 合出 Lv.2（盘上原本已备好 1 枚 Lv.2 与 1 枚装饰干扰食材）
 * - 第 2 步：选两枚 Lv.2 甜品 -> 合出 Lv.3 今日招牌甜品 + 猫咪欢呼 + 领取开店迎新礼
 */
export function getCardDailyDemoConfig(dateKey?: string): CardDailyDemoConfig {
  const key = dateKey || getBeijingDateKey();
  const seed = Number(key) || 20261207;
  const variant = seed % 3;

  const presets: Array<{
    theme: string;
    catId: number;
    lv1: string;
    lv2: string;
    lv3: string;
    decoy: string;
    bark1: string;
    bark2: string;
    quote: string;
  }> = [
    {
      theme: '法式焦糖烘焙日',
      catId: 1,
      lv1: 'A1',
      lv2: 'A2',
      lv3: 'A3',
      decoy: 'C1',
      bark1: '叮咚！面团变身金黄羊角可颂啦，再合两枚可颂吧~',
      bark2: '呼噜呼噜！刚出炉的焦糖蛋挞香晕我啦！',
      quote: '蛋挞打满分！迎新礼 +20★ +15⚡ 已存入你的小店',
    },
    {
      theme: '午后丝绒拿铁日',
      catId: 2,
      lv1: 'B1',
      lv2: 'B2',
      lv3: 'B3',
      decoy: 'A1',
      bark1: '醇香意式浓缩萃好啦，两杯浓缩合出丝绒拿铁！',
      bark2: '奶泡拉出爱心啦，这杯拿铁太治愈了~',
      quote: '奶泡竖起大拇指！迎新礼 +20★ +15⚡ 已存入你的小店',
    },
    {
      theme: '粉红草莓甜点日',
      catId: 3,
      lv1: 'C1',
      lv2: 'C2',
      lv3: 'C3',
      decoy: 'B1',
      bark1: '酸甜草莓果酱熬好啦，快合出软糯雪媚娘吧！',
      bark2: '布丁肉垫盖章通过！今日招牌草莓雪媚娘大成功~',
      quote: '布丁盖下肉垫章！迎新礼 +20★ +15⚡ 已存入你的小店',
    },
  ];

  const p = presets[variant];
  const cat = CATS[p.catId - 1] || CATS[0];
  const lv1Def = ITEMS[p.lv1];
  const lv2Def = ITEMS[p.lv2];
  const lv3Def = ITEMS[p.lv3];

  const initialTiles: CardDailyDemoTile[] = [
    makeDemoTile(0, p.lv1),
    makeDemoTile(1, p.lv1),
    makeDemoTile(2, p.lv2),
    makeDemoTile(3, p.decoy),
  ];

  return {
    dateKey: key,
    dateBadge: `${key.slice(4, 6)}.${key.slice(6, 8)} 营业中`,
    theme: p.theme,
    featuredCatId: cat.id,
    featuredCatName: cat.name,
    featuredCatBreed: cat.breed,
    initialTiles,
    steps: [
      {
        stepNumber: 1,
        targetPairId: lv1Def.id,
        targetPairName: lv1Def.name,
        resultId: lv2Def.id,
        resultName: lv2Def.name,
        resultLevel: lv2Def.level,
        catBark: p.bark1,
        hintText: `点击两枚「${lv1Def.name}」合成「${lv2Def.name}」`,
      },
      {
        stepNumber: 2,
        targetPairId: lv2Def.id,
        targetPairName: lv2Def.name,
        resultId: lv3Def.id,
        resultName: lv3Def.name,
        resultLevel: lv3Def.level,
        catBark: p.bark2,
        hintText: `再点两枚「${lv2Def.name}」合出招牌「${lv3Def.name}」`,
      },
    ],
    finalItemId: lv3Def.id,
    finalItemName: lv3Def.name,
    resultQuote: p.quote,
    rewardStar: 20,
    rewardEnergy: 15,
  };
}
