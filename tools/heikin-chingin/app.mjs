import {
  averageWage, leaveAllowanceYen, dismissalAllowanceYen, sanctionLimitYen, formatSen,
} from "./calc.mjs";
import { calcPeriods } from "./period.mjs";

const $ = (id) => document.getElementById(id);
const yen = (b) => `${b.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}円`;

// 締切日の選択肢（1〜30日）を足す。
for (let d = 1; d <= 30; d++) {
  const o = document.createElement("option");
  o.value = String(d);
  o.textContent = `毎月${d}日`;
  $("closing").insertBefore(o, $("closing").querySelector('option[value="none"]'));
}

// 入力文字列 → 0以上の整数（BigInt）。空欄は 0。全角数字とカンマは受け付ける。
function toInt(str, name) {
  const s = String(str ?? "")
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[,，\s円日]/g, "");
  if (s === "") return 0n;
  if (!/^\d+$/.test(s)) throw new RangeError(`${name} は、0以上の整数で入力してください`);
  return BigInt(s);
}

const EVENT_HINT = {
  leave: "休業した最初の日",
  dismissal: "解雇を通告した日",
  sanction: "減給を本人に伝えた日",
  average: "平均賃金を計算する理由が起きた日",
};

let currentPeriods = [];
let periodSig = "";
const saved = []; // 期間の行が作り直されても、入力を残す

function readRows() {
  document.querySelectorAll("#periods tr[data-i]").forEach((tr) => {
    const i = Number(tr.dataset.i);
    saved[i] = [...tr.querySelectorAll("input")].map((el) => el.value);
  });
}

function renderPeriods() {
  const body = $("periods");
  const ev = $("eventDate").value;
  if (!ev) return;
  readRows();
  const c = $("closing").value;
  const closing = c === "none" ? null : c === "end" ? "end" : Number(c);
  const r = calcPeriods({ eventDate: ev, closing, hireDate: $("hireDate").value || undefined });
  // 期間が変わっていなければ作り直さない（入力中の欄からカーソルが外れないように）。
  const sig = JSON.stringify(r.periods);
  if (sig === periodSig && body.querySelector("tr[data-i]")) return;
  periodSig = sig;
  currentPeriods = r.periods;
  body.textContent = "";
  r.periods.forEach((p, i) => {
    const tr = document.createElement("tr");
    tr.dataset.i = String(i);
    const v = saved[i] ?? ["", "", ""];
    const cell = (label, val) =>
      `<td><input type="text" inputmode="numeric" class="num" aria-label="${p.start}から${p.end}の${label}" value="${val.replace(/"/g, "")}"></td>`;
    tr.innerHTML =
      `<td>${p.start.replaceAll("-", "/")} 〜 ${p.end.replaceAll("-", "/")}</td><td class="r">${p.days}日</td>` +
      cell("月・週で決まる賃金", v[0]) + cell("日・時間・出来高で決まる賃金", v[1]) + cell("労働した日数", v[2]);
    body.appendChild(tr);
  });
  const tr = document.createElement("tr");
  tr.innerHTML = `<th>合計</th><th class="r">${r.totalDays}日</th><th colspan="3">${r.shortened ? "入社から3か月に満たないため、入社日以降で計算します。" : ""}</th>`;
  body.appendChild(tr);
}

function compute() {
  const out = $("result");
  try {
    $("event-hint").textContent = EVENT_HINT[$("purpose").value];
    $("purpose-leave").hidden = $("purpose").value !== "leave";
    $("purpose-dismissal").hidden = $("purpose").value !== "dismissal";
    if (!$("eventDate").value) { out.hidden = true; return; }
    renderPeriods();

    let monthly = 0n, daily = 0n, worked = 0n;
    document.querySelectorAll("#periods tr[data-i]").forEach((tr) => {
      const [m, d, w] = tr.querySelectorAll("input");
      monthly += toInt(m.value, "月・週で決まる賃金");
      daily += toInt(d.value, "日・時間・出来高で決まる賃金");
      worked += toInt(w.value, "労働した日数");
    });
    if (monthly + daily === 0n) { out.hidden = true; return; }

    const totalDays = BigInt(currentPeriods.reduce((s, p) => s + p.days, 0));
    const r = averageWage({ monthlyWagesYen: monthly, dailyWagesYen: daily, calendarDays: totalDays, workedDays: worked });

    const rows = [
      ["賃金の総額", yen(monthly + daily)],
      ["期間の総日数", `${totalDays}日`],
      ["原則の額", `${yen(monthly + daily)} ÷ ${totalDays}日 ＝ ${formatSen(r.principleSen)}`],
    ];
    if (r.minimumSen !== null) {
      rows.push(["最低保障額", `${yen(monthly)} ÷ ${totalDays}日 ＋ ${yen(daily)} ÷ ${worked}日 × 60% ＝ ${formatSen(r.minimumSen)}`]);
      rows.push(["採用する額", r.adopted === "minimum" ? "最低保障額のほうが高いので、最低保障額" : "原則の額のほうが高いので、原則の額"]);
    }

    let headline = `平均賃金　${formatSen(r.averageSen)}`;
    const purpose = $("purpose").value;
    if (purpose === "leave") {
      const days = toInt($("leaveDays").value, "休業した日数");
      const rate = toInt($("rate").value, "支給率");
      const a = leaveAllowanceYen(r.averageSen, days, rate);
      headline = `休業手当　${yen(a)} 以上`;
      rows.push(["平均賃金", formatSen(r.averageSen)]);
      rows.push(["休業手当", `${formatSen(r.averageSen)} × ${rate}% × ${days}日 ＝ ${yen(a)}（円未満四捨五入）`]);
    } else if (purpose === "dismissal") {
      const n = toInt($("noticeDays").value, "予告した日数");
      const a = dismissalAllowanceYen(r.averageSen, n);
      headline = `解雇予告手当　${yen(a)} 以上`;
      rows.push(["平均賃金", formatSen(r.averageSen)]);
      rows.push(["解雇予告手当", `${formatSen(r.averageSen)} ×（30日 − ${n}日）＝ ${yen(a)}（円未満四捨五入）`]);
    } else if (purpose === "sanction") {
      const a = sanctionLimitYen(r.averageSen);
      headline = `減給の上限（1回分）　${yen(a)}`;
      rows.push(["平均賃金", formatSen(r.averageSen)]);
      rows.push(["減給の上限", `${formatSen(r.averageSen)} ÷ 2 ＝ ${yen(a)}（円未満切り捨て）`]);
      rows.push(["注意", "複数回の減給の合計は、その賃金支払期の賃金総額の10分の1までです。"]);
    }

    out.innerHTML = `<div class="big"></div><dl></dl>`;
    out.querySelector(".big").textContent = headline;
    const dl = out.querySelector("dl");
    for (const [k, v] of rows) {
      const dt = document.createElement("dt"); dt.textContent = k;
      const dd = document.createElement("dd"); dd.textContent = v;
      dl.append(dt, dd);
    }
    out.hidden = false;
  } catch (e) {
    out.innerHTML = `<p class="error"></p>`;
    out.querySelector("p").textContent = e instanceof RangeError ? e.message : "計算できませんでした。入力をご確認ください。";
    out.hidden = false;
  }
}

// 神奈川労働局の計算例（数字は同局のページのとおり）
const EXAMPLES = {
  1: { purpose: "leave", eventDate: "2026-06-29", closing: "20", hireDate: "", leaveDays: "1", rate: "60",
       rows: [["281330", "", ""], ["281330", "", ""], ["281330", "", ""]],
       note: "労働局の答え：平均賃金 9,173円80銭、休業手当 5,504円以上" },
  2: { purpose: "leave", eventDate: "2027-01-06", closing: "25", hireDate: "", leaveDays: "2", rate: "60",
       rows: [["7000", "163200", "17"], ["7000", "86400", "9"], ["7000", "144000", "15"]],
       note: "労働局の答え：原則 4,556円04銭、最低保障 5,990円76銭（こちらを採用）、休業手当 7,189円以上" },
  3: { purpose: "dismissal", eventDate: "2027-03-20", closing: "15", hireDate: "", noticeDays: "11",
       rows: [["328000", "", ""], ["289400", "", ""], ["278920", "", ""]],
       note: "労働局の答え：平均賃金 9,959円11銭、解雇予告手当 189,223円以上" },
  4: { purpose: "sanction", eventDate: "2026-06-03", closing: "end", hireDate: "2026-04-10",
       rows: [["173620", "", ""], ["289415", "", ""]],
       note: "労働局の答え：平均賃金 8,904円51銭、減額できる上限 4,452円" },
};

function loadExample(n) {
  const ex = EXAMPLES[n];
  for (const k of ["purpose", "eventDate", "closing", "hireDate", "leaveDays", "rate", "noticeDays"]) {
    if (ex[k] !== undefined) $(k).value = ex[k];
  }
  saved.length = 0;
  ex.rows.forEach((r, i) => { saved[i] = r; });
  $("periods").textContent = "";
  $("example-note").textContent = `${ex.note}（年は、日数が計算例と同じになる年を当てています）`;
  compute();
}

document.querySelectorAll("[data-example]").forEach((b) =>
  b.addEventListener("click", () => loadExample(b.dataset.example)));
$("form").addEventListener("input", compute);
$("form").addEventListener("change", compute);
compute();
