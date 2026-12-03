var fs = require("fs");

var token = process.env.SHOPIFY_STOREFRONT_TOKEN || "";
if (token.indexOf("shpat_") !== -1 || (token && !/^[a-f0-9]{32}$/i.test(token))) {
  console.error("Jeton Storefront refusé.");
  process.exit(1);
}

var dest = process.argv[2] || "js/shopify-config.js";
var body = [
  "var DanelyzShopifyConfig = {",
  '  myshopifyDomain: "univers-de-danelyz.myshopify.com",',
  '  publicDomain: "danelyz.com",',
  '  storefrontToken: "' + token + '",',
  '  apiVersion: "2026-10"',
  "};",
  ""
].join("\n");

fs.writeFileSync(dest, body);
if (token) console.log("Configuration Shopify écrite.");
else console.log("Configuration écrite sans jeton : les prix déjà dans les pages restent affichés.");
