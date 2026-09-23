# 品質與架構覆核：2026-09-24

檢查基準為 `main` 的 `3b0452514758edc902f01afda58b14be23dde576`（Node 自架 PR #14）。開始時工作樹乾淨。本次是程式／文件稽核，不是正式發布驗收；只修改本報告及 QUALITY 登錄，未修復產品程式、提交、推送或部署。

後續狀態：Q-026–Q-030 已另行修復，見 [同日修復紀錄](QUALITY-FIXES-2026-09-24.md)。以下保留修復前的觀察。使用者後續明確指出第一版尚未發布，因此修復範圍不包含未公開測試格式的 migration，也不新增舊超限資料恢復機制；下文 Q-027 原建議中的此項要求已撤除。

## 結果與範圍

確認 5 項新問題：2 項 P1、3 項 P2，登錄為 [QUALITY 的 Q-026–Q-030](QUALITY.md)。P1 涉及登入身份與本機資料可讀性，必須先處理；R-001–R-004 的候選、容量、真實裝置及跨學期驗收仍未關閉。本輪未確認 P0，不能據此推論不存在其他缺陷。

覆核包含：DEVELOPMENT／ARCHITECTURE／PRODUCT／DESIGN／LOCAL-DATA／RELEASES／RUNTIMES／NODE-DEPLOYMENT 與實作的交叉核對；API／client／session／同步／登入接管／IndexedDB／備份／偏好；教務與校曆 adapter、監測與通知、Node HTTP／SQLite／OCR；CI、發布腳本、相依邊界與 migration 基線。不是逐個元件、每個 parser 分支或所有裝置的窮盡證明。

| 驗證 | 本輪結果與限制 |
| --- | --- |
| `npm run check` | 通過；271 項測試、四組 TypeScript、格式、相依邊界、migration 基線、PWA 建置 |
| `npm audit --json` | 查詢時 0 項通報；不涵蓋 Python／容器映像及未知漏洞 |
| 既有瀏覽器回歸 | 建置後以 `PLAYWRIGHT_CHANNEL=msedge node scripts/test-browser.mjs` 執行，16 份情境全過；包含桌面／手機、載入、失敗、離線與資料操作；本機 Windows Edge，非 CI Chromium |
| 新增定向重現 | 合成登入時序、真實模型函式與 fake-indexeddb、隔離發布 CLI；另以真實 Edge／IndexedDB 在 1366×900 和 399×799 重現活動超限保存與重載失敗，檢視手機截圖 |
| 文件與測試入口 | 29 份已追蹤 Markdown 的檔案相對連結均可解析；未發現漏列於 npm test 的已追蹤測試檔；未檢查每個外部連結與標題 anchor |

本機重現程式與 JSON 結果保存在忽略追蹤的 `output/audit-2026-09-24.mjs`、`output/audit-2026-09-24.json`、`output/audit-write-browser.mjs`、`output/audit-write-browser.json`；瀏覽器結果與截圖在 `output/playwright/`。以下保留可重新建立情境的輸入、時序及觀察，不依賴這些暫存檔才能理解問題。

沒有使用真實帳密、登入校方、發送 Discord、查詢線上候選或操作部署。沒有重跑容器整合、Workers types／四組 deploy dry-run，因本次沒有改動產品程式或 Workers 設定；也未以本輪證据代替 R 項目。

## Q-026：登入接管未綁定本次登入身份（P1）

位置：[login-run.ts](../src/lib/login-run.ts) 第 31–47 行、[API 登入回應](../backend/api.ts)、[API client](../packages/api-client/index.ts)。

`runLogin` 呼叫登入後再獨立查詢 session，直接以後者的 `profileId` 作為接管目標。登入回應沒有提供供流程比對的本次身份；現有核對只證明讀到的 workspace 屬於 session，沒有證明 session 屬於使用者剛輸入的帳號。

可發生的交錯為：分頁甲完成 A 登入；分頁乙完成 B 登入並更新共用 Cookie，但尚未提交本機 active-owner；分頁甲查 session 得到 B。甲接著讀取 B、合併訪客內容並先提交交易。IndexedDB 版本核對可能擋住晚提交的一方，但不能保證擋住甲；它不檢查遠端登入身份。

定向重現用合成帳號 `SYNTHETICA` 作為登入輸入，讓後續 session 回傳 `SHA-256(SYNTHETICB)`，透過原 `runLogin` 及真實 storage 函式／fake-indexeddb 提交。觀察：保存與發布的 owner 均為 B，訪客活動 `guest-private` 被保存到 B。這是注入交錯回應的核心重現，尚未用兩個真實校方帳號操作。

影響是帳號接管及自訂內容錯置，後续同步也會把 B 當作預期帳號，因此原有同步 owner 檢查攔不到。這不是繞過伺服器認證，也不代表已發生真實資料外洩。

修復邊界：API／contracts 提供與該次成功登入綁定的身份，client 驗證回應，login-run 在合併、保存帳密和同步前核對；身份變動明確停止。補交錯登入、缺失／格式異常身份、延遲回應及既有正常接管回歸。

## Q-027：寫入與讀取不變條件不一致（P1）

位置：[Bootstrap.persist](../src/Bootstrap.tsx) 第 76–80 行、[EventEditor](../src/EventEditor.tsx) 第 55–59 行、[workspace-model](../src/platform/workspace-model.ts) 第 118–151 行、[guest-workspace](../src/lib/guest-workspace.ts)。

讀取／匯入限制個人活動最多 2000、課程 1000、分類 50 等，但一般編輯和訪客合併直接提交工作區。儲存 adapter 正確核對版本，卻沒有業務 schema 的責任；上層也沒有在寫入前驗證，因此「成功保存」不保證「下次能讀」。

兩個重現：

1. 建立包含 2000 個有效舊活動的工作區，重載後由正常 UI 新增一個活動。桌面 1366×900、手機 399×799 均正常關閉表單，IndexedDB 變成 2001 筆；再次重載顯示「恢復本機資料」，無法進入正常 App。原紀錄仍在，並未宣稱實體資料被刪除。
2. 帳號與訪客各有 30 個不同 ID 的分類，個別都通過 `validateWorkspace`；`mergeGuestWorkspace` 產出 60 個，合併結果不再通過同一驗證器。

這是行為與資料邊界問題，不應只增加 EventEditor 的一個按鈕限制。最小修復是讓編輯、登入接管、同步提交共用工作區不變條件與集合限制；UI 提前提示，提交仍做最後驗證。合併超限應保留兩邊原資料並提供可理解的處理方式；既有超限紀錄不能只要求清空。補各集合邊界、交易不變、合併與重載回歸。

## Q-028：合法工作區的備份不能保證往返（P2）

位置：[backupJSON／parseBackup](../src/platform/workspace-model.ts) 第 74–92 行、[LocalDataTools](../src/LocalDataTools.tsx) 第 69 行。

匯出不檢查大小。檔案入口以 bytes 限制 5 MiB，parser 卻比較 JavaScript 字串的 UTF-16 code units；資料集合限制又允許產生超過此上限的合法工作區。

重現：1200 個合法個人活動，每筆 description 為 2000 個「學」字。`validateWorkspace` 通過，`backupJSON` 產出 2,694,323 code units、7,499,123 UTF-8 bytes。`parseBackup` 接受此字串，但同一內容經 UI 檔案匯入必定被 5,242,880 bytes 限制拒絕。輸入符合活動編輯器每筆 2000 字的限制；無須惡意或損壞資料。

修復須同時處理一致的大小單位與可恢復性。不能只讓匯出也失敗而把既有大量資料留在裝置內；需選擇合理上限／分拆備份或其他不丟資料的方式，並核對既有 v1 相容性。補中文、多位元字元、接近上限及超上限的實際檔案往返。

## Q-029：發布準備的證據判定未涵蓋完整失敗狀態（P2）

位置：[prepare-release.mjs](../scripts/prepare-release.mjs) 第 25–30、40–46 行、[CI](../.github/workflows/ci.yml) 的 `node-selfhost` 工作。

在沒有 Git、網路、Wrangler 或真實憑證的 VM 中執行原 CLI，使用有效候選 SHA、Web/API 標记、smoke 報告及回復版本，只替換目標回應：

| 合成輸入 | 現行結果 | 應有結果 |
| --- | --- | --- |
| `check=success`、`node-selfhost=failure` | exit 0、`blockers=[]` | 必需 CI 未通過，阻擋 |
| protocol healthy、Cron trigger 正確，但省略 `stale` 和 `incident` | exit 0、`blockers=[]` | 無法證明監測新鮮且無 incident，阻擋 |

第一項是 CI 增加 runtime 驗證後，發布工具的必需工作清單未同步。第二項是成功證據使用 truthiness 判定，缺欄位被當作 false。現行 API 正常路徑會產生這些布林欄位；第二項驗證的是工具遇到不完整回應時的行為，不宣稱線上 API 正在漏欄位。

RELEASES 已明列人工核准與候選門檻，且此工具不部署，因此列 P2。修復前仍須人工檢查所有相關 CI 與完整監測證據，不能把 exit 0 當成發布核准。工具應明確驗證必需工作各自完成／成功、HTTP 回應狀態、必要欄位型別及成功值；補缺失、pending、失敗的負例。

## Q-030：成績邊界與統計規則分散且不一致（P2）

位置：[contracts/validation.ts](../packages/contracts/validation.ts) 第 62–69 行、[gradeSummary](../src/lib/model.ts)、[analyzeGrades](../src/lib/grades.ts)、[GradesView](../src/GradesView.tsx) 第 26、45–60 行。

共同 DTO 驗證器對正式與暫存分數只要求有限數字，接受負數及超過 100。教務 parser 拒絕大於 100，分析函式又排除 0–100 以外的值，但概況的平均使用另一個函式，沒有同樣條件。[LOCAL-DATA](LOCAL-DATA.md) 的「拒絕無效分數」因此沒有完整落實。

重現：合法 workspace 的 `gradeTerms['115-1']` 放入 `{title:'Synthetic grade',type:'必修',credits:3,score:150}`，經 `backupJSON` 與 `parseBackup` 成功往返。概況 `gradeSummary.average` 為 `150.0`，分析的 average 為 null、credits 為 0。同一筆資料同時被顯示和排除，無法給出一致解釋。

修復須在共同輸入邊界定義分數規則，並讓頁面概況與分析共用有效成績選擇；總修課學分仍可保持其不同產品語意。補正式／暫存負值與超上限、null、非數值狀態及零學分回歸；不要只改顯示文案來掩蓋不一致。已保存異常資料仍須保留可修復匯出。

## 架構及文件判讀

現有 UI → api-client → API → adapter，以及平台／runtime 分工有實際作用；登入、同步、儲存和 session 核心可以用注入依賴獨立重現，不需要為本輪問題重新建立通用框架。沒有因檔案較長就主張重寫 App 或 API。

仍欠缺的是跨操作必須一致的契約：登入身份由誰固定、成功寫入能否再次讀取、完整工作區能否備份還原、成績有效性由誰決定，以及 CI 與發布證據如何保持同步。這些問題分別落在 Q-026–Q-030，修復應以行為回歸與最小共同邊界驗收，不能只搬檔或增加 hook。

舊 QUALITY 的 Q-001–Q-025 已關閉是歷史範圍內的事實；本次補登新問題，不覆寫過往測試結果。文件相對連結通過不代表內容正確，R 項目與候選 SHA、實機／容量／回復證據仍需另行完成。
