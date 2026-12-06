# Danélyz — plafonner le panier local au stock Shopify

Date : 2026-12-06

## But

Le panier local (`localStorage`) ne doit plus pouvoir dépasser le stock réel du variant Shopify. Le client ne voit **pas** le nombre d’unités restantes (toujours « En stock » / « Épuisé »), mais le `+` et les ajouts s’arrêtent au stock disponible.

Cela évite l’écart vu en prod : total panier calculé sur 11 unités alors que le checkout Shopify n’en a accepté que 3.

## Hors périmètre

- Afficher « Il reste N » ou tout compteur de stock.
- Filet réactif au clic **Payer** (approche B) : pas de relecture / sync post-`cartCreate` dans cette itération.
- Changer le checkout Shopify (affichage prix de ligne).
- Backend, comptes, panier natif Shopify comme source de vérité côté site.

## Décisions

### Règle de plafond

| Situation | Plafond `maxQty` |
|---|---|
| `quantityAvailable` entier ≥ 0 | `min(99, quantityAvailable)` |
| `quantityAvailable` null / absent (tracking off, champ manquant) | `99` (comportement actuel) |
| Variant `availableForSale: false` ou stock 0 | Pas d’ajout ; si déjà en panier, quantité ramenée à 0 (ligne retirée) |
| Politique « continue selling when out of stock » | Shopify expose souvent `availableForSale: true` avec `quantityAvailable` null ou élevé → traité comme illimité (`99`) |

Hard cap global inchangé : jamais plus de **99** par ligne.

### Lecture du stock

API Storefront GraphQL uniquement (même token public).

Ajouter `quantityAvailable` sur les variants dans :

- `PRODUCT_FIELDS` (fiche / lookup handle)
- `COLLECTION_PRODUCT_FIELDS` (rayons)

`normalizeProduct` expose `quantityAvailable` (nombre ou `null`) sur chaque variant.

Fonction pure `maxQuantityForVariant(variant) → number` (1..99 ou 99 si illimité / inconnu ; 0 si indisponible).

### Où le plafond s’applique

1. **Ajout carte / fiche** (`data-add-cart`, `#buy`)  
   Attribut `data-max-qty` posé à partir du variant retenu.  
   `addItem` plafonne : `newQty = min(99, maxQty, current + delta)`.  
   Si déjà à `maxQty`, pas d’incrément ; feedback discret possible (« Stock insuffisant ») via `aria-live` existant, **sans** chiffre.

2. **Page panier** (`+` / `−`)  
   Au `mount` de `#cart-page`, recharger le stock des handles présents (requête Storefront par handles, réutiliser le pattern existant).  
   Pour chaque ligne : si `quantity > maxQty`, ramener à `maxQty` (ou retirer si 0), persister, message unique : « Quantité ajustée au stock ».  
   `plusDisabled` si `quantity >= maxQty` (plus seulement `>= 99`).

3. **Persistance**  
   Les lignes panier **ne sont pas obligées** de stocker `maxQty` longtemps : la source de vérité au chargement panier est Shopify.  
   Optionnelle : garder `maxQty` en mémoire de session UI après refresh pour le `+` sans second aller-retour.

### Messages

- Ajustement au chargement panier : `Quantité ajustée au stock.`
- Tentative d’ajout / `+` au plafond : `Stock insuffisant.` (live region, pas de N)
- Pas de stack trace ni détail API à l’écran.

## Flux

```
Rayon / fiche
  → Storefront (titre, prix, availableForSale, quantityAvailable)
  → data-max-qty sur bouton ajout
  → addItem plafonné

Page panier
  → lire localStorage
  → Storefront stock des handles du panier
  → clamp lignes → persist si changé
  → + / − respectent maxQty
  → Payer envoie les quantités déjà plafonnées
```

## Fichiers

- `js/shopify-catalog.js` — champs GraphQL, `normalizeProduct`, `maxQuantityForVariant`, pose `data-max-qty` sur cartes / fiche (local et thème), helper de relecture stock pour la page panier.
- `js/cart.js` — `addItem` / `setQuantity` / `pageModel` respectent un plafond ; clamp au mount panier ; messages.
- `js/shopify-catalog.test.js`, `js/cart.test.js` — cas purs + mount.
- Thème : rebuild + push des assets JS après implémentation (pas de logique stock dans Liquid : **une seule source**, Storefront JS).

Contrat unique : `data-max-qty` est toujours écrit par le JS catalogue après Storefront (cartes générées en local, cartes Liquid hydratées au chargement, bouton `#buy` fiche). Pas de `inventory_quantity` Liquid dans cette itération.

## Tests (Vitest / `node --test`)

- `maxQuantityForVariant` : 3 → 3 ; null → 99 ; 0 / not for sale → 0 ; 150 → 99.
- `addItem` avec `maxQty: 3` : 3× ajout → quantité 3, pas 4.
- `setQuantity` refuse au-delà de `maxQty`.
- `pageModel` : `plusDisabled` à `maxQty`.
- Mount panier : ligne à 11 + stock 3 → quantité 3 + alerte ajustement.
- Régression : sans `data-max-qty` / max inconnu → plafond 99 comme aujourd’hui.

## Risques

- Stock change entre ajout et paiement : sans approche B, un refus Shopify reste possible ; acceptable pour cette itération.
- `quantityAvailable` et politique d’inventaire Shopify : le repli `99` évite de bloquer les articles non trackés.
- Scope : ne pas élargir au panier natif ni aux comptes.

## Succès

Sur un article à 3 en stock, impossible d’avoir 11 dans le panier local ; le total affiché et le checkout restent alignés sur ≤ 3 (hors course stock concurrente rare).
