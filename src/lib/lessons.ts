// Currículo da Escola de Xadrez: 9 níveis do zero ao avançado. Exercícios validados por scripts/test-content.ts.
import { Chess } from "chess.js";

export interface Quiz {
  q: string;
  o: string[];
  a: number;
  w: string;
}
export interface Pos {
  fen?: string;
  after?: string; // lances SAN a partir da posição inicial
}
export type Exercise =
  | ({ kind: "move"; prompt: string; solutions: string[]; hint: string; explain?: string } & Pos)
  | ({ kind: "squares"; prompt: string; targets: string[]; hint: string } & Pos)
  | { kind: "puzzle"; prompt: string; cat: "m1" | "m2" | "m3" | "tac" | "def" | "blunder"; count: number; hint: string };
export interface Demo extends Pos {
  caption: string;
  arrows?: [string, string][];
  marks?: string[];
}
export interface Lesson {
  id: string;
  level: number;
  title: string;
  text: string[];
  demos: Demo[];
  exercises: Exercise[];
  quiz: Quiz[];
}

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
export function lessonFen(p: Pos): string {
  if (p.fen) return p.fen;
  const c = new Chess();
  (p.after || "").split(/\s+/).filter(Boolean).forEach((m) => c.move(m));
  return c.fen();
}

export const LEVELS = [
  { n: 1, title: "Primeiros passos", icon: "🌱", blurb: "O que é o xadrez, o tabuleiro e as peças." },
  { n: 2, title: "Movimentos", icon: "♞", blurb: "Como cada peça se move e captura." },
  { n: 3, title: "Regras", icon: "📜", blurb: "Xeque, mate, roque, en passant, promoção e empates." },
  { n: 4, title: "Primeiras partidas", icon: "🎯", blurb: "Centro, desenvolvimento e segurança do rei." },
  { n: 5, title: "Táticas", icon: "⚡", blurb: "Garfos, cravadas, espetadas e combinações." },
  { n: 6, title: "Estratégia", icon: "🧭", blurb: "Peões, casas fracas, colunas e planos." },
  { n: 7, title: "Aberturas", icon: "📖", blurb: "Princípios, sistemas e armadilhas." },
  { n: 8, title: "Finais", icon: "♔", blurb: "Oposição, finais de torre e conversão." },
  { n: 9, title: "Avançado", icon: "🧠", blurb: "Cálculo, avaliação e análise dos seus erros." },
];

const K = "4k3/8/8/8/8/8/8/4K3 w - - 0 1";

export const LESSONS: Lesson[] = [
  // ---------------- NÍVEL 1 ----------------
  { id: "1-1", level: 1, title: "O que é o xadrez e qual é o objetivo", text: [
      "O xadrez é um jogo de estratégia para duas pessoas: as Brancas e as Pretas. Cada jogador começa com 16 peças e os dois jogam alternadamente, um lance de cada vez. As Brancas sempre começam.",
      "O objetivo NÃO é capturar todas as peças. É dar xeque-mate: atacar o rei adversário de forma que ele não tenha como escapar. Capturar peças ajuda, mas o rei é o que importa.",
    ], demos: [{ fen: START_FEN, caption: "Posição inicial: cada lado tem 8 peões e 8 peças.", marks: ["e1", "e8"] }],
    exercises: [{ kind: "move", fen: START_FEN, prompt: "Faça o seu primeiro lance: avance o peão do rei duas casas (e2→e4).", solutions: ["e2e4"], hint: "Clique no peão da coluna e e depois na casa e4." }],
    quiz: [{ q: "Qual é o objetivo do xadrez?", o: ["Capturar todas as peças", "Dar xeque-mate no rei adversário", "Chegar à última fileira", "Ficar com mais peões"], a: 1, w: "O jogo termina com o xeque-mate: o rei está atacado e não pode escapar." },
           { q: "Quem faz o primeiro lance?", o: ["As Pretas", "As Brancas", "Quem sorteia", "O mais jovem"], a: 1, w: "As Brancas sempre começam." }] },
  { id: "1-2", level: 1, title: "O tabuleiro: casas, colunas, linhas e diagonais", text: [
      "O tabuleiro tem 64 casas (8×8), alternando claras e escuras. Sempre posicione-o com uma casa clara no canto inferior direito.",
      "As colunas verticais são chamadas de a até h. As linhas horizontais (fileiras) são numeradas de 1 a 8. Cada casa tem um nome: coluna + fileira, como e4. As diagonais ligam casas da mesma cor.",
    ], demos: [{ fen: K, caption: "A coluna e está destacada: e1, e2 … e8.", marks: ["e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8"] }],
    exercises: [
      { kind: "squares", fen: K, prompt: "Clique em TODAS as casas da coluna d.", targets: ["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8"], hint: "A coluna d começa em d1 (embaixo) e vai até d8." },
      { kind: "squares", fen: "7k/8/8/8/8/8/8/K7 w - - 0 1", prompt: "Clique nas casas da diagonal a1–h8 (8 casas).", targets: ["a1", "b2", "c3", "d4", "e5", "f6", "g7", "h8"], hint: "Cada casa avança uma coluna e uma fileira: a1, b2, c3…" },
    ],
    quiz: [{ q: "Como se chama a casa na coluna e, fileira 4?", o: ["4e", "e4", "d5", "e44"], a: 1, w: "Primeiro a coluna (letra), depois a fileira (número): e4." },
           { q: "Quantas casas tem o tabuleiro?", o: ["32", "48", "64", "81"], a: 2, w: "8 colunas × 8 fileiras = 64 casas." }] },
  { id: "1-3", level: 1, title: "Conhecendo as peças", text: [
      "Cada jogador tem: 1 rei, 1 dama, 2 torres, 2 bispos, 2 cavalos e 8 peões. As peças ficam nas duas primeiras fileiras: os peões na frente e as peças atrás.",
      "A dama sempre começa na casa da sua própria cor (dama branca em casa clara, dama preta em casa escura). O rei fica ao lado dela.",
    ], demos: [{ fen: START_FEN, caption: "Torres nos cantos, depois cavalos, bispos, dama e rei.", marks: ["a1", "h1", "b1", "g1", "c1", "f1", "d1", "e1"] }],
    exercises: [{ kind: "squares", fen: START_FEN, prompt: "Clique na dama branca.", targets: ["d1"], hint: "A dama branca começa na coluna d." }],
    quiz: [{ q: "Quantos peões cada jogador possui no início?", o: ["6", "8", "10", "16"], a: 1, w: "São 8 peões, um em cada coluna." },
           { q: "Onde começa a dama branca?", o: ["e1", "d1", "d8", "c1"], a: 1, w: "A dama branca começa em d1 (casa clara)." }] },
  { id: "1-4", level: 1, title: "O valor das peças", text: [
      "Para decidir trocas, usamos valores aproximados: peão = 1, cavalo = 3, bispo = 3, torre = 5, dama = 9. O rei não tem valor — não pode ser trocado.",
      "Trocar uma torre (5) por um cavalo (3) é perder material. Antes de capturar, verifique se a peça está protegida: se for, você pode perder a sua.",
    ], demos: [{ fen: "4k3/8/8/3r1p2/8/8/8/3QK3 w - - 0 1", caption: "A dama pode capturar a torre (5) ou o peão (1).", arrows: [["d1", "d5"]] }],
    exercises: [{ kind: "move", fen: "4k3/8/8/3r1p2/8/8/8/3QK3 w - - 0 1", prompt: "Capture a peça MAIS valiosa que está sem proteção.", solutions: ["d1d5"], hint: "A torre vale mais que o peão." }],
    quiz: [{ q: "Qual a ordem correta, do menos para o mais valioso?", o: ["Torre, cavalo, peão", "Peão, cavalo, torre, dama", "Bispo, peão, dama", "Dama, torre, bispo"], a: 1, w: "Peão 1, cavalo/bispo 3, torre 5, dama 9." }] },

  // ---------------- NÍVEL 2 ----------------
  { id: "2-1", level: 2, title: "O peão", text: [
      "O peão anda para frente uma casa. No primeiro lance de cada peão, pode avançar duas casas. Ele nunca recua.",
      "O peão captura na diagonal, uma casa à frente — diferente de como ele anda. Um peão bloqueado pela peça à sua frente não pode avançar.",
    ], demos: [{ fen: "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1", caption: "Do início, o peão pode ir para e3 ou e4.", arrows: [["e2", "e3"], ["e2", "e4"]] }],
    exercises: [
      { kind: "move", fen: "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1", prompt: "Avance o peão duas casas.", solutions: ["e2e4"], hint: "Do início o peão pode andar duas casas." },
      { kind: "move", fen: "4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1", prompt: "Capture o peão preto com o seu peão.", solutions: ["e4d5"], hint: "Peões capturam na diagonal." },
    ], quiz: [{ q: "Como o peão captura?", o: ["Para frente", "Na diagonal à frente", "Em qualquer direção", "Para o lado"], a: 1, w: "O peão anda reto, mas captura na diagonal." }] },
  { id: "2-2", level: 2, title: "A torre", text: [
      "A torre anda quantas casas quiser em linha reta: horizontal ou verticalmente, desde que o caminho esteja livre.",
      "Ela captura parando na casa da peça adversária. As torres são muito fortes em colunas abertas e no final da partida.",
    ], demos: [{ fen: "4k3/8/8/8/3R4/8/8/4K3 w - - 0 1", caption: "A torre em d4 controla a coluna d e a fileira 4.", arrows: [["d4", "d8"], ["d4", "d1"], ["d4", "a4"], ["d4", "h4"]] }],
    exercises: [{ kind: "move", fen: "7k/3p4/8/8/3R4/8/8/4K3 w - - 0 1", prompt: "Capture o peão com a torre.", solutions: ["d4d7"], hint: "A torre sobe pela coluna d." }],
    quiz: [{ q: "A torre pode andar na diagonal?", o: ["Sim", "Não"], a: 1, w: "Só em linhas retas: horizontal e vertical." }] },
  { id: "2-3", level: 2, title: "O cavalo", text: [
      "O cavalo anda em 'L': duas casas em uma direção e uma na perpendicular. É a única peça que pula sobre as outras.",
      "Do centro ele ataca até 8 casas; na borda, bem menos. Por isso se diz: 'cavalo na borda, vergonha da família'.",
    ], demos: [{ fen: "4k3/8/8/8/3N4/8/8/4K3 w - - 0 1", caption: "O cavalo em d4 alcança 8 casas.", arrows: [["d4", "b3"], ["d4", "b5"], ["d4", "c2"], ["d4", "c6"], ["d4", "e2"], ["d4", "e6"], ["d4", "f3"], ["d4", "f5"]] }],
    exercises: [{ kind: "squares", fen: "4k3/8/8/8/3N4/8/8/4K3 w - - 0 1", prompt: "Clique em todas as casas para onde o cavalo pode ir (8 casas).", targets: ["b3", "b5", "c2", "c6", "e2", "e6", "f3", "f5"], hint: "Duas casas numa direção, uma na outra." }],
    quiz: [{ q: "Qual peça pode pular outras?", o: ["Torre", "Bispo", "Cavalo", "Dama"], a: 2, w: "Somente o cavalo salta sobre peças." }] },
  { id: "2-4", level: 2, title: "O bispo", text: [
      "O bispo anda quantas casas quiser nas diagonais. Cada bispo fica sempre na mesma cor de casa: um é de casas claras e o outro de casas escuras.",
      "Dois bispos trabalhando juntos (o 'par de bispos') cobrem o tabuleiro inteiro e são uma grande vantagem em posições abertas.",
    ], demos: [{ fen: "4k3/8/8/8/3B4/8/8/4K3 w - - 0 1", caption: "Bispo em d4 e suas diagonais.", arrows: [["d4", "a7"], ["d4", "h8"], ["d4", "a1"], ["d4", "g1"]] }],
    exercises: [{ kind: "move", fen: "4k3/6p1/8/8/3B4/8/8/4K3 w - - 0 1", prompt: "Capture o peão em g7.", solutions: ["d4g7"], hint: "Siga a diagonal d4–e5–f6–g7." }],
    quiz: [{ q: "Um bispo de casas claras pode ir para uma casa escura?", o: ["Sim, com 2 lances", "Nunca", "Só ao capturar", "Só no final"], a: 1, w: "Ele permanece sempre na mesma cor de casa." }] },
  { id: "2-5", level: 2, title: "A dama", text: [
      "A dama é a peça mais poderosa: combina a torre e o bispo. Anda quantas casas quiser em linha reta ou na diagonal.",
      "Por ser tão valiosa, leve-a com cuidado: sair cedo com a dama pode fazê-la ser perseguida por peças menores.",
    ], demos: [{ fen: "4k3/8/8/8/3Q4/8/8/4K3 w - - 0 1", caption: "A dama domina linhas e diagonais.", arrows: [["d4", "d8"], ["d4", "a4"], ["d4", "h8"], ["d4", "a1"], ["d4", "g1"]] }],
    exercises: [{ kind: "move", fen: "4k3/r7/8/8/3Q4/8/8/4K3 w - - 0 1", prompt: "Capture a torre pela diagonal.", solutions: ["d4a7"], hint: "d4–c5–b6–a7." }],
    quiz: [{ q: "A dama move como…", o: ["Torre + cavalo", "Torre + bispo", "Bispo + cavalo", "Rei + torre"], a: 1, w: "Dama = torre + bispo." }] },
  { id: "2-6", level: 2, title: "O rei", text: [
      "O rei anda uma casa em qualquer direção. É a peça mais importante, mas fraca em movimento. Nunca pode ir para uma casa atacada.",
      "Dois reis nunca podem ficar em casas adjacentes. Na abertura, o rei deve se esconder; no final, ele vira uma peça ativa.",
    ], demos: [{ fen: "4k3/8/8/8/4K3/8/8/8 w - - 0 1", caption: "O rei alcança as 8 casas ao redor.", arrows: [["e4", "d3"], ["e4", "e3"], ["e4", "f3"], ["e4", "d4"], ["e4", "f4"], ["e4", "d5"], ["e4", "e5"], ["e4", "f5"]] }],
    exercises: [{ kind: "squares", fen: "4k3/8/8/8/4K3/8/8/8 w - - 0 1", prompt: "Clique nas casas para onde o rei branco pode ir.", targets: ["d3", "e3", "f3", "d4", "f4", "d5", "e5", "f5"], hint: "Todas as casas vizinhas." }],
    quiz: [{ q: "O rei pode se mover para uma casa atacada?", o: ["Sim", "Não"], a: 1, w: "Isso seria se colocar em xeque — é ilegal." }] },
  { id: "2-7", level: 2, title: "Capturas", text: [
      "Para capturar, mova sua peça para a casa ocupada por uma peça adversária e retire-a do tabuleiro. Você nunca captura suas próprias peças.",
      "Capturar é opcional (nas regras normais). Antes de capturar, pergunte: a peça está protegida? Vale a troca?",
    ], demos: [{ fen: "4k3/8/2n5/8/4B3/8/8/4K3 w - - 0 1", caption: "O bispo pode capturar o cavalo (sem proteção).", arrows: [["e4", "c6"]] }],
    exercises: [{ kind: "move", fen: "4k3/8/2n5/8/4B3/8/8/4K3 w - - 0 1", prompt: "Capture o cavalo preto.", solutions: ["e4c6"], hint: "A diagonal e4–d5–c6." }],
    quiz: [{ q: "Você é obrigado a capturar sempre?", o: ["Sim", "Não (no xadrez clássico)"], a: 1, w: "No xadrez clássico a captura é opcional. Em variantes como o Antixadrez, é obrigatória!" }] },

  // ---------------- NÍVEL 3 ----------------
  { id: "3-1", level: 3, title: "Xeque", text: [
      "Xeque é quando o rei está sendo atacado. Quem recebe o xeque DEVE resolvê-lo no lance seguinte: capturando a peça atacante, bloqueando a linha ou movendo o rei.",
      "Você nunca pode fazer um lance que deixe o seu próprio rei em xeque.",
    ], demos: [{ fen: "4k3/8/8/8/8/8/R7/4K3 w - - 0 1", caption: "Torre em a2: Ra8+ e Re2+ dão xeque.", arrows: [["a2", "a8"], ["a2", "e2"]] }],
    exercises: [{ kind: "move", fen: "4k3/8/8/8/8/8/R7/4K3 w - - 0 1", prompt: "Dê xeque no rei preto com a torre.", solutions: ["a2a8", "a2e2"], hint: "Coloque a torre na fileira 8 ou na coluna e." }],
    quiz: [{ q: "Quais são as 3 formas de sair de um xeque?", o: ["Capturar, bloquear, mover o rei", "Só mover o rei", "Capturar ou desistir", "Passar a vez"], a: 0, w: "Capturar o atacante, interpor uma peça ou mover o rei." }] },
  { id: "3-2", level: 3, title: "Escapando do xeque", text: [
      "Há três respostas: capturar a peça que dá xeque, interpor uma peça entre ela e o rei (não vale contra cavalo!) ou mover o rei para casa segura.",
      "Sempre procure primeiro se pode capturar a peça atacante — muitas vezes é a melhor solução.",
    ], demos: [{ fen: "4k3/8/8/8/8/8/4r3/4K3 w - - 0 1", caption: "A torre preta dá xeque, mas está sem proteção.", arrows: [["e1", "e2"]] }],
    exercises: [{ kind: "move", fen: "4k3/8/8/8/8/8/4r3/4K3 w - - 0 1", prompt: "Saia do xeque capturando a torre.", solutions: ["e1e2"], hint: "O rei pode capturar peças desprotegidas." }],
    quiz: [{ q: "Contra o xeque de um cavalo, você pode…", o: ["Bloquear", "Capturar ou mover o rei", "Ignorar", "Trocar de peça"], a: 1, w: "Cavalos saltam; não dá para interpor uma peça." }] },
  { id: "3-3", level: 3, title: "Xeque-mate", text: [
      "Xeque-mate: o rei está em xeque e não há nenhum lance legal para escapar. A partida termina imediatamente com vitória de quem deu o mate.",
      "O mate mais comum para iniciantes é o 'mate do corredor': o rei fica preso atrás dos próprios peões e uma torre ou dama ataca a última fileira.",
    ], demos: [{ fen: "6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1", caption: "O rei preto está trancado pelos próprios peões.", arrows: [["a1", "a8"]] }],
    exercises: [{ kind: "move", fen: "6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1", prompt: "Dê xeque-mate em 1 lance.", solutions: ["a1a8"], hint: "Leve a torre à última fileira." }],
    quiz: [{ q: "O que acontece no xeque-mate?", o: ["O jogo continua", "Termina com vitória", "Empate", "Troca de cor"], a: 1, w: "Quem deu o mate vence." }] },
  { id: "3-4", level: 3, title: "Roque", text: [
      "O roque é um lance especial: o rei anda duas casas em direção a uma torre e a torre pula para o outro lado do rei. Serve para proteger o rei e ativar a torre.",
      "Condições: nem o rei nem a torre podem ter se movido; as casas entre eles devem estar livres; o rei não pode estar em xeque, nem passar por casa atacada, nem terminar em xeque.",
    ], demos: [{ fen: "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1", caption: "Roque curto: Rg1 e Tf1. Roque longo: Rc1 e Td1.", arrows: [["e1", "g1"], ["e1", "c1"]] }],
    exercises: [{ kind: "move", fen: "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1", prompt: "Faça o roque curto (lado do rei).", solutions: ["e1g1"], hint: "Mova o rei duas casas para a direita (e1→g1)." }],
    quiz: [{ q: "Pode-se rocar se o rei está em xeque?", o: ["Sim", "Não"], a: 1, w: "Não: não se pode rocar saindo de xeque, passando por xeque ou caindo em xeque." }] },
  { id: "3-5", level: 3, title: "En passant", text: [
      "Se um peão avança duas casas e para ao lado de um peão adversário, este pode capturá-lo 'de passagem' como se ele tivesse andado apenas uma casa.",
      "Só vale no lance imediatamente seguinte! Se você não capturar logo, perde o direito.",
    ], demos: [{ fen: "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", caption: "As pretas acabaram de jogar d7–d5. exd6 é possível.", arrows: [["e5", "d6"]] }],
    exercises: [{ kind: "move", fen: "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", prompt: "Capture en passant.", solutions: ["e5d6"], hint: "Mova o peão para d6, atrás do peão preto." }],
    quiz: [{ q: "Quando se pode capturar en passant?", o: ["A qualquer momento", "Só no lance imediatamente seguinte", "Só no final", "Nunca em partidas oficiais"], a: 1, w: "Somente logo após o avanço de duas casas." }] },
  { id: "3-6", level: 3, title: "Promoção", text: [
      "Um peão que chega à última fileira é promovido: vira dama, torre, bispo ou cavalo (nunca rei ou peão). Quase sempre se escolhe a dama.",
      "Promover a cavalo (subpromoção) é útil quando a dama causaria afogamento ou quando o cavalo dá xeque decisivo.",
    ], demos: [{ fen: "8/4P1k1/8/8/8/8/8/4K3 w - - 0 1", caption: "O peão em e7 está a um passo da promoção.", arrows: [["e7", "e8"]] }],
    exercises: [{ kind: "move", fen: "8/4P1k1/8/8/8/8/8/4K3 w - - 0 1", prompt: "Promova o peão a dama.", solutions: ["e7e8q"], hint: "Mova para e8 e escolha a dama." }],
    quiz: [{ q: "Em qual peça o peão NÃO pode ser promovido?", o: ["Dama", "Torre", "Rei", "Cavalo"], a: 2, w: "Rei e peão estão fora das opções." }] },
  { id: "3-7", level: 3, title: "Empates", text: [
      "Há várias formas de empatar: afogamento (quem joga não está em xeque mas não tem lance legal), repetição tripla da mesma posição, regra dos 50 lances sem captura ou lance de peão, material insuficiente, acordo mútuo.",
      "Cuidado: ao perseguir o mate, não deixe o rei adversário sem lances! Isso vira empate por afogamento.",
    ], demos: [{ fen: "7k/8/6K1/8/8/8/8/5Q2 w - - 0 1", caption: "Qf7 seria afogamento! Existe um mate: Qf8#.", arrows: [["f1", "f8"]] }],
    exercises: [{ kind: "move", fen: "7k/8/6K1/8/8/8/8/5Q2 w - - 0 1", prompt: "Dê xeque-mate (sem afogar!).", solutions: ["f1f8"], hint: "Qf7 e Qg1 afogam. A dama precisa dar xeque." }],
    quiz: [{ q: "O que é afogamento?", o: ["Rei em xeque sem saída", "Sem lance legal e sem xeque", "Perder todas as peças", "Cair no tempo"], a: 1, w: "É empate: o jogador da vez não pode se mover e não está em xeque." }] },
  { id: "3-8", level: 3, title: "Regras de partida e notação", text: [
      "Peça tocada, peça jogada: se você toca uma peça, deve movê-la. Em partidas com relógio, cada jogador tem um tempo total; quem estourar perde (a não ser que o adversário não tenha material para mate).",
      "A notação algébrica registra lances: Nf3 (cavalo vai para f3), exd5 (peão da coluna e captura em d5), O-O (roque curto), + (xeque), # (mate). O formato FEN descreve uma posição e PGN registra uma partida inteira.",
    ], demos: [{ after: "e4 e5 Nf3 Nc6 Bb5", caption: "1.e4 e5 2.Nf3 Nc6 3.Bb5 — a Ruy López.", arrows: [["f1", "b5"]] }],
    exercises: [{ kind: "move", after: "e4 e5 Nf3 Nc6", prompt: "Jogue 3.Bb5 (notação: Bb5).", solutions: ["f1b5"], hint: "O bispo de casas claras vai para b5." }],
    quiz: [{ q: "O que significa 'Nf3'?", o: ["Peão vai para f3", "Cavalo vai para f3", "Rei vai para f3", "Torre vai para f3"], a: 1, w: "N = cavalo (Knight), f3 = destino." }, { q: "O que é FEN?", o: ["Um tipo de torneio", "Texto que descreve uma posição", "Um relógio", "Uma abertura"], a: 1, w: "FEN descreve peças, vez, roques, en passant e contadores." }] },

  // ---------------- NÍVEL 4 ----------------
  { id: "4-1", level: 4, title: "Como começar uma partida", text: [
      "Comece ocupando o centro com um peão: 1.e4 ou 1.d4. Isso libera bispos e dama e dá espaço às suas peças.",
      "Pense em três metas: controlar o centro, desenvolver peças e proteger o rei. Evite mover a mesma peça várias vezes na abertura.",
    ], demos: [{ fen: START_FEN, caption: "Bons primeiros lances: e4, d4, Nf3, c4.", arrows: [["e2", "e4"], ["d2", "d4"], ["g1", "f3"]] }],
    exercises: [{ kind: "move", fen: START_FEN, prompt: "Escolha um bom primeiro lance (peão central ou cavalo).", solutions: ["e2e4", "d2d4", "g1f3", "c2c4"], hint: "e4, d4, Nf3 ou c4." }],
    quiz: [{ q: "Qual é um bom primeiro lance?", o: ["a3", "e4", "h4", "Kd2"], a: 1, w: "e4 ocupa o centro e abre caminho para as peças." }] },
  { id: "4-2", level: 4, title: "Controle do centro", text: [
      "As quatro casas centrais (d4, e4, d5, e5) são as mais importantes: peças no centro alcançam mais casas. Quem domina o centro costuma ter melhor jogo.",
      "Você pode controlar o centro ocupando-o com peões ou atacando-o à distância com peças.",
    ], demos: [{ after: "e4 e5 Nf3 Nc6", caption: "As brancas podem jogar d4 para disputar o centro.", arrows: [["d2", "d4"]], marks: ["d4", "e4", "d5", "e5"] }],
    exercises: [{ kind: "move", after: "e4 e5 Nf3 Nc6", prompt: "Dispute o centro com um peão: jogue d4.", solutions: ["d2d4"], hint: "O peão d avança duas casas." }],
    quiz: [{ q: "Quais são as casas centrais?", o: ["a1,a8,h1,h8", "d4,e4,d5,e5", "b2,g2,b7,g7", "c3,f3,c6,f6"], a: 1, w: "d4, e4, d5 e e5." }] },
  { id: "4-3", level: 4, title: "Desenvolvimento das peças", text: [
      "Desenvolver é tirar as peças menores (cavalos e bispos) de suas casas iniciais para posições ativas. Cavalos primeiro, depois bispos; depois a dama, se precisar.",
      "Cada lance deve trazer uma peça nova ao jogo. Quem desenvolve mais rápido ganha iniciativa.",
    ], demos: [{ after: "e4 e5", caption: "Opções: Nf3, Nc3, Bc4.", arrows: [["g1", "f3"], ["b1", "c3"], ["f1", "c4"]] }],
    exercises: [{ kind: "move", after: "e4 e5", prompt: "Desenvolva uma peça menor.", solutions: ["g1f3", "b1c3", "f1c4", "f1b5"], hint: "Cavalo ou bispo." }],
    quiz: [{ q: "Qual lance de abertura é pior?", o: ["Nf3", "Bc4", "Mover a dama 3 vezes", "O-O"], a: 2, w: "A dama exposta perde tempo sendo atacada." }] },
  { id: "4-4", level: 4, title: "Segurança do rei", text: [
      "No meio-jogo o rei no centro é vulnerável. Role cedo (roque) para colocar o rei atrás dos peões e conectar as torres.",
      "Depois do roque, evite mexer nos peões na frente do rei sem necessidade: eles são seu escudo.",
    ], demos: [{ fen: "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 6 5", caption: "Tudo pronto para o roque curto.", arrows: [["e1", "g1"]] }],
    exercises: [{ kind: "move", fen: "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 6 5", prompt: "Coloque o rei em segurança.", solutions: ["e1g1"], hint: "Roque curto." }],
    quiz: [{ q: "Por que rocar cedo?", o: ["Para atacar", "Para proteger o rei e ativar a torre", "Para ganhar tempo no relógio", "É obrigatório"], a: 1, w: "O roque protege o rei e conecta as torres." }] },
  { id: "4-5", level: 4, title: "Erros comuns", text: [
      "Os erros mais comuns: deixar peças sem proteção, ignorar ameaças do adversário, mover muito a dama, não rocar, e cair em armadilhas como o Mate do Pastor (Dama + Bispo contra f7).",
      "Antes de cada lance, pergunte: 'O que o meu adversário ameaça agora?' e 'Minha jogada deixa algo desprotegido?'.",
    ], demos: [{ after: "e4 e5 Qh5 Nc6 Bc4", caption: "As brancas ameaçam Qxf7#.", arrows: [["h5", "f7"], ["c4", "f7"]], marks: ["f7"] }],
    exercises: [{ kind: "move", after: "e4 e5 Qh5 Nc6 Bc4", prompt: "Você joga com as Pretas. Defenda f7 e ataque a dama!", solutions: ["g8f6", "d8e7"], hint: "Nf6 ataca a dama e defende." }],
    quiz: [{ q: "Qual é a primeira pergunta antes de jogar?", o: ["Posso dar xeque?", "O que meu adversário ameaça?", "Posso trocar damas?", "Qual peão avançar?"], a: 1, w: "Sempre verifique as ameaças do adversário." }] },

  // ---------------- NÍVEL 5 ----------------
  { id: "5-1", level: 5, title: "Garfo", text: [
      "Garfo é quando uma só peça ataca duas ou mais peças ao mesmo tempo. O adversário só consegue salvar uma delas. O cavalo é o mestre do garfo, porque seus ataques são difíceis de ver.",
      "Procure garfos com xeque: o rei precisa responder e você captura a outra peça.",
    ], demos: [{ fen: "r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", caption: "Nc7+ ataca rei e torre.", arrows: [["d5", "c7"], ["c7", "e8"], ["c7", "a8"]] }],
    exercises: [{ kind: "move", fen: "r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", prompt: "Dê um garfo ao rei e à torre.", solutions: ["d5c7"], hint: "O cavalo vai para c7." }],
    quiz: [{ q: "Qual peça é a melhor para garfos?", o: ["Cavalo", "Rei", "Torre", "Nenhuma"], a: 0, w: "O cavalo salta e ataca em 'L'." }] },
  { id: "5-2", level: 5, title: "Cravada", text: [
      "Cravada: uma peça não pode se mover porque deixaria uma peça mais valiosa (ou o rei) exposta atrás dela. Cravada ao rei é absoluta: a peça não pode mover-se de jeito nenhum.",
      "Ataque peças cravadas: elas não podem fugir nem proteger como antes.",
    ], demos: [{ fen: "4k3/3q4/8/8/8/8/8/4KB2 w - - 0 1", caption: "Bb5 crava a dama ao rei.", arrows: [["f1", "b5"]] }],
    exercises: [{ kind: "move", fen: "4k3/3q4/8/8/P7/8/8/4KB2 w - - 0 1", prompt: "Crave a dama preta ao rei.", solutions: ["f1b5"], hint: "O bispo vai para b5." }],
    quiz: [{ q: "Uma peça cravada ao rei pode se mover?", o: ["Sim", "Não, é ilegal", "Só capturando", "Só recuando"], a: 1, w: "Seria deixar o rei em xeque." }] },
  { id: "5-3", level: 5, title: "Espetada", text: [
      "Espetada é o contrário da cravada: a peça mais valiosa fica na frente, é forçada a sair, e você captura a peça de trás.",
      "Funciona com torres, bispos e damas — peças de longo alcance.",
    ], demos: [{ fen: "2q1k3/8/8/8/8/8/8/4K2R w - - 0 1", caption: "Rh8+ espeta o rei e a dama.", arrows: [["h1", "h8"]] }],
    exercises: [{ kind: "move", fen: "2q1k3/8/8/8/8/8/8/4K2R w - - 0 1", prompt: "Dê xeque e capture a dama no próximo lance.", solutions: ["h1h8"], hint: "Rh8+ ao longo da 8ª fileira." }],
    quiz: [{ q: "Na espetada, qual peça fica na frente?", o: ["A menos valiosa", "A mais valiosa", "Sempre o peão", "Qualquer"], a: 1, w: "A mais valiosa é forçada a sair, expondo a de trás." }] },
  { id: "5-4", level: 5, title: "Ataque descoberto", text: [
      "Quando você move uma peça que bloqueava a linha de outra, a peça de trás passa a atacar. Se a peça que se moveu também cria uma ameaça, são dois ataques ao mesmo tempo!",
      "O xeque descoberto é devastador: o adversário precisa sair do xeque e você ganha material com a peça que se moveu.",
    ], demos: [{ fen: "3qk3/8/8/4N3/8/8/8/4R1K1 w - - 0 1", caption: "O cavalo descobre a torre e ataca a dama.", arrows: [["e5", "c6"], ["e1", "e8"]] }],
    exercises: [{ kind: "move", fen: "3qk3/8/8/4N3/8/8/8/4R1K1 w - - 0 1", prompt: "Mova o cavalo dando xeque descoberto e atacando a dama.", solutions: ["e5c6", "e5f7"], hint: "Nc6+ ou Nf7+ atacam d8." }],
    quiz: [{ q: "O que é um xeque descoberto?", o: ["Um xeque com o rei", "Mover uma peça revelando um xeque de outra", "Xeque sem proteção", "Xeque duplo"], a: 1, w: "A peça que sai da linha libera o ataque de outra." }] },
  { id: "5-5", level: 5, title: "Desvio e remoção do defensor", text: [
      "Desvio: forçar uma peça defensora a sair de sua função. Remoção do defensor: capturar a peça que protege algo importante.",
      "No mate do corredor, a torre preta defende a última fileira. Se ela for eliminada, o mate vem.",
    ], demos: [{ fen: "3r2k1/5ppp/8/8/8/8/5PPP/3RR1K1 w - - 0 1", caption: "Rxd8# elimina o único defensor.", arrows: [["d1", "d8"]] }],
    exercises: [{ kind: "move", fen: "3r2k1/5ppp/8/8/8/8/5PPP/3RR1K1 w - - 0 1", prompt: "Elimine o defensor e dê mate.", solutions: ["d1d8"], hint: "Rxd8#." }],
    quiz: [{ q: "Remover o defensor significa…", o: ["Trocar peões", "Capturar/afastar a peça que protege um alvo", "Defender mais", "Rocar"], a: 1, w: "Sem o defensor, o alvo cai." }] },
  { id: "5-6", level: 5, title: "Sacrifícios", text: [
      "Sacrifício: entregar material para obter algo maior — mate, ataque decisivo ou vantagem posicional. Sacrifique somente quando houver cálculo concreto.",
      "O sacrifício de dama que leva a mate é a combinação mais bela do xadrez.",
    ], demos: [{ fen: "5r1k/6pp/7N/3Q4/8/8/8/K7 w - - 0 1", caption: "Qg8+! Rxg8 Nf7# — mate afogado.", arrows: [["d5", "g8"], ["h6", "f7"]] }],
    exercises: [{ kind: "move", fen: "5r1k/6pp/7N/3Q4/8/8/8/K7 w - - 0 1", prompt: "Sacrifique a dama para forçar o mate.", solutions: ["d5g8"], hint: "Qg8+, a torre é obrigada a capturar." }],
    quiz: [{ q: "Quando sacrificar?", o: ["Sempre que puder", "Quando o cálculo mostra compensação concreta", "Nunca", "Só no final"], a: 1, w: "Sacrifícios exigem cálculo." }] },
  { id: "5-7", level: 5, title: "Combinações", text: [
      "Combinação é uma sequência forçada de lances (geralmente com xeques e capturas) que combina motivos táticos e leva a vantagem decisiva.",
      "Para encontrar combinações: liste xeques, capturas e ameaças (CCA) em cada posição e calcule as respostas forçadas.",
    ], demos: [{ fen: "6rk/6pp/8/6N1/8/8/8/K7 w - - 0 1", caption: "O mate final: Cf7# (rei sufocado pelas próprias peças).", arrows: [["g5", "f7"]] }],
    exercises: [{ kind: "move", fen: "6rk/6pp/8/6N1/8/8/8/K7 w - - 0 1", prompt: "Dê o mate afogado.", solutions: ["g5f7"], hint: "Nf7#." }, { kind: "puzzle", cat: "m1", count: 2, prompt: "Resolva 2 mates em 1 lance gerados pelo Stockfish.", hint: "Procure xeques que não têm resposta." }],
    quiz: [{ q: "O que significa CCA?", o: ["Cavalo, Casa, Ataque", "Checks, Captures, Attacks (xeques, capturas, ameaças)", "Centro, Cavalo, Alfil", "Nada"], a: 1, w: "Uma lista de candidatos forçantes." }] },

  // ---------------- NÍVEL 6 ----------------
  { id: "6-1", level: 6, title: "Estrutura de peões", text: [
      "Os peões formam o 'esqueleto' da posição porque não podem voltar. Fraquezas típicas: peão isolado (sem peões amigos nas colunas vizinhas), dobrado (dois na mesma coluna) e atrasado.",
      "Peões passados (sem peões adversários à frente nas colunas vizinhas) são trunfos no final.",
    ], demos: [{ fen: "4k3/pp3ppp/8/3p4/8/8/PP3PPP/4K3 w - - 0 1", caption: "O peão d5 preto é isolado.", marks: ["d5"] }],
    exercises: [{ kind: "squares", fen: "4k3/pp3ppp/8/3p4/8/8/PP3PPP/4K3 w - - 0 1", prompt: "Clique no peão isolado.", targets: ["d5"], hint: "Sem peões nas colunas c e e." }],
    quiz: [{ q: "O que é um peão dobrado?", o: ["Dois peões na mesma coluna", "Um peão avançado", "Um peão sem proteção", "Um peão na borda"], a: 0, w: "Dois peões da mesma cor na mesma coluna." }] },
  { id: "6-2", level: 6, title: "Casas fracas e postos avançados", text: [
      "Uma casa fraca é uma casa que o adversário não pode mais defender com peões. Um cavalo nessa casa, apoiado por um peão seu, é um 'posto avançado' (outpost).",
      "Procure postos em casas centrais da 5ª/6ª fileira, como d5 ou e5.",
    ], demos: [{ fen: "4k3/pp3ppp/8/8/2P1P3/2N5/PP3PPP/4K3 w - - 0 1", caption: "d5 não pode ser atacada por peões pretos.", marks: ["d5"], arrows: [["c3", "d5"]] }],
    exercises: [{ kind: "move", fen: "4k3/pp3ppp/8/8/2P1P3/2N5/PP3PPP/4K3 w - - 0 1", prompt: "Coloque o cavalo no posto avançado.", solutions: ["c3d5"], hint: "Cavalo para d5, apoiado por c4 e e4." }],
    quiz: [{ q: "Um posto avançado é…", o: ["Uma casa que o inimigo não pode atacar com peões", "Uma casa de borda", "Onde fica o rei", "A casa do roque"], a: 0, w: "Ideal para cavalos." }] },
  { id: "6-3", level: 6, title: "Colunas abertas", text: [
      "Coluna aberta: sem peões. Torres brilham nelas — ocupe-as e invada a fileira 7 do adversário.",
      "Se houver apenas uma coluna aberta, disputá-la com duas torres e trocá-las pode eliminar o seu efeito.",
    ], demos: [{ fen: "4k3/pp3ppp/8/8/8/8/PP3PPP/R5K1 w - - 0 1", caption: "As colunas c, d e e estão abertas.", marks: ["c1", "d1", "e1"] }],
    exercises: [{ kind: "move", fen: "4k3/pp3ppp/8/8/8/8/PP3PPP/R5K1 w - - 0 1", prompt: "Coloque a torre numa coluna aberta.", solutions: ["a1c1", "a1d1", "a1e1"], hint: "c, d ou e." }],
    quiz: [{ q: "Quem lucra com colunas abertas?", o: ["Torres", "Peões", "Cavalos", "O rei"], a: 0, w: "Torres e damas precisam de linhas livres." }] },
  { id: "6-4", level: 6, title: "Vantagem de espaço", text: [
      "Ter mais espaço significa que suas peças têm mais casas para se mover, enquanto as do adversário ficam apertadas. É obtido com peões avançados no centro.",
      "Mas peões avançados também podem se tornar alvos. Use o espaço para criar ataques ou limitar trocas do adversário.",
    ], demos: [{ after: "e4 e6 d4 d5 e5", caption: "Avanço francês: espaço extra para as brancas.", arrows: [["e4", "e5"]] }],
    exercises: [],
    quiz: [{ q: "Quem está apertado deve…", o: ["Trocar peças", "Evitar trocas", "Atacar o rei", "Abandonar"], a: 0, w: "Trocas aliviam a falta de espaço." }] },
  { id: "6-5", level: 6, title: "Atividade das peças", text: [
      "Uma peça ativa controla muitas casas e participa da ação. Uma peça passiva só observa. Melhore sempre a sua pior peça.",
      "Um cavalo em a3 ou h3 está mal. Leve-o ao centro (c4, d5, e5).",
    ], demos: [{ fen: "4k3/pp3ppp/8/8/8/N7/PP3PPP/4K3 w - - 0 1", caption: "O cavalo em a3 está fora do jogo.", arrows: [["a3", "c4"]] }],
    exercises: [{ kind: "move", fen: "4k3/pp3ppp/8/8/8/N7/PP3PPP/4K3 w - - 0 1", prompt: "Ative o cavalo.", solutions: ["a3c4", "a3b5"], hint: "Cavalo para casa central." }],
    quiz: [{ q: "Qual peça melhorar primeiro?", o: ["A melhor", "A pior", "O rei", "Nenhuma"], a: 1, w: "Melhore a sua pior peça." }] },
  { id: "6-6", level: 6, title: "Planejamento", text: [
      "Um plano nasce da estrutura: onde estão os peões, qual lado tem espaço, onde estão as fraquezas. Ataque a ala onde você tem vantagem.",
      "Método: 1) avalie fraquezas; 2) identifique seus melhores/piores peças; 3) escolha um plano com 3-4 lances; 4) confira as ameaças do adversário.",
    ], demos: [{ fen: "r4rk1/pp3ppp/2p5/3p4/3P4/2P5/PP3PPP/R4RK1 w - - 0 1", caption: "Estrutura simétrica: plano — dobrar torres na coluna e.", marks: ["e1", "e8"] }],
    exercises: [],
    quiz: [{ q: "Qual a base de um bom plano?", o: ["A sorte", "A estrutura de peões e fraquezas", "A cor das peças", "O relógio"], a: 1, w: "A posição dita o plano." }] },

  // ---------------- NÍVEL 7 ----------------
  { id: "7-1", level: 7, title: "Princípios da abertura", text: [
      "1) Controle o centro. 2) Desenvolva cavalos e bispos. 3) Role cedo. 4) Não mova a mesma peça duas vezes. 5) Não saia cedo com a dama. 6) Conecte as torres.",
      "Se o adversário descumprir um princípio, puna com ataque central e desenvolvimento.",
    ], demos: [{ after: "e4 e5 Nf3 Nc6", caption: "Os dois lados seguiram os princípios.", arrows: [["f1", "c4"], ["f1", "b5"]] }],
    exercises: [{ kind: "move", after: "e4 e5 Nf3 Nc6", prompt: "Escolha um desenvolvimento útil.", solutions: ["f1c4", "f1b5", "d2d4", "b1c3"], hint: "Bc4, Bb5, d4 ou Nc3." }],
    quiz: [{ q: "Qual princípio é violado por 1.e4 e5 2.Qh5?", o: ["Controlar o centro", "Não sair cedo com a dama", "Rocar", "Desenvolver bispos"], a: 1, w: "A dama sai cedo e pode ser perseguida." }] },
  { id: "7-2", level: 7, title: "Aberturas clássicas", text: [
      "1.e4 leva a jogos abertos (Italiana, Ruy López, Siciliana, Francesa, Caro-Kann). 1.d4 leva a jogos posicionais (Gambito da Dama, Nimzo-Índia, Indiana do Rei).",
      "Explore a Biblioteca de Aberturas para ver ideias, variantes, armadilhas e treinar de memória.",
    ], demos: [{ after: "e4 e5 Nf3 Nc6 Bc4", caption: "Abertura Italiana.", arrows: [["c4", "f7"]] }],
    exercises: [{ kind: "move", after: "e4 e5 Nf3 Nc6", prompt: "Jogue a Abertura Italiana: Bc4.", solutions: ["f1c4"], hint: "O bispo vai para c4." }],
    quiz: [{ q: "1.e4 e5 2.Nf3 Nc6 3.Bb5 é…", o: ["Italiana", "Ruy López", "Escocesa", "Siciliana"], a: 1, w: "A Ruy López (Espanhola)." }] },
  { id: "7-3", level: 7, title: "Repertórios", text: [
      "Um repertório é o conjunto de aberturas que você domina com as Brancas e com as Pretas. Comece pequeno: uma resposta a 1.e4, uma a 1.d4, uma abertura com brancas.",
      "Monte seu repertório na página de Aberturas e treine até repetir os lances sem pensar.",
    ], demos: [{ after: "d4 d5 c4", caption: "Exemplo: Gambito da Dama com as brancas.", arrows: [["c2", "c4"]] }],
    exercises: [],
    quiz: [{ q: "Qual deve ser o tamanho de um repertório inicial?", o: ["Enorme", "Pequeno e bem compreendido", "Nenhum", "Cem aberturas"], a: 1, w: "Poucas linhas, mas compreendidas." }] },
  { id: "7-4", level: 7, title: "Armadilhas", text: [
      "Armadilhas são erros tentadores que levam a perda de material ou mate. Conhecê-las dá vantagem prática contra adversários que não conhecem a teoria.",
      "A mais famosa para iniciantes: o Mate de Légal. Se você puder capturar a dama com um cavalo dando xeque-mate com peças menores, vale a pena!",
    ], demos: [{ after: "e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1", caption: "Bxf7+ Ke7 Nd5# — Mate de Légal.", arrows: [["c4", "f7"]] }],
    exercises: [{ kind: "move", after: "e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1", prompt: "As pretas tomaram a dama. Dê o golpe de mestre!", solutions: ["c4f7"], hint: "Bxf7+ e depois Nd5#." }],
    quiz: [{ q: "No Mate de Légal, as brancas sacrificam…", o: ["O bispo", "A dama", "A torre", "Nada"], a: 1, w: "A dama é entregue para forçar o mate." }] },
  { id: "7-5", level: 7, title: "Respostas aos principais sistemas", text: [
      "Contra 1.e4 as Pretas têm: 1...e5 (clássico), 1...c5 (Siciliana, luta), 1...e6 (Francesa), 1...c6 (Caro-Kann). Contra 1.d4: 1...d5 ou 1...Nf6.",
      "Escolha um sistema que combine com o seu estilo: sólido, tático ou posicional.",
    ], demos: [{ after: "e4", caption: "Respostas: ...e5, ...c5, ...e6, ...c6.", arrows: [["e7", "e5"], ["c7", "c5"], ["e7", "e6"], ["c7", "c6"]] }],
    exercises: [{ kind: "move", after: "e4", prompt: "Você joga de Pretas. Responda 1.e4 com um lance de centro.", solutions: ["e7e5", "c7c5", "e7e6", "c7c6"], hint: "...e5, ...c5, ...e6 ou ...c6." }],
    quiz: [{ q: "1.e4 c5 é a…", o: ["Francesa", "Siciliana", "Caro-Kann", "Escandinava"], a: 1, w: "Defesa Siciliana." }] },

  // ---------------- NÍVEL 8 ----------------
  { id: "8-1", level: 8, title: "Rei e peão contra rei", text: [
      "O final de rei e peão é a base de todos os finais. O rei deve estar à frente do peão: se ele chegar à 6ª fileira (para as brancas) à frente do peão, o peão promove.",
      "O rei do lado mais forte precisa conquistar a casa de promoção ou a oposição.",
    ], demos: [{ fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1", caption: "Rei à frente do peão: vitória.", arrows: [["e6", "d6"]] }],
    exercises: [{ kind: "move", fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1", prompt: "Conduza o rei para ganhar (o peão ainda não deve avançar).", solutions: ["e6d6", "e6f6"], hint: "Rei ao lado, nunca empurre o peão antes da hora." }],
    quiz: [{ q: "Onde deve estar o rei do lado forte?", o: ["Atrás do peão", "À frente do peão", "Longe", "Na borda"], a: 1, w: "À frente do peão, controlando a casa de promoção." }] },
  { id: "8-2", level: 8, title: "Oposição", text: [
      "Oposição: os dois reis ficam na mesma coluna (ou linha) com uma casa entre eles; quem NÃO tem a vez de jogar tem a oposição e força o outro rei a ceder.",
      "Quem tem a oposição geralmente ganha ou empata o final de rei e peão.",
    ], demos: [{ fen: "8/8/8/4k3/8/4K3/4P3/8 w - - 0 1", caption: "Reis separados por uma casa.", marks: ["e3", "e5"] }],
    exercises: [{ kind: "move", fen: "8/8/8/4k3/8/8/4K3/8 w - - 0 1", prompt: "Conquiste a oposição: coloque seu rei frente a frente, com uma casa entre os reis, deixando as Pretas na vez.", solutions: ["e2e3"], hint: "Rei para e3: fica uma casa entre e3 e e5." }],
    quiz: [{ q: "Quem tem a oposição?", o: ["Quem acabou de jogar e deixou os reis frente a frente", "Quem joga a vez", "Quem tem mais peões", "Ninguém"], a: 0, w: "Quem não está com a vez." }] },
  { id: "8-3", level: 8, title: "Finais de torre", text: [
      "Finais de torre são os mais comuns. Regras de ouro: torres ativas, atrás dos peões passados; o rei mais próximo vence; 'torre atrás do peão'.",
      "A posição de Lucena é um final de torre e peão vencedor: o 'ponte' (Rd1+ e Rd4) protege o rei dos xeques laterais.",
    ], demos: [{ fen: "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1", caption: "Posição de Lucena: 1.Td1+ e a ponte.", arrows: [["c1", "d1"]] }],
    exercises: [{ kind: "move", fen: "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1", prompt: "Inicie o método da ponte.", solutions: ["c1d1"], hint: "Td1+ afasta o rei preto." }],
    quiz: [{ q: "Onde colocar a torre em relação ao peão passado?", o: ["Atrás do peão", "À frente do peão", "No lado", "Em qualquer lugar"], a: 0, w: "A torre atrás do peão passado é mais ativa." }] },
  { id: "8-4", level: 8, title: "Finais de peças menores", text: [
      "Bispos de cores opostas tendem ao empate mesmo com peões a menos; com bispos da mesma cor, o lado com peão passado costuma ganhar. Cavalos são melhores em posições fechadas; bispos em posições abertas.",
      "Rei + bispo ou rei + cavalo contra rei é empate: material insuficiente. Dois cavalos não forçam mate.",
    ], demos: [{ fen: "4k3/8/8/8/8/2B5/8/4K3 w - - 0 1", caption: "Só um bispo: material insuficiente.", marks: ["c3"] }],
    exercises: [],
    quiz: [{ q: "Rei + bispo contra rei é…", o: ["Vitória", "Empate", "Vitória das pretas", "Depende"], a: 1, w: "Material insuficiente: empate." }] },
  { id: "8-5", level: 8, title: "Técnicas de conversão", text: [
      "Converter uma vantagem em vitória exige técnica: troque peças (não peões) quando está à frente, ative o rei no final, crie um segundo ponto fraco e evite contrajogo.",
      "Domine também os mates básicos: rei+dama e rei+torre contra rei.",
    ], demos: [{ fen: "7k/5K2/8/8/8/8/8/6Q1 w - - 0 1", caption: "Mate com dama e rei.", arrows: [["g1", "g7"]] }],
    exercises: [{ kind: "move", fen: "7k/5K2/8/8/8/8/8/6Q1 w - - 0 1", prompt: "Dê xeque-mate.", solutions: ["g1g7", "g1h1", "g1g8"], hint: "Dama protegida pelo rei." }],
    quiz: [{ q: "Quando estiver à frente, o que trocar?", o: ["Peças", "Peões", "Nada", "O rei"], a: 0, w: "Troque peças; mantenha os peões." }] },

  // ---------------- NÍVEL 9 ----------------
  { id: "9-1", level: 9, title: "Cálculo de variantes", text: [
      "Calcular é imaginar sequências de lances. Método: liste os candidatos forçantes (xeques, capturas, ameaças), calcule cada linha até uma posição 'quieta' e avalie.",
      "Evite o 'pulo mental': siga cada lance do adversário, não só os que você deseja. Use árvore de variantes e confira a profundidade.",
    ], demos: [{ after: "e4 e5 Qh5 Nc6 Bc4 Nf6", caption: "Calcule: Qxf7# é possível?", arrows: [["h5", "f7"]] }],
    exercises: [{ kind: "puzzle", cat: "m2", count: 2, prompt: "Resolva 2 mates em 2 lances (gerados por Stockfish).", hint: "Comece pelos xeques." }],
    quiz: [{ q: "O que são candidatos forçantes?", o: ["Lances aleatórios", "Xeques, capturas e ameaças", "Só capturas", "Roques"], a: 1, w: "Lances que impõem respostas." }] },
  { id: "9-2", level: 9, title: "Avaliação de posições", text: [
      "Avalie: material, segurança do rei, atividade das peças, estrutura de peões, controle do centro e iniciativa. Compare os dois lados.",
      "O motor expressa a avaliação em centipeões: +1,00 é aproximadamente um peão de vantagem para as Brancas.",
    ], demos: [{ fen: START_FEN, caption: "A posição inicial vale cerca de +0,2 para as brancas.", marks: [] }],
    exercises: [{ kind: "puzzle", cat: "tac", count: 3, prompt: "Encontre o melhor lance em 3 posições táticas.", hint: "Procure ganho de material ou mate." }],
    quiz: [{ q: "+3,00 significa…", o: ["Brancas melhores por ~3 peões", "Pretas melhores", "Empate", "Mate em 3"], a: 0, w: "Vantagem equivalente a três peões para as brancas." }] },
  { id: "9-3", level: 9, title: "Estratégia avançada", text: [
      "Conceitos avançados: profilaxia (impedir o plano do adversário), troca de peças boas por ruins, sacrifício posicional (de qualidade), trocas de bispo bom por cavalo, e a criação de um segundo front.",
      "Pergunte sempre: 'qual é o plano do meu adversário?'.",
    ], demos: [{ fen: "r4rk1/pp3ppp/2p5/3p4/3P4/2P5/PP3PPP/R4RK1 w - - 0 1", caption: "Plano de minoria: b4–b5 para criar peão fraco em c6.", arrows: [["b2", "b4"]] }],
    exercises: [{ kind: "puzzle", cat: "def", count: 2, prompt: "Defenda posições difíceis: encontre o único lance que mantém a posição.", hint: "Procure o lance que evita a ameaça principal." }],
    quiz: [{ q: "O que é profilaxia?", o: ["Atacar o rei", "Impedir o plano do adversário", "Rocar", "Trocar damas"], a: 1, w: "Antecipar e evitar o jogo do oponente." }] },
  { id: "9-4", level: 9, title: "Preparação de partidas", text: [
      "Preparar-se é conhecer o adversário e as suas aberturas. Estude suas partidas, escolha linhas que o tirem do conforto e revise o seu repertório.",
      "Use o Treinador de Aberturas para memorizar linhas e a Análise para investigar novidades com o motor.",
    ], demos: [{ after: "d4 Nf6 c4 e6 Nc3 Bb4", caption: "Nimzo-Índia: conheça seus planos.", arrows: [["f8", "b4"]] }],
    exercises: [{ kind: "move", after: "d4 Nf6 c4 e6 Nc3 Bb4", prompt: "Jogue o sistema Rubinstein: e3.", solutions: ["e2e3", "d1c2"], hint: "e3 ou Qc2." }],
    quiz: [{ q: "A preparação inclui…", o: ["Conhecer aberturas do adversário", "Dormir pouco", "Mudar tudo", "Nada"], a: 0, w: "Estude as preferências do adversário." }] },
  { id: "9-5", level: 9, title: "Análise de erros", text: [
      "Depois de cada partida, analise sozinho primeiro, depois com o motor. Classifique erros: imprecisão (perde 0,5–1), erro (1–2), blunder (>2).",
      "Procure o padrão: foram erros táticos, de cálculo, de abertura ou de tempo? Treine o ponto fraco.",
    ], demos: [{ fen: START_FEN, caption: "Use a página Análise para importar PGN e ver o gráfico de avaliação.", marks: [] }],
    exercises: [{ kind: "puzzle", cat: "blunder", count: 3, prompt: "Classifique o lance jogado: bom, imprecisão, erro ou blunder.", hint: "Compare com o melhor lance do motor." }],
    quiz: [{ q: "O que fazer após perder uma partida?", o: ["Esquecer", "Analisar os erros com motor", "Jogar mais rápido", "Trocar de abertura"], a: 1, w: "Análise é o caminho mais rápido de evolução." }] },
];

export const GLOSSARY: { t: string; d: string }[] = [
  { t: "Abertura", d: "Fase inicial da partida, quando se desenvolvem as peças." },
  { t: "Afogamento", d: "Empate: quem joga não está em xeque, mas não tem lance legal." },
  { t: "Arcebispo", d: "Peça de variantes (bispo + cavalo), usada no xadrez Capablanca." },
  { t: "Armadilha", d: "Lance enganoso que faz o adversário perder material ou a partida." },
  { t: "Blitz", d: "Partidas rápidas, em geral de 3 a 5 minutos por jogador." },
  { t: "Bullet", d: "Partidas ultrarrápidas, 1 a 2 minutos por jogador." },
  { t: "Cravada", d: "Peça que não pode se mover sem expor outra mais valiosa (ou o rei)." },
  { t: "Centipeão", d: "Unidade de avaliação: 100 centipeões ≈ vantagem de um peão." },
  { t: "Coluna aberta", d: "Coluna sem peões; ideal para torres." },
  { t: "Combinação", d: "Sequência forçada de lances táticos que ganha vantagem." },
  { t: "Desenvolvimento", d: "Levar cavalos e bispos às casas ativas." },
  { t: "Desvio", d: "Forçar uma peça a abandonar uma tarefa defensiva." },
  { t: "Dobrar torres", d: "Colocar duas torres na mesma coluna ou fileira." },
  { t: "Ela", d: "A dama; peça mais forte (valor 9)." },
  { t: "En passant", d: "Captura especial 'de passagem' de um peão que avançou duas casas." },
  { t: "Espetada", d: "Ataque a uma peça valiosa que, ao sair, expõe outra atrás dela." },
  { t: "FEN", d: "Notação textual de uma posição de xadrez." },
  { t: "Fianchetto", d: "Desenvolver o bispo para b2/g2/b7/g7 após avançar o peão do cavalo." },
  { t: "Final", d: "Fase da partida com poucas peças." },
  { t: "Garfo", d: "Ataque simultâneo a duas ou mais peças." },
  { t: "Gambito", d: "Abertura em que se sacrifica material (geralmente um peão) por vantagem." },
  { t: "Iniciativa", d: "Capacidade de fazer ameaças e forçar respostas." },
  { t: "Isolado", d: "Peão sem peões amigos nas colunas vizinhas." },
  { t: "Meio-jogo", d: "Fase central da partida, entre a abertura e o final." },
  { t: "Mate do corredor", d: "Mate na última fileira com o rei preso atrás dos peões." },
  { t: "Mate do pastor", d: "Mate rápido em 4 lances com dama e bispo contra f7." },
  { t: "Oposição", d: "Reis frente a frente com uma casa entre eles." },
  { t: "Outpost", d: "Posto avançado: casa onde uma peça (geralmente cavalo) não pode ser expulsa por peões." },
  { t: "PGN", d: "Formato textual de partidas com lances e metadados." },
  { t: "Peão passado", d: "Peão sem peões adversários à frente nas colunas vizinhas." },
  { t: "Profilaxia", d: "Impedir o plano do adversário antes que ele aconteça." },
  { t: "Promoção", d: "Peão que alcança a última fileira vira outra peça." },
  { t: "Qualidade", d: "Diferença entre torre e peça menor." },
  { t: "Roque", d: "Movimento do rei e da torre que protege o rei." },
  { t: "Sacrifício", d: "Entregar material por vantagem posicional ou tática." },
  { t: "Tempo", d: "Unidade de desenvolvimento: um lance. 'Ganhar tempo' é forçar o adversário a gastar lances." },
  { t: "Troca", d: "Capturas mútuas de peças de valor semelhante." },
  { t: "Xeque", d: "Ataque ao rei." },
  { t: "Xeque-mate", d: "Xeque sem defesa: fim da partida." },
  { t: "Zugzwang", d: "Situação em que qualquer lance piora a posição de quem joga." },
  { t: "Zwischenzug", d: "Lance intermediário inesperado, no meio de uma sequência de capturas." },
];
