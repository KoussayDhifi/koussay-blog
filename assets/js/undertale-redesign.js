document.addEventListener('DOMContentLoaded', () => {
  const baseUrl = document.body.dataset.baseUrl || document.body.dataset.baseurl || '/';
  const introOverlay = document.getElementById('undertale-intro');
  const introName = document.getElementById('undertale-intro-name');
  const introAlias = document.getElementById('undertale-intro-alias');
  const introSkip = document.getElementById('undertale-intro-skip');
  const introStart = document.getElementById('undertale-intro-start');
  const introWelcome = document.getElementById('undertale-intro-welcome');
  const introHint = document.getElementById('undertale-intro-hint');
  const introReplay = document.getElementById('undertale-replay-intro');
  const soundToggle = document.getElementById('undertale-sound-toggle');
  const menuToggle = document.getElementById('undertale-menu-toggle');
  const menu = document.getElementById('undertale-menu');
  const menuItems = Array.from(document.querySelectorAll('.undertale-menu-item'));
  const errorBox = document.getElementById('undertale-error');
  const soundKey = 'undertale_sound_enabled';
  const introKey = 'undertale_intro_viewed';
  const assetBase = `${baseUrl.replace(/\/$/, '')}/assets/undetaleTheme/`;
  const soundMap = {
    move: 'undertale-move-selection-sound-effect.mp3',
    confirm: 'undertale-select-sound.mp3'
  };

  const audioState = {
    enabled: localStorage.getItem(soundKey) !== 'false',
    context: null,
    buffers: Object.create(null),
    loads: Object.create(null),
    lastHoverKey: null
  };

  function isHomepage() {
    const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
    const basePath = (baseUrl || '/').replace(/\/+$/, '') || '/';
    return currentPath === basePath || (basePath === '' && currentPath === '/');
  }

  function updateSoundToggle() {
    if (!soundToggle) return;
    const enabled = audioState.enabled;
    soundToggle.textContent = enabled ? 'Sound: ON' : 'Sound: OFF';
    soundToggle.setAttribute('aria-label', enabled ? 'Mute sound' : 'Enable sound');
    soundToggle.setAttribute('title', enabled ? 'Mute sound' : 'Enable sound');
  }

  function getRelativePathname(pathname) {
    const normalizedPath = pathname.replace(/\/+$/, '') || '/';
    const basePath = (baseUrl || '/').replace(/\/+$/, '') || '/';

    if (basePath !== '/') {
      if (normalizedPath === basePath) {
        return '/';
      }
      if (normalizedPath.startsWith(`${basePath}/`)) {
        return normalizedPath.slice(basePath.length) || '/';
      }
    }

    return normalizedPath;
  }

  function getPageBodyClassFromPath(pathname) {
    const relativePath = getRelativePathname(pathname);

    if (relativePath === '/' || relativePath.includes('/page')) {
      return 'blogs-page';
    }
    if (relativePath.startsWith('/projects')) {
      return 'projects-page';
    }
    if (relativePath.startsWith('/certifications')) {
      return 'certifications-page';
    }
    if (relativePath.startsWith('/resume')) {
      return 'resume-page';
    }
    if (relativePath.startsWith('/about')) {
      return 'about-page';
    }
    if (relativePath.startsWith('/contact')) {
      return 'contact-page';
    }
    return 'blogs-page';
  }

  function syncBodyPageClass(url) {
    const target = new URL(url, window.location.origin);
    const nextClass = getPageBodyClassFromPath(target.pathname);
    const classNames = ['blogs-page', 'projects-page', 'certifications-page', 'resume-page', 'about-page', 'contact-page'];

    document.body.classList.remove(...classNames);
    document.body.classList.add(nextClass);
  }

  function syncMenuSelection(url) {
    const target = new URL(url, window.location.origin);
    const relativePath = getRelativePathname(target.pathname);

    menuItems.forEach((item) => {
      const itemUrl = new URL(item.dataset.url || '/', window.location.origin);
      const itemRelative = getRelativePathname(itemUrl.pathname);
      const selected = itemRelative === relativePath;
      item.classList.toggle('is-selected', selected);
      item.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
  }

  function ensureAudioContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioState.context) {
      audioState.context = new AudioCtx({ latencyHint: 'interactive' });
    }
    return audioState.context;
  }

  async function resumeAudioContext() {
    const ctx = ensureAudioContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch (error) {
        return null;
      }
    }
    return ctx;
  }

  function trimLeadingSilence(buffer) {
    const ctx = ensureAudioContext();
    if (!ctx || !buffer || !buffer.length) return buffer;

    const channelCount = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const firstChannel = buffer.getChannelData(0);
    const threshold = 0.003;
    let startIndex = 0;

    while (startIndex < firstChannel.length) {
      let peak = 0;
      for (let channel = 0; channel < channelCount; channel += 1) {
        const amplitude = Math.abs(buffer.getChannelData(channel)[startIndex]);
        if (amplitude > peak) peak = amplitude;
      }
      if (peak > threshold) break;
      startIndex += 1;
    }

    if (startIndex === 0) return buffer;

    const trimmedLength = buffer.length - startIndex;
    const trimmed = ctx.createBuffer(channelCount, trimmedLength, sampleRate);

    for (let channel = 0; channel < channelCount; channel += 1) {
      const source = buffer.getChannelData(channel).subarray(startIndex);
      trimmed.copyToChannel(source, channel);
    }

    return trimmed;
  }

  async function loadSoundBuffer(name) {
    const file = soundMap[name];
    if (!file) return null;
    if (audioState.buffers[name]) return audioState.buffers[name];
    if (audioState.loads[name]) return audioState.loads[name];

    audioState.loads[name] = (async () => {
      const ctx = ensureAudioContext();
      if (!ctx) return null;

      const response = await fetch(`${assetBase}${file}`);
      if (!response.ok) {
        throw new Error(`Unable to load ${file}.`);
      }

      const arrayBuffer = await response.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      const trimmed = trimLeadingSilence(decoded);
      audioState.buffers[name] = trimmed;
      return trimmed;
    })();

    return audioState.loads[name];
  }

  async function playMenuSound(name, volume = 0.32) {
    if (!audioState.enabled) return;

    const ctx = await resumeAudioContext();
    if (!ctx) return;

    const buffer = await loadSoundBuffer(name);
    if (!buffer) return;

    const source = ctx.createBufferSource();
    const gainNode = ctx.createGain();

    source.buffer = buffer;
    gainNode.gain.value = volume;
    source.connect(gainNode);
    gainNode.connect(ctx.destination);
    source.start(0, 0);
  }

  function showError(message) {
    if (!errorBox) return;
    errorBox.innerHTML = `<strong>ERROR:</strong> ${message}`;
    errorBox.classList.add('visible');
    setTimeout(() => {
      errorBox.classList.remove('visible');
    }, 3000);
  }

  const introSequence = {
    running: false,
    themeAudio: null,
    timer: null,
    aliasTimer: null,
    retryAudioOnInteraction: false,
    clearTimer() {
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      if (this.aliasTimer) {
        clearTimeout(this.aliasTimer);
        this.aliasTimer = null;
      }
    },
    showReadyState() {
      if (!introOverlay || !introName || !introAlias) return;

      introOverlay.classList.remove('hidden');
      introOverlay.classList.add('visible');
      introOverlay.classList.add('startup-mode');
      introOverlay.classList.remove('closing');

      introName.textContent = '';
      introAlias.textContent = '';
      introName.classList.remove('is-visible');
      introAlias.classList.remove('is-visible');

      if (introWelcome) introWelcome.style.display = 'block';
      if (introHint) introHint.style.display = 'block';
      if (introStart) introStart.style.display = 'inline-flex';
    },
    hideIntroPrompt() {
      if (introWelcome) introWelcome.style.display = 'none';
      if (introHint) introHint.style.display = 'none';
      if (introStart) introStart.style.display = 'none';
    },
    getDurationMs() {
      if (this.themeAudio && Number.isFinite(this.themeAudio.duration) && this.themeAudio.duration > 0) {
        return Math.max(this.themeAudio.duration * 1000, 2500);
      }
      return 3500;
    },
    waitForAudioReady(audio) {
      return new Promise((resolve) => {
        if (!audio) {
          resolve();
          return;
        }

        if (audio.readyState >= 2) {
          resolve();
          return;
        }

        const cleanup = () => {
          audio.removeEventListener('canplay', onReady);
          audio.removeEventListener('canplaythrough', onReady);
          audio.removeEventListener('loadedmetadata', onReady);
          audio.removeEventListener('error', onError);
        };

        const onReady = () => {
          cleanup();
          resolve();
        };

        const onError = () => {
          cleanup();
          resolve();
        };

        audio.addEventListener('canplay', onReady, { once: true });
        audio.addEventListener('canplaythrough', onReady, { once: true });
        audio.addEventListener('loadedmetadata', onReady, { once: true });
        audio.addEventListener('error', onError, { once: true });
        audio.load();
      });
    },
    async playTheme() {
      if (!audioState.enabled) {
        this.clearTimer();
        this.timer = window.setTimeout(() => this.finish(), this.getDurationMs());
        return;
      }

      await resumeAudioContext();

      if (!this.themeAudio) {
        this.themeAudio = new Audio(`${assetBase}undertale.mp3`);
        this.themeAudio.preload = 'auto';
        this.themeAudio.volume = 0.5;
      }

      const audio = this.themeAudio;
      audio.pause();
      audio.currentTime = 0;
      audio.onended = () => {
        if (this.running) {
          this.finish();
        }
      };

      try {
        await this.waitForAudioReady(audio);
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          await playPromise;
          this.retryAudioOnInteraction = false;
          return;
        }
      } catch (error) {
        this.retryAudioOnInteraction = true;
        this.clearTimer();
        this.timer = window.setTimeout(() => {
          if (this.running && this.retryAudioOnInteraction) {
            this.finish();
          }
        }, this.getDurationMs());
        return;
      }

      this.retryAudioOnInteraction = false;
    },
    finish() {
      this.running = false;
      this.clearTimer();
      if (this.themeAudio) {
        this.themeAudio.pause();
        this.themeAudio.currentTime = 0;
        this.themeAudio.onended = null;
      }
      if (introOverlay) {
        introOverlay.classList.remove('startup-mode');
        introOverlay.classList.add('hidden');
        introOverlay.classList.remove('visible');
      }
      if (introName) {
        introName.textContent = '';
        introName.classList.remove('is-visible');
      }
      if (introAlias) {
        introAlias.textContent = '';
        introAlias.classList.remove('is-visible');
      }
      setSelectedIndex(0, false);
    },
    stop() {
      this.running = false;
      this.clearTimer();
      if (this.themeAudio) {
        this.themeAudio.pause();
        this.themeAudio.currentTime = 0;
        this.themeAudio.onended = null;
      }
      if (introOverlay) {
        introOverlay.classList.remove('startup-mode');
        introOverlay.classList.add('hidden');
        introOverlay.classList.remove('visible');
      }
      if (introName) {
        introName.textContent = '';
        introName.classList.remove('is-visible');
      }
      if (introAlias) {
        introAlias.textContent = '';
        introAlias.classList.remove('is-visible');
      }
    },
    start() {
      if (!introOverlay || !introName || !introAlias) return;
      if (this.running) return;

      this.running = true;
      this.retryAudioOnInteraction = false;
      this.clearTimer();
      this.showReadyState();
      this.hideIntroPrompt();

      this.timer = window.setTimeout(() => {
        introOverlay.classList.remove('startup-mode');
        if (!this.running) return;
        introName.textContent = 'Koussay Dhifi';
        introName.classList.add('is-visible');
        this.playTheme();

        this.aliasTimer = window.setTimeout(() => {
          if (!this.running) return;
          introAlias.textContent = 'PeppermintButler';
          introAlias.classList.add('is-visible');
          this.themeAudio?.pause();
          this.themeAudio = new Audio(`${assetBase}undertale.mp3`);
          this.themeAudio.preload = 'auto';
          this.themeAudio.volume = 0.5;
          this.themeAudio.onended = () => {
            if (this.running) {
              this.finish();
            }
          };

          if (audioState.enabled) {
            (async () => {
              try {
                await this.waitForAudioReady(this.themeAudio);
                const playPromise = this.themeAudio.play();
                if (playPromise && typeof playPromise.then === 'function') {
                  playPromise.catch(() => {
                    this.clearTimer();
                    this.timer = window.setTimeout(() => this.finish(), this.getDurationMs());
                  });
                }
              } catch (error) {
                this.clearTimer();
                this.timer = window.setTimeout(() => this.finish(), this.getDurationMs());
              }
            })();
          }
        }, 2000);
      }, 500);
    }
  };

  function setSelectedIndex(index, shouldPlaySound = true) {
    if (!menuItems.length) return;
    const nextIndex = (index + menuItems.length) % menuItems.length;
    const changed = nextIndex !== selectedIndex;
    selectedIndex = nextIndex;

    menuItems.forEach((item, idx) => {
      const selected = idx === selectedIndex;
      item.classList.toggle('is-selected', selected);
      item.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });

    if (shouldPlaySound && changed) {
      playMenuSound('move', 0.24);
    }
  }

  let selectedIndex = 0;

  function activateSelectedItem() {
    const selected = menuItems[selectedIndex];
    if (!selected) return;
    const target = selected.dataset.url;
    if (!target) return;
    playMenuSound('confirm', 0.32);
    navigateTo(target);
  }

  if (introStart) {
    introStart.addEventListener('click', () => {
      introSequence.start();
    });
  }

  if (introSkip) {
    introSkip.addEventListener('click', () => {
      introSequence.stop();
      setSelectedIndex(0, false);
    });
  }

  if (introReplay) {
    introReplay.addEventListener('click', () => {
      introSequence.start();
    });
  }

  if (soundToggle) {
    soundToggle.addEventListener('click', () => {
      audioState.enabled = !audioState.enabled;
      localStorage.setItem(soundKey, String(audioState.enabled));
      updateSoundToggle();
      if (audioState.enabled) {
        playMenuSound('move', 0.24);
      }
    });
  }

  function syncMobileMenuState() {
    if (!menu || !menuToggle) return;
    const isMobile = window.matchMedia('(max-width: 768px)').matches;
    if (!isMobile) {
      menu.classList.remove('is-open');
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.style.display = 'none';
      return;
    }

    menuToggle.style.display = 'block';
    menuToggle.textContent = menu.classList.contains('is-open') ? 'Close menu' : 'Menu';
  }

  if (menuToggle && menu) {
    menuToggle.addEventListener('click', () => {
      const isOpen = menu.classList.toggle('is-open');
      menuToggle.setAttribute('aria-expanded', String(isOpen));
      menuToggle.textContent = isOpen ? 'Close menu' : 'Menu';
    });

    menuItems.forEach((item) => {
      item.addEventListener('click', () => {
        if (window.matchMedia('(max-width: 768px)').matches) {
          menu.classList.remove('is-open');
          menuToggle.setAttribute('aria-expanded', 'false');
          menuToggle.textContent = 'Menu';
        }
      });
    });
  }

  window.addEventListener('resize', syncMobileMenuState);
  syncMobileMenuState();

  menuItems.forEach((item, index) => {
    item.addEventListener('pointerenter', () => {
      const hoverKey = `${index}:${selectedIndex}`;
      if (audioState.lastHoverKey === hoverKey) return;
      audioState.lastHoverKey = hoverKey;
      setSelectedIndex(index, true);
    });

    item.addEventListener('mouseenter', () => {
      const hoverKey = `${index}:${selectedIndex}`;
      if (audioState.lastHoverKey === hoverKey) return;
      audioState.lastHoverKey = hoverKey;
      setSelectedIndex(index, true);
    });

    item.addEventListener('focus', () => {
      if (selectedIndex !== index) {
        setSelectedIndex(index, true);
      }
    });

    item.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      selectedIndex = index;
      playMenuSound('confirm', 0.32);
      activateSelectedItem();
    });
  });

  document.addEventListener('keydown', (event) => {
    const activeTag = document.activeElement && document.activeElement.tagName;
    if (activeTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag)) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex(selectedIndex + 1, true);
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex(selectedIndex - 1, true);
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      activateSelectedItem();
    }

    if (event.key === 'Escape') {
      if (introOverlay && !introOverlay.classList.contains('hidden')) {
        introSequence.stop();
        setSelectedIndex(0, false);
        return;
      }
      if (window.history.length > 1) {
        window.history.back();
      } else {
        window.location.href = baseUrl;
      }
    }
  });

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (!link) return;
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) {
      return;
    }

    if (link.target === '_blank' || link.hasAttribute('download')) {
      return;
    }

    const isExternal = link.origin !== window.location.origin;
    if (isExternal || href.startsWith('http')) {
      return;
    }

    const safeHref = link.getAttribute('href');
    event.preventDefault();
    navigateTo(safeHref, true);
  });

  async function navigateTo(url, push = true) {
    const target = new URL(url, window.location.href);
    if (target.origin !== window.location.origin) {
      window.location.href = target.href;
      return;
    }

    try {
      const response = await fetch(target.href, {
        headers: {
          'X-Requested-With': 'undertale-redesign'
        }
      });

      if (!response.ok) {
        throw new Error('The route could not be loaded.');
      }

      const html = await response.text();
      const newDocument = new DOMParser().parseFromString(html, 'text/html');
      const nextMain = newDocument.querySelector('main');
      const currentMain = document.querySelector('main');

      if (!nextMain || !currentMain) {
        throw new Error('The response was missing page content.');
      }

      currentMain.innerHTML = nextMain.innerHTML;
      document.title = newDocument.title || document.title;
      syncBodyPageClass(target.href);
      syncMenuSelection(target.href);

      if (push) {
        window.history.pushState({ url: target.href }, '', target.href);
      }
    } catch (error) {
      showError(error.message || 'Unable to load that page.');
    }
  }

  window.addEventListener('popstate', () => {
    navigateTo(window.location.href, false);
  });

  updateSoundToggle();

  function initializeIntro() {
    if (!isHomepage()) {
      if (introOverlay) introOverlay.classList.add('hidden');
      return;
    }

    introSequence.showReadyState();
    setSelectedIndex(0, false);
  }

  const firstUserInteraction = async () => {
    await resumeAudioContext();
    if (introSequence.running && audioState.enabled) {
      introSequence.clearTimer();
      introSequence.retryAudioOnInteraction = false;
      introSequence.playTheme();
    }
    document.removeEventListener('pointerdown', firstUserInteraction);
    document.removeEventListener('keydown', firstUserInteraction);
  };

  syncBodyPageClass(window.location.href);
  syncMenuSelection(window.location.href);
  initializeIntro();
  document.addEventListener('pointerdown', firstUserInteraction, { once: true });
  document.addEventListener('keydown', firstUserInteraction, { once: true });
});
