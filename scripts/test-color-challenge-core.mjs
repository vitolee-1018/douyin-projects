#!/usr/bin/env node
/**
 * 《30秒口红色感挑战》核心数据引擎独立单元测试（零外部仓库依赖，可在任意 clone / CI 中运行）
 * 运行方式：node --experimental-strip-types scripts/test-color-challenge-core.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 允许 Node 原生 TS 剥离模式下解析无后缀的相对 TS 导入
register(
  `data:text/javascript,${encodeURIComponent(`
    export async function resolve(specifier, context, nextResolve) {
      if (specifier.startsWith('./') || specifier.startsWith('../')) {
        try {
          return await nextResolve(specifier + '.ts', context);
        } catch {}
      }
      return nextResolve(specifier, context);
    }
  `)}`,
);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const coreMod = await import('../shared/color-challenge-core/index.ts');
const {
  LIPSTICK_SHADES,
  SHADE_FAMILIES,
  RANK_TIERS,
  TIME_INIT,
  TIME_MAX,
  GAIN_BUDGET_MAX,
  getDailySeed,
  hexToLab,
  deltaE2000,
  createQuestionScheduler,
  applyCorrectTime,
  applyWrongTime,
  computeQuestionScore,
  estimatePercentile,
  getMatrixDifficultyLabel,
  ColorChallengeEngine,
  createDefaultProfile,
  buildDailyCardWarmupPack,
} = coreMod;

const plain = (v) => JSON.parse(JSON.stringify(v));

// 1. 校验 100 款精选唇色、10 大色系（每系 10 款）、4 种质地分布、色差与 9 档段位完整性
assert.equal(LIPSTICK_SHADES.length, 100, 'Shades count must be 100');
assert.equal(SHADE_FAMILIES.length, 11, 'Families count must be 11 (all + 10)');
assert.equal(RANK_TIERS.length, 9, 'Rank tiers count must be 9');
const shadeIds = new Set(LIPSTICK_SHADES.map((s) => s.id));
assert.equal(shadeIds.size, 100, 'All shade IDs must be unique');
const shadeNames = new Set(LIPSTICK_SHADES.map((s) => s.name));
assert.equal(shadeNames.size, 100, 'All shade names must be unique');

const familyCounts = new Map();
const finishCounts = new Map();
for (const s of LIPSTICK_SHADES) {
  assert.match(s.hex, /^#[0-9A-Fa-f]{6}$/, `Invalid hex for shade ${s.id}`);
  assert.ok(s.name.length >= 2 && s.name.length <= 8, `Shade name length check: ${s.name}`);
  assert.ok(s.tag.length >= 2, `Shade tag required: ${s.id}`);
  familyCounts.set(s.family, (familyCounts.get(s.family) || 0) + 1);
  finishCounts.set(s.finish, (finishCounts.get(s.finish) || 0) + 1);
}
assert.equal(familyCounts.size, 10, 'Exactly 10 concrete families required');
for (const [fam, cnt] of familyCounts.entries()) {
  assert.equal(cnt, 10, `Family ${fam} must have exactly 10 shades`);
}
for (const fin of ['gloss', 'velvet', 'matte', 'satin']) {
  const cnt = finishCounts.get(fin) || 0;
  assert.ok(cnt >= 20, `Finish ${fin} count too low: ${cnt}`);
}

// 校验新增 40 色与全库（含旧 60 色及新增色相互之间）无近似重复色（ΔE >= 3.0）
const allLabs = LIPSTICK_SHADES.map((s) => hexToLab(s.hex));
for (let i = 0; i < allLabs.length; i += 1) {
  for (let j = Math.max(i + 1, 60); j < allLabs.length; j += 1) {
    const de = deltaE2000(allLabs[i], allLabs[j]);
    assert.ok(
      de >= 3.0,
      `Shade pair too close (${de.toFixed(2)}): ${LIPSTICK_SHADES[i].id}:${LIPSTICK_SHADES[i].name} vs ${LIPSTICK_SHADES[j].id}:${LIPSTICK_SHADES[j].name}`,
    );
  }
}

// 2. 校验每日 Seed 确定性
assert.equal(getDailySeed('20261204'), getDailySeed('20261204'));
assert.ok(getDailySeed('20261204') >= 1 && getDailySeed('20261204') <= 262143);

// 3. 校验全色系 + 全部 10 大单色系专场 × 40 题（440 题，含 Q22+ 6×6 矩阵与 Q31+ 区间）
const testCases = [
  [42198, 'all'],
  [131071, 'tomato'],
  [61234, 'crimson'],
  [77889, 'rose'],
  [82345, 'milktea'],
  [55123, 'berry'],
  [93456, 'coral'],
  [104567, 'nude'],
  [115678, 'cocoa'],
  [126789, 'plum'],
  [137890, 'fuchsia'],
];
for (const [seed, fam] of testCases) {
  const schedA = createQuestionScheduler(seed, fam);
  const schedB = createQuestionScheduler(seed, fam);
  let prevBMaxDe = 99;
  for (let q = 1; q <= 40; q += 1) {
    const nq = schedA.nextQuestion(q);
    const nq2 = schedB.nextQuestion(q);
    assert.deepEqual(plain(nq), plain(nq2), `Q${q} deterministic replay mismatch`);
    if (q <= 5) {
      assert.equal(nq.type, q % 2 === 1 ? 'A' : 'B', `Q${q} fixed warmup rhythm`);
    }
    if (nq.type === 'A') {
      assert.equal(nq.options.length, 4, `Q${q} options length`);
      assert.equal(nq.options.filter((o) => o.isCorrect).length, 1, `Q${q} single correct`);
      if (fam !== 'all') assert.equal(nq.target.family, fam, `Q${q} family match`);
      assert.equal(nq.hideNames, q >= 16, `Q${q} hideNames mismatch`);
      for (const opt of nq.options) {
        if (!opt.isCorrect) {
          assert.ok(opt.de >= 2.0 && opt.de <= 22.0, `Q${q} distractor de out of range: ${opt.de}`);
          assert.ok(
            !opt.name.includes(nq.target.name),
            `Q${q} distractor name "${opt.name}" leaks target "${nq.target.name}"`,
          );
          assert.ok(!opt.name.includes('·'), `Q${q} distractor name "${opt.name}" should not contain suffix dot`);
        }
      }
      // 选项两两色差 >= 2.3
      for (let i = 0; i < nq.options.length; i += 1) {
        for (let j = i + 1; j < nq.options.length; j += 1) {
          const pairDe = deltaE2000(hexToLab(nq.options[i].hex), hexToLab(nq.options[j].hex));
          assert.ok(pairDe >= 2.3, `Q${q} pair deltaE too small: ${pairDe}`);
        }
      }
    } else {
      const expectedGrid = q <= 3 ? 2 : q <= 7 ? 3 : q <= 13 ? 4 : q <= 21 ? 5 : 6;
      assert.equal(nq.gridSize, expectedGrid, `Q${q} gridSize mismatch`);
      assert.notEqual(nq.oddHex, nq.baseHex, `Q${q} matrix oddHex must differ`);
      assert.ok(nq.realDe >= 2.0 && nq.realDe <= 17.5, `Q${q} matrix de out of range: ${nq.realDe}`);
      if (q >= 31) {
        assert.ok(nq.realDe <= 3.6, `Q${q} post-30 matrix de must not rebound: ${nq.realDe}`);
      }
      prevBMaxDe = Math.min(prevBMaxDe, nq.realDe);
    }
  }
}

// 4. 校验矩阵难度标签全分支可达
assert.equal(getMatrixDifficultyLabel(14.5), '入门辨色');
assert.equal(getMatrixDifficultyLabel(10.0), '进阶色差');
assert.equal(getMatrixDifficultyLabel(7.0), '高难姐妹色');
assert.equal(getMatrixDifficultyLabel(4.5), '地狱级微差');
assert.equal(getMatrixDifficultyLabel(3.0), '神级眼力考验');

// 5. 校验时间预算封顶、10 连击 Fever、计分与百分位
assert.equal(applyCorrectTime(34.6, 5, 3, 10).timeLeft, TIME_MAX);
assert.equal(applyCorrectTime(20.0, 27.5, 10, 10).gainBudgetUsed, GAIN_BUDGET_MAX);
assert.equal(applyCorrectTime(10.0, 28.0, 25, 20).actualGain, 0);
assert.equal(applyWrongTime(1.0, 1).timeLeft, 0);
assert.ok(computeQuestionScore('A', 1, 0.8, 1) > computeQuestionScore('A', 1, 2.5, 1));
assert.ok(estimatePercentile(3000) >= 49 && estimatePercentile(3000) <= 51);

// 6. 校验状态机：防重入锁、locked 期间不扣时、题型 B 下标越界拦截、PK 保留色系
const engine = new ColorChallengeEngine();
let profile = createDefaultProfile('test-player');
const s0 = engine.startRun({ mode: 'pk', seed: 42198, family: 'rose', pkTarget: { score: 2500, family: 'rose' } });
assert.equal(s0.screen, 'PLAYING');
assert.equal(s0.family, 'rose');
assert.equal(s0.timeLeft, TIME_INIT);

// 答对后进入 locked 过渡期：重复作答与 tick 均不得改变状态/扣时
const q1 = s0.currentQ;
const correctIdx1 = q1.type === 'A' ? q1.options.findIndex((o) => o.isCorrect) : q1.oddIndex;
const ans1 = engine.submitAnswer(correctIdx1, 0.65, profile.unlockedShades);
assert.ok(ans1.outcome?.isCorrect);
assert.equal(ans1.snapshot.locked, true);
const timeAfterAns1 = ans1.snapshot.timeLeft;
assert.equal(engine.submitAnswer(0, 0.2, profile.unlockedShades).outcome, null);
assert.equal(engine.tick(0.1).snapshot.timeLeft, timeAfterAns1, 'tick must not deduct time while locked');

// Q2 为题型 B：测试越界下标 -1 与 999 均被安全拦截不扣时
const s2 = engine.advanceQuestion().snapshot;
assert.equal(s2.currentQ?.type, 'B');
assert.equal(engine.submitAnswer(-1, 0.5, profile.unlockedShades).outcome, null);
assert.equal(engine.submitAnswer(999, 0.5, profile.unlockedShades).outcome, null);
assert.equal(engine.getSnapshot().locked, false);

// 切题答错进入 FEEDBACK_BRIEF 后 tick 不扣时
const wrongIdx2 = (s2.currentQ.oddIndex + 1) % (s2.currentQ.gridSize * s2.currentQ.gridSize);
const ans2 = engine.submitAnswer(wrongIdx2, 1.5, profile.unlockedShades);
assert.equal(ans2.outcome?.isCorrect, false);
assert.equal(ans2.snapshot.screen, 'FEEDBACK_BRIEF');
const pausedTime = ans2.snapshot.timeLeft;
assert.equal(engine.tick(0.1).snapshot.timeLeft, pausedTime);

const fin = engine.finishRun(profile, '20261205');
assert.equal(fin.snapshot.screen, 'RESULT');
assert.ok(fin.report.score > 0);
assert.equal(fin.report.mistakes.length, 1);

// 6b. 校验异常数值边界与终态幂等（Infinity/NaN 拦截、finishRun 幂等、RESULT 态禁 advanceQuestion）
const gamesAfterFin1 = fin.nextProfile.totalGames;
const fin2 = engine.finishRun(fin.nextProfile, '20261205');
assert.equal(fin2.nextProfile.totalGames, gamesAfterFin1, 'repeated finishRun must be idempotent');
assert.equal(engine.advanceQuestion().snapshot.screen, 'RESULT', 'advanceQuestion must not revive RESULT state');

const edgeEngine = new ColorChallengeEngine();
const edgeStart = edgeEngine.startRun({ mode: 'pk', seed: Number.POSITIVE_INFINITY, family: 'all' });
assert.ok(Number.isInteger(edgeStart.seed) && edgeStart.seed >= 1 && edgeStart.seed <= 262143, 'Infinity seed must fallback to valid integer');
const timeBeforeNaNTick = edgeStart.timeLeft;
assert.equal(edgeEngine.tick(Number.NaN).snapshot.timeLeft, timeBeforeNaNTick, 'NaN tick must not poison timeLeft');
const edgeQ = edgeStart.currentQ;
const edgeCorrectIdx = edgeQ.type === 'A' ? edgeQ.options.findIndex((o) => o.isCorrect) : edgeQ.oddIndex;
edgeEngine.submitAnswer(edgeCorrectIdx, Number.NaN, []);
const edgeFin = edgeEngine.finishRun(createDefaultProfile('edge-player'), '20261205');
assert.ok(Number.isFinite(Number(edgeFin.report.avgReact)), 'NaN reactionSec must not poison avgReact');

// 7. 校验卡面 3 步极速热身生成
const warmup = buildDailyCardWarmupPack('20261205', {
  '101': { shadeId: '101', failRatePct: 78, confusedName: '赤茶橘棕' },
});
assert.equal(warmup.steps.length, 3);
assert.equal(warmup.steps[0].type, 'A');
assert.equal(warmup.steps[1].type, 'A');
assert.equal(warmup.steps[2].type, 'B');
assert.equal(warmup.steps[2].gridSize, 3);

// 8. 校验 5 个 WAV 均为 16-bit PCM 且体积 > 4096 字节（杜绝 0x00 直流爆音与 Base64 内联）
const audioDir = path.join(repoRoot, 'shared/assets/audio');
for (const name of ['tap.wav', 'correct.wav', 'fever.wav', 'wrong.wav', 'finish.wav']) {
  const buf = fs.readFileSync(path.join(audioDir, name));
  assert.ok(buf.length > 4096, `${name} must be > 4096 bytes`);
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buf.readUInt16LE(34), 16, `${name} must be 16-bit PCM`);
}

console.log('✅ ALL STANDALONE CORE & AUDIO UNIT TESTS PASSED! (100 shades, 10 families, 440 questions, state machine, warmup & 5×16-bit WAVs)');
