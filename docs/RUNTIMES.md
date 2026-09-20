# Runtime 範圍（第一階段）

Cloudflare 是目前正式部署實作；共用 API、教務協定、session 加密及監測邏輯不依賴 Cloudflare SDK。保留標準 Request／Response，不新增 DI 容器、通用資料庫框架或部署框架。

- `backend/runtime/ports.ts`：SessionStore、CaptchaSolver 注入及 Runtime 組合。
- `backend/runtime/cloudflare/`：D1、Workers AI adapter；既有 KV 與限流 binding 符合小型介面，直接注入。
- `backend/index.ts`：Workers fetch／Cron 入口、可信 CF client IP。
- `backend/runtime/node/`：Node HTTP 入口、程序內 session／監測／限流 adapter。
- `backend/scheduled.ts`：兩種 runtime 共用排程工作；session 清理在監測失敗時仍執行。

SessionStore 接收 token hash 與密文；`acquire` 必須原子操作。`update(hash, payload, now, until)` 只有在 session 未撤銷、未到期且仍持有未過期的同一租約時才原子寫入並回傳 true；`release(hash, until)` 只能釋放該租約。兩種 adapter 共用競爭情境回歸，D1 SQL 另在 SQLite 執行。沿用既有 `busy_until`，不更改已發布 migration。Cookie、30 分鐘期限及加密演算法不因 runtime 改變。Node 不信任 Host、CF-Connecting-IP 或 X-Forwarded-For，來源由 API_ORIGIN 決定，限流使用 socket 位址。

## 現在能執行什麼

Node.js 24，`npm ci` 後執行 `npm run dev:node`，API 綁定 127.0.0.1:8787；另一個終端 `npm run dev` 使用原有 Vite proxy。不可同時啟動 dev:api 佔同一埠。

Node 預設真實資料模式：未登入 snapshot 為 401，獨立 demo endpoint 可用。Node 啟動器尚未綁定 OCR，login 明確回傳 503，不能稱為已完成自架登入。嵌入式使用可透過 nodeRuntime({ solveCaptcha, SESSION_ENCRYPTION_KEY, sessions }) 接入實作；教務登入流程本身完全共用。

Node 僅讀 process.env，不自動載入含授權測試帳密的 .dev.vars。可設定 PORT、API_ORIGIN、PUBLIC_WEB_ORIGIN、ALLOWED_ORIGINS、DATA_SOURCE。需要排程時明確設定 ENABLE_SCHEDULER=true、NTOU_ENTRY_URL、NTOU_EXPECTED_MARKERS、DISCORD_WEBHOOK_URL；每十五分鐘執行、不重疊，程序停止即停止。排程預設關閉，避免開發時重複告警。

## 第一版穩定後再做

持久化資料庫及 migration、跨程序限流／鎖定、Node OCR provider、HTTPS 反向代理與可信代理設定、靜態 PWA 託管、容器與程序管理、備份及告警維運。現在的記憶體資料重啟即消失，不支援多實例；Secure Cookie 保持不降級，正式部署必須 HTTPS。

`npm run check` 同時檢查 Workers 與純 Node 型別、共用測試、Node 真 HTTP contract、鎖定／撤銷／期限、限流與排程。測試不呼叫學校或 OCR。
