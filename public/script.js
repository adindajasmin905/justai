document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('generatorForm');
  const topicInput = document.getElementById('topicInput');
  const topicCharCount = document.getElementById('topicCharCount');
  const categoryInput = document.getElementById('categoryInput');
  const durationInput = document.getElementById('durationInput');
  const platformInput = document.getElementById('platformInput');
  const toneInput = document.getElementById('toneInput');
  const generateBtn = document.getElementById('generateBtn');
  const generateBtnText = document.getElementById('generateBtnText');
  const formErrorBanner = document.getElementById('formErrorBanner');
  const loadingOverlay = document.getElementById('loadingOverlay');

  const outputBadge = document.getElementById('outputBadge');
  const outProductSummary = document.getElementById('outProductSummary');
  const outIdea = document.getElementById('outIdea');
  const outScript = document.getElementById('outScript');
  const outCaption = document.getElementById('outCaption');
  const outHashtag = document.getElementById('outHashtag');
  const outVisualTip = document.getElementById('outVisualTip');
  const copyAllBtn = document.getElementById('copyAllBtn');

  let activeController = null;

  let currentOutput = {
    idea: outIdea.textContent.trim(),
    scriptText: outScript.textContent.trim(),
    caption: outCaption.textContent.trim(),
    hashtags: outHashtag.textContent.trim(),
  };

  function showError(message) {
    formErrorBanner.textContent = message;
    formErrorBanner.classList.remove('hidden');
  }

  function clearError() {
    formErrorBanner.textContent = '';
    formErrorBanner.classList.add('hidden');
  }

  function setLoading(isLoading) {
    generateBtn.disabled = isLoading;
    generateBtnText.textContent = isLoading ? 'Sedang Meracik Konten...' : 'Generate Konten Detail';
    if (isLoading) {
      loadingOverlay.classList.remove('hidden');
      loadingOverlay.classList.add('flex');
    } else {
      loadingOverlay.classList.remove('flex');
      loadingOverlay.classList.add('hidden');
    }
  }

  function updateCharCount() {
    const length = topicInput.value.length;
    topicCharCount.textContent = `${length}/120`;
  }

  function renderScriptSegments(segments) {
    while (outScript.firstChild) {
      outScript.removeChild(outScript.firstChild);
    }

    const linesForCopy = [];
    segments.forEach((segment) => {
      const p = document.createElement('p');
      const strong = document.createElement('strong');
      strong.textContent = `[${segment.label} ${segment.timeRange}]: `;
      p.appendChild(strong);
      p.appendChild(document.createTextNode(segment.text));
      outScript.appendChild(p);
      linesForCopy.push(`[${segment.label} ${segment.timeRange}]: ${segment.text}`);
    });

    return linesForCopy.join('\n');
  }

  function renderApiResult(payload) {
    const { data, meta } = payload;

    outputBadge.textContent = `${meta.platformLabel} • ${meta.duration}`;
    outProductSummary.textContent = data.productSummary;
    outIdea.textContent = data.idea;

    const scriptPlainText = renderScriptSegments(data.scriptSegments);
    outCaption.textContent = data.caption;

    const hashtagsText = Array.isArray(data.hashtags) ? data.hashtags.join(' ') : '';
    outHashtag.textContent = hashtagsText;
    outVisualTip.textContent = data.visualTip;

    currentOutput = {
      idea: data.idea,
      scriptText: scriptPlainText,
      caption: data.caption,
      hashtags: hashtagsText,
    };
  }

  async function copyText(text, buttonEl, defaultLabel) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      buttonEl.textContent = 'Tersalin!';
      setTimeout(() => {
        buttonEl.textContent = defaultLabel;
      }, 1500);
    } catch {
      buttonEl.textContent = 'Gagal salin';
      setTimeout(() => {
        buttonEl.textContent = defaultLabel;
      }, 1500);
    }
  }

  async function syncOptionsFromApi() {
    try {
      const res = await fetch('/api/v1/options', { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const payload = await res.json();
      if (!payload?.success || !payload?.data) return;

      const { categories, durations, platforms, tones } = payload.data;

      if (Array.isArray(categories) && categories.length > 0) {
        const prev = categoryInput.value;
        categoryInput.replaceChildren();
        categories.forEach((item) => {
          const option = document.createElement('option');
          option.value = item.id;
          option.textContent = item.label;
          categoryInput.appendChild(option);
        });
        if (categories.some((c) => c.id === prev)) {
          categoryInput.value = prev;
        }
      }

      if (Array.isArray(durations) && durations.length > 0) {
        const prev = durationInput.value;
        durationInput.replaceChildren();
        durations.forEach((item) => {
          const option = document.createElement('option');
          option.value = item.id;
          option.textContent = item.id;
          durationInput.appendChild(option);
        });
        if (durations.some((d) => d.id === prev)) {
          durationInput.value = prev;
        }
      }

      if (Array.isArray(platforms) && platforms.length > 0) {
        const prev = platformInput.value;
        platformInput.replaceChildren();
        platforms.forEach((item) => {
          const option = document.createElement('option');
          option.value = item.id;
          option.textContent = item.label;
          platformInput.appendChild(option);
        });
        if (platforms.some((p) => p.id === prev)) {
          platformInput.value = prev;
        }
      }

      if (Array.isArray(tones) && tones.length > 0) {
        const prev = toneInput.value;
        toneInput.replaceChildren();
        tones.forEach((item) => {
          const option = document.createElement('option');
          option.value = item.id;
          option.textContent = item.label;
          toneInput.appendChild(option);
        });
        if (tones.some((t) => t.id === prev)) {
          toneInput.value = prev;
        }
      }
    } catch {
      // Keep server-rendered fallback options when offline
    }
  }

  topicInput.addEventListener('input', () => {
    updateCharCount();
    if (!formErrorBanner.classList.contains('hidden')) {
      clearError();
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearError();

    const topic = topicInput.value.replace(/\s+/g, ' ').trim();
    if (topic.length < 2) {
      showError('Masukkan nama produk atau topik minimal 2 karakter.');
      topicInput.focus();
      return;
    }

    if (!/[a-zA-Z0-9]/.test(topic)) {
      showError('Nama produk atau topik harus mengandung huruf atau angka yang jelas.');
      topicInput.focus();
      return;
    }

    if (activeController) {
      activeController.abort();
    }
    activeController = new AbortController();

    setLoading(true);

    try {
      const response = await fetch('/api/v1/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Client-Platform': 'web',
        },
        body: JSON.stringify({
          topic,
          category: categoryInput.value,
          duration: durationInput.value,
          platform: platformInput.value,
          tone: toneInput.value,
        }),
        signal: activeController.signal,
      });

      const contentType = response.headers.get('content-type') || '';
      const payload = contentType.includes('application/json')
        ? await response.json().catch(() => null)
        : null;

      if (!response.ok || !payload?.success) {
        const errorMsg =
          payload?.error?.message ||
          `Terjadi gangguan saat memproses permintaan (HTTP ${response.status}). Silakan coba lagi.`;
        showError(errorMsg);
        return;
      }

      renderApiResult(payload);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      showError('Tidak dapat terhubung ke server. Periksa koneksi Anda dan coba lagi.');
    } finally {
      setLoading(false);
    }
  });

  document.querySelectorAll('.copy-section-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-copy-target');
      const map = {
        idea: currentOutput.idea,
        script: currentOutput.scriptText,
        caption: currentOutput.caption,
        hashtags: currentOutput.hashtags,
      };
      copyText(map[key] || '', btn, 'Salin');
    });
  });

  copyAllBtn.addEventListener('click', () => {
    const combined = [
      `IDE KONTEN:\n${currentOutput.idea}`,
      `SCRIPT VIDEO:\n${currentOutput.scriptText}`,
      `CAPTION:\n${currentOutput.caption}`,
      `HASHTAG:\n${currentOutput.hashtags}`,
    ].join('\n\n');
    copyText(combined, copyAllBtn, 'Salin Semua');
  });

  updateCharCount();
  syncOptionsFromApi();
});
