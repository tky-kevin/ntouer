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

目前 `/api/v1/snapshot` 由 backend demo adapter 回傳課程／活動／成績與學期，UI 仍標示模擬資料。真實 adapter 未完成，`DATA_SOURCE` 非 `demo` 會回傳 503，不自動降級成假成功。

## 平台移植

選擇 Capacitor 是為了沿用既有 React DOM UI；`packages/contracts` 與 `packages/api-client` 亦可直接用於其他原生前端。先不產生空的 Android／iOS 專案。真正封裝時：

1. 加入 Capacitor core、CLI 與對應平台，設定唯一 appId、appName、`webDir: dist`。
2. 原生 build 停用 PWA service worker，以封裝資產版本為準；設定 HTTPS API base URL。
3. 在 `src/platform/` 注入平台實作，UI 與共用 client 不直接 import plugins。web 版尚未做 push 訂閱，通知／背景能力誠實回傳 unsupported。
4. 原生 session 用 Keychain／Keystore 等安全儲存；一般外觀偏好仍可使用 preferences。
5. 背景工作只呼叫自家 API；Android WorkManager、iOS BGTaskScheduler 的排程由 OS 決定，不能承諾固定頻率。通知的 permission／token 更新／取消訂閱／登出清除需各自測試。
6. iOS 建置／簽章需 macOS 與 Xcode，Android 需 Android Studio；本次未建置原生 binary。

## PWA 與資料

Manifest、192／512 圖示、Apple touch icon、SW precache 已建立，圖示由原有中文定稿縮放。SW 只快取公開程式殼與字體，不快取 `/api`、帳密或個資。首次需連線；安裝後離線可開啟殼與重試頁。已開啟畫面的資料只在記憶體保留，重整不保留。

SW 使用等待啟用的更新策略，關閉所有舊頁後更新，避免自動刷新丟失目前個人活動；後續可加「有新版可更新」提示。現有個人活動仍只存本次工作階段。

## 監測邊界

Cron 每 15 分鐘探測一次。現階段僅有公開入口結構探測框架：需設定已實測的 URL 與標記；缺少設定回報 not_configured。登入後課表／成績探測必須等協定實作與測試帳號就緒。

單次失敗先記錄，連續兩次才告警；異常每 6 小時最多提醒一次，恢復另通知。Webhook 失敗保留 pending，下次 Cron 重試；只送固定錯誤碼、時間和檢查範圍，不送 HTML／帳號。Discord mentions 關閉。

KV 是 eventual consistency，此設計適用單一低頻 Cron，通知為 best effort，重複排程或送出後寫入失敗可能重複通知，不保證 exactly once。提高可靠性時再改用序列化 state／outbox。若整個 Worker 或 Cron 停止執行，自身無法發告警；正式服務還需由外部 uptime monitor 檢查 `/api/v1/status` 的 stale 欄位（45 分鐘）。

## 參考
- [Cloudflare Workers static assets](https://developers.cloudflare.com/workers/static-assets/binding/)
- [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
- [Capacitor workflow](https://capacitorjs.com/docs/basics/workflow)
- [Vite PWA](https://vite-pwa-org.netlify.app/guide/)
