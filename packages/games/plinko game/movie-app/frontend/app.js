// FlixBox Core Application Engine
const TMDB_KEYS = [
  "844dba0bfd8f3a4f3799f6130ef9e335",
  "3fd2be6f0c70a2a598f084ddfb75487c",
  "e9e9d8da18ae29fc430845952232787c",
  "15d2ea6d0dc1d476efbca3eba2b9bbfb"
];
let currentKeyIndex = 0;
const TMDB_BASE = "https://api.themoviedb.org/3";
const IMG_BASE = "https://image.tmdb.org/t/p/w500";
const BACKDROP_BASE = "https://image.tmdb.org/t/p/original";

// Instant Built-in Fallback Catalog (Ensures 0-second instant load without getting stuck on "Loading...")
const FALLBACK_CATALOG = {
  hero: {
    id: 533535,
    title: "Deadpool & Wolverine",
    overview: "A listless Wade Wilson toils away in civilian life with his days as the morally flexible mercenary, Deadpool, behind him. But when his homeworld faces an existential threat, Wade must reluctantly suit-up again with an even more reluctant Wolverine.",
    backdrop_path: "/yDHYTjA3R0ne82cu4tw3K3yvxOX.jpg",
    poster_path: "/8cdWjvZQUExUUTzyp4t6EDMubfO.jpg",
    vote_average: 7.7,
    release_date: "2024-07-24",
    media_type: "movie"
  },
  trendingMovies: [
    { id: 533535, title: "Deadpool & Wolverine", poster_path: "/8cdWjvZQUExUUTzyp4t6EDMubfO.jpg", release_date: "2024", vote_average: 7.7, overview: "Wade Wilson teams up with Wolverine." },
    { id: 693134, title: "Dune: Part Two", poster_path: "/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg", release_date: "2024", vote_average: 8.2, overview: "Paul Atreides unites with Chani and the Fremen while seeking revenge." },
    { id: 872585, title: "Oppenheimer", poster_path: "/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg", release_date: "2023", vote_average: 8.1, overview: "The story of J. Robert Oppenheimer's role in the development of the atomic bomb." },
    { id: 763215, title: "Damsel", poster_path: "/AgHbB9D4Z9P36vXxAhKqy9Q9Qj.jpg", release_date: "2024", vote_average: 7.1, overview: "A dutiful damsel agrees to marry a handsome prince, only to find the royal family has recruited her as a sacrifice." },
    { id: 1022789, title: "Inside Out 2", poster_path: "/vpnVM9B6NMmQpWeZvzLvDESb2QY.jpg", release_date: "2024", vote_average: 7.6, overview: "Teenager Riley's mind headquarters undergoes a sudden demolition to make room for new Emotions." },
    { id: 634649, title: "Spider-Man: No Way Home", poster_path: "/1g0dhYtq4irTY1GPXvft6k4YLjm.jpg", release_date: "2021", vote_average: 8.0, overview: "Peter Parker seeks Doctor Strange's help to make people forget his identity." },
    { id: 299534, title: "Avengers: Endgame", poster_path: "/or06FN3Dka5tukK1e9sl16pB3iy.jpg", release_date: "2019", vote_average: 8.3, overview: "The remaining Avengers assemble once more to reverse Thanos' actions." },
    { id: 157336, title: "Interstellar", poster_path: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg", release_date: "2014", vote_average: 8.4, overview: "A team of explorers travel through a wormhole in space in an attempt to ensure humanity's survival." }
  ],
  popularTv: [
    { id: 66732, name: "Stranger Things", poster_path: "/49WJfeN0moxb9IPfGn8AIqMGskD.jpg", first_air_date: "2016", vote_average: 8.6, overview: "When a young boy vanishes, a small town uncovers a mystery involving secret experiments." },
    { id: 1399, name: "Game of Thrones", poster_path: "/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg", first_air_date: "2011", vote_average: 8.4, overview: "Nine noble families fight for control over the lands of Westeros." },
    { id: 1396, name: "Breaking Bad", poster_path: "/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg", first_air_date: "2008", vote_average: 8.9, overview: "A chemistry teacher diagnosed with inoperable lung cancer turns to manufacturing methamphetamine." },
    { id: 84958, name: "Loki", poster_path: "/voHUAt6Cuq2n9GQXZWq7ioFeKp.jpg", first_air_date: "2021", vote_average: 8.2, overview: "The mercurial villain Loki resumes his role as the God of Mischief." },
    { id: 94605, name: "Arcane", poster_path: "/fqldf2t8ztc9aiwn3k6mlX3tvRT.jpg", first_air_date: "2021", vote_average: 8.7, overview: "Amid the conflict between Piltover and Zaun, two sisters fight on rival sides." },
    { id: 100088, name: "The Last of Us", poster_path: "/uKvVjHNqB5VmOrdxqAt2V7JMrHG.jpg", first_air_date: "2023", vote_average: 8.6, overview: "Twenty years after a fungal outbreak ravages the planet, survivors struggle to stay alive." }
  ],
  topRated: [
    { id: 278, title: "The Shawshank Redemption", poster_path: "/9cqNxx0GxF0bflZmeSMuL5tnGzr.jpg", release_date: "1994", vote_average: 8.7, overview: "Two imprisoned men bond over a number of years, finding solace and eventual redemption." },
    { id: 238, title: "The Godfather", poster_path: "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg", release_date: "1972", vote_average: 8.7, overview: "Spanning the years 1945 to 1955, a chronicle of the Italian-American Corleone crime family." },
    { id: 155, title: "The Dark Knight", poster_path: "/qJ2tW6WMUDux911r6m7haRef0WH.jpg", release_date: "2008", vote_average: 8.5, overview: "Batman raises the stakes in his war on crime with the help of Lt. Jim Gordon and District Attorney Harvey Dent." },
    { id: 496243, title: "Parasite", poster_path: "/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg", release_date: "2019", vote_average: 8.5, overview: "All unemployed, Ki-taek's family takes peculiar interest in the wealthy and glamorous Parks." }
  ],
  actionSciFi: [
    { id: 438631, title: "Dune", poster_path: "/d5NXSklXo0qyIYkgV94XAgMIckC.jpg", release_date: "2021", vote_average: 7.9, overview: "Paul Atreides arrives on Arrakis after his father accepts the stewardship of the dangerous planet." },
    { id: 27205, title: "Inception", poster_path: "/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg", release_date: "2010", vote_average: 8.4, overview: "A thief who steals corporate secrets through the use of dream-sharing technology." },
    { id: 603, title: "The Matrix", poster_path: "/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg", release_date: "1999", vote_average: 8.2, overview: "Set in the 22nd century, a computer hacker joins a group of underground insurgents." },
    { id: 98, title: "Gladiator", poster_path: "/ty8TGRuvJLPUmAR1H1nRIsgwvim.jpg", release_date: "2000", vote_average: 8.2, overview: "A former Roman General sets out to exact vengeance against the corrupt emperor." }
  ]
};

// State Management
let currentCategory = 'all';
let currentItem = null;
let currentServer = 'vidsrc';
let currentSeason = 1;
let currentEpisode = 1;
let storedUrl = localStorage.getItem("hf_api_url");
if (!storedUrl || storedUrl.includes("localhost")) {
  storedUrl = "https://flixbox-delta.vercel.app";
  localStorage.setItem("hf_api_url", storedUrl);
}
let hfApiUrl = storedUrl;

// DOM Elements
const searchInput = document.getElementById("searchInput");
const clearSearchBtn = document.getElementById("clearSearch");
const searchResultsSection = document.getElementById("searchResultsSection");
const searchGrid = document.getElementById("searchGrid");
const mainContent = document.getElementById("mainContent");
const navbar = document.getElementById("navbar");

// Initialize on Load
document.addEventListener("DOMContentLoaded", () => {
  setupNavbarScroll();
  setupSearch();
  loadSettings();
  
  // 1. Immediately render fallback so the page NEVER looks stuck on "Loading..."
  renderInitialData();

  // 2. Fetch live TMDB updates asynchronously
  loadLiveCatalog();
});

function setupNavbarScroll() {
  window.addEventListener("scroll", () => {
    if (window.scrollY > 50) {
      navbar.classList.add("scrolled");
    } else {
      navbar.classList.remove("scrolled");
    }
  });
}

function loadSettings() {
  const input = document.getElementById("hfApiInput");
  if (input) input.value = hfApiUrl;
}

document.getElementById("openSettingsBtn").addEventListener("click", () => {
  document.getElementById("settingsModal").classList.remove("hidden");
});

function closeSettings() {
  document.getElementById("settingsModal").classList.add("hidden");
}

function saveSettings() {
  const val = document.getElementById("hfApiInput").value.trim().replace(/\/$/, "");
  hfApiUrl = val;
  localStorage.setItem("hf_api_url", val);
  closeSettings();
  alert("Settings saved successfully!");
}

// 0-second Instant Render
function renderInitialData() {
  renderHero(FALLBACK_CATALOG.hero);
  renderRow("rowTrending", FALLBACK_CATALOG.trendingMovies, "movie");
  renderRow("rowSeries", FALLBACK_CATALOG.popularTv, "tv");
  renderRow("rowTopRated", FALLBACK_CATALOG.topRated, "movie");
  renderRow("rowAction", FALLBACK_CATALOG.actionSciFi, "movie");
}

// Multi-key resilient TMDB Fetcher
async function fetchTMDB(endpoint) {
  for (let i = 0; i < TMDB_KEYS.length; i++) {
    const key = TMDB_KEYS[currentKeyIndex];
    const url = `${TMDB_BASE}${endpoint}${endpoint.includes('?') ? '&' : '?'}api_key=${key}`;
    try {
      const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
      if (res.ok) {
        const data = await res.json();
        if (data && (data.results || data.seasons || data.id)) {
          return data;
        }
      }
    } catch (err) {
      console.warn(`Key ${key} failed, rotating to next key...`);
    }
    // Rotate key on failure
    currentKeyIndex = (currentKeyIndex + 1) % TMDB_KEYS.length;
  }
  return null;
}

// Asynchronously load fresh live catalog from TMDB
async function loadLiveCatalog() {
  try {
    const [trending, tv, topRated, action] = await Promise.allSettled([
      fetchTMDB("/trending/movie/week"),
      fetchTMDB("/trending/tv/week"),
      fetchTMDB("/movie/top_rated"),
      fetchTMDB("/discover/movie?with_genres=28,878&sort_by=popularity.desc")
    ]);

    if (trending.status === 'fulfilled' && trending.value && trending.value.results && trending.value.results.length > 0) {
      renderHero(trending.value.results[0]);
      renderRow("rowTrending", trending.value.results, "movie");
    }

    if (tv.status === 'fulfilled' && tv.value && tv.value.results && tv.value.results.length > 0) {
      renderRow("rowSeries", tv.value.results, "tv");
    }

    if (topRated.status === 'fulfilled' && topRated.value && topRated.value.results && topRated.value.results.length > 0) {
      renderRow("rowTopRated", topRated.value.results, "movie");
    }

    if (action.status === 'fulfilled' && action.value && action.value.results && action.value.results.length > 0) {
      renderRow("rowAction", action.value.results, "movie");
    }
  } catch (err) {
    console.warn("Live catalog fetch notice (using cached data):", err);
  }
}

// Render Hero Billboard
function renderHero(item) {
  if (!item) return;
  const backdrop = item.backdrop_path ? `${BACKDROP_BASE}${item.backdrop_path}` : 'https://images.unsplash.com/photo-1574375927938-d5a98e8ffe85?q=80&w=1600';
  document.getElementById("heroBackdrop").style.backgroundImage = `url('${backdrop}')`;
  document.getElementById("heroTitle").textContent = item.title || item.name;
  document.getElementById("heroOverview").textContent = item.overview || "Stream in stunning HD with multi-server playback.";
  document.getElementById("heroRating").innerHTML = `<i data-lucide="star" class="w-3.5 h-3.5 fill-yellow-400 mr-1"></i>${(item.vote_average || 7.8).toFixed(1)}`;
  document.getElementById("heroYear").textContent = (item.release_date || item.first_air_date || "2024").substring(0, 4);

  document.getElementById("heroPlayBtn").onclick = () => openPlayer(item, item.media_type || 'movie');
  document.getElementById("heroInfoBtn").onclick = () => openDetailModal(item, item.media_type || 'movie');
  
  if (window.lucide) lucide.createIcons();
}

// Render Horizontal Movie Row
function renderRow(containerId, items, type) {
  const container = document.getElementById(containerId);
  if (!container || !items) return;
  container.innerHTML = "";

  items.forEach(item => {
    if (!item.poster_path && !item.backdrop_path) return;
    const card = createCardElement(item, type);
    container.appendChild(card);
  });

  if (window.lucide) lucide.createIcons();
}

function createCardElement(item, type) {
  const card = document.createElement("div");
  card.className = "movie-card flex-none w-36 sm:w-48 bg-[#181b26] rounded-xl overflow-hidden cursor-pointer relative border border-white/5 select-none";
  
  const poster = item.poster_path 
    ? `${IMG_BASE}${item.poster_path}` 
    : 'https://via.placeholder.com/300x450/181b26/ffffff?text=No+Poster';
  const title = item.title || item.name;
  const year = (item.release_date || item.first_air_date || "2024").substring(0, 4);
  const rating = (item.vote_average || 7.5).toFixed(1);

  card.innerHTML = `
    <div class="relative aspect-[2/3] w-full bg-[#12141d]">
      <img src="${poster}" alt="${title}" loading="lazy" class="w-full h-full object-cover" onerror="this.src='https://via.placeholder.com/300x450/181b26/ffffff?text=${encodeURIComponent(title)}'">
      <div class="overlay absolute inset-0 p-3 flex flex-col justify-end">
        <button class="bg-red-600 hover:bg-red-700 text-white p-2.5 rounded-full self-center mb-2 shadow-lg shadow-red-600/50 transform hover:scale-110 transition">
          <i data-lucide="play" class="w-5 h-5 fill-white"></i>
        </button>
        <div class="text-xs text-yellow-400 flex items-center mb-1">
          <i data-lucide="star" class="w-3 h-3 fill-yellow-400 mr-1"></i>${rating}
        </div>
        <p class="text-xs text-gray-300">${year || type.toUpperCase()}</p>
      </div>
    </div>
    <div class="p-2.5">
      <h3 class="text-xs sm:text-sm font-semibold text-white truncate" title="${title}">${title}</h3>
      <p class="text-[11px] text-gray-400 capitalize">${type === 'tv' ? 'Series' : 'Movie'}</p>
    </div>
  `;

  // Click on play button starts playback immediately
  const playBtn = card.querySelector("button");
  if (playBtn) {
    playBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openPlayer(item, type, 1, 1);
    });
  }

  // Click on card opens details modal
  card.addEventListener("click", () => {
    openDetailModal(item, type);
  });

  return card;
}

// Live Search with Debounce
let searchTimeout = null;
function setupSearch() {
  searchInput.addEventListener("input", (e) => {
    const query = e.target.value.trim();
    if (query.length > 0) {
      clearSearchBtn.classList.remove("hidden");
    } else {
      clearSearchBtn.classList.add("hidden");
      closeSearch();
      return;
    }

    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      performSearch(query);
    }, 350);
  });

  clearSearchBtn.addEventListener("click", () => {
    searchInput.value = "";
    clearSearchBtn.classList.add("hidden");
    closeSearch();
  });
}

async function performSearch(query) {
  searchResultsSection.classList.remove("hidden");
  mainContent.classList.add("hidden");
  searchGrid.innerHTML = `
    <div class="col-span-full py-12 text-center text-gray-400">
      <div class="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-red-600 mb-2"></div>
      <p>Searching for "${query}"...</p>
    </div>
  `;

  try {
    const res = await fetchTMDB(`/search/multi?query=${encodeURIComponent(query)}`);
    searchGrid.innerHTML = "";

    if (!res || !res.results || res.results.length === 0) {
      searchGrid.innerHTML = `
        <div class="col-span-full py-16 text-center text-gray-400">
          <p class="text-lg">No movies or series found for "${query}".</p>
        </div>
      `;
      return;
    }

    res.results.forEach(item => {
      if ((item.media_type === 'movie' || item.media_type === 'tv') && (item.poster_path || item.backdrop_path)) {
        const card = createCardElement(item, item.media_type);
        searchGrid.appendChild(card);
      }
    });

    if (window.lucide) lucide.createIcons();
  } catch (err) {
    searchGrid.innerHTML = `<div class="col-span-full py-12 text-center text-red-400">Search error. Please try again.</div>`;
  }
}

function closeSearch() {
  searchResultsSection.classList.add("hidden");
  mainContent.classList.remove("hidden");
}

// Category filter
async function filterCategory(cat) {
  currentCategory = cat;
  closeSearch();
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (cat === 'all' || cat === 'trending') {
    loadLiveCatalog();
  } else if (cat === 'movie') {
    const res = await fetchTMDB("/movie/popular");
    if (res && res.results) renderRow("rowTrending", res.results, "movie");
  } else if (cat === 'tv') {
    const res = await fetchTMDB("/tv/popular");
    if (res && res.results) renderRow("rowSeries", res.results, "tv");
  } else if (cat === 'anime') {
    const res = await fetchTMDB("/discover/tv?with_genres=16&sort_by=popularity.desc");
    if (res && res.results) renderRow("rowTrending", res.results, "tv");
  }
}

// Detail Modal
function openDetailModal(item, type) {
  currentItem = { ...item, mediaType: type };
  const modal = document.getElementById("detailModal");

  // Open modal instantly (0ms delay)
  modal.classList.remove("hidden");

  const backdrop = item.backdrop_path 
    ? `${BACKDROP_BASE}${item.backdrop_path}` 
    : (item.poster_path ? `${IMG_BASE}${item.poster_path}` : 'https://images.unsplash.com/photo-1574375927938-d5a98e8ffe85?q=80&w=1600');
  const poster = item.poster_path 
    ? `${IMG_BASE}${item.poster_path}` 
    : 'https://via.placeholder.com/300x450/181b26/ffffff?text=No+Poster';
  const title = item.title || item.name || "Untitled";
  const year = (item.release_date || item.first_air_date || "2024").substring(0, 4);
  const rating = (item.vote_average || 7.5).toFixed(1);

  document.getElementById("modalBackdrop").src = backdrop;
  document.getElementById("modalPoster").src = poster;
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalTypeBadge").textContent = type === 'tv' ? 'TV Series' : 'Movie';
  document.getElementById("modalYear").textContent = year;
  document.getElementById("modalRating").innerHTML = `<i data-lucide="star" class="w-3.5 h-3.5 fill-yellow-400 mr-1"></i>${rating}`;
  document.getElementById("modalOverview").textContent = item.overview || "Stream this title in full HD on FlixBox.";

  // Fetch full details for genres and seasons
  const tvContainer = document.getElementById("tvEpisodesContainer");
  if (type === 'tv') {
    tvContainer.classList.remove("hidden");
    // Immediately show episode buttons so user doesn't wait
    renderDefaultEpisodes();
    // Non-blocking background fetch
    loadSeasonsAndEpisodes(item.id).catch(err => console.warn("Seasons load notice:", err));
  } else {
    tvContainer.classList.add("hidden");
  }

  document.getElementById("modalPlayBtn").onclick = () => {
    closeDetailModal();
    openPlayer(currentItem, type, currentSeason, currentEpisode);
  };

  if (window.lucide) lucide.createIcons();
}

function closeDetailModal() {
  document.getElementById("detailModal").classList.add("hidden");
}

// TV Seasons & Episodes
async function loadSeasonsAndEpisodes(tvId) {
  const details = await fetchTMDB(`/tv/${tvId}`);
  const seasonSelect = document.getElementById("seasonSelect");
  seasonSelect.innerHTML = "";

  if (details && details.seasons && details.seasons.length > 0) {
    const validSeasons = details.seasons.filter(s => s.season_number > 0);
    validSeasons.forEach(s => {
      const opt = document.createElement("option");
      opt.value = s.season_number;
      opt.textContent = `Season ${s.season_number} (${s.episode_count} eps)`;
      seasonSelect.appendChild(opt);
    });

    currentSeason = validSeasons.length > 0 ? validSeasons[0].season_number : 1;
    await renderEpisodesList(tvId, currentSeason);
  } else {
    // Default fallback episodes if offline
    seasonSelect.innerHTML = `<option value="1">Season 1 (10 eps)</option>`;
    currentSeason = 1;
    renderDefaultEpisodes();
  }
}

async function changeSeason() {
  const seasonNum = parseInt(document.getElementById("seasonSelect").value);
  currentSeason = seasonNum;
  if (currentItem) {
    await renderEpisodesList(currentItem.id, seasonNum);
  }
}

function renderDefaultEpisodes() {
  const epGrid = document.getElementById("episodesGrid");
  epGrid.innerHTML = "";
  for (let i = 1; i <= 10; i++) {
    const btn = document.createElement("button");
    btn.className = `p-2.5 rounded-lg text-xs font-semibold text-center border transition flex flex-col items-center justify-center ${
      i === currentEpisode 
      ? 'bg-red-600 text-white border-red-500 shadow-lg' 
      : 'bg-[#181b26] text-gray-300 border-white/5 hover:bg-gray-800 hover:text-white'
    }`;
    btn.innerHTML = `<span class="text-gray-400 text-[10px]">EP</span><span class="text-sm font-bold">${i}</span>`;
    btn.onclick = () => {
      currentEpisode = i;
      closeDetailModal();
      openPlayer(currentItem, 'tv', currentSeason, currentEpisode);
    };
    epGrid.appendChild(btn);
  }
}

async function renderEpisodesList(tvId, seasonNum) {
  const epGrid = document.getElementById("episodesGrid");
  epGrid.innerHTML = `<div class="col-span-full py-4 text-center text-xs text-gray-400">Loading episodes...</div>`;

  const seasonData = await fetchTMDB(`/tv/${tvId}/season/${seasonNum}`);
  epGrid.innerHTML = "";

  if (seasonData && seasonData.episodes && seasonData.episodes.length > 0) {
    seasonData.episodes.forEach(ep => {
      const btn = document.createElement("button");
      btn.className = `p-2.5 rounded-lg text-xs font-semibold text-center border transition flex flex-col items-center justify-center ${
        ep.episode_number === currentEpisode 
        ? 'bg-red-600 text-white border-red-500 shadow-lg' 
        : 'bg-[#181b26] text-gray-300 border-white/5 hover:bg-gray-800 hover:text-white'
      }`;
      btn.innerHTML = `
        <span class="text-gray-400 text-[10px]">EP</span>
        <span class="text-sm font-bold">${ep.episode_number}</span>
      `;
      btn.onclick = () => {
        currentEpisode = ep.episode_number;
        closeDetailModal();
        openPlayer(currentItem, 'tv', currentSeason, currentEpisode);
      };
      epGrid.appendChild(btn);
    });
  } else {
    renderDefaultEpisodes();
  }
}

// VIDEO PLAYER ENGINE
function openPlayer(item, type, season = 1, episode = 1) {
  currentItem = { ...item, mediaType: type };
  currentSeason = season;
  currentEpisode = episode;

  const playerModal = document.getElementById("playerModal");
  const title = item.title || item.name;
  document.getElementById("playerTitle").textContent = title;

  const epTag = document.getElementById("playerEpTag");
  const navBtns = document.getElementById("playerNavBtns");

  if (type === 'tv') {
    epTag.textContent = `S${season} • E${episode}`;
    epTag.classList.remove("hidden");
    navBtns.classList.remove("hidden");
  } else {
    epTag.classList.add("hidden");
    navBtns.classList.add("hidden");
  }

  loadStreamUrl();
  playerModal.classList.remove("hidden");
  if (window.lucide) lucide.createIcons();
}

function closePlayer() {
  const iframe = document.getElementById("videoIframe");
  iframe.src = "";
  document.getElementById("playerModal").classList.add("hidden");
}

function switchServer(serverKey) {
  currentServer = serverKey;
  document.querySelectorAll(".server-btn").forEach(btn => btn.classList.remove("active"));
  const activeBtn = document.getElementById(`server-${serverKey}`);
  if (activeBtn) activeBtn.classList.add("active");
  loadStreamUrl();
}

function loadStreamUrl() {
  if (!currentItem) return;
  const iframe = document.getElementById("videoIframe");
  const id = currentItem.id;
  const isTv = currentItem.mediaType === 'tv';
  const s = currentSeason;
  const e = currentEpisode;

  let streamUrl = "";

  if (currentServer === 'vidsrc') {
    streamUrl = isTv 
      ? `https://vidsrc.to/embed/tv/${id}/${s}/${e}` 
      : `https://vidsrc.to/embed/movie/${id}`;
  } else if (currentServer === 'multiaudio') {
    streamUrl = isTv 
      ? `https://embed.smashystream.com/playere.php?tmdb=${id}&season=${s}&episode=${e}` 
      : `https://embed.smashystream.com/playere.php?tmdb=${id}`;
  } else if (currentServer === 'superembed') {
    streamUrl = isTv 
      ? `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${s}&e=${e}` 
      : `https://multiembed.mov/?video_id=${id}&tmdb=1`;
  } else if (currentServer === 'vidlink') {
    streamUrl = isTv 
      ? `https://vidlink.pro/tv/${id}/${s}/${e}` 
      : `https://vidlink.pro/movie/${id}`;
  } else if (currentServer === 'autoembed') {
    streamUrl = isTv 
      ? `https://player.autoembed.cc/embed/tv/${id}/${s}/${e}` 
      : `https://player.autoembed.cc/embed/movie/${id}`;
  } else if (currentServer === 'moviebox') {
    const apiUrl = (hfApiUrl || "http://localhost:7860").replace(/\/$/, "");
    streamUrl = `${apiUrl}/`;
  }

  iframe.src = streamUrl;
}

function nextEpisode() {
  currentEpisode++;
  openPlayer(currentItem, 'tv', currentSeason, currentEpisode);
}

function prevEpisode() {
  if (currentEpisode > 1) {
    currentEpisode--;
    openPlayer(currentItem, 'tv', currentSeason, currentEpisode);
  }
}
