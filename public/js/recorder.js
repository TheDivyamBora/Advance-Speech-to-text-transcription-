// Speech-to-Text Recorder logic using the browser's Web Speech API

document.addEventListener('DOMContentLoaded', () => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  // UI elements
  const micStage = document.getElementById('micStage');
  const micBtn = document.getElementById('micBtn');
  const micIconReady = document.getElementById('micIconReady');
  const micIconStop = document.getElementById('micIconStop');
  const audioWaveCanvas = document.getElementById('audioWaveCanvas');
  const micStatusText = document.getElementById('micStatusText');
  const pauseBtn = document.getElementById('pauseBtn');
  const pauseBtnLabel = document.getElementById('pauseBtnLabel');
  const stopBtn = document.getElementById('stopBtn');
  const languageSelect = document.getElementById('languageSelect');
  const timestampsToggle = document.getElementById('timestampsToggle');

  const wordCountEl = document.getElementById('wordCount');
  const charCountEl = document.getElementById('charCount');
  const timerDisplayEl = document.getElementById('timerDisplay');

  const compatBanner = document.getElementById('compatBanner');
  const micErrorBanner = document.getElementById('micErrorBanner');
  const micErrorText = document.getElementById('micErrorText');

  const transcriptTitle = document.getElementById('transcriptTitle');
  const transcriptBox = document.getElementById('transcriptBox');
  const transcriptAreaLabel = document.getElementById('transcriptAreaLabel');
  const editorViewTabs = document.getElementById('editorViewTabs');
  const syncedViewBtn = document.getElementById('syncedViewBtn');
  const editViewBtn = document.getElementById('editViewBtn');
  const syncedTranscriptBox = document.getElementById('syncedTranscriptBox');
  const liveInterimBox = document.getElementById('liveInterimBox');
  const liveInterimText = document.getElementById('liveInterimText');
  const saveStateLabel = document.getElementById('saveStateLabel');

  const copyBtn = document.getElementById('copyBtn');
  const downloadTxtBtn = document.getElementById('downloadTxtBtn');
  const downloadPdfBtn = document.getElementById('downloadPdfBtn');
  const downloadSrtBtn = document.getElementById('downloadSrtBtn');
  const clearBtn = document.getElementById('clearBtn');
  const saveBtn = document.getElementById('saveBtn');
  const newNoteBtn = document.getElementById('newNoteBtn');

  // Smart editing & summary elements
  const smartCleanBtn = document.getElementById('smartCleanBtn');
  const smartSummaryBtn = document.getElementById('smartSummaryBtn');
  const findReplaceToggleBtn = document.getElementById('findReplaceToggleBtn');
  const undoEditBtn = document.getElementById('undoEditBtn');
  const readingTimeText = document.getElementById('readingTimeText');
  const findReplaceBar = document.getElementById('findReplaceBar');
  const findInput = document.getElementById('findInput');
  const replaceInput = document.getElementById('replaceInput');
  const findMatchCount = document.getElementById('findMatchCount');
  const replaceAllBtn = document.getElementById('replaceAllBtn');
  const smartSummaryCard = document.getElementById('smartSummaryCard');
  const smartSummaryBody = document.getElementById('smartSummaryBody');
  const copySummaryBtn = document.getElementById('copySummaryBtn');
  const insertSummaryBtn = document.getElementById('insertSummaryBtn');
  const closeSummaryBtn = document.getElementById('closeSummaryBtn');

  // Audio / Video file upload elements
  const micTabBtn = document.getElementById('micTabBtn');
  const mediaTabBtn = document.getElementById('mediaTabBtn');
  const micModePanel = document.getElementById('micModePanel');
  const mediaModePanel = document.getElementById('mediaModePanel');
  const mediaFileInput = document.getElementById('mediaFileInput');
  const mediaDropzone = document.getElementById('mediaDropzone');
  const mediaPreviewBox = document.getElementById('mediaPreviewBox');
  const mediaFileName = document.getElementById('mediaFileName');
  const mediaFileSize = document.getElementById('mediaFileSize');
  const audioPreview = document.getElementById('audioPreview');
  const videoPreview = document.getElementById('videoPreview');
  const transcribeFileBtn = document.getElementById('transcribeFileBtn');
  const transcribeStatus = document.getElementById('transcribeStatus');

  // Application state
  let recognition = null;
  let state = 'idle'; // 'idle' | 'recording' | 'paused'
  let elapsedSeconds = 0;
  let timerInterval = null;
  let currentTranscriptId = null;
  let hasUnsavedChanges = false;
  let fatalSpeechError = false;
  let selectedMediaFile = null;
  let mediaObjectUrl = null;
  let activeMode = 'mic'; // 'mic' | 'media'
  let lastTimestampAt = -1;
  let mediaSegments = [];
  let activeSegmentIndex = -1;
  let undoStack = [];
  let latestSummaryText = '';
  const AUTOSAVE_KEY = 'vaaklipi-autosave-draft';

  // Restore saved language and timestamp preferences
  const savedLang = localStorage.getItem('vaaklipi-language');
  if (savedLang && Array.from(languageSelect.options).some((opt) => opt.value === savedLang)) {
    languageSelect.value = savedLang;
  }

  const savedTimestamps = localStorage.getItem('vaaklipi-timestamps');
  if (savedTimestamps !== null) {
    timestampsToggle.checked = savedTimestamps === 'true';
  }
  timestampsToggle.addEventListener('change', () => {
    localStorage.setItem('vaaklipi-timestamps', String(timestampsToggle.checked));
  });

  function showMicError(message) {
    micErrorText.innerHTML = message;
    micErrorBanner.classList.remove('hidden');
  }

  function hideMicError() {
    micErrorBanner.classList.add('hidden');
  }

  function updateCounts() {
    const text = transcriptBox.value;
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const prevWords = wordCountEl.textContent;
    const prevChars = charCountEl.textContent;
    wordCountEl.textContent = String(words);
    charCountEl.textContent = String(text.length);
    if (readingTimeText) {
      readingTimeText.textContent = words === 0 ? '0 min read' : `${Math.max(1, Math.ceil(words / 200))} min read`;
    }
    if (prevWords !== String(words) && typeof triggerAnimation === 'function') {
      triggerAnimation(wordCountEl, 'rolling');
    }
    if (prevChars !== String(text.length) && typeof triggerAnimation === 'function') {
      triggerAnimation(charCountEl, 'rolling');
    }
  }

  function saveAutoDraft() {
    if (currentTranscriptId) return;
    const content = transcriptBox.value;
    const title = transcriptTitle.value;
    if (!content.trim() && !title.trim()) {
      localStorage.removeItem(AUTOSAVE_KEY);
      return;
    }
    localStorage.setItem(
      AUTOSAVE_KEY,
      JSON.stringify({
        title,
        content,
        language: languageSelect.value,
        duration_seconds: elapsedSeconds,
      })
    );
  }

  function pushUndoSnapshot() {
    undoStack.push(transcriptBox.value);
    if (undoStack.length > 20) undoStack.shift();
    if (undoEditBtn) undoEditBtn.disabled = false;
  }

  function updateSaveBadge() {
    if (currentTranscriptId) {
      saveStateLabel.textContent = hasUnsavedChanges ? 'Edited (unsaved)' : 'Saved to history';
    } else {
      saveStateLabel.textContent = hasUnsavedChanges ? 'Unsaved draft' : 'New draft';
    }
  }

  function startTimer() {
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      elapsedSeconds += 1;
      timerDisplayEl.textContent = formatDuration(elapsedSeconds);
    }, 1000);
  }

  function stopTimer() {
    clearInterval(timerInterval);
    timerInterval = null;
  }

  function updateUiState() {
    micStage.classList.toggle('is-recording', state === 'recording');
    micBtn.classList.toggle('recording', state === 'recording');
    micBtn.classList.toggle('paused', state === 'paused');

    if (state === 'recording') {
      micIconReady.style.display = 'none';
      micIconStop.style.display = 'block';
      micBtn.setAttribute('aria-label', 'Stop recording');
      micStatusText.textContent = 'Listening...';
      pauseBtn.disabled = false;
      pauseBtnLabel.textContent = 'Pause';
      stopBtn.disabled = false;
      liveInterimBox.classList.add('is-active');
    } else if (state === 'paused') {
      micIconReady.style.display = 'block';
      micIconStop.style.display = 'none';
      micBtn.setAttribute('aria-label', 'Resume or stop recording');
      micStatusText.textContent = 'Recording paused';
      pauseBtn.disabled = false;
      pauseBtnLabel.textContent = 'Resume';
      stopBtn.disabled = false;
      liveInterimBox.classList.remove('is-active');
      liveInterimText.textContent = 'Paused. Click Resume to continue speaking.';
    } else {
      micIconReady.style.display = 'block';
      micIconStop.style.display = 'none';
      micBtn.setAttribute('aria-label', 'Start recording');
      micStatusText.textContent = 'Ready to record';
      pauseBtn.disabled = true;
      pauseBtnLabel.textContent = 'Pause';
      stopBtn.disabled = true;
      liveInterimBox.classList.remove('is-active');
      liveInterimText.textContent = 'Spoken words will appear here while you speak...';
    }
  }

  // Convert spoken punctuation phrases into symbols and clean spacing
  function applyVoiceCommands(chunk) {
    let text = chunk
      .replace(/\b(full stop|period)\b/gi, '.')
      .replace(/\bcomma\b/gi, ',')
      .replace(/\bquestion mark\b/gi, '?')
      .replace(/\bexclamation mark\b/gi, '!')
      .replace(/\b(new line|next line)\b/gi, '\n');

    // Remove extra spaces before punctuation or around newlines
    text = text
      .replace(/\s+([.,?!])/g, '$1')
      .replace(/([.,?!])([^\s\n])/g, '$1 $2')
      .replace(/[ \t]*\n[ \t]*/g, '\n');

    return text;
  }

  function appendTranscriptText(rawChunk) {
    const formatted = applyVoiceCommands(rawChunk).trim();
    if (!formatted) return;

    let current = transcriptBox.value;
    const startsWithPunctuation = /^[.,?!]/.test(formatted);
    const startsWithNewline = formatted.startsWith('\n');

    // Capitalize the first letter of a new sentence
    const shouldCapitalize = current.length === 0 || /([.?!]\s*|\n)$/.test(current);
    let finalChunk = formatted;
    if (shouldCapitalize) {
      finalChunk = finalChunk.replace(/^([a-z])/, (m) => m.toUpperCase());
    }

    const needTimestamp =
      timestampsToggle.checked &&
      !startsWithPunctuation &&
      !startsWithNewline &&
      (current.trim().length === 0 ||
        current.endsWith('\n') ||
        (elapsedSeconds - lastTimestampAt >= 8 && /[.?!]\s*$/.test(current)));

    if (needTimestamp) {
      if (current.trim().length > 0 && !current.endsWith('\n')) {
        current = `${current.replace(/[ \t]+$/, '')}\n`;
      }
      current += `[${formatDuration(elapsedSeconds)}] `;
      lastTimestampAt = elapsedSeconds;
    } else if (startsWithPunctuation || startsWithNewline) {
      current = current.replace(/[ \t]+$/, '');
    } else if (current.length > 0 && !/[\s\n]$/.test(current)) {
      current += ' ';
    }

    transcriptBox.value = current + finalChunk;
    transcriptBox.scrollTop = transcriptBox.scrollHeight;
    hasUnsavedChanges = true;
    updateCounts();
    updateSaveBadge();
  }

  function createRecognition() {
    if (!SpeechRecognition) return null;

    const rec = new SpeechRecognition();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = languageSelect.value;

    rec.onresult = (event) => {
      let interim = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const phrase = result[0].transcript;

        if (result.isFinal) {
          appendTranscriptText(phrase);
        } else {
          interim += phrase;
        }
      }

      liveInterimText.textContent = interim.trim() || 'Listening... speak naturally';
    };

    rec.onerror = (event) => {
      if (event.error === 'no-speech') {
        return;
      }

      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        fatalSpeechError = true;
        showMicError(
          '<strong>Microphone Permission Denied:</strong> Please allow microphone access in your browser address bar settings and try again.'
        );
        stopRecording();
        return;
      }

      if (event.error === 'audio-capture') {
        fatalSpeechError = true;
        showMicError(
          '<strong>No Microphone Found:</strong> Connect or enable a microphone and reload the page.'
        );
        stopRecording();
        return;
      }

      if (event.error === 'network') {
        fatalSpeechError = true;
        showMicError(
          '<strong>Speech Service Unavailable:</strong> Browser speech recognition requires an active internet connection.'
        );
        stopRecording();
      }
    };

    rec.onend = () => {
      // Chrome automatically stops recognition after silence; restart if still recording
      if (state === 'recording' && !fatalSpeechError) {
        try {
          rec.start();
        } catch (err) {
          // Ignore rapid restart race conditions
        }
      }
    };

    return rec;
  }

  function startRecording() {
    if (!SpeechRecognition) {
      showToast('Speech recognition is not supported in this browser.');
      return;
    }

    hideMicError();
    fatalSpeechError = false;

    if (!recognition) {
      recognition = createRecognition();
    }
    recognition.lang = languageSelect.value;

    state = 'recording';
    updateUiState();
    startTimer();
    liveInterimText.textContent = 'Listening... speak naturally';

    try {
      recognition.start();
    } catch (err) {
      // Already started
    }

    startMicVisualizer();
  }

  function pauseRecording() {
    if (state !== 'recording') return;
    state = 'paused';
    stopTimer();
    stopMicVisualizer();
    updateUiState();
    if (recognition) {
      recognition.stop();
    }
  }

  function resumeRecording() {
    if (state !== 'paused') return;
    startRecording();
  }

  function stopRecording() {
    state = 'idle';
    stopTimer();
    stopMicVisualizer();
    updateUiState();
    if (recognition) {
      try {
        recognition.stop();
      } catch (err) {
        // Ignore if already stopped
      }
    }
  }

  // Real-time Canvas waveform visualizer (uses Web Audio AnalyserNode when available)
  let waveAnimId = null;
  let wavePhase = 0;
  let micStream = null;
  let micAudioCtx = null;
  let micAnalyser = null;
  let micFreqData = null;

  async function startMicVisualizer() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (state !== 'recording') {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      micStream = stream;
      micAudioCtx = new AudioCtx();
      const source = micAudioCtx.createMediaStreamSource(stream);
      micAnalyser = micAudioCtx.createAnalyser();
      micAnalyser.fftSize = 64;
      micAnalyser.smoothingTimeConstant = 0.78;
      source.connect(micAnalyser);
      micFreqData = new Uint8Array(micAnalyser.frequencyBinCount);
    } catch {
      // Fall back silently to procedural wave if microphone stream sharing is unavailable
    }
  }

  function stopMicVisualizer() {
    if (micStream) {
      micStream.getTracks().forEach((t) => t.stop());
      micStream = null;
    }
    if (micAudioCtx) {
      micAudioCtx.close().catch(() => {});
      micAudioCtx = null;
    }
    micAnalyser = null;
    micFreqData = null;
  }

  function drawAudioWave() {
    if (!audioWaveCanvas) return;
    const ctx = audioWaveCanvas.getContext('2d');
    const w = audioWaveCanvas.width;
    const h = audioWaveCanvas.height;
    const midY = h / 2;

    ctx.clearRect(0, 0, w, h);

    const styles = getComputedStyle(document.documentElement);
    const accentColor = styles.getPropertyValue('--accent').trim() || '#0f766e';
    const recordColor = styles.getPropertyValue('--record').trim() || '#c83e31';
    const mutedColor = styles.getPropertyValue('--border-strong').trim() || '#cfcbc0';

    let energy = 0.12;
    if (state === 'recording') {
      if (micAnalyser && micFreqData) {
        micAnalyser.getByteFrequencyData(micFreqData);
        let sum = 0;
        for (let i = 0; i < micFreqData.length; i += 1) sum += micFreqData[i];
        const avg = sum / (micFreqData.length * 255);
        energy = Math.max(0.28, Math.min(1, avg * 2.2 + 0.22));
      } else {
        energy = 0.55 + Math.sin(wavePhase * 0.7) * 0.25;
      }
    } else if (state === 'paused') {
      energy = 0.06;
    }

    const barCount = 28;
    const barGap = w / barCount;
    const strokeColor = state === 'recording' ? recordColor : state === 'paused' ? mutedColor : accentColor;

    // Symmetric vertical equalizer bars
    for (let i = 0; i < barCount; i += 1) {
      const centerWeight = 1 - Math.abs((i - (barCount - 1) / 2) / (barCount / 2));
      let sampleAmp = 0.15;

      if (state === 'recording' && micAnalyser && micFreqData) {
        const bin = micFreqData[Math.min(micFreqData.length - 1, Math.floor((i / barCount) * 18))];
        sampleAmp = Math.max(0.14, bin / 255);
      } else {
        const harmonic =
          Math.sin(wavePhase + i * 0.45) * 0.5 +
          Math.cos(wavePhase * 1.4 - i * 0.3) * 0.5;
        sampleAmp = Math.abs(harmonic) * energy;
      }

      const barHeight = Math.max(5, sampleAmp * (h - 16) * (0.45 + centerWeight * 0.65));
      const x = i * barGap + barGap * 0.32;
      const barW = Math.max(3, barGap * 0.36);
      const y = midY - barHeight / 2;

      ctx.fillStyle = strokeColor;
      ctx.globalAlpha = state === 'recording' ? 0.85 : state === 'paused' ? 0.45 : 0.32 + centerWeight * 0.3;
      if (typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barHeight, 4);
        ctx.fill();
      } else {
        ctx.fillRect(x, y, barW, barHeight);
      }
    }

    ctx.globalAlpha = 1;
    wavePhase += state === 'recording' ? 0.12 : state === 'paused' ? 0.01 : 0.035;
    waveAnimId = requestAnimationFrame(drawAudioWave);
  }

  if (audioWaveCanvas) {
    drawAudioWave();
  }

  // Big mic button toggles Start / Stop (or stops when paused)
  micBtn.addEventListener('click', () => {
    if (state === 'idle') {
      startRecording();
    } else {
      stopRecording();
    }
  });

  pauseBtn.addEventListener('click', () => {
    if (state === 'recording') {
      pauseRecording();
    } else if (state === 'paused') {
      resumeRecording();
    }
  });

  stopBtn.addEventListener('click', () => {
    stopRecording();
  });

  languageSelect.addEventListener('change', () => {
    localStorage.setItem('vaaklipi-language', languageSelect.value);
    if (state === 'recording' && recognition) {
      recognition.lang = languageSelect.value;
      recognition.stop(); // onend automatically restarts with the new language
      showToast(`Language switched to ${languageSelect.options[languageSelect.selectedIndex].text}`);
    }
  });

  // Keyboard shortcut: Ctrl + Space to start and stop (in Microphone mode)
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey && event.code === 'Space') {
      event.preventDefault();
      if (activeMode !== 'mic' || !SpeechRecognition) return;
      if (state === 'idle') {
        startRecording();
      } else {
        stopRecording();
      }
    }
  });

  // Switch between Microphone and Audio/Video File mode
  function switchMode(mode) {
    activeMode = mode;
    const isMic = mode === 'mic';

    micTabBtn.classList.toggle('active', isMic);
    micTabBtn.setAttribute('aria-selected', String(isMic));
    mediaTabBtn.classList.toggle('active', !isMic);
    mediaTabBtn.setAttribute('aria-selected', String(!isMic));

    micModePanel.classList.toggle('hidden', !isMic);
    mediaModePanel.classList.toggle('hidden', isMic);
    if (typeof triggerAnimation === 'function') {
      triggerAnimation(isMic ? micModePanel : mediaModePanel, isMic ? 'swap-in-right' : 'swap-in-left');
    }

    if (!isMic && state !== 'idle') {
      stopRecording();
    }
    if (isMic) {
      setEditorView('edit');
    } else if (mediaSegments.length > 0) {
      setEditorView('synced');
    }
  }

  micTabBtn.addEventListener('click', () => switchMode('mic'));
  mediaTabBtn.addEventListener('click', () => switchMode('media'));

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function handleSelectedMediaFile(file) {
    if (!file) return;
    const isMedia = file.type.startsWith('audio/') || file.type.startsWith('video/') ||
      /\.(mp3|wav|m4a|ogg|aac|flac|mp4|webm|mov|mkv)$/i.test(file.name);

    if (!isMedia) {
      showToast('Please select a valid audio or video file.');
      return;
    }

    selectedMediaFile = file;
    if (mediaObjectUrl) {
      URL.revokeObjectURL(mediaObjectUrl);
    }
    mediaObjectUrl = URL.createObjectURL(file);

    mediaFileName.textContent = file.name;
    mediaFileSize.textContent = formatBytes(file.size);
    mediaPreviewBox.classList.remove('hidden');

    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/i.test(file.name);
    if (isVideo) {
      audioPreview.classList.add('hidden');
      audioPreview.removeAttribute('src');
      videoPreview.src = mediaObjectUrl;
      videoPreview.classList.remove('hidden');
    } else {
      videoPreview.classList.add('hidden');
      videoPreview.removeAttribute('src');
      audioPreview.src = mediaObjectUrl;
      audioPreview.classList.remove('hidden');
    }

    transcribeFileBtn.disabled = false;
    clearSyncedSegments();
    transcribeStatus.textContent = 'Ready to transcribe this file.';
  }

  mediaDropzone.addEventListener('click', () => mediaFileInput.click());
  mediaDropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      mediaFileInput.click();
    }
  });

  mediaFileInput.addEventListener('change', () => {
    if (mediaFileInput.files && mediaFileInput.files[0]) {
      handleSelectedMediaFile(mediaFileInput.files[0]);
    }
  });

  mediaDropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    mediaDropzone.classList.add('drag-over');
  });

  mediaDropzone.addEventListener('dragleave', () => {
    mediaDropzone.classList.remove('drag-over');
  });

  mediaDropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    mediaDropzone.classList.remove('drag-over');
    if (event.dataTransfer.files && event.dataTransfer.files[0]) {
      handleSelectedMediaFile(event.dataTransfer.files[0]);
    }
  });

  // Decode audio track from an audio/video file and resample to 16kHz mono Int16 PCM
  async function extractPcm16FromFile(file) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Your browser does not support Web Audio decoding.');
    }

    const arrayBuffer = await file.arrayBuffer();
    const audioCtx = new AudioCtx();
    let decoded;
    try {
      decoded = await audioCtx.decodeAudioData(arrayBuffer);
    } catch (decodeErr) {
      throw new Error(
        'Could not decode an audio track from this file. Make sure it has audio and uses MP4, WebM, MP3, WAV, M4A, or OGG.'
      );
    } finally {
      audioCtx.close().catch(() => {});
    }

    if (!decoded || decoded.numberOfChannels === 0 || decoded.duration <= 0) {
      throw new Error('This file does not contain a readable audio track.');
    }

    const targetRate = 16000;
    const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offlineCtx = new OfflineAudioContext(1, frameCount, targetRate);

    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);

    const resampled = await offlineCtx.startRendering();
    const floatSamples = resampled.getChannelData(0);
    const pcm16 = new Int16Array(floatSamples.length);

    for (let i = 0; i < floatSamples.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, floatSamples[i]));
      pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }

    return {
      pcmBytes: pcm16.buffer,
      durationSeconds: Math.round(decoded.duration),
    };
  }

  function setEditorView(view) {
    const showSynced = view === 'synced' && mediaSegments.length > 0;
    syncedViewBtn.classList.toggle('active', showSynced);
    syncedViewBtn.setAttribute('aria-selected', String(showSynced));
    editViewBtn.classList.toggle('active', !showSynced);
    editViewBtn.setAttribute('aria-selected', String(!showSynced));

    syncedTranscriptBox.classList.toggle('hidden', !showSynced);
    transcriptBox.classList.toggle('hidden', showSynced);
    if (typeof triggerAnimation === 'function') {
      triggerAnimation(
        showSynced ? syncedTranscriptBox : transcriptBox,
        showSynced ? 'swap-in-right' : 'swap-in-left'
      );
    }
    transcriptAreaLabel.textContent = showSynced
      ? 'Synced Transcript (Click any line to jump)'
      : 'Editable Transcript';
  }

  function renderSyncedSegments() {
    if (!mediaSegments.length) {
      editorViewTabs.classList.add('hidden');
      syncedTranscriptBox.innerHTML = '';
      setEditorView('edit');
      return;
    }

    editorViewTabs.classList.remove('hidden');
    syncedTranscriptBox.innerHTML = '';

    mediaSegments.forEach((seg, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'synced-line';
      btn.dataset.index = String(index);

      const timeSpan = document.createElement('span');
      timeSpan.className = 'synced-time';
      timeSpan.textContent = `[${formatDuration(seg.start)} - ${formatDuration(seg.end)}]`;

      const textSpan = document.createElement('span');
      textSpan.textContent = seg.text;

      btn.appendChild(timeSpan);
      btn.appendChild(textSpan);
      syncedTranscriptBox.appendChild(btn);
    });
  }

  function clearSyncedSegments() {
    mediaSegments = [];
    activeSegmentIndex = -1;
    renderSyncedSegments();
  }

  function getActiveMediaPlayer() {
    if (!videoPreview.classList.contains('hidden')) return videoPreview;
    if (!audioPreview.classList.contains('hidden')) return audioPreview;
    return null;
  }

  function highlightActiveSegment(currentTime) {
    if (!mediaSegments.length) return;

    let matchIndex = mediaSegments.findIndex(
      (seg) => currentTime >= seg.start && currentTime < seg.end
    );

    // Handle small rounding gaps between consecutive segments
    if (matchIndex === -1) {
      for (let i = mediaSegments.length - 1; i >= 0; i -= 1) {
        const seg = mediaSegments[i];
        if (currentTime >= seg.start && currentTime <= seg.end + 0.6) {
          matchIndex = i;
          break;
        }
      }
    }

    if (matchIndex === activeSegmentIndex) return;

    const prevEl = syncedTranscriptBox.querySelector('.synced-line.is-active');
    if (prevEl) prevEl.classList.remove('is-active');

    activeSegmentIndex = matchIndex;
    if (matchIndex >= 0) {
      const nextEl = syncedTranscriptBox.querySelector(
        `.synced-line[data-index="${matchIndex}"]`
      );
      if (nextEl) {
        nextEl.classList.add('is-active');
        nextEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }

  syncedViewBtn.addEventListener('click', () => setEditorView('synced'));
  editViewBtn.addEventListener('click', () => setEditorView('edit'));

  syncedTranscriptBox.addEventListener('click', (event) => {
    const lineBtn = event.target.closest('.synced-line');
    if (!lineBtn) return;

    const index = Number(lineBtn.dataset.index);
    const seg = mediaSegments[index];
    const player = getActiveMediaPlayer();
    if (!seg || !player) return;

    player.currentTime = seg.start;
    player.play().catch(() => {});
    highlightActiveSegment(seg.start);
  });

  [audioPreview, videoPreview].forEach((player) => {
    player.addEventListener('timeupdate', () => {
      highlightActiveSegment(player.currentTime);
    });
    player.addEventListener('seeked', () => {
      highlightActiveSegment(player.currentTime);
    });
    player.addEventListener('ended', () => {
      activeSegmentIndex = -1;
      const activeEl = syncedTranscriptBox.querySelector('.synced-line.is-active');
      if (activeEl) activeEl.classList.remove('is-active');
    });
  });

  function formatMediaChunk(chunkText, segments) {
    if (timestampsToggle.checked && Array.isArray(segments) && segments.length > 0) {
      return segments
        .map((seg) => `[${formatDuration(seg.start)} - ${formatDuration(seg.end)}] ${seg.text}`)
        .join('\n');
    }
    return (chunkText || '').trim();
  }

  function appendMediaOutput(formattedOutput) {
    if (!formattedOutput) return;
    if (transcriptBox.value.trim()) {
      transcriptBox.value = `${transcriptBox.value.trimEnd()}\n${formattedOutput}`;
    } else {
      transcriptBox.value = formattedOutput;
    }
    transcriptBox.scrollTop = transcriptBox.scrollHeight;
    hasUnsavedChanges = true;
    updateCounts();
    updateSaveBadge();
  }

  transcribeFileBtn.addEventListener('click', async () => {
    if (!selectedMediaFile) return;

    transcribeFileBtn.disabled = true;
    hideMicError();
    clearSyncedSegments();
    transcribeStatus.classList.add('is-working');
    transcribeStatus.textContent = 'Extracting audio track...';

    try {
      const { pcmBytes, durationSeconds } = await extractPcm16FromFile(selectedMediaFile);
      transcribeStatus.textContent = 'Transcribing locally (0%)...';

      const response = await fetch(
        `/api/transcribe?language=${encodeURIComponent(languageSelect.value)}&stream=1`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: pcmBytes,
        }
      );

      if (response.status === 401) {
        showMicError(
          '<strong>Sign In Required:</strong> Please <a href="/login.html?next=%2Frecorder.html" style="text-decoration: underline; font-weight: 600;">sign in</a> to transcribe uploaded audio or video files.'
        );
        transcribeStatus.textContent = 'Sign in required to transcribe files.';
        showToast('Please sign in first.');
        return;
      }

      if (!response.ok) {
        const rawBody = await response.text();
        let data = {};
        try {
          data = rawBody ? JSON.parse(rawBody) : {};
        } catch {
          throw new Error(`Server returned an unexpected response (${response.status}).`);
        }
        throw new Error(data.error || `Transcription failed (${response.status}).`);
      }

      if (!transcriptTitle.value.trim()) {
        transcriptTitle.value = selectedMediaFile.name.replace(/\.[^.]+$/, '');
      }

      let receivedAnyText = false;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();

        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);

          if (event.type === 'error') {
            throw new Error(event.error || 'Transcription failed.');
          }

          if (event.type === 'chunk') {
            transcribeStatus.textContent =
              `Transcribing locally (${event.percent}% · ${event.window}/${event.totalWindows})...`;
            if (Array.isArray(event.segments) && event.segments.length > 0) {
              mediaSegments.push(...event.segments);
              renderSyncedSegments();
              setEditorView('synced');
            }
            const formatted = formatMediaChunk(event.text, event.segments);
            if (formatted) {
              receivedAnyText = true;
              appendMediaOutput(formatted);
            }
          } else if (event.type === 'done') {
            if (!mediaSegments.length && Array.isArray(event.segments) && event.segments.length > 0) {
              mediaSegments = event.segments.slice();
              renderSyncedSegments();
              setEditorView('synced');
            }
            if (!receivedAnyText) {
              const fallback = formatMediaChunk(event.text, event.segments);
              if (fallback) {
                receivedAnyText = true;
                appendMediaOutput(fallback);
              }
            }
          }
        }
      }

      if (!receivedAnyText) {
        transcribeStatus.textContent = 'No speech was detected in this file.';
        showToast('No speech detected in the uploaded file.');
        return;
      }

      elapsedSeconds += durationSeconds || 0;
      timerDisplayEl.textContent = formatDuration(elapsedSeconds);
      updateSaveBadge();

      transcribeStatus.textContent = 'Transcription complete.';
      showToast('File transcribed successfully.');
    } catch (err) {
      const message = err.message || 'Could not transcribe this audio or video file.';
      transcribeStatus.textContent = message;
      showToast(message);
    } finally {
      transcribeStatus.classList.remove('is-working');
      transcribeFileBtn.disabled = false;
    }
  });

  transcriptBox.addEventListener('input', () => {
    hasUnsavedChanges = true;
    updateCounts();
    updateSaveBadge();
    saveAutoDraft();
    updateFindMatchCount();
  });

  transcriptTitle.addEventListener('input', () => {
    hasUnsavedChanges = true;
    updateSaveBadge();
    saveAutoDraft();
  });

  // Smart Clean: remove filler words, duplicate consecutive words & fix spacing/casing
  function cleanLineText(line) {
    const tsMatch = line.match(/^(\[\d{2}:\d{2}(?:\s*-\s*\d{2}:\d{2})?\]\s*)(.*)$/);
    const prefix = tsMatch ? tsMatch[1] : '';
    let body = tsMatch ? tsMatch[2] : line;

    body = body
      .replace(/\b(um+|uh+|ah+|er+|hmm+)\b[,\s]*/gi, ' ')
      .replace(/\b([a-zA-Z]+)\s+\1\b/gi, '$1')
      .replace(/\s+([.,?!])/g, '$1')
      .replace(/([.,?!])([A-Za-z])/g, '$1 $2')
      .replace(/\s{2,}/g, ' ')
      .replace(/\bi\b/g, 'I')
      .trim();

    if (body) {
      body = body.replace(/^([a-z])/, (m) => m.toUpperCase());
      body = body.replace(/([.?!]\s+)([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase());
    }

    return prefix + body;
  }

  smartCleanBtn.addEventListener('click', () => {
    const original = transcriptBox.value;
    if (!original.trim()) {
      showToast('Add or record some text first.');
      return;
    }

    pushUndoSnapshot();
    const cleaned = original
      .split(/\r?\n/)
      .map(cleanLineText)
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (cleaned === original.trim()) {
      undoStack.pop();
      undoEditBtn.disabled = undoStack.length === 0;
      showToast('Transcript already looks clean.');
      return;
    }

    transcriptBox.value = cleaned;
    hasUnsavedChanges = true;
    updateCounts();
    updateSaveBadge();
    saveAutoDraft();
    showToast('Cleaned filler words and formatting.');
  });

  undoEditBtn.addEventListener('click', () => {
    if (!undoStack.length) return;
    transcriptBox.value = undoStack.pop();
    undoEditBtn.disabled = undoStack.length === 0;
    hasUnsavedChanges = true;
    updateCounts();
    updateSaveBadge();
    saveAutoDraft();
    showToast('Reverted last edit.');
  });

  // Smart Find & Replace
  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function updateFindMatchCount() {
    if (!findInput || findReplaceBar.classList.contains('hidden')) return;
    const query = findInput.value;
    if (!query) {
      findMatchCount.textContent = '0 matches';
      return;
    }
    const matches = transcriptBox.value.match(new RegExp(escapeRegex(query), 'gi'));
    const count = matches ? matches.length : 0;
    findMatchCount.textContent = `${count} ${count === 1 ? 'match' : 'matches'}`;
  }

  findReplaceToggleBtn.addEventListener('click', () => {
    const hidden = findReplaceBar.classList.toggle('hidden');
    if (!hidden) {
      updateFindMatchCount();
      findInput.focus();
    }
  });

  findInput.addEventListener('input', updateFindMatchCount);

  replaceAllBtn.addEventListener('click', () => {
    const query = findInput.value;
    if (!query) {
      showToast('Enter text to find.');
      return;
    }
    const regex = new RegExp(escapeRegex(query), 'gi');
    const matches = transcriptBox.value.match(regex);
    if (!matches || matches.length === 0) {
      showToast('No matches found.');
      return;
    }

    pushUndoSnapshot();
    transcriptBox.value = transcriptBox.value.replace(regex, replaceInput.value);
    hasUnsavedChanges = true;
    updateCounts();
    updateSaveBadge();
    saveAutoDraft();
    updateFindMatchCount();
    showToast(`Replaced ${matches.length} ${matches.length === 1 ? 'occurrence' : 'occurrences'}.`);
  });

  // Local Extractive Summary, Action Items & Keywords
  function escapeHtmlSafe(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function analyzeTranscript(rawText) {
    const stripped = rawText
      .replace(/^\[\d{2}:\d{2}(?:\s*-\s*\d{2}:\d{2})?\]\s*/gm, '')
      .replace(/\s+/g, ' ')
      .trim();

    const stopWords = new Set([
      'the', 'is', 'in', 'at', 'of', 'and', 'or', 'to', 'a', 'an', 'for', 'on', 'with',
      'that', 'this', 'it', 'as', 'are', 'was', 'were', 'be', 'by', 'from', 'we', 'you',
      'i', 'they', 'he', 'she', 'will', 'can', 'has', 'have', 'had', 'not', 'but', 'so',
    ]);

    const wordFreq = {};
    const allWords = stripped.toLowerCase().match(/[a-z0-9]{3,}/g) || [];
    for (const w of allWords) {
      if (!stopWords.has(w)) {
        wordFreq[w] = (wordFreq[w] || 0) + 1;
      }
    }

    const keywords = Object.entries(wordFreq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([word]) => word);

    const sentences = stripped
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 12);

    const scored = sentences.map((sentence, idx) => {
      const tokens = sentence.toLowerCase().match(/[a-z0-9]{3,}/g) || [];
      let score = idx === 0 ? 1.5 : 0;
      for (const tok of tokens) {
        score += wordFreq[tok] || 0;
      }
      return { sentence, idx, score: score / Math.max(4, tokens.length) };
    });

    const summarySentences = scored
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.min(3, scored.length))
      .sort((a, b) => a.idx - b.idx)
      .map((s) => s.sentence);

    const actionPattern = /\b(must|need to|should|submit|complete|remember to|make sure|deadline|schedule|todo|prepare|finish|review|verify)\b/i;
    const actionItems = sentences.filter((s) => actionPattern.test(s)).slice(0, 4);

    return { summarySentences, actionItems, keywords };
  }

  smartSummaryBtn.addEventListener('click', () => {
    const text = transcriptBox.value;
    if (!text.trim()) {
      showToast('Add or record some text to summarize.');
      return;
    }

    const { summarySentences, actionItems, keywords } = analyzeTranscript(text);
    const lines = [];

    if (summarySentences.length) {
      lines.push('Summary:');
      summarySentences.forEach((s) => lines.push(`- ${s}`));
    }
    if (actionItems.length) {
      lines.push('', 'Action Items:');
      actionItems.forEach((a) => lines.push(`- ${a}`));
    }
    if (keywords.length) {
      lines.push('', `Keywords: ${keywords.join(', ')}`);
    }
    latestSummaryText = lines.join('\n');

    const summaryHtml = summarySentences.length
      ? `<ul class="smart-summary-list">${summarySentences.map((s) => `<li>${escapeHtmlSafe(s)}</li>`).join('')}</ul>`
      : '<p style="margin:0; font-size:0.9rem; color:var(--text-muted);">Add a few complete sentences to generate a summary.</p>';

    const actionsHtml = actionItems.length
      ? `<div><strong style="font-size:0.84rem; display:block; margin-bottom:0.3rem;">Action Items</strong><ul class="smart-summary-list">${actionItems.map((a) => `<li>${escapeHtmlSafe(a)}</li>`).join('')}</ul></div>`
      : '';

    const keywordsHtml = keywords.length
      ? `<div class="smart-keywords">${keywords.map((k) => `<span class="tag">#${escapeHtmlSafe(k)}</span>`).join('')}</div>`
      : '';

    smartSummaryBody.innerHTML = `${summaryHtml}${actionsHtml}${keywordsHtml}`;
    smartSummaryCard.classList.remove('hidden');
  });

  closeSummaryBtn.addEventListener('click', () => {
    smartSummaryCard.classList.add('hidden');
  });

  copySummaryBtn.addEventListener('click', async () => {
    if (!latestSummaryText) return;
    try {
      await navigator.clipboard.writeText(latestSummaryText);
      showToast('Summary copied to clipboard.');
    } catch {
      showToast('Could not copy summary.');
    }
  });

  insertSummaryBtn.addEventListener('click', () => {
    if (!latestSummaryText) return;
    pushUndoSnapshot();
    transcriptBox.value = `${transcriptBox.value.trimEnd()}\n\n--- Summary ---\n${latestSummaryText}`;
    hasUnsavedChanges = true;
    updateCounts();
    updateSaveBadge();
    saveAutoDraft();
    showToast('Summary added to transcript.');
  });

  copyBtn.addEventListener('click', async () => {
    const text = transcriptBox.value;
    if (!text.trim()) {
      showToast('Nothing to copy yet.');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('Transcript copied to clipboard.');
    } catch (err) {
      transcriptBox.select();
      document.execCommand('copy');
      showToast('Transcript copied to clipboard.');
    }
  });

  downloadTxtBtn.addEventListener('click', () => {
    const text = transcriptBox.value;
    if (!text.trim()) {
      showToast('Write or dictate some text before downloading.');
      return;
    }
    const title = transcriptTitle.value.trim() || 'VaakLipi Transcript';
    downloadTextFile(title, text);
    showToast('Downloaded .txt file.');
  });

  downloadPdfBtn.addEventListener('click', () => {
    const text = transcriptBox.value;
    if (!text.trim()) {
      showToast('Write or dictate some text before downloading.');
      return;
    }
    const title = transcriptTitle.value.trim() || 'VaakLipi Transcript';
    const langLabel = languageSelect.options[languageSelect.selectedIndex].text;
    const metaLine = `${new Date().toLocaleDateString('en-IN')}  ·  ${langLabel}  ·  ${wordCountEl.textContent} words`;
    downloadPdfFile(title, text, metaLine);
    showToast('Downloaded .pdf file.');
  });

  downloadSrtBtn.addEventListener('click', () => {
    const text = transcriptBox.value;
    if (!text.trim() && !mediaSegments.length) {
      showToast('Record or transcribe some text before downloading .srt.');
      return;
    }
    const title = transcriptTitle.value.trim() || 'VaakLipi Subtitles';
    downloadSrtFile(title, mediaSegments, text);
    showToast('Downloaded .srt subtitle file.');
  });

  function resetWorkspace() {
    stopRecording();
    currentTranscriptId = null;
    transcriptTitle.value = '';
    transcriptBox.value = '';
    elapsedSeconds = 0;
    lastTimestampAt = -1;
    timerDisplayEl.textContent = '00:00';
    hasUnsavedChanges = false;
    selectedMediaFile = null;
    if (mediaObjectUrl) {
      URL.revokeObjectURL(mediaObjectUrl);
      mediaObjectUrl = null;
    }
    mediaFileInput.value = '';
    mediaPreviewBox.classList.add('hidden');
    audioPreview.removeAttribute('src');
    videoPreview.removeAttribute('src');
    transcribeFileBtn.disabled = true;
    clearSyncedSegments();
    undoStack = [];
    if (undoEditBtn) undoEditBtn.disabled = true;
    if (smartSummaryCard) smartSummaryCard.classList.add('hidden');
    localStorage.removeItem(AUTOSAVE_KEY);
    transcribeStatus.textContent = 'Runs locally on your device with no paid API.';
    updateCounts();
    updateSaveBadge();
    if (window.history.replaceState) {
      window.history.replaceState({}, '', '/recorder.html');
    }
  }

  clearBtn.addEventListener('click', () => {
    if (!transcriptBox.value.trim() && !transcriptTitle.value.trim()) {
      resetWorkspace();
      return;
    }
    if (window.confirm('Clear the current transcript and reset the recording timer?')) {
      resetWorkspace();
      showToast('Transcript cleared.');
    }
  });

  newNoteBtn.addEventListener('click', () => {
    if (hasUnsavedChanges && transcriptBox.value.trim()) {
      if (!window.confirm('Start a fresh transcript? Any unsaved changes will be cleared.')) {
        return;
      }
    }
    resetWorkspace();
    showToast('Ready for a new transcript.');
  });

  async function saveTranscript() {
    const content = transcriptBox.value;
    if (!content.trim()) {
      showToast('Please record or type some text before saving.');
      return;
    }

    const defaultTitle = `Transcript - ${new Date().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })}`;
    const title = transcriptTitle.value.trim() || defaultTitle;
    transcriptTitle.value = title;

    saveBtn.disabled = true;
    try {
      const endpoint = currentTranscriptId
        ? `/api/transcripts/${currentTranscriptId}`
        : '/api/transcripts';
      const method = currentTranscriptId ? 'PUT' : 'POST';

      const response = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          content,
          language: languageSelect.value,
          duration_seconds: elapsedSeconds,
        }),
      });

      if (response.status === 401) {
        sessionStorage.setItem(
          'vaaklipi-pending-draft',
          JSON.stringify({
            title,
            content,
            language: languageSelect.value,
            duration_seconds: elapsedSeconds,
          })
        );
        showMicError(
          '<strong>Sign In Required to Save:</strong> Your draft has been preserved. <a href="/login.html?next=%2Frecorder.html" style="text-decoration: underline; font-weight: 600;">Sign in</a> or <a href="/signup.html?next=%2Frecorder.html" style="text-decoration: underline; font-weight: 600;">create an account</a> to save this transcript to your history.'
        );
        showToast('Sign in to save your transcript.');
        return;
      }

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to save transcript.');
      }

      currentTranscriptId = data.transcript.id;
      hasUnsavedChanges = false;
      localStorage.removeItem(AUTOSAVE_KEY);
      updateSaveBadge();
      showToast('Transcript saved to history.');
    } catch (err) {
      showToast(err.message || 'Could not reach server. Is npm start running?');
    } finally {
      saveBtn.disabled = false;
    }
  }

  saveBtn.addEventListener('click', saveTranscript);

  function restorePendingDraft() {
    const raw = sessionStorage.getItem('vaaklipi-pending-draft') || localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return;
    const fromSession = Boolean(sessionStorage.getItem('vaaklipi-pending-draft'));
    try {
      const draft = JSON.parse(raw);
      if (fromSession) {
        sessionStorage.removeItem('vaaklipi-pending-draft');
      }
      if (draft && draft.content) {
        transcriptTitle.value = draft.title || '';
        transcriptBox.value = draft.content;
        elapsedSeconds = draft.duration_seconds || 0;
        timerDisplayEl.textContent = formatDuration(elapsedSeconds);
        if (draft.language && Array.from(languageSelect.options).some((opt) => opt.value === draft.language)) {
          languageSelect.value = draft.language;
        }
        hasUnsavedChanges = true;
        updateCounts();
        updateSaveBadge();
        showToast(fromSession ? 'Restored your unsaved draft. Click Save Transcript to store it.' : 'Recovered your last unsaved draft.');
      }
    } catch {
      sessionStorage.removeItem('vaaklipi-pending-draft');
      localStorage.removeItem(AUTOSAVE_KEY);
    }
  }

  // Load an existing transcript if opened via /recorder.html?id=...
  async function loadTranscriptFromQuery() {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    if (!id) {
      restorePendingDraft();
      return;
    }

    try {
      const response = await fetch(`/api/transcripts/${encodeURIComponent(id)}`);
      if (response.status === 401) {
        showToast('Please sign in to open saved transcripts.');
        return;
      }
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Transcript not found.');
      }

      const item = data.transcript;
      currentTranscriptId = item.id;
      transcriptTitle.value = item.title;
      transcriptBox.value = item.content;
      elapsedSeconds = item.duration_seconds || 0;
      timerDisplayEl.textContent = formatDuration(elapsedSeconds);

      if (item.language && Array.from(languageSelect.options).some((opt) => opt.value === item.language)) {
        languageSelect.value = item.language;
      }

      hasUnsavedChanges = false;
      updateCounts();
      updateSaveBadge();
    } catch (err) {
      showToast(err.message || 'Could not load transcript.');
    }
  }

  // Check browser Speech API support on load
  if (!SpeechRecognition) {
    compatBanner.classList.remove('hidden');
    micBtn.disabled = true;
    micStatusText.textContent = 'Speech API unavailable';
  }

  updateCounts();
  updateUiState();
  updateSaveBadge();
  loadTranscriptFromQuery();
});
