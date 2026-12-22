begin;
alter table public.products
  add column if not exists featured boolean not null default false,
  add column if not exists published_at timestamptz;
update public.products set published_at = now()
where published = true and published_at is null;
create or replace view public.catalog_products as
  select id, name, price, photo, description, category, size_text,
         availability, slug, sort_order, featured, published_at
  from public.products
  where published = true;
grant select on public.catalog_products to anon, authenticated;
commit;
notify pgrst, 'reload schema';
