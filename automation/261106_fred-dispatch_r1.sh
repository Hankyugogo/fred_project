#!/bin/zsh
# 오늘(KST) FRED 리포트가 report-data 브랜치에 없으면 GitHub 워크플로를 직접 실행하고, 올라올 때까지 기다린다.
# GitHub 예약 실행(06:07·09:07 KST)이 몇 시간씩 밀려 아침 계기판(08:30)이 어제 리포트를 쓰는 일이 잦아 2026-11-06에 더했다.
# 직접 실행(workflow_dispatch)은 바로 돈다. 이미 게시된 날은 워크플로의 report_guard가 건너뛰므로 두 번 불러도 중복 게시되지 않는다.
# 처음에는 launchd(com.parkhankyu.fred-dispatch)가 06:10에 불렀고, 2026-11-10부터는 개인자산 계기판 실행 스크립트(06)만 부른다.
# 2026-12-01: 07:50 첫 실행은 잠에서 막 깬 때라 api.github.com 연결이 자주 실패했다(11-23~12-01 중 7일 code 2).
# 실행 요청이 실패해도 끝내지 않고 대기 시간 안에서 1분마다 다시 요청한다. 늦게 요청이 들어가면 게시(약 4분)를 볼 수 있게 요청 뒤 최소 6분은 기다린다.
# 종료 코드: 0 오늘 리포트 있음, 1 요청은 했지만 대기 시간 안에 안 올라옴, 2 대기 시간 내내 실행 요청 실패
set -u
REPO="/Users/parkhankyu/박한규작업/01_Areas/개인경제/projects/01-2605-프레드-시장브리핑"
LOGS="$REPO/logs"
mkdir -p "$LOGS"
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
today="$(TZ=Asia/Seoul date +%F)"
sent="$LOGS/fred-dispatch-${today}.sent"
wait_min="${1:-20}"

has_today() {
  git -C "$REPO" fetch -q origin report-data 2>/dev/null
  git -C "$REPO" ls-tree --name-only origin/report-data archive/ 2>/dev/null | grep -qx "archive/$today"
}

log() { echo "$(date '+%F %T') $*" >> "$LOGS/fred-dispatch.log"; }

has_today && exit 0

# 같은 날 30분 안에 이미 실행을 요청했으면 다시 요청하지 않고 기다리기만 한다(06:10 실행과 계기판 실행이 겹칠 때)
dispatched=0
if [[ -f "$sent" ]] && (( $(date +%s) - $(stat -f %m "$sent") <= 1800 )); then
  dispatched=1
fi

deadline=$(( $(date +%s) + wait_min * 60 ))
fails=0
last_err=""
while true; do
  if (( ! dispatched )); then
    if out="$(gh workflow run daily-report.yml -R Hankyugogo/fred_project 2>&1)"; then
      dispatched=1
      touch "$sent"
      [[ -n "$out" ]] && echo "$out" >> "$LOGS/fred-dispatch.log"
      log "dispatch $today$( (( fails )) && echo " (요청 ${fails}회 실패 뒤)")"
      (( deadline < $(date +%s) + 360 )) && deadline=$(( $(date +%s) + 360 ))
    else
      (( fails++ ))
      last_err="${out%%$'\n'*}"
    fi
  fi
  (( $(date +%s) + 60 > deadline )) && break
  sleep 60
  if has_today; then
    log "ready $today"
    find "$LOGS" -name 'fred-dispatch-*.sent' -mtime +14 -delete
    exit 0
  fi
done

if (( ! dispatched )); then
  log "dispatch 실패 $today (${fails}회, ${wait_min}분): $last_err"
  exit 2
fi
log "timeout $today (${wait_min}분)"
exit 1
