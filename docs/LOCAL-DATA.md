# 本機資料與備份

IndexedDB `ntouer-local` 現為 v2，Workspace／JSON 備份仍為 v1。`records` 以 `workspace:<profileId>` 隔離帳號；明確選擇帳號時保存 `active-owner`，一般編輯／同步只保存原工作區。匯入另一帳號時，其工作區與 active-owner 在同一 transaction 保存。伺服器提供帳號的 SHA-256 識別，不回傳原始學號。此識別只作本機分組，不是授權或匿名化保證。

v1→v2 只新增 `concurrency` store，保存資料世代與每筆紀錄的版本；既有 `records`、不可匯出的 CryptoKey 與密文原樣保留，舊紀錄以版本 0 採納。`local-store.ts` 在同一 readwrite transaction 核對世代／版本並保存；衝突整筆回滾，不自動合併、不悄悄採用新版本。同步遇到衝突即停止，編輯器保留未保存表單，提示先保留內容再重整；不同帳號紀錄仍可獨立保存。

清空 records 時在同一 transaction 更換世代；刪除單筆帳密則保留版本墓碑。所有舊分頁的遲到保存均被拒絕，裝置解鎖完成後也須再核對紀錄才能交出帳密。重新載入的新分頁可在新世代保存。這是持久化保護，不宣稱能收回其他分頁已顯示或已送出的資料。版本資料僅含世代、紀錄 key 與版本，不含工作區內容或憑證，也不放入 JSON 備份。

舊 v1 分頁仍開著連線時，升級明確提示先關閉其他分頁再重整；不強制清空資料。v2 分頁收到 versionchange 就關閉連線並拒絕後續寫入，依 [IndexedDB 版本變更機制](https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/versionchange_event)。回退不可降級資料庫或部署只能開 v1 的儲存程式；回復版本必須保留 v2 adapter，舊 v1 程式會收到 VersionError，資料仍保留。

歷史課表 `profileId` 是可選保存欄位：舊 v1 備份／快取缺少它仍可讀取；存在時必須等於工作區 owner。新的遠端同步則要求明確身份，缺少或不符時拒絕保存。此欄位本身不需格式遷移；API 必須先於 Web 更新。

已發布的 localStorage 偏好 v1 保持原格式，既有 0→1 採納遷移不變、不清空。倒數空清單代表使用者不顯示倒數，重新載入不得補回預設值；校曆尚未載入時保留已存選擇，首次取得活動後才核對。偏好保存失敗須告知，當次記憶體設定仍可使用。新 IndexedDB 升級只建立新的 store；未來變更要加版本遷移及舊版測試。JSON 備份另外標記 `format=ntouer-backup`、`version=1`；拒絕未知版本、超過 5 MB、錯誤日期、無效分數與危險連結。回退舊程式不刪除此資料庫。

教務原始快照與使用者課程覆寫分開保存；快照重新同步時保留同帳號的自訂課程、隱藏狀態、備註、配色和個人活動。登出／session 過期後可以檢視本機資料，遠端更新仍須有效登入。個人資料不放 localStorage 或 SW cache；伺服器仍僅保存必要的到期 session，不保存成績或密碼。瀏覽器清除網站資料仍會移除本機內容，使用者可自行匯出備份。

JSON 包含教務快照、自訂課程、覆寫、活動和偏好設定，不包含密碼、已保存帳密的加密金鑰／密文、Cookie、token 或 session 到期資訊。匯入先驗證和預覽，使用者確認後取代備份所屬帳號的 workspace 與目前偏好；其他帳號不變。檔案完全在本機處理，不上傳。備份含個人教務資料，並非加密檔。

帳密預設不保存。使用者勾選後，Web adapter 優先使用可用的平台驗證器與 WebAuthn PRF，AES-GCM 金鑰由 PRF 輸出導出，不落地；解密需裝置驗證。瀏覽器明確不支援 PRF 時略過裝置建立提示；不支援平台保護時使用 AES-GCM 和不可匯出的 CryptoKey 同存 IndexedDB，僅為盡力保護，不能抵禦同源惡意程式或他人使用已解鎖瀏覽器。取消驗證不會降級保存，既有受裝置保護的紀錄也不會因解鎖失敗而覆寫。設定可移除保存帳密；系統 Passkey 清單中的獨立憑證由作業系統管理。

WebAuthn 的 `userVerification: required` 由 OS 選擇生物辨識或既有裝置解鎖方式，PWA 無法保證只用生物辨識，也不另要求設定應用程式 PIN。原生版日後可替換為 Keychain／Keystore 的生物辨識能力。依據 [W3C WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/)，PRF 與 client capability 都需判斷支援，不能只顯示生物辨識圖示就視為加密保護。

驗證包括純模型備份／覆寫測試、fake 裝置 provider 搭配真實 AES-GCM 的取消／解鎖／竄改測試，以及瀏覽器 IndexedDB 重載、離線、匯入預覽與桌面／手機檢視。真實作業系統生物辨識仍需相容裝置驗收，不以 fake 測試冒稱完成。

學期課表以可選欄位 `timetables` 保存乾淨 TimetableData DTO；使用者啟動整批同步後依序取得已知歷史學期，每學期成功即保存，切換學期只讀本機。同步先保留上一學期快照，再更新目前學期。v1 舊備份沒有此欄位時採納為空集合，原資料及自訂內容保留；備份回歸測試涵蓋此升級與歷史課表往返。歷史課表不帶 session 資訊，備註與顏色仍依學期隔離。

免登入 workspace 可保存 source=local 的空教務快照與公開校曆，沒有虛構成績／課程。首次登入會將訪客自訂活動與課程合併入該帳號（以 ID 去重），其餘帳號仍隔離。此來源值是 staging 的 v1 格式擴充，舊 v1 備份仍可讀，新增 local 往返測試。sessionExpiresAt 仍只留記憶體，不放備份／本機快照。

### 日曆分類相容擴充

Workspace v1 新增可選 calendarCategories（分類 id／名稱／顏色）與 eventCalendarIds（活動 id 對分類 id）。舊工作區缺少欄位時直接使用內建分類；舊 JSON 備份匯入會補空集合，不清空任何課程、活動或備註。新備份會保存分類與指派，匯入驗證數量、唯一 id、非空名稱及 hex 色碼。分類僅是本機呈現偏好，不改校方事件的 category 或 excludedDates。訪客登入轉移時一併合併分類；刪除自訂分類會將指派改為 personal，刪除活動同時清理其指派。

回歸：workspace-model.test.ts 檢查舊版缺欄位、新版往返、無效配色／重複分類；verify-calendar-edit-browser.js 驗證增刪改、重整、課程還原及離線。

課程編輯與課程日曆分類的 `color: ""` 表示跟隨主題；未自訂時不保存當下主題色。舊資料中的明確 hex 顏色完整保留，可在編輯器勾選「跟隨主題」還原。JSON 匯入／匯出保留此語意。
