# Shopify Storefront Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Les articles à prix fixe lisent nom, description, prix, photo et disponibilité dans Shopify, et **Commander** ouvre le paiement Shopify d’une pièce.

**Architecture:** Une page statique garde chaque article à sa place, marqué par `data-handle`. `js/shopify-catalog.js` expose des fonctions pures (prix, variant, URL, réessais, requête Storefront) et met à jour le DOM. Le token public et les domaines sont dans `js/shopify-config.js`. Sans JavaScript, ou après trois échecs, le lien va sur la fiche produit Shopify. La formation, la broderie à façon et la Viking au tarif sur demande restent sur WhatsApp.

**Tech Stack:** HTML statique, JavaScript sans framework, API Storefront GraphQL `2026-10`, tests `node --test`.

## Global Constraints

- API : `POST https://{myshopifyDomain}/api/2026-10/graphql.json`, en-tête `X-Shopify-Storefront-Access-Token`.
- `apiVersion` vaut `2026-10`.
- Token Storefront public seulement. Aucune clé Admin dans un fichier, un log ou la page.
- Description écrite avec `textContent`. Ne pas injecter `descriptionHtml` ni utiliser `innerHTML`.
- Prix du premier variant `availableForSale`, formaté par `Intl.NumberFormat("fr-FR", { style: "currency", currency })`, espaces insécables ramenés à un espace normal.
- Quantité de paiement : 1.
- Trois essais au total, espacés d’une seconde. Pas de quatrième appel.
- `checkoutUrl` acceptée seulement en `https` et seulement si l’hôte est `myshopifyDomain`, `publicDomain` ou `checkout.shopify.com`.
- Handle accepté : `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
- Libellés visibles : `Commander`, `Connexion…`, `Épuisé`, `Indisponible`.
- Ne pas afficher le nombre d’unités restantes.
- Ne pas créer de panier multi-articles.
- Ne pas ajouter `data-handle` à la Viking Emerald 118, à la broderie à façon, à la formation, au formulaire, ni au bouton WhatsApp flottant.

## File Structure

- `js/shopify-catalog.js` — fonctions pures, mise à jour du DOM, chargement. Export CommonJS et global `DanelyzShopify`.
- `js/shopify-catalog.test.js` — tests `node --test` des fonctions pures et de `loadCatalog` sur un faux document.
- `js/shopify-config.js` — `myshopifyDomain`, `publicDomain`, `storefrontToken`, `apiVersion`.
- `index.html` — `data-handle` et `data-buy` sur les 38 articles à prix fixe, scripts en fin de page.
- `js/stamp-handles.js` — script lancé une fois pour marquer `index.html`, puis supprimé dans la même tâche.

---

### Task 1: Prix, handle et adresses

**Files:**
- Create: `js/shopify-catalog.js`
- Test: `js/shopify-catalog.test.js`

**Interfaces:**
- Consumes: rien
- Produces:
  - `formatPrice(amount: string | number, currencyCode: string) -> string`
  - `isValidHandle(handle: string) -> boolean`
  - `productPageUrl(publicDomain: string, handle: string) -> string`
  - `isAllowedCheckoutUrl(url: string, myshopifyDomain: string, publicDomain: string) -> boolean`

- [ ] **Step 1: Write the failing test**

Créer `js/shopify-catalog.test.js` :

```javascript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test js/shopify-catalog.test.js`

Expected: FAIL, `Cannot find module './shopify-catalog'`

- [ ] **Step 3: Write minimal implementation**

Créer `js/shopify-catalog.js` :

```javascript
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DanelyzShopify = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var HANDLE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  function formatPrice(amount, currencyCode) {
    var formatted = new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: currencyCode
    }).format(Number(amount));
    return formatted.replace(/\u202f/g, " ").replace(/\u00a0/g, " ");
  }

  function isValidHandle(handle) {
    return typeof handle === "string" && HANDLE.test(handle);
  }

  function productPageUrl(publicDomain, handle) {
    if (!isValidHandle(handle)) throw new Error("invalid handle");
    return "https://" + publicDomain + "/products/" + handle;
  }

  function isAllowedCheckoutUrl(url, myshopifyDomain, publicDomain) {
    var parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      return false;
    }
    if (parsed.protocol !== "https:") return false;
    return parsed.host === myshopifyDomain
      || parsed.host === publicDomain
      || parsed.host === "checkout.shopify.com";
  }

  return {
    formatPrice: formatPrice,
    isValidHandle: isValidHandle,
    productPageUrl: productPageUrl,
    isAllowedCheckoutUrl: isAllowedCheckoutUrl
  };
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test js/shopify-catalog.test.js`

Expected: PASS, 4 tests, 0 failed

- [ ] **Step 5: Commit**

```powershell
git add js/shopify-catalog.js js/shopify-catalog.test.js
git commit -m "Ajoute le format de prix et le contrôle des adresses Shopify."
```

---

### Task 2: Variant disponible

**Files:**
- Modify: `js/shopify-catalog.js`
- Test: `js/shopify-catalog.test.js`

**Interfaces:**
- Consumes: l’objet exporté par la tâche 1
- Produces: `pickVariant(variants: Array<{id: string, availableForSale: boolean, price: {amount: string, currencyCode: string}}> | unknown) -> object | null`

- [ ] **Step 1: Write the failing test**

Ajouter à `js/shopify-catalog.test.js` :

```javascript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test js/shopify-catalog.test.js`

Expected: FAIL, `shop.pickVariant is not a function`

- [ ] **Step 3: Write minimal implementation**

Dans la factory de `js/shopify-catalog.js`, ajouter :

```javascript
  function pickVariant(variants) {
    if (!Array.isArray(variants)) return null;
    for (var i = 0; i < variants.length; i++) {
      if (variants[i] && variants[i].availableForSale) return variants[i];
    }
    return null;
  }
```

Ajouter `pickVariant: pickVariant` dans l’objet retourné.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test js/shopify-catalog.test.js`

Expected: PASS, 5 tests, 0 failed

- [ ] **Step 5: Commit**

```powershell
git add js/shopify-catalog.js js/shopify-catalog.test.js
git commit -m "Choisit le premier variant Shopify encore en vente."
```

---

### Task 3: Trois essais

**Files:**
- Modify: `js/shopify-catalog.js`
- Test: `js/shopify-catalog.test.js`

**Interfaces:**
- Consumes: l’objet exporté par les tâches 1 et 2
- Produces: `withRetries(fn: () -> Promise<any>, attempts: number, delayMs: number) -> Promise<any>`

- [ ] **Step 1: Write the failing test**

Ajouter à `js/shopify-catalog.test.js` :

```javascript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test js/shopify-catalog.test.js`

Expected: FAIL, `shop.withRetries is not a function`

- [ ] **Step 3: Write minimal implementation**

Dans la factory :

```javascript
  function wait(ms) {
    if (!ms) return Promise.resolve();
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function withRetries(fn, attempts, delayMs) {
    var lastError;
    var attempt = 0;
    function run() {
      attempt += 1;
      return Promise.resolve()
        .then(fn)
        .catch(function (error) {
          lastError = error;
          if (attempt >= attempts) throw lastError;
          return wait(delayMs).then(run);
        });
    }
    return run();
  }
```

Ajouter `withRetries: withRetries` dans l’objet retourné. Ne pas exporter `wait`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test js/shopify-catalog.test.js`

Expected: PASS, 7 tests, 0 failed

- [ ] **Step 5: Commit**

```powershell
git add js/shopify-catalog.js js/shopify-catalog.test.js
git commit -m "Limite les appels Shopify à trois essais."
```

---

### Task 4: Lecture des produits et création du panier

**Files:**
- Modify: `js/shopify-catalog.js`
- Test: `js/shopify-catalog.test.js`

**Interfaces:**
- Consumes: `withRetries`, `isValidHandle`
- Produces:
  - `normalizeProduct(node) -> { handle, title, description, imageUrl, imageAlt, variants }`
  - `storefront(config, query, variables, fetchImpl) -> Promise<data>`
  - `checkoutUrlFromCart(data) -> string` (lève si `userErrors` ou URL absente)
  - `PRODUCTS_QUERY` (chaîne GraphQL)
  - `CART_MUTATION` (chaîne GraphQL, `cartCreate`, `quantity: 1`)

`config` est `{ myshopifyDomain, publicDomain, storefrontToken, apiVersion }`.

- [ ] **Step 1: Write the failing test**

Ajouter à `js/shopify-catalog.test.js` :

```javascript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test js/shopify-catalog.test.js`

Expected: FAIL, `shop.normalizeProduct is not a function`

- [ ] **Step 3: Write minimal implementation**

Ajouter dans la factory :

```javascript
  var PRODUCTS_QUERY = "query Products($query: String!) { products(first: 50, query: $query) { edges { node { handle title description featuredImage { url altText } variants(first: 20) { edges { node { id availableForSale price { amount currencyCode } } } } } } } }";

  var CART_MUTATION = "mutation CartCreate($variantId: ID!) { cartCreate(input: { lines: [{ merchandiseId: $variantId, quantity: 1 }] }) { cart { checkoutUrl } userErrors { message } } }";

  function normalizeProduct(node) {
    var edges = node.variants && node.variants.edges ? node.variants.edges : [];
    return {
      handle: node.handle,
      title: node.title,
      description: node.description || "",
      imageUrl: node.featuredImage && node.featuredImage.url,
      imageAlt: (node.featuredImage && node.featuredImage.altText) || node.title,
      variants: edges.map(function (edge) { return edge.node; })
    };
  }

  function storefront(config, query, variables, fetchImpl) {
    return fetchImpl(
      "https://" + config.myshopifyDomain + "/api/" + config.apiVersion + "/graphql.json",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "X-Shopify-Storefront-Access-Token": config.storefrontToken
        },
        body: JSON.stringify({ query: query, variables: variables })
      }
    ).then(function (response) {
      if (!response.ok) throw new Error("http " + response.status);
      return response.json();
    }).then(function (body) {
      if (!body || !body.data) throw new Error("no data");
      return body.data;
    });
  }

  function checkoutUrlFromCart(data) {
    var payload = data && data.cartCreate;
    if (!payload) throw new Error("no cart");
    if (payload.userErrors && payload.userErrors.length) throw new Error("userErrors");
    if (!payload.cart || !payload.cart.checkoutUrl) throw new Error("no checkout");
    return payload.cart.checkoutUrl;
  }
```

Exporter `normalizeProduct`, `storefront`, `checkoutUrlFromCart`, `PRODUCTS_QUERY`, `CART_MUTATION`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test js/shopify-catalog.test.js`

Expected: PASS, 10 tests, 0 failed

- [ ] **Step 5: Commit**

```powershell
git add js/shopify-catalog.js js/shopify-catalog.test.js
git commit -m "Lit les produits Shopify et prépare le panier d'une pièce."
```

---

### Task 5: Mise à jour d’une fiche

**Files:**
- Modify: `js/shopify-catalog.js`
- Test: `js/shopify-catalog.test.js`

**Interfaces:**
- Consumes: `formatPrice`, `pickVariant`, `productPageUrl`
- Produces: `applyProduct(article: Element, product: objet normalizeProduct, publicDomain: string) -> void`

Règles DOM :

- Titre : `h3`, sinon `.t > b`, sinon `h2`.
- Description non vide : écrire dans `p.lead` ou `.body > p`. S’il n’y a pas de paragraphe, créer un `p` dans `.t` avant `.pr`. Retirer `ul.specs` de cet emplacement.
- Description vide : laisser le paragraphe et `ul.specs`.
- Image : si `imageUrl` commence par `https://`, remplacer `src` et `alt` (`imageAlt`, sinon le titre). Sinon garder la photo HTML.
- Variant disponible : prix dans `.tarif`, sinon `.pr`. Lien `[data-buy]` : `href` fiche produit et `data-variant-id`. S’il n’y a pas de lien, le créer avec la classe `btn btn-teal` dans `.buyline`, sinon la classe `more` dans `.t`, texte `Commander`. Retirer `.out` et `.soon`.
- Aucun variant disponible : retirer `[data-buy]`. Ajouter `<span class="out">Épuisé</span>` au début de `.t` ou `.buyline` s’il n’existe pas. Si `.soon` existe, son texte devient `Indisponible`.

- [ ] **Step 1: Write the failing test**

Ajouter ce faux élément et ces tests à `js/shopify-catalog.test.js` :

```javascript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test js/shopify-catalog.test.js`

Expected: FAIL, `shop.applyProduct is not a function`

- [ ] **Step 3: Write minimal implementation**

Ajouter cette fonction dans la factory et `applyProduct: applyProduct` dans l’objet retourné :

```javascript
  function applyProduct(article, product, publicDomain) {
    var titleEl = article.querySelector("h3") || article.querySelector(".t > b") || article.querySelector("h2");
    if (titleEl) titleEl.textContent = product.title;

    if (product.description) {
      var paragraph = article.querySelector("p.lead") || article.querySelector(".body > p");
      if (!paragraph) {
        paragraph = article.ownerDocument.createElement("p");
        var slot = article.querySelector(".t");
        if (slot) slot.insertBefore(paragraph, article.querySelector(".pr"));
      }
      paragraph.textContent = product.description;
      var specs = article.querySelector("ul.specs");
      if (specs) specs.remove();
    }

    var img = article.querySelector("img");
    if (img && typeof product.imageUrl === "string" && product.imageUrl.indexOf("https://") === 0) {
      img.src = product.imageUrl;
      img.alt = product.imageAlt || product.title;
    }

    var variant = pickVariant(product.variants);
    var priceEl = article.querySelector(".tarif") || article.querySelector(".pr");
    var buy = article.querySelector("[data-buy]");
    if (!variant) {
      if (buy) buy.remove();
      if (!article.querySelector(".out")) {
        var badge = article.ownerDocument.createElement("span");
        badge.className = "out";
        badge.textContent = "Épuisé";
        var host = article.querySelector(".t") || article.querySelector(".buyline") || article;
        host.insertBefore(badge, host.firstChild);
      }
      var soon = article.querySelector(".soon");
      if (soon) soon.textContent = "Indisponible";
      return;
    }

    if (priceEl) priceEl.textContent = formatPrice(variant.price.amount, variant.price.currencyCode);
    if (!buy) {
      buy = article.ownerDocument.createElement("a");
      var buyline = article.querySelector(".buyline");
      if (buyline) {
        buy.className = "btn btn-teal";
        buyline.appendChild(buy);
      } else {
        buy.className = "more";
        var small = article.querySelector(".t");
        if (small) small.appendChild(buy);
      }
      buy.textContent = "Commander";
      buy.setAttribute("data-buy", "");
    }
    buy.href = productPageUrl(publicDomain, product.handle);
    buy.setAttribute("data-variant-id", variant.id);
    var out = article.querySelector(".out");
    if (out) out.remove();
    var soonOn = article.querySelector(".soon");
    if (soonOn) soonOn.remove();
  }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test js/shopify-catalog.test.js`

Expected: PASS, 12 tests, 0 failed

- [ ] **Step 5: Commit**

```powershell
git add js/shopify-catalog.js js/shopify-catalog.test.js
git commit -m "Met à jour une fiche avec le texte, le prix et le stock Shopify."
```

---

### Task 6: Chargement de la page

**Files:**
- Modify: `js/shopify-catalog.js`
- Test: `js/shopify-catalog.test.js`

**Interfaces:**
- Consumes: `storefront`, `normalizeProduct`, `applyProduct`, `withRetries`, `checkoutUrlFromCart`, `isAllowedCheckoutUrl`, `productPageUrl`, `isValidHandle`, `PRODUCTS_QUERY`, `CART_MUTATION`
- Produces: `loadCatalog(doc, config, fetchImpl, delayMs?: number) -> Promise<void>` — `delayMs` vaut `1000` quand il est omis.

Comportement :

1. Pour chaque `[data-handle]` valide, poser tout de suite le `href` de `[data-buy]` sur la fiche produit si `publicDomain` est non vide.
2. Si `myshopifyDomain` ou `storefrontToken` est vide, s’arrêter là.
3. Une requête `PRODUCTS_QUERY` dont la variable `query` est `handle:a OR handle:b` pour les handles valides, enveloppée dans `withRetries(..., 3, delayMs)`.
4. Produit trouvé : `applyProduct`, puis un clic sur `[data-buy]` empêche la navigation immédiate, affiche `Connexion…`, ignore un second clic, appelle `CART_MUTATION` via `storefront` dans `withRetries(..., 3, delayMs)`, et assigne `doc.defaultView.location` à `checkoutUrl` si elle est autorisée, sinon à `buy.href`.
5. Après trois échecs du panier : le texte du lien redevient celui d’avant le clic, `data-busy` est retiré, puis `window.location.assign(buy.href)`.
6. Requête produits échouée trois fois : garder le HTML, le `href` reste la fiche produit.
7. Réponse réussie sans ce handle : ne pas réessayer, garder le HTML, `href` fiche produit.
8. Ne rien écrire dans `console`.

Le clic est branché avec `addEventListener`. `window` est `doc.defaultView`.

- [ ] **Step 1: Write the failing test**

Ajouter ces tests. Ils réutilisent `el` de la tâche 5. Le quatrième argument `0` évite d’attendre une seconde dans les tests ; l’appel de la page, lui, omet cet argument.

```javascript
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
          products: {
            edges: [{
              node: {
                handle: "kit-coupe-dor",
                title: "Kit Coupe d'Or",
                description: "Méthode",
                featuredImage: null,
                variants: { edges: [{ node: { id: "gid://shopify/ProductVariant/7", availableForSale: true, price: { amount: "190.00", currencyCode: "EUR" } } }] }
              }
            }]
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test js/shopify-catalog.test.js`

Expected: FAIL, `shop.loadCatalog is not a function`

- [ ] **Step 3: Write minimal implementation**

Ajouter `bindBuy` et `loadCatalog` dans la factory. Exporter seulement `loadCatalog`.

```javascript
  function bindBuy(buy, config, fetchImpl, delayMs, view) {
    if (buy.getAttribute("data-bound") === "1") return;
    buy.setAttribute("data-bound", "1");
    buy.addEventListener("click", function (event) {
      var variantId = buy.getAttribute("data-variant-id");
      if (!variantId || !config.storefrontToken) return;
      event.preventDefault();
      if (buy.getAttribute("data-busy") === "1") return;
      var label = buy.textContent;
      buy.setAttribute("data-busy", "1");
      buy.textContent = "Connexion…";
      withRetries(function () {
        return storefront(config, CART_MUTATION, { variantId: variantId }, fetchImpl).then(checkoutUrlFromCart);
      }, 3, delayMs).then(function (url) {
        var dest = isAllowedCheckoutUrl(url, config.myshopifyDomain, config.publicDomain) ? url : buy.href;
        view.location.assign(dest);
      }).catch(function () {
        buy.textContent = label;
        buy.removeAttribute("data-busy");
        view.location.assign(buy.href);
      });
    });
  }

  function loadCatalog(doc, config, fetchImpl, delayMs) {
    if (delayMs === undefined) delayMs = 1000;
    var view = doc.defaultView;
    var articles = Array.prototype.slice.call(doc.querySelectorAll("[data-handle]"));
    articles.forEach(function (article) {
      var handle = article.getAttribute("data-handle");
      var buy = article.querySelector("[data-buy]");
      if (buy && isValidHandle(handle) && config.publicDomain) {
        buy.href = productPageUrl(config.publicDomain, handle);
        bindBuy(buy, config, fetchImpl, delayMs, view);
      }
    });
    if (!config.myshopifyDomain || !config.storefrontToken) return Promise.resolve();
    var handles = [];
    articles.forEach(function (article) {
      var handle = article.getAttribute("data-handle");
      if (isValidHandle(handle)) handles.push(handle);
    });
    if (!handles.length) return Promise.resolve();
    return withRetries(function () {
      return storefront(config, PRODUCTS_QUERY, {
        query: handles.map(function (handle) { return "handle:" + handle; }).join(" OR ")
      }, fetchImpl);
    }, 3, delayMs).then(function (data) {
      var byHandle = {};
      var edges = data.products && data.products.edges ? data.products.edges : [];
      edges.forEach(function (edge) {
        var product = normalizeProduct(edge.node);
        byHandle[product.handle] = product;
      });
      articles.forEach(function (article) {
        var product = byHandle[article.getAttribute("data-handle")];
        if (!product) return;
        applyProduct(article, product, config.publicDomain);
        var buy = article.querySelector("[data-buy]");
        if (buy) bindBuy(buy, config, fetchImpl, delayMs, view);
      });
    }).catch(function () {
      return undefined;
    });
  }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test js/shopify-catalog.test.js`

Expected: PASS, 17 tests, 0 failed

- [ ] **Step 5: Commit**

```powershell
git add js/shopify-catalog.js js/shopify-catalog.test.js
git commit -m "Charge le catalogue Shopify et envoie Commander vers le paiement."
```

---

### Task 7: Configuration

**Files:**
- Create: `js/shopify-config.js`

**Interfaces:**
- Consumes: rien
- Produces: global `DanelyzShopifyConfig` avec les clés `myshopifyDomain`, `publicDomain`, `storefrontToken`, `apiVersion`

- [ ] **Step 1: Write the config file**

Créer `js/shopify-config.js` :

```javascript
var DanelyzShopifyConfig = {
  myshopifyDomain: "",
  publicDomain: "",
  storefrontToken: "",
  apiVersion: "2026-10"
};
```

Si le propriétaire a déjà donné les trois valeurs dans la conversation, les écrire ici à la place des chaînes vides. `myshopifyDomain` se termine par `.myshopify.com`. `publicDomain` est le même hôte, ou le domaine personnalisé, sans `https://`. `storefrontToken` est le token public Storefront, pas la clé Admin.

- [ ] **Step 2: Vérifier qu’aucune clé Admin n’est présente**

Run: `rg -n "shpat_|admin" js/shopify-config.js`

Expected: aucune ligne

- [ ] **Step 3: Commit**

```powershell
git add js/shopify-config.js
git commit -m "Ajoute la configuration publique Storefront."
```

Ne pas committer si `storefrontToken` contient une clé Admin. Une chaîne vide ou un token Storefront public peut être commitée.

---

### Task 8: Marquer les 38 articles

**Files:**
- Create: `js/stamp-handles.js`
- Modify: `index.html`
- Delete after a successful run: `js/stamp-handles.js`
- Test: `js/shopify-catalog.test.js`

**Interfaces:**
- Consumes: `isValidHandle` n’est pas requis ici. Le script lit `publicDomain` dans `js/shopify-config.js`.
- Produces: `index.html` avec 38 `data-handle`, des liens `data-buy` vers `https://{publicDomain}/products/{handle}`, et plus aucun `data-wa` sur ces liens.

Les 38 entrées, dans cet ordre, sont exactement :

| handle | marker | data-wa à retirer |
| --- | --- | --- |
| elna-experience-530 | `data-wa="Bonjour, la machine Elna eXperience 530 à 895 € m'intéresse. Est-elle disponible ?"` | même texte |
| pfaff-admire-1000 | `data-wa="Bonjour, la surjeteuse Pfaff Admire 1000 à 495 € m'intéresse. Est-elle disponible ?"` | même texte |
| couteau-rotatif-gris-45-mm | `data-wa="Bonjour, je souhaite le couteau rotatif gris 45 mm à 32 €."` | même texte |
| ciseaux-cranteurs-gauchers | `data-wa="Bonjour, je souhaite les ciseaux cranteurs gauchers à 32 €."` | même texte |
| couteau-rotatif-jaune-45-mm | `data-wa="Bonjour, je souhaite le couteau rotatif jaune 45 mm à 24,90 €."` | même texte |
| ciseaux-de-coupe-18-cm | `data-wa="Bonjour, je souhaite les ciseaux de coupe 18 cm à 15,90 €."` | même texte |
| boite-epingles-aimantee-rose | `data-wa="Bonjour, je souhaite la boîte à épingles aimantée rose à 14,90 €."` | même texte |
| boite-epingles-aimantee | `data-wa="Bonjour, je souhaite la boîte à épingles aimantée à 14,90 €."` | même texte |
| epingles-laiton-105 | `data-wa="Bonjour, je souhaite les épingles laiton n°105 à 8 €."` | même texte |
| epingles-tete-de-verre | `data-wa="Bonjour, je souhaite les épingles tête de verre à 6,90 €."` | même texte |
| epingles-acier-trempe-6 | `data-wa="Bonjour, je souhaite les épingles acier trempé n°6 à 5,70 €."` | même texte |
| trousse-couture-singer | `data-wa="Bonjour, je souhaite la trousse de couture Singer à 38,90 €."` | même texte |
| bobineur-canettes-pfaff | `data-wa="Bonjour, je souhaite le bobineur pour canettes Pfaff à 35,70 €."` | même texte |
| papier-carbone-burda | `data-wa="Bonjour, je souhaite le papier carbone Burda à 14,90 €."` | même texte |
| aiguilles-coudre-longues-9 | `data-wa="Bonjour, je souhaite les aiguilles à coudre longues n°9 à 4,05 €."` | même texte |
| cordon-elastique-gris | `data-wa="Bonjour, je souhaite le cordon élastique gris 2,5 mm à 2,50 €."` | même texte |
| mannequin-taille-s | `<b>Mannequin taille S</b>` | aucun |
| mannequin-taille-m | `<b>Mannequin taille M</b>` | aucun |
| coffret-fils-18 | `data-wa="Bonjour, je souhaite le coffret de 18 bobines de fil à broder à 52 €."` | même texte |
| fil-canette-bobbinfil | `data-wa="Bonjour, je souhaite le fil de canette Bobbinfil 10000 m à 25,90 €."` | même texte |
| coffret-fils-8 | `data-wa="Bonjour, je souhaite le coffret de 8 bobines de fil à broder à 18 €."` | même texte |
| fil-broder-5000 | `data-wa="Bonjour, je souhaite le fil à broder 5000 m à 12 €."` | même texte |
| fil-broder-1000 | `data-wa="Bonjour, je souhaite le fil à broder 1000 m à 8 €."` | même texte |
| fil-isacor-1000 | `data-wa="Bonjour, je souhaite le fil Isacor 1000 m à 5,40 €."` | même texte |
| aiguilles-machine-70 | `data-wa="Bonjour, je souhaite le lot de 5 aiguilles n°70 à 6 €."` | même texte |
| aiguilles-machine-80 | `data-wa="Bonjour, je souhaite le lot de 5 aiguilles n°80 à 6 €."` | même texte |
| aiguilles-madeira-75 | `data-wa="Bonjour, je souhaite les aiguilles Madeira n°75 à 5,70 €."` | même texte |
| ciseaux-broder-applique | `data-wa="Bonjour, je souhaite les ciseaux à broder appliqué à 28 €."` | même texte |
| ciseaux-broderie-incurves | `data-wa="Bonjour, je souhaite les ciseaux de broderie incurvés à 15,60 €."` | même texte |
| ciseaux-broderie-petit | `data-wa="Bonjour, je souhaite les petits ciseaux de broderie à 12 €."` | même texte |
| non-tisse | `data-wa="Bonjour, je souhaite le non-tissé à 18 €."` | même texte |
| stabilisateur-avalon-fin | `data-wa="Bonjour, je souhaite le stabilisateur Avalon Fin à 18 €."` | même texte |
| stabilisateur-avalon-strong | `data-wa="Bonjour, je souhaite le stabilisateur Avalon Strong à 18 €."` | même texte |
| motifs-broder-12 | `data-wa="Bonjour, je souhaite les 12 motifs à broder à 8 €."` | même texte |
| kit-coupe-dor | `>Le Kit Coupe d'Or</h2>` | `Bonjour, le Kit Coupe d'Or m'intéresse.` |
| presse-domena-sp8000 | `data-wa="Bonjour, je souhaite la presse à repasser Domena SP8000 à 995 €."` | même texte |
| turbine-glaces-domo | `data-wa="Bonjour, je souhaite la turbine à glaces Domo à 495 €."` | même texte |
| extracteur-jus-domo | `data-wa="Bonjour, je souhaite l'extracteur de jus Domo à 295 €."` | même texte |

- [ ] **Step 1: Write the failing test**

Ajouter ce test à `js/shopify-catalog.test.js` :

```javascript
test("index.html marque les 38 articles à prix fixe", function () {
  var html = require("fs").readFileSync("index.html", "utf8");
  var handles = html.match(/data-handle="/g) || [];
  assert.equal(handles.length, 38);
  assert.equal(html.indexOf('data-handle="kit-coupe-dor"') > -1, true);
  assert.equal(html.indexOf('data-handle="mannequin-taille-s"') > -1, true);
  assert.equal(html.indexOf('data-handle="elna-experience-530"') > -1, true);
  assert.equal(html.indexOf('data-wa="Bonjour, la machine Elna') === -1, true);
  assert.equal(html.indexOf('data-wa="Bonjour, la Husqvarna Viking Emerald 118') > -1, true);
  assert.equal(html.indexOf('data-wa="Bonjour, j\'aimerais un devis pour une broderie.') > -1, true);
  assert.equal(html.indexOf("data-wa=\"Bonjour, je souhaite réserver ma place") > -1, true);
  var kitAt = html.indexOf('data-handle="kit-coupe-dor"');
  var after = html.slice(kitAt, kitAt + 1500);
  assert.equal(after.indexOf("data-buy") > -1, true);
  assert.equal(after.indexOf("/products/kit-coupe-dor") > -1, true);
  assert.equal(html.indexOf("shpat_") === -1, true);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test js/shopify-catalog.test.js`

Expected: FAIL, les `data-handle` sont absents

- [ ] **Step 3: Write and run the stamp**

Si `publicDomain` est une chaîne vide dans `js/shopify-config.js`, arrêter cette tâche et demander au propriétaire `myshopifyDomain`, `publicDomain` et le token Storefront public. Les écrire dans la config, puis continuer.

Créer `js/stamp-handles.js` avec le tableau complet des 38 entrées et la fonction suivante, puis le lancer. `wa` vide veut dire qu’il n’y a pas de lien à transformer (les deux mannequins).

```javascript
var fs = require("fs");

var ENTRIES = [
  ["elna-experience-530", "data-wa=\"Bonjour, la machine Elna eXperience 530 à 895 € m'intéresse. Est-elle disponible ?\"", "Bonjour, la machine Elna eXperience 530 à 895 € m'intéresse. Est-elle disponible ?"],
  ["pfaff-admire-1000", "data-wa=\"Bonjour, la surjeteuse Pfaff Admire 1000 à 495 € m'intéresse. Est-elle disponible ?\"", "Bonjour, la surjeteuse Pfaff Admire 1000 à 495 € m'intéresse. Est-elle disponible ?"],
  ["couteau-rotatif-gris-45-mm", "data-wa=\"Bonjour, je souhaite le couteau rotatif gris 45 mm à 32 €.\"", "Bonjour, je souhaite le couteau rotatif gris 45 mm à 32 €."],
  ["ciseaux-cranteurs-gauchers", "data-wa=\"Bonjour, je souhaite les ciseaux cranteurs gauchers à 32 €.\"", "Bonjour, je souhaite les ciseaux cranteurs gauchers à 32 €."],
  ["couteau-rotatif-jaune-45-mm", "data-wa=\"Bonjour, je souhaite le couteau rotatif jaune 45 mm à 24,90 €.\"", "Bonjour, je souhaite le couteau rotatif jaune 45 mm à 24,90 €."],
  ["ciseaux-de-coupe-18-cm", "data-wa=\"Bonjour, je souhaite les ciseaux de coupe 18 cm à 15,90 €.\"", "Bonjour, je souhaite les ciseaux de coupe 18 cm à 15,90 €."],
  ["boite-epingles-aimantee-rose", "data-wa=\"Bonjour, je souhaite la boîte à épingles aimantée rose à 14,90 €.\"", "Bonjour, je souhaite la boîte à épingles aimantée rose à 14,90 €."],
  ["boite-epingles-aimantee", "data-wa=\"Bonjour, je souhaite la boîte à épingles aimantée à 14,90 €.\"", "Bonjour, je souhaite la boîte à épingles aimantée à 14,90 €."],
  ["epingles-laiton-105", "data-wa=\"Bonjour, je souhaite les épingles laiton n°105 à 8 €.\"", "Bonjour, je souhaite les épingles laiton n°105 à 8 €."],
  ["epingles-tete-de-verre", "data-wa=\"Bonjour, je souhaite les épingles tête de verre à 6,90 €.\"", "Bonjour, je souhaite les épingles tête de verre à 6,90 €."],
  ["epingles-acier-trempe-6", "data-wa=\"Bonjour, je souhaite les épingles acier trempé n°6 à 5,70 €.\"", "Bonjour, je souhaite les épingles acier trempé n°6 à 5,70 €."],
  ["trousse-couture-singer", "data-wa=\"Bonjour, je souhaite la trousse de couture Singer à 38,90 €.\"", "Bonjour, je souhaite la trousse de couture Singer à 38,90 €."],
  ["bobineur-canettes-pfaff", "data-wa=\"Bonjour, je souhaite le bobineur pour canettes Pfaff à 35,70 €.\"", "Bonjour, je souhaite le bobineur pour canettes Pfaff à 35,70 €."],
  ["papier-carbone-burda", "data-wa=\"Bonjour, je souhaite le papier carbone Burda à 14,90 €.\"", "Bonjour, je souhaite le papier carbone Burda à 14,90 €."],
  ["aiguilles-coudre-longues-9", "data-wa=\"Bonjour, je souhaite les aiguilles à coudre longues n°9 à 4,05 €.\"", "Bonjour, je souhaite les aiguilles à coudre longues n°9 à 4,05 €."],
  ["cordon-elastique-gris", "data-wa=\"Bonjour, je souhaite le cordon élastique gris 2,5 mm à 2,50 €.\"", "Bonjour, je souhaite le cordon élastique gris 2,5 mm à 2,50 €."],
  ["mannequin-taille-s", "<b>Mannequin taille S</b>", ""],
  ["mannequin-taille-m", "<b>Mannequin taille M</b>", ""],
  ["coffret-fils-18", "data-wa=\"Bonjour, je souhaite le coffret de 18 bobines de fil à broder à 52 €.\"", "Bonjour, je souhaite le coffret de 18 bobines de fil à broder à 52 €."],
  ["fil-canette-bobbinfil", "data-wa=\"Bonjour, je souhaite le fil de canette Bobbinfil 10000 m à 25,90 €.\"", "Bonjour, je souhaite le fil de canette Bobbinfil 10000 m à 25,90 €."],
  ["coffret-fils-8", "data-wa=\"Bonjour, je souhaite le coffret de 8 bobines de fil à broder à 18 €.\"", "Bonjour, je souhaite le coffret de 8 bobines de fil à broder à 18 €."],
  ["fil-broder-5000", "data-wa=\"Bonjour, je souhaite le fil à broder 5000 m à 12 €.\"", "Bonjour, je souhaite le fil à broder 5000 m à 12 €."],
  ["fil-broder-1000", "data-wa=\"Bonjour, je souhaite le fil à broder 1000 m à 8 €.\"", "Bonjour, je souhaite le fil à broder 1000 m à 8 €."],
  ["fil-isacor-1000", "data-wa=\"Bonjour, je souhaite le fil Isacor 1000 m à 5,40 €.\"", "Bonjour, je souhaite le fil Isacor 1000 m à 5,40 €."],
  ["aiguilles-machine-70", "data-wa=\"Bonjour, je souhaite le lot de 5 aiguilles n°70 à 6 €.\"", "Bonjour, je souhaite le lot de 5 aiguilles n°70 à 6 €."],
  ["aiguilles-machine-80", "data-wa=\"Bonjour, je souhaite le lot de 5 aiguilles n°80 à 6 €.\"", "Bonjour, je souhaite le lot de 5 aiguilles n°80 à 6 €."],
  ["aiguilles-madeira-75", "data-wa=\"Bonjour, je souhaite les aiguilles Madeira n°75 à 5,70 €.\"", "Bonjour, je souhaite les aiguilles Madeira n°75 à 5,70 €."],
  ["ciseaux-broder-applique", "data-wa=\"Bonjour, je souhaite les ciseaux à broder appliqué à 28 €.\"", "Bonjour, je souhaite les ciseaux à broder appliqué à 28 €."],
  ["ciseaux-broderie-incurves", "data-wa=\"Bonjour, je souhaite les ciseaux de broderie incurvés à 15,60 €.\"", "Bonjour, je souhaite les ciseaux de broderie incurvés à 15,60 €."],
  ["ciseaux-broderie-petit", "data-wa=\"Bonjour, je souhaite les petits ciseaux de broderie à 12 €.\"", "Bonjour, je souhaite les petits ciseaux de broderie à 12 €."],
  ["non-tisse", "data-wa=\"Bonjour, je souhaite le non-tissé à 18 €.\"", "Bonjour, je souhaite le non-tissé à 18 €."],
  ["stabilisateur-avalon-fin", "data-wa=\"Bonjour, je souhaite le stabilisateur Avalon Fin à 18 €.\"", "Bonjour, je souhaite le stabilisateur Avalon Fin à 18 €."],
  ["stabilisateur-avalon-strong", "data-wa=\"Bonjour, je souhaite le stabilisateur Avalon Strong à 18 €.\"", "Bonjour, je souhaite le stabilisateur Avalon Strong à 18 €."],
  ["motifs-broder-12", "data-wa=\"Bonjour, je souhaite les 12 motifs à broder à 8 €.\"", "Bonjour, je souhaite les 12 motifs à broder à 8 €."],
  ["kit-coupe-dor", ">Le Kit Coupe d'Or</h2>", "Bonjour, le Kit Coupe d'Or m'intéresse."],
  ["presse-domena-sp8000", "data-wa=\"Bonjour, je souhaite la presse à repasser Domena SP8000 à 995 €.\"", "Bonjour, je souhaite la presse à repasser Domena SP8000 à 995 €."],
  ["turbine-glaces-domo", "data-wa=\"Bonjour, je souhaite la turbine à glaces Domo à 495 €.\"", "Bonjour, je souhaite la turbine à glaces Domo à 495 €."],
  ["extracteur-jus-domo", "data-wa=\"Bonjour, je souhaite l'extracteur de jus Domo à 295 €.\"", "Bonjour, je souhaite l'extracteur de jus Domo à 295 €."]
];

var configSrc = fs.readFileSync("js/shopify-config.js", "utf8");
var domain = (configSrc.match(/publicDomain:\s*"([^"]*)"/) || [])[1];
if (!domain) throw new Error("CONFIG_INCOMPLETE");

var html = fs.readFileSync("index.html", "utf8");
ENTRIES.forEach(function (entry) {
  var handle = entry[0];
  var marker = entry[1];
  var wa = entry[2];
  var at = html.indexOf(marker);
  if (at < 0) throw new Error("marker missing: " + handle);
  var articleAt = html.lastIndexOf("<article", at);
  var kitAt = html.lastIndexOf('<div class="kit reveal">', at);
  var openAt = Math.max(articleAt, kitAt);
  if (openAt < 0 || at - openAt > 4000) throw new Error("open tag missing: " + handle);
  var openEnd = html.indexOf(">", openAt);
  var open = html.slice(openAt, openEnd + 1);
  if (open.indexOf("data-handle=") === -1) {
    html = html.slice(0, openAt) + open.slice(0, -1) + ' data-handle="' + handle + '">' + html.slice(openEnd + 1);
  }
  if (wa) {
    var from = 'data-wa="' + wa + '" href="#contact"';
    var to = 'data-buy href="https://' + domain + "/products/" + handle + '"';
    if (html.indexOf(from) === -1) throw new Error("wa missing: " + handle);
    html = html.replace(from, to);
  }
});
fs.writeFileSync("index.html", html);
```

Run: `node js/stamp-handles.js`

Expected: le processus se termine sans texte d’erreur. S’il affiche `CONFIG_INCOMPLETE`, la config n’a pas encore de `publicDomain`.

Puis supprimer `js/stamp-handles.js`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test js/shopify-catalog.test.js`

Expected: PASS, 18 tests, 0 failed

- [ ] **Step 5: Brancher les scripts**

Juste avant `</body>` dans `index.html`, après le script WhatsApp déjà présent, ajouter :

```html
<script src="js/shopify-config.js"></script>
<script src="js/shopify-catalog.js"></script>
<script>
DanelyzShopify.loadCatalog(document, DanelyzShopifyConfig, window.fetch.bind(window));
</script>
```

Le script WhatsApp existant continue de transformer les `[data-wa]` restants. Il ne doit pas être modifié.

- [ ] **Step 6: Commit**

```powershell
git add index.html js/shopify-config.js js/shopify-catalog.test.js
git commit -m "Relie les articles à prix fixe à leur fiche Shopify."
```

`js/stamp-handles.js` ne doit pas être dans le commit.

---

### Task 9: Vérification dans le navigateur

**Files:**
- Modify: none

**Interfaces:**
- Consumes: la page branchée par la tâche 8

- [ ] **Step 1: Ouvrir la page**

Servir le dossier avec un serveur statique, par exemple `npx --yes serve .`, et ouvrir `/`. Ne pas se contenter d’un aperçu qui bloque les modules : les scripts sont classiques et doivent s’exécuter.

- [ ] **Step 2: Vérifier un article disponible**

Sur l’Elna, le prix affiché vient de Shopify. Cliquer **Commander** affiche `Connexion…`, un seul appel part, et l’onglet arrive sur le paiement Shopify de ce variant, quantité 1.

- [ ] **Step 3: Vérifier un article épuisé**

Un article dont Shopify a le stock à zéro montre `Épuisé` et n’a pas de lien **Commander**.

- [ ] **Step 4: Vérifier le repli**

Couper le réseau ou mettre un token faux, recharger. Après trois requêtes, le prix HTML d’origine reste visible et **Commander** ouvre `https://{publicDomain}/products/{handle}`.

- [ ] **Step 5: Vérifier WhatsApp**

La Viking, **Demander un devis**, **Réserver ma place**, le formulaire et le bouton flottant ouvrent encore WhatsApp. Ils n’ont pas de `data-handle`.

- [ ] **Step 6: Corriger les handles qui ne répondent pas**

Si un article garde son texte HTML alors que la requête produits a réussi, copier le handle réel depuis l’URL Shopify du produit (`/products/{handle}`) dans `data-handle` et dans le `href`, puis rejouer l’étape 2 pour cet article.

---

## Self-review

Couverture du spec : tâches 1 à 4 pour le prix, le handle, l’URL, les trois essais et GraphQL ; tâche 5 pour le DOM ; tâche 6 pour le chargement, le panier et le repli ; tâche 8 pour les 38 emplacements et l’exclusion WhatsApp ; tâche 9 pour la vérification manuelle. Le nombre d’unités restantes, le panier multiple et la clé Admin ne sont pas implémentés.
