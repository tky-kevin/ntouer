# 海大人 NTOUer

國立臺灣海洋大學校務整合 PWA。第一版提供唯讀教務資料、本機課表／活動與離線檢視；後續原生版沿用 Web UI。範圍及驗收見 [PRODUCT.md](PRODUCT.md)，目前品質待辦見 [QUALITY.md](docs/QUALITY.md)。

## 本機啟動

使用 Node.js 24（至少 24.11.0）與 npm lockfile：

```sh
npm ci
# 首次複製 .dev.vars.example 為 .dev.vars，不覆蓋已有值
npm run dev:api # 終端一
npm run dev     # 終端二；http://127.0.0.1:5173
```

Workers AI binding 會使用遠端額度；真實帳號驗證須另有授權。Node 可使用 SQLite 與本機 ddddocr／ONNX 完成單機自架，不需雲端 OCR。Docker Compose、HTTPS、本機啟動及備份回復見 [Node 部署指南](docs/NODE-DEPLOYMENT.md)，責任與限制見 [RUNTIMES.md](docs/RUNTIMES.md)。

```sh
npm run format       # 手寫 TS／TSX／JS／CSS 格式化
npm run check        # 格式、邊界、migration 基線、測試、型別與建置
npm run build        # 型別檢查與正式模式資產建置，不部署
npm run dev:full     # 使用已建置 assets 啟動兩個 Workers
```

瀏覽器回歸只用合成教務回應與隔離的本機資料，不需帳密或啟動 API：

```sh
npx playwright install chromium  # 首次安裝；Linux CI 加 --with-deps
npm run test:browser             # 建置、啟停 preview、逐份執行全部情境
npm run test:browser -- date-term # 只執行名稱符合的情境
```

執行前釋放 4173 port。runner 使用 lockfile 固定的 Playwright、每份情境建立新 context，結束關閉瀏覽器及 preview；任一失敗回傳非零並保存 `output/playwright/results.json` 與截圖。離線重載情境啟用實際 PWA service worker，其餘封鎖 service worker；外部請求與未提供合成回應的 API 不會送到校方。若無法下載 Chromium，可指定已安裝的瀏覽器，例如 PowerShell `$env:PLAYWRIGHT_CHANNEL='msedge'`，驗證紀錄須註明此差異。CI 執行同一命令，失敗上傳 `output/`。

## 資料與發布

教務登入與查詢由後端執行，示範資料使用獨立 API。教務快照、自訂課程與活動保存於 IndexedDB，登出／到期後仍可查看本機內容；遠端更新須登入。JSON 備份不含帳密、Cookie 或 token，完整契約見 [LOCAL-DATA.md](docs/LOCAL-DATA.md)。

`npm run deploy` 只部署測試版 API → Web。正式發布須完成品質與候選驗證，再取得使用者對精確 commit 的核准；合併 main 不代表發布許可。環境網址、遷移與回復統一見 [RELEASES.md](docs/RELEASES.md)。

## 開發文件

| 需要做的事 | 文件 |
| --- | --- |
| 開始修改、判斷重構與問題優先級 | [AGENTS.md](AGENTS.md)、[DEVELOPMENT.md](docs/DEVELOPMENT.md) |
| 核對產品與介面 | [PRODUCT.md](PRODUCT.md)、[DESIGN.md](DESIGN.md) |
| 理解責任與資料流 | [ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| 修改教務、資料格式或 runtime | [PROTOCOL.md](docs/PROTOCOL.md)、[LOCAL-DATA.md](docs/LOCAL-DATA.md)、[RUNTIMES.md](docs/RUNTIMES.md) |
| 部署、監測、容量及正式發布 | [OPERATIONS.md](docs/OPERATIONS.md)、[MONITORING.md](docs/MONITORING.md)、[CAPACITY.md](docs/CAPACITY.md)、[RELEASES.md](docs/RELEASES.md) |
| 檢視第一版未解問題與驗收缺口 | [QUALITY.md](docs/QUALITY.md) |

日期命名的測試／發布紀錄是歷史證據，不代表當前版本已通過。文件分工與更新規則見 DEVELOPMENT。
