# Node 主線與容量控制：2026-09-24

使用者將主部署改為單台 server 的 Node 自架，要求全海大學生可穩定使用並支援 iOS／Android PWA、Android／iOS App。已同步產品、工作規則、README、runtime、部署、發布與品質待辦；Cloudflare adapter／歷史文件保留，專屬發布及用量驗收暫緩，沒有停用線上服務。

本輪在 `fix/quality-contracts` 的未提交工作樹延續 Q-026–Q-030 修復。新增 Q-031 容量控制：Node config 擁有可設定邊界，SQLite 擁有持久化登入計數，HTTP server 擁有工作准入計數與釋放，OCR pool 擁有固定模型槽位，單 worker 維持圖片協定／逾時／重啟。共用 API 只把 SERVICE_BUSY 映射為 503／Retry-After，不依賴 Node 類別；Cloudflare 的限流設定與 OCR adapter 未改。

預設 socket IP 300 次／分鐘、每帳號 5 次／分鐘、HTTP 64 個進行中工作、2 個 OCR worker；上限和取捨見 [NODE-CAPACITY.md](NODE-CAPACITY.md)。不信任代理標頭，不排隊保存帳密、不自動重送登入；沒有 schema 變更或 migration。提高准入額度不代表已能承受該成功吞吐量，目標機／上游負載仍未驗收。

新增 [measure:node](../scripts/measure-node-load.mjs) 只啟動自己的 loopback HTTP 和合成 SQLite，模擬校方及 OCR 延遲，不接受遠端 target 或真帳密。2026-09-24 本機 Windows 測得 15 秒／每秒 5 次登入流程，75 次登入→session→登出全部完成，0 失敗；p95 約 172 ms、API peak RSS 約 104 MiB、event-loop p99 約 21.5 ms。主機為 18 logical CPU／31.5 GiB RAM，並非部署 server；沒有真 OCR、TLS、Caddy 或完整課表／成績同步，不能換算全校容量。

回歸涵蓋：兩張圖片並行／第三張忙碌、失敗槽位釋放、部分模型啟動失敗關閉全部模型、HTTP 超限不進入處理且 health 仍可回應、槽位釋放、帳號限流不因代理額度放寬、分鐘到期、OCR 忙碌不提交帳密。相關測試列於 QUALITY 的 Q-031。

最終驗證：`npm run format`／`npm run check` 通過，298 項測試、四組型別與 PWA 建置；34 份 Markdown 相對檔案連結可解析，`git diff --check` 通過。此次另跑 Windows Edge 的 session 與 quality-boundaries 兩份桌面／手機情境，全過；前一輪 17 份完整瀏覽器結果保留為前一輪證據。

API／Web Docker 映像重新建置成功，`npm run test:node-deploy` 於隔離 network／volume 通過 HTTPS／no-store、session 重啟保留、登出撤銷及 SIGTERM 正常退出，預設兩個 OCR 模型可完成啟動；離線本機 OCR 的五張合成圖片全部匹配且拒絕無效圖片（smoke 0.46 秒，非吞吐量或校方準確率）。測試資源已由工具清理。建置與驗證紀錄在 ignored `output/node-*-build.log`、`output/node-check.log`、`output/node-deploy-verification.log`。本機建置容器未替換現有站台，也未發布到公開 server。

本輪另確認 Q-032：公開校曆 backend 已支援，但未登入 Web 更新入口仍要求登入。已列 P2／Node PWA 候選前修復。原生 App 尚未建置；[CLIENTS.md](CLIENTS.md) 是目標矩陣，並非已支援聲明。原生 transport／安全儲存、完整容量壓測、目標機發布取證及真實裝置仍未完成，不以文件更新關閉。
