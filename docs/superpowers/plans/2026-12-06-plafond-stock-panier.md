# Plafond stock panier Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le panier local ne dépasse plus le stock Shopify du variant (`quantityAvailable`), sans afficher le nombre d’unités restantes.

**Architecture:** Storefront expose `quantityAvailable` sur les variants. `maxQuantityForVariant` calcule le plafond (0 / 1–99 / 99 si inconnu). Les boutons d’ajout reçoivent `data-max-qty`. `addItem` / `setQuantity` / `pageModel` respectent ce plafond. Au mount de `#cart-page`, une relecture Storefront des handles du panier clamp les lignes et affiche « Quantité ajustée au stock. » si besoin.

**Tech Stack:** HTML/JS existants (`js/shopify-catalog.js`, `js/cart.js`), Storefront GraphQL, `node --test`, `tools/build-theme.js` + push assets thème.

**Spec:** `docs/superpowers/specs/2026-12-06-plafond-stock-panier-design.md`

## Global Constraints

- Pas d’affichage du nombre d’unités restantes (toujours « En stock » / « Épuisé »).
- Messages exacts : `Quantité ajustée au stock.` et `Stock insuffisant.` (sans chiffre).
- Hard cap global : 99 ; repli si stock inconnu / non tracké : 99.
- Pas d’approche B (pas de sync post-`cartCreate`).
- Une seule source stock : Storefront JS (pas de Liquid `inventory_quantity`).
- `theme/` gitignored. Aucun commit / publish thème sans demande utilisateur.
- PowerShell : pas de `&&` ; préférer scripts fichiers.
- Tests : `node --test js/shopify-catalog.test.js js/cart.test.js`.

## File Structure

- `js/shopify-catalog.js` — champs GraphQL, `maxQuantityForVariant`, `data-max-qty`, `limitsForCartLines`.
- `js/shopify-catalog.test.js` — tests purs + applyCard / buildCard / fillFiche attribut.
- `js/cart.js` — plafond `addItem` / `setQuantity` / `pageModel` / `clampCartToMax` ; mount panier + messages.
- `js/cart.test.js` — plafond, clamp, mount ajustement.
- Thème (après code vert) : `node tools/build-theme.js` puis push `assets/shopify-catalog.js` + `assets/cart.js` seulement si l’utilisateur dit oui.

---

### Task 1: `maxQuantityForVariant` + champ GraphQL

**Files:**
- Modify: `js/shopify-catalog.js`
- Modify: `js/shopify-catalog.test.js`

**Interfaces:**
- Consumes: variant `{ availableForSale, quantityAvailable }` (quantityAvailable number|null|undefined).
- Produces: `maxQuantityForVariant(variant) → number` (0..99). Exporté sur l’API + `DanelyzShopify`.
- GraphQL : `PRODUCT_FIELDS` et `COLLECTION_PRODUCT_FIELDS` incluent `quantityAvailable` sur le node variant.

- [ ] **Step 1: Write the failing tests**

Dans `js/shopify-catalog.test.js`, ajouter :

```javascript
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test js/shopify-catalog.test.js`

Expected: FAIL — `maxQuantityForVariant` undefined / pas de `quantityAvailable` dans la query.

- [ ] **Step 3: Minimal implementation**

Dans `js/shopify-catalog.js` :

1. Étendre les deux constantes de champs variants :

```javascript
var VARIANT_FIELDS = "id availableForSale quantityAvailable price { amount currencyCode }";
var PRODUCT_FIELDS = "handle title description featuredImage { url altText } variants(first: 20) { edges { node { " + VARIANT_FIELDS + " } } }";
var COLLECTION_PRODUCT_FIELDS = PRODUCT_FIELDS;
```

(Si `COLLECTION_PRODUCT_FIELDS` était une copie littérale, la remplacer pour rester DRY avec la même `VARIANT_FIELDS`.)

2. Ajouter :

```javascript
function maxQuantityForVariant(variant) {
  if (!variant || !variant.availableForSale) return 0;
  var q = variant.quantityAvailable;
  if (typeof q !== "number" || !Number.isFinite(q) || q < 0) return 99;
  if (q === 0) return 0;
  return Math.min(99, Math.floor(q));
}
```

3. Exporter `maxQuantityForVariant` dans le `return { … }` du module.

`normalizeProduct` continue de mapper `edge.node` tel quel : `quantityAvailable` arrive déjà sur le variant.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test js/shopify-catalog.test.js`

Expected: PASS (y compris les nouveaux tests).

- [ ] **Step 5: Commit** (seulement si l’utilisateur le demande)

```bash
git add js/shopify-catalog.js js/shopify-catalog.test.js
git commit -m "feat: plafond stock via quantityAvailable Storefront"
```

---

### Task 2: Poser `data-max-qty` sur cartes et fiche

**Files:**
- Modify: `js/shopify-catalog.js` (`buildCard`, `applyCard`, `fillFiche` ; aussi `applyProduct` si ce chemin pose encore `#buy` / boutons)
- Modify: `js/shopify-catalog.test.js`

**Interfaces:**
- Consumes: `maxQuantityForVariant`, `pickVariant`.
- Produces: attribut HTML `data-max-qty` = String(max) quand un variant vendable existe ; retiré si épuisé.

- [ ] **Step 1: Write the failing tests**

```javascript
test("buildCard pose data-max-qty depuis quantityAvailable", function () {
  var doc = fakeDocument(); // réutiliser le helper existant du fichier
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
  // carte minimale avec [data-add-cart] comme les tests applyCard existants
  var card = /* helper makeCard(true) du fichier */;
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
  var doc = fakeDocument();
  var buy = doc.createElement("button");
  buy.id = "buy";
  doc.main.appendChild(buy);
  // créer aussi fiche-title, fiche-text, etc. si fillFiche les exige — miroir des tests fiche existants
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
  assert.equal(doc.getElementById("buy").getAttribute("data-max-qty"), "2");
});
```

Adapter les helpers (`fakeDocument`, `makeCard`) **exactement** à ceux déjà présents dans `js/shopify-catalog.test.js` ; ne pas en inventer un second jeu incompatible.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test js/shopify-catalog.test.js`

Expected: FAIL — `data-max-qty` absent.

- [ ] **Step 3: Minimal implementation**

Helper local (dans le même fichier) :

```javascript
function setMaxQtyAttr(el, variant) {
  if (!el) return;
  var max = maxQuantityForVariant(variant);
  if (variant && max > 0) el.setAttribute("data-max-qty", String(max));
  else el.removeAttribute("data-max-qty");
}
```

- Dans `buildCard` après les `data-*` du bouton en stock : `setMaxQtyAttr(add, variant)`.
- Dans `applyCard` branche variant / else : `setMaxQtyAttr(add, variant)` (else → remove).
- Dans `fillFiche` quand `#buy` est peuplé : `setMaxQtyAttr(buy, variant)`.
- Si `applyProduct` pose encore des attributs panier, même appel.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test js/shopify-catalog.test.js`

Expected: PASS.

- [ ] **Step 5: Commit** (si demandé)

```bash
git add js/shopify-catalog.js js/shopify-catalog.test.js
git commit -m "feat: data-max-qty sur cartes et fiche"
```

---

### Task 3: Logique pure panier (`addItem`, `setQuantity`, `pageModel`, `clampCartToMax`)

**Files:**
- Modify: `js/cart.js`
- Modify: `js/cart.test.js`

**Interfaces:**
- Consumes: lignes panier existantes ; `maxQty` optionnel (number) sur l’item / argument.
- Produces:
  - `addItem(cart, item)` — si `item.maxQty` nombre fini ≥ 0, plafonne ; absent → 99.
  - `setQuantity(cart, variantId, quantity, maxQty)` — 4e arg optionnel, défaut 99.
  - `pageModel(stored, ui)` — `plusDisabled: line.quantity >= (ui.maxByVariantId[line.variantId] ?? 99)` ; si `ui.maxByVariantId` absent, comportement actuel (`>= 99`).
  - `clampCartToMax(cart, maxByVariantId) → { cart, adjusted: boolean }` — pour chaque ligne, `max = maxByVariantId[variantId]` ; si `max` absent, ne pas toucher la ligne ; si `max === 0`, retirer ; si `quantity > max`, ramener à `max`.

- [ ] **Step 1: Write the failing tests**

```javascript
test("addItem respecte maxQty", function () {
  var once = cart.addItem(cart.emptyCart(), Object.assign({}, FIL, { maxQty: 3 }));
  var twice = cart.addItem(once, Object.assign({}, FIL, { maxQty: 3 }));
  var thrice = cart.addItem(twice, Object.assign({}, FIL, { maxQty: 3 }));
  var four = cart.addItem(thrice, Object.assign({}, FIL, { maxQty: 3 }));
  assert.equal(thrice.lines[0].quantity, 3);
  assert.equal(four.lines[0].quantity, 3);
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

test("pageModel plusDisabled selon maxByVariantId", function () {
  var one = cart.addItem(cart.emptyCart(), Object.assign({}, FIL, { quantity: 3 }));
  var model = cart.pageModel(one, {
    paying: false,
    alert: "",
    storageNote: false,
    maxByVariantId: { [FIL.variantId]: 3 }
  });
  // Si le test runner ne gère pas computed property, écrire l'objet littéral à la main :
  // var caps = {}; caps[FIL.variantId] = 3;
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test js/cart.test.js`

Expected: FAIL — `maxQty` ignoré / `clampCartToMax` absent.

- [ ] **Step 3: Minimal implementation**

Dans `js/cart.js` :

```javascript
function resolveMaxQty(maxQty) {
  if (typeof maxQty !== "number" || !Number.isFinite(maxQty) || maxQty < 0) return 99;
  return Math.min(99, Math.floor(maxQty));
}

function addItem(cart, item) {
  var clean = cleanLine(item);
  if (!clean) return { v: 1, lines: cart.lines.map(copyLine) };
  var maxQty = resolveMaxQty(item && item.maxQty);
  if (maxQty === 0) return { v: 1, lines: cart.lines.map(copyLine) };
  var lines = cart.lines.map(copyLine);
  if (lines.length && lines[0].currencyCode !== clean.currencyCode) return { v: 1, lines: lines };
  var found = false;
  lines.forEach(function (line) {
    if (line.variantId === clean.variantId) {
      line.quantity = Math.min(maxQty, line.quantity + clean.quantity);
      found = true;
    }
  });
  if (!found) {
    clean.quantity = Math.min(maxQty, clean.quantity);
    if (clean.quantity >= 1) lines.push(clean);
  }
  return { v: 1, lines: lines };
}

function setQuantity(cart, variantId, quantity, maxQty) {
  var cap = resolveMaxQty(maxQty);
  var lines = [];
  cart.lines.forEach(function (line) {
    if (line.variantId !== variantId) {
      lines.push(copyLine(line));
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1) return;
    var next = copyLine(line);
    next.quantity = Math.min(cap, quantity);
    lines.push(next);
  });
  return { v: 1, lines: lines };
}

function clampCartToMax(cart, maxByVariantId) {
  var map = maxByVariantId || {};
  var adjusted = false;
  var lines = [];
  cart.lines.forEach(function (line) {
    if (!Object.prototype.hasOwnProperty.call(map, line.variantId)) {
      lines.push(copyLine(line));
      return;
    }
    var max = resolveMaxQty(map[line.variantId]);
    if (max === 0) {
      adjusted = true;
      return;
    }
    if (line.quantity > max) {
      adjusted = true;
      var next = copyLine(line);
      next.quantity = max;
      lines.push(next);
      return;
    }
    lines.push(copyLine(line));
  });
  return { cart: { v: 1, lines: lines }, adjusted: adjusted };
}
```

Dans `pageModel`, pour chaque ligne :

```javascript
var cap = 99;
if (ui.maxByVariantId && Object.prototype.hasOwnProperty.call(ui.maxByVariantId, line.variantId)) {
  cap = resolveMaxQty(ui.maxByVariantId[line.variantId]);
}
plusDisabled: line.quantity >= cap
```

Exporter `clampCartToMax`.

Ne **pas** persister `maxQty` dans `localStorage` (lignes inchangées : handle, variantId, title, amount, currencyCode, quantity).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test js/cart.test.js`

Expected: PASS. Vérifier aussi les tests `pageModel` / `addItem` existants (régression plafond 99).

- [ ] **Step 5: Commit** (si demandé)

```bash
git add js/cart.js js/cart.test.js
git commit -m "feat: addItem et clamp respectent le stock max"
```

---

### Task 4: `limitsForCartLines` + montage panier / clics

**Files:**
- Modify: `js/shopify-catalog.js` — `limitsForCartLines`
- Modify: `js/cart.js` — `mount` : lire `data-max-qty`, message stock, refresh panier
- Modify: `js/shopify-catalog.test.js`, `js/cart.test.js`

**Interfaces:**
- Consumes: `lookupByHandles`, `nodesForHandles`, `normalizeProduct`, `pickVariant`, `maxQuantityForVariant`, `storefront`, `withRetries`.
- Produces: `limitsForCartLines(config, lines, fetchImpl, delayMs) → Promise<{ [variantId]: number }>`  
  Handles uniques valides des lines → Storefront → pour chaque produit, variant `pickVariant` (ou match `line.variantId` si présent dans `product.variants`) → `maxQuantityForVariant`.  
  En échec réseau : `{}` (pas de clamp agressif).

Messages constants dans `cart.js` :

```javascript
var STOCK_ADJUST = "Quantité ajustée au stock.";
var STOCK_SHORT = "Stock insuffisant.";
```

- [ ] **Step 1: Write the failing tests**

```javascript
test("limitsForCartLines mappe variantId → max", async function () {
  var fetchImpl = function (url, init) {
    var body = JSON.parse(init.body);
    assert.equal(body.query.indexOf("quantityAvailable") > -1, true);
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({
          data: {
            product: {
              handle: "fil",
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
  // FIL.handle doit être "fil" ou aligner le handle du mock sur FIL.handle du test cart/catalog
  var limits = await shop.limitsForCartLines(
    { myshopifyDomain: "x.myshopify.com", storefrontToken: "t", apiVersion: "2026-10" },
    [{ handle: "fil", variantId: FIL.variantId }],
    fetchImpl,
    0
  );
  assert.equal(limits[FIL.variantId], 3);
});
```

Dans `js/cart.test.js` (mount) :

```javascript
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
  globalThis.DanelyzShopify = {
    limitsForCartLines: function () {
      return Promise.resolve(caps);
    }
  };
  cart.mount(doc, storage, { myshopifyDomain: "x.myshopify.com", storefrontToken: "t" }, function () {}, function () {});
  // attendre microtask
  return Promise.resolve().then(function () {
    return Promise.resolve();
  }).then(function () {
    assert.equal(JSON.parse(memory.value).lines[0].quantity, 3);
    assert.equal(containsText(page, "Quantité ajustée au stock."), true);
  });
});
```

Si `mount` est sync aujourd’hui, le test async doit coller au moment où le clamp est appliqué (`.then` après `limitsForCartLines`). Ajuster le fake `DanelyzShopify` pour ne pas casser les autres tests : le remettre / l’isoler en fin de test.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test js/shopify-catalog.test.js js/cart.test.js`

Expected: FAIL — `limitsForCartLines` / messages absents.

- [ ] **Step 3: Minimal implementation**

`limitsForCartLines` dans `shopify-catalog.js` :

```javascript
function limitsForCartLines(config, lines, fetchImpl, delayMs) {
  if (delayMs === undefined) delayMs = 1000;
  var handles = [];
  var seen = {};
  (lines || []).forEach(function (line) {
    if (!line || !isValidHandle(line.handle) || seen[line.handle]) return;
    seen[line.handle] = true;
    handles.push(line.handle);
  });
  if (!handles.length || !config || !config.myshopifyDomain || !config.storefrontToken) {
    return Promise.resolve({});
  }
  var request = lookupByHandles(handles);
  return withRetries(function () {
    return storefront(config, request.query, request.variables, fetchImpl);
  }, 3, delayMs).then(function (data) {
    var limits = {};
    var byHandle = {};
    nodesForHandles(data, handles).forEach(function (node) {
      byHandle[node.handle] = normalizeProduct(node);
    });
    (lines || []).forEach(function (line) {
      var product = byHandle[line.handle];
      if (!product) return;
      var variant = null;
      (product.variants || []).forEach(function (v) {
        if (v.id === line.variantId) variant = v;
      });
      if (!variant) variant = pickVariant(product.variants);
      limits[line.variantId] = maxQuantityForVariant(variant);
    });
    return limits;
  }).catch(function () {
    return {};
  });
}
```

Exporter `limitsForCartLines`.

Dans `cart.js` `lineFromAddButton` :

```javascript
function lineFromAddButton(btn) {
  var maxRaw = btn.getAttribute("data-max-qty");
  var maxQty = maxRaw != null && maxRaw !== "" ? Number(maxRaw) : undefined;
  return {
    handle: btn.getAttribute("data-handle"),
    variantId: btn.getAttribute("data-variant-id"),
    title: btn.getAttribute("data-title"),
    amount: btn.getAttribute("data-amount"),
    currencyCode: btn.getAttribute("data-currency"),
    quantity: 1,
    maxQty: maxQty
  };
}
```

Avant `addItem` (carte et `#buy`) : calculer la quantité actuelle du variant ; après `addItem`, si la quantité n’a pas augmenté alors que `maxQty` est atteint → `live.textContent = STOCK_SHORT` (et ne pas appeler `flashAdded` si aucun ajout).

Sur `#cart-page` après lecture initiale du panier :

```javascript
var capsPromise = (globalThis.DanelyzShopify && globalThis.DanelyzShopify.limitsForCartLines)
  ? globalThis.DanelyzShopify.limitsForCartLines(config, state.cart.lines, fetchImpl)
  : Promise.resolve({});
capsPromise.then(function (maxByVariantId) {
  state.maxByVariantId = maxByVariantId || {};
  var clamped = clampCartToMax(state.cart, state.maxByVariantId);
  if (clamped.adjusted) {
    state.cart = clamped.cart;
    state.alert = STOCK_ADJUST;
    persist();
  }
  syncIcon();
  drawPage("");
});
```

`drawPage` / `pageModel` : passer `maxByVariantId: state.maxByVariantId`.

Handlers `+` : `setQuantity(..., state.maxByVariantId[variantId])` ; si déjà au max, `live` / `state.alert = STOCK_SHORT`.

- [ ] **Step 4: Run full related suite**

Run: `node --test js/shopify-catalog.test.js js/cart.test.js`

Expected: PASS entièrement.

- [ ] **Step 5: Commit** (si demandé)

```bash
git add js/shopify-catalog.js js/shopify-catalog.test.js js/cart.js js/cart.test.js
git commit -m "feat: clamp panier au stock Storefront au chargement"
```

---

### Task 5: Build thème + push assets (manuel)

**Files:**
- Generate: `theme/assets/shopify-catalog.js`, `theme/assets/cart.js` via build
- Remote: thème live `201121202563` seulement avec oui explicite

- [ ] **Step 1: Build**

Run: `node tools/build-theme.js`

Expected: `Thème fabriqué dans theme/.`

- [ ] **Step 2: Vérifier les marqueurs**

Run (PowerShell) :

```powershell
Select-String -Path theme\assets\shopify-catalog.js,theme\assets\cart.js -Pattern "maxQuantityForVariant|data-max-qty|clampCartToMax|Quantité ajustée au stock"
```

Expected: au moins une occurrence par symbole / message.

- [ ] **Step 3: Push** (uniquement si l’utilisateur dit oui)

```powershell
cd theme
npx shopify theme push --theme 201121202563 --allow-live --only "assets/shopify-catalog.js" --only "assets/cart.js"
```

- [ ] **Step 4: Vérif manuelle**

1. Vider le panier.
2. Article à stock bas (ex. Surjeteuse) : cliquer `+` / ajouter jusqu’au plafond — pas au-delà ; éventuel « Stock insuffisant. »
3. Forcer une qté haute en localStorage (dev) puis recharger `/cart` → clamp + « Quantité ajustée au stock. »
4. **Payer** → checkout : quantité ≤ stock.

---

## Self-review (plan vs spec)

| Spec | Task |
|---|---|
| `quantityAvailable` Storefront | Task 1 |
| `maxQuantityForVariant` | Task 1 |
| Pas d’affichage du N restant | Tasks 1–4 (messages sans chiffre) |
| `data-max-qty` cartes / fiche | Task 2 |
| `addItem` / `+` plafonnés | Tasks 3–4 |
| Clamp au mount panier + message | Task 4 |
| Repli 99 si inconnu | Tasks 1, 3 |
| Pas d’approche B | — hors plan |
| Une source JS Storefront | Tasks 2, 4, 5 (pas Liquid stock) |
| Tests listés dans la spec | Tasks 1–4 |
| Rebuild / push thème | Task 5 |

Pas de TBD restants. Signatures alignées : `maxQuantityForVariant`, `clampCartToMax`, `limitsForCartLines`, `data-max-qty`, `ui.maxByVariantId`.
