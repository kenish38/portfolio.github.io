// ===== A área de trabalho do time (workspace/) =====
// Uma página privada para organizar os jogos com o time: tarefas, metas, referências (imagens, links e notas), documentos e
// as pessoas. Só entra quem tem um convite do dono; quem decide isso é o banco (tools/workspace/banco.sql), não esta página.
//   js/workspace-api.js   a conversa com o Supabase        js/workspace-demo.js   as mesmas funções, sem servidor
//   js/workspace-doc.js   o editor de documentos           css/workspace.css      o visual
//   js/workspace-tema.js  o tema de cada um (vem antes de tudo, para a página não piscar)
// Como funciona: tudo o que o time tem é baixado uma vez para S (uma lista por tabela), as mudanças dos outros chegam ao vivo
// (put e del) e as daqui aparecem na hora e são gravadas em seguida (save e add; se não der, voltam atrás com um aviso).
// A cada mudança, draw() refaz a tela a partir de S; o campo em que se escreve continua com o foco e o texto (swap).
// Segurança: esta página divide o endereço com o painel do dono (admin/), então nada escrito pelo time vira HTML: tudo entra
// como texto (h e WSDoc.rich), links só http(s), e a página proíbe HTML montado de texto (require-trusted-types-for).
(function () {
  'use strict';
  if (window.top !== window.self) { document.documentElement.textContent = ''; return; }      // nunca dentro de outro site

  const el = (id) => document.getElementById(id), app = el('app'), panel = el('panel'), panelIn = el('panel-in'), askBox = el('ask'), askIn = el('ask-in'), toasts = el('toasts');
  const STATUS = [['todo', 'A fazer'], ['doing', 'Fazendo'], ['review', 'Para revisar'], ['done', 'Feito']];
  // as funções que o perfil sugere (o time cria as suas; ficam no banco, em areas) e as cores para escolher
  const SUGGEST = [['Builder', '#c1b938'], ['Mapa', '#74c99b'], ['Modelador 3D', '#2bf8fd'], ['Scripter', '#b1e203'], ['UI', '#48c0ff'], ['VFX', '#e861d2'], ['Animador', '#9c8afe'], ['Som', '#ffd486'], ['Game designer', '#ffaacb'], ['Divulgação', '#f9950a']];
  const COLORS = ['#ff616e', '#f9950a', '#ffd486', '#c1b938', '#b1e203', '#74c99b', '#2bf8fd', '#48c0ff', '#9c8afe', '#e861d2', '#ffaacb', '#f3f2ef'];
  const PRIO = ['Normal', 'Alta', 'Urgente'];
  const TABS = [['geral', 'Visão geral', 'grid'], ['tarefas', 'Tarefas', 'tasks'], ['novidades', 'Atualizações', 'bolt'], ['sugestoes', 'Sugestões', 'idea'], ['refs', 'Referências', 'image'], ['docs', 'Documentos', 'note'], ['metas', 'Metas', 'target']];
  // a cor de cada projeto é escolhida no Editar (fica em projects.icon); os mais antigos têm ali um desenho, e a cor sai dele. A
  // de cada situação é a mesma no quadro, na lista e na barra do jogo
  const HUES = { '🎮': '#9c8afe', '🏝️': '#3fd6c6', '🏰': '#ffd486', '🏎️': '#ff616e', '🧟': '#74c99b', '🤖': '#48c0ff', '⚔️': '#f9950a', '👻': '#c9b8ff', '🍔': '#ffb054', '🚀': '#ff8a5c', '🐾': '#ffaacb', '⚽': '#9ad7a8', '🌋': '#ff7a4a', '🏙️': '#6aa8ff', '🧩': '#e861d2', '💎': '#2bf8fd' };
  const TONE = { todo: '#9fb2d8', doing: '#f9c56b', review: '#b9a8ff', done: '#84dfa6' }, tint = (p) => (p && (/^#[0-9a-f]{6}$/i.test(p.icon) ? p.icon : HUES[p.icon])) || '#8fb0ff';
  const TABLES = ['members', 'areas', 'projects', 'goals', 'tasks', 'checks', 'refs', 'docs', 'comments', 'news', 'meetings', 'votes'];
  const S = {}; TABLES.forEach((t) => { S[t] = new Map(); });
  let api = null, me = null, ready = false, online = true, dragging = null, composing = false, pressing = false, swapping = false, late = false, queued = 0, uploads = [], invites = null, editing = '', docView = null, backTo = null;
  const unsaved = new Set();          // documentos já fechados que ainda não conseguiram gravar
  const ui = { view: innerWidth < 760 ? 'list' : 'board', group: 'status', cal: '', day: '', feed: '', feedDays: 10, who: '', area: '', late: false, q: '', tag: '', side: false, doneAll: false, full: new Set() };
  try { const v = localStorage.getItem('hr-workspace-view'); if (/^(list|board|cal)$/.test(v)) ui.view = v; const g = localStorage.getItem('hr-workspace-group'); if (/^(status|area|who|due)$/.test(g)) ui.group = g; } catch (e) {}

  // ---------- Peças ----------
  const NS = 'http://www.w3.org/2000/svg';
  const PATHS = {
    home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', bolt: 'M13 3L5 13.500h6L10 21l9-11h-6.500z', search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20', team: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.4M18 14.4c2.100.7 3.5 2.700 3.5 5.600',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12.500l4.500 4.500L19 7.500', menu: 'M4 7h16M4 12h16M4 17h16', out: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
    more: 'M5 12h.01M12 12h.01M19 12h.01', grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1-1', image: 'M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M15 9h.01',
    note: 'M5 4h14v11l-5 5H5zM14 20v-5h5M8 8.500h8M8 12h5', chat: 'M4 5h16v11H9l-5 4z', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', board: 'M4 4h4.500v16H4zM10 4h4.500v11H10zM16 4h4v7h-4z', left: 'M14.500 5l-7 7 7 7', right: 'M9.500 5l7 7-7 7', down: 'M12 4v12M6.500 11l5.500 5.500 5.500-5.500M5 20h14', flag: 'M6 21V4h11l-2 4 2 4H6', play: 'M7 4.500v15l12-7.500z', send: 'M4 12l16-8-5 16-4-6zM11 14l9-10', people: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c0-3.600 2.900-6 6.500-6s6.500 2.400 6.500 6M17 8h5M19.500 5.500v5', layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2',
    grid: 'M4 4h7v8H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 14h7v6H4z', tasks: 'M4 4h16v16H4zM8 12l3 3 5-6', theme: 'M12 3a9 9 0 1 0 0 18c1.500 0 2.200-1.100 1.700-2.300-.6-1.500.4-2.900 2-2.900H18a3 3 0 0 0 3-3C21 7.300 17 3 12 3zM7.500 11.500h.01M10 7.500h.01M14.800 7.700h.01', idea: 'M9.500 18h5M10.500 21h3M12 3a6 6 0 0 0-3.700 10.700c.7.600 1.100 1.300 1.200 2.300h5c.1-1 .5-1.700 1.200-2.300A6 6 0 0 0 12 3z', target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 15.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z', mega: 'M4 10v4h3l9 5V5l-9 5zM19 9.500a4 4 0 0 1 0 5', sift: 'M4 6h16M7 12h10M10 18h4'
  };
  function icon(name) {
    const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i i--' + name); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', PATHS[name]); s.appendChild(p); return s;
  }
  const PROPS = { value: 1, checked: 1, disabled: 1, draggable: 1, multiple: 1, hidden: 1, selected: 1 };
  // h('button.btn', { onclick, 'aria-label': ... }, filhos...): um elemento; textos entram sempre como texto
  function h(sel, props, ...kids) {
    const [tag, ...cls] = sel.split('.'), e = document.createElement(tag || 'div'), after = [];
    if (cls.length) e.className = cls.join(' ');
    for (const k in props || {}) {
      const v = props[k]; if (v === null || v === undefined || (v === false && !PROPS[k])) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'hue') e.style.setProperty('--hue', v); else if (k === 'fill') e.style.setProperty('--fill', v);
      else if (k === 'class') e.classList.add(...String(v).split(' ').filter(Boolean)); else if (PROPS[k]) after.push([k, v]); else e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat(9).forEach((c) => { if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : String(c)); });
    after.forEach(([k, v]) => { e[k] = v; });
    return e;
  }
  // data-k: o nome do elemento, para o foco voltar a ele quando a tela é refeita (ver swap)
  const btn = (label, fn, cls, ic, more) => h('button.btn' + (cls || ''), { type: 'button', onclick: fn, 'data-k': 'b-' + label, ...more }, ic && icon(ic), h('span', null, label));
  const mini = (label, ic, fn, more) => h('button.mini', { type: 'button', 'aria-label': label, title: label, onclick: fn, 'data-k': 'm-' + label, ...more }, icon(ic));
  function web(u) { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; } }
  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
  function out(u, ...kids) { return h('a', { href: web(u), target: '_blank', rel: 'noopener noreferrer' }, ...kids); }

  const many = (n, one, more) => n + ' ' + (n === 1 ? one : more);

  // ---------- Datas ----------
  const pad = (n) => ('0' + n).slice(-2), iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => iso(new Date()), toDate = (s) => { const p = s.split('-'); return new Date(+p[0], p[1] - 1, +p[2]); };
  const daysTo = (s) => Math.round((toDate(s) - toDate(today())) / 864e5);
  function dueText(s) {
    const n = daysTo(s); if (n === 0) return 'hoje'; if (n === 1) return 'amanhã'; if (n === -1) return 'ontem';
    const d = toDate(s); return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', ...(Math.abs(n) > 200 ? { year: 'numeric' } : {}) }).replace('.', '');
  }
  const REL = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto', style: 'short' }), CLOCK = { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
  const when = (at) => new Date(at).toLocaleString('pt-BR', CLOCK).replace('.', '');        // o dia e a hora, no fuso de quem lê
  function ago(ts) {
    const s = (new Date(ts) - Date.now()) / 1000; if (s > -60) return 'agora';
    if (s > -3600) return REL.format(Math.round(s / 60), 'minute'); if (s > -86400) return REL.format(Math.round(s / 3600), 'hour'); if (s > -2592000) return REL.format(Math.round(s / 86400), 'day');
    return new Date(ts).toLocaleDateString('pt-BR');
  }

  // ---------- Os dados ----------
  const keyOf = (tb, r) => tb === 'members' ? r.user_id : r.id;
  const parentGone = (r) => r.project_id && (!S.projects.get(r.project_id) || S.projects.get(r.project_id).deleted_at);
  const byPos = (a, b) => (a.position - b.position) || (a.created_at < b.created_at ? -1 : 1);
  function rows(tb, test) { const o = []; S[tb].forEach((r) => { if (!r.deleted_at && (!test || test(r))) o.push(r); }); return tb === 'members' || tb === 'areas' ? o.sort((a, b) => a.name.localeCompare(b.name)) : tb === 'comments' || tb === 'news' || tb === 'votes' || tb === 'meetings' ? o.sort((a, b) => a.created_at < b.created_at ? -1 : 1) : o.sort(byPos); }
  // O que muitas linhas da tela perguntam igual (os itens e as mensagens de cada tarefa) é contado uma vez e guardado até a
  // próxima mudança: draw() esvazia. kidsOf('checks', 'task_id', id): os itens daquela tarefa, na ordem.
  let memo = new Map(); const once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); }, NONE = [];
  const kidsOf = (tb, key, id) => once(tb + key, () => { const m = new Map(); rows(tb).forEach((r) => { const k = r[key]; if (k) { const l = m.get(k); if (l) l.push(r); else m.set(k, [r]); } }); return m; }).get(id) || NONE;
  const nextPos = (list) => list.reduce((m, r) => Math.max(m, Number.isFinite(r.position) ? r.position : 0), 0) + 1024;
  const who = (id) => { const m = S.members.get(id); return m ? m.name : 'alguém'; };
  const owner = () => me.role === 'owner';
  const get = (tb, id) => { const r = S[tb].get(id); return r && !r.deleted_at ? r : null; };

  // Cada linha tem uma fila: as gravações dela vão uma de cada vez, na ordem, e o que ainda não foi gravado continua por cima
  // do que chega do banco (senão uma resposta atrasada desfaria por um instante o que a pessoa acabou de mudar).
  // sure guarda a última versão confirmada pelo banco de uma linha que tem gravações a caminho: é para ela que se volta se falhar.
  const waiting = new Map(), chain = new Map(), sure = new Map(), loads = new Set();
  let inflight = 0;
  const touch = (tb, id) => loads.forEach((s) => s.add(tb + id));      // mudou durante uma carga geral (ver loadAll)
  // o que uma linha torta não pode quebrar (o banco também recusa: tools/workspace/banco.sql)
  function tidy(tb, r) {
    if (tb === 'projects') r.links = (Array.isArray(r.links) ? r.links : []).filter((l) => l && typeof l === 'object').map((l) => ({ id: String(l.id), name: typeof l.name === 'string' ? l.name : '', url: typeof l.url === 'string' ? l.url : '' }));
    const arr = (v, ok) => (Array.isArray(v) ? v : []).filter(ok), str = (x) => typeof x === 'string', img = (x) => x && str(x.path) && str(x.thumb);
    if (tb === 'refs') r.tags = arr(r.tags, str);
    if (tb === 'members') r.areas = arr(r.areas, str);
    if (tb === 'tasks') r.refs = arr(r.refs, str);
    if (tb === 'comments' || tb === 'news') r.images = arr(r.images, img);
    if (tb === 'comments') r.data = r.data && typeof r.data === 'object' ? r.data : {};
    if (tb === 'meetings') r.slots = arr(r.slots, (x) => x && str(x.id) && !isNaN(Date.parse(x.at))).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    if (tb === 'meetings' && !r.slots.some((x) => x.id === r.chosen)) r.chosen = null;
    if (tb === 'votes') { r.yes = arr(r.yes, str); r.nope = arr(r.nope, str); }
    return r;
  }
  const overlay = (k, row) => (waiting.get(k) || []).reduce((r, p) => ({ ...r, ...p }), row);
  function run(k, job) {
    inflight++;
    const p = (chain.get(k) || Promise.resolve()).then(job).finally(() => { inflight--; if (chain.get(k) === quiet) chain.delete(k); }), quiet = p.catch(() => {});
    chain.set(k, quiet); return p;
  }
  function put(tb, row, mine) {
    if (!S[tb]) return;
    const id = keyOf(tb, row), k = tb + id, cur = sure.get(k) || S[tb].get(id);
    if (cur && cur.updated_at && row.updated_at && Date.parse(row.updated_at) < Date.parse(cur.updated_at)) return;
    // por cima do que já se tem, e não no lugar: um aviso ao vivo chega sem os textos longos que não mudaram (o Postgres não os repete)
    const full = tidy(tb, { ...cur, ...row }); touch(tb, id); if (sure.has(k)) sure.set(k, full); S[tb].set(id, overlay(k, full));
    if (tb === 'members' && id === me.user_id) { if (!row.active) { location.reload(); return; } me = row; }
    if (tb === 'docs' && docView && docView.id === id) docView.heard();
    draw(mine);
  }
  function del(tb, id) { touch(tb, id); if (S[tb] && S[tb].delete(id)) draw(); }
  function save(tb, id, patch) {
    const cur = S[tb].get(id), k = tb + id; if (!cur) return Promise.resolve(null);      // já não existe: nada a gravar, nem a guardar
    if (Object.keys(patch).every((f) => JSON.stringify(cur[f]) === JSON.stringify(patch[f]))) return Promise.resolve(true);
    if (!sure.has(k)) sure.set(k, cur); S[tb].set(id, { ...cur, ...patch }); waiting.set(k, [...(waiting.get(k) || []), patch]); draw(true);
    const settle = () => { const w = (waiting.get(k) || []).filter((p) => p !== patch), base = sure.get(k); if (w.length) waiting.set(k, w); else { waiting.delete(k); sure.delete(k); } return base; };
    return run(k, () => api.update(tb, id, patch))
      .then((r) => { const base = settle(); if (S[tb].has(id)) S[tb].set(id, overlay(k, base)); put(tb, r, true); draw(true); return true; }, (err) => {      // o que outra pessoa gravou no meio vale
      const base = settle(); if (S[tb].has(id)) S[tb].set(id, overlay(k, base)); draw(true); oops(err); return false;
    });
  }
  function add(tb, row) {
    const id = crypto.randomUUID(), t = new Date().toISOString(), k = tb + id;
    S[tb].set(id, { deleted_at: null, position: 0, body: '', created_by: me.user_id, created_at: t, updated_by: me.user_id, updated_at: new Date(0).toISOString(), ...BLANK[tb], ...row, id }); draw(true);
    const p = run(k, () => api.insert(tb, { id, ...row })).then((r) => { put(tb, r, true); return true; }, (err) => { S[tb].delete(id); touch(tb, id); draw(true); oops(err); return false; });
    return { id, done: p };
  }
  const BLANK = {
    projects: { icon: '🎮', about: '', links: [] }, goals: { due: null, done: false }, tasks: { status: 'todo', area_id: null, priority: 0, goal_id: null, assignee: null, due: null, done_at: null, done_by: null, answer: 'none', ask_by: null, ask_note: '', ask_due: null, due_base: null, refs: [] },
    checks: { done: false }, refs: { title: '', url: null, path: null, thumb: null, w: null, h: null, tags: [] }, docs: { title: '', icon: '📄', version: 0 }, comments: { task_id: null, ref_id: null, kind: 'comment', images: [], data: {} }, areas: {}, news: { images: [] }, meetings: { project_id: null, chosen: null }, votes: { yes: [], nope: [], note: '' }
  };
  // apagar manda para a Lixeira, com um Desfazer na hora; itens de marcar e comentários somem de vez
  const NAMES = { projects: 'Projeto apagado', goals: 'Meta apagada', tasks: 'Tarefa apagada', refs: 'Referência apagada', docs: 'Documento apagado', news: 'Versão apagada', meetings: 'Reunião cancelada' };
  // a sugestão de uma tarefa feita continua resolvida depois que a tarefa sai do quadro, e deixa de estar quando a tarefa volta
  const solve = (t, on) => { if (t.status === 'done') t.refs.forEach((x) => { const i = get('refs', x); if (i && isIdea(i) && i.tags.includes(SOLVED) !== on) save('refs', i.id, { tags: on ? [...i.tags, SOLVED] : i.tags.filter((g) => g !== SOLVED) }); }); };
  function bin(tb, id) {
    const r = S[tb].get(id), name = tb === 'refs' && r && special(r) ? refKind(r) + (isNotice(r) ? ' apagado' : ' apagada') : NAMES[tb];
    if (tb === 'tasks' && r) solve(r, true);
    return save(tb, id, { deleted_at: new Date().toISOString() }).then((ok) => { if (ok) toast(name + '.', 'Desfazer', () => unbin(tb, id)); return ok; });
  }
  function unbin(tb, id) {
    const r = S[tb].get(id), old = tb === 'tasks' && r && sameTask(r.project_id, r.title); if (old) { toast(repeated(old), 'Abrir a que existe', () => { location.hash = href(old.project_id, 'tarefas', old.id); }, true); return Promise.resolve(false); }      // já entrou outra com o mesmo nome
    if (tb === 'tasks' && r) { solve(r, false); r.refs.forEach((x) => { const i = S.refs.get(x); if (i && leftWith(i, r)) save('refs', x, { deleted_at: null }); }); }      // a imagem que saiu com ela (ver clearTasks) volta com ela
    return save(tb, id, { deleted_at: null });
  }
  // Limpar as tarefas (só o dono): todas as do jogo vão juntas para a Lixeira, com as imagens que entraram com elas pelo Importar
  // (o mesmo nome da tarefa, sem comentário e sem outra tarefa que use). Avisos, sugestões, metas e o diário ficam.
  const ownPic = (r, t) => r.kind === 'image' && !special(r) && same(r.title) === same(t.title), leftWith = (r, t) => !!r.deleted_at && !!t.deleted_at && ownPic(r, t) && Math.abs(Date.parse(r.deleted_at) - Date.parse(t.deleted_at)) < 6e5;
  function clearTasks(pid) {
    flushAll(); const ts = rows('tasks', (t) => t.project_id === pid), ids = new Set(ts.map((t) => t.id)), used = new Set(rows('tasks', (t) => !ids.has(t.id)).flatMap((t) => t.refs)); if (!ts.length) return;
    const pics2 = [...new Set(ts.flatMap((t) => t.refs.map((x) => get('refs', x)).filter((r) => r && ownPic(r, t) && !used.has(r.id) && !kidsOf('comments', 'ref_id', r.id).length)))];
    const moved = ts.filter((t) => t.status !== 'todo' || t.answer === 'yes' || kidsOf('comments', 'task_id', t.id).length || kidsOf('checks', 'task_id', t.id).some((c) => c.done)).length, one2 = ts.length === 1;
    // as imagens primeiro: se a internet cair no meio, as tarefas ainda estão aqui, e é só clicar de novo
    const move = async (list, imgs, at) => { if (imgs.length) (await api.updateAll('refs', imgs.map((r) => r.id), { deleted_at: at })).forEach((r) => put('refs', r, true)); (await api.updateAll('tasks', list.map((t) => t.id), { deleted_at: at })).forEach((r) => put('tasks', r, true)); list.forEach((t) => solve(t, !!at)); draw(true); };
    ask({ title: one2 ? 'Limpar a tarefa deste jogo?' : 'Limpar as ' + ts.length + ' tarefas deste jogo?', ok: 'Limpar tudo', bad: true,
      body: (one2 ? 'Ela sai' : 'Todas saem') + ' do site para o time inteiro' + (pics2.length === 1 ? ', com a imagem que veio junto' : pics2.length ? ', com as ' + pics2.length + ' imagens que vieram junto' : '') + '.' + (moved ? ' ' + (moved === ts.length ? one2 ? 'Ela já foi aceita ou tem' : 'Todas já foram aceitas ou têm' : moved === 1 ? '1 já foi aceita ou tem' : moved + ' já foram aceitas ou têm') + ' andamento, e isso vai junto.' : '') + ' Fica tudo na Lixeira, e dá para recuperar. Os avisos, as sugestões e as metas continuam.' })
      .then((y) => { if (!y) return; ui.q = ui.who = ui.area = ''; ui.late = false; const list = ts.filter((t) => get('tasks', t.id)), imgs = pics2.filter((r) => get('refs', r.id));
        return move(list, imgs, new Date().toISOString()).then(() => toast(many(list.length, 'tarefa foi', 'tarefas foram') + ' para a Lixeira.', 'Desfazer', () => { const back2 = list.filter((t) => !sameTask(pid, t.title)); move(back2, imgs, null).catch(oops); })); }).catch(oops);
  }
  function erase(tb, id) { const r = S[tb].get(id); if (!r) return; S[tb].delete(id); touch(tb, id); draw(true); run(tb + id, () => api.remove(tb, id)).catch((err) => { S[tb].set(id, r); draw(true); oops(err); }); }

  // A carga geral: ao abrir, quando as mudanças ao vivo começam (ou voltam) e depois de a aba dormir. O que mudou enquanto ela
  // vinha (touched) vale mais do que a lista, que pode ter sido lida antes.
  function loadAll(early) {      // early: as listas que já foram pedidas (ver begin)
    const touched = new Set(); loads.add(touched);
    return Promise.all(early || TABLES.map((t) => api.list(t))).finally(() => loads.delete(touched)).then((all) => {
      TABLES.forEach((t, i) => {
        const fresh = new Map();
        all[i].forEach((r) => { const id = keyOf(t, r), k = t + id, have = S[t].get(id); tidy(t, r); if (touched.has(k) && (!have || !(Date.parse(r.updated_at) > Date.parse(have.updated_at)))) return; if (sure.has(k)) sure.set(k, r); fresh.set(id, overlay(k, r)); });
        S[t].forEach((r, id) => { if (!fresh.has(id) && (touched.has(t + id) || chain.has(t + id))) fresh.set(id, r); });      // mudado agora, ou criado e ainda a caminho do banco
        S[t] = fresh;
      });
      me = S.members.get(me.user_id) || me; if (docView) docView.heard(); draw();
    });
  }

  // ---------- Avisos ----------
  function toast(msg, action, fn, bad) {
    if (bad) [...toasts.children].forEach((x) => { if (x.classList.contains('is-bad') && x.firstChild.textContent === msg) x.remove(); });
    const t = h('div.toast', { class: (bad ? 'is-bad' : '') + (bad === 'top' ? ' is-top' : '') }, h('span', null, msg), action && h('button.toast__do', { type: 'button', onclick: () => { t.remove(); fn(); } }, action), mini('Fechar o aviso', 'x', () => t.remove()));
    toasts.append(t); while (toasts.children.length > 3) toasts.firstChild.remove(); seat(); if (moves()) t.animate({ opacity: [0, 1], transform: ['translateY(14px) scale(.975)', 'none'] }, { duration: 280, easing: EASE });
    setTimeout(() => t.remove(), bad || action ? 9000 : 4000);
  }
  // os avisos moram dentro da janela que está por cima (fora dela, apareceriam mas o clique passaria para o que está embaixo)
  function seat() {
    const to = askBox.open ? askBox : panel.open ? panel : document.body; if (toasts.parentNode !== to) to.append(toasts);
    if (!toasts.showPopover) return; if (toasts.matches(':popover-open')) toasts.hidePopover(); if (toasts.childElementCount) toasts.showPopover();
  }
  [panel, askBox].forEach((d) => d.addEventListener('close', seat));
  function oops(err) {
    const m = String(err && err.message || '');
    toast(/fetch|network|load failed/i.test(m) ? 'Sem ligação com a internet: isto não foi gravado.' : err && (err.code === '42501' || err.status === 401 || err.status === 403) ? (/^(Só|O time)/.test(m) ? m : 'Você não tem permissão para isso.') : err && err.code === 'P0001' ? m : /areas_name/.test(m) ? 'Já existe uma função com esse nome.' : 'Não deu para gravar. Tente de novo.', null, null, true);
    if (window.console) console.warn(err);
  }
  const copy = (s, msg) => navigator.clipboard.writeText(s).then(() => toast(msg), () => toast('O navegador não deixou copiar.', null, null, true));

  // ---------- Campos ----------
  // Um texto que se grava sozinho: um pouco depois de parar de digitar e ao sair do campo.
  const drafts = new Map(), parked = new Map(), turn = new Map();       // turn: a vez de cada gravação de um campo; só a última que falhar devolve o texto
  function field(k, value, commit, o) {
    const d = drafts.get(k);
    const e = h(o.area ? 'textarea' : 'input', { class: o.cls, 'data-k': k, maxlength: o.max || 200, placeholder: o.ph, 'aria-label': o.label, value: d ? d.v : value || '', rows: o.area ? o.rows || 3 : null, type: o.area ? null : 'text', autocomplete: 'off' });
    const one = !o.area || o.rows === 1;          // uma linha só (um título que quebra na tela também é): Enter confirma
    const send = () => {
      const x = drafts.get(k); if (!x) return; clearTimeout(x.t); drafts.delete(k); const n = (turn.get(k) || 0) + 1, v = one ? x.v.replace(/\s+/g, ' ').trim() : x.v.trim(); if (o.need && !v) return;
      // não gravou: o texto volta para o campo, e vai de novo quando a pessoa sair dele ou a ligação voltar
      turn.set(k, n); Promise.resolve(commit(v)).then((ok) => { if (ok === false && !drafts.has(k) && turn.get(k) === n) { drafts.set(k, { v: x.v, send }); draw(true); } });
    };
    e.addEventListener('input', () => {
      const x = drafts.get(k) || {}; clearTimeout(x.t); x.v = e.value; x.send = send; drafts.set(k, x);
      x.t = setTimeout(() => { if (!o.need || e.value.trim()) send(); }, 900);        // um nome apagado para escrever outro espera
    });
    e.addEventListener('blur', () => { if (swapping) return; const had = drafts.has(k); send(); if (o.blur) o.blur(); else if (had || late || (o.need && !e.value.trim())) draw(true); });
    if (one) e.addEventListener('keydown', (ev) => { if (ev.key !== 'Enter' || ev.isComposing) return; ev.preventDefault(); if (o.next) { send(); o.next(); } else if (matchMedia('(hover: none)').matches) e.blur(); else send(); });      // no celular, fecha o teclado
    return e;
  }
  const flushAll = () => { [...drafts.values()].forEach((d) => d.send()); if (docView) docView.flush(); };
  // um texto longo: lido com links e negrito, e um clique abre para escrever
  function prose(k, value, commit, o) {
    if (editing === k || drafts.has(k)) return field(k, value, commit, { ...o, area: true, cls: 'input input--prose', blur: () => { editing = ''; draw(true); } });
    const e = h('div.prose', { role: 'button', tabindex: 0, 'data-k': k, 'aria-label': o.label + ': editar', class: value ? '' : 'is-empty' }); if (!value) e.textContent = o.ph; else if (/^\s*([-*•]|#{1,6}|\d+[.)])\s+\S/m.test(value)) { e.classList.add('prose--rd'); e.append(WSDoc.view(value)); } else WSDoc.rich(e, value);
    const open = (ev) => { if (ev.target.closest('a') || String(getSelection())) return; editing = k; now(); const t = byK(k); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } };
    e.addEventListener('click', open); e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target === e) { ev.preventDefault(); open(ev); } });
    return e;
  }
  // não gravou: o que a pessoa escreveu volta para a caixa, antes do que ela já tenha escrito depois
  function back(k, v, sep) {
    const d = drafts.get(k), x = d && d.v ? (d.back ? d.v + sep + v : v + sep + d.v) : v, e = byK(k); drafts.set(k, { v: x, back: true, send() {} });
    // já no campo, sem esperar a tela: a próxima letra digitada gravaria o texto velho por cima
    if (e) { const end = e.value.length - e.selectionEnd; e.value = x; e.setSelectionRange(x.length - end, x.length - end); } draw(true);
  }
  // criar várias coisas seguidas: Enter cria e o campo continua pronto para a próxima
  function quick(k, ph, make, cls) {
    const d = drafts.get(k), e = h('input.input.input--quick', { class: cls, 'data-k': k, type: 'text', placeholder: ph, 'aria-label': ph, maxlength: 200, autocomplete: 'off', enterkeyhint: 'done', value: d ? d.v : '' });
    const keep = () => { if (e.value) drafts.set(k, { v: e.value, send() {} }); else drafts.delete(k); };
    e.addEventListener('input', keep);
    e.addEventListener('keydown', (ev) => { if (ev.key !== 'Enter' || ev.isComposing) return; ev.preventDefault(); const v = e.value.replace(/\s+/g, ' ').trim(); if (!v) return; e.value = ''; drafts.delete(k); const m = make(v);
      Promise.resolve(m && m.done ? m.done : m).then((ok) => { if (ok === false) back(k, v, '; '); });
      requestAnimationFrame(() => { const n = byK(k); if (n) n.scrollIntoView({ block: 'nearest' }); });      // a lista cresceu: o campo continua à vista
    });
    return e;
  }
  function pick(label, value, options, commit, cls) {
    const s = h('select.input', { class: cls, 'aria-label': label, 'data-k': 'pick-' + label, value: value || '', onpointerdown: () => { s.dataset.busy = '1'; }, onkeydown: () => { s.dataset.busy = '1'; }, onchange: () => { delete s.dataset.busy; commit(s.value); } }, options.map((o) => h('option', { value: o[0] }, o[1]))); return s;
  }
  const people = (none) => [['', none]].concat(rows('members', (m) => m.active).map((m) => [m.user_id, m.user_id === me.user_id ? m.name + ' (você)' : m.name]));
  // Uma data digitada muda a cada parte (dia, mês, ano): só grava quando a pessoa para, sai do campo ou aperta Enter, e só se
  // estiver inteira. Enquanto isso, a tela não é refeita (busy: refazer apagaria a parte já digitada).
  function datePick(label, value, commit, still) {
    let keyed = false;
    const k = 'date-' + label, e = h('input.input', { type: 'date', disabled: still, 'aria-label': label, 'data-k': k, value: value || '', min: '2020-01-01', max: '2099-12-31' });
    const whole = () => !e.validity.badInput && (!e.value || (e.value >= '2020' && e.value < '2100')), hold = () => { e.dataset.busy = '1'; };
    const send = (typing) => { const d = drafts.get(k); if (d) clearTimeout(d.t); drafts.delete(k); if (typing !== true) delete e.dataset.busy; if (d && whole()) commit(e.value || null); if (late) draw(true); };
    e.addEventListener('pointerdown', () => { keyed = false; hold(); }); e.addEventListener('keydown', (ev) => { keyed = true; hold(); if (ev.key === 'Enter') { ev.preventDefault(); send(); } });
    e.addEventListener('input', () => { hold(); const d = drafts.get(k); if (d) clearTimeout(d.t); drafts.set(k, { send, t: keyed ? 0 : setTimeout(() => { if (whole()) send(true); }, 1300) }); });      // quem digita pode estar no meio da data: só grava ao sair do campo ou no Enter
    e.addEventListener('blur', () => { if (swapping) return; const odd = !whole(); send(); if (odd) draw(true); });
    return e;
  }
  const row = (label, el) => h('label.prop', null, h('span.prop__k', null, label), el);

  function face(id, size) {
    const m = S.members.get(id), n = m ? m.name : '?', e = h('span.face', { class: size, title: n }, h('span', { 'aria-hidden': 'true' }, (/[\p{L}\p{N}]/u.exec(n) || ['?'])[0].toUpperCase()), h('span.sr', null, n));
    const a = areasOf(m)[0]; e.style.setProperty('--hue', a ? a.color : '#c6cee0');
    if (m && m.avatar) e.append(h('img', { src: m.avatar, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy', onerror: (ev) => ev.target.remove() }));
    return e;
  }

  // ---------- Imagens ----------
  // O mesmo <img> é reaproveitado quando a tela é refeita (não pisca); os endereços são pedidos juntos, uma vez só.
  const pics = new Map(); let wanted = [];
  function pic(slot, path, alt) {
    const k = slot + path; let e = pics.get(k);
    if (!e) {
      e = h('img', { alt: '', decoding: 'async', loading: 'lazy' }); pics.set(k, e); const im = e; im.addEventListener('load', () => { if (moves()) im.animate({ opacity: [0, 1] }, 280); }, { once: true }); wanted.push([path, e]);
      if (wanted.length === 1) queueMicrotask(() => { const w = wanted; wanted = []; api.urls([...new Set(w.map((x) => x[0]))]).then((u) => w.forEach(([p, im]) => { if (u[p]) im.src = u[p]; else im.classList.add('is-missing'); }), () => w.forEach(([p, im]) => { pics.forEach((v, key) => { if (v === im) pics.delete(key); }); })); });
    }
    e.alt = alt || ''; return e;
  }
  const canvasBlob = (c, type, q) => new Promise((r) => c.toBlob(r, type, q));
  // a imagem vai menor (até 2560 px, e uma cópia de 720 px para o mural) e sem os dados escondidos do arquivo (lugar, aparelho)
  async function shrink(bmp, max, alpha) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height);
    let b = await canvasBlob(c, 'image/webp', max > 1000 ? 0.9 : 0.82);
    if (!b || b.type !== 'image/webp') b = await canvasBlob(c, alpha ? 'image/png' : 'image/jpeg', 0.88);      // o Safari não grava WebP
    return { blob: b, w: c.width, h: c.height, ext: { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }[b.type] };
  }
  // guarda uma imagem no bucket e devolve { path, thumb, w, h } (ou null, com o aviso do porquê)
  async function store(file, pid, pre, to) {
    const job = { name: file.name || 'imagem', id: pre + crypto.randomUUID(), pid, to }; uploads.push(job); draw(true);
    try {
      if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type)) throw new Error('tipo');
      let bmp; try { bmp = await createImageBitmap(file); } catch (e) { throw new Error('tipo'); }
      const alpha = /png|webp|avif|gif/.test(file.type), gif = file.type === 'image/gif';
      if (gif && file.size > 10485760) throw new Error('grande');
      const big = gif ? { blob: file, w: bmp.width, h: bmp.height, ext: 'gif' } : await shrink(bmp, 2560, alpha), small = await shrink(bmp, 720, alpha); bmp.close();
      if (big.blob.size > 10485760) throw new Error('grande');
      const path = pid + '/' + job.id + '.' + big.ext, thumb = pid + '/' + job.id + '-p.' + small.ext;
      await Promise.all([api.upload(path, big.blob), api.upload(thumb, small.blob)]);
      return { path, thumb, w: big.w, h: big.h };
    } catch (err) {
      if (err.message === 'tipo') toast('“' + job.name + '” não é uma imagem que o navegador abre (use PNG, JPG, WebP ou GIF).', null, null, true); else if (err.message === 'grande') toast('“' + job.name + '” passa de 10 MB.', null, null, true); else oops(err);
      return null;
    } finally { uploads = uploads.filter((u) => u !== job); draw(true); }
  }
  async function upload(file, pid, more) {
    const s = await store(file, pid, '', 'mural'); if (!s) return null;
    const r = add('refs', { project_id: pid, kind: 'image', title: '', ...s, position: nextPos(rows('refs')), ...more }); return (await r.done) ? r.id : null;
  }
  async function uploadMany(files, pid) { for (const f of files) await upload(f, pid, ui.tag ? { tags: [ui.tag] } : null); }
  function chooseFiles(multiple) { return new Promise((r) => { const i = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif', multiple }); i.addEventListener('change', () => r([...i.files])); i.addEventListener('cancel', () => r([])); i.click(); }); }

  // ---------- Caminhos ----------
  // #/  |  #/time/<pessoa>  |  #/reunioes  |  #/lixeira  |  #/p/<projeto>/<aba>/<item>
  function route() {
    const p = location.hash.replace(/^#\/?/, '').split('/'); if (/^(time|lixeira|reunioes)$/.test(p[0])) return { at: p[0], who: p[0] === 'time' ? p[1] || '' : '' };
    if (p[0] === 'p' && get('projects', p[1])) return { at: 'p', pid: p[1], tab: p[2] === 'avisos' || TABS.some((t) => t[0] === p[2]) ? p[2] : 'geral', item: p[3] || '' };
    return { at: p[0] === 'p' ? 'gone' : 'home' };
  }
  const href = (pid, tab, item) => '#/p/' + pid + (tab ? '/' + tab : '') + (item ? '/' + item : '');
  function go(hash) { if (location.hash === hash) draw(true); else location.hash = hash; }
  window.addEventListener('hashchange', (e) => {
    if (!me) return; const a = document.activeElement; if (a && a.matches('input[type="date"]')) a.blur(); [...drafts.values()].forEach((d) => d.send()); const r = route(), old = e.oldURL.split('#')[1] || '/';
    if (r.item && !panel.open) backTo = '#' + old; ui.side = false; if (!r.item || !editing.endsWith(r.item)) editing = ''; draw(true);
    if (!r.item || r.tab === 'docs') { if (!/\/(tarefas|metas|refs|sugestoes|avisos|novidades)\/./.test(old)) { window.scrollTo(0, 0); const m = document.getElementById('main'); if (m) m.focus({ preventScroll: true }); } }
  });

  // ---------- Movimento ----------
  // A tela é refeita inteira a cada mudança. O que tem um nome em data-fl (um só na tela) desliza de onde estava para onde foi;
  // o que é novo na lista surge, e a parte da página que se abre entra em sequência. Os nomes com ~ são as marcas do que está
  // escolhido (menu, aba, modo de ver), que correm de um para o outro. Tudo curto, só com transform e opacity, e nada disso
  // roda para quem pediu menos movimento no aparelho.
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), EASE = 'cubic-bezier(.2, .8, .2, 1)', moves = () => !calm.matches && !document.hidden;
  let place = null, fell = '', wrote = ''; const fills = new Map(), popped = new Set(), nth = new Map();
  function spots() { const m = new Map(); if (moves()) app.querySelectorAll('[data-fl]').forEach((e) => { if (!m.has(e.dataset.fl)) m.set(e.dataset.fl, e.getBoundingClientRect()); }); return m; }
  // o que está no meio de um movimento quando a tela é refeita (o banco respondeu, alguém mudou algo) continua no elemento novo
  function flying() {
    const m = new Map(); if (!moves() || !document.getAnimations) return m;
    document.getAnimations().forEach((a) => { const f = a.effect, e = f && f.target; if (!e || !e.dataset || a.animationName || a.transitionProperty || a.playState === 'finished') return; const k = f.pseudoElement ? e.dataset.m && 'm|' + e.dataset.m : e.dataset.fl, frames = f.getKeyframes(); if (k && (f.pseudoElement || frames.some((x) => 'opacity' in x))) m.set(k, { frames, how: { ...f.getTiming(), pseudoElement: f.pseudoElement || null }, at: a.currentTime, from: a.startTime }); });
    return m;
  }
  const resume = (e, x) => { try { const n = e.animate(x.frames, x.how); if (x.from === null) n.currentTime = x.at; else n.startTime = x.from; } catch (err) {} };      // a mesma hora de início: muitas mudanças seguidas não atrasam o fim
  function settle(was, to, live) {
    const first = to !== place, fresh = !place || place.split('|')[0] !== to.split('|')[0]; place = to; const skip = fell, own = wrote || fell; fell = wrote = '';
    // a tarefa que a própria pessoa acabou de escrever ou soltar fica à vista na coluna dela; as dos outros não mexem na rolagem
    if (own && !first) { const e = app.querySelector('.col__l > [data-fl="t-' + own + '"]'); if (e) e.scrollIntoView({ block: 'nearest' }); const q = document.activeElement; if (q && q.matches('.input--quick')) q.scrollIntoView({ block: 'nearest' }); }
    const meters = [...document.querySelectorAll('.meter[data-m]')].map((e) => { const k = e.dataset.m, f = e.style.getPropertyValue('--fill'), old = first && shell.main.contains(e) ? '0%' : fills.get(k); fills.set(k, f); return [e, old, f]; });
    if (!moves()) { popped.clear(); return; }
    meters.forEach(([e, old, f]) => { const x = !first && live.get('m|' + e.dataset.m); if (x && old === f) resume(e, x); else if (old && old !== f) e.animate({ width: [old, f] }, { duration: 700, easing: EASE, pseudoElement: '::before' }); });
    popped.forEach((k) => { const e = (panel.open && panelIn.querySelector('[data-k="' + CSS.escape(k) + '"]')) || byK(k); if (e) e.animate({ scale: ['0.6', '1.22', '1'] }, { duration: 380, easing: EASE }); }); popped.clear();
    const seen = new Set(), todo = [], ghosts = []; let born = 0;
    app.querySelectorAll('[data-fl]').forEach((e) => {
      const k = e.dataset.fl, a = was.get(k), mark2 = k[0] === '~'; if (seen.has(k) || (first && !mark2)) return; seen.add(k); if (live.has(k) && !first) { resume(e, live.get(k)); return; }
      const b = e.getBoundingClientRect(), near = b.bottom > 0 && b.top < innerHeight; if (!b.width) return;
      if (!a || !a.width) { if (!mark2 && near && born++ < 24) todo.push([e, { opacity: [0, 1], scale: ['0.96', '1'] }, 260]); return; }
      const x = a.left - b.left, y = a.top - b.top; if (Math.abs(x) + Math.abs(y) < 2 && (!mark2 || Math.abs(a.width - b.width) < 1)) return;
      if (k === 't-' + skip) { todo.push([e, { scale: ['1.04', '1'] }, 260]); return; }
      if (!near && (a.bottom < 0 || a.top > innerHeight)) return;
      if (Math.abs(x) > 90 && e.matches('.card')) { ghosts.push([e, a, b]); return; }
      if (mark2) { if (Math.abs(y) < 600) todo.push([e, { transform: ['translate(' + x + 'px, ' + y + 'px) scaleX(' + a.width / b.width + ')', 'none'] }, 300]); } else todo.push([e, { transform: ['translate(' + x + 'px, ' + y + 'px)', 'none'], zIndex: [2, 2] }, 340]);
    });
    todo.forEach(([e, k, ms]) => e.animate(k, { duration: ms, easing: EASE }));
    // de uma coluna para outra, quem voa é uma cópia por cima de tudo: cada coluna rola por dentro e cortaria o cartão no caminho
    ghosts.slice(0, 12).forEach(([e, a, b]) => {
      const g = e.cloneNode(true); g.removeAttribute('data-fl'); g.querySelectorAll('[data-k]').forEach((x) => x.removeAttribute('data-k')); g.setAttribute('aria-hidden', 'true'); g.inert = true; g.classList.add('ghost'); Object.assign(g.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' }); document.body.append(g);
      e.animate({ opacity: [0, 0] }, 380); g.animate({ transform: ['translate(' + (a.left - b.left) + 'px, ' + (a.top - b.top) + 'px)', 'none'] }, { duration: 380, easing: EASE }).finished.then(() => g.remove(), () => g.remove());
    });
    if (!first) return;
    let i = 0; const rise = (e) => e.animate({ opacity: [0, 1], transform: ['translateY(12px)', 'none'] }, { duration: 380, delay: Math.min(i++, 14) * 26, easing: EASE, fill: 'backwards' });
    const near = (e) => { const b = e.getBoundingClientRect(); return b.width && b.top < innerHeight && b.bottom > 0; };
    [...shell.main.children].forEach((c) => { if (c.matches('.head, .tabs') && !fresh) return; const l = [...c.querySelectorAll('[data-fl]')].filter((e) => e.dataset.fl[0] !== '~' && near(e)); if (l.length) l.forEach(rise); else if (near(c)) rise(c); });
  }
  // uma conclusão comemora: faíscas saem do botão marcado (big: uma meta, ou uma tarefa entregue)
  function cheer(e, big) {
    if (e.dataset.k) popped.add(e.dataset.k); if (!moves()) return; const b = e.getBoundingClientRect(), n = big ? 26 : 12, box = h('div.spark', { 'aria-hidden': 'true' }), C = ['#84dfa6', '#f9c56b', '#8fb0ff', '#ff9fb8', '#b9a8ff']; box.style.left = b.left + b.width / 2 + 'px'; box.style.top = b.top + b.height / 2 + 'px';
    (e.closest('dialog') || document.body).append(box);
    for (let i = 0; i < n; i++) { const a = (i + Math.random() * 0.7) / n * Math.PI * 2, d = (big ? 78 : 34) * (0.55 + Math.random() * 0.6), s = h('i', { hue: C[i % C.length] }); box.append(s); s.animate({ transform: ['translate(0, 0) scale(1)', 'translate(' + Math.cos(a) * d + 'px, ' + (Math.sin(a) * d + (big ? 26 : 8)) + 'px) scale(0)'], opacity: [1, 1, 0] }, { duration: (big ? 900 : 520) + Math.random() * 240, easing: 'cubic-bezier(.1, .7, .3, 1)', fill: 'forwards' }); }
    setTimeout(() => box.remove(), 1300);
  }

  // ---------- Desenhar ----------
  // force: a mudança é daqui. As dos outros esperam se uma lista de opções está aberta (refazer a tela a fecharia). Nada é
  // refeito com o botão do mouse apertado: o que está embaixo dele trocaria de elemento, e o clique se perderia.
  function draw(force) { memo = new Map();
    if (!me || !ready) return; const a = document.activeElement;
    if (dragging || composing || pressing || gliding || (a && a.dataset.busy && (!force || a.type === 'date'))) { late = true; return; }
    late = false; if (!queued) queued = requestAnimationFrame(paint);
  }
  const now = () => { cancelAnimationFrame(queued); pressing = gliding = false; paint(); };        // agora mesmo: para pôr o foco no que acabou de aparecer
  const byK = (k) => document.querySelector('[data-k="' + CSS.escape(k) + '"]');
  document.addEventListener('pointerdown', (e) => { const a = document.activeElement; if (a && a.dataset.busy && a !== e.target) delete a.dataset.busy; pressing = e.pointerType === 'mouse' && !e.button && !e.target.closest('select, input[type="date"]'); }, true);
  // uma coluna que está rolando com o dedo ou o touchpad não é trocada no meio: o gesto morreria ali
  let gliding = false, finger = false, hand = 0, gt = 0;
  const lane = (e) => e.target.closest && e.target.closest('.col__l'), rest = () => { clearTimeout(gt); gt = setTimeout(() => { gliding = false; if (late) draw(true); }, finger ? 1200 : 150); };
  document.addEventListener('scroll', (e) => { if (lane(e) && performance.now() - hand < 2500) { gliding = true; rest(); } }, true);
  ['wheel', 'touchstart', 'touchmove'].forEach((ev) => document.addEventListener(ev, (e) => { if (lane(e)) { hand = performance.now(); finger = ev !== 'wheel'; } }, { capture: true, passive: true }));
  ['touchend', 'touchcancel'].forEach((ev) => document.addEventListener(ev, () => { finger = false; if (gliding) rest(); }, { capture: true, passive: true }));
  document.addEventListener('click', () => { finger = gliding = false; }, true);      // um toque não é rolagem, e a resposta é na hora
  const free = () => { if (pressing) setTimeout(() => { pressing = false; if (late) draw(true); }, 0); };
  ['pointerup', 'pointercancel'].forEach((ev) => document.addEventListener(ev, free, true)); window.addEventListener('blur', free);
  document.addEventListener('compositionstart', () => { composing = true; }); document.addEventListener('compositionend', () => { composing = false; if (late) draw(true); });
  document.addEventListener('focusout', () => { if (late) setTimeout(() => draw(), 0); });
  function swap(root, kids) {
    const a = document.activeElement, kept = a && a !== root && root.contains(a), k = kept && a.dataset.k, sel = k && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null, val = k && a.matches('input[type="text"], textarea') ? a.value : null;
    const sc = [...root.querySelectorAll('[data-scroll]')].map((e) => [e.dataset.scroll, e.scrollLeft, e.scrollTop]);
    const over2 = root.querySelector(':is(.card, .idea, .ref):hover'), hot = over2 && over2.dataset.fl; swapping = true; root.replaceChildren(...kids.flat(9).filter(Boolean)); swapping = false; root.querySelectorAll('textarea').forEach(grow);
    if (hot) { const e = root.querySelector('[data-fl="' + hot + '"]'); if (e) { e.classList.add('is-over'); setTimeout(() => e.classList.remove('is-over'), 200); } }      // o navegador demora a notar o cursor sobre o cartão novo
    sc.forEach(([n, x, y]) => { const e = root.querySelector('[data-scroll="' + n + '"]'); if (e) { e.scrollLeft = x; e.scrollTop = y; } });
    if (!a || a === document.activeElement || (!k && !kept)) return;
    const n = k && root.querySelector('[data-k="' + CSS.escape(k) + '"]'); if (!n) { const f = root === panelIn ? byK('pan-x') : root; if (f && f.focus) f.focus({ preventScroll: true }); return; }
    // o espaço que se acabou de digitar continua; um texto diferente é o que outra pessoa gravou, e vale o novo
    const clean = (s) => s.replace(/\s+/g, ' ').trim(); if (val !== null && clean(val) === clean(n.value)) n.value = val; n.focus({ preventScroll: true }); if (sel && sel[0] !== null) try { n.setSelectionRange(sel[0], sel[1]); } catch (e) {}
  }
  let shell = null, lastTab = '';
  function menu(on) { ui.side = on; now(); const e = document.querySelector(on ? '.side .nav' : '.head__menu'); if (e) e.focus(); }
  // onde o navegador ainda não estica a caixa de texto sozinho (field-sizing), ela cresce por aqui
  const grow = CSS.supports('field-sizing', 'content') ? () => {} : (e) => { const s = e.closest('[data-scroll]') || document.scrollingElement, y = s.scrollTop; e.style.height = 'auto'; e.style.height = e.scrollHeight + 'px'; s.scrollTop = y; };
  document.addEventListener('input', (e) => { if (e.target.matches('textarea')) grow(e.target); });
  const wide = matchMedia('(min-width: 861px)'); wide.addEventListener('change', () => { if (ui.side) { ui.side = false; draw(true); } });      // na tela larga o menu está sempre aberto (css/workspace.css)
  function paint() {
    queued = 0; if (pressing || dragging || gliding) { late = true; return; } const r = route(); if (r.at !== 'home' && !r.item) { early = null; ui.full.clear(); } if (wide.matches) ui.side = false;
    if (!shell) { shell = { side: h('aside.side', { id: 'side', 'aria-label': 'Projetos' }), main: h('main.main', { id: 'main', tabindex: -1 }) }; app.replaceChildren(h('div.shell', null, h('button.veil', { type: 'button', 'aria-label': 'Fechar o menu', tabindex: -1, onclick: () => menu(false) }), shell.side, shell.main)); shell.side.addEventListener('click', (e) => { if (ui.side && e.target.closest('a')) { ui.side = false; draw(true); } }); }
    app.firstChild.classList.toggle('is-side', ui.side); shell.main.inert = ui.side; const oldBar = shell.main.querySelector('.tabs'), oldX = oldBar ? oldBar.scrollLeft : 0, was = spots(), live = flying(); nth.clear();
    if (docView && !(r.tab === 'docs' && r.item === docView.id)) docView.leave();
    if (r.tab !== 'tarefas') autoDay = [];
    // os filtros são de um projeto só, e o que se começou a escrever nos campos de criar também: volta quando a pessoa volta
    if (r.pid && r.pid !== ui.pid) {
      if (ui.pid) { ui.who = ui.area = ui.q = ui.feed = ui.day = ui.cal = ''; ui.late = false; ['new-todo', 'new-doing', 'new-review', 'new-goal'].forEach((k) => { const d = drafts.get(k), b = parked.get(r.pid + k); if (d) { parked.set(ui.pid + k, d); drafts.delete(k); } if (b) { drafts.set(k, b); parked.delete(r.pid + k); } }); }
      ui.pid = r.pid;
    }
    sawNews(r); const side = sideView(r).filter(Boolean), had = [...shell.side.children]; if (had.length !== side.length || side.some((e, i) => !e.isEqualNode(had[i]))) swap(shell.side, side);      // igual ao que já está: fica o que está
    const v = r.at === 'p' ? projectView(r) : r.at === 'time' ? (S.members.has(r.who) ? personView(S.members.get(r.who)) : teamView()) : r.at === 'reunioes' ? meetView() : r.at === 'lixeira' ? trashView() : r.at === 'gone' ? [topBar('Não achei'), empty('Este projeto não existe mais.', 'Ele pode ter sido apagado. Veja na Lixeira.', h('a.btn', { href: '#/lixeira' }, 'Abrir a Lixeira'))] : homeView();
    if (docView) docView.mount(shell.main, v); else swap(shell.main, v);
    const p = r.pid && S.projects.get(r.pid); document.title = (p ? p.name + ' · ' : r.at === 'time' ? 'Time · ' : r.at === 'reunioes' ? 'Reuniões · ' : r.at === 'lixeira' ? 'Lixeira · ' : '') + 'Área de trabalho';
    const tab = shell.main.querySelector('.tab[aria-current]'), bar = tab && tab.parentNode; if (bar) { const stuck = bar.querySelector('.tab--new'), now3 = r.pid + tab.getAttribute('href'); bar.scrollLeft = lastTab === now3 ? oldX : tab.offsetLeft - bar.offsetLeft - (stuck ? stuck.offsetWidth : 40); lastTab = now3; }      // no celular, a aba aberta fica à vista
    shell.main.style.setProperty('--tint', p ? tint(p) : (areasOf(me)[0] || { color: '#8fb0ff' }).color);
    panelView(r); settle(was, [r.at + (r.pid || r.who || ''), r.tab === 'avisos' ? 'tarefas' : r.tab || '', r.tab === 'docs' ? r.item : ''].join('|'), live); pics.forEach((e, k) => { if (pics.size > 400 && !e.isConnected) pics.delete(k); });
  }
  const empty = (title, sub, ...acts) => h('div.empty', null, h('p.empty__t', null, title), sub && h('p.empty__s', null, sub), acts.length > 0 && h('div.empty__a', null, acts));
  // O ícone do jogo é o do Roblox, achado pelo número que está no link do projeto. O Roblox não responde a uma página de outro
  // site, então quem pergunta é o banco (game_icon, em banco.sql); o endereço da imagem fica guardado no navegador por um dia.
  // Sem link, sem o número nele ou sem resposta, aparece a primeira letra do nome, na cor do projeto.
  const ICONES = 'hr-workspace-icones', askedIcon = new Set(), icones = (() => { try { const v = JSON.parse(localStorage.getItem(ICONES)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } })();
  const placeOf = (u) => { const m = /^https?:\/\/(?:[a-z]+\.)?roblox\.com\/(?:[^?#]*\/)?games\/(?:start\?(?:[^#]*&)?placeid=)?(\d{1,18})(?!\d)/i.exec(u || ''); return m ? m[1] : ''; };
  function iconOf(k) {
    const c = icones[k], had = Array.isArray(c) && /^https:\/\/[a-z0-9-]+\.rbxcdn\.com\//.test(c[0]) ? c[0] : '';
    if (!askedIcon.has(k) && (!had || !(Date.now() - c[1] < 864e5))) {
      askedIcon.add(k); api.gameIcon(k).then((u) => { if (!u) return; icones[k] = [u, Date.now()]; if (!api.demo) try { localStorage.setItem(ICONES, JSON.stringify(icones)); } catch (e) {} if (u !== had) draw(); }).catch(() => {});
    }
    return had;
  }
  function gameIcon(p, cls) {
    const k = placeOf(p.game_url), src = k && iconOf(k), one = /[\p{L}\p{N}]/u.exec(p.name);
    return h('span.gi', { class: cls, 'aria-hidden': 'true', hue: tint(p) }, src ? h('img', { src, alt: '', decoding: 'sync', draggable: false, onerror: () => { delete icones[k]; draw(); } }) : one ? one[0].toUpperCase() : '?');
  }
  // Temas: a janelinha é uma só, fora da tela que se refaz; a escolha vale na hora e fica neste navegador (js/workspace-tema.js)
  const temaBtn = () => h('button.btn.head__tema', { type: 'button', popovertarget: 'temas', 'data-k': 'temas', title: 'Temas' }, icon('theme'), h('span', null, 'Temas'));
  (function () {
    const box = el('temas'), T = window.WSTema; box.append(h('h2', null, 'Temas'), h('p', null, 'Escolha o seu. Só muda para você.'), h('fieldset.temas', { 'aria-label': 'Temas' }, T.list.map(([id, name]) => h('label', null, h('input', { type: 'radio', name: 'tema', value: id, onchange: () => T.set(id) }), h('i', { 'data-tema': id, 'aria-hidden': 'true' }), name))));
    box.addEventListener('beforetoggle', (e) => { if (e.newState !== 'open') return; const b = document.querySelector('.head__tema').getBoundingClientRect(); box.style.top = b.bottom + 8 + 'px'; box.style.right = Math.max(12, document.documentElement.clientWidth - b.right) + 'px'; box.querySelectorAll('input').forEach((i) => { i.checked = i.autofocus = i.value === T.get(); }); });      // autofocus: a janelinha abre com o foco no tema de agora
  })();
  const logo = (cls) => h('img', { class: cls || '', src: '/img/workspace/icone.svg', width: 28, height: 28, alt: '' }), dotNew = () => h('i.new', null, h('span.sr', null, ', tem atualização nova'));
  const topBar = (title, ...acts) => h('header.head', null, h('button.mini.head__menu', { type: 'button', 'aria-label': 'Abrir o menu' + (rows('projects').some((p) => newNews(p.id).length) ? ', tem atualização nova' : ''), 'aria-expanded': String(ui.side), 'aria-controls': 'side', onclick: () => menu(true) }, icon('menu'), rows('projects').some((p) => newNews(p.id).length) && dotNew()), h('h1.head__t', null, title), h('div.head__a', null, acts), temaBtn());

  function sideView(r) {
    const link = (hash, ic, label, on, n, dot) => h('a.nav', { href: hash, 'aria-current': on ? 'page' : null }, on && h('i.nav__on', { 'data-fl': '~nav' }), ic, h('span.nav__t', null, label), dot && dotNew(), n ? h('span.nav__n', null, n) : null);
    const mineOpen = toRead().length + myTasks().length + toAnswer().length + asked().length, meets = openMeets().filter((m) => !answered(m)).length;
    return [
      h('a.brand', { href: '#/' }, logo(), 'Área de trabalho'),
      h('nav.side__nav', { 'aria-label': 'Principal' }, link('#/', icon('home'), 'Início', r.at === 'home', mineOpen), h('button.nav', { type: 'button', onclick: findBox }, icon('search'), h('span.nav__t', null, 'Buscar'), h('kbd', null, 'Ctrl K')), link('#/reunioes', icon('cal'), 'Reuniões', r.at === 'reunioes', meets)),
      h('div.side__h', null, h('h2', null, 'Projetos'), mini('Novo projeto', 'plus', newProject)),
      h('nav.side__list', { 'aria-label': 'Projetos', 'data-scroll': 'side' }, rows('projects').map((p) => link(href(p.id, 'geral'), gameIcon(p, 'nav__e'), p.name, r.pid === p.id, rows('tasks', (t) => t.project_id === p.id && t.status !== 'done').length, newNews(p.id).length > 0))),
      h('nav.side__foot', { 'aria-label': 'Time e conta' }, !online && h('p.off', { role: 'status' }, 'Sem ligação. Tentando de novo…'),
        link('#/time', icon('team'), 'Time', r.at === 'time'), link('#/lixeira', icon('trash'), 'Lixeira', r.at === 'lixeira'),
        h('div.who', null, h('a.who__l', { href: '#/time/' + me.user_id, title: 'O seu perfil' }, face(me.user_id), h('span.who__n', null, me.name)), mini('Sair', 'out', () => { flushAll(); Promise.all([...chain.values()]).then(() => api.signOut()).then(() => { location.hash = ''; location.reload(); }); })))
    ];
  }

  // ---------- Tarefas ----------
  const areasOf = (m) => (m ? m.areas : []).map((id) => S.areas.get(id)).filter(Boolean);
  const inArea = (m, id) => !!m && m.active && (!id || m.areas.includes(id));
  const chip = (id) => { const a = S.areas.get(id); return a ? h('span.chip', { hue: a.color }, a.name) : null; };
  const areaOpts = (none) => [['', none]].concat(rows('areas').map((a) => [a.id, a.name]));
  // com a função escolhida, só as pessoas dela (o banco também recusa as outras)
  const peopleFor = (area, none) => [['', none]].concat(rows('members', (m) => inArea(m, area)).map((m) => [m.user_id, m.user_id === me.user_id ? m.name + ' (você)' : m.name]));
  const open = (t) => t.status !== 'done' && !parentGone(t);
  const canAnswer = (t) => t.assignee === me.user_id || (!t.assignee && inArea(me, t.area_id)), isBoss = (t) => t.created_by === me.user_id || owner();
  const myTasks = () => rows('tasks', (t) => open(t) && t.assignee === me.user_id && t.answer !== 'wait');
  const toAnswer = () => rows('tasks', (t) => open(t) && t.answer === 'wait' && canAnswer(t));                 // esperando o meu aceite
  const asked = () => rows('tasks', (t) => open(t) && t.answer === 'change' && isBoss(t) && t.ask_by !== me.user_id);   // pediram alteração, e eu resolvo
  const extra = (t) => t.due && t.due_base && t.due > t.due_base ? Math.round((toDate(t.due) - toDate(t.due_base)) / 864e5) : 0;
  const extText = (t) => 'prazo estendido em ' + many(extra(t), 'dia', 'dias');
  const holder = (t) => t.assignee ? who(t.assignee) : S.areas.has(t.area_id) ? 'alguém de ' + S.areas.get(t.area_id).name : 'alguém';
  const dueChip = (due, done) => due && h('span.due', { class: done ? '' : daysTo(due) < 0 ? 'is-late' : daysTo(due) < 2 ? 'is-near' : '' }, icon('cal'), !done && daysTo(due) < 0 ? 'atrasada, ' + dueText(due) : dueText(due));
  function tick(t) {
    const on = t.status === 'done';
    return h('button.tick', { type: 'button', role: 'checkbox', 'aria-checked': String(on), 'aria-label': (on ? 'Reabrir: ' : 'Marcar como feita: ') + t.title, 'data-k': 'tick-' + t.id, onclick: (e) => { if (!on) cheer(e.currentTarget); save('tasks', t.id, on ? { status: 'todo' } : { status: 'done' }); } }, icon('check'));
  }
  function bits(t, project) {
    const ck = kidsOf('checks', 'task_id', t.id), cm = kidsOf('comments', 'task_id', t.id).filter((c) => !SYSTEM[c.kind]).length, p = project && S.projects.get(t.project_id);
    return h('div.bits', null, p && h('span.bits__p', null, gameIcon(p, 'gi--s'), p.name), t.status !== 'done' && (t.answer === 'wait' ? h('span.st', null, 'esperando aceite') : t.answer === 'change' ? h('span.st.is-ask', null, 'pediu alteração') : null), chip(t.area_id), t.priority > 0 && t.status !== 'done' && h('span.prio', { class: t.priority > 1 ? 'is-top' : '' }, icon('flag'), PRIO[t.priority]), dueChip(t.due, t.status === 'done'), extra(t) > 0 && h('span.ext', null, icon('clock'), extText(t)),
      ck.length > 0 && h('span.bit', null, icon('list'), ck.filter((c) => c.done).length + ' de ' + ck.length), cm > 0 && h('span.bit', null, icon('chat'), cm, h('span.sr', null, ' comentários')));
  }
  // a imagem que mostra o que é a tarefa: a primeira das referências dela
  const artOf = (r) => !r ? null : r.kind === 'image' ? r : special(r) ? ideaPics(r)[0] || null : null;
  const coverOf = (t) => { for (const id of t.refs) { const a = artOf(get('refs', id)); if (a) return a; } return null; };
  function taskRow(t, project, acts) {
    const n = nth.get(t.id) || 0, art = coverOf(t); nth.set(t.id, n + 1);      // a mesma tarefa pode estar em duas listas da tela
    return h('li.trow', { class: t.status === 'done' ? 'is-done' : '', 'data-fl': n ? null : 't-' + t.id }, tick(t), h('div.trow__b', null, h('a.trow__t', { href: href(t.project_id, 'tarefas', t.id), 'data-k': 'open-' + t.id }, t.title), bits(t, project), acts && h('div.trow__a', null, acts)), art && h('span.trow__i', null, pic('row' + n + t.id, art.thumb || art.path, '')), t.assignee && t.assignee !== (project && me.user_id) && face(t.assignee));
  }
  function filtered(pid) {
    const q = plain(ui.q);
    return rows('tasks', (t) => t.project_id === pid && (!ui.who || (ui.who === '-' ? !t.assignee : t.assignee === ui.who)) && (!ui.area || (ui.area === '-' ? !S.areas.has(t.area_id) : t.area_id === ui.area)) && (!ui.late || (t.status !== 'done' && t.due && daysTo(t.due) < 0)) && (!q || plain(t.title + ' ' + t.body).includes(q)));
  }
  // Uma tarefa repetida não entra: o nome é um só em cada jogo, sem contar acento, maiúscula e o ponto do fim. O que está na lixeira não conta.
  const same = (x) => plain(x).replace(/[\s.,;:!]+$/, ''), sameTask = (pid, title) => { const k = same(title); return k && rows('tasks', (t) => t.project_id === pid && same(t.title) === k)[0]; };
  const whereIs = (t) => 'já está neste jogo, em ' + (STATUS.find((x) => x[0] === t.status) || STATUS[0])[1] + (t.assignee ? ', com ' + who(t.assignee) : '');
  const repeated = (t) => 'Tarefa repetida: “' + brief(t.title, 60) + '” ' + whereIs(t) + '.';
  function newTask(pid, title, status, more) {
    const old = sameTask(pid, title); if (old) { toast(repeated(old), 'Abrir a que existe', () => { location.hash = href(pid, 'tarefas', old.id); }, 'top'); return false; }      // false: o texto volta para o campo
    const f = {}; if (ui.who && ui.who !== '-') f.assignee = ui.who; if (ui.area && ui.area !== '-') f.area_id = ui.area; ui.late = false; if (f.assignee && !inArea(S.members.get(f.assignee), f.area_id)) { delete f.assignee; ui.who = ''; } if (ui.q && !plain(title).includes(plain(ui.q))) ui.q = '';      // com a busca ligada, a tarefa nova sumiria
    const m = add('tasks', { project_id: pid, title, status, position: nextPos(rows('tasks', (t) => t.project_id === pid && t.status === status)), ...f, ...more }); wrote = m.id; return m;
  }
  // queue: as tarefas na ordem em que a tela as mostra, para o painel passar de uma para a outra
  let queue = [], held = [], autoDay = [];      // held: a mesma ordem, guardada enquanto o painel está aberto (marcar como feita muda a tarefa de lugar na tela)
  const keep2 = (k, v) => { try { localStorage.setItem('hr-workspace-' + k, v); } catch (e) {} };
  const byDue = (a, b) => (a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : b.priority - a.priority || byPos(a, b);
  function tasksView(p) {
    const every = rows('tasks', (t) => t.project_id === p.id), all = filtered(p.id), any = every.length > 0, filtering = !!(ui.who || ui.area || ui.q || ui.late);
    const view = (id, ic, label) => h('button.seg__b', { type: 'button', 'aria-pressed': String(ui.view === id), 'aria-label': label, title: label, 'data-k': 'view-' + id, onclick: () => { ui.view = id; keep2('view', id); draw(true); } }, ui.view === id && h('i.seg__on', { 'data-fl': '~seg' }), icon(ic), h('span', null, label));
    const search = h('input.input.input--find', { type: 'search', placeholder: 'Procurar', 'aria-label': 'Procurar tarefa', 'data-k': 'tq', value: ui.q, oninput: () => { ui.q = search.value; draw(true); } });
    const bar = h('div.tools', null, btn('Mandar tarefa', () => taskBox(p.id), '.btn--solid', 'send'), btn('Dar um aviso', () => noticeBox(p.id), '.btn--warn', 'mega', { title: 'Dar um aviso' }), btn('Importar', () => openPack(p.id), '.btn--text.btn--import', 'down', { title: 'Criar tarefas ou avisos de um arquivo' }), owner() && any && btn('Limpar', () => clearTasks(p.id), '.btn--text.btn--clear', 'trash', { title: 'Limpar todas as tarefas deste jogo (só você vê este botão)' }), h('span.grow'), any && search,
      h('div.seg.seg--view', { role: 'group', 'aria-label': 'Como mostrar' }, view('board', 'board', 'Quadro'), view('list', 'list', 'Lista'), view('cal', 'cal', 'Calendário')));
    const show = ui.view === 'cal' ? calView(p, all) : ui.view === 'list' ? listView(p, all) : boardView(p, all);
    return [bar, noticeStrip(p), any && filters(p, every, all, filtering), !any && h('p.tip', null, 'Escreva a primeira tarefa e aperte Enter. Dá para escrever várias seguidas e abrir cada uma depois para pôr pessoa, prazo e itens de marcar.'), any && filtering && !all.length && h('p.tip', null, 'Nenhuma tarefa com esse filtro.'), show].flat();
  }
  // os filtros ficam à vista, com quantas tarefas abertas há em cada um: um clique liga, outro desliga
  function filters(p, every, all, filtering) {
    const on = every.filter((t) => t.status !== 'done'), late2 = on.filter((t) => t.due && daysTo(t.due) < 0).length, count = (f) => on.filter(f).length, none = on.some((t) => !S.areas.has(t.area_id));
    const pill = (k, label, n, is, flip, more) => h('button.pill', { type: 'button', 'aria-pressed': String(is), 'data-k': 'f-' + k, onclick: () => { flip(); draw(true); }, ...more }, label, n !== null && h('span.pill__n', null, n));
    const mineN = count((t) => t.assignee === me.user_id), who2 = people('').slice(1).map(([id]) => id).filter((id) => id !== me.user_id && (ui.who === id || on.some((t) => t.assignee === id)));
    return h('div.sift', null, h('div.pills', { role: 'group', 'aria-label': 'Filtrar', 'data-scroll': 'pills' }, pill('all', 'Todas', on.length, !filtering, () => { ui.who = ui.area = ui.q = ''; ui.late = false; }), pill('me', 'Minhas', mineN, ui.who === me.user_id, () => { ui.who = ui.who === me.user_id ? '' : me.user_id; }),
      (late2 > 0 || ui.late) && pill('late', 'Atrasadas', late2, ui.late, () => { ui.late = !ui.late; }, { class: 'pill--late' }),
      rows('areas').filter((a) => ui.area === a.id || on.some((t) => t.area_id === a.id)).map((a) => pill(a.id, a.name, count((t) => t.area_id === a.id), ui.area === a.id, () => { ui.area = ui.area === a.id ? '' : a.id; }, { class: 'pill--hue', hue: a.color })), (none || ui.area === '-') && pill('-', 'Sem função', count((t) => !S.areas.has(t.area_id)), ui.area === '-', () => { ui.area = ui.area === '-' ? '' : '-'; }),
      who2.map((id) => pill(id, [face(id, 'face--s'), who(id).split(' ')[0]], count((t) => t.assignee === id), ui.who === id, () => { ui.who = ui.who === id ? '' : id; }, { class: 'pill--who', title: 'Com ' + who(id) }))), ui.view === 'list' && h('label.join', null, h('span', null, 'Juntar por'), pick('Juntar por', ui.group, GROUPS, (v) => { ui.group = v; keep2('group', v); draw(true); }, 'input--slim')));
  }
  function boardView(p, all) {
    queue = []; const cols = STATUS.map(([id, label]) => {
      let list = all.filter((t) => t.status === id); const total = list.length;
      if (id === 'done') { list.sort((a, b) => (a.done_at || '9') < (b.done_at || '9') ? 1 : -1); if (!ui.doneAll) list = list.slice(0, 15); }
      queue.push(...list.map((t) => t.id));
      const more = total > list.length && btn('Mostrar mais ' + (total - list.length), () => { ui.doneAll = true; draw(true); }, '.btn--text'), addBox = id !== 'done' && quick('new-' + id, '+ Nova tarefa', (v) => newTask(p.id, v, id));
      const head = h('h2.col__h', { hue: TONE[id], 'data-fl': 'h-' + id }, h('i.dot', { class: 'dot--' + id }), label, h('span.col__n', null, total)), ul = h('ul.col__l', { 'data-status': id, 'data-scroll': 'col-' + id }, list.map((t) => taskCard(p, t)));
      return h('section.col', { hue: TONE[id], ondragover: (e) => over(e, ul), ondragleave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) mark(null); }, ondrop: (e) => drop(e, ul, id, p.id) }, head, ul, more, addBox);
    });
    return h('div.board', { 'data-scroll': 'board' }, cols);
  }
  function taskCard(p, t) {
    const done = t.status === 'done', art = !done && coverOf(t), ck = kidsOf('checks', 'task_id', t.id), a = S.areas.get(t.area_id);
    return h('li.card', { class: done ? 'is-done' : '', hue: a ? a.color : '#c6cee0', draggable: true, 'data-id': t.id, 'data-fl': 't-' + t.id, ondragstart: (e) => { dragging = t.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.title); setTimeout(() => e.target.classList.add('is-drag'), 0); }, ondragend: () => { dragging = null; mark(null); if (jump) { jump[0].scrollTop = jump[1]; jump = null; } draw(true); } },
      h('div.card__top', null, tick(t), h('a.card__t', { href: href(p.id, 'tarefas', t.id), draggable: false, 'data-k': 'open-' + t.id }, t.title), art && h('span.card__i', null, pic('cov' + t.id, art.thumb || art.path, ''))), h('div.card__foot', null, bits(t), t.assignee && face(t.assignee)), !done && ck.length > 0 && h('i.card__line', { fill: Math.round(ck.filter((c) => c.done).length / ck.length * 100) + '%' }));
  }
  // A lista: uma linha por tarefa, com as mesmas colunas sempre, junta pela situação, função, pessoa ou prazo
  const GROUPS = [['status', 'Situação'], ['area', 'Função'], ['who', 'Pessoa'], ['due', 'Prazo']];
  function listView(p, all) {
    const g = ui.group, on = all.filter((t) => t.status !== 'done').sort(byDue), done = all.filter((t) => t.status === 'done').sort((a, b) => (a.done_at || '9') < (b.done_at || '9') ? 1 : -1), l = [];
    const put2 = (key, head, list, more) => l.push({ key, head, list, ...more }), name = (label, hue) => h('h2.col__h', { hue }, hue && h('i.dot.dot--done'), label);
    if (g === 'status') STATUS.forEach(([id, label]) => { const x = id === 'done' ? done : on.filter((t) => t.status === id).sort(byPos); if (x.length || id === 'todo') put2(id, h('h2.col__h', { hue: TONE[id] }, h('i.dot', { class: 'dot--' + id }), label), x, { add: id !== 'done' && id }); });
    else if (g === 'area') { rows('areas').forEach((a) => { const x = on.filter((t) => t.area_id === a.id); if (x.length) put2(a.id, [name(a.name, a.color), h('span.pile__f', null, rows('members', (m) => m.active && m.areas.includes(a.id)).map((m) => face(m.user_id, 'face--s')))], x); }); const x = on.filter((t) => !S.areas.has(t.area_id)); if (x.length) put2('-', name('Sem função'), x); }
    else if (g === 'who') { rows('members', (m) => m.active).sort((a, b) => (b.user_id === me.user_id) - (a.user_id === me.user_id)).forEach((m) => { const x = on.filter((t) => t.assignee === m.user_id); if (x.length || !(ui.who || ui.area || ui.q || ui.late)) put2(m.user_id, [face(m.user_id), h('h2.col__h', null, h('a.pile__t', { href: '#/time/' + m.user_id }, m.name)), h('span.bits', null, areasOf(m).map((a) => chip(a.id)))], x); }); const x = on.filter((t) => !t.assignee || !(S.members.get(t.assignee) || {}).active); if (x.length) put2('-', name('Ninguém pegou ainda'), x); }
    else [['late', 'Atrasadas', (n) => n < 0], ['now', 'Hoje e amanhã', (n) => n >= 0 && n < 2], ['week', 'Nos próximos 7 dias', (n) => n >= 2 && n <= 7], ['after', 'Depois', (n) => n > 7]].map(([k, label, test]) => [k, label, on.filter((t) => t.due && test(daysTo(t.due)))]).concat([['none', 'Sem prazo', on.filter((t) => !t.due)]]).forEach(([k, label, x]) => { if (x.length) put2(k, name(label), x); });
    if (g !== 'status' && done.length) put2('done', h('h2.col__h', { hue: TONE.done }, h('i.dot.dot--done'), 'Feitas'), done);
    queue = [];
    return h('div.table', { class: 'by-' + g + (all.some(coverOf) ? ' has-art' : '') }, h('div.table__h', null, h('span', null, 'Tarefa'), h('span.c-area', null, 'Função'), h('span.c-who', null, 'Com quem'), h('span.c-status', null, 'Situação'), h('span.c-due', null, 'Prazo'), h('span.c-ck', null, 'Itens')),
      l.map((x) => { const cap = x.key === 'done' && !ui.doneAll ? 15 : 1e9, list = x.list.slice(0, cap); queue.push(...list.map((t) => t.id)); return h('section.group', { 'data-g': x.key }, h('div.pile', null, x.head, h('span.col__n', null, x.list.length)), list.length ? h('ul.tlist', null, list.map((t) => taskLine(t, x.key === 'done' && g))) : g === 'who' && h('p.none', null, 'Nada aberto.'), x.list.length > list.length && btn('Mostrar mais ' + (x.list.length - list.length), () => { ui.doneAll = true; draw(true); }, '.btn--text'), x.add && h('div', { 'data-fl': 'q-' + x.add }, quick('new-' + x.add, '+ Nova tarefa', (v) => newTask(p.id, v, x.add)))); }));
  }
  function taskLine(t, own) {      // own: em Feitas, quem fez ou a função, quando a coluna deles não está na tela
    const done = t.status === 'done', ck = kidsOf('checks', 'task_id', t.id), n = ck.filter((c) => c.done).length, cm = kidsOf('comments', 'task_id', t.id).filter((c) => !SYSTEM[c.kind]).length, art = coverOf(t), a = S.areas.get(t.area_id);
    return h('li.trow.trow--line', { class: done ? 'is-done' : '', hue: a ? a.color : '#c6cee0', 'data-fl': 't-' + t.id }, tick(t), h('span.trow__i', null, art && pic('row0' + t.id, art.thumb || art.path, '')), h('div.trow__b', null, h('a.trow__t', { href: href(t.project_id, 'tarefas', t.id), 'data-k': 'open-' + t.id }, t.title),
      h('span.bits', null, !done && (t.answer === 'wait' ? h('span.st', null, 'esperando aceite') : t.answer === 'change' ? h('span.st.is-ask', null, 'pediu alteração') : null), t.priority > 0 && !done && h('span.prio', { class: t.priority > 1 ? 'is-top' : '' }, icon('flag'), PRIO[t.priority]), extra(t) > 0 && h('span.ext', null, icon('clock'), '+ ' + many(extra(t), 'dia', 'dias')), cm > 0 && h('span.bit', null, icon('chat'), cm, h('span.sr', null, ' comentários')), own === 'who' && t.assignee && h('span.bit', null, face(t.assignee, 'face--s'), who(t.assignee).split(' ')[0]), own === 'area' && chip(t.area_id))),
      h('span.c-area', null, chip(t.area_id)), h('span.c-who', null, t.assignee ? [face(t.assignee, 'face--s'), h('span', null, who(t.assignee).split(' ')[0])] : h('span.none', null, 'ninguém')), h('span.c-status', { hue: TONE[t.status] }, pick('Situação de ' + t.title, t.status, STATUS, (v) => { if (v === 'done') popped.add('tick-' + t.id); save('tasks', t.id, { status: v }); }, 'input--chip')), h('span.c-due', null, dueChip(t.due, done)), h('span.c-ck', null, ck.length > 0 && [h('i.bar', { fill: Math.round(n / ck.length * 100) + '%' }), n + '/' + ck.length]));
  }
  // O calendário: quatro semanas a partir desta, com as tarefas no dia do prazo; o dia escolhido mostra a lista dele embaixo
  function calView(p, all) {
    const plus = (d, n) => { const x = toDate(d); x.setDate(x.getDate() + n); return iso(x); }, monday = plus(today(), -((new Date().getDay() + 6) % 7)), from = ui.cal || monday, cells = Array.from({ length: 28 }, (x, i) => plus(from, i)), to = cells[27], move = (n) => { ui.cal = plus(from, n); ui.day = ''; draw(true); };
    const map = new Map(); all.forEach((t) => { if (t.due) { if (!map.has(t.due)) map.set(t.due, []); map.get(t.due).push(t); } }); map.forEach((l) => l.sort((a, b) => (a.status === 'done') - (b.status === 'done') || byDue(a, b)));
    const busy = cells.filter((d) => map.has(d)), day = cells.includes(ui.day) ? ui.day : autoDay[1] === today() && cells.includes(autoDay[0]) && map.has(autoDay[0]) ? autoDay[0] : busy.find((d) => d >= today() && map.get(d).some((t) => t.status !== 'done')) || busy[busy.length - 1] || (cells.includes(today()) ? today() : from), short = (d) => toDate(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }), long = (d) => toDate(d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    const list = map.get(day) || [], loose = all.filter((t) => !t.due && t.status !== 'done'), before = all.filter((t) => t.due && t.due < from && t.status !== 'done').length; queue = list.concat(loose).map((t) => t.id); autoDay = [day, today()];
    return [h('section.cal', { 'aria-label': 'Calendário' }, h('div.cal__h', null, h('h2', null, short(from) + ' a ' + short(to)), before > 0 && from === monday && btn(many(before, 'atrasada antes desta semana', 'atrasadas antes desta semana'), () => move(-28), '.btn--text.is-bad', null, { 'data-k': 'cal-late' }), from !== monday && btn('Esta semana', () => { ui.cal = ui.day = ''; draw(true); }, '.btn--text'), mini('Semanas anteriores', 'left', () => move(-28)), mini('Próximas semanas', 'right', () => move(28))),
      h('div.cal__w', { 'aria-hidden': 'true' }, ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((x) => h('span', null, x))),
      h('div.cal__g', null, cells.map((d, i) => { const l = map.get(d) || [], left = l.filter((t) => t.status !== 'done').length, max = l.length > 4 ? 3 : 4; return h('button.day', { type: 'button', class: [d < today() && 'is-past', d === today() && 'is-today', left && d < today() && 'is-late'].filter(Boolean).join(' '), 'aria-pressed': String(d === day), 'aria-label': long(d) + (l.length ? ', ' + many(l.length, 'tarefa', 'tarefas') : ''), 'data-k': 'day-' + d, onclick: () => { ui.day = d; draw(true); } },
        h('b', null, +d.slice(8), (!i || d.slice(8) === '01') && h('small', null, ' ' + toDate(d).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''))), l.slice(0, max).map((t) => h('span.day__t', { class: t.status === 'done' ? 'is-done' : '', hue: (S.areas.get(t.area_id) || { color: '#c6cee0' }).color }, t.title)), l.length > max && h('span.day__m', null, 'mais ' + (l.length - max)), l.length > 0 && h('span.day__n', null, l.length)); }))),
      h('div.table.by-cal', { class: list.concat(loose).some(coverOf) ? 'has-art' : '' }, h('section.group', null, h('div.pile', null, h('h2.col__h', null, h('span.up', null, long(day))), h('span.col__n', null, list.length)), list.length ? h('ul.tlist', null, list.map((t) => taskLine(t))) : h('p.none', null, 'Nenhum prazo neste dia.')), loose.length > 0 && h('section.group', null, h('div.pile', null, h('h2.col__h', null, 'Sem prazo'), h('span.col__n', null, loose.length)), h('ul.tlist', null, loose.map((t) => taskLine(t)))))];
  }

  // ---------- Avisos ----------
  // Um aviso não é tarefa: não tem prazo nem "feito", só precisa ser lido. É uma nota (refs) com a etiqueta NOTICE, para uma ou
  // mais funções (TO + o id) ou para todos; as imagens são como as de uma sugestão, e quem leu deixa uma mensagem READ nele.
  const noticesOf = (pid) => rows('refs', (r) => r.project_id === pid && isNotice(r)).reverse(), areasIn = (r) => r.tags.filter((x) => x.startsWith(TO)).map((x) => x.slice(TO.length)).filter((id) => S.areas.has(id));
  const toAll = (r) => !r.tags.some((x) => x.startsWith(TO)), isFor = (r, m) => toAll(r) || areasIn(r).some((id) => m.areas.includes(id)), readsOf = (r) => kidsOf('comments', 'ref_id', r.id).filter((c) => c.body === READ), hasRead = (r, id) => readsOf(r).some((c) => c.created_by === id);
  const readersOf = (r) => rows('members', (m) => m.active && m.user_id !== r.created_by && isFor(r, m)), toRead = () => rows('refs', (r) => isNotice(r) && !parentGone(r) && r.created_by !== me.user_id && isFor(r, me) && !hasRead(r, me.user_id)).reverse();
  const forWhom = (r) => { const l = areasIn(r).map((id) => S.areas.get(id).name); return l.length ? 'para ' + l.join(' e ') : toAll(r) ? 'para todos' : 'para uma função apagada'; }, noticeHue = (r) => (S.areas.get(areasIn(r)[0]) || { color: '#f9c56b' }).color;
  const readIt = (r, e) => { if (hasRead(r, me.user_id)) return; if (e) cheer(e.currentTarget); add('comments', { ref_id: r.id, kind: 'comment', body: READ, images: [] }); toast('Marcado como lido. Quem mandou já sabe.', 'Desfazer', () => readsOf(r).filter((c) => c.created_by === me.user_id).forEach((c) => erase('comments', c.id))); };
  const readBtn = (r) => btn('Li e entendi', (e) => readIt(r, e), '.btn--solid', 'check', { 'data-k': 'rd-' + r.id });
  const openText = new Set();
  function noticeCard(r) {
    const all = openText.has(r.id), long = r.body.length > 420 || r.body.split('\n').length > 7, p = S.projects.get(r.project_id);
    return h('article.notice', { hue: noticeHue(r), 'data-fl': 'av-' + r.id }, h('span.notice__i', { 'aria-hidden': 'true' }, icon('mega')), h('div.notice__b', null, h('p.notice__k', null, 'Aviso ' + forWhom(r), h('span', null, gameIcon(p, 'gi--s'), p.name)), h('h3.notice__t', null, h('a', { href: refAt(r), 'data-k': 'av-' + r.id }, r.title || 'Aviso')),
      r.body && h('div.notice__x', { class: long && !all ? 'is-cut' : '' }, WSDoc.view(r.body)), shots(ideaPics(r), 'av' + r.id), h('div.notice__a', null, readBtn(r), long && btn(all ? 'Mostrar menos' : 'Ler tudo', () => { if (all) openText.delete(r.id); else openText.add(r.id); draw(true); }, '.btn--text', null, { 'data-k': 'rt-' + r.id, 'aria-expanded': String(all) }), h('span.notice__s', null, who(r.created_by) + ', ' + ago(r.created_at)))));
  }
  // na aba Tarefas os avisos ficam numa fileira, à mão de quem está trabalhando
  function noticeStrip(p) {
    const must3 = (r) => r.created_by !== me.user_id && isFor(r, me) && !hasRead(r, me.user_id), l = noticesOf(p.id).sort((a, b) => must3(b) - must3(a)); if (!l.length) return null;
    return h('nav.avisos', { 'aria-label': 'Avisos' }, h('span.avisos__k', null, icon('mega'), l.length === 1 ? 'Aviso' : 'Avisos'), h('ul', { 'data-scroll': 'avisos' }, l.map((r) => { const must = readersOf(r), n = must.filter((m) => hasRead(r, m.user_id)).length, mineU = must3(r); return h('li', null, h('a.aviso', { class: mineU ? 'is-new' : '', href: refAt(r), hue: noticeHue(r), 'data-k': 'as-' + r.id }, h('strong', null, r.title || 'Aviso'), h('span', null, forWhom(r).replace('para ', '')), mineU ? h('b.new.new--t', null, 'Ler') : must.length > 0 && h('span.aviso__n', null, icon('check'), n + '/' + must.length, h('span.sr', null, ' leram')))); })));
  }
  function noticePanel(r) {
    const gal = ideaShots(r), all = gal.flatMap((c) => c.images), mineR = r.created_by === me.user_id, must = readersOf(r), yes = must.filter((m) => hasRead(r, m.user_id)), no = must.filter((m) => !yes.includes(m)), need = !mineR && isFor(r, me) && !hasRead(r, me.user_id), to = areasIn(r);
    const flip = (id) => { const l = r.tags.filter((x) => !x.startsWith(TO)), next = id ? to.includes(id) ? to.filter((x) => x !== id) : [...to, id] : []; if (next.length <= 6) save('refs', r.id, { tags: [...l, ...next.map((x) => TO + x)] }); };
    return [h('div.pan__top', null, h('span.notice__i', { 'aria-hidden': 'true', hue: noticeHue(r) }, icon('mega')), mineR ? field('ref-title-' + r.id, r.title, (v) => save('refs', r.id, { title: v }), { label: 'Título do aviso', cls: 'pan__t', need: true, area: true, rows: 1 }) : h('h2.pan__t', null, r.title)), h('p.idea__f', null, face(r.created_by, 'face--s'), h('span', null, who(r.created_by) + ' avisou ' + ago(r.created_at) + ', ' + forWhom(r))),
      h('section.ans', { class: need ? 'is-mine' : yes.length && !no.length ? 'is-ok' : '' }, h('div.ans__t', null, need ? h('strong', null, 'Este aviso é para você.') : !must.length ? isFor(r, S.members.get(r.created_by) || { areas: [] }) ? 'Mais ninguém para ler ainda.' : 'Ninguém do time tem esta função ainda.' : no.length ? [h('strong', null, yes.length + ' de ' + many(must.length, 'pessoa leu', 'pessoas leram') + '.'), ' Falta ' + no.map((m) => m.name).join(', ') + '.'] : h('strong', null, 'Todo mundo leu.')), need ? h('div.ans__a', null, readBtn(r)) : yes.length > 0 && h('span.slot__f', null, yes.map((m) => face(m.user_id, 'face--s')))),
      mineR ? prose('ref-body-' + r.id, r.body, (v) => save('refs', r.id, { body: v }), { label: 'Texto do aviso', ph: 'Escreva o aviso.', max: 4000, rows: 10 }) : r.body && WSDoc.view(r.body), all.length > 0 && gallery(gal, all, mineR),
      (mineR || owner()) && h('section', null, h('h3.lab', null, 'Para quem'), h('div.chips', null, h('button.fchip.fchip--all', { type: 'button', 'aria-pressed': String(toAll(r)), onclick: () => flip('') }, 'Todos'), rows('areas').map((a) => h('button.fchip', { type: 'button', hue: a.color, 'aria-pressed': String(to.includes(a.id)), 'data-k': 'to-' + a.id, onclick: () => flip(a.id) }, a.name)))), timeline(r, true, gal.concat(readsOf(r)))];
  }
  // o que os avisos dizem desta tarefa: a linha "- Nome da tarefa: ..." do texto, ou só o aviso, se ele é da função dela
  function noticesIn(t) {
    const name = plain(t.title);
    return noticesOf(t.project_id).map((r) => { const line2 = r.body.split('\n').map((x) => /^\s*[-*]\s+(.+?):\s+(.+)$/.exec(x)).find((m) => m && plain(m[1].replace(/\*/g, '')) === name); return line2 || (t.area_id && areasIn(r).includes(t.area_id)) ? { r, text: line2 ? line2[2] : '' } : null; }).filter(Boolean);
  }
  function noticeBox(pid) {
    const k = 'aviso-' + pid; if (sheets.has(k) && sheets.get(k).id) { sheets.delete(k); emptyTray(k); } if (!sheets.has(k)) sheets.set(k, { title: '', body: '', to: [], id: '' });
    const v = sheets.get(k), hold = h('div'), chips = h('div.chips'), hint = h('p.none'), note = h('p.none', { role: 'status' }), name = () => v.title.replace(/\s+/g, ' ').trim(), paintPics = () => { const t = trayView(k, paintPics); hold.replaceChildren(...(t ? [t] : [])); }; let busy = false;
    const paintTo = () => { const f = document.activeElement, was = chips.contains(f) ? f.textContent : '', one = (id, label, hue) => h('button.fchip', { type: 'button', class: id ? '' : 'fchip--all', hue, 'aria-pressed': String(id ? v.to.includes(id) : !v.to.length), onclick: () => { v.to = id ? v.to.includes(id) ? v.to.filter((x) => x !== id) : [...v.to, id].slice(0, 6) : []; paintTo(); } }, label); chips.replaceChildren(one('', 'Todos'), ...rows('areas').map((a) => one(a.id, a.name, a.color))); const e = was && [...chips.children].find((x) => x.textContent === was); if (e) e.focus(); const l = rows('members', (m) => m.active && m.user_id !== me.user_id && (!v.to.length || v.to.some((id) => m.areas.includes(id)))); hint.textContent = l.length ? 'Aparece no Início de ' + l.map((m) => m.name).join(', ') + ', até a pessoa marcar que leu.' : (v.to.some((id) => me.areas.includes(id)) || !v.to.length ? 'Mais ninguém do time ' + (v.to.length ? 'tem esta função' : 'entrou') + ' ainda.' : 'Ninguém do time tem esta função ainda.') + ' O aviso fica na aba Tarefas.'; };
    const title = h('input.input', { type: 'text', maxlength: 200, placeholder: 'Tamanho dos robôs para o mapa', autocomplete: 'off', value: v.title, oninput: () => { v.title = title.value; go2.disabled = busy || !name(); } }), body = h('textarea.input', { rows: 8, maxlength: 4000, placeholder: '- Portão: 36 de altura ou mais\n- Degrau: até 12', value: v.body, oninput: () => { v.body = body.value; } });
    const go2 = h('button.btn.btn--solid', { type: 'submit', disabled: !name() }, 'Avisar'), here = () => askBox.open && askIn.contains(go2), add2 = (f) => { if (f.length && !busy) { fill(k, f); paintPics(); } };
    sheet('Dar um aviso', h('form.askf', { novalidate: true, onpaste: (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); add2(f); } }, ondragover: (e) => { if (hasFiles(e)) e.preventDefault(); }, ondrop: (e) => { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); add2([...e.dataTransfer.files]); } }, onsubmit: async (e) => {
      e.preventDefault(); if (busy || !name()) return; const rest = (text) => { busy = false; title.readOnly = body.readOnly = !!v.id; go2.disabled = !name(); note.textContent = text || ''; }; busy = go2.disabled = title.readOnly = body.readOnly = true; note.textContent = tray(k).length ? 'Enviando as imagens…' : '';
      const images = await sendTray(k, pid); if (!images || !here()) { rest(); return; }
      if (!v.id) { const r = add('refs', { project_id: pid, kind: 'note', title: name(), body: v.body.trim(), tags: [NOTICE, ...v.to.map((id) => TO + id)], position: nextPos(rows('refs')) }); if (!(await r.done)) { rest(); return; } v.id = r.id; }
      if (!(await sendShots(v.id, k))) { rest('O aviso foi, mas falta imagem. Clique de novo para mandar o resto.'); paintPics(); return; }
      sheets.delete(k); trays.delete(k); if (here()) askBox.close(); toast('Aviso dado.');
    } }, h('h2.askf__t', null, 'Dar um aviso'), h('p.askf__b', null, 'Para o que não é tarefa: ninguém precisa aceitar nem entregar, só ler.'), h('label.fld', null, h('span', null, 'Título'), title), h('div.fld', null, h('span', null, 'Para quem'), chips, hint), h('label.fld', null, h('span', null, 'O aviso'), body), hold, h('div.askf__a', null, btn('Imagens', () => chooseFiles(true).then(add2), '', 'image'), h('span.grow'), btn('Cancelar', () => askBox.close(), '.btn--text'), go2), note), 'askb--big'); paintPics(); paintTo(); title.focus();
  }

  // arrastar um cartão: a linha mostra onde ele vai cair
  let line = null, jump = null;      // jump: a coluna levada ao fim, e onde ela estava, para voltar se o cartão seguir para outra
  function mark(ul, before) { if (!line) line = h('li.drop', { 'aria-hidden': 'true' }); if (!ul) { line.remove(); return; } ul.insertBefore(line, before || null); }
  function over(e, ul) { if (!dragging) return; e.preventDefault(); if (jump && jump[0] !== ul) { jump[0].scrollTop = jump[1]; jump = null; } const cards = [...ul.querySelectorAll('.card:not(.is-drag)')], next = e.clientY < ul.getBoundingClientRect().bottom && cards.find((c) => { const b = c.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; }); mark(ul, next); if (!next) { if (!jump) jump = [ul, ul.scrollTop]; ul.scrollTop = ul.scrollHeight; } }
  function drop(e, ul, status, pid) {
    if (!dragging) return; e.preventDefault(); const id = dragging, near = (el, dir) => { while (el && (!el.dataset.id || el.dataset.id === id)) el = el[dir]; return el ? S.tasks.get(el.dataset.id) : null; };
    const a = line && line.parentNode === ul ? near(line.previousElementSibling, 'previousElementSibling') : null, b = line && line.parentNode === ul ? near(line.nextElementSibling, 'nextElementSibling') : null; mark(null); dragging = null;
    const position = status === 'done' ? S.tasks.get(id).position : a && b ? (a.position + b.position) / 2 : a ? a.position + 1024 : b ? b.position - 1024 : nextPos(rows('tasks', (t) => t.project_id === pid && t.status === status));
    fell = id; if (status === 'done' && S.tasks.get(id).status !== 'done') popped.add('tick-' + id); save('tasks', id, { status, position }); draw(true);
  }

  // ---------- Aceitar, pedir alteração, estender ----------
  // As regras são do banco (answer_task e guard_task, em tools/workspace/banco.sql); aqui é só a conversa.
  const replying = new Set();
  function answer(t, what, note, due) { if (replying.has(t.id)) return Promise.resolve(false); replying.add(t.id); draw(true); return run('tasks' + t.id, () => api.answer(t.id, what, note || '', due || null)).then((r) => { replying.delete(t.id); put('tasks', r, true); draw(true); return true; }, (e) => { replying.delete(t.id); oops(e); draw(true); return false; }); }
  function changeBox(t) {
    askSend({ keep: 'change' + t.id, title: 'O que precisa mudar?', body: 'Quem mandou a tarefa recebe o pedido e responde.', ok: 'Pedir alteração', fields: [{ k: 'note', type: 'area', label: 'O que precisa mudar', ph: 'Falta uma referência do templo; não dá para fazer sem o modelo da porta…', max: 2000 }, { k: 'due', type: 'date', label: 'Um prazo melhor (opcional)', min: today() }],
      check: (v) => v.note || v.due ? '' : 'Escreva o que precisa mudar, ou sugira um prazo.' }, (v) => answer(t, 'change', v.note, v.due));
  }
  const plus = (day, n) => { const d = toDate(day); d.setDate(d.getDate() + n); return iso(d); };
  function extendBox(t) {
    const late = t.due && t.due < today(), from = t.due && !late ? t.due : today();
    askSend({ keep: 'extend' + t.id, title: 'Estender o prazo', body: !t.due ? 'Esta tarefa não tinha prazo.' : late ? 'O prazo era ' + dueText(t.due) + (t.due_base && t.due_base < t.due ? ' (o combinado, ' + dueText(t.due_base) + ')' : '') + '. Os botões contam a partir de hoje, e a tarefa fica marcada com todos os dias além do combinado.' : 'O prazo de agora é ' + dueText(t.due) + '. A tarefa fica marcada com os dias a mais.', ok: 'Estender', quick: [1, 2, 3, 7].map((n) => [(late ? 'Hoje + ' : '+ ') + many(n, 'dia', 'dias'), { due: plus(from, n) }]), fields: [{ k: 'due', type: 'date', label: 'Novo prazo', need: true, min: today() }, { k: 'note', type: 'area', label: 'Motivo (opcional)', max: 2000 }],
      check: (v) => !t.due || v.due > t.due ? '' : 'O prazo novo precisa ser depois do atual.' }, (v) => answer(t, 'extend', v.note, v.due));
  }
  function answerBox(t) {
    if (t.status === 'done') return null;
    const box = (cls, text, ...acts) => h('section.ans', { class: cls, 'aria-label': 'Resposta' }, h('div.ans__t', null, text), acts.some(Boolean) && h('div.ans__a', null, acts));
    const off = { disabled: replying.has(t.id) }, yes = (label) => btn(label, () => answer(t, 'accept'), '.btn--solid', 'check', off), no = () => btn('Precisa de alteração', () => changeBox(t), '', null, off), a = S.areas.get(t.area_id);
    if (t.answer === 'none') return box('', 'Ninguém está com esta tarefa.', yes('Pegar para mim'));
    if (t.answer === 'wait') return canAnswer(t) ? box('is-mine', [h('strong', null, t.assignee ? 'Esta tarefa é para você.' : 'Esta tarefa é para ' + (a ? a.name : 'o time') + '.'), ' Você aceita?'], yes('Aceitar'), no()) : box('', 'Esperando ' + holder(t) + ' aceitar.');
    if (t.answer === 'change') return box('is-ask', [h('strong', null, who(t.ask_by) + ' pediu alteração.'), t.ask_note && h('p.ans__n', null, t.ask_note), t.ask_due && h('p', null, 'Prazo pedido: ', h('strong', null, dueText(t.ask_due)), t.due ? ' (agora é ' + dueText(t.due) + ')' : '')],
      isBoss(t) && t.ask_by !== me.user_id && t.ask_due && btn('Aceitar o prazo pedido', () => answer(t, 'agree'), '.btn--solid', 'check', off), isBoss(t) && t.ask_by !== me.user_id && btn('Já ajustei, pedir de novo', () => answer(t, 'again'), '', null, off), canAnswer(t) && yes('Aceitar como está'), t.ask_by === me.user_id && canAnswer(t) && btn('Mudar o pedido', () => changeBox(t)));
    return box(extra(t) ? 'is-ext' : 'is-ok', [h('strong', null, who(t.assignee)), ' aceitou esta tarefa.', extra(t) > 0 && h('p.ans__x', null, icon('clock'), extText(t).replace(/^p/, 'P') + ' (o combinado era ' + dueText(t.due_base) + ')')], (t.assignee === me.user_id || isBoss(t)) && btn('Estender o prazo', () => extendBox(t), '', 'clock'), canAnswer(t) && no());
  }

  // ---------- As referências de uma tarefa ----------
  // cur() devolve os ids de agora, set grava os novos e redraw refaz o pedaço; o mesmo campo serve ao painel e ao Mandar tarefa
  const states = new Map(), st = (id) => { if (!states.has(id)) states.set(id, {}); return states.get(id); };
  const refAt = (r) => href(r.project_id, isIdea(r) ? 'sugestoes' : isNotice(r) ? 'avisos' : isDiary(r) ? 'novidades' : 'refs', r.id), refKind = (r) => isIdea(r) ? 'Sugestão' : isNotice(r) ? 'Aviso' : isDiary(r) ? 'Atualização' : 'Referência';
  function refsField(pid, cur, set, state, redraw, still) {
    const ids = cur(), list = ids.map((id) => get('refs', id)).filter(Boolean), n = uploads.filter((u) => u.pid === pid && u.to === 'mural').length;
    const plug = (id) => { if (id && !cur().includes(id)) { if (cur().length >= 20) toast('Uma tarefa leva até 20 referências.', null, null, true); else set([...cur(), id]); } redraw(); };
    const small = (r, slot) => { const a = artOf(r); return a ? pic(slot + r.id, a.thumb || a.path, refName(r)) : h('span.rf__x', null, icon(r.kind === 'link' ? 'link' : isIdea(r) ? 'idea' : 'note'), refName(r)); };
    const send = (files) => { const w = Promise.all(files.map((f) => upload(f, pid).then(plug))); redraw(); return w; };
    // o link digitado fica guardado em state (a tela se refaz a cada mudança do time); addLink responde se deu certo
    const addLink = state.addLink = async () => {
      const text = (state.url || '').trim(); if (!text) return true; const u = web(full(text)); if (!u || !host(u).includes('.')) { toast('Esse link não parece certo.', null, null, true); return false; }
      state.url = ''; state.link = false; const r = add('refs', { project_id: pid, kind: 'link', url: u, title: '', tags: [], position: nextPos(rows('refs')) }); plug(r.id);
      if (await r.done) return true; set(cur().filter((x) => x !== r.id)); if (state.url) toast('Este link não foi gravado: ' + text, null, null, true); else state.url = text; state.link = true; redraw(); return false;
    };
    const go = () => { const p = state.adding = addLink(); p.then(() => { if (state.adding === p) state.adding = null; }); };
    const link = state.link && h('input.input', { type: 'text', placeholder: 'https://', 'aria-label': 'Link de referência', 'data-k': 'rl-' + pid, maxlength: 2000, value: state.url || '', oninput: () => { state.url = link.value; }, onkeydown: (e) => { if (e.key !== 'Enter') return; e.preventDefault(); go(); } });
    const others = state.mural ? rows('refs', (r) => r.project_id === pid && !special(r) && !ids.includes(r.id)).reverse() : [];
    return h('div.rf', { onpaste: (e) => { const f = [...e.clipboardData.files].filter((x) => /^image\//.test(x.type)); if (f.length && !e.target.closest('textarea')) { e.preventDefault(); send(f); } } },
      list.length > 0 && h('ul.rf__l', null, list.map((r) => h('li.rf__i', null, still ? small(r, 'rfs') : h('a', { href: refAt(r) }, small(r, 'rf')), mini('Tirar ' + refName(r) + ' da tarefa', 'x', () => { set(cur().filter((x) => x !== r.id)); redraw(); }, { 'data-k': 'rx-' + r.id })))),
      n > 0 && h('p.none', { role: 'status' }, 'Enviando ' + many(n, 'imagem', 'imagens') + '…'),
      h('div.rf__a', null, btn('Enviar imagem', () => chooseFiles(true).then(send), '', 'image'), btn('Escolher do mural', () => { state.mural = !state.mural; redraw(); }, '', 'board', { 'data-k': 'rm-' + pid, 'aria-expanded': String(!!state.mural) }), btn('Link', () => { state.link = !state.link; if (!state.link) state.url = ''; redraw(); if (!still) now(); const e = byK('rl-' + pid); if (e) e.focus(); }, '', 'link', { 'aria-expanded': String(!!state.link) })),
      link && h('div.fother', null, link, btn('Adicionar', go)), state.mural && (others.length ? h('ul.rf__m', { 'data-scroll': 'mural' }, others.slice(0, 60).map((r) => h('li', null, h('button', { type: 'button', 'aria-label': 'Juntar ' + refName(r), 'data-k': 'ra-' + r.id, onclick: (e) => { const l = [...e.currentTarget.closest('ul').querySelectorAll('button')], at = l.indexOf(e.currentTarget); plug(r.id); const q = e.detail === 0 && (byK((l[at + 1] || l[at - 1] || { dataset: { k: 'rm-' + pid } }).dataset.k) || byK('rm-' + pid)); if (q) q.focus(); } }, small(r, 'rfm'))))) : h('p.none', null, 'O mural deste jogo não tem outras referências.')));
  }
  // Mandar uma tarefa com tudo de uma vez: ela só aparece para o time quando fica pronta. O rascunho fica se a janela fechar.
  const sheets = new Map();
  function taskBox(pid, from) {
    if (from) { flushAll(); from = get('refs', from.id) || from; }      // o que se acabou de escrever na sugestão vai junto
    const key = from ? 'de-' + from.id : pid; if (!sheets.has(key)) sheets.set(key, { title: from ? from.title : '', body: from ? from.body : '', area_id: S.areas.has(ui.area) ? ui.area : '', assignee: '', due: '', priority: '0', goal_id: '', refs: from ? [from.id] : [], was: from });
    if (from) { const o = sheets.get(key); ['title', 'body'].forEach((f) => { if (o[f] === o.was[f]) o[f] = from[f]; }); o.was = from; if (!o.refs.includes(from.id)) o.refs = [from.id, ...o.refs]; }      // a sugestão mudou desde o rascunho: vale o texto novo, menos no que a pessoa já escreveu aqui
    const v = sheets.get(key), state = v.state = v.state || {}, hold = h('div'), whoBox = h('div'), hint = h('p.none'), bad = h('p.gate__bad', { role: 'alert' }); let busy = false;
    const bad2 = h('p.gate__bad', { role: 'alert' }), twin = () => { const old = sameTask(pid, v.title); if (old) bad2.replaceChildren(repeated(old) + ' ', h('a', { href: href(pid, 'tarefas', old.id), onclick: () => askBox.close() }, 'Abrir a que existe')); return !!old; };
    const sel = (label, k, opts, after) => { const e = h('select.input', { 'aria-label': label, value: v[k], onchange: () => { v[k] = e.value; if (after) after(); } }, opts.map((o) => h('option', { value: o[0] }, o[1]))); if (e.value !== v[k]) { v[k] = ''; e.value = ''; } return e; };
    const paintWho = () => { whoBox.replaceChildren(sel('Com quem', 'assignee', peopleFor(v.area_id, v.area_id ? 'Qualquer um' : 'Ninguém ainda'), paintHint)); paintHint(); };
    const paintHint = () => { hint.textContent = v.assignee === me.user_id ? 'Já fica aceita por você.' : v.assignee ? who(v.assignee) + ' recebe e aceita, ou pede alteração.' : v.area_id ? 'Quem é de ' + S.areas.get(v.area_id).name + ' recebe, e o primeiro que aceitar fica com ela.' : 'Sem função nem pessoa, qualquer um pode pegar.'; };
    const paintRefs = () => { const f = document.activeElement, was = hold.contains(f) && f.dataset.k; swap(hold, [refsField(pid, () => v.refs, (x) => { v.refs = x; }, state, paintRefs, true)]); if (was && !hold.contains(document.activeElement)) { const b = byK('rm-' + pid); if (b) b.focus({ preventScroll: true }); } };
    const title = h('input.input', { type: 'text', maxlength: 200, placeholder: 'Modelo da porta do templo', autocomplete: 'off', value: v.title, oninput: () => { v.title = title.value; bad2.textContent = ''; go2.disabled = busy || !v.title.trim(); } }), body = h('textarea.input', { rows: 4, maxlength: 8000, placeholder: 'Como tem que ficar, o tamanho, onde colocar…', value: v.body, oninput: () => { v.body = body.value; } });
    const due = h('input.input', { type: 'date', min: '2020-01-01', max: '2099-12-31', value: v.due, onchange: () => { v.due = due.value; } }), go2 = h('button.btn.btn--solid', { type: 'submit', disabled: !v.title.trim() }, 'Mandar tarefa');
    const lab = (t, e, cls) => h('label.fld', { class: cls }, h('span', null, t), e), goals = rows('goals', (g) => g.project_id === pid && !g.done);
    sheet('Mandar tarefa', h('form.askf', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); const name = () => v.title.replace(/\s+/g, ' ').trim(); if (!name() || busy) return; const odd = badDate(due); bad.textContent = odd; if (odd) { due.focus(); return; } if (twin()) { title.focus(); return; } if (uploads.some((u) => u.pid === pid)) { toast('Espere as imagens terminarem de enviar.'); return; }
      // o link colado vai junto, mesmo sem o Enter; se a janela for fechada enquanto ele grava, a tarefa não vai
      const t = name(), hold2 = (on) => { busy = title.readOnly = body.readOnly = on; go2.disabled = on || !name(); }; hold2(true); const okLink = (await (state.adding || true)) !== false && await state.addLink(); hold2(false); if (!okLink || !askBox.open || !askIn.contains(go2) || twin()) return;
      const r = add('tasks', { project_id: pid, title: t, body: v.body.trim(), status: 'todo', area_id: v.area_id || null, assignee: v.assignee || null, due: v.due || null, priority: +v.priority, goal_id: v.goal_id || null, refs: v.refs, position: nextPos(rows('tasks', (x) => x.project_id === pid && x.status === 'todo')) });
      sheets.delete(key); askBox.close(); r.done.then((ok) => { if (ok) toast('Tarefa enviada.'); else if (!sheets.has(key)) sheets.set(key, v); });      // não gravou: o rascunho volta
    } }, h('h2.askf__t', null, 'Mandar tarefa'), h('div.fld', null, lab('O que precisa ser feito', title), bad2), h('div.props', null, lab('Função', sel('Função', 'area_id', areaOpts('Nenhuma'), () => { if (!inArea(S.members.get(v.assignee), v.area_id)) v.assignee = ''; paintWho(); })), h('label.fld', null, h('span', null, 'Com quem'), whoBox), lab('Prazo', due), lab('Prioridade', sel('Prioridade', 'priority', PRIO.map((x, i) => [String(i), x]))), goals.length > 0 && lab('Meta', sel('Meta', 'goal_id', [['', 'Nenhuma']].concat(goals.map((g) => [g.id, g.title]))), 'is-wide')), hint, lab('Descrição', body), h('div.fld', null, h('span', null, 'Referências'), hold), bad, h('div.askf__a', null, btn('Cancelar', () => askBox.close(), '.btn--text'), go2)), 'askb--big');
    paintWho(); paintRefs(); title.focus();
  }

  // ---------- Importar: várias tarefas de um arquivo só ----------
  // O arquivo é um .json: { "tarefas": [{ "titulo", "descricao", "funcao", "prazo": "2026-12-26", "prioridade": 0 a 2, "itens": ["texto"],
  // "links": ["https://…"], "imagens": [{ "nome", "dados": "data:image/webp;base64,…" }] }], "avisos": [{ "titulo", "descricao", "funcao",
  // "imagens" }] }. Só o título é obrigatório; um aviso sem função é para todos. Tudo o que vem dele
  // é texto ou imagem, nada vira código, e quem cria as tarefas é a pessoa que importou, com as regras de sempre.
  const plain = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  function readPack(text) {
    const d = JSON.parse(text), str = (x, n) => typeof x === 'string' ? x.replace(/\r/g, '').trim().slice(0, n) : '';
    const image = (x) => {
      const raw = x && typeof x.dados === 'string' ? x.dados : '', cut = raw.indexOf(','), type = ((/^data:(image\/(?:png|jpe?g|webp|gif|avif));base64$/.exec(raw.slice(0, Math.max(0, cut))) || [])[1] || '').replace('jpg', 'jpeg'); if (!type) return null;
      try { const bin = atob(raw.slice(cut + 1)), b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return { file: new File([b], str(x.nome, 80) || 'imagem', { type }) }; } catch (e) { return null; }
    };
    // o que o arquivo tem a mais do que cabe, ou que não dá para abrir, é contado para a janela avisar
    let out2 = 0; const all = Array.isArray(d && d.tarefas) ? d.tarefas : [], some = (x, n, f) => { const from = Array.isArray(x) ? x : [], l = from.slice(0, n).map(f).filter(Boolean); out2 += from.length - l.length; return l; };
    const link = (x) => { const u = str(x, 2000), w = u && web(/^[a-z][a-z\d+.-]*:/i.test(u) ? u : 'https://' + u); return w && host(w).includes('.') ? w : ''; }, day2 = (x) => typeof x === 'string' && /^20\d\d-\d\d-\d\d$/.test(x) && iso(toDate(x)) === x ? x : '';
    const l = all.slice(0, 500).map((t) => t && typeof t === 'object' && str(t.titulo, 200) ? { title: str(t.titulo, 200).replace(/\s+/g, ' '), body: str(t.descricao, 8000), area: str(t.funcao, 30), due: day2(t.prazo), priority: [1, 2].includes(t.prioridade) ? t.prioridade : 0,
      items: some(t.itens, 40, (x) => str(x, 300)), links: some(t.links, 10, link), images: some(t.imagens, 10, image) } : null).filter(Boolean);
    const tell2 = Array.isArray(d && d.avisos) ? d.avisos : [], notes = tell2.slice(0, 50).map((t) => t && typeof t === 'object' && str(t.titulo, 200) ? { notice: true, title: str(t.titulo, 200).replace(/\s+/g, ' '), body: str(t.descricao, 4000), area: str(t.funcao, 30), due: '', priority: 0, items: [], links: [], images: some(t.imagens, 8, image) } : null).filter(Boolean);
    const both = notes.concat(l); both.more = all.length - l.length; both.lost = tell2.length - notes.length; both.out = out2; return both;
  }
  function openPack(pid) {
    const i = h('input', { type: 'file', accept: '.json,application/json' });
    i.addEventListener('change', async () => { const f = i.files[0]; if (!f) return; let l = null; try { if (f.size < 1e8) l = readPack(await f.text()); } catch (e) {} if (l && l.length) packBox(pid, l); else toast('Este não é um arquivo de tarefas ou avisos.', null, null, true); }); i.click();
  }
  // mostra a primeira das que acabaram de entrar, dentro da coluna ou da página
  function reveal(id) {
    const e = app.querySelector('[data-fl="t-' + id + '"]'), c = e && e.closest('.col__l');
    if (c && c.scrollHeight > c.clientHeight + 4) c.scrollTop += e.getBoundingClientRect().top - c.getBoundingClientRect().top - 3; else if (e) e.scrollIntoView({ block: 'nearest' });
  }
  function packBox(pid, list) {
    const have = new Map(), twice = new Map(), seen2 = new Set(), urls = [], groups = [], half = [], words = (x) => plain(x).split(/[^a-z0-9]+/).filter(Boolean); let busy = false;
    const nameOf = (t) => (t.notice ? 'aviso|' : '') + same(t.title), sameNotice = (x) => noticesOf(pid).some((r) => same(r.title) === same(x));
    rows('tasks', (t) => t.project_id === pid).forEach((t) => { const k = same(t.title); have.set(k, have.has(k) ? null : t); }); noticesOf(pid).forEach((r) => have.set('aviso|' + same(r.title), null)); list.forEach((t) => { const k = nameOf(t); twice.set(k, twice.has(k)); });
    list.forEach((t) => {
      const k = nameOf(t), old = !twice.get(k) && have.get(k); t.rep = have.has(k) ? t.notice ? 'este aviso já foi dado neste jogo' : whereIs(sameTask(pid, t.title)) : seen2.has(k) ? 'aparece mais de uma vez no arquivo' : ''; t.on = !t.rep; t.lack = 0; seen2.add(k);      // com dois nomes iguais, não dá para saber qual completar
      // uma importação que caiu no meio pode ter deixado a tarefa sem todos os itens: dá para completar
      if (old) { const has = rows('checks', (c) => c.task_id === old.id).map((c) => plain(c.title)), lack = t.items.filter((x) => !has.includes(plain(x))); if (lack.length) { t.lack = lack.length; t.items = lack; t.id = old.id; t.rep = ''; } }
      if (t.rep) return;      // repetida: não entra em nenhum grupo, só na lista das que ficam de fora
      if (t.lack) { half.push(t); return; }
      let g = groups.find((x) => x.name === t.area && x.first === t.due && !!x.notice === !!t.notice);
      if (!g) { const n = plain(t.area), a = n && (rows('areas').find((x) => plain(x.name) === n) || rows('areas').find((x) => { const w = words(x.name), q = words(t.area); return q.length && w.length && (q.every((y) => w.includes(y)) || w.every((y) => q.includes(y))); })); g = { notice: t.notice, name: t.area, first: t.due, due: t.due, area_id: a ? a.id : t.area ? '+' : '', assignee: '', list: [] }; groups.push(g); }
      g.list.push(t);
    });
    const fresh2 = groups.length; if (half.length) groups.push({ half: true, name: '', first: '', due: '', area_id: '', assignee: '', list: half });      // as que já existem sem todos os itens: só dá para completar, nunca para criar outra
    const left = () => list.filter((t) => t.on && !t.done), go2 = h('button.btn.btn--solid', { type: 'submit' }), bad = h('p.gate__bad', { role: 'alert' }), note = h('p.none', { role: 'status' }), quit = btn('Cancelar', () => askBox.close(), '.btn--text');
    const tell = (l, make2, fill2, one, more, w) => { const f = l.filter((t) => t.lack).length, n = l.length - f; return [(n || !f) && make2 + many(n, one[0], more[0]), f && (n ? fill2.toLowerCase() + f : fill2 + many(f, one[1], more[1])) + (n ? w[f === 1 ? 0 : 1] : '')].filter(Boolean).join(' e '); };
    const tellAll = (l, make2, fill2, one, more, w, two) => { const a = l.filter((t) => t.notice).length, b = l.filter((t) => !t.notice), x = b.length || !a ? tell(b, make2, fill2, one, more, w) : ''; return !a ? x : (x ? x + (b.some((t) => t.lack) ? ', mais ' : ' e ') : make2) + many(a, two[0], two[1]); };
    const count = () => { const l = left(); go2.disabled = busy || !l.length; go2.textContent = busy ? 'Criando…' : l.length ? tellAll(l, 'Criar ', 'Completar ', ['tarefa', 'tarefa'], ['tarefas', 'tarefas'], ['', ''], ['aviso', 'avisos']) : groups.length ? 'Nenhuma escolhida' : 'Nada para criar'; };
    const lab = (t, e) => h('label.fld', null, h('span', null, t), e), locks = [];
    const group = (g) => {
      const whoBox = h('div'), hint = h('p.none'), sel = (label, k, opts, after) => { const e = h('select.input', { 'aria-label': label, value: g[k], onchange: () => { g[k] = e.value; after(); } }, opts.map((o) => h('option', { value: o[0] }, o[1]))); if (e.value !== g[k]) { g[k] = ''; e.value = ''; } locks.push(e); return e; };
      const paintHint = () => { const a = S.areas.get(g.area_id); hint.textContent = g.notice ? !g.area_id ? 'Todo o time vê no Início e marca que leu.' : a && rows('members', (m) => inArea(m, a.id)).length ? 'Quem é de ' + a.name + ' vê no Início e marca que leu.' : 'Ninguém do time tem esta função ainda. O aviso fica na aba Tarefas, à espera.' : g.assignee === me.user_id ? 'Já ficam aceitas por você.' : g.assignee ? who(g.assignee) + ' recebe e aceita, ou pede alteração.' : g.area_id === '+' || (a && !rows('members', (m) => inArea(m, a.id)).length) ? 'Ninguém do time tem esta função ainda. As tarefas ficam esperando até alguém escolher ' + (a ? a.name : g.name) + ' no perfil.' : a ? 'Quem é de ' + a.name + ' recebe, e o primeiro que aceitar cada uma fica com ela.' : 'Sem função nem pessoa, qualquer um pode pegar.'; };
      const paintWho = () => { whoBox.replaceChildren(sel('Com quem', 'assignee', g.area_id === '+' ? [['', 'Qualquer um']] : peopleFor(g.area_id, g.area_id ? 'Qualquer um' : 'Ninguém ainda'), paintHint)); paintHint(); };
      const due = g.input = h('input.input', { type: 'date', min: '2020-01-01', max: '2099-12-31', value: g.due, onchange: () => { g.due = due.value; } }); locks.push(due);
      const e = h('section.pack', null, h('h3.lab', null, g.half ? 'Já existem, com itens faltando' : g.notice ? 'Avisos para ' + (g.name || 'todos') : g.name || 'Sem função', h('span.col__n', null, g.list.length)), !g.half && h('div.props', null, lab(g.notice ? 'Para quem' : 'Função', sel(g.notice ? 'Para quem' : 'Função', 'area_id', areaOpts(g.notice ? 'Todos' : 'Nenhuma').concat(g.area_id === '+' ? [['+', 'Criar ' + g.name]] : []), () => { g.assignee = ''; paintWho(); })), !g.notice && h('label.fld', null, h('span', null, 'Com quem'), whoBox), !g.notice && lab('Prazo', due)), !g.half && hint,
        h('ul.pack__l', null, g.list.map((t) => { const c = h('input.ck__c', { type: 'checkbox', checked: t.on, onchange: () => { t.on = c.checked; count(); } }); locks.push(c); t.box = c; let img = null; if (t.images[0]) { urls.push(URL.createObjectURL(t.images[0].file)); img = h('img', { src: urls[urls.length - 1], alt: '' }); } t.row = h('li', null, h('label.pack__i', null, c, img, h('span', null, t.title, h('small', null, t.lack ? 'já existe, e ' + (t.lack === 1 ? 'falta 1 item' : 'faltam ' + t.lack + ' itens') + ': marque para completar' : [t.images.length && many(t.images.length, 'imagem', 'imagens'), t.items.length && many(t.items.length, 'item', 'itens')].filter(Boolean).join(', '))))); return t.row; }))); paintWho(); return e;
    };
    const here = () => askBox.open && askIn.contains(go2);
    async function make(t, g) {
      const refs = [], tag = g.name.replace(/^[#~]+/, '').slice(0, 24).toLowerCase(); t.sent = t.sent || {};
      if (t.notice) {
        for (const x of t.images) { if (!x.done) x.done = await store(x.file, pid, 'p-', 'aviso'); if (!x.done) return false; }
        if (!t.id) { const r = add('refs', { project_id: pid, kind: 'note', title: t.title, body: t.body, tags: [NOTICE, ...(g.area_id ? [TO + g.area_id] : [])], position: nextPos(rows('refs')) }); if (!(await r.done)) return false; t.id = r.id; }
        while (t.images.length) { if (!(await add('comments', { ref_id: t.id, kind: 'comment', body: '', images: [t.images[0].done] }).done)) return false; t.images.shift(); } return true;
      }
      if (!t.id) for (const x of t.images) { if (!x.id) x.id = await upload(x.file, pid, { title: t.title, tags: tag ? [tag] : [] }); if (!x.id) return false; refs.push(x.id); }
      if (!t.id) for (const u of t.links) { if (!t.sent[u]) { const r = add('refs', { project_id: pid, kind: 'link', url: u, title: '', tags: [], position: nextPos(rows('refs')) }); if (!(await r.done)) return false; t.sent[u] = r.id; } refs.push(t.sent[u]); }
      const to = { area_id: g.area_id || null, assignee: g.assignee || null, due: g.due || null };
      // parou depois de criada, e a pessoa trocou a função, com quem ou o prazo antes de continuar: só o que mudou vai junto
      if (t.to) { const d = Object.fromEntries(Object.entries(to).filter(([k, v]) => v !== t.to[k])); if (Object.keys(d).length && !(await save('tasks', t.id, d))) return false; t.to = to; }
      if (!t.id) { const r = add('tasks', { project_id: pid, title: t.title, body: t.body, status: 'todo', ...to, priority: t.priority, goal_id: null, refs, position: nextPos(rows('tasks', (x) => x.project_id === pid && x.status === 'todo')) }); if (!(await r.done)) return false; t.id = r.id; t.to = to; }
      while (t.items.length) { const title = t.items[0]; if (!(await add('checks', { task_id: t.id, title, position: nextPos(kidsOf('checks', 'task_id', t.id)) }).done)) return false; t.items.shift(); }
      return true;
    }
    async function send(e) {
      e.preventDefault(); if (busy || !left().length) return; const odd = groups.find((g) => g.list.some((t) => t.on && !t.done) && badDate(g.input)); bad.textContent = odd ? badDate(odd.input) : ''; if (odd) { odd.input.focus(); return; }
      busy = true; locks.forEach((x) => { x.disabled = true; }); count(); note.textContent = 'Conferindo o que já existe…'; if (!api.demo) await loadAll().catch(() => {}); note.textContent = ''; if (!here()) return;      // alguém do time pode ter mandado a mesma há pouco
      const total = left().length, late = []; let made = 0, fail = null;
      for (const g of groups) {
        if (fail || !here()) break; if (!g.list.some((t) => t.on && !t.done)) continue;
        if (g.area_id === '+' && g.list.some((t) => t.on && !t.done && !t.id)) { const had = rows('areas').find((x) => plain(x.name) === plain(g.name)); if (had) g.area_id = had.id; else { const r = add('areas', { name: g.name, color: (SUGGEST.find((x) => plain(x[0]) === plain(g.name)) || [0, COLORS[rows('areas').length % COLORS.length]])[1] }); if (await r.done) g.area_id = r.id; else { fail = g.list.find((t) => t.on && !t.done); break; } } }
        for (const t of g.list) { if (!t.on || t.done) continue; if (!here()) break; if (!t.id && (t.notice ? sameNotice(t.title) : sameTask(pid, t.title))) { t.on = t.box.checked = false; t.rep = 'entrou neste jogo há pouco'; t.row.classList.add('is-rep'); t.row.querySelector('small').textContent = (t.notice ? 'Repetido: ' : 'Repetida: ') + t.rep; late.push(t); continue; } note.textContent = 'Criando ' + (made + 1) + ' de ' + total + ': ' + t.title; if (await make(t, g)) { t.done = true; made++; t.row.classList.add('is-done'); } else { fail = t; break; } }
      }
      busy = false; if (!here()) { if (made < total) toast(made + ' de ' + total + ' entraram. Para criar o resto, importe o arquivo de novo.'); return; }
      if (!fail && !made && late.length) { count(); bad.textContent = 'Repetido: tudo isto entrou neste jogo há pouco. Nada foi criado.'; return; }
      if (!fail) { const t = list.find((x) => x.done && !x.notice); askBox.close(); toast(tellAll(list.filter((x) => x.done), '', '', ['tarefa criada', 'tarefa completada'], ['tarefas criadas', 'tarefas completadas'], [' completada', ' completadas'], ['aviso dado', 'avisos dados']) + '.' + (late.length ? ' ' + (late.some((x) => !x.notice) ? many(late.length, 'repetida ficou', 'repetidas ficaram') : many(late.length, 'aviso repetido ficou', 'avisos repetidos ficaram')) + ' de fora.' : '')); now(); if (t) reveal(t.id); return; }
      // o que já foi fica travado; o resto destrava, para dar para pular uma que não entra de jeito nenhum
      locks.forEach((x) => { x.disabled = false; }); list.forEach((t) => { if (t.box && (t.done || t.rep)) t.box.disabled = true; });
      note.textContent = ''; bad.textContent = 'Parou em “' + fail.title + '”. Se foi a internet, clique de novo: continua de onde parou. Se não, desmarque essa para criar as outras.'; count();
    }
    // as repetidas: um alarme no alto e a lista delas no fim, sem como marcar
    const reps = list.filter((t) => t.rep), old2 = reps.concat(half), nT = old2.filter((t) => !t.notice).length, nA = old2.length - nT, one2 = old2.length === 1, thumb = (t) => { if (!t.images[0]) return null; urls.push(URL.createObjectURL(t.images[0].file)); return h('img', { src: urls[urls.length - 1], alt: '' }); };
    const alarm = old2.length > 0 && h('div.rep', { role: 'alert' }, icon('x'), h('p', null, h('strong', null, fresh2 ? [nT && many(nT, 'tarefa repetida', 'tarefas repetidas'), nA && many(nA, 'aviso repetido', 'avisos repetidos')].filter(Boolean).join(' e ') : 'Este arquivo é repetido'), fresh2 ? (one2 ? 'Não vai entrar de novo. Está' : 'Não vão entrar de novo. Estão') + ' no fim desta janela.' : (one2 ? 'O que está nele já existe neste jogo.' : 'Tudo o que está nele já existe neste jogo.') + ' Nada vai ser criado de novo.'));
    const repList = reps.length > 0 && h('section.pack', null, h('h3.lab', null, 'Ficam de fora', h('span.col__n', null, reps.length)), h('ul.pack__l', null, reps.map((t) => h('li.is-rep', null, h('div.pack__i', null, thumb(t), h('span', null, t.title, h('small', null, (t.notice ? 'Repetido: ' : 'Repetida: ') + t.rep)))))));
    const what = list.every((t) => t.notice) ? 'Importar avisos' : list.some((t) => t.notice) ? 'Importar tarefas e avisos' : 'Importar tarefas';
    sheet(what, h('form.askf', { novalidate: true, onsubmit: send }, h('h2.askf__t', null, what), (list.more > 0 || list.lost > 0 || list.out > 0) && h('p.none', null, [list.more > 0 && many(list.more, 'tarefa do arquivo ficou de fora', 'tarefas do arquivo ficaram de fora') + ' (sem título, ou depois da 500ª).', list.lost > 0 && many(list.lost, 'aviso do arquivo ficou de fora', 'avisos do arquivo ficaram de fora') + ' (sem título).', list.out > 0 && many(list.out, 'item, link ou imagem ficou de fora: não abre ou passa', 'itens, links ou imagens ficaram de fora: não abrem ou passam') + ' do limite.'].filter(Boolean).join(' ')), alarm, groups.map(group), repList, h('div.askf__a', null, h('div.pack__s', null, note, bad), quit, go2)), 'askb--big'); count(); go2.focus({ preventScroll: true }); askBox.scrollTop = 0;
    askBox.addEventListener('close', () => urls.forEach((u) => URL.revokeObjectURL(u)), { once: true });
  }

  // ---------- O andamento de uma tarefa: mensagens, imagens do progresso e o que aconteceu ----------
  const SYSTEM = { accept: 1, change: 1, agree: 1, again: 1, extend: 1 };
  const SAID = { accept: 'aceitou a tarefa', change: 'pediu alteração', agree: 'aceitou o prazo pedido', again: 'ajustou e pediu o aceite de novo', extend: 'aumentou o prazo', progress: 'mandou o progresso', finish: 'terminou' };
  const DID = { accept: 'aceitou', change: 'pediu alteração em', agree: 'aceitou o prazo pedido em', again: 'pediu de novo o aceite de', extend: 'aumentou o prazo de', progress: 'mandou o progresso de', finish: 'terminou' };
  // imagens escolhidas que ainda não foram: { file, url } e, depois de enviada, { done: { path, thumb, w, h } }
  const trays = new Map(), tray = (k) => { if (!trays.has(k)) trays.set(k, []); return trays.get(k); };
  function fill(k, files) { const t = tray(k); files.filter((f) => /^image\//.test(f.type)).forEach((f) => { if (t.length < 8) t.push({ file: f, url: URL.createObjectURL(f) }); else toast('São até 8 imagens de cada vez.', null, null, true); }); }
  function trayView(k, redraw) { const t = trays.get(k) || []; return t.length > 0 && h('ul.tray', null, t.map((x, i) => h('li', null, x.url ? h('img', { src: x.url, alt: '' }) : pic('tray' + k, x.done.thumb, ''), mini('Tirar a imagem ' + (i + 1), 'x', () => { if (x.url) URL.revokeObjectURL(x.url); t.splice(t.indexOf(x), 1); redraw(); }, { 'data-k': 'tx-' + k + i })))); }
  async function sendTray(k, pid) { const t = trays.get(k) || []; for (const x of t) if (!x.done) x.done = await store(x.file, pid, 'p-', k); return t.every((x) => x.done) ? t.map((x) => x.done) : null; }
  function emptyTray(k) { (trays.get(k) || []).forEach((x) => { if (x.url) URL.revokeObjectURL(x.url); }); trays.delete(k); }
  function shots(list, slot) { return list.length > 0 && h('ul.shots', null, list.map((x, i) => h('li', null, h('button', { type: 'button', 'aria-label': 'Abrir a imagem ' + (i + 1), 'data-k': 'sh-' + slot + i, onclick: () => look(list, i) }, pic(slot, x.thumb, ''))))); }
  function look(list, i) {
    const show = (n) => { i = (n + list.length) % list.length; hold.replaceChildren(pic('look', list[i].path, 'Imagem ' + (i + 1) + ' de ' + list.length)); num.textContent = (i + 1) + ' de ' + list.length; }, hold = h('div.look__art'), num = h('span.look__n');
    sheet('Imagem', h('div.lookb', { onkeydown: (e) => { if (e.key === 'ArrowLeft') show(i - 1); if (e.key === 'ArrowRight') show(i + 1); } }, h('div.look__bar', null, list.length > 1 && mini('Anterior', 'left', () => show(i - 1)), list.length > 1 && num, list.length > 1 && mini('Próxima', 'right', () => show(i + 1)), mini('Fechar', 'x', () => askBox.close())), hold), 'askb--look', true); show(i); askIn.querySelector('.mini:last-child').focus();
  }
  // destes arquivos, os que podem sair do bucket: os que nada mais mostra depois que as linhas gone (ids) saírem. De uma mensagem
  // ou atualização, só os enviados por ela (/p-): os nomes vêm de quem escreveu, e podiam ser os de uma imagem do mural.
  const shotFiles = (l) => l.flatMap((x) => [x.path, x.thumb]).filter((f) => f.includes('/p-'));
  function spare(files, gone) {
    const used = new Set(), keep = (x) => { used.add(x.path); used.add(x.thumb); }, left = (r) => !gone.has(r.id);
    S.refs.forEach((r) => { if (left(r)) keep(r); }); ['comments', 'news'].forEach((tb) => S[tb].forEach((r) => { if (left(r)) r.images.forEach(keep); }));
    return [...new Set(files)].filter((f) => f && !used.has(f));
  }
  function eraseMsg(c) { const files = spare(shotFiles(c.images), new Set([c.id])); erase('comments', c.id); if (files.length) (chain.get('comments' + c.id) || Promise.resolve()).then(() => { if (!S.comments.has(c.id)) api.removeFiles(files).catch(() => {}); }); }
  const askErase = (c, title) => ask({ title, body: 'Some de vez, para todo mundo. Isto não tem volta.', ok: 'Apagar de vez', bad: true }).then((y) => { if (y) eraseMsg(c); });
  // as mensagens de uma tarefa (task_id) ou de uma referência (ref_id)
  function talk(key, id, skip) {
    const l = kidsOf('comments', key, id).filter((c) => !(skip && skip.includes(c)));
    return h('ul', null, l.map((c) => {
      const t = c.body && h('p.cm__b'), sys = SYSTEM[c.kind], d = c.data; if (t) WSDoc.rich(t, c.body);
      const move = d.to ? (d.from ? ' de ' + dueText(d.from) : '') + ' para ' + dueText(d.to) : '';
      return h('li.cm', { class: sys ? 'cm--sys' : 'cm--' + c.kind }, face(c.created_by, sys ? 'face--s' : ''), h('div', null, h('p.cm__h', null, h('span', null, h('strong', null, who(c.created_by)), SAID[c.kind] && ' ' + SAID[c.kind] + (c.kind === 'change' && move ? ' (prazo' + move + ')' : move)), h('time', { datetime: c.created_at }, ago(c.created_at)),
        (owner() || (c.created_by === me.user_id && !sys)) && mini('Apagar a mensagem', 'trash', () => eraseMsg(c), { 'data-k': 'dc-' + c.id })), t, shots(c.images, 'cm' + c.id)));
    }));
  }
  function timeline(t, ref, skip) {      // ref: uma referência ou sugestão, que só recebe comentários (com imagens, se a pessoa quiser)
    const id = t.id, k = 'cm-' + id, d = drafts.get(k), s0 = st(id), mineNow = t.assignee === me.user_id && t.status !== 'done', may = !['wait', 'change'].includes(t.answer) || canAnswer(t) || owner(), kind = ref || (!may && s0.kind === 'finish') ? 'comment' : s0.kind || (mineNow ? 'progress' : 'comment'), up = uploads.filter((u) => u.to === k).length, pics0 = tray(k);
    const box = h('textarea.input', { 'data-k': k, rows: 2, maxlength: 4000, placeholder: kind === 'comment' ? 'Escreva um comentário' : kind === 'finish' ? 'Conte o que ficou pronto' : 'Conte como está indo', 'aria-label': 'Mensagem', value: d ? d.v : '', oninput: () => { if (box.value) drafts.set(k, { v: box.value, send() {} }); else drafts.delete(k); ready2(); }, onkeydown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) post(); }, onpaste: (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); fill(k, f); draw(true); } } });
    const can = () => !s0.busy && (box.value.trim() || pics0.length || kind === 'finish'), ready2 = () => { send.disabled = !can(); };
    const seg = (v, label) => h('button.seg__b', { type: 'button', 'aria-pressed': String(kind === v), 'data-k': 'kind-' + v, onclick: () => { s0.kind = v; draw(true); } }, label);
    async function post(ev) {
      if (!can()) return; const v = box.value.trim(), from = ev && ev.currentTarget; if (ev && ev.detail === 0) box.focus(); s0.busy = true; draw(true); const images = await sendTray(k, t.project_id); s0.busy = false;
      if (!images) { draw(true); return; }           // uma imagem não foi: tudo continua na caixa, e as que foram não vão de novo
      const held = trays.get(k); trays.delete(k); if ((drafts.get(k) || {}).v && drafts.get(k).v.trim() === v) drafts.delete(k); const e = byK(k); if (e && e.value.trim() === v) e.value = '';
      add('comments', { [ref ? 'ref_id' : 'task_id']: id, kind, body: v, images }).done.then((ok) => { if (ok) { (held || []).forEach((x) => { if (x.url) URL.revokeObjectURL(x.url); }); s0.kind = ''; if (kind === 'finish' && from && panel.open) cheer(byK('post-' + id) || from, true); if (kind === 'finish' && ['todo', 'doing'].includes((S.tasks.get(id) || {}).status)) save('tasks', id, { status: 'review' }); draw(true); } else { if (held) trays.set(k, held.concat(trays.get(k) || [])); back(k, v, '\n'); } });
    }
    const send = btn(kind === 'finish' ? 'Mandar para revisão' : kind === 'progress' ? 'Mandar progresso' : 'Comentar', post, '.btn--solid', null, { disabled: !can(), 'data-k': 'post-' + id });
    return h('section.cms', { ondrop: (e) => { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); fill(k, [...e.dataTransfer.files]); draw(true); } }, ondragover: (e) => { if (hasFiles(e)) e.preventDefault(); } }, h('h3.lab', null, ref ? 'Comentários' : 'Andamento'), talk(ref ? 'ref_id' : 'task_id', id, skip),
      h('div.send', null, !ref && h('div.seg', { role: 'group', 'aria-label': 'O que você vai mandar' }, seg('comment', 'Comentário'), seg('progress', 'Progresso'), may && seg('finish', 'Terminei')), box, trayView(k, () => draw(true)), up > 0 && h('p.none', { role: 'status' }, 'Enviando as imagens…'), h('div.send__a', null, btn('Imagens', () => chooseFiles(true).then((f) => { if (f.length) { fill(k, f); draw(true); } }), '', 'image'), send)));
  }

  // ---------- Metas ----------
  function goalNums(g) { const ts = rows('tasks', (t) => t.goal_id === g.id), d = ts.filter((t) => t.status === 'done').length; return { ts, d, pct: g.done ? 100 : ts.length ? Math.round(d / ts.length * 100) : 0 }; }
  function meter(g) { const n = goalNums(g); return h('div.meter', { 'data-m': g.id, role: 'progressbar', 'aria-valuenow': n.pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Progresso de ' + g.title, fill: n.pct + '%' }); }
  function goalCard(g, full) {
    const n = goalNums(g);
    return h('li.goal', { class: g.done ? 'is-done' : '', 'data-fl': 'g-' + g.id }, h('button.tick', { type: 'button', role: 'checkbox', 'aria-checked': String(g.done), 'aria-label': (g.done ? 'Reabrir a meta: ' : 'Marcar a meta como alcançada: ') + g.title, 'data-k': 'gtick-' + g.id, onclick: (e) => { if (!g.done) cheer(e.currentTarget, true); save('goals', g.id, { done: !g.done }); } }, icon('check')),
      h('div.goal__b', null, h('a.goal__t', { href: href(g.project_id, 'metas', g.id), 'data-k': 'gopen-' + g.id }, g.title), h('div.bits', null, g.done ? h('span.bit', null, 'Alcançada') : dueChip(g.due), h('span.bit', null, n.ts.length ? n.d + ' de ' + n.ts.length + (n.ts.length === 1 ? ' tarefa' : ' tarefas') : 'sem tarefas ligadas')), meter(g),
        full && !g.done && n.ts.some((t) => t.status !== 'done') && h('ul.tlist.tlist--in', null, n.ts.filter((t) => t.status !== 'done').slice(0, 5).map((t) => taskRow(t)))));
  }
  function goalsView(p) {
    const all = rows('goals', (g) => g.project_id === p.id), on = all.filter((g) => !g.done), off = all.filter((g) => g.done);
    return [quick('new-goal', '+ Nova meta', (v) => add('goals', { project_id: p.id, title: v, position: nextPos(all) }), 'input--wide'),
      !all.length && h('p.tip', null, 'Uma meta é onde o jogo precisa chegar: “alfa jogável”, “lançar no dia 20”. Depois, abra cada tarefa e ligue à meta dela: a barra enche sozinha.'),
      h('ul.goals', null, on.map((g) => goalCard(g, true))), off.length > 0 && h('section', null, h('h2.col__h', null, 'Alcançadas', h('span.col__n', null, off.length)), h('ul.goals', null, off.map((g) => goalCard(g))))];
  }

  // ---------- Sugestões ----------
  // Uma sugestão é uma nota (refs) com a etiqueta IDEA, que não dá para escrever à mão (as etiquetas com ~ são da página). Cada
  // imagem dela é uma mensagem só com a imagem, de quem deu a sugestão. Virou tarefa: a tarefa que a tem nas referências.
  const IDEA = '~sugestao', SOLVED = '~feita', NOTICE = '~aviso', TO = '~para:', DIARY = '~diario', READ = '~li', noteOf = (r, t) => r.kind === 'note' && r.tags.includes(t);
  const isIdea = (r) => noteOf(r, IDEA), isNotice = (r) => noteOf(r, NOTICE), isDiary = (r) => noteOf(r, DIARY), special = (r) => isIdea(r) || isNotice(r) || isDiary(r);      // special: não é do mural
  const ideaShots = (r) => kidsOf('comments', 'ref_id', r.id).filter((c) => !c.body && c.created_by === r.created_by && c.images.length === 1), ideaPics = (r) => ideaShots(r).flatMap((c) => c.images);
  const ideaTask = (r) => once('task-of', () => { const m = new Map(); rows('tasks').forEach((t) => t.refs.forEach((id) => { if (!m.has(id)) m.set(id, t); })); return m; }).get(r.id) || null;
  function solved(r) { const t = ideaTask(r); return r.tags.includes(SOLVED) || (!!t && t.status === 'done'); }
  function ideaTick(r, k) {
    const on = solved(r), t = ideaTask(r);
    return h('button.tick', { type: 'button', role: 'checkbox', 'aria-checked': String(on), 'aria-label': (on ? 'Reabrir: ' : 'Marcar como resolvida: ') + (r.title || 'Sugestão'), 'data-k': k + r.id, onclick: (e) => {
      if (on && t && t.status === 'done') { if (r.tags.includes(SOLVED)) save('refs', r.id, { tags: r.tags.filter((x) => x !== SOLVED) }); toast('A tarefa desta sugestão está feita. Reabra a tarefa para voltar.', 'Abrir', () => go(href(t.project_id, 'tarefas', t.id))); return; }
      if (!on) cheer(e.currentTarget); save('refs', r.id, { tags: on ? r.tags.filter((x) => x !== SOLVED) : [...r.tags, SOLVED] });
    } }, icon('check'));
  }
  const ideaState = (r) => { const t = ideaTask(r); return t && h('span.chip', { hue: TONE[t.status] }, t.status === 'done' ? 'Tarefa feita' : 'Virou tarefa'); };
  function ideaCard(r) {
    const l = ideaPics(r), gal = ideaShots(r), n = kidsOf('comments', 'ref_id', r.id).filter((c) => !gal.includes(c)).length, a = areasOf(S.members.get(r.created_by))[0];
    return h('li.idea', { class: solved(r) ? 'is-done' : '', hue: a ? a.color : '#c6cee0', 'data-fl': 'i-' + r.id }, l[0] && h('div.idea__art', null, pic('idea' + r.id, l[0].thumb || l[0].path, ''), l.length > 1 && h('span.idea__n', null, '+' + (l.length - 1))),
      h('div.idea__b', null, h('div.card__top', null, ideaTick(r, 'it-'), h('a.card__t', { href: refAt(r), 'data-k': 'idea-' + r.id }, r.title || 'Sugestão')), r.body && h('p.idea__x', null, r.body.slice(0, 300)),
        h('div.idea__f', null, face(r.created_by, 'face--s'), h('span', null, who(r.created_by) + ', ' + ago(r.created_at)), n > 0 && h('span.bit', null, icon('chat'), n), ideaState(r))));
  }
  function ideasView(p) {
    const all = rows('refs', (r) => r.project_id === p.id && isIdea(r)).reverse(), on = all.filter((r) => !solved(r)), off = all.filter(solved), add2 = () => ideaBox(p.id);
    if (!all.length) return empty('Teve uma ideia para o jogo?', 'Escreva aqui, com imagens se quiser. Qualquer pessoa do time pode sugerir, comentar e transformar em tarefa.', btn('Dar uma sugestão', add2, '.btn--solid', 'idea'));
    return [h('div.tools', null, btn('Dar uma sugestão', add2, '.btn--solid', 'idea')), on.length ? h('ul.ideas', null, on.map(ideaCard)) : h('p.none', null, 'Todas as sugestões foram resolvidas.'),
      off.length > 0 && h('section', null, h('h2.sub', null, 'Resolvidas'), h('ul.ideas', null, off.map(ideaCard)))];
  }
  function ideaBox(pid) {
    const k = 'idea-' + pid; if (sheets.has(k) && sheets.get(k).id) { sheets.delete(k); emptyTray(k); } if (!sheets.has(k)) sheets.set(k, { title: '', body: '', id: '' });
    const v = sheets.get(k), hold = h('div'), paintPics = () => { const t = trayView(k, paintPics); hold.replaceChildren(...(t ? [t] : [])); }, note = h('p.none', { role: 'status' }), name = () => v.title.replace(/\s+/g, ' ').trim(); let busy = false;
    const title = h('input.input', { type: 'text', maxlength: 200, placeholder: 'Um segundo mapa, embaixo da ilha', autocomplete: 'off', value: v.title, oninput: () => { v.title = title.value; go2.disabled = busy || !name(); } }), body = h('textarea.input', { rows: 5, maxlength: 4000, placeholder: 'Como seria, por que ajuda o jogo, onde você viu parecido…', value: v.body, oninput: () => { v.body = body.value; } });
    const go2 = h('button.btn.btn--solid', { type: 'submit', disabled: !name() }, 'Mandar sugestão'), here = () => askBox.open && askIn.contains(go2), add2 = (f) => { if (f.length && !busy) { fill(k, f); paintPics(); } };
    sheet('Dar uma sugestão', h('form.askf', { novalidate: true, onpaste: (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); add2(f); } }, ondragover: (e) => { if (hasFiles(e)) e.preventDefault(); }, ondrop: (e) => { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); add2([...e.dataTransfer.files]); } }, onsubmit: async (e) => {
      e.preventDefault(); if (busy || !name()) return; const rest = (text) => { busy = false; title.readOnly = body.readOnly = !!v.id; go2.disabled = !name(); note.textContent = text || ''; }; busy = go2.disabled = title.readOnly = body.readOnly = true; note.textContent = tray(k).length ? 'Enviando as imagens…' : '';
      const images = await sendTray(k, pid); if (!images || !here()) { rest(); return; }
      if (!v.id) { const r = add('refs', { project_id: pid, kind: 'note', title: name(), body: v.body.trim(), tags: [IDEA], position: nextPos(rows('refs')) }); if (!(await r.done)) { rest(); return; } v.id = r.id; }
      if (!(await sendShots(v.id, k))) { rest('A sugestão foi, mas falta imagem. Clique de novo para mandar o resto.'); paintPics(); return; }
      sheets.delete(k); trays.delete(k); if (here()) askBox.close(); toast('Sugestão enviada. O time já vê.');
    } }, h('h2.askf__t', null, 'Dar uma sugestão'), h('label.fld', null, h('span', null, 'A ideia'), title), h('label.fld', null, h('span', null, 'Explique (opcional)'), body), hold, h('div.askf__a', null, btn('Imagens', () => chooseFiles(true).then(add2), '', 'image'), h('span.grow'), btn('Cancelar', () => askBox.close(), '.btn--text'), go2), note), 'askb--big'); paintPics(); title.focus();
  }
  // as imagens da bandeja k, já enviadas, vão uma por mensagem para a nota id; o que falhar continua na bandeja
  async function sendShots(id, k) { const t = tray(k); while (t.length) { if (!(await add('comments', { ref_id: id, kind: 'comment', body: '', images: [t[0].done] }).done)) return false; const x = t.shift(); if (x.url) URL.revokeObjectURL(x.url); } return true; }
  const gallery = (gal, all, mineR) => h('ul.gal', { class: all.length === 1 ? 'is-one' : '' }, gal.map((c) => c.images.map((x) => h('li', null, h('button.gal__b', { type: 'button', 'aria-label': 'Abrir a imagem ' + (all.indexOf(x) + 1), 'data-k': 'ga-' + c.id, onclick: () => look(all, all.indexOf(x)) }, pic('gal' + c.id, x.thumb || x.path, '')), (mineR || owner()) && mini('Tirar a imagem ' + (all.indexOf(x) + 1), 'trash', () => askErase(c, 'Tirar esta imagem?'), { 'data-k': 'gx-' + c.id })))));
  function ideaPanel(r) {
    const t = ideaTask(r), gal = ideaShots(r), all = gal.flatMap((c) => c.images), mineR = r.created_by === me.user_id, up = uploads.filter((u) => u.to === 'idea' + r.id).length;
    const more = (l) => l.forEach(async (f) => { const x = await store(f, r.project_id, 'p-', 'idea' + r.id); if (x) add('comments', { ref_id: r.id, kind: 'comment', body: '', images: [x] }); });
    return [h('div.pan__top', null, ideaTick(r, 'ip-'), field('ref-title-' + r.id, r.title, (v) => save('refs', r.id, { title: v }), { label: 'A ideia', cls: 'pan__t', need: true, area: true, rows: 1 })), h('p.idea__f', null, face(r.created_by, 'face--s'), h('span', null, who(r.created_by) + ' sugeriu ' + ago(r.created_at))),
      t ? h('section.ans.is-ok', null, h('div.ans__t', null, h('strong', null, t.status === 'done' ? 'Virou tarefa, e está feita.' : 'Virou tarefa.'), ' ', h('a.ans__l', { href: href(t.project_id, 'tarefas', t.id) }, t.title)), bits(t)) : !solved(r) && h('section.ans', null, h('div.ans__t', null, 'O time gostou? Mande para alguém fazer.'), h('div.ans__a', null, btn('Transformar em tarefa', () => taskBox(r.project_id, r), '.btn--solid', 'send'))),
      prose('ref-body-' + r.id, r.body, (v) => save('refs', r.id, { body: v }), { label: 'Explicação', ph: 'Explique a ideia.', max: 4000, rows: 4 }),
      all.length > 0 && gallery(gal, all, mineR),
      up > 0 && h('p.none', { role: 'status' }, 'Enviando ' + many(up, 'imagem', 'imagens') + '…'), mineR && h('div.ans__a', null, btn('Pôr imagens', () => chooseFiles(true).then(more), '', 'image')), timeline(r, true, gal)];
  }

  // ---------- Referências ----------
  const YT = /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/;
  const brief = (x, n) => x.length <= n ? x : x.slice(0, n + 1).replace(/\s+\S*$/, '').slice(0, n).replace(/[\s,.;:]+$/, '') + '…';
  const refName = (r) => r.title || (isDiary(r) ? brief(r.body, 80) || 'Atualização' : '') || (r.kind === 'link' ? host(r.url) : r.kind === 'note' ? 'Nota' : 'Imagem');
  function refList(pid) { return rows('refs', (r) => r.project_id === pid && !special(r) && (!ui.tag || r.tags.includes(ui.tag))).reverse(); }
  function refCard(r) {
    const cm = kidsOf('comments', 'ref_id', r.id).length, yt = r.kind === 'link' && YT.exec(r.url || '');
    const art = r.kind === 'image' ? h('div.ref__art', null, pic('card' + r.id, r.thumb || r.path, r.title || 'Referência de ' + who(r.created_by))) : yt ? h('div.ref__art.ref__art--yt', null, h('img', { src: 'https://i.ytimg.com/vi/' + yt[1] + '/hqdefault.jpg', alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })) : null;
    if (art && r.w && r.h && r.kind === 'image') art.style.setProperty('aspect-ratio', r.w + ' / ' + r.h);
    return h('li.ref', { class: 'ref--' + r.kind, 'data-fl': 'r-' + r.id }, art, h('div.ref__b', null, h('a.ref__t', { href: href(r.project_id, 'refs', r.id), 'data-k': 'ref-' + r.id, class: r.kind === 'image' && !r.title ? 'sr' : '' }, refName(r)), r.kind === 'link' && h('span.ref__h', null, icon('link'), host(r.url)), r.kind === 'note' && r.body && h('p.ref__n', null, r.body.slice(0, 400)),
      (r.tags.length > 0 || cm > 0) && h('div.bits', null, r.tags.map((t) => h('span.tag', null, t)), cm > 0 && h('span.bit', null, icon('chat'), cm))));
  }
  function addLink(pid) {
    ask({ title: 'Guardar um link', ok: 'Guardar', fields: [{ k: 'url', label: 'Link', ph: 'https://', need: true, max: 2000 }, { k: 'title', label: 'Nome (opcional)' }] }).then((v) => {
      if (!v) return; const u = web(/^https?:\/\//i.test(v.url) ? v.url : 'https://' + v.url); if (!u || !host(u).includes('.')) { toast('Esse link não parece certo. Confira se copiou inteiro.', null, null, true); return; }
      add('refs', { project_id: pid, kind: 'link', url: u, title: v.title, tags: ui.tag ? [ui.tag] : [], position: nextPos(rows('refs')) });
    });
  }
  function refsView(p) {
    const all = rows('refs', (r) => r.project_id === p.id && !special(r)), tags = [...new Set(all.flatMap((r) => r.tags))].sort((a, b) => a.localeCompare(b)), list = refList(p.id), up = uploads.filter((u) => u.pid === p.id && u.to === 'mural');
    if (ui.tag && !tags.includes(ui.tag)) { ui.tag = ''; return refsView(p); }
    const t = (v, label) => h('button.tag.tag--b', { type: 'button', 'aria-pressed': String(ui.tag === v), onclick: () => { ui.tag = ui.tag === v ? '' : v; draw(true); } }, label);
    return [h('div.tools', null, btn('Enviar imagens', () => chooseFiles(true).then((f) => uploadMany(f, p.id)), '.btn--solid', 'image'), btn('Guardar link', () => addLink(p.id), '', 'link'), btn('Escrever nota', () => { const r = add('refs', { project_id: p.id, kind: 'note', title: '', tags: ui.tag ? [ui.tag] : [], position: nextPos(rows('refs')) }); editing = 'ref-body-' + r.id; go(href(p.id, 'refs', r.id)); }, '', 'note')),
      tags.length > 0 && h('div.tags', { role: 'group', 'aria-label': 'Filtrar por etiqueta' }, t('', 'Tudo'), tags.map((x) => t(x, x))),
      up.length > 0 && h('p.tip', { role: 'status' }, up.length === 1 ? 'Enviando “' + up[0].name + '”…' : 'Enviando ' + up.length + ' imagens…'),
      all.length || up.length ? h('ul.refs', null, list.map(refCard)) : empty('Nenhuma referência ainda.', 'Arraste imagens para cá, cole com Ctrl+V ou use os botões acima. Links do YouTube mostram a capa do vídeo.')];
  }
  // colar (Ctrl+V) e arrastar imagens, na aba Referências
  document.addEventListener('paste', (e) => {
    const r = me && route(); if (!r || r.tab !== 'refs' || r.item || askBox.open || e.target.closest('input, textarea')) return;
    const f = [...e.clipboardData.files].filter((x) => /^image\//.test(x.type)), s = e.clipboardData.getData('text/plain').trim();
    if (f.length) { e.preventDefault(); uploadMany(f, r.pid); } else if (/^https?:\/\/\S+$/.test(s) && web(s)) { e.preventDefault(); add('refs', { project_id: r.pid, kind: 'link', url: web(s), title: '', tags: ui.tag ? [ui.tag] : [], position: nextPos(rows('refs')) }); }
  });
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  ['dragover', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => {
    if (!hasFiles(e)) return; e.preventDefault(); const r = me && route(), ok = r && r.tab === 'refs' && !r.item; document.body.classList.toggle('is-over', ev === 'dragover' && !!ok);
    if (ev === 'drop' && ok) uploadMany([...e.dataTransfer.files], r.pid);
  }));
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('is-over'); });

  // ---------- Documentos ----------
  const DOCS = [
    ['📄', 'Página em branco', '', []],
    ['📘', 'Documento do jogo (GDD)', 'Documento do jogo', '## A ideia em uma frase\nO que o jogador faz e por que é divertido.\n## O ciclo do jogo\n1. O jogador faz\n1. O jogador ganha\n1. O jogador gasta e volta mais forte\n## Por que ele volta amanhã\n- \n## Lugares do mapa\n- \n## Itens e moedas\n- \n## Passes e produtos\n- \n## O que entra na primeira versão\n[] \n## O que fica para depois\n- \n## Ainda falta decidir\n[] '],
    ['🗓️', 'Reunião', 'Reunião', '## Quem estava\n- \n## O que decidimos\n- \n## Quem faz o quê\n[] ']
  ];
  function template(s) { return !s.length ? [] : s.split('\n').map((l) => /^(- |1\. |\[\] )$/.test(l) ? { ...WSDoc.parse(l + 'x')[0], x: '' } : WSDoc.parse(l)[0]); }
  function newDoc(pid, d) {
    const r = add('docs', { project_id: pid, title: d[2], icon: d[0], position: nextPos(rows('docs', (x) => x.project_id === pid)) });
    const start = template(d[3]); if (start.length) run('docs' + r.id, () => api.docSave(r.id, 0, start)).catch(oops);
    go(href(pid, 'docs', r.id));
  }
  function docsView(p, r) {
    const list = rows('docs', (d) => d.project_id === p.id), d = r.item && get('docs', r.item);
    if (r.item && !d) return [empty('Este documento foi apagado.', 'Dá para recuperar na Lixeira.', h('a.btn', { href: href(p.id, 'docs') }, 'Ver os documentos'))];
    if (d) {
      if (!docView) docView = openDoc(d.id);
      return [h('div.docbar', null, h('a.btn.btn--text', { href: href(p.id, 'docs') }, icon('left'), h('span', null, 'Documentos')), h('span.docbar__s', { role: 'status' }), mini('Copiar o texto', 'note', () => copy(WSDoc.text(docView.ed.blocks()), 'Texto copiado.')), mini('Copiar o link', 'link', () => copy(location.href, 'Link copiado. Só abre para quem é do time.')), mini('Apagar o documento', 'trash', () => { bin('docs', d.id); go(href(p.id, 'docs')); })), 'EDITOR'];
    }
    return [h('div.tools', null, DOCS.map((x) => btn(x[1], () => newDoc(p.id, x), '', 'plus'))),
      list.length ? h('ul.docs', null, list.map((x) => h('li', null, h('a.docl', { href: href(p.id, 'docs', x.id), 'data-k': 'doc-' + x.id }, h('span.docl__i', { 'aria-hidden': 'true' }, x.icon), h('span.docl__t', null, x.title || 'Sem título'), h('span.docl__s', null, who(x.updated_by) + ', ' + ago(x.updated_at)))))) : empty('Nenhum documento ainda.', 'Aqui ficam o documento do jogo, as decisões e o que mais precisar de texto. O modelo de GDD já vem com as perguntas certas.')];
  }
  // Um documento aberto: grava sozinho; se outra pessoa gravou no meio, junta as duas versões (WSDoc.merge) e grava de novo.
  function openDoc(id) {
    const v = { id, version: 0, base: [], timer: 0, saving: false, again: false, ready: false, gone: false, sent: [] };
    const same = WSDoc.equal, blank = (b) => !b.length || (b.length === 1 && b[0].t === 'p' && !b[0].x), dirty = () => v.ready && !same(v.ed.blocks(), v.base) && !(blank(v.base) && blank(v.ed.blocks()));
    const say = (s) => { const e = document.querySelector('.docbar__s'); if (e && !v.gone) e.textContent = s; v.said = s; };
    const pid = S.docs.get(id).project_id;
    v.ed = WSDoc.editor({
      icon, change: () => { if (v.dead) return; say('Escrevendo…'); clearTimeout(v.timer); v.timer = setTimeout(v.flush, 1100); },
      image: (f) => upload(f, pid), pickImage: () => chooseFiles(false).then((f) => f.length ? upload(f[0], pid) : null),
      picture: (ref) => { const r = S.refs.get(ref); return r && !r.deleted_at && r.path ? h('a.blk__img', { href: href(pid, 'refs', ref) }, pic('doc' + ref, r.path, r.title || 'Imagem do documento')) : h('p.blk__lost', null, 'Esta imagem foi apagada das referências.'); }
    });
    v.flush = async () => {
      clearTimeout(v.timer); if (!v.ready || v.dead) return; if (v.saving) { v.again = true; return; } if (!dirty()) { unsaved.delete(v); say(v.version ? 'Salvo' : ''); v.heard(); return; }
      const mine = v.ed.blocks(); v.saving = true; say('Salvando…'); let wait = 0;
      try {
        const r = await run('docs' + id, () => api.docSave(id, v.version, mine));
        if (r.ok) { v.version = r.version; v.base = mine; v.sent = []; say('Salvo'); } else { take(r); wait = 30; }
      } catch (err) {
        if (err.code === '42501') { v.dead = true; v.saving = v.again = false; unsaved.delete(v); say('Não dá mais para gravar aqui. Copie o texto antes de sair.'); oops(err); return; }
        if (v.gone && !v.told) { v.told = true; toast('O documento que você fechou ainda não foi gravado. Não feche a página.', null, null, true); }
        v.sent.push(mine); say('Não salvou. Tentando de novo…'); wait = 4000;
      }
      v.saving = false; if (v.again || dirty()) { v.again = false; wait = wait || 300; } if (wait) { clearTimeout(v.timer); v.timer = setTimeout(v.flush, wait); } else { unsaved.delete(v); v.heard(); }
    };
    // a versão que está no banco pode ser a daqui, de uma gravação que chegou mas cuja resposta se perdeu: então ela é a base
    function take(r) { const mine = r.version === v.version + 1 && v.sent.find((s) => same(s, r.blocks)), m = WSDoc.merge(mine || v.base, v.ed.blocks(), r.blocks); v.sent = []; v.base = r.blocks; v.version = r.version; v.ed.remote(m); }
    v.heard = () => { const d = S.docs.get(id); if (v.ready && !v.saving && !v.pulling && !v.gone && d && d.version > v.version) { v.pulling = true; api.docLoad(id).then((r) => { v.pulling = false; if (!v.saving && r.version > v.version) { take(r); if (dirty()) v.flush(); else { say('Atualizado por ' + who((S.docs.get(id) || {}).updated_by)); v.heard(); } } }, () => { v.pulling = false; }); } };
    v.leave = () => { v.ed.close(); if (dirty() || v.saving) unsaved.add(v); v.flush(); v.gone = true; docView = null; };
    v.dirty = () => dirty() || v.saving;
    v.el = h('article.doc', null, h('div.doc__head'), v.ed.el);
    // a página do documento não é refeita a cada mudança: só o cabeçalho, e o editor continua o mesmo elemento
    v.mount = (main, kids) => {
      const d = S.docs.get(id), at = kids.flat(9).filter(Boolean), i = at.indexOf('EDITOR');
      if (i < 0) { swap(main, kids); return; }
      swap(v.el.firstChild, [h('button.doc__i', { type: 'button', 'aria-label': 'Trocar o ícone', onclick: () => pickIcon('Ícone do documento', ['📄', '📘', '🗓️', '🗺️', '💡', '🎨', '🔊', '💰', '🐞', '📋'], (x) => save('docs', id, { icon: x })) }, d.icon), field('doc-title-' + id, d.title, (x) => save('docs', id, { title: x }), { label: 'Título do documento', ph: 'Sem título', cls: 'doc__t', area: true, rows: 1, next: () => v.ed.focus() })]);
      if (!v.el.isConnected || !main.contains(v.el)) { at[i] = v.el; main.replaceChildren(...at); }
      else { while (v.el.previousSibling) v.el.previousSibling.remove(); at.slice(0, i).forEach((n) => main.insertBefore(n, v.el)); }
      const s = main.querySelector('.docbar__s'); if (s) s.textContent = v.said || '';
    };
    v.el.classList.add('is-loading');
    (chain.get('docs' + id) || Promise.resolve()).then(() => api.docLoad(id)).then((r) => { v.base = r.blocks; v.version = r.version; v.ed.load(r.blocks); v.ready = true; v.el.classList.remove('is-loading'); if (blank(r.blocks) && !v.gone && innerWidth > 760 && document.activeElement.matches('body, #main')) v.ed.focus(); }).catch((err) => { say('Não deu para abrir este documento.'); oops(err); });
    return v;
  }

  // ---------- Atualizações: o trabalho de cada dia ----------
  // Cada pessoa conta o que fez, com imagens se quiser. Ligado a uma tarefa, é o progresso dela (comments); solto, é uma nota
  // (refs) com a etiqueta DIARY, com as imagens como as de uma sugestão. As versões do jogo (news), que só o dono publica,
  // entram no dia delas. O que a página já sabe (tarefa feita, tarefa aceita, sugestão nova) aparece sozinho no resumo do dia.
  const newsOf = (pid) => rows('news', (n) => n.project_id === pid).reverse(), dayOf = (ts) => iso(new Date(ts));
  const postsOf = (pid) => once('posts' + pid, () => {
    const l = newsOf(pid).map((n) => ({ id: n.id, at: n.created_at, by: n.created_by, kind: 'news', n }));
    rows('refs', (r) => r.project_id === pid && isDiary(r)).forEach((r) => l.push({ id: r.id, at: r.created_at, by: r.created_by, kind: 'post', body: r.body, images: ideaPics(r), r }));
    rows('comments', (c) => (c.kind === 'progress' || c.kind === 'finish') && c.task_id).forEach((c) => { const t = S.tasks.get(c.task_id); if (t && t.project_id === pid) l.push({ id: c.id, at: c.created_at, by: c.created_by, kind: c.kind, body: c.body, images: c.images, t, c }); });
    return l.sort((a, b) => a.at < b.at ? 1 : -1);
  });
  const factsOf = (pid) => once('facts' + pid, () => {
    const l = [], once2 = new Set(); S.tasks.forEach((t) => { if (t.project_id === pid && t.done_at) l.push({ at: t.done_at, by: t.assignee || t.done_by, kind: 'done', t }); });      // de quem fez, e não de quem aprovou; e o dia continua contando depois que a tarefa sai do quadro
    rows('comments', (c) => c.kind === 'accept' && c.task_id).forEach((c) => { const t = get('tasks', c.task_id); const k = t && t.id + c.created_by + dayOf(c.created_at); if (t && t.project_id === pid && !once2.has(k)) { once2.add(k); l.push({ at: c.created_at, by: c.created_by, kind: 'took', t }); } });
    rows('refs', (r) => r.project_id === pid && isIdea(r)).forEach((r) => l.push({ at: r.created_at, by: r.created_by, kind: 'idea', r })); return l;
  });
  // a bolinha vermelha: o que os outros contaram e a pessoa ainda não viu, até ela abrir a aba. Quem contou não vê o próprio, e
  // quem entrou no time depois não vê o que é antigo. O que já foi visto fica guardado no navegador de cada um (não no banco);
  // num navegador em que a pessoa nunca abriu a aba, só o dos últimos 7 dias conta como novo.
  const SEEN = 'hr-workspace-news'; let seenNews = {}; const justSeen = new Set();
  const readSeen = () => { if (!api.demo) try { const v = JSON.parse(localStorage.getItem(SEEN)); if (v && typeof v === 'object') for (const k in v) if (typeof v[k] === 'string' && Date.parse(v[k]) > (Date.parse(seenNews[k]) || 0)) seenNews[k] = v[k]; } catch (e) {} return seenNews; };
  window.addEventListener('storage', (e) => { if (e.key === SEEN && ready) draw(); });      // vista em outra aba do navegador
  const newNews = (pid) => { const l = postsOf(pid).filter((x) => x.by !== me.user_id); if (!l.length) return l; const at = Date.parse(readSeen()[me.user_id + pid]) || Math.max(Date.parse(me.created_at) || 0, Date.now() - 6048e5); return l.filter((x) => Date.parse(x.at) > at); };
  function sawNews(r) {
    if (r.tab !== 'novidades') { justSeen.clear(); return; } const l = document.hidden ? [] : newNews(r.pid); if (!l.length) return;
    l.forEach((x) => justSeen.add(x.id)); seenNews[me.user_id + r.pid] = l[0].at; if (!api.demo) try { localStorage.setItem(SEEN, JSON.stringify(seenNews)); } catch (e) {}
  }
  const tagNew = (x, pid) => (justSeen.has(x.id) || newNews(pid).includes(x)) && h('b.new.new--t', null, h('span.sr', null, ', atualização '), 'Nova');
  const dayName = (d) => { const n = daysTo(d), t = toDate(d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); return n === 0 ? 'Hoje' : n === -1 ? 'Ontem' : t; };
  function newsCard(x) {
    const n = x.n;
    return h('article.news', { 'data-fl': 'n-' + n.id }, h('div.news__h', null, h('span.news__i', { 'aria-hidden': 'true' }, icon('play')), h('div', null, h('p.news__k', null, 'Versão do jogo', tagNew(x, n.project_id)), h('h3.news__t', null, n.title), h('p.news__s', null, who(n.created_by) + ' publicou às ' + clock(n.created_at))), mini('Copiar para o Discord', 'note', () => copy('**' + n.title + '**\n' + n.body, 'Texto copiado. É só colar no Discord.'), { 'data-k': 'nc-' + n.id }),
      owner() && mini('Editar a versão', 'more', () => newsBox(n.project_id, n), { 'data-k': 'ne-' + n.id }), owner() && mini('Apagar a versão', 'trash', () => bin('news', n.id), { 'data-k': 'nd-' + n.id })), n.body && WSDoc.view(n.body), shots(n.images, 'nw' + n.id));
  }
  const clock = (ts) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  // o que uma pessoa fez num dia, num cartão só: o que ela contou e, embaixo, o que a página já sabe
  function workCard(p, d, by, posts, facts) {
    const a = areasOf(S.members.get(by))[0], of = (k) => facts.filter((f) => f.kind === k), line2 = (l, ic, cls, verb, more) => l.length > 0 && h('li', { class: cls }, icon(ic), h('p', null, verb + ' ', l.length > 4 && more ? h('strong', null, many(l.length, more[0], more[1])) : l.map((f, i) => [i > 0 && (i === l.length - 1 ? ' e ' : ', '), h('a', { href: f.t ? href(p.id, 'tarefas', f.t.id) : refAt(f.r) }, f.t ? f.t.title : refName(f.r))])));
    return h('article.work', { hue: a ? a.color : '#c6cee0', 'data-fl': 'w-' + d + by }, h('div.work__h', null, face(by), h('h3', null, h('a', { href: '#/time/' + by }, who(by))), a && chip(a.id)),
      posts.map((x) => { const t = x.body && h('div.post__b'), mineX = x.by === me.user_id, n = x.r ? kidsOf('comments', 'ref_id', x.r.id).length - ideaShots(x.r).length : 0; if (t) WSDoc.rich(t, x.body); return h('div.post', { 'data-fl': 'po-' + x.id }, h('p.post__h', null, x.t && h('span', null, x.kind === 'finish' ? 'Terminou ' : 'Avançou em ', h('a', { href: href(p.id, 'tarefas', x.t.id), 'data-k': 'pt-' + x.id }, x.t.title)), h('time', { datetime: x.at }, clock(x.at)), tagNew(x, p.id)),
        t, shots(x.images, 'po' + x.id), h('div.post__a', null, h('a.post__c', { href: x.r ? refAt(x.r) : href(p.id, 'tarefas', x.t.id), 'data-k': 'pc-' + x.id }, icon('chat'), n > 0 ? many(n, 'comentário', 'comentários') : x.r ? 'Comentar' : 'Ver a tarefa'), (mineX || owner()) && mini('Apagar a atualização', 'trash', () => { if (x.r) bin('refs', x.r.id); else askErase(x.c, 'Apagar esta atualização?'); }, { 'data-k': 'px-' + x.id }))); }),
      facts.length > 0 && h('ul.did', null, line2(of('done'), 'check', 'did--ok', 'Concluiu', ['tarefa', 'tarefas']), line2(of('took'), 'tasks', '', 'Pegou', ['tarefa', 'tarefas']), line2(of('idea'), 'idea', '', 'Sugeriu', ['ideia', 'ideias'])));
  }
  // para colar no Discord: o dia inteiro em texto
  function dayText(p, d, people2, news) {
    const LINE = { done: (f) => '- ✅ ' + f.t.title, took: (f) => '- Pegou ' + f.t.title, idea: (f) => '- Sugeriu ' + refName(f.r) }, said = (x) => [x.t && (x.kind === 'finish' ? 'Terminou ' : 'Avançou em ') + x.t.title, x.body || (x.images.length ? many(x.images.length, 'imagem', 'imagens') : '')].filter(Boolean).join(': ').replace(/\n+/g, '\n  ');
    return ['**' + p.name + ': ' + dayName(d).toLowerCase() + (daysTo(d) > -2 ? ', ' + dueDay(d) : '') + '**', ...news.map((x) => '**' + x.n.title + '**' + (x.n.body ? '\n' + x.n.body : '')), ...people2.map(([by, w]) => ['**' + who(by) + '**', ...w.posts.map((x) => '- ' + said(x)), ...w.facts.map((f) => LINE[f.kind](f))].join('\n'))].join('\n');
  }
  const dueDay = (d) => toDate(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');
  function feedView(p) {
    if (ui.feed && ui.feed !== 'news' && !(S.members.get(ui.feed) || {}).active) ui.feed = '';
    const posts = postsOf(p.id), days = new Map(), at = (ts, by) => { const d = dayOf(ts); if (!days.has(d)) days.set(d, { news: [], who: new Map() }); const o = days.get(d); if (!by) return o; if (!o.who.has(by)) o.who.set(by, { posts: [], facts: [] }); return o.who.get(by); }, ok = (by) => !ui.feed || ui.feed === by;
    posts.forEach((x) => { if (x.kind === 'news') { if (!ui.feed || ui.feed === 'news') at(x.at).news.push(x); } else if (ok(x.by)) at(x.at, x.by).posts.push(x); }); if (ui.feed !== 'news') factsOf(p.id).forEach((f) => { if (f.by && ok(f.by)) at(f.at, f.by).facts.push(f); });
    const all = [...days.keys()].sort().reverse(), told = new Set(posts.filter((x) => x.kind !== 'news' && dayOf(x.at) === today()).map((x) => x.by)), nNews = posts.filter((x) => x.kind === 'news').length;
    const pill = (k, label, more) => h('button.pill', { type: 'button', 'aria-pressed': String(ui.feed === k), 'data-k': 'fe-' + (k || 'all'), onclick: () => { ui.feed = ui.feed === k ? '' : k; draw(true); }, ...more }, label);
    return [diaryBox(p), h('div.sift', null, h('div.pills', { role: 'group', 'aria-label': 'Filtrar', 'data-scroll': 'pills' }, pill('', 'Todo o time'), rows('members', (m) => m.active).map((m) => pill(m.user_id, [face(m.user_id, 'face--s'), m.name.split(' ')[0], told.has(m.user_id) && h('span.pill__ok', null, icon('check'), h('span.sr', null, ' já contou hoje'))], { class: 'pill--who', title: m.name + (told.has(m.user_id) ? ' já contou hoje' : ' ainda não contou hoje') })), nNews > 0 && pill('news', 'Versões do jogo')), owner() && btn('Publicar versão do jogo', () => newsBox(p.id), '', 'play')),
      all.length ? h('div.feed', null, all.slice(0, ui.feedDays).map((d) => {
        const o = days.get(d), l = [...o.who].map(([by, w]) => [by, { posts: w.posts, facts: w.facts.sort((a, b) => a.at < b.at ? 1 : -1) }]).sort((a, b) => (b[1].posts.length > 0) - (a[1].posts.length > 0) || (last2(a[1]) < last2(b[1]) ? 1 : -1)), done = l.reduce((n, x) => n + x[1].facts.filter((f) => f.kind === 'done').length, 0);
        return h('section.feed__d', { 'aria-label': dayName(d) }, h('div.feed__h', null, h('h2', null, h('span.up', null, dayName(d))), h('p', null, [daysTo(d) > -2 && dueDay(d), done > 0 && many(done, 'tarefa concluída', 'tarefas concluídas')].filter(Boolean).join(', ')), mini('Copiar o dia para o Discord', 'note', () => copy(dayText(p, d, l, o.news), 'O dia foi copiado. É só colar no Discord.'), { 'data-k': 'dy-' + d })), h('div.feed__l', null, o.news.map(newsCard), l.map(([by, w]) => workCard(p, d, by, w.posts, w.facts))));
      }), all.length > ui.feedDays && btn('Mostrar dias anteriores', () => { ui.feedDays += 10; draw(true); }, '.btn--text', 'down')) : ui.feed ? h('p.none', null, 'Nada por aqui ainda.') : empty('O dia a dia do time fica aqui.', 'Cada um escreve o que fez, com imagens se quiser. As tarefas que ficam prontas entram sozinhas.')];
  }
  const last2 = (w) => (w.posts[0] || w.facts[0] || { at: '' }).at;
  // contar o que fez: a caixa fica sempre no alto da aba, e o que se escreveu não se perde se a pessoa sair dela
  function diaryBox(p) {
    const k = 'di-' + p.id, s0 = st(k), d = drafts.get(k), pics0 = tray(k), up = uploads.filter((u) => u.to === k).length, open2 = rows('tasks', (t) => t.project_id === p.id && (t.id === s0.task || (open(t) && t.assignee === me.user_id))).sort(byDue), t = open2.find((x) => x.id === s0.task) || null, may = t && (!['wait', 'change'].includes(t.answer) || canAnswer(t) || owner()), end2 = !!(t && may && s0.end);
    const box = h('textarea.input', { 'data-k': k, rows: 2, maxlength: 4000, placeholder: 'O que você fez hoje?', 'aria-label': 'O que você fez hoje?', value: d ? d.v : '', oninput: () => { if (box.value) drafts.set(k, { v: box.value, send() {} }); else drafts.delete(k); ready2(); }, onkeydown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) post(); }, onpaste: (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); fill(k, f); draw(true); } } });
    const can = () => !s0.busy && (box.value.trim() || tray(k).length || end2 || s0.id), ready2 = () => { send.disabled = !can(); };
    async function post() {
      if (!can()) return; const v = box.value.trim(), big = end2, task = t; s0.busy = true; draw(true); const images = await sendTray(k, p.id), stop = () => { s0.busy = false; draw(true); };
      if (!images) { stop(); return; }           // uma imagem não foi: tudo continua na caixa, e as que foram não vão de novo
      const clear = () => { if ((drafts.get(k) || {}).v && drafts.get(k).v.trim() === v) drafts.delete(k); const e = byK(k); if (e && e.value.trim() === v) e.value = ''; };
      if (task) { if (!(await add('comments', { task_id: task.id, kind: big ? 'finish' : 'progress', body: v, images }).done)) { stop(); return; } emptyTray(k); clear(); s0.task = s0.end = ''; if (big) { const e = byK('post-' + k); if (e) cheer(e, true); if (['todo', 'doing'].includes((S.tasks.get(task.id) || {}).status)) save('tasks', task.id, { status: 'review' }); } }
      else {
        if (!s0.id) { const r = add('refs', { project_id: p.id, kind: 'note', title: '', body: v, tags: [DIARY], position: nextPos(rows('refs')) }); if (!(await r.done)) { stop(); return; } s0.id = r.id; clear(); }
        if (!(await sendShots(s0.id, k))) { toast('A atualização foi, mas falta imagem. Clique de novo para mandar o resto.', null, null, true); stop(); return; } s0.id = ''; trays.delete(k);
      }
      stop(); toast('Contado. O time já vê.');
    }
    const send = btn(s0.id ? 'Mandar o resto' : 'Contar para o time', post, '.btn--solid', 'send', { disabled: !can(), 'data-k': 'post-' + k });
    return h('section.tell', { 'aria-label': 'Contar o que você fez', ondrop: (e) => { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); fill(k, [...e.dataTransfer.files]); draw(true); } }, ondragover: (e) => { if (hasFiles(e)) e.preventDefault(); } }, face(me.user_id), h('div.tell__b', null, box, trayView(k, () => draw(true)), up > 0 && h('p.none', { role: 'status' }, 'Enviando as imagens…'),
      h('div.tell__a', null, btn('Imagens', () => chooseFiles(true).then((f) => { if (f.length) { fill(k, f); draw(true); } }), '', 'image'), open2.length > 0 && pick('De qual tarefa', t ? t.id : '', [['', 'Sem ligar a uma tarefa']].concat(open2.map((x) => [x.id, x.title])), (v) => { s0.task = v; if (!v) s0.end = ''; draw(true); }, 'input--slim'), t && may && h('button.pill', { type: 'button', 'aria-pressed': String(end2), 'data-k': 'end-' + k, onclick: () => { s0.end = s0.end ? '' : '1'; draw(true); } }, icon('check'), 'Terminei esta tarefa'), h('span.grow'), send)));
  }
  function diaryPanel(r) {
    const gal = ideaShots(r), all = gal.flatMap((c) => c.images), mineR = r.created_by === me.user_id, up = uploads.filter((u) => u.to === 'idea' + r.id).length;
    const more = (l) => l.forEach(async (f) => { const x = await store(f, r.project_id, 'p-', 'idea' + r.id); if (x) add('comments', { ref_id: r.id, kind: 'comment', body: '', images: [x] }); }), text = r.body && h('p.cm__b'); if (text) WSDoc.rich(text, r.body);
    return [h('p.idea__f.idea__f--l', null, face(r.created_by), h('span', null, h('strong', null, who(r.created_by)), ' contou ' + ago(r.created_at))), mineR ? prose('ref-body-' + r.id, r.body, (v) => save('refs', r.id, { body: v }), { label: 'O que você fez', ph: 'O que você fez?', max: 4000, rows: 4 }) : text,
      all.length > 0 && gallery(gal, all, mineR), up > 0 && h('p.none', { role: 'status' }, 'Enviando ' + many(up, 'imagem', 'imagens') + '…'), mineR && h('div.ans__a', null, btn('Pôr imagens', () => chooseFiles(true).then(more), '', 'image')), timeline(r, true, gal)];
  }
  // as últimas, em poucas linhas, para o Início e a Visão geral
  function postLine(x, pid, name) {
    const said = x.kind === 'news' ? 'publicou ' + x.n.title : (x.t ? (x.kind === 'finish' ? 'terminou ' : 'avançou em ') + x.t.title + (x.body ? ': ' : '') : '') + (x.body ? brief(x.body.replace(/[*_`#]/g, ''), 160) : x.t ? '' : 'mandou ' + many(x.images.length, 'imagem', 'imagens'));
    return h('li', null, h('a.lastn', { href: x.r ? refAt(x.r) : href(pid, 'novidades'), 'data-k': 'hn-' + x.id }, face(x.by, 'face--s'), h('span.lastn__b', null, h('strong', null, who(x.by)), ' ' + said), tagNew(x, pid), h('time', { datetime: x.at }, (name ? name + ', ' : '') + ago(x.at))));
  }
  function lastPosts(p) {
    const l = postsOf(p.id).slice(0, 4);
    return h('section.block', null, h('div.block__h', null, h('h2', null, 'Atualizações'), h('a.more', { href: href(p.id, 'novidades') }, l.length ? 'Ver todas' : 'Contar o que fiz')), l.length ? h('ul.newsm', null, l.map((x) => postLine(x, p.id))) : h('p.none', null, 'Ninguém contou nada ainda.'));
  }
  function newsBox(pid, n) {
    const k = 'news-' + (n ? n.id : pid); if (n && sheets.has(k) && sheets.get(k).from !== n.updated_at) { sheets.delete(k); emptyTray(k); }      // alguém mudou desde o rascunho: vale o de agora
    if (!sheets.has(k)) { sheets.set(k, { title: n ? n.title : '', body: n ? n.body : '', from: n && n.updated_at }); if (n) trays.set(k, n.images.map((x) => ({ done: x }))); }
    const v = sheets.get(k), hold = h('div'), paintPics = () => { const t = trayView(k, paintPics); hold.replaceChildren(...(t ? [t] : [])); };
    const title = h('input.input', { type: 'text', maxlength: 200, placeholder: 'Versão 0.3: a ilha nova', autocomplete: 'off', value: v.title, oninput: () => { v.title = title.value; go2.disabled = busy || !v.title.trim(); } }), body = h('textarea.input', { rows: 8, maxlength: 8000, placeholder: '- Ilha nova no norte\n- Porta do templo consertada no celular', value: v.body, oninput: () => { v.body = body.value; } });
    const last = newsOf(pid).find((x) => !n || x.created_at < n.created_at), since = last ? last.created_at : '', until = n ? n.created_at : '9', ready = rows('tasks', (t) => t.project_id === pid && t.status === 'done' && t.done_at > since && t.done_at < until);
    const pull = () => { if (busy) return; const add2 = ready.map((t) => '- ' + t.title).filter((x) => !v.body.split('\n').includes(x)); v.body = [v.body.trim(), ...add2].filter(Boolean).join('\n'); body.value = v.body; };
    const go2 = h('button.btn.btn--solid', { type: 'submit', disabled: !v.title.trim() }, n ? 'Salvar' : 'Publicar para o time'), note = h('p.none', { role: 'status' });
    const close = () => { if (n) { sheets.delete(k); emptyTray(k); } askBox.close(); }, quit = btn('Cancelar', close, '.btn--text'); let busy = false;
    sheet('Versão do jogo', h('form.askf', { novalidate: true, onpaste: (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); fill(k, f); paintPics(); } }, onsubmit: async (e) => {
      e.preventDefault(); const name = () => v.title.replace(/\s+/g, ' ').trim(), rest = () => { busy = quit.disabled = title.readOnly = body.readOnly = false; go2.disabled = !name(); note.textContent = ''; }; if (!name() || busy) return;
      const t = name(); busy = go2.disabled = title.readOnly = body.readOnly = true; note.textContent = (trays.get(k) || []).some((x) => !x.done) ? 'Enviando as imagens…' : ''; const images = await sendTray(k, pid);
      if (!images || !askBox.open || !askIn.contains(go2)) { rest(); return; }      // fechou a janela enquanto as imagens iam: não publica
      quit.disabled = true; const was = n ? n.images : [], row2 = { title: t, body: v.body.trim(), images }, ok = await (n ? save('news', n.id, row2) : add('news', { project_id: pid, ...row2 }).done);
      rest(); if (!ok) return; sheets.delete(k); emptyTray(k); if (askBox.open && askIn.contains(go2)) askBox.close(); toast(n ? 'Atualização salva.' : 'Publicado para o time.');
      const left = spare(shotFiles(was), new Set()); if (left.length) api.removeFiles(left).catch(() => {});
    } }, h('h2.askf__t', null, n ? 'Editar a versão' : 'Publicar versão do jogo'), h('label.fld', null, h('span', null, 'Título'), title), h('label.fld', null, h('span', null, 'O que mudou'), body), ready.length > 0 && h('div', null, btn('Puxar ' + many(ready.length, 'tarefa feita', 'tarefas feitas') + (last ? ' desde a última' : ''), pull, '', 'list')),
      hold, h('div.askf__a', null, btn('Imagens', () => chooseFiles(true).then((f) => { fill(k, f); paintPics(); }), '', 'image'), h('span.grow'), quit, go2), note), 'askb--big'); paintPics(); title.focus();
  }

  // ---------- Reuniões: uns horários, e cada um diz quais pode ----------
  const timeOf = (m, id) => { const x = m.slots.find((k) => k.id === id); return x ? Date.parse(x.at) : 0; };
  const team = () => rows('members', (m) => m.active), votesOf = (m) => rows('votes', (v) => v.meeting_id === m.id && (S.members.get(v.created_by) || {}).active), myVote = (m) => votesOf(m).find((v) => v.created_by === me.user_id);
  const slotsNow = (m) => m.chosen ? m.slots.filter((x) => x.id === m.chosen) : m.slots.filter((x) => Date.parse(x.at) > Date.now());
  // aberta: o horário fechado ainda não passou (vale até 2 horas depois), ou falta escolher entre horários que ainda vêm
  const isOpenMeet = (m) => m.chosen ? timeOf(m, m.chosen) > Date.now() - 72e5 : slotsNow(m).length > 0;
  const openMeets = () => rows('meetings', isOpenMeet).sort((a, b) => (a.chosen ? 0 : 1) - (b.chosen ? 0 : 1) || Date.parse((slotsNow(a)[0] || {}).at) - Date.parse((slotsNow(b)[0] || {}).at));
  const answered = (m) => { const v = myVote(m); return !!v && slotsNow(m).every((x) => v.yes.includes(x.id) || v.nope.includes(x.id)); };
  const kept = new Set(); window.addEventListener('hashchange', () => kept.clear());      // no Início, o cartão que se acabou de responder não sai de baixo do dedo
  function vote(m, id, can) {
    kept.add(m.id);
    const v = myVote(m), was = v && (v.yes.includes(id) ? true : v.nope.includes(id) ? false : null), keep = (l) => (l || []).filter((x) => x !== id && m.slots.some((k) => k.id === x)), yes = keep(v && v.yes), nope = keep(v && v.nope);
    if (was !== can) (can ? yes : nope).push(id); if (v) save('votes', v.id, { yes, nope }); else add('votes', { meeting_id: m.id, yes, nope });      // clicar de novo no mesmo tira a resposta
  }
  function meetCard(m, full) {
    const vs = votesOf(m), all = team(), mine = myVote(m), boss = m.created_by === me.user_id || owner(), now2 = isOpenMeet(m), p = S.projects.get(m.project_id), list = m.chosen ? m.slots.filter((x) => x.id === m.chosen) : m.slots;
    const count = (x) => vs.filter((v) => v.yes.includes(x.id)).length, best = Math.max(0, ...slotsNow(m).map(count)), notes = vs.filter((v) => v.note);
    const slot = (x) => {
      const yes = vs.filter((v) => v.yes.includes(x.id)), no = vs.filter((v) => v.nope.includes(x.id)), gone = Date.parse(x.at) < Date.now(), total = yes.length === all.length, silent = all.filter((a) => !yes.some((v) => v.created_by === a.user_id) && !no.some((v) => v.created_by === a.user_id));
      const what = m.chosen ? null : 'w' + m.id + x.id, say = (can, label) => h('button.say', { type: 'button', 'aria-describedby': what, class: can ? 'say--yes' : 'say--no', 'aria-pressed': String(!!mine && (can ? mine.yes : mine.nope).includes(x.id)), 'data-k': 'v' + (can ? 'y' : 'n') + m.id + x.id, onclick: () => vote(m, x.id, can) }, label);
      return h('li.slot', { class: (gone && !m.chosen ? '' : total ? 'is-all' : !m.chosen && best > 0 && yes.length === best ? 'is-best' : '') + (gone && !m.chosen ? ' is-gone' : '') }, h('div.slot__b', null, !m.chosen && h('p.slot__w', { id: 'w' + m.id + x.id }, m.slots.length > 1 && h('span.slot__o', null, 'Opção ' + (m.slots.indexOf(x) + 1)), h('span', null, when(x.at))), h('p.slot__s', null, gone && !m.chosen ? 'já passou' : total ? 'Todo mundo pode' : yes.length + ' de ' + all.length + (yes.length === 1 ? ' pode' : ' podem')), h('div.slot__f', null, yes.map((v) => face(v.created_by, 'face--s'))),
        full && (no.length > 0 || silent.length > 0) && h('p.slot__m', null, no.length > 0 && 'Não pode: ' + no.map((v) => who(v.created_by)).join(', ') + '. ', silent.length > 0 && 'Sem resposta: ' + silent.map((a) => a.name).join(', ') + '.')),
        now2 && (!gone || m.chosen) && h('div.slot__a', null, say(true, 'Posso'), say(false, 'Não posso'), boss && !m.chosen && btn(m.slots.length > 1 ? 'Escolher' : 'Marcar', () => save('meetings', m.id, { chosen: x.id }).then((ok) => { if (ok) toast('Reunião marcada para ' + when(x.at) + '.', 'Desfazer', () => { if ((S.meetings.get(m.id) || {}).chosen === x.id) save('meetings', m.id, { chosen: null }); }); }), total ? '.btn--solid' : '', null, { 'data-k': 'pickm-' + x.id, 'aria-describedby': what })));
    };
    return h('section.meet', { class: m.chosen ? 'is-set' : '' }, h('div.meet__h', null, h('div', null, h('p.meet__k', null, m.chosen ? now2 ? 'Próxima reunião' : 'Reunião' : now2 ? m.slots.length > 1 ? 'Reunião sem horário ainda' : 'Esperando a resposta do time' : 'Os horários passaram sem ninguém marcar'), m.chosen && h('p.meet__w', null, when(m.slots.find((x) => x.id === m.chosen).at)), h('h2.meet__t', null, m.title), h('p.meet__s', null, p && gameIcon(p, 'gi--s'), (p ? p.name + ', ' : '') + 'proposta por ' + who(m.created_by))),
        boss && mini('Mudar a reunião', 'more', () => meetBox(m), { 'data-k': 'me-' + m.id }), boss && mini('Cancelar a reunião', 'trash', () => bin('meetings', m.id), { 'data-k': 'md-' + m.id })),
      m.body && (() => { const e = h('p.meet__b'); WSDoc.rich(e, m.body); return e; })(),
      h('div.poll', null, !m.chosen && now2 && h('div.poll__h', null, h('h3', null, slotsNow(m).length > 1 ? 'Votação do horário' : 'Você pode neste horário?'), slotsNow(m).length > 1 && h('p', null, 'É uma reunião só. Marque os horários em que você pode, e ' + (boss ? 'depois você escolhe um.' : 'um deles vai ser escolhido.'))), h('ul.slots', null, list.map(slot))),
      notes.length > 0 && h('ul.notes', null, notes.map((v) => h('li', null, face(v.created_by, 'face--s'), h('p', null, h('strong', null, who(v.created_by)), ' pediu para remarcar: ' + v.note), v.created_by === me.user_id && mini('Retirar o pedido', 'x', () => save('votes', v.id, { note: '' }), { 'data-k': 'vn-' + v.id })))),
      now2 && h('div.meet__a', null, btn('Pedir para remarcar', () => askSend({ keep: 'note' + m.id, title: 'Pedir para remarcar: ' + m.title, body: 'Diga quando você consegue.', ok: 'Pedir', fields: [{ k: 'note', type: 'area', label: 'O seu pedido', ph: 'Só consigo depois das 20h, ou no sábado.', need: true, max: 500, value: mine && mine.note }] }, (v) => mine ? save('votes', mine.id, { note: v.note }) : add('votes', { meeting_id: m.id, note: v.note }).done), '.btn--text', 'chat', { 'data-k': 'ask-' + m.id }), boss && m.chosen && btn('Remarcar', () => meetBox(m, true), '.btn--text', 'cal', { 'data-k': 're-' + m.id })), boss && !now2 && !m.chosen && btn('Propor outros horários', () => meetBox(m, true), '', 'cal'));
  }
  function meetView() {
    const on = openMeets(), stuck = rows('meetings', (m) => !isOpenMeet(m) && !m.chosen), old = rows('meetings', (m) => !isOpenMeet(m) && m.chosen).sort((a, b) => timeOf(b, b.chosen) - timeOf(a, a.chosen)).slice(0, 10);
    return [topBar('Reuniões', btn('Propor reunião', () => meetBox(), '.btn--solid', 'plus')), h('p.tip', null, 'Cada cartão é uma reunião. Com mais de um horário possível, o time vota nos que pode e um deles é escolhido. Os horários aparecem no fuso de quem está lendo.'), !on.length && !stuck.length && h('p.none', null, 'Nenhuma reunião marcada.'), h('div.meets', null, on.concat(stuck).map((m) => meetCard(m, true))),
      old.length > 0 && h('section', null, h('h2.sub', null, 'As que já foram'), h('ul.team', null, old.map((m) => h('li.mem', null, h('div.mem__b', null, h('p.mem__n', null, m.title), h('p.mem__s', null, when(m.slots.find((x) => x.id === m.chosen).at) + ', ' + many(votesOf(m).filter((v) => v.yes.includes(m.chosen)).length, 'pessoa podia', 'pessoas podiam')))))))];
  }
  // m: mudar uma reunião; again: propor horários de novo (o fechado deixa de valer, e quem já respondeu responde de novo)
  function meetBox(m, again) {
    const local = (at) => { const d = new Date(at); return iso(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }, had = m && !again ? m.slots : [], fixed = !!m && !!m.chosen && !again, min = local(Date.now());
    const f = [{ k: 'title', label: 'Sobre o que é', ph: 'Reunião da semana', need: true, value: m && m.title }].concat([0, 1, 2].filter(() => !fixed).map((i) => ({ k: 's' + i, type: 'datetime-local', label: ['Horário', 'Outro horário possível (opcional)', 'Mais um horário possível (opcional)'][i], need: !i, min: had[i] ? '' : min, value: had[i] && local(had[i].at) })), [{ k: 'body', type: 'area', label: 'Assunto ou link da chamada (opcional)', max: 4000, value: m && m.body }]);
    askSend({ keep: m ? '' : 'meet', title: again ? 'Remarcar a reunião' : m ? 'Mudar a reunião' : 'Propor reunião', body: fixed ? 'Para mudar o horário, use Remarcar.' : 'É uma reunião só. Se você puser mais de um horário, o time vota nos que pode e depois um é escolhido.', ok: again || !m ? 'Pedir a resposta do time' : 'Salvar', fields: f, check: (v) => { const t = [v.s0, v.s1, v.s2].filter(Boolean); return t.some((x) => isNaN(new Date(x))) ? 'Um dos horários está incompleto.' : new Set(t).size < t.length ? 'Há dois horários iguais.' : t.some((x) => new Date(x) < Date.now() && !had.some((o) => local(o.at) === x)) ? 'Um dos horários já passou.' : ''; } }, (v) => {
      const slots = [v.s0, v.s1, v.s2].filter(Boolean).map((x) => had.find((o) => local(o.at) === x) || { id: crypto.randomUUID().slice(0, 13), at: new Date(x).toISOString() }).sort((x, y) => Date.parse(x.at) - Date.parse(y.at)), row2 = { title: v.title, body: v.body, slots };
      if (!m) { const r = add('meetings', row2); r.done.then((ok) => { if (ok) add('votes', { meeting_id: r.id, yes: slots.map((x) => x.id), nope: [] }); }); return r.done; }        // quem propõe pode em todos
      // só mexe nos horários se eles mudaram nesta janela: outra pessoa pode ter marcado um enquanto isso
      const now2 = S.meetings.get(m.id) || m, fresh = slots.filter((x) => !had.includes(x)).map((x) => x.id), same = fixed || (!again && !fresh.length && slots.length === had.length), patch = { title: v.title, body: v.body };
      if (!same) Object.assign(patch, { slots, chosen: slots.some((x) => x.id === now2.chosen) ? now2.chosen : null });
      return save('meetings', m.id, patch).then((ok) => {
        if (ok && fresh.length && m.created_by === me.user_id) { const w = myVote(m), yes = [...(w ? w.yes : []).filter((x) => slots.some((k) => k.id === x)), ...fresh]; if (w) save('votes', w.id, patch.chosen ? { yes } : { yes, note: '' }); else add('votes', { meeting_id: m.id, yes, nope: [] }); }      // quem propõe pode nos novos
        return ok;
      });
    });
  }

  // ---------- O projeto ----------
  const full = (u) => /^https?:\/\//i.test(u) ? u : 'https://' + u;
  function pickIcon(title, list, commit) { ask({ title, icons: list }).then((v) => { if (v) commit(v.icon); }); }
  function projectForm(p) { return ask({ title: p ? 'Editar o projeto' : 'Novo projeto', ok: p ? 'Salvar' : 'Criar', body: 'O ícone vem do próprio jogo. Use o link da página dele no Roblox, o que tem um número (roblox.com/games/…).', color: p ? tint(p) : COLORS[(rows('projects').length * 5 + 8) % COLORS.length], fields: [{ k: 'name', label: 'Nome do jogo', ph: 'Ilha Perdida', need: true, max: 80, value: p && p.name }, { k: 'game', label: 'Link do jogo no Roblox (opcional)', ph: 'https://www.roblox.com/games/...', max: 500, value: p && p.game_url }], check: (v) => !v.game || web(full(v.game)) ? '' : 'Esse link não parece certo.', drop: p && owner() ? 'Apagar o projeto' : null }); }
  function newProject() { projectForm().then((v) => { if (v) go(href(add('projects', { name: v.name, icon: v.color, game_url: v.game ? web(full(v.game)) : null, position: nextPos(rows('projects')) }).id, 'geral')); }); }
  function editProject(p) {
    projectForm(p).then((v) => {
      if (!v) return; if (!v.drop) { save('projects', p.id, { name: v.name, icon: v.color, game_url: v.game ? web(full(v.game)) : null }); return; }
      ask({ title: 'Apagar “' + p.name + '”?', body: 'As tarefas, metas, referências e documentos dele somem para o time todo. Ele vai para a Lixeira, e você pode recuperar.', ok: 'Apagar', bad: true }).then((y) => { if (y) { bin('projects', p.id); go('#/'); } });
    });
  }
  function projectView(r) {
    const p = S.projects.get(r.pid), n = { tarefas: rows('tasks', (t) => t.project_id === p.id && t.status !== 'done').length, metas: rows('goals', (g) => g.project_id === p.id && !g.done).length, refs: rows('refs', (x) => x.project_id === p.id && !special(x)).length, sugestoes: rows('refs', (x) => x.project_id === p.id && isIdea(x) && !solved(x)).length, docs: rows('docs', (x) => x.project_id === p.id).length };
    const at = r.tab === 'avisos' ? 'tarefas' : r.tab, body = at === 'tarefas' ? tasksView(p) : r.tab === 'metas' ? goalsView(p) : r.tab === 'refs' ? refsView(p) : r.tab === 'sugestoes' ? ideasView(p) : r.tab === 'docs' ? docsView(p, r) : r.tab === 'novidades' ? feedView(p) : overView(p);
    return [topBar([gameIcon(p, 'head__e'), p.name], web(p.game_url) ? h('a.btn.btn--go', { href: web(p.game_url), target: '_blank', rel: 'noopener noreferrer' }, icon('play'), h('span', null, 'Abrir o jogo')) : btn('Pôr o link do jogo', () => editProject(p), '.btn--text.btn--link', 'plus'), mini('Editar o projeto', 'more', () => editProject(p))),
      h('nav.tabs', { 'aria-label': 'Partes do projeto', 'data-scroll': 'tabs' }, TABS.map(([id, label, ic]) => h('a.tab', { class: id === 'novidades' && ['refs', 'docs', 'metas'].includes(at) && newNews(p.id).length ? 'tab--new' : '', href: href(p.id, id), 'aria-current': at === id ? 'page' : null }, icon(ic), label, n[id] ? h('span.tab__n', null, n[id]) : null, id === 'novidades' && newNews(p.id).length > 0 && dotNew(), at === id && h('i.tab__on', { 'data-fl': '~tab' })))), ...[body].flat(9)];
  }
  // o jogo inteiro numa barra: quanto está feito, para revisar, sendo feito e por fazer
  function pulse(ts, pid) {
    if (!ts.length) return null; const n = [...STATUS].reverse().map(([id, label]) => ({ id, label, n: ts.filter((t) => t.status === id).length })), pct = Math.round(n[0].n / ts.length * 100);
    return h('section.pulse', { 'aria-label': 'Como está o jogo' }, h('p.pulse__t', null, h('strong', null, pct + '%'), ' feito, ', n[0].n + ' de ' + many(ts.length, 'tarefa', 'tarefas')), h('div.pulse__b', { 'aria-hidden': 'true' }, n.filter((x) => x.n).map((x) => h('i', { class: 'is-' + x.id, hue: TONE[x.id], fill: x.n }))), h('ul.pulse__l', null, n.map((x) => h('li', { hue: TONE[x.id] }, h('a', { href: href(pid, 'tarefas') }, h('i.dot', { class: 'dot--' + x.id }), x.label, h('strong', null, x.n))))));
  }
  function overView(p) {
    const mine = (tb, f) => rows(tb, (x) => x.project_id === p.id && (!f || f(x)));
    const open = mine('tasks', (t) => t.status !== 'done'), soon = open.filter((t) => t.due).sort((a, b) => a.due < b.due ? -1 : 1).slice(0, 6), goals = mine('goals', (g) => !g.done), refs = mine('refs', (r) => r.kind === 'image').reverse().slice(0, 6), review = open.filter((t) => t.status === 'review').slice(0, 5), ideas = mine('refs', (r) => isIdea(r) && !solved(r)).reverse();
    const block = (title, more, ...kids) => h('section.block', null, h('div.block__h', null, h('h2', null, title), more), kids);
    const see = (tab, label) => h('a.more', { href: href(p.id, tab) }, label);
    return [prose('about-' + p.id, p.about, (v) => save('projects', p.id, { about: v }), { label: 'Sobre o jogo', ph: 'Escreva em poucas linhas o que é este jogo.', max: 4000 }),
      h('ul.links', null, p.links.map((l) => h('li.lk', null, out(l.url, icon('link'), l.name), mini('Tirar o link ' + l.name, 'x', () => save('projects', p.id, { links: p.links.filter((x) => x.id !== l.id) })))),
        h('li', null, btn('Link útil', () => ask({ title: 'Link útil do projeto', ok: 'Adicionar', fields: [{ k: 'name', label: 'Nome', ph: 'Jogo no Roblox, Discord, Drive…', need: true, max: 60 }, { k: 'url', label: 'Link', ph: 'https://', need: true, max: 2000 }] }).then((v) => { if (!v) return; const u = web(/^https?:\/\//i.test(v.url) ? v.url : 'https://' + v.url); if (!u) { toast('Esse link não parece certo.', null, null, true); return; } save('projects', p.id, { links: [...S.projects.get(p.id).links, { id: crypto.randomUUID(), name: v.name, url: u }] }); }), '.btn--text', 'plus'))),
      pulse(mine('tasks'), p.id), noticeStrip(p), h('div.over', null,
        h('div.over__c', null, block('Próximos prazos', see('tarefas', 'Todas as tarefas'), soon.length ? h('ul.tlist', null, soon.map((t) => taskRow(t))) : h('p.none', null, open.length ? 'Nenhuma tarefa aberta tem prazo.' : 'Nenhuma tarefa aberta.')), review.length > 0 && block('Esperando revisão', null, h('ul.tlist', null, review.map((t) => taskRow(t)))), block('Quem está fazendo o quê', h('a.more', { href: '#/time' }, 'Ver o time'), h('ul.team', null, rows('members', (m) => m.active).map((m) => personRow(m, p.id)))), block('O que aconteceu', null, activity(p.id))),
        h('div.over__c', null, lastPosts(p), block('Metas', see('metas', 'Todas as metas'), goals.length ? h('ul.goals', null, goals.slice(0, 4).map((g) => goalCard(g))) : h('p.none', null, 'Nenhuma meta aberta.')), block('Sugestões', see('sugestoes', ideas.length ? 'Ver todas' : 'Dar uma sugestão'), ideas.length ? h('ul.ideam', null, ideas.slice(0, 4).map((r) => h('li', null, face(r.created_by, 'face--s'), h('a', { href: refAt(r), 'data-k': 'io-' + r.id }, r.title || 'Sugestão'), h('time', { datetime: r.created_at }, ago(r.created_at))))) : h('p.none', null, 'Nenhuma sugestão aberta.')), block('Referências novas', see('refs', 'Ver o mural'), refs.length ? h('ul.strip', null, refs.map((r) => h('li', null, h('a', { href: href(p.id, 'refs', r.id), 'aria-label': refName(r) }, pic('strip' + r.id, r.thumb || r.path, ''))))) : h('p.none', null, 'Nenhuma imagem ainda.'))))];
  }
  function activity(pid) {
    const l = [], add2 = (at, by, what, title, to) => l.push({ at, by, what, title, to });
    rows('tasks', (t) => t.project_id === pid).forEach((t) => { if (t.done_at) add2(t.done_at, t.done_by, 'marcou como feita', t.title, href(pid, 'tarefas', t.id)); add2(t.created_at, t.created_by, 'criou a tarefa', t.title, href(pid, 'tarefas', t.id)); });
    rows('goals', (g) => g.project_id === pid).forEach((g) => add2(g.created_at, g.created_by, 'criou a meta', g.title, href(pid, 'metas', g.id)));
    // a imagem mandada junto com a tarefa não é outra notícia
    const inTask = new Set(rows('tasks', (t) => t.project_id === pid).flatMap((t) => t.refs.filter((id) => { const r = get('refs', id); return r && !special(r) && r.created_by === t.created_by && Math.abs(Date.parse(r.created_at) - Date.parse(t.created_at)) < 6e4; })));
    rows('refs', (r) => r.project_id === pid && !inTask.has(r.id)).forEach((r) => add2(r.created_at, r.created_by, isIdea(r) ? 'sugeriu' : isNotice(r) ? 'avisou:' : isDiary(r) ? 'contou:' : 'guardou', refName(r), refAt(r)));
    rows('docs', (d) => d.project_id === pid).forEach((d) => add2(d.updated_at, d.updated_by, 'escreveu em', d.title || 'Sem título', href(pid, 'docs', d.id)));
    rows('news', (n) => n.project_id === pid).forEach((n) => add2(n.created_at, n.created_by, 'publicou', n.title, href(pid, 'novidades')));
    rows('comments').forEach((c) => { const t = c.task_id && get('tasks', c.task_id), r = c.ref_id && get('refs', c.ref_id), x = t || r; if (x && x.project_id === pid && !(r && special(r) && ideaShots(r).includes(c))) add2(c.created_at, c.created_by, r && c.body === READ ? 'leu o aviso' : DID[c.kind] || 'comentou em', t ? t.title : refName(r), t ? href(pid, 'tarefas', t.id) : refAt(r)); });
    l.sort((a, b) => a.at < b.at ? 1 : -1);
    // muitas tarefas criadas de uma vez são uma linha só
    const one = []; l.forEach((a) => { const z = one[one.length - 1]; if (z && a.what === 'criou a tarefa' && z.what === a.what && z.by === a.by && Date.parse(z.last) - Date.parse(a.at) < 6e5) { z.n++; z.last = a.at; } else one.push({ ...a, n: 1, last: a.at }); });
    one.forEach((a) => { if (a.n > 1) { a.what = 'criou'; a.title = a.n + ' tarefas'; a.to = href(pid, 'tarefas'); } });
    return one.length ? h('ul.acts', null, one.slice(0, 8).map((a) => h('li.act', null, face(a.by, 'face--s'), h('p', null, h('strong', null, who(a.by)), ' ' + a.what + ' ', h('a', { href: a.to }, a.title), h('time', { datetime: a.at }, ago(a.at)))))) : h('p.none', null, 'Nada ainda.');
  }

  // ---------- Início, time e lixeira ----------
  let early = null;      // muitas para aceitar: as urgentes vêm antes. Decidido ao entrar no início, e mantido: a lista não pula enquanto a pessoa aceita uma por uma
  function homeView() {
    const ps = rows('projects'), all2 = myTasks().sort(byDue), sent = all2.filter((t) => t.status === 'review'), mine = all2.filter((t) => t.status !== 'review'), ans = toAnswer().sort(byDue), ask1 = asked().sort(byDue), stuck = (m) => { const w = myVote(m); return !!w && !w.note && !slotsNow(m).some((x) => w.yes.includes(x.id)); }, all = openMeets(), first = all.filter((m) => m.chosen || !answered(m) || kept.has(m.id)), show = new Set(first.concat(all.filter((m) => !first.includes(m) && stuck(m))).slice(0, 3)), meets = all.filter((m) => show.has(m)), hi = 'E aí, ' + me.name.split(' ')[0] + '!';
    if (!ps.length) return [topBar(hi), meets.length > 0 && h('div.meets', null, meets.map((m) => meetCard(m))), empty('Comece pelo jogo.', 'Cada projeto é um jogo, com as tarefas, as metas, as referências e os documentos dele.', btn('Criar o primeiro projeto', newProject, '.btn--solid', 'plus'))];
    const group = (title, l, acts, more) => {      // uma lista longa abre com as 5 primeiras; a que já apareceu inteira não encolhe durante a visita
      if (!l.length) return null; const cut = l.length > 7 && !ui.full.has(title); if (!cut) ui.full.add(title);
      return h('section.group', null, h('div.group__h', null, h('h2.col__h', null, title, h('span.col__n', null, l.length)), more), h('ul.tlist', null, (cut ? l.slice(0, 5) : l).map((t) => taskRow(t, true, acts && acts(t)))), cut && btn('Mostrar mais ' + (l.length - 5), () => { ui.full.add(title); draw(true); }, '.btn--text', 'down', { 'data-k': 'more-' + title }));
    };
    const due = (test) => mine.filter(test), warn = toRead(), news = ps.flatMap((p) => postsOf(p.id).slice(0, 5).map((x) => [x, p])).sort((a, b) => a[0].at < b[0].at ? 1 : -1).slice(0, 5), late2 = due((t) => t.due && daysTo(t.due) < 0), vote2 = all.filter((m) => !answered(m)).length;
    const takeAll = () => ask({ title: 'Aceitar as ' + ans.length + ' tarefas?', body: 'Todas ficam com você, cada uma com o prazo que já tem. Depois dá para pedir alteração em qualquer uma.', ok: 'Aceitar todas' }).then(async (y) => { if (!y) return; let n = 0; for (const t of ans) { const x = S.tasks.get(t.id); if (!x || x.answer !== 'wait' || !canAnswer(x)) continue; if (!(await answer(x, 'accept'))) break; n++; } if (n) toast(many(n, 'tarefa aceita', 'tarefas aceitas') + '.'); });
    const sum = [warn.length && many(warn.length, 'aviso para ler', 'avisos para ler'), ans.length && many(ans.length, 'tarefa esperando o seu aceite', 'tarefas esperando o seu aceite'), ask1.length && many(ask1.length, 'pedido de alteração para responder', 'pedidos de alteração para responder'), late2.length && many(late2.length, 'atrasada', 'atrasadas'), vote2 && many(vote2, 'reunião esperando a sua resposta', 'reuniões esperando a sua resposta')].filter(Boolean), day2 = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    if (early === null) early = ans.length > 3;
    const urgent = [group('Pediram alteração', ask1, (t) => [h('p.trow__q', null, h('strong', null, who(t.ask_by) + ': '), t.ask_note || 'outro prazo', t.ask_due && ' (prazo pedido: ' + dueText(t.ask_due) + ')'), t.ask_due && btn('Aceitar o prazo pedido', () => answer(t, 'agree'), '.btn--solid', 'check', { 'data-k': 'ag-' + t.id, disabled: replying.has(t.id) })]),
      group('Atrasadas', late2)];      // com muitas para aceitar, estas vêm antes
    return [topBar(hi), h('p.hello', null, h('span', null, day2), sum.length ? sum.length > 1 ? sum.slice(0, -1).join(', ') + ' e ' + sum[sum.length - 1] + '.' : sum[0] + '.' : mine.length ? many(mine.length, 'tarefa com você.', 'tarefas com você.') : sent.length ? many(sent.length, 'entregue, esperando revisão.', 'entregues, esperando revisão.') : 'Tudo em dia.'),
      warn.length > 0 && h('section.notices', { 'aria-label': 'Avisos para ler' }, warn.map(noticeCard)), h('div.home', null, h('div.groups', null, early && urgent, group('Esperando você aceitar', ans, (t) => [btn('Aceitar', () => answer(t, 'accept'), '.btn--solid', 'check', { 'data-k': 'ac-' + t.id, disabled: replying.has(t.id) }), btn('Precisa de alteração', () => changeBox(t), '', null, { 'data-k': 'ch-' + t.id })], ans.length > 2 && btn('Aceitar todas', takeAll, '.btn--solid', 'check', { disabled: replying.size > 0 })),
        !early && urgent, group('Hoje e amanhã', due((t) => t.due && daysTo(t.due) >= 0 && daysTo(t.due) < 2)), group('Nos próximos 7 dias', due((t) => t.due && daysTo(t.due) >= 2 && daysTo(t.due) <= 7)), group('Depois', due((t) => t.due && daysTo(t.due) > 7)), group('Sem prazo', due((t) => !t.due)), group('Entregues, esperando revisão', sent), !all2.length && h('p.none', null, ans.length ? 'As que você aceitar aparecem aqui.' : 'Nenhuma tarefa está com você agora.')),
      h('div.home__b', null, meets.length > 0 && h('div.meets', null, meets.map((m) => meetCard(m))),
        h('section.home__p', null, h('h2.sub', null, 'Projetos'), h('ul.projs', null, ps.map((p) => { const t = rows('tasks', (x) => x.project_id === p.id), d = t.filter((x) => x.status === 'done').length, g = rows('goals', (x) => x.project_id === p.id && !x.done && x.due).sort((a, b) => a.due < b.due ? -1 : 1)[0], pct = t.length ? Math.round(d / t.length * 100) : 0; return h('li.proj', { hue: tint(p), 'data-fl': 'p-' + p.id }, gameIcon(p, 'proj__e'), h('div.proj__b', null, h('a.proj__t', { href: href(p.id, 'geral'), 'data-k': 'proj-' + p.id }, p.name), h('p.proj__s', null, t.length ? d + ' de ' + many(t.length, 'tarefa feita', 'tarefas feitas') : 'sem tarefas ainda'), g && h('p.proj__s', null, 'Próxima meta: ' + g.title + ' (' + dueText(g.due) + ')'), t.length > 0 && h('div.meter', { 'data-m': 'p' + p.id, 'aria-hidden': 'true', fill: pct + '%' })), web(p.game_url) && h('p.proj__g', null, out(p.game_url, icon('play'), 'Abrir o jogo'))); }))),
        h('section.home__n', null, h('div.block__h', null, h('h2.sub', null, 'Atualizações'), h('a.more', { href: href((news[0] ? news[0][1] : ps[0]).id, 'novidades') }, 'Contar o que fiz')), news.length ? h('ul.newsm', null, news.map(([x, p]) => postLine(x, p.id, ps.length > 1 && p.name))) : h('p.none', null, 'Quando alguém contar o que fez, aparece aqui.'))))];
  }
  // ---------- As pessoas: funções, perfil e como cada uma está indo ----------
  function pace(m, pid) {
    const ts = rows('tasks', (t) => (t.assignee === m.user_id || (!t.assignee && t.status === 'done' && t.done_by === m.user_id)) && !parentGone(t) && (!pid || t.project_id === pid)), on = ts.filter((t) => t.status !== 'done'), week = new Date(Date.now() - 6048e5).toISOString();
    const sent = (pid ? [S.projects.get(pid)] : rows('projects')).flatMap((p) => postsOf(p.id).filter((x) => x.by === m.user_id && x.kind !== 'news')).sort((a, b) => a.at < b.at ? 1 : -1);
    return { ts, on, wait: on.filter((t) => t.answer === 'wait'), ask: on.filter((t) => t.answer === 'change'), todo: on.filter((t) => t.answer === 'yes' && t.status === 'todo'), doing: on.filter((t) => t.answer === 'yes' && t.status === 'doing'), review: on.filter((t) => t.answer === 'yes' && t.status === 'review'), late: on.filter((t) => t.due && daysTo(t.due) < 0), ext: on.filter((t) => extra(t) > 0), week: ts.filter((t) => t.status === 'done' && t.done_at > week), sent };
  }
  function personRow(m, pid) {
    const s = pace(m, pid), n = (l, one, more, cls) => l.length > 0 && h('span', { class: cls }, many(l.length, one, more));
    return h('li.mem.per', { class: m.active ? '' : 'is-out' }, face(m.user_id, 'face--l'), h('div.mem__b', null, h('p.mem__n', null, h('a.per__a', { href: '#/time/' + m.user_id, 'data-k': 'per-' + m.user_id + (pid || '') }, m.name), m.user_id === me.user_id && ' (você)'), !pid && h('div.bits', null, areasOf(m).map((a) => chip(a.id)), m.role === 'owner' && h('span', null, 'Dono'), !m.active && h('span', null, 'Saiu do time')),
      m.active && h('p.per__s', null, s.on.length ? [n(s.doing, 'fazendo', 'fazendo'), n(s.review, 'para revisar', 'para revisar'), n(s.todo, 'a começar', 'a começar'), n(s.wait, 'esperando aceite', 'esperando aceite'), n(s.ask, 'com pedido de alteração', 'com pedido de alteração', 'is-near'), n(s.late, 'atrasada', 'atrasadas', 'is-late'), n(s.ext, 'com prazo estendido', 'com prazo estendido', 'is-near')] : h('span', null, 'sem tarefa agora'), n(s.week, 'feita em 7 dias', 'feitas em 7 dias', 'is-good')),
      s.sent[0] && h('p.per__l', null, 'Contou ' + ago(s.sent[0].at) + ': ' + (brief(s.sent[0].body, 90) || (s.sent[0].t ? (s.sent[0].kind === 'finish' ? 'terminou ' : 'avançou em ') + s.sent[0].t.title : '') || many(s.sent[0].images.length, 'imagem', 'imagens')))));
  }
  function personView(m) {
    const s = pace(m), mineP = m.user_id === me.user_id, change = (role, active) => api.setMember(m.user_id, role, active).then(() => { invites = null; put('members', { ...m, role, active }, true); }, (e) => { oops(e); draw(true); });
    const group = (title, l) => l.length > 0 && h('section.group', null, h('h2.col__h', null, title, h('span.col__n', null, l.length)), h('ul.tlist', null, l.sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1).map((t) => taskRow(t, true))));
    return [topBar(m.name, (mineP || owner()) && btn(mineP ? 'Mudar o meu perfil' : 'Mudar as funções', () => profileBox(m), '', 'more')), h('div.pers', null, face(m.user_id, 'face--l'), h('div', null, h('div.bits', null, areasOf(m).map((a) => chip(a.id)), h('span', null, !m.active ? 'Saiu do time' : m.role === 'owner' ? 'Dono' : 'Membro'), m.discord && m.discord !== m.name && h('span', null, 'no Discord: ' + m.discord)), h('p.per__s', null, h('span', null, many(s.on.length, 'aberta', 'abertas')), h('span', { class: s.late.length ? 'is-late' : '' }, many(s.late.length, 'atrasada', 'atrasadas')), h('span', null, s.ext.length + ' com prazo estendido'), h('span.is-good', null, many(s.week.length, 'feita', 'feitas') + ' em 7 dias')))),
      h('div.groups', null, group('Esperando aceite', s.wait), group('Pediu alteração', s.ask), group('Fazendo', s.doing), group('Para revisar', s.review), group('A começar', s.todo), group('Feitas', s.ts.filter((t) => t.status === 'done').sort((a, b) => a.done_at < b.done_at ? 1 : -1).slice(0, 10)), !s.ts.length && h('p.none', null, 'Nenhuma tarefa com esta pessoa ainda.')),
      s.sent.length > 0 && h('section', null, h('h2.sub', null, 'O que contou'), h('ul.sent', null, s.sent.slice(0, 12).map((x) => { const b = x.body && h('p.cm__b'); if (b) WSDoc.rich(b, x.body); return h('li', null, h('p.cm__h', null, h('a', { href: x.t ? href(x.t.project_id, 'tarefas', x.t.id) : refAt(x.r), 'data-k': 'st-' + x.id }, x.t ? x.t.title : 'Atualização'), h('time', { datetime: x.at }, ago(x.at))), b, shots(x.images, 'pv' + x.id)); }))),
      owner() && !mineP && h('section', null, h('h2.sub', null, 'Acesso'), h('div.mem__a', null, m.active && pick('Papel de ' + m.name, m.role, [['member', 'Membro'], ['owner', 'Dono']], (v) => change(v, true), 'input--slim'), m.active ? btn('Tirar do time', () => ask({ title: 'Tirar ' + m.name + ' do time?', body: 'A pessoa perde o acesso na hora. O que ela fez continua aqui.', ok: 'Tirar do time', bad: true }).then((y) => { if (y) change('member', false); }), '.btn--text.is-bad') : btn('Pôr de volta', () => change('member', true)))) ];
  }
  function areaBox(a) {
    let color = a ? a.color : COLORS[0]; const pal = palette(color, (c) => { color = c; });
    const name = h('input.input', { type: 'text', maxlength: 30, autocomplete: 'off', value: a ? a.name : '', placeholder: 'Builder', oninput: () => { bad.textContent = ''; } }), bad = h('p.gate__bad', { role: 'alert' });
    sheet('Função', h('form.askf', { novalidate: true, onsubmit: (e) => { e.preventDefault(); const n = name.value.replace(/\s+/g, ' ').trim(); if (!n) return; const had = rows('areas').find((x) => x.name.toLowerCase() === n.toLowerCase() && (!a || x.id !== a.id)); if (had) { bad.textContent = 'Já existe a função ' + had.name + '.'; name.focus(); return; } askBox.close(); if (a) save('areas', a.id, { name: n, color }); else add('areas', { name: n, color }); } }, h('h2.askf__t', null, a ? 'Mudar a função' : 'Nova função'), h('label.fld', null, h('span', null, 'Nome'), name), h('div.fld', null, h('span', null, 'Cor'), pal), a && h('p.none', null, 'O nome e a cor mudam para todo mundo desta função.'), bad,
      h('div.askf__a', null, a && owner() && btn('Apagar', () => { askBox.close(); const n = rows('tasks', (t) => t.area_id === a.id && t.status !== 'done').length; ask({ title: 'Apagar a função ' + a.name + '?', body: 'Ela sai do perfil de quem a tem' + (n ? ' e de ' + many(n, 'tarefa aberta', 'tarefas abertas') : '') + '.', ok: 'Apagar', bad: true }).then((y) => { if (y) api.remove('areas', a.id).then(() => { del('areas', a.id); loadAll(); }, oops); }); }, '.btn--text.is-bad'), btn('Cancelar', () => askBox.close(), '.btn--text'), h('button.btn.btn--solid', { type: 'submit' }, 'Salvar'))), '', true); name.focus();
  }
  // as cores para escolher, e qualquer outra
  function palette(value, set) {
    const box = h('div.pal', { role: 'group', 'aria-label': 'Cor' }), mark2 = (c) => { value = c; box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c === c))); any.value = c; any.parentNode.classList.toggle('is-on', !COLORS.includes(c)); set(c); };
    const any = h('input', { type: 'color', 'aria-label': 'Outra cor', value, oninput: () => mark2(any.value) });
    box.append(...COLORS.map((c) => h('button', { type: 'button', 'data-c': c, 'aria-label': 'Cor ' + c, 'aria-pressed': String(c === value), hue: c, onclick: () => mark2(c) })), h('label.pal__o', { class: COLORS.includes(value) ? '' : 'is-on' }, any, 'Outra')); return box;
  }
  // O perfil: o nome, a função (uma ou mais) e a cor dela. Aparece na primeira entrada e em Time.
  function profileForm(m, done, label, cancel) {
    const own = m.user_id === me.user_id, v = { name: m.profile ? m.name : m.discord || (m.name === 'Sem nome' ? '' : m.name), on: areasOf(m).map((a) => ({ ...a })) };
    const chips = h('div.chips'), cols = h('div.fcols'), bad = h('p.gate__bad', { role: 'alert' }), same = (a, b) => a.toLowerCase() === b.toLowerCase(), other = h('input.input', { type: 'text', maxlength: 30, placeholder: 'Outra função', 'aria-label': 'Outra função', autocomplete: 'off', oninput: () => check(), onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); more(); } } });
    const name = h('input.input', { type: 'text', maxlength: 80, autocomplete: 'off', value: v.name, placeholder: 'Como o time te chama', oninput: () => { v.name = name.value; check(); } }), ok = h('button.btn.btn--solid', { type: 'submit' }, label);
    const check = () => { ok.disabled = !v.name.trim() || (!v.on.length && !other.value.trim() && m.role !== 'owner'); };
    const flip = (a) => { const i = v.on.findIndex((x) => same(x.name, a.name)); if (i >= 0) v.on.splice(i, 1); else if (v.on.length < 6) v.on.push({ ...(rows('areas').find((x) => same(x.name, a.name)) || a) }); else toast('São até 6 funções por pessoa.', null, null, true); paint2(); };
    const more = () => { const n = other.value.replace(/\s+/g, ' ').trim(); if (!n) return; other.value = ''; const has = rows('areas').find((a) => same(a.name, n)); if (!v.on.some((x) => same(x.name, n))) flip(has || { name: n, color: COLORS[(rows('areas').length + v.on.length * 5) % COLORS.length] }); };
    const paint2 = () => {
      v.on = v.on.filter((x) => !x.id || S.areas.has(x.id));      // apagada enquanto a pessoa escolhia
      const f = document.activeElement && chips.contains(document.activeElement) ? document.activeElement.textContent : '', known = rows('areas'), all = known.concat(SUGGEST.filter((x) => !known.some((a) => same(a.name, x[0]))).map((x) => ({ name: x[0], color: x[1] })), v.on.filter((x) => !x.id && !SUGGEST.some((y) => same(y[0], x.name))));
      chips.replaceChildren(...all.map((a) => { const on = v.on.find((x) => same(x.name, a.name)); return h('button.fchip', { type: 'button', 'aria-pressed': String(!!on), hue: (on || a).color, onclick: () => flip(a) }, a.name); })); [...chips.children].forEach((b) => { if (f && b.textContent === f) b.focus(); });
      cols.replaceChildren(...v.on.map((x) => h('div.fcol', null, h('p.fcol__t', { hue: x.color }, 'A cor de ' + x.name), palette(x.color, (c) => { x.color = c; x.mine = true; const t = [...cols.children][v.on.indexOf(x)]; if (t) t.firstChild.style.setProperty('--hue', c); [...chips.children].forEach((b) => { if (b.textContent === x.name) b.style.setProperty('--hue', c); }); }), rows('members', (p2) => p2.active && p2.user_id !== m.user_id && x.id && p2.areas.includes(x.id)).length > 0 && h('p.none', null, 'Esta cor vale para todo mundo desta função.')))); check();
    };
    const send = async (e) => {
      e.preventDefault(); more(); if (ok.disabled) return; ok.disabled = true; bad.textContent = '';
      try {
        const ids = []; for (const a of v.on) {
          if (a.id) { ids.push(a.id); continue; }
          try { const r = await api.insert('areas', { id: crypto.randomUUID(), name: a.name, color: a.color }); put('areas', r, true); a.id = r.id; }
          catch (err) { if (err.code !== '23505') throw err; const l = await api.list('areas'); l.forEach((r) => put('areas', r, true)); const r = l.find((k) => same(k.name, a.name)); if (!r) throw err; a.id = r.id; }      // outra pessoa criou a mesma agora há pouco
          ids.push(a.id);
        }
        const r = await api.saveProfile(v.name, ids, own ? null : m.user_id); put('members', r, true);
        for (const a of v.on) { const now3 = S.areas.get(a.id); if (a.mine && now3 && now3.color !== a.color) { const u = await api.update('areas', a.id, { color: a.color }); put('areas', u, true); } }
        done();
      } catch (err) {
        if (window.console) console.warn(err);
        if (err.code === '42501') { const still = await api.enter().catch(() => me); if (!still) { location.reload(); return; } }      // tiraram a pessoa do time enquanto ela preenchia
        if (/não existe mais/.test(err.message)) { const l = await api.list('areas').catch(() => null); if (l) S.areas.forEach((r, id) => { if (!l.some((k) => k.id === id)) S.areas.delete(id); }); paint2(); }
        bad.textContent = err.code === 'P0001' ? err.message : err.code === '42501' ? 'Você não tem permissão para isso.' : 'Não deu para salvar. Confira a internet e tente de novo.'; check();
      }
    };
    const form = h('form.pform', { novalidate: true, onsubmit: send }, h('label.fld', null, h('span', null, 'Nome'), name), h('div.fld', null, h('span', null, m.role === 'owner' ? 'Função (opcional para o dono; pode ser mais de uma)' : 'Função (pode ser mais de uma)'), chips, h('div.fother', null, other, btn('Adicionar', more))), cols, bad, h('div.askf__a', null, cancel && btn('Cancelar', cancel, '.btn--text'), ok)); paint2(); return form;
  }
  function profileBox(m) { const close = () => askBox.close(); sheet('Perfil', h('div.askf', null, h('h2.askf__t', null, m.user_id === me.user_id ? 'O seu perfil' : 'O perfil de ' + m.name), profileForm(m, close, 'Salvar', close)), 'askb--big'); }
  function teamView() {
    const all = rows('members').sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name));
    if (owner() && invites === null) { invites = []; api.invites().then((l) => { invites = l; draw(true); }, oops); }
    const invite = () => api.createInvite().then((c) => { const link = location.origin + location.pathname + '#convite=' + c; api.invites().then((l) => { invites = l; draw(true); }, () => {}); const show = () => ask({ title: 'Convite pronto', body: 'Mande este link para uma pessoa só. Ela entra com o Discord e já cai aqui. Ele vale 7 dias, funciona uma vez e não aparece de novo depois que você fechar esta janela.', show: link, ok: 'Copiar o link' }).then((y) => { if (y) navigator.clipboard.writeText(link).then(() => toast('Link do convite copiado.'), () => { toast('O navegador não deixou copiar: copie o link à mão.', null, null, true); show(); }); }); show(); }, oops);
    return [topBar('Time', owner() && btn('Convidar alguém', invite, '.btn--solid', 'plus')), h('ul.team', null, all.map((m) => personRow(m))),
      h('section', null, h('h2.sub', null, 'Funções'), h('ul.fns', null, rows('areas').map((a) => { const n = rows('members', (m) => m.active && m.areas.includes(a.id)).length, can = owner() || me.areas.includes(a.id); return h('li', null, h(can ? 'button.fchip' : 'span.fchip', { type: can ? 'button' : null, hue: a.color, 'data-k': 'fn-' + a.id, 'aria-label': can ? 'Mudar a função ' + a.name : null, onclick: can ? () => areaBox(a) : null }, a.name, h('span.col__n', null, n))); }), h('li', null, btn('Nova função', () => areaBox(), '.btn--text', 'plus')))),
      owner() && invites && invites.length > 0 && h('section', null, h('h2.sub', null, 'Convites abertos'), h('ul.team', null, invites.map((i) => h('li.mem', null, h('div.mem__b', null, h('p.mem__n', null, 'Convite feito ' + ago(i.created_at)), h('p.mem__s', null, 'Vale até ' + new Date(i.expires_at).toLocaleDateString('pt-BR'))), h('div.mem__a', null, btn('Cancelar', () => api.remove('invites', i.id).then(() => { invites = invites.filter((x) => x !== i); draw(true); }, oops), '.btn--text', null, { 'data-k': 'ci-' + i.id })))))),
      owner() && h('section.block', null, h('h2.sub', null, 'Cópia de segurança'), h('p.none', null, 'Um arquivo com todos os projetos, tarefas, metas, links, notas, documentos e comentários. As imagens não vão junto. Baixe de vez em quando: o plano grátis do banco não faz cópia sozinho.'), btn('Baixar a cópia', backup, '', 'down'))];
  }
  async function backup() {
    try {
      const data = { feito_em: new Date().toISOString() }; for (const t of TABLES) data[t] = await api.list(t); data.textos = {};
      for (const d of data.docs) { const b = await api.docLoad(d.id); data.textos[d.id] = { titulo: d.title, texto: WSDoc.text(b.blocks), blocos: b.blocks }; }
      const u = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })), a = h('a', { href: u, download: 'area-de-trabalho-' + today() + '.json' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000);
    } catch (e) { toast('Não deu para fazer a cópia. Tente de novo.', null, null, true); }
  }
  function trashView() {
    const KIND = { projects: 'Projeto', goals: 'Meta', tasks: 'Tarefa', refs: 'Referência', docs: 'Documento', news: 'Versão do jogo', meetings: 'Reunião' }, l = [];
    const pics2 = new Set(); S.tasks.forEach((t) => { if (t.deleted_at) t.refs.forEach((x) => { const i = S.refs.get(x); if (i && leftWith(i, t)) pics2.add(x); }); });      // a imagem que saiu com a tarefa volta com ela: não ocupa outra linha
    Object.keys(KIND).forEach((tb) => S[tb].forEach((r) => { if (r.deleted_at && !(tb !== 'projects' && parentGone(r)) && !(tb === 'refs' && pics2.has(r.id))) l.push({ tb, r }); })); l.sort((a, b) => a.r.deleted_at < b.r.deleted_at ? 1 : -1);
    const forever = (x) => ask({ title: 'Apagar de vez?', body: '“' + (x.r.name || x.r.title || KIND[x.tb]) + '”' + (x.tb === 'projects' ? ' e tudo o que é dele' : '') + ' some para sempre. Isto não tem volta.' + (() => { const t = x.tb === 'refs' && ideaTask(x.r); return t ? ' A tarefa “' + t.title + '” usa isto e fica sem.' : ''; })(), ok: 'Apagar de vez', bad: true }).then((y) => {
      if (!y) return; const gone = new Set([x.r.id]), files = [];
      if (x.tb === 'projects') ['tasks', 'refs', 'news'].forEach((tb) => S[tb].forEach((r, id) => { if (r.project_id === x.r.id) gone.add(id); }));
      S.comments.forEach((c, id) => { if (gone.has(c.task_id) || gone.has(c.ref_id)) { gone.add(id); files.push(...shotFiles(c.images)); } }); S.news.forEach((r, id) => { if (gone.has(id)) files.push(...shotFiles(r.images)); }); S.refs.forEach((r, id) => { if (gone.has(id)) files.push(r.path, r.thumb); });
      const drop = spare(files, gone);      // um arquivo que outra referência ou mensagem ainda usa fica
      return (async () => { for (let i = 0; i < drop.length; i += 100) await api.removeFiles(drop.slice(i, i + 100)); await api.remove(x.tb, x.r.id); if (x.tb === 'projects') ['goals', 'tasks', 'refs', 'docs', 'news'].forEach((t) => S[t].forEach((r, id) => { if (r.project_id === x.r.id) S[t].delete(id); })); S[x.tb].delete(x.r.id); draw(true); })().catch(oops);
    });
    return [topBar('Lixeira'), l.length ? h('ul.team', null, l.map((x) => h('li.mem', null, h('div.mem__b', null, h('p.mem__n', null, x.tb === 'refs' ? refName(x.r) : x.r.name || x.r.title || 'Sem título'), h('p.mem__s', null, (x.tb === 'refs' ? refKind(x.r) : KIND[x.tb]) + (S.projects.has(x.r.project_id) ? ' de ' + S.projects.get(x.r.project_id).name : '') + ', apagado por ' + who(x.r.updated_by) + ' ' + ago(x.r.deleted_at))),
      h('div.mem__a', null, (x.tb !== 'projects' && x.tb !== 'news' && x.tb !== 'meetings' || owner() || x.r.created_by === me.user_id && x.tb === 'meetings') && btn('Recuperar', () => unbin(x.tb, x.r.id), '.btn--text', null, { 'data-k': 'r-' + x.r.id }), owner() && btn('Apagar de vez', () => forever(x), '.btn--text.is-bad', null, { 'data-k': 'f-' + x.r.id }))))) : h('p.none', null, 'Nada na Lixeira. O que o time apaga vem para cá e pode ser recuperado.')];
  }

  // ---------- O painel de um item (tarefa, meta ou referência) ----------
  function taskPanel(t) {
    const ck = kidsOf('checks', 'task_id', t.id), set = (f) => (v) => save('tasks', t.id, { [f]: v });
    const goals = rows('goals', (g) => g.project_id === t.project_id && (!g.done || g.id === t.goal_id)), folk = peopleFor(t.area_id, t.area_id ? 'Qualquer um' : 'Ninguém ainda');
    if (t.assignee && !folk.some((x) => x[0] === t.assignee)) folk.push([t.assignee, who(t.assignee) + ((S.members.get(t.assignee) || {}).active ? ' (não é mais desta função)' : ' (saiu do time)')]);
    const myDue = isBoss(t) || t.answer === 'none';      // quem recebeu pede outro prazo ou estende, com o motivo no histórico
    const arts = t.refs.map((id) => get('refs', id)).flatMap((r) => !r ? [] : r.kind === 'image' ? [r] : isIdea(r) ? ideaPics(r) : []);
    return [arts[0] && h('button.pan__cov', { type: 'button', 'aria-label': 'Ver a imagem grande', 'data-k': 'cov-' + t.id, onclick: () => look(arts, 0) }, pic('pan' + t.id, arts[0].thumb || arts[0].path, ''), h('span', null, icon('image'), arts.length > 1 ? 'Ver as ' + arts.length + ' imagens' : 'Ver a imagem')), h('div.pan__top', null, tick(t), field('task-title-' + t.id, t.title, set('title'), { label: 'Nome da tarefa', cls: 'pan__t', need: true, area: true, rows: 1 })), answerBox(t),
      h('div.props', null, row('Situação', pick('Situação', t.status, STATUS, set('status'))), row('Função', pick('Função da tarefa', t.area_id, areaOpts('Nenhuma'), (v) => save('tasks', t.id, { area_id: v || null }))), row('Com quem', pick('Com quem', t.assignee, folk, (v) => save('tasks', t.id, { assignee: v || null }))), row('Prazo', datePick('Prazo', t.due, set('due'), !myDue)), row('Prioridade', pick('Prioridade', String(t.priority), PRIO.map((x, i) => [String(i), x]), (v) => save('tasks', t.id, { priority: +v }))), row('Meta', pick('Meta', t.goal_id, [['', 'Nenhuma']].concat(goals.map((g) => [g.id, g.title])), (v) => save('tasks', t.id, { goal_id: v || null })))),
      prose('task-body-' + t.id, t.body, set('body'), { label: 'Descrição', ph: 'O que precisa ser feito? Cole links aqui também.', max: 8000, rows: 5 }),
      noticesIn(t).map(({ r, text }) => { const b = text && h('p'); if (b) WSDoc.rich(b, text); return h('aside.fromn', { hue: noticeHue(r) }, icon('mega'), h('div', null, h('p.fromn__k', null, 'Do aviso ', h('a', { href: refAt(r), 'data-k': 'fn-' + r.id }, r.title)), b)); }),
      h('section', null, h('h3.lab', null, 'Referências'), refsField(t.project_id, () => (S.tasks.get(t.id) || t).refs, (v) => save('tasks', t.id, { refs: v }), st(t.id), () => draw(true))),
      h('section', null, h('h3.lab', null, 'Itens para marcar', ck.length > 0 && h('span.col__n', null, ck.filter((c) => c.done).length + ' de ' + ck.length)),
        h('ul.cks', null, ck.map((c) => h('li.ck', { class: c.done ? 'is-done' : '' }, h('label.hit', null, h('input.ck__c', { type: 'checkbox', checked: c.done, 'aria-label': c.title, 'data-k': 'ck-' + c.id, onchange: () => save('checks', c.id, { done: !c.done }) })), field('ck-title-' + c.id, c.title, (v) => save('checks', c.id, { title: v }), { label: 'Item', cls: 'ck__t', need: true, max: 300, area: true, rows: 1 }), mini('Tirar o item ' + c.title, 'x', () => erase('checks', c.id))))), quick('new-ck-' + t.id, '+ Novo item', (v) => add('checks', { task_id: t.id, title: v, position: nextPos(ck) }))),
      timeline(t), h('p.by', null, 'Criada por ' + who(t.created_by) + ' ' + ago(t.created_at) + (t.done_at ? '. Feita por ' + who(t.done_by) + ' ' + ago(t.done_at) : '') + '.')];
  }
  function goalPanel(g) {
    const n = goalNums(g), set = (f) => (v) => save('goals', g.id, { [f]: v });
    return [h('div.pan__top', null, h('button.tick', { type: 'button', role: 'checkbox', 'aria-checked': String(g.done), 'aria-label': 'Meta alcançada', 'data-k': 'gp-' + g.id, onclick: (e) => { if (!g.done) cheer(e.currentTarget, true); save('goals', g.id, { done: !g.done }); } }, icon('check')), field('goal-title-' + g.id, g.title, set('title'), { label: 'Nome da meta', cls: 'pan__t', need: true, area: true, rows: 1 })),
      meter(g), h('div.props', null, row('Até quando', datePick('Até quando', g.due, set('due')))), prose('goal-body-' + g.id, g.body, set('body'), { label: 'Descrição', ph: 'Como a gente sabe que chegou lá?', max: 8000 }),
      h('section', null, h('h3.lab', null, 'Tarefas desta meta', n.ts.length > 0 && h('span.col__n', null, n.d + ' de ' + n.ts.length)), h('ul.tlist', null, n.ts.map((t) => taskRow(t))), quick('new-gt-' + g.id, '+ Nova tarefa para esta meta', (v) => newTask(g.project_id, v, 'todo', { goal_id: g.id, assignee: null, area_id: null })))];
  }
  function refPanel(r) {
    const set = (f) => (v) => save('refs', r.id, { [f]: v }), l = refList(r.project_id), i = l.findIndex((x) => x.id === r.id), step = (n) => l[i + n] && go(href(r.project_id, 'refs', l[i + n].id)), yt = r.kind === 'link' && YT.exec(r.url || '');
    const addTag = (v) => { const t = v.replace(/^[#~]+/, '').slice(0, 24).toLowerCase(); if (t && !r.tags.includes(t) && r.tags.length < 8) save('refs', r.id, { tags: [...r.tags, t] }); };
    return [h('div.look', null, r.kind === 'image' ? h('div.look__art', null, pic('full' + r.id, r.path, r.title || 'Referência')) : yt ? h('div.look__art', null, out(r.url, h('img', { src: 'https://i.ytimg.com/vi/' + yt[1] + '/hqdefault.jpg', alt: 'Abrir o vídeo no YouTube', referrerpolicy: 'no-referrer' }))) : null,
      h('div.look__b', null, h('div.look__nav', null, mini('Anterior', 'left', () => step(-1), { disabled: i < 1, 'data-k': 'ref-prev' }), h('span', null, i >= 0 ? (i + 1) + ' de ' + l.length : ''), mini('Próxima', 'right', () => step(1), { disabled: i < 0 || i >= l.length - 1, 'data-k': 'ref-next' })),
        field('ref-title-' + r.id, r.title, set('title'), { label: 'Nome da referência', ph: r.kind === 'link' ? host(r.url) : 'Dê um nome', cls: 'pan__t', area: true, rows: 1 }), r.kind === 'link' && h('p.look__u', null, out(r.url, icon('link'), r.url)),
        prose('ref-body-' + r.id, r.body, set('body'), { label: 'Observação', ph: r.kind === 'note' ? 'Escreva a nota.' : 'O que tem de bom nesta referência?', max: 4000 }),
        h('div.tags', null, r.tags.map((t) => h('span.tag', null, t, h('button', { type: 'button', 'aria-label': 'Tirar a etiqueta ' + t, onclick: () => save('refs', r.id, { tags: r.tags.filter((x) => x !== t) }) }, icon('x')))), r.tags.length < 8 && quick('tag-' + r.id, '+ Etiqueta', addTag, 'input--tag')),
        timeline(r, true), h('p.by', null, 'Guardada por ' + who(r.created_by) + ' ' + ago(r.created_at) + '.')))];
  }
  const step2 = (n) => { const r = route(), id = held[held.indexOf(r.item) + n]; if (id) go(href(r.pid, 'tarefas', id)); };      // a ordem é a da tela que está atrás do painel
  let shown = '';          // o item que o painel mostra: ao fechar, o foco volta para o cartão dele
  const PANELS = { tarefas: ['tasks', taskPanel, 'Tarefa'], metas: ['goals', goalPanel, 'Meta'], refs: ['refs', refPanel, 'Referência'], sugestoes: ['refs', ideaPanel, 'Sugestão'], avisos: ['refs', noticePanel, 'Aviso'], novidades: ['refs', diaryPanel, 'Atualização'] };
  function panelView(r) {
    const p = r.item && PANELS[r.tab], x = p && get(p[0], r.item); if (!r.item || r.tab !== 'tarefas') held = [];
    if (!p) { if (panel.open) { panel.close(); const e = ['open-', 'gopen-', 'ref-', 'idea-', 'as-', 'av-', 'pc-'].map((k) => byK(k + shown)).find(Boolean); if (e) e.focus({ preventScroll: true }); } return; }
    if (r.tab === 'tarefas') held = panel.open && held.includes(r.item) ? held.filter((id) => get('tasks', id)) : queue.slice();
    shown = r.item;
    panel.className = 'pan pan--' + r.tab; panel.setAttribute('aria-label', p[2]);
    swap(panelIn, [h('div.pan__in', { 'data-scroll': 'pan' + r.item }, h('div.pan__bar', null, mini('Fechar', 'x', closePanel, { 'data-k': 'pan-x' }), h('span.pan__k', null, p[2]), r.tab === 'tarefas' && x && held.length > 1 && held.includes(x.id) && h('span.pan__n', null, mini('Tarefa anterior', 'left', () => step2(-1), { disabled: held[0] === x.id, 'data-k': 'task-prev' }), h('span', null, (held.indexOf(x.id) + 1) + ' de ' + held.length), mini('Próxima tarefa', 'right', () => step2(1), { disabled: held[held.length - 1] === x.id, 'data-k': 'task-next' })), x && mini('Copiar o link', 'link', () => copy(location.href, 'Link copiado. Só abre para quem é do time.')), x && mini('Apagar', 'trash', async () => { const t = p[0] === 'refs' && isIdea(x) && ideaPics(x).length > 0 && ideaTask(x); if (t && !(await ask({ title: 'Apagar esta sugestão?', body: 'A tarefa “' + t.title + '” usa as imagens dela e fica sem elas. Se a ideia já virou tarefa, basta marcar como resolvida.', ok: 'Apagar', bad: true }))) return; closePanel(); bin(p[0], x.id); })), x ? p[1](x) : h('p.none', null, 'Isto foi apagado. Dá para recuperar na Lixeira.'))]);
    if (!panel.open) { panel.showModal(); seat(); const f = (editing && byK(editing)) || byK('pan-x'); if (f) f.focus(); }
  }
  function closePanel() { const r = route(); if (!r.item) return; [...drafts.values()].forEach((d) => d.send()); const b = backTo; backTo = null; const a = document.activeElement; if (a) a.blur(); editing = '';
    // no lugar do endereço do item, e não depois dele: o Voltar do navegador não reabre o que se acabou de fechar
    history.replaceState(null, '', b && !/\/(tarefas|metas|refs|sugestoes|avisos|novidades)\/./.test(b) ? b : href(r.pid, r.tab === 'avisos' ? 'tarefas' : r.tab)); draw(true); }
  panel.addEventListener('cancel', (e) => { e.preventDefault(); closePanel(); });
  panel.addEventListener('mousedown', (e) => { if (e.target === panel) closePanel(); });
  panel.addEventListener('keydown', (e) => { if (!/^Arrow(Left|Right)$/.test(e.key) || e.target.closest('input, textarea, select') || !/^(refs|tarefas)$/.test(route().tab)) return; const b = panel.querySelector('[data-k$="' + (e.key === 'ArrowLeft' ? '-prev' : '-next') + '"]'); if (b && !b.disabled) b.click(); });

  // ---------- Janelinhas ----------
  // ask({ title, body, fields, icons, show, ok, bad, drop }): a promessa dos valores (ou null, se a pessoa desistiu)
  // uma data digitada pela metade chega vazia: o campo sabe, e é preciso perguntar a ele antes de enviar
  function badDate(e) { const v = e.validity; return v.badInput ? 'A data está incompleta. Confira o dia, o mês, o ano' + (e.type === 'date' ? '.' : ' e a hora.') : v.rangeUnderflow ? 'Essa data já passou.' : v.rangeOverflow ? 'Confira o ano da data.' : ''; }
  const typed = new Map(), DATE = { date: '2099-12-31', 'datetime-local': '2099-12-31T23:59' };      // typed: o que se escreveu numa janela fechada sem enviar (o.keep)
  const outside = (e) => { const b = askBox.getBoundingClientRect(); return e.target === askBox && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom); };
  function ask(o) {
    return new Promise((done) => {
      let ended = false, dirty = !!o.again; const vals = {}, end = (v) => { if (ended) return; ended = true; if (o.keep) { if (v) typed.delete(o.keep); else if (dirty) typed.set(o.keep, vals); } askBox.close(); askIn.replaceChildren(); done(v); };
      (o.fields || []).forEach((f) => { vals[f.k] = f.value || ''; }); if (o.keep && typed.has(o.keep)) { Object.assign(vals, typed.get(o.keep)); dirty = true; } if (o.icons) vals.icon = o.icon || ''; if (o.color) vals.color = o.color;
      const els = {}, inputs = (o.fields || []).map((f) => {
        const i = els[f.k] = h(f.type === 'area' ? 'textarea.input' : 'input.input', { type: f.type === 'area' ? null : f.type || 'text', rows: f.type === 'area' ? 3 : null, min: f.min, max: DATE[f.type], maxlength: DATE[f.type] ? null : f.max || 200, placeholder: f.ph, value: vals[f.k], autocomplete: 'off', required: f.need, oninput: () => { dirty = true; vals[f.k] = i.value.trim(); if (yes) yes.disabled = !ready(); why.textContent = ''; } });
        return h('label.fld', null, h('span', null, f.label), i);
      });
      const why = h('p.gate__bad', { role: 'alert' }), quick2 = o.quick && h('div.chips', null, o.quick.map(([label, set]) => btn(label, () => { dirty = true; Object.keys(set).forEach((k) => { vals[k] = set[k]; els[k].value = set[k]; }); yes.disabled = !ready(); why.textContent = ''; })));
      const submit = () => {
        if (!ready()) return; let bad = ''; (o.fields || []).forEach((f) => { if (bad || !DATE[f.type]) return; bad = badDate(els[f.k]) || (f.need && !vals[f.k] ? 'Falta escolher: ' + f.label.toLowerCase() + '.' : ''); if (bad) els[f.k].focus(); });
        bad = bad || (o.check && o.check(vals)); if (bad) why.textContent = bad; else end(vals);
      };
      const ready = () => (o.fields || []).every((f) => !f.need || vals[f.k] || DATE[f.type]);
      const yes = o.ok && h('button.btn', { class: o.bad ? 'btn--bad' : 'btn--solid', type: 'submit', disabled: !ready() }, o.ok);
      const icons = o.icons && h('div.icons', { role: 'group', 'aria-label': 'Ícone' }, o.icons.map((x) => { const b = h('button', { type: 'button', 'aria-pressed': String(vals.icon === x), onclick: () => { dirty = true; vals.icon = x; if (!o.ok) { end(vals); return; } icons.querySelectorAll('button').forEach((k) => k.setAttribute('aria-pressed', String(k === b))); } }, x); return b; }));
      askIn.replaceChildren(h('form.askf', { novalidate: true, onsubmit: (e) => { e.preventDefault(); submit(); } }, h('h2.askf__t', null, o.title), o.body && h('p.askf__b', null, o.body), quick2, inputs, icons, o.color && h('div.fld', null, h('span', null, 'Cor'), palette(o.color, (c) => { dirty = true; vals.color = c; })), o.show && h('input.input', { type: 'text', readonly: true, value: o.show, 'aria-label': 'Link', onfocus: (e) => e.target.select() }), why,
        h('div.askf__a', null, o.drop && btn(o.drop, () => end({ drop: true }), '.btn--text.is-bad'), btn(o.show ? 'Fechar' : 'Cancelar', () => end(null), '.btn--text'), yes)));
      askBox.oncancel = (e) => { e.preventDefault(); end(null); }; askBox.onmousedown = (e) => { if (outside(e) && !o.show && !dirty) end(null); };      // com algo escrito, só fecha pelos botões ou pelo Esc
      askBox.className = 'askb'; askBox.setAttribute('aria-label', o.title); askBox.showModal(); seat(); const f = askBox.querySelector('input:not([readonly]), textarea') || yes; if (f) f.focus();
    });
  }
  // a mesma janelinha, que reabre com o que foi escrito se não der para gravar
  function askSend(o, send) { ask(o).then((v) => { if (v) Promise.resolve(send(v)).then((ok) => { if (ok !== false) return; if (o.keep) typed.set(o.keep, v); if (!askBox.open) { o.again = true; o.fields.forEach((f) => { f.value = v[f.k]; }); askSend(o, send); } }); }); }
  // uma janela com o conteúdo que quiser; fora dela só fecha se easy
  function sheet(title, content, cls, easy) {
    askBox.oncancel = null; askBox.onmousedown = (e) => { if (easy && outside(e)) askBox.close(); }; askBox.className = 'askb ' + (cls || ''); askBox.setAttribute('aria-label', title);
    askIn.replaceChildren(content); if (!askBox.open) askBox.showModal(); seat();
  }
  // buscar em tudo (Ctrl+K)
  function findBox() {
    if (askBox.open) return; ui.side = false; draw(true); let list = [], on = 0;
    const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), ul = h('ul.found', { id: 'found', role: 'listbox', 'aria-label': 'Resultados' });
    const all = []; rows('projects').forEach((p) => { all.push([p.name, 'Projeto', () => gameIcon(p, 'gi--s'), href(p.id, 'geral')]); });
    [['tasks', 'Tarefa', 'tarefas'], ['goals', 'Meta', 'metas'], ['docs', 'Documento', 'docs'], ['refs', 'Referência', 'refs'], ['news', 'Versão do jogo', 'novidades']].forEach(([tb, k, tab]) => rows(tb, (r) => !parentGone(r)).forEach((r) => { const p = S.projects.get(r.project_id); all.push([tb === 'refs' ? refName(r) : r.title || 'Sem título', (tb === 'refs' ? refKind(r) : k) + ' de ' + p.name, tb === 'docs' ? r.icon : () => gameIcon(p, 'gi--s'), tb === 'news' ? href(p.id, tab) : tb === 'refs' ? refAt(r) : href(p.id, tab, r.id), r.body || '', (r.tags || []).filter((x) => x[0] !== '~').join(' ')]); }));
    const show = () => {
      const q = norm(input.value.trim()); list = (q ? all.filter((x) => norm(x[0] + ' ' + (x[4] || '') + ' ' + (x[5] || '')).includes(q)).sort((a, b) => norm(b[0]).startsWith(q) - norm(a[0]).startsWith(q)) : all.filter((x) => x[1] === 'Projeto')).slice(0, 12); on = 0;
      ul.replaceChildren(...list.map((x, i) => h('li', { role: 'option', id: 'f' + i, 'aria-selected': String(!i), onclick: () => open(i) }, h('span', { 'aria-hidden': 'true' }, typeof x[2] === 'function' ? x[2]() : x[2]), h('span.found__t', null, x[0]), h('span.found__k', null, x[1]))), ...(q && !list.length ? [h('li.none', null, 'Nada com esse nome.')] : [])); input.setAttribute('aria-activedescendant', list.length ? 'f0' : '');
    };
    const light = (n) => { if (!list.length) return; on = (n + list.length) % list.length; [...ul.children].forEach((e, i) => e.setAttribute('aria-selected', String(i === on))); ul.children[on].scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', 'f' + on); };
    const open = (i) => { askBox.close(); if (list[i]) go(list[i][3]); };
    const input = h('input.input.input--big', { type: 'text', placeholder: 'Buscar tarefas, sugestões, documentos…', 'aria-label': 'Buscar', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'found', autocomplete: 'off', oninput: show, onkeydown: (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); light(on + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); light(on - 1); } else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); open(on); } } });
    askBox.oncancel = null; askBox.onmousedown = (e) => { if (e.target === askBox) askBox.close(); }; askBox.className = 'askb askb--find'; askBox.setAttribute('aria-label', 'Buscar'); askIn.replaceChildren(input, ul); show(); askBox.showModal(); seat(); input.focus();
  }
  document.addEventListener('keydown', (e) => { if (me && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); findBox(); } if (e.key === 'Escape' && ui.side) menu(false); });

  // ---------- Entrar ----------
  function screen(title, text, ...kids) { app.replaceChildren(h('main.gate', { id: 'main' }, logo('gate__i'), h('h1.gate__t', null, title), text && h('p.gate__s', null, text), kids)); }
  const CODE = 'hr-workspace-convite', GO = 'hr-workspace-ir';
  const mem = { get(k) { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } }, set(k, v) { try { if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch (e) {} } };
  function trouble(err) { if (window.console) console.warn(err); screen('Não consegui abrir', /fetch|network|load failed/i.test(String(err && err.message)) ? 'Confira a sua internet. Se ela estiver boa, o banco pode estar pausado: o dono religa no Supabase.' : 'Algo deu errado do outro lado. Tente de novo em um minuto.', btn('Tentar de novo', () => location.reload(), '.btn--solid')); }
  function gateLogin(why) {
    screen('Área de trabalho', mem.get(CODE) ? 'Você foi convidado para o time. Entre com o seu Discord para continuar.' : 'Só para o time. Entre com o mesmo Discord que você usou no convite.', btn('Entrar com o Discord', (e) => { e.currentTarget.disabled = true; api.signIn().catch(trouble); }, '.btn--solid'), why && h('p.gate__bad', { role: 'alert' }, why));
  }
  function gateCode(bad) {
    const i = h('input.input', { type: 'text', placeholder: 'XXXX-XXXX-XXXX-XXXX', 'aria-label': 'Código do convite', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: 30 });
    screen('Falta o convite', 'Você entrou com o Discord, mas ainda não faz parte do time. Cole aqui o código que o dono mandou (ou abra o link do convite).', h('form.gate__f', { onsubmit: (e) => { e.preventDefault(); if (i.value.trim()) tryCode(i.value); } }, i, h('button.btn.btn--solid', { type: 'submit' }, 'Entrar no time')), h('p.gate__bad', { role: 'alert' }, bad || ''), btn('Entrar com outro Discord', () => api.signOut().then(() => location.reload()), '.btn--text')); i.focus();
  }
  function tryCode(c) { return api.useInvite(c).then((ok) => { mem.set(CODE, ''); return ok ? begin() : gateCode('Esse código não vale: pode já ter sido usado, ter vencido (7 dias) ou estar incompleto. Peça outro ao dono.'); }).catch(trouble); }
  async function begin() {
    // as listas vão junto com a pergunta de quem é: para quem não é do time, o banco responde vazio, e nada delas é usado
    const early = TABLES.map((t) => api.list(t)); early.forEach((x) => x.catch(() => {}));
    const m = await api.enter(); if (!m) { const c = mem.get(CODE); return c ? tryCode(c) : gateCode(); }
    me = m; mem.set(CODE, ''); const to = mem.get(GO); mem.set(GO, ''); if (to && /^#\/[\w/-]*$/.test(to) && location.hash.length < 3) history.replaceState(null, '', to);
    // a cada vez que as mudanças ao vivo começam a chegar (ao abrir e depois de uma queda), confere tudo de novo: o que mudou
    // no intervalo não chega sozinho
    api.live((tb, ev, r) => { if (ev === 'del') del(tb, keyOf(tb, r)); else put(tb, r); }, (up) => { online = up; draw(); if (up && !api.demo) { [...drafts.values()].forEach((d) => d.send()); loadAll().catch(() => {}); } });
    await loadAll(early); if (!me.profile) await new Promise((ok) => screen(owner() ? 'Bem-vindo' : 'Bem-vindo ao time', 'Monte o seu perfil: é por ele que as tarefas chegam até você.', profileForm(me, ok, 'Entrar'))); ready = true; window.scrollTo(0, 0); if (api.demo) document.body.classList.add('is-demo'); draw(true);
  }
  // Quem foi tirado do time perde o acesso no banco na hora; a página percebe quando a pessoa volta para a aba. E o que mudou
  // enquanto o computador dormia chega de novo.
  let seen = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (!me) return; if (document.hidden) { flushAll(); seen = Date.now(); return; } if (ready) draw();
    if (Date.now() - seen > 60000) api.enter().then((m) => { if (!m) location.reload(); else return loadAll(); }).catch(() => {});
  });
  window.addEventListener('pagehide', () => { if (me) flushAll(); });
  window.addEventListener('beforeunload', (e) => { if (!me || api.demo) return; const open = [...drafts.keys()].some((k) => !/^(new-|cm-|tag-)/.test(k)); if (open || inflight || uploads.length || unsaved.size || (docView && docView.dirty())) { flushAll(); e.preventDefault(); e.returnValue = ''; } });

  function start() {
    const inv = /^#convite=([\w-]{8,30})$/.exec(location.hash), q = new URLSearchParams(location.search), cfg = window.WS_CONFIG || {};
    if (inv) { mem.set(CODE, inv[1]); history.replaceState(null, '', location.pathname + location.search); }
    const demo = () => { api = window.WSDemo(); begin().catch(trouble); };
    if (q.has('demo')) { demo(); return; }
    if (!cfg.url || !cfg.key) { screen('Área de trabalho', 'O lugar do time para organizar os jogos: tarefas, metas, referências e documentos. Ainda não está ligada; por enquanto, dá para mexer numa demonstração, em que nada fica salvo.', btn('Abrir a demonstração', demo, '.btn--solid')); return; }
    const refused = q.get('error_description') || q.get('error');
    try { if (localStorage.getItem('hr-workspace')) app.replaceChildren(h('div.shell.is-wait', { role: 'status', 'aria-label': 'Abrindo' }, h('aside.side', null, h('a.brand', null, logo(), 'Área de trabalho'), h('i'), h('i'), h('i')), h('main.main', null, h('i'), h('i'), h('i'), h('i')))); } catch (e) {}      // quem já entrou vê a página se montando, e não uma tela vazia
    api = window.WSApi(cfg); api.onSignOut(() => { if (me) location.reload(); });
    api.session().then((u) => { if (refused) history.replaceState(null, '', location.pathname); if (u) return begin(); if (/^#\/./.test(location.hash)) mem.set(GO, location.hash); gateLogin(refused && (/access_denied/.test(q.get('error')) ? 'Você cancelou a entrada no Discord.' : 'O Discord não deixou entrar. Tente de novo; o seu Discord precisa ter um e-mail confirmado.')); }).catch(trouble);
  }
  start();
})();
