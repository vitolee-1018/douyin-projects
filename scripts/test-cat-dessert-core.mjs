#!/usr/bin/env node
/**
 * 《猫猫甜品屋》平台无关纯 TS 核心引擎单元测试（Node 22+ 原生 strip-types 直跑）
 * 覆盖原项目全部 12 项核心玩法测试 + v1->v2 存档迁移兼容 + 卡面热身迎新交接 + 每日卡面试玩配方。
 */
import assert from 'node:assert/strict';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
const core = await import(pathToFileURL(path.resolve(__dirname, '../shared/cat-dessert-core/index.ts')).href);

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('1. 6x7 initial board has exact 42 cells (28 free, 10 web, 4 lock) and domino opening works', () => {
  const s = core.createInitialState(1795700000000);
  assert.equal(s.board.length, 42);
  let web = 0;
  let lock = 0;
  let free = 0;
  for (const c of s.board) {
    if (!c || c.lock === 0) free += 1;
    else if (c.lock === 1) web += 1;
    else if (c.lock === 2) lock += 1;
  }
  assert.equal(free, 28);
  assert.equal(web, 10);
  assert.equal(lock, 4);

  const r1 = core.moveOrMerge(s, core.idxOf(3, 2), core.idxOf(3, 3), 1795700001000);
  assert.equal(r1.ok, true);
  assert.equal(r1.action, 'merge');
  assert.equal(r1.resultId, 'A2');
  assert.equal(r1.broken.some((b) => b.idx === core.idxOf(2, 3) && b.remainingLock === 0), true);

  const r2 = core.moveOrMerge(s, core.idxOf(3, 3), core.idxOf(2, 3), 1795700002000);
  assert.equal(r2.ok, true);
  assert.equal(r2.resultId, 'A3');
  assert.equal(r2.combo, 2);
  assert.equal(r2.broken.some((b) => b.idx === core.idxOf(1, 3) && b.remainingLock === 0), true);
});

test('2. Generator pity counters guarantee C1 after 5 misses and Lv.2 after 6 Lv.1s', () => {
  const s = core.createInitialState(1795700000000);
  s.gen.G1.pC = 5;
  const rC = core.tapGenerator(s, core.idxOf(3, 1), 1795700001000, () => 0.01);
  assert.equal(rC.ok, true);
  assert.equal(rC.itemId, 'C1');

  s.gen.G1.pC = 0;
  s.gen.G1.pH = 6;
  const rH = core.tapGenerator(s, core.idxOf(3, 1), 1795700002000, () => 0.01);
  assert.equal(rH.ok, true);
  assert.equal(rH.itemId, 'A2');
});

test('3. 15s Fever triggers at 100% and makes generator taps free of energy', () => {
  const now = 1795700000000;
  const s = core.createInitialState(now);
  s.en = 10;
  s.feverMeter = 90;
  const pet = core.petCat(s, 1, now);
  assert.equal(pet.ok, true);
  assert.equal(pet.feverTriggered, true);
  assert.equal(core.isFeverActive(s, now + 1000), true);

  const beforeEn = s.en;
  const tap = core.tapGenerator(s, core.idxOf(3, 1), now + 1000, () => 0.1);
  assert.equal(tap.ok, true);
  assert.equal(tap.feverFree, true);
  assert.equal(s.en, beforeEn);
});

test('4. Offline energy regen clamps clock rollback and preserves remainder ms', () => {
  const t0 = 1795700000000;
  const s = core.createInitialState(t0);
  s.en = 30;
  s.enTs = t0;

  core.tickTime(s, t0 - 3600000);
  assert.equal(s.en, 30);

  core.tickTime(s, t0 + 21 * 60000);
  assert.equal(s.en, 40);
  assert.equal(s.enTs, t0 + 20 * 60000);
});

test('5. Anti-arbitrage recycle (4 sells = +1 energy) and 3s undo work cleanly', () => {
  const t0 = 1795700000000;
  const s = core.createInitialState(t0);
  s.en = 50;
  s.board[10] = { id: 'A1', lock: 0 };
  s.board[11] = { id: 'A1', lock: 0 };
  s.board[12] = { id: 'A1', lock: 0 };
  s.board[13] = { id: 'A1', lock: 0 };

  assert.equal(core.sellItem(s, 10, t0).bonusEnergy, 0);
  assert.equal(core.sellItem(s, 11, t0).bonusEnergy, 0);
  assert.equal(core.sellItem(s, 12, t0).bonusEnergy, 0);
  const r4 = core.sellItem(s, 13, t0);
  assert.equal(r4.bonusEnergy, 1);
  assert.equal(s.en, 51);

  const undo = core.undoSell(s, t0 + 1000);
  assert.equal(undo.ok, true);
  assert.equal(s.en, 50);
  assert.equal(s.board[13]?.id, 'A1');
});

test('6. Renovation unlocks cats, upgrades generators, expands fridge, and grants S1 at 10/10', () => {
  const s = core.createInitialState(1795700000000);
  s.star = 2000;

  assert.equal(core.getFridgeCapacity(s), 4);
  for (let a = 0; a < 5; a += 1) {
    const r1 = core.renovateArea(s, a, 1795700001000);
    assert.equal(r1.ok, true);
    assert.ok(r1.unlockedCat);
    const r2 = core.renovateArea(s, a, 1795700002000);
    assert.equal(r2.ok, true);
  }
  assert.equal(s.cats.unlocked.length, 6);
  assert.equal(s.gen.G1.lv, 3);
  assert.equal(s.gen.G2.lv, 3);
  assert.equal(core.getFridgeCapacity(s), 8);
  assert.equal(s.dex.includes('S1'), true);
});

test('7. Daily Special deterministic menu & 3-dish completion score', () => {
  const m1 = core.getDailySpecialMenu('20261128');
  const m2 = core.getDailySpecialMenu('20261128');
  assert.deepEqual(m1.reqs, m2.reqs);

  const now = Date.UTC(2026, 10, 28, 4, 0, 0);
  const s = core.createInitialState(now);
  const menu = core.getDailySpecialMenu(s.daily.dateKey);
  s.board[14] = { id: menu.reqs[0], lock: 0 };
  s.board[15] = { id: menu.reqs[1], lock: 0 };
  s.board[16] = { id: menu.reqs[2], lock: 0 };
  assert.equal(core.deliverDailyDish(s, 0, now).allDone, false);
  assert.equal(core.deliverDailyDish(s, 1, now).allDone, false);
  const last = core.deliverDailyDish(s, 2, now);
  assert.equal(last.ok, true);
  assert.equal(last.allDone, true);
  assert.equal(last.dailyScore >= 100 && last.dailyScore <= 9999, true);
});

test('8. Compact save round-trip (<4KB), v1->v2 migration, and Visit Snapshot (<1600B)', () => {
  const s = core.createInitialState(1795700000000);
  s.star = 88;
  s.starSum = 120;
  const raw = core.serializeState(s);
  const rawStr = JSON.stringify(raw);
  assert.equal(Buffer.byteLength(rawStr, 'utf8') < 4096, true);

  const restored = core.deserializeState(JSON.parse(rawStr), 1795700000000);
  assert.equal(restored.star, 88);
  assert.equal(restored.board.length, 42);
  assert.equal(restored.v, core.SAVE_VERSION);

  // Simulate legacy v1 save without hcd field
  const legacyV1 = { ...JSON.parse(rawStr), v: 1 };
  delete legacyV1.hcd;
  const migrated = core.deserializeState(legacyV1, 1795700000000);
  assert.equal(migrated.v, 2);
  assert.equal(migrated.star, 88);
  assert.equal(migrated.handoffClaimedDay, '');

  // Corrupted save gracefully falls back to clean state
  const fallback = core.deserializeState('corrupted-string', 1795700000000);
  assert.equal(fallback.board.length, 42);

  const snap = core.buildVisitSnapshot(s);
  const snapStr = JSON.stringify(snap);
  assert.equal(Buffer.byteLength(snapStr, 'utf8') < 1600, true);
  const parsed = core.parseVisitSnapshot(JSON.parse(snapStr));
  assert.equal(parsed?.shopName, s.shopName);
  assert.equal(parsed?.starSum, 120);
});

test('9. Merge bubble spawns on Lv.3+ merge, pops with coins, and expires to T1', () => {
  const t0 = 1795700000000;
  const s = core.createInitialState(t0);
  s.coin = 30;
  s.board[14] = { id: 'A2', lock: 0 };
  s.board[15] = { id: 'A2', lock: 0 };

  const m = core.moveOrMerge(s, 14, 15, t0, () => 0.05);
  assert.equal(m.ok, true);
  assert.equal(m.resultId, 'A3');
  assert.equal(m.bubbleIdx >= 0, true);
  const bIdx = m.bubbleIdx;
  assert.equal(s.board[bIdx]?.id, 'A3');
  assert.ok((s.board[bIdx]?.bubbleUntil || 0) > t0);
  assert.equal((s.board[bIdx]?.bubbleCoin || 0) > core.ITEMS.A3.sellCoin, true);
  assert.equal(core.sellItem(s, bIdx, t0 + 500).ok, false);
  assert.equal(core.storeInFridge(s, bIdx).ok, false);

  const pop = core.popBubbleWithCoin(s, bIdx, t0 + 1000);
  assert.equal(pop.ok, true);
  assert.equal(s.board[bIdx]?.bubbleUntil, undefined);

  s.board[16] = { id: 'A2', lock: 0 };
  s.board[17] = { id: 'A2', lock: 0 };
  const m2 = core.moveOrMerge(s, 16, 17, t0 + 2000, () => 0.05);
  assert.equal(m2.bubbleIdx >= 0, true);
  core.tickTime(s, t0 + 25000);
  assert.equal(s.board[m2.bubbleIdx]?.id, 'T1');
});

test('10. 5-order streak chest and 6-order VIP rush order work cleanly', () => {
  const t0 = 1795700000000;
  const s = core.createInitialState(t0);
  let sawChest = false;
  let sawVip = false;
  for (let i = 0; i < 6; i += 1) {
    const ord = s.orders[0];
    for (let k = 0; k < ord.req.length; k += 1) {
      s.board[24 + k] = { id: ord.req[k], lock: 0 };
    }
    const r = core.deliverOrder(s, ord.id, t0 + i * 1000, () => 0.2);
    assert.equal(r.ok, true);
    if (r.streakChest) sawChest = true;
    if (r.spawnedVip) sawVip = true;
  }
  assert.equal(sawChest, true);
  assert.equal(sawVip, true);
  assert.ok(s.vipOrder);

  s.board[26] = { id: s.vipOrder.req, lock: 0 };
  const vr = core.deliverVipOrder(s, t0 + 7000);
  assert.equal(vr.ok, true);
  assert.equal(s.vipOrder, null);
});

test('11. Timed energy supply (Beijing meal slots + 30-min box) works cleanly', () => {
  const tAfternoon = Date.UTC(2026, 10, 28, 6, 0, 0);
  const s = core.createInitialState(tAfternoon);
  s.en = 30;

  const box = core.claimTimedSupply(s, tAfternoon);
  assert.equal(box.ok, true);
  assert.equal(s.en, 38);
  assert.equal(core.claimTimedSupply(s, tAfternoon + 60000).ok, false);

  const meal = core.claimMealSupply(s, 'afternoon', tAfternoon);
  assert.equal(meal.ok, true);
  assert.equal(s.en, 53);
  assert.equal(core.claimMealSupply(s, 'afternoon', tAfternoon + 1000).ok, false);
});

test('12. Achievements, shop title (zero XHS branding), Dex rewards, and red dots work', () => {
  const s = core.createInitialState(1795700000000);
  s.mrgSum = 10;
  s.webBrokenSum = 5;

  const dotsBefore = core.getRedDotSummary(s, 1795700000000);
  assert.equal(dotsBefore.ach >= 2, true);
  assert.equal(dotsBefore.dex >= 1, true);

  assert.equal(core.claimAchievement(s, 'mrg_10').ok, true);
  const a2 = core.claimAchievement(s, 'web_5');
  assert.equal(a2.ok, true);
  assert.equal(a2.shopTitle, '奶油甜品学徒');

  const dexRew = core.claimDexReward(s, 'A1');
  assert.equal(dexRew.ok, true);
  assert.equal(core.claimDexReward(s, 'A1').ok, false);

  // Compliance: no Xiaohongshu strings left in titles or share templates
  for (const t of core.SHOP_TITLES) {
    assert.equal(t.title.includes('小红书'), false);
  }
  for (const tpl of core.SHARE_TEMPLATES) {
    assert.equal(tpl.title.includes('小红书') || tpl.content.includes('小红书'), false);
  }
});

test('13. Card-face daily demo config and landing handoff welcome bonus are idempotent', () => {
  const demo = core.getCardDailyDemoConfig('20261207');
  assert.equal(demo.initialTiles.length, 4);
  assert.equal(demo.steps.length, 2);
  assert.ok(core.ITEMS[demo.finalItemId]);

  const now = Date.UTC(2026, 11, 7, 4, 0, 0);
  const s = core.createInitialState(now);
  const r1 = core.applyCardHandoffBonus(
    s,
    {
      dateKey: demo.dateKey,
      mergedItemId: demo.finalItemId,
      mergedItemName: demo.finalItemName,
      mergeSteps: 2,
      bonusStar: demo.rewardStar,
      bonusEnergy: demo.rewardEnergy,
      catId: demo.featuredCatId,
      timestamp: now,
    },
    now,
  );
  assert.equal(r1.applied, true);
  assert.equal(s.star, demo.rewardStar);
  assert.equal(s.en, core.INITIAL_ENERGY + demo.rewardEnergy);
  // Original domino tutorial A1 pair at R3C2/R3C3 remains intact!
  assert.equal(s.board[core.idxOf(3, 2)]?.id, 'A1');
  assert.equal(s.board[core.idxOf(3, 3)]?.id, 'A1');

  // Second claim on same dateKey must be blocked
  const r2 = core.applyCardHandoffBonus(
    s,
    {
      dateKey: demo.dateKey,
      mergedItemId: demo.finalItemId,
      mergedItemName: demo.finalItemName,
      mergeSteps: 2,
      bonusStar: demo.rewardStar,
      bonusEnergy: demo.rewardEnergy,
      catId: demo.featuredCatId,
      timestamp: now + 1000,
    },
    now + 1000,
  );
  assert.equal(r2.applied, false);
  assert.equal(r2.reason, 'already_claimed');
});

test('14. Anti-inflation limits (Dex/early Ach = 0 energy) and Follow/Share full energy refill work cleanly', () => {
  const t0 = Date.UTC(2026, 11, 7, 4, 0, 0);
  const s = core.createInitialState(t0);
  assert.equal(s.en, core.INITIAL_ENERGY);
  assert.equal(core.getDexDiscoveryReward('A1').energy, 0);
  assert.equal(core.getDexDiscoveryReward('A4').energy, 0);
  assert.equal(core.getDexDiscoveryReward('A6').energy, 5);

  s.mrgSum = 10;
  const ach = core.claimAchievement(s, 'mrg_10');
  assert.equal(ach.ok, true);
  assert.equal(ach.energy, 0);

  s.en = 0;
  const f1 = core.claimSocialEnergyRefill(s, 'follow', t0);
  assert.equal(f1.ok, true);
  assert.equal(s.en, core.MAX_ENERGY);
  assert.equal(core.claimSocialEnergyRefill(s, 'follow', t0 + 1000).ok, false);

  s.en = 0;
  for (let i = 0; i < core.MAX_DAILY_SHARE_REFILLS; i += 1) {
    s.en = 0;
    const sr = core.claimSocialEnergyRefill(s, 'share', t0 + i * 1000);
    assert.equal(sr.ok, true);
    assert.equal(s.en, core.MAX_ENERGY);
  }
  s.en = 0;
  assert.equal(core.claimSocialEnergyRefill(s, 'share', t0 + 10000).ok, false);
});

let passed = 0;
for (const t of tests) {
  try {
    await t.fn();
    console.log(`PASS: ${t.name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${t.name}`);
    console.error(err);
    process.exit(1);
  }
}
console.log(`\nAll ${passed}/${tests.length} cat-dessert-core tests passed.`);
