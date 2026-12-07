const US_EQUITY_IDS = ["SP500", "NASDAQCOM", "DJIA"];
const KOREA_MARKET_IDS = ["KOSPI", "KOSDAQ"];
const RATE_IDS = ["DGS2", "DGS10"];
const FX_IDS = ["DEXKOUS", "DTWEXBGS", "DEXJPUS"];

function validDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function observationMap(series, ids) {
  const byId = new Map((series || []).map((item) => [item.id, item]));
  return Object.fromEntries(
    ids
      .map((id) => [id, validDate(byId.get(id)?.observationDate)])
      .filter(([, date]) => Boolean(date))
  );
}

function minDate(values) {
  const dates = values.filter(Boolean).sort();
  return dates[0] || null;
}

function maxDate(values) {
  const dates = values.filter(Boolean).sort();
  return dates[dates.length - 1] || null;
}

function compareDates(left, right) {
  if (!validDate(left) || !validDate(right)) return 0;
  return left.localeCompare(right);
}

function isWeekend(dateString) {
  if (!validDate(dateString)) return false;
  const day = new Date(`${dateString}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

/* ── 미국 정규장 시간 ──────────────────────────────────────────────
   NYSE·나스닥 정규장은 미 동부 09:30~16:00이다. 휴장일과 조기 폐장(13:00)은 거래소 규칙으로 계산한다.
   국장일 같은 임시 휴장은 여기서 알 수 없다. 그런 날은 시세 관측일이 그날로 찍히지 않으므로 장중으로 잘못 판정하지 않는다. */

const US_EQUITY_TIME_ZONE = "America/New_York";
const REGULAR_OPEN_MINUTES = 9 * 60 + 30;
const REGULAR_CLOSE_MINUTES = 16 * 60;
const EARLY_CLOSE_MINUTES = 13 * 60;
// 마감 직후 몇 분은 공급자 값이 종가로 확정되지 않았을 수 있어 장중으로 본다.
const CLOSE_SETTLE_MINUTES = 10;

function pad2(value) {
  return String(value).padStart(2, "0");
}

function ymd(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function dayOfWeek(dateString) {
  return new Date(`${dateString}T00:00:00Z`).getUTCDay();
}

function shiftDate(dateString, days) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function nthWeekday(year, month, weekday, nth) {
  const first = dayOfWeek(ymd(year, month, 1));
  return ymd(year, month, 1 + ((weekday - first + 7) % 7) + (nth - 1) * 7);
}

function lastWeekday(year, month, weekday) {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = dayOfWeek(ymd(year, month, lastDay));
  return ymd(year, month, lastDay - ((last - weekday + 7) % 7));
}

function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return ymd(year, month, day);
}

// 고정일 휴장: 토요일이면 금요일, 일요일이면 월요일에 쉰다. 1월 1일이 토요일이면 대체 휴장이 없다(NYSE 규칙 7.2).
function observedFixedHoliday(year, month, day, { skipSaturday = false } = {}) {
  const date = ymd(year, month, day);
  const dow = dayOfWeek(date);
  if (dow === 6) return skipSaturday ? null : shiftDate(date, -1);
  if (dow === 0) return shiftDate(date, 1);
  return date;
}

function usMarketHolidays(year) {
  return new Set([
    observedFixedHoliday(year, 1, 1, { skipSaturday: true }),
    nthWeekday(year, 1, 1, 3),
    nthWeekday(year, 2, 1, 3),
    shiftDate(easterSunday(year), -2),
    lastWeekday(year, 5, 1),
    observedFixedHoliday(year, 6, 19),
    observedFixedHoliday(year, 7, 4),
    nthWeekday(year, 9, 1, 1),
    nthWeekday(year, 11, 4, 4),
    observedFixedHoliday(year, 12, 25)
  ].filter(Boolean));
}

export function getUsEquitySession(dateString) {
  if (!validDate(dateString)) return null;
  const year = Number(dateString.slice(0, 4));
  const dow = dayOfWeek(dateString);
  if (dow === 0 || dow === 6) return { date: dateString, open: false, reason: "weekend" };
  if (usMarketHolidays(year).has(dateString)) return { date: dateString, open: false, reason: "holiday" };

  // 조기 폐장(13:00): 추수감사절 다음 날, 평일인 12월 24일, 독립기념일 전날(7월 4일이 화~금요일일 때)
  const earlyCloses = new Set([shiftDate(nthWeekday(year, 11, 4, 4), 1), ymd(year, 12, 24)]);
  const july4Dow = dayOfWeek(ymd(year, 7, 4));
  if (july4Dow >= 2 && july4Dow <= 5) earlyCloses.add(ymd(year, 7, 3));
  const earlyClose = earlyCloses.has(dateString);

  return {
    date: dateString,
    open: true,
    earlyClose,
    openMinutes: REGULAR_OPEN_MINUTES,
    closeMinutes: earlyClose ? EARLY_CLOSE_MINUTES : REGULAR_CLOSE_MINUTES
  };
}

function minutesLabel(minutes) {
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

// 서머타임은 Intl의 America/New_York 시간대가 처리한다.
export function toUsEasternParts(instant) {
  const date = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: US_EQUITY_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(date).map((part) => [part.type, part.value])
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    time: `${parts.hour}:${parts.minute}`
  };
}

/* 리포트 생성 시각에 미국 주식 시세가 장중 값인지 가린다.
   시세 관측일이 생성 시각의 미 동부 날짜와 같고, 그날 정규장 마감(+확정 여유 10분) 전이면 장중이다.
   개장 전(09:30 이전)에 그날 날짜로 찍힌 값도 종가가 아니므로 장중으로 본다. */
export function classifyUsEquitySession(latestUsEquityDate, generatedAt) {
  const eastern = toUsEasternParts(generatedAt);
  if (!eastern || !validDate(latestUsEquityDate)) return { intraday: false, generatedAtEastern: eastern ? `${eastern.date} ${eastern.time}` : null };
  const session = getUsEquitySession(eastern.date);
  const base = {
    generatedAtEastern: `${eastern.date} ${eastern.time}`,
    sessionDate: eastern.date,
    sessionOpen: Boolean(session?.open),
    earlyClose: Boolean(session?.earlyClose),
    regularClose: session?.open ? minutesLabel(session.closeMinutes) : null
  };
  const intraday = Boolean(
    session?.open &&
    latestUsEquityDate === eastern.date &&
    eastern.minutes < session.closeMinutes + CLOSE_SETTLE_MINUTES
  );
  return { ...base, intraday };
}

export function isUsEquityIntraday(calendar) {
  return calendar?.usEquityStatus === "intraday";
}

export function buildReportCalendar(series, reportDate, generatedAt, reportTimeZone = "Asia/Seoul") {
  const usEquities = observationMap(series, US_EQUITY_IDS);
  const koreaMarkets = observationMap(series, KOREA_MARKET_IDS);
  const rates = observationMap(series, RATE_IDS);
  const fx = observationMap(series, FX_IDS);
  const volatility = observationMap(series, ["VIXCLS"]);
  const commodities = observationMap(series, ["DCOILWTICO", "DCOILBRENTEU"]);

  const usEquityDates = Object.values(usEquities);
  const usEquityReferenceDate = minDate(usEquityDates);
  const latestUsEquityDate = maxDate(usEquityDates);
  const koreaMarketReferenceDate = maxDate(Object.values(koreaMarkets));
  const rateReferenceDate = maxDate(Object.values(rates));
  const fxReferenceDate = maxDate(Object.values(fx));
  const volatilityReferenceDate = maxDate(Object.values(volatility));
  const commodityReferenceDate = maxDate(Object.values(commodities));

  const usEquitySession = classifyUsEquitySession(latestUsEquityDate, generatedAt);

  // 기존 값: prior-session(리포트 일자보다 앞선 거래일 종가), same-date, unknown.
  // intraday: 생성 시각이 그 거래일 정규장 마감 전이라 종가가 아닌 장중 값이다.
  const usEquityStatus = usEquitySession.intraday
    ? "intraday"
    : usEquityReferenceDate && compareDates(usEquityReferenceDate, reportDate) < 0
      ? "prior-session"
      : usEquityReferenceDate === reportDate
        ? "same-date"
        : "unknown";

  const note = usEquityStatus === "intraday"
    ? `이 발행본은 미국 정규장 마감 전(미 동부 ${usEquitySession.generatedAtEastern}, 마감 ${usEquitySession.regularClose})에 만들어졌다. 미국 주식·변동성 지표는 ${latestUsEquityDate} 미국 장중 값이며 종가가 아니다.`
    : usEquityStatus === "prior-session" && isWeekend(reportDate)
    ? `한국시간 ${reportDate} 발행본의 미국 주식 기준일은 ${usEquityReferenceDate}다. 주말·휴장 또는 공급자 갱신 지연 때는 개별 지표 관측일을 함께 확인해야 한다.`
    : usEquityStatus === "prior-session"
      ? `한국시간 ${reportDate} 발행본의 미국 주식 기준일은 ${usEquityReferenceDate}다. 같은 달력일의 미국 정규장 종가는 한국시간 다음 새벽 이후에 확정된다.`
    : usEquityStatus === "same-date"
      ? `미국 주식 기준일과 리포트 일자가 모두 ${reportDate}다.`
      : "미국 주식 기준일을 확정할 수 없어 개별 지표의 관측일을 함께 확인해야 한다.";

  return {
    reportDate,
    reportTimeZone,
    generatedAt: generatedAt instanceof Date ? generatedAt.toISOString() : generatedAt,
    usEquityReferenceDate,
    latestUsEquityDate,
    usEquityStatus,
    usEquityIntraday: usEquitySession.intraday,
    usEquitySession,
    hasSplitUsEquityDates: Boolean(usEquityReferenceDate && latestUsEquityDate && usEquityReferenceDate !== latestUsEquityDate),
    koreaMarketReferenceDate,
    rateReferenceDate,
    volatilityReferenceDate,
    fxReferenceDate,
    commodityReferenceDate,
    observations: {
      usEquities,
      koreaMarkets,
      rates,
      volatility,
      fx,
      commodities
    },
    note
  };
}

export function formatReportCalendarLine(calendar) {
  if (!calendar) return "";
  const parts = [
    `리포트 일자 ${calendar.reportDate || "—"} KST`,
    `미국 주식 기준일 ${calendar.usEquityReferenceDate || "—"}${isUsEquityIntraday(calendar) ? "(미국 장중 값)" : ""}`,
    `한국 시장 기준일 ${calendar.koreaMarketReferenceDate || "—"}`
  ];
  return parts.join(" · ");
}

// 미국 정규장 마감 전에 만든 발행본에서 미국 주식·VIX를 '마감·종가'로 쓴 문장을 찾는다.
const US_EQUITY_TERM_PATTERN = /S&P|나스닥|다우|뉴욕\s*증시|미국?\s*증시|미국?\s*3대\s*지수|3대\s*지수|VIX|변동성지수/u;
const CLOSE_WORD_PATTERN = /마감|종가|거래를 마쳤|장을 마쳤/u;

export function findIntradayCloseWording(textNodes) {
  const issues = [];
  textNodes.forEach(({ path: field, text }) => {
    const isTitle = /\.(title|headline)$/.test(field);
    String(text).split(/(?<=[.!?。])\s+|\n+/u).forEach((sentence) => {
      if (!CLOSE_WORD_PATTERN.test(sentence)) return;
      if (!isTitle && !US_EQUITY_TERM_PATTERN.test(sentence)) return;
      issues.push({
        field,
        message: `미국 장중 값으로 만든 발행본인데 '마감·종가' 표현을 썼습니다: "${sentence.trim().slice(0, 60)}"`
      });
    });
  });
  return issues;
}
