# Mesa Certa

Interface de pedidos por mesa conectada ao Supabase. Atendentes e caixa consultam o mesmo banco, com atualização em tempo real.

## 1. Criar e configurar o Supabase

1. Crie um projeto em [supabase.com](https://supabase.com/).
2. Abra **SQL Editor → New query**, cole o conteúdo de `supabase-setup.sql` e clique em **Run**.
3. Em **Project Settings → API**, copie o **Project URL** e a chave **Publishable** (ou a chave pública legada `anon`).
4. No arquivo `app.js`, substitua os dois valores `COLE_...` no início do arquivo pelos valores do seu projeto.
5. Em **Authentication → Users**, crie um usuário da equipe com e-mail e senha. Desative a opção de permitir que qualquer pessoa crie conta, se ela estiver ativa.

Não use nem compartilhe a chave `secret` ou `service_role` no app. O SQL ativa Row Level Security e permite consultar ou alterar pedidos apenas após login.

## 2. Publicar no Render

Envie `index.html`, `app.js` e `supabase-setup.sql` para a raiz do repositório do GitHub e confirme as alterações. No Render, crie um **Static Site** ligado ao repositório, branch `main`, deixe **Root Directory** e **Build Command** vazios, e use `.` em **Publish Directory**. O Render publica o site e atualiza após novos commits.

## Como testar

Abra o endereço do Render em dois aparelhos, entre com o usuário criado no Supabase, registre um item em uma mesa no celular e confira a atualização na tela **Caixa** do computador.

O Supabase precisa estar configurado e conectado para o login e a sincronização funcionarem. A tela exige e-mail e senha de uma conta criada no painel do Supabase; o usuário de demonstração `teste / teste` não é mais aceito.
