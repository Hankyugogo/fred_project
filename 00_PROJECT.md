---
type: project
status: maintenance
area: personal-economy
project_id: fred-market-briefing
created: 2026-05-14
updated: 2026-12-01
original_path: /Users/parkhankyu/박한규/personal-work/economy/fred-market-briefing
current_path: /Users/parkhankyu/Knowledge-OS/01_Areas/personal-economy/projects/fred-market-briefing
remote: https://github.com/Hankyugogo/fred_project
tags:
  - project
  - economy
  - fred
  - market-briefing
  - static-report
up: "[[01_Areas/개인경제/00_AREA|개인경제]]"
title: "프레드 시장브리핑"
aliases:
  - "프레드 시장브리핑"
---

# FRED Market Briefing

## Identity

Area: personal-economy  
Category: market data pipeline / daily briefing / static report  
Status: maintenance (2026-11-10 변경, 06 계기판에 자료를 대는 역할)  
Original path: `/Users/parkhankyu/박한규/personal-work/economy/fred-market-briefing`  
Current path: `/Users/parkhankyu/Knowledge-OS/01_Areas/personal-economy/projects/fred-market-briefing`

## Goal

Automatically collect U.S. economic indicators and market/news context, then publish Korean daily economy briefings and static HTML reports.

## Context

This project belongs to the `personal-economy` Area. It was moved into Knowledge-OS on 2026-05-22 after creating backup commit `220817f` (`Backup before Knowledge-OS migration`).

## Current Source Of Truth

- Project guide: `README.md`
- Package scripts: `package.json`
- Main integrated report page: `index.html`
- Options page: `settings.html`
- Latest report output: `report.html`
- Daily Markdown posts: `posts/`
- Static HTML reports: `reports/`
- Configuration: `config/`
- Scripts: `scripts/`
- Data output: `data/`
- Automation notes: `automation/README.md`

## Operational Dependencies

- `.env` may contain `FRED_API_KEY` or other secrets. Do not read, print, or move it unless explicitly requested.
- The project has a remote Git repository: `https://github.com/Hankyugogo/fred_project`.
- Git status was dirty during the 2026-05-14 folder review, then preserved in backup commit `220817f` before physical migration on 2026-05-22.
- `README.md` and `automation/README.md` used to contain hard-coded `cd /Users/parkhankyu/박한규/personal-work/economy/fred-market-briefing` examples. They were converted to repository-root instructions on 2026-05-21.
- Local scheduler entries outside this repository still need review because they may assume the old path.
- `package.json`, `.github/workflows/daily-report.yml`, and the checked scripts are mostly repo-root relative, so the main code path appears portable if launched from the repository root.
- The former untracked `경제 리포트/` folder was identical to `/Users/parkhankyu/Downloads/경제 리포트` by `diff -qr` and was removed from this repository with owner approval on 2026-05-21.

## Current Commands

- `npm run publish:full`: full production-style pipeline
- `npm run publish:full-demo`: demo pipeline
- `npm run build:stocks`: build watchlist data
- `npm run build:stocks:full`: fetch watchlist prices and rebuild watchlist analysis
- `npm run report:html`: render latest report
- `npm run check:copy`: check public editorial copy gate
- `npm run fix:copy`: apply editorial copy replacements to public outputs
- `npm run serve`: local static server on port 8080
- `npm run admin`: local admin server on port 8081 for options save and watchlist rebuild

## Do Not

- Do not move this folder again before checking Git status, scheduler paths, and runtime dependencies.
- Do not edit `.env` without explicit approval.
- Do not treat generated `data/`, `report.html`, or `reports/` as source unless the task explicitly targets output files.
- Do not overwrite editorial configuration without checking `config/editorial-style.json`.
- Do not reintroduce the nested `경제 리포트/` duplicate into this repository.

## Current Automation Direction

- 2026-11-10: 로컬 launchd `com.parkhankyu.fred-dispatch`(06:10)를 껐다. 실행 요청은 06 `scripts/261006_daily-dashboard_r1.sh`가 07:50 첫 실행 때 뒤에서 부르고 최대 20분 기다린다. 근거는 [[01_Areas/개인경제/projects/06-2606-개인자산/docs/261110_시장파이프라인-통합안_r1|시장 파이프라인 통합안 r1]]. plist는 `~/Library/LaunchAgents/disabled/`에 있다.
- 2026-12-01: 11-23~12-01 중 7일 06 계기판 로그에 `fred-dispatch code 2`가 남았다. 07:50 첫 실행 때 `gh workflow run`이 `error connecting to api.github.com`으로 한 번 실패하면 바로 끝났기 때문이다(그날 리포트는 09시대 매시 실행이 다시 요청해 게시됐다). `automation/261106_fred-dispatch_r1.sh`가 대기 시간(06은 20분) 안에서 1분마다 실행 요청을 다시 하고, 늦게 요청이 들어가면 요청 뒤 최소 6분을 기다리도록 고쳤다. 종료 코드 2는 대기 시간 내내 요청이 실패했을 때만 나온다. 다음 확인: 12-02 07:50 실행에서 `logs/fred-dispatch.log`에 `dispatch ... (요청 N회 실패 뒤)` 또는 `dispatch`와 `ready`가 남는지 본다.

- Use `settings.html` for watchlist add/edit/delete instead of direct vibe-coding changes.
- Use `npm run admin` when settings must be saved back to `config/watchlist-stocks.json` and followed by watchlist regeneration.
- Keep `npm run check:copy` green by running public outputs through `scripts/editorial-copy.mjs` before publication.

## Next Actions

- 2026-11-06 GitHub 예약 실행(06:07·09:07 KST)이 밀려 최근 2주 실제 게시가 08:07~14:40(중앙값 09:36)이었다. 아침 계기판(08:30)이 어제 리포트를 쓰지 않도록 `automation/261106_fred-dispatch_r1.sh`를 더했다. 오늘(KST) `archive/<날짜>`가 report-data에 없으면 `gh workflow run daily-report.yml`로 직접 실행하고 올라올 때까지 기다린다. 이미 게시된 날은 워크플로의 report_guard가 건너뛴다. launchd `com.parkhankyu.fred-dispatch`가 06:10에 부르고(30분 대기), [[01_Areas/개인경제/projects/06-2606-개인자산/00_PROJECT|개인자산 투자관리]] 계기판 실행 스크립트도 취합 전에 부른다(10분 대기). 11/06 첫 직접 실행은 08:34 요청, 3분 50초 만에 게시됐다. 실행 기록은 `logs/`(git 제외)
- 2026-10-27 확인: 리포트는 GitHub Actions(`.github/workflows/daily-report.yml`, 하루 두 번)에서 계속 생성되어 `report-data` 브랜치, GitHub Pages, 메일, 텔레그램으로 나간다. 이 로컬 폴더의 `main`은 2026-07-12 커밋에 머물러 있어 로컬 `posts/`·`data/`는 최신이 아니다. 최신본은 `git show origin/report-data:posts/<날짜>.md`로 읽는다. 개인경제 취합 스크립트([[01_Areas/개인경제/projects/06-2606-개인자산/00_PROJECT|개인자산 투자관리]]의 `scripts/261027_insight-hub_r1.py`)가 매일 `report-data`를 받아 한 줄 요약과 임계치를 가져간다
- Update any local scheduler entry that assumes the old directory.
- Standardize the public concept as a Korean daily macro briefing and static report system.
- Decide whether the remaining `/Users/parkhankyu/Downloads/경제 리포트` reference copy should be archived or deleted.
- Preserve `.env` without printing its contents if the whole repository is moved.

<!-- control-tower:auto:start -->

## 문서 (자동) · 65개

- [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/README|README]]

> [!note]- automation/ · 3개
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/automation/README|README]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/automation/automation-status-2026-06-07|automation-status-2026-06-07]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/automation/automation-status-2026-06-15|automation-status-2026-06-15]]

> [!note]- posts/ · 61개
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-04-23|2026-04-23]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-04-24|2026-04-24]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-04-25|2026-04-25]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-04-26|2026-04-26]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-04-27|2026-04-27]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-04-28|2026-04-28]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-02|2026-05-02]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-03|2026-05-03]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-05|2026-05-05]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-06|2026-05-06]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-19|2026-05-19]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-20|2026-05-20]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-21|2026-05-21]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-22|2026-05-22]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-23|2026-05-23]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-24|2026-05-24]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-25|2026-05-25]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-27|2026-05-27]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-28|2026-05-28]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-30|2026-05-30]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-31|2026-05-31]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-01|2026-06-01]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-02|2026-06-02]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-03|2026-06-03]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-04|2026-06-04]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-05|2026-06-05]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-07|2026-06-07]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-08|2026-06-08]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-10|2026-06-10]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-11|2026-06-11]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-12|2026-06-12]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-13|2026-06-13]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-14|2026-06-14]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-15|2026-06-15]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-16|2026-06-16]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-17|2026-06-17]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-18|2026-06-18]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-19|2026-06-19]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-20|2026-06-20]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-21|2026-06-21]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-22|2026-06-22]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-23|2026-06-23]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-24|2026-06-24]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-25|2026-06-25]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-26|2026-06-26]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-27|2026-06-27]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-28|2026-06-28]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-29|2026-06-29]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-30|2026-06-30]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-01|2026-07-01]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-02|2026-07-02]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-03|2026-07-03]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-04|2026-07-04]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-05|2026-07-05]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-06|2026-07-06]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-07|2026-07-07]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-08|2026-07-08]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-09|2026-07-09]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-10|2026-07-10]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-11|2026-07-11]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-12|2026-07-12]]

<!-- control-tower:auto:end -->
