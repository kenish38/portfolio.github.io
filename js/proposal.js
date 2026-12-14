// ===== A proposta comercial (proposal/index.html) =====
// A página mostra primeiro só o campo do código. Com o código certo (que vale 1 hora: ver js/proposal-lock.js), ela abre
// a proposta que o dono escreveu no painel e a monta aqui: o título, para quem é, a introdução, as seções, o
// investimento (os itens, o total, o pagamento e a validade), os trabalhos de referência e o convite para o Discord.
// Na barra de cima, até quando o acesso vale; na hora em que vence, a proposta sai da tela e o campo do código volta.
// O link que o painel copia traz o código depois do # (que o navegador não manda para o servidor): a página lê, tira da
// barra de endereço e abre sozinha. Os textos da página saem no idioma que o dono escolheu para a proposta (inglês ou
// português); o arquivo diz qual antes de abrir.
(function () {
  'use strict';
  var L = window.HRLock;
  var POINTER = '/proposal/atual.json';
  var DISCORD = 'https://discord.com/users/992401997309415424';
  var T = {
    en: {
      private: 'Private', eyebrow: 'Private proposal', title: 'Enter your access code', lead: 'Henrique sent you a code. It works for one hour.',
      label: 'Access code', open: 'Open', opening: 'Opening…',
      empty: 'Type the code you received.', wrong: 'That code isn’t right. Check it and try again.',
      expired: 'This code has expired or isn’t right. Check it, or ask Henrique for a new one.', none: 'There is no proposal here right now.',
      net: 'Couldn’t load the proposal. Check your connection and try again.', old: 'This browser can’t open the proposal. Try a recent Chrome, Edge, Firefox or Safari.',
      ended: 'Your access ended at {t}. Ask Henrique for a new code.',
      until: 'Access until {t}', proposal: 'Proposal', for: 'Prepared for', by: 'Henrique Rocha · Full-stack Roblox developer',
      invest: 'Investment', item: 'Item', price: 'Price', total: 'Total', included: 'Included', pay: 'Payment', valid: 'This proposal is valid until {d}.',
      works: 'Related work', cta: 'Ready to start?', ctaLead: 'Let’s talk through the details on Discord.', ctaBtn: 'Talk on Discord',
      terms: 'Projects follow my', termsLink: 'Terms of Service', foot: 'This page is private and was shared only with you. Please don’t share the link or the code.'
    },
    pt: {
      private: 'Privada', eyebrow: 'Proposta privada', title: 'Digite o código de acesso', lead: 'O Henrique te mandou um código. Ele vale por uma hora.',
      label: 'Código de acesso', open: 'Abrir', opening: 'Abrindo…',
      empty: 'Digite o código que você recebeu.', wrong: 'Esse código não confere. Confira e tente de novo.',
      expired: 'Esse código venceu ou não confere. Confira, ou peça um novo ao Henrique.', none: 'Não há nenhuma proposta aqui agora.',
      net: 'Não deu para carregar a proposta. Confira a conexão e tente de novo.', old: 'Este navegador não consegue abrir a proposta. Use um Chrome, Edge, Firefox ou Safari recente.',
      ended: 'Seu acesso terminou às {t}. Peça um novo código ao Henrique.',
      until: 'Acesso até {t}', proposal: 'Proposta', for: 'Preparada para', by: 'Henrique Rocha · Desenvolvedor Roblox full-stack',
      invest: 'Investimento', item: 'Item', price: 'Valor', total: 'Total', included: 'Incluso', pay: 'Pagamento', valid: 'Esta proposta vale até {d}.',
      works: 'Trabalhos relacionados', cta: 'Vamos começar?', ctaLead: 'Me chama no Discord para acertarmos os detalhes.', ctaBtn: 'Falar no Discord',
      terms: 'Os projetos seguem os meus', termsLink: 'Termos de Serviço', foot: 'Esta página é privada e foi compartilhada só com você. Não repasse o link nem o código.'
    }
  };
  var lang = 'en', file = null, fileUrl = null, skew = 0, until = 0, ticker = 0, busy = false;
  var gate = document.querySelector('.gate'), form = document.querySelector('.gate__form'), input = document.getElementById('code');
  var go = document.querySelector('.gate__go'), msg = document.querySelector('.gate__msg'), doc = document.querySelector('.doc');
  var barTime = document.querySelector('.pbar__time');

  function t(k, v) { var s = T[lang][k] || T.en[k] || ''; return v ? s.replace(/\{(\w)\}/g, function (_, n) { return v[n]; }) : s; }
  function now() { return Date.now() + skew; }                // a hora do servidor (o relógio do computador corrigido)
  function clock(ms) { return new Date(ms - skew).toLocaleTimeString(lang === 'pt' ? 'pt-BR' : [], { hour: '2-digit', minute: '2-digit' }); }
  function say(k, v) { msg.textContent = k ? t(k, v) : ''; msg.classList.toggle('is-on', !!k); }
  function words() {
    document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en';
    document.title = (lang === 'pt' ? 'Proposta privada' : 'Private proposal') + ' — Henrique Rocha';
    [].forEach.call(document.querySelectorAll('[data-t]'), function (e) { e.textContent = t(e.getAttribute('data-t')); });
  }

  // o arquivo da proposta de agora (o ponteiro diz qual) e a hora do servidor (o cabeçalho Date da resposta)
  function fetchFile() {
    return fetch(POINTER + '?t=' + Date.now(), { cache: 'no-store' }).then(function (res) {
      var d = Date.parse(res.headers.get('Date') || '');
      if (d > 0) skew = d - Date.now();
      if (res.status === 404) return { f: null };
      if (!res.ok) throw new Error('net');
      return res.json();
    }).then(function (p) {
      var f = p && typeof p.f === 'string' && /^\/w\/proposta-[a-z0-9]+\.json$/.test(p.f) ? p.f : null;
      if (!f) { file = null; fileUrl = null; return null; }
      if (f === fileUrl && file) return file;
      return fetch(f).then(function (res) { if (!res.ok) throw new Error('net'); return res.json(); }).then(function (data) {
        file = data; fileUrl = f; lang = data.lang === 'pt' ? 'pt' : 'en'; words(); return file;
      });
    });
  }

  function tryCode(raw) {
    if (busy) return;
    var code = L.norm(raw);
    if (!code) { say('empty'); input.focus(); return; }
    if (!(window.crypto && crypto.subtle)) { say('old'); return; }
    busy = true; go.disabled = true; go.textContent = t('opening'); say('');
    fetchFile().then(function (f) {
      if (!f) { var e = new Error('none'); e.why = 'none'; throw e; }
      return L.open(f, code, now());
    }).then(function (got) {
      input.value = '';
      show(got.data, got.until);
    }, function (err) {
      var why = err && err.why || 'net';
      say(why === 'old' ? 'old' : why === 'none' ? 'none' : why === 'expired' ? 'expired' : why === 'wrong' ? 'wrong' : 'net');
      input.select();
    }).then(function () { busy = false; go.disabled = false; go.textContent = t('open'); });
  }

  // ---- a proposta na tela ----
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  // o texto que o dono escreveu: parágrafos separados por uma linha em branco; linhas que começam com "- " viram lista
  function rich(text, into) {
    String(text || '').replace(/\r/g, '').split(/\n\s*\n/).forEach(function (block) {
      var lines = block.split('\n').map(function (s) { return s.trim(); }).filter(Boolean), ul = null, p = null;
      lines.forEach(function (line) {
        var m = /^[-•*]\s+(.*)$/.exec(line);
        if (m) { p = null; if (!ul) { ul = el('ul'); into.appendChild(ul); } ul.appendChild(el('li', null, m[1])); return; }
        ul = null;
        if (!p) { p = el('p'); into.appendChild(p); } else p.appendChild(document.createElement('br'));
        p.appendChild(document.createTextNode(line));
      });
    });
  }
  function money(n, cur) {
    if (typeof n !== 'number' || !isFinite(n)) return '';
    var loc = lang === 'pt' ? 'pt-BR' : 'en-US';
    if (cur === 'ROBUX') return new Intl.NumberFormat(loc, { maximumFractionDigits: 0 }).format(n) + ' Robux';
    try { return new Intl.NumberFormat(loc, { style: 'currency', currency: cur || 'USD', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n); }
    catch (e) { return n.toFixed(2); }
  }
  function dayText(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); if (!m) return '';
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)).toLocaleDateString(lang === 'pt' ? 'pt-BR' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  function monthText(iso) {
    var m = /^(\d{4})-(\d{2})/.exec(iso || ''); if (!m) return '';
    return new Date(Date.UTC(+m[1], +m[2] - 1, 15)).toLocaleDateString(lang === 'pt' ? 'pt-BR' : 'en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  function show(p, end) {
    lang = p.lang === 'pt' ? 'pt' : lang; words();
    doc.textContent = '';
    // a abertura
    var hero = el('header', 'doc__hero');
    hero.appendChild(el('p', 'doc__eyebrow', t('proposal') + (monthText(p.made) ? ' · ' + monthText(p.made) : '')));
    hero.appendChild(el('h1', 'doc__title', p.title || t('proposal')));
    if (p.client) { var who = el('p', 'doc__for'); who.appendChild(el('span', null, t('for') + ' ')); who.appendChild(el('strong', null, p.client)); hero.appendChild(who); }
    hero.appendChild(el('p', 'doc__by', t('by')));
    doc.appendChild(hero);
    if (p.intro) { var intro = el('div', 'doc__intro'); rich(p.intro, intro); doc.appendChild(intro); }
    // as seções, numeradas
    var n = 0;
    (p.sections || []).forEach(function (s) {
      if (!s || (!s.h && !s.t)) return;
      n++;
      var sec = el('section', 'doc__sec'), head = el('h2', 'doc__h');
      head.appendChild(el('span', 'doc__n', (n < 10 ? '0' : '') + n));
      head.appendChild(document.createTextNode(s.h || ''));
      sec.appendChild(head);
      var body = el('div', 'doc__body'); rich(s.t, body); sec.appendChild(body);
      doc.appendChild(sec);
    });
    // o investimento
    var items = (p.items || []).filter(function (it) { return it && (it.name || typeof it.price === 'number'); });
    if (items.length || p.pay || p.valid) {
      var inv = el('section', 'doc__sec doc__invest'), h = el('h2', 'doc__h');
      n++; h.appendChild(el('span', 'doc__n', (n < 10 ? '0' : '') + n)); h.appendChild(document.createTextNode(t('invest')));
      inv.appendChild(h);
      if (items.length) {
        var table = el('table', 'doc__table'), thead = el('thead'), hr = el('tr'), tb = el('tbody'), sum = 0, priced = 0;
        hr.appendChild(el('th', null, t('item'))); var thp = el('th', 'is-num', t('price')); hr.appendChild(thp); thead.appendChild(hr); table.appendChild(thead);
        items.forEach(function (it) {
          var tr = el('tr'), td = el('td'), tp = el('td', 'is-num');
          td.appendChild(el('span', 'doc__item', it.name || ''));
          if (it.desc) td.appendChild(el('span', 'doc__desc', it.desc));
          if (typeof it.price === 'number') { tp.textContent = money(it.price, p.currency); sum += it.price; priced++; }
          else { tp.textContent = t('included'); tp.classList.add('is-soft'); }
          tr.appendChild(td); tr.appendChild(tp); tb.appendChild(tr);
        });
        table.appendChild(tb);
        if (priced > 1) {
          var tf = el('tfoot'), fr = el('tr'); fr.appendChild(el('td', null, t('total'))); fr.appendChild(el('td', 'is-num', money(sum, p.currency))); tf.appendChild(fr); table.appendChild(tf);
        }
        var wrap = el('div', 'doc__tablewrap'); wrap.appendChild(table); inv.appendChild(wrap);
      }
      if (p.pay) { var pay = el('div', 'doc__pay'); pay.appendChild(el('h3', null, t('pay'))); rich(p.pay, pay); inv.appendChild(pay); }
      if (dayText(p.valid)) inv.appendChild(el('p', 'doc__valid', t('valid', { d: dayText(p.valid) })));
      doc.appendChild(inv);
    }
    // os trabalhos de referência (do portfólio do site: a foto, a área e o link)
    var works = (p.works || []).filter(function (w) { return w && /^[A-Za-z0-9_-]{4,40}$/.test(w.id || ''); });
    if (works.length) {
      var ws = el('section', 'doc__sec doc__works'), wh = el('h2', 'doc__h'), list = el('ul', 'doc__cards');
      n++; wh.appendChild(el('span', 'doc__n', (n < 10 ? '0' : '') + n)); wh.appendChild(document.createTextNode(t('works')));
      ws.appendChild(wh);
      works.forEach(function (w) {
        var li = el('li', 'doc__card'), a = el('a'); a.href = '/w/' + w.id; a.target = '_blank'; a.rel = 'noopener';
        if (/^media\/[\w.-]+\.(?:webp|png|jpe?g|gif)$/i.test(w.img || '')) {
          var img = el('img'); img.src = '/' + w.img; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
          img.addEventListener('error', function () { img.remove(); a.classList.add('is-bare'); });
          a.appendChild(img);
        } else a.classList.add('is-bare');
        var cap = el('span', 'doc__cap');
        cap.appendChild(el('strong', null, w.title || w.cat || '')); if (w.title && w.cat) cap.appendChild(el('span', null, w.cat));
        a.appendChild(cap); li.appendChild(a); list.appendChild(li);
      });
      ws.appendChild(list); doc.appendChild(ws);
    }
    // o convite
    var cta = el('section', 'doc__cta');
    cta.appendChild(el('h2', 'doc__ctatitle', t('cta')));
    cta.appendChild(el('p', null, t('ctaLead')));
    var btn = el('a', 'doc__btn', t('ctaBtn')); btn.href = DISCORD; btn.target = '_blank'; btn.rel = 'noopener'; cta.appendChild(btn);
    var terms = el('p', 'doc__terms', t('terms') + ' '), tl = el('a', null, t('termsLink')); tl.href = '/termos/'; tl.target = '_blank'; tl.rel = 'noopener';
    terms.appendChild(tl); terms.appendChild(document.createTextNode('.')); cta.appendChild(terms);
    doc.appendChild(cta);
    doc.appendChild(el('p', 'doc__foot', t('foot')));

    gate.hidden = true; doc.hidden = false;
    until = end; tick();
    clearInterval(ticker); ticker = setInterval(tick, 15000);
    window.scrollTo(0, 0);
    var first = doc.querySelector('.doc__title'); first.tabIndex = -1; first.focus({ preventScroll: true });
  }
  // a barra de cima: até quando o acesso vale; vencido, a proposta sai da tela e o campo do código volta
  function tick() {
    if (!until) return;
    if (now() >= until) { end(); return; }
    barTime.hidden = false; barTime.textContent = t('until', { t: clock(until) });
  }
  function end() {
    var at = until; until = 0; clearInterval(ticker);
    doc.textContent = ''; doc.hidden = true; barTime.hidden = true;
    gate.hidden = false; say('ended', { t: clock(at) }); input.focus();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });     // o computador dormiu: confere na volta

  // ---- o começo ----
  input.addEventListener('input', function () {          // XXXX-XXXX-XXXX enquanto digita
    var v = L.pretty(L.norm(input.value).slice(0, L.LEN));
    if (v !== input.value) input.value = v;
  });
  form.addEventListener('submit', function (e) { e.preventDefault(); tryCode(input.value); });
  function linkCode() {                                   // o código do link (depois do #), que sai da barra de endereço
    var c = ''; try { c = decodeURIComponent(location.hash.slice(1)); } catch (e) {}
    if (c) history.replaceState(null, '', location.pathname + location.search);
    return c;
  }
  var fromLink = linkCode();
  // outro link com código, com a página já aberta (o navegador só troca o # e não recarrega)
  window.addEventListener('hashchange', function () { var c = linkCode(); if (c && doc.hidden) { input.value = L.pretty(L.norm(c)); tryCode(c); } });
  fetchFile().then(function (f) {
    if (!f) { say('none'); input.disabled = true; go.disabled = true; return; }
    if (fromLink) { input.value = L.pretty(L.norm(fromLink)); tryCode(fromLink); }
    else input.focus();
  }, function () { say('net'); if (fromLink) input.value = L.pretty(L.norm(fromLink)); });
})();
