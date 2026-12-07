// 미국 정규장 시간 판정과 장중 발행본 표기 단위 시험. 실행: npm test
import test from "node:test";
import assert from "node:assert/strict";

import {
  buildReportCalendar,
  classifyUsEquitySession,
  findIntradayCloseWording,
  formatReportCalendarLine,
  getUsEquitySession,
  isUsEquityIntraday
} from "../scripts/lib/report-calendar.mjs";

function series(usDate, vixDate = usDate) {
  return [
    { id: "SP500", observationDate: usDate },
    { id: "NASDAQCOM", observationDate: usDate },
    { id: "DJIA", observationDate: usDate },
    { id: "VIXCLS", observationDate: vixDate },
    { id: "KOSPI", observationDate: usDate }
  ];
}

function calendarAt(reportDate, usDate, generatedAt) {
  return buildReportCalendar(series(usDate), reportDate, new Date(generatedAt));
}

test("실제 장중 생성 사례 3건은 intraday로 판정한다", () => {
  // 2026-12-02 리포트: 미 동부 12-01 10:56 생성
  const a = calendarAt("2026-12-02", "2026-12-01", "2026-12-01T15:56:00Z");
  // 2026-12-03 리포트: 미 동부 12-02 11:42 생성
  const b = calendarAt("2026-12-03", "2026-12-02", "2026-12-02T16:42:00Z");
  // 2026-12-04 리포트: 미 동부 12-03 15:58 생성(마감 2분 전)
  const c = calendarAt("2026-12-04", "2026-12-03", "2026-12-03T20:58:00Z");
  for (const cal of [a, b, c]) {
    assert.equal(cal.usEquityStatus, "intraday");
    assert.equal(cal.usEquityIntraday, true);
    assert.match(cal.note, /미국 장중 값/);
    assert.doesNotMatch(cal.note, /종가는|마감했다/);
  }
  assert.equal(a.usEquityReferenceDate, "2026-12-01");
  assert.equal(a.usEquitySession.generatedAtEastern, "2026-12-01 10:56");
  assert.equal(c.usEquitySession.generatedAtEastern, "2026-12-03 15:58");
});

test("마감 뒤 생성은 기존 값 prior-session을 유지한다", () => {
  // 06:30 KST 예약 창: 미 동부 16:30
  const morning = calendarAt("2026-12-08", "2026-12-07", "2026-12-07T21:30:00Z");
  assert.equal(morning.usEquityStatus, "prior-session");
  assert.equal(morning.usEquityIntraday, false);
  // 12-05 리포트 실제 사례: 미 동부 12-04 18:01 생성
  assert.equal(calendarAt("2026-12-05", "2026-12-04", "2026-12-04T23:01:00Z").usEquityStatus, "prior-session");
  // 낮 예비 예약(09:17·11:17·13:17 KST)은 미 동부 19:17~23:17
  for (const t of ["2026-12-08T00:17:00Z", "2026-12-08T02:17:00Z", "2026-12-08T04:17:00Z"]) {
    assert.equal(calendarAt("2026-12-08", "2026-12-07", t).usEquityStatus, "prior-session");
  }
});

test("마감 직후 10분은 종가 확정 전으로 보고 intraday다", () => {
  assert.equal(calendarAt("2026-12-08", "2026-12-07", "2026-12-07T21:05:00Z").usEquityStatus, "intraday");
  assert.equal(calendarAt("2026-12-08", "2026-12-07", "2026-12-07T21:10:00Z").usEquityStatus, "prior-session");
});

test("force 수동 실행이 미국 장중에 돌면 intraday다", () => {
  // 02:00 KST = 미 동부 전날 12:00
  const forced = calendarAt("2026-12-09", "2026-12-08", "2026-12-08T17:00:00Z");
  assert.equal(forced.usEquityStatus, "intraday");
  // 같은 시각이라도 시세가 아직 전 거래일 종가이면 장중이 아니다
  assert.equal(calendarAt("2026-12-09", "2026-12-07", "2026-12-08T17:00:00Z").usEquityStatus, "prior-session");
});

test("서머타임에는 정규장 마감이 20:00 UTC다", () => {
  // 2026-07-10 15:30 EDT
  assert.equal(calendarAt("2026-07-11", "2026-07-10", "2026-07-10T19:30:00Z").usEquityStatus, "intraday");
  // 16:15 EDT. 겨울이라면 15:15라 장중이었을 시각
  assert.equal(calendarAt("2026-07-11", "2026-07-10", "2026-07-10T20:15:00Z").usEquityStatus, "prior-session");
  // 서머타임 전환 주: 2026-03-09(월)은 EDT, 2026-11-02(월)은 EST
  assert.equal(classifyUsEquitySession("2026-03-09", "2026-03-09T20:15:00Z").intraday, false);
  assert.equal(classifyUsEquitySession("2026-11-02", "2026-11-02T20:15:00Z").intraday, true);
});

test("조기 폐장일은 13:00 마감으로 판정한다", () => {
  const session = getUsEquitySession("2026-11-27");
  assert.equal(session.earlyClose, true);
  // 12:30 EST 장중, 13:30 EST 마감 뒤
  assert.equal(calendarAt("2026-11-28", "2026-11-27", "2026-11-27T17:30:00Z").usEquityStatus, "intraday");
  assert.equal(calendarAt("2026-11-28", "2026-11-27", "2026-11-27T18:30:00Z").usEquityStatus, "prior-session");
  assert.equal(getUsEquitySession("2026-12-24").earlyClose, true);
});

test("휴장일과 주말에는 intraday가 나오지 않는다", () => {
  for (const [date, reason] of [
    ["2026-11-26", "holiday"], ["2026-12-25", "holiday"], ["2026-07-03", "holiday"],
    ["2026-04-03", "holiday"], ["2027-01-01", "holiday"], ["2027-12-24", "holiday"], ["2026-12-05", "weekend"]
  ]) {
    assert.deepEqual(getUsEquitySession(date), { date, open: false, reason });
  }
  // 추수감사절 낮에 생성: 시세는 전 거래일 종가
  assert.equal(calendarAt("2026-11-27", "2026-11-25", "2026-11-26T16:00:00Z").usEquityStatus, "prior-session");
  // 토요일 낮(미 동부)에 생성한 주말 리포트
  assert.equal(calendarAt("2026-12-06", "2026-12-04", "2026-12-05T17:00:00Z").usEquityStatus, "prior-session");
});

test("06이 읽는 필드와 본문 첫 줄 형식을 유지한다", () => {
  const cal = calendarAt("2026-12-02", "2026-12-01", "2026-12-01T15:56:00Z");
  for (const key of ["reportDate", "generatedAt", "usEquityReferenceDate", "latestUsEquityDate", "usEquityStatus", "hasSplitUsEquityDates"]) {
    assert.ok(key in cal, key);
  }
  assert.equal(cal.generatedAt, "2026-12-01T15:56:00.000Z");
  const line = formatReportCalendarLine(cal);
  // 06 insight-hub 정규식
  assert.equal(line.match(/미국 주식 기준일 (\d{4}-\d{2}-\d{2})/)[1], "2026-12-01");
  assert.match(line, /미국 장중 값/);
  assert.doesNotMatch(formatReportCalendarLine(calendarAt("2026-12-08", "2026-12-07", "2026-12-07T21:30:00Z")), /장중/);
  assert.equal(isUsEquityIntraday(cal), true);
  assert.equal(isUsEquityIntraday(null), false);
});

test("장중 발행본의 '마감·종가' 표현을 잡아낸다", () => {
  const hits = findIntradayCloseWording([
    { path: "json.title", text: "[데일리 마감] 나스닥 0.9% 강세" },
    { path: "json.overnightLead", text: "미국 증시는 S&P500지수 0.5% 상승으로 마감했다. 금리는 4.1%를 기록했다." },
    { path: "json.topThreeLines.0", text: "코스피는 0.3% 오른 2,700에 마감했다." },
    { path: "json.topThreeLines.1", text: "나스닥 종합지수는 장중 0.9% 오르고 있다(미국 장중 값)." }
  ]);
  assert.deepEqual(hits.map((hit) => hit.field), ["json.title", "json.overnightLead"]);
});
