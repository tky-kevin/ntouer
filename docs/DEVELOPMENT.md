# 開發與品質標準

目標是讓功能、可維護性與可驗證性一起前進。規則採用可檢查的條件，不以行數、檔案數或「改動很小」豁免設計責任。

## 文件分工

| 文件 | 唯一用途 |
| --- | --- |
| [README](../README.md) | 啟動方式與文件入口 |
| [AGENTS](../AGENTS.md) | 每次工作必讀的硬性限制 |
| [PRODUCT](../PRODUCT.md)、[DESIGN](../DESIGN.md) | 產品範圍／驗收、視覺與互動規範 |
| 本文件 | 開發流程、品質門檻、問題分級 |
| [ARCHITECTURE](ARCHITECTURE.md) | 責任分配與跨模組不變條件 |
| [PROTOCOL](PROTOCOL.md)、[LOCAL-DATA](LOCAL-DATA.md)、[RUNTIMES](RUNTIMES.md) | API／協定、資料格式、平台契約 |
| [OPERATIONS](OPERATIONS.md)、[MONITORING](MONITORING.md)、[RELEASES](RELEASES.md) | 維運、監測、發布與回復程序 |
| [QUALITY](QUALITY.md) | 未解問題、候選驗收缺口與近期關閉索引 |
| [QUALITY-HISTORY](QUALITY-HISTORY.md) | 已修問題的歷史證據，按需追查 |
| 日期命名的驗證／發布紀錄 | 當時環境與結果，不代表目前版本狀態 |

每項規則只在所屬文件完整定義，其他位置摘要並連結。文件衝突須在該次修改中釐清；不得默選較寬鬆版本，重大安全／資料風險未釐清前不得發布。

日常讀 AGENTS、本文件與受影響契約，QUALITY 核對相關待辦；歷史報告只在追查原因、回歸或發布取證時閱讀，不是開工必讀清單。已有上下文不重讀全文。

文件只同步長期有效的契約、操作方式與未解風險。一般變更的行為、命令結果及限制放 PR／交付說明；測試、CI artifact 或既有報告可直接連結，不重抄至多份文件，也不要求每次工作新增日期報告。只有需跨 PR 保存的發布／實機／容量證據才建立獨立紀錄。QUALITY 關閉項保留短索引，整理時移至固定 HISTORY，不再增加一層日期索引。

規則寫清適用條件、結果與檢查方式；現況、要求與未驗證假設分開。歷史報告保留當時結果，勘誤連結後續證據；不把 PR 摘要追加到架構文件。新增流程要求須指出它防止的實際問題，能由既有測試／工具保護的，不另加人工表單或重複紀錄。

## 每次變更

1. **定義結果**：列出使用者行為、成功／失敗／邊界情境；指出受影響模組及責任。小修正在 PR 寫幾句即可。
2. **先處理結構**：若觸及下列任一問題，先補必要行為回歸並拆出清楚邊界，再增加功能：獨立變動的責任交纏；同一規則多處同步修改；外部副作用散落；測試核心行為必須啟動整個 App 或真實服務。既有問題已造成這些困難時也適用，不限本次新引入的問題。
3. **最小有效重構**：按責任抽函式、元件或既有介面，明確輸入／輸出及狀態所有權；不可只是把整包 state／setter 搬到萬用 hook。完成標準是指定行為可獨立測試、呼叫端不需知道內部細節、舊行為回歸通過。正常 UI → API → 儲存的垂直修改本身不是缺陷。
4. **實作與審查**：格式化、重構、功能變更分開可審閱提交。型別與 lint／格式通過不代表設計合理；PR 必須說明行為、驗證與未解問題。禁止以縮短 diff、壓行或無理由的 ignore 規避檢查。
5. **處理發現**：不相關問題不強塞同一 PR；需要延後或跨 PR 追蹤的問題依下表登錄。P0／P1 優先於新增功能；延期需說明風險控制與截止點，不得僅寫「成本高／不在本次範圍」。

只為可預見的實際變動降低耦合，不為假想平台建立通用框架。成本評估必須包含未來重複修改、缺陷擴散、測試困難、資料遷移及回復負擔；目前省時而持續提高維護風險的方案不合格。

## 問題優先級

先判斷影響與發生可能性，再看波及範圍、是否持續擴大及可逆性；修復成本用來選方案，不用來降低嚴重度。資訊不足時標為「待確認」並設調查期限，不直接列低優先級。

| 等級 | 判定例 | 必須採取的動作 |
| --- | --- | --- |
| P0 緊急 | 正在洩漏憑證、跨帳號讀取或不可逆資料破壞 | 立即停止相關操作／發布並控制影響，修復與回歸後才恢復 |
| P1 高 | 可重現的安全／資料完整性缺陷、主要流程失效、發布保護失效 | 暫停受影響的新功能；候選發布前修復，不能用已知限制豁免 |
| P2 中 | 已確認的責任混亂、反覆修改風險、測試缺口或有替代方式的功能缺陷 | 排入第一版候選前處理；若延期，須有風險依據、負責角色、緩解措施、明確版本／日期，並在發布核准中明列接受 |
| P3 低 | 不影響行為的局部命名、文案或非阻礙性的整理 | 同批修好在 PR 說明即可；需追蹤才登錄處理時點，不以個人偏好阻擋發布；影響擴大時重新分級 |

需追蹤的問題記錄 ID、證據／影響、等級、狀態、負責角色、期限及關閉條件；一段即可，不另開模板。P0–P2 與延期 P3 登錄於 [QUALITY.md](QUALITY.md)，修復後連結測試／PR／候選證據才關閉。開始相關功能及凍結候選時重新檢視，不能靠多年不碰該檔案無限延期。

## 驗證與完成條件

| 變更 | 必要驗證 |
| --- | --- |
| 純文件／PR 模板 | `npm run check:docs`、`git diff --check`；核對指令／API 與實作、重複或矛盾要求。連結工具只檢查本機檔案目的地，不驗證外部網址、標題錨點或內容正確性 |
| 程式／設定 | 迭代時跑相關測試；同批交付前一次 `npm run check`。通過後只有說明文件變動，補文件檢查即可；影響行為的後續修改須重驗 |
| 協定、授權、session、cache、告警 | fake adapter／transport 行為測試；涵蓋失敗、期限／撤銷、重試與隔離；parser 加去識別 fixture |
| UI 行為／樣式 | 桌面與手機；載入、失敗、離線及相關操作／鍵盤情境，記錄視窗與結果 |
| 已公開儲存格式 | 上一正式版 → 候選遷移、舊資料回歸與回退相容性；禁止要求清空 |
| Workers 設定 | `npm run types`、`npm run check`、`npm run build:staging`、`npm run dry-run`（API／Web，production／staging） |
| 新 runtime | 純 Node 型別與 HTTP contract；相同鎖定、到期及撤銷行為 |

`npm run check` 包含文件連結、格式、相依邊界、migration 基線、自動測試與建置；`npm test` 自動收錄 src／backend／packages 的 `*.test.ts` 與 scripts 的 `*.test.mjs`。瀏覽器合成回歸另以 `npm run test:browser` 執行；同批 check 已建置且程式未變時用 `npm run test:browser:built` 重用 dist。真實裝置及線上驗證仍須另執行。純排版用既有回歸，不為行數寫測試；新增測試須能在目標行為壞掉時失敗。

### CI 分流

兩個必要工作 `check`、`node-selfhost` 每次都有結果；僅步驟依 [ci-scope.mjs](../scripts/ci-scope.mjs) 的 PR 差異分流，不以 workflow paths 或 job skip 省略必要檢查。差異包含刪除／改名前後路徑，取不到比較基準直接失敗；未知路徑全跑。

| PR 變更 | 執行範圍（混合修改取聯集） |
| --- | --- |
| 已知文件目錄的 Markdown／PR 模板 | 文件連結及分流工具回歸；不安裝 npm 套件或建容器 |
| src／public／HTML | 完整 check、瀏覽器、Node 正式容器與合成同步 |
| Vite 設定 | 上列加 Node 開發容器（proxy／HMR） |
| Node runtime／deploy/node | 完整 check、Node 正式／開發容器與合成同步 |
| Cloudflare runtime／edge／Wrangler／D1 migrations | 完整 check、Workers types、staging build、四組 dry-run |
| 共用後端／packages／相依套件／工具／CI／其他路徑 | 全套 |
| main push／手動 workflow_dispatch | 全套，不依差異縮減 |

正式候選須取精確 SHA 的 main／手動全套結果，不能沿用 PR 文件分流結果。保留既有必要 job 名稱與發布檢查；GitHub 路徑過濾／跳過的狀態差異見 [官方 workflow 說明](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)。

交付必須說明改變的行為、已執行證據及未驗證範圍，更新所屬文件與問題狀態。合併需必要 CI 通過；「第一版乾淨基準」另要求 P0／P1 清零、P2 已修復或明確接受延期、產品驗收與遷移／回復證據可追到精確候選 SHA。文件整理完成不等於產品已可發布；完整門檻見 [RELEASES.md](RELEASES.md)。

## 原則來源

採納 [Google code review standard](https://google.github.io/eng-practices/review/reviewer/standard.html) 的持續改善整體程式健康，以及 [review checklist](https://google.github.io/eng-practices/review/reviewer/looking-for.html) 的設計、複雜度、行為測試與文件同步原則。上述分級與發布門檻是本專案約定，不宣稱通過外部標準認證。
