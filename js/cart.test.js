const test = require("node:test");
const assert = require("node:assert/strict");
const cart = require("./cart");

var ELNA = {
  handle: "elna-experience-530",
  variantId: "gid://shopify/ProductVariant/4",
  title: "Elna eXperience 530",
  amount: "895.00",
  currencyCode: "EUR",
  quantity: 1
};
var FIL = {
  handle: "fil-broder-1000",
  variantId: "gid://shopify/ProductVariant/8",
  title: "Fil à broder",
  amount: "8.00",
  currencyCode: "EUR",
  quantity: 1
};

test("le même variant augmente, un autre s'ajoute à la fin", function () {
  var first = cart.addItem(cart.emptyCart(), ELNA);
  var second = cart.addItem(first, ELNA);
  var third = cart.addItem(second, FIL);
  assert.equal(second.lines.length, 1);
  assert.equal(second.lines[0].quantity, 2);
  assert.equal(first.lines[0].quantity, 1);
  assert.deepEqual(third.lines.map(function (line) { return line.variantId; }), [
    "gid://shopify/ProductVariant/4",
    "gid://shopify/ProductVariant/8"
  ]);
});

test("la quantité ne dépasse pas 99 et moins à 1 retire la ligne", function () {
  var full = cart.addItem(cart.emptyCart(), Object.assign({}, FIL, { quantity: 99 }));
  var held = cart.addItem(full, FIL);
  assert.equal(held.lines[0].quantity, 99);
  var dropped = cart.setQuantity(held, FIL.variantId, 0);
  assert.equal(dropped.lines.length, 0);
  assert.equal(held.lines.length, 1);
});

test("le total et le libellé comptent les pièces", function () {
  var stored = cart.addItem(cart.addItem(cart.emptyCart(), Object.assign({}, FIL, { quantity: 2 })), {
    handle: "ciseaux-de-coupe-18-cm",
    variantId: "gid://shopify/ProductVariant/9",
    title: "Ciseaux",
    amount: "15.90",
    currencyCode: "EUR",
    quantity: 1
  });
  assert.equal(cart.cartCents(stored), 3190);
  assert.equal(cart.cartSummary(stored), "3 articles · 31,90 €");
  assert.equal(cart.cartSummary(cart.addItem(cart.emptyCart(), FIL)), "1 article · 8,00 €");
});

test("une version inconnue ou un JSON illisible donne un panier vide", function () {
  assert.deepEqual(cart.parseCart("{"), cart.emptyCart());
  assert.deepEqual(cart.parseCart(JSON.stringify({ v: 2, lines: [FIL] })), cart.emptyCart());
});

test("une ligne incomplète est écartée et une autre devise est ignorée", function () {
  var raw = JSON.stringify({
    v: 1,
    lines: [FIL, { handle: "x", title: "sans variant", amount: "1.00", currencyCode: "EUR", quantity: 1 }]
  });
  assert.equal(cart.parseCart(raw).lines.length, 1);
  var usd = cart.addItem(cart.parseCart(raw), Object.assign({}, ELNA, { currencyCode: "USD" }));
  assert.equal(usd.lines.length, 1);
  assert.equal(usd.lines[0].currencyCode, "EUR");
});
