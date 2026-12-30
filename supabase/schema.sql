-- Raf Arkadaşı — Supabase PostgreSQL Schema, RLS Policies, Realtime & RPCs
-- Paste and run this file in the Supabase SQL Editor.

create extension if not exists pgcrypto;

-- 1. Helper: Generate KITAP-XXXX code
create or replace function public.generate_invite_code()
returns text
language plpgsql
as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i int;
begin
  for i in 1..4 loop
    result := result || substr(chars, floor(random() * length(chars) + 1)::int, 1);
  end loop;
  return 'KITAP-' || result;
end;
$$;

-- 2. Tables
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  avatar text not null default '📚',
  bio text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.servers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  descr text not null default '',
  icon text not null default '📚',
  code text not null unique default public.generate_invite_code(),
  owner uuid not null references public.profiles(id) on delete cascade,
  anyone_add boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  server_id uuid not null references public.servers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (server_id, user_id)
);

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  owner uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  author text not null,
  category text not null default 'Genel',
  pages integer check (pages is null or pages > 0),
  descr text not null default '',
  cover text not null default '',
  cond text not null default 'Çok İyi' check (cond in ('Yeni', 'Çok İyi', 'Hafif Yıpranmış', 'Notlu')),
  status text not null default 'Müsait' check (status in ('Müsait', 'Ödünç Verildi')),
  created_at timestamptz not null default now()
);

create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  borrower_id uuid not null references public.profiles(id) on delete cascade,
  due date not null,
  created_at timestamptz not null default now(),
  returned_at timestamptz
);

create table if not exists public.queue (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (book_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.wishes (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  author text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (book_id, user_id)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('loan', 'return', 'queue', 'reminder', 'message', 'member')),
  title text not null,
  body text not null,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists notifications_dedupe_idx
  on public.notifications (user_id, dedupe_key)
  where dedupe_key is not null;

-- 3. Membership helper (avoids recursive RLS)
create or replace function public.is_server_member(p_server_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.members m
    where m.server_id = p_server_id and m.user_id = auth.uid()
  );
$$;

-- 4. Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.servers enable row level security;
alter table public.members enable row level security;
alter table public.books enable row level security;
alter table public.loans enable row level security;
alter table public.queue enable row level security;
alter table public.messages enable row level security;
alter table public.wishes enable row level security;
alter table public.reviews enable row level security;
alter table public.notifications enable row level security;

-- Profiles policies
create policy "profiles_select_authenticated" on public.profiles
  for select using (
    id = auth.uid()
    or exists (
      select 1 from public.members m1
      join public.members m2 on m1.server_id = m2.server_id
      where m1.user_id = auth.uid() and m2.user_id = profiles.id
    )
  );
create policy "profiles_insert_own" on public.profiles
  for insert with check (id = auth.uid());
create policy "profiles_update_own" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Servers policies
create policy "servers_select_member" on public.servers
  for select using (public.is_server_member(id));
create policy "servers_update_owner" on public.servers
  for update using (owner = auth.uid()) with check (owner = auth.uid());
create policy "servers_delete_owner" on public.servers
  for delete using (owner = auth.uid());

-- Members policies
create policy "members_select_same_server" on public.members
  for select using (public.is_server_member(server_id));
create policy "members_delete_owner_or_self" on public.members
  for delete using (
    user_id = auth.uid()
    or exists (
      select 1 from public.servers s
      where s.id = members.server_id and s.owner = auth.uid()
    )
  );

-- Books policies
create policy "books_select_member" on public.books
  for select using (public.is_server_member(server_id));
create policy "books_insert_allowed" on public.books
  for insert with check (
    owner = auth.uid()
    and public.is_server_member(server_id)
    and exists (
      select 1 from public.servers s
      where s.id = books.server_id
        and (s.anyone_add = true or s.owner = auth.uid())
    )
  );
create policy "books_update_owner" on public.books
  for update using (owner = auth.uid() and public.is_server_member(server_id));
create policy "books_delete_owner" on public.books
  for delete using (owner = auth.uid() and public.is_server_member(server_id));

-- Loans policies
create policy "loans_select_member" on public.loans
  for select using (public.is_server_member(server_id));

-- Queue policies
create policy "queue_select_member" on public.queue
  for select using (public.is_server_member(server_id));
create policy "queue_insert_self" on public.queue
  for insert with check (
    user_id = auth.uid()
    and public.is_server_member(server_id)
  );
create policy "queue_delete_self" on public.queue
  for delete using (user_id = auth.uid());

-- Messages policies (private to sender/receiver within server)
create policy "messages_select_party" on public.messages
  for select using (
    public.is_server_member(server_id)
    and (sender_id = auth.uid() or receiver_id = auth.uid())
  );
create policy "messages_insert_sender" on public.messages
  for insert with check (
    sender_id = auth.uid()
    and public.is_server_member(server_id)
  );
create policy "messages_update_read" on public.messages
  for update using (receiver_id = auth.uid()) with check (receiver_id = auth.uid());

-- Wishes policies
create policy "wishes_select_member" on public.wishes
  for select using (public.is_server_member(server_id));
create policy "wishes_insert_self" on public.wishes
  for insert with check (user_id = auth.uid() and public.is_server_member(server_id));
create policy "wishes_delete_self" on public.wishes
  for delete using (user_id = auth.uid());

-- Reviews policies (only borrowers who returned the book can insert/update)
create policy "reviews_select_member" on public.reviews
  for select using (public.is_server_member(server_id));
create policy "reviews_insert_verified_borrower" on public.reviews
  for insert with check (
    user_id = auth.uid()
    and public.is_server_member(server_id)
    and exists (
      select 1 from public.loans l
      where l.book_id = reviews.book_id
        and l.borrower_id = auth.uid()
        and l.returned_at is not null
    )
  );
create policy "reviews_update_own" on public.reviews
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Notifications policies (strictly own notifications)
create policy "notifications_select_own" on public.notifications
  for select using (user_id = auth.uid());
create policy "notifications_update_own" on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 5. Profile auto-creation trigger on Auth signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, avatar, bio)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1)),
    coalesce(nullif(new.raw_user_meta_data->>'avatar', ''), '📚'),
    ''
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 6. RPC Functions
create or replace function public.create_server(
  p_name text,
  p_descr text default '',
  p_icon text default '📚',
  p_anyone_add boolean default true
)
returns public.servers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_server public.servers;
begin
  if v_uid is null then
    raise exception 'Oturum açmanız gerekiyor.';
  end if;
  if length(trim(p_name)) < 2 then
    raise exception 'Sunucu adı en az 2 karakter olmalıdır.';
  end if;

  loop
    v_code := public.generate_invite_code();
    exit when not exists (select 1 from public.servers where code = v_code);
  end loop;

  insert into public.servers (name, descr, icon, code, owner, anyone_add)
  values (trim(p_name), trim(coalesce(p_descr, '')), coalesce(nullif(p_icon, ''), '📚'), v_code, v_uid, p_anyone_add)
  returning * into v_server;

  insert into public.members (server_id, user_id) values (v_server.id, v_uid);
  return v_server;
end;
$$;

create or replace function public.join_server(p_code text)
returns public.servers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_server public.servers;
begin
  if v_uid is null then
    raise exception 'Oturum açmanız gerekiyor.';
  end if;

  select * into v_server
  from public.servers
  where upper(code) = upper(trim(p_code));

  if v_server.id is null then
    raise exception 'Bu davet koduyla eşleşen sunucu bulunamadı.';
  end if;

  insert into public.members (server_id, user_id)
  values (v_server.id, v_uid)
  on conflict do nothing;

  return v_server;
end;
$$;

create or replace function public.new_code(p_server_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
begin
  if not exists (
    select 1 from public.servers where id = p_server_id and owner = v_uid
  ) then
    raise exception 'Yalnızca sunucu kurucusu davet kodunu yenileyebilir.';
  end if;

  loop
    v_code := public.generate_invite_code();
    exit when not exists (select 1 from public.servers where code = v_code);
  end loop;

  update public.servers set code = v_code where id = p_server_id;
  return v_code;
end;
$$;

create or replace function public.seed_demo()
returns public.servers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_server public.servers;
begin
  if v_uid is null then
    raise exception 'Oturum açmanız gerekiyor.';
  end if;

  v_server := public.create_server(
    'Örnek Mahalle Kitaplığı',
    'Klasik ve çağdaş Türk edebiyatından seçkin kitapları komşularla paylaştığımız örnek raf.',
    '🏡',
    true
  );

  insert into public.books (server_id, owner, title, author, category, pages, descr, cond, status)
  values
    (v_server.id, v_uid, 'Kürk Mantolu Madonna', 'Sabahattin Ali', 'Roman', 160, 'Raif Efendi ile Maria Puder''in zamansız hikayesi.', 'Çok İyi', 'Müsait'),
    (v_server.id, v_uid, 'Saatleri Ayarlama Enstitüsü', 'Ahmet Hamdi Tanpınar', 'Roman', 382, 'Doğu ve Batı arasında sıkışan modernleşmenin ince ironisi.', 'Yeni', 'Müsait'),
    (v_server.id, v_uid, 'İnce Memed', 'Yaşar Kemal', 'Roman', 436, 'Toroslar''da adalet arayışının destansı anlatısı.', 'Hafif Yıpranmış', 'Müsait');

  insert into public.wishes (server_id, user_id, title, author, note)
  values (v_server.id, v_uid, 'Tutunamayanlar', 'Oğuz Atay', 'Bu kitabı ödünç verebilecek biri var mı?');

  return v_server;
end;
$$;

create or replace function public.lend(
  p_book_id uuid,
  p_borrower_id uuid,
  p_due date
)
returns public.loans
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_book public.books;
  v_loan public.loans;
begin
  select * into v_book from public.books where id = p_book_id for update;
  if v_book.id is null or v_book.owner <> v_uid then
    raise exception 'Bu kitabı yalnızca sahibi ödünç verebilir.';
  end if;
  if v_book.status <> 'Müsait' then
    raise exception 'Bu kitap zaten ödünç verilmiş.';
  end if;
  if p_due < current_date then
    raise exception 'Teslim tarihi bugünden önce olamaz.';
  end if;
  if not exists (
    select 1 from public.members where server_id = v_book.server_id and user_id = p_borrower_id
  ) then
    raise exception 'Seçilen kullanıcı bu sunucunun üyesi değil.';
  end if;

  update public.books set status = 'Ödünç Verildi' where id = p_book_id;

  insert into public.loans (server_id, book_id, owner_id, borrower_id, due)
  values (v_book.server_id, p_book_id, v_uid, p_borrower_id, p_due)
  returning * into v_loan;

  delete from public.queue where book_id = p_book_id and user_id = p_borrower_id;

  insert into public.notifications (server_id, user_id, kind, title, body)
  values (
    v_book.server_id,
    p_borrower_id,
    'loan',
    'Ödünç kitap verildi',
    '"' || v_book.title || '" kitabı size ödünç verildi. Teslim tarihi: ' || to_char(p_due, 'DD.MM.YYYY')
  );

  return v_loan;
end;
$$;

create or replace function public.give_back(p_book_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_book public.books;
  v_loan public.loans;
  v_next uuid;
begin
  select * into v_book from public.books where id = p_book_id for update;
  if v_book.id is null or v_book.owner <> v_uid then
    raise exception 'İade işlemini yalnızca kitap sahibi onaylayabilir.';
  end if;

  select * into v_loan from public.loans
  where book_id = p_book_id and returned_at is null
  order by created_at desc limit 1;

  if v_loan.id is not null then
    update public.loans set returned_at = now() where id = v_loan.id;
  end if;

  update public.books set status = 'Müsait' where id = p_book_id;

  select user_id into v_next
  from public.queue
  where book_id = p_book_id
  order by created_at asc
  limit 1;

  if v_next is not null then
    insert into public.notifications (server_id, user_id, kind, title, body)
    values (
      v_book.server_id,
      v_next,
      'queue',
      'Sıra size geldi!',
      '"' || v_book.title || '" kitabı iade edildi ve şu an müsait. Kitap sahibine mesaj atabilirsiniz.'
    );
  end if;
end;
$$;

create or replace function public.remind(p_server_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer := 0;
  r record;
  v_key_owner text;
  v_key_borrower text;
  v_msg text;
begin
  if not public.is_server_member(p_server_id) then
    return 0;
  end if;

  for r in
    select l.*, b.title, (l.due - current_date) as days_left
    from public.loans l
    join public.books b on b.id = l.book_id
    where l.server_id = p_server_id
      and l.returned_at is null
      and (l.due - current_date) <= 2
  loop
    if r.days_left < 0 then
      v_msg := '"' || r.title || '" kitabının teslim tarihi ' || abs(r.days_left) || ' gün gecikti.';
    elsif r.days_left = 0 then
      v_msg := '"' || r.title || '" kitabının teslim günü bugün.';
    else
      v_msg := '"' || r.title || '" kitabının teslimine ' || r.days_left || ' gün kaldı.';
    end if;

    v_key_borrower := 'rem-' || r.id || '-' || current_date || '-b';
    v_key_owner := 'rem-' || r.id || '-' || current_date || '-o';

    insert into public.notifications (server_id, user_id, kind, title, body, dedupe_key)
    values (p_server_id, r.borrower_id, 'reminder', 'Teslim hatırlatması', v_msg, v_key_borrower)
    on conflict do nothing;

    if found then v_count := v_count + 1; end if;

    insert into public.notifications (server_id, user_id, kind, title, body, dedupe_key)
    values (p_server_id, r.owner_id, 'reminder', 'Ödünç hatırlatması', v_msg, v_key_owner)
    on conflict do nothing;

    if found then v_count := v_count + 1; end if;
  end loop;

  return v_count;
end;
$$;

-- 7. Realtime publication
alter publication supabase_realtime add table
  public.servers,
  public.members,
  public.books,
  public.loans,
  public.queue,
  public.messages,
  public.wishes,
  public.reviews,
  public.notifications;
