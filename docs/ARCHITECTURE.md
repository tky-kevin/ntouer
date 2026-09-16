# PWA 優先的跨平台架構

```mermaid
flowchart LR
  PWA[React PWA] --> Client[共用 HTTP client / DTO]
  Mobile[未來 Capacitor Android / iOS] --> Client
  Mobile --> Platform[平台通知 / 安全儲存 / 背景工作]
  Client --> Gateway[Web Worker /api gateway]
  Gateway -->|Service binding| API[API Worker]
  API --> Adapter[教務協定 adapter]
  Adapter --> NTOU[海大教務系統]
  Cron[15 分鐘 Cron] --> Probe[協定探測]
  Probe --> KV[監測狀態 KV]
  Probe --> Discord[Discord webhook]
```

前後端分離部署，前端靜態檔不包含教務 adapter。Web Worker 僅轉送 `/api/*`，不解析資料。原生 App 可以設定公開的 HTTPS API base URL；CORS 使用精確 allowlist，不使用 `*`。CORS 不是認證，正式學籍 API 必須另有完整使用者 session。

`/api/v1/auth/login` 由 Workers 處理排隊、WebForms、驗證碼辨識與校方登入；`/api/v1/snapshot` 使用該使用者的教務 session，讀取自己的選課清單與課表。`/api/v1/demo` 是獨立示範入口，正式模式未登入回傳 401，不替換為示範資料。

登入協定參考使用者提供的 NTOU-Course-Watcher。開發端以原有 ddddocr 做唯讀核對；Cloudflare 端以 Workers AI 辨識驗證碼，只傳圖片，不传帳密／Cookie／學籍資料。關閉模型思考輸出，嚴格接受四位英數字，最多三次辨識；帳密錯誤或未知回應立即停止。

Session cookie 為 Secure、HttpOnly、SameSite=Lax、__Host- 前綴。D1 只存 token SHA-256 與 AES-GCM 加密 payload（帳號識別／Cookie），不存密碼／成績。30 分鐘硬到期，登出立即刪除，Cron 清除過期列；AES 金鑰由 Cloudflare secret 提供，替換會使既有 session 失效。同 session 查詢使用 D1 原子鎖，避免 WebForms 狀態互相覆蓋。登入有 IP／帳號限流與 JSON／Origin 檢查。Native 首版預期使用 cookie jar；Bearer token／安全儲存 adapter 尚未實作。

課表、歷年成績及校曆透過同一 snapshot 提供乾淨 DTO。成績查詢必須完成明細頁的 ReQuery postback，再依欄名解析；初始空外殼不是無成績。校曆 adapter 只讀固定的教務處公開來源，回傳跨日活動、上課週次與明確停課日。臨時異動仍以教師／校方通知為準，來源異動或不支援學年時回報 unavailable。

前端可手動更新；更新失敗、401 或 session 硬到期都保留本機快照。課表／成績保存於 IndexedDB，部分失敗不阻擋已取得內容；教務 Cookie 不存於前端資料庫。


## 平台移植

選擇 Capacitor 是為了沿用既有 React DOM UI；`packages/contracts` 與 `packages/api-client` 亦可直接用於其他原生前端。先不產生空的 Android／iOS 專案。真正封裝時：

1. 加入 Capacitor core、CLI 與對應平台，設定唯一 appId、appName、`webDir: dist`。
2. 原生 build 停用 PWA service worker，以封裝資產版本為準；設定 HTTPS API base URL。
3. 在 `src/platform/` 注入平台實作，UI 與共用 client 不直接 import plugins。web 版尚未做 push 訂閱，通知／背景能力誠實回傳 unsupported。
4. 原生 session 用 Keychain／Keystore 等安全儲存；一般外觀偏好仍可使用 preferences。
5. 背景工作只呼叫自家 API；Android WorkManager、iOS BGTaskScheduler 的排程由 OS 決定，不能承諾固定頻率。通知的 permission／token 更新／取消訂閱／登出清除需各自測試。
6. iOS 建置／簽章需 macOS 與 Xcode，Android 需 Android Studio；本次未建置原生 binary。

## PWA 與資料

Manifest、192／512 圖示、Apple touch icon、SW precache 已建立，圖示由原有中文定稿縮放。SW 只快取公開程式殼與字體，不快取 `/api`、帳密或個資。首次需連線；安裝後離線可開啟殼與重試頁。個人資料保存於 IndexedDB，重新整理讀取本機快照，不觸發教務同步。

SW 下載新版後啟用，不提示或強制重載正在操作的頁面；下次開啟或重整載入新版。API 不進 SW cache。個人資料改存 IndexedDB，詳見 [LOCAL-DATA.md](LOCAL-DATA.md)。

## 監測邊界

Cron 每 15 分鐘探測公開入口，已設定實測的 Default.aspx 與六個表單標記，Discord secret 已啟用。登入後協定是使用者請求時驗證，沒有拿使用者密碼做定時登入；校方單一帳號重登入可能干擾使用者，定時登入 canary 須另配專用測試帳號。

單次失敗先記錄，連續兩次才告警；異常每 6 小時最多提醒一次，恢復另通知。Webhook 失敗保留 pending，下次 Cron 重試；只送固定錯誤碼、時間和檢查範圍，不送 HTML／帳號。Discord mentions 關閉。

KV 是 eventual consistency，此設計適用單一低頻 Cron，通知為 best effort，重複排程或送出後寫入失敗可能重複通知，不保證 exactly once。提高可靠性時再改用序列化 state／outbox。若整個 Worker 或 Cron 停止執行，自身無法發告警；正式服務還需由外部 uptime monitor 檢查 `/api/v1/status` 的 stale 欄位（45 分鐘）。

## 參考
- [Cloudflare Workers static assets](https://developers.cloudflare.com/workers/static-assets/binding/)
- [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
- [Capacitor workflow](https://capacitorjs.com/docs/basics/workflow)
- [Vite PWA](https://vite-pwa-org.netlify.app/guide/)

## Runtime 邊界
Cloudflare 是正式部署 adapter，另有 Node 單程序 runtime。API、教務協定及 session 加密共用；D1、Workers AI 與入口位址辨識隔離於 runtime。詳見 [RUNTIMES.md](RUNTIMES.md)，完整自架部署在第一版穩定後進行。

## 修改時如何判斷是否抽象

以下是檢視訊號，不是強制重構條件：小功能牽動不相關責任；相同 provider 呼叫或會演變的驗證、錯誤轉換、解析散落多處；模組混合多種變動原因；修 bug 常改到無關程式；核心邏輯難以隔離外部服務測試。條件分支或檔案數量本身不是問題，先看這些程式是否應一起變動。

優先處理當前修改碰到的邊界。例如 HTTP 請求與錯誤映射留在 API 邊界，複雜流程或解析在需要獨立測試時抽出；簡短的協調與 parser 可以暫時同檔。不要為了指定檔名的「單一職責」拆出只有轉呼叫的層。

Provider 細節集中在 adapter 或 runtime，UI 只接觸乾淨 API。OCR、通知、儲存與限流的替換應侷限於邊界；依現有需要使用小型介面或函式／transport 注入，不要求現在備齊第二套實作。Cloudflare 與 Node 共用已抽出的契約，但允許能力尚未配置並明確回報；目前狀態見 [RUNTIMES.md](RUNTIMES.md)。

較大修改的 PR 用幾句話說明新增耦合放在哪裡、責任如何分配，以及核心測試如何隔離外部服務。有實際影響時才補充 Android／iOS 或 runtime 移植的取捨；不必逐項回答固定問卷，也不為這份提醒擴大修改範圍。

本機資料的純模型／JSON 驗證在 `src/platform/workspace-model.ts`，IndexedDB 在 `local-db.ts`；教務快照與使用者覆寫分開，更新快照不清除備註、配色或自訂課程。帳密 vault 注入儲存及裝置保護能力，可用 fake adapter 與真實 Web Crypto 測試。WebAuthn／IndexedDB 僅在平台邊界；Android／iOS 後續替換此邊界，Cloudflare／Node 後端不新增依賴。

分段同步使用 /api/v1/sync?section=courses|grades，以及公開 /api/v1/calendar?term=115-1。仍由 API client 取得乾淨部分 DTO；前端只負責排序、合併及保存，校方協定留在 adapter。每個受保護請求沿用 session 原子鎖，前端順序執行，切頁只改未開始項目的順序。session 狀態查詢不抓教務資料。SessionStore 新增 replaceAccount 原子取代，D1 batch 与 Node 記憶體實作一致；沒有引入部署平台相依到 UI。

前端錯誤翻譯在 `src/lib/error-message.ts`，HTTP client 僅保存狀態與追蹤識別；API 追加可選 `diagnosticCode`，不改既有穩定錯誤碼或 runtime 相依。刪除本機資料由 IndexedDB 邊界處理，離線登出待辦不包含憑證，啟動時先處理撤銷再探索登入狀態。帳密備援維持不可匯出 AES 金鑰，未引入 PIN 或新儲存格式。

啟動僅探索 session，不抓資料。使用者操作後的登入／解鎖均以同步 ref guard 阻止重入；同步 401 至多觸發一次使用者授權的儲存帳密重登，重登後的同步不再遞迴恢復。429 停止剩餘項目，同批其他失敗集中一則 ErrorDialogs 並保留每個 requestId。登入 IP／帳號限流與同步鎖各有 diagnosticCode，後端限流閾值不放寬。瀏覽器回歸脚本見 scripts/verify-session-browser.js（Playwright CLI run-code --filename），使用假 transport 和合成加密帳密，不呼叫校方。

分頁 UI 偏好由 `src/lib/page-state.tsx` 與 `src/platform/view-state.ts` 分開 React／儲存邊界，使用獨立 v1 sessionStorage 命名空間與工作區 key；不改既有 IndexedDB 或備份格式。資料讀完才建立頁面狀態，啟動即使目前 owner 同為 local 仍從 IndexedDB 載入。核心假期判斷為純函式，瀏覽器恢復／捲動／刪除以合成資料驗證；沒有新增 backend 或 runtime 耦合。

### 全學期課表同步

Bootstrap 沿用 api-client 的單學期乾淨 API，主要資料完成後序列取得歷史課表；不新增後端批次協定或並行操作同一教務 session。每學期成功即寫入既有 IndexedDB timetables，失敗保留快取；401／429 停止後續請求，沿用一次重登與錯誤批次彈窗。一般同步比原先多出已知歷史學期數量的 API 請求，只有使用者明確同步或登入時執行。無新 provider、runtime 耦合或儲存格式變更；Android／iOS 共用相同 API 與協調語意。以 fake HTTP 瀏覽器測試驗證序列、完整取得、背景導覽、快取及限流停止。

課程詳情、活動編輯、分類管理各自使用小型 UI 元件；校方活動的自動分類是純呈現函式，覆寫保存在本機 Workspace，不改 backend DTO 或停課規則。沿用 platform 儲存與 JSON 備份邊界，沒有 Cloudflare／Node／原生 SDK 新耦合。分類為 v1 可選欄位相容擴充，舊資料透過讀取預設與匯入補值升級；fake workspace 與瀏覽器測試隔離真實教務系統。

### 教務請求的生命週期

同一個 api-client 的課表、成績及快照請求共用序列，統一整批流程內的教務請求生命週期。尚未送出的工作可取消；已送出的請求不因頁面取消等待而中止連線，序列須等回應完整結束才釋放。UI 仍立即收到取消訊號，不更新已離開的頁面。前一筆失敗時停止已排隊工作，避免 429 後連續重送；後續明確操作可重新嘗試。公開校曆不占這個序列。

這是單一 client 實例內的協調，不能取代後端 session 鎖。重整、其他分頁／裝置、網路失敗或 Worker 中断後，前端不持有上一個請求的 Promise；後端仍可能忙碌直到完成或 busy_until 到期。SYNC_ALREADY_RUNNING 是鎖衝突，不代表登入頻率超限，也不能僅從查詢編號判定是哪個來源。未在此次修改中加入跨頁面持久工作佇列或自動重試。

回歸：fake transport 檢查取消後底層請求仍活躍、後續教務請求等待、公開校曆可獨立進行、排隊取消不送出、429 截止排隊；瀏覽器檢查切換已保存／未保存學期都不發請求，僅右上整批同步循序取得資料。這個協調不引入 Cloudflare、React、Node 或平台 SDK 型別。

課表頁已移除 load／onChange 等取得資料介面及單學期重新取得入口。TimetableView 只讀 Workspace，未保存學期提示使用右上整批同步；Bootstrap 是唯一 UI 教務同步協調者，內部依校方協定逐學期查詢。共用 API 序列仍保留取消／鎖衝突防護，但不以此取代單一操作入口。
