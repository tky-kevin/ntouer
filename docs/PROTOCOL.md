# 教務協定與 API

已參考 NTOU-Course-Watcher，實作後端自動登入、ASP.NET 表單與 Cookie、選單 callback、個人課表同步。僅使用登入與查詢；不執行加退選。

登入先經 DefaultQ.aspx，再取得 Default.aspx 的新 hidden fields 與驗證碼。後端經 runtime 注入 OCR（Cloudflare 使用 Workers AI；Node 使用本機 ddddocr／ONNX），最多三次；未知登入錯誤立即停止。成功須確認 MainFrame，再讀取 MenuTree。所有網路請求限制官方 HTTPS origin、redirect 次數、回應大小與時間。

課表經 TKE2240_01.aspx 查詢清單及週課表。成績經 GRD5010_01 的 RB_TYPE_3 查詢本人歷年紀錄，POST DETAIL 到 _02 後還必須以新 hidden fields 執行 __EVENTTARGET=ReQuery；初始頁外殼不能當作空成績。

成績依 DataGrid 欄名解析，學年期保留三碼學年及一碼學期（不限制 1、2）。只取「學期總成績」，不拿暫存欄冒充正式成績；+ 轉為未公布，其他非數值標記保留，操行成績不計學分。已實測 1131 至 1151；3、4 的代碼保留已測試，但未取得該帳號寒暑期實際資料。

校曆由後端讀取固定教務處目錄 `https://academic.ntou.edu.tw/p/412-1005-834.php?Lang=zh-tw`，以完整學年度標題選取唯一公告；只允許 HTTPS、同一 hostname、已觀察的公告路徑與固定語言參數，不允許 redirect。目錄及公告各有回應大小上限，共用 10 秒期限，不廣泛爬站。公告 parser 解析 rowspan、跨月事項並核對請求學期；課程起迄使用有上課週次的範圍（非行政學期末），再排除明確放假／補假／擇期補課日。個別教師或臨時公告不能由年度校曆推知。回傳實際公告連結與查詢時間；找不到唯一來源、未知學期或版型異動時依該期副本規則回退，禁止套用舊學年。


## API v1

| Method / path | 用途 |
| --- | --- |
| GET `/api/v1/health` | API 存活 |
| GET `/api/v1/status` | 公開入口監測、資料時效與通知設定 |
| POST `/api/v1/auth/login` | JSON username/password，建立 30 分鐘 HttpOnly session |
| POST `/api/v1/auth/logout` | 撤銷 session 並清除 Cookie |
| GET `/api/v1/auth/session` | 探索 NTOUer 登入狀態，不抓校方資料 |
| GET `/api/v1/sync?section=courses\|grades` | 取得指定段落；須登入並沿用 session 鎖 |
| GET `/api/v1/calendar?term=115-1` | 公開校曆，不要求教務登入 |
| GET `/api/v1/timetable?term=114-1` | 指定學期的修課與已知時段；須登入 |
| GET `/api/v1/snapshot` | 登入者的真實資料；未登入為 401 |
| GET `/api/v1/demo` | 明確標示的獨立示範資料 |

成功 `{data, requestId}`；失敗 `{error: {code, message}, requestId}`。API 全部 no-store。瀏覽器使用 credentials include。登入有來源、JSON、大小與 IP／帳號限流檢查。

Node 的 HTTP 工作或本機 OCR 飽和時，回 `503 SERVICE_BUSY` 與 `Retry-After: 5`，保留 requestId／no-store；這不代表帳密錯誤，也不能自動重送登入。IP／帳號嘗試額度耗盡仍是 `429 RATE_LIMITED`，與正在處理工作的容量上限分開。Node 預算見 [NODE-CAPACITY](NODE-CAPACITY.md)，Cloudflare adapter 的額度未變。

成功登入的 data 包含 `authenticated: true`、`profileId`（本次驗證帳號的 SHA-256）及 `expiresIn`。Client 驗證登入／session 回應；登入接管必須先核對本次登入與後續 session 的 profileId 相同，才讀取目標工作區、合併訪客內容、保存帳密及同步。身份缺失或不符即停止，不把跨分頁切換後的帳號當成本次登入。此為 API v1 新增欄位，API 先於 Web 更新；新版 Web 對缺少登入身份的舊 API 回應會拒絕接管。

正式與暫存成績的數值都須為 0–100 的有限數字；未公布可用 null 並保留狀態文字。此規則由 contracts 共用於 HTTP client、本機工作區及備份驗證。概況與分析共用有效正式成績選擇，只以正學分且有效的正式分數計算平均；暫存分數不計入。

HTTP client 在回應交給同步協調前驗證 DTO：courses 必須有 term／courses、grades 必須有 gradeTerms、calendar 必須有 term／calendarEvents，指定學期需吻合請求；存在的可選欄位也必須符合巢狀格式。舊回應省略可選 metadata 可讀，錯誤回應以 API_RESPONSE_INVALID 與原 requestId 拒絕，不保存或發布。同步採用各 section 的欄位白名單，成績回應不能覆寫課表或參考日期。

成績 no_records_returned／unavailable（以及未提供狀態的空集合）不證明歷史資料應刪除：保留最後已知 gradeTerms，保存本次未取得狀態並提示。首次無資料則保持空白狀態；正常 available 回應完整取代集合，可反映校方更正，不以舊資料聯集掩蓋修正。

D1 僅存 token 雜湊及 AES-GCM 加密的上游 session；不存密碼。過期資料由排程清除，登出立即撤銷。UI 不直接接觸教務 HTML、Cookie 或驗證碼。

公開入口排程、結構檢查及通知依 [MONITORING.md](MONITORING.md)。登入後協定隨使用者同步驗證，不配置會干擾使用者 session 的定時帳密登入；公開入口正常不代表登入、課表、成績全部正常。

開發 trace 只放 ignored artifacts，測試 fixture 必須合成或去識別。禁止提交帳密、學號、Cookie、原始頁面；成績 fixture 使用實測版型與合成內容，校曆 fixture 僅含公開資料。

Snapshot 包含 syncedAt、sessionExpiresAt、calendar 狀態／來源／excludedDates；CampusEvent 支援 endDate 與 sourceUrl。同步失敗、401 或硬到期保留本機資料；401／到期停止受保護查詢，重新登入才可遠端更新。本機資料規則見 [LOCAL-DATA.md](LOCAL-DATA.md)。成績／校曆失敗可各自回報 unavailable，不能冒充空資料成功。

Cloudflare 對公開校曆來源曾發生連線失敗；live fetch 失敗時僅允許使用該學期已核對官方副本，delivery=verified-copy，checkedAt 保持實際核對日期，UI 顯示副本及日期。未知學年期仍為 unavailable。

課表對應：選課清單是修課依據，課表只提供時段。對不上時以原 session GET 固定 TKE2240_03.aspx?PKNO 明細，依 M_PKNO、M_COSID、M_GRADE 對回選課清單。年級班別正規化（例如 2年A班 → 2A）；開課序號不能誤用清單的行號「序號」。同一明細每次同步僅查一次，最多八筆、總預算十二秒、單筆四秒；超限、未知、格式變更或歧義只略過該格子並寫結構化原因，登入過期仍中止。enrolledCourses 保留全部已選課，courses 只含可確認的時段，timetable 標示部分結果。不記錄原始頁面或課碼／課名。


## 2026-09-15：選課分頁與暫存成績

先前將四個格子記為不在選課清單的判斷已修正：該帳號的清單共 12 筆，預設每頁 10 筆；漏掉的是第二頁兩筆。1151 的清單與課表在完整讀取後一致，不能把當時的 partial 結果視為校方資料錯誤。歷史驗證報告保留原始事實，本段記錄後續找到的原因。

選課讀取依 PC_TotalPage／PC_TotalRow，保持同 session 與每頁新 ViewState，以 PC$PageNo、ActivePageControl=PC、__EVENTTARGET=ReQuery 唯讀翻頁；禁止只改頁碼卻不做 ReQuery。最多 10 頁／100 筆，檢查每頁編號、總數、重複識別與最終筆數。不完整清單拒絕成功，避免再把漏頁誤認為未選課。完整清單仍無法對應的格子才走既有明細核對。

暫存成績取自同一列 doOpenOtherMark 的 TEMP_SMS_FMARK_DESC；只解析資料參數，不執行 JavaScript 或呼叫任意網址，核對 STNO／AYEARSMS／COSID 後輸出乾淨的 temporaryScore／temporaryScoreLabel。+ 正規化為未公布，0 保留為零；未提供暫存欄位回 undefined，介面顯示 —。暫存不當成正式總成績，不參與平均。新增欄位相容，無持久化格式或 migration 變更。
登入或同步若收到校方 HTTP 錯誤，記錄 upstream_http_failed 的狀態码與不含 query 的路徑，不記錄 body／Cookie。只有原始 GET 遇 500／502／503／504 才在同一 timeout 預算內重試一次；POST（包含登入帳密及 WebForms 查詢）、403／429 均不自動重試。每個 GET 最多多一次上游請求，不消耗額外 OCR，避免無限重試或重送密碼。持續失敗仍回明確 503，不以示範資料取代。

驗證碼圖片暫時不存在（GET 圖片回傳 404）時，尚未送出帳密，允許重新讀取登入頁及新 hidden fields／圖片，與 OCR 共用最多三輪的上限。不要全域重試 404，也不要重送失敗的登入 POST。連續缺圖回傳 CAPTCHA_IMAGE_UNAVAILABLE 對應的明確 503 訊息。診斷只留圖片路徑類別，遮蔽臨時檔名。

### 圖片持續 404 的復原邊界（2026-09-16）

查詢編號 `0c0de8ef-9f58-43fc-8569-91f2b44b96f6` 對應 02:28:51（台北）登入失敗；同 invocation 三次 `/Temp/Captcha/[redacted]` GET 404，尚未送出帳密。當時 Node 直接握手／取圖三次成功；旧日誌沒有 cache status，不能據此斷言 Cloudflare 快取或校方特定節點是根因。

AIS session 的所有 fetch（含 redirect、圖片和 POST）明確使用標準 `cache: 'no-store'`，避免會話綁定資料進共用快取；Node 與 Cloudflare 共用，不引入 runtime 專屬型別。Cloudflare 行為依據 [Fetch 文件](https://developers.cloudflare.com/workers/runtime-apis/fetch/)。HTTP 失敗只增加 allowlist 中的 cache status，不記錄原始 headers、Cookie 或圖片檔名。

取得圖片 404 時仍共用原有三輪上限；未提交任何帳密的情況下，最多清除一次此次未登入的 Cookie，重新走 DefaultQ → Default → 圖片的正常握手。已提交過帳密則不重建 session，未知 POST 失敗也不重試。fake transport 驗證持續失敗上限、舊 affinity 清除、重建後恢復、cache 邊界與 POST 不重送。這是補強復原路徑，不能承諾校方圖片持續故障時一定登入成功。

學期課表：`GET /api/v1/timetable?term=114-1` 沿用已登入 session、同步鎖與撤銷語意。後端驗證教務選單 Q_AYEAR／Q_SMS 支援值並核對 POST 後回填學期，才解析清單與時段；學期碼接受 1–4，不猜測 3／4 名稱。歷史課表不重新查所有成績，無可驗證歷史校曆時回 unavailable；UI 只呈現固定每週時段，不配上當前日期。fixture 覆蓋學期選取與未知值拒絕；114-1 真實唯讀驗證取得 11 門修課、28 個時段。

2026-09-16 手機／電腦不同結果調查：對校方 MenuTree.aspx 的無登入唯讀探測，實際得到 HTTP 200、script-only「使用時間逾時／自動登出」並跳轉 /logout.aspx。舊 requireAuthenticated 僅認登入表單或 Default URL，會漏判並在 formFields 報 FORM_CHANGED。新增去識別 fixture 及精確的逾時訊息＋logout 跳轉辨識，接回既有 SESSION_EXPIRED → 撤銷本機 session／401 流程。一般登出連結和頁面說明文字不可觸發。使用者回報的 requestId 6c13dad7-2914-43af-aeb9-7d4b2ccd86ef 尚未取得對應歷史日誌，不能宣稱已證實该筆根因；也未證實另一裝置登入會使舊 session 失效。

單帳號登入策略：校方驗證帳密成功後、回傳新 token 前，以 account_hash 原子撤銷該帳號舊的 NTOUer session，再建立新 session。不是未驗證學號就可踢出其他使用者；錯誤帳密不撤銷既有登入。這是 NTOUer 伺服器憑證撤銷，不宣稱能控制校方其他網站的 session。舊同步最後保存密文時，原子確認 session 未到期／未撤銷且仍持有原租約；失敗回傳 401，不附個人資料。解鎖也核對租約，遲到的 GET 不送出清除 Cookie，以免抹掉新登入。分段同步、snapshot 與歷史課表均帶 profileId；前端只保存與本次工作區相符的回應。
