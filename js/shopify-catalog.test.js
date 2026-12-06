const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const shop = require("./shopify-catalog");

test("formatPrice rend les euros en français avec un espace normal", function () {
  assert.equal(shop.formatPrice("24.9", "EUR"), "24,90 €");
  assert.equal(shop.formatPrice(4.05, "EUR"), "4,05 €");
});

test("isValidHandle accepte le tiret et refuse le reste", function () {
  assert.equal(shop.isValidHandle("elna-experience-530"), true);
  assert.equal(shop.isValidHandle("Elna"), false);
  assert.equal(shop.isValidHandle("../admin"), false);
  assert.equal(shop.isValidHandle(""), false);
  assert.equal(shop.isValidHandle("a-"), false);
});

test("productPageUrl reste sur le domaine public", function () {
  assert.equal(
    shop.productPageUrl("boutique.myshopify.com", "kit-coupe-dor"),
    "https://boutique.myshopify.com/products/kit-coupe-dor"
  );
  assert.throws(function () {
    shop.productPageUrl("boutique.myshopify.com", "../admin");
  });
});

test("isAllowedCheckoutUrl n'accepte que les hôtes prévus en https", function () {
  assert.equal(
    shop.isAllowedCheckoutUrl(
      "https://boutique.myshopify.com/cart/c/abc",
      "boutique.myshopify.com",
      "danelyz.com"
    ),
    true
  );
  assert.equal(
    shop.isAllowedCheckoutUrl(
      "https://danelyz.com/checkouts/cn/abc",
      "boutique.myshopify.com",
      "danelyz.com"
    ),
    true
  );
  assert.equal(
    shop.isAllowedCheckoutUrl(
      "https://checkout.shopify.com/pay",
      "boutique.myshopify.com",
      "danelyz.com"
    ),
    true
  );
  assert.equal(
    shop.isAllowedCheckoutUrl(
      "http://boutique.myshopify.com/cart/c/abc",
      "boutique.myshopify.com",
      "danelyz.com"
    ),
    false
  );
  assert.equal(
    shop.isAllowedCheckoutUrl(
      "https://evil.example/cart",
      "boutique.myshopify.com",
      "danelyz.com"
    ),
    false
  );
  assert.equal(shop.isAllowedCheckoutUrl("pas une url", "boutique.myshopify.com", "danelyz.com"), false);
});

test("pickVariant prend le premier variant en vente", function () {
  var variants = [
    { id: "gid://shopify/ProductVariant/1", availableForSale: false, price: { amount: "10.00", currencyCode: "EUR" } },
    { id: "gid://shopify/ProductVariant/2", availableForSale: true, quantityAvailable: 99, price: { amount: "12.00", currencyCode: "EUR" } },
    { id: "gid://shopify/ProductVariant/3", availableForSale: true, quantityAvailable: 99, price: { amount: "9.00", currencyCode: "EUR" } }
  ];
  assert.equal(shop.pickVariant(variants).id, "gid://shopify/ProductVariant/2");
  assert.equal(shop.pickVariant([{ id: "x", availableForSale: false, price: { amount: "1", currencyCode: "EUR" } }]), null);
  assert.equal(shop.pickVariant(null), null);
});

test("withRetries s'arrête au troisième échec", async function () {
  var calls = 0;
  await assert.rejects(function () {
    return shop.withRetries(function () {
      calls += 1;
      return Promise.reject(new Error("reseau"));
    }, 3, 0);
  }, /reseau/);
  assert.equal(calls, 3);
});

test("withRetries rend le premier succès", async function () {
  var calls = 0;
  var value = await shop.withRetries(function () {
    calls += 1;
    if (calls < 2) return Promise.reject(new Error("reseau"));
    return Promise.resolve("ok");
  }, 3, 0);
  assert.equal(value, "ok");
  assert.equal(calls, 2);
});

test("normalizeProduct aplatit les variants et ignore une image absente", function () {
  var product = shop.normalizeProduct({
    handle: "fil-isacor-1000",
    title: "Fil Isacor",
    description: "1000 m",
    featuredImage: null,
    variants: {
      edges: [
        { node: { id: "gid://shopify/ProductVariant/9", availableForSale: true, quantityAvailable: 99, price: { amount: "5.40", currencyCode: "EUR" } } }
      ]
    }
  });
  assert.equal(product.handle, "fil-isacor-1000");
  assert.equal(product.description, "1000 m");
  assert.equal(product.imageUrl, undefined);
  assert.equal(product.variants[0].id, "gid://shopify/ProductVariant/9");
});

test("storefront poste sur la version 2026-10 et refuse une réponse sans data", async function () {
  var seen = {};
  var fetchImpl = function (url, options) {
    seen.url = url;
    seen.options = options;
    return Promise.resolve({
      ok: true,
      json: function () { return Promise.resolve({ data: { products: { edges: [] } } }); }
    });
  };
  var config = {
    myshopifyDomain: "boutique.myshopify.com",
    publicDomain: "boutique.myshopify.com",
    storefrontToken: "public-token",
    apiVersion: "2026-10"
  };
  var data = await shop.storefront(config, shop.PRODUCT_BY_HANDLE_QUERY, { handle: "kit-coupe-dor" }, fetchImpl);
  assert.deepEqual(data, { products: { edges: [] } });
  assert.equal(seen.url, "https://boutique.myshopify.com/api/2026-10/graphql.json");
  assert.equal(seen.options.method, "POST");
  assert.equal(seen.options.headers["X-Shopify-Storefront-Access-Token"], "public-token");
  assert.equal(shop.CART_MUTATION.indexOf("quantity: 1") > -1, true);
  await assert.rejects(function () {
    return shop.storefront(config, shop.PRODUCT_BY_HANDLE_QUERY, {}, function () {
      return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({}); } });
    });
  });
  await assert.rejects(function () {
    return shop.storefront(config, shop.PRODUCT_BY_HANDLE_QUERY, {}, function () {
      return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ errors: [{ message: "nope" }] }); } });
    });
  });
});

test("checkoutUrlFromCart exige une URL et refuse userErrors", function () {
  assert.equal(
    shop.checkoutUrlFromCart({ cartCreate: { cart: { checkoutUrl: "https://checkout.shopify.com/pay" }, userErrors: [] } }),
    "https://checkout.shopify.com/pay"
  );
  assert.throws(function () {
    shop.checkoutUrlFromCart({ cartCreate: { cart: null, userErrors: [{ message: "stock" }] } });
  });
  assert.throws(function () {
    shop.checkoutUrlFromCart({ cartCreate: { cart: {}, userErrors: [] } });
  });
});

function el(tag, classValue) {
  var node = {
    tag: tag,
    classValue: classValue || "",
    attrs: {},
    text: "",
    children: [],
    parent: null,
    listeners: {}
  };
  Object.defineProperty(node, "textContent", {
    get: function () { return node.text; },
    set: function (value) { node.text = String(value); }
  });
  Object.defineProperty(node, "className", {
    get: function () { return node.classValue; },
    set: function (value) { node.classValue = value; }
  });
  Object.defineProperty(node, "src", {
    get: function () { return node.attrs.src || ""; },
    set: function (value) { node.attrs.src = value; }
  });
  Object.defineProperty(node, "alt", {
    get: function () { return node.attrs.alt || ""; },
    set: function (value) { node.attrs.alt = value; }
  });
  Object.defineProperty(node, "href", {
    get: function () { return node.attrs.href || ""; },
    set: function (value) { node.attrs.href = value; }
  });
  Object.defineProperty(node, "firstChild", {
    get: function () { return node.children[0] || null; }
  });
  node.disabled = false;
  Object.defineProperty(node, "childNodes", {
    get: function () { return node.children; }
  });
  node.setAttribute = function (name, value) { node.attrs[name] = String(value); };
  node.getAttribute = function (name) {
    return Object.prototype.hasOwnProperty.call(node.attrs, name) ? node.attrs[name] : null;
  };
  node.removeAttribute = function (name) { delete node.attrs[name]; };
  node.appendChild = function (child) { child.parent = node; node.children.push(child); return child; };
  node.insertBefore = function (child, before) {
    child.parent = node;
    var index = node.children.indexOf(before);
    if (index < 0) node.children.push(child);
    else node.children.splice(index, 0, child);
    return child;
  };
  node.remove = function () {
    if (!node.parent) return;
    var index = node.parent.children.indexOf(node);
    if (index >= 0) node.parent.children.splice(index, 1);
    node.parent = null;
  };
  node.querySelector = function (selector) { return query(node, selector); };
  node.addEventListener = function (type, fn) {
    node.listeners[type] = node.listeners[type] || [];
    node.listeners[type].push(fn);
  };
  node.ownerDocument = { createElement: function (name) { return el(name, ""); } };
  return node;
}

function query(node, selector) {
  var all = [];
  walk(node, all);
  for (var i = 0; i < all.length; i++) {
    if (matches(all[i], selector)) return all[i];
  }
  return null;
}

function walk(node, all) {
  node.children.forEach(function (child) {
    all.push(child);
    walk(child, all);
  });
}

function matches(node, selector) {
  if (selector === "h3") return node.tag === "h3";
  if (selector === "h2") return node.tag === "h2";
  if (selector === ".t > b") return node.tag === "b" && node.parent && node.parent.className === "t";
  if (selector === "p.lead") return node.tag === "p" && node.className === "lead";
  if (selector === ".body > p") return node.tag === "p" && node.parent && node.parent.className === "body";
  if (selector === "ul.specs") return node.tag === "ul" && node.className === "specs";
  if (selector === "img") return node.tag === "img";
  if (selector === ".tarif") return node.className === "tarif";
  if (selector === ".pr") return node.className === "pr";
  if (selector === "[data-buy]") return node.attrs["data-buy"] !== undefined;
  if (selector === "[data-add-cart]") return node.attrs["data-add-cart"] !== undefined;
  if (selector === ".pcard-link") return node.className === "pcard-link";
  if (selector === ".out") return node.className === "out";
  if (selector === ".soon") return node.className === "soon";
  if (selector === ".t") return node.className === "t";
  if (selector === ".buyline") return node.className === "buyline";
  if (selector === ".stock") return node.className === "stock";
  if (selector === ".pg") return node.className === "pg";
  if (selector === "b") return node.tag === "b";
  return false;
}

function machineCard() {
  var article = el("article", "product");
  var img = el("img", "");
  img.src = "images/elna.png";
  var body = el("div", "body");
  var h3 = el("h3", "");
  h3.textContent = "Ancien titre";
  var p = el("p", "");
  p.textContent = "Ancien texte";
  var specs = el("ul", "specs");
  var price = el("p", "tarif");
  var buy = el("a", "btn btn-teal");
  buy.setAttribute("data-buy", "");
  buy.textContent = "Commander";
  article.appendChild(img);
  body.appendChild(h3);
  body.appendChild(p);
  body.appendChild(specs);
  var buyline = el("div", "buyline");
  buyline.appendChild(price);
  buyline.appendChild(buy);
  body.appendChild(buyline);
  article.appendChild(body);
  return article;
}

test("applyProduct remplace la fiche et retire les puces quand Shopify a un texte", function () {
  var article = machineCard();
  shop.applyProduct(article, {
    handle: "elna-experience-530",
    title: "Elna eXperience 530",
    description: "Machine électronique.",
    imageUrl: "https://cdn.shopify.com/elna.jpg",
    imageAlt: "Elna",
    variants: [{ id: "gid://shopify/ProductVariant/4", availableForSale: true, quantityAvailable: 99, price: { amount: "895.00", currencyCode: "EUR" } }]
  }, "boutique.myshopify.com");
  assert.equal(article.querySelector("h3").textContent, "Elna eXperience 530");
  assert.equal(article.querySelector(".body > p").textContent, "Machine électronique.");
  assert.equal(article.querySelector("ul.specs"), null);
  assert.equal(article.querySelector(".tarif").textContent, "895,00 €");
  assert.equal(article.querySelector("[data-buy]").href, "https://boutique.myshopify.com/products/elna-experience-530");
  assert.equal(article.querySelector("[data-buy]").getAttribute("data-variant-id"), "gid://shopify/ProductVariant/4");
  assert.equal(article.querySelector("img").src, "https://cdn.shopify.com/elna.jpg");
  assert.equal(article.querySelector("img").alt, "Elna");
});

test("applyProduct marque épuisé et retire Commander", function () {
  var article = machineCard();
  shop.applyProduct(article, {
    handle: "mannequin-taille-s",
    title: "Mannequin taille S",
    description: "",
    imageUrl: "http://insecure.example/a.jpg",
    imageAlt: "",
    variants: [{ id: "gid://shopify/ProductVariant/5", availableForSale: false, price: { amount: "250.00", currencyCode: "EUR" } }]
  }, "boutique.myshopify.com");
  assert.equal(article.querySelector("[data-buy]"), null);
  assert.equal(article.querySelector(".out").textContent, "Épuisé");
  assert.equal(article.querySelector("ul.specs") !== null, true);
  assert.equal(article.querySelector("img").src, "images/elna.png");
});

function catalogDoc() {
  var article = el("article", "product");
  article.setAttribute("data-handle", "kit-coupe-dor");
  var h3 = el("h3", "");
  h3.textContent = "Kit";
  var buy = el("a", "more");
  buy.setAttribute("data-buy", "");
  buy.textContent = "Commander";
  article.appendChild(h3);
  article.appendChild(buy);
  var location = { assigned: "", assign: function (url) { this.assigned = url; } };
  return {
    article: article,
    defaultView: { location: location },
    querySelectorAll: function () { return [article]; }
  };
}

var LIVE_CONFIG = {
  myshopifyDomain: "boutique.myshopify.com",
  publicDomain: "boutique.myshopify.com",
  storefrontToken: "public-token",
  apiVersion: "2026-10"
};

function productResponse() {
  return {
    ok: true,
    json: function () {
      return Promise.resolve({
        data: {
          product: {
            handle: "kit-coupe-dor",
            title: "Kit Coupe d'Or",
            description: "Méthode",
            featuredImage: null,
            variants: { edges: [{ node: { id: "gid://shopify/ProductVariant/7", availableForSale: true, quantityAvailable: 99, price: { amount: "190.00", currencyCode: "EUR" } } }] }
          }
        }
      });
    }
  };
}

test("loadCatalog ouvre le paiement et ignore le second clic", async function () {
  var doc = catalogDoc();
  var calls = 0;
  var fetchImpl = function (url, options) {
    calls += 1;
    var body = JSON.parse(options.body);
    if (body.query.indexOf("cartCreate") >= 0) {
      return Promise.resolve({
        ok: true,
        json: function () {
          return Promise.resolve({ data: { cartCreate: { cart: { checkoutUrl: "https://boutique.myshopify.com/cart/c/1" }, userErrors: [] } } });
        }
      });
    }
    return Promise.resolve(productResponse());
  };
  await shop.loadCatalog(doc, LIVE_CONFIG, fetchImpl, 0);
  assert.equal(doc.article.querySelector("h3").textContent, "Kit Coupe d'Or");
  var prevented = 0;
  var listener = doc.article.querySelector("[data-buy]").listeners.click[0];
  listener({ preventDefault: function () { prevented += 1; } });
  listener({ preventDefault: function () { prevented += 1; } });
  await new Promise(function (resolve) { setTimeout(resolve, 0); });
  assert.equal(prevented, 2);
  assert.equal(calls, 2);
  assert.equal(doc.defaultView.location.assigned, "https://boutique.myshopify.com/cart/c/1");
});

test("loadCatalog s'arrête après trois échecs de lecture", async function () {
  var doc = catalogDoc();
  var calls = 0;
  var fetchImpl = function () {
    calls += 1;
    return Promise.reject(new Error("reseau"));
  };
  await shop.loadCatalog(doc, LIVE_CONFIG, fetchImpl, 0);
  assert.equal(calls, 3);
  assert.equal(doc.article.querySelector("h3").textContent, "Kit");
  assert.equal(doc.article.querySelector("[data-buy]").href, "https://boutique.myshopify.com/products/kit-coupe-dor");
});

test("un handle absent de la réponse ne relance pas la requête", async function () {
  var doc = catalogDoc();
  var calls = 0;
  var fetchImpl = function () {
    calls += 1;
    return Promise.resolve({
      ok: true,
      json: function () { return Promise.resolve({ data: { products: { edges: [] } } }); }
    });
  };
  await shop.loadCatalog(doc, LIVE_CONFIG, fetchImpl, 0);
  assert.equal(calls, 1);
  assert.equal(doc.article.querySelector("h3").textContent, "Kit");
});

test("sans token, le lien pointe vers la fiche et aucun appel ne part", async function () {
  var doc = catalogDoc();
  var calls = 0;
  await shop.loadCatalog(doc, {
    myshopifyDomain: "boutique.myshopify.com",
    publicDomain: "boutique.myshopify.com",
    storefrontToken: "",
    apiVersion: "2026-10"
  }, function () { calls += 1; return Promise.reject(new Error("ne pas appeler")); }, 0);
  assert.equal(calls, 0);
  assert.equal(doc.article.querySelector("[data-buy]").href, "https://boutique.myshopify.com/products/kit-coupe-dor");
});

test("trois échecs de panier ouvrent la fiche produit", async function () {
  var doc = catalogDoc();
  var carts = 0;
  var fetchImpl = function (url, options) {
    var body = JSON.parse(options.body);
    if (body.query.indexOf("cartCreate") >= 0) {
      carts += 1;
      return Promise.reject(new Error("reseau"));
    }
    return Promise.resolve(productResponse());
  };
  await shop.loadCatalog(doc, LIVE_CONFIG, fetchImpl, 0);
  doc.article.querySelector("[data-buy]").listeners.click[0]({ preventDefault: function () {} });
  await new Promise(function (resolve) { setTimeout(resolve, 0); });
  assert.equal(carts, 3);
  assert.equal(doc.article.querySelector("[data-buy]").textContent, "Commander");
  assert.equal(doc.defaultView.location.assigned, "https://boutique.myshopify.com/products/kit-coupe-dor");
});

test("parseFicheQuery lit le handle et le rayon", function () {
  assert.deepEqual(shop.parseFicheQuery("?handle=elna-experience-530&rayon=couture"), {
    handle: "elna-experience-530",
    rayon: "couture"
  });
  assert.deepEqual(shop.parseFicheQuery(""), { handle: null, rayon: null });
  assert.deepEqual(shop.parseFicheQuery("?handle=../admin&rayon=couture"), { handle: null, rayon: "couture" });
  assert.deepEqual(shop.parseFicheQuery("?handle=kit-coupe-dor&rayon=atelier"), { handle: "kit-coupe-dor", rayon: null });
});

test("ficheUrl construit l'adresse de la fiche", function () {
  assert.equal(shop.ficheUrl("elna-experience-530", "couture"), "produit.html?handle=elna-experience-530&rayon=couture");
  assert.equal(shop.ficheUrl("kit-coupe-dor", "atelier"), "produit.html?handle=kit-coupe-dor");
  assert.equal(shop.rayonHref("broderie"), "broderie.html");
  assert.equal(shop.rayonHref(null), "index.html");
});

function makeCard(withAdd) {
  var card = el("article", "pcard");
  card.setAttribute("data-handle", "kit-coupe-dor");
  card.setAttribute("data-rayon", "patronage");
  var link = el("a", "pcard-link");
  var img = el("img", "");
  img.src = "images/x.webp";
  var t = el("span", "t");
  var name = el("b", "");
  name.textContent = "Ancien";
  var price = el("span", "pr");
  var stock = el("span", "stock");
  stock.textContent = "En stock";
  t.appendChild(name);
  t.appendChild(price);
  t.appendChild(stock);
  link.appendChild(img);
  link.appendChild(t);
  card.appendChild(link);
  if (withAdd) {
    var add = el("button", "pcard-add");
    add.setAttribute("data-add-cart", "");
    add.setAttribute("type", "button");
    add.disabled = true;
    card.appendChild(add);
  }
  return card;
}

test("applyCard affiche Épuisé sans bouton Commander", function () {
  var card = makeCard(false);
  shop.applyCard(card, {
    handle: "mannequin-taille-s",
    title: "Mannequin taille S",
    imageUrl: "http://insecure.example/a.jpg",
    imageAlt: "",
    variants: [{ id: "gid://shopify/ProductVariant/5", availableForSale: false, price: { amount: "250.00", currencyCode: "EUR" } }]
  });
  assert.equal(card.querySelector(".t > b").textContent, "Mannequin taille S");
  assert.equal(card.querySelector(".pr").textContent, "250,00 €");
  assert.equal(card.querySelector(".stock").textContent, "Épuisé");
  assert.equal(card.querySelector("[data-buy]"), null);
  assert.equal(card.querySelector("[data-add-cart]"), null);
  assert.equal(card.querySelector("img").src, "images/x.webp");
});

test("applyCard active pcard-add quand le variant est en vente", function () {
  var card = makeCard(true);
  shop.applyCard(card, {
    handle: "kit-coupe-dor",
    title: "Kit Coupe d'Or",
    imageUrl: "https://cdn.example/kit.jpg",
    imageAlt: "Kit",
    variants: [{ id: "gid://shopify/ProductVariant/7", availableForSale: true, quantityAvailable: 99, price: { amount: "190.00", currencyCode: "EUR" } }]
  });
  var add = card.querySelector("[data-add-cart]");
  assert.equal(add.disabled, false);
  assert.equal(add.getAttribute("data-variant-id"), "gid://shopify/ProductVariant/7");
  assert.equal(add.getAttribute("data-title"), "Kit Coupe d'Or");
  assert.equal(add.getAttribute("data-amount"), "190.00");
  assert.equal(add.getAttribute("data-currency"), "EUR");
  assert.equal(add.getAttribute("data-handle"), "kit-coupe-dor");
  assert.equal(add.getAttribute("aria-label"), "Ajouter Kit Coupe d'Or au panier");
  assert.equal(card.querySelector(".stock").textContent, "En stock");
});

test("applyCard désactive pcard-add si épuisé", function () {
  var card = makeCard(true);
  shop.applyCard(card, {
    handle: "mannequin-de-couture-s",
    title: "Mannequin taille S",
    imageUrl: "https://cdn.example/m.jpg",
    imageAlt: "",
    variants: [{ id: "gid://shopify/ProductVariant/5", availableForSale: false, price: { amount: "250.00", currencyCode: "EUR" } }]
  });
  var add = card.querySelector("[data-add-cart]");
  assert.equal(add.disabled, true);
  assert.equal(add.getAttribute("aria-disabled"), "true");
  assert.equal(add.getAttribute("aria-label"), "Mannequin taille S indisponible");
  assert.equal(card.querySelector(".stock").textContent, "Épuisé");
});

test("loadRayon pose href sur pcard-link pas sur article", async function () {
  var card = makeCard(true);
  var doc = {
    querySelectorAll: function () { return [card]; }
  };
  await shop.loadRayon(doc, { myshopifyDomain: "", storefrontToken: "" }, function () {
    return Promise.reject(new Error("no fetch"));
  }, 0);
  assert.equal(card.getAttribute("href"), null);
  assert.equal(card.querySelector(".pcard-link").getAttribute("href"), "produit.html?handle=kit-coupe-dor&rayon=patronage");
});

test("loadFiche refuse un handle invalide sans appel", async function () {
  var nodes = {};
  ["fiche", "back", "missing", "price-fail", "buy", "shop-link", "fiche-title", "fiche-price", "fiche-stock", "fiche-text"].forEach(function (id) {
    nodes[id] = el(id === "fiche-stock" ? "p" : "div", id === "fiche-stock" ? "stock" : "");
  });
  var calls = 0;
  var doc = {
    getElementById: function (id) { return nodes[id] || null; }
  };
  await shop.loadFiche(doc, { search: "?handle=../admin&rayon=couture" }, LIVE_CONFIG, function () {
    calls += 1;
    return Promise.reject(new Error("ne pas appeler"));
  }, 0);
  assert.equal(calls, 0);
  assert.equal(nodes.missing.hidden, true);
  assert.equal(nodes.fiche.hidden, false);
  assert.equal(nodes["fiche-stock"].textContent, "Article épuisé");
  assert.equal(nodes.buy.hidden, true);
  assert.equal(nodes.back.getAttribute("href"), "couture.html");
  assert.equal(nodes.fiche.getAttribute("aria-busy"), "false");
});

test("paymentLines ne garde que l'identifiant et la quantité", function () {
  assert.deepEqual(shop.paymentLines([{
    handle: "fil-broder-1000",
    variantId: "gid://shopify/ProductVariant/8",
    title: "Fil",
    amount: "8.00",
    currencyCode: "EUR",
    quantity: 2
  }]), [{ merchandiseId: "gid://shopify/ProductVariant/8", quantity: 2 }]);
  assert.equal(shop.CART_LINES_MUTATION.indexOf("CartLineInput") > -1, true);
  assert.equal(shop.CART_LINES_MUTATION.indexOf("idempotency") > -1, false);
});

test("un second paiement pendant l'appel ne part pas", async function () {
  var calls = 0;
  var gate = { busy: false };
  var pending;
  function fetchImpl() {
    calls += 1;
    pending = Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({ data: { cartCreate: { cart: { checkoutUrl: "https://checkout.shopify.com/pay" }, userErrors: [] } } });
      }
    });
    return pending;
  }
  var lines = [{ variantId: "gid://shopify/ProductVariant/8", quantity: 2 }];
  var first = shop.payLines(LIVE_CONFIG, lines, fetchImpl, gate);
  var second = await shop.payLines(LIVE_CONFIG, lines, fetchImpl, gate);
  assert.deepEqual(second, { status: "busy" });
  assert.equal(calls, 1);
  var opened = await first;
  assert.deepEqual(opened, { status: "open", url: "https://checkout.shopify.com/pay" });
  assert.equal(gate.busy, false);
  assert.equal(lines[0].quantity, 2);
});

test("userErrors ne relance pas l'appel et une adresse refusée n'est pas ouverte", async function () {
  var calls = 0;
  function failFetch() {
    calls += 1;
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({ data: { cartCreate: { cart: null, userErrors: [{ message: "sold out" }] } } });
      }
    });
  }
  var gate = { busy: false };
  var item = await shop.payLines(LIVE_CONFIG, [{ variantId: "gid://shopify/ProductVariant/8", quantity: 1 }], failFetch, gate);
  assert.deepEqual(item, { status: "unavailable-item" });
  assert.equal(calls, 1);
  assert.equal(gate.busy, false);

  var bad = await shop.payLines(LIVE_CONFIG, [{ variantId: "gid://shopify/ProductVariant/8", quantity: 1 }], function () {
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({ data: { cartCreate: { cart: { checkoutUrl: "https://evil.example/cart" }, userErrors: [] } } });
      }
    });
  }, { busy: false });
  assert.deepEqual(bad, { status: "unavailable" });
  assert.equal(bad.url, undefined);
});

test("sans jeton le paiement ne contacte pas la boutique", async function () {
  var calls = 0;
  var result = await shop.payLines(
    { myshopifyDomain: "boutique.myshopify.com", publicDomain: "danelyz.com", storefrontToken: "", apiVersion: "2026-10" },
    [{ variantId: "gid://shopify/ProductVariant/8", quantity: 1 }],
    function () { calls += 1; return Promise.reject(new Error("ne pas appeler")); },
    { busy: false }
  );
  assert.deepEqual(result, { status: "unavailable" });
  assert.equal(calls, 0);
});

test("une erreur directe libère le paiement suivant", async function () {
  var gate = { busy: false };
  var lines = [{ variantId: "gid://shopify/ProductVariant/8", quantity: 1 }];
  var thrown = await shop.payLines(LIVE_CONFIG, lines, function () {
    throw new Error("sync");
  }, gate);
  assert.deepEqual(thrown, { status: "unavailable" });
  assert.equal(gate.busy, false);
  var calls = 0;
  var next = await shop.payLines(LIVE_CONFIG, lines, function () {
    calls += 1;
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({ data: { cartCreate: { cart: { checkoutUrl: "https://checkout.shopify.com/pay" }, userErrors: [] } } });
      }
    });
  }, gate);
  assert.equal(calls, 1);
  assert.deepEqual(next, { status: "open", url: "https://checkout.shopify.com/pay" });
});

test("loadFiche en stock propose l'ajout sans ouvrir le paiement", async function () {
  var nodes = {};
  ["fiche", "fiche-title", "fiche-text", "fiche-price", "fiche-stock", "fiche-img", "price-fail", "buy"].forEach(function (id) {
    nodes[id] = el("div", "");
  });
  var calls = 0;
  var doc = {
    title: "",
    getElementById: function (id) { return nodes[id] || null; }
  };
  await shop.loadFiche(doc, { search: "?handle=kit-coupe-dor&rayon=patronage" }, LIVE_CONFIG, function () {
    calls += 1;
    return Promise.resolve(productResponse());
  }, 0);
  assert.equal(calls, 1);
  assert.equal(nodes.buy.hidden, false);
  assert.equal(nodes.buy.textContent, "Ajouter au panier");
  assert.equal(nodes.buy.getAttribute("data-variant-id"), "gid://shopify/ProductVariant/7");
  assert.equal(nodes.buy.getAttribute("data-amount"), "190.00");
  assert.equal(nodes.buy.listeners.click, undefined);
  assert.equal(nodes["fiche-stock"].textContent, "En stock");
  assert.equal(nodes["fiche-stock"].className, "stock in");
});

test("chaque page rayon porte les collections prévues", function () {
  var pages = {
    "couture.html": [
      "couture-machines",
      "couture-coupe",
      "couture-epingles",
      "couture-mercerie",
      "couture-mannequins"
    ],
    "broderie.html": [
      "broderie-fils",
      "broderie-aiguilles",
      "broderie-ciseaux",
      "broderie-stabilisateurs",
      "broderie-motifs"
    ],
    "patronage.html": ["patronage"],
    "maison.html": ["maison"]
  };
  Object.keys(pages).forEach(function (page) {
    var html = fs.readFileSync(page, "utf8");
    var found = [];
    var re = /data-collection="([^"]+)"/g;
    var match;
    while ((match = re.exec(html))) found.push(match[1]);
    assert.deepEqual(found, pages[page], page);
    assert.equal(html.indexOf('data-handle="'), -1, page + " sans data-handle produit");
  });
});

test("loadFiche lit le produit par son identifiant", async function () {
  var nodes = {};
  ["fiche", "fiche-title", "fiche-text", "fiche-price", "fiche-stock", "fiche-img", "price-fail", "buy", "missing"].forEach(function (id) {
    nodes[id] = el("div", "");
  });
  var doc = { title: "", getElementById: function (id) { return nodes[id] || null; } };
  var seen = {};
  await shop.loadFiche(doc, { search: "?handle=kit-coupe-d-or&rayon=patronage" }, LIVE_CONFIG, function (url, options) {
    seen = JSON.parse(options.body);
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({
          data: {
            product: {
              handle: "kit-coupe-d-or",
              title: "Kit Coupe d'Or",
              description: "Méthode",
              featuredImage: null,
              variants: { edges: [{ node: { id: "gid://shopify/ProductVariant/7", availableForSale: true, quantityAvailable: 99, price: { amount: "190.00", currencyCode: "EUR" } } }] }
            }
          }
        });
      }
    });
  }, 0);
  assert.equal(seen.query.indexOf("product(handle: $handle)") > -1, true);
  assert.equal(seen.variables.handle, "kit-coupe-d-or");
  assert.equal(nodes["fiche-title"].textContent, "Kit Coupe d'Or");
  assert.equal(nodes["fiche-price"].textContent, "190,00 €");
});

test("loadRayon lit chaque identifiant et laisse une carte absente", async function () {
  function card(handle, title) {
    var link = el("a", "pcard");
    link.setAttribute("data-handle", handle);
    link.setAttribute("data-rayon", "broderie");
    var name = el("b", "");
    name.textContent = title;
    var wrap = el("span", "t");
    var price = el("span", "pr");
    var stock = el("span", "stock");
    wrap.appendChild(name);
    wrap.appendChild(price);
    wrap.appendChild(stock);
    link.appendChild(wrap);
    return link;
  }
  var found = card("non-tisse", "Ancien non-tissé");
  var absent = card("introuvable-article", "Ancien absent");
  var doc = { querySelectorAll: function () { return [found, absent]; } };
  var seen = "";
  await shop.loadRayon(doc, LIVE_CONFIG, function (url, options) {
    seen = JSON.parse(options.body).query;
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({
          data: {
            p0: {
              handle: "non-tisse",
              title: "NON TISSE",
              description: "",
              featuredImage: null,
              variants: { edges: [{ node: { id: "gid://shopify/ProductVariant/3", availableForSale: true, quantityAvailable: 99, price: { amount: "18.00", currencyCode: "EUR" } } }] }
            },
            p1: null
          }
        });
      }
    });
  }, 0);
  assert.equal(seen.indexOf('product(handle: "non-tisse")') > -1, true);
  assert.equal(seen.indexOf('product(handle: "introuvable-article")') > -1, true);
  assert.equal(seen.indexOf("products(first:") === -1, true);
  assert.equal(found.querySelector(".t > b").textContent, "NON TISSE");
  assert.equal(found.querySelector(".pr").textContent, "18,00 €");
  assert.equal(absent.querySelector(".t > b").textContent, "Ancien absent");
});

test("loadFiche marque épuisé un article absent", async function () {
  var nodes = {};
  ["fiche", "fiche-title", "fiche-text", "fiche-price", "fiche-stock", "fiche-img", "price-fail", "buy", "missing"].forEach(function (id) {
    nodes[id] = el(id === "fiche-stock" ? "p" : "div", id === "fiche-stock" ? "stock" : "");
  });
  var doc = { title: "", getElementById: function (id) { return nodes[id] || null; } };
  await shop.loadFiche(doc, { search: "?handle=introuvable-article&rayon=couture" }, LIVE_CONFIG, function () {
    return Promise.resolve({
      ok: true,
      json: function () { return Promise.resolve({ data: { product: null } }); }
    });
  }, 0);
  assert.equal(nodes.missing.hidden, true);
  assert.equal(nodes.fiche.hidden, false);
  assert.equal(nodes["fiche-stock"].textContent, "Article épuisé");
  assert.equal(nodes["fiche-stock"].className.indexOf("out") > -1, true);
  assert.equal(nodes["fiche-title"].hidden, true);
  assert.equal(nodes["fiche-price"].hidden, true);
  assert.equal(nodes.buy.hidden, true);
  assert.equal(nodes.fiche.getAttribute("aria-busy"), "false");
});

var THEME_URLS = {
  home: "/",
  fiche: "/products/",
  rayons: {
    couture: "/pages/couture",
    broderie: "/pages/broderie",
    patronage: "/pages/patronage",
    maison: "/pages/maison"
  }
};

test("ficheUrl et rayonHref suivent les adresses du thème", function () {
  assert.equal(shop.ficheUrl("elna-experience-530", "couture", THEME_URLS), "/products/elna-experience-530?rayon=couture");
  assert.equal(shop.ficheUrl("kit-coupe-dor", "atelier", THEME_URLS), "/products/kit-coupe-dor");
  assert.throws(function () { shop.ficheUrl("../admin", "couture", THEME_URLS); });
  assert.equal(shop.rayonHref("broderie", THEME_URLS), "/pages/broderie");
  assert.equal(shop.rayonHref("atelier", THEME_URLS), "/");
  assert.equal(shop.rayonHref(null, THEME_URLS), "/");
});

test("parseFicheLocation lit l'identifiant dans le chemin du thème", function () {
  assert.deepEqual(
    shop.parseFicheLocation({ search: "?rayon=couture", pathname: "/products/kit-coupe-d-or" }),
    { handle: "kit-coupe-d-or", rayon: "couture" }
  );
  assert.deepEqual(
    shop.parseFicheLocation({ search: "", pathname: "/collections/broderie/products/non-tisse" }),
    { handle: "non-tisse", rayon: null }
  );
  assert.deepEqual(
    shop.parseFicheLocation({ search: "", pathname: "/products/Pas-Valide" }),
    { handle: null, rayon: null }
  );
  assert.deepEqual(
    shop.parseFicheLocation({ search: "?handle=../admin", pathname: "/products/kit-coupe-d-or" }),
    { handle: null, rayon: null }
  );
  assert.deepEqual(
    shop.parseFicheLocation({ search: "?handle=kit-coupe-dor&rayon=patronage" }),
    { handle: "kit-coupe-dor", rayon: "patronage" }
  );
});

test("loadRayon écrit les adresses du thème sur les cartes", async function () {
  function card() {
    var link = el("a", "pcard");
    link.setAttribute("data-handle", "non-tisse");
    link.setAttribute("data-rayon", "broderie");
    return link;
  }
  var themed = card();
  var local = card();
  var offline = { myshopifyDomain: "", publicDomain: "danelyz.com", storefrontToken: "", apiVersion: "2026-10" };
  await shop.loadRayon(
    { querySelectorAll: function () { return [themed]; } },
    Object.assign({}, offline, { urls: THEME_URLS }),
    function () { return Promise.reject(new Error("ne pas appeler")); },
    0
  );
  await shop.loadRayon(
    { querySelectorAll: function () { return [local]; } },
    offline,
    function () { return Promise.reject(new Error("ne pas appeler")); },
    0
  );
  assert.equal(themed.getAttribute("href"), "/products/non-tisse?rayon=broderie");
  assert.equal(local.getAttribute("href"), "produit.html?handle=non-tisse&rayon=broderie");
});

test("loadFiche lit le chemin du thème et règle Retour", async function () {
  var nodes = {};
  ["fiche", "back", "fiche-title", "fiche-text", "fiche-price", "fiche-stock", "fiche-img", "price-fail", "buy", "missing"].forEach(function (id) {
    nodes[id] = el("div", "");
  });
  var doc = { title: "", getElementById: function (id) { return nodes[id] || null; } };
  var seen = {};
  await shop.loadFiche(
    doc,
    { search: "?rayon=patronage", pathname: "/products/kit-coupe-d-or" },
    Object.assign({}, LIVE_CONFIG, { urls: THEME_URLS }),
    function (url, options) {
      seen = JSON.parse(options.body);
      return Promise.resolve({
        ok: true,
        json: function () {
          return Promise.resolve({
            data: {
              product: {
                handle: "kit-coupe-d-or",
                title: "Kit Coupe d'Or",
                description: "Méthode",
                featuredImage: null,
                variants: { edges: [{ node: { id: "gid://shopify/ProductVariant/7", availableForSale: true, quantityAvailable: 99, price: { amount: "190.00", currencyCode: "EUR" } } }] }
              }
            }
          });
        }
      });
    },
    0
  );
  assert.equal(seen.variables.handle, "kit-coupe-d-or");
  assert.equal(nodes.back.getAttribute("href"), "/pages/patronage");
  assert.equal(nodes["fiche-title"].textContent, "Kit Coupe d'Or");
  assert.equal(nodes.buy.hidden, false);
});

test("un chemin du thème invalide montre Article épuisé", async function () {
  var nodes = {};
  ["fiche", "back", "missing", "price-fail", "buy", "fiche-title", "fiche-price", "fiche-stock", "fiche-text"].forEach(function (id) {
    nodes[id] = el(id === "fiche-stock" ? "p" : "div", id === "fiche-stock" ? "stock" : "");
  });
  var calls = 0;
  var doc = { getElementById: function (id) { return nodes[id] || null; } };
  await shop.loadFiche(
    doc,
    { search: "", pathname: "/products/Pas-Valide" },
    Object.assign({}, LIVE_CONFIG, { urls: THEME_URLS }),
    function () {
      calls += 1;
      return Promise.reject(new Error("ne pas appeler"));
    },
    0
  );
  assert.equal(calls, 0);
  assert.equal(nodes["fiche-stock"].textContent, "Article épuisé");
  assert.equal(nodes.buy.hidden, true);
  assert.equal(nodes.back.getAttribute("href"), "/");
});


test("buildCard pose photo, titre, prix, stock, lien et bouton panier", function () {
  var doc = {
    createElement: function (tag) { return el(tag, ""); }
  };
  var product = {
    handle: "non-tisse",
    title: "NON TISSE",
    imageUrl: "https://cdn.example/n.png",
    imageAlt: "Non-tissé",
    variants: [{ id: "gid://shopify/ProductVariant/1", availableForSale: true, quantityAvailable: 99, price: { amount: "18.00", currencyCode: "EUR" } }]
  };
  var card = shop.buildCard(doc, product, "broderie", undefined);
  assert.equal(card.className, "pcard");
  assert.equal(card.getAttribute("data-handle"), "non-tisse");
  assert.equal(card.getAttribute("data-rayon"), "broderie");
  assert.equal(card.querySelector(".pcard-link").getAttribute("href"), "produit.html?handle=non-tisse&rayon=broderie");
  assert.equal(card.querySelector("img").src, "https://cdn.example/n.png");
  assert.equal(card.querySelector("b").textContent, "NON TISSE");
  assert.equal(card.querySelector(".pr").textContent, "18,00 €");
  assert.equal(card.querySelector(".stock").textContent, "En stock");
  var add = card.querySelector("[data-add-cart]");
  assert.equal(!!add, true);
  assert.equal(add.getAttribute("data-variant-id"), "gid://shopify/ProductVariant/1");
  assert.equal(add.disabled, false);
});

test("buildCard sans variant dispo affiche Épuisé", function () {
  var doc = { createElement: function (tag) { return el(tag, ""); } };
  var product = {
    handle: "mannequin-de-couture-s",
    title: "Mannequin S",
    variants: [{ id: "gid://shopify/ProductVariant/2", availableForSale: false, price: { amount: "250.00", currencyCode: "EUR" } }]
  };
  var card = shop.buildCard(doc, product, "couture", undefined);
  assert.equal(card.querySelector(".stock").textContent, "Épuisé");
  assert.equal(card.querySelector(".pr").textContent, "250,00 €");
  assert.equal(card.querySelector("[data-add-cart]").disabled, true);
});

test("lookupCollections et nodesForCollections lisent plusieurs collections", function () {
  var req = shop.lookupCollections(["broderie-fils", "broderie-motifs"]);
  assert.equal(req.query.indexOf('c0: collection(handle: "broderie-fils")') > -1, true);
  assert.equal(req.query.indexOf('c1: collection(handle: "broderie-motifs")') > -1, true);
  var nodes = shop.nodesForCollections({
    c0: {
      handle: "broderie-fils",
      products: {
        edges: [{
          node: {
            handle: "fils-de-canette",
            title: "Bobbinfil",
            description: "",
            featuredImage: null,
            variants: { edges: [{ node: { id: "gid://shopify/ProductVariant/9", availableForSale: true, quantityAvailable: 99, price: { amount: "25.90", currencyCode: "EUR" } } }] }
          }
        }]
      }
    },
    c1: null
  }, ["broderie-fils", "broderie-motifs"]);
  assert.equal(nodes.length, 2);
  assert.equal(nodes[0].handle, "broderie-fils");
  assert.equal(nodes[0].products.length, 1);
  assert.equal(nodes[0].products[0].title, "Bobbinfil");
  assert.equal(nodes[1].handle, "broderie-motifs");
  assert.equal(nodes[1].products.length, 0);
});

test("fillCollectionShelf ignore une grille déjà remplie", function () {
  var existing = el("article", "pcard");
  var pg = el("div", "pg");
  pg.appendChild(existing);
  var shelf = el("div", "shelf");
  shelf.setAttribute("data-collection", "broderie-motifs");
  shelf.setAttribute("data-rayon", "broderie");
  shelf.appendChild(pg);
  shop.fillCollectionShelf(shelf, [{
    handle: "test",
    title: "TEST",
    variants: [{ id: "gid://shopify/ProductVariant/3", availableForSale: true, quantityAvailable: 99, price: { amount: "1.00", currencyCode: "EUR" } }]
  }], undefined);
  assert.equal(pg.childNodes.length, 1);
  assert.equal(pg.firstChild, existing);
});

test("loadRayon remplit les étagères data-collection vides", async function () {
  var pg = el("div", "pg");
  var shelf = el("div", "shelf");
  shelf.setAttribute("data-collection", "broderie-motifs");
  shelf.setAttribute("data-rayon", "broderie");
  shelf.appendChild(pg);
  var doc = {
    querySelectorAll: function (sel) {
      if (sel === "[data-handle]") return [];
      if (sel === "[data-collection]") return [shelf];
      return [];
    },
    createElement: function (tag) { return el(tag, ""); }
  };
  shelf.ownerDocument = doc;
  pg.ownerDocument = doc;
  await shop.loadRayon(doc, LIVE_CONFIG, function (url, options) {
    var body = JSON.parse(options.body);
    assert.equal(body.query.indexOf("collection(handle:") > -1, true);
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({
          data: {
            c0: {
              handle: "broderie-motifs",
              products: {
                edges: [{
                  node: {
                    handle: "test",
                    title: "TEST",
                    description: "",
                    featuredImage: { url: "https://cdn.example/t.png", altText: "TEST" },
                    variants: { edges: [{ node: { id: "gid://shopify/ProductVariant/4", availableForSale: true, quantityAvailable: 99, price: { amount: "8.00", currencyCode: "EUR" } } }] }
                  }
                }]
              }
            }
          }
        });
      }
    });
  }, 0);
  assert.equal(pg.childNodes.length, 1);
  assert.equal(pg.firstChild.getAttribute("data-handle"), "test");
  assert.equal(pg.firstChild.querySelector("b").textContent, "TEST");
  assert.equal(pg.firstChild.querySelector(".pr").textContent, "8,00 €");
  assert.equal(!!pg.firstChild.querySelector("[data-add-cart]"), true);
});

test("maxQuantityForVariant plafonne, ignore le tracking off, et bloque l'indisponible", function () {
  assert.equal(shop.maxQuantityForVariant({ availableForSale: true, quantityAvailable: 3 }), 3);
  assert.equal(shop.maxQuantityForVariant({ availableForSale: true, quantityAvailable: 150 }), 99);
  assert.equal(shop.maxQuantityForVariant({ availableForSale: true, quantityAvailable: null }), 99);
  assert.equal(shop.maxQuantityForVariant({ availableForSale: true }), 99);
  assert.equal(shop.maxQuantityForVariant({ availableForSale: false, quantityAvailable: 5 }), 0);
  assert.equal(shop.maxQuantityForVariant({ availableForSale: true, quantityAvailable: 0 }), 0);
  assert.equal(shop.maxQuantityForVariant(null), 0);
});

test("les champs produit demandent quantityAvailable", function () {
  assert.equal(shop.PRODUCT_BY_HANDLE_QUERY.indexOf("quantityAvailable") > -1, true);
  assert.equal(shop.lookupCollections(["motifs"]).query.indexOf("quantityAvailable") > -1, true);
});

test("buildCard pose data-max-qty depuis quantityAvailable", function () {
  var doc = { createElement: function (tag) { return el(tag, ""); } };
  var card = shop.buildCard(doc, {
    handle: "surjeteuse-admire-1000-pfaff",
    title: "Surjeteuse",
    variants: [{
      id: "gid://shopify/ProductVariant/1",
      availableForSale: true,
      quantityAvailable: 3,
      price: { amount: "495.00", currencyCode: "EUR" }
    }]
  }, "couture", null);
  var add = card.querySelector("[data-add-cart]");
  assert.equal(add.getAttribute("data-max-qty"), "3");
});

test("applyCard hydrate data-max-qty", function () {
  var card = makeCard(true);
  shop.applyCard(card, {
    handle: "fil-canette",
    title: "Fil",
    variants: [{
      id: "gid://shopify/ProductVariant/2",
      availableForSale: true,
      quantityAvailable: 8,
      price: { amount: "25.90", currencyCode: "EUR" }
    }]
  });
  assert.equal(card.querySelector("[data-add-cart]").getAttribute("data-max-qty"), "8");
});

test("fillFiche pose data-max-qty sur #buy", function () {
  var nodes = {};
  ["fiche", "fiche-title", "fiche-text", "fiche-price", "fiche-stock", "fiche-img", "price-fail", "buy"].forEach(function (id) {
    nodes[id] = el(id === "buy" ? "button" : "div", "");
  });
  var doc = {
    title: "",
    getElementById: function (id) { return nodes[id] || null; }
  };
  shop.fillFiche(doc, {
    handle: "x",
    title: "X",
    description: "",
    variants: [{
      id: "gid://shopify/ProductVariant/3",
      availableForSale: true,
      quantityAvailable: 2,
      price: { amount: "10.00", currencyCode: "EUR" }
    }]
  }, {}, function () {}, 0);
  assert.equal(nodes.buy.getAttribute("data-max-qty"), "2");
});

test("applyProductJsInventory remplit quantityAvailable depuis product.js", function () {
  var product = {
    handle: "surjeteuse-admire-1000-pfaff",
    variants: [{
      id: "gid://shopify/ProductVariant/53273193873795",
      availableForSale: true,
      quantityAvailable: null,
      price: { amount: "495.00", currencyCode: "EUR" }
    }]
  };
  shop.applyProductJsInventory(product, {
    variants: [{
      id: 53273193873795,
      inventory_management: "shopify",
      inventory_quantity: 3
    }]
  });
  assert.equal(product.variants[0].quantityAvailable, 3);
  assert.equal(shop.maxQuantityForVariant(product.variants[0]), 3);
});

test("applyProductJsInventory n'invente pas 0 si product.js masque la quantité", function () {
  var product = {
    handle: "surjeteuse-admire-1000-pfaff",
    variants: [{
      id: "gid://shopify/ProductVariant/53273193873795",
      availableForSale: true,
      quantityAvailable: null,
      price: { amount: "495.00", currencyCode: "EUR" }
    }]
  };
  shop.applyProductJsInventory(product, {
    variants: [{
      id: 53273193873795,
      inventory_management: "shopify",
      available: true
    }]
  });
  assert.equal(product.variants[0].quantityAvailable, null);
});

test("limitsForCartLines mappe variantId → max", async function () {
  var FIL = {
    handle: "fil-broder-1000",
    variantId: "gid://shopify/ProductVariant/8"
  };
  var fetchImpl = function (url, init) {
    var body = JSON.parse(init.body);
    assert.equal(body.query.indexOf("quantityAvailable") > -1, true);
    assert.equal(body.variables.handle, FIL.handle);
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({
          data: {
            product: {
              handle: FIL.handle,
              title: "Fil",
              variants: {
                edges: [{
                  node: {
                    id: FIL.variantId,
                    availableForSale: true,
                    quantityAvailable: 3,
                    price: { amount: "8.00", currencyCode: "EUR" }
                  }
                }]
              }
            }
          }
        });
      }
    });
  };
  var limits = await shop.limitsForCartLines(
    { myshopifyDomain: "x.myshopify.com", storefrontToken: "t", apiVersion: "2026-10" },
    [{ handle: FIL.handle, variantId: FIL.variantId }],
    fetchImpl,
    0
  );
  assert.equal(limits[FIL.variantId], 3);
});

test("limitsForCartLines omet le plafond si stock inconnu", async function () {
  var FIL = {
    handle: "surjeteuse-admire-1000-pfaff",
    variantId: "gid://shopify/ProductVariant/53273193873795"
  };
  var fetchImpl = function (url) {
    if (String(url).indexOf("/products/") >= 0 && String(url).indexOf(".js") >= 0) {
      return Promise.resolve({
        ok: true,
        json: function () {
          return Promise.resolve({
            variants: [{
              id: 53273193873795,
              inventory_management: "shopify",
              available: true
            }]
          });
        }
      });
    }
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({
          data: {
            product: {
              handle: FIL.handle,
              title: "Surjeteuse",
              variants: {
                edges: [{
                  node: {
                    id: FIL.variantId,
                    availableForSale: true,
                    quantityAvailable: null,
                    price: { amount: "495.00", currencyCode: "EUR" }
                  }
                }]
              }
            }
          }
        });
      }
    });
  };
  var limits = await shop.limitsForCartLines(
    {
      myshopifyDomain: "univers-de-danelyz.myshopify.com",
      publicDomain: "danelyz.com",
      storefrontToken: "t",
      apiVersion: "2026-10"
    },
    [{ handle: FIL.handle, variantId: FIL.variantId }],
    fetchImpl,
    0
  );
  assert.equal(Object.prototype.hasOwnProperty.call(limits, FIL.variantId), false);
});

test("maxQtyForVariant lit le stock product.js", async function () {
  var fetchImpl = function (url) {
    assert.equal(String(url).indexOf("/products/surjeteuse-admire-1000-pfaff.js") > -1, true);
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({
          variants: [{
            id: 53273193873795,
            available: true,
            inventory_management: "shopify",
            inventory_quantity: 3
          }]
        });
      }
    });
  };
  var max = await shop.maxQtyForVariant(
    { publicDomain: "danelyz.com" },
    "surjeteuse-admire-1000-pfaff",
    "gid://shopify/ProductVariant/53273193873795",
    fetchImpl
  );
  assert.equal(max, 3);
});

test("limitsForCartLines retombe sur product.js si quantityAvailable null", async function () {
  var FIL = {
    handle: "surjeteuse-admire-1000-pfaff",
    variantId: "gid://shopify/ProductVariant/53273193873795"
  };
  var fetchImpl = function (url, init) {
    if (String(url).indexOf("/products/") >= 0 && String(url).indexOf(".js") >= 0) {
      return Promise.resolve({
        ok: true,
        json: function () {
          return Promise.resolve({
            variants: [{
              id: 53273193873795,
              inventory_management: "shopify",
              inventory_quantity: 3
            }]
          });
        }
      });
    }
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({
          data: {
            product: {
              handle: FIL.handle,
              title: "Surjeteuse",
              variants: {
                edges: [{
                  node: {
                    id: FIL.variantId,
                    availableForSale: true,
                    quantityAvailable: null,
                    price: { amount: "495.00", currencyCode: "EUR" }
                  }
                }]
              }
            }
          },
          errors: [{ message: "Access denied for quantityAvailable field." }]
        });
      }
    });
  };
  var limits = await shop.limitsForCartLines(
    {
      myshopifyDomain: "univers-de-danelyz.myshopify.com",
      publicDomain: "danelyz.com",
      storefrontToken: "t",
      apiVersion: "2026-10"
    },
    [{ handle: FIL.handle, variantId: FIL.variantId }],
    fetchImpl,
    0
  );
  assert.equal(limits[FIL.variantId], 3);
});
