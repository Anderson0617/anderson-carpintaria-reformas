# Acesso administrativo e transição

O botão de acesso no rodapé abre o painel com e-mail e senha do Supabase Auth. **Fechar** fecha o painel. **Sair** encerra a sessão deste navegador. A autorização exige o usuário na lista `admin_private.site_admins` e um registro de sessão ativo no Supabase. Cadastro, e-mail confirmado e metadados do usuário, por si só, não concedem acesso.

## Preparar

1. Valide em um projeto de homologação ou em uma instância local do Supabase. Para um banco vazio, aplique `reviews.sql`, `gallery.sql` e `visitors.sql` antes da migração. `media-assets.sql` é opcional se `gallery.sql` já criou a tabela de mídias. Em uma instalação existente, aplique só a migração versionada.
2. No Supabase Dashboard, habilite o login por e-mail e senha. Crie o usuário em **Authentication → Users → Add user** e confirme o e-mail por um canal sob seu controle. Use uma senha exclusiva. O site não oferece cadastro ou promoção de administradores.
3. Depois de aplicar `20261223210447_secure_admin_auth.sql`, copie o UUID do usuário no Dashboard. A partir do SQL Editor ou de uma conexão administrativa, autorize a conta. Não exponha `admin_private` nas configurações da Data API.

   ```sql
   insert into admin_private.site_admins (user_id)
   values ('00000000-0000-0000-0000-000000000000'::uuid)
   on conflict do nothing;
   ```

4. Configure `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` e `VITE_PUBLISH_WORKER_URL` no build do site. Use somente a chave publicável, ou a chave legada `anon` quando necessária. No Worker, configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `ALLOWED_ORIGIN` para o mesmo ambiente. Mantenha o token do GitHub (`DISPATCH_KEY`) exclusivamente nos segredos do Worker. Use o token de homologação com acesso a um repositório de teste.

## Coordenar a transição

1. Faça backup do banco e do Storage e separe o build do site e a versão do Worker testados. Reserve uma janela curta de manutenção do ADM. Antes da troca, desative o Worker legado ou revogue seu token do GitHub para impedir publicações pela credencial compartilhada durante a janela.
2. Disponibilize o frontend novo antes de tornar o bucket privado. Ele já pode solicitar URLs assinadas no esquema anterior. A autenticação administrativa nova passa a funcionar assim que a migração e o cadastro na lista forem concluídos.
3. Aplique a migração versionada em uma transação e cadastre o administrador. A migração remove as assinaturas antigas das RPCs, substitui as permissões e torna `site-gallery` privado. Ela conserva as tabelas, seus registros, o histórico e os objetos do Storage. A galeria pública usa URLs assinadas para fotos publicadas e mídias globais em uso. Clientes com builds antigos em cache podem precisar recarregar para obter essas URLs.
4. Disponibilize a versão nova do Worker com os segredos preparados. Remova a variável `ADMIN_PUBLISH_KEY` e revogue o token antigo, se ainda estiver ativo. Confira os três perfis antes de encerrar a janela.

## Verificação e recuperação

- **Visitante** e **usuário comum** conseguem abrir mídias publicadas, ler o contador e avaliações aprovadas e enviar uma avaliação pendente ou privada. Confirme que o rascunho, o histórico de visitantes, as operações do ADM, a escrita no Storage e a publicação no Worker são recusados.
- **Administrador** consegue entrar pelo rodapé, reabrir o painel com a sessão ativa e sair. Confira avaliações, histórico, envio e exclusão de fotos, publicação selecionada e atualização das mídias existentes. Exercite a publicação no repositório de homologação. O vídeo estático continua vindo dos arquivos do site.
- Para remover o acesso de uma conta, apague seu UUID de `admin_private.site_admins` e encerre as sessões da conta no Supabase Auth. Novas operações ficam bloqueadas pelo banco e pelo Worker. URLs assinadas já emitidas são temporárias e podem continuar utilizáveis até vencerem. A listagem pública renova assinaturas de 1 hora e o painel renova as suas de 15 minutos.
- Se a migração falhar, confirme o rollback e corrija a causa em homologação. Se já tiver sido aplicada, mantenha as restrições e implante um build corrigido compatível com o novo esquema. Caso a publicação falhe, mantenha o Worker legado desligado, confira as variáveis, origens e permissões do token e reimplante uma versão do Worker que valide o Supabase Auth. Evite reativar a senha ou as permissões antigas como forma de recuperação.
- Para recuperar acesso administrativo, crie outra conta confirmada e adicione seu UUID via SQL Editor. Se uma exclusão ou um upload tiver resposta inconclusiva, confira a referência na tabela e o objeto pelo Dashboard antes de repetir ou remover arquivos órfãos. Use a API ou o Dashboard do Storage para remover objetos.

Referências oficiais. [Sessões do Supabase Auth](https://supabase.com/docs/guides/auth/sessions), [chaves da API](https://supabase.com/docs/guides/getting-started/api-keys) e [controle de acesso do Storage](https://supabase.com/docs/guides/storage/security/access-control).

Para configurar as estatísticas do painel, consulte o [guia do GA4 no Worker](../cloudflare-worker/ANALYTICS.md).
