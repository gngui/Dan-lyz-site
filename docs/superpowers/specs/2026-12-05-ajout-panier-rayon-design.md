# Ajout au panier depuis les rayons

Date : 2026-12-05

## But

Sur chaque page rayon (cartes produit), le client peut ajouter un article au panier **sans ouvrir la fiche produit**. Il reste sur le rayon ; le compteur d’icône panier se met à jour ; un feedback court confirme l’ajout sur la carte.

## Décisions validées

- Après ajout : rester sur le rayon ; badge `#cart-count` ; feedback « Ajouté » sur la carte (~1,5 s).
- Contrôle : bouton icône (panier / « + ») en bas à droite de la carte, cible tactile ≥ 44×44 px.
- Article épuisé : bouton **visible et désactivé** (`disabled` + `aria-disabled="true"`), pas d’ajout.
- Markup : carte en `<article class="pcard">` + lien interne `.pcard-link` + `<button class="pcard-add" data-add-cart>` frère (pas de bouton imbriqué dans un `<a>`).

## Hors périmètre

- Quantité > 1 depuis la carte (toujours +1 par clic).
- Toast global, ouverture forcée de `/cart`, bandeau bas.
- Formation, broderie à façon, devis WhatsApp, articles sans `data-handle`.
- Panier natif Shopify, codes promo, Namecheap / DNS.
- Publication thème sans oui explicite.

## Architecture

1. **HTML rayons** (local + généré thème) : chaque carte Shopify devient :

```html
<article class="pcard" data-handle="…" data-rayon="…">
  <a class="pcard-link" href="…">
    <img …>
    <span class="t">
      <b>…</b>
      <span class="pr">…</span>
      <span class="stock">…</span>
    </span>
  </a>
  <button type="button" class="pcard-add" data-add-cart
    aria-label="Ajouter … au panier" disabled>
    <!-- icône panier ou + ; aria-hidden sur le SVG -->
  </button>
</article>
```

2. **`js/shopify-catalog.js` — `applyCard` / `loadRayon`**  
   - Continue de remplir titre, prix, stock, `href` du `.pcard-link`.  
   - Sur `.pcard-add` : pose `data-handle`, `data-variant-id`, `data-title`, `data-amount`, `data-currency` (même contrat que `#buy` fiche).  
   - En stock : `disabled = false`, `aria-label` = « Ajouter [titre] au panier ».  
   - Épuisé / pas de variant / pas de données : `disabled = true`, `aria-label` = « [titre] indisponible » (ou générique si titre inconnu).  
   - Avant réponse Storefront : bouton reste désactivé.

3. **`js/cart.js` — `mount`**  
   - Conserve le listener `#buy` (fiche).  
   - Ajoute une délégation (ou `querySelectorAll`) sur `[data-add-cart]` : `preventDefault` / stop si besoin, `addItem`, `persist`, `syncIcon` ; **pas** de navigation.  
   - Feedback local : classe ou texte temporaire « Ajouté » sur le bouton (~1500 ms), puis restauration ; respecter `prefers-reduced-motion` (pas d’animation inutile).  
   - Région polie optionnelle : `aria-live="polite"` déjà présente (`#cart-live`) peut annoncer « Article ajouté » sans voler le focus.

4. **CSS**  
   - `.pcard` en conteneur `position: relative` (ou grille) pour ancrer `.pcard-add` bas-droite.  
   - `.pcard-add` : min 44×44, contraste teal/cream, états `:hover` / `:focus-visible` / `:disabled` / `.is-added`.  
   - Le lien `.pcard-link` garde le rendu carte actuel (image + `.t`).

5. **Thème**  
   - `tools/build-theme.js` émet le même markup pour les rayons Liquid/HTML générés.  
   - Pas de changement de logique Storefront côté domaine.

## Accessibilité (ui-ux-pro-max)

- Deux tab stops distincts : lien fiche, puis bouton ajouter.
- Pas de sens porté par la seule couleur (disabled + label).
- Focus ring visible (`:focus-visible`).
- Pas de double activation : clic bouton n’ouvre pas la fiche.

## Tests

- `applyCard` remplit et active `.pcard-add` si variant en vente ; désactive sinon.
- Clic `[data-add-cart]` augmente `danelyz.cart` et affiche `#cart-count` ; pas de `#cart-bar`.
- Carte épuisée : clic bouton n’ajoute rien.
- Clic `.pcard-link` ne déclenche pas l’ajout.
- Contrats CSS : `.pcard-add` min-height/width ≥ 44 px (ou équivalent test existant).

## Critères de succès manuels

À 375 px et 1440 px, sur un rayon (ex. Couture) :

1. Bouton « + » visible bas-droite sur chaque carte en stock.
2. Clic → badge panier +1 ; reste sur la page ; feedback « Ajouté ».
3. Carte Épuisé → bouton visible grisé, pas d’ajout.
4. Clic image/titre → fiche produit inchangée.
5. Menu / Connexion / icône panier inchangés.

## Fichiers touchés (prévus)

- Pages HTML rayons avec `.pcard` (au minimum `couture.html`, `broderie.html`, `patronage.html`, `maison.html` ; autres si présentes).
- `css/site.css` (+ `css/site.mobile.test.js` si contrats).
- `js/shopify-catalog.js`, `js/shopify-catalog.test.js`.
- `js/cart.js`, `js/cart.test.js`.
- `tools/build-theme.js`, `tools/build-theme.test.js`.
