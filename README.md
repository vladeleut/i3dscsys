# i3d.sc — catálogo público + admin (i3dscsys)

Um repo, um Supabase, duas entradas:

- **`index.html`** — catálogo público da i3d.sc, sem login. Busca, filtro por
  categoria, detalhe da peça, carrinho com quantidades e checkout pelo
  WhatsApp. Lê somente a view pública `catalog_products` do Supabase.
- **`admin.html`** — sistema de gestão (filamentos, vendas, encomendas,
  clientes, produtos, configurações), com login e sem cadastro público.
  É o antigo `index.html`, agora em URL separada (`noindex`).

Configuração pública (WhatsApp, Instagram, categorias, URL/anon key do
Supabase) fica num lugar só: **`js/config.js`**. A anon key é pública por
desenho — quem protege os dados é o RLS.

## Testar no notebook (branch `dev`)

Sirva a pasta com um servidor estático qualquer e abra no navegador, por
exemplo:

```bash
python3 -m http.server 8000
# catálogo:  http://localhost:8000/index.html
# demonstração visual (peças fictícias): http://localhost:8000/index.html?demo=1
# admin:     http://localhost:8000/admin.html
```

Sem o SQL aplicado, o catálogo mostra o estado "em montagem" (a view ainda
não existe) — use `?demo=1` para ver o visual e testar o carrinho. O admin
continua funcionando; salvar produto antes do SQL 003 grava sem os campos do
catálogo e avisa na tela.

## Banco de dados (Supabase) — ordem de aplicação

Merge de PR **não** aplica SQL. A aplicação é manual, no SQL Editor, nesta
ordem:

1. **Backup/export** das tabelas.
2. `sql/schema.sql` — schema original (já aplicado; não editar).
3. `sql/002_seguranca_rls.sql` — allowlist `admin_users`
   (admin: `vla.eleut@gmail.com`, a partir de `auth.users`; aborta se não
   encontrar), função `is_admin()`, RLS em todas as tabelas internas só para
   o admin, `anon` sem acesso às tabelas.
4. `sql/003_catalogo.sql` — colunas do catálogo em `products`
   (`description`, `category`, `size_text`, `availability`,
   `published` default `false`, `slug` único, `sort_order`, `updated_at`),
   view pública `catalog_products` só com colunas seguras e
   `published = true`, leitura pública do bucket `product-photos`.
5. No painel do Supabase, **Authentication → desligue o cadastro público**
   (signups). A conta admin já existe.

Depois disso, publicar uma peça é marcar "Publicar no catálogo" no admin.
Dados internos de custo (`filaments_info`, `multiplier`, `print_time`) nunca
vão para a view pública.

Buckets de Storage: `filament-photos` (privado, só admin) e `product-photos`
(leitura pública, escrita só admin).

## Carrinho

A lógica de carrinho foi adaptada do repo `catalogo3d` (`js/carrinho.js`):
persistência em `localStorage`, lista de itens, total e envio do pedido pelo
WhatsApp. Aqui ela ganhou quantidade agrupada (+/−), remover item, subtotal
por item e renderização sem `innerHTML` de dados. Não foram trazidos: o
seletor de cores, o checkout por e-mail, o modal de contato e o catálogo
estático daquele repo.

## Manter Supabase acordado (cron 1x por dia)

Workflow em `.github/workflows/wake-supabase.yml`, com os secrets
`SUPABASE_URL` e `SUPABASE_ANON_KEY` em **Repo > Settings > Secrets and
variables > Actions**. Depois do SQL 002/003, o ping padrão em `filaments`
passa a ser negado para anon; aponte o secret opcional `SUPABASE_PING_PATH`
para `/rest/v1/catalog_products?select=id&limit=1`.

O plano completo e o status de cada etapa estão em
[`docs/plano-catalogo.md`](docs/plano-catalogo.md).
