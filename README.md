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
| `SPOTIFY_CLIENT_ID` | Login no Spotify para importar playlists da própria conta. Redirect URI: `https://victor-r.github.io/bpm-fast/` |

Atenção: o site é estático, então as chaves aparecem no `config.js` publicado. Elas não ficam no código, mas quem abrir o site consegue vê-las. Restrinja a chave do YouTube por referenciador HTTP (`https://victor-r.github.io/*`) no Google Cloud. O Client ID do Spotify é público por natureza. A chave do GetSongBPM não tem restrição; para escondê-la de verdade seria preciso um proxy no servidor.

O GitHub Pages precisa estar com Source = **GitHub Actions** (Settings → Pages).

Os dados ficam no `localStorage` do aparelho. Use Ajustes → Backup para copiar.

Sem build: é só `index.html`, `sw.js` e o manifest. Ao publicar mudanças, troque a versão `V` em `sw.js`.
