import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  APP_THEMES,
  BOARD_THEMES,
  PIECE_FINISHES,
  PIECE_SETS,
  contrastText,
  isCustomPieceSet,
  isHexColor,
  isProductTheme,
  pieceSrc,
  resolveAppTheme,
  resolveBoardTheme,
  resolvePieceSet,
  type CustomPieceSet,
  type ProductTheme,
} from "../src/lib/themes";

assert.equal(APP_THEMES.length, 6, "the complete product theme catalogue stays available");
assert.ok(BOARD_THEMES.length >= 12, "the original board palette is preserved");
assert.ok(PIECE_SETS.some((set) => set.id === "cburnett"), "the original Staunton set remains available");
assert.ok(PIECE_SETS.some((set) => set.id === "alpha"));
assert.ok(PIECE_SETS.some((set) => set.id === "papercut"));
assert.equal(new Set(PIECE_SETS.map((set) => set.id)).size, PIECE_SETS.length, "piece set ids are unique");

for (const set of PIECE_SETS) {
  if (!set.dir) continue;
  for (const side of ["w", "b"] as const) {
    for (const piece of ["k", "q", "r", "b", "n", "p"]) {
      const src = pieceSrc(set, side, piece);
      assert.ok(existsSync(resolve(process.cwd(), "public", src.slice(1))), `${set.id} is missing ${src}`);
    }
  }
}

const customSet: CustomPieceSet = {
  id: "custom-piece-test",
  name: "Teste de acabamento",
  baseSetId: "alpha",
  whiteFinish: "ice",
  blackFinish: "jade",
  material: "crystal",
};
assert.ok(isCustomPieceSet(customSet));
const renderedSet = resolvePieceSet(customSet.id, [customSet]);
assert.equal(renderedSet.dir, "alpha");
assert.equal(renderedSet.mat, "crystal");
assert.ok(renderedSet.filterW?.includes("hue-rotate"));
assert.ok(renderedSet.filterB?.includes("hue-rotate"));
const customKing = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M1 1 L9 9"/></svg>').toString("base64")}`;
const artworkSet: CustomPieceSet = { ...customSet, customSvg: { wK: customKing } };
assert.ok(isCustomPieceSet(artworkSet), "custom artwork is validated as a bounded data URI");
assert.equal(pieceSrc(resolvePieceSet(artworkSet.id, [artworkSet]), "w", "k"), customKing, "custom artwork overrides only its matching piece");
assert.match(pieceSrc(renderedSet, "b", "q"), /\/pieces\/alpha\/bQ\.svg$/, "unmodified pieces still resolve to the selected base set");
assert.ok(!isCustomPieceSet({ ...artworkSet, customSvg: { script: customKing } }), "unknown piece asset keys are rejected");
assert.equal(resolvePieceSet("custom-piece-missing").id, "cburnett", "unknown sets safely fall back");

const customTheme: ProductTheme = {
  ...APP_THEMES[0],
  id: "custom-test",
  name: "Tema de teste",
  board: { id: "custom-board-test", name: "Tabuleiro de teste", light: "#eeeeee", dark: "#557755", frame: "#222222", coord: "#444444" },
};
assert.ok(isProductTheme(customTheme));
assert.equal(resolveAppTheme(customTheme.id, [customTheme]).name, customTheme.name);
assert.equal(resolveBoardTheme(customTheme.board.id, [customTheme]).dark, customTheme.board.dark);
assert.ok(isHexColor(customTheme.colors.accent));
assert.equal(contrastText("#ffffff"), "#111318");
assert.equal(contrastText("#101010"), "#ffffff");
assert.ok(PIECE_FINISHES.some((finish) => finish.id === customSet.whiteFinish));

console.log(`APARÊNCIA OK · ${APP_THEMES.length} temas completos · ${BOARD_THEMES.length} tabuleiros · ${PIECE_SETS.length} conjuntos de peças · arquivos SVG e coleções validados`);
