# 完整本機熱更新

此模式在 `https://localhost` 執行 Caddy、Vite、Node API、SQLite 與本機 ddddocr／ONNX。前端使用 React Fast Refresh；後端程式改動由 Docker Compose Watch 同步後正常停止、重啟 API。產品協定、Secure Cookie、資料隔離及 OCR 限制沿用部署模式，不使用模擬登入代替真實後端。

## 啟動與停止

需要 Docker Desktop／Engine、Docker Compose 2.32.0 以上及 Node.js 24。先依 [部署指南](NODE-DEPLOYMENT.md) 建立未追蹤的 `deploy/node/.env`，填妥 SESSION_ENCRYPTION_KEY；沿用現有本機環境時保留原 key。從 repository 根目錄執行：

```sh
npm run dev:full
```

等候 API 的 `node_started` 與 Compose 的 watch 啟動訊息，再開啟 `https://localhost`。首次建置需下載 npm／Python 套件及 OCR 模型；後續一般程式修改不需重建映像。沿用現有 Caddy volume 時保留已信任的本機 CA。新環境先建立 `output/`，再用 `docker compose --env-file deploy/node/.env -f deploy/node/compose.yaml cp web:/data/caddy/pki/authorities/local/root.crt output/localhost-root.crt` 取得自己的本機根憑證，在確認來源後匯入作業系統目前使用者的受信任根憑證；不以關閉瀏覽器 TLS 或 Secure Cookie 解決。

保持終端開啟才會監看修改。Ctrl+C 停止前景服務；另可用 `npm run dev:full:stop` 停止容器。再次執行啟動命令即可恢復。使用與原本 `deploy/node/compose.yaml` 相同的 project 名稱（預設 `node`）；SQLite、Caddy 憑證與瀏覽器 IndexedDB 不會清空。不要使用 `down -v`，也不要在切換模式時更換 SESSION_ENCRYPTION_KEY。

## 何時生效

| 修改 | 行為 |
| --- | --- |
| `src/` 的 React 元件、CSS | 儲存後熱更新；可相容的元件保留 React state |
| `packages/` | 前端更新，同時重啟 API，避免契約版本不一致 |
| `backend/`，含 OCR Python 程式 | 同步後重啟 API 與 OCR workers；SQLite 與未到期 session 保留 |
| `public/`、`index.html` | Vite 依資產類型更新或重新載入頁面 |
| Vite／TypeScript 設定 | 同步並重啟 Vite |
| npm manifest／lockfile、OCR requirements、Dockerfile | 自動重建相應映像及容器 |
| 開發 Caddyfile／退役 service worker | 自動重建開發 gateway |
| `.env`、Compose 設定 | 停止後重新執行 `npm run dev:full`；不監看或同步機密 |

改動 hook 結構、非 React 入口或混合 export 時，Fast Refresh 可能重設元件或整頁重載；熱更新不是未儲存表單的持久化保證。後端重啟會等候進行中的工作結束，期間可能短暫出現 502／503，等候健康後重試。編譯錯誤修正並存檔後會重新更新。

Watch 將允許的原始碼複製進 Linux 容器，不共用 Windows 的 `node_modules`，也不依靠跨平台 bind mount 的檔案事件。API 開發映像以非 root 執行，可寫入原始碼以支援同步；正式 API 仍為唯讀 filesystem。只有 gateway 的 80／443 綁定 `127.0.0.1`；Vite／API 不發布 host port。此模式固定 localhost，同時停用定時探測與 Discord 通知，登入操作仍只限已授權帳號。Vite 映像只包含前端需要的檔案，不複製 `.env`、後端、SQLite 或部署目錄。

## PWA 與模式切換

熱更新模式不註冊 PWA service worker。開發 gateway 的 `/sw.js` 會讓先前本機 PWA worker 在檢查更新時退役，不清除 IndexedDB、帳密或偏好，也不強制重載正在編輯的頁面。如果第一次仍顯示舊畫面，關閉所有 localhost 分頁／PWA 後重開並重新整理；必要時在瀏覽器 Application → Service Workers 對 localhost 按 Update／Unregister，再重新整理，**不要按 Clear site data**。

安裝、service worker 更新與離線重載必須切回建置模式驗證。先停止熱更新，再沿用同一 `.env`／project 執行：

```sh
docker compose --env-file deploy/node/.env -f deploy/node/compose.yaml up -d --build --remove-orphans
```

這會移除開發專用 Vite 容器並還原靜態 PWA gateway；保留資料 volumes。建置模式使用 `.env` 的 SITE_ADDRESS／API_ORIGIN 與部署 port 設定；本機測試維持 localhost。新建置頁面會重新註冊正式 PWA worker。

實作依據：[Compose Watch](https://docs.docker.com/compose/how-tos/file-watch/)、[Vite React plugin](https://vite.dev/plugins/)。這是開發工具，不代表已完成目標伺服器容量或實機 PWA 驗收。

## 回歸驗證

先建置三個開發映像，再執行合成測試（需要 Playwright Chromium，或 `PLAYWRIGHT_CHANNEL=msedge`）：

```sh
docker compose --env-file deploy/node/.env -f deploy/node/compose.yaml -f deploy/node/compose.dev.yaml build
npm run test:node-dev
```

runner 複製原始碼到暫存目錄、使用隨機 Compose project／隔離資料 volumes／無外網的 network 及動態 loopback port。實際修改副本驗證 React state／CSS 熱更新、Node 與 Python 修改觸發正常重啟、合成 session 保留、本機 OCR 及開發 worker 退役後 IndexedDB 保留；不修改工作樹或既有 localhost 資料。結束只清除此測試 project 與暫存目錄。正式模式的 `npm run check`、`npm run test:browser` 及 `npm run test:node-deploy` 仍需通過。
