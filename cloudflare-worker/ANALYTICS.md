# Estatísticas do GA4 no painel

O painel consulta `GET /analytics?days=30` no mesmo Worker de publicação. O Worker verifica a sessão no Supabase Auth e a autorização `is_site_admin` antes de ler o cache ou chamar o Google. O navegador usa a URL já configurada em `VITE_PUBLISH_WORKER_URL`.

## Google Cloud

1. No projeto que vai atender o Worker, habilite **Google Analytics Data API** (`analyticsdata.googleapis.com`).
2. Crie uma conta de serviço exclusiva para a leitura do GA4. Gere uma chave JSON para essa conta e guarde o arquivo fora do repositório. O Worker usa o escopo `analytics.readonly`.

## Google Analytics

1. Abra **Administrador → Detalhes da propriedade** e copie o **ID numérico da propriedade** que recebe os eventos do site. O identificador de medição que começa com `G-` pertence ao fluxo da Web.
2. Em **Administrador → Gerenciamento de acesso à propriedade**, adicione o e-mail da conta de serviço com a função **Visualizador**. Conceda o acesso na propriedade correta, mesmo se a conta de serviço já existir no Google Cloud.
3. Confirme que o fluxo registra `whatsapp_click` quando o visitante autorizou a coleta e acionou um link de WhatsApp. A Data API consulta os eventos que o GA4 já recebeu, inclusive quando não houver dados nos períodos selecionados.

## Cloudflare

Configure as duas variáveis como segredos do Worker de publicação, usando o Dashboard ou a CLI. Execute os comandos somente no ambiente que pretende configurar. Para testar, use a propriedade e o Worker de homologação.

```powershell
npx wrangler secret put GA4_PROPERTY_ID --config cloudflare-worker/wrangler.toml
Get-Content -Raw -LiteralPath 'C:\fora-do-projeto\conta-ga4.json' |
  npx wrangler secret put GA4_SERVICE_ACCOUNT_JSON --config cloudflare-worker/wrangler.toml
```

Informe o ID numérico quando solicitado. O segundo comando envia o conteúdo completo do JSON pelo stdin. Os segredos também podem ser inseridos nas variáveis do Worker no Dashboard. Mantenha configurados `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `ALLOWED_ORIGIN` no mesmo ambiente. Guarde as chaves e o ID fora das variáveis `VITE_` e dos arquivos versionados.

## Leitura e verificação

- Abra **Estatísticas do site** no ADM. Verifique os filtros de 7, 30 e 90 dias e o botão **Atualizar**. O Worker guarda os relatórios do período por cinco minutos e o dado em tempo real por 30 segundos por instância, compartilhando consultas simultâneas para o mesmo período.
- Os períodos incluem o dia atual no fuso da propriedade. O gráfico e as distribuições usam sessões, e a localização mostra até dez entradas em cada nível. As sessões atribuídas ao Google são agrupadas antes da classificação em acesso direto, redes sociais, referências e outras origens. Os números dependem do processamento e dos limites de privacidade do GA4.
- O indicador dos últimos 30 minutos usa o relatório em tempo real. Um traço indica uma métrica sem valor retornado. A ausência de uma série gera uma mensagem de ausência de dados.
- Se a consulta falhar, confira o ID da propriedade, a API habilitada e a função do e-mail da conta de serviço na propriedade. Se a chave foi exposta ou perdeu a validade, revogue-a no Google Cloud, gere outra e atualize o segredo no Cloudflare.

[Guia da Data API](https://developers.google.com/analytics/devguides/reporting/data/v1/quickstart), [autenticação de contas de serviço](https://developers.google.com/identity/protocols/oauth2/service-account) e [segredos do Cloudflare Workers](https://developers.cloudflare.com/workers/configuration/secrets/).
