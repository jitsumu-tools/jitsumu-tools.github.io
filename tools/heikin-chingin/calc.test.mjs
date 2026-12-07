// 検算。期待値は、この実装で作った数字ではなく、
// 神奈川労働局の公開している計算例の数字をそのまま書いている。
// https://jsite.mhlw.go.jp/kanagawa-roudoukyoku/hourei_seido_tetsuzuki/saiteichingin_chinginseido/heikinchi.html
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  averageWage,
  leaveAllowanceYen,
  dismissalAllowanceYen,
  sanctionLimitYen,
  formatSen,
} from "./calc.mjs";

test("労働局の例1：月給、休業1日", () => {
  const r = averageWage({ monthlyWagesYen: 843990, calendarDays: 92 });
  assert.equal(r.averageSen, 917380n); // 9,173円80銭
  assert.equal(r.adopted, "principle");
  assert.equal(leaveAllowanceYen(r.averageSen, 1), 5504n);
});

test("労働局の例2：日給＋通勤手当（最低保障を採用）、休業2日", () => {
  const r = averageWage({
    monthlyWagesYen: 21000,
    dailyWagesYen: 393600,
    calendarDays: 91,
    workedDays: 41,
  });
  assert.equal(r.principleSen, 455604n); // 4,556円04銭
  assert.equal(r.minimumSen, 599076n); // 230円76銭＋5,760円00銭
  assert.equal(r.adopted, "minimum");
  assert.equal(leaveAllowanceYen(r.averageSen, 2), 7189n);
});

test("労働局の例3：解雇予告手当（予告11日）", () => {
  const r = averageWage({ monthlyWagesYen: 896320, calendarDays: 90 });
  assert.equal(r.averageSen, 995911n); // 9,959円11銭
  assert.equal(dismissalAllowanceYen(r.averageSen, 11), 189223n);
});

test("労働局の例4：入社3か月未満、減給の上限", () => {
  const r = averageWage({ monthlyWagesYen: 463035, calendarDays: 52 });
  assert.equal(r.averageSen, 890451n); // 8,904円51銭
  assert.equal(sanctionLimitYen(r.averageSen), 4452n);
});

test("境界：割り切れる・1銭だけ足りない・四捨五入の境目", () => {
  // 割り切れる：900,000円 ÷ 90日 = 10,000円00銭
  assert.equal(averageWage({ monthlyWagesYen: 900000, calendarDays: 90 }).averageSen, 1000000n);
  // 1円足りないと 9,999円98銭（切り捨て。9,999.988…）
  assert.equal(averageWage({ monthlyWagesYen: 899999, calendarDays: 90 }).averageSen, 999998n);
  // 四捨五入：0円49銭→0円、0円50銭→1円
  assert.equal(dismissalAllowanceYen(49n, 29), 0n);
  assert.equal(dismissalAllowanceYen(50n, 29), 1n);
});

test("減給の上限は、平均賃金の半額を1銭も超えない", () => {
  assert.equal(sanctionLimitYen(199n), 0n); // 半額は99.5銭
  assert.equal(sanctionLimitYen(200n), 1n); // 半額はちょうど1円
  assert.equal(sanctionLimitYen(399n), 1n); // 半額は1円99.5銭 → 四捨五入なら2円になり上限超え
  for (let a = 890400n; a < 890600n; a += 1n) {
    assert.ok(sanctionLimitYen(a) * 200n <= a);
  }
});

test("性質：賃金が増えて平均賃金が下がることはない", () => {
  let prev = -1n;
  for (let w = 600000; w <= 600400; w += 1) {
    const cur = averageWage({ monthlyWagesYen: w, calendarDays: 91 }).averageSen;
    assert.ok(cur >= prev);
    prev = cur;
  }
});

test("性質：平均賃金×総日数は、賃金総額を超えず、差は総日数未満（銭）", () => {
  for (const days of [28, 59, 89, 90, 91, 92]) {
    for (let w = 123456; w < 123556; w += 7) {
      const avg = averageWage({ monthlyWagesYen: w, calendarDays: days }).averageSen;
      const back = avg * BigInt(days);
      const total = BigInt(w) * 100n;
      assert.ok(back <= total && total - back < BigInt(days));
    }
  }
});

test("入力の誤りは止める", () => {
  assert.throws(() => averageWage({ monthlyWagesYen: 100.5, calendarDays: 90 }));
  assert.throws(() => averageWage({ monthlyWagesYen: -1, calendarDays: 90 }));
  assert.throws(() => averageWage({ monthlyWagesYen: 1, calendarDays: 0 }));
  assert.throws(() => averageWage({ dailyWagesYen: 1, calendarDays: 90 })); // 労働日数なし
  assert.throws(() => averageWage({ dailyWagesYen: 1, calendarDays: 30, workedDays: 31 }));
  assert.throws(() => dismissalAllowanceYen(100n, 31));
  assert.throws(() => leaveAllowanceYen(100n, 1, 59));
});

test("表示", () => {
  assert.equal(formatSen(917380n), "9,173円80銭");
  assert.equal(formatSen(5n), "0円05銭");
});
