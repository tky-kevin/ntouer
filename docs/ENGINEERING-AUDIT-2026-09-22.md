# 軟體工程品質盤點：2026-09-22

> 後續修復：Q-013–Q-022 已完成本機修復及合成驗證，見 [修復紀錄](QUALITY-FIXES-2026-09-22.md)。以下保留修復前盤點證據；目前狀態以 QUALITY 為準。

盤點基準為 `c746024`（`fix: isolate login activation and preserve guest data on save failure`），開始時工作樹乾淨。評估依 DEVELOPMENT、ARCHITECTURE、PRODUCT、LOCAL-DATA 及 RELEASES；不是外部標準認證。此次只新增報告與 QUALITY 問題登錄，未修改產品程式、提交、推送、部署或登入校方。

後續使用者要求擴大檢視今日／新學期更新，結果另見 [日期與學期專項](DATE-TERM-AUDIT-2026-09-22.md)；下方數量與證據保留為初次盤點，不代表後續未再發現問題。現存優先級以 QUALITY 為準。

結論：已有可維護的分層與實質行為測試，不需要整體重寫；但目前不能稱為「第一版乾淨基準」。新確認 1 項 P1、3 項 P2 及 1 項 P3。P1 是備份輸入能造成持續空白畫面；日期責任及 API 資料契約仍有實際缺口。現有 231 項測試全綠沒有覆蓋這些情境。

## 範圍與評估

檢視 UI 組合／頁面狀態、登入／同步、API client／DTO、備份及 IndexedDB、API／session／教務 transport、runtime、監測、gateway、CI／發布工具及主要規範。另盤點全部追蹤檔案、測試入口與 Markdown 相對連結。這是關鍵路徑與跨層抽查，不表示每個 JSX 分支、parser 欄位或 CSS 宣告都經過逐一驗證。

| 面向 | 判斷 | 證據與限制 |
| --- | --- | --- |
| 責任分層 | 基礎清楚 | UI→client→API→adapter，平台實作集中 runtime；edge 只有 service binding／assets。登入、同步、偏好已有可注入核心 |
| 狀態所有權 | 大部分清楚，時間語意需修正 | Bootstrap 持有 UI 互斥／世代；runLogin／runSync 處理單次操作；local-store 持有版本及交易。但「今日」、快照日期與瀏覽日期混用（Q-014） |
| 型別與資料契約 | 靜態良好，執行期不完整 | strict TypeScript、四組型別檢查；JSON 信任邊界仍有 any／直接泛型回傳及過寬 Partial（Q-013、Q-015） |
| 可測試性 | 核心已有有效隔離 | fake transport、SessionStore 共用契約、真 SQLite／HTTP、fake IndexedDB；驗證包含撤銷／到期／競爭，不只是回傳值快照 |
| 測試與回歸流程 | 單元／contract 可重現，UI 門檻不足 | 30 份測試檔全部在 npm test，231 項通過；14 份瀏覽器腳本缺少 repository 自足的執行入口與 CI 接線（Q-016） |
| 錯誤恢復與資料完整性 | 已有交易保護，輸入失效恢復不足 | 匯入儲存失敗已有補償、session／跨分頁有原子防護；但能接受壞資料並持續使 render 失敗（Q-013） |
| 安全與相依維護 | 抽查有具體防護 | Cookie／token／密文分工、Origin／JSON 防護、固定上游 origin、大小／時間限制、OCR 只接收圖片。npm audit 本次 0 項；不是滲透測試或完整機密掃描 |
| Runtime 可移植性 | 實作與文件範圍相符 | 共用 Request／Response、SessionStore；Node HTTP contract 實際測試。Node 持久化／OCR／多程序限制有明列，沒有冒稱正式自架能力 |
| 文件治理 | 分工完整，仍有行為落差 | 22 份既有 Markdown 的 121 個相對檔案連結有效；PRODUCT 的今日／日期語意與實作不符（Q-014），瀏覽器驗證缺操作入口（Q-016） |
| 發布與維運 | 有門檻，證據未全完成 | migration hash、唯讀 release prepare、精確 SHA 核准及回復要求均存在；Q-004、R-001–R-003 仍須獨立驗收。本輪未查線上現況 |

## 新發現

### Q-013：備份驗證放行會造成持續空白畫面的資料

**P1，已重現。** `src/platform/workspace-model.ts:258` 以 truthy 條件判斷 `calendar.excludedDates` 是否需要驗證，因此 `false`／`null` 等值能繞過檢查。`parseBackup` 仍回傳該 snapshot；`LocalDataTools` 允許預覽、取代及重載。`HomeView.tsx:27` 隨後把值送到 `agendaFor`，其 `.includes` 呼叫失敗。`ErrorDialogs` 是操作錯誤呈現，沒有攔截 render 例外；根節點沒有復原畫面。

重現：合成 v1 備份，其他欄位正常，設定 `workspace.snapshot.calendar={status:'available', excludedDates:false}`。先以 Node 確認 `parseBackup` 成功而 `agendaFor` 拋 TypeError，再於隔離 Chromium 399×799 經 UI 匯入。確認按鈕後根節點空白，console 為 `TypeError: i.includes is not a function`；再重載仍空白。只操作測試 profile 的 synthetic IndexedDB，沒有讀寫使用者資料。

影響不只是單次錯誤提示：不合法資料已持久化，使用者也無法從目前 UI 開啟匯入／匯出或修復。依 DEVELOPMENT 的主要流程失效及資料完整性規則列 P1。

修復責任：備份邊界逐一驗證可選巢狀欄位，明確區分缺省與非法值；保存前拒絕錯誤、保留舊資料。加上不需清空資料的啟動／render 復原路徑，保留可匯出的原始本機資料。回歸需包含合法舊 v1、異常可選欄位、預覽前拒絕、未寫入及已存在壞紀錄的恢復。不要把所有使用端都改成靜默預設空陣列以掩蓋壞資料。

### Q-014：今日日期由舊教務快照與頁面偏好共同決定

**P2，桌面／手機已重現。** `src/App.tsx:82` 將 `snapshot.referenceDate` 命名為 `DEMO_TODAY`，但 `src/App.tsx:101` 對全部來源用它初始化 `home.date`。`usePageState` 只在初次掛載採 fallback，之後又保存到 sessionStorage；重新同步或日曆時間變動不會自動更新這個 state。

重現：瀏覽器時鐘固定為台灣 2026-09-22 中午，保存 `source:'ntou'`、`referenceDate:'2026-09-20'` 的快照；在 9/20 和 9/22 各放一筆合成活動，清除測試頁面的 sessionStorage 後重載。1366×900／399×799 都顯示：今日行程是 9/20 的活動，9/20 倒數為「就是今天」，9/22 活動反而「剩餘 2 天」。這不是使用者刻意選了其他日期。

影響：不需登入或同步即可錯誤呈現今日行程、過期項目及倒數。可手動調整行程日期，故列 P2，但不能用它取代正常離線行為。日期設定也在真實模式呼叫 `changeDemoDate`，與 PRODUCT「日期示範只用於示範資料，不影響真實日期」不一致。

修復責任：把台灣今日的時鐘、使用者選定的瀏覽日期、demo 參考日分成明確輸入。只持久化真正的瀏覽偏好；真實今日需處理跨午夜及背景返回。使用者查看其他日期時標示該日期，不繼續稱為今日。避免把取得教務資料當作推進時鐘的必要條件。沿用既有資料，無需變更 Workspace 格式。

### Q-015：分段 API 缺少執行期資料契約

**P2，fake transport／同步核心已重現；未發現線上曾回傳該壞資料。** `packages/api-client/index.ts:86` 在檢查 envelope 後直接回傳泛型 `data`，`getPart`／`getCalendar` 沒有 section 專用 validator。`packages/contracts/index.ts:104` 使用 `Partial<AcademicSnapshot> & {section:SyncSection}`，不能表達各 section 必填資料或排除其他 section 的欄位。`src/lib/sync.ts` 又把全部 patch 展開至 snapshot。

重現：fake transport 回傳 HTTP 200 JSON，`data={section:'grades',profileId:'synthetic',gradeTerms:null}`。`getPart('grades')` 成功；在 fake ports 中執行實際 `runSync`，確認它已把 `gradeTerms:null` 交給 save，再於歷史學期 `Object.keys` 拋 TypeError。既有正確資料在驗證失敗前就被替換。這個案例沒有連接外部 API。

責任應在跨 HTTP 的 client 邊界：依 section 驗證必要欄位、值與請求項目一致，投影可接受欄位，再交同步核心。可將 DTO 改為 discriminated union；不能只改靜態型別卻仍相信 JSON。格式異常要產生可追溯的 `API_RESPONSE_INVALID`，保留 requestId 與原有快照，不保存或發布。與備份可共用最小資料 validator，但 API 新回應與舊備份的相容規則須分清。

### Q-016：瀏覽器回歸尚未成為可重現的工程門檻

**P2，已確認工具鏈缺口。** `package.json` 與 `.github/workflows/ci.yml` 沒有瀏覽器執行步驟，14 份 `scripts/verify-*-browser.js` 大多是提供給外部 CLI 的 `async function verify(page)`。Repository 沒有固定 Playwright 執行相依、統一 runner 或 npm 命令，也沒有完整記載 preview 啟動、隔離 profile、腳本載入、失敗退出與 artifacts 保存方式。

已有腳本及過去人工執行證據是優點，不能因此說 UI 沒有測試；問題是下一位維護者與乾淨 CI checkout 無法靠既有 npm 流程執行同一組門檻。先前 Q-007 就曾出現腳本語法與 CLI 不相容，本輪日期及備份缺陷也沒有被 check 攔截。

修復責任：固定測試工具版本，提供單一可重現命令，管理本機服務／profile／合成 transport 與非零失敗退出；先把登入接管、備份拒絕、跨分頁、日期、失敗／離線流程納入 CI，再按變更範圍擴大。保留桌面／手機的失敗截圖，不要將真實帳密或線上教務整合放進一般 CI。

### Q-017：架構檢查漏掉已寫明的兩條相依規則

**P3，防回歸改善；本輪沒有確認實際程式發生這兩項越界。** `scripts/check-boundaries.mjs` 的 scan 只執行 src／packages，沒有掃描 edge；contracts 也沒有獨立禁止 React 的規則。

重現：將未修改的 checker 複製到隔離的最小 fixture，令 `packages/contracts/index.ts` 匯入 `ReactNode`，並令 `edge/index.ts` 直接 fetch 校方網址；執行結果仍為 `Architecture boundaries passed.`、exit 0。這個結果證明自動門檻的範圍，不能解讀為正式程式已經跨層。

改善：加入規則的正／負 fixture，掃描 edge 及 contracts 對應限制；檢查方式應能辨識相對 import／re-export，避免只靠零散文字比對。文件已坦承只有部分檢查，應保留此限制，不宣稱掃描器可證明單一職責。無需為此建立全新架構框架。

## 已有效落實的設計

- `login-run`／`sync-run` 有明確 ports 與單次工作範圍，沒有只是把 React state 搬進萬用 hook。Bootstrap 剩下的接線與世代控制具有合理所有權；不能因檔案較長就推定需再拆。
- `local-store` 在同一 IndexedDB transaction 核對 epoch／revision，session D1／memory 在提交時核對期限／撤銷／租約，且有跨實作回歸。這些比單純增加型別或測試筆數更能降低資料損壞風險。
- 協定 parser 使用去識別 fixture，教務 transport 有固定 origin、回應上限、timeout、有限 GET 重試及禁止 POST 自動重送；獨立 demo 不冒充真實成功。
- `edge/index.ts` 保持薄層；共用 backend 與 Cloudflare runtime 分離。Node 限制已明確記錄，沒有為未實作自架平台建立多餘框架。
- 文件明確分開規範、待辦及歷史證據，發布要求精確 SHA／升級／回復及明確核准。第一版尚缺證據已有 R 項，不應重複列為新程式缺陷。

## 驗證證據與限制

| 檢查 | 本輪結果 |
| --- | --- |
| Node | v24.11.1 |
| `npm run check` | 通過：231 項測試，0 失敗；格式、相依邊界、migration 基線、四組 TypeScript 及 PWA 建置 |
| `npm audit --json` | 0 項通報，當時解析 539 項相依；不等於所有依賴沒有漏洞 |
| 測試發現 | 30 份 `.test.ts`／`.test.mjs` 全數列入 npm test；瀏覽器腳本另有 14 份 |
| 文件相對連結 | 既有 22 份 Markdown，121 個相對檔案目標有效；未遍歷外部網址及所有 heading anchor |
| Q-013 | Node validator／呈現函式重現；Chromium 399×799 經 UI 匯入及再次重載均空白 |
| Q-014 | Chromium 1366×900、399×799 均重現；合成快照及固定時鐘；已檢視截圖 |
| Q-015 | fake HTTP transport→實際 client→runSync→fake 保存，壞資料被保存後拋錯 |
| Q-017 | 隔離負例 fixture 執行 checker，錯誤相依仍 exit 0 |

本機重現材料在 `artifacts/audit-2026-09-22/reproduce.mjs`、`inspect.mjs`、`invalid-backup.json`，瀏覽器日期腳本與截圖在 `output/playwright/quality-audit-date.js`、`audit-stale-date-1366.png`、`audit-stale-date-399.png`、`audit-invalid-backup-399.png`。這些目錄依既有 gitignore 留在本機，不是已提交的正式回歸；修復 PR 必須將針對缺陷的行為測試納入版本控制。最小輸入及結果已記載於上述各問題，可獨立重建。

本輪沒有執行全部既有瀏覽器腳本、真實裝置 WebAuthn、Safari／Firefox、完整無障礙及效能稽核、線上 Cron／Discord、容量負載或候選發布驗收。PWA 建置的 precache 約 5103 KiB（216 entries），僅是產物量測；沒有網路／裝置測量，不能據此判定載入效能合格或不合格。

Workers 部分另參照 [Cloudflare 官方 best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/)，核對 service bindings、機密、結構化日誌及受限回應；取得 `@cloudflare/workers-types` 5.20260921.1 的型別並核對本機 Wrangler schema。沒有升級相依或修改 Workers 設定，故未把 types 生成與四組 dry-run 當作本輪執行證據。

## 處理順序

先修 Q-013，確保不合法備份不落地且異常已存資料可安全恢復；接著修 Q-014 的時間所有權與 Q-015 的 HTTP 資料契約；以 Q-016 將上述行為接入可重現的 UI 回歸。Q-017 可在工具鏈維護時處理。逐項負責角色、期限與關閉條件以 [QUALITY.md](QUALITY.md) 為準，不建立第二份狀態清單。

Q-004 與 R-001–R-003 仍以既有紀錄為準；沒有在本輪調查外部排程或真實裝置，不能自行關閉。修復及測試通過之後，才另做精確候選 SHA 的發布驗收。
