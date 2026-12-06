# Catalogue collections Shopify Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un produit ajouté à une collection Shopify apparaît sur la page rayon correspondante, sans modifier le code HTML.

**Architecture:** Les étagères des pages rayon portent `data-collection="{handle}"` et un `.pg` vide. En local, `loadRayon` charge chaque collection via Storefront et injecte des cartes `pcard`. Sur le thème, `tools/build-theme.js` remplace chaque `.pg` vide d’une étagère `data-collection` par une boucle Liquid ; `loadRayon` ne remplit que les `.pg` encore vides, donc il ne double pas les cartes déjà rendues par Shopify.

**Tech Stack:** HTML, JavaScript sans framework (`js/shopify-catalog.js`), Liquid via `tools/build-theme.js`, Storefront GraphQL, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-05-catalogue-collections-design.md`

## Global Constraints

- **Markup carte (2026-12-06) :** `buildCard` et Liquid émettent `<article class="pcard">` + `.pcard-link` + `.pcard-add[data-add-cart]` (même contrat que l’ajout panier rayon). Pas de `<a class="pcard">`.
- Handles collection (fixes) : `couture-machines`, `couture-coupe`, `couture-epingles`, `couture-mercerie`, `couture-mannequins`, `broderie-fils`, `broderie-aiguilles`, `broderie-ciseaux`, `broderie-stabilisateurs`, `broderie-motifs`, `patronage`, `maison`.
- Handle produit / collection : `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
- Carte = photo, titre, prix du premier variant `availableForSale`, « En stock » ou « Épuisé », lien fiche, bouton ajouter.
- Collection vide = titre d’étagère seul, pas de phrase « Bientôt disponible ».
- Les pages HTML source ne contiennent jamais `{{` ni `{%`.
- Formation, Viking, Broderie à façon restent hors collections (liens WhatsApp inchangés).
- Trois essais Storefront espacés d’une seconde, comme aujourd’hui.
- Aucun commit sans demande de l’utilisateur. PowerShell : pas de `&&` ; pas de `node -e` avec guillemets complexes.
- Ne pas relancer `tools/build-pages.js` pour régénérer les grilles à la main.

## File Structure

- `js/shopify-catalog.js` — `buildCard`, `lookupCollections`, `nodesForCollections`, `fillCollectionShelf`, extension de `loadRayon`.
- `js/shopify-catalog.test.js` — tests TDD pour collections et cartes.
- `tools/build-theme.js` — `COLLECTION_CARD`, `expandCollectionShelves`, export ; `COLLECTION_TEMPLATE` réutilise `COLLECTION_CARD`.
- `tools/build-theme.test.js` — vérifie la transformation Liquid et l’absence de `data-handle` produit sur les pages rayon.
- `couture.html`, `broderie.html`, `patronage.html`, `maison.html` — étagères `data-collection`, `.pg` vides.
- Shopify Admin (hors dépôt) — créer les 12 collections et y ranger les produits existants.

---

### Task 1: Cartes et lecture Storefront des collections

**Files:**
- Modify: `js/shopify-catalog.js`
- Test: `js/shopify-catalog.test.js`

**Interfaces:**
- Consumes: `isValidHandle`, `formatPrice`, `pickVariant`, `normalizeProduct`, `ficheUrl`, `storefront`, `withRetries`, déjà exportés ou internes.
- Produces:
  - `buildCard(doc, product, rayon, urls)` → élément `article.pcard` avec `data-handle`, `data-rayon`, enfant `.pcard-link` (`href`, `img`, `.t > b`, `.pr`, `.stock`) et `.pcard-add[data-add-cart]` (attributs via `applyCard` ou équivalent).
  - `lookupCollections(handles)` → `{ query, variables }` (aliases `c0`, `c1`, …).
  - `nodesForCollections(data, handles)` → tableau de `{ handle, products: Product[] }` (collection absente = `products: []`).
  - `fillCollectionShelf(shelf, products, urls)` → vide `.pg` puis y ajoute une carte par produit.
  - `loadRayon` appelle aussi le remplissage des `[data-collection]` dont `.pg` est vide.

- [ ] **Step 1: Write the failing tests**

Ajouter à la fin de `js/shopify-catalog.test.js` :

```javascript
test("buildCard pose photo, titre, prix, stock et lien", function () {
  var doc = {
    createElement: function (tag) { return el(tag, ""); }
  };
  var product = {
    handle: "non-tisse",
    title: "NON TISSE",
    imageUrl: "https://cdn.example/n.png",
    imageAlt: "Non-tissé",
    variants: [{ id: "gid://shopify/ProductVariant/1", availableForSale: true, price: { amount: "18.00", currencyCode: "EUR" } }]
  };
  var card = shop.buildCard(doc, product, "broderie", undefined);
  assert.equal(card.tagName === "ARTICLE" || card.tagName === "article", true);
  assert.equal(card.className.indexOf("pcard") !== -1, true);
  assert.equal(card.getAttribute("data-handle"), "non-tisse");
  assert.equal(card.getAttribute("data-rayon"), "broderie");
  assert.equal(card.getAttribute("href"), null);
  assert.equal(card.querySelector(".pcard-link").getAttribute("href"), "produit.html?handle=non-tisse&rayon=broderie");
  assert.equal(card.querySelector("img").src, "https://cdn.example/n.png");
  assert.equal(card.querySelector("b").textContent, "NON TISSE");
  assert.equal(card.querySelector(".pr").textContent, "18,00 €");
  assert.equal(card.querySelector(".stock").textContent, "En stock");
  var add = card.querySelector("[data-add-cart]");
  assert.equal(!!add, true);
  assert.equal(add.disabled, false);
  assert.equal(add.getAttribute("data-variant-id"), "gid://shopify/ProductVariant/1");
});

test("buildCard sans variant dispo affiche Épuisé et désactive pcard-add", function () {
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
            variants: { edges: [{ node: { id: "gid://shopify/ProductVariant/9", availableForSale: true, price: { amount: "25.90", currencyCode: "EUR" } } }] }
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
    variants: [{ id: "gid://shopify/ProductVariant/3", availableForSale: true, price: { amount: "1.00", currencyCode: "EUR" } }]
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
                    variants: { edges: [{ node: { id: "gid://shopify/ProductVariant/4", availableForSale: true, price: { amount: "8.00", currencyCode: "EUR" } } }] }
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
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test js/shopify-catalog.test.js`

Expected: FAIL — `buildCard` / `lookupCollections` / `nodesForCollections` / `fillCollectionShelf` undefined (ou assertions `loadRayon` qui échouent).

- [ ] **Step 3: Implement minimal code in `js/shopify-catalog.js`**

Ajouter près de `PRODUCT_FIELDS` :

```javascript
var COLLECTION_PRODUCT_FIELDS = "handle title description featuredImage { url altText } variants(first: 20) { edges { node { id availableForSale price { amount currencyCode } } } }";

function lookupCollections(handles) {
  var selections = handles.map(function (handle, index) {
    return "c" + index + ": collection(handle: \"" + handle + "\") { handle products(first: 50) { edges { node { " + COLLECTION_PRODUCT_FIELDS + " } } } }";
  });
  return { query: "query CollectionsByHandle { " + selections.join(" ") + " }", variables: {} };
}

function nodesForCollections(data, handles) {
  return handles.map(function (handle, index) {
    var node = data && data["c" + index];
    if (!node || node.handle !== handle) return { handle: handle, products: [] };
    var edges = node.products && node.products.edges ? node.products.edges : [];
    return {
      handle: handle,
      products: edges.map(function (edge) { return normalizeProduct(edge.node); })
    };
  });
}

function buildCard(doc, product, rayon, urls) {
  var card = doc.createElement("a");
  card.className = "pcard";
  card.setAttribute("data-handle", product.handle);
  if (rayon) card.setAttribute("data-rayon", rayon);
  card.setAttribute("href", ficheUrl(product.handle, rayon, urls));
  if (typeof product.imageUrl === "string" && product.imageUrl.indexOf("https://") === 0) {
    var img = doc.createElement("img");
    img.src = product.imageUrl;
    img.alt = product.imageAlt || product.title;
    img.loading = "lazy";
    card.appendChild(img);
  }
  var wrap = doc.createElement("span");
  wrap.className = "t";
  var title = doc.createElement("b");
  title.textContent = product.title;
  wrap.appendChild(title);
  var price = doc.createElement("span");
  price.className = "pr";
  var stock = doc.createElement("span");
  stock.className = "stock";
  var variant = pickVariant(product.variants);
  var shown = variant || (product.variants && product.variants[0]);
  if (shown && shown.price) price.textContent = formatPrice(shown.price.amount, shown.price.currencyCode);
  stock.textContent = variant ? "En stock" : "Épuisé";
  wrap.appendChild(price);
  wrap.appendChild(stock);
  card.appendChild(wrap);
  return card;
}

function fillCollectionShelf(shelf, products, urls) {
  var pg = shelf.querySelector(".pg");
  if (!pg || pg.childNodes.length) return;
  var rayon = shelf.getAttribute("data-rayon");
  var doc = shelf.ownerDocument || (pg.ownerDocument);
  products.forEach(function (product) {
    pg.appendChild(buildCard(doc, product, rayon, urls));
  });
}
```

Dans `loadRayon`, après le bloc `data-handle` existant (le garder), ajouter :

```javascript
var shelves = Array.prototype.slice.call(doc.querySelectorAll("[data-collection]"));
var collectionHandles = [];
shelves.forEach(function (shelf) {
  var handle = shelf.getAttribute("data-collection");
  if (isValidHandle(handle)) collectionHandles.push(handle);
});
if (!collectionHandles.length) return Promise.resolve(); // seulement si aucun data-handle non plus — adapter : chaîner après les handles
```

Implémentation concrète de la fin de `loadRayon` (remplacer le `return withRetries…` actuel par une chaîne qui fait d’abord les handles s’il y en a, puis les collections) :

```javascript
function loadRayon(doc, config, fetchImpl, delayMs) {
  if (delayMs === undefined) delayMs = 1000;
  var cards = Array.prototype.slice.call(doc.querySelectorAll("[data-handle]"));
  cards.forEach(function (card) {
    var handle = card.getAttribute("data-handle");
    var rayon = card.getAttribute("data-rayon");
    if (isValidHandle(handle)) card.setAttribute("href", ficheUrl(handle, rayon, config.urls));
  });
  var shelves = Array.prototype.slice.call(doc.querySelectorAll("[data-collection]"));
  if (!config.myshopifyDomain || !config.storefrontToken) return Promise.resolve();

  var handles = [];
  cards.forEach(function (card) {
    var handle = card.getAttribute("data-handle");
    if (isValidHandle(handle)) handles.push(handle);
  });
  var collectionHandles = [];
  shelves.forEach(function (shelf) {
    var handle = shelf.getAttribute("data-collection");
    if (isValidHandle(handle)) collectionHandles.push(handle);
  });

  var chain = Promise.resolve();
  if (handles.length) {
    var request = lookupByHandles(handles);
    chain = chain.then(function () {
      return withRetries(function () {
        return storefront(config, request.query, request.variables, fetchImpl);
      }, 3, delayMs);
    }).then(function (data) {
      var byHandle = {};
      nodesForHandles(data, handles).forEach(function (node) {
        var product = normalizeProduct(node);
        byHandle[product.handle] = product;
      });
      cards.forEach(function (card) {
        var product = byHandle[card.getAttribute("data-handle")];
        if (product) applyCard(card, product);
      });
    }).catch(function () { return undefined; });
  }
  if (collectionHandles.length) {
    var collReq = lookupCollections(collectionHandles);
    chain = chain.then(function () {
      return withRetries(function () {
        return storefront(config, collReq.query, collReq.variables, fetchImpl);
      }, 3, delayMs);
    }).then(function (data) {
      var byCollection = {};
      nodesForCollections(data, collectionHandles).forEach(function (entry) {
        byCollection[entry.handle] = entry.products;
      });
      shelves.forEach(function (shelf) {
        var handle = shelf.getAttribute("data-collection");
        var products = byCollection[handle] || [];
        fillCollectionShelf(shelf, products, config.urls);
      });
    }).catch(function () { return undefined; });
  }
  return chain;
}
```

Exporter `buildCard`, `lookupCollections`, `nodesForCollections`, `fillCollectionShelf`.

Note : dans les tests, `el()` ne pose pas `ownerDocument`. Pour `fillCollectionShelf` / `buildCard` dans les tests, passer un `doc` avec `createElement`, et dans `fillCollectionShelf` utiliser :

```javascript
var doc = shelf.ownerDocument;
if (!doc || !doc.createElement) {
  // tests : le premier argument products + urls ; buildCard reçoit doc injecté via shelf._doc si besoin
}
```

Plus simple pour les tests : enrichir `el` ou poser `shelf.ownerDocument = { createElement: function (tag) { return el(tag, ""); } }` dans le test `loadRayon remplit…` et `fillCollectionShelf`. Adapter `fillCollectionShelf` :

```javascript
function fillCollectionShelf(shelf, products, urls) {
  var pg = shelf.querySelector(".pg");
  if (!pg || pg.childNodes.length) return;
  var doc = shelf.ownerDocument;
  if (!doc || typeof doc.createElement !== "function") return;
  var rayon = shelf.getAttribute("data-rayon");
  products.forEach(function (product) {
    pg.appendChild(buildCard(doc, product, rayon, urls));
  });
}
```

Et dans le test `loadRayon remplit…`, avant l’appel :

```javascript
shelf.ownerDocument = doc;
pg.ownerDocument = doc;
```

(avec `doc.createElement` déjà défini).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test js/shopify-catalog.test.js`

Expected: PASS (tous les tests du fichier).

- [ ] **Step 5: Commit** (seulement si l’utilisateur le demande)

```bash
git add js/shopify-catalog.js js/shopify-catalog.test.js
git commit -m "Charge les cartes rayon depuis les collections Storefront."
```

---

### Task 2: Transformation Liquid dans `build-theme.js`

**Files:**
- Modify: `tools/build-theme.js`
- Test: `tools/build-theme.test.js`

**Interfaces:**
- Consumes: `assertNoLiquid` sur les sources **avant** expansion ; `rewriteHtml` / `mainOf` après expansion.
- Produces: `expandCollectionShelves(html)` → HTML avec boucles Liquid dans chaque `.pg` d’un `[data-collection]` ; `COLLECTION_CARD` fragment partagé avec `COLLECTION_TEMPLATE`.

- [ ] **Step 1: Write the failing tests**

Ajouter dans `tools/build-theme.test.js` :

```javascript
test("expandCollectionShelves injecte la boucle Liquid", function () {
  var html = [
    '<div class="shop-block shelf" id="motifs" data-collection="broderie-motifs" data-rayon="broderie">',
    "<h3>Motifs</h3>",
    '<div class="pg"></div>',
    "</div>"
  ].join("");
  var out = theme.expandCollectionShelves(html);
  assert.equal(out.indexOf('data-collection="broderie-motifs"') > -1, true);
  assert.equal(out.indexOf("{%- for product in collections['broderie-motifs'].products -%}") > -1, true);
  assert.equal(out.indexOf('class="pcard"') > -1, true);
  assert.equal(out.indexOf("{% render 'danelyz-price'") > -1, true);
  assert.equal(out.indexOf("?rayon=broderie") > -1, true);
});

test("expandCollectionShelves refuse un handle invalide", function () {
  assert.throws(function () {
    theme.expandCollectionShelves('<div data-collection="Bad Handle"><div class="pg"></div></div>');
  }, /collection/i);
});
```

Mettre à jour le test existant `les pages et la fiche reprennent le contenu local` **après** Task 3 (pages HTML changées). Pour Task 2 seulement, tester `expandCollectionShelves` isolé ; ajouter aussi :

```javascript
test("themeFiles expand les data-collection sur une page rayon factice", function () {
  var sources = minimalSources(); // réutiliser le helper existant du fichier s'il y en a, sinon construire comme les autres tests
  // Si realFiles() lit le disque, ce test isolé appelle expandCollectionShelves uniquement (ci-dessus).
});
```

Si le fichier de test n’a pas de `minimalSources`, se limiter aux deux tests `expandCollectionShelves` ci-dessus et exporter la fonction.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tools/build-theme.test.js`

Expected: FAIL — `expandCollectionShelves` undefined.

- [ ] **Step 3: Implement `expandCollectionShelves` and reuse card markup**

Dans `tools/build-theme.js`, factoriser le markup carte :

```javascript
var COLLECTION_CARD = [
  "        {%- assign v = product.selected_or_first_available_variant -%}",
  '        <a class="pcard" href="/products/{{ product.handle }}{{ rayon_qs }}">',
  "          {%- if product.featured_image -%}",
  '          <img src="{{ product.featured_image | image_url: width: 600 }}" alt="{{ product.featured_image.alt | default: product.title | escape }}" loading="lazy">',
  "          {%- endif -%}",
  '          <span class="t"><b>{{ product.title | escape }}</b><span class="pr">{% render \'danelyz-price\', cents: v.price %}</span><span class="stock">{% if product.available %}En stock{% else %}Épuisé{% endif %}</span></span>',
  "        </a>"
].join("\n");

function collectionLoop(handle, rayon) {
  if (!HANDLE.test(handle)) throw new Error("Handle de collection refusé : " + handle);
  var rayonQs = rayon && /^[a-z-]+$/.test(rayon) ? "?rayon=" + rayon : "";
  return [
    "        {%- assign rayon_qs = '" + rayonQs + "' -%}",
    "        {%- for product in collections['" + handle + "'].products -%}",
    COLLECTION_CARD,
    "        {%- endfor -%}"
  ].join("\n");
}

function expandCollectionShelves(html) {
  return html.replace(
    /(<[^>]*\bdata-collection="([^"]+)"[^>]*>)([\s\S]*?)(<div class="pg[^"]*"><\/div>)/g,
    function (whole, open, handle, middle, pg) {
      var rayonMatch = /\bdata-rayon="([^"]+)"/.exec(open + middle);
      var rayon = rayonMatch ? rayonMatch[1] : "";
      var classMatch = /class="(pg[^"]*)"/.exec(pg);
      var pgClass = classMatch ? classMatch[1] : "pg";
      return open + middle + '<div class="' + pgClass + '">\n' + collectionLoop(handle, rayon) + "\n      </div>";
    }
  );
}
```

Appeler `expandCollectionShelves` **après** `assertNoLiquid` et **avant** / **dans** `mainOf`, sur le HTML du `<main>` uniquement :

Trouver `mainOf` et l’adapter :

```javascript
function mainOf(name, html, assets) {
  var main = between(html, "<main", "</main>", name);
  // existing extraction of inner main…
  var inner = /* comme aujourd’hui */;
  inner = expandCollectionShelves(inner);
  return rewriteHtml(inner, assets);
}
```

Lire la fonction `mainOf` actuelle et n’y injecter `expandCollectionShelves` qu’une fois le HTML du contenu obtenu, **après** `assertNoLiquid` global (les sources restent sans Liquid ; seul le snippet thème en contient).

Mettre à jour `COLLECTION_TEMPLATE` pour utiliser `COLLECTION_CARD` avec `rayon_qs` vide :

```javascript
var COLLECTION_TEMPLATE = [
  '<section class="alt dept page-top">',
  '  <div class="wrap">',
  '    <header class="dept-head">',
  "      <h1>{{ collection.title | escape }}</h1>",
  "    </header>",
  "    {%- paginate collection.products by 50 -%}",
  '    <div class="shop-block shelf">',
  '      <div class="pg">',
  "        {%- assign rayon_qs = '' -%}",
  "        {%- for product in collection.products -%}",
  COLLECTION_CARD,
  "        {%- endfor -%}",
  "      </div>",
  "    </div>",
  "    {%- if paginate.pages > 1 -%}",
  "    <p>{{ paginate | default_pagination }}</p>",
  "    {%- endif -%}",
  "    {%- endpaginate -%}",
  "  </div>",
  "</section>",
  ""
].join("\n");
```

Exporter `expandCollectionShelves` dans `module.exports`.

- [ ] **Step 4: Run tests**

Run: `node --test tools/build-theme.test.js`

Expected: PASS pour les nouveaux tests ; les anciens passent encore (pages HTML pas encore vidées).

- [ ] **Step 5: Commit** (si demandé)

```bash
git add tools/build-theme.js tools/build-theme.test.js
git commit -m "Injecte les boucles Liquid des collections dans le thème."
```

---

### Task 3: Pages rayon en étagères `data-collection`

**Files:**
- Modify: `couture.html`, `broderie.html`, `patronage.html`, `maison.html`
- Modify: `js/shopify-catalog.test.js` (test qui listait tous les `data-handle`)
- Modify: `tools/build-theme.test.js` (assertions `data-handle` → `data-collection`)

**Interfaces:**
- Consumes: handles de collection du tableau spec.
- Produces: pages sans cartes produit en dur ; Viking / Broderie à façon inchangés hors `.pg`.

- [ ] **Step 1: Update the inventory test to expect collections**

Remplacer le test `chaque page rayon porte les identifiants prévus` (ou équivalent qui lit `data-handle`) par :

```javascript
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
```

Dans `tools/build-theme.test.js`, remplacer :

```javascript
assert.equal(files["snippets/page-couture.liquid"].indexOf('data-handle="machine-a-coudre-elna-exp-530"') > -1, true);
assert.equal(files["snippets/page-couture.liquid"].indexOf('href="/products/machine-a-coudre-elna-exp-530?rayon=couture"') > -1, true);
```

par :

```javascript
assert.equal(files["snippets/page-couture.liquid"].indexOf('data-collection="couture-machines"') > -1, true);
assert.equal(files["snippets/page-couture.liquid"].indexOf("collections['couture-machines'].products") > -1, true);
assert.equal(files["snippets/page-couture.liquid"].indexOf("?rayon=couture") > -1, true);
assert.equal(files["snippets/page-broderie.liquid"].indexOf("collections['broderie-motifs'].products") > -1, true);
assert.equal(files["snippets/page-maison.liquid"].indexOf("collections['maison'].products") > -1, true);
assert.equal(files["snippets/page-patronage.liquid"].indexOf("collections['patronage'].products") > -1, true);
```

- [ ] **Step 2: Run tests — expect FAIL on HTML content**

Run: `node --test js/shopify-catalog.test.js tools/build-theme.test.js`

Expected: FAIL — anciennes pages n’ont pas encore `data-collection` / ont encore `data-handle`.

- [ ] **Step 3: Rewrite shelves in the four HTML pages**

**`couture.html`** — garder le lien Viking ; remplacer chaque grille :

```html
    <p><a class="btn btn-ghost" href="viking.html">Husqvarna Viking Emerald 118, tarif sur demande</a></p>
    <div class="shop-block shelf" id="machines" data-collection="couture-machines" data-rayon="couture">
      <h3>Machines</h3>
      <div class="pg"></div>
    </div>
    <div class="shop-block shelf" id="coupe" data-collection="couture-coupe" data-rayon="couture">
      <h3>Coupe</h3>
      <p class="cat">Ciseaux et couteaux rotatifs, pour le tissu et non pour le papier.</p>
      <div class="pg"></div>
    </div>
    <div class="shop-block shelf" id="epingles" data-collection="couture-epingles" data-rayon="couture">
      <h3>Épingles</h3>
      <p class="cat">Pour maintenir le tissu avant de piquer. Les boîtes aimantées se posent à côté de la machine.</p>
      <div class="pg"></div>
    </div>
    <div class="shop-block shelf" id="mercerie" data-collection="couture-mercerie" data-rayon="couture">
      <h3>Mercerie</h3>
      <p class="cat">Le petit matériel qui suit la machine.</p>
      <div class="pg"></div>
    </div>
    <div class="shop-block shelf" id="mannequins" data-collection="couture-mannequins" data-rayon="couture">
      <h3>Mannequins</h3>
      <p class="cat">Les deux tailles sont indiquées épuisées tant que le stock ne revient pas.</p>
      <div class="pg"></div>
    </div>
```

**`broderie.html`** — garder le bouton Broderie à façon et la nav `#fils`… ; chaque shelf :

```html
    <div class="shop-block shelf" id="fils" data-collection="broderie-fils" data-rayon="broderie">
      <h3>Fils</h3>
      <p class="cat">Bobines à broder, fil de canette et coffrets pour démarrer une palette.</p>
      <div class="pg"></div>
    </div>
```

(idem `aiguilles` → `broderie-aiguilles`, `ciseaux` → `broderie-ciseaux`, `stabilisateurs` → `broderie-stabilisateurs`, `motifs` → `broderie-motifs` ; Motifs sans `<p class="cat">` comme aujourd’hui.)

**`patronage.html`** :

```html
    <div class="shop-block shelf" id="kit" data-collection="patronage" data-rayon="patronage">
      <div class="pg cols3"></div>
    </div>
```

**`maison.html`** :

```html
    <div class="shop-block shelf" id="articles" data-collection="maison" data-rayon="maison">
      <div class="pg cols3"></div>
    </div>
```

Ne pas toucher header/footer.

- [ ] **Step 4: Run all related tests**

Run: `node --test js/shopify-catalog.test.js tools/build-theme.test.js`

Expected: PASS.

- [ ] **Step 5: Commit** (si demandé)

```bash
git add couture.html broderie.html patronage.html maison.html js/shopify-catalog.test.js tools/build-theme.test.js
git commit -m "Branche les rayons sur des collections Shopify vides côté HTML."
```

---

### Task 4: Créer les collections et y ranger les produits (Shopify)

**Files:** aucun fichier du dépôt (Admin Shopify uniquement).

**Interfaces:**
- Consumes: liste des handles produit déjà utilisés (test inventaire Task 3 / anciennes cartes).
- Produces: 12 collections manuelles publiées sur Online Store + Headless si besoin ; produits existants membres.

- [ ] **Step 1: Create the twelve manual collections**

Via Admin Shopify ou Admin GraphQL (`collectionCreate`), créer chaque collection avec **handle exact** et titre lisible (ex. handle `broderie-motifs`, titre « Broderie — Motifs »). Type : **manuelle**. Publier sur les canaux utilisés par la boutique (Online Store + catalogue Headless si présent).

- [ ] **Step 2: Assign existing products**

Ranger les produits selon l’ancien découpage des pages (référence : historique git de `broderie.html` / `couture.html` avant Task 3, ou le test inventaire dans le commit précédent). Exemples :

| Collection | Produits (handles) |
| --- | --- |
| `couture-machines` | `machine-a-coudre-elna-exp-530`, `surjeteuse-admire-1000-pfaff` |
| `broderie-motifs` | `5-motifs-a-broder` |
| `patronage` | `kit-coupe-d-or` |
| `maison` | `presse-a-repasser-vapeur-sp8000-de-domena`, `turbine-a-glaces-avec-compresseur-domo-do9066i-acier-inoxidable`, `extracteur-de-jus-design-savourez-la-fraicheur-avec-style` |

Compléter coupe / épingles / mercerie / mannequins / fils / aiguilles / ciseaux / stabilisateurs de la même façon (tous les handles qui étaient sur ces étagères).

- [ ] **Step 3: Smoke-check with TEST**

1. Ajouter le produit `test` à `broderie-motifs`.
2. Ouvrir `/pages/broderie` (thème publié ou aperçu) → carte TEST visible sous Motifs.
3. Retirer `test` de la collection → carte absente.
4. Vérifier qu’un rayon déjà peuplé (ex. Fils) montre encore ses articles.

- [ ] **Step 4: Rebuild and push theme if the live theme is already « Danélyz local »**

```powershell
node tools/build-theme.js
npx shopify theme push --unpublished
```

Ne publier le thème live qu’après oui explicite de l’utilisateur (contrainte thème existante).

---

## Self-review (plan vs spec)

| Spec | Task |
| --- | --- |
| Collections par sous-rayon + handles | Task 3 + Task 4 |
| Cartes auto photo/titre/prix/stock | Task 1 `buildCard` + Task 2 Liquid |
| Local Storefront + thème Liquid | Task 1 + Task 2 |
| `.pg` déjà rempli → pas de double carte | Task 1 `fillCollectionShelf` |
| Collection vide = pas de phrase | Task 1 / 2 (boucle vide) |
| Hors WhatsApp pages | Task 3 conserve les liens |
| Migration une fois | Task 4 |
| HTML source sans Liquid | Task 2 (`assertNoLiquid` puis expand) |

Pas de TBD. Signatures `buildCard` / `lookupCollections` / `expandCollectionShelves` alignées entre tâches.
