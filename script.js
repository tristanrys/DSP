// ===== LANGUAGE CODE MAPS =====
const myMemoryLangMap = {
  'ko-KR': 'ko',
  'zh-CN': 'zh',
  'ja-JP': 'ja',
  'tl-PH': 'tl',
  'en-US': 'en',
  '':      'en'
};

const lingvaLangMap = {
  'ko-KR': 'ko',
  'zh-CN': 'zh',
  'ja-JP': 'ja',
  'tl-PH': 'tl',
  'en-US': 'en',
  '':      'en'
};

// Multiple Lingva public instances (fallback if one is down)
const LINGVA_INSTANCES = [
  'https://lingva.ml',
  'https://lingva.thedaviddelta.com',
  'https://translate.plausibility.cloud'
];

// ===== GENERATE WAVEFORM BARS =====
function makeBars(containerId, count = 80) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const bar = document.createElement('div');
    bar.className = 'bar';
    container.appendChild(bar);
  }
}

makeBars('tts-bars');
makeBars('stt-bars');

// ===== SCREEN NAVIGATION =====
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(name).classList.add('active');
}

// ===== ANIMATE WAVEFORM BARS =====
function animateBars(containerId, on) {
  document.querySelectorAll('#' + containerId + ' .bar').forEach(bar => {
    if (on) bar.classList.add('animating');
    else bar.classList.remove('animating');
  });
}

// ===== LINGVA TRANSLATE (Google Translate mirror) =====
async function translateWithLingva(text, fromLang, toLang) {
  const from = lingvaLangMap[fromLang] || 'en';
  const to   = lingvaLangMap[toLang]   || 'en';

  if (from === to) return text;

  // Try each Lingva instance until one works
  for (const instance of LINGVA_INSTANCES) {
    try {
      const url      = `${instance}/api/v1/${from}/${to}/${encodeURIComponent(text)}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });

      if (!response.ok) continue;

      const data = await response.json();
      if (data && data.translation) {
        return data.translation;
      }
    } catch (err) {
      // This instance failed, try the next one
      console.warn(`Lingva instance ${instance} failed:`, err.message);
    }
  }

  throw new Error('All Lingva instances are unavailable. Please try again later.');
}

// ===== MYMEMORY FALLBACK =====
async function translateWithMyMemory(text, fromLang, toLang) {
  const from = myMemoryLangMap[fromLang] || 'en';
  const to   = myMemoryLangMap[toLang]   || 'en';

  if (from === to) return text;

  const url      = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${from}|${to}`;
  const response = await fetch(url);
  const data     = await response.json();

  if (data.responseStatus === 200) {
    return data.responseData.translatedText;
  } else {
    throw new Error(data.responseDetails || 'MyMemory translation failed');
  }
}

// ===== MAIN TRANSLATE (Lingva first, MyMemory as fallback) =====
async function translateText(text, fromLang, toLang) {
  try {
    return await translateWithLingva(text, fromLang, toLang);
  } catch (err) {
    console.warn('Lingva failed, falling back to MyMemory:', err.message);
    return await translateWithMyMemory(text, fromLang, toLang);
  }
}

// ===== TEXT TO SPEECH =====
// Flow: English input → translate to target language → speak
let ttsUtterance = null;

async function runTTS() {
  const text     = document.getElementById('tts-input').value.trim();
  const langCode = document.getElementById('tts-lang').value || '';
  const status   = document.getElementById('tts-status');

  if (!text) {
    status.textContent = 'Please enter some text first.';
    return;
  }

  if (!('speechSynthesis' in window)) {
    status.textContent = 'Text-to-Speech is not supported in this browser.';
    return;
  }

  // If English selected, speak directly
  if (!langCode || langCode === 'en-US') {
    speakText(text, 'en-US', status);
    return;
  }

  // Translate English → target language, then speak
  status.textContent = '🔄 Translating...';
  animateBars('tts-bars', true);

  try {
    const translated       = await translateText(text, 'en-US', langCode);
    status.textContent     = `📝 "${translated}"`;
    speakText(translated, langCode, status);
  } catch (err) {
    status.textContent = '⚠️ ' + err.message;
    animateBars('tts-bars', false);
  }
}

function speakText(text, lang, status) {
  window.speechSynthesis.cancel();

  ttsUtterance      = new SpeechSynthesisUtterance(text);
  ttsUtterance.lang = lang;

  ttsUtterance.onstart = () => {
    animateBars('tts-bars', true);
  };

  ttsUtterance.onend = () => {
    status.textContent = '✓ Done!';
    animateBars('tts-bars', false);
  };

  ttsUtterance.onerror = (e) => {
    status.textContent = '⚠️ Speech error: ' + e.error;
    animateBars('tts-bars', false);
  };

  window.speechSynthesis.speak(ttsUtterance);
}

// ===== SPEECH TO TEXT =====
// Flow: Speak in selected language → transcribe → translate to English
let recognition = null;
let isListening = false;

function runSTT() {
  const langCode = document.getElementById('stt-lang').value || 'en-US';
  const status   = document.getElementById('stt-status');
  const output   = document.getElementById('stt-output');

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    status.textContent = 'Speech Recognition is not supported in this browser.';
    return;
  }

  // Toggle off if already listening
  if (isListening) {
    recognition.stop();
    return;
  }

  recognition                 = new SpeechRecognition();
  recognition.lang            = langCode;
  recognition.interimResults  = true;
  recognition.maxAlternatives = 1;
  recognition.continuous      = false;

  recognition.onstart = () => {
    isListening        = true;
    status.textContent = '🎤 Listening... (speak now)';
    output.value       = '';
    animateBars('stt-bars', true);
  };

  recognition.onresult = (event) => {
    let transcript = '';
    for (let i = 0; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    output.value = transcript;
  };

  recognition.onend = async () => {
    isListening = false;
    animateBars('stt-bars', false);

    const transcript = output.value.trim();

    if (!transcript) {
      status.textContent = 'No speech detected. Try again.';
      return;
    }

    // If already English, no translation needed
    if (langCode === 'en-US') {
      status.textContent = '✓ Done!';
      return;
    }

    // Translate transcribed text → English
    status.textContent = '🔄 Translating to English...';
    try {
      const translated   = await translateText(transcript, langCode, 'en-US');
      output.value       = translated;
      status.textContent = '✓ Done!';
    } catch (err) {
      status.textContent = '⚠️ ' + err.message;
    }
  };

  recognition.onerror = (e) => {
    isListening = false;
    animateBars('stt-bars', false);
    status.textContent = e.error === 'not-allowed'
      ? 'Microphone access denied. Please allow microphone permissions.'
      : '⚠️ Error: ' + e.error;
  };

  recognition.start();
}