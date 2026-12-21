# LaunchGuard — 출시 전 검문소

출시·이관 직전에 빠뜨리기 쉬운 기술·보안·정책·롤백 구멍을 점검하는 **한 페이지 체크리스트 웹앱(MVP)**.
로그인·서버·외부 요청 없이 정적 파일만으로 동작한다.

- 저장소: [`viaSSH/launch-guard`](https://github.com/viaSSH/launch-guard) (공개)
- 라이브 데모: [viassh.github.io/launch-guard](https://viassh.github.io/launch-guard/)

## 핵심 기능

- **프리셋 3개**: `앱인토스 출시` · `딸깍 앱 배포` · `DB/서버 이관` — 1클릭 전환
- **토글 2개**: `결제/광고 사용` · `외부 API 사용` — 켜면 해당 프리셋에 필수 항목 +1씩 추가
- **체크리스트**: 프리셋마다 기본 8개 + 토글 2개 = 8 / 9 / 10개. 중요도 `필수` / `권장`
- **판정 배지(상단 고정)**: 보이는 `필수` 항목이 하나라도 미체크면 `HOLD(출시 보류)`, 모두 체크되면 `GO`
  - 남은 필수 개수, 진행률(%), 진행 바, 필수/권장 카운트 표시
- **단계 구분**: `사전 준비 (D-7 ~ D-1)` / `컷오버 (D-Day)` / `안정화 · 롤백 (D+1 ~ D+7)`
- **아코디언 카드**: 카드를 누르면 `검증 기준`과 `롤백 · 대응` 힌트가 펼쳐진다
- **필터 칩**: `전체` / `필수만` / `미완료만`
- **자동 저장**: 변경 즉시 `localStorage`(`launchguard:v1`)에 저장, 첫 방문은 `앱인토스 출시` · 토글 off · 체크 없음
- **초기화**: 커스텀 확인 모달 → 확인 시 체크·토글·프리셋을 기본값으로 되돌리고 저장 상태를 지운다
- **내보내기**
  - `공유 URL 복사` — `?p=appintoss&pay=1&api=1&c=ai-01,ai-03` 형태. 링크를 열면 그 상태가 복원된다
  - `Markdown 복사` — 판정·진행률·옵션·단계별 체크 현황·롤백 메모 표 (노션·GitHub Issue/PR 붙여넣기용)
  - `.md 다운로드` — 같은 내용을 `launchguard-{preset}-YYYYMMDD.md` 파일로 저장
  - `롤백 기준표 복사` — 프리셋별 롤백 기준(신호/기준/대응) Markdown 표
- **수익화 슬롯(본문 흐름 방해 없음)**
  - 푸터 `유료 런북 PDF · 팀 템플릿` 링크 → "준비 중" 안내 모달
  - 하단 점선 박스 `광고 · 제휴 자리` (placeholder)

## 로컬에서 열기

`fetch('data/presets.json')`으로 데이터를 읽으므로 파일을 직접 여는 대신 정적 서버로 연다.

```bash
cd launchguard
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000
```

빌드 도구·설치할 패키지 없음. 외부 CDN(폰트·아이콘·스크립트) 요청 0건.

## 파일 구조

```
work/launchguard/         (저장소 viaSSH/launch-guard 루트)
  index.html              마크업(헤더·컨트롤·고정 판정 패널·필터·체크리스트·롤백표·액션·푸터·모달)
  styles.css              모바일 우선(320px~) 반응형 스타일, 600px~ 데스크톱 2단/표 레이아웃
  app.js                  상태 관리·렌더·판정 로직·Markdown/URL 생성·클립보드·모달·토스트
  data/presets.json       프리셋·단계·토글·체크리스트 항목·롤백 기준표 데이터
  assets/favicon.svg      파비콘
  README.md               이 문서
```

## 데이터 수정법 (`data/presets.json`)

모든 문구·항목·롤백 기준은 `data/presets.json` 하나에 있다. 코드를 건드리지 않고 수정할 수 있다.

```jsonc
{
  "phases": [
    { "key": "prep", "label": "사전 준비", "range": "D-7 ~ D-1" },
    { "key": "cutover", "label": "컷오버", "range": "D-Day" },
    { "key": "stabilize", "label": "안정화 · 롤백", "range": "D+1 ~ D+7" }
  ],
  "toggles": [
    { "key": "payment", "label": "결제/광고 사용", "desc": "…" },
    { "key": "externalApi", "label": "외부 API 사용", "desc": "…" }
  ],
  "presets": [
    {
      "id": "appintoss",
      "label": "앱인토스 출시",
      "summary": "토스 미니앱 심사·출시 직전",
      "items": [
        {
          "id": "ai-01",           // 프리셋 안에서 유일한 짧은 ID (URL·localStorage에 쓰임)
          "phase": "prep",         // phases[].key
          "priority": "필수",      // "필수" | "권장"
          "title": "…",            // 짧고 행동 중심인 제목
          "check": "…",            // 측정 가능한 검증 기준 한 줄
          "hint": "…",             // 롤백/대응 힌트 한 줄
          "when": []               // [] 또는 생략 = 항상 표시, ["payment"] / ["externalApi"] = 해당 토글 켰을 때만
        }
      ],
      "rollback": [
        { "signal": "무슨 신호", "threshold": "기준", "action": "대응" }
      ]
    }
  ]
}
```

- 항목을 추가·삭제·수정한 뒤 브라우저를 새로고침하면 바로 반영된다.
- `id`는 프리셋을 넘어 전체에서 겹치지 않게 유지한다(체크 상태가 `checked[itemId]` 하나의 사전에 저장됨).
- 수치 예시는 공식 권고치처럼 단정하지 말고 `"예: 5분 평균 2%"` 같은 예시 표현으로 적는다.
- 프리셋을 추가하려면 `presets[]`에 같은 스키마의 객체를 하나 더 넣는다. 프리셋 버튼도 자동으로 늘어난다.

### 현재 항목 수

| 프리셋 | 기본 | `payment` | `externalApi` | 최대 |
| --- | --- | --- | --- | --- |
| 앱인토스 출시 (`appintoss`) | 8 (필수 6 · 권장 2) | +1 (필수) | +1 (필수) | 10 |
| 딸깍 앱 배포 (`ddalgak`) | 8 (필수 6 · 권장 2) | +1 (필수) | +1 (필수) | 10 |
| DB/서버 이관 (`migration`) | 8 (필수 6 · 권장 2) | +1 (필수) | +1 (필수) | 10 |

## 판정 · 상태 규칙

- 상태: `{ preset, toggles: { payment, externalApi }, checked: { itemId: true }, filter: 'all' | 'required' | 'todo' }`
- **보이는 항목** = 현재 프리셋의 `items` 중 `when`의 모든 키가 켜져 있는 항목
- **정렬**: 단계 순서(`prep` → `cutover` → `stabilize`), 단계 안에서는 `필수` 먼저 → 데이터 원본 순서
- **판정**: 보이는 `필수` 항목 중 미체크 개수 `remainingRequired > 0` → `HOLD`, `0` → `GO`
- **진행률**: `checked(보이는 항목) / 보이는 항목 수` (반올림 정수 %). 필수/권장 각각 카운트도 표시
- **저장**: 변경 즉시 `localStorage['launchguard:v1']`에 JSON 저장
- **URL 파라미터**: `p`(프리셋) · `pay`(0/1) · `api`(0/1) · `c`(체크된 항목 ID 쉼표 목록) 중 하나라도 있으면 localStorage보다 우선 적용하고 저장한다. 적용 후 주소창 파라미터는 `history.replaceState`로 정리한다
- **프리셋 전환**: 체크 상태는 전체 공용 `checked` 사전에 있으므로 프리셋을 바꿔도 다른 프리셋의 체크가 유지된다
- **초기화**: 확인 모달에서 확인하면 기본값으로 되고 `localStorage` 키를 지운다

## Markdown 내보내기 형식

```markdown
# LaunchGuard 런북 — 앱인토스 출시

- 판정: **HOLD** — 필수 3개 미완료 (출시 보류)
- 진행률: 5/10 (50%)
- 옵션: 결제/광고 사용 ✅ · 외부 API 사용 ⬜

## 사전 준비 (D-7 ~ D-1)
- [x] **appName 불변 정합성** (필수)
  - 검증: 설정 파일·콘솔 등록·딥링크에 쓰인 appName이 모두 같은 문자열인지 대조한다
  - 대응: 다르면 콘솔 등록 전에 설정 파일을 먼저 고친다 — 출시 후에는 변경할 수 없다
- [ ] **HTTPS API + CORS 허용 오리진** (필수)
  ...

## 컷오버 (D-Day)
...
## 안정화 · 롤백 (D+1 ~ D+7)
...

## 롤백 메모
| 신호 | 기준 | 대응 |
| --- | --- | --- |
| 진입 화이트스크린 | 5분 평균 2% 초과 (예시) | 직전 정상 번들로 즉시 롤백 |
```

- 화면 필터(`전체`/`필수만`/`미완료만`)와 무관하게 **보이는 항목 전체**를 내보낸다.
- `.md 다운로드` 파일은 복사 내용과 완전히 같다(파일명 `launchguard-{preset}-YYYYMMDD.md`).

## 접근성 · UX 메모

- 터치 영역 44px 이상, 체크박스는 26px 박스 + 50px 라벨 영역
- 아코디언: 카드 아무 곳(체크박스 제외)이나 눌러 펼침, `.card-toggle`에 `aria-expanded`
- 프리셋·토글·필터 버튼은 `aria-pressed`, 모달은 `role="dialog"` · `aria-modal` · Esc 닫기 · 포커스 트랩
- 클립보드: `navigator.clipboard.writeText` 실패 시 `textarea` + `execCommand('copy')` 폴백
- `window.alert/confirm/prompt` 사용하지 않음(모달·토스트 자체 구현)
- 320px에서도 가로 넘침 0, 1280px 데스크톱에서 가운데 정렬(`max-width: 840px`)

## 테스트

Playwright(Python)로 로컬 서버에서 검증하는 스크립트가 저장소 밖(작업 환경의 `tmp/launchguard/`)에 있다.

```bash
python3 -m http.server 8000          # 저장소 루트에서 (테스트 스크립트는 자체 서버를 띄운다)
```

검증 항목: 기본 렌더(프리셋 3·토글 2·항목 8·단계 3), 토글 증감(8/9/10), HOLD→GO 판정, 진행률·새로고침 유지,
필터(전체/필수만/미완료만), 초기화 모달(취소/확인), 공유 URL 복원, Markdown 복사, `.md` 다운로드,
롤백 기준표 복사, 아코디언, 수익화 모달·광고 자리, 390/320px 가로 넘침 0 및 터치 영역 44px, 1280px 데스크톱 레이아웃.

## 한계 · 메모

- MVP다. 계정·서버·동기화가 없어 상태는 브라우저에만 남는다(기기 간 동기화 없음).
- 수익화 슬롯(유료 PDF/템플릿 모달, 광고 자리)은 안내용 placeholder다.
- 롤백 기준의 수치는 모두 예시이며, 실제 조직의 SLO·트래픽 기준으로 `data/presets.json`에서 조정해 쓴다.
- 데이터(`presets.json`)를 불러오지 못하면(예: `file://`로 직접 연 경우) 오류 안내와 로컬 서버 실행법을 보여 준다.
