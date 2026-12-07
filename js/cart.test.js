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
    var self = this;
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.parentNode = null;
    this.id = "";
    this.textContent = "";
    this.className = "";
    this.disabled = false;
    this.classList = {
      add: function (name) {
        var parts = self.className ? self.className.split(/\s+/) : [];
        if (parts.indexOf(name) === -1) parts.push(name);
        self.className = parts.join(" ").trim();
      },
      remove: function (name) {
        var parts = self.className ? self.className.split(/\s+/) : [];
        self.className = parts.filter(function (part) { return part && part !== name; }).join(" ");
      }
    };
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
    var event = { target: this, preventDefault: function () {} };
    if (this.listeners.click) this.listeners.click(event);
    if (doc.listeners.click) doc.listeners.click(event);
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

function attachCartIcon(doc) {
  var link = doc.createElement("a");
  link.id = "cart-link";
  link.setAttribute("aria-label", "Panier vide");
  var count = doc.createElement("span");
  count.id = "cart-count";
  count.hidden = true;
  link.appendChild(count);
  doc.body.appendChild(link);
  return { link: link, count: count };
}

function attachBuy(doc) {
  var buy = doc.createElement("button");
  buy.id = "buy";
  buy.setAttribute("data-handle", FIL.handle);
  buy.setAttribute("data-variant-id", FIL.variantId);
  buy.setAttribute("data-title", FIL.title);
  buy.setAttribute("data-amount", FIL.amount);
  buy.setAttribute("data-currency", FIL.currencyCode);
  doc.main.appendChild(buy);
  return buy;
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

test("sans stockage, la page panier prévient et garde le focus sur plus", function () {
  var doc = fakeDocument();
  var page = doc.createElement("div");
  page.id = "cart-page";
  doc.main.appendChild(page);
  attachCartIcon(doc);
  var buy = attachBuy(doc);

  cart.mount(doc, null, {}, function () {}, function () {});
  buy.click();

  assert.equal(doc.getElementById("cart-bar"), null);
  assert.equal(containsText(page, "Le panier sera vide en changeant de page."), true);
  var plus = doc.getElementById("cart-plus-0");
  plus.click();
  assert.equal(doc.activeElement, doc.getElementById("cart-plus-0"));
});

test("pageModel décrit un panier vide ou plein", function () {
  assert.equal(cart.pageModel(cart.emptyCart(), { paying: false, alert: "", storageNote: false }).empty, true);
  var one = cart.addItem(cart.emptyCart(), FIL);
  var model = cart.pageModel(one, { paying: true, alert: "", storageNote: true });
  assert.equal(model.empty, false);
  assert.equal(model.total, "8,00 €");
  assert.equal(model.payLabel, "Connexion…");
  assert.equal(model.payBusy, true);
  assert.equal(model.lines[0].title, FIL.title);
  assert.equal(model.lines[0].plusDisabled, false);
  assert.equal(model.storageNote, "Le panier sera vide en changeant de page.");
});

test("pageModel désactive plus à 99", function () {
  var full = cart.addItem(cart.emptyCart(), Object.assign({}, FIL, { quantity: 99 }));
  var model = cart.pageModel(full, { paying: false, alert: "", storageNote: false });
  assert.equal(model.empty, false);
  assert.equal(model.lines[0].plusDisabled, true);
  assert.equal(model.total, "792,00 €");
  assert.equal(model.payLabel, "Payer");
});

test("addItem respecte maxQty", function () {
  var once = cart.addItem(cart.emptyCart(), Object.assign({}, FIL, { maxQty: 3 }));
  var twice = cart.addItem(once, Object.assign({}, FIL, { maxQty: 3 }));
  var thrice = cart.addItem(twice, Object.assign({}, FIL, { maxQty: 3 }));
  var four = cart.addItem(thrice, Object.assign({}, FIL, { maxQty: 3 }));
  assert.equal(thrice.lines[0].quantity, 3);
  assert.equal(four.lines[0].quantity, 3);
  assert.equal(once.lines[0].maxQty, 3);
});

test("pageModel plusDisabled selon maxQty persisté sur la ligne", function () {
  var one = cart.addItem(cart.emptyCart(), Object.assign({}, FIL, { quantity: 3, maxQty: 3 }));
  var model = cart.pageModel(one, { paying: false, alert: "", storageNote: false });
  assert.equal(model.lines[0].plusDisabled, true);
});

test("parseCart conserve maxQty", function () {
  var raw = JSON.stringify({
    v: 1,
    lines: [Object.assign({}, FIL, { quantity: 2, maxQty: 3 })]
  });
  var parsed = cart.parseCart(raw);
  assert.equal(parsed.lines[0].maxQty, 3);
});

test("addItem sans maxQty garde le plafond 99", function () {
  var full = cart.addItem(cart.emptyCart(), Object.assign({}, FIL, { quantity: 99 }));
  var held = cart.addItem(full, FIL);
  assert.equal(held.lines[0].quantity, 99);
});

test("setQuantity plafonne à maxQty", function () {
  var one = cart.addItem(cart.emptyCart(), FIL);
  var bumped = cart.setQuantity(one, FIL.variantId, 10, 3);
  assert.equal(bumped.lines[0].quantity, 3);
});

test("setQuantity with maxQty 0 removes the line", function () {
  var one = cart.addItem(cart.emptyCart(), FIL);
  var cleared = cart.setQuantity(one, FIL.variantId, 1, 0);
  assert.equal(cleared.lines.length, 0);
});

test("pageModel plusDisabled selon maxByVariantId", function () {
  var one = cart.addItem(cart.emptyCart(), Object.assign({}, FIL, { quantity: 3 }));
  var caps = {};
  caps[FIL.variantId] = 3;
  var model = cart.pageModel(one, {
    paying: false,
    alert: "",
    storageNote: false,
    maxByVariantId: caps
  });
  assert.equal(model.lines[0].plusDisabled, true);
});

test("clampCartToMax ramène et signale adjusted", function () {
  var fat = cart.addItem(cart.emptyCart(), Object.assign({}, FIL, { quantity: 11 }));
  var caps = {};
  caps[FIL.variantId] = 3;
  var out = cart.clampCartToMax(fat, caps);
  assert.equal(out.adjusted, true);
  assert.equal(out.cart.lines[0].quantity, 3);
  var same = cart.clampCartToMax(out.cart, caps);
  assert.equal(same.adjusted, false);
});

test("clampCartToMax retire si max 0", function () {
  var one = cart.addItem(cart.emptyCart(), FIL);
  var caps = {};
  caps[FIL.variantId] = 0;
  var out = cart.clampCartToMax(one, caps);
  assert.equal(out.cart.lines.length, 0);
  assert.equal(out.adjusted, true);
});

test("mount met à jour le compteur sans créer de bandeau", function () {
  var doc = fakeDocument();
  var icon = attachCartIcon(doc);
  var buy = attachBuy(doc);
  buy.textContent = "Ajouter au panier";
  var memory = { value: null };
  var storage = {
    getItem: function () { return memory.value; },
    setItem: function (key, value) { memory.value = value; }
  };
  cart.mount(doc, storage, {}, function () {}, function () {});
  assert.equal(doc.getElementById("cart-bar"), null);
  assert.equal(icon.count.hidden, true);
  buy.click();
  assert.equal(doc.getElementById("cart-bar"), null);
  assert.equal(icon.count.hidden, false);
  assert.equal(icon.count.textContent, "1");
  assert.equal(icon.link.getAttribute("aria-label"), "Panier, 1 article");
  assert.equal(buy.className.indexOf("is-added") !== -1, true);
  assert.equal(buy.textContent, "Ajouté");
});

test("mount sur la page panier affiche les lignes et Payer", function () {
  var doc = fakeDocument();
  var page = doc.createElement("div");
  page.id = "cart-page";
  doc.main.appendChild(page);
  attachCartIcon(doc);
  var memory = { value: JSON.stringify(cart.addItem(cart.emptyCart(), FIL)) };
  var storage = {
    getItem: function () { return memory.value; },
    setItem: function (key, value) { memory.value = value; }
  };
  cart.mount(doc, storage, {}, function () {}, function () {});
  assert.equal(containsText(page, FIL.title), true);
  assert.equal(!!doc.getElementById("cart-pay"), true);
  assert.equal(doc.getElementById("cart-bar"), null);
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

test("clic data-add-cart ajoute au panier et met à jour le badge", function () {
  var doc = fakeDocument();
  attachCartIcon(doc);
  var card = doc.createElement("article");
  var add = doc.createElement("button");
  add.setAttribute("data-add-cart", "");
  add.setAttribute("data-handle", FIL.handle);
  add.setAttribute("data-variant-id", FIL.variantId);
  add.setAttribute("data-title", FIL.title);
  add.setAttribute("data-amount", FIL.amount);
  add.setAttribute("data-currency", FIL.currencyCode);
  card.appendChild(add);
  doc.main.appendChild(card);
  var memory = { value: null };
  var storage = {
    getItem: function () { return memory.value; },
    setItem: function (key, value) { memory.value = value; }
  };
  cart.mount(doc, storage, {}, function () {}, function () {});
  add.click();
  var count = doc.getElementById("cart-count");
  assert.equal(count.hidden, false);
  assert.equal(count.textContent, "1");
  assert.equal(doc.getElementById("cart-bar"), null);
  assert.equal(add.className.indexOf("is-added") !== -1, true);
});

test("data-add-cart disabled n'ajoute pas", function () {
  var doc = fakeDocument();
  attachCartIcon(doc);
  var add = doc.createElement("button");
  add.setAttribute("data-add-cart", "");
  add.disabled = true;
  add.setAttribute("data-variant-id", FIL.variantId);
  add.setAttribute("data-handle", FIL.handle);
  add.setAttribute("data-title", FIL.title);
  add.setAttribute("data-amount", FIL.amount);
  add.setAttribute("data-currency", FIL.currencyCode);
  doc.main.appendChild(add);
  var memory = { value: null };
  var storage = {
    getItem: function () { return memory.value; },
    setItem: function (key, value) { memory.value = value; }
  };
  cart.mount(doc, storage, {}, function () {}, function () {});
  add.click();
  assert.equal(doc.getElementById("cart-count").hidden, true);
});

test("ajout au plafond annonce Stock insuffisant", function () {
  var doc = fakeDocument();
  attachCartIcon(doc);
  var add = doc.createElement("button");
  add.setAttribute("data-add-cart", "");
  add.setAttribute("data-handle", FIL.handle);
  add.setAttribute("data-variant-id", FIL.variantId);
  add.setAttribute("data-title", FIL.title);
  add.setAttribute("data-amount", FIL.amount);
  add.setAttribute("data-currency", FIL.currencyCode);
  add.setAttribute("data-max-qty", "1");
  doc.main.appendChild(add);
  var live = doc.createElement("div");
  live.id = "cart-live";
  doc.main.appendChild(live);
  var memory = { value: null };
  var storage = {
    getItem: function () { return memory.value; },
    setItem: function (k, v) { memory.value = v; }
  };
  cart.mount(doc, storage, {}, function () {}, function () {});
  add.click();
  add.click();
  assert.equal(JSON.parse(memory.value).lines[0].quantity, 1);
  assert.equal(live.textContent, "Stock insuffisant.");
});

test("mount panier clamp via limitsForCartLines", function () {
  var doc = fakeDocument();
  var page = doc.createElement("div");
  page.id = "cart-page";
  doc.main.appendChild(page);
  attachCartIcon(doc);
  var fat = cart.addItem(cart.emptyCart(), Object.assign({}, FIL, { quantity: 11 }));
  var memory = { value: JSON.stringify(fat) };
  var storage = {
    getItem: function () { return memory.value; },
    setItem: function (k, v) { memory.value = v; }
  };
  var caps = {};
  caps[FIL.variantId] = 3;
  var prevShopify = globalThis.DanelyzShopify;
  globalThis.DanelyzShopify = {
    limitsForCartLines: function () {
      return Promise.resolve(caps);
    }
  };
  cart.mount(doc, storage, { myshopifyDomain: "x.myshopify.com", storefrontToken: "t" }, function () {}, function () {});
  return Promise.resolve().then(function () {
    return Promise.resolve();
  }).then(function () {
    assert.equal(JSON.parse(memory.value).lines[0].quantity, 3);
    assert.equal(containsText(page, "Quantité ajustée au stock."), true);
    globalThis.DanelyzShopify = prevShopify;
  });
});

test("chaque page a l'icône panier et charge le montage", function () {
  var pages = ["index.html", "couture.html", "broderie.html", "patronage.html", "maison.html", "produit.html", "formation.html", "viking.html", "broderie-facon.html", "apropos.html", "panier.html"];
  pages.forEach(function (page) {
    var html = fs.readFileSync(page, "utf8");
    assert.equal(html.indexOf('id="cart-link"') > -1, true, page);
    assert.equal(html.indexOf('id="cart-count"') > -1, true, page);
    assert.equal(html.indexOf("DanelyzCart.mount") > -1, true, page);
    assert.equal(html.indexOf('class="account-link"') > -1, true, page);
    assert.equal(html.indexOf('aria-label="Connexion"') > -1, true, page);
    assert.equal(html.indexOf(">Connexion<") === -1, true, page);
  });
  var panier = fs.readFileSync("panier.html", "utf8");
  assert.equal(panier.indexOf('id="cart-page"') > -1, true);
  var css = fs.readFileSync("css/site.css", "utf8");
  assert.equal(css.indexOf(".cart-link") > -1, true);
  assert.equal(css.indexOf(".account-link") > -1, true);
  assert.equal(/#cart-bar\{[^}]*position:\s*fixed/.test(css), false);
});
