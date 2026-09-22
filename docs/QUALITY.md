# 第一版品質待辦

2026-09-21 起的文件與程式核對結果，更新至 2026-09-22；跨層盤點見 [軟體工程稽核](ENGINEERING-AUDIT-2026-09-22.md)，後續日期／學期專項見 [跨日與跨學期稽核](DATE-TERM-AUDIT-2026-09-22.md)。盤點包含關鍵資料流、工具鏈及指定情境重現，不是所有模組的窮盡驗證，也不是發布通過報告。分級與延期規則見 [DEVELOPMENT.md](DEVELOPMENT.md)，未解與已修項目分列如下。

## 候選前處理

| ID／等級 | 證據與影響 | 負責角色／期限 | 關閉條件 |
| --- | --- | --- | --- |
| — | 目前已登錄的 Q-001–Q-025 均已關閉；候選整版驗收與跨學期其餘範圍見下方 R 項目 | 發布維護者／第一版候選前 | 不代表全專案無缺陷或已獲正式發布核准 |

上述沒有已接受的延期。承接問題的 PR 必須指明實作者、ID、測試與關閉證據；未承接仍由列出的維護角色負責候選檢視。

2026-09-22 責任邊界覆核：Q-002 的頁面／偏好、Q-003 的一次同步與 Q-012 的登入接管已依其範圍完成。另核對 `Bootstrap` 的操作互斥／世代、`runSync` 的帳號與保存邊界、`local-store` 的原子版本核對，以及 API／session／教務 adapter 的相依分工；本輪未確認其他需列管的責任交纏，不代表全專案逐模組稽核或候選整版驗收已完成。

上段是先前覆核範圍；後續跨層稽核新增 Q-013–Q-017，不撤銷既有修復，但不能沿用先前敘述推定目前已無問題。

## 已修復

**Q-024／P2（2026-09-22）**：Node 後端維護者在單機自架補齊時確認，舊入口只有啟用公開監測才會 prune session；預設關閉監測會讓過期密文持續留在程序記憶體。已將維護生命週期獨立，每分鐘清理，與監測開關分離。第一版候選前關閉；[生命週期回歸](../backend/runtime/node/lifecycle.test.ts) 覆蓋關閉監測仍清理、停止後不再執行、工作不重疊及等待進行中工作。

**Q-025／P2（2026-09-22）**：Node HTTP transport 的 400／413／500 原本沒有 API error envelope／requestId，400 也缺 no-store，客戶端無法依共同錯誤契約呈現或追蹤。Node 後端維護者已統一傳輸錯誤回應並拒絕模糊 request-target；第一版候選前關閉。[HTTP 回歸](../backend/runtime/node/runtime.test.ts) 覆蓋 oversized input、異常路徑、錯誤碼、no-store 與相同 requestId。沒有更改共用教務 parser。

Node 自架範圍與目標環境驗收見 [部署指南](NODE-DEPLOYMENT.md)；上述修復與合成測試不能當作真實帳號、公開域名或通知已驗收的證據。

**Q-023／P2（2026-09-22）**：後端維護者於校曆目錄接線時實查 114-2，確認舊 parser 只讀 table row 標題，拒絕校方將標題放在外部 p／div 的歷史公告。已支援外部完整標題、保留請求學期匹配；附公開去雜訊 fixture 與兩期不混用回歸。關閉條件為既有 115 及外部標題 114 回歸通過；納入本次第一版候選前修復，來源及驗證見[跨學期更新紀錄](SEMESTER-REFRESH-2026-09-22.md)。

**Q-004／P2（2026-09-22）**：已核對兩次 `event=schedule` 成功執行及 cache 還原／保存。[排程與交付證據](STAGING-QUALITY-DELIVERY-2026-09-22.md)；先前 Discord 投遞與讀回證據沿用[啟用紀錄](EXTERNAL-MONITORING-ACTIVATION-2026-09-22.md)。沒有再次發送演練訊息。

**Q-013–Q-022（2026-09-22）**：10 項程式／工具鏈問題已修復；含 2 項 P1、7 項 P2、1 項 P3。完整行為、責任、相容性與驗證範圍見 [本輪修復紀錄](QUALITY-FIXES-2026-09-22.md)。

| ID／原等級 | 修復與可觀察結果 |
| --- | --- |
| Q-013／P1 | 巢狀 DTO 共用驗證，錯誤備份於保存前拒絕；已有受損紀錄可匯出、恢復，不再持續空白 |
| Q-014／P2 | 真實台北時鐘、瀏覽日期及 demo 分離；跨日／前景校正，本月／本週使用今日 |
| Q-015／P2 | client 依 section／學期驗證回應，保存 requestId，合併採欄位白名單 |
| Q-016／P2 | 固定 Playwright 版本，15 份合成瀏覽器情境可單一命令執行，CI 入口與失敗產物已接線 |
| Q-017／P3 | 語法樹檢查含 edge／contracts，相依違規負例及 service binding 正例納入 npm test |
| Q-018／P2 | 失效課表學期立即回復一致選擇，有效歷史選擇保留 |
| Q-019／P1 | 未回傳成績保留最後已知資料並標記本次狀態；正常回應可取代舊成績 |
| Q-020／P2 | 首頁／課表／校曆標明 live／副本／未知／不可用，保留來源及核對日期 |
| Q-021／P2 | 舊倒數 ID 與明確空選擇在換學期／重載時一致；新預設僅初始化一次 |
| Q-022／P2 | 只有自訂課程的舊學期可選取、檢視及離線編輯，明示未取得教務課表 |

原修復輪 `npm run check` 通過 251 項測試、四組型別與建置；15 份瀏覽器回歸於 Windows Edge 通過。新資料邊界與午夜排程有獨立測試，舊 v1 備份／偏好採納回歸保留。後續 PR #12 已通過遠端 Chromium CI 並部署測試版，見[交付證據](STAGING-QUALITY-DELIVERY-2026-09-22.md)。真實裝置與 R-001–R-004 候選驗收仍待完成。


**Q-012／P2（2026-09-22）**：[guest-workspace.ts](../src/lib/guest-workspace.ts) 管理純訪客合併與衝突優先序；[login-run.ts](../src/lib/login-run.ts) 管理一次登入、身份確認、工作區接管、帳密保存選擇及同步交接。Bootstrap 保留互斥／世代、React 狀態與平台接線；核心可用 fake API／儲存獨立測試，沒有將整包元件 state 搬成 hook。

瀏覽器先在舊版重現目標 workspace 保存失敗卻已切換 active-owner；新流程將兩者放在同一 transaction，保存成功才發布畫面並啟動一次同步，失敗後重試仍能帶入訪客資料。保留既有帳號衝突優先序、取消裝置驗證不降級、單次重登與帳號隔離；IndexedDB v2／Workspace v1 格式不變。

證據：[合併規則](../src/lib/guest-workspace.test.ts) 5 項及[登入接管](../src/lib/login-run.test.ts) 12 項回歸，包含失敗／重試、身份不符、過期工作、保存等待與實際 local-store 交易衝突回滾。[登入工作區瀏覽器回歸](../scripts/verify-login-workspace-browser.js) 通過 1366×900／399×799 的載入、重複提交、保存失敗、離線重試、合併優先序及重載保留，並檢視截圖；既有 session 恢復與歷史同步兩份瀏覽器回歸亦通過。`npm run check` 通過 231 項測試、四組型別、格式／相依／migration 與 PWA 建置。全部使用本機 synthetic 資料／transport，未登入校方、推送或部署。

**Q-011／P2（2026-09-22）**：瀏覽器重現偏好讀取拒絕後按鈕卡住、沒有錯誤提示；完整匯入另重現舊畫面的副作用在重載前覆蓋匯入配色／倒數。[import-backup.ts](../src/lib/import-backup.ts) 現統一讀寫、工作區提交與失敗復原，注入儲存及提交介面；UI 以 finally 解除忙碌、保留預覽並阻擋重複確認。提交成功後直接重載，不先將工作區交給舊畫面。復原失敗有專屬錯誤碼；原本不存在的設定以受版本保護的 remove 還原，格式沿用 v1。

證據：[匯入核心回歸](../src/lib/import-backup.test.ts) 11 項，加 1 項平台 remove 回歸；涵蓋讀寫拒絕、精確復原、復原本身失敗、等待提交、重試及保留已觀察到的其他分頁設定。[匯入瀏覽器回歸](../scripts/verify-backup-import-browser.js) 通過 1366×900／399×799 的預覽保留、錯誤提示、忙碌／重複確認、離線重試及配色／倒數／活動重載。`npm run check` 通過 187 項測試、四組型別、格式／相依／migration 與建置；本機編輯及登入恢復瀏覽器回歸通過。僅 synthetic 資料／transport，未推送或部署；兩種儲存的復原限制見 [LOCAL-DATA.md](LOCAL-DATA.md)。

**Q-002／P2（2026-09-22）**：`App` 保留頁面組合與導覽，首頁／成績／設計系統各自管理呈現；[preferences.ts](../src/lib/preferences.ts) 定義純解析、選擇規則及可注入儲存，[use-preferences.tsx](../src/lib/use-preferences.tsx) 管理已套用偏好與保存結果，[use-theme.tsx](../src/design-system/use-theme.tsx) 管理 DOM。常用功能／倒數編輯器擁有草稿，只在儲存時交回結果；設定、刪除確認與詳情各自封裝操作，沒有把整包 App state 搬進萬用 hook。v1 格式與既有視覺保留。

一併修正已選空倒數在重載後被預設值覆蓋，以及校曆延遲載入時蓋掉已存選擇。[偏好回歸](../src/lib/preferences.test.ts) 新增 15 項，涵蓋 v1 遷移往返、無效輸入、延遲活動、空選擇、主要倒數及儲存失敗。[偏好瀏覽器回歸](../scripts/verify-preferences-browser.js) 先在舊版重現空選擇缺陷，修正後通過 1366×900／399×799 的草稿取消、排序、保存／刪除失敗、重載與離線；[載入回歸](../scripts/verify-app-loading-browser.js) 驗證等待、503、空成績及重複更新防護。

本輪 `npm run check` 通過 175 項測試、四組型別、格式／相依／migration 及 PWA 建置；七份瀏覽器腳本通過（偏好、載入、頁面狀態、淺色主題、本機編輯、雙分頁／刪除、登入恢復），並檢視桌面／手機截圖。全部使用 synthetic 本機資料／transport，未推送、部署或登入校方。新發現的匯入錯誤邊界列 Q-011，未混同本次已修證據。

**Q-010／P2（2026-09-22）**：工具鏈維護修補 [GHSA-rgj7-g3m4-5g8c](https://github.com/advisories/GHSA-rgj7-g3m4-5g8c)。上游列為高嚴重度，涉及 sharp 處理不可信 HEIF／AVIF，在特定 glibc Linux 環境可能執行任意程式。專案靜態核對未發現 Images binding 或 `cf.image` 轉換呼叫；圖示腳本只讀 repository PNG 且原已使用 sharp 0.35.4，教務驗證碼不經 sharp。因此依目前可達性列專案 P2，仍於候選前修補，不以 devDependency 豁免。

Wrangler 4.129.0 → 4.136.1、Miniflare → 5.20260921.0-alpha，間接 sharp 統一為 0.35.4；同步更新其 workerd／Workers types 相依，未使用 override。`npm ci` 重建後 `npm audit` 為 0 項通報（修補前同一相依鏈共 3 項 high）。型別生成、`npm run check`、staging build 及 API／Web × production／staging 四組 deploy dry-run 通過。此為本機工具鏈證據，未執行漏洞利用或部署。

**Q-009／P2（2026-09-22）**：後端維護將新鮮度規則收斂於 [health.ts](../backend/monitoring/health.ts) 純函式，API 只讀取狀態及呈現結果。只有有效、標準 UTC ISO 時間且距現在 0–45 分鐘才非 stale；缺失、型別錯誤、日期溢位、未來及逾期均拒絕，不改寫健康／incident 結果。規則見 [MONITORING.md](MONITORING.md)。

證據：[API 回歸](../backend/api.test.ts) 新增 18 項情境，修補前 13 項失敗、修補後全部通過；包含正負 1 毫秒邊界、缺失 check 與異常狀態保留。本輪 `npm run check` 通過全部 160 項測試、格式／相依／migration、四組型別及 PWA 建置。未呼叫真實教務或 Discord；外部監視器缺口 Q-004 仍待處理。

**Q-008／P1（2026-09-21）**：以相同 IndexedDB 工廠、兩個獨立頁面實例重現舊版「後寫覆蓋」及「刪除後復寫」，回歸先確認失敗後修復。[local-store.ts](../src/platform/local-store.ts) 在同一 transaction 核對每筆版本及清空世代；衝突整筆回滾、不重設讀取版本，帳密移除保留版本墓碑，裝置提示結束再驗證。同步衝突停止且不發布結果，所有本機編輯器傳遞明確原因並保留表單。

證據：[storage 回歸](../src/platform/local-store.test.ts) 覆蓋同時寫入、不同帳號、回滾、舊分頁／帳密復寫、v1 資料與不可匯出 CryptoKey 保留、升級阻擋及舊版本拒絕；[同步回歸](../src/lib/sync.test.ts) 覆蓋衝突停止及晚完成工作不發布；[雙分頁瀏覽器腳本](../scripts/verify-local-concurrency-browser.js) 驗證 1366×900／399×799、升級、表單保留、刪除與重新載入後離線保存。IndexedDB 升到 v2，Workspace／備份仍 v1；回復版本須保留 v2 adapter，詳見 [LOCAL-DATA.md](LOCAL-DATA.md)。

本輪完成驗證：`npm run check` 通過 142 項測試及完整型別／格式／相依／migration／建置檢查；Playwright 的雙分頁、編輯器 CRUD／容量不足／離線、登入恢復與歷史同步四份腳本通過。僅使用 synthetic 本機資料，未推送或部署。

**Q-005／P1（2026-09-21）**：session 回傳前的先讀後寫留下撤銷空窗，且舊工作可釋放後續租約。現由 D1／memory 的原子條件寫入核對撤銷、硬期限和租約，解鎖同樣核對所有權；遲到的 GET／上游過期不再清掉新登入 Cookie。[共用 storage 回歸](../backend/runtime/session-contract.ts) 覆蓋到期邊界、租約接替與撤銷；[API 回歸](../backend/api.test.ts) 控制最後提交前撤銷及舊回應與新登入的順序。未改動既有 migration。

**Q-006／P1（2026-09-21）**：歷史課表未帶帳號識別，且同步可在途中採用其他帳號。API 現統一附 profileId，Web 固定本次 owner，缺失／不符即停止、不保存、不自動重登。同步不再寫 active-owner；同分頁保存與登入／同步互斥，舊探索工作也不能採用帳號。[同步回歸](../src/lib/sync.test.ts) 與[瀏覽器回歸](../scripts/verify-history-sync-browser.js) 覆蓋錯帳號、缺身份、舊工作及離線快取保留；[v1 備份回歸](../src/platform/workspace-model.test.ts) 證明舊歷史資料仍可讀、新身份欄位需匹配。沿用 v1，先更新 API 再 Web。

**Q-003／P2（2026-09-21）**：已將一次同步的協調抽至 [sync-run.ts](../src/lib/sync-run.ts)，注入 API、儲存、狀態與進度；Bootstrap 保留 UI／登入接線。獨立測試覆蓋順序、401／429 停止、帳號／舊工作隔離、保存失敗；[登入瀏覽器回歸](../scripts/verify-session-browser.js) 驗證每次操作只恢復登入一次、重複操作不重送及取消裝置驗證不降級。

**Q-007／P2（2026-09-21）**：Prettier 替箭頭函式加上的尾端分號，使 9 份瀏覽器腳本不符合 Playwright CLI 的函式運算式輸入。改為具名 async 函式；維持 formatter 檢查，逐份驗證 CLI 包裝語法，並實際執行登入及歷史同步兩份腳本。

本輪驗證：`npm run check` 通過 127 項測試、格式／相依／migration 檢查、四組型別與 PWA 建置；桌面 1366×900、手機 399×799 的歷史同步、載入／限流／身份不符及離線快取通過，登入回歸通過。全部使用本機 synthetic 資料，未登入校方、未部署，不能代替線上候選或實際裝置驗收。此為前一輪驗證紀錄；Q-008、Q-009 的後續修復見上方。

**Q-001／P1（2026-09-21）**：原發布準備未拒絕無效／未來的 smoke 時間。現由 [release-evidence.mjs](../scripts/release-evidence.mjs) 純函式驗證完整報告；UTC ISO 時間須有效且距現在 0–24 小時（含邊界），SHA／目標精確相符，`passed`／`requireComplete` 必須為布林 `true`。

證據：[單元回歸](../scripts/release-evidence.test.mjs) 覆蓋格式、日期溢位、毫秒邊界、身份及旗標；[發布腳本回歸](../scripts/prepare-release.test.mjs) 以 fake Git／HTTP／部署資料驗證外部全綠時，無效／缺失報告仍寫入 blocker 並回傳 exit 1。新增 10 項測試均納入 `npm test`；`npm run check` 通過全部 113 項測試、型別及建置。這是本機修復證據，尚非線上候選驗收。

## 發布證據待補

這些是候選驗收工作，不等同已發現程式缺陷；缺證據時仍不能宣稱通過。

- **R-001**：發布維護者在候選前依 [PRODUCT.md](../PRODUCT.md) 逐項記錄成功、失敗、離線與相容性證據；[RELEASES.md](RELEASES.md) 的 SHA、smoke、Cron、migration、回復與核准條件全部對齊候選。
- **R-002**：維運維護者在候選前依 [CAPACITY.md](CAPACITY.md) 核對實際方案與全帳號餘額，設定預期流量及 CPU／OCR／儲存預算，提供對應線上量測；超出預算則先修正或調整發布範圍。既有估算不能當成容量驗收。
- **R-003**：前端維護者在候選前完成 [LOCAL-DATA.md](LOCAL-DATA.md) 的實際支援裝置驗收；fake PRF 測試不代表真實 WebAuthn 驗收。未支援裝置必須走已定義的能力回報／加密備援，取消不得降級。
- **R-004**：新學期本機提示與按學年度發現校曆來源已實作，PRODUCT／PROTOCOL／OPERATIONS 已記錄責任；見[更新紀錄](SEMESTER-REFRESH-2026-09-22.md)。第一版學期清單仍以目前／回傳／本機資料為準，不提供完整校方目錄，且不啟用背景登入。產品／前後端維護者於第一版候選前仍須驗收跨期使用，明列跨學期行事曆查閱、未知日期界線及公開校曆未登入入口的支援範圍。維運維護者須於下一學年公告後、進入 116 學年前完成真實來源／fixture／副本核對；動態發現已自動化，尚未公布的新年度內容與備援副本不因此自動獲得驗收。

## 本輪文件修正

- 統一 `DEVELOPMENT.md` 的變更、重構、分級與驗證規則；架構文件改為責任與不變條件，待辦移到本文件。
- 以 `Bootstrap.tsx`、`local-db.ts`／`workspace-model.ts` 核對登出／過期保留本機資料，修正 README、PROTOCOL、RELEASES 的舊描述；補 API 表缺少的 session、分段同步、校曆與歷史課表。
- 歷史發布／監測報告保留原結果並標明適用日期；候選重新驗證，不沿用舊測試筆數或「已部署」敘述。

以上狀態只代表文件已修正；Q／R 項需各自取得實作或候選證據才關閉。P0／P1 不因文件已記錄而解除阻擋。

本輪驗證（2026-09-21，未提交工作樹）：20 份 Markdown 相對連結與主要 npm 指令核對通過；`git diff --check`、`npm run check` 通過（103 項測試、四組 TypeScript 專案與 PWA 建置）。未執行線上、真實裝置或候選發布驗收，不能把此結果綁定為正式候選證據。
