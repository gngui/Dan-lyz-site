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
    var out = {
      handle: line.handle,
      variantId: line.variantId,
      title: line.title,
      amount: line.amount,
      currencyCode: line.currencyCode,
      quantity: line.quantity
    };
    if (typeof line.maxQty === "number" && Number.isFinite(line.maxQty) && line.maxQty >= 0) {
      out.maxQty = Math.min(99, Math.floor(line.maxQty));
    }
    return out;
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

  function mergeMaxMaps(base, overlay) {
    var out = {};
    var key;
    if (base) {
      for (key in base) {
        if (Object.prototype.hasOwnProperty.call(base, key)) out[key] = resolveMaxQty(base[key]);
      }
    }
    if (overlay) {
      for (key in overlay) {
        if (!Object.prototype.hasOwnProperty.call(overlay, key)) continue;
        var next = resolveMaxQty(overlay[key]);
        out[key] = Object.prototype.hasOwnProperty.call(out, key) ? Math.min(out[key], next) : next;
      }
    }
    return out;
  }

  function maxMapFromCart(cart) {
    var map = {};
    (cart && cart.lines ? cart.lines : []).forEach(function (line) {
      if (!line || !line.variantId) return;
      if (typeof line.maxQty !== "number" || !Number.isFinite(line.maxQty) || line.maxQty < 0) return;
      map[line.variantId] = resolveMaxQty(line.maxQty);
    });
    return map;
  }

  function parseCart(raw) {
    var data = raw;
    if (typeof raw === "string") {
      try { data = JSON.parse(raw); } catch (error) { return emptyCart(); }
    }
    if (!data || data.v !== 1 || !Array.isArray(data.lines)) return emptyCart();
    return { v: 1, lines: data.lines.map(cleanLine).filter(Boolean) };
  }

  function resolveMaxQty(maxQty) {
    if (typeof maxQty !== "number" || !Number.isFinite(maxQty) || maxQty < 0) return 99;
    return Math.min(99, Math.floor(maxQty));
  }

  function addItem(cart, item) {
    var clean = cleanLine(item);
    if (!clean) return { v: 1, lines: cart.lines.map(copyLine) };
    var maxQty = resolveMaxQty(item && item.maxQty);
    if (maxQty === 0) return { v: 1, lines: cart.lines.map(copyLine) };
    var knownMax = typeof (item && item.maxQty) === "number" && Number.isFinite(item.maxQty);
    if (knownMax) clean.maxQty = maxQty;
    var lines = cart.lines.map(copyLine);
    if (lines.length && lines[0].currencyCode !== clean.currencyCode) return { v: 1, lines: lines };
    var found = false;
    lines.forEach(function (line) {
      if (line.variantId === clean.variantId) {
        if (knownMax) {
          line.maxQty = typeof line.maxQty === "number"
            ? Math.min(resolveMaxQty(line.maxQty), maxQty)
            : maxQty;
        }
        var cap = typeof line.maxQty === "number" ? resolveMaxQty(line.maxQty) : maxQty;
        line.quantity = Math.min(cap, line.quantity + clean.quantity);
        found = true;
      }
    });
    if (!found) {
      clean.quantity = Math.min(maxQty, clean.quantity);
      if (clean.quantity >= 1) lines.push(clean);
    }
    return { v: 1, lines: lines };
  }

  function setQuantity(cart, variantId, quantity, maxQty) {
    var knownMax = typeof maxQty === "number" && Number.isFinite(maxQty);
    var lines = [];
    cart.lines.forEach(function (line) {
      if (line.variantId !== variantId) {
        lines.push(copyLine(line));
        return;
      }
      if (!Number.isInteger(quantity) || quantity < 1) return;
      var next = copyLine(line);
      if (knownMax) {
        next.maxQty = typeof next.maxQty === "number"
          ? Math.min(resolveMaxQty(next.maxQty), resolveMaxQty(maxQty))
          : resolveMaxQty(maxQty);
      }
      var cap = typeof next.maxQty === "number" ? resolveMaxQty(next.maxQty)
        : (knownMax ? resolveMaxQty(maxQty) : 99);
      if (knownMax) cap = Math.min(cap, resolveMaxQty(maxQty));
      next.quantity = Math.min(cap, quantity);
      if (next.quantity < 1) return;
      lines.push(next);
    });
    return { v: 1, lines: lines };
  }

  function clampCartToMax(cart, maxByVariantId) {
    var map = maxByVariantId || {};
    var adjusted = false;
    var lines = [];
    cart.lines.forEach(function (line) {
      if (!Object.prototype.hasOwnProperty.call(map, line.variantId)) {
        lines.push(copyLine(line));
        return;
      }
      var max = resolveMaxQty(map[line.variantId]);
      if (max === 0) {
        adjusted = true;
        return;
      }
      if (line.quantity > max) {
        adjusted = true;
        var next = copyLine(line);
        next.quantity = max;
        lines.push(next);
        return;
      }
      lines.push(copyLine(line));
    });
    return { cart: { v: 1, lines: lines }, adjusted: adjusted };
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

  function cartTotalLabel(stored) {
    var currency = stored.lines.length ? stored.lines[0].currencyCode : "EUR";
    return formatPrice(cartCents(stored) / 100, currency);
  }

  function cartPieceCount(stored) {
    return stored.lines.reduce(function (sum, line) { return sum + line.quantity; }, 0);
  }

  function cartSummary(cart) {
    var count = cartPieceCount(cart);
    var noun = count === 1 ? "1 article" : count + " articles";
    return noun + " · " + cartTotalLabel(cart);
  }

  var PAY_FAIL = "Le paiement ne s'ouvre pas pour le moment.";
  var PAY_ITEM = "Un article n'est plus disponible.";
  var STORAGE_NOTE = "Le panier sera vide en changeant de page.";
  var STOCK_ADJUST = "Quantité ajustée au stock.";
  var STOCK_SHORT = "Stock insuffisant.";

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

  function pageModel(stored, ui) {
    if (!stored.lines.length) {
      return {
        empty: true,
        payLabel: ui.paying ? "Connexion…" : "Payer",
        payBusy: ui.paying === true,
        alert: ui.alert || "",
        storageNote: ui.storageNote ? STORAGE_NOTE : "",
        total: formatPrice("0", "EUR"),
        lines: []
      };
    }
    return {
      empty: false,
      payLabel: ui.paying ? "Connexion…" : "Payer",
      payBusy: ui.paying === true,
      alert: ui.alert || "",
      storageNote: ui.storageNote ? STORAGE_NOTE : "",
      total: cartTotalLabel(stored),
      lines: stored.lines.map(function (line) {
        var cap = 99;
        if (typeof line.maxQty === "number" && Number.isFinite(line.maxQty)) {
          cap = resolveMaxQty(line.maxQty);
        }
        if (ui.maxByVariantId && Object.prototype.hasOwnProperty.call(ui.maxByVariantId, line.variantId)) {
          cap = Math.min(cap, resolveMaxQty(ui.maxByVariantId[line.variantId]));
        }
        return {
          variantId: line.variantId,
          title: line.title,
          price: formatPrice(line.amount, line.currencyCode),
          quantity: line.quantity,
          plusDisabled: line.quantity >= cap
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

  function clearChildren(node) {
    while (node.children.length) node.children[0].remove();
  }

  function quantityForVariant(cart, variantId) {
    var quantity = 0;
    cart.lines.forEach(function (line) {
      if (line.variantId === variantId) quantity = line.quantity;
    });
    return quantity;
  }

  function mount(doc, storage, config, fetchImpl, assign) {
    var read = readCart(storage);
    var state = {
      cart: read.cart,
      paying: false,
      alert: "",
      storageNote: read.storageNote,
      maxByVariantId: {}
    };
    var gate = { busy: false };
    var live = doc.getElementById("cart-live");
    if (!live) {
      live = doc.createElement("span");
      live.id = "cart-live";
      live.setAttribute("aria-live", "polite");
      doc.body.appendChild(live);
    }
    var page = doc.getElementById("cart-page");

    function persist() {
      if (writeCart(storage, state.cart)) state.storageNote = true;
    }

    function syncIcon() {
      var count = cartPieceCount(state.cart);
      live.textContent = count === 1 ? "1 article" : count + " articles";
      var badge = doc.getElementById("cart-count");
      var link = doc.getElementById("cart-link");
      if (badge) {
        badge.textContent = String(count);
        badge.hidden = count === 0;
      }
      if (link) {
        link.setAttribute(
          "aria-label",
          count === 0 ? "Panier vide" : (count === 1 ? "Panier, 1 article" : "Panier, " + count + " articles")
        );
      }
    }

    function pay() {
      if (state.paying) return;
      state.paying = true;
      drawPage("");
      var payer = globalThis.DanelyzShopify && globalThis.DanelyzShopify.payLines;
      var pending = payer
        ? payer(config, state.cart.lines, fetchImpl, gate)
        : Promise.resolve({ status: "unavailable" });
      pending.then(function (result) {
        var follow = paymentFollowUp(state.cart, result);
        state.cart = follow.cart;
        state.alert = follow.alert;
        state.paying = false;
        syncIcon();
        drawPage("");
        if (follow.assignUrl) assign(follow.assignUrl);
      });
    }

    function drawPage(focus, focusVariant) {
      if (!page) return;
      clearChildren(page);
      var model = pageModel(state.cart, state);
      if (model.empty) {
        var emptyMsg = doc.createElement("p");
        emptyMsg.className = "cart-empty";
        emptyMsg.textContent = "Votre panier est vide.";
        page.appendChild(emptyMsg);
        var home = doc.createElement("a");
        home.href = config && config.urls ? "/" : "index.html";
        home.textContent = "Retour à l'accueil";
        page.appendChild(home);
        if (model.alert) {
          var emptyAlert = doc.createElement("p");
          emptyAlert.setAttribute("role", "alert");
          emptyAlert.textContent = model.alert;
          page.appendChild(emptyAlert);
        }
        if (focus) {
          var emptyTarget = doc.getElementById("buy") || doc.querySelector("main");
          if (emptyTarget) {
            if (emptyTarget.tagName === "MAIN") emptyTarget.tabIndex = -1;
            emptyTarget.focus();
          }
        }
        return;
      }
      var title = doc.createElement("h2");
      title.id = "cart-title";
      title.tabIndex = -1;
      title.textContent = "Votre panier";
      page.appendChild(title);
      model.lines.forEach(function (line, index) {
        var row = doc.createElement("div");
        row.className = "cart-line";
        var meta = doc.createElement("span");
        var name = doc.createElement("span");
        name.textContent = line.title;
        var unitPrice = doc.createElement("span");
        unitPrice.textContent = " · " + line.price;
        meta.appendChild(name);
        meta.appendChild(unitPrice);
        var minus = doc.createElement("button");
        minus.type = "button";
        minus.id = "cart-minus-" + index;
        minus.textContent = "−";
        minus.setAttribute("aria-label", "Diminuer " + line.title);
        minus.addEventListener("click", function () {
          state.cart = setQuantity(state.cart, line.variantId, line.quantity - 1);
          state.alert = "";
          persist();
          syncIcon();
          drawPage(minus.id, line.variantId);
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
          function bump(max) {
            if (typeof max === "number" && Number.isFinite(max)) {
              if (!state.maxByVariantId) state.maxByVariantId = {};
              state.maxByVariantId[line.variantId] = max;
            }
            var modelLine = pageModel(state.cart, state).lines.filter(function (l) {
              return l.variantId === line.variantId;
            })[0];
            if (modelLine && modelLine.plusDisabled) {
              state.alert = STOCK_SHORT;
              if (live) live.textContent = STOCK_SHORT;
              drawPage(plus.id, line.variantId);
              return;
            }
            state.cart = setQuantity(state.cart, line.variantId, line.quantity + 1, max);
            state.alert = "";
            persist();
            syncIcon();
            drawPage(plus.id, line.variantId);
          }
          var stored = state.cart.lines.filter(function (l) { return l.variantId === line.variantId; })[0];
          var max = state.maxByVariantId ? state.maxByVariantId[line.variantId] : undefined;
          if (typeof max !== "number" && stored && typeof stored.maxQty === "number") {
            max = stored.maxQty;
          }
          if (typeof max === "number" && Number.isFinite(max)) {
            bump(max);
            return;
          }
          var resolver = globalThis.DanelyzShopify && globalThis.DanelyzShopify.maxQtyForVariant;
          var handle = stored && stored.handle;
          if (!resolver || !handle) {
            bump(max);
            return;
          }
          resolver(config, handle, line.variantId, fetchImpl).then(bump);
        });
        row.appendChild(meta);
        row.appendChild(minus);
        row.appendChild(qty);
        row.appendChild(plus);
        page.appendChild(row);
      });
      var total = doc.createElement("p");
      total.className = "cart-total";
      total.textContent = "Total : " + model.total;
      page.appendChild(total);
      if (model.storageNote) {
        var note = doc.createElement("p");
        note.textContent = model.storageNote;
        page.appendChild(note);
      }
      if (model.alert) {
        var alert = doc.createElement("p");
        alert.setAttribute("role", "alert");
        alert.textContent = model.alert;
        page.appendChild(alert);
      }
      var actions = doc.createElement("div");
      actions.className = "cart-actions";
      var payBtn = doc.createElement("button");
      payBtn.type = "button";
      payBtn.id = "cart-pay";
      payBtn.className = "btn btn-gold";
      payBtn.textContent = model.payLabel;
      if (model.payBusy) payBtn.setAttribute("aria-busy", "true");
      payBtn.addEventListener("click", pay);
      actions.appendChild(payBtn);
      page.appendChild(actions);
      if (focus === "title" && doc.getElementById("cart-title")) doc.getElementById("cart-title").focus();
      if (focus && focus !== "title") {
        var lineRemains = state.cart.lines.some(function (line) { return line.variantId === focusVariant; });
        var target = (lineRemains && doc.getElementById(focus)) || doc.getElementById("cart-pay");
        if (target) target.focus();
      }
    }

    function refresh(focus, focusVariant) {
      syncIcon();
      drawPage(focus, focusVariant);
    }

    function applyAddFromButton(btn, line) {
      var before = quantityForVariant(state.cart, line.variantId);
      state.cart = addItem(state.cart, line);
      var after = quantityForVariant(state.cart, line.variantId);
      var capped = typeof line.maxQty === "number" && Number.isFinite(line.maxQty) &&
        before >= resolveMaxQty(line.maxQty) && after === before;
      state.alert = capped ? STOCK_SHORT : "";
      persist();
      refresh("");
      if (capped) {
        if (live) live.textContent = STOCK_SHORT;
        return;
      }
      flashAdded(btn);
    }

    function tryAddFromButton(btn) {
      var line = lineFromAddButton(btn);
      var known = typeof line.maxQty === "number" && Number.isFinite(line.maxQty);
      var resolver = globalThis.DanelyzShopify && globalThis.DanelyzShopify.maxQtyForVariant;
      if (known || !resolver || !line.handle || !line.variantId) {
        applyAddFromButton(btn, line);
        return;
      }
      resolver(config, line.handle, line.variantId, fetchImpl).then(function (max) {
        if (typeof max === "number" && Number.isFinite(max)) {
          line.maxQty = max;
          btn.setAttribute("data-max-qty", String(max));
        }
        applyAddFromButton(btn, line);
      });
    }

    var ADD_FEEDBACK_MS = 1500;

    function lineFromAddButton(btn) {
      var maxRaw = btn.getAttribute("data-max-qty");
      var maxQty = maxRaw != null && maxRaw !== "" ? Number(maxRaw) : undefined;
      return {
        handle: btn.getAttribute("data-handle"),
        variantId: btn.getAttribute("data-variant-id"),
        title: btn.getAttribute("data-title"),
        amount: btn.getAttribute("data-amount"),
        currencyCode: btn.getAttribute("data-currency"),
        quantity: 1,
        maxQty: maxQty
      };
    }

    function flashAdded(btn) {
      if (!btn) return;
      if (btn.classList && btn.classList.add) btn.classList.add("is-added");
      else btn.className = ((btn.className || "") + " is-added").trim();
      var prevLabel = btn.getAttribute("aria-label") || "";
      var prevText = btn.id === "buy" ? (btn.textContent || "") : "";
      btn.setAttribute("aria-label", "Ajouté");
      if (prevText) btn.textContent = "Ajouté";
      if (live) live.textContent = "Article ajouté";
      var reduce = false;
      try {
        reduce = doc.defaultView && doc.defaultView.matchMedia &&
          doc.defaultView.matchMedia("(prefers-reduced-motion: reduce)").matches;
      } catch (error) {}
      var ms = reduce ? 0 : ADD_FEEDBACK_MS;
      setTimeout(function () {
        if (btn.classList && btn.classList.remove) btn.classList.remove("is-added");
        else btn.className = String(btn.className || "").replace(/\bis-added\b/g, "").replace(/\s+/g, " ").trim();
        if (prevLabel) btn.setAttribute("aria-label", prevLabel);
        if (prevText) btn.textContent = prevText;
        if (live && live.textContent === "Article ajouté") live.textContent = "";
      }, ms);
    }

    var buy = doc.getElementById("buy");
    if (buy) {
      buy.addEventListener("click", function (event) {
        if (event && event.preventDefault) event.preventDefault();
        tryAddFromButton(buy);
      });
    }

    doc.addEventListener("click", function (event) {
      var t = event && event.target;
      while (t && t !== doc && !(t.getAttribute && t.getAttribute("data-add-cart") !== null)) {
        t = t.parentNode;
      }
      if (!t || t === doc) return;
      if (t.disabled || t.getAttribute("aria-disabled") === "true") return;
      if (!t.getAttribute("data-variant-id")) return;
      if (event && event.preventDefault) event.preventDefault();
      tryAddFromButton(t);
    });

    refresh("");

    if (page) {
      state.maxByVariantId = maxMapFromCart(state.cart);
      var early = clampCartToMax(state.cart, state.maxByVariantId);
      if (early.adjusted) {
        state.cart = early.cart;
        state.alert = STOCK_ADJUST;
        persist();
        syncIcon();
        drawPage("");
      }
      var capsPromise = (globalThis.DanelyzShopify && globalThis.DanelyzShopify.limitsForCartLines)
        ? globalThis.DanelyzShopify.limitsForCartLines(config, state.cart.lines, fetchImpl)
        : Promise.resolve({});
      capsPromise.then(function (maxByVariantId) {
        state.maxByVariantId = mergeMaxMaps(maxMapFromCart(state.cart), maxByVariantId || {});
        var clamped = clampCartToMax(state.cart, state.maxByVariantId);
        if (clamped.adjusted) {
          state.cart = clamped.cart;
          state.alert = STOCK_ADJUST;
          persist();
        }
        // Réécrit maxQty sur les lignes pour les prochains + sans API
        state.cart = {
          v: 1,
          lines: state.cart.lines.map(function (line) {
            var next = copyLine(line);
            if (Object.prototype.hasOwnProperty.call(state.maxByVariantId, line.variantId)) {
              next.maxQty = resolveMaxQty(state.maxByVariantId[line.variantId]);
            }
            return next;
          })
        };
        persist();
        syncIcon();
        drawPage("");
      });
    }
  }

  return {
    emptyCart: emptyCart,
    parseCart: parseCart,
    addItem: addItem,
    setQuantity: setQuantity,
    clampCartToMax: clampCartToMax,
    mergeMaxMaps: mergeMaxMaps,
    maxMapFromCart: maxMapFromCart,
    cartCents: cartCents,
    cartSummary: cartSummary,
    safeStorage: safeStorage,
    readCart: readCart,
    writeCart: writeCart,
    pageModel: pageModel,
    paymentFollowUp: paymentFollowUp,
    mount: mount
  };
});
