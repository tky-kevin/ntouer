# Node 單機容量目標與驗收

2026-09-24 起主部署為單台 Linux server：Caddy TLS／靜態 PWA → 單一 Node API → 本機 SQLite WAL 與有限的 Python OCR 工作池。保留離線本機讀取，不在開啟 App、切頁或切學期時自動查教務。Cloudflare 專屬容量工作依使用者決定暫緩；不因暫緩而停用任何既有線上服務。

## 工作負載決策

[海大官方介紹](https://www.ntou.edu.tw/about) 表示學生總人數九千多人（2026-09-24 查閱）；先以 **10,000 個使用者**作規劃基準並保留擴充測試。這不是 10,000 人同時登入校方；總使用者、活躍頁面、登入與同步必須分開量測。

以下是尚未通過的工程驗收目標，不是流量預測或承諾：

| 情境 | 壓測輸入 |
| --- | --- |
| 一般使用日 | 3,000 DAU，每人 2 次明確登入／整批同步，6,000 流程／日 |
| 全校使用日 | 10,000 DAU，每人 4 次登入／同步，40,000 流程／日；檢查 24 小時資源與清理 |
| 尖峰 | 300 次登入／分鐘持續 10 分鐘，包含同一代理與校園 NAT；每次登入銜接主要資料與歷史課表 |
| 已開啟頁面 | 2,000 個活躍客戶端，讀本機內容不應產生教務請求；另外測試靜態首載／版本更新的頻寬與延遲 |
| 過載與故障 | 超過基線兩倍、慢校方、OCR 當機、磁碟慢、API 重啟；忙碌可重試且保留本機資料，不能無限堆積工作 |

先在隔離 fake school／合成帳號測試，不對校方做全校規模壓測。校方單一來源 IP 限流、回應延遲及可接受請求量要另以授權小樣本確認；加大本機機器無法保證上游承載。

## 已有容量控制

- `NODE_LOGIN_IP_LIMIT`：每個 socket IP 每分鐘登入嘗試，預設 360，允許 1–6000。Caddy 後仍是共用代理額度，不信任 forwarded headers；每帳號固定每分鐘 5 次，計數持久化，不因重啟重置。額度是准入上限，不是成功吞吐保證。
- `NODE_MAX_IN_FLIGHT`：預設 128，允許 1–256；收到 HTTP 請求後先限制進行中工作，超限在讀取 body／查校方前回 `503 SERVICE_BUSY`、`Retry-After: 5`、requestId／no-store。GET health 保持可查。本機 500 ms／頁合成慢上游在 64 額度下曾出現忙碌失敗，128 額度則通過 300 流程，見本輪量測紀錄。這不是連線層防 DDoS，Caddy／主機連線與頻寬仍需目標環境驗收。
- `OCR_WORKERS`：預設 2，允許 1–8，每個常駐模型一次只處理一張圖片；飽和立即明示 busy，不排隊保存帳密、不自動重送登入。每個模型固定單執行緒、停用 ONNX spinning，由 pool 控制並行；單個 worker 仍有圖片／輸出限制、逾時、當機後重建。啟動需全部 ready，失敗關閉已開模型。
- 同 session 鎖、30 分鐘硬到期、撤銷與 SQLite 原子交易不變；未新增儲存格式或 migration。API 仍為單程序，不開 PM2 cluster 或多 API 副本。

目前 360/min 為 300/min 工作負載保留 20% 時間抖動餘裕，與兩個 OCR worker 同為可量測的起始設定。若平均每次 OCR 為 t 秒、每次登入平均 a 次辨識，理想 OCR 上限約為 `workers / (t × a)` 次登入／秒，還未扣除 CPU 競爭和尖峰。不能用這個公式代替實測；忙碌回應必須算進目標負載的失敗率，不能排除後宣稱成功。

## 硬體尚未決定

先比較 4 個可持續使用的 CPU core／8 GiB RAM 與 8 core／16 GiB RAM 的測試配置、本機 SSD／NVMe（資料不可放 NFS）、至少 80 GiB 磁碟空間及可量測頻寬。這是 benchmark 起點，不是最低規格或購買建議；若是 shared／burstable vCPU，另測長時間限速與偷走的 CPU 時間。OCR 模型乘上 worker 數後的實際 RSS、SQLite FULL fsync 延遲和靜態首載頻寬共同決定選型。暫不引入 Redis、Postgres、Kubernetes 或 GPU。

目標機驗收：非教務 API p95 < 300 ms；基線流量下自家服務錯誤（含忙碌／限流）< 1%；真實登入 p95 暫定 < 15 秒、主要資料 < 30 秒、整批含歷史資料 < 120 秒，分開呈現校方耗時與失敗；穩態 CPU < 70%、RAM < 75%、event-loop p99 < 100 ms，至少 30 分鐘穩態＋10 分鐘尖峰＋24 小時觀察。必要時調整產品等待設計或上游併發，不默默放寬門檻。

單台 server 是單一故障點；容量合格不等於高可用。先要求程序自動重啟、健康檢查、TLS 到期／磁碟／服務中斷監測與離機備份；初始故障恢復目標一小時，資料備份每日至少一次，實際維運能力仍待確認。伺服器不保存成績／個人活動，這些由客戶端備份；不能以伺服器備份承諾替使用者救回本機內容。

## 可重跑的量測

`npm run measure:node` 啟動自己的 loopback API 與 synthetic SQLite，預設 15 秒、5 次登入／秒，依序登入→查 session→登出；不接受遠端 target，禁止外部流量，不登入校方。`LOAD_SECONDS=1..300`、`LOAD_LOGINS_PER_SECOND=1..50` 可調整；超過目前額度預期會失敗，程序仍輸出報告並以非零退出。報告在 ignored `output/node-load-*/report.json`，包含輸入、成功／失敗、login HTTP 狀態、p50／p95、CPU／RSS／event-loop 與主機類別。目標主機上執行時須限制該輸出目錄權限。

此基礎工具使用真實 HTTP／登入 parser／加解密／SQLite，但校方每頁 20 ms、OCR 25 ms 是合成延遲，未涵蓋 TLS／Caddy、真 OCR、完整同步或真實校方。因此它只排除基礎程式瓶頸；R-002 還需完整合成同步壓測、真實 OCR 的圖片集及目標機長跑結果。測得本機成功不可關閉全校容量驗收。


完整流程使用 `npm run measure:node:sync`，可設 `LOAD_OCR=real` 及 `OCR_PYTHON` 載入本機固定版本模型；預設仍是 fake OCR，報告明示模式。真實 HTTP、session 加解密／鎖／SQLite、教務 parser、API client 驗證及 runSync 依序執行登入→身份檢查→課表／成績／校曆→兩個歷史課表→登出／撤銷確認。資料保存採記憶體 fake adapter，執行共用 workspace 驗證，不冒稱瀏覽器 IndexedDB 壓測。合成教務頁面延遲可由 `LOAD_SCHOOL_DELAY_MS=0..5000` 設定；`LOAD_SECONDS=1..86400`、每秒 `1..50` 流程，未完成／忙碌／限流均算失敗並以非零退出，不接受遠端 target。

`npm run measure:node:container` 在此機 Docker 建立無網路、無公開 port 的一次性 Linux 容器與本機 volume，固定使用真 OCR。先依 NODE-DEPLOYMENT 建立 `ntouer-node-api:local`；預設限制 4 CPU／8 GiB，可用 `LOAD_CPUS`／`LOAD_MEMORY_GIB` 調整。只掛載 scripts／src／backend／packages 唯讀資料；SQLite 放 Linux volume，避免 Windows bind mount 的 fsync 影響。報告寫入 ignored `output/ntouer-load-*.json`，完成後清除本次容器與 volume，既有服務不重啟。報告包含各階段 p50／p95／p99、狀態／失敗碼、Node 與 Linux 子程序 RSS、容器 CPU、OCR 命中／忙碌次數；Node 本身 CPU 不含 Python，Linux cgroup CPU 才含整個容器。

本機結果見 [2026-09-24 紀錄](NODE-LOAD-2026-09-24.md)。20 張合成圖片測量模型吞吐，不代表校方驗證碼準確率；不含 Caddy／TLS、校方實際延遲或目標硬體。目標機的 30 分鐘穩態、10 分鐘尖峰、24 小時觀察門檻仍保留。
