(function () {
  const SESSION_KEY = 'nexus_admin_passcode';
  let adminPasscode = sessionStorage.getItem(SESSION_KEY) || '';
  let state = { games: [], apiKeys: [], portalTitle: 'NEXUS // 3D ARCADE' };
  let selectedGameFile = null;

  const els = {
    loginBox: document.getElementById('admin-login-box'),
    loginForm: document.getElementById('admin-login-form'),
    passInput: document.getElementById('admin-passcode-input'),
    dashboard: document.getElementById('admin-dashboard'),
    logoutBtn: document.getElementById('btn-admin-logout'),
    tabBtns: document.querySelectorAll('.tab-btn'),
    tabPanes: document.querySelectorAll('.tab-pane'),
    dropzone: document.getElementById('game-dropzone'),
    fileInput: document.getElementById('game-file-input'),
    fileLabel: document.getElementById('game-file-label'),
    uploadForm: document.getElementById('upload-game-form'),
    upTitle: document.getElementById('up-title'),
    upSlug: document.getElementById('up-slug'),
    upSubtitle: document.getElementById('up-subtitle'),
    upCategory: document.getElementById('up-category'),
    upIcon: document.getElementById('up-icon'),
    upColor: document.getElementById('up-color'),
    upThumb: document.getElementById('up-thumb'),
    upFeatured: document.getElementById('up-featured'),
    upDesc: document.getElementById('up-desc'),
    uploadStatus: document.getElementById('upload-status-text'),
    gamesList: document.getElementById('admin-games-list'),
    keysList: document.getElementById('admin-keys-list'),
    createKeyForm: document.getElementById('create-key-form'),
    keyName: document.getElementById('key-name'),
    keyDomains: document.getElementById('key-domains'),
    keyGamesBoxes: document.getElementById('key-games-checkboxes'),
    testGameSelect: document.getElementById('test-game-select'),
    testKeySelect: document.getElementById('test-key-select'),
    genEmbedUrl: document.getElementById('gen-embed-url'),
    genIframeCode: document.getElementById('gen-iframe-code'),
    genSdkCode: document.getElementById('gen-sdk-code'),
    genRestCode: document.getElementById('gen-rest-code'),
    btnTestEmbed: document.getElementById('btn-test-embed'),
    btnTestRest: document.getElementById('btn-test-rest'),
    liveTestOutput: document.getElementById('live-test-output'),
    settingsForm: document.getElementById('settings-form'),
    setPortalTitle: document.getElementById('set-portal-title'),
    setNewPasscode: document.getElementById('set-new-passcode'),
    editModal: document.getElementById('edit-game-modal'),
    editModalClose: document.getElementById('edit-modal-close'),
    editForm: document.getElementById('edit-game-form'),
    toast: document.getElementById('admin-toast')
  };

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => els.toast.classList.remove('show'), 2600);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  async function apiFetch(url, options = {}) {
    const headers = Object.assign({}, options.headers || {}, { 'x-admin-key': adminPasscode });
    const res = await fetch(url, Object.assign({}, options, { headers }));
    const data = await res.json();
    if (res.status === 401) {
      logout();
      throw new Error('Session expired or invalid passcode.');
    }
    if (!res.ok || data.ok === false) {
      throw new Error(data.message || 'Request failed');
    }
    return data;
  }

  function switchTab(tabName) {
    els.tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    els.tabPanes.forEach((p) => {
      p.style.display = p.id === `tab-${tabName}` ? 'block' : 'none';
    });
  }

  function logout() {
    adminPasscode = '';
    sessionStorage.removeItem(SESSION_KEY);
    els.loginBox.style.display = 'block';
    els.dashboard.style.display = 'none';
    els.logoutBtn.style.display = 'none';
  }

  async function loadOverview() {
    const data = await apiFetch('/api/admin/overview');
    state = data;
    els.setPortalTitle.value = data.portalTitle || '';
    renderGamesList();
    renderKeyScopeCheckboxes();
    renderKeysList();
    renderTesterControls();
  }

  function renderGamesList() {
    if (!state.games.length) {
      els.gamesList.innerHTML = '<p style="color:var(--text-muted);">No games installed yet.</p>';
      return;
    }

    els.gamesList.innerHTML = state.games
      .map(
        (g) => `
      <div class="admin-row">
        <div style="display:flex; align-items:center; gap:14px; min-width:220px;">
          <div style="font-size:34px;">${escapeHtml(g.icon || '🎮')}</div>
          <div>
            <div style="font-weight:700; font-size:15.5px; color:#fff;">
              ${escapeHtml(g.title)}
              <span class="status-tag ${g.active ? 'on' : 'off'}" style="margin-left:6px;">
                ${g.active ? 'ACTIVE' : 'HIDDEN'}
              </span>
              ${g.featured ? '<span class="status-tag on" style="margin-left:4px; border-color:var(--cyan); color:var(--cyan);">FEATURED</span>' : ''}
            </div>
            <div style="font-size:12px; color:var(--text-muted); margin-top:3px;">
              Slug: <code>${escapeHtml(g.slug)}</code> · ${escapeHtml(g.category)} · ▶ ${g.plays || 0} plays
            </div>
          </div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <a href="${escapeHtml(g.playUrl)}" target="_blank" class="btn-cyber sm">▶ Play</a>
          <button class="btn-cyber sm btn-edit-game" data-slug="${escapeHtml(g.slug)}">✎ Edit</button>
          <button class="btn-cyber sm btn-toggle-featured" data-slug="${escapeHtml(g.slug)}">${g.featured ? '★ Unfeature' : '☆ Feature'}</button>
          <button class="btn-cyber sm btn-toggle-active" data-slug="${escapeHtml(g.slug)}">${g.active ? 'Hide' : 'Show'}</button>
          ${g.builtin ? '' : `<button class="btn-cyber sm danger btn-delete-game" data-slug="${escapeHtml(g.slug)}">Delete</button>`}
        </div>
      </div>`
      )
      .join('');

    els.gamesList.querySelectorAll('.btn-toggle-active').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const g = state.games.find((x) => x.slug === btn.dataset.slug);
        await apiFetch(`/api/admin/games/${encodeURIComponent(g.slug)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active: !g.active })
        });
        showToast(g.active ? 'Game hidden from portal.' : 'Game published.');
        loadOverview();
      });
    });

    els.gamesList.querySelectorAll('.btn-toggle-featured').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const g = state.games.find((x) => x.slug === btn.dataset.slug);
        await apiFetch(`/api/admin/games/${encodeURIComponent(g.slug)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ featured: !g.featured })
        });
        showToast('Updated featured status.');
        loadOverview();
      });
    });

    els.gamesList.querySelectorAll('.btn-delete-game').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slug = btn.dataset.slug;
        if (!confirm(`Delete "${slug}" permanently?`)) return;
        await apiFetch(`/api/admin/games/${encodeURIComponent(slug)}`, { method: 'DELETE' });
        showToast('Game deleted.');
        loadOverview();
      });
    });

    els.gamesList.querySelectorAll('.btn-edit-game').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = state.games.find((x) => x.slug === btn.dataset.slug);
        if (!g) return;
        document.getElementById('edit-slug').value = g.slug;
        document.getElementById('edit-title').value = g.title;
        document.getElementById('edit-subtitle').value = g.subtitle || '';
        document.getElementById('edit-category').value = g.category || 'Arcade';
        document.getElementById('edit-icon').value = g.icon || '🎮';
        document.getElementById('edit-color').value = g.accentColor || '#00f0ff';
        document.getElementById('edit-desc').value = g.description || '';
        els.editModal.classList.add('open');
      });
    });
  }

  function renderKeyScopeCheckboxes() {
    els.keyGamesBoxes.innerHTML = state.games
      .map(
        (g) => `
      <label style="display:inline-flex; align-items:center; gap:6px; padding:6px 10px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); font-size:12.5px; color:#fff; cursor:pointer;">
        <input type="checkbox" class="key-game-cb" value="${escapeHtml(g.slug)}" checked />
        ${escapeHtml(g.icon)} ${escapeHtml(g.title)}
      </label>`
      )
      .join('');
  }

  function renderKeysList() {
    if (!state.apiKeys.length) {
      els.keysList.innerHTML = '<p style="color:var(--text-muted);">No API keys created yet.</p>';
      return;
    }

    els.keysList.innerHTML = state.apiKeys
      .map(
        (k) => `
      <div class="admin-row">
        <div style="flex:1; min-width:260px;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <strong style="color:#fff; font-size:15px;">${escapeHtml(k.name)}</strong>
            <span class="status-tag ${k.active ? 'on' : 'off'}">${k.active ? 'ACTIVE' : 'REVOKED'}</span>
          </div>
          <div style="margin:8px 0; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <code style="background:#05040f; padding:6px 10px; border-radius:8px; border:1px solid rgba(0,240,255,0.28); color:var(--cyan); font-size:13px;">${escapeHtml(k.key)}</code>
            <button class="btn-cyber sm btn-copy-key" data-key="${escapeHtml(k.key)}">Copy Key</button>
          </div>
          <div style="font-size:12px; color:var(--text-muted);">
            Domains: <code>${escapeHtml((k.allowedDomains || ['*']).join(', '))}</code> ·
            Games: <code>${escapeHtml((k.allowedGames || ['*']).join(', '))}</code> ·
            Uses: <b>${k.usageCount || 0}</b>
          </div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn-cyber sm btn-use-in-tester" data-key="${escapeHtml(k.key)}">⚡ Test Embed</button>
          <button class="btn-cyber sm btn-toggle-key" data-id="${escapeHtml(k.id)}">${k.active ? 'Revoke' : 'Activate'}</button>
          <button class="btn-cyber sm danger btn-delete-key" data-id="${escapeHtml(k.id)}">Delete</button>
        </div>
      </div>`
      )
      .join('');

    els.keysList.querySelectorAll('.btn-copy-key').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigator.clipboard.writeText(btn.dataset.key);
        showToast('API Key copied to clipboard!');
      });
    });

    els.keysList.querySelectorAll('.btn-use-in-tester').forEach((btn) => {
      btn.addEventListener('click', () => {
        els.testKeySelect.value = btn.dataset.key;
        updateGeneratedSnippets();
        switchTab('tester');
      });
    });

    els.keysList.querySelectorAll('.btn-toggle-key').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const k = state.apiKeys.find((x) => x.id === btn.dataset.id);
        await apiFetch(`/api/admin/keys/${encodeURIComponent(k.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active: !k.active })
        });
        showToast(k.active ? 'API key revoked.' : 'API key activated.');
        loadOverview();
      });
    });

    els.keysList.querySelectorAll('.btn-delete-key').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this API key? External sites using it will stop working.')) return;
        await apiFetch(`/api/admin/keys/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
        showToast('API key deleted.');
        loadOverview();
      });
    });
  }

  function renderTesterControls() {
    els.testGameSelect.innerHTML = state.games
      .map((g) => `<option value="${escapeHtml(g.slug)}">${escapeHtml(g.icon)} ${escapeHtml(g.title)} (${escapeHtml(g.slug)})</option>`)
      .join('');

    els.testKeySelect.innerHTML = state.apiKeys
      .map((k) => `<option value="${escapeHtml(k.key)}">${escapeHtml(k.name)} — ${escapeHtml(k.key)}</option>`)
      .join('');

    updateGeneratedSnippets();
  }

  function updateGeneratedSnippets() {
    const slug = els.testGameSelect.value || 'plinko-arcade';
    const key = els.testKeySelect.value || 'YOUR_API_KEY';
    const origin = window.location.origin;
    const embedUrl = `${origin}/embed/${encodeURIComponent(slug)}?apiKey=${encodeURIComponent(key)}`;

    els.genEmbedUrl.textContent = embedUrl;
    els.genIframeCode.textContent = `<iframe\n  src="${embedUrl}"\n  width="100%"\n  height="650"\n  frameborder="0"\n  allow="autoplay; fullscreen"\n  allowfullscreen>\n</iframe>`;
    els.genSdkCode.textContent = `<div id="nexus-game" style="width:100%;height:650px;"></div>\n<script src="${origin}/sdk/arcade-embed.js"></script>\n<script>\n  NexusArcade.mount('#nexus-game', {\n    apiKey: '${key}',\n    game: '${slug}'\n  });\n</script>`;
    els.genRestCode.textContent = `// JavaScript fetch\nfetch('${origin}/api/v1/games/${slug}', {\n  headers: { 'x-api-key': '${key}' }\n}).then(r => r.json()).then(console.log);\n\n# cURL\ncurl -H "x-api-key: ${key}" "${origin}/api/v1/games"`;
  }

  // Login
  els.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pass = els.passInput.value.trim();
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: pass })
      });
      const data = await res.json();
      if (!data.ok) {
        showToast(data.message || 'Invalid passcode');
        return;
      }
      adminPasscode = pass;
      sessionStorage.setItem(SESSION_KEY, pass);
      els.loginBox.style.display = 'none';
      els.dashboard.style.display = 'block';
      els.logoutBtn.style.display = 'inline-flex';
      await loadOverview();
    } catch {
      showToast('Login failed.');
    }
  });

  els.logoutBtn.addEventListener('click', logout);

  // Tabs
  els.tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.getElementById('btn-go-upload').addEventListener('click', () => switchTab('upload'));

  // Dropzone & File Input
  els.dropzone.addEventListener('click', () => els.fileInput.click());
  els.dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.dropzone.classList.add('dragover');
  });
  els.dropzone.addEventListener('dragleave', () => els.dropzone.classList.remove('dragover'));
  els.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    els.dropzone.classList.remove('dragover');
    if (e.dataTransfer.files[0]) {
      setGameFile(e.dataTransfer.files[0]);
    }
  });
  els.fileInput.addEventListener('change', () => {
    if (els.fileInput.files[0]) {
      setGameFile(els.fileInput.files[0]);
    }
  });

  function setGameFile(file) {
    selectedGameFile = file;
    const sizeKb = Math.round(file.size / 1024);
    els.fileLabel.textContent = `Selected: ${file.name} (${sizeKb > 1024 ? (sizeKb / 1024).toFixed(2) + ' MB' : sizeKb + ' KB'})`;
    if (!els.upTitle.value.trim()) {
      const baseName = file.name.replace(/\.(zip|html|htm)$/i, '').replace(/[-_]+/g, ' ');
      els.upTitle.value = baseName;
      els.upSlug.value = slugify(baseName);
    }
  }

  els.upTitle.addEventListener('input', () => {
    if (!els.upSlug.dataset.manual) {
      els.upSlug.value = slugify(els.upTitle.value);
    }
  });
  els.upSlug.addEventListener('input', () => {
    els.upSlug.dataset.manual = els.upSlug.value ? '1' : '';
  });

  // Upload Game
  els.uploadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!selectedGameFile) {
      showToast('Please select a .zip or .html game file first.');
      return;
    }

    const fd = new FormData();
    fd.append('gameFile', selectedGameFile);
    fd.append('title', els.upTitle.value.trim());
    fd.append('slug', els.upSlug.value.trim());
    fd.append('subtitle', els.upSubtitle.value.trim());
    fd.append('category', els.upCategory.value);
    fd.append('icon', els.upIcon.value.trim() || '🎮');
    fd.append('accentColor', els.upColor.value);
    fd.append('featured', els.upFeatured.checked ? 'true' : 'false');
    fd.append('description', els.upDesc.value.trim());
    if (els.upThumb.files[0]) {
      fd.append('thumbnail', els.upThumb.files[0]);
    }

    els.uploadStatus.textContent = 'Uploading & extracting game...';
    try {
      await apiFetch('/api/admin/games/upload', { method: 'POST', body: fd });
      els.uploadStatus.textContent = 'Game uploaded successfully!';
      showToast('Game published to 3D Portal!');
      els.uploadForm.reset();
      selectedGameFile = null;
      els.fileLabel.textContent = 'Click or Drag & Drop your HTML5 Game (.zip or .html)';
      els.upSlug.dataset.manual = '';
      await loadOverview();
      switchTab('games');
    } catch (err) {
      els.uploadStatus.textContent = `Error: ${err.message}`;
      showToast(err.message);
    }
  });

  // Edit Game Modal
  els.editModalClose.addEventListener('click', () => els.editModal.classList.remove('open'));
  els.editForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const slug = document.getElementById('edit-slug').value;
    await apiFetch(`/api/admin/games/${encodeURIComponent(slug)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: document.getElementById('edit-title').value,
        subtitle: document.getElementById('edit-subtitle').value,
        category: document.getElementById('edit-category').value,
        icon: document.getElementById('edit-icon').value,
        accentColor: document.getElementById('edit-color').value,
        description: document.getElementById('edit-desc').value
      })
    });
    els.editModal.classList.remove('open');
    showToast('Game updated!');
    loadOverview();
  });

  // API Key Scope Radio
  document.querySelectorAll('input[name="key-scope"]').forEach((r) => {
    r.addEventListener('change', () => {
      els.keyGamesBoxes.style.display = r.value === 'selected' && r.checked ? 'flex' : 'none';
    });
  });

  // Create API Key
  els.createKeyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const scope = document.querySelector('input[name="key-scope"]:checked').value;
    let allowedGames = ['*'];
    if (scope === 'selected') {
      allowedGames = Array.from(document.querySelectorAll('.key-game-cb:checked')).map((c) => c.value);
      if (!allowedGames.length) {
        showToast('Select at least one game.');
        return;
      }
    }
    const allowedDomains = els.keyDomains.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    await apiFetch('/api/admin/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: els.keyName.value.trim(),
        allowedDomains: allowedDomains.length ? allowedDomains : ['*'],
        allowedGames
      })
    });
    els.keyName.value = '';
    showToast('New API key generated!');
    loadOverview();
  });

  // Tester Controls
  els.testGameSelect.addEventListener('change', updateGeneratedSnippets);
  els.testKeySelect.addEventListener('change', updateGeneratedSnippets);
  document.querySelectorAll('[data-copy-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.copyTarget);
      if (target) {
        navigator.clipboard.writeText(target.textContent);
        showToast('Copied to clipboard!');
      }
    });
  });

  els.btnTestEmbed.addEventListener('click', () => {
    const url = els.genEmbedUrl.textContent;
    els.liveTestOutput.style.display = 'block';
    els.liveTestOutput.innerHTML = `
      <div style="font-size:12px; color:var(--cyan); font-weight:700; margin-bottom:8px;">LIVE PROTECTED EMBED PREVIEW</div>
      <iframe src="${escapeHtml(url)}" style="width:100%; height:520px; border:1px solid rgba(0,240,255,0.35); border-radius:14px; background:#000;" allow="autoplay; fullscreen" allowfullscreen></iframe>
    `;
  });

  els.btnTestRest.addEventListener('click', async () => {
    const key = els.testKeySelect.value;
    const res = await fetch('/api/v1/games', { headers: { 'x-api-key': key } });
    const data = await res.json();
    els.liveTestOutput.style.display = 'block';
    els.liveTestOutput.innerHTML = `
      <div style="font-size:12px; color:var(--cyan); font-weight:700; margin-bottom:8px;">LIVE REST API RESPONSE (HTTP ${res.status})</div>
      <div class="code-block">${escapeHtml(JSON.stringify(data, null, 2))}</div>
    `;
  });

  // Settings
  els.settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = { portalTitle: els.setPortalTitle.value.trim() };
    const newPass = els.setNewPasscode.value.trim();
    if (newPass) payload.newPasscode = newPass;

    await apiFetch('/api/admin/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (newPass) {
      adminPasscode = newPass;
      sessionStorage.setItem(SESSION_KEY, newPass);
      els.setNewPasscode.value = '';
    }
    showToast('Settings saved!');
  });

  // Auto-resume session if passcode cached
  if (adminPasscode) {
    els.loginBox.style.display = 'none';
    els.dashboard.style.display = 'block';
    els.logoutBtn.style.display = 'inline-flex';
    loadOverview().catch(() => {});
  }

  if (window.location.hash === '#keys' && adminPasscode) {
    switchTab('keys');
  }
})();
