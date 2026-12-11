const path = require('path');
const express = require('express');
const { requireAuth } = require('./auth');

const router = express.Router();

// Map BCP-47 speech language codes from the UI to Whisper language names
const WHISPER_LANGUAGES = {
  'en-IN': 'english',
  'en-US': 'english',
  'en-GB': 'english',
  'hi-IN': 'hindi',
  'mr-IN': 'marathi',
  'ta-IN': 'tamil',
  'te-IN': 'telugu',
  'bn-IN': 'bengali',
  'es-ES': 'spanish',
  'fr-FR': 'french',
};

const ENGLISH_CODES = new Set(['en-IN', 'en-US', 'en-GB']);
const SAMPLE_RATE = 16000;
const WINDOW_SECONDS = 30;
const WINDOW_SAMPLES = SAMPLE_RATE * WINDOW_SECONDS;

const transcriberCache = {};

// Lazily load and reuse Whisper Base models (English-only for English, multilingual for others)
async function getTranscriber(isEnglish) {
  const modelId = isEnglish ? 'Xenova/whisper-base.en' : 'Xenova/whisper-base';

  if (!transcriberCache[modelId]) {
    transcriberCache[modelId] = (async () => {
      const { pipeline, env } = await import('@huggingface/transformers');
      env.cacheDir = path.join(__dirname, '..', 'models');
      return pipeline('automatic-speech-recognition', modelId, {
        dtype: 'q8',
      });
    })().catch((err) => {
      delete transcriberCache[modelId];
      throw err;
    });
  }

  return transcriberCache[modelId];
}

// Warm the default English model in the background on server startup
function warmDefaultModel() {
  getTranscriber(true)
    .then(() => console.log('[transcribe] Default speech model ready (whisper-base.en).'))
    .catch(() => {
      // Ignore startup warmup failures (e.g., if offline before first download)
    });
}

// Skip silent windows and gently boost quiet audio for better accuracy
function prepareWindowAudio(slice) {
  let peak = 0;
  for (let i = 0; i < slice.length; i += 1) {
    const abs = Math.abs(slice[i]);
    if (abs > peak) peak = abs;
  }

  if (peak < 0.004) {
    return null; // Effectively silence
  }

  if (peak < 0.25) {
    const gain = 0.5 / peak;
    const boosted = new Float32Array(slice.length);
    for (let i = 0; i < slice.length; i += 1) {
      boosted[i] = Math.max(-1, Math.min(1, slice[i] * gain));
    }
    return boosted;
  }

  return slice;
}

function extractSegments(result, offsetSeconds, windowDurationSeconds) {
  if (!Array.isArray(result && result.chunks)) {
    return [];
  }

  return result.chunks
    .map((chunk) => {
      const relStart = Array.isArray(chunk.timestamp) && chunk.timestamp[0] != null
        ? Math.max(0, chunk.timestamp[0])
        : 0;
      const relEnd = Array.isArray(chunk.timestamp) && chunk.timestamp[1] != null
        ? Math.max(relStart, chunk.timestamp[1])
        : windowDurationSeconds;
      return {
        start: Math.round(offsetSeconds + relStart),
        end: Math.round(offsetSeconds + relEnd),
        text: (chunk.text || '').trim(),
      };
    })
    .filter((seg) => seg.text.length > 0);
}

// POST /api/transcribe?language=en-IN&stream=1
// Expects raw 16kHz mono 16-bit signed PCM bytes decoded by the browser (requires login)
router.post(
  '/',
  requireAuth,
  express.raw({ type: 'application/octet-stream', limit: '120mb' }),
  async (req, res, next) => {
    try {
      if (!Buffer.isBuffer(req.body) || req.body.length < 3200) {
        return res.status(400).json({ error: 'Audio is empty or too short to transcribe.' });
      }

      const byteLength = req.body.length - (req.body.length % 2);
      const sampleCount = byteLength / 2;
      const pcm16 = new Int16Array(req.body.buffer, req.body.byteOffset, sampleCount);
      const audioFloat32 = new Float32Array(sampleCount);

      for (let i = 0; i < sampleCount; i += 1) {
        audioFloat32[i] = pcm16[i] / 32768.0;
      }

      const langCode = typeof req.query.language === 'string' ? req.query.language : 'en-IN';
      const isEnglish = ENGLISH_CODES.has(langCode);
      const whisperLang = WHISPER_LANGUAGES[langCode] || 'english';
      const durationSeconds = Math.round(sampleCount / SAMPLE_RATE);
      const shouldStream = req.query.stream === '1';

      console.log(
        `[transcribe] Processing ${durationSeconds}s audio (${langCode}, model=${isEnglish ? 'whisper-base.en' : 'whisper-base'})`
      );

      const transcriber = await getTranscriber(isEnglish);
      const totalWindows = Math.max(1, Math.ceil(sampleCount / WINDOW_SAMPLES));

      if (shouldStream) {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.flushHeaders();
      }

      const allTextParts = [];
      const allSegments = [];

      for (let w = 0; w < totalWindows; w += 1) {
        const startSample = w * WINDOW_SAMPLES;
        const endSample = Math.min(sampleCount, startSample + WINDOW_SAMPLES);
        const offsetSeconds = startSample / SAMPLE_RATE;
        const windowDuration = (endSample - startSample) / SAMPLE_RATE;

        const rawSlice = audioFloat32.subarray(startSample, endSample);
        const prepared = prepareWindowAudio(rawSlice);

        let chunkText = '';
        let chunkSegments = [];

        if (prepared) {
          const options = isEnglish
            ? { return_timestamps: true }
            : { language: whisperLang, task: 'transcribe', return_timestamps: true };

          const result = await transcriber(prepared, options);
          chunkText = (result && result.text ? result.text : '').trim();
          chunkSegments = extractSegments(result, offsetSeconds, windowDuration);

          if (chunkText) {
            allTextParts.push(chunkText);
          }
          allSegments.push(...chunkSegments);
        }

        if (shouldStream) {
          const percent = Math.round(((w + 1) / totalWindows) * 100);
          res.write(
            `${JSON.stringify({
              type: 'chunk',
              window: w + 1,
              totalWindows,
              percent,
              text: chunkText,
              segments: chunkSegments,
            })}\n`
          );
        }
      }

      const fullText = allTextParts.join(' ').trim();
      console.log(`[transcribe] Done (${fullText.length} chars, ${allSegments.length} segments)`);

      if (shouldStream) {
        res.write(
          `${JSON.stringify({
            type: 'done',
            text: fullText,
            segments: allSegments,
            language: langCode,
            duration_seconds: durationSeconds,
          })}\n`
        );
        return res.end();
      }

      res.json({
        text: fullText,
        segments: allSegments,
        language: langCode,
        duration_seconds: durationSeconds,
      });
    } catch (err) {
      console.error('[transcribe] Error:', err);
      const message =
        err && /fetch|ENOTFOUND|network/i.test(err.message || '')
          ? 'Could not download the local speech model. Connect to the internet once to cache it, then it works offline.'
          : 'Failed to transcribe this audio.';

      if (res.headersSent) {
        res.write(`${JSON.stringify({ type: 'error', error: message })}\n`);
        return res.end();
      }

      if (err && /fetch|ENOTFOUND|network/i.test(err.message || '')) {
        return res.status(503).json({ error: message });
      }
      next(err);
    }
  }
);

router.warmDefaultModel = warmDefaultModel;

module.exports = router;
