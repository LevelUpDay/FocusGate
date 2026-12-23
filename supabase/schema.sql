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
  apps jsonb, apps_at timestamptz, incognito boolean, offline_alert_at timestamptz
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

create function public.fg_admin_me() returns text language sql stable security definer set search_path = 'public' as $$
  select case when _fg_admin() then 'ok' when exists (select 1 from fg_admins a join auth.users u on lower(u.email) = a.email where u.id = auth.uid()) then 'pending' else 'none' end $$;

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
