const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Locate frontend folder safely (supports ../frontend or ./frontend)
let frontendPath = path.join(__dirname, '..', 'frontend');
if (!fs.existsSync(path.join(frontendPath, 'index.html'))) {
  const altPath = path.join(__dirname, 'frontend');
  if (fs.existsSync(path.join(altPath, 'index.html'))) {
    frontendPath = altPath;
  } else {
    console.warn('WARNING: Could not find frontend/index.html at:', frontendPath);
  }
}

app.use(express.static(frontendPath));

const LANG_NAMES = {
  en: 'English',
  hi: 'Hindi',
  kn: 'Kannada',
  te: 'Telugu'
};

function offlineReply(lang = 'en', habits = {}) {
  const w = habits.water ?? 6;
  const s = habits.sleep ?? 7;
  const a = habits.activity ?? 30;
  if (lang === 'hi') {
    return `आपके आज के लॉग (${w} गिलास पानी, ${s} घंटे नींद, ${a} मिनट गतिविधि) के अनुसार: रोज़ 7-8 घंटे सोएं, 6-8 गिलास साफ पानी पिएं और रागी, दाल व हरी सब्ज़ियां खाएं। यह सामान्य स्वास्थ्य जानकारी है, रोग निदान नहीं। डॉक्टर या PHC से सलाह लें।`;
  }
  if (lang === 'kn') {
    return `ನಿಮ್ಮ ಇಂದಿನ ದಾಖಲೆ (${w} ಲೋಟ ನೀರು, ${s} ಗಂಟೆ ನಿದ್ರೆ, ${a} ನಿಮಿಷ ವ್ಯಾಯಾಮ) ಪ್ರಕಾರ: ಪ್ರತಿದಿನ 7-8 ಗಂಟೆ ನಿದ್ರೆ, 6-8 ಲೋಟ ನೀರು ಮತ್ತು ರಾಗಿ, ಬೇಳೆ, ಸೊಪ್ಪು ಸೇವಿಸಿ. ಇದು ಸಾಮಾನ್ಯ ಆರೋಗ್ಯ ಮಾಹಿತಿ ಮಾತ್ರ, ವೈದ್ಯಕೀಯ ರೋಗನಿರ್ಣಯವಲ್ಲ.`;
  }
  if (lang === 'te') {
    return `మీ నేటి లాగ్ (${w} గ్లాసుల నీరు, ${s} గంటల నిద్ర, ${a} నిమిషాల వ్యాయామం) ప్రకారం: ప్రతిరోజూ 7-8 గంటలు నిద్రపోండి, 6-8 గ్లాసుల నీరు త్రాగండి మరియు రాగి, పప్పులు, ఆకుకూరలు తినండి. ఇది సాధారణ ఆరోగ్య సమాచారం మాత్రమే, వైద్య నిర్ధారణ కాదు.`;
  }
  return `Based on your log (${w} glasses water, ${s}h sleep, ${a}m activity): aim for 7–8 hours of sleep, 6–8 glasses of clean water, 30 minutes of walking, and affordable local foods like ragi, dal, leafy greens, and buttermilk.\n\nDisclaimer: General lifestyle awareness only, not a medical diagnosis. Visit a doctor or Primary Health Centre (PHC) for medical advice.`;
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', aiConfigured: Boolean(GEMINI_API_KEY) });
});

app.post('/api/chat', async (req, res) => {
  const { message, language = 'en', habits = {} } = req.body || {};
  if (!message || !message.trim()) {
    return res.status(400).json({ error: 'Message is required.' });
  }

  if (!GEMINI_API_KEY) {
    return res.json({ reply: offlineReply(language, habits), source: 'fallback' });
  }

  const targetLang = LANG_NAMES[language] || 'English';
  const systemPrompt = [
    'You are BodyVerse Saathi, a warm, plain-language health and lifestyle guide for urban and rural families in India.',
    `Respond strictly in ${targetLang} using simple, clear everyday language.`,
    'Explain how water, sleep, food, physical activity, and stress affect the Brain, Heart, Lungs, Digestive System, and Muscles.',
    'Suggest affordable, locally available foods like ragi, millets, dal, drumstick leaves, buttermilk, and jaggery.',
    'NEVER diagnose diseases or prescribe medicines. Always remind the user to visit a doctor or Primary Health Centre (PHC) for medical concerns.'
  ].join(' ');

  const userContext = `Current Habits -> Water: ${habits.water ?? 6} glasses, Sleep: ${habits.sleep ?? 7}h, Activity: ${habits.activity ?? 30}m, Food: ${habits.food ?? 'balanced'}, Stress: ${habits.stress ?? 'low'}.`;

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: `${userContext}\nQuestion: ${message.trim()}` }] }]
      })
    });

    if (!response.ok) throw new Error(`Status ${response.status}`);
    const data = await response.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || offlineReply(language, habits);
    res.json({ reply, source: 'gemini' });
  } catch (err) {
    res.json({ reply: offlineReply(language, habits), source: 'fallback' });
  }
});

// Safe catch-all middleware (avoids Express '*' PathError)
app.use((req, res) => {
  const indexFile = path.join(frontendPath, 'index.html');
  if (fs.existsSync(indexFile)) {
    res.sendFile(indexFile);
  } else {
    res.status(404).send(`frontend/index.html not found. Expected at: ${indexFile}`);
  }
});

app.listen(PORT, () => {
  console.log(`BodyVerse running at http://localhost:${PORT}`);
  console.log(`Serving frontend from: ${frontendPath}`);
});