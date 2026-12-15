# Mesa Certa

Pedidos por mesa com login de usuário e senha, sem e-mail. O site usa uma função privada no Supabase para autenticar a equipe e acessar os pedidos; a interface consulta novas mudanças automaticamente.

## Configurar o Supabase

1. A tabela `orders` e suas políticas são criadas pelo `supabase-setup.sql`. Se você já executou esse arquivo, não precisa executá-lo de novo.
2. No **SQL Editor**, execute `staff-auth-setup.sql` para criar as tabelas privadas de usuários e sessões.
3. Crie o usuário inicial em uma query separada, trocando a senha por uma senha forte:

   ```sql
   insert into public.staff_accounts(username, password_hash)
   values ('teste', extensions.crypt('SENHA_FORTE_AQUI', extensions.gen_salt('bf', 12)));
   ```

   O acesso no app será usuário `teste` e a senha que você colocou. Guarde-a. A query contém a senha temporariamente; não a envie ao GitHub.

4. No início de `app.js`, cole a chave **Publishable** do projeto no lugar de `COLE_A_CHAVE_PUBLICA_DO_SEU_PROJETO_SUPABASE`. A URL do seu projeto já está preenchida. A chave Publishable pode ficar no código público; nunca coloque a chave Secret/service_role nesse arquivo.
5. No painel, abra **Edge Functions** e confirme a função `restaurant-api`. Cole nela o conteúdo de `supabase/functions/restaurant-api/index.ts` e publique.
6. Na configuração da função `restaurant-api`, desative **Verify JWT**. A própria função valida a sessão de usuário antes de liberar pedidos.
7. O Supabase injeta `SUPABASE_URL` e as chaves administrativas na função. O código já lê a Secret Key padrão pelo nome reservado `SUPABASE_SECRET_KEYS`; não crie uma secret manual com prefixo `SUPABASE_`.

## Publicar no Render

Envie `index.html` e `app.js` à raiz do repositório do GitHub. Também pode guardar `README.md`, os dois arquivos SQL e a pasta `supabase` no repositório como documentação e cópia do código. Eles não substituem a publicação da função no painel do Supabase.

No Render, use um **Static Site** ligado à branch `main`, deixe **Root Directory** e **Build Command** vazios e use `.` em **Publish Directory**. Depois do commit no GitHub, o Render atualiza o site.

Para testar, entre em dois aparelhos com usuário `teste` e a senha cadastrada, adicione um item no celular e confira o pedido na tela **Caixa** do computador. Cada navegador consulta atualizações a cada 2,5 segundos.

## Desconto e pagamento no caixa

Para ativar o fechamento de conta com desconto e forma de pagamento:

1. No Supabase, abra **SQL Editor** e execute o conteúdo de `caixa-migration.sql` uma vez.
2. Atualize `app.js` e `index.html` no GitHub.
3. Atualize também a função `restaurante-api` no Supabase com `supabase/functions/restaurant-api/index.ts` e faça o deploy.

No fechamento, o caixa pode informar desconto em porcentagem ou reais e selecionar dinheiro, cartão ou Pix. As últimas 20 contas fechadas ficam visíveis no histórico.

## Acesso do administrador e lucro por produto

Para habilitar a área administrativa:

1. No Supabase, abra o **SQL Editor** e execute `admin-products-migration.sql`. Ele cria o catálogo dos produtos e adiciona o campo de perfil das contas. Os custos ficam privados no banco.
2. Crie o usuário `admin` com a query separada comentada no final desse arquivo SQL. Substitua `ESCOLHA_SUA_SENHA_FORTE` por uma senha escolhida por você antes de executar. Não coloque essa senha no GitHub nem a envie por mensagem.
3. Publique a nova função do arquivo `supabase/functions/restaurant-api/index.ts` no Supabase e atualize `index.html` e `app.js` no GitHub para o Render atualizar o site.
4. Entre como `admin`. O sistema abrirá a área **Administrador**. Cadastre o custo e preço de venda de cada produto; os relatórios consideram contas fechadas e descontos. Contas já fechadas antes dessa atualização podem aparecer sem custo histórico, pois o sistema não tinha registrado o custo no momento da venda.

Somente o administrador recebe os custos e o relatório de lucro. Os atendentes e o caixa continuam vendo pedidos, valores e pagamentos sem acesso aos custos.

## Configurações de usuários

Com a sessão de administrador aberta, clique nas iniciais no canto superior direito e depois em **Configurações**. A tela permite criar contas de equipe com usuário e senha, redefinir a senha de contas da equipe e ativar/desativar acessos. Cada nova conta recebe o perfil de equipe; as contas administrativas não podem ser alteradas por essa tela.

Para ativar essa gestão, execute `admin-user-management.sql` no SQL Editor do Supabase, publique `supabase/functions/restaurant-api/index.ts` e atualize `index.html` e `app.js` no GitHub. Senhas precisam ter pelo menos 8 caracteres. A redefinição ou desativação encerra as sessões existentes do usuário.

## Identificação do atendente por pedido

Execute `order-attribution-migration.sql` no SQL Editor do Supabase e publique a versão atualizada da Edge Function. Os pedidos novos guardam o usuário que iniciou o atendimento; o nome aparece no cartão da mesa, no pedido do Caixa e no histórico. Pedidos anteriores à migration ficam como não identificados.

## Variações de bebidas

Execute `beverage-variants-migration.sql` no SQL Editor do Supabase para adicionar água com gás, Coca-Cola e Coca-Cola Zero. No cardápio, os grupos **Água** e **Refrigerante** expandem para mostrar as opções. Os preços iniciais das novas opções seguem os valores atuais da categoria e podem ser ajustados pelo administrador.

## Comandas por número ou nome

No SQL Editor do Supabase, execute `comanda-nome-migration.sql` e depois `comanda-ilimitada-migration.sql`. Publique também a função `restaurant-api` atualizada e envie `app.js`, `index.html` e os arquivos SQL ao GitHub. As 12 comandas iniciais continuam visíveis; use **Nova numerada** ou **Por nome** para abrir outras sem limite prático. Ao abrir uma comanda, use **Alterar nome** para corrigir ou trocar o nome; a mudança será salva no pedido e aparecerá no Caixa e no histórico. O botão da casinha retorna à lista inicial de comandas.

## Estoque por categoria

Execute `inventory-migration.sql` no SQL Editor do Supabase uma vez. Publique a função `restaurant-api` atualizada e envie `app.js`, `index.html` e a migration ao GitHub. A aba **Estoque** fica disponível para a equipe: atendentes e caixa consultam nome, categoria e quantidade em unidades, sem controles de alteração. Somente o administrador pode cadastrar/remover itens e corrigir quantidades. Ao cadastrar um produto novo no estoque, informe o preço de venda: ele também será criado no cardápio e poderá ser lançado na comanda. Para itens que já existem no cardápio, selecione o produto existente. Itens antigos sem vínculo podem ser publicados na comanda informando o preço na própria linha do estoque. A baixa é atômica e acontece ao enviar o pedido; o sistema impede estoque negativo e avisa quando a quantidade não é suficiente.
