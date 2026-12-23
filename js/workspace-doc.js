// O editor de documentos da área de trabalho: uma página feita de blocos (texto, títulos, listas, itens de marcar, citação,
// linha e imagem), como no Notion. Cada bloco é { id, t: tipo, x: texto, d: marcado, r: id da referência (imagem) }.
//   WSDoc.merge(base, mine, theirs)   junta duas versões do mesmo documento, bloco por bloco (duas pessoas escrevendo)
//   WSDoc.equal(a, b)                  a mesma lista de blocos?
//   WSDoc.parse(texto)                 texto colado (Markdown simples) em blocos;   WSDoc.text(blocos)   o contrário
//   WSDoc.rich(el, texto)              escreve o texto com **negrito**, *itálico*, `código` e links, sem usar HTML
//   WSDoc.view(texto)                  o texto pronto para ler, com títulos e listas
//   WSDoc.editor(opções)               o editor: { el, load(blocos), blocks(), remote(blocos juntados), focus() }
(function () {
  'use strict';
  const TYPES = [
    ['p', 'Texto', ''], ['h1', 'Título grande', '#'], ['h2', 'Título', '##'], ['h3', 'Título pequeno', '###'], ['check', 'Item de marcar', '[]'], ['ul', 'Lista', '-'],
    ['ol', 'Lista numerada', '1.'], ['quote', 'Citação', '>'], ['hr', 'Linha', '---'], ['img', 'Imagem', '']
  ];
  const LIST = { ul: 1, ol: 1, check: 1 };
  const uid = () => crypto.randomUUID().slice(0, 13);
  const same = (a, b) => !!a && !!b && a.t === b.t && a.x === b.x && !!a.d === !!b.d && (a.r || '') === (b.r || '');
  const equal = (a, b) => a.length === b.length && a.every((x, i) => x.id === b[i].id && same(x, b[i]));      // o banco guarda os campos noutra ordem: comparar o JSON não serve
  const block = (t, x, more) => ({ id: uid(), t, x: x || '', ...more });

  // ---------- Juntar duas versões ----------
  // Um texto que os dois lados mudaram: se mexeram em pedaços diferentes, as duas mudanças entram; se foi no mesmo lugar, null.
  function mergeText(b, m, t) {
    const span = (o) => { let i = 0, e = 0; while (i < b.length && i < o.length && b[i] === o[i]) i++; while (e < b.length - i && e < o.length - i && b[b.length - 1 - e] === o[o.length - 1 - e]) e++; return { from: i, to: b.length - e, put: o.slice(i, o.length - e) }; };
    if (m === t) return m; const x = span(m), y = span(t), [p, q] = x.from <= y.from ? [x, y] : [y, x];
    return p.to < q.from ? b.slice(0, p.from) + p.put + b.slice(p.to, q.from) + q.put + b.slice(q.to) : null;
  }
  // base: a última versão que esta página gravou ou recebeu; mine: a daqui; theirs: a que está no banco. O que só um lado
  // mudou vale. No bloco que os dois mudaram, cada coisa (o tipo, o marcado, o texto) vem de quem a mudou; o mesmo pedaço de
  // texto mudado pelos dois fica daqui, com o do outro logo embaixo (nada se perde calado).
  function merge(base, mine, theirs) {
    const B = new Map(base.map((b) => [b.id, b])), M = new Map(mine.map((b) => [b.id, b])), T = new Map(theirs.map((b) => [b.id, b]));
    // o outro lado mudou a ordem dos blocos que já existiam? Então vale a dele; senão, a daqui
    const moved = base.filter((b) => T.has(b.id)).map((b) => b.id).join() !== theirs.filter((b) => B.has(b.id)).map((b) => b.id).join();
    const lead = moved ? theirs : mine, other = moved ? mine : theirs, L = moved ? T : M, out = [];
    function both(b, m, t) {
      if (!b) return m.x === t.x || !t.x ? [m] : [m, { ...t, id: uid() }];       // o mesmo bloco novo dos dois lados (uma gravação cuja resposta se perdeu)
      const pick = (f) => m[f] === b[f] ? t[f] : m[f], k = { id: m.id, t: pick('t'), x: m.x }; let extra = null;
      if (m.x === b.x) k.x = t.x; else if (t.x !== b.x && t.x !== m.x) { const j = mergeText(b.x, m.x, t.x); if (j !== null) k.x = j; else if (t.x) extra = { ...t, id: uid() }; }
      if (pick('d')) k.d = true; if (pick('r')) k.r = pick('r');
      return extra ? [k, extra] : [k];
    }
    function put(id) {
      const b = B.get(id), m = M.get(id), t = T.get(id);
      if (m && t) return b && same(b, m) ? [t] : b && same(b, t) ? [m] : both(b, m, t);
      const one = m || t; return !b || !same(b, one) ? [one] : [];                 // criado de um lado só, ou apagado num e mudado no outro: fica
    }
    lead.forEach((b) => out.push(...put(b.id)));
    // o que só o outro lado tem entra depois do bloco que vinha antes dele lá
    other.forEach((b, i) => {
      if (L.has(b.id)) return; const add = put(b.id); let at = -1; if (!add.length) return;
      for (let k = i - 1; k >= 0 && at < 0; k--) at = out.findIndex((o) => o.id === other[k].id);
      out.splice(at + 1, 0, ...add);
    });
    return out;
  }

  // ---------- Texto simples ----------
  function parse(text) {
    return String(text).replace(/\r/g, '').split('\n').filter((l) => l.trim()).map((l) => {
      let m;
      if (/^\s*(---+|\*\*\*+)\s*$/.test(l)) return block('hr');
      if ((m = /^\s*(#{1,6})\s+(.*)$/.exec(l))) return block('h' + Math.min(3, m[1].length), m[2]);
      if ((m = /^\s*(?:[-*]\s+)?\[([ xX]?)\]\s+(.*)$/.exec(l))) return block('check', m[2], /x/i.test(m[1]) ? { d: true } : {});
      if ((m = /^\s*[-*•]\s+(.*)$/.exec(l))) return block('ul', m[1]);
      if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(l))) return block('ol', m[1]);
      if ((m = /^\s*>\s?(.*)$/.exec(l))) return block('quote', m[1]);
      return block('p', l.trim());
    });
  }
  function text(blocks) {
    let n = 0;
    return blocks.map((b) => {
      n = b.t === 'ol' ? n + 1 : 0;
      return ({ h1: '# ', h2: '## ', h3: '### ', ul: '- ', ol: n + '. ', quote: '> ', check: b.d ? '- [x] ' : '- [ ] ' }[b.t] || '') + (b.t === 'hr' ? '---' : b.t === 'img' ? '[imagem] ' + b.x : b.x);
    }).join('\n');
  }

  // As marcas dentro do texto viram elementos, sempre com o texto como texto (nunca HTML). Cada pedaço lembra onde começa no
  // texto original (at), para o clique cair na letra certa quando o bloco volta a mostrar as marcas.
  const MARK = /\*\*([^*\n]+)\*\*|\*([^*\s][^*\n]*)\*|`([^`\n]+)`|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]])/g;
  const at = new WeakMap();
  function rich(el, s) {
    const add = (to, x, pos) => { const n = document.createTextNode(x); at.set(n, pos); to.appendChild(n); };
    el.textContent = ''; let last = 0, marked = false, m;
    MARK.lastIndex = 0;
    while ((m = MARK.exec(s))) {
      if (m.index > last) add(el, s.slice(last, m.index), last);
      const href = m[5] || m[6], e = document.createElement(href ? 'a' : m[1] ? 'strong' : m[2] ? 'em' : 'code');
      if (href) { e.href = href; e.target = '_blank'; e.rel = 'noopener noreferrer'; }
      add(e, m[1] || m[2] || m[3] || m[4] || m[6], m.index + (m[1] ? 2 : m[6] ? 0 : 1));
      el.appendChild(e); last = m.index + m[0].length; marked = true;
    }
    if (last < s.length) add(el, s.slice(last), last);
    return marked;
  }

  // um texto com marcas simples (títulos, listas), só para ler
  function view(s) {
    const box = document.createElement('div'), nums = String(s).split('\n').filter((l) => l.trim()).map((l) => +(/^\s*(\d+)[.)]\s/.exec(l) || [])[1] || 1); box.className = 'rd'; let list = null;      // nums: o número que a pessoa escreveu
    parse(s).forEach((b, i, all) => {
      const kind = b.t === 'ol' ? 'ol' : LIST[b.t] ? 'ul' : '', head = b.t === 'p' && /:$/.test(b.x) && b.x.length < 90 && all[i + 1] && LIST[all[i + 1].t];      // "Tamanho de cada um:" antes de uma lista é o título dela
      if (kind) { if (!list || list.localName !== kind) { list = document.createElement(kind); if (kind === 'ol') list.start = nums[i]; box.appendChild(list); } } else list = null;
      const e = document.createElement(b.t === 'hr' ? 'hr' : kind ? 'li' : head || /^h/.test(b.t) ? 'h3' : b.t === 'quote' ? 'blockquote' : 'p'); if (b.t !== 'hr') rich(e, b.x); if (b.d) e.prepend('✓ '); (list || box).appendChild(e);
    });
    return box;
  }

  // ---------- O editor ----------
  // opts: change(blocos) a cada mudança; image(arquivo) envia e devolve a promessa do id da referência; pickImage() pede um
  // arquivo e devolve a mesma promessa; picture(id, bloco) o elemento da imagem; icon(nome) um ícone
  function editor(opts) {
    let list = [], rows = new Map(), menu = null, undo = [], redo = [], lastSnap = 0;
    const el = document.createElement('div'); el.className = 'doc__blocks';
    const idx = (id) => list.findIndex((b) => b.id === id);
    const clone = () => list.map((b) => ({ ...b }));
    const body = (id) => { const r = rows.get(id); return r && r.querySelector('.blk__x'); };

    function snap(force) { const now = Date.now(); if (force || now - lastSnap > 700) { undo.push(clone()); if (undo.length > 120) undo.shift(); redo = []; } lastSnap = now; }
    function changed() { opts.change(clone()); }
    function caret() {
      const s = getSelection(), x = s.rangeCount && s.focusNode && (s.focusNode.nodeType === 1 ? s.focusNode : s.focusNode.parentNode).closest('.blk__x');
      if (!x || !el.contains(x)) return null;
      const r = s.getRangeAt(0), pre = document.createRange(); pre.selectNodeContents(x); pre.setEnd(r.startContainer, r.startOffset);
      const from = pre.toString().length; return { id: x.closest('.blk').dataset.id, from, to: from + r.toString().length };
    }
    function put(id, pos) {
      const x = body(id); if (!x) { const r = rows.get(id); if (r) r.querySelector('.blk__menu').focus(); return; }
      x.focus();
      const n = x.firstChild, r = document.createRange(), len = x.textContent.length; pos = Math.max(0, Math.min(pos === undefined ? len : pos, len));
      if (n && n.nodeType === 3) r.setStart(n, Math.min(pos, n.length)); else r.selectNodeContents(x);
      r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }

    // a linha de um bloco: refeita só quando o tipo muda; o texto do bloco em que se escreve nunca é mexido por fora
    function paint() {
      let n = 0; const keep = new Set();
      list.forEach((b, i) => {
        keep.add(b.id); n = b.t === 'ol' ? n + 1 : 0;
        let r = rows.get(b.id);
        if (!r || r.dataset.t !== b.t || r.dataset.r !== (b.r || '')) { const nr = make(b); if (r) r.replaceWith(nr); rows.set(b.id, r = nr); }
        const x = r.querySelector('.blk__x');
        if (x) { if (x !== document.activeElement) rich(x, b.x); else if (x.textContent !== b.x) x.textContent = b.x; }
        if (b.t === 'check') { r.querySelector('.blk__check').checked = !!b.d; r.classList.toggle('is-done', !!b.d); }
        if (b.t === 'ol') r.querySelector('.blk__mark').textContent = n + '.';
        if (el.children[i] !== r) el.insertBefore(r, el.children[i] || null);
      });
      rows.forEach((r, id) => { if (!keep.has(id)) { r.remove(); rows.delete(id); } });
      el.classList.toggle('is-blank', list.length === 1 && list[0].t === 'p' && !list[0].x);
    }
    function make(b) {
      const r = document.createElement('div'); r.className = 'blk blk--' + b.t; r.dataset.id = b.id; r.dataset.t = b.t; r.dataset.r = b.r || '';
      const m = document.createElement('button'); m.type = 'button'; m.className = 'blk__menu'; m.setAttribute('aria-label', 'Opções do bloco'); m.appendChild(opts.icon('grip'));
      m.addEventListener('click', () => openMenu(b.id, m)); r.appendChild(m);
      if (b.t === 'check') { const c = document.createElement('input'); c.type = 'checkbox'; c.className = 'blk__check'; c.setAttribute('aria-label', 'Feito'); c.addEventListener('change', () => { snap(true); const k = list[idx(b.id)]; if (c.checked) k.d = true; else delete k.d; paint(); changed(); }); const l = document.createElement('label'); l.className = 'hit'; l.appendChild(c); r.appendChild(l); }
      if (b.t === 'ul' || b.t === 'ol') { const k = document.createElement('span'); k.className = 'blk__mark'; k.textContent = '•'; k.setAttribute('aria-hidden', 'true'); r.appendChild(k); }
      if (b.t === 'hr') { r.appendChild(document.createElement('hr')); return r; }
      if (b.t === 'img') r.appendChild(opts.picture(b.r, b));
      const x = document.createElement('div'); x.className = 'blk__x'; x.setAttribute('role', 'textbox'); x.setAttribute('aria-multiline', 'true'); x.setAttribute('aria-label', (TYPES.find((k) => k[0] === b.t) || TYPES[0])[1]);      // um tipo que esta versão não conhece aparece como texto
       x.spellcheck = true;
      x.contentEditable = 'plaintext-only'; if (x.contentEditable !== 'plaintext-only') x.contentEditable = 'true';
      if (b.t === 'img') x.dataset.hint = 'Legenda';
      r.appendChild(x); return r;
    }

    // clicar num bloco com marcas mostra o texto com elas, com o cursor na mesma letra
    el.addEventListener('mousedown', (e) => {
      const x = e.target.closest('.blk__x'); if (!x || e.button || x === document.activeElement) return;
      if (e.target.closest('a')) { e.preventDefault(); return; }       // o clique no link abre o link
      if (!x.querySelector('strong, em, code, a')) return;
      const c = document.caretPositionFromPoint ? document.caretPositionFromPoint(e.clientX, e.clientY) : null, r = c ? null : document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
      const node = c ? c.offsetNode : r && r.startContainer, off = c ? c.offset : r ? r.startOffset : 0;
      e.preventDefault(); put(x.closest('.blk').dataset.id, at.has(node) ? at.get(node) + off : undefined);
    });
    el.addEventListener('focusin', (e) => { if (!e.target.classList.contains('blk__x')) return; const b = list[idx(e.target.closest('.blk').dataset.id)]; if (b && e.target.childElementCount) { e.target.textContent = b.x; } });
    el.addEventListener('focusout', (e) => { if (!e.target.classList.contains('blk__x')) return; const b = list[idx(e.target.closest('.blk').dataset.id)]; if (b) rich(e.target, b.x); setTimeout(() => { if (menu && menu.slash && !el.contains(document.activeElement)) closeMenu(); }, 0); });

    function setType(id, t, x) {
      const i = idx(id), b = list[i]; if (i < 0) return;
      if (t === 'img') { if (x !== undefined && b.x !== x) { snap(true); b.x = x; paint(); changed(); } opts.pickImage().then((ref) => { if (ref) addImage(id, ref); }); return; }
      if (t === 'hr' && x === undefined && b.x) { snap(true); const l = block('hr'); list.splice(i + 1, 0, l); if (!list[i + 2]) list.push(block('p')); paint(); put(list[i + 2].id, 0); changed(); return; }      // com texto no bloco, a linha entra embaixo
      snap(true); if (x !== undefined) b.x = x; b.t = t; if (t !== 'check') delete b.d; delete b.r;
      if (t === 'hr') { b.x = ''; if (!list[i + 1]) list.push(block('p')); }
      paint(); put(t === 'hr' ? list[i + 1].id : id, x === undefined ? undefined : 0); changed();
    }
    function addImage(id, ref) {
      snap(true); const i = idx(id), b = block('img', '', { r: ref });
      if (i >= 0 && list[i].t === 'p' && !list[i].x) list.splice(i, 1, b); else list.splice(i < 0 ? list.length : i + 1, 0, b);
      if (list[list.length - 1].t === 'img') list.push(block('p'));
      paint(); changed();
    }

    el.addEventListener('input', (e) => {
      const x = e.target.closest('.blk__x'); if (!x) return;
      const id = x.closest('.blk').dataset.id, b = list[idx(id)]; if (!b) return;
      if (x !== document.activeElement) { rich(x, b.x); return; }
      let v = x.textContent; if (v === '\n') v = '';
      snap(); b.x = v;
      if (!e.isComposing && b.t === 'p') {
        const m = /^(#{1,3}|[-*]|\[ ?\]|>|1[.)])[ \u00a0]/.exec(v), t = m && ({ '#': 'h1', '##': 'h2', '###': 'h3', '-': 'ul', '*': 'ul', '[]': 'check', '[ ]': 'check', '>': 'quote' }[m[1]] || 'ol');
        if (t) { setType(id, t, v.slice(m[0].length)); return; }
        if (v === '---') { setType(id, 'hr'); return; }
      }
      const s = /^\/([\wÀ-ÿ ]{0,20})$/.exec(v); if (s) openMenu(id, x, s[1]); else if (menu && menu.slash) closeMenu();
      el.classList.toggle('is-blank', list.length === 1 && b.t === 'p' && !v); changed();
    });

    function edge(up) {        // o cursor está na primeira (ou na última) linha do bloco?
      const s = getSelection(); if (!s.isCollapsed) return false;
      const x = document.activeElement, r = s.getRangeAt(0).getClientRects()[0], box = x.getBoundingClientRect();
      if (!r) return true; const lh = parseFloat(getComputedStyle(x).lineHeight) || 24;
      return up ? r.top - box.top < lh * 0.8 : box.bottom - r.bottom < lh * 0.8;
    }
    el.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && /^[zy]$/i.test(e.key)) {
        e.preventDefault(); const back = e.key.toLowerCase() === 'z' && !e.shiftKey, from = back ? undo : redo, to = back ? redo : undo; if (!from.length) return;
        const c = caret(), was = c ? idx(c.id) : 0; to.push(clone()); list = from.pop(); lastSnap = 0; closeMenu(); if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur(); paint();
        if (c && idx(c.id) >= 0) put(c.id, c.from); else put(list[Math.max(0, Math.min(was - 1, list.length - 1))].id); changed(); return;
      }
      if (e.isComposing || !e.target.classList.contains('blk__x')) return;
      if (menu && menu.slash && menu.key(e)) return;
      const c = caret(); if (!c) return; const i = idx(c.id), b = list[i]; if (!b) return;
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); move(b.id, e.key === 'ArrowUp' ? -1 : 1); put(b.id, c.from); return; }
      if (mod && e.key === 'Enter' && b.t === 'check') { e.preventDefault(); rows.get(b.id).querySelector('.blk__check').click(); return; }
      if (e.key === 'Enter' && !e.shiftKey && !mod) {
        e.preventDefault();
        if (LIST[b.t] && !b.x) { setType(b.id, 'p', ''); return; }
        snap(true); const nb = block(LIST[b.t] ? b.t : 'p', b.t === 'img' ? '' : b.x.slice(c.to)); if (b.t !== 'img') b.x = b.x.slice(0, c.from);
        if (c.from === 0 && nb.x) { nb.x = ''; b.x = b.x + document.activeElement.textContent.slice(c.to); list.splice(i, 0, nb); paint(); put(b.id, 0); }      // no começo: a linha nova entra em cima, e o bloco continua o mesmo
        else { document.activeElement.textContent = b.x; list.splice(i + 1, 0, nb); paint(); put(nb.id, 0); }
        changed(); return;
      }
      if (e.key === 'Backspace' && c.from === 0 && c.to === 0) {
        if (b.t !== 'p' && b.t !== 'img') { e.preventDefault(); setType(b.id, 'p', b.x); return; }
        const p = list[i - 1]; if (!p) return; e.preventDefault(); snap(true);
        if (p.t === 'hr' || (p.t === 'img' && b.x === '')) { list.splice(p.t === 'hr' ? i - 1 : i, 1); paint(); put(p.t === 'hr' ? b.id : p.id, p.t === 'hr' ? 0 : undefined); }
        else if (b.t === 'img') { put(p.id); }
        else { const len = p.x.length; p.x += b.x; list.splice(i, 1); paint(); put(p.id, len); }
        changed(); return;
      }
      const next = (by) => { let j = i + by; while (list[j] && !body(list[j].id)) j += by; return list[j]; };      // pula as linhas (---), que não têm texto
      if (e.key === 'ArrowUp' && next(-1) && edge(true)) { e.preventDefault(); put(next(-1).id); }
      if (e.key === 'ArrowDown' && next(1) && edge(false)) { e.preventDefault(); put(next(1).id, 0); }
    });
    el.addEventListener('beforeinput', (e) => { if (/^(format|history)/.test(e.inputType)) e.preventDefault(); });      // o desfazer é o daqui (Ctrl+Z, no keydown)
    el.addEventListener('paste', (e) => {
      const x = e.target.closest('.blk__x'); if (!x) return; const id = x.closest('.blk').dataset.id;
      const pics = [...e.clipboardData.files].filter((f) => /^image\//.test(f.type));
      if (pics.length) { e.preventDefault(); e.stopPropagation(); pics.forEach((f) => opts.image(f).then((ref) => { if (ref) addImage(id, ref); })); return; }
      const s = e.clipboardData.getData('text/plain').replace(/\r/g, ''), c = caret(); e.preventDefault(); if (!c || !s) return;
      const i = idx(id), b = list[i]; snap(true);
      const several = s.trim().includes('\n') ? parse(s) : null;
      if (!several) { b.x = b.x.slice(0, c.from) + s.replace(/\n/g, ' ') + b.x.slice(c.to); x.textContent = b.x; put(id, c.from + s.length); }
      else {
        const rest = b.x.slice(c.to); b.x = b.x.slice(0, c.from);
        if (!b.x && b.t === 'p') { list.splice(i, 1, ...several); } else { list.splice(i + 1, 0, ...several); }
        const end = several[several.length - 1]; if (rest) list.splice(idx(end.id) + 1, 0, block('p', rest));
        x.blur(); paint(); put(end.id);
      }
      changed();
    });

    function move(id, by) { const i = idx(id), j = i + by; if (i < 0 || j < 0 || j >= list.length) return; snap(true); list.splice(j, 0, list.splice(i, 1)[0]); const f = document.activeElement; if (f && el.contains(f)) f.blur(); paint(); changed(); }
    function drop(id) { const i = idx(id); snap(true); list.splice(i, 1); if (!list.length) list.push(block('p')); paint(); put(list[Math.max(0, i - 1)].id); changed(); }

    // o menu: por "/" num bloco vazio (com o que se digita filtrando), ou pelo botão do lado do bloco (com mover e apagar)
    function openMenu(id, anchor, query) {
      const slash = query !== undefined, norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      if (menu) closeMenu();
      const items = TYPES.filter((t) => !slash || norm(t[1]).includes(norm(query)) || t[0].startsWith(norm(query))).map((t) => ({ label: t[1], hint: t[2], run: () => setType(id, t[0], slash ? '' : undefined) }));
      if (!slash) items.push({ label: 'Mover para cima', sep: true, run: () => { move(id, -1); rows.get(id).querySelector('.blk__menu').focus(); } }, { label: 'Mover para baixo', run: () => { move(id, 1); rows.get(id).querySelector('.blk__menu').focus(); } }, { label: 'Apagar o bloco', bad: true, run: () => drop(id) });
      if (!items.length) return;
      const box = document.createElement('div'); box.className = 'pop'; box.setAttribute('role', 'menu'); let on = 0;
      const btns = items.map((it) => {
        const k = document.createElement('button'); k.type = 'button'; k.setAttribute('role', 'menuitem'); k.className = 'pop__it' + (it.sep ? ' is-sep' : '') + (it.bad ? ' is-bad' : ''); k.textContent = it.label;
        if (it.hint) { const s = document.createElement('kbd'); s.textContent = it.hint; k.appendChild(s); }
        k.addEventListener('mousedown', (e) => e.preventDefault()); k.addEventListener('click', () => { closeMenu(); it.run(); }); box.appendChild(k); return k;
      });
      const light = (i) => { on = (i + btns.length) % btns.length; btns.forEach((k, j) => k.classList.toggle('is-on', j === on)); btns[on].scrollIntoView({ block: 'nearest' }); if (!slash) btns[on].focus(); };
      const key = (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); light(on + (e.key === 'ArrowDown' ? 1 : -1)); return true; }
        if (e.key === 'Enter' && slash) { e.preventDefault(); btns[on].click(); return true; }
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); closeMenu(); if (!slash) anchor.focus(); return true; }
        return false;
      };
      if (!slash) box.addEventListener('keydown', key);
      const row = rows.get(id); row.appendChild(box);
      const r = row.getBoundingClientRect(); if (r.bottom + box.offsetHeight > innerHeight - 8 && r.top > box.offsetHeight) box.classList.add('is-up');
      const away = (e) => { if (!box.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) closeMenu(); };
      setTimeout(() => document.addEventListener('mousedown', away), 0);
      menu = { box, slash, key, off: () => document.removeEventListener('mousedown', away) }; light(0);
    }
    function closeMenu() { if (!menu) return; menu.box.remove(); menu.off(); menu = null; }

    // clicar no vazio embaixo do texto continua a escrever
    el.addEventListener('click', (e) => { if (e.target !== el) return; const l = list[list.length - 1]; if (l && l.t === 'p' && !l.x) put(l.id); else { snap(true); list.push(block('p')); paint(); put(list[list.length - 1].id); } });

    return {
      el, blocks: clone,
      load(blocks) { closeMenu(); list = blocks.length ? blocks.map((b) => ({ ...b })) : [block('p')]; undo = []; redo = []; paint(); },
      // o que chegou de outra pessoa, já junto com o daqui: o cursor continua na mesma letra
      remote(blocks) {
        const c = caret(), old = c && list[idx(c.id)].x; list = blocks.length ? blocks.map((b) => ({ ...b })) : [block('p')]; undo = []; redo = []; paint(); if (!c || idx(c.id) < 0) return;
        const x = list[idx(c.id)].x; let e = 0; while (e < old.length && e < x.length && old[old.length - 1 - e] === x[x.length - 1 - e]) e++;
        const to = c.from >= old.length - e && old !== x ? x.length - (old.length - c.from) : c.from, n = caret();      // o que entrou antes do cursor o empurra
        if (!n || n.id !== c.id || n.from !== to) put(c.id, to);
      },
      focus() { if (list.length) put(list[0].id, 0); }, close: closeMenu
    };
  }
  window.WSDoc = { merge, equal, parse, text, rich, view, editor };
})();
