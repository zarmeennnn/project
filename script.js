/* ===== Guide config: edit these ===== */
const CONFIG = {
  NAME: "Zarmeen Noman",
  ROLE: "front-end web developer",
  VOICE_FILE: window.VOICE_DATA || "voice/intro.mp3",   // voice-data.js holds the MP3 built in; falls back to the file      // one MP3 for the whole tour, e.g. "intro.mp3"
  VOICE_DIR: "",       // or a folder of one MP3 per line: "voice" plays voice/001.mp3, 002.mp3 … in SCRIPT order
  RATE: 0.97,          // speech speed (1 = normal)
  PITCH: 1.12,         // a little warm and bright
  STORAGE_KEY: "zn-guide"
};

/* One line per stop. `spot` matches a data-spot on the page (p0..p3 are project cards).
   With VOICE_FILE, add `at` (seconds into the MP3) to each line; without it the lines share the audio length by word count. */
const SCRIPT = [
  { at: 0, spot: "home",     text: `Hi, I'm ${CONFIG.NAME}, a ${CONFIG.ROLE}. Welcome to my portfolio!` },
  { at: 4.2, spot: "about",    text: "I'm a passionate website developer. I love building clean, modern layouts, and I'm learning back-end development so I can build complete websites." },
  { at: 15.1, spot: "skills",   text: "My core strengths are HTML, CSS and JavaScript, and I'm starting out with PHP too." },
  { at: 23.1, spot: "projects", text: "Now let me show you a few things I've built." },
  { at: 25.7, spot: "p0",       text: "AgreementForge is a platform for digital agreements, NDAs and revenue-sharing workflows." },
  { at: 32.1, spot: "p1",       text: "This e-learning landing page shows online courses and AI-powered English learning." },
  { at: 37.6, spot: "p2",       text: "Here's a fashion online store, with products, collections and special offers." },
  { at: 42.7, spot: "p3",       text: "And the Panaverse website, built with Tailwind, is all about Web 3.0, AI and the metaverse." },
  { at: 49.9, spot: "contact",  text: "If you'd like to work together, say hello below!" }
];

/* ===== Engine ===== */
{
  const $ = id => document.getElementById(id);
  const guide = $("guide"), cap = $("cap"), girl = $("girl"), charBtn = $("gChar");
  const btnPause = $("gPause"), btnMute = $("gMute");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
  const store = {
    get() { try { return localStorage.getItem(CONFIG.STORAGE_KEY); } catch (e) { return null; } },
    set(v) { try { localStorage.setItem(CONFIG.STORAGE_KEY, v); } catch (e) {} }
  };

  let idx = 0, playing = false, paused = false, muted = false, manual = false;
  let lineAudio = null;
  let token = 0, timers = [], lipTimer = null, audio = null, audioOk = !!CONFIG.VOICE_FILE;
  const lineFail = new Set();
  let voice = null, curSpot = null, endTimer = null;

  /* --- voice choice --- */
  const pickVoice = () => {
    if (!synth) return;
    const vs = synth.getVoices();
    const en = vs.filter(v => /^en/i.test(v.lang));
    const fem = /female|samantha|victoria|karen|moira|tessa|fiona|zira|susan|aria|jenny|libby|sonia|natasha|serena|allison|ava|google uk english female|google us english/i;
    voice = en.find(v => fem.test(v.name)) || en[0] || null;
  };
  if (synth) { pickVoice(); synth.addEventListener?.("voiceschanged", pickVoice); }

  /* --- face --- */
  const setMouth = m => girl.dataset.m = m;
  const talking = on => {
    clearInterval(lipTimer); setMouth(0);
    if (!on || reduce) return;
    let last = 0;
    lipTimer = setInterval(() => {
      let m; do { m = 1 + Math.floor(Math.random() * 3); } while (m === last);
      last = m; setMouth(Math.random() < .15 ? 0 : m);
    }, 115);
  };
  const blinkLoop = () => {
    if (reduce) return;
    setTimeout(() => {
      girl.classList.add("blink");
      setTimeout(() => girl.classList.remove("blink"), 140);
      blinkLoop();
    }, 3000 + Math.random() * 2000);
  };
  blinkLoop();
  const wave = () => {
    if (reduce) return;
    girl.classList.add("waving");
    setTimeout(() => girl.classList.remove("waving"), 2000);
  };
  const happy = on => girl.classList.toggle("happy", on);

  /* --- captions --- */
  let words = [];
  const setCaption = text => {
    cap.textContent = "";
    words = [];
    let pos = 0;
    text.split(/(\s+)/).forEach(part => {
      if (!part) return;
      if (/^\s+$/.test(part)) { cap.append(part); pos += part.length; return; }
      const s = document.createElement("span");
      s.className = "w"; s.textContent = part; s.dataset.i = pos;
      cap.append(s); words.push(s); pos += part.length;
    });
  };
  const lightTo = ci => words.forEach(w => w.classList.toggle("on", +w.dataset.i <= ci));
  const lightAll = () => words.forEach(w => w.classList.add("on"));

  /* --- page sync --- */
  const spotEl = s => document.querySelector(`[data-spot="${s}"]`);
  const highlight = s => document.querySelectorAll(".proj").forEach(p => p.classList.toggle("hl", p.dataset.spot === s));
  let autoScrollUntil = 0;
  const scrollToSpot = s => {
    const el = spotEl(s); if (!el) return;
    autoScrollUntil = Date.now() + 1200;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: /^p\d/.test(s) ? "center" : "start" });
  };

  /* --- timers --- */
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const clearAll = () => { timers.forEach(clearTimeout); timers = []; };
  const stopSound = () => { token++; clearAll(); if (synth) synth.cancel(); if (lineAudio) { lineAudio.pause(); lineAudio = null; } talking(false); };

  /* --- speaking one line (TTS or captions only) --- */
  const speak = (text, done) => {
    const my = token;
    let finished = false;
    const finish = () => { if (finished || my !== token) return; finished = true; talking(false); lightAll(); done(); };
    const n = text.split(/\s+/).length;
    if (CONFIG.VOICE_DIR && !muted && !lineFail.has(idx)) {
      const a = lineAudio = new Audio(`${CONFIG.VOICE_DIR}/${String(idx + 1).padStart(3, "0")}.mp3`);
      const myIdx = idx;
      a.addEventListener("playing", () => my === token && talking(true));
      a.addEventListener("timeupdate", () => my === token && a.duration && lightTo(Math.floor(a.currentTime / a.duration * text.length)));
      a.addEventListener("ended", finish);
      const fail = () => { if (my !== token) return; lineFail.add(myIdx); lineAudio = null; speak(text, done); };
      a.addEventListener("error", fail);
      a.play().catch(fail);
      return;
    }
    if (muted || !synth) {
      talking(true);
      const per = 330;
      words.forEach((w, i) => later(() => my === token && w.classList.add("on"), i * per));
      later(finish, Math.max(1800, n * per + 500));
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = "en-US";
    u.rate = CONFIG.RATE; u.pitch = CONFIG.PITCH;
    u.onstart = () => my === token && talking(true);
    u.onboundary = e => my === token && lightTo(e.charIndex);
    u.onend = finish;
    u.onerror = finish;
    synth.cancel();
    synth.speak(u);
    if (!reduce) talking(true);
    later(finish, Math.max(5000, n * 650));   // safety net if the browser never fires onend
  };

  const playLine = i => {
    stopSound();
    clearTimeout(endTimer); happy(false);
    idx = i; paused = false; playing = true; syncButtons();
    const line = SCRIPT[i];
    setCaption(line.text);
    highlight(line.spot);
    if (!manual) scrollToSpot(line.spot);
    if (audio) { seekAudio(i); return; }
    speak(line.text, afterLine);
  };

  const afterLine = () => {
    const line = SCRIPT[idx];
    if (manual) { if (line.spot === "contact") finish(); return; }  // wait for the next section the visitor scrolls to
    if (idx + 1 < SCRIPT.length) later(() => playLine(idx + 1), 350);
    else finish();
  };

  const finish = () => {
    stopSound();
    if (audio) audio.pause();
    playing = false; paused = false; manual = false;
    highlight(null);
    setCaption("Thanks for visiting! Press Replay to hear it again.");
    lightAll();
    happy(true);
    endTimer = setTimeout(() => happy(false), 3500);
    store.set("seen");
    syncButtons();
  };

  /* --- MP3 mode --- */
  let audioTimes = null;
  const buildTimes = () => {
    if (SCRIPT.every(l => typeof l.at === "number")) return SCRIPT.map(l => l.at);
    const counts = SCRIPT.map(l => l.text.split(/\s+/).length), total = counts.reduce((a, b) => a + b, 0);
    let acc = 0;
    return counts.map(c => { const t = acc / total * (audio.duration || 0); acc += c; return t; });
  };
  const lineAt = t => { let k = 0; audioTimes.forEach((s, i) => { if (t >= s) k = i; }); return k; };
  const seekAudio = i => {
    if (!audioTimes) audioTimes = buildTimes();
    audio.currentTime = audioTimes[i] || 0;
    audio.muted = muted;
    audio.play().catch(() => { audio = null; audioOk = false; speak(SCRIPT[i].text, afterLine); });
  };
  const setupAudio = () => new Promise(res => {
    if (!audioOk) return res(false);
    const giveUp = setTimeout(() => { audio = null; audioOk = false; res(false); }, 6000);
    const ok = () => { clearTimeout(giveUp); res(true); };
    audio = new Audio(CONFIG.VOICE_FILE);
    audio.preload = "auto";
    audio.addEventListener("loadedmetadata", () => { audioTimes = buildTimes(); ok(); }, { once: true });
    audio.addEventListener("error", () => { clearTimeout(giveUp); audio = null; audioOk = false; res(false); }, { once: true });
    audio.addEventListener("play", () => talking(true));
    audio.addEventListener("pause", () => talking(false));
    audio.addEventListener("ended", finish);
    audio.addEventListener("timeupdate", () => {
      if (!audioTimes || audio.paused) return;
      const k = lineAt(audio.currentTime);
      if (k !== idx) {
        if (manual) { audio.pause(); if (SCRIPT[idx].spot === "contact") finish(); return; }
        idx = k; setCaption(SCRIPT[k].text); highlight(SCRIPT[k].spot); scrollToSpot(SCRIPT[k].spot);
      }
      const span = (audioTimes[k + 1] ?? audio.duration) - audioTimes[k];
      const frac = span > 0 ? (audio.currentTime - audioTimes[k]) / span : 1;
      lightTo(Math.floor(frac * SCRIPT[k].text.length));
    });
    audio.load();
  });

  /* --- controls --- */
  const syncButtons = () => {
    btnPause.textContent = paused ? "Resume" : "Pause";
    btnPause.disabled = !playing && !paused;
    $("gSkip").disabled = !playing;
    btnMute.textContent = muted ? "Unmute" : "Mute";
    btnMute.setAttribute("aria-pressed", muted);
    $("gSkipIntro").hidden = !playing;
  };
  const open = on => { guide.classList.toggle("open", on); charBtn.setAttribute("aria-expanded", on); };

  const start = async () => {
    guide.hidden = false; open(true);
    store.set("seen");
    manual = false; happy(false);
    if (audioOk && !audio) {
      setCaption("Loading my voice…");
      const ready = setupAudio();          // creates the Audio right away, inside the click
      if (audio) audio.play().catch(() => {});   // start it during the click so the browser allows sound
      await ready;
    }
    wave();
    playLine(0);
  };

  $("meetBtn").addEventListener("click", start);
  btnPause.addEventListener("click", () => {
    if (paused) { paused = false; if (audio) { audio.play(); syncButtons(); } else playLine(idx); return; }
    paused = true; stopSound(); if (audio) audio.pause(); syncButtons();
  });
  $("gSkip").addEventListener("click", () => {
    manual = false;
    if (idx + 1 < SCRIPT.length) playLine(idx + 1); else finish();
  });
  $("gReplay").addEventListener("click", () => { manual = false; wave(); playLine(0); });
  btnMute.addEventListener("click", () => {
    muted = !muted; syncButtons();
    if (audio) { audio.muted = muted; return; }
    if (playing && !paused) playLine(idx);   // restart this line with or without voice
  });
  $("gSkipIntro").addEventListener("click", finish);
  $("gClose").addEventListener("click", () => {
    stopSound(); if (audio) audio.pause();
    playing = false; paused = false; highlight(null);
    guide.hidden = true; store.set("closed"); syncButtons();
    $("meetBtn").focus();
  });
  charBtn.addEventListener("click", () => open(!guide.classList.contains("open")));

  /* --- scroll sync: visitor takes over --- */
  const takeOver = () => { if (playing && Date.now() > autoScrollUntil) manual = true; };
  addEventListener("wheel", takeOver, { passive: true });
  addEventListener("touchmove", takeOver, { passive: true });
  addEventListener("keydown", e => { if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(e.key) && !e.target.closest("button,a,input,textarea")) takeOver(); });

  const inView = new Set();
  let spotTimer = null;
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => e.isIntersecting ? inView.add(e.target.dataset.spot) : inView.delete(e.target.dataset.spot));
    const list = [...inView];
    const s = list.find(x => /^p\d/.test(x)) || list[0];
    if (!s || s === curSpot) return;
    curSpot = s;
    clearTimeout(spotTimer);
    spotTimer = setTimeout(() => {
      if (!manual || !playing || paused) return;
      const k = SCRIPT.findIndex(l => l.spot === curSpot);
      if (k >= 0 && SCRIPT[idx].spot !== curSpot) playLine(k);
    }, 700);
  }, { rootMargin: "-45% 0px -45% 0px" });
  document.querySelectorAll("[data-spot]").forEach(el => io.observe(el));

  /* --- stop talking when the page goes away --- */
  const silence = () => { stopSound(); if (audio) audio.pause(); };
  addEventListener("pagehide", silence);
  addEventListener("beforeunload", silence);

  /* --- hero copy of the character --- */
  const face = document.querySelector(".avatar .face");
  if (face) {
    const copy = girl.cloneNode(true);
    copy.removeAttribute("id");
    copy.querySelector("#arm")?.remove();
    face.replaceWith(copy);
    copy.classList.add("hero-girl");
  }

  /* --- first state --- */
  open(false);   // she waits folded (character only) until "Meet me" or a tap on her opens the bubble
  setCaption(cap.textContent); lightAll();
  syncButtons();
}
