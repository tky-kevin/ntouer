# 客戶端支援與交付

2026-09-24 決定支援四種客戶端：iOS PWA、Android PWA、Android App、iOS App；後端統一為自架 Node HTTPS API。這是目標矩陣，未建置或未實機驗收的格子不能標為已支援。

| 目標 | 採用方式與驗收範圍 | 目前狀態 |
| --- | --- | --- |
| iOS PWA | Safari 與加入主畫面；暫定 iOS 17 起，最低版本與發布時最新穩定版實機各驗收 | Web UI 已有；安裝、離線重啟、儲存及裝置驗證待實機 |
| Android PWA | Chrome 與加入主畫面；暫定 Android 10 起，Chrome 保持更新 | Web UI 已有；至少一台低階／一台主流實機驗收 |
| Android App | Capacitor 共用已打包 Web UI，Android 10 起，Android System WebView 保持更新 | 尚無原生 project、簽署包或平台 adapter |
| iOS App | Capacitor 共用已打包 Web UI，iOS 17 起 | 尚無原生 project、簽署包或平台 adapter；需 macOS／Xcode 與真實 iPhone |
| 桌面 Web | Chrome、Edge、Firefox 最新兩個穩定大版本；Safari 隨支援 macOS 版本驗收 | 目前合成瀏覽器證據為 Windows Edge，不能推定其他引擎全過 |

最低 OS 是產品支援決策，不等同框架最低需求。2026-09-24 查閱的 [Capacitor iOS v8 文件](https://capacitorjs.com/docs/ios) 列 iOS 15+／Xcode 26+，[Android v8 文件](https://capacitorjs.com/docs/android) 列 API 24+；本產品仍採上表較窄的驗收範圍。選定實際版本／插件後再鎖相依，不以文件最低值自動承諾支援。

交付順序是 Node＋兩種 PWA → Android App → iOS App。App 需處理原生 HTTPS transport／Cookie jar、嚴格授權來源、Keychain／Keystore、裝置驗證取消不降級、本機資料與 JSON 匯入匯出、返回鍵／安全區／鍵盤、深連結與簽署更新。原生 build 停用 PWA SW；不得只包上殼就宣稱登入、背景或安全儲存可用。不得把現有 Cookie 放入 localStorage 或放寬 CORS 來解決 WebView 登入。

UI 與 contracts／api-client 共用；原生實作只在 src/platform 邊界注入。帳號、本機資料及 session 不因 App 包裝改為伺服器長期保存。PWA 與 App 的儲存沙箱可能不同，先以不含憑證的 JSON 備份轉移，不建立未授權的雲端個資同步。

首輪不承諾背景定時同步或推播；未實作回報 unsupported。將來排程由 OS 決定，不能承諾固定時間。每種已交付客戶端必須驗證首次連線／離線重啟、登入與取消、跨帳號、保存帳密及取消裝置驗證、清除資料、備份往返、更新及失敗保留資料；模擬器／fake PRF 只能補充實機證據。
