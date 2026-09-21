# 品質與日期／學期修復驗證

範圍：Q-013–Q-022。基線 `c746024`，工作分支 `fix/bootstrap-responsibility-review`。這份紀錄描述本機合成資料驗證，不是正式候選發布核准。原始問題及重現分別見 [工程稽核](ENGINEERING-AUDIT-2026-09-22.md) 與 [日期／學期稽核](DATE-TERM-AUDIT-2026-09-22.md)。

修復提交：`a0620de`（資料驗證／恢復）、`006be7d`（日期／學期／倒數）、`9729d87`（瀏覽器工具鏈／架構邊界）。文件提交僅補交付與稽核紀錄，不改執行程式。

## 行為與責任

| 問題 | 修復結果 | 回歸入口 |
| --- | --- | --- |
| Q-013／P1 備份造成持續空白 | 匯入及本機讀取共用 DTO 形狀驗證；可選欄位的 false／null 不能冒充缺省。已受損紀錄進入恢復頁，可匯出原資料（排除憑證）、預覽並匯入有效備份。讀取失敗不保存空工作區，也不套用上傳檔案大小限制到有效的大型本機紀錄 | workspace-model.test.ts、lifecycle.test.ts、verify-date-term-browser.js、verify-backup-import-browser.js |
| Q-014／P2 今日停留在舊日期 | 台北時鐘獨立於快照、瀏覽選擇及 demo，午夜、pageshow、前景恢復會校正；今日模式跟隨日期，指定歷史日／週保留，返回本月／本週取實際今日。時鐘不呼叫 API | lifecycle.test.ts、verify-date-term-browser.js、verify-view-state-browser.js |
| Q-015／P2 DTO 邊界不足 | contracts 提供純執行期驗證，client 核對請求 section、必需欄位、巢狀值與指定學期；錯誤保留 requestId。merge 只接受各 section 的欄位，阻止跨段覆寫 | packages/api-client/errors.test.ts、sync.test.ts、verify-date-term-browser.js |
| Q-016／P2 瀏覽器測試不可重現 | Playwright 固定版本及 lockfile；單一命令建置、啟停 preview、隔離 context、逾時／失敗非零退出並保存結果及截圖，接入 CI。需測離線重載的情境使用真正 service worker | scripts/test-browser.mjs、README、.github/workflows/ci.yml |
| Q-017／P3 邊界檢查缺口 | 掃描 src、packages、edge、backend；以語法樹檢查 import／re-export／動態 import，拒絕 contracts 平台依賴及 edge 教務邏輯，保留 service binding／純 DTO 正例 | scripts/check-boundaries.test.mjs |
| Q-018／P2 失效學期選擇 | 純模型核對選擇仍在清單內，畫面與下拉選單在同一 render 使用相同 fallback；有效歷史選擇保留 | lifecycle.test.ts、verify-date-term-browser.js、verify-view-state-browser.js |
| Q-019／P1 空回應覆寫成績 | no_records_returned／unavailable 及缺狀態的空集合保留最後已知成績；本次未取得狀態落地並提示，首次沒有快取另給空白說明。正常 available 回應仍完整取代，可反映更正而不盲目聯集舊資料 | sync.test.ts、verify-date-term-browser.js、verify-session-browser.js |
| Q-020／P2 副本來源未呈現 | 首頁、課表、行事曆顯示 live／副本／未知／不可用；來源連結與實際 checkedAt 保留，不以本次刷新時間替代 | verify-date-term-browser.js；其餘舊 metadata 腳本 |
| Q-021／P2 倒數重載前後不一致 | 舊 v1 已存清單視為使用者選擇，事件消失或新學期不自動換選。新的預設僅初始化一次且同步 primary；空選擇持續保留 | preferences.test.ts、lifecycle.test.ts、verify-preferences-browser.js、verify-date-term-browser.js |
| Q-022／P2 只有自訂課程的學期不可用 | 從自訂課程 ID 納入學期，沒有學校課表也可呈現及離線編輯該學期內容，明示尚未取得教務課表；不把舊課程複製到新學期 | lifecycle.test.ts、guest-workspace.test.ts、verify-date-term-browser.js |

純 DTO／本機備份驗證、同步取代規則、台北時鐘與學期解析各有獨立輸入輸出；Bootstrap 保留 React 狀態及操作互斥，platform 保留 IndexedDB 原子版本核對。沒有引入後端平台依賴或更改 Workers 設定。已發布資料沿用 IndexedDB v2、Workspace v1；新增偏好欄位及舊版採納／回復限制見 [LOCAL-DATA](LOCAL-DATA.md)。

## 驗證結果

- `npm run check`：251 項測試全通過；Prettier、相依邊界、migration 基線、四組 TypeScript 專案及 PWA 建置通過。
- `$env:PLAYWRIGHT_CHANNEL='msedge'; npm run test:browser`：15 份情境全部通過；桌面 1366×900、手機 399×799，既有工具列情境另含 320 px 寬。實際用 Node 24.11.1、Playwright 1.63.0、Windows Edge 153.0.4234.48。
- 新增日期／學期情境覆蓋舊 referenceDate／home.date、前景與跨日校正、不觸發網路、固定歷史日期、本月／本週、無效選擇、舊學期自訂課程離線備註、空成績後重載、錯誤 DTO／requestId、校曆副本日期、倒數保留、受損資料恢復及錯誤匯入拒絕。
- 純模型補午夜排程、背景多日恢復、清理計時器、v1 備份／偏好相容、首次空成績／503／401、正常更正、舊版缺 status 的空與非空回應。最後的舊版正成績狀態恢復由 sync.test.ts 驗證。
- 人工檢視新版 399 px 校曆及 399／1366 px 恢復頁截圖；來源註記與恢復操作可讀，沒有頁面橫向溢出。
- `git diff --check` 與 21 份 Markdown 文件相對檔案連結核對通過。完整 15 份結果保存於忽略的 `artifacts/quality-fixes-browser-results.json`；最後再執行日期／學期情境補驗本週返回，其結果及截圖在 `output/playwright/`，原始測試日誌在 `artifacts/`，不把它們提交成永久生成產物。

下載指定 Chromium 曾連續逾時，因此本機選用已安裝的 Edge；CI 仍設定安裝固定 Playwright 對應的 Chromium。這份本機結果不代表遠端 CI 已執行。

腳本修正包含：配色保存須等 dialog 結束後再讀取結果；偏好資料在未掛載 App 的頁面準備，避免測試自己與 React 保存競爭；登入測試明確確認「未取得成績」提示；課表／校曆 mock 補齊真實契約。未降低既有行為斷言。

## 保留的限制

- 按現行 F-06 手動同步，未加入背景登入或固定週期個人資料刷新。
- 成績清單來自教務成績鍵；課表清單來自目前學期、成績、歷史快取及本機自訂課程。沒有對外提供完整校方學期目錄，不能承諾校方新增選項即自動出現。
- 校曆固定 115 學年度來源及對應副本、跨學期行事曆與未知日期界線等仍依 QUALITY 的 R-004 管理；這輪沒有猜測下一年度公告。
- Q-004 自然排程證據及 R-001–R-004 候選／實際裝置／維運驗收維持未結案。
- 未登入真實校方帳號、未發送通知、未部署。遠端 CI 尚未由本輪推送觸發；本機 Edge 通過不冒稱指定 Chromium 或 iOS／Android 裝置通過。
