create table if not exists sources(name text primary key, base_trust numeric not null, trust numeric not null, trades int not null default 0, wins int not null default 0, why text);
insert into sources(name,base_trust,trust,why) values
 ('sec_8k',0.90,0.90,'Primary filing'),('fed',0.90,0.90,'Primary, market wide (risk filter only)'),
 ('alpaca_news',0.70,0.70,'Fast, secondary'),('globenewswire',0.50,0.50,'Self-promotional') on conflict do nothing;

create table if not exists news(id bigserial primary key, source text not null references sources(name), url text not null unique, event_key text not null, headline text not null, body text, tickers text[] default '{}', published_at timestamptz not null, fetched_at timestamptz default now(), duplicate_of bigint references news(id));
create index if not exists news_event on news(event_key);
create index if not exists news_pub on news(published_at desc);

create table if not exists decisions(id bigserial primary key, news_id bigint not null references news(id), run_id bigint, ticker text, direction text, event_type text, materiality numeric, confidence numeric, already_priced_risk numeric, trust numeric, score numeric, reason text, action text not null, reject_reason text, created_at timestamptz default now());
create index if not exists dec_news on decisions(news_id);

create table if not exists trades(id bigserial primary key, news_id bigint not null references news(id), decision_id bigint references decisions(id), ticker text not null, sector text, source text, headline text not null, url text not null, published_at timestamptz, reason text not null, confidence numeric, trust numeric,
 status text not null default 'pending_buy', entry_session date not null, qty numeric, entry_price numeric, spy_entry numeric, buy_order_id text, sell_order_id text,
 exit_price numeric, spy_exit numeric, exit_reason text, opened_at timestamptz default now(), closed_at timestamptz, pnl numeric, ret numeric, excess_ret numeric, win boolean, unique(buy_order_id));

create table if not exists config(key text primary key, value jsonb not null);
create table if not exists config_history(id bigserial primary key, key text, old_value jsonb, new_value jsonb, changed_by text, email_id bigint, note text, at timestamptz default now());
insert into config(key,value) values
 ('max_position_pct','8'),('cap_pct','10'),('trim_pct','9.8'),('cash_floor_pct','10'),('max_hold_days','3'),('max_trades','20'),('max_open','11'),('max_per_sector','3'),
 ('stop_loss_pct','4'),('daily_loss_stop_pct','3'),('threshold','0.35'),('min_price','5'),('news_max_age_h','18'),('moved_skip_pct','6'),
 ('banned_tickers','[]'),('banned_sectors','[]'),('paused','false'),('report_to','[]'),('final_date','"2026-12-18"') on conflict do nothing;

create table if not exists emails(id bigserial primary key, message_id text unique, from_addr text, subject text, body text, authorised boolean, verdict text, reply_sent boolean default false, received_at timestamptz default now());
create table if not exists runs(id bigserial primary key, kind text not null, started_at timestamptz default now(), finished_at timestamptz, ok boolean, summary text, error text, tokens_in int default 0, tokens_out int default 0, cost_usd numeric default 0, details jsonb);
create table if not exists equity_snapshots(id bigserial primary key, at timestamptz default now(), equity numeric, cash numeric, spy numeric);

-- dashboards read through the server only; lock tables from the public API
alter table sources enable row level security; alter table news enable row level security; alter table decisions enable row level security; alter table trades enable row level security;
alter table config enable row level security; alter table config_history enable row level security; alter table emails enable row level security; alter table runs enable row level security; alter table equity_snapshots enable row level security;
