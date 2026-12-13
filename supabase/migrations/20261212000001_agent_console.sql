-- WatchParty migration 2 of 2: Agent Console tables, usage counters, deploy budget (docs/06-agent-console.md §7, D16).
-- Requires migration 20261212000000 (profiles, is_admin). Apply by hand; agents cannot push supabase/**.

create table public.agent_jobs (
  id uuid primary key default gen_random_uuid(),
  agent_id text not null, task text not null,
  status text not null default 'queued' check (status in ('queued','running','paused','done','failed')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table public.agent_job_events (
  id bigint generated always as identity primary key,
  job_id uuid references public.agent_jobs(id) on delete cascade,
  kind text not null, message text, created_at timestamptz default now()
);
create table public.agent_proposals (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.agent_jobs(id), agent_id text not null,
  title text not null, rationale text, base_sha text not null, files jsonb not null, diff text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','stale','committed')),
  approved_by uuid references public.profiles(id), commit_sha text,
  created_at timestamptz default now()
);
alter table public.agent_jobs enable row level security;
alter table public.agent_job_events enable row level security;
alter table public.agent_proposals enable row level security;
create policy "admin read jobs"      on public.agent_jobs       for select to authenticated using ((select public.is_admin()));
create policy "admin read events"    on public.agent_job_events for select to authenticated using ((select public.is_admin()));
create policy "admin read proposals" on public.agent_proposals  for select to authenticated using ((select public.is_admin()));
-- No insert or update policies: only functions using the service-role key write these tables.

-- Audit log (§6): one row per chat start, job, proposal, approval and rejection.
create table public.agent_audit (
  id            bigint generated always as identity primary key,
  actor         uuid references public.profiles(id),
  action        text not null check (action in ('chat','job','proposal','approve','reject')),
  agent_id      text, model text, input_tokens int, output_tokens int,
  proposal_id   uuid references public.agent_proposals(id), commit_sha text,
  created_at    timestamptz not null default now()
);

-- Per-admin rate limits (§6): an atomic counter per user, kind and time window.
create table public.agent_usage (
  user_id       uuid not null references public.profiles(id) on delete cascade,
  kind          text not null check (kind in ('chat','job','approve')),
  window_start  timestamptz not null,          -- start of the hour (chat) or Eastern day (jobs, approvals)
  count         int not null default 0,
  primary key (user_id, kind, window_start)
);
create function public.bump_usage(p_user uuid, p_kind text, p_window timestamptz) returns int
language sql security definer set search_path = '' as $$
  insert into public.agent_usage (user_id, kind, window_start, count) values (p_user, p_kind, p_window, 1)
  on conflict (user_id, kind, window_start) do update set count = public.agent_usage.count + 1
  returning count;
$$;

-- Deploy budget (D3, D16): every production deploy, written by the deploy-succeeded event function.
create table public.deploy_log (
  deploy_id     text primary key,              -- Netlify deploy ID: a repeated event is not counted twice
  commit_ref    text,
  context       text not null,                 -- only 'production' rows are written
  created_at    timestamptz not null default now()
);
create table public.deploy_budget (
  month           date primary key,            -- first day of the month (Eastern time)
  credits_over_80 boolean not null default false,  -- set by an admin after the weekly dashboard check (D3 rule 4)
  set_by          uuid references public.profiles(id),
  updated_at      timestamptz not null default now()
);
create function public.deploys_this_month() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.deploy_log
   where context = 'production'
     and created_at >= (date_trunc('month', now() at time zone 'America/New_York') at time zone 'America/New_York');
$$;
create function public.admin_set_credits_over_80(p_over boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.deploy_budget (month, credits_over_80, set_by)
  values (date_trunc('month', now() at time zone 'America/New_York')::date, p_over, (select auth.uid()))
  on conflict (month) do update set credits_over_80 = excluded.credits_over_80,
                                    set_by = excluded.set_by, updated_at = now();
end $$;

alter table public.agent_audit   enable row level security;
alter table public.agent_usage   enable row level security;
alter table public.deploy_log    enable row level security;
alter table public.deploy_budget enable row level security;
create policy "admin read audit"  on public.agent_audit   for select to authenticated using ((select public.is_admin()));
create policy "admin read deploys" on public.deploy_log   for select to authenticated using ((select public.is_admin()));
create policy "admin read budget" on public.deploy_budget for select to authenticated using ((select public.is_admin()));
-- agent_usage has no policy: only the service role reads and writes it.
-- Counters and the deploy count are for the functions only (the console gets "deploys left" from them).
revoke execute on function public.bump_usage(uuid, text, timestamptz), public.deploys_this_month() from public, anon, authenticated;
revoke execute on function public.admin_set_credits_over_80(boolean) from public, anon;
grant  execute on function public.admin_set_credits_over_80(boolean) to authenticated;
