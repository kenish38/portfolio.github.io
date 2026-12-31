// ===== Os jogos =====
// A primeira seção depois da abertura (index.html, #games), em duas partes:
//   - "Games I've built", em destaque: os projetos que ele fez inteiros ('completo') e os jogos que são dele ('dono'), em
//     cartões grandes, com uma frase sobre o projeto. Só aparece quando há algum;
//   - "Games I've contributed to": os jogos em que ele contribuiu ('contribuidor'), em cartões menores.
// Os cartões saem de dois arquivos:
//   - tools/jogos.json: a lista do dono (o painel grava: o link do jogo, o selo, um nome opcional, a frase sobre o projeto e
//     o pico histórico de jogadores, quando ele souber);
//   - "jogos", em tools/grupos.json: os números de cada jogo, que a atualização diária busca no Roblox
//     (tools/atualizar-grupos.py): nome, quem fez, visitas, favoritos, jogando, o maior número de jogadores que ela já viu
//     e a capa (img/grupo-jogo-<lugar>.webp).
// O pico é o histórico (o maior número de jogadores ao mesmo tempo que o jogo já teve): o Roblox não informa, então ele vem do
// painel (o dono escreve); se a atualização um dia vir mais gente que isso, vale o dela. Sem o pico do dono, o cartão fica
// sem esse quadrinho (o que a atualização viu não é o histórico). Os votos (a aprovação) saíram, a pedido do dono.
// Tirar ou editar um jogo vale assim que o painel publica; um jogo novo aparece quando a atualização busca os números dele.
// Sem nenhum jogo com números (ou sem JavaScript), a seção fica escondida.
// A ordem, em cada parte, é a de quem tem mais gente jogando (na última atualização), não a da lista: o dono pediu.
// A lista dos contribuídos mostra duas fileiras e o começo da terceira, apagando (como se a lista acabasse ali): o resto
// aparece rolando a própria lista (fit). No celular (um cartão por fileira), dois cartões e o começo do seguinte. Rolando, o
// apagado de baixo some no fim da lista, e um apagado curto aparece em cima.
// O Roblox não deixa um site ler os números dele direto do navegador de quem visita (e a página só conversa com ela mesma:
// ver a Content-Security-Policy), por isso eles vêm da atualização diária, e não ao vivo.
// Os textos que vêm do Roblox (o nome do jogo e de quem fez) entram sempre como texto, nunca como HTML.
(function () {
  'use strict';
  var sec = document.getElementById('games');
  if (!sec || !window.fetch) return;
  var list = sec.querySelector('.games__list'), lead = sec.querySelector('.games__lead'), when = sec.querySelector('.games__when');
  var top = sec.querySelector('.projects'), topList = sec.querySelector('.projects__list'), more = sec.querySelector('.games__more');
  var MES = { pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };
  var games = [], built = [], date = '';     // os contribuídos e os do destaque

  function pt() { return document.documentElement.lang === 'pt-BR'; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  // ---------- os números, do jeito do site (arredondados para baixo: nunca mais do que é; os mesmos de tools/atualizar-grupos.py) ----------
  function dec(v, p) { var t = v.toFixed(1).replace(/\.0$/, ''); return p ? t.replace('.', ',') : t; }
  function curto(n, p) {          // 1606350044 -> 1.6B / 1,6 bi; 4151082 -> 4.1M / 4,1 mi; 846749 -> 846K / 846 mil
    if (n >= 1e9) return dec(Math.floor(n / 1e8) / 10, p) + (p ? ' bi' : 'B');
    if (n >= 1e6) return dec(Math.floor(n / 1e5) / 10, p) + (p ? ' mi' : 'M');
    if (n >= 1e3) return Math.floor(n / 1e3) + (p ? ' mil' : 'K');
    return String(n);
  }
  function gente(n, p) {          // jogadores, na centena e em "k" acima de mil (o dono pediu): 2114 -> 2.1k+ / 2,1k+; 381 -> 300+
    if (!n) return '0';
    if (n >= 1e6) return curto(n, p) + '+';
    var v = n >= 100 ? Math.floor(n / 100) * 100 : n >= 10 ? Math.floor(n / 10) * 10 : n;
    return (v >= 1000 ? dec(v / 1000, p) + 'k' : String(v)) + '+';
  }
  function grande(n, p) {         // para a frase de cima: [texto, se pede o "de" do português] (2 bilhões de visitas; 846 mil favoritos)
    var v;
    if (n >= 1e9) { v = Math.floor(n / 1e9); return [p ? v + (v === 1 ? ' bilhão' : ' bilhões') : v + ' billion', true]; }
    if (n >= 1e6) { v = Math.floor(n / 1e6); return [p ? v + (v === 1 ? ' milhão' : ' milhões') : v + ' million', true]; }
    if (n >= 1e3) { v = Math.floor(n / 1e3); return [p ? v + ' mil' : (v * 1000).toLocaleString('en-US'), false]; }
    return [String(n), false];
  }
  function day(iso, p) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return '';
    var y = +m[1], mo = +m[2] - 1, d = +m[3];
    return p ? d + ' ' + MES.pt[mo] + ' ' + y : MES.en[mo] + ' ' + d + ', ' + y;
  }

  // a cor do cartão: a do estúdio do jogo, quando ele está nos grupos (o mesmo tom do cartão dele, mais acima). A atualização
  // diz qual é ("estudio": o grupo dono do jogo ou, na DT Studios, o que tem o jogo na lista do site dela)
  function toneOf(data, s) {
    var c = s.criador && s.criador.id, g = (data.grupos || []).filter(function (x) { return s.estudio ? x.nome === s.estudio : (x.ids || []).indexOf(c) >= 0; })[0];
    return g && /^[a-z]+$/.test(g.tom || '') ? g.tom : '';
  }

  function isBuilt(j) { return j.cargo === 'completo' || j.cargo === 'dono'; }

  function card(x, p) {
    var j = x.j, s = x.s, name = String(j.nome || '').trim() || s.nome, url = 'https://www.roblox.com/games/' + (s.lugarRaiz || j.lugar);
    var peak = +j.pico > 0 ? Math.max(+j.pico, +s.picoVisto || 0) : 0;      // o pico histórico (ver acima)
    var full = isBuilt(j), li = el('li', 'game' + (full ? ' game--full' : '') + (x.tone ? ' game--tinted game--tom-' + x.tone : ''));

    // a capa, com o selo (projeto inteiro, dono ou contribuidor) num canto e os jogadores agora no outro. O cartão inteiro abre o jogo no
    // Roblox: o link é o nome, e ele cobre o cartão (como nos cartões dos grupos)
    var pic = el('div', 'game__pic');
    if (s.capa) {
      var img = el('img');
      img.src = s.capa + (s.capaUrl ? '?v=' + String(s.capaUrl).replace(/[^0-9a-f]/gi, '').slice(-8) : '');
      img.width = 768; img.height = 432; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      pic.appendChild(img);
    }
    var owner = j.cargo === 'dono', tag = el('span', 'game__tag' + (owner ? ' is-owner' : full ? ' is-full' : ''),
      owner ? (p ? 'Dono' : 'Owner') : full ? (p ? 'Projeto inteiro' : 'Full project') : (p ? 'Contribuidor' : 'Contributor'));
    pic.appendChild(tag);
    var live = el('span', 'game__live'); live.setAttribute('aria-hidden', 'true'); live.appendChild(el('i')); live.appendChild(document.createTextNode(gente(s.jogando || 0, p)));
    pic.appendChild(live);
    li.appendChild(pic);

    var body = el('div', 'game__body'), h = el('h3', 'game__name'), a = el('a', 'game__link', name);
    a.href = url; a.target = '_blank'; a.rel = 'noopener';
    a.appendChild(el('span', 'visually-hidden', p ? ' (abre o jogo no Roblox)' : ' (opens the game on Roblox)'));
    var out = el('span', 'game__out'); out.setAttribute('aria-hidden', 'true');      // a seta: o cartão abre o jogo
    h.appendChild(a); h.appendChild(out); body.appendChild(h);
    if (s.criador && s.criador.nome) {
      var by = el('p', 'game__by', (p ? 'por ' : 'by ') + s.criador.nome);
      if (s.criador.verificado) { var v = el('span', 'game__verified'); v.setAttribute('role', 'img'); v.setAttribute('aria-label', p ? '(verificado)' : '(verified)'); by.appendChild(v); }
      body.appendChild(by);
    }

    var about = full && String(j.sobre || '').trim();      // o que é o projeto e o que ele fez (só nos do destaque)
    if (about) body.appendChild(el('p', 'game__about', about));

    var dl = el('dl', 'game__stats'), rows = s.visitas > 0 ? [[p ? 'Visitas' : 'Visits', curto(s.visitas, p)]] : [];      // um projeto recém-publicado pode não ter visitas ainda
    if (s.favoritos > 0) rows.push([p ? 'Favoritos' : 'Favorites', curto(s.favoritos, p)]);      // o Roblox às vezes erra (já mandou negativo)
    rows.push([p ? 'Jogando' : 'Playing', gente(s.jogando || 0, p), 'is-live']);
    if (peak) rows.push([p ? 'Pico histórico' : 'All-time peak', gente(peak, p), 'is-peak']);   // numa faixa embaixo dos outros
    rows.forEach(function (r) {
      var d = el('div', 'game__stat' + (r[2] ? ' ' + r[2] : '')); d.appendChild(el('dt', null, r[0])); d.appendChild(el('dd', null, r[1])); dl.appendChild(d);
    });
    body.appendChild(dl);
    li.appendChild(body);
    return li;
  }

  function render() {
    var p = pt();
    // o destaque: um projeto sozinho vai deitado, na largura toda; com mais, de dois em dois (se sobrar um, o primeiro
    // fica na largura toda: nenhum buraco na grade)
    top.hidden = !built.length;
    topList.textContent = '';
    built.forEach(function (x, i) { var li = card(x, p); if (!i && built.length % 2) li.classList.add('game--wide'); topList.appendChild(li); });
    more.hidden = !games.length;
    list.textContent = '';
    list.setAttribute('data-n', games.length);
    games.forEach(function (x) { list.appendChild(card(x, p)); });
    var vis = 0, fav = 0;
    games.forEach(function (x) { vis += +x.s.visitas || 0; fav += +x.s.favoritos || 0; });
    var a = grande(vis, p), b = grande(fav, p);
    lead.textContent = games.length > 1
      ? (p ? 'Juntos: mais de ' + a[0] + (a[1] ? ' de' : '') + ' visitas e ' + b[0] + (b[1] ? ' de' : '') + ' favoritos no Roblox.'
           : 'Together: over ' + a[0] + ' visits and ' + b[0] + ' favorites on Roblox.')
      : (p ? 'Os números do jogo no Roblox.' : 'The game\'s numbers on Roblox.');
    when.textContent = date ? (p ? 'Números do Roblox, atualizados todo dia, o último em ' : 'Numbers from Roblox, updated every day, last on ') + day(date, p) + '.' : '';
    fit();
  }

  // ---------- a lista que acaba apagando (ver no começo) ----------
  var ROWS = 2, PEEK = 0.25;      // fileiras inteiras e quanto da seguinte aparece (o resto dela, apagado ou fora)
  function fit() {
    sec.classList.remove('is-scroll'); list.style.maxHeight = ''; list.removeAttribute('tabindex'); list.removeAttribute('aria-label');
    var cards = [].slice.call(list.children), tops = [];
    cards.forEach(function (c) { if (tops.indexOf(c.offsetTop) < 0) tops.push(c.offsetTop); });
    tops.sort(function (a, b) { return a - b; });
    if (tops.length <= ROWS) return;      // até duas fileiras (no celular, dois cartões), a lista aparece inteira
    var rows = ROWS, next = cards.filter(function (c) { return c.offsetTop === tops[rows]; })[0], peek = Math.round(next.offsetHeight * PEEK);
    list.style.maxHeight = (tops[rows] - tops[0] + peek) + 'px';
    list.style.setProperty('--fade', (peek + 24) + 'px');
    sec.classList.add('is-scroll');
    list.tabIndex = 0;            // dá para rolar pelo teclado também
    list.setAttribute('aria-label', pt() ? 'Jogos (role a lista para ver todos)' : 'Games (scroll the list to see them all)');
    edges();
  }
  function edges() {               // o apagado de cima (depois de rolar) e o de baixo (até o fim da lista)
    sec.classList.toggle('is-top', list.scrollTop < 4);
    sec.classList.toggle('is-end', list.scrollTop + list.clientHeight >= list.scrollHeight - 4);
  }
  list.addEventListener('scroll', edges, { passive: true });
  var fitTimer = 0;
  window.addEventListener('resize', function () { clearTimeout(fitTimer); fitTimer = setTimeout(function () { if (games.length) fit(); }, 150); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (games.length) fit(); });

  var moved = false;
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (n) { window.addEventListener(n, function () { moved = true; }, { once: true, passive: true }); });

  function json(url) { return fetch(url, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }); }
  Promise.all([json('/tools/jogos.json'), json('/tools/grupos.json')]).then(function (got) {
    var lst = got[0] && Array.isArray(got[0].jogos) ? got[0].jogos : [], data = got[1] || {}, st = data.jogos || {}, seen = {};
    date = data.atualizado || '';
    var all = lst.map(function (j) {
      var k = String(parseInt(j && j.lugar, 10) || ''), s = st[k];
      // sem os números ainda (um jogo recém-adicionado), espera; um projeto inteiro pode ainda não ter nenhuma visita
      if (!k || seen[k] || !s || !s.nome || !(s.visitas > 0 || isBuilt(j))) return null;
      seen[k] = 1;
      return { j: j, s: s, tone: toneOf(data, s) };
    }).filter(Boolean);
    if (!all.length) return;
    // quem tem mais gente jogando primeiro; no empate, quem tem mais visitas
    all.sort(function (a, b) { return (+b.s.jogando || 0) - (+a.s.jogando || 0) || (+b.s.visitas || 0) - (+a.s.visitas || 0); });
    built = all.filter(function (x) { return isBuilt(x.j); });
    games = all.filter(function (x) { return !isBuilt(x.j); });
    sec.hidden = false;          // antes de montar: a conta das fileiras (fit) precisa da seção à vista
    render();
    // quem chegou por um link de seção (#about, #contact...) e ainda não mexeu na página volta para ela: os jogos entram em
    // cima e empurram o que vem embaixo
    var id = location.hash.slice(1), t = !moved && /^[\w-]+$/.test(id) && document.getElementById(id);
    if (t) t.scrollIntoView({ behavior: 'instant' });
    document.addEventListener('langchange', render);
  }).catch(function () {});        // sem os arquivos, a seção continua escondida
})();
