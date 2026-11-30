create table public.financeiro_saldos_caixa (
  dia date primary key,
  infinitepay numeric(12,2) not null check (infinitepay between -1000000000 and 1000000000),
  mercado_pago numeric(12,2) not null check (mercado_pago between -1000000000 and 1000000000),
  dinheiro numeric(12,2) not null check (dinheiro between 0 and 1000000000),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users(id) on delete set null
);
alter table public.financeiro_saldos_caixa enable row level security;
revoke all on public.financeiro_saldos_caixa from public, anon, authenticated;
grant select, insert, update on public.financeiro_saldos_caixa to authenticated;
create policy saldos_gestao_leitura on public.financeiro_saldos_caixa
  for select to authenticated using ((select public.is_gestor()));
create policy saldos_gestao_inserir on public.financeiro_saldos_caixa
  for insert to authenticated with check ((select public.is_gestor()) and dia = (current_timestamp at time zone 'America/Sao_Paulo')::date);
create policy saldos_gestao_atualizar on public.financeiro_saldos_caixa
  for update to authenticated using ((select public.is_gestor()) and dia = (current_timestamp at time zone 'America/Sao_Paulo')::date)
  with check ((select public.is_gestor()) and dia = (current_timestamp at time zone 'America/Sao_Paulo')::date);
create function public.carimbar_saldo_caixa() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := auth.uid();
  return new;
end;
$$;
revoke all on function public.carimbar_saldo_caixa() from public, anon, authenticated;
create trigger saldo_caixa_carimbo before insert or update on public.financeiro_saldos_caixa
  for each row execute function public.carimbar_saldo_caixa();
