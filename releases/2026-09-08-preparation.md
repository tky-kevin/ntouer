# 環境分離候選發布準備（尚未批准）

狀態：只部署測試版；正式 API／Web、DNS 與 custom domain 尚未改動。最終候選 SHA 與測試版一致性由 `npm run release:prepare` 記錄。

發布內容：隔離 staging 資源、公開 Cron 執行證據與告警狀態、Discord 回執驗證、staging-only 故障演練、已發布瀏覽器偏好的無損版本採納、正式發布與 migration 規則。無新增正式 SQL 或 secret；既有 production session key 保持使用。

## 已核對的回復基準

2026-09-08 讀取 Cloudflare deployment history：

| 項目 | 基準 |
| --- | --- |
| 正式 API Worker | ntouer-api |
| API version | 770d7643-d1c3-4a29-862a-6f9e965a5231 |
| 舊 Web Worker | ntouer-web |
| 舊 Web version | e1fe4f13-49b8-4ac6-bd07-9b0d54e17c1d |
| 舊入口／PUBLIC_WEB_ORIGIN | https://ntouer-web.tky-kevintang.workers.dev |
| 新 Web Worker／預定 domain | ntouer / ntouer.stusite.me |
| 正式 DB | ntouer-sessions；只含加密且短期的 session |
| 已發布 SQL | migrations/0001_sessions.sql，禁止改寫 |

核准發布當下再讀一次版本，若與上述不同，更新方案後確認候選。API 回復指定上表 version，核對 vars 回到舊 origin。新 Web 第一次發布沒有舊 version，保留 ntouer-web 作可用舊入口；新域名解除或修復需明確處理，不假設 Worker rollback 自動回退 DNS。

本次沒有資料轉換，不需還原 D1。未來若需 D1 資料回復，不得意外恢復已撤銷 session；維護窗口內應使登入狀態失效並重新登入。瀏覽器 migration 只增加版本標記；舊版仍使用原 ntouer.preferences.v1，不需要清空偏好。

## 發布前尚需完成

- 2026-09-08 測試版唯讀 smoke 登入成功、登出／撤銷成功，但 snapshot 因 `TIMETABLE_CHANGED` 失敗。進一步只讀檢查確認：選課清單有 10 門，課表有 4 節對應的課號／課名不在清單，不能臆填教師或學分。此項是正式發布阻擋；需上游資料一致或有經驗證的協定處理後再跑完整 smoke。公開入口 Cron 健康不解除此阻擋。
- 網域擁有者將 stusite.me 加入 Cloudflare，核對現有 DNS／MX／TXT，完成註冊商 nameserver 設定並等待 active。目前 OAuth 無新增 zone 權限（HTTP 403），未建立 zone。
- 使用者核准精確候選 commit、短暫 origin 切換窗口與上列回復方法，才可部署正式 API → Web/custom domain。
- 網域換 origin 不自動搬移既有 localStorage，需重新登入／設定；舊網址的資料保留。

檢查命令與發布後 smoke 步驟見 [RELEASES.md](../docs/RELEASES.md)。本文件不是正式發布紀錄，也不代表發布核准。
