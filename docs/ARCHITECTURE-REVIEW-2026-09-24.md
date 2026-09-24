# 責任分層審查（2026-09-24）

審查基準：`2aa20934fa1da88536346c69cee129307fe37a8e`。範圍為 contracts、API client、API／session、教務 adapter、兩種 runtime、監測、gateway 及前端平台接線；以實際 import、依賴注入、狀態所有權與既有行為測試核對。這不是逐行安全稽核或候選發布驗收。

## 結論與目標對照

目前大致符合責任分層，後端比前端平台切換完整。`backend/adapters/` 已承擔提案中 `backend/protocol/` 的責任，改名本身不會改善邊界。共用程式沒有直接引入 D1、Workers AI 或 Node 專屬 API；但網路依賴尚未完整由 runtime 接線，不能稱為全部副作用均已隔離。

| 提案責任 | 實際位置與判定 |
| --- | --- |
| DTO、錯誤碼 | `packages/contracts/index.ts`、`validation.ts`；只相依本層，包含共用執行期驗證，符合 |
| Native／Web 共用 client | `packages/api-client/index.ts`；可注入標準 fetch transport，負責 envelope、驗證、錯誤與請求序列；沒有校方 HTML／Cookie／parser，符合共用核心目標，原生 transport 尚未交付 |
| 校務登入、parser、正規化 | `backend/adapters/ntou/` 與公開校曆 adapter；協定集中，parser 有 fixture 回歸；純 TypeScript／標準 Web API 不等於無 I/O 的純函式 |
| Cloudflare 實作 | `backend/runtime/cloudflare/` 的 D1、OCR，`backend/index.ts` 的 Workers fetch／Cron 接線；符合，transport 接線缺口見 Q-035 |
| Node 實作 | `backend/runtime/node/` 已含 HTTP server、SQLite、持久限流、OCR pool、設定與生命週期；已超出「本機／測試 runtime」，是主自架 runtime，線上驗收仍依 R 項 |
| API 與自家 session | `backend/api.ts` 擁有 HTTP／授權／流程組合；`backend/auth/session.ts` 擁有 token、Cookie、加密與期限；storage adapter 擁有原子提交／鎖，分工合理 |
| Web 平台 adapter | `src/platform/` 已集中 IndexedDB、偏好與 WebAuthn，但同層也放純工作區模型及寫入規則；Web 組合固定，尚無 `web/` 子目錄或完整平台選擇入口 |
| Capacitor adapter | 尚無 `src/platform/capacitor/`、原生專案或套件；通知／背景排程明確回傳 unsupported，不能宣稱已完成 Keychain／Keystore 或原生登入 |
| 監測與 gateway | `backend/monitoring/`、`scheduled.ts` 處理伺服器監測，`edge/index.ts` 僅 API service binding／靜態資產；應保留為獨立責任 |

`packages/` 目前是 repository 內共用原始碼分層，沒有各自的 package.json 或 npm workspace 發布邊界。這不妨礙本專案共用；若未來要由另一個 repository 消費，再依實際需求建立 package exports／建置契約。

## 發現

### Q-035／P2：網路依賴注入未從 runtime 貫通至流程

- `backend/api.ts:112` 直接呼叫 `loadCalendar(term)`；第 180 行以預設 transport 建立 AisSession，第 234 行明確傳入全域 fetch。`backend/runtime/ports.ts` 只有 session、solver、limiter 等 port，沒有流程可使用的網路注入。
- `backend/adapters/ntou/academic.ts:37` 的校曆取得也使用預設 transport。`backend/monitoring/health.ts:172`／184 的探測與通知同樣未傳入底層已支援的 transport。
- 影響已出現在測試：`backend/api.test.ts:43`／89 等修改 AisSession prototype，352／385／415 等修改 globalThis.fetch；Node HTTP contract 也修改 prototype。無法只建立兩份 runtime 就隔離各自的網路依賴，測試會依賴內部 class／全域修改；未來調整 transport 容易遺漏校曆或監測路徑。
- 最小修正：由組合入口提供標準 transport 或窄操作 port，貫通登入、同步、公開／附帶校曆、監測與通知。Cookie jar、上游 allowlist、redirect、timeout、重試仍由共用協定擁有，不複製到兩份 runtime，也不必搬走所有使用標準 Web API 的函式。
- 關閉證據：fake transport 經 runtime 注入，兩份 runtime 可同程序獨立執行；API 與監測核心的目標測試不再替換 globalThis.fetch／AisSession prototype；既有 session 撤銷、期限、鎖與協定回歸通過。

### Q-036／P2：相依檢查漏擋明確禁止的方向

`scripts/check-boundaries.mjs` 能抓部分 import 與 fetch，文件也已說明不是完整證明；本輪進一步實測下列違規輸入均得到空 violations：

| 虛擬檔案 | 傳給 checkSource 的內容 |
| --- | --- |
| `backend/adapters/ntou/example.ts` | `import { emptyWorkspace } from '../../../src/platform/workspace-model.ts';` |
| `packages/api-client/example.ts` | `import { load } from 'cheerio';` |
| `packages/api-client/example.ts` | `import { CookieJar } from 'tough-cookie';` |
| `src/view.tsx` | `window.fetch('/api/v1/snapshot');` |
| `src/view.tsx` | `import { load } from 'cheerio';` |

這些是對現有 checker 的記憶體輸入，沒有把違規碼加入專案；本輪未發現實際 production 檔案採用這些違規 import。缺口在於依賴回流、parser／Cookie 套件與常見 fetch 寫法可通過既有綠燈，增加後續移植與審查負擔。

最小修正是補齊明確相依矩陣、已知協定套件及 window.fetch 的負例，保留平台 transport、contracts 驗證與 gateway service binding 正例。不要求靜態工具證明任意 JavaScript 別名都安全，人工架構審查仍須保留。關閉條件為上述負例遭拒、合法案例通過及完整 check 通過。

### 既有 R-005：前端還不是可直接切換的 Web／Capacitor 組合

`src/platform/index.ts:14` 固定 `kind: 'web'`，服務介面僅偏好、通知、背景排程；`local-db.ts:4` 固定 IndexedDB，`credentials.ts:176` 固定 Web device，`src/Bootstrap.tsx:29` 直接建立預設 fetch client。底層 `createLocalStore`、`createCredentialVault`、`runLogin`、`runSync` 已有可注入介面，這是可沿用的基礎，但只新增 capacitor 目錄或切換 kind 不會切換實際能力。

此項屬已記錄的原生交付缺口，不另重複列成新缺陷。在 Android 實作時，將 Web 實作歸入 web 邊界，透過單一組合入口選擇 API transport、vault 與 storage；純工作區規則維持共用。Keychain／Keystore 的 vault 可實作窄操作介面，不必硬套 WebAuthn PRF／CryptoKey 紀錄格式。原生 session、取消裝置驗證、資料隔離及匯入匯出須依 CLIENTS 實機驗收。

## 處理順序與驗證

1. 第一版候選前處理 Q-035、Q-036，先補行為證據再做最小接線／checker 修正。
2. 依既有 PWA → Android → iOS 次序交付 R-005；不以改資料夾名稱取代平台接線。
3. 保留 auth、monitoring、http 與 gateway 責任；不為對齊示意樹把它們塞回 api.ts 或 parser。

本輪 Node v24.11.1 執行 `npm run check` 通過，含格式、相依、migration、既有自動測試、四組型別與 PWA 建置；另執行上述五個 checker 負例探針，均確認漏擋。本輪只新增審查文件與品質登錄，沒有修改 production 程式、執行真實帳號登入、發送通知、部署或進行原生實機驗收。完整 check 通過不關閉 Q-035／Q-036。
