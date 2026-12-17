# 交接給 AI 寫程式助手（Muse Code 等）

給老闆和接手的 AI 一起看。說明 LowBatteryTown 有哪些帳號、每個管什麼、AI 需要哪些權限、哪些不能給。
專案說明和產品規則在 `CLAUDE.md`，AI 的工作守則在 `AGENTS.md`。

## 一句話：AI 只需要 GitHub

網站和聊天 API 都是**合併進 `develop` 後由 GitHub Actions 自動上線**，Cloudflare 的部署金鑰已經存在 GitHub 裡。
所以 AI 只要能讀寫程式、開 PR，就能做所有開發工作；上線前一定經過老闆按「合併」。
其他帳號（Cloudflare、付款、網域、Google、社群）都留在老闆手上。

## 帳號清單

| 服務 | 管什麼 | 給 AI 嗎 | 怎麼給 |
|---|---|---|---|
| GitHub `310709043/focustown-public` | 全部程式碼、自動部署、自動檢查 | **給**（寫程式、開 PR） | 見下方「GitHub 怎麼給」 |
| GitHub `310709043/focustown`（私人） | 舊版副本，沒有東西從這裡上線 | 不需要 | — |
| Cloudflare（Focus Town 1314 帳號） | 網站、API（`api.lowbatterytown.com`）、D1 資料庫、網域 DNS | 不給登入 | 部署已透過 GitHub 金鑰自動進行。真的要看錯誤紀錄時，老闆另外做一把「唯讀」金鑰，不要給 Global API Key |
| 管理後台 `api.lowbatterytown.com/admin`（`ADMIN_TOKEN`） | 檢舉對話紀錄、意見箱、解鎖碼、停權 | **不給** | 裡面有使用者的對話內容，只有老闆能看 |
| Buy Me a Coffee | 贊助、錦鯉池、外觀商品的收款 | 不給 | 老闆自己處理訂單和寄解鎖碼 |
| 網域註冊商 | `lowbatterytown.com` 的所有權 | 不給 | — |
| Google Search Console／Google Analytics | 搜尋排名、流量 | 不給 | AI 可以請老闆截圖或匯出報表來分析 |
| Cloudflare Web Analytics | 不用 cookie 的流量統計 | 不給 | 同上 |
| Telegram／Discord 警報 | 有人在等、網站掛掉時通知老闆 | 不給 | 金鑰在 `wrangler secret` |
| Instagram／Threads | 發文 | 不給 | AI 可以準備 `social/posts/<日期-名稱>/`，發文永遠要老闆在 GitHub 的 `social` 環境按核准（見 `docs/social-posting.md`） |
| Google 試算表（意見箱副本） | 意見箱留言副本 | 不給 | 內含使用者留言 |

## GitHub 怎麼給

Muse Code 在老闆自己的電腦的終端機執行，用的是那台電腦登入的 GitHub 身分。建議：

1. **最好**：用一把只限這個 repo 的「Fine-grained personal access token」讓它使用：
   - Repository access：只選 `310709043/focustown-public`
   - 權限：Contents 讀寫、Pull requests 讀寫、Actions 唯讀、Metadata 唯讀
   - 不要勾：Administration、Secrets、Environments、Workflows（不讓它改自動部署流程）
   - 設到期日（例如 90 天），到期再換
2. **一定要開**：`develop` 分支保護（Settings → Branches → Add rule → `develop`）：
   - 勾「Require a pull request before merging」
   - 勾「Require status checks to pass」
   - 這樣 AI 就算手滑也不能直接推上線。
3. 金鑰只能由老闆自己在 GitHub 網頁建立，輸入到 Muse Code 的登入畫面，**不要貼進任何聊天視窗**。

## 程式怎麼上線

1. AI 開一個新分支 → 修改 → 跑檢查 → 開 PR 到 `develop`。
2. GitHub 自動跑檢查：build、e2e、real-chat、edge 測試。
3. 老闆看過、按合併。
4. 自動部署：網站 `deploy-cloudflare-web.yml`，API `edge.yml`（含資料庫遷移）。
5. 上線後每 15 分鐘有 `monitor-lbt.yml` 自動檢查網站是否正常。

## 每次合併前檢查

- AI 有說清楚改了什麼、跑了哪些檢查、結果如何。
- GitHub 上的檢查全部是綠色勾勾。
- 碰到下列東西時要特別問清楚：
  - 隱私權政策、條款、價格
  - 檢舉／封鎖、危機求助資訊
  - AI 居民
  - 人數顯示
  - `edge/migrations/`（資料庫結構）
  - `.github/workflows/`（自動部署）

## 隱私提醒

- 據 TheNewStack 報導，Muse Code 最便宜的方案要同意讓 Meta 用你的資料改進模型，請先確認你的方案和設定。
- 程式碼本來就是公開的，所以影響不大。但不要把使用者的對話、檢舉內容、意見箱留言或任何金鑰交給它。
- 如果要讓它分析使用狀況，給它管理後台的「30 天趨勢」這種沒有個人內容的數字就好。
