# Q-004 外部監測準備紀錄

2026-09-22，本機 `fix/source-readability`，基於 `bcc3e86`。此為準備與唯讀驗證紀錄，**尚未啟用外部通知，不是 Q-004 關閉或發布證據**。

## 線上核對

- 2026-09-21T18:16:27Z：staging／api-staging 的 health 與 status 均 200、channel=staging、release=`682eef8ae2b3028b07dd4763d18971a60dfa307f`；Cron 於 18:15:30Z 完成、public-entry healthy、stale=false。Wrangler 最新 staging API version=`3df13dae-44a2-4b63-92f7-d58b7bb2e2c4`。
- 舊 ntouer-web／ntouer-api 同樣健康，check=18:15:30Z，但沒有新版本 channel／lastRun；舊 API version=`770d7643-d1c3-4a29-862a-6f9e965a5231`。新 app／api 的兩個端點皆 404，未加入啟用目標。
- GitHub private repository `tky-kevin/ntouer` 的預設分支是 main，Actions 已允許；目前只有 CI／Copilot 工作流程，repository secret／variable 清單皆空。沒有修改遠端設定。
- 2026-09-21T18:28:44.337Z：新 CLI 的唯讀 `check` 對四個已部署入口皆回報 OK、delivery=none。原始去識別報告保存在本機 `artifacts/external-monitor-report.json`。

## 實作與責任

共用的限量 HTTP reader 從教務 adapter 拆出；教務 adapter 保留 ProtocolError 類型／錯誤碼，Discord 與外部 probe 不再依賴 Cookie library。外部核心負責固定公開端點及通知狀態，CLI 負責檔案／環境變數，GitHub 工作流程負責排程及 cache。Node 24 可直接執行，不需安裝專案套件或持有 Cloudflare token。

驗證涵蓋 API handler 真實 envelope 契約、過期／未來／無效日期、有限重試、HTTP 假成功、轉址／逾時、限量讀取、Cron 來源、投遞失敗重試、六小時抑制、部分恢復、演練標記與損壞狀態。線上檢查只讀本專案公開 API；未登入教務、送 Discord、推送、合併或部署。

`npm run check` 通過 213 項測試、四組型別、格式／相依／migration 與 PWA 建置；本轮新增 [21 項核心回歸](../backend/monitoring/external.test.ts) 與 [5 項 CLI 回歸](../scripts/external-monitor.test.mjs)。CLI 回歸以獨立程序、fake transport 驗證持久化及投遞重試，並拒絕第三方套件 import，保護免安裝執行的前提。官方 actionlint 1.7.12（下載後核對 SHA-256）驗證工作流程通過；修改文件相對連結與 `git diff --check` 通過。未修改 Workers 設定，未執行部署。

## 待完成

依 [MONITORING.md](MONITORING.md) 合併受信任工作流程、授權 GitHub secret／通知啟用，取得實際演練與排程／cache 證據。GitHub 排程延遲與 cache 逐出限制已有維運處理方式；未啟用前仍維持 Q-004／P2。
