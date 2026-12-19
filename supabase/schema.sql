-- BPM Fast: tabela de playlists sincronizadas.
-- Rode uma vez no Supabase: SQL Editor → New query → cole tudo → Run.
-- Pode rodar de novo sem problema (não apaga dados).

create table if not exists public.playlists (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         text        not null,              -- id gerado no app
  name       text        not null default '',
  songs      jsonb       not null default '[]', -- músicas da playlist (título, artista, BPM, links)
  position   integer     not null default 0,    -- ordem na lista de playlists
  deleted    boolean     not null default false,-- "lápide": playlist apagada em algum aparelho
  modified   bigint      not null default 0,    -- hora da edição no aparelho (ms), decide conflitos
  updated_at timestamptz not null default now(),-- hora no servidor, usada para baixar só o que mudou
  primary key (user_id, id)
);

-- Link da playlist de origem no Spotify/YouTube (botão Sincronizar). Para bancos criados antes:
alter table public.playlists add column if not exists source jsonb; -- { type, id, url, at }

create index if not exists playlists_user_updated on public.playlists (user_id, updated_at);

-- updated_at sempre com a hora do servidor
create or replace function public.playlists_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists playlists_touch on public.playlists;
create trigger playlists_touch before insert or update on public.playlists
  for each row execute function public.playlists_touch();

-- Segurança: cada pessoa só vê e altera as próprias playlists.
-- (Para compartilhar setlists com a banda no futuro: tabela playlist_members + políticas extras.)
alter table public.playlists enable row level security;

drop policy if exists "ler as minhas"      on public.playlists;
drop policy if exists "criar as minhas"    on public.playlists;
drop policy if exists "alterar as minhas"  on public.playlists;
drop policy if exists "apagar as minhas"   on public.playlists;

create policy "ler as minhas"     on public.playlists for select to authenticated using ((select auth.uid()) = user_id);
create policy "criar as minhas"   on public.playlists for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "alterar as minhas" on public.playlists for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "apagar as minhas"  on public.playlists for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.playlists from anon;
grant select, insert, update, delete on public.playlists to authenticated;

-- Atualização em tempo real entre aparelhos (opcional; sem isso sincroniza ao abrir o app e após cada mudança)
do $$ begin
  alter publication supabase_realtime add table public.playlists;
exception when duplicate_object or undefined_object then null;
end $$;
