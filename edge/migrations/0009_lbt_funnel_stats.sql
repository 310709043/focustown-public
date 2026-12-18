-- Funnel counters for the admin usage view (platform audit P0-1).
--
-- Aggregate daily counts only: no guest codes, nicknames, IPs or chat
-- content ever land in this table. Each column is +1 per server-side
-- funnel event (src/dailyStats.ts recordFunnel, wired in src/town.ts):
--   enters            pressed 走進小鎮 (join attempt from the home form)
--   queue_starts      actually enqueued for matching (incl. reconnects)
--   matches_regular   matched with another visitor
--   matches_companion matched with the owner companion (cold-start cover)
--   wait_abandons     left the queue unmatched (cancel / disconnect / gone)
--   wait_abandon_*    the same, split by how long they had waited
--   chats_7min        conversations that reached the first 7-minute window
--   extensions_both   mutual extensions granted
--   rematches         pressed 再配一位 after a chat ended
-- `conversations` keeps its old meaning (every human conversation started,
-- companion included) so the existing trend line stays comparable.
ALTER TABLE lbt_daily_stats ADD COLUMN enters INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lbt_daily_stats ADD COLUMN queue_starts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lbt_daily_stats ADD COLUMN matches_regular INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lbt_daily_stats ADD COLUMN matches_companion INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lbt_daily_stats ADD COLUMN wait_abandons INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lbt_daily_stats ADD COLUMN wait_abandon_lt30 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lbt_daily_stats ADD COLUMN wait_abandon_30_60 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lbt_daily_stats ADD COLUMN wait_abandon_60_180 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lbt_daily_stats ADD COLUMN wait_abandon_gt180 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lbt_daily_stats ADD COLUMN chats_7min INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lbt_daily_stats ADD COLUMN extensions_both INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lbt_daily_stats ADD COLUMN rematches INTEGER NOT NULL DEFAULT 0;
