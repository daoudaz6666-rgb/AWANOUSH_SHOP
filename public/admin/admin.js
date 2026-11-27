/* =========================================================
   AWANOUSH'SHOP — Espace admin
   ========================================================= */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const fmt = (n) => Number(n || 0).toLocaleString("fr-FR").replace(/ | /g, " ") + " FCFA";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CAT = { chaussures: "Chaussures femme", sacs: "Sacs à main", homme: "Homme", accessoires: "Accessoires" };
  const STATUSES = ["nouvelle", "confirmée", "payée", "expédiée", "livrée", "annulée"];

  let token = localStorage.getItem("awanoush_admin") || "";
  let orders = [], products = [], settings = {};
  let statusFilter = "all", search = "";
  let seenIds = new Set(JSON.parse(localStorage.getItem("awanoush_seen") || "[]"));
  let openOrder = null;

  /* ---------- API ---------- */
  async function api(url, opts = {}) {
    const res = await fetch(url, {
      ...opts,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !url.endsWith("/login")) { logout(); throw new Error(data.error || "Session expirée"); }
    if (!res.ok) throw new Error(data.error || "Erreur serveur");
    return data;
  }

  let toastT;
  function toast(msg, err = false) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.toggle("error", err);
    t.classList.add("show");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove("show"), 2600);
  }

  /* ---------- Connexion ---------- */
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("#loginErr").textContent = "";
    try {
      const { token: t } = await api("/api/admin/login", { method: "POST", body: JSON.stringify({ password: e.target.password.value }) });
      token = t;
      localStorage.setItem("awanoush_admin", t);
      e.target.reset();
      start();
    } catch (err) {
      $("#loginErr").textContent = err.message;
    }
  });

  function logout() {
    token = "";
    localStorage.removeItem("awanoush_admin");
    clearInterval(poll);
    $("#appView").hidden = true;
    $("#loginView").hidden = false;
  }
  $("#logout").addEventListener("click", logout);

  /* ---------- Onglets ---------- */
  $$(".tab").forEach((b) =>
    b.addEventListener("click", () => {
      $$(".tab").forEach((x) => x.classList.toggle("active", x === b));
      $$(".view").forEach((v) => (v.hidden = v.id !== "view-" + b.dataset.tab));
    })
  );

  /* ---------- Commandes ---------- */
  async function loadOrders(silent = false) {
    try {
      const fresh = await api("/api/admin/orders");
      const newOnes = fresh.filter((o) => o.status === "nouvelle" && !seenIds.has(o.id));
      if (silent && newOnes.length && orders.length) {
        toast(`🛍️ ${newOnes.length} nouvelle(s) commande(s) !`);
        try { // petit « ding »
          const ac = new AudioContext(), o = ac.createOscillator(), g = ac.createGain();
          o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
          g.gain.setValueAtTime(0.2, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.6);
          o.start(); o.stop(ac.currentTime + 0.6);
        } catch {}
      }
      orders = fresh;
      renderOrders();
      $("#lastSync").textContent = "Mis à jour à " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    } catch (err) {
      if (!silent) toast(err.message, true);
    }
  }

  function renderStats() {
    const today = new Date().toDateString();
    const valid = orders.filter((o) => o.status !== "annulée");
    const todayOrders = valid.filter((o) => new Date(o.createdAt).toDateString() === today);
    const month = new Date().getMonth(), year = new Date().getFullYear();
    const monthRev = valid
      .filter((o) => { const d = new Date(o.createdAt); return d.getMonth() === month && d.getFullYear() === year && ["payée", "expédiée", "livrée"].includes(o.status); })
      .reduce((s, o) => s + o.total, 0);
    const pending = orders.filter((o) => ["nouvelle", "confirmée"].includes(o.status)).length;
    $("#stats").innerHTML = `
      <div class="stat hl"><span>À traiter</span><strong>${pending}</strong></div>
      <div class="stat"><span>Commandes aujourd'hui</span><strong>${todayOrders.length}</strong></div>
      <div class="stat"><span>Montant aujourd'hui</span><strong>${fmt(todayOrders.reduce((s, o) => s + o.total, 0))}</strong></div>
      <div class="stat"><span>Encaissé ce mois</span><strong>${fmt(monthRev)}</strong></div>`;
    const n = orders.filter((o) => o.status === "nouvelle").length;
    $("#newCount").hidden = !n;
    $("#newCount").textContent = n;
    document.title = (n ? `(${n}) ` : "") + "Admin — Awanoush'shop";
  }

  function renderFilters() {
    const count = (s) => orders.filter((o) => o.status === s).length;
    $("#statusFilters").innerHTML =
      `<button class="chip ${statusFilter === "all" ? "active" : ""}" data-sf="all">Toutes <b>${orders.length}</b></button>` +
      STATUSES.map((s) => `<button class="chip ${statusFilter === s ? "active" : ""}" data-sf="${s}">${s[0].toUpperCase() + s.slice(1)} <b>${count(s)}</b></button>`).join("");
  }

  const waLink = (phone, text) => {
    let n = String(phone).replace(/\D/g, "");
    if (n.length === 10) n = "225" + n; // numéro ivoirien local
    return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
  };

  function renderOrders() {
    renderStats();
    renderFilters();
    const q = search.toLowerCase();
    const list = orders.filter(
      (o) =>
        (statusFilter === "all" || o.status === statusFilter) &&
        (!q || [o.id, o.customer.name, o.customer.phone, o.customer.city, ...o.items.map((i) => (i.brand || "") + " " + i.name)].join(" ").toLowerCase().includes(q))
    );
    if (!list.length) {
      $("#orders").innerHTML = `<div class="empty">${orders.length ? "Aucune commande pour ce filtre." : "Aucune commande pour le moment. Elles apparaîtront ici automatiquement 🛍️"}</div>`;
      return;
    }
    $("#orders").innerHTML = list
      .map((o) => {
        const d = new Date(o.createdAt);
        const c = o.customer;
        const first = c.name.split(" ")[0];
        return `
      <div class="order ${o.status === "nouvelle" ? "is-new" : ""} ${openOrder === o.id ? "open" : ""}" data-id="${esc(o.id)}">
        <div class="order-head" data-toggle="${esc(o.id)}">
          <div><div class="oid">${esc(o.id)}</div><div class="odate">${d.toLocaleDateString("fr-FR")} · ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}${o.channel === "whatsapp" ? " · via WhatsApp" : ""}</div></div>
          <div class="ocust"><b>${esc(c.name)}</b><div class="odate">${esc(c.city)} · ${esc(c.payment)}</div></div>
          <span class="status s-${esc(o.status)}">${esc(o.status)}</span>
          <div class="ototal">${fmt(o.total)}</div>
          <span class="chev">▾</span>
        </div>
        <div class="order-body">
          <div>
            <div class="items">
              ${o.items.map((i) => `<div class="item">${i.image ? `<img src="${esc(i.image)}" alt="">` : `<div class="ph"></div>`}<div><b>${i.qty} × ${i.brand ? esc(i.brand) + " — " : ""}${esc(i.name)}</b><br><span class="muted">Taille ${esc(i.size)} · <span class="dot" style="background:${esc(i.color)}"></span> · ${fmt(i.price)}</span></div></div>`).join("")}
            </div>
            <div class="sum">
              <div><span>Sous-total</span><span>${fmt(o.subtotal)}</span></div>
              <div><span>Livraison</span><span>${o.delivery ? fmt(o.delivery) : "Offerte"}</span></div>
              <div><b>Total</b><b>${fmt(o.total)}</b></div>
            </div>
          </div>
          <div>
            <div class="cust">
              <div>👤 <b>${esc(c.name)}</b></div>
              <div>📞 <a href="tel:${esc(c.phone)}">${esc(c.phone)}</a></div>
              <div>📍 ${esc(c.city)} — ${esc(c.address)}</div>
              <div>💳 ${esc(c.payment)}</div>
              ${c.note ? `<div>📝 ${esc(c.note)}</div>` : ""}
            </div>
            <div class="ctrl">
              <select data-status="${esc(o.id)}">${STATUSES.map((s) => `<option value="${s}" ${s === o.status ? "selected" : ""}>${s[0].toUpperCase() + s.slice(1)}</option>`).join("")}</select>
              <textarea rows="2" placeholder="Note interne (non visible par le client)" data-note="${esc(o.id)}">${esc(o.adminNote)}</textarea>
              <div class="btns">
                <a class="btn wa" target="_blank" rel="noopener" href="${esc(waLink(c.phone, `Bonjour ${first}, c'est Awanoush'shop 🌸 Nous avons bien reçu votre commande ${o.id} (${fmt(o.total)}). Nous vous confirmons la livraison très bientôt !`))}">💬 Écrire au client</a>
                <a class="btn" href="tel:${esc(c.phone)}">📞 Appeler</a>
                <button class="btn danger" data-del-order="${esc(o.id)}">Supprimer</button>
              </div>
            </div>
          </div>
        </div>
      </div>`;
      })
      .join("");
  }

  async function patchOrder(id, patch) {
    try {
      const o = await api("/api/admin/orders/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify(patch) });
      orders = orders.map((x) => (x.id === id ? o : x));
      renderOrders();
      toast("✓ Commande mise à jour");
    } catch (err) {
      toast(err.message, true);
    }
  }

  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-toggle], [data-sf], [data-del-order], [data-pid], [data-close], .colors .rm, .colors .add");
    if (!t) return;
    if (t.dataset.toggle) {
      const id = t.dataset.toggle;
      openOrder = openOrder === id ? null : id;
      seenIds.add(id);
      localStorage.setItem("awanoush_seen", JSON.stringify([...seenIds].slice(-500)));
      renderOrders();
    } else if (t.dataset.sf) {
      statusFilter = t.dataset.sf;
      renderOrders();
    } else if (t.dataset.delOrder) {
      if (!confirm("Supprimer définitivement cette commande ?")) return;
      try {
        await api("/api/admin/orders/" + encodeURIComponent(t.dataset.delOrder), { method: "DELETE" });
        orders = orders.filter((o) => o.id !== t.dataset.delOrder);
        renderOrders();
        toast("Commande supprimée");
      } catch (err) { toast(err.message, true); }
    } else if (t.dataset.pid) {
      openProductForm(products.find((p) => p.id === t.dataset.pid));
    } else if (t.dataset.close !== undefined) {
      $("#productModal").classList.remove("open");
    } else if (t.matches(".colors .rm")) {
      t.parentElement.remove();
    } else if (t.matches(".colors .add")) {
      t.insertAdjacentHTML("beforebegin", colorInput("#dca7aa"));
    }
  });

  document.addEventListener("change", (e) => {
    if (e.target.dataset.status) patchOrder(e.target.dataset.status, { status: e.target.value });
    if (e.target.dataset.note) patchOrder(e.target.dataset.note, { adminNote: e.target.value });
  });
  $("#orderSearch").addEventListener("input", (e) => { search = e.target.value.trim(); renderOrders(); });
  $("#refresh").addEventListener("click", () => loadOrders());

  /* ---------- Produits ---------- */
  async function loadProducts() {
    try {
      products = await api("/api/admin/products");
      renderProducts();
    } catch (err) { toast(err.message, true); }
  }

  function renderProducts() {
    $("#prodCount").textContent = `${products.length} produit(s) · ${products.filter((p) => p.visible !== false).length} visible(s)`;
    $("#pgrid").innerHTML = products.length
      ? products
          .map((p) => {
            const out = typeof p.stock === "number" && p.stock <= 0;
            return `
        <div class="pcard ${p.visible === false ? "hidden-p" : ""}" data-pid="${esc(p.id)}">
          ${p.visible === false ? `<span class="tag">Masqué</span>` : out ? `<span class="tag bad">Rupture</span>` : p.badge ? `<span class="tag">${esc(p.badge)}</span>` : ""}
          <div class="img">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : ""}</div>
          <div class="info">
            <h4>${p.brand ? `<small class="muted">${esc(p.brand)}</small><br>` : ""}${esc(p.name)}</h4>
            <div class="meta"><span>${CAT[p.category] || ""}</span><b>${fmt(p.price)}</b></div>
            <div class="meta"><span>Stock : ${typeof p.stock === "number" ? p.stock : "illimité"}</span></div>
          </div>
        </div>`;
          })
          .join("")
      : `<div class="empty">Aucun produit. Cliquez sur « Nouveau produit » pour commencer.</div>`;
  }

  const colorInput = (c) => `<span class="c"><input type="color" value="${esc(c)}"><button type="button" class="rm" title="Retirer">✕</button></span>`;
  let editing = null, imageData = "";

  function openProductForm(p) {
    editing = p || null;
    const f = $("#productForm");
    f.reset();
    $("#pfErr").textContent = "";
    $("#pfTitle").textContent = p ? "Modifier le produit" : "Nouveau produit";
    $("#pfDelete").hidden = !p;
    f.brand.value = p?.brand || "";
    f.name.value = p?.name || "";
    f.category.value = p?.category || "chaussures";
    f.badge.value = p?.badge || "";
    f.price.value = p?.price ?? "";
    f.oldPrice.value = p?.oldPrice ?? "";
    f.stock.value = typeof p?.stock === "number" ? p.stock : "";
    f.visible.checked = p ? p.visible !== false : true;
    f.sizes.value = (p?.sizes || ["36", "37", "38", "39", "40", "41"]).join(", ");
    f.description.value = p?.description || "";
    imageData = p?.image || "";
    f.imageUrl.value = imageData.startsWith("http") ? imageData : "";
    showPreview(imageData);
    $("#pfColors").innerHTML = (p?.colors || ["#1a1214"]).map(colorInput).join("") + `<button type="button" class="add" title="Ajouter une couleur">+</button>`;
    $("#productModal").classList.add("open");
  }

  function showPreview(src) {
    $("#pfPreview").hidden = !src;
    if (src) $("#pfPreview").src = src;
    $("#dropText").hidden = !!src;
  }

  // Réduit la photo (max 1000px, JPEG) pour qu'elle reste légère
  function resizeImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const max = 1000;
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.width * k);
        cv.height = Math.round(img.height * k);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(img.src);
        resolve(cv.toDataURL("image/jpeg", 0.8));
      };
      img.onerror = () => reject(new Error("Image illisible"));
      img.src = URL.createObjectURL(file);
    });
  }

  async function handleFile(file) {
    if (!file || !file.type.startsWith("image/")) return toast("Choisissez une image", true);
    try {
      imageData = await resizeImage(file);
      $("#productForm").imageUrl.value = "";
      showPreview(imageData);
    } catch (err) { toast(err.message, true); }
  }

  $("#pfFile").addEventListener("change", (e) => handleFile(e.target.files[0]));
  const drop = $("#drop");
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => handleFile(e.dataTransfer.files[0]));
  $("#productForm").imageUrl.addEventListener("input", (e) => {
    const v = e.target.value.trim();
    if (/^https:\/\//.test(v)) { imageData = v; showPreview(v); }
  });

  $("#newProduct").addEventListener("click", () => openProductForm(null));
  $("#productModal").addEventListener("click", (e) => { if (e.target.id === "productModal") e.target.classList.remove("open"); });

  $("#productForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const body = {
      brand: f.brand.value,
      name: f.name.value,
      category: f.category.value,
      badge: f.badge.value,
      price: f.price.value,
      oldPrice: f.oldPrice.value,
      stock: f.stock.value,
      visible: f.visible.checked,
      sizes: f.sizes.value.split(",").map((s) => s.trim()).filter(Boolean),
      colors: $$("#pfColors input[type=color]").map((i) => i.value),
      description: f.description.value,
      image: imageData,
    };
    const btn = f.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      const saved = editing
        ? await api("/api/admin/products/" + encodeURIComponent(editing.id), { method: "PUT", body: JSON.stringify(body) })
        : await api("/api/admin/products", { method: "POST", body: JSON.stringify(body) });
      products = editing ? products.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...products];
      renderProducts();
      $("#productModal").classList.remove("open");
      toast("✓ Produit enregistré");
    } catch (err) {
      $("#pfErr").textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  $("#pfDelete").addEventListener("click", async () => {
    if (!editing || !confirm(`Supprimer « ${editing.name} » ? (Astuce : vous pouvez aussi juste le masquer)`)) return;
    try {
      await api("/api/admin/products/" + encodeURIComponent(editing.id), { method: "DELETE" });
      products = products.filter((p) => p.id !== editing.id);
      renderProducts();
      $("#productModal").classList.remove("open");
      toast("Produit supprimé");
    } catch (err) { toast(err.message, true); }
  });

  /* ---------- Paramètres ---------- */
  async function loadSettings() {
    settings = await api("/api/settings");
    const f = $("#settingsForm");
    f.whatsappNumber.value = settings.whatsappNumber || "";
    f.phoneDisplay.value = settings.phoneDisplay || "";
    f.city.value = settings.city || "";
    f.deliveryFee.value = settings.deliveryFee ?? 0;
    f.freeDeliveryFrom.value = settings.freeDeliveryFrom ?? 0;
    for (const k of ["Orange Money", "MTN MoMo", "Moov Money", "Wave"]) f.elements["mm_" + k].value = settings.mobileMoney?.[k] || "";
  }

  $("#settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const mobileMoney = {};
    for (const k of ["Orange Money", "MTN MoMo", "Moov Money", "Wave"]) mobileMoney[k] = f.elements["mm_" + k].value;
    try {
      settings = await api("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({
          whatsappNumber: f.whatsappNumber.value,
          phoneDisplay: f.phoneDisplay.value,
          city: f.city.value,
          deliveryFee: f.deliveryFee.value,
          freeDeliveryFrom: f.freeDeliveryFrom.value,
          mobileMoney,
        }),
      });
      toast("✓ Paramètres enregistrés");
    } catch (err) { toast(err.message, true); }
  });

  /* ---------- Démarrage ---------- */
  let poll;
  async function start() {
    $("#loginView").hidden = true;
    $("#appView").hidden = false;
    await loadOrders();
    if (!token) return;
    loadProducts();
    loadSettings().catch(() => {});
    clearInterval(poll);
    poll = setInterval(() => loadOrders(true), 30000); // vérifie les nouvelles commandes toutes les 30 s
  }

  if (token) start();
})();
