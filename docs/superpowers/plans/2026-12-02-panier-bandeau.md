# Bandeau panier Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un bandeau en bas de chaque page garde plusieurs articles à prix fixe dans le navigateur, et chaque appui sur Payer ouvre un nouveau paiement Shopify sans rejouer le précédent.

**Architecture:** `js/cart.js` possède le panier, le libellé et le bandeau. `js/shopify-catalog.js` ajoute un `cartCreate` multi-lignes, un seul appel à la fois, sans clé d’idempotence. La fiche remplace Commander par Ajouter au panier. Toutes les pages chargent le bandeau ; seules les fiches et les rayons lisent les produits au chargement.

**Tech Stack:** HTML statique, CSS existant, JavaScript sans framework, `node --test`.

## Global Constraints

- Handle : `^[a-z0-9]+(?:-[a-z0-9]+)*$`. `variantId` commence par `gid://shopify/ProductVariant/` et ne contient pas d’espace.
- Quantité entière de 1 à 99. Le même `variantId` augmente la ligne. **−** à 1 retire la ligne. À 99, **+** ne change plus la quantité et porte `aria-disabled="true"`.
- Clé `danelyz.cart`, forme `{ "v": 1, "lines": [] }`. Version différente de 1 ou JSON illisible : panier vide. Ligne incomplète écartée, les autres restent. Devise différente ignorée, sans message.
- Total en centimes, affiché comme les fiches (`15,90 €`). « 1 article » ou « N articles », N étant la somme des quantités.
- **Payer** envoie seulement `merchandiseId` et `quantity`. Pas de prix, pas de titre, pas de clé d’idempotence, pas d’adresse gardée. Un second clic pendant l’appel ne part pas. Pas de second essai automatique.
- Adresse ouverte seulement en `https` sur `myshopifyDomain`, `publicDomain` ou `checkout.shopify.com`, via `location.assign`. Le panier local n’est pas vidé.
- Sans jeton, sans domaine, échec, adresse manquante ou refusée : « Le paiement ne s’ouvre pas pour le moment. »
- `userErrors` : « Un article n’est plus disponible. » Le message Shopify n’est pas affiché.
- `localStorage` refusé : « Le panier sera vide en changeant de page. » une fois, panier en mémoire pour la page en cours.
- Ajout seulement depuis la fiche après une lecture réussie d’un variant `availableForSale`. Pas d’ajout depuis une carte de rayon, ni formation, Viking, broderie à façon.
- Nom accessible du résumé : « Voir le panier », puis « Fermer le panier ». Le texte visible reste le nombre et le total. Échap ferme. Focus sur le titre à l’ouverture, puis retour au résumé.
- Cibles d’au moins 44×44 pixels. `aria-live="polite"` sur le nombre. `role="alert"` sur le message. `aria-busy="true"` pendant **Connexion…**. `prefers-reduced-motion` : liste sans animation.
- Pas de token Admin. Pas de `innerHTML` pour les données Shopify. Ne pas committer `js/shopify-config.js`. Ne pas relancer `tools/build-pages.js`. Ne pas committer `graphify-out/`.

## File Structure

- `js/cart.js` — panier pur, libellé, lecture et écriture, modèle du bandeau, montage DOM. Global `DanelyzCart`.
- `js/cart.test.js` — tests de `js/cart.js` et présence des scripts dans les pages.
- `js/shopify-catalog.js` — `paymentLines`, `CART_LINES_MUTATION`, `payLines`. Le `CART_MUTATION` d’une pièce reste pour les tests déjà écrits ; le bandeau ne l’utilise pas.
- `js/shopify-catalog.test.js` — tests du paiement multi-lignes et du bouton **Ajouter au panier**.
- `css/site.css` — bandeau fixe, marge basse, bouton WhatsApp remonté.
- Les dix pages HTML — scripts du bandeau. `produit.html` — le bouton de fiche.

---

### Task 1: Panier pur

**Files:**
- Create: `js/cart.js`
- Test: `js/cart.test.js`

**Interfaces:**
- Consumes: rien.
- Produces: `emptyCart()`, `parseCart(raw)`, `addItem(cart, item)`, `setQuantity(cart, variantId, quantity)`, `cartCents(cart)`, `cartSummary(cart)`. `cart` vaut `{ v: 1, lines: [{ handle, variantId, title, amount, currencyCode, quantity }] }`. `addItem` et `setQuantity` renvoient un nouveau panier et ne modifient pas l’objet reçu.

- [ ] **Step 1: Write the failing test**

Créer `js/cart.test.js` :

```javascript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test js/cart.test.js`

Expected: FAIL, module `./cart` introuvable.

- [ ] **Step 3: Write minimal implementation**

Créer `js/cart.js` :

```javascript
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DanelyzCart = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var HANDLE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  var VARIANT = /^gid:\/\/shopify\/ProductVariant\/\S+$/;
  var AMOUNT = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
  var CURRENCY = /^[A-Z]{3}$/;

  function emptyCart() {
    return { v: 1, lines: [] };
  }

  function copyLine(line) {
    return {
      handle: line.handle,
      variantId: line.variantId,
      title: line.title,
      amount: line.amount,
      currencyCode: line.currencyCode,
      quantity: line.quantity
    };
  }

  function cleanLine(line) {
    if (!line) return null;
    var quantity = line.quantity;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) return null;
    if (!HANDLE.test(line.handle)) return null;
    if (typeof line.variantId !== "string" || !VARIANT.test(line.variantId)) return null;
    if (typeof line.title !== "string" || line.title.length === 0) return null;
    if (typeof line.amount !== "string" || !AMOUNT.test(line.amount)) return null;
    if (typeof line.currencyCode !== "string" || !CURRENCY.test(line.currencyCode)) return null;
    return copyLine(line);
  }

  function parseCart(raw) {
    var data = raw;
    if (typeof raw === "string") {
      try { data = JSON.parse(raw); } catch (error) { return emptyCart(); }
    }
    if (!data || data.v !== 1 || !Array.isArray(data.lines)) return emptyCart();
    return { v: 1, lines: data.lines.map(cleanLine).filter(Boolean) };
  }

  function addItem(cart, item) {
    var clean = cleanLine(item);
    if (!clean) return { v: 1, lines: cart.lines.map(copyLine) };
    var lines = cart.lines.map(copyLine);
    if (lines.length && lines[0].currencyCode !== clean.currencyCode) return { v: 1, lines: lines };
    var found = false;
    lines.forEach(function (line) {
      if (line.variantId === clean.variantId) {
        line.quantity = Math.min(99, line.quantity + clean.quantity);
        found = true;
      }
    });
    if (!found) lines.push(clean);
    return { v: 1, lines: lines };
  }

  function setQuantity(cart, variantId, quantity) {
    var lines = [];
    cart.lines.forEach(function (line) {
      if (line.variantId !== variantId) {
        lines.push(copyLine(line));
        return;
      }
      if (!Number.isInteger(quantity) || quantity < 1) return;
      var next = copyLine(line);
      next.quantity = Math.min(99, quantity);
      lines.push(next);
    });
    return { v: 1, lines: lines };
  }

  function cartCents(cart) {
    return cart.lines.reduce(function (sum, line) {
      return sum + Math.round(Number(line.amount) * 100) * line.quantity;
    }, 0);
  }

  function formatPrice(amount, currencyCode) {
    var formatted = new Intl.NumberFormat("fr-FR", { style: "currency", currency: currencyCode }).format(Number(amount));
    return formatted.replace(/\u202f/g, " ").replace(/\u00a0/g, " ");
  }

  function cartSummary(cart) {
    var count = cart.lines.reduce(function (sum, line) { return sum + line.quantity; }, 0);
    var noun = count === 1 ? "1 article" : count + " articles";
    var currency = cart.lines.length ? cart.lines[0].currencyCode : "EUR";
    return noun + " · " + formatPrice(cartCents(cart) / 100, currency);
  }

  return {
    emptyCart: emptyCart,
    parseCart: parseCart,
    addItem: addItem,
    setQuantity: setQuantity,
    cartCents: cartCents,
    cartSummary: cartSummary
  };
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test js/cart.test.js`

Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add js/cart.js js/cart.test.js
git commit -m "$(cat <<'EOF'
Garde un panier local avec quantités et total.

EOF
)"
```

---

### Task 2: Paiement multi-lignes

**Files:**
- Modify: `js/shopify-catalog.js` (à côté de `CART_MUTATION`, export du `return`)
- Test: `js/shopify-catalog.test.js`

**Interfaces:**
- Consumes: `storefront`, `checkoutUrlFromCart`, `isAllowedCheckoutUrl`.
- Produces: `paymentLines(lines)` renvoie `[{ merchandiseId, quantity }]`. `CART_LINES_MUTATION` chaîne GraphQL. `payLines(config, lines, fetchImpl, gate)` renvoie une promesse de `{ status: "busy" }`, `{ status: "unavailable" }`, `{ status: "unavailable-item" }` ou `{ status: "open", url }`. `gate` est `{ busy: false }`. `payLines` ne vide pas `lines` et ne range pas `url`.

- [ ] **Step 1: Write the failing test**

Ajouter à la fin de `js/shopify-catalog.test.js` :

```javascript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test js/shopify-catalog.test.js`

Expected: FAIL, `shop.paymentLines` n’est pas une fonction.

- [ ] **Step 3: Write minimal implementation**

Dans `js/shopify-catalog.js`, après `CART_MUTATION` :

```javascript
  var CART_LINES_MUTATION = "mutation CartCreate($lines: [CartLineInput!]!) { cartCreate(input: { lines: $lines }) { cart { checkoutUrl } userErrors { message } } }";

  function paymentLines(lines) {
    return (lines || []).map(function (line) {
      return { merchandiseId: line.variantId, quantity: line.quantity };
    });
  }

  function payLines(config, lines, fetchImpl, gate) {
    if (!gate || gate.busy) return Promise.resolve({ status: "busy" });
    var payload = paymentLines(lines);
    if (!config || !config.myshopifyDomain || !config.storefrontToken || !payload.length) {
      return Promise.resolve({ status: "unavailable" });
    }
    gate.busy = true;
    return storefront(config, CART_LINES_MUTATION, { lines: payload }, fetchImpl).then(function (data) {
      var url = checkoutUrlFromCart(data);
      if (!isAllowedCheckoutUrl(url, config.myshopifyDomain, config.publicDomain)) {
        return { status: "unavailable" };
      }
      return { status: "open", url: url };
    }).catch(function (error) {
      if (error && error.message === "userErrors") return { status: "unavailable-item" };
      return { status: "unavailable" };
    }).then(function (result) {
      gate.busy = false;
      return result;
    });
  }
```

Ajouter dans le `return` : `paymentLines: paymentLines`, `CART_LINES_MUTATION: CART_LINES_MUTATION`, `payLines: payLines`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test js/shopify-catalog.test.js`

Expected: PASS, les 21 tests déjà présents plus les 4 nouveaux.

- [ ] **Step 5: Commit**

```bash
git add js/shopify-catalog.js js/shopify-catalog.test.js
git commit -m "$(cat <<'EOF'
Ouvre un paiement Shopify neuf à chaque appui.

EOF
)"
```

Ne pas ajouter `js/shopify-config.js`.

---

### Task 3: Modèle du bandeau

**Files:**
- Modify: `js/cart.js`
- Test: `js/cart.test.js`

**Interfaces:**
- Consumes: `emptyCart`, `parseCart`, `cartSummary` de la tâche 1. `payLines` n’est pas appelé ici.
- Produces: `readCart(storage)` renvoie `{ cart, storageNote }`. `writeCart(storage, cart)` renvoie `true` si l’écriture a été refusée. `barModel(cart, ui)` avec `ui` `{ open, paying, alert, storageNote }`. `paymentFollowUp(cart, result)` renvoie `{ cart, assignUrl, alert }`. Les textes exacts sont « Voir le panier », « Fermer le panier », « Connexion… », « Payer », « Le paiement ne s’ouvre pas pour le moment. », « Un article n’est plus disponible. », « Le panier sera vide en changeant de page. »

- [ ] **Step 1: Write the failing test**

Ajouter à `js/cart.test.js` :

```javascript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test js/cart.test.js`

Expected: FAIL, `cart.writeCart` n’est pas une fonction.

- [ ] **Step 3: Write minimal implementation**

Ajouter dans la factory de `js/cart.js`, et les exporter :

```javascript
  var PAY_FAIL = "Le paiement ne s'ouvre pas pour le moment.";
  var PAY_ITEM = "Un article n'est plus disponible.";
  var STORAGE_NOTE = "Le panier sera vide en changeant de page.";

  function readCart(storage) {
    try {
      return { cart: parseCart(storage.getItem("danelyz.cart")), storageNote: false };
    } catch (error) {
      return { cart: emptyCart(), storageNote: true };
    }
  }

  function writeCart(storage, cart) {
    try {
      storage.setItem("danelyz.cart", JSON.stringify(cart));
      return false;
    } catch (error) {
      return true;
    }
  }

  function barModel(stored, ui) {
    if (!stored.lines.length) return { hidden: true };
    return {
      hidden: false,
      summary: cartSummary(stored),
      summaryLabel: ui.open ? "Fermer le panier" : "Voir le panier",
      payLabel: ui.paying ? "Connexion…" : "Payer",
      payBusy: ui.paying === true,
      alert: ui.alert || "",
      storageNote: ui.storageNote ? STORAGE_NOTE : "",
      lines: stored.lines.map(function (line) {
        return {
          variantId: line.variantId,
          title: line.title,
          price: formatPrice(line.amount, line.currencyCode),
          quantity: line.quantity,
          plusDisabled: line.quantity >= 99
        };
      })
    };
  }

  function paymentFollowUp(stored, result) {
    var status = result && result.status;
    return {
      cart: stored,
      assignUrl: status === "open" ? result.url : "",
      alert: status === "unavailable-item" ? PAY_ITEM : (status === "open" || status === "busy" ? "" : PAY_FAIL)
    };
  }
```

`formatPrice` est déjà dans le fichier. Ne pas mettre `assignUrl` dans l’objet panier.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test js/cart.test.js`

Expected: PASS, 8 tests.

- [ ] **Step 5: Commit**

```bash
git add js/cart.js js/cart.test.js
git commit -m "$(cat <<'EOF'
Décrit le bandeau sans effacer le panier après le paiement.

EOF
)"
```

---

### Task 4: Bandeau, fiche et pages

**Files:**
- Modify: `js/cart.js` (`mount`)
- Modify: `js/shopify-catalog.js` (`fillFiche`)
- Modify: `css/site.css`
- Modify: `produit.html`, `index.html`, `couture.html`, `broderie.html`, `patronage.html`, `maison.html`, `formation.html`, `viking.html`, `broderie-facon.html`, `apropos.html`
- Test: `js/shopify-catalog.test.js`, `js/cart.test.js`

**Interfaces:**
- Consumes: `readCart`, `writeCart`, `addItem`, `setQuantity`, `barModel`, `paymentFollowUp`, `DanelyzShopify.payLines`.
- Produces: `DanelyzCart.mount(doc, storage, config, fetchImpl, assign)`. `fillFiche` affiche **Ajouter au panier** avec `data-handle`, `data-variant-id`, `data-title`, `data-amount`, `data-currency`, et n’appelle plus `bindBuy`.

- [ ] **Step 1: Write the failing test**

Ajouter dans `js/shopify-catalog.test.js` :

```javascript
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
});
```

Ajouter dans `js/cart.test.js` :

```javascript
const fs = require("fs");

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test js/cart.test.js js/shopify-catalog.test.js`

Expected: FAIL sur le bouton ou sur `js/cart.js` absent des pages.

- [ ] **Step 3: Write minimal implementation**

Dans `fillFiche`, quand un variant est en vente, ne plus appeler `bindBuy` et ne plus écrire de `href` de paiement. Écrire :

```javascript
    if (buy) {
      setHidden(buy, false);
      buy.textContent = "Ajouter au panier";
      buy.setAttribute("data-handle", product.handle);
      buy.setAttribute("data-variant-id", variant.id);
      buy.setAttribute("data-title", product.title);
      buy.setAttribute("data-amount", variant.price.amount);
      buy.setAttribute("data-currency", variant.price.currencyCode);
    }
```

Le chemin Épuisé continue de cacher `#buy`.

Dans `produit.html`, remplacer la balise du bouton par :

```html
<button id="buy" class="btn btn-teal" type="button" hidden>Ajouter au panier</button>
```

Ajouter à la fin de `css/site.css` :

```css
#cart-bar{position:fixed;left:10px;right:10px;bottom:10px;z-index:80;display:flex;flex-direction:column;gap:8px}
#cart-bar[hidden]{display:none}
#cart-sheet{background:#fff;color:var(--ink);border-radius:16px;box-shadow:var(--shadow);padding:12px;max-height:50vh;overflow:auto}
#cart-summary{background:var(--teal-deep);color:#fff;border-radius:999px;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 8px 8px 16px}
#cart-summary button,#cart-sheet button{min-height:44px;min-width:44px}
#cart-pay{background:var(--gold);color:#fff;border:0;border-radius:999px;padding:0 16px}
body:has(#cart-bar:not([hidden])){padding-bottom:96px}
body:has(#cart-bar:not([hidden])) .wa-float{bottom:96px}
@media (prefers-reduced-motion:reduce){#cart-sheet{transition:none}}
```

Ajouter `mount` dans la factory de `js/cart.js` et l’exporter. Ne pas l’appeler tout seul à la fin du fichier.

```javascript
  function mount(doc, storage, config, fetchImpl, assign) {
    var read = readCart(storage);
    var state = { cart: read.cart, open: false, paying: false, alert: "", storageNote: read.storageNote };
    var gate = { busy: false };

    function persist() {
      if (writeCart(storage, state.cart)) state.storageNote = true;
    }

    function draw(focus) {
      var old = doc.getElementById("cart-bar");
      if (old) old.remove();
      var model = barModel(state.cart, state);
      if (model.hidden) return;
      var bar = doc.createElement("div");
      bar.id = "cart-bar";
      if (model.storageNote) {
        var note = doc.createElement("p");
        note.textContent = model.storageNote;
        bar.appendChild(note);
      }
      if (state.open) {
        var sheet = doc.createElement("div");
        sheet.id = "cart-sheet";
        var title = doc.createElement("h2");
        title.id = "cart-title";
        title.tabIndex = -1;
        title.textContent = "Votre panier";
        sheet.appendChild(title);
        model.lines.forEach(function (line) {
          var row = doc.createElement("div");
          var name = doc.createElement("span");
          name.textContent = line.title + " · " + line.price;
          var minus = doc.createElement("button");
          minus.type = "button";
          minus.textContent = "−";
          minus.setAttribute("aria-label", "Diminuer " + line.title);
          minus.addEventListener("click", function () {
            state.cart = setQuantity(state.cart, line.variantId, line.quantity - 1);
            state.alert = "";
            persist();
            draw("");
          });
          var qty = doc.createElement("span");
          qty.textContent = String(line.quantity);
          var plus = doc.createElement("button");
          plus.type = "button";
          plus.textContent = "+";
          plus.setAttribute("aria-label", "Augmenter " + line.title);
          if (line.plusDisabled) plus.setAttribute("aria-disabled", "true");
          plus.addEventListener("click", function () {
            if (line.plusDisabled) return;
            state.cart = setQuantity(state.cart, line.variantId, line.quantity + 1);
            state.alert = "";
            persist();
            draw("");
          });
          row.appendChild(name);
          row.appendChild(minus);
          row.appendChild(qty);
          row.appendChild(plus);
          sheet.appendChild(row);
        });
        if (model.alert) {
          var alert = doc.createElement("p");
          alert.setAttribute("role", "alert");
          alert.textContent = model.alert;
          sheet.appendChild(alert);
        }
        bar.appendChild(sheet);
      }
      var summary = doc.createElement("div");
      summary.id = "cart-summary";
      var toggle = doc.createElement("button");
      toggle.type = "button";
      toggle.id = "cart-toggle";
      toggle.textContent = model.summary;
      toggle.setAttribute("aria-label", model.summaryLabel);
      toggle.setAttribute("aria-expanded", state.open ? "true" : "false");
      toggle.setAttribute("aria-live", "polite");
      toggle.addEventListener("click", function () {
        state.open = !state.open;
        draw(state.open ? "title" : "toggle");
      });
      var pay = doc.createElement("button");
      pay.type = "button";
      pay.id = "cart-pay";
      pay.textContent = model.payLabel;
      if (model.payBusy) pay.setAttribute("aria-busy", "true");
      pay.addEventListener("click", function () {
        if (state.paying) return;
        state.paying = true;
        state.open = true;
        draw("");
        var payer = globalThis.DanelyzShopify && globalThis.DanelyzShopify.payLines;
        var pending = payer
          ? payer(config, state.cart.lines, fetchImpl, gate)
          : Promise.resolve({ status: "unavailable" });
        pending.then(function (result) {
          var follow = paymentFollowUp(state.cart, result);
          state.cart = follow.cart;
          state.alert = follow.alert;
          state.paying = false;
          draw("");
          if (follow.assignUrl) assign(follow.assignUrl);
        });
      });
      summary.appendChild(toggle);
      summary.appendChild(pay);
      bar.appendChild(summary);
      doc.body.appendChild(bar);
      if (focus === "title" && doc.getElementById("cart-title")) doc.getElementById("cart-title").focus();
      if (focus === "toggle" && doc.getElementById("cart-toggle")) doc.getElementById("cart-toggle").focus();
    }

    doc.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && state.open) {
        state.open = false;
        draw("toggle");
      }
    });
    var buy = doc.getElementById("buy");
    if (buy) {
      buy.addEventListener("click", function (event) {
        if (event && event.preventDefault) event.preventDefault();
        state.cart = addItem(state.cart, {
          handle: buy.getAttribute("data-handle"),
          variantId: buy.getAttribute("data-variant-id"),
          title: buy.getAttribute("data-title"),
          amount: buy.getAttribute("data-amount"),
          currencyCode: buy.getAttribute("data-currency"),
          quantity: 1
        });
        state.open = true;
        persist();
        draw("title");
      });
    }
    draw("");
  }
```

Sur `couture.html`, `broderie.html`, `patronage.html`, `maison.html` et `produit.html`, après le script `loadRayon` ou `loadFiche` :

```html
<script src="js/cart.js"></script>
<script>DanelyzCart.mount(document, localStorage, DanelyzShopifyConfig, fetch, function (url) { location.assign(url); });</script>
```

Sur `index.html`, `formation.html`, `viking.html`, `broderie-facon.html` et `apropos.html`, après `js/site.js` :

```html
<script src="js/shopify-config.js"></script>
<script src="js/shopify-catalog.js"></script>
<script src="js/cart.js"></script>
<script>DanelyzCart.mount(document, localStorage, DanelyzShopifyConfig, fetch, function (url) { location.assign(url); });</script>
```

Ces cinq pages n’appellent ni `loadRayon` ni `loadFiche`.

- [ ] **Step 4: Run tests and check the barreau in the browser**

Run: `node --test js/cart.test.js js/shopify-catalog.test.js`

Expected: PASS.

Le serveur statique déjà utilisé est `python -m http.server 8765` à la racine du site. Sinon le lancer. Vérifier dans le navigateur, avec le jeton actuel qui répond 401 :

- l’accueil n’a pas de bandeau ;
- une fiche affiche « Le prix ne s’affiche pas pour le moment. » et pas **Ajouter au panier** ;
- `?handle=../admin` affiche « Cet article est introuvable. » ;
- 375 px et 1440 px : pas de défilement horizontal ;
- le clavier atteint le menu et Échap ferme le menu comme avant.

Le parcours ajouter → recharger → **Payer** vers un hôte autorisé attend un jeton Storefront accepté. Ne pas l’inventer. Ne pas afficher le jeton.

- [ ] **Step 5: Commit**

```bash
git add js/cart.js js/cart.test.js js/shopify-catalog.js js/shopify-catalog.test.js css/site.css index.html couture.html broderie.html patronage.html maison.html produit.html formation.html viking.html broderie-facon.html apropos.html
git commit -m "$(cat <<'EOF'
Affiche le bandeau et ajoute les articles depuis la fiche.

EOF
)"
```

Ne pas ajouter `js/shopify-config.js` ni `graphify-out/`.
