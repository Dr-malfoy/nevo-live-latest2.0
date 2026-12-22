(function (global) {
  'use strict';

  function detectBaseUrl() {
    var scripts = document.getElementsByTagName('script');
    for (var i = scripts.length - 1; i >= 0; i--) {
      var src = scripts[i].src || '';
      if (src.indexOf('arcade-embed.js') !== -1) {
        try {
          return new URL(src).origin;
        } catch (e) {}
      }
    }
    return window.location.origin;
  }

  var DEFAULT_BASE_URL = detectBaseUrl();

  function resolveContainer(target) {
    if (typeof target === 'string') {
      return document.querySelector(target);
    }
    return target;
  }

  var NexusArcade = {
    mount: function (target, options) {
      var el = resolveContainer(target);
      if (!el) {
        throw new Error('NexusArcade: target container not found.');
      }
      var opts = options || {};
      var apiKey = opts.apiKey || el.getAttribute('data-api-key') || '';
      var gameSlug = opts.game || el.getAttribute('data-nexus-game') || '';
      var baseUrl = (opts.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
      var width = opts.width || '100%';
      var height = opts.height || el.style.height || '640px';

      if (!apiKey || !gameSlug) {
        el.innerHTML =
          '<div style="padding:20px;background:#0c0a1d;color:#ff2a85;border:1px solid #ff2a85;border-radius:12px;font-family:sans-serif;">NexusArcade Error: both <b>apiKey</b> and <b>game</b> slug are required.</div>';
        return null;
      }

      var params = new URLSearchParams();
      params.set('apiKey', apiKey);
      if (opts.extraParams && typeof opts.extraParams === 'object') {
        Object.keys(opts.extraParams).forEach(function (k) {
          params.set(k, opts.extraParams[k]);
        });
      }

      var iframe = document.createElement('iframe');
      iframe.src = baseUrl + '/embed/' + encodeURIComponent(gameSlug) + '?' + params.toString();
      iframe.style.width = width;
      iframe.style.height = height;
      iframe.style.border = 'none';
      iframe.style.borderRadius = opts.borderRadius || '12px';
      iframe.style.background = '#05040f';
      iframe.allow = 'autoplay; fullscreen; gamepad';
      iframe.allowFullscreen = true;

      el.innerHTML = '';
      el.appendChild(iframe);
      return iframe;
    },

    fetchGames: function (apiKey, baseUrl) {
      var origin = (baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
      return fetch(origin + '/api/v1/games', {
        headers: { 'x-api-key': apiKey }
      }).then(function (res) {
        return res.json();
      });
    },

    autoInit: function () {
      var nodes = document.querySelectorAll('[data-nexus-game][data-api-key]');
      for (var i = 0; i < nodes.length; i++) {
        NexusArcade.mount(nodes[i]);
      }
    }
  };

  global.NexusArcade = NexusArcade;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', NexusArcade.autoInit);
  } else {
    NexusArcade.autoInit();
  }
})(window);
