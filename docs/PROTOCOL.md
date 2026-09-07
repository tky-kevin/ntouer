# 教務協定開發待辦

狀態：尚未實作登入、課表、成績協定；公開入口探測亦尚未設定。使用者會提供已授權帳號，不能把示範資料視為協定驗證。

## 開發程序
1. 將測試帳密放本機 `.dev.vars`。只有讀取授權，遇到 CAPTCHA／MFA 由使用者完成。
2. 確認學校官方登入網址、redirect／SSO、編碼、form token、Cookie／session 生命週期。
3. 以瀏覽器觀察正常登入、錯誤密碼、session 到期，以及成績／課表唯讀請求。
4. 把原始 trace 放 ignored `artifacts/`，產生去識別 fixture；提交前人工確認無姓名、學號、Cookie、token。
5. parser 輸入 HTML／JSON，輸出 `packages/contracts` 的 DTO；網路 transport、session 與 parser 分離。
6. 測試正常、空資料、版型異動、編碼、超時、限流、登入失效。登入失敗禁止無界重試，以免鎖帳號。
7. 實測通過才設定 `NTOU_ENTRY_URL` 與 `NTOU_EXPECTED_MARKERS`；公開入口探測不攜帶帳密。
8. 登入後健康檢查使用專用測試帳號與最少請求，新增 login／timetable／grades 分項，不混成單一 healthy。
9. 完成正式 session、安全與個資處理後，才允許 `DATA_SOURCE=ntou` 對一般使用者提供真實資料。

## API v1（目前）

| Method / path | 成功內容 | 語意 |
| --- | --- | --- |
| GET `/api/v1/health` | status、service | API process 可回應，不代表教務正常 |
| GET `/api/v1/status` | protocol、stale、authenticatedProtocol、notificationsConfigured | 監測設定與結果，不暴露秘密 |
| GET `/api/v1/snapshot` | AcademicSnapshot | demo adapter 的示範資料 |

成功 envelope `{data, requestId}`；失敗 `{error: {code, message}, requestId}`。未知 API 為 JSON 404，方法不支援 405，真實 adapter 未完成為 503。所有 API 回應 no-store。
