// ===== Workstation X: o mapa vivo do sistema =====
// Num <canvas> atrás dos botões do mapa ficam as ligações entre as partes e os pulsos de luz que percorrem o ciclo:
//   Planeja   a orquestradora consulta os revisores independentes
//   Constrói  a orquestradora manda o trabalho para um dos programas
//   Testa     o resultado volta para a orquestradora
//   Julga     o júri filtra e o Henrique decide (ele dirige cada trabalho)
//   Aprende   a nota vira lição na memória, que volta para o trabalho
// Os dez jurados giram em volta do júri e as lições formam uma nuvem em volta da memória. Passar o mouse numa parte (ou
// tocar nela, ou chegar nela pelo teclado) acende as ligações dela e mostra embaixo o que ela faz. As posições vêm do
// CSS (o mapa se rearruma no celular); aqui só se mede onde cada parte ficou. Os números contam quando aparecem na tela.
// Quem pediu menos movimento vê o mapa parado, sem pulsos, e os números já prontos. O desenho só roda com o mapa na tela.
// O desenho fica fora da página: o canvas vai para um Worker (OffscreenCanvas; este mesmo arquivo, aberto como Worker), que
// só desenha. A conta (as etapas, os pulsos, as faíscas) e o que muda na página (a parte acesa, a etapa da vez, o avatar
// que aprova) ficam aqui; a cada quadro vai para o Worker só a hora, a parte em foco, os pulsos e as faíscas. Assim, com o
// mapa na tela, a página fica livre para a rolagem e o mouse (antes, cada quadro do mapa era desenhado e entregue por ela:
// numa máquina sem placa de vídeo, perto de um terço do quadro). Sem Worker ou sem OffscreenCanvas, o mesmo desenho aqui.
(function () {
  'use strict';
  var APPS = ['bl', 'pt', 'ds', 'ps', 'rs'];
  var LINKS = [['core', 'analysts'], ['core', 'jury'], ['jury', 'owner'], ['owner', 'memory'], ['memory', 'core']].concat(APPS.map(function (a) { return ['core', a]; }));
  function ease(q) { return q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2; }
  // o ponto da ligação a..b na fração q, saindo da borda do círculo de cada parte (não do centro)
  function along(pos, a, b, q) {
    var A = pos[a], Bp = pos[b], dx = Bp.x - A.x, dy = Bp.y - A.y, d = Math.hypot(dx, dy) || 1, s = A.r + 4, e = d - Bp.r - 4, t = s + (e - s) * q;
    return { x: A.x + dx / d * t, y: A.y + dy / d * t };
  }
  // ---------- Desenho (na página ou no Worker) ----------
  // sc: o que só muda com o tamanho (W, H, dpr, pos, as lições, reduced); f: o quadro (T, focus, os pulsos [a, b, q, cor]
  // e as faíscas [x, y, opacidade, cor], na ordem de desenhar)
  function paint(ctx, sc, f) {
    var W = sc.W, H = sc.H, dpr = sc.dpr, pos = sc.pos, reduced = sc.reduced, T = f.T, focus = f.focus, n;
    function lit(a, b) { return focus && (a === focus || b === focus); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'round';
    // as ligações: finas e apagadas; as da parte em foco e as da etapa da vez ficam mais fortes
    LINKS.forEach(function (l) {
      var a = l[0], b = l[1];
      if (!pos[a] || !pos[b]) return;
      var p0 = along(pos, a, b, 0), p1 = along(pos, a, b, 1), on = lit(a, b), app2 = APPS.indexOf(b) >= 0;
      ctx.strokeStyle = on ? 'rgba(240,178,74,0.75)' : app2 ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = on ? 2 : 1.2;
      ctx.setLineDash(app2 && !on ? [3, 5] : []);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    });
    ctx.setLineDash([]);
    // os dez jurados em volta do júri (os três de papel especial, cego, cético e advogado, em dourado)
    if (pos.jury) {
      var J = pos.jury;
      for (var k = 0; k < 10; k++) {
        var a = (reduced ? 0 : T * 0.00035) + k * Math.PI * 2 / 10, R = J.r + 13;
        ctx.beginPath(); ctx.arc(J.x + Math.cos(a) * R, J.y + Math.sin(a) * R, k < 3 ? 3.4 : 2.4, 0, Math.PI * 2);
        ctx.fillStyle = k < 3 ? 'rgba(240,178,74,0.95)' : 'rgba(236,234,228,0.7)'; ctx.fill();
      }
    }
    // a nuvem de lições em volta da memória
    if (pos.memory) {
      var M = pos.memory;
      sc.lessons.forEach(function (l) {
        var a = l.a + (reduced ? 0 : T * 0.00025 * l.s), R = M.r + 6 + l.r * 18;
        ctx.fillStyle = 'rgba(160,230,170,' + (0.25 + 0.45 * l.z).toFixed(3) + ')';
        ctx.fillRect(M.x + Math.cos(a) * R, M.y + Math.sin(a) * R * 0.6, 1.6, 1.6);
      });
    }
    // os pulsos: uma luz com rastro correndo pela ligação
    ctx.globalCompositeOperation = 'lighter';
    for (n = 0; n < f.pulses.length; n++) {
      var p = f.pulses[n], c = p[3].join(',');
      if (!pos[p[0]] || !pos[p[1]]) continue;
      var e = ease(p[2]), h = along(pos, p[0], p[1], e), tl = along(pos, p[0], p[1], Math.max(0, e - 0.16));
      var g = ctx.createLinearGradient(tl.x, tl.y, h.x, h.y);
      g.addColorStop(0, 'rgba(' + c + ',0)'); g.addColorStop(1, 'rgba(' + c + ',0.9)');
      ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(tl.x, tl.y); ctx.lineTo(h.x, h.y); ctx.stroke();
      var gr = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, 14);
      gr.addColorStop(0, 'rgba(' + c + ',0.95)'); gr.addColorStop(1, 'rgba(' + c + ',0)');
      ctx.fillStyle = gr; ctx.fillRect(h.x - 14, h.y - 14, 28, 28);
    }
    for (n = 0; n < f.sparks.length; n++) {
      var s = f.sparks[n];
      ctx.fillStyle = 'rgba(' + s[3].join(',') + ',' + s[2].toFixed(3) + ')';
      ctx.fillRect(s[0] - 1, s[1] - 1, 2.2, 2.2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // ---------- O ciclo (onde o mapa é desenhado: no Worker ou na página) ----------
  // cada etapa solta pulsos pelas suas pernas, uma depois da outra; 'app' é o programa da vez (muda a cada volta)
  var STAGES = [
    { legs: [['core', 'analysts'], ['analysts', 'core']], c: [156, 198, 255] },
    { legs: [['core', 'app']], c: [255, 214, 140] },
    { legs: [['app', 'core']], c: [240, 238, 232] },
    { legs: [['core', 'jury'], ['jury', 'owner']], c: [255, 200, 110] },
    { legs: [['owner', 'memory'], ['memory', 'core']], c: [150, 230, 160] }
  ];
  var LEG = 620;
  // O relógio do mapa: as etapas, os pulsos e as faíscas. hooks.stage(etapa, programa) e hooks.approve() mexem na página
  // (a etapa acesa embaixo, o programa da vez, o avatar que aprova). cy.frame(t, sc) anda até a hora t e devolve o quadro
  // para o desenho (paint); cy.pause() faz o próximo quadro não contar o tempo parado.
  function makeCycle(hooks) {
    var stage = -1, stageT = 0, app = -1, pulses = [], sparks = [], last = 0, cy = { focus: null };
    function nextStage(T) {
      stage = (stage + 1) % STAGES.length;
      if (stage === 1) app = (app + 1) % APPS.length;
      stageT = T;
      STAGES[stage].legs.forEach(function (l, i) {
        pulses.push({ a: l[0] === 'app' ? APPS[app] : l[0], b: l[1] === 'app' ? APPS[app] : l[1], t0: T + i * LEG, c: STAGES[stage].c });
      });
      hooks.stage(stage, app);
    }
    // quando um pulso chega: o Henrique aprova (o avatar acende), a memória ganha uma lição (faíscas)
    function arrive(p, pos) {
      var B = pos[p.b];
      if (p.b === 'owner') hooks.approve();
      for (var i = 0; i < (p.b === 'memory' ? 14 : 6); i++) { var a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 60; sparks.push({ x: B.x, y: B.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, end: 0.5 + Math.random() * 0.4, c: p.c }); }
    }
    // um quadro, na mesma ordem do desenho de antes (os pulsos e as faíscas de trás para a frente)
    cy.frame = function (t, sc) {
      var dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016), T = t, pos = sc.pos, out = [], sp = [], n;
      last = t;
      if (!sc.reduced && (stage < 0 || T - stageT > STAGES[Math.max(0, stage)].legs.length * LEG + 260)) nextStage(T);
      for (n = pulses.length - 1; n >= 0; n--) {
        var p = pulses[n], q = (T - p.t0) / LEG;
        if (q < 0) continue;
        if (q >= 1) { arrive(p, pos); pulses.splice(n, 1); continue; }
        if (!pos[p.a] || !pos[p.b]) continue;
        out.push([p.a, p.b, q, p.c]);
      }
      for (n = sparks.length - 1; n >= 0; n--) {
        var s = sparks[n];
        s.life += dt;
        if (s.life >= s.end) { sparks.splice(n, 1); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.94; s.vy *= 0.94;
        sp.push([s.x, s.y, 1 - s.life / s.end, s.c]);
      }
      return { T: T, focus: cy.focus, pulses: out, sparks: sp };
    };
    cy.pause = function () { last = 0; };
    return cy;
  }

  // ---------- No Worker: o relógio e o desenho ----------
  // A página manda o canvas, o tamanho (com as posições das partes), a parte em foco e se o mapa está na tela (run); o
  // Worker anda sozinho no ritmo da tela enquanto run. Sem requestAnimationFrame no Worker, a página manda a hora (frame).
  if (typeof document === 'undefined') {
    var wcv = null, wctx = null, wsc = null, running = false, wraf = 0, hasRAF = typeof self.requestAnimationFrame === 'function';
    var cyc = makeCycle({ stage: function (st, ap) { self.postMessage({ stage: st, app: ap }); }, approve: function () { self.postMessage({ approve: 1 }); } });
    var draw = function (t) { if (wctx && wsc) paint(wctx, wsc, cyc.frame(t, wsc)); };
    var wframe = function (t) { wraf = 0; draw(t); if (running && wsc && !wsc.reduced) wraf = self.requestAnimationFrame(wframe); else cyc.pause(); };
    self.onmessage = function (ev) {
      var m = ev.data;
      if (m.canvas) { wcv = m.canvas; wctx = wcv.getContext('2d'); self.postMessage({ raf: hasRAF }); }
      if (m.size && wcv) { wsc = m.size; if (wcv.width !== wsc.pw) wcv.width = wsc.pw; if (wcv.height !== wsc.ph) wcv.height = wsc.ph; }
      if ('focus' in m) cyc.focus = m.focus;
      if ('run' in m) { running = m.run; if (!running) cyc.pause(); }
      if (m.frame !== undefined) draw(m.frame);
      if (m.wake && hasRAF && !wraf) wraf = self.requestAnimationFrame(wframe);
    };
    return;
  }

  // ---------- Na página ----------
  var me = document.currentScript && document.currentScript.src;
  var root = document.documentElement, map = document.querySelector('.wsx__map');
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function pt() { return root.lang === 'pt-BR'; }

  // ---------- Os números que contam ----------
  var stats = document.querySelectorAll('.wsx__stats b[data-count]');
  // os milhares separados do jeito de cada idioma (1,000 / 1.000), à mão: o toLocaleString carrega na primeira chamada os
  // dados inteiros do idioma (dezenas de milissegundos num celular, logo ao abrir a página), e a contagem chama a cada quadro
  function group(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, pt() ? '.' : ','); }
  function fmt(b, n) { b.textContent = (b.getAttribute('data-pre') || '') + group(n) + (b.getAttribute('data-post') || ''); }
  function finals() { Array.prototype.forEach.call(stats, function (b) { fmt(b, +b.getAttribute('data-count')); }); }
  finals();
  document.addEventListener('langchange', finals);
  if (stats.length && !reduced && window.IntersectionObserver) {
    var counted = false, list = document.querySelector('.wsx__stats');
    new IntersectionObserver(function (es, io) {
      if (counted || !es[0].isIntersecting) return;
      counted = true; io.disconnect();
      var t0 = performance.now();
      (function tick(t) {
        var q = Math.min(1, (t - t0) / 1500), e = 1 - Math.pow(1 - q, 3);
        Array.prototype.forEach.call(stats, function (b) { fmt(b, +b.getAttribute('data-count') * e); });
        if (q < 1) requestAnimationFrame(tick);
      })(t0);
    }, { threshold: 0.5 }).observe(list);
  }

  if (!map) return;
  var board = map.querySelector('.wsx__board'), canvas = map.querySelector('.wsx__links'), ctx = null, worker = null, workerRAF = false, cyc = null;
  var caption = map.querySelector('.wsx__caption'), steps = Array.prototype.slice.call(map.querySelectorAll('.wsx__steps li'));
  // o canvas vai para o Worker (depois disso a página não desenha mais nele); se o Worker não abrir, um canvas novo no
  // lugar, desenhado aqui
  if (canvas.transferControlToOffscreen && window.Worker && window.OffscreenCanvas && me) {
    try {
      var off = canvas.transferControlToOffscreen();
      worker = new Worker(me);
      worker.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); toPage(); };
      worker.onmessage = function (e) {
        var m = e.data;
        if ('raf' in m) { workerRAF = m.raf; worker.postMessage({ focus: focus }); wake(); }
        if (m.stage !== undefined) onStage(m.stage, m.app);
        if (m.approve) onApprove();
      };
      worker.postMessage({ canvas: off }, [off]);
    } catch (err) { toPage(); }
  } else ctx = canvas.getContext && canvas.getContext('2d');
  if (ctx && !cyc) cyc = makeCycle({ stage: onStage, approve: onApprove });
  function toPage() {
    if (worker) { try { worker.terminate(); } catch (e) {} worker = null; }
    if (!cyc) cyc = makeCycle({ stage: onStage, approve: onApprove });
    cyc.focus = focus;
    if (ctx) return;
    var fresh = canvas.cloneNode(false);
    canvas.parentNode.replaceChild(fresh, canvas);
    canvas = fresh; ctx = canvas.getContext && canvas.getContext('2d');
    if (ctx && sized) { if (window.HRPixels) HRPixels.watch(canvas, measure); measure(); }
  }
  if (!ctx && !worker) return;
  var nodes = {}, sized = false;
  Array.prototype.forEach.call(map.querySelectorAll('.wsx__node'), function (n) { nodes[n.getAttribute('data-key')] = n; });
  // a dica fala do mouse só onde há mouse; no celular e no tablet, só do toque
  var touch = window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches;
  var DEFAULT = touch ? { en: 'Tap any part of the map to see what it does.', pt: 'Toque em uma parte do mapa para ver o que ela faz.' }
    : { en: 'Hover over (or tap) any part of the map to see what it does.', pt: 'Passe o mouse (ou toque) em uma parte do mapa para ver o que ela faz.' };

  // ---------- Onde cada parte ficou (o CSS decide; aqui só se mede) ----------
  // o desenho com um pixel para cada pixel da tela, também depois do Ctrl+zoom (ver js/pixels.js); no máximo 2 por ponto
  var pos = {}, W = 1, H = 1, dpr = 1, real = null, scene = null;
  function measure(entries) {
    var r = board.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    if (entries && entries.length && entries[entries.length - 1].target === canvas) real = (window.HRPixels && HRPixels.read(entries)) || real;
    var px = window.HRPixels ? HRPixels.size(W, H, real, 2) : [Math.round(W * Math.min(window.devicePixelRatio || 1, 2)), Math.round(H * Math.min(window.devicePixelRatio || 1, 2))];
    if (ctx && (canvas.width !== px[0] || canvas.height !== px[1])) { canvas.width = px[0]; canvas.height = px[1]; }
    dpr = px[0] / W;
    pos = {};
    Object.keys(nodes).forEach(function (k) {
      var b = nodes[k].querySelector('.wsx__core, .wsx__avatar, .wsx__glyph, .wsx__icon').getBoundingClientRect();
      pos[k] = { x: b.left - r.left + b.width / 2, y: b.top - r.top + b.height / 2, r: b.width / 2 };
    });
    scene = { pw: px[0], ph: px[1], W: W, H: H, dpr: dpr, pos: pos, lessons: lessons, reduced: reduced };
    if (worker) worker.postMessage({ size: scene });
    sized = true;
    wake();
  }

  // ---------- O ciclo, na página: a etapa da vez embaixo do mapa, o programa da vez e o avatar que aprova ----------
  // (o relógio é o makeCycle, lá em cima, onde o mapa é desenhado)
  var lessons = [], focus = null;
  for (var i = 0; i < 46; i++) lessons.push({ a: Math.random() * Math.PI * 2, r: 0.9 + Math.random() * 1.1, s: (0.15 + Math.random() * 0.35) * (Math.random() < 0.5 ? -1 : 1), z: Math.random() });
  function onStage(st, ap) {
    steps.forEach(function (s, i) { s.classList.toggle('is-on', i === st); });
    Object.keys(nodes).forEach(function (k) { nodes[k].classList.toggle('is-on', k === focus || (st === 1 || st === 2) && k === APPS[ap]); });
  }
  function onApprove() { nodes.owner.classList.add('is-approve'); setTimeout(function () { nodes.owner.classList.remove('is-approve'); }, 700); }

  // ---------- Foco: a parte sob o cursor, o dedo ou o teclado ----------
  function fill(el, key) {          // a legenda de uma parte (o nome em negrito e o que ela faz), ou a dica sem nenhuma
    var n = key && nodes[key];
    el.textContent = '';
    if (n) {
      var b = document.createElement('b');
      b.textContent = n.querySelector('.wsx__name').textContent + ': ';
      el.appendChild(b);
      el.appendChild(document.createTextNode(n.querySelector('.wsx__info').textContent));
    } else el.textContent = pt() ? DEFAULT.pt : DEFAULT.en;
  }
  // A legenda guarda a altura da mais comprida delas (no mínimo as 3 linhas do CSS): no celular, tocar numa parte de texto
  // mais comprido (o júri, a memória, a orquestradora: 4 ou 5 linhas) empurrava o resto da página para baixo e para cima.
  // Medida quando o mapa aparece, e de novo quando a largura, o idioma ou as fontes mudam.
  var reserved = false;
  function reserve() {
    var probe = caption.cloneNode(false), tall = 0;
    probe.removeAttribute('aria-live'); probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position: absolute; left: 0; top: 0; visibility: hidden; margin: 0; min-height: 0; width: ' + caption.clientWidth + 'px';
    caption.parentNode.appendChild(probe);
    [null].concat(Object.keys(nodes)).forEach(function (k) { fill(probe, k); tall = Math.max(tall, probe.offsetHeight); });
    probe.remove();
    reserved = true;
    caption.style.minHeight = 'max(4.8em, ' + Math.ceil(tall) + 'px)';
  }
  function show(key) {
    focus = key;
    if (worker) worker.postMessage({ focus: key }); else if (cyc) cyc.focus = key;
    fill(caption, key);
    Object.keys(nodes).forEach(function (k) { nodes[k].classList.toggle('is-on', k === key); });
    wake();
  }
  Object.keys(nodes).forEach(function (k) {
    var n = nodes[k];
    n.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') show(k); });
    n.addEventListener('focus', function () { show(k); });
    n.addEventListener('click', function () { show(k); });
  });
  board.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !board.contains(document.activeElement)) show(null); });
  map.addEventListener('focusout', function (e) { if (!map.contains(e.relatedTarget)) show(null); });
  document.addEventListener('langchange', function () { show(focus); if (reserved) reserve(); });
  show(null);

  // ---------- O laço ----------
  var visible = false, raf = 0;
  function wake() {
    if (worker && workerRAF) { worker.postMessage({ run: visible && !reduced, wake: visible || reduced }); return; }
    if (!raf && (visible || reduced)) raf = requestAnimationFrame(frame);
  }
  function frame(t) {
    raf = 0;
    if (worker) worker.postMessage({ frame: t });
    else if (scene && ctx) paint(ctx, scene, cyc.frame(t, scene));
    if (visible && !reduced) wake();
    else if (worker) worker.postMessage({ run: false }); else cyc.pause();
  }
  function setVisible(v) {
    visible = v && !document.hidden;
    if (visible && !reserved) reserve();
    if (worker && workerRAF && !visible) worker.postMessage({ run: false });
    wake();
  }
  var onScreen = false;
  if (window.IntersectionObserver) new IntersectionObserver(function (es) { onScreen = es[es.length - 1].isIntersecting; setVisible(onScreen); }, { rootMargin: '80px 0px' }).observe(board);
  else { onScreen = true; setVisible(true); }
  // a aba escondida para o mapa; de volta a ela, ele volta a andar se estiver na tela (antes ficava parado até sair e
  // voltar para a tela)
  document.addEventListener('visibilitychange', function () { setVisible(onScreen); });
  // o quadro (as partes mudam de lugar quando ele muda) e o canvas (os pixels da tela dele, que mudam também no zoom)
  function remeasure() { measure(); if (reserved) reserve(); }
  if (window.ResizeObserver) new ResizeObserver(remeasure).observe(board); else window.addEventListener('resize', remeasure);
  if (window.HRPixels) HRPixels.watch(canvas, measure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(remeasure);
  measure();
})();

// ---------- Por dentro: os detalhes em abas ----------
// (num bloco à parte: o de cima para cedo se o mapa ou o canvas faltarem, e as abas valem mesmo assim)
(function () {
  'use strict';
  if (typeof document === 'undefined') return;          // no Worker do mapa, só o desenho (lá em cima)
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Fechadas de início: a seção termina leve. Um toque abre o tema (a altura desliza e os blocos sobem um pouco, um depois
  // do outro); outro tema troca; a mesma aba fecha. Nada fica preso no fim: as animações terminam sem segurar o valor final.
  var more = document.querySelector('.wsx__more');
  if (more) (function () {
    var tabs = [].slice.call(more.querySelectorAll('.wsx__tab')), box = more.querySelector('.wsx__panels'), open = null, anims = [], timer = 0;
    var EASE = 'cubic-bezier(.2, .7, .2, 1)';
    function panel(t) { return document.getElementById(t.getAttribute('aria-controls')); }
    function stop() { clearTimeout(timer); anims.forEach(function (a) { a.cancel(); }); anims = []; box.classList.remove('is-moving'); }
    function set(t) {
      tabs.forEach(function (x) { x.setAttribute('aria-expanded', String(x === t)); panel(x).classList.toggle('is-open', x === t); });
      open = t;
    }
    function show(t) {
      var was = open, from = box.offsetHeight;
      stop();
      if (reduced || !box.animate) { set(t); return; }
      if (!t) {        // fechar: o conteúdo esmaece enquanto a altura desce até zero; só no fim o painel sai de vez
        tabs.forEach(function (x) { x.setAttribute('aria-expanded', 'false'); });
        box.classList.add('is-moving');
        anims.push(panel(was).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out', fill: 'forwards' }));
        var shut = box.animate([{ height: from + 'px' }, { height: '0px' }], { duration: 360, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
        anims.push(shut);
        shut.onfinish = function () { set(null); stop(); };
        return;
      }
      set(t);
      var to = box.offsetHeight, p = panel(t);
      box.classList.add('is-moving');
      anims.push(box.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: 460, easing: EASE }));
      [].slice.call(p.querySelectorAll('.wsx__sub:not(.wsx__sub--same), .wsx__cards > li, .wsx__timeline > li, .wsx__tech li, .wsx__side, .wsx__goal')).forEach(function (el, i) {
        anims.push(el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 60 + Math.min(i, 8) * 45, easing: EASE, fill: 'backwards' }));
      });
      timer = setTimeout(function () { box.classList.remove('is-moving'); }, 480);
      // se o tema abriu abaixo da dobra, a página desce o bastante para ele aparecer
      var r = p.getBoundingClientRect();
      if (r.top > window.innerHeight - 160) window.scrollBy({ top: r.top - window.innerHeight * 0.4, behavior: 'smooth' });
    }
    tabs.forEach(function (t) { t.addEventListener('click', function () { show(open === t ? null : t); }); });
  })();
})();
