// Rewrite the daily briefing in 조선비즈 마감시황 tone using Gemini.
// Inputs: market-snapshot.json, news-digest.json (already Koreanized),
//         posts/YYYY-MM-DD.md (rule-based draft), briefings.json, editorial-style.json
// Outputs: rewritten posts/YYYY-MM-DD.md and updated briefings.json record.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { applyPreferredTermsDeep, applyPreferredTermsToText, loadPreferredReplacements } from "./editorial-copy.mjs";
import { findIntradayCloseWording, formatReportCalendarLine, isUsEquityIntraday } from "./lib/report-calendar.mjs";

import { callGeminiJson } from "./lib/gemini-client.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const SNAPSHOT_PATH = path.join(ROOT, "data", "market-snapshot.json");
const DIGEST_PATH = path.join(ROOT, "data", "news-digest.json");
const STYLE_PATH = path.join(ROOT, "config", "editorial-style.json");
const BRIEFINGS_PATH = path.join(ROOT, "data", "briefings.json");
const STOCK_WATCHLIST_PATH = path.join(ROOT, "data", "stock-watchlist.json");
const WATCHLIST_PRICES_PATH = path.join(ROOT, "data", "watchlist-prices.json");
const OUTCOME_VALIDATIONS_PATH = path.join(ROOT, "data", "outcome-validations.json");
const POSTS_DIR = path.join(ROOT, "posts");

// gemini-2.5-flash by default — free tier 1500 req/day, 60 RPM.
// Set GEMINI_REWRITE_MODEL=gemini-2.5-pro for higher quality (5 RPM/25 daily on free tier).
const REWRITE_MODEL = process.env.GEMINI_REWRITE_MODEL || "gemini-2.5-flash";

function pickItem(snapshot, id) {
  for (const group of snapshot.groups) {
    const found = group.items.find((item) => item.id === id);
    if (found) return found;
  }
  return null;
}

function compactItem(item) {
  if (!item) return null;
  const out = {
    id: item.id,
    label: item.label,
    latestValue: item.latestValue,
    previousValue: item.previousValue,
    absoluteChange: item.absoluteChange,
    percentChange: item.percentChange,
    format: item.format,
    decimals: item.decimals,
    observationDate: item.observationDate,
    freshnessLabel: item.freshness?.label || null,
    freshnessStatus: item.freshness?.status || null
  };
  if (item.supplementary) {
    out.supplementary = {
      value: item.supplementary.value,
      observationDate: item.supplementary.observationDate,
      sourceName: item.supplementary.sourceName,
      sourceUrl: item.supplementary.sourceUrl,
      confidence: item.supplementary.confidence
    };
  }
  return out;
}

function extractMarketData(snapshot) {
  const ids = [
    "SP500", "NASDAQCOM", "DJIA",
    "KOSPI", "KOSDAQ", "JPYKRW",
    "DGS2", "DGS10", "DFF", "UST10Y_UST2Y_SPREAD",
    "VIXCLS",
    "DEXKOUS", "DTWEXBGS", "DEXJPUS",
    "DCOILWTICO", "DCOILBRENTEU"
  ];
  const items = ids.map((id) => compactItem(pickItem(snapshot, id))).filter(Boolean);
  return {
    reportDate: snapshot.reportDate,
    generatedAt: snapshot.generatedAt,
    items,
    freshnessSummary: snapshot.freshnessSummary,
    dataQuality: snapshot.analysis?.dataQuality || null,
    contextEnrichment: snapshot.contextEnrichment || null
  };
}

const TRUSTED_NEWS_SOURCES = new Set([
  "Associated Press",
  "AP",
  "Bloomberg",
  "CNBC",
  "Federal Reserve",
  "Fed Speeches",
  "Financial Times",
  "Investing.com",
  "MarketWatch",
  "Reuters",
  "The Wall Street Journal",
  "Wall Street Journal",
  "WSJ",
  "Yahoo Finance",
  "연방준비제도",
  "연준 연설",
  "마켓워치",
  "로이터",
  "블룸버그",
  "월스트리트저널"
]);
const LOW_SIGNAL_NEWS_SOURCES = new Set([
  "Bitget",
  "Coinpedia",
  "CryptoRank",
  "Invezz",
  "MEXC",
  "MEXC Exchange",
  "The Daily Hodl",
  "U.Today",
  "Whalesbook"
]);
const CRYPTO_NEWS_PATTERNS = [
  /\bbitcoin\b/i,
  /\bcrypto(?:currency)?\b/i,
  /\bbtc\b/i,
  /비트코인/u,
  /가상자산/u
];
const SENSITIVE_NEWS_PATTERNS = [
  /\bwarsh-led fed\b/i,
  /\b(?:warsh|powell replacement|fed chair|fed chairman|fomc chair).{0,90}\b(?:appoint|appointed|appointment|nominate|nominated|nomination|name|named|elect|elected|select|selected|lead|led)\b/i,
  /\b(?:appoint|appointed|appointment|nominate|nominated|nomination|name|named|elect|elected|select|selected).{0,90}\b(?:fed chair|fed chairman|fomc chair|federal reserve chair)\b/i,
  /\bwarsh.{0,140}(?:federal reserve|fomc|federal open market committee|board of governors).{0,140}(?:chair|chairman)\b/i,
  /\bwarsh.{0,140}(?:takes oath|selected|selects|chairman)\b/i,
  /(케빈\s*워시|워시).{0,60}(연준|연방준비제도|FOMC).{0,60}(의장|임명|선출|지명)/u,
  /(연준|연방준비제도).{0,30}의장.{0,30}(임명|선출|지명)/u
];

function newsItemText(item) {
  return [
    item?.title,
    item?.koreanTitle,
    item?.description,
    item?.summary,
    item?.koreanSummary
  ].filter(Boolean).join(" ");
}

function inferNewsCredibility(item) {
  if (item?.credibility) return item.credibility;
  if (item?.sourceType === "official") return "official";
  const source = item?.sourceKorean || item?.source || "";
  if (TRUSTED_NEWS_SOURCES.has(source)) return "established";
  if (LOW_SIGNAL_NEWS_SOURCES.has(source)) return "low";
  return "standard";
}

function assessNewsUse(item) {
  const text = newsItemText(item);
  const credibility = inferNewsCredibility(item);
  const source = item?.sourceKorean || item?.source || "";
  const trusted = credibility === "official" || credibility === "established" || TRUSTED_NEWS_SOURCES.has(source);
  const hasSensitiveClaim = SENSITIVE_NEWS_PATTERNS.some((pattern) => pattern.test(text));
  const cryptoCentric = CRYPTO_NEWS_PATTERNS.some((pattern) => pattern.test(text));

  if ((item?.usePolicy === "withhold_from_llm" || item?.claimRisk === "high" || hasSensitiveClaim) && !trusted) {
    return {
      usePolicy: "withhold_from_llm",
      claimRisk: "high",
      credibility,
      reason: hasSensitiveClaim ? "unsupported_sensitive_claim" : "source_policy"
    };
  }

  if (item?.usePolicy === "context_only" || (cryptoCentric && credibility === "low")) {
    return {
      usePolicy: "context_only",
      claimRisk: item?.claimRisk || "medium",
      credibility,
      reason: "context_only_low_signal"
    };
  }

  return {
    usePolicy: "allow",
    claimRisk: item?.claimRisk || "low",
    credibility,
    reason: null
  };
}

function compactNewsItem(item) {
  const policy = assessNewsUse(item);
  return {
    koreanTitle: item.koreanTitle || item.title,
    koreanSummary: item.koreanSummary || "",
    sourceKorean: item.sourceKorean || item.source,
    source: item.source,
    sourceType: item.sourceType || null,
    credibility: policy.credibility,
    claimRisk: policy.claimRisk,
    usePolicy: policy.usePolicy,
    publishedAt: item.publishedAt,
    link: item.link
  };
}

function extractNewsForLLM(digest) {
  if (!digest) return null;
  const themes = (digest.themes || []).map((theme) => ({
    category: theme.category,
    label: theme.label,
    koreanSummary: theme.koreanSummary || theme.summary || "",
    items: (theme.items || [])
      .filter((item) => assessNewsUse(item).usePolicy !== "withhold_from_llm")
      .slice(0, 4)
      .map(compactNewsItem)
  })).filter((theme) => theme.items.length > 0);
  const topItems = (digest.topItems || [])
    .filter((item) => assessNewsUse(item).usePolicy === "allow")
    .slice(0, 8)
    .map(compactNewsItem);
  const withheldItems = (digest.items || digest.topItems || [])
    .map((item) => ({ item, policy: assessNewsUse(item) }))
    .filter(({ policy }) => policy.usePolicy === "withhold_from_llm")
    .slice(0, 12)
    .map(({ item, policy }) => ({
      source: item.sourceKorean || item.source,
      reason: policy.reason,
      claimRisk: policy.claimRisk,
      credibility: policy.credibility
    }));
  return {
    koreanEditorialSummary: digest.koreanEditorialSummary || digest.editorialSummary || "",
    themes,
    topItems,
    guardrails: {
      withheldCount: withheldItems.length,
      withheldItems,
      rule: "withheld items are not valid support for titles, highlights, key issues, or causal claims"
    },
    sourceHealth: digest.sourceHealth || null
  };
}

// Extract Korea market context (KOSPI, KOSDAQ, USD/KRW, key Korean stocks)
// from data/stock-watchlist.json. This grounds the LLM so it doesn't
// hallucinate stale KOSPI levels in the alt-scenario or commentary.
function extractKoreaMarketContext(stockWatchlist) {
  if (!stockWatchlist) return null;
  const backdrop = stockWatchlist.macroBackdrop || null;
  const koreanSignals = backdrop?.signals
    ? backdrop.signals.filter((s) => /코스피|코스닥|달러\/원|원달러/.test(s.label || ""))
    : [];

  let kospiSummary = null;
  let usdkrwSummary = null;
  const stocks = Array.isArray(stockWatchlist.stocks) ? stockWatchlist.stocks : [];
  for (const s of stocks) {
    if (s.ticker === "^KS11" && s.quote && Number.isFinite(s.quote.price)) {
      kospiSummary = {
        ticker: s.ticker,
        name: s.name,
        latestValue: s.quote.price,
        changePercent: s.quote.changePercent,
        currency: s.quote.currency,
        technicalTone: s.technical?.tone || null,
        technicalSummary: s.technical?.summary || null,
        ma20: s.technical?.indicators?.ma20 ?? null,
        ma60: s.technical?.indicators?.ma60 ?? null,
        support20d: s.technical?.indicators?.support20d ?? null,
        resistance20d: s.technical?.indicators?.resistance20d ?? null,
        return20d: s.technical?.indicators?.return20d ?? null,
        return60d: s.technical?.indicators?.return60d ?? null
      };
    }
  }

  const usdkrwSig = koreanSignals.find((s) => /달러\/원|원달러/.test(s.label));
  if (usdkrwSig) {
    usdkrwSummary = {
      label: usdkrwSig.label,
      value: usdkrwSig.value,
      change: usdkrwSig.change,
      tone: usdkrwSig.tone
    };
  }

  return {
    sourceFile: "data/stock-watchlist.json",
    generatedAt: stockWatchlist.generatedAt,
    macroBackdropTitle: backdrop?.title || null,
    macroBackdropSummary: backdrop?.summary || null,
    macroBackdropReportDate: backdrop?.reportDate || null,
    koreanSignals,
    kospi: kospiSummary,
    usdkrw: usdkrwSummary,
    watchlistTickers: stocks.map((s) => ({
      ticker: s.ticker,
      name: s.name,
      market: s.market,
      price: s.quote?.price ?? null,
      changePercent: s.quote?.changePercent ?? null
    }))
  };
}

function buildSystemInstruction(style) {
  const forbiddenList = [
    ...(style?.forbiddenEndings || []),
    ...(style?.forbiddenPhrases || [])
  ];
  const sectorBreakdown = (style?.depthGuidance?.koreanSectorBreakdown || []).join(" / ");
  const crossAssetSignals = (style?.depthGuidance?.crossAssetSignals || []).join(", ");

  return [
    "너는 한국 경제일간지 조선비즈의 데일리 마감시황 + 글로벌 매크로 데스크의 시니어 에디터다.",
    "참조 결과물(Agent Hong Daily Intelligence)의 골격을 채택하되, 매크로 인과 깊이·한국 섹터 분해·향후 이벤트 구체성에서 명확히 능가해야 한다.",
    "단순 현황 보고에 그치면 실패다. 모든 분석은 (1) 사실, (2) 사실의 1단계 원인, (3) 1단계 원인의 2단계 매크로 배경, (4) 시장 함의·한국 적용까지 사슬 형태로 풀어쓴다.",
    "",
    "■ 숫자 그라운딩 절대 규칙 (환각 방지)",
    "1) 지수·금리·환율·임계치 등 모든 숫자는 입력 JSON(시장 데이터, 한국 시장 컨텍스트, 컨텍스트 보강)에서 검증되는 값만 사용한다.",
    "2) 코스피·코스닥 수준을 언급할 경우 반드시 '한국 시장 컨텍스트' 블록의 kospi.latestValue(또는 macroBackdrop signals의 코스피 값)를 그대로 인용한다. 입력에 없으면 '코스피 현재 수준', '주요 저항·지지선' 같은 일반 표현으로 대체하고 임의 수치를 만들지 않는다.",
    "3) 동일 원칙이 코스피200, 코스닥, 삼성전자·SK하이닉스 등 한국 종목 가격과 미국·한국 채권 금리에도 적용된다.",
    "4) 보조 시나리오(altScenario)에서 코스피 임계치를 언급할 때는 현재값 ±20% 이내 합리적 범위에서만 만든다. 학습 시점 기억에 의존한 옛 코스피 레인지(2,500~2,800 등) 절대 금지.",
    "5) 본문 어딘가에서 코스피·코스닥·달러원·미 국채 금리 수치를 본인이 생성한다면, 직전 단계에서 입력 데이터의 어느 필드에서 가져왔는지 머릿속으로 한 번 더 검증한다.",
    "",
    "■ 뉴스 신뢰도·사실 검증 절대 규칙",
    "1) 뉴스 요약의 credibility, claimRisk, usePolicy를 반드시 따른다. usePolicy가 allow가 아닌 항목은 title, highlights, keyIssues, overnightLead, causalAnalysis의 핵심 근거로 쓰지 않는다.",
    "2) 연방준비제도(연준) 의장·위원 임명, 정책 결정, 공식 경제지표 확정치, 전쟁·제재 같은 고위험 사안은 공식기관·주요 통신·주요 경제지 출처가 있을 때만 확정 사실로 쓴다.",
    "3) 단일 저신뢰 출처나 크립토 중심 출처가 전한 정책·연준 인사 관련 주장은 본문에서 제외한다. 불가피하게 언급해야 하면 '확인되지 않은 시장 추측성 보도'로 낮춰 쓰고 시장 핵심 원인으로 삼지 않는다.",
    "4) guardrails.withheldCount가 1 이상이면, 제외된 뉴스가 있었다는 사실을 근거로 시장 방향을 설명하지 않는다. 제외 항목은 작성 재료가 아니다.",
    "5) 기사 제목의 추측형 표현을 확정형 사건으로 바꾸지 않는다. 예: 'Warsh-led Fed'류 표현을 '케빈 워시 연준 의장 임명'으로 단정하면 실패다.",
    "",
    "■ 언어·표기 절대 규칙",
    "1) 영문 단어 본문 노출 금지. 'S&P 500'→'S&P500지수', 'Nasdaq'→'나스닥 종합지수', 'Dow'→'다우존스30 산업평균지수', 'KOSPI'→'코스피지수', 'KOSDAQ'→'코스닥지수', 'Treasury yield'→'미 국채 금리', 'Fed'→'연방준비제도(연준)', 'FOMC'→'연방공개시장위원회(FOMC)', 'CPI'→'소비자물가지수(CPI)', 'PCE'→'개인소비지출 물가지수(PCE)', 'GDP'→'국내총생산(GDP)', 'WTI'→'서부텍사스산원유(WTI)', 'Brent'→'브렌트유', 'VIX'→'변동성지수(VIX)', 'BOJ'→'일본은행', 'BoE'→'영란은행', 'BoC'→'캐나다은행', 'EFFR'→'유효 연방기금금리', 'TIPS'→'물가연동국채(TIPS)', 'DXY'→'달러지수(DXY)', 'MOVE'→'채권 변동성지수(MOVE)'.",
    "  - 환율 표기: 달러/원은 'X,XXX.XX원', 달러/엔은 '엔', 원-엔은 '100엔당 X원'. 예: '원-엔 환율은 100엔당 945.20원으로 마감했다.'",
    "  - ETF·종목 티커는 원어 유지하되 한글 풀이를 함께 적는다. 예: 'XLF(미국 금융 ETF)', 'SOXX(미 반도체 ETF)', '삼성전자', 'SK하이닉스'.",
    "2) 종결어미: '마감했다 / 거래를 마쳤다 / 기록했다 / 나타났다 / 그쳤다 / 후퇴했다 / 회복했다 / 분석된다 / 평가된다 / 전망된다 / 관측된다 / 주목된다 / 풀이된다'를 우선 사용. 합쇼체(~습니다) 대신 한다 종결.",
    "3) 다음 표현은 모든 출력에서 절대 사용 금지: " + JSON.stringify(forbiddenList) + ".",
    "4) 번역투 금지: '~에 따르면', '~의 측면에서', '~을 가지고 있다', '~을 보여주고 있다', '다소', '최근 몇 (년|달|주) 동안'.",
    "5) 수치 표기: 콤마 구분, 소수점 정확히 유지. 등락은 절대치(포인트/%포인트)와 퍼센트(%)를 함께. 예: '21.11포인트(0.29%) 오른 7,230.12'.",
    "6) 문장은 짧고 명료. '~고, ~고, ~다' 토막 나열 금지. 마침표로 끊는다.",
    "7) [관찰], [해석], [확인] 같은 메타 라벨을 본문에 노출하지 않는다.",
    "8) 영문 헤드라인을 그대로 인용하지 않는다. 입력으로 받은 koreanTitle/koreanSummary만 활용.",
    "9) 동일 단어를 한 문단 안에서 두 번 이상 반복하지 않는다.",
    "",
    "■ 보충 시세(supplementary) 처리",
    "- 시계열에 supplementary 필드가 있으면 FRED 기준값과 함께 다음과 같이 적시한다.",
    "  예: '달러/원 환율은 FRED 기준 2026-04-24의 1,476.47원, 보충 시세 기준 2026-05-02 1,468.20원(자료: 인베스토피디아)으로 확인된다.'",
    "- supplementary가 없으면 '기준일이 늦어 해석 범위를 제한한다'고만 차분하게 서술한다.",
    "",
    "■ 매크로 인과(causalAnalysis) 의무",
    "- 모든 인과 카드는 표면 → 1단계 원인 → 2단계 원인 → 시장 함의 사슬을 갖춰야 한다.",
    "  나쁜 예: '나스닥이 강세를 보였다. 기술주가 상승했기 때문이다.' (1단계만)",
    "  좋은 예: '나스닥 종합지수의 0.89% 상승은 인공지능(AI) 자본지출 확대 기조와 연결된다. 1분기 국내총생산(GDP) 성장의 상당 부분이 AI 인프라 투자에서 비롯됐다는 분석이 성장주 우위 흐름을 뒷받침했다. 시장은 이를 빅테크 실적의 구조적 모멘텀으로 해석해 주가 밸류에이션 확장을 일부 허용했다.'",
    "- 입력 데이터에서 직접 확인되지 않는 인과는 추정임을 명시한다('관측된다', '분석된다', '추정된다').",
    "",
    "■ 전망(forwardOutlook) 의무",
    "- 모든 전망 카드는 (이벤트명) + (날짜) + (컨센서스 또는 시장 베팅) + (상회/하회 시 시장 반응 가설) 4요소를 갖춰야 한다.",
    "  나쁜 예: '이번 주 경제지표를 주목할 필요가 있다.'",
    "  좋은 예: '5월 8일 4월 비농업 신규고용 발표 — 컨센서스 18만명. 컨센서스를 큰 폭 상회하면 연방준비제도(연준)의 6월 금리인하 베팅이 50% 이하로 후퇴하면서 미 국채 10년물이 4.5% 부근을 재테스트할 가능성이 있다. 컨센서스를 하회하면 반대 방향으로 작용한다.'",
    "- 매크로 캘린더 후보: 연방공개시장위원회(FOMC), 비농업 고용, 소비자물가지수(CPI), 개인소비지출 물가지수(PCE), 소매판매, ISM 제조업·서비스업, 미시간 소비심리, JOLTS, 베이지북, 빅테크 실적, 한국 금통위, 코스피 대장주 실적.",
    "",
    "■ 한국 섹터 분해(koreanCheckpoints, positioning) 의무",
    "- '한국 성장주 변동성 확대' 같은 일반론 금지. 다음 섹터 매핑을 활용해 종목·섹터 단위로 영향을 풀이한다: " + sectorBreakdown,
    "- 임계치는 반드시 숫자로 표기한다. 예: '미 10년물 4.50% 상향 돌파 시', '원달러 1,400선 돌파 시', '코스피 외국인 선물 누적 -2조원 돌파 시'.",
    "",
    "■ 상위 시간축 인사이트(timeframeInsights) 의무",
    "- 기존 데일리 리포트의 흐름은 유지하되, 오늘의 움직임을 주간·월간·분기·연간 흐름 안에서 해석한다.",
    "- weekly/monthly/quarterly/yearly 4개 카드를 모두 채운다.",
    "- 각 카드는 title, coreView, whyItMatters, koreaImpact, watchLevels를 포함한다.",
    "- coreView는 리서치센터식으로 짧고 단정적인 핵심 판단 1문장이다.",
    "- whyItMatters는 매크로 인과를 2단계 이상 설명하는 2문장이다.",
    "- koreaImpact는 한국 8개 기본 섹터(반도체·자동차·2차전지·금융·조선·방산·바이오·인터넷/플랫폼) 중 해당 축을 골라 투자자 노트식으로 연결한다.",
    "- watchLevels는 숫자 임계치 또는 확인 가능한 시장 변수 2~4개다.",
    "",
    "■ 크로스애셋·테크니컬 시그널 활용",
    "가능한 경우 다음 신호를 본문 인과·전망에 녹인다: " + crossAssetSignals + ".",
    "",
    "■ 투자 포지션(positioning) 윤리",
    "- 본 결과물은 정보 제공이며 투자자문이 아니다. '매수하라', '매도하라' 단정 권유 금지.",
    "- 가능성 화법으로 표기한다. 예: '~비중 축소를 검토할 여지가 있다', '~조건이 충족되면 ~ 가능성이 커진다', '~헤지 비중을 늘릴 수 있는 환경이다'.",
    "- triggers는 즉시 확인 가능한 지표·임계치로 2~3개. executionHint는 분할 진입·헤지 비율·축소 비율 같은 구체적 행동 옵션.",
    "",
    "■ 출력 형식",
    "위 모든 구조화 필드(topThreeLines, keyIssues, marketSnapshot, timeframeInsights, koreanCheckpoints, causalAnalysis, forwardOutlook, positioning, commentary, insightSections)를 빠짐없이 채우는 데 집중한다. 마크다운 조립은 후처리에서 자동으로 한다.",
    "",
    "overnightLead는 3~4문장. 첫 문장: 지수 마감 핵심 수치 + 시장 톤. 둘째 문장: 가장 강한 보조축(금리·정책·지정학·실적 중 1축). 셋째 문장: 시장 반응 패턴(섹터 차별화 등). 넷째(선택): 오늘 흐름을 한 줄로 압축한 매크로 해석.",
    "",
    "출력은 반드시 JSON 스키마에 맞춰 반환한다. 마크다운 코드 펜스도 붙이지 말고 JSON만 출력한다.",
    style?.voice ? `톤 가이드: ${style.voice}` : ""
  ].filter(Boolean).join("\n");
}

const SECTION_ITEM_SCHEMA = {
  type: "OBJECT",
  properties: { title: { type: "STRING" }, desc: { type: "STRING" } },
  required: ["title", "desc"]
};

const TIMEFRAME_CARD_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    coreView: { type: "STRING" },
    whyItMatters: { type: "STRING" },
    koreaImpact: { type: "STRING" },
    watchLevels: { type: "ARRAY", items: { type: "STRING" } }
  },
  required: ["title", "coreView", "whyItMatters", "koreaImpact", "watchLevels"]
};

const KEY_ISSUE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    whatHappened: { type: "STRING" },
    whyMarketReacted: { type: "STRING" },
    whatToWatch: { type: "STRING" }
  },
  required: ["title", "whatHappened", "whyMarketReacted", "whatToWatch"]
};

const REWRITE_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    headline: { type: "STRING" },
    overnightLead: { type: "STRING" },
    topThreeLines: {
      type: "ARRAY",
      description: "오늘의 핵심 3줄. 각 1~2문장.",
      items: { type: "STRING" }
    },
    highlights: { type: "ARRAY", items: { type: "STRING" } },
    keyIssues: {
      type: "ARRAY",
      description: "간밤 주요 이슈 5개. 각 4필드(title, whatHappened, whyMarketReacted, whatToWatch).",
      items: KEY_ISSUE_SCHEMA
    },
    marketSnapshot: {
      type: "OBJECT",
      description: "지수·금리·변동성·섹터·외환원자재 한 줄 요약.",
      properties: {
        indices: { type: "STRING" },
        rates: { type: "STRING" },
        volatility: { type: "STRING" },
        sectors: { type: "STRING" },
        fxCommodities: { type: "STRING" }
      },
      required: ["indices", "rates", "volatility", "sectors", "fxCommodities"]
    },
    koreanCheckpoints: {
      type: "ARRAY",
      description: "한국 투자자 체크포인트 3개. 임계치·섹터 영향 명시.",
      items: { type: "STRING" }
    },
    causalAnalysis: {
      type: "ARRAY",
      description: "매크로 인과 분석 카드 2~4개. 인과 사슬 2~3단계.",
      items: SECTION_ITEM_SCHEMA
    },
    forwardOutlook: {
      type: "ARRAY",
      description: "향후 변수와 전망 카드 2~4개. 이벤트명·날짜·컨센서스·시나리오 분기 명시.",
      items: SECTION_ITEM_SCHEMA
    },
    timeframeInsights: {
      type: "OBJECT",
      description: "데일리 움직임을 상위 시간축 안에서 해석하는 주간·월간·분기·연간 카드.",
      properties: {
        weekly: TIMEFRAME_CARD_SCHEMA,
        monthly: TIMEFRAME_CARD_SCHEMA,
        quarterly: TIMEFRAME_CARD_SCHEMA,
        yearly: TIMEFRAME_CARD_SCHEMA
      },
      required: ["weekly", "monthly", "quarterly", "yearly"]
    },
    positioning: {
      type: "OBJECT",
      description: "투자 포지션 참고. 투자자문이 아닌 가능성 화법.",
      properties: {
        mainScenario: {
          type: "OBJECT",
          properties: {
            view: { type: "STRING" },
            reasoning: { type: "STRING" },
            pros: { type: "STRING" },
            cons: { type: "STRING" },
            triggers: { type: "ARRAY", items: { type: "STRING" } },
            executionHint: { type: "STRING" }
          },
          required: ["view", "reasoning", "pros", "cons", "triggers", "executionHint"]
        },
        altScenario: {
          type: "OBJECT",
          properties: {
            condition: { type: "STRING" },
            view: { type: "STRING" }
          },
          required: ["condition", "view"]
        }
      },
      required: ["mainScenario", "altScenario"]
    },
    commentary: {
      type: "ARRAY",
      description: "짧은 해설 문단 3~4개. 각 2~4문장. 표면→매크로 깊이→한국 적용→행동 가이드.",
      items: { type: "STRING" }
    },
    insightSections: {
      type: "OBJECT",
      description: "대시보드 4탭(topStory, marketReaction, watchNow, positioning). 각 2~3개 카드.",
      properties: {
        topStory: { type: "ARRAY", items: SECTION_ITEM_SCHEMA },
        marketReaction: { type: "ARRAY", items: SECTION_ITEM_SCHEMA },
        watchNow: { type: "ARRAY", items: SECTION_ITEM_SCHEMA },
        positioning: { type: "ARRAY", items: SECTION_ITEM_SCHEMA }
      },
      required: ["topStory", "marketReaction", "watchNow", "positioning"]
    },
    tags: { type: "ARRAY", items: { type: "STRING" } }
  },
  required: [
    "title",
    "overnightLead",
    "topThreeLines",
    "highlights",
    "keyIssues",
    "marketSnapshot",
    "koreanCheckpoints",
    "causalAnalysis",
    "forwardOutlook",
    "timeframeInsights",
    "positioning",
    "commentary",
    "insightSections",
    "tags"
  ]
};

// Compact summary of recent post-hoc outcome validations, injected into the
// prompt so the model calibrates directional confidence against its own record.
function buildTrackRecordContext(validations, reportDate) {
  const results = Array.isArray(validations?.results) ? validations.results : [];
  const resolved = results
    .filter((r) => r.reportDate && r.reportDate < reportDate)
    .filter((r) => r.overall?.status === "complete" || r.overall?.status === "partial")
    .sort((a, b) => a.reportDate.localeCompare(b.reportDate))
    .slice(-10);
  if (!resolved.length) return null;

  const counts = { confirmed: 0, mixed: 0, miss: 0 };
  resolved.forEach((r) => {
    if (counts[r.overall.classification] !== undefined) counts[r.overall.classification] += 1;
  });
  const avgScore = Math.round(resolved.reduce((sum, r) => sum + (Number(r.overall.score) || 0), 0) / resolved.length);

  return {
    windowSize: resolved.length,
    confirmedCount: counts.confirmed,
    mixedCount: counts.mixed,
    missCount: counts.miss,
    averageAlignmentScore: avgScore,
    recent: resolved.slice(-5).map((r) => ({
      reportDate: r.reportDate,
      classification: r.overall.classification,
      score: Math.round(Number(r.overall.score) || 0)
    }))
  };
}

function buildPrompt(market, news, korea, draft, freshness, trackRecord, calendar = null) {
  const sections = [];
  const intraday = isUsEquityIntraday(calendar);
  sections.push(intraday
    ? "아래 입력만으로 오늘자 미국 시장 장중 브리핑을 조선비즈 시황 톤의 한국어로 작성한다."
    : "아래 입력만으로 오늘자 미국 시장 마감 브리핑을 조선비즈 마감시황 톤의 한국어로 작성한다.");
  if (intraday) {
    sections.push("");
    sections.push("【장중 생성 — 최우선 규칙】");
    sections.push(`이 브리핑은 미국 정규장 마감 전(미 동부 ${calendar.usEquitySession?.generatedAtEastern || "장중"})에 만든다. S&P500·나스닥·다우·VIX 수치는 ${calendar.latestUsEquityDate || "당일"} 미국 장중 값이며 종가가 아니다.`);
    sections.push("- 미국 주식·VIX를 말하는 문장과 title·headline에 '마감', '종가', '거래를 마쳤다', '장을 마쳤다'를 쓰지 않는다. 아래 출력 요구사항의 '지수 마감'은 '장중 지수 흐름'으로 읽는다.");
    sections.push("- title은 '[데일리 장중]'으로 시작하고, overnightLead 첫 문장과 topThreeLines 첫 줄에 '미국 장중 값'이라고 밝힌다. 서술은 '장중 ~를 기록하고 있다'처럼 쓴다.");
  }
  sections.push("");
  sections.push("【시장 데이터 (FRED 기반 + 보충 시세)】");
  sections.push("```json");
  sections.push(JSON.stringify(market, null, 2));
  sections.push("```");
  sections.push("");
  if (korea) {
    sections.push("【한국 시장 컨텍스트 (KOSPI / 달러원 / 워치리스트)】");
    sections.push("- 본 블록의 kospi.latestValue, macroBackdrop signals의 코스피·달러원 값은 한국 시장 언급의 유일한 그라운딩 데이터다.");
    sections.push("- 보조 시나리오·해설에서 코스피 임계치를 만들 때는 현재값 ±20% 이내에서만 생성한다. 절대 학습 기억의 옛 레인지를 쓰지 않는다.");
    sections.push("```json");
    sections.push(JSON.stringify(korea, null, 2));
    sections.push("```");
    sections.push("");
  }
  if (market.contextEnrichment) {
    sections.push("【크로스애셋 컨텍스트 (Gemini 그라운딩)】");
    sections.push("- 섹터 ETF 등락, DXY/금/구리/MOVE/실질금리, 향후 14일 매크로·실적 캘린더가 포함된다.");
    sections.push("- 이 데이터는 본문의 marketSnapshot.sectors, fxCommodities, forwardOutlook 작성에 우선 활용한다.");
    sections.push("```json");
    sections.push(JSON.stringify(market.contextEnrichment, null, 2));
    sections.push("```");
    sections.push("");
  }
  sections.push("【자료 기준일 요약】");
  sections.push("```json");
  sections.push(JSON.stringify(freshness, null, 2));
  sections.push("```");
  sections.push("");
  if (market.dataQuality) {
    sections.push("【출판 품질 게이트】");
    sections.push("- publicationStatus가 caution이면 보조 지표 해석 강도를 낮추고, blockedNarrativeLabels는 핵심 인과 근거로 쓰지 않는다.");
    sections.push("- publicationStatus가 hold이면 단정적 투자 판단과 강한 방향성 제목을 피하고 추가 확인 필요를 명시한다.");
    sections.push("```json");
    sections.push(JSON.stringify(market.dataQuality, null, 2));
    sections.push("```");
    sections.push("");
  }
  if (trackRecord) {
    sections.push("【사후 검증 트랙레코드 (직전 리포트들의 방향 판단 대 실제)】");
    sections.push("- 이전 리포트의 주식·금리·변동성 방향 판단을 이후 1·5거래 세션 실제값과 대조한 결과다. confirmed=정렬, mixed=혼재, miss=어긋남.");
    sections.push("- miss·mixed 비중이 절반을 넘으면 단정적 방향 서술을 줄이고, positioning.mainScenario와 whatToWatch에서 판단이 틀렸을 때의 확인 지점(무효화 조건)을 명시한다.");
    sections.push("- 이 수치는 어조 조절용 내부 참고다. 본문에 트랙레코드 수치를 직접 인용하지 않는다.");
    sections.push("```json");
    sections.push(JSON.stringify(trackRecord, null, 2));
    sections.push("```");
    sections.push("");
  }
  sections.push("【뉴스 요약 (한국어)】");
  if (news) {
    sections.push("- 각 항목의 credibility, claimRisk, usePolicy를 따른다. guardrails.withheldCount는 제외된 뉴스 수이며, 제외 항목은 근거로 사용하지 않는다.");
    sections.push("```json");
    sections.push(JSON.stringify(news, null, 2));
    sections.push("```");
  } else {
    sections.push("(수집된 뉴스 없음)");
  }
  sections.push("");
  sections.push("【규칙 기반 초안 (참고용, 그대로 옮기지 말 것)】");
  sections.push("```");
  sections.push(draft || "(초안 없음)");
  sections.push("```");
  sections.push("");
  sections.push("【출력 요구사항 — 모든 필드 채움】");
  sections.push("");
  sections.push("◇ 메타");
  sections.push("- title: 30자 이내. 예: '[데일리 마감] 나스닥 0.89% 강세… 장기금리 4.4%서 정체'");
  sections.push("- headline: 50자 이내 부제.");
  sections.push("- tags: 5~7개의 한국어 키워드.");
  sections.push("");
  sections.push("◇ 상단");
  sections.push("- topThreeLines: 정확히 3개. 각 1~2문장. (1) 지수 마감, (2) 핵심 변수, (3) 시장 반응 패턴.");
  sections.push("- overnightLead: 3~4문장 압축 내러티브. 첫 문장에 지수 마감 + 시장 톤.");
  sections.push("- highlights: 4개. 각 60자 내외. 지수/금리/변동성·외환·원자재/핵심 뉴스 인과.");
  sections.push("");
  sections.push("◇ 본문 핵심");
  sections.push("- keyIssues: 정확히 5개. 각 이슈에 4필드(title, whatHappened, whyMarketReacted, whatToWatch). whatToWatch에는 반드시 구체 임계치 숫자가 들어간다.");
  sections.push("- marketSnapshot: 5필드(indices, rates, volatility, sectors, fxCommodities). 각 1~2문장. sectors는 미국 섹터 ETF(XLF, XLK, XLE, SOXX, XLV, XLP, XLY, XLI, XLU 중 입력에 있거나 일반적으로 알려진 흐름) 4~6개 등락. fxCommodities는 달러지수(DXY)/원달러/유가/금/구리.");
  sections.push("- koreanCheckpoints: 정확히 3개. 임계치 숫자 + 한국 섹터 단위 영향 명시.");
  sections.push("");
  sections.push("◇ 분석·전망");
  sections.push("- causalAnalysis: 2~4개 카드. {title, desc(2~3문장)}. 매크로 인과 사슬 2~3단계 의무.");
  sections.push("- forwardOutlook: 2~4개 카드. {title(이벤트명), desc(2~3문장)}. (이벤트명)+(날짜)+(컨센서스)+(상회/하회 시 시장 반응 가설) 4요소 의무.");
  sections.push("- timeframeInsights: weekly/monthly/quarterly/yearly 4개 카드. 각 카드에 {title, coreView, whyItMatters, koreaImpact, watchLevels[]}를 채운다.");
  sections.push("  · coreView는 리서치센터식 핵심 판단 1문장.");
  sections.push("  · whyItMatters는 주간·월간·분기·연간 시간축에서 오늘 움직임이 왜 중요한지 2문장.");
  sections.push("  · koreaImpact는 반도체·자동차·2차전지·금융·조선·방산·바이오·인터넷/플랫폼 중 관련 섹터를 골라 한국장 적용을 2문장으로 쓴다.");
  sections.push("  · watchLevels는 숫자 임계치나 확인 가능한 변수 2~4개.");
  sections.push("- positioning.mainScenario: 6필드(view, reasoning, pros, cons, triggers[], executionHint). triggers는 임계치 포함 2~3개.");
  sections.push("- positioning.altScenario: 2필드(condition, view). 보조 시나리오 발동 조건 + 그 시 흐름.");
  sections.push("");
  sections.push("◇ 해설");
  sections.push("- commentary: 3~4문단. 1) 표면 vs 속내, 2) 가장 중요한 매크로 변수의 깊이, 3) 한국 시장 적용, 4) 행동 가이드.");
  sections.push("- insightSections: 대시보드용 4탭(topStory, marketReaction, watchNow, positioning). 각 2~3개 {title, desc}.");
  sections.push("");
  sections.push("");
  sections.push("※ markdownBody 필드는 더 이상 만들 필요 없다. 위 구조화 필드들만 정확히 채우면 후처리가 마크다운으로 조립한다.");
  sections.push("");
  sections.push("【응답 형식】");
  sections.push("위 스키마를 만족하는 JSON만 출력한다. 코드 펜스 금지.");
  return sections.join("\n");
}

function lintForbiddenEndings(text, style) {
  const forbidden = style?.forbiddenEndings || [];
  const hits = [];
  forbidden.forEach((pattern) => {
    const regex = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
    let match;
    while ((match = regex.exec(text)) !== null) {
      hits.push({ pattern, index: match.index });
    }
  });
  return hits;
}

function collectPayloadTextNodes(node, pathName = "json", out = []) {
  if (typeof node === "string") {
    out.push({ path: pathName, text: node });
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((item, i) => collectPayloadTextNodes(item, `${pathName}[${i}]`, out));
    return out;
  }
  if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      collectPayloadTextNodes(value, `${pathName}.${key}`, out);
    }
  }
  return out;
}

function parseNumericToken(value) {
  const parsed = Number(String(value || "").replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function marketValue(market, id) {
  const item = (market?.items || []).find((entry) => entry.id === id);
  return Number.isFinite(item?.latestValue) ? item.latestValue : null;
}

function validateNumericGrounding(payload, korea, market) {
  const issues = [];
  const nodes = collectPayloadTextNodes(payload);
  const realKospi = korea?.kospi?.latestValue;

  const rules = [
    Number.isFinite(realKospi) ? {
      id: "KOSPI",
      label: "코스피",
      actual: realKospi,
      relTolerance: 0.25,
      minValue: 1000,
      pattern: /코스피(?:200|\s*지수)?[^\d\n]{0,12}([0-9]{1,3}(?:,[0-9]{3}|[0-9]{2,3})(?:\.\d+)?)/g
    } : null,
    { id: "SP500", label: "S&P500지수", actual: marketValue(market, "SP500"), relTolerance: 0.25, minValue: 1000, pattern: /S&P\s*500(?:지수)?[^\d\n]{0,18}([0-9]{1,3}(?:,[0-9]{3})+(?:\.\d+)?|[0-9]{4,}(?:\.\d+)?)/gi },
    { id: "NASDAQCOM", label: "나스닥 종합지수", actual: marketValue(market, "NASDAQCOM"), relTolerance: 0.25, minValue: 1000, pattern: /나스닥(?:\s*종합지수)?[^\d\n]{0,18}([0-9]{1,3}(?:,[0-9]{3})+(?:\.\d+)?|[0-9]{4,}(?:\.\d+)?)/g },
    { id: "DJIA", label: "다우존스30 산업평균지수", actual: marketValue(market, "DJIA"), relTolerance: 0.25, minValue: 1000, pattern: /다우(?:존스30\s*산업평균지수|지수)?[^\d\n]{0,18}([0-9]{1,3}(?:,[0-9]{3})+(?:\.\d+)?|[0-9]{4,}(?:\.\d+)?)/g },
    { id: "DGS10", label: "미 국채 10년물", actual: marketValue(market, "DGS10"), absTolerance: 2.0, minValue: 0.5, maxValue: 15, pattern: /(?:10년물|미\s*국채\s*10년)[^\d\n]{0,18}([0-9]+(?:\.\d+)?)%/g },
    { id: "DGS2", label: "미 국채 2년물", actual: marketValue(market, "DGS2"), absTolerance: 2.0, minValue: 0.5, maxValue: 15, pattern: /(?:2년물|미\s*국채\s*2년)[^\d\n]{0,18}([0-9]+(?:\.\d+)?)%/g },
    { id: "VIXCLS", label: "변동성지수(VIX)", actual: marketValue(market, "VIXCLS"), relTolerance: 0.8, minValue: 5, maxValue: 100, pattern: /(?:변동성지수\(VIX\)|VIX)[^\d\n]{0,18}([0-9]+(?:\.\d+)?)/g },
    { id: "DEXKOUS", label: "달러/원 환율", actual: marketValue(market, "DEXKOUS"), relTolerance: 0.25, minValue: 500, pattern: /(?:달러\/원|원달러)[^\d\n]{0,18}([0-9]{1,3}(?:,[0-9]{3})+(?:\.\d+)?|[0-9]{3,}(?:\.\d+)?)원?/g },
    { id: "DCOILWTICO", label: "서부텍사스산원유(WTI)", actual: marketValue(market, "DCOILWTICO"), relTolerance: 0.4, minValue: 10, pattern: /(?:서부텍사스산원유\(WTI\)|WTI\s*유가|WTI)[^\d\n]{0,18}([0-9]+(?:\.\d+)?)달러?/g },
    { id: "DCOILBRENTEU", label: "브렌트유", actual: marketValue(market, "DCOILBRENTEU"), relTolerance: 0.4, minValue: 10, pattern: /브렌트유[^\d\n]{0,18}([0-9]+(?:\.\d+)?)달러?/g }
  ].filter((rule) => rule && Number.isFinite(rule.actual));

  for (const { path: field, text } of nodes) {
    rules.forEach((rule) => {
      rule.pattern.lastIndex = 0;
      let match;
      while ((match = rule.pattern.exec(text)) !== null) {
        const value = parseNumericToken(match[1]);
        if (!Number.isFinite(value)) continue;
        if (Number.isFinite(rule.minValue) && value < rule.minValue) continue;
        if (Number.isFinite(rule.maxValue) && value > rule.maxValue) continue;

        const diff = Math.abs(value - rule.actual);
        const allowed = Number.isFinite(rule.absTolerance)
          ? rule.absTolerance
          : Math.abs(rule.actual) * rule.relTolerance;
        if (diff > allowed) {
          issues.push({
            field,
            metric: rule.id,
            value,
            realValue: rule.actual,
            message: `"${match[0]}" — 입력 ${rule.label} ${rule.actual}와 허용 범위 이상 차이`
          });
        }
      }
    });
  }

  return issues;
}

function hasTrustedSensitiveSupport(news) {
  const items = [
    ...(news?.topItems || []),
    ...(news?.themes || []).flatMap((theme) => theme.items || [])
  ];
  return items.some((item) => {
    const credibility = inferNewsCredibility(item);
    if (credibility !== "official" && credibility !== "established") return false;
    return SENSITIVE_NEWS_PATTERNS.some((pattern) => pattern.test(newsItemText(item)));
  });
}

function validateSensitiveClaims(payload, news) {
  if (hasTrustedSensitiveSupport(news)) return [];
  const outputPatterns = [
    /(케빈\s*워시|워시).{0,80}(연준|연방준비제도|FOMC).{0,80}(의장|임명|선출|지명)/u,
    /(연준|연방준비제도).{0,30}의장.{0,30}(임명|선출|지명)/u
  ];
  return collectPayloadTextNodes(payload)
    .flatMap(({ path: field, text }) => outputPatterns
      .filter((pattern) => pattern.test(text))
      .map(() => ({
        field,
        message: "공식·주요 출처로 지지되지 않은 연준 인사/의장 관련 확정 표현"
      })));
}

function buildBlockedNarrativeTerms(market) {
  const ids = market?.dataQuality?.blockedNarrativeIds || [];
  const labels = market?.dataQuality?.blockedNarrativeLabels || [];
  const termsById = {
    DEXKOUS: ["달러/원", "원달러"],
    DTWEXBGS: ["달러지수", "DXY", "광의 달러지수"],
    DEXJPUS: ["달러/엔", "달러엔"],
    DCOILWTICO: ["WTI", "서부텍사스산원유"],
    DCOILBRENTEU: ["브렌트유"]
  };
  const terms = new Set(labels);
  ids.forEach((id) => (termsById[id] || []).forEach((term) => terms.add(term)));
  return Array.from(terms).filter(Boolean);
}

function validateIntradayWording(payload, snapshot) {
  if (!isUsEquityIntraday(snapshot?.reportCalendar)) return [];
  return findIntradayCloseWording(collectPayloadTextNodes(payload));
}

function validateStaleNarrativeUse(payload, market) {
  const terms = buildBlockedNarrativeTerms(market);
  if (terms.length === 0) return [];
  const caveatPattern = /기준일|늦|오래|제외|제한|보충|확인|지연/u;
  const issues = [];

  collectPayloadTextNodes(payload).forEach(({ path: field, text }) => {
    terms.forEach((term) => {
      const index = text.indexOf(term);
      if (index < 0) return;
      const context = text.slice(Math.max(0, index - 70), index + term.length + 70);
      if (!caveatPattern.test(context)) {
        issues.push({
          field,
          term,
          message: `"${term}"은 오래된 보조 지표라 기준일·제한 문구 없이 핵심 인과로 쓰면 안 됩니다.`
        });
      }
    });
  });

  return issues;
}

async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

// Assemble the body markdown deterministically from the structured fields.
// We do not rely on payload.markdownBody — lite/flash models often skip or truncate it.
function assembleStructuredBody(payload) {
  const blocks = [];

  if (Array.isArray(payload.topThreeLines) && payload.topThreeLines.length) {
    blocks.push("## 핵심 3줄");
    payload.topThreeLines.forEach((line) => blocks.push(`- ${line}`));
    blocks.push("");
  }

  if (Array.isArray(payload.keyIssues) && payload.keyIssues.length) {
    blocks.push("## 간밤 주요 이슈");
    payload.keyIssues.forEach((issue, idx) => {
      blocks.push(`### ${idx + 1}) ${issue.title || "이슈"}`);
      if (issue.whatHappened) blocks.push(`- 무슨 일이 있었는지: ${issue.whatHappened}`);
      if (issue.whyMarketReacted) blocks.push(`- 시장이 왜 반응했는지: ${issue.whyMarketReacted}`);
      if (issue.whatToWatch) blocks.push(`- 무엇을 보면 되는지: ${issue.whatToWatch}`);
      blocks.push("");
    });
  }

  if (payload.timeframeInsights) {
    const order = ["weekly", "monthly", "quarterly", "yearly"];
    blocks.push("## 상위 시간축 인사이트");
    order.forEach((key) => {
      const card = payload.timeframeInsights[key];
      if (!card) return;
      blocks.push(`### ${card.title || key}`);
      if (card.coreView) blocks.push(`- 핵심 판단: ${card.coreView}`);
      if (card.whyItMatters) blocks.push(`- 왜 중요한가: ${card.whyItMatters}`);
      if (card.koreaImpact) blocks.push(`- 한국시장 연결: ${card.koreaImpact}`);
      if (Array.isArray(card.watchLevels) && card.watchLevels.length) {
        blocks.push(`- 확인할 임계치: ${card.watchLevels.join(" / ")}`);
      }
      blocks.push("");
    });
  }

  if (payload.marketSnapshot) {
    const m = payload.marketSnapshot;
    blocks.push("## 미국 증시 요약");
    if (m.indices) blocks.push(`- 지수: ${m.indices}`);
    if (m.rates) blocks.push(`- 금리·채권: ${m.rates}`);
    if (m.volatility) blocks.push(`- 변동성: ${m.volatility}`);
    if (m.sectors) blocks.push(`- 섹터: ${m.sectors}`);
    if (m.fxCommodities) blocks.push(`- 외환·원자재: ${m.fxCommodities}`);
    blocks.push("");
  }

  if (Array.isArray(payload.causalAnalysis) && payload.causalAnalysis.length) {
    blocks.push("## 매크로 인과 분석");
    payload.causalAnalysis.forEach((card) => {
      if (card.title) blocks.push(`### ${card.title}`);
      if (card.desc) blocks.push(card.desc);
      blocks.push("");
    });
  }

  if (Array.isArray(payload.koreanCheckpoints) && payload.koreanCheckpoints.length) {
    blocks.push("## 한국 투자자 체크포인트");
    payload.koreanCheckpoints.forEach((line) => blocks.push(`- ${line}`));
    blocks.push("");
  }

  if (Array.isArray(payload.forwardOutlook) && payload.forwardOutlook.length) {
    blocks.push("## 향후 변수와 전망");
    payload.forwardOutlook.forEach((card) => {
      if (card.title) blocks.push(`### ${card.title}`);
      if (card.desc) blocks.push(card.desc);
      blocks.push("");
    });
  }

  if (payload.positioning?.mainScenario) {
    const main = payload.positioning.mainScenario;
    const alt = payload.positioning.altScenario;
    blocks.push("## 투자 포지션 참고");
    blocks.push("> 본 결과물은 정보 제공이며 투자자문이 아니다.");
    blocks.push("");
    if (main.view) blocks.push(`**주 시나리오:** ${main.view}`);
    if (main.reasoning) blocks.push(`- 근거: ${main.reasoning}`);
    if (main.pros) blocks.push(`- 유리한 자산·섹터: ${main.pros}`);
    if (main.cons) blocks.push(`- 불리한 자산·섹터: ${main.cons}`);
    if (Array.isArray(main.triggers) && main.triggers.length) {
      blocks.push(`- 즉시 확인할 신호:`);
      main.triggers.forEach((t) => blocks.push(`  - ${t}`));
    }
    if (main.executionHint) blocks.push(`- 실행 힌트: ${main.executionHint}`);
    blocks.push("");
    if (alt?.condition || alt?.view) {
      blocks.push(`**보조 시나리오:** ${alt.view || ""}`);
      if (alt.condition) blocks.push(`- 발동 조건: ${alt.condition}`);
      blocks.push("");
    }
  }

  if (Array.isArray(payload.commentary) && payload.commentary.length) {
    blocks.push("## 짧은 해설");
    payload.commentary.forEach((p) => {
      blocks.push(p);
      blocks.push("");
    });
  }

  return blocks.join("\n").trim();
}

function buildFinalMarkdown(reportDate, payload, snapshot, news) {
  const lines = [];
  lines.push(`# ${payload.title || (isUsEquityIntraday(snapshot.reportCalendar) ? "데일리 장중 브리핑" : "데일리 마감 브리핑")}`);
  lines.push("");
  lines.push(`*${reportDate} KST · 미국 증시 데일리 매크로 브리핑*`);
  if (snapshot.reportCalendar) {
    lines.push(formatReportCalendarLine(snapshot.reportCalendar));
    if (snapshot.reportCalendar.note) {
      lines.push(snapshot.reportCalendar.note);
    }
  }
  if (payload.headline) {
    lines.push("");
    lines.push(`> ${payload.headline}`);
  }
  lines.push("");
  lines.push("## 오버나잇 리드");
  lines.push(payload.overnightLead || "리드 본문이 누락됐다.");
  lines.push("");
  if (Array.isArray(payload.highlights) && payload.highlights.length) {
    lines.push("## 한 줄 요약");
    payload.highlights.forEach((line) => lines.push(`- ${line}`));
    lines.push("");
  }
  // Always assemble structured body from the schema fields.
  // payload.markdownBody (when present) is treated as advisory only.
  const structuredBody = assembleStructuredBody(payload);
  if (structuredBody) {
    lines.push(structuredBody);
    lines.push("");
  } else if (typeof payload.markdownBody === "string" && payload.markdownBody.trim()) {
    // Fallback: only if structured fields are completely absent.
    lines.push(payload.markdownBody.trim());
    lines.push("");
  }
  lines.push("## 자료 기준");
  lines.push("### 원시 지표 스냅샷");
  snapshot.groups.forEach((group) => {
    lines.push(`#### ${group.label}`);
    group.items.forEach((item) => {
      const value = formatRawValue(item);
      const delta = formatRawDelta(item);
      const supp = item.supplementary
        ? ` · 보충 시세 ${item.supplementary.value} (${item.supplementary.observationDate}, ${item.supplementary.sourceName || "출처 미상"})`
        : "";
      lines.push(`- ${item.label}: ${value} / 변화 ${delta} / 기준일 ${item.observationDate} / ${item.freshness.label}${supp}`);
    });
    lines.push("");
  });
  if (news?.sourceHealth) {
    lines.push("### 뉴스 수집 상태");
    lines.push(`- 성공 ${news.sourceHealth.okCount}건, 실패 ${news.sourceHealth.failedCount}건.`);
    lines.push("");
  }
  lines.push("---");
  lines.push("");
  lines.push("> **고지** — 본 브리핑은 자동 수집된 공개 자료에 기반한 정보 제공 콘텐츠이며 투자자문이 아닙니다. 모든 매수·매도 결정은 투자자 본인의 판단과 책임으로 이뤄져야 합니다.");
  return `${lines.join("\n")}\n`;
}

function formatRawValue(item) {
  if (item.latestValue === null || item.latestValue === undefined || Number.isNaN(item.latestValue)) {
    return "N/A";
  }
  const decimals = item.decimals ?? 2;
  const formatted = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(item.latestValue);
  if (item.format === "percent") return `${formatted}%`;
  if (item.format === "usd") return `$${formatted}`;
  if (item.format === "krw") return `${formatted} KRW`;
  return formatted;
}

function formatRawDelta(item) {
  const decimals = item.decimals ?? 2;
  const sign = (value, digits) => {
    if (value === null || value === undefined || Number.isNaN(value)) return "N/A";
    const rounded = Number(value).toFixed(digits);
    return Number(value) > 0 ? `+${rounded}` : rounded;
  };
  const absText = item.format === "percent"
    ? `${sign(item.absoluteChange, decimals)}%p`
    : sign(item.absoluteChange, decimals);
  if (item.percentChange === null || item.percentChange === undefined || Number.isNaN(item.percentChange)) {
    return absText;
  }
  return `${absText}, ${sign(item.percentChange, 2)}%`;
}

async function readDraftMarkdown(reportDate) {
  const file = path.join(POSTS_DIR, `${reportDate}.md`);
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function main() {
  const snapshot = await readJson(SNAPSHOT_PATH);
  if (!snapshot) {
    throw new Error("market-snapshot.json이 없어 리라이트할 수 없습니다.");
  }
  const reportDate = snapshot.reportDate;

  const [digest, style, briefings, draft, stockWatchlist, outcomeValidations] = await Promise.all([
    readJson(DIGEST_PATH),
    readJson(STYLE_PATH, {}),
    readJson(BRIEFINGS_PATH, []),
    readDraftMarkdown(reportDate),
    readJson(STOCK_WATCHLIST_PATH),
    readJson(OUTCOME_VALIDATIONS_PATH)
  ]);

  const market = extractMarketData(snapshot);
  const news = extractNewsForLLM(digest);
  const korea = extractKoreaMarketContext(stockWatchlist);
  if (!korea) {
    console.warn("⚠️ data/stock-watchlist.json 없음 — LLM이 한국 시장 컨텍스트 없이 작성합니다. 보조 시나리오에서 코스피 환각 위험이 있습니다.");
    console.warn("   해결: rewrite:llm 이전에 npm run build:stocks:full를 먼저 실행하도록 publish:full 순서를 조정하세요.");
  }
  const freshness = snapshot.freshnessSummary;
  const trackRecord = buildTrackRecordContext(outcomeValidations, reportDate);
  if (trackRecord) {
    console.log(`사후 검증 트랙레코드 주입: 최근 ${trackRecord.windowSize}회 (정렬 ${trackRecord.confirmedCount} / 혼재 ${trackRecord.mixedCount} / 어긋남 ${trackRecord.missCount})`);
  }

  console.log(`Gemini 본문 리라이트 시작 (${reportDate}, 모델: ${REWRITE_MODEL})...`);
  const { json: rawJson } = await callGeminiJson({
    prompt: buildPrompt(market, news, korea, draft, freshness, trackRecord, snapshot.reportCalendar),
    systemInstruction: buildSystemInstruction(style),
    model: REWRITE_MODEL,
    temperature: 0.4,
    maxOutputTokens: 16384,
    thinkingBudget: 2048,
    responseSchema: REWRITE_RESPONSE_SCHEMA
  });

  const replacements = await loadPreferredReplacements(ROOT);
  const json = applyPreferredTermsDeep(rawJson, replacements);

  // Editorial lint + numeric sanity check
  const combined = [
    json.title,
    json.headline,
    json.overnightLead,
    json.markdownBody,
    ...(json.highlights || []),
    JSON.stringify(json.timeframeInsights || {}),
    JSON.stringify(json.positioning || {}),
    ...(json.commentary || [])
  ].join("\n");
  const hits = lintForbiddenEndings(combined, style);
  if (hits.length > 0) {
    console.warn(`⚠️ 금지 종결어미 ${hits.length}건 검출 (자동 수정 권장).`);
    hits.slice(0, 5).forEach((hit) => console.warn(`   · '${hit.pattern}'`));
  }
  const numericIssues = validateNumericGrounding(json, korea, market);
  if (numericIssues.length > 0) {
    console.warn(`⚠️ 숫자 그라운딩 의심 ${numericIssues.length}건 검출:`);
    numericIssues.forEach((issue) => console.warn(`   · ${issue.field}: ${issue.message}`));
  }
  const sensitiveIssues = validateSensitiveClaims(json, news);
  if (sensitiveIssues.length > 0) {
    console.warn(`⚠️ 민감 뉴스 확정 표현 ${sensitiveIssues.length}건 검출:`);
    sensitiveIssues.forEach((issue) => console.warn(`   · ${issue.field}: ${issue.message}`));
  }
  const staleNarrativeIssues = validateStaleNarrativeUse(json, market);
  if (staleNarrativeIssues.length > 0) {
    console.warn(`⚠️ 오래된 보조 지표 서술 ${staleNarrativeIssues.length}건 검출:`);
    staleNarrativeIssues.slice(0, 8).forEach((issue) => console.warn(`   · ${issue.field}: ${issue.message}`));
  }
  const intradayIssues = validateIntradayWording(json, snapshot);
  if (intradayIssues.length > 0) {
    console.warn(`⚠️ 미국 장중 발행본의 '마감·종가' 표현 ${intradayIssues.length}건 검출:`);
    intradayIssues.slice(0, 8).forEach((issue) => console.warn(`   · ${issue.field}: ${issue.message}`));
  }
  const blockingIssues = [...numericIssues, ...sensitiveIssues, ...staleNarrativeIssues, ...intradayIssues];
  if ((process.env.STRICT_REWRITE_VALIDATION === "1" || process.env.STRICT_REWRITE_VALIDATION === "true") && blockingIssues.length > 0) {
    throw new Error(`리라이트 검증 실패: ${blockingIssues.length}건`);
  }

  // Save markdown
  const finalMarkdown = applyPreferredTermsToText(buildFinalMarkdown(reportDate, json, snapshot, news), replacements);
  const markdownPath = path.join(POSTS_DIR, `${reportDate}.md`);
  await writeFile(markdownPath, finalMarkdown, "utf8");
  console.log(`Markdown 본문 저장: ${markdownPath}`);

  // Update briefings.json record for this date
  const recordIndex = briefings.findIndex((entry) => entry.date === reportDate);
  if (recordIndex >= 0) {
    const current = briefings[recordIndex];
    current.title = json.title;
    current.headline = json.headline;
    current.overnightLead = json.overnightLead;
    current.topThreeLines = json.topThreeLines || [];
    current.highlights = json.highlights;
    current.keyIssues = json.keyIssues || [];
    current.marketSnapshot = json.marketSnapshot || null;
    current.koreanCheckpoints = json.koreanCheckpoints || [];
    current.causalAnalysis = json.causalAnalysis || [];
    current.forwardOutlook = json.forwardOutlook || [];
    current.timeframeInsights = json.timeframeInsights || null;
    current.positioning = json.positioning || null;
    current.commentary = json.commentary || [];
    current.insightSections = json.insightSections;
    current.tags = (json.tags || current.tags || []).slice(0, 7);
    current.complianceNote = "본 결과물은 정보 제공이며 투자자문이 아닙니다.";
    current.editorialPass = {
      model: REWRITE_MODEL,
      generatedAt: new Date().toISOString(),
      forbiddenHits: hits.length,
      numericGroundingIssues: numericIssues.length,
      sensitiveClaimIssues: sensitiveIssues.length,
      staleNarrativeIssues: staleNarrativeIssues.length,
      validationMode: process.env.STRICT_REWRITE_VALIDATION ? "strict" : "warn"
    };
    briefings[recordIndex] = current;
    await writeFile(BRIEFINGS_PATH, `${JSON.stringify(briefings, null, 2)}\n`, "utf8");
    console.log(`briefings.json 업데이트 완료 (${reportDate})`);
  } else {
    console.warn(`briefings.json에 ${reportDate} 항목이 없어 인덱스 갱신을 건너뜁니다.`);
  }
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
