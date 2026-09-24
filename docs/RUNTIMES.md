# Runtime 範圍

Node 自架是目前主部署目標，Cloudflare adapter 保留且專屬部署驗收暫緩；共用 API、教務協定、session 加密及監測邏輯不依賴 Cloudflare SDK。保留標準 Request／Response，不新增 DI 容器、通用資料庫框架或部署框架。

- `backend/runtime/ports.ts`：SessionStore、CaptchaSolver 注入及 Runtime 組合。
- `backend/runtime/cloudflare/`：D1、Workers AI adapter；既有 KV 與限流 binding 符合小型介面，直接注入。
- `backend/index.ts`：Workers fetch／Cron 入口、可信 CF client IP。
- `backend/runtime/node/`：Node HTTP、設定檢查、SQLite session／監測／限流、本機 OCR 與程序生命週期；記憶體 adapter 保留給嵌入式測試。
- `backend/scheduled.ts`：兩種 runtime 共用排程工作；session 清理在監測失敗時仍執行。

`Runtime`／`MonitorEnvironment` 要求 `transport: typeof fetch`；Node 以 `nodeRuntime({ transport })`、Cloudflare 以 `cloudflareRuntime(env, transport)`／`scheduledRuntime(env, transport)` 注入。省略工廠參數時由 runtime 提供預設 fetch 包裝；直接組合 Runtime 的測試必須提供 transport。API 與監測流程沒有自己的全域 fetch 接線，校曆與通知亦沿用注入值；底層獨立 adapter 函式仍可使用其預設 transport。這只改變內部接線，不改公開 API、資料庫或憑證格式。

SessionStore 接收 token hash 與密文；`acquire` 必須原子操作。`update(hash, payload, now, until)` 只有在 session 未撤銷、未到期且仍持有未過期的同一租約時才原子寫入並回傳 true；`release(hash, until)` 只能釋放該租約。memory、D1 與 Node SQLite 共用競爭情境回歸；Node SQLite 另驗證跨連線及重啟。Cookie、30 分鐘期限及加密演算法不因 runtime 改變。Node 不信任 Host、CF-Connecting-IP 或 X-Forwarded-For，來源由 API_ORIGIN 決定，限流使用 socket 位址。

## Node 單機實作

Node.js 24（至少 24.11.0），`npm run dev:node` 綁定 127.0.0.1:8787，預設 SQLite 記憶體模式、監測關閉。登入需要 SESSION_ENCRYPTION_KEY 與 OCR_PYTHON；未設定回傳 503。`npm run start:node` 明確讀取 `.env.node` 並強制 production 檢查：持久化路徑、32-byte base64 key、本機 OCR、HTTPS public origin 缺一即拒絕啟動。環境及 Compose 操作見 [NODE-DEPLOYMENT.md](NODE-DEPLOYMENT.md)。不自動讀取 `.dev.vars` 或其中的授權測試帳密。

SQLite 的 `user_version=1` 是 Node 首版格式，與 D1 migration 分開管理。啟動 transaction 建立 schema，未知較新版本拒絕，不清空或重建資料。`replaceAccount` 在同一 transaction 撤銷舊 session 與新增密文；限流計數與監測狀態也持久化。到期 session 每分鐘清理，不依賴監測開關；30 分鐘授權期限仍在每次操作核對。WAL／FULL synchronous、五秒 busy timeout，只支援本機磁碟。

OCR 使用固定版本 ddddocr、CPU ONNX Runtime 與隨套件安裝的模型；正常啟動先完成模型載入，再開 HTTP port。常駐 Python 子程序經私有 stdin/stdout 接收驗證碼圖片；不開 OCR HTTP endpoint，不傳遞帳密、Cookie 或應用 secrets，不輸出 Python 診斷／辨識內容。圖片最多 256 KiB、2048px 邊長與 1M pixels，輸出最多 256 bytes，每階段 20 秒逾時。OCR_WORKERS 預設兩個常駐模型、最多八個，每個模型同時只辨識一張圖片；工作池飽和回 SERVICE_BUSY，不排隊保存帳密；當機／逾時拒絕當次請求，下一次可重建程序。辨識結果仍由共用登入流程驗證並正常提交給校方，最多三輪。

設定 ENABLE_SCHEDULER=true 後，啟動即探測公開入口，之後每十五分鐘執行，不重疊。設定錯誤拒絕啟動；Discord 未設定時狀態明確標記，不能宣稱已通知。關機停止接收請求與新排程、等待進行中工作，再關閉 OCR 與 SQLite；100 秒期限後強制結束，Compose 給 110 秒退出期。

## 支援邊界

部署限定單機單 API 程序；不支援多副本／NFS、叢集 scheduler 或代理 header 信任。經單一 Caddy 代理的使用者共用該 socket IP 的 NODE_LOGIN_IP_LIMIT，每帳號仍限每分鐘五次；不能透過傳入 header 繞過。NODE_MAX_IN_FLIGHT 限制 HTTP 進行中工作，超限回 503 SERVICE_BUSY／Retry-After，health 仍可查。可調參數的預設值與驗收集中於 [NODE-CAPACITY.md](NODE-CAPACITY.md)，實作以 [config.ts](../backend/runtime/node/config.ts) 為準；不在本文件重複維護數字。設定只是准入上限，仍須在目標機驗收。Secure Cookie 不降級，瀏覽器使用 HTTPS 同源入口。

Caddy 只服務建置好的 PWA 及轉送 API，沒有教務邏輯；Node API 不服務工作目錄或資料庫。`/health` 僅代表 API 存活；`/status` 區分監測未設定、失敗與過期。Node 不會將未登入、未抓到的資料改成 demo；production 禁止 DATA_SOURCE=demo，獨立 demo endpoint 保留。

`npm run check` 檢查四組型別、共用測試及 Node HTTP／儲存／OCR 程序協定回歸，無真實校方請求。`npm run test:node-deploy` 另對已建置的兩個容器驗證隔離網路中的 HTTPS、靜態服務、session 重啟／撤銷、關機及真實本機 OCR。合成 OCR 樣本不等於校方辨識率；公開網域／真實帳號／Discord 驗收須在目標環境另執行。
