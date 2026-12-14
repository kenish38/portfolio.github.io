// ===== A apresentação visual da proposta (proposal/; js/proposal.js chama daqui) =====
// Uma proposta pode trazer, além dos campos simples, uma apresentação em blocos ("blocks") e o documento completo ("doc").
// Os dois chegam ao painel num arquivo pronto (o painel importa e publica trancado; ver "A proposta" em admin/admin.js).
// Este arquivo só sabe DESENHAR: o conteúdo nunca está aqui (o site é público), vem trancado no arquivo da proposta.
//
// Os blocos (cada um { t: tipo, kicker, h, lead, ... }):
//   hero       a abertura: o selo de cima, o título grande, a frase, as etiquetas e o robô em planta técnica, animado
//   statement  uma frase grande em Bodoni, com um rótulo dourado
//   facts      fichas: rótulo pequeno e valor (o resumo do jogo)
//   cards      cartões numa grade (style: "numbered" põe 01, 02...; cada cartão: title, text, tag, points)
//   feature    texto de um lado, fichas do outro (as peças da mecânica, por exemplo), ou a lista da situação (checklist)
//   levels     a evolução em passos (nível, o que melhora, o que muda no visual)
//   damage     o robô com cada região numa cor (o indicador de integridade) e os efeitos ao lado
//   states     o mesmo robô em três estados (original, aprimorado, danificado), lado a lado
//   loop       o ciclo do jogo em círculo (no celular, numa coluna)
//   leg        a perna mecânica interativa (js/proposal-leg.js): anda, melhora e explode com um míssil
//   modes      os modos de jogo em cartões, com o número grande (1v1, 2v2, 5v5)
//   chips      etiquetas soltas (cada uma pode ter a amostra de uma cor: { label, c })
//   bars       barras deitadas de uma série, com uma linha de referência (a conta das skins repetidas, por exemplo)
//   table      uma tabela (cols e rows)
//   timeline   o roadmap: as fases numa linha do tempo
//   text       texto (o mesmo formato do documento)
//   cta        o convite do fim (só troca os textos; quem desenha é js/proposal.js)
// O texto (md): parágrafos separados por linha em branco; "- " vira lista; "## " e "### " viram subtítulos; linhas
// "| a | b |" viram tabela; **negrito**; [texto](https://...) vira link. Tudo vai como texto (textContent): nada do
// arquivo vira HTML.
(function (root) {
  'use strict';
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function str(v) { return typeof v === 'string' ? v : v == null ? '' : String(v); }
  function list(v) { return Array.isArray(v) ? v : []; }

  // ---- o texto ----
  function inline(text, into) {
    var re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, last = 0, m;
    text = str(text);
    while ((m = re.exec(text))) {
      if (m.index > last) into.appendChild(document.createTextNode(text.slice(last, m.index)));
      if (m[1]) into.appendChild(el('strong', null, m[1]));
      else { var a = el('a', null, m[2]); a.href = m[3]; a.target = '_blank'; a.rel = 'noopener noreferrer'; into.appendChild(a); }
      last = re.lastIndex;
    }
    if (last < text.length) into.appendChild(document.createTextNode(text.slice(last)));
    return into;
  }
  function md(text, into) {
    var lines = str(text).replace(/\r/g, '').split('\n'), i = 0, p = null, ul = null;
    function end() { p = null; ul = null; }
    while (i < lines.length) {
      var line = lines[i].trim(), m;
      if (!line || /^-{3,}$/.test(line)) { end(); i++; continue; }
      if ((m = /^(#{2,4})\s+(.*)$/.exec(line))) { end(); into.appendChild(inline(m[2].replace(/^\*\*|\*\*$/g, ''), el(m[1].length === 2 ? 'h3' : 'h4', 'md__h'))); i++; continue; }
      if (/^\|.*\|$/.test(line)) {          // a tabela: a primeira linha é o cabeçalho; a de traços é pulada
        end();
        var rows = [];
        while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) { rows.push(lines[i].trim()); i++; }
        var cells = rows.map(function (r) { return r.slice(1, -1).split('|').map(function (c) { return c.trim(); }); });
        var wrap = el('div', 'md__tablewrap'), table = el('table', 'md__table'), body = el('tbody');
        if (cells.length) {
          var thead = el('thead'), tr = el('tr'), right = [];
          if (cells[1] && cells[1].every(function (c) { return /^:?-+:?$/.test(c); })) { right = cells[1].map(function (c) { return /-:$/.test(c); }); cells.splice(1, 1); }
          cells[0].forEach(function (c, k) { tr.appendChild(inline(c, el('th', right[k] ? 'is-num' : null))); });
          thead.appendChild(tr); table.appendChild(thead);
          cells.slice(1).forEach(function (r) { var row = el('tr'); r.forEach(function (c, k) { row.appendChild(inline(c, el('td', right[k] ? 'is-num' : null))); }); body.appendChild(row); });
        }
        table.appendChild(body); wrap.appendChild(table); into.appendChild(wrap);
        continue;
      }
      if ((m = /^[-•*]\s+(.*)$/.exec(line))) { p = null; if (!ul) { ul = el('ul'); into.appendChild(ul); } ul.appendChild(inline(m[1], el('li'))); i++; continue; }
      ul = null;
      if (!p) { p = el('p'); into.appendChild(p); } else p.appendChild(document.createElement('br'));
      inline(line, p); i++;
    }
    return into;
  }

  // ---- o robô (desenhado aqui, em SVG: o jogo ainda não tem as telas finais) ----
  // Um mech pesado e blindado, de desenho próprio (no gênero dos jogos de combate entre mechas, sem copiar nenhum): a
  // cabeça baixa entre as ombreiras, o casco largo com o núcleo de energia, ombreiras grandes com faixas de alerta, um
  // canhão giratório em cada braço, o lançador de mísseis no ombro direito e as pernas blindadas, com o pistão do
  // joelho à mostra. As partes (cabeça, tronco, braços e pernas) têm data-part; a cor de cada uma vem do CSS (is-ok,
  // is-warn, is-high, is-crit; no crítico, rachadura e fumaça). Modos: "blueprint" (a planta técnica da abertura, com as
  // legendas), "plain" (o original), "up" (com as placas e os detalhes dourados das melhorias), "hurt" (manca) e "damage".
  var LEG = '<path class="rb-fill" d="M78 170L108 168L114 196L104 214L82 212L72 192Z"/><path class="rb-panel" d="M84 178L104 177L108 194L86 196Z"/>' +
    '<path class="rb-plate" d="M76 172L110 170L112 182L78 186Z"/>' +
    '<g class="rb-piston"><rect class="rb-cyl" x="65" y="204" width="8" height="24" rx="2"/><rect class="rb-rod" x="67.5" y="226" width="3" height="22" rx="1"/></g>' +
    '<circle class="rb-joint" cx="93" cy="222" r="11"/><circle class="rb-bolt" cx="93" cy="222" r="3.5"/>' +
    '<path class="rb-guard" d="M80 207L106 207L109 217L93 226L77 217Z"/><path class="rb-stripe" d="M85 210l3 6M92 210l3 6M99 210l3 6"/>' +
    '<path class="rb-fill" d="M80 232L106 232L112 262L104 274L86 274L76 262Z"/><path class="rb-line" d="M93 238V266"/><path class="rb-plate" d="M80 236L106 236L108 248L80 250Z"/>' +
    '<path class="rb-crack" d="M84 244l6 6-4 5 7 7"/><circle class="rb-joint rb-joint--s" cx="94" cy="277" r="5"/>' +
    '<path class="rb-fill" d="M62 280L126 280L132 292L56 292Z"/><path class="rb-line" d="M76 281V291M94 281V291M112 281V291"/>' +
    '<g class="rb-psmoke"><circle cx="96" cy="250" r="6"/><circle cx="101" cy="242" r="8"/><circle cx="93" cy="234" r="5"/></g>';
  function arm(pod) {
    return '<circle class="rb-joint" cx="62" cy="96" r="10"/><path class="rb-fill" d="M48 104L70 104L68 138L50 138Z"/><circle class="rb-joint rb-joint--s" cx="59" cy="142" r="6"/>' +
      '<path class="rb-fill" d="M30 146L74 146L76 178L28 178Z"/><path class="rb-panel" d="M36 152L68 152L69 170L35 170Z"/>' +
      '<g class="rb-gun"><rect class="rb-barrel" x="34" y="178" width="8" height="25" rx="2"/><rect class="rb-barrel" x="46" y="178" width="8" height="29" rx="2"/><rect class="rb-barrel" x="58" y="178" width="8" height="25" rx="2"/></g>' +
      '<rect class="rb-muzzle" x="32" y="198" width="36" height="5" rx="2"/>' +
      '<path class="rb-fill" d="M26 74L70 66L80 84L72 106L34 108L22 90Z"/><path class="rb-stripe" d="M33 98l6-9M43 98l6-9M53 98l6-9"/>' +
      '<path class="rb-plate rb-plate--gold" d="M30 76L68 69L72 76L32 83Z"/><path class="rb-crack" d="M46 78l6 6-3 6 6 5"/>' +
      (pod ? '<path class="rb-fill" d="M30 52L68 47L72 67L28 71Z"/><g class="rb-tubes">' +
        [[38, 56], [48, 55], [58, 54], [39, 64], [49, 63], [59, 62]].map(function (c) { return '<circle class="rb-tube" cx="' + c[0] + '" cy="' + c[1] + '" r="3.6"/><circle class="rb-warhead" cx="' + c[0] + '" cy="' + c[1] + '" r="1.5"/>'; }).join('') + '</g>' : '') +
      '<g class="rb-psmoke"><circle cx="50" cy="150" r="6"/><circle cx="56" cy="142" r="8"/><circle cx="48" cy="134" r="5"/></g>';
  }
  var MIRROR = 'matrix(-1 0 0 1 240 0)';
  var LABELS = { pt: ['Núcleo de energia', 'Pistões', 'Articulações', 'Blindagem', 'Mísseis'], en: ['Power core', 'Pistons', 'Joints', 'Armor', 'Missiles'] };
  function robot(mode, lang, parts) {
    var lb = LABELS[lang] || LABELS.en, svg =
      '<svg class="rb rb--' + mode + '" viewBox="' + (mode === 'blueprint' ? '-70 0 380 300' : '0 0 240 300') + '" aria-hidden="true" focusable="false">' +
      (mode === 'blueprint' ? '<g class="rb-grid">' + grid() + '</g>' : '') +
      '<ellipse class="rb-shadow" cx="120" cy="293" rx="84" ry="6"/>' +
      '<g class="rb-walk">' +
      '<g class="rb-part" data-part="leg-l">' + LEG + '</g>' +
      '<g class="rb-part" data-part="leg-r" transform="' + MIRROR + '">' + LEG + '</g>' +
      '<g class="rb-part" data-part="torso"><path class="rb-fill" d="M82 150L158 150L166 166L150 180L90 180L74 166Z"/><path class="rb-line" d="M96 166H144"/>' +
        '<path class="rb-fill" d="M68 78L172 78L186 106L174 148L66 148L54 106Z"/><path class="rb-panel" d="M76 86L114 86L110 116L72 110Z"/><path class="rb-panel" d="M164 86L126 86L130 116L168 110Z"/>' +
        '<path class="rb-plate" d="M74 82L116 82L114 90L76 92Z"/><path class="rb-plate" d="M166 82L124 82L126 90L164 92Z"/>' +
        '<path class="rb-line" d="M112 92H128M112 98H128M112 104H128"/><circle class="rb-ring" cx="120" cy="126" r="14"/><circle class="rb-core" cx="120" cy="126" r="8"/>' +
        '<path class="rb-line" d="M82 138H104M136 138H158"/><path class="rb-crack" d="M146 96l-7 8 5 4-6 8"/>' +
        '<g class="rb-psmoke"><circle cx="146" cy="104" r="7"/><circle cx="152" cy="96" r="9"/><circle cx="144" cy="88" r="6"/></g></g>' +
      '<g class="rb-part" data-part="arm-l">' + arm(false) + '</g>' +
      '<g class="rb-part" data-part="arm-r" transform="' + MIRROR + '">' + arm(true) + '</g>' +
      '<g class="rb-part" data-part="head"><path class="rb-line" d="M136 58L146 42"/><circle class="rb-light" cx="146" cy="41" r="3"/>' +
        '<path class="rb-fill" d="M98 58L142 58L150 70L144 84L96 84L90 70Z"/><path class="rb-visor" d="M100 66H140L136 75H104Z"/><path class="rb-plate rb-plate--gold" d="M100 60H140L143 64H97Z"/>' +
        '<g class="rb-psmoke"><circle cx="128" cy="62" r="5"/><circle cx="133" cy="55" r="7"/></g></g>' +
      '</g>' +
      (mode === 'blueprint' ? callouts(lb) : '') +
      '</svg>';
    var wrap = el('div', 'rbwrap rbwrap--' + mode);
    wrap.innerHTML = svg;                                   // um desenho fixo, deste arquivo (nada do conteúdo da proposta)
    live(wrap);
    if (parts) Object.keys(parts).forEach(function (k) { var g = wrap.querySelector('[data-part="' + k + '"]'); if (g) g.classList.add('is-' + parts[k]); });
    return wrap;
  }
  // as animações de cada robô só rodam com ele na tela (a classe is-live; ver css/proposal.css)
  var seen = 'IntersectionObserver' in root ? new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle('is-live', e.isIntersecting); }); }, { rootMargin: '60px' }) : null;
  function live(node) { if (seen) seen.observe(node); else node.classList.add('is-live'); }
  function grid() { var s = ''; for (var x = -60; x <= 300; x += 20) s += '<path d="M' + x + ' 0V300"/>'; for (var y = 0; y <= 300; y += 20) s += '<path d="M-70 ' + y + 'H310"/>'; return s; }
  function callouts(lb) {
    function c(x1, y1, x2, y2, tx, anchor, label) { return '<g class="rb-call"><path d="M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2 + 'H' + (anchor === 'end' ? x2 - 6 : x2 + 6) + '"/><circle cx="' + x1 + '" cy="' + y1 + '" r="2.5"/><text x="' + tx + '" y="' + (y2 + 3.5) + '" text-anchor="' + anchor + '">' + label + '</text></g>'; }
    return c(128, 126, 196, 102, 204, 'start', lb[0]) + c(66, 216, 14, 236, 6, 'end', lb[1]) + c(147, 222, 210, 250, 218, 'start', lb[2]) +
      c(30, 86, -4, 68, -12, 'end', lb[3]) + c(190, 56, 222, 32, 230, 'start', lb[4]);
  }

  // ---- os blocos ----
  function head(sec, b) {
    if (b.kicker) sec.appendChild(el('p', 'dk__kicker', str(b.kicker)));
    if (b.h) sec.appendChild(el('h2', 'dk__h', str(b.h)));
    if (b.lead) sec.appendChild(md(b.lead, el('div', 'dk__lead')));
    return sec;
  }
  function section(b, cls) { return head(el('section', 'dk ' + (cls || '')), b); }
  function chips(items, cls) {
    var ul = el('ul', 'dk-chips' + (cls ? ' ' + cls : ''));
    list(items).forEach(function (c) {
      var li = el('li');
      if (c && typeof c === 'object') {          // { label, c: "#rrggbb" }: a etiqueta com a amostra da cor
        if (/^#[0-9a-f]{6}$/i.test(c.c || '')) { var sw = el('i', 'dk-swatch'); sw.style.setProperty('--c', c.c); li.appendChild(sw); }
        li.appendChild(document.createTextNode(str(c.label)));
      } else li.textContent = str(c);
      ul.appendChild(li);
    });
    return ul;
  }
  // a situação: o que já está pronto, o que vem agora e o que vem depois
  function checklist(items) {
    var ul = el('ul', 'dk-check');
    list(items).forEach(function (it) { var st = it.state === 'done' ? 'done' : it.state === 'next' ? 'next' : 'todo', li = el('li', 'is-' + st); li.appendChild(el('i')); li.appendChild(el('span', null, str(it.label))); if (it.note) li.appendChild(el('small', null, str(it.note))); ul.appendChild(li); });
    return ul;
  }
  var R = {};
  R.hero = function (b, ctx) {
    var s = el('header', 'dk dk-hero'), txt = el('div', 'dk-hero__text');
    if (b.eyebrow) txt.appendChild(el('p', 'dk-hero__eyebrow', str(b.eyebrow)));
    txt.appendChild(el('h1', 'dk-hero__title', str(b.title)));
    if (b.tagline) txt.appendChild(el('p', 'dk-hero__tag', str(b.tagline)));
    if (list(b.chips).length) txt.appendChild(chips(b.chips, 'dk-hero__chips'));
    if (b.by) txt.appendChild(el('p', 'dk-hero__by', str(b.by)));
    var art = el('div', 'dk-hero__art'); art.appendChild(robot('blueprint', ctx.lang));
    s.appendChild(txt); s.appendChild(art);
    return s;
  };
  R.statement = function (b) {
    var s = el('section', 'dk dk-statement');
    if (b.kicker) s.appendChild(el('p', 'dk__kicker', str(b.kicker)));
    s.appendChild(inline(b.text, el('blockquote', 'dk-statement__text')));
    if (b.note) s.appendChild(el('p', 'dk-statement__note', str(b.note)));
    return s;
  };
  R.facts = function (b) {
    var s = section(b, 'dk-facts'), dl = el('dl', 'dk-facts__grid');
    list(b.items).forEach(function (it) { var d = el('div'); d.appendChild(el('dt', null, str(it.k))); d.appendChild(el('dd', null, str(it.v))); dl.appendChild(d); });
    s.appendChild(dl); return s;
  };
  R.cards = function (b) {
    var s = section(b, 'dk-cards dk-cards--' + (b.style || 'plain')), ul = el('ul', 'dk-cards__grid'), n = list(b.items).length;
    ul.style.setProperty('--cols', n <= 5 ? Math.max(1, n) : n === 6 ? 3 : 4);       // as colunas pela quantidade: sem cartão sozinho numa fileira (5 lado a lado; 6 em 3 e 3; 7 e 8 em 4)
    list(b.items).forEach(function (it, i) {
      var li = el('li', 'dk-card' + (it.tone ? ' is-' + it.tone : ''));
      if (b.style === 'numbered') li.appendChild(el('span', 'dk-card__n', (i < 9 ? '0' : '') + (i + 1)));
      if (it.tag) li.appendChild(el('span', 'dk-card__tag', str(it.tag)));
      li.appendChild(el('h3', 'dk-card__title', str(it.title)));
      if (it.text) li.appendChild(md(it.text, el('div', 'dk-card__text')));
      if (list(it.points).length) li.appendChild(chips(it.points, 'dk-chips--small'));
      ul.appendChild(li);
    });
    s.appendChild(ul);
    if (b.note) s.appendChild(md(b.note, el('div', 'dk__note')));
    return s;
  };
  R.feature = function (b) {
    var s = section(b, 'dk-feature'), cols = el('div', 'dk-feature__cols'), a = el('div', 'dk-feature__text'), z = el('div', 'dk-feature__side');
    if (b.text) md(b.text, a);
    if (b.sideTitle) z.appendChild(el('p', 'dk-feature__sidetitle', str(b.sideTitle)));
    if (list(b.chips).length) z.appendChild(chips(b.chips, 'dk-chips--grid'));
    if (list(b.checklist).length) z.appendChild(checklist(b.checklist));
    if (b.sideTitle2) z.appendChild(el('p', 'dk-feature__sidetitle', str(b.sideTitle2)));
    if (list(b.chips2).length) z.appendChild(chips(b.chips2));
    cols.appendChild(a); cols.appendChild(z); s.appendChild(cols); return s;
  };
  R.levels = function (b) {
    var s = section(b, 'dk-levels'), ol = el('ol', 'dk-levels__list');
    list(b.items).forEach(function (it, i) {
      var li = el('li', 'dk-level');
      li.appendChild(el('span', 'dk-level__n', str(it.n || i + 1)));
      li.appendChild(el('strong', 'dk-level__fn', str(it.fn)));
      if (it.look) li.appendChild(el('span', 'dk-level__look', str(it.look)));
      ol.appendChild(li);
    });
    s.appendChild(ol);
    if (b.note) s.appendChild(md(b.note, el('div', 'dk__note')));
    return s;
  };
  R.damage = function (b, ctx) {
    var s = section(b, 'dk-damage'), cols = el('div', 'dk-damage__cols'), art = el('div', 'dk-damage__art'), side = el('div', 'dk-damage__side');
    var start = { head: 'ok', torso: 'warn', 'arm-l': 'ok', 'arm-r': 'high', 'leg-l': 'ok', 'leg-r': 'crit' }, order = ['ok', 'warn', 'high', 'crit'];
    var pt = ctx.lang === 'pt', names = pt ? { head: 'a cabeça', torso: 'o tronco', 'arm-l': 'o braço esquerdo', 'arm-r': 'o braço direito', 'leg-l': 'a perna esquerda', 'leg-r': 'a perna direita' }
      : { head: 'the head', torso: 'the torso', 'arm-l': 'the left arm', 'arm-r': 'the right arm', 'leg-l': 'the left leg', 'leg-r': 'the right leg' };
    var bot = robot('damage', ctx.lang, start), live = el('p', 'visually-hidden'); live.setAttribute('aria-live', 'polite');
    art.appendChild(bot);
    // cada parte é um botão: um clique (ou Enter) a atinge, e ela piora um nível (verde, amarelo, laranja, vermelho, com fumaça)
    function setState(g, st) { order.forEach(function (o) { g.classList.remove('is-' + o); }); g.classList.add('is-' + st); }
    function legendText(st) { var it = list(b.legend).filter(function (x) { return x.tone === st; })[0]; return it ? str(it.label) : st; }
    function hit(g) {
      var k = g.getAttribute('data-part'), cur = order.filter(function (o) { return g.classList.contains('is-' + o); })[0] || 'ok', next = order[Math.min(order.length - 1, order.indexOf(cur) + 1)];
      setState(g, next); g.classList.add('is-hit'); setTimeout(function () { g.classList.remove('is-hit'); }, 140);
      live.textContent = (pt ? 'Atingiu ' : 'Hit ') + names[k] + ': ' + legendText(next);
    }
    [].forEach.call(bot.querySelectorAll('[data-part]'), function (g) {
      g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button'); g.setAttribute('aria-label', (pt ? 'Atingir ' : 'Hit ') + names[g.getAttribute('data-part')]);
      g.addEventListener('click', function () { hit(g); });
      g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hit(g); } });
    });
    var hint = el('div', 'dk-damage__hint'), fix = el('button', 'dk-damage__fix', str(b.fix) || (pt ? 'Consertar' : 'Repair'));
    hint.appendChild(el('span', null, str(b.hint) || (pt ? 'Clique numa parte do robô para atingi-la.' : 'Click a part of the robot to hit it.')));
    fix.type = 'button';
    fix.addEventListener('click', function () { [].forEach.call(bot.querySelectorAll('[data-part]'), function (g) { setState(g, start[g.getAttribute('data-part')] || 'ok'); }); live.textContent = pt ? 'Robô consertado.' : 'Robot repaired.'; });
    hint.appendChild(fix);
    var leg = el('ul', 'dk-legend');
    list(b.legend).forEach(function (it) { var li = el('li', 'is-' + str(it.tone)); li.appendChild(el('i')); li.appendChild(document.createTextNode(str(it.label))); leg.appendChild(li); });
    art.appendChild(leg); art.appendChild(hint); art.appendChild(live);
    if (b.text) md(b.text, side);
    if (b.effectsTitle) side.appendChild(el('p', 'dk-feature__sidetitle', str(b.effectsTitle)));
    if (list(b.effects).length) { var ul = el('ul', 'dk-damage__fx'); list(b.effects).forEach(function (f) { ul.appendChild(el('li', null, str(f))); }); side.appendChild(ul); }
    if (list(b.rules).length) side.appendChild(chips(b.rules, 'dk-chips--rules'));
    cols.appendChild(art); cols.appendChild(side); s.appendChild(cols); return s;
  };
  R.states = function (b, ctx) {
    var s = section(b, 'dk-states'), ul = el('ul', 'dk-states__grid'), modes = ['plain', 'up', 'hurt'], tones = ['ok', 'up', 'crit'];
    list(b.items).slice(0, 3).forEach(function (it, i) {
      var li = el('li', 'dk-state is-' + tones[i]);
      li.appendChild(robot(modes[i], ctx.lang, i === 2 ? { 'leg-r': 'crit', torso: 'warn' } : null));
      if (it.tag) li.appendChild(el('span', 'dk-state__tag', str(it.tag)));
      li.appendChild(el('h3', 'dk-state__title', str(it.title)));
      if (it.text) li.appendChild(md(it.text, el('div', 'dk-state__text')));
      ul.appendChild(li);
    });
    s.appendChild(ul); return s;
  };
  R.loop = function (b) {
    var s = section(b, 'dk-loop'), ring = el('ol', 'dk-loop__ring'), steps = list(b.steps), n = steps.length;
    steps.forEach(function (st, i) {
      var li = el('li', 'dk-loop__step'); li.style.setProperty('--a', (i * 360 / n - 90) + 'deg');
      li.appendChild(el('span', 'dk-loop__n', String(i + 1))); li.appendChild(el('span', 'dk-loop__label', str(st)));
      ring.appendChild(li);
    });
    var wrap = el('div', 'dk-loop__wrap'), center = el('div', 'dk-loop__center');
    center.appendChild(el('span', 'dk-loop__icon')); center.appendChild(el('strong', null, str(b.center)));
    if (b.back) center.appendChild(el('span', null, str(b.back)));
    wrap.appendChild(center); wrap.appendChild(ring); s.appendChild(wrap);
    return s;
  };
  R.modes = function (b) {
    var s = section(b, 'dk-modes'), ul = el('ul', 'dk-modes__grid');
    list(b.items).forEach(function (it) {
      var li = el('li', 'dk-mode' + (it.tag ? ' is-main' : ''));
      if (it.tag) li.appendChild(el('span', 'dk-mode__tag', str(it.tag)));
      li.appendChild(el('span', 'dk-mode__big', str(it.big)));
      li.appendChild(el('h3', 'dk-mode__title', str(it.title)));
      if (it.text) li.appendChild(md(it.text, el('div', 'dk-mode__text')));
      if (list(it.points).length) li.appendChild(chips(it.points, 'dk-chips--small'));
      ul.appendChild(li);
    });
    s.appendChild(ul); return s;
  };
  R.chips = function (b) { var s = section(b, 'dk-chipsblock'); s.appendChild(chips(b.items, b.style === 'big' ? 'dk-chips--big' : '')); if (b.note) s.appendChild(md(b.note, el('div', 'dk__note'))); return s; };
  R.table = function (b) {
    var s = section(b, 'dk-tableblock'), wrap = el('div', 'md__tablewrap'), table = el('table', 'md__table'), thead = el('thead'), tr = el('tr'), body = el('tbody'), right = list(b.right);
    list(b.cols).forEach(function (c, k) { tr.appendChild(el('th', right[k] ? 'is-num' : null, str(c))); });
    thead.appendChild(tr); table.appendChild(thead);
    list(b.rows).forEach(function (r) { var row = el('tr'); list(r).forEach(function (c, k) { row.appendChild(inline(c, el('td', right[k] ? 'is-num' : null))); }); body.appendChild(row); });
    table.appendChild(body); wrap.appendChild(table); s.appendChild(wrap);
    if (b.note) s.appendChild(md(b.note, el('div', 'dk__note')));
    return s;
  };
  R.timeline = function (b) {
    var s = section(b, 'dk-timeline'), ol = el('ol', 'dk-timeline__list');
    list(b.items).forEach(function (it) {
      var li = el('li', 'dk-phase');
      li.appendChild(el('span', 'dk-phase__tag', str(it.tag)));
      li.appendChild(el('h3', 'dk-phase__title', str(it.title)));
      if (it.goal) li.appendChild(el('p', 'dk-phase__goal', str(it.goal)));
      if (list(it.points).length) li.appendChild(chips(it.points, 'dk-chips--small'));
      ol.appendChild(li);
    });
    s.appendChild(ol);
    if (b.note) s.appendChild(md(b.note, el('div', 'dk__note')));
    return s;
  };
  // barras deitadas de uma série só (na cor de destaque), com a linha de referência tracejada (o nome e o número no fim
  // dela), o valor só na primeira e na última barra, a dica ao passar o mouse ou o foco, e a mesma conta numa tabela
  R.bars = function (b) {
    var s = section(b, 'dk-bars'), items = list(b.items), max = +b.max || Math.max.apply(null, items.map(function (it) { return +it.value || 0; }).concat([1])), unit = str(b.unit);
    var fig = el('figure', 'dk-bars__fig'), plot = el('div', 'dk-bars__plot'), tip = el('div', 'dk-bars__tip'), rows = el('ul', 'dk-bars__rows');
    fig.setAttribute('aria-label', str(b.alt || b.h));
    [0, 0.25, 0.5, 0.75, 1].forEach(function (f) {        // a grade (fios) e os números do eixo
      var v = Math.round(max * f / 25) * 25; if (v > max) return;
      var g = el('span', 'dk-bars__grid'); g.style.setProperty('--x', v / max); plot.appendChild(g);
      var t = el('span', 'dk-bars__tick', v + unit); t.style.setProperty('--x', v / max); plot.appendChild(t);
    });
    items.forEach(function (it, i) {
      var li = el('li', 'dk-bars__row'), lab = el('span', 'dk-bars__label', str(it.label)), track = el('span', 'dk-bars__track'), bar = el('span', 'dk-bars__bar');
      var v = +it.value || 0, text = str(it.tip) || (str(it.label) + ': ' + v + unit);
      bar.style.setProperty('--w', Math.min(1, v / max)); bar.tabIndex = 0; bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', text);
      track.appendChild(bar);
      if (i === 0 || i === items.length - 1) { var val = el('span', 'dk-bars__val', v + unit); val.style.setProperty('--w', Math.min(1, v / max)); track.appendChild(val); }
      function show() { tip.textContent = ''; tip.appendChild(el('strong', null, v + unit)); tip.appendChild(document.createTextNode(' ' + str(it.label))); if (it.tip) tip.appendChild(el('span', null, str(it.tip))); tip.style.setProperty('--w', Math.min(1, v / max)); tip.style.setProperty('--row', i); fig.classList.add('is-tip'); }
      function hide() { fig.classList.remove('is-tip'); }
      [bar, li].forEach(function (x) { x.addEventListener('pointerenter', show); x.addEventListener('pointerleave', hide); });
      bar.addEventListener('focus', show); bar.addEventListener('blur', hide);
      li.appendChild(lab); li.appendChild(track); rows.appendChild(li);
    });
    plot.appendChild(rows);
    if (b.ref && +b.ref.value) {
      var ref = el('span', 'dk-bars__ref'); ref.style.setProperty('--x', Math.min(1, +b.ref.value / max));
      ref.appendChild(el('span', 'dk-bars__reflabel', str(b.ref.label) + ' · ' + b.ref.value + unit)); plot.appendChild(ref);
    }
    plot.appendChild(tip); fig.appendChild(plot); s.appendChild(fig);
    if (list(b.cols).length) {       // a tabela (a mesma conta, para ler sem o gráfico)
      var det = el('details', 'dk-bars__table'); det.appendChild(el('summary', null, str(b.tableLabel) || 'Tabela'));
      det.appendChild(R.table({ cols: b.cols, rows: items.map(function (it) { return [str(it.label), (+it.value || 0) + unit]; }), right: [false, true] }).querySelector('.md__tablewrap'));
      s.appendChild(det);
    }
    if (b.note) s.appendChild(md(b.note, el('div', 'dk__note')));
    return s;
  };
  // a perna mecânica interativa (js/proposal-leg.js): anda sozinha, melhora em 3 níveis e explode com um míssil
  R.leg = function (b, ctx) {
    var s = section(b, 'dk-legblock'), pt = ctx.lang === 'pt', host = el('div', 'dk-leg');
    if (list(b.points).length) s.appendChild(chips(b.points, 'dk-chips--feel'));
    s.appendChild(host);
    if (root.HRLeg) root.HRLeg.mount(host, { text: {
      fire: str(b.fire) || (pt ? 'Disparar míssil' : 'Fire missile'), upgrade: str(b.upgrade) || (pt ? 'Melhorar a perna' : 'Upgrade the leg'),
      reset: str(b.reset) || (pt ? 'Voltar ao nível 1' : 'Back to level 1'), pause: pt ? 'Pausar' : 'Pause', play: pt ? 'Andar' : 'Walk',
      count: str(b.count) || (pt ? 'Mísseis disparados' : 'Missiles fired'), fired: pt ? 'Míssil disparado.' : 'Missile fired.',
      destroyed: pt ? 'Bum! A perna foi destruída. Reconstruindo…' : 'Boom! The leg was destroyed. Rebuilding…', rebuilt: pt ? 'Perna reconstruída.' : 'Leg rebuilt.',
      levels: list(b.levels).length ? list(b.levels).map(str) : pt ? ['Nível 1 · Estrutura básica', 'Nível 2 · Placas e pistão extra', 'Nível 3 · Hidráulica turbinada'] : ['Level 1 · Basic frame', 'Level 2 · Plates and an extra piston', 'Level 3 · Boosted hydraulics']
    } });
    if (b.note) s.appendChild(md(b.note, el('div', 'dk__note')));
    return s;
  };
  R.text = function (b) { var s = section(b, 'dk-text'); if (b.text) s.appendChild(md(b.text, el('div', 'dk-text__body'))); return s; };

  function render(b, ctx) { var r = b && R[b.t]; return r && b.t !== 'cta' ? r(b, ctx || {}) : null; }
  root.HRDeck = { render: render, md: md, inline: inline, robot: robot };
})(window);
