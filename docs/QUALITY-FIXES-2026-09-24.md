# 品質缺口修復：2026-09-24

承接 [同日稽核](QUALITY-AUDIT-2026-09-24.md) 的 Q-026–Q-030，修復基準為 `3b0452514758edc902f01afda58b14be23dde576`，工作分支 `fix/quality-contracts`。本紀錄描述本機工作樹的修復與驗證，不是已合併或部署的候選證據。

第一版尚未發布；依使用者明確範圍，不新增未公開測試格式的 migration，也不新增舊超限資料恢復機制。沿用現有格式與既有儲存保護，不建立容量例外或寬鬆讀取模式。

## 行為與責任

| 問題 | 原行為 → 修復後 | 責任與回歸 |
| --- | --- | --- |
| Q-026／P1 | 登入 A 後若共用 Cookie 切到 B，訪客內容可能保存到 B → API 回傳本次成功登入的 profileId，client 驗證，登入流程核對後續 session；不符即停止接管、帳密保存與同步 | contracts 擁有回應規則；API 擁有已驗證身份；login-run 擁有一次接管協調。見 [API](../backend/api.test.ts)、[client](../packages/api-client/errors.test.ts)、[登入](../src/lib/login-run.test.ts) |
| Q-027／P1 | 第 2001 個活動可保存卻無法重載，30＋30 個分類合併產生不可讀資料 → 提交前使用共同驗證器檢查格式、owner 和六種集合上限；整筆拒絕，不修改原紀錄或 active-owner，保留編輯草稿；同步停止且不發布無效工作區 | workspace-model 擁有資料規則；workspace-write 擁有提交前檢查；local-store 保有單一交易、版本及世代。見 [寫入](../src/platform/workspace-write.test.ts)、[登入合併](../src/lib/login-run.test.ts)、[同步](../src/lib/sync.test.ts) |
| Q-028／P2 | 合法大型中文備份可匯出但被檔案 5 MiB 門檻拒絕，parser 又採不同單位 → 移除兩個本機大小門檻；檔案與字串皆驗證相同格式、欄位及集合規則，大型內容可完整往返 | 純模型管理備份，LocalDataTools 只管理檔案選取、預覽及確認。見 [模型](../src/platform/workspace-model.test.ts)、[生命週期](../src/lib/lifecycle.test.ts) |
| Q-029／P2 | node-selfhost 失敗或監測缺欄位仍可產生無 blocker 計畫 → 要求精確 SHA、GitHub Actions 來源、所有必需工作 completed／success；嚴格核對監測值與 HTTP JSON，取證失敗產生 blocker | release-evidence 擁有純判定；prepare-release 只取證及寫計畫。見 [發布 CLI 回歸](../scripts/prepare-release.test.mjs)，含分頁、衝突結果、逾時、無效 JSON 與 CI 工作清單核對 |
| Q-030／P2 | 概況計入 150 分而分析排除 → DTO／備份拒絕負值及大於 100 的正式／暫存分數，概況與分析共用有效正式成績選擇 | contracts 擁有分數範圍；grades 擁有正學分且有效正式分數的共同篩選。見 [成績](../src/lib/grades.test.ts)、[模型](../src/platform/workspace-model.test.ts) |

UI 與 Bootstrap 仍擁有草稿、目前工作區及操作世代；沒有把教務邏輯放進平台儲存，也沒有為這批修復建立新的通用框架。原有不同分頁的版本比較仍在同一 IndexedDB transaction 執行，驗證層不重新採納版本來繞過衝突。

## 驗證

- `npm run format`、`npm run check` 通過：293 項測試、四組 TypeScript、格式、相依方向、既有 migration 基線與 PWA 建置。
- 全部 17 份瀏覽器腳本在 Windows Edge 通過；使用 `PLAYWRIGHT_CHANNEL=msedge node scripts/test-browser.mjs`，涵蓋既有載入、失敗、離線、跨分頁、匯入與同步流程。
- 新增 [品質邊界瀏覽器回歸](../scripts/verify-quality-boundaries-browser.js)，在 1366×900／399×799 驗證活動超限提交被拒絕且草稿保留、重載仍可使用、超過 5 MiB 的中文備份預覽／匯入／重載，以及登入身份不符時不接管、不同步。檢視桌面與手機截圖。
- 六種集合逐一測試剛好上限可保存、超過一筆時讀取／寫入／匯入一致拒絕、原紀錄不變、減少項目後可重試。訪客與帳號各 30 分類的真實模型／fake IndexedDB 交易回歸確認合併拒絕後兩邊仍各有 30 筆。

測試與瀏覽器均使用合成資料／transport，不含真實帳密，不呼叫校方或 Discord。本機暫存執行結果在 ignored `output/quality-check.log`、`output/quality-targeted.log` 與 `output/playwright/quality-full-results.json`；可追蹤的測試程式是重現依據，不依賴暫存產物才能驗證。

## 相容性與交付限制

成功登入新增 profileId，不改 API v1 路徑。Cloudflare／Node 共用 API 接線與標準 hash 能力，未引入平台專屬 API 或變更 runtime 組合；部署仍需 API → Web。舊 Web 可忽略新增欄位；新版 Web 若連到尚未更新的 API，會因缺少登入身份而拒絕接管，不能改成默認接受。

IndexedDB v2／Workspace v1／備份 v1 不變，未新增 SQL 或瀏覽器 migration，也沒有舊超限資料特例。工作區仍按相同 schema 讀寫；備份沒有固定檔案大小門檻，JSON 解析仍受裝置記憶體限制。遠端 API 的大小／timeout 限制未改。

Workers config、binding、secret 及監測部署設定未改，本輪沒有重跑 types 生成、四組 deploy dry-run 或容器整合。尚未推送或取得本次遠端 CI 證據，未部署，也未登入真實帳號驗證。R-001–R-004 的候選、容量、真實裝置及跨學期驗收仍依 [QUALITY.md](QUALITY.md) 待辦，不能以本輪本機結果視為正式發布核准。
