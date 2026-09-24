# 第一版品質待辦

只保留未解問題、候選驗收缺口與近期關閉索引。分級／驗證規則見 [DEVELOPMENT](DEVELOPMENT.md)，Q-001–Q-037 的關閉範圍與歷史證據移至 [QUALITY-HISTORY](QUALITY-HISTORY.md)；歷史測試數與部署結果不能代替當前候選驗收。

## 現行狀態

目前無已登錄的未解 P0–P2；這不代表窮盡稽核或可正式發布。Node 單台 server 自架為主線，Cloudflare 專屬容量／部署驗收暫緩並保留 adapter。客戶端依 PWA → Android App → iOS App 交付；目標主機、公開域名與實機證據仍待補齊，以下 R 項保持開啟。

## 近期關閉

**Q-038／P3（2026-09-24）**：工具鏈／文件維護者已拆分現行待辦與歷史證據，改為按需讀取與單一證據來源；純文件使用連結檢查，程式每批交付一次完整 check。PR 的整合步驟按範圍分流，main／手動全套及兩個必要 job 保留；瀏覽器重用本批建置，測試自動收錄。驗證連結：[分流與 Git 差異回歸](../scripts/ci-scope.test.mjs)、[文件連結回歸](../scripts/check-docs.test.mjs)、[CI](../.github/workflows/ci.yml)。本機完整 check、Edge 合成瀏覽器回歸及 actionlint 通過；遠端 Actions 實跑尚待推送後確認，未量測 token 或 CI 耗時。

## 發布證據待補

這些是候選驗收工作，不等同已發現程式缺陷；缺證據時仍不能宣稱通過。

- **R-001**：發布維護者在 Node 候選前依 [PRODUCT.md](../PRODUCT.md) 記錄各功能、失敗、離線證據；精確 SHA／API 與 Web 映像 digest、必要 CI、目標機 TLS／監測／唯讀 smoke／備份及回復演練依 [RELEASES.md](RELEASES.md) 對齊候選。既有 Cloudflare release:prepare 不能取代 Node 取證；Cloudflare 專屬 Cron、binding 及部署證據暫緩。
- **R-002**：維運維護者於 Node 候選前依 [NODE-CAPACITY.md](NODE-CAPACITY.md) 完成目標硬體的完整合成登入／同步、真 OCR 長跑及授權的小樣本上游量測；預設 10,000 使用者規劃、300 登入／分鐘尖峰，包含忙碌／限流失敗率。本機完整同步／真 OCR 工具與結果見 [壓測紀錄](NODE-LOAD-2026-09-24.md)；硬體、頻寬與上游限制尚未取得，本機結果不能關閉此項。Cloudflare 帳號配額驗收暫緩。
- **R-003**：前端維護者依 [CLIENTS.md](CLIENTS.md) 在各客戶端交付前完成支援 OS／瀏覽器實機驗收；fake PRF 及桌面 viewport 不代表手機 WebAuthn／PWA 安裝驗收。未支援裝置必須回報能力／已定義備援，取消不得降級。
- **R-004**：新學期本機提示與按學年度發現校曆來源已實作，PRODUCT／PROTOCOL／OPERATIONS 已記錄責任；見[更新紀錄](SEMESTER-REFRESH-2026-09-22.md)。第一版學期清單仍以目前／回傳／本機資料為準，不提供完整校方目錄，且不啟用背景登入。產品／前後端維護者於第一版候選前仍須驗收跨期使用，明列跨學期行事曆查閱及未知日期界線的支援範圍；公開校曆未登入入口已依 Q-032 完成。維運維護者須於下一學年公告後、進入 116 學年前完成真實來源／fixture／副本核對；動態發現已自動化，尚未公布的新年度內容與備援副本不因此自動獲得驗收。
- **R-005**：平台維護者依 PWA → Android App → iOS App 順序交付。Capacitor 原生 project、Cookie／HTTP transport、Keychain／Keystore、檔案匯入匯出、SW build 分離、簽署與更新均未完成；不能僅以 Web 共用或能建置 APK 關閉。iOS 需 macOS／Xcode／iPhone，兩平台均需簽署資訊與 [CLIENTS.md](CLIENTS.md) 實機證據；不以降低 CORS／帳密保存保護換取登入成功。
