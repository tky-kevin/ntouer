# 海大人 NTOUer

PWA 優先、前後端分離的海大校務 App 基礎版；已支援後端自動登入與真實課表同步，另保留示範入口。產品範圍見 [PRODUCT.md](PRODUCT.md)，視覺規範見 [DESIGN.md](DESIGN.md)。

## 本機啟動

使用 Node.js 24 LTS 與 npm：

```sh
npm ci
# 首次複製 .dev.vars.example 為 .dev.vars
npm run dev:api # 終端一
npm run dev     # 終端二
```

開啟終端顯示的本機網址，預設為 http://127.0.0.1:5173。

```sh
npm test       # API、監測、日期、行程、成績與配色
npm run build # TypeScript 檢查與正式版建置
npm run dev:full # 正式 build + Workers 本機服務
```

## 第一版可操作內容

- 首頁：選擇多個倒數並指定主要項、查看課程／活動詳情、自訂最多 4 個常用入口並排序。
- 成績：登入後切換教務回傳的歷年學期，保留未公布與非數值成績；示範入口使用合成資料。
- 課表：切換週次、回本週、查看課程詳情。
- 行事曆：切換月份、選取日期、篩選課程／活動、新增個人活動。
- 設定：選擇四組現成調色盤或自訂背景／強調色，提供即時預覽及對比保護；可切換示範日期。「查看設計系統」提供實際元件與狀態展示。

## 資料界線

登入模式提供教務課表、歷年成績與校方 115 學年度行事曆，依上課週次及公告停課日推算行程。可手動更新並查看同步時間；部分資料失敗時明確標示，登入到期清除畫面私人資料。臨時停補課仍以校方／教師通知為準。示範入口日期固定為 **2026-09-07**，其課程、成績與活動均為合成資料。

外觀（含自訂配色）、倒數選擇及常用入口存在此瀏覽器的 localStorage；教務快照、個人活動、課程備註與配色保存於 IndexedDB，支援 JSON 備份（不含帳密／登入憑證）。示範日期僅供當次預覽。課程在示範學期內每週重複，不含真實假日、停課、補課規則。

此版有獨立 API／Web Worker、PWA 安裝與離線殼、後端驗證碼辨識與登入、加密 session、課表同步，以及公開教務入口定時探測／Discord 告警。私人 API 不做離線快取；Android／iOS 原生背景功能仍待平台版實作。

## 主要檔案

| 路徑 | 用途 |
| --- | --- |
| `src/design-system/tokens.css` | 四組配色、字級、間距、圓角與動態 token |
| `src/design-system/components.tsx` | 區塊標題、行程列、空白狀態、對話框 |
| `src/styles.css` | 共用控制項與各頁響應式樣式 |
| `src/App.tsx` | 四個主頁、設定與設計系統展示 |
| `backend/adapters/demo.ts` | 模擬課程、活動、成績 |
| `src/lib/model.ts` | 日期、合併行程、學分加權計算 |
| `assets/brand/` | 原始中英文定稿圖標；探索稿另存於 `explorations/` |

字體透過本地套件載入，圖示使用 Lucide。原始定稿圖標未修改；中文圖標只用於瀏覽器 favicon，頁首不放大型品牌字樣。

## 架構與規則

- [開發規則](AGENTS.md)
- [架構與跨平台移植](docs/ARCHITECTURE.md)
- [教務協定開發與 API](docs/PROTOCOL.md)
- [部署與維運](docs/OPERATIONS.md)

`npm run check` 執行架構邊界、已發布 migration 基線、測試與建置；`npm run deploy` 只部署測試版 API → Web。正式版使用 `npm run release:prepare` 準備候選，取得使用者確認後才能發布；見 [發布與回復規則](docs/RELEASES.md)。

## 線上版本

- 測試 Web：https://staging.ntouer.workers.dev
- 測試 API：https://api-staging.ntouer.workers.dev
- 正式 Web：https://app.ntouer.workers.dev（程式尚待核准發布）
- 正式 API：https://api.ntouer.workers.dev（程式尚待核准發布）
- 既有正式入口：https://ntouer-web.ntouer.workers.dev（切換前保留）
- 私人 GitHub：https://github.com/tky-kevin/ntouer

正式登入與示範模式分開。測試版已完成 [真實 Cron／Discord 演練](docs/monitoring-validation-2026-09-08.md)，僅覆蓋公開入口；正式版監測修正仍待核准部署。選課清單是修課依據；無法對應的課表格子經同 session 課程明細核對後才略過，回傳部分課表狀態。候選驗證見 [候選狀態與回復基準](releases/2026-09-08-preparation.md)。

Node 薄 runtime 可執行 npm run dev:node；範圍、設定與尚未支援項目見 [Runtime 文件](docs/RUNTIMES.md)。
