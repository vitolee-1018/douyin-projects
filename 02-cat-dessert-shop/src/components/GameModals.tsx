/**
 * 《猫猫甜品屋》落地页全部业务抽屉与弹窗组件
 * 覆盖：店铺 5 区域翻新 / 6 只猫咪与入店剧情 / 20 款甜品图鉴 / 备餐冰箱与奶瓶杂货 /
 * 定时三餐补给 / 15 项成就与头衔 / 每日同题品鉴单 / 开放域排行榜 / 高阶出售确认 / 自定义店名 / 5 步新手引导
 */
import { memo, useEffect, useState } from 'react';
import { Input, ScrollView, Text, View } from '@tarojs/components';
import { BakeryButton, BakeryIcon } from '@/components/BakeryUi';
import {
  AREAS,
  CATS,
  CHAINS,
  CHAIN_META,
  ITEMS,
  MAX_ENERGY,
  findBoardIndicesForReq,
  getAchievementsProgress,
  getCurrentShopTitle,
  getDailySpecialMenu,
  getDexDiscoveryReward,
  getFridgeCapacity,
  getMealStatus,
  getMilkPrice,
  getSocialRefillStatus,
  getTotalAreaProgress,
  type CatDef,
  type GameState,
} from '@/core';
import type { RankListResponse, ShopNameCensorResponse } from '@/lib/cat-platform-adapter';

export type ModalType =
  | null
  | 'renovate'
  | 'cats'
  | 'catStory'
  | 'dex'
  | 'fridge'
  | 'supply'
  | 'ach'
  | 'daily'
  | 'rank'
  | 'confirmSell'
  | 'rename'
  | 'noEnergy'
  | 'tutorial';

export interface GameModalsProps {
  modal: ModalType;
  state: GameState;
  nowMs: number;
  storyCat: CatDef | null;
  confirmSellIdx: number;
  rankTab: 1 | 2;
  rankLoading: boolean;
  rankError?: string;
  rankData: RankListResponse | null;
  tutStep: number;
  onClose: () => void;
  onRetryRank?: () => void;
  onRenovate: (areaIdx: number) => void;
  onPetCat: (catId: number) => void;
  onClaimDex: (itemId: string) => void;
  onTakeFridge: (fridgeIdx: number) => void;
  onBuyMilk: () => void;
  onClaimTimedSupply: () => void;
  onClaimMeal: (slotId: 'morning' | 'afternoon' | 'evening') => void;
  onClaimAch: (achId: string) => void;
  onDeliverDaily: (dishIdx: number) => void;
  onGuideItem: (itemId: string) => void;
  onSwitchRankTab: (tab: 1 | 2) => void;
  onConfirmSell: (idx: number) => void;
  onSaveShopName: (name: string) => Promise<ShopNameCensorResponse>;
  onSocialRefill: (kind: 'follow' | 'share') => void;
  onOpenSupply: () => void;
  onOpenPhoto: () => void;
  onReplayTutorial: () => void;
  onTutNext: () => void;
  onTutSkip: () => void;
}

const TUTORIAL_STEPS = [
  {
    title: '欢迎来到猫猫甜品屋！',
    desc: '把棋盘上两枚相同的甜品拖到一起（或依次轻点两枚），就能二合升级成更美味的法式甜品！在蛛网旁合成还能直接扫开蛛网收获里面的甜品~',
  },
  {
    title: '点烤箱和咖啡机拿食材',
    desc: '轻点复古烤箱或奶油咖啡机就能弹出新食材。连续合成攒满呼噜进度条，开启 10 秒「猫猫踩奶 Fever」，期间点机器完全不耗体力！',
  },
  {
    title: '交付订单赚星星和体力',
    desc: '合出顾客点的甜品后点绿色「交付」立得星星和体力！不知道怎么合？轻点未完成订单，底部立刻标出合成路线并高亮对应机器~',
  },
  {
    title: '翻新 5 大区域，收留 6 只猫猫',
    desc: '攒够 25 颗装潢星点底栏「装修」，破旧小铺会一步步翻新为梦幻法式猫咖并迎来新流浪猫店员！轻点橱窗猫咪摸摸还能补体力哦~',
  },
  {
    title: '定时领体力 & 3:4 拍立得晒店',
    desc: '体力不够记得点「补给」领每日三餐免费体力，点「成就」升级店长头衔；点「晒小店」可自由摆拍猫猫和甜品，一键保存或分享好友串门！',
  },
];

function formatRemainMin(ms: number): string {
  const sec = Math.max(1, Math.ceil(ms / 1000));
  if (sec < 60) return `${sec}秒`;
  const min = Math.ceil(sec / 60);
  return `${min}分钟`;
}

export const GameModals = memo(function GameModals(props: GameModalsProps) {
  const {
    modal,
    state,
    nowMs,
    storyCat,
    confirmSellIdx,
    rankTab,
    rankLoading,
    rankError,
    rankData,
    tutStep,
    onClose,
  } = props;

  const [nameDraft, setNameDraft] = useState(state.shopName);
  const [nameSaving, setNameSaving] = useState(false);
  const [nameError, setNameError] = useState('');
  const [localNowMs, setLocalNowMs] = useState(() => Math.max(nowMs, Date.now()));

  useEffect(() => {
    if (modal === 'rename') {
      setNameDraft(state.shopName);
      setNameSaving(false);
      setNameError('');
    }
  }, [modal, state.shopName]);

  // 仅当猫咪冷却/补给倒计时弹窗打开时本地 1s 刷新，避免根组件每秒重渲染
  useEffect(() => {
    if (modal !== 'cats' && modal !== 'supply') return;
    setLocalNowMs(Date.now());
    const timer = setInterval(() => {
      setLocalNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [modal]);

  if (!modal) return null;

  const effectiveNowMs =
    modal === 'cats' || modal === 'supply' ? Math.max(nowMs, localNowMs) : nowMs;

  // 新手引导弹窗（居中卡片）
  if (modal === 'tutorial') {
    const step = TUTORIAL_STEPS[Math.min(tutStep, TUTORIAL_STEPS.length - 1)] || TUTORIAL_STEPS[0];
    const isLast = tutStep >= TUTORIAL_STEPS.length - 1;
    return (
      <View className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-6">
        <View className="w-full max-w-sm rounded-2xl border-2 border-[#E89B4C] bg-[#FFFBF4] p-5 shadow-xl">
          <View className="mb-3 flex flex-row items-center justify-between">
            <View className="rounded-full bg-[#FFF1D6] px-3 py-1">
              <Text className="text-xs font-bold text-[#C76E24]">
                新手引导 {tutStep + 1}/{TUTORIAL_STEPS.length}
              </Text>
            </View>
            <View className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F3E6D3]" onClick={props.onTutSkip}>
              <BakeryIcon name="x" size={15} color="#5B3E31" />
            </View>
          </View>
          <Text className="mb-2 block text-base font-bold text-[#5B3E31]">{step.title}</Text>
          <Text className="mb-4 block text-sm leading-relaxed text-[#7E5E4B]">{step.desc}</Text>
          <View className="mb-4 flex flex-row items-center justify-center gap-2">
            {TUTORIAL_STEPS.map((_, idx) => (
              <View
                key={idx}
                className={
                  idx === tutStep
                    ? 'h-2 w-5 rounded-full bg-[#E89B4C]'
                    : 'h-2 w-2 rounded-full bg-[#E5D3BC]'
                }
              />
            ))}
          </View>
          <View className="flex flex-row gap-3">
            <BakeryButton
              variant="outline"
              className="flex-1 rounded-xl border-[#D5BC9D] bg-[#FFFBF4] text-[#5B3E31]"
              onClick={props.onTutSkip}
            >
              跳过
            </BakeryButton>
            <BakeryButton
              className="flex-1 rounded-xl bg-[#E89B4C] text-white"
              onClick={props.onTutNext}
            >
              {isLast ? '开始营业' : '下一步'}
            </BakeryButton>
          </View>
        </View>
      </View>
    );
  }

  let title = '小店面板';
  if (modal === 'renovate') title = `法式甜品店翻新（当前 ★${state.star}）`;
  else if (modal === 'cats') title = `流浪猫店员（${state.cats.unlocked.length}/6）`;
  else if (modal === 'catStory' && storyCat) title = `新猫猫入店：${storyCat.name}`;
  else if (modal === 'dex') title = `法式甜品图鉴（${state.dex.length}/20）`;
  else if (modal === 'fridge') title = `备餐冰箱（${state.fridge.length}/${getFridgeCapacity(state)}）· 金币 ${state.coin}`;
  else if (modal === 'supply') title = '定时体力补给站';
  else if (modal === 'ach') title = `成就与头衔（${state.achClaimed.length}/15）`;
  else if (modal === 'daily') title = `今日品鉴 · ${getDailySpecialMenu(state.daily.dateKey).theme}`;
  else if (modal === 'rank') title = '猫猫甜品屋排行榜';
  else if (modal === 'confirmSell') title = '确认出售高阶甜品';
  else if (modal === 'rename') title = '修改甜品屋店名（限 12 字）';
  else if (modal === 'noEnergy') title = '体力用完啦';

  const renderBody = () => {
    if (modal === 'renovate') {
      const prog = getTotalAreaProgress(state);
      return (
        <View className="flex flex-col gap-3 pb-4">
          <View className="flex flex-row items-center justify-between rounded-xl bg-[#FFF3DE] px-3 py-2">
            <Text className="text-xs font-semibold text-[#8F4F1C]">
              总装潢进度 {prog}/10（满级解锁第 20 枚庆典蛋糕）
            </Text>
            <View className="flex flex-row items-center gap-1">
              <BakeryIcon name="star" size={14} color="#E89B4C" />
              <Text className="text-sm font-bold text-[#C76E24]">{state.star}</Text>
            </View>
          </View>
          {AREAS.map((area) => {
            const curLv = state.areas[area.index] || 0;
            const maxed = curLv >= 2;
            const nextTier = curLv === 0 ? area.lv1 : area.lv2;
            const affordable = !maxed && state.star >= nextTier.cost;
            return (
              <View
                key={area.index}
                className="flex flex-col gap-2 rounded-xl border border-[#E5D3BC] bg-[#FFFBF4] p-3"
              >
                <View className="flex flex-row items-center justify-between">
                  <View className="flex flex-row items-center gap-2">
                    <View className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FFF1D6]">
                      <BakeryIcon name="store" size={15} color="#C76E24" />
                    </View>
                    <Text className="text-sm font-bold text-[#5B3E31]">{area.name}</Text>
                  </View>
                  <View className="rounded-full bg-[#F3E6D3] px-2 py-0.5">
                    <Text className="text-xs font-semibold text-[#7E5E4B]">
                      {maxed ? '已满级 Lv.2' : `Lv.${curLv} → Lv.${curLv + 1}`}
                    </Text>
                  </View>
                </View>
                <Text className="text-xs text-[#7E5E4B]">
                  {maxed ? `当前精致状态：${area.lv2.title}` : `${nextTier.title} · ${nextTier.desc}`}
                </Text>
                <View className="flex flex-row items-center justify-between">
                  <Text className="text-xs font-semibold text-[#5F9E7E]">
                    {maxed ? '全部增益已激活' : nextTier.perk}
                  </Text>
                  {maxed ? (
                    <View className="rounded-lg bg-[#E8F6EE] px-3 py-1">
                      <Text className="text-xs font-bold text-[#3D7A5A]">已完成</Text>
                    </View>
                  ) : (
                    <BakeryButton
                      size="sm"
                      className={
                        affordable
                          ? 'rounded-lg bg-[#E89B4C] px-3 text-xs font-bold text-white'
                          : 'rounded-lg bg-[#E5D8C7] px-3 text-xs font-semibold text-[#9C7A65]'
                      }
                      onClick={() => props.onRenovate(area.index)}
                    >
                      ★{nextTier.cost} 翻新
                    </BakeryButton>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      );
    }

    if (modal === 'cats') {
      return (
        <View className="flex flex-col gap-3 pb-4">
          {CATS.map((cat) => {
            const unlocked = state.cats.unlocked.includes(cat.id);
            const cdUntil = state.cats.petCd[String(cat.id)] || 0;
            const canPet = unlocked && effectiveNowMs >= cdUntil;
            return (
              <View
                key={cat.id}
                className="flex flex-row items-center justify-between rounded-xl border border-[#E5D3BC] bg-[#FFFBF4] p-3"
              >
                <View className="flex flex-1 flex-row items-center gap-3 pr-2">
                  <View
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#5B3E31]"
                    style={{ backgroundColor: unlocked ? cat.bodyColor : '#E5DDD5' }}
                  >
                    <BakeryIcon name="cat" size={20} color="#5B3E31" />
                  </View>
                  <View className="flex flex-1 flex-col">
                    <Text className="text-sm font-bold text-[#5B3E31]">
                      #{cat.id} {cat.name}
                    </Text>
                    <Text className="text-xs text-[#9C7A65]">{cat.breed}</Text>
                    <Text className="mt-0.5 text-xs text-[#7E5E4B]">
                      {unlocked ? cat.barks[0] : `翻新区域 ${cat.id - 1} 后入店解锁`}
                    </Text>
                  </View>
                </View>
                {unlocked ? (
                  <BakeryButton
                    size="sm"
                    className={
                      canPet
                        ? 'shrink-0 rounded-lg bg-[#F07C8C] px-3 text-xs font-bold text-white'
                        : 'shrink-0 rounded-lg bg-[#F3E6D3] px-3 text-xs font-semibold text-[#9C7A65]'
                    }
                    onClick={() => props.onPetCat(cat.id)}
                  >
                    {canPet ? '摸摸 +5⚡' : formatRemainMin(cdUntil - effectiveNowMs)}
                  </BakeryButton>
                ) : (
                  <View className="shrink-0 rounded-lg bg-[#EFE7DD] px-2.5 py-1">
                    <Text className="text-xs font-semibold text-[#9C7A65]">待收留</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      );
    }

    if (modal === 'catStory' && storyCat) {
      return (
        <View className="flex flex-col gap-3 pb-4">
          <View className="flex flex-row items-center gap-3 rounded-xl bg-[#FFF3DE] p-3">
            <View
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#5B3E31]"
              style={{ backgroundColor: storyCat.bodyColor }}
            >
              <BakeryIcon name="heart" size={22} color="#F07C8C" />
            </View>
            <View className="flex flex-col">
              <Text className="text-base font-bold text-[#5B3E31]">{storyCat.name}</Text>
              <Text className="text-xs text-[#9C7A65]">{storyCat.breed}</Text>
            </View>
          </View>
          <View className="flex flex-col gap-2 rounded-xl border border-[#E5D3BC] bg-[#FFFBF4] p-3">
            {storyCat.story.map((line, i) => (
              <Text key={i} className="block text-sm leading-relaxed text-[#5B3E31]">
                {line}
              </Text>
            ))}
          </View>
          <View className="flex flex-row gap-3">
            <BakeryButton
              variant="outline"
              className="flex-1 rounded-xl border-[#E89B4C] bg-[#FFFBF4] text-[#C76E24]"
              onClick={() => {
                onClose();
                props.onOpenPhoto();
              }}
            >
              合影晒小店
            </BakeryButton>
            <BakeryButton className="flex-1 rounded-xl bg-[#E89B4C] text-white" onClick={onClose}>
              欢迎入店
            </BakeryButton>
          </View>
        </View>
      );
    }

    if (modal === 'dex') {
      const groups: Array<'A' | 'B' | 'C' | 'S'> = ['A', 'B', 'C', 'S'];
      return (
        <View className="flex flex-col gap-4 pb-4">
          {groups.map((code) => {
            const meta = CHAIN_META[code];
            const ids = code === 'S' ? ['S1'] : CHAINS[code];
            return (
              <View key={code} className="flex flex-col gap-2">
                <View className="flex flex-row items-center justify-between">
                  <Text className="text-sm font-bold text-[#5B3E31]">{meta.label}</Text>
                  <Text className="text-xs text-[#9C7A65]">{meta.genName}</Text>
                </View>
                <View className="grid grid-cols-3 gap-2">
                  {ids.map((id) => {
                    const def = ITEMS[id];
                    const unlocked = state.dex.includes(id);
                    const claimed = state.dexClaimed.includes(id);
                    const rew = getDexDiscoveryReward(id);
                    return (
                      <View
                        key={id}
                        className={
                          unlocked
                            ? 'flex flex-col items-center justify-between rounded-xl border border-[#E5D3BC] bg-[#FFFBF4] p-2'
                            : 'flex flex-col items-center justify-between rounded-xl border border-dashed border-[#D8C5AF] bg-[#F6EDE1] p-2 opacity-75'
                        }
                      >
                        <View
                          className="mb-1 flex h-8 w-8 items-center justify-center rounded-full border border-[#5B3E31]"
                          style={{ backgroundColor: unlocked ? def.color : '#E5DDD5' }}
                        >
                          <Text className="text-xs font-bold text-[#5B3E31]">
                            {unlocked ? `L${def.level}` : '?'}
                          </Text>
                        </View>
                        <Text className="text-center text-xs font-bold text-[#5B3E31]">
                          {unlocked ? def.name : '未解锁'}
                        </Text>
                        {unlocked && !claimed ? (
                          <BakeryButton
                            size="sm"
                            className="mt-1.5 h-6 rounded-md bg-[#F07C8C] px-2 text-xs text-white"
                            onClick={() => props.onClaimDex(id)}
                          >
                            领★{rew.star}
                          </BakeryButton>
                        ) : (
                          <Text className="mt-1 text-xs text-[#9C7A65]">
                            {unlocked ? '已收录' : '合成解锁'}
                          </Text>
                        )}
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      );
    }

    if (modal === 'fridge') {
      const cap = getFridgeCapacity(state);
      const milkPrice = getMilkPrice(state);
      const canBuyMilk = state.milkBuysToday < 5 && state.coin >= milkPrice;
      return (
        <View className="flex flex-col gap-3 pb-4">
          <View className="flex flex-row items-center justify-between rounded-xl border border-[#E89B4C] bg-[#FFF5E2] p-3">
            <View className="flex flex-col">
              <Text className="text-sm font-bold text-[#5B3E31]">金币杂货篮 · 小猫奶瓶 (+6⚡)</Text>
              <Text className="text-xs text-[#9C7A65]">
                今日已购 {state.milkBuysToday}/5 次 · 可合并升级满格奶桶 (+35⚡)
              </Text>
            </View>
            <BakeryButton
              size="sm"
              className={
                canBuyMilk
                  ? 'shrink-0 rounded-lg bg-[#E89B4C] px-3 text-xs font-bold text-white'
                  : 'shrink-0 rounded-lg bg-[#E5D8C7] px-3 text-xs font-semibold text-[#9C7A65]'
              }
              onClick={props.onBuyMilk}
            >
              {state.milkBuysToday >= 5 ? '明日再来' : `${milkPrice}币兑换`}
            </BakeryButton>
          </View>

          <Text className="text-xs text-[#9C7A65]">
            备餐冰箱（{state.fridge.length}/{cap} 格）：选中棋盘甜品后可存入冰箱，点下方取出到棋盘。
          </Text>

          {state.fridge.length === 0 ? (
            <View className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D8C5AF] bg-[#FFFBF4] py-8">
              <BakeryIcon name="package" size={24} color="#B89B82" />
              <Text className="mt-2 text-xs text-[#9C7A65]">冰箱空空的，棋盘空间紧张时可以存进来哦~</Text>
            </View>
          ) : (
            <View className="grid grid-cols-2 gap-2">
              {state.fridge.map((id, idx) => {
                const def = ITEMS[id];
                return (
                  <View
                    key={`${id}-${idx}`}
                    className="flex flex-row items-center justify-between rounded-xl border border-[#E5D3BC] bg-[#FFFBF4] p-2.5"
                  >
                    <View className="flex flex-col">
                      <Text className="text-xs font-bold text-[#5B3E31]">{def?.name || id}</Text>
                      <Text className="text-xs text-[#9C7A65]">Lv.{def?.level || 1}</Text>
                    </View>
                    <BakeryButton
                      size="sm"
                      className="rounded-lg bg-[#7CB798] px-2.5 text-xs font-bold text-white"
                      onClick={() => props.onTakeFridge(idx)}
                    >
                      取出
                    </BakeryButton>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      );
    }

    if (modal === 'supply') {
      const meals = getMealStatus(state, effectiveNowMs);
      const timedReady = effectiveNowMs >= (state.supplyNextAt || 0);
      return (
        <View className="flex flex-col gap-3 pb-4">
          <View className="flex flex-row items-center justify-between rounded-xl border border-[#E89B4C] bg-[#FFF5E2] p-3">
            <View className="flex flex-row items-center gap-2.5">
              <View className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FFE7BD]">
                <BakeryIcon name="gift" size={18} color="#C76E24" />
              </View>
              <View className="flex flex-col">
                <Text className="text-sm font-bold text-[#5B3E31]">30 分钟循环体力盒</Text>
                <Text className="text-xs text-[#9C7A65]">免费领取 +8⚡，定时回店续航</Text>
              </View>
            </View>
            <BakeryButton
              size="sm"
              className={
                timedReady
                  ? 'shrink-0 rounded-lg bg-[#E89B4C] px-3 text-xs font-bold text-white'
                  : 'shrink-0 rounded-lg bg-[#E5D8C7] px-3 text-xs font-semibold text-[#9C7A65]'
              }
              onClick={props.onClaimTimedSupply}
            >
              {timedReady ? '领取 +8⚡' : formatRemainMin((state.supplyNextAt || 0) - effectiveNowMs)}
            </BakeryButton>
          </View>

          {meals.map((m) => (
            <View
              key={m.id}
              className="flex flex-row items-center justify-between rounded-xl border border-[#E5D3BC] bg-[#FFFBF4] p-3"
            >
              <View className="flex flex-row items-center gap-2.5">
                <View className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E8F6EE]">
                  <BakeryIcon name="clock" size={18} color="#4A8B6B" />
                </View>
                <View className="flex flex-col">
                  <Text className="text-sm font-bold text-[#5B3E31]">{m.name}</Text>
                  <Text className="text-xs text-[#9C7A65]">{m.desc}</Text>
                </View>
              </View>
              <BakeryButton
                size="sm"
                className={
                  m.canClaim
                    ? 'shrink-0 rounded-lg bg-[#7CB798] px-3 text-xs font-bold text-white'
                    : 'shrink-0 rounded-lg bg-[#EFE7DD] px-3 text-xs font-semibold text-[#9C7A65]'
                }
                onClick={() => props.onClaimMeal(m.id)}
              >
                {m.claimed ? '已领取' : m.active ? '领取' : '未到点'}
              </BakeryButton>
            </View>
          ))}
        </View>
      );
    }

    if (modal === 'ach') {
      const list = getAchievementsProgress(state).sort((a, b) => Number(b.ready) - Number(a.ready) || Number(a.claimed) - Number(b.claimed));
      const shopTitle = getCurrentShopTitle(state);
      return (
        <View className="flex flex-col gap-3 pb-4">
          <View className="flex flex-row items-center justify-between rounded-xl bg-[#FFF3DE] p-3">
            <View className="flex flex-row items-center gap-2">
              <BakeryIcon name="award" size={18} color="#C76E24" />
              <Text className="text-sm font-bold text-[#5B3E31]">当前头衔：{shopTitle}</Text>
            </View>
            <BakeryButton
              size="sm"
              variant="outline"
              className="rounded-lg border-[#D5BC9D] bg-[#FFFBF4] px-2.5 text-xs text-[#5B3E31]"
              onClick={props.onReplayTutorial}
            >
              玩法指南
            </BakeryButton>
          </View>

          {list.map((a) => (
            <View
              key={a.id}
              className="flex flex-row items-center justify-between rounded-xl border border-[#E5D3BC] bg-[#FFFBF4] p-3"
            >
              <View className="flex flex-1 flex-col pr-2">
                <Text className="text-sm font-bold text-[#5B3E31]">{a.title}</Text>
                <Text className="text-xs text-[#7E5E4B]">
                  {a.desc}（{a.current}/{a.target}）
                </Text>
                <Text className="mt-0.5 text-xs text-[#C76E24]">
                  奖励：★{a.star}
                  {a.energy > 0 ? ` · +${a.energy}⚡` : ''} · +{a.coin}币
                </Text>
              </View>
              <BakeryButton
                size="sm"
                className={
                  a.ready
                    ? 'shrink-0 rounded-lg bg-[#E89B4C] px-3 text-xs font-bold text-white'
                    : 'shrink-0 rounded-lg bg-[#EFE7DD] px-3 text-xs font-semibold text-[#9C7A65]'
                }
                onClick={() => props.onClaimAch(a.id)}
              >
                {a.claimed ? '已领' : a.ready ? '领奖' : '进行中'}
              </BakeryButton>
            </View>
          ))}
        </View>
      );
    }

    if (modal === 'daily') {
      const menu = getDailySpecialMenu(state.daily.dateKey);
      return (
        <View className="flex flex-col gap-3 pb-4">
          <View className="rounded-xl bg-[#FFF3DE] p-3">
            <View className="flex flex-row items-center justify-between">
              <View className="flex flex-row items-center gap-1.5">
                <BakeryIcon name="calendar" size={15} color="#C76E24" />
                <Text className="text-sm font-bold text-[#5B3E31]">{menu.stampLabel}</Text>
              </View>
              <Text className="text-xs font-bold text-[#C76E24]">
                全额奖 ★{menu.rewardStar} + {menu.rewardEnergy}⚡
              </Text>
            </View>
            <Text className="mt-1 block text-xs text-[#7E5E4B]">
              全服同题挑战：逐道交付 3 款今日限定甜品，解锁拍立得专属金牌印章！
            </Text>
          </View>

          {menu.reqs.map((reqId, idx) => {
            const def = ITEMS[reqId];
            const delivered = state.daily.delivered[idx];
            const readyOnBoard = !delivered && Boolean(findBoardIndicesForReq(state.board, [reqId]));
            return (
              <View
                key={`${reqId}-${idx}`}
                className="flex flex-row items-center justify-between rounded-xl border border-[#E5D3BC] bg-[#FFFBF4] p-3"
              >
                <View className="flex flex-col">
                  <Text className="text-sm font-bold text-[#5B3E31]">
                    第 {idx + 1} 道：{def?.name || reqId}
                  </Text>
                  <Text className="text-xs text-[#9C7A65]">Lv.{def?.level || 3} 限定甜品</Text>
                </View>
                {delivered ? (
                  <View className="rounded-lg bg-[#E8F6EE] px-3 py-1">
                    <Text className="text-xs font-bold text-[#3D7A5A]">已交付</Text>
                  </View>
                ) : readyOnBoard ? (
                  <BakeryButton
                    size="sm"
                    className="rounded-lg bg-[#7CB798] px-3 text-xs font-bold text-white"
                    onClick={() => props.onDeliverDaily(idx)}
                  >
                    交付
                  </BakeryButton>
                ) : (
                  <BakeryButton
                    size="sm"
                    variant="outline"
                    className="rounded-lg border-[#D5BC9D] bg-[#FFFBF4] px-3 text-xs text-[#5B3E31]"
                    onClick={() => {
                      onClose();
                      props.onGuideItem(reqId);
                    }}
                  >
                    看合成路线
                  </BakeryButton>
                )}
              </View>
            );
          })}

          {state.daily.done ? (
            <View className="flex flex-col items-center gap-2 rounded-xl bg-[#E8F6EE] p-3">
              <Text className="text-sm font-bold text-[#2F5C45]">
                今日品鉴已完成！效率得分 {state.daily.score} 分
              </Text>
              <BakeryButton
                size="sm"
                className="rounded-lg bg-[#E89B4C] px-4 text-xs font-bold text-white"
                onClick={() => {
                  onClose();
                  props.onOpenPhoto();
                }}
              >
                带金牌印章去拍立得打卡
              </BakeryButton>
            </View>
          ) : null}
        </View>
      );
    }

    if (modal === 'rank') {
      const rankLabel =
        !rankLoading && rankData
          ? rankData.myRank != null
            ? `第 ${rankData.myRank} 名 · `
            : '未上榜 · '
          : '';
      return (
        <View className="flex flex-col gap-3 pb-4">
          <View className="flex flex-row gap-2">
            <BakeryButton
              size="sm"
              className={
                rankTab === 1
                  ? 'flex-1 rounded-xl bg-[#E89B4C] text-xs font-bold text-white'
                  : 'flex-1 rounded-xl bg-[#F3E6D3] text-xs font-semibold text-[#5B3E31]'
              }
              onClick={() => props.onSwitchRankTab(1)}
            >
              装潢总星榜
            </BakeryButton>
            <BakeryButton
              size="sm"
              className={
                rankTab === 2
                  ? 'flex-1 rounded-xl bg-[#E89B4C] text-xs font-bold text-white'
                  : 'flex-1 rounded-xl bg-[#F3E6D3] text-xs font-semibold text-[#5B3E31]'
              }
              onClick={() => props.onSwitchRankTab(2)}
            >
              今日品鉴速通榜
            </BakeryButton>
          </View>

          <View className="rounded-xl bg-[#FFF3DE] px-3 py-2">
            <Text className="text-xs font-semibold text-[#8F4F1C]">
              {rankTab === 1
                ? `我的小店：${rankLabel}★${rankData?.myScore ?? state.starSum} · ${state.cats.unlocked.length}/6 猫猫 · ${state.dex.length}/20 图鉴`
                : state.daily.done
                  ? `我的今日品鉴：${rankLabel}${rankData?.myScore ?? state.daily.score} 分`
                  : '完成「今日品鉴」3 道甜品即可登上今日速通榜！'}
            </Text>
          </View>

          {rankLoading ? (
            <View className="py-6 text-center">
              <Text className="text-xs text-[#9C7A65]">正在拉取猫咖店长榜单...</Text>
            </View>
          ) : rankError ? (
            <View className="flex flex-col items-center gap-2.5 py-6">
              <Text className="text-xs text-[#8B3345]">{rankError}</Text>
              <BakeryButton
                size="sm"
                className="rounded-xl bg-[#E89B4C] px-4 text-xs font-bold text-white"
                onClick={() => props.onRetryRank?.()}
              >
                重新加载
              </BakeryButton>
            </View>
          ) : !rankData || rankData.list.length === 0 ? (
            <View className="py-6 text-center">
              <Text className="text-xs text-[#9C7A65]">暂无榜单记录，完成订单或今日品鉴即可上榜</Text>
            </View>
          ) : (
            <View className="flex flex-col gap-2">
              {rankData.list.map((row, rIdx) => (
                <View
                  key={`${rankTab}-${row.rank}-${rIdx}`}
                  className={
                    row.isSelf
                      ? 'flex flex-row items-center justify-between rounded-xl border-2 border-[#E89B4C] bg-[#FFF7E6] px-3 py-2'
                      : 'flex flex-row items-center justify-between rounded-xl border border-[#E5D3BC] bg-[#FFFBF4] px-3 py-2'
                  }
                >
                  <View className="flex flex-row items-center gap-2.5">
                    <View className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F3E6D3]">
                      <Text className="text-xs font-bold text-[#5B3E31]">{row.rank}</Text>
                    </View>
                    <View className="flex flex-col">
                      <Text className="text-xs font-bold text-[#5B3E31]">
                        {row.shopName} {row.isSelf ? '（我）' : ''}
                      </Text>
                      <Text className="text-xs text-[#9C7A65]">
                        {row.shopTitle} · 猫{row.cats}/6
                      </Text>
                    </View>
                  </View>
                  <Text className="text-sm font-bold text-[#C76E24]">
                    {rankTab === 1 ? `★${row.score}` : `${row.score}分`}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      );
    }

    if (modal === 'confirmSell') {
      const cell = state.board[confirmSellIdx];
      const def = cell ? ITEMS[cell.id] : null;
      return (
        <View className="flex flex-col gap-4 pb-4">
          <Text className="text-sm leading-relaxed text-[#5B3E31]">
            确定出售高阶甜品「{def?.name || '甜品'}」（Lv.{def?.level || 4}）换取 {def?.sellCoin || 0} 金币吗？出售后 3 秒内可撤销。
          </Text>
          <View className="flex flex-row gap-3">
            <BakeryButton variant="outline" className="flex-1 rounded-xl border-[#D5BC9D]" onClick={onClose}>
              再留着
            </BakeryButton>
            <BakeryButton
              className="flex-1 rounded-xl bg-[#F07C8C] text-white"
              onClick={() => props.onConfirmSell(confirmSellIdx)}
            >
              确认出售
            </BakeryButton>
          </View>
        </View>
      );
    }

    if (modal === 'rename') {
      const handleSubmitName = async () => {
        if (nameSaving) return;
        const trimmed = nameDraft.trim();
        if (!trimmed) {
          setNameError('请输入 1~12 个字的店名');
          return;
        }
        setNameSaving(true);
        setNameError('');
        try {
          const res = await props.onSaveShopName(nameDraft);
          if (!res.ok) {
            if (res.status === 'rejected') {
              // 命中风险词时立即清空输入草稿，确保风险内容不在界面滞留展示
              setNameDraft('');
            }
            setNameError(res.message || '内容安全审核未通过，请修改后重试');
          }
        } finally {
          setNameSaving(false);
        }
      };

      return (
        <View className="flex flex-col gap-3 pb-2">
          <Input
            value={nameDraft}
            maxlength={12}
            disabled={nameSaving}
            confirmType="done"
            adjustPosition
            placeholder="输入你的法式甜品屋名字（限12字）"
            className="rounded-xl border border-[#D5BC9D] bg-[#FFFBF4] px-3 py-2 text-sm text-[#5B3E31]"
            onInput={(e: any) => {
              setNameDraft(String(e?.detail?.value ?? ''));
              if (nameError) setNameError('');
            }}
            onConfirm={() => void handleSubmitName()}
          />
          {nameError ? (
            <View className="rounded-xl border border-[#F07C8C] bg-[#FFEDF1] px-3 py-2">
              <Text className="block text-xs font-semibold leading-relaxed text-[#B4233C]">
                {nameError}
              </Text>
            </View>
          ) : (
            <Text className="block text-xs text-[#9C7A65]">
              店名将用于拍立得打卡图、排行榜与好友串门展示，保存前将进行内容安全检测。
            </Text>
          )}
          <View className="flex flex-row gap-3 pt-1">
            <BakeryButton
              variant="outline"
              disabled={nameSaving}
              className="flex-1 rounded-xl border-[#D5BC9D]"
              onClick={() => {
                if (!nameSaving) onClose();
              }}
            >
              取消
            </BakeryButton>
            <BakeryButton
              disabled={nameSaving}
              className="flex-1 rounded-xl bg-[#E89B4C] text-white"
              onClick={() => void handleSubmitName()}
            >
              {nameSaving ? '安全检测中...' : '保存店名'}
            </BakeryButton>
          </View>
        </View>
      );
    }

    return null;
  };

  if (modal === 'noEnergy') {
    const social = getSocialRefillStatus(state, effectiveNowMs);
    return (
      <View className="fixed inset-0 z-[60] flex flex-col justify-center bg-black/50 px-5" onClick={onClose}>
        <View
          className="flex flex-col rounded-2xl border-2 border-[#E89B4C] bg-[#FDF6EC] px-4 pt-4 pb-5 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <View className="mb-2 flex flex-row items-center justify-between">
            <View className="flex flex-row items-center gap-2">
              <View className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FFF1D6]">
                <BakeryIcon name="zap" size={17} color="#E89B4C" />
              </View>
              <View className="flex flex-col">
                <Text className="text-base font-bold text-[#5B3E31]">
                  {state.en <= 0 ? '体力用完啦' : '免费一键加满体力'}
                </Text>
                <Text className="text-xs text-[#9C7A65]">
                  {state.en >= MAX_ENERGY
                    ? `当前 ${state.en}/${MAX_ENERGY}⚡ 已满，用完后再来领更划算哦`
                    : `当前 ${state.en}/${MAX_ENERGY}⚡ · 完成任意小动作立刻加满`}
                </Text>
              </View>
            </View>
            <View
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3E6D3]"
              onClick={onClose}
            >
              <BakeryIcon name="x" size={16} color="#5B3E31" />
            </View>
          </View>

          <View className="mt-2 flex flex-col gap-2.5">
            {/* 引导 1：关注作者加满体力 */}
            <View className="flex flex-row items-center justify-between gap-2 rounded-xl border border-[#E89B4C] bg-[#FFF8EB] p-3">
              <View className="flex min-w-0 flex-1 flex-row items-center gap-2.5">
                <View className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFE8EE]">
                  <BakeryIcon name="heart" size={18} color="#EB5E74" />
                </View>
                <View className="flex min-w-0 flex-1 flex-col">
                  <Text className="text-sm font-bold text-[#5B3E31]">关注作者 · 立即加满</Text>
                  <Text className="text-xs text-[#9C7A65]">
                    {social.followAvailable
                      ? `点击关注即送满格 ${MAX_ENERGY}⚡ 体力`
                      : '已领取关注满体福利'}
                  </Text>
                </View>
              </View>
              <BakeryButton
                size="sm"
                className={
                  social.followAvailable
                    ? 'shrink-0 whitespace-nowrap rounded-lg bg-[#E89B4C] px-3 text-xs font-bold text-white'
                    : 'shrink-0 whitespace-nowrap rounded-lg bg-[#E5D8C7] px-3 text-xs font-semibold text-[#9C7A65]'
                }
                onClick={() => {
                  if (social.followAvailable) {
                    props.onSocialRefill('follow');
                  }
                }}
              >
                {social.followAvailable ? '关注加满' : '已领完'}
              </BakeryButton>
            </View>

            {/* 引导 2：分享好友加满体力 */}
            <View className="flex flex-row items-center justify-between gap-2 rounded-xl border border-[#7CB798] bg-[#EEF9F2] p-3">
              <View className="flex min-w-0 flex-1 flex-row items-center gap-2.5">
                <View className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#D7EFE1]">
                  <BakeryIcon name="gift" size={18} color="#3B7D5D" />
                </View>
                <View className="flex min-w-0 flex-1 flex-col">
                  <Text className="text-sm font-bold text-[#2F5C45]">分享好友 · 立即加满</Text>
                  <Text className="text-xs text-[#4A8065]">
                    今日剩余 {social.shareRemainingToday}/{social.shareMaxDaily} 次 · 满格 {MAX_ENERGY}⚡
                  </Text>
                </View>
              </View>
              {social.shareRemainingToday > 0 ? (
                <BakeryButton
                  size="sm"
                  openType="share"
                  className="shrink-0 whitespace-nowrap rounded-lg bg-[#68AF8D] px-3 text-xs font-bold text-white"
                  onClick={() => props.onSocialRefill('share')}
                >
                  分享加满
                </BakeryButton>
              ) : (
                <BakeryButton
                  size="sm"
                  className="shrink-0 whitespace-nowrap rounded-lg bg-[#E5D8C7] px-3 text-xs font-semibold text-[#9C7A65]"
                  onClick={onClose}
                >
                  明日再来
                </BakeryButton>
              )}
            </View>
          </View>

          <View className="mt-3.5 flex flex-row items-center justify-between border-t border-[#EFE1CD] pt-3">
            <View
              className="rounded-lg bg-[#FFF3DE] px-3 py-1.5"
              onClick={props.onOpenSupply}
            >
              <Text className="text-xs font-bold text-[#8F4F1C]">去补给站领定时体力</Text>
            </View>
            <View className="px-2 py-1.5" onClick={onClose}>
              <Text className="text-xs text-[#9C7A65]">先歇会（2分+1⚡）</Text>
            </View>
          </View>
        </View>
      </View>
    );
  }

  if (modal === 'rename') {
    const handleCloseRenameSafe = () => {
      if (!nameSaving) onClose();
    };
    return (
      <View
        className="fixed inset-0 z-[60] flex flex-col justify-center bg-black/50 px-5 pb-20"
        onClick={handleCloseRenameSafe}
      >
        <View
          className="flex flex-col rounded-2xl border-2 border-[#E5D3BC] bg-[#FDF6EC] px-4 pt-4 pb-5 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <View className="mb-3 flex flex-row items-center justify-between">
            <Text className="text-base font-bold text-[#5B3E31]">{title}</Text>
            <View
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3E6D3]"
              onClick={handleCloseRenameSafe}
            >
              <BakeryIcon name="x" size={16} color="#5B3E31" />
            </View>
          </View>
          {renderBody()}
        </View>
      </View>
    );
  }

  return (
    <View className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/45" onClick={onClose}>
      <View
        className="flex max-h-4/5 flex-col rounded-t-3xl border-t-2 border-[#E5D3BC] bg-[#FDF6EC] px-4 pt-4 pb-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <View className="mb-3 flex flex-row items-center justify-between">
          <View className="flex flex-row items-center gap-2">
            {modal === 'renovate' ? <BakeryIcon name="store" size={18} color="#C76E24" /> : null}
            {modal === 'cats' || modal === 'catStory' ? <BakeryIcon name="cat" size={18} color="#F07C8C" /> : null}
            {modal === 'dex' ? <BakeryIcon name="bookOpen" size={18} color="#C76E24" /> : null}
            {modal === 'rank' ? <BakeryIcon name="trophy" size={18} color="#E89B4C" /> : null}
            {modal === 'supply' ? <BakeryIcon name="zap" size={18} color="#E89B4C" /> : null}
            {modal === 'ach' ? <BakeryIcon name="award" size={18} color="#C76E24" /> : null}
            {modal === 'fridge' ? <BakeryIcon name="coins" size={18} color="#E89B4C" /> : null}
            {modal === 'daily' ? <BakeryIcon name="sparkles" size={18} color="#E89B4C" /> : null}
            <Text className="text-base font-bold text-[#5B3E31]">{title}</Text>
          </View>
          <View
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3E6D3]"
            onClick={onClose}
          >
            <BakeryIcon name="x" size={16} color="#5B3E31" />
          </View>
        </View>

        <ScrollView scrollY className="max-h-96">
          {renderBody()}
        </ScrollView>
      </View>
    </View>
  );
});
