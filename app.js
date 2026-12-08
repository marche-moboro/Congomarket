// ==================== APP.JS ====================

// ================================================================
// ✅ CORRECTION 1 : showPage et DOMContentLoaded supprimés
//    Ces fonctions sont déjà dans index.html en version complète
//    (avec pageHistory, headerTitles, searchBox)
//    Ce fichier ne contient que initBanner() et openAdmin()
// ================================================================

// ================================================================
// BANNER — Défilement automatique + swipe + boutons nav
// Charge d'abord depuis Supabase (banner_slides), fallback Unsplash
// ================================================================
async function initBanner() {
  // Slides par défaut (Unsplash) — utilisés si Supabase ne retourne rien
  const defaultSlides = [
    { url: 'images/banner/tour-nabemba.jpg',          title: '🏙️ Tour Nabemba',           subtitle: 'Le symbole de Brazzaville' },
    { url: 'images/banner/tours-jumelles-mpila.jpg',   title: '🌆 Tours Jumelles — Mpila',  subtitle: 'La modernité au cœur du Congo' },
    { url: 'images/banner/pont-nuit.jpg',              title: '🌉 Un Congo qui brille',     subtitle: 'Nos villes s\'illuminent chaque nuit' },
    { url: 'images/banner/marche-total.jpg',           title: '🛒 Marché Total',            subtitle: 'La vie du grand marché local' },
    { url: 'images/banner/marche-vendeuse.jpg',         title: '🤝 Nos Vendeurs Locaux',     subtitle: 'Le vrai visage du commerce congolais' }
  ];

  let bannerImages = [...defaultSlides];

  // ── Charger les slides personnalisés depuis Supabase ────────
  try {
    const { data: supaSlides } = await db.from(TABLES.BANNER_SLIDES).select('*').order('id');
    if (supaSlides && supaSlides.length > 0) {
// Remplacer uniquement les positions présentes dans Supabase (1-10)
      supaSlides.forEach(s => {
        if (s.id === 10) return; // position 10 = promo plein écran, ne fait pas partie du carrousel
        const idx = s.id - 1; // position 1 → index 0, etc.
        if (idx >= 0 && idx < bannerImages.length) {
          bannerImages[idx] = {
            url:      s.url      || defaultSlides[idx].url,
            title:    s.title    || defaultSlides[idx].title,
            subtitle: s.subtitle || defaultSlides[idx].subtitle
          };
        }
      });
    }
  } catch(e) {
    console.warn('Banner: fallback Unsplash (Supabase inaccessible)', e.message);
  }

  let currentSlide = 0;
  let autoSlide;

  const bannerImg      = document.getElementById('bannerImg');
  const bannerTitle    = document.getElementById('bannerTitle');
  const bannerSubtitle = document.getElementById('bannerSubtitle');
  const dotsContainer  = document.getElementById('bannerDots');

  if (!bannerImg) return;

  // Précharger les images
  bannerImages.forEach(slide => { const img = new Image(); img.src = slide.url; });

  // Créer les points de navigation
  if (dotsContainer) {
    dotsContainer.innerHTML = bannerImages.map((_, i) =>
      `<span class="dot ${i === 0 ? 'active' : ''}" onclick="goToSlide(${i})"></span>`
    ).join('');
  }

  function updateBanner(index) {
    const slide = bannerImages[index];
    bannerImg.style.transition = 'opacity .3s ease, transform .3s ease';
    bannerImg.style.opacity   = '0';
    bannerImg.style.transform = 'translateY(-16px)';
    setTimeout(() => {
      bannerImg.src            = slide.url;
      if (bannerTitle)    bannerTitle.innerText    = slide.title;
      if (bannerSubtitle) bannerSubtitle.innerText = slide.subtitle;
      bannerImg.style.transition = 'none';
      bannerImg.style.transform  = 'translateY(16px)';
      // Forcer le navigateur à appliquer la position de départ avant l'animation
      void bannerImg.offsetWidth;
      bannerImg.style.transition = 'opacity .3s ease, transform .3s ease';
      bannerImg.style.opacity    = '1';
      bannerImg.style.transform  = 'translateY(0)';
    }, 300);
    document.querySelectorAll('.dot').forEach((dot, i) => {
      dot.classList.toggle('active', i === index);
    });
  }

  function resetAutoSlide() {
    clearInterval(autoSlide);
    autoSlide = setInterval(() => {
      currentSlide = (currentSlide + 1) % bannerImages.length;
      updateBanner(currentSlide);
    }, 4000);
  }

  // ── Fonctions globales exposées ──────────────────────────────
  window.goToSlide = function(i) {
    currentSlide = i;
    updateBanner(currentSlide);
    resetAutoSlide();
  };

  // ✅ Boutons avant / arrière
  window.bannerPrev = function() {
    currentSlide = (currentSlide - 1 + bannerImages.length) % bannerImages.length;
    updateBanner(currentSlide);
    resetAutoSlide();
  };

  window.bannerNext = function() {
    currentSlide = (currentSlide + 1) % bannerImages.length;
    updateBanner(currentSlide);
    resetAutoSlide();
  };

  // Démarrer le défilement automatique
  resetAutoSlide();

  // Swipe tactile (vertical : haut ↔ bas)
  let touchStartY = 0;
  bannerImg.addEventListener('touchstart', e => { touchStartY = e.changedTouches[0].screenY; }, {passive:true});
  bannerImg.addEventListener('touchend', e => {
    const diff = touchStartY - e.changedTouches[0].screenY;
    if (Math.abs(diff) > 30) {
      if (diff > 0) window.bannerNext();
      else          window.bannerPrev();
    }
  }, {passive:true});
}

// ================================================================
// ADMIN
// ================================================================
function openAdmin() {
  // ✅ Vérifier que showPage est bien chargé (défini dans index.html)
  if (typeof showPage !== 'function') {
    console.error('openAdmin: showPage non défini — index.html pas encore chargé');
    return;
  }
  showPage('adminLoginPage');
}
// ================================================================
// MODIFIER PIN
// ================================================================
async function saveNewPin() {
  const currentPin = document.getElementById('currentPinInput').value.trim();
  const pin1 = document.getElementById('newPinInput').value.trim();
  const pin2 = document.getElementById('newPinConfirm').value.trim();
  const errEl = document.getElementById('changePinError');
  errEl.style.display = 'none';

  if (!currentPin) { errEl.innerText = 'Entrez votre PIN actuel'; errEl.style.display = 'block'; return; }
  if (pin1.length < 4) { errEl.innerText = 'PIN trop court (minimum 4 chiffres)'; errEl.style.display = 'block'; return; }
  if (pin1 !== pin2)   { errEl.innerText = 'Les PIN ne correspondent pas';         errEl.style.display = 'block'; return; }

  try {
    const sellerCode  = localStorage.getItem('seller_code');
    const livreurCode = localStorage.getItem('livreur_code');

    if (!sellerCode && !livreurCode) {
      errEl.innerText = 'Session expirée, reconnectez-vous';
      errEl.style.display = 'block';
      return;
    }

    const table = livreurCode ? 'delivery_agents' : TABLES.SELLERS;
    const code  = livreurCode || sellerCode;

    const res = await fetch(SUPABASE_URL + '/functions/v1/account-actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + SUPABASE_KEY },
      body: JSON.stringify({ action: 'change_pin', table, code, pin: currentPin, payload: { newPin: pin1 } })
    });
    const result = await res.json();

    if (!result.ok) {
      errEl.innerText = result.error || 'Erreur lors du changement';
      errEl.style.display = 'block';
      return;
    }

    showToast('PIN modifié avec succès ✓', 'success');
    document.getElementById('currentPinInput').value = '';
    document.getElementById('newPinInput').value = '';
    document.getElementById('newPinConfirm').value = '';
  } catch(e) {
    errEl.innerText = 'Erreur: ' + (e.message || '');
    errEl.style.display = 'block';
  }
}

// ================================================================
// Afficher/masquer les champs quantité selon le type de compte
// Appelé au clic sur "Publier un produit"
// ================================================================
function openPublishPage() {
  if (!currentSeller) { showPage('loginPage'); return; }

  const section = window._pubSection || 'B2'; // 'B2' Boutique | 'A' Grossiste | 'B1' Service
  const isGrossiste = (section === 'A') || _isImportSeller();

  const qteSection = document.getElementById('pubQteSection');
  if (qteSection) qteSection.style.display = isGrossiste ? 'block' : 'none';

  populatePubOwnCategories();

  showPage('publishPage');
}

// Remplit la liste "catégorie" selon la section choisie juste avant
// (window._pubSection, défini par choosePubSection()) :
// - 'B2' → grille Boutique & Vendeur (TREE_B2)
// - 'A'  → grille Grossiste (TREE_A)
// - 'B1' → grille Service (TREE_B1)
function populatePubOwnCategories() {
  const picker = document.getElementById('pubCategoryPicker');
  const label  = document.getElementById('pubOwnCategoryLabel');
  const hidden = document.getElementById('pubOwnCategory');
  if (!picker || !hidden) return;

  // Réinitialise la sélection à chaque ouverture d'une nouvelle section
  hidden.value = '';
  if (label) { label.textContent = 'Choisir une catégorie (facultatif)'; label.style.color = '#6b7785'; }
  // Nouveau formulaire : le choix du prix repart à zéro à chaque ouverture
  if (typeof resetPricePicker === 'function') resetPricePicker('pub');
  const arrowEl = document.getElementById('pubOwnCategoryArrow');
  if (arrowEl) arrowEl.style.transform = '';
  picker.style.display = 'none';

  const section = window._pubSection || 'B2';
  let tree = null;
  if (_isImportSeller() && typeof window.mbrImportTree === 'function') tree = window.mbrImportTree();
  else if (section === 'B2')      tree = typeof TREE_B2 !== 'undefined' ? TREE_B2 : null;
  else if (section === 'A')  tree = typeof TREE_A  !== 'undefined' ? TREE_A  : null;
  else if (section === 'B1') tree = typeof TREE_B1 !== 'undefined' ? TREE_B1 : null;

  if (!tree) { picker.innerHTML = ''; return; }

  // Regroupe en tiroirs repliables (accordéon) par section, comme le tiroir
  // catégories côté client (même style, même comportement).
  const sections = [];
  let current = null;
  tree.forEach(c => {
    const secTitle = c.section || '';
    if (!current || current.title !== secTitle) {
      current = { title: secTitle, items: [] };
      sections.push(current);
    }
    current.items.push(c);
  });

  picker.innerHTML = sections.map((s, i) => {
    const secId = `pubCatDrawer${i}`;
    return `
      <button type="button" class="cat-sidebar-subcat-drawer-toggle" onclick="_togglePubCatDrawer('${secId}', this)">
        <span>${escapeHtml(s.title)}</span>
        <span class="cat-sidebar-subcat-drawer-arrow">›</span>
      </button>
      <div id="${secId}" class="cat-sidebar-subcat-drawer-body" style="display:none;">
        ${s.items.map(c =>
          `<button type="button" class="cat-sidebar-subcat-btn" onclick="_selectPubCategory('${c.id}', '${escapeHtml(c.label).replace(/'/g, "\\'")}')">${escapeHtml(c.label)}</button>`
        ).join('')}
      </div>
    `;
  }).join('');
}

// Ouvre/ferme le panneau de choix de catégorie du formulaire de publication
function _togglePubCategoryList() {
  const picker = document.getElementById('pubCategoryPicker');
  const arrowEl = document.getElementById('pubOwnCategoryArrow');
  if (!picker) return;
  const willOpen = picker.style.display === 'none';
  picker.style.display = willOpen ? 'block' : 'none';
  if (arrowEl) arrowEl.style.transform = willOpen ? 'rotate(90deg)' : '';
}

// Accordéon des sections à l'intérieur du panneau — un seul tiroir ouvert à la fois
function _togglePubCatDrawer(secId, btn) {
  const body = document.getElementById(secId);
  if (!body) return;
  const wasOpen = body.style.display === 'block';

  const container = document.getElementById('pubCategoryPicker');
  if (container) {
    container.querySelectorAll('.cat-sidebar-subcat-drawer-body').forEach(el => el.style.display = 'none');
    container.querySelectorAll('.cat-sidebar-subcat-drawer-toggle').forEach(el => el.classList.remove('open'));
  }

  if (!wasOpen) {
    body.style.display = 'block';
    if (btn) btn.classList.add('open');
  }
}

// Sélection d'une catégorie précise → referme le panneau
function _selectPubCategory(id, label) {
  const hidden = document.getElementById('pubOwnCategory');
  const labelEl = document.getElementById('pubOwnCategoryLabel');
  if (hidden) hidden.value = id;
  if (labelEl) { labelEl.textContent = label; labelEl.style.color = '#16222c'; }
  _togglePubCategoryList();
}
window._togglePubCategoryList = _togglePubCategoryList;
window._togglePubCatDrawer    = _togglePubCatDrawer;
window._selectPubCategory     = _selectPubCategory;

// ================================================================
// SÉLECTEUR DE SECTION — Publier / Mes publications / Envoyer en promo / Mes
// promos passent tous par ce choix (Boutique & Vendeur / Grossiste / Service)
// avant d'atteindre leur page cible.
// ================================================================
let _pendingPubAction = null;

const _dashActionTitles = {
  publish:    'Publier — choisir une section',
  myproducts: 'Mes publications — choisir une section',
  sendpromo:  'Envoyer en promo — choisir une section',
  mypromos:   'Mes promos — choisir une section',
};

// Compte fournisseur étranger : un seul espace de publication (rayons Importer + quantités)
function _isImportSeller() { return !!(currentSeller && currentSeller.account_type === 'fournisseur_export'); }
window._isImportSeller = _isImportSeller;

function _dashAction(action) {
  if (!currentSeller) { showPage('loginPage'); return; }
  _pendingPubAction = action;
  if (_isImportSeller()) { choosePubSection('I'); return; }
  const titleEl = document.getElementById('pubSectionChoiceTitle');
  if (titleEl) titleEl.innerText = _dashActionTitles[action] || 'Choisir une section';
  showPage('pubSectionChoicePage');
}

function choosePubSection(section) {
  window._pubSection = section; // 'B2' Boutique | 'A' Grossiste | 'B1' Service
  // ⚠️ On NE remet PAS _pendingPubAction à null ici : si l'utilisateur revient
  // sur cette page de choix (bouton retour) sans repasser par _dashAction(),
  // il doit pouvoir choisir une section à nouveau avec la même action.
  const action = _pendingPubAction;
  if (action === 'publish')          openPublishPage();
  else if (action === 'myproducts')  viewMyProducts();
  else if (action === 'sendpromo')   openSendToPromo();
  else if (action === 'mypromos')    viewMyPromos();
}

window._dashAction      = _dashAction;
window.choosePubSection = choosePubSection;

window.populatePubOwnCategories    = populatePubOwnCategories;
// pour que le wrapper safeAsync() dans index.html puisse les trouver
window.saveNewPin       = saveNewPin;
window.openPublishPage  = openPublishPage;
window.initBanner       = initBanner;
window.openAdmin        = openAdmin;

// ================================================================
// PROMO PLEIN ÉCRAN — utilise la position 10 du banner (banner_slides)
// Cette position n'entre jamais dans le carrousel (voir initBanner) ;
// si elle contient une photo et/ou un texte, on l'affiche en avant-plan,
// une seule fois par visiteur, jusqu'à ce qu'elle soit modifiée ou
// restaurée par défaut (= supprimée) côté admin.
// ================================================================
async function showAdminPromoIfAny() {
  try {
    const { data, error } = await db.from(TABLES.BANNER_SLIDES).select('*').eq('id', 10).maybeSingle();
    if (error) { console.error('[promo] erreur lecture banner_slides #10:', error); return; }
    if (!data || (!data.url && !data.title && !data.subtitle)) { console.log('[promo] position 10 vide — rien à afficher'); return; }

    const freshKey = String(data.updated_at || data.url || data.title || '');
    const seenKey  = localStorage.getItem('moboro_seen_promo10');
    if (seenKey === freshKey) { console.log('[promo] déjà vue sur cet appareil'); return; }

    const overlay = document.getElementById('adminPromoOverlay');
    const imgEl   = document.getElementById('adminPromoImage');
    const textEl  = document.getElementById('adminPromoText');
    if (!overlay || !imgEl || !textEl) { console.error('[promo] élément(s) HTML manquant(s)'); return; }

    if (data.url) { imgEl.src = data.url; imgEl.style.display = 'block'; }
    else { imgEl.style.display = 'none'; }
    textEl.innerText = [data.title, data.subtitle].filter(Boolean).join('\n');
    overlay.style.display = 'flex';
    console.log('[promo] affichée (position 10)');

    localStorage.setItem('moboro_seen_promo10', freshKey);

    // Compteur de vues — stocké dans settings, best effort
    try {
      const { data: viewsRow } = await db.from(TABLES.SETTINGS).select('value').eq('key', 'promo10_views').maybeSingle();
      const newCount = (parseInt(viewsRow && viewsRow.value, 10) || 0) + 1;
      db.from(TABLES.SETTINGS).upsert({ key: 'promo10_views', value: String(newCount) }, { onConflict: 'key' }).catch(() => {});
    } catch (e) { /* compteur non bloquant */ }
  } catch (e) {
    console.error('[promo] erreur inattendue:', e);
  }
}

function closeAdminPromo() {
  const overlay = document.getElementById('adminPromoOverlay');
  if (overlay) overlay.style.display = 'none';
}

window.showAdminPromoIfAny = showAdminPromoIfAny;
window.closeAdminPromo     = closeAdminPromo;

// ================================================================
// TIROIR CATÉGORIES — ouverture/fermeture par glissement (drag)
// en plus du simple tap sur la bande visible
// ================================================================
function initHomeSidebarSwipe() {
  // Le tiroir latéral n'existe plus : le panneau s'ouvre avec le bouton ☰ (en-tête).
  // Fonction conservée (appelée par index.html) mais volontairement vide.
}
window.initHomeSidebarSwipe = initHomeSidebarSwipe;




// ================================================================
// DÉFILEMENT AUTOMATIQUE — remplace les boutons « Voir plus »
// Dès qu'un bouton « Voir plus » arrive près du bas de l'écran (≈ 1 écran avant),
// on déclenche son action automatiquement : la suite se charge toute seule.
// Le bouton reste en place comme filet de sécurité (affiche « Chargement… » ;
// si rien ne se passe en 4 s, il redevient « Voir plus » et se touche à la main).
// Aucune liste n'est modifiée : ça marche pour tous les « Voir plus » du site.
// ================================================================
(function () {
  'use strict';
  if (!('IntersectionObserver' in window) || !('MutationObserver' in window)) return;   // ancien navigateur : les boutons restent

  var LABEL = /^\s*voir plus\b/i;
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      var btn = e.target;
      io.unobserve(btn);
      if (!btn.isConnected || btn.dataset.autoBusy === '1') return;
      btn.dataset.autoBusy = '1';
      btn.textContent = '⏳ Chargement…';
      var before = document.getElementsByTagName('*').length;
      try { btn.click(); } catch (err) { console.warn('auto-scroll:', err); }
      // Surveille le résultat pendant 4 s :
      //  - bouton retiré (cas général)  → rien à faire, le nouveau bouton sera pris en charge ;
      //  - bouton resté mais du contenu a été ajouté (ex. accueil) → on le réarme pour le lot suivant ;
      //  - rien ne se passe (échec / réseau) → on rend le bouton « Voir plus » pour un clic manuel.
      var t0 = Date.now();
      (function check() {
        if (!btn.isConnected) return;
        if (document.getElementsByTagName('*').length !== before) {
          btn.dataset.autoBusy = '0';
          btn.textContent = '⏳ Chargement…';
          io.observe(btn);
          return;
        }
        if (Date.now() - t0 > 4000) {
          btn.dataset.autoBusy = '0'; btn.dataset.autoGiveUp = '1';
          btn.textContent = 'Voir plus'; btn.style.cssText = btn.dataset.autoOrigStyle || '';
          return;
        }
        setTimeout(check, 250);
      })();
    });
  }, { rootMargin: '0px 0px 600px 0px' });

  function arm(btn) {
    if (btn.dataset.autoArmed || btn.dataset.autoGiveUp) return;
    if (!LABEL.test(btn.textContent || '')) return;
    if (!btn.getAttribute('onclick')) return;
    btn.dataset.autoArmed = '1';
    btn.dataset.autoOrigStyle = btn.getAttribute('style') || '';
    // Apparence : simple indicateur discret au lieu d'un gros bouton
    btn.style.cssText = 'background:none;border:none;color:#6b7785;font-size:13px;font-weight:600;padding:12px 0;cursor:pointer;width:100%;';
    btn.textContent = '⏳ Chargement…';
    io.observe(btn);
  }

  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.tagName === 'BUTTON') { arm(root); return; }
    var list = root.querySelectorAll ? root.querySelectorAll('button[onclick]') : [];
    for (var i = 0; i < list.length; i++) arm(list[i]);
  }

  function start() {
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var j = 0; j < added.length; j++) scan(added[j]);
      }
    }).observe(document.body, { childList: true, subtree: true });
    scan(document.body);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
