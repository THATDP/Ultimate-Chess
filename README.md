# ♞ ULTIMATE CHESS

Universo de xadrez completo em **Next.js (App Router) + TypeScript + Tailwind + PostgreSQL (Drizzle)**: xadrez clássico, 17 variantes com regras próprias, IAs com Stockfish 17.1 real, escola do zero, treinamento, aberturas, análise profissional, 2D/3D, multiplayer sincronizado, torneios, comunidade e criador de variantes.

## Executar

```bash
cp .env.example .env            # ajuste DATABASE_URL
npm install
npx drizzle-kit push            # cria as tabelas (src/db/schema.ts)
npm run dev                     # http://localhost:3000
# produção
npm run build && npm start
```

Requisitos: Node 20+ e PostgreSQL. Endpoint de saúde: `GET /api/health`.

### Deploy
Qualquer host Node com PostgreSQL (Render, Railway, Fly.io, VPS, Docker). Defina `DATABASE_URL`, rode `npx drizzle-kit push` uma vez e `npm run build && npm start`. O front-end não precisa de chaves externas; senhas usam scrypt e a sessão é um cookie `httpOnly`. (O multiplayer é sincronizado por polling de 1 s nas rotas `/api`, sem depender de serviços externos.)

### GitHub Pages
O workflow `.github/workflows/deploy.yml` publica automaticamente uma exportação estática em <https://thatdp.github.io/Ultimate-Chess/>. O tabuleiro local, IA/Stockfish, variantes, escola, treinamento e progresso armazenado no navegador funcionam nessa publicação. O GitHub Pages não executa as rotas Next.js `/api` nem acessa PostgreSQL; por isso, contas, multiplayer sincronizado, chat, comunidade e torneios online ficam desativados no Pages. Esses recursos continuam disponíveis ao executar a aplicação completa em um host Node com PostgreSQL, conforme as instruções acima. Para validar localmente a exportação usada no deploy, rode `npm run build:pages` (o script restaura as rotas `/api` ao terminar).

## O que existe (e como foi verificado)

| Área | Implementação |
|---|---|
| **Xadrez clássico** | `chess.js` (roque, en passant, promoção, repetição, 50 lances, material insuficiente), relógios, PGN/FEN, desfazer, dica do Stockfish, empate/abandono. |
| **Motor genérico de variantes** | `src/lib/vengine.ts` — tabuleiros W×H, rochada 960/Capablanca, drops, explosões, captura obrigatória, lava/muros, cilindro. **Testado por perft** (posição inicial d4 = 197281, Kiwipete d3 = 97862, posições 3/4 e Chess960 d3 = 12189 — todos corretos) e por 30 partidas aleatórias comparadas lance a lance com o chess.js. |
| **Variantes** | Chess960, Rei da Colina, Três Xeques, Atômico, Horda, Corrida de Reis, Antixadrez, Crazyhouse, Extinção, Capablanca 10×8, Cilíndrico, Los Alamos 6×6 (completas); Gigante 12×10, Cavalaria×Clero, Obstáculos, Lava, Regras Aleatórias/Caos (experimentais). Adicionar uma variante = uma entrada em `src/lib/variants.ts`. |
| **IAs** | Stockfish 17.1 (WASM Lite e build ASM.js) em Web Worker, 12 personalidades que alteram a escolha entre as 5 melhores linhas (MultiPV) + livro de aberturas, criador de adversários, motor próprio Minimax (variantes), motores UCI extras por URL, comparação de motores e arena IA × IA com histórico. |
| **Escola** | 9 níveis / 52 lições com tabuleiro interativo, exercícios com correção automática, perguntas, dicas, desbloqueio sequencial, glossário e revisão espaçada. `scripts/test-content.ts` valida FENs/lances e usa Stockfish para destacar soluções que não são o melhor lance estratégico (alguns exercícios são instrucionais). |
| **Treinamento** | Problemas **gerados e verificados pelo Stockfish** (`scripts/gen-puzzles.mjs` → `public/data/puzzles.json`): mates em 1/2/3, melhor lance, defesa, identificação de erros; desafio diário; finais contra o motor; treino de cálculo; posições por FEN; estatísticas. |
| **Aberturas** | 23 aberturas, variações, armadilhas, ideias, prós/contras, treino de memorização e repertório. Todos os lances validados por `scripts/test-content.ts`. |
| **Análise** | Stockfish no navegador: avaliação, MultiPV, profundidade, gráfico, precisão, classificação (imprecisão/erro/blunder), oportunidades perdidas, importar/exportar PGN, análise de FEN. |
| **3D** | Three.js: tabuleiro/peças procedurais (geometria lathe), câmera orbital, zoom, vistas, sombras, animações de movimento/captura, seleção, destaque de lances, cenários. Qualquer variante (W×H) funciona em 3D; o 2D é a alternativa leve. |
| **Multiplayer** | Salas com código/link, públicas/privadas, convites a amigos, relógio no servidor, validação de lances no servidor, oferta de empate, abandono, chat, espectadores, ELO, replays. |
| **Torneios** | Eliminatório e suíço reais (partidas multiplayer), ranking de temporada. |
| **Comunidade/Progressão** | Chat global, amigos, ranking, galeria de criações, XP/níveis, conquistas, missões diárias, campanha de 6 fases. |
| **Personalização** | 6 temas completos (original, verde competitivo, verde minimalista, madeira, profissional e premium), 12 tabuleiros, 17 conjuntos de peças, 17 cenários, criador/importador/exportador de temas e coleções de peças, importação de SVG próprio por peça com limpeza de conteúdo ativo e limites de tamanho, preferências de partida padrão, sons (WebAudio), animações, coordenadas, atalhos e modo compacto. Temas, coleções e preferências ficam salvos no navegador. |

### Recursos de terceiros (licenças em `/public`)
- **Peças SVG**: cburnett e merida (GPLv2+), chessnut (Apache-2.0), fantasy/spatial/celtic (MIT) e rhosgfx (CC0), além dos conjuntos Alpha e Papercut adicionados de [lichess-org/lila](https://github.com/lichess-org/lila/tree/master/public/piece) sob AGPL-3.0 (licença e atribuições em `public/pieces/`). Estilos como Madeira, Mármore, Cristal, Fantasmas, Elementais e Robóticos são tratamentos CSS sobre esses conjuntos. Coleções personalizadas mantêm o desenho-base e podem substituir individualmente até 12 peças com SVG próprio para a vista 2D, sanitizado localmente e limitado a 12 KB por arquivo/120 KB por coleção (512 KB de arte no conjunto de até 30 coleções); a vista 3D continua usando as geometrias procedurais e o material escolhido. Isso não altera nem remove os arquivos licenciados do catálogo.
- **Stockfish 17.1** (`stockfish` no npm, GPLv3) copiado para `public/engines/`.
- Modelos 3D: não foram baixados GLB/GLTF externos; as peças 3D são geométricas (fallback previsto no enunciado).

### Limitações honestas
- **Não implementados**: xadrez hexagonal, circular, 4 jogadores, Bughouse, Alice, Seirawan, 5D, multi-tabuleiros, equipes/cooperativo, poderes de peças e peças com movimentos totalmente customizados (o Criador permite tabuleiro livre, muros, lava, Arcebispo/Chanceler e as regras acima).
- O Stockfish só joga xadrez clássico; as variantes usam o motor próprio (profundidade 1–4, força de amador/intermediário).
- Motores UCI extras são carregados como Web Worker por URL; apenas os dois Stockfish incluídos foram testados.
- A sincronização do multiplayer é por polling (1 s), não WebSocket.
- Dados de progresso pessoal (lições, problemas, histórico local) ficam no `localStorage` do navegador.

## Testes
```bash
npx tsx scripts/test-rules.ts     # perft, comparação com chess.js, partidas aleatórias de todas as variantes
npx tsx scripts/test-content.ts   # lições e aberturas (legalidade + Stockfish)
npx tsx scripts/test-appearance.ts # temas, tabuleiros, coleções e presença dos SVGs
node scripts/gen-puzzles.mjs      # regenera os problemas táticos com o Stockfish
```

## Estrutura
```
src/lib/vengine.ts   regras (variantes)      src/lib/engines.ts  UCI, personalidades
src/lib/variants.ts  catálogo de variantes   src/lib/vsearch.ts  motor Minimax
src/lib/lessons.ts   currículo               src/lib/openings.ts aberturas
src/lib/server/*     multiplayer/torneios    src/db/schema.ts    tabelas
src/components/*     Board2D/3D, GamePanel, PlayClient, PuzzleRunner
src/app/*            páginas e rotas /api
```
