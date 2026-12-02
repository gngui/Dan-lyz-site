# Pages rayons et fiches Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** L’accueil ne garde que l’accroche, cinq résumés et le contact ; chaque rayon a sa page, et chaque article à prix fixe s’ouvre sur `produit.html?handle=`.

**Architecture:** Les styles passent dans `css/site.css`. Le menu, WhatsApp et le formulaire sont dans `js/site.js`. `js/shopify-catalog.js` ajoute la lecture de l’adresse, le remplissage des cartes de rayon et le chargement d’une fiche. L’accueil, la formation, la Viking, la broderie à façon et l’à-propos ne chargent pas Shopify.

**Tech Stack:** HTML statique, CSS existant, JavaScript sans framework, `node --test`.

## Global Constraints

- Fiche : `produit.html?handle={handle}&rayon={rayon}` avec `rayon` parmi `couture`, `broderie`, `patronage`, `maison`.
- Handle : `^[a-z0-9]+(?:-[a-z0-9]+)*$`. Handle absent ou invalide : « Cet article est introuvable. » et lien vers `index.html`, sans appel Shopify.
- Carte de rayon : photo, nom, prix, texte « En stock » ou « Épuisé ». Toute la carte ouvre la fiche. Pas de bouton Commander sur la carte.
- Fiche : un seul **Commander** si le variant est en vente, sinon **Épuisé** sans bouton. `aria-busy="true"` sur la fiche au chargement et sur le bouton pendant **Connexion…**.
- Trois essais, quantité 1, `checkoutUrl` seulement en https sur `myshopifyDomain`, `publicDomain` ou `checkout.shopify.com`.
- Pas de token Admin. Pas de `innerHTML`. Description en `textContent`.
- Tant que le domaine ou le token est vide, le HTML déjà écrit reste et aucun domaine n’est inventé.
- Menu identique, `aria-current="page"`, lien d’évitement « Aller au contenu », cibles d’au moins 44 px.
- Ne pas changer les couleurs, les polices ni le logo.

## File Structure

- `css/site.css` — styles extraits de `index.html`, plus les cartes `.pcard` et la fiche.
- `js/site.js` — menu, liens WhatsApp, formulaire, année.
- `js/shopify-catalog.js` — `parseFicheQuery`, `ficheUrl`, `rayonHref`, `applyCard`, `loadRayon`, `loadFiche`.
- `index.html` — accueil seulement.
- `couture.html`, `broderie.html`, `patronage.html`, `maison.html` — listes.
- `produit.html` — fiche.
- `formation.html`, `viking.html`, `broderie-facon.html`, `apropos.html`.

---

### Task 1: Adresse de fiche

**Files:**
- Modify: `js/shopify-catalog.js`
- Test: `js/shopify-catalog.test.js`

**Interfaces:**
- Produces: `parseFicheQuery(search) -> { handle: string | null, rayon: string | null }`, `ficheUrl(handle, rayon) -> string`, `rayonHref(rayon) -> string`

- [ ] **Step 1: Write the failing test**

```javascript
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
```

- [ ] **Step 2: Run** `node --test js/shopify-catalog.test.js` — FAIL, fonction absente.

- [ ] **Step 3: Implement** `RAYONS`, `parseFicheQuery`, `ficheUrl`, `rayonHref` et les exporter.

- [ ] **Step 4: Run** the same test — PASS, 19 tests.

- [ ] **Step 5: Commit** `git commit -m "Lit l'adresse de la fiche produit."`

### Task 2: Cartes de rayon et fiche

**Files:**
- Modify: `js/shopify-catalog.js`, `js/shopify-catalog.test.js`

**Interfaces:**
- Produces: `applyCard(card, product)`, `loadRayon(doc, config, fetchImpl, delayMs?)`, `loadFiche(doc, loc, config, fetchImpl, delayMs?)`
- `loadRayon` ne crée pas de bouton Commander.
- `loadFiche` affiche l’introuvable sans fetch si le handle est invalide.
- `bindBuy` pose `aria-busy="true"` pendant **Connexion…** et le retire si les trois essais échouent.

- [ ] **Step 1–4:** Ajouter un test qui appelle `applyCard` sur un faux lien et vérifie « Épuisé » sans `[data-buy]`. Implémenter. `node --test` PASS.

- [ ] **Step 5: Commit** `git commit -m "Remplit les cartes de rayon et la fiche."`

### Task 3: Pages

**Files:**
- Create: `css/site.css`, `js/site.js`, les neuf pages HTML
- Modify: `index.html`

- [ ] Extraire le CSS. Liens du menu vers les fichiers. Accueil sans catalogue.
- [ ] Cartes `a.pcard` avec `data-handle`, `data-rayon` et `href` fiche, dans l’ordre actuel.
- [ ] `produit.html` appelle `DanelyzShopify.loadFiche`. Les rayons appellent `loadRayon`. Les autres pages ne chargent pas Shopify.
- [ ] Vérifier au navigateur : accueil, un rayon, une fiche, un handle invalide, 375 px et 1440 px, clavier sur le menu.

---
