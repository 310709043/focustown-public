# 交接給 AI 寫程式助手（Muse Code 等）：完整權限版

給老闆和接手的 AI 一起看。
- 專案說明和產品規則在 `CLAUDE.md`，AI 的工作守則在 `AGENTS.md`。
- 這一版讓 AI 能操作 GitHub 和 Cloudflare 的全部開發和部署工作。只有兩件事留給老闆：看使用者資料、按下上線前的「合併」。

## 開通權限（老闆在 AI 的終端機裡做，約 5 分鐘）

開通過程都在瀏覽器裡登入、按允許，**不用複製貼上任何金鑰**，金鑰也不會出現在聊天裡。

1. **GitHub**：在終端機輸入 `gh auth login`。
   - 依序選 GitHub.com → HTTPS → Login with a web browser。
   - 瀏覽器打開後，輸入終端機顯示的代碼，按 Authorize。
   - 這樣 AI 就能讀寫程式、開 PR、合併、看和重跑自動檢查、改自動部署流程、設定 GitHub Secrets。
   - 這個登入會碰得到老闆所有的 GitHub 專案，不只這一個。
2. **下載專案**：
   ```bash
   gh repo clone 310709043/focustown-public
   cd focustown-public/frontend && pnpm install
   cd ../edge && pnpm install
   ```
3. **Cloudflare**：在 `edge` 資料夾輸入 `npx wrangler login`，瀏覽器打開後用老闆的帳號登入，按 Allow。
   - 這樣 AI 就能部署 API 和網站、看即時錯誤紀錄（`npx wrangler tail`）、查資料庫、設定 Worker 金鑰、退回上一版。
   - 選帳號時選 Focus Town 1314。
4. 確認都登入了：`gh auth status`、`npx wrangler whoami`。

## AI 能做什麼

| 範圍 | 能做 |
|---|---|
| GitHub `310709043/focustown-public` | 全部：分支、PR、合併、Actions、Secrets、Variables、環境、設定 |
| Cloudflare Worker `lbt-api`（`api.lowbatterytown.com`） | 部署、退回上一版（`wrangler rollback`）、看紀錄、設定金鑰（`wrangler secret put`） |
| Cloudflare 網站（www.lowbatterytown.com，OpenNext） | 部署、退回上一版、看紀錄 |
| D1 資料庫 `lbt` | 查統計數字、透過 `edge.yml` 跑資料庫遷移 |
| 社群貼文 | 準備 `social/posts/<日期-名稱>/`，觸發發文流程（發出去前老闆要在 `social` 環境按核准） |

## 一定要遵守的規則

1. **上線一律走 `develop`**：開分支 → 開 PR → 檢查全綠 → **老闆說「合併」才合併** → 自動部署。
   - 不要自己按合併，也不要關掉分支保護或檢查。
   - 不要從分支手動 `wrangler deploy` 到正式環境，否則正式網站會和 `develop` 不一樣。
   - 例外只有緊急退回：網站或 API 壞掉時，可以先 `wrangler rollback` 回上一版，馬上告訴老闆，再用 PR 修好。
2. **使用者資料不看、不碰**：
   - 不讀、不匯出、不摘要 `lbt_reports`（檢舉對話）、`lbt_feedback`（意見箱）的內容，也不讀任何聊天訊息。
   - 查資料庫只能查數量和統計，例如 `SELECT COUNT(*)`、`lbt_daily_stats`。
   - 不跟老闆要管理後台的 `ADMIN_TOKEN`。
3. **不准刪除或破壞性操作**，除非老闆明確說要：
   - 不刪 Worker、D1 資料庫、資料表、DNS 紀錄、GitHub 專案或分支保護。
   - 不在正式資料庫跑 `wrangler d1 execute --remote` 寫入或刪除，資料庫結構只透過 `edge/migrations/` + `edge.yml` 改。
4. **金鑰**：
   - 不印出、不寫進檔案、不提交到 git。
   - 需要新的金鑰值時（Telegram、Meta 等），請老闆自己在終端機執行 `wrangler secret put <名稱>`，或在 GitHub 網頁設定。不要叫老闆貼進聊天。
5. **這些改動要先問老闆**：
   - 價格、付款連結、隱私權政策、條款
   - 檢舉和封鎖、危機求助資訊
   - AI 居民（`LBT_JOJO_ENABLED`）
   - 人數顯示、營業時間（`LBT_OPEN_HOURS`）
   - DNS 和網域
6. 每次做完用繁體中文白話告訴老闆：改了什麼、跑了哪些檢查、結果如何、還要老闆做什麼。

## 不在 AI 手上的東西

| 服務 | 原因 |
|---|---|
| 管理後台 `ADMIN_TOKEN` | 裡面有使用者的對話內容。隱私權政策沒有列出 AI 服務商，給了等於違反對使用者的承諾 |
| Buy Me a Coffee | 收款和寄解鎖碼要老闆本人處理 |
| 網域註冊商、Google Search Console／Analytics | 只能用瀏覽器登入。需要分析時，老闆截圖或匯出報表給 AI |
| Instagram／Threads 帳號 | 發文金鑰已在 GitHub `social` 環境，AI 可以準備貼文，發出去要老闆核准 |

## 常用指令

```bash
# 檢查（改完程式一定要跑）
cd frontend && pnpm typecheck && pnpm lint && npx vitest run tests/unit/lib/lbt tests/unit/components/lbt
cd edge && pnpm typecheck && pnpm test

# 看正式 API 的即時紀錄
cd edge && npx wrangler tail

# 看最近的部署、緊急退回上一版
cd edge && npx wrangler deployments list
cd edge && npx wrangler rollback

# 健康檢查
curl https://api.lowbatterytown.com/healthz
```

## 隱私提醒

據 TheNewStack 報導，Muse Code 最便宜的方案要同意讓 Meta 用你的資料改進模型，請先確認方案和設定。
程式碼本來就是公開的，影響不大。但使用者資料和金鑰都不能交給它。
