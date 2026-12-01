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
- **Reconhecimento automático:**
  - do nome do arquivo e do `ComicInfo.xml` de dentro do CBZ;
  - do catálogo embutido de heróis e sagas (`js/catalog.js`);
  - das páginas da Marvel Database, da DC Database e do AniList.
  - Tudo é editável na tela do item.
- **Importação em lote:**
  - arquivos ou uma pasta inteira (arrastar a pasta também funciona);
  - cada arquivo é procurado no catálogo e ganha série, número, data de lançamento, autores e personagens;
  - quando há mais de uma edição possível (por exemplo, *Amazing Spider-Man 001* sem ano), o app mostra as opções com o ano de capa para você escolher;
  - **Adicionar → Reconhecer a estante** faz o mesmo com o que já estava na estante.
- **Conquistas:**
  - XP e níveis;
  - por hábito: sequência de dias, maratonas, leitura de madrugada;
  - por herói, equipe, editora e autor;
  - por saga, arco ou série concluídos;
  - por era e formato.
- **Estante:** filtros por período de publicação, década, formato e texto. A página **Últimos adicionados** agrupa por data de chegada.
- **Backup:** exporta e importa JSON para levar progresso, metadados e listas entre PC e iPhone.

## Lançamentos e busca além da estante

A aba **Lançamentos** mostra o que existe lá fora, não só o que você já adicionou. Tudo vem de catálogos abertos, consultados direto do navegador, sem chave. Só aparece o que já foi lançado até hoje.

- **HQs da semana (Marvel e DC):**
  - lançamentos de cada semana com data exata, roteiro, arte, personagens e sinopse;
  - navegue semana a semana ou pule para qualquer data desde 1939;
  - filtre por editora, por edição ou encadernado e por texto.
- **Mangás, manhwas e manhuas (AniList):**
  - estreias recentes, em alta, mais populares e mais bem avaliados;
  - filtros por país, gênero, status e ano de estreia;
  - na página da obra, links para ler oficialmente (MANGA Plus, VIZ, Webtoon…), obras relacionadas e recomendações.
- **Livros e volumes (Open Library):**
  - volumes de mangá, encadernados e graphic novels publicados, com data da edição;
  - filtros por idioma, assunto e ano.
- **Busca única:** procura ao mesmo tempo na estante, nas wikis Marvel e DC, no AniList, no Open Library e no Internet Archive.
- **Navegação:**
  - de uma edição para a série completa, as edições vizinhas, cada personagem ou cada autor;
  - em personagem e autor, as edições mais recentes até hoje.
- **Minha lista:**
  - **Quero ler**;
  - **Acompanhando:** séries e mangás seguidos; o último lançamento de cada série aparece no Início.
- **Tenho o arquivo:** na página de uma obra, importa o seu CBZ/CBR/PDF já com série, número, data de lançamento, autores e personagens do catálogo.
- **Grátis e livres:**
  - quadrinhos em domínio público ou com licença livre do [Wikimedia Commons](https://commons.wikimedia.org), que confere os direitos de cada arquivo e só aceita obras assim;
  - exemplos: gibis da Era de Ouro (Zip Comics, Blue Ribbon, Whiz Comics, Casper, Turok), tiras de jornal (Tarzan, Buck Rogers) e *O Tico-Tico* (1905);
  - **Ler agora** abre por streaming, e **Baixar para a estante** guarda o PDF no aparelho;
  - filtros por década e busca.
- **Ler ou comprar oficialmente:** cada obra traz atalhos para buscar a edição nas lojas.
  - HQs: Marvel Unlimited, DC Universe Infinite, Kindle/comiXology e Google Play; edição brasileira na Panini e na Amazon Brasil.
  - Mangás: serviços oficiais (MANGA Plus, VIZ, Webtoon…) e edição brasileira na Panini, na JBC e na NewPOP.
- **Conquistas novas:**
  - *Saído do forno*: concluir uma edição até 30 dias depois do lançamento;
  - *Da lista para a leitura*: concluir algo da lista Quero ler.

Fontes: [Marvel Database](https://marvel.fandom.com) e [DC Database](https://dc.fandom.com) (comunidades Fandom, CC BY-SA), [AniList](https://anilist.co), [Open Library](https://openlibrary.org) e [Wikimedia Commons](https://commons.wikimedia.org). As respostas ficam em cache no aparelho, então o que já foi visto abre sem rede.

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
- **Lançamentos semanais com data exata** existem para Marvel e DC (inclui selos como Vertigo e licenciados como Star Wars). Image, Dark Horse, IDW e outras aparecem como encadernados no Open Library e nas buscas. A cobertura de editoras brasileiras (Panini, JBC, Pipoca & Nanquim) ainda é pequena no Open Library.
- **Acervo livre é pequeno:** no Commons, o acervo curado tem algumas dezenas de gibis. A busca encontra mais PDFs livres, mas nem todos são quadrinhos.
- **Busca nas lojas:** os atalhos só abrem a busca no site de cada loja. A da Panini bloqueia verificação automática, então não foi possível testá-la daqui.
- **Catálogo não é leitura:** para ler, adicione o seu arquivo, use os links oficiais da obra ou procure uma cópia gratuita no Internet Archive.
- **iPhone:** o Safari pode limpar os dados de sites pouco usados. O app pede armazenamento persistente, e instalar na Tela de Início ajuda a manter os dados.

## Estrutura

```
index.html            casca do app
css/app.css           estilos
js/app.js             rotas e telas
js/reader.js          leitor
js/formats.js         abertura de CBZ/CBR/CB7/PDF
js/sources.js         arquivos, links, torrent, Internet Archive
js/discover.js        catálogo: wikis Marvel/DC, AniList, Open Library, cache
js/discover-views.js  telas de Lançamentos, busca, obra, série, listas e acervo livre
js/match.js           reconhecimento de arquivos pelo catálogo
js/metadata.js        nome do arquivo, ComicInfo, AniList, enriquecimento
js/catalog.js         heróis, equipes, sagas, arcos, mangás conhecidos
js/segments.js        segmentações
js/achievements.js    conquistas, XP e níveis
js/store.js, db.js    estado e IndexedDB
sw.js                 cache offline
vendor/libarchive     leitura de RAR/7z (WebAssembly, licença MIT)
```
