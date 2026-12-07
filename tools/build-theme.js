var fs = require("fs");
var path = require("path");

var HANDLE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var ASSET_NAME = /^[A-Za-z0-9._-]+$/;

var PAGES = {
  "couture.html": "couture",
  "broderie.html": "broderie",
  "patronage.html": "patronage",
  "formation.html": "formation",
  "maison.html": "maison",
  "apropos.html": "apropos",
  "broderie-facon.html": "broderie-facon",
  "viking.html": "viking"
};

var SCRIPTS = {
  "js/site.js": "site.js",
  "js/shopify-catalog.js": "shopify-catalog.js",
  "js/cart.js": "cart.js"
};

function own(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function assertNoLiquid(name, text) {
  if (text.indexOf("{{") !== -1 || text.indexOf("{%") !== -1) {
    throw new Error(name + " contient {{ ou {%, que Shopify lirait comme du Liquid.");
  }
}

function assetNames(imagePaths) {
  var names = {};
  var seen = {};
  imagePaths.forEach(function (rel) {
    var base = rel.split("/").pop();
    if (!ASSET_NAME.test(base)) throw new Error("Nom d'image refusé : " + rel);
    var key = base.toLowerCase();
    if (own(seen, key)) throw new Error("Deux images portent le même nom : " + seen[key] + " et " + rel);
    seen[key] = rel;
    names["images/" + rel] = base;
  });
  return names;
}

function asset(name) {
  return "{{ '" + name + "' | asset_url }}";
}

function rewriteUrl(value, assets) {
  if (/^(https?:|mailto:|tel:|data:|#|\/)/.test(value)) return value;
  if (value === "css/site.css") return asset("site.css");
  if (own(SCRIPTS, value)) return asset(SCRIPTS[value]);
  if (value.indexOf("images/") === 0) {
    if (!own(assets, value)) throw new Error("Image inconnue : " + value);
    return asset(assets[value]);
  }
  if (value.indexOf("produit.html?handle=") === 0) {
    var fiche = /^produit\.html\?handle=([^&#]+)(?:&amp;rayon=([a-z-]+))?$/.exec(value);
    if (!fiche || !HANDLE.test(fiche[1])) throw new Error("Identifiant refusé : " + value);
    return "/products/" + fiche[1] + (fiche[2] ? "?rayon=" + fiche[2] : "");
  }
  var hashAt = value.indexOf("#");
  var file = hashAt === -1 ? value : value.slice(0, hashAt);
  var hash = hashAt === -1 ? "" : value.slice(hashAt);
  if (file === "index.html") return "/" + hash;
  if (own(PAGES, file)) return "/pages/" + PAGES[file] + hash;
  throw new Error("Lien inconnu : " + value);
}

function rewriteHtml(html, assets) {
  return html
    .replace(/(\s)(href|src)="([^"]*)"/g, function (whole, space, attr, value) {
      return space + attr + '="' + rewriteUrl(value, assets) + '"';
    })
    .replace(/(\s)(content)="(images\/[^"]*)"/g, function (whole, space, attr, value) {
      return space + attr + '="' + rewriteUrl(value, assets) + '"';
    });
}

function readToken(env, configSource) {
  var token = (env && env.SHOPIFY_STOREFRONT_TOKEN) || "";
  if (!token && configSource) {
    var found = /storefrontToken:\s*"([^"]*)"/.exec(configSource);
    if (found) token = found[1];
  }
  if (token.indexOf("shpat_") !== -1 || (token && !/^[a-f0-9]{32}$/i.test(token))) {
    throw new Error("Jeton Storefront refusé.");
  }
  return token;
}

var MOUNT = "<script>DanelyzCart.mount(document, DanelyzCart.safeStorage(window), DanelyzShopifyConfig, fetch, function (url) { location.assign(url); });</script>";
var SITE_SCRIPT = '<script src="js/site.js"></script>';
var HEAD_LINE = /<meta (?:name="(?:description|twitter:[a-z_:]+)"|property="og:[a-z_:]+")[^>]*>|<link rel="preload"[^>]*>/g;
var JSON_LD = /<script type="application\/ld\+json">[\s\S]*?<\/script>/;

function between(html, open, close, name) {
  var start = html.indexOf(open);
  var end = start === -1 ? -1 : html.indexOf(close, start + open.length);
  if (start === -1 || end === -1) throw new Error(name + " : " + open + " introuvable.");
  return html.slice(start + open.length, end);
}

function stripCurrent(html) {
  return html.replace(/ aria-current="page"/g, "");
}

function markCurrent(header) {
  return header.replace(/<nav class="menu" id="menu">[\s\S]*?<\/nav>/, function (nav) {
    return nav.replace(/<a href="(\/(?:pages\/[a-z-]+|cart|account)?)">/g, function (whole, href) {
      return '<a href="' + href + '"{% if request.path == \'' + href + '\' %} aria-current="page"{% endif %}>';
    });
  });
}

function themeHeader(header) {
  var out = header;
  out = out.replace(
    /<a href="\/account\/login" class="account-link" aria-label="Connexion">([\s\S]*?)<\/a>/,
    '{% if customer %}<a href="/account" class="account-link" aria-label="Mon profil">$1</a>{% else %}<a href="/account/login" class="account-link" aria-label="Connexion">$1</a>{% endif %}'
  );
  out = out.replace(/href="panier\.html"/g, 'href="/cart"');
  return out;
}

function pageHead(name, html) {
  var head = between(html, "<head>", "</head>", name);
  var title = /<title>[^<]*<\/title>/.exec(head);
  if (!title) throw new Error(name + " : <title> introuvable.");
  return [title[0]].concat(head.match(HEAD_LINE) || []).join("\n");
}

function sharedHead(html) {
  return between(html, "<head>", "</head>", "index.html")
    .replace(/<title>[^<]*<\/title>/, "")
    .replace(HEAD_LINE, "")
    .replace(JSON_LD, "")
    .replace(/(\r?\n){2,}/g, "\n")
    .trim();
}

function loaderOf(html) {
  if (html.indexOf("DanelyzShopify.loadFiche(") !== -1) return "fiche";
  if (html.indexOf("DanelyzShopify.loadRayon(") !== -1) return "rayon";
  return null;
}

function swap(html, from, to, label) {
  if (html.indexOf(from) === -1) throw new Error("produit.html a changé : " + label + " introuvable.");
  return html.replace(from, function () { return to; });
}

function mainOf(name, html, assets) {
  var inner = between(html, '<main id="contenu">', "</main>", name);
  return expandCollectionShelves(rewriteHtml(inner, assets)).trim() + "\n";
}

function headSnippet(sources, assets) {
  var lines = [
    "{%- if request.page_type == 'index' -%}",
    rewriteHtml(pageHead("index.html", sources["index.html"]), assets),
    "{%- elsif request.page_type == 'product' -%}",
    "<title>{{ product.title | escape }} · Danélyz</title>",
    '<meta name="description" content="{{ product.description | strip_html | strip_newlines | truncate: 160 | escape_once }}">',
    "{%- elsif request.page_type == 'page' -%}",
    "{%- case page.handle -%}"
  ];
  Object.keys(PAGES).forEach(function (name) {
    lines.push("{%- when '" + PAGES[name] + "' -%}");
    lines.push(rewriteHtml(pageHead(name, sources[name]), assets));
  });
  lines.push(
    "{%- else -%}",
    "<title>{{ page.title | escape }} · Danélyz</title>",
    "{%- endcase -%}",
    "{%- elsif request.page_type == '404' -%}",
    "<title>Page introuvable · Danélyz</title>",
    "{%- else -%}",
    "<title>{{ page_title | escape }} · Danélyz</title>",
    "{%- endif -%}",
    '<link rel="canonical" href="{{ canonical_url }}">',
    ""
  );
  return lines.join("\n");
}

function configSnippet(rayons) {
  return [
    "<script>",
    "var DanelyzShopifyConfig = {",
    "  myshopifyDomain: {{ shop.permanent_domain | json }},",
    "  publicDomain: {{ shop.domain | json }},",
    "  storefrontToken: {{ settings.storefront_token | default: '' | json }},",
    '  apiVersion: "2026-10",',
    "  urls: {",
    '    home: "/",',
    '    fiche: "/products/",',
    "    rayons: { " + rayons.map(function (rayon) {
      return '"' + rayon + '": "/pages/' + rayon + '"';
    }).join(", ") + " }",
    "  }",
    "};",
    "</script>",
    ""
  ].join("\n");
}

function pageTemplate() {
  var lines = ["{%- case page.handle -%}"];
  Object.keys(PAGES).forEach(function (name) {
    lines.push("{%- when '" + PAGES[name] + "' -%}");
    lines.push("{% render 'page-" + PAGES[name] + "' %}");
  });
  lines.push(
    "{%- else -%}",
    '<section class="page-top">',
    '  <div class="wrap">',
    "    <h1>{{ page.title | escape }}</h1>",
    "    <div>{{ page.content }}</div>",
    "  </div>",
    "</section>",
    "{%- endcase -%}",
    ""
  );
  return lines.join("\n");
}

function productTemplate(main) {
  var out = "{%- assign v = product.selected_or_first_available_variant -%}\n" + main;
  out = swap(out, '<article id="fiche" class="fiche" aria-busy="true">', '<article id="fiche" class="fiche" aria-busy="false">', "fiche");
  out = swap(out, '<img id="fiche-img" alt="">', '<img id="fiche-img"{% if product.featured_image %} src="{{ product.featured_image | image_url: width: 900 }}"{% endif %} alt="{{ product.featured_image.alt | default: product.title | escape }}">', "image");
  out = swap(out, '<h1 id="fiche-title"></h1>', '<h1 id="fiche-title">{{ product.title | escape }}</h1>', "titre");
  out = swap(out, '<p id="fiche-text" class="lead"></p>', '<p id="fiche-text" class="lead">{{ product.description | strip_html }}</p>', "texte");
  out = swap(out, '<p class="tarif" id="fiche-price"></p>', '<p class="tarif" id="fiche-price">{% render \'danelyz-price\', cents: v.price %}</p>', "prix");
  out = swap(out, '<p class="stock" id="fiche-stock"></p>', '<p class="stock{% if product.available %} in{% else %} out{% endif %}" id="fiche-stock">{% if product.available %}En stock{% else %}Épuisé{% endif %}</p>', "stock");
  out = swap(
    out,
    '<button id="buy" class="btn btn-teal fiche-buy" type="button" hidden>Ajouter au panier</button>',
    '{% if product.available %}<button id="buy" class="btn btn-teal fiche-buy" type="button" data-add-cart data-handle="{{ product.handle }}" data-title="{{ product.title | escape }}"{% if v %} data-variant-id="gid://shopify/ProductVariant/{{ v.id }}" data-amount="{{ v.price | divided_by: 100.0 }}" data-currency="{{ shop.currency }}"{% if v.inventory_policy == \'deny\' %} data-max-qty="{{ v.inventory_quantity }}"{% endif %}{% endif %}>Ajouter au panier</button>{% else %}<button id="buy" class="btn btn-teal fiche-buy" type="button" hidden disabled aria-disabled="true">Ajouter au panier</button>{% endif %}',
    "buy"
  );
  return out;
}

var PRICE_SNIPPET = "{{- cents | divided_by: 100 -}},{{- cents | modulo: 100 | prepend: '00' | slice: -2, 2 }} €\n";

var SECOURS_SNIPPET = [
  '<section class="page-top">',
  '  <div class="wrap">',
  '    <p class="lead">Retrouvez nos articles dans les rayons.</p>',
  '    <p><a class="btn btn-ghost" href="/pages/couture">Couture</a> <a class="btn btn-ghost" href="/pages/broderie">Broderie</a> <a class="btn btn-ghost" href="/pages/patronage">Patronage</a> <a class="btn btn-ghost" href="/pages/maison">Maison</a></p>',
  "  </div>",
  "</section>",
  ""
].join("\n");

// Sur une page 404, Shopify donne « /404 » comme request.path : le choix se fait dans la page.
var NOT_FOUND_TEMPLATE = [
  '<section class="page-top" id="nf-fiche" hidden>',
  '  <div class="wrap">',
  '    <p><a class="btn btn-ghost" href="/">Retour</a></p>',
  '    <article class="fiche">',
  '      <img alt="">',
  "      <div>",
  '        <p class="stock out">Article épuisé</p>',
  "      </div>",
  "    </article>",
  "  </div>",
  "</section>",
  '<section class="page-top" id="nf-page">',
  '  <div class="wrap">',
  "    <h1>Cette page est introuvable.</h1>",
  '    <p><a class="btn btn-ghost" href="/">Retour à l\'accueil</a></p>',
  "  </div>",
  "</section>",
  "<script>",
  "(function () {",
  '  if (window.location.pathname.indexOf("/products/") === -1) return;',
  '  document.getElementById("nf-page").hidden = true;',
  '  document.getElementById("nf-fiche").hidden = false;',
  '  document.title = "Article épuisé · Danélyz";',
  "})();",
  "</script>",
  ""
].join("\n");

var COLLECTION_CARD = [
  "        {%- assign v = product.selected_or_first_available_variant -%}",
  '        <article class="pcard" data-handle="{{ product.handle }}">',
  '          <a class="pcard-link" href="/products/{{ product.handle }}{{ rayon_qs }}">',
  "          {%- if product.featured_image -%}",
  '          <img src="{{ product.featured_image | image_url: width: 600 }}" alt="{{ product.featured_image.alt | default: product.title | escape }}" loading="lazy">',
  "          {%- endif -%}",
  '          <span class="t"><b>{{ product.title | escape }}</b><span class="pr">{% render \'danelyz-price\', cents: v.price %}</span><span class="stock">{% if product.available %}En stock{% else %}Épuisé{% endif %}</span></span>',
  "          </a>",
  '          <button type="button" class="pcard-add" data-add-cart data-handle="{{ product.handle }}" data-title="{{ product.title | escape }}"{% if v %} data-variant-id="gid://shopify/ProductVariant/{{ v.id }}" data-amount="{{ v.price | divided_by: 100.0 }}" data-currency="{{ shop.currency }}"{% if v.inventory_policy == \'deny\' %} data-max-qty="{{ v.inventory_quantity }}"{% endif %}{% endif %}{% unless product.available %} disabled aria-disabled="true"{% endunless %} aria-label="{% if product.available %}Ajouter {{ product.title | escape }} au panier{% else %}{{ product.title | escape }} indisponible{% endif %}">',
  '            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 6h15l-1.5 9h-12z"/><circle cx="9" cy="20" r="1.2" fill="currentColor" stroke="none"/><circle cx="18" cy="20" r="1.2" fill="currentColor" stroke="none"/><path d="M6 6L5 3H2"/></svg>',
  "          </button>",
  "        </article>"
].join("\n");

function collectionLoop(handle, rayon) {
  if (!HANDLE.test(handle)) throw new Error("Handle de collection refusé : " + handle);
  var rayonQs = rayon && /^[a-z-]+$/.test(rayon) ? "?rayon=" + rayon : "";
  return [
    "        {%- assign rayon_qs = '" + rayonQs + "' -%}",
    "        {%- for product in collections['" + handle + "'].products -%}",
    COLLECTION_CARD,
    "        {%- endfor -%}"
  ].join("\n");
}

function expandCollectionShelves(html) {
  return html.replace(
    /(<[^>]*\bdata-collection="([^"]+)"[^>]*>)([\s\S]*?)(<div class="pg[^"]*"><\/div>)/g,
    function (whole, open, handle, middle, pg) {
      var rayonMatch = /\bdata-rayon="([^"]+)"/.exec(open + middle);
      var rayon = rayonMatch ? rayonMatch[1] : "";
      var classMatch = /class="(pg[^"]*)"/.exec(pg);
      var pgClass = classMatch ? classMatch[1] : "pg";
      return open + middle + '<div class="' + pgClass + '">\n' + collectionLoop(handle, rayon) + "\n      </div>";
    }
  );
}

var COLLECTION_TEMPLATE = [
  '<section class="alt dept page-top">',
  '  <div class="wrap">',
  '    <header class="dept-head">',
  "      <h1>{{ collection.title | escape }}</h1>",
  "    </header>",
  "    {%- paginate collection.products by 50 -%}",
  '    <div class="shop-block shelf">',
  '      <div class="pg">',
  "        {%- assign rayon_qs = '' -%}",
  "        {%- for product in collection.products -%}",
  COLLECTION_CARD,
  "        {%- endfor -%}",
  "      </div>",
  "    </div>",
  "    {%- if paginate.pages > 1 -%}",
  "    <p>{{ paginate | default_pagination }}</p>",
  "    {%- endif -%}",
  "    {%- endpaginate -%}",
  "  </div>",
  "</section>",
  ""
].join("\n");

var CART_TEMPLATE = [
  '<section class="page-top">',
  '  <div class="wrap">',
  "    <h1>Votre panier</h1>",
  '    <div id="cart-page"></div>',
  "  </div>",
  "</section>",
  ""
].join("\n");

var SETTINGS_SCHEMA = [
  {
    name: "theme_info",
    theme_name: "Danélyz local",
    theme_version: "1.0.0",
    theme_author: "Danélyz",
    theme_documentation_url: "https://danelyz.com",
    theme_support_url: "https://danelyz.com"
  },
  {
    name: "Boutique",
    settings: [
      { type: "text", id: "storefront_token", label: "Jeton Storefront public" }
    ]
  }
];

var THEME_CHECK = [
  "extends: theme-check:recommended",
  "# Les pages locales sont reprises telles quelles : scripts en fin de page dans l'ordre,",
  "# images sans dimensions, polices Google.",
  "ParserBlockingScript:",
  "  enabled: false",
  "ImgWidthAndHeight:",
  "  enabled: false",
  "RemoteAsset:",
  "  enabled: false",
  ""
].join("\n");

function themeFiles(sources, assets, token) {
  var index = sources["index.html"];
  Object.keys(sources).forEach(function (name) {
    assertNoLiquid(name, sources[name]);
  });
  var header = stripCurrent(between(index, "<header>", "</header>", "index.html"));
  var footer = between(index, "<footer>", "</footer>", "index.html");
  Object.keys(sources).forEach(function (name) {
    if (stripCurrent(between(sources[name], "<header>", "</header>", name)) !== header) {
      throw new Error("L'en-tête de " + name + " diffère de celui de index.html.");
    }
    if (between(sources[name], "<footer>", "</footer>", name) !== footer) {
      throw new Error("Le pied de page de " + name + " diffère de celui de index.html.");
    }
  });
  if (index.indexOf(MOUNT) === -1) throw new Error("index.html : le montage du panier est introuvable.");

  var rayons = Object.keys(PAGES).filter(function (name) {
    return loaderOf(sources[name]) === "rayon";
  }).map(function (name) {
    return PAGES[name];
  });
  var loaders = [
    "{%- if request.page_type == 'product' -%}",
    "<script>DanelyzShopify.loadFiche(document, location, DanelyzShopifyConfig, fetch);</script>",
    "{%- elsif request.page_type == 'page' -%}",
    "{%- case page.handle -%}",
    "{%- when " + rayons.map(function (rayon) { return "'" + rayon + "'"; }).join(", ") + " -%}",
    "<script>DanelyzShopify.loadRayon(document, DanelyzShopifyConfig, fetch);</script>",
    "{%- endcase -%}",
    "{%- elsif request.page_type == 'collection' -%}",
    "<script>DanelyzShopify.loadRayon(document, DanelyzShopifyConfig, fetch);</script>",
    "{%- endif -%}"
  ].join("\n");
  var tail = between(index, "</footer>", SITE_SCRIPT, "index.html");
  var jsonLd = JSON_LD.exec(index);

  var files = {};
  files["layout/theme.liquid"] = [
    "<!DOCTYPE html>",
    '<html lang="fr">',
    "<head>",
    rewriteHtml(sharedHead(index), assets),
    '<meta property="og:site_name" content="Danélyz">',
    '<meta property="og:image" content="' + rewriteUrl("images/og-share.jpg", assets) + '">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:image" content="' + rewriteUrl("images/og-share.jpg", assets) + '">',
    "{% render 'danelyz-head' %}",
    "{{ content_for_header }}",
    "</head>",
    "<body>",
    '<a class="skip" href="#contenu">Aller au contenu</a>',
    "<header>" + markCurrent(rewriteHtml(themeHeader(header), assets)) + "</header>",
    '<main id="contenu">',
    "{{ content_for_layout }}",
    "</main>",
    "<footer>" + rewriteHtml(footer, assets) + "</footer>",
    rewriteHtml(tail, assets).trim(),
    '<script src="' + asset("site.js") + '"></script>',
    "{% render 'danelyz-config' %}",
    '<script src="' + asset("shopify-catalog.js") + '"></script>',
    loaders,
    '<script src="' + asset("cart.js") + '"></script>',
    MOUNT,
    "</body>",
    "</html>",
    ""
  ].join("\n");
  files["snippets/danelyz-head.liquid"] = headSnippet(sources, assets);
  files["snippets/danelyz-config.liquid"] = configSnippet(rayons);
  files["snippets/danelyz-price.liquid"] = PRICE_SNIPPET;
  files["snippets/danelyz-secours.liquid"] = SECOURS_SNIPPET;
  Object.keys(PAGES).forEach(function (name) {
    files["snippets/page-" + PAGES[name] + ".liquid"] = mainOf(name, sources[name], assets);
  });
  files["templates/index.liquid"] = (jsonLd ? jsonLd[0] + "\n" : "") + mainOf("index.html", index, assets);
  files["templates/page.liquid"] = pageTemplate();
  files["templates/product.liquid"] = productTemplate(mainOf("produit.html", sources["produit.html"], assets));
  files["templates/404.liquid"] = NOT_FOUND_TEMPLATE;
  files["templates/collection.liquid"] = COLLECTION_TEMPLATE;
  ["list-collections", "search", "blog", "article"].forEach(function (name) {
    files["templates/" + name + ".liquid"] = "{% render 'danelyz-secours' %}\n";
  });
  files["templates/cart.liquid"] = CART_TEMPLATE;
  var customersDir = path.join(__dirname, "..", "liquid", "customers");
  fs.readdirSync(customersDir).forEach(function (name) {
    if (!/\.liquid$/.test(name)) return;
    files["templates/customers/" + name] = fs.readFileSync(path.join(customersDir, name), "utf8");
  });
  files["config/settings_schema.json"] = JSON.stringify(SETTINGS_SCHEMA, null, 2) + "\n";
  files["config/settings_data.json"] = JSON.stringify({ current: { storefront_token: token } }, null, 2) + "\n";
  files["locales/fr.default.json"] = "{}\n";
  files[".theme-check.yml"] = THEME_CHECK;
  return files;
}

function readSources(root) {
  var sources = {};
  ["index.html", "produit.html"].concat(Object.keys(PAGES)).forEach(function (name) {
    sources[name] = fs.readFileSync(path.join(root, name), "utf8");
  });
  return sources;
}

function listImages(dir, prefix) {
  var found = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
    var rel = (prefix ? prefix + "/" : "") + entry.name;
    if (entry.isDirectory()) found = found.concat(listImages(path.join(dir, entry.name), rel));
    else found.push(rel);
  });
  return found.sort();
}

function build(root, outDir, env, log) {
  var sources = readSources(root);
  var assets = assetNames(listImages(path.join(root, "images")));
  var configPath = path.join(root, "js", "shopify-config.js");
  var token = readToken(env, fs.existsSync(configPath) ? fs.readFileSync(configPath, "utf8") : "");
  var files = themeFiles(sources, assets, token);

  fs.rmSync(outDir, { recursive: true, force: true });
  Object.keys(files).forEach(function (rel) {
    var dest = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, files[rel]);
  });
  var assetsDir = path.join(outDir, "assets");
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.copyFileSync(path.join(root, "css", "site.css"), path.join(assetsDir, "site.css"));
  Object.keys(SCRIPTS).forEach(function (rel) {
    fs.copyFileSync(path.join(root, rel), path.join(assetsDir, SCRIPTS[rel]));
  });
  Object.keys(assets).forEach(function (rel) {
    fs.copyFileSync(path.join(root, rel), path.join(assetsDir, assets[rel]));
  });
  log(token
    ? "Thème fabriqué dans theme/."
    : "Thème fabriqué dans theme/ sans jeton : les prix déjà dans les pages restent affichés.");
}

module.exports = {
  PAGES: PAGES,
  assertNoLiquid: assertNoLiquid,
  assetNames: assetNames,
  rewriteUrl: rewriteUrl,
  rewriteHtml: rewriteHtml,
  themeHeader: themeHeader,
  readToken: readToken,
  readSources: readSources,
  listImages: listImages,
  expandCollectionShelves: expandCollectionShelves,
  themeFiles: themeFiles,
  build: build
};

if (require.main === module) {
  try {
    var root = path.join(__dirname, "..");
    build(root, path.join(root, "theme"), process.env, console.log);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
