-- Somente preferências da fila de importação. Não modifica o catálogo.
create table public.nex_ignorados (
  code text primary key check (length(trim(code)) between 1 and 256),
  criado_em timestamptz not null default now()
);
alter table public.nex_ignorados enable row level security;
revoke all on public.nex_ignorados from public, anon, authenticated;
grant select, insert (code), delete on public.nex_ignorados to authenticated;
create policy "Gestores administram a fila Nex" on public.nex_ignorados
  for all to authenticated using ((select public.is_gestor()))
  with check ((select public.is_gestor()));
