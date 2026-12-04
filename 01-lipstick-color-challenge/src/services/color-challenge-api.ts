/**
 * 落地页服务端接口封装（统一走 @/network，所有异常均有兜底不阻塞主流程）
 * 支撑路线 1：全服日榜/专场榜、真人异步 PK 战书、全网口红翻车率统计、AI 时尚主编毒舌诊断
 */
import { Network } from '@/network';
import type { GameMode, MistakeItem, ShadeFamilyKey } from '@/core';

const LOG_TAG = '[color-challenge-api]';

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  nickname: string;
  score: number;
  maxCombo: number;
  tierLevel: number;
}

export interface LeaderboardResponse {
  ok: boolean;
  boardKey: string;
  dateKey: string;
  list: LeaderboardEntry[];
  myRank: number | null;
  totalPlayers: number;
  storageMode?: string;
}

export interface ShadeFailStatItem {
  shadeId: string;
  totalAttempts: number;
  failRatePct: number;
  confusedName: string;
}

export interface PkChallengeDetail {
  ok: boolean;
  pkCode: string;
  seed: number;
  creatorNickname: string;
  creatorScore: number;
  creatorTierName: string;
  creatorMistakes: MistakeItem[];
  playCount: number;
  beatCount: number;
}

export interface SubmitRunPayload {
  playerId: string;
  nickname: string;
  mode: GameMode;
  family: ShadeFamilyKey;
  dateKey: string;
  seed: number;
  score: number;
  maxCombo: number;
  correctCount: number;
  tierLevel: number;
  tierName: string;
  pkCode: string;
  targetPkCode?: string;
  mistakes: MistakeItem[];
  shadeEvents: Array<{ shadeId: string; correct: boolean; confusedShadeId?: string }>;
}

export interface SubmitRunResult {
  ok: boolean;
  myRank: number | null;
  totalPlayers: number;
  topFailShades: ShadeFailStatItem[];
}

export async function submitRunToServer(payload: SubmitRunPayload): Promise<SubmitRunResult | null> {
  try {
    const res = await Network.request({
      url: '/api/color-challenge/run-submit',
      method: 'POST',
      data: payload,
      timeout: 8000,
    });
    const data = res?.data as SubmitRunResult | undefined;
    if (data && data.ok) {
      console.log(LOG_TAG, 'run-submit ok, myRank=', data.myRank);
      return data;
    }
    return null;
  } catch (err) {
    console.error(LOG_TAG, 'run-submit failed (fallback to local):', err);
    return null;
  }
}

export async function fetchLeaderboardFromServer(
  boardKey: string,
  dateKey: string,
  playerId: string,
): Promise<LeaderboardResponse | null> {
  try {
    const qs = `boardKey=${encodeURIComponent(boardKey)}&dateKey=${encodeURIComponent(dateKey)}&playerId=${encodeURIComponent(playerId)}`;
    const res = await Network.request({
      url: `/api/color-challenge/leaderboard?${qs}`,
      method: 'GET',
      timeout: 6000,
    });
    const data = res?.data as LeaderboardResponse | undefined;
    if (data && data.ok) {
      return data;
    }
    return null;
  } catch (err) {
    console.error(LOG_TAG, 'fetchLeaderboard failed:', err);
    return null;
  }
}

export async function fetchPkChallengeFromServer(pkCode: string): Promise<PkChallengeDetail | null> {
  try {
    const res = await Network.request({
      url: `/api/color-challenge/pk/${encodeURIComponent(pkCode)}`,
      method: 'GET',
      timeout: 5000,
    });
    const data = res?.data as PkChallengeDetail | undefined;
    if (data && data.ok) {
      return data;
    }
    return null;
  } catch (err) {
    console.error(LOG_TAG, 'fetchPkChallenge failed:', err);
    return null;
  }
}

export async function fetchAiEditorReview(payload: {
  score: number;
  tierName: string;
  correctCount: number;
  maxCombo: number;
  avgReact: string;
  modeLabel: string;
  mistakes: MistakeItem[];
}): Promise<string | null> {
  try {
    const res = await Network.request({
      url: '/api/color-challenge/ai-review',
      method: 'POST',
      data: payload,
      timeout: 12000,
    });
    const data = res?.data as { ok?: boolean; review?: string; source?: string } | undefined;
    if (data && data.ok && typeof data.review === 'string' && data.review.trim()) {
      console.log(LOG_TAG, 'ai-review ok, source=', data.source);
      return data.review.trim();
    }
    return null;
  } catch (err) {
    console.error(LOG_TAG, 'ai-review failed (fallback to static quote):', err);
    return null;
  }
}
