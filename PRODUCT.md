# 海大人 NTOUer

海大人（NTOUer）是國立臺灣海洋大學的校務系統整合 App，讓學生在同一處快速取得常用校園資訊。

## MVP 範圍

- 成績
- 課表
- 行事曆切片

## 首頁資訊

1. 倒數：呈現近期重要日期與剩餘天數。
2. 今日行程：整合當日課程與行事曆活動。
3. 常用功能：由使用者自訂快速入口。

## 品牌素材

- 中文 App Icon：`assets/brand/icon-zh-source.png`
- 英文 App Icon：`assets/brand/icon-en-source.png`

## 平台與責任邊界

第一版為 Cloudflare PWA，後續 Android／iOS 以 Capacitor 共用 UI 與乾淨 API。前端負責介面；後端負責海大教務協定、資料正規化與定時健康檢查。異常通知使用 Discord webhook。平台通知、背景工作與安全儲存透過 adapter 加入。已串接授權帳號的課表與歷年成績、公開校曆；臨時停補課與個別教師另訂考試日期仍以校方通知為準。
