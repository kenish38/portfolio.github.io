// A demonstração da área de trabalho: as mesmas funções de js/workspace-api.js, com um projeto de exemplo na memória. Nada
// sai do navegador e nada fica guardado (recarregar a página volta ao começo). Aparece enquanto js/workspace-config.js está
// vazio, ou no endereço /workspace/?demo.
window.WSDemo = function () {
  'use strict';
  const ME = '00000000-0000-4000-8000-000000000001', ANA = '00000000-0000-4000-8000-000000000002', LEO = '00000000-0000-4000-8000-000000000003';
  let seq = 0;
  const id = () => crypto.randomUUID();
  const ago = (h) => new Date(Date.now() - h * 36e5).toISOString();
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  const row = (by, h, o) => ({ id: id(), position: ++seq * 1024, created_by: by, created_at: ago(h), updated_by: by, updated_at: ago(h), deleted_at: null, ...o });
  const at = (d, h) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(h, 0, 0, 0); return x.toISOString(); };
  const db = { members: [], areas: [], projects: [], goals: [], tasks: [], checks: [], refs: [], docs: [], comments: [], news: [], meetings: [], votes: [] }, bodies = {}, files = {};
  let invites = [];

  const [BUILD, SCRIPT, UI] = [['Builder', '#c1b938'], ['Scripter', '#b1e203'], ['UI', '#48c0ff']].map(([name, color]) => { const a = row(ME, 900, { name, color }); db.areas.push(a); return a.id; });
  // você entra sem perfil, como qualquer pessoa na primeira vez
  db.members = [
    { user_id: ME, name: 'Você', discord: 'Você', avatar: null, role: 'owner', active: true, areas: [], profile: false, created_at: ago(900) },
    { user_id: ANA, name: 'Ana (exemplo)', discord: 'ana', avatar: null, role: 'member', active: true, areas: [BUILD], profile: true, created_at: ago(800) },
    { user_id: LEO, name: 'Leo (exemplo)', discord: 'leo', avatar: null, role: 'member', active: true, areas: [SCRIPT, UI], profile: true, created_at: ago(700) }
  ];
  const p = row(ME, 600, { name: 'Ilha Perdida', icon: '🏝️', about: 'Jogo de exploração para 1 a 4 jogadores: sobreviver na ilha, achar as três relíquias e fugir antes da erupção.', game_url: 'https://www.roblox.com/', links: [{ id: id(), name: 'Servidor do Discord', url: 'https://discord.com/' }] });
  const p2 = row(ME, 300, { name: 'Corrida Neon', icon: '🏎️', about: '', game_url: null, links: [] });
  db.projects = [p, p2];
  const g1 = row(ME, 500, { project_id: p.id, title: 'Versão alfa para testar com amigos', body: 'Uma partida do começo ao fim, mesmo sem arte final.', due: day(9), done: false });
  const g2 = row(ME, 400, { project_id: p.id, title: '100 jogadores ao mesmo tempo no lançamento', body: '', due: day(45), done: false });
  db.goals = [g1, g2];
  const TASK = { goal_id: null, title: '', body: '', status: 'todo', area_id: null, priority: 0, assignee: null, due: null, done_by: null, done_at: null, answer: 'none', accepted_by: null, accepted_at: null, ask_by: null, ask_note: '', ask_due: null, due_base: null, refs: [] };
  const t = (by, h, o) => { const r = row(by, h, { project_id: p.id, ...TASK, ...o }); if (r.answer === 'yes') { r.accepted_by = r.assignee; r.due_base = r.due_base || r.due; } db.tasks.push(r); return r; };
  const beach = t(ME, 90, { title: 'Praia inicial: pedras, coqueiros e o barco quebrado', area_id: BUILD, status: 'doing', assignee: ANA, answer: 'yes', due: day(2), due_base: day(0), goal_id: g1.id, body: 'O jogador acorda aqui. O barco tem que ser a primeira coisa que ele vê.' });
  t(ME, 88, { title: 'Sistema de inventário com 12 espaços', area_id: SCRIPT, status: 'doing', assignee: LEO, answer: 'yes', due: day(0), priority: 1, goal_id: g1.id });
  t(LEO, 70, { title: 'Escolher a ordem das três relíquias', status: 'todo', assignee: ME, answer: 'wait', due: day(1), priority: 1, goal_id: g1.id, body: 'Preciso disso para programar as portas dos templos.' });
  const start = t(ME, 60, { title: 'Tela de início e botão de jogar', area_id: UI, status: 'todo', assignee: LEO, answer: 'change', ask_by: LEO, ask_note: 'Falta o logo do jogo. Com ele, consigo entregar dois dias depois.', ask_due: day(5), due: day(3), goal_id: g1.id });
  t(ANA, 50, { title: 'Som das ondas e da floresta à noite', status: 'todo' });
  t(ME, 40, { title: 'Porta do primeiro templo', area_id: BUILD, status: 'todo', answer: 'wait', due: day(6) });
  t(ANA, 45, { title: 'Revisar o blockout com o time', status: 'todo', assignee: ME, answer: 'yes', due: day(-1) });
  t(ME, 30, { title: 'Barra de fome e sede', area_id: UI, status: 'review', assignee: LEO, answer: 'yes', due: day(1) });
  t(ME, 200, { title: 'Definir o ciclo do jogo', status: 'done', assignee: ME, answer: 'yes', goal_id: g1.id, done_by: ME, done_at: ago(220) });
  t(ANA, 190, { title: 'Blockout da ilha inteira', area_id: BUILD, status: 'done', assignee: ANA, answer: 'yes', goal_id: g1.id, done_by: ANA, done_at: ago(30) });
  t(ME, 20, { project_id: p2.id, title: 'Escolher a pista da primeira corrida', assignee: ME, answer: 'yes', due: day(5) });
  // um time de verdade tem muitas ao mesmo tempo
  const sound = t(ME, 100, { title: 'Som dos passos em areia, pedra e madeira', area_id: SCRIPT, status: 'done', assignee: LEO, answer: 'yes', done_by: LEO, done_at: ago(5) });
  t(ME, 99, { title: 'Câmera que segue o barco na abertura', area_id: SCRIPT, status: 'done', assignee: LEO, answer: 'yes', done_by: LEO, done_at: ago(27) }); t(ME, 98, { title: 'Caverna atrás da cachoeira', area_id: BUILD, status: 'done', assignee: ANA, answer: 'yes', done_by: ANA, done_at: ago(4) });
  t(ME, 36, { title: 'Ponte de corda entre os dois penhascos', area_id: BUILD, status: 'doing', assignee: ANA, answer: 'yes', due: day(3) }); t(ME, 35, { title: 'Escada em volta do vulcão', area_id: BUILD, status: 'todo', assignee: ANA, answer: 'yes', due: day(6) }); t(ME, 34, { title: 'Interior do segundo templo', area_id: BUILD, status: 'todo', assignee: ANA, answer: 'wait', due: day(9) });
  t(ME, 33, { title: 'Vida e dano dos macacos', area_id: SCRIPT, status: 'todo', assignee: LEO, answer: 'yes', due: day(4) }); t(ME, 32, { title: 'Salvar o progresso de cada jogador', area_id: SCRIPT, status: 'todo', assignee: LEO, answer: 'yes', due: day(8), priority: 2 }); t(ME, 31, { title: 'Contagem até o vulcão explodir', area_id: SCRIPT, status: 'review', assignee: LEO, answer: 'yes', due: day(2) });
  t(ME, 29, { title: 'Ícones das três relíquias', area_id: UI, status: 'doing', assignee: LEO, answer: 'yes', due: day(3) }); t(ME, 28, { title: 'Mapa pequeno no canto da tela', area_id: UI, status: 'todo', answer: 'wait', due: day(12) }); t(ME, 27, { title: 'Testar com cinco amigos e anotar tudo', status: 'todo', assignee: ME, answer: 'yes', due: day(6) });
  ['Terreno da areia e da água', 'Pedras grandes', 'Coqueiros com três tamanhos', 'Barco quebrado', 'Conferir o desempenho no celular'].forEach((x, i) => db.checks.push(row(ANA, 80 - i, { task_id: beach.id, title: x, done: i < 2 })));
  const r1 = row(ANA, 45, { project_id: p.id, kind: 'image', title: 'Luz do fim da tarde', body: 'Quero esse tom na praia.', url: null, path: '/tools/360/exemplo-print-frente.jpg', thumb: '/tools/360/exemplo-print-frente.jpg', w: 1280, h: 720, tags: ['luz', 'praia'] });
  db.refs = [r1,
    row(ME, 44, { project_id: p.id, kind: 'note', title: 'Clima', body: 'Bonita de dia, estranha de noite. O perigo vem do som antes de aparecer.', url: null, path: null, thumb: null, w: null, h: null, tags: ['clima'] }),
    row(LEO, 30, { project_id: p.id, kind: 'link', title: 'Documentação do Terrain', body: '', url: 'https://create.roblox.com/docs/parts/terrain', path: null, thumb: null, w: null, h: null, tags: ['terreno'] })];
  const d1 = row(ME, 480, { project_id: p.id, title: 'GDD: Ilha Perdida', icon: '📘', version: 1 });
  db.docs = [d1];
  bodies[d1.id] = { version: 1, blocks: [['h2', 'A ideia em uma frase'], ['p', 'Sobreviver numa ilha que está para explodir, **juntando três relíquias** antes do tempo acabar.'], ['h2', 'O ciclo do jogo'], ['ol', 'Explorar e coletar'], ['ol', 'Fabricar ferramentas'], ['ol', 'Abrir um templo e pegar a relíquia'], ['h2', 'Ainda falta decidir'], ['check', 'Quanto dura uma partida', true], ['check', 'O que acontece quando alguém morre']].map((b) => ({ id: id(), t: b[0], x: b[1], ...(b[2] ? { d: true } : {}) })) };
  const pic = { path: '/tools/360/exemplo-print-frente.jpg', thumb: '/tools/360/exemplo-print-frente.jpg', w: 1280, h: 720 };
  const say = (by, h, task, kind, body, more) => db.comments.push(row(by, h, { task_id: task.id, ref_id: null, kind, body, images: [], data: {}, ...more }));
  say(ANA, 80, beach, 'accept', ''); say(ANA, 26, beach, 'extend', 'As pedras deram mais trabalho do que parecia.', { data: { from: day(0), to: day(2) } }); say(ANA, 10, beach, 'progress', 'Terreno pronto, falta o barco.', { images: [pic] });
  say(LEO, 7, beach, 'comment', 'Deixei o barco na pasta de modelos.'); say(LEO, 5, start, 'change', start.ask_note, { data: { from: day(3), to: day(5) } });
  beach.refs = [r1.id];
  const idea = (by, h, title, body, tags) => { const r = row(by, h, { project_id: p.id, kind: 'note', title, body, url: null, path: null, thumb: null, w: null, h: null, tags: ['~sugestao', ...(tags || [])] }); db.refs.push(r); return r; };
  idea(ANA, 60, 'Pegadas na areia que somem com a onda', 'Só perto da água, para não pesar no celular.', ['~feita']); const i1 = idea(LEO, 22, 'Eclipse uma vez por partida', 'Fica tudo escuro por um minuto, e as relíquias brilham de longe. Quem estiver longe do templo tem que correr.'), i2 = idea(ANA, 6, 'Mirante no topo do templo', 'Dá para ver a ilha inteira e escolher o caminho.');
  db.comments.push(row(ANA, 6, { task_id: null, ref_id: i2.id, kind: 'comment', body: '', images: [pic], data: {} }), row(ME, 20, { task_id: null, ref_id: i1.id, kind: 'comment', body: 'Gostei. O som podia mudar junto.', images: [], data: {} }));
  const note = (by, h, tag, title, body, imgs) => { const r = row(by, h, { project_id: p.id, kind: 'note', title, body, url: null, path: null, thumb: null, w: null, h: null, tags: tag }); db.refs.push(r); (imgs || []).forEach((x) => db.comments.push(row(by, h, { task_id: null, ref_id: r.id, kind: 'comment', body: '', images: [x], data: {} }))); return r; };
  const n1 = note(ME, 28, ['~aviso', '~para:' + BUILD], 'Tamanho das peças para o mapa', 'O jogador tem 5 blocos de altura. Tudo o que ele atravessa segue esta medida.\n\n## O que muda em cada uma\n- Porta do primeiro templo: 14 de altura por 10 de largura.\n- Ponte de corda entre os dois penhascos: 8 de largura, para dois passarem.\n- Escada em volta do vulcão: degrau de até 1 bloco.');
  note(ANA, 3, ['~aviso'], 'Nomes das pastas no Studio', 'Cada modelo novo vai na pasta do lugar dele: Praia, Floresta, Templos ou Vulcão. O que ficar solto na pasta principal eu apago na sexta.');
  db.comments.push(row(ANA, 26, { task_id: null, ref_id: n1.id, kind: 'comment', body: '~li', images: [], data: {} }));
  note(ANA, 2, ['~diario'], '', 'Fechei a caverna atrás da cachoeira e comecei a ponte. A luz de dentro ainda está escura demais no celular.', [pic]); note(LEO, 4, ['~diario'], '', 'Os passos já mudam de som em cada piso. Amanhã começo a vida dos macacos.');
  note(ANA, 25, ['~diario'], '', 'Ilha inteira em blocos, pronta para andar. Medi do barco até o vulcão: 48 segundos correndo.'); note(ME, 26, ['~diario'], '', 'Testei a partida do começo ao fim e anotei 6 problemas, todos já viraram tarefa.'); note(LEO, 52, ['~diario'], '', 'Inventário abrindo e fechando. Falta arrastar os itens.');
  db.news = [row(ME, 170, { project_id: p.id, title: 'Versão 0.1: dá para andar pela ilha', body: '- Ciclo do jogo definido\n- Ilha inteira em blocos, para testar o tamanho', images: [] })];
  const meet = row(ANA, 12, { project_id: p.id, title: 'Reunião da semana', body: 'Fechar o que entra na versão alfa.', slots: [{ id: 'a', at: at(2, 19) }, { id: 'b', at: at(3, 20) }, { id: 'c', at: at(4, 15) }], chosen: null });
  db.meetings = [meet]; db.votes = [row(ANA, 12, { meeting_id: meet.id, yes: ['a', 'b', 'c'], nope: [], note: '' }), row(LEO, 9, { meeting_id: meet.id, yes: ['b'], nope: ['a'], note: '' })];

  // o que o banco preenche sozinho numa linha nova (os mesmos valores de tools/workspace/banco.sql)
  const BLANK = {
    projects: { about: '', game_url: null, links: [] }, goals: { body: '', due: null, done: false }, checks: { done: false }, docs: { title: '', version: 0 }, comments: { task_id: null, ref_id: null, kind: 'comment', body: '', images: [], data: {} }, areas: {},
    news: { body: '', images: [] }, meetings: { project_id: null, body: '', chosen: null }, votes: { yes: [], nope: [], note: '' }, tasks: TASK, refs: { title: '', body: '', url: null, path: null, thumb: null, w: null, h: null, tags: [] }
  };
  let push = () => {};
  const copy = (o) => JSON.parse(JSON.stringify(o)), find = (tb, i) => { const r = db[tb].find((x) => x.id === i); if (!r) throw new Error('não existe'); return r; };
  // as regras de uma tarefa, em resumo (as de verdade: guard_task e answer_task, em tools/workspace/banco.sql)
  const no = (m) => { const e = new Error(m); e.code = 'P0001'; throw e; }, has = (u, a) => { const m = db.members.find((x) => x.user_id === u); return !!m && m.active && (!a || m.areas.includes(a)); };
  const log = (task, kind, body, data) => { const c = row(ME, 0, { ...BLANK.comments, task_id: task, kind, body: body || '', data: data || {} }); db.comments.push(c); push('comments', 'put', copy(c)); };
  const CLEAR = { ask_by: null, ask_note: '', ask_due: null };
  function guard(r, old) {
    if (!old || r.assignee !== old.assignee || r.area_id !== old.area_id) {
      if (old && r.assignee === old.assignee && !has(r.assignee, r.area_id)) r.assignee = null;
      if (r.assignee && !has(r.assignee, r.area_id)) no('Essa pessoa não é dessa função.');
      if (!old || !r.assignee || r.assignee !== old.assignee) { r.answer = !r.assignee && !r.area_id ? 'none' : r.assignee === ME ? 'yes' : 'wait'; Object.assign(r, { ask_by: null, ask_note: '', ask_due: null, due_base: r.answer === 'yes' ? r.due : null, accepted_by: r.answer === 'yes' ? ME : null }); if (r.answer === 'wait' && r.status !== 'done') r.status = 'todo'; return; }
    }
    if (r.due !== old.due && (r.answer === 'none' || r.answer === 'wait' || (r.answer === 'change' && !r.accepted_by))) r.due_base = null;
    if (r.due !== old.due && r.due && r.answer === 'yes') { if (!r.due_base) r.due_base = r.due; else if (r.due > r.due_base && r.due > (old.due || r.due_base)) log(r.id, 'extend', '', { from: old.due || r.due_base, to: r.due }); }
    if (r.status !== old.status && r.status !== 'todo') {
      if ((r.answer === 'wait' || (r.answer === 'change' && !r.accepted_by)) && (r.assignee === ME || (!r.assignee && has(ME, r.area_id)))) { Object.assign(r, CLEAR, { assignee: ME, answer: 'yes', accepted_by: ME, due_base: r.due_base || r.due }); log(r.id, 'accept'); }
      else if (r.answer === 'change' && r.accepted_by && r.status === 'done') Object.assign(r, CLEAR, { answer: 'yes' });
    }
  }
  const sameArea = (name, i) => { if (db.areas.some((a) => a.id !== i && a.name.toLowerCase() === name.toLowerCase())) { const e = new Error('areas_name'); e.code = '23505'; throw e; } };
  const later = (v) => new Promise((r) => setTimeout(() => r(v), 60));
  return {
    demo: true,
    session: () => later({ id: ME }), onSignOut() {}, signIn: () => later(), signOut: () => later(),
    enter: () => later(copy(db.members[0])), useInvite: () => later(true), gameIcon: () => later(''),
    createInvite() { invites.push({ id: id(), role: 'member', created_at: ago(0), expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), used_by: null, used_at: null }); return later('DEMO-DEMO-DEMO-DEMO'); },
    setMember(user, role, active) { const m = db.members.find((x) => x.user_id === user); Object.assign(m, { role, active }); push('members', 'put', copy(m)); return later(); },
    saveProfile(name, areas, user) { const m = db.members.find((x) => x.user_id === (user || ME)); Object.assign(m, { name, areas, profile: true }); return later(copy(m)); },
    async answer(i, what, note, due) {
      const t2 = find('tasks', i), from = t2.due, mine = t2.assignee === ME || (!t2.assignee && has(ME, t2.area_id));
      if ((what === 'accept' || what === 'change') && !mine) no('Só quem recebeu a tarefa, ou é da função dela, pode responder.');
      if (what === 'accept') Object.assign(t2, CLEAR, { assignee: ME, answer: 'yes', accepted_by: ME, due_base: t2.due_base || t2.due }); else if (what === 'change') Object.assign(t2, { answer: 'change', ask_by: ME, ask_note: note, ask_due: due });
      else if (what === 'agree') Object.assign(t2, { due: t2.ask_due, due_base: t2.due_base || t2.ask_due, assignee: t2.ask_by, accepted_by: t2.ask_by, answer: 'yes' }, CLEAR); else if (what === 'again') Object.assign(t2, CLEAR, { answer: 'wait', accepted_by: null });
      else if (what === 'extend') Object.assign(t2, { due_base: !t2.due ? t2.due_base || due : t2.due_base && t2.due_base < t2.due ? t2.due_base : t2.due, due });
      const to = what === 'change' ? due : t2.due !== from ? t2.due : null; t2.updated_at = ago(0); log(i, what, note, to ? { ...(from ? { from } : {}), to } : {}); return later(copy(t2));
    },
    list: (tb) => later(copy(db[tb])), invites: () => later(copy(invites)),
    async insert(tb, r) { if (tb === 'areas') sameArea(r.name); const n = row(ME, 0, { ...copy(BLANK[tb]), ...copy(r) }); if (r.position !== undefined) n.position = r.position; if (tb === 'tasks') guard(n, null); db[tb].push(n); return later(copy(n)); },
    async update(tb, i, patch) {
      const r = find(tb, i), old = copy(r); if (tb === 'areas' && patch.name) sameArea(patch.name, i); Object.assign(r, copy(patch), { updated_by: ME, updated_at: ago(0) }); if (tb === 'tasks') guard(r, old);
      if (tb === 'tasks' && patch.status) { r.done_at = r.status === 'done' ? ago(0) : null; r.done_by = r.status === 'done' ? ME : null; }
      if (tb === 'meetings' && patch.slots && !r.chosen && r.slots.some((x) => !old.slots.some((k) => k.id === x.id))) db.votes.forEach((v) => { if (v.meeting_id === i && v.note) { v.note = ''; v.updated_at = ago(0); push('votes', 'put', copy(v)); } });
      return later(copy(r));
    },
    updateAll(tb, ids, patch) { return Promise.all(ids.map((i) => this.update(tb, i, patch))); },
    remove(tb, i) {
      if (tb === 'areas') { db.members.forEach((m) => { m.areas = m.areas.filter((x) => x !== i); }); db.tasks.forEach((r) => { if (r.area_id === i) { const old = copy(r); r.area_id = null; guard(r, old); } }); }
      if (tb === 'invites') invites = invites.filter((x) => x.id !== i); else db[tb] = db[tb].filter((x) => x.id !== i); return later(); },
    docLoad: (i) => later(copy(bodies[i] || { version: 0, blocks: [] })),
    docSave(i, base, blocks) { bodies[i] = { version: base + 1, blocks: copy(blocks) }; const d = find('docs', i); d.version = base + 1; d.updated_at = ago(0); return later({ ok: true, version: base + 1 }); },
    upload(path, blob) { files[path] = URL.createObjectURL(blob); return later(); }, removeFiles: () => later(),
    urls: (paths) => later(Object.fromEntries(paths.map((x) => [x, files[x] || x]))),
    live(onRow, onState) { push = onRow; onState(true); }
  };
};
