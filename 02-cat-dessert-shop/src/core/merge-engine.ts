// AUTO-SYNCED FROM shared/cat-dessert-core/merge-engine.ts — DO NOT EDIT DIRECTLY (run `node scripts/sync-shared.mjs`)
/**
 * 《猫猫甜品屋》核心 Merge-2 游戏引擎（平台无关纯 TypeScript）
 * 完整保留原项目 6×7 棋盘、双母体保底、连击与 15s Fever、幸运泡泡、5 区域翻新、
 * 6 猫互动、冰箱、订单防死锁、VIP 加急、每日品鉴、定时补给、成就图鉴与紧凑存档，
 * 并新增 v2 存档迁移兼容与兴趣卡卡面热身迎新交接（applyCardHandoffBonus）。
 */
import {
  ACHIEVEMENTS,
  AREAS,
  BOARD_COLS,
  BOARD_ROWS,
  BOARD_SIZE,
  CATS,
  DEX_IDS,
  GENERATORS,
  ITEMS,
  MEAL_SLOTS,
  SHOP_TITLES,
  VIP_CUSTOMERS,
  getBeijingDateKey,
  getBeijingHour,
  getDailySpecialMenu,
  getDexDiscoveryReward,
} from './catalog';
import type {
  AchievementMetric,
  AchievementProgressItem,
  AreaTier,
  BoardCell,
  CardHandoffPayload,
  CatDef,
  GameState,
  GeneratorId,
  MealStatusItem,
  OrderItem,
  RedDotSummary,
  SerializedState,
  VisitSnapshotCompact,
  VisitSnapshotParsed,
} from './types';

export const SAVE_VERSION = 2;
export const MAX_ENERGY = 60;
export const INITIAL_ENERGY = 50;
export const OVERFLOW_ENERGY = 90;
export const ENERGY_REGEN_MS = 120000; // 2 分钟回 1 体力
export const TEA_COOLDOWN_MS = 1200000; // 20 分钟免费猫猫茶（+10⚡）
export const CAT_PET_COOLDOWN_MS = 900000; // 15 分钟摸猫回体（+2⚡）
export const FEVER_DURATION_MS = 10000; // 10 秒猫猫踩奶 Fever
export const TIMED_SUPPLY_MS = 1800000; // 30 分钟循环补给盒（+8⚡）
export const MAX_DAILY_SHARE_REFILLS = 3; // 每日分享加满体力上限 3 次
export const BUBBLE_DURATION_MS = 20000; // 20 秒幸运泡泡，过期变铜星糖
export const VIP_DURATION_MS = 120000; // 2 分钟神秘探店 VIP 限时加急单

export function idxOf(r: number, c: number): number {
  return r * BOARD_COLS + c;
}

export function rcOf(idx: number): { r: number; c: number } {
  return { r: Math.floor(idx / BOARD_COLS), c: idx % BOARD_COLS };
}

/**
 * 创建精确 6×7（42 格）初始棋盘：28 自由 + 10 蛛网 + 4 锁链
 * R3C2(A1) + R3C3(A1) -> A2 立刻破开正上方 R2C3(W:A2)，再合 A3 破开 R1C3(W:A3)！
 */
export function createInitialBoard(): Array<BoardCell | null> {
  const board: Array<BoardCell | null> = new Array(BOARD_SIZE).fill(null);

  const put = (r: number, c: number, id: string, lock = 0) => {
    board[idxOf(r, c)] = { id, lock };
  };

  // 4 角锁链宝箱（lock = 2）
  put(0, 0, 'E2', 2);
  put(0, 5, 'T2', 2);
  put(6, 0, 'T1', 2);
  put(6, 5, 'C4', 2);

  // 10 格薄尘蛛网（lock = 1）
  put(0, 2, 'C3', 1);
  put(0, 3, 'C2', 1);
  put(1, 0, 'A2', 1);
  put(1, 3, 'A3', 1); // 第二步破网白嫖蛋挞
  put(1, 5, 'C1', 1);
  put(2, 3, 'A2', 1); // 第一步破网白嫖可颂
  put(5, 0, 'C1', 1);
  put(5, 5, 'B1', 1);
  put(6, 1, 'E1', 1);
  put(6, 4, 'E1', 1);

  // 2 台母体生成器 + 2 枚开局引导面团
  put(3, 1, 'G1', 0);
  put(3, 2, 'A1', 0);
  put(3, 3, 'A1', 0);
  put(3, 4, 'G2', 0);

  return board;
}

export function createInitialState(nowMs?: number): GameState {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  const today = getBeijingDateKey(now);
  return {
    v: SAVE_VERSION,
    ts: now,
    en: INITIAL_ENERGY,
    enTs: now,
    teaCd: 0,
    star: 0,
    starSum: 0,
    coin: 20,
    milkBuysToday: 0,
    milkBuyDay: today,
    recCnt: 0,
    mrgSum: 0,
    ordSum: 0,
    shopName: '我的猫猫甜品屋',
    firstDay: today,
    dayCount: 1,
    feverMeter: 0,
    feverUntil: 0,
    comboCount: 0,
    lastMergeAt: 0,
    gen: {
      G1: { lv: 1, chg: 18, ts: now, pC: 0, pH: 0 },
      G2: { lv: 1, chg: 16, ts: now, pC: 0, pH: 0 },
    },
    board: createInitialBoard(),
    fridge: [],
    orders: [
      { id: 1, slot: 0, customer: '蛋挞想吃', req: ['A3'], star: 20, en: 1 },
      { id: 2, slot: 1, customer: '熟客小满', req: ['B3'], star: 22, en: 1 },
      { id: 3, slot: 2, customer: '甜点预约', req: ['C3'], star: 37, en: 2 },
    ],
    nextOrderId: 4,
    slot3RefreshAt: 0,
    daily: {
      dateKey: today,
      steps: 0,
      done: false,
      delivered: [false, false, false],
      score: 0,
    },
    areas: [0, 0, 0, 0, 0],
    cats: {
      unlocked: [1],
      petCd: { '1': 0 },
    },
    dex: ['A1'],
    dexClaimed: [],
    achClaimed: [],
    webBrokenSum: 0,
    feverSum: 0,
    petSum: 0,
    orderStreak: 0,
    vipOrder: null,
    mealsDay: today,
    mealsClaimed: [],
    supplyNextAt: 0,
    photo: {
      filter: 0,
      cats: [{ id: 1, x: 0.28, y: 0.50, pose: 0, scale: 1, flip: 0 }],
      desserts: [],
      stickers: [{ id: 0, x: 0.22, y: 0.16, rot: -5 }],
    },
    lastUndo: null,
    tutorialDone: false,
    guideSeen: false,
    muted: false,
    handoffClaimedDay: '',
    followRefillDone: false,
    shareRefillDay: today,
    shareRefillCount: 0,
  };
}

export function getFridgeCapacity(state: GameState): number {
  let cap = 4;
  if (state.areas[1] >= 1) cap = 6;
  if (state.areas[3] >= 1) cap = 8;
  return cap;
}

export function getTotalAreaProgress(state: GameState): number {
  let sum = 0;
  for (let i = 0; i < state.areas.length; i += 1) sum += state.areas[i] || 0;
  return sum;
}

export function isFeverActive(state: GameState, nowMs?: number): boolean {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  return state.feverUntil > now;
}

export function tickTime(state: GameState, nowMs?: number): GameState {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();

  // 1. 离线体力回复（防时钟回拨 & 保留余数）
  let elapsed = now - (state.enTs || now);
  if (elapsed < 0) elapsed = 0;
  if (elapsed > 86400000) elapsed = 86400000;
  if (state.en < MAX_ENERGY) {
    const gained = Math.floor(elapsed / ENERGY_REGEN_MS);
    if (gained > 0) {
      state.en = Math.min(MAX_ENERGY, state.en + gained);
      state.enTs = state.en >= MAX_ENERGY ? now : state.enTs + gained * ENERGY_REGEN_MS;
    }
  } else {
    state.enTs = now;
  }

  // 2. 双母体充能回复
  const genIds: GeneratorId[] = ['G1', 'G2'];
  for (let i = 0; i < genIds.length; i += 1) {
    const gid = genIds[i];
    const gState = state.gen[gid];
    const gCfg = GENERATORS[gid].levels[Math.max(0, Math.min(2, gState.lv - 1))];
    let gElapsed = now - (gState.ts || now);
    if (gElapsed < 0) gElapsed = 0;
    if (gElapsed > 86400000) gElapsed = 86400000;
    if (gState.chg < gCfg.cap) {
      const gGain = Math.floor(gElapsed / gCfg.regenMs);
      if (gGain > 0) {
        gState.chg = Math.min(gCfg.cap, gState.chg + gGain);
        gState.ts = gState.chg >= gCfg.cap ? now : gState.ts + gGain * gCfg.regenMs;
      }
    } else {
      gState.ts = now;
    }
  }

  // 3. 跨日刷新（今日品鉴单 & 金币奶瓶购买次数）
  const today = getBeijingDateKey(now);
  if (state.milkBuyDay !== today) {
    state.milkBuyDay = today;
    state.milkBuysToday = 0;
  }
  if (!state.daily || state.daily.dateKey !== today) {
    state.daily = {
      dateKey: today,
      steps: 0,
      done: false,
      delivered: [false, false, false],
      score: 0,
    };
    if (state.firstDay && state.firstDay !== today) {
      state.dayCount = Math.max(state.dayCount || 1, 1) + 1;
      state.firstDay = today;
    }
  }

  // 4. 清除过期的 3 秒撤销记录、过期幸运泡泡（变铜星糖）与超时 VIP 订单
  if (state.lastUndo && now > state.lastUndo.expiresAt) {
    state.lastUndo = null;
  }
  if (state.mealsDay !== today) {
    state.mealsDay = today;
    state.mealsClaimed = [];
  }
  if (state.shareRefillDay !== today) {
    state.shareRefillDay = today;
    state.shareRefillCount = 0;
  }
  if (state.vipOrder && now >= state.vipOrder.expiresAt) {
    state.vipOrder = null;
  }
  for (let bi = 0; bi < state.board.length; bi += 1) {
    const bc = state.board[bi];
    if (bc && bc.bubbleUntil && now >= bc.bubbleUntil) {
      state.board[bi] = { id: 'T1', lock: 0 };
    }
  }

  state.ts = now;
  return state;
}

export function findNearestEmptyCell(board: Array<BoardCell | null>, originIdx: number): number {
  const origin = rcOf(originIdx);
  let bestIdx = -1;
  let bestDist = 999999;
  for (let i = 0; i < BOARD_SIZE; i += 1) {
    if (board[i] !== null) continue;
    const pos = rcOf(i);
    const dr = pos.r - origin.r;
    const dc = pos.c - origin.c;
    const d = dr * dr + dc * dc;
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function anyOrderNeedsChain(state: GameState, chainCode: string): boolean {
  for (let i = 0; i < state.orders.length; i += 1) {
    const req = state.orders[i].req;
    for (let j = 0; j < req.length; j += 1) {
      if (ITEMS[req[j]] && ITEMS[req[j]].chain === chainCode) return true;
    }
  }
  return false;
}

function pickGeneratorDrop(
  state: GameState,
  genId: GeneratorId,
  rngFn?: () => number,
  feverOn = false,
): string {
  const gState = state.gen[genId];
  const gDef = GENERATORS[genId];
  const lvCfg = gDef.levels[Math.max(0, Math.min(2, gState.lv - 1))];
  const rand = typeof rngFn === 'function' ? rngFn : Math.random;

  // 保底 1：订单需要链 C 且连续 5 次未出链 C -> 第 6 次必出 C1
  if (anyOrderNeedsChain(state, 'C') && gState.pC >= 5) {
    gState.pC = 0;
    gState.pH += 1;
    return 'C1';
  }

  // 保底 2：连续 6 次未出 Lv.2+ -> 第 7 次必出主链 Lv.2
  if (gState.pH >= 6) {
    gState.pH = 0;
    gState.pC += 1;
    return `${gDef.mainChain}2`;
  }

  // Fever 期间 Lv.2 概率翻倍
  const drops: Array<[string, number]> = [];
  let total = 0;
  for (let i = 0; i < lvCfg.drops.length; i += 1) {
    const itemId = lvCfg.drops[i][0];
    let weight = lvCfg.drops[i][1];
    if (feverOn && ITEMS[itemId] && ITEMS[itemId].level >= 2) {
      weight *= 2;
    }
    drops.push([itemId, weight]);
    total += weight;
  }

  const roll = rand() * total;
  let acc = 0;
  let picked = drops[0][0];
  for (let k = 0; k < drops.length; k += 1) {
    acc += drops[k][1];
    if (roll <= acc) {
      picked = drops[k][0];
      break;
    }
  }

  const def = ITEMS[picked];
  gState.pC = def && def.chain === 'C' ? 0 : gState.pC + 1;
  gState.pH = def && def.level >= 2 ? 0 : gState.pH + 1;
  return picked;
}

export function recordDex(state: GameState, itemId: string): boolean {
  if (DEX_IDS.indexOf(itemId) === -1) return false;
  if (state.dex.indexOf(itemId) === -1) {
    state.dex.push(itemId);
    return true;
  }
  return false;
}

function addFeverMeter(state: GameState, amount: number, nowMs: number): boolean {
  if (isFeverActive(state, nowMs)) return false;
  state.feverMeter = Math.min(100, (state.feverMeter || 0) + amount);
  if (state.feverMeter >= 100) {
    state.feverMeter = 0;
    state.feverUntil = nowMs + FEVER_DURATION_MS;
    state.feverSum = (state.feverSum || 0) + 1;
    return true;
  }
  return false;
}

export function tapGenerator(
  state: GameState,
  cellIdx: number,
  nowMs?: number,
  rngFn?: () => number,
) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  const cell = state.board[cellIdx];
  if (!cell || cell.lock > 0 || (cell.id !== 'G1' && cell.id !== 'G2')) {
    return { ok: false as const, reason: 'not_generator' };
  }
  const genId: GeneratorId = cell.id;
  const gState = state.gen[genId];
  const feverOn = isFeverActive(state, now);

  const targetIdx = findNearestEmptyCell(state.board, cellIdx);
  if (targetIdx === -1) {
    return { ok: false as const, reason: 'board_full', message: '棋盘满啦，先合成或放进冰箱吧' };
  }
  if (!feverOn && state.en < 1) {
    return { ok: false as const, reason: 'no_energy', message: '体力不足，摸摸猫猫或蹭杯猫猫茶吧' };
  }
  if (!feverOn && gState.chg < 1) {
    const gCfg0 = GENERATORS[genId].levels[Math.max(0, Math.min(2, gState.lv - 1))];
    const remainSec = Math.max(1, Math.ceil((gCfg0.regenMs - Math.max(0, now - (gState.ts || now))) / 1000));
    return {
      ok: false as const,
      reason: 'recharging',
      remainSec,
      message: `机器散热中（${remainSec}秒后恢复），可先点另一台哦`,
    };
  }

  if (!feverOn) {
    if (state.en >= MAX_ENERGY) state.enTs = now;
    state.en -= 1;
    const gCfg = GENERATORS[genId].levels[Math.max(0, Math.min(2, gState.lv - 1))];
    if (gState.chg >= gCfg.cap) gState.ts = now;
    gState.chg -= 1;
  }

  const dropId = pickGeneratorDrop(state, genId, rngFn, feverOn);
  state.board[targetIdx] = { id: dropId, lock: 0 };
  const newDex = recordDex(state, dropId);
  if (state.daily && !state.daily.done) state.daily.steps += 1;

  return {
    ok: true as const,
    fromIdx: cellIdx,
    toIdx: targetIdx,
    itemId: dropId,
    feverFree: feverOn,
    newDex,
  };
}

function unlockAdjacentLocks(state: GameState, centerIdx: number) {
  const pos = rcOf(centerIdx);
  const dirs: Array<[number, number]> = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const broken: Array<{ idx: number; id: string; remainingLock: number }> = [];
  for (let i = 0; i < dirs.length; i += 1) {
    const nr = pos.r + dirs[i][0];
    const nc = pos.c + dirs[i][1];
    if (nr < 0 || nr >= BOARD_ROWS || nc < 0 || nc >= BOARD_COLS) continue;
    const nIdx = idxOf(nr, nc);
    const target = state.board[nIdx];
    if (target && target.lock > 0) {
      target.lock -= 1;
      broken.push({ idx: nIdx, id: target.id, remainingLock: target.lock });
      if (target.lock === 0) {
        state.webBrokenSum = (state.webBrokenSum || 0) + 1;
        recordDex(state, target.id);
      }
    }
  }
  return broken;
}

export function moveOrMerge(
  state: GameState,
  fromIdx: number,
  toIdx: number,
  nowMs?: number,
  rngFn?: () => number,
) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  const rand = typeof rngFn === 'function' ? rngFn : Math.random;
  tickTime(state, now);
  if (fromIdx === toIdx) return { ok: false as const, reason: 'same_cell' };
  const src = state.board[fromIdx];
  if (!src || src.lock > 0 || src.bubbleUntil) return { ok: false as const, reason: 'locked_src' };

  const dst = state.board[toIdx];
  if (!dst) {
    state.board[toIdx] = src;
    state.board[fromIdx] = null;
    return { ok: true as const, action: 'move' as const, fromIdx, toIdx };
  }

  if (dst.lock > 0 || dst.bubbleUntil) {
    return { ok: false as const, reason: 'locked_dst' };
  }

  const itemDef = ITEMS[src.id];
  if (src.id === dst.id && itemDef && itemDef.next) {
    const nextId = itemDef.next;
    const nextDef = ITEMS[nextId];
    state.board[toIdx] = { id: nextId, lock: 0 };
    state.board[fromIdx] = null;
    state.mrgSum += 1;
    state.tutorialDone = true;
    if (state.daily && !state.daily.done) state.daily.steps += 1;

    if (now - (state.lastMergeAt || 0) <= 3200) {
      state.comboCount = Math.min(10, (state.comboCount || 1) + 1);
    } else {
      state.comboCount = 1;
    }
    state.lastMergeAt = now;

    const newDex = recordDex(state, nextId);
    const broken = unlockAdjacentLocks(state, toIdx);
    const feverTriggered = addFeverMeter(state, state.comboCount >= 2 ? 9 : 5, now);

    // 奶油幸运泡泡：合出 Lv.3+ 主线甜品时 22% 概率在相邻空位弹出同款副本
    let bubbleIdx = -1;
    if (nextDef && !nextDef.isConsumable && nextDef.level >= 3 && rand() < 0.22) {
      const bSlot = findNearestEmptyCell(state.board, toIdx);
      if (bSlot !== -1) {
        state.board[bSlot] = {
          id: nextId,
          lock: 0,
          bubbleUntil: now + BUBBLE_DURATION_MS,
          bubbleCoin: Math.max(12, Math.round((nextDef.sellCoin || 10) * 1.4)),
        };
        bubbleIdx = bSlot;
      }
    }

    return {
      ok: true as const,
      action: 'merge' as const,
      fromIdx,
      toIdx,
      resultId: nextId,
      resultLevel: nextDef.level,
      combo: state.comboCount,
      newDex,
      broken,
      feverTriggered,
      bubbleIdx,
    };
  }

  // 不同自由物品 -> 丝滑交换位置
  state.board[toIdx] = src;
  state.board[fromIdx] = dst;
  return { ok: true as const, action: 'swap' as const, fromIdx, toIdx };
}

export function popBubbleWithCoin(state: GameState, cellIdx: number, nowMs?: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  const cell = state.board[cellIdx];
  if (!cell || !cell.bubbleUntil) return { ok: false as const, reason: 'not_bubble' };
  const cost = cell.bubbleCoin || 10;
  if ((state.coin || 0) < cost) {
    return { ok: false as const, reason: 'no_coin', cost };
  }
  state.coin -= cost;
  state.board[cellIdx] = { id: cell.id, lock: 0 };
  const newDex = recordDex(state, cell.id);
  return { ok: true as const, itemId: cell.id, cost, newDex };
}

export function consumeItem(state: GameState, cellIdx: number, nowMs?: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  const cell = state.board[cellIdx];
  if (!cell || cell.lock > 0 || cell.bubbleUntil) return { ok: false as const, reason: 'invalid' };
  const def = ITEMS[cell.id];
  if (!def || !def.isConsumable || !def.value) return { ok: false as const, reason: 'not_consumable' };

  state.board[cellIdx] = null;
  if (def.consumeType === 'energy') {
    state.en = Math.min(OVERFLOW_ENERGY, state.en + def.value);
    return { ok: true as const, type: 'energy' as const, gained: def.value, itemId: def.id };
  }
  state.star += def.value;
  state.starSum += def.value;
  return { ok: true as const, type: 'star' as const, gained: def.value, itemId: def.id };
}

export function sellItem(state: GameState, cellIdx: number, nowMs?: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  const cell = state.board[cellIdx];
  if (!cell || cell.lock > 0 || cell.bubbleUntil) return { ok: false as const, reason: 'invalid' };
  const def = ITEMS[cell.id];
  if (!def || def.isGenerator || def.isConsumable || def.commemorative) {
    return { ok: false as const, reason: 'unsellable' };
  }

  state.board[cellIdx] = null;
  state.coin += def.sellCoin;
  state.recCnt = (state.recCnt || 0) + 1;
  let bonusEnergy = 0;
  if (state.recCnt >= 4) {
    state.recCnt = 0;
    state.en = Math.min(OVERFLOW_ENERGY, state.en + 1);
    bonusEnergy = 1;
  }

  state.lastUndo = {
    idx: cellIdx,
    id: cell.id,
    coin: def.sellCoin,
    bonusEnergy,
    expiresAt: now + 3000,
  };

  return { ok: true as const, coin: def.sellCoin, bonusEnergy, itemId: cell.id };
}

export function undoSell(state: GameState, nowMs?: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  const u = state.lastUndo;
  if (!u || now > u.expiresAt) {
    state.lastUndo = null;
    return { ok: false as const, reason: 'expired' };
  }
  const targetIdx = state.board[u.idx] === null ? u.idx : findNearestEmptyCell(state.board, u.idx);
  if (targetIdx === -1) return { ok: false as const, reason: 'board_full' };

  state.board[targetIdx] = { id: u.id, lock: 0 };
  state.coin = Math.max(0, state.coin - u.coin);
  if (u.bonusEnergy > 0) {
    state.en = Math.max(0, state.en - u.bonusEnergy);
    state.recCnt = 3;
  } else if (state.recCnt > 0) {
    state.recCnt -= 1;
  }
  state.lastUndo = null;
  return { ok: true as const, idx: targetIdx, itemId: u.id };
}

export function storeInFridge(state: GameState, cellIdx: number) {
  const cell = state.board[cellIdx];
  if (!cell || cell.lock > 0 || cell.bubbleUntil) return { ok: false as const, reason: 'invalid' };
  const def = ITEMS[cell.id];
  if (!def || def.isGenerator) return { ok: false as const, reason: 'generator_forbidden' };
  if (state.fridge.length >= getFridgeCapacity(state)) {
    return { ok: false as const, reason: 'fridge_full', message: '冰箱满啦，翻新店铺可扩容至 8 格' };
  }
  state.fridge.push(cell.id);
  state.board[cellIdx] = null;
  return { ok: true as const, itemId: cell.id };
}

export function takeFromFridge(state: GameState, fridgeIdx: number) {
  if (fridgeIdx < 0 || fridgeIdx >= state.fridge.length) return { ok: false as const, reason: 'invalid' };
  const targetIdx = findNearestEmptyCell(state.board, idxOf(3, 2));
  if (targetIdx === -1) return { ok: false as const, reason: 'board_full', message: '棋盘没有空位啦' };
  const itemId = state.fridge.splice(fridgeIdx, 1)[0];
  state.board[targetIdx] = { id: itemId, lock: 0 };
  return { ok: true as const, itemId, toIdx: targetIdx };
}

export function findBoardIndicesForReq(board: Array<BoardCell | null>, reqList: string[]): number[] | null {
  const used: Record<number, boolean> = {};
  const matched: number[] = [];
  for (let i = 0; i < reqList.length; i += 1) {
    const need = reqList[i];
    let found = -1;
    for (let c = 0; c < board.length; c += 1) {
      const cell = board[c];
      if (!used[c] && cell && cell.lock === 0 && !cell.bubbleUntil && cell.id === need) {
        found = c;
        break;
      }
    }
    if (found === -1) return null;
    used[found] = true;
    matched.push(found);
  }
  return matched;
}

function generateOrderForSlot(state: GameState, slot: 0 | 1 | 2, rngFn?: () => number): OrderItem {
  const rand = typeof rngFn === 'function' ? rngFn : Math.random;
  const prog = getTotalAreaProgress(state);
  const allNames = ['熟客小满', '探店阿梨', '甜食控柚子', '猫奴桃桃', '咖啡迷阿哲', '烘焙粉栗子', '奶油控圆圆', '窗边阿橘'];

  const usedNames: Record<string, boolean> = {};
  const usedReqKeys: Record<string, boolean> = {};
  let otherCCount = 0;
  for (let i = 0; i < state.orders.length; i += 1) {
    if (state.orders[i].slot === slot) continue;
    usedNames[state.orders[i].customer] = true;
    usedReqKeys[state.orders[i].req.slice().sort().join('+')] = true;
    for (let j = 0; j < state.orders[i].req.length; j += 1) {
      if (ITEMS[state.orders[i].req[j]]?.chain === 'C') {
        otherCCount += 1;
        break;
      }
    }
  }

  const availNames = allNames.filter((n) => !usedNames[n]);
  const namePool = availNames.length ? availNames : allNames;
  const customer = namePool[Math.floor(rand() * namePool.length)];
  let req: string[] = [];

  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (slot === 0) {
      const pool0 = otherCCount >= 2 ? ['A2', 'A3', 'B2', 'B3'] : ['A2', 'A3', 'B2', 'B3', 'C2', 'C3'];
      req = [pool0[Math.floor(rand() * pool0.length)]];
    } else if (slot === 1) {
      const firstPool = ['A3', 'A3', 'A4'];
      const secondPool = otherCCount >= 2 ? ['B3', 'B4'] : ['B3', 'C3', 'B4', 'C3'];
      req = [
        firstPool[Math.floor(rand() * firstPool.length)],
        secondPool[Math.floor(rand() * secondPool.length)],
      ];
    } else {
      const pool2 = prog <= 2 ? ['A4', 'B4', 'C4'] : prog <= 6 ? ['A5', 'B5', 'C5', 'A4'] : ['A6', 'B6', 'C6', 'A5'];
      req = [pool2[Math.floor(rand() * pool2.length)]];
    }
    const sig = req.slice().sort().join('+');
    if (!usedReqKeys[sig]) break;
  }

  let star = 0;
  let en = 0;
  const enByLv = [0, 0, 1, 1, 2, 4, 7, 12];
  for (let k = 0; k < req.length; k += 1) {
    const def = ITEMS[req[k]];
    const mult = def.chain === 'C' ? 1.85 : 1.25;
    star += Math.round(def.starVal * mult);
    en += (enByLv[def.level] || 1) + (def.chain === 'C' && def.level >= 3 ? 1 : 0);
  }

  const order: OrderItem = {
    id: state.nextOrderId,
    slot,
    customer,
    req,
    star,
    en,
  };
  state.nextOrderId += 1;
  return order;
}

export function deliverOrder(state: GameState, orderId: number, nowMs?: number, rngFn?: () => number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  const idx = state.orders.findIndex((o) => o.id === orderId);
  if (idx === -1) return { ok: false as const, reason: 'not_found' };
  const order = state.orders[idx];
  const matched = findBoardIndicesForReq(state.board, order.req);
  if (!matched) return { ok: false as const, reason: 'missing_items' };

  for (let m = 0; m < matched.length; m += 1) {
    state.board[matched[m]] = null;
  }

  state.star += order.star;
  state.starSum += order.star;
  state.en = Math.min(OVERFLOW_ENERGY, state.en + order.en);
  state.ordSum += 1;
  state.orderStreak = (state.orderStreak || 0) + 1;

  // 每完成 3 单空投 1 枚 E1 小猫奶瓶
  let droppedMilkIdx = -1;
  if (state.ordSum % 3 === 0) {
    const empty = findNearestEmptyCell(state.board, idxOf(3, 2));
    if (empty !== -1) {
      state.board[empty] = { id: 'E1', lock: 0 };
      droppedMilkIdx = empty;
    }
  }

  // 营业连单礼盒（每 5 单触发猫猫感恩礼盒：E2 鲜奶壶 + T2 银星罐 + 25 币）
  let streakChest = false;
  if (state.orderStreak >= 5) {
    state.orderStreak = 0;
    streakChest = true;
    state.coin = (state.coin || 0) + 25;
    const s1 = findNearestEmptyCell(state.board, idxOf(2, 2));
    if (s1 !== -1) state.board[s1] = { id: 'E2', lock: 0 };
    else state.en = Math.min(OVERFLOW_ENERGY, state.en + 15);
    const s2 = findNearestEmptyCell(state.board, idxOf(2, 3));
    if (s2 !== -1) state.board[s2] = { id: 'T2', lock: 0 };
    else {
      state.star += 12;
      state.starSum += 12;
    }
  }

  // 每 6 单触发神秘探店 VIP 限时 2 分钟双倍星加急单
  let spawnedVip = false;
  if (!state.vipOrder && state.ordSum % 6 === 0) {
    const rand = typeof rngFn === 'function' ? rngFn : Math.random;
    const vip = VIP_CUSTOMERS[Math.floor(rand() * VIP_CUSTOMERS.length)];
    const reqId = vip.reqPool[Math.floor(rand() * vip.reqPool.length)];
    const def = ITEMS[reqId];
    state.vipOrder = {
      customer: vip.name,
      req: reqId,
      star: Math.round((def ? def.starVal : 16) * 2.2),
      coin: 20,
      expiresAt: now + VIP_DURATION_MS,
    };
    spawnedVip = true;
  }

  const newOrder = generateOrderForSlot(state, order.slot, rngFn);
  state.orders[idx] = newOrder;

  return {
    ok: true as const,
    star: order.star,
    energy: order.en,
    droppedMilkIdx,
    streakChest,
    spawnedVip,
    newOrder,
  };
}

export function deliverVipOrder(state: GameState, nowMs?: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  if (!state.vipOrder) return { ok: false as const, reason: 'no_vip' };
  const matched = findBoardIndicesForReq(state.board, [state.vipOrder.req]);
  if (!matched) return { ok: false as const, reason: 'missing_item' };
  state.board[matched[0]] = null;
  const star = state.vipOrder.star;
  const coin = state.vipOrder.coin || 20;
  state.star += star;
  state.starSum += star;
  state.coin = (state.coin || 0) + coin;
  state.ordSum += 1;
  state.vipOrder = null;
  return { ok: true as const, star, coin };
}

export function refreshSlot3Order(state: GameState, nowMs?: number, rngFn?: () => number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  if (now < (state.slot3RefreshAt || 0)) {
    return {
      ok: false as const,
      reason: 'cooldown',
      waitSec: Math.ceil((state.slot3RefreshAt - now) / 1000),
    };
  }
  const idx = state.orders.findIndex((o) => o.slot === 2);
  if (idx === -1) return { ok: false as const, reason: 'not_found' };
  state.orders[idx] = generateOrderForSlot(state, 2, rngFn);
  state.slot3RefreshAt = now + 60000;
  return { ok: true as const, order: state.orders[idx] };
}

export function deliverDailyDish(state: GameState, dishIndex: number, nowMs?: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  const menu = getDailySpecialMenu(state.daily.dateKey);
  if (state.daily.done || dishIndex < 0 || dishIndex >= menu.reqs.length) {
    return { ok: false as const, reason: 'invalid' };
  }
  if (state.daily.delivered[dishIndex]) return { ok: false as const, reason: 'already_done' };
  const needId = menu.reqs[dishIndex];
  const matched = findBoardIndicesForReq(state.board, [needId]);
  if (!matched) return { ok: false as const, reason: 'missing_item' };

  state.board[matched[0]] = null;
  state.daily.delivered[dishIndex] = true;

  const allDone = state.daily.delivered[0] && state.daily.delivered[1] && state.daily.delivered[2];
  if (allDone) {
    state.daily.done = true;
    state.star += menu.rewardStar;
    state.starSum += menu.rewardStar;
    state.en = Math.min(OVERFLOW_ENERGY, state.en + menu.rewardEnergy);
    state.daily.score = Math.max(100, Math.min(9999, 5000 - state.daily.steps * 20 + state.dex.length * 40));
  }

  return {
    ok: true as const,
    dishIndex,
    allDone,
    dailyScore: state.daily.score,
    rewardStar: allDone ? menu.rewardStar : 0,
    rewardEnergy: allDone ? menu.rewardEnergy : 0,
  };
}

export function petCat(state: GameState, catId: number, nowMs?: number, rngFn?: () => number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  const rand = typeof rngFn === 'function' ? rngFn : Math.random;
  tickTime(state, now);
  if (state.cats.unlocked.indexOf(catId) === -1) return { ok: false as const, reason: 'locked' };
  const cdUntil = state.cats.petCd[String(catId)] || 0;
  let energyGain = 0;
  let feverTriggered = false;
  if (now >= cdUntil) {
    energyGain = 2;
    state.en = Math.min(OVERFLOW_ENERGY, state.en + energyGain);
    state.cats.petCd[String(catId)] = now + CAT_PET_COOLDOWN_MS;
    state.petSum = (state.petSum || 0) + 1;
    feverTriggered = addFeverMeter(state, 12, now);
  }
  const catDef = CATS[catId - 1] || CATS[0];
  const bark = catDef.barks[Math.floor(rand() * catDef.barks.length)];
  return {
    ok: true as const,
    catId,
    energyGain,
    cooldownRemainMs: Math.max(0, (state.cats.petCd[String(catId)] || 0) - now),
    feverTriggered,
    bark,
  };
}

export function canClaimCatTea(state: GameState, nowMs?: number): boolean {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  if (state.en >= 10) return false;
  if (now < (state.teaCd || 0)) return false;
  for (let i = 0; i < state.board.length; i += 1) {
    const c = state.board[i];
    if (c && c.lock === 0 && (c.id === 'E1' || c.id === 'E2' || c.id === 'E3')) return false;
  }
  for (let j = 0; j < state.fridge.length; j += 1) {
    if (state.fridge[j] === 'E1' || state.fridge[j] === 'E2' || state.fridge[j] === 'E3') return false;
  }
  return true;
}

export function claimCatTea(state: GameState, nowMs?: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  if (!canClaimCatTea(state, now)) return { ok: false as const, reason: 'unavailable' };
  state.en = Math.min(OVERFLOW_ENERGY, state.en + 10);
  state.teaCd = now + TEA_COOLDOWN_MS;
  return { ok: true as const, gained: 10 };
}

export function getMilkPrice(state: GameState): number {
  return 30 + (state.milkBuysToday || 0) * 15;
}

export function buyMilkWithCoin(state: GameState, nowMs?: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  if ((state.milkBuysToday || 0) >= 5) return { ok: false as const, reason: 'daily_limit' };
  const price = getMilkPrice(state);
  if (state.coin < price) return { ok: false as const, reason: 'no_coin', price };
  const empty = findNearestEmptyCell(state.board, idxOf(3, 2));
  if (empty === -1) return { ok: false as const, reason: 'board_full' };
  state.coin -= price;
  state.milkBuysToday = (state.milkBuysToday || 0) + 1;
  state.board[empty] = { id: 'E1', lock: 0 };
  return { ok: true as const, idx: empty, price };
}

export function renovateArea(state: GameState, areaIdx: number, nowMs?: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  const area = AREAS[areaIdx];
  if (!area) return { ok: false as const, reason: 'invalid_area' };
  const curLv = state.areas[areaIdx] || 0;
  if (curLv >= 2) return { ok: false as const, reason: 'maxed' };

  const tier: AreaTier = curLv === 0 ? area.lv1 : area.lv2;
  if (state.star < tier.cost) return { ok: false as const, reason: 'no_star', need: tier.cost };

  state.star -= tier.cost;
  state.areas[areaIdx] = curLv + 1;

  let unlockedCat: CatDef | null = null;
  if (tier.unlockCat && state.cats.unlocked.indexOf(tier.unlockCat) === -1) {
    state.cats.unlocked.push(tier.unlockCat);
    state.cats.petCd[String(tier.unlockCat)] = 0;
    unlockedCat = CATS[tier.unlockCat - 1] || null;
    if (unlockedCat) {
      state.photo.cats.push({
        id: unlockedCat.id,
        x: unlockedCat.homePos.x,
        y: unlockedCat.homePos.y,
        pose: unlockedCat.id % 4,
        scale: 1,
        flip: unlockedCat.id % 2,
      });
    }
  }

  if (areaIdx === 1 && state.areas[1] === 1) {
    state.gen.G1.lv = Math.max(state.gen.G1.lv, 2);
    state.gen.G1.chg = GENERATORS.G1.levels[state.gen.G1.lv - 1].cap;
  }
  if (areaIdx === 2 && state.areas[2] === 1) {
    state.gen.G2.lv = Math.max(state.gen.G2.lv, 2);
    state.gen.G2.chg = GENERATORS.G2.levels[state.gen.G2.lv - 1].cap;
  }
  if (areaIdx === 3 && state.areas[3] === 1) {
    state.gen.G1.lv = Math.max(state.gen.G1.lv, 3);
    state.gen.G1.chg = GENERATORS.G1.levels[state.gen.G1.lv - 1].cap;
  }
  if (areaIdx === 4 && state.areas[4] === 1) {
    state.gen.G2.lv = Math.max(state.gen.G2.lv, 3);
    state.gen.G2.chg = GENERATORS.G2.levels[state.gen.G2.lv - 1].cap;
  }

  let unlockedChestIdx = -1;
  if (curLv === 0) {
    for (let i = 0; i < state.board.length; i += 1) {
      const c = state.board[i];
      if (c && c.lock === 2) {
        c.lock = 0;
        state.webBrokenSum = (state.webBrokenSum || 0) + 1;
        recordDex(state, c.id);
        unlockedChestIdx = i;
        break;
      }
    }
  }

  let grantedCommemorative = false;
  if (getTotalAreaProgress(state) >= 10) {
    grantedCommemorative = recordDex(state, 'S1');
  }

  return {
    ok: true as const,
    areaIdx,
    newLevel: state.areas[areaIdx],
    tier,
    unlockedCat,
    unlockedChestIdx,
    grantedCommemorative,
  };
}

export function getMealStatus(state: GameState, nowMs?: number): MealStatusItem[] {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  const hour = getBeijingHour(now);
  return MEAL_SLOTS.map((slot) => {
    const claimed = (state.mealsClaimed || []).indexOf(slot.id) !== -1;
    const active = hour >= slot.startHour && hour < slot.endHour;
    return {
      id: slot.id,
      name: slot.name,
      desc: slot.desc,
      energy: slot.energy,
      claimed,
      active,
      canClaim: active && !claimed,
    };
  });
}

export function claimMealSupply(state: GameState, slotId: MealStatusItem['id'], nowMs?: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  const list = getMealStatus(state, now);
  const target = list.find((m) => m.id === slotId);
  if (!target || !target.canClaim) return { ok: false as const, reason: 'unavailable' };
  if (!state.mealsClaimed) state.mealsClaimed = [];
  state.mealsClaimed.push(slotId);
  state.en = Math.min(OVERFLOW_ENERGY, state.en + target.energy);
  const dropIdx = findNearestEmptyCell(state.board, idxOf(3, 2));
  if (dropIdx !== -1) state.board[dropIdx] = { id: 'E1', lock: 0 };
  return { ok: true as const, energy: target.energy, dropIdx };
}

export function claimTimedSupply(state: GameState, nowMs?: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  if (now < (state.supplyNextAt || 0)) {
    return { ok: false as const, reason: 'cooldown', remainMs: (state.supplyNextAt || 0) - now };
  }
  state.en = Math.min(OVERFLOW_ENERGY, state.en + 8);
  state.supplyNextAt = now + TIMED_SUPPLY_MS;
  return { ok: true as const, energy: 8 };
}

export function getSocialRefillStatus(state: GameState, nowMs?: number) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  const shareUsedToday = Math.max(0, state.shareRefillCount || 0);
  return {
    followAvailable: !state.followRefillDone,
    shareUsedToday,
    shareRemainingToday: Math.max(0, MAX_DAILY_SHARE_REFILLS - shareUsedToday),
    shareMaxDaily: MAX_DAILY_SHARE_REFILLS,
  };
}

export function claimSocialEnergyRefill(
  state: GameState,
  kind: 'follow' | 'share',
  nowMs?: number,
) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  const today = getBeijingDateKey(now);
  if (kind === 'follow') {
    if (state.followRefillDone) {
      return { ok: false as const, reason: 'already_claimed' };
    }
    state.followRefillDone = true;
    const before = state.en;
    state.en = Math.max(state.en, MAX_ENERGY);
    state.enTs = now;
    return {
      ok: true as const,
      kind,
      energy: state.en,
      added: Math.max(0, state.en - before),
      shareRemainingToday: Math.max(0, MAX_DAILY_SHARE_REFILLS - (state.shareRefillCount || 0)),
    };
  }
  if (state.shareRefillDay !== today) {
    state.shareRefillDay = today;
    state.shareRefillCount = 0;
  }
  if ((state.shareRefillCount || 0) >= MAX_DAILY_SHARE_REFILLS) {
    return { ok: false as const, reason: 'daily_limit' };
  }
  state.shareRefillCount = (state.shareRefillCount || 0) + 1;
  const before = state.en;
  state.en = Math.max(state.en, MAX_ENERGY);
  state.enTs = now;
  return {
    ok: true as const,
    kind,
    energy: state.en,
    added: Math.max(0, state.en - before),
    shareRemainingToday: Math.max(0, MAX_DAILY_SHARE_REFILLS - state.shareRefillCount),
  };
}

function getMetricValue(state: GameState, metric: AchievementMetric): number {
  if (metric === 'mrgSum') return state.mrgSum || 0;
  if (metric === 'webBrokenSum') return state.webBrokenSum || 0;
  if (metric === 'ordSum') return state.ordSum || 0;
  if (metric === 'areaProg') return getTotalAreaProgress(state);
  if (metric === 'catCount') return state.cats?.unlocked ? state.cats.unlocked.length : 1;
  if (metric === 'feverSum') return state.feverSum || 0;
  if (metric === 'dexCount') return state.dex ? state.dex.length : 0;
  return 0;
}

export function getAchievementsProgress(state: GameState): AchievementProgressItem[] {
  const claimedList = state.achClaimed || [];
  return ACHIEVEMENTS.map((a) => {
    const cur = getMetricValue(state, a.metric);
    const claimed = claimedList.indexOf(a.id) !== -1;
    const ready = !claimed && cur >= a.target;
    return {
      id: a.id,
      title: a.title,
      desc: a.desc,
      current: Math.min(cur, a.target),
      target: a.target,
      star: a.star,
      energy: a.energy,
      coin: a.coin,
      claimed,
      ready,
    };
  });
}

export function claimAchievement(state: GameState, achId: string) {
  const list = getAchievementsProgress(state);
  const target = list.find((a) => a.id === achId);
  if (!target || !target.ready) return { ok: false as const, reason: 'not_ready' };
  if (!state.achClaimed) state.achClaimed = [];
  state.achClaimed.push(achId);
  state.star += target.star;
  state.starSum += target.star;
  state.en = Math.min(OVERFLOW_ENERGY, state.en + target.energy);
  state.coin = (state.coin || 0) + target.coin;
  return {
    ok: true as const,
    star: target.star,
    energy: target.energy,
    coin: target.coin,
    shopTitle: getCurrentShopTitle(state),
  };
}

export function getCurrentShopTitle(state: GameState): string {
  const cnt = (state.achClaimed || []).length;
  let cur = SHOP_TITLES[0].title;
  for (let i = 0; i < SHOP_TITLES.length; i += 1) {
    if (cnt >= SHOP_TITLES[i].minAch) cur = SHOP_TITLES[i].title;
  }
  return cur;
}

export function claimDexReward(state: GameState, itemId: string) {
  if (!state.dex || state.dex.indexOf(itemId) === -1) return { ok: false as const, reason: 'locked' };
  if (!state.dexClaimed) state.dexClaimed = [];
  if (state.dexClaimed.indexOf(itemId) !== -1) return { ok: false as const, reason: 'claimed' };
  const rew = getDexDiscoveryReward(itemId);
  state.dexClaimed.push(itemId);
  state.star += rew.star;
  state.starSum += rew.star;
  state.en = Math.min(OVERFLOW_ENERGY, state.en + rew.energy);
  state.coin = (state.coin || 0) + rew.coin;
  return { ok: true as const, reward: rew };
}

export function getRedDotSummary(state: GameState, nowMs?: number): RedDotSummary {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  const meals = getMealStatus(state, now);
  let supplyCount = now >= (state.supplyNextAt || 0) ? 1 : 0;
  for (let i = 0; i < meals.length; i += 1) {
    if (meals[i].canClaim) supplyCount += 1;
  }
  const achs = getAchievementsProgress(state);
  let achCount = 0;
  for (let j = 0; j < achs.length; j += 1) {
    if (achs[j].ready) achCount += 1;
  }
  let dexCount = 0;
  const claimedDex = state.dexClaimed || [];
  for (let k = 0; k < (state.dex || []).length; k += 1) {
    if (claimedDex.indexOf(state.dex[k]) === -1) dexCount += 1;
  }
  let renovateCount = 0;
  for (let a = 0; a < AREAS.length; a += 1) {
    const lv = state.areas[a] || 0;
    if (lv < 2) {
      const cost = lv === 0 ? AREAS[a].lv1.cost : AREAS[a].lv2.cost;
      if (state.star >= cost) renovateCount += 1;
    }
  }
  return { supply: supplyCount, ach: achCount, dex: dexCount, renovate: renovateCount };
}

export function findMergeHint(board: Array<BoardCell | null>): [number, number] | null {
  const firstById: Record<string, number> = {};
  for (let i = 0; i < board.length; i += 1) {
    const c = board[i];
    if (!c || c.lock > 0 || c.bubbleUntil) continue;
    const def = ITEMS[c.id];
    if (!def || !def.next) continue;
    if (typeof firstById[c.id] === 'number') {
      return [firstById[c.id], i];
    }
    firstById[c.id] = i;
  }
  return null;
}

/**
 * 接收兴趣卡卡面热身合成状态，兑现每日一次的迎新开店礼（绝不破坏 6×7 初始多米诺棋盘）。
 */
export function applyCardHandoffBonus(
  state: GameState,
  handoff: CardHandoffPayload | null | undefined,
  nowMs?: number,
) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  tickTime(state, now);
  if (!handoff || typeof handoff !== 'object') {
    return { applied: false as const, reason: 'empty' };
  }
  const dateKey = String(handoff.dateKey || getBeijingDateKey(now)).slice(0, 8);
  if (state.handoffClaimedDay === dateKey) {
    return { applied: false as const, reason: 'already_claimed' };
  }
  const mergeSteps = Math.max(0, Math.min(2, Number(handoff.mergeSteps) || 0));
  if (mergeSteps <= 0) {
    return { applied: false as const, reason: 'no_progress' };
  }

  const bonusStar = mergeSteps >= 2 ? Math.min(30, Math.max(5, Number(handoff.bonusStar) || 20)) : 8;
  const bonusEnergy = mergeSteps >= 2 ? Math.min(15, Math.max(3, Number(handoff.bonusEnergy) || 8)) : 4;

  state.star += bonusStar;
  state.starSum += bonusStar;
  state.en = Math.min(OVERFLOW_ENERGY, state.en + bonusEnergy);
  state.handoffClaimedDay = dateKey;

  let giftedIdx = -1;
  const itemId = typeof handoff.mergedItemId === 'string' && ITEMS[handoff.mergedItemId]
    ? handoff.mergedItemId
    : '';
  if (itemId && !ITEMS[itemId].isGenerator) {
    recordDex(state, itemId);
    // 放置在离中轴稍偏的空格，避免干扰 R3C2+R3C3 引导面团
    const empty = findNearestEmptyCell(state.board, idxOf(4, 2));
    if (empty !== -1) {
      state.board[empty] = { id: itemId, lock: 0 };
      giftedIdx = empty;
    }
  }

  return {
    applied: true as const,
    bonusStar,
    bonusEnergy,
    giftedItemId: itemId,
    giftedIdx,
    dateKey,
  };
}

export function serializeState(state: GameState): SerializedState {
  const compactBoard: Array<0 | string | [string, number]> = new Array(state.board.length);
  for (let i = 0; i < state.board.length; i += 1) {
    const c = state.board[i];
    if (!c) compactBoard[i] = 0;
    else if (c.lock > 0) compactBoard[i] = [c.id, c.lock];
    else compactBoard[i] = c.id;
  }
  return {
    v: SAVE_VERSION,
    ts: state.ts,
    en: state.en,
    enTs: state.enTs,
    teaCd: state.teaCd,
    star: state.star,
    starSum: state.starSum,
    coin: state.coin,
    mbt: state.milkBuysToday,
    mbd: state.milkBuyDay,
    recCnt: state.recCnt,
    mrgSum: state.mrgSum,
    ordSum: state.ordSum,
    shopName: state.shopName,
    firstDay: state.firstDay,
    dayCount: state.dayCount,
    fm: state.feverMeter,
    fu: state.feverUntil,
    gen: state.gen,
    board: compactBoard,
    fridge: state.fridge,
    orders: state.orders,
    nextOrderId: state.nextOrderId,
    daily: state.daily,
    areas: state.areas,
    cats: state.cats,
    dex: state.dex,
    dexCl: state.dexClaimed || [],
    achCl: state.achClaimed || [],
    wb: state.webBrokenSum || 0,
    fv: state.feverSum || 0,
    os: state.orderStreak || 0,
    md: state.mealsDay || '',
    mc: state.mealsClaimed || [],
    sn: state.supplyNextAt || 0,
    photo: state.photo,
    tut: state.tutorialDone ? 1 : 0,
    gs: state.guideSeen ? 1 : 0,
    muted: state.muted ? 1 : 0,
    hcd: state.handoffClaimedDay || '',
    frd: state.followRefillDone ? 1 : 0,
    srd: state.shareRefillDay || '',
    src: state.shareRefillCount || 0,
  };
}

/**
 * 反序列化并自动兼容 v1（原小红书存档 Schema）-> v2 迁移与异常兜底。
 */
export function deserializeState(raw: unknown, nowMs?: number): GameState {
  const base = createInitialState(nowMs);
  if (!raw || typeof raw !== 'object') return base;
  const rec = raw as Partial<SerializedState>;
  if (typeof rec.v === 'number' && rec.v > SAVE_VERSION) return base;

  base.v = SAVE_VERSION;
  base.ts = typeof rec.ts === 'number' && Number.isFinite(rec.ts) ? rec.ts : base.ts;
  base.en = typeof rec.en === 'number' && Number.isFinite(rec.en) ? Math.max(0, Math.min(OVERFLOW_ENERGY, rec.en)) : base.en;
  base.enTs = typeof rec.enTs === 'number' && Number.isFinite(rec.enTs) ? rec.enTs : base.enTs;
  base.teaCd = typeof rec.teaCd === 'number' ? rec.teaCd : 0;
  base.star = typeof rec.star === 'number' && Number.isFinite(rec.star) ? Math.max(0, rec.star) : 0;
  base.starSum = typeof rec.starSum === 'number' && Number.isFinite(rec.starSum) ? Math.max(base.star, rec.starSum) : base.star;
  base.coin = typeof rec.coin === 'number' && Number.isFinite(rec.coin) ? Math.max(0, rec.coin) : 20;
  base.milkBuysToday = typeof rec.mbt === 'number' ? Math.max(0, rec.mbt) : 0;
  base.milkBuyDay = typeof rec.mbd === 'string' ? rec.mbd : base.milkBuyDay;
  base.recCnt = typeof rec.recCnt === 'number' ? Math.max(0, Math.min(3, rec.recCnt)) : 0;
  base.mrgSum = typeof rec.mrgSum === 'number' ? Math.max(0, rec.mrgSum) : 0;
  base.ordSum = typeof rec.ordSum === 'number' ? Math.max(0, rec.ordSum) : 0;
  base.shopName = typeof rec.shopName === 'string' && rec.shopName.trim() ? rec.shopName.trim().slice(0, 12) : base.shopName;
  base.firstDay = typeof rec.firstDay === 'string' ? rec.firstDay : base.firstDay;
  base.dayCount = typeof rec.dayCount === 'number' ? Math.max(1, rec.dayCount) : 1;
  base.feverMeter = typeof rec.fm === 'number' ? Math.max(0, Math.min(99, rec.fm)) : 20;
  base.feverUntil = typeof rec.fu === 'number' ? rec.fu : 0;
  base.tutorialDone = !!rec.tut;
  base.guideSeen = !!rec.gs;
  base.muted = !!rec.muted;
  base.handoffClaimedDay = typeof rec.hcd === 'string' ? rec.hcd : '';
  base.followRefillDone = Boolean(rec.frd);
  base.shareRefillDay = typeof rec.srd === 'string' && rec.srd ? rec.srd : base.shareRefillDay;
  base.shareRefillCount = typeof rec.src === 'number' ? Math.max(0, Math.min(MAX_DAILY_SHARE_REFILLS, rec.src)) : 0;

  if (rec.gen && rec.gen.G1 && rec.gen.G2) {
    base.gen = {
      G1: { ...base.gen.G1, ...rec.gen.G1 },
      G2: { ...base.gen.G2, ...rec.gen.G2 },
    };
  }
  if (Array.isArray(rec.board) && rec.board.length === BOARD_SIZE) {
    const restored: Array<BoardCell | null> = new Array(BOARD_SIZE);
    for (let i = 0; i < BOARD_SIZE; i += 1) {
      const entry = rec.board[i];
      if (!entry) restored[i] = null;
      else if (Array.isArray(entry) && ITEMS[entry[0]]) restored[i] = { id: entry[0], lock: Number(entry[1]) || 0 };
      else if (typeof entry === 'string' && ITEMS[entry]) restored[i] = { id: entry, lock: 0 };
      else restored[i] = null;
    }
    base.board = restored;
  }
  if (Array.isArray(rec.fridge)) {
    base.fridge = rec.fridge.filter((id) => !!ITEMS[id]).slice(0, 8);
  }
  if (Array.isArray(rec.orders) && rec.orders.length === 3) {
    base.orders = rec.orders;
  }
  if (typeof rec.nextOrderId === 'number') base.nextOrderId = rec.nextOrderId;
  if (rec.daily && typeof rec.daily === 'object') base.daily = rec.daily;
  if (Array.isArray(rec.areas) && rec.areas.length === 5) {
    base.areas = rec.areas.map((v) => Math.max(0, Math.min(2, Number(v) || 0)));
  }
  if (rec.cats && Array.isArray(rec.cats.unlocked)) {
    base.cats = {
      unlocked: rec.cats.unlocked.filter((id) => id >= 1 && id <= 6),
      petCd: { ...(rec.cats.petCd || {}) },
    };
    if (base.cats.unlocked.length === 0) base.cats.unlocked = [1];
  }
  if (Array.isArray(rec.dex)) {
    base.dex = rec.dex.filter((id) => DEX_IDS.indexOf(id) !== -1);
    if (base.dex.length === 0) base.dex = ['A1'];
  }
  if (Array.isArray(rec.dexCl)) base.dexClaimed = rec.dexCl.slice();
  if (Array.isArray(rec.achCl)) base.achClaimed = rec.achCl.slice();
  if (typeof rec.wb === 'number') base.webBrokenSum = Math.max(0, rec.wb);
  if (typeof rec.fv === 'number') base.feverSum = Math.max(0, rec.fv);
  if (typeof rec.os === 'number') base.orderStreak = Math.max(0, Math.min(4, rec.os));
  if (typeof rec.md === 'string') base.mealsDay = rec.md;
  if (Array.isArray(rec.mc)) base.mealsClaimed = rec.mc.slice();
  if (typeof rec.sn === 'number') base.supplyNextAt = rec.sn;
  if (rec.photo && typeof rec.photo === 'object') {
    base.photo = {
      filter: Math.max(0, Math.min(3, Number(rec.photo.filter) || 0)),
      cats: Array.isArray(rec.photo.cats)
        ? rec.photo.cats.slice(0, 6).map((c) =>
            c && c.id === 1 && Math.abs(c.x - 0.22) < 0.005 && Math.abs(c.y - 0.78) < 0.005
              ? { ...c, x: 0.28, y: 0.50 }
              : c,
          )
        : base.photo.cats,
      desserts: Array.isArray(rec.photo.desserts) ? rec.photo.desserts.slice(0, 8) : [],
      stickers: Array.isArray(rec.photo.stickers) ? rec.photo.stickers.slice(0, 6) : base.photo.stickers,
    };
  }

  tickTime(base, nowMs);
  return base;
}

export function buildVisitSnapshot(state: GameState): VisitSnapshotCompact {
  const catsArr = (state.photo?.cats || []).slice(0, 6).map((c): [number, number, number, number, number, number] => [
    c.id,
    Math.round(c.x * 1000),
    Math.round(c.y * 1000),
    c.pose || 0,
    Math.round((c.scale || 1) * 100),
    c.flip ? 1 : 0,
  ]);
  const dessArr = (state.photo?.desserts || []).slice(0, 8).map((d): [string, number, number] => [
    d.id,
    Math.round(d.x * 1000),
    Math.round(d.y * 1000),
  ]);
  const stkArr = (state.photo?.stickers || []).slice(0, 6).map((k): [number, number, number, number] => [
    k.id,
    Math.round(k.x * 1000),
    Math.round(k.y * 1000),
    Math.round(k.rot || 0),
  ]);
  return {
    v: 1,
    n: String(state.shopName || '猫猫甜品屋').slice(0, 12),
    d: state.dayCount || 1,
    f: state.photo?.filter || 0,
    a: state.areas.slice(0, 5),
    x: state.dex.length,
    s: state.starSum,
    ds: state.daily?.done ? state.daily.dateKey : '',
    c: catsArr,
    p: dessArr,
    k: stkArr,
  };
}

export function parseVisitSnapshot(snap: unknown): VisitSnapshotParsed | null {
  if (!snap || typeof snap !== 'object') return null;
  const s = snap as Partial<VisitSnapshotCompact>;
  if (s.v !== 1 || !Array.isArray(s.a)) return null;
  return {
    shopName: String(s.n || '好友的猫猫甜品屋').slice(0, 12),
    dayCount: Math.max(1, Number(s.d) || 1),
    filter: Math.max(0, Math.min(3, Number(s.f) || 0)),
    areas: s.a.slice(0, 5).map((v) => Math.max(0, Math.min(2, Number(v) || 0))),
    dexCount: Math.max(0, Math.min(20, Number(s.x) || 0)),
    starSum: Math.max(0, Number(s.s) || 0),
    dailyStamp: typeof s.ds === 'string' ? s.ds : '',
    cats: Array.isArray(s.c)
      ? s.c.slice(0, 6).map((c) => ({
          id: c[0],
          x: (c[1] || 300) / 1000,
          y: (c[2] || 700) / 1000,
          pose: c[3] || 0,
          scale: (c[4] || 100) / 100,
          flip: !!c[5],
        }))
      : [],
    desserts: Array.isArray(s.p)
      ? s.p.slice(0, 8).map((d) => ({
          id: d[0],
          x: (d[1] || 500) / 1000,
          y: (d[2] || 650) / 1000,
        }))
      : [],
    stickers: Array.isArray(s.k)
      ? s.k.slice(0, 6).map((k) => ({
          id: k[0],
          x: (k[1] || 200) / 1000,
          y: (k[2] || 200) / 1000,
          rot: k[3] || 0,
        }))
      : [],
  };
}
