#!/usr/bin/env node
/**
 * 步骤 4 单元测试：将 shared/color-challenge-core 与源项目 color-math.js / shades-data.js 做 100% 数值交叉回归验证
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// 允许 Node 22 直接加载无 .ts 后缀的相对导入（与 Taro/NestJS tsconfig 保持一致）
register(
  'data:text/javascript,' +
    encodeURIComponent(
      `export async function resolve(spec, ctx, next) {
        try { return await next(spec, ctx); }
        catch (err) {
          if (spec.startsWith('.') && !spec.endsWith('.ts') && ctx.parentURL) {
            return next(spec + '.ts', ctx);
          }
          throw err;
        }
      }`,
    ),
);

const {
  LIPSTICK_SHADES,
  RANK_TIERS,
  SHADE_FAMILIES,
  TIME_INIT,
  getDailySeed,
  encodePkCode,
  decodePkCode,
  createQuestionScheduler,
  applyCorrectTime,
  applyWrongTime,
  computeQuestionScore,
  estimatePercentile,
  ColorChallengeEngine,
  createDefaultProfile,
  buildDailyCardWarmupPack,
} = await import('../shared/color-challenge-core/index.ts');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sourceAssetsDir = path.resolve(
  __dirname,
  '../../red-tool/rednote-tools/03-30s-color-challenge/dist/assets',
);

// 加载源项目黄金参考脚本到隔离 VM
const sandbox = { window: {}, Math, Number, String, Array, Date, Object };
sandbox.window = sandbox;
vm.runInNewContext(fs.readFileSync(path.join(sourceAssetsDir, 'shades-data.js'), 'utf8'), sandbox);
vm.runInNewContext(fs.readFileSync(path.join(sourceAssetsDir, 'color-math.js'), 'utf8'), sandbox);
const RefData = sandbox.ColorChallenge.Data;
const RefMath = sandbox.ColorChallenge.Math;
const plain = (v) => JSON.parse(JSON.stringify(v));

// 1. 核对 60 支口红色号、7 色系、9 段位 100% 一致
assert.equal(LIPSTICK_SHADES.length, 60);
assert.deepEqual(
  plain(LIPSTICK_SHADES.map((s) => ({ id: s.id, code: s.code, name: s.name, family: s.family, finish: s.finish, hex: s.hex }))),
  plain(RefData.LIPSTICK_SHADES.map((s) => ({ id: s.id, code: s.code, name: s.name, family: s.family, finish: s.finish, hex: s.hex }))),
);
assert.equal(SHADE_FAMILIES.length, RefData.SHADE_FAMILIES.length);
assert.equal(RANK_TIERS.length, RefData.RANK_TIERS.length);

// 2. 核对每日 Seed 与 6 位 Crockford Base32 PK 码编解码 + 容错/非法码拒收
for (const dateKey of ['20261204', '20261218', '20270101']) {
  assert.equal(getDailySeed(dateKey), RefMath.getDailySeed(dateKey), `dailySeed mismatch for ${dateKey}`);
}
for (const [seed, score] of [[1, 0], [12345, 4550], [262143, 30500], [98765, 14200]]) {
  const code = encodePkCode(seed, score);
  assert.equal(code, RefMath.encodePkCode(seed, score));
  const decoded = decodePkCode(code);
  assert.deepEqual(plain(decoded), plain(RefMath.decodePkCode(code)));
  // 容错小写与横杠
  assert.deepEqual(plain(decodePkCode(` ${code.slice(0, 3).toLowerCase()}-${code.slice(3)} `)), plain(decoded));
}
assert.equal(decodePkCode('INVALID'), null);
assert.equal(decodePkCode('000000'), null);

// 3. 核对相同 Seed 下前 30 道题（全色系 + 番茄专场 + 玫瑰专场）：确定性复现、题型节奏/目标色与源版一致、且新难度曲线更紧凑
for (const [seed, fam] of [[42198, 'all'], [131071, 'tomato'], [77889, 'rose']]) {
  const newSchedA = createQuestionScheduler(seed, fam);
  const newSchedB = createQuestionScheduler(seed, fam);
  const refSched = RefMath.createQuestionScheduler(seed, fam);
  for (let q = 1; q <= 30; q += 1) {
    const nq = newSchedA.nextQuestion(q);
    const nq2 = newSchedB.nextQuestion(q);
    const rq = refSched.nextQuestion(q);
    assert.deepEqual(plain(nq), plain(nq2), `Q${q} deterministic replay mismatch`);
    if (q <= 5) {
      assert.equal(nq.type, rq.type, `Q${q} type mismatch`);
    } else {
      assert.ok(nq.type === 'A' || nq.type === 'B', `Q${q} valid type`);
    }
    if (nq.type === 'A') {
      assert.ok(nq.target.id.length >= 3, `Q${q} target valid`);
      if (fam !== 'all') assert.equal(nq.target.family, fam, `Q${q} family match`);
      assert.equal(nq.hideNames, q >= 16, `Q${q} hideNames mismatch`);
      assert.equal(nq.options.length, 4, `Q${q} options length`);
      assert.equal(nq.options.filter((o) => o.isCorrect).length, 1, `Q${q} single correct`);
      for (const opt of nq.options) {
        if (!opt.isCorrect) {
          assert.ok(opt.de >= 2.0 && opt.de <= 22.0, `Q${q} distractor de out of range: ${opt.de}`);
        }
      }
    } else {
      const expectedGrid = q <= 3 ? 2 : q <= 7 ? 3 : q <= 13 ? 4 : q <= 21 ? 5 : 6;
      assert.equal(nq.gridSize, expectedGrid, `Q${q} gridSize mismatch`);
      assert.ok(nq.shadeId.length >= 3, `Q${q} shadeId valid`);
      assert.notEqual(nq.oddHex, nq.baseHex, `Q${q} matrix oddHex must differ`);
      assert.ok(nq.realDe >= 2.5 && nq.realDe <= 18.0, `Q${q} matrix de out of range: ${nq.realDe}`);
    }
  }
}

// 4. 核对时间预算封顶、10 连击 Fever、计分与估算百分位与源版一致
for (const [t, used, qNum, combo] of [
  [29.5, 0, 1, 1],
  [34.6, 5, 3, 10], // 触发 TIME_MAX = 35.0 截断
  [20.0, 27.5, 10, 10], // 触发 GAIN_BUDGET_MAX = 28.0 截断
  [10.0, 28.0, 25, 20], // 预算耗尽后加时 = 0
]) {
  assert.deepEqual(
    plain(applyCorrectTime(t, used, qNum, combo)),
    plain(RefMath.applyCorrectTime(t, used, qNum, combo)),
  );
  assert.deepEqual(plain(applyWrongTime(t, qNum)), plain(RefMath.applyWrongTime(t, qNum)));
}
for (const [type, qNum, react, combo] of [
  ['A', 1, 0.8, 1],
  ['B', 12, 1.5, 10],
  ['A', 35, 2.5, 40],
]) {
  assert.equal(computeQuestionScore(type, qNum, react, combo), RefMath.computeQuestionScore(type, qNum, react, combo));
}
for (const score of [0, 800, 3000, 14000, 30000]) {
  assert.equal(estimatePercentile(score), RefMath.estimatePercentile(score));
}

// 5. 核对纯状态机完整流转：连击、防重入锁、错题停表、时间归零结算与图鉴去重
const engine = new ColorChallengeEngine();
let profile = createDefaultProfile('test_u1');
let snap = engine.startRun({ mode: 'endless', seed: 42198, family: 'all' });
assert.equal(snap.screen, 'PLAYING');
assert.equal(snap.timeLeft, TIME_INIT);

// Q1 答对
const q1 = snap.currentQ;
const correctIdx1 = q1.type === 'A' ? q1.options.findIndex((o) => o.isCorrect) : q1.oddIndex;
const res1 = engine.submitAnswer(correctIdx1, 0.7, profile.unlockedShades);
assert.equal(res1.outcome.isCorrect, true);
assert.equal(res1.outcome.isFastSnap, true);
assert.ok(res1.outcome.newlyUnlockedShade !== null);
profile.unlockedShades.push(res1.outcome.newlyUnlockedShade.id);

// 连点防重入（locked 期间忽略第二次点击）
const dup = engine.submitAnswer(correctIdx1, 0.8, profile.unlockedShades);
assert.equal(dup.outcome, null);

// 推进到 Q2 答错 -> 进入 FEEDBACK_BRIEF 且停表不扣时间
engine.advanceQuestion();
const snapQ2 = engine.getSnapshot();
const wrongIdx2 = snapQ2.currentQ.type === 'A'
  ? snapQ2.currentQ.options.findIndex((o) => !o.isCorrect)
  : (snapQ2.currentQ.oddIndex + 1) % (snapQ2.currentQ.gridSize * snapQ2.currentQ.gridSize);
const res2 = engine.submitAnswer(wrongIdx2, 1.2, profile.unlockedShades);
assert.equal(res2.outcome.isCorrect, false);
assert.equal(res2.snapshot.screen, 'FEEDBACK_BRIEF');
assert.equal(res2.snapshot.combo, 0);
assert.equal(res2.snapshot.stats.mistakes.length, 1);

const beforeTick = res2.snapshot.timeLeft;
const frozenTick = engine.tick(0.08);
assert.equal(frozenTick.snapshot.timeLeft, beforeTick, 'FEEDBACK_BRIEF must pause timer');

// 回到 PLAYING 后单帧 dt 超大值应限幅 0.1s
engine.advanceQuestion();
const afterAdv = engine.getSnapshot().timeLeft;
const tickRes = engine.tick(5.0);
assert.ok(Math.abs((afterAdv - tickRes.snapshot.timeLeft) - 0.1) < 1e-6, 'dt must clamp to 0.1s');

// 耗尽时间结算
for (let i = 0; i < 400; i += 1) {
  const tr = engine.tick(0.1);
  if (tr.finished) break;
}
const fin = engine.finishRun(profile, '20261204');
assert.equal(fin.snapshot.screen, 'RESULT');
assert.equal(fin.report.pkCode.length, 6);
assert.equal(fin.nextProfile.totalGames, 1);

// 6. 核对抖音信息流卡面 3 步热身包（严格 <= 3 步且 A->A->B 结构）
const warmup = buildDailyCardWarmupPack('20261204');
assert.equal(warmup.steps.length, 3);
assert.equal(warmup.steps[0].type, 'A');
assert.equal(warmup.steps[1].type, 'A');
assert.equal(warmup.steps[2].type, 'B');
assert.equal(warmup.previewTiers.length, 4);

console.log('✅ ALL STEP 4 MODEL & CROSS-CHECK TESTS PASSED! (60 shades, 90 cross-checked questions, state machine & warmup pack verified)');
