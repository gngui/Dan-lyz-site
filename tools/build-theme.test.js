const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const theme = require("./build-theme");

const ROOT = path.join(__dirname, "..");

const ASSETS = theme.assetNames(["atelier-formation.jpg", "boutique/elna-exp-530.png"]);

test("rewriteUrl suit le tableau des adresses", function () {
  assert.equal(theme.rewriteUrl("index.html", ASSETS), "/");
  assert.equal(theme.rewriteUrl("index.html#contact", ASSETS), "/#contact");
  assert.equal(theme.rewriteUrl("couture.html", ASSETS), "/pages/couture");
  assert.equal(theme.rewriteUrl("broderie.html", ASSETS), "/pages/broderie");
  assert.equal(theme.rewriteUrl("patronage.html", ASSETS), "/pages/patronage");
  assert.equal(theme.rewriteUrl("formation.html", ASSETS), "/pages/formation");
  assert.equal(theme.rewriteUrl("maison.html", ASSETS), "/pages/maison");
  assert.equal(theme.rewriteUrl("apropos.html", ASSETS), "/pages/apropos");
  assert.equal(theme.rewriteUrl("broderie-facon.html", ASSETS), "/pages/broderie-facon");
  assert.equal(theme.rewriteUrl("viking.html", ASSETS), "/pages/viking");
  assert.equal(theme.rewriteUrl("couture.html#coupe", ASSETS), "/pages/couture#coupe");
  assert.equal(
    theme.rewriteUrl("produit.html?handle=non-tisse&amp;rayon=broderie", ASSETS),
    "/products/non-tisse?rayon=broderie"
  );
  assert.equal(theme.rewriteUrl("produit.html?handle=non-tisse", ASSETS), "/products/non-tisse");
  assert.equal(theme.rewriteUrl("images/boutique/elna-exp-530.png", ASSETS), "{{ 'elna-exp-530.png' | asset_url }}");
  assert.equal(theme.rewriteUrl("images/atelier-formation.jpg", ASSETS), "{{ 'atelier-formation.jpg' | asset_url }}");
  assert.equal(theme.rewriteUrl("css/site.css", ASSETS), "{{ 'site.css' | asset_url }}");
  assert.equal(theme.rewriteUrl("js/cart.js", ASSETS), "{{ 'cart.js' | asset_url }}");
});

test("rewriteUrl laisse les liens externes, les ancres et les chemins absolus", function () {
  ["https://wa.me/596", "http://exemple.fr/", "mailto:contact@danelyz.com", "tel:+596", "#", "#univers", "data:image/svg+xml,x", "/cart", "/account", "/account/login"].forEach(function (value) {
    assert.equal(theme.rewriteUrl(value, ASSETS), value);
  });
});

test("rewriteUrl refuse un lien local inconnu", function () {
  assert.throws(function () { theme.rewriteUrl("blog.html", ASSETS); }, /Lien inconnu : blog\.html/);
  assert.throws(function () { theme.rewriteUrl("images/absente.png", ASSETS); }, /Image inconnue : images\/absente\.png/);
  assert.throws(function () { theme.rewriteUrl("produit.html?handle=../admin", ASSETS); }, /Identifiant refusé/);
});

test("rewriteHtml réécrit href, src et content images/", function () {
  var html = '<a class="more" href="couture.html#coupe">Voir</a><img src="images/atelier-formation.jpg" alt="x"><meta content="images/atelier-formation.jpg"><meta content="index.html">';
  assert.equal(
    theme.rewriteHtml(html, ASSETS),
    '<a class="more" href="/pages/couture#coupe">Voir</a><img src="{{ \'atelier-formation.jpg\' | asset_url }}" alt="x"><meta content="{{ \'atelier-formation.jpg\' | asset_url }}"><meta content="index.html">'
  );
});

test("assetNames range les images au même niveau et refuse un doublon", function () {
  assert.deepEqual(ASSETS, {
    "images/atelier-formation.jpg": "atelier-formation.jpg",
    "images/boutique/elna-exp-530.png": "elna-exp-530.png"
  });
  assert.throws(function () {
    theme.assetNames(["kit.jpg", "boutique/Kit.jpg"]);
  }, /Deux images portent le même nom : kit\.jpg et boutique\/Kit\.jpg/);
  assert.throws(function () {
    theme.assetNames(["mon image.png"]);
  }, /Nom d'image refusé/);
});

test("assertNoLiquid arrête une page qui contient du Liquid", function () {
  assert.throws(function () { theme.assertNoLiquid("index.html", "<p>{{ prix }}</p>"); }, /index\.html contient/);
  assert.throws(function () { theme.assertNoLiquid("index.html", "<p>{% if %}</p>"); }, /index\.html contient/);
  assert.doesNotThrow(function () { theme.assertNoLiquid("index.html", '<script>{ "a": { "b": 1 } }</script>'); });
});

test("readToken refuse un jeton Admin ou mal formé", function () {
  var good = "0123456789abcdef0123456789abcdef";
  assert.equal(theme.readToken({ SHOPIFY_STOREFRONT_TOKEN: good }, ""), good);
  assert.equal(theme.readToken({}, 'var DanelyzShopifyConfig = {\n  storefrontToken: "' + good + '",\n};'), good);
  assert.equal(theme.readToken({ SHOPIFY_STOREFRONT_TOKEN: good }, 'storefrontToken: "ffffffffffffffffffffffffffffffff"'), good);
  assert.equal(theme.readToken({}, ""), "");
  assert.equal(theme.readToken({}, 'storefrontToken: ""'), "");
  assert.throws(function () { theme.readToken({ SHOPIFY_STOREFRONT_TOKEN: "shpat_0123456789abcdef0123456789ab" }, ""); }, /Jeton Storefront refusé\./);
  assert.throws(function () { theme.readToken({ SHOPIFY_STOREFRONT_TOKEN: "abc" }, ""); }, /Jeton Storefront refusé\./);
});

test("expandCollectionShelves injecte la boucle Liquid", function () {
  var html = [
    '<div class="shop-block shelf" id="motifs" data-collection="broderie-motifs" data-rayon="broderie">',
    "<h3>Motifs</h3>",
    '<div class="pg"></div>',
    "</div>"
  ].join("");
  var out = theme.expandCollectionShelves(html);
  assert.equal(out.indexOf('data-collection="broderie-motifs"') > -1, true);
  assert.equal(out.indexOf("{%- for product in collections['broderie-motifs'].products -%}") > -1, true);
  assert.equal(out.indexOf('class="pcard"') > -1, true);
  assert.equal(out.indexOf("{% render 'danelyz-price'") > -1, true);
  assert.equal(out.indexOf("?rayon=broderie") > -1, true);
});

test("expandCollectionShelves refuse un handle invalide", function () {
  assert.throws(function () {
    theme.expandCollectionShelves('<div data-collection="Bad Handle"><div class="pg"></div></div>');
  }, /collection/i);
});

function realFiles(change) {
  var sources = theme.readSources(ROOT);
  if (change) change(sources);
  var assets = theme.assetNames(theme.listImages(path.join(ROOT, "images")));
  return theme.themeFiles(sources, assets, "");
}

test("themeFiles produit le thème attendu à partir des vraies pages", function () {
  var files = realFiles();
  [
    "layout/theme.liquid",
    "snippets/danelyz-head.liquid",
    "snippets/danelyz-config.liquid",
    "snippets/danelyz-price.liquid",
    "snippets/danelyz-secours.liquid",
    "templates/index.liquid",
    "templates/page.liquid",
    "templates/product.liquid",
    "templates/404.liquid",
    "templates/collection.liquid",
    "templates/list-collections.liquid",
    "templates/search.liquid",
    "templates/cart.liquid",
    "templates/blog.liquid",
    "templates/article.liquid",
    "config/settings_schema.json",
    "config/settings_data.json",
    "locales/fr.default.json",
    ".theme-check.yml"
  ].concat(Object.keys(theme.PAGES).map(function (name) {
    return "snippets/page-" + theme.PAGES[name] + ".liquid";
  })).forEach(function (name) {
    assert.equal(typeof files[name], "string", name);
  });
  assert.equal(Object.keys(files).length, 34);
  assert.equal(files["locales/fr.default.json"], "{}\n");
});

test("aucune adresse locale ne reste dans le thème", function () {
  var files = realFiles();
  Object.keys(files).forEach(function (name) {
    if (!/\.liquid$/.test(name)) return;
    assert.equal(/\.html["#?]/.test(files[name]), false, name + " garde un lien .html");
    assert.equal(/(href|src)="(images|css|js)\//.test(files[name]), false, name + " garde un chemin local");
  });
});

test("le gabarit garde l'en-tête, le pied de page et l'ordre des scripts", function () {
  var layout = realFiles()["layout/theme.liquid"];
  assert.equal(layout.indexOf("og-share.jpg") > -1, true);
  assert.equal(layout.indexOf('property="og:image"') > -1, true);
  assert.equal(layout.indexOf("{{ content_for_header }}") < layout.indexOf("</head>"), true);
  assert.equal(layout.indexOf('<main id="contenu">\n{{ content_for_layout }}\n</main>') > -1, true);
  assert.equal(layout.indexOf('<a href="/pages/couture"{% if request.path == \'/pages/couture\' %} aria-current="page"{% endif %}>Couture</a>') > -1, true);
  assert.equal(layout.indexOf('<a href="/"{% if request.path == \'/\' %} aria-current="page"{% endif %}>Accueil</a>') > -1, true);
  assert.equal(layout.indexOf('<a class="btn btn-teal" href="/#contact">Contact</a>') > -1, true);
  assert.equal(layout.indexOf('class="wa-float"') > -1, true);
  var order = ["'site.js' | asset_url", "{% render 'danelyz-config' %}", "'shopify-catalog.js' | asset_url", "DanelyzShopify.loadFiche(", "'cart.js' | asset_url", "DanelyzCart.mount("].map(function (piece) {
    return layout.indexOf(piece);
  });
  order.forEach(function (at, index) {
    assert.equal(at > -1, true, "pièce " + index);
    if (index) assert.equal(at > order[index - 1], true, "ordre " + index);
  });
  assert.equal(layout.indexOf("{%- when 'couture', 'broderie', 'patronage', 'maison' -%}") > -1, true);
  assert.equal(layout.indexOf("{%- elsif request.page_type == 'collection' -%}") > -1, true);
  assert.equal(layout.split("DanelyzShopify.loadRayon(document, DanelyzShopifyConfig, fetch);").length >= 3, true);
});

test("COLLECTION_TEMPLATE expose pcard-add et article", function () {
  var html = realFiles()["templates/collection.liquid"];
  assert.match(html, /<article class="pcard"/);
  assert.match(html, /data-handle="\{\{ product\.handle \}\}"/);
  assert.match(html, /data-add-cart/);
  assert.match(html, /inventory_policy == 'deny'/);
  assert.match(html, /data-max-qty/);
  assert.match(html, /pcard-link/);
  assert.match(html, /class="pcard-add"/);
  assert.equal(html.indexOf('<a class="pcard"') === -1, true);
});

test("chaque page garde son titre et sa description", function () {
  var head = realFiles()["snippets/danelyz-head.liquid"];
  var sources = theme.readSources(ROOT);
  Object.keys(theme.PAGES).concat(["index.html"]).forEach(function (name) {
    var title = /<title>[^<]*<\/title>/.exec(sources[name])[0];
    var description = /<meta name="description"[^>]*>/.exec(sources[name])[0];
    assert.equal(head.indexOf(title) > -1, true, name + " titre");
    assert.equal(head.indexOf(description) > -1, true, name + " description");
  });
  assert.equal(head.indexOf("<title>{{ product.title | escape }} · Danélyz</title>") > -1, true);
  assert.equal(head.indexOf("{%- elsif request.page_type == '404' -%}\n<title>Page introuvable · Danélyz</title>") > -1, true);
  assert.equal(head.indexOf("Article épuisé"), -1);
  assert.equal(head.indexOf("request.path"), -1);
});

test("les pages et la fiche reprennent le contenu local", function () {
  var files = realFiles();
  assert.equal(files["templates/index.liquid"].indexOf("Votre passion, notre expertise.") > -1, true);
  assert.equal(files["templates/index.liquid"].indexOf('"@type": "LocalBusiness"') > -1, true);
  assert.equal(files["snippets/page-couture.liquid"].indexOf('data-collection="couture-machines"') > -1, true);
  assert.equal(files["snippets/page-couture.liquid"].indexOf("collections['couture-machines'].products") > -1, true);
  assert.equal(files["snippets/page-couture.liquid"].indexOf("?rayon=couture") > -1, true);
  assert.equal(files["snippets/page-broderie.liquid"].indexOf("collections['broderie-motifs'].products") > -1, true);
  assert.equal(files["snippets/page-maison.liquid"].indexOf("collections['maison'].products") > -1, true);
  assert.equal(files["snippets/page-patronage.liquid"].indexOf("collections['patronage'].products") > -1, true);
  assert.equal(files["templates/page.liquid"].indexOf("{% render 'page-broderie-facon' %}") > -1, true);
  var product = files["templates/product.liquid"];
  assert.equal(product.indexOf('<article id="fiche" class="fiche" aria-busy="false">') > -1, true);
  assert.equal(product.indexOf('aria-busy="true"'), -1);
  assert.equal(product.indexOf('<h1 id="fiche-title">{{ product.title | escape }}</h1>') > -1, true);
  assert.equal(product.indexOf('id="buy"') > -1, true);
  assert.equal(product.indexOf("inventory_policy == 'deny'") > -1, true);
  assert.equal(product.indexOf("data-max-qty") > -1, true);
  assert.equal(product.indexOf('id="back" class="fiche-back" href="/"') > -1, true);
  assert.equal(product.indexOf('class="stock{% if product.available %} in{% else %} out{% endif %}" id="fiche-stock"') > -1, true);
  assert.equal(product.indexOf('class="fiche-actions"') > -1, true);
  assert.equal(product.indexOf('class="fiche-media"') > -1, true);
  assert.equal(files["templates/cart.liquid"].indexOf('id="cart-page"') > -1, true);
  assert.equal(files["templates/cart.liquid"].indexOf("Votre panier") > -1, true);
  assert.equal(files["snippets/danelyz-secours.liquid"].indexOf("Retrouvez nos articles dans les rayons.") > -1, true);
});

function run404(template, pathname) {
  var script = /<script>([\s\S]*?)<\/script>/.exec(template)[1];
  var fiche = { hidden: /id="nf-fiche" hidden>/.test(template) };
  var page = { hidden: /id="nf-page" hidden>/.test(template) };
  var doc = {
    title: "Page introuvable · Danélyz",
    getElementById: function (id) { return { "nf-fiche": fiche, "nf-page": page }[id]; }
  };
  new Function("window", "document", script)({ location: { pathname: pathname } }, doc);
  return { fiche: fiche.hidden, page: page.hidden, title: doc.title };
}

test("la page 404 choisit son bloc dans la page, sans Liquid", function () {
  var files = realFiles();
  var notFound = files["templates/404.liquid"];
  assert.equal(notFound.indexOf('<section class="page-top" id="nf-fiche" hidden>') > -1, true);
  assert.equal(notFound.indexOf('<section class="page-top" id="nf-page">') > -1, true);
  assert.equal(notFound.indexOf('<p class="stock out">Article épuisé</p>') > -1, true);
  assert.equal(notFound.indexOf("<h1>Cette page est introuvable.</h1>") > -1, true);
  assert.equal(notFound.indexOf("{%"), -1);
  assert.equal(notFound.indexOf("{{"), -1);
  assert.equal(notFound.indexOf('if (window.location.pathname.indexOf("/products/") === -1) return;') > -1, true);
  assert.equal(notFound.indexOf('document.title = "Article épuisé · Danélyz";') > -1, true);
  assert.deepEqual(run404(notFound, "/products/nexiste-pas"), { fiche: false, page: true, title: "Article épuisé · Danélyz" });
  assert.deepEqual(run404(notFound, "/pages/nexiste-pas"), { fiche: true, page: false, title: "Page introuvable · Danélyz" });
  Object.keys(files).forEach(function (name) {
    assert.equal(files[name].indexOf("request.path contains"), -1, name);
  });
});

test("la configuration donne les adresses du thème et le jeton du réglage", function () {
  var sources = theme.readSources(ROOT);
  var assets = theme.assetNames(theme.listImages(path.join(ROOT, "images")));
  var token = "0123456789abcdef0123456789abcdef";
  var files = theme.themeFiles(sources, assets, token);
  var config = files["snippets/danelyz-config.liquid"];
  assert.equal(config.indexOf("storefrontToken: {{ settings.storefront_token | default: '' | json }}") > -1, true);
  assert.equal(config.indexOf('apiVersion: "2026-10"') > -1, true);
  assert.equal(config.indexOf('fiche: "/products/"') > -1, true);
  assert.equal(config.indexOf('    rayons: { "couture": "/pages/couture", "broderie": "/pages/broderie", "patronage": "/pages/patronage", "maison": "/pages/maison" }\n') > -1, true);
  assert.equal(config.indexOf(token), -1);
  assert.deepEqual(JSON.parse(files["config/settings_data.json"]), { current: { storefront_token: token } });
  Object.keys(files).forEach(function (name) {
    if (name !== "config/settings_data.json") assert.equal(files[name].indexOf(token), -1, name);
  });
});

test("themeFiles s'arrête sur une page qui a changé de forme", function () {
  assert.throws(function () {
    realFiles(function (sources) { sources["maison.html"] = sources["maison.html"].replace("</main>", "<p>{{ x }}</p></main>"); });
  }, /maison\.html contient/);
  assert.throws(function () {
    realFiles(function (sources) { sources["maison.html"] = sources["maison.html"].replace(">Patronage</a>", ">Patrons</a>"); });
  }, /L'en-tête de maison\.html diffère/);
  assert.throws(function () {
    realFiles(function (sources) { sources["produit.html"] = sources["produit.html"].replace('<h1 id="fiche-title"></h1>', "<h1></h1>"); });
  }, /produit\.html a changé : titre introuvable/);
  assert.throws(function () {
    realFiles(function (sources) { sources["produit.html"] = sources["produit.html"].replace('<article id="fiche" class="fiche" aria-busy="true">', '<article id="fiche" class="fiche">'); });
  }, /produit\.html a changé : fiche introuvable/);
  assert.throws(function () {
    realFiles(function (sources) { sources["index.html"] = sources["index.html"].replace('href="formation.html">Voir le rayon', 'href="stages.html">Voir le rayon'); });
  }, /Lien inconnu : stages\.html/);
});

test("le thème a une page panier et des templates compte", function () {
  var files = realFiles();
  assert.equal(files["templates/cart.liquid"].indexOf("en bas de l"), -1);
  assert.equal(files["templates/cart.liquid"].indexOf('id="cart-page"') > -1, true);
  assert.equal(files["layout/theme.liquid"].indexOf('id="cart-link"') > -1, true);
  assert.equal(files["layout/theme.liquid"].indexOf("{% if customer %}") > -1, true);
  assert.equal(files["layout/theme.liquid"].indexOf("Mon profil") > -1, true);
  assert.equal(files["layout/theme.liquid"].indexOf('class="account-link"') > -1, true);
  assert.equal(files["layout/theme.liquid"].indexOf('aria-label="Connexion"') > -1, true);
  assert.equal(files["layout/theme.liquid"].indexOf('href="/cart"') > -1, true);
  ["login", "register", "account", "order", "addresses", "activate_account", "reset_password"].forEach(function (name) {
    assert.equal(!!files["templates/customers/" + name + ".liquid"], true, name);
  });
});

test("build écrit le thème sans afficher le jeton", function () {
  var out = fs.mkdtempSync(path.join(os.tmpdir(), "danelyz-theme-"));
  var token = "0123456789abcdef0123456789abcdef";
  var lines = [];
  try {
    theme.build(ROOT, out, { SHOPIFY_STOREFRONT_TOKEN: token }, function (line) { lines.push(line); });
    assert.equal(lines.join("\n").indexOf(token), -1);
    assert.equal(lines.length, 1);
    assert.equal(JSON.parse(fs.readFileSync(path.join(out, "config", "settings_data.json"), "utf8")).current.storefront_token, token);
    var assets = fs.readdirSync(path.join(out, "assets"));
    var images = theme.listImages(path.join(ROOT, "images"));
    assert.equal(assets.length, images.length + 4);
    ["site.css", "site.js", "shopify-catalog.js", "cart.js", "elna-exp-530.png", "atelier-formation.jpg"].forEach(function (name) {
      assert.equal(assets.indexOf(name) > -1, true, name);
    });
    assert.equal(assets.indexOf("shopify-config.js"), -1);
    assert.equal(fs.existsSync(path.join(out, "layout", "theme.liquid")), true);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
