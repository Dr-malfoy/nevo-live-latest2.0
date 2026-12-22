(function () {
  let allGames = [];
  let activeCategory = 'ALL';
  let searchQuery = '';
  let currentTheaterGame = null;

  const els = {
    brandTitle: document.getElementById('portal-brand-title'),
    countBadge: document.getElementById('game-count-badge'),
    heroCard: document.getElementById('hero-tilt-card'),
    heroTitle: document.getElementById('hero-game-title'),
    heroDesc: document.getElementById('hero-game-desc'),
    heroIcon: document.getElementById('hero-game-icon'),
    heroCat: document.getElementById('hero-game-cat'),
    heroFrame: document.getElementById('hero-holo-frame'),
    heroPlayBtn: document.getElementById('hero-play-btn'),
    heroEmbedBtn: document.getElementById('hero-embed-btn'),
    categoryPills: document.getElementById('category-pills'),
    searchInput: document.getElementById('game-search-input'),
    grid: document.getElementById('games-grid'),
    theaterModal: document.getElementById('theater-modal'),
    theaterIcon: document.getElementById('theater-icon'),
    theaterTitle: document.getElementById('theater-title'),
    theaterIframe: document.getElementById('theater-iframe'),
    theaterReload: document.getElementById('theater-reload'),
    theaterFullscreen: document.getElementById('theater-fullscreen'),
    theaterNewtab: document.getElementById('theater-newtab'),
    theaterClose: document.getElementById('theater-close'),
    apiModal: document.getElementById('api-modal'),
    apiModalOpen: document.getElementById('btn-open-api-docs'),
    apiModalClose: document.getElementById('api-modal-close'),
    modalIframeCode: document.getElementById('modal-iframe-code'),
    modalSdkCode: document.getElementById('modal-sdk-code'),
    modalRestCode: document.getElementById('modal-rest-code'),
    toast: document.getElementById('portal-toast')
  };

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => els.toast.classList.remove('show'), 2600);
  }

  function attach3DTilt(el, maxTilt = 10) {
    el.addEventListener('mousemove', (e) => {
      const rect = el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const rx = (0.5 - py) * maxTilt * 2;
      const ry = (px - 0.5) * maxTilt * 2;
      el.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(1.015)`;
    });
    el.addEventListener('mouseleave', () => {
      el.style.transform = 'rotateX(0deg) rotateY(0deg) scale(1)';
    });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function openApiDocsForGame(game) {
    const slug = game ? game.slug : 'plinko-arcade';
    const origin = window.location.origin;
    const sampleKey = 'YOUR_API_KEY';

    els.modalIframeCode.textContent = `<iframe\n  src="${origin}/embed/${slug}?apiKey=${sampleKey}"\n  width="100%"\n  height="650"\n  frameborder="0"\n  allow="autoplay; fullscreen"\n  allowfullscreen>\n</iframe>`;

    els.modalSdkCode.textContent = `<div id="arcade-slot" style="width:100%;height:650px;"></div>\n<script src="${origin}/sdk/arcade-embed.js"></script>\n<script>\n  NexusArcade.mount('#arcade-slot', {\n    apiKey: '${sampleKey}',\n    game: '${slug}'\n  });\n</script>`;

    els.modalRestCode.textContent = `fetch('${origin}/api/v1/games', {\n  headers: { 'x-api-key': '${sampleKey}' }\n})\n.then(r => r.json())\n.then(data => console.log(data.games));`;

    els.apiModal.classList.add('open');
  }

  function launchGame(game) {
    currentTheaterGame = game;
    els.theaterIcon.textContent = game.icon || '🎮';
    els.theaterTitle.textContent = game.subtitle ? `${game.title} — ${game.subtitle}` : game.title;
    els.theaterIframe.src = game.playUrl;
    els.theaterNewtab.href = game.playUrl;
    els.theaterModal.classList.add('open');

    fetch(`/api/portal/games/${encodeURIComponent(game.slug)}/play`, { method: 'POST' })
      .then((r) => r.json())
      .then((res) => {
        if (res.ok) {
          game.plays = res.plays;
          renderGrid();
        }
      })
      .catch(() => {});
  }

  function closeTheater() {
    els.theaterModal.classList.remove('open');
    els.theaterIframe.src = 'about:blank';
    currentTheaterGame = null;
  }

  function renderHero(featured) {
    if (!featured) return;
    els.heroTitle.textContent = featured.subtitle
      ? `${featured.title}: ${featured.subtitle}`
      : featured.title;
    els.heroDesc.textContent = featured.description || 'Interactive HTML5 game hosted in NEXUS 3D Arcade.';
    els.heroCat.textContent = (featured.category || 'ARCADE').toUpperCase();

    if (featured.thumbnailUrl) {
      els.heroFrame.innerHTML = `<img src="${escapeHtml(featured.thumbnailUrl)}" alt="${escapeHtml(featured.title)}" />`;
    } else {
      els.heroFrame.innerHTML = `
        <div class="holo-emoji">${escapeHtml(featured.icon || '🎮')}</div>
        <div class="holo-label">${escapeHtml((featured.category || 'ARCADE').toUpperCase())}</div>
      `;
    }

    els.heroPlayBtn.onclick = () => launchGame(featured);
    els.heroEmbedBtn.onclick = () => openApiDocsForGame(featured);
  }

  function renderCategories() {
    const cats = ['ALL', ...new Set(allGames.map((g) => g.category || 'Arcade'))];
    els.categoryPills.innerHTML = cats
      .map(
        (cat) => `
      <button class="pill-btn ${cat === activeCategory ? 'active' : ''}" data-cat="${escapeHtml(cat)}">
        ${cat === 'ALL' ? 'All Games' : escapeHtml(cat)}
      </button>`
      )
      .join('');

    els.categoryPills.querySelectorAll('.pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCategory = btn.dataset.cat;
        renderCategories();
        renderGrid();
      });
    });
  }

  function renderGrid() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allGames.filter((g) => {
      const catMatch = activeCategory === 'ALL' || (g.category || 'Arcade') === activeCategory;
      const textMatch =
        !q ||
        g.title.toLowerCase().includes(q) ||
        (g.subtitle || '').toLowerCase().includes(q) ||
        (g.description || '').toLowerCase().includes(q) ||
        (g.category || '').toLowerCase().includes(q);
      return catMatch && textMatch;
    });

    const cardsHtml = filtered
      .map((game) => {
        const cover = game.thumbnailUrl
          ? `<img src="${escapeHtml(game.thumbnailUrl)}" alt="${escapeHtml(game.title)}" />`
          : `<div class="card-cover-icon">${escapeHtml(game.icon || '🎮')}</div>`;

        return `
        <article class="game-card-3d" data-slug="${escapeHtml(game.slug)}" style="--card-accent:${escapeHtml(game.accentColor || '#00f0ff')};">
          <div class="card-cover">
            ${cover}
            <span class="card-badge-cat">${escapeHtml(game.category || 'Arcade')}</span>
            <span class="card-plays">▶ ${game.plays || 0}</span>
          </div>
          <div class="card-body">
            <h3 class="card-title">${escapeHtml(game.title)}</h3>
            ${game.subtitle ? `<div class="card-subtitle">${escapeHtml(game.subtitle)}</div>` : ''}
            <p class="card-desc">${escapeHtml(game.description || 'HTML5 Web Game ready for instant play and API embedding.')}</p>
          </div>
          <div class="card-footer">
            <button class="btn-cyber primary sm btn-play-game">▶ Play</button>
            <button class="btn-cyber sm btn-api-game" title="Get Embed & API Snippet">🔑 API</button>
          </div>
        </article>`;
      })
      .join('');

    const uploadSlotHtml = `
      <a href="/admin" class="game-card-3d slot-card" style="text-decoration:none; color:inherit;">
        <div class="slot-plus">+</div>
        <h3 class="card-title" style="color:var(--cyan);">Upload More HTML5 Games</h3>
        <p class="card-desc" style="max-width:230px;">
          Upload your remaining 6–7 games (.zip or .html) in Admin Studio and generate API keys.
        </p>
        <span class="btn-cyber sm" style="margin-top:8px;">Open Upload Studio →</span>
      </a>`;

    els.grid.innerHTML = cardsHtml + uploadSlotHtml;

    els.grid.querySelectorAll('.game-card-3d').forEach((card) => {
      attach3DTilt(card, 9);
      const slug = card.dataset.slug;
      if (!slug) return;
      const game = allGames.find((g) => g.slug === slug);
      if (!game) return;

      card.querySelector('.btn-play-game').addEventListener('click', (e) => {
        e.stopPropagation();
        launchGame(game);
      });
      card.querySelector('.btn-api-game').addEventListener('click', (e) => {
        e.stopPropagation();
        openApiDocsForGame(game);
      });
      card.addEventListener('click', () => launchGame(game));
    });
  }

  async function loadPortal() {
    try {
      const res = await fetch('/api/portal/games');
      const data = await res.json();
      if (!data.ok) throw new Error('Failed to load games');

      if (data.portalTitle) {
        els.brandTitle.textContent = data.portalTitle;
        document.title = data.portalTitle;
      }

      allGames = data.games || [];
      els.countBadge.textContent = `${allGames.length} Active Game${allGames.length === 1 ? '' : 's'}`;

      const featured = allGames.find((g) => g.featured) || allGames[0];
      renderHero(featured);
      renderCategories();
      renderGrid();
    } catch (err) {
      showToast('Could not load arcade catalog.');
    }
  }

  // Event listeners
  attach3DTilt(els.heroCard, 6);

  els.searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderGrid();
  });

  els.theaterClose.addEventListener('click', closeTheater);
  els.theaterReload.addEventListener('click', () => {
    if (currentTheaterGame) {
      els.theaterIframe.src = currentTheaterGame.playUrl;
    }
  });
  els.theaterFullscreen.addEventListener('click', () => {
    const shell = els.theaterModal.querySelector('.theater-shell');
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else if (shell.requestFullscreen) {
      shell.requestFullscreen();
    }
  });

  els.apiModalOpen.addEventListener('click', () => openApiDocsForGame(allGames[0]));
  els.apiModalClose.addEventListener('click', () => els.apiModal.classList.remove('open'));
  els.apiModal.addEventListener('click', (e) => {
    if (e.target === els.apiModal) els.apiModal.classList.remove('open');
  });
  els.theaterModal.addEventListener('click', (e) => {
    if (e.target === els.theaterModal) closeTheater();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeTheater();
      els.apiModal.classList.remove('open');
    }
  });

  loadPortal();
})();
