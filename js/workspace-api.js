// A área de trabalho (workspace/): a conversa com o Supabase (o banco, o login pelo Discord, as imagens e as mudanças ao
// vivo). O resto da página só conhece as funções daqui; js/workspace-demo.js tem as mesmas, sem servidor.
// Quem pode o quê não se decide aqui, e sim no banco (tools/workspace/banco.sql).
window.WSApi = function (cfg) {
  'use strict';
  const BUCKET = 'refs', SIGNED = 86400;                 // o endereço assinado de uma imagem vale 1 dia
  const STORE = 'hr-workspace', URLS = 'hr-workspace-imgs';
  const sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { flowType: 'pkce', storageKey: STORE } });

  function done(res) {
    if (!res.error) return res.data;
    const e = new Error(res.error.message || 'erro'); e.code = res.error.code || ''; e.status = res.status || res.error.status || 0;
    throw e;
  }
  // as listas inteiras, de 1000 em 1000 linhas (o máximo por pedido)
  async function list(table) {
    const out = [];
    for (;;) {
      const page = done(await sb.from(table).select('*').order(table === 'members' ? 'user_id' : 'id').range(out.length, out.length + 999));
      out.push(...page);
      if (page.length < 1000) return out;
    }
  }

  // Os endereços assinados ficam guardados até perto de vencer: o mesmo endereço deixa o navegador usar a imagem que ele já
  // tem, em vez de baixar tudo de novo a cada visita (o plano grátis tem limite de tráfego).
  let urlCache = {};
  try { urlCache = JSON.parse(localStorage.getItem(URLS)) || {}; } catch (e) {}
  async function urls(paths) {
    const now = Date.now(), out = {}, need = [];
    paths.forEach((p) => { const c = urlCache[p]; if (c && c.until > now) out[p] = c.url; else need.push(p); });
    for (let i = 0; i < need.length; i += 100) {
      const got = done(await sb.storage.from(BUCKET).createSignedUrls(need.slice(i, i + 100), SIGNED));
      got.forEach((g) => { if (g.signedUrl) { out[g.path] = g.signedUrl; urlCache[g.path] = { url: g.signedUrl, until: now + (SIGNED - 7200) * 1000 }; } });
    }
    if (need.length) {
      Object.keys(urlCache).forEach((p) => { if (urlCache[p].until <= now) delete urlCache[p]; });
      try { localStorage.setItem(URLS, JSON.stringify(urlCache)); } catch (e) {}
    }
    return out;
  }

  // um documento só com blocos que o editor sabe abrir; o id de reserva é sempre o mesmo, para a mesma versão não parecer outra
  function whole(r) {
    const seen = {};
    if (r && r.blocks) r.blocks = (Array.isArray(r.blocks) ? r.blocks : []).filter((b) => b && typeof b === 'object').map((b, i) => { let id = String(b.id || 'b' + i); if (seen[id]) id += '-' + i; seen[id] = 1; return { ...b, id, x: typeof b.x === 'string' ? b.x : '' }; });
    return r;
  }

  return {
    demo: false,
    async session() { const r = await sb.auth.getSession(); return r.data.session ? r.data.session.user : null; },
    onSignOut(cb) { sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') setTimeout(cb, 0); }); },
    async signIn() { done(await sb.auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: location.origin + location.pathname } })); },
    async signOut() { try { localStorage.removeItem(URLS); localStorage.removeItem('hr-workspace-icones'); } catch (e) {} urlCache = {}; await sb.auth.signOut({ scope: 'local' }); },
    async enter() { return done(await sb.rpc('enter')); },
    async useInvite(code) { return done(await sb.rpc('use_invite', { p_code: code })); },
    async createInvite() { return done(await sb.rpc('create_invite')); },
    async setMember(user, role, active) { done(await sb.rpc('set_member', { p_user: user, p_role: role, p_active: active })); },
    async saveProfile(name, areas, user) { return done(await sb.rpc('save_profile', { p_name: name, p_areas: areas, p_user: user })); },
    async answer(task, what, note, due) { return done(await sb.rpc('answer_task', { p_task: task, p_answer: what, p_note: note, p_due: due })); },
    // o endereço da imagem do ícone de um jogo do Roblox, pelo número dele
    async gameIcon(place) { return done(await sb.rpc('game_icon', { p_place: place })); },
    list,
    async invites() { return done(await sb.from('invites').select('id, role, created_at, expires_at, used_by, used_at').is('used_at', null).gt('expires_at', new Date().toISOString()).order('created_at')); },
    async insert(table, row) { return done(await sb.from(table).insert(row).select().single()); },
    async update(table, id, patch) { return done(await sb.from(table).update(patch).eq('id', id).select().single()); },
    // a mesma mudança em muitas linhas, num pedido só para cada 100
    async updateAll(table, ids, patch) { const out = []; for (let i = 0; i < ids.length; i += 100) out.push(...done(await sb.from(table).update(patch).in('id', ids.slice(i, i + 100)).select())); return out; },
    async remove(table, id) { if (!done(await sb.from(table).delete().eq('id', id).select('id')).length) throw new Error('nada apagado'); },
    async docLoad(id) { return whole(done(await sb.from('doc_bodies').select('version, blocks').eq('doc_id', id).maybeSingle()) || { version: 0, blocks: [] }); },
    async docSave(id, base, blocks) { return whole(done(await sb.rpc('save_doc', { p_doc: id, p_base: base, p_blocks: blocks }))); },
    async upload(path, blob) { done(await sb.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: '31536000' })); },
    async removeFiles(paths) { if (paths.length) done(await sb.storage.from(BUCKET).remove(paths)); },
    urls,
    // onRow(tabela, 'put' | 'del', linha) a cada mudança de qualquer pessoa; onState(true) quando o banco confirma que está
    // mandando as mudanças (um pouco depois de a ligação abrir: o que muda antes disso não chega), onState(false) se cair
    live(onRow, onState) {
      sb.channel('time').on('postgres_changes', { event: '*', schema: 'public' }, (p) => {
        if (p.eventType === 'DELETE') onRow(p.table, 'del', p.old); else onRow(p.table, 'put', p.new);
      }).on('system', {}, (p) => { if (p.extension === 'postgres_changes') onState(p.status === 'ok'); })
        .subscribe((status) => { if (status !== 'SUBSCRIBED') onState(false); });
    }
  };
};
