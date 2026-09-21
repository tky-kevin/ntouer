# 可驗證監測

Cloudflare Cron → scheduled entry → 共用 monitor → 固定 allowlist 的教務公開登入入口 → KV `protocol:v1` → Discord。Node timer 使用同一核心，runtime 只負責依賴組合。每筆状态保留 run ID、trigger、排程與完成時間，以及最近 12 次結果；Discord `wait=true` 回傳有效 message ID 才視為送達。

`GET /api/v1/status` 公開檢查時間、排程來源、連續失敗、incident、最後通知種類與 stale；不公開 webhook、學生資料或訊息 ID。`coverage` 明列 publicEntry=true、login/timetable/grades=false。HTTP 200 不等於健康，需 HTML 類型和登入結構標記都正常。正式 Cron 為每 15 分鐘；測試版每 5 分鐘以支援演練，呼叫不含登入或 OCR。監測 KV 讀寫失敗時會記錄結構化事件，完成 session 清理後以去識別錯誤拒絕排程，不將未寫入狀態報成成功；staging 演練設定讀取失敗同樣拒絕。

首次失敗只寫狀態；第二次連續失敗通知異常；持續失敗六小時內抑制重複，之後提醒；恢復通知一次。通知失敗保留 pending 並於下次重試。

新鮮度依 `check.checkedAt` 判斷：必須是 producer `toISOString()` 產生的有效 UTC ISO 時間，距 API 現在時間 0–45 分鐘（含邊界）。狀態／時間缺失、格式錯誤、日期溢位、未來或超過期限一律 `stale: true`；此旗標不改寫原本的健康／incident 結果。外部監測已啟用，真實投遞見[啟用紀錄](EXTERNAL-MONITORING-ACTIVATION-2026-09-22.md)；驗收狀態追蹤於 [Q-004](QUALITY.md)。

## 外部監測

[GitHub Actions 工作流程](../.github/workflows/external-monitor.yml) 在 Cloudflare 之外，每小時 UTC 第 7／37 分鐘檢查已部署的 staging Web／API 與舊正式 ntouer-web／ntouer-api。目標 allowlist 位於 [external.ts](../backend/monitoring/external.ts)；新 app／api 尚未發布，正式切換時必須以 PR 更新目標、重跑唯讀檢查，舊入口退役時移除。流程只在 main 執行，不部署、不持有 Cloudflare token、不登入教務。

- 同時檢查四個入口的 `/api/v1/health` 與 `/api/v1/status`，要求正確 API envelope、service、健康狀態及 public-entry scope；staging 另要求 channel 與新鮮的 cloudflare-cron 完成紀錄。舊正式版本沒有這些新欄位，僅驗證既有契約。
- 自行以執行器時間套用同一 45 分鐘規則，不只相信 `stale: false`。每個端點逾時 10 秒、回應上限 32 KiB、拒絕轉址，失敗最多再試一次；仍失敗才告警。報告只留固定目標 ID、錯誤分類與檢查時間。
- 所有目標合為一個 incident，六小時內抑制重複；全部恢復才送一次恢復通知。Discord 有有效回執才更新通知狀態，投遞失敗下次重試；未送達 incident 不產生恢復通知。異常或投遞失敗讓工作以失敗結束。
- CLI 擁有本機通知狀態，工作流程以 Actions cache 保存 v1 狀態，序列執行避免同時覆写。快取遺失／被逐出可能重複告警或遺失恢復通知；通知後保存前中斷也可能重複，不保證 exactly-once。損壞／未來狀態拒絕執行，由維運調查後刪除該監測 cache 並重新檢查，不能默認健康。

[GitHub 排程可能延遲或漏跑](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)，因此 30 分鐘輪詢不是固定告警時限；理想條件下不可達約 30 分鐘內、Cron 停擺約 75 分鐘內發現，另加執行與排程延遲。維運每週及候選凍結時核對最近兩次排程與 Actions 額度／執行權限；超過 90 分鐘無完成紀錄須手動執行唯讀檢查並調查。GitHub／Discord 同時不可用仍需人工追查；需要硬性時限時應改用有對應 SLA 的外部服務。[Cache 有逐出機制](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#usage-limits-and-eviction-policy)，不能作持久事件帳本。

啟用與驗收由維運維護者在第一版候選前完成：

1. `npm run monitor:external -- check` 唯讀驗證；沒有 webhook 也可執行，報告為 `artifacts/external-monitor-report.json`。將已通過 CI 的工作流程經 PR 合併至 main；合併不會啟用通知或部署。
2. 取得上傳告警 secret 與發送演練訊息的授權後，配置 GitHub repository secret `EXTERNAL_MONITOR_WEBHOOK_URL`，並設 repository variable `EXTERNAL_MONITOR_ENABLED=true`。Webhook 僅供受信任的 main 工作流程使用，不寫入指令、cache、artifact 或日誌。
3. 手動執行 `External monitor` 的 `check`，再執行 `drill`；後者以 synthetic 故障／恢復各發一則標有「演練」的真實 Discord 訊息，不更動服務、Cron 或正式通知狀態。需保存執行 URL／SHA、兩筆有效回執及 Discord API 讀回原訊息的去識別驗證結果；這僅驗證投遞，不冒充真實停機。
4. 確認兩次實際 `schedule` 執行成功、通知狀態 cache 成功保存／還原，連同核心故障／恢復回歸證據才關閉 Q-004。停用時設 `EXTERNAL_MONITOR_ENABLED=false`，唯讀 `check` 仍可手動執行。

本機 `node scripts/external-monitor.mjs monitor`／`drill` 會送訊息，須提供上述環境變數及操作授權，不能當一般測試。自動測試見 [external.test.ts](../backend/monitoring/external.test.ts)，不發真通知。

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
