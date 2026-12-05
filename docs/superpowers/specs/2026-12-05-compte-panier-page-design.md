# Compte client et page panier — design

Date : 2026-12-05  
Approche retenue : **A** (compte Shopify + panier actuel en page, sans bandeau).

Ce document complète `2026-12-05-theme-shopify-design.md`. Il retire du hors-périmètre de ce dernier : les comptes clients, les liens « Mon profil » / « Mes commandes », et le remplacement du bandeau par une page panier. Le panier **natif** Shopify et les codes promo restent hors périmètre.

## But

Sur `danelyz.com`, un client peut :

1. se connecter / créer un compte, voir ses commandes, gérer ses coordonnées et adresses (backend Shopify) ;
2. gérer son panier sur une page `/cart` digne d’un site e-commerce, avec une icône panier dans le menu, **sans** le bandeau fixe du bas.

Le paiement reste le checkout Shopify sur `danelyz.com`, comme aujourd’hui.

## Contexte actuel

- Thème « Danélyz local » en ligne ; contenu local servi par Shopify.
- Panier : `js/cart.js` + `localStorage` (`danelyz.cart`) ; UI = bandeau fixe `#cart-bar` ; **Payer** crée un checkout Storefront et redirige.
- `templates/cart.liquid` du thème n’est qu’une page de secours (« Votre panier est en bas de l’écran. »).
- Aucun template `customers/*` Danélyz ; les comptes clients n’étaient pas branchés sur le thème actuel.

## Compte client

### Backend

Shopify Customer Accounts (comptes clients classiques de la boutique) :

- inscription, connexion, mot de passe oublié ;
- profil (nom, e-mail selon ce que Shopify expose) ;
- adresses (créer, modifier, supprimer, adresse par défaut) ;
- liste et détail des commandes.

Aucun serveur Danélyz, aucun stockage de mot de passe hors Shopify. La clé Admin ne sert pas côté site.

### Interface (thème)

Fichiers Liquid du thème (fabriqués ou ajoutés via `tools/build-theme.js` / snippets, style Danélyz : crème, teal, gold, mêmes polices) :

| Fichier | Rôle |
| --- | --- |
| `templates/customers/login.liquid` | Connexion |
| `templates/customers/register.liquid` | Création de compte |
| `templates/customers/account.liquid` | Accueil compte + liens commandes / adresses / déconnexion |
| `templates/customers/order.liquid` | Détail d’une commande |
| `templates/customers/addresses.liquid` | Liste et formulaires d’adresses |
| `templates/customers/activate_account.liquid` | Activation (si Shopify l’utilise) |
| `templates/customers/reset_password.liquid` | Réinitialisation |

Les formulaires utilisent les objets et balises Liquid Shopify (`customer`, `form 'customer_login'`, etc.). Pas de JavaScript custom pour l’auth, sauf le minimum d’accessibilité déjà présent sur le site (focus visible, labels).

### Menu

Dans l’en-tête (desktop et mobile), après **À propos** et avant **Contact** :

- si le visiteur n’est pas connecté : lien **Connexion** → `/account/login` ;
- s’il est connecté : lien **Mon profil** → `/account`.

Le libellé exact est « Connexion » / « Mon profil ». Pas de sous-menu.

Sur les pages HTML locales (hors thème), ces liens pointent aussi vers les adresses Shopify (`/account/login`, `/account`) pour rester cohérents une fois le site servi par le thème ; en ouverture purement locale `file://` ou serveur statique, le compte Shopify ne fonctionne pas (acceptable : le compte n’a de sens que sur la boutique).

## Panier page

### Comportement

- La logique métier de `js/cart.js` est conservée : `danelyz.cart`, `addItem`, `setQuantity`, `payLines` / checkout Storefront, messages d’erreur existants.
- L’UI du **bandeau** (`#cart-bar`, feuille ouverte, sticky bas d’écran) est **supprimée**.
- Nouvelle UI :
  1. **Icône panier** dans le menu (lien vers `/cart` en thème, `panier.html` en local), avec un compteur du nombre de pièces (même règle que le libellé actuel : somme des quantités). Compteur à 0 : l’icône reste visible, le chiffre peut être masqué ou afficher `0` — choix : **masquer le chiffre si 0**, garder l’icône.
  2. **Page panier** pleine largeur du contenu : titre « Votre panier », pour chaque ligne le titre, le prix unitaire formaté, les boutons − / quantité / +, puis en bas le total du panier et **Payer** ; note stockage si `localStorage` indisponible ; alerte paiement si échec. Pas de sous-total par ligne séparé : le total global suffit.
  3. Panier vide : « Votre panier est vide. » + lien vers `/` (ou `index.html` en local) et/ou Couture.

### Après « Ajouter au panier »

- L’article est ajouté comme aujourd’hui.
- Le compteur de l’icône se met à jour.
- **Pas** de redirection forcée vers `/cart`.
- **Pas** de bandeau qui s’ouvre.

### Fichiers

| Zone | Changement |
| --- | --- |
| `js/cart.js` | Remplacer le montage du bandeau par : (a) mise à jour du compteur `#cart-count` / lien `#cart-link` dans le header ; (b) sur la page panier seulement, rendu de `#cart-page` (liste + total + Payer). Garder les fonctions pures et les tests existants autant que possible ; adapter les tests d’UI. |
| `css/site.css` | Styles icône + page panier ; retirer ou neutraliser les règles `#cart-bar` / padding-bottom associés. |
| Pages HTML locales | Ajouter l’icône panier (et Connexion) dans le header partagé ; ajouter `panier.html` miroir de la page panier. |
| `tools/build-theme.js` | Header du thème : icône + Connexion/Mon profil (Liquid `customer`) ; `templates/cart.liquid` = contenu de la page panier (plus le texte de secours) ; templates `customers/*`. |
| `js/shopify-catalog.js` | Inchangé pour l’ajout (toujours via `#buy` + `DanelyzCart`). |

### Adresses

| Local | Thème |
| --- | --- |
| `panier.html` | `/cart` |
| (lien menu panier) | `/cart` |
| `…/account/login` (lien) | `/account/login` |
| `…/account` | `/account` |

## Accessibilité

- Icône panier : `aria-label` du type « Panier, 3 articles » / « Panier vide ».
- Page panier : titres, boutons −/+ avec `aria-label` incluant le nom de l’article (comme aujourd’hui).
- Région polie `#cart-live` conservée pour annoncer le nombre d’articles après un ajout.
- Formulaires compte : labels visibles, pas de placeholder seul.

## Réglages boutique (manuel une fois)

Dans l’admin Shopify, s’assurer que les **comptes clients** sont activés (création de compte autorisée selon le choix du marchand). Hors code ; à vérifier avant mise en ligne des templates compte.

## Tests

Automatisés (`node --test`) :

- panier : add / quantité / total / paiement (existants) ;
- nouveaux : le montage n’écrit plus `#cart-bar` ; le compteur d’icône reflète la somme des quantités ; la page panier affiche les lignes et **Payer** ; panier vide ;
- build-thème : `templates/cart.liquid` ne contient plus « en bas de l’écran » ; présence de `customers/login.liquid` (ou équivalent listé) ; header contient le lien panier et le branchement `customer`.

Manuels (375 px et 1440 px, thème en aperçu puis en ligne) :

1. Menu : Connexion visible déconnecté ; après connexion, Mon profil.
2. Compte : créer un compte test, ajouter une adresse, passer une commande test ou consulter une commande existante, se déconnecter.
3. Fiche en stock → Ajouter au panier → compteur icône = 1 ; pas de bandeau.
4. `/cart` : ligne, +, −, total, Payer → checkout `danelyz.com` (sans payer).
5. Panier vide après avoir retiré les articles.
6. Menu mobile : panier + Connexion/Mon profil accessibles et défilables.

## Hors périmètre

- Panier natif Shopify (`cart` Liquid line_items), codes promo, upsell.
- Comptes clients « New customer accounts » (passwordless Shopify) si distincts des comptes classiques — hors périmètre sauf si l’admin de la boutique les impose déjà ; dans ce cas, les URLs d’auth Shopify hébergées remplacent les templates `login`/`register`, le reste du design (liens menu, page panier) tient.
- Favoris, devis broderie, programme fidélité.
- Backend maison, Auth.js, base de données.
- Namecheap / DNS / changement de domaine principal.
- Refonte visuelle globale hors header, page panier et pages compte.

## Décisions figées

- Approche A.
- Pas de bandeau bas.
- Pas d’ouverture forcée du panier à l’ajout.
- Compteur icône masqué si 0 article.
- Libellés menu : « Connexion » / « Mon profil ».
