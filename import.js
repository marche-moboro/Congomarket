/* ================================================================
   import.js — Marché Moboro
   Nouvelle page d'accueil (2 grandes photos : « Achète au Congo » / « Importer »)
   + espace « Importer » (fournisseurs de l'étranger), avec sa propre barre du bas.
   Les pages actuelles du site ne sont ni modifiées ni supprimées.
   Réglages (table settings, gérés dans l'admin, onglet « Importer ») :
     new_home        on | off  → la nouvelle page d'accueil s'ouvre au lancement
     import_section  on | off  → la carte « Importer » est ouverte / « bientôt »
   Dépend de : supabase.js (db, TABLES, TREE_A, TREE_B2, escapeHtml…), sellers.js
   (_productCardHtml, openSellerProducts), index.html (showPage, goHome…).
   ================================================================ */
(function () {
  'use strict';

  var LS_NEWHOME = 'mbr_new_home', LS_IMPORT = 'mbr_import_on', LS_PHOTOS = 'mbr_wl_photos_v1';
  var PHOTO_TTL = 15 * 60 * 1000, PHOTO_COUNT = 5, PAGE_SIZE = 20;
  var NEW_PAGES = ['welcomePage', 'importPage', 'importCatsPage', 'importSuppliersPage'];
  var KEEP_CTX = NEW_PAGES.concat(['helpPage', 'productsPage', 'quickOrderPage', 'newsPage', 'searchResultsPage', 'promosPage']);
  var side = null;                      // 'buy' quand le client est entré par « Achète au Congo »
  var ctx = null;                       // 'welcome' | 'import' | null  → quelle barre du bas
  var timers = [];

  function $(id) { return document.getElementById(id); }
  function esc(s) { return typeof escapeHtml === 'function' ? escapeHtml(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function subActive() { try { return typeof isSubscriptionActive === 'function' && isSubscriptionActive(); } catch (e) { return false; } }
  function toast(m, t) { if (typeof showToast === 'function') showToast(m, t || 'info'); }

  // ---------------------------------------------------------------- réglages
  async function loadSettings() {
    try {
      var r = await db.from(TABLES.SETTINGS).select('key, value').in('key', ['new_home', 'import_section']);
      var seen = {};
      ((r && r.data) || []).forEach(function (x) {
        seen[x.key] = 1;
        lsSet(x.key === 'new_home' ? LS_NEWHOME : LS_IMPORT, x.value === 'off' ? 'off' : 'on');
      });
      if (r && !r.error) {                         // ligne absente = actif par défaut
        if (!seen.new_home) lsSet(LS_NEWHOME, 'on');
        if (!seen.import_section) lsSet(LS_IMPORT, 'on');
      }
    } catch (e) { /* on garde la valeur mémorisée */ }
  }
  function newHomeOn() { return lsGet(LS_NEWHOME, 'on') !== 'off'; }
  function importOn() { return lsGet(LS_IMPORT, 'on') !== 'off'; }

  // ---------------------------------------------------------------- construction des pages
  function navHtml(id, items) {
    return '<nav class="bottom-nav mbr-nav" id="' + id + '">' + items.map(function (it) {
      return '<button class="bottom-nav-item" data-tab="' + it[0] + '" onclick="' + it[3] + '">' +
        '<span class="bottom-nav-icon">' + it[1] + '</span>' + (it[2] ? '<span>' + it[2] + '</span>' : '') + '</button>';
    }).join('') + '</nav>';
  }

  function build() {
    if (!$('mbrSwitch')) {
      var hd = document.querySelector('header');
      if (hd) {
        var sw = document.createElement('div'); sw.id = 'mbrSwitch'; sw.className = 'mbr-switch';
        sw.innerHTML = '<button type="button" class="mbr-sw-buy" onclick="mbrSwitchTo(\'buy\')">Achète au Congo</button><button type="button" class="mbr-sw-imp" onclick="mbrSwitchTo(\'imp\')">Importer</button>';
        hd.parentNode.insertBefore(sw, hd.nextSibling);
        var ht = $('headerTitles');
        if (ht) { ht.style.cursor = 'pointer'; ht.addEventListener('click', function () { if (newHomeOn()) window.mbrShowWelcome(); }); }
      }
    }
    if ($('welcomePage')) return;
    var box = document.createElement('div');
    box.innerHTML =
      // ---- Nouvelle page d'accueil
      '<div class="page" id="welcomePage"><div class="wl-wrap">' +
        '<button type="button" class="wl-card" onclick="mbrWelcomeBuy()"><span class="wl-track" id="wlTrackBuy"></span>' +
          '<span class="wl-label"><b>Achète au Congo</b><small>Boutiques et vendeurs du pays</small></span></button>' +
        '<button type="button" class="wl-card" onclick="mbrWelcomeImport()"><span class="wl-track" id="wlTrackImp"></span>' +
          '<span class="wl-label"><b>Importer</b><small>Fournisseurs de l\'étranger</small></span></button>' +
      '</div></div>' +
      // ---- Importer : accueil (photos des produits fournisseurs)
      '<div class="page" id="importPage"><div class="imp-title">Importer<small>Produits des fournisseurs · quantités min. et max.</small></div>' +
        '<div id="impFeed" class="imp-grid"></div></div>' +
      // ---- Importer : catégories
      '<div class="page" id="importCatsPage">' +
        '<div id="impCatsHome"><div class="imp-title">Catégories<small>Choisissez un rayon</small></div><div id="impCatGrid" class="home-cat-grid"></div></div>' +
        '<div id="impCatsList" style="display:none"><div class="imp-title"><button type="button" class="imp-back" onclick="mbrImportCatsBack()">←</button><span id="impCatTitle"></span></div>' +
          '<div id="impChips" class="imp-chips"></div><div id="impCatFeed" class="imp-grid"></div></div>' +
      '</div>' +
      // ---- Importer : fournisseurs
      '<div class="page" id="importSuppliersPage"><div class="imp-title">Fournisseurs<small>Agences et fournisseurs vérifiés</small></div>' +
        '<div class="imp-filters"><select id="impCountry" onchange="mbrImportSuppliersFilter()"><option value="">Tous les pays</option></select>' +
        '<input id="impSupSearch" type="search" placeholder="Chercher un fournisseur…" oninput="mbrImportSuppliersFilter()"></div>' +
        '<div id="impSuppliers" class="imp-suppliers"></div></div>' +
      // ---- Barres du bas
      navHtml('welcomeNav', [
        ['accueil', '🏠', 'Accueil', "mbrShowWelcome()"],
        ['compte', '👤', 'Compte', "openAccountChoice()"],
        ['aide', '❓', '', "showPage('helpPage')"]]) +
      navHtml('importNav', [
        ['accueil', '🏠', 'Accueil', "mbrOpenImport()"],
        ['cats', '🗂', 'Catégories', "mbrOpenImportCats()"],
        ['fourn', '🏭', 'Fournisseurs', "mbrOpenImportSuppliers()"],
        ['compte', '👤', 'Compte', "openAccountChoice()"],
        ['aide', '❓', '', "showPage('helpPage')"]]);
    while (box.firstChild) document.body.appendChild(box.firstChild);

    // lien discret dans l'ancien accueil pour revenir à la nouvelle page d'accueil
    var foot = document.querySelector('#homePage .footer-bar');
    if (foot && !foot.querySelector('.mbr-to-welcome')) {
      var a = document.createElement('a');
      a.className = 'mbr-to-welcome'; a.href = '#'; a.textContent = 'Accueil Moboro : Acheter ou Importer';
      a.onclick = function (e) { e.preventDefault(); mbrShowWelcome(); };
      foot.appendChild(a);
    }
  }

  // ---------------------------------------------------------------- navigation (barre du bas, en-tête)
  function wrapShowPage() {
    var orig = window.showPage;
    if (typeof orig !== 'function' || orig.__mbr) return;
    var w = function (pageId, fromPop) {
      var r = orig.apply(this, arguments);
      try { afterShow(pageId); } catch (e) { console.warn('import.js afterShow:', e); }
      return r;
    };
    w.__mbr = true;
    window.showPage = w;
    try { showPage = w; } catch (e) { /* déclaration de fonction globale : déjà couverte par window.showPage */ }
  }

  function afterShow(pageId) {
    if (pageId === 'welcomePage') ctx = 'welcome';
    else if (pageId === 'importPage' || pageId === 'importCatsPage' || pageId === 'importSuppliersPage') ctx = 'import';
    else if (KEEP_CTX.indexOf(pageId) < 0) ctx = null;
    var b = document.body;
    if (pageId === 'welcomePage') side = null;
    b.classList.toggle('sw-buy', pageId === 'homePage' && side === 'buy' && newHomeOn());
    b.classList.toggle('sw-imp', ['importPage', 'importCatsPage', 'importSuppliersPage'].indexOf(pageId) > -1);
    b.classList.toggle('nav-welcome', ctx === 'welcome');
    b.classList.toggle('nav-import', ctx === 'import');
    b.classList.toggle('mbr-newpage', NEW_PAGES.indexOf(pageId) > -1);
    if (NEW_PAGES.indexOf(pageId) > -1) {
      var ht = $('headerTitles'); if (ht) ht.classList.remove('hidden');
      var sb = document.querySelector('.search-box'); if (sb) sb.classList.remove('at-top');
    }
    var tab = { welcomePage: 'accueil', importPage: 'accueil', importCatsPage: 'cats', importSuppliersPage: 'fourn', helpPage: 'aide' }[pageId] || '';
    document.querySelectorAll('#welcomeNav .bottom-nav-item, #importNav .bottom-nav-item').forEach(function (btn) {
      btn.classList.toggle('active', !!tab && btn.getAttribute('data-tab') === tab);
    });
    if (pageId !== 'welcomePage') stopSliders();
  }

  // ---------------------------------------------------------------- photos défilantes
  function thumb(u) {
    u = String(u || '');
    if (u.indexOf('ik.imagekit.io') > -1 && u.indexOf('tr=') < 0) return u + (u.indexOf('?') > -1 ? '&' : '?') + 'tr=w-760,h-640,c-at_max,q-75';
    return u;
  }
  function stopSliders() { timers.forEach(function (t) { clearTimeout(t); clearInterval(t); }); timers = []; }

  function mountSlider(el, urls, delay) {
    if (!el) return;
    if (!urls || !urls.length) { el.innerHTML = ''; el.className = 'wl-track wl-empty'; return; }
    el.className = 'wl-track';
    var imgs = urls.map(thumb), slides = imgs.length > 1 ? imgs.concat(imgs[0]) : imgs;
    el.innerHTML = '<span class="wl-strip">' + slides.map(function (u, i) {
      return '<img src="' + esc(u) + '" alt="" decoding="async"' + (i > 1 ? ' loading="lazy"' : '') + ' onerror="this.style.visibility=\'hidden\'">';
    }).join('') + '</span>';
    if (imgs.length < 2) return;
    var strip = el.firstChild, pos = 0, n = imgs.length;
    function step() {
      if (document.hidden || !el.offsetParent) return;
      pos++;
      strip.style.transition = 'transform .8s ease';
      strip.style.transform = 'translateX(-' + (pos * 100) + '%)';
      if (pos === n) timers.push(setTimeout(function () { strip.style.transition = 'none'; strip.style.transform = 'translateX(0)'; pos = 0; }, 850));
    }
    timers.push(setTimeout(function () { timers.push(setInterval(step, 3000)); }, delay || 0));
  }

  // Les 5 premiers vendeurs (ordre du site) → la photo de leur produit le plus récent
  async function topPhotos(kind) {
    var imp = kind === 'imp';
    var tree = imp ? importTree() : (typeof TREE_B2 !== 'undefined' ? TREE_B2 : []);
    var ids = tree.map(function (c) { return c.id; });
    if (!ids.length) return [];
    var q = db.from(TABLES.PRODUCTS)
      .select('seller_id, image, images, created_at, sellers!inner(is_blocked, is_active, is_approved, account_type, subscription_status, position_boutique, position_grossiste)')
      .in('seller_category', ids).eq('is_active', true)
      .eq('sellers.is_blocked', false).eq('sellers.is_active', true);
    if (imp) {
      q = q.eq('sellers.account_type', 'fournisseur_export').eq('sellers.is_approved', true);
      if (subActive()) q = q.eq('sellers.subscription_status', 'en_cours');
    }
    var r = await q.order('created_at', { ascending: false }).limit(400);
    var data = (r && r.data) || [], by = {}, order = [];
    var pf = imp ? 'position_grossiste' : 'position_boutique';
    data.forEach(function (p) {
      var u = p.image || (Array.isArray(p.images) && p.images[0]) || '';
      if (typeof u !== 'string' || !/^https?:\/\//i.test(u)) return;
      var s = by[p.seller_id];
      if (!s) { s = by[p.seller_id] = { id: p.seller_id, n: 0, photo: u, pos: p.sellers ? p.sellers[pf] : null }; order.push(s); }
      s.n++;
    });
    order.sort(function (a, b) {
      var ah = a.pos !== null && a.pos !== undefined, bh = b.pos !== null && b.pos !== undefined;
      if (ah && bh) return a.pos - b.pos; if (ah) return -1; if (bh) return 1; return b.n - a.n;
    });
    return order.slice(0, PHOTO_COUNT).map(function (s) { return s.photo; });
  }

  async function loadWelcomePhotos() {
    var cached = null;
    try { cached = JSON.parse(lsGet(LS_PHOTOS, 'null')); } catch (e) {}
    if (cached) { mountSlider($('wlTrackBuy'), cached.buy, 0); mountSlider($('wlTrackImp'), cached.imp, 700); }
    if (cached && Date.now() - cached.t < PHOTO_TTL) return;
    try {
      var res = await Promise.all([topPhotos('buy').catch(function () { return []; }), topPhotos('imp').catch(function () { return []; })]);
      if (!res[0].length && !res[1].length) return;
      lsSet(LS_PHOTOS, JSON.stringify({ t: Date.now(), buy: res[0], imp: res[1] }));
      if (!cached || JSON.stringify([cached.buy, cached.imp]) !== JSON.stringify(res)) {
        stopSliders(); mountSlider($('wlTrackBuy'), res[0], 0); mountSlider($('wlTrackImp'), res[1], 700);
      }
    } catch (e) { console.warn('welcome photos:', e); }
  }

  // ---------------------------------------------------------------- Accueil Importer : photos produits fournisseurs
  var PSEL = 'id, name, price, description, image, seller_id, is_active, created_at, qte_min, prix_min, qte_max, prix_max, taille, couleur, matiere, seller_category, ' +
    'sellers!inner(id, full_name, phone, quartier, ville, pays, is_blocked, is_active, is_approved, account_type, subscription_status, photo, description, stars, badge, position_grossiste)';

  function importQuery(catIds) {
    var q = db.from(TABLES.PRODUCTS).select(PSEL).in('seller_category', catIds).eq('is_active', true)
      .eq('sellers.account_type', 'fournisseur_export').eq('sellers.is_approved', true)
      .eq('sellers.is_blocked', false).eq('sellers.is_active', true);
    if (subActive()) q = q.eq('sellers.subscription_status', 'en_cours');
    return q.order('position_grossiste', { foreignTable: 'sellers', ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false }).order('id', { ascending: true });
  }
  function treeAIds() { return importTree().map(function (c) { return c.id; }); }
  // Rayons Importer : liste « boutique » (B2) sans le local + rayons Grossiste (A)
  var LOCAL_RE = /charbon|bois de chauffe|p[eé]trole|essence|savon artisanal|gaz & combustible/i;
  var SKIP_SEC = /ALIMENTAIRE & MARCH/i;
  window.mbrImportTree = function () { return importTree(); };
  function importTree() {
    var out = [];
    [typeof TREE_B2 !== 'undefined' ? TREE_B2 : [], typeof TREE_A !== 'undefined' ? TREE_A : []].forEach(function (t) {
      t.forEach(function (c) { if (SKIP_SEC.test(c.section || '') || LOCAL_RE.test(c.label || '')) return; out.push(c); });
    });
    return out;
  }
  function setTypeA() { try { currentCategoryType = 'A'; } catch (e) {} }

  // Liste paginée générique (accueil et catégories) : « Voir plus » est déclenché tout seul par app.js
  function makeFeed(gridId, getIds, emptyMsg) {
    var st = { from: 0, busy: false, token: 0 };
    function more() {
      var wrap = $(gridId + 'More'); if (wrap) wrap.remove();
      return load(false);
    }
    async function load(reset) {
      var grid = $(gridId); if (!grid || (st.busy && !reset)) return;
      if (reset) { st.from = 0; st.token++; grid.innerHTML = '<div class="loading" style="grid-column:1/-1">Chargement...</div>'; }
      var tok = st.token; st.busy = true;
      try {
        var ids = getIds();
        if (!ids.length) { grid.innerHTML = '<p class="imp-empty">' + emptyMsg + '</p>'; return; }
        var r = await importQuery(ids).range(st.from, st.from + PAGE_SIZE - 1);
        if (tok !== st.token) return;
        if (r.error) throw r.error;
        var rows = r.data || [];
        if (reset) grid.innerHTML = '';
        if (!rows.length && st.from === 0) { grid.innerHTML = '<p class="imp-empty">' + emptyMsg + '</p>'; return; }
        grid.insertAdjacentHTML('beforeend', rows.map(function (p) { return _productCardHtml(p, true); }).join(''));
        rows.forEach(function (p) { if (typeof loadProductReviewsSummary === 'function') loadProductReviewsSummary(p.id); });
        st.from += rows.length;
        if (rows.length === PAGE_SIZE) {
          grid.insertAdjacentHTML('beforeend', '<div id="' + gridId + 'More" style="grid-column:1/-1;text-align:center;padding:10px 0 8px;">' +
            '<button type="button" onclick="mbrFeedMore(\'' + gridId + '\')" style="background:#0288c5;color:#fff;border:none;padding:12px 32px;border-radius:99px;font-size:14px;font-weight:600;cursor:pointer;">Voir plus</button></div>');
        }
      } catch (e) {
        console.error('import feed:', e);
        if (reset && grid) grid.innerHTML = '<p class="imp-empty">Erreur de chargement.</p>';
      } finally { if (tok === st.token) st.busy = false; }
    }
    return { load: load, more: more };
  }

  var feedHome = makeFeed('impFeed', treeAIds, 'Aucun produit de fournisseur pour le moment.');
  var catIdsNow = [];
  var feedCat = makeFeed('impCatFeed', function () { return catIdsNow; }, 'Aucun produit dans ce rayon pour le moment.');
  window.mbrFeedMore = function (gridId) { (gridId === 'impFeed' ? feedHome : feedCat).more(); };

  // ---------------------------------------------------------------- Catégories (sections de la liste Grossiste / Importateur)
  function sections() {
    var tree = importTree(), out = [], idx = {};
    tree.forEach(function (c) {
      var s = c.section || ''; if (/NON CLASS/i.test(s)) return;
      if (typeof TREE_A_IDS !== 'undefined' && TREE_A_IDS.has(c.id)) s += '\u0001gros';
      if (!(s in idx)) { idx[s] = out.length; out.push({ section: s, items: [] }); }
      out[idx[s]].items.push(c);
    });
    return out.map(function (g) {
      var gros = /\u0001gros$/.test(g.section), sec = g.section.replace(/\u0001gros$/, '');
      var m = sec.match(/^([^A-Za-zÀ-ÿ0-9]+)\s*(.*)$/u);
      var emoji = m ? (Array.from(m[1].trim())[0] || '📦') : '📦';
      var label = (m ? m[2] : sec).toLowerCase().replace(/(^|[\s&,(-])([a-zà-ÿ])/g, function (x, p, l) { return p + l.toUpperCase(); });
      label = label.replace(/\bEt\b/g, '&');
      if (gros && !/gros/i.test(label)) label += ' · en gros';
      return { emoji: emoji, label: label, items: g.items };
    });
  }
  // Liste des tuiles de l'espace Importer (ordre et noms choisis par le propriétaire)
  var IMP_TILES = [
    ['MODE', [
      ['Robe', '👗', ['robe']], ['Robe de Soirée', '👗', ['robe-de-soiree']], ['Robe de Mariage', '👗', ['robe-de-soiree']],
      ['Wax', '🧵', ['super-wax']], ['Jupe', '👗', ['jupe']], ['Pantalon Femme', '👗', ['pantalon-femme']],
      ['Costume Femme', '👗', ['costume-femme']], ['Basin Femme', '🧵', ['basin-femme']], ['Lacoste & Chemise Femme', '👗', ['lacoste-femme']],
      ['Sous-Vêtements Femme', '👗', ['sous-vetements', 'lingerie-femme']], ['Sandales & Talons', '👟', ['talons', 'sandales-femme']],
      ['Maillot de Bain', '👗', ['maillot-de-bain', 'maillot-de-bain-mode-homme']],
      ['Chemise Homme', '👔', ['chemise']], ['Lacoste & Polo Homme', '👔', ['lacoste-homme', 'polo']],
      ['Pantalon Homme', '👔', ['pantalon-jogging', 'djine']], ['Tissu Homme', '🧵', ['pantalon-tissu']],
      ['Costume Homme', '👔', ['costume-homme']], ['Chaussures de Luxe', '👟', ['chaussures-de-luxe']],
      ['Sandales Homme', '👟', ['sandales-homme']], ['Vareuse', '👔', ['vareuse']], ['Basin Homme', '🧵', ['basin-homme']], ['Short', '👔', ['short']],
      ['Vêtements Bébé', '👶', ['vetements-bebe']], ['Vêtements Garçon', '👶', ['vetements-garcon']], ['Vêtements Fille', '👶', ['vetements-fille']],
      ['Basket', '👟', ['basket']], ['Basket Sécurité', '👟', ['securite']], ['Sandales Femme', '👟', ['sandales-femme']], ['Bottes', '👟', ['bottes']]]],
    ['ACCESSOIRES & BIJOUX', [
      ['Perruques & Mèches', '💄', ['perruques-meches']], ['Sacs à Main', '👜', ['sacs-a-main']], ['Sacs de Voyage', '👜', ['sacs-de-voyage']],
      ['Ceinture', '👔', ['ceinture']], ['Cravate', '👔', ['cravate']], ['Chapeau', '👔', ['chapeau']], ['Montre', '🏷', ['montre']],
      ['Chainette', '🏷', ['chainette']], ['Montre Intelligente', '📱', ['montre-intelligent']], ['Bijoux', '🏷', ['bijoux']], ['Perles', '🏷', ['perles']],
      ['Bijoux Traditionnels', '🏷', ['bijoux-traditionnels']], ['Foulard', '👔', ['foulard']], ['Chaussettes', '👟', ['chaussettes']]]],
    ['BEAUTÉ & BIEN-ÊTRE', [
      ['Produits Cosmétiques', '💄', ['beaute-cosmetiques', 'produits-eclaircissants']], ['Parfums de Luxe', '💄', ['parfums-de-luxe']],
      ['Produit Capillaire', '💄', ['produit-capillaire']], ['Produit de Bain', '💄', ['produit-de-bain']], ['Santé & Bien-être', '💄', ['sante-bien-etre-femme']]]],
    ['TECH & ÉLECTRONIQUE', [
      ['Téléphones (Android, iPhone, Touche)', '📱', ['telephone']], ['Tablette', '📱', ['tablette']], ['Ordinateur', '📱', ['ordinateur']],
      ['Télévision', '📱', ['television']], ['Casque & Écouteurs', '📱', ['casque-ecouteurs']], ['Chargeur', '⚡', ['chargeur']],
      ['Étui Téléphone', '📱', ['etui-telephone']], ['Console & Jeux Vidéo', '📱', ['console-jeux-video']], ['Drones & Caméra', '📷', ['drones-camera']],
      ['Pièces & Accessoires Téléphones', '📱', ['pieces-accessoires']], ['Panneaux Solaires & Kits', '⚡', ['panneaux-solaires-kits-detail']]]],
    ['PRODUITS DE DÉCORATION', [
      ['Meubles', '🏠', ['meubles']], ['Électroménager', '🏠', ['electromenager']], ['Rideau & Tapis', '🏠', ['rideau-tapis']],
      ['Plastique Ménager', '🏠', ['plastique-menager']], ['Éponge', '🏠', ['eponge']]]],
    ['AUTO, SPORT & LOISIRS', [
      ['Accessoires Auto', '🚗', ['accessoires-auto']], ['Motos', '🛵', ['vente-des-motos']], ['Vélos', '🛵', ['vente-des-velos']],
      ['Patin & Skate', '🚗', ['patin-skate']], ['Sport', '🚗', ['articles-de-sport']], ['Pêche & Camping', '🚗', ['objets-de-peche-camping']],
      ['Musique', '🎨', ['instrument-de-musique']]]],
    ['AUTRES', [
      ['Outils des Métiers', '🔧', ['@OUTILS']], ['Occasion d\'Europe', '📦', ['occasion-d-europe']], ['Habit de Travail', '💼', ['habit-de-travail']]]]
  ];

  var secCache = [];
  function sections() {
    var tree = importTree(), byId = {};
    tree.forEach(function (c) { byId[c.id] = c; });
    var out = [];
    IMP_TILES.forEach(function (g) {
      var tiles = [];
      g[1].forEach(function (t) {
        var items = [];
        t[2].forEach(function (id) {
          if (id === '@OUTILS') tree.forEach(function (c) { if (/OUTILS DES M/i.test(c.section || '')) items.push(c); });
          else if (byId[id]) items.push(byId[id]);
        });
        if (items.length) tiles.push({ emoji: t[1], label: t[0], items: items });
      });
      if (tiles.length) out.push({ head: g[0], tiles: tiles });
    });
    return out;
  }

  function renderCats() {
    var groups = sections(); secCache = [];
    $('impCatGrid').className = 'imp-cat-wrap';
    $('impCatGrid').innerHTML = groups.map(function (g) {
      return '<div class="imp-cat-head">' + esc(g.head) + '</div><div class="imp-cat-tiles">' + g.tiles.map(function (t) {
        secCache.push(t);
        return '<button type="button" class="home-cat-item" onclick="mbrImportSection(' + (secCache.length - 1) + ')"><span class="home-cat-ico">' + t.emoji + '</span>' +
          '<span class="home-cat-label">' + esc(t.label) + '</span></button>';
      }).join('') + '</div>';
    }).join('');
    loadTilePhotos();
  }
  // ---- Photos réelles des tuiles : première photo du fournisseur le mieux classé de chaque tuile
  var LS_TILES = 'mbr_tile_photos_v1';
  function tileThumb(u) {
    if (u.indexOf('ik.imagekit.io') > -1 && u.indexOf('tr=') < 0) return u + (u.indexOf('?') > -1 ? '&' : '?') + 'tr=w-240,h-240,c-at_max,q-70';
    return u;
  }
  function applyTilePhotos(map) {
    if (!map) return;
    secCache.forEach(function (t, i) {
      var u = map[t.label]; if (!u) return;
      var btn = document.querySelectorAll('#impCatGrid .home-cat-item')[i]; if (!btn) return;
      var ico = btn.querySelector('.home-cat-ico'); if (!ico || ico.classList.contains('has-photo')) return;
      var img = new Image(); img.alt = ''; img.decoding = 'async';
      img.onload = function () { ico.innerHTML = ''; ico.appendChild(img); ico.classList.add('has-photo'); };
      img.src = tileThumb(u);
    });
  }
  async function loadTilePhotos() {
    var cached = null;
    try { cached = JSON.parse(lsGet(LS_TILES, 'null')); } catch (e) {}
    if (cached) applyTilePhotos(cached.m);
    if (cached && Date.now() - cached.t < PHOTO_TTL) return;
    try {
      var ids = importTree().map(function (c) { return c.id; });
      var q = db.from(TABLES.PRODUCTS)
        .select('seller_id, seller_category, image, images, sellers!inner(is_blocked, is_active, is_approved, account_type, subscription_status, position_grossiste)')
        .in('seller_category', ids).eq('is_active', true)
        .eq('sellers.is_blocked', false).eq('sellers.is_active', true)
        .eq('sellers.account_type', 'fournisseur_export').eq('sellers.is_approved', true);
      if (subActive()) q = q.eq('sellers.subscription_status', 'en_cours');
      var r = await q.order('created_at', { ascending: false }).limit(800);
      var data = (r && r.data) || [], map = {};
      secCache.forEach(function (t) {
        var idset = {}; t.items.forEach(function (c) { idset[c.id] = 1; });
        var by = {}, order = [];
        data.forEach(function (p) {
          if (!idset[p.seller_category]) return;
          var u = p.image || (Array.isArray(p.images) && p.images[0]) || '';
          if (typeof u !== 'string' || !/^https?:\/\//i.test(u)) return;
          var x = by[p.seller_id];
          if (!x) { x = by[p.seller_id] = { n: 0, photo: u, pos: p.sellers ? p.sellers.position_grossiste : null }; order.push(x); }
          x.n++;
        });
        order.sort(function (a, b) {
          var ah = a.pos !== null && a.pos !== undefined, bh = b.pos !== null && b.pos !== undefined;
          if (ah && bh) return a.pos - b.pos; if (ah) return -1; if (bh) return 1; return b.n - a.n;
        });
        if (order.length) map[t.label] = order[0].photo;
      });
      lsSet(LS_TILES, JSON.stringify({ t: Date.now(), m: map }));
      applyTilePhotos(map);
    } catch (e) { console.warn('tile photos:', e); }
  }
  window.mbrImportSection = function (i) {
    var s = secCache[i]; if (!s) return;
    $('impCatsHome').style.display = 'none'; $('impCatsList').style.display = '';
    $('impCatTitle').textContent = s.label;
    $('impChips').style.display = s.items.length > 1 ? '' : 'none';
    $('impChips').innerHTML = '<button type="button" class="imp-chip active" onclick="mbrImportChip(' + i + ',-1,this)">Tout</button>' +
      s.items.map(function (c, k) { return '<button type="button" class="imp-chip" onclick="mbrImportChip(' + i + ',' + k + ',this)">' + esc(c.label) + '</button>'; }).join('');
    catIdsNow = s.items.map(function (c) { return c.id; });
    feedCat.load(true);
    window.scrollTo(0, 0);
  };
  window.mbrImportChip = function (i, k, btn) {
    var s = secCache[i]; if (!s) return;
    document.querySelectorAll('#impChips .imp-chip').forEach(function (b) { b.classList.remove('active'); });
    if (btn) btn.classList.add('active');
    catIdsNow = k < 0 ? s.items.map(function (c) { return c.id; }) : [s.items[k].id];
    feedCat.load(true);
  };
  window.mbrImportCatsBack = function () { $('impCatsList').style.display = 'none'; $('impCatsHome').style.display = ''; };

  // ---------------------------------------------------------------- Fournisseurs
  var suppliers = [];
  async function loadSuppliers() {
    var box = $('impSuppliers'); box.innerHTML = '<div class="loading">Chargement...</div>';
    try {
      var q = db.from(TABLES.SELLERS)
        .select('id, full_name, code, phone, quartier, ville, pays, category, description, photo, stars, badge, is_verified, position_grossiste')
        .eq('account_type', 'fournisseur_export').eq('is_approved', true).eq('is_blocked', false).eq('is_active', true);
      if (subActive()) q = q.eq('subscription_status', 'en_cours');
      var r = await q.order('position_grossiste', { ascending: true, nullsFirst: false }).order('stars', { ascending: false }).limit(200);
      if (r.error) throw r.error;
      suppliers = r.data || [];
      var pays = Array.from(new Set(suppliers.map(function (s) { return (s.pays || '').trim(); }).filter(Boolean))).sort();
      $('impCountry').innerHTML = '<option value="">Tous les pays</option>' + pays.map(function (p) { return '<option value="' + esc(p) + '">' + esc(p) + '</option>'; }).join('');
      renderSuppliers();
    } catch (e) {
      console.error('suppliers:', e);
      box.innerHTML = '<p class="imp-empty">Erreur de chargement.</p>';
    }
  }
  function renderSuppliers() {
    var pays = $('impCountry').value, q = ($('impSupSearch').value || '').trim().toLowerCase();
    var list = suppliers.filter(function (s) {
      if (pays && (s.pays || '').trim() !== pays) return false;
      if (!q) return true;
      return [s.full_name, s.description, s.ville, s.pays, s.category].join(' ').toLowerCase().indexOf(q) > -1;
    });
    $('impSuppliers').innerHTML = list.length ? list.map(function (s) {
      var wa = typeof formatWhatsApp === 'function' ? formatWhatsApp(typeof exportPhoneFor === 'function' ? exportPhoneFor(s.id) : (typeof ADMIN_PHONE !== 'undefined' ? ADMIN_PHONE : '')) : '';
      var where = [s.ville, s.pays].filter(Boolean).join(', ');
      return '<div class="imp-sup">' +
        '<img src="' + esc(s.photo || '') + '" alt="" onerror="this.style.visibility=\'hidden\'">' +
        '<div class="imp-sup-body"><b>' + esc(s.full_name) + (s.is_verified ? ' ✅' : '') + '</b>' +
        (where ? '<span class="imp-sup-where">📍 ' + esc(where) + '</span>' : '') +
        (s.description ? '<span class="imp-sup-desc">' + esc(s.description) + '</span>' : '') +
        '<div class="imp-sup-actions"><button type="button" onclick="mbrOpenSupplier(\'' + esc(s.id) + '\')">Voir les produits</button>' +
        (wa ? '<a href="https://wa.me/' + wa + '?text=' + encodeURIComponent('Bonjour Moboro, je suis intéressé par le fournisseur ' + s.full_name) + '" target="_blank" rel="noopener">Contacter Moboro</a>' : '') + '</div></div></div>';
    }).join('') : '<p class="imp-empty">Aucun fournisseur trouvé.</p>';
  }
  window.mbrImportSuppliersFilter = renderSuppliers;
  window.mbrOpenSupplier = function (id) {
    setTypeA();
    var s = suppliers.filter(function (x) { return String(x.id) === String(id); })[0];
    if (s) window.currentViewedSeller = s;
    if (typeof openSellerProducts === 'function') openSellerProducts(id, 'A');
  };

  // ---------------------------------------------------------------- actions publiques
  window.mbrShowWelcome = function () { build(); showPage('welcomePage'); loadWelcomePhotos(); };
  window.mbrWelcomeBuy = function () { ctx = null; side = 'buy'; goHome(); };
  window.mbrSwitchTo = function (w) { if (w === 'buy') window.mbrWelcomeBuy(); else window.mbrWelcomeImport(); };
  window.mbrWelcomeImport = function () {
    if (!importOn()) { toast('La section Importer ouvre bientôt.', 'info'); return; }
    window.mbrOpenImport();
  };
  window.mbrOpenImport = function () {
    if (!importOn()) { toast('La section Importer ouvre bientôt.', 'info'); return; }
    setTypeA(); showPage('importPage'); feedHome.load(true);
  };
  window.mbrOpenImportCats = function () { setTypeA(); showPage('importCatsPage'); renderCats(); window.mbrImportCatsBack(); };
  window.mbrOpenImportSuppliers = function () { setTypeA(); showPage('importSuppliersPage'); loadSuppliers(); };

  // ---------------------------------------------------------------- lancement
  function activePageId() {
    var ps = document.querySelectorAll('.page'), i, id = null;
    for (i = 0; i < ps.length; i++) {
      var d = ps[i].style.display;
      if (d === 'block' || d === 'flex') id = ps[i].id;
    }
    return id || 'homePage';
  }
  function hasDeepLink() {
    var p = new URLSearchParams(location.search);
    return !!(p.get('produit') || p.get('inscription') || p.get('register'));
  }
  var launched = false;
  function launch() {
    if (launched) return; launched = true;
    if (!newHomeOn() || hasDeepLink()) return;
    var cur = activePageId();
    var h = (location.hash || '').replace('#', '');
    if (cur !== 'homePage' || (h && h !== 'homePage' && h !== 'welcomePage' && NEW_PAGES.indexOf(h) < 0)) return;   // connecté ou page précise : on ne touche à rien
    if (h === 'importPage' && importOn()) { setTypeA(); showPage('importPage', true); feedHome.load(true); return; }
    if (h === 'importCatsPage') { window.mbrOpenImportCats(); return; }
    if (h === 'importSuppliersPage') { window.mbrOpenImportSuppliers(); return; }
    try { history.replaceState({ pageId: 'welcomePage' }, '', '#welcomePage'); } catch (e) {}
    showPage('welcomePage', true);
    loadWelcomePhotos();
  }
  function waitForLoader() {
    var tries = 0;
    (function check() {
      var l = $('appLoader'), hidden = !l || l.style.display === 'none' || getComputedStyle(l).display === 'none';
      if (hidden || tries++ > 100) { launch(); return; }
      setTimeout(check, 60);
    })();
  }

  function init() {
    build();
    wrapShowPage();
    loadSettings().then(function () { /* valeurs mémorisées mises à jour pour la prochaine ouverture */ });
    waitForLoader();
    // pages ouvertes directement par l'adresse (#importPage…) ou le bouton retour
    window.addEventListener('popstate', function () { setTimeout(function () { var id = activePageId(); try { afterShow(id); } catch (e) {} }, 0); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  // ---------------------------------------------------------------- Gestion fournisseur : création d'un compte par le gestionnaire
  function buildGestCreate() {
    if ($('gestCreatePage')) return;
    var box = document.createElement('div');
    box.innerHTML =
      '<div class="page" id="gestCreatePage"><div class="register-page">' +
        '<div class="page-header"><button class="back-btn" onclick="showPage(\'adminDashboard\')">←</button>' +
        '<div><div class="section-title">Créer un fournisseur</div></div></div>' +
        '<div class="form-card" id="gestCreateForm"><h2>Informations</h2>' +
          '<input type="text" id="gcName" placeholder="Nom de l\'entreprise / société / usine *">' +
          '<input type="tel" id="gcPhone" placeholder="WhatsApp avec indicatif (ex : 8613800000000) *" inputmode="numeric">' +
          '<input type="text" id="gcPays" placeholder="Pays *">' +
          '<input type="text" id="gcVille" placeholder="Ville *">' +
          '<input type="text" id="gcAddress" placeholder="Adresse / quartier *">' +
          '<textarea id="gcDesc" placeholder="Description *" rows="3"></textarea>' +
          '<input type="text" id="gcProductType" placeholder="Type de produit">' +
          '<input type="text" id="gcShipMode" placeholder="Moyen d\'expédition">' +
          '<input type="text" id="gcDelayMin" placeholder="Délai minimum (ex : 7 jours)">' +
          '<input type="text" id="gcDelayMax" placeholder="Délai maximum (ex : 15 jours)">' +
          '<input type="text" id="gcAgencyName" placeholder="Agence de transit en collaboration">' +
          '<input type="text" id="gcAgencyContact" placeholder="Contact de l\'agence">' +
          '<input type="text" id="gcPin" placeholder="Code secret (4 chiffres min.)" maxlength="8" inputmode="numeric">' +
          '<button class="primary-btn" id="gcBtn" onclick="mbrGestSubmit()">Créer le compte</button>' +
        '</div>' +
        '<div class="form-card" id="gestCreateDone" style="display:none"></div>' +
      '</div></div>';
    while (box.firstChild) document.body.appendChild(box.firstChild);
  }
  window.mbrGestCreate = function () {
    buildGestCreate();
    ['gcName', 'gcPhone', 'gcPays', 'gcVille', 'gcAddress', 'gcDesc', 'gcProductType', 'gcShipMode', 'gcDelayMin', 'gcDelayMax', 'gcAgencyName', 'gcAgencyContact'].forEach(function (i) { $(i).value = ''; });
    $('gcPin').value = String(Math.floor(1000 + Math.random() * 9000));
    $('gestCreateForm').style.display = ''; $('gestCreateDone').style.display = 'none';
    showPage('gestCreatePage');
  };
  var gestBusy = false;
  window.mbrGestSubmit = async function () {
    if (gestBusy) return;
    var v = function (i) { return ($(i).value || '').trim(); };
    var name = v('gcName'), phone = v('gcPhone').replace(/[^\d]/g, ''), pays = v('gcPays'), ville = v('gcVille'),
      addr = v('gcAddress'), desc = v('gcDesc'), pin = v('gcPin');
    if (!name || !phone || !pays || !ville || !addr || !desc) { showToast('Remplissez tous les champs', 'error'); return; }
    if (phone.length < 8) { showToast('Numéro invalide', 'error'); return; }
    if (pin.length < 4) { showToast('Code secret : 4 chiffres minimum', 'error'); return; }
    gestBusy = true; var btn = $('gcBtn'); btn.disabled = true; btn.textContent = 'Création...';
    try {
      var ex = await db.from(TABLES.SELLERS).select('id').eq('phone', phone).maybeSingle();
      if (ex && ex.data) { showToast('Ce numéro a déjà un compte', 'error'); return; }
      var res = await fetch(SUPABASE_URL + '/functions/v1/register-seller', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + SUPABASE_KEY },
        body: JSON.stringify({ type: 'fournisseur_export', pin: pin, full_name: name, phone: phone, quartier: addr, address: addr,
          ville: ville, category: 'sans-categorie-a', description: desc, pays: pays, photo: '',
          pays_declare: pays, pays_detecte: '—', ville_declaree: ville, ville_detectee: '—' })
      });
      var r = await res.json();
      if (!r.ok) { showToast(r.error || 'Erreur création', 'error'); return; }
      try { await db.from('supplier_infos').insert({ seller_id: r.account.id, company: name, contact: phone, product_type: v('gcProductType'), ship_mode: v('gcShipMode'), delay_min: v('gcDelayMin'), delay_max: v('gcDelayMax'), agency_name: v('gcAgencyName'), agency_contact: v('gcAgencyContact') }); } catch (e) {}
      var code = r.account.code, approved = false;
      try { if (r.account.id && typeof callAdminAction === 'function') { var ap = await callAdminAction('update_seller_admin', { id: r.account.id, is_approved: true }); approved = !!(ap && ap.ok); } } catch (e) {}
      var link = location.origin + location.pathname;
      var msg = 'Bonjour ' + name + ', votre compte fournisseur Marché Moboro est prêt.\nCode : ' + code + '\nCode secret : ' + pin + '\nConnexion : ' + link;
      $('gestCreateForm').style.display = 'none';
      var d = $('gestCreateDone'); d.style.display = '';
      d.innerHTML = '<h2>Compte créé</h2><p style="font-size:14px;line-height:1.7"><b>' + esc(name) + '</b><br>Code : <b>' + esc(code) + '</b><br>Code secret : <b>' + esc(pin) + '</b></p>' +
        (approved ? '' : '<p style="font-size:13px;color:#e8890c">À approuver par l\'administration avant que ses produits s\'affichent.</p>') +
        '<p style="font-size:12px;color:#6b7785">Notez le code secret maintenant : il ne sera plus affiché.</p>' +
        '<a class="primary-btn" style="display:block;text-align:center;text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/' + phone + '?text=' + encodeURIComponent(msg) + '">Envoyer par WhatsApp</a>' +
        '<button class="secondary-btn" style="margin-top:8px" onclick="mbrGestCreate()">Créer un autre</button>' +
        '<button class="secondary-btn" style="margin-top:8px" onclick="openVIPList(\'fournisseur\')">Voir la liste</button>';
      showToast('Compte créé', 'success');
    } catch (e) { showToast('Erreur : ' + (e.message || ''), 'error'); }
    finally { gestBusy = false; btn.disabled = false; btn.textContent = 'Créer le compte'; }
  };
})();
