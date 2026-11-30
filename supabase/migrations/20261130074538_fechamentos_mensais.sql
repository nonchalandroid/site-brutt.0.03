create table public.financeiro_fechamentos (
 mes date primary key check (extract(day from mes)=1),
 faturamento numeric(14,2) not null check(faturamento>=0),
 cmv numeric(14,2) not null check(cmv>=0),
 despesas numeric(14,2) not null check(despesas>=0)
);
alter table public.financeiro_fechamentos enable row level security;
revoke all on public.financeiro_fechamentos from public, anon, authenticated;
grant select,insert,update on public.financeiro_fechamentos to authenticated;
create policy gestor_fecha on public.financeiro_fechamentos for all to authenticated using ((select public.is_gestor())) with check ((select public.is_gestor()) and mes < date_trunc('month', now() at time zone 'America/Sao_Paulo')::date);
