# 部署與維運

## 初始化
```sh
npm ci
cp .dev.vars.example .dev.vars
npm run types
npm run check
```

Windows 可用 `Copy-Item .dev.vars.example .dev.vars`，已有檔案時不要覆蓋。填入 DISCORD_WEBHOOK_URL、NTOU_USERNAME、NTOU_PASSWORD；禁止上傳聊天或 Git。未填 webhook 時通知不可用；帳密就緒後仍須完成協定開發才能登入。

本機兩個終端分別執行 `npm run dev:api`、`npm run dev`；Vite 透過 proxy 連本機 API。正式殼驗證先 build 再 `npm run dev:full`。單跑 Vite preview 不提供 API。

## Cloudflare

- `wrangler.jsonc`：API、KV、Cron；`edge/wrangler.jsonc`：Web assets、API binding。
- KV `MONITOR` 僅存公開探測結果與告警狀態，不存學籍資料。
- 帳密只供本機協定開發；協定完成前不用上傳生產。
- 設定 Discord production secret：`npx wrangler secret put DISCORD_WEBHOOK_URL`，在互動提示中貼入值。
- `NTOU_ENTRY_URL`、`NTOU_EXPECTED_MARKERS` 要在協定實測後填入 config。每個 marker 是公開入口必須存在的結構文字，不能含 session token。
- `npm run deploy` 先檢查再部署 API → Web；需 Cloudflare 登入。CI 目前只驗證，不持有 Cloudflare token、不自動部署。
- 本 repo 綁定既有私人帳號的 KV id。其他帳號使用時先建立自己的 namespace 再換 id。

驗證：Web `/`、manifest、SW；`/api/v1/health`；`/api/v1/status`。Cron 傳播可能需要時間，沒有結果時 stale=true。production 未設定 URL／markers 時維持 not_configured，這不是已啟用教務監控。

本機排程驗證（只使用本機 KV；若填真 webhook 會送通知）：API dev 開啟 `--test-scheduled` 後請求 `/__scheduled?cron=*/15%20*%20*%20*%20*`。自動測試使用假的 transport，沒有對學校或 Discord 送訊息。

回復：`npx wrangler rollback` 與 `npx wrangler rollback -c edge/wrangler.jsonc`，依此次部署影響決定回復哪個 Worker，API 必須保持向後相容。不要刪 KV 來回復程式。

## GitHub

使用私人 `tky-kevin/ntouer`，main 為預設分支。CI 包含架構邊界、單元測試、TypeScript、PWA build、兩個 Worker dry-run。PR template、CODEOWNERS 與 AGENTS.md 提供規則；GitHub 伺服器端分支保護是否可用取決於帳號方案，文件規則不等同強制保護。
