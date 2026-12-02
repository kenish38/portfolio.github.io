// ===== O estúdio: um cruzamento visto de cima e um apocalipse zumbi, uma etapa por ferramenta =====
// Um jogo 2D desenhado num <canvas>, sem bibliotecas, visto de cima e de perto: um cruzamento de quatro ruas. Cada
// ferramenta é uma etapa de fazer o jogo:
//   Construir   cada clique ergue a próxima parte da cena: ruas e calçadas, prédios, lojas, carros abandonados, barricadas
//               e, por fim, árvores e detalhes (começa como a baseplate vazia do Roblox Studio, com o SpawnLocation no meio)
//   Iluminar    a noite cai; cada clique na beira de uma calçada põe um poste de luz (clicar num poste tira)
//   Interface   cada clique monta uma peça do HUD do jogo: vida, dinheiro, wave, a arma e o botão de upgrade
//   Programar   o script roda e os zumbis começam a andar: 10 waves, cada uma com zumbis mais rápidos e mais fortes
// Pular uma etapa faz as de antes sozinhas (a cena inteira sobe, os postes acendem, o HUD se monta).
// O jogador, de jaqueta dourada, fica no meio do cruzamento; os zumbis (gente vista de cima, como ele, em tamanho de gente
// perto dos carros) chegam pelas quatro ruas com os braços esticados. Cada
// zumbi segue o caminho mais curto até o meio (um mapa de distâncias feito uma vez por cena), contornando os carros, o
// ônibus e as barricadas; os tiros param nessas coisas, então é preciso mirar pelas brechas. Mira com o mouse (ou o dedo)
// e segura para atirar. Cada zumbi morto dá dinheiro; o upgrade troca a arma (pistola, rifle, metralhadora, minigun) e,
// depois da minigun, aumenta o dano.
// Leve de propósito: a cena é desenhada uma vez numa imagem (a de dia e a de noite, com a luz dos postes calculada pixel a
// pixel e arredondada com o ruído azul de js/backdrop.js, sem faixas). A cada quadro só entram por cima os zumbis, os tiros
// e os efeitos, desenhados em lotes (um caminho por cor), em listas de tamanho fixo (nada de lixo para o coletor de memória).
// Teclado: com a cena em foco, Enter age; no jogo, as setas giram a mira, o espaço atira e U faz o upgrade.
// Toque: na etapa do jogo, tocar e segurar mira e atira (por cima da cena a página não rola; rola fora dela).
// Menos movimento: a tela não treme, os zumbis não incham nem abrem o anel ao morrer e as obras aparecem sem pulinho; o
// jogo é o mesmo. Fora da tela, tudo pausa.
(function () {
  'use strict';
  // ---------- A luz da noite, pixel a pixel (na página ou no Worker) ----------
  // Cada pixel da cidade de dia (src) vezes a luz que chega nele: um azul fraco de lua em tudo (amb) e, perto de cada poste,
  // uma poça quente (warm) que cai em curva até R casas; em volta da luminária, um brilho somado (halo). Os telhados (roof)
  // não recebem a luz dos postes. A conta é feita em precisão total e arredondada uma vez só, com a máscara de ruído azul
  // (th), sem faixas nos degradês. Devolve os pixels da noite.
  function nightPixels(o) {
    var w = o.w, h = o.h, src = o.src, n = w * h, out = new Uint8ClampedArray(n * 4), AMB = o.amb, WARM = o.warm, HALO = o.halo;
    var I = new Float32Array(n), G2 = new Float32Array(n), k = o.k, cx = o.cx, cy = o.cy, th = o.th, roof = o.roof;
    o.lamps.forEach(function (L) {
      var lx = cx + L[0] * k, ly = cy + L[1] * k, R = o.R * k, R2 = R * R, hR = 0.8 * k, hR2 = hR * hR, own2 = 0.34 * k * 0.34 * k;
      var xa = Math.max(0, Math.floor(lx - R)), xb = Math.min(w - 1, Math.ceil(lx + R)), ya = Math.max(0, Math.floor(ly - R)), yb = Math.min(h - 1, Math.ceil(ly + R));
      for (var y = ya; y <= yb; y++) {
        var dy = y + 0.5 - ly, dy2 = dy * dy, row = y * w;
        if (dy2 >= R2) continue;
        for (var x = xa; x <= xb; x++) {
          var dx = x + 0.5 - lx, d2 = dx * dx + dy2;
          if (d2 >= R2) continue;
          var o2 = row + x, m = d2 < own2 ? roof[o2] * d2 / own2 : roof[o2];      // a luminária acende sempre (ela fica rente ao toldo), e o
          // toldo volta aos poucos à sombra em volta dela, sem borda
          if (m === 255) continue;
          var s = 1 - m / 255, f = 1 - d2 / R2; I[o2] += f * f * s;
          if (d2 < hR2) { var g = 1 - Math.sqrt(d2 / hR2); G2[o2] += g * g * g * s; }
        }
      }
    });
    for (var y = 0, i = 0; y < h; y++) {
      var my = (y & 63) << 6;
      for (var x = 0; x < w; x++, i++) {
        var t = th[my | (x & 63)], li = I[i], gl = G2[i] * 0.9, j = i << 2;
        var r = src[j] * (AMB[0] + WARM[0] * li) + HALO[0] * gl + t, g2 = src[j + 1] * (AMB[1] + WARM[1] * li) + HALO[1] * gl + t, b = src[j + 2] * (AMB[2] + WARM[2] * li) + HALO[2] * gl + t;
        out[j] = r > 255 ? 255 : r; out[j + 1] = g2 > 255 ? 255 : g2; out[j + 2] = b > 255 ? 255 : b; out[j + 3] = 255;
      }
    }
    return out;
  }
  // No Worker (a noite do estúdio é calculada fora da página): só a conta
  if (typeof document === 'undefined') {
    self.onmessage = function (e) { var o = e.data, out = nightPixels(o); self.postMessage({ id: o.id, w: o.w, h: o.h, buf: out.buffer }, [out.buffer]); };
    return;
  }
  var me = document.currentScript && document.currentScript.src;
  var root = document.documentElement, box = document.querySelector('.studio');
  if (!box) return;
  var canvas = box.querySelector('.studio__canvas'), ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) return;
  root.classList.add('has-studio');
  function mq(q) { return !!(window.matchMedia && window.matchMedia(q).matches); }
  var reduced = mq('(prefers-reduced-motion: reduce)'), coarse = mq('(pointer: coarse)');
  function one(s) { return box.querySelector(s); }
  function all(s) { return Array.prototype.slice.call(box.querySelectorAll(s)); }
  var toolBtns = all('.tool'), infos = all('.studio__info'), infoBox = one('.studio__infos'), hint = one('.studio__hint');
  var codeEl = one('.studio__code'), said = one('.studio__said'), hurtEl = one('.studio__hurt');
  var banner = one('.studio__banner'), bannerTitle = one('.studio__banner-title'), bannerText = one('.studio__banner-text'), bannerBtn = one('.studio__banner-btn');
  var resetBtn = one('.studio__reset'), nextBtn = one('.studio__next');
  var nextLabel = one('.studio__next-label'), nextName = one('.studio__next-name'), nextCount = one('.studio__next-count');
  var hud = {
    hp: one('.hud__hp'), hpBar: one('.hud__hp-bar i'), hpN: one('.hud__hp-n'),
    money: one('.hud__money'), moneyN: one('.hud__money-n'),
    wave: one('.hud__wave'), waveN: one('.hud__wave-n'),
    gun: one('.hud__gun'), gunName: one('.hud__gun-name'), ammo: one('.hud__ammo'), reload: one('.hud__reload i'),
    up: one('.hud__up'), upWhat: one('.hud__up-what'), upPrice: one('.hud__up-price'), pause: one('.hud__pause')
  };
  function pt() { return root.lang === 'pt-BR'; }
  function tr(pair) { return pair[pt() ? 1 : 0]; }
  function now() { return performance.now(); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function hash(i, j, k) { var h = Math.imul(i + 1013, 374761393) ^ Math.imul(j + 7919, 668265263) ^ Math.imul(k + 31, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  var CSS = {};
  function rgb(c, k) {                  // a cor [r, g, b] (vezes k), em texto para o canvas; guardada para não refazer a conta
    k = k === undefined ? 1 : k;
    var r = Math.round(clamp(c[0] * k, 0, 255)), g = Math.round(clamp(c[1] * k, 0, 255)), b = Math.round(clamp(c[2] * k, 0, 255)), key = (r << 16) | (g << 8) | b;
    return CSS[key] || (CSS[key] = 'rgb(' + r + ',' + g + ',' + b + ')');
  }
  function easeBack(t) { var c = 1.6; t -= 1; return 1 + (c + 1) * t * t * t + c * t * t; }
  var TAU = Math.PI * 2, T = now();

  // ---------- As cores ----------
  var C = {
    base: [104, 106, 112], grid: [116, 118, 124], asph: [62, 66, 73], walk: [164, 167, 170],
    dash: [222, 190, 96], zebra: [226, 226, 220], pad: [86, 90, 98], padL: [178, 182, 190], lot: [104, 106, 110], curb: [196, 198, 200], joint: [146, 149, 152]
  };
  var TOWERS = [[152, 166, 184], [184, 172, 142], [130, 146, 130], [198, 188, 174], [142, 134, 152]];
  var TREES = [[86, 150, 72], [98, 162, 84], [74, 138, 78]];
  var CARS = [[214, 72, 64], [240, 200, 82], [70, 128, 210], [236, 236, 232], [72, 74, 80], [96, 178, 120]];
  var SHOPS = [[196, 182, 160], [170, 186, 196], [204, 168, 150], [176, 196, 170], [190, 176, 204]];
  var AWNS = [[[214, 72, 64], [240, 236, 226]], [[52, 120, 92], [236, 232, 220]], [[64, 98, 176], [236, 236, 236]], [[236, 170, 60], [252, 244, 224]], [[150, 76, 140], [240, 228, 236]]];

  // ---------- O tamanho: a escala e o que aparece ----------
  // S: pontos da página por casa. A cena mostra 12 casas no lado menor (bem perto do cruzamento); o jogador fica no meio (0, 0).
  var W = 1, H = 1, dpr = 1, S = 20, PX = 0.05, view = { x0: -10, x1: 10, y0: -10, y1: 10 }, real = null, sized = false, sizeTimer = 0;
  function size(entries) {
    var r = canvas.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    real = (window.HRPixels && HRPixels.read(entries)) || real;
    var px = window.HRPixels ? HRPixels.size(W, H, real, 2) : [Math.round(W * Math.min(window.devicePixelRatio || 1, 2)), Math.round(H * Math.min(window.devicePixelRatio || 1, 2))];
    if (canvas.width !== px[0] || canvas.height !== px[1]) { canvas.width = px[0]; canvas.height = px[1]; }
    dpr = px[0] / W;
    S = clamp(Math.min(W, H) / 12, 18, 60);
    PX = 1 / (S * dpr);
    view = { x0: -W / 2 / S, x1: W / 2 / S, y0: -H / 2 / S, y1: H / 2 / S };
    // a cidade de novo (o que aparece depende do tamanho): na primeira vez na hora; depois, quando o tamanho parar de mudar
    clearTimeout(sizeTimer);
    if (!sized) { sized = true; remake(); } else sizeTimer = setTimeout(remake, 140);
    wake();
  }
  function remake() { genCity(); makeSlots(); previewSlot = null; paintDay(); pathOk = false; makeSprites(); wake(); }
  function world(c, ox, oy) { c.setTransform(S * dpr, 0, 0, S * dpr, W * dpr / 2 + (ox || 0), H * dpr / 2 + (oy || 0)); }

  // ---------- O cruzamento ----------
  // A cena é um cruzamento visto de perto: duas ruas de mão dupla que se cruzam no meio, onde o jogador fica (em cima do
  // SpawnLocation), calçadas dos dois lados e, nas quatro esquinas, um prédio alto e lojas ao longo das calçadas. Na rua
  // ficam carros abandonados, um ônibus, barreiras de concreto, sacos de areia e caixotes: os zumbis contornam, e os tiros
  // param neles (é preciso mirar pelas brechas). Os zumbis só chegam pelas quatro ruas: as esquinas são sólidas.
  // Cada coisa: k (o tipo), cx, cy (o meio) e hw, hh, a (meia largura, meia altura e o giro) ou r (o raio, das redondas).
  // Num braço da rua (0 direita, 1 esquerda, 2 embaixo, 3 em cima), t é a distância do meio e s o lado (-RW a RW); a pista
  // que chega ao cruzamento é a de s < 0 (quem chega anda pela direita).
  // A regra das barricadas: numa mesma altura do braço só uma pista fica fechada, e entre coisas de pistas diferentes há
  // pelo menos 1,6 de rua livre. Assim até o chefão sempre tem por onde passar (em zigue-zague).
  var RW = 1.9, SWK = 0.8, EDGE = RW + SWK, CURB = RW + 0.36, FAR = 40;
  var STEPS = [['Streets', 'Ruas'], ['Buildings', 'Prédios'], ['Shops', 'Lojas'], ['Abandoned cars', 'Carros'], ['Barricades', 'Barricadas'], ['Trees and details', 'Árvores']];   // curtos: cabem no botão do canto até num celular de 320 px
  var ORDER = { mass: 0, cone: 1, bags: 2, crate: 2, dumpster: 2, barrier: 3, sand: 3, car: 4, bus: 4, shop: 5, tower: 6, tree: 7, hydrant: 7 };
  var HZ = { car: 0.45, bus: 0.8, barrier: 0.32, sand: 0.3, crate: 0.36, dumpster: 0.5, bags: 0.3, shop: 1.3, tree: 1.5, hydrant: 0.35, cone: 0.28 };   // a altura (para a sombra)
  var items = [], lamps = [];
  var built = 0, stepT = [], stepEnd = [], fin = [];
  var ARMS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  function onArm(arm, t, s) { var u = ARMS[arm]; return [u[0] * t - u[1] * s, u[1] * t + u[0] * s]; }
  function armAngle(arm) { var u = ARMS[arm]; return Math.atan2(u[1], u[0]) + Math.PI / 2; }      // o giro de algo comprido deitado ao longo do braço
  function box2(x0, y0, x1, y1) { return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: Math.abs(x1 - x0) / 2, hh: Math.abs(y1 - y0) / 2, a: 0 }; }   // de canto a canto
  function place(o, k, step, extra) {
    o.k = k; o.step = step; o.d = Math.hypot(o.cx, o.cy);
    if (extra) for (var key in extra) o[key] = extra[key];
    if (o.hw !== undefined) { o.a = o.a || 0; o.ca = Math.cos(o.a); o.sa = Math.sin(o.a); }
    items.push(o); return o;
  }
  // no braço: um retângulo (meia largura w de lado, meia altura h ao longo do braço), girado de mais "tilt"; ou um redondo
  function onArmBox(arm, t, s, w, h, tilt, k, step, extra) { var p = onArm(arm, t, s); return place({ cx: p[0], cy: p[1], hw: w, hh: h, a: armAngle(arm) + (tilt || 0) }, k, step, extra); }
  function onArmDot(arm, t, s, r, k, step, extra) { var p = onArm(arm, t, s); return place({ cx: p[0], cy: p[1], r: r }, k, step, extra); }
  // o que fica em cada braço, de dentro para fora: [t, pista (-1 a que chega, 1 a que sai), tipo, giro, cor, queimado]
  var ARM_STUFF = [
    [[3.85, -1, 'barrier'], [4.5, -1, 'crate', 0.25], [7.5, 1, 'car', -0.28, 0], [10.85, 1, 'bus', 0.04]],
    [[3.95, -1, 'sand', -0.16], [4.75, -1, 'crate', -0.3], [7.8, 1, 'car', 0.42, 2], [10.0, 1, 'car', 1.45, 4, true]],
    [[3.85, -1, 'barrier'], [6.7, 1, 'car', 0.3, 5], [8.6, 1, 'crate', 0.4]],
    [[3.95, -1, 'sand', 0.16], [7.0, 1, 'car', -0.35, 1], [9.7, 1, 'car', 1.4, 3, true]]
  ];
  function genCity() {
    items = [];
    var XM = Math.max(view.x1, -view.x0) + 4, YM = Math.max(view.y1, -view.y0) + 4, q, x, y, w, n, E = EDGE + 0.04;
    for (q = 0; q < 4; q++) {
      var sx = q & 1 ? 1 : -1, sy = q & 2 ? 1 : -1;
      // a esquina inteira é sólida; os prédios e as lojas são desenhados em cima dela
      place(box2(sx * EDGE, sy * EDGE, sx * FAR, sy * FAR), 'mass', 1, { solid: true, hidden: true });
      // o prédio da esquina, alto (a sombra comprida cai na rua)
      var tw = 3.3 + 0.8 * hash(q, 1, 1), th = 3.3 + 0.8 * hash(q, 2, 1);
      place(box2(sx * E, sy * E, sx * (E + tw), sy * (E + th)), 'tower', 1, { c: TOWERS[q % TOWERS.length], z: 3.4 + 2.2 * hash(q, 3, 1), heli: q === 1, tank: q === 2, ac: 2 + (q % 2), seed: q * 97 + 5 });
      // as lojas ao longo da rua de cima ou de baixo e da rua do lado, com o toldo virado para a calçada; atrás delas,
      // prédios mais altos (só um pedaço aparece, na beira da cena)
      for (x = E + tw + 0.16, n = 0; x < XM; n++) {
        w = 2.3 + 0.9 * hash(q, n, 2);
        place(box2(sx * x, sy * E, sx * (x + w), sy * (E + 2.3)), 'shop', 2, { c: SHOPS[(q + n) % SHOPS.length], aw: AWNS[(q * 3 + n) % AWNS.length], fx: 0, fy: -sy, seed: q * 31 + n });
        place(box2(sx * x, sy * (E + 2.5), sx * (x + w), sy * (E + 6.2)), 'tower', 1, { c: TOWERS[(q + n + 2) % TOWERS.length], z: 2.6 + 1.6 * hash(q, n, 4), ac: 1 + (n % 2), seed: q * 53 + n * 7 });
        x += w + 0.12;
      }
      for (y = E + th + 0.16, n = 0; y < YM; n++) {
        w = 2.3 + 0.9 * hash(q, n, 3);
        place(box2(sx * E, sy * y, sx * (E + 2.3), sy * (y + w)), 'shop', 2, { c: SHOPS[(q + n + 1) % SHOPS.length], aw: AWNS[(q * 3 + n + 1) % AWNS.length], fx: -sx, fy: 0, seed: q * 37 + n });
        if (y > E + 6.3) place(box2(sx * (E + 2.5), sy * y, sx * (E + 6.2), sy * (y + w)), 'tower', 1, { c: TOWERS[(q + n + 3) % TOWERS.length], z: 2.6 + 1.6 * hash(q, n, 5), ac: 1 + (n % 2), seed: q * 59 + n * 5 });
        y += w + 0.12;
      }
    }
    for (var arm = 0; arm < 4; arm++) {
      ARM_STUFF[arm].forEach(function (o) {
        var t = o[0], ln = o[1], k = o[2], tilt = o[3] || 0;
        if (k === 'barrier') { onArmBox(arm, t, ln * 0.56, 0.21, 0.43, Math.PI / 2, k, 4, { solid: true }); onArmBox(arm, t, ln * 1.44, 0.21, 0.43, Math.PI / 2, k, 4, { solid: true }); }
        else if (k === 'sand') onArmBox(arm, t, ln * 1.0, 0.95, 0.27, tilt, k, 4, { solid: true });
        else if (k === 'crate') onArmBox(arm, t, ln * 1.3, 0.31, 0.31, tilt, k, 4, { solid: true });
        else if (k === 'car') onArmBox(arm, t, ln * 0.95, 0.47, 0.94, tilt, k, 3, { solid: true, c: CARS[o[4]], wreck: !!o[5] });
        else if (k === 'bus') onArmBox(arm, t, ln * 0.98, 0.58, 2.1, tilt, k, 3, { solid: true });
      });
      // os cones na pista aberta, logo depois da faixa (como num posto de controle)
      onArmDot(arm, 3.4, 0.45, 0.13, 'cone', 4); onArmDot(arm, 3.45, 1.55, 0.13, 'cone', 4);
      // na calçada: o hidrante perto da esquina, uma caçamba (com os sacos de lixo do lado do cruzamento) e as árvores
      onArmDot(arm, 3.55, -(RW + 0.34), 0.15, 'hydrant', 5, { solid: true });
      if (arm !== 3) { onArmBox(arm, 4.25, RW + 0.42, 0.36, 0.62, 0, 'dumpster', 5, { solid: true }); onArmDot(arm, 3.3, RW + 0.4, 0.27, 'bags', 5, { seed: arm }); }
      [[5.7, 1], [6.3, -1], [10.4, 1], [11.0, -1]].forEach(function (tp, m) { onArmDot(arm, tp[0], tp[1] * (RW + 0.46), 0.2, 'tree', 5, { solid: true, cr: 0.52, c: TREES[(arm + m) % 3] }); });
    }
    items.sort(function (a, b) { return ORDER[a.k] - ORDER[b.k] || a.d - b.d; });
  }
  // a distância de um ponto até a coisa mais perto da cena (com a copa das árvores, o toldo das lojas e os postes): os
  // detalhes do chão, as manchas e os postes só vão onde não encostam em nada
  function clearance(x, y, skipLamps) {
    var best = 99, i, it, d;
    for (i = 0; i < items.length; i++) {
      it = items[i];
      var dx = x - it.cx, dy = y - it.cy;
      if (it.r !== undefined) d = Math.hypot(dx, dy) - (it.cr || it.r) - (it.k === 'cone' ? 0.06 : 0);
      else { var lx = dx * it.ca + dy * it.sa, ly = -dx * it.sa + dy * it.ca; d = Math.hypot(Math.max(Math.abs(lx) - it.hw, 0), Math.max(Math.abs(ly) - it.hh, 0)) - (it.k === 'shop' ? 0.34 : 0); }
      if (d < best) best = d;
    }
    if (!skipLamps) for (i = 0; i < lamps.length; i++) { d = Math.hypot(x - lamps[i].x, y - lamps[i].y) - 0.18; if (d < best) best = d; }
    return best;
  }
  function onRoad(x, y, m) { return (Math.abs(y) < RW - m || Math.abs(x) < RW - m) && !(Math.abs(x) < 0.8 + m && Math.abs(y) < 0.8 + m); }
  // a obra: as peças de uma etapa entram do meio para fora (DELAY por casa de distância), cada uma num pulinho
  var DELAY = 40, POP = 420, RIPPLE = 1000;
  function seen(it) { var b = bounds(it); return b[2] > view.x0 && b[0] < view.x1 && b[3] > view.y0 && b[1] < view.y1; }
  function maxD(s) { var m = 0; items.forEach(function (it) { if (it.step === s && !it.hidden && seen(it)) m = Math.max(m, it.d); }); return m; }
  function startStep(s, instant) {
    stepT[s] = now();
    stepEnd[s] = stepT[s] + (instant || reduced ? 0 : s === 0 ? RIPPLE : maxD(s) * DELAY + POP);
    fin[s] = stepEnd[s] <= stepT[s];
    if (s === 0 && !instant && !reduced) { fin[0] = true; paintTo(rippleX, rippleC); fin[0] = false; }      // a cena com as ruas, revelada numa onda
    if (fin[s]) { paintDay(); pathOk = false; }
  }
  function buildNext() {
    if (built >= STEPS.length || T < (stepEnd[built - 1] || 0)) return;
    startStep(built++);
    updateNext();
    wake();
  }
  function ensureCity() {               // as outras etapas precisam da cidade: o que falta sobe de uma vez
    if (built >= STEPS.length && fin[STEPS.length - 1]) return;
    for (var s = 0; s < STEPS.length; s++) { if (s >= built) stepT[s] = now(); stepEnd[s] = now(); fin[s] = true; }
    built = STEPS.length;
    paintDay(); pathOk = false; updateNext();
  }
  function checkSteps() {               // uma etapa terminou de entrar: vai para a imagem da cidade
    for (var s = 0; s < built; s++) if (!fin[s] && T >= stepEnd[s]) {
      fin[s] = true; paintDay(); pathOk = false;
      if (s === STEPS.length - 1) celebrate(tr(['City ready!', 'Cidade pronta!']));
      updateNext();
    }
  }
  function building() { for (var s = 0; s < built; s++) if (!fin[s]) return true; return false; }

  // ---------- Os postes ----------
  var LAMP_R = 4.2, MAXLAMPS = 4, AWN_OUT = 0.44;      // AWN_OUT: até onde o toldo passa da fachada da loja (com as ondinhas)       // só 4 postes: a luz alcança um pouco mais longe
  function inView(x, y, m) { return x > view.x0 + m && x < view.x1 - m && y > view.y0 + m && y < view.y1 - m; }
  // As vagas dos postes: pontos fixos na beira das calçadas (as quatro esquinas e, de 0,25 em 0,25 casa, ao longo das guias),
  // só os que não encostam em nada (árvore, hidrante, caçamba, sacos de lixo). O clique e a prévia vão para a vaga livre mais
  // perto do mouse; a prévia só troca de vaga quando a nova fica claramente mais perto (folga de 0,15 casa). Antes, o poste
  // escorregava pela guia em passos até achar lugar, e em cima de uma árvore a prévia ia e voltava a cada movimento.
  var SLOTS = [], SLIP = 0.15;
  function makeSlots() {
    SLOTS = [];
    var ex = Math.max(view.x1, -view.x0) + 0.5, ey = Math.max(view.y1, -view.y0) + 0.5, t;
    function add(x, y) { if (inView(x, y, 0.3) && clearance(x, y, true) > 0.14) SLOTS.push([x, y]); }
    add(CURB, CURB); add(-CURB, CURB); add(CURB, -CURB); add(-CURB, -CURB);
    for (t = CURB + 0.25; t < ex; t += 0.25) { add(t, CURB); add(t, -CURB); add(-t, CURB); add(-t, -CURB); }
    for (t = CURB + 0.25; t < ey; t += 0.25) { add(CURB, t); add(-CURB, t); add(CURB, -t); add(-CURB, -t); }
  }
  // a vaga livre mais perto de (x, y), até 3 casas; keep: a vaga de antes, que fica enquanto não houver uma bem mais perto
  function snapLamp(x, y, keep) {
    var best = null, bd = Infinity;
    for (var i = 0; i < SLOTS.length; i++) { var q = SLOTS[i], d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = q; } }
    if (keep) { var dk = Math.hypot(keep[0] - x, keep[1] - y); if (dk < 3 && dk <= bd + SLIP) return keep; }
    return bd < 3 ? best : null;
  }
  // o que um clique em (x, y) faz: tira o poste que está ali (ou perto da vaga) ou põe um na vaga; a prévia mostra o mesmo
  var previewSlot = null;
  function lampTarget(x, y, sticky) {
    var i = lampNear(x, y, 0.7);
    if (i >= 0) return { remove: i, p: [lamps[i].x, lamps[i].y] };
    var q = snapLamp(x, y, sticky ? previewSlot : null);
    if (sticky) previewSlot = q;
    if (!q) return null;
    i = lampNear(q[0], q[1], 0.8);
    return i >= 0 ? { remove: i, p: [lamps[i].x, lamps[i].y] } : { p: q };
  }
  // os postes do Iluminar automático: as quatro esquinas, depois um longe em cada rua (alternando o lado) e, por fim, os do
  // meio das calçadas; sempre na vaga livre mais perto do ponto pedido
  function autoSpots() {
    var out = [], ex = Math.min(view.x1, -view.x0), ey = Math.min(view.y1, -view.y0);
    function take(x, y) {
      var q = snapLamp(x, y);
      if (!q || Math.hypot(q[0] - x, q[1] - y) > 1.2 || !inView(q[0], q[1], 0.5)) return;
      for (var i = 0; i < out.length; i++) if (Math.hypot(out[i][0] - q[0], out[i][1] - q[1]) < 1.6) return;
      out.push(q);
    }
    take(CURB, CURB); take(-CURB, CURB); take(CURB, -CURB); take(-CURB, -CURB);
    var arm, t, s1, sg;
    for (arm = 0; arm < 4; arm++) { t = Math.min(7.2, (arm < 2 ? ex : ey) - 0.8); s1 = arm % 2 ? CURB : -CURB; sg = arm % 2 ? -1 : 1; if (arm < 2) take(sg * t, s1); else take(s1, sg * t); }
    for (arm = 0; arm < 4; arm++) { s1 = arm % 2 ? -CURB : CURB; sg = arm % 2 ? -1 : 1; if (arm < 2) take(sg * 4.9, s1); else take(s1, sg * 4.9); }
    return out.slice(0, MAXLAMPS);
  }
  function lampNear(x, y, d) { for (var i = 0; i < lamps.length; i++) if (Math.hypot(lamps[i].x - x, lamps[i].y - y) < d) return i; return -1; }
  function toggleLamp(x, y) {            // põe ou tira um poste (o mesmo que a prévia mostra); devolve false quando o clique não mudou nada
    var t = lampTarget(x, y, !!hover);
    if (!t) return false;
    if (t.remove !== undefined) { lamps.splice(t.remove, 1); lampsChanged(); return true; }
    if (lamps.length >= MAXLAMPS) return false;
    addLamp(t.p[0], t.p[1]);
    return true;
  }
  function addLamp(x, y) { lamps.push({ x: x, y: y, t: now() }); lampsChanged(); burst(x, y, 10, 1, 1.4, 0.45); }
  function autoLamp() {
    var spots = autoSpots();
    for (var i = 0; i < spots.length; i++) if (lampNear(spots[i][0], spots[i][1], 0.8) < 0) { addLamp(spots[i][0], spots[i][1]); return; }
  }
  function ensureLamps() { if (lamps.length) return; autoSpots().slice(0, MAXLAMPS).forEach(function (p) { lamps.push({ x: p[0], y: p[1], t: now() }); }); lampsChanged(); }
  function lampsChanged() { paintDay(true); updateNext(); wake(); }

  // ---------- A imagem da cidade (de dia) ----------
  var dayC = document.createElement('canvas'), dayX = dayC.getContext('2d');
  var nightC = document.createElement('canvas'), nightX = nightC.getContext('2d');
  var oldC = document.createElement('canvas'), oldX = oldC.getContext('2d');           // a noite de antes de mudar um poste (a luz acende devagar)
  var shadeC = document.createElement('canvas'), shadeX = shadeC.getContext('2d');
  var rippleC = document.createElement('canvas'), rippleX = rippleC.getContext('2d');
  // nightOk: a noite (nightC) é a da cidade de agora; nightHas: há uma noite nela (talvez a de antes de mudar), que pode
  // ficar na tela enquanto a nova é calculada (no Worker)
  var nightOk = false, nightHas = false, lampFade = 1, lampFadeT = 0, fadeOnReady = false, dayVer = 0;
  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function fit(c) { if (c.width !== canvas.width || c.height !== canvas.height) { c.width = canvas.width; c.height = canvas.height; } }
  function paintDay(lampChange) {
    // com um poste novo, a noite de agora vai para oldC; a nova entra por cima dela devagar quando chegar (finishNight)
    if (lampChange && nightOk) { fit(oldC); oldX.setTransform(1, 0, 0, 1, 0, 0); oldX.clearRect(0, 0, oldC.width, oldC.height); oldX.drawImage(nightC, 0, 0); fadeOnReady = true; }
    paintTo(dayX, dayC);
    dayVer++;
    nightOk = false;
    if (nightGoal > 0 || night > 0) relight();
  }
  function paintTo(c, cv) {
    fit(cv);
    c.setTransform(1, 0, 0, 1, 0, 0);
    world(c);
    if (fin[0]) ground(c); else baseplate(c);
    var i, it;
    // as sombras: todas numa camada só (preta) que entra de uma vez, meio transparente (sombra sobre sombra não escurece mais)
    fit(shadeC); shadeX.setTransform(1, 0, 0, 1, 0, 0); shadeX.clearRect(0, 0, shadeC.width, shadeC.height); world(shadeX);
    shadeX.fillStyle = '#000'; shadeX.strokeStyle = '#000';
    for (i = 0; i < items.length; i++) { it = items[i]; if (fin[it.step]) shadow(shadeX, it); }
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 0.3; c.drawImage(shadeC, 0, 0); c.globalAlpha = 1; world(c);
    // as coisas baixas (na rua e na calçada), as lojas, a sombra dos prédios altos no telhado das lojas, os prédios e, por
    // cima, as árvores e os postes
    drawPass(c, 1, 4); drawPass(c, 5, 5); roofShade(c); drawPass(c, 6, 6); drawPass(c, 7, 7);
    for (i = 0; i < lamps.length; i++) drawLamp(c, lamps[i]);
  }
  function drawPass(c, a, b) { for (var i = 0; i < items.length; i++) { var it = items[i], o = ORDER[it.k]; if (o >= a && o <= b && fin[it.step] && !it.hidden) drawItem(c, it); } }
  function roofShade(c) {               // a sombra dos prédios altos que cai no telhado das lojas
    var i, it, any = false;
    c.save(); c.beginPath();
    for (i = 0; i < items.length; i++) { it = items[i]; if (it.k === 'shop' && fin[it.step]) { c.rect(it.cx - it.hw, it.cy - it.hh, it.hw * 2, it.hh * 2); any = true; } }
    if (!any) { c.restore(); return; }
    c.clip(); c.beginPath(); any = false;
    for (i = 0; i < items.length; i++) { it = items[i]; if (it.k === 'tower' && fin[it.step]) { hullPath(c, it, it.z - HZ.shop); any = true; } }
    if (any) { c.globalAlpha = 0.3; c.fillStyle = '#000'; c.fill(); c.globalAlpha = 1; }
    c.restore();
  }
  function viewRect(c, color, m) { c.fillStyle = rgb(color); c.fillRect(view.x0 - m, view.y0 - m, view.x1 - view.x0 + 2 * m, view.y1 - view.y0 + 2 * m); }
  function baseplate(c) {               // a baseplate do Roblox Studio: cinza, com a grade, e o SpawnLocation no meio
    viewRect(c, C.base, 1);
    c.beginPath();
    for (var x = Math.floor(view.x0) - 1; x <= view.x1 + 1; x++) { c.moveTo(x, view.y0 - 1); c.lineTo(x, view.y1 + 1); }
    for (var y = Math.floor(view.y0) - 1; y <= view.y1 + 1; y++) { c.moveTo(view.x0 - 1, y); c.lineTo(view.x1 + 1, y); }
    c.lineWidth = PX * 1.2; c.strokeStyle = rgb(C.grid); c.stroke();
    spawnPad(c);
  }
  function spawnPad(c) {
    c.beginPath(); rr(c, -0.8, -0.8, 1.6, 1.6, 0.14); c.fillStyle = rgb(C.pad); c.fill();
    c.beginPath(); rr(c, -0.42, -0.42, 0.84, 0.84, 0.08); c.fillStyle = rgb(C.padL); c.fill();
  }
  // um retângulo ou um polígono dado em coordenadas do braço (t ao longo, s de lado)
  function armRect(c, arm, t0, t1, s0, s1) { var p = onArm(arm, t0, s0), q = onArm(arm, t1, s1); c.rect(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])); }
  function armPoly(c, arm, pts) { for (var i = 0; i < pts.length; i++) { var p = onArm(arm, pts[i][0], pts[i][1]); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); } c.closePath(); }
  function ground(c) {                  // o asfalto, as calçadas com a guia, as faixas e o SpawnLocation no meio
    viewRect(c, C.asph, 1);
    var XM = Math.max(view.x1, -view.x0) + 1, YM = Math.max(view.y1, -view.y0) + 1, q, t, arm, s, i, k, p;
    // o asfalto: um granulado miúdo, em dois tons (sempre nos mesmos lugares)
    var gx, gy, na = Math.round((view.x1 - view.x0) * (view.y1 - view.y0) * 3);
    for (k = 0; k < 2; k++) {
      c.beginPath();
      for (i = k; i < na; i += 2) { gx = view.x0 + (view.x1 - view.x0) * hash(i, 61, 3); gy = view.y0 + (view.y1 - view.y0) * hash(i, 62, 3); if (onRoad(gx, gy, 0)) c.rect(gx, gy, 0.035, 0.035); }
      c.fillStyle = rgb(C.asph, k ? 1.1 : 0.9); c.fill();
    }
    // as calçadas (um L em cada esquina, com a guia arredondada e a sarjeta escura na beira da rua) e, atrás, os terrenos.
    // A calçada é de placas quadradas, cada uma num tom um pouco diferente, com as juntas entre elas
    for (q = 0; q < 4; q++) {
      c.save(); c.scale(q & 1 ? 1 : -1, q & 2 ? 1 : -1);
      c.beginPath(); rr(c, RW - 0.06, RW - 0.06, FAR, FAR, 0.68); c.lineWidth = 0.07; c.strokeStyle = rgb(C.asph, 0.8); c.stroke();
      c.beginPath(); rr(c, RW, RW, FAR, FAR, 0.62); c.fillStyle = rgb(C.walk); c.fill();
      c.save(); c.clip();
      var half = (SWK - 0.07) / 2;
      for (var band = 0; band < 2; band++) for (var lane = 0; lane < 2; lane++) for (t = RW + 0.15, i = 0; t < (band ? YM : XM); t += 0.8, i++) {
        c.fillStyle = rgb(C.walk, 0.95 + 0.09 * hash(q * 7 + band * 3 + lane, i, 91));
        if (band) c.fillRect(RW + 0.07 + lane * half, t, half, 0.8); else c.fillRect(t, RW + 0.07 + lane * half, 0.8, half);
      }
      c.restore();
      c.lineWidth = 0.1; c.strokeStyle = rgb(C.curb); c.stroke();
      c.fillStyle = rgb(C.lot); c.fillRect(EDGE, EDGE, FAR, FAR);
      c.beginPath();                    // as juntas das placas da calçada (de lado e ao longo)
      for (t = RW + 0.95; t < XM; t += 0.8) c.rect(t, RW + 0.07, 0.025, SWK - 0.07);
      for (t = RW + 0.95; t < YM; t += 0.8) c.rect(RW + 0.07, t, SWK - 0.07, 0.025);
      c.rect(RW + 1.2, RW + 0.07 + half - 0.012, XM, 0.024); c.rect(RW + 0.07 + half - 0.012, RW + 1.2, 0.024, YM);
      c.fillStyle = rgb(C.joint); c.fill();
      c.restore();
    }
    // a faixa dupla amarela no meio das ruas
    var L0 = 3.3;
    c.beginPath();
    c.rect(L0, -0.11, XM - L0, 0.07); c.rect(L0, 0.04, XM - L0, 0.07); c.rect(-XM, -0.11, XM - L0, 0.07); c.rect(-XM, 0.04, XM - L0, 0.07);
    c.rect(-0.11, L0, 0.07, YM - L0); c.rect(0.04, L0, 0.07, YM - L0); c.rect(-0.11, -YM, 0.07, YM - L0); c.rect(0.04, -YM, 0.07, YM - L0);
    c.fillStyle = rgb(C.dash); c.fill();
    // a faixa de pedestres, a linha de parar e a seta, na pista que chega
    c.beginPath();
    for (arm = 0; arm < 4; arm++) {
      for (i = 0; i < 8; i++) { s = -1.66 + i * 0.44; armRect(c, arm, 2.1, 2.86, s, s + 0.24); }
      armRect(c, arm, 3.08, 3.22, -RW + 0.14, -0.2);
      var ar = [[6.9, -1.0], [6.9, -0.9], [6.1, -0.9], [6.1, -0.74], [5.62, -0.95], [6.1, -1.16], [6.1, -1.0]], free = true;
      for (k = 0; k < ar.length && free; k++) { p = onArm(arm, ar[k][0], ar[k][1]); free = clearance(p[0], p[1], true) > 0.1; }
      if (free) armPoly(c, arm, ar);
    }
    c.fillStyle = rgb(C.zebra); c.fill();
    // os bueiros
    [[-1.15, 1.1], [6.2, 1.15], [-1.05, -5.2], [-6.0, -1.1], [1.1, 5.0], [-1.1, 7.6], [9.4, -1.05], [-9.0, 1.1]].forEach(function (m) {
      if (!onRoad(m[0], m[1], 0.35) || clearance(m[0], m[1], true) < 0.4) return;
      c.beginPath(); c.arc(m[0], m[1], 0.3, 0, TAU); c.fillStyle = rgb(C.asph, 0.7); c.fill();
      c.beginPath(); c.arc(m[0], m[1], 0.265, 0, TAU); c.fillStyle = rgb(C.asph, 0.92); c.fill();
      c.beginPath(); c.arc(m[0], m[1], 0.235, 0, TAU); c.fillStyle = rgb(C.asph, 1.1); c.fill();
      c.save(); c.beginPath(); c.arc(m[0], m[1], 0.2, 0, TAU); c.clip();
      c.beginPath(); for (var g = -4; g <= 4; g++) { c.moveTo(m[0] + g * 0.06 - 0.25, m[1] - 0.25); c.lineTo(m[0] + g * 0.06 + 0.25, m[1] + 0.25); c.moveTo(m[0] + g * 0.06 + 0.25, m[1] - 0.25); c.lineTo(m[0] + g * 0.06 - 0.25, m[1] + 0.25); }
      c.lineWidth = 0.016; c.strokeStyle = rgb(C.asph, 0.86); c.stroke(); c.restore();
      c.beginPath(); c.arc(m[0], m[1], 0.2, 0, TAU); c.lineWidth = 0.014; c.strokeStyle = rgb(C.asph, 0.82); c.stroke();
      c.fillStyle = rgb(C.asph, 0.55); c.fillRect(m[0] - 0.13, m[1] - 0.012, 0.05, 0.024); c.fillRect(m[0] + 0.08, m[1] - 0.012, 0.05, 0.024);
    });
    spawnPad(c);
  }
  var SX = 0.26, SY = 0.32;              // o sol vem do alto à esquerda: a sombra vai para baixo e para a direita
  // o contorno da sombra de uma caixa girada de altura z: a caixa e a caixa deslocada, juntas (o fecho convexo dos 8 cantos)
  var HULL = [];
  for (var hk = 0; hk < 8; hk++) HULL.push([0, 0]);
  function hullPath(c, it, z) {
    var dx = SX * z, dy = SY * z, i, k, n = 0, P = HULL;
    for (k = 0; k < 8; k++) {
      var lx = (k & 1) ? it.hw : -it.hw, ly = (k & 2) ? it.hh : -it.hh, o = k >= 4 ? 1 : 0;
      P[k][0] = it.cx + lx * it.ca - ly * it.sa + dx * o; P[k][1] = it.cy + lx * it.sa + ly * it.ca + dy * o;
    }
    P.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var H2 = [];
    function cross(o2, a, b) { return (a[0] - o2[0]) * (b[1] - o2[1]) - (a[1] - o2[1]) * (b[0] - o2[0]); }
    for (i = 0; i < 8; i++) { while (n >= 2 && cross(H2[n - 2], H2[n - 1], P[i]) <= 0) { H2.pop(); n--; } H2.push(P[i]); n++; }
    for (i = 6, k = n + 1; i >= 0; i--) { while (n >= k && cross(H2[n - 2], H2[n - 1], P[i]) <= 0) { H2.pop(); n--; } H2.push(P[i]); n++; }
    c.moveTo(H2[0][0], H2[0][1]); for (i = 1; i < n - 1; i++) c.lineTo(H2[i][0], H2[i][1]); c.closePath();
  }
  var AWN = { cx: 0, cy: 0, hw: 0, hh: 0, ca: 1, sa: 0 };
  function shadow(c, it) {
    var k = it.k;
    if (it.hidden) return;
    var z = it.z || HZ[k] || 0.3;
    if (it.r !== undefined) { c.beginPath(); c.arc(it.cx + SX * z, it.cy + SY * z, (it.cr || it.r) * 0.96, 0, TAU); c.fill(); return; }
    c.beginPath(); hullPath(c, it, z);
    if (k === 'shop') {                 // o toldo também faz sombra na calçada
      AWN.cx = it.cx + it.fx * (it.hw + 0.13); AWN.cy = it.cy + it.fy * (it.hh + 0.13);
      AWN.hw = it.fx ? 0.17 : it.hw - 0.06; AWN.hh = it.fy ? 0.17 : it.hh - 0.06;
      hullPath(c, AWN, 0.95);
    }
    c.fill();
  }
  function drawItem(c, it) {
    switch (it.k) {
      case 'tower': drawTower(c, it); break;
      case 'shop': drawShop(c, it); break;
      case 'car': drawCar(c, it); break;
      case 'bus': drawBus(c, it); break;
      case 'barrier': drawBarrier(c, it); break;
      case 'sand': drawSand(c, it); break;
      case 'crate': drawCrate(c, it); break;
      case 'dumpster': drawDumpster(c, it); break;
      case 'bags': drawBags(c, it); break;
      case 'cone': drawCone(c, it); break;
      case 'tree': drawTree(c, it); break;
      case 'hydrant': drawHydrant(c, it); break;
    }
  }
  function enter(c, it, a) { c.save(); c.translate(it.cx, it.cy); c.rotate(a === undefined ? it.a : a); }
  // O telhado de um prédio: a mureta em volta, a manta com as emendas e o cascalho, a casinha da escada (com a porta) e as
  // máquinas do ar no lado de longe do cruzamento; os prédios da esquina com heliponto ou caixa d'água ficam com eles no
  // meio. O que acende à noite (a luz da porta da escada) é anotado em it.glow e desenhado em paintGlow.
  function roofOf(it) {                 // o arranjo do telhado, uma vez por prédio (o lado de longe depende de onde ele está)
    if (it.roof) return it.roof;
    var r = { x: it.cx - it.hw, y: it.cy - it.hh, w: it.hw * 2, h: it.hh * 2, nx: it.cx > 0 ? -1 : 1, ny: it.cy > 0 ? -1 : 1 };
    r.bx = it.cx - r.nx * (r.w / 2 - 0.5) - 0.35; r.by = it.cy - r.ny * (r.h / 2 - 0.45) - 0.27;    // a casinha, no canto de longe
    return (it.roof = r);
  }
  function drawTower(c, it) {
    var R = roofOf(it), x = R.x, y = R.y, w = R.w, h = R.h, col = it.c, a, i;
    c.fillStyle = rgb(col, 0.74); c.fillRect(x, y, w, h);         // a mureta em volta do terraço
    c.fillStyle = rgb(col, 1.1); c.fillRect(x, y, w, 0.045); c.fillRect(x, y, 0.045, h);
    c.fillStyle = rgb(col); c.fillRect(x + 0.12, y + 0.12, w - 0.24, h - 0.24);
    // a manta do telhado: emendas finas e um cascalho bem miúdo (sempre nos mesmos lugares)
    c.save(); c.beginPath(); c.rect(x + 0.12, y + 0.12, w - 0.24, h - 0.24); c.clip();
    c.beginPath(); for (a = x + 0.62; a < x + w - 0.12; a += 0.56) c.rect(a, y + 0.12, 0.018, h - 0.24);
    c.fillStyle = rgb(col, 0.93); c.fill();
    var n = Math.round(w * h * 9);
    c.beginPath(); for (i = 0; i < n; i += 2) c.rect(x + 0.12 + (w - 0.24) * hash(it.seed, i, 21), y + 0.12 + (h - 0.24) * hash(it.seed, i, 22), 0.03, 0.03);
    c.fillStyle = rgb(col, 0.9); c.fill();
    c.beginPath(); for (i = 1; i < n; i += 2) c.rect(x + 0.12 + (w - 0.24) * hash(it.seed, i, 21), y + 0.12 + (h - 0.24) * hash(it.seed, i, 22), 0.026, 0.026);
    c.fillStyle = rgb(col, 1.07); c.fill();
    c.restore();
    var vol = c.createLinearGradient(x, y, x + w, y + h);
    vol.addColorStop(0, 'rgba(255,255,255,0.07)'); vol.addColorStop(0.5, 'rgba(255,255,255,0)'); vol.addColorStop(1, 'rgba(0,0,0,0.07)');
    c.fillStyle = vol; c.fillRect(x + 0.12, y + 0.12, w - 0.24, h - 0.24);
    c.fillStyle = rgb(col, 0.84); c.fillRect(x + 0.12, y + 0.12, w - 0.24, 0.09); c.fillRect(x + 0.12, y + 0.12, 0.09, h - 0.24);   // a sombra da mureta
    it.glow = [];
    // a casinha da escada, com a porta (a luz dela acende à noite)
    var bx = R.bx, by = R.by;
    c.fillStyle = rgb(col, 0.62); c.fillRect(bx + 0.1, by + 0.12, 0.7, 0.55);
    c.fillStyle = rgb(col, 0.92); c.fillRect(bx, by, 0.7, 0.55);
    c.fillStyle = rgb(col, 1.08); c.fillRect(bx, by, 0.7, 0.05); c.fillRect(bx, by, 0.05, 0.55);
    c.fillStyle = rgb([70, 66, 64]); c.fillRect(bx + 0.24, by + 0.47, 0.22, 0.08);
    it.glow.push(['dot', bx + 0.35, by + 0.62, 0.32, [bx, by, 0.7, 0.55], [255, 206, 140]]);     // a luz não sobe no teto da casinha
    it.glow.push(['rect', bx + 0.24, by + 0.47, 0.22, 0.08, [255, 196, 124]]);                    // e a porta aberta, acesa
    for (a = 0; a < it.ac; a++) {   // as máquinas do ar-condicionado, no lado de longe
      var ax = it.cx - R.nx * (w / 2 - 0.6 - 0.55 * a) - 0.18, ay = it.cy - R.ny * (h / 2 - 1.25 - 0.35 * hash(it.seed, a, 5)) - 0.14;
      if ((it.heli || it.tank) && Math.hypot(ax + 0.17 - it.cx, ay + 0.13 - it.cy) < Math.min(w, h) * 0.38) continue;
      if (Math.abs(ax + 0.18 - (bx + 0.35)) < 0.62 && Math.abs(ay + 0.14 - (by + 0.27)) < 0.5) continue;      // nada em cima da casinha
      acUnit(c, col, ax, ay);
    }
    var mx = x + w / 2, my = y + h / 2, hr = Math.min(w, h) * 0.28;
    if (it.heli) {                  // o heliponto, com as luzinhas em volta (acesas à noite)
      c.beginPath(); c.arc(mx + 0.05, my + 0.06, hr + 0.04, 0, TAU); c.fillStyle = rgb(col, 0.8); c.fill();
      c.beginPath(); c.arc(mx, my, hr, 0, TAU); c.fillStyle = rgb([72, 74, 80]); c.fill();
      c.lineWidth = 0.07; c.strokeStyle = rgb([236, 206, 90]); c.beginPath(); c.arc(mx, my, hr - 0.09, 0, TAU); c.stroke();
      c.fillStyle = rgb([236, 236, 230]); c.fillRect(mx - hr * 0.42, my - hr * 0.48, hr * 0.16, hr * 0.96); c.fillRect(mx + hr * 0.26, my - hr * 0.48, hr * 0.16, hr * 0.96); c.fillRect(mx - hr * 0.3, my - hr * 0.08, hr * 0.6, hr * 0.16);
    }
    if (it.tank) {                  // a caixa d'água: a torre redonda de madeira vista de cima, com o telhado em cone
      var R0 = hr * 0.82;
      c.beginPath(); c.arc(mx + 0.16, my + 0.2, R0 + 0.02, 0, TAU); c.fillStyle = rgb(col, 0.64); c.fill();            // a sombra no terraço
      c.beginPath(); c.arc(mx, my, R0 + 0.05, 0, TAU); c.fillStyle = rgb([64, 66, 72]); c.fill();                      // a borda, com as cintas de aço
      // o cone: claro do lado do sol (alto à esquerda), escuro do outro, com as fileiras de telhas e a ponta no meio
      var cg = c.createConicGradient ? c.createConicGradient(-Math.PI * 0.75, mx, my) : null;
      if (cg) { cg.addColorStop(0, rgb([188, 146, 104])); cg.addColorStop(0.5, rgb([108, 78, 54])); cg.addColorStop(1, rgb([188, 146, 104])); }
      c.beginPath(); c.arc(mx, my, R0, 0, TAU); c.fillStyle = cg || rgb([150, 112, 78]); c.fill();
      c.lineWidth = 0.014; c.strokeStyle = 'rgba(70,48,30,0.45)';
      for (i = 1; i <= 3; i++) { c.beginPath(); c.arc(mx, my, R0 * i / 4, 0, TAU); c.stroke(); }
      c.beginPath(); for (i = 0; i < 16; i++) { var ta = i / 16 * TAU; c.moveTo(mx + Math.cos(ta) * R0 * 0.25, my + Math.sin(ta) * R0 * 0.25); c.lineTo(mx + Math.cos(ta) * R0, my + Math.sin(ta) * R0); }
      c.strokeStyle = 'rgba(70,48,30,0.25)'; c.stroke();
      c.beginPath(); c.arc(mx, my, R0 * 0.12, 0, TAU); c.fillStyle = rgb([70, 72, 78]); c.fill();
      c.beginPath(); c.arc(mx - R0 * 0.04, my - R0 * 0.04, R0 * 0.05, 0, TAU); c.fillStyle = rgb([170, 172, 178]); c.fill();
    }
  }
  function acUnit(c, col, ax, ay) {     // a máquina do ar: a caixa, a grelha e o ventilador redondo
    c.fillStyle = rgb(col, 0.74); c.fillRect(ax + 0.06, ay + 0.08, 0.36, 0.28);
    c.fillStyle = rgb([214, 216, 218]); c.fillRect(ax, ay, 0.36, 0.28);
    c.fillStyle = rgb([236, 238, 240]); c.fillRect(ax, ay, 0.36, 0.035);
    c.beginPath(); c.arc(ax + 0.12, ay + 0.14, 0.085, 0, TAU); c.fillStyle = rgb([126, 130, 138]); c.fill();
    c.beginPath(); c.arc(ax + 0.12, ay + 0.14, 0.03, 0, TAU); c.fillStyle = rgb([196, 198, 202]); c.fill();
    c.fillStyle = rgb([150, 154, 160]); c.fillRect(ax + 0.24, ay + 0.06, 0.07, 0.03); c.fillRect(ax + 0.24, ay + 0.125, 0.07, 0.03); c.fillRect(ax + 0.24, ay + 0.19, 0.07, 0.03);
  }
  function drawShop(c, it) {            // a loja: o telhado, uma máquina de ar, um respiro e o toldo listrado por cima da calçada
    var lw = it.fx ? it.hh : it.hw, lh = it.fx ? it.hw : it.hh, col = it.c, aw = it.aw, i;
    enter(c, it, Math.atan2(it.fx, -it.fy));
    c.fillStyle = rgb(col, 0.7); c.fillRect(-lw, -lh, lw * 2, lh * 2);
    c.fillStyle = rgb(col); c.fillRect(-lw + 0.08, -lh + 0.08, lw * 2 - 0.16, lh * 2 - 0.16);
    // a manta: emendas e cascalho, como nos prédios
    c.beginPath(); for (i = -lw + 0.5; i < lw - 0.08; i += 0.5) c.rect(i, -lh + 0.08, 0.016, lh * 2 - 0.16);
    c.fillStyle = rgb(col, 0.94); c.fill();
    c.beginPath(); for (i = 0; i < 40; i++) c.rect(-lw + 0.1 + (lw * 2 - 0.2) * hash(it.seed, i, 41), -lh + 0.1 + (lh * 2 - 0.2) * hash(it.seed, i, 42), 0.026, 0.026);
    c.fillStyle = rgb(col, i % 2 ? 0.9 : 1.06); c.fill();
    c.fillStyle = rgb(col, 0.86); c.fillRect(-lw + 0.08, -lh + 0.08, lw * 2 - 0.16, 0.06);
    var ux = -lw + 0.3 + (lw * 2 - 0.95) * hash(it.seed, 1, 7), uy = lh - 0.72;
    acUnit(c, col, ux, uy);
    var vx = -lw + 0.45 + (lw * 2 - 0.9) * hash(it.seed, 2, 7), vy = lh * 0.15;
    // o exaustor de turbina: o chapéu redondo com as aletas em espiral e o pino no meio (antes, um círculo com um traço, que
    // parecia um sinal de menos)
    c.beginPath(); c.arc(vx + 0.035, vy + 0.045, 0.13, 0, TAU); c.fillStyle = rgb(col, 0.68); c.fill();
    c.beginPath(); c.arc(vx, vy, 0.125, 0, TAU); c.fillStyle = rgb([150, 154, 162]); c.fill();
    var tg = c.createRadialGradient(vx - 0.04, vy - 0.04, 0.01, vx, vy, 0.12); tg.addColorStop(0, rgb([232, 234, 238])); tg.addColorStop(1, rgb([170, 174, 182]));
    c.beginPath(); c.arc(vx, vy, 0.108, 0, TAU); c.fillStyle = tg; c.fill();
    c.lineWidth = 0.012; c.strokeStyle = rgb([128, 132, 140]); c.beginPath();
    for (i = 0; i < 9; i++) { var va = i / 9 * TAU; c.moveTo(vx + Math.cos(va) * 0.03, vy + Math.sin(va) * 0.03); c.quadraticCurveTo(vx + Math.cos(va + 0.5) * 0.08, vy + Math.sin(va + 0.5) * 0.08, vx + Math.cos(va + 0.9) * 0.105, vy + Math.sin(va + 0.9) * 0.105); }
    c.stroke();
    c.beginPath(); c.arc(vx, vy, 0.026, 0, TAU); c.fillStyle = rgb([110, 114, 122]); c.fill();
    // o toldo: as listras, a beira que desce (mais escura) e a barra recortada em ondinhas, na cor das listras
    var y0 = -lh - 0.3, y1 = -lh + 0.34, x0 = -lw + 0.06, ww = lw * 2 - 0.12, n = Math.max(4, Math.round(ww / 0.26)), sw = ww / n;
    for (i = 0; i < n; i++) {
      c.fillStyle = rgb(aw[i % 2]); c.fillRect(x0 + i * sw, y0, sw + 0.004, y1 - y0);
      c.beginPath(); c.arc(x0 + (i + 0.5) * sw, y0, sw / 2, Math.PI, 0); c.fillStyle = rgb(aw[i % 2], 0.86); c.fill();
    }
    var g = c.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, 'rgba(0,0,0,0.16)'); g.addColorStop(0.35, 'rgba(0,0,0,0.04)'); g.addColorStop(0.7, 'rgba(255,255,255,0.08)'); g.addColorStop(1, 'rgba(0,0,0,0.1)');
    c.fillStyle = g; c.fillRect(x0, y0, ww, y1 - y0);
    c.fillStyle = rgb(aw[0], 0.6); c.fillRect(x0, y1 - 0.04, ww, 0.04);
    c.restore();
    // à noite, a vitrine acesa joga luz na calçada, na frente do toldo: a partir da ponta das ondinhas (começando na beira
    // da lona, a parte mais forte da luz caía em cima da barra do toldo)
    var ax = it.fx, ay = it.fy, ex = it.cx + ax * (it.hw + AWN_OUT), ey = it.cy + ay * (it.hh + AWN_OUT);
    it.glow = [['spill', ex, ey, ax, ay, (ax ? it.hh : it.hw) - 0.1, [255, 202, 140]]];
  }
  // o carro visto de cima (a frente em -hh): a lataria com as laterais mais escuras, o capô com o vinco, o para-brisa e o
  // vidro de trás refletindo o céu, o teto com as janelas dos lados, as portas, as rodas aparecendo e os faróis; o queimado
  // fica escuro, com fuligem, o vidro trincado e ferrugem
  function drawCar(c, it) {
    var hw = it.hw, hh = it.hh, col = it.wreck ? [78, 72, 68] : it.c, sd = it.seed || Math.round(it.cx * 17 + it.cy * 5), g, i;
    enter(c, it);
    c.fillStyle = rgb([24, 24, 26]);                     // as rodas, aparecendo dos lados
    c.fillRect(-hw - 0.04, -hh + 0.24, 0.1, 0.32); c.fillRect(hw - 0.06, -hh + 0.24, 0.1, 0.32); c.fillRect(-hw - 0.04, hh - 0.58, 0.1, 0.32); c.fillRect(hw - 0.06, hh - 0.58, 0.1, 0.32);
    c.beginPath(); rr(c, -hw, -hh, hw * 2, hh * 2, 0.18); c.fillStyle = rgb(col, 0.6); c.fill();
    g = c.createLinearGradient(-hw, 0, hw, 0);
    g.addColorStop(0, rgb(col, 0.84)); g.addColorStop(0.22, rgb(col)); g.addColorStop(0.5, rgb(col, 1.05)); g.addColorStop(0.78, rgb(col)); g.addColorStop(1, rgb(col, 0.8));
    c.beginPath(); rr(c, -hw + 0.045, -hh + 0.045, hw * 2 - 0.09, hh * 2 - 0.09, 0.15); c.fillStyle = g; c.fill();
    c.beginPath(); rr(c, -hw + 0.1, -hh + 0.1, hw * 2 - 0.2, 0.36, 0.08); c.fillStyle = rgb(col, 1.1); c.fill();      // o capô
    c.fillStyle = rgb(col, 0.88); c.fillRect(-0.012, -hh + 0.12, 0.024, 0.32);                                        // o vinco do capô
    var glass = c.createLinearGradient(0, -hh + 0.5, 0, -hh + 0.82);
    if (it.wreck) { glass.addColorStop(0, rgb([30, 30, 32])); glass.addColorStop(1, rgb([20, 20, 22])); }
    else { glass.addColorStop(0, rgb([96, 120, 150])); glass.addColorStop(1, rgb([42, 54, 72])); }
    c.fillStyle = glass;
    c.beginPath(); c.moveTo(-hw + 0.08, -hh + 0.82); c.lineTo(hw - 0.08, -hh + 0.82); c.lineTo(hw - 0.15, -hh + 0.5); c.lineTo(-hw + 0.15, -hh + 0.5); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-hw + 0.1, hh - 0.54); c.lineTo(hw - 0.1, hh - 0.54); c.lineTo(hw - 0.15, hh - 0.32); c.lineTo(-hw + 0.15, hh - 0.32); c.closePath(); c.fill();
    if (!it.wreck) { c.fillStyle = 'rgba(255,255,255,0.28)'; c.beginPath(); c.moveTo(-hw + 0.22, -hh + 0.52); c.lineTo(-hw + 0.38, -hh + 0.52); c.lineTo(-hw + 0.24, -hh + 0.8); c.lineTo(-hw + 0.1, -hh + 0.8); c.closePath(); c.fill(); }
    c.fillStyle = rgb(it.wreck ? [26, 26, 28] : [48, 60, 78]);                                                         // as janelas dos lados
    c.fillRect(-hw + 0.06, -hh + 0.86, 0.06, hh * 2 - 1.44); c.fillRect(hw - 0.12, -hh + 0.86, 0.06, hh * 2 - 1.44);
    c.beginPath(); rr(c, -hw + 0.13, -hh + 0.84, hw * 2 - 0.26, hh * 2 - 1.4, 0.08); c.fillStyle = rgb(col, 1.06); c.fill();   // o teto
    g = c.createLinearGradient(-hw, -hh, hw, hh); g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fill();
    c.fillStyle = rgb(col, 0.7); c.fillRect(-hw + 0.02, -hh + 0.98, 0.04, 0.02); c.fillRect(hw - 0.06, -hh + 0.98, 0.04, 0.02);   // as portas
    c.fillRect(-hw + 0.02, 0.1, 0.04, 0.02); c.fillRect(hw - 0.06, 0.1, 0.04, 0.02);
    c.fillStyle = it.wreck ? '#5a5652' : '#f8f0d2'; c.fillRect(-hw + 0.07, -hh + 0.025, 0.15, 0.06); c.fillRect(hw - 0.22, -hh + 0.025, 0.15, 0.06);
    c.fillStyle = it.wreck ? '#4a2c28' : '#cf3a3a'; c.fillRect(-hw + 0.07, hh - 0.085, 0.15, 0.06); c.fillRect(hw - 0.22, hh - 0.085, 0.15, 0.06);
    c.fillStyle = rgb(col, 0.66); c.fillRect(-hw - 0.07, -hh + 0.64, 0.09, 0.11); c.fillRect(hw - 0.02, -hh + 0.64, 0.09, 0.11);
    if (it.wreck) {                                        // fuligem, ferrugem e o para-brisa trincado
      for (i = 0; i < 4; i++) { c.beginPath(); c.ellipse(-hw * 0.5 + hw * hash(sd, i, 61), -hh * 0.7 + hh * 1.4 * hash(sd, i, 62), 0.2 + 0.1 * hash(sd, i, 63), 0.14, hash(sd, i, 64) * 3, 0, TAU); c.fillStyle = 'rgba(16,14,12,0.42)'; c.fill(); }   // a fuligem
      for (i = 0; i < 6; i++) { c.beginPath(); c.ellipse(-hw * 0.8 + hw * 1.6 * hash(sd, i, 66), -hh * 0.85 + hh * 1.7 * hash(sd, i, 67), 0.04 + 0.04 * hash(sd, i, 68), 0.03, hash(sd, i, 69) * 3, 0, TAU); c.fillStyle = 'rgba(112,58,30,0.55)'; c.fill(); }   // a ferrugem, em pintas
      c.lineWidth = 0.014; c.strokeStyle = 'rgba(220,220,220,0.5)'; c.beginPath();
      for (i = 0; i < 5; i++) { var cr = hash(sd, i, 65) * TAU; c.moveTo(0.02, -hh + 0.66); c.lineTo(0.02 + Math.cos(cr) * 0.22, -hh + 0.66 + Math.sin(cr) * 0.12); }
      c.stroke();
    }
    c.restore();
  }
  // o ônibus visto de cima: o teto branco, as janelas dos dois lados, a faixa azul, o para-brisa, as máquinas de ar, a
  // escotilha e a grelha do motor atrás
  function drawBus(c, it) {
    var hw = it.hw, hh = it.hh, i, g;
    enter(c, it);
    c.beginPath(); rr(c, -hw, -hh, hw * 2, hh * 2, 0.15); c.fillStyle = rgb([56, 64, 78]); c.fill();
    g = c.createLinearGradient(-hw, 0, hw, 0); g.addColorStop(0, rgb([206, 210, 216])); g.addColorStop(0.3, rgb([228, 232, 236])); g.addColorStop(0.7, rgb([228, 232, 236])); g.addColorStop(1, rgb([200, 204, 210]));
    c.beginPath(); rr(c, -hw + 0.05, -hh + 0.05, hw * 2 - 0.1, hh * 2 - 0.1, 0.12); c.fillStyle = g; c.fill();
    c.fillStyle = rgb([56, 116, 196]); c.fillRect(-hw + 0.05, -hh + 0.34, 0.09, hh * 2 - 0.56); c.fillRect(hw - 0.14, -hh + 0.34, 0.09, hh * 2 - 0.56);
    c.fillStyle = rgb([44, 56, 74]);                       // as janelas dos lados, uma fileira de cada lado
    for (i = 0; i < 6; i++) { var wy = -hh + 0.42 + i * 0.6; c.fillRect(-hw + 0.06, wy, 0.06, 0.46); c.fillRect(hw - 0.12, wy, 0.06, 0.46); }
    g = c.createLinearGradient(0, -hh + 0.07, 0, -hh + 0.31); g.addColorStop(0, rgb([92, 116, 146])); g.addColorStop(1, rgb([40, 50, 66]));
    c.beginPath(); rr(c, -hw + 0.09, -hh + 0.07, hw * 2 - 0.18, 0.24, 0.07); c.fillStyle = g; c.fill();
    c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(-hw + 0.16, -hh + 0.1, 0.12, 0.18);
    for (i = 0; i < 2; i++) {
      var y = -1.05 + i * 1.35;
      c.fillStyle = rgb([196, 200, 206]); c.fillRect(-0.29, y + 0.07, 0.62, 0.58);
      c.fillStyle = rgb([176, 182, 192]); c.fillRect(-0.31, y, 0.62, 0.58);
      c.fillStyle = rgb([196, 200, 208]); c.fillRect(-0.31, y, 0.62, 0.04);
      c.fillStyle = rgb([148, 154, 164]); for (g = 0; g < 4; g++) c.fillRect(-0.25, y + 0.08 + g * 0.12, 0.5, 0.045);
    }
    c.fillStyle = rgb([204, 208, 214]); c.fillRect(-0.2, 1.36, 0.4, 0.4);
    c.fillStyle = rgb([186, 190, 196]); c.fillRect(-0.2, 1.36, 0.4, 0.05);
    c.fillStyle = rgb([150, 156, 166]); for (g = 0; g < 4; g++) c.fillRect(-hw + 0.16, hh - 0.26 + g * 0.05, hw * 2 - 0.32, 0.022);   // a grelha do motor
    c.restore();
  }
  // a barreira de concreto (new jersey): o pé mais largo, a crista clara no meio, as pontas pintadas, os refletores e as
  // marcas do concreto
  function drawBarrier(c, it) {
    var hw = it.hw, hh = it.hh, sd = Math.round(it.cx * 11 + it.cy * 3), i;
    enter(c, it);
    c.beginPath(); rr(c, -hw, -hh, hw * 2, hh * 2, 0.05); c.fillStyle = rgb([148, 148, 144]); c.fill();
    var g = c.createLinearGradient(-hw, 0, hw, 0); g.addColorStop(0, rgb([176, 176, 170])); g.addColorStop(0.5, rgb([214, 214, 208])); g.addColorStop(1, rgb([176, 176, 170]));
    c.beginPath(); rr(c, -hw + 0.05, -hh + 0.03, hw * 2 - 0.1, hh * 2 - 0.06, 0.04); c.fillStyle = g; c.fill();
    c.fillStyle = rgb([232, 232, 226]); c.fillRect(-0.035, -hh + 0.05, 0.07, hh * 2 - 0.1);
    c.fillStyle = rgb([214, 70, 56]); c.fillRect(-hw + 0.05, -hh + 0.03, hw * 2 - 0.1, 0.1); c.fillRect(-hw + 0.05, hh - 0.13, hw * 2 - 0.1, 0.1);
    c.fillStyle = rgb([236, 236, 230]); c.fillRect(-hw + 0.05, -hh + 0.13, hw * 2 - 0.1, 0.025); c.fillRect(-hw + 0.05, hh - 0.155, hw * 2 - 0.1, 0.025);
    c.fillStyle = rgb([246, 196, 60]); c.fillRect(-0.05, -0.2, 0.1, 0.06); c.fillRect(-0.05, 0.14, 0.1, 0.06);         // os refletores
    c.beginPath(); for (i = 0; i < 10; i++) c.rect(-hw + 0.07 + (hw * 2 - 0.14) * hash(sd, i, 71), -hh + 0.18 + (hh * 2 - 0.36) * hash(sd, i, 72), 0.025, 0.025);
    c.fillStyle = 'rgba(90,90,86,0.5)'; c.fill();
    c.restore();
  }
  // A mureta de sacos de areia, vista de cima: duas fileiras de sacos deitados ao longo dela, desencontradas como tijolos,
  // em cima de uma base escura (a sombra entre eles). Cada saco é um travesseiro de juta: retangular de pontas redondas,
  // mais claro no meio e mais escuro nas beiras (o volume), com a boca amarrada numa das pontas e um tom um pouco diferente.
  // (Antes eram elipses empilhadas, que pareciam ovos.)
  function bagPath(c, x, y, l, w) {     // o contorno do saco: lados um pouco abaulados, pontas arredondadas
    var r = w * 0.42;
    c.moveTo(x - l / 2 + r, y - w / 2);
    c.quadraticCurveTo(x, y - w / 2 - w * 0.08, x + l / 2 - r, y - w / 2);
    c.quadraticCurveTo(x + l / 2, y - w / 2, x + l / 2, y);
    c.quadraticCurveTo(x + l / 2, y + w / 2, x + l / 2 - r, y + w / 2);
    c.quadraticCurveTo(x, y + w / 2 + w * 0.08, x - l / 2 + r, y + w / 2);
    c.quadraticCurveTo(x - l / 2, y + w / 2, x - l / 2, y);
    c.quadraticCurveTo(x - l / 2, y - w / 2, x - l / 2 + r, y - w / 2);
    c.closePath();
  }
  function drawSand(c, it) {
    var hw = it.hw, hh = it.hh, sd = Math.round(it.cx * 7 + it.cy * 13), n = Math.max(3, Math.round(hw * 2 / 0.48)), bl = hw * 2 / n, bw = hh - 0.02, i, row;
    enter(c, it);
    c.beginPath(); rr(c, -hw - 0.02, -hh, hw * 2 + 0.04, hh * 2, 0.12); c.fillStyle = rgb([112, 96, 66]); c.fill();
    c.save(); c.beginPath(); rr(c, -hw - 0.02, -hh, hw * 2 + 0.04, hh * 2, 0.12); c.clip();
    for (row = 0; row < 2; row++) {
      var y = (row - 0.5) * (bw + 0.02), off = row ? bl / 2 : 0;
      for (i = row ? -1 : 0; i < n; i++) {
        var x = -hw + off + bl * (i + 0.5), k = 0.93 + 0.12 * hash(sd, row * 20 + i, 73), l = bl - 0.012, w = bw + 0.012, flip = hash(sd, row * 20 + i, 74) < 0.5 ? 1 : -1;
        // cada saco um pouco torto e encostado nos vizinhos, como empilhado à mão
        c.save(); c.translate(x, y); c.rotate((hash(sd, row * 20 + i, 75) - 0.5) * 0.12); c.translate(-x, -y);
        c.beginPath(); bagPath(c, x + 0.012, y + 0.018, l, w); c.fillStyle = 'rgba(40,32,20,0.45)'; c.fill();     // o assento do saco
        var g = c.createLinearGradient(0, y - w / 2, 0, y + w / 2);
        g.addColorStop(0, rgb([214, 192, 146], k)); g.addColorStop(0.45, rgb([190, 166, 118], k)); g.addColorStop(1, rgb([148, 126, 86], k));
        c.beginPath(); bagPath(c, x, y, l, w); c.fillStyle = g; c.fill();
        c.lineWidth = 0.014; c.strokeStyle = rgb([112, 92, 60], k); c.stroke();
        c.beginPath(); c.ellipse(x - flip * l * 0.06, y - w * 0.12, l * 0.3, w * 0.2, 0, 0, TAU); c.fillStyle = 'rgba(255,246,220,0.2)'; c.fill();   // o brilho do meio
        // a ponta dobrada para baixo: umas pregas curtas que se juntam nela; e a costura ao longo de um lado
        var ex = x + flip * (l / 2 - 0.02);
        c.lineWidth = 0.012; c.strokeStyle = rgb([128, 106, 72], k); c.beginPath();
        for (var t = -1; t <= 1; t++) { c.moveTo(ex - flip * 0.1, y + t * w * 0.24); c.quadraticCurveTo(ex - flip * 0.04, y + t * w * 0.12, ex, y + t * w * 0.05); }
        c.stroke();
        c.setLineDash([0.025, 0.02]); c.lineWidth = 0.008; c.strokeStyle = rgb([140, 118, 82], k);
        c.beginPath(); c.moveTo(x - l * 0.36, y + w * 0.3); c.lineTo(x + l * 0.36, y + w * 0.3); c.stroke(); c.setLineDash([]);
        c.restore();
      }
    }
    c.restore();
    c.restore();
  }
  // o caixote de madeira: as tábuas com os veios, a trava em diagonal, as cantoneiras e os pregos
  function drawCrate(c, it) {
    var h = it.hw, i, sd = Math.round(it.cx * 19 + it.cy * 7);
    enter(c, it);
    c.fillStyle = rgb([116, 80, 48]); c.fillRect(-h, -h, h * 2, h * 2);
    for (i = 0; i < 3; i++) { c.fillStyle = rgb([178, 132, 82], 0.94 + 0.1 * hash(sd, i, 81)); c.fillRect(-h + 0.05, -h + 0.05 + i * (h * 2 - 0.1) / 3, h * 2 - 0.1, (h * 2 - 0.1) / 3); }
    c.fillStyle = rgb([148, 106, 64]); for (i = 1; i < 3; i++) c.fillRect(-h + 0.05, -h + i * h * 2 / 3 - 0.016, h * 2 - 0.1, 0.032);
    c.fillStyle = 'rgba(110,74,42,0.35)'; for (i = 0; i < 6; i++) c.fillRect(-h + 0.1 + (h * 2 - 0.3) * hash(sd, i, 82), -h + 0.12 + (h * 2 - 0.24) * hash(sd, i, 83), 0.16, 0.012);
    c.save(); c.beginPath(); c.rect(-h + 0.05, -h + 0.05, h * 2 - 0.1, h * 2 - 0.1); c.clip();
    c.strokeStyle = rgb([130, 92, 54]); c.lineWidth = 0.08; c.beginPath(); c.moveTo(-h, -h); c.lineTo(h, h); c.stroke();
    c.strokeStyle = rgb([196, 150, 98]); c.lineWidth = 0.018; c.beginPath(); c.moveTo(-h + 0.03, -h - 0.03); c.lineTo(h + 0.03, h - 0.03); c.stroke();
    c.restore();
    c.fillStyle = rgb([84, 60, 40]); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { c.fillRect(q[0] * h - (q[0] > 0 ? 0.12 : 0), q[1] * h - (q[1] > 0 ? 0.12 : 0), 0.12, 0.12); });
    c.fillStyle = rgb([200, 196, 186]); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { c.fillRect(q[0] * (h - 0.06) - 0.012, q[1] * (h - 0.06) - 0.012, 0.024, 0.024); });
    c.restore();
  }
  // a caçamba de lixo: as duas tampas, a dobradiça, os reforços dos cantos e uma mancha de ferrugem
  function drawDumpster(c, it) {
    var hw = it.hw, hh = it.hh, sd = Math.round(it.cx * 23 + it.cy * 3);
    enter(c, it);
    c.fillStyle = rgb([38, 80, 56]); c.fillRect(-hw, -hh, hw * 2, hh * 2);
    c.fillStyle = rgb([62, 124, 86]); c.fillRect(-hw + 0.05, -hh + 0.05, hw * 2 - 0.1, hh - 0.08); c.fillRect(-hw + 0.05, 0.03, hw * 2 - 0.1, hh - 0.08);
    c.fillStyle = rgb([86, 152, 108]); c.fillRect(-hw + 0.05, -hh + 0.05, hw * 2 - 0.1, 0.06); c.fillRect(-hw + 0.05, 0.03, hw * 2 - 0.1, 0.06);
    c.fillStyle = rgb([50, 104, 72]); for (var i = 1; i < 4; i++) { c.fillRect(-hw + 0.05 + i * (hw * 2 - 0.1) / 4 - 0.01, -hh + 0.12, 0.02, hh - 0.16); c.fillRect(-hw + 0.05 + i * (hw * 2 - 0.1) / 4 - 0.01, 0.1, 0.02, hh - 0.16); }
    c.fillStyle = rgb([28, 56, 40]); c.fillRect(-hw, -0.02, hw * 2, 0.05);                                                // a dobradiça
    c.fillStyle = rgb([30, 64, 44]); c.fillRect(-hw, -hh, 0.08, 0.08); c.fillRect(hw - 0.08, -hh, 0.08, 0.08); c.fillRect(-hw, hh - 0.08, 0.08, 0.08); c.fillRect(hw - 0.08, hh - 0.08, 0.08, 0.08);
    c.beginPath(); c.ellipse(-hw * 0.3 + hw * 0.6 * hash(sd, 1, 91), hh * 0.4, 0.12, 0.07, 0.4, 0, TAU); c.fillStyle = 'rgba(132,74,40,0.5)'; c.fill();
    c.restore();
  }
  // Dois sacos de lixo pretos vistos de cima: cada um é um volume irregular (uns tufos juntos), com o brilho do plástico e,
  // no alto, a boca amarrada com as duas orelhas do nó. (Antes eram dois círculos pretos, que pareciam bolas de boliche.)
  function trashBag(c, x, y, r, a) {
    var i, lumps = [[0, 0, 1], [0.42, -0.2, 0.62], [-0.4, 0.22, 0.6], [0.18, 0.4, 0.58], [-0.25, -0.38, 0.56]];
    c.save(); c.translate(x, y); c.rotate(a);
    c.beginPath(); lumps.forEach(function (l) { c.moveTo(l[0] * r + l[2] * r * 0.72, l[1] * r); c.arc(l[0] * r, l[1] * r, l[2] * r * 0.72, 0, TAU); });
    c.fillStyle = rgb([28, 30, 34]); c.fill();
    c.beginPath(); lumps.forEach(function (l) { c.moveTo(l[0] * r - 0.015 + l[2] * r * 0.6, l[1] * r - 0.015); c.arc(l[0] * r - 0.015, l[1] * r - 0.015, l[2] * r * 0.6, 0, TAU); });
    c.fillStyle = rgb([44, 46, 52]); c.fill();
    c.lineWidth = 0.016; c.strokeStyle = 'rgba(160,168,184,0.5)';
    for (i = 0; i < 3; i++) { var l = lumps[i]; c.beginPath(); c.arc(l[0] * r - 0.01, l[1] * r - 0.01, l[2] * r * 0.45, 3.5, 4.5); c.stroke(); }
    // o nó: as duas orelhas e o miolo
    c.fillStyle = rgb([58, 60, 68]);
    c.beginPath(); c.moveTo(-0.01, -r * 0.62); c.lineTo(-r * 0.42, -r * 0.98); c.lineTo(-r * 0.18, -r * 0.6); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(0.01, -r * 0.62); c.lineTo(r * 0.4, -r * 1.0); c.lineTo(r * 0.2, -r * 0.58); c.closePath(); c.fill();
    c.beginPath(); c.arc(0, -r * 0.6, r * 0.17, 0, TAU); c.fillStyle = rgb([72, 76, 86]); c.fill();
    c.restore();
  }
  function drawBags(c, it) {
    var x = it.cx, y = it.cy, g = it.seed % 2 ? 1 : -1;
    trashBag(c, x + 0.08 * g, y - 0.08, 0.15, 0.3 * g);
    trashBag(c, x - 0.09 * g, y + 0.11, 0.125, -0.5 * g);
  }
  // o cone: a base quadrada com os cantos, o cone laranja com a faixa refletiva e a boca em cima
  function drawCone(c, it) {
    var x = it.cx, y = it.cy;
    c.beginPath(); rr(c, x - 0.17, y - 0.17, 0.34, 0.34, 0.06); c.fillStyle = rgb([66, 66, 70]); c.fill();
    c.beginPath(); rr(c, x - 0.15, y - 0.15, 0.3, 0.3, 0.05); c.fillStyle = rgb([84, 84, 88]); c.fill();
    c.beginPath(); c.arc(x, y, 0.14, 0, TAU); c.fillStyle = rgb([226, 98, 30]); c.fill();
    c.beginPath(); c.arc(x - 0.01, y - 0.01, 0.125, 0, TAU); c.fillStyle = rgb([242, 118, 44]); c.fill();
    c.beginPath(); c.arc(x, y, 0.095, 0, TAU); c.fillStyle = rgb([246, 242, 234]); c.fill();
    c.beginPath(); c.arc(x, y, 0.07, 0, TAU); c.fillStyle = rgb([252, 142, 62]); c.fill();
    c.beginPath(); c.arc(x, y, 0.03, 0, TAU); c.fillStyle = rgb([96, 40, 12]); c.fill();
    c.beginPath(); c.arc(x - 0.04, y - 0.045, 0.025, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fill();
  }
  function drawTree(c, it) {
    var x = it.cx, y = it.cy, r = it.cr, col = it.c, sd = Math.round(it.cx * 13.7 + it.cy * 7.3), i, a, n = 6, lobes = [];
    for (i = 0; i < n; i++) { a = (i + hash(sd, i, 51) * 0.6) / n * TAU; lobes.push([x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * (0.46 + 0.08 * hash(sd, i, 52))]); }
    lobes.push([x - r * 0.04, y - r * 0.04, r * 0.52]);
    c.beginPath(); lobes.forEach(function (l) { c.moveTo(l[0] + l[2], l[1]); c.arc(l[0], l[1], l[2], 0, TAU); }); c.fillStyle = rgb(col, 0.66); c.fill();
    c.beginPath(); lobes.forEach(function (l) { c.moveTo(l[0] - l[2] * 0.06 + l[2] * 0.86, l[1] - l[2] * 0.08); c.arc(l[0] - l[2] * 0.06, l[1] - l[2] * 0.08, l[2] * 0.86, 0, TAU); }); c.fillStyle = rgb(col); c.fill();
    c.beginPath(); lobes.forEach(function (l) { c.moveTo(l[0] - l[2] * 0.28 + l[2] * 0.42, l[1] - l[2] * 0.3); c.arc(l[0] - l[2] * 0.28, l[1] - l[2] * 0.3, l[2] * 0.42, 0, TAU); }); c.fillStyle = rgb(col, 1.17); c.fill();
    c.beginPath(); for (i = 0; i < 9; i++) { a = hash(sd, i, 53) * TAU; var d = r * 0.75 * Math.sqrt(hash(sd, i, 54)); c.rect(x + Math.cos(a) * d - 0.025, y + Math.sin(a) * d - 0.025, 0.05, 0.05); }
    c.fillStyle = rgb(col, 1.34); c.fill();
  }
  // O hidrante visto de cima: a base com os parafusos no chão, as duas saídas dos lados (o T) com as tampas de metal, o corpo
  // vermelho redondo com o brilho do sol, a cúpula em cima e, no meio dela, a porca de abrir (um pentágono). (Antes era um
  // círculo vermelho com pontinhos amarelos em volta, que parecia uma engrenagem.)
  function drawHydrant(c, it) {
    var x = it.cx, y = it.cy, i, a, g;
    c.beginPath(); c.arc(x, y, 0.155, 0, TAU); c.fillStyle = rgb([118, 30, 26]); c.fill();                            // a base
    c.beginPath(); for (i = 0; i < 6; i++) { a = (i + 0.5) / 6 * TAU; c.moveTo(x + Math.cos(a) * 0.135 + 0.014, y + Math.sin(a) * 0.135); c.arc(x + Math.cos(a) * 0.135, y + Math.sin(a) * 0.135, 0.014, 0, TAU); }
    c.fillStyle = rgb([78, 76, 76]); c.fill();
    // as saídas dos lados: o cano vermelho e a tampa de metal na ponta
    g = c.createLinearGradient(0, y - 0.05, 0, y + 0.05); g.addColorStop(0, rgb([226, 76, 62])); g.addColorStop(1, rgb([150, 34, 28]));
    c.beginPath(); rr(c, x - 0.19, y - 0.05, 0.38, 0.1, 0.03); c.fillStyle = g; c.fill();
    [-1, 1].forEach(function (sg) {
      var cx2 = x + sg * 0.2;
      c.beginPath(); rr(c, cx2 - 0.035, y - 0.062, 0.07, 0.124, 0.02); c.fillStyle = rgb([118, 120, 124]); c.fill();
      c.beginPath(); rr(c, cx2 - 0.026, y - 0.052, 0.052, 0.104, 0.015); c.fillStyle = rgb([214, 214, 208]); c.fill();
      c.fillStyle = rgb([240, 240, 236]); c.fillRect(cx2 - 0.02, y - 0.045, 0.04, 0.02);
    });
    // o corpo, redondo, com o sol batendo do alto à esquerda
    c.beginPath(); c.arc(x + 0.008, y + 0.01, 0.12, 0, TAU); c.fillStyle = rgb([128, 28, 24]); c.fill();
    g = c.createRadialGradient(x - 0.04, y - 0.045, 0.01, x, y, 0.118);
    g.addColorStop(0, rgb([246, 110, 92])); g.addColorStop(0.5, rgb([214, 56, 46])); g.addColorStop(1, rgb([168, 38, 32]));
    c.beginPath(); c.arc(x, y, 0.112, 0, TAU); c.fillStyle = g; c.fill();
    // a cúpula e a porca de abrir
    c.beginPath(); c.arc(x, y, 0.066, 0, TAU); c.lineWidth = 0.016; c.strokeStyle = rgb([140, 32, 28]); c.stroke();
    c.beginPath(); for (i = 0; i < 5; i++) { a = -Math.PI / 2 + i / 5 * TAU; if (i) c.lineTo(x + Math.cos(a) * 0.03, y + Math.sin(a) * 0.03); else c.moveTo(x + Math.cos(a) * 0.03, y + Math.sin(a) * 0.03); }
    c.closePath(); c.fillStyle = rgb([200, 200, 194]); c.fill(); c.lineWidth = 0.008; c.strokeStyle = rgb([96, 96, 96]); c.stroke();
    c.beginPath(); c.arc(x - 0.05, y - 0.055, 0.02, 0, TAU); c.fillStyle = 'rgba(255,230,220,0.6)'; c.fill();
  }
  // o poste visto de cima: a base escura com o aro, a luminária com o vidro e o reflexo (à noite ela acende)
  function drawLamp(c, L) {
    c.beginPath(); c.arc(L.x, L.y, 0.17, 0, TAU); c.fillStyle = rgb([58, 60, 66]); c.fill();
    c.beginPath(); c.arc(L.x, L.y, 0.145, 0, TAU); c.fillStyle = rgb([92, 96, 104]); c.fill();
    c.beginPath(); c.arc(L.x, L.y, 0.12, 0, TAU); c.fillStyle = rgb([226, 224, 214]); c.fill();
    c.beginPath(); c.arc(L.x, L.y, 0.085, 0, TAU); c.fillStyle = rgb([246, 242, 228]); c.fill();
    c.beginPath(); c.arc(L.x - 0.035, L.y - 0.04, 0.03, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.8)'; c.fill();
  }
  // uma peça que ainda está entrando, desenhada por cima da imagem da cidade: o pulinho (k) a partir do meio dela
  // uma peça entrando, no tamanho k do pulinho: a sombra (desenhada antes de todas as peças: ver o desenho da obra) e a peça
  function popShadow(c, it, k) {
    c.save(); c.translate(it.cx, it.cy); c.scale(k, k); c.translate(-it.cx, -it.cy);
    c.globalAlpha = 0.3 * clamp(k, 0, 1); c.fillStyle = '#000'; c.strokeStyle = '#000'; shadow(c, it);
    c.restore();
  }
  function drawPop(c, it, k) {
    c.save(); c.translate(it.cx, it.cy); c.scale(k, k); c.translate(-it.cx, -it.cy);
    drawItem(c, it);
    c.restore();
  }

  // ---------- A noite: a luz dos postes, pixel a pixel ----------
  // Cada pixel da cidade de dia vezes a luz que chega nele: um azul fraco de lua em tudo (AMB) e, perto de cada poste, uma
  // poça quente que cai em curva até LAMP_R; em volta da luminária, um brilho somado. A conta é feita em precisão total e
  // arredondada uma vez só, com a máscara de ruído azul (sem faixas nos degradês).
  var AMB = [0.3, 0.33, 0.48], WARM = [0.98, 0.8, 0.56], HALO = [255, 198, 124];
  var NOISE = null;
  function noise() {
    if (NOISE) return NOISE;
    if (window.HRBackdrop && HRBackdrop.noise) NOISE = HRBackdrop.noise();
    if (!NOISE || NOISE.length !== 4096) { NOISE = new Float32Array(4096); for (var i = 0; i < 4096; i++) NOISE[i] = hash(i, 5, 9); }
    return NOISE;
  }
  // O que tem luz própria à noite (it.glow, anotado ao desenhar cada coisa): a vitrine das lojas, que joga luz na calçada
  // na frente do toldo, e a porta da casinha da escada dos prédios. Pintado numa camada à parte e somado por cima da noite
  // (não escurece com ela). A luz da vitrine é uma imagem pronta (a mesma para todas, feita uma vez: forte na beira do toldo,
  // sumindo para fora e nas pontas), só esticada e girada: borrar cada uma na hora (o filtro blur do canvas) custava mais de
  // um segundo a cada poste posto, numa máquina fraca.
  var glowC = document.createElement('canvas'), glowX = glowC.getContext('2d'), spillC = null;
  function glowRGB(col, a) { return 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + a + ')'; }
  function spillSprite() {
    if (spillC) return spillC;
    spillC = document.createElement('canvas'); spillC.width = 64; spillC.height = 64;
    var x = spillC.getContext('2d'), img = x.createImageData(64, 64), o = img.data, i, j;
    for (j = 0; j < 64; j++) for (i = 0; i < 64; i++) {
      var v = (j + 0.5) / 64, u = Math.abs((i + 0.5) / 64 - 0.5) * 2, side = u < 0.78 ? 1 : 1 - (u - 0.78) / 0.22, a = Math.pow(1 - v, 1.8) * side * side * 0.46, k = (j * 64 + i) * 4;
      o[k] = 255; o[k + 1] = 202; o[k + 2] = 140; o[k + 3] = Math.round(a * 255);
    }
    x.putImageData(img, 0, 0);
    return spillC;
  }
  function paintGlow() {
    fit(glowC); var g = glowX;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, glowC.width, glowC.height); world(g);
    g.globalCompositeOperation = 'lighter';
    for (var i = 0; i < items.length; i++) {
      var it = items[i]; if (!it.glow || it.hidden || !fin[it.step]) continue;
      for (var j = 0; j < it.glow.length; j++) {
        var q = it.glow[j], col = q[q.length - 1], gr;
        if (q[0] === 'dot') {
          gr = g.createRadialGradient(q[1], q[2], 0, q[1], q[2], q[3]);
          gr.addColorStop(0, glowRGB(col, 0.95)); gr.addColorStop(0.25, glowRGB(col, 0.4)); gr.addColorStop(1, glowRGB(col, 0));
          g.fillStyle = gr;
          if (q.length > 5) {             // a luz da porta da casinha: só no chão do terraço, a parede barra o resto (sem isso,
            var bk = q[4];                // o brilho redondo subia pela metade de baixo do teto da casinha)
            g.save(); g.beginPath(); g.rect(q[1] - q[3], q[2] - q[3], q[3] * 2, q[3] * 2); g.rect(bk[0], bk[1], bk[2], bk[3]); g.clip('evenodd');
            g.fillRect(q[1] - q[3], q[2] - q[3], q[3] * 2, q[3] * 2); g.restore();
          } else g.fillRect(q[1] - q[3], q[2] - q[3], q[3] * 2, q[3] * 2);
        } else if (q[0] === 'rect') {
          g.fillStyle = glowRGB(col, 0.55); g.fillRect(q[1], q[2], q[3], q[4]);
        } else if (q[0] === 'spill') {      // da beira do toldo (ex, ey) para fora (ax, ay), na largura da loja
          g.save(); g.translate(q[1], q[2]); g.rotate(Math.atan2(q[4], q[3]) - Math.PI / 2);
          g.drawImage(spillSprite(), -(q[5] + 0.25), 0, (q[5] + 0.25) * 2, 1.05);
          g.restore();
        }
      }
    }
    g.globalCompositeOperation = 'source-over';
  }
  // Os telhados (dos prédios e das lojas), onde a luz dos postes não chega: o poste é mais baixo que o telhado e a
  // luminária joga a luz para baixo. Sem isso, a poça de luz de um poste na esquina subia por cima do prédio ao lado.
  // 255 no telhado, 0 no chão e o meio-termo no pixel da beira (como a beira desenhada, sem serrilhado na luz). Feita
  // uma vez para cada cidade e tamanho (pôr ou tirar um poste não muda os telhados); por dentro, linhas inteiras de uma vez.
  var roofM = null, roofKey = '', roofItems = null;
  function roofMask(w, h, k, cx, cy) {
    var key = w + 'x' + h + ':' + k + ':' + fin.join();
    if (roofM && roofKey === key && roofItems === items) return roofM;
    var m = roofM && roofM.length === w * h ? roofM.fill(0) : new Uint8Array(w * h), i, j, it, x, y, R = [];
    function edge(row, x, x0, x1, vy) { var v = Math.round((Math.min(x + 1, x1) - Math.max(x, x0)) * vy * 255); if (v > m[row + x]) m[row + x] = v; }
    // os retângulos, em casas: o prédio ou a loja e, na loja, o toldo inteiro, que passa 0,43 casa da fachada (a lona e as
    // ondinhas da barra). Só com a planta da loja, a parte de fora do toldo acendia e a de dentro não: uma faixa de luz
    // cortada reta no meio da lona.
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if ((it.k !== 'tower' && it.k !== 'shop') || it.hidden || !fin[it.step]) continue;
      var r = [it.cx - it.hw, it.cy - it.hh, it.cx + it.hw, it.cy + it.hh];
      if (it.k === 'shop') { if (it.fx > 0) r[2] += AWN_OUT; if (it.fx < 0) r[0] -= AWN_OUT; if (it.fy > 0) r[3] += AWN_OUT; if (it.fy < 0) r[1] -= AWN_OUT; }
      R.push(r);
    }
    // as frestas entre vizinhos (de 0,12 a 0,2 casa): a luz entrava nelas e virava um risco claro entre duas lojas, como se
    // passasse por cima das tendas. Entre paredes desse tamanho, a luz do poste não chega ao chão.
    for (i = 0, j = R.length; i < j; i++) for (var q = 0; q < j; q++) {
      var A = R[i], B = R[q], gx = B[0] - A[2], gy = B[1] - A[3];
      if (gx > 0 && gx <= 0.3 && A[1] < B[3] && B[1] < A[3]) R.push([A[2], Math.max(A[1], B[1]), B[0], Math.min(A[3], B[3])]);
      if (gy > 0 && gy <= 0.3 && A[0] < B[2] && B[0] < A[2]) R.push([Math.max(A[0], B[0]), A[3], Math.min(A[2], B[2]), B[1]]);
    }
    for (i = 0; i < R.length; i++) {
      var x0 = cx + R[i][0] * k, x1 = cx + R[i][2] * k, y0 = cy + R[i][1] * k, y1 = cy + R[i][3] * k;
      var xa = Math.max(0, Math.floor(x0)), xb = Math.min(w - 1, Math.ceil(x1) - 1), ya = Math.max(0, Math.floor(y0)), yb = Math.min(h - 1, Math.ceil(y1) - 1);
      var ia = Math.max(xa, Math.ceil(x0)), ib = Math.min(xb, Math.floor(x1) - 1);     // as colunas inteiras dentro
      for (y = ya; y <= yb; y++) {
        var vy = Math.min(y + 1, y1) - Math.max(y, y0), row = y * w;
        if (vy < 1 || ia > ib) { for (x = xa; x <= xb; x++) edge(row, x, x0, x1, vy); continue; }
        m.fill(255, row + ia, row + ib + 1);
        for (x = xa; x < ia; x++) edge(row, x, x0, x1, 1);
        for (x = ib + 1; x <= xb; x++) edge(row, x, x0, x1, 1);
      }
    }
    roofM = m; roofKey = key; roofItems = items;
    return m;
  }
  // A noite da cidade de agora. No Worker quando dá: a página lê a cidade de dia, manda e segue (antes a conta, de uns 35 ms
  // a mais de 100 ms, travava a página a cada troca de ferramenta e a cada poste posto ou tirado). Aqui, na hora, sem Worker
  // ou quando não há noite nenhuma para mostrar com a noite já caindo (sem isso, a cidade piscaria de dia).
  var nightWorker = null, nightAsk = 0, nightFor = -1, nightQueued = false;
  function showable() { return (nightOk || nightHas) && nightC.width === dayC.width && nightC.height === dayC.height; }
  function nightJob() {
    var w = dayC.width, h = dayC.height, k = S * dpr, cx = w / 2, cy = h / 2;
    return { w: w, h: h, src: dayX.getImageData(0, 0, w, h).data, roof: roofMask(w, h, k, cx, cy), lamps: lamps.map(function (L) { return [L.x, L.y]; }),
      k: k, cx: cx, cy: cy, R: LAMP_R, th: noise(), amb: AMB, warm: WARM, halo: HALO };
  }
  function relight() {
    var w = dayC.width, h = dayC.height;
    if (!w || !h || nightOk) return;
    if (nightWorker === null && me && window.Worker) {
      try {
        nightWorker = new Worker(me);
        nightWorker.onmessage = function (e) {
          var m = e.data;
          if (m.id !== nightAsk) return;                   // já pediram outra (a cidade ou os postes mudaram de novo)
          nightFor = -1;
          if (m.w !== dayC.width || m.h !== dayC.height) { relight(); return; }
          finishNight(new Uint8ClampedArray(m.buf));
          wake();
        };
        nightWorker.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); nightWorker = false; nightFor = -1; relight(); wake(); };
      } catch (err) { nightWorker = false; }
    }
    if (nightWorker && (showable() || night < 0.02 || nightFor === dayVer)) {
      // o pedido sai depois do que estiver rodando agora: um clique que refaz a cidade e os postes pede uma noite só
      if (nightFor !== dayVer && !nightQueued) {
        nightQueued = true;
        Promise.resolve().then(function () {
          nightQueued = false;
          if (nightOk || !nightWorker || nightFor === dayVer || !dayC.width) return;
          var job = nightJob();
          job.id = ++nightAsk; nightFor = dayVer;
          nightWorker.postMessage(job, [job.src.buffer]);
        });
      }
      return;
    }
    nightAsk++; nightFor = -1;                             // o que estava no Worker não serve mais
    finishNight(nightPixels(nightJob()));
  }
  function finishNight(px) {
    var w = dayC.width, h = dayC.height;
    fit(nightC);
    nightX.putImageData(new ImageData(px, w, h), 0, 0);
    // as luzes próprias (a vitrine, a porta da escada) somadas por cima, pela placa de vídeo (sem ler pixel a pixel)
    paintGlow(); nightX.setTransform(1, 0, 0, 1, 0, 0); nightX.globalCompositeOperation = 'lighter'; nightX.drawImage(glowC, 0, 0); nightX.globalCompositeOperation = 'source-over';
    nightOk = true; nightHas = true;
    if (fadeOnReady) { fadeOnReady = false; lampFade = 0; lampFadeT = now(); }
  }
  // a luz que chega num ponto (para os zumbis e o jogador): a da lua, a dos postes e a do clarão do tiro
  function lightAt(x, y) {
    var l = 0.62;
    for (var i = 0; i < lamps.length; i++) { var dx = lamps[i].x - x, dy = lamps[i].y - y, q = (dx * dx + dy * dy) / (LAMP_R * LAMP_R); if (q < 1) { var f = 1 - q; l += f * f * 0.5; } }
    if (flash > 0) { var d = Math.hypot(x, y) / 3.4; if (d < 1) l += (1 - d) * (1 - d) * flash * 0.8; }
    return l > 1.15 ? 1.15 : l;
  }
  // os brilhos que somam luz (o clarão do tiro no chão): um degradê redondo pintado pixel a pixel, com o ruído azul
  var flashC = document.createElement('canvas'), flashR = 0;
  function makeSprites() {
    var R = Math.max(8, Math.round(3.2 * S * dpr)), d = R * 2, th = noise();
    flashC.width = d; flashC.height = d; flashR = R;
    var fx = flashC.getContext('2d'), img = fx.createImageData(d, d), o = img.data;
    for (var y = 0, i = 0; y < d; y++) for (var x = 0; x < d; x++, i += 4) {
      var q = (Math.pow(x + 0.5 - R, 2) + Math.pow(y + 0.5 - R, 2)) / (R * R), f = q < 1 ? (1 - q) * (1 - q) : 0, t = th[((y & 63) << 6) | (x & 63)];
      o[i] = 255 * 0.5 * f + t; o[i + 1] = 178 * 0.5 * f + t; o[i + 2] = 96 * 0.5 * f + t; o[i + 3] = 255;
    }
    fx.putImageData(img, 0, 0);
  }

  // ---------- O caminho dos zumbis ----------
  // A cena vira uma grade de meia casa: livre ou ocupada (as esquinas, os carros, o ônibus, as barricadas, as árvores, com
  // uma folga). Um mapa de distâncias até o meio (Dijkstra, uma vez por cena) diz para que lado cada casa da grade anda.
  // São dois mapas: o dos zumbis normais e o dos grandes (com mais folga, para não entalarem nas brechas estreitas). Perto do
  // meio o zumbi vai reto. Os choques com as coisas da cena são feitos com a forma de verdade de cada uma (girada).
  var RES = 0.5, gx0 = 0, gy0 = 0, GW = 0, GH = 0, SPAWNS = [], SPAWNB = [], pathOk = false;
  var F1 = null, F2 = null;             // os dois mapas: { blk, dist, fx, fy }
  var OB = [], OBG = null, OBW = 0, OBH = 0, obx0 = 0, oby0 = 0;       // as coisas sólidas e a grade delas (de 2 em 2 casas)
  function inShape(o, x, y, e) {
    var dx = x - o.cx, dy = y - o.cy;
    if (o.r !== undefined) { var q = o.r + e; return dx * dx + dy * dy <= q * q; }
    var lx = dx * o.ca + dy * o.sa, ly = -dx * o.sa + dy * o.ca;
    return lx >= -o.hw - e && lx <= o.hw + e && ly >= -o.hh - e && ly <= o.hh + e;
  }
  function bounds(o) {
    if (o.r !== undefined) return [o.cx - o.r, o.cy - o.r, o.cx + o.r, o.cy + o.r];
    var ex = Math.abs(o.hw * o.ca) + Math.abs(o.hh * o.sa), ey = Math.abs(o.hw * o.sa) + Math.abs(o.hh * o.ca);
    return [o.cx - ex, o.cy - ey, o.cx + ex, o.cy + ey];
  }
  var NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
  function field(e) {                   // um mapa: as casas ocupadas (com a folga e), a distância até o meio e a direção
    var n = GW * GH, blk = new Uint8Array(n), dist = new Float64Array(n), fx = new Float32Array(n), fy = new Float32Array(n), i, j, x, y;   // a distância em Float64: em Float32 o valor guardado arredonda e o Dijkstra pula casas
    OB.forEach(function (o) {
      var b = bounds(o), g0 = clamp(Math.floor((b[0] - e - gx0) / RES), 0, GW - 1), g1 = clamp(Math.ceil((b[2] + e - gx0) / RES), 0, GW - 1), h0 = clamp(Math.floor((b[1] - e - gy0) / RES), 0, GH - 1), h1 = clamp(Math.ceil((b[3] + e - gy0) / RES), 0, GH - 1);
      for (var gi = g0; gi <= g1; gi++) for (var gj = h0; gj <= h1; gj++) if (inShape(o, gx0 + (gi + 0.5) * RES, gy0 + (gj + 0.5) * RES, e)) blk[gj * GW + gi] = 1;
    });
    dist.fill(Infinity);
    var start = cellAt(0, 0);
    if (start < 0) return { blk: blk, dist: dist, fx: fx, fy: fy };
    blk[start] = 0; dist[start] = 0;
    var heap = [start], hd = [0];
    function swap(a, b) { var t = heap[a]; heap[a] = heap[b]; heap[b] = t; t = hd[a]; hd[a] = hd[b]; hd[b] = t; }
    function push(c, d) { heap.push(c); hd.push(d); var k = heap.length - 1; while (k > 0) { var p = (k - 1) >> 1; if (hd[p] <= hd[k]) break; swap(p, k); k = p; } }
    function pop() { var top = heap[0], last = heap.length - 1; swap(0, last); heap.pop(); hd.pop(); var k = 0, L = heap.length; for (;;) { var l = 2 * k + 1, r = l + 1, s = k; if (l < L && hd[l] < hd[s]) s = l; if (r < L && hd[r] < hd[s]) s = r; if (s === k) break; swap(s, k); k = s; } return top; }
    while (heap.length) {
      var d0 = hd[0], c = pop();
      if (d0 > dist[c]) continue;
      var cx = c % GW, cy = (c / GW) | 0;
      for (j = 0; j < 8; j++) {
        var nx = cx + NB[j][0], ny = cy + NB[j][1];
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        var nc = ny * GW + nx;
        if (blk[nc]) continue;
        if (NB[j][2] > 1 && (blk[cy * GW + nx] || blk[ny * GW + cx])) continue;    // sem cortar quina
        var nd = d0 + NB[j][2];
        if (nd < dist[nc]) { dist[nc] = nd; push(nc, nd); }
      }
    }
    // para que lado cada casa anda: para a vizinha mais perto do meio
    for (y = 0; y < GH; y++) for (x = 0; x < GW; x++) {
      i = y * GW + x;
      var best = dist[i], bx = 0, by = 0;
      for (j = 0; j < 8; j++) {
        var ax = x + NB[j][0], ay = y + NB[j][1];
        if (ax < 0 || ay < 0 || ax >= GW || ay >= GH) continue;
        if (NB[j][2] > 1 && (blk[y * GW + ax] || blk[ay * GW + x])) continue;
        var ac = ay * GW + ax;
        if (dist[ac] < best) { best = dist[ac]; bx = NB[j][0]; by = NB[j][1]; }
      }
      if (bx || by) { var l = Math.hypot(bx, by); fx[i] = bx / l; fy[i] = by / l; }
      else { var wx = gx0 + (x + 0.5) * RES, wy = gy0 + (y + 0.5) * RES, wl = Math.hypot(wx, wy) || 1; fx[i] = -wx / wl; fy[i] = -wy / wl; }
    }
    return { blk: blk, dist: dist, fx: fx, fy: fy };
  }
  function raster() {
    var m = 4.5, i, x, y;
    gx0 = Math.floor((view.x0 - m) / RES) * RES; gy0 = Math.floor((view.y0 - m) / RES) * RES;
    GW = Math.ceil((view.x1 + m - gx0) / RES); GH = Math.ceil((view.y1 + m - gy0) / RES);
    OB = items.filter(function (it) { return it.solid && fin[it.step]; });
    obx0 = gx0; oby0 = gy0; OBW = Math.ceil(GW * RES / 2) + 1; OBH = Math.ceil(GH * RES / 2) + 1;
    OBG = []; for (i = 0; i < OBW * OBH; i++) OBG.push([]);
    OB.forEach(function (o) {
      var b = bounds(o), a0 = clamp(Math.floor((b[0] - 1.3 - obx0) / 2), 0, OBW - 1), a1 = clamp(Math.floor((b[2] + 1.3 - obx0) / 2), 0, OBW - 1), c0 = clamp(Math.floor((b[1] - 1.3 - oby0) / 2), 0, OBH - 1), c1 = clamp(Math.floor((b[3] + 1.3 - oby0) / 2), 0, OBH - 1);
      for (var p = a0; p <= a1; p++) for (var q = c0; q <= c1; q++) OBG[q * OBW + p].push(o);
    });
    F1 = field(0.32); F2 = field(0.52);
    // onde os zumbis nascem: casas livres, com caminho, logo fora do que aparece
    SPAWNS = []; SPAWNB = [];
    for (y = 0; y < GH; y++) for (x = 0; x < GW; x++) {
      i = y * GW + x;
      var px = gx0 + (x + 0.5) * RES, py = gy0 + (y + 0.5) * RES, out = Math.max(view.x0 - px, px - view.x1, view.y0 - py, py - view.y1);
      if (out < 0.7 || out > 3.6) continue;
      if (!F1.blk[i] && isFinite(F1.dist[i])) SPAWNS.push(i);
      if (!F2.blk[i] && isFinite(F2.dist[i])) SPAWNB.push(i);
    }
    if (!SPAWNB.length) SPAWNB = SPAWNS;
    pathOk = true;
  }
  function cellAt(x, y) { var i = Math.floor((x - gx0) / RES), j = Math.floor((y - gy0) / RES); return i < 0 || j < 0 || i >= GW || j >= GH ? -1 : j * GW + i; }
  var FLX = 0, FLY = 0;
  function flow(x, y, big) {            // a direção do caminho num ponto: a média das quatro casas da grade em volta
    var F = big && F2 ? F2 : F1, FX = F.fx, FY = F.fy;
    var fx = (x - gx0) / RES - 0.5, fy = (y - gy0) / RES - 0.5, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    if (i < 0 || j < 0 || i >= GW - 1 || j >= GH - 1) { var l = Math.hypot(x, y) || 1; FLX = -x / l; FLY = -y / l; return; }
    var a = j * GW + i, b = a + 1, c = a + GW, d = c + 1;
    var vx = FX[a] * (1 - u) * (1 - v) + FX[b] * u * (1 - v) + FX[c] * (1 - u) * v + FX[d] * u * v;
    var vy = FY[a] * (1 - u) * (1 - v) + FY[b] * u * (1 - v) + FY[c] * (1 - u) * v + FY[d] * u * v;
    var m = Math.hypot(vx, vy);
    if (m < 1e-4) { var l2 = Math.hypot(x, y) || 1; FLX = -x / l2; FLY = -y / l2; } else { FLX = vx / m; FLY = vy / m; }
  }
  function obsNear(x, y) { var p = Math.floor((x - obx0) / 2), q = Math.floor((y - oby0) / 2); return p < 0 || q < 0 || p >= OBW || q >= OBH ? null : OBG[q * OBW + p]; }
  function solidAt(x, y) { var list = obsNear(x, y); if (!list) return false; for (var i = 0; i < list.length; i++) if (inShape(list[i], x, y, 0)) return true; return false; }
  // tira o círculo (x, y, r) de dentro das coisas sólidas; devolve a nova posição em PUSHX, PUSHY
  var PUSHX = 0, PUSHY = 0;
  function pushOut(x, y, r) {
    var list = obsNear(x, y);
    PUSHX = x; PUSHY = y;
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      var o = list[i], dx = x - o.cx, dy = y - o.cy, d, ov;
      if (o.r !== undefined) { d = Math.hypot(dx, dy); ov = o.r + r - d; if (ov > 0 && d > 1e-6) { x += dx / d * ov; y += dy / d * ov; } continue; }
      var lx = dx * o.ca + dy * o.sa, ly = -dx * o.sa + dy * o.ca;
      if (lx < -o.hw - r || lx > o.hw + r || ly < -o.hh - r || ly > o.hh + r) continue;
      var nx = clamp(lx, -o.hw, o.hw), ny = clamp(ly, -o.hh, o.hh), ex = lx - nx, ey = ly - ny;
      d = Math.hypot(ex, ey);
      if (d >= r) continue;
      if (d > 1e-6) { lx = nx + ex / d * r; ly = ny + ey / d * r; }
      else {                            // o centro entrou: sai pelo lado mais perto
        var L = lx + o.hw, R = o.hw - lx, Tt = ly + o.hh, B = o.hh - ly, mn = Math.min(L, R, Tt, B);
        if (mn === L) lx = -o.hw - r; else if (mn === R) lx = o.hw + r; else if (mn === Tt) ly = -o.hh - r; else ly = o.hh + r;
      }
      x = o.cx + lx * o.ca - ly * o.sa; y = o.cy + lx * o.sa + ly * o.ca;
    }
    PUSHX = x; PUSHY = y;
  }

  // ---------- O jogo ----------
  // A escala da cena: 1 casa = uns 2,2 m (o carro tem 0,94 de largura e 1,9 de comprimento). Gente vista de cima: os ombros
  // (o raio é a metade da largura deles, uns 0,33 m), a cabeça e os braços. Antes o jogador e os zumbis eram bolinhas com o
  // dobro disso (a cabeça quase do tamanho de um carro); a arma, o clarão, a cápsula e os pedaços acompanham.
  var PR = 0.15;                        // o raio do jogador (a metade da largura dos ombros)
  var GUNS = [
    { en: 'Pistol', pt: 'Pistola', dmg: 1.5, rate: 3.6, spread: 0.035, speed: 27, mag: 12, reload: 0.85, pierce: 0, len: 0.55, kick: 0.045, shake: 0, punch: 1.6, shell: 0.022, price: 0, barrel: [0.13, 0.045], flash: 0.55, hold: { g0: 1.25, off: 0.05, turn: 0.08, rh: 0.12, lh: 0.12 } },
    { en: 'Rifle', pt: 'Rifle', dmg: 3.4, rate: 4.6, spread: 0.02, speed: 38, mag: 24, reload: 1.1, pierce: 1, len: 1.05, kick: 0.07, shake: 1.2, punch: 2.8, shell: 0.026, price: 110, barrel: [0.44, 0.05], flash: 0.75, hold: { g0: -0.3, off: 0.36, turn: 0.55, rh: 0.3, lh: 0.6 } },
    { en: 'Machine gun', pt: 'Metralhadora', dmg: 2.1, rate: 11, spread: 0.07, speed: 32, mag: 60, reload: 1.45, pierce: 0, len: 0.82, kick: 0.04, shake: 0.7, punch: 1.2, shell: 0.024, price: 320, barrel: [0.4, 0.068], flash: 0.7, hold: { g0: -0.22, off: 0.38, turn: 0.5, rh: 0.28, lh: 0.58 } },
    { en: 'Minigun', pt: 'Minigun', dmg: 2.2, rate: 24, spread: 0.1, speed: 35, mag: 240, reload: 2.0, pierce: 0, len: 1.15, kick: 0.022, shake: 0.9, punch: 0.7, shell: 0.022, price: 850, barrel: [0.44, 0.1], flash: 0.85, spin: 0.45, hold: { g0: 0.15, off: 0.5, turn: 0.32, rh: 0.06, lh: 0.3 } }
  ];
  // hold: como cada arma é segurada, em raios do jogador. g0 é onde a arma começa, à frente do centro (a pistola fica na
  // ponta dos braços esticados; as longas, com a coronha no ombro), off o quanto a linha da arma fica à direita (as longas
  // apoiam no ombro direito; o tiro sai dali, paralelo à mira), turn o quanto o corpo gira (o ombro esquerdo vai para a
  // frente) e rh e lh onde ficam as mãos ao longo da arma (0 é a coronha, 1 a boca do cano).
  // punch: o tranco da tela para trás a cada tiro (em pixels), shell: o tamanho da cápsula que sai pelo lado
  function muzzle(G) { return PR * G.hold.g0 + G.barrel[0]; }  // a boca do cano, à frente do jogador (e PR * hold.off à direita)
  // os zumbis: o raio, a vida, a velocidade, a mordida (o estrago e o intervalo até a próxima) e quanto pagam; c é a pele
  // (verde), cl as três cores de roupa (cada zumbi pega uma) e eye a cor do brilho dos olhos. Depois de morder, o zumbi recua um pouco: um bando em volta tira vida aos poucos, e dá
  // tempo de reagir. O tiro pega num raio um pouco maior que o dos ombros (HITR: os braços esticados para a frente também).
  var ZK = {
    walker: { r: 0.15, heavy: 1, hp: 2.6, sp: 1.15, bite: 7, every: 0.9, pay: 4, c: [104, 186, 92], cl: [[84, 94, 114], [112, 94, 78], [92, 106, 84]], eye: [255, 222, 120] },
    runner: { r: 0.13, heavy: 0.78, hp: 1.7, sp: 2.0, bite: 5, every: 0.7, pay: 6, c: [160, 222, 106], cl: [[128, 92, 74], [96, 90, 124], [122, 112, 96]], eye: [255, 196, 110] },
    brute: { r: 0.22, heavy: 1.5, hp: 12, sp: 0.82, bite: 14, every: 1.0, pay: 14, c: [62, 134, 70], cl: [[72, 68, 62], [58, 68, 84], [88, 70, 56]], eye: [255, 140, 70] },
    boss: { r: 0.36, heavy: 2.4, hp: 300, sp: 0.64, bite: 16, every: 1.1, pay: 250, c: [86, 160, 78], cl: [[96, 56, 62], [96, 56, 62], [96, 56, 62]], eye: [255, 74, 60] }
  };
  var HITR = 0.1;
  var KINDS = ['walker', 'runner', 'brute', 'boss'];
  var MAXZ = 140, ZS = [], zAlive = 0;
  for (var zi = 0; zi < MAXZ; zi++) ZS.push({ on: false, id: zi, kind: 'walker', heavy: 1, x: 0, y: 0, fa: 0, r: 0.15, hp: 1, max: 1, sp: 1, bite: 1, every: 1, cd: 0, pay: 0, hit: 0, kx: 0, ky: 0, seed: 0, b: 0, dr: 0.15, pop: -1e9, atk: false });
  // os tiros, as partículas e as manchas: listas de tamanho fixo
  var MAXB = 640, BX = new Float32Array(MAXB), BY = new Float32Array(MAXB), BVX = new Float32Array(MAXB), BVY = new Float32Array(MAXB), BL = new Float32Array(MAXB), BD = new Float32Array(MAXB), BP = new Int8Array(MAXB), BG = new Int8Array(MAXB), BH = new Int16Array(MAXB), BT = new Float32Array(MAXB), bTop = 0;
  var MAXP = 900, QX = new Float32Array(MAXP), QY = new Float32Array(MAXP), QVX = new Float32Array(MAXP), QVY = new Float32Array(MAXP), QL = new Float32Array(MAXP), QM = new Float32Array(MAXP), QS = new Float32Array(MAXP), QC = new Int8Array(MAXP), qTop = 0, qLive = 0;
  // as cores das partículas: 0-2 o verde dos zumbis, 3-6 os confetes, 7 e 8 as faíscas (do acerto e da parede), 9 a cápsula
  // que a arma cospe, 10 o verde escuro dos pedaços, 11 a faísca branca do cano, 12 o vermelho e 13 a poeira. As de PADD
  // somam luz e são desenhadas como risquinhos na direção em que vão; os confetes (3-6) não encolhem nem freiam muito.
  var PCOL = [[96, 176, 84], [70, 140, 64], [150, 214, 110], [240, 178, 74], [255, 255, 255], [120, 200, 255], [255, 120, 150], [255, 214, 140], [255, 176, 96], [214, 172, 92], [44, 88, 42], [255, 246, 226], [226, 86, 79], [138, 140, 144]];
  var PADD = [0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0], PLW = [0, 0, 0, 0, 0, 0, 0, 0.05, 0.045, 0, 0, 0.032, 0, 0];
  // as manchas no chão: a principal (comprida na direção do tiro) e até 5 respingos em volta, guardados na hora
  var MAXD = 90, DX = new Float32Array(MAXD), DY = new Float32Array(MAXD), DR = new Float32Array(MAXD), DA = new Float32Array(MAXD), DT = new Float32Array(MAXD), dTop = 0;
  var DSX = new Float32Array(MAXD * 5), DSY = new Float32Array(MAXD * 5), DSR = new Float32Array(MAXD * 5);
  // quem acabou de morrer: o corpo incha e some, com um anel que abre (o tempo é o dos efeitos, fxT, que para na pausa)
  var MAXK = 48, KX = new Float32Array(MAXK), KY = new Float32Array(MAXK), KR = new Float32Array(MAXK), KT = new Float32Array(MAXK).fill(-1), KD = new Float32Array(MAXK), KB = new Float32Array(MAXK), KC = new Array(MAXK), kTop = 0, kLive = 0, fxT = 0;
  var floats = [];                      // os textos que sobem ("+$7", "Wave 3 concluída")
  var gunI = 0, dmgLvl = 0, mag = 12, reloadT = 0, cool = 0, spin = 0, recoil = 0, flash = 0, flashK = 1, shake = 0, kickX = 0, kickY = 0, stopT = 0, barrelSpin = 0;
  var camX = 0, camY = 0;               // o tremor deste quadro, em pixels do canvas
  var aim = -Math.PI / 2, firing = false, keyFire = false, keyTurn = 0, aimPt = null;
  var money = 0, hp = 100, wave = 0, kills = 0, queue = [], qi = 0, waveT = 0, phaseT = 0, state = 'idle', gameT = 0, hudN = 0, timeScale = 1;
  var best = (function () { try { return JSON.parse(localStorage.getItem('hr-zumbis') || '{}') || {}; } catch (e) { return {}; } })();
  function saveBest() { try { localStorage.setItem('hr-zumbis', JSON.stringify(best)); } catch (e) {} }
  function gunName(i) { return pt() ? GUNS[i].pt : GUNS[i].en; }
  function nextUp() {
    if (gunI < GUNS.length - 1) return { gun: gunI + 1, name: gunName(gunI + 1), price: GUNS[gunI + 1].price };
    return { gun: -1, name: (pt() ? 'Dano +25%' : 'Damage +25%'), price: Math.round(500 * Math.pow(1.45, dmgLvl) / 50) * 50 };
  }
  function buy() {
    if (state === 'idle' || state === 'code' || state === 'over' || state === 'won') return;
    var u = nextUp();
    if (money < u.price) { hud.up.classList.remove('is-no'); void hud.up.offsetWidth; hud.up.classList.add('is-no'); return; }
    money -= u.price;
    if (u.gun >= 0) { gunI = u.gun; mag = GUNS[gunI].mag; reloadT = 0; spin = 0; } else dmgLvl++;
    floats.push({ text: u.name + '!', x: 0, y: -PR - 0.9, t: T, life: 1300, big: true, gold: true });
    for (var i = 0; i < 26; i++) { var a = Math.random() * TAU, s = 2 + Math.random() * 3; part(Math.cos(a) * PR, Math.sin(a) * PR, Math.cos(a) * s, Math.sin(a) * s, 0.7, 0.07, 3 + (i % 4)); }
    say((pt() ? 'Upgrade: ' : 'Upgrade: ') + u.name);
    hud.gun.classList.remove('is-new'); void hud.gun.offsetWidth; hud.gun.classList.add('is-new');
    updateHud(); wake();
  }
  // as waves: zumbis andando, depois os rápidos (wave 3) e os grandões (wave 5); na wave 10, o chefão
  function makeWave(w) {
    var q = [], n = Math.round(6 + 2.6 * w), fast = w >= 3 ? 2 * (w - 2) : 0, brute = w >= 5 ? w - 4 : 0, dur = 10 + 2 * w, i;
    for (i = 0; i < n; i++) q.push({ k: 'walker', t: dur * (i / n) * (0.85 + 0.3 * Math.random()) });
    for (i = 0; i < fast; i++) q.push({ k: 'runner', t: dur * (0.25 + 0.75 * (i + 1) / (fast + 1)) });
    for (i = 0; i < brute; i++) q.push({ k: 'brute', t: dur * (0.45 + 0.55 * (i + 1) / (brute + 1)) });
    if (w === 10) q.push({ k: 'boss', t: dur * 0.72 });
    q.sort(function (a, b) { return a.t - b.t; });
    return q;
  }
  function spawn(kind) {
    if (!pathOk) raster();
    if (!SPAWNS.length) return false;
    for (var i = 0; i < MAXZ; i++) if (!ZS[i].on) break;
    if (i >= MAXZ) return false;
    var z = ZS[i], K = ZK[kind], SP = K.r > 0.3 ? SPAWNB : SPAWNS, c = SP[(Math.random() * SP.length) | 0], hpMul = kind === 'boss' ? 1 : Math.pow(1.16, wave - 1), spMul = 1 + 0.07 * (wave - 1);
    z.on = true; z.kind = kind; z.r = K.r; z.heavy = K.heavy; z.max = z.hp = K.hp * hpMul; z.sp = K.sp * spMul * (0.9 + 0.2 * Math.random()); z.bite = K.bite * (kind === 'boss' ? 1 : 1 + 0.05 * (wave - 1)); z.every = K.every; z.cd = 0; z.pay = K.pay + (kind === 'boss' ? 0 : wave * (kind === 'brute' ? 2 : 1));
    z.x = gx0 + ((c % GW) + 0.5) * RES + (Math.random() - 0.5) * 0.3; z.y = gy0 + (((c / GW) | 0) + 0.5) * RES + (Math.random() - 0.5) * 0.3;
    z.hit = 0; z.pop = -1e9; z.kx = z.ky = 0; z.seed = Math.random(); z.atk = false; z.fa = Math.atan2(-z.y, -z.x);
    zAlive++;
    return true;
  }
  function newGame() {
    paused = false; clearTimeout(endTimer);
    for (var i = 0; i < MAXZ; i++) ZS[i].on = false;
    zAlive = 0; bTop = 0; BL.fill(0); dTop = 0; DT.fill(0); KT.fill(-1); kLive = 0; floats = [];
    gunI = 0; dmgLvl = 0; mag = GUNS[0].mag; reloadT = 0; cool = 0; spin = 0; money = 0; hp = 100; wave = 0; kills = 0; gameT = 0;
    shake = kickX = kickY = stopT = 0;
    hideBanner();
    nextWave();
  }
  function nextWave() {
    wave++; queue = makeWave(wave); qi = 0; waveT = 0; phaseT = 0; state = 'intro';
    var sub = wave === 1 ? (coarse ? tr(['Touch and hold towards the zombies to shoot', 'Toque e segure na direção dos zumbis para atirar']) : tr(['Aim with the mouse and hold the click to shoot', 'Mire com o mouse e segure o clique para atirar']))
      : wave === 10 ? tr(['Last wave: here comes the boss', 'Última wave: o chefão vem aí']) : tr(['Faster and stronger zombies', 'Zumbis mais rápidos e mais fortes']);
    showBanner('Wave ' + wave, sub, null, null, wave === 1 ? 2400 : 1500, 'is-wave');
    if (wave === 1) codeEl.classList.add('is-folded');      // o código sai quando o aviso da wave entra (ficava por baixo dele)
    say('Wave ' + wave + '. ' + sub);
    updateHud();
  }
  function waveClear() {
    var bonus = 15 * wave;
    money += bonus; hp = Math.min(100, hp + 35); mag = GUNS[gunI].mag; reloadT = 0;
    if (wave >= 10) { win(); return; }
    state = 'clear'; phaseT = 0;
    showBanner(pt() ? 'Wave ' + wave + ' concluída' : 'Wave ' + wave + ' cleared', '+$' + bonus + ' · ' + tr(['+35 health', '+35 de vida']) + (money >= nextUp().price ? ' · ' + tr(['upgrade ready!', 'dá para fazer upgrade!']) : ''), null, null, 2600, 'is-clear');
    say(bannerTitle.textContent + '. ' + bannerText.textContent);
    updateHud();
  }
  function record() { if (!best.wave || wave > best.wave) best.wave = wave; saveBest(); }
  function over() {
    state = 'over'; firing = keyFire = false; hp = 0;
    // o jogador cai: um estouro dourado e vermelho, um anel e um tremor forte que vai parando (em stepFx, que segue rodando)
    for (var i = 0; i < 44; i++) { var a = Math.random() * TAU, s = 1.6 + Math.random() * 4.4; part(Math.cos(a) * PR * 0.6, Math.sin(a) * PR * 0.6, Math.cos(a) * s, Math.sin(a) * s, 0.5 + Math.random() * 0.6, 0.045 + Math.random() * 0.06, i % 3 === 2 ? 9 : 12); }
    dying(0, 0, PR, [240, 178, 74], 1, 0.7);
    if (!reduced) shake = 3;
    var was = best.wave || 0; record();
    var title = tr(['The zombies got you', 'Os zumbis te pegaram']), text = (pt() ? 'Você chegou à wave ' : 'You reached wave ') + wave + ' · ' + kills + (pt() ? ' zumbis' : ' zombies') + (wave > was ? (pt() ? ' · recorde!' : ' · new record!') : (pt() ? ' · recorde: wave ' : ' · record: wave ') + best.wave);
    theEnd('over', title, text, tr(['Try again', 'Tentar de novo']), 'is-over');
    updateHud();
  }
  // o aviso do fim espera um instante: ele fica no meio, bem em cima do jogador, e cobria o estouro da morte (ou a do chefão)
  var endTimer = 0;
  function theEnd(st, title, text, btn, cls) {
    clearTimeout(endTimer);
    endTimer = setTimeout(function () { if (state === st) showBanner(title, text, btn, newGame, 0, cls); }, 700);
    say(title + '. ' + text);
  }
  function win() {
    state = 'won'; firing = keyFire = false;
    best.won = (best.won || 0) + 1; record();
    theEnd('won', tr(['You survived all 10 waves!', 'Você sobreviveu às 10 waves!']), kills + (pt() ? ' zumbis · ' : ' zombies · ') + Math.round(gameT / 60 * 10) / 10 + ' min', tr(['Play again', 'Jogar de novo']), 'is-won');
    celebrate('');
    updateHud();
  }
  function shoot(G) {
    var a = aim + (Math.random() - 0.5) * 2 * G.spread, ca = Math.cos(a), sa = Math.sin(a), tip = muzzle(G) - 0.04, off = PR * G.hold.off;
    var ma = Math.cos(aim), mb = Math.sin(aim);
    for (var tries = 0; tries < MAXB; tries++) { bTop = (bTop + 1) % MAXB; if (BL[bTop] <= 0) break; }
    var i = bTop;
    BX[i] = ma * tip - mb * off; BY[i] = mb * tip + ma * off; BVX[i] = ca * G.speed; BVY[i] = sa * G.speed; BL[i] = 1.4; BD[i] = G.dmg * (1 + 0.25 * dmgLvl); BP[i] = G.pierce; BG[i] = gunI; BH[i] = -1; BT[i] = 0;
    flash = Math.min(1, flash + G.flash); flashK = 0.8 + Math.random() * 0.45; recoil = G.kick;
    if (!reduced) {                     // o tremor e o tranco da tela para trás, contra a mira
      shake = Math.min(3, shake + G.shake);
      kickX = clamp(kickX - ca * G.punch, -4, 4); kickY = clamp(kickY - sa * G.punch, -4, 4);
    }
    // a cápsula sai pelo lado direito da arma e escorrega no chão; faíscas brancas saem do cano
    var ea = aim + Math.PI / 2 + 0.4 + (Math.random() - 0.5) * 0.6, es = 2.2 + Math.random() * 1.4;
    var ex2 = PR * G.hold.g0 + G.barrel[0] * 0.3, ey2 = off + G.barrel[1] * 0.5 + 0.02;
    part(ma * ex2 - mb * ey2, mb * ex2 + ma * ey2, Math.cos(ea) * es * 0.8, Math.sin(ea) * es * 0.8, 0.6 + Math.random() * 0.35, G.shell, 9);
    var mt = muzzle(G);
    for (var k = G.rate > 15 ? 1 : 2; k > 0; k--) { var sp = a + (Math.random() - 0.5) * 0.7, sv = 7 + Math.random() * 6; part(ma * mt - mb * off, mb * mt + ma * off, Math.cos(sp) * sv, Math.sin(sp) * sv, 0.06 + Math.random() * 0.07, 0.03, 11); }
  }
  // quem morreu: o corpo (da cor c, na luz b) incha e some em d segundos, com um anel claro que abre
  function dying(x, y, r, c, b, d) {
    kTop = (kTop + 1) % MAXK;
    KX[kTop] = x; KY[kTop] = y; KR[kTop] = r; KC[kTop] = c; KB[kTop] = b; KD[kTop] = d; KT[kTop] = fxT;
    kLive++; wake();
  }
  function part(x, y, vx, vy, life, s, col) {
    qTop = (qTop + 1) % MAXP;
    var i = qTop;
    if (QL[i] <= 0) qLive++;
    QX[i] = x; QY[i] = y; QVX[i] = vx; QVY[i] = vy; QL[i] = life; QM[i] = life; QS[i] = s; QC[i] = col;
  }
  function burst(x, y, n, col, speed, life) { for (var i = 0; i < n; i++) { var a = Math.random() * TAU, s = speed * (0.4 + Math.random() * 0.8); part(x, y, Math.cos(a) * s, Math.sin(a) * s, life * (0.6 + Math.random() * 0.6), 0.07 + Math.random() * 0.05, col); } wake(); }
  function celebrate(text) {
    if (text) floats.push({ text: text, x: 0, y: -1.6, t: T, life: 1500, big: true, gold: true });
    for (var i = 0; i < 60; i++) { var a = Math.random() * TAU, s = 3 + Math.random() * 5; part(Math.cos(a) * 0.4, Math.sin(a) * 0.4, Math.cos(a) * s, Math.sin(a) * s, 1.1 + Math.random() * 0.6, 0.09 + Math.random() * 0.06, 3 + (i % 4)); }
    wake();
  }
  // o acerto: o zumbi pisca branco e incha um tiquinho, faíscas voltam na direção do tiro e o verde espirra para o outro lado
  function hitZombie(z, dmg, vx, vy, hx, hy) {
    z.hp -= dmg; z.hit = T + 85; z.pop = T;
    var v = Math.hypot(vx, vy) || 1, ux = vx / v, uy = vy / v, kb = (gunI === 1 ? 1.6 : 0.8) / z.heavy, i, a, s;
    z.kx += ux * kb; z.ky += uy * kb;
    for (i = 0; i < 2; i++) { a = Math.atan2(-uy, -ux) + (Math.random() - 0.5) * 1.6; s = 3 + Math.random() * 4; part(hx, hy, Math.cos(a) * s, Math.sin(a) * s, 0.1 + Math.random() * 0.1, 0.05, 7); }
    for (i = 0; i < 3; i++) { a = Math.atan2(uy, ux) + (Math.random() - 0.5) * 1.1; s = 2.2 + Math.random() * 3.2; part(hx + ux * z.r * 0.6, hy + uy * z.r * 0.6, Math.cos(a) * s, Math.sin(a) * s, 0.2 + Math.random() * 0.18, 0.025 + Math.random() * 0.02, i === 2 ? 10 : i); }
    if (z.hp <= 0) kill(z, ux, uy);
  }
  // a morte: o corpo estoura num anel, os pedaços voam mais na direção do tiro, a mancha no chão sai comprida para o mesmo
  // lado, com respingos; os grandões e o chefão seguram o jogo um instante (o tranco do golpe) e tremem mais a tela
  function kill(z, ux, uy) {
    z.on = false; zAlive--; kills++;
    money += z.pay;
    floats.push({ text: '+$' + z.pay, x: z.x, y: z.y - z.r - 0.15, t: T, life: 850, gold: true, pop: true });
    var K = ZK[z.kind], dirA = Math.atan2(uy, ux), big = 0.6 + 0.4 * z.heavy, n = Math.round(12 + z.heavy * 9), i, a, s;
    for (i = 0; i < n; i++) {
      var aimed = i % 5 < 3;            // 3 em cada 5 vão para a frente do tiro
      a = aimed ? dirA + (Math.random() - 0.5) * 1.5 : Math.random() * TAU;
      s = (aimed ? 2.4 + Math.random() * 4.2 : 1.2 + Math.random() * 2.4) * big;
      part(z.x, z.y, Math.cos(a) * s, Math.sin(a) * s, 0.35 + Math.random() * 0.4, (0.028 + Math.random() * 0.035) * Math.sqrt(z.heavy) * (i % 7 === 0 ? 1.7 : 1), i % 7 === 0 ? 10 : i % 3);
    }
    for (i = 0; i < 4 + z.heavy * 2; i++) { a = Math.random() * TAU; s = 5 + Math.random() * 5; part(z.x, z.y, Math.cos(a) * s, Math.sin(a) * s, 0.09 + Math.random() * 0.08, 0.04, 7); }
    dying(z.x, z.y, z.r, K.c, (z.b || 8) / 8, z.kind === 'boss' ? 0.75 : z.kind === 'brute' ? 0.34 : 0.24);
    var dr = Math.min(z.r * (1.1 + Math.random() * 0.4), clearance(z.x, z.y) / 1.2);
    if (dr > 0.06) {
      dTop = (dTop + 1) % MAXD; DX[dTop] = z.x; DY[dTop] = z.y; DR[dTop] = dr; DA[dTop] = dirA; DT[dTop] = gameT || 0.001;
      for (var j = 0; j < 5; j++) {     // os respingos: à frente da mancha, só no chão livre
        var o = dTop * 5 + j, da = dirA + (Math.random() - 0.5) * 1.3, dd = dr * (1.05 + Math.random() * 1.4), px = z.x + Math.cos(da) * dd, py = z.y + Math.sin(da) * dd;
        DSR[o] = solidAt(px, py) ? 0 : dr * (0.1 + Math.random() * 0.16); DSX[o] = px; DSY[o] = py;
      }
    }
    if (!reduced) shake = z.kind === 'boss' ? 3 : Math.min(3, shake + (z.kind === 'brute' ? 1.8 : 0.55));
    if (z.kind === 'boss') stopT = 0.22; else if (z.kind === 'brute') stopT = Math.max(stopT, 0.05);
    updateHud();
  }
  // um passo do jogo (dt em segundos)
  var HASH = null, HNEXT = new Int16Array(MAXZ), HW = 0, HH = 0, hx0 = 0, hy0 = 0;
  function step(dt) {
    if (!pathOk) raster();
    gameT += dt;
    var G = GUNS[gunI], i, z;
    aim += keyTurn * 3.4 * dt;
    // a fase: o aviso da wave, a wave e o intervalo
    phaseT += dt;
    if (state === 'intro' && phaseT > (wave === 1 ? 1.6 : 1.2)) { state = 'play'; phaseT = 0; if (wave === 1) codeEl.classList.add('is-folded'); }
    if (state === 'clear' && phaseT > 3.4) nextWave();
    if (state === 'play') {
      waveT += dt;
      while (qi < queue.length && queue[qi].t <= waveT && zAlive < MAXZ - 4) { spawn(queue[qi].k); qi++; }
      if (qi >= queue.length && zAlive === 0) waveClear();
    }
    // a arma
    if (reloadT > 0) { reloadT -= dt; if (reloadT <= 0) { reloadT = 0; mag = G.mag; } }
    var want = (firing || keyFire) && (state === 'play' || state === 'intro' || state === 'clear');
    if (G.spin) spin = clamp(spin + (want ? dt / G.spin : -dt / 0.7), 0, 1);
    barrelSpin += dt * (G.spin ? 30 * spin : 0);
    if (want && reloadT <= 0) {
      var rate = G.rate * (G.spin ? 0.25 + 0.75 * spin : 1);
      cool -= dt;
      for (var guard = 0; cool <= 0 && mag > 0 && guard < 8; guard++) { shoot(G); mag--; cool += 1 / rate; }
      if (mag <= 0) reloadT = G.reload;
    } else cool = Math.max(0, cool - dt);
    recoil = Math.max(0, recoil - dt * 0.9);
    flash = Math.max(0, flash - dt * 9);
    // os zumbis: andam pelo caminho, balançando um pouco, e mordem quando chegam
    var bite = 0;
    for (i = 0; i < MAXZ; i++) {
      z = ZS[i]; if (!z.on) continue;
      var dx = -z.x, dy = -z.y, dd = Math.hypot(dx, dy) || 1e-6, reach = PR + z.r;
      z.atk = dd <= reach + 0.05;
      z.cd -= dt;
      if (z.atk && z.cd <= 0) {         // a mordida, e o tranco para trás
        bite += z.bite; z.cd = z.every;
        var kb = 3.2 / (0.6 + 0.4 * z.heavy); z.kx -= dx / dd * kb; z.ky -= dy / dd * kb;
      }
      var mx = 0, my = 0;
      if (!z.atk) {
        var vx, vy;
        if (dd < 3.3) { vx = dx / dd; vy = dy / dd; } else { flow(z.x, z.y, z.r > 0.3); vx = FLX; vy = FLY; }
        var sw = Math.sin(gameT * 2.3 + z.seed * TAU) * 0.24, cs = Math.cos(sw), sn = Math.sin(sw);
        mx = (vx * cs - vy * sn) * z.sp; my = (vx * sn + vy * cs) * z.sp;
      }
      // para onde o corpo vira: para onde anda (com o balanço do andar) ou, mordendo, para o jogador; aos poucos
      var fw = z.atk ? Math.atan2(dy, dx) : (mx || my ? Math.atan2(my, mx) : z.fa), df = fw - z.fa;
      z.fa += Math.atan2(Math.sin(df), Math.cos(df)) * Math.min(1, dt * 9);
      z.x += (mx + z.kx) * dt; z.y += (my + z.ky) * dt;
      var dk = Math.exp(-dt * 9); z.kx *= dk; z.ky *= dk;
      dd = Math.hypot(z.x, z.y) || 1e-6;
      if (dd < reach) { z.x *= reach / dd; z.y *= reach / dd; }
    }
    // um não entra no outro (uma grade de 1 casa para achar os vizinhos)
    hashZombies();
    for (i = 0; i < MAXZ; i++) {
      z = ZS[i]; if (!z.on) continue;
      var cxi = Math.floor(z.x - hx0), cyi = Math.floor(z.y - hy0);
      for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
        var cxn = cxi + ox, cyn = cyi + oy;
        if (cxn < 0 || cyn < 0 || cxn >= HW || cyn >= HH) continue;
        for (var j = HASH[cyn * HW + cxn]; j >= 0; j = HNEXT[j]) {
          if (j <= i) continue;
          var o = ZS[j], ex = o.x - z.x, ey = o.y - z.y, ed = Math.hypot(ex, ey), min = o.r + z.r;
          if (ed < min && ed > 1e-6) { var push = (min - ed) * 0.5, wa = o.r * o.r / (o.r * o.r + z.r * z.r), wb = 1 - wa; ex /= ed; ey /= ed; z.x -= ex * push * 2 * wa; z.y -= ey * push * 2 * wa; o.x += ex * push * 2 * wb; o.y += ey * push * 2 * wb; }
        }
      }
    }
    for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on) continue; pushOut(z.x, z.y, z.r * 0.92); z.x = PUSHX; z.y = PUSHY; }
    if (bite > 0 && (state === 'play' || state === 'intro' || state === 'clear')) {
      hp -= bite;
      hurt();
      if (!reduced) shake = Math.min(3, shake + 1.6);
      if (hp <= 0) over();
    }
    // os tiros: andam, acertam o primeiro zumbi no caminho (o rifle atravessa um) e param nas paredes
    hashZombies();
    for (i = 0; i < MAXB; i++) {
      if (BL[i] <= 0) continue;
      var x0 = BX[i], y0 = BY[i], x1 = x0 + BVX[i] * dt, y1 = y0 + BVY[i] * dt;
      BL[i] -= dt; BT[i] += dt;
      // a parede: anda no caminho de 0,25 em 0,25
      var segL = Math.hypot(x1 - x0, y1 - y0), steps = Math.max(1, Math.ceil(segL / 0.25)), wallT = 2;
      for (var s2 = 1; s2 <= steps; s2++) { var f = s2 / steps; if (solidAt(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f)) { wallT = (s2 - 0.5) / steps; break; } }
      // o zumbi mais perto no caminho
      var bestT = 2, bestZ = null, minx = Math.min(x0, x1) - 1.3, maxx = Math.max(x0, x1) + 1.3, miny = Math.min(y0, y1) - 1.3, maxy = Math.max(y0, y1) + 1.3;
      var ca = clamp(Math.floor(minx - hx0), 0, HW - 1), cb = clamp(Math.floor(maxx - hx0), 0, HW - 1), cc = clamp(Math.floor(miny - hy0), 0, HH - 1), cd = clamp(Math.floor(maxy - hy0), 0, HH - 1);
      var sx = x1 - x0, sy = y1 - y0, s2l = sx * sx + sy * sy || 1e-9;
      for (var gy2 = cc; gy2 <= cd; gy2++) for (var gx2 = ca; gx2 <= cb; gx2++) for (var k = HASH[gy2 * HW + gx2]; k >= 0; k = HNEXT[k]) {
        z = ZS[k];
        if (!z.on || BH[i] === z.id) continue;
        var t = ((z.x - x0) * sx + (z.y - y0) * sy) / s2l; t = clamp(t, 0, 1);
        var px = x0 + sx * t - z.x, py = y0 + sy * t - z.y;
        var hr2 = z.r + HITR; if (px * px + py * py < hr2 * hr2 && t < bestT) { bestT = t; bestZ = z; }
      }
      if (bestZ && bestT < wallT) {
        var hxp = x0 + sx * bestT, hyp = y0 + sy * bestT;
        hitZombie(bestZ, BD[i], BVX[i], BVY[i], hxp, hyp);
        if (BP[i] > 0) { BP[i]--; BH[i] = bestZ.id; BX[i] = x1; BY[i] = y1; }
        else BL[i] = 0;
        continue;
      }
      if (wallT <= 1) {
        var wx = x0 + sx * wallT, wy = y0 + sy * wallT;
        for (var q2 = 0; q2 < 3; q2++) part(wx, wy, -sx / dt * 0.06 + (Math.random() - 0.5) * 3, -sy / dt * 0.06 + (Math.random() - 0.5) * 3, 0.14 + Math.random() * 0.1, 0.045, 8);
        part(wx, wy, -sx / dt * 0.02 + (Math.random() - 0.5) * 1.2, -sy / dt * 0.02 + (Math.random() - 0.5) * 1.2, 0.28 + Math.random() * 0.15, 0.04 + Math.random() * 0.03, 13);   // um tiquinho de poeira
        BL[i] = 0; continue;
      }
      BX[i] = x1; BY[i] = y1;
      if (x1 < view.x0 - 3 || x1 > view.x1 + 3 || y1 < view.y0 - 3 || y1 > view.y1 + 3) BL[i] = 0;
    }
  }
  function hashZombies() {
    hx0 = Math.floor(view.x0 - 5); hy0 = Math.floor(view.y0 - 5); HW = Math.ceil(view.x1 + 5 - hx0) + 1; HH = Math.ceil(view.y1 + 5 - hy0) + 1;
    if (!HASH || HASH.length < HW * HH) HASH = new Int16Array(HW * HH);
    HASH.fill(-1, 0, HW * HH);
    for (var i = 0; i < MAXZ; i++) {
      var z = ZS[i]; if (!z.on) continue;
      var cx = clamp(Math.floor(z.x - hx0), 0, HW - 1), cy = clamp(Math.floor(z.y - hy0), 0, HH - 1), c = cy * HW + cx;
      HNEXT[i] = HASH[c]; HASH[c] = i;
    }
  }
  function stepFx(dt) {                 // as partículas, as manchas e os textos (andam até fora do jogo)
    // o tremor e o tranco da tela param aqui, e não no passo do jogo: depois da morte (ou da vitória) o jogo não anda mais,
    // e a tela ficava tremendo para sempre
    fxT += dt;
    shake = Math.max(0, shake - dt * 14);
    var kd = Math.exp(-dt * 18); kickX *= kd; kickY *= kd;
    if (Math.abs(kickX) + Math.abs(kickY) < 0.04) kickX = kickY = 0;
    kLive = 0;
    for (var k = 0; k < MAXK; k++) if (KT[k] >= 0) { if (fxT - KT[k] >= KD[k]) KT[k] = -1; else kLive++; }
    qLive = 0;
    for (var i = 0; i < MAXP; i++) {
      if (QL[i] <= 0) continue;
      QL[i] -= dt;
      if (QL[i] <= 0) continue;
      qLive++;
      var dk = Math.exp(-dt * (QC[i] >= 3 && QC[i] <= 6 ? 1.6 : QC[i] === 9 ? 6.5 : 5));
      QX[i] += QVX[i] * dt; QY[i] += QVY[i] * dt; QVX[i] *= dk; QVY[i] *= dk;
    }
    for (var f = floats.length - 1; f >= 0; f--) if (T - floats[f].t > floats[f].life) floats.splice(f, 1);
  }
  var hurtT = 0;
  function hurt() { if (T - hurtT < 260) return; hurtT = T; hurtEl.classList.remove('is-on'); void hurtEl.offsetWidth; hurtEl.classList.add('is-on'); }

  // ---------- Desenho ----------
  var night = 0, nightGoal = 0, hover = null;
  function render() {
    var w = canvas.width, h = canvas.height, sx = 0, sy = 0;
    // o tremor (aleatório) mais o tranco do tiro, arredondados no pixel do canvas: a imagem da cena não borra ao tremer
    if ((shake > 0 || kickX || kickY) && !reduced) { sx = Math.round(((Math.random() - 0.5) * shake + kickX) * dpr); sy = Math.round(((Math.random() - 0.5) * shake + kickY) * dpr); }
    camX = sx; camY = sy;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    if (sx || sy) { ctx.fillStyle = '#0b0b0b'; ctx.fillRect(0, 0, w, h); }
    var nightIn = (nightOk || nightHas) && nightC.width === w && nightC.height === h, full = night >= 1 && nightIn && lampFade >= 1;
    if (!full) ctx.drawImage(dayC, sx, sy);
    if (night > 0 && nightIn) {
      if (lampFade < 1) { ctx.globalAlpha = night; ctx.drawImage(oldC, sx, sy); ctx.globalAlpha = night * lampFade; }
      else ctx.globalAlpha = night;
      ctx.drawImage(nightC, sx, sy);
      ctx.globalAlpha = 1;
    }
    // a etapa que está entrando: a onda das ruas ou o pulinho de cada peça
    world(ctx, sx, sy);
    for (var s = 0; s < built; s++) if (!fin[s]) {
      if (s === 0) {
        var rr0 = (T - stepT[0]) / RIPPLE * (Math.hypot(view.x1, view.y1) + 2);
        ctx.save(); ctx.beginPath(); ctx.arc(0, 0, Math.max(0.01, rr0), 0, TAU); ctx.clip();
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(rippleC, sx, sy); ctx.restore(); world(ctx, sx, sy);
      } else {
        // Primeiro as sombras de todas as peças que estão entrando, depois as peças, como na imagem pronta (as sombras ficam
        // embaixo de tudo); e nenhuma sombra em cima de um prédio ou de uma loja que já está de pé ou entrando. Antes, cada
        // peça vinha com a própria sombra: a de um prédio que entrava depois caía em cima do vizinho que já tinha entrado,
        // e só saía de lá quando a etapa terminava.
        var pops = [], roofs = [], i, it, k;
        for (i = 0; i < items.length; i++) {
          it = items[i]; if (it.hidden) continue;
          if (it.step === s) { var t0 = stepT[s] + it.d * DELAY; k = (T - t0) / POP; if (k <= 0) continue; k = k >= 1 ? 1 : easeBack(k); pops.push([it, k]); }
          else if (fin[it.step]) k = 1; else continue;
          if (it.k === 'tower' || it.k === 'shop') roofs.push([it, k]);
        }
        ctx.save(); ctx.beginPath(); ctx.rect(view.x0 - 9, view.y0 - 9, view.x1 - view.x0 + 18, view.y1 - view.y0 + 18);
        for (i = 0; i < roofs.length; i++) {          // o lugar de cada prédio e loja (com o toldo), no tamanho em que está
          it = roofs[i][0]; k = roofs[i][1];
          var r0 = it.cx - it.hw * k, r1 = it.cy - it.hh * k, r2 = it.cx + it.hw * k, r3 = it.cy + it.hh * k;
          if (it.k === 'shop') { var o = AWN_OUT * k; if (it.fx > 0) r2 += o; if (it.fx < 0) r0 -= o; if (it.fy > 0) r3 += o; if (it.fy < 0) r1 -= o; }
          ctx.rect(r0, r1, r2 - r0, r3 - r1);
        }
        ctx.clip('evenodd');
        for (i = 0; i < pops.length; i++) popShadow(ctx, pops[i][0], pops[i][1]);
        ctx.restore();
        for (i = 0; i < pops.length; i++) drawPop(ctx, pops[i][0], pops[i][1]);
      }
    }
    if (tool === 'light' && hover) lampPreview();
    if (tool === 'ui' || tool === 'script') drawGame();
    drawParts();
    drawFloats(sx, sy);
  }
  function lampPreview() {
    var p = local2world(hover), t = lampTarget(p[0], p[1], true);
    if (!t) return;
    var q = t.p, off = t.remove !== undefined;
    if (!off && lamps.length >= MAXLAMPS) return;          // com os 4 postes, só a prévia de tirar
    ctx.lineWidth = PX * 1.5; ctx.setLineDash([PX * 5, PX * 4]); ctx.strokeStyle = off ? 'rgba(255,140,120,0.9)' : 'rgba(255,240,210,0.9)';
    ctx.beginPath(); ctx.arc(q[0], q[1], 0.42, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    if (!off) { ctx.globalAlpha = 0.16; ctx.fillStyle = '#ffd9a0'; ctx.beginPath(); ctx.arc(q[0], q[1], LAMP_R * 0.62, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
  }
  // Gente vista de cima, virada para a: o tronco, a cabeça (à frente dos ombros), a gola e os braços. Cada um só soma ao
  // caminho aberto: um lote inteiro de zumbis vira um caminho só.
  // O tronco visto de cima: o peito na frente, os ombros redondos dos lados e as costas atrás, em curvas (TQ: os pontos de
  // controle e de chegada do lado direito, em raios, com x para a frente; o esquerdo é o espelho, de volta). k encolhe.
  var TQ = [0.44, 0.5, 0.24, 0.8, 0.1, 1.0, -0.1, 0.97, -0.38, 0.93, -0.48, 0.6, -0.58, 0.3, -0.56, 0];
  function torso(c, x, y, a, r, k) {
    var ca = Math.cos(a) * r * (k || 1), sa = Math.sin(a) * r * (k || 1), i, ex, ey;
    c.moveTo(x + ca * 0.42, y + sa * 0.42);
    for (i = 0; i < 16; i += 4) c.quadraticCurveTo(x + ca * TQ[i] - sa * TQ[i + 1], y + sa * TQ[i] + ca * TQ[i + 1], x + ca * TQ[i + 2] - sa * TQ[i + 3], y + sa * TQ[i + 2] + ca * TQ[i + 3]);
    for (i = 12; i >= 0; i -= 4) {
      ex = i ? TQ[i - 2] : 0.42; ey = i ? -TQ[i - 1] : 0;
      c.quadraticCurveTo(x + ca * TQ[i] + sa * TQ[i + 1], y + sa * TQ[i] - ca * TQ[i + 1], x + ca * ex - sa * ey, y + sa * ex + ca * ey);
    }
    c.closePath();
  }
  // a gola: um anel em volta da base da cabeça (a cabeça vem por cima)
  function collar(c, x, y, a, r) { var cx = x + Math.cos(a) * r * 0.06, cy = y + Math.sin(a) * r * 0.06; c.moveTo(cx + r * 0.54, cy); c.arc(cx, cy, r * 0.54, 0, TAU); }
  function head(c, x, y, a, r) {
    var hr = r * 0.44, hx = x + Math.cos(a) * r * 0.12, hy = y + Math.sin(a) * r * 0.12;
    c.moveTo(hx + hr, hy); c.arc(hx, hy, hr, 0, TAU);
  }
  // a luz nos ombros: do lado do sol (alto, à esquerda, como as sombras da cena), em qualquer direção que ele olhe
  function lit(c, x, y, a, r) { torso(c, x - r * 0.15, y - r * 0.19, a, r, 0.6); }
  // o cabelo ralo: a metade de trás da cabeça, mais escura
  function scalp(c, x, y, a, r) {
    var hr = r * 0.44, hx = x + Math.cos(a) * r * 0.06, hy = y + Math.sin(a) * r * 0.06;
    c.moveTo(hx + Math.cos(a + Math.PI / 2) * hr * 0.92, hy + Math.sin(a + Math.PI / 2) * hr * 0.92);
    c.arc(hx, hy, hr * 0.92, a + Math.PI / 2, a + Math.PI * 1.5); c.closePath();
  }
  // a mancha de sangue num dos ombros (de que lado, e se tem, sai do jeito de cada zumbi: seed)
  function blood(c, z) {
    var r = z.dr, side = z.seed > 0.5 ? 1 : -1, ca = Math.cos(z.fa), sa = Math.sin(z.fa), lx = -r * 0.12, ly = side * r * 0.5;
    var x = z.x + ca * lx - sa * ly, y = z.y + sa * lx + ca * ly;
    c.moveTo(x + r * 0.2, y); c.arc(x, y, r * 0.2, 0, TAU);
    var x2 = x + ca * r * 0.16 - sa * side * r * 0.1, y2 = y + sa * r * 0.16 + ca * side * r * 0.1;
    c.moveTo(x2 + r * 0.1, y2); c.arc(x2, y2, r * 0.1, 0, TAU);
  }
  // Os braços do zumbi: o ombro, o cotovelo (aberto para fora) e a mão (fechando para dentro, de garra). Eles balançam com
  // o andar, um de cada vez, e esticam na mordida. Os que têm sangue no ombro trazem aquele braço caído, do lado do corpo.
  var AP = new Float64Array(6);
  function armAt(z, i) {
    var ca = Math.cos(z.fa), sa = Math.sin(z.fa), r = z.dr, ph = gameT * 5.5 * z.sp + z.seed * TAU, sx = -0.06 * r, sy = i * 0.72 * r, ex, ey, hx, hy;
    if ((z.seed * 7) % 1 >= 0.45 && (z.seed * 13) % 1 < 0.55 && (z.seed > 0.5 ? 1 : -1) === i) {
      ex = 0.02 * r; ey = i * 0.98 * r; hx = (0.2 + 0.08 * Math.sin(ph)) * r; hy = i * 1.04 * r;
    } else {
      var R = z.atk ? 1.42 : 1.06 + 0.13 * Math.sin(ph + (i > 0 ? 0 : Math.PI));
      hx = R * r; hy = i * 0.34 * r; ex = 0.44 * R * r; ey = i * 0.9 * r;
    }
    AP[0] = z.x + ca * sx - sa * sy; AP[1] = z.y + sa * sx + ca * sy;
    AP[2] = z.x + ca * ex - sa * ey; AP[3] = z.y + sa * ex + ca * ey;
    AP[4] = z.x + ca * hx - sa * hy; AP[5] = z.y + sa * hx + ca * hy;
  }
  function arms(c, z) { for (var i = -1; i <= 1; i += 2) { armAt(z, i); c.moveTo(AP[0], AP[1]); c.lineTo(AP[2], AP[3]); c.lineTo(AP[4], AP[5]); } }
  // as mangas: o braço de cima, do ombro ao cotovelo, na cor da roupa
  function sleeves(c, z) { for (var i = -1; i <= 1; i += 2) { armAt(z, i); c.moveTo(AP[0], AP[1]); c.lineTo(AP[0] + (AP[2] - AP[0]) * 0.86, AP[1] + (AP[3] - AP[1]) * 0.86); } }
  function hands(c, z) { var hr = z.dr * 0.2; for (var i = -1; i <= 1; i += 2) { armAt(z, i); c.moveTo(AP[4] + hr, AP[5]); c.arc(AP[4], AP[5], hr, 0, TAU); } }
  // os olhos, na frente da cabeça; g > 1: o halo em volta deles
  function eyes(c, z, g) {
    var r = z.dr, hr = r * 0.44, ca = Math.cos(z.fa), sa = Math.sin(z.fa), er = Math.max(hr * 0.17, PX * 0.9) * g;
    for (var i = -1; i <= 1; i += 2) {
      var lx = r * 0.12 + hr * 0.56, ly = i * hr * 0.36, x = z.x + ca * lx - sa * ly, y = z.y + sa * lx + ca * ly;
      c.moveTo(x + er, y); c.arc(x, y, er, 0, TAU);
    }
  }
  // um braço do jogador (no espaço já virado para a mira): do ombro (sx, sy) à mão (hx, hy), com o cotovelo para fora
  // (side: 1 à direita, -1 à esquerda) quando a distância é menor que o braço
  function limb(c, sx, sy, hx, hy, side) {
    var dx = hx - sx, dy = hy - sy, L = Math.hypot(dx, dy) || 1, A = PR * 1.5, h = L < A ? Math.min(PR * 0.42, Math.sqrt(A * A - L * L) / 2) : 0;
    c.moveTo(sx, sy); c.lineTo(sx + dx / 2 - dy / L * h * side, sy + dy / 2 + dx / L * h * side); c.lineTo(hx, hy);
  }
  // A arma, deitada na linha da mira (no espaço já virado para ela): x0 é a coronha, y0 a linha, L o comprimento e w a
  // largura. A pistola: o corpo e o ferrolho. O rifle: a coronha de madeira, o corpo, a luneta em cima (com o reflexo da
  // lente) e o cano fino. A metralhadora: o corpo, o tambor de balas do lado, a capa do cano com furos e a ponta. A minigun:
  // a caixa de trás e os canos girando, presos por um anel.
  // um retângulo de cantos redondos (a mochila)
  function bag(c, x, y, w, h, r) {
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function gun(c, gi, x0, y0, L, w) {
    var i;
    if (gi === 0) {
      c.fillStyle = '#26282c'; c.fillRect(x0, y0 - w / 2, L, w);
      c.fillStyle = '#6c717b'; c.fillRect(x0 + L * 0.1, y0 - w / 2, L * 0.9, w * 0.38);
    } else if (gi === 1) {
      c.fillStyle = '#6b4a2c'; c.fillRect(x0 - PR * 0.04, y0 - w * 0.6, L * 0.27, w * 1.2);
      c.fillStyle = '#26282c'; c.fillRect(x0 + L * 0.22, y0 - w / 2, L * 0.5, w); c.fillRect(x0 + L * 0.7, y0 - w * 0.2, L * 0.3, w * 0.4);
      c.fillStyle = '#5d626c'; c.fillRect(x0 + L * 0.22, y0 - w / 2, L * 0.5, w * 0.26);
      c.fillStyle = '#3a3e46'; c.fillRect(x0 + L * 0.3, y0 - w * 0.36, L * 0.24, w * 0.72);
      c.fillStyle = '#9ad6ff'; c.fillRect(x0 + L * 0.53, y0 - w * 0.28, L * 0.025, w * 0.56);
    } else if (gi === 2) {
      c.fillStyle = '#26282c'; c.fillRect(x0 - PR * 0.04, y0 - w * 0.56, L * 0.2, w * 1.12); c.fillRect(x0 + L * 0.16, y0 - w / 2, L * 0.48, w);
      c.beginPath(); c.arc(x0 + L * 0.4, y0 - w * 0.78, w * 0.5, 0, TAU); c.fill();
      c.fillStyle = '#5d626c'; c.fillRect(x0 + L * 0.16, y0 - w / 2, L * 0.48, w * 0.28);
      c.beginPath(); c.arc(x0 + L * 0.4, y0 - w * 0.78, w * 0.3, 0, TAU); c.fill();
      c.fillStyle = '#3a3e46'; c.fillRect(x0 + L * 0.62, y0 - w * 0.36, L * 0.3, w * 0.72);
      c.fillStyle = '#16171a'; for (i = 0; i < 3; i++) c.fillRect(x0 + L * (0.66 + i * 0.085), y0 - w * 0.14, L * 0.04, w * 0.28);
      c.fillStyle = '#26282c'; c.fillRect(x0 + L * 0.9, y0 - w * 0.16, L * 0.1, w * 0.32);
    } else {
      c.fillStyle = '#26282c'; c.fillRect(x0, y0 - w * 0.55, L * 0.34, w * 1.1);
      c.fillStyle = '#5d626c'; c.fillRect(x0, y0 - w * 0.55, L * 0.34, w * 0.3);
      for (i = 0; i < 3; i++) {
        var o = Math.sin(barrelSpin + i * 2.1) * w * 0.3;
        c.fillStyle = Math.cos(barrelSpin + i * 2.1) > 0 ? '#5a5f68' : '#33363c'; c.fillRect(x0 + L * 0.32, y0 + o - w * 0.1, L * 0.68, w * 0.2);
      }
      c.fillStyle = '#26282c'; c.fillRect(x0 + L * 0.8, y0 - w * 0.46, L * 0.05, w * 0.92);
    }
  }
  function drawGame() {
    var i, z, k, b;
    var playing = tool === 'script' && state !== 'idle' && state !== 'code';
    if (playing) {
      // as manchas verdes dos zumbis derrubados (somem devagar)
      for (i = 0; i < MAXD; i++) {
        if (DT[i] <= 0) continue;
        var age = gameT - DT[i], a = age < 0 ? 0 : 1 - age / 14;
        if (a <= 0) { DT[i] = 0; continue; }
        ctx.globalAlpha = 0.4 * a; ctx.fillStyle = '#2f5a2c';
        ctx.beginPath(); ctx.ellipse(DX[i], DY[i], DR[i] * 1.25, DR[i] * 0.82, DA[i], 0, TAU);
        for (var j = i * 5; j < i * 5 + 5; j++) if (DSR[j] > 0) { ctx.moveTo(DSX[j] + DSR[j], DSY[j]); ctx.arc(DSX[j], DSY[j], DSR[j], 0, TAU); }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // as sombras dos zumbis (os ombros, um pouco deslocados), num caminho só
      for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on) continue; z.b = Math.round(lightAt(z.x, z.y) * 8); var pk = reduced ? 0 : 1 - (T - z.pop) / 120; z.dr = z.r * (pk > 0 ? 1 + 0.15 * pk : 1); }
      ctx.beginPath();
      for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on) continue; torso(ctx, z.x + 0.03, z.y + 0.045, z.fa, z.dr); }
      ctx.globalAlpha = 0.3; ctx.fillStyle = '#000'; ctx.fill(); ctx.globalAlpha = 1;
      // Os zumbis: gente vista de cima, com os braços para a frente. A cor de cada tipo vezes a luz que chega nele (em 9
      // tons), um lote por tipo e tom: os braços (com a borda escura) e as mãos; as mangas e os ombros, na cor da roupa de
      // cada um (três por tipo), com a luz do lado do sol e, em alguns, uma mancha de sangue; a cabeça, com o cabelo ralo.
      // Depois, os olhos de todos, somando luz (à noite, é o que se vê primeiro).
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (k = 0; k < KINDS.length; k++) {
        var K = ZK[KINDS[k]], kr = K.r;
        for (b = 2; b <= 10; b++) {
          var any = false, lb = b / 8, v;
          ctx.beginPath();
          for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on || z.kind !== KINDS[k] || z.b !== b) continue; any = true; arms(ctx, z); }
          if (!any) continue;
          ctx.lineWidth = kr * 0.36; ctx.strokeStyle = rgb(K.c, lb * 0.4); ctx.stroke();
          ctx.lineWidth = kr * 0.23; ctx.strokeStyle = rgb(K.c, lb * 0.86); ctx.stroke();
          ctx.beginPath();
          for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on || z.kind !== KINDS[k] || z.b !== b) continue; hands(ctx, z); }
          ctx.fillStyle = rgb(K.c, lb * 0.74); ctx.fill();
          for (v = 0; v < 3; v++) {
            var anyV = false;
            ctx.beginPath();
            for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on || z.kind !== KINDS[k] || z.b !== b || ((z.seed * 3) | 0) !== v) continue; anyV = true; sleeves(ctx, z); }
            if (!anyV) continue;
            ctx.lineWidth = kr * 0.44; ctx.strokeStyle = rgb(K.cl[v], lb * 0.4); ctx.stroke();
            ctx.lineWidth = kr * 0.3; ctx.strokeStyle = rgb(K.cl[v], lb * 0.9); ctx.stroke();
            ctx.beginPath();
            for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on || z.kind !== KINDS[k] || z.b !== b || ((z.seed * 3) | 0) !== v) continue; torso(ctx, z.x, z.y, z.fa, z.dr); }
            ctx.lineWidth = Math.max(PX, 0.018);
            ctx.fillStyle = rgb(K.cl[v], lb); ctx.fill(); ctx.strokeStyle = rgb(K.cl[v], lb * 0.4); ctx.stroke();
            ctx.beginPath();
            for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on || z.kind !== KINDS[k] || z.b !== b || ((z.seed * 3) | 0) !== v) continue; lit(ctx, z.x, z.y, z.fa, z.dr); }
            ctx.fillStyle = rgb(K.cl[v], Math.min(1.4, lb * 1.26)); ctx.fill();
            ctx.beginPath();
            for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on || z.kind !== KINDS[k] || z.b !== b || ((z.seed * 3) | 0) !== v) continue; collar(ctx, z.x, z.y, z.fa, z.dr); }
            ctx.fillStyle = rgb(K.cl[v], lb * 0.6); ctx.fill();
          }
          ctx.beginPath();
          for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on || z.kind !== KINDS[k] || z.b !== b || (z.seed * 7) % 1 < 0.45) continue; blood(ctx, z); }
          ctx.fillStyle = rgb([118, 30, 28], lb); ctx.fill();
          ctx.beginPath();
          for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on || z.kind !== KINDS[k] || z.b !== b) continue; head(ctx, z.x, z.y, z.fa, z.dr); }
          ctx.lineWidth = Math.max(PX, 0.018);
          ctx.fillStyle = rgb(K.c, Math.min(1.3, lb * 1.04)); ctx.fill(); ctx.strokeStyle = rgb(K.c, lb * 0.4); ctx.stroke();
          ctx.beginPath();
          for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on || z.kind !== KINDS[k] || z.b !== b) continue; scalp(ctx, z.x, z.y, z.fa, z.dr); }
          ctx.fillStyle = rgb(K.c, lb * 0.58); ctx.fill();
        }
      }
      ctx.globalCompositeOperation = 'lighter';
      for (k = 0; k < KINDS.length; k++) {
        var KE = ZK[KINDS[k]], anyE = false;
        ctx.beginPath();
        for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on || z.kind !== KINDS[k]) continue; anyE = true; eyes(ctx, z, 2.2); }
        if (!anyE) continue;
        ctx.globalAlpha = 0.12 + 0.1 * night; ctx.fillStyle = rgb(KE.eye); ctx.fill();
        ctx.beginPath();
        for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on || z.kind !== KINDS[k]) continue; eyes(ctx, z, 1); }
        ctx.globalAlpha = 0.75 + 0.25 * night; ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.lineJoin = 'miter';
      // o clarão branco de quem levou tiro
      ctx.beginPath(); var anyHit = false;
      for (i = 0; i < MAXZ; i++) { z = ZS[i]; if (!z.on || z.hit < T) continue; anyHit = true; torso(ctx, z.x, z.y, z.fa, z.dr); head(ctx, z.x, z.y, z.fa, z.dr); }
      if (anyHit) { ctx.globalAlpha = 0.75; ctx.fillStyle = '#fff'; ctx.fill(); ctx.globalAlpha = 1; }
      if (kLive) drawDying();
      // a vida dos grandões e do chefão
      for (i = 0; i < MAXZ; i++) {
        z = ZS[i]; if (!z.on || (z.kind !== 'brute' && z.kind !== 'boss') || z.hp >= z.max) continue;
        var bw = Math.max(0.4, z.r * 1.6), by = z.y - z.r - 0.22;
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(z.x - bw / 2 - 0.03, by - 0.03, bw + 0.06, 0.15);
        ctx.fillStyle = '#e2564f'; ctx.fillRect(z.x - bw / 2, by, bw * clamp(z.hp / z.max, 0, 1), 0.09);
      }
    }
    // O jogador: gente vista de cima (a jaqueta dourada, o cabelo), a cabeça virada para a mira e o corpo como a arma pede
    // (hold): a pistola nas duas mãos, com os braços esticados em triângulo; as longas com a coronha no ombro direito, o
    // corpo de lado, a mão direita no cabo e a esquerda lá na frente; a minigun na cintura. Os braços dobram no cotovelo
    // (para fora) quando a mão fica perto do ombro. O coice puxa a arma e as mãos para trás.
    var G = GUNS[gunI], HD = G.hold, ca = Math.cos(aim), sa = Math.sin(aim), back = recoil * 1.2, bl = G.barrel[0], bwid = G.barrel[1];
    var g0 = PR * HD.g0 - back, gy = PR * HD.off, tw = HD.turn, ct = Math.cos(tw), st = Math.sin(tw), shx = -0.1 * PR, shy = 0.72 * PR;
    ctx.beginPath(); torso(ctx, 0.03, 0.045, aim + tw, PR); ctx.globalAlpha = 0.32; ctx.fillStyle = '#000'; ctx.fill(); ctx.globalAlpha = 1;
    ctx.lineWidth = Math.max(PX, 0.018);
    ctx.beginPath(); torso(ctx, 0, 0, aim + tw, PR); ctx.fillStyle = '#f0b24a'; ctx.fill(); ctx.strokeStyle = '#9a6a22'; ctx.stroke();
    ctx.beginPath(); lit(ctx, 0, 0, aim + tw, PR); ctx.fillStyle = '#f8c868'; ctx.fill();
    ctx.save(); ctx.rotate(aim + tw);
    ctx.lineCap = 'round'; ctx.lineWidth = PR * 0.13; ctx.strokeStyle = '#3c4630';
    ctx.beginPath(); ctx.moveTo(-PR * 0.3, PR * 0.36); ctx.lineTo(PR * 0.34, PR * 0.44); ctx.moveTo(-PR * 0.3, -PR * 0.36); ctx.lineTo(PR * 0.34, -PR * 0.44); ctx.stroke();
    ctx.lineWidth = Math.max(PX, 0.014);
    ctx.beginPath(); bag(ctx, -PR * 0.74, -PR * 0.44, PR * 0.5, PR * 0.88, PR * 0.14); ctx.fillStyle = '#5b6b47'; ctx.fill(); ctx.strokeStyle = '#323a27'; ctx.stroke();
    ctx.beginPath(); bag(ctx, -PR * 0.5, -PR * 0.36, PR * 0.22, PR * 0.72, PR * 0.08); ctx.fillStyle = '#6e8056'; ctx.fill();
    ctx.restore();
    ctx.beginPath(); collar(ctx, -sa * gy * 0.3, ca * gy * 0.3, aim, PR); ctx.fillStyle = '#b07a26'; ctx.fill();
    ctx.save(); ctx.rotate(aim);
    var rx = g0 + bl * HD.rh, ry = gy + bwid * (HD.rh === HD.lh ? 0.3 : 0.4), lx = g0 + bl * HD.lh, ly = gy - bwid * (HD.rh === HD.lh ? 0.3 : 0.4);
    ctx.beginPath();
    limb(ctx, shx * ct - shy * st, shx * st + shy * ct, rx, ry, 1);
    limb(ctx, shx * ct + shy * st, shx * st - shy * ct, lx, ly, -1);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = PR * 0.42; ctx.strokeStyle = '#8a5d1c'; ctx.stroke(); ctx.lineWidth = PR * 0.28; ctx.strokeStyle = '#e3a645'; ctx.stroke();
    ctx.lineJoin = 'miter';
    gun(ctx, gunI, g0, gy, bl, bwid);
    ctx.lineWidth = Math.max(PX, 0.012);
    ctx.beginPath(); ctx.arc(rx, ry, PR * 0.17, 0, TAU); ctx.moveTo(lx + PR * 0.17, ly); ctx.arc(lx, ly, PR * 0.17, 0, TAU);
    ctx.fillStyle = '#e9bd95'; ctx.fill(); ctx.strokeStyle = '#a8774f'; ctx.stroke();
    ctx.restore();
    ctx.lineWidth = Math.max(PX, 0.018);
    var hx0 = -sa * gy * 0.3, hy0 = ca * gy * 0.3;
    ctx.beginPath(); head(ctx, hx0, hy0, aim, PR); ctx.fillStyle = '#4c3626'; ctx.fill(); ctx.strokeStyle = '#2a1d14'; ctx.stroke();
    if (!playing) return;
    // a luz e o clarão do tiro, os rastros de luz dos tiros (somam luz)
    ctx.globalCompositeOperation = 'lighter';
    if (flash > 0.02 && flashR) {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = Math.min(1, flash) * 0.9;
      ctx.drawImage(flashC, W * dpr / 2 - flashR + camX, H * dpr / 2 - flashR + camY);
      ctx.globalAlpha = 1; world(ctx, camX, camY);
      var mz = muzzle(G) - back, tx = ca * mz - sa * gy, ty = sa * mz + ca * gy, fs = (0.08 + 0.08 * G.flash) * flashK;
      ctx.save(); ctx.translate(tx, ty); ctx.rotate(aim); ctx.globalAlpha = Math.min(1, flash * 1.2);
      ctx.fillStyle = '#ffd590'; ctx.beginPath(); ctx.ellipse(fs * 0.6, 0, fs * 1.1, fs * 0.42, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff4dc'; ctx.beginPath(); ctx.ellipse(fs * 0.3, 0, fs * 0.5, fs * 0.22, 0, 0, TAU); ctx.fill();
      ctx.restore(); ctx.globalAlpha = 1;
    }
    for (var pass = 0; pass < 2; pass++) {
      for (var gi = 0; gi < GUNS.length; gi++) {
        var any2 = false, L = GUNS[gi].len;
        ctx.beginPath();
        for (i = 0; i < MAXB; i++) {
          if (BL[i] <= 0 || BG[i] !== gi) continue;
          var v = Math.hypot(BVX[i], BVY[i]) || 1, len = Math.min(L, BT[i] * v + 0.2), ex = BX[i] - BVX[i] / v * len, ey = BY[i] - BVY[i] / v * len;
          ctx.moveTo(ex, ey); ctx.lineTo(BX[i], BY[i]); any2 = true;
        }
        if (!any2) continue;
        ctx.lineCap = 'round';
        if (pass === 0) { ctx.lineWidth = PX * (gi === 3 ? 4.2 : 3.6); ctx.strokeStyle = TRAIL[gi][0]; }
        else { ctx.lineWidth = PX * (gi === 1 ? 1.8 : 1.4); ctx.strokeStyle = TRAIL[gi][1]; }
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  var TRAIL = [['rgba(255,206,128,0.34)', 'rgba(255,248,226,0.95)'], ['rgba(255,170,84,0.4)', 'rgba(255,240,212,1)'], ['rgba(255,190,110,0.3)', 'rgba(255,236,204,0.92)'], ['rgba(255,132,64,0.32)', 'rgba(255,222,170,0.95)']];
  var PSTR = PCOL.map(function (c) { return rgb(c); });
  // as partículas, um caminho por cor: primeiro as que cobrem, depois as que somam luz, que viram risquinhos na direção em
  // que vão (o risco encurta sozinho quando a faísca freia)
  function drawParts() {
    if (!qLive) return;
    for (var pass = 0; pass < 2; pass++) {
      ctx.globalCompositeOperation = pass ? 'lighter' : 'source-over';
      for (var c = 0; c < PCOL.length; c++) {
        if (PADD[c] !== pass) continue;
        var any = false;
        ctx.beginPath();
        for (var i = 0; i < MAXP; i++) {
          if (QL[i] <= 0 || QC[i] !== c) continue;
          if (pass) {
            var v = Math.hypot(QVX[i], QVY[i]), L = Math.max(0.03, v * 0.032) / (v || 1);
            ctx.moveTo(QX[i] - QVX[i] * L, QY[i] - QVY[i] * L); ctx.lineTo(QX[i], QY[i]);
          } else {
            var s = QS[i] * (c >= 3 && c <= 6 ? 1 : clamp(QL[i] / QM[i] * 1.6, 0, 1));
            ctx.rect(QX[i] - s, QY[i] - s, s * 2, s * 2);
          }
          any = true;
        }
        if (!any) continue;
        if (pass) { ctx.lineCap = 'round'; ctx.lineWidth = PLW[c]; ctx.strokeStyle = PSTR[c]; ctx.stroke(); }
        else { ctx.fillStyle = PSTR[c]; ctx.fill(); }
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // quem acabou de morrer: o corpo incha e some (branco no começo, como o clarão do acerto) e um anel claro abre em volta
  function drawDying() {
    var k, age, e;
    for (k = 0; k < MAXK; k++) {
      if (KT[k] < 0) continue;
      age = (fxT - KT[k]) / KD[k]; if (age >= 1 || age < 0) continue;
      e = 1 - (1 - age) * (1 - age) * (1 - age);
      var rr = KR[k] * (reduced ? 1 : 1 + 0.42 * e);
      ctx.beginPath(); ctx.arc(KX[k], KY[k], rr, 0, TAU);
      ctx.globalAlpha = (1 - age) * (1 - age); ctx.fillStyle = rgb(KC[k], KB[k]); ctx.fill();
      if (age < 0.35) { ctx.globalAlpha = (1 - age / 0.35) * 0.9; ctx.fillStyle = '#fff'; ctx.fill(); }
    }
    if (!reduced) {
      ctx.globalCompositeOperation = 'lighter';
      for (k = 0; k < MAXK; k++) {
        if (KT[k] < 0) continue;
        age = (fxT - KT[k]) / KD[k]; if (age >= 1 || age < 0) continue;
        e = 1 - (1 - age) * (1 - age);
        ctx.beginPath(); ctx.arc(KX[k], KY[k], KR[k] * (1.05 + 1.7 * e), 0, TAU);
        ctx.globalAlpha = (1 - age) * 0.75; ctx.lineWidth = Math.max(PX * 1.2, KR[k] * 0.26 * (1 - age)); ctx.strokeStyle = rgb(KC[k], 1.45); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  }
  function drawFloats(sx, sy) {
    if (!floats.length) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var i = 0; i < floats.length; i++) {
      var f = floats[i], q = (T - f.t) / f.life, px = (W / 2 + f.x * S) * dpr + sx, py = (H / 2 + (f.y - q * (f.big ? 0.9 : 0.7)) * S) * dpr + sy;
      ctx.globalAlpha = q < 0.7 ? 1 : (1 - q) / 0.3;
      var pop = f.pop && !reduced && q < 0.22 ? 1 + 0.38 * Math.sin(q / 0.22 * Math.PI) : 1;      // o "+$" pula ao aparecer
      ctx.font = '700 ' + Math.round((f.big ? 17 : 12) * pop * dpr) + 'px Archivo, system-ui, sans-serif';
      ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(0,0,0,0.65)'; ctx.strokeText(f.text, px, py);
      ctx.fillStyle = f.gold ? '#f6c56b' : '#fff'; ctx.fillText(f.text, px, py);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- A pausa ----------
  // O botão de pausa (no HUD, embaixo da vida), a tecla P ou o Esc param o jogo inteiro: zumbis, tiros, recarga, waves e os
  // efeitos ficam congelados, e um aviso no meio oferece Continuar. Sair da cena (rolar a página, trocar de aba ou de
  // ferramenta) no meio da partida também pausa: ao voltar, o jogo espera o Continuar.
  var paused = false, pausedAt = 0;
  function live() { return state === 'play' || state === 'intro' || state === 'clear'; }
  function canPause() { return tool === 'script' && live(); }
  function pauseBanner() {
    showBanner(tr(['Paused', 'Pausado']), coarse ? tr(['Tap Resume to keep playing', 'Toque em Continuar para voltar ao jogo']) : tr(['Press P or click Resume to keep playing', 'Aperte P ou clique em Continuar para voltar ao jogo']),
      tr(['Resume', 'Continuar']), function () { setPause(false); }, 0, 'is-pause');
  }
  function setPause(on, quiet) {
    on = !!on;
    if (on === paused || (on && !live())) return;
    paused = on;
    firing = keyFire = false; keyTurn = 0;
    if (on) { pausedAt = now(); shake = kickX = kickY = 0; pauseBanner(); if (!quiet) say(tr(['Game paused', 'Jogo pausado'])); }
    else {
      var d = now() - pausedAt;
      floats.forEach(function (f) { f.t += d; });            // os textos que sobem continuam de onde pararam
      if (banner.classList.contains('is-pause')) hideBanner();
      say(tr(['Game resumed', 'Jogo continuando']));
    }
    updateHud(); wake();
  }

  // ---------- O HUD (Interface) ----------
  var PIECES = ['hp', 'money', 'wave', 'gun', 'up', 'pause'], PIECE_NAMES = [['Health', 'Vida'], ['Money', 'Dinheiro'], ['Wave', 'Wave'], ['Weapon', 'Arma'], ['Upgrade', 'Upgrade'], ['Pause', 'Pausa']];
  var last = {};
  function put(el, key, v) { if (last[key] !== v) { last[key] = v; el.textContent = v; } }
  function updateHud() {
    PIECES.forEach(function (p, i) { hud[p].classList.toggle('is-on', i < hudN); });
    var h = Math.max(0, Math.ceil(hp));
    put(hud.hpN, 'hp', String(h));
    if (last.hpw !== h) { last.hpw = h; hud.hpBar.style.width = h + '%'; hud.hp.classList.toggle('is-low', h <= 30); }
    put(hud.moneyN, 'm', '$' + money);
    put(hud.waveN, 'w', String(Math.max(1, wave)));
    put(hud.gunName, 'g', gunName(gunI));
    if (last.gi !== gunI) { last.gi = gunI; hud.gun.setAttribute('data-gun', String(gunI)); }
    put(hud.ammo, 'a', reloadT > 0 ? (pt() ? 'recarregando' : 'reloading') : mag + '/' + GUNS[gunI].mag);
    var rl = reloadT > 0 ? Math.round((1 - reloadT / GUNS[gunI].reload) * 100) : 100;
    if (last.rl !== rl) { last.rl = rl; hud.reload.style.width = rl + '%'; }
    var u = nextUp(), ready = money >= u.price;
    put(hud.upWhat, 'uw', u.name); put(hud.upPrice, 'up', '$' + u.price);
    if (last.ur !== ready) { last.ur = ready; hud.up.classList.toggle('is-ready', ready); }
    var lab = 'Upgrade: ' + u.name + ', $' + u.price;
    if (last.ul !== lab) { last.ul = lab; hud.up.setAttribute('aria-label', lab); }
    var pl = paused ? tr(['Resume the game (P)', 'Continuar o jogo (P)']) : tr(['Pause the game (P)', 'Pausar o jogo (P)']);
    if (last.pl !== pl) { last.pl = pl; hud.pause.setAttribute('aria-label', pl); hud.pause.title = pl; }
    if (last.pp !== paused) { last.pp = paused; hud.pause.classList.toggle('is-paused', paused); }
    var off = tool === 'script' && !live();
    if (last.po !== off) { last.po = off; hud.pause.disabled = off; }
  }
  function addPiece() {
    if (hudN >= PIECES.length) return;
    hudN++;
    updateHud(); updateNext();
    if (hudN === PIECES.length) celebrate(tr(['HUD ready!', 'HUD pronto!']));
    wake();
  }
  function ensureHud() { if (hudN < PIECES.length) { hudN = PIECES.length; updateHud(); updateNext(); } }

  // ---------- Avisos ----------
  var bannerTimer = 0, bannerCb = null;
  function showBanner(title, text, btn, cb, ms, cls) {
    clearTimeout(bannerTimer);
    bannerTitle.textContent = title; bannerText.textContent = text || '';
    bannerBtn.hidden = !btn; if (btn) bannerBtn.textContent = btn;
    bannerCb = cb || null;
    banner.className = 'studio__banner is-on ' + (cls || '');
    if (ms) bannerTimer = setTimeout(hideBanner, ms);
  }
  function hideBanner() { clearTimeout(bannerTimer); banner.classList.remove('is-on'); bannerCb = null; }
  bannerBtn.addEventListener('click', function () { var cb = bannerCb; hideBanner(); if (cb) cb(); wake(); canvas.focus({ preventScroll: true }); });
  function say(text) { said.textContent = ''; setTimeout(function () { said.textContent = text; }, 30); }

  // ---------- Programar: o script dos zumbis ----------
  // O script que a etapa digita: curto, mas no jeito de quem faz isso de verdade (modo estrito, tipos, módulos para as
  // waves e para a horda, que cuida do pool e do pathfinding, a iteração do Luau e o sinal de fim de wave). Antes era um
  // laço simples que clonava zumbis e mandava cada um andar uma vez só até o jogador (eles não perseguiam ninguém).
  // ['k', ...] é palavra-chave, ['n', ...] número, ['c', ...] comentário.
  var CODE = [
    [['c', '--!strict']],
    [['k', 'local'], ['', ' Waves = require(script.Waves)']],
    [['k', 'local'], ['', ' Horde = require(script.Horde)']],
    [],
    [['k', 'for'], ['', ' wave, cfg '], ['k', 'in'], ['', ' Waves'], ['k', ' do']],
    [['  '], ['k', 'for'], ['', ' _ = '], ['n', '1'], ['', ', cfg.count'], ['k', ' do']],
    [['    '], ['k', 'local'], ['', ' zombie: Model = Horde:spawn(cfg)']],
    [['    '], ['', 'Horde:chase(zombie, wave)']],
    [['    '], ['', 'task.wait(cfg.interval)']],
    [['  '], ['k', 'end']],
    [['  '], ['', 'Horde.cleared:Wait()']],
    [['k', 'end']]
  ];
  var CODE_LEN = CODE.reduce(function (n, l) { return n + l.reduce(function (m, tk) { return m + (tk[1] !== undefined ? tk[1] : tk[0]).length; }, 0) + 1; }, 0);
  var typed = 0, codeTimer = 0;
  function renderCode(upTo) {
    codeEl.textContent = '';
    var left = upTo, cur = 0;
    CODE.forEach(function (line, n) {
      var ln = document.createElement('span');
      ln.className = 'ln';
      line.forEach(function (tk) {
        if (left <= 0) return;
        var text = tk[1] !== undefined ? tk[1] : tk[0], cls = tk[1] !== undefined ? tk[0] : '', part2 = text.slice(0, left);
        left -= part2.length;
        if (cls) { var s = document.createElement('span'); s.className = cls; s.textContent = part2; ln.appendChild(s); } else ln.appendChild(document.createTextNode(part2));
      });
      if (left > 0) { left--; cur = n + 1; }
      ln.appendChild(document.createTextNode('\n'));
      codeEl.appendChild(ln);
    });
    var el = codeEl.children[Math.min(cur, CODE.length - 1)];
    if (el && codeEl.scrollHeight > codeEl.clientHeight + 2) codeEl.scrollTop = Math.max(0, el.offsetTop - codeEl.clientHeight / 2);
  }
  function startCode() {
    clearTimeout(codeTimer);
    state = 'code'; codeEl.classList.remove('is-folded');
    typed = reduced ? CODE_LEN : 0;
    (function type() {
      typed = Math.min(CODE_LEN, typed + 4);
      renderCode(typed);
      if (typed < CODE_LEN) codeTimer = setTimeout(type, 18);
      else codeTimer = setTimeout(function () { if (tool === 'script' && state === 'code') { newGame(); wake(); } }, 500);
    })();
  }
  function play() {                     // entrar na etapa do jogo: o script, se o jogo ainda não começou; senão, continua
    if (state === 'idle') startCode();
    else if (state === 'code' && typed >= CODE_LEN) { newGame(); }
  }

  // ---------- As ferramentas ----------
  var tool = 'build';
  function setTool(name, announce) {
    if (name === tool && !announce) return;
    if (tool === 'script' && name !== 'script' && live()) setPause(true, true);
    var was = tool;
    tool = name;
    box.setAttribute('data-tool', name);
    toolBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-tool') === name)); });
    if (announce) { infoBox.setAttribute('aria-live', 'polite'); setTimeout(function () { infoBox.setAttribute('aria-live', 'off'); }, 1200); }
    infos.forEach(function (a) { a.classList.toggle('is-on', a.getAttribute('data-tool') === name); });
    if (was === 'script' && name !== 'script') { firing = keyFire = false; keyTurn = 0; if (state === 'code') { clearTimeout(codeTimer); state = 'idle'; } }
    nightGoal = name === 'build' ? 0 : 1;
    if (name !== 'build') ensureCity();
    if (name === 'ui' || name === 'script') ensureLamps();
    if (name === 'script') { ensureHud(); play(); }
    if (nightGoal > 0 && !nightOk) relight();
    updateNext(); updateHud();
    wake();
  }
  toolBtns.forEach(function (b) { b.addEventListener('click', function () { setTool(b.getAttribute('data-tool'), true); }); });
  function updateNext() {
    var label, name, count, p, done = false, nxt = stepDone();
    if (nxt) {
      label = tr(['Next:', 'Próxima:']); name = tr(TOOL_NAMES[NEXT_TOOL[tool]]); count = ''; p = 1; done = true;
    } else if (tool === 'light') {
      label = tr(['Light:', 'Iluminar:']); name = tr(['Next lamp', 'Próximo poste']); count = lamps.length + '/' + MAXLAMPS; p = lamps.length / MAXLAMPS;
    } else if (tool === 'ui') {
      label = 'Interface:'; done = hudN >= PIECES.length; name = done ? tr(['HUD ready', 'HUD pronto']) : tr(PIECE_NAMES[hudN]); count = hudN + '/' + PIECES.length; p = hudN / PIECES.length;
    } else {
      label = tr(['Build:', 'Construir:']); done = built >= STEPS.length; name = done ? tr(['City ready', 'Cidade pronta']) : tr(STEPS[built]); count = built + '/' + STEPS.length; p = built / STEPS.length;
    }
    nextLabel.textContent = label; nextName.textContent = name; nextCount.textContent = count;
    nextBtn.style.setProperty('--p', p);
    nextBtn.classList.toggle('is-done', done);
    nextBtn.classList.toggle('is-next', nxt);
    nextBtn.classList.toggle('is-busy', tool === 'build' && building());
  }
  // Com a etapa da vez pronta (a cidade inteira de pé, os 4 postes, o HUD montado), o próximo clique vai para a etapa
  // seguinte: dá para fazer o jogo inteiro só clicando. O botão do canto mostra qual é.
  var NEXT_TOOL = { build: 'light', light: 'ui', ui: 'script' }, TOOL_NAMES = { light: ['Light', 'Iluminar'], ui: ['Interface', 'Interface'], script: ['Script', 'Programar'] };
  function stepDone() {
    if (tool === 'build') return built >= STEPS.length && !building();
    if (tool === 'light') return lamps.length >= MAXLAMPS;
    if (tool === 'ui') return hudN >= PIECES.length;
    return false;
  }
  function advance() { var n = NEXT_TOOL[tool]; if (n) setTool(n, true); }
  function act() {
    if (stepDone()) advance();
    else if (tool === 'build') buildNext();
    else if (tool === 'light') autoLamp();
    else if (tool === 'ui') addPiece();
  }
  nextBtn.addEventListener('click', act);
  resetBtn.addEventListener('click', function () {
    clearTimeout(codeTimer); clearTimeout(endTimer);
    built = 0; stepT = []; stepEnd = []; fin = []; lamps = []; hudN = 0; state = 'idle'; paused = false;
    for (var i = 0; i < MAXZ; i++) ZS[i].on = false;
    zAlive = 0; BL.fill(0); QL.fill(0); qLive = 0; DT.fill(0); KT.fill(-1); kLive = 0; floats = []; shake = kickX = kickY = stopT = 0;
    gunI = 0; dmgLvl = 0; mag = GUNS[0].mag; money = 0; hp = 100; wave = 0; kills = 0;
    hideBanner(); codeEl.classList.remove('is-folded'); codeEl.textContent = '';
    if (tool !== 'build') { ensureCity(); if (tool !== 'light') ensureLamps(); if (tool === 'script') { ensureHud(); play(); } }
    paintDay(); pathOk = false;
    updateNext(); updateHud(); wake();
  });
  hud.up.addEventListener('click', function () { buy(); canvas.focus({ preventScroll: true }); });
  hud.pause.addEventListener('click', function () { if (paused) setPause(false); else if (canPause()) setPause(true); if (!paused) canvas.focus({ preventScroll: true }); });

  // ---------- Mouse, toque e teclado ----------
  var press = null, kbAim = false;
  function local(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function local2world(p) { return [(p.x - W / 2) / S, (p.y - H / 2) / S]; }
  function aimTo(p) { var q = local2world(p); if (q[0] * q[0] + q[1] * q[1] > 0.04) aim = assist(Math.atan2(q[1], q[0])); }
  // no toque, a mira gruda de leve no zumbi mais perto da direção do dedo (o dedo cobre o alvo), se nada estiver na frente dele
  function inSight(x, y) { var d = Math.hypot(x, y), n = Math.ceil(d / 0.25); for (var k = 2; k < n; k++) if (solidAt(x * k / n, y * k / n)) return false; return true; }
  function assist(a) {
    if (!coarse || press === null) return a;
    var bestD = 0.2, out = a;
    for (var i = 0; i < MAXZ; i++) {
      var z = ZS[i]; if (!z.on) continue;
      var za = Math.atan2(z.y, z.x), d = Math.abs(Math.atan2(Math.sin(za - a), Math.cos(za - a)));
      if (d < bestD && inSight(z.x, z.y)) { bestD = d; out = za; }
    }
    return out;
  }
  function gameOn() { return tool === 'script' && !paused && live(); }
  canvas.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var p = local(e);
    press = { id: e.pointerId, x: p.x, y: p.y, moved: false, touch: e.pointerType !== 'mouse' };
    if (gameOn()) { firing = true; aimTo(p); try { canvas.setPointerCapture(e.pointerId); } catch (err) {} e.preventDefault(); wake(); }
  });
  canvas.addEventListener('pointermove', function (e) {
    var p = local(e);
    if (e.pointerType === 'mouse') { hover = p; kbAim = false; }
    if (tool === 'script' && (e.pointerType === 'mouse' || (press && press.id === e.pointerId))) aimTo(p);
    if (press && press.id === e.pointerId && Math.hypot(p.x - press.x, p.y - press.y) > 8) press.moved = true;
    wake();
  });
  function release(e) {
    if (!press || press.id !== e.pointerId) return;
    var pr = press; press = null;
    if (tool === 'script') { firing = false; return; }
    if (pr.moved) return;
    var p = local(e), q = local2world(p);
    if (tool === 'light') { if (!toggleLamp(q[0], q[1]) && stepDone()) advance(); }      // com os 4 postes, clicar num poste ainda tira
    else act();
    hideHint();
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', function (e) { if (press && press.id === e.pointerId) { press = null; firing = false; } });
  canvas.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { hover = null; previewSlot = null; wake(); } });
  canvas.addEventListener('contextmenu', function (e) { if (tool === 'script') e.preventDefault(); });
  canvas.addEventListener('keydown', function (e) {
    var k = e.key;
    if (tool === 'script') {
      if (k === 'p' || k === 'P' || (k === 'Escape' && paused)) { if (paused) setPause(false); else if (canPause()) setPause(true); e.preventDefault(); return; }
      if (k === 'Escape' && canPause()) { setPause(true); e.preventDefault(); return; }
      if (paused) return;
      if (k === 'ArrowLeft' || k === 'ArrowUp') { keyTurn = -1; kbAim = true; e.preventDefault(); wake(); return; }
      if (k === 'ArrowRight' || k === 'ArrowDown') { keyTurn = 1; kbAim = true; e.preventDefault(); wake(); return; }
      if (k === ' ' || k === 'Enter') { if (gameOn()) { keyFire = true; e.preventDefault(); wake(); } return; }
      if (k === 'u' || k === 'U') { buy(); e.preventDefault(); return; }
      return;
    }
    if (k === 'Enter' || k === ' ') { e.preventDefault(); act(); }
  });
  canvas.addEventListener('keyup', function (e) {
    var k = e.key;
    if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'ArrowRight' || k === 'ArrowDown') keyTurn = 0;
    if (k === ' ' || k === 'Enter') keyFire = false;
  });
  canvas.addEventListener('blur', function () { keyFire = false; keyTurn = 0; });
  window.addEventListener('blur', function () { firing = keyFire = false; keyTurn = 0; });

  // ---------- A dica do começo ----------
  var hintTimer = 0;
  function showHint() { if (!hint) return; hint.classList.remove('is-gone'); clearTimeout(hintTimer); hintTimer = setTimeout(hideHint, 6000); }
  function hideHint() { if (hint) hint.classList.add('is-gone'); }

  // ---------- O laço ----------
  var visible = false, raf = 0, lastT = 0, started = false, fps = 60;
  function wake() { if (visible && !raf) raf = requestAnimationFrame(frame); }
  var cost = 0;
  function frame(t) {
    raf = 0;
    var c0 = performance.now();
    var dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0.016);
    if (lastT) fps = fps * 0.95 + (1 / Math.max(0.001, (t - lastT) / 1000)) * 0.05;
    lastT = t; T = now();
    checkSteps();
    if (night !== nightGoal) {
      // a primeira noite ainda está no Worker: ela só começa a cair quando chegar (uns quadros depois)
      var hold = nightGoal > night && !showable() && (nightFor === dayVer || nightQueued);
      if (!hold) { night += (nightGoal - night) * (1 - Math.exp(-dt * 3.4)); if (Math.abs(nightGoal - night) < 0.003) night = nightGoal; }
      if (night > 0 && !nightOk) relight();
    }
    if (lampFade < 1) lampFade = clamp((T - lampFadeT) / 320, 0, 1);
    var run = tool === 'script' && !paused && live(), frozen = paused && tool === 'script';
    if (run) {
      var left = dt * timeScale;
      if (stopT > 0) { var held = Math.min(stopT, dt); stopT -= held; left = (dt - held) * timeScale; }   // o tranco de matar um grandão
      while (left > 1e-6) { var h = Math.min(left, 1 / 60); step(h); left -= h; if (state === 'over' || state === 'won') break; }
    }
    if (!frozen) stepFx(dt);
    render();
    if (run || tool === 'script') updateHud();
    cost = cost * 0.95 + (performance.now() - c0) * 0.05;
    var busy = run || night !== nightGoal || building() || (!frozen && (qLive > 0 || kLive > 0 || floats.length || shake > 0 || kickX || kickY)) || lampFade < 1 || (tool === 'light' && hover);
    if (busy) wake(); else lastT = 0;
  }
  function setVisible(v) {
    visible = v && !document.hidden;
    box.classList.toggle('is-away', !visible);          // fora da tela, a bolinha do texto para de piscar (site.css)
    if (!visible) { firing = keyFire = false; if (canPause()) setPause(true, true); }
    if (visible && !started) { started = true; showHint(); }
    if (visible) wake();
  }
  if (window.IntersectionObserver) new IntersectionObserver(function (es) { setVisible(es[es.length - 1].isIntersecting); }, { rootMargin: '60px 0px' }).observe(box);
  else setVisible(true);
  document.addEventListener('visibilitychange', function () { if (document.hidden) setVisible(false); else { var r = box.getBoundingClientRect(); if (r.top < window.innerHeight && r.bottom > 0) setVisible(true); } });
  if (window.HRPixels) HRPixels.watch(canvas, size); else window.addEventListener('resize', size);
  document.addEventListener('langchange', function () { updateNext(); last = {}; updateHud(); if (paused && banner.classList.contains('is-pause')) pauseBanner(); wake(); });
  // para os testes automáticos (só com ?studio-debug no endereço)
  if (/[?&]studio-debug\b/.test(location.search)) window.HRStudio = {
    state: function () { var b = 0; for (var i = 0; i < MAXB; i++) if (BL[i] > 0) b++; return { tool: tool, built: built, fin: fin.slice(), lamps: lamps.length, hud: hudN, night: night, state: state, wave: wave, hp: hp, money: money, gun: gunI, dmg: dmgLvl, mag: mag, zombies: zAlive, bullets: b, parts: qLive, kills: kills, price: nextUp().price, fps: Math.round(fps), cost: Math.round(cost * 100) / 100, path: pathOk, spawns: SPAWNS.length, S: S, best: best }; },
    zombies: function () { var out = []; for (var i = 0; i < MAXZ; i++) if (ZS[i].on) out.push({ x: ZS[i].x, y: ZS[i].y, r: ZS[i].r, kind: ZS[i].kind, hp: ZS[i].hp }); return out; },
    lamps: function () { return lamps.map(function (l) { return [l.x, l.y]; }); },
    toScreen: function (x, y) { return [W / 2 + x * S, H / 2 + y * S]; },
    aim: function (a) { aim = a; }, fire: function (on) { keyFire = !!on; wake(); },
    cheat: function (o) { if (o.money !== undefined) money = o.money; if (o.hp !== undefined) hp = o.hp; if (o.speed) timeScale = o.speed; updateHud(); wake(); },
    pause: function (on) { setPause(on); }, paused: function () { return paused; },
    preview: function (x, y) { var t = lampTarget(x, y, true); return t ? [t.p[0], t.p[1], t.remove !== undefined] : null; },
    buy: buy, solidAt: solidAt, raster: function () { raster(); return { GW: GW, GH: GH, spawns: SPAWNS.length, spawnb: SPAWNB.length }; },
    field: function (big) { if (!pathOk) raster(); var F = big ? F2 : F1; return { GW: GW, GH: GH, gx0: gx0, gy0: gy0, RES: RES, blk: Array.prototype.slice.call(F.blk), dist: Array.prototype.slice.call(F.dist).map(function (d) { return isFinite(d) ? d : -1; }) }; }
  };
  updateNext(); updateHud();
  box.setAttribute('data-tool', tool);
})();
