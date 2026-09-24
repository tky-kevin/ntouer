# 環境與正式發布

## 目前主線：Node 自架

2026-09-24 使用者決定轉向單台 server 的 Node 自架，Cloudflare 專屬容量、配額、Cron 與發布驗收暫緩，恢復該部署目標前重新取證。既有 Cloudflare 服務不在此決策中自動停用或刪除；共用程式仍保留其回歸。Node 的部署／回復見 [NODE-DEPLOYMENT](NODE-DEPLOYMENT.md)，全校量能門檻見 [NODE-CAPACITY](NODE-CAPACITY.md)。

Node 候選須記錄精確 commit、API／Web 映像 digest、目標硬體、環境設定名稱（不含 secrets）、全部必要 CI、Node 容器／負載／實機／授權唯讀驗收及上一版映像／資料備份與復原演練。域名、主機及候選未定，尚不能發布。現有 `release:prepare` 僅適用下方 Cloudflare 流程，不作 Node 核准工具；Node 自動化取證仍列品質待辦。正式部署仍須使用者對候選確認。

通用 `npm run deploy` 已移除；Cloudflare 測試版保留明確的 `deploy:cloudflare`／`deploy:staging` 指令。下面內容保留給 Cloudflare 恢復時使用，不阻擋目前 Node 的開發驗收。

## 暫緩的 Cloudflare 環境

| 環境 | Web | API | 發布方式 |
| --- | --- | --- | --- |
| 測試版 | https://staging.ntouer.workers.dev | https://api-staging.ntouer.workers.dev | npm run deploy:staging，可直接迭代 |
| 正式版（待核准） | https://app.ntouer.workers.dev | https://api.ntouer.workers.dev | 只準備候選，使用者確認後才部署 |

2026-09-08 使用者已明確核准帳號子網域從 tky-kevintang 改為 ntouer；Cloudflare 已完成改名。這會影響同帳號所有 workers.dev 入口，並不代表核准正式程式發布。stusite.me 方案已取消，不需要上層 DNS／nameserver 操作。正式舊程式保留在 ntouer-web、ntouer-api（現為 *.ntouer.workers.dev），版本未更新。

兩環境各有 Web／API Worker、D1、KV、限流 namespace 與 session 加密 key。根層 Wrangler 供本機開發，遠端操作一律指定 --env。測試 Worker 改名後使用新 key，原測試登入會失效；舊 ntouer-api-staging 的 Cron 與兩個舊測試 Worker 的 workers.dev／preview 路由已停用，避免共用測試 KV 的兩個排程同時運作。

## Git 與核准

功能分支 → PR → 必要 check 成功 → squash 合併 main。main 要求最新分支、對話解決、線性歷史，禁止 force push／刪除並包含管理員。單人維護的 reviewer 數為 0，不代表正式發布已取得核准。GitHub v* tag ruleset 禁止改寫／刪除已建立 tag，無 bypass actor。

CI 只驗證，不持有部署 token、不在 main push 或 tag 時發布正式版。npm run deploy:cloudflare 只部署測試版。未提交版本標記 -dirty，不能成為正式候選。正式候選必須是乾淨的 origin/main commit、GitHub check 成功、測試 Web/API 相同 SHA。

PR 依變更範圍分流；main push 與手動 workflow_dispatch 固定全套，兩個必要 job 名稱維持 `check`、`node-selfhost`。正式候選須使用精確 SHA 的全套結果，不能沿用 PR 的文件分流結果；規則與回歸見 [DEVELOPMENT](DEVELOPMENT.md#ci-分流)。

npm run release:prepare 只讀取檢查結果並產生 artifacts/release-plan.json，不部署、遷移或建立 tag。核准綁定精確 SHA、遷移及回復方案；內容改變要重新確認。核准發布後建立唯一 vX.Y.Z tag，不搬移或重用。

工具要求候選精確 SHA 的 GitHub Actions `check` 與 `node-selfhost` 都為 completed／success，會讀取分頁結果；缺失、等待、失敗或其他 SHA 不通過。測試版 API／Web／監測證據須為成功 HTTP JSON 回應；監測必須明確回傳 `stale: false`、`incident: false`、healthy protocol 與 cloudflare-cron trigger。取證逾時、缺欄位或格式錯誤均列 blocker。必需工作清單與 CI job 名稱有回歸核對，新增 CI job 時須同步評估發布門檻。

## 已發布資料版本

已公開格式為 ntouer.preferences.v1 與 migrations/0001_sessions.sql。releases/storage-baseline.json 記錄基線，CI 防止改寫舊 SQL。正式格式變更必須附升級程式與舊資料回歸測試，不能要求清空資料。

localStorage 偏好由 `src/platform/storage.ts` 管理版本，第一次升級只補標記並保留原文；未來先轉換成功才更新版本，拒絕覆寫較新版本。候選的課表、成績與自訂內容保存於 IndexedDB；教務 Cookie／API token 不進 JS 儲存，快照不保存 session 到期資訊。格式、帳密 vault 與備份邊界以 [LOCAL-DATA.md](LOCAL-DATA.md) 為準。

測試版未發布格式可以重建，不必保留每次實驗 migration；但升正式版前仍須補齊上一正式版 → 新版的升級路徑。已套用正式版 SQL 不可刪改；優先向後相容的新增欄位／表。不能為通過 CI 重算已發布 migration hash。

## 核准前準備

第一版乾淨基準必須同時符合以下條件；`release:prepare` 尚未自動檢查全部人工門檻，執行成功不能代替審查：

- [QUALITY.md](QUALITY.md) 無未解 P0／P1；P2 已修復或依 [DEVELOPMENT.md](DEVELOPMENT.md) 列出明確接受的延期與期限。未知的重大風險先調查，不能列成「無問題」。
- [PRODUCT.md](../PRODUCT.md) 驗收、相關桌面／手機／離線、舊資料遷移與回復證據均對應候選；容量與真實裝置尚未驗證的部分明列，不能拿 fake 測試代替。
- 規範與實作無未解矛盾，發布紀錄列出精確 SHA、環境、執行時間、檢查結果、未完成項與接受者；歷史報告只作參考。

1. npm run types、npm run check、npm run build:staging、npm run dry-run；核對 GitHub check。
2. 測試版 Cron 新鮮且無演練故障。實際告警驗證見 MONITORING.md。
3. 執行 node scripts/smoke-auth.mjs https://staging.ntouer.workers.dev --require-complete，保存去識別結果到 artifacts/smoke-auth.json。報告須精確對應候選 SHA／staging Web 目標，passed 與 requireComplete 都為布林 true；checkedAt 沿用工具輸出的 UTC ISO 格式，須為有效日期且距現在 0–24 小時（含邊界）。缺失、無效、未來或過期報告均阻擋。已知不一致格子經明細核對後略過、timetable=partial 是明確允許的結果；成績／校曆仍須回傳，不能用入口健康取代完整 smoke。
4. 列出 commit、secret／binding、SQL／瀏覽器版本影響與回復版本。正式 app/api 是新 Worker，尚需部署及配置兩個 API secrets，不能假設舊 Worker 的 secrets 會自動搬移。
5. 核對當前 ntouer-api／ntouer-web 版本、vars、Cron，保留舊 Worker。SQL 變動才另外準備資料備份／修復方案；不得提交備份或 secrets。

本次新增 `migrations/0002_session_accounts.sql`：為 session 增加 `account_hash` 與唯一索引，以支援同帳號只保留一個 session。既有加密 session 無法安全回填 hash，因此遷移只讓舊的暫時登入憑證到期；使用者需重新登入，但不刪除或重建本機課表、成績、活動、備註與設定。前端保留既有偏好 v1，IndexedDB 本機資料庫已由 v1 保留資料升至 v2，Workspace／備份維持 v1；遷移邊界見 LOCAL-DATA.md。新增 enrolledCourses 與 timetable 狀態是相容的 DTO 欄位，不改 API 版本；另加 profileId 供本機資料分組。更換 origin 需重新登入／設定，舊 origin 的 localStorage 不會自動搬移，也不刪除。

## 使用者確認精確候選後才執行

對核准 SHA 做正式 build。配置新 api Worker 的 DISCORD_WEBHOOK_URL／SESSION_ENCRYPTION_KEY（secret put --env production），確認 DB/KV 為正式資源。

停用舊 ntouer-api 的 Cron（保留 HTTP 與程式作回復），再執行 API → Web：

```sh
npx wrangler d1 migrations apply DB --env production --remote
npx wrangler deploy --env production --var RELEASE_SHA:<approved-sha>
npx wrangler deploy -c edge/wrangler.jsonc --env production
```

app 與 api 只使用 workers.dev，不需要 custom domain 綁定。驗證 Web HTTPS、manifest/SW、API SHA、same-origin API gateway、登入／同步／登出、手機及新 API 真實 Cron。排程變更可能需傳播，不讓新舊正式 Cron 長期同時寫同一 KV。

## 回復

瀏覽器資料庫已升為 IndexedDB v2；Workspace／備份仍是 v1。候選與回復版本都必須保留 v2 `local-store` adapter 和版本衝突保護；不能直接回退到只會 `open(..., 1)` 的程式。遷移只新增 concurrency store，既有工作區、加密帳密與金鑰保留；舊版開啟會安全拒絕，不可用刪資料庫繞過。驗證與被舊分頁阻擋時的處理見 [LOCAL-DATA.md](LOCAL-DATA.md)。

首次 app/api 都是新 Worker，不能對它們假設已有上一版 rollback。保留舊入口 https://ntouer-web.ntouer.workers.dev 與舊 API ntouer-api 作回復；有問題時停止新 api Cron、恢復舊 ntouer-api 的十五分鐘 Cron，將使用者導回舊入口。若需在 app 入口保持服務，可用已核准舊前端 assets，讓 app 的 API service binding 指回 ntouer-api；驗證 same-origin 登入與登出。

之後同名 Worker 發布才以記錄的 version rollback。Worker rollback 不還原 DB、secrets、帳號子網域；不可為回復本專案而再次改整個帳號子網域。資料格式採向後相容；不刪除 D1/KV/localStorage。未來若需資料回復，必須防止重建已撤銷的 session。

回退舊 Worker 可保留 session_accounts 新增欄位，但必須重新登入，且不再保證單帳號 session。候選須附 SQLite／D1 回歸證據，覆蓋資料列保留、舊 session 到期、交易 rollback 與新 session 取代。
