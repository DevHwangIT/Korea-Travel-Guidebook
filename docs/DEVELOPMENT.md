# Korea Travel Guidebook — 개발·유지보수 문서

> 공개 소개는 루트 [README.md](../README.md)에 있습니다. 이 문서는 사이트 관리용입니다.

정적 HTML 기반 한국 여행 가이드 (8개 언어).

**Site:** https://korea-guidebook.cloud/  ·  GitHub Pages: https://devhwangit.github.io/Korea-Travel-Guidebook/

## SEO

| 파일 | 역할 |
|------|------|
| `js/site-config.js` | 캐노니컬 origin (`SITE_ORIGIN`) · OG 기본 이미지 |
| `js/seo.js` | canonical / Open Graph / Twitter / hreflang 동기화 |
| `robots.txt` | 크롤 허용 + sitemap 위치 |
| `sitemap.xml` | 공개 콘텐츠 페이지 URL (`tool/generate-sitemap.py`로 재생성) |

- 홈·주요 허브 HTML에 `meta description`, OG/Twitter, `hreflang`(`?lang=ko|en|ja`), JSON-LD(홈)가 있습니다.
- 언어는 클라이언트 i18n이라 **로케일별 별도 경로가 없습니다.** `?lang=` + hreflang으로 보완합니다. (한계는 Search Console에서 확인)
- Pages URL·커스텀 도메인이 바뀌면 `js/site-config.js`의 `SITE_ORIGIN`과 `robots.txt` / `sitemap.xml`을 함께 수정하세요.

## 폴더 구조

```
Korea-Travel-Guidebook/
├── index.html          # 메인
├── robots.txt          # 크롤러 안내
├── sitemap.xml         # 주요 URL
├── styles.css          # 공통 스타일
├── README.md       # 공개 프로젝트 소개 (개발 문서는 docs/DEVELOPMENT.md)
├── pages/              # 섹션별 페이지
│   ├── foods/          # 음식·디저트
│   │   ├── meals/      # 식사 메뉴
│   │   └── desserts/   # 디저트·베이커리
│   ├── transportation/ # 명소 지도 (한반도 핀)
│   ├── convenience-store/
│   ├── buy/            # 쇼핑 및 놀거리 통합 허브
│   ├── fun/            # 놀거리 상세 (피시방·테마파크 등)
│   ├── souvenir/       # 기념품 상세 (허브는 buy로 리다이렉트)
│   ├── shopping/       # 쇼핑 팁 → travel-tips#shopping/* 리다이렉트
│   ├── travel-tips/    # 일상·식당·교통·쇼핑 (카테고리→서브탭)
│   ├── festivals/      # 축제 — 현재 공식 링크 안내 (API 추후)
│   ├── before-trip/
│   ├── apps/
│   ├── emergency/
│   └── …
├── Images/             # 공유 이미지 (메뉴·커버·교통·허브 등)
│   ├── cover/          # 사이트 커버·푸터
│   ├── menu/           # 메인 메뉴 타일
│   ├── foods/hub/      # 음식 가이드 허브 헤더
│   ├── before-trip/    # 떠나기 전 본문 이미지 (i18n body src)
│   ├── transport/      # 지하철 도식 등
│   └── places/         # 명소 사진 (필터 type 폴더 + _types 폴백 + food-/quiz-)
│                       # 가게·음식·기념품·편의점·놀거리 상세 사진은
│                       # pages/.../{slug}/media/ 에 둠 (pages/README.md)
├── audio/korean/       # 유용한 한국어 음성
├── data/
│   ├── food/           # recommend-catalog.js (먹거리 퀴즈 카탈로그)
│   ├── places/         # places-coords.js (명소·안내 핀 좌표)
│   └── metro/          # 지하철 노선 GeoJSON (places-map / metro-map)
├── i18n/               # ko.json / en.json / ja.json → messages.js
├── js/                 # 프론트 스크립트
├── tool/               # 관리자 CMS · 버전 bump · 일회성 작업은 tool/_jobs/
├── templates/          # HTML 템플릿
└── components/         # (예비) 공통 조각
```

## 번역

1. `i18n/common/{lang}.json` · `i18n/pages/{그룹}/{lang}.json` 수정 (또는 CMS)  
2. `python i18n/build-bundle.py` 실행 → `i18n/dist/{lang}/*.js` + 로더 `i18n/messages.js` 갱신  

페이지는 방문자 언어 1개의 `core.js`(약 100KB)와 그 페이지에 필요한 묶음(명소·가게 등)만 받습니다.
예전에는 8개 언어 전체(약 32MB)를 모든 페이지가 받았습니다. 구조와 규칙은 `i18n/README-locales.md` 참고.
로컬에서 `file://`로도 동작합니다.

## 캐시 버스팅 (CSS/JS 강제 갱신)

`tool/update-version.bat` 실행하면 됩니다. (버전을 `YYYYMMDDHHMMSS`로 올리고 모든 HTML의 `?v=`에 반영)
같이 실행되는 것: 먹거리 카탈로그 재생성 → `tool/normalize-html.py`(SEO 태그·이미지 lazy 로딩·언어 버튼 정리) → `?v=` 반영 → `sitemap.xml` 재생성.

수동으로 할 때:

1. `js/cache-version.js`의 `SITE_ASSET_VERSION` 확인/수정
2. `python tool/update-version.py` 실행 → 로컬 `styles.css` / `i18n/*.js` / `js/*.js` / `data/**/*.js` 참조에 `?v=...` 일괄 반영
3. 커밋 후 푸시

외부 CDN(Leaflet, Google Fonts 등) URL은 건드리지 않습니다.

## 축제 페이지

현재 `pages/festivals/`는 **공식 관광 사이트 링크 안내**만 제공합니다. TourAPI 연동·지역별 정리는 추후입니다. `TOUR_API_KEY`는 필요하지 않습니다.

## AdSense

홈·템플릿·여행팁 등은 **실제 publisher** `ca-pub-7139367317436403`로 연결됩니다.

- `<meta name="google-adsense-account" content="ca-pub-7139367317436403">` — 계정 확인용
- `window.ADSENSE_CLIENT` + `js/ads.js`가 `adsbygoogle.js?client=…`를 로드 (head에 스크립트 중복 삽입 금지)
- 디스플레이 광고: AdSense 대시보드에서 **광고 단위**를 만든 뒤 `data-ad-slot`에 유닛 ID를 넣으세요 (지금은 비워 둠)
- DEV 플레이스홀더는 Google 샘플 client / `file://` / localhost에서만 표시
- 로컬 테스트 시 샘플 client `ca-pub-3940256099942544` + `data-adtest="on"`은 `js/ads.js`의 `TEST_CLIENT` 경로로만 강제됩니다

언어 추가(중국어 등): `i18n/README-locales.md` 참고.

## 콘텐츠 관리 툴

`tool/content-admin.bat` 실행 → 브라우저에서 `http://127.0.0.1:8765`.

- 음식·가게 KO/EN/JA/ZH · 이미지 업로드 · 가게 연결 가능
- **저장 시** `i18n/build-bundle.py`(messages.js)와 캐시 버전(`SITE_ASSET_VERSION` + HTML `?v=`)이 **자동** 실행됩니다
- 식사·디저트 **생성/이름변경/삭제** 시 먹거리 추천 카탈로그(`data/food/recommend-catalog.js`)도 함께 갱신됩니다
- CMS **사이트 새로고침**(`/version`)은 `tool/update-version.py`와 같이 카탈로그 + 캐시 버전을 함께 갱신합니다
- 반영 확인: **http://127.0.0.1:8765/viewer** (또는 해당 페이지 URL)에서 **Ctrl+F5**. `file://`로 `index.html`을 열면 예전 화면이 남을 수 있습니다
- 자세한 안내: `tool/README-admin.md`

## 먹거리 추천 퀴즈

`pages/food-life/`의 추천 퀴즈는 **태그 점수 → 카탈로그 매칭**으로 결과를 고릅니다.

1. `pages/foods/meals/*/`, `pages/foods/desserts/*/`, `pages/convenience-store/*/` 를 스캔
2. `python tool/build-food-recommend-catalog.py` → `data/food/recommend-catalog.js` 생성
3. 질문 옵션은 메뉴 id가 아니라 `tags` / `kinds`에 점수를 주고, 카탈로그 항목 중 합산이 가장 높은 것을 추천 (동점 시 무작위)

**새 식사·디저트 카테고리 추가 후**

1. 허브 페이지를 만듭니다 (`pages/foods/meals/{slug}/` 또는 `desserts/{slug}/`)
2. 카탈로그 갱신 (아래 중 하나면 됨)
   - `tool/update-version.bat` / `python tool/update-version.py` (**Update 시 자동**)
   - CMS 저장·음식 생성/삭제 시 **자동**
   - 또는 `python tool/build-food-recommend-catalog.py` 단독 실행
3. 태그가 어색하면 `data/food/recommend-tags.json`의 `items.{slug}`에 `tags` / `extraTags` / `exclude` / `titleKey` / `reasonKey`를 적어 재실행

결과 제목은 `dishes.{slug}.title`(또는 페이지의 `data-i18n-title`)을 쓰고, 이유가 없으면 `dishes.*.desc` → `foodLife.quiz.defaultReason` 순으로 폴백합니다.

## 주요 스크립트

| 경로 | 역할 |
|------|------|
| `tool/update-version.bat` | 먹거리 추천 카탈로그 갱신 + 캐시 버전 bump + HTML `?v=` 일괄 적용 |
| `tool/content-admin.bat` | 로컬 콘텐츠 관리 UI (음식·가게 CRUD) |
| `tool/build-food-recommend-catalog.py` | 먹거리 퀴즈 카탈로그 생성 |
| `tool/generate-sitemap.py` | 공개 URL sitemap.xml 재생성 (update-version 때 자동) |
| `tool/normalize-html.py` | 전 페이지 canonical·description·OG 태그, 이미지 lazy 로딩, 레거시 언어 버튼 정리 (버전 bump 때 자동, 반복 실행 안전) |
| `i18n/build-bundle.py` | 언어 JSON → messages.js |
| `js/cache-version.js` | 에셋 캐시 버전 (단일 소스) |
| `js/site-config.js` | 사이트 origin · SEO 기본값 (`TOUR_API_KEY`는 추후용 예약) |
| `js/festivals.js` | (미연결) 추후 TourAPI용 예약 스텁 |
| `js/seo.js` | meta/OG/hreflang 헬퍼 |
| `js/i18n.js` | 언어 전환 (`?lang=` 동기화) |
| `js/content-body.js` | 게시글형 본문(문단·사진·유튜브) 렌더 |
| `js/region-tabs.js` | 탭 UI |
| `js/places-map.js` | 명소 전체 화면 한반도 지도 |
| `js/ads.js` | AdSense 로더 (클라이언트 설정 시) |
| `js/buy-hub.js` | 쇼핑/놀거리 허브 뷰 전환 |

## 이미지

- CMS 업로드·가게 스크래핑 사진은 저장할 때 자동으로 웹용으로 줄입니다 (긴 변 1600px, JPEG 품질 82, 위치정보 등 메타데이터 제거). `pip install Pillow` 필요 — 없으면 원본 그대로 저장.
- `.jpg` 이름이면 항상 실제 JPEG로 저장합니다 (예전엔 PNG를 `.jpg` 이름으로 저장해 2~3MB씩 나갔음).
- 메뉴 타일·푸터·커버는 같은 그림의 `.jpg` 사본을 페이지가 씁니다. 원본 `.png`는 SNS 미리보기(og:image)용으로 남겨 둡니다.

## 배포 제외 (`_config.yml`)

GitHub Pages(Jekyll)가 `tool/`, `templates/`, `components/`, i18n 원본 JSON 등 방문자가 쓰지 않는 파일을 배포하지 않도록 `_config.yml`에 `exclude`가 있습니다. 공개 페이지가 새로 읽어야 하는 파일을 이 폴더들에 두지 마세요.

## 페이지·미디어 경로 규칙 (캐논)

- 섹션 허브: `pages/{section}/index.html`
- 음식: `pages/foods/meals/{slug}/`, `pages/foods/desserts/{slug}/` + `media/cover.jpg`
- 가게 상세: `pages/foods/meals/kimbap/{shop}/index.html` + `media/` (cover, body-N)
- 쇼핑 및 놀거리 허브: `pages/buy/index.html` (`#shopping` / `#fun`)
- 기념품·편의점 상세: `pages/souvenir/{slug}/`, `pages/convenience-store/{slug}/` + `media/`
- 놀거리 상세: `pages/fun/{pcbang|noraebang|escape-room|jjimjilbang|lotte-world|everland}/`
- 쇼핑 팁: `pages/travel-tips/index.html#shopping/{olive|daiso|duty|market}` (`pages/shopping/*`는 리다이렉트)
- 축제: `pages/festivals/` — 공식 VisitKorea·구석구석 링크 안내 (API 추후)
- 명소 좌표: `data/places/places-coords.js` · 카피: `i18n/*/places`
- 공용 이미지: `Images/menu/`, `Images/cover/`, `Images/transport/`, `Images/foods/hub/`, `Images/before-trip/`
- 자세한 media 규칙: `pages/README.md`
