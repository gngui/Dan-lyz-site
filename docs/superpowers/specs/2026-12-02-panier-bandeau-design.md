# Danélyz — bandeau panier

Date : 2026-12-02

Ce document remplace, pour les articles à prix fixe, le bouton **Commander** qui ouvrait un paiement d’une pièce. Il remplace aussi la ligne « Panier de plusieurs articles » du hors-périmètre de `2026-12-02-pages-rayons-design.md`.

La lecture Shopify des fiches et des rayons reste celle des specs du 1er et du 2 décembre : token public, texte brut, premier variant en vente, trois essais pour lire un produit. Le paiement, lui, n’a plus ces trois essais.

## But

Depuis une fiche en stock, le visiteur ajoute des articles à un bandeau fixé en bas de l’écran. Le bandeau garde les quantités dans le navigateur. **Payer** crée à chaque appui un nouveau panier Shopify et ouvre son paiement. Le site ne rejoue pas un paiement déjà ouvert.

## Parcours

Sur une fiche dont la lecture Shopify a renvoyé un variant `availableForSale`, le bouton s’appelle **Ajouter au panier**. Épuisé : pas de bouton. Les prix écrits dans le HTML ne servent pas à remplir le panier.

Les cartes des rayons restent des liens vers la fiche. Formation, Viking et broderie à façon ne s’ajoutent pas. Leur bouton WhatsApp ne change pas.

Le bandeau est présent sur toutes les pages, masqué quand il n’y a aucune ligne. Fermé, le texte visible est le nombre total de pièces, le total, puis **Payer**. Le nombre est la somme des quantités, pas le nombre de lignes : une ligne à 2 et une ligne à 1 donnent « 3 articles ». Une seule pièce donne « 1 article ». Le nom accessible du résumé est « Voir le panier », pas un remplacement du texte visible.

Appuyer sur ce résumé ouvre la liste au-dessus du bandeau. La liste s’intitule « Votre panier ». Chaque ligne montre le nom, le prix unitaire et la quantité, avec **−** et **+**. **−** à 1 retire la ligne. Ajouter le même variant une deuxième fois augmente sa quantité. À 99, **+** ne change plus la quantité. Un nouvel variant s’ajoute à la fin. L’ordre d’ajout est conservé.

**Payer** envoie toutes les lignes vers un seul paiement Shopify. L’adresse acceptée remplace la page courante. Le bandeau est encore là si le visiteur revient en arrière. Un appui plus tard crée un autre panier Shopify, donc une autre commande possible. Deux onglets peuvent payer séparément.

Le bas de la page a une marge au moins égale à la hauteur du bandeau, pour que le pied de page ne passe pas dessous.

## Enregistrement

La clé `danelyz.cart` contient :

```json
{ "v": 1, "lines": [] }
```

Chaque ligne a :

- `handle`, qui respecte `^[a-z0-9]+(?:-[a-z0-9]+)*$` ;
- `variantId`, qui commence par `gid://shopify/ProductVariant/` et ne contient pas d’espace ;
- `title`, texte brut ;
- `amount`, chaîne décimale renvoyée par Shopify, par exemple `"15.9"` ;
- `currencyCode`, trois lettres ;
- `quantity`, entier de 1 à 99.

Toutes les lignes partagent la même devise. Un ajout dans une autre devise est ignoré. La boutique n’affiche pas de message pour ce cas.

À la lecture, une version différente de 1 ou un JSON illisible donne un panier vide. Une ligne incomplète est écartée ; les lignes valides restent. S’il ne reste rien, le bandeau est vide. Le total est la somme des prix unitaires multipliés par les quantités, en centimes, puis affiché avec le même format français que les fiches (`15,90 €`).

Si `localStorage` refuse l’écriture ou la lecture, le panier vit dans la mémoire de la page en cours et le bandeau affiche une fois : « Le panier sera vide en changeant de page. »

## Paiement

Un seul appel `cartCreate`. Le corps ne contient que `merchandiseId` (le `variantId`) et `quantity` pour chaque ligne. Pas de prix, pas de titre, pas de clé d’idempotence, pas d’adresse de paiement gardée pour plus tard.

Pendant l’appel, le bouton affiche **Connexion…**, porte `aria-busy="true"`, et un second clic ne lance pas un autre appel. À la fin, le bouton redevient **Payer** et `aria-busy` est retiré. Il n’y a pas de second essai automatique.

L’adresse reçue est ouverte seulement si elle est en `https` et si son hôte est `myshopifyDomain`, `publicDomain` ou `checkout.shopify.com`. Le panier local n’est pas vidé.

Sans jeton, sans domaine, si l’appel échoue, si l’adresse manque ou si elle est refusée : aucun changement de page, le panier local reste, le bandeau dit « Le paiement ne s'ouvre pas pour le moment. »

Si Shopify renvoie des `userErrors` : aucun changement de page, pas de nouvel essai, le panier local reste, le bandeau dit « Un article n'est plus disponible. » Le message renvoyé par Shopify n’est pas affiché.

## Pages et scripts

`js/cart.js` dessine le bandeau et expose les fonctions pures du panier. `js/cart.test.js` les vérifie. L’appel de paiement est une fonction de `js/shopify-catalog.js`, utilisée par le bandeau, sans reprendre le `cartCreate` d’une seule pièce.

Chaque page charge `js/shopify-config.js`, `js/shopify-catalog.js` et `js/cart.js`, y compris l’accueil, la formation, la Viking, la broderie à façon et l’à-propos. Seules les fiches et les rayons lancent une lecture de produits au chargement. Les autres pages ne contactent Shopify qu’au moment de **Payer**.

## Accessibilité

- **−**, **+**, **Payer** et le résumé font au moins 44×44 pixels.
- Le nom accessible du résumé est « Voir le panier », puis « Fermer le panier » quand la liste est ouverte. Le texte visible reste le nombre et le total. Échap ferme la liste et rend le focus au résumé. Ouvrir la liste place le focus sur son titre.
- Le nombre de pièces est dans une zone `aria-live="polite"`.
- Le message de paiement est dans une zone `role="alert"`.
- `prefers-reduced-motion` : la liste apparaît sans animation.
- Le focus visible reste celui de `:focus-visible`.
- **+** à 99 porte `aria-disabled="true"`.

## Tests

`js/cart.test.js` vérifie les fonctions pures :

- le même `variantId` augmente la quantité, un autre s’ajoute à la fin ;
- la quantité ne dépasse pas 99 et **−** à 1 retire la ligne ;
- le total de 2 × 8 et 1 × 15,90 vaut 31,90 €, et le libellé est « 3 articles · 31,90 € » ;
- une seule pièce donne « 1 article » ;
- une version différente de 1 ou un JSON illisible donne un panier vide ;
- une ligne sans `variantId` est écartée, les autres restent ;
- un ajout dans une autre devise ne change pas le panier ;
- l’envoi de paiement ne contient que `merchandiseId` et `quantity` ;
- un second envoi demandé pendant que le premier n’est pas fini ne part pas ;
- une adresse hors liste ne provoque pas de navigation et ne vide pas le panier ;
- une adresse acceptée ne vide pas le panier et n’est pas réutilisée par l’envoi suivant ;
- des `userErrors` ne lancent pas un second appel.

Vérification manuelle, quand le jeton Storefront est accepté : ajouter deux articles, recharger, changer une quantité, **Payer** ouvre un paiement autorisé, revenir sur le site montre encore le bandeau. Sans jeton : **Ajouter au panier** absent, et un panier déjà enregistré affiche le message de paiement sans appel réseau. Épuisé sans bouton. Clavier seul. Largeurs 375 px et 1440 px.

## Hors périmètre

- Ajouter depuis une carte de rayon.
- Code promo, frais de port affichés, ou quantité restante en stock.
- Vider le panier local parce que le paiement s’est ouvert.
- Réessayer le paiement automatiquement, ou garder une adresse de paiement pour la rejouer.
- Mettre la formation, la Viking ou la broderie à façon dans le bandeau.
- Changer les couleurs, les polices ou le logo.
- Mettre le site en ligne sur `danelyz.com`.
