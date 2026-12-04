/**
 * 《30秒口红色感挑战》落地页服务端通信层
 * 统一经模板 Network.request 访问开放域 NestJS 接口，全部调用内置异常静默降级，确保弱网/离线不阻塞游玩。
 */
import { Network } from '@/network';
import type { GameMode, MistakeItem, ShadeFamilyKey } from '@/core';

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
  storageMode: string;
}

export interface ShadeFailStatItem {
  shadeId: string;
  totalAttempts: number;
  failRatePct: number;
  confusedName: string;
}

export interface SubmitRunPayload {
  playerId: string;
  mode: GameMode;
  family: ShadeFamilyKey;
  score: number;
  maxCombo: number;
  correctCount: number;
  shadeEvents: Array<{ shadeId: string; correct: boolean; confusedShadeId?: string }>;
}

export interface SubmitRunResult {
  ok: boolean;
  myRank: number | null;
  totalPlayers: number;
  topFailShades: ShadeFailStatItem[];
}

export interface AiReviewPayload {
  score: number;
  correctCount: number;
  maxCombo: number;
  avgReact: string;
  modeLabel: string;
  mistakes: MistakeItem[];
}

export async function submitRunToServer(payload: SubmitRunPayload): Promise<SubmitRunResult | null> {
  try {
    const res = await Network.request({
      url: '/api/color-challenge/run-submit',
      method: 'POST',
      data: payload,
      timeout: 6000,
    });
    const body = res?.data as SubmitRunResult | undefined;
    if (body && body.ok) return body;
    return null;
  } catch (err) {
    console.error('[color-challenge-api] submitRun failed (fallback to local):', err);
    return null;
  }
}

export async function fetchLeaderboardFromServer(
  boardKey: string,
  playerId: string,
): Promise<LeaderboardResponse | null> {
  try {
    const q = `boardKey=${encodeURIComponent(boardKey)}&playerId=${encodeURIComponent(playerId)}`;
    const res = await Network.request({
      url: `/api/color-challenge/leaderboard?${q}`,
      method: 'GET',
      timeout: 5000,
    });
    const body = res?.data as LeaderboardResponse | undefined;
    if (body && body.ok) return body;
    return null;
  } catch (err) {
    console.error('[color-challenge-api] fetchLeaderboard failed:', err);
    return null;
  }
}

export async function fetchAiEditorReview(payload: AiReviewPayload): Promise<string | null> {
  try {
    const res = await Network.request({
      url: '/api/color-challenge/ai-review',
      method: 'POST',
      data: payload,
      timeout: 10000,
    });
    const body = res?.data as { ok?: boolean; review?: string } | undefined;
    if (body && body.ok && typeof body.review === 'string' && body.review.trim().length > 0) {
      return body.review.trim();
    }
    return null;
  } catch (err) {
    console.error('[color-challenge-api] fetchAiEditorReview failed (fallback to static quote):', err);
    return null;
  }
}
