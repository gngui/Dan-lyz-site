# Danélyz — le site local devient le thème de la boutique

Date : 2026-12-05

Ce document remplace la ligne « Mettre le site en ligne sur `danelyz.com` » du hors-périmètre de `2026-12-02-panier-bandeau-design.md`. La voie DNS (Namecheap vers GitHub Pages) est abandonnée tant que le compte Namecheap est introuvable. Rien n’est changé chez Namecheap.

La lecture Shopify des fiches et des rayons, le bandeau panier et le paiement restent ceux des specs du 1er et du 2 décembre.

## But

Taper `https://danelyz.com/` affiche le site écrit en local (« Votre passion, notre expertise »), à la place du thème Homelife. Le site est servi par Shopify, comme thème de la boutique `univers-de-danelyz.myshopify.com`. Les produits, les prix, le stock, les commandes et la page de paiement restent ceux de Shopify.

Le dossier local reste la seule copie de travail. Le thème est fabriqué à partir de lui.

## Fabrication

`tools/build-theme.js` lit les dix pages HTML, `css/site.css`, les scripts de `js/` et le dossier `images/`, puis écrit un thème Shopify dans `theme/`. Le script ne prend aucun argument et repart d’un dossier `theme/` vide à chaque lancement.

`theme/` est un produit de fabrication. Il est ajouté à `.gitignore` et n’est jamais modifié à la main.

Le script s’arrête avec un message et n’écrit rien quand :

- une page source contient `{{` ou `{%`, que Shopify lirait comme du Liquid ;
- deux images portent le même nom de fichier dans `images/` et `images/boutique/` ;
- un lien ou une image d’une page pointe vers un fichier local que le script ne connaît pas ;
- l’en-tête ou le pied de page d’une page diffère de celui de `index.html`, hors `aria-current` ;
- un des éléments de `produit.html` que Shopify remplit d’avance a disparu.

## Contenu du thème

| Fichier | Rôle |
| --- | --- |
| `layout/theme.liquid` | L’en-tête, le pied de page, le bouton WhatsApp, les polices, la feuille de style et les scripts, pris sur `index.html`. Contient `{{ content_for_header }}` et `{{ content_for_layout }}`. |
| `snippets/danelyz-head.liquid` | Le titre et la description de chaque page, repris des pages locales. |
| `snippets/danelyz-config.liquid` | Écrit `DanelyzShopifyConfig` dans la page. |
| `templates/index.liquid` | Le `<main>` de `index.html`, avec ses données `LocalBusiness`. |
| `templates/page.liquid` | Choisit le contenu selon l’ancre de la page Shopify. |
| `snippets/page-<nom>.liquid` | Le `<main>` de chacune des huit pages : `couture`, `broderie`, `patronage`, `formation`, `maison`, `apropos`, `broderie-facon`, `viking`. |
| `templates/product.liquid` | Le `<main>` de `produit.html`. |
| `templates/404.liquid` | Article épuisé ou page introuvable. |
| `templates/collection.liquid`, `list-collections.liquid`, `search.liquid`, `cart.liquid`, `blog.liquid`, `article.liquid` | Pages de secours. |
| `snippets/danelyz-price.liquid` | Écrit un prix en centimes sous la forme `895,00 €`. |
| `snippets/danelyz-secours.liquid` | Le texte commun des pages de secours. |
| `config/settings_schema.json`, `config/settings_data.json` | Un seul réglage : le jeton Storefront. |
| `locales/fr.default.json` | Vide. Le dossier existe pour que `shopify theme check` ne se plaigne pas de son absence. |
| `assets/` | `site.css`, `site.js`, `shopify-catalog.js`, `cart.js` et les 53 images, toutes au même niveau. |
| `.theme-check.yml` | Les réglages du contrôle `shopify theme check`. |

Le thème n’a ni section, ni bloc, ni réglage de couleur. Il ne se modifie pas depuis l’éditeur de thème.

Dans le menu, `aria-current="page"` est posé par Shopify sur le lien dont l’adresse est celle de la page affichée.

Trois contrôles de `shopify theme check` sont désactivés, parce que les pages locales sont reprises telles quelles : `ParserBlockingScript` (les scripts restent en fin de page, dans l’ordre), `ImgWidthAndHeight` (des images sans dimensions) et `RemoteAsset` (les polices Google).

## Adresses

| En local | Sur `danelyz.com` |
| --- | --- |
| `index.html` | `/` |
| `index.html#contact` | `/#contact` |
| `couture.html`, `broderie.html`, `patronage.html`, `formation.html`, `maison.html` | `/pages/couture`, `/pages/broderie`, `/pages/patronage`, `/pages/formation`, `/pages/maison` |
| `apropos.html`, `broderie-facon.html`, `viking.html` | `/pages/apropos`, `/pages/broderie-facon`, `/pages/viking` |
| `produit.html?handle=x&rayon=couture` | `/products/x?rayon=couture` |
| `images/boutique/elna-exp-530.png` | l’adresse d’asset que Shopify donne à `elna-exp-530.png` |

Une ancre de rayon est gardée : `couture.html#coupe` devient `/pages/couture#coupe`. Les liens `mailto:`, WhatsApp et `https://` ne sont pas touchés.

## Pages Shopify à créer

La boutique n’a aucune page. Huit pages vides sont créées, avec pour ancre d’adresse exactement : `couture`, `broderie`, `patronage`, `formation`, `maison`, `apropos`, `broderie-facon`, `viking`. Leur titre est le titre d’onglet de la page locale, sans « · Danélyz » : Couture, Broderie, Patronage, Formation, Maison, À propos, Broderie à façon, Husqvarna Viking Emerald 118. Leur contenu reste vide : le texte vient du thème.

`templates/page.liquid` affiche le contenu local quand l’ancre est une des huit. Pour toute autre page Shopify créée plus tard, il affiche son titre et son contenu dans le style du site.

Tant que Homelife est en ligne, ces huit adresses montrent une page vide sous Homelife. Aucun lien n’y mène.

## Fiche produit

`templates/product.liquid` garde les mêmes éléments que `produit.html` (`#fiche`, `#fiche-title`, `#fiche-text`, `#fiche-price`, `#fiche-stock`, `#fiche-img`, `#buy`, `#back`). Shopify y écrit d’avance le titre, la description en texte brut, l’image, le prix et « En stock » ou « Épuisé ». La fiche du thème porte `aria-busy="false"` : ce contenu se voit dès l’arrivée sur la page, sans attendre le script. Le script relit ensuite le produit comme en local et fait apparaître **Ajouter au panier**.

Une adresse `/products/…` qui ne correspond à aucun produit arrive sur `templates/404.liquid`. Sur une page 404, Shopify ne donne pas l’adresse demandée au thème (il annonce `/404`). Le modèle contient donc les deux blocs, et un petit script dans la page choisit lequel montrer. Si l’adresse contient `/products/`, la page montre la fiche avec le badge « Article épuisé », sans titre, sans prix et sans bouton, et le titre d’onglet « Article épuisé · Danélyz ». Sinon elle dit « Cette page est introuvable. » avec un lien vers l’accueil.

## Changements dans `js/shopify-catalog.js`

Le thème et le site local utilisent le même fichier. Sans `config.urls`, tout se comporte comme aujourd’hui.

`config.urls` est facultatif :

```json
{
  "home": "/",
  "fiche": "/products/",
  "rayons": {
    "couture": "/pages/couture",
    "broderie": "/pages/broderie",
    "patronage": "/pages/patronage",
    "maison": "/pages/maison"
  }
}
```

- `ficheUrl(handle, rayon, urls)` renvoie `/products/<handle>` suivi de `?rayon=<rayon>` quand le rayon est connu. Sans `urls`, il renvoie `produit.html?handle=…` comme aujourd’hui.
- `rayonHref(rayon, urls)` renvoie l’adresse du rayon dans `urls.rayons`, ou `urls.home` si le rayon est inconnu. Sans `urls`, `couture.html` ou `index.html` comme aujourd’hui.
- `loadRayon` et `loadFiche` passent `config.urls` à ces deux fonctions.
- `loadFiche` lit l’identifiant dans `?handle=`. S’il est absent, il prend le segment qui suit `/products/` dans le chemin de la page. L’identifiant doit toujours respecter `^[a-z0-9]+(?:-[a-z0-9]+)*$`.

`js/cart.js` et `js/site.js` ne changent pas.

## Configuration et jeton

`snippets/danelyz-config.liquid` écrit :

- `myshopifyDomain` : le domaine permanent de la boutique, donné par Shopify ;
- `publicDomain` : le domaine principal, donné par Shopify ;
- `storefrontToken` : le réglage de thème `storefront_token` ;
- `apiVersion` : `2026-10` ;
- `urls` : l’objet ci-dessus.

`tools/build-theme.js` prend le jeton dans la variable `SHOPIFY_STOREFRONT_TOKEN`, sinon dans `js/shopify-config.js`. Il applique les règles de `tools/write-config.js` : 32 caractères hexadécimaux, jamais un jeton `shpat_`. Sans jeton, le thème est fabriqué avec un réglage vide et le script le dit. Le jeton n’est écrit que dans `theme/config/settings_data.json`, donc hors du dépôt. Il n’est jamais affiché dans le terminal.

Le paiement s’ouvre sur `danelyz.com`, qui est le domaine principal de la boutique et figure déjà dans les hôtes acceptés.

## Pages de secours

Elles existent pour que les adresses déjà connues de Google ne tombent pas sur une erreur.

- `collection.liquid` : le titre de la collection et ses produits en cartes `pcard`, chacune liée à `/products/<handle>`, avec prix et « En stock » ou « Épuisé ». 50 produits par page.
- `list-collections.liquid`, `search.liquid`, `blog.liquid`, `article.liquid` : une phrase, « Retrouvez nos articles dans les rayons. », et les liens vers Couture, Broderie, Patronage et Maison.
- `cart.liquid` : « Votre panier est en bas de l’écran. » et un lien vers l’accueil. Le panier natif de Shopify n’est pas utilisé.

## Envoi et mise en ligne

1. Shopify CLI est lancé avec `npx`, sans rien ajouter au dépôt. La connexion se fait dans le navigateur où l’admin est déjà ouvert.
2. Les huit pages sont créées dans l’admin.
3. `theme/` est envoyé comme thème non publié nommé « Danélyz local ».
4. Le lien d’aperçu est donné. La vérification manuelle ci-dessous est faite sur cet aperçu.
5. Le thème est publié seulement après un oui explicite. Homelife reste dans la boutique, non publié.

Retour arrière : publier de nouveau Homelife depuis l’écran Thèmes. Les huit pages peuvent rester.

## Tests

`tools/build-theme.test.js` vérifie les fonctions pures de la fabrication :

- chaque ligne du tableau « Adresses » ;
- un lien `https://`, `mailto:` ou `#ancre` n’est pas modifié ;
- une image de `images/boutique/` devient un asset sans sous-dossier ;
- deux images de même nom arrêtent la fabrication ;
- une page contenant `{{` arrête la fabrication ;
- un lien vers une page locale inconnue arrête la fabrication ;
- le titre et la description de chaque page se retrouvent dans `danelyz-head.liquid` ;
- un jeton `shpat_` ou de mauvaise longueur est refusé, et aucun jeton n’apparaît dans la sortie du script.

`js/shopify-catalog.test.js` reçoit en plus :

- `ficheUrl` et `rayonHref` avec `urls`, pour un rayon connu et un rayon inconnu ;
- `loadRayon` écrit `/products/<handle>?rayon=couture` sur les cartes quand `urls` est présent ;
- `loadFiche` lit l’identifiant dans `/products/<handle>` et règle **Retour** sur `/pages/couture` ;
- un chemin `/products/` suivi d’un identifiant invalide montre « Article épuisé ».

Les 41 tests actuels passent sans modification. `shopify theme check` ne signale aucune erreur sur `theme/`, avec les trois contrôles désactivés ci-dessus.

Vérification manuelle sur l’aperçu, à 375 px et 1440 px : les dix pages ressemblent aux pages locales ; le menu et le menu mobile mènent aux bonnes adresses ; les prix des rayons se mettent à jour ; une fiche en stock ajoute au bandeau ; **Payer** ouvre la page de paiement sur `danelyz.com`, sans aller jusqu’au paiement ; une fiche épuisée n’a pas de bouton ; `/products/nexiste-pas` montre « Article épuisé » ; `/collections/broderie` montre ses produits.

## Hors périmètre

- Changer un enregistrement chez Namecheap, ou le domaine principal de la boutique.
- Rendre les textes et les images modifiables dans l’éditeur de thème.
- Le panier natif de Shopify et les codes promo. Les comptes clients et la page panier (sans bandeau) sont traités dans `2026-12-05-compte-panier-page-design.md`.
- Réduire le poids des images.
- Supprimer Homelife ou la publication GitHub Pages.
- Créer, modifier ou supprimer des produits et des collections.
