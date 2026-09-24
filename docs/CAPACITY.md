# Cloudflare 用量估算（2026-09-15）

2026-09-24：使用者已決定 Node 自架優先，本文件保留歷史估算，Cloudflare 專屬驗收暫緩。現在的容量目標與驗收以 [NODE-CAPACITY.md](NODE-CAPACITY.md) 為準；恢復 Cloudflare 部署前重新核對方案、額度與價格。

結論：五分鐘 staging Cron 可消除本專案監測必然超出免費 KV 寫入額度的問題；不代表登入／同步 CPU、OCR 或整個帳號一定不超限。以下是依程式與官方額度計算，不是實測帳單。account-settings 只回傳 default_usage_model=standard，不能據此判定訂閱 Free/Paid；未取得全帳號每日總用量及 CPU 分位數。

## 固定監測成本

假設僅有一個正式十五分鐘 Cron、一個測試五分鐘 Cron，舊重複排程停用；每次成功寫一個 protocol:v1。讀取失敗會提早停止，以下按正常運作計算。

| 每日項目 | 正式 | 測試 | 合計 |
| --- | ---: | ---: | ---: |
| Cron／公開入口 GET | 96 | 288 | 384 |
| KV 狀態寫入 | 96 | 288 | 384 |
| KV 讀取（測試含演練 key） | 96 | 576 | 672 |
| D1 到期 session 清理查詢 | 96 | 288 | 384 |
| OCR | 0 | 0 | 0 |

原一分鐘測試排程寫入 1,440 + 96 = 1,536 次／日，是免費 1,000 次的 153.6%。現在 384 次／日，占 38.4%，減少 75%，剩餘 616 次供同帳號其他專案、CLI 與演練共用。每月 30 天約 11,520 次寫入、20,160 次基本讀取；免費額度按日重置，不能把月餘額挪到單日。

一次完整演練新增 3 次故障 key 寫入、1 次刪除，另有每 15 秒一次狀態讀取（25–30 分鐘約 100–120 次）；健康狀態寫入已包含在 Cron 中。各階段有上限，沒有無限續期。API /status 每次請求再加一次 KV 讀取，沒有快取；其他專案也共用額度。接近 800 寫／日應檢查是否有重複 Cron，而非只吞掉配額錯誤。

取捨：第二次失敗才告警，測試偵測約 5–10 分鐘、正式約 15–30 分鐘，加上執行／傳播延遲；恢復通常在下一次排程。stale 仍為 45 分鐘，不能當成即時 Cron 停擺告警。

## 使用者流量

- Workers Free：100,000 requests／日，單次 CPU 10 ms。CPU 不包含等待校方或 AI 的網路時間，但 HTML 解析、Cookie、加解密都算；減少一次 Cheerio 解析不代表已滿足 10 ms。同步要解析多個學期與課表，CPU 仍屬高風險，需 Cloudflare 實際 CPU p50/p95/p99、exceededCpu 計數才能確認。Node 測試時間與 dry-run 不能證明線上 CPU 合格。Paid 的預設 CPU 額度較高，但不是自動保證不超限；本次沒有更改方案或購買服務。
- API 經 Web service binding 轉送，同一次 service-binding chain 不應簡單當成兩個計費請求；Web 自身執行的頁面請求仍要計入。每天 1,000 次「登入→同步→登出」至少 3,000 次 API 請求，加頁面、更新與其他專案；純靜態資源與實際 Worker routing 的計費需分開看。
- D1 Free：5,000,000 rows read／日、100,000 rows written／日。一次成功登入插入一列、每次同步更新三次（鎖定、Cookie、解鎖）、登出或到期刪一列：基本約 5 次列異動／完整使用流程。索引維護另計，不能把 SQL 次數直接當帳單列數。以每流程約 10 rows written 作規劃餘量，1,000 流程／日約 10,000，仍低於 100,000；實際以 D1 meta.rows_read/rows_written 驗證。過期查詢使用 sessions_expiry 索引，空清理不是每次固定寫一列；30 分鐘 session 到期且定時刪除，沒有持久化成績或課表。

## OCR 才可能先吃完每日免費量

Workers AI 免費 10,000 neurons／日。當前 gemma-4-26b-a4b-it 價格為每百萬 input tokens $0.10、output tokens $0.30；依 $0.011／1,000 neurons 換算，單次約 0.00909 × input tokens + 0.02727 × output tokens。圖片也會占 input tokens，不能只數提示文字；目前沒有實測 token usage，因此以下僅為情境估算。

| 假設單次 OCR | neurons／次 | 全帳號每日約可 OCR 次數 | 每登入都用滿 3 次時約可登入次數 |
| --- | ---: | ---: | ---: |
| 1,000 input + 16 output tokens | 9.53 | 1,049 | 349 |
| 2,000 input + 16 output tokens | 18.62 | 537 | 179 |
| 2,000 input + 256 output tokens（目前輸出上限） | 25.16 | 397 | 132 |

平均重試次數若為 a，登入容量約為 10,000 ÷ 單次 neurons ÷ a，還要扣其他 AI 用量；這不是宣稱可支援的用戶數。每次登入最多三次辨識，重新登入會再消耗；IP／帳號每分鐘五次只防短期濫用，無法保證全帳號日額度。測試小量使用的 KV／D1 較安全，但數百次每日登入就可能先碰 OCR 免費量，單次 CPU 則連一名使用者也可能超限。

## 合併與部署後觀察

本次只完成程式修正與 fake provider 測試，未將估算當成線上驗證。部署新 staging 後，應核對实际 */5 排程、24 小時 KV 寫入是否符合約 288（另加正式 96）、API CPU 分位數與資源錯誤、OCR 平均 usage 和重試率；無需記錄圖片、辨識內容、Cookie 或帳密。只有確認全帳號其他專案用量後才能承諾剩餘容量。

## 官方依據

- [KV pricing](https://developers.cloudflare.com/kv/platform/pricing/)：免費 reads 100,000、writes 1,000／日；CLI／REST 也計量。
- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) 與 [pricing](https://developers.cloudflare.com/workers/platform/pricing/)：請求、CPU 與 service binding 計費。
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)：列讀寫額度與索引寫入。
- [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) 與 [Gemma model](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/)：neurons 免費量與模型 token 價格。
