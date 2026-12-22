# Plataforma i3d.sc — plano e status

Decisões do Vlad: plano/PR em etapas (22/12/2026) e, no mesmo dia,
implementação completa de uma vez na branch `dev` para testar no notebook
antes de qualquer merge. O `catalogo3d` não é base visual/estrutural; só a
lógica de carrinho dele foi absorvida (ver abaixo).

Confirmado pelo Vlad em 22/12/2026: o Supabase **não** está pausado; e-mail
admin `vla.eleut@gmail.com`; WhatsApp `+55 16 98808-7678`.

## Implementado na branch `dev` (este PR)

- `admin.html`: sistema atual em URL separada (`noindex`), sem botão/fluxo
  “Criar conta”. Formulário e edição de produto com descrição, categoria
  (Decoração, Utilidades, Geek, Personalizados), tamanho, disponibilidade
  (pronta entrega/sob encomenda), slug (gerado do nome se vazio) e toggle
  “Publicar no catálogo”. Lista de produtos mostra Publicado/Rascunho.
  Salvar antes do SQL 003 grava sem os campos novos e avisa (fallback).
- `index.html` + `js/catalog.js` + `css/catalog.css`: catálogo público sem
  login, mobile-first, lendo só a view `catalog_products`. Busca, filtro por
  categoria, detalhe, “Pedir agora” e carrinho com quantidades, subtotal,
  total e checkout no WhatsApp. Estados de carregando/vazio/erro elegantes
  (sem a view, mostra “em montagem”). Modo `?demo=1` com peças fictícias
  marcadas como exemplo para ver o visual sem dados reais.
- `js/config.js`: WhatsApp real, Instagram `@i3d.sc`, categorias e
  URL/anon key num lugar só. Preço sempre visível; sob encomenda como
  “a partir de”.
- XSS: helper `esc()` no `js/app.js` aplicado às interpolações de dados em
  `innerHTML` (nomes, cores, fabricantes, clientes, contatos, notas, busca,
  dashboard) e foto só aceita `data:image/` ou `https://`. O catálogo novo
  renderiza com `textContent`. Resíduo conhecido: ícones internos constantes
  do dashboard e `trashIcon()` continuam via `innerHTML` (sem dado externo).
- `sql/002_seguranca_rls.sql`: allowlist `admin_users` com o admin inserido
  de `auth.users` (aborta a transação se não encontrar), `is_admin()`, RLS
  em todas as tabelas internas só para admin, `anon` sem acesso, Storage só
  admin, pré-checagens e rollback comentado.
- `sql/003_catalogo.sql`: colunas do catálogo em `products`
  (`published` default `false`, slug único), view `catalog_products` só com
  colunas seguras e `published = true`, grant só na view, leitura pública de
  `product-photos`, rollback comentado.
- README atualizado (teste local, ordem do SQL, signups, WhatsApp).

### Carrinho absorvido do `catalogo3d`

Aproveitado/adaptado de `js/carrinho.js`: persistência em `localStorage`,
lista de itens com total e checkout via WhatsApp com linhas do pedido.
Adaptado: quantidade agrupada (+/−/remover/limpar), subtotal por item,
“a partir de” para sob encomenda, número vindo do `js/config.js` e
renderização segura. Descartado: seletor de cores/`COLORS` (o modelo atual
não tem cor por peça), checkout por e-mail, modal de contato, `alert()` ao
adicionar, itens duplicados sem quantidade e o catálogo estático/visual
daquele repo.

## Continua manual (não feito neste PR)

1. Testar a `dev` no notebook e aprovar o visual/comportamento.
2. Backup/export das tabelas antes do SQL.
3. Aplicar `sql/002_seguranca_rls.sql` e depois `sql/003_catalogo.sql` no
   SQL Editor (merge não aplica SQL).
4. Desligar o cadastro público no Supabase (Authentication → signups).
5. Publicar as primeiras peças reais pelo admin (marcar “Publicar”).
6. Ajustar o ping do workflow de wake para `catalog_products`.
7. Link do catálogo na bio do @i3d.sc após o merge na `main`.
8. Publicação assistida pelo Muso a partir de fotos (rascunho → aprovação do
   Vlad → publica): fluxo combinado, via de escrita segura ainda a definir;
   nada disso entra neste PR.

## Regras que continuam valendo

- Nenhuma migration sem backup; ordem 002 → 003.
- Preço, tamanho e prazo nunca inventados: vêm do Vlad.
- Dado interno de custo nunca aparece no catálogo público.
