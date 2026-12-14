// ===== A perna mecânica interativa da proposta (o bloco "leg" de js/proposal-deck.js) =====
// Uma perna de mech digitígrada (o joelho para a frente e o tornozelo para trás, como a de um pássaro), vista de lado,
// andando sozinha sobre um chão que corre: a coxa, a canela e o metatarso seguem a pisada por cinemática inversa (dois
// ossos, do quadril ao tornozelo; o metatarso tem o ângulo da fase do passo), e os pistões ligam as peças e esticam ou
// encolhem conforme as juntas dobram. No quadril, engrenagens girando e luzes; a cada pisada, vapor e um tremor.
// Os botões: "Disparar míssil" (o míssil voa, acerta o joelho e a perna explode: clarão, onda de choque, faíscas, fogo
// e fumaça num canvas por cima, e as peças voam com uma física simples, quicam no chão e, depois de uns segundos, voltam
// para o lugar e a perna volta a andar), "Melhorar a perna" (níveis 1 a 3: placas de blindagem, um pistão a mais,
// linhas hidráulicas acesas e a passada mais rápida) e "Pausar". Tudo desenhado aqui (SVG e canvas), sem imagens.
// Só anima com o bloco na tela (IntersectionObserver) e com a aba aberta. Quem pediu menos movimento vê a perna parada
// (o botão "Andar" a põe para andar) e o míssil sem o tremor.
(function (root) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg', W = 600, H = 380, GROUND = 330, FOOT = 16;
  var L1 = 112, L2 = 118, L3 = 72, HIP = { x: 280, y: 80 }, STRIDE = 92, LIFT = 56, DUTY = 0.62, REACH = 30;
  var PERIOD = [1.7, 1.4, 1.15];               // segundos por passo em cada nível
  var R2D = 180 / Math.PI, D2R = Math.PI / 180;

  function svg(tag, attrs, parent) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function poly(p) { return p.map(function (q) { return q[0] + ',' + q[1]; }).join(' '); }
  function rot(x, y, a) { var c = Math.cos(a * D2R), s = Math.sin(a * D2R); return [x * c - y * s, x * s + y * c]; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function smooth(t) { return t * t * (3 - 2 * t); }

  // as peças, no desenho de cada uma (a origem é a junta de cima; o eixo x vai até a junta de baixo)
  var PARTS = {
    thigh: { hull: [[-16, -18], [24, -24], [98, -15], [116, -8], [116, 9], [98, 15], [22, 20], [-16, 15]], draw: function (g, hull) {
      svg('polygon', { 'class': 'lg-fill', points: poly(hull) }, g);
      svg('polygon', { 'class': 'lg-panel', points: poly([[28, -12], [92, -8], [94, 6], [30, 10]]) }, g);
      svg('path', { 'class': 'lg-stripe', d: 'M40 -10l-6 9M50 -9l-6 9M60 -8l-6 9' }, g);
      svg('polygon', { 'class': 'lg-plate lv2', points: poly([[22, -28], [88, -19], [90, -9], [24, -13]]) }, g);
      svg('path', { 'class': 'lg-glowwide lv3', d: 'M26 14L96 10' }, g); svg('path', { 'class': 'lg-glow lv3', d: 'M26 14L96 10' }, g);
      svg('circle', { 'class': 'lg-bolt', cx: 22, cy: 0, r: 2.2 }, g); svg('circle', { 'class': 'lg-bolt', cx: 100, cy: 0, r: 2.2 }, g);
    } },
    shin: { hull: [[-16, -16], [108, -10], [124, -5], [124, 6], [108, 10], [-16, 16]], draw: function (g) {
      svg('polygon', { 'class': 'lg-fill', points: poly([[6, -13], [108, -10], [124, -5], [124, 6], [108, 10], [6, 13]]) }, g);
      svg('polygon', { 'class': 'lg-panel', points: poly([[24, -7], [100, -6], [100, 5], [24, 6]]) }, g);
      svg('polygon', { 'class': 'lg-plate lv2', points: poly([[20, -17], [98, -13], [100, -6], [22, -8]]) }, g);
      svg('path', { 'class': 'lg-glowwide lv3', d: 'M26 10L100 8' }, g); svg('path', { 'class': 'lg-glow lv3', d: 'M26 10L100 8' }, g);
      svg('circle', { 'class': 'lg-joint', cx: 0, cy: 0, r: 16 }, g); svg('circle', { 'class': 'lg-hub', cx: 0, cy: 0, r: 7 }, g); svg('circle', { 'class': 'lg-bolt', cx: 0, cy: 0, r: 2.5 }, g);
    } },
    meta: { hull: [[-12, -12], [64, -7], [76, 0], [64, 7], [-12, 12]], draw: function (g) {
      svg('polygon', { 'class': 'lg-fill', points: poly([[6, -9], [64, -7], [76, 0], [64, 7], [6, 9]]) }, g);
      svg('path', { 'class': 'lg-line', d: 'M18 0H60' }, g);
      svg('circle', { 'class': 'lg-joint', cx: 0, cy: 0, r: 12 }, g); svg('circle', { 'class': 'lg-hub', cx: 0, cy: 0, r: 5 }, g);
    } },
    foot: { hull: [[-58, 12], [-40, 4], [-30, -10], [24, -10], [48, 0], [58, 16], [-44, 16]], draw: function (g) {
      svg('polygon', { 'class': 'lg-fill', points: poly([[-40, 4], [-58, 12], [-44, 16]]) }, g);
      svg('polygon', { 'class': 'lg-fill', points: poly([[-40, 4], [-30, -8], [24, -8], [48, 0], [58, 16], [-44, 16]]) }, g);
      svg('path', { 'class': 'lg-line', d: 'M-10 -6V14M14 -6V14' }, g);
      svg('path', { 'class': 'lg-stripe', d: 'M28 -4l6 8M36 -1l5 7' }, g);
      svg('circle', { 'class': 'lg-joint', cx: 0, cy: -2, r: 9 }, g);
    } },
    hip: { hull: [[-72, 4], [-62, -30], [-30, -52], [46, -50], [70, -24], [64, 22], [20, 36], [-50, 30]], draw: function (g, hull, self) {
      svg('path', { 'class': 'lg-cable', d: 'M-58 14C-46 46-12 48 -2 20' }, g);
      svg('polygon', { 'class': 'lg-fill', points: poly(hull) }, g);
      svg('polygon', { 'class': 'lg-panel', points: poly([[-42, -38], [32, -38], [46, -18], [-48, -16]]) }, g);
      svg('path', { 'class': 'lg-stripe', d: 'M-4 18l-6 10M6 16l-6 10M16 14l-6 10' }, g);
      self.gear1 = svg('g', { transform: 'translate(-30 -8)' }, g);
      svg('circle', { 'class': 'lg-gear', cx: 0, cy: 0, r: 19 }, self.gear1); svg('circle', { 'class': 'lg-hub', cx: 0, cy: 0, r: 10 }, self.gear1);
      svg('path', { 'class': 'lg-line', d: 'M-10 0H10M0 -10V10' }, self.gear1);
      self.gear2 = svg('g', { transform: 'translate(14 -30)' }, g);
      svg('circle', { 'class': 'lg-gear lg-gear--s', cx: 0, cy: 0, r: 12 }, self.gear2); svg('circle', { 'class': 'lg-hub', cx: 0, cy: 0, r: 5 }, self.gear2);
      svg('circle', { 'class': 'lg-light', cx: 50, cy: -22, r: 3.2 }, g); svg('circle', { 'class': 'lg-light lg-light--b', cx: 56, cy: -10, r: 3.2 }, g);
      svg('circle', { 'class': 'lg-glow-halo lv3', cx: -30, cy: -8, r: 10 }, g); svg('circle', { 'class': 'lg-glow-dot lv3', cx: -30, cy: -8, r: 5 }, g);
      svg('circle', { 'class': 'lg-joint', cx: 0, cy: 0, r: 18 }, g); svg('circle', { 'class': 'lg-hub', cx: 0, cy: 0, r: 8 }, g); svg('circle', { 'class': 'lg-bolt', cx: 0, cy: 0, r: 3 }, g);
    } }
  };
  // os pistões: de um ponto de uma peça a um ponto de outra (no desenho de cada uma); "cyl" é o tamanho do cilindro
  var PISTONS = [
    { id: 'p3', from: 'hip', a: [-40, 26], to: 'thigh', b: [54, 19], cyl: 40, lv: 2 },     // do quadril à coxa (por trás), a partir do nível 2
    { id: 'p2', from: 'shin', a: [88, 14], to: 'meta', b: [36, 10], cyl: 30, lv: 1 },      // o tornozelo (por trás)
    { id: 'p1', from: 'thigh', a: [66, -21], to: 'shin', b: [34, -15], cyl: 34, lv: 1 }     // o joelho (pela frente)
  ];
  var ORDER = ['hip', 'p3', 'thigh', 'p2', 'shin', 'meta', 'foot', 'p1'];     // de trás para a frente

  var SPR = null;
  function sprite(size, stops) {
    var c = document.createElement('canvas'); c.width = c.height = size;
    var g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(function (st) { gr.addColorStop(st[0], st[1]); }); g.fillStyle = gr; g.fillRect(0, 0, size, size);
    return c;
  }
  function cloud(size, rgb, a) {                       // uma nuvem macia: algumas bolhas sobrepostas, sem borda
    var c = document.createElement('canvas'); c.width = c.height = size; var g = c.getContext('2d');
    for (var i = 0; i < 8; i++) {
      var r = size * rnd(0.17, 0.3), x = size / 2 + rnd(-0.15, 0.15) * size, y = size / 2 + rnd(-0.15, 0.15) * size, gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); gr.addColorStop(0.6, 'rgba(' + rgb + ',' + (a * 0.45) + ')'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    }
    return c;
  }
  function sprites() {
    if (SPR) return SPR;
    SPR = {
      core: sprite(128, [[0, 'rgba(255,255,236,1)'], [0.22, 'rgba(255,226,140,0.95)'], [0.5, 'rgba(255,140,50,0.55)'], [1, 'rgba(255,70,20,0)']]),
      fire: sprite(128, [[0, 'rgba(255,196,96,0.9)'], [0.4, 'rgba(242,98,34,0.55)'], [0.75, 'rgba(170,40,14,0.18)'], [1, 'rgba(120,20,8,0)']]),
      glow: sprite(64, [[0, 'rgba(255,236,190,1)'], [0.35, 'rgba(255,176,90,0.5)'], [1, 'rgba(255,120,40,0)']]),
      scorch: sprite(96, [[0, 'rgba(8,6,5,0.95)'], [0.55, 'rgba(20,14,10,0.55)'], [1, 'rgba(20,14,10,0)']]),
      smoke: cloud(128, '30,30,34', 0.72), smokeL: cloud(128, '74,72,78', 0.6), steam: cloud(96, '226,230,235', 0.55), dust: cloud(96, '146,132,114', 0.5)
    };
    return SPR;
  }

  function mount(host, opts) {
    opts = opts || {};
    var T = opts.text || {}, reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var stage = document.createElement('div'); stage.className = 'lg is-lv1';
    // no celular o quadro é mais alto que o desenho: ele enche a altura e corta as laterais (vazias), e o canvas segue a mesma conta
    var art = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'xMidYMid slice', 'class': 'lg__svg', 'aria-hidden': 'true', focusable: 'false' });
    var world = svg('g', {}, art);
    // o chão: a linha, os trilhos que correm e a sombra do pé
    var floor = svg('g', { 'class': 'lg-floor' }, world);
    svg('rect', { x: 0, y: GROUND, width: W, height: H - GROUND, 'class': 'lg-ground' }, floor);
    svg('line', { x1: 0, y1: GROUND, x2: W, y2: GROUND, 'class': 'lg-groundline' }, floor);
    var ticks = svg('g', {}, floor);
    for (var x = -40; x <= W + 40; x += 40) svg('path', { d: 'M' + x + ' ' + (GROUND + 6) + 'l-14 18', 'class': 'lg-tick' }, ticks);
    var shadow = svg('ellipse', { cx: HIP.x, cy: GROUND + 3, rx: 64, ry: 5, 'class': 'lg-shadow' }, floor);
    var nodes = {}, bodies = {};
    ORDER.forEach(function (id) {
      var g = svg('g', { 'class': 'lg-part' }, world);
      var p = PISTONS.filter(function (q) { return q.id === id; })[0];
      if (p) {                                          // o pistão: o cilindro (preso numa ponta) e a haste (presa na outra)
        g.setAttribute('class', 'lg-part' + (p.lv > 1 ? ' lv' + p.lv : ''));
        var cg = svg('g', {}, g), rg = svg('g', {}, g);
        svg('rect', { x: 0, y: -5, width: p.cyl, height: 10, rx: 3, 'class': 'lg-cyl' }, cg);
        svg('rect', { x: p.cyl - 5, y: -6.5, width: 6, height: 13, rx: 2, 'class': 'lg-collar' }, cg);
        svg('circle', { cx: 0, cy: 0, r: 5, 'class': 'lg-joint' }, cg);
        var rod = svg('rect', { x: 0, y: -2.2, width: 20, height: 4.4, rx: 2, 'class': 'lg-rod' }, rg);
        svg('circle', { cx: 0, cy: 0, r: 4, 'class': 'lg-joint' }, rg);
        nodes[id] = { g: g, piston: p, cg: cg, rg: rg, rod: rod };
      } else {
        var self = {}; PARTS[id].draw(g, PARTS[id].hull, self);
        nodes[id] = { g: g, gear1: self.gear1, gear2: self.gear2 };
      }
    });
    var canvas = document.createElement('canvas'); canvas.className = 'lg__fx'; canvas.setAttribute('aria-hidden', 'true');
    var ctx = canvas.getContext('2d');
    var view = document.createElement('div'); view.className = 'lg__view'; view.appendChild(art); view.appendChild(canvas);
    var badge = document.createElement('span'); badge.className = 'lg__badge'; view.appendChild(badge);
    stage.appendChild(view);
    // os botões
    var bar = document.createElement('div'); bar.className = 'lg__bar';
    function button(cls, label) { var b = document.createElement('button'); b.type = 'button'; b.className = 'lg__btn ' + cls; b.textContent = label; bar.appendChild(b); return b; }
    var fireBtn = button('lg__fire', T.fire || 'Fire missile'), upBtn = button('lg__up', T.upgrade || 'Upgrade the leg'), walkBtn = button('lg__walk', reduce ? (T.play || 'Walk') : (T.pause || 'Pause'));
    var count = document.createElement('span'); count.className = 'lg__count'; bar.appendChild(count);
    var live = document.createElement('p'); live.className = 'visually-hidden'; live.setAttribute('aria-live', 'polite'); bar.appendChild(live);
    stage.appendChild(bar);
    host.appendChild(stage);

    var level = 1, phase = 0.15, walking = !reduce, mode = 'walk', timer = 0, shots = 0, shake = 0, groundX = 0, pose = null;
    var missile = null, fx = [], last = 0, raf = 0, visible = false, levels = T.levels || ['Level 1', 'Level 2', 'Level 3'];
    function setLevelText() { badge.textContent = levels[level - 1] || ''; upBtn.textContent = level < 3 ? (T.upgrade || 'Upgrade the leg') : (T.reset || 'Back to level 1'); }
    function setCount() { count.textContent = (T.count || 'Missiles fired') + ': ' + shots; }
    setLevelText(); setCount();

    // a pose da perna numa fase do passo (as juntas e o ângulo de cada peça)
    function solve(t) {
      var stance = t < DUTY, s = stance ? t / DUTY : (t - DUTY) / (1 - DUTY);
      var hy = HIP.y + 3 * Math.sin(t * Math.PI * 4);
      var fx_, fy, fa, ma;
      if (stance) { fx_ = HIP.x + REACH + STRIDE * (1 - 2 * s); fy = GROUND - FOOT; fa = 0; ma = -112 + 8 * (s - 0.5); }
      else { var e = smooth(s); fx_ = HIP.x + REACH + STRIDE * (-1 + 2 * e); fy = GROUND - FOOT - LIFT * Math.sin(Math.PI * s); fa = 24 * Math.sin(Math.PI * s) * (1 - s) - 10 * Math.sin(Math.PI * s) * s; ma = -112 + 28 * Math.sin(Math.PI * s); }
      var P = [fx_, fy], A = [P[0] + L3 * Math.cos(ma * D2R), P[1] + L3 * Math.sin(ma * D2R)], Hp = [HIP.x, hy];
      var dx = A[0] - Hp[0], dy = A[1] - Hp[1], d = Math.max(Math.abs(L1 - L2) + 2, Math.min(L1 + L2 - 2, Math.hypot(dx, dy)));
      var a = Math.atan2(dy, dx), al = Math.acos((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)), ka = a - al;       // o joelho para a frente
      var K = [Hp[0] + L1 * Math.cos(ka), Hp[1] + L1 * Math.sin(ka)];
      return {
        hip: { x: Hp[0], y: Hp[1], a: 0 }, thigh: { x: Hp[0], y: Hp[1], a: ka * R2D }, shin: { x: K[0], y: K[1], a: Math.atan2(A[1] - K[1], A[0] - K[0]) * R2D },
        meta: { x: A[0], y: A[1], a: Math.atan2(P[1] - A[1], P[0] - A[0]) * R2D }, foot: { x: P[0], y: P[1], a: fa }, stance: stance, s: s
      };
    }
    function at(pp, local) { var r = rot(local[0], local[1], pp.a); return [pp.x + r[0], pp.y + r[1]]; }
    function place(g, x, y, a) { g.setAttribute('transform', 'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ') rotate(' + a.toFixed(2) + ')'); }
    function pistonPose(p, ps) {                      // o cilindro aponta para a outra ponta; a haste sai dela até o cilindro
      var a = at(ps[p.from], p.a), b = at(ps[p.to], p.b), ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * R2D, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return { a: a, b: b, ang: ang, rod: Math.max(6, len - p.cyl + 8) };
    }
    function drawPose(ps) {
      ['hip', 'thigh', 'shin', 'meta', 'foot'].forEach(function (id) { place(nodes[id].g, ps[id].x, ps[id].y, ps[id].a); });
      PISTONS.forEach(function (p) {
        var n = nodes[p.id], q = pistonPose(p, ps);
        n.g.removeAttribute('transform'); place(n.cg, q.a[0], q.a[1], q.ang); place(n.rg, q.b[0], q.b[1], q.ang + 180); n.rod.setAttribute('width', q.rod.toFixed(2));
      });
      var gr = phase * 720;
      nodes.hip.gear1.setAttribute('transform', 'translate(-30 -8) rotate(' + gr.toFixed(1) + ')');
      nodes.hip.gear2.setAttribute('transform', 'translate(14 -30) rotate(' + (-gr * 1.6).toFixed(1) + ')');
      shadow.setAttribute('cx', ps.foot.x.toFixed(1)); shadow.setAttribute('rx', (64 - (GROUND - FOOT - ps.foot.y) * 0.5).toFixed(1));
    }

    // ---- os efeitos (um canvas por cima do desenho, nas mesmas medidas) ----
    // Cada tipo de partícula é uma imagem pequena desenhada uma vez só (sprites) e depois só carimbada, com transparência:
    // nada de degradê novo a cada partícula e a cada quadro. O fogo, as faíscas, o clarão e as brasas somam luz ("lighter"),
    // e acendem o que está atrás, como uma explosão de verdade; a fumaça, a poeira e o vapor são nuvens macias por baixo.
    // O canvas vai em 1x (como o pó dos títulos do site, em js/ash.js: as partículas são macias e não ganham nada com mais
    // pixels; numa tela retina, são 4 vezes menos pixels para pintar a cada quadro) e não trabalha quando não há efeito.
    // A conta da explosão foi medida com o processador 4 vezes mais lento: poucas nuvens grandes, e não muitas.
    var spr = sprites(), dirty = false, MAXFX = 260;
    function size() {
      var r = view.getBoundingClientRect(); if (!r.width) return;
      var dpr = 1;
      var k = Math.max(r.width / W, r.height / H);
      canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr));
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (r.width - W * k) / 2, dpr * (r.height - H * k) / 2);
      ctx.lineCap = 'round'; dirty = true;
    }
    function clear() { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.restore(); }
    function spawn(kind, x, y, n, o) {
      for (var i = 0; i < n && fx.length < MAXFX; i++) {
        var ang = o.dir !== undefined ? o.dir + rnd(-o.spread, o.spread) : rnd(0, Math.PI * 2), sp = rnd(o.min, o.max), j = o.jit || 0;
        fx.push({ k: kind, x: x + rnd(-j, j), y: y + rnd(-j, j), vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp + (o.up || 0), life: o.delay ? -rnd(0, o.delay) : 0,
          max: rnd(o.life[0], o.life[1]), r: rnd(o.r[0], o.r[1]), g: o.g || 0, drag: o.drag || 0, grow: o.grow || 0, seed: Math.random() * 10, alt: Math.random() < 0.5 });
      }
    }
    // a pisada: vapor saindo do pé e um pouco de poeira para trás
    function puff(x, y) {
      spawn('steam', x, y, 5, { dir: -Math.PI / 2, spread: 1.2, min: 20, max: 70, life: [0.7, 1.2], r: [10, 18], jit: 6, drag: 1.5, grow: 1.4 });
      spawn('dust', x + 10, GROUND - 4, 4, { dir: Math.PI, spread: 0.35, min: 30, max: 90, life: [0.5, 0.9], r: [8, 14], drag: 2.5, grow: 1.2 });
    }
    // a explosão: o clarão (e a cena toda esquenta um instante), a onda de choque, duas ondas de bolas de fogo (a segunda
    // um pouco depois), a fumaça subindo, as faíscas (que quicam no chão), as brasas flutuando, os pedacinhos de metal, a
    // poeira levantada do chão para os dois lados e a marca de queimado
    function blast(x, y) {
      fx.push({ k: 'flash', x: x, y: y, life: 0, max: 0.22, r: 170 });
      fx.push({ k: 'tint', x: 0, y: 0, life: 0, max: 0.22, r: 0 });
      fx.push({ k: 'ring', x: x, y: y, life: 0, max: 0.5, r: 190 });
      spawn('fire', x, y, 12, { min: 30, max: 180, life: [0.6, 1.05], r: [24, 42], up: -36, jit: 8, drag: 3.2, grow: 0.95 });
      spawn('fire', x, y, 8, { min: 60, max: 210, life: [0.45, 0.8], r: [14, 28], up: -70, jit: 14, drag: 3, grow: 0.85, delay: 0.14 });
      spawn('smoke', x, y, 12, { min: 20, max: 90, life: [2.0, 3.0], r: [24, 40], up: -58, jit: 16, drag: 1.4, grow: 1.3, delay: 0.1 });
      spawn('spark', x, y, 54, { min: 220, max: 680, life: [0.35, 0.9], r: [1.2, 2.4], g: 820, drag: 0.6 });
      spawn('ember', x, y, 22, { min: 40, max: 220, life: [1.2, 2.4], r: [4, 8], up: -80, g: -40, drag: 1.4 });
      spawn('bit', x, y, 14, { min: 160, max: 420, life: [1.4, 2.4], r: [2.5, 4.5], g: 1000 });
      spawn('dust', x - 30, GROUND - 6, 5, { dir: Math.PI, spread: 0.25, min: 80, max: 220, life: [0.8, 1.3], r: [10, 18], drag: 2.2, grow: 1.4, delay: 0.1 });
      spawn('dust', x + 30, GROUND - 6, 5, { dir: 0, spread: 0.25, min: 80, max: 220, life: [0.8, 1.3], r: [10, 18], drag: 2.2, grow: 1.4, delay: 0.1 });
      fx.push({ k: 'scorch', x: x, y: GROUND, life: 0, max: 4.6, r: 92 });
    }
    function drawFx(dt) {
      if (!fx.length && !missile) { if (dirty) { clear(); dirty = false; } return; }
      clear(); dirty = true;
      var i, p;
      for (i = fx.length - 1; i >= 0; i--) {                 // anda com cada partícula (e tira as que acabaram, trocando pela última)
        p = fx[i]; p.life += dt;
        if (p.life >= p.max) { fx[i] = fx[fx.length - 1]; fx.pop(); continue; }
        if (p.life < 0 || p.vx === undefined) continue;
        if (p.drag) { var dk = Math.max(0, 1 - p.drag * dt); p.vx *= dk; p.vy *= dk; }
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if ((p.k === 'bit' || p.k === 'spark') && p.y > GROUND - 1) { p.y = GROUND - 1; p.vy *= -0.38; p.vx *= 0.6; }
      }
      ctx.save(); if (shake > 0) ctx.translate(rnd(-shake, shake), rnd(-shake, shake));
      ctx.globalCompositeOperation = 'source-over';
      for (i = 0; i < fx.length; i++) { p = fx[i]; if (p.life >= 0) drawBase(p, p.life / p.max); }
      if (missile) drawMissile(false);
      ctx.globalCompositeOperation = 'lighter';
      for (i = 0; i < fx.length; i++) { p = fx[i]; if (p.life >= 0) drawLight(p, p.life / p.max); }
      if (missile) drawMissile(true);
      ctx.restore(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    function stamp(img, x, y, s, a) { if (a <= 0.004 || s <= 0.5) return; ctx.globalAlpha = a > 1 ? 1 : a; ctx.drawImage(img, x - s, y - s, s * 2, s * 2); }
    function fade(t, inn) { return Math.min(1, t * inn) * (1 - t); }
    function drawBase(p, t) {
      if (p.k === 'smoke') stamp(p.alt ? spr.smoke : spr.smokeL, p.x, p.y, p.r * (1 + p.grow * t), fade(t, 7) * 1.15);
      else if (p.k === 'steam') stamp(spr.steam, p.x, p.y, p.r * (1 + p.grow * t), 0.6 * fade(t, 6));
      else if (p.k === 'dust') stamp(spr.dust, p.x, p.y, p.r * (1 + p.grow * t), 0.55 * fade(t, 6));
      else if (p.k === 'scorch') { ctx.globalAlpha = 0.7 * Math.min(1, p.life * 4) * (t > 0.75 ? (1 - t) / 0.25 : 1); ctx.drawImage(spr.scorch, p.x - p.r, p.y - p.r * 0.2, p.r * 2, p.r * 0.4); }
      else if (p.k === 'bit') { ctx.globalAlpha = 1 - t * t; ctx.fillStyle = p.alt ? '#8f949c' : '#5d6168'; ctx.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r * 0.7); }
    }
    function drawLight(p, t) {
      if (p.k === 'fire') stamp(t < 0.32 ? spr.core : spr.fire, p.x, p.y, p.r * (0.55 + p.grow * Math.sqrt(t)), Math.pow(1 - t, 1.6));
      else if (p.k === 'flash') { stamp(spr.glow, p.x, p.y, p.r * (0.5 + 0.7 * t), Math.pow(1 - t, 2)); stamp(spr.core, p.x, p.y, 70 * (1 - t), 1 - t); }
      else if (p.k === 'tint') { ctx.globalAlpha = 0.2 * Math.pow(1 - t, 2); ctx.fillStyle = '#ff9a50'; ctx.fillRect(-60, -60, W + 120, H + 120); }
      else if (p.k === 'ring') {
        var rr = p.r * (1 - Math.pow(1 - t, 3)); ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, 6.2832);
        ctx.globalAlpha = 0.3 * (1 - t); ctx.strokeStyle = '#ffb070'; ctx.lineWidth = 16 * (1 - t) + 2; ctx.stroke();
        ctx.globalAlpha = 0.75 * (1 - t); ctx.strokeStyle = '#fff1d6'; ctx.lineWidth = 1.6; ctx.stroke();
      }
      else if (p.k === 'spark') { ctx.globalAlpha = 1 - t; ctx.strokeStyle = t < 0.25 ? '#fff6d8' : t < 0.6 ? '#ffc861' : '#ff7a3a'; ctx.lineWidth = p.r; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.028, p.y - p.vy * 0.028); ctx.stroke(); }
      else if (p.k === 'ember') stamp(spr.glow, p.x + Math.sin(p.life * 3 + p.seed) * 6, p.y, p.r, (0.65 + 0.35 * Math.sin(p.life * 22 + p.seed * 6)) * (1 - t));
      else if (p.k === 'weld') stamp(spr.glow, p.x, p.y, p.r * 2.4 * (1 - t), 1 - t);
      else if (p.k === 'mglow') stamp(spr.glow, p.x, p.y, p.r * (1 - t), 0.8 * (1 - t));
    }
    // o míssil: vai numa curva até o joelho, apontando para onde vai; o corpo por baixo, a chama somando luz por cima,
    // e um rastro de fumaça e brilho
    function trackMissile() {
      var m = missile, t = Math.min(1, m.t / m.dur), e = t * t * (2 - t), u = 1 - e;
      m.x = u * u * m.x0 + 2 * u * e * m.cx + e * e * m.x1; m.y = u * u * m.y0 + 2 * u * e * m.cy + e * e * m.y1;
      m.a = Math.atan2(2 * u * (m.cy - m.y0) + 2 * e * (m.y1 - m.cy), 2 * u * (m.cx - m.x0) + 2 * e * (m.x1 - m.cx));
      var tx = m.x - Math.cos(m.a) * 22, ty = m.y - Math.sin(m.a) * 22, px = m.tx === undefined ? tx : m.tx, py = m.ty === undefined ? ty : m.ty;
      for (var q = 0.5; q <= 1; q += 0.5) {             // dois fiapos por quadro, entre a posição de antes e a de agora: o rastro sai contínuo
        spawn('smoke', px + (tx - px) * q, py + (ty - py) * q, 1, { min: 4, max: 20, life: [0.5, 0.8], r: [5, 8], up: -10, drag: 2, grow: 1.8 });
      }
      spawn('mglow', tx, ty, 1, { min: 0, max: 10, life: [0.12, 0.22], r: [10, 16] });
      m.tx = tx; m.ty = ty;
    }
    function drawMissile(light) {
      var m = missile; if (m.x === undefined) return;
      ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.a);
      if (light) { stamp(spr.glow, -24, 0, 24 + rnd(0, 6), 0.95); stamp(spr.core, -21, 0, 9 + rnd(0, 2), 1); }
      else {
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#5c6068'; ctx.beginPath(); ctx.moveTo(-17, -3.5); ctx.lineTo(-10, -3.5); ctx.lineTo(-17, -9); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-17, 3.5); ctx.lineTo(-10, 3.5); ctx.lineTo(-17, 9); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#d3d7dd'; ctx.fillRect(-17, -3.6, 26, 7.2);
        ctx.fillStyle = '#3a3e44'; ctx.fillRect(-4, -3.6, 3, 7.2);
        ctx.fillStyle = '#ff5a4f'; ctx.beginPath(); ctx.moveTo(9, -3.6); ctx.quadraticCurveTo(17, -1.5, 18, 0); ctx.quadraticCurveTo(17, 1.5, 9, 3.6); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    // ---- disparar, explodir, reconstruir ----
    function fire() {
      if (mode !== 'walk') return;
      shots++; setCount(); mode = 'missile'; fireBtn.disabled = true; upBtn.disabled = true;
      var ps = solve(phase), K = [ps.shin.x, ps.shin.y];
      missile = { t: 0, dur: 0.72, x0: -40, y0: 150, cx: 160, cy: 40, x1: K[0], y1: K[1] };
      live.textContent = T.fired || 'Missile fired.';
      ensure();
    }
    function explode() {
      var E = [missile.x, missile.y]; missile = null; mode = 'debris'; timer = 0;
      blast(E[0], E[1]); if (!reduce) shake = 10;
      pose = solve(phase);
      ['hip', 'thigh', 'shin', 'meta', 'foot'].forEach(function (id) {
        var p = pose[id], c = at(p, center(PARTS[id].hull)), dx = c[0] - E[0], dy = c[1] - E[1], d = Math.hypot(dx, dy) || 1, sp = id === 'hip' ? rnd(120, 220) : rnd(260, 520);
        bodies[id] = { x: p.x, y: p.y, a: p.a, vx: dx / d * sp, vy: dy / d * sp - rnd(200, 320), va: rnd(-560, 560), hull: PARTS[id].hull };
      });
      PISTONS.forEach(function (p) {
        var q = pistonPose(p, pose), sp = rnd(300, 560);
        [['c', q.a, q.ang, [[0, -6], [p.cyl, -6], [p.cyl, 6], [0, 6]]], ['r', q.b, q.ang + 180, [[0, -3], [q.rod, -3], [q.rod, 3], [0, 3]]]].forEach(function (k) {
          var dx = k[1][0] - E[0], dy = k[1][1] - E[1], d = Math.hypot(dx, dy) || 1;
          bodies[p.id + k[0]] = { x: k[1][0], y: k[1][1], a: k[2], vx: dx / d * sp, vy: dy / d * sp - rnd(220, 340), va: rnd(-720, 720), hull: k[3] };
        });
      });
      stage.classList.add('is-broken', 'is-hot'); setTimeout(function () { stage.classList.remove('is-hot'); }, 90);
      live.textContent = T.destroyed || 'Boom! The leg was destroyed. Rebuilding…';
    }
    function center(h) { var x = 0, y = 0; h.forEach(function (q) { x += q[0]; y += q[1]; }); return [x / h.length, y / h.length]; }
    function physics(dt) {
      Object.keys(bodies).forEach(function (k) {
        var b = bodies[k];
        if (timer < 1.1 && b.hull.length > 4 && (b.trail = (b.trail || 0) + dt) > 0.07) {        // um fiapo de fumaça a cada 70 ms
          b.trail = 0;
          spawn('smoke', b.x, b.y, 1, { min: 0, max: 20, life: [0.6, 1.0], r: [6, 10], up: -24, drag: 2, grow: 1.8 });
          if (Math.random() < 0.12) spawn('ember', b.x, b.y, 1, { min: 10, max: 60, life: [0.6, 1.2], r: [3, 6], up: -40, g: -30, drag: 1.2 });
        }
        b.vy += 1150 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
        var low = -1e9; b.hull.forEach(function (q) { var r = rot(q[0], q[1], b.a); low = Math.max(low, b.y + r[1]); });
        if (low > GROUND) { b.y -= low - GROUND; if (b.vy > 0) { b.vy = Math.abs(b.vy) < 60 ? 0 : -b.vy * 0.32; b.vx *= 0.7; b.va *= 0.5; } b.vx *= 1 - Math.min(1, 2.5 * dt); b.va *= 1 - Math.min(1, 3 * dt); }
        if (b.x < 10 || b.x > W - 10) { b.x = Math.max(10, Math.min(W - 10, b.x)); b.vx *= -0.5; }
      });
    }
    function drawBodies(from, k) {        // k: 0 = onde as peças estão; até 1 = de volta à pose (a reconstrução)
      function mix(b, target) { var da = ((target.a - b.a) % 360 + 540) % 360 - 180; return { x: b.x + (target.x - b.x) * k, y: b.y + (target.y - b.y) * k, a: b.a + da * k }; }
      ['hip', 'thigh', 'shin', 'meta', 'foot'].forEach(function (id) { var q = mix(bodies[id], from[id]); place(nodes[id].g, q.x, q.y, q.a); });
      PISTONS.forEach(function (p) {
        var n = nodes[p.id], q = pistonPose(p, from), c = mix(bodies[p.id + 'c'], { x: q.a[0], y: q.a[1], a: q.ang }), r = mix(bodies[p.id + 'r'], { x: q.b[0], y: q.b[1], a: q.ang + 180 });
        place(n.cg, c.x, c.y, c.a); place(n.rg, r.x, r.y, r.a);
      });
    }

    // ---- o laço ----
    function frame(now) {
      raf = 0;
      var dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
      if (shake > 0) shake = Math.max(0, shake - 30 * dt);
      world.setAttribute('transform', shake > 0 ? 'translate(' + rnd(-shake, shake).toFixed(1) + ' ' + rnd(-shake, shake).toFixed(1) + ')' : '');
      if (mode === 'walk' || mode === 'missile') {
        if (walking) {
          var before = phase; phase = (phase + dt / PERIOD[level - 1]) % 1;
          groundX = (groundX + dt * (2 * STRIDE / DUTY) / PERIOD[level - 1]) % 40;
          ticks.setAttribute('transform', 'translate(' + (-groundX).toFixed(2) + ' 0)');
          if (before > phase) { var ps0 = solve(0); puff(ps0.foot.x - 40, GROUND - 8); if (!reduce) shake = Math.max(shake, 1.6 + level * 0.4); }
        }
        drawPose(solve(phase));
        if (missile) { missile.t += dt; trackMissile(); if (missile.t >= missile.dur) explode(); }
      } else if (mode === 'debris') {
        timer += dt; physics(dt); drawBodies(pose, 0);
        if (timer > 2.6) { mode = 'rebuild'; timer = 0; }
      } else if (mode === 'rebuild') {
        timer += dt; var k = ease(Math.min(1, timer / 1.1));
        drawBodies(pose, k);
        if (Math.random() < 0.6) { var ids = ['thigh', 'shin', 'meta', 'foot'], id = ids[Math.floor(Math.random() * 4)], bq = bodies[id], tp = pose[id]; spawn('weld', bq.x + (tp.x - bq.x) * k, bq.y + (tp.y - bq.y) * k, 3, { min: 40, max: 140, life: [0.2, 0.5], r: [1.5, 3], g: 300 }); }
        if (timer >= 1.1) { mode = 'walk'; bodies = {}; stage.classList.remove('is-broken'); fireBtn.disabled = false; upBtn.disabled = false; live.textContent = T.rebuilt || 'Rebuilt.'; }
      }
      drawFx(dt);
      if (visible && !document.hidden && (walking || mode !== 'walk' || fx.length)) raf = requestAnimationFrame(frame);
      else last = 0;
    }
    function ensure() { if (!raf && visible && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }

    fireBtn.addEventListener('click', fire);
    upBtn.addEventListener('click', function () {
      if (mode !== 'walk') return;
      level = level < 3 ? level + 1 : 1;
      stage.classList.remove('is-lv1', 'is-lv2', 'is-lv3'); stage.classList.add('is-lv' + level, 'is-flash');
      setTimeout(function () { stage.classList.remove('is-flash'); }, 420);
      var ps = solve(phase); spawn('weld', ps.shin.x, ps.shin.y, 26, { min: 60, max: 260, life: [0.3, 0.7], r: [1.5, 3.5], g: 500 });
      setLevelText(); live.textContent = levels[level - 1] || ''; drawPose(ps); ensure();
    });
    walkBtn.addEventListener('click', function () { walking = !walking; walkBtn.textContent = walking ? (T.pause || 'Pause') : (T.play || 'Walk'); ensure(); });
    window.addEventListener('resize', function () { size(); if (!raf) drawFx(0); });
    document.addEventListener('visibilitychange', ensure);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) { size(); ensure(); } }, { rootMargin: '80px' }).observe(view);
    else { visible = true; }
    drawPose(solve(phase));
    requestAnimationFrame(function () { size(); ensure(); });
    return stage;
  }
  root.HRLeg = { mount: mount };
})(window);
