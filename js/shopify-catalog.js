(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DanelyzShopify = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var HANDLE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  function formatPrice(amount, currencyCode) {
    var formatted = new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: currencyCode
    }).format(Number(amount));
    return formatted.replace(/\u202f/g, " ").replace(/\u00a0/g, " ");
  }

  function isValidHandle(handle) {
    return typeof handle === "string" && HANDLE.test(handle);
  }

  function productPageUrl(publicDomain, handle) {
    if (!isValidHandle(handle)) throw new Error("invalid handle");
    return "https://" + publicDomain + "/products/" + handle;
  }

  function isAllowedCheckoutUrl(url, myshopifyDomain, publicDomain) {
    var parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      return false;
    }
    if (parsed.protocol !== "https:") return false;
    return parsed.host === myshopifyDomain
      || parsed.host === publicDomain
      || parsed.host === "checkout.shopify.com";
  }

  function pickVariant(variants) {
    if (!Array.isArray(variants)) return null;
    for (var i = 0; i < variants.length; i++) {
      if (variants[i] && variants[i].availableForSale) return variants[i];
    }
    return null;
  }

  function wait(ms) {
    if (!ms) return Promise.resolve();
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function withRetries(fn, attempts, delayMs) {
    var lastError;
    var attempt = 0;
    function run() {
      attempt += 1;
      return Promise.resolve()
        .then(fn)
        .catch(function (error) {
          lastError = error;
          if (attempt >= attempts) throw lastError;
          return wait(delayMs).then(run);
        });
    }
    return run();
  }

  var VARIANT_FIELDS = "id availableForSale quantityAvailable price { amount currencyCode }";
  var PRODUCT_FIELDS = "handle title description featuredImage { url altText } variants(first: 20) { edges { node { " + VARIANT_FIELDS + " } } }";
  var COLLECTION_PRODUCT_FIELDS = PRODUCT_FIELDS;
  var PRODUCT_BY_HANDLE_QUERY = "query ProductByHandle($handle: String!) { product(handle: $handle) { " + PRODUCT_FIELDS + " } }";

  function lookupCollections(handles) {
    var selections = handles.map(function (handle, index) {
      return "c" + index + ": collection(handle: \"" + handle + "\") { handle products(first: 50) { edges { node { " + COLLECTION_PRODUCT_FIELDS + " } } } }";
    });
    return { query: "query CollectionsByHandle { " + selections.join(" ") + " }", variables: {} };
  }

  function nodesForCollections(data, handles) {
    return handles.map(function (handle, index) {
      var node = data && data["c" + index];
      if (!node || node.handle !== handle) return { handle: handle, products: [] };
      var edges = node.products && node.products.edges ? node.products.edges : [];
      return {
        handle: handle,
        products: edges.map(function (edge) { return normalizeProduct(edge.node); })
      };
    });
  }

  var CARD_CART_SVG = '<path d="M6 6h15l-1.5 9h-12z"/><circle cx="9" cy="20" r="1.2" fill="currentColor" stroke="none"/><circle cx="18" cy="20" r="1.2" fill="currentColor" stroke="none"/><path d="M6 6L5 3H2"/>';

  function buildCard(doc, product, rayon, urls) {
    var card = doc.createElement("article");
    card.className = "pcard";
    card.setAttribute("data-handle", product.handle);
    if (rayon) card.setAttribute("data-rayon", rayon);
    var link = doc.createElement("a");
    link.className = "pcard-link";
    link.setAttribute("href", ficheUrl(product.handle, rayon, urls));
    if (typeof product.imageUrl === "string" && product.imageUrl.indexOf("https://") === 0) {
      var img = doc.createElement("img");
      img.src = product.imageUrl;
      img.alt = product.imageAlt || product.title;
      img.loading = "lazy";
      link.appendChild(img);
    }
    var wrap = doc.createElement("span");
    wrap.className = "t";
    var title = doc.createElement("b");
    title.textContent = product.title;
    wrap.appendChild(title);
    var price = doc.createElement("span");
    price.className = "pr";
    var stock = doc.createElement("span");
    stock.className = "stock";
    var variant = pickVariant(product.variants);
    var shown = variant || (product.variants && product.variants[0]);
    if (shown && shown.price) price.textContent = formatPrice(shown.price.amount, shown.price.currencyCode);
    stock.textContent = variant ? "En stock" : "Épuisé";
    wrap.appendChild(price);
    wrap.appendChild(stock);
    link.appendChild(wrap);
    card.appendChild(link);
    var add = doc.createElement("button");
    add.type = "button";
    add.className = "pcard-add";
    add.setAttribute("data-add-cart", "");
    add.setAttribute("data-handle", product.handle);
    add.setAttribute("data-title", product.title);
    if (variant) {
      add.disabled = false;
      add.setAttribute("data-variant-id", variant.id);
      add.setAttribute("data-amount", variant.price.amount);
      add.setAttribute("data-currency", variant.price.currencyCode);
      add.setAttribute("aria-label", "Ajouter " + product.title + " au panier");
    } else {
      add.disabled = true;
      add.setAttribute("aria-disabled", "true");
      add.setAttribute("aria-label", product.title + " indisponible");
    }
    setMaxQtyAttr(add, variant);
    var svg = doc.createElement("svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("aria-hidden", "true");
    if (typeof svg.innerHTML !== "undefined") svg.innerHTML = CARD_CART_SVG;
    add.appendChild(svg);
    card.appendChild(add);
    return card;
  }

  function fillCollectionShelf(shelf, products, urls) {
    var pg = shelf.querySelector(".pg");
    if (!pg || pg.childNodes.length) return;
    var doc = shelf.ownerDocument;
    if (!doc || typeof doc.createElement !== "function") return;
    var rayon = shelf.getAttribute("data-rayon");
    products.forEach(function (product) {
      pg.appendChild(buildCard(doc, product, rayon, urls));
    });
  }

  function lookupByHandles(handles) {
    if (handles.length === 1) {
      return { query: PRODUCT_BY_HANDLE_QUERY, variables: { handle: handles[0] } };
    }
    var selections = handles.map(function (handle, index) {
      return "p" + index + ": product(handle: \"" + handle + "\") { " + PRODUCT_FIELDS + " }";
    });
    return { query: "query ProductsByHandle { " + selections.join(" ") + " }", variables: {} };
  }

  function nodesForHandles(data, handles) {
    if (!data) return [];
    if (handles.length === 1) {
      return data.product && data.product.handle === handles[0] ? [data.product] : [];
    }
    var nodes = [];
    handles.forEach(function (handle, index) {
      var node = data["p" + index];
      if (node && node.handle === handle) nodes.push(node);
    });
    return nodes;
  }

  var CART_MUTATION = "mutation CartCreate($variantId: ID!) { cartCreate(input: { lines: [{ merchandiseId: $variantId, quantity: 1 }] }) { cart { checkoutUrl } userErrors { message } } }";

  var CART_LINES_MUTATION = "mutation CartCreate($lines: [CartLineInput!]!) { cartCreate(input: { lines: $lines }) { cart { checkoutUrl } userErrors { message } } }";

  function paymentLines(lines) {
    return (lines || []).map(function (line) {
      return { merchandiseId: line.variantId, quantity: line.quantity };
    });
  }

  function payLines(config, lines, fetchImpl, gate) {
    if (!gate || gate.busy) return Promise.resolve({ status: "busy" });
    var payload = paymentLines(lines);
    if (!config || !config.myshopifyDomain || !config.storefrontToken || !payload.length) {
      return Promise.resolve({ status: "unavailable" });
    }
    gate.busy = true;
    return Promise.resolve().then(function () {
      return storefront(config, CART_LINES_MUTATION, { lines: payload }, fetchImpl);
    }).then(function (data) {
      var url = checkoutUrlFromCart(data);
      if (!isAllowedCheckoutUrl(url, config.myshopifyDomain, config.publicDomain)) {
        return { status: "unavailable" };
      }
      return { status: "open", url: url };
    }).catch(function (error) {
      if (error && error.message === "userErrors") return { status: "unavailable-item" };
      return { status: "unavailable" };
    }).then(function (result) {
      gate.busy = false;
      return result;
    });
  }

  function normalizeProduct(node) {
    var edges = node.variants && node.variants.edges ? node.variants.edges : [];
    return {
      handle: node.handle,
      title: node.title,
      description: node.description || "",
      imageUrl: node.featuredImage ? node.featuredImage.url : undefined,
      imageAlt: (node.featuredImage && node.featuredImage.altText) || node.title,
      variants: edges.map(function (edge) { return edge.node; })
    };
  }

  function maxQuantityForVariant(variant) {
    if (!variant || !variant.availableForSale) return 0;
    var q = variant.quantityAvailable;
    if (typeof q !== "number" || !Number.isFinite(q) || q < 0) return 99;
    if (q === 0) return 0;
    return Math.min(99, Math.floor(q));
  }

  function limitsForCartLines(config, lines, fetchImpl, delayMs) {
    if (delayMs === undefined) delayMs = 1000;
    var handles = [];
    var seen = {};
    (lines || []).forEach(function (line) {
      if (!line || !isValidHandle(line.handle) || seen[line.handle]) return;
      seen[line.handle] = true;
      handles.push(line.handle);
    });
    if (!handles.length || !config || !config.myshopifyDomain || !config.storefrontToken) {
      return Promise.resolve({});
    }
    var request = lookupByHandles(handles);
    return withRetries(function () {
      return storefront(config, request.query, request.variables, fetchImpl);
    }, 3, delayMs).then(function (data) {
      var limits = {};
      var byHandle = {};
      nodesForHandles(data, handles).forEach(function (node) {
        byHandle[node.handle] = normalizeProduct(node);
      });
      (lines || []).forEach(function (line) {
        var product = byHandle[line.handle];
        if (!product) return;
        var variant = null;
        (product.variants || []).forEach(function (v) {
          if (v.id === line.variantId) variant = v;
        });
        if (!variant) variant = pickVariant(product.variants);
        limits[line.variantId] = maxQuantityForVariant(variant);
      });
      return limits;
    }).catch(function () {
      return {};
    });
  }

  function setMaxQtyAttr(el, variant) {
    if (!el) return;
    var max = maxQuantityForVariant(variant);
    if (variant && max > 0) el.setAttribute("data-max-qty", String(max));
    else el.removeAttribute("data-max-qty");
  }

  function storefront(config, query, variables, fetchImpl) {
    return fetchImpl(
      "https://" + config.myshopifyDomain + "/api/" + config.apiVersion + "/graphql.json",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "X-Shopify-Storefront-Access-Token": config.storefrontToken
        },
        body: JSON.stringify({ query: query, variables: variables })
      }
    ).then(function (response) {
      if (!response.ok) throw new Error("http " + response.status);
      return response.json();
    }).then(function (body) {
      if (!body || !body.data) throw new Error("no data");
      return body.data;
    });
  }

  function checkoutUrlFromCart(data) {
    var payload = data && data.cartCreate;
    if (!payload) throw new Error("no cart");
    if (payload.userErrors && payload.userErrors.length) throw new Error("userErrors");
    if (!payload.cart || !payload.cart.checkoutUrl) throw new Error("no checkout");
    return payload.cart.checkoutUrl;
  }

  function applyProduct(article, product, publicDomain) {
    var titleEl = article.querySelector("h3") || article.querySelector(".t > b") || article.querySelector("h2");
    if (titleEl) titleEl.textContent = product.title;

    if (product.description) {
      var paragraph = article.querySelector("p.lead") || article.querySelector(".body > p");
      if (!paragraph) {
        paragraph = article.ownerDocument.createElement("p");
        var slot = article.querySelector(".t");
        if (slot) slot.insertBefore(paragraph, article.querySelector(".pr"));
      }
      paragraph.textContent = product.description;
      var specs = article.querySelector("ul.specs");
      if (specs) specs.remove();
    }

    var img = article.querySelector("img");
    if (img && typeof product.imageUrl === "string" && product.imageUrl.indexOf("https://") === 0) {
      img.src = product.imageUrl;
      img.alt = product.imageAlt || product.title;
    }

    var variant = pickVariant(product.variants);
    var priceEl = article.querySelector(".tarif") || article.querySelector(".pr");
    var buy = article.querySelector("[data-buy]");
    if (!variant) {
      if (buy) buy.remove();
      if (!article.querySelector(".out")) {
        var badge = article.ownerDocument.createElement("span");
        badge.className = "out";
        badge.textContent = "Épuisé";
        var host = article.querySelector(".t") || article.querySelector(".buyline") || article;
        host.insertBefore(badge, host.firstChild);
      }
      var soon = article.querySelector(".soon");
      if (soon) soon.textContent = "Indisponible";
      return;
    }

    if (priceEl) priceEl.textContent = formatPrice(variant.price.amount, variant.price.currencyCode);
    if (!buy) {
      buy = article.ownerDocument.createElement("a");
      var buyline = article.querySelector(".buyline");
      if (buyline) {
        buy.className = "btn btn-teal";
        buyline.appendChild(buy);
      } else {
        buy.className = "more";
        var small = article.querySelector(".t");
        if (small) small.appendChild(buy);
      }
      buy.textContent = "Commander";
      buy.setAttribute("data-buy", "");
    }
    buy.href = productPageUrl(publicDomain, product.handle);
    buy.setAttribute("data-variant-id", variant.id);
    var out = article.querySelector(".out");
    if (out) out.remove();
    var soonOn = article.querySelector(".soon");
    if (soonOn) soonOn.remove();
  }

  function bindBuy(buy, config, fetchImpl, delayMs, view) {
    if (buy.getAttribute("data-bound") === "1") return;
    buy.setAttribute("data-bound", "1");
    buy.addEventListener("click", function (event) {
      var variantId = buy.getAttribute("data-variant-id");
      if (!variantId || !config.storefrontToken) return;
      event.preventDefault();
      if (buy.getAttribute("data-busy") === "1") return;
      var label = buy.textContent;
      buy.setAttribute("data-busy", "1");
      buy.setAttribute("aria-busy", "true");
      buy.textContent = "Connexion…";
      withRetries(function () {
        return storefront(config, CART_MUTATION, { variantId: variantId }, fetchImpl).then(checkoutUrlFromCart);
      }, 3, delayMs).then(function (url) {
        var dest = isAllowedCheckoutUrl(url, config.myshopifyDomain, config.publicDomain) ? url : buy.href;
        view.location.assign(dest);
      }).catch(function () {
        buy.textContent = label;
        buy.removeAttribute("data-busy");
        buy.removeAttribute("aria-busy");
        view.location.assign(buy.href);
      });
    });
  }

  function loadCatalog(doc, config, fetchImpl, delayMs) {
    if (delayMs === undefined) delayMs = 1000;
    var view = doc.defaultView;
    var articles = Array.prototype.slice.call(doc.querySelectorAll("[data-handle]"));
    articles.forEach(function (article) {
      var handle = article.getAttribute("data-handle");
      var buy = article.querySelector("[data-buy]");
      if (buy && isValidHandle(handle) && config.publicDomain) {
        buy.href = productPageUrl(config.publicDomain, handle);
        bindBuy(buy, config, fetchImpl, delayMs, view);
      }
    });
    if (!config.myshopifyDomain || !config.storefrontToken) return Promise.resolve();
    var handles = [];
    articles.forEach(function (article) {
      var handle = article.getAttribute("data-handle");
      if (isValidHandle(handle)) handles.push(handle);
    });
    if (!handles.length) return Promise.resolve();
    var request = lookupByHandles(handles);
    return withRetries(function () {
      return storefront(config, request.query, request.variables, fetchImpl);
    }, 3, delayMs).then(function (data) {
      var byHandle = {};
      nodesForHandles(data, handles).forEach(function (node) {
        var product = normalizeProduct(node);
        byHandle[product.handle] = product;
      });
      articles.forEach(function (article) {
        var product = byHandle[article.getAttribute("data-handle")];
        if (!product) return;
        applyProduct(article, product, config.publicDomain);
        var buy = article.querySelector("[data-buy]");
        if (buy) bindBuy(buy, config, fetchImpl, delayMs, view);
      });
    }).catch(function () {
      return undefined;
    });
  }

  var RAYONS = {
    couture: "couture.html",
    broderie: "broderie.html",
    patronage: "patronage.html",
    maison: "maison.html"
  };

  function knownRayon(rayon) {
    return typeof rayon === "string" && Object.prototype.hasOwnProperty.call(RAYONS, rayon);
  }

  function parseFicheQuery(search) {
    var raw = typeof search === "string" ? search : "";
    if (raw.charAt(0) === "?") raw = raw.slice(1);
    var params = new URLSearchParams(raw);
    var handle = params.get("handle");
    var rayon = params.get("rayon");
    return {
      handle: isValidHandle(handle) ? handle : null,
      rayon: knownRayon(rayon) ? rayon : null
    };
  }

  function ficheUrl(handle, rayon, urls) {
    if (!isValidHandle(handle)) throw new Error("invalid handle");
    if (urls && urls.fiche) {
      var themed = urls.fiche + handle;
      if (knownRayon(rayon)) themed += "?rayon=" + rayon;
      return themed;
    }
    var url = "produit.html?handle=" + handle;
    if (knownRayon(rayon)) url += "&rayon=" + rayon;
    return url;
  }

  function rayonHref(rayon, urls) {
    if (urls && urls.rayons) {
      if (knownRayon(rayon) && typeof urls.rayons[rayon] === "string") return urls.rayons[rayon];
      return urls.home || "/";
    }
    return knownRayon(rayon) ? RAYONS[rayon] : "index.html";
  }

  function handleFromPath(pathname) {
    var path = typeof pathname === "string" ? pathname : "";
    var marker = "/products/";
    var at = path.lastIndexOf(marker);
    if (at === -1) return null;
    var segment = path.slice(at + marker.length).split("/")[0];
    return isValidHandle(segment) ? segment : null;
  }

  function parseFicheLocation(loc) {
    var search = loc && typeof loc.search === "string" ? loc.search : "";
    var parsed = parseFicheQuery(search);
    var raw = search.charAt(0) === "?" ? search.slice(1) : search;
    if (!parsed.handle && !new URLSearchParams(raw).has("handle")) {
      parsed.handle = handleFromPath(loc && loc.pathname);
    }
    return parsed;
  }

  function applyCard(card, product) {
    var titleEl = card.querySelector(".t > b") || card.querySelector("b");
    if (titleEl) titleEl.textContent = product.title;
    var img = card.querySelector("img");
    if (img && typeof product.imageUrl === "string" && product.imageUrl.indexOf("https://") === 0) {
      img.src = product.imageUrl;
      img.alt = product.imageAlt || product.title;
    }
    var priceEl = card.querySelector(".pr");
    var stockEl = card.querySelector(".stock");
    var variant = pickVariant(product.variants);
    var shown = variant || (product.variants && product.variants[0]);
    if (priceEl && shown && shown.price) {
      priceEl.textContent = formatPrice(shown.price.amount, shown.price.currencyCode);
    }
    if (stockEl) stockEl.textContent = variant ? "En stock" : "Épuisé";
    var add = card.querySelector("[data-add-cart]");
    if (add) {
      add.setAttribute("data-handle", product.handle);
      add.setAttribute("data-title", product.title);
      if (variant) {
        add.disabled = false;
        add.removeAttribute("aria-disabled");
        add.setAttribute("data-variant-id", variant.id);
        add.setAttribute("data-amount", variant.price.amount);
        add.setAttribute("data-currency", variant.price.currencyCode);
        add.setAttribute("aria-label", "Ajouter " + product.title + " au panier");
      } else {
        add.disabled = true;
        add.setAttribute("aria-disabled", "true");
        add.removeAttribute("data-variant-id");
        add.removeAttribute("data-amount");
        add.removeAttribute("data-currency");
        add.setAttribute("aria-label", product.title + " indisponible");
      }
      setMaxQtyAttr(add, variant);
    }
  }

  function setHidden(node, hidden) {
    if (!node) return;
    node.hidden = hidden;
    if (hidden) node.setAttribute("hidden", "");
    else node.removeAttribute("hidden");
  }

  function showExhausted(doc) {
    var fiche = doc.getElementById("fiche");
    var stock = doc.getElementById("fiche-stock");
    var text = doc.getElementById("fiche-text");
    setHidden(doc.getElementById("missing"), true);
    setHidden(doc.getElementById("price-fail"), true);
    setHidden(doc.getElementById("buy"), true);
    setHidden(fiche, false);
    setHidden(doc.getElementById("fiche-title"), true);
    setHidden(doc.getElementById("fiche-price"), true);
    if (text) text.textContent = "";
    if (stock) {
      stock.textContent = "Article épuisé";
      stock.className = "stock out";
    }
    if (fiche) fiche.setAttribute("aria-busy", "false");
    if (doc.title !== undefined) doc.title = "Article épuisé · Danélyz";
  }

  function loadRayon(doc, config, fetchImpl, delayMs) {
    if (delayMs === undefined) delayMs = 1000;
    var cards = Array.prototype.slice.call(doc.querySelectorAll("[data-handle]"));
    cards.forEach(function (card) {
      var handle = card.getAttribute("data-handle");
      var rayon = card.getAttribute("data-rayon");
      var link = card.querySelector(".pcard-link") || card;
      if (isValidHandle(handle)) link.setAttribute("href", ficheUrl(handle, rayon, config.urls));
    });
    var shelves = Array.prototype.slice.call(doc.querySelectorAll("[data-collection]"));
    if (!config.myshopifyDomain || !config.storefrontToken) return Promise.resolve();

    var handles = [];
    cards.forEach(function (card) {
      var handle = card.getAttribute("data-handle");
      if (isValidHandle(handle)) handles.push(handle);
    });
    var collectionHandles = [];
    shelves.forEach(function (shelf) {
      var handle = shelf.getAttribute("data-collection");
      if (isValidHandle(handle)) collectionHandles.push(handle);
    });

    var chain = Promise.resolve();
    if (handles.length) {
      var request = lookupByHandles(handles);
      chain = chain.then(function () {
        return withRetries(function () {
          return storefront(config, request.query, request.variables, fetchImpl);
        }, 3, delayMs);
      }).then(function (data) {
        var byHandle = {};
        nodesForHandles(data, handles).forEach(function (node) {
          var product = normalizeProduct(node);
          byHandle[product.handle] = product;
        });
        cards.forEach(function (card) {
          var product = byHandle[card.getAttribute("data-handle")];
          if (product) applyCard(card, product);
        });
      }).catch(function () { return undefined; });
    }
    if (collectionHandles.length) {
      var collReq = lookupCollections(collectionHandles);
      chain = chain.then(function () {
        return withRetries(function () {
          return storefront(config, collReq.query, collReq.variables, fetchImpl);
        }, 3, delayMs);
      }).then(function (data) {
        var byCollection = {};
        nodesForCollections(data, collectionHandles).forEach(function (entry) {
          byCollection[entry.handle] = entry.products;
        });
        shelves.forEach(function (shelf) {
          var handle = shelf.getAttribute("data-collection");
          var products = byCollection[handle] || [];
          fillCollectionShelf(shelf, products, config.urls);
        });
      }).catch(function () { return undefined; });
    }
    return chain;
  }

  function fillFiche(doc, product, config, fetchImpl, delayMs) {
    var title = doc.getElementById("fiche-title");
    var text = doc.getElementById("fiche-text");
    var price = doc.getElementById("fiche-price");
    var stock = doc.getElementById("fiche-stock");
    var img = doc.getElementById("fiche-img");
    var buy = doc.getElementById("buy");
    if (title) title.textContent = product.title;
    if (text) text.textContent = product.description;
    if (doc.title !== undefined) doc.title = product.title + " · Danélyz";
    if (img && typeof product.imageUrl === "string" && product.imageUrl.indexOf("https://") === 0) {
      img.src = product.imageUrl;
      img.alt = product.imageAlt || product.title;
    }
    var variant = pickVariant(product.variants);
    var shown = variant || (product.variants && product.variants[0]);
    if (price && shown && shown.price) {
      price.textContent = formatPrice(shown.price.amount, shown.price.currencyCode);
    }
    if (stock) {
      stock.textContent = variant ? "En stock" : "Épuisé";
      stock.className = variant ? "stock in" : "stock out";
    }
    if (!variant) {
      setHidden(buy, true);
      setMaxQtyAttr(buy, null);
      return;
    }
    if (buy) {
      setHidden(buy, false);
      buy.textContent = "Ajouter au panier";
      buy.setAttribute("data-handle", product.handle);
      buy.setAttribute("data-variant-id", variant.id);
      buy.setAttribute("data-title", product.title);
      buy.setAttribute("data-amount", variant.price.amount);
      buy.setAttribute("data-currency", variant.price.currencyCode);
      setMaxQtyAttr(buy, variant);
    }
  }

  function loadFiche(doc, loc, config, fetchImpl, delayMs) {
    if (delayMs === undefined) delayMs = 1000;
    var parsed = parseFicheLocation(loc);
    var fiche = doc.getElementById("fiche");
    var back = doc.getElementById("back");
    var missing = doc.getElementById("missing");
    var failed = doc.getElementById("price-fail");
    var buy = doc.getElementById("buy");
    if (back) back.setAttribute("href", rayonHref(parsed.rayon, config.urls));
    if (!parsed.handle) {
      showExhausted(doc);
      return Promise.resolve();
    }
    if (!config.myshopifyDomain || !config.storefrontToken) {
      if (fiche) fiche.setAttribute("aria-busy", "false");
      setHidden(failed, false);
      setHidden(buy, true);
      return Promise.resolve();
    }
    return withRetries(function () {
      return storefront(config, PRODUCT_BY_HANDLE_QUERY, { handle: parsed.handle }, fetchImpl);
    }, 3, delayMs).then(function (data) {
      var nodes = nodesForHandles(data, [parsed.handle]);
      var node = nodes.length ? nodes[0] : null;
      if (!node) {
        showExhausted(doc);
        return;
      }
      fillFiche(doc, normalizeProduct(node), config, fetchImpl, delayMs);
      if (fiche) fiche.setAttribute("aria-busy", "false");
    }).catch(function () {
      if (fiche) fiche.setAttribute("aria-busy", "false");
      setHidden(failed, false);
      setHidden(buy, true);
      if (config.publicDomain) {
        var link = doc.getElementById("shop-link");
        if (link) {
          setHidden(link, false);
          link.setAttribute("href", productPageUrl(config.publicDomain, parsed.handle));
        }
      }
    });
  }

  return {
    formatPrice: formatPrice,
    isValidHandle: isValidHandle,
    productPageUrl: productPageUrl,
    isAllowedCheckoutUrl: isAllowedCheckoutUrl,
    pickVariant: pickVariant,
    withRetries: withRetries,
    normalizeProduct: normalizeProduct,
    maxQuantityForVariant: maxQuantityForVariant,
    limitsForCartLines: limitsForCartLines,
    storefront: storefront,
    checkoutUrlFromCart: checkoutUrlFromCart,
    applyProduct: applyProduct,
    loadCatalog: loadCatalog,
    parseFicheQuery: parseFicheQuery,
    parseFicheLocation: parseFicheLocation,
    ficheUrl: ficheUrl,
    rayonHref: rayonHref,
    applyCard: applyCard,
    buildCard: buildCard,
    fillFiche: fillFiche,
    lookupCollections: lookupCollections,
    nodesForCollections: nodesForCollections,
    fillCollectionShelf: fillCollectionShelf,
    loadRayon: loadRayon,
    loadFiche: loadFiche,
    PRODUCT_BY_HANDLE_QUERY: PRODUCT_BY_HANDLE_QUERY,
    CART_MUTATION: CART_MUTATION,
    paymentLines: paymentLines,
    CART_LINES_MUTATION: CART_LINES_MUTATION,
    payLines: payLines
  };
});
