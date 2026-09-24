# 架構與責任邊界

本文件描述目前的責任分配與必須保持的行為；開發、重構與問題分級依 [DEVELOPMENT.md](DEVELOPMENT.md)。歷史驗證不作為當前候選已通過的證據。

## 相依方向

```mermaid
flowchart LR
  UI[React PWA] --> Client[HTTP client / DTO]
  UI --> Platform[本機資料 / 平台能力]
  Client --> Proxy[Caddy HTTPS / 主部署]
  Proxy --> API[API]
  Client -. Cloudflare 暫緩 .-> Gateway[Web Worker gateway]
  Gateway -->|Service binding| API
  API --> Adapter[教務 adapter]
  Adapter --> NTOU[校方系統]
  Runtime[Cloudflare / Node runtime] --> API
  Runtime --> Monitor[監測核心]
  Monitor --> Entry[公開入口]
  Monitor --> Notify[狀態儲存 / 通知 transport]
```

| 位置 | 責任 | 禁止混入 |
| --- | --- | --- |
| `src/` | UI、呈現、使用者操作協調 | 直接 fetch 遠端資料、教務解析、原生 SDK |
| `src/lib/` | 純模型、呈現邏輯與可注入依賴的同步協調；React 邏輯另置 hook 或 TSX | 校方協定、部署平台相依 |
| `src/platform/` | IndexedDB、偏好、帳密保護、平台能力 | 教務解析；未實作能力偽裝成功 |
| `packages/contracts/` | 純 TypeScript DTO、錯誤碼與執行期欄位驗證 | React、Workers、平台 SDK |
| `packages/api-client/` | HTTP、API 錯誤與教務請求序列 | HTML、校方 Cookie、parser |
| `backend/api.ts` | HTTP 驗證、授權、錯誤映射與流程接線 | UI、平台實作細節 |
| `backend/adapters/` | 登入／session 協定、解析、正規化 | UI、D1、Workers AI、Node 專屬 API |
| `backend/monitoring/` | 定時探測狀態與告警決策 | 依賴使用者開啟 App |
| `backend/runtime/` | 平台 adapter 與依賴組合 | 複製共用業務規則 |
| `edge/` | 靜態資產、同源 API gateway | 教務邏輯；繞過 service binding |

`check:boundaries` 檢查部分相依違規，包括 backend 回流 UI／API client、UI／client 引入已知 parser／Cookie 套件、UI 常見全域 fetch 呼叫與部署平台相依；純 Node 型別檢查補上可移植性驗證。靜態檢查不涵蓋任意動態別名，也不能證明單一職責。API 路由與協定細節見 [PROTOCOL.md](PROTOCOL.md)。

## 同步與 session

- `Bootstrap` 是 UI 教務同步的唯一操作入口，負責登入、畫面狀態與依賴接線；`sync-run.ts` 負責一次同步的順序、帳號核對、錯誤停止與保存，API／儲存可注入。頁面切換、學期切換與重新整理不自行同步。使用者要求同步或完成登入後，先處理主要資料，再循序取得已知歷史學期。
- `login-run.ts` 負責一次登入、核對本次登入回應與後續 session 的身份相同、工作區接管、帳密保存選擇及交接一次同步；API、儲存、vault 與畫面發布均由呼叫端注入。`guest-workspace.ts` 只定義訪客合併規則。工作區與 active-owner 同一 transaction 提交後才發布至畫面；`Bootstrap` 保有操作互斥／世代及 React 狀態，同步交接後由該次 `refresh` 管理忙碌狀態。裝置解鎖留在使用者操作入口，不於啟動時自動觸發。
- 一次同步固定工作區 owner；課程、成績與歷史課表回應必須具有相同 `profileId`，缺失或不符即停止，不自動採用另一帳號或重登。舊工作不得發布到新工作區；同步只寫該工作區，不修改 `active-owner`。同分頁同步／登入未結束前，保存自訂內容或匯入須等待；表單仍保留。
- 切頁只調整未開始項目的順序。每學期成功即保存；失敗保留既有資料。401 停止受保護查詢，一次使用者操作至多用已保存帳密重登一次；429 停止剩餘項目，不放寬後端限流。錯誤集中呈現並保留各 requestId。
- 同一 api-client 的教務請求共用序列。排隊工作可取消；已送出的請求須等底層回應完成才釋放序列，UI 可立即停止等待。前一筆失敗停止已排隊工作，後續明確操作可重新嘗試；公開校曆不占此序列。
- Client 序列僅限同一實例，不能取代伺服器 session 原子鎖。跨分頁／裝置與重整仍可能碰到 `SYNC_ALREADY_RUNNING`；不能把鎖衝突當作登入限流，也不能以 requestId 推斷來源。
- Session 30 分鐘硬到期，登出即撤銷；同帳號新登入通過校方驗證後才原子取代舊 session。同步最後保存密文時原子核對期限、撤銷與鎖所有權，成功才授權回傳；不能以先讀後寫代替。舊工作不能更新或釋放新鎖；遲到的 GET／401 不清除瀏覽器 Cookie，以免覆蓋新登入。安全與 runtime 語意見 [AGENTS.md](../AGENTS.md)、[RUNTIMES.md](RUNTIMES.md)。
- Session Cookie 使用 Secure、HttpOnly、SameSite=Lax 與 `__Host-` 前綴；CORS 使用精確 allowlist，不使用 `*`，也不能代替認證。原生 cookie jar／安全儲存接線與 Bearer 認證尚未實作，不宣稱已可使用。

- `contracts/validation.ts` 是教務 DTO 的純驗證邊界；API client 在發布回應前依請求 section 驗證必需欄位與巢狀值，錯誤保留 requestId。分段同步只採用該 section 擁有的欄位。成績 `no_records_returned`／`unavailable` 保留最後已知成績並保存本次未取得狀態，正常完整回應才取代成績集合。

## 本機資料與呈現

- 頁面狀態由 `resource-state.ts` 的純判斷與 `ResourceView` 的互斥呈現共同管理：有內容時保留內容；沒有內容且該資源待抓取才顯示載入；其餘依登入狀態呈現登入或空白說明。成績與課表 View 提供各自的資料事實，不自行疊加載入與空白畫面；`App` 不在教務頁面上方再加第二套載入層。`Bootstrap` 單獨擁有本機讀取階段，準備好後才掛載 App。
- `hasTimetableContent` 區分預設本機快照與已取得的課表，依選中學期核對課程、歷史快取及自訂資料；其他 section 的成功不能代表課表已取得。`sync-run` 在既有進度 callback 發布剩餘歷史學期，`Bootstrap` 保存當次操作的短暫佇列並在結束時清除；課表只依其 section／學期是否仍待抓取顯示載入，不以全域 busy 推測。此資訊不持久化、不加入 HTTP DTO、不改變請求順序或帳號隔離。

- `App` 組合頁面、對話框與導覽；各 View 負責其呈現與頁面狀態。`preferences.ts` 定義 v1 偏好解析、倒數選擇與可注入的儲存操作，`use-preferences.tsx` 擁有已套用的偏好及保存結果，`use-theme.tsx` 單獨管理主題 DOM 效果。編輯器擁有未儲存草稿，取消不改偏好；設定／刪除對話框擁有確認與進度，不操作儲存實作。
- `workspace-model.ts` 管理純模型、集合上限及讀取／備份驗證；`workspace-write.ts` 在編輯、登入合併與同步提交前使用同一驗證器，並核對紀錄 key 與 owner。`local-store.ts` 只管理 IndexedDB transaction、版本衝突及世代；`local-db.ts` 組合驗證寫入邊界與頁面實例。工作區驗證失敗時不提交任何一筆紀錄、不發布同步結果，編輯器保留草稿；通過後仍以原有單一交易保存。教務快照與使用者覆寫分開。更新、登出或到期不刪除本機內容，遠端更新仍要求登入。
- `import-backup.ts` 協調匯入設定、工作區提交及失敗復原；UI 保留預覽並管理忙碌狀態。匯入的工作區提交沿用同步互斥與版本核對，成功後重新載入，由新文件接手畫面與偏好，避免舊畫面的副作用覆蓋匯入值；一般編輯仍立即發布至畫面。
- 跨分頁寫入須原子核對讀取版本，清空後舊世代不能保存；衝突停止同步且不發布衝突結果，保留編輯表單。單純容量不足仍允許呈現已取得的遠端資料並告知未保存。v1→v2 升級與回復限制見 [LOCAL-DATA.md](LOCAL-DATA.md)。
- 帳密 vault 注入儲存與裝置能力；WebAuthn／IndexedDB 留在平台邊界。裝置驗證取消不降級保存，備份不含憑證；細節與版本相容性見 [LOCAL-DATA.md](LOCAL-DATA.md)。
- `page-state.tsx` 與 `view-state.ts` 分開 React／儲存；資料讀完才建立工作區狀態。sessionStorage 僅保存按工作區隔離的 UI 偏好，不保存登入、彈窗或未完成表單。
- 本機刪除操作由儲存邊界處理；離線登出待辦不含憑證，啟動先處理撤銷再探索 session。API 錯誤由 `error-message.ts` 翻譯，不回顯原始回應。
- 校方活動分類只影響呈現，不改公告內容或停課判斷；教務課程覆寫不更改校方選課。UI 元件依編輯責任劃分，不依 JSX 行數拆分。

- 真實今日由 `current-date.ts` 的台北時鐘及 `use-current-date.ts` 的午夜／前景生命週期接線提供，不從教務 referenceDate 或 home.date 推導。瀏覽日期／週保留固定選擇，回到本月／本週後追隨真實時鐘；demo 日期獨立。時鐘不觸發遠端同步。
- `semesters.ts` 統一課表可選學期及本機解析，來源為目前快照、成績鍵、歷史快取和自訂課程 ID；只含自訂內容的學期明示未取得教務課表。無效選擇以目前學期回復，有效歷史選擇保留。
- 本機快照讀取也通過備份／DTO 驗證；不合法紀錄停止接管並進入恢復入口，保留原紀錄供匯出／匯入，禁止用空工作區覆蓋異常資料。

## 部署與平台能力

第一版為 PWA，可使用 Cloudflare 或單機 Node 自架。Node runtime 擁有 SQLite session／監測／限流狀態及本機 OCR 程序；Caddy 擁有 TLS、靜態 PWA 與同源 API 轉送。共用核心使用標準 Request／Response，平台 adapter 注入 session、OCR、狀態儲存與限流；不複製登入／解析／監測規則。能力、單程序限制與部署驗收見 [RUNTIMES.md](RUNTIMES.md)。

runtime 組合入口另提供標準 fetch 型別的 `transport`，API／監測流程明確向下傳遞；登入、分段同步、公開及課表附帶校曆、入口探測與通知均使用該實例依賴。AisSession 擁有每次操作的校方 Cookie jar，協定 adapter 保留 allowlist、redirect、期限、重試與回應上限；runtime 不持有共用 Cookie jar、不複製協定政策。核心測試直接注入 fake transport，不修改全域 fetch 或 class prototype。

目前主部署為單台 server 的 Node，Cloudflare 專屬交付暫緩。Node HTTP 入口擁有進行中請求准入，SQLite limiter 分別維持 socket IP 與帳號預算，OCR pool 擁有固定數目的常駐 worker；共用 API 只接收 solver 介面及標準錯誤，不知道程序池。超限不排隊保存帳密，回傳明確 busy；預設值與全校量能驗收見 [NODE-CAPACITY](NODE-CAPACITY.md)。原生客戶端的交付與仍缺的平台接線見 [CLIENTS](CLIENTS.md)。

SW 僅快取公開程式殼與字體，不快取 API 或個資。新版本下載後啟用，下次開啟／重整載入，不強制重載操作中的頁面。IndexedDB 支援已保存資料離線讀取；首次開啟仍需連線。

後續 Capacitor 沿用 Web UI 與乾淨 API，在 `src/platform/` 實作安全儲存、通知與 OS 排程；原生 build 停用 PWA SW，使用 HTTPS API。背景工作必須冪等、可取消，不承諾固定執行間隔；未實作回傳 unsupported。iOS 建置需 macOS／Xcode，不預先建立無使用情境的通用框架。

## 監測與限制

正式 Cron 每 15 分鐘、staging 每 5 分鐘探測公開入口；登入／課表／成績只在使用者請求或另行授權驗證時檢查。HTTP 200 不代表協定正常。故障第二次告警、持續異常每 6 小時提醒、恢復另通知；投遞失敗保留待重試狀態，通知不含個資。

KV 最終一致，通知為 best effort，程序中斷可能重複投遞；現有 Cron 不能自行偵測自身停擺。操作、證據與容量分別見 [MONITORING.md](MONITORING.md)、[CAPACITY.md](CAPACITY.md)。已知缺口依 [QUALITY.md](QUALITY.md) 分級處理，不以「日後再說」取代排程。
