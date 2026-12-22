-- ============================================================================
-- 002_seguranca_rls.sql — fecha o banco: só o admin acessa as tabelas internas
-- ----------------------------------------------------------------------------
-- ORDEM DE APLICAÇÃO (SQL Editor ou Management API, com aprovação do Vlad):
--   1. Faça backup/export das tabelas antes.
--   2. Rode este arquivo (002) inteiro.
--   3. Rode o 003_catalogo.sql.
--   4. No painel: Authentication -> desligue o cadastro público (signups).
--      A conta admin já existe; ninguém novo precisa se cadastrar.
--
-- Merge do PR NÃO aplica este SQL. Nada aqui roda sozinho.
-- O Supabase não está pausado; mesmo assim, não aplique sem backup.
--
-- O que muda:
--   * Tabela admin_users (allowlist) com o admin vla.eleut@gmail.com,
--     inserido a partir de auth.users. Se esse usuário não existir, a
--     transação aborta inteira e nada muda.
--   * Função is_admin() usada por todas as policies.
--   * RLS ligado em filaments, products, sales, sale_items, customers,
--     orders e order_items, com acesso total SOMENTE para o admin.
--   * anon (visitante do catálogo) sem nenhum acesso às tabelas internas.
--   * app_settings mantém as policies por dono que já tinha.
--   * Storage: buckets filament-photos e product-photos gerenciáveis só
--     pelo admin (a leitura pública de product-photos entra no 003).
-- ============================================================================

-- Pré-checagens (rode antes, só para conferir; não alteram nada):
--   select id, email from auth.users where email = 'vla.eleut@gmail.com';
--   select 'filaments' t, count(*) from public.filaments
--   union all select 'products', count(*) from public.products
--   union all select 'sales', count(*) from public.sales
--   union all select 'customers', count(*) from public.customers
--   union all select 'orders', count(*) from public.orders;

begin;

-- 1) Allowlist de admin -------------------------------------------------------
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
-- Sem policy nenhuma: ninguém lê/escreve via API; só SQL Editor/service role.
revoke all on public.admin_users from anon, authenticated;

insert into public.admin_users (user_id, email)
select id, email from auth.users where email = 'vla.eleut@gmail.com'
on conflict (user_id) do nothing;

-- Aborta tudo se o admin não foi encontrado (evita fechar o banco sem dono).
do $$
begin
  if not exists (select 1 from public.admin_users where email = 'vla.eleut@gmail.com') then
    raise exception 'Admin vla.eleut@gmail.com não encontrado em auth.users — nada foi aplicado. Crie/confirme essa conta e rode de novo.';
  end if;
end $$;

-- 2) Função is_admin() ---------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users where user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- 3) RLS nas tabelas internas: só admin ---------------------------------------
-- Remove TODAS as policies abertas antigas. Conferido no banco real em
-- 22/12/2026: o RLS ja estava ligado nas tabelas, mas as policies abaixo
-- liberavam leitura/escrita para public/authenticated. Policy permissiva
-- soma com a nova (OR), entao sem dropar estas o banco continua aberto.
drop policy if exists "customers_auth"   on public.customers;
drop policy if exists "orders_auth"      on public.orders;
drop policy if exists "order_items_auth" on public.order_items;
drop policy if exists "Filaments - allow select for authenticated" on public.filaments;
drop policy if exists "Filaments - allow insert for authenticated" on public.filaments;
drop policy if exists "Filaments - allow update for authenticated" on public.filaments;
drop policy if exists "Filaments - allow delete for authenticated" on public.filaments;
drop policy if exists "Products - authenticated"  on public.products;
drop policy if exists "Sales - authenticated"     on public.sales;
drop policy if exists "SaleItems - authenticated" on public.sale_items;

do $$
declare
  t text;
begin
  foreach t in array array[
    'filaments','products','sales','sale_items','customers','orders','order_items'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated '
      'using (public.is_admin()) with check (public.is_admin())',
      t || '_admin_all', t
    );
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- 4) app_settings: mantém dono, garante RLS e tira o anon ----------------------
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon;
grant select, insert, update, delete on public.app_settings to authenticated;

-- 5) Storage: escrita/gestão só do admin --------------------------------------
-- (A leitura pública das fotos do catálogo é criada no 003, só para
--  product-photos. filament-photos continua privado.)
-- Policies antigas de Storage conferidas no banco real em 22/12/2026.
-- A leitura publica de filament-photos sai: foto de filamento e interna.
-- A de product-photos volta no 003 com nome novo.
drop policy if exists "auth upload filament-photos" on storage.objects;
drop policy if exists "auth delete filament-photos" on storage.objects;
drop policy if exists "public read filament-photos" on storage.objects;
drop policy if exists "auth upload product-photos"  on storage.objects;
drop policy if exists "auth delete product-photos"  on storage.objects;
drop policy if exists "public read product-photos"  on storage.objects;
drop policy if exists "i3d_admin_manage_photos" on storage.objects;
create policy "i3d_admin_manage_photos" on storage.objects
  for all to authenticated
  using (bucket_id in ('filament-photos','product-photos') and public.is_admin())
  with check (bucket_id in ('filament-photos','product-photos') and public.is_admin());

commit;

-- Verificação (depois de aplicar):
--   select tablename, policyname, roles, cmd from pg_policies
--   where schemaname = 'public' order by tablename, policyname;
--   -- Como anon (chave pública), isto deve voltar vazio/negado:
--   --   GET /rest/v1/filaments?select=id   (header apikey = anon key)
--   -- Logado como admin no admin.html, o CRUD continua normal.

-- ============================================================================
-- ROLLBACK (manual, só se precisar voltar atrás — reabre o acesso antigo):
--   begin;
--   drop policy if exists "i3d_admin_manage_photos" on storage.objects;
--   -- repita para cada tabela interna:
--   -- drop policy if exists filaments_admin_all on public.filaments;
--   -- alter table public.filaments disable row level security;
--   -- (idem: products, sales, sale_items, customers, orders, order_items)
--   drop function if exists public.is_admin();
--   drop table if exists public.admin_users;
--   commit;
-- ============================================================================
