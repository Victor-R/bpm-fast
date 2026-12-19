# BPM Fast

Metrônomo com playlists de BPM para shows e ensaios. App web instalável (PWA) para Android e iPhone.

- **Metrônomo:** play/stop, ajuste de BPM, tap tempo, acento por compasso, música anterior/próxima e "Salvar novo BPM".
- **Playlists:** criar, renomear, excluir, reordenar e pesquisar (em todas as playlists ou dentro de uma).
- **Importação:** links de faixas do Spotify e do YouTube, ou playlists inteiras (exige chaves em Ajustes).
- **BPM:** busca em cascata em [GetSongBPM.com](https://getsongbpm.com), Deezer e ReccoBeats; quando não achar, tap tempo ou valor manual.

## Instalar no celular

Abra o link do GitHub Pages no navegador do celular:
- **iPhone (Safari):** Compartilhar → "Adicionar à Tela de Início".
- **Android (Chrome):** menu ⋮ → "Instalar app".

## Chaves (variáveis de ambiente)

O deploy roda pelo GitHub Actions (`.github/workflows/pages.yml`) e gera `config.js` a partir destes secrets do repositório (Settings → Secrets and variables → Actions):

| Secret | Para quê |
|---|---|
| `GETSONGBPM_API_KEY` | Busca de BPM no GetSongBPM (exige link de volta, já incluso no app) |
| `YOUTUBE_API_KEY` | Importar playlists do YouTube |
| `SUPABASE_URL` | Sincronização na nuvem: URL do projeto Supabase (`https://xxxx.supabase.co`) |
| `SUPABASE_ANON_KEY` | Sincronização na nuvem: chave pública (publishable `sb_publishable_…` ou a antiga anon). Nunca use a secret/service_role |
| `SPOTIFY_CLIENT_ID` | Login no Spotify para importar playlists da própria conta. Redirect URI: `https://victor-r.github.io/bpm-fast/` |

Atenção: o site é estático, então as chaves aparecem no `config.js` publicado. Elas não ficam no código, mas quem abrir o site consegue vê-las. Restrinja a chave do YouTube por referenciador HTTP (`https://victor-r.github.io/*`) no Google Cloud. O Client ID do Spotify é público por natureza. A chave do GetSongBPM não tem restrição; para escondê-la de verdade seria preciso um proxy no servidor.

O GitHub Pages precisa estar com Source = **GitHub Actions** (Settings → Pages).

Os dados ficam no `localStorage` do aparelho (funciona sem internet). Use Ajustes → Backup para copiar.

## Sincronização na nuvem (Supabase)

Com `SUPABASE_URL` e `SUPABASE_ANON_KEY` configurados, aparece em Ajustes a seção "Sincronizar na nuvem". Depois de entrar (Google ou e-mail e senha), as playlists sobem e passam a sincronizar entre aparelhos. O app continua funcionando offline; as mudanças sobem quando a conexão volta. Em conflito, vence a edição mais recente de cada playlist. Metrônomo, compasso e aba aberta continuam por aparelho.

Configuração (uma vez, na conta do Supabase, plano gratuito):

1. Crie um projeto em [supabase.com](https://supabase.com).
2. **SQL Editor** → cole `supabase/schema.sql` → Run. Cria a tabela `playlists` com Row Level Security (cada pessoa só acessa as próprias).
3. **Authentication → URL Configuration:** Site URL `https://victor-r.github.io/bpm-fast/` e, em Redirect URLs, `https://victor-r.github.io/bpm-fast/**`.
4. Login por e-mail e senha já vem ativado e não precisa editar e-mails. Ao criar a conta, o Supabase manda um link de confirmação (pode abrir no Safari; depois é só voltar ao app e tocar em Entrar). No plano gratuito sem SMTP próprio, o Supabase só envia e-mails para membros da equipe do projeto e poucos por hora. Para outros músicos usarem, configure um SMTP (Authentication → Emails → SMTP Settings) ou desligue "Confirm email" em Authentication → Sign In / Providers → Email.
5. (Opcional) **Login com Google:** no Google Cloud, crie um OAuth Client do tipo "Web application" com redirect `https://<seu-projeto>.supabase.co/auth/v1/callback`, e cole Client ID e Secret em **Authentication → Sign In / Providers → Google**.
6. **Project Settings → API Keys:** copie a URL do projeto e a chave pública para os secrets `SUPABASE_URL` e `SUPABASE_ANON_KEY` do GitHub e rode de novo o workflow "Publicar no GitHub Pages".

**Atualização (botão Sincronizar com Spotify/YouTube):** se o banco foi criado antes, rode `supabase/schema.sql` de novo no SQL Editor. Ele só adiciona a coluna `source` (link da playlist de origem). Sem ela o app continua sincronizando, mas o vínculo com o Spotify/YouTube fica só no aparelho onde a playlist foi importada.

## Sincronizar com Spotify ou YouTube

Quando uma playlist recebe um link de playlist do Spotify ou do YouTube em "Importar links", o app guarda esse link e mostra o botão **Sincronizar**. Ele lê a playlist de novo e mostra o que mudou antes de aplicar: músicas novas, músicas que saíram (com opção de manter) e mudança de ordem. Músicas que já estavam são reconhecidas pelo link (id da faixa no Spotify ou do vídeo no YouTube) e mantêm BPM, nome e edições do músico. Músicas adicionadas à mão continuam na posição em que estavam. Para uma playlist que já existe, use o botão **Vincular** dentro dela e cole o link: as músicas que já estão lá são reconhecidas pelo link e mantêm o BPM. No mesmo botão (que passa a se chamar Vínculo) dá para trocar o link ou desvincular.

A biblioteca `@supabase/supabase-js` é baixada do npm no deploy (versão fixa em `pages.yml`) e servida em `vendor/`, então fica no cache offline como o resto do app.

Sem build: é só `index.html`, `sw.js` e o manifest. Ao publicar mudanças, troque a versão `V` em `sw.js`.
