/* characters.js */
(function(){
  const OUTLINE = "#0a0d16";
  const FEMALE_IDS = new Set([
    "violet","opal","elise","margo","mina","pella","nia","mara","aya","selene",
    "luma","bibi","lin","iris","may","becca","miri","ash"
  ]);

  const OVERRIDES = {
    detective: {
      variant: "detective",
      skin: "#f0c9a5",
      hair: "#2a1d16",
      coat: "#2e5cff",
      accent: "#51d6ff",
      pants: "#1b2230",
      shirt: "#dfe9f6",
      shoes: "#463126",
      hat: true,
      glasses: false
    },
    corpse: { variant: "corpse" },
    rowan: { variant: "robe", coat:"#151a24", accent:"#c8a96a", hat:false, shirt:"#e7e0d2" },
    sol:   { variant: "uniform", coat:"#1d242f", accent:"#a65a43", hat:false },
    vale:  { variant: "director", coat:"#5d1327", accent:"#ff5a7d", hat:true },
    korr:  { variant: "uniform", coat:"#243342", accent:"#46c0ff", hat:false },
    miri:  { variant: "dress", coat:"#2f4b7f", accent:"#ff5a7d", hat:false, longHair:true }
  };

  const SKIN = ["#f3c9a8","#e5b78f","#d8a37d","#c98b66","#f0d2b3"];
  const HAIR = ["#1d1b1c","#35251d","#47311d","#7a5a2a","#8a2a2a","#6c5ce7","#b5b6c9","#304c7a"];
  const COATS = ["#25324d","#2b4f74","#5e2030","#304939","#5b3a25","#1e1f2a","#3b335f","#27425e","#42514e"];
  const SHIRTS = ["#e9eef5","#dfe8f2","#f2e7d7","#e8edf8"];
  const PANTS = ["#1a1f2b","#25283a","#26231f","#202631"];
  const ACCENTS = ["#46c0ff","#37d79a","#ffb300","#ff5a6a","#8d7cff","#5cf0e0"];
  const SHOES = ["#3d2a22","#2b2f3b","#5a4134"];

  function hashStr(str){
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++){
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function hexToRgb(hex){
    const h = String(hex).replace("#", "");
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16)
    };
  }

  function rgba(hex, alpha){
    const rgb = hexToRgb(hex);
    return `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})`;
  }

  function pick(arr, hash, shift = 0){
    const idx = Math.abs((hash >>> shift) % arr.length);
    return arr[idx];
  }

  function getGeneratedLook(id){
    const h = hashStr(id);
    const feminine = FEMALE_IDS.has(id);
    const variants = feminine
      ? ["dress", "coat", "coat", "hood", "uniform"]
      : ["coat", "uniform", "hood", "robe", "coat"];
    return {
      variant: pick(variants, h, 2),
      skin: pick(SKIN, h, 4),
      hair: pick(HAIR, h, 8),
      coat: pick(COATS, h, 11),
      accent: pick(ACCENTS, h, 15),
      pants: pick(PANTS, h, 19),
      shirt: pick(SHIRTS, h, 22),
      shoes: pick(SHOES, h, 25),
      hat: ((h >>> 28) & 1) === 1 && !feminine,
      glasses: ((h >>> 27) & 1) === 1,
      beard: !feminine && ((h >>> 26) & 1) === 1,
      longHair: feminine || ((h >>> 24) & 1) === 1,
      scarf: ((h >>> 23) & 1) === 1
    };
  }

  const cache = new Map();

  function getLook(id){
    if (!cache.has(id)){
      const base = Object.assign({
        variant: "coat",
        skin: "#f0c9a5",
        hair: "#2b2b2b",
        coat: "#26344a",
        accent: "#46c0ff",
        pants: "#1a1f2b",
        shirt: "#e8edf5",
        shoes: "#403126",
        hat: false,
        glasses: false,
        beard: false,
        longHair: false,
        scarf: false
      }, getGeneratedLook(id), OVERRIDES[id] || {});
      cache.set(id, base);
    }
    return cache.get(id);
  }

  function block(ctx, ox, oy, u, x, y, w, h, fill){
    if (!fill || w <= 0 || h <= 0) return;
    ctx.fillStyle = fill;
    ctx.fillRect(
      Math.round(ox + x * u),
      Math.round(oy + y * u),
      Math.round(w * u),
      Math.round(h * u)
    );
  }

  function box(ctx, ox, oy, u, x, y, w, h, fill, outline = OUTLINE){
    block(ctx, ox, oy, u, x - 1, y - 1, w + 2, h + 2, outline);
    block(ctx, ox, oy, u, x, y, w, h, fill);
  }

  function drawEyes(ctx, ox, oy, u, skin){
    const highlight = rgba(skin, 0.75);
    block(ctx, ox, oy, u, 6, 6, 1, 1, "#0c1220");
    block(ctx, ox, oy, u, 9, 6, 1, 1, "#0c1220");
    block(ctx, ox, oy, u, 7, 8, 2, 1, highlight);
  }

  function drawHair(ctx, ox, oy, u, look){
    if (look.longHair){
      box(ctx, ox, oy, u, 4, 4, 8, 6, look.hair);
      block(ctx, ox, oy, u, 3, 8, 2, 6, look.hair);
      block(ctx, ox, oy, u, 11, 8, 2, 6, look.hair);
    } else {
      box(ctx, ox, oy, u, 4, 4, 8, 3, look.hair);
      block(ctx, ox, oy, u, 4, 7, 2, 1, look.hair);
      block(ctx, ox, oy, u, 10, 7, 2, 1, look.hair);
    }
  }

  function drawHat(ctx, ox, oy, u, look, kind = "fedora"){
    if (!look.hat) return;
    const hat = rgba(look.coat, 0.95);
    if (kind === "cap"){
      box(ctx, ox, oy, u, 4, 1, 8, 2, hat);
      box(ctx, ox, oy, u, 3, 3, 10, 1, hat);
      block(ctx, ox, oy, u, 9, 4, 4, 1, look.accent);
    } else {
      box(ctx, ox, oy, u, 5, 1, 6, 3, hat);
      box(ctx, ox, oy, u, 3, 4, 10, 1, hat);
      block(ctx, ox, oy, u, 6, 3, 4, 1, look.accent);
    }
  }

  function drawFace(ctx, ox, oy, u, look){
    box(ctx, ox, oy, u, 5, 5, 6, 5, look.skin);
    drawEyes(ctx, ox, oy, u, look.skin);
    if (look.glasses){
      block(ctx, ox, oy, u, 5, 6, 2, 1, "#9ad6ff");
      block(ctx, ox, oy, u, 8, 6, 2, 1, "#9ad6ff");
      block(ctx, ox, oy, u, 7, 6, 1, 1, "#2a3346");
    }
    if (look.beard){
      block(ctx, ox, oy, u, 5, 8, 6, 2, rgba(look.hair, 0.95));
    }
  }

  function drawLimbs(ctx, ox, oy, u, look, bodyTop = 11, bodyBottom = 20){
    box(ctx, ox, oy, u, 2, bodyTop, 2, bodyBottom - bodyTop - 1, look.coat);
    box(ctx, ox, oy, u, 12, bodyTop, 2, bodyBottom - bodyTop - 1, look.coat);
    block(ctx, ox, oy, u, 2, bodyBottom - 1, 2, 2, look.skin);
    block(ctx, ox, oy, u, 12, bodyBottom - 1, 2, 2, look.skin);

    box(ctx, ox, oy, u, 5, bodyBottom, 2, 5, look.pants);
    box(ctx, ox, oy, u, 9, bodyBottom, 2, 5, look.pants);
    box(ctx, ox, oy, u, 4, bodyBottom + 5, 4, 2, look.shoes);
    box(ctx, ox, oy, u, 8, bodyBottom + 5, 4, 2, look.shoes);
  }

  function drawTrench(ctx, ox, oy, u, look){
    box(ctx, ox, oy, u, 3, 11, 10, 10, look.coat);
    block(ctx, ox, oy, u, 7, 11, 2, 8, look.shirt);
    block(ctx, ox, oy, u, 7, 12, 2, 4, look.accent);
    block(ctx, ox, oy, u, 4, 12, 2, 6, rgba(look.coat, 0.8));
    block(ctx, ox, oy, u, 10, 12, 2, 6, rgba(look.coat, 0.8));
    block(ctx, ox, oy, u, 6, 19, 1, 2, look.shirt);
    block(ctx, ox, oy, u, 9, 19, 1, 2, look.shirt);
    drawLimbs(ctx, ox, oy, u, look, 12, 20);
  }

  function drawCoat(ctx, ox, oy, u, look){
    box(ctx, ox, oy, u, 4, 11, 8, 8, look.coat);
    block(ctx, ox, oy, u, 7, 11, 2, 6, look.shirt);
    block(ctx, ox, oy, u, 7, 12, 2, 3, look.accent);
    if (look.scarf){
      block(ctx, ox, oy, u, 5, 11, 6, 2, look.accent);
      block(ctx, ox, oy, u, 9, 13, 1, 5, look.accent);
    }
    drawLimbs(ctx, ox, oy, u, look, 12, 18);
  }

  function drawDress(ctx, ox, oy, u, look){
    box(ctx, ox, oy, u, 4, 11, 8, 6, look.coat);
    block(ctx, ox, oy, u, 6, 11, 4, 2, look.shirt);
    block(ctx, ox, oy, u, 7, 13, 2, 3, look.accent);
    box(ctx, ox, oy, u, 3, 16, 10, 4, rgba(look.coat, 0.92));
    block(ctx, ox, oy, u, 4, 18, 8, 2, look.coat);
    drawLimbs(ctx, ox, oy, u, look, 12, 19);
  }

  function drawUniform(ctx, ox, oy, u, look){
    box(ctx, ox, oy, u, 3, 11, 10, 8, look.coat);
    block(ctx, ox, oy, u, 5, 11, 6, 2, look.shirt);
    block(ctx, ox, oy, u, 8, 13, 1, 3, look.accent);
    box(ctx, ox, oy, u, 10, 13, 2, 2, look.accent);
    box(ctx, ox, oy, u, 4, 11, 2, 2, rgba(look.coat, 0.75));
    box(ctx, ox, oy, u, 10, 11, 2, 2, rgba(look.coat, 0.75));
    drawHat(ctx, ox, oy, u, Object.assign({}, look, { hat: true }), "cap");
    drawLimbs(ctx, ox, oy, u, look, 12, 18);
  }

  function drawHood(ctx, ox, oy, u, look){
    box(ctx, ox, oy, u, 4, 3, 8, 5, rgba(look.coat, 0.85));
    box(ctx, ox, oy, u, 4, 11, 8, 8, look.coat);
    block(ctx, ox, oy, u, 6, 11, 4, 3, look.shirt);
    block(ctx, ox, oy, u, 7, 14, 2, 2, look.accent);
    drawLimbs(ctx, ox, oy, u, look, 12, 18);
  }

  function drawRobe(ctx, ox, oy, u, look){
    box(ctx, ox, oy, u, 3, 11, 10, 11, look.coat);
    block(ctx, ox, oy, u, 6, 11, 4, 2, look.shirt);
    block(ctx, ox, oy, u, 7, 13, 2, 7, look.accent);
    block(ctx, ox, oy, u, 4, 20, 8, 2, rgba(look.coat, 0.7));
    box(ctx, ox, oy, u, 2, 12, 2, 8, look.coat);
    box(ctx, ox, oy, u, 12, 12, 2, 8, look.coat);
    block(ctx, ox, oy, u, 2, 20, 2, 2, look.skin);
    block(ctx, ox, oy, u, 12, 20, 2, 2, look.skin);
    box(ctx, ox, oy, u, 5, 22, 2, 3, look.shoes);
    box(ctx, ox, oy, u, 9, 22, 2, 3, look.shoes);
  }

  function drawDirector(ctx, ox, oy, u, look){
    drawTrench(ctx, ox, oy, u, look);
    block(ctx, ox, oy, u, 5, 14, 6, 1, "#f5c542");
    block(ctx, ox, oy, u, 11, 12, 2, 2, look.accent);
  }

  function drawShadow(ctx, ox, oy, u, accent){
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.fillRect(Math.round(ox + 2 * u), Math.round(oy + 25 * u), Math.round(12 * u), Math.round(2 * u));
    ctx.fillStyle = rgba(accent || "#46c0ff", 0.14);
    ctx.fillRect(Math.round(ox + 3 * u), Math.round(oy + 24 * u), Math.round(10 * u), Math.round(1 * u));
  }

  function drawHumanoid(ctx, look, x, y, scale, frame){
    const u = Math.max(1, scale);
    const bob = Math.round(Math.sin((frame / 9) + (x * 0.05)) * 0.8);
    const ox = Math.round(x);
    const oy = Math.round(y + bob);

    drawShadow(ctx, ox, oy, u, look.accent);
    block(ctx, ox, oy, u, 2, 2, 12, 24, rgba(look.accent, 0.08));

    if (look.variant === "detective" || look.variant === "director" || look.hat){
      drawHat(ctx, ox, oy, u, look, look.variant === "uniform" ? "cap" : "fedora");
    }
    drawHair(ctx, ox, oy, u, look);
    drawFace(ctx, ox, oy, u, look);

    switch (look.variant){
      case "detective":
        drawTrench(ctx, ox, oy, u, look);
        break;
      case "dress":
        drawDress(ctx, ox, oy, u, look);
        break;
      case "uniform":
        drawUniform(ctx, ox, oy, u, look);
        break;
      case "hood":
        drawHood(ctx, ox, oy, u, look);
        break;
      case "robe":
        drawRobe(ctx, ox, oy, u, look);
        break;
      case "director":
        drawDirector(ctx, ox, oy, u, look);
        break;
      default:
        drawCoat(ctx, ox, oy, u, look);
        break;
    }
  }

  function drawCorpse(ctx, x, y, scale){
    const u = Math.max(1, scale);
    const ox = Math.round(x);
    const oy = Math.round(y);

    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.fillRect(ox + 4 * u, oy + 18 * u, 18 * u, 3 * u);
    ctx.fillStyle = "rgba(255,46,76,0.20)";
    ctx.fillRect(ox + 6 * u, oy + 17 * u, 12 * u, 2 * u);

    box(ctx, ox, oy, u, 5, 7, 6, 4, "#f0c9a5");
    block(ctx, ox, oy, u, 5, 6, 6, 2, "#5f4f44");
    box(ctx, ox, oy, u, 9, 8, 10, 6, "#2c6cff");
    block(ctx, ox, oy, u, 11, 9, 5, 3, "#dfe9f6");
    box(ctx, ox, oy, u, 17, 9, 5, 3, "#1a2030");
    box(ctx, ox, oy, u, 18, 12, 4, 4, "#1a2030");
    box(ctx, ox, oy, u, 9, 13, 5, 4, "#1a2030");
    box(ctx, ox, oy, u, 14, 13, 5, 4, "#1a2030");
    box(ctx, ox, oy, u, 18, 15, 4, 2, "#403126");
    box(ctx, ox, oy, u, 8, 14, 2, 2, "#f0c9a5");
    block(ctx, ox, oy, u, 12, 15, 4, 1, "#ff2e4c");
  }

  function draw(ctx, type, x, y, scale = 2, frame = 0){
    if (type === "corpse"){
      drawCorpse(ctx, x, y, scale);
      return;
    }
    const look = getLook(type || "detective");
    drawHumanoid(ctx, look, x, y, scale, frame);
  }

  window.Characters = { draw };
})();
