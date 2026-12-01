# Danélyz — fiches Shopify et paiement, commande WhatsApp à part

Date : 2026-12-01

## But

Les articles à prix fixe du site Danélyz affichent le nom, la description, le prix, la photo et la disponibilité lus dans la boutique Shopify déjà en place. Le bouton **Commander** envoie le client sur la page de paiement Shopify de cet article, en quantité 1.

La formation, la broderie à façon et la machine au tarif sur demande restent rédigées dans la page. Leur bouton continue d’ouvrir WhatsApp, comme le formulaire de contact et le bouton flottant.

## Hors périmètre

- Panier de plusieurs articles.
- Remplacer WhatsApp pour la formation, les devis et le tarif sur demande.
- Laisser les collections Shopify décider de l’ordre des rayons. Chaque article garde son emplacement actuel.
- Afficher le nombre d’unités restantes. La page distingue seulement « disponible » et « épuisé ».
- Clé Admin Shopify, compte client, et paiement en dehors de Shopify.

## Décisions

- Lecture par l’API Storefront GraphQL, token public dans le JavaScript du site. Aucune clé privée.
- Un emplacement = un attribut `data-handle` égal au handle du produit Shopify.
- Prix et paiement = le premier variant encore en vente. Le prix affiché est celui de ce variant.
- Description en texte brut (`product.description`), insérée avec `textContent`. Le HTML Shopify n’est pas injecté.
- Trois essais en cas d’échec (réseau, HTTP ou réponse inutilisable), espacés d’une seconde, puis repli.
- Sans JavaScript, **Commander** est un lien vers `https://{publicDomain}/products/{handle}`.
- L’appel Storefront part en `POST` vers `https://{myshopifyDomain}/api/2026-10/graphql.json`, avec l’en-tête `X-Shopify-Storefront-Access-Token`.

## Fichiers

- `js/shopify-config.js` — `myshopifyDomain` (hôte `*.myshopify.com`, sans schéma), `publicDomain` (hôte des liens clients ; identique au précédent si la boutique n’a pas de domaine à elle), `storefrontToken`, et `apiVersion` fixé à `2026-10`.
- `js/shopify-catalog.js` — fonctions pures et mise à jour du DOM. Export CommonJS pour les tests, et global `DanelyzShopify` pour la page.
- `js/shopify-catalog.test.js` — tests `node --test`.
- `index.html` — `data-handle` sur les articles à prix fixe, script classique en fin de page. Les scripts WhatsApp existants restent pour le reste.

Le token Storefront est public par conception. La clé Admin ne figure dans aucun fichier.

## Articles reliés

Tous les articles à prix fixe déjà sur la page reçoivent un `data-handle`, y compris le Kit Coupe d’Or, les mannequins et l’électroménager.

Restent hors Shopify :

- Husqvarna Viking Emerald 118 (tarif sur demande)
- Broderie à façon
- Formation (197 € / 147 €)
- Formulaire de contact et bouton WhatsApp flottant

Les phrases éditoriales (livraison dès 70 €, emballage cadeau à 1 €) ne sont pas des fiches.

Au moment du code, chaque `data-handle` est recopié depuis la boutique. Un handle qui ne correspond pas à un produit publié laisse la fiche HTML telle quelle et pointe **Commander** vers l’URL produit du domaine configuré.

## Flux

1. La page s’affiche avec le contenu HTML déjà écrit.
2. Le script collecte les `data-handle` valides : uniquement `[a-z0-9]+(?:-[a-z0-9]+)*`.
3. Une requête Storefront demande, pour ces handles : titre, description, image mise en avant (`url`, `altText`), variants (`id`, `availableForSale`, `price.amount`, `price.currencyCode`).
4. Pour chaque produit trouvé, dans son emplacement :
   - le titre va dans le `h3`, ou à défaut dans le `b` du bloc `.t` ;
   - la description en texte brut remplace le paragraphe descriptif ;
   - si une description Shopify est présente, la liste `ul.specs` de cet emplacement est retirée, pour qu’un seul texte décrive l’article ;
   - si la description est vide, le paragraphe et la liste HTML restent ;
   - la photo (`img`) prend `featuredImage.url` et, comme texte alternatif, `altText` ou le titre ; sans image Shopify, la photo HTML reste ;
   - le variant retenu est le premier `availableForSale` ;
   - son prix est écrit dans `.tarif` s’il existe, sinon dans `.pr`, via `Intl.NumberFormat('fr-FR', { style: 'currency', currency: currencyCode })` ;
   - s’il est disponible, le lien **Commander** reste visible ;
   - s’il ne l’est pas, le lien est retiré et un libellé **Épuisé** est affiché.
5. Au clic sur **Commander**, le script crée un panier Storefront d’une unité de ce variant et ouvre `checkoutUrl` dans le même onglet.
6. Le bouton passe à **Connexion…** et ignore les clics suivants. Si les trois essais échouent, il redevient **Commander** et le navigateur ouvre la fiche produit.

## Réessais et replis

Un échec réseau, un HTTP non réussi ou une réponse GraphQL sans donnée utile compte comme un échec. Trois essais au total, espacés d’une seconde. Pas de quatrième appel.

- Chargement des fiches : après trois échecs, les textes et prix HTML restent. **Commander** pointe vers `https://{publicDomain}/products/{handle}`.
- Clic **Commander** : après trois échecs de création de panier, le navigateur ouvre cette même fiche produit.
- Réponse réussie mais handle absent : pas de nouvel essai. La fiche HTML reste, et **Commander** pointe vers la fiche produit.
- `checkoutUrl` acceptée seulement si elle est `https` et si son hôte est `myshopifyDomain`, `publicDomain` ou `checkout.shopify.com`. Toute autre adresse est refusée, et le repli est la fiche produit.
- Le token n’est pas écrit dans la console ni dans la page visible.

## Paiement et WhatsApp

Le message WhatsApp prérempli des articles à prix fixe est retiré. WhatsApp reste sur le contact, la formation, la broderie à façon et la Viking Emerald 118.

## Tests

`node --test js/shopify-catalog.test.js` couvre les fonctions pures :

- format du prix : `24.9` et `EUR` donnent `24,90 €` ;
- choix du premier variant disponible, et état épuisé quand aucun ne l’est ;
- handle refusé s’il contient autre chose que des minuscules, des chiffres et des tirets ;
- URL de paiement acceptée ou refusée selon l’hôte ;
- le réessai s’arrête au troisième échec et n’appelle pas la fonction une quatrième fois.

Vérification manuelle une fois le domaine et le token en place : une fiche change de prix si on le change dans Shopify, un article à stock zéro affiche **Épuisé**, **Commander** arrive sur le paiement Shopify, et un échec simulé ouvre la fiche produit après trois essais. La formation et le formulaire ouvrent encore WhatsApp.

## Prérequis de mise en œuvre

`shopify-config.js` contient `myshopifyDomain`, `publicDomain` et un token Storefront autorisé à lire les produits publiés et à créer un panier. Ces trois valeurs viennent du propriétaire de la boutique au moment d’écrire le fichier.
