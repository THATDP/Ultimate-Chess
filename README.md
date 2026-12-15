# ♞ ULTIMATE CHESS

Universo de xadrez completo em **Next.js (App Router) + TypeScript + Tailwind**, com **Supabase Auth, PostgreSQL, Edge Functions e Realtime**: xadrez clássico, 17 variantes com regras próprias, IAs com Stockfish 17.1 real, escola do zero, treinamento, aberturas, análise profissional, 2D/3D, multiplayer, torneios, comunidade e criador de variantes.

## Executar localmente

```bash
cp .env.example .env.local
# Preencha NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY e, para as rotas Node locais, DATABASE_URL.
npm install
npm run dev                     # http://localhost:3000
```

Requisitos: Node 22+ e um projeto Supabase. A URL e a publishable key são identificadores públicos usados pelo navegador. `DATABASE_URL` é uma credencial privada, necessária apenas para as rotas Next.js executadas em Node e para Drizzle; mantenha-a no `.env.local`/servidor, nunca em `NEXT_PUBLIC_*`, no Git ou no bundle do Pages. O endpoint Node de saúde é `GET /api/health`.

### Supabase: banco, Edge Function e Realtime

O schema fica em `supabase/migrations/`: `20261214194207_ultimate_chess_core.sql` cria os perfis ligados ao Supabase Auth, tabelas do jogo, triggers, RLS e publicação Realtime; `20261214211212_username_auth_recovery.sql` adiciona, sem apagar dados, buckets privados de rate limit e hashes de códigos de recuperação; `20261214230000_multiplayer_tournaments_notifications.sql` adiciona revisões/CAS, gravação de lance e conclusão terminal na mesma transação, RPCs protegidas para torneios, notificações persistentes e expiração de salas sem adversário após 10 minutos. Para aplicar mudanças em um projeto Supabase com o CLI instalado e vinculado:

```bash
supabase link --project-ref ofaowctvgryrqbxsjnie
supabase db push
npm run build:supabase-function
supabase functions deploy ultimate-chess-api
supabase functions deploy username-auth
```

O build gera os bundles `supabase/functions/ultimate-chess-api/.generated.js` e `supabase/functions/username-auth/.generated.js` (ignorados pelo Git); `supabase/config.toml` aponta cada deploy para seu bundle. A API de jogo valida o JWT do usuário para operações protegidas; o endpoint público de autenticação valida sessões e aplica rate limiting no handler. **Não** copie `SUPABASE_SERVICE_ROLE_KEY`, chaves secret ou senha do banco para o cliente, GitHub Pages ou qualquer variável `NEXT_PUBLIC_*`.

O Pages chama a Edge Function `username-auth` para autenticação e `ultimate-chess-api` para o jogo; subscriptions Postgres Changes atualizam a interface e o polling continua como fallback. O login online é exclusivamente por username e senha. Todos os handlers Edge validam JWT antes de ações autenticadas; RLS está habilitado nas tabelas públicas, e `anon`/`authenticated` não têm grants de escrita. Convites privados direcionados autorizam somente criador, jogadores e username convidado; salas privadas não direcionadas são links bearer com códigos aleatórios de 128 bits. Usernames aceitam 3–20 letras ou números Unicode, com ponto, hífen ou sublinhado no meio; são normalizados por NFKC e minúsculas, e precisam começar/terminar com letra ou número. O backend converte o username normalizado em um identificador interno determinístico no domínio reservado `.invalid`, cria a conta confirmada pelo Admin API e mantém o perfil ligado por `auth_user_id`; nenhum e-mail real é pedido, exibido ou enviado. As senhas são armazenadas somente pelo Supabase Auth. O cadastro público direto no Auth fica desabilitado; provedores sociais, telefone e login anônimo também ficam desabilitados. O provedor interno de e-mail/senha precisa permanecer habilitado no Auth para validar essa credencial interna, mas não é oferecido como método na interface.

Cada cadastro recebe 10 códigos de recuperação aleatórios de uso único; são exibidos uma vez e devem ser guardados pelo jogador. Apenas hashes com salt são salvos no banco. Não existe recuperação por e-mail: quem perder a senha e todos os códigos não poderá recuperar a conta. Login, cadastro e recuperação têm limites por IP e username, erros de login/recuperação não identificam contas e o cadastro responde genericamente. Sessões persistem no navegador via Supabase Auth e a opção Sair encerra a sessão local. O modo convidado continua disponível apenas para partidas locais, sem criar conta nem acessar recursos online; não há login anônimo.

### GitHub Pages

O workflow `.github/workflows/deploy.yml` publica uma exportação estática em <https://thatdp.github.io/Ultimate-Chess/>. O Pages não executa rotas Next.js `/api` nem um servidor Node: a API online vem da Edge Function hospedada no Supabase. Para testar a mesma exportação localmente, rode `npm run build:pages`; o script oculta as rotas `/api` apenas durante o build e as restaura ao terminar. O workflow aceita as variáveis públicas `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; a configuração de Pages também tem fallback para os identificadores públicos do projeto. Nunca coloque chaves privadas em GitHub Actions variables ou no build estático.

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
| **Recuperação local** | Até 10 partidas locais salvas no navegador com configuração, lances e relógios; replay validado ao retomar e desconto do tempo decorrido. Não substitui nem sobrescreve estado de partidas remotas. |
| **Multiplayer** | Salas com código/link, públicas/privadas, convites a amigos, relógio no servidor, lances/resultado e estatísticas protegidos por revisão e compare-and-swap, oferta de empate, abandono, chat, espectadores, notificações persistentes e expiração segura após 10 minutos sem adversário. |
| **Torneios** | Eliminatório e suíço reais com pareamentos sem revanche quando possível, bye distribuído e gravação transacional de confrontos/resultados; ranking de temporada e notificações. |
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
- Multiplayer e páginas online usam subscriptions Supabase Realtime com polling como fallback; não há um WebSocket customizado pela aplicação.
- Dados de progresso pessoal (lições, problemas, histórico local) ficam no `localStorage` do navegador.

## Testes
```bash
npm run test:auth                 # normalização de username e aleatoriedade/formato dos códigos
npm run test:security             # autorização de salas privadas e entropia dos códigos de sala
npm run test:api-cors              # preflight, origens, métodos e cabeçalhos das APIs
npm run test:recovery-tournaments  # recuperação local, expiração de salas e pareamentos
npm run typecheck && npm run lint
npx tsx scripts/test-rules.ts     # perft, comparação com chess.js, partidas aleatórias de todas as variantes
npx tsx scripts/test-content.ts   # lições e aberturas (legalidade + Stockfish)
npx tsx scripts/test-appearance.ts # temas, tabuleiros, coleções e presença dos SVGs
node scripts/gen-puzzles.mjs      # regenera os problemas táticos com o Stockfish
```

Para executar o E2E contra o projeto Supabase real, defina no ambiente local `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SERVICE_ROLE_KEY` (use uma chave privada já rotacionada; nunca a coloque em `NEXT_PUBLIC_*`, no Git ou em logs) e rode `npm run test:e2e:auth`. O script cria um username aleatório, verifica signup, unicidade sem distinção de caixa, login, perfil associado, sessão persistente, logout, recuperação e rejeição de reutilização do código; depois remove somente o usuário recém-criado após confirmar ID, metadata, e-mail interno reservado e horário de criação. Ele não imprime senha, códigos ou chaves. Esse teste requer acesso de rede ao Supabase e não é substituído pelos testes unitários locais.

## Estrutura
```
src/lib/vengine.ts   regras (variantes)      src/lib/engines.ts  UCI, personalidades
src/lib/variants.ts  catálogo de variantes   src/lib/vsearch.ts  motor Minimax
src/lib/lessons.ts   currículo               src/lib/openings.ts aberturas
src/lib/server/*     APIs Node locais           src/db/schema.ts    schema Drizzle
supabase/migrations/* schema/RLS/Realtime       supabase/functions/* Edge API
src/components/*     Board2D/3D, GamePanel, PlayClient, PuzzleRunner
src/app/*            páginas e rotas /api
```
