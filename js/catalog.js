// Catálogo público da i3d.sc.
// Lê SOMENTE a view pública catalog_products (colunas seguras, published=true).
// Carrinho adaptado da lógica do repo catalogo3d (js/carrinho.js): persistência
// em localStorage, lista de itens, total e checkout via WhatsApp — aqui com
// quantidade agrupada, remover/ajustar item e renderização sem innerHTML de dados.
(function () {
  "use strict";
  var CFG = window.I3D_CONFIG || {};
  var DEMO = /[?&]demo=1\b/.test(location.search);
  var CART_KEY = "i3dsc_cart_v1";

  var state = { products: [], category: "Todas", query: "", cart: loadCart() };

  function $(id) { return document.getElementById(id); }
  function money(v) {
    return "R$ " + (parseFloat(v) || 0).toFixed(2).replace(".", ",");
  }
  function priceLabel(p) {
    var base = money(p.price);
    return p.availability === "pronta_entrega" ? base : "a partir de " + base;
  }
  function availabilityLabel(p) {
    return p.availability === "pronta_entrega" ? "Pronta entrega" : "Sob encomenda";
  }
  function whatsappUrl(text) {
    return "https://wa.me/" + CFG.WHATSAPP_NUMBER + "?text=" + encodeURIComponent(text);
  }

  // Fotos: aceita data:image, https, JSON de caminhos ou nome de arquivo no bucket público.
  function onePhotoUrl(value) {
    if (!value || typeof value !== "string") return null;
    if (value.indexOf("data:image/") === 0 || value.indexOf("https://") === 0) return value;
    if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
    return CFG.SUPABASE_URL + "/storage/v1/object/public/product-photos/" +
      value.split("/").map(encodeURIComponent).join("/");
  }
  function photoUrls(photo) {
    if (!photo || typeof photo !== "string") return [];
    var values = [photo];
    if (photo.charAt(0) === "[") {
      try { values = JSON.parse(photo); } catch (e) { return []; }
      if (!Array.isArray(values)) return [];
    }
    return values.map(onePhotoUrl).filter(Boolean);
  }
  function photoUrl(photo) {
    var urls = photoUrls(photo);
    return urls.length ? urls[0] : null;
  }

  // ---- Carrinho (adaptado do catalogo3d) -----------------------------------
  function loadCart() {
    try {
      var raw = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      if (!Array.isArray(raw)) return [];
      return raw.filter(function (i) {
        return i && i.id != null && i.name && isFinite(parseFloat(i.price)) && parseInt(i.qty, 10) > 0;
      }).map(function (i) {
        return { id: String(i.id), name: String(i.name), price: parseFloat(i.price) || 0,
                 availability: i.availability || "sob_encomenda", qty: parseInt(i.qty, 10) };
      });
    } catch (e) { return []; }
  }
  function saveCart() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); } catch (e) {}
  }
  function cartTotalQty() {
    return state.cart.reduce(function (s, i) { return s + i.qty; }, 0);
  }
  function cartTotal() {
    return state.cart.reduce(function (s, i) { return s + i.price * i.qty; }, 0);
  }
  function addToCart(p) {
    var found = state.cart.find(function (i) { return i.id === String(p.id); });
    if (found) found.qty += 1;
    else state.cart.push({ id: String(p.id), name: p.name, price: parseFloat(p.price) || 0,
                           availability: p.availability || "sob_encomenda", qty: 1 });
    saveCart(); renderCart(); toast(p.name + " adicionado ao pedido");
  }
  function setQty(id, qty) {
    var item = state.cart.find(function (i) { return i.id === id; });
    if (!item) return;
    item.qty = qty;
    if (item.qty <= 0) state.cart = state.cart.filter(function (i) { return i.id !== id; });
    saveCart(); renderCart();
  }
  function clearCart() { state.cart = []; saveCart(); renderCart(); }

  function orderLines() {
    return state.cart.map(function (i) {
      var prefix = i.availability === "pronta_entrega" ? "" : "a partir de ";
      return "• " + i.qty + "x " + i.name + " — " + prefix + money(i.price * i.qty);
    });
  }
  function checkout() {
    if (!state.cart.length) { toast("Seu pedido está vazio"); return; }
    var hasCustom = state.cart.some(function (i) { return i.availability !== "pronta_entrega"; });
    var lines = ["Olá! Quero fazer um pedido na i3d.sc:", ""].concat(orderLines());
    lines.push("", "Total: " + (hasCustom ? "a partir de " : "") + money(cartTotal()));
    if (hasCustom) lines.push("(peças sob encomenda: valor final conforme tamanho e cores)");
    window.open(whatsappUrl(lines.join("\n")), "_blank", "noopener");
  }
  function buyNow(p) {
    var text = "Olá! Tenho interesse nesta peça da i3d.sc:\n\n• " + p.name +
      (p.size_text ? " (" + p.size_text + ")" : "") + " — " + priceLabel(p) +
      "\n\nPode me passar mais detalhes?";
    window.open(whatsappUrl(text), "_blank", "noopener");
  }

  // ---- Render ---------------------------------------------------------------
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.remove("hidden");
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { t.classList.add("hidden"); }, 2400);
  }

  function renderCategories() {
    var wrap = $("categories");
    wrap.textContent = "";
    var cats = ["Todas"].concat(CFG.CATEGORIES || []);
    state.products.forEach(function (p) {
      if (p.category && cats.indexOf(p.category) === -1) cats.push(p.category);
    });
    cats.forEach(function (cat) {
      var btn = el("button", "chip" + (state.category === cat ? " active" : ""), cat);
      btn.type = "button";
      btn.onclick = function () { state.category = cat; renderCategories(); renderGrid(); };
      wrap.appendChild(btn);
    });
  }

  function visibleProducts() {
    var q = state.query.toLowerCase().trim();
    return state.products.filter(function (p) {
      if (state.category !== "Todas" && p.category !== state.category) return false;
      if (!q) return true;
      return (p.name + " " + (p.description || "") + " " + (p.category || ""))
        .toLowerCase().indexOf(q) !== -1;
    });
  }

  function productCard(p) {
    var card = el("article", "card");
    var media = el("button", "card-media");
    media.type = "button";
    media.setAttribute("aria-label", "Ver detalhes de " + p.name);
    var url = photoUrl(p.photo);
    if (url) {
      var img = el("img");
      img.src = url; img.alt = p.name; img.loading = "lazy";
      img.onerror = function () { media.textContent = ""; media.appendChild(el("span", "card-placeholder", "🧩")); };
      media.appendChild(img);
    } else {
      media.appendChild(el("span", "card-placeholder", "🧩"));
    }
    if (p.demo) media.appendChild(el("span", "badge badge-demo", "Exemplo"));
    media.appendChild(el("span", "badge " + (p.availability === "pronta_entrega" ? "badge-ready" : "badge-order"),
      availabilityLabel(p)));
    media.onclick = function () { openDetail(p); };
    card.appendChild(media);

    var body = el("div", "card-body");
    if (p.category) body.appendChild(el("div", "card-category", p.category));
    var title = el("h3", "card-title", p.name);
    title.onclick = function () { openDetail(p); };
    body.appendChild(title);
    if (p.description) body.appendChild(el("p", "card-desc", p.description));
    if (p.size_text) body.appendChild(el("div", "card-size", "📐 " + p.size_text));
    body.appendChild(el("div", "card-price", priceLabel(p)));

    var actions = el("div", "card-actions");
    var add = el("button", "btn btn-primary", "Adicionar");
    add.type = "button";
    add.onclick = function () { addToCart(p); };
    var buy = el("button", "btn btn-ghost", "Pedir agora");
    buy.type = "button";
    buy.onclick = function () { buyNow(p); };
    actions.appendChild(add); actions.appendChild(buy);
    body.appendChild(actions);
    card.appendChild(body);
    return card;
  }

  function renderGrid() {
    var grid = $("grid");
    grid.textContent = "";
    var rows = visibleProducts();
    if (state.products.length && !rows.length) {
      $("state").textContent = "Nenhuma peça encontrada para esse filtro.";
      $("state").className = "state";
      return;
    }
    if (rows.length) { $("state").textContent = ""; $("state").className = "state hidden"; }
    rows.forEach(function (p) { grid.appendChild(productCard(p)); });
  }

// Carrossel de fotos do detalhe: setas, bolinhas, contador e swipe.
  function buildCarousel(urls, name) {
    var box = el("div", "carousel");
    var img = el("img", "detail-img carousel-img");
    img.alt = name;
    img.title = "Toque para maximizar";
    img.onclick = function () { openLightbox(urls, idx, name); };
    box.appendChild(img);
    var idx = 0;
    var dots = null;
    var counter = null;
    function show(i) {
      idx = (i + urls.length) % urls.length;
      img.src = urls[idx];
      img.alt = name + " — foto " + (idx + 1) + " de " + urls.length;
      if (counter) counter.textContent = (idx + 1) + " / " + urls.length;
      if (dots) {
        Array.prototype.forEach.call(dots.children, function (d, di) {
          d.classList.toggle("active", di === idx);
        });
      }
    }
    if (urls.length > 1) {
      var prev = el("button", "carousel-btn carousel-prev", "‹");
      prev.type = "button"; prev.setAttribute("aria-label", "Foto anterior");
      prev.onclick = function () { show(idx - 1); };
      var next = el("button", "carousel-btn carousel-next", "›");
      next.type = "button"; next.setAttribute("aria-label", "Próxima foto");
      next.onclick = function () { show(idx + 1); };
      counter = el("div", "carousel-counter");
      dots = el("div", "carousel-dots");
      urls.forEach(function (_, di) {
        var dot = el("button", "carousel-dot");
        dot.type = "button";
        dot.setAttribute("aria-label", "Ver foto " + (di + 1));
        dot.onclick = function () { show(di); };
        dots.appendChild(dot);
      });
      box.appendChild(prev); box.appendChild(next);
      box.appendChild(counter); box.appendChild(dots);
      var touchX = null;
      box.addEventListener("touchstart", function (e) {
        touchX = e.changedTouches[0].clientX;
      }, { passive: true });
      box.addEventListener("touchend", function (e) {
        if (touchX == null) return;
        var dx = e.changedTouches[0].clientX - touchX;
        if (Math.abs(dx) > 40) show(idx + (dx < 0 ? 1 : -1));
        touchX = null;
      }, { passive: true });
    }
    show(0);
    return box;
  }

// Foto maximizada: tela cheia, sem corte, com setas/swipe/Esc.
  function openLightbox(urls, startIdx, name) {
    var old = document.getElementById("photo-lightbox");
    if (old) old.remove();
    var overlay = el("div", "lightbox");
    overlay.id = "photo-lightbox";
    var img = el("img", "lightbox-img");
    var counter = el("div", "carousel-counter lightbox-counter");
    var close = el("button", "lightbox-close", "✕");
    close.type = "button"; close.setAttribute("aria-label", "Fechar foto");
    var idx = startIdx || 0;
    function show(i) {
      idx = (i + urls.length) % urls.length;
      img.src = urls[idx];
      img.alt = name + " — foto " + (idx + 1) + " de " + urls.length;
      counter.textContent = (idx + 1) + " / " + urls.length;
    }
    function dismiss() {
      overlay.remove();
      document.removeEventListener("keydown", onKey);
    }
    function onKey(e) {
      if (e.key === "Escape") dismiss();
      else if (e.key === "ArrowRight") show(idx + 1);
      else if (e.key === "ArrowLeft") show(idx - 1);
    }
    close.onclick = dismiss;
    overlay.onclick = function (e) { if (e.target === overlay) dismiss(); };
    img.onclick = dismiss;
    overlay.appendChild(img);
    overlay.appendChild(close);
    if (urls.length > 1) {
      var prev = el("button", "carousel-btn carousel-prev", "‹");
      prev.type = "button"; prev.setAttribute("aria-label", "Foto anterior");
      prev.onclick = function () { show(idx - 1); };
      var next = el("button", "carousel-btn carousel-next", "›");
      next.type = "button"; next.setAttribute("aria-label", "Próxima foto");
      next.onclick = function () { show(idx + 1); };
      overlay.appendChild(prev); overlay.appendChild(next);
      overlay.appendChild(counter);
      var touchX = null;
      overlay.addEventListener("touchstart", function (e) {
        touchX = e.changedTouches[0].clientX;
      }, { passive: true });
      overlay.addEventListener("touchend", function (e) {
        if (touchX == null) return;
        var dx = e.changedTouches[0].clientX - touchX;
        if (Math.abs(dx) > 40) show(idx + (dx < 0 ? 1 : -1));
        touchX = null;
      }, { passive: true });
    }
    document.addEventListener("keydown", onKey);
    document.body.appendChild(overlay);
    show(idx);
  }

// ---- Link direto por peça (?peca=slug) + compartilhar ----------------------
  var BASE_TITLE = document.title;
  function productLink(p) {
    var url = new URL(location.href);
    url.searchParams.delete("demo");
    url.searchParams.set("peca", p.slug || p.id);
    return url.toString();
  }
  function syncUrl(p) {
    try {
      var url = new URL(location.href);
      if (p) url.searchParams.set("peca", p.slug || p.id);
      else url.searchParams.delete("peca");
      history.pushState({ peca: p ? (p.slug || p.id) : null }, "", url);
    } catch (_) {}
    document.title = p ? (p.name + " — i3d.sc") : BASE_TITLE;
  }
  function openFromUrl() {
    var slug = new URLSearchParams(location.search).get("peca");
    if (!slug) return;
    var p = state.products.filter(function (x) {
      return x.slug === slug || String(x.id) === slug;
    })[0];
    if (p) openDetail(p, { fromUrl: true });
  }
  function shareProduct(p, btn) {
    var link = productLink(p);
    var data = {
      title: p.name + " — i3d.sc",
      text: p.name + " (" + priceLabel(p) + ") na i3d.sc — impressões 3D em São Carlos:",
      url: link
    };
    if (navigator.share) {
      navigator.share(data).catch(function () {});
      return;
    }
    function copied() {
      var original = btn.textContent;
      btn.textContent = "✓ Link copiado!";
      setTimeout(function () { btn.textContent = original; }, 2000);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(copied).catch(function () {
        window.prompt("Copie o link da peça:", link);
      });
    } else {
      window.prompt("Copie o link da peça:", link);
    }
  }

  function openDetail(p, opts) {
    var wrap = $("detail-content");
    wrap.textContent = "";
    var urls = photoUrls(p.photo);
    if (urls.length) {
      wrap.appendChild(buildCarousel(urls, p.name));
    } else {
      wrap.appendChild(el("div", "detail-placeholder", "🧩"));
    }
    if (p.category) wrap.appendChild(el("div", "card-category", p.category));
    wrap.appendChild(el("h2", "detail-title", p.name + (p.demo ? " (exemplo)" : "")));
    wrap.appendChild(el("div", "detail-meta",
      availabilityLabel(p) + (p.size_text ? " · 📐 " + p.size_text : "")));
    if (p.description) wrap.appendChild(el("p", "detail-desc", p.description));
    wrap.appendChild(el("div", "card-price detail-price", priceLabel(p)));
    var actions = el("div", "card-actions");
    var add = el("button", "btn btn-primary", "Adicionar ao pedido");
    add.type = "button";
    add.onclick = function () { addToCart(p); closeDetail(); openCart(); };
    var buy = el("button", "btn btn-whats", "Pedir no WhatsApp");
    buy.type = "button";
    buy.onclick = function () { buyNow(p); };
    actions.appendChild(add); actions.appendChild(buy);
    wrap.appendChild(actions);
    var share = el("button", "btn btn-ghost btn-block", "↗ Compartilhar esta peça");
    share.type = "button";
    share.onclick = function () { shareProduct(p, share); };
    wrap.appendChild(share);
    $("detail-modal").classList.remove("hidden");
    if (!opts || !opts.fromUrl) syncUrl(p);
    else document.title = p.name + " — i3d.sc";
  }
  function closeDetail(opts) {
    var wasOpen = !$("detail-modal").classList.contains("hidden");
    $("detail-modal").classList.add("hidden");
    if (wasOpen && (!opts || !opts.fromUrl)) syncUrl(null);
    else if (wasOpen) document.title = BASE_TITLE;
  }
  function openCart() { renderCart(); $("cart-modal").classList.remove("hidden"); }
  function closeCart() { $("cart-modal").classList.add("hidden"); }

  function renderCart() {
    var count = cartTotalQty();
    var badge = $("cart-count");
    badge.textContent = String(count);
    badge.classList.toggle("hidden", count === 0);

    var wrap = $("cart-items");
    var footer = $("cart-footer");
    wrap.textContent = ""; footer.textContent = "";
    if (!state.cart.length) {
      wrap.appendChild(el("p", "muted", "Seu pedido está vazio. Adicione peças do catálogo."));
      return;
    }
    state.cart.forEach(function (item) {
      var row = el("div", "cart-row");
      var info = el("div", "cart-info");
      info.appendChild(el("strong", null, item.name));
      info.appendChild(el("div", "muted",
        (item.availability === "pronta_entrega" ? "" : "a partir de ") + money(item.price) + " cada"));
      row.appendChild(info);

      var qtyBox = el("div", "qty-box");
      var minus = el("button", "qty-btn", "−"); minus.type = "button";
      minus.setAttribute("aria-label", "Diminuir quantidade de " + item.name);
      minus.onclick = function () { setQty(item.id, item.qty - 1); };
      var qty = el("span", "qty-value", String(item.qty));
      var plus = el("button", "qty-btn", "+"); plus.type = "button";
      plus.setAttribute("aria-label", "Aumentar quantidade de " + item.name);
      plus.onclick = function () { setQty(item.id, item.qty + 1); };
      qtyBox.appendChild(minus); qtyBox.appendChild(qty); qtyBox.appendChild(plus);
      row.appendChild(qtyBox);

      row.appendChild(el("div", "cart-subtotal", money(item.price * item.qty)));
      var remove = el("button", "cart-remove", "✕"); remove.type = "button";
      remove.setAttribute("aria-label", "Remover " + item.name);
      remove.onclick = function () { setQty(item.id, 0); };
      row.appendChild(remove);
      wrap.appendChild(row);
    });

    var hasCustom = state.cart.some(function (i) { return i.availability !== "pronta_entrega"; });
    footer.appendChild(el("div", "cart-total",
      "Total: " + (hasCustom ? "a partir de " : "") + money(cartTotal())));
    if (hasCustom) {
      footer.appendChild(el("p", "muted",
        "Peças sob encomenda: valor final conforme tamanho e cores, confirmado no WhatsApp."));
    }
    var send = el("button", "btn btn-whats btn-block", "Enviar pedido no WhatsApp");
    send.type = "button";
    send.onclick = checkout;
    footer.appendChild(send);
    var clear = el("button", "btn btn-ghost btn-block", "Limpar pedido");
    clear.type = "button";
    clear.onclick = clearCart;
    footer.appendChild(clear);
  }

  // ---- Dados ------------------------------------------------------------------
  var DEMO_PRODUCTS = [
    { id: "demo-1", demo: true, name: "Luminária Lua (exemplo)", price: 89.9, category: "Decoração",
      description: "Peça fictícia para demonstrar o visual do catálogo.", size_text: "15 cm",
      availability: "pronta_entrega", photo: null },
    { id: "demo-2", demo: true, name: "Organizador de mesa (exemplo)", price: 45, category: "Utilidades",
      description: "Peça fictícia para demonstrar o visual do catálogo.", size_text: "20 × 10 cm",
      availability: "sob_encomenda", photo: null },
    { id: "demo-3", demo: true, name: "Personagem geek (exemplo)", price: 120, category: "Geek",
      description: "Peça fictícia para demonstrar o visual do catálogo.", size_text: "18 cm",
      availability: "sob_encomenda", photo: null },
    { id: "demo-4", demo: true, name: "Chaveiro com nome (exemplo)", price: 25, category: "Personalizados",
      description: "Peça fictícia para demonstrar o visual do catálogo.", size_text: "6 cm",
      availability: "sob_encomenda", photo: null }
  ];

  function setState(htmlText, className) {
    var s = $("state");
    s.textContent = htmlText;
    s.className = "state " + (className || "");
  }

  function loadProducts() {
    if (DEMO) {
      $("demo-banner").classList.remove("hidden");
      state.products = DEMO_PRODUCTS;
      renderCategories(); renderGrid();
      openFromUrl();
      return;
    }
    setState("Carregando peças…", "loading");
    var url = CFG.SUPABASE_URL + "/rest/v1/catalog_products" +
      "?select=id,name,price,photo,description,category,size_text,availability,slug,sort_order" +
      "&order=sort_order.asc,name.asc";
    fetch(url, {
      headers: {
        "apikey": CFG.SUPABASE_ANON_KEY,
        "Authorization": "Bearer " + CFG.SUPABASE_ANON_KEY
      }
    }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (rows) {
      state.products = Array.isArray(rows) ? rows : [];
      renderCategories();
      if (!state.products.length) {
        setState("Catálogo em montagem — as primeiras peças chegam já já. Chama no WhatsApp para encomendar.", "");
      }
      renderGrid();
      openFromUrl();
    }).catch(function () {
      // View ainda não criada (SQL não aplicado) ou rede fora: estado elegante, sem quebrar.
      state.products = [];
      renderCategories();
      setState("Catálogo em montagem — as primeiras peças chegam já já. Chama no WhatsApp para encomendar. (Para ver o visual: ?demo=1)", "");
      renderGrid();
    });
  }

  // ---- Ligação ----------------------------------------------------------------
  $("hero-whatsapp").href = whatsappUrl("Olá! Vim pelo catálogo da i3d.sc e quero fazer um pedido.");
  $("hero-instagram").href = "https://instagram.com/" + CFG.INSTAGRAM;
  $("hero-instagram").textContent = "@" + CFG.INSTAGRAM;
  $("search").addEventListener("input", function (e) {
    state.query = e.target.value || "";
    renderGrid();
  });
  $("cart-fab").onclick = openCart;
  document.querySelectorAll("[data-close-detail]").forEach(function (n) { n.onclick = closeDetail; });
  document.querySelectorAll("[data-close-cart]").forEach(function (n) { n.onclick = closeCart; });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { closeDetail(); closeCart(); }
  });
  window.addEventListener("popstate", function () {
    if (new URLSearchParams(location.search).get("peca")) openFromUrl();
    else closeDetail({ fromUrl: true });
  });

  renderCart();
  loadProducts();
})();
