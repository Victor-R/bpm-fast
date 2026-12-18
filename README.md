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

## Chaves (opcionais, ficam só no aparelho)

- **GetSongBPM:** cadastro gratuito em getsongbpm.com/api (exige link de volta para o site, já incluso no app).
- **YouTube Data API:** chave do Google Cloud com a YouTube Data API v3 ativada.
- **Spotify:** crie um app em developer.spotify.com, copie o Client ID e cadastre como Redirect URI o endereço mostrado em Ajustes. Pelas regras do Spotify, só importa playlists da própria conta.

Os dados ficam no `localStorage` do aparelho. Use Ajustes → Backup para copiar.

Sem build: é só `index.html`, `sw.js` e o manifest. Ao publicar mudanças, troque a versão `V` em `sw.js`.
