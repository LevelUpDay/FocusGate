-- 🛡 FocusGate bazasi: to'liq sxema (alohida Supabase loyihasi, LevelUpDay bilan aloqasi yo'q).
-- Yangi loyihada bir marta ishga tushiriladi. Cron manzili pastda: loyiha almashsa, o'sha URL'ni ham almashtiring.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Funksiyalar hammaga avtomatik ochilib qolmasin: kerakligiga pastda alohida ruxsat beriladi
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

-- ============ Profil va do'stlar ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 3 and 30),
  photo text,
  friend_code text not null unique,
  created_at timestamptz not null default now()
);
create unique index profiles_name_lower_uniq on public.profiles (lower(name));

create table public.friendships (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id), check (user_id <> friend_id)
);
create index friendships_friend on public.friendships (friend_id);

create table public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.profiles(id) on delete cascade,
  to_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (from_id <> to_id)
);
create unique index friend_requests_pending_uniq on public.friend_requests (from_id, to_id) where status = 'pending';
create index friend_requests_to on public.friend_requests (to_id, status);

-- ============ FocusGate ============
create table public.fg_config (
  user_id uuid primary key references auth.users(id) on delete cascade,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table public.fg_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text, label text, kind text, parent_id uuid, link_src text, ip_hash text,
  token_hash text not null unique, agent_version text,
  created_at timestamptz not null default now(), last_seen timestamptz,
  apps jsonb, apps_at timestamptz, incognito boolean, offline_alert_at timestamptz,
  ads jsonb -- to'silgan reklamalar: {d: kun, n: bugun, t: jami, s: holat}
);
create index fg_devices_user on public.fg_devices (user_id);
create table public.fg_pair ( -- faqat server (siyosat yo'q)
  code text primary key, device_name text, user_id uuid references auth.users(id) on delete cascade,
  token text, ip text, created_at timestamptz not null default now()
);
create index fg_pair_created on public.fg_pair (created_at);
create index fg_pair_ip on public.fg_pair (ip, created_at);
create index fg_pair_user on public.fg_pair (user_id);
create table public.fg_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null references public.fg_devices(id) on delete cascade,
  day date not null, app text not null, label text,
  seconds int not null default 0, hours int[] not null default '{}',
  opens int not null default 0, open_hours int[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (user_id, device_id, day, app)
);
create index fg_usage_device on public.fg_usage (device_id);
create index fg_usage_day on public.fg_usage (day);
create table public.fg_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid references public.fg_devices(id) on delete cascade,
  kind text not null, app text not null, label text, reason text,
  at timestamptz not null default now(), notified boolean not null default false
);
create index fg_events_user_at on public.fg_events (user_id, at desc);
create index fg_events_device on public.fg_events (device_id);
create table public.fg_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  planned_min int not null check (planned_min between 1 and 600),
  ended_at timestamptz, joined_from uuid
);
create index fg_sessions_user on public.fg_sessions (user_id, started_at desc);
create table public.fg_calendar ( -- 📅 kalendar: havola faqat serverda qoladi (url ustuni saytga ham berilmaydi)
  user_id uuid primary key references auth.users(id) on delete cascade,
  url text not null, tz text not null default 'UTC', enabled boolean not null default true,
  filter text not null default '' check (char_length(filter) <= 200),
  events jsonb not null default '[]'::jsonb, err text, fetched_at timestamptz not null default now()
);
create table public.fg_live ( -- 📡 "yangi ma'lumot keldi" signali (Realtime)
  user_id uuid primary key references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
create table public.fg_challenges (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  members uuid[] not null, accepted uuid[] not null default '{}',
  kind text not null check (kind in ('duel', 'group')), metric text not null check (metric in ('focus', 'screen')),
  mode text, goal_min int, title text check (char_length(title) <= 120),
  start_at timestamptz not null default now(), end_at timestamptz not null, created_at timestamptz not null default now()
);
create index fg_challenges_owner on public.fg_challenges (owner);
create index fg_challenges_members on public.fg_challenges using gin (members);
create table public.fg_lock ( -- 🔒 parol (bcrypt); faqat RPC orqali
  user_id uuid primary key references auth.users(id) on delete cascade,
  pass_hash text not null default '', ttl_days int not null default 30, fails int not null default 0,
  locked_until timestamptz, updated_at timestamptz not null default now()
);
create table public.fg_trusted (
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null, label text,
  created_at timestamptz not null default now(), last_seen timestamptz not null default now(),
  revoked boolean not null default false, primary key (user_id, token_hash)
);
create table public.fg_lock_requests ( -- 🤝 do'st qulfi
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  friend_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('loosen', 'strict_off', 'rule_off', 'rule_delete', 'unpair', 'schedule_edit', 'other')),
  payload jsonb not null default '{}'::jsonb, note text check (char_length(note) <= 200),
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'used')),
  created_at timestamptz not null default now(), decided_at timestamptz
);
create index fg_lock_req_friend on public.fg_lock_requests (friend_id, status, created_at desc);
create index fg_lock_req_user on public.fg_lock_requests (user_id, created_at desc);

-- ============ Telegram ============
create table public.telegram_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  chat_id bigint not null unique, username text, enabled boolean not null default true,
  prefs jsonb not null default '{}'::jsonb, lang text,
  linked_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.telegram_link_codes (
  code text primary key, user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.telegram_state (k text primary key, v text, updated_at timestamptz not null default now());

-- ============ RLS va huquqlar ============
do $$ declare t text; begin
  foreach t in array array['profiles','friendships','friend_requests','fg_config','fg_devices','fg_pair','fg_usage','fg_events','fg_sessions','fg_live','fg_calendar',
    'fg_challenges','fg_lock','fg_trusted','fg_lock_requests','telegram_links','telegram_link_codes','telegram_state'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
grant select on public.profiles, public.fg_devices, public.fg_usage, public.fg_events, public.fg_live, public.fg_trusted, public.telegram_links to authenticated;
grant select, insert, update on public.fg_config to authenticated;
grant delete on public.fg_devices to authenticated;
grant select, insert on public.fg_sessions, public.fg_challenges, public.fg_lock_requests to authenticated;
grant update (ended_at) on public.fg_sessions to authenticated;
grant update (status, decided_at) on public.fg_lock_requests to authenticated;
grant update (enabled, prefs, lang) on public.telegram_links to authenticated;
grant select (user_id, enabled, filter, events, err, fetched_at), update (enabled, filter) on public.fg_calendar to authenticated;

create policy own_sel on public.fg_calendar for select to authenticated using (user_id = (select auth.uid()));
create policy own_upd on public.fg_calendar for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_sel on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy own_sel on public.fg_config for select to authenticated using (user_id = (select auth.uid()));
create policy own_ins on public.fg_config for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_upd on public.fg_config for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_sel on public.fg_devices for select to authenticated using (user_id = (select auth.uid()));
create policy own_del on public.fg_devices for delete to authenticated using (user_id = (select auth.uid()));
create policy own_sel on public.fg_usage for select to authenticated using (user_id = (select auth.uid()));
create policy own_sel on public.fg_events for select to authenticated using (user_id = (select auth.uid()));
create policy own_sel on public.fg_live for select to authenticated using (user_id = (select auth.uid()));
create policy own_sel on public.fg_trusted for select to authenticated using (user_id = (select auth.uid()));
create policy own_sel on public.fg_sessions for select to authenticated using (user_id = (select auth.uid()));
create policy own_ins on public.fg_sessions for insert to authenticated with check (user_id = (select auth.uid()) and ended_at is null and started_at between now() - interval '2 minutes' and now() + interval '2 minutes');
create policy own_upd on public.fg_sessions for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy member_sel on public.fg_challenges for select to authenticated using ((select auth.uid()) = any (members));
create policy owner_ins on public.fg_challenges for insert to authenticated with check (owner = (select auth.uid()) and (select auth.uid()) = any (members)
  and array_length(members, 1) between 2 and 20 and accepted <@ array[(select auth.uid())] and end_at <= now() + interval '31 days');
create policy party_sel on public.fg_lock_requests for select to authenticated using (user_id = (select auth.uid()) or friend_id = (select auth.uid()));
create policy own_ins on public.fg_lock_requests for insert to authenticated with check (user_id = (select auth.uid()) and status = 'pending');
create policy friend_upd on public.fg_lock_requests for update to authenticated using (friend_id = (select auth.uid()) and status = 'pending')
  with check (friend_id = (select auth.uid()) and status in ('approved', 'denied'));
create policy own_sel on public.telegram_links for select to authenticated using (user_id = (select auth.uid()));
create policy own_upd on public.telegram_links for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ============ Ichki funksiyalar ============
create function public._are_friends(a uuid, b uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships where user_id = a and friend_id = b) $$;
create function public._fg_th(p text) returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(coalesce(p, ''), 'sha256'), 'hex') $$;
create function public._fg_hdr() returns text language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.headers', true), '')::json->>'x-fg-dev', '') $$;
create function public._fg_dev_ok(p_uid uuid, p_token text) returns boolean language sql stable security definer set search_path = 'public' as $$
  select not exists (select 1 from fg_lock l where l.user_id = p_uid and l.pass_hash <> '')
    or exists (select 1 from fg_trusted t join fg_lock l on l.user_id = t.user_id
      where t.user_id = p_uid and coalesce(p_token, '') <> '' and t.token_hash = _fg_th(p_token) and not t.revoked and t.last_seen > now() - make_interval(days => l.ttl_days)) $$;

-- Parol qo'yilgan bo'lsa, ishonchsiz qurilmadan sozlama va qurilmalarni o'zgartirib bo'lmaydi
create function public._fg_guard() returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  if auth.uid() is not null and not _fg_dev_ok(auth.uid(), _fg_hdr()) then
    raise exception 'fg_locked' using errcode = '42501', hint = 'FocusGate password required on this device';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger fg_config_guard before insert or update on public.fg_config for each row execute function public._fg_guard();
create trigger fg_devices_guard before update or delete on public.fg_devices for each row execute function public._fg_guard();

create function public._fg_live_touch() returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  insert into fg_live as l (user_id, at) values (new.user_id, now())
  on conflict (user_id) do update set at = excluded.at where l.at < now() - interval '5 seconds';
  return null;
end $$;
create trigger fg_live_touch after insert or update on public.fg_devices for each row execute function public._fg_live_touch();

create function public._fg_sessions_guard() returns trigger language plpgsql set search_path = 'public' as $$
begin
  if auth.uid() is not null then
    if old.ended_at is not null then raise exception 'fg_sessions: already ended'; end if;
    if new.ended_at is not null and (new.ended_at < old.started_at or new.ended_at > now() + interval '1 minute') then raise exception 'fg_sessions: bad ended_at'; end if;
  end if;
  return new;
end $$;
create trigger fg_sessions_guard before update on public.fg_sessions for each row execute function public._fg_sessions_guard();

-- Musobaqaga faqat do'stlar qo'shiladi
create function public._fg_challenge_guard() returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  if auth.uid() is not null and exists (select 1 from unnest(new.members) m where m <> auth.uid() and not _are_friends(auth.uid(), m)) then
    raise exception 'fg_challenges: friends only' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger fg_challenge_guard before insert on public.fg_challenges for each row execute function public._fg_challenge_guard();

-- Qulf so'rovi: faqat do'stga, soatiga 10 tagacha
create function public._fg_lock_request_guard() returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  if auth.uid() is not null then
    if not _are_friends(auth.uid(), new.friend_id) then raise exception 'fg_lock_requests: friends only' using errcode = '42501'; end if;
    if (select count(*) from fg_lock_requests where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 10 then raise exception 'fg_lock_requests: too many'; end if;
  end if;
  return new;
end $$;
create trigger fg_lock_request_guard before insert on public.fg_lock_requests for each row execute function public._fg_lock_request_guard();

create function public._gen_friend_code() returns text language plpgsql volatile set search_path = 'public' as $$
declare chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text;
begin
  loop
    select string_agg(substr(chars, floor(random() * length(chars))::int + 1, 1), '') into c from generate_series(1, 6);
    exit when not exists (select 1 from profiles where friend_code = c);
  end loop;
  return c;
end $$;

-- Yangi foydalanuvchi → profil (nik band bo'lsa, oxiriga raqam qo'shiladi)
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = 'public' as $$
declare base text; nm text; i int := 0;
begin
  base := btrim(left(btrim(regexp_replace(regexp_replace(coalesce(nullif(btrim(new.raw_user_meta_data->>'name'), ''), new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1), 'user'), '[[:cntrl:]<>]', '', 'g'), '\s+', ' ', 'g')), 16));
  if char_length(base) < 3 then base := 'user'; end if;
  nm := base;
  while exists (select 1 from profiles where lower(name) = lower(nm)) loop
    i := i + 1; nm := base || '_' || (100 + floor(random() * (9900 * i)))::int;
  end loop;
  insert into profiles (id, name, photo, friend_code) values (new.id, nm, left(new.raw_user_meta_data->>'avatar_url', 500), _gen_friend_code()) on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ============ RPC: akkaunt va do'stlar ============
create function public.is_username_available(p_name text) returns boolean language sql stable security definer set search_path = 'public' as $$
  select char_length(btrim(coalesce(p_name, ''))) between 3 and 16 and not exists (select 1 from profiles where lower(name) = lower(btrim(p_name)) and id is distinct from auth.uid()) $$;

create function public.get_my_friends_data() returns jsonb language sql stable security definer set search_path = 'public' as $$
  select jsonb_build_object(
    'friend_code', (select friend_code from profiles where id = auth.uid()),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'photo', p.photo) order by f.created_at desc) from friendships f join profiles p on p.id = f.friend_id where f.user_id = auth.uid()), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'photo', p.photo, 'request_id', r.id) order by r.created_at desc) from friend_requests r join profiles p on p.id = r.from_id where r.to_id = auth.uid() and r.status = 'pending' and r.created_at > now() - interval '30 days'), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'photo', p.photo, 'request_id', r.id) order by r.created_at desc) from friend_requests r join profiles p on p.id = r.to_id where r.from_id = auth.uid() and r.status = 'pending' and r.created_at > now() - interval '30 days'), '[]'::jsonb)) $$;

create function public.search_users(p_query text) returns jsonb language sql stable security definer set search_path = 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'photo', x.photo)), '[]'::jsonb) from (
    select p.id, p.name, p.photo from profiles p
    where auth.uid() is not null and p.id <> auth.uid() and char_length(btrim(coalesce(p_query, ''))) >= 2
      and (p.friend_code = upper(btrim(p_query)) or strpos(lower(p.name), lower(btrim(p_query))) > 0)
    order by (p.friend_code = upper(btrim(p_query))) desc, (lower(p.name) = lower(btrim(p_query))) desc, p.name limit 8) x $$;

create function public.send_friend_request(target_id uuid) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare me uuid := auth.uid(); rev uuid;
begin
  if me is null or target_id is null or target_id = me or not exists (select 1 from profiles where id = target_id) then return jsonb_build_object('ok', false, 'error', 'invalid user'); end if;
  if _are_friends(me, target_id) then return jsonb_build_object('ok', false, 'error', 'already friends'); end if;
  update friend_requests set status = 'expired', responded_at = now() where from_id in (me, target_id) and status = 'pending' and created_at <= now() - interval '30 days';
  select id into rev from friend_requests where from_id = target_id and to_id = me and status = 'pending';
  if rev is not null then
    update friend_requests set status = 'accepted', responded_at = now() where id = rev;
    insert into friendships (user_id, friend_id) values (me, target_id), (target_id, me) on conflict do nothing;
    return jsonb_build_object('ok', true, 'auto_accepted', true);
  end if;
  if exists (select 1 from friend_requests where from_id = me and to_id = target_id and status = 'declined' and responded_at > now() - interval '3 days') then return jsonb_build_object('ok', false, 'error', 'declined_recently'); end if;
  if (select count(*) from friend_requests where from_id = me and status = 'pending') >= 30 then return jsonb_build_object('ok', false, 'error', 'too many pending requests'); end if;
  insert into friend_requests (from_id, to_id) values (me, target_id) on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;

create function public.friend_respond(p_request_id uuid, p_accept boolean) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare r friend_requests;
begin
  update friend_requests set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now() where id = p_request_id and to_id = auth.uid() and status = 'pending' returning * into r;
  if r.id is null then return jsonb_build_object('ok', false, 'error', 'request not found'); end if;
  if p_accept then insert into friendships (user_id, friend_id) values (r.from_id, r.to_id), (r.to_id, r.from_id) on conflict do nothing; end if;
  return jsonb_build_object('ok', true);
end $$;

create function public.remove_friend(p_id uuid) returns void language sql security definer set search_path = 'public' as $$
  delete from friendships where (user_id = auth.uid() and friend_id = p_id) or (user_id = p_id and friend_id = auth.uid()) $$;

create function public.tg_link_code() returns text language plpgsql security definer set search_path = 'public' as $$
declare c text := replace(gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  insert into telegram_link_codes (code, user_id) values (c, auth.uid()) on conflict (user_id) do update set code = excluded.code, created_at = now();
  return c;
end $$;

-- ============ RPC: qurilmalar ============
create function public.fg_link_device(p_dev uuid, p_parent uuid) returns void language plpgsql security definer set search_path = 'public' as $$
begin
  if not exists (select 1 from fg_devices where id = p_dev and user_id = auth.uid() and kind = 'ext') then raise exception 'not_found'; end if;
  if p_parent is not null and not exists (select 1 from fg_devices where id = p_parent and user_id = auth.uid() and kind = 'pc') then raise exception 'bad_parent'; end if;
  update fg_devices set parent_id = p_parent, link_src = case when p_parent is null then 'none' else 'manual' end where id = p_dev;
end $$;
create function public.fg_rename_device(p_dev uuid, p_label text) returns text language plpgsql security definer set search_path = 'public' as $$
declare v text := nullif(left(btrim(regexp_replace(coalesce(p_label, ''), '[[:cntrl:]<>]', '', 'g')), 40), '');
begin
  update fg_devices set label = v where id = p_dev and user_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
  return v;
end $$;

-- ============ RPC: 🔒 parol ============
create function public.fg_lock_status(p_token text) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare l fg_lock; ok boolean;
begin
  select * into l from fg_lock where user_id = auth.uid();
  if l.user_id is null or l.pass_hash = '' then return jsonb_build_object('set', false, 'ok', true); end if;
  ok := _fg_dev_ok(auth.uid(), p_token);
  if ok then update fg_trusted set last_seen = now() where user_id = auth.uid() and token_hash = _fg_th(p_token); end if;
  return jsonb_build_object('set', true, 'ok', ok, 'ttl', l.ttl_days, 'locked_until', l.locked_until);
end $$;
create function public._fg_trust(p_token text, p_label text) returns void language sql security definer set search_path = 'public' as $$
  insert into fg_trusted (user_id, token_hash, label) values (auth.uid(), _fg_th(p_token), left(p_label, 80))
    on conflict (user_id, token_hash) do update set revoked = false, last_seen = now(), label = excluded.label $$;
-- 5 marta xato → 15 daqiqa kutish. Parol kiritiladigan hamma joy (ochish va almashtirish) shu tekshiruvdan o'tadi
create function public._fg_lock_try(p_pass text) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare l fg_lock;
begin
  select * into l from fg_lock where user_id = auth.uid() for update;
  if l.user_id is null or l.pass_hash = '' then return jsonb_build_object('ok', true); end if;
  if l.locked_until > now() then return jsonb_build_object('ok', false, 'error', 'wait', 'until', l.locked_until); end if;
  if extensions.crypt(coalesce(p_pass, ''), l.pass_hash) <> l.pass_hash then
    update fg_lock set fails = case when l.fails >= 4 then 0 else l.fails + 1 end, locked_until = case when l.fails >= 4 then now() + interval '15 minutes' end where user_id = auth.uid();
    return jsonb_build_object('ok', false, 'error', 'bad', 'left', greatest(0, 4 - l.fails));
  end if;
  update fg_lock set fails = 0, locked_until = null where user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;
create function public.fg_lock_unlock(p_pass text, p_token text, p_label text) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare r jsonb;
begin
  if coalesce(length(p_token), 0) < 16 then return jsonb_build_object('ok', false, 'error', 'token'); end if;
  r := _fg_lock_try(p_pass);
  if (r->>'ok')::boolean and exists (select 1 from fg_lock where user_id = auth.uid() and pass_hash <> '') then perform _fg_trust(p_token, p_label); end if;
  return r;
end $$;
create function public._fg_lock_write(p_new text, p_token text, p_label text) returns jsonb language plpgsql security definer set search_path = 'public' as $$
begin
  if coalesce(p_new, '') <> '' and length(p_new) < 4 then return jsonb_build_object('ok', false, 'error', 'short'); end if;
  insert into fg_lock as l (user_id, pass_hash) values (auth.uid(), case when coalesce(p_new, '') = '' then '' else extensions.crypt(p_new, extensions.gen_salt('bf')) end)
    on conflict (user_id) do update set pass_hash = excluded.pass_hash, fails = 0, locked_until = null, updated_at = now();
  update fg_trusted set revoked = true where user_id = auth.uid();
  if coalesce(p_new, '') <> '' and coalesce(length(p_token), 0) >= 16 then perform _fg_trust(p_token, p_label); end if;
  return jsonb_build_object('ok', true);
end $$;
create function public.fg_lock_set(p_old text, p_new text, p_token text, p_label text, p_ttl int) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare r jsonb;
begin
  r := _fg_lock_try(p_old); if not (r->>'ok')::boolean then return r; end if;
  r := _fg_lock_write(p_new, p_token, p_label); if not (r->>'ok')::boolean then return r; end if;
  update fg_lock set ttl_days = greatest(1, least(365, coalesce(p_ttl, 30))) where user_id = auth.uid();
  return r;
end $$;
create function public.fg_lock_reset(p_new text, p_token text, p_label text) returns jsonb language plpgsql security definer set search_path = 'public' as $$
begin
  -- faqat email kodi/havolasi bilan so'nggi 15 daqiqada kirilgan sessiya
  if not exists (select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) a where a->>'method' in ('otp', 'magiclink', 'recovery') and (a->>'timestamp')::bigint > extract(epoch from now()) - 900) then
    return jsonb_build_object('ok', false, 'error', 'reauth');
  end if;
  return _fg_lock_write(p_new, p_token, p_label);
end $$;
create function public.fg_lock_ttl(p_token text, p_ttl int) returns jsonb language plpgsql security definer set search_path = 'public' as $$
begin
  if not _fg_dev_ok(auth.uid(), p_token) then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
  update fg_lock set ttl_days = greatest(1, least(365, coalesce(p_ttl, 30))) where user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;
create function public.fg_trusted_revoke(p_token text, p_hash text) returns jsonb language plpgsql security definer set search_path = 'public' as $$
begin
  if not _fg_dev_ok(auth.uid(), p_token) then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
  update fg_trusted set revoked = true where user_id = auth.uid() and (token_hash = p_hash or (p_hash = '*' and token_hash <> _fg_th(p_token)));
  return jsonb_build_object('ok', true);
end $$;

-- ============ RPC: 🏆 reyting ============
-- Saytlar: bir kunda qurilmalar bo'yicha eng kattasi, dasturlar: yig'indi. "site:youtube#shorts" kabi bo'limlar umumiy vaqtga qo'shilmaydi.
create function public.fg_world_stats(p_days int default 7) returns jsonb language sql stable security definer set search_path = 'public' as $$
with u as (
  select user_id, day, app, max(label) label, case when app like 'site:%' then max(seconds) else sum(seconds) end s from fg_usage
  where day > current_date - greatest(1, least(coalesce(p_days, 7), 90)) and day <= current_date + 1 and position('#' in app) = 0 group by user_id, day, app),
ud as (select user_id, day, sum(s) s from u group by user_id, day), uu as (select user_id, avg(s) s from ud group by user_id),
me as (select s from uu where user_id = auth.uid()),
apps as (select app, max(label) label, count(distinct user_id) users, avg(s) s from u group by app having count(distinct user_id) >= 3 order by 3 desc, 4 desc limit 12)
select jsonb_build_object('users', (select count(*) from uu), 'avg_min', round(coalesce((select avg(s) from uu), 0) / 60.0), 'my_min', (select round(s / 60.0) from me),
  'better_than_pct', (select case when count(*) > 1 and (select s from me) is not null then round(100.0 * count(*) filter (where s > (select s from me)) / (count(*) - 1)) end from uu),
  'apps', coalesce((select jsonb_agg(jsonb_build_object('app', app, 'label', label, 'users', users, 'avg_min', round(s / 60.0))) from apps), '[]'::jsonb)) $$;

create function public.fg_friends_board(p_days int default 7) returns jsonb language sql stable security definer set search_path = 'public' as $$
with d as (select greatest(1, least(coalesce(p_days, 7), 365)) n),
ids as (select auth.uid() id where auth.uid() is not null union select friend_id from friendships where user_id = auth.uid()),
shared as (select i.id, i.id = auth.uid() or coalesce(c.config->>'shareScreen', 'true') <> 'false' scr_ok from ids i left join fg_config c on c.user_id = i.id
  where i.id = auth.uid() or coalesce(c.config->>'share', 'true') <> 'false'),
u as (select user_id, day, app, case when app like 'site:%' then max(seconds) else sum(seconds) end s from fg_usage
  where user_id in (select id from shared) and day > current_date - (select n from d) and position('#' in app) = 0 group by user_id, day, app),
ud as (select user_id, day, sum(s) s from u group by user_id, day), scr as (select user_id, avg(s) s, count(*) days from ud group by user_id),
foc as (select user_id, sum(least(planned_min, greatest(0, extract(epoch from (coalesce(ended_at, least(now(), started_at + make_interval(mins => planned_min))) - started_at)) / 60)))::int m, count(*) n
  from fg_sessions where user_id in (select id from shared) and started_at > now() - make_interval(days => (select n from d)) group by user_id),
blk as (select user_id, count(*) n from fg_events where user_id in (select id from shared) and kind <> 'warn' and at > now() - make_interval(days => (select n from d)) group by user_id)
select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'photo', p.photo, 'me', p.id = auth.uid(),
  'screen_min', case when s.scr_ok then round(coalesce(scr.s, 0) / 60.0) end, 'days', case when s.scr_ok then coalesce(scr.days, 0) else 0 end,
  'focus_min', coalesce(foc.m, 0), 'sessions', coalesce(foc.n, 0), 'blocks', coalesce(blk.n, 0), 'has_fg', exists (select 1 from fg_devices dv where dv.user_id = p.id)) order by coalesce(foc.m, 0) desc), '[]'::jsonb)
from shared s join profiles p on p.id = s.id left join scr on scr.user_id = s.id left join foc on foc.user_id = s.id left join blk on blk.user_id = s.id $$;

create function public.fg_friends_focus() returns jsonb language sql stable security definer set search_path = 'public' as $$
select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'photo', p.photo, 'session', s.id, 'planned', s.planned_min, 'ends_at', s.started_at + make_interval(mins => s.planned_min),
  'together', (select count(*) from fg_sessions j where j.joined_from = s.id and j.ended_at is null)) order by s.started_at), '[]'::jsonb)
from fg_sessions s join profiles p on p.id = s.user_id
where s.ended_at is null and s.started_at + make_interval(mins => s.planned_min) > now() and s.user_id in (select friend_id from friendships where user_id = auth.uid())
  and coalesce((select c.config->>'share' from fg_config c where c.user_id = s.user_id), 'true') <> 'false' $$;

create function public.fg_challenge_join(p_id uuid) returns void language sql security definer set search_path = 'public' as $$
  update fg_challenges set accepted = array(select distinct unnest(accepted || auth.uid())) where id = p_id and auth.uid() = any (members) and end_at > now() $$;
create function public.fg_challenge_leave(p_id uuid) returns void language plpgsql security definer set search_path = 'public' as $$
begin
  update fg_challenges set members = array_remove(members, auth.uid()), accepted = array_remove(accepted, auth.uid()) where id = p_id and auth.uid() = any (members) and owner <> auth.uid();
  if not found and not exists (select 1 from fg_challenges where id = p_id and owner = auth.uid()) then return; end if;
  update fg_challenges set end_at = now() - interval '8 days' where id = p_id and (owner = auth.uid() or coalesce(array_length(members, 1), 0) < 2);
end $$;
create function public.fg_challenge_stats(p_id uuid) returns jsonb language sql stable security definer set search_path = 'public' as $$
with c as (select * from fg_challenges where id = p_id and auth.uid() = any (members)), m as (select unnest(members) uid from c),
u as (select f.user_id, f.day, f.app, case when f.app like 'site:%' then max(f.seconds) else sum(f.seconds) end s from fg_usage f, c
  where f.user_id in (select uid from m) and f.day between c.start_at::date and least(c.end_at, now())::date and position('#' in f.app) = 0 group by f.user_id, f.day, f.app),
ud as (select user_id, day, sum(s) s from u group by user_id, day), scr as (select user_id, avg(s) s, max(s) mx, count(*) days from ud group by user_id),
foc as (select x.user_id, sum(least(x.planned_min, greatest(0, extract(epoch from (coalesce(x.ended_at, least(now(), x.started_at + make_interval(mins => x.planned_min))) - x.started_at)) / 60)))::int mins
  from fg_sessions x, c where x.user_id in (select uid from m) and x.started_at >= c.start_at and x.started_at < c.end_at group by x.user_id)
select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'photo', p.photo, 'me', p.id = auth.uid(), 'accepted', exists (select 1 from c where p.id = any (c.accepted)),
  'screen_min', round(coalesce(scr.s, 0) / 60.0), 'max_min', round(coalesce(scr.mx, 0) / 60.0), 'days', coalesce(scr.days, 0), 'focus_min', coalesce(foc.mins, 0))), '[]'::jsonb)
from m join profiles p on p.id = m.uid left join scr on scr.user_id = m.uid left join foc on foc.user_id = m.uid $$;

-- 📊 Oylik / yillik hisobot: kunlar, ilovalar va fokus (saytlar — qurilmalar bo'yicha eng kattasi, dasturlar — yig'indi)
create function public.fg_report(p_from date, p_to date) returns jsonb language sql stable security definer set search_path = 'public' as $$
  with d as (select u.day, u.app, max(u.label) label, case when u.app like 'site:%' then max(u.seconds) else sum(u.seconds) end s from fg_usage u
    where u.user_id = auth.uid() and u.day between p_from and p_to and p_to - p_from <= 370 and position('#' in u.app) = 0 group by u.day, u.app),
  dd as (select day, sum(s)::bigint s from d group by day),
  aa as (select app, max(label) label, sum(s)::bigint s from d group by app order by 3 desc limit 60),
  ff as (select started_at::date as day, sum(least(planned_min, greatest(0, extract(epoch from (coalesce(ended_at, least(now(), started_at + make_interval(mins => planned_min))) - started_at)) / 60)))::int m
    from fg_sessions where user_id = auth.uid() and started_at::date between p_from and p_to and p_to - p_from <= 370 group by 1)
  select jsonb_build_object('days', coalesce((select jsonb_agg(jsonb_build_array(day, s) order by day) from dd), '[]'::jsonb),
    'apps', coalesce((select jsonb_agg(jsonb_build_array(app, label, s) order by s desc) from aa), '[]'::jsonb),
    'focus', coalesce((select jsonb_agg(jsonb_build_array(day, m) order by day) from ff), '[]'::jsonb),
    'first', (select min(day) from fg_usage where user_id = auth.uid())) $$;
-- 🕒 Server vaqti (ms): kompyuter soati noto'g'ri bo'lsa ham fokus va pauza to'g'ri tugasin
create function public.fg_now() returns bigint language sql stable set search_path = '' as $$ select (extract(epoch from now()) * 1000)::bigint $$;

-- ============ Server ishlari ============
create function public.fg_weekly_summary(p_today date) returns table (user_id uuid, this_sec bigint, prev_sec bigint, top jsonb) language sql stable security definer set search_path = 'public' as $$
  with d as (select u.user_id, u.day, u.app, max(u.label) label, case when u.app like 'site:%' then max(u.seconds) else sum(u.seconds) end s from fg_usage u
    where u.day > p_today - 14 and u.day <= p_today and position('#' in u.app) = 0 group by u.user_id, u.day, u.app),
  w as (select d.user_id, sum(case when day > p_today - 7 then s else 0 end)::bigint this_sec, sum(case when day <= p_today - 7 then s else 0 end)::bigint prev_sec from d group by d.user_id),
  t as (select x.user_id, jsonb_agg(jsonb_build_object('app', app, 'label', label, 's', s) order by s desc) top from (
    select d.user_id, app, max(label) label, sum(s) s, row_number() over (partition by d.user_id order by sum(s) desc) rn from d where day > p_today - 7 group by d.user_id, app) x where rn <= 3 group by x.user_id)
  select w.user_id, w.this_sec, w.prev_sec, coalesce(t.top, '[]'::jsonb) from w left join t on t.user_id = w.user_id where w.this_sec > 0 $$;

create function public.fg_retention_run() returns void language plpgsql security definer set search_path = 'public' as $$
begin
  with c as (select user_id, greatest(30, least(365, (config->>'keepDays')::int)) d from fg_config where config->>'keepDays' ~ '^[0-9]{1,5}$')
  delete from fg_usage u using c where u.user_id = c.user_id and u.day < current_date - c.d;
  with c as (select user_id, greatest(30, least(365, (config->>'keepDays')::int)) d from fg_config where config->>'keepDays' ~ '^[0-9]{1,5}$')
  delete from fg_events e using c where e.user_id = c.user_id and e.at < now() - make_interval(days => c.d);
  delete from fg_pair where created_at < now() - interval '1 day';
  delete from telegram_link_codes where created_at < now() - interval '1 day';
end $$;

-- Cron so'rovlarini tekshirish: sir Vault'da, tashqariga chiqmaydi
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'fg_cron_secret');
create function public.cron_ok(p_secret text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_secret, '') <> '' and exists (select 1 from vault.decrypted_secrets where name = 'fg_cron_secret' and decrypted_secret = p_secret) $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_username_available(text) to anon, authenticated;
grant execute on function public.get_my_friends_data(), public.search_users(text), public.send_friend_request(uuid), public.friend_respond(uuid, boolean), public.remove_friend(uuid), public.tg_link_code(),
  public.fg_link_device(uuid, uuid), public.fg_rename_device(uuid, text), public.fg_lock_status(text), public.fg_lock_unlock(text, text, text), public.fg_lock_set(text, text, text, text, int),
  public.fg_lock_reset(text, text, text), public.fg_lock_ttl(text, int), public.fg_trusted_revoke(text, text), public.fg_world_stats(int), public.fg_friends_board(int), public.fg_friends_focus(),
  public.fg_challenge_join(uuid), public.fg_challenge_leave(uuid), public.fg_challenge_stats(uuid), public.fg_report(date, date), public.fg_now() to authenticated;
grant execute on function public.fg_weekly_summary(date), public.cron_ok(text) to service_role;

alter publication supabase_realtime add table public.fg_live, public.fg_lock_requests;

create function public._cron_call(p_action text) returns void language sql security definer set search_path = '' as $$
  select net.http_post(url := 'https://fhfffabubxoqfwerawom.supabase.co/functions/v1/focusgate',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'fg_cron_secret')),
    body := jsonb_build_object('action', p_action), timeout_milliseconds := 30000) $$;
revoke execute on function public._cron_call(text) from public, anon, authenticated;
select cron.schedule('fg-offline-check', '*/10 * * * *', $$select public._cron_call('offline_check')$$);
select cron.schedule('fg-weekly-report', '5 15 * * 0', $$select public._cron_call('weekly_report')$$);
select cron.schedule('fg-retention', '17 3 * * *', $$select public.fg_retention_run()$$);

-- ============ Admin panel (admin.html) ============
-- Ro'yxatdagi emailning o'zi yetarli emas: ro'yxatdan o'tishda email tasdiqlanmaydi, begona odam ham shu email bilan akkaunt ochishi mumkin.
-- Shuning uchun ruxsat aniq akkauntga (user_id) bog'lanadi; yangisini mavjud admin tasdiqlaydi. Emaillar repoda yozilmaydi, faqat bazada.
create table public.fg_admins (
  email text primary key check (email = lower(email)),
  user_id uuid unique references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null, approved_at timestamptz
);
alter table public.fg_admins enable row level security;
revoke all on public.fg_admins from anon, authenticated;

create function public._fg_admin() returns boolean language sql stable security definer set search_path = 'public' as $$
  select exists (select 1 from fg_admins a join auth.users u on u.id = a.user_id where a.user_id = auth.uid() and lower(u.email) = a.email) $$;

-- Google bilan kirilgan bo'lsa, email egasi tasdiqlangan: bo'sh o'rin o'zi bog'lanadi (parolli akkaunt uchun mavjud admin tasdiqlaydi).
create function public.fg_admin_me() returns text language plpgsql volatile security definer set search_path = 'public' as $$
begin
  if auth.uid() is null then return 'none'; end if;
  update fg_admins a set user_id = u.id, approved_at = now() from auth.users u
    where u.id = auth.uid() and a.user_id is null and lower(u.email) = a.email and coalesce(u.encrypted_password, '') = ''
      and exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google' and lower(i.identity_data->>'email') = a.email and i.identity_data->>'email_verified' = 'true')
      and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider <> 'google');
  return case when _fg_admin() then 'ok' when exists (select 1 from fg_admins a join auth.users u on lower(u.email) = a.email where u.id = auth.uid()) then 'pending' else 'none' end;
end $$;

create function public.fg_admin_stats(p_days int default 30) returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare n int := greatest(7, least(coalesce(p_days, 30), 90)); t date := (now() at time zone 'Asia/Tashkent')::date; r jsonb;
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  with u as (select user_id, day, app, max(label) label, case when app like 'site:%' then max(seconds) else sum(seconds) end s
      from fg_usage where day > t - 2 * n and day <= t and position('#' in app) = 0 group by user_id, day, app),
  ud as (select day, count(distinct user_id) act, sum(s) s from u group by day),
  nu as (select (created_at at time zone 'Asia/Tashkent')::date d, count(*) c from auth.users group by 1),
  fo as (select (started_at at time zone 'Asia/Tashkent')::date d, sum(least(planned_min, greatest(0, extract(epoch from coalesce(ended_at, least(now(), started_at + make_interval(mins => planned_min))) - started_at) / 60))) m
      from fg_sessions where started_at > now() - make_interval(days => 2 * n + 1) group by 1),
  bl as (select (at at time zone 'Asia/Tashkent')::date d, count(*) c from fg_events where kind <> 'warn' and at > now() - make_interval(days => 2 * n + 1) group by 1),
  days as (select g::date d, coalesce(ud.act, 0) act, coalesce(nu.c, 0) nu, round(coalesce(ud.s, 0) / 60.0) scr, round(coalesce(fo.m, 0)) foc, coalesce(bl.c, 0) blk
      from generate_series(t - 2 * n + 1, t, interval '1 day') g left join ud on ud.day = g::date left join nu on nu.d = g::date left join fo on fo.d = g::date left join bl on bl.d = g::date),
  per as (select user_id, day > t - n cur from u group by 1, 2)
  select jsonb_build_object(
    'today', t, 'days', n,
    'users', (select count(*) from auth.users),
    'online', (select count(*) from fg_devices where last_seen > now() - interval '3 minutes'),
    'online_users', (select count(distinct user_id) from fg_devices where last_seen > now() - interval '3 minutes'),
    'active', jsonb_build_object('cur', (select count(*) from per where cur), 'prev', (select count(*) from per where not cur)),
    'series', (select jsonb_agg(jsonb_build_array(d, act, nu, scr, foc, blk) order by d) from days where d > t - n),
    'prev', (select jsonb_build_array(sum(nu), sum(scr), sum(foc), sum(blk)) from days where d <= t - n),
    'hours', (select coalesce(jsonb_agg(m order by h), '[]') from (select h, round(sum(v) / 60.0) m from fg_usage x, unnest(x.hours) with ordinality as z(v, h) where x.day > t - n and position('#' in x.app) = 0 and h <= 24 group by h) q),
    'apps', (select coalesce(jsonb_agg(jsonb_build_array(app, label, users, m) order by m desc), '[]') from (select app, max(label) label, count(distinct user_id) users, round(sum(s) / 60.0) m from u where day > t - n group by app order by 4 desc limit 12) q),
    'devices', (select coalesce(jsonb_agg(jsonb_build_array(k, v, c, onl) order by c desc), '[]') from (
        select case when agent_version like 'ext-%' or kind = 'ext' then 'ext' when agent_version like 'android-%' or kind = 'phone' then 'phone' when name ilike 'win%' then 'win' when name ilike 'mac%' then 'mac' when name ilike 'linux%' then 'linux' else 'pc' end k,
          regexp_replace(coalesce(agent_version, '?'), '^(ext|android)-', '') v, count(*) c, count(*) filter (where last_seen > now() - interval '3 minutes') onl from fg_devices group by 1, 2) q),
    'funnel', jsonb_build_array((select count(*) from auth.users), (select count(distinct user_id) from fg_devices),
        (select count(*) from fg_config where jsonb_typeof(config->'rules') = 'array' and jsonb_array_length(config->'rules') > 0),
        (select count(distinct user_id) from fg_usage where day > t - 7)),
    'features', jsonb_build_object('focus', (select count(distinct user_id) from fg_sessions), 'pomo', (select count(*) from fg_config where (config->'pomo'->>'work') is not null), 'calendar', (select count(*) from fg_calendar),
        'strict', (select count(*) from fg_config where config->>'strict' = 'true'), 'earn', (select count(*) from fg_config where config->'earn'->>'on' = 'true'), 'friends', (select count(distinct user_id) from friendships), 'telegram', (select count(*) from telegram_links))
  ) into r;
  return r;
end $$;

create function public.fg_admin_users(p_q text default '', p_sort text default 'new', p_off int default 0) returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare t date := (now() at time zone 'Asia/Tashkent')::date; q text := lower(btrim(coalesce(p_q, ''))); r jsonb;
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  with s as (select user_id, sum(x) sec from (select user_id, case when app like 'site:%' then max(seconds) else sum(seconds) end x from fg_usage where day > t - 7 and day <= t and position('#' in app) = 0 group by user_id, day, app) a group by user_id),
  d as (select user_id, count(*) n, max(last_seen) seen from fg_devices group by user_id),
  f as (select u.id, p.name, u.email, u.created_at, d.seen, coalesce(d.n, 0) dev, round(coalesce(s.sec, 0) / 60.0) m,
      case when jsonb_typeof(c.config->'rules') = 'array' then jsonb_array_length(c.config->'rules') else 0 end lim
    from auth.users u left join profiles p on p.id = u.id left join d on d.user_id = u.id left join s on s.user_id = u.id left join fg_config c on c.user_id = u.id
    where q = '' or strpos(lower(coalesce(u.email, '')), q) > 0 or strpos(lower(coalesce(p.name, '')), q) > 0),
  o as (select *, row_number() over (order by case when p_sort = 'time' then m end desc nulls last, case when p_sort = 'seen' then seen end desc nulls last, created_at desc) rn from f)
  select jsonb_build_object('total', (select count(*) from f), 'rows', coalesce(jsonb_agg(jsonb_build_object('name', name, 'email', email, 'created', created_at, 'seen', seen, 'dev', dev, 'min', m, 'lim', lim) order by rn), '[]')) into r
    from o where rn > greatest(0, coalesce(p_off, 0)) and rn <= greatest(0, coalesce(p_off, 0)) + 25;
  return r;
end $$;

create function public.fg_admin_access() returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select jsonb_agg(jsonb_build_object('email', a.email, 'me', a.user_id = auth.uid(), 'st', case when a.user_id is not null then 'ok' when u.id is not null then 'wait' else 'none' end, 'name', p.name, 'created', u.created_at) order by a.user_id is null, a.email)
    from fg_admins a left join auth.users u on lower(u.email) = a.email left join profiles p on p.id = u.id);
end $$;

create function public.fg_admin_approve(p_email text) returns boolean language plpgsql security definer set search_path = 'public' as $$
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update fg_admins a set user_id = u.id, approved_by = auth.uid(), approved_at = now() from auth.users u where a.email = lower(btrim(p_email)) and lower(u.email) = a.email and a.user_id is null;
  return found;
end $$;
revoke execute on function public._fg_admin(), public.fg_admin_me(), public.fg_admin_stats(int), public.fg_admin_users(text, text, int), public.fg_admin_access(), public.fg_admin_approve(text) from public, anon, authenticated;
grant execute on function public.fg_admin_me(), public.fg_admin_stats(int), public.fg_admin_users(text, text, int), public.fg_admin_access(), public.fg_admin_approve(text) to authenticated;

-- ============ Fikr, xato hisoboti, e'lon, taklif, fokus xonasi, ota-ona ============
-- Jadvallarga faqat RPC (yoki server funksiyasi) orqali kiriladi: siyosat yo'q, huquq yo'q.
create table public.fg_feedback (
  id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('bug', 'idea', 'other')), body text not null check (char_length(body) between 3 and 2000), ctx jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), done boolean not null default false, reply text, replied_at timestamptz, seen boolean not null default false
);
create index fg_feedback_user on public.fg_feedback (user_id, created_at desc);
create table public.fg_errors (
  id bigint generated always as identity primary key, src text not null check (src in ('site', 'pc', 'ext')), version text not null default '', hash text not null,
  msg text not null, stack text not null default '', os text not null default '', first_at timestamptz not null default now(), last_at timestamptz not null default now(), done boolean not null default false,
  unique (src, version, hash)
);
create table public.fg_error_hits (
  error_id bigint not null references public.fg_errors(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade,
  n int not null default 1, at timestamptz not null default now(), primary key (error_id, user_id)
);
create index fg_error_hits_user on public.fg_error_hits (user_id);
create table public.fg_news (
  id bigint generated always as identity primary key, uz text not null, en text not null default '', ru text not null default '', link text not null default '',
  created_at timestamptz not null default now(), until timestamptz not null, created_by uuid references auth.users(id) on delete set null
);
create index fg_news_by on public.fg_news (created_by);
create table public.fg_invites (user_id uuid primary key references auth.users(id) on delete cascade, token text not null unique, created_at timestamptz not null default now());
create table public.fg_invite_uses (
  invited uuid primary key references auth.users(id) on delete cascade, inviter uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now()
);
create index fg_invite_uses_by on public.fg_invite_uses (inviter);
create table public.fg_rooms (
  id uuid primary key default gen_random_uuid(), code text not null unique, host uuid not null references auth.users(id) on delete cascade,
  minutes int not null check (minutes between 5 and 240), created_at timestamptz not null default now(), started_at timestamptz, closed boolean not null default false
);
create index fg_rooms_host on public.fg_rooms (host);
create table public.fg_room_members (
  room_id uuid not null references public.fg_rooms(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(), left_at timestamptz, primary key (room_id, user_id)
);
create index fg_room_members_user on public.fg_room_members (user_id, joined_at desc);
create table public.fg_family_codes (parent uuid primary key references auth.users(id) on delete cascade, code text not null unique, until timestamptz not null);
create table public.fg_family (
  child uuid not null references auth.users(id) on delete cascade, parent uuid not null references auth.users(id) on delete cascade, check (child <> parent),
  rules jsonb not null default '[]'::jsonb, created_at timestamptz not null default now(), leave_at timestamptz, primary key (child, parent)
);
create index fg_family_parent on public.fg_family (parent);
do $$ declare t text; begin
  foreach t in array array['fg_feedback','fg_errors','fg_error_hits','fg_news','fg_invites','fg_invite_uses','fg_rooms','fg_room_members','fg_family_codes','fg_family'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

create function public._fg_uid() returns uuid language plpgsql stable set search_path = '' as $$
begin if auth.uid() is null then raise exception 'auth' using errcode = '42501'; end if; return auth.uid(); end $$;

-- ---------- Fikr va e'lonlar ----------
create function public.fg_feedback_send(p_kind text, p_body text, p_ctx jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare me uuid := _fg_uid();
begin
  if (select count(*) from fg_feedback where user_id = me and created_at > now() - interval '1 day') >= 10 then return jsonb_build_object('ok', false, 'error', 'too_many'); end if;
  insert into fg_feedback (user_id, kind, body, ctx) values (me, p_kind, btrim(p_body), case when pg_column_size(p_ctx) < 2000 then coalesce(p_ctx, '{}'::jsonb) else '{}'::jsonb end);
  return jsonb_build_object('ok', true);
end $$;
create function public.fg_notices() returns jsonb language sql stable security definer set search_path = 'public' as $$
  select jsonb_build_object(
    'news', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'uz', uz, 'en', en, 'ru', ru, 'link', link) order by id desc), '[]') from (select * from fg_news where until > now() order by id desc limit 3) n),
    'replies', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'body', left(body, 200), 'reply', reply) order by id), '[]') from fg_feedback where user_id = auth.uid() and reply is not null and not seen)) $$;
create function public.fg_reply_seen(p_id bigint) returns void language sql security definer set search_path = 'public' as $$ update fg_feedback set seen = true where id = p_id and user_id = auth.uid() $$;

-- ---------- Xatolar: bir xil xato bitta qatorda ----------
create function public._fg_error(p_uid uuid, p_src text, p_ver text, p_msg text, p_stack text, p_os text) returns void language plpgsql security definer set search_path = 'public' as $$
declare m text := left(btrim(coalesce(p_msg, '')), 300); i bigint;
begin
  if m = '' or p_uid is null then return; end if;
  if (select count(*) from fg_error_hits where user_id = p_uid and at > now() - interval '1 day') >= 30 then return; end if;
  insert into fg_errors as e (src, version, hash, msg, stack, os) values (p_src, left(coalesce(p_ver, ''), 20), md5(regexp_replace(m, '[0-9]+', '#', 'g')), m, left(coalesce(p_stack, ''), 3000), left(coalesce(p_os, ''), 40))
    on conflict (src, version, hash) do update set last_at = now(), done = false returning e.id into i;
  insert into fg_error_hits as h (error_id, user_id) values (i, p_uid) on conflict (error_id, user_id) do update set n = least(h.n + 1, 1000000), at = now();
end $$;
create function public.fg_error_log(p_ver text, p_msg text, p_stack text, p_os text) returns void language sql security definer set search_path = 'public' as $$ select _fg_error(_fg_uid(), 'site', p_ver, p_msg, p_stack, p_os) $$;

-- ---------- Taklif havolasi: havola egasi o'zi tarqatadi, shuning uchun tasdiqsiz do'st bo'linadi ----------
create function public.fg_invite_link(p_new boolean default false) returns text language plpgsql security definer set search_path = 'public' as $$
declare me uuid := _fg_uid(); t text;
begin
  if p_new then delete from fg_invites where user_id = me; end if;
  insert into fg_invites (user_id, token) values (me, encode(extensions.gen_random_bytes(9), 'hex')) on conflict (user_id) do nothing;
  select token into t from fg_invites where user_id = me; return t;
end $$;
create function public.fg_invite_info(p_token text) returns jsonb language sql stable security definer set search_path = 'public' as $$
  select jsonb_build_object('name', p.name, 'photo', p.photo, 'me', i.user_id = auth.uid(), 'friends', auth.uid() is not null and _are_friends(auth.uid(), i.user_id)) from fg_invites i join profiles p on p.id = i.user_id where i.token = p_token $$;
create function public.fg_invite_accept(p_token text) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare me uuid := _fg_uid(); o uuid;
begin
  select user_id into o from fg_invites where token = p_token;
  if o is null or o = me then return jsonb_build_object('ok', false); end if;
  insert into friendships (user_id, friend_id) values (me, o), (o, me) on conflict do nothing;
  update friend_requests set status = 'accepted', responded_at = now() where status = 'pending' and ((from_id = me and to_id = o) or (from_id = o and to_id = me));
  if (select created_at from auth.users where id = me) > now() - interval '2 days' then insert into fg_invite_uses (invited, inviter) values (me, o) on conflict do nothing; end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Fokus xonasi ----------
create function public._fg_code(n int) returns text language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', get_byte(b, i) % 31 + 1, 1), '') from (select extensions.gen_random_bytes(n) b) x, generate_series(0, n - 1) i $$;
create function public._fg_my_room(p_uid uuid) returns public.fg_rooms language sql stable security definer set search_path = 'public' as $$
  select r.* from fg_room_members m join fg_rooms r on r.id = m.room_id where m.user_id = p_uid and m.left_at is null and not r.closed
    and case when r.started_at is null then r.created_at > now() - interval '3 hours' else r.started_at + make_interval(mins => r.minutes + 10) > now() end order by m.joined_at desc limit 1 $$;
create function public.fg_room_state() returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare me uuid := _fg_uid(); r fg_rooms;
begin
  r := _fg_my_room(me); if r.id is null then return null; end if;
  return jsonb_build_object('id', r.id, 'code', r.code, 'min', r.minutes, 'host', r.host = me, 'left', case when r.started_at is null then null else round(extract(epoch from r.started_at + make_interval(mins => r.minutes) - now())) end,
    'members', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'photo', p.photo, 'me', p.id = me, 'host', p.id = r.host, 'out', m.left_at is not null) order by m.left_at is not null, m.joined_at)
      from fg_room_members m join profiles p on p.id = m.user_id where m.room_id = r.id and (m.left_at is null or r.started_at is not null)));
end $$;
create function public.fg_room_leave() returns void language plpgsql security definer set search_path = 'public' as $$
declare me uuid := _fg_uid(); r fg_rooms; h uuid;
begin
  r := _fg_my_room(me); if r.id is null then return; end if;
  update fg_room_members set left_at = now() where room_id = r.id and user_id = me;
  select user_id into h from fg_room_members where room_id = r.id and left_at is null order by joined_at limit 1;
  update fg_rooms set closed = h is null, host = case when host = me and h is not null then h else host end where id = r.id;
end $$;
create function public.fg_room_create(p_min int) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare me uuid := _fg_uid(); i uuid;
begin
  if (select count(*) from fg_rooms where host = me and created_at > now() - interval '1 hour') >= 20 then raise exception 'too_many'; end if;
  perform fg_room_leave();
  insert into fg_rooms (code, host, minutes) values (_fg_code(7), me, greatest(5, least(240, coalesce(p_min, 25)))) returning id into i;
  insert into fg_room_members (room_id, user_id) values (i, me);
  return fg_room_state();
end $$;
create function public.fg_room_join(p_code text) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare me uuid := _fg_uid(); r fg_rooms;
begin
  select * into r from fg_rooms where code = upper(btrim(p_code)) and not closed for update;
  if r.id is null or (r.started_at is null and r.created_at < now() - interval '3 hours') or r.started_at + make_interval(mins => r.minutes) < now() + interval '1 minute' then return jsonb_build_object('error', 'gone'); end if;
  if (select count(*) from fg_room_members where room_id = r.id and left_at is null and user_id <> me) >= 12 then return jsonb_build_object('error', 'full'); end if;
  if (_fg_my_room(me)).id is distinct from r.id then perform fg_room_leave(); end if;
  insert into fg_room_members (room_id, user_id) values (r.id, me) on conflict (room_id, user_id) do update set left_at = null, joined_at = case when fg_room_members.left_at is null then fg_room_members.joined_at else now() end;
  return fg_room_state();
end $$;
create function public.fg_room_start() returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare me uuid := _fg_uid(); r fg_rooms;
begin
  r := _fg_my_room(me); if r.id is not null and r.host = me and r.started_at is null then update fg_rooms set started_at = now() where id = r.id; end if;
  return fg_room_state();
end $$;

-- ---------- Ota-ona: farzand o'z akkauntida kodni kiritib rozi bo'ladi. Uzish: ota-ona darhol, farzand 24 soatdan keyin ----------
create function public._fg_parented(p_uid uuid) returns boolean language sql stable security definer set search_path = 'public' as $$ select exists (select 1 from fg_family where child = p_uid and (leave_at is null or leave_at > now())) $$;
create function public.fg_family_code() returns text language plpgsql security definer set search_path = 'public' as $$
declare me uuid := _fg_uid(); c text := _fg_code(8);
begin
  if (select count(*) from fg_family where parent = me) >= 10 then raise exception 'too_many'; end if;
  insert into fg_family_codes (parent, code, until) values (me, c, now() + interval '30 minutes') on conflict (parent) do update set code = excluded.code, until = excluded.until;
  return c;
end $$;
create function public.fg_family_info(p_code text) returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare me uuid := _fg_uid();
begin return (select jsonb_build_object('name', p.name, 'photo', p.photo) from fg_family_codes c join profiles p on p.id = c.parent where c.code = upper(btrim(p_code)) and c.until > now() and c.parent <> me); end $$;
create function public.fg_family_join(p_code text) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare me uuid := _fg_uid(); o uuid;
begin
  delete from fg_family where child = me and leave_at <= now();
  if (select count(*) from fg_family where child = me) >= 2 then return jsonb_build_object('ok', false, 'error', 'max'); end if;
  if exists (select 1 from fg_family where parent = me) then return jsonb_build_object('ok', false, 'error', 'is_parent'); end if;
  delete from fg_family_codes where code = upper(btrim(p_code)) and until > now() and parent <> me returning parent into o;
  if o is null then return jsonb_build_object('ok', false, 'error', 'code'); end if;
  insert into fg_family (child, parent) values (me, o) on conflict (child, parent) do update set leave_at = null;
  return jsonb_build_object('ok', true);
end $$;
create function public.fg_family_state(p_day date) returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare me uuid := _fg_uid(); d date := case when abs(p_day - current_date) <= 1 then p_day else current_date end;
begin
  return jsonb_build_object(
    'parents', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'photo', p.photo, 'rules', f.rules, 'leave_at', f.leave_at) order by f.created_at), '[]') from fg_family f join profiles p on p.id = f.parent where f.child = me and (f.leave_at is null or f.leave_at > now())),
    'children', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'photo', p.photo, 'rules', f.rules, 'leave_at', f.leave_at,
        'devs', (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(v.label, v.name), 'seen', v.last_seen, 'kind', v.kind) order by v.last_seen desc nulls last), '[]') from fg_devices v where v.user_id = p.id),
        'days', (select jsonb_agg(coalesce(x.m, 0) order by g) from generate_series(d - 6, d, interval '1 day') g left join lateral (select round(sum(s) / 60.0) m from (select case when app like 'site:%' then max(seconds) else sum(seconds) end s from fg_usage where user_id = p.id and day = g::date and position('#' in app) = 0 group by app) q) x on true),
        'apps', (select coalesce(jsonb_agg(jsonb_build_array(app, label, m) order by m desc), '[]') from (select app, max(label) label, round((case when app like 'site:%' then max(seconds) else sum(seconds) end) / 60.0) m from fg_usage where user_id = p.id and day = d and position('#' in app) = 0 group by app order by 3 desc limit 60) q)
      ) order by f.created_at), '[]') from fg_family f join profiles p on p.id = f.child where f.parent = me and (f.leave_at is null or f.leave_at > now())));
end $$;
create function public.fg_family_rules(p_child uuid, p_rules jsonb) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare me uuid := _fg_uid(); r jsonb; o jsonb := '[]'::jsonb; k text; tm text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
begin
  if jsonb_typeof(p_rules) <> 'array' or jsonb_array_length(p_rules) > 40 then raise exception 'bad_rules'; end if;
  for r in select * from jsonb_array_elements(p_rules) loop
    k := r->>'kind';
    if coalesce(k, '') not in ('daily', 'always', 'schedule') or coalesce(r->>'app', '') !~ '^[^#<>"\s][^#<>"]{0,119}$' then raise exception 'bad_rules'; end if;
    if k = 'daily' and coalesce(r->>'minutes', '') !~ '^[1-9][0-9]{0,3}$' then raise exception 'bad_rules'; end if;
    if k = 'schedule' and (coalesce(r->>'from', '') !~ tm or coalesce(r->>'to', '') !~ tm) then raise exception 'bad_rules'; end if;
    o := o || jsonb_build_object('id', 'fam' || left(regexp_replace(coalesce(r->>'id', ''), '[^a-z0-9]|^fam', '', 'g'), 20), 'app', lower(r->>'app'), 'label', left(coalesce(r->>'label', ''), 80), 'kind', k, 'on', true, 'fam', true, 'devs', '[]'::jsonb,
      'minutes', case when k = 'daily' then least(1440, (r->>'minutes')::int) else 0 end, 'from', coalesce(r->>'from', ''), 'to', coalesce(r->>'to', ''),
      'days', coalesce((select jsonb_agg(x::int) from jsonb_array_elements_text(case when jsonb_typeof(r->'days') = 'array' then r->'days' else '[]' end) x where x ~ '^[1-7]$'), '[]'::jsonb));
  end loop;
  update fg_family set rules = o where child = p_child and parent = me; if not found then raise exception 'not_parent' using errcode = '42501'; end if;
  perform 1 from fg_live where user_id = p_child; insert into fg_live (user_id, at) values (p_child, now()) on conflict (user_id) do update set at = now();
  return o;
end $$;
create function public.fg_family_leave(p_parent uuid, p_on boolean) returns timestamptz language sql security definer set search_path = 'public' as $$
  update fg_family set leave_at = case when p_on then coalesce(leave_at, now() + interval '24 hours') end where child = auth.uid() and parent = p_parent returning leave_at $$;
create function public.fg_family_remove(p_child uuid) returns void language sql security definer set search_path = 'public' as $$ delete from fg_family where child = p_child and parent = auth.uid() $$;
create function public._fg_family_guard() returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  if auth.uid() is not null and _fg_parented(old.user_id) then raise exception 'fg_family' using errcode = '42501'; end if;
  return old;
end $$;
create trigger fg_devices_family before delete on public.fg_devices for each row execute function public._fg_family_guard();

-- ---------- Admin stoli ----------
create function public.fg_admin_desk() returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'feedback', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'body', f.body, 'ctx', f.ctx, 'at', f.created_at, 'done', f.done, 'reply', f.reply, 'seen', f.seen, 'name', p.name, 'email', u.email) order by f.done, f.id desc), '[]') from (select * from fg_feedback order by done, id desc limit 60) f join auth.users u on u.id = f.user_id left join profiles p on p.id = f.user_id),
    'errors', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'src', e.src, 'ver', e.version, 'msg', e.msg, 'stack', e.stack, 'os', e.os, 'first', e.first_at, 'last', e.last_at, 'done', e.done, 'n', h.n, 'users', h.c) order by e.done, e.last_at desc), '[]') from (select * from fg_errors order by done, last_at desc limit 60) e, lateral (select coalesce(sum(n), 0) n, count(*) c from fg_error_hits where error_id = e.id) h),
    'news', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'uz', uz, 'en', en, 'ru', ru, 'link', link, 'at', created_at, 'until', until, 'live', until > now()) order by id desc), '[]') from (select * from fg_news order by id desc limit 20) n),
    'open', jsonb_build_object('feedback', (select count(*) from fg_feedback where not done), 'errors', (select count(*) from fg_errors where not done)));
end $$;
create function public.fg_admin_act(p_act text, p_id bigint default null, p jsonb default '{}'::jsonb) returns void language plpgsql security definer set search_path = 'public' as $$
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_act = 'reply' then update fg_feedback set reply = nullif(left(btrim(p->>'text'), 1000), ''), replied_at = now(), seen = false, done = true where id = p_id;
  elsif p_act = 'feedback_done' then update fg_feedback set done = coalesce((p->>'on')::boolean, true) where id = p_id;
  elsif p_act = 'error_done' then update fg_errors set done = coalesce((p->>'on')::boolean, true) where id = p_id;
  elsif p_act = 'news_add' then
    if char_length(btrim(coalesce(p->>'uz', ''))) < 3 then raise exception 'empty'; end if;
    if coalesce(p->>'link', '') <> '' and p->>'link' !~ '^https://[^\s"<>]+$' then raise exception 'bad_link'; end if;
    insert into fg_news (uz, en, ru, link, until, created_by) values (left(btrim(p->>'uz'), 400), left(btrim(coalesce(p->>'en', '')), 400), left(btrim(coalesce(p->>'ru', '')), 400), coalesce(p->>'link', ''), now() + make_interval(days => greatest(1, least(60, coalesce((p->>'days')::int, 7)))), auth.uid());
  elsif p_act = 'news_stop' then update fg_news set until = now() where id = p_id and until > now();
  else raise exception 'bad_act'; end if;
end $$;

create or replace function public.fg_admin_stats(p_days int default 30) returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare n int := greatest(7, least(coalesce(p_days, 30), 90)); t date := (now() at time zone 'Asia/Tashkent')::date; r jsonb;
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  with u as (select user_id, day, app, max(label) label, case when app like 'site:%' then max(seconds) else sum(seconds) end s
      from fg_usage where day > t - 2 * n and day <= t and position('#' in app) = 0 group by user_id, day, app),
  ud as (select day, count(distinct user_id) act, sum(s) s from u group by day),
  nu as (select (created_at at time zone 'Asia/Tashkent')::date d, count(*) c from auth.users group by 1),
  fo as (select (started_at at time zone 'Asia/Tashkent')::date d, sum(least(planned_min, greatest(0, extract(epoch from coalesce(ended_at, least(now(), started_at + make_interval(mins => planned_min))) - started_at) / 60))) m
      from fg_sessions where started_at > now() - make_interval(days => 2 * n + 1) group by 1),
  bl as (select (at at time zone 'Asia/Tashkent')::date d, count(*) c from fg_events where kind <> 'warn' and at > now() - make_interval(days => 2 * n + 1) group by 1),
  days as (select g::date d, coalesce(ud.act, 0) act, coalesce(nu.c, 0) nu, round(coalesce(ud.s, 0) / 60.0) scr, round(coalesce(fo.m, 0)) foc, coalesce(bl.c, 0) blk
      from generate_series(t - 2 * n + 1, t, interval '1 day') g left join ud on ud.day = g::date left join nu on nu.d = g::date left join fo on fo.d = g::date left join bl on bl.d = g::date),
  per as (select user_id, day > t - n cur from u group by 1, 2)
  select jsonb_build_object(
    'today', t, 'days', n,
    'users', (select count(*) from auth.users),
    'online', (select count(*) from fg_devices where last_seen > now() - interval '3 minutes'),
    'online_users', (select count(distinct user_id) from fg_devices where last_seen > now() - interval '3 minutes'),
    'active', jsonb_build_object('cur', (select count(*) from per where cur), 'prev', (select count(*) from per where not cur)),
    'series', (select jsonb_agg(jsonb_build_array(d, act, nu, scr, foc, blk) order by d) from days where d > t - n),
    'prev', (select jsonb_build_array(sum(nu), sum(scr), sum(foc), sum(blk)) from days where d <= t - n),
    'hours', (select coalesce(jsonb_agg(m order by h), '[]') from (select h, round(sum(v) / 60.0) m from fg_usage x, unnest(x.hours) with ordinality as z(v, h) where x.day > t - n and position('#' in x.app) = 0 and h <= 24 group by h) q),
    'apps', (select coalesce(jsonb_agg(jsonb_build_array(app, label, users, m) order by m desc), '[]') from (select app, max(label) label, count(distinct user_id) users, round(sum(s) / 60.0) m from u where day > t - n group by app order by 4 desc limit 12) q),
    'devices', (select coalesce(jsonb_agg(jsonb_build_array(k, v, c, onl) order by c desc), '[]') from (
        select case when agent_version like 'ext-%' or kind = 'ext' then 'ext' when agent_version like 'android-%' or kind = 'phone' then 'phone' when name ilike 'win%' then 'win' when name ilike 'mac%' then 'mac' when name ilike 'linux%' then 'linux' else 'pc' end k,
          regexp_replace(coalesce(agent_version, '?'), '^(ext|android)-', '') v, count(*) c, count(*) filter (where last_seen > now() - interval '3 minutes') onl from fg_devices group by 1, 2) q),
    'funnel', jsonb_build_array((select count(*) from auth.users), (select count(distinct user_id) from fg_devices),
        (select count(*) from fg_config where jsonb_typeof(config->'rules') = 'array' and jsonb_array_length(config->'rules') > 0),
        (select count(distinct user_id) from fg_usage where day > t - 7)),
    'features', jsonb_build_object('focus', (select count(distinct user_id) from fg_sessions), 'pomo', (select count(*) from fg_config where (config->'pomo'->>'work') is not null), 'calendar', (select count(*) from fg_calendar),
        'strict', (select count(*) from fg_config where config->>'strict' = 'true'), 'earn', (select count(*) from fg_config where config->'earn'->>'on' = 'true'), 'friends', (select count(distinct user_id) from friendships), 'telegram', (select count(*) from telegram_links),
        'invited', (select count(*) from fg_invite_uses), 'family', (select count(*) from fg_family), 'rooms', (select count(distinct user_id) from fg_room_members))
  ) into r;
  return r;
end $$;
create or replace function public.fg_admin_access() returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select jsonb_agg(jsonb_build_object('email', a.email, 'me', a.user_id = auth.uid(), 'st', case when a.user_id is not null then 'ok' when u.id is not null then 'wait' else 'none' end, 'name', p.name, 'created', u.created_at, 'g', u.raw_app_meta_data->'providers' = '["google"]'::jsonb) order by a.user_id is null, a.email)
    from fg_admins a left join auth.users u on lower(u.email) = a.email left join profiles p on p.id = u.id);
end $$;

create or replace function public.fg_retention_run() returns void language plpgsql security definer set search_path = 'public' as $$
begin
  with c as (select user_id, greatest(30, least(365, (config->>'keepDays')::int)) d from fg_config where config->>'keepDays' ~ '^[0-9]{1,5}$')
  delete from fg_usage u using c where u.user_id = c.user_id and u.day < current_date - c.d;
  with c as (select user_id, greatest(30, least(365, (config->>'keepDays')::int)) d from fg_config where config->>'keepDays' ~ '^[0-9]{1,5}$')
  delete from fg_events e using c where e.user_id = c.user_id and e.at < now() - make_interval(days => c.d);
  delete from fg_pair where created_at < now() - interval '1 day';
  delete from telegram_link_codes where created_at < now() - interval '1 day';
  delete from fg_errors where last_at < now() - interval '60 days';
  delete from fg_rooms where created_at < now() - interval '2 days';
  delete from fg_family_codes where until < now();
  delete from fg_family where leave_at < now();
end $$;
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname ~ '^fg_(feedback|notices|reply|error|invite|room|family|admin_(desk|act))' or p.proname in ('_fg_uid', '_fg_error', '_fg_code', '_fg_my_room', '_fg_parented', '_fg_family_guard', 'fg_retention_run')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.s);
    if f.n ~ '^fg_' and f.n <> 'fg_retention_run' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
grant execute on function public.fg_invite_info(text) to anon;
grant execute on function public._fg_error(uuid, text, text, text, text, text), public._fg_parented(uuid) to service_role;

-- ============ Admin panel 2: foydalanuvchi kartasi, amallar, jurnal, tizim ============
-- Bir odamning qaysi ilova va saytlardan foydalangani admin'ga ATAYLAB berilmaydi (maxfiylik siyosati): faqat umumiy vaqt.
create table public.fg_admin_log (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  admin uuid references auth.users(id) on delete set null, act text not null,
  target uuid references auth.users(id) on delete set null, note text not null default ''
);
create index fg_admin_log_admin on public.fg_admin_log (admin);
create index fg_admin_log_target on public.fg_admin_log (target);
alter table public.fg_admin_log enable row level security;
revoke all on public.fg_admin_log from anon, authenticated;
alter table public.fg_news add column user_id uuid references auth.users(id) on delete cascade; -- bo'sh: hammaga, aks holda shaxsiy xabar
create index fg_news_user on public.fg_news (user_id);

create function public._fg_admin_note(p_act text, p_target uuid, p_note text default '') returns void language sql security definer set search_path = 'public' as $$
  insert into fg_admin_log (admin, act, target, note) values (auth.uid(), p_act, p_target, left(coalesce(p_note, ''), 200)) $$;

create or replace function public.fg_notices() returns jsonb language sql stable security definer set search_path = 'public' as $$
  select jsonb_build_object(
    'news', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'uz', uz, 'en', en, 'ru', ru, 'link', link, 'me', user_id is not null) order by user_id is null, id desc), '[]') from (select * from fg_news where until > now() and (user_id is null or user_id = auth.uid()) order by user_id is null, id desc limit 5) n),
    'replies', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'body', left(body, 200), 'reply', reply) order by id), '[]') from fg_feedback where user_id = auth.uid() and reply is not null and not seen)) $$;

create or replace function public.fg_admin_desk() returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'feedback', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'uid', f.user_id, 'kind', f.kind, 'body', f.body, 'ctx', f.ctx, 'at', f.created_at, 'done', f.done, 'reply', f.reply, 'seen', f.seen, 'name', p.name, 'email', u.email) order by f.done, f.id desc), '[]') from (select * from fg_feedback order by done, id desc limit 60) f join auth.users u on u.id = f.user_id left join profiles p on p.id = f.user_id),
    'errors', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'src', e.src, 'ver', e.version, 'msg', e.msg, 'stack', e.stack, 'os', e.os, 'first', e.first_at, 'last', e.last_at, 'done', e.done, 'n', h.n, 'users', h.c) order by e.done, e.last_at desc), '[]') from (select * from fg_errors order by done, last_at desc limit 60) e, lateral (select coalesce(sum(n), 0) n, count(*) c from fg_error_hits where error_id = e.id) h),
    'news', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'uz', uz, 'en', en, 'ru', ru, 'link', link, 'at', created_at, 'until', until, 'live', until > now()) order by id desc), '[]') from (select * from fg_news where user_id is null order by id desc limit 20) n),
    'open', jsonb_build_object('feedback', (select count(*) from fg_feedback where not done), 'errors', (select count(*) from fg_errors where not done)));
end $$;

create or replace function public.fg_admin_act(p_act text, p_id bigint default null, p jsonb default '{}'::jsonb) returns void language plpgsql security definer set search_path = 'public' as $$
declare who uuid;
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_act = 'reply' then
    update fg_feedback set reply = nullif(left(btrim(p->>'text'), 1000), ''), replied_at = now(), seen = false, done = true where id = p_id returning user_id into who;
    perform _fg_admin_note('reply', who, p->>'text');
  elsif p_act = 'feedback_done' then update fg_feedback set done = coalesce((p->>'on')::boolean, true) where id = p_id;
  elsif p_act = 'error_done' then update fg_errors set done = coalesce((p->>'on')::boolean, true) where id = p_id;
  elsif p_act = 'news_add' then
    if char_length(btrim(coalesce(p->>'uz', ''))) < 3 then raise exception 'empty'; end if;
    if coalesce(p->>'link', '') <> '' and p->>'link' !~ '^https://[^\s"<>]+$' then raise exception 'bad_link'; end if;
    insert into fg_news (uz, en, ru, link, until, created_by) values (left(btrim(p->>'uz'), 400), left(btrim(coalesce(p->>'en', '')), 400), left(btrim(coalesce(p->>'ru', '')), 400), coalesce(p->>'link', ''), now() + make_interval(days => greatest(1, least(60, coalesce((p->>'days')::int, 7)))), auth.uid());
    perform _fg_admin_note('news_add', null, p->>'uz');
  elsif p_act = 'news_stop' then update fg_news set until = now() where id = p_id and until > now(); perform _fg_admin_note('news_stop', null, (select uz from fg_news where id = p_id));
  else raise exception 'bad_act'; end if;
end $$;

drop function public.fg_admin_users(text, text, int);
create function public.fg_admin_users(p_q text default '', p_sort text default 'new', p_off int default 0, p_f text default 'all', p_lim int default 25) returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare t date := (now() at time zone 'Asia/Tashkent')::date; q text := lower(btrim(coalesce(p_q, ''))); o0 int := greatest(0, coalesce(p_off, 0)); l int := greatest(1, least(2000, coalesce(p_lim, 25))); r jsonb;
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  with s as (select user_id, sum(x) sec from (select user_id, case when app like 'site:%' then max(seconds) else sum(seconds) end x from fg_usage where day > t - 7 and day <= t and position('#' in app) = 0 group by user_id, day, app) a group by user_id),
  d as (select user_id, count(*) n, max(last_seen) seen from fg_devices group by user_id),
  a as (select u.id, p.name, u.email, u.created_at, d.seen, coalesce(d.n, 0) dev, round(coalesce(s.sec, 0) / 60.0) m, coalesce(u.banned_until > now(), false) blk, exists (select 1 from fg_admins z where z.user_id = u.id) adm,
      case when jsonb_typeof(c.config->'rules') = 'array' then jsonb_array_length(c.config->'rules') else 0 end lim
    from auth.users u left join profiles p on p.id = u.id left join d on d.user_id = u.id left join s on s.user_id = u.id left join fg_config c on c.user_id = u.id),
  f as (select * from a where (q = '' or strpos(lower(coalesce(email, '')), q) > 0 or strpos(lower(coalesce(name, '')), q) > 0)
    and case p_f when 'online' then seen > now() - interval '3 minutes' when 'nodev' then dev = 0 when 'idle' then coalesce(seen, created_at) < now() - interval '7 days' when 'blocked' then blk else true end),
  o as (select *, row_number() over (order by case when p_sort = 'time' then m end desc nulls last, case when p_sort = 'seen' then seen end desc nulls last, created_at desc) rn from f)
  select jsonb_build_object('total', (select count(*) from f),
    'counts', (select jsonb_build_object('all', count(*), 'online', count(*) filter (where seen > now() - interval '3 minutes'), 'nodev', count(*) filter (where dev = 0), 'idle', count(*) filter (where coalesce(seen, created_at) < now() - interval '7 days'), 'blocked', count(*) filter (where blk)) from a),
    'rows', coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'email', email, 'created', created_at, 'seen', seen, 'dev', dev, 'min', m, 'lim', lim, 'blk', blk, 'adm', adm) order by rn), '[]')) into r
    from o where rn > o0 and rn <= o0 + l;
  return r;
end $$;

create function public.fg_admin_user(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare t date := (now() at time zone 'Asia/Tashkent')::date; r jsonb;
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select jsonb_build_object('id', u.id, 'name', p.name, 'email', u.email, 'created', u.created_at, 'signin', u.last_sign_in_at, 'google', coalesce(u.raw_app_meta_data->'providers' ? 'google', false), 'blk', coalesce(u.banned_until > now(), false),
    'adm', exists (select 1 from fg_admins a where a.user_id = u.id), 'me', u.id = auth.uid(),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', coalesce(d.label, d.name), 'kind', d.kind, 'ver', d.agent_version, 'created', d.created_at, 'seen', d.last_seen, 'off', d.token_hash like 'off:%') order by d.last_seen desc nulls last), '[]') from fg_devices d where d.user_id = u.id),
    'days', (select jsonb_agg(jsonb_build_array(g::date, coalesce(x.m, 0)) order by g) from generate_series(t - 29, t, interval '1 day') g left join (select day, round(sum(s) / 60.0) m from (select day, case when app like 'site:%' then max(seconds) else sum(seconds) end s from fg_usage where user_id = u.id and day > t - 30 and position('#' in app) = 0 group by day, app) y group by day) x on x.day = g::date),
    'focus', (select jsonb_build_array(count(*), round(coalesce(sum(least(planned_min, greatest(0, extract(epoch from coalesce(ended_at, least(now(), started_at + make_interval(mins => planned_min))) - started_at) / 60))), 0))) from fg_sessions where user_id = u.id and started_at > now() - interval '30 days'),
    'blocks', (select count(*) from fg_events where user_id = u.id and kind <> 'warn' and at > now() - interval '30 days'),
    'limits', case when jsonb_typeof(c.config->'rules') = 'array' then jsonb_array_length(c.config->'rules') else 0 end, 'strict', coalesce(c.config->>'strict' = 'true', false),
    'friends', (select count(*) from friendships where user_id = u.id), 'telegram', exists (select 1 from telegram_links where user_id = u.id),
    'child', exists (select 1 from fg_family where child = u.id), 'parent', exists (select 1 from fg_family where parent = u.id),
    'inviter', (select q.name from fg_invite_uses i join profiles q on q.id = i.inviter where i.invited = u.id),
    'feedback', (select coalesce(jsonb_agg(jsonb_build_object('at', f.created_at, 'body', left(f.body, 300), 'reply', f.reply) order by f.id desc), '[]') from (select * from fg_feedback where user_id = u.id order by id desc limit 5) f),
    'errors', (select coalesce(jsonb_agg(jsonb_build_object('src', e.src, 'ver', e.version, 'msg', e.msg, 'n', h.n, 'at', h.at) order by h.at desc), '[]') from (select * from fg_error_hits where user_id = u.id order by at desc limit 5) h join fg_errors e on e.id = h.error_id),
    'msgs', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'at', n.created_at, 'text', n.uz, 'live', n.until > now()) order by n.id desc), '[]') from (select * from fg_news where user_id = u.id order by id desc limit 5) n)
  ) into r from auth.users u left join profiles p on p.id = u.id left join fg_config c on c.user_id = u.id where u.id = p_id;
  return r;
end $$;

-- Bloklash: kirish yopiladi, qurilmalar serverdan uziladi (statistika saqlanadi). O'zini va boshqa adminni bloklab yoki o'chirib bo'lmaydi.
create function public.fg_admin_user_act(p_act text, p_id uuid, p jsonb default '{}'::jsonb) returns text language plpgsql security definer set search_path = 'public' as $$
declare em text; txt text := btrim(coalesce(p->>'text', ''));
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select lower(coalesce(email, '')) into em from auth.users where id = p_id;
  if em is null then return 'gone'; end if;
  if p_act in ('block', 'delete') and (p_id = auth.uid() or exists (select 1 from fg_admins where user_id = p_id)) then return 'admin'; end if;
  if p_act = 'message' then
    if char_length(txt) < 3 then return 'empty'; end if;
    insert into fg_news (uz, until, created_by, user_id) values (left(txt, 400), now() + interval '30 days', auth.uid(), p_id);
  elsif p_act = 'message_stop' then update fg_news set until = now() where id = (p->>'id')::bigint and user_id = p_id and until > now();
  elsif p_act = 'rename' then
    if char_length(txt) not between 3 and 16 then return 'name'; end if;
    if exists (select 1 from profiles where lower(name) = lower(txt) and id <> p_id) then return 'taken'; end if;
    update profiles set name = txt where id = p_id;
  elsif p_act = 'logout' then delete from auth.sessions where user_id = p_id;
  elsif p_act = 'device_off' then
    update fg_devices set token_hash = 'off:' || gen_random_uuid() where id = (p->>'id')::uuid and user_id = p_id and token_hash not like 'off:%';
    txt := coalesce((select coalesce(label, name) from fg_devices where id = (p->>'id')::uuid and user_id = p_id), '');
  elsif p_act = 'block' then
    update auth.users set banned_until = now() + interval '100 years' where id = p_id;
    delete from auth.sessions where user_id = p_id;
    update fg_devices set token_hash = 'off:' || gen_random_uuid() where user_id = p_id and token_hash not like 'off:%';
    update fg_sessions set ended_at = now() where user_id = p_id and ended_at is null;
  elsif p_act = 'unblock' then update auth.users set banned_until = null where id = p_id;
  elsif p_act = 'delete' then
    if lower(btrim(coalesce(p->>'email', ''))) <> em then return 'email'; end if;
    delete from fg_family where child = p_id or parent = p_id;
    update fg_challenges set members = array_remove(members, p_id), accepted = array_remove(accepted, p_id) where owner <> p_id and p_id = any (members);
    delete from auth.users where id = p_id;
    perform _fg_admin_note('delete', null, left(em, 2) || '…' || substring(em from '@.*$'));
    return 'ok';
  else raise exception 'bad_act'; end if;
  perform _fg_admin_note(p_act, p_id, txt);
  return 'ok';
end $$;

-- Barcha foydalanuvchilar bo'yicha umumiy: kim ishlatgani ko'rinmaydi
create function public.fg_admin_apps(p_q text default '', p_days int default 30, p_off int default 0) returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare n int := greatest(1, least(coalesce(p_days, 30), 90)); t date := (now() at time zone 'Asia/Tashkent')::date; q text := lower(btrim(coalesce(p_q, ''))); o0 int := greatest(0, coalesce(p_off, 0)); r jsonb;
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  with u as (select user_id, day, app, max(label) label, case when app like 'site:%' then max(seconds) else sum(seconds) end s, case when app like 'site:%' then max(opens) else sum(opens) end o from fg_usage where day > t - n and day <= t and position('#' in app) = 0 group by 1, 2, 3),
  l as (select x->>'app' app, count(distinct c.user_id) c from fg_config c, jsonb_array_elements(case when jsonb_typeof(c.config->'rules') = 'array' then c.config->'rules' else '[]'::jsonb end) x where coalesce(x->>'on', 'true') <> 'false' group by 1),
  a as (select u.app, max(u.label) label, count(distinct u.user_id) users, round(sum(u.s) / 60.0) m, sum(u.o) o, coalesce(max(l.c), 0) lim from u left join l on l.app = u.app group by u.app),
  f as (select *, row_number() over (order by m desc, app) rn from a where q = '' or strpos(lower(app), q) > 0 or strpos(lower(coalesce(label, '')), q) > 0)
  select jsonb_build_object('total', (select count(*) from f), 'rows', coalesce(jsonb_agg(jsonb_build_array(app, label, users, m, o, lim) order by rn), '[]')) into r from f where rn > o0 and rn <= o0 + 25;
  return r;
end $$;

create function public.fg_admin_system() returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'db', pg_database_size(current_database()),
    'tables', (select jsonb_agg(jsonb_build_array(relname, pg_total_relation_size(oid)) order by pg_total_relation_size(oid) desc) from (select c.oid, c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by pg_total_relation_size(c.oid) desc limit 6) z),
    'sync', (select jsonb_build_array(count(*) filter (where last_seen > now() - interval '3 minutes'), count(*) filter (where last_seen > now() - interval '1 day'), count(*), count(*) filter (where token_hash like 'off:%'), max(last_seen)) from fg_devices),
    'focusing', (select count(distinct user_id) from fg_sessions where ended_at is null and started_at + make_interval(mins => planned_min) > now()),
    'rooms', (select count(*) from fg_rooms where not closed and created_at > now() - interval '1 day'),
    'errors', (select count(*) from fg_error_hits where at > now() - interval '1 day'),
    'login', (select jsonb_build_array(count(*) filter (where raw_app_meta_data->'providers' ? 'google'), count(*) filter (where not coalesce(raw_app_meta_data->'providers' ? 'google', false)), count(*) filter (where last_sign_in_at > now() - interval '1 day')) from auth.users),
    'jobs', (select coalesce(jsonb_agg(jsonb_build_object('name', j.jobname, 'on', j.active, 'at', d.start_time, 'st', d.status) order by j.jobname), '[]') from cron.job j left join lateral (select start_time, status from cron.job_run_details where jobid = j.jobid order by runid desc limit 1) d on true),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('at', g.at, 'act', g.act, 'note', g.note, 'by', coalesce(p.name, '—'), 'who', q.name) order by g.id desc), '[]') from (select * from fg_admin_log order by id desc limit 60) g left join profiles p on p.id = g.admin left join profiles q on q.id = g.target));
end $$;

create function public.fg_admin_admins(p_act text, p_email text) returns text language plpgsql security definer set search_path = 'public' as $$
declare em text := lower(btrim(coalesce(p_email, ''))); who uuid;
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_act = 'add' then
    if em !~ '^[^@\s<>"]+@[^@\s<>"]+\.[a-z]{2,}$' or length(em) > 200 then return 'email'; end if;
    insert into fg_admins (email) values (em) on conflict do nothing; if not found then return 'exists'; end if;
  elsif p_act = 'remove' then
    select user_id into who from fg_admins where email = em; if who = auth.uid() then return 'me'; end if;
    delete from fg_admins where email = em; if not found then return 'gone'; end if;
  else raise exception 'bad_act'; end if;
  perform _fg_admin_note('admin_' || p_act, who, em);
  return 'ok';
end $$;
create or replace function public.fg_admin_approve(p_email text) returns boolean language plpgsql security definer set search_path = 'public' as $$
declare who uuid;
begin
  if not _fg_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update fg_admins a set user_id = u.id, approved_by = auth.uid(), approved_at = now() from auth.users u where a.email = lower(btrim(p_email)) and lower(u.email) = a.email and a.user_id is null returning u.id into who;
  if who is null then return false; end if;
  perform _fg_admin_note('admin_ok', who, lower(btrim(p_email))); return true;
end $$;
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '^_?fg_admin' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.s);
    if f.n ~ '^fg_' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;
-- Admin boshqa odamning qurilmasini uzganda, admin'ning o'z paroli so'ralmaydi
create or replace function public._fg_guard() returns trigger language plpgsql security definer set search_path = 'public' as $$
declare own uuid := case when tg_op = 'INSERT' then new.user_id else old.user_id end;
begin
  if auth.uid() is not null and not _fg_dev_ok(auth.uid(), _fg_hdr()) and not (own <> auth.uid() and _fg_admin()) then
    raise exception 'fg_locked' using errcode = '42501', hint = 'FocusGate password required on this device';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- Bugun boshqa qurilmalarda ketgan vaqt (awayOf). Kengaytma o'z kompyuteri bilan bitta; qaysi kompyuterdaligi noma'lum
-- kengaytma kompyuter bo'lsa hisobga olinmaydi (o'sha vaqtni dastur ham sanagan bo'lishi mumkin).
create or replace function public._fg_away(p_uid uuid, p_dev uuid, p_day date, p_cats boolean default false)
returns table(app text, device uuid, owner uuid, s int, cat text) language sql stable security definer set search_path = public, pg_temp as $$
  with d as (select id, kind, parent_id, coalesce(parent_id, id) o, case when p_cats then apps end a from fg_devices where user_id = p_uid),
  o as (select * from d where o <> coalesce((select o from d where id = p_dev), p_dev)
    and not (kind = 'ext' and parent_id is null and exists (select 1 from d where kind = 'pc'))),
  c as materialized (select o.id, x->>'exe' e, x->>'cat' c from o, jsonb_array_elements(case when jsonb_typeof(o.a) = 'array' then o.a else '[]' end) x)
  select u.app, u.device_id, o.o, u.seconds, (select c.c from c where c.id = o.id and c.e = u.app limit 1)
  from fg_usage u join o on o.id = u.device_id where u.user_id = p_uid and u.day = p_day and u.seconds > 0 and position('#' in u.app) = 0;
$$;
revoke all on function public._fg_away(uuid, uuid, date, boolean) from public, anon, authenticated;
grant execute on function public._fg_away(uuid, uuid, date, boolean) to service_role;
