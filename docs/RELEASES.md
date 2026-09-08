# 環境與正式發布

| 環境 | 公開網址 | 發布方式 |
| --- | --- | --- |
| 測試版 | https://ntouer-staging.tky-kevintang.workers.dev | `npm run deploy:staging`，可直接迭代；畫面與安裝名稱標示測試版 |
| 正式版（待核准切換） | https://ntouer.stusite.me | 只準備候選版本，使用者明確確認後才能發布 |
| 既有正式入口 | https://ntouer-web.tky-kevintang.workers.dev | 切換前維持服務；保留供回復 |

兩個環境各有 Web／API Worker、D1、KV、登入限流 namespace 與 session 加密 key。Discord 訊息標示環境。測試版不得共用正式 session 或故障注入狀態。根層 Wrangler 設定供本機開發，遠端操作一律指定 `--env`。

## Git 與核准

功能分支 → PR → 必要 `check` 成功 → squash 合併 `main`。main 禁止 force push／刪除，包含管理員；要求分支最新、對話已解決與線性歷史。單人維護的 PR reviewer 數為 0，這不代表正式發布已獲使用者核准。

CI 只驗證，不保存部署 token、不在 main push 或 tag 時自動發布正式版。`npm run deploy` 只部署測試版。測試版可含未提交修改，但 API release SHA 會附 `-dirty`，不能成為正式候選。

GitHub 已啟用 `v*` tag ruleset，禁止更新與刪除已建立的發布 tag，無 bypass actor。

正式候選必須是乾淨且與 origin/main 相同的 commit，GitHub check 通過，測試版已部署相同 SHA。執行 `npm run release:prepare` 產生 `artifacts/release-plan.json`；它只有讀取與產生本機檔案，永遠不部署。核准綁定 commit、遷移、網域切換及回復方案；候選內容改變需重新確認。核准後建立唯一 `vX.Y.Z` tag，禁止搬移或重用已發布 tag。

## 資料版本

已公開版本包含 `ntouer.preferences.v1`（瀏覽器偏好）與 `0001_sessions.sql`（伺服器 session）。`releases/storage-baseline.json` 記錄已發布基線；CI 防止修改舊 SQL。格式變更需新增遷移程式碼及舊版本資料回歸測試，不能以清空使用者資料代替。

瀏覽器由 `src/platform/storage.ts` 管理版本。第一次升級只補上版本標記，保留偏好原文；之後必須先成功轉換資料才更新版本。遇到比程式新的版本停止寫入，以免回退覆蓋新格式。IndexedDB 或未來原生 SQLite 若開始使用，也適用同一發布原則。不得儲存登入機密或學生成績。

測試版未發布的格式可重建，不必保留每次實驗的 migration；只能重建測試資源。要升正式版時，仍須補齊「上一正式版 → 新版」的遷移。已套用正式版的 SQL 不可刪改；優先可向後相容的新增欄位／表。基線更新必須有對應發布紀錄，不能為通過 CI 重算舊 migration hash。

## 核准前準備

1. `npm run types`、`npm run check`、`npm run dry-run`；檢查 GitHub 必要 check。
2. 測試版的健康狀態須來自新鮮的真實 Cron，演練故障已清除。監測演練見 [MONITORING.md](MONITORING.md)。
   另外以授權帳號執行 `node scripts/smoke-auth.mjs https://ntouer-staging.tky-kevintang.workers.dev --require-complete`，只保存去識別結果到 artifacts/smoke-auth.json。候選 SHA 相同且 24 小時內完整成功才通過 release:prepare；不因入口健康而略過登入後資料檢查。
3. 列出 commit、變更、secret／binding、SQL／瀏覽器版本影響與驗證證據。
4. 確認 stusite.me zone active，核對原 DNS 與郵件紀錄。控制台新增網域與註冊商 nameserver 操作由網域擁有者完成；自訂 Worker domain 綁定仍等發布核准。
5. 記錄正式 API／Web 目前版本與 vars、routes、Cron，保留旧 Worker；取得 D1 Time Travel bookmark／必要的受保護備份。備份不可提交 Git。

目前沒有新 SQL，瀏覽器只是採納既有 v1。網址換 origin 後瀏覽器偏好不會自動搬過去，需重新登入／設定；旧 origin 資料不刪除。這是本次發布需明確接受的影響。

## 取得明確核准後才執行

以已核准 SHA checkout，重新確認無差異並 build，操作順序 API → Web：

```sh
npx wrangler d1 migrations apply DB --env production --remote
npx wrangler deploy --env production --var RELEASE_SHA:<approved-sha>
npx wrangler deploy -c edge/wrangler.jsonc --env production
```

Web custom domain 設定為 `ntouer.stusite.me`。驗證 HTTPS、manifest／SW、health SHA、status、授權帳號唯讀登入／同步／登出及手機畫面。首次綁定前若 zone 尚未 active，停止而不改用另一個正式網址。

API 升級含 PUBLIC_WEB_ORIGIN 變更；切換期間舊頁面須重新登入／重新開啟新網址，先安排短暫維護窗口。不要在 API 更新後、Web 尚未成功時宣稱發布完成。

## 回復

若 smoke 失敗，停止發布並回復事先記錄的 API version；確認 PUBLIC_WEB_ORIGIN 等 vars 也回到舊值。`wrangler rollback <version> --env production` 不是資料庫、route 或 secret 備份，逐項核對設定；若 vars 未還原，從上一 commit 的設定重新部署 API。

首次改名為 ntouer 的 Web 沒有歷史可 rollback，保留 ntouer-web 舊入口作回復。新 domain 若已掛上且無法立即修正，解除該新綁定並公告舊入口，不能假設回退 API 就會回復 DNS。之後同名 Web 才使用已記錄的 Web version rollback。不得以刪除 D1／KV／localStorage 回復。SQL採向後相容策略；有不相容遷移時，發布前提供獨立資料回復／修復步驟。
