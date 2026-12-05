# Compte client et page panier Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sur `danelyz.com`, le client a un compte Shopify (connexion, commandes, adresses) et un panier en page `/cart` avec icône dans le menu, sans bandeau bas.

**Architecture:** `js/cart.js` garde `danelyz.cart` et le checkout Storefront, mais remplace le montage `#cart-bar` par un compteur d’icône + un rendu `#cart-page`. Le header gagne Connexion/Mon profil et l’icône panier. `tools/build-theme.js` produit `templates/cart.liquid` utile et copie les templates `customers/*`. Les comptes sont le backend Shopify.

**Tech Stack:** HTML/CSS/JS existants, Liquid, Storefront API déjà en place, `node --test`, Shopify CLI 5.2.1 via `npx`.

**Spec:** `docs/superpowers/specs/2026-12-05-compte-panier-page-design.md`

## Global Constraints

- Boutique : `univers-de-danelyz.myshopify.com`. Domaine principal : `danelyz.com`. Ne rien changer chez Namecheap.
- Handle : `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
- Pas de bandeau `#cart-bar`. Pas d’ouverture forcée du panier à l’ajout. Compteur icône masqué si 0.
- Libellés menu : « Connexion » / « Mon profil ».
- Jeton Storefront : jamais affiché, jamais `shpat_`, seulement dans `theme/config/settings_data.json` et `js/shopify-config.js` (gitignored).
- `theme/` reste dans `.gitignore`. Aucun commit sans demande de l’utilisateur. Aucun `git push --force`.
- Ne pas publier le thème sans oui explicite. Préférer `theme push` vers le thème live `201121202563` avec `--allow-live` seulement après tests locaux + `theme check`, ou push unpublished puis publication.
- PowerShell : pas de `&&`, pas de `node -e` avec guillemets ; écrire un fichier de script.
- Panier natif Shopify et codes promo : hors périmètre.

## File Structure

- `js/cart.js` — `pageModel` (ex-`barModel` adapté), `mount` met à jour `#cart-link`/`#cart-count` partout ; rend `#cart-page` si présent.
- `js/cart.test.js` — tests bandeau remplacés par compteur + page.
- `css/site.css` — styles `.cart-link`, `#cart-page` ; retrait règles `#cart-bar` actives.
- `css/site.mobile.test.js` — contrats CSS mis à jour (plus d’exigence `#cart-bar` z-index).
- `panier.html` — page panier locale.
- Dix pages HTML + `panier.html` — header avec Connexion + icône panier.
- `liquid/customers/*.liquid` — source des templates compte, copiée dans le thème.
- `tools/build-theme.js` — header thème (Liquid `customer` + panier), `CART_TEMPLATE` page, copie `liquid/customers/`.
- `tools/build-theme.test.js` — assertions cart / customers / header.

---

### Task 1: Panier JS — compteur et page

**Files:**
- Modify: `js/cart.js`
- Modify: `js/cart.test.js`

**Interfaces:**
- Consumes: `payLines` via `DanelyzShopify` (inchangé), `danelyz.cart`.
- Produces: `pageModel(stored, ui)` → `{ empty, payLabel, payBusy, alert, storageNote, total, lines[] }` ; `mount(...)` ne crée plus `#cart-bar` ; met à jour `#cart-count` et `aria-label` de `#cart-link` ; si `#cart-page` existe, y dessine la liste.

- [ ] **Step 1: Write the failing tests**

Dans `js/cart.test.js`, remplacer / ajouter :

```javascript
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

test("mount met à jour le compteur sans créer de bandeau", function () {
  var doc = fakeDocument();
  var link = doc.createElement("a");
  link.id = "cart-link";
  link.setAttribute("aria-label", "Panier vide");
  var count = doc.createElement("span");
  count.id = "cart-count";
  count.hidden = true;
  link.appendChild(count);
  doc.body.appendChild(link);
  var buy = doc.createElement("button");
  buy.id = "buy";
  buy.setAttribute("data-handle", FIL.handle);
  buy.setAttribute("data-variant-id", FIL.variantId);
  buy.setAttribute("data-title", FIL.title);
  buy.setAttribute("data-amount", FIL.amount);
  buy.setAttribute("data-currency", FIL.currencyCode);
  doc.main.appendChild(buy);
  var memory = { value: null };
  var storage = {
    getItem: function () { return memory.value; },
    setItem: function (key, value) { memory.value = value; }
  };
  cart.mount(doc, storage, {}, function () {}, function () {});
  assert.equal(doc.getElementById("cart-bar"), null);
  assert.equal(count.hidden, true);
  buy.click();
  assert.equal(doc.getElementById("cart-bar"), null);
  assert.equal(count.hidden, false);
  assert.equal(count.textContent, "1");
  assert.equal(link.getAttribute("aria-label"), "Panier, 1 article");
});

test("mount sur la page panier affiche les lignes et Payer", function () {
  var doc = fakeDocument();
  var page = doc.createElement("div");
  page.id = "cart-page";
  doc.main.appendChild(page);
  var link = doc.createElement("a");
  link.id = "cart-link";
  var count = doc.createElement("span");
  count.id = "cart-count";
  link.appendChild(count);
  doc.body.appendChild(link);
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
```

Adapter le test « sans stockage… » pour vérifier la note sur `#cart-page` (créer `#cart-page` + icône, `mount` avec `null` storage, préremplir via add en cliquant buy sur une fiche fictive ou en passant un storage null après avoir… avec storage null le panier démarre vide : ajouter un buy click). Supprimer les assertions `#cart-bar` des anciens tests ou les inverser (`assert.equal(doc.getElementById("cart-bar"), null)`).

Garder `barModel` exporté un temps **ou** le renommer en `pageModel` partout : **renommer** — mettre à jour tous les appels de test.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test js/cart.test.js`  
Expected: FAIL (`pageModel` undefined et/ou `#cart-bar` encore créé).

- [ ] **Step 3: Implement pageModel and remount**

Dans `js/cart.js` :

1. Remplacer `barModel` par :

```javascript
function pageModel(stored, ui) {
  if (!stored.lines.length) {
    return {
      empty: true,
      payLabel: ui.paying ? "Connexion…" : "Payer",
      payBusy: ui.paying === true,
      alert: ui.alert || "",
      storageNote: ui.storageNote ? STORAGE_NOTE : "",
      total: formatPrice("0", "EUR"),
      lines: []
    };
  }
  return {
    empty: false,
    payLabel: ui.paying ? "Connexion…" : "Payer",
    payBusy: ui.paying === true,
    alert: ui.alert || "",
    storageNote: ui.storageNote ? STORAGE_NOTE : "",
    total: formatPrice(
      (cartCents(stored) / 100).toFixed(2),
      stored.lines[0].currencyCode
    ),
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
```

(Réutiliser le même formatage de total que `cartSummary` utilise déjà — si `cartSummary` parse déjà le total, extraire une fonction `cartTotalLabel(stored)` pour éviter la divergence.)

2. Dans `mount` :
   - supprimer toute création de `#cart-bar` ;
   - ajouter `function syncIcon()` qui lit le nombre de pièces, met `#cart-count` (textContent, `hidden = count === 0`), et `aria-label` sur `#cart-link` : `count === 0 ? "Panier vide" : (count === 1 ? "Panier, 1 article" : "Panier, " + count + " articles")` ;
   - si `doc.getElementById("cart-page")` : `function drawPage(focus, focusVariant)` qui vide `#cart-page` et affiche soit le message vide + lien accueil (`href` = `/` si `config.urls`, sinon `index.html`), soit les lignes (−/qty/+/même ids `cart-minus-N`), total, note, alerte, bouton `#cart-pay` (même logique paiement) ;
   - au clic `#buy` : `addItem`, `persist()`, `syncIcon()`, `drawPage` si page présente — **ne pas** simuler d’ouverture de bandeau ;
   - Escape : plus besoin de fermer un bandeau ; no-op ou ignore ;
   - `draw("")` initial → `syncIcon()` + `drawPage` si besoin.

3. Exports : `pageModel` à la place de `barModel` (ou les deux si un test externe, aucun : remplacer).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test js/cart.test.js js/shopify-catalog.test.js`  
Expected: PASS, 0 fail.

- [ ] **Step 5: Do not commit** unless the user asks.

---

### Task 2: CSS — page panier et icône

**Files:**
- Modify: `css/site.css`
- Modify: `css/site.mobile.test.js`

**Interfaces:**
- Consumes: markup `#cart-link`, `#cart-count`, `#cart-page` de la tâche 1 / 3.
- Produces: styles sans `#cart-bar` obligatoire.

- [ ] **Step 1: Write the failing CSS contract tests**

Remplacer dans `css/site.mobile.test.js` le test panier qui exige `#cart-bar` z-index par :

```javascript
test("le panier page a une icône et une grille, sans bandeau fixe", function () {
  assert.equal(/#cart-bar\{[^}]*position:\s*fixed/.test(css), false);
  assert.match(css, /\.cart-link\{/);
  assert.match(css, /#cart-page/);
  assert.match(css, /#cart-page\s+\.cart-line\{[^}]*display:\s*grid/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test css/site.mobile.test.js`  
Expected: FAIL.

- [ ] **Step 3: Update CSS**

Retirer le bloc `#cart-bar` … `body:has(#cart-sheet)` (tout le bandeau). Ajouter :

```css
.cart-link{position:relative;display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;color:var(--teal)}
.cart-link svg{width:22px;height:22px}
#cart-count{position:absolute;top:2px;right:0;min-width:1.15rem;height:1.15rem;padding:0 .25rem;border-radius:999px;background:var(--hibiscus);color:#fff;font-size:.65rem;font-weight:700;line-height:1.15rem;text-align:center}
#cart-page{padding:1rem 0 3rem}
#cart-page .cart-empty{font-size:1.05rem;color:var(--muted);margin-bottom:1.2rem}
#cart-page .cart-line{display:grid;grid-template-columns:minmax(0,1fr) 44px 1.5rem 44px;gap:8px;align-items:center;padding:.85rem 0;border-bottom:1px solid rgba(36,83,122,.08)}
#cart-page .cart-line button{min-height:44px;min-width:44px;border:1px solid rgba(36,83,122,.15);background:#fff;border-radius:10px;color:var(--teal);font:inherit;font-weight:600;cursor:pointer}
#cart-page .cart-total{font-family:'Playfair Display',serif;font-size:1.85rem;color:var(--teal);margin:1.2rem 0 .8rem}
#cart-page .cart-actions{display:flex;flex-wrap:wrap;gap:.8rem;align-items:center}
#cart-page #cart-pay{min-height:48px}
#cart-page [role="alert"]{color:var(--hibiscus);font-weight:600}
@media (max-width:760px){
  #cart-page .cart-line{grid-template-columns:minmax(0,1fr) 44px 1.5rem 44px}
  #cart-page #cart-pay{width:100%;justify-content:center}
}
```

Ajuster `body:has(#cart-bar…)` / `wa-float` liés au bandeau : les supprimer.

- [ ] **Step 4: Run tests**

Run: `node --test css/site.mobile.test.js js/cart.test.js`  
Expected: PASS.

- [ ] **Step 5: Do not commit** unless asked.

---

### Task 3: HTML local — header et `panier.html`

**Files:**
- Create: `panier.html`
- Modify: `index.html`, `couture.html`, `broderie.html`, `patronage.html`, `formation.html`, `maison.html`, `apropos.html`, `broderie-facon.html`, `viking.html`, `produit.html` (même insertion header)

**Interfaces:**
- Consumes: `DanelyzCart.mount` de la tâche 1.
- Produces: markup `#cart-link`, `#cart-count`, `#cart-page` (panier seulement), lien Connexion.

- [ ] **Step 1: Write failing page presence tests**

Dans `js/cart.test.js`, adapter le test « chaque page charge… » :

```javascript
test("chaque page a l'icône panier et charge le montage", function () {
  var pages = ["index.html", "couture.html", "broderie.html", "patronage.html", "maison.html", "produit.html", "formation.html", "viking.html", "broderie-facon.html", "apropos.html", "panier.html"];
  pages.forEach(function (page) {
    var html = fs.readFileSync(page, "utf8");
    assert.equal(html.indexOf('id="cart-link"') > -1, true, page);
    assert.equal(html.indexOf('id="cart-count"') > -1, true, page);
    assert.equal(html.indexOf("DanelyzCart.mount") > -1, true, page);
    assert.equal(html.indexOf(">Connexion<") > -1, true, page);
  });
  var panier = fs.readFileSync("panier.html", "utf8");
  assert.equal(panier.indexOf('id="cart-page"') > -1, true);
  var css = fs.readFileSync("css/site.css", "utf8");
  assert.equal(css.indexOf(".cart-link") > -1, true);
  assert.equal(/#cart-bar\{[^}]*position:\s*fixed/.test(css), false);
});
```

- [ ] **Step 2: Run to verify fail**

Run: `node --test js/cart.test.js`  
Expected: FAIL (pas de `panier.html` / pas d’icône).

- [ ] **Step 3: Insert header controls**

Dans le `<nav class="menu" id="menu">` de **chaque** page HTML listée, juste avant le lien Contact (`btn btn-teal`), ajouter :

```html
      <a href="/account/login">Connexion</a>
      <a href="panier.html" id="cart-link" class="cart-link" aria-label="Panier vide">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 6h15l-1.5 9h-12z"/><circle cx="9" cy="20" r="1.2" fill="currentColor" stroke="none"/><circle cx="18" cy="20" r="1.2" fill="currentColor" stroke="none"/><path d="M6 6L5 3H2"/></svg>
        <span id="cart-count" hidden>0</span>
      </a>
```

Sur `panier.html`, le lien panier peut avoir `aria-current="page"` et `href="panier.html"`.  
Les headers doivent rester **identiques** hors `aria-current` (contrainte `build-theme`).

Créer `panier.html` sur le modèle de `apropos.html` (même head/header/footer/scripts), avec :

```html
<main id="contenu">
<section class="page-top">
  <div class="wrap">
    <h1>Votre panier</h1>
    <div id="cart-page"></div>
  </div>
</section>
</main>
```

Scripts : `site.js`, `shopify-config.js`, `shopify-catalog.js`, `cart.js`, puis `DanelyzCart.mount(...)`.

- [ ] **Step 4: Run tests**

Run: `node --test js/cart.test.js js/shopify-catalog.test.js css/site.mobile.test.js`  
Expected: PASS.

- [ ] **Step 5: Do not commit** unless asked.

---

### Task 4: Thème — header Liquid, cart, customers

**Files:**
- Create: `liquid/customers/login.liquid`, `register.liquid`, `account.liquid`, `order.liquid`, `addresses.liquid`, `activate_account.liquid`, `reset_password.liquid`
- Modify: `tools/build-theme.js`
- Modify: `tools/build-theme.test.js`

**Interfaces:**
- Consumes: header HTML des pages (avec cart-link + Connexion texte).
- Produces: thème avec `/cart` utile, menu Connexion/Mon profil selon `customer`, fichiers `templates/customers/*`.

- [ ] **Step 1: Write failing build-theme tests**

```javascript
test("le thème a une page panier et des templates compte", function () {
  var files = realFiles();
  assert.equal(files["templates/cart.liquid"].indexOf("en bas de l"), -1);
  assert.equal(files["templates/cart.liquid"].indexOf('id="cart-page"') > -1, true);
  assert.equal(files["layout/theme.liquid"].indexOf('id="cart-link"') > -1, true);
  assert.equal(files["layout/theme.liquid"].indexOf("{% if customer %}") > -1, true);
  assert.equal(files["layout/theme.liquid"].indexOf("Mon profil") > -1, true);
  assert.equal(files["layout/theme.liquid"].indexOf('href="/cart"') > -1, true);
  ["login", "register", "account", "order", "addresses", "activate_account", "reset_password"].forEach(function (name) {
    assert.equal(!!files["templates/customers/" + name + ".liquid"], true, name);
  });
});
```

- [ ] **Step 2: Run to verify fail**

Run: `node --test tools/build-theme.test.js`  
Expected: FAIL.

- [ ] **Step 3: Customer Liquid sources**

Créer `liquid/customers/` avec des templates minimaux au style Danélyz (section `page-top` + `wrap`, titres Playfair via CSS existant). Exemple `login.liquid` :

```liquid
<section class="page-top">
  <div class="wrap" style="max-width:28rem">
    <h1>Connexion</h1>
    {% form 'customer_login' %}
      {% if form.errors %}<p role="alert">{{ form.errors | default_errors }}</p>{% endif %}
      <p><label>E-mail <input type="email" name="customer[email]" autocomplete="email" required></label></p>
      <p><label>Mot de passe <input type="password" name="customer[password]" autocomplete="current-password" required></label></p>
      <p><button class="btn btn-teal" type="submit">Se connecter</button></p>
    {% endform %}
    <p><a href="/account/register">Créer un compte</a> · <a href="#recover">Mot de passe oublié</a></p>
    <div id="recover">
      <h2>Mot de passe oublié</h2>
      {% form 'recover_customer_password' %}
        <p><label>E-mail <input type="email" name="email" required></label></p>
        <p><button class="btn btn-ghost" type="submit">Envoyer le lien</button></p>
      {% endform %}
    </div>
  </div>
</section>
```

`register.liquid`, `account.liquid` (liens commandes / adresses / logout `?_logout`), `addresses.liquid` (form address), `order.liquid` (line items), `activate_account.liquid`, `reset_password.liquid` : même esprit, formulaires Shopify standard. Pas de secret en dur.

- [ ] **Step 4: Update build-theme.js**

1. `CART_TEMPLATE` :

```javascript
var CART_TEMPLATE = [
  '<section class="page-top">',
  '  <div class="wrap">',
  "    <h1>Votre panier</h1>",
  '    <div id="cart-page"></div>',
  "  </div>",
  "</section>",
  ""
].join("\n");
```

2. Après lecture du header, avant `markCurrent`, remplacer le lien Connexion local par le branchement Liquid, et le `href` panier local par `/cart` :

```javascript
function themeHeader(header) {
  var out = header;
  out = out.replace(
    /<a href="\/account\/login">Connexion<\/a>/,
    '{% if customer %}<a href="/account">Mon profil</a>{% else %}<a href="/account/login">Connexion</a>{% endif %}'
  );
  out = out.replace(/href="panier\.html"/g, 'href="/cart"');
  return out;
}
```

Appliquer `themeHeader` puis `rewriteHtml` puis `markCurrent` dans le layout (ordre : strip compare sur header **local** avant transformation thème ; la comparaison inter-pages reste sur le HTML source sans Liquid).

3. Copier les customers :

```javascript
var customersDir = path.join(root, "liquid", "customers");
fs.readdirSync(customersDir).forEach(function (name) {
  if (!/\.liquid$/.test(name)) return;
  files["templates/customers/" + name] = fs.readFileSync(path.join(customersDir, name), "utf8");
});
```

4. Étendre `markCurrent` pour `/cart` et `/account` si besoin (`request.path`).

- [ ] **Step 5: Run all automated tests + build + theme check**

Run:

```
node --test js/cart.test.js js/shopify-catalog.test.js css/site.mobile.test.js tools/build-theme.test.js
node tools/build-theme.js
npx --yes @shopify/cli@5.2.1 theme check --path theme --fail-level error
```

Expected: tous PASS ; build une ligne ; theme check 0 erreur.

- [ ] **Step 6: Do not commit** unless asked.

---

### Task 5: Déploiement et vérifications

**Files:** aucun du dépôt (ops).

**Interfaces:**
- Consumes: `theme/` à jour, thème live id `201121202563` (ou unpublished si choisi).
- Produces: site public conforme à la spec manuelle.

- [ ] **Step 1: Admin — comptes clients**

Dans Shopify admin → Paramètres → Clients : vérifier que les comptes clients sont activés (création de compte autorisée). Si désactivé, l’activer. Ne pas toucher au domaine.

- [ ] **Step 2: Push theme**

Run: `node tools/build-theme.js`  
Run: `npx --yes @shopify/cli@5.2.1 theme push --theme 201121202563 --path theme --store univers-de-danelyz.myshopify.com --allow-live --json`  

Expected: `"status": "success"`, `issues` vide. (Si préférence sécurité : push `--unpublished` d’abord, vérifier l’aperçu, puis publier après oui.)

- [ ] **Step 3: Manual checklist (375 px et 1440 px)**

1. Menu : Connexion si déconnecté ; Mon profil si connecté.  
2. Compte test : inscription, adresse, commande ou historique, déconnexion.  
3. Fiche en stock → Ajouter → compteur icône = 1 ; **aucun** bandeau bas.  
4. `/cart` : lignes, +, −, total, Payer → checkout `danelyz.com` (ne pas payer).  
5. Vider le panier → message vide.  
6. Menu mobile défile jusqu’à Contact + panier + compte.

- [ ] **Step 4: Report to user**

Résumer ce qui est en ligne, tout écart restant, et que Homelife/Taste non publié reste le retour arrière (`theme publish --theme 176868819331`).

---

## Self-review (author)

1. **Spec coverage:** Compte (templates + menu) → Task 4–5 ; panier page + icône + suppression bandeau → Task 1–3 ; tests auto/manuel → Task 1–5 ; hors codes promo / panier natif → Global Constraints.  
2. **Placeholders:** aucun TBD.  
3. **Names:** `pageModel` / `#cart-page` / `#cart-link` / `#cart-count` cohérents d’une tâche à l’autre.
