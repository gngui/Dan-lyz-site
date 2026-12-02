# Danélyz — accueil résumé, pages de rayons, fiche par produit

Date : 2026-12-02

Ce document remplace, pour la structure des pages, le placement « tout sur index.html » du spec `2026-12-01-shopify-storefront-design.md`. Les règles Shopify de ce spec restent en vigueur : lecture Storefront, prix du premier variant en vente, texte brut, trois essais, paiement d’une pièce, token public seulement.

## But

La page d’accueil présente Danélyz et les cinq rayons, puis un contact court. Chaque rayon a sa page. Chaque article à prix fixe a une fiche à l’adresse `produit.html?handle={handle}`. La formation, la machine au tarif sur demande et la broderie à façon ont leur page, avec WhatsApp comme action.

## Pages

| Fichier | Rôle | Action principale |
| --- | --- | --- |
| `index.html` | Accroche, cinq résumés, contact court | Voir un rayon |
| `couture.html` | Machines à prix fixe, coupe, épingles, mercerie, mannequins, lien vers la Viking | Ouvrir une fiche |
| `broderie.html` | Fournitures par famille, lien vers la broderie à façon | Ouvrir une fiche |
| `patronage.html` | Le Kit Coupe d’Or | Ouvrir sa fiche |
| `maison.html` | Presse, turbine, extracteur | Ouvrir une fiche |
| `produit.html` | Une fiche, choisie par `handle` | Commander, ou constater Épuisé |
| `formation.html` | Le stage déjà décrit | Réserver sur WhatsApp |
| `viking.html` | Husqvarna Viking Emerald 118, tarif sur demande | Demander le tarif sur WhatsApp |
| `broderie-facon.html` | Broderie à façon | Demander un devis sur WhatsApp |
| `apropos.html` | Le texte « À propos » actuel | Revenir aux rayons |

Le menu est le même sur toutes les pages : Accueil, Couture, Broderie, Patronage, Formation, Maison, À propos, Contact. Contact ramène à `index.html#contact`. La page en cours porte `aria-current="page"`. Un lien d’évitement « Aller au contenu » est le premier élément focusable.

L’en-tête et le pied sont recopiés dans chaque fichier. Les styles vivent dans `css/site.css`. Les couleurs, la typographie et les espacements déjà utilisés ne changent pas.

## Accueil

L’accroche actuelle reste. Le bouton principal amène aux cinq cartes. Le bouton WhatsApp « un conseil » reste secondaire.

Chaque carte de rayon a une photo, un nom, une phrase, et un lien « Voir le rayon » d’au moins 44 pixels de haut. Couture, Broderie, Patronage, Formation, Maison. Pas de liste d’articles, pas de prix, pas d’appel Shopify.

Le contact court garde les trois coordonnées (WhatsApp, e-mail, La Trinité) et le formulaire qui ouvre WhatsApp. Le catalogue n’est plus sur cette page.

## Page de rayon

Un titre, une phrase, puis les articles dans l’ordre déjà présent sur le site. Une carte montre la photo, le nom, le prix, et le texte « En stock » ou « Épuisé ». Le texte porte l’information : la couleur ne suffit pas. Toute la carte est un lien vers `produit.html?handle={handle}`.

`couture.html` ajoute, dans les machines, un lien vers `viking.html`. `broderie.html` commence par un lien vers `broderie-facon.html`, puis les fournitures. Ces deux liens ne sont pas des fiches à prix fixe.

Si Shopify ne répond pas, la carte garde le nom, la photo et le prix écrits dans le HTML, et le lien vers la fiche reste. Si la réponse réussit mais qu’un handle manque, cette carte reste sur son HTML.

## Fiche produit

`produit.html` lit `handle` dans la query string. Le handle doit matcher `^[a-z0-9]+(?:-[a-z0-9]+)*$`. Sinon, ou s’il est absent, la page affiche « Cet article est introuvable. » et un lien vers l’accueil. Aucun appel Shopify dans ce cas.

Handle valide :

1. La page montre des cadres vides à la forme de la fiche, avec `aria-busy="true"`.
2. Un appel Storefront charge ce seul produit : titre, description, image `https`, prix du premier variant `availableForSale`, disponibilité.
3. La fiche affiche un lien « Retour au rayon », la photo, le titre, la description en texte brut, le prix, « En stock » ou « Épuisé ».
4. En stock : un seul bouton **Commander**. Épuisé : pas de bouton.
5. Le lien « Retour au rayon » vient de `rayon` dans l’adresse : `produit.html?handle={handle}&rayon={rayon}`. Les cartes des rayons écrivent cette adresse. `rayon` vaut `couture`, `broderie`, `patronage` ou `maison`. S’il manque ou n’est pas l’une de ces quatre valeurs, le retour va à l’accueil.

**Commander** crée un panier d’une pièce et ouvre le paiement Shopify, avec les mêmes règles que le spec du 1er décembre : trois essais, bouton **Connexion…** non recliquable, `checkoutUrl` limitée au domaine de la boutique, au domaine public ou à `checkout.shopify.com`, puis la fiche produit Shopify si les trois essais échouent.

Après trois échecs de lecture, les cadres disparaissent, un message dit « Le prix ne s’affiche pas pour le moment. », et un lien ouvre `https://{publicDomain}/products/{handle}`.

## Pages WhatsApp et à propos

`formation.html`, `viking.html` et `broderie-facon.html` reprennent le texte déjà écrit pour ces sujets. Un seul bouton ouvre WhatsApp avec le message déjà utilisé. Elles n’appellent pas Shopify.

`apropos.html` reprend le texte et les trois chiffres actuels. Son lien principal revient à l’accueil.

## Shopify

Le code de `js/shopify-catalog.js` et `js/shopify-config.js` sert aux rayons et à la fiche. L’accueil, les trois pages WhatsApp et l’à-propos ne le chargent pas.

Tant que `myshopifyDomain`, `publicDomain` ou `storefrontToken` est vide, les pages montrent le HTML de repli et les liens restent utilisables. Aucun domaine ni aucun token n’est inventé.

Les 38 articles à prix fixe du spec du 1er décembre gardent le même `handle` prévu dans le plan de ce jour-là. L’ordre sur chaque rayon est l’ordre actuel du site.

## Accessibilité et écrans

- Cible tactile d’au moins 44×44 pixels pour les liens et le bouton.
- Focus visible déjà défini par `:focus-visible`.
- `prefers-reduced-motion` : pas d’animation de carte.
- Les pages se lisent en une colonne sur un écran étroit et en grille à partir de la largeur déjà utilisée par le site.
- Le bouton **Commander** porte `aria-busy="true"` pendant **Connexion…**.

## Tests

Les fonctions pures nouvelles sont dans `js/shopify-catalog.test.js` :

- lire `handle` et `rayon` depuis une query string ;
- refuser un handle invalide ou absent ;
- refuser un rayon hors des quatre valeurs ;
- construire l’adresse de fiche `produit.html?handle=elna-experience-530&rayon=couture`.

Vérification manuelle : accueil vers un rayon, carte vers la fiche, **Commander** vers le paiement quand le token est en place, Épuisé sans bouton, handle invalide, clavier seul sur ce parcours, largeurs 375 px et 1440 px.

## Hors périmètre

- Panier de plusieurs articles.
- Paiement Shopify pour la formation, la Viking ou la broderie à façon.
- Un fichier HTML par produit.
- Changer l’identité visuelle (couleurs, polices, logo).
