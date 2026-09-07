# 教務協定與 API

已參考 NTOU-Course-Watcher，實作後端自動登入、ASP.NET 表單與 Cookie、選單 callback、個人課表同步。僅使用登入與查詢；不執行加退選。

登入先經 DefaultQ.aspx，再取得 Default.aspx 的新 hidden fields 與驗證碼。後端使用 Workers AI 辨識驗證碼，最多三次；未知登入錯誤立即停止。成功須確認 MainFrame，再讀取 MenuTree。所有網路請求限制官方 HTTPS origin、redirect 次數、回應大小與時間。

課表經 TKE2240_01.aspx 分別查詢選課清單及課表，輸出七日與十五節次。學期起迄、假日、停補課尚未驗證，因此日期行程僅依週課表推算。成績 GRD5010 查詢已驗證本人身分，但提供帳號的明細沒有成績列；空資料回傳 no_records_returned，有未支援資料回傳 unavailable，不推測非空版型。

## API v1

| Method / path | 用途 |
| --- | --- |
| GET `/api/v1/health` | API 存活 |
| GET `/api/v1/status` | 公開入口監測、資料時效與通知設定 |
| POST `/api/v1/auth/login` | JSON username/password，建立 30 分鐘 HttpOnly session |
| POST `/api/v1/auth/logout` | 撤銷 session 並清除 Cookie |
| GET `/api/v1/snapshot` | 登入者的真實資料；未登入為 401 |
| GET `/api/v1/demo` | 明確標示的獨立示範資料 |

成功 `{data, requestId}`；失敗 `{error: {code, message}, requestId}`。API 全部 no-store。瀏覽器使用 credentials include。登入有來源、JSON、大小與 IP／帳號限流檢查。

D1 僅存 token 雜湊及 AES-GCM 加密的上游 session；不存密碼。過期資料由排程清除，登出立即撤銷。UI 不直接接觸教務 HTML、Cookie 或驗證碼。

每十五分鐘檢查公開登入頁的六個結構標記；連續失敗及恢復依監測狀態通知 Discord。登入後協定目前隨使用者同步驗證，未配置會踢掉使用者 session 的定時帳密登入。公開入口正常不代表登入、課表、成績全部正常。

開發 trace 只放 ignored artifacts，測試 fixture 必須合成或去識別。禁止提交帳密、學號、Cookie、原始頁面；非空成績 parser 必須取得授權樣本後另行補測。
