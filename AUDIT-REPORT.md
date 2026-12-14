# Auditoria técnica — Ultimate Chess

Data: 14/12/2026  
Fonte: `ultimate-chess-platform-development.zip` enviado na conversa.

## Escopo inspecionado

- 152 arquivos extraídos (aprox. 12 MB).
- Estrutura Next.js App Router + TypeScript + React + Three.js + chess.js + Stockfish + Drizzle/PostgreSQL.
- Componentes 2D/3D, scripts de testes, autenticação, rotas de partidas e configuração.

## Correções aplicadas

1. `src/components/Board3D.tsx`
   - Os marcadores de movimentos eram removidos com `markers.clear()` sem liberar as geometrias e materiais WebGL.
   - Agora os recursos dos marcadores são descartados antes da remoção.
   - O descarte ao desmontar o tabuleiro evita descartar repetidamente materiais compartilhados e libera geometrias não-cacheadas.

2. `src/lib/server/auth.ts`
   - O cookie de sessão usava `secure: false` também em produção.
   - Agora `Secure` é ativado quando `NODE_ENV === "production"`.

3. `scripts/test-rules.ts`
   - Removido um teste Chess960 que comparava o resultado da função consigo mesma (`0 || perft(...)`), portanto não validava um valor esperado.

4. `.gitignore`
   - Adicionado para impedir envio de `node_modules`, `.next`, arquivos `.env` e artefatos locais.

## Diagnóstico do 3D e das “texturas”

O componente `Board3D.tsx` não carrega mapas de textura nem modelos GLB/GLTF. As peças são construídas com geometrias procedurais (`LatheGeometry`, `SphereGeometry`, `BoxGeometry` e `ExtrudeGeometry`) e materiais de cor (`MeshStandardMaterial` / `MeshPhysicalMaterial`).

Há junções feitas por interseção de malhas: por exemplo, esfera do peão/corpo, esfera do bispo/corpo e elementos da coroa. Isso pode deixar emendas visíveis e dar a impressão de uma superfície atravessando outra. Não fiz uma alteração estética agressiva sem uma captura de tela do defeito ou uma execução visual, para não piorar um 3D que já está agradável. O próximo ajuste correto é refinar as junções/volumes das peças e validar visualmente em execução.

## Verificações executadas

- Inspeção estática da estrutura, componentes 2D/3D, scripts, rotas e configuração.
- Verificação sintática via TypeScript: não foram retornados erros de parsing (por exemplo TS1005/TS1109/TS1128).
- Tentativa de `npm install`: excedeu o limite de execução disponível.
- Tentativa offline: falhou porque as dependências não estão no cache local (`ENOTCACHED`).
- `tsc --noEmit`: não pôde ser considerado um teste válido do projeto, pois faltam as dependências (`next`, `react`, `chess.js`, `drizzle-orm`, `pg` e tipos Node). Os erros em cascata por módulos ausentes não comprovam defeitos no código nem comprovam build.
- Não foi possível executar `npm run build`, `npm run lint`, `npm run typecheck`, `scripts/test-rules.ts` ou `scripts/test-content.ts` sem instalar as dependências.
- Não foi executado teste de navegador/WebGL nem teste real com PostgreSQL.

## Pontos que ainda exigem validação em ambiente instalado

- Build completo e lint.
- Testes automatizados de regras e conteúdo.
- Stockfish WASM/ASM.js em navegador real.
- Renderização visual 3D, rotação/câmera, seleção, animações e aparência das junções.
- Multiplayer com dois navegadores/usuários simultâneos e PostgreSQL.
- Autenticação, sessões e rotas de torneio em produção.

## Como retomar os testes

```bash
npm install
npm run typecheck
npm run lint
npm run build
npx tsx scripts/test-rules.ts
npx tsx scripts/test-content.ts
```

É necessário configurar `DATABASE_URL` para testar as rotas que acessam PostgreSQL. O 3D pode ser verificado localmente sem banco, mas os fluxos de multiplayer dependem dele.

## Estado da auditoria original

A auditoria original foi estática; naquele ambiente, a instalação de dependências foi bloqueada. A continuação abaixo registra verificações executadas depois, com dependências instaladas.

## Continuação — personalização, peças e preferências

### Implementado

- Catálogo de seis temas completos: Ultimate Original, Verde competitivo (referência visual ao Chess.com, sem marca/ativos), Verde minimalista (referência ao Lichess), Madeira clássica, Minimalista profissional e Obsidiana premium.
- O tema de produto combina paleta da interface, tipografia, arredondamento, tabuleiro, peças e cenário. A seleção e as preferências existentes são migradas sem apagar os valores antigos.
- Editor de temas próprios com paleta de interface e tabuleiro, nome, descrição, tipografia, modo claro/escuro, cantos, conjunto de peças e cenário. Temas próprios ficam no `localStorage` e podem ser editados, removidos, exportados e importados como JSON validado.
- Criador de coleções de peças: escolha entre as artes-base licenciadas, acabamento independente para brancas/pretas e material 3D; coleções também são editáveis, exportáveis e importáveis. Agora é possível substituir qualquer peça individual com SVG próprio; o SVG é limpo por lista de elementos/atributos permitidos antes de entrar na coleção ou ser importado. Limites: 12 KB por SVG, 120 KB por coleção, 512 KB de arte própria somada e até 30 coleções salvas. A arte SVG personalizada é usada na vista 2D; a vista 3D mantém as geometrias procedurais e o material selecionado. Os arquivos-base antigos permanecem disponíveis.
- Adicionados Alpha e Papercut a partir do catálogo público de peças do Lichess Lila. Fonte e cópia da licença AGPL-3.0 estão em `public/pieces/`.
- Preferências de novas partidas: variante, modo, cor, adversário, nível do motor de variantes, minutos e incremento. Persistidas no mesmo armazenamento local das preferências existentes.
- Corrigidos detalhes de apresentação: animação 2D agora translada pelo tamanho exato da casa (e dimensiona glifos pela casa); identificadores de setas não colidem entre tabuleiros; animações 3D interrompidas são concluídas antes de reconciliar um novo estado; geometria do cavalo 3D é centralizada uma vez e não é mutada ao construir cada peça.
- Corrigidos avisos de lint que impediam a verificação completa, incluindo estados de temporização e memorização do treinador de aberturas. Nenhum sistema de jogo ou conjunto antigo foi removido.

### Persistência / Supabase

O projeto auditado usa PostgreSQL com Drizzle para dados de servidor e `localStorage` para preferências pessoais. Os temas e coleções criados nesta entrega seguem essa separação; não foi criada uma segunda fonte de verdade nem uma migração de banco. As criações locais ainda não sincronizam entre dispositivos/contas. O conector Supabase não foi introduzido no código porque a arquitetura existente já usa PostgreSQL/Drizzle.

### Verificações executadas nesta continuação

- `npm run typecheck` — passou.
- `npm run lint` — passou sem erros nem avisos.
- `npx tsx scripts/test-rules.ts` — passou: perft, Chess960, comparação aleatória com chess.js e regras das variantes.
- `npx tsx scripts/test-content.ts` — passou.
- `npx tsx scripts/test-appearance.ts` — passou; verifica catálogo, validadores, filtros, fallback da arte-base, substituição SVG por chave e presença de todos os SVGs dos conjuntos.
- `npm run build` — compilação e geração estática passaram com `DATABASE_URL` sintaticamente válido de build. A string usada foi local/fictícia e não conectou nem valida um banco real.
- Rotas `/customize`, `/play` e `/multiplayer` responderam HTTP 200 no servidor de desenvolvimento. O editor de SVG compila e é coberto pelo typecheck, mas a seleção/importação de arquivos não foi exercitada interativamente em navegador; também não foi feito teste visual de WebGL nem teste real de multiplayer/PostgreSQL.
- `npm audit --omit=dev` — zero vulnerabilidades de dependências de produção. `npm audit` completo reporta quatro avisos moderados restritos às dependências de desenvolvimento `drizzle-kit`/`esbuild` e pacotes legados `@esbuild-kit`; não foi aplicado downgrade automático.

Para executar o build e testar os fluxos que realmente usam o banco, ainda é necessário fornecer um `DATABASE_URL` de PostgreSQL válido. As preferências são salvas no navegador; sincronização de temas/coleções na conta permanece pendente.
