# 部署與維運

環境、正式核准與回復以 [RELEASES.md](RELEASES.md) 為準；下列指令是操作程序，不表示目前線上已配置或已驗證。部署前核對目標環境、binding 與精確 SHA。

## 本機與設定

- Node.js 24，`npm ci`；Node 環境設定與機密保存見 [NODE-DEPLOYMENT.md](NODE-DEPLOYMENT.md)。授權 smoke 帳密只留本機，不上傳 production。
- 輕量開發分別執行 `npm run dev:node`、`npm run dev`；完整 HTTPS、SQLite、本機 OCR 與熱更新使用 `npm run dev:full`，操作與停止方式見 [NODE-DEVELOPMENT.md](NODE-DEVELOPMENT.md)。責任與限制見 [RUNTIMES.md](RUNTIMES.md)。

## Cloudflare

此路線暫緩。明確測試 Workers 時才複製 `.dev.vars.example` 為 `.dev.vars`（不覆蓋已有值），分別執行 `npm run dev:api`、`npm run dev`，`PUBLIC_WEB_ORIGIN=http://127.0.0.1:5173`。`npm run dev:cloudflare` 使用已建置 assets 及 service binding；Workers AI 是遠端 binding，辨識會使用額度。

API 設定為 `wrangler.jsonc`（D1、KV、AI、限流、Cron）；Web 為 `edge/wrangler.jsonc`（assets、API binding）。遠端操作明確指定 `--env staging` 或已核准的 `--env production`，不依根層開發設定猜測環境。

API secrets 為 `DISCORD_WEBHOOK_URL`、`SESSION_ENCRYPTION_KEY`，經 `wrangler secret put --env <environment>` 互動輸入；密碼不是伺服器 secret。AES key 必須是隨機 32 bytes 的 base64，輪替會讓現有 session 失效。新 Worker 必須重新核對 secrets，不假設自動搬移。

D1 migration 依 RELEASES 在核准後執行 `npx wrangler d1 migrations apply DB --env production --remote`；本機使用 `--local`。轉移 Cloudflare 帳號時須建立相應資源與 binding，不能沿用本帳號 ID。

變更驗證依 [DEVELOPMENT.md](DEVELOPMENT.md)；`npm run deploy:staging` 部署測試 API → Web。部署後核對 HTTPS、manifest／SW、gateway、Web／API SHA、health 與 status；200 不代表完整健康。CI 只驗證，不部署、不持有 Cloudflare token。

## 真實驗證與副作用

- 完整資料 smoke：`node scripts/smoke-auth.mjs https://staging.ntouer.workers.dev --require-complete`。僅使用已授權且確有成績的帳號，檢查課表、成績、校曆、到期與登出撤銷；避免重複登入造成限流。正式驗證另依核准的目標執行。
- 真實 Cron／Discord 演練見 [MONITORING.md](MONITORING.md)，會送出訊息，不能當成一般 CI。`scripts/configure-discord.mjs` 也會送測試通知及上傳 secret，須有該操作授權。
- 外部監測的 GitHub secret、啟停與驗收依 [MONITORING.md](MONITORING.md)；`check` 唯讀，`monitor`／`drill` 會發送 Discord 訊息，需操作授權。外部工作流程不需要 Cloudflare 部署憑證。
- 本機 `/__scheduled` 若配置真 webhook 也會發通知。自動核心測試使用 fake transport，不聯絡校方或 Discord。
- 上線容量與帳號共用額度按 [CAPACITY.md](CAPACITY.md) 量測；估算與本機速度不能替代線上 CPU／OCR 證據。

## 維護與追查

校曆備援 `backend/adapters/calendar-copy.ts` 是已核對的公開副本。`calendar-source.ts` 從固定教務處目錄發現各年度公告，`fetchCalendar(term)` 取得 live 資料，`parseCalendar(html, term, sourceUrl)` 保留實際公告來源。維運維護者須在下一學年度公告後、該學年度啟用前核對目錄、公告修訂及 parser 結果，補公開 fixture 與副本的實際 `checkedAt`，經 PR／測試部署；目錄版型異動時更新來源解析回歸。動態查找不取代新年度實際驗收，未公開的 116 學年只做合成測試。禁止只改日期或平移舊事件；live 失敗時標示已核對副本的來源與日期，未知期不可用。

追查 requestId：在對應 API 環境的 Observability 查 `api_error` code／route，再以同筆 `$workers.traceId` 查 `upstream_http_failed` method／path／status。不記錄 body、Cookie 或個資；無權限時記錄未取得證據，不能用另一次成功否定原錯誤。

GitHub 保護要求以 RELEASES 為準，實際設定於候選前核對；PR 使用 repository template。日期命名的報告保留當時版本與結果，現行阻擋項統一放 [QUALITY.md](QUALITY.md)。
