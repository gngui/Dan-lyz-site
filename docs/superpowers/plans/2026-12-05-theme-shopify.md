# Thème Shopify « Danélyz local » Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `https://danelyz.com/` affiche le site écrit en local, servi par Shopify comme thème de la boutique, à la place de Homelife.

**Architecture:** `tools/build-theme.js` fabrique un thème Shopify dans `theme/` à partir des dix pages HTML, de `css/site.css`, des scripts de `js/` et de `images/`. `js/shopify-catalog.js` apprend un jeu d’adresses facultatif (`config.urls`) pour que les mêmes scripts servent en local et dans le thème. Le thème est envoyé non publié avec Shopify CLI, vérifié sur son aperçu, puis publié après un oui explicite.

**Tech Stack:** HTML statique, CSS existant, JavaScript sans framework, Liquid, `node --test`, Node 22.14, Shopify CLI 5.2.1 lancé par `npx` (rien n’est ajouté au dépôt).

**Spec:** `docs/superpowers/specs/2026-12-05-theme-shopify-design.md`

## Global Constraints

- Boutique : `univers-de-danelyz.myshopify.com`. Domaine principal : `danelyz.com`. Ne changer ni l’un ni l’autre. Ne rien changer chez Namecheap.
- Handle : `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
- Sans `config.urls`, `js/shopify-catalog.js` se comporte comme aujourd’hui. Les 41 tests actuels passent sans modification.
- `js/cart.js`, `js/site.js`, `css/site.css` et les dix pages HTML ne sont pas modifiés.
- Adresses du thème : `/`, `/#contact`, `/pages/<ancre>`, `/products/<handle>` suivi de `?rayon=<rayon>` quand le rayon est connu.
- Ancres des huit pages : `couture`, `broderie`, `patronage`, `formation`, `maison`, `apropos`, `broderie-facon`, `viking`.
- Jeton Storefront : 32 caractères hexadécimaux, jamais `shpat_`. Il n’est écrit que dans `theme/config/settings_data.json`. Il n’est jamais affiché dans le terminal ni recopié dans une réponse.
- `theme/` est dans `.gitignore` et n’est jamais modifié à la main. Ne pas committer `js/shopify-config.js`.
- Aucun commit sans demande de l’utilisateur. Aucun `git push --force`.
- Le thème est envoyé non publié sous le nom « Danélyz local ». Il n’est publié qu’après un oui explicite de l’utilisateur. Homelife n’est ni modifié ni supprimé.
- Ne pas relancer `tools/build-pages.js`. Ne pas toucher à `.github/workflows/pages.yml`.
- PowerShell : pas de `&&`, pas de `node -e` avec des guillemets ; écrire un fichier de script.

## File Structure

- `js/shopify-catalog.js` — reçoit `urls` dans `ficheUrl` et `rayonHref`, et une lecture de l’identifiant dans le chemin (`parseFicheLocation`).
- `js/shopify-catalog.test.js` — cinq tests de plus pour ces adresses.
- `tools/build-theme.js` — fabrication du thème. Fonctions pures exportées, puis `build()` qui écrit `theme/`. Lancé seul, il fabrique `theme/` à la racine du dépôt.
- `tools/build-theme.test.js` — tests de la fabrication.
- `.gitignore` — ajoute `theme/`.
- `theme/` — produit, non suivi par Git.

---

### Task 1: Adresses du thème dans le catalogue

**Files:**
- Modify: `js/shopify-catalog.js:321-330` (`ficheUrl`, `rayonHref`), `:376-383` (`loadRayon`), `:444-452` (`loadFiche`), `:488-511` (exports)
- Test: `js/shopify-catalog.test.js` (ajout en fin de fichier)

**Interfaces:**
- Consumes: `isValidHandle`, `knownRayon`, `parseFicheQuery`, `RAYONS`, déjà dans le fichier.
- Produces: `ficheUrl(handle, rayon, urls)`, `rayonHref(rayon, urls)`, `parseFicheLocation(loc)` qui renvoie `{ handle: string|null, rayon: string|null }`. `urls` vaut `{ home: "/", fiche: "/products/", rayons: { couture: "/pages/couture", … } }` ou `undefined`. `loadRayon` et `loadFiche` lisent `config.urls`.

- [ ] **Step 1: Write the failing tests**

Ajouter à la fin de `js/shopify-catalog.test.js` :

```javascript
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
                variants: { edges: [{ node: { id: "gid://shopify/ProductVariant/7", availableForSale: true, price: { amount: "190.00", currencyCode: "EUR" } } }] }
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
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test js/shopify-catalog.test.js js/cart.test.js`
Expected: 41 pass, 5 fail. Les échecs citent `/products/elna-experience-530?rayon=couture`, `shop.parseFicheLocation is not a function`, et les `href` attendus.

- [ ] **Step 3: Write the implementation**

Dans `js/shopify-catalog.js`, remplacer `ficheUrl` et `rayonHref` par :

```javascript
  function ficheUrl(handle, rayon, urls) {
    if (!isValidHandle(handle)) throw new Error("invalid handle");
    if (urls && urls.fiche) {
      var themed = urls.fiche + handle;
      if (knownRayon(rayon)) themed += "?rayon=" + rayon;
      return themed;
    }
    var url = "produit.html?handle=" + handle;
    if (knownRayon(rayon)) url += "&rayon=" + rayon;
    return url;
  }

  function rayonHref(rayon, urls) {
    if (urls && urls.rayons) {
      if (knownRayon(rayon) && typeof urls.rayons[rayon] === "string") return urls.rayons[rayon];
      return urls.home || "/";
    }
    return knownRayon(rayon) ? RAYONS[rayon] : "index.html";
  }

  function handleFromPath(pathname) {
    var path = typeof pathname === "string" ? pathname : "";
    var marker = "/products/";
    var at = path.lastIndexOf(marker);
    if (at === -1) return null;
    var segment = path.slice(at + marker.length).split("/")[0];
    return isValidHandle(segment) ? segment : null;
  }

  function parseFicheLocation(loc) {
    var search = loc && typeof loc.search === "string" ? loc.search : "";
    var parsed = parseFicheQuery(search);
    var raw = search.charAt(0) === "?" ? search.slice(1) : search;
    if (!parsed.handle && !new URLSearchParams(raw).has("handle")) {
      parsed.handle = handleFromPath(loc && loc.pathname);
    }
    return parsed;
  }
```

Dans `loadRayon`, remplacer la ligne qui pose le lien :

```javascript
      if (isValidHandle(handle)) card.setAttribute("href", ficheUrl(handle, rayon, config.urls));
```

Dans `loadFiche`, remplacer la lecture de l’adresse et le lien **Retour** :

```javascript
    var parsed = parseFicheLocation(loc);
```

```javascript
    if (back) back.setAttribute("href", rayonHref(parsed.rayon, config.urls));
```

Dans l’objet renvoyé en fin de fichier, ajouter après `parseFicheQuery: parseFicheQuery,` :

```javascript
    parseFicheLocation: parseFicheLocation,
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test js/shopify-catalog.test.js js/cart.test.js`
Expected: 46 pass, 0 fail.

---

### Task 2: Fabrication — adresses, images et jeton

**Files:**
- Create: `tools/build-theme.js`
- Test: `tools/build-theme.test.js`

**Interfaces:**
- Consumes: rien.
- Produces, exportés par `tools/build-theme.js` :
  - `PAGES` : `{ "couture.html": "couture", … }`, les huit pages et leur ancre.
  - `assertNoLiquid(name, text)` : lève une erreur si `text` contient `{{` ou `{%`.
  - `assetNames(imagePaths)` : reçoit des chemins relatifs à `images/` (`"boutique/x.png"`), renvoie `{ "images/boutique/x.png": "x.png" }`, lève une erreur si deux noms se répètent.
  - `rewriteUrl(value, assets)` : renvoie la valeur d’attribut pour le thème, lève une erreur sur un lien local inconnu.
  - `rewriteHtml(html, assets)` : applique `rewriteUrl` à chaque `href` et `src`.
  - `readToken(env, configSource)` : renvoie le jeton ou `""`, lève `Jeton Storefront refusé.`.

- [ ] **Step 1: Write the failing tests**

Créer `tools/build-theme.test.js` :

```javascript
const test = require("node:test");
const assert = require("node:assert/strict");
const theme = require("./build-theme");

const ASSETS = theme.assetNames(["atelier-formation.jpg", "boutique/elna-exp-530.png"]);

test("rewriteUrl suit le tableau des adresses", function () {
  assert.equal(theme.rewriteUrl("index.html", ASSETS), "/");
  assert.equal(theme.rewriteUrl("index.html#contact", ASSETS), "/#contact");
  assert.equal(theme.rewriteUrl("couture.html", ASSETS), "/pages/couture");
  assert.equal(theme.rewriteUrl("broderie.html", ASSETS), "/pages/broderie");
  assert.equal(theme.rewriteUrl("patronage.html", ASSETS), "/pages/patronage");
  assert.equal(theme.rewriteUrl("formation.html", ASSETS), "/pages/formation");
  assert.equal(theme.rewriteUrl("maison.html", ASSETS), "/pages/maison");
  assert.equal(theme.rewriteUrl("apropos.html", ASSETS), "/pages/apropos");
  assert.equal(theme.rewriteUrl("broderie-facon.html", ASSETS), "/pages/broderie-facon");
  assert.equal(theme.rewriteUrl("viking.html", ASSETS), "/pages/viking");
  assert.equal(theme.rewriteUrl("couture.html#coupe", ASSETS), "/pages/couture#coupe");
  assert.equal(
    theme.rewriteUrl("produit.html?handle=non-tisse&amp;rayon=broderie", ASSETS),
    "/products/non-tisse?rayon=broderie"
  );
  assert.equal(theme.rewriteUrl("produit.html?handle=non-tisse", ASSETS), "/products/non-tisse");
  assert.equal(theme.rewriteUrl("images/boutique/elna-exp-530.png", ASSETS), "{{ 'elna-exp-530.png' | asset_url }}");
  assert.equal(theme.rewriteUrl("images/atelier-formation.jpg", ASSETS), "{{ 'atelier-formation.jpg' | asset_url }}");
  assert.equal(theme.rewriteUrl("css/site.css", ASSETS), "{{ 'site.css' | asset_url }}");
  assert.equal(theme.rewriteUrl("js/cart.js", ASSETS), "{{ 'cart.js' | asset_url }}");
});

test("rewriteUrl laisse les liens externes et les ancres", function () {
  ["https://wa.me/596", "http://exemple.fr/", "mailto:contact@danelyz.com", "tel:+596", "#", "#univers", "data:image/svg+xml,x"].forEach(function (value) {
    assert.equal(theme.rewriteUrl(value, ASSETS), value);
  });
});

test("rewriteUrl refuse un lien local inconnu", function () {
  assert.throws(function () { theme.rewriteUrl("blog.html", ASSETS); }, /Lien inconnu : blog\.html/);
  assert.throws(function () { theme.rewriteUrl("images/absente.png", ASSETS); }, /Image inconnue : images\/absente\.png/);
  assert.throws(function () { theme.rewriteUrl("produit.html?handle=../admin", ASSETS); }, /Identifiant refusé/);
});

test("rewriteHtml ne touche que href et src", function () {
  var html = '<a class="more" href="couture.html#coupe">Voir</a><img src="images/atelier-formation.jpg" alt="x"><meta content="index.html">';
  assert.equal(
    theme.rewriteHtml(html, ASSETS),
    '<a class="more" href="/pages/couture#coupe">Voir</a><img src="{{ \'atelier-formation.jpg\' | asset_url }}" alt="x"><meta content="index.html">'
  );
});

test("assetNames range les images au même niveau et refuse un doublon", function () {
  assert.deepEqual(ASSETS, {
    "images/atelier-formation.jpg": "atelier-formation.jpg",
    "images/boutique/elna-exp-530.png": "elna-exp-530.png"
  });
  assert.throws(function () {
    theme.assetNames(["kit.jpg", "boutique/Kit.jpg"]);
  }, /Deux images portent le même nom : kit\.jpg et boutique\/Kit\.jpg/);
  assert.throws(function () {
    theme.assetNames(["mon image.png"]);
  }, /Nom d'image refusé/);
});

test("assertNoLiquid arrête une page qui contient du Liquid", function () {
  assert.throws(function () { theme.assertNoLiquid("index.html", "<p>{{ prix }}</p>"); }, /index\.html contient/);
  assert.throws(function () { theme.assertNoLiquid("index.html", "<p>{% if %}</p>"); }, /index\.html contient/);
  assert.doesNotThrow(function () { theme.assertNoLiquid("index.html", '<script>{ "a": { "b": 1 } }</script>'); });
});

test("readToken refuse un jeton Admin ou mal formé", function () {
  var good = "0123456789abcdef0123456789abcdef";
  assert.equal(theme.readToken({ SHOPIFY_STOREFRONT_TOKEN: good }, ""), good);
  assert.equal(theme.readToken({}, 'var DanelyzShopifyConfig = {\n  storefrontToken: "' + good + '",\n};'), good);
  assert.equal(theme.readToken({ SHOPIFY_STOREFRONT_TOKEN: good }, 'storefrontToken: "ffffffffffffffffffffffffffffffff"'), good);
  assert.equal(theme.readToken({}, ""), "");
  assert.equal(theme.readToken({}, 'storefrontToken: ""'), "");
  assert.throws(function () { theme.readToken({ SHOPIFY_STOREFRONT_TOKEN: "shpat_0123456789abcdef0123456789ab" }, ""); }, /Jeton Storefront refusé\./);
  assert.throws(function () { theme.readToken({ SHOPIFY_STOREFRONT_TOKEN: "abc" }, ""); }, /Jeton Storefront refusé\./);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tools/build-theme.test.js`
Expected: FAIL avec `Cannot find module './build-theme'`.

- [ ] **Step 3: Write the implementation**

Créer `tools/build-theme.js` :

```javascript
var fs = require("fs");
var path = require("path");

var HANDLE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var ASSET_NAME = /^[A-Za-z0-9._-]+$/;

var PAGES = {
  "couture.html": "couture",
  "broderie.html": "broderie",
  "patronage.html": "patronage",
  "formation.html": "formation",
  "maison.html": "maison",
  "apropos.html": "apropos",
  "broderie-facon.html": "broderie-facon",
  "viking.html": "viking"
};

var SCRIPTS = {
  "js/site.js": "site.js",
  "js/shopify-catalog.js": "shopify-catalog.js",
  "js/cart.js": "cart.js"
};

function own(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function assertNoLiquid(name, text) {
  if (text.indexOf("{{") !== -1 || text.indexOf("{%") !== -1) {
    throw new Error(name + " contient {{ ou {%, que Shopify lirait comme du Liquid.");
  }
}

function assetNames(imagePaths) {
  var names = {};
  var seen = {};
  imagePaths.forEach(function (rel) {
    var base = rel.split("/").pop();
    if (!ASSET_NAME.test(base)) throw new Error("Nom d'image refusé : " + rel);
    var key = base.toLowerCase();
    if (own(seen, key)) throw new Error("Deux images portent le même nom : " + seen[key] + " et " + rel);
    seen[key] = rel;
    names["images/" + rel] = base;
  });
  return names;
}

function asset(name) {
  return "{{ '" + name + "' | asset_url }}";
}

function rewriteUrl(value, assets) {
  if (/^(https?:|mailto:|tel:|data:|#)/.test(value)) return value;
  if (value === "css/site.css") return asset("site.css");
  if (own(SCRIPTS, value)) return asset(SCRIPTS[value]);
  if (value.indexOf("images/") === 0) {
    if (!own(assets, value)) throw new Error("Image inconnue : " + value);
    return asset(assets[value]);
  }
  if (value.indexOf("produit.html?handle=") === 0) {
    var fiche = /^produit\.html\?handle=([^&#]+)(?:&amp;rayon=([a-z-]+))?$/.exec(value);
    if (!fiche || !HANDLE.test(fiche[1])) throw new Error("Identifiant refusé : " + value);
    return "/products/" + fiche[1] + (fiche[2] ? "?rayon=" + fiche[2] : "");
  }
  var hashAt = value.indexOf("#");
  var file = hashAt === -1 ? value : value.slice(0, hashAt);
  var hash = hashAt === -1 ? "" : value.slice(hashAt);
  if (file === "index.html") return "/" + hash;
  if (own(PAGES, file)) return "/pages/" + PAGES[file] + hash;
  throw new Error("Lien inconnu : " + value);
}

function rewriteHtml(html, assets) {
  return html.replace(/(\s)(href|src)="([^"]*)"/g, function (whole, space, attr, value) {
    return space + attr + '="' + rewriteUrl(value, assets) + '"';
  });
}

function readToken(env, configSource) {
  var token = (env && env.SHOPIFY_STOREFRONT_TOKEN) || "";
  if (!token && configSource) {
    var found = /storefrontToken:\s*"([^"]*)"/.exec(configSource);
    if (found) token = found[1];
  }
  if (token.indexOf("shpat_") !== -1 || (token && !/^[a-f0-9]{32}$/i.test(token))) {
    throw new Error("Jeton Storefront refusé.");
  }
  return token;
}

module.exports = {
  PAGES: PAGES,
  assertNoLiquid: assertNoLiquid,
  assetNames: assetNames,
  rewriteUrl: rewriteUrl,
  rewriteHtml: rewriteHtml,
  readToken: readToken
};
```

`fs` et `path` servent à la tâche suivante.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tools/build-theme.test.js`
Expected: 7 pass, 0 fail.

---

### Task 3: Fabrication — fichiers du thème

**Files:**
- Modify: `tools/build-theme.js` (ajouts avant `module.exports`, puis nouvel export)
- Modify: `tools/build-theme.test.js` (ajout en fin de fichier)
- Modify: `.gitignore`

**Interfaces:**
- Consumes: `PAGES`, `SCRIPTS`, `asset`, `assertNoLiquid`, `assetNames`, `rewriteHtml`, `readToken` de la tâche 2.
- Produces :
  - `readSources(root)` : `{ "index.html": "…", "produit.html": "…", "couture.html": "…", … }`.
  - `listImages(dir)` : chemins relatifs à `dir`, séparés par `/`.
  - `themeFiles(sources, assets, token)` : `{ "layout/theme.liquid": "…", … }`, uniquement les fichiers texte. Lève une erreur avant de rendre quoi que ce soit.
  - `build(root, outDir, env, log)` : vide `outDir`, écrit les fichiers texte, copie `site.css`, les trois scripts et les images dans `outDir/assets`.

- [ ] **Step 1: Write the failing tests**

Dans `tools/build-theme.test.js`, remplacer les trois premières lignes `require` par :

```javascript
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const theme = require("./build-theme");

const ROOT = path.join(__dirname, "..");
```

Ajouter à la fin du fichier :

```javascript
function realFiles(change) {
  var sources = theme.readSources(ROOT);
  if (change) change(sources);
  var assets = theme.assetNames(theme.listImages(path.join(ROOT, "images")));
  return theme.themeFiles(sources, assets, "");
}

test("themeFiles produit le thème attendu à partir des vraies pages", function () {
  var files = realFiles();
  [
    "layout/theme.liquid",
    "snippets/danelyz-head.liquid",
    "snippets/danelyz-config.liquid",
    "snippets/danelyz-price.liquid",
    "snippets/danelyz-secours.liquid",
    "templates/index.liquid",
    "templates/page.liquid",
    "templates/product.liquid",
    "templates/404.liquid",
    "templates/collection.liquid",
    "templates/list-collections.liquid",
    "templates/search.liquid",
    "templates/cart.liquid",
    "templates/blog.liquid",
    "templates/article.liquid",
    "config/settings_schema.json",
    "config/settings_data.json",
    ".theme-check.yml"
  ].concat(Object.keys(theme.PAGES).map(function (name) {
    return "snippets/page-" + theme.PAGES[name] + ".liquid";
  })).forEach(function (name) {
    assert.equal(typeof files[name], "string", name);
  });
  assert.equal(Object.keys(files).length, 26);
});

test("aucune adresse locale ne reste dans le thème", function () {
  var files = realFiles();
  Object.keys(files).forEach(function (name) {
    if (!/\.liquid$/.test(name)) return;
    assert.equal(/\.html["#?]/.test(files[name]), false, name + " garde un lien .html");
    assert.equal(/(href|src)="(images|css|js)\//.test(files[name]), false, name + " garde un chemin local");
  });
});

test("le gabarit garde l'en-tête, le pied de page et l'ordre des scripts", function () {
  var layout = realFiles()["layout/theme.liquid"];
  assert.equal(layout.indexOf("{{ content_for_header }}") < layout.indexOf("</head>"), true);
  assert.equal(layout.indexOf('<main id="contenu">\n{{ content_for_layout }}\n</main>') > -1, true);
  assert.equal(layout.indexOf('<a href="/pages/couture"{% if request.path == \'/pages/couture\' %} aria-current="page"{% endif %}>Couture</a>') > -1, true);
  assert.equal(layout.indexOf('<a href="/"{% if request.path == \'/\' %} aria-current="page"{% endif %}>Accueil</a>') > -1, true);
  assert.equal(layout.indexOf('<a class="btn btn-teal" href="/#contact">Contact</a>') > -1, true);
  assert.equal(layout.indexOf('class="wa-float"') > -1, true);
  var order = ["'site.js' | asset_url", "{% render 'danelyz-config' %}", "'shopify-catalog.js' | asset_url", "DanelyzShopify.loadFiche(", "'cart.js' | asset_url", "DanelyzCart.mount("].map(function (piece) {
    return layout.indexOf(piece);
  });
  order.forEach(function (at, index) {
    assert.equal(at > -1, true, "pièce " + index);
    if (index) assert.equal(at > order[index - 1], true, "ordre " + index);
  });
  assert.equal(layout.indexOf("{%- when 'couture', 'broderie', 'patronage', 'maison' -%}") > -1, true);
});

test("chaque page garde son titre et sa description", function () {
  var head = realFiles()["snippets/danelyz-head.liquid"];
  var sources = theme.readSources(ROOT);
  Object.keys(theme.PAGES).concat(["index.html"]).forEach(function (name) {
    var title = /<title>[^<]*<\/title>/.exec(sources[name])[0];
    var description = /<meta name="description"[^>]*>/.exec(sources[name])[0];
    assert.equal(head.indexOf(title) > -1, true, name + " titre");
    assert.equal(head.indexOf(description) > -1, true, name + " description");
  });
  assert.equal(head.indexOf("<title>{{ product.title | escape }} · Danélyz</title>") > -1, true);
  assert.equal(head.indexOf("<title>Article épuisé · Danélyz</title>") > -1, true);
});

test("les pages et la fiche reprennent le contenu local", function () {
  var files = realFiles();
  assert.equal(files["templates/index.liquid"].indexOf("Votre passion, notre expertise.") > -1, true);
  assert.equal(files["templates/index.liquid"].indexOf('"@type": "LocalBusiness"') > -1, true);
  assert.equal(files["snippets/page-couture.liquid"].indexOf('data-handle="machine-a-coudre-elna-exp-530"') > -1, true);
  assert.equal(files["snippets/page-couture.liquid"].indexOf('href="/products/machine-a-coudre-elna-exp-530?rayon=couture"') > -1, true);
  assert.equal(files["templates/page.liquid"].indexOf("{% render 'page-broderie-facon' %}") > -1, true);
  var product = files["templates/product.liquid"];
  assert.equal(product.indexOf('<h1 id="fiche-title">{{ product.title | escape }}</h1>') > -1, true);
  assert.equal(product.indexOf('id="buy"') > -1, true);
  assert.equal(product.indexOf('id="back" class="btn btn-ghost" href="/"') > -1, true);
  assert.equal(files["templates/404.liquid"].indexOf('<p class="stock out">Article épuisé</p>') > -1, true);
  assert.equal(files["templates/404.liquid"].indexOf("Cette page est introuvable.") > -1, true);
  assert.equal(files["templates/cart.liquid"].indexOf("Votre panier est en bas de l’écran.") > -1, true);
  assert.equal(files["snippets/danelyz-secours.liquid"].indexOf("Retrouvez nos articles dans les rayons.") > -1, true);
});

test("la configuration donne les adresses du thème et le jeton du réglage", function () {
  var sources = theme.readSources(ROOT);
  var assets = theme.assetNames(theme.listImages(path.join(ROOT, "images")));
  var token = "0123456789abcdef0123456789abcdef";
  var files = theme.themeFiles(sources, assets, token);
  var config = files["snippets/danelyz-config.liquid"];
  assert.equal(config.indexOf("storefrontToken: {{ settings.storefront_token | default: '' | json }}") > -1, true);
  assert.equal(config.indexOf('apiVersion: "2026-10"') > -1, true);
  assert.equal(config.indexOf('fiche: "/products/"') > -1, true);
  assert.equal(config.indexOf('patronage: "/pages/patronage"') > -1, true);
  assert.equal(config.indexOf(token), -1);
  assert.deepEqual(JSON.parse(files["config/settings_data.json"]), { current: { storefront_token: token } });
  Object.keys(files).forEach(function (name) {
    if (name !== "config/settings_data.json") assert.equal(files[name].indexOf(token), -1, name);
  });
});

test("themeFiles s'arrête sur une page qui a changé de forme", function () {
  assert.throws(function () {
    realFiles(function (sources) { sources["maison.html"] = sources["maison.html"].replace("</main>", "<p>{{ x }}</p></main>"); });
  }, /maison\.html contient/);
  assert.throws(function () {
    realFiles(function (sources) { sources["maison.html"] = sources["maison.html"].replace(">Patronage</a>", ">Patrons</a>"); });
  }, /L'en-tête de maison\.html diffère/);
  assert.throws(function () {
    realFiles(function (sources) { sources["produit.html"] = sources["produit.html"].replace('<h1 id="fiche-title"></h1>', "<h1></h1>"); });
  }, /produit\.html a changé : titre introuvable/);
  assert.throws(function () {
    realFiles(function (sources) { sources["index.html"] = sources["index.html"].replace('href="formation.html">Voir le rayon', 'href="stages.html">Voir le rayon'); });
  }, /Lien inconnu : stages\.html/);
});

test("build écrit le thème sans afficher le jeton", function () {
  var out = fs.mkdtempSync(path.join(os.tmpdir(), "danelyz-theme-"));
  var token = "0123456789abcdef0123456789abcdef";
  var lines = [];
  try {
    theme.build(ROOT, out, { SHOPIFY_STOREFRONT_TOKEN: token }, function (line) { lines.push(line); });
    assert.equal(lines.join("\n").indexOf(token), -1);
    assert.equal(lines.length, 1);
    assert.equal(JSON.parse(fs.readFileSync(path.join(out, "config", "settings_data.json"), "utf8")).current.storefront_token, token);
    var assets = fs.readdirSync(path.join(out, "assets"));
    var images = theme.listImages(path.join(ROOT, "images"));
    assert.equal(assets.length, images.length + 4);
    ["site.css", "site.js", "shopify-catalog.js", "cart.js", "elna-exp-530.png", "atelier-formation.jpg"].forEach(function (name) {
      assert.equal(assets.indexOf(name) > -1, true, name);
    });
    assert.equal(assets.indexOf("shopify-config.js"), -1);
    assert.equal(fs.existsSync(path.join(out, "layout", "theme.liquid")), true);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tools/build-theme.test.js`
Expected: 7 pass, 8 fail avec `theme.readSources is not a function` ou `theme.build is not a function`.

- [ ] **Step 3: Write the implementation**

Dans `tools/build-theme.js`, insérer avant `module.exports` :

```javascript
var MOUNT = "<script>DanelyzCart.mount(document, DanelyzCart.safeStorage(window), DanelyzShopifyConfig, fetch, function (url) { location.assign(url); });</script>";
var SITE_SCRIPT = '<script src="js/site.js"></script>';
var HEAD_LINE = /<meta (?:name="description"|property="og:[a-z_:]+")[^>]*>|<link rel="preload"[^>]*>/g;
var JSON_LD = /<script type="application\/ld\+json">[\s\S]*?<\/script>/;

function between(html, open, close, name) {
  var start = html.indexOf(open);
  var end = start === -1 ? -1 : html.indexOf(close, start + open.length);
  if (start === -1 || end === -1) throw new Error(name + " : " + open + " introuvable.");
  return html.slice(start + open.length, end);
}

function stripCurrent(html) {
  return html.replace(/ aria-current="page"/g, "");
}

function markCurrent(header) {
  return header.replace(/<nav class="menu" id="menu">[\s\S]*?<\/nav>/, function (nav) {
    return nav.replace(/<a href="(\/(?:pages\/[a-z-]+)?)">/g, function (whole, href) {
      return '<a href="' + href + '"{% if request.path == \'' + href + '\' %} aria-current="page"{% endif %}>';
    });
  });
}

function pageHead(name, html) {
  var head = between(html, "<head>", "</head>", name);
  var title = /<title>[^<]*<\/title>/.exec(head);
  if (!title) throw new Error(name + " : <title> introuvable.");
  return [title[0]].concat(head.match(HEAD_LINE) || []).join("\n");
}

function sharedHead(html) {
  return between(html, "<head>", "</head>", "index.html")
    .replace(/<title>[^<]*<\/title>/, "")
    .replace(HEAD_LINE, "")
    .replace(JSON_LD, "")
    .replace(/(\r?\n){2,}/g, "\n")
    .trim();
}

function loaderOf(html) {
  if (html.indexOf("DanelyzShopify.loadFiche(") !== -1) return "fiche";
  if (html.indexOf("DanelyzShopify.loadRayon(") !== -1) return "rayon";
  return null;
}

function swap(html, from, to, label) {
  if (html.indexOf(from) === -1) throw new Error("produit.html a changé : " + label + " introuvable.");
  return html.replace(from, function () { return to; });
}

function mainOf(name, html, assets) {
  return rewriteHtml(between(html, '<main id="contenu">', "</main>", name), assets).trim() + "\n";
}

function headSnippet(sources, assets) {
  var lines = [
    "{%- if request.page_type == 'index' -%}",
    rewriteHtml(pageHead("index.html", sources["index.html"]), assets),
    "{%- elsif request.page_type == 'product' -%}",
    "<title>{{ product.title | escape }} · Danélyz</title>",
    '<meta name="description" content="{{ product.description | strip_html | strip_newlines | truncate: 160 | escape_once }}">',
    "{%- elsif request.page_type == 'page' -%}",
    "{%- case page.handle -%}"
  ];
  Object.keys(PAGES).forEach(function (name) {
    lines.push("{%- when '" + PAGES[name] + "' -%}");
    lines.push(rewriteHtml(pageHead(name, sources[name]), assets));
  });
  lines.push(
    "{%- else -%}",
    "<title>{{ page.title | escape }} · Danélyz</title>",
    "{%- endcase -%}",
    "{%- elsif request.page_type == '404' and request.path contains '/products/' -%}",
    "<title>Article épuisé · Danélyz</title>",
    "{%- elsif request.page_type == '404' -%}",
    "<title>Page introuvable · Danélyz</title>",
    "{%- else -%}",
    "<title>{{ page_title | escape }} · Danélyz</title>",
    "{%- endif -%}",
    '<link rel="canonical" href="{{ canonical_url }}">',
    ""
  );
  return lines.join("\n");
}

function configSnippet(rayons) {
  return [
    "<script>",
    "var DanelyzShopifyConfig = {",
    "  myshopifyDomain: {{ shop.permanent_domain | json }},",
    "  publicDomain: {{ shop.domain | json }},",
    "  storefrontToken: {{ settings.storefront_token | default: '' | json }},",
    '  apiVersion: "2026-10",',
    "  urls: {",
    '    home: "/",',
    '    fiche: "/products/",',
    "    rayons: { " + rayons.map(function (rayon) {
      return rayon + ': "/pages/' + rayon + '"';
    }).join(", ") + " }",
    "  }",
    "};",
    "</script>",
    ""
  ].join("\n");
}

function pageTemplate() {
  var lines = ["{%- case page.handle -%}"];
  Object.keys(PAGES).forEach(function (name) {
    lines.push("{%- when '" + PAGES[name] + "' -%}");
    lines.push("{% render 'page-" + PAGES[name] + "' %}");
  });
  lines.push(
    "{%- else -%}",
    '<section class="page-top">',
    '  <div class="wrap">',
    "    <h1>{{ page.title | escape }}</h1>",
    "    <div>{{ page.content }}</div>",
    "  </div>",
    "</section>",
    "{%- endcase -%}",
    ""
  );
  return lines.join("\n");
}

function productTemplate(main) {
  var out = "{%- assign v = product.selected_or_first_available_variant -%}\n" + main;
  out = swap(out, '<img id="fiche-img" alt="">', '<img id="fiche-img"{% if product.featured_image %} src="{{ product.featured_image | image_url: width: 900 }}"{% endif %} alt="{{ product.featured_image.alt | default: product.title | escape }}">', "image");
  out = swap(out, '<h1 id="fiche-title"></h1>', '<h1 id="fiche-title">{{ product.title | escape }}</h1>', "titre");
  out = swap(out, '<p id="fiche-text" class="lead"></p>', '<p id="fiche-text" class="lead">{{ product.description | strip_html }}</p>', "texte");
  out = swap(out, '<p class="tarif" id="fiche-price"></p>', '<p class="tarif" id="fiche-price">{% render \'danelyz-price\', cents: v.price %}</p>', "prix");
  out = swap(out, '<p class="stock" id="fiche-stock"></p>', '<p class="stock" id="fiche-stock">{% if product.available %}En stock{% else %}Épuisé{% endif %}</p>', "stock");
  return out;
}

var PRICE_SNIPPET = "{{- cents | divided_by: 100 -}},{{- cents | modulo: 100 | prepend: '00' | slice: -2, 2 }} €\n";

var SECOURS_SNIPPET = [
  '<section class="page-top">',
  '  <div class="wrap">',
  '    <p class="lead">Retrouvez nos articles dans les rayons.</p>',
  '    <p><a class="btn btn-ghost" href="/pages/couture">Couture</a> <a class="btn btn-ghost" href="/pages/broderie">Broderie</a> <a class="btn btn-ghost" href="/pages/patronage">Patronage</a> <a class="btn btn-ghost" href="/pages/maison">Maison</a></p>',
  "  </div>",
  "</section>",
  ""
].join("\n");

var NOT_FOUND_TEMPLATE = [
  "{%- if request.path contains '/products/' -%}",
  '<section class="page-top">',
  '  <div class="wrap">',
  '    <p><a class="btn btn-ghost" href="/">Retour</a></p>',
  '    <article class="fiche">',
  '      <img alt="">',
  "      <div>",
  '        <p class="stock out">Article épuisé</p>',
  "      </div>",
  "    </article>",
  "  </div>",
  "</section>",
  "{%- else -%}",
  '<section class="page-top">',
  '  <div class="wrap">',
  "    <h1>Cette page est introuvable.</h1>",
  '    <p><a class="btn btn-ghost" href="/">Retour à l\'accueil</a></p>',
  "  </div>",
  "</section>",
  "{%- endif -%}",
  ""
].join("\n");

var COLLECTION_TEMPLATE = [
  '<section class="alt dept page-top">',
  '  <div class="wrap">',
  '    <header class="dept-head">',
  "      <h1>{{ collection.title | escape }}</h1>",
  "    </header>",
  "    {%- paginate collection.products by 50 -%}",
  '    <div class="shop-block shelf">',
  '      <div class="pg">',
  "        {%- for product in collection.products -%}",
  "        {%- assign v = product.selected_or_first_available_variant -%}",
  '        <a class="pcard" href="/products/{{ product.handle }}">',
  "          {%- if product.featured_image -%}",
  '          <img src="{{ product.featured_image | image_url: width: 600 }}" alt="{{ product.featured_image.alt | default: product.title | escape }}" loading="lazy">',
  "          {%- endif -%}",
  '          <span class="t"><b>{{ product.title | escape }}</b><span class="pr">{% render \'danelyz-price\', cents: v.price %}</span><span class="stock">{% if product.available %}En stock{% else %}Épuisé{% endif %}</span></span>',
  "        </a>",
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

var CART_TEMPLATE = [
  '<section class="page-top">',
  '  <div class="wrap">',
  '    <p class="lead">Votre panier est en bas de l’écran.</p>',
  '    <p><a class="btn btn-ghost" href="/">Retour à l\'accueil</a></p>',
  "  </div>",
  "</section>",
  ""
].join("\n");

var SETTINGS_SCHEMA = [
  {
    name: "theme_info",
    theme_name: "Danélyz local",
    theme_version: "1.0.0",
    theme_author: "Danélyz",
    theme_documentation_url: "https://danelyz.com",
    theme_support_url: "https://danelyz.com"
  },
  {
    name: "Boutique",
    settings: [
      { type: "text", id: "storefront_token", label: "Jeton Storefront public" }
    ]
  }
];

var THEME_CHECK = [
  "extends: theme-check:recommended",
  "# Les pages locales sont reprises telles quelles : scripts en fin de page dans l'ordre,",
  "# images sans dimensions, polices Google.",
  "ParserBlockingScript:",
  "  enabled: false",
  "ImgWidthAndHeight:",
  "  enabled: false",
  "RemoteAsset:",
  "  enabled: false",
  ""
].join("\n");

function themeFiles(sources, assets, token) {
  var index = sources["index.html"];
  Object.keys(sources).forEach(function (name) {
    assertNoLiquid(name, sources[name]);
  });
  var header = stripCurrent(between(index, "<header>", "</header>", "index.html"));
  var footer = between(index, "<footer>", "</footer>", "index.html");
  Object.keys(sources).forEach(function (name) {
    if (stripCurrent(between(sources[name], "<header>", "</header>", name)) !== header) {
      throw new Error("L'en-tête de " + name + " diffère de celui de index.html.");
    }
    if (between(sources[name], "<footer>", "</footer>", name) !== footer) {
      throw new Error("Le pied de page de " + name + " diffère de celui de index.html.");
    }
  });
  if (index.indexOf(MOUNT) === -1) throw new Error("index.html : le montage du panier est introuvable.");

  var rayons = Object.keys(PAGES).filter(function (name) {
    return loaderOf(sources[name]) === "rayon";
  }).map(function (name) {
    return PAGES[name];
  });
  var loaders = [
    "{%- if request.page_type == 'product' -%}",
    "<script>DanelyzShopify.loadFiche(document, location, DanelyzShopifyConfig, fetch);</script>",
    "{%- elsif request.page_type == 'page' -%}",
    "{%- case page.handle -%}",
    "{%- when " + rayons.map(function (rayon) { return "'" + rayon + "'"; }).join(", ") + " -%}",
    "<script>DanelyzShopify.loadRayon(document, DanelyzShopifyConfig, fetch);</script>",
    "{%- endcase -%}",
    "{%- endif -%}"
  ].join("\n");
  var tail = between(index, "</footer>", SITE_SCRIPT, "index.html");
  var jsonLd = JSON_LD.exec(index);

  var files = {};
  files["layout/theme.liquid"] = [
    "<!DOCTYPE html>",
    '<html lang="fr">',
    "<head>",
    rewriteHtml(sharedHead(index), assets),
    "{% render 'danelyz-head' %}",
    "{{ content_for_header }}",
    "</head>",
    "<body>",
    '<a class="skip" href="#contenu">Aller au contenu</a>',
    "<header>" + markCurrent(rewriteHtml(header, assets)) + "</header>",
    '<main id="contenu">',
    "{{ content_for_layout }}",
    "</main>",
    "<footer>" + rewriteHtml(footer, assets) + "</footer>",
    rewriteHtml(tail, assets).trim(),
    '<script src="' + asset("site.js") + '"></script>',
    "{% render 'danelyz-config' %}",
    '<script src="' + asset("shopify-catalog.js") + '"></script>',
    loaders,
    '<script src="' + asset("cart.js") + '"></script>',
    MOUNT,
    "</body>",
    "</html>",
    ""
  ].join("\n");
  files["snippets/danelyz-head.liquid"] = headSnippet(sources, assets);
  files["snippets/danelyz-config.liquid"] = configSnippet(rayons);
  files["snippets/danelyz-price.liquid"] = PRICE_SNIPPET;
  files["snippets/danelyz-secours.liquid"] = SECOURS_SNIPPET;
  Object.keys(PAGES).forEach(function (name) {
    files["snippets/page-" + PAGES[name] + ".liquid"] = mainOf(name, sources[name], assets);
  });
  files["templates/index.liquid"] = (jsonLd ? jsonLd[0] + "\n" : "") + mainOf("index.html", index, assets);
  files["templates/page.liquid"] = pageTemplate();
  files["templates/product.liquid"] = productTemplate(mainOf("produit.html", sources["produit.html"], assets));
  files["templates/404.liquid"] = NOT_FOUND_TEMPLATE;
  files["templates/collection.liquid"] = COLLECTION_TEMPLATE;
  ["list-collections", "search", "blog", "article"].forEach(function (name) {
    files["templates/" + name + ".liquid"] = "{% render 'danelyz-secours' %}\n";
  });
  files["templates/cart.liquid"] = CART_TEMPLATE;
  files["config/settings_schema.json"] = JSON.stringify(SETTINGS_SCHEMA, null, 2) + "\n";
  files["config/settings_data.json"] = JSON.stringify({ current: { storefront_token: token } }, null, 2) + "\n";
  files[".theme-check.yml"] = THEME_CHECK;
  return files;
}

function readSources(root) {
  var sources = {};
  ["index.html", "produit.html"].concat(Object.keys(PAGES)).forEach(function (name) {
    sources[name] = fs.readFileSync(path.join(root, name), "utf8");
  });
  return sources;
}

function listImages(dir, prefix) {
  var found = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
    var rel = (prefix ? prefix + "/" : "") + entry.name;
    if (entry.isDirectory()) found = found.concat(listImages(path.join(dir, entry.name), rel));
    else found.push(rel);
  });
  return found.sort();
}

function build(root, outDir, env, log) {
  var sources = readSources(root);
  var assets = assetNames(listImages(path.join(root, "images")));
  var configPath = path.join(root, "js", "shopify-config.js");
  var token = readToken(env, fs.existsSync(configPath) ? fs.readFileSync(configPath, "utf8") : "");
  var files = themeFiles(sources, assets, token);

  fs.rmSync(outDir, { recursive: true, force: true });
  Object.keys(files).forEach(function (rel) {
    var dest = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, files[rel]);
  });
  var assetsDir = path.join(outDir, "assets");
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.copyFileSync(path.join(root, "css", "site.css"), path.join(assetsDir, "site.css"));
  Object.keys(SCRIPTS).forEach(function (rel) {
    fs.copyFileSync(path.join(root, rel), path.join(assetsDir, SCRIPTS[rel]));
  });
  Object.keys(assets).forEach(function (rel) {
    fs.copyFileSync(path.join(root, rel), path.join(assetsDir, assets[rel]));
  });
  log(token
    ? "Thème fabriqué dans theme/."
    : "Thème fabriqué dans theme/ sans jeton : les prix déjà dans les pages restent affichés.");
}
```

Remplacer `module.exports` par :

```javascript
module.exports = {
  PAGES: PAGES,
  assertNoLiquid: assertNoLiquid,
  assetNames: assetNames,
  rewriteUrl: rewriteUrl,
  rewriteHtml: rewriteHtml,
  readToken: readToken,
  readSources: readSources,
  listImages: listImages,
  themeFiles: themeFiles,
  build: build
};

if (require.main === module) {
  try {
    var root = path.join(__dirname, "..");
    build(root, path.join(root, "theme"), process.env, console.log);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tools/build-theme.test.js`
Expected: 15 pass, 0 fail.

Si « le gabarit garde… » échoue sur une chaîne exacte, comparer avec la page source avant de changer le test : le test décrit ce que la spec demande.

- [ ] **Step 5: Ignore the output folder**

Dans `.gitignore`, ajouter après `.superpowers/` :

```
theme/
```

- [ ] **Step 6: Build the theme**

Run: `node tools/build-theme.js`
Expected: une seule ligne, `Thème fabriqué dans theme/.` Le jeton n’apparaît pas.

Run: `git status --short`
Expected: `theme/` absent de la liste. Seuls `.gitignore`, `js/shopify-catalog.js`, `js/shopify-catalog.test.js`, `tools/build-theme.js`, `tools/build-theme.test.js` et les deux documents du 5 décembre apparaissent.

- [ ] **Step 7: Check the theme with Shopify’s linter**

Run: `npx --yes @shopify/cli@5.2.1 theme check --path theme --fail-level error`
Expected: aucune erreur.

Si une erreur nomme un contrôle autre que les trois désactivés dans `.theme-check.yml`, corriger le gabarit dans `tools/build-theme.js`, relancer les tests, refabriquer, relancer le contrôle. Ne pas désactiver un quatrième contrôle sans l’écrire dans la spec avec sa raison.

- [ ] **Step 8: Run every test**

Run: `node --test js/shopify-catalog.test.js js/cart.test.js tools/build-theme.test.js`
Expected: 61 pass, 0 fail.

---

### Task 4: Pages Shopify, envoi non publié et aperçu

**Files:**
- Create (hors dépôt) : `%TEMP%\danelyz-pages\pages.graphql`, `%TEMP%\danelyz-pages\create.graphql`, `%TEMP%\danelyz-pages\create-pages.js`
- Aucun fichier du dépôt n’est modifié.

**Interfaces:**
- Consumes: `theme/` fabriqué à la tâche 3.
- Produces: huit pages Shopify, un thème non publié « Danélyz local », son identifiant numérique `THEME_ID` et son adresse d’aperçu.

- [ ] **Step 1: Sign the CLI in for store commands**

Run: `npx --yes @shopify/cli@5.2.1 store auth --store univers-de-danelyz.myshopify.com --scopes read_online_store_pages,write_online_store_pages`
Expected: le terminal affiche une adresse de connexion. L’ouvrir dans Brave, où l’admin est déjà connecté, et approuver. Le terminal confirme la boutique et les deux droits.

Si Shopify refuse ces droits, réessayer avec `--scopes read_content,write_content`. Si la connexion échoue encore, créer les huit pages à la main dans **Boutique en ligne → Pages** avec les titres et ancres du tableau de l’étape 3, puis passer à l’étape 5.

- [ ] **Step 2: List the pages that already exist**

Créer `%TEMP%\danelyz-pages\pages.graphql` :

```graphql
query Pages {
  pages(first: 50) {
    nodes { id handle title isPublished }
  }
}
```

Run: `npx --yes @shopify/cli@5.2.1 store execute --store univers-de-danelyz.myshopify.com --query-file "$env:TEMP\danelyz-pages\pages.graphql" --json`
Expected: `nodes` vide. Si une des huit ancres existe déjà, ne pas la recréer.

- [ ] **Step 3: Create the eight pages**

Créer `%TEMP%\danelyz-pages\create.graphql` :

```graphql
mutation CreatePage($page: PageCreateInput!) {
  pageCreate(page: $page) {
    page { id handle title }
    userErrors { field message }
  }
}
```

Créer `%TEMP%\danelyz-pages\create-pages.js` :

```javascript
// Crée les huit pages vides dont le thème a besoin. N'affiche que l'ancre et le résultat.
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const dir = __dirname;
const pages = [
  ["couture", "Couture"],
  ["broderie", "Broderie"],
  ["patronage", "Patronage"],
  ["formation", "Formation"],
  ["maison", "Maison"],
  ["apropos", "À propos"],
  ["broderie-facon", "Broderie à façon"],
  ["viking", "Husqvarna Viking Emerald 118"]
];
const skip = process.argv.slice(2);

for (const [handle, title] of pages) {
  if (skip.includes(handle)) {
    console.log(handle, "déjà présente");
    continue;
  }
  const variables = path.join(dir, "vars-" + handle + ".json");
  fs.writeFileSync(variables, JSON.stringify({ page: { title, handle, body: "", isPublished: true } }));
  const out = execFileSync("npx", [
    "--yes", "@shopify/cli@5.2.1", "store", "execute",
    "--store", "univers-de-danelyz.myshopify.com",
    "--query-file", path.join(dir, "create.graphql"),
    "--variable-file", variables,
    "--allow-mutations", "--json"
  ], { encoding: "utf8", shell: true });
  const result = JSON.parse(out.slice(out.indexOf("{")));
  const payload = (result.data || result).pageCreate;
  if (payload.userErrors.length) console.log(handle, "refusée :", payload.userErrors.map((e) => e.message).join(" ; "));
  else console.log(handle, "créée ->", payload.page.handle);
}
```

Run: `node "$env:TEMP\danelyz-pages\create-pages.js"` suivi, séparées par des espaces, des ancres déjà présentes à l’étape 2.
Expected: huit lignes, chacune `<ancre> créée -> <ancre>`. Une ancre renvoyée différente de celle demandée (par exemple `couture-1`) est une erreur : corriger l’ancre de la page dans l’admin avant de continuer.

- [ ] **Step 4: Check the eight pages**

Run: `npx --yes @shopify/cli@5.2.1 store execute --store univers-de-danelyz.myshopify.com --query-file "$env:TEMP\danelyz-pages\pages.graphql" --json`
Expected: les huit ancres `couture`, `broderie`, `patronage`, `formation`, `maison`, `apropos`, `broderie-facon`, `viking`, toutes `isPublished: true`.

- [ ] **Step 5: Push the theme, unpublished**

Run: `node tools/build-theme.js`
Expected: `Thème fabriqué dans theme/.`

Run: `npx --yes @shopify/cli@5.2.1 theme push --unpublished --theme "Danélyz local" --path theme --store univers-de-danelyz.myshopify.com --json`
Expected: une connexion dans le navigateur à la première fois, puis un JSON avec `"status": "success"`, `"role": "unpublished"`, `"name": "Danélyz local"`, un `id` et un `previewUrl`. Noter `id` comme `THEME_ID`. `issues` doit être vide ; sinon corriger le fichier nommé dans `tools/build-theme.js`, refabriquer, et renvoyer avec `--theme THEME_ID` à la place de `--unpublished --theme "Danélyz local"`.

Ne jamais passer `--publish`, `--live` ni `--allow-live` dans cette tâche.

- [ ] **Step 6: Confirm Homelife is still live**

Run: `curl.exe -s "https://danelyz.com/" -o "$env:TEMP\danelyz-live.html"` puis chercher `Votre passion` dans ce fichier avec l’outil de recherche.
Expected: aucune occurrence. La boutique publique est toujours Homelife.

- [ ] **Step 7: Verify the preview by hand**

Ouvrir `https://danelyz.com/?preview_theme_id=THEME_ID` dans le navigateur, à 1440 px puis à 375 px de large, et vérifier chaque ligne :

1. `/` : « Votre passion, notre expertise. », le mannequin, les cinq cartes de rayon, le formulaire de contact.
2. Le menu mène à `/pages/couture`, `/pages/broderie`, `/pages/patronage`, `/pages/formation`, `/pages/maison`, `/pages/apropos`, et **Contact** à `/#contact`. À 375 px, le menu mobile s’ouvre et se ferme.
3. `/pages/couture` : les 18 cartes, des prix lus dans Shopify, les deux mannequins « Épuisé ». Le lien vers la Viking ouvre `/pages/viking`.
4. `/pages/broderie`, `/pages/patronage`, `/pages/maison` : les cartes et leurs prix. Le lien vers la broderie à façon ouvre `/pages/broderie-facon`.
5. `/pages/formation`, `/pages/apropos`, `/pages/broderie-facon`, `/pages/viking` : le texte et les images des pages locales.
6. Depuis `/pages/couture`, une carte en stock ouvre `/products/<handle>?rayon=couture`. La fiche montre le titre, le prix au format `895,00 €`, « En stock » et **Ajouter au panier**. **Retour** revient à `/pages/couture`.
7. **Ajouter au panier** fait apparaître le bandeau « 1 article ». Le bandeau reste après un changement de page.
8. **Payer** ouvre la page de paiement Shopify sur `danelyz.com`. S’arrêter là, ne rien payer, revenir en arrière.
9. Une fiche de mannequin : « Épuisé », pas de bouton.
10. `/products/nexiste-pas` : le badge « Article épuisé », pas de titre, pas de prix, pas de bouton, onglet « Article épuisé · Danélyz ».
11. `/collections/broderie` : le titre et les produits en cartes. `/cart` : « Votre panier est en bas de l’écran. » `/pages/nexiste-pas` : « Cette page est introuvable. »
12. La console du navigateur ne montre aucune erreur JavaScript sur `/`, `/pages/couture` et une fiche.

Chaque écart est corrigé dans `tools/build-theme.js` ou `js/shopify-catalog.js` avec son test, puis le thème est refabriqué et renvoyé avec `--theme THEME_ID`. Les pages HTML locales ne sont pas modifiées pour faire passer l’aperçu.

- [ ] **Step 8: Hand the preview to the user**

Donner à l’utilisateur l’adresse `https://danelyz.com/?preview_theme_id=THEME_ID`, la liste des douze vérifications avec leur résultat, et tout écart resté ouvert. Attendre sa réponse. Ne pas publier.

---

### Task 5: Publication

**Files:** aucun.

**Interfaces:**
- Consumes: `THEME_ID` et un oui explicite de l’utilisateur donné après l’étape 8 de la tâche 4.
- Produces: « Danélyz local » en ligne sur `danelyz.com`, Homelife non publié et conservé.

- [ ] **Step 1: Stop without an explicit yes**

Si l’utilisateur n’a pas écrit qu’il veut publier après avoir vu l’aperçu, s’arrêter ici.

- [ ] **Step 2: Note the live theme for rollback**

Run: `npx --yes @shopify/cli@5.2.1 theme list --store univers-de-danelyz.myshopify.com --json`
Expected: une ligne `role: live` pour Homelife. Noter son `id` comme `HOMELIFE_ID`.

- [ ] **Step 3: Publish**

Run: `npx --yes @shopify/cli@5.2.1 theme publish --theme THEME_ID --store univers-de-danelyz.myshopify.com --force`
Expected: le terminal confirme que « Danélyz local » est le thème en ligne.

- [ ] **Step 4: Verify the public site**

Run: `curl.exe -s "https://danelyz.com/" -o "$env:TEMP\danelyz-live.html"` puis chercher `Votre passion` dans ce fichier.
Expected: une occurrence au moins.

Ouvrir `https://danelyz.com/` dans une fenêtre privée et refaire les vérifications 1, 3, 6, 7 et 8 de la tâche 4.

Run: `npx --yes @shopify/cli@5.2.1 theme list --store univers-de-danelyz.myshopify.com --json`
Expected: « Danélyz local » en `live`, Homelife (`HOMELIFE_ID`) en `unpublished`.

- [ ] **Step 5: Roll back if the public site is wrong**

Seulement si l’étape 4 échoue et ne se corrige pas tout de suite :

Run: `npx --yes @shopify/cli@5.2.1 theme publish --theme HOMELIFE_ID --store univers-de-danelyz.myshopify.com --force`
Expected: Homelife de nouveau en ligne. Le dire à l’utilisateur avec la raison.
