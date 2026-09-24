# NTOUer 開發規則

開發流程、文件分工、問題分級與完成條件以 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) 為準；待處理問題記錄於 [docs/QUALITY.md](docs/QUALITY.md)。

日常讀本文件、DEVELOPMENT 及受影響模組的現行契約；QUALITY 只核對相關未解項。歷史報告按需追查，不要求每次通讀、新增報告或重複抄錄驗證證據。

## 產品與平台
- 主部署目標為單台 Linux server 的 Node 自架；Cloudflare 專屬部署／容量驗收暫緩，保留既有 adapter。支援目標為 iOS／Android PWA 與 Capacitor Android／iOS App；交付順序先 PWA，再 Android App、iOS App，不得把原生 SDK 混入頁面。決策與驗收見 docs/NODE-CAPACITY.md、docs/CLIENTS.md。
- PRODUCT.md 是產品範圍，DESIGN.md 是現有視覺規範。避免為架構修改重做視覺。
- 真實登入／課表由後端提供，示範資料只用獨立 demo API。不得將尚未回傳的成績、校曆或健康檢查標成成功。

## 相依方向（CI 部分檢查，仍須審查）
- `src/`：UI、呈現邏輯；只經 `packages/api-client` 讀取遠端資料。
- `packages/contracts/`：純 TypeScript DTO、錯誤碼；不得相依 React、Workers 或平台 SDK。
- `packages/api-client/`：標準 HTTP client，可供 Web／Android／iOS 共用；禁止教務 HTML、Cookie 與解析器。
- `backend/adapters/`：教務協定、登入／session、解析、正規化；只向 API 回傳乾淨 DTO。
- `backend/monitoring/`：定時探測、狀態與告警；不能依靠使用者開著 App。
- `src/platform/`：儲存、通知、背景同步的能力介面與各平台實作。UI 先檢查 capability，未實作回傳 unsupported。
- `edge/`：前端靜態服務及同源 API gateway，只透過 service binding 轉送，禁止教務邏輯。
- 新增 API 使用 `/api/v1`，有明確狀態碼、requestId、錯誤碼；不相容變更另開版本。

## 教務協定與安全
- 使用者帳密只用於已授權帳號的唯讀登入／課表／成績驗證；不選課、不更改資料。依使用者指定的 Course-Watcher 流程由後端辨識驗證碼並正常提交，不跳過校方驗證；MFA 等額外要求需使用者完成。
- OCR provider 僅接收驗證碼圖片，禁止將帳密、Cookie、學籍頁或任意使用者圖片傳入；辨識最多三次，未知登入失敗停止。
- 帳密、Cookie、token、Discord webhook、未去識別的 HTML/HAR 不得提交、記錄或回傳前端。用 `.dev.vars`、Cloudflare secrets；Node 用未追蹤且限制權限的 `.env.node` 或部署環境。
- VITE_* 全屬公開值，禁止放 secrets；localStorage／SW Cache 不保存帳密、session 或學生成績。
- 個人資料與自訂內容可保存於 IndexedDB，帳號隔離；帳密僅在使用者選擇後經平台保護／本機加密保存，禁止明文、JSON 備份及日誌收錄。裝置驗證取消不得降級保存，不另設應用程式 PIN。詳見 docs/LOCAL-DATA.md。
- Session 使用 D1（Cloudflare）或 SQLite（Node）保存 AES-GCM 加密的使用者識別／教務 Cookie，token 僅存 hash；30 分鐘硬到期、登出撤銷、同 session 同步加鎖。伺服器不保存密碼；修改時須維持 CSRF、限流與資料最小化。
- 對上游使用固定 allowlist、timeout、回應大小上限、有限重試。協定 parser 改動必須附去識別 fixture 與 regression test。
- 區分網路可達、公開入口結構、登入、課表、成績健康；HTTP 200 不代表協定正常。
- 錯誤時不回傳 demo 冒充成功。不得將個人資訊或 secrets 放進 Discord。
- 修課以選課清單為準，課表只提供已知時段。不一致格子先以原 session 唯讀查課程明細，依開課序號或課碼／班別對應；仍不符才略過並記錄去識別異常，不阻斷成績／校曆。保留所有已選課並明確標示部分課表；登入過期仍須拒絕。
- 背景抓取由 OS 排程，不能承諾 iOS／Android 固定間隔。排程需冪等、可取消，仍只呼叫自家 API。

## 工作與驗證
- Node.js 24；使用 npm lockfile。小步提交：`feat:`、`fix:`、`docs:`、`chore:`。
- 主分支 `main`，功能分支 `feat/...`、修正 `fix/...`，以 PR 合併。禁止 force push、提交機密或未驗證產物。
- 程式／設定每批交付前執行一次 `npm run check`，迭代時跑相關測試；純文件用 `npm run check:docs` 並核對內容。驗證後只補文件不用重跑整套；Workers config 另依 DEVELOPMENT 執行 types、staging build 與四組 deploy dry-run。
- 手寫 TS／TSX／JS／CSS 使用固定版本 Prettier，執行 `npm run format`；生成檔與上游 fixture 排除。禁止壓行、無理由 ignore 或用行數規避責任檢視。
- 協定、告警、授權、cache 邊界必須有行為測試。UI 變更驗證桌面／手機、載入／失敗／離線。
- 保留 requestId 與結構化事件，不記錄原始 request／response body 或 credential。
- 部署順序 API → Web；機密只經 secret 管理。未完成串接／通知設定要明確記錄於交付與文件。
- 測試版可直接迭代／部署；正式版 `app.ntouer.workers.dev` 只準備發布內容、驗證與回復方案，取得使用者對候選 commit 的明確確認才部署或切網域。main 合併不是發布核准；詳見 docs/RELEASES.md。
- 已公開的伺服器／使用者端儲存格式變更須附升級遷移及舊版回歸測試，不能要求清空資料。測試版未發布格式可重建；升正式版前補齊從上一正式版的遷移。

## Runtime 可移植性
- Cloudflare 僅是部署實作；backend 共用邏輯不得引入 ApiEnv、D1、Workers AI 或 Node 專屬 API。平台程式放 backend/runtime，各入口只組合依賴。
- 不為未實作的自架需求建立通用框架。Node 支援單機單 API 程序、SQLite 與本機 OCR；多實例／共享網路磁碟不支援。自架部署與驗收見 docs/RUNTIMES.md；完成程式不代表已通過真實帳號／公開網域驗收。
- SessionStore 保留原子鎖、到期與撤銷語意；Node 不信任代理標頭。新增 runtime 必須通過純 Node 型別與 HTTP contract 測試。

## 架構檢視
- 新增功能前說明受影響責任。該處已有或將形成責任交纏、重複規則、散落副作用或核心難以獨立測試時，先補行為回歸並處理邊界，再增加功能；按 DEVELOPMENT 驗收，不只搬檔或包 hook。
- 發現既有問題按 P0–P3 分級處理；需延後或跨 PR 追蹤的問題列 QUALITY，同批修好的局部 P3 在 PR 說明即可。不可只以成本或範圍忽略實際缺陷；評估須包含延後造成的缺陷、遷移與長期維護負擔。
- 抽取最小有效邊界，不為假想需求建框架；核心測試用 fake adapter／transport，真實整合另行授權驗證。責任與相依方向見 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。
- PR 說明行為與驗證；新增 provider／runtime、重構或改變資料流時，另說明責任、狀態所有權及實際移植影響。
