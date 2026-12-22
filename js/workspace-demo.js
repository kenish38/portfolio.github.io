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
  const db = { members: [], projects: [], goals: [], tasks: [], checks: [], refs: [], docs: [], comments: [] }, bodies = {}, files = {};
  let invites = [];

  db.members = [
    { user_id: ME, name: 'Você', avatar: null, role: 'owner', active: true, created_at: ago(900) },
    { user_id: ANA, name: 'Ana (exemplo)', avatar: null, role: 'member', active: true, created_at: ago(800) },
    { user_id: LEO, name: 'Leo (exemplo)', avatar: null, role: 'member', active: true, created_at: ago(700) }
  ];
  const p = row(ME, 600, { name: 'Ilha Perdida', icon: '🏝️', about: 'Jogo de exploração para 1 a 4 jogadores: sobreviver na ilha, achar as três relíquias e fugir antes da erupção.', links: [{ id: id(), name: 'Jogo no Roblox', url: 'https://www.roblox.com/' }, { id: id(), name: 'Servidor do Discord', url: 'https://discord.com/' }] });
  const p2 = row(ME, 300, { name: 'Corrida Neon', icon: '🏎️', about: '', links: [] });
  db.projects = [p, p2];
  const g1 = row(ME, 500, { project_id: p.id, title: 'Versão alfa para testar com amigos', body: 'Uma partida do começo ao fim, mesmo sem arte final.', due: day(9), done: false });
  const g2 = row(ME, 400, { project_id: p.id, title: '100 jogadores ao mesmo tempo no lançamento', body: '', due: day(45), done: false });
  db.goals = [g1, g2];
  const t = (by, h, o) => { const r = row(by, h, { project_id: p.id, goal_id: null, title: '', body: '', status: 'todo', area: '', priority: 0, assignee: null, due: null, done_by: null, done_at: null, ...o }); db.tasks.push(r); return r; };
  const beach = t(ME, 90, { title: 'Praia inicial: pedras, coqueiros e o barco quebrado', area: 'map', status: 'doing', assignee: ANA, due: day(2), goal_id: g1.id, body: 'O jogador acorda aqui. O barco tem que ser a primeira coisa que ele vê.' });
  t(ME, 88, { title: 'Sistema de inventário com 12 espaços', area: 'script', status: 'doing', assignee: ME, due: day(0), priority: 1, goal_id: g1.id });
  t(LEO, 70, { title: 'Porta do templo não abre no celular', area: 'bug', status: 'todo', assignee: ME, due: day(-1), priority: 2, goal_id: g1.id });
  t(ME, 60, { title: 'Tela de início e botão de jogar', area: 'ui', status: 'review', assignee: LEO, due: day(3), goal_id: g1.id });
  t(ANA, 50, { title: 'Som das ondas e da floresta à noite', area: 'sound', status: 'todo', assignee: null });
  t(ME, 40, { title: 'Modelo da relíquia de jade', area: 'model', status: 'todo', assignee: ANA, due: day(12) });
  t(ME, 200, { title: 'Definir o ciclo do jogo', area: 'design', status: 'done', assignee: ME, goal_id: g1.id, done_by: ME, done_at: ago(120) });
  t(ANA, 190, { title: 'Blockout da ilha inteira', area: 'map', status: 'done', assignee: ANA, goal_id: g1.id, done_by: ANA, done_at: ago(30) });
  db.tasks.push(row(ME, 20, { project_id: p2.id, goal_id: null, title: 'Escolher a pista da primeira corrida', body: '', status: 'todo', area: 'design', priority: 0, assignee: ME, due: day(5), done_by: null, done_at: null }));
  ['Terreno da areia e da água', 'Pedras grandes', 'Coqueiros com três tamanhos', 'Barco quebrado', 'Conferir o desempenho no celular'].forEach((x, i) => db.checks.push(row(ANA, 80 - i, { task_id: beach.id, title: x, done: i < 2 })));
  const r1 = row(ANA, 45, { project_id: p.id, kind: 'image', title: 'Luz do fim da tarde', body: 'Quero esse tom na praia.', url: null, path: '/tools/360/exemplo-print-frente.jpg', thumb: '/tools/360/exemplo-print-frente.jpg', w: 1280, h: 720, tags: ['luz', 'praia'] });
  db.refs = [r1,
    row(ME, 44, { project_id: p.id, kind: 'note', title: 'Clima', body: 'Bonita de dia, estranha de noite. O perigo vem do som antes de aparecer.', url: null, path: null, thumb: null, w: null, h: null, tags: ['clima'] }),
    row(LEO, 30, { project_id: p.id, kind: 'link', title: 'Documentação do Terrain', body: '', url: 'https://create.roblox.com/docs/parts/terrain', path: null, thumb: null, w: null, h: null, tags: ['terreno'] })];
  const d1 = row(ME, 480, { project_id: p.id, title: 'GDD: Ilha Perdida', icon: '📘', version: 1 });
  db.docs = [d1];
  bodies[d1.id] = { version: 1, blocks: [['h2', 'A ideia em uma frase'], ['p', 'Sobreviver numa ilha que está para explodir, **juntando três relíquias** antes do tempo acabar.'], ['h2', 'O ciclo do jogo'], ['ol', 'Explorar e coletar'], ['ol', 'Fabricar ferramentas'], ['ol', 'Abrir um templo e pegar a relíquia'], ['h2', 'Ainda falta decidir'], ['check', 'Quanto dura uma partida', true], ['check', 'O que acontece quando alguém morre']].map((b) => ({ id: id(), t: b[0], x: b[1], ...(b[2] ? { d: true } : {}) })) };
  db.comments = [row(LEO, 10, { task_id: beach.id, ref_id: null, body: 'Deixei o barco pronto na pasta de modelos.' }), row(ANA, 6, { task_id: beach.id, ref_id: null, body: 'Vi! Coloco hoje.' })];

  // o que o banco preenche sozinho numa linha nova (os mesmos valores de tools/workspace/banco.sql)
  const BLANK = {
    projects: { about: '', links: [] }, goals: { body: '', due: null, done: false }, checks: { done: false }, docs: { title: '', version: 0 }, comments: { task_id: null, ref_id: null },
    tasks: { body: '', status: 'todo', area: '', priority: 0, goal_id: null, assignee: null, due: null, done_at: null, done_by: null }, refs: { title: '', body: '', url: null, path: null, thumb: null, w: null, h: null, tags: [] }
  };
  let push = () => {};
  const copy = (o) => JSON.parse(JSON.stringify(o)), find = (tb, i) => { const r = db[tb].find((x) => x.id === i); if (!r) throw new Error('não existe'); return r; };
  const later = (v) => new Promise((r) => setTimeout(() => r(v), 60));
  return {
    demo: true,
    session: () => later({ id: ME }), onSignOut() {}, signIn: () => later(), signOut: () => later(),
    enter: () => later(copy(db.members[0])), useInvite: () => later(true),
    createInvite() { invites.push({ id: id(), role: 'member', created_at: ago(0), expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), used_by: null, used_at: null }); return later('DEMO-DEMO-DEMO-DEMO'); },
    setMember(user, role, active) { const m = db.members.find((x) => x.user_id === user); Object.assign(m, { role, active }); push('members', 'put', copy(m)); return later(); },
    list: (tb) => later(copy(db[tb])), invites: () => later(copy(invites)),
    insert(tb, r) { const n = row(ME, 0, { ...copy(BLANK[tb]), ...copy(r) }); if (r.position !== undefined) n.position = r.position; db[tb].push(n); return later(copy(n)); },
    update(tb, i, patch) {
      const r = find(tb, i); Object.assign(r, copy(patch), { updated_by: ME, updated_at: ago(0) });
      if (tb === 'tasks' && patch.status) { r.done_at = r.status === 'done' ? ago(0) : null; r.done_by = r.status === 'done' ? ME : null; }
      return later(copy(r));
    },
    remove(tb, i) { if (tb === 'invites') invites = invites.filter((x) => x.id !== i); else db[tb] = db[tb].filter((x) => x.id !== i); return later(); },
    docLoad: (i) => later(copy(bodies[i] || { version: 0, blocks: [] })),
    docSave(i, base, blocks) { bodies[i] = { version: base + 1, blocks: copy(blocks) }; const d = find('docs', i); d.version = base + 1; d.updated_at = ago(0); return later({ ok: true, version: base + 1 }); },
    upload(path, blob) { files[path] = URL.createObjectURL(blob); return later(); }, removeFiles: () => later(),
    urls: (paths) => later(Object.fromEntries(paths.map((x) => [x, files[x] || x]))),
    live(onRow, onState) { push = onRow; onState(true); }
  };
};
