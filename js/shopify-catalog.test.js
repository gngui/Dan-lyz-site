const test = require("node:test");
const assert = require("node:assert/strict");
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
    { id: "gid://shopify/ProductVariant/2", availableForSale: true, price: { amount: "12.00", currencyCode: "EUR" } },
    { id: "gid://shopify/ProductVariant/3", availableForSale: true, price: { amount: "9.00", currencyCode: "EUR" } }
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
        { node: { id: "gid://shopify/ProductVariant/9", availableForSale: true, price: { amount: "5.40", currencyCode: "EUR" } } }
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
  var data = await shop.storefront(config, shop.PRODUCTS_QUERY, { query: "handle:kit-coupe-dor" }, fetchImpl);
  assert.deepEqual(data, { products: { edges: [] } });
  assert.equal(seen.url, "https://boutique.myshopify.com/api/2026-10/graphql.json");
  assert.equal(seen.options.method, "POST");
  assert.equal(seen.options.headers["X-Shopify-Storefront-Access-Token"], "public-token");
  assert.equal(shop.CART_MUTATION.indexOf("quantity: 1") > -1, true);
  await assert.rejects(function () {
    return shop.storefront(config, shop.PRODUCTS_QUERY, {}, function () {
      return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({}); } });
    });
  });
  await assert.rejects(function () {
    return shop.storefront(config, shop.PRODUCTS_QUERY, {}, function () {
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
  if (selector === ".out") return node.className === "out";
  if (selector === ".soon") return node.className === "soon";
  if (selector === ".t") return node.className === "t";
  if (selector === ".buyline") return node.className === "buyline";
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
    variants: [{ id: "gid://shopify/ProductVariant/4", availableForSale: true, price: { amount: "895.00", currencyCode: "EUR" } }]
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
