/**
 * 30 秒对局 HUD 倒计时叶子组件（React.memo 隔离 + 0.1s 精度节流）
 * - 独立订阅倒计时变化，避免 60fps tick 驱动 1200 行首页根组件全量重渲染
 * - 分数与连击原地更新文本，移除动态 key 导致的节点销毁重建
 */
import { memo, useEffect, useState } from 'react';
import { View, Text } from '@tarojs/components';
import { TIME_INIT, type PkTarget } from '@/core';
import type { TimeDeltaState } from '@/hooks/use-color-game';

export interface GameCountdownHudProps {
  score: number;
  combo: number;
  countdownBig: number;
  timeDelta: TimeDeltaState | null;
  pkTarget: PkTarget | null;
  subscribeTimeLeft: (listener: (timeLeft: number) => void) => () => void;
  getTimeLeft: () => number;
}

export const GameCountdownHud = memo(function GameCountdownHud({
  score,
  combo,
  countdownBig,
  timeDelta,
  pkTarget,
  subscribeTimeLeft,
  getTimeLeft,
}: GameCountdownHudProps) {
  const [timeLeft, setTimeLeft] = useState<number>(getTimeLeft);

  useEffect(() => {
    return subscribeTimeLeft(setTimeLeft);
  }, [subscribeTimeLeft]);

  const pct = Math.max(0, Math.min(100, (timeLeft / TIME_INIT) * 100)).toFixed(1);

  return (
    <View className="rounded-2xl bg-white border border-stone-200 p-3 flex flex-col gap-2">
      <View className="flex flex-row items-end justify-between">
        <View className="flex flex-row items-baseline gap-2">
          <Text className="text-2xl font-bold text-rose-700">{score}</Text>
          <Text className="text-xs text-stone-400">分</Text>
          {combo >= 2 ? (
            <View
              className={
                combo >= 10
                  ? 'px-2 py-0.5 rounded-full bg-amber-400 cc-combo-pop cc-fever-badge'
                  : 'px-2 py-0.5 rounded-full bg-rose-100 cc-combo-pop'
              }
            >
              <Text
                className={
                  combo >= 10
                    ? 'text-xs font-bold text-stone-900'
                    : 'text-xs font-bold text-rose-700'
                }
              >
                COMBO ×{combo}
              </Text>
            </View>
          ) : null}
        </View>

        <View className="relative flex flex-row items-center justify-end">
          {timeDelta ? (
            <View
              key={timeDelta.seq}
              className="absolute right-full mr-1.5 top-0.5 whitespace-nowrap cc-time-delta"
            >
              <Text
                className={
                  timeDelta.isGain
                    ? combo >= 10
                      ? 'text-xs font-bold text-amber-600'
                      : 'text-xs font-bold text-emerald-600'
                    : 'text-xs font-bold text-rose-600'
                }
              >
                {timeDelta.text}
              </Text>
            </View>
          ) : null}
          <Text
            className={
              countdownBig > 0
                ? 'text-lg font-bold text-rose-600 cc-countdown-pulse'
                : timeLeft <= 5
                  ? 'text-lg font-bold text-rose-600'
                  : 'text-lg font-bold text-stone-900'
            }
          >
            {timeLeft.toFixed(1)}s
          </Text>
        </View>
      </View>

      <View className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
        <View
          className={
            countdownBig > 0
              ? 'h-full rounded-full bg-rose-600 cc-timer-fill cc-timer-urgent'
              : timeLeft <= 5
                ? 'h-full rounded-full bg-rose-600 cc-timer-fill'
                : timeLeft <= 10
                  ? 'h-full rounded-full bg-amber-500 cc-timer-fill'
                  : 'h-full rounded-full bg-stone-900 cc-timer-fill'
          }
          style={{ width: `${pct}%` }}
        />
      </View>

      {pkTarget ? (
        <View className="flex flex-row items-center justify-between pt-0.5">
          <Text className="text-xs text-stone-500">好友目标分：{pkTarget.score} 分</Text>
          <Text
            className={
              score >= pkTarget.score
                ? 'text-xs font-bold text-emerald-600'
                : 'text-xs font-bold text-amber-700'
            }
          >
            {score >= pkTarget.score
              ? `已反超 +${score - pkTarget.score} 分`
              : `还差 ${pkTarget.score - score} 分`}
          </Text>
        </View>
      ) : null}
    </View>
  );
});
