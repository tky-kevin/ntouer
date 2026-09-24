# 第一版品質待辦

2026-09-21 起的文件與程式核對結果，更新至 2026-09-24；歷次盤點包含 [品質與架構覆核](QUALITY-AUDIT-2026-09-24.md)、[責任分層審查](ARCHITECTURE-REVIEW-2026-09-24.md)、[軟體工程稽核](ENGINEERING-AUDIT-2026-09-22.md) 及 [跨日與跨學期稽核](DATE-TERM-AUDIT-2026-09-22.md)。盤點包含關鍵資料流、工具鏈及指定情境重現，不是所有模組的窮盡驗證，也不是發布通過報告。分級與延期規則見 [DEVELOPMENT.md](DEVELOPMENT.md)，未解與已修項目分列如下。

## 候選前處理

2026-09-24 責任分層專項審查新增的 Q-035／Q-036 已在本機修復並完成回歸，無接受延期；見下方關閉證據與 [責任分層審查後續修復](ARCHITECTURE-REVIEW-2026-09-24.md#後續修復)。既有 Q-001–Q-034 的關閉範圍不變；Capacitor 平台接線沿用 R-005。本次未推送、部署或進行原生實機驗收。

2026-09-24 後續決策：Node 單台 server 自架為主線，量能以全校學生使用為目標；支援 iOS／Android PWA、Android／iOS App。Cloudflare 專屬容量與發布驗收依使用者指示暫緩，恢復該目標時再執行，保留既有共用回歸。新的門檻見 [NODE-CAPACITY](NODE-CAPACITY.md)、[CLIENTS](CLIENTS.md)。伺服器規格、公開域名及實機未定，不能宣稱全校容量或四端交付已完成。

本輪 Q-032／Q-033 已處理，另於壓測發現並修復 Q-034，證據見下方。

Q-031 的 Node 容量控制已在本機實作，驗證紀錄見下方；它只解除硬編碼限制，不能代替 R-002 全校負載驗收。四端仍需原生 transport／安全儲存／簽署等交付，見 R-005，不把尚未實作的平台標為成功。

Q-026–Q-030 已在本機完成修復與回歸，沒有已接受的延期；行為、責任與證據見 [2026-09-24 修復紀錄](QUALITY-FIXES-2026-09-24.md)。Q-001–Q-025 仍按原範圍關閉。第一版尚未發布，依使用者明確範圍，本輪不新增測試格式 migration 或舊超限資料恢復機制；原 Q-027 的此項擴充要求撤除，讀取／寫入／匯入維持同一上限。

本機修復不代表候選驗收或發布完成。下方 R-001–R-005 仍待完成；本機基準已包含 `2aa2093`（[PR #15](https://github.com/tky-kevin/ntouer/pull/15)），該輪的「尚未合併」不再作為目前狀態。CI、部署及真實帳號驗證仍須依各候選的實際證據判定。先前基準 `3b0452514758edc902f01afda58b14be23dde576` 的 271 項測試、16 份瀏覽器情境曾漏掉上述缺口，不能以測試筆數推定所有缺陷已消除。

2026-09-22 責任邊界覆核：Q-002 的頁面／偏好、Q-003 的一次同步與 Q-012 的登入接管已依其範圍完成。另核對 `Bootstrap` 的操作互斥／世代、`runSync` 的帳號與保存邊界、`local-store` 的原子版本核對，以及 API／session／教務 adapter 的相依分工；本輪未確認其他需列管的責任交纏，不代表全專案逐模組稽核或候選整版驗收已完成。

上段是先前覆核範圍；後續跨層稽核新增 Q-013–Q-017，不撤銷既有修復，但不能沿用先前敘述推定目前已無問題。

## 開發流程改善（不阻擋發布）

**Q-038／P3，待處理**：工具鏈／文件維護者於下次 CI／DEVELOPMENT 調整時處理，第一版候選前覆核。基準 `c8952b6` 有 37 份 Markdown、15 份日期報告，QUALITY 約 74% 字元為已修歷史；所有修改均要求完整 check，CI 未按變更範圍分流，文件 PR 也建置五個容器 target、重複前端 build 並執行 Cloudflare dry-run。影響是閱讀與驗證成本持續累積，未量測實際 token 或 CI 耗時。關閉條件：日常只讀現行規範／待辦，歷史按需查；純文件、局部修改、整合與發布分級驗證，必要 CI 結果仍明確；同一修复證據不在多份文件重複敘述。暫以聚焦讀取及每批改動一次完整驗證減少重複，安全、資料保護與發布核准門檻維持。

## 已修復

**Q-037／P2（2026-09-24）**：文件維護者於本輪修正現行 RUNTIMES 的 Node 舊預設值 300／64（config 與容量文件已為 360／128），改連結參數來源以免重複維護；QUALITY 的舊 PR 未合併描述亦依本機 `2aa2093` 更正。關閉證據為程式／容量／部署文件交叉核對、相對連結及完整 check；未改歷史報告或宣稱候選已發布。

**Q-035／P2（2026-09-24）**：後端維護者於第一版候選前在 `76444db` 補齊 runtime transport。Node／Cloudflare 組合入口提供標準 fetch 介面，API 登入、分段同步、snapshot／timetable 附帶校曆、公開校曆及定時探測／通知沿用同一實例依賴；Cookie、allowlist、redirect、timeout、重試及解析仍由共用協定管理。既有 API、Node HTTP、監測與課表測試已移除全域 fetch／AisSession prototype 修改。[雙 runtime 回歸](../backend/runtime/node/transport.test.ts) 驗證兩個 runtime 並行且 Cookie／身份／通知隔離、三種校曆路徑均使用 live 假 transport，Cloudflare scheduledRuntime 另有注入回歸。舊版先重現注入無效的登入 503；修復後完整回歸包含撤銷、期限、鎖、限流及通知重試。資料格式與公開 HTTP 契約未變。

**Q-036／P2（2026-09-24）**：工具鏈維護者於第一版候選前在 `a8fdb94` 補齊 backend → UI／client、UI／client 的 cheerio／tough-cookie、常見全域 fetch 與無 node: 前綴內建模組檢查。[相依回歸](../scripts/check-boundaries.test.mjs) 的 首批 12 個新增違規案例先在舊版失敗，另重現並補上 client 目錄入口匯入；修復後全部拒絕；原審查五個案例均涵蓋。合法平台 transport、原生 SDK 邊界、contracts、教務 parser 與 gateway service binding 正例保留。靜態檢查仍不保證任意動態別名，人工架構審查維持必要。

Q-035／Q-036 本機驗證：Node v24.11.1、`npm run format`、`npm run check` 通過 314 項測試、四組型別與 PWA 建置；文件連結及 `git diff --check` 通過。沒有修改 Workers config、儲存 schema 或 UI；此證據不代替 R-001–R-005 的候選／裝置驗收。

**Q-032／P2（2026-09-24）**：依使用者決策，同步按鈕更新當下可取得的資料；未登入且未存帳密時只查公開校曆，保留原 owner／個人資料，忙碌時阻止重複操作。已存帳密時自動解鎖、登入並同步；過期只在已存帳密時恢復一次，失敗／取消不開啟登入表單、不降級保存。手動登入由設定進入。[公開同步瀏覽器回歸](../scripts/verify-public-sync-browser.js) 驗證桌面／手機載入、重複、失敗／離線與帳號保留；[session 回歸](../scripts/verify-session-browser.js) 驗證儲存帳密、自動重登、限流及裝置取消。

**Q-033／P3（2026-09-24）**：checkout／setup-node／upload-artifact／cache 更新至明確使用 Node 24 的固定 SHA，runner 固定 Ubuntu 24.04；CI 不保存 Git token，setup-node 只在指定 npm cache 的 job 使用快取。共用檢查及 Node 容器驗證仍是必要門檻；精確候選結果見 [PR #15 checks](https://github.com/tky-kevin/ntouer/pull/15/checks)。未執行外部通知。

**Q-034／P1（2026-09-24）**：Node 維護者在 4 CPU／8 GiB Linux 容器、每秒 5 次登入的真 OCR 完整同步壓測重現 ONNX 預設多執行緒競爭，50 流程中 2 次 SERVICE_BUSY，event-loop p99 約 986 ms。OCR runtime adapter 固定每模型單執行緒並停用 spinning，由既有有限 pool 擁有併發；同條件 50 流程全部成功、event-loop p99 約 32 ms。smoke 驗證實際模型執行緒設定、合成圖片與無效圖片；長測與限制見 [本機壓測紀錄](NODE-LOAD-2026-09-24.md)。只修復已重現的競爭，不把它當作全校容量驗收。

**Q-031／P1（2026-09-24，Node 主線）**：原 Node 反向代理後全站共用 5 次／分鐘登入及單一 OCR，無法達到新指定的校園量能目標，且 HTTP 工作數無應用層准入上限。Node 維護者已分開可設定 socket IP 與固定帳號限流、加入有限 OCR pool、HTTP 進行中工作上限及 SERVICE_BUSY／Retry-After；保留不信任代理 header、session 鎖與無帳密排隊。關閉的是程式控制缺口，不是全校吞吐驗收。證據見 [Node 本輪紀錄](NODE-READINESS-2026-09-24.md)、[OCR pool](../backend/runtime/node/ocr-pool.test.ts)、[HTTP](../backend/runtime/node/runtime.test.ts)、[持久限流](../backend/runtime/node/sqlite.test.ts)。

**Q-026–Q-030（2026-09-24）**：2 項 P1、3 項 P2 在本機修復；[本輪修復紀錄](QUALITY-FIXES-2026-09-24.md) 列出測試、狀態所有權與發布順序。

| ID／原等級 | 修復與可觀察結果 |
| --- | --- |
| Q-026／P1 | 成功登入回傳本次 profileId，client 驗證並與 session 比對；不符時不接管、不合併、不保存帳密、不啟動同步 |
| Q-027／P1 | 所有工作區提交前共用格式／帳號／集合驗證；超限保留草稿與原紀錄，登入合併整筆拒絕，同步停止；原子版本核對保留 |
| Q-028／P2 | 移除本機檔案及 parser 的不一致 5 MiB 門檻，合法大型中文備份可預覽、匯入及重載，巢狀資料與集合上限仍驗證 |
| Q-029／P2 | 候選精確 SHA 的 check／node-selfhost 均須完成成功；監測布林欄位、HTTP／JSON 失敗及缺失證據均阻擋 |
| Q-030／P2 | 正式／暫存分數共用 0–100 驗證，概況與分析共用有效正式成績規則，null／零學分不計平均 |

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

本機開發補充（2026-09-24）：新增 Node 完整熱更新模式及隔離的 `test:node-dev`。Windows／Docker Compose 5.4.0／Edge 實測 HTTPS React state 保留、CSS 更新、Node 與 OCR Python 存檔後正常重啟、合成 session 保留、本機 OCR 5/5，以及開發 worker 退役後 IndexedDB／偏好保留。`npm run check` 299 項及 18 份既有瀏覽器回歸通過。流程與限制見 [NODE-DEVELOPMENT.md](NODE-DEVELOPMENT.md)；不代替下列發布證據。

這些是候選驗收工作，不等同已發現程式缺陷；缺證據時仍不能宣稱通過。

- **R-001**：發布維護者在 Node 候選前依 [PRODUCT.md](../PRODUCT.md) 記錄各功能、失敗、離線證據；精確 SHA／API 與 Web 映像 digest、必要 CI、目標機 TLS／監測／唯讀 smoke／備份及回復演練依 [RELEASES.md](RELEASES.md) 對齊候選。既有 Cloudflare release:prepare 不能取代 Node 取證；Cloudflare 專屬 Cron、binding 及部署證據暫緩。
- **R-002**：維運維護者於 Node 候選前依 [NODE-CAPACITY.md](NODE-CAPACITY.md) 完成目標硬體的完整合成登入／同步、真 OCR 長跑及授權的小樣本上游量測；預設 10,000 使用者規劃、300 登入／分鐘尖峰，包含忙碌／限流失敗率。本機完整同步／真 OCR 工具與結果見 [壓測紀錄](NODE-LOAD-2026-09-24.md)；硬體、頻寬與上游限制尚未取得，本機結果不能關閉此項。Cloudflare 帳號配額驗收暫緩。
- **R-003**：前端維護者依 [CLIENTS.md](CLIENTS.md) 在各客戶端交付前完成支援 OS／瀏覽器實機驗收；fake PRF 及桌面 viewport 不代表手機 WebAuthn／PWA 安裝驗收。未支援裝置必須回報能力／已定義備援，取消不得降級。
- **R-004**：新學期本機提示與按學年度發現校曆來源已實作，PRODUCT／PROTOCOL／OPERATIONS 已記錄責任；見[更新紀錄](SEMESTER-REFRESH-2026-09-22.md)。第一版學期清單仍以目前／回傳／本機資料為準，不提供完整校方目錄，且不啟用背景登入。產品／前後端維護者於第一版候選前仍須驗收跨期使用，明列跨學期行事曆查閱及未知日期界線的支援範圍；公開校曆未登入入口已依 Q-032 完成。維運維護者須於下一學年公告後、進入 116 學年前完成真實來源／fixture／副本核對；動態發現已自動化，尚未公布的新年度內容與備援副本不因此自動獲得驗收。
- **R-005**：平台維護者依 PWA → Android App → iOS App 順序交付。Capacitor 原生 project、Cookie／HTTP transport、Keychain／Keystore、檔案匯入匯出、SW build 分離、簽署與更新均未完成；不能僅以 Web 共用或能建置 APK 關閉。iOS 需 macOS／Xcode／iPhone，兩平台均需簽署資訊與 [CLIENTS.md](CLIENTS.md) 實機證據；不以降低 CORS／帳密保存保護換取登入成功。

## 本輪文件修正

- 統一 `DEVELOPMENT.md` 的變更、重構、分級與驗證規則；架構文件改為責任與不變條件，待辦移到本文件。
- 以 `Bootstrap.tsx`、`local-db.ts`／`workspace-model.ts` 核對登出／過期保留本機資料，修正 README、PROTOCOL、RELEASES 的舊描述；補 API 表缺少的 session、分段同步、校曆與歷史課表。
- 歷史發布／監測報告保留原結果並標明適用日期；候選重新驗證，不沿用舊測試筆數或「已部署」敘述。

以上狀態只代表文件已修正；Q／R 項需各自取得實作或候選證據才關閉。P0／P1 不因文件已記錄而解除阻擋。

本輪驗證（2026-09-21，未提交工作樹）：20 份 Markdown 相對連結與主要 npm 指令核對通過；`git diff --check`、`npm run check` 通過（103 項測試、四組 TypeScript 專案與 PWA 建置）。未執行線上、真實裝置或候選發布驗收，不能把此結果綁定為正式候選證據。
