// 算定期間の検算。期待値は神奈川労働局の計算例に載っている期間と日数。
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcPeriods } from "./period.mjs";

const days = (r) => r.periods.map((p) => p.days);
const spans = (r) => r.periods.map((p) => `${p.start}〜${p.end}`);

test("労働局の例1：締切20日、6月29日に休業 → 31・30・31日＝92日", () => {
  const r = calcPeriods({ eventDate: "2026-06-29", closing: 20 });
  assert.deepEqual(spans(r), ["2026-03-21〜2026-04-20", "2026-04-21〜2026-05-20", "2026-05-21〜2026-06-20"]);
  assert.deepEqual(days(r), [31, 30, 31]);
  assert.equal(r.totalDays, 92);
});

test("労働局の例2：締切25日、1月6日に休業 → 30・31・30日＝91日（年またぎ）", () => {
  const r = calcPeriods({ eventDate: "2027-01-06", closing: 25 });
  assert.deepEqual(spans(r), ["2026-09-26〜2026-10-25", "2026-10-26〜2026-11-25", "2026-11-26〜2026-12-25"]);
  assert.equal(r.totalDays, 91);
});

test("労働局の例3：締切15日、3月20日に解雇通告 → 31・31・28日＝90日", () => {
  const r = calcPeriods({ eventDate: "2027-03-20", closing: 15 });
  assert.deepEqual(days(r), [31, 31, 28]);
  assert.equal(r.totalDays, 90);
});

test("労働局の例4：月末締め、4月10日入社、6月3日に意思表示 → 21・31日＝52日", () => {
  const r = calcPeriods({ eventDate: "2026-06-03", closing: "end", hireDate: "2026-04-10" });
  assert.deepEqual(spans(r), ["2026-04-10〜2026-04-30", "2026-05-01〜2026-05-31"]);
  assert.equal(r.totalDays, 52);
  assert.equal(r.shortened, true);
});

test("発生日が締切日当日なら、その前の締切日からさかのぼる", () => {
  const r = calcPeriods({ eventDate: "2026-06-20", closing: 20 });
  assert.equal(r.periods.at(-1).end, "2026-05-20");
  const next = calcPeriods({ eventDate: "2026-06-21", closing: 20 });
  assert.equal(next.periods.at(-1).end, "2026-06-20");
});

test("うるう年の2月、30日締め・31日締めは月末に寄せる", () => {
  const r = calcPeriods({ eventDate: "2028-03-10", closing: 30 });
  assert.deepEqual(spans(r), ["2027-12-01〜2027-12-30", "2027-12-31〜2028-01-30", "2028-01-31〜2028-02-29"]);
  const e = calcPeriods({ eventDate: "2028-03-10", closing: 31 });
  assert.deepEqual(e.periods.map((p) => p.end), ["2027-12-31", "2028-01-31", "2028-02-29"]);
});

test("月末締めと31日締めは同じ結果になる", () => {
  for (const d of ["2026-01-15", "2026-03-01", "2026-07-31", "2028-03-31"]) {
    assert.deepEqual(calcPeriods({ eventDate: d, closing: "end" }), calcPeriods({ eventDate: d, closing: 31 }));
  }
});

test("性質：期間はすき間なく続き、3期間の合計は89〜92日", () => {
  for (let m = 1; m <= 12; m++) {
    for (const c of [1, 10, 15, 20, 25, 28, "end"]) {
      const r = calcPeriods({ eventDate: `2026-${String(m).padStart(2, "0")}-18`, closing: c });
      assert.equal(r.periods.length, 3);
      assert.ok(r.totalDays >= 89 && r.totalDays <= 92, `${m}月 ${c}: ${r.totalDays}`);
      for (let i = 1; i < 3; i++) {
        const prevEnd = Date.parse(r.periods[i - 1].end);
        assert.equal(Date.parse(r.periods[i].start) - prevEnd, 86400000);
      }
    }
  }
});

test("締切日なし：発生日の前日からさかのぼって3か月", () => {
  const r = calcPeriods({ eventDate: "2026-06-29", closing: null });
  assert.deepEqual(spans(r), ["2026-03-29〜2026-06-28"]);
  assert.equal(r.totalDays, 92);
});

test("入力の誤りは止める", () => {
  assert.throws(() => calcPeriods({ eventDate: "2026-02-30", closing: 20 }));
  assert.throws(() => calcPeriods({ eventDate: "2026-06-29", closing: 0 }));
  assert.throws(() => calcPeriods({ eventDate: "2026-06-29", closing: 20, hireDate: "2026-06-29" }));
});

// ここから下は、2026-12-11 の監査で見つかった誤りの再発防止。
test("石川労働局 例3：4/1入社、5/31通告、締切15日 → 直前の締切日から。4/1〜5/15＝45日", () => {
  const r = calcPeriods({ eventDate: "2026-05-31", closing: 15, hireDate: "2026-04-01" });
  assert.deepEqual(r.periods.map((p) => [p.start, p.end, p.days]),
    [["2026-04-01", "2026-04-15", 15], ["2026-04-16", "2026-05-15", 30]]);
  assert.equal(r.fromEvent, false);
});

test("石川労働局 例4：4/1入社、4/30解雇、締切15日 → 一賃金計算期間に満たないので 4/1〜4/29＝29日", () => {
  const r = calcPeriods({ eventDate: "2026-04-30", closing: 15, hireDate: "2026-04-01" });
  assert.deepEqual(r.periods.map((p) => [p.start, p.end, p.days]), [["2026-04-01", "2026-04-29", 29]]);
  assert.equal(r.fromEvent, true);
});

test("入社後、最初の締切日がまだ来ていない → 入社日から発生日の前日まで", () => {
  const r = calcPeriods({ eventDate: "2026-06-29", closing: 20, hireDate: "2026-06-25" });
  assert.deepEqual(r.periods.map((p) => [p.start, p.end, p.days]), [["2026-06-25", "2026-06-28", 4]]);
  assert.equal(r.fromEvent, true);
});

test("締切日なし：3か月前に同じ日が無いときは、翌月1日から（3か月を超えない）", () => {
  for (const [ev, start, days] of [
    ["2026-05-29", "2026-03-01", 89], ["2026-05-30", "2026-03-01", 90], ["2026-05-31", "2026-03-01", 91],
    ["2026-07-31", "2026-05-01", 91], ["2026-12-31", "2026-10-01", 91], ["2028-05-30", "2028-03-01", 90],
    ["2028-05-29", "2028-02-29", 90], ["2026-05-28", "2026-02-28", 89], ["2026-03-31", "2025-12-31", 90],
  ]) {
    const r = calcPeriods({ eventDate: ev, closing: null });
    assert.deepEqual([r.periods[0].start, r.totalDays], [start, days], ev);
  }
});
