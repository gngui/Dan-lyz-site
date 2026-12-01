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

  return {
    formatPrice: formatPrice,
    isValidHandle: isValidHandle,
    productPageUrl: productPageUrl,
    isAllowedCheckoutUrl: isAllowedCheckoutUrl,
    pickVariant: pickVariant,
    withRetries: withRetries
  };
});
