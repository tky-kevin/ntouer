# NTOUer 開發規則

## 產品與平台
- 第一版是 PWA，部署 Cloudflare。Android／iOS 後續以 Capacitor 共用 Web UI；不得把原生 SDK 混入頁面。
- PRODUCT.md 是產品範圍，DESIGN.md 是現有視覺規範。避免為架構修改重做視覺。
- 本版仍是 demo API。不得把模擬課程、成績或健康檢查標成真實同步。

## 相依方向（CI 檢查）
- `src/`：UI、呈現邏輯；只經 `packages/api-client` 讀取遠端資料。
- `packages/contracts/`：純 TypeScript DTO、錯誤碼；不得相依 React、Workers 或平台 SDK。
- `packages/api-client/`：標準 HTTP client，可供 Web／Android／iOS 共用；禁止教務 HTML、Cookie 與解析器。
- `backend/adapters/`：教務協定、登入／session、解析、正規化；只向 API 回傳乾淨 DTO。
- `backend/monitoring/`：定時探測、狀態與告警；不能依靠使用者開著 App。
- `src/platform/`：儲存、通知、背景同步的能力介面與各平台實作。UI 先檢查 capability，未實作回傳 unsupported。
- `edge/`：前端靜態服務及同源 API gateway，只透過 service binding 轉送，禁止教務邏輯。
- 新增 API 使用 `/api/v1`，有明確狀態碼、requestId、錯誤碼；不相容變更另開版本。

## 教務協定與安全
- 使用者帳密只用於已授權帳號的唯讀登入／課表／成績驗證；不選課、不更改資料、不繞過 CAPTCHA/MFA。
- 帳密、Cookie、token、Discord webhook、未去識別的 HTML/HAR 不得提交、記錄或回傳前端。用 `.dev.vars`、Cloudflare secrets。
- VITE_* 全屬公開值，禁止放 secrets；localStorage／SW Cache 不保存帳密、session 或學生成績。
- 真正登入功能上線前須完成 session 隔離、過期／登出撤銷、加密金鑰管理、CSRF、速率限制與最小資料保存設計。
- 對上游使用固定 allowlist、timeout、回應大小上限、有限重試。協定 parser 改動必須附去識別 fixture 與 regression test。
- 區分網路可達、公開入口結構、登入、課表、成績健康；HTTP 200 不代表協定正常。
- 錯誤時不回傳 demo 冒充成功。不得將個人資訊或 secrets 放進 Discord。
- 背景抓取由 OS 排程，不能承諾 iOS／Android 固定間隔。排程需冪等、可取消，仍只呼叫自家 API。

## 工作與驗證
- Node.js 24；使用 npm lockfile。小步提交：`feat:`、`fix:`、`docs:`、`chore:`。
- 主分支 `main`，功能分支 `feat/...`、修正 `fix/...`，以 PR 合併。禁止 force push、提交機密或未驗證產物。
- 修改後執行 `npm run check`；Workers config 改動另跑 `npm run types`、兩個 Worker deploy dry-run。
- 協定、告警、授權、cache 邊界必須有行為測試。UI 變更驗證桌面／手機、載入／失敗／離線。
- 保留 requestId 與結構化事件，不記錄原始 request／response body 或 credential。
- 部署順序 API → Web；機密只經 secret 管理。未完成串接／通知設定要明確記錄於交付與文件。
