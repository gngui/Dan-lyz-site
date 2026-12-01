const test = require("node:test");
const assert = require("node:assert/strict");
const shop = require("./shopify-catalog");

test("formatPrice rend les euros en français avec un espace normal", function () {
  assert.equal(shop.formatPrice("24.9", "EUR"), "24,90 €");
  assert.equal(shop.formatPrice(4.05, "EUR"), "4,05 €");
});

test("isValidHandle accepte le tiret et refuse le reste", function () {
  assert.equal(shop.isValidHandle("elna-experience-530"), true);
  assert.equal(shop.isValidHandle("Elna"), false);
  assert.equal(shop.isValidHandle("../admin"), false);
  assert.equal(shop.isValidHandle(""), false);
  assert.equal(shop.isValidHandle("a-"), false);
});

test("productPageUrl reste sur le domaine public", function () {
  assert.equal(
    shop.productPageUrl("boutique.myshopify.com", "kit-coupe-dor"),
    "https://boutique.myshopify.com/products/kit-coupe-dor"
  );
  assert.throws(function () {
    shop.productPageUrl("boutique.myshopify.com", "../admin");
  });
});

test("isAllowedCheckoutUrl n'accepte que les hôtes prévus en https", function () {
  assert.equal(
    shop.isAllowedCheckoutUrl(
      "https://boutique.myshopify.com/cart/c/abc",
      "boutique.myshopify.com",
      "danelyz.com"
    ),
    true
  );
  assert.equal(
    shop.isAllowedCheckoutUrl(
      "https://danelyz.com/checkouts/cn/abc",
      "boutique.myshopify.com",
      "danelyz.com"
    ),
    true
  );
  assert.equal(
    shop.isAllowedCheckoutUrl(
      "https://checkout.shopify.com/pay",
      "boutique.myshopify.com",
      "danelyz.com"
    ),
    true
  );
  assert.equal(
    shop.isAllowedCheckoutUrl(
      "http://boutique.myshopify.com/cart/c/abc",
      "boutique.myshopify.com",
      "danelyz.com"
    ),
    false
  );
  assert.equal(
    shop.isAllowedCheckoutUrl(
      "https://evil.example/cart",
      "boutique.myshopify.com",
      "danelyz.com"
    ),
    false
  );
  assert.equal(shop.isAllowedCheckoutUrl("pas une url", "boutique.myshopify.com", "danelyz.com"), false);
});

test("pickVariant prend le premier variant en vente", function () {
  var variants = [
    { id: "gid://shopify/ProductVariant/1", availableForSale: false, price: { amount: "10.00", currencyCode: "EUR" } },
    { id: "gid://shopify/ProductVariant/2", availableForSale: true, price: { amount: "12.00", currencyCode: "EUR" } },
    { id: "gid://shopify/ProductVariant/3", availableForSale: true, price: { amount: "9.00", currencyCode: "EUR" } }
  ];
  assert.equal(shop.pickVariant(variants).id, "gid://shopify/ProductVariant/2");
  assert.equal(shop.pickVariant([{ id: "x", availableForSale: false, price: { amount: "1", currencyCode: "EUR" } }]), null);
  assert.equal(shop.pickVariant(null), null);
});

test("withRetries s'arrête au troisième échec", async function () {
  var calls = 0;
  await assert.rejects(function () {
    return shop.withRetries(function () {
      calls += 1;
      return Promise.reject(new Error("reseau"));
    }, 3, 0);
  }, /reseau/);
  assert.equal(calls, 3);
});

test("withRetries rend le premier succès", async function () {
  var calls = 0;
  var value = await shop.withRetries(function () {
    calls += 1;
    if (calls < 2) return Promise.reject(new Error("reseau"));
    return Promise.resolve("ok");
  }, 3, 0);
  assert.equal(value, "ok");
  assert.equal(calls, 2);
});
