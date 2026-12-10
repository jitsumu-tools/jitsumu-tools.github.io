// 平均賃金の算定期間を、日付から求める。
// 日付はすべて UTC の 0 時で持ち、時差の影響を受けないようにする。

const DAY = 86400000;

export function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) throw new RangeError("日付は YYYY-MM-DD の形で入力してください");
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    throw new RangeError("存在しない日付です");
  }
  return t;
}

export function formatDate(t) {
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

const lastDayOfMonth = (y, m0) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();

// その月の締切日。closing は 1〜31 の日、または "end"（月末）。月にその日が無ければ月末。
function closingIn(y, m0, closing) {
  const last = lastDayOfMonth(y, m0);
  const day = closing === "end" ? last : Math.min(closing, last);
  return Date.UTC(y, m0, day);
}

// 月を n か月戻す（年またぎを含む）。
function shiftMonth(y, m0, n) {
  const idx = y * 12 + m0 - n;
  return [Math.floor(idx / 12), ((idx % 12) + 12) % 12];
}

/**
 * 算定期間を求める。
 * @param {object} p
 * @param {string} p.eventDate     算定事由の発生日（YYYY-MM-DD）
 * @param {number|"end"|null} p.closing  賃金締切日（1〜31、"end"＝月末、null＝締切日なし）
 * @param {string} [p.hireDate]    入社日（3か月に満たないときの判定用）
 * @returns {{periods: {start: string, end: string, days: number}[], totalDays: number, shortened: boolean, fromEvent: boolean}}
 */
export function calcPeriods({ eventDate, closing, hireDate }) {
  const event = parseDate(eventDate);
  const hire = hireDate ? parseDate(hireDate) : null;
  if (hire !== null && hire >= event) {
    throw new RangeError("入社日は、算定事由の発生日より前の日付にしてください");
  }
  if (closing !== null && closing !== "end") {
    if (!Number.isInteger(closing) || closing < 1 || closing > 31) {
      throw new RangeError("賃金締切日は 1〜31 か、月末を選んでください");
    }
  }

  let raw = [];
  const ev = new Date(event);
  const [ey, em] = [ev.getUTCFullYear(), ev.getUTCMonth()];

  if (closing === null) {
    // 締切日なし：発生日の前日から、さかのぼって3か月。
    const [sy, sm] = shiftMonth(ey, em, 3);
    // 3か月前の月に同じ日が無いとき（例：5/29 → 2/29）は、翌月1日から。
    // 月末に寄せると3か月を1日超えるため（民法143条の数え方。公的な計算例は見つかっていない）。
    const start = ev.getUTCDate() > lastDayOfMonth(sy, sm)
      ? Date.UTC(sy, sm + 1, 1)
      : Date.UTC(sy, sm, ev.getUTCDate());
    raw = [{ start, end: event - DAY }];
  } else {
    // 締切日あり：発生日より前の直近の締切日から、さかのぼって3期間。
    // 発生日が締切日当日のときは、その前の締切日から。
    let back = 0;
    if (closingIn(ey, em, closing) >= event) back = 1;
    const closings = [];
    for (let i = 0; i <= 3; i++) {
      const [y, m] = shiftMonth(ey, em, back + i);
      closings.push(closingIn(y, m, closing));
    }
    for (let i = 2; i >= 0; i--) {
      raw.push({ start: closings[i + 1] + DAY, end: closings[i] });
    }
  }

  // 入社から3か月に満たないときは、入社日以降だけを使う。
  // 締切日があるときは直前の締切日から数える。ただし、そうすると丸ごと1つの賃金計算期間が
  // 残らないときは、入社日から発生日の前日までで数える（石川労働局 例3・例4、大阪府「22 平均賃金」4(1)）。
  let shortened = false;
  let fromEvent = false;
  let hasFull = false;
  let periods = [];
  const mk = (start, end) => ({ start: formatDate(start), end: formatDate(end), days: (end - start) / DAY + 1 });
  for (const p of raw) {
    let { start, end } = p;
    if (hire !== null) {
      if (hire > end) { shortened = true; continue; }
      if (hire > start) { start = hire; shortened = true; } else hasFull = true;
    } else hasFull = true;
    periods.push(mk(start, end));
  }
  if (hire !== null && closing !== null && !hasFull) {
    periods = [mk(hire, event - DAY)];
    shortened = true;
    fromEvent = true;
  }
  return { periods, totalDays: periods.reduce((s, p) => s + p.days, 0), shortened, fromEvent };
}
