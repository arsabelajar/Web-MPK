/**
 * Main Application Logic (100% Standalone & Offline Ready)
 * MPK MAN 1 JEMBER Web Application + Role-Based Access (Admin & Sekre)
 */

// Application State
let currentFilterStatus = 'all';
let activeModalQuestionId = null;
let isLoadingAspirasi = true;
let lastFocusedElement = null;

// Initialize on DOM load
document.addEventListener('DOMContentLoaded', async () => {
  initRouting();
  initModalListeners();
  await loadInitialData();

  // Subscribe to realtime updates from server (SSE)
  window.aspirasiStore.onChange(() => {
    renderCounters();
    renderQuestionsList();
  });
  window.aspirasiStore.subscribeRealtime();
});

async function loadInitialData() {
  isLoadingAspirasi = true;
  renderQuestionsList();

  await Promise.all([
    window.authStore.fetchMe(),
    window.aspirasiStore.fetchAll()
  ]);

  isLoadingAspirasi = false;
  renderAuthUI();
  renderCounters();
  renderRoleBanner();
  renderQuestionsList();
}

async function retryLoadAspirasi() {
  isLoadingAspirasi = true;
  renderQuestionsList();
  await window.aspirasiStore.fetchAll();
  isLoadingAspirasi = false;
  renderCounters();
  renderQuestionsList();
}

function initModalListeners() {
  // Close modals when clicking on dark backdrop
  document.addEventListener('click', (e) => {
    if (e.target.classList.contains('custom-modal-backdrop')) {
      closeAllModals();
    }
  });

  // Close modals or mobile menu when pressing Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllModals();
      const mobileMenu = document.getElementById('mobile-menu');
      const mobileToggle = document.getElementById('mobile-menu-toggle');
      if (mobileMenu && mobileMenu.classList.contains('open')) {
        mobileMenu.classList.remove('open');
        if (mobileToggle) {
          mobileToggle.setAttribute('aria-expanded', 'false');
          mobileToggle.focus();
        }
      }
    }
  });
}

function closeAllModals() {
  document.querySelectorAll('.custom-modal-backdrop.open').forEach(m => m.classList.remove('open'));
  activeModalQuestionId = null;
  if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
    lastFocusedElement.focus();
    lastFocusedElement = null;
  }
}

/* =========================================================================
   1. PAGE ROUTING & NAVIGATION (SUBFOLDER URLS: /, /kotaksaran, /pengumuman)
   ========================================================================= */
const PAGE_TO_PATH = {
  'portofolio': '/',
  'kotak-saran': '/kotaksaran',
  'jawaban': '/pengumuman'
};

const PATH_TO_PAGE = {
  '/': 'portofolio',
  '/portofolio': 'portofolio',
  '/kotaksaran': 'kotak-saran',
  '/pengumuman': 'jawaban'
};

function getPageFromLocation() {
  const cleanPath = window.location.pathname.replace(/\/+$/, '') || '/';
  if (PATH_TO_PAGE[cleanPath]) {
    return PATH_TO_PAGE[cleanPath];
  }
  // Support legacy hash links if someone opens #kotak-saran or #jawaban
  const hash = window.location.hash.replace('#', '');
  if (PAGE_TO_PATH[hash]) {
    return hash;
  }
  return 'portofolio';
}

function initRouting() {
  if (window.location.protocol === 'file:') {
    window.addEventListener('hashchange', () => {
      switchPage(getPageFromLocation(), false);
    });
    switchPage(getPageFromLocation(), false);
    return;
  }

  window.addEventListener('popstate', () => {
    switchPage(getPageFromLocation(), false);
  });

  const initialPage = getPageFromLocation();
  const targetPath = PAGE_TO_PATH[initialPage] || '/';
  if (window.location.pathname !== targetPath || window.location.hash) {
    history.replaceState({ pageId: initialPage }, '', targetPath);
  }
  switchPage(initialPage, false);
}

function switchPage(pageId, updateUrl = true) {
  const validPages = ['portofolio', 'kotak-saran', 'jawaban'];
  if (!validPages.includes(pageId)) return;

  if (updateUrl) {
    if (window.location.protocol === 'file:') {
      window.location.hash = pageId;
    } else {
      const targetPath = PAGE_TO_PATH[pageId] || '/';
      if (window.location.pathname !== targetPath) {
        history.pushState({ pageId }, '', targetPath);
      }
    }
  }

  // Update Page View Sections
  validPages.forEach(p => {
    const pageEl = document.getElementById(`page-${p}`);
    if (pageEl) {
      if (p === pageId) {
        pageEl.classList.add('active-page');
      } else {
        pageEl.classList.remove('active-page');
      }
    }
  });

  // Update Desktop Nav Buttons
  validPages.forEach(p => {
    const navBtn = document.getElementById(`nav-btn-${p}`);
    if (navBtn) {
      if (p === pageId) {
        navBtn.classList.add('active');
      } else {
        navBtn.classList.remove('active');
      }
    }
  });

  // Re-render data if entering Page 3
  if (pageId === 'jawaban') {
    renderCounters();
    renderRoleBanner();
    renderQuestionsList();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toggleMobileMenu() {
  const menu = document.getElementById('mobile-menu');
  const toggleBtn = document.getElementById('mobile-menu-toggle');
  if (menu) {
    const isOpen = menu.classList.toggle('open');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }
  }
}

/* =========================================================================
   2. AUTHENTICATION (LOGIN, LOGOUT, ROLE SWITCHING)
   ========================================================================= */
function renderAuthUI() {
  const user = window.authStore.getUser();
  const navUserArea = document.getElementById('nav-user-area');
  const mobileUserArea = document.getElementById('mobile-user-area');
  const toolbarAuthBtn = document.getElementById('toolbar-auth-btn');

  let navHtml = '';
  let mobileHtml = '';
  let toolbarHtml = '';

  if (user) {
    // Logged in user badge and logout button
    const isAdm = user.role === 'admin';
    const roleLabel = isAdm ? 'Admin' : 'Sekretariat';
    const badgeClass = isAdm ? 'user-badge-admin' : 'user-badge-sekre';

    navHtml = `
      <div class="user-badge-nav ${badgeClass}" title="Masuk sebagai ${escapeHtml(user.roleTitle)}">
        <span>${roleLabel}: ${escapeHtml(user.name)}</span>
      </div>
      <button type="button" onclick="handleLogout()" class="btn btn-secondary btn-sm" title="Keluar sesi">
        <span>Keluar</span>
      </button>
    `;

    mobileHtml = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <span class="user-badge-nav ${badgeClass}">
          <span>${roleLabel}: ${escapeHtml(user.name)}</span>
        </span>
        <button type="button" onclick="handleLogout()" class="btn btn-secondary btn-sm">Keluar</button>
      </div>
    `;

    toolbarHtml = `
      <div class="user-badge-nav ${badgeClass}" style="margin-left:auto;">
        <span>Mode Aktif: <strong>${isAdm ? 'Admin Penuh' : 'Sekretariat'}</strong></span>
      </div>
    `;
  } else {
    // Guest view: Show Login Button
    navHtml = `
      <button type="button" onclick="openLoginModal()" class="btn btn-secondary btn-sm">
        <span>Login Pengurus</span>
      </button>
    `;

    mobileHtml = `
      <button type="button" onclick="openLoginModal(); toggleMobileMenu();" class="btn btn-primary btn-sm btn-full">
        <span>Login Pengurus MPK</span>
      </button>
    `;

    toolbarHtml = `
      <button type="button" onclick="openLoginModal()" class="btn btn-secondary btn-sm" style="margin-left:auto;">
        <span>Login Pengurus untuk Menjawab</span>
      </button>
    `;
  }

  if (navUserArea) navUserArea.innerHTML = navHtml;
  if (mobileUserArea) mobileUserArea.innerHTML = mobileHtml;
  if (toolbarAuthBtn) toolbarAuthBtn.innerHTML = toolbarHtml;
}

function openLoginModal() {
  lastFocusedElement = document.activeElement;
  const modal = document.getElementById('login-modal');
  if (modal) {
    modal.classList.add('open');
    const uInput = document.getElementById('login-username');
    if (uInput) uInput.focus();
  }
}

function closeLoginModal() {
  closeAllModals();
}

async function handleLoginSubmit(event) {
  event.preventDefault();

  const uInput = document.getElementById('login-username');
  const pInput = document.getElementById('login-password');
  const u = uInput.value.trim();
  const p = pInput.value.trim();

  try {
    const loggedUser = await window.authStore.login(u, p);
    closeLoginModal();
    if (pInput) pInput.value = '';
    renderAuthUI();
    renderRoleBanner();
    renderQuestionsList();

    if (loggedUser.role === 'admin') {
      showToast(`Selamat datang, Administrator MPK! Hak akses penuh aktif.`, 'success');
    } else {
      showToast(`Selamat datang, Sekretariat MPK! Mode menjawab aspirasi aktif.`, 'success');
    }
  } catch (err) {
    showToast(err.message || 'Username atau password salah. Akses ditolak.', 'warning');
  }
}

async function handleLogout() {
  await window.authStore.logout();
  renderAuthUI();
  renderRoleBanner();
  renderQuestionsList();
  showToast('Anda telah keluar dari sesi pengurus.', 'success');
}

function renderRoleBanner() {
  const bannerContainer = document.getElementById('role-status-banner');
  if (!bannerContainer) return;

  const user = window.authStore.getUser();

  if (!user) {
    bannerContainer.innerHTML = `
      <div class="role-banner">
        <div>
          <strong>Mode Pengunjung (Siswa Umum):</strong> Seluruh aspirasi disajikan secara anonim. Anda dapat membaca dan memberikan dukungan.
        </div>
        <button type="button" onclick="openLoginModal()" class="inline-text-btn">
          Login Pengurus
        </button>
      </div>
    `;
    return;
  }

  if (user.role === 'admin') {
    bannerContainer.innerHTML = `
      <div class="role-banner role-banner-admin">
        <div>
          <strong>Login sebagai Administrator MPK (Akses Penuh):</strong>
          <p style="font-size:0.82rem; margin-top:2px;">Anda berwenang menanggapi, mengedit jawaban, menghapus pertanyaan, dan mengunduh rekap data.</p>
        </div>
        <div class="admin-control-bar">
          <button type="button" onclick="exportDataJSON()" class="btn btn-secondary btn-sm" title="Unduh seluruh data aspirasi ke format JSON">
            <span>Unduh Data Rekap</span>
          </button>
          <button type="button" onclick="resetDataDemo()" class="btn btn-secondary btn-sm" title="Pulihkan data bawaan awal">
            <span>Reset Data Demo</span>
          </button>
        </div>
      </div>
    `;
  } else if (user.role === 'sekre') {
    bannerContainer.innerHTML = `
      <div class="role-banner role-banner-sekre">
        <div>
          <strong>Login sebagai Sekretariat MPK (Mode Menjawab Aspirasi):</strong>
          <p style="font-size:0.82rem; margin-top:2px;">Anda berwenang menulis dan mempublikasikan tanggapan resmi MPK atas aspirasi siswa.</p>
        </div>
        <span class="proker-tag">Hak Akses: Menjawab Aspirasi</span>
      </div>
    `;
  }
}

/* =========================================================================
   3. PAGE 1: PORTOFOLIO INTERACTIONS
   ========================================================================= */
function filterProker(category) {
  const cards = document.querySelectorAll('.proker-card');
  const buttons = document.querySelectorAll('.filter-bar .filter-btn');

  buttons.forEach(btn => {
    if (btn.getAttribute('data-filter') === category) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  cards.forEach(card => {
    const cardCat = card.getAttribute('data-category');
    if (category === 'all' || cardCat === category) {
      card.style.display = 'flex';
    } else {
      card.style.display = 'none';
    }
  });
}

/* =========================================================================
   4. PAGE 2: KOTAK SARAN FORM HANDLING
   ========================================================================= */
function updateCharCount(textarea) {
  const counter = document.getElementById('char-counter');
  if (counter) {
    counter.textContent = `${textarea.value.length} / 600 karakter`;
  }
}

function toggleAnonymousInput(checkbox) {
  const nameInput = document.getElementById('input-author-name');
  if (!nameInput) return;

  if (checkbox.checked) {
    nameInput.value = '';
    nameInput.disabled = true;
    nameInput.placeholder = 'Identitas 100% Dirahasiakan (Anonim)';
    nameInput.style.backgroundColor = 'var(--paper-alt)';
    nameInput.style.cursor = 'not-allowed';
  } else {
    nameInput.disabled = false;
    nameInput.placeholder = 'Contoh: Siswa Kelas XI-IPA (kosongkan jika ingin anonim)';
    nameInput.style.backgroundColor = 'var(--surface)';
    nameInput.style.cursor = 'text';
  }
}

async function handleFormSubmit(event) {
  event.preventDefault();

  const authorInput = document.getElementById('input-author-name');
  const categoryInput = document.getElementById('input-category');
  const questionInput = document.getElementById('input-question');
  const submitBtn = document.getElementById('btn-submit-form');

  const question = questionInput.value.trim();
  const category = categoryInput.value;
  const authorName = authorInput.disabled ? "Anonim" : authorInput.value.trim();

  if (!question) {
    showToast('Harap tuliskan aspirasi atau pertanyaan Anda.', 'warning');
    return;
  }

  // Loading indicator on button
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span>Mengirimkan pesan...</span>';

  try {
    const savedItem = await window.aspirasiStore.addQuestion(question, category, authorName);

    // Reset form
    document.getElementById('feedback-form').reset();
    updateCharCount(document.getElementById('input-question'));
    const anonCheck = document.getElementById('check-anonymous');
    if (anonCheck) {
      anonCheck.checked = false;
      toggleAnonymousInput(anonCheck);
    }

    // Update counters & list
    renderCounters();
    renderQuestionsList();

    // Show standalone confirmation modal with Ticket ID
    openConfirmModal(savedItem.id);
  } catch (err) {
    showToast(err.message || 'Gagal mengirim aspirasi ke server.', 'warning');
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>
      <span>Kirim Aspirasi Sekarang</span>
    `;
  }
}

function openConfirmModal(ticketId) {
  lastFocusedElement = document.activeElement;
  const modal = document.getElementById('confirm-modal');
  const ticketLabel = document.getElementById('confirm-modal-ticket-id');
  if (ticketLabel) ticketLabel.textContent = `#${ticketId}`;
  if (modal) {
    modal.classList.add('open');
    const firstBtn = modal.querySelector('button');
    if (firstBtn) firstBtn.focus();
  }
}

function closeConfirmModalAndStay() {
  closeAllModals();
}

function closeConfirmModalAndGo() {
  closeConfirmModalAndStay();
  switchPage('jawaban');
}

/* =========================================================================
   5. PAGE 3: KUMPULAN JAWABAN (100% ANONIM) + ROLE ACTIONS
   ========================================================================= */
function renderCounters() {
  const stats = window.aspirasiStore.getStats();

  const elTotal = document.getElementById('stat-total');
  const elAnswered = document.getElementById('stat-answered');
  const elInReview = document.getElementById('stat-in-review');
  const elPending = document.getElementById('stat-pending');

  if (elTotal) elTotal.textContent = stats.total;
  if (elAnswered) elAnswered.textContent = stats.answered;
  if (elInReview) elInReview.textContent = stats.inReview;
  if (elPending) elPending.textContent = stats.pending;

  const fAll = document.getElementById('count-filter-all');
  const fAns = document.getElementById('count-filter-answered');
  const fRev = document.getElementById('count-filter-in_review');
  const fPen = document.getElementById('count-filter-pending');

  if (fAll) fAll.textContent = stats.total;
  if (fAns) fAns.textContent = stats.answered;
  if (fRev) fRev.textContent = stats.inReview;
  if (fPen) fPen.textContent = stats.pending;

  const navBadge = document.getElementById('badge-nav-count');
  const navBadgeMobile = document.getElementById('badge-nav-count-mobile');
  if (navBadge) navBadge.textContent = stats.total;
  if (navBadgeMobile) navBadgeMobile.textContent = stats.total;
}

function setStatusFilter(status) {
  currentFilterStatus = status;

  const buttons = document.querySelectorAll('.status-tabs-row .status-tab');
  buttons.forEach(btn => {
    if (btn.getAttribute('data-status') === status) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  renderQuestionsList();
}

function resetFilters() {
  const searchInput = document.getElementById('search-input');
  const catFilter = document.getElementById('filter-category');

  if (searchInput) searchInput.value = '';
  if (catFilter) catFilter.value = 'all';
  setStatusFilter('all');
}

function renderQuestionsList() {
  const container = document.getElementById('questions-container');
  const emptyState = document.getElementById('empty-state');
  const loadingState = document.getElementById('loading-state');
  const errorState = document.getElementById('error-state');
  const errorMsg = document.getElementById('error-state-message');
  if (!container) return;

  if (isLoadingAspirasi) {
    container.innerHTML = '';
    if (emptyState) emptyState.style.display = 'none';
    if (errorState) errorState.style.display = 'none';
    if (loadingState) loadingState.style.display = 'block';
    return;
  }

  if (loadingState) loadingState.style.display = 'none';

  const allItems = window.aspirasiStore.getAll();
  if (window.aspirasiStore.lastError && allItems.length === 0) {
    container.innerHTML = '';
    if (emptyState) emptyState.style.display = 'none';
    if (errorMsg) errorMsg.textContent = window.aspirasiStore.lastError;
    if (errorState) errorState.style.display = 'block';
    return;
  }

  if (errorState) errorState.style.display = 'none';

  const searchInput = document.getElementById('search-input');
  const catFilter = document.getElementById('filter-category');

  const query = searchInput ? searchInput.value.toLowerCase().trim() : '';
  const selectedCat = catFilter ? catFilter.value : 'all';

  let items = allItems;

  // Status Filter
  if (currentFilterStatus !== 'all') {
    items = items.filter(item => item.status === currentFilterStatus);
  }

  // Category Filter
  if (selectedCat !== 'all') {
    items = items.filter(item => item.category === selectedCat);
  }

  // Keyword / Ticket ID Search
  if (query) {
    const cleanIdQuery = query.replace(/^#+/, '');
    items = items.filter(item => {
      const matchQ = item.question.toLowerCase().includes(query);
      const itemIdLower = item.id.toLowerCase();
      const matchId = itemIdLower.includes(cleanIdQuery) || `#${itemIdLower}`.includes(query);
      const matchCat = item.category.toLowerCase().includes(query);
      const matchAns = item.officialAnswer ? item.officialAnswer.toLowerCase().includes(query) : false;
      return matchQ || matchId || matchCat || matchAns;
    });
  }

  // Handle Empty State
  if (items.length === 0) {
    container.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  } else {
    if (emptyState) emptyState.style.display = 'none';
  }

  // Check Current User Role for Permissions
  const isAdm = window.authStore.isAdmin();
  const isSek = window.authStore.isSekre();

  // Generate Card List (STRICTLY ANONYMOUS: No Author Name Shown)
  container.innerHTML = items.map(item => {
    // Status Badge
    let statusBadge = '';
    if (item.status === 'answered') {
      statusBadge = `
        <span class="badge-status badge-answered">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z"/></svg>
          <span>Sudah Terjawab</span>
        </span>
      `;
    } else if (item.status === 'in_review') {
      statusBadge = `
        <span class="badge-status badge-review">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2v6h.01L6 8.01 10 12l-4 4 .01.01H6V22h12v-5.99h-.01L18 16l-4-4 4-3.99-.01-.01H18V2H6z"/></svg>
          <span>Sedang Ditinjau</span>
        </span>
      `;
    } else {
      statusBadge = `
        <span class="badge-status badge-pending">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/></svg>
          <span>Menunggu Respon</span>
        </span>
      `;
    }

    // Official Answer segment
    let answerHtml = '';
    if (item.officialAnswer) {
      answerHtml = `
        <div class="q-answer-box">
          <div class="q-answer-header">
            <div class="q-responder">
              Tanggapan Resmi: ${escapeHtml(item.answeredBy || 'Pengurus MPK MAN 1 Jember')}
            </div>
            <span class="q-answer-date">${escapeHtml(item.answeredAt || '-')}</span>
          </div>
          <div class="q-answer-content">${escapeHtml(item.officialAnswer)}</div>
        </div>
      `;
    } else {
      answerHtml = `
        <div class="q-pending-box">
          Pertanyaan telah tercatat dalam sistem dan sedang dalam antrean pembahasan komisi MPK terkait.
        </div>
      `;
    }

    // Role-Based Actions:
    // - admin: Can Answer/Edit AND Delete
    // - sekre: Can ONLY Answer/Edit (no delete)
    // - guest: Cannot Answer or Delete
    let roleActionsHtml = '';
    if (isAdm) {
      roleActionsHtml = `
        <div class="q-admin-actions">
          <span class="q-admin-label">Aksi Admin</span>
          <button type="button" onclick="openAnswerModal('${item.id}')" class="btn btn-primary btn-sm">
            <span>${item.officialAnswer ? 'Edit Tanggapan' : 'Tanggapi Aspirasi'}</span>
          </button>
          <button type="button" onclick="deleteQuestionItem('${item.id}')" class="btn btn-danger btn-sm" title="Hapus Aspirasi">
            <span>Hapus</span>
          </button>
        </div>
      `;
    } else if (isSek) {
      roleActionsHtml = `
        <div class="q-admin-actions">
          <span class="q-admin-label">Aksi Sekretariat</span>
          <button type="button" onclick="openAnswerModal('${item.id}')" class="btn btn-primary btn-sm">
            <span>${item.officialAnswer ? 'Edit Tanggapan' : 'Jawab Pertanyaan'}</span>
          </button>
        </div>
      `;
    }

    return `
      <article class="q-card">
        <div class="q-header">
          <div class="q-meta">
            <span class="q-ticket-badge">#${escapeHtml(item.id)}</span>
            <span class="q-cat-badge">${escapeHtml(item.category)}</span>
            <span class="q-date">${escapeHtml(item.createdAt)}</span>
          </div>
          <div>${statusBadge}</div>
        </div>

        <p class="q-author-note">Pengirim: <strong>Anonim</strong> (Identitas dirahasiakan)</p>

        <div class="q-question-text">
          ${escapeHtml(item.question)}
        </div>

        ${answerHtml}

        <div class="q-footer">
          <button type="button" onclick="upvoteQuestion('${item.id}')" class="btn-upvote" title="Klik untuk mendukung aspirasi ini">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/></svg>
            <span>Dukung Aspirasi</span>
            <strong>${item.upvotes || 0}</strong>
          </button>

          <span class="q-sender-tag">Siswa MAN 1 Jember</span>
        </div>

        ${roleActionsHtml}
      </article>
    `;
  }).join('');
}

/* =========================================================================
   6. ACTIONS: UPVOTE, ANSWER, DELETE, EXPORT
   ========================================================================= */
async function upvoteQuestion(id) {
  try {
    await window.aspirasiStore.upvote(id);
    renderQuestionsList();
    showToast('Terima kasih telah mendukung aspirasi ini!', 'success');
  } catch (err) {
    showToast(err.message || 'Gagal mendukung aspirasi.', 'warning');
  }
}

function openAnswerModal(id) {
  const user = window.authStore.getUser();
  if (!user) {
    showToast('Harap login sebagai Admin atau Sekre terlebih dahulu untuk menjawab aspirasi.', 'warning');
    openLoginModal();
    return;
  }

  const items = window.aspirasiStore.getAll();
  const target = items.find(item => item.id === id);
  if (!target) return;

  activeModalQuestionId = id;
  
  const modal = document.getElementById('answer-modal');
  const ticketEl = document.getElementById('modal-ticket-id');
  const questionEl = document.getElementById('modal-question-text');
  const statusSelect = document.getElementById('modal-input-status');
  const responderInput = document.getElementById('modal-input-responder');
  const answerText = document.getElementById('modal-input-answer');

  if (ticketEl) ticketEl.textContent = `#${target.id} (${target.category})`;
  if (questionEl) questionEl.textContent = `"${target.question}"`;
  if (statusSelect) statusSelect.value = target.status || 'answered';

  // Default responder name based on role
  if (responderInput) {
    if (target.answeredBy) {
      responderInput.value = target.answeredBy;
    } else if (user.role === 'sekre') {
      responderInput.value = 'Sekretariat MPK MAN 1 Jember';
    } else {
      responderInput.value = 'Pengurus MPK MAN 1 Jember';
    }
  }

  if (answerText) answerText.value = target.officialAnswer || '';

  if (modal) {
    lastFocusedElement = document.activeElement;
    modal.classList.add('open');
    if (statusSelect) statusSelect.focus();
  }
}

function closeAnswerModal() {
  closeAllModals();
}

async function saveAnswerFromModal() {
  if (!activeModalQuestionId) return;

  const status = document.getElementById('modal-input-status').value;
  const responder = document.getElementById('modal-input-responder').value;
  const answer = document.getElementById('modal-input-answer').value;

  if (!answer.trim()) {
    showToast('Teks jawaban tidak boleh kosong.', 'warning');
    return;
  }

  try {
    await window.aspirasiStore.answerQuestion(activeModalQuestionId, answer, status, responder);
    closeAnswerModal();
    renderCounters();
    renderQuestionsList();
    showToast('Tanggapan resmi berhasil dipublikasikan di /pengumuman!', 'success');
  } catch (err) {
    showToast(err.message || 'Gagal menyimpan tanggapan.', 'warning');
  }
}

async function deleteQuestionItem(id) {
  if (!window.authStore.isAdmin()) {
    showToast('Akses ditolak: Hanya Admin yang berhak menghapus pertanyaan.', 'warning');
    return;
  }

  if (confirm(`[Hak Admin] Yakin ingin menghapus pertanyaan #${id}?`)) {
    try {
      await window.aspirasiStore.deleteQuestion(id);
      renderCounters();
      renderQuestionsList();
      showToast('Pertanyaan berhasil dihapus oleh Admin.', 'success');
    } catch (err) {
      showToast(err.message || 'Gagal menghapus pertanyaan.', 'warning');
    }
  }
}

async function resetDataDemo() {
  if (!window.authStore.isAdmin()) {
    showToast('Hanya Admin yang berhak mereset data demo.', 'warning');
    return;
  }

  if (confirm('[Hak Admin] Pulihkan data contoh bawaan? Seluruh aspirasi baru akan direset.')) {
    try {
      await window.aspirasiStore.resetToDefault();
      renderCounters();
      renderQuestionsList();
      showToast('Data contoh bawaan berhasil dipulihkan.', 'success');
    } catch (err) {
      showToast(err.message || 'Gagal mereset data.', 'warning');
    }
  }
}

async function exportDataJSON() {
  if (!window.authStore.isAdmin()) {
    showToast('Hanya Admin yang berhak mengekspor data.', 'warning');
    return;
  }

  try {
    const items = await window.aspirasiStore.exportAll();
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(items, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `rekap-aspirasi-mpk-${new Date().toISOString().slice(0,10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();

    showToast('File rekap data aspirasi berhasil diunduh.', 'success');
  } catch (err) {
    showToast(err.message || 'Gagal mengekspor data.', 'warning');
  }
}

/* =========================================================================
   7. UTILITIES (STANDALONE TOAST & HTML ESCAPER)
   ========================================================================= */
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast-msg toast-${type}`;
  toast.textContent = message;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(40px)';
    toast.style.transition = 'all 0.25s ease';
    setTimeout(() => toast.remove(), 250);
  }, 3200);
}

function escapeHtml(string) {
  if (!string) return '';
  return String(string)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
