# 2026-09-08 實際監測驗證

結果：通過。測試版 ntouer-api-staging，真實 Cloudflare Cron，每分鐘排程。

| 步驟 | UTC 時間 | 連續失敗 | 結果碼 |
| --- | --- | --- | --- |
| 健康基準 | 2026-09-08T06:27:58.414Z | 0 | OK |
| 首次異常，不通知 | 2026-09-08T06:29:58.417Z | 1 | PROTOCOL_MARKERS_CHANGED |
| 第二次異常，Discord 送達 | 2026-09-08T06:30:58.024Z | 2 | PROTOCOL_MARKERS_CHANGED |
| 第三次異常，不重發 | 2026-09-08T06:31:58.184Z | 3 | PROTOCOL_MARKERS_CHANGED |
| 恢復，Discord 送達 | 2026-09-08T06:33:58.242Z | 0 | OK |
| 保持健康，不重發 | 2026-09-08T06:34:58.052Z | 0 | OK |

兩筆 Discord 訊息均透過 message GET 驗證回執、staging 標示及異常／恢復內容，未觸發 mention。重複失敗與再次健康沿用原回執，未重發。KV 故障旗標已清除；傳播期間多一筆失敗亦沒有重複通知。

原始去識別證據見 [JSON](monitoring-validation-2026-09-08.json)。只驗證公開入口，不代表登入、課表、成績正常。本次另發現的登入後課表不一致已列於正式候選阻擋，見 [發布準備](../releases/2026-09-08-preparation.md)。

首次演練曾在 Discord transport 失敗後正確保留 pending，修正後重新執行上述完整序列；沒有把第一次失敗計作通過。核心 35 項測試、兩種 runtime 型別檢查及 production/staging API/Web dry-run 均通過。測試版畫面驗證 1440×1000、390×844、載入、401 登入頁、503 失敗與離線重載。
