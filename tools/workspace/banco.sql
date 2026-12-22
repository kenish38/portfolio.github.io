-- ===== A área de trabalho (workspace/): o banco =====
-- Roda uma vez no SQL Editor do Supabase (o passo a passo está em tools/workspace/LIGAR.md). Pode rodar de novo quando
-- este arquivo mudar: nada do que o time escreveu é apagado. No fim, ele mostra o código do dono, para o primeiro acesso.
--
-- Quem entra: a página é pública, e a chave dela também (é assim que o Supabase funciona). Quem protege os dados é ESTE
-- arquivo: toda tabela tem Row Level Security, e todas as regras perguntam a mesma coisa, ws.is_member(): "esta pessoa está
-- na lista do time e não foi tirada?". Entrar com o Discord não basta; só um convite (ver "Convites") põe alguém na lista.
-- Quem não está na lista não lê nem grava nada, nem com a chave pública na mão. Testes: tools/workspace/testar-banco.js.

begin;

-- As funções de conferência ficam num schema à parte, que a API não publica.
create schema if not exists ws;
revoke all on schema ws from public, anon;
grant usage on schema ws to authenticated;

-- ---------- O time ----------
create table if not exists public.members (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  name       text not null default 'Sem nome' check (char_length(name) between 1 and 80),
  avatar     text check (avatar is null or avatar like 'https://cdn.discordapp.com/%'),
  role       text not null default 'member' check (role in ('owner', 'member')),
  active     boolean not null default true,        -- "tirar do time" só desliga: o nome continua no que a pessoa fez
  created_at timestamptz not null default now()
);

create or replace function ws.is_member() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = auth.uid() and active)
$$;
create or replace function ws.is_owner() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = auth.uid() and active and role = 'owner')
$$;

-- ---------- Convites ----------
-- O dono cria um código, que vale para uma pessoa só e por 7 dias. O banco guarda só o resumo (SHA-256) dele.
create table if not exists public.invites (
  id         uuid primary key default gen_random_uuid(),
  code_hash  text not null unique,
  role       text not null default 'member' check (role in ('owner', 'member')),
  created_by uuid references public.members (user_id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_by    uuid references public.members (user_id) on delete set null,
  used_at    timestamptz
);

-- ---------- Os projetos (os jogos) e o que cada um tem ----------
-- deleted_at: apagar manda para a Lixeira (o plano grátis do Supabase não tem backup); só o dono apaga de vez. As conferências
-- (check) recusam o que a página não saberia mostrar: uma linha torta de uma pessoa quebraria a tela do time inteiro.
create table if not exists public.projects (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 80),
  icon       text not null default '🎮' check (char_length(icon) between 1 and 16),
  about      text not null default '' check (char_length(about) <= 4000),
  links      jsonb not null default '[]' check (jsonb_typeof(links) = 'array' and octet_length(links::text) <= 20000 and not jsonb_path_exists(links, 'strict $[*] ? (@.type() != "object")')),   -- [{ id, name, url }]
  position   double precision not null default 0 check (position > -1e15 and position < 1e15),
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table if not exists public.goals (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 200),
  body       text not null default '' check (char_length(body) <= 8000),
  due        date,
  done       boolean not null default false,
  position   double precision not null default 0 check (position > -1e15 and position < 1e15),
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table if not exists public.tasks (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  goal_id    uuid references public.goals (id) on delete set null,
  title      text not null check (char_length(title) between 1 and 200),
  body       text not null default '' check (char_length(body) <= 8000),
  status     text not null default 'todo' check (status in ('todo', 'doing', 'review', 'done')),
  area       text not null default '' check (char_length(area) <= 24),
  priority   smallint not null default 0 check (priority between 0 and 2),
  assignee   uuid references public.members (user_id) on delete set null,
  due        date,
  position   double precision not null default 0 check (position > -1e15 and position < 1e15),
  done_by    uuid, done_at timestamptz,
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now(), deleted_at timestamptz
);
-- os itens de marcar dentro de uma tarefa: uma linha por item, para duas pessoas marcarem ao mesmo tempo sem uma apagar a outra
create table if not exists public.checks (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid not null references public.tasks (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 300),
  done       boolean not null default false,
  position   double precision not null default 0 check (position > -1e15 and position < 1e15),
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now()
);
-- as referências: imagens (no bucket privado "refs"), links e notas
create table if not exists public.refs (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  kind       text not null check (kind in ('image', 'link', 'note')),
  title      text not null default '' check (char_length(title) <= 200),
  body       text not null default '' check (char_length(body) <= 4000),
  url        text check (url is null or (char_length(url) <= 2000 and url ~* '^https?://')),
  path       text check (path is null or path ~ '^[0-9a-f-]{36}/[0-9a-z-]+\.(webp|jpg|png|gif)$'),
  thumb      text check (thumb is null or thumb ~ '^[0-9a-f-]{36}/[0-9a-z-]+\.(webp|jpg|png)$'),
  w          integer, h integer,
  tags       text[] not null default '{}' check (cardinality(tags) <= 8 and array_position(tags, null) is null and coalesce(array_ndims(tags), 1) = 1 and octet_length(array_to_string(tags, '')) <= 400),
  position   double precision not null default 0 check (position > -1e15 and position < 1e15),
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now(), deleted_at timestamptz
);
-- os documentos: aqui fica o que a lista mostra; o texto fica em doc_bodies, que só vai para quem abre o documento
create table if not exists public.docs (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title      text not null default '' check (char_length(title) <= 200),
  icon       text not null default '📄' check (char_length(icon) between 1 and 16),
  version    integer not null default 0,
  position   double precision not null default 0 check (position > -1e15 and position < 1e15),
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table if not exists public.doc_bodies (
  doc_id  uuid primary key references public.docs (id) on delete cascade,
  version integer not null default 0,
  blocks  jsonb not null default '[]' check (jsonb_typeof(blocks) = 'array' and octet_length(blocks::text) <= 1500000)
);
create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid references public.tasks (id) on delete cascade,
  ref_id     uuid references public.refs (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 4000),
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now(),
  check (num_nonnulls(task_id, ref_id) = 1)
);
create index if not exists tasks_project on public.tasks (project_id);
create index if not exists tasks_goal on public.tasks (goal_id);
create index if not exists tasks_assignee on public.tasks (assignee);
create index if not exists goals_project on public.goals (project_id);
create index if not exists refs_project on public.refs (project_id);
create index if not exists docs_project on public.docs (project_id);
create index if not exists checks_task on public.checks (task_id);
create index if not exists comments_task on public.comments (task_id);
create index if not exists comments_ref on public.comments (ref_id);

-- Quem fez e quando: quem diz é o banco, nunca a página (ninguém assina com o nome de outra pessoa).
create or replace function ws.stamp() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by); new.created_at := now();
  else
    new.id := old.id; new.created_by := old.created_by; new.created_at := old.created_at;
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  -- a hora de verdade, e sempre depois da anterior: a página ignora o que parece mais velho do que o que ela já tem
  new.updated_at := case when tg_op = 'UPDATE' then greatest(clock_timestamp(), old.updated_at + interval '1 millisecond') else clock_timestamp() end;
  return new;
end $$;
create or replace function ws.stamp_done() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.done_at := now(); new.done_by := auth.uid();
  elsif new.status = 'done' then new.done_at := old.done_at; new.done_by := old.done_by;
  else new.done_at := null; new.done_by := null; end if;
  return new;
end $$;
-- um projeto inteiro só vai para a Lixeira (e só volta dela) pelo dono
create or replace function ws.guard_project() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.deleted_at is distinct from old.deleted_at and not ws.is_owner() then
    raise exception 'Só o dono apaga ou recupera um projeto.' using errcode = '42501';
  end if;
  return new;
end $$;
-- o arquivo de uma referência não muda depois de criada (trocar o endereço deixaria a imagem original perdida)
create or replace function ws.guard_ref() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.kind := old.kind; new.path := old.path; new.thumb := old.thumb; return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['projects', 'goals', 'tasks', 'checks', 'refs', 'docs', 'comments'] loop
    execute format('drop trigger if exists stamp on public.%I', t);
    execute format('create trigger stamp before insert or update on public.%I for each row execute function ws.stamp()', t);
  end loop;
end $$;
drop trigger if exists stamp_done on public.tasks;
create trigger stamp_done before insert or update on public.tasks for each row execute function ws.stamp_done();
drop trigger if exists guard_project on public.projects;
create trigger guard_project before update on public.projects for each row execute function ws.guard_project();
drop trigger if exists guard_ref on public.refs;
create trigger guard_ref before update on public.refs for each row execute function ws.guard_ref();

-- ---------- As regras de acesso ----------
-- Primeiro tira tudo de todo mundo (o Supabase dá permissão sozinho em tabela nova); depois dá só o necessário a quem entrou.
do $$
declare t text;
begin
  foreach t in array array['members', 'invites', 'projects', 'goals', 'tasks', 'checks', 'refs', 'docs', 'doc_bodies', 'comments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
  -- o conteúdo: o time lê, cria e muda; apagar de vez é só do dono
  foreach t in array array['projects', 'goals', 'tasks', 'refs', 'docs', 'checks', 'comments'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists team_read on public.%I', t);
    execute format('create policy team_read on public.%I for select to authenticated using ((select ws.is_member()))', t);
    execute format('drop policy if exists team_add on public.%I', t);
    execute format('create policy team_add on public.%I for insert to authenticated with check ((select ws.is_member()))', t);
    execute format('drop policy if exists team_edit on public.%I', t);
    execute format('drop policy if exists team_delete on public.%I', t);
    if t = 'comments' then      -- um comentário é de quem escreveu: só a pessoa muda; ela ou o dono apaga
      execute 'create policy team_edit on public.comments for update to authenticated using ((select ws.is_member()) and created_by = (select auth.uid())) with check ((select ws.is_member()))';
      execute 'create policy team_delete on public.comments for delete to authenticated using (((select ws.is_member()) and created_by = (select auth.uid())) or (select ws.is_owner()))';
    else
      execute format('create policy team_edit on public.%I for update to authenticated using ((select ws.is_member())) with check ((select ws.is_member()))', t);
      execute format('create policy team_delete on public.%I for delete to authenticated using ((select %s))', t, case when t = 'checks' then 'ws.is_member()' else 'ws.is_owner()' end);
    end if;
  end loop;
end $$;
grant select on public.doc_bodies to authenticated;      -- gravar, só por save_doc
drop policy if exists team_read on public.doc_bodies;
create policy team_read on public.doc_bodies for select to authenticated using ((select ws.is_member()));
grant select on public.members to authenticated;         -- mudar, só por enter, use_invite e set_member
drop policy if exists team_read on public.members;
create policy team_read on public.members for select to authenticated using ((select ws.is_member()));
grant select (id, role, created_by, created_at, expires_at, used_by, used_at), delete on public.invites to authenticated;   -- o resumo do código não sai
drop policy if exists owner_read on public.invites;
create policy owner_read on public.invites for select to authenticated using ((select ws.is_owner()));
drop policy if exists owner_delete on public.invites;
create policy owner_delete on public.invites for delete to authenticated using ((select ws.is_owner()));

-- ---------- O que a página chama ----------
create or replace function ws.new_code(p_role text, p_by uuid) returns text language plpgsql security definer set search_path = '' as $$
declare h text := upper(replace(gen_random_uuid()::text, '-', '')); c text := substr(h, 1, 12) || substr(h, 29, 4);      -- 64 bits sorteados
begin
  insert into public.invites (code_hash, role, created_by) values (encode(sha256(convert_to(c, 'UTF8')), 'hex'), p_role, p_by);
  return substr(c, 1, 4) || '-' || substr(c, 5, 4) || '-' || substr(c, 9, 4) || '-' || substr(c, 13, 4);
end $$;
revoke all on function ws.new_code(text, uuid) from public, anon, authenticated;

-- o convite é sempre de membro; virar dono, só por set_member
create or replace function public.create_invite() returns text language plpgsql security definer set search_path = '' as $$
begin
  if not ws.is_owner() then raise exception 'Só o dono convida.' using errcode = '42501'; end if;
  return ws.new_code('member', auth.uid());
end $$;

-- o nome e a foto vêm da identidade do Discord (que a pessoa não consegue mudar por aqui), e não do perfil editável
create or replace function ws.discord_name(p uuid) returns text language sql stable security definer set search_path = '' as $$
  select left(coalesce((select coalesce(nullif(identity_data -> 'custom_claims' ->> 'global_name', ''), nullif(identity_data ->> 'full_name', ''), nullif(identity_data ->> 'name', ''))
    from auth.identities where user_id = p and provider = 'discord' limit 1), 'Sem nome'), 80)
$$;
create or replace function ws.discord_avatar(p uuid) returns text language sql stable security definer set search_path = '' as $$
  select identity_data ->> 'avatar_url' from auth.identities
  where user_id = p and provider = 'discord' and identity_data ->> 'avatar_url' like 'https://cdn.discordapp.com/%' limit 1
$$;
revoke all on function ws.discord_name(uuid), ws.discord_avatar(uuid) from public, anon, authenticated;

-- usar um convite: a mesma linha não serve para duas pessoas, mesmo que cliquem juntas
create or replace function public.use_invite(p_code text) returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r text; c text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'));
begin
  if me is null then raise exception 'Entre primeiro.' using errcode = '42501'; end if;
  if ws.is_member() then return true; end if;
  update public.invites set used_at = now() where code_hash = encode(sha256(convert_to(c, 'UTF8')), 'hex') and used_at is null and expires_at > now() returning role into r;
  if r is null then return false; end if;
  insert into public.members (user_id, name, avatar, role) values (me, ws.discord_name(me), ws.discord_avatar(me), r)
    on conflict (user_id) do update set active = true, role = excluded.role, name = excluded.name, avatar = excluded.avatar;
  update public.invites set used_by = me where code_hash = encode(sha256(convert_to(c, 'UTF8')), 'hex');
  return true;
end $$;

-- ao abrir a página: quem sou eu no time (nada, se não estiver nele); aproveita e atualiza o nome e a foto do Discord
create or replace function public.enter() returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); m public.members;
begin
  if not ws.is_member() then return null; end if;
  update public.members set name = ws.discord_name(me), avatar = ws.discord_avatar(me)
    where user_id = me and (name, avatar) is distinct from (ws.discord_name(me), ws.discord_avatar(me));
  select * into m from public.members where user_id = me;
  return to_jsonb(m);
end $$;

-- o dono muda o papel de alguém, tira do time ou põe de volta; sempre sobra um dono
create or replace function public.set_member(p_user uuid, p_role text, p_active boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not ws.is_owner() then raise exception 'Só o dono mexe no time.' using errcode = '42501'; end if;
  perform 1 from public.members where role = 'owner' and active for update;
  update public.members set role = p_role, active = p_active where user_id = p_user;
  -- quem deixa de ser dono leva junto os convites que fez e ninguém usou (senão voltaria por um que guardou)
  if not p_active or p_role <> 'owner' then delete from public.invites where created_by = p_user and used_at is null; end if;
  if not exists (select 1 from public.members where role = 'owner' and active) then
    raise exception 'O time precisa de pelo menos um dono.' using errcode = 'P0001';
  end if;
end $$;

-- gravar um documento: só se ninguém gravou no meio (p_base é a versão que a página tinha). Se gravou, devolve a versão de
-- agora, e a página junta as duas, bloco por bloco (merge, em js/workspace-doc.js), e tenta de novo.
create or replace function public.save_doc(p_doc uuid, p_base integer, p_blocks jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v integer; b jsonb;
begin
  if not ws.is_member() then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  if exists (select 1 from jsonb_array_elements(p_blocks) e where jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'id') is distinct from 'string' or jsonb_typeof(e -> 'x') is distinct from 'string') then
    raise exception 'Um bloco do documento está torto.' using errcode = '22023';
  end if;
  insert into public.doc_bodies (doc_id) values (p_doc) on conflict do nothing;
  select version, blocks into v, b from public.doc_bodies where doc_id = p_doc for update;
  if v <> p_base then return jsonb_build_object('ok', false, 'version', v, 'blocks', b); end if;
  update public.doc_bodies set blocks = p_blocks, version = v + 1 where doc_id = p_doc;
  update public.docs set version = v + 1 where id = p_doc;       -- é por aqui que os outros ficam sabendo
  return jsonb_build_object('ok', true, 'version', v + 1);
end $$;

-- o sinal de vida que a conferência diária do site manda (tools/workspace/acordar.js): sem uso, o plano grátis pausa o projeto
create or replace function public.ping() returns integer language sql stable security definer set search_path = '' as $$ select count(*)::integer * 0 + 1 from public.members $$;

revoke all on function public.create_invite(), public.use_invite(text), public.enter(), public.set_member(uuid, text, boolean), public.save_doc(uuid, integer, jsonb), public.ping() from public, anon, authenticated;
grant execute on function public.create_invite(), public.use_invite(text), public.enter(), public.set_member(uuid, text, boolean), public.save_doc(uuid, integer, jsonb) to authenticated;
grant execute on function public.ping() to anon, authenticated;
revoke all on function ws.is_member(), ws.is_owner(), ws.stamp(), ws.stamp_done(), ws.guard_project(), ws.guard_ref() from public, anon;
grant execute on function ws.is_member(), ws.is_owner() to authenticated;

-- ---------- As imagens das referências ----------
-- Um bucket privado: cada imagem só abre por um endereço assinado, que vale 1 dia e só quem está no time consegue pedir.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('refs', 'refs', false, 10485760, array['image/webp', 'image/jpeg', 'image/png', 'image/gif'])
  on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists ws_read on storage.objects;
create policy ws_read on storage.objects for select to authenticated using (bucket_id = 'refs' and (select ws.is_member()));
drop policy if exists ws_add on storage.objects;
create policy ws_add on storage.objects for insert to authenticated with check (bucket_id = 'refs' and (select ws.is_member()) and name ~ '^[0-9a-f-]{36}/[0-9a-z-]+\.(webp|jpg|png|gif)$');
drop policy if exists ws_delete on storage.objects;
create policy ws_delete on storage.objects for delete to authenticated using (bucket_id = 'refs' and (select ws.is_owner()));

-- ---------- Ao vivo ----------
-- As mudanças destas tabelas chegam na hora a quem está com a página aberta (o Supabase confere as mesmas regras de leitura).
do $$
declare t text;
begin
  foreach t in array array['members', 'projects', 'goals', 'tasks', 'checks', 'refs', 'docs', 'comments'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------- O primeiro acesso ----------
-- Enquanto não houver um dono, cada vez que este arquivo roda sai um código novo (o anterior para de valer).
create or replace function ws.first_code() returns text language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.members where role = 'owner' and active) then return 'O banco foi atualizado. O dono já está cadastrado.'; end if;
  delete from public.invites where role = 'owner' and used_at is null;
  return ws.new_code('owner', null);
end $$;
revoke all on function ws.first_code() from public, anon, authenticated;

commit;

select ws.first_code() as "SEU CÓDIGO DE DONO (copie: ele vale 7 dias)";
