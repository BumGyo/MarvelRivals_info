# Marvel Rivals Info (마블 라이벌즈 영웅 스킬 도감)

<p align="center">
  <img src="assets/ignite_icon.png" width="100" alt="Marvel Rivals Ignite Logo" />
</p>

> 마블 라이벌즈(Marvel Rivals) 전체 영웅(역할별 데드풀 포함)의 정밀 스킬 수치, 폼별 베이스 스탯(HP, SPD), 최신 팀업(Team-Up) 로드아웃(Base / Enhanced) 정보를 한국어(KR), 일본어(JP), 영어(EN)로 제공하는 경량 웹 도감입니다.

---

## ✨ 주요 기능 (Features)

- 🌐 **3개 국어 지원 (Multi-Language Support)**
  - 한국어(KR), 日本語(JP), English(EN) 실시간 원클릭 전환
  - 영웅 이름, 역할군, 폼 이름, 스킬·팀업 설명 및 스탯을 번역하며 스킬명은 영문으로 표시
  - 밸런스 패치로 숫자만 변경되거나 신규 영웅이 출시될 때 동적 패턴 치환 및 영어 안전 폴백 지원
- 📊 **정밀한 스킬 수치 & 하위 섹션 표기 (Accurate Stats & Sub-Sections)**
  - 영웅 및 멀티 폼(헐크, 블랙 캣, 매직, 클록 & 대거, 갬빗, 화이트 폭스) 실시간 체력(HP) 및 이동 속도(SPD) 동기화
  - 다단계/복합 스킬(예: 스파이더맨 주먹/발차기, 더 퍼니셔 개틀링 건/어깨 미사일 등)의 섹션별 독립 수치 완벽 보존
- ⚡ **데드풀 역할군 분리 & 스킬 업그레이드(⭐) 토글**
  - 데드풀의 3개 역할군(뱅가드, 듀얼리스트, 전략가) 독립 분리 및 공식 스탯 자동 반영
  - 스킬 헤더의 별 토글 버튼으로 기본 효과 ↔ 업그레이드 수치 즉시 전환
- 🤝 **최신 팀업 로드아웃 비교 (Base vs Enhanced)**
  - 솔로 기본 효과(Base)와 파트너 시너지 강화 효과(Enhanced) 2단 비교 및 파트너 초상화/이름 표시
- 🔍 **검색 및 즐겨찾기**
  - 이름, 초성, 별칭, 폼, 스킬, 팀업, 파트너, 설명, 스탯 항목으로 검색합니다. 공백과 하이픈을 무시하고 이름이 일치하는 영웅을 우선 표시합니다.
  - 카드의 별을 누르면 해당 브라우저에 즐겨찾기를 저장합니다. 역할군·즐겨찾기·최근 변경 필터는 함께 사용할 수 있습니다.
  - 최근 변경 필터는 마지막으로 게임 데이터 변경을 감지한 날을 표시합니다. NEW 배지가 있는 영웅의 상세 화면에서 변경 전후를 비교할 수 있습니다.
- 🔗 **직링크 공유 & 모바일 친화 UX**
  - 영웅 모달 오픈 시 URL 해시(`#hero=...`) 자동 연동 및 모바일 브라우저 뒤로가기로 모달 닫기 지원
  - 링크 복사로 현재 영웅의 폼, 선택한 스킬, 업그레이드 여부 또는 팀업 로드아웃을 공유할 수 있습니다.
  - 키보드 단축키(`/` 검색 포커스, `Esc` 닫기, 모달 포커스 트랩) 및 이벤트 위임 기반 고속 렌더링
- 🤖 **공홈 데이터 자동 동기화 (GitHub Actions CI/CD)**
  - 매일 한국 시간 오전 9시에 공식 홈페이지 데이터를 파싱하고 번역·스키마·이미지 무결성 검증 통과 시 자동 배포합니다.

---

## 📁 프로젝트 구조 (Project Structure)

```text
MarvelRivals_info/
├── .github/workflows/
│   └── auto_sync.yml              # 공홈 패치 자동 감지 및 무결성 검증·배포 워크플로우
├── assets/
│   ├── ignite_icon.png            # 마블 라이벌즈 Ignite 아이콘 (파비콘 및 헤더)
│   ├── liquipedia.png             # 개발자 모달 Liquipedia 아이콘
│   └── icons/                     # 역할군 아이콘 (role_vanguard, role_duelist, role_strategist)
├── data/
│   ├── heroes.json                # 검증된 전체 영웅 데이터
│   ├── heroes/                    # 영웅별 상세 데이터
│   ├── roster.json                # 첫 화면에 필요한 카드 데이터 및 영웅별 버전
│   ├── search.json                # 검색 시 불러오는 다국어 색인
│   ├── patch.json                 # 최근 패치 변경 내역
│   ├── untranslated.json          # 미번역 원문과 위치
│   ├── i18n.json                  # 다국어 UI 텍스트 사전 (KO, JA, EN)
│   ├── translations.json          # 경량 런타임 스탯 번역 번들 (자동 생성)
│   └── translations/              # 번역 원본 사전 (skills.json, teamups.json, stats.json)
├── js/                            # 번역 엔진, 검색, 비동기 로더
├── scripts/
│   ├── sync_heroes.py             # 공식 웹사이트 실시간 파싱 및 데이터 동기화
│   ├── post_process.js            # 데드풀 분리, 멀티 폼 구성, 번역 주입 및 검증
│   ├── build_site.js              # 상세 데이터, 검색 색인, 패치 비교, 파일별 버전 생성
│   ├── build_unified_translations.py # stats.json → 경량 data/translations.json 컴파일러
│   ├── validate_translations.js   # 다국어 순수도 및 번역 커버리지 검증
│   ├── validate_heroes.py         # 영웅 스키마 및 기본 스탯 무결성 검증
│   ├── test_integration.js        # HTML/JS/JSON 프론트엔드 통합 테스트
│   └── check_images.py            # 공식 이미지 URL 유효성 검사
├── index.html                     # 메인 웹 페이지
├── app.js                         # 프론트엔드 애플리케이션 로직
├── styles.css                     # 다크 백과사전 테마 스타일시트
└── README.md
```

---

## 🚀 실행 방법 (Getting Started)

별도의 백엔드나 외부 패키지 설치 없이 정적 웹 서버만으로 즉시 실행됩니다.

### 1. 로컬 웹 서버 실행
```bash
python3 -m http.server 3000
```
브라우저에서 `http://localhost:3000` 접속 (또는 `npx serve .`)

### 2. 데이터 갱신 및 검증

저장소 루트에서 Python 3.11 이상과 Node.js 20 이상으로 실행합니다. 번역만 수정했다면 첫 번째 수집 단계는 생략할 수 있습니다. 아래 명령의 `python`이 다른 실행 파일로 설치된 환경에서는 `PYTHON` 환경 변수도 같은 경로로 지정합니다.

```bash
python scripts/sync_heroes.py
python scripts/build_unified_translations.py
node scripts/post_process.js
python scripts/validate_heroes.py
node scripts/validate_translations.js
node scripts/build_site.js
python -m unittest discover -s scripts/tests
node --test scripts/tests/regression.test.js
node scripts/test_integration.js
python scripts/check_images.py --changed
```

- 수집기는 `data/heroes.raw.json`에 저장합니다. 후처리기는 후보 파일의 ID, 폼, 스킬, 업그레이드, 팀업 쌍, 수치와 이미지 주소를 검증한 후 기존 파일을 교체합니다. 공식 개편으로 스킬이나 폼이 제거된 경우 기존 스냅샷과 비교해 의도한 삭제인지 확인해야 합니다.
- 번역 원본은 `data/translations/`에 있습니다. 팀업은 기본·강화 효과가 포함된 영문 전체를 키로 두고 각 효과를 나눠 번역합니다. 숫자만 바뀌는 문장은 기존 숫자 위치를 이용합니다. 번역에서 순서가 바뀌거나 같은 숫자가 여러 번 나와 구분이 필요하면 `stats.json`의 `patterns` 또는 `label_patterns`에 문장 전체와 일치하는 정규식과 `$1`, `$2` 등의 치환식을 둡니다.
- 새 원문은 영어로 표시하며 미번역 목록과 Actions 요약에 기록합니다. 대량 누락, 언어 혼입, 생성물 불일치 또는 회귀 테스트 실패 시 자동 배포를 중단합니다.
- `build_site.js`는 커밋 전의 HEAD와 비교합니다. 게임 데이터에 변화가 없으면 직전 패치와 날짜를 유지합니다. 과거 패치를 재생성할 때만 `node scripts/build_site.js --previous <기준커밋> --date YYYY-MM-DD`를 사용합니다. 코드나 스타일만 수정해도 이 빌드를 실행해야 캐시 버전이 갱신됩니다.
- 이미지 검사는 기본적으로 전체를 대상으로 합니다. Actions는 일요일과 수동 실행 시 전체를, 그 외에는 신규 URL만 확인합니다. 일시적인 연결 오류는 재시도 후 경고하고, 사라진 이미지나 이미지가 아닌 응답은 오류로 처리합니다.
- 로컬 서버의 `/scripts/tests/browser.html`에서 6개 화면 폭과 3개 언어, 잘못된 링크, 즐겨찾기, 키보드 포커스 및 상세 링크 복원을 확인할 수 있습니다.

---

## 📄 라이선스 (License)

본 프로젝트는 팬메이드 비공식 프로젝트이며, 마블 라이벌즈와 관련된 모든 캐릭터, 이미지 및 상표의 권리는 Marvel 및 NetEase Games에 있습니다.
