# Ajout panier depuis les rayons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sur chaque carte rayon, un bouton icône ajoute l’article au panier sans ouvrir la fiche ; le badge se met à jour et un feedback « Ajouté » apparaît sur la carte.

**Architecture:** Les cartes passent de `<a class="pcard">` à `<article class="pcard">` + `.pcard-link` + `.pcard-add[data-add-cart]`. `applyCard` / `loadRayon` peuplent le bouton (même attributs que `#buy`). `mount` délègue les clics `[data-add-cart]`. Le template Liquid collection du thème émet le même markup avec attributs remplis côté serveur.

**Tech Stack:** HTML/CSS/JS existants, Storefront déjà en place, `node --test`, `tools/build-theme.js`, Shopify CLI pour un push ultérieur.

**Spec:** `docs/superpowers/specs/2026-12-05-ajout-panier-rayon-design.md`

## Global Constraints

- Boutique : `univers-de-danelyz.myshopify.com` / `danelyz.com`. Pas de Namecheap.
- Handle : `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
- Pas de bandeau `#cart-bar`. Pas d’ouverture forcée de `/cart`. Quantité carte = +1.
- Épuisé : bouton **visible** + `disabled` + `aria-disabled="true"`.
- Feedback « Ajouté » ~1500 ms ; respecter `prefers-reduced-motion`.
- Cible tactile `.pcard-add` ≥ 44×44 px. Contraste teal/cream existant.
- `theme/` gitignored. Aucun commit sans demande utilisateur. Aucun publish thème sans oui.
- PowerShell : pas de `&&` ; préférer un fichier script à un `node -e` dense.
- Hors formation / WhatsApp / devis / panier natif / codes promo.

## File Structure

- `js/shopify-catalog.js` — `applyCard` branche `.pcard-add` ; `loadRayon` pose `href` sur `.pcard-link` (plus sur l’article).
- `js/shopify-catalog.test.js` — tests applyCard / loadRayon carte.
- `js/cart.js` — délégation `[data-add-cart]` + feedback ; conserve `#buy`.
- `js/cart.test.js` — add depuis carte, disabled no-op, pas de bandeau.
- `css/site.css` — `.pcard` relative, `.pcard-add` bas-droite, états.
- `css/site.mobile.test.js` — contrats taille / présence.
- `couture.html`, `broderie.html`, `patronage.html`, `maison.html` — markup article.
- `tools/build-theme.js` — `COLLECTION_TEMPLATE` article + bouton Liquid.
- `tools/build-theme.test.js` — assertions markup collection.

---

### Task 1: applyCard et loadRayon — bouton carte

**Files:**
- Modify: `js/shopify-catalog.js`
- Modify: `js/shopify-catalog.test.js`

**Interfaces:**
- Consumes: `pickVariant`, `formatPrice`, `ficheUrl`, product normalisé.
- Produces: `applyCard(card, product)` met à jour `.pcard-add` ; `loadRayon` écrit `href` sur `.pcard-link` si présent, sinon ignore (pas d’`href` sur `article`).

- [ ] **Step 1: Write the failing tests**

Remplacer / étendre le test `applyCard affiche Épuisé…` et ajouter :

```javascript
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

test("applyCard active pcard-add quand le variant est en vente", function () {
  var card = makeCard(true);
  shop.applyCard(card, {
    handle: "kit-coupe-dor",
    title: "Kit Coupe d'Or",
    imageUrl: "https://cdn.example/kit.jpg",
    imageAlt: "Kit",
    variants: [{ id: "gid://shopify/ProductVariant/7", availableForSale: true, price: { amount: "190.00", currencyCode: "EUR" } }]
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
```

Adapter l’ancien test `applyCard affiche Épuisé sans bouton Commander` pour utiliser `makeCard(true)` (ou `false` si on garde l’absence de `[data-buy]` — le bouton rayon est `[data-add-cart]`, pas `[data-buy]`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test js/shopify-catalog.test.js`  
Expected: FAIL (`pcard-add` non peuplé / `href` encore sur la carte).

- [ ] **Step 3: Implement applyCard + loadRayon**

Dans `applyCard`, après stock/prix :

```javascript
var add = card.querySelector("[data-add-cart]");
if (add) {
  add.setAttribute("data-handle", product.handle);
  add.setAttribute("data-title", product.title);
  if (variant) {
    add.disabled = false;
    add.removeAttribute("aria-disabled");
    add.setAttribute("data-variant-id", variant.id);
    add.setAttribute("data-amount", variant.price.amount);
    add.setAttribute("data-currency", variant.price.currencyCode);
    add.setAttribute("aria-label", "Ajouter " + product.title + " au panier");
  } else {
    add.disabled = true;
    add.setAttribute("aria-disabled", "true");
    add.removeAttribute("data-variant-id");
    add.removeAttribute("data-amount");
    add.removeAttribute("data-currency");
    add.setAttribute("aria-label", product.title + " indisponible");
  }
}
```

Dans `loadRayon`, remplacer `card.setAttribute("href", …)` par :

```javascript
var link = card.querySelector(".pcard-link") || card;
if (isValidHandle(handle)) link.setAttribute("href", ficheUrl(handle, rayon, config.urls));
```

(Le fallback `|| card` évite de casser d’anciens tests encore en `<a class="pcard">` pendant la transition ; une fois le HTML migré, seul `.pcard-link` compte.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test js/shopify-catalog.test.js`  
Expected: PASS.

- [ ] **Step 5: Do not commit** unless the user asks.

---

### Task 2: cart.js — délégation data-add-cart

**Files:**
- Modify: `js/cart.js`
- Modify: `js/cart.test.js`

**Interfaces:**
- Consumes: `addItem`, `persist`, `syncIcon` / `refresh` déjà dans `mount`.
- Produces: clic `[data-add-cart]` (non disabled) → +1 ligne ; feedback `.is-added` 1500 ms ; `#buy` inchangé.

- [ ] **Step 1: Write the failing tests**

```javascript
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
```

(Réutiliser `attachCartIcon` / `FIL` / `fakeDocument` déjà dans `cart.test.js`. Pour `is-added`, le fake DOM doit exposer `className` string ou `classList` — aligner sur le helper existant.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test js/cart.test.js`  
Expected: FAIL (pas de listener `[data-add-cart]`).

- [ ] **Step 3: Implement delegation + feedback**

Dans `mount`, après le bloc `#buy` :

```javascript
var ADD_FEEDBACK_MS = 1500;
function lineFromAddButton(btn) {
  return {
    handle: btn.getAttribute("data-handle"),
    variantId: btn.getAttribute("data-variant-id"),
    title: btn.getAttribute("data-title"),
    amount: btn.getAttribute("data-amount"),
    currencyCode: btn.getAttribute("data-currency"),
    quantity: 1
  };
}
function flashAdded(btn) {
  if (!btn) return;
  btn.classList.add("is-added");
  var prev = btn.getAttribute("aria-label") || "";
  btn.setAttribute("aria-label", "Ajouté");
  var live = doc.getElementById("cart-live");
  if (live) live.textContent = "Article ajouté";
  var reduce = false;
  try {
    reduce = doc.defaultView && doc.defaultView.matchMedia &&
      doc.defaultView.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {}
  var ms = reduce ? 0 : ADD_FEEDBACK_MS;
  setTimeout(function () {
    btn.classList.remove("is-added");
    if (prev) btn.setAttribute("aria-label", prev);
    if (live && live.textContent === "Article ajouté") live.textContent = "";
  }, ms);
}
doc.addEventListener("click", function (event) {
  var t = event.target;
  while (t && t !== doc && !(t.getAttribute && t.getAttribute("data-add-cart") !== null)) {
    t = t.parentNode;
  }
  if (!t || t === doc) return;
  if (t.disabled || t.getAttribute("aria-disabled") === "true") return;
  if (!t.getAttribute("data-variant-id")) return;
  if (event && event.preventDefault) event.preventDefault();
  state.cart = addItem(state.cart, lineFromAddButton(t));
  state.alert = "";
  persist();
  refresh("");
  flashAdded(t);
});
```

Extraire aussi le corps du listener `#buy` vers `lineFromAddButton` si le bouton fiche partage les mêmes attributs (DRY minimal).

Si le fake `createElement` n’a pas `classList`, implémenter un stub `{ add, remove }` dans le test helper **ou** basculer feedback sur `className` string `+= " is-added"`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test js/cart.test.js js/shopify-catalog.test.js`  
Expected: PASS.

- [ ] **Step 5: Do not commit** unless the user asks.

---

### Task 3: CSS bouton carte

**Files:**
- Modify: `css/site.css`
- Modify: `css/site.mobile.test.js`

**Interfaces:**
- Consumes: classes `.pcard`, `.pcard-link`, `.pcard-add`, `.is-added`.
- Produces: bouton bas-droite ≥ 44×44, états disabled / focus / added.

- [ ] **Step 1: Write the failing CSS contract**

Dans `css/site.mobile.test.js` :

```javascript
test("pcard-add a une cible tactile d'au moins 44px", function () {
  var css = fs.readFileSync(path.join(__dirname, "site.css"), "utf8");
  assert.match(css, /\.pcard-add\{[^}]*min-height:\s*44px/);
  assert.match(css, /\.pcard-add\{[^}]*min-width:\s*44px/);
  assert.match(css, /\.pcard\{[^}]*position:\s*relative/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test css/site.mobile.test.js`  
Expected: FAIL.

- [ ] **Step 3: Add CSS**

Après les règles `.pcard` existantes dans `css/site.css` :

```css
.pcard{position:relative}
.pcard-link{display:flex;flex-direction:column;flex:1;color:inherit;text-decoration:none;min-height:44px}
.pcard-add{position:absolute;right:.65rem;bottom:.65rem;z-index:2;min-height:44px;min-width:44px;display:inline-flex;align-items:center;justify-content:center;border:1px solid rgba(36,83,122,.18);border-radius:12px;background:#fff;color:var(--teal);cursor:pointer;padding:0;font:inherit;box-shadow:0 4px 12px -8px rgba(36,83,122,.35)}
.pcard-add:hover{border-color:var(--gold);color:var(--teal-deep)}
.pcard-add:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.pcard-add:disabled,.pcard-add[aria-disabled="true"]{opacity:.45;cursor:not-allowed;box-shadow:none}
.pcard-add.is-added{background:var(--teal);color:#fff;border-color:var(--teal)}
.pcard-add svg{width:22px;height:22px;display:block}
```

Ajuster `.pcard` existant : s’il définit déjà `display:flex;flex-direction:column`, conserver ; `position:relative` peut fusionner dans la règle existante au lieu de la dupliquer.

Réserver un peu de padding bas sur `.pcard .t` si le bouton chevauche le prix (ex. `padding-right:3.2rem` sur `.t` ou `padding-bottom` sur `.pcard-link`).

- [ ] **Step 4: Run tests**

Run: `node --test css/site.mobile.test.js`  
Expected: PASS.

- [ ] **Step 5: Do not commit** unless the user asks.

---

### Task 4: HTML rayons locaux

**Files:**
- Modify: `couture.html`, `broderie.html`, `patronage.html`, `maison.html`
- Optional Create then delete: `tools/rewrite-pcards.js` (script one-shot)

**Interfaces:**
- Consumes: structure actuelle `<a class="pcard" data-handle="…" data-rayon="…" href="…">…</a>`
- Produces: `<article class="pcard" data-handle data-rayon>` + `.pcard-link` + `.pcard-add` (SVG panier, `disabled` initial)

- [ ] **Step 1: Write a rewrite script**

Créer `tools/rewrite-pcards.js` qui, pour chaque fichier rayon, remplace chaque carte via regex prudente **ou** parse simple :

Pattern d’entrée (contenu réel dense sur une ligne) :

```html
<a class="pcard" data-handle="HANDLE" data-rayon="RAYON" href="HREF"><img …><span class="t">…</span></a>
```

Sortie :

```html
<article class="pcard" data-handle="HANDLE" data-rayon="RAYON"><a class="pcard-link" href="HREF"><img …><span class="t">…</span></a><button type="button" class="pcard-add" data-add-cart disabled aria-label="Ajouter au panier"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 6h15l-1.5 9h-12z"/><circle cx="9" cy="20" r="1.2" fill="currentColor" stroke="none"/><circle cx="18" cy="20" r="1.2" fill="currentColor" stroke="none"/><path d="M6 6L5 3H2"/></svg></button></article>
```

SVG = même path que l’icône `#cart-link` du header (copier depuis `index.html`).

- [ ] **Step 2: Run the script**

Run: `node tools/rewrite-pcards.js`  
Expected: les 4 fichiers modifiés ; compter `article class="pcard"` = ancien nombre de `a class="pcard"`.

Vérifier à la main un extrait `couture.html` (machines + un mannequin épuisé).

- [ ] **Step 3: Smoke presence test**

Si `js/cart.test.js` ou un test HTML liste les pages, s’assurer qu’il n’exige plus `<a class="pcard"`. Sinon ajouter dans `js/shopify-catalog.test.js` ou un petit test :

```javascript
test("les rayons HTML exposent article pcard et pcard-add", function () {
  var fs = require("fs");
  var path = require("path");
  ["couture.html", "broderie.html", "patronage.html", "maison.html"].forEach(function (name) {
    var html = fs.readFileSync(path.join(__dirname, "..", name), "utf8");
    assert.equal(html.indexOf('<a class="pcard"') === -1, true);
    assert.equal(html.indexOf('class="pcard"') !== -1, true);
    assert.equal(html.indexOf("data-add-cart") !== -1, true);
  });
});
```

Run: `node --test js/shopify-catalog.test.js`  
Expected: PASS.

- [ ] **Step 4: Remove one-shot script** (ou le garder si utile — YAGNI : supprimer `tools/rewrite-pcards.js` après usage).

- [ ] **Step 5: Do not commit** unless the user asks.

---

### Task 5: Thème — COLLECTION_TEMPLATE

**Files:**
- Modify: `tools/build-theme.js` (`COLLECTION_TEMPLATE`)
- Modify: `tools/build-theme.test.js`

**Interfaces:**
- Consumes: Liquid `product`, `product.selected_or_first_available_variant`.
- Produces: `article.pcard` + lien `/products/{{ handle }}` + bouton avec attributs data remplis (montant en décimal EUR via prix variant).

- [ ] **Step 1: Write failing build-theme assertions**

```javascript
test("COLLECTION_TEMPLATE expose pcard-add et article", function () {
  // après build ou en lisant la constante exportée / fichier généré
  var html = fs.readFileSync(path.join(themeDir, "templates/collection.liquid"), "utf8");
  // Si le test build régénère theme/ :
  assert.match(html, /<article class="pcard"/);
  assert.match(html, /data-add-cart/);
  assert.match(html, /pcard-link/);
  assert.equal(html.indexOf('<a class="pcard"') === -1, true);
});
```

Adapter au pattern exact de `build-theme.test.js` (souvent `node tools/build-theme.js` dans un before, ou assertion sur source string si exposée).

- [ ] **Step 2: Run to verify fail**

Run: `node --test tools/build-theme.test.js`  
Expected: FAIL.

- [ ] **Step 3: Replace COLLECTION_TEMPLATE card loop**

Remplacer le bloc `<a class="pcard"…></a>` par :

```javascript
  '        <article class="pcard" data-handle="{{ product.handle }}">',
  '          <a class="pcard-link" href="/products/{{ product.handle }}">',
  "          {%- if product.featured_image -%}",
  '          <img src="{{ product.featured_image | image_url: width: 600 }}" alt="{{ product.featured_image.alt | default: product.title | escape }}" loading="lazy">',
  "          {%- endif -%}",
  '          <span class="t"><b>{{ product.title | escape }}</b><span class="pr">{% render \'danelyz-price\', cents: v.price %}</span><span class="stock">{% if product.available %}En stock{% else %}Épuisé{% endif %}</span></span>',
  "          </a>",
  '          <button type="button" class="pcard-add" data-add-cart',
  '            data-handle="{{ product.handle }}"',
  '            data-title="{{ product.title | escape }}"',
  "            {% if product.available and v %}",
  '            data-variant-id="{{ v.id }}"',
  '            data-amount="{{ v.price | money_without_currency | replace: \',\', \'.\' }}"',
  '            data-currency="EUR"',
  '            aria-label="Ajouter {{ product.title | escape }} au panier"',
  "            {% else %}",
  "            disabled aria-disabled=\"true\"",
  '            aria-label="{{ product.title | escape }} indisponible"',
  "            {% endif %}",
  "          >",
  '            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 6h15l-1.5 9h-12z"/><circle cx="9" cy="20" r="1.2" fill="currentColor" stroke="none"/><circle cx="18" cy="20" r="1.2" fill="currentColor" stroke="none"/><path d="M6 6L5 3H2"/></svg>',
  "          </button>",
  "        </article>",
```

**Attention prix :** le site JS attend `data-amount` style `"190.00"` (Storefront). Vérifier le format `money_without_currency` en boutique EUR ; si le séparateur est une virgule, le `replace` ci-dessus suffit. Si `v.id` Liquid n’est pas un GID, utiliser le format déjà employé ailleurs dans le thème pour le checkout Storefront — **aligner sur ce que `#buy` reçoit déjà en fiche thème** (grep `data-variant-id` dans `build-theme.js` / `product` template). Si la fiche thème pose un GID via JS Storefront seulement, alors sur collection : soit laisser `data-handle` et faire peupler le bouton par `loadRayon`+`applyCard` (ajouter `data-handle` + script `loadRayon` sur collection), soit peupler variant id comme la fiche.

**Décision plan (explicite) :** sur collection Liquid, poser `data-handle` sur l’article et inclure le même script `DanelyzShopify.loadRayon(document, DanelyzShopifyConfig, fetch);` déjà utilisé sur les rayons HTML convertis, pour que `applyCard` remplisse variant/montant comme en local. Le bouton démarre `disabled` ; Liquid peut préremplir titre/stock pour le SEO visuel. Simplifier le bouton Liquid :

```javascript
  '          <button type="button" class="pcard-add" data-add-cart disabled aria-label="Ajouter au panier">…svg…</button>',
```

Et s’assurer que la page collection charge `shopify-catalog.js` + `loadRayon` (déjà le cas si le layout thème injecte les scripts rayon — vérifier `build-theme.js` layout ; si collection n’appelle pas `loadRayon`, ajouter l’appel dans le template ou le layout collection).

- [ ] **Step 4: Build + tests**

Run: `node tools/build-theme.js`  
Run: `node --test tools/build-theme.test.js js/cart.test.js js/shopify-catalog.test.js css/site.mobile.test.js`  
Expected: PASS.

- [ ] **Step 5: Do not commit** unless the user asks.  
Ne pas `theme push` sans oui utilisateur.

---

### Task 6: Vérifications manuelles (ops)

**Files:** aucun (ops).

- [ ] **Step 1: Suite locale**

Run: `node --test js/cart.test.js js/shopify-catalog.test.js css/site.mobile.test.js tools/build-theme.test.js`  
Expected: 0 fail.

- [ ] **Step 2: Preview local**

Ouvrir `couture.html` (serveur local ou fichier) : bouton bas-droite ; clic → badge ; mannequin disabled ; clic image → fiche.

- [ ] **Step 3: Deploy thème seulement après oui**

Si l’utilisateur dit oui :

```
node tools/build-theme.js
npx --yes @shopify/cli@5.2.1 theme push --theme 201121202563 --path theme --store univers-de-danelyz.myshopify.com --allow-live --json
```

Expected: `"status": "success"`.

Checklist live 375 / 1440 : badge, « Ajouté », épuisé disabled, lien fiche OK.

---

## Self-review (author)

1. **Spec coverage:** markup article+lien+bouton → T4/T5 ; applyCard/loadRayon → T1 ; cart delegation + feedback → T2 ; CSS 44px → T3 ; épuisé disabled → T1/T2 ; thème → T5 ; manuel → T6.
2. **Placeholders:** aucun TBD ; format `data-amount` Liquid tranché via `loadRayon` sur collection.
3. **Names:** `data-add-cart`, `.pcard-add`, `.pcard-link`, `applyCard`, `ADD_FEEDBACK_MS` cohérents.
