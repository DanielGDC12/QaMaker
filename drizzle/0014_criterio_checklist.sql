ALTER TABLE "checklist_template_items" ADD COLUMN "check_key" text;--> statement-breakpoint
ALTER TABLE "checklist_template_items" ADD COLUMN "criterio" text;--> statement-breakpoint
ALTER TABLE "project_points" ADD COLUMN "criterio" text;--> statement-breakpoint
ALTER TABLE "checklist_template_items" ADD CONSTRAINT "checklist_template_items_check_key_unique" UNIQUE("check_key");--> statement-breakpoint
-- Seed (editável depois na aba /checklist): chave estável e "Como verificar"
-- de cada item, casados pelo título (sem diferenciar caixa/espaços nas
-- pontas). Título renomeado na tela não casa e fica sem critério.
UPDATE "checklist_template_items" AS t
SET "check_key" = v.check_key, "criterio" = v.criterio
FROM (VALUES
  ('checkout_pedido_teste', 'Validar um pedido e verificar se caiu no fluxo do cliente.', 'Faça um pedido de teste e confirme com o cliente que ele chegou no ERP/OMS e no fluxo dele.'),
  ('checkout_cores_logo', 'Checkout está correto com cores e logo do cliente?', 'Com produto no carrinho, desktop e mobile: logo e cores da loja, sem o padrão da plataforma.'),
  ('checkout_meios_pagamento', 'Todos meios de pagamento ok?', 'Todos os meios contratados aparecem (cartão, Pix, boleto etc.), com parcelamento e descontos corretos.'),
  ('checkout_meios_envio', 'Todos meios de envio ok?', 'Com um CEP de teste, aparecem as transportadoras/retirada contratadas, com prazo e valor coerentes.'),
  ('home_banners_desktop', 'Desktop - Banners da Home estão direcionando para as páginas correspondentes?', 'Em 1440px, clique em cada banner e confira se abre a página certa, sem 404 nem link de homologação.'),
  ('home_banners_mobile', 'Mobile - Banners da Home estão direcionando para as páginas correspondentes?', 'No celular (375px), clique em cada banner e confira se abre a página certa do banner, sem 404.'),
  ('produto_imagem_mobile', 'Analisar se tamanho da imagem de produtos para mobile está intríseco, causando pixelação da imagem.', 'Em listagem e PDP no celular, imagens nítidas; a imagem cadastrada precisa ter pelo menos 2x o tamanho exibido.'),
  ('seo_search_console', 'Google Search Console.', 'Propriedade da loja verificada no Search Console e sitemap enviado.'),
  ('seo_redirect_301', 'Redirect 301 foram feitos? (Caso migração).', 'Amostra de URLs antigas da planilha responde 301 para a URL nova equivalente (não para a home).'),
  ('seo_planilha_301', 'Subiu a planilha de 301 na plataforma?', 'Planilha importada na plataforma; teste 5 URLs dela.'),
  ('seo_canonical', 'URL canônica.', 'Em home, categoria, produto e busca: canonical existe, no domínio final (https), apontando para a própria página sem parâmetros.'),
  ('seo_title_home', 'Title de SEO da Home está ok?', 'Nome da loja e proposta, entre 30 e 60 caracteres, sem texto padrão da plataforma.'),
  ('seo_title_categorias', 'Title de SEO das Categorias está ok?', 'Cada categoria com title próprio (categoria + loja), sem duplicados.'),
  ('seo_indexacao', 'Indexação das Páginas, páginas com listas', 'robots.txt e sitemap.xml no ar; páginas principais sem noindex; filtros/ordenação com noindex ou canonical para a categoria.'),
  ('seo_conteudos_gerais', 'Conteúdos Gerais > SEO > Padrão + Páginas (padrão, inicial, categorias, marcas…)', 'No admin, title e description padrão preenchidos para inicial, categorias, marcas e busca; conferir o resultado na loja.'),
  ('seo_alt_imagens', 'Ajustar o ALT nas imagens e banners são indispensaveis, visto que os buscadores não visualizam imagens. Use sempre textos claros, curtos e únicos.', 'Banners e imagens de conteúdo com ALT descritivo, único e de até 150 caracteres; nenhum vazio ou com nome de arquivo.'),
  ('layout_desktop', 'Desktop - Layout front está ok nas principais páginas? (home, listagem, pesquisa, pdp, carrinho).', 'Em 1440px, compare home, listagem, busca, PDP e carrinho com o Figma: espaçamentos, fontes, cores, alinhamentos e imagens.'),
  ('layout_mobile', 'Mobile - Layout front está ok nas principais páginas? (home, listagem, pesquisa, pdp, carrinho).', 'Em 375px, mesmas páginas: sem rolagem lateral, textos sem cortar, botões clicáveis e menu mobile funcionando.'),
  ('links_rodape', 'Os links do rodapé estão direcionando para as páginas correspondentes?', 'Todos abrem a página certa, sem 404 e sem link de homologação.'),
  ('links_topo', 'Os Links do Topo estão direcionando para as páginas correspondentes?', 'Todos os itens do menu e submenus (hover e clique) abrem a página certa, sem 404.'),
  ('tag_ga', 'Tag de GA instalada? GA está contabilizando visitas?', 'GA4 com o ID do cliente carrega em todas as páginas e o tempo real do GA mostra a visita.'),
  ('tag_gtm', 'Tags de GTM instaladas?', 'Container GTM do cliente carrega em todas as páginas, uma vez só.'),
  ('funil_conversao', 'Tags de Funil de conversão ok?', 'view_item_list, view_item, add_to_cart, begin_checkout e purchase disparam no dataLayer com os dados do produto.'),
  ('recaptcha', 'Validação do Recaptcha.', 'Cadastro, newsletter e contato têm reCAPTCHA e não enviam sem ele.'),
  ('login_google', 'Login Google.', 'Botão "Entrar com Google" aparece na tela de login e conclui o login.'),
  ('favicon', 'Favicon está ok?', 'Ícone da aba é o da loja, não o padrão da plataforma.'),
  ('manual_edicao', 'Manual de edição de banners e conteúdo está feito?', 'Manual de edição de banners e conteúdos entregue ao cliente.'),
  ('paginas_conteudo', 'Todas páginas de conteúdo foram desenvolvidas?', 'Páginas institucionais do escopo (políticas, trocas, FAQ, sobre, contato) no ar, com conteúdo final e sem lorem ipsum.'),
  ('scripts_terceiros', 'Existem scripts de ferramentas terceiras? Foram instalados?', 'Ferramentas combinadas (chat, pixels, avaliações etc.) instaladas e carregando; liste-as na descrição.'),
  ('recuperar_senha', 'E-mail recuperador de senha. Página recuperador de senha no padrão da loja.', 'Página de recuperar senha no layout da loja e e-mail de recuperação com a identidade da loja.'),
  ('links_quebrados', 'LINKS COM ERROS', 'Varra o site (ex.: Dr. Link Check) e corrija os links que retornam 404/500.'),
  ('observacao_aberta', 'Ficou alguma observação em aberto para resolver?', 'Revise comentários e pontos pendentes antes de concluir a auditoria.')
) AS v(check_key, title, criterio)
WHERE lower(btrim(t."title")) = lower(btrim(v.title));--> statement-breakpoint
-- Projetos existentes: copia o critério pelo título. Antes da correção dos
-- títulos do template, porque os pontos já criados guardam a grafia antiga.
-- Não toca "updated_at": preencher o critério não é atividade no ponto.
UPDATE "project_points" AS p
SET "criterio" = t."criterio"
FROM "checklist_template_items" AS t
WHERE p."is_default" AND lower(btrim(p."title")) = lower(btrim(t."title"));--> statement-breakpoint
-- Correção de grafia, só no template (projetos existentes não mudam).
UPDATE "checklist_template_items" SET "title" = replace("title", 'intríseco', 'intrínseco') WHERE "title" LIKE '%intríseco%';--> statement-breakpoint
UPDATE "checklist_template_items" SET "title" = replace("title", 'indispensaveis', 'indispensáveis') WHERE "title" LIKE '%indispensaveis%';
