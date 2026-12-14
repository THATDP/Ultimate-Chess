// Biblioteca de aberturas (lances em SAN, validados por scripts/test-content.ts com chess.js).
export interface Line {
  name: string;
  moves: string;
  note?: string;
}
export interface Opening {
  id: string;
  name: string;
  eco: string;
  family: "1.e4 e5" | "Semiaberta" | "Fechada" | "Indiana" | "Flanco";
  moves: string;
  summary: string;
  ideas: string[];
  pros: string[];
  cons: string[];
  variations: Line[];
  traps: Line[];
}

export const OPENINGS: Opening[] = [
  { id: "italiana", name: "Abertura Italiana (Giuoco Piano)", eco: "C50", family: "1.e4 e5", moves: "e4 e5 Nf3 Nc6 Bc4 Bc5",
    summary: "Desenvolvimento natural mirando f7. Ideal para aprender princípios de abertura.",
    ideas: ["Controlar o centro com c3 e d4.", "Rocar cedo e atacar o ponto f7.", "Peões no centro apoiados por peças menores."],
    pros: ["Simples e lógica", "Jogo aberto e tático"], cons: ["As negras igualam com precisão", "Pouco efeito surpresa"],
    variations: [
      { name: "Gambito Evans", moves: "e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O", note: "Sacrifica um peão por centro e desenvolvimento." },
      { name: "Giuoco Pianissimo", moves: "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O", note: "Plano lento e posicional." },
      { name: "Dois Cavalos", moves: "e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6", note: "Ataque direto ao peão f7." },
    ],
    traps: [{ name: "Mate de Légal", moves: "e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#", note: "Sacrifique a dama para mate com peças menores." }] },
  { id: "ruy", name: "Ruy López (Espanhola)", eco: "C60", family: "1.e4 e5", moves: "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7",
    summary: "A abertura mais estudada do xadrez: pressão sobre o cavalo que defende e5.",
    ideas: ["Pressão indireta sobre e5.", "Plano c3-d4 para ocupar o centro.", "Longa luta posicional com muitas variantes."],
    pros: ["Rica em planos", "Usada em todos os níveis de elite"], cons: ["Exige muito estudo teórico"],
    variations: [
      { name: "Defesa Berlinesa", moves: "e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5", note: "O 'Muro de Berlim': final sólido." },
      { name: "Variante da Troca", moves: "e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6", note: "Estrutura de peões assimétrica." },
      { name: "Fechada", moves: "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O", note: "Posição principal." },
    ],
    traps: [{ name: "Armadilha da Arca de Noé", moves: "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 d4 b5 Bb3 Nxd4 Nxd4 exd4 Qxd4 c5 Qd5 Be6 Qc6+ Bd7 Qd5 c4", note: "O bispo b3 fica preso pelos peões." }] },
  { id: "escocesa", name: "Abertura Escocesa", eco: "C45", family: "1.e4 e5", moves: "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6",
    summary: "Abre o centro imediatamente, evitando longas teorias.",
    ideas: ["Abrir o centro cedo.", "Cavalo ativo em d4.", "Desenvolvimento rápido."],
    pros: ["Direta e fácil de entender"], cons: ["Dá às negras jogo igual fácil"],
    variations: [{ name: "Mieses", moves: "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7", note: "Pressão no centro." }],
    traps: [] },
  { id: "gambito-rei", name: "Gambito do Rei", eco: "C30", family: "1.e4 e5", moves: "e4 e5 f4 exf4 Nf3 g5",
    summary: "O gambito romântico: sacrifica um peão para dominar o centro e atacar.",
    ideas: ["Abrir a coluna f.", "Ataque rápido ao rei adversário.", "Desenvolvimento acima de material."],
    pros: ["Muito agressivo", "Jogo tático"], cons: ["Enfraquece o rei branco", "Arriscado contra defesa precisa"],
    variations: [{ name: "Kieseritzky", moves: "e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6", note: "Linha muito aguda." }],
    traps: [] },
  { id: "petrov", name: "Defesa Russa (Petrov)", eco: "C42", family: "1.e4 e5", moves: "e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4",
    summary: "Contra-ataque simétrico: as negras também atacam e4. Extremamente sólida.",
    ideas: ["Igualar rápido.", "Trocas de peças.", "Segurança do rei."],
    pros: ["Muito sólida"], cons: ["Pode ser drawish"],
    variations: [{ name: "Linha principal", moves: "e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7 c4 Nb4 Be2 O-O", note: "Jogo equilibrado." }],
    traps: [{ name: "Erro clássico", moves: "e4 e5 Nf3 Nf6 Nxe5 Nxe4 Qe2 Qe7 Qxe4 d6 d4 dxe5 dxe5", note: "Negras perdem material se tomarem o cavalo em e4 cedo." }] },
  { id: "philidor", name: "Defesa Philidor", eco: "C41", family: "1.e4 e5", moves: "e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7",
    summary: "Defende e5 com peão; sólida, porém passiva.",
    ideas: ["Manter e5.", "Desenvolver Be7 e rocar.", "Contra-ataque com ...exd4 ou ...c6."],
    pros: ["Estrutura sólida"], cons: ["Falta de espaço"],
    variations: [{ name: "Hanham", moves: "e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7 Bc4 Be7 O-O O-O", note: "Setup compacto." }], traps: [] },
  { id: "quatro-cavalos", name: "Quatro Cavalos", eco: "C47", family: "1.e4 e5", moves: "e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4",
    summary: "Desenvolvimento simétrico e muito sólido para ambos.",
    ideas: ["Desenvolver todas as peças menores.", "Cravada nos cavalos.", "Estrutura simétrica."],
    pros: ["Fácil de jogar", "Seguro"], cons: ["Pouco ambiciosa"],
    variations: [{ name: "Simétrica", moves: "e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6 Bg5 Bxc3 bxc3 Qe7", note: "Linha clássica." }], traps: [] },
  { id: "vienense", name: "Abertura Vienense", eco: "C25", family: "1.e4 e5", moves: "e4 e5 Nc3 Nf6 f4 d5",
    summary: "Combina o desenvolvimento do cavalo com o gambito f4.",
    ideas: ["Preparar f4.", "Jogo flexível.", "Ataque ao centro."],
    pros: ["Pouco estudada", "Dinâmica"], cons: ["Requer cuidado com a posição do rei"],
    variations: [{ name: "Gambito Vienense", moves: "e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O", note: "Agudo." }], traps: [] },
  { id: "dinamarques", name: "Gambito Dinamarquês", eco: "C21", family: "1.e4 e5", moves: "e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2 d5",
    summary: "Dois peões sacrificados por desenvolvimento maciço e bispos apontados ao rei.",
    ideas: ["Bispos em b2 e c4.", "Ataque a g7 e f7.", "Velocidade acima de material."],
    pros: ["Ataque devastador contra erros"], cons: ["Dois peões a menos se o ataque falhar"],
    variations: [{ name: "Linha principal", moves: "e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2 d5 Bxd5 Nf6", note: "As brancas recuperam um peão." }], traps: [] },
  { id: "siciliana", name: "Siciliana Najdorf", eco: "B90", family: "Semiaberta", moves: "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6",
    summary: "A defesa mais combativa contra 1.e4: assimetria e luta pelas duas cores.",
    ideas: ["Jogar ...b5 e ...e5.", "Contra-ataque na ala da dama.", "Peão d6 sólido."],
    pros: ["Vitória de ambos os lados", "Preferida de Fischer e Kasparov"], cons: ["Enorme teoria"],
    variations: [
      { name: "Najdorf com Be3", moves: "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6", note: "Linha inglesa." },
      { name: "Dragão", moves: "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6", note: "Ataque Iugoslavo vem a seguir." },
      { name: "Sveshnikov", moves: "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5", note: "Peão d6 atrasado em troca de atividade." },
      { name: "Alapin", moves: "e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6", note: "Evita a teoria principal." },
    ],
    traps: [{ name: "Cuidado com Bxf6", moves: "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7", note: "Ataque Richter-Rauzer em f4." }] },
  { id: "francesa", name: "Defesa Francesa", eco: "C11", family: "Semiaberta", moves: "e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7",
    summary: "Estrutura sólida com contra-ataque no centro via ...c5.",
    ideas: ["Atacar a base d4 com ...c5.", "Bispo das casas brancas problemático.", "Contra-jogo na ala da dama."],
    pros: ["Sólida", "Planos claros"], cons: ["Bispo c8 preso"],
    variations: [
      { name: "Clássica", moves: "e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7", note: "" },
      { name: "Avanço", moves: "e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6", note: "Cadeia de peões brancos." },
      { name: "Tarrasch", moves: "e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6 Ne2 cxd4 cxd4 f6", note: "Evita a cravada." },
      { name: "Winawer", moves: "e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7", note: "Estrutura dobrada e luta aguda." },
    ], traps: [] },
  { id: "caro-kann", name: "Defesa Caro-Kann", eco: "B12", family: "Semiaberta", moves: "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5",
    summary: "Solidez extrema com o bispo da dama desenvolvido fora da cadeia de peões.",
    ideas: ["Peão c6 apoia d5.", "Bispo ativo para f5/g4.", "Estrutura saudável."],
    pros: ["Muito sólida", "Estrutura de peões saudável"], cons: ["Menos jogo para ganhar"],
    variations: [
      { name: "Clássica", moves: "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7", note: "" },
      { name: "Avanço", moves: "e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5", note: "" },
      { name: "Panov", moves: "e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6", note: "Peão isolado possível." },
    ],
    traps: [{ name: "Mate com Cd6", moves: "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6 Nd6#", note: "Se as negras jogarem ...Ngf6 sem pensar." }] },
  { id: "escandinava", name: "Defesa Escandinava", eco: "B01", family: "Semiaberta", moves: "e4 d5 exd5 Qxd5 Nc3 Qa5",
    summary: "Desafia e4 imediatamente, aceitando perder tempo com a dama.",
    ideas: ["Equilibrar o centro cedo.", "Desenvolver rápido a dama retirada.", "Bispo ativo em f5."],
    pros: ["Pouca teoria"], cons: ["A dama fica exposta"],
    variations: [{ name: "Dama em a5", moves: "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5", note: "" }], traps: [] },
  { id: "pirc", name: "Defesa Pirc", eco: "B07", family: "Semiaberta", moves: "e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7",
    summary: "Hipermoderna: permite o centro às brancas para minar depois.",
    ideas: ["Fianchetto do rei.", "Atacar o centro com ...c5 ou ...e5.", "Rocar curto."],
    pros: ["Flexível"], cons: ["Espaço cedido"],
    variations: [{ name: "Clássica", moves: "e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O c6", note: "" }], traps: [] },
  { id: "alekhine", name: "Defesa Alekhine", eco: "B02", family: "Semiaberta", moves: "e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4",
    summary: "Provoca o avanço de peões brancos para depois atacar a cadeia.",
    ideas: ["Atrair peões brancos.", "Minar com ...d6 e ...c5.", "Jogo dinâmico."],
    pros: ["Pouco comum e desconfortável"], cons: ["Concede espaço"],
    variations: [{ name: "Moderna", moves: "e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6 O-O Be7", note: "" }], traps: [] },
  { id: "gambito-dama", name: "Gambito da Dama", eco: "D30", family: "Fechada", moves: "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7",
    summary: "Ataque ao peão d5 com c4 (não é um gambito real: as brancas recuperam o peão).",
    ideas: ["Controlar o centro com peões.", "Ala da dama ativa.", "Minoria de peões em estruturas de troca."],
    pros: ["Posicional e sólida", "Base de muitos sistemas"], cons: ["Resposta mais lenta"],
    variations: [
      { name: "Recusado ortodoxo", moves: "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6", note: "Defesa Tartakower." },
      { name: "Aceito", moves: "d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6", note: "Negras devolvem o peão por atividade." },
      { name: "Eslava", moves: "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4", note: "Mantém o bispo ativo." },
    ],
    traps: [{ name: "Armadilha do Elefante", moves: "d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8", note: "Se as brancas capturarem em d5, perdem uma peça." }] },
  { id: "nimzo", name: "Defesa Nimzo-Índia", eco: "E20", family: "Indiana", moves: "d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O",
    summary: "Cravada no cavalo c3 para controlar e4. Preferida de grandes campeões.",
    ideas: ["Controlar e4.", "Dobrar peões brancos com ...Bxc3.", "Par de bispos vs estrutura."],
    pros: ["Rica e sólida"], cons: ["Exige conhecer planos"],
    variations: [
      { name: "Rubinstein", moves: "d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6", note: "" },
      { name: "Clássica", moves: "d4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3 b6", note: "" },
    ], traps: [] },
  { id: "indiana-rei", name: "Defesa Índia do Rei", eco: "E60", family: "Indiana", moves: "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6",
    summary: "Fianchetto e contra-ataque furioso contra o centro branco.",
    ideas: ["Ataque de peões no flanco do rei (...f5, ...g5).", "Quebrar com ...e5 ou ...c5.", "Bispo g7 poderoso."],
    pros: ["Ataque violento"], cons: ["Arriscado se o centro branco se firma"],
    variations: [{ name: "Clássica", moves: "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6", note: "" }], traps: [] },
  { id: "grunfeld", name: "Defesa Grünfeld", eco: "D85", family: "Indiana", moves: "d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5",
    summary: "Permite o grande centro aos peões brancos para atacá-lo com peças.",
    ideas: ["Pressão sobre d4.", "Bispo g7 e contra-ataque ...c5.", "Coluna c aberta."],
    pros: ["Muito dinâmica"], cons: ["Teoria longa"],
    variations: [{ name: "Troca", moves: "d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5 Rb1 O-O", note: "" }], traps: [] },
  { id: "londres", name: "Sistema de Londres", eco: "D02", family: "Fechada", moves: "d4 d5 Bf4 Nf6 e3 c5 c3 Nc6",
    summary: "Um sistema universal que pouco depende de teoria.",
    ideas: ["Bf4 antes de e3.", "Estrutura sólida c3/d4/e3.", "Atacar o flanco do rei no meio-jogo."],
    pros: ["Pouca teoria", "Segura"], cons: ["Previsível"],
    variations: [{ name: "Linha principal", moves: "d4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6 Bg3 O-O", note: "" }], traps: [] },
  { id: "holandesa", name: "Defesa Holandesa", eco: "A80", family: "Fechada", moves: "d4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7",
    summary: "Controle imediato de e4 com f5, em busca de ataque ao rei.",
    ideas: ["Controle de e4.", "Plano Leningrado: fianchetto.", "Ataque no flanco do rei."],
    pros: ["Combativa"], cons: ["Enfraquece o rei"],
    variations: [{ name: "Leningrado", moves: "d4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O c4 d6", note: "" }], traps: [] },
  { id: "inglesa", name: "Abertura Inglesa", eco: "A20", family: "Flanco", moves: "c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5",
    summary: "Controle do centro à distância. Uma 'Siciliana com uma jogada a mais'.",
    ideas: ["Controlar d5.", "Fianchetto do bispo.", "Flexível; transpõe para muitos sistemas."],
    pros: ["Flexível"], cons: ["Exige maturidade posicional"],
    variations: [
      { name: "Siciliana invertida", moves: "c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6", note: "" },
      { name: "Simétrica", moves: "c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7", note: "" },
    ], traps: [] },
  { id: "reti", name: "Abertura Réti", eco: "A09", family: "Flanco", moves: "Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7",
    summary: "Hipermoderna: controlar o centro com peças, atacar depois.",
    ideas: ["Fianchetto no flanco do rei.", "Pressão com c4.", "Transposição flexível."],
    pros: ["Elegante e sólida"], cons: ["Lenta"],
    variations: [{ name: "Clássica", moves: "Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7 O-O O-O b3 c5", note: "" }], traps: [] },
];

export const OPENING_MAP: Record<string, Opening> = Object.fromEntries(OPENINGS.map((o) => [o.id, o]));
export const splitMoves = (s: string) => s.trim().split(/\s+/).filter(Boolean);

/** Retorna um lance de livro (SAN) coerente com o histórico, ou null. */
export function bookMove(history: string[]): string | null {
  const cands: string[] = [];
  for (const o of OPENINGS) {
    const lines = [o.moves, ...o.variations.map((v) => v.moves)];
    for (const l of lines) {
      const mv = splitMoves(l);
      if (mv.length > history.length && history.every((m, i) => mv[i] === m)) cands.push(mv[history.length]);
    }
  }
  if (!cands.length) return null;
  return cands[Math.floor(Math.random() * cands.length)];
}
