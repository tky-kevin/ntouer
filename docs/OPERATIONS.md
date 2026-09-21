# 部署與維運

環境、正式核准與回復以 [RELEASES.md](RELEASES.md) 為準；下列指令是操作程序，不表示目前線上已配置或已驗證。部署前核對目標環境、binding 與精確 SHA。

## 本機與設定

- Node.js 24，`npm ci`；首次複製 `.dev.vars.example` 為 `.dev.vars`，不覆蓋已有值。授權 smoke 帳密只留本機，不上傳 production。
- 分別執行 `npm run dev:api`、`npm run dev`；Vite proxy 連本機 API，`PUBLIC_WEB_ORIGIN=http://127.0.0.1:5173`。Workers AI 是遠端 binding，辨識會使用額度。
- `npm run dev:full` 使用已建置 assets 及 service binding。Node 本機替代方案見 [RUNTIMES.md](RUNTIMES.md)。

## Cloudflare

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

校曆備援 `backend/adapters/calendar-copy.ts` 是已核對的公開副本。更新時下載固定 `CALENDAR_URL`、核對公告修訂、以 `parseCalendar` 產生各學期內容，更新實際 `checkedAt` 並經 PR／測試部署。新學年同步更新 URL、fixture、副本；禁止只改日期或平移舊事件。live 失敗時標示副本來源與日期，不宣稱即時。

追查 requestId：在對應 API 環境的 Observability 查 `api_error` code／route，再以同筆 `$workers.traceId` 查 `upstream_http_failed` method／path／status。不記錄 body、Cookie 或個資；無權限時記錄未取得證據，不能用另一次成功否定原錯誤。

GitHub 保護要求以 RELEASES 為準，實際設定於候選前核對；PR 使用 repository template。日期命名的報告保留當時版本與結果，現行阻擋項統一放 [QUALITY.md](QUALITY.md)。
