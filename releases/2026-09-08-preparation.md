# 2026-09-08 候選發布準備（尚未批准）

> 歷史紀錄：以下是當時候選，不是目前第一版的發布清單。後續已有 IndexedDB 與 `0002_session_accounts.sql` 變更；舊「無 SQL／無成績持久化」敘述不適用。現行規則見 [RELEASES](../docs/RELEASES.md)，待辦見 [QUALITY](../docs/QUALITY.md)；課表分頁判斷的後續更正見 [PROTOCOL](../docs/PROTOCOL.md)。

正式目標：app.ntouer.workers.dev / api.ntouer.workers.dev；測試版：staging.ntouer.workers.dev / api-staging.ntouer.workers.dev。使用者已核准且完成帳號子網域改名，正式程式仍不部署。stusite.me 方案取消。

候選包含環境隔離、可驗證 Cron／Discord、正式 Git／部署／migration 規則，以及教務已知的選課清單／課表不一致處理。精確候選 SHA、CI 與測試版一致性由 npm run release:prepare 記錄。

## 已核對的回復基準

| 項目 | 基準 |
| --- | --- |
| 舊正式 API | ntouer-api |
| API version | 770d7643-d1c3-4a29-862a-6f9e965a5231 |
| 舊正式 Web | ntouer-web |
| Web version | e1fe4f13-49b8-4ac6-bd07-9b0d54e17c1d |
| 帳號改名後的舊入口 | https://ntouer-web.ntouer.workers.dev |
| 舊正式 Cron | */15 * * * * |
| 正式 DB／已發布 SQL | ntouer-sessions / 0001_sessions.sql |

核准發布當下再讀版本；不同則更新方案。app/api 首次部署没有舊 version，保留上述舊程式／入口作回復。正式新舊 Cron 切換與 service binding 回復見 docs/RELEASES.md。不得為回復本專案而再次改整個帳號子網域。

本次無 SQL 變動、無學生成績持久化；偏好 v1 僅補版本標記。新 api Worker 需要配置兩個 secrets，尚未執行；不能假設 Worker 改名自動複製 secrets。

## 課表已知異常的處理

此前唯讀驗證發現四個課表格子不在選課清單。使用者確認是教務系統已知問題：修課依選課清單；時段依課表；不一致時沿用登入 session 唯讀查課程詳情，以開課序號或課碼／班別對回選課清單。仍對不上才略過格子並記錄不含個資的結構化異常。

已加入去識別 fixture 與回歸測試：保留無時段的已選課、同一明細去重、錯誤／未選課／歧義時略過、登入過期仍拒絕、格子略過不影響成績／校曆。公開回傳 timetable=partial 與略過數量；不假填教師／學分，也不把無關格子當成已選課。

最終授權 smoke 與 release:prepare 結果另存 artifacts。正式發布仍須使用者對精確 SHA 和回復方案明確確認。

測試版實際驗證：10 門已選課、26 個已知時段、4 個明細仍無法對應的格子略過，115-1 至 113-1 共五學期成績與 47 筆校曆成功；登出撤銷回 401。手機 390px／桌面 1440px 以合成資料確認部分課表提示、無時段已選課仍列入清單。41 個自動測試與四個 Worker dry-run 通過。新 api-staging 的實際 Cron／Discord 再驗證見 docs/monitoring-validation-workers-dev-2026-09-08.json。
