const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const indexPath = path.join(root, "index.html");
let html = fs.readFileSync(indexPath, "utf8");

const styleStart = html.indexOf("<style>");
const styleEnd = html.indexOf("</style>");
if (styleStart < 0 || styleEnd < 0) throw new Error("style introuvable");

const extraCss = `
.btn,.card .more,.pcard{min-height:44px}
.pcard{display:flex;flex-direction:column;background:#fff;border-radius:18px;overflow:hidden;color:inherit}
.pcard img{width:100%;aspect-ratio:1;object-fit:contain;background:#fff}
.pcard .t{padding:.85rem .95rem 1.1rem;display:flex;flex-direction:column;gap:.35rem;flex:1}
.pcard b{color:var(--teal);font-size:.92rem;line-height:1.35;font-weight:600}
.pcard .pr{font-family:'Playfair Display',serif;font-size:1.35rem;color:var(--teal);margin-top:auto}
.stock{font-size:.85rem;font-weight:700}
.pcard .stock{color:var(--teal)}
.fiche{display:grid;grid-template-columns:minmax(240px,.85fr) 1.15fr;gap:2rem;align-items:start;padding:1rem 0 3rem}
.fiche img{width:100%;border-radius:18px;background:#fff}
.fiche[aria-busy="true"] img,.fiche[aria-busy="true"] h1,.fiche[aria-busy="true"] .lead,.fiche[aria-busy="true"] .tarif{background:linear-gradient(90deg,#efe6d8,#f7f1e8,#efe6d8);color:transparent;border-radius:12px;min-height:1.4rem}
.fiche[aria-busy="true"] img{min-height:280px}
#fiche-img:not([src]),#fiche-img[src=""]{object-fit:cover}
.page-top{padding-top:2.5rem}
@media (max-width:760px){
  .fiche{grid-template-columns:1fr}
}
`;

fs.mkdirSync(path.join(root, "css"), { recursive: true });
fs.writeFileSync(path.join(root, "css", "site.css"), html.slice(styleStart + "<style>".length, styleEnd).trim() + "\n" + extraCss, "utf8");
html = html.slice(0, styleStart) + '<link rel="stylesheet" href="css/site.css">\n' + html.slice(styleEnd + "</style>".length);

const cutStart = html.indexOf('<section class="alt dept" id="couture">');
const cutEnd = html.indexOf('<div class="banner">');
if (cutStart < 0 || cutEnd < 0 || cutEnd < cutStart) throw new Error("découpe accueil impossible");
html = html.slice(0, cutStart) + html.slice(cutEnd);

html = html
  .replace('href="#accueil">Aller au contenu', 'href="#contenu">Aller au contenu')
  .replace('id="accueil"', 'id="contenu"')
  .replace('href="#accueil" class="logo"', 'href="index.html" class="logo"')
  .replaceAll('href="#couture"', 'href="couture.html"')
  .replaceAll('href="#broderie"', 'href="broderie.html"')
  .replaceAll('href="#patronage"', 'href="patronage.html"')
  .replaceAll('href="#formation"', 'href="formation.html"')
  .replaceAll('href="#maison"', 'href="maison.html"')
  .replaceAll('href="#apropos"', 'href="apropos.html"')
  .replaceAll('href="#contact"', 'href="index.html#contact"');

html = html.replace(
  '<nav class="menu" id="menu">\n      <a href="couture.html">Couture</a>',
  '<nav class="menu" id="menu">\n      <a href="index.html" aria-current="page">Accueil</a>\n      <a href="couture.html">Couture</a>'
);

const scriptStart = html.indexOf("<script>\n(function(){");
const scriptEnd = html.indexOf("</script>", scriptStart);
if (scriptStart < 0) throw new Error("script introuvable");
html = html.slice(0, scriptStart) + '<script src="js/site.js"></script>' + html.slice(scriptEnd + "</script>".length);

fs.writeFileSync(indexPath, html, "utf8");

function sliceBetween(source, startMark, endMark) {
  const start = source.indexOf(startMark);
  const end = source.indexOf(endMark, start);
  if (start < 0 || end < 0) throw new Error("bloc manquant: " + startMark);
  return source.slice(start, end + endMark.length);
}

const header = sliceBetween(html, "<header>", "</header>");
const footer = sliceBetween(html, "<footer>", "</footer>");
const floatStart = html.indexOf('<a class="wa-float"');
const floatEnd = html.indexOf("</a>", floatStart);
const floatLink = html.slice(floatStart, floatEnd + 4);
const icon = sliceBetween(html, '<link rel="icon"', ">");
const fonts = html.slice(html.indexOf('<link rel="preconnect"'), html.indexOf('<link rel="stylesheet" href="css/site.css">'));

function headerFor(file) {
  return header
    .replace(' aria-current="page"', "")
    .replace('<a href="' + file + '">', '<a href="' + file + '" aria-current="page">');
}

function euro(price) {
  return price.replace(" €", "&nbsp;€");
}

function card(item) {
  const stock = item.out ? "Épuisé" : "En stock";
  return `<a class="pcard" data-handle="${item.handle}" data-rayon="${item.rayon}" href="produit.html?handle=${item.handle}&amp;rayon=${item.rayon}"><img src="${item.src}" alt="${item.alt}" loading="lazy"><span class="t"><b>${item.name}</b><span class="pr">${euro(item.price)}</span><span class="stock">${stock}</span></span></a>`;
}

function block(id, title, cat, items) {
  return `<div class="shop-block shelf" id="${id}"><h3>${title}</h3>${cat ? `<p class="cat">${cat}</p>` : ""}<div class="pg">${items.map(card).join("")}</div></div>`;
}

function page(file, title, description, body, shop) {
  const shopScripts = shop === "rayon"
    ? '<script src="js/shopify-config.js"></script>\n<script src="js/shopify-catalog.js"></script>\n<script>DanelyzShopify.loadRayon(document, DanelyzShopifyConfig, fetch);</script>\n'
    : shop === "fiche"
      ? '<script src="js/shopify-config.js"></script>\n<script src="js/shopify-catalog.js"></script>\n<script>DanelyzShopify.loadFiche(document, location, DanelyzShopifyConfig, fetch);</script>\n'
      : "";
  const doc = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="theme-color" content="#24537A">
${icon}
${fonts}<link rel="stylesheet" href="css/site.css">
</head>
<body>
<a class="skip" href="#contenu">Aller au contenu</a>
${headerFor(file)}
<main id="contenu">
${body}
</main>
${footer}
${floatLink}
<noscript><style>.reveal{opacity:1;transform:none}</style><p class="wrap">Activez JavaScript pour le menu et les prix en direct.</p></noscript>
<script src="js/site.js"></script>
${shopScripts}</body>
</html>
`;
  fs.writeFileSync(path.join(root, file), doc, "utf8");
}

const couture = {
  machines: [
    { handle: "elna-experience-530", rayon: "couture", name: "Elna eXperience 530", price: "895 €", src: "images/boutique/elna-exp-530.png", alt: "Machine à coudre Elna eXperience 530, blanche, écran digital." },
    { handle: "pfaff-admire-1000", rayon: "couture", name: "Pfaff Admire 1000", price: "495 €", src: "images/pfaff-admire-1000.jpg", alt: "Surjeteuse Pfaff Admire 1000, blanche et bleu nuit, vue de trois quarts." }
  ],
  coupe: [
    { handle: "couteau-rotatif-gris-45-mm", rayon: "couture", name: "Couteau rotatif gris, 45&nbsp;mm", price: "32 €", src: "images/couteaurotatifgris.webp", alt: "Couteau rotatif gris 45 mm Bohin" },
    { handle: "ciseaux-cranteurs-gauchers", rayon: "couture", name: "Ciseaux cranteurs, gauchers", price: "32 €", src: "images/ciseauxcranteurs.webp", alt: "Ciseaux cranteurs à poignées rouges" },
    { handle: "couteau-rotatif-jaune-45-mm", rayon: "couture", name: "Couteau rotatif jaune, 45&nbsp;mm", price: "24,90 €", src: "images/couteaurotatif_20ffe22b-2855-4260-b3ca-0cd978519831.webp", alt: "Couteau rotatif jaune Prym 45 mm" },
    { handle: "ciseaux-de-coupe-18-cm", rayon: "couture", name: "Ciseaux de coupe 18&nbsp;cm", price: "15,90 €", src: "images/ciseauxcoupe18cm.webp", alt: "Ciseaux de coupe 18 cm" }
  ],
  epingles: [
    { handle: "boite-epingles-aimantee-rose", rayon: "couture", name: "Boîte à épingles aimantée, rose", price: "14,90 €", src: "images/boite_a_epingles_aimantee_rose_20e5de3e-4ba9-46d7-ba1d-5ed902e92567.webp", alt: "Boîte à épingles aimantée rose" },
    { handle: "boite-epingles-aimantee", rayon: "couture", name: "Boîte à épingles aimantée", price: "14,90 €", src: "images/boiteaepinglesaimanteebleue.webp", alt: "Boîte à épingles aimantée bleue" },
    { handle: "epingles-laiton-105", rayon: "couture", name: "Épingles laiton n°105", price: "8 €", src: "images/epingleslaiton.webp", alt: "Boîte d'épingles en laiton" },
    { handle: "epingles-tete-de-verre", rayon: "couture", name: "Épingles tête de verre", price: "6,90 €", src: "images/epinglestetedeverre.webp", alt: "Épingles à tête de verre" },
    { handle: "epingles-acier-trempe-6", rayon: "couture", name: "Épingles acier trempé n°6", price: "5,70 €", src: "images/epinglesaciertrempe.webp", alt: "Épingles en acier trempé" }
  ],
  mercerie: [
    { handle: "trousse-couture-singer", rayon: "couture", name: "Trousse de couture Singer", price: "38,90 €", src: "images/1.webp", alt: "Trousse de couture Singer ouverte" },
    { handle: "bobineur-canettes-pfaff", rayon: "couture", name: "Bobineur pour canettes Pfaff", price: "35,70 €", src: "images/bobineur_pour_canettes_PFAFF.webp", alt: "Bobineur de canettes Pfaff" },
    { handle: "papier-carbone-burda", rayon: "couture", name: "Papier carbone Burda", price: "14,90 €", src: "images/28.webp", alt: "Papier carbone Burda pour patrons" },
    { handle: "aiguilles-coudre-longues-9", rayon: "couture", name: "Aiguilles à coudre longues n°9", price: "4,05 €", src: "images/aiguilles_a_coudre_longues_n_9.webp", alt: "Aiguilles à coudre longues n°9" },
    { handle: "cordon-elastique-gris", rayon: "couture", name: "Cordon élastique 2,5&nbsp;mm, gris", price: "2,50 €", src: "images/corde-elastique-25-mm-gris_a3747794-9a7e-47e2-9c4b-7c0efe793e13.webp", alt: "Cordon élastique gris 2,5 mm" }
  ],
  mannequins: [
    { handle: "mannequin-taille-s", rayon: "couture", name: "Mannequin taille S", price: "250 €", src: "images/Mannequin_couture_M_1.webp", alt: "Mannequin de couture réglable, taille S", out: true },
    { handle: "mannequin-taille-m", rayon: "couture", name: "Mannequin taille M", price: "250 €", src: "images/Mannequin_couture_M_1.webp", alt: "Mannequin de couture réglable, taille M", out: true }
  ]
};

const broderie = {
  fils: [
    { handle: "coffret-fils-18", rayon: "broderie", name: "Coffret de fils, 18 bobines", price: "52 €", src: "images/boutique/coffret-fil-18.png", alt: "Coffret de 18 bobines de fil à broder" },
    { handle: "fil-canette-bobbinfil", rayon: "broderie", name: "Fil de canette Bobbinfil, 10&nbsp;000&nbsp;m", price: "25,90 €", src: "images/boutique/bobbinfil.png", alt: "Fil de canette Bobbinfil" },
    { handle: "coffret-fils-8", rayon: "broderie", name: "Coffret de fils, 8 bobines", price: "18 €", src: "images/boutique/coffret-fil-8.png", alt: "Coffret de 8 bobines de fil à broder" },
    { handle: "fil-broder-5000", rayon: "broderie", name: "Fil à broder, 5&nbsp;000&nbsp;m", price: "12 €", src: "images/boutique/fil-broder-5000.png", alt: "Fil à broder 5000 mètres" },
    { handle: "fil-broder-1000", rayon: "broderie", name: "Fil à broder, 1&nbsp;000&nbsp;m", price: "8 €", src: "images/boutique/fil-broder-1000.png", alt: "Fil à broder 1000 mètres" },
    { handle: "fil-isacor-1000", rayon: "broderie", name: "Fil Isacor, 1&nbsp;000&nbsp;m", price: "5,40 €", src: "images/boutique/isacor-1000.png", alt: "Fil Isacor 1000 mètres" }
  ],
  aiguilles: [
    { handle: "aiguilles-machine-70", rayon: "broderie", name: "5 aiguilles machine n°70", price: "6 €", src: "images/boutique/aiguilles-70.png", alt: "Aiguilles machine n°70" },
    { handle: "aiguilles-machine-80", rayon: "broderie", name: "5 aiguilles machine n°80", price: "6 €", src: "images/Lot_10_aiguilles_n_80.webp", alt: "Aiguilles Schmetz n°80" },
    { handle: "aiguilles-madeira-75", rayon: "broderie", name: "5 aiguilles Madeira n°75", price: "5,70 €", src: "images/AIGUILLESABRODERMADEIRAN_75_5.webp", alt: "Aiguilles à broder Madeira n°75" }
  ],
  ciseaux: [
    { handle: "ciseaux-broder-applique", rayon: "broderie", name: "Ciseaux à broder appliqué", price: "28 €", src: "images/boutique/ciseaux-applique.png", alt: "Ciseaux à broder appliqué" },
    { handle: "ciseaux-broderie-incurves", rayon: "broderie", name: "Ciseaux de broderie incurvés", price: "15,60 €", src: "images/boutique/ciseaux-incurves.png", alt: "Ciseaux de broderie incurvés" },
    { handle: "ciseaux-broderie-petit", rayon: "broderie", name: "Ciseaux de broderie, petit format", price: "12 €", src: "images/boutique/ciseaux-broderie.png", alt: "Petits ciseaux de broderie" }
  ],
  stabilisateurs: [
    { handle: "non-tisse", rayon: "broderie", name: "Non-tissé", price: "18 €", src: "images/boutique/non-tisse.png", alt: "Non-tissé pour la broderie" },
    { handle: "stabilisateur-avalon-fin", rayon: "broderie", name: "Stabilisateur Avalon Fin", price: "18 €", src: "images/boutique/avalon-fin.png", alt: "Stabilisateur Avalon Fin" },
    { handle: "stabilisateur-avalon-strong", rayon: "broderie", name: "Stabilisateur Avalon Strong", price: "18 €", src: "images/boutique/avalon-strong.jpg", alt: "Stabilisateur Avalon Strong" }
  ],
  motifs: [
    { handle: "motifs-broder-12", rayon: "broderie", name: "12 motifs à broder, 20&nbsp;cm", price: "8 €", src: "images/boutique/motifs-broder.png", alt: "Planche de motifs à broder" }
  ]
};

page("couture.html", "Couture · Danélyz", "Machines à coudre, surjeteuse, coupe, épingles, mercerie et mannequins, à La Trinité.", `
<section class="alt dept page-top">
  <div class="wrap">
    <header class="dept-head">
      <span class="kicker">01 — Couture</span>
      <h1>Machines, surjeteuse, puis le petit matériel</h1>
      <p class="lead">La machine à coudre assemble. La surjeteuse finit les bords et le jersey. Chaque outil est ensuite rangé selon le geste.</p>
    </header>
    <nav class="cats" aria-label="Catégories du rayon couture">
      <a href="#machines">Machines</a>
      <a href="#coupe">Coupe</a>
      <a href="#epingles">Épingles</a>
      <a href="#mercerie">Mercerie</a>
      <a href="#mannequins">Mannequins</a>
    </nav>
    <p class="ship">Livraison offerte dès 70&nbsp;€.</p>
    <p><a class="btn btn-ghost" href="viking.html">Husqvarna Viking Emerald 118, tarif sur demande</a></p>
    <div class="shop-block shelf" id="machines">
      <h2>Machines</h2>
      <div class="pg">${couture.machines.map(card).join("")}</div>
    </div>
    ${block("coupe", "Coupe", "Ciseaux et couteaux rotatifs, pour le tissu et non pour le papier.", couture.coupe)}
    ${block("epingles", "Épingles", "Pour maintenir le tissu avant de piquer. Les boîtes aimantées se posent à côté de la machine.", couture.epingles)}
    ${block("mercerie", "Mercerie", "Le petit matériel qui suit la machine.", couture.mercerie)}
    ${block("mannequins", "Mannequins", "Les deux tailles sont indiquées épuisées tant que le stock ne revient pas.", couture.mannequins)}
  </div>
</section>
`, "rayon");

page("broderie.html", "Broderie · Danélyz", "Broderie à façon, fils, aiguilles, ciseaux, stabilisateurs et motifs.", `
<section class="dept page-top">
  <div class="wrap">
    <header class="dept-head">
      <span class="kicker">02 — Broderie</span>
      <h1>Le service, puis les fournitures</h1>
      <p class="lead">On brode pour vous un prénom, un motif ou un logo. Plus bas, le matériel pour broder vous-même.</p>
    </header>
    <p><a class="btn btn-gold" href="broderie-facon.html">Broderie à façon, sur devis</a></p>
    <nav class="cats" aria-label="Catégories du rayon broderie">
      <a href="#fils">Fils</a>
      <a href="#aiguilles">Aiguilles</a>
      <a href="#ciseaux">Ciseaux</a>
      <a href="#stabilisateurs">Stabilisateurs</a>
      <a href="#motifs">Motifs</a>
    </nav>
    ${block("fils", "Fils", "Bobines à broder, fil de canette et coffrets pour démarrer une palette.", broderie.fils)}
    ${block("aiguilles", "Aiguilles", "Aiguilles de machine pour la broderie. Le numéro se choisit selon le tissu.", broderie.aiguilles)}
    ${block("ciseaux", "Ciseaux", "Petits, incurvés ou à appliqué : ils coupent le fil, pas le tissu d'un vêtement.", broderie.ciseaux)}
    ${block("stabilisateurs", "Stabilisateurs", "Ils tiennent le tissu pendant les points, puis partent au lavage ou se déchirent.", broderie.stabilisateurs)}
    ${block("motifs", "Motifs", "", broderie.motifs)}
  </div>
</section>
`, "rayon");

page("patronage.html", "Patronage · Danélyz", "Le Kit Coupe d'Or, pour tracer ses modèles.", `
<section class="alt page-top">
  <div class="wrap">
    <header class="dept-head">
      <span class="kicker">03 — Patronage</span>
      <h1>Le Kit Coupe d'Or</h1>
      <p class="lead">Une méthode rapide de patronage pour créer ses propres modèles, sans passer par des cours longs et fastidieux.</p>
    </header>
    <div class="pg cols3">${card({ handle: "kit-coupe-dor", rayon: "patronage", name: "Kit Coupe d'Or", price: "190 €", src: "images/boutique/kit-produit.jpg", alt: "Kit Coupe d'Or : livret de 280 patrons, mètre, CD et planches." })}</div>
  </div>
</section>
`, "rayon");

page("maison.html", "Maison · Danélyz", "Presse à repasser, turbine à glaces et extracteur de jus.", `
<section class="page-top">
  <div class="wrap">
    <header class="dept-head center">
      <span class="kicker">05 — Maison</span>
      <h1>Pour la maison</h1>
      <p class="lead">La presse à repasser, la turbine à glaces et l'extracteur de jus. L'emballage cadeau s'ajoute à la commande, à 1&nbsp;€.</p>
    </header>
    <div class="pg cols3">${[
      { handle: "presse-domena-sp8000", rayon: "maison", name: "Presse à repasser Domena SP8000", price: "995 €", src: "images/Presse_a_repasser_vapeur_Domena_SP8000.webp", alt: "Presse à repasser vapeur Domena SP8000" },
      { handle: "turbine-glaces-domo", rayon: "maison", name: "Turbine à glaces Domo", price: "495 €", src: "images/sorbetiere1.webp", alt: "Turbine à glaces Domo" },
      { handle: "extracteur-jus-domo", rayon: "maison", name: "Extracteur de jus Domo", price: "295 €", src: "images/extracteur_de_jus_DOMO_1.webp", alt: "Extracteur de jus Domo" }
    ].map(card).join("")}</div>
  </div>
</section>
`, "rayon");

page("produit.html", "Article · Danélyz", "Fiche d'un article Danélyz.", `
<section class="page-top">
  <div class="wrap">
    <p><a id="back" class="btn btn-ghost" href="index.html">Retour</a></p>
    <p id="missing" hidden>Cet article est introuvable. <a href="index.html">Retour à l'accueil</a></p>
    <article id="fiche" class="fiche" aria-busy="true">
      <img id="fiche-img" alt="">
      <div>
        <h1 id="fiche-title"></h1>
        <p id="fiche-text" class="lead"></p>
        <p class="tarif" id="fiche-price"></p>
        <p class="stock" id="fiche-stock"></p>
        <p id="price-fail" hidden>Le prix ne s'affiche pas pour le moment. <a id="shop-link" class="more" hidden>Voir l'article sur la boutique</a></p>
        <a id="buy" class="btn btn-teal" data-buy href="index.html#contact" hidden>Commander</a>
      </div>
    </article>
  </div>
</section>
`, "fiche");

page("viking.html", "Husqvarna Viking Emerald 118 · Danélyz", "Machine à coudre Husqvarna Viking Emerald 118, tarif sur demande.", `
<section class="alt dept page-top">
  <div class="wrap">
    <article class="product">
      <div class="shot">
        <img src="images/viking-emerald-118.jpg" width="938" height="707" alt="Machine à coudre Husqvarna Viking Emerald 118, blanche, avec sélecteur de points turquoise.">
      </div>
      <div class="body">
        <span class="kind">Machine à coudre</span>
        <h1>Husqvarna Viking Emerald 118</h1>
        <p>Une mécanique claire pour apprendre, retoucher et mener un projet jusqu'au bout. Les réglages se lisent sur la machine, sans menu à déchiffrer.</p>
        <ul class="specs">
          <li>18 points, utilitaires, décoratifs et extensibles</li>
          <li>Boutonnière en une étape</li>
          <li>Enfile-aiguille intégré</li>
          <li>Tableau de référence : pied, longueur, largeur, tension</li>
          <li>Couvercle rigide pour le rangement</li>
        </ul>
        <div class="buyline">
          <p class="tarif">Tarif sur demande</p>
          <p class="eco">Confirmé avec la prise en main.</p>
          <a class="btn btn-teal" data-wa="Bonjour, la Husqvarna Viking Emerald 118 m'intéresse. Pouvez-vous me dire si elle convient à mon projet, et à quel tarif ?" href="index.html#contact">Demander le tarif</a>
        </div>
      </div>
    </article>
    <p><a class="more" href="couture.html">Retour à la couture</a></p>
  </div>
</section>
`);

page("broderie-facon.html", "Broderie à façon · Danélyz", "Broderie personnalisée pour particuliers et professionnels, sur devis.", `
<section class="dept page-top">
  <div class="wrap">
    <div class="split">
      <div class="frame"><img src="images/broderie-cerceau.webp" width="800" height="800" alt="Cerceau à broder, fils de couleur et petits ciseaux posés sur du lin."></div>
      <div>
        <span class="kicker">Broderie</span>
        <h1>Broderie à façon</h1>
        <p class="lead">Une idée, un prénom, un logo : le motif est préparé avant les points, à l'unité comme en série.</p>
        <div class="duo">
          <div><h2>Pour les particuliers</h2><ul><li>Prénoms et marquages</li><li>Draps de bain et serviettes à motif</li><li>Cadeaux de naissance et de fêtes</li></ul></div>
          <div><h2>Pour les professionnels</h2><ul><li>Logos sur tenues de travail</li><li>Associations, commerces, entreprises</li><li>Prix dégressifs selon la quantité</li></ul></div>
        </div>
        <a class="btn btn-gold" data-wa="Bonjour, j'aimerais un devis pour une broderie. Voici mon projet :" href="index.html#contact">Demander un devis</a>
        <p><a class="more" href="broderie.html">Retour à la broderie</a></p>
      </div>
    </div>
  </div>
</section>
`);

page("formation.html", "Formation · Danélyz", "Six séances en visio pour maîtriser sa machine à coudre, 197 € ou 147 € pour les clients Danélyz.", `
<section class="formation page-top">
  <div class="wrap">
    <div>
      <span class="kicker">04 — Formation</span>
      <h1>Bien démarrer avec sa machine à coudre</h1>
      <p class="lead">Six séances en direct, en petit groupe, pour maîtriser sa machine en trois semaines. Chaque participant filme sa machine : les corrections se font en direct, sur son propre matériel.</p>
    </div>
    <div class="f-grid">
      <div class="steps">
        <div class="step"><span class="n">01</span><b>Connaître et préparer sa machine</b><p>Les éléments, la sécurité, la canette, l'enfilage, le choix de l'aiguille et du fil.</p></div>
        <div class="step"><span class="n">02</span><b>Les premiers gestes</b><p>Coudre droit, tourner un angle, garder une marge régulière, finir une couture.</p></div>
        <div class="step"><span class="n">03</span><b>Les points et les réglages</b><p>Point droit, zigzag, boutonnière, tension du fil et pannes fréquentes.</p></div>
        <div class="step"><span class="n">04</span><b>Les ourlets</b><p>Pantalon, jean, tee-shirt : ourlet simple, double, invisible, sur jersey.</p></div>
        <div class="step"><span class="n">05</span><b>Les retouches courantes</b><p>Réparer une couture, raccourcir, reprendre une taille, remplacer un élastique.</p></div>
        <div class="step"><span class="n">06</span><b>Entretien et premier projet</b><p>Entretenir sa machine et coudre un tote bag ou une housse de coussin.</p></div>
      </div>
      <aside class="price">
        <span class="tag">6 places par groupe</span>
        <h2>Formation complète</h2>
        <div class="amount">197&nbsp;€ <small>TTC</small></div>
        <p class="alt-price"><b>147&nbsp;€</b> pour les clients Danélyz</p>
        <ul>
          <li>6 séances de 1&nbsp;h&nbsp;30 en visio, sur 3 semaines</li>
          <li>Une fiche PDF par séance</li>
          <li>Les replays pendant 30 jours</li>
          <li>Un groupe WhatsApp pour les questions</li>
        </ul>
        <a class="btn btn-gold" data-wa="Bonjour, je souhaite réserver ma place à la formation « Bien démarrer avec sa machine à coudre »." href="index.html#contact">Réserver ma place</a>
      </aside>
    </div>
  </div>
</section>
`);

page("apropos.html", "À propos · Danélyz", "Danielle Gelie, à La Trinité en Martinique : couture, broderie, patronage et formation.", `
<section class="alt page-top">
  <div class="wrap about">
    <div>
      <span class="kicker">À propos</span>
      <h1>Une experte au service des passionnés</h1>
      <p class="lead">Derrière Danélyz, Danielle Gelie : seize ans de vente commerciale, puis plus de dix ans à son compte dans le matériel de couture et de broderie, à La Trinité, en Martinique.</p>
      <p class="about-quote">L'équipement des passionnées.</p>
      <p class="lead">Le conseil, la formation et la broderie à façon réunis au même endroit : c'est ce qui fait la différence de Danélyz. On part de votre tissu, de votre projet et de votre machine, pas d'un catalogue générique.</p>
      <div class="stats">
        <div><b>20+</b><span>ans dans la vente</span></div>
        <div><b>10+</b><span>ans à son compte</span></div>
        <div><b>5</b><span>rayons</span></div>
      </div>
    </div>
  </div>
</section>
`);

const handles = [];
function collect(list) { list.forEach(function (item) { handles.push(item.handle); }); }
Object.keys(couture).forEach(function (key) { collect(couture[key]); });
Object.keys(broderie).forEach(function (key) { collect(broderie[key]); });
handles.push("kit-coupe-dor", "presse-domena-sp8000", "turbine-glaces-domo", "extracteur-jus-domo");
if (handles.length !== 38) throw new Error("nombre d'articles: " + handles.length);
console.log("pages écrites, " + handles.length + " articles");
