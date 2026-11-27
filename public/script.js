/* =========================================================
   AWANOUSH'SHOP — Logique de la boutique (connectée au serveur)
   ========================================================= */
(async () => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const CURRENCY = "FCFA";
  const fmt = (n) => Number(n).toLocaleString("fr-FR").replace(/ | /g, " ") + " " + CURRENCY;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CAT_LABEL = { chaussures: "Chaussures femme", sacs: "Sacs à main", homme: "Homme", accessoires: "Accessoires" };
  const fullName = (p) => (p.brand ? p.brand + " — " : "") + p.name;

  /* ---------- Données du serveur ---------- */
  let cfg = { whatsappNumber: "2250789588767", deliveryFee: 1500, freeDeliveryFrom: 50000, mobileMoney: {} };
  let PRODUCTS = [];
  const waUrl = (text) => `https://wa.me/${cfg.whatsappNumber}${text ? "?text=" + encodeURIComponent(text) : ""}`;

  async function api(url, opts = {}) {
    const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...opts });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Erreur de connexion au serveur.");
    return data;
  }

  /* ---------- État ---------- */
  let cart = JSON.parse(localStorage.getItem("awanoush_cart") || "[]");
  let favs = JSON.parse(localStorage.getItem("awanoush_favs") || "[]");
  let filter = "all";
  let sort = "default";
  let query = "";

  const saveCart = () => localStorage.setItem("awanoush_cart", JSON.stringify(cart));
  const saveFavs = () => localStorage.setItem("awanoush_favs", JSON.stringify(favs));
  const findP = (id) => PRODUCTS.find((x) => x.id === id);
  const soldOut = (p) => typeof p.stock === "number" && p.stock <= 0;

  /* ---------- Image avec repli élégant ---------- */
  const fallback = (name) => `<div class="img-fallback">${esc(name)}</div>`;
  function imgTag(p) {
    if (!p.image) return fallback(p.name);
    return `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" data-fallback="${esc(p.name)}">`;
  }
  document.addEventListener("error", (e) => {
    const img = e.target;
    if (img.tagName !== "IMG") return;
    if (img.dataset.fallback !== undefined) img.outerHTML = fallback(img.dataset.fallback);
    else img.style.visibility = "hidden"; // photo décorative introuvable : on garde le fond rose
  }, true);

  /* ---------- Rendu des produits ---------- */
  function renderProducts() {
    let list = PRODUCTS.filter((p) => filter === "all" || (filter === "promo" ? p.oldPrice : p.category === filter));
    if (query) {
      const q = query.toLowerCase();
      list = list.filter((p) => ((p.brand || "") + " " + p.name + " " + p.description + " " + (CAT_LABEL[p.category] || "")).toLowerCase().includes(q));
    }
    if (sort === "price-asc") list.sort((a, b) => a.price - b.price);
    if (sort === "price-desc") list.sort((a, b) => b.price - a.price);
    if (sort === "promo") list.sort((a, b) => (b.oldPrice ? 1 : 0) - (a.oldPrice ? 1 : 0));

    $("#products").innerHTML = list
      .map((p, i) => {
        const out = soldOut(p);
        return `
      <article class="card ${out ? "soldout" : ""}" style="animation-delay:${i * 60}ms">
        <div class="card-media" data-view="${esc(p.id)}">
          ${out ? `<span class="badge out">Rupture</span>` : p.badge ? `<span class="badge ${esc(p.badge)}">${esc(p.badge)}</span>` : ""}
          <button class="fav ${favs.includes(p.id) ? "on" : ""}" data-fav="${esc(p.id)}" aria-label="Ajouter aux favoris">
            <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z"/></svg>
          </button>
          ${imgTag(p)}
          <div class="card-actions">
            <button class="view" data-view="${esc(p.id)}">Aperçu</button>
            <button class="add" data-quick="${esc(p.id)}">+ Panier</button>
          </div>
        </div>
        <div class="card-body">
          <div class="card-cat">${p.brand ? `<b class="brand">${esc(p.brand)}</b>` : CAT_LABEL[p.category] || ""}</div>
          <h3 class="card-name" data-view="${esc(p.id)}">${esc(p.name)}</h3>
          <div class="price"><strong>${fmt(p.price)}</strong>${p.oldPrice ? `<del>${fmt(p.oldPrice)}</del>` : ""}</div>
          <div class="card-colors">${(p.colors || []).map((c) => `<i style="background:${esc(c)}"></i>`).join("")}</div>
        </div>
      </article>`;
      })
      .join("");
    $("#emptyState").hidden = list.length > 0;
  }

  function setFilter(f) {
    filter = f;
    $$(".chip").forEach((c) => c.classList.toggle("active", c.dataset.filter === f));
    renderProducts();
  }

  /* ---------- Panier ---------- */
  // On garde seulement les articles encore en vente, avec le prix à jour
  function syncCart() {
    cart = cart
      .map((i) => {
        const p = findP(i.id);
        return p ? { ...i, brand: p.brand || "", name: p.name, price: p.price, image: p.image } : null;
      })
      .filter(Boolean);
    saveCart();
  }
  const subtotal = () => cart.reduce((s, i) => s + i.price * i.qty, 0);
  const delivery = () => (cart.length === 0 ? 0 : subtotal() >= cfg.freeDeliveryFrom ? 0 : cfg.deliveryFee);
  const total = () => subtotal() + delivery();

  function addToCart(p, size, color, qty = 1) {
    if (soldOut(p)) return toast("Ce produit est en rupture de stock", true);
    const key = `${p.id}-${size}-${color}`;
    const found = cart.find((i) => i.key === key);
    if (found) found.qty += qty;
    else cart.push({ key, id: p.id, brand: p.brand || "", name: p.name, price: p.price, image: p.image, size, color, qty });
    saveCart();
    renderCart();
    const badge = $("#cartCount");
    badge.classList.remove("bump");
    void badge.offsetWidth;
    badge.classList.add("bump");
    toast(`✓ ${p.name} ajouté au panier`);
  }

  function renderCart() {
    $("#cartCount").textContent = cart.reduce((s, i) => s + i.qty, 0);

    const left = cfg.freeDeliveryFrom - subtotal();
    const pct = cfg.freeDeliveryFrom ? Math.min(100, (subtotal() / cfg.freeDeliveryFrom) * 100) : 100;
    $("#freeShip").innerHTML =
      left > 0
        ? `Plus que <b>${fmt(left)}</b> pour la livraison offerte 🚚<div class="bar"><i style="width:${pct}%"></i></div>`
        : `🎉 <b>Livraison offerte</b> sur votre commande !<div class="bar"><i style="width:100%"></i></div>`;

    if (!cart.length) {
      $("#cartItems").innerHTML = `<div class="cart-empty"><div>🛍️</div><p>Votre panier est vide.</p><br><a href="#boutique" class="btn btn-ghost" data-close>Découvrir la boutique</a></div>`;
      $("#cartFoot").hidden = true;
      return;
    }
    $("#cartFoot").hidden = false;
    $("#cartItems").innerHTML = cart
      .map(
        (i) => `
      <div class="cart-item">
        ${imgTag(i)}
        <div>
          <h4>${esc(fullName(i))}</h4>
          <small>Taille : ${esc(i.size)} · <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${esc(i.color)};vertical-align:middle;border:1px solid #0002"></span></small>
          <strong>${fmt(i.price)}</strong><br>
          <div class="qty"><button data-dec="${esc(i.key)}">−</button><span>${i.qty}</span><button data-inc="${esc(i.key)}">+</button></div>
        </div>
        <button class="remove" data-rm="${esc(i.key)}">Retirer</button>
      </div>`
      )
      .join("");
    $("#cartSubtotal").textContent = fmt(subtotal());
    $("#cartDelivery").textContent = delivery() === 0 ? "Offerte" : fmt(delivery());
    $("#cartTotal").textContent = fmt(total());
  }

  function changeQty(key, d) {
    const item = cart.find((i) => i.key === key);
    if (!item) return;
    item.qty += d;
    if (item.qty <= 0) cart = cart.filter((i) => i.key !== key);
    saveCart();
    renderCart();
  }

  /* ---------- Ouverture / fermeture ---------- */
  const overlay = $("#overlay");
  function openPanel(el) {
    closeAll();
    el.classList.add("open");
    overlay.classList.add("show");
    document.body.style.overflow = "hidden";
  }
  function closeAll() {
    $$(".drawer.open, .modal.open, .nav.open").forEach((e) => e.classList.remove("open"));
    overlay.classList.remove("show");
    document.body.style.overflow = "";
  }

  /* ---------- Modal produit ---------- */
  let current = null, selSize = null, selColor = null, selQty = 1;
  function openProduct(id) {
    const p = findP(id);
    if (!p) return;
    current = p; selSize = p.sizes.length === 1 ? p.sizes[0] : null; selColor = p.colors[0]; selQty = 1;
    $(".pm-img").innerHTML = imgTag(p);
    $("#pmCat").textContent = p.brand ? `${p.brand} · ${CAT_LABEL[p.category] || ""}` : CAT_LABEL[p.category] || "";
    $("#pmName").textContent = p.name;
    $("#pmPrice").innerHTML = `<strong>${fmt(p.price)}</strong>` +
      (p.oldPrice ? `<del>${fmt(p.oldPrice)}</del><span class="save">-${Math.round((1 - p.price / p.oldPrice) * 100)}%</span>` : "");
    $("#pmDesc").textContent = p.description;
    $("#pmColors").innerHTML = p.colors.map((c, i) => `<button style="background:${esc(c)}" data-color="${esc(c)}" class="${i === 0 ? "on" : ""}" aria-label="Couleur"></button>`).join("");
    $("#pmSizes").innerHTML = p.sizes.map((s) => `<button data-size="${esc(s)}" class="${s === selSize ? "on" : ""}">${esc(s)}</button>`).join("");
    $("#pmQty").textContent = 1;
    const add = $("#pmAdd");
    add.disabled = soldOut(p);
    add.textContent = soldOut(p) ? "Rupture de stock" : "Ajouter au panier";
    openPanel($("#productModal"));
  }

  /* ---------- Commande ---------- */
  function openCheckout() {
    if (!cart.length) return;
    $("#checkoutStep").hidden = false;
    $("#successStep").hidden = true;
    $("#checkoutError")?.remove();
    $("#checkoutSummary").innerHTML =
      cart.map((i) => `<div class="line"><span>${i.qty} × ${esc(fullName(i))} (${esc(i.size)})</span><span>${fmt(i.price * i.qty)}</span></div>`).join("") +
      `<div class="line muted"><span>Livraison</span><span>${delivery() === 0 ? "Offerte" : fmt(delivery())}</span></div>` +
      `<div class="line total"><strong>Total</strong><strong>${fmt(total())}</strong></div>`;
    openPanel($("#checkoutModal"));
  }

  function orderMessage(order) {
    if (!order) {
      const lines = cart.map((i) => `• ${i.qty} × ${fullName(i)} — Taille ${i.size} — ${fmt(i.price * i.qty)}`);
      return ["🛍️ Bonjour Awanoush'shop, je souhaite commander :", "", ...lines, "", `*Total : ${fmt(total())}* (livraison incluse)`].join("\n");
    }
    const c = order.customer;
    return [
      `🛍️ *Commande Awanoush'shop ${order.id}*`,
      "",
      ...order.items.map((i) => `• ${i.qty} × ${fullName(i)} — Taille ${i.size} — ${fmt(i.price * i.qty)}`),
      "",
      `Sous-total : ${fmt(order.subtotal)}`,
      `Livraison : ${order.delivery === 0 ? "Offerte" : fmt(order.delivery)}`,
      `*Total : ${fmt(order.total)}*`,
      "",
      `👤 ${c.name}`,
      `📞 ${c.phone}`,
      `📍 ${c.city} — ${c.address}`,
      `💳 ${c.payment}`,
      c.note ? `📝 ${c.note}` : "",
    ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
  }

  async function submitOrder(form, mode) {
    const data = Object.fromEntries(new FormData(form));
    // On ouvre l'onglet WhatsApp tout de suite (sinon le navigateur le bloque)
    const waWin = mode === "wa" ? window.open("", "_blank") : null;
    const buttons = $$("#checkoutForm button[type=submit]");
    buttons.forEach((b) => (b.disabled = true));
    $("#checkoutError")?.remove();

    try {
      const { order, paymentNumber } = await api("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          customer: data,
          items: cart.map(({ id, size, color, qty }) => ({ id, size, color, qty })),
          channel: mode === "wa" ? "whatsapp" : "site",
        }),
      });
      const msg = orderMessage(order);
      if (waWin) waWin.location.href = waUrl(msg);

      const isMomo = order.customer.payment !== "Paiement à la livraison";
      $("#successStep").innerHTML = `
        <div class="check">✓</div>
        <h3>Merci ${esc(order.customer.name.split(" ")[0])} !</h3>
        <p class="muted">Votre commande est bien enregistrée. Nous vous contactons au <b>${esc(order.customer.phone)}</b> pour confirmer la livraison.</p>
        <span class="order-id">N° ${esc(order.id)}</span>
        <div class="momo">${
          !isMomo
            ? `<b>Paiement à la livraison</b><br>Préparez <b>${fmt(order.total)}</b> à remettre au livreur.`
            : paymentNumber
            ? `<b>Paiement ${esc(order.customer.payment)}</b><br>Envoyez <b>${fmt(order.total)}</b> au <b>${esc(paymentNumber)}</b> en indiquant la référence <b>${esc(order.id)}</b>.`
            : `<b>Paiement ${esc(order.customer.payment)}</b><br>Nous vous envoyons le numéro de paiement sur WhatsApp. Montant : <b>${fmt(order.total)}</b>.`
        }</div>
        ${mode !== "wa" ? `<a class="btn btn-wa block" target="_blank" rel="noopener" href="${esc(waUrl(msg))}">Envoyer aussi le récapitulatif sur WhatsApp</a><br><br>` : ""}
        <button class="btn btn-ghost" data-close>Continuer mes achats</button>`;
      $("#checkoutStep").hidden = true;
      $("#successStep").hidden = false;
      cart = [];
      saveCart();
      renderCart();
      form.reset();
      loadProducts(); // met à jour les stocks
    } catch (err) {
      waWin?.close();
      form.insertAdjacentHTML("beforeend", `<p class="form-error" id="checkoutError">⚠️ ${esc(err.message)}</p>`);
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  }

  /* ---------- Toast ---------- */
  let toastT;
  function toast(msg, isError = false) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.toggle("error", isError);
    t.classList.add("show");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove("show"), 2600);
  }

  /* ---------- Événements ---------- */
  document.addEventListener("click", (e) => {
    const t = e.target.closest("button, a, [data-view]");
    if (!t) return;
    const d = t.dataset;

    if (d.fav) {
      e.stopPropagation();
      const id = d.fav;
      favs = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id];
      saveFavs();
      t.classList.toggle("on");
      toast(favs.includes(id) ? "♥ Ajouté aux favoris" : "Retiré des favoris");
      return;
    }
    if (d.quick) {
      e.stopPropagation();
      const p = findP(d.quick);
      if (!p) return;
      if (p.sizes.length > 1 || p.colors.length > 1) return openProduct(p.id);
      return addToCart(p, p.sizes[0], p.colors[0]);
    }
    if (d.view) return openProduct(d.view);
    if (d.inc) return changeQty(d.inc, 1);
    if (d.dec) return changeQty(d.dec, -1);
    if (d.rm) return changeQty(d.rm, -Infinity);
    if (d.size) { selSize = d.size; $$("#pmSizes button").forEach((b) => b.classList.toggle("on", b === t)); return; }
    if (d.color) { selColor = d.color; $$("#pmColors button").forEach((b) => b.classList.toggle("on", b === t)); return; }
    if (d.close !== undefined) return closeAll();
    if (t.closest(".collection") || d.jump) setFilter(t.closest(".collection")?.dataset.filter || d.jump);
    if (t.matches(".chip")) return setFilter(d.filter);
    if (t.closest(".nav") && t.tagName === "A") closeAll();
  });

  overlay.addEventListener("click", closeAll);
  $$(".modal").forEach((m) => m.addEventListener("click", (e) => { if (e.target === m) closeAll(); }));
  document.addEventListener("keydown", (e) => e.key === "Escape" && closeAll());

  $("#cartOpen").addEventListener("click", () => openPanel($("#cartDrawer")));
  $("#burger").addEventListener("click", () => {
    const nav = $("#nav");
    const open = !nav.classList.contains("open");
    closeAll();
    if (open) { nav.classList.add("open"); overlay.classList.add("show"); }
  });
  $("#searchToggle").addEventListener("click", () => {
    $("#searchBar").classList.toggle("open");
    if ($("#searchBar").classList.contains("open")) $("#searchInput").focus();
  });
  $("#searchInput").addEventListener("input", (e) => {
    query = e.target.value.trim();
    renderProducts();
    if (query) document.getElementById("boutique").scrollIntoView({ behavior: "smooth" });
  });
  $("#sortSelect").addEventListener("change", (e) => { sort = e.target.value; renderProducts(); });

  $("#pmMinus").addEventListener("click", () => { selQty = Math.max(1, selQty - 1); $("#pmQty").textContent = selQty; });
  $("#pmPlus").addEventListener("click", () => { selQty++; $("#pmQty").textContent = selQty; });
  $("#pmAdd").addEventListener("click", () => {
    if (!selSize) {
      toast("Veuillez choisir une taille", true);
      $("#pmSizes").animate([{ transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "none" }], { duration: 300 });
      return;
    }
    addToCart(current, selSize, selColor, selQty);
    closeAll();
    setTimeout(() => openPanel($("#cartDrawer")), 250);
  });

  $("#checkoutBtn").addEventListener("click", openCheckout);
  $("#waQuickBtn").addEventListener("click", () => window.open(waUrl(orderMessage(null)), "_blank"));

  let submitMode = "form";
  $$("#checkoutForm [data-mode]").forEach((b) => b.addEventListener("click", () => (submitMode = b.dataset.mode)));
  $("#checkoutForm").addEventListener("submit", (e) => { e.preventDefault(); submitOrder(e.target, submitMode); });

  $("#newsForm").addEventListener("submit", (e) => { e.preventDefault(); e.target.reset(); toast("🎉 Merci pour votre inscription !"); });

  /* ---------- Header au scroll ---------- */
  addEventListener("scroll", () => $("#header").classList.toggle("scrolled", scrollY > 10), { passive: true });

  /* ---------- Compte à rebours (fin du mois) ---------- */
  function tick() {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    let s = Math.max(0, Math.floor((end - now) / 1000));
    const pad = (n) => String(n).padStart(2, "0");
    $("#cdD").textContent = pad(Math.floor(s / 86400)); s %= 86400;
    $("#cdH").textContent = pad(Math.floor(s / 3600)); s %= 3600;
    $("#cdM").textContent = pad(Math.floor(s / 60));
    $("#cdS").textContent = pad(s % 60);
  }
  tick(); setInterval(tick, 1000);

  /* ---------- Compteurs animés + apparition au scroll ---------- */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target;
      el.classList.add("visible");
      if (el.dataset.count) {
        const target = +el.dataset.count, t0 = performance.now();
        const step = (t) => {
          const k = Math.min(1, (t - t0) / 1500);
          el.textContent = Math.round(target * (1 - Math.pow(1 - k, 3))).toLocaleString("fr-FR") + "+";
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
      io.unobserve(el);
    });
  }, { threshold: 0.15 });
  $$(".section-head, .collection, .review, .perk, .promo-inner, .news-inner").forEach((el) => { el.classList.add("reveal"); io.observe(el); });
  $$("[data-count]").forEach((el) => io.observe(el));

  $("#year").textContent = new Date().getFullYear();

  /* ---------- Chargement initial ---------- */
  function applySettings() {
    $$(".wa-link").forEach((a) => { a.href = waUrl("Bonjour Awanoush'shop, j'ai une question 🙂"); a.target = "_blank"; a.rel = "noopener"; });
    $$("[data-setting]").forEach((el) => { if (cfg[el.dataset.setting]) el.textContent = cfg[el.dataset.setting]; });
  }

  async function loadProducts() {
    PRODUCTS = await api("/api/products");
    syncCart();
    renderProducts();
    renderCart();
  }

  applySettings();
  renderCart();
  $("#products").innerHTML = Array.from({ length: 8 }, () => `<div class="skeleton"></div>`).join("");
  try {
    cfg = { ...cfg, ...(await api("/api/settings")) };
    applySettings();
    await loadProducts();
  } catch (err) {
    $("#products").innerHTML = "";
    $("#emptyState").hidden = false;
    $("#emptyState").textContent = "Impossible de charger les produits. Vérifiez votre connexion et rechargez la page.";
  }
})();
