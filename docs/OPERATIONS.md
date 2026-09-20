# 部署與維運

Node.js 24，首次 npm ci，複製 .dev.vars.example 為 .dev.vars（不要覆蓋已有值）。本機帳密僅供授權 smoke test，不上傳 production。SESSION_ENCRYPTION_KEY 必須是隨機 32 bytes 的 base64。

本機兩個終端執行 npm run dev:api、npm run dev。Vite 透過 proxy 連 API，本機 .dev.vars 的 PUBLIC_WEB_ORIGIN 設為 http://127.0.0.1:5173。Workers AI 為遠端 binding，開發辨識亦使用 Cloudflare 額度。npm run dev:full 用正式 assets 與 service binding。

## Cloudflare

wrangler.jsonc 管理 API、MONITOR KV、sessions D1、AI、登入限流與十五分鐘 Cron。edge/wrangler.jsonc 管理 Web assets 及 API binding。

Production secrets：DISCORD_WEBHOOK_URL、SESSION_ENCRYPTION_KEY，使用 wrangler secret put --env production 互動輸入（測試版用 --env staging）。密碼不作 production secret。輪替加密 key 會使既有登入失效。MONITOR 不存學籍資料；D1 僅保留加密 session。

首次建立 D1 後執行 npx wrangler d1 migrations apply DB --env production --remote（須先獲正式發布核准）；本機改用 --local。本 repo 的 KV／D1 id 綁定現有 Cloudflare 帳號，移轉時須建立自己的資源並修改設定。

npm run types、npm run check，再執行兩個 Worker deploy --dry-run。npm run deploy 只部署測試版 API → Web；正式版依 docs/RELEASES.md 準備並等待核准。CI 只驗證，不持有 Cloudflare token。

驗證 Web、manifest、SW、/api/v1/health、/api/v1/status。node scripts/smoke-auth.mjs https://ntouer-web.ntouer.workers.dev 使用本機授權帳密，僅輸出狀態與筆數，驗證登入、同步、登出及撤銷。避免頻繁執行造成學校帳號限流。

公開入口 URL 與六個標記已設定，Discord secret 已配置並實際送測成功。正式 Cron 每 15 分鐘、staging Cron 每 5 分鐘；排程結果尚未到達或過期時 stale=true；authenticatedProtocol 為 on_demand，不代表排程登入監測。

本機排程可透過 dev:api 的 /__scheduled 測試；若填真 webhook，故障與恢復會實際送訊息。單元測試不發送外部請求。scripts/configure-discord.mjs 會送出測試通知並上傳 secret，不要當成一般檢查重跑。

回復需指定環境及已記錄版本，首次改名與網域切換詳見 docs/RELEASES.md；不要刪除資料庫或 KV。PWA 舊視窗關閉後下次開啟取得更新。

## GitHub

私人 repo tky-kevin/ntouer，main 已啟用分支保護：PR、必要 check、嚴格更新、禁止 force push／刪除、包含管理員。核准數為零。CI 檢查架構邊界、測試、TypeScript、PWA build、API／Web dry-run。規則另見 AGENTS.md、CODEOWNERS 與 PR template。

真實資料閉環 smoke：node scripts/smoke-auth.mjs https://ntouer-web.ntouer.workers.dev --require-complete，確認課表、非空成績、校曆、登入期限與登出撤銷。僅用已授權且確有成績的測試帳號執行。

校曆備援：backend/adapters/calendar-copy.ts 是 2026-09-08 核對的公開校曆副本。更新時從 CALENDAR_URL 下載公開表格、核對公告修訂、以 parseCalendar 產生各學期內容，更新 checkedAt 並經 PR／測試部署；不要在未重新核對時只改日期。來源可達時優先 live；失敗時顯示副本來源與日期，不宣稱即時。新學年須更新 URL、fixture 與副本，禁止將舊事件平移年份。

環境網址、正式發布核准與資料遷移規則見 [RELEASES.md](RELEASES.md)；真實 Cron／Discord 驗證見 [MONITORING.md](MONITORING.md)。

追查使用者提供的 requestId：在 api-staging 的 Observability 搜尋完整編號，確認 api_error 的 code／route；再依該筆 $workers.traceId 搜尋同次 upstream_http_failed，核對 method／path／status。CLI OAuth 若回覆 403，可用已登入管理介面查詢，勿因另一次 smoke 成功便判定原錯誤已消失。2026-09-15 的登入 404 已確認發生於驗證碼圖片 GET，而非帳密提交；缺圖恢復測試見 protocol.test.ts。
