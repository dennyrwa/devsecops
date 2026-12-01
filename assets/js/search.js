/**
 * Academic CV Publication Search, Citation Dialog & Client Interactivity
 * Author: H. Denny Rakhmad Widi Ashari, S.AP, M.E.
 *
 * Security & Modern Web Standards:
 * - Zero innerHTML / unsafe DOM sinks (uses <template>, textContent, replaceChildren)
 * - Zero hardcoded credentials or tokens
 * - Native <dialog> modal with showModal() and <form method="dialog">
 * - URLSearchParams state sync, AbortSignal.timeout(), and non-mutating .toSorted()
 */

const CATEGORY_CLASS_MAP = new Map([
  ['Journal', 'pub-cat-journal'],
  ['Book Chapter', 'pub-cat-book-chapter'],
  ['Conference', 'pub-cat-conference'],
]);

function sanitizeExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.trim() === '') return '#';
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '#';
  }
  return '#';
}

function debounce(fn, delayMs = 180) {
  let timerId = null;
  return (...args) => {
    window.clearTimeout(timerId);
    timerId = window.setTimeout(() => fn(...args), delayMs);
  };
}

function buildBibtexEntry(pub) {
  const entryType =
    pub.category === 'Conference'
      ? 'inproceedings'
      : pub.category === 'Book Chapter'
        ? 'incollection'
        : 'article';
  const citeKey = `ashari${pub.year || 'nd'}_${(pub.id || 'pub').replace(/[^a-zA-Z0-9]/g, '')}`;
  const venueField =
    entryType === 'article'
      ? 'journal'
      : 'booktitle';

  const lines = [
    `@${entryType}{${citeKey},`,
    `  author = {${pub.authors || 'Denny Rakhmad Widi Ashari'}},`,
    `  title = {${pub.title || ''}},`,
    `  ${venueField} = {${pub.venue || ''}},`,
    `  year = {${pub.year || ''}},`,
  ];

  if (pub.doi) {
    lines.push(`  doi = {${pub.doi}},`);
  }
  if (pub.url) {
    lines.push(`  url = {${pub.url}}`);
  }
  lines.push('}');
  return lines.join('\n');
}

document.addEventListener('DOMContentLoaded', () => {
  // 1. Accessible Mobile Navigation Toggle
  const toggleBtn = document.getElementById('mobile-menu-toggle');
  const siteNav = document.getElementById('site-nav');

  function setMenuOpen(isOpen) {
    if (!toggleBtn || !siteNav) return;
    toggleBtn.setAttribute('aria-expanded', String(isOpen));
    toggleBtn.setAttribute(
      'aria-label',
      isOpen ? 'Tutup Menu Navigasi' : 'Buka Menu Navigasi'
    );
    siteNav.classList.toggle('open', isOpen);
  }

  if (toggleBtn && siteNav) {
    toggleBtn.addEventListener('click', () => {
      const isExpanded = toggleBtn.getAttribute('aria-expanded') === 'true';
      setMenuOpen(!isExpanded);
    });

    siteNav.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('a')) {
        setMenuOpen(false);
      }
    });

    document.addEventListener('keydown', (event) => {
      if (
        event.key === 'Escape' &&
        toggleBtn.getAttribute('aria-expanded') === 'true'
      ) {
        setMenuOpen(false);
        toggleBtn.focus();
      }
    });

    document.addEventListener('click', (event) => {
      if (
        toggleBtn.getAttribute('aria-expanded') === 'true' &&
        event.target instanceof Node &&
        !siteNav.contains(event.target) &&
        !toggleBtn.contains(event.target)
      ) {
        setMenuOpen(false);
      }
    });
  }

  // 2. Publication Search, Sort, Filter & Citation Dialog
  const searchInput = document.getElementById('publication-search-input');
  const clearBtn = document.getElementById('search-clear-btn');
  const sortSelect = document.getElementById('publication-sort');
  const resultsContainer = document.getElementById('search-results-container');
  const statusBar = document.getElementById('search-status-bar');
  const clipboardStatus = document.getElementById('clipboard-live-status');
  const categoryFilters = Array.from(document.querySelectorAll('.filter-pill'));
  const cardTemplate = document.getElementById('publication-card-template');
  const citationDialog = document.getElementById('citation-dialog');
  const citationSubtitle = document.getElementById('citation-dialog-subtitle');
  const citationCode = document.getElementById('citation-bibtex-code');
  const copyBibtexBtn = document.getElementById('copy-bibtex-btn');

  let allPublications = [];
  let currentCategory = 'all';
  let currentQuery = '';
  let currentSort = 'year-desc';

  const baseMeta = document.querySelector('meta[name="site-baseurl"]');
  const basePath = (baseMeta?.getAttribute('content') ?? '').replace(/\/$/, '');
  const jsonUrl = `${basePath}/assets/js/publications.json`;

  function announceClipboard(message) {
    if (!clipboardStatus) return;
    clipboardStatus.textContent = '';
    window.requestAnimationFrame(() => {
      clipboardStatus.textContent = message;
    });
  }

  async function copyTextToClipboard(text, triggerButton, successLabel) {
    if (!text) return;
    const originalLabel = triggerButton?.textContent ?? '';
    try {
      await navigator.clipboard.writeText(text);
      announceClipboard(`${successLabel} disalin ke papan klip.`);
      if (triggerButton) {
        triggerButton.textContent = 'Tersalin!';
        triggerButton.disabled = true;
        window.setTimeout(() => {
          triggerButton.textContent = originalLabel;
          triggerButton.disabled = false;
        }, 1600);
      }
    } catch {
      announceClipboard('Gagal menyalin ke papan klip.');
    }
  }

  function syncUrlParams() {
    const params = new URLSearchParams(window.location.search);
    if (currentQuery) {
      params.set('q', currentQuery);
    } else {
      params.delete('q');
    }
    if (currentCategory !== 'all') {
      params.set('category', currentCategory);
    } else {
      params.delete('category');
    }
    if (currentSort !== 'year-desc') {
      params.set('sort', currentSort);
    } else {
      params.delete('sort');
    }

    const queryString = params.toString();
    const nextUrl = `${window.location.pathname}${queryString ? `?${queryString}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', nextUrl);
  }

  function hydrateStateFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const initialQuery = params.get('q')?.trim() ?? '';
    const initialCategory = params.get('category') ?? 'all';
    const initialSort = params.get('sort') ?? 'year-desc';

    if (initialQuery && searchInput) {
      currentQuery = initialQuery;
      searchInput.value = initialQuery;
      if (clearBtn) clearBtn.hidden = false;
    }

    const validCategory = categoryFilters.some(
      (btn) => btn.dataset.category === initialCategory
    );
    if (validCategory) {
      currentCategory = initialCategory;
      categoryFilters.forEach((btn) => {
        const isActive = btn.dataset.category === currentCategory;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', String(isActive));
      });
    }

    if (
      sortSelect &&
      ['year-desc', 'year-asc', 'title-asc'].includes(initialSort)
    ) {
      currentSort = initialSort;
      sortSelect.value = initialSort;
    }
  }

  function readPublicationsFromDom() {
    if (!resultsContainer) return [];
    const cards = resultsContainer.querySelectorAll('.publication-card');
    return Array.from(cards).map((card) => {
      const link = card.querySelector('.pub-title a');
      const venueEl = card.querySelector('.pub-venue em');
      const doiEl = card.querySelector('.pub-venue code');
      const authorsEl = card.querySelector('.pub-authors');
      const abstractEl = card.querySelector('.pub-abstract');
      const keywordEls = card.querySelectorAll('.keyword-tag');

      return {
        id: card.dataset.pubId ?? '',
        title: link?.textContent?.trim() ?? '',
        authors: (authorsEl?.textContent ?? '').replace(/^Penulis:\s*/i, '').trim(),
        year: Number(card.dataset.year) || 0,
        category: card.dataset.category ?? '',
        venue: venueEl?.textContent?.trim() ?? '',
        doi: doiEl?.textContent?.trim() ?? '',
        abstract: abstractEl?.textContent?.trim() ?? '',
        keywords: Array.from(keywordEls).map((el) => el.textContent?.trim() ?? ''),
        url: link?.getAttribute('href') ?? '#',
      };
    });
  }

  function updateStatusBar(query, totalCount) {
    if (!statusBar) return;

    if (!query && currentCategory === 'all') {
      statusBar.replaceChildren();
      return;
    }

    const alertBox = document.createElement('div');
    alertBox.className = 'search-feedback-alert';

    if (query) {
      alertBox.append('Pencarian untuk: ');
      const strong = document.createElement('strong');
      strong.textContent = query;
      alertBox.append(strong);
    } else {
      alertBox.append('Menampilkan publikasi');
    }

    if (currentCategory !== 'all') {
      alertBox.append(` (Kategori: ${currentCategory})`);
    }

    alertBox.append(` \u2014 Ditemukan ${totalCount} publikasi.`);
    statusBar.replaceChildren(alertBox);
  }

  function sortPublications(items) {
    if (currentSort === 'year-asc') {
      return items.toSorted((a, b) => (a.year ?? 0) - (b.year ?? 0));
    }
    if (currentSort === 'title-asc') {
      return items.toSorted((a, b) =>
        (a.title ?? '').localeCompare(b.title ?? '', 'id')
      );
    }
    return items.toSorted((a, b) => (b.year ?? 0) - (a.year ?? 0));
  }

  function resetAllFilters() {
    currentQuery = '';
    currentCategory = 'all';
    currentSort = 'year-desc';
    if (searchInput) searchInput.value = '';
    if (clearBtn) clearBtn.hidden = true;
    if (sortSelect) sortSelect.value = 'year-desc';
    categoryFilters.forEach((btn) => {
      const isAll = btn.dataset.category === 'all';
      btn.classList.toggle('active', isAll);
      btn.setAttribute('aria-pressed', String(isAll));
    });
    executeSearch();
    searchInput?.focus();
  }

  function renderEmptyState(query) {
    if (!resultsContainer) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'search-empty-state';

    const heading = document.createElement('h3');
    heading.className = 'search-empty-title';
    heading.textContent = 'Tidak ada publikasi ditemukan';

    const message = document.createElement('p');
    message.className = 'search-empty-message';
    message.textContent = query
      ? `Tidak ditemukan karya tulis yang cocok dengan kata kunci "${query}".`
      : 'Tidak ada publikasi yang cocok dengan filter kategori saat ini.';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn btn-secondary btn-sm btn-reset-search';
    resetBtn.textContent = 'Atur Ulang Filter';
    resetBtn.addEventListener('click', resetAllFilters);

    wrapper.append(heading, message, resetBtn);
    resultsContainer.replaceChildren(wrapper);
  }

  function renderSearchResults(items, query) {
    if (!resultsContainer) return;

    updateStatusBar(query, items.length);

    if (items.length === 0) {
      renderEmptyState(query);
      return;
    }

    if (!(cardTemplate instanceof HTMLTemplateElement)) {
      return;
    }

    const fragment = document.createDocumentFragment();

    items.forEach((pub) => {
      const clone = cardTemplate.content.cloneNode(true);
      const card = clone.querySelector('.publication-card');
      const badge = clone.querySelector('.pub-category-badge');
      const yearEl = clone.querySelector('.pub-year');
      const titleLink = clone.querySelector('.pub-title a');
      const authorsText = clone.querySelector('.pub-authors-text');
      const venueText = clone.querySelector('.pub-venue-text');
      const doiWrap = clone.querySelector('.pub-doi-wrap');
      const doiCode = clone.querySelector('.pub-doi-code');
      const abstractEl = clone.querySelector('.pub-abstract');
      const keywordsWrap = clone.querySelector('.pub-keywords');
      const copyDoiBtn = clone.querySelector('.btn-copy-doi');
      const citeBtn = clone.querySelector('.btn-cite-bibtex');
      const sourceLink = clone.querySelector('.pub-actions .btn-link');

      const safeUrl = sanitizeExternalUrl(pub.url);

      if (card) {
        card.dataset.pubId = pub.id ?? '';
        card.dataset.category = pub.category ?? '';
        card.dataset.year = String(pub.year ?? '');
      }

      if (badge) {
        badge.textContent = pub.category ?? '';
        const catClass = CATEGORY_CLASS_MAP.get(pub.category) ?? 'pub-cat-default';
        badge.classList.add(catClass);
      }

      if (yearEl) yearEl.textContent = String(pub.year ?? '');

      if (titleLink) {
        titleLink.textContent = pub.title ?? '';
        titleLink.href = safeUrl;
      }

      if (authorsText) authorsText.textContent = pub.authors ?? '';
      if (venueText) venueText.textContent = pub.venue ?? '';

      if (pub.doi && doiWrap && doiCode) {
        doiWrap.hidden = false;
        doiCode.textContent = pub.doi;
      }

      if (abstractEl) abstractEl.textContent = pub.abstract ?? '';

      if (keywordsWrap && Array.isArray(pub.keywords)) {
        const tagButtons = pub.keywords.map((kw) => {
          const tagBtn = document.createElement('button');
          tagBtn.type = 'button';
          tagBtn.className = 'keyword-tag';
          tagBtn.dataset.keyword = kw;
          tagBtn.setAttribute('aria-label', `Saring dengan kata kunci ${kw}`);
          tagBtn.textContent = kw;
          return tagBtn;
        });
        keywordsWrap.replaceChildren(...tagButtons);
      }

      if (copyDoiBtn && pub.doi) {
        copyDoiBtn.hidden = false;
        copyDoiBtn.dataset.doi = pub.doi;
      }

      if (citeBtn) {
        citeBtn.dataset.pubId = pub.id ?? '';
      }

      if (sourceLink) {
        sourceLink.href = safeUrl;
      }

      fragment.append(clone);
    });

    resultsContainer.replaceChildren(fragment);
  }

  function executeSearch() {
    syncUrlParams();

    const queryLower = currentQuery.toLowerCase();
    const filtered = allPublications.filter((pub) => {
      const matchCategory =
        currentCategory === 'all' || pub.category === currentCategory;

      const matchQuery =
        currentQuery === '' ||
        (pub.title ?? '').toLowerCase().includes(queryLower) ||
        (pub.authors ?? '').toLowerCase().includes(queryLower) ||
        (pub.abstract ?? '').toLowerCase().includes(queryLower) ||
        (pub.venue ?? '').toLowerCase().includes(queryLower) ||
        String(pub.year ?? '').includes(queryLower) ||
        (Array.isArray(pub.keywords) &&
          pub.keywords.some((k) => k.toLowerCase().includes(queryLower)));

      return matchCategory && matchQuery;
    });

    const sorted = sortPublications(filtered);
    renderSearchResults(sorted, currentQuery);
  }

  // Hydrate initial fallback dataset immediately from SSR DOM
  allPublications = readPublicationsFromDom();
  hydrateStateFromUrl();

  if (
    currentQuery !== '' ||
    currentCategory !== 'all' ||
    currentSort !== 'year-desc'
  ) {
    executeSearch();
  }

  // Fetch canonical JSON dataset with timeout protection
  (async () => {
    try {
      const response = await fetch(jsonUrl, {
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      if (Array.isArray(data) && data.length > 0) {
        allPublications = data;
        if (
          currentQuery !== '' ||
          currentCategory !== 'all' ||
          currentSort !== 'year-desc'
        ) {
          executeSearch();
        }
      }
    } catch {
      // Tetap gunakan data SSR DOM yang sudah dimuat
    }
  })();

  const debouncedSearch = debounce(executeSearch, 180);

  if (searchInput) {
    searchInput.addEventListener('input', (event) => {
      currentQuery = event.target.value.trim();
      if (clearBtn) {
        clearBtn.hidden = currentQuery.length === 0;
      }
      debouncedSearch();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      if (!searchInput) return;
      searchInput.value = '';
      currentQuery = '';
      clearBtn.hidden = true;
      executeSearch();
      searchInput.focus();
    });
  }

  categoryFilters.forEach((button) => {
    button.addEventListener('click', () => {
      categoryFilters.forEach((btn) => {
        btn.classList.remove('active');
        btn.setAttribute('aria-pressed', 'false');
      });
      button.classList.add('active');
      button.setAttribute('aria-pressed', 'true');
      currentCategory = button.dataset.category ?? 'all';
      executeSearch();
    });
  });

  if (sortSelect) {
    sortSelect.addEventListener('change', (event) => {
      currentSort = event.target.value;
      executeSearch();
    });
  }

  // Delegated handlers for keyword tags, Copy DOI, and BibTeX Dialog
  if (resultsContainer) {
    resultsContainer.addEventListener('click', (event) => {
      if (!(event.target instanceof Element)) return;

      const keywordBtn = event.target.closest('.keyword-tag');
      if (keywordBtn instanceof HTMLButtonElement) {
        const kw = keywordBtn.dataset.keyword ?? keywordBtn.textContent ?? '';
        if (searchInput && kw) {
          searchInput.value = kw;
          currentQuery = kw;
          if (clearBtn) clearBtn.hidden = false;
          executeSearch();
          searchInput.focus({ preventScroll: false });
        }
        return;
      }

      const doiBtn = event.target.closest('.btn-copy-doi');
      if (doiBtn instanceof HTMLButtonElement) {
        const doi = doiBtn.dataset.doi ?? '';
        copyTextToClipboard(doi, doiBtn, `DOI ${doi}`);
        return;
      }

      const citeBtn = event.target.closest('.btn-cite-bibtex');
      if (citeBtn instanceof HTMLButtonElement && citationDialog instanceof HTMLDialogElement) {
        const pubId = citeBtn.dataset.pubId ?? '';
        const pub = allPublications.find((item) => item.id === pubId);
        if (!pub) return;

        if (citationSubtitle) {
          citationSubtitle.textContent = pub.title ?? '';
        }
        if (citationCode) {
          citationCode.textContent = buildBibtexEntry(pub);
        }
        citationDialog.showModal();
      }
    });
  }

  if (
    citationDialog instanceof HTMLDialogElement &&
    !('closedBy' in HTMLDialogElement.prototype)
  ) {
    const isOutsideDialog = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    let pressedOutside = false;
    citationDialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutsideDialog(e, citationDialog);
    });
    citationDialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutsideDialog(e, citationDialog)) {
        citationDialog.close();
      }
    });
  }

  if (copyBibtexBtn instanceof HTMLButtonElement) {
    copyBibtexBtn.addEventListener('click', () => {
      const bibtex = citationCode?.textContent ?? '';
      copyTextToClipboard(bibtex, copyBibtexBtn, 'Sitasi BibTeX');
    });
  }

  // 3. Register Service Worker after page load
  if ('serviceWorker' in navigator) {
    const registerSw = () => {
      navigator.serviceWorker
        .register(`${basePath}/sw.js`, { scope: `${basePath}/` })
        .catch(() => {
          // Ignore registration errors in unsupported/restricted contexts
        });
    };

    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw, { once: true });
    }
  }
});
