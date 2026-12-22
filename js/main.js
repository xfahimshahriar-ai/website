/* ============================================================
   FAHIM SHAHRIAR — MAIN FRONTEND APPLICATION (Firebase-backed)
   ============================================================ */

import {
  fetchPublishedCollection,
  submitContactMessage,
  submitServiceBooking,
  INITIAL_SEED_DATA
} from './firebase-db.js';

const state = {
  resources: [],
  gallery: [],
  projects: [],
  blogs: [],
  services: [],
  achievements: [],
  testimonials: [],
  cvs: [],
  filters: {
    resource: 'All',
    resourceQuery: '',
    gallery: 'All',
    project: 'All'
  },
  galleryLimit: 6,
  lightboxItems: [],
  lightboxIndex: 0,
  selectedService: null,
  activeShareUrl: ''
};

function esc(val) {
  return String(val ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function safeUrl(val) {
  const s = String(val ?? '').trim();
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

function showToast(message) {
  const el = document.getElementById('siteToast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('show'), 2800);
}

function attachImageFallbacks(root = document) {
  root.querySelectorAll('img[data-fallback-label]').forEach((img) => {
    if (img.dataset.bound) return;
    img.dataset.bound = '1';
    img.addEventListener('error', () => {
      const label = img.dataset.fallbackLabel || img.alt || 'Image unavailable';
      const fallback = document.createElement('div');
      fallback.className = 'img-fallback';
      fallback.textContent = label;
      img.replaceWith(fallback);
    }, { once: true });
  });
}

/* ---- THEME & NAVIGATION ---- */
function initTheme() {
  const saved = localStorage.getItem('fahim-theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);

  document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('fahim-theme', next);
  });
}

function initNavigation() {
  const menuBtn = document.getElementById('mobileMenuBtn');
  const nav = document.getElementById('primaryNav');
  menuBtn?.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  nav?.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      nav.classList.remove('open');
      menuBtn?.setAttribute('aria-expanded', 'false');
    });
  });

  const sections = ['home', 'resources', 'gallery', 'projects', 'contact']
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const id = entry.target.id;
      document.querySelectorAll('.nav-link, .mobile-tab').forEach((a) => {
        a.classList.toggle('active', a.getAttribute('href') === `#${id}`);
      });
    });
  }, { rootMargin: '-40% 0px -50% 0px' });

  sections.forEach((sec) => observer.observe(sec));

  // Scroll progress bar & back-to-top button
  const progressBar = document.getElementById('scrollProgress');
  const topBtn = document.getElementById('topBtn');
  window.addEventListener('scroll', () => {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const docHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
    if (progressBar) {
      const pct = docHeight > 0 ? Math.min(100, (scrollTop / docHeight) * 100) : 0;
      progressBar.style.width = `${pct}%`;
    }
    if (topBtn) {
      topBtn.classList.toggle('show', scrollTop > 420);
    }
  }, { passive: true });
  topBtn?.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  // Floating multi-channel chat speed-dial
  const chatWrap = document.getElementById('floatingChatContainer');
  const chatTrigger = document.getElementById('floatingChatTrigger');
  chatTrigger?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = chatWrap.classList.toggle('open');
    chatTrigger.setAttribute('aria-expanded', String(isOpen));
  });
  document.addEventListener('click', (e) => {
    if (chatWrap && !chatWrap.contains(e.target)) {
      chatWrap.classList.remove('open');
      chatTrigger?.setAttribute('aria-expanded', 'false');
    }
  });
}

/* ---- SINGLE-LINE FILTER BAR WITH "more..." OVERFLOW ---- */
const filterBarResizeObservers = new Map();

function closeAllFilterMenus(exceptMenu = null) {
  document.querySelectorAll('.seg-more-menu').forEach((menu) => {
    if (menu !== exceptMenu) {
      menu.hidden = true;
      const btn = menu.previousElementSibling;
      btn?.setAttribute('aria-expanded', 'false');
    }
  });
}

function layoutSingleLineFilterBar(bar, categories, activeValue, onSelect) {
  const prevObserver = filterBarResizeObservers.get(bar.id);
  if (prevObserver) {
    prevObserver.disconnect();
    filterBarResizeObservers.delete(bar.id);
  }

  const measureAndRender = () => {
    if (!bar.isConnected) return;
    const containerWidth = bar.clientWidth;
    if (!containerWidth) {
      bar.innerHTML = categories.map((cat) => (
        `<button type="button" role="tab" aria-selected="${cat === activeValue}" class="seg-btn${cat === activeValue ? ' active' : ''}" data-cat="${esc(cat)}">${esc(cat)}</button>`
      )).join('');
      bar.querySelectorAll('[data-cat]').forEach((btn) => {
        btn.addEventListener('click', () => onSelect(btn.dataset.cat));
      });
      return;
    }

    // Render all buttons transiently to measure real pixel widths
    bar.innerHTML = categories.map((cat) => (
      `<button type="button" role="tab" aria-selected="${cat === activeValue}" class="seg-btn${cat === activeValue ? ' active' : ''}" data-cat="${esc(cat)}">${esc(cat)}</button>`
    )).join('') + '<button type="button" class="seg-btn seg-more-btn" data-measure-more="1">more...</button>';

    const buttons = [...bar.querySelectorAll('.seg-btn:not([data-measure-more])')];
    const moreMeasureBtn = bar.querySelector('[data-measure-more]');
    const gap = 8;
    const moreWidth = moreMeasureBtn ? moreMeasureBtn.offsetWidth : 78;

    const widths = buttons.map((b) => b.offsetWidth);
    const totalAllWidth = widths.reduce((sum, w, i) => sum + w + (i > 0 ? gap : 0), 0);

    let visibleCount = categories.length;
    if (totalAllWidth > containerWidth) {
      let used = 0;
      visibleCount = 0;
      for (let i = 0; i < widths.length; i++) {
        const needed = (i > 0 ? gap : 0) + widths[i];
        const remainingNeedMore = i < widths.length - 1 ? gap + moreWidth : 0;
        if (used + needed + remainingNeedMore <= containerWidth) {
          used += needed;
          visibleCount += 1;
        } else {
          break;
        }
      }
      visibleCount = Math.max(1, visibleCount);
    }

    const visibleCats = categories.slice(0, visibleCount);
    const overflowCats = categories.slice(visibleCount);

    // Ensure active category stays visible on the main line if it overflowed
    const activeIdx = overflowCats.indexOf(activeValue);
    if (activeIdx !== -1 && visibleCats.length > 1) {
      const swapOut = visibleCats.pop();
      visibleCats.push(activeValue);
      overflowCats.splice(activeIdx, 1, swapOut);
    }

    const visibleHtml = visibleCats.map((cat) => (
      `<button type="button" role="tab" aria-selected="${cat === activeValue}" class="seg-btn${cat === activeValue ? ' active' : ''}" data-cat="${esc(cat)}">${esc(cat)}</button>`
    )).join('');

    const overflowHtml = overflowCats.length
      ? `
        <div class="seg-more-wrap">
          <button type="button" class="seg-btn seg-more-btn${overflowCats.includes(activeValue) ? ' active' : ''}" aria-haspopup="menu" aria-expanded="false">more...</button>
          <div class="seg-more-menu" role="menu" hidden>
            ${overflowCats.map((cat) => (
              `<button type="button" role="menuitem" class="seg-more-item${cat === activeValue ? ' active' : ''}" data-cat="${esc(cat)}">${esc(cat)}</button>`
            )).join('')}
          </div>
        </div>
      `
      : '';

    bar.innerHTML = visibleHtml + overflowHtml;

    bar.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeAllFilterMenus();
        onSelect(btn.dataset.cat);
      });
    });

    const moreBtn = bar.querySelector('.seg-more-wrap > .seg-more-btn');
    const moreMenu = bar.querySelector('.seg-more-menu');
    if (moreBtn && moreMenu) {
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = moreMenu.hidden;
        closeAllFilterMenus(moreMenu);
        moreMenu.hidden = !willOpen;
        moreBtn.setAttribute('aria-expanded', String(willOpen));
      });
    }
  };

  measureAndRender();

  if (typeof ResizeObserver !== 'undefined') {
    let lastW = bar.clientWidth;
    const ro = new ResizeObserver(() => {
      const w = bar.clientWidth;
      if (Math.abs(w - lastW) > 6) {
        lastW = w;
        measureAndRender();
      }
    });
    ro.observe(bar);
    filterBarResizeObservers.set(bar.id, ro);
  }
}

function renderFilterBar(containerId, items, activeValue, onSelect) {
  const bar = document.getElementById(containerId);
  if (!bar) return;
  const categories = ['All', ...new Set(items.map((i) => String(i.category || '').trim()).filter(Boolean))];
  if (categories.length <= 2) {
    bar.innerHTML = '';
    const prevObserver = filterBarResizeObservers.get(containerId);
    if (prevObserver) {
      prevObserver.disconnect();
      filterBarResizeObservers.delete(containerId);
    }
    return;
  }
  layoutSingleLineFilterBar(bar, categories, activeValue, onSelect);
}

/* ---- RENDER: RESOURCES & PDFs ---- */
function renderResources() {
  const grid = document.getElementById('resourcesGrid');
  if (!grid) return;

  renderFilterBar('resourceFilterBar', state.resources, state.filters.resource, (cat) => {
    state.filters.resource = cat;
    renderResources();
  });

  const q = state.filters.resourceQuery.trim().toLowerCase();
  const filtered = state.resources.filter((item) => {
    const matchCat = state.filters.resource === 'All' || item.category === state.filters.resource;
    const matchQuery = !q || [item.title, item.subject, item.category, item.description, item.fileType]
      .some((v) => String(v || '').toLowerCase().includes(q));
    return matchCat && matchQuery;
  });

  const metricEl = document.getElementById('metricResourceCount');
  if (metricEl) metricEl.textContent = `${state.resources.length}+`;

  if (!filtered.length) {
    grid.innerHTML = '<div class="empty-state">No study resources match your search.</div>';
    return;
  }

  grid.innerHTML = filtered.map((item) => {
    const url = safeUrl(item.fileUrl);
    const meta = [item.category, item.fileType, item.fileSize].filter(Boolean).join(' · ');
    return `
      <article class="resource-card" id="res-${esc(item.id)}">
        <div class="meta-line">${esc(meta)}</div>
        <h3 class="card-title">${esc(item.title)}</h3>
        <p class="card-desc">${esc(item.description || item.subject || '')}</p>
        <div class="card-footer">
          <span class="meta-line">${esc(item.subject || 'General')}</span>
          ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="card-link-action">Open / Download →</a>` : ''}
        </div>
      </article>
    `;
  }).join('');
}

function renderCvs() {
  const strip = document.getElementById('cvStrip');
  const list = document.getElementById('cvList');
  if (!strip || !list) return;
  if (!state.cvs.length) {
    strip.hidden = true;
    return;
  }
  strip.hidden = false;
  list.innerHTML = state.cvs.map((cv) => {
    const url = safeUrl(cv.downloadUrl);
    return url
      ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" title="${esc(cv.accessNote || cv.title)}">${esc(cv.title)}</a>`
      : '';
  }).join('');
}

/* ---- RENDER: GALLERY & LIGHTBOX ---- */
function renderGallery() {
  const grid = document.getElementById('galleryGrid');
  const moreRow = document.getElementById('galleryMoreRow');
  const moreBtn = document.getElementById('galleryMoreBtn');
  if (!grid) return;

  renderFilterBar('galleryFilterBar', state.gallery, state.filters.gallery, (cat) => {
    state.filters.gallery = cat;
    state.galleryLimit = 6;
    renderGallery();
  });

  const filtered = state.gallery.filter((p) => (
    state.filters.gallery === 'All' || p.category === state.filters.gallery
  ));
  state.lightboxItems = filtered;

  if (!filtered.length) {
    grid.innerHTML = '<div class="empty-state">No photos found in this category.</div>';
    if (moreRow) moreRow.hidden = true;
    return;
  }

  const visible = filtered.slice(0, state.galleryLimit);
  grid.innerHTML = visible.map((photo, idx) => {
    const url = safeUrl(photo.imageUrl);
    return `
      <button type="button" class="gallery-tile" data-idx="${idx}" aria-label="${esc(photo.caption || 'Open photo')}">
        <img src="${esc(url)}" alt="${esc(photo.caption || photo.category)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-fallback-label="${esc(photo.caption || 'Photo')}" />
        <div class="gallery-tile-scrim">
          <span class="gallery-tile-caption">${esc(photo.caption || 'Campus moment')}</span>
          <span class="gallery-tile-cat">${esc(photo.category || 'Gallery')}</span>
        </div>
      </button>
    `;
  }).join('');

  attachImageFallbacks(grid);
  grid.querySelectorAll('.gallery-tile').forEach((tile) => {
    tile.addEventListener('click', () => openLightbox(Number(tile.dataset.idx)));
  });

  if (moreRow && moreBtn) {
    const hasMore = filtered.length > visible.length;
    moreRow.hidden = !hasMore;
    if (hasMore) {
      moreBtn.textContent = `Show more photos (${filtered.length - visible.length} remaining)`;
    }
  }
}

function openLightbox(index) {
  if (!state.lightboxItems.length) return;
  state.lightboxIndex = (index + state.lightboxItems.length) % state.lightboxItems.length;
  const item = state.lightboxItems[state.lightboxIndex];
  const lb = document.getElementById('galleryLightbox');
  const img = document.getElementById('lightboxImg');
  const meta = document.getElementById('lightboxMeta');
  const cap = document.getElementById('lightboxCaption');
  const dl = document.getElementById('lightboxDownloadBtn');

  if (img) {
    img.src = safeUrl(item.imageUrl);
    img.alt = item.caption || 'Gallery photo';
  }
  if (meta) meta.textContent = `${state.lightboxIndex + 1} / ${state.lightboxItems.length} · ${item.category || 'Gallery'}`;
  if (cap) cap.textContent = item.caption || '';
  if (dl) dl.href = safeUrl(item.imageUrl) || '#';

  lb?.classList.add('open');
  lb?.setAttribute('aria-hidden', 'false');
}

function closeLightbox() {
  const lb = document.getElementById('galleryLightbox');
  lb?.classList.remove('open');
  lb?.setAttribute('aria-hidden', 'true');
}

/* ---- RENDER: PROJECTS & WRITING ---- */
function renderProjects() {
  const grid = document.getElementById('projectsGrid');
  if (!grid) return;

  renderFilterBar('projectFilterBar', state.projects, state.filters.project, (cat) => {
    state.filters.project = cat;
    renderProjects();
  });

  const filtered = state.projects.filter((p) => (
    state.filters.project === 'All' || p.category === state.filters.project
  ));

  if (!filtered.length) {
    grid.innerHTML = '<div class="empty-state">No projects found in this category.</div>';
    return;
  }

  grid.innerHTML = filtered.map((proj) => {
    const cover = safeUrl(proj.imageUrl);
    const link = safeUrl(proj.link);
    return `
      <article class="work-card" id="proj-${esc(proj.id)}">
        ${cover ? `<img class="work-card-cover" src="${esc(cover)}" alt="${esc(proj.title)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-fallback-label="${esc(proj.title)}" />` : ''}
        <div class="meta-line">${esc(proj.category || 'Project')}</div>
        <h3 class="card-title">${esc(proj.title)}</h3>
        <p class="card-desc">${esc(proj.description)}</p>
        <div class="card-footer">
          <button type="button" class="text-btn" data-open-project="${esc(proj.id)}">Details</button>
          ${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer" class="card-link-action">Visit →</a>` : ''}
        </div>
      </article>
    `;
  }).join('');

  attachImageFallbacks(grid);
  grid.querySelectorAll('[data-open-project]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const proj = state.projects.find((p) => p.id === btn.dataset.openProject);
      if (!proj) return;
      openDetailModal({
        meta: proj.category || 'Project',
        title: proj.title,
        text: [proj.description, proj.details].filter(Boolean).join('\n\n'),
        imageUrl: proj.imageUrl,
        link: proj.link
      });
    });
  });
}

function renderBlogs() {
  const grid = document.getElementById('blogGrid');
  if (!grid) return;

  if (!state.blogs.length) {
    grid.innerHTML = '<div class="empty-state">No articles published yet.</div>';
    return;
  }

  grid.innerHTML = state.blogs.map((post) => {
    const cover = safeUrl(post.imageUrl);
    const meta = [post.category, post.date, post.readTime].filter(Boolean).join(' · ');
    return `
      <article class="work-card" id="blog-${esc(post.id)}">
        ${cover ? `<img class="work-card-cover" src="${esc(cover)}" alt="${esc(post.title)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-fallback-label="${esc(post.title)}" />` : ''}
        <div class="meta-line tabular-nums">${esc(meta)}</div>
        <h3 class="card-title">${esc(post.title)}</h3>
        <p class="card-desc">${esc(post.summary)}</p>
        <div class="card-footer">
          <button type="button" class="card-link-action btn-link-reset" data-open-blog="${esc(post.id)}">Read Article →</button>
        </div>
      </article>
    `;
  }).join('');

  attachImageFallbacks(grid);
  grid.querySelectorAll('[data-open-blog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const post = state.blogs.find((b) => b.id === btn.dataset.openBlog);
      if (!post) return;
      openDetailModal({
        meta: [post.category, post.date, post.readTime].filter(Boolean).join(' · '),
        title: post.title,
        text: post.content || post.summary,
        imageUrl: post.imageUrl,
        link: post.link
      });
    });
  });
}

/* ---- RENDER: ACHIEVEMENTS, SERVICES, TESTIMONIALS ---- */
function renderAchievements() {
  const list = document.getElementById('achievementsList');
  if (!list) return;
  if (!state.achievements.length) {
    list.innerHTML = '<div class="empty-state">No achievements added yet.</div>';
    return;
  }
  list.innerHTML = state.achievements.map((a) => `
    <div class="list-row">
      <div class="list-row-top">
        <span class="list-row-title">${esc(a.title)}</span>
        <span class="list-row-meta tabular-nums">${esc(a.year || '')}</span>
      </div>
      <p class="list-row-desc">${esc(a.description)}</p>
    </div>
  `).join('');
}

function renderServices() {
  const list = document.getElementById('servicesList');
  if (!list) return;
  if (!state.services.length) {
    list.innerHTML = '<div class="empty-state">No services listed currently.</div>';
    return;
  }
  list.innerHTML = state.services.map((s) => `
    <div class="list-row">
      <div class="list-row-top">
        <span class="list-row-title">${esc(s.title)}</span>
        <span class="list-row-meta tabular-nums">${esc(s.price || '')}</span>
      </div>
      <p class="list-row-desc">${esc(s.description)}</p>
      <button type="button" class="text-btn list-row-action" data-book-service="${esc(s.id)}">Request this service →</button>
    </div>
  `).join('');

  list.querySelectorAll('[data-book-service]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const svc = state.services.find((s) => s.id === btn.dataset.bookService);
      if (svc) openBookingModal(svc);
    });
  });
}

function renderTestimonials() {
  const grid = document.getElementById('testimonialsGrid');
  if (!grid) return;
  const block = document.getElementById('testimonials');
  if (!state.testimonials.length) {
    if (block) block.hidden = true;
    return;
  }
  if (block) block.hidden = false;
  grid.innerHTML = state.testimonials.map((t) => {
    const link = safeUrl(t.link);
    const meta = [t.role, t.about].filter(Boolean).join(' · ');
    return `
      <blockquote class="quote-card">
        <p class="quote-text">“${esc(t.feedback)}”</p>
        <footer class="quote-author">
          <strong>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(t.name)}</a>` : esc(t.name)}</strong>
          <span>${esc(meta)}</span>
        </footer>
      </blockquote>
    `;
  }).join('');
}

/* ---- MODALS ---- */
function openDetailModal({ meta, title, text, imageUrl, link }) {
  const modal = document.getElementById('detailModal');
  const img = document.getElementById('detailModalImage');
  const extBtn = document.getElementById('detailExternalBtn');

  document.getElementById('detailModalMeta').textContent = meta || '';
  document.getElementById('detailModalTitle').textContent = title || '';
  document.getElementById('detailModalText').textContent = text || '';

  const safeImg = safeUrl(imageUrl);
  if (safeImg && img) {
    img.src = safeImg;
    img.alt = title || '';
    img.hidden = false;
  } else if (img) {
    img.hidden = true;
    img.src = '';
  }

  const safeLink = safeUrl(link);
  state.activeShareUrl = safeLink || window.location.href;
  if (extBtn) {
    if (safeLink) {
      extBtn.href = safeLink;
      extBtn.hidden = false;
    } else {
      extBtn.hidden = true;
    }
  }

  modal?.classList.add('open');
  modal?.setAttribute('aria-hidden', 'false');
}

function closeDetailModal() {
  const modal = document.getElementById('detailModal');
  modal?.classList.remove('open');
  modal?.setAttribute('aria-hidden', 'true');
}

function openBookingModal(service) {
  state.selectedService = service;
  document.getElementById('bookingServiceMeta').textContent = [service.category, service.price].filter(Boolean).join(' · ') || 'Service Inquiry';
  document.getElementById('bookingModalTitle').textContent = service.title;
  const status = document.getElementById('bookingStatus');
  if (status) status.hidden = true;
  const modal = document.getElementById('bookingModal');
  modal?.classList.add('open');
  modal?.setAttribute('aria-hidden', 'false');
}

function closeBookingModal() {
  const modal = document.getElementById('bookingModal');
  modal?.classList.remove('open');
  modal?.setAttribute('aria-hidden', 'true');
  state.selectedService = null;
}

/* ---- GLOBAL SEARCH ---- */
function initSearch() {
  const toggleBtn = document.getElementById('searchToggleBtn');
  const drawer = document.getElementById('searchDrawer');
  const closeBtn = document.getElementById('searchCloseBtn');
  const input = document.getElementById('globalSearchInput');
  const results = document.getElementById('globalSearchResults');

  const openSearch = () => {
    drawer.hidden = false;
    input.focus();
    runSearch();
  };
  const closeSearch = () => {
    drawer.hidden = true;
  };

  toggleBtn?.addEventListener('click', () => (drawer.hidden ? openSearch() : closeSearch()));
  closeBtn?.addEventListener('click', closeSearch);
  input?.addEventListener('input', runSearch);

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearch();
    }
    if (e.key === 'Escape') {
      closeAllFilterMenus();
      closeSearch();
      closeDetailModal();
      closeBookingModal();
      closeLightbox();
    }
    if (document.getElementById('galleryLightbox')?.classList.contains('open')) {
      if (e.key === 'ArrowRight') openLightbox(state.lightboxIndex + 1);
      if (e.key === 'ArrowLeft') openLightbox(state.lightboxIndex - 1);
    }
  });

  function runSearch() {
    const q = String(input?.value || '').trim().toLowerCase();
    const corpus = [
      ...state.resources.map((r) => ({ label: `Resource · ${r.fileType}`, title: r.title, sub: r.subject || r.description, target: `#resources` })),
      ...state.projects.map((p) => ({ label: `Project · ${p.category}`, title: p.title, sub: p.description, target: `#projects` })),
      ...state.blogs.map((b) => ({ label: `Article · ${b.category}`, title: b.title, sub: b.summary, target: `#writing` })),
      ...state.gallery.map((g) => ({ label: `Gallery · ${g.category}`, title: g.caption || 'Photo', sub: '', target: `#gallery` }))
    ];
    const matches = q
      ? corpus.filter((item) => `${item.title} ${item.label} ${item.sub}`.toLowerCase().includes(q))
      : corpus.slice(0, 6);

    if (!matches.length) {
      results.innerHTML = `<div class="search-result-meta" style="padding:10px 12px;">No matches for "${esc(q)}".</div>`;
      return;
    }
    results.innerHTML = matches.slice(0, 8).map((item) => `
      <button type="button" class="search-result-row" data-target="${esc(item.target)}">
        <span class="search-result-meta">${esc(item.label)}</span>
        <span class="search-result-title">${esc(item.title)}</span>
      </button>
    `).join('');
    results.querySelectorAll('.search-result-row').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeSearch();
        document.querySelector(btn.dataset.target)?.scrollIntoView({ behavior: 'smooth' });
      });
    });
  }
}

/* ---- FORMS (Honeypot + Cooldown Spam Protection) ---- */
const formCooldowns = { contact: 0, booking: 0 };
const FORM_COOLDOWN_MS = 15000;

function initForms() {
  const contactForm = document.getElementById('contactForm');
  contactForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const status = document.getElementById('contactFormStatus');
    const btn = document.getElementById('contactSubmitBtn');
    const honeypot = document.getElementById('contactWebsite')?.value || '';
    if (honeypot) {
      status.className = 'form-status success';
      status.textContent = 'Message sent! Thank you for reaching out.';
      status.hidden = false;
      contactForm.reset();
      return;
    }
    const now = Date.now();
    if (now - formCooldowns.contact < FORM_COOLDOWN_MS) {
      status.className = 'form-status error';
      status.textContent = 'Please wait a few seconds before sending another message.';
      status.hidden = false;
      return;
    }

    const name = document.getElementById('contactName').value.trim();
    const email = document.getElementById('contactEmail').value.trim();
    const subject = document.getElementById('contactSubject').value.trim();
    const message = document.getElementById('contactMessage').value.trim();

    status.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Sending...';

    try {
      await submitContactMessage({ name, email, subject, message });
      formCooldowns.contact = Date.now();
      status.className = 'form-status success';
      status.textContent = 'Message sent! Thank you for reaching out.';
      status.hidden = false;
      contactForm.reset();
    } catch (err) {
      status.className = 'form-status error';
      status.textContent = err.message || 'Could not send message. Please try again.';
      status.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Send Message';
    }
  });

  const bookingForm = document.getElementById('bookingForm');
  bookingForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.selectedService) return;
    const status = document.getElementById('bookingStatus');
    const btn = document.getElementById('bookingSubmitBtn');
    const honeypot = document.getElementById('bookWebsite')?.value || '';
    if (honeypot) {
      status.className = 'form-status success';
      status.textContent = 'Service request submitted. I will contact you shortly.';
      status.hidden = false;
      bookingForm.reset();
      setTimeout(closeBookingModal, 1200);
      return;
    }
    const now = Date.now();
    if (now - formCooldowns.booking < FORM_COOLDOWN_MS) {
      status.className = 'form-status error';
      status.textContent = 'Please wait a few seconds before submitting again.';
      status.hidden = false;
      return;
    }

    status.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Submitting...';

    try {
      await submitServiceBooking({
        name: document.getElementById('bookName').value,
        mobile: document.getElementById('bookMobile').value,
        location: document.getElementById('bookLocation').value,
        serviceTitle: state.selectedService.title,
        amount: state.selectedService.price,
        paymentGateway: document.getElementById('bookGateway').value,
        paymentNumber: document.getElementById('bookPaymentNumber').value,
        trxId: document.getElementById('bookTrxId').value,
        notes: document.getElementById('bookNotes').value
      });
      formCooldowns.booking = Date.now();
      status.className = 'form-status success';
      status.textContent = 'Service request submitted. I will contact you shortly.';
      status.hidden = false;
      bookingForm.reset();
      setTimeout(closeBookingModal, 1400);
    } catch (err) {
      status.className = 'form-status error';
      status.textContent = err.message || 'Could not submit request.';
      status.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Submit Request';
    }
  });
}

/* ---- DATA LOADING (Firebase first, clean fallback if collection is empty) ---- */
async function loadCollectionWithFallback(name, fallbackKey) {
  try {
    const rows = await fetchPublishedCollection(name, 100);
    if (Array.isArray(rows) && rows.length > 0) return rows;
  } catch (err) {
    console.warn(`Using initial content for ${name}:`, err.message);
  }
  return (INITIAL_SEED_DATA[fallbackKey || name] || []).map((row, idx) => ({
    id: `fallback-${name}-${idx + 1}`,
    ...row
  }));
}

async function hydrateSiteData() {
  const [resources, gallery, projects, blogs, services, achievements, testimonials, cvs] = await Promise.all([
    loadCollectionWithFallback('resources'),
    loadCollectionWithFallback('gallery_photos'),
    loadCollectionWithFallback('projects'),
    loadCollectionWithFallback('blog_posts'),
    loadCollectionWithFallback('services'),
    loadCollectionWithFallback('achievements'),
    loadCollectionWithFallback('testimonials'),
    loadCollectionWithFallback('cvs')
  ]);

  state.resources = resources;
  state.gallery = gallery;
  state.projects = projects;
  state.blogs = blogs;
  state.services = services;
  state.achievements = achievements;
  state.testimonials = testimonials;
  state.cvs = cvs;

  renderResources();
  renderCvs();
  renderGallery();
  renderProjects();
  renderBlogs();
  renderAchievements();
  renderServices();
  renderTestimonials();
}

/* ---- BOOT ---- */
document.addEventListener('DOMContentLoaded', () => {
  const yr = document.getElementById('footerYear');
  if (yr) yr.textContent = String(new Date().getFullYear());

  initTheme();
  initNavigation();
  initSearch();
  initForms();
  attachImageFallbacks(document);

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.seg-more-wrap')) {
      closeAllFilterMenus();
    }
  });

  document.getElementById('resourceSearchInput')?.addEventListener('input', (e) => {
    state.filters.resourceQuery = e.target.value;
    renderResources();
  });

  document.getElementById('galleryMoreBtn')?.addEventListener('click', () => {
    state.galleryLimit += 6;
    renderGallery();
  });

  document.getElementById('lightboxCloseBtn')?.addEventListener('click', closeLightbox);
  document.getElementById('lightboxPrevBtn')?.addEventListener('click', () => openLightbox(state.lightboxIndex - 1));
  document.getElementById('lightboxNextBtn')?.addEventListener('click', () => openLightbox(state.lightboxIndex + 1));
  document.getElementById('galleryLightbox')?.addEventListener('click', (e) => {
    if (e.target.id === 'galleryLightbox' || e.target.classList.contains('lightbox-stage')) closeLightbox();
  });

  document.getElementById('detailModalClose')?.addEventListener('click', closeDetailModal);
  document.getElementById('detailModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'detailModal') closeDetailModal();
  });
  document.getElementById('detailCopyLinkBtn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(state.activeShareUrl || window.location.href);
      showToast('Link copied');
    } catch {
      showToast('Could not copy link');
    }
  });

  document.getElementById('bookingModalClose')?.addEventListener('click', closeBookingModal);
  document.getElementById('bookingCancelBtn')?.addEventListener('click', closeBookingModal);
  document.getElementById('bookingModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'bookingModal') closeBookingModal();
  });

  hydrateSiteData();
});
