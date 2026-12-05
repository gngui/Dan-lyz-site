# Danélyz — catalogue piloté par les collections Shopify

Date : 2026-12-05

Ce document complète `2026-12-01-shopify-storefront-design.md`, `2026-12-02-pages-rayons-design.md` et `2026-12-05-theme-shopify-design.md`. Il remplace la règle « chaque article a une carte HTML écrite à la main, mise à jour seulement via `data-handle` ».

## But

Ajouter, modifier ou retirer un produit **uniquement dans Shopify** fait apparaître, mettre à jour ou disparaître sa carte sur le site, sans passer par Cursor. Comportement attendu : celui d’une boutique Shopify classique.

## Décisions

- Source du catalogue = **collections manuelles** Shopify, une par sous-rayon.
- Les pages rayon gardent leurs titres et textes d’intro. Seules les grilles de cartes viennent des collections.
- Carte standard = photo, titre, prix du premier variant en vente, « En stock » ou « Épuisé », lien vers la fiche `/products/{handle}` (ou `produit.html?handle=…` en local).
- Ordre des cartes = ordre des produits dans la collection (réglable dans l’admin Shopify).
- Collection vide = titre d’étagère seul, **sans** phrase « Bientôt disponible ».
- Produit actif hors collection de rayon = pas de carte sur les pages rayon ; la fiche `/products/…` peut quand même exister.
- Formation, Viking Emerald 118 et Broderie à façon restent hors catalogue auto (WhatsApp).

## Collections

Handles fixes (à créer une fois dans Shopify) :

| Page | Handle collection | Titre d’étagère |
| --- | --- | --- |
| Couture | `couture-machines` | Machines |
| Couture | `couture-coupe` | Coupe |
| Couture | `couture-epingles` | Épingles |
| Couture | `couture-mercerie` | Mercerie |
| Couture | `couture-mannequins` | Mannequins |
| Broderie | `broderie-fils` | Fils |
| Broderie | `broderie-aiguilles` | Aiguilles |
| Broderie | `broderie-ciseaux` | Ciseaux |
| Broderie | `broderie-stabilisateurs` | Stabilisateurs |
| Broderie | `broderie-motifs` | Motifs |
| Patronage | `patronage` | (grille unique) |
| Maison | `maison` | (grille unique) |

## Gestes marchand

Pour qu’un produit apparaisse sur le site :

1. Statut **Actif**
2. Publié sur le canal boutique en ligne
3. Ajouté à **une** des collections ci-dessus
4. Rechargement de la page rayon → la carte est là

Changer le prix, la photo, le titre ou le stock dans Shopify met à jour la carte. Retirer le produit de la collection le retire du rayon.

## Architecture

### Sur `danelyz.com` (thème)

Les pages `/pages/couture`, `/pages/broderie`, `/pages/patronage`, `/pages/maison` affichent les cartes en **Liquid**, en lisant chaque collection par handle. Aucune carte produit n’est plus écrite en dur dans le thème.

Un même produit peut figurer dans plusieurs collections ; il apparaît alors sur chaque étagère concernée. En pratique on le range dans **une** collection.

Comme les pages HTML locales ne peuvent pas contenir `{{` ni `{%` (règle de `tools/build-theme.js`), le HTML source utilise un marqueur sans Liquid, par exemple :

```html
<div class="shop-block shelf" id="motifs" data-collection="broderie-motifs">
  <h3>Motifs</h3>
  <div class="pg"></div>
</div>
```

`tools/build-theme.js` transforme chaque `data-collection` en boucle Liquid sur `collections[handle].products` et réutilise le rendu de carte déjà prévu pour `collection.liquid` (classe `pcard`, prix, stock).

Les liens WhatsApp (Viking dans Machines, Broderie à façon en tête de Broderie) restent des blocs HTML hors `data-collection`.

### En local

Même structure : étagères avec `data-collection` et `.pg` vide. `js/shopify-catalog.js` charge chaque collection via l’API Storefront et injecte les mêmes cartes `pcard`. Ainsi l’aperçu local suit Shopify sans rebuild.

`loadRayon` continue aussi de rafraîchir les éventuelles cartes encore présentes avec `data-handle` pendant la migration, puis ce chemin devient secondaire.

### Fiche produit et panier

Inchangés : fiche Storefront / Liquid déjà en place, panier Danélyz, règles de `checkoutUrl` et de token public.

## Migration (une seule fois)

1. Créer les douze collections avec les handles exacts du tableau.
2. Y ranger tous les produits déjà vendus sur le site (ceux qui ont aujourd’hui un `data-handle`).
3. Remplacer les grilles HTML des pages rayon par des étagères `data-collection` vides.
4. Publier le thème mis à jour.
5. Vérifier chaque rayon, puis un produit test (ex. ajouter à `broderie-motifs`, confirmer l’affichage, retirer).

Après cette migration, **aucun ajout de produit ne passe plus par Cursor**.

## Hors périmètre

- Sous-collections automatiques ou tags à la place des collections manuelles
- Changer les URL des rayons (`/pages/…` restent)
- Remplacer le panier Danélyz par le panier natif Shopify
- Afficher le nombre d’unités restantes
- Laisser une collection Shopify décider seule de la structure des pages (les étagères et leurs titres restent dans le thème)

## Tests

- Build thème : un `data-collection="broderie-fils"` devient une boucle Liquid ; absence de `{{` / `{%` dans les HTML source avant transformation.
- `shopify-catalog` : chargement d’une collection → cartes avec titre, prix, stock, lien fiche ; collection inconnue ou vide → `.pg` vide sans erreur bloquante ; trois essais puis abandon comme aujourd’hui.
- Manuel sur la boutique : produit dans `broderie-motifs` visible sur `/pages/broderie#motifs` ; hors collection, absent du rayon ; prix / stock mis à jour sans redéploiement de code.
