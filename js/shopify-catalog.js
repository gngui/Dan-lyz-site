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

  var PRODUCTS_QUERY = "query Products($query: String!) { products(first: 50, query: $query) { edges { node { handle title description featuredImage { url altText } variants(first: 20) { edges { node { id availableForSale price { amount currencyCode } } } } } } } }";

  var CART_MUTATION = "mutation CartCreate($variantId: ID!) { cartCreate(input: { lines: [{ merchandiseId: $variantId, quantity: 1 }] }) { cart { checkoutUrl } userErrors { message } } }";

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

  return {
    formatPrice: formatPrice,
    isValidHandle: isValidHandle,
    productPageUrl: productPageUrl,
    isAllowedCheckoutUrl: isAllowedCheckoutUrl,
    pickVariant: pickVariant,
    withRetries: withRetries,
    normalizeProduct: normalizeProduct,
    storefront: storefront,
    checkoutUrlFromCart: checkoutUrlFromCart,
    applyProduct: applyProduct,
    PRODUCTS_QUERY: PRODUCTS_QUERY,
    CART_MUTATION: CART_MUTATION
  };
});
