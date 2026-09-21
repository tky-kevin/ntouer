# Q-004 外部監測啟用紀錄

2026-09-22，承接[準備紀錄](EXTERNAL-MONITORING-2026-09-22.md)。使用者已明確同意 PR 合併、將現有 webhook 保存為 GitHub secret、啟用排程及兩則真實 Discord 演練；沒有授權或執行 Cloudflare 正式部署。

## 版本與設定

- [PR #10](https://github.com/tky-kevin/ntouer/pull/10) 的必要 CI 通過後，以 squash 合併為 `a997b68e5cc210abd8fcaba06ef465fa070c30ae`；[main CI](https://github.com/tky-kevin/ntouer/actions/runs/35640607238) 亦通過。
- 本機及 CI 均通過 214 項測試；CI 另完成 Workers types、staging build 與四組 deploy dry-run。
- Repository secret `EXTERNAL_MONITOR_WEBHOOK_URL` 已配置，值僅經 stdin 上傳；repository variable `EXTERNAL_MONITOR_ENABLED=true`。未上傳 Cloudflare token、教務帳密或其他本機設定。
- 實際排程為每小時 UTC 第 7／37 分鐘，對應台北時間每小時第 7／37 分鐘。檢查四個已部署入口；新 app／api 尚未發布，未加入目標。

## GitHub runner 驗證

下列執行均使用上述 main SHA；訊息 ID、webhook 及頻道／使用者資料不列入證據。

| 執行 | UTC 時間／結果 |
| --- | --- |
| [唯讀 check](https://github.com/tky-kevin/ntouer/actions/runs/35640614174) | 18:47:05Z，四個入口 OK、delivery=none，沒有載入 secret 或修改通知狀態 |
| [真實 Discord drill](https://github.com/tky-kevin/ntouer/actions/runs/35640708135) | 18:47:58Z incident、18:47:59Z recovery，兩筆均 delivery=sent、receiptVerified=true；Discord API 讀回原訊息內容完全相符且無 mention |
| [首次 monitor](https://github.com/tky-kevin/ntouer/actions/runs/35640780894) | 18:48:39Z，四個入口 OK、delivery=none，首次 cache miss 後成功保存 `external-monitor-v1-35640780894-1` |
| [再次 monitor](https://github.com/tky-kevin/ntouer/actions/runs/35640938269) | 18:50:10Z，成功還原上一次 cache，四個入口 OK、delivery=none，再保存 `external-monitor-v1-35640938269-1` |

演練使用明確標記 synthetic 的故障／恢復，不修改服務健康狀態或 Cron；證據表示真實 GitHub → Discord 投遞及讀回成功，不代表曾關閉線上 Worker。

## 自然排程驗收

外部監測已啟用；上述四次為 `workflow_dispatch`，尚待兩次 `event=schedule` 的成功執行與通知 cache 保存／還原證據，完成前 Q-004 保留待驗收。啟用後首兩個排程時點為 2026-09-21 19:07／19:37 UTC（台北 2026-09-22 03:07／03:37），時點不是實際執行證據。GitHub 排程可能延遲／漏跑、cache 可能逐出的限制及維運處置沿用 [MONITORING.md](MONITORING.md)。
