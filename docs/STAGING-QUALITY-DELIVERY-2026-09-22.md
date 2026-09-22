# 品質修復的遠端 CI 與測試版交付

## Q-012–Q-022 交付

- [PR #12](https://github.com/tky-kevin/ntouer/pull/12) 包含六個原始提交，head `3a35bbd2cdb34c77c459dbf5a70e129f5d288c76`；必要 CI 通過後 squash 合併 main。
- [PR CI](https://github.com/tky-kevin/ntouer/actions/runs/35737964807)：Ubuntu／Node 24，251 項測試、四組型別、格式／相依／migration／PWA build、15 份固定 Playwright Chromium 回歸、staging build 及四組 deploy dry-run 成功。
- 本機 `npm run types`、staging build、四組 dry-run 與 `deploy:staging` 的完整 check 成功；沒有待套用的 staging SQL migration。
- 測試版依 API → Web 部署原 PR head。API version `281748f0-4cbe-4f39-a235-335efbd65c59`；Web version `df38f69f-7d7f-4a0e-8b5b-188d7e4755ce`。部署後 `/release.json` 與同源 `/api/v1/health` 均為 200 且 SHA 相同。
- 這是測試版交付證據，並非正式候選：合併後 SHA 不同，後續候選仍需對齊 main、smoke、Cron、真實裝置及容量。未部署正式 app／api。

## Q-004 自然排程驗收

2026-09-22 以 GitHub `--event schedule` 讀取執行與日誌；不是手動 dispatch，未再次發送演練。

| 執行／UTC 開始時間 | 結果與 cache 證據 |
| --- | --- |
| [35696299084](https://github.com/tky-kevin/ntouer/actions/runs/35696299084)／06:45:35Z | success；還原 `external-monitor-v1-35674609490-1`，保存 `external-monitor-v1-35696299084-1` |
| [35727888772](https://github.com/tky-kevin/ntouer/actions/runs/35727888772)／12:33:22Z | success；還原 `external-monitor-v1-35696299084-1`，保存 `external-monitor-v1-35727888772-1` |

結合[先前真實 Discord 投遞與讀回驗證](EXTERNAL-MONITORING-ACTIVATION-2026-09-22.md)，Q-004 關閉。執行時間顯示排程不能視為固定間隔保證，限制與處置仍依 MONITORING。
