(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DanelyzCart = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var HANDLE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  var VARIANT = /^gid:\/\/shopify\/ProductVariant\/\S+$/;
  var AMOUNT = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
  var CURRENCY = /^[A-Z]{3}$/;

  function emptyCart() {
    return { v: 1, lines: [] };
  }

  function copyLine(line) {
    return {
      handle: line.handle,
      variantId: line.variantId,
      title: line.title,
      amount: line.amount,
      currencyCode: line.currencyCode,
      quantity: line.quantity
    };
  }

  function cleanLine(line) {
    if (!line) return null;
    var quantity = line.quantity;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) return null;
    if (!HANDLE.test(line.handle)) return null;
    if (typeof line.variantId !== "string" || !VARIANT.test(line.variantId)) return null;
    if (typeof line.title !== "string" || line.title.length === 0) return null;
    if (typeof line.amount !== "string" || !AMOUNT.test(line.amount)) return null;
    if (typeof line.currencyCode !== "string" || !CURRENCY.test(line.currencyCode)) return null;
    return copyLine(line);
  }

  function parseCart(raw) {
    var data = raw;
    if (typeof raw === "string") {
      try { data = JSON.parse(raw); } catch (error) { return emptyCart(); }
    }
    if (!data || data.v !== 1 || !Array.isArray(data.lines)) return emptyCart();
    return { v: 1, lines: data.lines.map(cleanLine).filter(Boolean) };
  }

  function addItem(cart, item) {
    var clean = cleanLine(item);
    if (!clean) return { v: 1, lines: cart.lines.map(copyLine) };
    var lines = cart.lines.map(copyLine);
    if (lines.length && lines[0].currencyCode !== clean.currencyCode) return { v: 1, lines: lines };
    var found = false;
    lines.forEach(function (line) {
      if (line.variantId === clean.variantId) {
        line.quantity = Math.min(99, line.quantity + clean.quantity);
        found = true;
      }
    });
    if (!found) lines.push(clean);
    return { v: 1, lines: lines };
  }

  function setQuantity(cart, variantId, quantity) {
    var lines = [];
    cart.lines.forEach(function (line) {
      if (line.variantId !== variantId) {
        lines.push(copyLine(line));
        return;
      }
      if (!Number.isInteger(quantity) || quantity < 1) return;
      var next = copyLine(line);
      next.quantity = Math.min(99, quantity);
      lines.push(next);
    });
    return { v: 1, lines: lines };
  }

  function cartCents(cart) {
    return cart.lines.reduce(function (sum, line) {
      return sum + Math.round(Number(line.amount) * 100) * line.quantity;
    }, 0);
  }

  function formatPrice(amount, currencyCode) {
    var formatted = new Intl.NumberFormat("fr-FR", { style: "currency", currency: currencyCode }).format(Number(amount));
    return formatted.replace(/\u202f/g, " ").replace(/\u00a0/g, " ");
  }

  function cartSummary(cart) {
    var count = cart.lines.reduce(function (sum, line) { return sum + line.quantity; }, 0);
    var noun = count === 1 ? "1 article" : count + " articles";
    var currency = cart.lines.length ? cart.lines[0].currencyCode : "EUR";
    return noun + " · " + formatPrice(cartCents(cart) / 100, currency);
  }

  var PAY_FAIL = "Le paiement ne s'ouvre pas pour le moment.";
  var PAY_ITEM = "Un article n'est plus disponible.";
  var STORAGE_NOTE = "Le panier sera vide en changeant de page.";

  function safeStorage(win) {
    try {
      return win.localStorage;
    } catch (error) {
      return null;
    }
  }

  function readCart(storage) {
    if (!storage) return { cart: emptyCart(), storageNote: true };
    try {
      return { cart: parseCart(storage.getItem("danelyz.cart")), storageNote: false };
    } catch (error) {
      return { cart: emptyCart(), storageNote: true };
    }
  }

  function writeCart(storage, cart) {
    if (!storage) return true;
    try {
      storage.setItem("danelyz.cart", JSON.stringify(cart));
      return false;
    } catch (error) {
      return true;
    }
  }

  function barModel(stored, ui) {
    if (!stored.lines.length) return { hidden: true };
    return {
      hidden: false,
      summary: cartSummary(stored),
      summaryLabel: ui.open ? "Fermer le panier" : "Voir le panier",
      payLabel: ui.paying ? "Connexion…" : "Payer",
      payBusy: ui.paying === true,
      alert: ui.alert || "",
      storageNote: ui.storageNote ? STORAGE_NOTE : "",
      lines: stored.lines.map(function (line) {
        return {
          variantId: line.variantId,
          title: line.title,
          price: formatPrice(line.amount, line.currencyCode),
          quantity: line.quantity,
          plusDisabled: line.quantity >= 99
        };
      })
    };
  }

  function paymentFollowUp(stored, result) {
    var status = result && result.status;
    return {
      cart: stored,
      assignUrl: status === "open" ? result.url : "",
      alert: status === "unavailable-item" ? PAY_ITEM : (status === "open" || status === "busy" ? "" : PAY_FAIL)
    };
  }

  function mount(doc, storage, config, fetchImpl, assign) {
    var read = readCart(storage);
    var state = { cart: read.cart, open: false, paying: false, alert: "", storageNote: read.storageNote };
    var gate = { busy: false };
    var live = doc.getElementById("cart-live");
    if (!live) {
      live = doc.createElement("span");
      live.id = "cart-live";
      live.setAttribute("aria-live", "polite");
      doc.body.appendChild(live);
    }

    function persist() {
      if (writeCart(storage, state.cart)) state.storageNote = true;
    }

    function draw(focus, focusVariant) {
      var old = doc.getElementById("cart-bar");
      if (old) old.remove();
      var model = barModel(state.cart, state);
      var count = state.cart.lines.reduce(function (sum, line) { return sum + line.quantity; }, 0);
      live.textContent = count === 1 ? "1 article" : count + " articles";
      if (model.hidden) {
        if (focus) {
          var emptyTarget = doc.getElementById("buy") || doc.querySelector("main");
          if (emptyTarget) {
            if (emptyTarget.tagName === "MAIN") emptyTarget.tabIndex = -1;
            emptyTarget.focus();
          }
        }
        return;
      }
      var bar = doc.createElement("div");
      bar.id = "cart-bar";
      if (model.storageNote) {
        var note = doc.createElement("p");
        note.textContent = model.storageNote;
        bar.appendChild(note);
      }
      if (state.open) {
        var sheet = doc.createElement("div");
        sheet.id = "cart-sheet";
        var title = doc.createElement("h2");
        title.id = "cart-title";
        title.tabIndex = -1;
        title.textContent = "Votre panier";
        sheet.appendChild(title);
        model.lines.forEach(function (line, index) {
          var row = doc.createElement("div");
          var name = doc.createElement("span");
          name.textContent = line.title + " · " + line.price;
          var minus = doc.createElement("button");
          minus.type = "button";
          minus.id = "cart-minus-" + index;
          minus.textContent = "−";
          minus.setAttribute("aria-label", "Diminuer " + line.title);
          minus.addEventListener("click", function () {
            state.cart = setQuantity(state.cart, line.variantId, line.quantity - 1);
            state.alert = "";
            persist();
            draw(minus.id, line.variantId);
          });
          var qty = doc.createElement("span");
          qty.textContent = String(line.quantity);
          var plus = doc.createElement("button");
          plus.type = "button";
          plus.id = "cart-plus-" + index;
          plus.textContent = "+";
          plus.setAttribute("aria-label", "Augmenter " + line.title);
          if (line.plusDisabled) plus.setAttribute("aria-disabled", "true");
          plus.addEventListener("click", function () {
            if (line.plusDisabled) return;
            state.cart = setQuantity(state.cart, line.variantId, line.quantity + 1);
            state.alert = "";
            persist();
            draw(plus.id, line.variantId);
          });
          row.appendChild(name);
          row.appendChild(minus);
          row.appendChild(qty);
          row.appendChild(plus);
          sheet.appendChild(row);
        });
        if (model.alert) {
          var alert = doc.createElement("p");
          alert.setAttribute("role", "alert");
          alert.textContent = model.alert;
          sheet.appendChild(alert);
        }
        bar.appendChild(sheet);
      }
      var summary = doc.createElement("div");
      summary.id = "cart-summary";
      var toggle = doc.createElement("button");
      toggle.type = "button";
      toggle.id = "cart-toggle";
      toggle.textContent = model.summary;
      toggle.setAttribute("aria-label", model.summaryLabel);
      toggle.setAttribute("aria-expanded", state.open ? "true" : "false");
      toggle.addEventListener("click", function () {
        state.open = !state.open;
        draw(state.open ? "title" : "toggle");
      });
      var pay = doc.createElement("button");
      pay.type = "button";
      pay.id = "cart-pay";
      pay.textContent = model.payLabel;
      if (model.payBusy) pay.setAttribute("aria-busy", "true");
      pay.addEventListener("click", function () {
        if (state.paying) return;
        state.paying = true;
        state.open = true;
        draw("");
        var payer = globalThis.DanelyzShopify && globalThis.DanelyzShopify.payLines;
        var pending = payer
          ? payer(config, state.cart.lines, fetchImpl, gate)
          : Promise.resolve({ status: "unavailable" });
        pending.then(function (result) {
          var follow = paymentFollowUp(state.cart, result);
          state.cart = follow.cart;
          state.alert = follow.alert;
          state.paying = false;
          draw("");
          if (follow.assignUrl) assign(follow.assignUrl);
        });
      });
      summary.appendChild(toggle);
      summary.appendChild(pay);
      bar.appendChild(summary);
      doc.body.appendChild(bar);
      if (focus === "title" && doc.getElementById("cart-title")) doc.getElementById("cart-title").focus();
      if (focus === "toggle" && doc.getElementById("cart-toggle")) doc.getElementById("cart-toggle").focus();
      if (focus && focus !== "title" && focus !== "toggle") {
        var lineRemains = state.cart.lines.some(function (line) { return line.variantId === focusVariant; });
        var target = (lineRemains && doc.getElementById(focus)) || doc.getElementById("cart-toggle");
        if (target) target.focus();
      }
    }

    doc.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && state.open) {
        state.open = false;
        draw("toggle");
      }
    });
    var buy = doc.getElementById("buy");
    if (buy) {
      buy.addEventListener("click", function (event) {
        if (event && event.preventDefault) event.preventDefault();
        state.cart = addItem(state.cart, {
          handle: buy.getAttribute("data-handle"),
          variantId: buy.getAttribute("data-variant-id"),
          title: buy.getAttribute("data-title"),
          amount: buy.getAttribute("data-amount"),
          currencyCode: buy.getAttribute("data-currency"),
          quantity: 1
        });
        state.open = true;
        persist();
        draw("title");
      });
    }
    draw("");
  }

  return {
    emptyCart: emptyCart,
    parseCart: parseCart,
    addItem: addItem,
    setQuantity: setQuantity,
    cartCents: cartCents,
    cartSummary: cartSummary,
    safeStorage: safeStorage,
    readCart: readCart,
    writeCart: writeCart,
    barModel: barModel,
    paymentFollowUp: paymentFollowUp,
    mount: mount
  };
});
