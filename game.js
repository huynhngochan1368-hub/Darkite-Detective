/* game.js */
(function(){
  function pickEl(){
    for (let i = 0; i < arguments.length; i++){
      const el = document.getElementById(arguments[i]);
      if (el) return el;
    }
    return null;
  }

  const canvas = pickEl("gameCanvas");
  if (!canvas || !window.Characters){
    console.error("Thiếu #gameCanvas hoặc characters.js chưa tải.");
    return;
  }

  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const stageWrap = pickEl("stageWrap");
  const elCaseTitle = pickEl("caseTitle");
  const elSceneTitle = pickEl("sceneTitle");
  const elRoomTabs = pickEl("roomTabs");
  const elInvSlots = pickEl("invSlots");
  const elDialogText = pickEl("dialogText");
  const elHintLine = pickEl("hintLine");
  const tooltip = pickEl("tooltip");

  const btnNextDialog = pickEl("btnNextDialog");
  const btnMagnifier = pickEl("btnMagnifier");
  const btnAccuse = pickEl("btnAccuse");
  const btnMenu = pickEl("btnMenu");
  const btnHUD = pickEl("btnHUD");
  const btnFullscreen = pickEl("btnFullscreen");

  const elOverlay = pickEl("overlay");
  const elOverlayTitle = pickEl("overlayTitle");
  const elOverlayBody = pickEl("overlayBody");
  const btnOverlayClose = pickEl("btnOverlayClose");

  const W = 320;
  const H = 180;
  canvas.width = W;
  canvas.height = H;

  const SAVE_KEY = "darkite_detective_campaign_v2";
  let scale = 4;

  const state = {
    caseIndex: 0,
    sceneId: "",
    flags: new Set(),
    inv: new Set(),
    selectedItem: null,
    dialogQueue: [],
    magnifierOn: false,
    hintInfo: null,
    hudVisible: true,
    hoverHotspot: null,
    frame: 0,
    mistakes: 0
  };

  function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }
  function hasAll(set, arr){ return arr.every(x => set.has(x)); }
  function hasNone(set, arr){ return arr.every(x => !set.has(x)); }
  function setToArr(set){ return Array.from(set.values()); }

  function hexToRgb(hex){
    const h = String(hex).replace("#", "");
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16)
    };
  }

  function rgba(hex, a){
    const c = hexToRgb(hex);
    return "rgba(" + c.r + "," + c.g + "," + c.b + "," + a + ")";
  }

  function hashStr(str){
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++){
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function makeRng(seed){
    let x = seed >>> 0;
    return function(){
      x ^= (x << 13) >>> 0;
      x ^= (x >>> 17) >>> 0;
      x ^= (x << 5) >>> 0;
      return (x >>> 0) / 4294967296;
    };
  }

  function escapeHtml(s){
    return String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function currentCase(){
    return CASES[state.caseIndex];
  }

  function currentScene(){
    return getScene(currentCase(), state.sceneId);
  }

  function fitCanvas(){
    const pad = 24;
    const top = (pickEl("topbar")?.offsetHeight || 54) + (pickEl("roomBar")?.offsetHeight || 46) + 18;
    const hud = state.hudVisible ? ((pickEl("hud")?.offsetHeight || 168) + 18) : 24;
    const usableW = window.innerWidth - pad * 2;
    const usableH = window.innerHeight - top - hud - pad;
    const s = Math.floor(Math.min(usableW / W, usableH / H));
    scale = clamp(s || 3, 2, 6);
    canvas.style.width = (W * scale) + "px";
    canvas.style.height = (H * scale) + "px";
  }

  window.addEventListener("resize", fitCanvas);
  document.addEventListener("fullscreenchange", fitCanvas);

  function rect(x, y, w, h, fill){
    ctx.fillStyle = fill;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function frameRect(x, y, w, h, border, fill){
    rect(x, y, w, h, border);
    rect(x + 2, y + 2, w - 4, h - 4, fill);
  }

  function line(x1, y1, x2, y2, stroke, width){
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width || 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5);
    ctx.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5);
    ctx.stroke();
  }

  function circle(x, y, r, fill){
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(Math.round(x), Math.round(y), r, 0, Math.PI * 2);
    ctx.fill();
  }

  function gradientRect(x, y, w, h, top, bottom){
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function scatter(seed, count, x0, y0, x1, y1, color, size){
    const rand = makeRng(hashStr(seed));
    const px = size || 1;
    for (let i = 0; i < count; i++){
      rect(
        x0 + Math.floor(rand() * (x1 - x0)),
        y0 + Math.floor(rand() * (y1 - y0)),
        px,
        px,
        color
      );
    }
  }

  function glowRect(x, y, w, h, color, alpha){
    const a = alpha == null ? 0.18 : alpha;
    rect(x - 2, y - 2, w + 4, h + 4, rgba(color, a * 0.22));
    rect(x - 1, y - 1, w + 2, h + 2, rgba(color, a * 0.45));
    rect(x, y, w, h, rgba(color, a));
  }

  function lampGlow(x, y, color, radius){
    glowRect(x - radius, y - 1, radius * 2, 4, color, 0.14);
    circle(x, y, 2, color);
  }

  function windowPane(x, y, w, h, accent, lit){
    frameRect(x, y, w, h, "rgba(15,21,34,.95)", lit ? rgba(accent, 0.26) : "rgba(10,18,28,.72)");
    line(x + w / 2, y + 2, x + w / 2, y + h - 2, "rgba(255,255,255,.10)");
    line(x + 2, y + h / 2, x + w - 2, y + h / 2, "rgba(255,255,255,.10)");
    if (lit){
      glowRect(x + 4, y + 4, w - 8, h - 8, accent, 0.16);
    }
  }

  function bookshelf(x, y, w, h, accent){
    frameRect(x, y, w, h, "#16161f", "#34241f");
    for (let yy = y + 10; yy < y + h - 6; yy += 12){
      rect(x + 4, yy, w - 8, 2, "rgba(255,255,255,.10)");
    }
    for (let xx = x + 6; xx < x + w - 8; xx += 8){
      rect(xx, y + 6, 4, h - 14, rgba(accent, 0.10 + ((xx / 7) % 2) * 0.05));
    }
  }

  function desk(x, y, w, h){
    frameRect(x, y, w, h, "#131722", "#3a2a23");
    rect(x + 8, y + 4, w - 16, 4, "rgba(255,255,255,.10)");
    rect(x + 12, y + h, 8, 8, "#221611");
    rect(x + w - 20, y + h, 8, 8, "#221611");
  }

  function portrait(x, y, w, h, accent){
    frameRect(x, y, w, h, "#5d4b2b", "#1a1c26");
    circle(x + w / 2, y + h / 2 - 6, 7, rgba(accent, 0.18));
    rect(x + w / 2 - 4, y + h / 2 + 2, 8, 10, "rgba(255,255,255,.10)");
  }

  function crate(x, y, w, h){
    frameRect(x, y, w, h, "#2a1c16", "#5b3f28");
    line(x + 4, y + 4, x + w - 4, y + h - 4, "rgba(255,255,255,.10)");
    line(x + w - 4, y + 4, x + 4, y + h - 4, "rgba(255,255,255,.10)");
  }

  function barrel(x, y){
    frameRect(x, y, 16, 22, "#1d1412", "#4f2f26");
    rect(x + 2, y + 6, 12, 2, "rgba(255,255,255,.12)");
    rect(x + 2, y + 14, 12, 2, "rgba(255,255,255,.10)");
  }

  function monitor(x, y, w, h, accent){
    frameRect(x, y, w, h, "#0f1118", "#1b2336");
    rect(x + 4, y + 4, w - 8, h - 8, rgba(accent, 0.20));
    rect(x + 6, y + 6, w - 12, 2, rgba(accent, 0.65));
  }

  function plant(x, y, accent){
    rect(x + 4, y + 12, 10, 8, "#463126");
    rect(x + 2, y, 4, 14, rgba(accent, 0.22));
    circle(x + 6, y + 6, 5, rgba(accent, 0.20));
    circle(x + 12, y + 5, 4, rgba(accent, 0.18));
    circle(x + 10, y + 11, 5, rgba(accent, 0.15));
  }

  function candelabra(x, y, color){
    rect(x, y + 10, 12, 2, "#62524a");
    rect(x + 5, y + 2, 2, 10, "#8c7a68");
    rect(x + 1, y + 5, 2, 7, "#8c7a68");
    rect(x + 9, y + 5, 2, 7, "#8c7a68");
    lampGlow(x + 2, y + 3, color, 5);
    lampGlow(x + 6, y, color, 6);
    lampGlow(x + 10, y + 3, color, 5);
  }

  function railTrack(y){
    rect(0, y, W, 3, "rgba(255,255,255,.10)");
    rect(0, y + 10, W, 3, "rgba(255,255,255,.08)");
    for (let x = 0; x < W; x += 16){
      rect(x + 2, y + 4, 8, 3, "rgba(64,46,32,.8)");
    }
  }

  function skyline(accent, frame, seedKey){
    const rand = makeRng(hashStr(seedKey));
    rect(0, 60, W, 70, "rgba(0,0,0,.20)");
    for (let x = 0; x < W; x += 16 + Math.floor(rand() * 10)){
      const w = 12 + Math.floor(rand() * 14);
      const h = 20 + Math.floor(rand() * 42);
      const y = 92 - h + Math.floor(rand() * 18);
      rect(x, y, w, h, "rgba(15,20,34,.82)");
      for (let yy = y + 4; yy < y + h - 4; yy += 8){
        for (let xx = x + 3; xx < x + w - 3; xx += 6){
          if (rand() > 0.45){
            rect(xx, yy, 2, 3, rgba(accent, 0.14 + rand() * 0.12));
          }
        }
      }
    }
    const flicker = 0.12 + 0.06 * Math.sin(frame / 10);
    rect(0, 128, W, 8, rgba(accent, flicker));
  }

  function drawRain(seedKey, frame, count, x0, x1, y0, y1, color){
    const rand = makeRng(hashStr(seedKey));
    for (let i = 0; i < count; i++){
      const x = x0 + Math.floor(rand() * (x1 - x0));
      const base = Math.floor(rand() * (y1 - y0));
      const y = y0 + ((base + frame * (2 + (i % 3))) % (y1 - y0));
      line(x, y, x - 2, y + 6, color);
    }
  }

  function drawSteam(seedKey, frame, count, x0, x1, y0, y1){
    const rand = makeRng(hashStr(seedKey));
    for (let i = 0; i < count; i++){
      const x = x0 + Math.floor(rand() * (x1 - x0));
      const drift = Math.sin((frame / 12) + i) * 2;
      const y = y0 + ((Math.floor(rand() * (y1 - y0)) - frame * 0.7) % (y1 - y0));
      circle(x + drift, y + (y < y0 ? y1 - y0 : 0), 2 + (i % 2), "rgba(255,255,255,.08)");
    }
  }

  function drawInteriorBase(opts){
    gradientRect(0, 0, W, 112, opts.wallTop, opts.wallBottom);
    gradientRect(0, 112, W, 68, opts.floorTop, opts.floorBottom);
    rect(0, 110, W, 2, "rgba(255,255,255,.08)");
    rect(0, 112, W, 1, rgba(opts.accent, 0.30));
    scatter(opts.seed + "_dust", 70, 0, 12, W, 108, "rgba(255,255,255,.03)", 1);
    for (let x = 0; x < W; x += 26){
      line(x, 112, x + 10, 180, "rgba(255,255,255,.02)");
    }
  }

  function drawExteriorBase(opts){
    gradientRect(0, 0, W, 84, opts.skyTop, opts.skyBottom);
    gradientRect(0, 84, W, 48, opts.midTop, opts.midBottom);
    gradientRect(0, 132, W, 48, opts.groundTop, opts.groundBottom);
    rect(0, 126, W, 2, "rgba(255,255,255,.07)");
    rect(0, 128, W, 1, rgba(opts.accent, 0.26));
    scatter(opts.seed + "_stars", 46, 0, 8, W, 84, "rgba(255,255,255,.06)", 1);
  }

  function drawMansion(variant, accent){
    drawInteriorBase({
      wallTop: "#162032",
      wallBottom: "#101722",
      floorTop: "#39251f",
      floorBottom: "#1b1310",
      accent: accent,
      seed: "mansion_" + variant
    });

    if (variant === "study"){
      windowPane(18, 16, 62, 64, accent, true);
      desk(126, 100, 78, 18);
      bookshelf(224, 28, 74, 82, accent);
      portrait(100, 26, 34, 46, accent);
      lampGlow(162, 86, accent, 14);
      rect(132, 88, 58, 8, "rgba(0,0,0,.18)");
      rect(118, 132, 88, 16, "rgba(255,255,255,.04)");
    } else if (variant === "gallery"){
      for (let x = 24; x < 300; x += 68){
        portrait(x, 26, 36, 54, accent);
        lampGlow(x + 18, 20, accent, 10);
      }
      rect(78, 116, 168, 26, rgba(accent, 0.10));
      line(86, 130, 236, 130, "rgba(255,255,255,.10)");
    } else if (variant === "library"){
      bookshelf(16, 24, 90, 84, accent);
      bookshelf(214, 24, 90, 84, accent);
      frameRect(126, 48, 68, 52, "#171219", "#33221c");
      rect(136, 96, 48, 12, rgba(accent, 0.08));
      line(120, 84, 138, 32, "rgba(255,255,255,.12)");
      line(124, 84, 142, 32, "rgba(255,255,255,.12)");
    } else {
      gradientRect(0, 0, W, 112, "#1a2230", "#11161f");
      rect(0, 0, W, 112, "rgba(255,255,255,.03)");
      for (let x = 0; x < W; x += 32){
        rect(x, 22, 2, 90, "rgba(255,255,255,.06)");
      }
      for (let i = 0; i < 8; i++){
        barrel(18 + i * 34, 100 + ((i % 2) * 6));
      }
      crate(228, 98, 58, 38);
      lampGlow(244, 54, accent, 20);
      scatter("mansion_cellar", 30, 0, 118, W, 170, "rgba(255,255,255,.03)", 2);
    }
  }

  function drawTheatre(variant, accent, frame){
    drawInteriorBase({
      wallTop: "#28142a",
      wallBottom: "#180d1d",
      floorTop: "#432625",
      floorBottom: "#21100f",
      accent: accent,
      seed: "theatre_" + variant
    });

    rect(0, 0, 20, 120, "rgba(88,12,24,.55)");
    rect(W - 20, 0, 20, 120, "rgba(88,12,24,.55)");
    rect(0, 20, W, 6, "rgba(255,255,255,.05)");
    if (variant === "lobby"){
      portrait(30, 28, 44, 56, accent);
      portrait(246, 28, 44, 56, accent);
      lampGlow(160, 24, "#ffcc66", 12);
      rect(108, 118, 104, 20, rgba(accent, 0.10));
      frameRect(132, 42, 56, 34, "#20131e", rgba(accent, 0.18));
    } else if (variant === "backstage"){
      for (let x = 34; x < 286; x += 30){
        line(x, 24, x - 6, 110, "rgba(255,255,255,.08)");
      }
      crate(34, 98, 54, 30);
      crate(236, 96, 58, 34);
      rect(120, 34, 80, 42, "rgba(0,0,0,.22)");
      lampGlow(160 + Math.sin(frame / 10) * 6, 54, accent, 16);
    } else if (variant === "dressing"){
      frameRect(30, 28, 96, 52, "#2a1b21", "rgba(255,255,255,.08)");
      for (let i = 0; i < 7; i++){
        lampGlow(42 + i * 12, 26, "#ffcf6d", 6);
      }
      rect(36, 90, 90, 20, "#4c3128");
      frameRect(212, 34, 76, 70, "#1d1016", "rgba(255,255,255,.06)");
      rect(224, 90, 52, 6, rgba(accent, 0.18));
    } else {
      gradientRect(0, 0, W, 112, "#162033", "#0f1620");
      rect(0, 112, W, 68, "#1a171d");
      skyline(accent, frame, "theatre_alley");
      crate(20, 110, 44, 28);
      crate(238, 104, 58, 34);
      rect(112, 72, 82, 18, rgba(accent, 0.20));
      drawRain("alley_rain", frame, 42, 0, W, 10, 176, "rgba(162,205,255,.18)");
    }
  }

  function drawClock(variant, accent, frame){
    if (variant === "square"){
      drawExteriorBase({
        skyTop: "#10172b",
        skyBottom: "#1a2232",
        midTop: "#172134",
        midBottom: "#101721",
        groundTop: "#28242a",
        groundBottom: "#1a161b",
        accent: accent,
        seed: "clock_square"
      });
      skyline(accent, frame, "clock_square_sky");
      frameRect(120, 22, 80, 106, "#1c202d", "#2a2e39");
      frameRect(136, 38, 48, 62, "#10141b", "#313746");
      circle(160, 62, 18, "rgba(255,255,255,.10)");
      circle(160, 62, 11, rgba(accent, 0.18));
      line(160, 62, 160, 50, "rgba(255,255,255,.65)");
      line(160, 62, 170, 70, "rgba(255,255,255,.65)");
      rect(0, 136, W, 44, "#201d22");
    } else if (variant === "workshop"){
      drawInteriorBase({
        wallTop: "#162234",
        wallBottom: "#0e1725",
        floorTop: "#3a2a22",
        floorBottom: "#1d1410",
        accent: accent,
        seed: "clock_workshop"
      });
      for (let i = 0; i < 4; i++){
        circle(48 + i * 52, 62, 16 - (i % 2) * 4, "rgba(255,255,255,.10)");
        circle(48 + i * 52, 62, 7, rgba(accent, 0.16));
      }
      desk(196, 96, 92, 18);
      rect(208, 82, 32, 6, "rgba(255,255,255,.08)");
    } else if (variant === "archive"){
      drawInteriorBase({
        wallTop: "#182234",
        wallBottom: "#0e1621",
        floorTop: "#34261d",
        floorBottom: "#1b130f",
        accent: accent,
        seed: "clock_archive"
      });
      bookshelf(24, 28, 84, 80, accent);
      bookshelf(212, 28, 84, 80, accent);
      frameRect(126, 34, 68, 50, "#101319", "rgba(255,255,255,.07)");
      line(134, 42, 182, 72, rgba(accent, 0.22));
      line(182, 42, 134, 72, rgba(accent, 0.22));
      rect(120, 112, 80, 24, "rgba(255,255,255,.04)");
    } else {
      drawInteriorBase({
        wallTop: "#101925",
        wallBottom: "#0a1019",
        floorTop: "#2d231d",
        floorBottom: "#18120f",
        accent: accent,
        seed: "clock_bell"
      });
      frameRect(116, 12, 88, 114, "#1a202d", "#2f3542");
      circle(160, 56, 24, "rgba(255,255,255,.08)");
      circle(160, 56, 12, rgba(accent, 0.18));
      line(160, 80, 160, 128, "rgba(255,255,255,.22)");
      line(128, 20, 160, 48, "rgba(255,255,255,.10)");
      line(192, 20, 160, 48, "rgba(255,255,255,.10)");
    }
  }

  function drawLighthouse(variant, accent, frame){
    if (variant === "dock"){
      drawExteriorBase({
        skyTop: "#091423",
        skyBottom: "#16263b",
        midTop: "#0b2030",
        midBottom: "#12374d",
        groundTop: "#1a2f3f",
        groundBottom: "#121b27",
        accent: accent,
        seed: "dock"
      });
      rect(0, 118, W, 20, "rgba(22,58,74,.55)");
      for (let i = 0; i < 7; i++){
        rect(24 + i * 42, 112, 6, 28, "#34261b");
        rect(18 + i * 42, 124, 28, 4, "#433125");
      }
      rect(236, 48, 36, 60, "#161d2d");
      rect(250, 16, 8, 32, "#222c41");
      lampGlow(254, 14, accent, 20);
      drawRain("dock_rain", frame, 56, 0, W, 8, 176, "rgba(173,216,255,.20)");
    } else if (variant === "hut"){
      drawInteriorBase({
        wallTop: "#122234",
        wallBottom: "#0c1522",
        floorTop: "#37261f",
        floorBottom: "#1e1511",
        accent: accent,
        seed: "hut"
      });
      desk(34, 96, 84, 18);
      frameRect(24, 36, 66, 44, "#16181f", "rgba(255,255,255,.08)");
      line(34, 42, 76, 62, rgba(accent, 0.25));
      frameRect(214, 30, 72, 76, "#181c24", "rgba(255,255,255,.05)");
      rect(228, 42, 12, 52, "rgba(255,255,255,.08)");
    } else if (variant === "signal"){
      drawInteriorBase({
        wallTop: "#112133",
        wallBottom: "#0d1824",
        floorTop: "#30231c",
        floorBottom: "#17110e",
        accent: accent,
        seed: "signal"
      });
      monitor(34, 40, 56, 38, accent);
      monitor(102, 34, 70, 44, accent);
      frameRect(206, 28, 84, 74, "#161c24", "#203041");
      for (let i = 0; i < 4; i++){
        rect(220 + i * 14, 92, 4, 18, "rgba(255,255,255,.10)");
      }
    } else {
      drawInteriorBase({
        wallTop: "#091926",
        wallBottom: "#0c1016",
        floorTop: "#2c231b",
        floorBottom: "#16110d",
        accent: accent,
        seed: "lamp"
      });
      circle(160, 58, 34, "rgba(255,255,255,.08)");
      circle(160, 58, 18, rgba(accent, 0.24 + 0.04 * Math.sin(frame / 7)));
      line(54, 122, 86, 20, "rgba(255,255,255,.08)");
      line(266, 122, 234, 20, "rgba(255,255,255,.08)");
      lampGlow(160 + Math.sin(frame / 20) * 18, 54, accent, 26);
    }
  }

  function drawMuseum(variant, accent){
    drawInteriorBase({
      wallTop: "#182133",
      wallBottom: "#111720",
      floorTop: "#2e2626",
      floorBottom: "#161213",
      accent: accent,
      seed: "museum_" + variant
    });
    if (variant === "gallery"){
      frameRect(28, 30, 72, 70, "#14171f", "rgba(255,255,255,.05)");
      frameRect(220, 30, 72, 70, "#14171f", "rgba(255,255,255,.05)");
      glowRect(136, 46, 48, 40, accent, 0.12);
      frameRect(130, 38, 60, 54, "#171b24", "rgba(255,255,255,.05)");
      rect(144, 94, 32, 8, "#574232");
    } else if (variant === "security"){
      monitor(24, 32, 84, 48, accent);
      monitor(116, 26, 88, 54, accent);
      monitor(214, 32, 80, 48, accent);
      desk(98, 102, 124, 18);
      rect(140, 84, 40, 6, "rgba(255,255,255,.07)");
    } else if (variant === "restoration"){
      desk(24, 104, 100, 16);
      desk(196, 104, 100, 16);
      frameRect(132, 30, 56, 72, "#171820", "rgba(255,255,255,.05)");
      lampGlow(160, 26, accent, 14);
      rect(138, 64, 44, 6, rgba(accent, 0.18));
      rect(44, 88, 28, 6, "rgba(255,255,255,.08)");
    } else {
      for (let i = 0; i < 4; i++){
        crate(28 + i * 70, 98 - (i % 2) * 8, 46, 34);
      }
      frameRect(238, 30, 54, 68, "#171820", "rgba(255,255,255,.05)");
      rect(244, 40, 42, 8, rgba(accent, 0.18));
      rect(0, 128, W, 12, "rgba(255,255,255,.03)");
    }
  }

  function drawRail(variant, accent, frame){
    if (variant === "station"){
      drawInteriorBase({
        wallTop: "#1a2031",
        wallBottom: "#111720",
        floorTop: "#35312e",
        floorBottom: "#1b1716",
        accent: accent,
        seed: "station"
      });
      windowPane(18, 24, 80, 56, accent, true);
      windowPane(222, 24, 80, 56, accent, true);
      frameRect(126, 26, 68, 24, "#181b23", "rgba(255,255,255,.08)");
      rect(136, 34, 48, 3, rgba(accent, 0.25));
      rect(54, 108, 54, 8, "#4b3a2d");
      rect(212, 108, 54, 8, "#4b3a2d");
    } else if (variant === "signal"){
      drawInteriorBase({
        wallTop: "#152033",
        wallBottom: "#10141d",
        floorTop: "#302520",
        floorBottom: "#17110e",
        accent: accent,
        seed: "signal_cabin"
      });
      monitor(20, 34, 56, 38, accent);
      frameRect(90, 32, 110, 46, "#171c26", "rgba(255,255,255,.05)");
      for (let i = 0; i < 6; i++){
        rect(104 + i * 14, 90, 4, 20, "rgba(255,255,255,.10)");
      }
      lampGlow(146, 26, accent, 12);
    } else if (variant === "depot"){
      drawInteriorBase({
        wallTop: "#171d29",
        wallBottom: "#10131a",
        floorTop: "#32251d",
        floorBottom: "#17110d",
        accent: accent,
        seed: "depot"
      });
      crate(24, 96, 52, 34);
      crate(92, 102, 46, 28);
      crate(176, 92, 60, 38);
      crate(248, 104, 48, 26);
      rect(0, 124, W, 14, "rgba(255,255,255,.03)");
    } else {
      drawExteriorBase({
        skyTop: "#10172b",
        skyBottom: "#141d2a",
        midTop: "#0f1927",
        midBottom: "#10151d",
        groundTop: "#2b2527",
        groundBottom: "#171315",
        accent: accent,
        seed: "car"
      });
      frameRect(18, 30, 284, 76, "#20252e", "#313843");
      for (let x = 36; x < 292; x += 38){
        windowPane(x, 42, 26, 24, accent, (x / 38) % 2 === 0);
      }
      railTrack(140);
      drawRain("rail_rain", frame, 40, 0, W, 6, 172, "rgba(180,220,255,.16)");
    }
  }

  function drawNeon(variant, accent, frame){
    if (variant === "street" || variant === "rooftop"){
      drawExteriorBase({
        skyTop: "#0b1020",
        skyBottom: "#191a32",
        midTop: "#161a2f",
        midBottom: "#141d2d",
        groundTop: "#252335",
        groundBottom: "#15131c",
        accent: accent,
        seed: "neon_" + variant
      });
      skyline(accent, frame, "neon_" + variant);
      rect(0, 138, W, 42, "#191522");
      rect(0, 144, W, 4, rgba(accent, 0.18));
      if (variant === "street"){
        glowRect(26, 48, 56, 18, "#ff5a6a", 0.24 + 0.05 * Math.sin(frame / 8));
        glowRect(104, 40, 78, 22, "#46c0ff", 0.24 + 0.05 * Math.cos(frame / 9));
        glowRect(212, 54, 66, 20, "#37d79a", 0.22 + 0.05 * Math.sin(frame / 7));
        rect(104, 96, 118, 24, "rgba(255,255,255,.06)");
        drawRain("neon_street", frame, 44, 0, W, 12, 176, "rgba(158,201,255,.16)");
      } else {
        glowRect(20, 34, 80, 24, "#ffb300", 0.22 + 0.03 * Math.sin(frame / 6));
        glowRect(220, 24, 72, 28, "#ff5a6a", 0.20 + 0.04 * Math.cos(frame / 8));
        rect(126, 94, 42, 16, "#2b3346");
        rect(186, 102, 58, 8, "#2b3346");
      }
    } else if (variant === "kitchen"){
      drawInteriorBase({
        wallTop: "#182033",
        wallBottom: "#101720",
        floorTop: "#2f2624",
        floorBottom: "#171211",
        accent: accent,
        seed: "kitchen"
      });
      rect(18, 92, 90, 28, "#324153");
      rect(110, 84, 100, 36, "#2c3947");
      rect(218, 92, 84, 28, "#324153");
      drawSteam("kitchen_steam", frame, 14, 40, 180, 36, 88);
      glowRect(54, 44, 42, 14, "#ff5a6a", 0.18);
      glowRect(120, 34, 54, 18, accent, 0.16);
    } else {
      drawInteriorBase({
        wallTop: "#131d2d",
        wallBottom: "#10141c",
        floorTop: "#28303a",
        floorBottom: "#181c24",
        accent: accent,
        seed: "coldroom"
      });
      frameRect(24, 30, 78, 84, "#11161f", "#253241");
      frameRect(112, 30, 78, 84, "#11161f", "#253241");
      frameRect(200, 30, 96, 84, "#11161f", "#253241");
      glowRect(28, 34, 70, 74, "#8fdcff", 0.10);
      glowRect(116, 34, 70, 74, "#8fdcff", 0.10);
      scatter("coldroom_frost", 60, 24, 28, 296, 112, "rgba(255,255,255,.05)", 2);
    }
  }

  function drawGreenhouse(variant, accent, frame){
    if (variant === "yard"){
      drawExteriorBase({
        skyTop: "#0d1620",
        skyBottom: "#15232f",
        midTop: "#182b2f",
        midBottom: "#173028",
        groundTop: "#223823",
        groundBottom: "#131d15",
        accent: accent,
        seed: "yard"
      });
      rect(0, 132, W, 48, "#18281a");
      for (let i = 0; i < 12; i++){
        circle(18 + i * 26, 130 + (i % 3) * 2, 8, "rgba(55,215,154,.12)");
      }
      frameRect(236, 46, 52, 56, "#1b1e26", "rgba(255,255,255,.06)");
      drawRain("yard_mist", frame, 18, 0, W, 12, 150, "rgba(190,255,230,.10)");
    } else if (variant === "glass"){
      drawInteriorBase({
        wallTop: "#112329",
        wallBottom: "#0e1b1f",
        floorTop: "#23351f",
        floorBottom: "#152013",
        accent: accent,
        seed: "glasshouse"
      });
      for (let x = 24; x < 300; x += 34){
        line(x, 18, x + 12, 112, "rgba(255,255,255,.12)");
      }
      line(0, 56, W, 56, "rgba(255,255,255,.10)");
      plant(46, 100, accent);
      plant(96, 96, accent);
      plant(202, 98, accent);
      plant(252, 94, accent);
      drawSteam("green_mist", frame, 12, 24, 296, 28, 96);
    } else if (variant === "office"){
      drawInteriorBase({
        wallTop: "#15212d",
        wallBottom: "#10161f",
        floorTop: "#2f261f",
        floorBottom: "#18120f",
        accent: accent,
        seed: "office"
      });
      desk(34, 100, 92, 18);
      bookshelf(218, 28, 78, 82, accent);
      frameRect(132, 34, 58, 50, "#171c24", "rgba(255,255,255,.07)");
      rect(142, 64, 38, 8, rgba(accent, 0.18));
    } else {
      drawInteriorBase({
        wallTop: "#132026",
        wallBottom: "#0e161a",
        floorTop: "#2a241e",
        floorBottom: "#14100d",
        accent: accent,
        seed: "shed"
      });
      crate(20, 102, 54, 28);
      crate(92, 96, 54, 34);
      frameRect(198, 24, 96, 82, "#171c24", "rgba(255,255,255,.04)");
      for (let i = 0; i < 5; i++){
        rect(210 + i * 14, 36, 2, 42, "rgba(255,255,255,.12)");
      }
      rect(0, 126, W, 12, "rgba(255,255,255,.03)");
    }
  }

  function drawCathedral(variant, accent){
    drawInteriorBase({
      wallTop: "#161a26",
      wallBottom: "#10121c",
      floorTop: "#2d2927",
      floorBottom: "#171412",
      accent: accent,
      seed: "cathedral_" + variant
    });

    if (variant === "nave"){
      frameRect(22, 18, 76, 70, "#1a1f2b", rgba(accent, 0.20));
      frameRect(222, 18, 76, 70, "#1a1f2b", rgba(accent, 0.22));
      for (let i = 0; i < 4; i++){
        rect(54 + i * 48, 108, 32, 8, "#4c3b2d");
      }
      candelabra(148, 46, "#ffcf6d");
    } else if (variant === "confession"){
      frameRect(48, 40, 82, 74, "#171922", "#35231d");
      frameRect(190, 40, 82, 74, "#171922", "#35231d");
      rect(88, 48, 2, 58, "rgba(255,255,255,.08)");
      rect(230, 48, 2, 58, "rgba(255,255,255,.08)");
      candelabra(150, 58, "#ffd17a");
    } else if (variant === "sacristy"){
      bookshelf(24, 28, 74, 82, accent);
      frameRect(118, 34, 84, 72, "#171c24", "rgba(255,255,255,.05)");
      frameRect(222, 28, 70, 82, "#171c24", "rgba(255,255,255,.04)");
      rect(130, 62, 60, 6, rgba(accent, 0.16));
      candelabra(64, 44, "#ffd17a");
    } else {
      gradientRect(0, 0, W, 112, "#111723", "#0c1018");
      gradientRect(0, 112, W, 68, "#242327", "#121114");
      for (let i = 0; i < 4; i++){
        frameRect(24 + i * 74, 36, 46, 88, "#171c24", "rgba(255,255,255,.04)");
      }
      candelabra(54, 56, "#ffcf6d");
      candelabra(248, 56, "#ffcf6d");
      scatter("crypt_dust", 42, 0, 40, W, 168, "rgba(255,255,255,.03)", 2);
    }
  }

  function drawFinale(variant, accent, frame){
    drawInteriorBase({
      wallTop: "#181525",
      wallBottom: "#100d17",
      floorTop: "#322321",
      floorBottom: "#17100f",
      accent: accent,
      seed: "finale_" + variant
    });
    rect(0, 0, 18, 120, "rgba(82,14,32,.48)");
    rect(W - 18, 0, 18, 120, "rgba(82,14,32,.48)");
    if (variant === "stage"){
      rect(28, 106, 264, 18, "#3f2b25");
      lampGlow(70, 34 + Math.sin(frame / 8) * 2, "#ffd46b", 12);
      lampGlow(160, 28 + Math.cos(frame / 9) * 2, accent, 16);
      lampGlow(250, 34 + Math.sin(frame / 7) * 2, "#ffd46b", 12);
      frameRect(112, 44, 96, 34, "#191721", "rgba(255,255,255,.05)");
    } else if (variant === "props"){
      crate(24, 96, 54, 34);
      crate(90, 104, 44, 26);
      crate(158, 92, 58, 38);
      crate(228, 100, 54, 30);
      portrait(132, 28, 52, 62, accent);
      rect(136, 34, 44, 12, rgba(accent, 0.18));
    } else if (variant === "edit"){
      monitor(24, 30, 84, 48, accent);
      monitor(118, 24, 84, 54, accent);
      monitor(212, 30, 84, 48, accent);
      desk(88, 102, 144, 18);
      rect(138, 84, 44, 6, "rgba(255,255,255,.08)");
    } else {
      monitor(40, 26, 72, 48, accent);
      monitor(124, 26, 72, 48, accent);
      monitor(208, 26, 72, 48, accent);
      frameRect(92, 88, 136, 20, "#14171d", "rgba(255,255,255,.08)");
      for (let i = 0; i < 8; i++){
        rect(102 + i * 14, 94, 6, 8, rgba(accent, 0.18 + (i % 2) * 0.05));
      }
      lampGlow(160, 18, accent, 18);
    }
  }

  function drawBackdrop(bgId, accent, frame){
    const parts = String(bgId).split(":");
    const theme = parts[0];
    const variant = parts[1] || "";
    rect(0, 0, W, H, "#070b12");

    switch (theme){
      case "mansion": drawMansion(variant, accent); break;
      case "theatre": drawTheatre(variant, accent, frame); break;
      case "clock": drawClock(variant, accent, frame); break;
      case "lighthouse": drawLighthouse(variant, accent, frame); break;
      case "museum": drawMuseum(variant, accent); break;
      case "rail": drawRail(variant, accent, frame); break;
      case "neon": drawNeon(variant, accent, frame); break;
      case "greenhouse": drawGreenhouse(variant, accent, frame); break;
      case "cathedral": drawCathedral(variant, accent); break;
      case "finale": drawFinale(variant, accent, frame); break;
      default:
        drawInteriorBase({
          wallTop: "#172034",
          wallBottom: "#0f1520",
          floorTop: "#30241f",
          floorBottom: "#17100e",
          accent: accent,
          seed: theme + "_" + variant
        });
        break;
    }

    rect(0, 0, W, 2, "rgba(255,255,255,.05)");
    rect(0, H - 2, W, 2, "rgba(0,0,0,.35)");
    rect(0, 0, 4, H, "rgba(0,0,0,.18)");
    rect(W - 4, 0, 4, H, "rgba(0,0,0,.18)");
    for (let y = 0; y < H; y += 4){
      rect(0, y, W, 1, "rgba(255,255,255,.015)");
    }
  }

  function drawProp(kind, x, y){
    switch (kind){
      case "paper":
        rect(x, y, 8, 10, "#eef4ff");
        rect(x + 1, y + 2, 5, 1, "rgba(70,192,255,.75)");
        rect(x + 1, y + 4, 4, 1, "rgba(70,192,255,.55)");
        break;
      case "ledger":
        rect(x, y, 9, 10, "#6b4a2e");
        rect(x + 1, y + 1, 2, 8, "#d8c6a0");
        rect(x + 4, y + 2, 4, 1, "rgba(255,255,255,.35)");
        break;
      case "ticket":
        rect(x, y + 1, 8, 6, "#ff6e8a");
        rect(x + 1, y + 3, 6, 1, "rgba(255,255,255,.85)");
        break;
      case "shard":
        rect(x + 2, y, 2, 2, "#8ee7ff");
        rect(x, y + 2, 6, 2, "#67c8ff");
        rect(x + 2, y + 4, 2, 2, "#8ee7ff");
        break;
      case "gear":
        rect(x + 1, y + 1, 6, 6, "#c9d2e2");
        rect(x + 3, y + 3, 2, 2, "#46c0ff");
        break;
      case "vial":
        rect(x + 2, y, 3, 2, "#d6f4ff");
        rect(x + 1, y + 2, 5, 7, "#7beec8");
        rect(x + 2, y + 4, 3, 3, "rgba(255,255,255,.22)");
        break;
      case "lens":
        rect(x + 1, y + 1, 6, 6, "#9beaff");
        rect(x + 2, y + 2, 4, 4, "rgba(70,192,255,.35)");
        break;
      case "key":
        rect(x, y + 3, 6, 2, "#ffd27a");
        rect(x + 5, y + 2, 2, 4, "#ffd27a");
        rect(x + 7, y + 4, 2, 2, "#ffd27a");
        break;
      case "badge":
        rect(x + 2, y, 4, 2, "#f7c85d");
        rect(x, y + 2, 8, 4, "#ffb300");
        rect(x + 2, y + 6, 4, 2, "#f7c85d");
        break;
      case "film":
        rect(x, y + 1, 8, 6, "#30384b");
        rect(x + 1, y + 2, 6, 4, "rgba(70,192,255,.25)");
        rect(x + 1, y, 1, 1, "#dbe8ff");
        rect(x + 6, y, 1, 1, "#dbe8ff");
        break;
      case "blade":
        rect(x, y + 4, 7, 1, "#dfe8f5");
        rect(x + 6, y + 3, 2, 3, "#584132");
        break;
      case "usb":
        rect(x + 1, y + 1, 6, 6, "#1d2635");
        rect(x + 2, y, 4, 2, "#46c0ff");
        rect(x + 2, y + 3, 3, 2, "rgba(255,255,255,.25)");
        break;
      case "helmet":
        rect(x + 1, y + 1, 6, 4, "#ffb300");
        rect(x + 2, y + 5, 4, 2, "#2f3a4b");
        break;
      case "mask":
        rect(x + 1, y + 1, 6, 5, "#f3e7d6");
        rect(x + 2, y + 2, 1, 1, "#151824");
        rect(x + 5, y + 2, 1, 1, "#151824");
        rect(x + 3, y + 4, 2, 1, "#ff5a6a");
        break;
      case "fabric":
        rect(x, y + 1, 8, 4, "#ff5a6a");
        rect(x + 2, y + 5, 4, 2, "#c83d56");
        break;
      case "tag":
        rect(x + 1, y + 1, 6, 7, "#ecd9aa");
        rect(x + 3, y, 2, 2, "#d0b37c");
        rect(x + 2, y + 4, 4, 1, "rgba(120,72,40,.5)");
        break;
      case "script":
        rect(x, y, 8, 10, "#f1e8d7");
        rect(x + 1, y + 1, 6, 2, "#ff5a6a");
        rect(x + 1, y + 4, 5, 1, "rgba(120,72,40,.45)");
        rect(x + 1, y + 6, 4, 1, "rgba(120,72,40,.35)");
        break;
      case "board":
        frameRect(x - 2, y - 2, 12, 12, "#35261f", "#22303d");
        rect(x, y, 2, 2, "#ff5a6a");
        rect(x + 5, y + 1, 2, 2, "#46c0ff");
        rect(x + 2, y + 6, 2, 2, "#37d79a");
        line(x + 1, y + 1, x + 6, y + 2, "rgba(255,255,255,.25)");
        break;
      case "glove":
        rect(x + 1, y + 2, 6, 4, "#4d556a");
        rect(x + 5, y, 1, 2, "#4d556a");
        rect(x + 6, y + 1, 1, 2, "#4d556a");
        break;
      case "rope":
        rect(x, y + 3, 8, 2, "#c8a16b");
        rect(x + 6, y + 1, 2, 2, "#c8a16b");
        break;
      default:
        rect(x + 2, y, 2, 8, "#46c0ff");
        rect(x, y + 2, 6, 2, "#46c0ff");
        rect(x + 2, y + 2, 2, 2, "#ffffff");
        break;
    }
  }

  function drawScenePickupProps(scene){
    for (const hotspot of scene.hotspots){
      if (!hotspot.prop) continue;
      if (hotspot.pickupItem && state.inv.has(hotspot.pickupItem)) continue;
      const px = hotspot.rect.x + hotspot.rect.w - 10;
      const py = hotspot.rect.y + hotspot.rect.h - 10;
      drawProp(hotspot.prop, px, py);
      if (state.magnifierOn && state.hintInfo?.action && state.hintInfo.action.at.hotspot === hotspot.id && state.hintInfo.action.at.scene === scene.id){
        glowRect(px - 2, py - 2, 12, 12, currentCase().accent, 0.18);
      }
    }
  }

  function HS(id, x, y, w, h, label, opts){
    return Object.assign({ id: id, rect: { x: x, y: y, w: w, h: h }, label: label }, opts || {});
  }

  function A(id, desc, at, requires, effects, priority){
    return {
      id: id,
      desc: desc,
      at: at,
      requires: requires || {},
      effects: effects || {},
      priority: priority == null ? 0 : priority
    };
  }

  const CASE_DATA = 
[
  {
    "id": "c1",
    "title": "Vụ 1: Di Chúc Trong Bóng Tối",
    "accent": "#4dc7ff",
    "intro": "Trong biệt thự Blackwood, chủ nhà chết trong phòng làm việc. Cả căn nhà nhuộm xanh lạnh như một sân khấu dàn dựng.",
    "theme": "mansion",
    "suspects": [
      {
        "id": "elias",
        "name": "Quản gia Elias"
      },
      {
        "id": "violet",
        "name": "Cháu gái Violet"
      },
      {
        "id": "crowe",
        "name": "Luật sư Crowe"
      },
      {
        "id": "opal",
        "name": "Nữ hầu Opal"
      }
    ],
    "correct": "elias",
    "bodyText": "Bạn khám nghiệm: mùi hạnh nhân cực nhẹ trên ly rượu. Đây là đầu độc được nguỵ trang như cơn đau tim.",
    "solveText": "Elias sửa di chúc, đổi ly rượu rồi giấu bình độc xuống hầm. Chuỗi giấy nháp + khăn mực + bình decanter khóa hắn lại.",
    "rooms": [
      {
        "key": "study",
        "name": "Phòng làm việc",
        "npc": "elias",
        "talk": "Elias cúi đầu: “Tôi chỉ mang rượu vào rồi rời đi. Ông chủ thích ở một mình khi ký giấy tờ.”",
        "repeat": "Elias giữ giọng đều đều, nhưng mắt luôn liếc về giá hồ sơ."
      },
      {
        "key": "gallery",
        "name": "Hành lang chân dung",
        "npc": "violet",
        "talk": "Violet khoanh tay: “Tôi nghe tiếng ly chạm bàn lúc gần nửa đêm. Sau đó mọi thứ im bặt.”",
        "repeat": "Violet tránh nhìn vào bức chân dung của người quá cố."
      },
      {
        "key": "library",
        "name": "Thư viện khóa kín",
        "npc": "crowe",
        "talk": "Crowe nói nhỏ: “Két sắt không hề bị cạy. Ai sửa giấy tờ phải biết thói quen của chủ nhà.”",
        "repeat": "Crowe nhấn mạnh chuyện thời điểm ký di chúc lần cuối."
      },
      {
        "key": "cellar",
        "name": "Hầm rượu bí mật",
        "npc": "opal",
        "talk": "Opal thì thầm: “Tôi ngửi thấy mùi hạnh nhân dưới hầm từ chiều. Lúc ấy quản gia đang kiểm chai rượu.”",
        "repeat": "Opal cứ nắm chặt chiếc khăn tạp dề như đang sợ hãi."
      }
    ],
    "clues": [
      {
        "room": 1,
        "itemId": "c1_inkHandkerchief",
        "name": "Khăn dính mực",
        "desc": "Loại mực xanh dùng để sửa di chúc.",
        "label": "Khăn mực",
        "prop": "glove",
        "say": "Bạn nhặt chiếc khăn dính mực xanh. Có người vừa sửa giấy tờ ngay trong đêm.",
        "x": 58,
        "y": 108,
        "w": 44,
        "h": 24
      },
      {
        "room": 2,
        "itemId": "c1_forgedDraft",
        "name": "Bản nháp giả mạo",
        "desc": "Nét bút khớp chữ của Elias.",
        "label": "Bản nháp",
        "prop": "paper",
        "say": "Bạn nhặt bản nháp di chúc. Nét bút nghiêng đúng kiểu Elias vẫn ghi sổ kho.",
        "x": 144,
        "y": 100,
        "w": 46,
        "h": 26
      },
      {
        "room": 3,
        "itemId": "c1_poisonDecanter",
        "name": "Bình decanter có độc",
        "desc": "Cặn trắng đọng ở đáy bình.",
        "label": "Bình rượu",
        "prop": "vial",
        "say": "Bạn nhặt bình decanter còn cặn độc. Hung khí đã lộ.",
        "x": 232,
        "y": 64,
        "w": 44,
        "h": 40
      }
    ]
  },
  {
    "id": "c2",
    "title": "Vụ 2: Sân Khấu Đẫm Máu",
    "accent": "#ff5f7d",
    "intro": "Một nhạc công gục chết ở sảnh nhà hát. Mọi thứ đều bóng bẩy, nhưng hậu trường lại bẩn như tội ác bị kéo qua rèm nhung.",
    "theme": "theatre",
    "suspects": [
      {
        "id": "rook",
        "name": "Rook - người kéo màn"
      },
      {
        "id": "elise",
        "name": "Elise - giọng ca chính"
      },
      {
        "id": "bram",
        "name": "Bram - quản lý nhà hát"
      },
      {
        "id": "margo",
        "name": "Margo - hóa trang viên"
      }
    ],
    "correct": "rook",
    "bodyText": "Bạn khám nghiệm: cổ nạn nhân có vết siết bằng dây mềm, trên vai dính bụi phấn sân khấu mới.",
    "solveText": "Rook dùng dây kéo màn siết cổ nhạc công, rồi lẻn qua hẻm với thùng đạo cụ. Sợi dây đứt, mặt nạ phấn và cuống giao hàng chứng minh điều đó.",
    "rooms": [
      {
        "key": "lobby",
        "name": "Sảnh nhà hát",
        "npc": "bram",
        "talk": "Bram gắt gỏng: “Đêm nay cháy vé. Tôi không có thời gian chơi trò phá án.”",
        "repeat": "Bram chỉ tay lên camera trần rồi quay đi."
      },
      {
        "key": "backstage",
        "name": "Hậu trường",
        "npc": "elise",
        "talk": "Elise ôm khăn choàng: “Tôi chỉ nghe tiếng rèm kéo mạnh, như ai đó kéo bằng cả thân người.”",
        "repeat": "Elise cố giữ bình tĩnh nhưng giọng vẫn run."
      },
      {
        "key": "dressing",
        "name": "Phòng hoá trang",
        "npc": "margo",
        "talk": "Margo nói khẽ: “Người kéo màn tối nay thay găng tay hai lần. Tôi còn thấy hắn mang một thùng đạo cụ nhỏ.”",
        "repeat": "Margo dậm dậm chân, phấn trang điểm vương khắp bàn."
      },
      {
        "key": "alley",
        "name": "Hẻm sau nhà hát",
        "npc": "rook",
        "talk": "Rook nhún vai: “Hẻm này chỉ toàn rác và mèo. Tôi đâu có lý do ra đây.”",
        "repeat": "Rook khoanh tay quá chặt, như sợ lộ điều gì."
      }
    ],
    "clues": [
      {
        "room": 1,
        "itemId": "c2_snappedRope",
        "name": "Đoạn dây kéo rèm",
        "desc": "Sợi bố có dấu siết cổ.",
        "label": "Dây kéo",
        "prop": "rope",
        "say": "Bạn nhặt đoạn dây kéo rèm bị xước. Nó vừa đủ mềm để siết, vừa đủ bẩn để dính phấn.",
        "x": 214,
        "y": 110,
        "w": 42,
        "h": 20
      },
      {
        "room": 2,
        "itemId": "c2_powderMask",
        "name": "Mặt nạ dính phấn",
        "desc": "Dấu tay người kéo màn còn mới.",
        "label": "Mặt nạ",
        "prop": "mask",
        "say": "Bạn nhặt chiếc mặt nạ dính bụi phấn và mồ hôi. Kẻ đeo nó vừa vội vàng thay đồ.",
        "x": 74,
        "y": 102,
        "w": 38,
        "h": 28
      },
      {
        "room": 3,
        "itemId": "c2_cargoStub",
        "name": "Cuống giao đạo cụ",
        "desc": "Ký nhận bằng tên viết tắt R.",
        "label": "Phiếu giao",
        "prop": "ticket",
        "say": "Bạn nhặt cuống giao đạo cụ. Người nhận ký ‘R.’ và ra hẻm lúc 23:41.",
        "x": 48,
        "y": 112,
        "w": 44,
        "h": 22
      }
    ]
  },
  {
    "id": "c3",
    "title": "Vụ 3: Lời Thì Thầm Tháp Đồng Hồ",
    "accent": "#ffb63d",
    "intro": "Một xác chết nằm dưới chân tháp đồng hồ. Tiếng rít đêm qua không phải ma quỷ, mà là cỗ máy bị chỉnh để giết người.",
    "theme": "clock",
    "suspects": [
      {
        "id": "kade",
        "name": "Kade - thợ máy"
      },
      {
        "id": "mina",
        "name": "Mina - cô bán báo"
      },
      {
        "id": "orr",
        "name": "Orr - người gác tháp"
      },
      {
        "id": "pella",
        "name": "Pella - thủ thư lưu trữ"
      }
    ],
    "correct": "orr",
    "bodyText": "Bạn khám nghiệm: nạn nhân không ngã do tai nạn. Cổ tay có vết mỡ máy và sợi dây thừng từ phòng chuông.",
    "solveText": "Orr hẹn nạn nhân lên phòng chuông, chỉnh cơ cấu phát tiếng rít làm mồi nhử, rồi thả người từ lan can. Nhật ký bảo trì, bánh răng lệch và thẻ lên tháp khớp hoàn toàn.",
    "rooms": [
      {
        "key": "square",
        "name": "Quảng trường tháp",
        "npc": "mina",
        "talk": "Mina hạ giọng: “Tôi bán báo tới muộn và nghe tiếng rít rất dài trên cao. Sau đó có thứ gì rơi xuống.”",
        "repeat": "Mina vẫn nhớ chính xác thời điểm kim phút chạm số 12."
      },
      {
        "key": "workshop",
        "name": "Xưởng máy đồng hồ",
        "npc": "kade",
        "talk": "Kade cau mày: “Ai đó đã mài lệch bánh răng. Tôi không làm kiểu phá máy trẻ con đó.”",
        "repeat": "Kade chỉ vào bộ dụng cụ bị xáo trộn trên bàn."
      },
      {
        "key": "archive",
        "name": "Phòng lưu trữ",
        "npc": "pella",
        "talk": "Pella đẩy kính: “Người gác tháp tối nào cũng ký sổ. Chỉ riêng đêm qua, nét ký run như vừa vội.”",
        "repeat": "Pella gõ nhẹ lên gáy quyển sổ bảo trì."
      },
      {
        "key": "bell",
        "name": "Phòng chuông",
        "npc": "orr",
        "talk": "Orr khoanh tay: “Tôi ở đây kiểm dây chuông. Không thấy ai leo lên.”",
        "repeat": "Orr đứng chắn ngay dưới lan can tối nhất."
      }
    ],
    "clues": [
      {
        "room": 1,
        "itemId": "c3_misGear",
        "name": "Bánh răng mài lệch",
        "desc": "Cố ý tạo tiếng rít như tiếng thì thầm.",
        "label": "Bánh răng",
        "prop": "gear",
        "say": "Bạn nhặt bánh răng mài lệch. Tiếng rít đêm qua được tạo ra có chủ đích.",
        "x": 68,
        "y": 108,
        "w": 42,
        "h": 24
      },
      {
        "room": 2,
        "itemId": "c3_maintenanceLog",
        "name": "Sổ bảo trì bị sửa",
        "desc": "Chữ ký Orr bị nắn lại bằng bút khác.",
        "label": "Sổ bảo trì",
        "prop": "ledger",
        "say": "Bạn nhặt sổ bảo trì. Dòng của Orr bị sửa giờ bằng nét bút khác.",
        "x": 146,
        "y": 102,
        "w": 48,
        "h": 24
      },
      {
        "room": 3,
        "itemId": "c3_towerPass",
        "name": "Thẻ lên tháp lúc nửa đêm",
        "desc": "Chỉ người gác tháp giữ chìa khóa.",
        "label": "Thẻ đồng",
        "prop": "badge",
        "say": "Bạn nhặt thẻ đồng lên tháp đóng dấu 00:00. Thủ phạm không thể là người ngoài.",
        "x": 230,
        "y": 70,
        "w": 42,
        "h": 32
      }
    ]
  },
  {
    "id": "c4",
    "title": "Vụ 4: Tín Hiệu Hải Đăng",
    "accent": "#39dca7",
    "intro": "Một tàu hàng mắc cạn sau cơn sương dày. Ánh hải đăng bị lệch góc vừa đủ để biến đêm biển thành án mạng.",
    "theme": "lighthouse",
    "suspects": [
      {
        "id": "soren",
        "name": "Soren - người gác đèn"
      },
      {
        "id": "nia",
        "name": "Nia - thương gia hàng hải"
      },
      {
        "id": "jax",
        "name": "Jax - thủy thủ"
      },
      {
        "id": "mara",
        "name": "Mara - nhân viên tín hiệu"
      }
    ],
    "correct": "nia",
    "bodyText": "Bạn khám nghiệm: nạn nhân chết vì va đập khi tàu lao lệch luồng. Nhưng lệnh đổi góc đèn được thực hiện từ trong tháp.",
    "solveText": "Nia hối lộ để đổi góc đèn, khiến tàu chở đối thủ mắc cạn. Sổ tín hiệu, bảng thuỷ triều và mảnh kính mài đủ khóa cô ta.",
    "rooms": [
      {
        "key": "dock",
        "name": "Bến cảng mù sương",
        "npc": "jax",
        "talk": "Jax nghiến răng: “Ánh đèn đêm qua lệch hẳn sang mũi đá. Tôi đi biển hai mươi năm, không thể nhìn nhầm.”",
        "repeat": "Jax cứ quay sang phía mặt biển đen như muốn chứng minh mình đúng."
      },
      {
        "key": "hut",
        "name": "Nhà trực gác",
        "npc": "soren",
        "talk": "Soren lật tách trà: “Tôi ghi thủy triều xong thì đi vòng kiểm dây neo. Lúc quay lại, phòng tín hiệu đã mở.”",
        "repeat": "Soren chạm tay vào cuốn sổ thủy triều đã nhàu góc."
      },
      {
        "key": "signal",
        "name": "Phòng tín hiệu",
        "npc": "mara",
        "talk": "Mara thở dài: “Ai đó dùng mã khẩn cấp để xoay chóa đèn. Tôi tưởng là lệnh từ thương vụ ngoài bến.”",
        "repeat": "Mara giữ khoảng cách với bảng mã như sợ bị hiểu lầm."
      },
      {
        "key": "lamp",
        "name": "Buồng đèn trên đỉnh",
        "npc": "nia",
        "talk": "Nia nói trơn tru: “Tôi chỉ lên đây ngắm biển. Mua hàng ngoài bến thì liên quan gì đến cái chết kia?”",
        "repeat": "Nia đứng rất đúng chỗ không dính bụi kính, hơi quá hoàn hảo."
      }
    ],
    "clues": [
      {
        "room": 1,
        "itemId": "c4_tideBoard",
        "name": "Bảng thủy triều gấp đôi",
        "desc": "Có ghi tay ‘lệch 12 độ’.",
        "label": "Bảng thủy triều",
        "prop": "paper",
        "say": "Bạn nhặt bảng thủy triều ghi thêm dòng ‘lệch 12 độ’. Ai đó đã tính sẵn góc tai nạn.",
        "x": 56,
        "y": 108,
        "w": 48,
        "h": 22
      },
      {
        "room": 2,
        "itemId": "c4_signalLedger",
        "name": "Sổ tín hiệu hối lộ",
        "desc": "Tên viết tắt N. xuất hiện ba lần.",
        "label": "Sổ tín hiệu",
        "prop": "ledger",
        "say": "Bạn nhặt sổ tín hiệu. Ba khoản trả khẩn cấp đều ký tên viết tắt ‘N.’.",
        "x": 152,
        "y": 100,
        "w": 48,
        "h": 24
      },
      {
        "room": 3,
        "itemId": "c4_lensChip",
        "name": "Mảnh kính bị mài",
        "desc": "Thay đổi chính xác góc phản xạ.",
        "label": "Mảnh kính",
        "prop": "lens",
        "say": "Bạn nhặt mảnh kính bị mài. Người thao tác hiểu rõ quang học hải đăng.",
        "x": 232,
        "y": 66,
        "w": 42,
        "h": 40
      }
    ]
  },
  {
    "id": "c5",
    "title": "Vụ 5: Xác Ướp Bị Tráo",
    "accent": "#52c6ff",
    "intro": "Một xác chết xuất hiện giữa phòng trưng bày Ai Cập. Camera mất đúng 7 phút, và bảo tàng yên tĩnh đến mức đáng sợ.",
    "theme": "museum",
    "suspects": [
      {
        "id": "tull",
        "name": "Tull - bảo vệ đêm"
      },
      {
        "id": "aya",
        "name": "Aya - giám tuyển"
      },
      {
        "id": "nero",
        "name": "Nero - hoạ sĩ phục chế"
      },
      {
        "id": "selene",
        "name": "Selene - kỹ thuật viên an ninh"
      }
    ],
    "correct": "aya",
    "bodyText": "Bạn khám nghiệm: thi thể bị đặt ngay dưới ánh đèn trung tâm để kéo mắt mọi người khỏi tủ hiện vật đã bị tráo.",
    "solveText": "Aya dùng 7 phút mù camera để tráo hiện vật và giết người phát hiện ra. Đoạn CCTV, dao phục chế và thẻ xuất kho có chữ ký của cô ta đã khép kín hồ sơ.",
    "rooms": [
      {
        "key": "gallery",
        "name": "Phòng trưng bày chính",
        "npc": "tull",
        "talk": "Tull chép miệng: “Tôi khóa cửa theo lịch. Nếu có người tráo hiện vật, họ phải có quyền mở kho tạm.”",
        "repeat": "Tull nhớ chính xác thứ tự tắt đèn từng dãy."
      },
      {
        "key": "security",
        "name": "Phòng an ninh",
        "npc": "selene",
        "talk": "Selene thở dài: “Nguồn camera không mất, chỉ có bản ghi bị vòng lặp. Ai đó biết chỗ tôi cất băng dự phòng.”",
        "repeat": "Selene cứ xoay bút quanh ngón tay như đang tự trách."
      },
      {
        "key": "restoration",
        "name": "Xưởng phục chế",
        "npc": "nero",
        "talk": "Nero nhăn mặt: “Dao phục chế của tôi bị dùng rồi chùi sơ. Tôi không đụng vào tủ xác ướp.”",
        "repeat": "Nero chỉ vào mặt bàn còn vệt keo và bụi đá."
      },
      {
        "key": "storage",
        "name": "Kho hiện vật",
        "npc": "aya",
        "talk": "Aya mỉm cười quá đều: “Người quản lý kho nào chả ký giấy xuất tạm. Đó là việc thường ngày.”",
        "repeat": "Aya đứng chắn nửa người trước giá thùng gỗ dán tem đỏ."
      }
    ],
    "clues": [
      {
        "room": 1,
        "itemId": "c5_cctvLoop",
        "name": "Đoạn băng CCTV dự phòng",
        "desc": "Mất đúng 7 phút ở cửa kho.",
        "label": "Băng CCTV",
        "prop": "film",
        "say": "Bạn nhặt băng CCTV dự phòng. Khoảng trống 7 phút trùng chính xác lúc hiện vật biến mất.",
        "x": 62,
        "y": 108,
        "w": 48,
        "h": 22
      },
      {
        "room": 2,
        "itemId": "c5_resinKnife",
        "name": "Dao phục chế dính nhựa",
        "desc": "Có vết cắt trên tem kho.",
        "label": "Dao phục chế",
        "prop": "blade",
        "say": "Bạn nhặt dao phục chế dính nhựa. Nó vừa cắt tem niêm phong kho hiện vật.",
        "x": 152,
        "y": 100,
        "w": 44,
        "h": 24
      },
      {
        "room": 3,
        "itemId": "c5_storagePass",
        "name": "Thẻ xuất kho ký tay",
        "desc": "Chữ ký khớp Aya.",
        "label": "Thẻ kho",
        "prop": "tag",
        "say": "Bạn nhặt thẻ xuất kho ký tay. Chữ ký Aya đậm nét và còn mực mới.",
        "x": 230,
        "y": 108,
        "w": 44,
        "h": 24
      }
    ]
  },
  {
    "id": "c6",
    "title": "Vụ 6: Chuyến Tàu Bóng Ma",
    "accent": "#ff6c8b",
    "intro": "Một người chết ở sân ga, còn một toa hàng không tên lại biến mất trong đêm. Đường ray phụ là chìa khóa của vụ án này.",
    "theme": "rail",
    "suspects": [
      {
        "id": "ray",
        "name": "Ray - kỹ sư tín hiệu"
      },
      {
        "id": "luma",
        "name": "Luma - soát vé đêm"
      },
      {
        "id": "venn",
        "name": "Venn - thương lái"
      },
      {
        "id": "otto",
        "name": "Otto - bốc xếp kho"
      }
    ],
    "correct": "venn",
    "bodyText": "Bạn khám nghiệm: nạn nhân bị kéo lê qua ray phụ. Gấu áo còn dính mỡ gạt cần chuyển hướng.",
    "solveText": "Venn tổ chức chuyến toa lậu, giết người phát hiện rồi đổi ray để toa biến mất. Vé R-13, chìa công tắc và sổ hàng đều dẫn đến hắn.",
    "rooms": [
      {
        "key": "station",
        "name": "Sân ga trung tâm",
        "npc": "luma",
        "talk": "Luma siết sổ vé: “Tôi soát đúng lịch. Nhưng đêm qua có một vé toa R-13 mà bảng giờ không hề ghi.”",
        "repeat": "Luma giữ cuốn sổ vé chặt đến trắng tay."
      },
      {
        "key": "signal",
        "name": "Cabin tín hiệu",
        "npc": "ray",
        "talk": "Ray lắc đầu: “Cần gạt ray phụ bị dùng lúc 00:17. Tôi đến thì khóa đã bị thay chìa.”",
        "repeat": "Ray gõ lên bảng đèn báo còn nhấp nháy đỏ."
      },
      {
        "key": "depot",
        "name": "Kho hàng phía sau",
        "npc": "otto",
        "talk": "Otto càu nhàu: “Tôi chỉ chuyển các kiện đã đóng dấu. Người thương lái kia đòi chuyển thêm một toa ngoài sổ.”",
        "repeat": "Otto hất cằm về chồng kiện không nhãn ở góc kho."
      },
      {
        "key": "car",
        "name": "Toa hàng bỏ hoang",
        "npc": "venn",
        "talk": "Venn cười lạnh: “Tôi buôn hàng hợp pháp. Toa rác kia không liên quan tới tôi.”",
        "repeat": "Venn đứng quá chắn ngay cửa toa như sợ ai bước vào."
      }
    ],
    "clues": [
      {
        "room": 1,
        "itemId": "c6_switchKey",
        "name": "Chìa khoá công tắc",
        "desc": "Khắc mã chỉ cấp cho chủ hàng đặc biệt.",
        "label": "Chìa chuyển ray",
        "prop": "key",
        "say": "Bạn nhặt chìa khoá công tắc đổi ray. Không phải nhân viên đường sắt nào cũng có loại này.",
        "x": 60,
        "y": 108,
        "w": 44,
        "h": 22
      },
      {
        "room": 2,
        "itemId": "c6_manifest",
        "name": "Sổ hàng lậu",
        "desc": "Người nhận ghi Venn.",
        "label": "Sổ hàng",
        "prop": "ledger",
        "say": "Bạn nhặt sổ hàng. Người nhận cuối cùng viết rõ: Venn.",
        "x": 150,
        "y": 100,
        "w": 48,
        "h": 24
      },
      {
        "room": 3,
        "itemId": "c6_smugglerSeal",
        "name": "Niêm phong toa R-13",
        "desc": "Cùng loại với lô hàng của Venn.",
        "label": "Niêm phong",
        "prop": "badge",
        "say": "Bạn nhặt niêm phong toa R-13. Dấu sáp trùng hệt lô hàng của Venn.",
        "x": 230,
        "y": 110,
        "w": 42,
        "h": 22
      }
    ]
  },
  {
    "id": "c7",
    "title": "Vụ 7: Quán Mì Neon",
    "accent": "#53d7ff",
    "intro": "Chủ quán mì gục chết sau giờ đóng cửa. Công thức nấu nước dùng bị đánh cắp, còn cả con phố neon thì phản chiếu toàn lời nói dối.",
    "theme": "neon",
    "suspects": [
      {
        "id": "tao",
        "name": "Tao - bếp trưởng"
      },
      {
        "id": "koi",
        "name": "Koi - shipper quen tuyến"
      },
      {
        "id": "lux",
        "name": "Lux - khách quen"
      },
      {
        "id": "bibi",
        "name": "Bibi - quản ca đêm"
      }
    ],
    "correct": "koi",
    "bodyText": "Bạn khám nghiệm: sau gáy nạn nhân có vết đánh bằng vật cứng nhỏ. Trên áo vướng sợi nylon của túi giao hàng.",
    "solveText": "Koi đánh chủ quán để cướp USB công thức rồi chạy qua mái nhà. Bộ sạc, mũ bảo hiểm dự phòng và USB chứng minh đường rút lui của hắn.",
    "rooms": [
      {
        "key": "street",
        "name": "Phố neon trước quán",
        "npc": "lux",
        "talk": "Lux nhăn mặt: “Tôi thấy shipper quen tuyến đỗ xe sát ngõ sau, rồi leo thẳng lên mái thay vì ra cửa chính.”",
        "repeat": "Lux liên tục lau vết mưa trên kính mắt."
      },
      {
        "key": "kitchen",
        "name": "Bếp sau quán",
        "npc": "tao",
        "talk": "Tao chống nạnh: “Tôi rời bếp lúc nồi hẹn giờ reo. Khi quay lại, chủ quán đã nằm gục.”",
        "repeat": "Tao cứ nhìn về ổ cắm điện gần tủ lạnh."
      },
      {
        "key": "coldroom",
        "name": "Kho lạnh",
        "npc": "bibi",
        "talk": "Bibi thì thào: “Có ai đó giấu đồ trong đây rồi quay lại lấy sau. Tôi nghe tiếng khoá tủ lạnh mở hai lần.”",
        "repeat": "Bibi chạm lên mép tủ kim loại phủ sương."
      },
      {
        "key": "rooftop",
        "name": "Mái nhà biển quảng cáo",
        "npc": "koi",
        "talk": "Koi nhún vai: “Leo mái cho nhanh đơn hàng thôi. Tôi chẳng biết gì về USB nào hết.”",
        "repeat": "Koi vẫn giữ đôi găng giao đồ trên tay dù đã tạnh mưa."
      }
    ],
    "clues": [
      {
        "room": 1,
        "itemId": "c7_charger",
        "name": "Bộ sạc USB mini",
        "desc": "Loại hay gắn cùng ổ chứa dữ liệu.",
        "label": "Bộ sạc",
        "prop": "usb",
        "say": "Bạn nhặt bộ sạc USB mini. Kẻ trộm công thức đã cắm rút vội vàng ngay trong bếp.",
        "x": 58,
        "y": 110,
        "w": 44,
        "h": 22
      },
      {
        "room": 2,
        "itemId": "c7_spareHelmet",
        "name": "Mũ bảo hiểm phụ",
        "desc": "Dây quai trùng mẫu shipper.",
        "label": "Mũ bảo hiểm",
        "prop": "helmet",
        "say": "Bạn nhặt chiếc mũ bảo hiểm phụ. Dây quai đúng mẫu của đội shipper tuyến này.",
        "x": 150,
        "y": 100,
        "w": 44,
        "h": 26
      },
      {
        "room": 3,
        "itemId": "c7_recipeUsb",
        "name": "USB công thức",
        "desc": "Được giấu sau hộp đèn quảng cáo.",
        "label": "USB công thức",
        "prop": "usb",
        "say": "Bạn nhặt USB công thức giấu sau biển quảng cáo. Kẻ trộm chưa kịp quay lại lấy.",
        "x": 228,
        "y": 66,
        "w": 42,
        "h": 36
      }
    ]
  },
  {
    "id": "c8",
    "title": "Vụ 8: Khu Vườn Thủy Tinh",
    "accent": "#46d59e",
    "intro": "Người trông vườn chết cạnh nhà kính vỡ. Hoa quý biến mất trong đêm, để lại một mùi đất ẩm và âm mưu thừa kế.",
    "theme": "greenhouse",
    "suspects": [
      {
        "id": "poe",
        "name": "Poe - người làm vườn"
      },
      {
        "id": "lin",
        "name": "Lin - người thừa kế"
      },
      {
        "id": "taro",
        "name": "Taro - khách sưu tầm"
      },
      {
        "id": "iris",
        "name": "Iris - thư ký trang viên"
      }
    ],
    "correct": "lin",
    "bodyText": "Bạn khám nghiệm: tay nạn nhân có vết kính cắt và bùn mới. Ông ấy đã giằng co với kẻ lấy trộm hoa ngay trong nhà kính.",
    "solveText": "Lin giả vờ là người thừa kế vô can nhưng thực ra đã bán trước lô lan hiếm. Sợi khăn đỏ, hợp đồng bảo hiểm và tem vận chuyển ghi tên cô ta là đòn kết thúc.",
    "rooms": [
      {
        "key": "yard",
        "name": "Vườn sau nhà",
        "npc": "poe",
        "talk": "Poe chép miệng: “Tôi chỉ đi khóa cổng sau. Khi quay lại, kính đã vỡ và hoa biến mất.”",
        "repeat": "Poe ngồi thụp xuống mép luống đất như người mất sức."
      },
      {
        "key": "glass",
        "name": "Nhà kính",
        "npc": "taro",
        "talk": "Taro giơ hai tay: “Tôi đến xem hoa thôi. Loại lan đó chưa hề được đưa ra đấu giá.”",
        "repeat": "Taro cứ chăm chăm vào chậu trống ở giữa nhà kính."
      },
      {
        "key": "office",
        "name": "Văn phòng chăm vườn",
        "npc": "iris",
        "talk": "Iris cau mày: “Tôi thấy cô Lin ký một tập giấy bảo hiểm mới chiều nay. Kỳ lạ là giá trị hoa được nâng gấp đôi.”",
        "repeat": "Iris giữ khoảng cách với tủ hồ sơ như sợ bị kéo vào rắc rối."
      },
      {
        "key": "shed",
        "name": "Kho dụng cụ",
        "npc": "lin",
        "talk": "Lin bình thản: “Một bông hoa quý mất đi không có nghĩa tôi giết người. Tôi chỉ lo thủ tục thừa kế.”",
        "repeat": "Lin đứng chắn ngay trước giá thùng gỗ nhỏ có tem vận chuyển."
      }
    ],
    "clues": [
      {
        "room": 1,
        "itemId": "c8_redThread",
        "name": "Sợi khăn đỏ",
        "desc": "Mắc trên cạnh kính vỡ.",
        "label": "Sợi vải",
        "prop": "fabric",
        "say": "Bạn nhặt sợi khăn đỏ mắc trên kính vỡ. Nó trùng màu chiếc khăn Lin đang mang.",
        "x": 62,
        "y": 108,
        "w": 44,
        "h": 22
      },
      {
        "room": 2,
        "itemId": "c8_insurance",
        "name": "Hợp đồng bảo hiểm mới",
        "desc": "Giá trị lô lan tăng bất thường.",
        "label": "Bảo hiểm",
        "prop": "paper",
        "say": "Bạn nhặt hợp đồng bảo hiểm mới. Ai đó vừa định biến hoa thành tiền mặt.",
        "x": 146,
        "y": 102,
        "w": 48,
        "h": 24
      },
      {
        "room": 3,
        "itemId": "c8_shippingTag",
        "name": "Tem vận chuyển",
        "desc": "Người nhận ghi Lin.",
        "label": "Tem vận chuyển",
        "prop": "tag",
        "say": "Bạn nhặt tem vận chuyển có tên Lin. Đích đến của chậu lan đã lộ rõ.",
        "x": 230,
        "y": 110,
        "w": 44,
        "h": 22
      }
    ]
  },
  {
    "id": "c9",
    "title": "Vụ 9: Bài Giảng Im Lặng",
    "accent": "#f7b43a",
    "intro": "Chuông nhà thờ không reo, còn một người lại chết dưới gian chính. Bí mật bị chôn nửa dưới đá crypt lạnh ngắt.",
    "theme": "cathedral",
    "suspects": [
      {
        "id": "rowan",
        "name": "Cha xứ Rowan"
      },
      {
        "id": "may",
        "name": "Trưởng ca đoàn May"
      },
      {
        "id": "sol",
        "name": "Người trông mộ Sol"
      },
      {
        "id": "becca",
        "name": "Becca - người giữ đồ thánh"
      }
    ],
    "correct": "sol",
    "bodyText": "Bạn khám nghiệm: giày nạn nhân dính đất ẩm và sáp nến crypt. Xác bị đem từ hầm lên để ngụy trang hiện trường.",
    "solveText": "Sol đưa nạn nhân xuống crypt, giết rồi kéo xác lên gian chính trước giờ lễ. Tờ thú nhận, chùm chìa khoá và sổ mộ buộc hắn phải lộ mặt.",
    "rooms": [
      {
        "key": "nave",
        "name": "Gian chính nhà thờ",
        "npc": "rowan",
        "talk": "Rowan thở dài: “Chuông không reo, giáo dân chưa đến. Kẻ gây án đã chọn đúng lúc nhà thờ trống nhất.”",
        "repeat": "Rowan đặt tay lên cuốn kinh nhưng mắt nhìn về lối xuống hầm."
      },
      {
        "key": "confession",
        "name": "Phòng giải tội",
        "npc": "may",
        "talk": "May thì thầm: “Tôi nghe ai đó tranh cãi về một chiếc chìa khóa dưới hầm. Sau đó là tiếng kéo vật nặng.”",
        "repeat": "May nắm chặt chuỗi tràng hạt, giọng lạc đi."
      },
      {
        "key": "sacristy",
        "name": "Phòng áo lễ",
        "npc": "becca",
        "talk": "Becca nói nhỏ: “Chùm chìa khoá crypt đêm qua bị trả sai vị trí. Người biết chuyện này không nhiều.”",
        "repeat": "Becca vẫn giữ chiếc tủ áo lễ mở hé."
      },
      {
        "key": "crypt",
        "name": "Hầm crypt",
        "npc": "sol",
        "talk": "Sol nhíu mày: “Tôi chỉ đi kiểm bia mộ. Không đời nào tôi kéo xác lên trên.”",
        "repeat": "Sol lùi nửa bước mỗi khi bạn nhìn vào cuốn sổ mộ."
      }
    ],
    "clues": [
      {
        "room": 1,
        "itemId": "c9_confNote",
        "name": "Mảnh giấy thú nhận dở",
        "desc": "Có dòng ‘Sol giữ chìa’.",
        "label": "Giấy thú nhận",
        "prop": "paper",
        "say": "Bạn nhặt mảnh giấy thú nhận dở. Dòng cuối ghi rõ: ‘Sol giữ chìa’.",
        "x": 62,
        "y": 110,
        "w": 46,
        "h": 22
      },
      {
        "room": 2,
        "itemId": "c9_keyRing",
        "name": "Chùm chìa khóa crypt",
        "desc": "Thiếu đúng một chìa rồi cắm lại vội.",
        "label": "Chùm chìa khoá",
        "prop": "key",
        "say": "Bạn nhặt chùm chìa khóa crypt. Một chìa vừa được dùng rồi cắm lại vội vàng.",
        "x": 146,
        "y": 102,
        "w": 44,
        "h": 24
      },
      {
        "room": 3,
        "itemId": "c9_graveLedger",
        "name": "Sổ mộ bị tẩy",
        "desc": "Tên Sol xuất hiện ở dòng bị xóa.",
        "label": "Sổ mộ",
        "prop": "ledger",
        "say": "Bạn nhặt sổ mộ bị tẩy sửa. Dòng bị xoá trùng đúng tên Sol.",
        "x": 228,
        "y": 110,
        "w": 44,
        "h": 22
      }
    ]
  },
  {
    "id": "c10",
    "title": "Vụ 10: Đạo Diễn Bóng Tối",
    "accent": "#ff5e82",
    "intro": "Một xác chết nằm giữa sân khấu cũ. Mọi vụ trước hóa ra chỉ là các chương hồi cho màn kết của kẻ đạo diễn ẩn mặt.",
    "theme": "finale",
    "suspects": [
      {
        "id": "vale",
        "name": "Vale - đạo diễn"
      },
      {
        "id": "korr",
        "name": "Korr - trưởng ban sân khấu"
      },
      {
        "id": "miri",
        "name": "Miri - trợ lý dựng cảnh"
      },
      {
        "id": "ash",
        "name": "Ash - quản kho đạo cụ"
      }
    ],
    "correct": "vale",
    "bodyText": "Bạn khám nghiệm: thi thể bị đặt đúng vùng sáng follow spot. Đây là một bố cục sân khấu, không phải hiện trường thật.",
    "solveText": "Vale dựng cả 10 vụ như một kịch bản chương hồi, điều khiển người khác như đạo cụ. Bản phân cảnh, cuộn dựng và sổ đạo diễn đã bóc trần hắn.",
    "rooms": [
      {
        "key": "stage",
        "name": "Sân khấu cũ",
        "npc": "korr",
        "talk": "Korr lắc đầu: “Ai đó đã chỉnh đèn follow spot vào đúng điểm xác nằm. Chỉ phòng điều khiển mới làm nổi.”",
        "repeat": "Korr vẫn nghe tiếng rơ-le đèn như phản xạ nghề nghiệp."
      },
      {
        "key": "props",
        "name": "Kho đạo cụ",
        "npc": "ash",
        "talk": "Ash thở hắt: “Tôi thấy một bảng ghim ảnh 10 vụ án bị chuyển đi trong đêm. Ai đó muốn xóa lịch sử.”",
        "repeat": "Ash cứ liếc lên tầng kệ cao nơi thiếu mất một thùng hồ sơ."
      },
      {
        "key": "edit",
        "name": "Phòng dựng hậu trường",
        "npc": "miri",
        "talk": "Miri nói rất nhỏ: “Vale bắt tôi cắt ghép các mốc giờ như đang dựng trailer. Tôi tưởng chỉ là trò marketing.”",
        "repeat": "Miri ôm chặt cuộn băng chưa dựng xong."
      },
      {
        "key": "control",
        "name": "Phòng điều khiển",
        "npc": "vale",
        "talk": "Vale mỉm cười: “Mọi sân khấu đều cần một kết thúc. Còn anh, thám tử, đã sẵn sàng cho màn hạ màn chưa?”",
        "repeat": "Vale vẫn đứng ngay trước bàn điều khiển như chủ nhân vở diễn."
      }
    ],
    "clues": [
      {
        "room": 1,
        "itemId": "c10_caseBoard",
        "name": "Bảng ghim 10 vụ án",
        "desc": "Mỗi vụ được đánh dấu như một hồi kịch.",
        "label": "Bảng ghim",
        "prop": "board",
        "say": "Bạn nhặt bảng ghim 10 vụ án. Từng cái chết bị ghi như phân cảnh.",
        "x": 60,
        "y": 102,
        "w": 48,
        "h": 28
      },
      {
        "room": 2,
        "itemId": "c10_editReel",
        "name": "Cuộn dựng thời gian",
        "desc": "Các mốc giờ bị cắt ghép theo ý Vale.",
        "label": "Cuộn băng",
        "prop": "film",
        "say": "Bạn nhặt cuộn dựng thời gian. Ai đó đã cắt ghép bằng chứng như dựng trailer.",
        "x": 148,
        "y": 102,
        "w": 44,
        "h": 24
      },
      {
        "room": 3,
        "itemId": "c10_masterScript",
        "name": "Sổ đạo diễn gốc",
        "desc": "Ghi đủ 10 chương và đoạn kết.",
        "label": "Sổ đạo diễn",
        "prop": "script",
        "say": "Bạn nhặt sổ đạo diễn gốc. Tên Vale nằm trên cả 10 chương và cả màn kết.",
        "x": 228,
        "y": 68,
        "w": 44,
        "h": 40
      }
    ]
  }
];

  function buildCases(data){
    return data.map(function(cfg){
      const suspectMap = {};
      cfg.suspects.forEach(s => { suspectMap[s.id] = s; });

      const bodyFlag = cfg.id + "_body";
      const talkFlags = cfg.rooms.map((_, idx) => cfg.id + "_talk_" + idx);
      const clueFlags = cfg.clues.map((_, idx) => cfg.id + "_clue_" + idx);

      const items = {};
      cfg.clues.forEach(clue => {
        items[clue.itemId] = { name: clue.name, desc: clue.desc };
      });

      const scenes = cfg.rooms.map((room, idx) => {
        const sceneId = cfg.id + "_" + room.key;
        const hotspots = [];

        if (idx > 0){
          hotspots.push(
            HS("toPrev_" + idx, 4, 84, 24, 60, "Qua " + cfg.rooms[idx - 1].name, { travelTo: cfg.id + "_" + cfg.rooms[idx - 1].key })
          );
        }
        if (idx < cfg.rooms.length - 1){
          hotspots.push(
            HS("toNext_" + idx, 292, 84, 24, 60, "Qua " + cfg.rooms[idx + 1].name, { travelTo: cfg.id + "_" + cfg.rooms[idx + 1].key })
          );
        }

        hotspots.push(
          HS("npc_" + idx, 236, 84, 56, 66, "Nói chuyện: " + (suspectMap[room.npc]?.name || room.npc))
        );

        if (idx === 0){
          hotspots.push(
            HS("body", 122, 118, 96, 34, "Khám nghiệm nạn nhân")
          );
        }

        cfg.clues.filter(clue => clue.room === idx).forEach(clue => {
          hotspots.push(
            HS(clue.itemId, clue.x, clue.y, clue.w, clue.h, clue.label, {
              pickupItem: clue.itemId,
              prop: clue.prop
            })
          );
        });

        const characters = [
          { type: "detective", x: idx === 0 ? 24 : 20, y: 96, scale: 2 }
        ];

        if (idx === 0){
          characters.push({ type: "corpse", x: 126, y: 118, scale: 2 });
        }

        characters.push({
          type: room.npc,
          x: 244,
          y: 94,
          scale: 2
        });

        return {
          id: sceneId,
          name: room.name,
          bg: cfg.theme + ":" + room.key,
          roomIndex: idx,
          npcId: room.npc,
          npcName: suspectMap[room.npc]?.name || room.npc,
          room: room,
          characters: characters,
          hotspots: hotspots
        };
      });

      const actions = [];

      actions.push(
        A(cfg.id + "_body_first", "Khám nghiệm nạn nhân", { scene: scenes[0].id, hotspot: "body" },
          { flagsNone: [bodyFlag] },
          { addFlags: [bodyFlag], say: cfg.bodyText },
          100
        )
      );

      actions.push(
        A(cfg.id + "_body_again", "Xem lại hiện trường", { scene: scenes[0].id, hotspot: "body" },
          { flagsAll: [bodyFlag] },
          { say: "Bạn xem lại tử thi và đối chiếu những chi tiết đã ghi chép. Hiện trường vẫn kể cùng một câu chuyện." },
          4
        )
      );

      cfg.rooms.forEach((room, idx) => {
        const sceneId = scenes[idx].id;
        const talkFlag = talkFlags[idx];

        actions.push(
          A(cfg.id + "_talk_first_" + idx, "Hỏi " + (suspectMap[room.npc]?.name || room.npc), { scene: sceneId, hotspot: "npc_" + idx },
            { flagsNone: [talkFlag] },
            { addFlags: [talkFlag], say: room.talk },
            1
          )
        );

        actions.push(
          A(cfg.id + "_talk_again_" + idx, "Hỏi lại " + (suspectMap[room.npc]?.name || room.npc), { scene: sceneId, hotspot: "npc_" + idx },
            { flagsAll: [talkFlag] },
            { say: room.repeat || "Người này không nói thêm điều gì mới." },
            0
          )
        );

        if (idx > 0){
          actions.push(
            A(cfg.id + "_prev_" + idx, "Qua " + cfg.rooms[idx - 1].name, { scene: sceneId, hotspot: "toPrev_" + idx },
              {},
              { gotoScene: scenes[idx - 1].id, say: "Bạn chuyển sang " + cfg.rooms[idx - 1].name + "." },
              18
            )
          );
        }

        if (idx < cfg.rooms.length - 1){
          actions.push(
            A(cfg.id + "_next_" + idx, "Qua " + cfg.rooms[idx + 1].name, { scene: sceneId, hotspot: "toNext_" + idx },
              {},
              { gotoScene: scenes[idx + 1].id, say: "Bạn chuyển sang " + cfg.rooms[idx + 1].name + "." },
              18
            )
          );
        }
      });

      cfg.clues.forEach((clue, idx) => {
        const sceneId = scenes[clue.room].id;
        actions.push(
          A(cfg.id + "_take_" + idx, "Nhặt " + clue.name, { scene: sceneId, hotspot: clue.itemId },
            { invNone: [clue.itemId] },
            { addInv: [clue.itemId], addFlags: [clueFlags[idx]], say: clue.say },
            80
          )
        );
      });

      return Object.assign({}, cfg, {
        startScene: scenes[0].id,
        accuseScene: scenes[0].id,
        scenes: scenes,
        items: items,
        actions: actions,
        evidenceFlags: [bodyFlag].concat(clueFlags),
        evidenceBoard: [{ flag: bodyFlag, label: "Khám nghiệm tử thi" }].concat(
          cfg.clues.map((clue, idx) => ({ flag: clueFlags[idx], label: clue.name }))
        )
      });
    });
  }

  const CASES = buildCases(CASE_DATA);
  let completed = new Set();

  function loadSave(){
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (typeof data.caseIndex === "number"){
        state.caseIndex = clamp(data.caseIndex, 0, CASES.length - 1);
      }
      if (Array.isArray(data.completed)){
        completed = new Set(data.completed);
      }
      if (typeof data.hudVisible === "boolean"){
        state.hudVisible = data.hudVisible;
      }
    } catch (err){
      console.warn("Không đọc được save:", err);
    }
  }

  function save(){
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        caseIndex: state.caseIndex,
        completed: setToArr(completed),
        hudVisible: state.hudVisible
      }));
    } catch (err){
      console.warn("Không ghi được save:", err);
    }
  }

  loadSave();

  function getScene(caseData, sceneId){
    return caseData.scenes.find(scene => scene.id === sceneId) || null;
  }

  function setDialogText(text){
    if (elDialogText){
      elDialogText.textContent = text || "…";
    }
  }

  function pushDialog(text){
    if (!text) return;
    state.dialogQueue.push(text);
    if (state.dialogQueue.length > 18){
      state.dialogQueue.shift();
    }
    setDialogText(state.dialogQueue[0]);
  }

  function nextDialog(){
    if (state.dialogQueue.length > 0){
      state.dialogQueue.shift();
    }
    setDialogText(state.dialogQueue[0] || "…");
  }

  btnNextDialog?.addEventListener("click", nextDialog);

  function showOverlay(title, html){
    if (!elOverlay) return;
    if (elOverlayTitle) elOverlayTitle.textContent = title;
    if (elOverlayBody) elOverlayBody.innerHTML = html;
    elOverlay.classList.remove("hidden");
    elOverlay.style.display = "flex";
  }

  function hideOverlay(){
    if (!elOverlay) return;
    elOverlay.classList.add("hidden");
    elOverlay.style.display = "none";
  }

  btnOverlayClose?.addEventListener("click", hideOverlay);
  elOverlay?.addEventListener("click", (e) => {
    if (e.target === elOverlay) hideOverlay();
  });

  function requestFullscreen(){
    const root = document.documentElement;
    if (!document.fullscreenElement){
      root.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  btnFullscreen?.addEventListener("click", requestFullscreen);

  function setHUDVisible(v){
    state.hudVisible = !!v;
    document.body.classList.toggle("hudHidden", !state.hudVisible);
    if (btnHUD){
      btnHUD.textContent = "🗂 Bảng: " + (state.hudVisible ? "ON" : "OFF");
    }
    fitCanvas();
    save();
  }

  btnHUD?.addEventListener("click", () => setHUDVisible(!state.hudVisible));

  document.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    if (key === "f") requestFullscreen();
    if (key === "h") setHUDVisible(!state.hudVisible);
    if (key === "m") btnMenu?.click();
    if (e.key === "Escape") hideOverlay();
  });

  function renderInventory(){
    if (!elInvSlots) return;
    const c = currentCase();
    elInvSlots.innerHTML = "";

    const invList = Array.from(state.inv.values());
    if (invList.length === 0){
      const slot = document.createElement("div");
      slot.className = "slot";
      slot.style.opacity = "0.75";
      slot.textContent = "(chưa có chứng cứ)";
      elInvSlots.appendChild(slot);
      return;
    }

    invList.forEach(itemId => {
      const item = c.items[itemId];
      const div = document.createElement("div");
      div.className = "slot" + (state.selectedItem === itemId ? " selected" : "");
      div.innerHTML = "<strong>" + escapeHtml(item?.name || itemId) + "</strong><span class=\"small\">" + escapeHtml(item?.desc || "") + "</span>";
      div.addEventListener("click", () => {
        state.selectedItem = state.selectedItem === itemId ? null : itemId;
        renderInventory();
        if (state.selectedItem && item){
          pushDialog("📎 " + item.name + ": " + item.desc);
        }
      });
      elInvSlots.appendChild(div);
    });
  }

  function updateTitles(){
    const c = currentCase();
    const s = currentScene();
    if (elCaseTitle){
      elCaseTitle.textContent = c.title + (completed.has(c.id) ? " ✅" : "");
    }
    if (elSceneTitle){
      elSceneTitle.textContent = (s ? s.name : "") + " · " + (state.caseIndex + 1) + "/10";
    }
  }

  function renderRoomTabs(){
    if (!elRoomTabs) return;
    const c = currentCase();

    elRoomTabs.innerHTML = c.scenes.map((scene, idx) => {
      const active = state.sceneId === scene.id ? " active" : "";
      return "<button class=\"roomChip" + active + "\" data-room=\"" + escapeHtml(scene.id) + "\">" +
        (idx + 1) + ". " + escapeHtml(scene.name) + "</button>";
    }).join("");

    elRoomTabs.querySelectorAll("[data-room]").forEach(btn => {
      btn.addEventListener("click", () => {
        const roomId = btn.getAttribute("data-room");
        if (!roomId || roomId === state.sceneId) return;
        state.sceneId = roomId;
        state.hoverHotspot = null;
        if (tooltip) tooltip.classList.add("hidden");
        pushDialog("🚪 Bạn chuyển sang " + (getScene(currentCase(), roomId)?.name || "phòng khác") + ".");
        afterStateChange({ inventory: false });
      });
    });
  }

  function evidenceReady(){
    const c = currentCase();
    return c.evidenceFlags.every(flag => state.flags.has(flag));
  }

  function updateAccuseButton(){
    if (!btnAccuse) return;
    const c = currentCase();
    const visible = evidenceReady() && state.sceneId === c.accuseScene;
    btnAccuse.style.display = visible ? "inline-flex" : "none";
  }

  function updateHintLine(){
    if (!elHintLine) return;
    const c = currentCase();
    const found = c.evidenceBoard.filter(entry => state.flags.has(entry.flag)).length;
    let text = "Tiến độ: " + found + "/" + c.evidenceBoard.length + " chứng cứ. Trở lại hiện trường khi đã đủ.";
    if (state.magnifierOn){
      const hintText = state.hintInfo?.text ? state.hintInfo.text.replace(/^🔎\s*/, "") : "Chưa có gợi ý.";
      text += " · " + hintText;
    }
    elHintLine.textContent = text;
  }

  function afterStateChange(opts){
    updateTitles();
    renderRoomTabs();
    updateAccuseButton();
    refreshHint();
    updateHintLine();
    if (opts?.inventory){
      renderInventory();
    }
    save();
  }

  function startCase(idx){
    state.caseIndex = clamp(idx, 0, CASES.length - 1);
    const c = currentCase();
    state.sceneId = c.startScene;
    state.flags = new Set();
    state.inv = new Set();
    state.selectedItem = null;
    state.dialogQueue = [];
    state.mistakes = 0;
    state.hoverHotspot = null;
    state.magnifierOn = false;
    state.hintInfo = null;

    pushDialog("🕵️ " + c.intro);
    pushDialog("Thu thập 3 manh mối, xem lại tử thi rồi quay về phòng đầu để buộc tội.");
    updateMagnifierUI();
    afterStateChange({ inventory: true });
    fitCanvas();
  }

  function actionApplicable(action, st){
    const req = action.requires || {};
    if (action.at.scene && action.at.scene !== st.sceneId) return false;
    if (req.flagsAll && !hasAll(st.flags, req.flagsAll)) return false;
    if (req.flagsNone && !hasNone(st.flags, req.flagsNone)) return false;
    if (req.invAll && !hasAll(st.inv, req.invAll)) return false;
    if (req.invNone && !hasNone(st.inv, req.invNone)) return false;
    return true;
  }

  function applyAction(action){
    const effects = action.effects || {};
    if (effects.addFlags) effects.addFlags.forEach(flag => state.flags.add(flag));
    if (effects.addInv) effects.addInv.forEach(item => state.inv.add(item));
    if (effects.removeInv) effects.removeInv.forEach(item => state.inv.delete(item));
    if (effects.gotoScene) state.sceneId = effects.gotoScene;
    if (effects.say) pushDialog(effects.say);

    if (state.selectedItem && !state.inv.has(state.selectedItem)){
      state.selectedItem = null;
    }

    afterStateChange({ inventory: true });
  }

  function getActionsForHotspot(sceneId, hotspotId){
    const c = currentCase();
    return c.actions.filter(action => action.at.scene === sceneId && action.at.hotspot === hotspotId);
  }

  function hashState(st){
    const flags = Array.from(st.flags).sort().join(",");
    const inv = Array.from(st.inv).sort().join(",");
    return st.sceneId + "|F:" + flags + "|I:" + inv;
  }

  function cloneState(st){
    return {
      sceneId: st.sceneId,
      flags: new Set(st.flags),
      inv: new Set(st.inv)
    };
  }

  function applyActionToState(action, st){
    const ns = cloneState(st);
    const effects = action.effects || {};
    if (effects.addFlags) effects.addFlags.forEach(flag => ns.flags.add(flag));
    if (effects.addInv) effects.addInv.forEach(item => ns.inv.add(item));
    if (effects.removeInv) effects.removeInv.forEach(item => ns.inv.delete(item));
    if (effects.gotoScene) ns.sceneId = effects.gotoScene;
    return ns;
  }

  function goalReached(st){
    const c = currentCase();
    const enoughEvidence = c.evidenceFlags.every(flag => st.flags.has(flag));
    return enoughEvidence && st.sceneId === c.accuseScene;
  }

  function dfsFindPath(){
    const c = currentCase();
    const start = {
      sceneId: state.sceneId,
      flags: new Set(state.flags),
      inv: new Set(state.inv)
    };
    const visited = new Set();
    const depthLimit = 32;

    function dfs(st, depth){
      const key = hashState(st);
      if (visited.has(key)) return null;
      visited.add(key);

      if (goalReached(st)) return [];
      if (depth >= depthLimit) return null;

      const actions = c.actions
        .filter(action => action.at.scene === st.sceneId)
        .filter(action => actionApplicable(action, st))
        .sort((a, b) => b.priority - a.priority);

      for (const action of actions){
        const nextState = applyActionToState(action, st);
        const result = dfs(nextState, depth + 1);
        if (result) return [action].concat(result);
      }
      return null;
    }

    return dfs(start, 0);
  }

  function refreshHint(){
    if (!state.magnifierOn){
      state.hintInfo = null;
      updateHintLine();
      return;
    }
    const path = dfsFindPath();
    if (!path){
      state.hintInfo = { text: "🔎 Không tìm thấy đường đi hợp lệ.", action: null };
    } else if (path.length === 0){
      state.hintInfo = { text: "🔎 Đã đủ chứng cứ. Hãy buộc tội tại hiện trường.", action: null };
    } else {
      state.hintInfo = { text: "🔎 Gợi ý: " + path[0].desc, action: path[0] };
    }
    updateHintLine();
  }

  function updateMagnifierUI(){
    if (btnMagnifier){
      btnMagnifier.textContent = "🔎 DFS: " + (state.magnifierOn ? "ON" : "OFF");
    }
  }

  btnMagnifier?.addEventListener("click", () => {
    state.magnifierOn = !state.magnifierOn;
    updateMagnifierUI();
    refreshHint();
    if (state.magnifierOn && state.hintInfo?.text){
      pushDialog(state.hintInfo.text);
    }
  });

  function renderChecklist(c){
    return c.evidenceBoard.map(entry => {
      const done = state.flags.has(entry.flag);
      return "<div class=\"checkRow" + (done ? " done" : "") + "\">" +
        "<span>" + (done ? "✅" : "⬜") + "</span><span>" + escapeHtml(entry.label) + "</span></div>";
    }).join("");
  }

  function renderMenuHTML(){
    const c = currentCase();
    const suspectsHTML = c.suspects.map(s => {
      return "<div class=\"card\">" +
        "<h3>" + escapeHtml(s.name) + "</h3>" +
        "<div class=\"meta\">Nghi phạm " + escapeHtml(s.id.toUpperCase()) + " · đang theo dõi</div>" +
      "</div>";
    }).join("");

    const campaignHTML = CASES.map((caseItem, idx) => {
      const done = completed.has(caseItem.id);
      const active = idx === state.caseIndex;
      return "<div class=\"card\">" +
        "<h3>" + escapeHtml(caseItem.title) + (done ? " ✅" : "") + "</h3>" +
        "<div class=\"meta\">" + escapeHtml(caseItem.intro) + "</div>" +
        "<button class=\"btn\" data-startcase=\"" + idx + "\">" +
          (active ? "Đang chơi" : (done ? "Chơi lại" : "Bắt đầu")) +
        "</button>" +
      "</div>";
    }).join("");

    const solvedBlock = completed.has(c.id)
      ? "<div class=\"card\"><h3>Kết luận đã mở</h3><div class=\"meta\">" + escapeHtml(c.solveText) + "</div></div>"
      : "<div class=\"card\"><h3>Mục tiêu</h3><div class=\"meta\">Khám nghiệm tử thi, lấy đủ 3 manh mối, rồi quay về phòng đầu để buộc tội.</div></div>";

    return "" +
      "<p>Điều khiển: click hotspot, click tab phòng để đổi phòng nhanh, F fullscreen, H bật/tắt bảng.</p>" +
      "<div class=\"grid\">" +
        "<div class=\"card\"><h3>Hồ sơ vụ hiện tại</h3><div class=\"meta\">" + escapeHtml(c.intro) + "</div></div>" +
        solvedBlock +
      "</div>" +
      "<div class=\"panelSection\">" +
        "<h3>Danh sách nghi phạm</h3>" +
        "<div class=\"grid\">" + suspectsHTML + "</div>" +
      "</div>" +
      "<div class=\"panelSection\">" +
        "<h3>Checklist điều tra</h3>" +
        "<div class=\"card checkList\">" + renderChecklist(c) + "</div>" +
      "</div>" +
      "<div class=\"panelSection\">" +
        "<h3>Campaign 10 vụ án</h3>" +
        "<div class=\"grid\">" + campaignHTML + "</div>" +
      "</div>" +
      "<div style=\"margin-top:12px; display:flex; gap:10px; flex-wrap:wrap;\">" +
        "<button class=\"btn danger\" id=\"btnResetSave\">🗑️ Xóa tiến độ</button>" +
      "</div>";
  }

  btnMenu?.addEventListener("click", () => {
    showOverlay("☰ Hồ sơ thám tử", renderMenuHTML());

    if (!elOverlayBody) return;
    elOverlayBody.querySelectorAll("[data-startcase]").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.getAttribute("data-startcase"), 10);
        hideOverlay();
        startCase(idx);
      });
    });

    elOverlayBody.querySelector("#btnResetSave")?.addEventListener("click", () => {
      completed = new Set();
      localStorage.removeItem(SAVE_KEY);
      hideOverlay();
      state.caseIndex = 0;
      startCase(0);
    });
  });

  function accuseUI(){
    const c = currentCase();
    const html = "" +
      "<p>Chọn nghi phạm để chốt vụ án. Bạn đã có " + c.evidenceBoard.filter(entry => state.flags.has(entry.flag)).length + "/" + c.evidenceBoard.length + " chứng cứ.</p>" +
      "<div class=\"grid\">" +
      c.suspects.map(s => {
        return "<div class=\"card\">" +
          "<h3>" + escapeHtml(s.name) + "</h3>" +
          "<div class=\"meta\">Sai " + state.mistakes + " lần trong vụ này.</div>" +
          "<button class=\"btn danger\" data-sus=\"" + escapeHtml(s.id) + "\">Buộc tội</button>" +
        "</div>";
      }).join("") +
      "</div>";
    showOverlay("⚖️ Buộc tội", html);

    elOverlayBody?.querySelectorAll("[data-sus]").forEach(btn => {
      btn.addEventListener("click", () => {
        const suspectId = btn.getAttribute("data-sus");
        hideOverlay();
        if (suspectId === c.correct){
          completed.add(c.id);
          save();
          pushDialog("✅ Bạn đã chốt đúng hung thủ: " + (c.suspects.find(s => s.id === suspectId)?.name || suspectId) + ".");
          endCaseUI();
        } else {
          state.mistakes++;
          pushDialog("❌ Sai rồi. Hãy đối chiếu lại tử thi và các món trong túi đồ.");
          afterStateChange({ inventory: false });
        }
      });
    });
  }

  btnAccuse?.addEventListener("click", accuseUI);

  function endCaseUI(){
    const c = currentCase();
    const nextIndex = state.caseIndex + 1;
    const doneAll = nextIndex >= CASES.length;

    const html = "" +
      "<div class=\"card\">" +
        "<h3>" + escapeHtml(c.title) + " ✅</h3>" +
        "<div class=\"meta\">" + escapeHtml(c.solveText) + "</div>" +
      "</div>" +
      "<div class=\"grid\">" +
        "<div class=\"card\"><h3>Lỗi buộc tội</h3><div class=\"meta\">" + state.mistakes + " lần</div></div>" +
        "<div class=\"card\"><h3>Tiến độ campaign</h3><div class=\"meta\">" + completed.size + "/10 vụ đã phá</div></div>" +
      "</div>" +
      (doneAll
        ? "<div class=\"card\"><h3>🎬 Hạ màn</h3><div class=\"meta\">Bạn đã phá xong toàn bộ 10 vụ án trong chiến dịch Darkite Detective.</div></div>"
        : "<div class=\"card\"><h3>➡️ Vụ tiếp theo</h3><div class=\"meta\">" + escapeHtml(CASES[nextIndex].title) + "</div><button id=\"btnNextCase\" class=\"btn\">Bắt đầu vụ tiếp theo</button></div>"
      ) +
      "<div class=\"card\"><h3>🔄 Chơi lại vụ này</h3><div class=\"meta\">Reset hoàn toàn hồ sơ hiện tại.</div><button id=\"btnReplayCase\" class=\"btn\">Chơi lại</button></div>";
    showOverlay("Kết quả điều tra", html);

    document.getElementById("btnNextCase")?.addEventListener("click", () => {
      hideOverlay();
      startCase(nextIndex);
    });

    document.getElementById("btnReplayCase")?.addEventListener("click", () => {
      hideOverlay();
      startCase(state.caseIndex);
    });
  }

  function inRect(px, py, rectData){
    return px >= rectData.x && py >= rectData.y && px <= (rectData.x + rectData.w) && py <= (rectData.y + rectData.h);
  }

  function getHotspotUnderPointer(mx, my){
    const scene = currentScene();
    if (!scene) return null;
    for (let i = scene.hotspots.length - 1; i >= 0; i--){
      const hotspot = scene.hotspots[i];
      if (hotspot.pickupItem && state.inv.has(hotspot.pickupItem)) continue;
      if (inRect(mx, my, hotspot.rect)) return hotspot;
    }
    return null;
  }

  function canvasToGameCoords(e){
    const bounds = canvas.getBoundingClientRect();
    const mx = (e.clientX - bounds.left) * (W / bounds.width);
    const my = (e.clientY - bounds.top) * (H / bounds.height);
    return { mx: Math.floor(mx), my: Math.floor(my) };
  }

  canvas.addEventListener("mousemove", (e) => {
    const point = canvasToGameCoords(e);
    const hotspot = getHotspotUnderPointer(point.mx, point.my);
    state.hoverHotspot = hotspot;

    if (tooltip){
      if (hotspot){
        tooltip.textContent = hotspot.label;
        tooltip.classList.remove("hidden");
        const wrap = stageWrap?.getBoundingClientRect() || canvas.getBoundingClientRect();
        tooltip.style.left = (e.clientX - wrap.left + 14) + "px";
        tooltip.style.top = (e.clientY - wrap.top + 16) + "px";
      } else {
        tooltip.classList.add("hidden");
      }
    }
  });

  canvas.addEventListener("mouseleave", () => {
    state.hoverHotspot = null;
    if (tooltip) tooltip.classList.add("hidden");
  });

  canvas.addEventListener("click", (e) => {
    const point = canvasToGameCoords(e);
    const hotspot = getHotspotUnderPointer(point.mx, point.my);

    if (!hotspot){
      pushDialog("… Bạn rà mắt quanh căn phòng nhưng chưa thấy gì mới.");
      return;
    }

    const actions = getActionsForHotspot(state.sceneId, hotspot.id);
    const action = actions.find(act => actionApplicable(act, state));

    if (!action){
      pushDialog("Bạn chưa thể làm điều đó lúc này.");
      return;
    }

    applyAction(action);
  });

  function drawHotspotOutline(hotspot, color){
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(hotspot.rect.x + 0.5, hotspot.rect.y + 0.5, hotspot.rect.w, hotspot.rect.h);
  }

  function render(){
    state.frame++;
    const c = currentCase();
    const s = currentScene();
    if (!s){
      requestAnimationFrame(render);
      return;
    }

    drawBackdrop(s.bg, c.accent, state.frame);
    drawScenePickupProps(s);

    for (const ch of s.characters){
      Characters.draw(ctx, ch.type, ch.x, ch.y, ch.scale, state.frame);
      if (ch.type !== "corpse"){
        rect(ch.x + 8, ch.y + 48, 20, 3, "rgba(0,0,0,.22)");
      }
    }

    if (state.hoverHotspot){
      drawHotspotOutline(state.hoverHotspot, "rgba(255,255,255,.45)");
    }

    if (state.magnifierOn && state.hintInfo?.action && state.hintInfo.action.at.scene === s.id){
      const target = s.hotspots.find(h => h.id === state.hintInfo.action.at.hotspot);
      if (target && !(target.pickupItem && state.inv.has(target.pickupItem))){
        const pulse = 0.28 + 0.20 * Math.sin(state.frame / 6);
        drawHotspotOutline(target, "rgba(77,199,255," + (pulse + 0.2).toFixed(3) + ")");
      }
    }

    requestAnimationFrame(render);
  }

  setHUDVisible(state.hudVisible);
  startCase(state.caseIndex || 0);
  fitCanvas();
  render();
})();
