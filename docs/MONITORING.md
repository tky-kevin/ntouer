# 可驗證監測

Cloudflare Cron → scheduled entry → 共用 monitor → 固定 allowlist 的教務公開登入入口 → KV `protocol:v1` → Discord。Node timer 使用同一核心，runtime 只負責依賴組合。每筆状态保留 run ID、trigger、排程與完成時間，以及最近 12 次結果；Discord `wait=true` 回傳有效 message ID 才視為送達。

`GET /api/v1/status` 公開檢查時間、排程來源、連續失敗、incident、最後通知種類與 stale；不公開 webhook、學生資料或訊息 ID。`coverage` 明列 publicEntry=true、login/timetable/grades=false。HTTP 200 不等於健康，需 HTML 類型和登入結構標記都正常。正式 Cron 為每 15 分鐘；測試版每 5 分鐘以支援演練，呼叫不含登入或 OCR。監測 KV 讀寫失敗時會記錄結構化事件，完成 session 清理後以去識別錯誤拒絕排程，不將未寫入狀態報成成功；staging 演練設定讀取失敗同樣拒絕。

首次失敗只寫狀態；第二次連續失敗通知異常；持續失敗六小時內抑制重複，之後提醒；恢復通知一次。通知失敗保留 pending 並於下次重試。

新鮮度依 `check.checkedAt` 判斷：必須是 producer `toISOString()` 產生的有效 UTC ISO 時間，距 API 現在時間 0–45 分鐘（含邊界）。狀態／時間缺失、格式錯誤、日期溢位、未來或超過期限一律 `stale: true`；此旗標不改寫原本的健康／incident 結果。目前沒有另一個外部監視器保證 Cron 本身停擺時會發 Discord。

## 真實演練

`node scripts/verify-monitoring.mjs --staging` 需 Wrangler 登入與本機 `.dev.vars` 的已授權 Discord webhook。會實際發兩則測試訊息，勿當成單元測試或一般 CI 重跑。

腳本先等待健康的真實 Cloudflare Cron，再寫入測試 KV `monitor-drill:v1`，讓 scheduled runtime 暫加不存在的 HTML marker。仍抓真實公開頁面，不手動寫健康結果、不用 HTTP 模擬 Cron。每筆故障設定有效 10 分鐘，在首次失敗及第二次告警確認後各續期一次，讓五分鐘 Cron 能驗證三次失敗。每階段最多等待 8 分鐘；腳本中斷後最後一次續期最多再存活 10 分鐘，finally 清除；Worker 僅在 staging 接受 15 分鐘內的有效設定，production 完全忽略。KV 傳播可能延遲，驗證依新 run ID 判斷，不以固定睡眠假定成功。

依次驗證首次失敗、第二次告警、第三次抑制、清除後恢復、再次健康不重發。以 Discord GET webhook message 確認兩筆真實回執及環境／通知內容，報告只寫去識別狀態與時間到 `artifacts/monitoring-validation.json`。可審閱的本次證據另存 docs，沒有 webhook 或個資。

核心自動測試使用 fake fetch／KV，覆盖失敗、恢復、投遞重試、回執與演練隔離，不接觸真實服務。KV 是最終一致儲存，不保證通知 exactly-once；若 webhook 成功後程序在寫 KV 前中斷，可能重複。当前單一 Cron 低頻監測接受此限制，日後有硬性 exactly-once 需求才引入更強協調。

Discord transport 使用 `redirect: manual` 並拒絕非成功狀態，不跟隨轉址。保留 HTTP／transport／receipt 的固定錯誤分類，禁止記錄含 webhook 的原始錯誤。

## 歷史證據（不替代候選驗證）

2026-09-08 真實 Worker 演練中，原 `redirect: error` 在發送時拋出 TypeError；改為上述處理後取得實際回執。

2026-09-08 後續帳號子網域經使用者核准改為 ntouer；測試 Worker 改名為 api-staging/staging，舊 ntouer-api-staging Cron 已停用。原演練 JSON 保留當時事實；新名稱驗證另存 monitoring-validation-workers-dev-2026-09-08.json。

既有正式 Cron 亦曾唯讀確認：2026-09-08T06:45:58.066Z，scheduledTime=1788849957000、cron=*/15 * * * *、outcome=ok、version=770d7643-d1c3-4a29-862a-6f9e965a5231，寫入 public-entry healthy/OK。此證據不代表正式 Discord transport 修正已部署；正式程式仍保持原版本。

用量與超限風險估算見 [CAPACITY.md](CAPACITY.md)。
