const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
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

function fakeDocument() {
  var doc = { activeElement: null, listeners: {} };

  function Element(tagName) {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.parentNode = null;
    this.id = "";
    this.textContent = "";
  }

  Element.prototype.appendChild = function (child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  };
  Element.prototype.remove = function () {
    if (!this.parentNode) return;
    this.parentNode.children = this.parentNode.children.filter(function (child) { return child !== this; }, this);
    this.parentNode = null;
  };
  Element.prototype.setAttribute = function (name, value) {
    this.attributes[name] = String(value);
  };
  Element.prototype.getAttribute = function (name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
  };
  Element.prototype.addEventListener = function (name, listener) {
    this.listeners[name] = listener;
  };
  Element.prototype.click = function () {
    if (this.listeners.click) this.listeners.click({ preventDefault: function () {} });
  };
  Element.prototype.focus = function () {
    doc.activeElement = this;
  };

  function findById(node, id) {
    if (node.id === id) return node;
    for (var index = 0; index < node.children.length; index += 1) {
      var found = findById(node.children[index], id);
      if (found) return found;
    }
    return null;
  }

  doc.createElement = function (tagName) { return new Element(tagName); };
  doc.body = doc.createElement("body");
  doc.main = doc.createElement("main");
  doc.body.appendChild(doc.main);
  doc.getElementById = function (id) { return findById(doc.body, id); };
  doc.querySelector = function (selector) { return selector === "main" ? doc.main : null; };
  doc.addEventListener = function (name, listener) { doc.listeners[name] = listener; };
  return doc;
}

function containsText(node, text) {
  if (node.textContent === text) return true;
  return node.children.some(function (child) { return containsText(child, text); });
}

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

test("le stockage illisible ou refusé n'efface pas la mémoire de repli", function () {
  var saved = cart.writeCart({
    setItem: function () { throw new Error("refus"); }
  }, cart.addItem(cart.emptyCart(), FIL));
  assert.equal(saved, true);
  var broken = cart.readCart({
    getItem: function () { throw new Error("refus"); }
  });
  assert.equal(broken.storageNote, true);
  assert.equal(broken.cart.lines.length, 0);
  var memory = { value: "" };
  var storage = {
    getItem: function () { return memory.value; },
    setItem: function (key, value) { memory.value = value; }
  };
  assert.equal(cart.writeCart(storage, cart.addItem(cart.emptyCart(), FIL)), false);
  assert.equal(cart.readCart(storage).cart.lines[0].variantId, FIL.variantId);
  assert.equal(storage.getItem("danelyz.cart").indexOf("danelyz.cart"), -1);
});

test("sans stockage, le bandeau prévient et garde le focus sur plus", function () {
  var doc = fakeDocument();
  var buy = doc.createElement("button");
  buy.id = "buy";
  buy.setAttribute("data-handle", FIL.handle);
  buy.setAttribute("data-variant-id", FIL.variantId);
  buy.setAttribute("data-title", FIL.title);
  buy.setAttribute("data-amount", FIL.amount);
  buy.setAttribute("data-currency", FIL.currencyCode);
  doc.main.appendChild(buy);

  cart.mount(doc, null, {}, function () {}, function () {});
  buy.click();

  assert.equal(containsText(doc.getElementById("cart-bar"), "Le panier sera vide en changeant de page."), true);
  var plus = doc.getElementById("cart-plus-0");
  plus.click();
  assert.equal(doc.activeElement, doc.getElementById("cart-plus-0"));
});

test("le modèle du bandeau cache un panier vide et désactive plus à 99", function () {
  assert.equal(cart.barModel(cart.emptyCart(), { open: false, paying: false, alert: "", storageNote: false }).hidden, true);
  var full = cart.addItem(cart.emptyCart(), Object.assign({}, FIL, { quantity: 99 }));
  var model = cart.barModel(full, { open: true, paying: true, alert: "", storageNote: true });
  assert.equal(model.hidden, false);
  assert.equal(model.summary, "99 articles · 792,00 €");
  assert.equal(model.summaryLabel, "Fermer le panier");
  assert.equal(model.payLabel, "Connexion…");
  assert.equal(model.payBusy, true);
  assert.equal(model.lines[0].plusDisabled, true);
  assert.equal(model.storageNote, "Le panier sera vide en changeant de page.");
  assert.equal(cart.barModel(full, { open: false, paying: false, alert: "", storageNote: false }).summaryLabel, "Voir le panier");
});

test("le résultat du paiement ne vide pas le panier et ne garde pas l'adresse", function () {
  var stored = cart.addItem(cart.emptyCart(), FIL);
  var opened = cart.paymentFollowUp(stored, { status: "open", url: "https://checkout.shopify.com/pay" });
  assert.equal(opened.cart, stored);
  assert.equal(opened.assignUrl, "https://checkout.shopify.com/pay");
  assert.equal(opened.alert, "");
  var refused = cart.paymentFollowUp(stored, { status: "unavailable" });
  assert.equal(refused.assignUrl, "");
  assert.equal(refused.alert, "Le paiement ne s'ouvre pas pour le moment.");
  var missing = cart.paymentFollowUp(stored, { status: "unavailable-item" });
  assert.equal(missing.alert, "Un article n'est plus disponible.");
  assert.equal(cart.paymentFollowUp(stored, { status: "busy" }).alert, "");
  assert.equal(JSON.stringify(opened.cart).indexOf("checkout.shopify.com"), -1);
});

test("chaque page charge le bandeau et la fiche propose l'ajout", function () {
  ["index.html", "couture.html", "broderie.html", "patronage.html", "maison.html", "produit.html", "formation.html", "viking.html", "broderie-facon.html", "apropos.html"].forEach(function (page) {
    var html = fs.readFileSync(page, "utf8");
    assert.equal(html.indexOf('src="js/shopify-config.js"') > -1, true, page);
    assert.equal(html.indexOf('src="js/shopify-catalog.js"') > -1, true, page);
    assert.equal(html.indexOf('src="js/cart.js"') > -1, true, page);
    assert.equal(html.indexOf("DanelyzCart.mount") > -1, true, page);
  });
  var produit = fs.readFileSync("produit.html", "utf8");
  assert.equal(produit.indexOf("Ajouter au panier") > -1, true);
  assert.equal(produit.indexOf(">Commander<") > -1, false);
  var css = fs.readFileSync("css/site.css", "utf8");
  assert.equal(css.indexOf("#cart-bar") > -1, true);
  assert.equal(css.indexOf("min-height:44px") > -1, true);
});
