# 🪚 Anderson Carpintaria e Reformas

![Anderson Carpintaria e Reformas](public/anderson-carpintaria-logo.png)

Site profissional para apresentação dos serviços de **Anderson Carpintaria e Reformas**, com foco em carpintaria, estruturas em madeira, telhados, decks, pergolados, piso vinílico, alvenaria e reformas em geral.

## 🔨 Serviços

- 🪚 Carpintaria
- 🪵 Estruturas em madeira
- 🌿 Decks
- 🏡 Pergolados
- 🏠 Telhados e coberturas
- 🚪 Portas e aberturas
- 🧩 Piso vinílico click
- 🧱 Alvenaria
- 🛠️ Reformas
- 🎨 Revestimentos
- 🏗️ Lajes e vigamento
- 📐 Caixaria e radier

## 📌 Sobre o projeto

Este projeto foi desenvolvido para apresentar de forma profissional os serviços da **Anderson Carpintaria e Reformas**, com visual moderno, responsivo e voltado para captação de clientes.

O site conta com:

- 🖼️ Galeria de imagens por categoria
- 🎥 Vídeo principal
- ⭐ Avaliações de clientes
- 🔐 Painel administrativo
- 🌍 Conteúdo global via Supabase
- 🚀 Publicação via GitHub Pages
- ☁️ Worker Cloudflare para automações de publicação
- 📊 Contador global de visitas
- 📍 Histórico de visitas no Supabase, com a região dos registros anteriores quando disponível
- 📈 Google Analytics 4 opcional, com preferência de privacidade no rodapé
- 🧰 Fluxo duplo de publicação: Supabase e GitHub

## 🚀 Tecnologias utilizadas

- ⚛️ React 19
- ⚡ Vite 7
- 🟨 JavaScript
- 🎨 CSS3
- 🧩 HTML5
- 🗄️ Supabase
- ☁️ Cloudflare Workers
- 🐙 GitHub
- 📄 GitHub Pages
- 🤖 GitHub Actions
- 🔐 Variáveis de ambiente
- 🛠️ VS Code
- 📦 npm

## 🧠 Funcionalidades principais

- ✅ Site responsivo para desktop e mobile
- ✅ Galeria separada por categoria
- ✅ Avaliações públicas, pendentes e privadas
- ✅ Painel ADM com controle por destino
- ✅ Publicação independente no Supabase
- ✅ Publicação independente no GitHub
- ✅ Backup estático pelo GitHub Pages
- ✅ Upload e exclusão de fotos
- ✅ Upload, publicação e exclusão de avaliações
- ✅ Controle visual por destino: GitHub e Supabase
- ✅ Keepalive local para apoiar o uso contínuo do Supabase
- ✅ Deploy automatizado pelo GitHub Actions

## Google Analytics 4

Quando habilitado no build de produção, o site carrega a tag `G-NCWMVH8XJT` somente após o visitante aceitar os cookies de análise. O evento `whatsapp_click` usa o parâmetro `placement` com os valores `hero` e `footer`.

O GA4 vem desativado no build. A configuração atual do fluxo tem **Medição otimizada** e **Permitir recursos de dados fornecidos pelo usuário** ativadas. A coleta automática de cliques externos pode enviar o endereço completo do WhatsApp, incluindo o número de telefone e o texto de abertura.

Para habilitar a integração, desative a **Medição otimizada** em **Administrador → Fluxos de dados → fluxo da Web** e desative **Permitir recursos de dados fornecidos pelo usuário** em **Configurar definições da tag**. Depois, defina `VITE_GA4_ENABLED=true` no ambiente do build de produção. No GitHub Actions, use uma variável do repositório com esse nome. A preferência do visitante continua sendo exigida.

O contador público e o histórico do Supabase são independentes do GA4. Novas visitas e avaliações são registradas sem consultar a localização por IP.

## 🧭 Fluxo de publicação

### ☁️ Publicar no Supabase

Usado para:

- mídias globais
- galeria dinâmica
- avaliações dinâmicas
- estados públicos do painel

### 🐙 Publicar no GitHub

Usado para:

- publicar fotos da galeria em JSON/arquivos estáticos
- publicar avaliações em JSON estático
- manter um espelho público via GitHub Pages

## 📞 Contato

- 📱 WhatsApp: 48 99169-1906
- 📧 E-mail: anderson090485@gmail.com
- 🌐 Site profissional: https://anderson0617.github.io/anderson-carpintaria-reformas/
- 💼 Portfólio Dev: https://anderson0617.github.io/-meu-portfolio/
- 🔗 LinkedIn: https://www.linkedin.com/in/anderson-olivera-dev

## 📍 Região de atendimento

- São José - SC
- Florianópolis - SC
- Palhoça - SC
- Biguaçu - SC
- Grande Florianópolis

## 📌 Status

- ✅ Projeto em funcionamento
- 🛠️ Em refinamento visual e melhorias contínuas
- 🚀 Publicado via GitHub Pages
- 🌍 Conteúdo global com Supabase e backup estático no GitHub
