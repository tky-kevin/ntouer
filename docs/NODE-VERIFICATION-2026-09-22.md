# Node 單機後端驗證（2026-09-22）

實作 commit：`8ee79d785520e6c95cc1c138a8d181d9d2ab8559`；前一筆 SQLite／備份實作為 `e005bcc`，基線為 `e4e2ce8805fcbcd9494865592ec9a6328f29e945`。分支 `feat/node-backend`。本紀錄只涵蓋下列本機／合成驗證，不代表真實帳號、公開自架域名或 Cloudflare 正式版已驗收。

## 行為與責任

Node 自行組合 SQLite、local OCR、設定與 HTTP transport，沿用共用 API／教務登入及解析／監測核心。SQLite 擁有加密 session、鎖、限流與監測狀態；Python 常駐程序只接收驗證碼圖片；Caddy 擁有 HTTPS、PWA 靜態資產與 API 轉送。前端、DTO、D1 migration 及瀏覽器儲存格式未變，無需清空使用者資料。

正式啟動缺少 key／OCR 或使用非 HTTPS public origin 時拒絕啟動。重啟保留合法 session 和限流；過期／撤銷／失去租約均不可提交資料。備份使用 SQLite backup API，prepare-restore 保留監測與限流、撤銷短期 session，避免復活備份後已登出的 token。清理不再依賴公開監測開關；Q-024／Q-025 關閉依據見 [QUALITY.md](QUALITY.md)。

## 已執行

| 項目 | 環境與結果 |
| --- | --- |
| `npm run format`、`npm run check` | Windows、Node 24.11.1；271 測試通過，格式／相依邊界／migration 基線、Web／Workers／edge／純 Node 四組型別及 PWA build 通過 |
| Node HTTP／SQLite 回歸 | 合成登入正常提交、Cookie flags、重啟／身份、CSRF、登出與再次重啟後撤銷；原子鎖、舊租約、期限、替換 rollback、跨連線、持久限流、未知 schema 拒絕、備份與安全回復通過 |
| OCR 程序協定 | 圖片輸入限制、只傳圖片、重用模型、忙碌拒絕、逾時、當機、異常／超量輸出、重啟及關機拒絕未完成工作通過；不記錄模型輸出或 Python 診斷 |
| 真實 Windows OCR | Python 3.11.15、ddddocr 1.6.1／ONNX Runtime 1.30.0；5/5 合成圖片正確、無效圖片拒絕；首次 smoke 約 7.98 秒；Node → 私有 Python 管道另行實測通過 |
| 容器 build／設定 | Linux amd64，Node 24.21.0、Python 3.11.2、Caddy 2.11.4；API／Web build 通過，Compose config 與 Caddy validate 通過 |
| `npm run test:node-deploy` | Docker internal network 無外網／無 host port；HTTPS、PWA、API no-store／404、未登入 401、登入輸入驗證、合成 session 重啟保留／撤銷、SIGTERM exit 0 全通過；本機 OCR 5/5，無效圖片拒絕，整段 OCR smoke 0.43 秒 |
| Cloudflare 回歸 | `npm run types`、`npm run build:staging` 與 `npm run dry-run` 四組 API／Web × production／staging 全通過，未部署 |
| 文件 | 相對連結核對及 `git diff --check` 通過；部署、環境設定、備份、回復與驗收見 [NODE-DEPLOYMENT.md](NODE-DEPLOYMENT.md) |

API image ID：`sha256:66db1f91a7bfc81aea3e7add359d7f30acab8e6c0f540e8917052ffc539b25fe`。
Web image ID：`sha256:c0cad70d77f1326e487271491e74eb333d937ad89c272f77a1aeeab957a22639`。

Docker 初次 PyPI 模型下載停滯，API build 使用主機從 PyPI 取得的同版本 Linux wheels，以 `--build-context ocr-wheels=./output/node-wheels --build-arg OCR_OFFLINE=true` 完成；未更換 provider 或套件版本。執行期隔離網路中的模型辨識成功，不需下載模型。CI 已接上一般 build 與相同部署回歸，但本次未推送，不能宣稱遠端 CI 已通過。

## 驗證界線

沒有登入校方、發 Discord、取得公開 TLS 憑證或部署公開站。5 張合成 OCR 圖片只能證明模型與程序接線可用，不能推定校方辨識成功率。真正上線前須取得目標環境與帳號授權，量測校方 captcha 的辨識／重試率及資源用量，再執行課表、成績、校曆、期限／撤銷與通知驗收。

單 API 程序、本機磁碟 SQLite；不支援多副本或共享網路檔案系統。Node 仍不信任代理 header，單一 Caddy 來源共用每分鐘五次登入上限；OCR 同時一個工作，忙碌明確失敗。此容量限制已揭露於部署指南，未將單機回歸視為大型流量驗收。
