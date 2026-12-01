// Catálogo embutido: usado para reconhecer heróis, equipes, editoras, sagas e arcos
// a partir do nome da série/arquivo. Tudo pode ser corrigido à mão na tela do item.

export const PUBLISHER_ALIASES = {
  'dc': 'DC Comics', 'dc comics': 'DC Comics', 'vertigo': 'DC Comics', 'black label': 'DC Comics', 'wildstorm': 'DC Comics',
  'marvel': 'Marvel Comics', 'marvel comics': 'Marvel Comics', 'marvel max': 'Marvel Comics', 'icon': 'Marvel Comics',
  'image': 'Image Comics', 'image comics': 'Image Comics', 'skybound': 'Image Comics', 'top cow': 'Image Comics',
  'dark horse': 'Dark Horse', 'dark horse comics': 'Dark Horse', 'idw': 'IDW', 'idw publishing': 'IDW',
  'boom': 'BOOM! Studios', 'boom studios': 'BOOM! Studios', 'dynamite': 'Dynamite', 'valiant': 'Valiant',
  'panini': 'Panini', 'panini comics': 'Panini', 'abril': 'Editora Abril', 'editora abril': 'Editora Abril',
  'mythos': 'Mythos', 'pipoca e nanquim': 'Pipoca & Nanquim', 'devir': 'Devir',
  'mauricio de sousa': 'Mauricio de Sousa Produções', 'msp': 'Mauricio de Sousa Produções',
  'shueisha': 'Shueisha', 'kodansha': 'Kodansha', 'shogakukan': 'Shogakukan', 'hakusensha': 'Hakusensha',
  'square enix': 'Square Enix', 'viz': 'VIZ Media', 'viz media': 'VIZ Media', 'jbc': 'JBC', 'newpop': 'NewPOP',
  'bonelli': 'Sergio Bonelli', 'sergio bonelli': 'Sergio Bonelli',
  'dargaud': 'Dargaud', 'dupuis': 'Dupuis', 'casterman': 'Casterman', 'glenat': 'Glénat', 'les humanoides associes': 'Les Humanoïdes Associés',
};

export const UNIVERSE_BY_PUBLISHER = {
  'DC Comics': 'Universo DC',
  'Marvel Comics': 'Universo Marvel',
  'Mauricio de Sousa Produções': 'Turma da Mônica',
};

export const EUROPEAN = new Set(['Dargaud', 'Dupuis', 'Casterman', 'Glénat', 'Les Humanoïdes Associés', 'Sergio Bonelli']);
export const BRAZILIAN = new Set(['Mauricio de Sousa Produções', 'Editora Abril']);

// Heróis e personagens. aliases em minúsculas, sem acento.
export const HEROES = [
  // DC
  { name: 'Batman', aliases: ['batman', 'bruce wayne', 'detective comics'], publisher: 'DC Comics', teams: ['Liga da Justiça', 'Bat-família'] },
  { name: 'Superman', aliases: ['superman', 'super homem', 'action comics', 'clark kent'], publisher: 'DC Comics', teams: ['Liga da Justiça'] },
  { name: 'Mulher-Maravilha', aliases: ['wonder woman', 'mulher maravilha'], publisher: 'DC Comics', teams: ['Liga da Justiça'] },
  { name: 'Flash', aliases: ['flash', 'the flash', 'barry allen', 'wally west'], publisher: 'DC Comics', teams: ['Liga da Justiça'] },
  { name: 'Lanterna Verde', aliases: ['green lantern', 'lanterna verde', 'hal jordan', 'green lantern corps'], publisher: 'DC Comics', teams: ['Liga da Justiça', 'Tropa dos Lanternas Verdes'] },
  { name: 'Aquaman', aliases: ['aquaman'], publisher: 'DC Comics', teams: ['Liga da Justiça'] },
  { name: 'Arqueiro Verde', aliases: ['green arrow', 'arqueiro verde'], publisher: 'DC Comics', teams: ['Liga da Justiça'] },
  { name: 'Caçador de Marte', aliases: ['martian manhunter', 'cacador de marte'], publisher: 'DC Comics', teams: ['Liga da Justiça'] },
  { name: 'Coringa', aliases: ['joker', 'coringa', 'the killing joke', 'piada mortal'], publisher: 'DC Comics', teams: [] },
  { name: 'Arlequina', aliases: ['harley quinn', 'arlequina'], publisher: 'DC Comics', teams: ['Esquadrão Suicida'] },
  { name: 'Robin', aliases: ['robin', 'dick grayson', 'damian wayne'], publisher: 'DC Comics', teams: ['Bat-família', 'Jovens Titãs'] },
  { name: 'Asa Noturna', aliases: ['nightwing', 'asa noturna'], publisher: 'DC Comics', teams: ['Bat-família', 'Jovens Titãs'] },
  { name: 'Batgirl', aliases: ['batgirl', 'barbara gordon'], publisher: 'DC Comics', teams: ['Bat-família'] },
  { name: 'Mulher-Gato', aliases: ['catwoman', 'mulher gato', 'selina kyle'], publisher: 'DC Comics', teams: [] },
  { name: 'Supergirl', aliases: ['supergirl', 'kara zor el'], publisher: 'DC Comics', teams: [] },
  { name: 'Shazam', aliases: ['shazam', 'captain marvel jr'], publisher: 'DC Comics', teams: [] },
  { name: 'Monstro do Pântano', aliases: ['swamp thing', 'monstro do pantano'], publisher: 'DC Comics', teams: [] },
  { name: 'John Constantine', aliases: ['hellblazer', 'constantine'], publisher: 'DC Comics', teams: [] },
  { name: 'Sandman (Sonho)', aliases: ['sandman', 'morpheus'], publisher: 'DC Comics', teams: ['Perpétuos'] },
  // Marvel
  { name: 'Homem-Aranha', aliases: ['spider man', 'spiderman', 'homem aranha', 'peter parker', 'miles morales', 'amazing spider man', 'spectacular spider man', 'web of spider man'], publisher: 'Marvel Comics', teams: ['Vingadores'] },
  { name: 'Wolverine', aliases: ['wolverine', 'logan', 'old man logan'], publisher: 'Marvel Comics', teams: ['X-Men', 'Vingadores'] },
  { name: 'Hulk', aliases: ['hulk', 'incredible hulk', 'incrivel hulk', 'bruce banner'], publisher: 'Marvel Comics', teams: ['Vingadores'] },
  { name: 'Thor', aliases: ['thor', 'mighty thor', 'journey into mystery'], publisher: 'Marvel Comics', teams: ['Vingadores'] },
  { name: 'Homem de Ferro', aliases: ['iron man', 'homem de ferro', 'tony stark', 'invincible iron man'], publisher: 'Marvel Comics', teams: ['Vingadores'] },
  { name: 'Capitão América', aliases: ['captain america', 'capitao america', 'steve rogers'], publisher: 'Marvel Comics', teams: ['Vingadores'] },
  { name: 'Viúva Negra', aliases: ['black widow', 'viuva negra', 'natasha romanoff'], publisher: 'Marvel Comics', teams: ['Vingadores'] },
  { name: 'Demolidor', aliases: ['daredevil', 'demolidor', 'matt murdock'], publisher: 'Marvel Comics', teams: [] },
  { name: 'Justiceiro', aliases: ['punisher', 'justiceiro', 'frank castle'], publisher: 'Marvel Comics', teams: [] },
  { name: 'Deadpool', aliases: ['deadpool'], publisher: 'Marvel Comics', teams: ['X-Force'] },
  { name: 'Venom', aliases: ['venom', 'eddie brock'], publisher: 'Marvel Comics', teams: [] },
  { name: 'Doutor Estranho', aliases: ['doctor strange', 'dr strange', 'doutor estranho'], publisher: 'Marvel Comics', teams: ['Vingadores'] },
  { name: 'Pantera Negra', aliases: ['black panther', 'pantera negra', 'tchalla'], publisher: 'Marvel Comics', teams: ['Vingadores'] },
  { name: 'Capitã Marvel', aliases: ['captain marvel', 'capita marvel', 'carol danvers'], publisher: 'Marvel Comics', teams: ['Vingadores'] },
  { name: 'Surfista Prateado', aliases: ['silver surfer', 'surfista prateado'], publisher: 'Marvel Comics', teams: [] },
  { name: 'Thanos', aliases: ['thanos', 'infinity gauntlet', 'desafio infinito'], publisher: 'Marvel Comics', teams: [] },
  { name: 'Magneto', aliases: ['magneto'], publisher: 'Marvel Comics', teams: [] },
  { name: 'Jean Grey / Fênix', aliases: ['jean grey', 'phoenix', 'fenix negra', 'dark phoenix'], publisher: 'Marvel Comics', teams: ['X-Men'] },
  { name: 'Motoqueiro Fantasma', aliases: ['ghost rider', 'motoqueiro fantasma'], publisher: 'Marvel Comics', teams: [] },
  { name: 'Cavaleiro da Lua', aliases: ['moon knight', 'cavaleiro da lua'], publisher: 'Marvel Comics', teams: [] },
  { name: 'Conan', aliases: ['conan'], publisher: null, teams: [] },
  // Outras editoras
  { name: 'Spawn', aliases: ['spawn'], publisher: 'Image Comics', teams: [] },
  { name: 'Invencível', aliases: ['invincible', 'invencivel'], publisher: 'Image Comics', teams: [] },
  { name: 'Hellboy', aliases: ['hellboy', 'bprd', 'b p r d'], publisher: 'Dark Horse', teams: ['A.I.D.P.'] },
  { name: 'Tartarugas Ninja', aliases: ['teenage mutant ninja turtles', 'tmnt', 'tartarugas ninja'], publisher: 'IDW', teams: ['Tartarugas Ninja'] },
  { name: 'Mônica', aliases: ['turma da monica', 'monica'], publisher: 'Mauricio de Sousa Produções', teams: ['Turma da Mônica'] },
  { name: 'Cebolinha', aliases: ['cebolinha'], publisher: 'Mauricio de Sousa Produções', teams: ['Turma da Mônica'] },
  { name: 'Tex', aliases: ['tex', 'tex willer'], publisher: 'Sergio Bonelli', teams: [] },
  { name: 'Dylan Dog', aliases: ['dylan dog'], publisher: 'Sergio Bonelli', teams: [] },
  { name: 'Asterix', aliases: ['asterix'], publisher: null, teams: [] },
  { name: 'Tintim', aliases: ['tintin', 'tintim'], publisher: 'Casterman', teams: [] },
  { name: 'Corto Maltese', aliases: ['corto maltese'], publisher: 'Casterman', teams: [] },
];

// Equipes reconhecidas pelo nome da série.
export const TEAMS = [
  { name: 'Vingadores', aliases: ['avengers', 'vingadores', 'new avengers', 'mighty avengers'], publisher: 'Marvel Comics' },
  { name: 'X-Men', aliases: ['x men', 'uncanny x men', 'astonishing x men', 'new x men', 'x factor', 'x force', 'novos mutantes', 'new mutants'], publisher: 'Marvel Comics' },
  { name: 'Quarteto Fantástico', aliases: ['fantastic four', 'quarteto fantastico'], publisher: 'Marvel Comics' },
  { name: 'Guardiões da Galáxia', aliases: ['guardians of the galaxy', 'guardioes da galaxia'], publisher: 'Marvel Comics' },
  { name: 'Liga da Justiça', aliases: ['justice league', 'jla', 'liga da justica', 'justice league of america'], publisher: 'DC Comics' },
  { name: 'Jovens Titãs', aliases: ['teen titans', 'new teen titans', 'jovens titas', 'titans'], publisher: 'DC Comics' },
  { name: 'Esquadrão Suicida', aliases: ['suicide squad', 'esquadrao suicida'], publisher: 'DC Comics' },
  { name: 'Sociedade da Justiça', aliases: ['justice society', 'jsa'], publisher: 'DC Comics' },
  { name: 'Watchmen', aliases: ['watchmen'], publisher: 'DC Comics' },
];

// Sagas, eventos e arcos clássicos. parts: séries + intervalo de edições.
// years (opcional) evita confundir volumes diferentes da mesma série.
export const SAGAS = [
  { name: 'Batman: Ano Um', type: 'arco', hero: 'Batman', parts: [{ series: ['batman'], from: 404, to: 407 }], years: [1986, 1988] },
  { name: 'Batman: O Cavaleiro das Trevas', type: 'saga', hero: 'Batman', parts: [{ series: ['the dark knight returns', 'dark knight returns', 'batman the dark knight returns', 'o cavaleiro das trevas'], from: 1, to: 4 }] },
  { name: 'Batman: O Longo Dia das Bruxas', type: 'saga', hero: 'Batman', parts: [{ series: ['batman the long halloween', 'the long halloween', 'o longo dia das bruxas'], from: 1, to: 13 }] },
  { name: 'Batman: A Queda do Morcego', type: 'arco', hero: 'Batman', parts: [{ series: ['batman'], from: 491, to: 500 }], years: [1993, 1993] },
  { name: 'Batman: Silêncio', type: 'arco', hero: 'Batman', parts: [{ series: ['batman'], from: 608, to: 619 }], years: [2002, 2003] },
  { name: 'Batman: A Corte das Corujas', type: 'arco', hero: 'Batman', parts: [{ series: ['batman'], from: 1, to: 7 }], years: [2011, 2012] },
  { name: 'Batman: A Morte da Família', type: 'arco', hero: 'Batman', parts: [{ series: ['batman'], from: 13, to: 17 }], years: [2012, 2013] },
  { name: 'Watchmen', type: 'saga', parts: [{ series: ['watchmen'], from: 1, to: 12 }], years: [1986, 1987] },
  { name: 'Crise nas Infinitas Terras', type: 'evento', parts: [{ series: ['crisis on infinite earths', 'crise nas infinitas terras'], from: 1, to: 12 }] },
  { name: 'Crise Infinita', type: 'evento', parts: [{ series: ['infinite crisis', 'crise infinita'], from: 1, to: 7 }] },
  { name: 'Crise Final', type: 'evento', parts: [{ series: ['final crisis', 'crise final'], from: 1, to: 7 }] },
  { name: 'A Noite Mais Densa', type: 'evento', hero: 'Lanterna Verde', parts: [{ series: ['blackest night', 'a noite mais densa'], from: 1, to: 8 }] },
  { name: 'Ponto de Ignição', type: 'evento', hero: 'Flash', parts: [{ series: ['flashpoint', 'ponto de ignicao'], from: 1, to: 5 }] },
  { name: 'O Reino do Amanhã', type: 'saga', parts: [{ series: ['kingdom come', 'reino do amanha', 'o reino do amanha'], from: 1, to: 4 }] },
  { name: 'Superman: Entre a Foice e o Martelo', type: 'saga', hero: 'Superman', parts: [{ series: ['superman red son', 'red son'], from: 1, to: 3 }] },
  { name: 'Grandes Astros: Superman', type: 'saga', hero: 'Superman', parts: [{ series: ['all star superman', 'grandes astros superman'], from: 1, to: 12 }] },
  { name: 'Guerras Secretas (1984)', type: 'evento', parts: [{ series: ['secret wars', 'marvel super heroes secret wars', 'guerras secretas'], from: 1, to: 12 }], years: [1984, 1985] },
  { name: 'Desafio Infinito', type: 'evento', hero: 'Thanos', parts: [{ series: ['infinity gauntlet', 'the infinity gauntlet', 'desafio infinito'], from: 1, to: 6 }] },
  { name: 'Guerra Civil', type: 'evento', parts: [{ series: ['civil war', 'guerra civil'], from: 1, to: 7 }], years: [2006, 2007] },
  { name: 'Dinastia M', type: 'evento', parts: [{ series: ['house of m', 'dinastia m'], from: 1, to: 8 }] },
  { name: 'Invasão Secreta', type: 'evento', parts: [{ series: ['secret invasion', 'invasao secreta'], from: 1, to: 8 }] },
  { name: 'A Saga da Fênix Negra', type: 'arco', hero: 'Jean Grey / Fênix', parts: [{ series: ['uncanny x men', 'x men'], from: 129, to: 138 }], years: [1980, 1980] },
  { name: 'Dias de um Futuro Esquecido', type: 'arco', parts: [{ series: ['uncanny x men', 'x men'], from: 141, to: 142 }], years: [1981, 1981] },
  { name: 'A Trilogia de Galactus', type: 'arco', parts: [{ series: ['fantastic four', 'quarteto fantastico'], from: 48, to: 50 }], years: [1966, 1966] },
  { name: 'A Morte de Gwen Stacy', type: 'arco', hero: 'Homem-Aranha', parts: [{ series: ['amazing spider man', 'the amazing spider man'], from: 121, to: 122 }], years: [1973, 1973] },
  { name: 'A Última Caçada de Kraven', type: 'arco', hero: 'Homem-Aranha', parts: [
    { series: ['web of spider man'], from: 31, to: 32 },
    { series: ['amazing spider man', 'the amazing spider man'], from: 293, to: 294 },
    { series: ['spectacular spider man', 'peter parker the spectacular spider man'], from: 131, to: 132 },
  ], years: [1987, 1987] },
  { name: 'A Queda de Murdock', type: 'arco', hero: 'Demolidor', parts: [{ series: ['daredevil', 'demolidor'], from: 227, to: 233 }], years: [1986, 1986] },
  { name: 'Planeta Hulk', type: 'arco', hero: 'Hulk', parts: [{ series: ['incredible hulk', 'the incredible hulk'], from: 92, to: 105 }], years: [2006, 2007] },
  { name: 'O Velho Logan', type: 'arco', hero: 'Wolverine', parts: [{ series: ['wolverine'], from: 66, to: 72 }], years: [2008, 2009] },
  // Mangás (número = volume)
  { name: 'One Piece: Saga East Blue', type: 'arco', manga: true, parts: [{ series: ['one piece'], from: 1, to: 12 }] },
  { name: 'One Piece: Saga Alabasta', type: 'arco', manga: true, parts: [{ series: ['one piece'], from: 12, to: 24 }] },
  { name: 'One Piece: Saga Skypiea', type: 'arco', manga: true, parts: [{ series: ['one piece'], from: 24, to: 32 }] },
  { name: 'One Piece: Saga Water 7', type: 'arco', manga: true, parts: [{ series: ['one piece'], from: 32, to: 46 }] },
  { name: 'One Piece: Saga Thriller Bark', type: 'arco', manga: true, parts: [{ series: ['one piece'], from: 46, to: 50 }] },
  { name: 'One Piece: Saga da Guerra de Marineford', type: 'arco', manga: true, parts: [{ series: ['one piece'], from: 50, to: 61 }] },
  { name: 'One Piece: Saga Ilha dos Homens-Peixe', type: 'arco', manga: true, parts: [{ series: ['one piece'], from: 61, to: 66 }] },
  { name: 'One Piece: Saga Dressrosa', type: 'arco', manga: true, parts: [{ series: ['one piece'], from: 66, to: 80 }] },
  { name: 'One Piece: Saga Whole Cake', type: 'arco', manga: true, parts: [{ series: ['one piece'], from: 80, to: 90 }] },
  { name: 'One Piece: Saga Wano', type: 'arco', manga: true, parts: [{ series: ['one piece'], from: 90, to: 105 }] },
  { name: 'Naruto: Parte I', type: 'arco', manga: true, parts: [{ series: ['naruto'], from: 1, to: 27 }] },
  { name: 'Naruto: Shippuden', type: 'arco', manga: true, parts: [{ series: ['naruto'], from: 28, to: 72 }] },
  { name: 'Dragon Ball: Infância de Goku', type: 'arco', manga: true, parts: [{ series: ['dragon ball'], from: 1, to: 16 }] },
  { name: 'Dragon Ball Z', type: 'arco', manga: true, parts: [{ series: ['dragon ball'], from: 17, to: 42 }] },
  { name: 'Berserk: Era de Ouro', type: 'arco', manga: true, parts: [{ series: ['berserk'], from: 3, to: 14 }] },
];

// Mangás e webtoons conhecidos: forma, editora, demografia, personagem principal.
export const MANGA_SERIES = [
  { name: 'One Piece', aliases: ['one piece'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Monkey D. Luffy'], genres: ['Aventura', 'Ação'] },
  { name: 'Naruto', aliases: ['naruto'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Naruto Uzumaki'], genres: ['Ação', 'Aventura'] },
  { name: 'Dragon Ball', aliases: ['dragon ball', 'dragon ball z', 'dragon ball super'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Son Goku'], genres: ['Ação', 'Aventura'] },
  { name: 'Bleach', aliases: ['bleach'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Ichigo Kurosaki'], genres: ['Ação', 'Sobrenatural'] },
  { name: 'Hunter x Hunter', aliases: ['hunter x hunter', 'hunter hunter'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Gon Freecss'], genres: ['Aventura', 'Ação'] },
  { name: 'Jujutsu Kaisen', aliases: ['jujutsu kaisen'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Yuji Itadori'], genres: ['Ação', 'Sobrenatural'] },
  { name: 'Demon Slayer', aliases: ['demon slayer', 'kimetsu no yaiba'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Tanjiro Kamado'], genres: ['Ação', 'Sobrenatural'] },
  { name: 'My Hero Academia', aliases: ['my hero academia', 'boku no hero academia', 'boku no hero'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Izuku Midoriya'], genres: ['Ação', 'Super-heróis'] },
  { name: 'Chainsaw Man', aliases: ['chainsaw man'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Denji'], genres: ['Ação', 'Terror'] },
  { name: 'Death Note', aliases: ['death note'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Light Yagami'], genres: ['Suspense', 'Sobrenatural'] },
  { name: 'Slam Dunk', aliases: ['slam dunk'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Hanamichi Sakuragi'], genres: ['Esporte'] },
  { name: "JoJo's Bizarre Adventure", aliases: ['jojo s bizarre adventure', 'jojo no kimyou na bouken', 'jojos bizarre adventure'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Família Joestar'], genres: ['Ação', 'Sobrenatural'] },
  { name: 'Spy x Family', aliases: ['spy x family', 'spy family'], publisher: 'Shueisha', demographic: 'Shōnen', characters: ['Loid Forger'], genres: ['Comédia', 'Ação'] },
  { name: 'One-Punch Man', aliases: ['one punch man', 'onepunch man'], publisher: 'Shueisha', demographic: 'Seinen', characters: ['Saitama'], genres: ['Ação', 'Comédia', 'Super-heróis'] },
  { name: 'Attack on Titan', aliases: ['attack on titan', 'shingeki no kyojin', 'ataque dos titas'], publisher: 'Kodansha', demographic: 'Shōnen', characters: ['Eren Yeager'], genres: ['Ação', 'Drama'] },
  { name: 'Akira', aliases: ['akira'], publisher: 'Kodansha', demographic: 'Seinen', characters: ['Kaneda'], genres: ['Ficção científica'] },
  { name: 'Vagabond', aliases: ['vagabond'], publisher: 'Kodansha', demographic: 'Seinen', characters: ['Miyamoto Musashi'], genres: ['Histórico', 'Ação'] },
  { name: 'Vinland Saga', aliases: ['vinland saga'], publisher: 'Kodansha', demographic: 'Seinen', characters: ['Thorfinn'], genres: ['Histórico', 'Ação'] },
  { name: 'Sailor Moon', aliases: ['sailor moon', 'bishoujo senshi sailor moon'], publisher: 'Kodansha', demographic: 'Shōjo', characters: ['Usagi Tsukino'], genres: ['Fantasia', 'Romance'] },
  { name: 'Berserk', aliases: ['berserk'], publisher: 'Hakusensha', demographic: 'Seinen', characters: ['Guts'], genres: ['Fantasia sombria', 'Ação'] },
  { name: 'Fruits Basket', aliases: ['fruits basket'], publisher: 'Hakusensha', demographic: 'Shōjo', characters: ['Tohru Honda'], genres: ['Romance', 'Drama'] },
  { name: 'Fullmetal Alchemist', aliases: ['fullmetal alchemist', 'hagane no renkinjutsushi'], publisher: 'Square Enix', demographic: 'Shōnen', characters: ['Edward Elric'], genres: ['Fantasia', 'Ação'] },
  { name: 'Monster', aliases: ['monster', 'naoki urasawa s monster'], publisher: 'Shogakukan', demographic: 'Seinen', characters: ['Kenzo Tenma'], genres: ['Suspense'] },
  { name: '20th Century Boys', aliases: ['20th century boys', '20seiki shounen'], publisher: 'Shogakukan', demographic: 'Seinen', characters: ['Kenji Endo'], genres: ['Suspense', 'Ficção científica'] },
  { name: 'Solo Leveling', aliases: ['solo leveling', 'na honjaman level up'], publisher: 'D&C Media', demographic: null, kind: 'Manhwa/Webtoon', characters: ['Sung Jin-woo'], genres: ['Ação', 'Fantasia'] },
  { name: 'Tower of God', aliases: ['tower of god', 'sinui tap'], publisher: 'Naver Webtoon', demographic: null, kind: 'Manhwa/Webtoon', characters: ['Bam'], genres: ['Fantasia', 'Ação'] },
];

export const GENRE_PT = {
  Action: 'Ação', Adventure: 'Aventura', Comedy: 'Comédia', Drama: 'Drama', Ecchi: 'Ecchi', Fantasy: 'Fantasia',
  Horror: 'Terror', 'Mahou Shoujo': 'Garota mágica', Mecha: 'Mecha', Music: 'Música', Mystery: 'Mistério',
  Psychological: 'Psicológico', Romance: 'Romance', 'Sci-Fi': 'Ficção científica', 'Slice of Life': 'Cotidiano',
  Sports: 'Esporte', Supernatural: 'Sobrenatural', Thriller: 'Suspense', Superhero: 'Super-heróis', 'Super-Hero': 'Super-heróis',
  Crime: 'Crime', War: 'Guerra', Western: 'Faroeste', Historical: 'Histórico', 'Science Fiction': 'Ficção científica',
};

export const DEMOGRAPHIC_PT = { Shounen: 'Shōnen', Seinen: 'Seinen', Shoujo: 'Shōjo', Josei: 'Josei', Kids: 'Kodomo' };
