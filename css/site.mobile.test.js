// Contrats CSS pour le menu mobile, la fiche et le panier.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const css = fs.readFileSync(path.join(__dirname, "site.css"), "utf8");

function block(re) {
  var match = re.exec(css);
  assert.ok(match, "bloc introuvable : " + re);
  return match[0];
}

test("le menu mobile défile quand le corps de page est bloqué", function () {
  var menu = block(/@media \(max-width:1040px\)\{[\s\S]*?\.menu\{[^}]+\}/);
  assert.match(menu, /overflow-y:\s*auto/);
  assert.match(menu, /max-height:\s*calc\(100dvh\s*-\s*78px\)|bottom:\s*0/);
});

test("le bloc d'achat de la fiche n'est pas collé à l'écran", function () {
  assert.equal(/\.fiche-actions\{[^}]*position:\s*sticky/.test(css), false);
  assert.equal(/body:has\(#cart-bar:not\(\[hidden\]\)\)\s*\.fiche-actions/.test(css), false);
});

test("le panier page a une icône et une grille, sans bandeau fixe", function () {
  assert.equal(/#cart-bar\{[^}]*position:\s*fixed/.test(css), false);
  assert.match(css, /\.cart-link(?:,\.account-link)?\{/);
  assert.match(css, /\.account-link/);
  assert.match(css, /\.nav-end\{/);
  assert.match(css, /#cart-page/);
  assert.match(css, /#cart-page\s+\.cart-line\{[^}]*display:\s*grid/);
});

test("fiche-buy confirme l'ajout avec is-added", function () {
  assert.match(css, /\.fiche-buy\.is-added\{/);
});

test("pcard-add a une cible tactile d'au moins 44px", function () {
  var css = fs.readFileSync(path.join(__dirname, "site.css"), "utf8");
  assert.match(css, /\.pcard-add\{[^}]*min-height:\s*44px/);
  assert.match(css, /\.pcard-add\{[^}]*min-width:\s*44px/);
  assert.match(css, /\.pcard\{[^}]*position:\s*relative/);
});
