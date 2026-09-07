# 海大人 NTOUer

PWA 優先、前後端分離的海大校務 App 基礎版；目前 API 使用示範資料，真實教務協定待開發。產品範圍見 [PRODUCT.md](PRODUCT.md)，視覺規範見 [DESIGN.md](DESIGN.md)。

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
- 成績：切換兩個示範學期，查看學分加權平均與課程成績。
- 課表：切換週次、回本週、查看課程詳情。
- 行事曆：切換月份、選取日期、篩選課程／活動、新增個人活動。
- 設定：選擇四組現成調色盤或自訂背景／強調色，提供即時預覽及對比保護；可切換示範日期。「查看設計系統」提供實際元件與狀態展示。

## 模擬資料界線

預設日期固定為 **2026-09-07**，不是裝置今天。所有課程、成績、考試日期、地點與活動均為示範，未串接海大校務系統，不能作為正式學務資訊。

外觀（含自訂配色）、倒數選擇及常用入口存在此瀏覽器的 localStorage；個人活動與示範日期只保留於本次預覽，重新整理後重設。課程在示範學期內每週重複，不含真實假日、停課、補課規則。

此版已有獨立 API Worker、前端 Worker、PWA 安裝與離線殼，以及定時健康檢查／Discord 告警框架。尚無真實登入、校務同步、已啟用的教務探測或原生 App binary。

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

`npm run check` 執行架構邊界、測試與建置；`npm run deploy` 依序部署 Cloudflare API 與 Web。

## 線上版本

- PWA：https://ntouer-web.tky-kevintang.workers.dev
- 私人 GitHub：https://github.com/tky-kevin/ntouer

目前線上為示範資料；監測排程已部署，但教務 URL／協定標記與 Discord secret 未設定。
