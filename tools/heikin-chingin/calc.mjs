// 平均賃金（労働基準法12条）と、それを使う手当の計算。
// 金額はすべて BigInt の整数で持つ。円は「円」、平均賃金は「銭」（1円=100銭）。
// 浮動小数点は計算経路に通さない。
//
// 丸め（段差）は次の3か所だけ。
//   1. 平均賃金：銭未満を切り捨て（非負数のみ。ゼロ方向＝−∞方向）
//   2. 最低保障の各項：銭未満を切り捨て
//   3. 休業手当・解雇予告手当の支払額：円未満を四捨五入（50銭以上切り上げ）
//   4. 減給の上限：円未満を切り捨て（上限を超えないため）
// 根拠は README.md の「丸めの根拠」を参照。

const toBig = (v, name) => {
  if (typeof v === "bigint") {
    if (v < 0n) throw new RangeError(`${name} は0以上で入力してください`);
    return v;
  }
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) {
    throw new RangeError(`${name} は0以上の整数で入力してください`);
  }
  return BigInt(v);
};

const positive = (v, name) => {
  const b = toBig(v, name);
  if (b === 0n) throw new RangeError(`${name} は1以上で入力してください`);
  return b;
};

// 非負の整数どうしの割り算で、端数を切り捨てる。
const floorDiv = (a, b) => a / b;

// 非負の有理数 num/den を、整数に四捨五入する（ちょうど半分は切り上げ）。
const roundHalfUp = (num, den) => (2n * num + den) / (2n * den);

/**
 * 平均賃金を求める。
 * @param {object} p
 * @param {number|bigint} p.monthlyWagesYen  月・週など一定の期間で決まる賃金の総額（円）
 * @param {number|bigint} p.dailyWagesYen    日・時間・出来高で決まる賃金の総額（円）
 * @param {number|bigint} p.calendarDays     算定期間の総日数（暦日）
 * @param {number|bigint} [p.workedDays]     算定期間に労働した日数（日給等があるとき必須）
 * @returns {{principleSen: bigint, minimumSen: bigint|null, averageSen: bigint, adopted: "principle"|"minimum"}}
 */
export function averageWage({ monthlyWagesYen = 0, dailyWagesYen = 0, calendarDays, workedDays }) {
  const monthly = toBig(monthlyWagesYen, "月で決まる賃金");
  const daily = toBig(dailyWagesYen, "日・時間・出来高で決まる賃金");
  const calDays = positive(calendarDays, "算定期間の総日数");

  // 原則：賃金総額 ÷ 総日数（銭未満切り捨て）
  const principleSen = floorDiv((monthly + daily) * 100n, calDays);

  // 最低保障：日・時間・出来高の賃金があるときだけ
  let minimumSen = null;
  if (daily > 0n) {
    const wDays = positive(workedDays, "労働した日数");
    if (wDays > calDays) throw new RangeError("労働した日数が総日数を超えています");
    const monthlyPart = floorDiv(monthly * 100n, calDays);
    const dailyPart = floorDiv(daily * 100n * 6n, wDays * 10n); // ÷労働日数 ×60%
    minimumSen = monthlyPart + dailyPart;
  }

  const useMinimum = minimumSen !== null && minimumSen > principleSen;
  return {
    principleSen,
    minimumSen,
    averageSen: useMinimum ? minimumSen : principleSen,
    adopted: useMinimum ? "minimum" : "principle",
  };
}

/** 休業手当（円）＝ 平均賃金 × 支給率 × 休業日数。支給率は百分率の整数（60以上）。 */
export function leaveAllowanceYen(averageSen, days, ratePercent = 60) {
  const avg = toBig(averageSen, "平均賃金");
  const d = positive(days, "休業日数");
  const r = toBig(ratePercent, "支給率");
  if (r < 60n || r > 100n) throw new RangeError("支給率は60〜100で入力してください");
  return roundHalfUp(avg * r * d, 100n * 100n);
}

/** 解雇予告手当（円）＝ 平均賃金 ×（30 − 予告した日数）。 */
export function dismissalAllowanceYen(averageSen, noticeDays) {
  const avg = toBig(averageSen, "平均賃金");
  const n = toBig(noticeDays, "予告した日数");
  if (n > 30n) throw new RangeError("予告した日数は0〜30で入力してください");
  return roundHalfUp(avg * (30n - n), 100n);
}

/**
 * 減給の制裁、1回の上限（円）＝ 平均賃金 ÷ 2。
 * 「超えてはならない」額なので、円未満は切り捨てる（切り上げると上限を超える）。
 */
export function sanctionLimitYen(averageSen) {
  const avg = toBig(averageSen, "平均賃金");
  return floorDiv(avg, 200n);
}

/** 銭（BigInt）を「9,173円80銭」の形にする。 */
export function formatSen(sen) {
  const s = toBig(sen, "金額");
  const yen = (s / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${yen}円${(s % 100n).toString().padStart(2, "0")}銭`;
}
