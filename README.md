# Gibiteca

Biblioteca e leitor pessoal de HQs e mangás. Abre no navegador do PC e se instala no iPhone como app, sem servidor: tudo roda no navegador e fica guardado no próprio aparelho.

## O que faz

- **Leitor:** CBZ, CBR, CB7, ZIP, RAR, PDF e imagens. Tem esquerda→direita, direita→esquerda (mangá), rolagem vertical (webtoon), página dupla com a tela na horizontal, zoom com toque duplo e cartão de fim com a próxima edição da série.
- **Fontes:**
  - arquivos do aparelho (no iPhone, o app Arquivos mostra iCloud e Google Drive);
  - link direto por streaming;
  - magnet ou `.torrent` (WebTorrent);
  - busca no Internet Archive.
- **Segmentações:**
  - heróis e personagens, equipes;
  - sagas e eventos, arcos (com checklist de ordem de leitura e o que falta);
  - séries, editoras, universos;
  - autores, gêneros, eras dos quadrinhos, formato, demografia de mangá, décadas, status.
- **Reconhecimento automático:** nome do arquivo, `ComicInfo.xml` dentro do CBZ, catálogo embutido de heróis e sagas (`js/catalog.js`) e AniList para mangás e manhwas. Tudo é editável na tela do item.
- **Conquistas:**
  - XP e níveis;
  - por hábito: sequência de dias, maratonas, leitura de madrugada;
  - por herói, equipe, editora e autor;
  - por saga, arco ou série concluídos;
  - por era e formato.
- **Estante:** filtros por período de publicação, década, formato e texto. A página **Últimos adicionados** agrupa por data de chegada.
- **Backup:** exporta e importa JSON para levar progresso e metadados entre PC e iPhone.

## Publicar no GitHub Pages

1. Crie um repositório vazio no GitHub, por exemplo `gibiteca`.
2. Nesta pasta, rode:
   ```bash
   git remote add origin https://github.com/<seu-usuario>/gibiteca.git
   git push -u origin main
   ```
3. No GitHub, abra **Settings → Pages** e, em **Source**, escolha **GitHub Actions**. O workflow `.github/workflows/pages.yml` publica a cada push na `main`.
4. O endereço fica `https://<seu-usuario>.github.io/gibiteca/`.

## Instalar no iPhone

1. Abra o endereço no **Safari**.
2. Toque em **Compartilhar → Adicionar à Tela de Início**.
3. O app abre em tela cheia, como um aplicativo.

## Rodar no PC (desenvolvimento)

```bash
python -m http.server 8765
# abra http://localhost:8765/
```

## Limites que valem saber

- **Dados por aparelho.** Cada navegador tem a sua biblioteca. Use **Ajustes → Backup** para sincronizar. Arquivos importados do aparelho não vão no backup; itens por link, Internet Archive e magnet funcionam em qualquer aparelho.
- **Links de outros sites** só abrem se o servidor permitir leitura pelo navegador (CORS). Se não permitir, o app avisa. Uma saída é baixar o arquivo e importá-lo.
- **Torrent no navegador** só conecta a peers WebRTC e WebSeeds. Torrents semeados apenas por clientes tradicionais (qBittorrent etc.) não iniciam.
- **iPhone:** o Safari pode limpar os dados de sites pouco usados. O app pede armazenamento persistente, e instalar na Tela de Início ajuda a manter os dados.

## Estrutura

```
index.html            casca do app
css/app.css           estilos
js/app.js             rotas e telas
js/reader.js          leitor
js/formats.js         abertura de CBZ/CBR/CB7/PDF
js/sources.js         arquivos, links, torrent, Internet Archive
js/metadata.js        nome do arquivo, ComicInfo, AniList, enriquecimento
js/catalog.js         heróis, equipes, sagas, arcos, mangás conhecidos
js/segments.js        segmentações
js/achievements.js    conquistas, XP e níveis
js/store.js, db.js    estado e IndexedDB
sw.js                 cache offline
vendor/libarchive     leitura de RAR/7z (WebAssembly, licença MIT)
```
