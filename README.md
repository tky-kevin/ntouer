# 海大人 NTOUer

**One place for everything a National Taiwan Ocean University student checks daily** — today's classes, the week's timetable, grades and the campus calendar — as an installable PWA that keeps working offline.

[![CI](https://github.com/tky-kevin/ntouer/actions/workflows/ci.yml/badge.svg)](https://github.com/tky-kevin/ntouer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-24-5FA04E?logo=node.js&logoColor=white)](package.json)

[**Live demo (staging)**](https://staging.ntouer.workers.dev) · [Product scope](PRODUCT.md) · [Architecture](docs/ARCHITECTURE.md)

| Home | Grades | Timetable | Calendar |
| :--: | :----: | :-------: | :------: |
| ![Home: countdown and today's schedule](docs/screenshots/home.png) | ![Grades: GPA, weighted average and course scores](docs/screenshots/grades.png) | ![Timetable: week grid with courses](docs/screenshots/timetable.png) | ![Calendar: month view with courses and events](docs/screenshots/calendar.png) |

## What it does

| | |
| --- | --- |
| **Today at a glance** | Countdown to the next exam or deadline, today's classes and events, and four editable shortcuts. |
| **Timetable** | Week grid with real period times, multiple semesters, partial-timetable warnings and announced class cancellations. |
| **Grades** | Semester GPA on the NTOU 4.0 scale, credit-weighted average, per-course scores, and a trend across terms. |
| **Calendar** | Month, week and agenda views with shared category filters, all-day and overlapping events laid out side by side. |
| **Offline-first** | The academic snapshot, personal courses and events live in IndexedDB. After logout you can still read what was saved. |
| **Explicit sync** | Nothing logs in or syncs on page load. Updates run only when you ask, so a saved account is never used silently. |
| **Local editing** | Add personal events, rename courses, set colours, hide courses — without touching the school's enrolment data. |

## Architecture

![Architecture: React PWA to Caddy to a TypeScript API, then the NTOU system, SQLite and a local OCR worker](docs/architecture.svg)

A React 19 SPA (Vite, TypeScript) is served by Caddy next to a TypeScript API. The API logs in to the school system server-side, solves the login captcha with a local Python `ddddocr`/ONNX worker, scrapes the pages with `cheerio`, and keeps sessions plus monitor state in SQLite via `node:sqlite`. The browser never talks to the school system directly, and credentials never leave your own server.

Two properties shaped the code:

- **One API, two runtimes.** The same request handler runs on Node (the current deployment) and behind a Cloudflare Worker (adapter retained, deployment on hold), so the adapters, DTOs and tests are shared.
- **The client owns its data.** Sync writes a full snapshot at once; there is no per-row merge with the server. That keeps offline reads correct and backup/restore a plain JSON file.

## Quick start

Node.js 24 (24.11 or newer) and the npm lockfile:

```sh
npm ci
npm run dev:node   # terminal 1 — Node API on :8787, real login disabled
npm run dev        # terminal 2 — http://127.0.0.1:5173
```

The staging build starts empty until you log in. Every screen can be exercised without an account: the API also serves a fixed sample snapshot at `/api/v1/demo`, which is what the screenshots and browser tests replay. A real login needs `deploy/node/.env`; see the [deployment guide](docs/NODE-DEPLOYMENT.md). The `.dev.vars` file is never read automatically.

Full stack with Docker (Node API, OCR, SQLite, Caddy with HTTPS, hot reload):

```sh
npm run dev:full       # needs Docker Compose 2.38.2+ and deploy/node/.env
npm run dev:full:stop
```

## Checks

```sh
npm run check          # docs links, formatting, boundaries, migrations, tests, types, build
npm test               # unit tests (node:test)
npm run test:browser   # Playwright regression with synthesised academic responses
```

Browser tests need no account and never hit the school: they build, start a preview server, and replay fixtures. Failures keep `output/playwright/results.json` and screenshots. CI runs the same checks plus Docker builds of both images.

## Project layout

```
src/                  UI, presentation, local platform (IndexedDB, preferences)
packages/contracts/   shared DTOs and runtime validation
packages/api-client/  HTTP client and error mapping
backend/              API routes, academic adapters, monitoring, runtimes
deploy/node/          Dockerfile, Compose and Caddy configuration
docs/                 architecture, protocol, local data, operations, releases
```

## 中文說明

國立臺灣海洋大學校務整合 PWA。第一版提供唯讀教務資料、本機課表／活動與離線檢視；範圍及驗收見 [PRODUCT.md](PRODUCT.md)，目前品質待辦見 [QUALITY.md](docs/QUALITY.md)。

**資料與隱私**：教務登入與查詢由後端執行，示範資料走獨立 API。快照、自訂課程與活動存在 IndexedDB，登出或到期後仍可查看本機內容；遠端更新須登入。JSON 備份不含帳密、Cookie 或 token，完整契約見 [LOCAL-DATA.md](docs/LOCAL-DATA.md)。

**部署**：主部署為單機 Node + SQLite + 本機 OCR，使用 [Compose 程序](docs/NODE-DEPLOYMENT.md)，沒有預設 `npm run deploy`。Cloudflare adapter 保留但部署驗收暫緩；舊流程改由 `npm run deploy:cloudflare` 明確啟動。正式發布須完成品質與候選驗證，並取得對精確 commit 的核准。

**文件導覽**：

| 需要做的事 | 文件 |
| --- | --- |
| 開始修改、判斷重構與問題優先級 | [AGENTS.md](AGENTS.md)、[DEVELOPMENT.md](docs/DEVELOPMENT.md) |
| 核對產品與介面 | [PRODUCT.md](PRODUCT.md)、[DESIGN.md](DESIGN.md) |
| 理解責任與資料流 | [ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| 修改教務、資料格式或 runtime | [PROTOCOL.md](docs/PROTOCOL.md)、[LOCAL-DATA.md](docs/LOCAL-DATA.md)、[RUNTIMES.md](docs/RUNTIMES.md) |
| 部署、監測、容量及正式發布 | [OPERATIONS.md](docs/OPERATIONS.md)、[MONITORING.md](docs/MONITORING.md)、[CAPACITY.md](docs/CAPACITY.md)、[RELEASES.md](docs/RELEASES.md) |
| 檢視第一版未解問題與驗收缺口 | [QUALITY.md](docs/QUALITY.md) |

## License

[MIT](LICENSE). Unofficial student project; not affiliated with or endorsed by National Taiwan Ocean University.
