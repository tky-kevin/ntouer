# Node 單機部署與維運

Node API + 本機 ddddocr／ONNX + SQLite，由 Caddy 提供 HTTPS 與靜態 PWA。同一台機器僅運行一個 API 程序；不需要 Cloudflare、雲端 OCR 或 GPU。共用協定、安全與容量限制見 [RUNTIMES.md](RUNTIMES.md)。本文件提供部署程序，不代表目前已有公開自架站或授權的真實帳號驗證。

本次實際環境、測試與映像紀錄見 [2026-09-22 驗證紀錄](NODE-VERIFICATION-2026-09-22.md)。

完整本機測試可用 `npm run dev:full` 啟動 HTTPS、前端熱更新及 Node／OCR 自動重啟；設定與模式切換見 [本機開發指南](NODE-DEVELOPMENT.md)。以下仍是建置後的部署／PWA 驗收模式。

## Docker Compose

需要 Docker Engine／Compose、可解析到主機的網域及開放的 TCP 80／443；UDP 443 為可選 HTTP/3。從 repository 根目錄執行：

```sh
cp deploy/node/.env.example deploy/node/.env
# 私下產生 key，填入 .env；不要放入 shell history、PR 或訊息。
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
chmod 600 deploy/node/.env
docker compose --env-file deploy/node/.env -f deploy/node/compose.yaml build
docker compose --env-file deploy/node/.env -f deploy/node/compose.yaml up -d
```

`.env` 填寫 SITE_ADDRESS（例如 `ntouer.example.org`）、API_ORIGIN（`https://ntouer.example.org`，無結尾 slash）、SESSION_ENCRYPTION_KEY。建置時下載 npm／Python 套件及模型；執行時 OCR 不連網。相依版本固定於 npm lockfile 和 OCR requirements。Caddy 自動取得／續期 TLS，API 不發布任何 host port。API 以非 root、唯讀 root filesystem、獨立可寫 `/tmp` 執行；SQLite 及憑證分別置於 named volumes，重建容器保留資料。

若 Docker 的模型下載特別慢，可先在主機用 pip 下載 requirements 的相同版本、符合容器 Python 3.11／CPU 架構的 wheels，再使用 `docker build --build-context ocr-wheels=/absolute/wheels --build-arg OCR_OFFLINE=true -f deploy/node/Dockerfile --target api -t ntouer-node-api:local .`。這只提供建置快取，仍按同一 requirements 安裝；缺檔會失敗，不會自行下載。不要混用 Windows 或不同 CPU 的 binary wheels。一般 Compose／CI 不需要這個選項。

請維持同一 Compose project 名稱與 volume，升級不要使用 `down -v`。更換 key 會使現有短期 session 無法解密；一般重啟／升級應沿用 key。Session 的帳號／Cookie 只存密文與 hash；資料庫另有公開監測狀態及短期限流鍵（socket IP／帳號 hash）。資料庫與備份須限制讀取權限，key 分開保存。不要把整個 repository 作為靜態 root。

監測預設關閉。要啟用時核對 NTOU_ENTRY_URL／NTOU_EXPECTED_MARKERS，再設定 ENABLE_SCHEDULER=true；只有填入有效 DISCORD_WEBHOOK_URL 並完成投遞驗證，才能宣稱通知可用。變更 env 後 `up -d` 重建 API。公開入口健康與登入／課表／成績健康不同；完整語意見 [MONITORING.md](MONITORING.md)。

## 不使用容器

安裝 Node.js 24（至少 24.11.0）及 Python 3.11／3.12。用專屬系統使用者運行，資料目錄及環境檔限該帳號存取。Linux 指令：

```sh
npm ci
python3 -m venv .venv-ocr
.venv-ocr/bin/python -m pip install -r backend/runtime/node/ocr/requirements.txt
.venv-ocr/bin/python backend/runtime/node/ocr/smoke.py
cp .env.node.example .env.node
chmod 600 .env.node
# 填入公開 HTTPS origin、key、OCR_PYTHON 絕對路徑
npm run start:node
```

Windows 使用 `python -m venv .venv-ocr` 與 `.venv-ocr/Scripts/python.exe`，環境檔用 ACL 限制帳號；不要將 key 加入 VITE_*。`start:node` 強制 production 設定驗證，OCR 無法載入時拒絕啟動；不會回退成假成功。啟動失敗只輸出去識別事件，檢查設定、資料目錄權限與上面的 OCR smoke，不要開啟憑證／上游 body 日誌。

`npm run build` 產生 `dist/`。以獨立 Caddy 安裝服務這個目錄，沿用 [Caddyfile](../deploy/node/Caddyfile) 的 API path／cache 規則，將 `api:8787` 改成 `127.0.0.1:8787`，將 `/srv` 改成 `dist` 的絕對路徑。HTTP 只用於 Caddy 到 loopback API；使用者一定從 HTTPS 入口存取，Secure Cookie 不得移除。原本的 `npm run dev:node` 仍供本機開發，不自動載入 `.env.node`；設定 OCR_PYTHON／SESSION_ENCRYPTION_KEY 後可連接真實登入，帳號驗證仍須授權。

程序管理可使用 systemd（依安裝位置修改）：

```ini
[Unit]
Description=NTOUer Node API
After=network-online.target
[Service]
User=ntouer
WorkingDirectory=/opt/ntouer
EnvironmentFile=/opt/ntouer/.env.node
ExecStart=/usr/bin/node /opt/ntouer/backend/runtime/node/main.ts --production
Restart=on-failure
RestartSec=5
TimeoutStopSec=110
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/opt/ntouer/data
UMask=0077
[Install]
WantedBy=multi-user.target
```

部署前建立 `/opt/ntouer/data` 並授權專屬使用者；不要用 PM2 cluster、多個 systemd instances 或 `compose --scale api=...`。Node 不信任 forwarded headers。代理 IP 的 NODE_LOGIN_IP_LIMIT 預設 360 次／分鐘，帳號仍固定 5 次／分鐘；NODE_MAX_IN_FLIGHT 預設 128，OCR_WORKERS 預設 2。OCR 每個 worker 一次處理一張圖片，工作池或 HTTP 准入飽和回 503 SERVICE_BUSY／Retry-After: 5，不自動重送登入。調整前依 [容量門檻](NODE-CAPACITY.md) 在目標硬體驗收，不能把上限當作已證明的吞吐量。

## 備份、升級、回復

SQLite 開啟 WAL。運行中不可只複製主 `.sqlite` 檔；使用 SQLite backup API 產生一致副本，新目標檔必須尚不存在：

```sh
node backend/runtime/node/backup.ts backup data/ntouer.sqlite data/backup-2026-09-22.sqlite
# 容器內對應指令
docker compose --env-file deploy/node/.env -f deploy/node/compose.yaml exec api \
  node backend/runtime/node/backup.ts backup /app/data/ntouer.sqlite /app/data/backup-2026-09-22.sqlite
```

備份另存到受保護的離機位置，記錄映像 digest、commit 與 key 的秘密管理版本，不在紀錄中寫 key。定期刪除過期備份須按部署者的保留政策；本工具不擅自刪資料。升級先備份、記錄上一組 API／Web 映像，再建置並依 API → Web 更新。schema v1 啟動可重複執行，未知較新版本拒絕啟動；正式發布後的格式變更須加遷移與舊版回歸；未公開測試格式不要求逐次 migration。Node 首版沒有既存持久化格式需要搬移，D1 與瀏覽器資料格式未變。

資料回復先停止 API。使用 `prepare-restore` 從備份產生**新的**資料庫，再將停機中的 database 路徑指向新檔（容器可切換 `/app/data` 中新檔的 NODE_DATABASE_PATH）。不要直接覆蓋仍運行的 database 或手動拼接 WAL：

```sh
node backend/runtime/node/backup.ts prepare-restore data/backup-2026-09-22.sqlite data/restored.sqlite
```

`prepare-restore` 保留監測／限流資料，但撤銷短期 session，避免復活備份後已登出的 token；使用者重新登入即可，瀏覽器工作區及個人內容完全保留。容器停機後可用 `docker compose ... run --rm --no-deps api node backend/runtime/node/backup.ts prepare-restore SOURCE NEW_TARGET` 執行，路徑均須在同一 state volume。恢復後核對健康、未登入 401、監測 stale 狀態與授權流程。程式回退只使用支援目前 Node schema 的映像，保留目前 DB／key；不能要求使用者清空瀏覽器資料。

## 驗收

```sh
npm run check
docker build -f deploy/node/Dockerfile --target api -t ntouer-node-api:local .
docker build -f deploy/node/Dockerfile --target web -t ntouer-node-web:local .
npm run test:node-deploy
```

容器回歸使用隨機命名的隔離 network／volume，完成後清理；HTTPS 探測也在內部網路執行，不開 host port、不能連外，不會登入校方或發 Discord。覆蓋靜態 PWA、API cache 邊界、未登入 401、已設定登入的輸入驗證、真正的本機 OCR、合成 session 重啟保留、登出撤銷及 SIGTERM 正常退出。CI 執行相同容器回歸。

OCR [上游文件](https://github.com/sml2h3/ddddocr) 說明 CPU ONNX 與常駐模型用法；程式使用固定 1.6.1 的預設模型。5 張本機合成英數圖片是 smoke，**不能換算校方驗證碼準確率**。實際上線前另以獲授權帳號／樣本量測成功率、重試率、延遲與峰值記憶體，檢查課表／成績／校曆及過期／登出；真實域名 TLS、外部監測與 Discord 投遞也須在目標環境驗收，不能由本機測試代替。
