# Plataforma i3d.sc — plano em etapas (i3dscsys)

Decisão do Vlad em 22/12/2026: montar o plano/PR em etapas.
Base: análise do repo `vladeleut/i3dscsys` em 21/12, reconferida em 22/12
(sem PR aberto; `index.html` 441 linhas, `js/app.js` 2.325 linhas,
`sql/schema.sql` 146 linhas). O `catalogo3d` é rascunho antigo e fica fora.

## Objetivo

Um repo, um Supabase, duas entradas:

- `index.html` público: catálogo da i3d.sc, sem login, com pedido via WhatsApp.
- URL oculta de admin logado: o sistema atual (filamentos, vendas, encomendas,
  clientes, produtos, configurações).

Dor principal a resolver: publicar peça a partir de um conjunto de fotos sem o
Vlad ter que upar foto/descrição manualmente — o Muso prepara, o Vlad aprova.

## Estado atual que condiciona o plano

- `products` hoje tem só: `name`, `price`, `photo`, `filaments_info`,
  `print_time`, `multiplier`, `inserted_at`. Não tem descrição, categoria,
  tamanho, disponibilidade nem flag de publicado.
- `filaments_info`, `multiplier` e `print_time` são dados internos de custo:
  nunca podem ir para o catálogo público.
- RLS: `filaments`, `products`, `sales` e `sale_items` sem RLS;
  `customers`, `orders` e `order_items` com policy `using (true)` para
  qualquer autenticado; cadastro por e-mail aberto. Só `app_settings` tem
  RLS por dono.
- Renderização via `innerHTML` sem escapar dados do banco: risco de XSS.
- Fotos: campo `photo` em texto (base64 ou nome de arquivo no bucket
  `filament-photos`). Serve para o admin, mas é pesado para catálogo público.
- Supabase pausado desde 14/12/2026. Nada de SQL roda antes de despausar.

## Etapa 0 — Preparação (Vlad, antes do PR 1 ser aplicado)

1. Despausar o projeto no dashboard do Supabase.
2. Backup/export das tabelas antes de qualquer migration.
3. Confirmar qual e-mail é a conta admin (para amarrar as policies nele).
4. Confirmar o número de WhatsApp do botão de pedido.
5. Só depois de confirmar que a conta admin entra: desligar cadastro público
   (Authentication → signups) no Supabase.

## PR 1 — Segurança base (sem mudar o visual)

- Migration nova em `sql/` (não editar o `schema.sql` antigo): RLS ligado em
  todas as tabelas, policies só para o admin, `anon` sem acesso às tabelas
  internas, policies de Storage coerentes.
- Migration acompanhada de: consultas de pré-checagem (quem é o admin, quantas
  linhas por tabela), passo de backfill se for usar coluna `owner`, e rollback.
- Front: remover botão/fluxo "Criar conta"; helper de escape e troca das
  interpolações de dados em `innerHTML`.
- README atualizado (signups desligados, ordem de aplicação do SQL).
- Importante: merge do PR não aplica SQL. A migration roda manualmente no SQL
  Editor, depois do backup, e o teste abaixo é feito logo em seguida.

Aceite: anônimo não lê `filaments`/`customers`/`sales`/`orders`; autenticado
que não é admin também não; Vlad continua fazendo CRUD completo; nome de peça
com `<img onerror=...>` aparece como texto, não executa.

## PR 2 — Modelo do catálogo no banco

- `products` ganha: `description`, `category`, `slug` (único), `size_text`,
  `availability` (pronta entrega / sob encomenda), `published` (default
  `false`), `sort_order`, `updated_at`.
- View pública `catalog_products` só com colunas seguras e só
  `published = true`; `anon` recebe SELECT apenas na view.
- Admin: formulário de produto ganha os campos novos e o toggle "publicar".

Aceite: anônimo enxerga só peças publicadas e só campos seguros —
`filaments_info`, `multiplier` e `print_time` fora do payload.

## PR 3 — Separação admin × catálogo público

- App atual vira `admin.html` (URL oculta, login obrigatório).
- Novo `index.html` público + `js/catalog.js` + `css/catalog.css`: grade de
  peças, busca, filtro por categoria, detalhe da peça e botão de WhatsApp com
  mensagem pré-preenchida (peça + preço).
- Estados de carregando/vazio/erro; meta tags Open Graph para compartilhar.

Aceite: raiz abre sem login e sem dado interno; admin continua funcionando na
URL nova; pedido cai no WhatsApp certo com a peça identificada.

## PR 4 — Publicação assistida pelo Muso (a dor do Vlad)

- Fluxo: Vlad manda fotos → Muso trata as imagens e escreve nome, descrição e
  categoria → peça entra como rascunho (`published = false`) → Vlad confirma
  preço (ou gramas + tempo), tamanho e disponibilidade → publica.
- Escrita do Muso por via segura fora do front-end (credencial guardada em
  cofre, nunca no repo nem no navegador). Definir a via neste PR.
- Bucket `product-photos` com leitura pública e escrita só do admin; foto do
  catálogo passa a ser URL, não base64.

Aceite: peça de teste publicada de ponta a ponta só com fotos + confirmação
curta do Vlad, e rascunho não aparece no catálogo antes da aprovação.

## PR 5 — Lançamento e polimento

- Migrar fotos antigas de base64 para o Storage.
- Link do catálogo na bio do @i3d.sc; teste no celular.
- Ajustar o workflow de wake do Supabase para um endpoint que continue válido
  com o RLS novo.
- Checklist final de segurança (signups, policies, buckets).

## Regras do processo

- Um PR por etapa, em draft, merge um por vez com teste entre eles.
- Nenhuma migration roda sem backup e sem o Vlad saber a ordem.
- Preço, tamanho e prazo de peça nunca são inventados: vêm do Vlad ou ficam
  "sob consulta".
- `catalogo3d` não é base de nada aqui.

## Decisões que faltam do Vlad

1. E-mail da conta admin no Supabase (amarra o PR 1).
2. Número de WhatsApp do botão de pedido (PR 3).
3. Categorias iniciais do catálogo — sugestão a partir da bio atual:
   decoração, utilidades e geek/personalizados.
4. Preço sempre visível ou "sob consulta" em peças sob encomenda?
