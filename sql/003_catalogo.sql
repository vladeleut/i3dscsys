-- ============================================================================
-- 003_catalogo.sql — campos do catálogo público + view segura
-- ----------------------------------------------------------------------------
-- ORDEM: rode DEPOIS do 002_seguranca_rls.sql, com backup feito.
-- Merge do PR NÃO aplica este SQL. Aplicação só com aprovação do Vlad.
--
-- O que muda:
--   * products ganha description, category, size_text, availability,
--     published (default false = rascunho), slug (único), sort_order,
--     updated_at.
--   * View catalog_products expõe SOMENTE colunas seguras de peças com
--     published = true. filaments_info, multiplier e print_time (custo
--     interno) nunca aparecem.
--   * anon/authenticated têm SELECT apenas na view — nunca na tabela.
--   * Leitura pública das fotos no bucket product-photos.
-- ============================================================================

begin;

-- 1) Colunas novas em products -------------------------------------------------
alter table public.products
  add column if not exists description  text,
  add column if not exists category     text,
  add column if not exists size_text    text,
  add column if not exists availability text not null default 'sob_encomenda',
  add column if not exists published    boolean not null default false,
  add column if not exists slug         text,
  add column if not exists sort_order   integer not null default 0,
  add column if not exists updated_at   timestamptz not null default now();

-- availability só aceita os dois valores que o front conhece.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'products_availability_check'
  ) then
    alter table public.products
      add constraint products_availability_check
      check (availability in ('pronta_entrega','sob_encomenda'));
  end if;
end $$;

-- Slug único quando preenchido (peças antigas ficam com slug null até editar).
create unique index if not exists products_slug_unique_idx
  on public.products (slug) where slug is not null;

-- updated_at automático.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- 2) View pública segura --------------------------------------------------------
-- security_invoker = false (padrão) de propósito: a view roda com os direitos
-- do dono e enxerga products apesar do RLS, mas só devolve as colunas abaixo
-- e só linhas published = true. É a única porta do visitante anônimo.
create or replace view public.catalog_products
with (security_barrier = true) as
select
  id,
  name,
  price,
  photo,
  description,
  category,
  size_text,
  availability,
  slug,
  sort_order
from public.products
where published = true;

revoke all on public.catalog_products from public;
grant select on public.catalog_products to anon, authenticated;

-- Reforço: anon continua sem acesso direto à tabela.
revoke all on public.products from anon;

-- 3) Fotos do catálogo: leitura pública só de product-photos --------------------
drop policy if exists "i3d_public_read_product_photos" on storage.objects;
create policy "i3d_public_read_product_photos" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'product-photos');

commit;

-- Verificação (depois de aplicar):
--   update public.products set published = true where id = '<id-de-teste>';
--   select id, name, price, category, availability from public.catalog_products;
--   -- Como anon: GET /rest/v1/catalog_products?select=*  -> só publicadas
--   -- Como anon: GET /rest/v1/products?select=*          -> negado/vazio

-- ============================================================================
-- ROLLBACK (manual):
--   begin;
--   drop policy if exists "i3d_public_read_product_photos" on storage.objects;
--   drop view if exists public.catalog_products;
--   drop trigger if exists products_set_updated_at on public.products;
--   drop function if exists public.set_updated_at();
--   drop index if exists public.products_slug_unique_idx;
--   alter table public.products
--     drop constraint if exists products_availability_check,
--     drop column if exists description,
--     drop column if exists category,
--     drop column if exists size_text,
--     drop column if exists availability,
--     drop column if exists published,
--     drop column if exists slug,
--     drop column if exists sort_order,
--     drop column if exists updated_at;
--   commit;
-- ============================================================================
