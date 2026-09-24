---
name: 海大人 NTOUer
description: 近黑編排、斜切選取、純色硬影與醒目的時間數字
colors:
  canvas: "#101820"
  surface: "#19242e"
  text: "#edf3f5"
  muted: "#a7b5bf"
  accent: "#80d8f7"
  on-accent: "#101820"
  line: "#384650"
  danger: "#ff9187"
  coral-canvas: "#151515"
  coral-surface: "#222222"
  coral-text: "#f3f0ea"
  coral-muted: "#b8b5af"
  coral-accent: "#ff6257"
  coral-on-accent: "#151515"
  coral-line: "#41403e"
  amber-canvas: "#171614"
  amber-surface: "#25231f"
  amber-text: "#f4f0e7"
  amber-muted: "#bcb5a7"
  amber-accent: "#f5ba58"
  amber-on-accent: "#171614"
  amber-line: "#454137"
  violet-canvas: "#17151e"
  violet-surface: "#25212f"
  violet-text: "#f1eef7"
  violet-muted: "#b6aec5"
  violet-accent: "#baa4ff"
  violet-on-accent: "#17151e"
  violet-line: "#443b54"
typography:
  display:
    fontFamily: "Barlow Condensed, sans-serif"
    fontSize: "clamp(104px,10vw,128px)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-.025em"
  headline:
    fontFamily: "Noto Sans TC, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-.02em"
  section:
    fontFamily: "Noto Sans TC, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "-.02em"
  title:
    fontFamily: "Noto Sans TC, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.6
  body:
    fontFamily: "Noto Sans TC, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.65
  label:
    fontFamily: "Noto Sans TC, sans-serif"
    fontSize: "12px"
    fontWeight: 400
  data:
    fontFamily: "ui-monospace, Cascadia Code, Consolas, monospace"
    fontSize: "11px"
    letterSpacing: ".035em"
rounded:
  control: "2px"
  dialog: "2px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
  "12": "48px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.control}"
    padding: "10px 18px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "10px 18px"
  button-secondary-hover:
    backgroundColor: "{colors.surface}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "11px 12px"
  navigation:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.muted}"
  navigation-selected:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
  agenda:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    padding: "14px 2px"
  agenda-hover:
    backgroundColor: "{colors.surface}"
  dialog:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.dialog}"
    padding: "0"
  dialog-content:
    padding: "24px"
  dialog-heading:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    padding: "20px"
---

# Design System: 海大人 NTOUer

## Overview

**Creative North Star: "近黑校園編排"**

以近黑底、醒目的數字與細分隔線，建立偏技術編排的校園資訊介面。延續已確認的 Futuremode 式編排方向：中文字體保持清楚一致，大型數字承擔資訊強調，功能文字使用實心字。

色彩由使用者選擇：提供七組現成調色盤與一組可保存的自訂調色盤，海港冰藍為預設。元件以平面、俐落、可掃讀為主；平行四邊形標示選取，斜紋呈現進度，重點卡片與彈窗以純色硬影區分層級。

**Key Characteristics:**

- 近黑畫布、單一語意強調色與細線分區。
- 固定中文標題層級，窄體大數字與等寬時間互補。
- 原生捲動、短促回饋、貼底導覽與清楚的鍵盤焦點。

規範取自 `src/design-system/tokens.css`、`src/design-system/components.tsx` 與 `src/styles.css`；元件使用方式見 `src/App.tsx`。前置資料記錄現有 token；修改實作後同步更新本文件與 sidecar。

## Colors

### Primary

海港冰藍以 `accent` 標示倒數、主操作、選取與焦點，`on-accent` 承擔其上方文字。炭黑朱紅、墨黑琥珀與午夜紫以各自的整組前綴 token 切換畫布、表面、文字、弱化文字、強調色與線條；不只替換單一點綴色。

自訂允許以選色器或六位 HEX 編輯背景與強調色，先在局部預覽，套用後保存。`palette.ts` 自動產生文字、表面、分隔線、錯誤色及原生明暗模式；文字與強調色對背景／表面至少 4.5:1，主操作文字亦至少 4.5:1。必要時調整強調色明暗，並明示實際色碼。切回現成調色盤會移除自訂覆寫；無效色碼不可套用。

### Neutral

`canvas` 是頁面與貼底導覽底色；`surface` 承擔欄位、對話框及互動列的懸停底色；`text` 與 `muted` 區別主要資訊及附註；`line` 分隔行程、表格與容器。狀態色 `danger` 用於設定保存失敗訊息，四組主題共用。

## Typography

中文使用 Noto Sans TC；大數字使用 Barlow Condensed；日期、時間與資料標記使用系統等寬字體。數字採等寬數字排列，便於比較。

標準層級固定為頁面標題（28px）、區塊標題（22px）、項目標題（16px）、內文（14px）、補充資訊（12px）。標題在小螢幕不降級；h3 行高為 1.5，行程項目標題行高為 1.6。

緊湊操作與資料保留實作中的例外：一般按鈕為 13px，精簡按鈕／導覽為 12px，資料標記與部分附註為 11px，徽章與行程種類為 10px；手機密集課表的房間與節次時間可至 9px。這些例外不改寫標題層級。

倒數以 display 層級搭配描邊 DAYS；手機數字為 96px，359px 以下為 88px，單位對應 38px／32px。縮短倒數上下留白，保留固定標題層級。成績概況數字為 80px，手機為 68px；它們是資料強調，不是新的頁面標題。

次要倒數依「名稱、數字與單位、日期」排列，數字使用 34px，和主要數字一樣靠左；自訂配色的局部預覽數字為 72px、描邊單位為 32px，避免預覽搶占編輯空間。

## Layout

共用容器最大寬度為 1120px，頁面左右留白為 40px；760px 以下改為 22px，359px 以下改為 16px。間距以四點尺度為基礎，實際網格另保留必要的緊湊值。

首頁在寬螢幕使用雙欄與 64px 欄距；行事曆使用雙欄與 48px 欄距，兩者在 760px 以下改為單欄。這些是各頁的配置，其他頁面依資料關係安排；課表以七日網格放入手機寬度；無課週末直接隱藏，有課時正常欄寬顯示，0、5、10 節以後無課時預設摺疊，提供展開操作。

底部導覽貼齊視窗底端，預留 64px 高度及裝置安全區。四個等寬文字分頁旁加入獨立設定入口，全部點擊區至少 44px；極窄手機的分頁文字為 14px。選取與懸浮使用同尺寸、同斜角的平行四邊形；開啟設定時，共用指示器移到設定欄位並配合欄寬，關閉後回到原分頁。內容底部留白避免遮住最後一列。

頂部不再保留標題列或工具列；內容從 16px 留白及裝置安全區開始。四個主要頁面保留視覺隱藏的 h1 與可定位的 main，設計系統頁仍顯示標題，回首頁使用底部分頁。測試／模擬模式才在內容前顯示短標示。更新資料位於設定，按下後關閉設定並顯示頁面；同步中底部設定入口顯示旋轉圖示及完成比例，仍可切頁。

### 內容優先與漸進展開

頁面只能呈現一種主要資料狀態：初次取得資料時，以共用 `PageLoading` 顯示骨架、短句與進度條，不同時顯示尚無資料、登入提示或空白網格。已有資料時背景更新保留內容；歷史學期缺資料時可保留切換控件，載入區與空白說明仍互斥。成績與課表透過共用 `ResourceView` 執行這些規則。

第一眼提供當下要看的課程、成績、日期及主要操作。不要為了嚴謹而常駐解析細節、成功狀態、規則解說或重複頁名；不以縮小字體、點擊區或密集排版來容納更多文案。

- 一般成功狀態不新增提示；載入說明只在等待時出現，錯誤就近顯示原因與下一步。
- 部分課表、沿用舊成績及校曆副本仍以短句提示，因為它們影響使用者判讀；校曆檢查時間與原始公告連結放在「校曆來源」展開內容。
- 設定的配色選項預設收起；活動表單先呈現名稱、日期與時間，分類、地點與備註按需展開。關閉展開區不清除草稿。
- 保留功能、資料誠實性及無障礙名稱，讓次要內容有明確入口；一般頁面不放 design token、測試說明或程式責任描述。

頁面、彈窗與課表容器隱藏捲軸外觀，但保留原生捲動；不得以 overflow: hidden 取代隱藏捲軸。滑鼠滾輪、觸控、鍵盤與焦點帶入仍可操作。

## Elevation & Depth

深度採向右下偏移、零模糊的純色硬影。一般資訊列保持平面；一般 Panel 使用 1px 細框與表面色，raised Panel 使用 2px 正文色邊框與 4px 硬影。卡片與彈窗共用 `--shadow-color`，以 60% 主題色混合 40% 黑色，保留色相並降低陰影亮度。彈窗使用 2px 正文色邊框、8px 硬影及半透明黑色遮罩，標題帶使用 accent／on-accent。主操作按鈕以 3px 線條色硬影提供按壓回饋，按下時位移並收起陰影；停用時無陰影。不把每一行課程或成績都包成浮起卡片。

## Shapes

主要控件保留近直角的小圓角；對話框與長方形控件統一使用 2px 微圓角。細分隔線維持 1px；日曆活動點與背景星點使用圓形。大多數資訊由開放編排與線條分區，不必逐項套入卡片。

## Components

共用 React 元件包含 `SectionHeading`、`AgendaList`、`EmptyState`、`Modal`、`ModalPresence`、`PalettePicker`、`Panel`、`SlantBadge`、`SignalProgress` 與 `Navigation`。按鈕、欄位、篩選與快捷入口由共用 CSS 組合。App 內「設定 → 查看設計系統」直接使用實際元件，為互動展示入口；sidecar 僅是靜態 HTML/CSS 預覽。

### 共用 token 與使用邊界

`src/design-system/tokens.css` 集中配色、字級、間距與形狀／深度 token；`surfaces.css` 擁有卡片、標籤、進度條，`controls.css` 擁有控件狀態，`motion.css` 擁有動態。頁面只組合元件與配置內容，不各自建立陰影或載入紋理。

確定進度的填色寬度保留真實比例；內部分段以完整平行四邊形排列，頭尾保留斜邊，不以垂直邊界截斷末格。填色區以 70%–100% 不透明度輕微明暗變化，底色及進度位置保持不動；減少動態模式下保持靜止。
等候回應沿用同一形狀、間距與底色，以平行四邊形斜紋持續水平移動表示等待，不提供百分比；減少動態模式下保持靜止。

| Token／元件 | 用途 |
| --- | --- |
| `--slant-cut`、`--shape-slant` | 導覽的 12px 斜切選取面；文字與完整矩形點擊區不裁切 |
| `--signal-*` | 14px 高的斜紋分段、間距與等待移動週期；成績 meter 保留 110 度斜紋及量測語意 |
| `--border-fine`、`--border-strong`、`--edge-strong` | 1px 分隔、2px 結構邊界與跟隨主題的正文色 |
| `--shadow-control`、`--shadow-panel`、`--shadow-dialog` | 3／4／8px 硬影；`--shadow-step-*` 提供位移尺度 |
| `--control-height`、`--focus-*` | 至少 44px 點擊區與可讀焦點；彩色標題內使用 on-accent 焦點色 |
| `--page-gutter`、`--dialog-*`、`--panel-padding` | 頁面響應留白、彈窗尺寸與內容間距；手機預留硬影及安全區 |
| `Panel` | 預設 quiet；`emphasis="raised"` 僅用於重點分組。容器不隱含點擊行為，操作放入原生按鈕 |
| `SlantBadge` | 測試、示範等簡短標示，彩色面斜切、文字水平；不單憑顏色表示狀態 |
| `SignalProgress` | `label` 必填；省略 `value` 表示未知進度，提供 0–100 才呈現完成比例，不估計等待時間 |
| `Navigation` | 主頁與展示共用選取、滑入、點擊樣式；正式導覽用 aria-current，頁內示例用 aria-pressed |

```tsx
<Panel emphasis="raised">
  <h3>需要留意的內容</h3>
  <p>相關資訊與明確的下一步。</p>
</Panel>
<SignalProgress label="正在保存活動" />
<SignalProgress label="同步完成比例" value={completedPercent} />
```

元件只擁有呈現與局部互動；不保存工作區、不呼叫 API，也不改變同步、帳密或備份責任。

### 日常操作元件

`ColorInput` 統一課程、日曆分類與自訂配色的選色入口：64×44px 原生選色點擊區，內部為細邊斜切色塊，不再嵌套原生色塊外框。保留原生選色器、欄位名稱、鍵盤焦點與「跟隨主題」行為。`SegmentedControl` 與 `FilterChip` 並排時使用置中對齊，勾號出現與否不得推移相鄰控件。

| 元件 | 實際使用與規則 |
| --- | --- |
| `SegmentedControl` | 行事曆檢視、成績分析指標；短標籤與斜切選取面，使用 button／aria-pressed，不多加可見群組標題 |
| `StatusNotice` | 學期提醒、部分課表、沿用成績與校曆狀態；一行訊息與必要操作，不套重卡片 |
| `FormField` | 活動與課程備註；標籤與欄位 ID 自動關聯，hint 選填；發生錯誤才顯示 aria-describedby／aria-invalid 與就近訊息，保留原生 required／maxlength |
| `ActionMenu` | 活動詳情的次要操作；支援方向鍵、Home／End、Escape、外部點擊與焦點回復；Escape 先關選單，不關父彈窗 |
| `FilterChip` | 行事曆分類；保留原生 checkbox，勾號與文字共同表示選取，鍵盤及觸控均可操作 |
| `ActionToast` | 保存結果與活動刪除復原；有復原操作時不自動消失，可手動關閉。僅最近一次刪除可復原，其他通知取代後結束該次提示 |
| `Disclosure` | 計算規則、來源、外觀、表單選填及錯誤資訊；原生 details，不另開彈窗 |
| `Skeleton` | 主要資料等待；只有輪廓、沒有假課名／成績／百分比，aria-hidden；父層說明實際等待階段 |

活動刪除成功後由 App 保有短暫的 owner／活動／分類紀錄；`event-undo.ts` 把單一活動加入**最新** workspace，保存仍經原本的原子寫入與容量驗證。帳號不同或 ID 已存在時拒絕覆寫；原分類已刪除時回到個人分類。復原失敗保留提示，可重試；不以整份舊快照覆蓋後續編輯，也不將復原紀錄持久化。

按鈕狀態集中於 `src/design-system/controls.css`，並在 `ControlStates` 展示。主操作預設為強調色底，滑入改為前景色底／畫布色文字，按下反相；其他按鈕滑入使用表面色，按下使用強調色與對應前景，並位移 1px。鍵盤焦點使用 2px 外框、3px 偏移；選中保留勾選／實心圖標／既有選取語意；停用透明度 .45、無滑入或按下回饋。滑入僅用於可懸停的精準指標，避免觸控後狀態黏住。

原本無框的文字、圖標、行程列與分頁按鈕不新增邊界方框或內框；只有原有框線的按鈕做框線色變化。鍵盤焦點提示仍保留。標準按鈕最小高度 46px，精簡型 44px。

欄位：可見標籤置於上方，表面色底、細框與小圓角，最小高度為 44px；提示字使用弱化色，游標使用強調色。欄位焦點為 2px 強調色外框及 4px 偏移。必填、日期範圍與長度限制使用原生表單能力；自訂色碼無效時顯示錯誤框與訊息。非同步操作顯示 spinner；較長的登入／同步顯示實際階段、已等待秒數及不定量進度條，不假造百分比。

導覽與篩選：底部導覽使用文字及平行四邊形選中背景，依 Layout 規範，不附圖示；類型篩選維持底線標記。分別搭配 `aria-current` 與 `aria-pressed`。其他圖示按鈕須提供名稱，圖示與標籤保持對齊。

行程列：時間、標題／地點、類型與右上箭頭形成一致閱讀順序；細線分列、整列可點選，懸停使用表面色。桌面最小列高為 85px，手機為 76px；長標題可換行，極窄螢幕隱藏類型但保留主要資訊。

空白狀態：項目標題與補充句構成輕量提示，不加裝飾短線或頂部分隔線。對話框使用原生 dialog 管理焦點、Escape 關閉與背景阻擋，關閉後歸還焦點；只有 modal-content 捲動，標題與至少 44px 的關閉按鈕持續可見。管理倒數沿用內部清單捲動及固定表單操作區。

倒數：使用者可勾選多項並指定一個主要倒數，主要項使用窄體大數字及描邊 DAYS；其餘按日期排序，以緊湊雙欄呈現。選擇保存於本機；過期項隱藏，主要項過期時使用其餘第一項。可全部取消，保留明確空白狀態。星點背景保持低對比且不接收操作。

互動保留原生捲動；按壓回饋為 120ms，頁面進入為 320ms，以 24px 向上移入及 .98→1 縮放延續彈窗的動態語言。微圓角彈窗進場 280ms、退場 170ms，使用輕微位移／縮放及透明度，遮罩同步淡入淡出；不加彈跳或模糊。`ModalPresence` 保留退場內容至動畫結束，涵蓋關閉、Escape、點擊遮罩、表單送出及內部導覽；期間阻擋重複操作，結束後還原焦點與捲動。減少動態設定停用動畫與轉場。

## Do's and Don'ts

### Do:

- Do 使用語意 token，讓現成及自訂配色共用同一套元件。
- Do 維持頁面、區塊與項目標題層級；跨頁沿用共用元件。
- Do 保留可見標籤、鍵盤焦點與減少動態支援。

### Don't:

- Don't 把裝飾性的描邊字用於操作名稱或內文。
- Don't 新增常駐品牌／工具列，或在主要分頁上方重複顯示頁名。
- Don't 把首頁的雙欄編排或單一頁面的構圖限制套用到所有頁面。
- Don't 讓自訂色彩犧牲文字可讀性；調整色碼時明示結果。

登入使用所選主題與可讀表單；同步、重試、登出及空成績提供明確狀態。真實與示範課表均由七日表格呈現；只有模擬資料顯示資料來源徽章，測試環境在內容前獨立顯示測試版。

真實資料頁保留同步失敗與載入回饋；更新資料由設定進入。非數值成績使用一般文字字級，避免與數值成績混淆；修課學分不等同畢業學分認定。

手機課表密集格子的課名字級為 10px，房間／節次時間為 9px；完整課名、時間與地點透過可存取名稱及點選詳情提供。連續同課（同課碼／教師／地點、課間最多 20 分鐘）合併時段，長午休與換教室分開。課表高度配合 viewport 與底部導覽，352×639／383×639 可完整呈現預設課表。暫存成績獨立一欄，不納入正式平均。

成績欄位依序為課程、學分、暫存、成績；數值欄固定寬度並與標題置中對齊。課表將中文與阿拉伯數字節次統一顯示為數字；空白第 0、5、10 節以後預設摺疊，有課保留。空週末隱藏，有課顯示，也可展開全部。

PWA 新版完成下載後自動啟用，下次開啟或重整使用新版；不顯示更新提示，也不主動重載正在操作的頁面。失敗訊息保留去識別查詢編號供追查。

行事曆提供時間表、週、月三種檢視，共用日曆分類開關；校務分為假期與停課、選課與註冊、考試與成績、校務事項。月檢視以跨週分段長條呈現跨日活動，完整展開所有列，不顯示「更多」。週檢視上方獨立呈現全天活動，下方為可捲動的 00:00–24:00 時間軸；重疊活動並排。時間表與詳情顯示起訖日期、時間及持續長度；未知結束時間不推估。個人活動的新增與編輯共用表單，可修改內容、起訖與分類，也可刪除；保存於本機 IndexedDB。課表點選課程的詳情中直接編輯備註／顏色及刪除，上方保留新增課程按鈕；新增視窗可還原已隱藏校方課程，設定提供 JSON 匯入預覽與匯出；非同步保存顯示載入狀態。

週行事曆在手機可橫向捲動，維持定時活動的可讀欄寬；課表仍採單畫面寬度，不套用此規則。

功能頁由主要內容開始：首頁移除獨立日期／學期列；成績學期選擇併入概況標題；課表以精簡的學期及操作列直接接格線；行事曆保留日期與檢視控制，分類篩選收於按鈕展開。小語置於倒數與學習分析等有意義的內容旁，不另佔頁首介紹列。疊加／切換對話框以共用計數鎖管理 body 捲動，最後一個關閉才恢復原狀。

介面動態由 `src/design-system/motion.css` 統一管理：底部分頁以主題色實塊選取背景在 240ms 內移至目的地，只保留粗體文字；課表週次／學期及日曆切換以 180ms 透明度銜接，不重建表單或延遲資料操作。成績趨勢在指標切換時描線 380ms，分類展開 180ms；按壓及行程箭頭提供短回饋，靜態星點不持續呼吸。全部支援 prefers-reduced-motion，切換此偏好時也取消進行中的 Web Animation。

滑鼠／觸控點擊不顯示外框，原生 select 仍保持焦點及選取功能；鍵盤操作保留可見焦點（含 textarea／summary）。以輸入方式標記配合 CSS 控制，不使用 blur 或阻止預設選單事件。這些動態只在 UI，無額外依賴、API 呼叫或儲存格式改動。

對話框進場為 280ms、向上移入 48px 並由 .94 縮放至 1；退場 170ms、下移 36px 並縮至 .94。沿用可中斷 WAAPI 與 ModalPresence，減少動態模式立即切換。主要資料等待是頁內指示器，不遮擋導覽；背景同步使用底部設定入口的旋轉圖示與完成比例（非時間估算）。錯誤集中 ErrorDialogs，一次一個、可關閉，保留 requestId；欄位輸入錯誤就近顯示。

### 登入、訊息與資料操作

成績與課表在未登入且沒有對應本機資料時，共用無外框的簡短登入說明與按鈕；不另顯示主標題、模糊占位或空白課表工具列／網格。已保存的教務資料、歷史課表與自訂課程仍可離線查看，不以登入提示遮住。
沒有課表時仍可由「設定 → 新增自訂課程」建立本機課程；沿用同一編輯器與保存流程，不要求登入。

- 需教務資料但尚未取得的頁面共用模糊占位背景與「登入教務帳號」按鈕；不模糊已保存資料，不攔截本機編輯。空白狀態不再加裝飾短線或頂部分隔線。
- 進度與成績分布條使用 14px 高、斜切分段的強調色；不定量載入可移動紋理，有數值才顯示比例，減少動態時靜止。
- 彈窗的 CSS 時間轉 WAAPI 必須同時處理 ms 與 s，驗證建置壓縮後的版本。進場使用 useLayoutEffect，避免先顯示最終位置。
- 錯誤以一次性彈窗顯示淺白操作指示；「錯誤資訊」保留固定狀態、HTTP 與查詢編號，不顯示原始回應、帳密或瀏覽器例外內容。
- 設定可確認刪除本機資料，先提醒匯出。涵蓋本瀏覽器所有帳號工作區、儲存帳密及偏好；不影響其他裝置。離線時先清除，保留非敏感登出待辦，連線後撤銷登入，期間不重新載入帳號。
- 儲存帳密維持選用裝置保護；不可用時用 Web Crypto 不可匯出 AES 金鑰加密並存 IndexedDB，**不使用 PIN**。此備援不等同使用者驗證；JSON 不含帳密或金鑰。

未登入時，設定內的更新資料沿用既有流程：有儲存帳密時解鎖並登入同步，否則只更新公開校曆，不自動彈出登入表單。手動登入從設定進入。分頁轉場只作用於主要內容，底部導覽固定，減少動態設定停用轉場。

### 課表停課與分頁記憶

已確認的校曆 excludedDates 在每週課表顯示整欄淡色斜紋、虛線框、「停課」及假期名稱，與強調色實線課程區分。一般空堂不標假期；無公告名稱時標「校曆停課」，歷史學期固定週課表不套用當週假期。

分頁各自保存捲動位置、課表學期／週次／展開、成績學期／分析指標／計算方式展開、行事曆日期／模式／分類／時間軸位置。sessionStorage 僅放這些 UI 偏好，依工作區隔離；同一瀏覽器分頁切換及重新整理可恢復，不觸發同步。未完成表單、登入憑證與彈窗不在此保存；刪除本機資料會一併清除。

課表單學期載入沿用共用骨架、置中的 180px 斜紋進度條與文案。背景同步仍可切換功能頁和已保存學期；未保存的選中學期只有在實際待抓取佇列內才顯示等待狀態，切換不額外發出請求。

主要與次要倒數統一使用 MM.DD（例如 09.25）。月曆日期數字置中，今天以數字外的主題色色塊標示；週檢視沿用相同色塊。分類管理可改名、改色與新增分類；自訂分類刪除後所屬活動移至個人，保留活動本身。校方公告內容不在本機改寫，只允許調整其本機分類。

淺色主題提供日光奶黃、晴海青綠、白紙靛藍。`--accent` 保留使用者原色用於按鈕、進度條與色塊；`--on-accent` 自動選黑／白字。`--accent-text` 僅在強調色對 canvas／surface 都達 4.5:1 時沿用原色，否則採正文色，不再全域混黑／混白改變強調色。既有自訂色設定無須遷移。

「跟隨主題」勾選列使用 flex 置中對齊、8px 間距與至少 44px 點擊區。設計系統頁展示共用 CourseColor、確定／未定進度條、完整配色 token；動態時長由 CSS token 讀取，避免說明與實作分歧。

設計系統的分頁互動示例直接共用底部導覽的平行四邊形選中面、滑入與按壓樣式，僅將固定定位改為頁內排列；示例切換不離開設計系統頁。
