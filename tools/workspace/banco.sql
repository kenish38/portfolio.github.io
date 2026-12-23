-- ===== A área de trabalho (workspace/): o banco =====
-- Roda uma vez no SQL Editor do Supabase (o passo a passo está em tools/workspace/LIGAR.md). Pode rodar de novo quando
-- este arquivo mudar: nada do que o time escreveu é apagado. No fim, ele mostra o código do dono, para o primeiro acesso.
--
-- Quem entra: a página é pública, e a chave dela também (é assim que o Supabase funciona). Quem protege os dados é ESTE
-- arquivo: toda tabela tem Row Level Security, e todas as regras perguntam a mesma coisa, ws.is_member(): "esta pessoa está
-- na lista do time e não foi tirada?". Entrar com o Discord não basta; só um convite (ver "Convites") põe alguém na lista.
-- Quem não está na lista não lê nem grava nada, nem com a chave pública na mão. Testes: tools/workspace/testar-banco.js.

begin;

-- A primeira versão deste arquivo (22/12/2026) não tinha perfis nem aceite de tarefa, e nunca chegou a ser ligada à página.
-- Se ela foi rodada, as tabelas estão vazias e dão lugar às novas; se alguém já tiver entrado, nada é tocado e o arquivo para aqui.
do $$
begin
  if to_regclass('public.members') is not null and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'members' and column_name = 'areas') then
    if exists (select 1 from public.members) then raise exception 'Este banco tem dados da primeira versão. Nada foi mudado: mande esta mensagem para o Claude.'; end if;
    drop table if exists public.comments, public.doc_bodies, public.docs, public.refs, public.checks, public.tasks, public.goals, public.projects, public.invites, public.members;
  end if;
end $$;

-- As funções de conferência ficam num schema à parte, que a API não publica.
create schema if not exists ws;
revoke all on schema ws from public, anon;
grant usage on schema ws to authenticated;

-- ---------- O time ----------
-- as funções do time (Builder, Scripter...), cada uma com a sua cor: quem entra escolhe a sua no perfil, ou cria uma
create table if not exists public.areas (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 30),
  color      text not null check (color ~ '^#[0-9a-f]{6}$'),
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now()
);
create unique index if not exists areas_name on public.areas (lower(name));
create table if not exists public.members (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  name       text not null default 'Sem nome' check (char_length(name) between 1 and 80),        -- o do perfil, que a pessoa escolhe
  discord    text not null default '' check (char_length(discord) <= 80),                        -- o do Discord, que o banco confere a cada entrada
  areas      uuid[] not null default '{}' check (cardinality(areas) <= 6),                       -- as funções dela (areas.id)
  profile    boolean not null default false,                                                    -- já fez o perfil?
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
-- a pessoa está no time e é desta função? (sem função: basta estar no time)
create or replace function ws.has_area(p_user uuid, p_area uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = p_user and active and (p_area is null or p_area = any (areas)))
$$;
-- as imagens de uma mensagem ou atualização: até 8, cada uma { path, thumb, w, h } no bucket privado
create or replace function ws.good_images(p jsonb) returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) <> 'array' then false when jsonb_array_length(p) > 8 then false else not exists (select 1 from jsonb_array_elements(p) e
    where coalesce(e ->> 'path', '') !~ '^[0-9a-f-]{36}/[0-9a-z-]+\.(webp|jpg|png|gif)$' or coalesce(e ->> 'thumb', '') !~ '^[0-9a-f-]{36}/[0-9a-z-]+\.(webp|jpg|png)$') end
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
  game_url   text check (game_url is null or (char_length(game_url) <= 500 and game_url ~* '^https?://')),      -- o link do jogo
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
  area_id    uuid references public.areas (id) on delete set null,
  priority   smallint not null default 0 check (priority between 0 and 2),
  assignee   uuid references public.members (user_id) on delete set null,
  due        date,
  -- O aceite (ver ws.guard_task e answer_task): none, ninguém para aceitar; wait, esperando; yes, aceita; change, pediram
  -- alteração (ask_note e ask_due dizem o quê). due_base é o prazo combinado, guardado no aceite.
  answer     text not null default 'none' check (answer in ('none', 'wait', 'yes', 'change')),
  accepted_by uuid, accepted_at timestamptz,
  ask_by     uuid, ask_note text not null default '' check (char_length(ask_note) <= 2000), ask_due date,
  due_base   date,
  base_by    uuid,                                 -- quem combinou esse prazo (vazio: é o prazo que foi mandado)
  refs       uuid[] not null default '{}' check (cardinality(refs) <= 20),       -- as referências (refs.id) que vão com ela
  position   double precision not null default 0 check (position > -1e15 and position < 1e15),
  done_by    uuid, done_at timestamptz,
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now(), deleted_at timestamptz
);
alter table public.tasks add column if not exists base_by uuid;      -- para um banco feito antes desta coluna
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
-- as mensagens de uma tarefa ou referência; numa tarefa, também o andamento (progress, finish, com imagens) e o que
-- aconteceu com ela (accept, change, agree, again, extend), que só o banco escreve
create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid references public.tasks (id) on delete cascade,
  ref_id     uuid references public.refs (id) on delete cascade,
  kind       text not null default 'comment' check (kind in ('comment', 'progress', 'finish', 'accept', 'change', 'agree', 'again', 'extend')),
  body       text not null default '' check (char_length(body) <= 4000),
  images     jsonb not null default '[]' check (ws.good_images(images)),
  data       jsonb not null default '{}',
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now(),
  check (num_nonnulls(task_id, ref_id) = 1), check (kind = 'comment' or task_id is not null), check (kind not in ('comment', 'progress') or body <> '' or images <> '[]')
);
-- As reuniões: quem marca propõe alguns horários (slots: [{ id, at }]), cada um diz quais pode, e quem marcou fecha um
-- (chosen). Com um horário fechado, os votos continuam valendo: quem não puder mais avisa ou pede para remarcar (note).
create or replace function ws.good_slots(p jsonb, p_chosen text) returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) <> 'array' then false when jsonb_array_length(p) not between 1 and 6 then false
    when exists (select 1 from jsonb_array_elements(p) e where jsonb_typeof(e -> 'id') is distinct from 'string' or coalesce(e ->> 'id', '') !~ '^[0-9a-z-]{1,40}$'
      or coalesce(e ->> 'at', '') !~ '^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?Z$') then false
    else p_chosen is null or exists (select 1 from jsonb_array_elements(p) e where e ->> 'id' = p_chosen) end
$$;
create table if not exists public.meetings (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete set null,
  title      text not null check (char_length(title) between 1 and 200),
  body       text not null default '' check (char_length(body) <= 4000),
  slots      jsonb not null, chosen text,
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now(), deleted_at timestamptz,
  check (ws.good_slots(slots, chosen))
);
create table if not exists public.votes (
  id         uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  yes        text[] not null default '{}' check (cardinality(yes) <= 12 and array_position(yes, null) is null),       -- os horários (slots.id) em que a pessoa pode
  nope       text[] not null default '{}' check (cardinality(nope) <= 12 and array_position(nope, null) is null),     -- e em que não pode
  note       text not null default '' check (char_length(note) <= 500),                                                -- o pedido para remarcar
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now(),
  unique (meeting_id, created_by)
);
-- o que foi atualizado no jogo: só o dono publica, o time inteiro lê
create table if not exists public.news (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 200),
  body       text not null default '' check (char_length(body) <= 8000),
  images     jsonb not null default '[]' check (ws.good_images(images)),
  created_by uuid, created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now(), deleted_at timestamptz
);
create index if not exists tasks_project on public.tasks (project_id);
create index if not exists news_project on public.news (project_id);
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
-- As regras de uma tarefa, para quem muda a linha direto (answer_task, embaixo, tem as próprias):
--   dada a uma função, espera o aceite de alguém dela; dada a uma pessoa, o dela; quem pega para si já aceitou;
--   só dá para dar a uma pessoa que é daquela função;
--   começar a fazer é aceitar; quem não pode aceitar não começa (o dono pode mudar a situação de qualquer uma);
--   o prazo de uma tarefa dada a alguém é de quem criou a tarefa e do dono; quem a recebeu pede outro (change) ou, depois de
--   aceitar, estende (extend);
--   due_base é o prazo combinado: o de quando a tarefa foi aceita, por quem a aceitou (base_by). Um prazo depois dele aparece
--   como estendido. Largar a tarefa e pegar de novo não o apaga; outra pessoa que a aceite combina o prazo de agora.
create or replace function ws.agreed(p_base date, p_by uuid, p_user uuid, p_due date) returns date language sql immutable set search_path = '' as $$
  select case when p_base is not null and (p_by is null or p_by = p_user) then p_base else p_due end
$$;
create or replace function ws.guard_task() returns trigger language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); boss boolean;
begin
  if current_setting('ws.answering', true) = '1' then return new; end if;
  boss := me is null or ws.is_owner() or tg_op = 'INSERT' or old.created_by is not distinct from me;
  if tg_op = 'UPDATE' and new.due is distinct from old.due and not boss and old.answer <> 'none' then
    raise exception '%', case when old.answer = 'yes' and old.assignee = me then 'Para mudar o prazo desta tarefa, use Estender o prazo ou Precisa de alteração.' when old.answer = 'yes' then 'Só quem está com a tarefa, quem a criou ou o dono muda o prazo dela.'
      else 'Para mudar o prazo desta tarefa, use Precisa de alteração.' end using errcode = 'P0001';
  end if;
  -- uma tarefa sem ninguém pode ter a data trocada por qualquer um: para quem a pegar, vale o combinado de antes
  if tg_op = 'UPDATE' and new.due is distinct from old.due and not boss then new.base_by := null; end if;
  if tg_op = 'INSERT' or new.assignee is distinct from old.assignee or new.area_id is distinct from old.area_id then
    if tg_op = 'UPDATE' and new.assignee is not distinct from old.assignee and not ws.has_area(new.assignee, new.area_id) then new.assignee := null; end if;
    if new.assignee is not null and not ws.has_area(new.assignee, new.area_id) then raise exception 'Essa pessoa não é dessa função.' using errcode = 'P0001'; end if;
    if tg_op = 'INSERT' or new.assignee is null or new.assignee is distinct from old.assignee then
      new.answer := case when new.assignee is null and new.area_id is null then 'none' when new.assignee = me then 'yes' else 'wait' end;
      new.accepted_by := case when new.answer = 'yes' then me end; new.accepted_at := case when new.answer = 'yes' then now() end;
      new.ask_by := null; new.ask_note := ''; new.ask_due := null;
      if boss then new.due_base := null; new.base_by := null;
      elsif old.answer <> 'none' then new.due_base := least(old.due_base, old.due); end if;
      if new.answer = 'yes' then new.due_base := ws.agreed(new.due_base, new.base_by, me, new.due); new.base_by := me; end if;
      if new.answer = 'wait' and new.status in ('doing', 'review') then new.status := 'todo'; end if;
      return new;
    end if;
  end if;
  if new.due is distinct from old.due and boss then
    if new.answer in ('none', 'wait') or (new.answer = 'change' and new.accepted_by is null) then new.due_base := null; new.base_by := null;      -- o próximo aceite é deste prazo
    elsif new.answer = 'yes' and new.due is not null then
      if new.due_base is null then new.due_base := new.due; new.base_by := new.assignee;      -- aceita sem prazo: o primeiro que puserem é o combinado
      elsif new.due > new.due_base and new.due > coalesce(old.due, new.due_base) then
        insert into public.comments (task_id, kind, data) values (new.id, 'extend', jsonb_build_object('from', coalesce(old.due, new.due_base), 'to', new.due));
      end if;
    end if;
  end if;
  if me is not null and new.status is distinct from old.status and new.status <> 'todo' then
    if new.answer = 'wait' or (new.answer = 'change' and new.accepted_by is null) then
      if new.assignee = me or (new.assignee is null and ws.has_area(me, new.area_id)) then
        new.assignee := me; new.answer := 'yes'; new.accepted_by := me; new.accepted_at := now(); new.ask_by := null; new.ask_note := ''; new.ask_due := null;
        new.due_base := ws.agreed(new.due_base, new.base_by, me, new.due); new.base_by := me;
        insert into public.comments (task_id, kind) values (new.id, 'accept');
      elsif not ws.is_owner() then raise exception 'Esta tarefa ainda não foi aceita por quem vai fazer.' using errcode = 'P0001'; end if;
    elsif new.answer = 'change' and new.status = 'done' then      -- um pedido feito depois do aceite continua de pé enquanto se trabalha, até a tarefa ficar pronta
      new.answer := 'yes'; new.ask_by := null; new.ask_note := ''; new.ask_due := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_task on public.tasks;
create trigger guard_task before insert or update on public.tasks for each row execute function ws.guard_task();
-- uma função apagada sai do perfil de quem a tinha
create or replace function ws.drop_area() returns trigger language plpgsql security definer set search_path = '' as $$
begin update public.members set areas = array_remove(areas, old.id) where old.id = any (areas); return old; end $$;
-- horários novos numa reunião em aberto atendem os pedidos para remarcar que havia (e quem não puder nos novos pede de novo)
create or replace function ws.new_slots() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.chosen is null and exists (select 1 from jsonb_array_elements(new.slots) n where not exists (select 1 from jsonb_array_elements(old.slots) o where o ->> 'id' = n ->> 'id')) then
    update public.votes set note = '' where meeting_id = new.id and note <> '';
  end if;
  return new;
end $$;
drop trigger if exists new_slots on public.meetings;
create trigger new_slots after update of slots on public.meetings for each row execute function ws.new_slots();
drop trigger if exists drop_area on public.areas;
create trigger drop_area after delete on public.areas for each row execute function ws.drop_area();
do $$
declare t text;
begin
  foreach t in array array['areas', 'projects', 'goals', 'tasks', 'checks', 'refs', 'docs', 'comments', 'news', 'meetings', 'votes'] loop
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
  foreach t in array array['members', 'invites', 'areas', 'projects', 'goals', 'tasks', 'checks', 'refs', 'docs', 'doc_bodies', 'comments', 'news', 'meetings', 'votes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
  -- o conteúdo: o time lê, cria e muda; apagar de vez é só do dono
  foreach t in array array['areas', 'projects', 'goals', 'tasks', 'refs', 'docs', 'checks', 'comments', 'news', 'meetings', 'votes'] loop
    -- numa tarefa e numa mensagem, só as colunas que a página muda: o aceite, o prazo combinado e o histórico são do banco
    execute format('grant select, delete on public.%I to authenticated', t);
    execute case t
      when 'tasks' then 'grant insert (id, project_id, goal_id, title, body, status, area_id, priority, assignee, due, refs, position), update (goal_id, title, body, status, area_id, priority, assignee, due, refs, position, deleted_at) on public.tasks to authenticated'
      when 'comments' then 'grant insert (id, task_id, ref_id, kind, body, images), update (body) on public.comments to authenticated'
      else format('grant insert, update on public.%I to authenticated', t) end;
    execute format('drop policy if exists team_read on public.%I', t);
    execute format('create policy team_read on public.%I for select to authenticated using ((select ws.is_member()))', t);
    execute format('drop policy if exists team_add on public.%I', t);
    execute format('create policy team_add on public.%I for insert to authenticated with check ((select %s))', t, case t when 'news' then 'ws.is_owner()' when 'comments' then 'ws.is_member()) and (kind in (''comment'', ''progress'', ''finish'')' else 'ws.is_member()' end);
    execute format('drop policy if exists team_edit on public.%I', t);
    execute format('drop policy if exists team_delete on public.%I', t);
    if t = 'comments' then      -- um comentário é de quem escreveu: só a pessoa muda; ela ou o dono apaga
      execute 'create policy team_edit on public.comments for update to authenticated using ((select ws.is_member()) and created_by = (select auth.uid()) and kind in (''comment'', ''progress'', ''finish'')) with check ((select ws.is_member()))';
      execute 'create policy team_delete on public.comments for delete to authenticated using (((select ws.is_member()) and created_by = (select auth.uid()) and kind in (''comment'', ''progress'', ''finish'')) or (select ws.is_owner()))';
    elsif t = 'areas' then      -- o nome e a cor de uma função: quem é dela, ou o dono
      execute 'create policy team_edit on public.areas for update to authenticated using ((select ws.is_owner()) or (select ws.has_area((select auth.uid()), id))) with check ((select ws.is_member()))';
      execute 'create policy team_delete on public.areas for delete to authenticated using ((select ws.is_owner()))';
    elsif t = 'meetings' then   -- os horários e o escolhido: quem marcou, ou o dono
      execute 'create policy team_edit on public.meetings for update to authenticated using (((select ws.is_member()) and created_by = (select auth.uid())) or (select ws.is_owner())) with check ((select ws.is_member()))';
      execute 'create policy team_delete on public.meetings for delete to authenticated using ((select ws.is_owner()))';
    elsif t = 'votes' then      -- cada um responde por si
      execute 'create policy team_edit on public.votes for update to authenticated using ((select ws.is_member()) and created_by = (select auth.uid())) with check ((select ws.is_member()))';
      execute 'create policy team_delete on public.votes for delete to authenticated using ((select ws.is_member()) and created_by = (select auth.uid()))';
    elsif t = 'news' then
      execute 'create policy team_edit on public.news for update to authenticated using ((select ws.is_owner())) with check ((select ws.is_owner()))';
      execute 'create policy team_delete on public.news for delete to authenticated using ((select ws.is_owner()))';
    else
      execute format('create policy team_edit on public.%I for update to authenticated using ((select ws.is_member())) with check ((select ws.is_member()))', t);
      execute format('create policy team_delete on public.%I for delete to authenticated using ((select %s))', t, case when t = 'checks' then 'ws.is_member()' else 'ws.is_owner()' end);
    end if;
  end loop;
end $$;
grant select on public.doc_bodies to authenticated;      -- gravar, só por save_doc
drop policy if exists team_read on public.doc_bodies;
create policy team_read on public.doc_bodies for select to authenticated using ((select ws.is_member()));
grant select on public.members to authenticated;         -- mudar, só por enter, use_invite, save_profile e set_member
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
  insert into public.members (user_id, name, discord, avatar, role) values (me, ws.discord_name(me), ws.discord_name(me), ws.discord_avatar(me), r)
    on conflict (user_id) do update set active = true, role = excluded.role, discord = excluded.discord, avatar = excluded.avatar;
  update public.invites set used_by = me where code_hash = encode(sha256(convert_to(c, 'UTF8')), 'hex');
  return true;
end $$;

-- ao abrir a página: quem sou eu no time (nada, se não estiver nele); aproveita e atualiza o nome e a foto que vêm do Discord
create or replace function public.enter() returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); m public.members;
begin
  if not ws.is_member() then return null; end if;
  update public.members set discord = ws.discord_name(me), avatar = ws.discord_avatar(me)
    where user_id = me and (discord, avatar) is distinct from (ws.discord_name(me), ws.discord_avatar(me));
  select * into m from public.members where user_id = me;
  return to_jsonb(m);
end $$;

-- o perfil: o nome e as funções. Cada um faz o seu; o dono também pode mudar as funções de alguém
create or replace function public.save_profile(p_name text, p_areas uuid[], p_user uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare who uuid := coalesce(p_user, auth.uid()); m public.members; n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if not ws.is_member() then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  if who <> auth.uid() and not ws.is_owner() then raise exception 'Cada um muda o próprio perfil.' using errcode = '42501'; end if;
  if n = '' then raise exception 'O perfil precisa de um nome.' using errcode = 'P0001'; end if;
  if (select count(distinct a) from unnest(p_areas) a) <> (select count(*) from public.areas where id = any (p_areas)) then raise exception 'Uma dessas funções não existe mais.' using errcode = 'P0001'; end if;
  update public.members set name = left(n, 80), areas = coalesce((select array_agg(distinct a) from unnest(p_areas) a), '{}'), profile = true where user_id = who returning * into m;
  return to_jsonb(m);
end $$;

-- Responder a uma tarefa. Cada resposta fica no histórico dela.
--   accept   aceitar: a pessoa que a recebeu ou, se foi dada só à função, alguém dessa função (que fica com ela)
--   change   dizer que precisa de alteração, com o motivo, um prazo novo ou os dois: as mesmas pessoas, também depois de aceitar
--   agree    quem criou a tarefa (ou o dono) aceita o prazo pedido: a tarefa já fica aceita por quem pediu
--   again    quem criou (ou o dono) ajustou e pede o aceite de novo
--   extend   aumentar o prazo de uma tarefa aceita: quem está com ela, quem criou ou o dono
create or replace function public.answer_task(p_task uuid, p_answer text, p_note text default '', p_due date default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); t public.tasks; note text := btrim(coalesce(p_note, '')); d jsonb := '{}'; mine boolean; boss boolean;
begin
  if not ws.is_member() then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  select * into t from public.tasks where id = p_task and deleted_at is null for update;
  if t.id is null then raise exception 'Esta tarefa foi apagada.' using errcode = 'P0001'; end if;
  mine := t.assignee = me or (t.assignee is null and ws.has_area(me, t.area_id)); boss := t.created_by = me or ws.is_owner();
  if p_answer in ('accept', 'change') and t.assignee <> me and ws.has_area(me, t.area_id) then
    raise exception '%', (select name from public.members where user_id = t.assignee) || case when t.answer = 'wait' then ' é quem vai responder a esta tarefa agora.' else ' já ficou com esta tarefa.' end using errcode = 'P0001';
  end if;
  if p_answer in ('accept', 'change') and mine is not true then raise exception 'Só quem recebeu a tarefa, ou é da função dela, pode responder.' using errcode = 'P0001'; end if;
  if p_answer in ('agree', 'again') and boss is not true then raise exception 'Só quem criou a tarefa, ou o dono, resolve o pedido.' using errcode = 'P0001'; end if;
  if p_answer = 'accept' then
    if t.answer = 'yes' then return to_jsonb(t); end if;
    t.assignee := me; t.answer := 'yes'; t.accepted_by := me; t.accepted_at := now(); t.ask_by := null; t.ask_note := ''; t.ask_due := null; t.due_base := ws.agreed(t.due_base, t.base_by, me, t.due); t.base_by := me;
  elsif p_answer = 'change' then
    if note = '' and p_due is null then raise exception 'Escreva o que precisa mudar, ou sugira um prazo.' using errcode = 'P0001'; end if;
    t.answer := 'change'; t.ask_by := me; t.ask_note := left(note, 2000); t.ask_due := p_due; d := jsonb_strip_nulls(jsonb_build_object('from', t.due, 'to', p_due));
  elsif p_answer = 'agree' then
    if t.answer <> 'change' or t.ask_due is null then raise exception 'Não há prazo pedido nesta tarefa.' using errcode = 'P0001'; end if;
    if not ws.has_area(t.ask_by, null) then raise exception 'Quem pediu não está mais no time.' using errcode = 'P0001'; end if;
    d := jsonb_strip_nulls(jsonb_build_object('from', t.due, 'to', t.ask_due)); t.due := t.ask_due;
    if t.accepted_by is null and t.base_by is distinct from t.ask_by then t.due_base := null; end if; t.due_base := coalesce(t.due_base, t.due); t.base_by := t.ask_by;      -- ainda não aceita: o combinado é este
    t.assignee := t.ask_by; t.answer := 'yes'; t.accepted_by := t.ask_by; t.accepted_at := now(); t.ask_by := null; t.ask_note := ''; t.ask_due := null;
  elsif p_answer = 'again' then
    if t.answer <> 'change' then return to_jsonb(t); end if;
    t.answer := 'wait'; t.ask_by := null; t.ask_note := ''; t.ask_due := null; t.accepted_by := null; t.accepted_at := null;
  elsif p_answer = 'extend' then
    if t.answer <> 'yes' or (t.assignee is distinct from me and boss is not true) then raise exception 'Só quem aceitou a tarefa aumenta o prazo dela.' using errcode = 'P0001'; end if;
    if p_due is null or p_due <= t.due then raise exception 'O prazo novo precisa ser depois do atual.' using errcode = 'P0001'; end if;
    d := jsonb_strip_nulls(jsonb_build_object('from', t.due, 'to', p_due)); t.due_base := coalesce(least(t.due_base, t.due), p_due); t.base_by := coalesce(t.base_by, t.assignee); t.due := p_due;
  else raise exception 'Resposta desconhecida.' using errcode = '22023'; end if;
  perform set_config('ws.answering', '1', true);
  update public.tasks set assignee = t.assignee, answer = t.answer, accepted_by = t.accepted_by, accepted_at = t.accepted_at, ask_by = t.ask_by, ask_note = t.ask_note, ask_due = t.ask_due, due = t.due, due_base = t.due_base, base_by = t.base_by
    where id = p_task returning * into t;
  perform set_config('ws.answering', '', true);
  insert into public.comments (task_id, kind, body, data) values (p_task, p_answer, left(note, 4000), d);
  return to_jsonb(t);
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

-- O ícone de um jogo do Roblox, pelo número que está no link dele. O navegador não consegue perguntar (o Roblox só responde às
-- páginas dele), então o banco pergunta. Só quem é do time chama, só com um número, e só sai um endereço de imagem do Roblox.
create extension if not exists http with schema extensions;
create or replace function public.game_icon(p_place bigint) returns text language plpgsql volatile security definer set search_path = '' as $$
declare u text;
begin
  if not ws.is_member() or p_place is null or p_place <= 0 then return null; end if;
  begin
    select r.content::jsonb -> 'data' -> 0 ->> 'imageUrl' into u from extensions.http_get('https://thumbnails.roblox.com/v1/places/gameicons?placeIds=' || p_place || '&size=256x256&format=Webp&isCircular=false') r where r.status = 200;
  exception when others then return null;      -- o Roblox fora do ar não pode atrapalhar a página
  end;
  return case when u ~ '^https://[a-z0-9-]+\.rbxcdn\.com/[A-Za-z0-9/_.-]+$' then u end;
end $$;
revoke all on function public.game_icon(bigint) from public, anon, authenticated;
grant execute on function public.game_icon(bigint) to authenticated;

revoke all on function public.save_profile(text, uuid[], uuid), public.answer_task(uuid, text, text, date), public.create_invite(), public.use_invite(text), public.enter(), public.set_member(uuid, text, boolean), public.save_doc(uuid, integer, jsonb), public.ping() from public, anon, authenticated;
grant execute on function public.save_profile(text, uuid[], uuid), public.answer_task(uuid, text, text, date), public.create_invite(), public.use_invite(text), public.enter(), public.set_member(uuid, text, boolean), public.save_doc(uuid, integer, jsonb) to authenticated;
grant execute on function public.ping() to anon, authenticated;
revoke all on function ws.is_member(), ws.is_owner(), ws.stamp(), ws.stamp_done(), ws.guard_project(), ws.guard_ref(), ws.guard_task(), ws.drop_area(), ws.has_area(uuid, uuid), ws.good_images(jsonb), ws.good_slots(jsonb, text) from public, anon;
grant execute on function ws.is_member(), ws.is_owner(), ws.has_area(uuid, uuid), ws.good_images(jsonb), ws.good_slots(jsonb, text) to authenticated;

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
create policy ws_delete on storage.objects for delete to authenticated using (bucket_id = 'refs' and ((select ws.is_owner()) or ((select ws.is_member()) and owner_id = (select auth.uid())::text and name ~ '/p-')));      -- a de um andamento (p-...), também quem mandou

-- ---------- Ao vivo ----------
-- As mudanças destas tabelas chegam na hora a quem está com a página aberta (o Supabase confere as mesmas regras de leitura).
do $$
declare t text;
begin
  foreach t in array array['members', 'areas', 'projects', 'goals', 'tasks', 'checks', 'refs', 'docs', 'comments', 'news', 'meetings', 'votes'] loop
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
