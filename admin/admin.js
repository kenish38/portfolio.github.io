// ===== Painel do dono =====
// O site é estático (GitHub Pages) e não tem servidor. Para o dono publicar sozinho, esta página conversa direto com o
// GitHub usando uma chave de acesso que ele cria uma vez (token "fine-grained", só deste repositório, permissão Contents).
// A chave fica só no navegador dele (na aba, ou no aparelho se ele marcar "Lembrar"); nunca vai para o repositório.
//
// O que o painel faz ao publicar, num commit só na branch principal:
//   - grava os arquivos novos em media/ (imagens já reduzidas, com miniatura; GIFs como estão, com uma miniatura parada;
//     vídeos sem o lugar da gravação, com um quadro de capa);
//   - reescreve portfolio.json com a lista na ordem e com os títulos do painel;
//   - apaga de media/ os arquivos dos trabalhos removidos (menos os que outro trabalho ainda usa);
//   - grava a lista dos jogos em que ele contribuiu (tools/jogos.json; ver "Os jogos"), quando ela mudou.
// A proposta comercial (a página privada proposal/) tem um Publicar só dela, num commit à parte: ver "A proposta".
// O site lê portfolio.json (ver "Portfólio" em js/page.js). O GitHub Pages republica em 1 a 2 minutos.
//
// IMPORTANTE para quem mexer no repositório: media/ e portfolio.json pertencem ao dono do site. Nenhuma atualização
// do código deve apagar ou sobrescrever esses arquivos, e todo push precisa partir da branch principal atualizada.
(function () {
  'use strict';
  var REPO = 'kenish38/portfolio.github.io', BRANCH = 'main';          // repositório e branch que o GitHub Pages publica
  var SITE = 'https://henriquerocha.dev.br/admin/';                     // endereço do painel, no domínio do site
  var API = 'https://api.github.com/repos/' + REPO, RAW = 'https://raw.githubusercontent.com/' + REPO + '/' + BRANCH + '/';
  var KEY = 'hr-admin-token';                                           // onde a chave fica no navegador (só este painel lê)
  var OWNER = 'hr-owner';                                               // marca sem segredo: o site (js/page.js) mostra o botão do dono por ela
  var DIR = 'media/', FULL = 3840;         // pasta dos arquivos e lado maior, em px, da imagem inteira (3840: um print em 4K fica do tamanho original, bom para o zoom do site)
  // A miniatura (a imagem do cartão na grade, e a capa parada dos vídeos): o cartão é quadrado e recorta a imagem, então
  // quem conta é o lado MENOR dela. Ela sai com 900 px no lado menor (até 2000 no maior): nítida em telas comuns e a 150%; o
  // site troca pela imagem inteira quando a tela pede mais (celular, telas de alta densidade). Antes era 1000 px no lado
  // maior: numa foto larga, a miniatura ficava com uns 500 px de altura e borrava no cartão.
  // (js/page.js repete esta conta, em thumbSize, para saber antes de baixar se a miniatura basta: mudou aqui, mude lá)
  var THUMB_SHORT = 900, THUMB_LONG = 2000;
  // A versão da parede (a capa nos cartões inclinados de "Trabalhos selecionados", que têm uns 212 px): 640 px no lado menor,
  // também SEM PERDA, com metade do peso da miniatura. Ela vai em "wall" no portfolio.json (media/<nome>-parede.webp), só
  // da capa, e só quando a imagem é maior que isso (senão a miniatura já é pequena). O site (wallPic, em js/page.js) usa
  // ela e, se ela não abrir, a miniatura. Os trabalhos de antes dela ganham a sua no próximo Publicar (ver publish).
  var WALL_SHORT = 640;
  function wallSide(src) {
    var w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
    return Math.min(w, h) > WALL_SHORT * 1.15 ? Math.round(Math.max(w, h) * WALL_SHORT / Math.min(w, h)) : 0;
  }
  // A imagem 360° (equirretangular: a volta inteira na largura, do céu ao chão na altura; ver tools/360/TUTORIAL.md): é a que
  // tem exatamente 2 por 1 e pelo menos PANO_MIN px de largura (com a caixa "Imagens 2 por 1 são vistas 360°" marcada). Ela
  // vai inteira até PANO_FULL px (3840 dão a volta inteira e o meio fica mole; 8192 é o que a vista 360° do site usa no
  // computador). A miniatura dela é a vista da frente, sem a distorção: 1600 x 900, com PANO_VFOV graus de campo de visão na
  // altura (js/pano.js começa a câmera exatamente nela: mudou aqui, mude lá).
  var PANO_MIN = 1024, PANO_FULL = 8192, PANO_VFOV = 70, PANO_W = 1600, PANO_H = 900;
  function isPanoSize(w, h) { return w === 2 * h && w >= PANO_MIN; }
  function thumbSide(src) {
    var w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
    return Math.round(Math.max(w, h) * Math.min(1, THUMB_SHORT / Math.min(w, h), THUMB_LONG / Math.max(w, h)));
  }
  // A data do envio (AAAA-MM-DD, no dia de quem envia). Nos trabalhos de antes dela existir, vale a do código no nome do
  // arquivo da capa (é a hora do envio em base 36, os 8 primeiros caracteres; ver prepare). O site mostra essa data.
  function day(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function today() { return day(new Date()); }
  function fileDay(src) {
    var name = String(src || '').split(/[?#]/)[0].split('/').pop().replace(/\.[^.]+$/, ''), m = /-([0-9a-z]{9,})$/.exec(name), t = m ? parseInt(m[1].slice(0, 8), 36) : NaN;
    return t > Date.UTC(2024, 0, 1) && t < Date.now() + 864e5 ? day(new Date(t)) : '';
  }
  function dateOf(it) { return /^\d{4}-\d{2}-\d{2}$/.test(it.date || '') ? it.date : it.type === 'youtube' ? '' : fileDay(it.src); }
  // O site mostra só o mês e o ano ("Dec 2026"), e a ordem é a do mês (no mesmo mês, a da lista). O arquivo continua com o
  // dia (AAAA-MM-DD, o formato de sempre do portfolio.json): o do envio, ou o dia 1 quando o mês é trocado aqui.
  function monthOf(it) { var d = dateOf(it); return d ? d.slice(0, 7) : ''; }
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var MAX_VIDEO = 50 * 1024 * 1024;                                     // vídeos maiores que isso pesam demais para o visitante
  // tamanho máximo dos títulos, das descrições (o texto do trabalho, com as quebras de linha: aparece embaixo do título,
  // na página dele) e da descrição da imagem para quem não vê (alt)
  var MAX_TITLE = 90, MAX_DESC = 2000, MAX_ALT = 240;
  // As categorias: o dono cria, renomeia (em português e em inglês), ordena e apaga. Vão para portfolio.json em
  // "categories"; cada trabalho guarda a chave (id) da sua em "kind". Enquanto o arquivo não tem a lista, valem estas
  // (as mesmas chaves dos tipos antigos; o site, em js/page.js, tem a mesma lista)
  var DEFAULT_CATS = [
    { id: 'map', pt: 'Environments', en: 'Environments' }, { id: 'build', pt: 'Construções', en: 'Builds' }, { id: 'model', pt: '3D', en: '3D' }, { id: 'ugc', pt: 'UGC', en: 'UGC' },
    { id: 'texture', pt: 'Textures', en: 'Textures' }, { id: 'lighting', pt: 'VFX', en: 'VFX' },
    { id: 'script', pt: 'Systems', en: 'Systems' }, { id: 'ui', pt: 'UI/UX', en: 'UI/UX' }, { id: 'design', pt: 'Design', en: 'Design' }, { id: 'gfx', pt: 'GFX', en: 'GFX' },
    { id: 'game', pt: 'Experiences', en: 'Experiences' }, { id: 'ai', pt: 'AI Engineering', en: 'AI Engineering' }
  ];
  var MAX_CATS = 16, MAX_CAT = 30;                                      // quantas categorias no máximo e o tamanho do nome de uma
  var MAX_PICS = 12;                                                    // imagens por trabalho (a galeria no alto da página dele): a principal e até 11 extras
  // o devlog (ver "O devlog"): quantos blocos, quantas fotos lado a lado num bloco e o tamanho dos textos
  var MAX_BLOCKS = 40, MAX_BPICS = 6, MAX_BH = 120, MAX_BP = 4000, MAX_BCAP = 2000;
  // As tags de um trabalho ("low poly", "cartoon"...): o dono escreve as que quiser. Vão para portfolio.json em "tags"
  // (o site mostra no cartão do trabalho e no visualizador). Até MAX_TAGS por trabalho, de até MAX_TAG letras; a mesma
  // tag, com maiúsculas diferentes, conta uma vez só (e sai escrita como na primeira vez que apareceu).
  var MAX_TAGS = 6, MAX_TAG = 24;
  function tagText(t) { return String(t || '').replace(/\s+/g, ' ').replace(/^#+/, '').trim().slice(0, MAX_TAG).trim(); }
  function tagsOf(list) {
    var seen = {}, out = [];
    (Array.isArray(list) ? list : []).forEach(function (t) { t = tagText(t); var k = t.toLowerCase(); if (t && !seen[k] && out.length < MAX_TAGS) { seen[k] = 1; out.push(t); } });
    return out;
  }

  // Troca a página por um aviso com um link, e o painel não começa
  function stop(title, text, href) {
    var warn = document.createElement('main'), h = document.createElement('h1'), p = document.createElement('p'), a = document.createElement('a');
    h.textContent = title;
    p.className = 'lead'; p.textContent = text;
    a.href = href; a.textContent = href; p.appendChild(a);
    document.body.textContent = ''; warn.appendChild(h); warn.appendChild(p); document.body.appendChild(warn);
  }
  // O painel nunca roda dentro de outro site (um <iframe> escondido poderia induzir cliques em Publicar ou Apagar).
  // O GitHub Pages não deixa mandar o cabeçalho que proíbe isso, então a própria página se recusa a abrir num quadro.
  if (window.top !== window.self) { document.documentElement.textContent = ''; return; }
  // Nunca pelo endereço *.github.io: ele é dividido com todos os outros sites do GitHub Pages da conta, e qualquer um deles
  // conseguiria ler o que o painel guarda no navegador. Uma chave que tenha ficado guardada lá de antes é apagada.
  if (/\.github\.io$/i.test(location.hostname)) {
    try { [KEY, OWNER].forEach(function (k) { localStorage.removeItem(k); sessionStorage.removeItem(k); }); } catch (e) {}
    stop('Abra o painel pelo endereço do site', 'Este endereço (github.io) é dividido com outros sites do GitHub, então o painel não pede nem guarda a chave aqui. Abra pelo endereço do site: ', SITE);
    return;
  }
  // Só pelo endereço seguro (https://, com o cadeado). Sem ele, alguém na mesma rede (um Wi-Fi público, por exemplo)
  // poderia mexer na página no caminho e pegar a chave. No computador do desenvolvedor (localhost) pode abrir sem.
  if (location.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    stop('Abra o painel com o cadeado', 'Este endereço está sem o cadeado (https). Por segurança, o painel só funciona pelo endereço seguro: ', 'https://' + location.host + location.pathname);
    return;
  }

  function $(sel, el) { return (el || document).querySelector(sel); }
  var loginEl = $('#login'), panelEl = $('#panel'), barEl = $('.bar'), outBtn = $('.top__out'), waitEl = $('.wait'), howEl = $('.how');
  var form = $('.login__form'), tokenIn = $('#token'), loginMsg = $('.login__form .msg');
  var panoIn = $('#pano-auto');
  function panoOn() { return !panoIn || panoIn.checked; }
  var rememberIn = $('#remember'), dropEl = $('.drop'), filesIn = $('#files'), filesMsg = $('.msg--files'), listEl = $('.list'), noneEl = $('.none');
  var stateEl = $('.bar__state'), meterEl = $('.bar__meter'), meterFill = $('.bar__meter i'), publishBtn = $('.bar__publish'), discardBtn = $('.bar__discard');
  var tubeForm = $('.tube'), tubeIn = $('#tube'), tubeMsg = $('.msg--tube'), rowTpl = $('#row');
  $('.repo-name').textContent = REPO.split('/')[1];

  // remoteJson: o portfólio publicado do jeito que o painel o mostra (na ordem da data), para saber se há mudança; remoteRaw:
  // o portfolio.json do jeito que ele está no site (na ordem do arquivo), para conferir antes de publicar se outro aparelho
  // mexeu. Antes era um só (remoteJson), e com a lista posta na ordem da data ao abrir, a conferência comparava a lista
  // ordenada com o arquivo na ordem dele: com o arquivo fora da ordem da data, nunca batia, e o painel dizia sempre que outro
  // aparelho tinha mudado o portfólio e não publicava (nem depois de recarregar).
  var token = null, items = [], cats = [], removed = [], remoteJson = '', remoteRaw = '', busy = false, note = null, serial = 0, goneExtras = 0;
  var kindsEl = $('.kinds'), kindsList = $('.kinds__list'), kindsSum = $('.kinds__sum'), kindsForm = $('.kinds__add'), kindsEn = $('.kinds__en'), kindsMsg = $('.msg--kinds');
  var pending = 0;     // levas de arquivos ainda sendo preparadas: o Publicar espera todas
  var WAIT = 'Aguarde: o painel está publicando ou carregando a lista. Depois, adicione de novo.';

  // ---------- GitHub ----------
  // seen (opcional) recebe os cabeçalhos da resposta
  function gh(method, path, body, seen) {
    return fetch(API + path, {
      method: method,
      // sempre a resposta de agora: o GitHub deixa o navegador reaproveitar uma leitura por até 60 s, e aí o painel veria
      // uma lista ou um commit antigos (aviso falso de "alterado por outro aparelho", lista velha ao recarregar, publicação por cima)
      cache: 'no-store',
      headers: { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (res) {
      if (seen) seen(res.headers);
      return res.text().then(function (text) {
        var data = null; try { data = text ? JSON.parse(text) : null; } catch (e) {}
        if (!res.ok) { var err = new Error(data && data.message || ('erro ' + res.status)); err.status = res.status; throw err; }
        return data;
      });
    });
  }
  // Só a chave fine-grained (github_pat_...), que mexe só neste repositório. As clássicas (ghp_...) e as de aplicativos (gho_...)
  // abrem todos os repositórios da conta: se uma delas vazasse deste navegador, o estrago iria muito além do site.
  // (tok: a chave recusada antes de ir ao GitHub; sem ela, foi o GitHub quem avisou que a chave tem permissões amplas)
  function wide(tok) {
    var err = new Error(tok && !/^gh[a-z]_/.test(tok)
      ? 'Isto não parece uma chave do GitHub do tipo fine-grained (ela começa com github_pat_). Confira se copiou a chave inteira, ou crie uma pelos passos de “Como criar a chave”, logo abaixo.'
      : 'Esta chave abre todos os seus repositórios no GitHub (é do tipo clássico ou de um aplicativo). Por segurança, o painel só aceita a do tipo fine-grained, que começa com github_pat_ e só mexe neste site. Crie uma pelos passos de “Como criar a chave”, logo abaixo, e cole aqui.');
    err.wide = true; return err;
  }
  // Mensagem para o dono, em português, a partir de um erro do GitHub ou da rede
  function explain(err) {
    if (err.wide) return err.message;
    if (!err.status) return 'Sem conexão com o GitHub. Confira a internet e tente de novo.';
    if (err.status === 401) return 'O GitHub não aceita mais esta chave (ela venceu ou foi apagada). Clique em Sair e entre com uma chave nova.';
    if (err.status === 403 || err.status === 404) return 'A chave não tem permissão para escrever neste site. Confira se ela foi criada para o repositório ' + REPO.split('/')[1] + ' com Contents em "Read and write".';
    return 'O GitHub recusou o pedido: ' + err.message;
  }
  function b64text(b64) {      // texto em UTF-8 a partir do base64 que o GitHub devolve
    var bin = atob(b64.replace(/\s/g, '')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function base64(blob) {      // conteúdo de um arquivo em base64, para enviar
    return new Promise(function (ok, no) {
      var fr = new FileReader();
      fr.onload = function () { ok(String(fr.result).split(',')[1] || ''); };
      fr.onerror = function () { no(new Error('não consegui ler o arquivo')); };
      fr.readAsDataURL(blob);
    });
  }

  // ---------- Lista: o que vai para portfolio.json ----------
  function text(v, max) { return String(v || '').replace(/\s+/g, ' ').trim().slice(0, max); }
  function clean(it, ids) {    // só os campos públicos de um item, na ordem em que aparecem no arquivo (ids: as categorias que existem)
    var o = { type: it.type === 'video' || it.type === 'youtube' ? it.type : 'image', src: it.src };
    ['thumb', 'poster', 'wall'].forEach(function (k) { if (mine(it[k])) o[k] = it[k]; });
    [['title', MAX_TITLE], ['title_pt', MAX_TITLE], ['desc', MAX_DESC], ['desc_pt', MAX_DESC], ['alt', MAX_ALT], ['alt_pt', MAX_ALT]].forEach(function (f) {
      var v = (/^desc/.test(f[0]) ? para : text)(it[f[0]], f[1]); if (v) o[f[0]] = v;      // a descrição guarda as quebras de linha
    });
    if ((ids || []).indexOf(it.kind) >= 0) o.kind = it.kind;
    var d = dateOf(it); if (d) o.date = d;
    var tg = tagsOf(it.tags); if (tg.length) o.tags = tg;
    o.id = HRShare.idOf(it);     // o link do trabalho e a prévia dele (ver admin/share.js); trocar as imagens não muda
    var or = origOf(it.orig); if (or) o.orig = or;     // o registro do original (ver "O original")
    if (it.pano && o.type === 'image') o.pano = true;  // a imagem é uma 360° (o site abre a vista 360°)
    // fotos extras do trabalho: só imagens que estão em media/
    var more = (Array.isArray(it.more) ? it.more : []).filter(function (m) { return m && mine(m.src); }).map(function (m) {
      var x = { src: m.src }; if (mine(m.thumb)) x.thumb = m.thumb;
      var mo = origOf(m.orig); if (mo) x.orig = mo;
      if (m.pano) x.pano = true;
      return x;
    });
    if (more.length) o.more = more;
    var blocks = cleanBlocks(it.blocks); if (blocks.length) o.blocks = blocks;     // o devlog (ver "O devlog")
    return o;
  }
  // o texto de um parágrafo do devlog: os espaços certos e as quebras de linha (no máximo uma linha em branco seguida)
  function para(v, max) { return String(v || '').replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max); }
  function picOf(m) { var x = { src: m.src }; if (mine(m.thumb)) x.thumb = m.thumb; var mo = origOf(m.orig); if (mo) x.orig = mo; if (m.pano) x.pano = true; return x; }
  // os blocos do devlog, só os que têm o que mostrar: subtítulo ou texto com algo escrito, fotos que estão em media/, um
  // link do YouTube que dá para ler (gravado no formato curto) ou um vídeo em media/; cada texto em português e/ou inglês
  function cleanBlocks(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (b) {
      if (!b || typeof b !== 'object' || out.length >= MAX_BLOCKS) return;
      var x = { t: b.t }, max = b.t === 'h' ? MAX_BH : b.t === 'p' ? MAX_BP : MAX_BCAP, f = b.t === 'h' ? text : para;   // texto e legenda guardam as quebras de linha
      var p = f(b.pt, max), e = f(b.en, max);
      if (b.t === 'img') {
        var pics = (Array.isArray(b.pics) ? b.pics : []).filter(function (m) { return m && mine(m.src); }).slice(0, MAX_BPICS).map(picOf);
        if (!pics.length) return;
        x.pics = pics;
      } else if (b.t === 'video') {
        if (b.type === 'youtube') { var id = ytId(b.src); if (!id) return; x.type = 'youtube'; x.src = 'https://youtu.be/' + id; }
        else if (b.type === 'video' && mine(b.src)) { x.type = 'video'; x.src = b.src; if (mine(b.poster)) x.poster = b.poster; }
        else return;
      } else if (b.t !== 'h' && b.t !== 'p') return;
      else if (!p && !e) return;
      if (p) x.pt = p;
      if (e) x.en = e;
      out.push(x);
    });
    return out;
  }
  // o registro do original de uma imagem, só se estiver certo: largura, altura, a impressão dos pixels (px) e, quando há, a do
  // arquivo publicado (file: o SHA-256 dos bytes dele, ver "O original")
  function origOf(o) {
    if (!o || typeof o !== 'object') return null;
    var w = Math.round(o.w), h = Math.round(o.h);
    if (!(w > 0 && h > 0 && w <= 30000 && h <= 30000) || !/^[0-9a-f]{64}$/.test(o.px || '')) return null;
    var out = { w: w, h: h, px: o.px };
    if (/^[0-9a-f]{64}$/.test(o.file || '')) out.file = o.file;
    return out;
  }
  // as categorias limpas: chave válida e única, os dois nomes (um vale pelo outro), no máximo MAX_CATS
  function cleanCats(list) {
    var seen = {};
    return (Array.isArray(list) ? list : []).filter(function (c) {
      if (!c || typeof c.id !== 'string' || !/^[a-z0-9-]{1,32}$/.test(c.id) || seen[c.id]) return false;
      seen[c.id] = 1; return true;
    }).slice(0, MAX_CATS).map(function (c) {
      var p = text(c.pt, MAX_CAT), e = text(c.en, MAX_CAT);
      return { id: c.id, pt: p || e || 'Categoria', en: e || p || 'Category' };
    });
  }
  function ids(list) { return list.map(function (c) { return c.id; }); }
  // o texto de portfolio.json para uma versão já limpa
  function toJson(list, catList) { return JSON.stringify({ categories: catList, items: list }, null, 2) + '\n'; }
  function json() { var c = cleanCats(cats); return toJson(items.map(function (it) { return clean(it, ids(c)); }), c); }
  function dirty() { return json() !== remoteJson || !!icon || gamesJson() !== remoteGames; }      // icon: o ícone do site novo (ver "O ícone do site"); os jogos: ver "Os jogos"
  function mine(path) { return typeof path === 'string' && path.indexOf(DIR) === 0 && path.indexOf('..') < 0; }   // o painel só apaga o que está em media/
  function revoke(it) {        // solta as prévias guardadas na memória do navegador
    if (it._url) URL.revokeObjectURL(it._url);
    (it.more || []).forEach(function (m) { if (m._url) URL.revokeObjectURL(m._url); });
    (Array.isArray(it.blocks) ? it.blocks : []).forEach(revokeBlock);
  }

  // A lista de portfolio.json numa versão do site (a branch ou um commit), limpa do jeito que o painel a escreveria
  function fetchList(ref) {
    function read(data) {
      var c = cleanCats(data && Array.isArray(data.categories) && data.categories.length ? data.categories : DEFAULT_CATS);
      return { cats: c, items: (data && Array.isArray(data.items) ? data.items : []).filter(function (it) { return it && it.src; }).map(function (it) { return clean(it, ids(c)); }) };
    }
    return gh('GET', '/contents/portfolio.json?ref=' + ref).then(function (file) {
      var data = null; try { data = JSON.parse(b64text(file.content)); } catch (e) {}
      return read(data);
    }, function (err) { if (err.status === 404) return read(null); throw err; });
  }
  function load() {
    return Promise.all([fetchList(BRANCH), fetchGames(BRANCH), fetchStats()]).then(function (all) {
      var got = all[0];
      gamesNote = all[1].note; games = all[1].list; remoteGames = gamesJson(); gamesBefore = games.map(function (g) { return g.lugar; }); gameStats = all[2];
      items.forEach(revoke);
      items = byDay(got.items); cats = got.cats;
      removed = []; goneExtras = 0; remoteJson = json(); remoteRaw = toJson(got.items, got.cats); note = null;
      verdict = {};
      dropIcon();
      render();
      checkAll();
      propLoad();          // a proposta (ver "A proposta"): só na primeira vez (o Descartar da barra é o do portfólio)
    });
  }
  // O commit de agora na branch, depois de conferir que o portfólio nele é o mesmo que este painel abriu (ou publicou por último).
  // Se outro aparelho publicou nesse meio-tempo, para tudo em vez de escrever por cima do que ele fez.
  function current() {
    var head;
    return gh('GET', '/git/ref/heads/' + BRANCH).then(function (ref) {
      head = ref.object.sha;
      return fetchList(head);        // a lista exatamente nesse commit (não na branch, que pode andar enquanto isso)
    }).then(function (got) {
      if (toJson(got.items, got.cats) !== remoteRaw) { var err = new Error('mudou'); err.changed = true; throw err; }
      return fetchGames(head);       // e a lista dos jogos (ver "Os jogos"), do mesmo jeito
    }).then(function (g) {
      if (gamesText(g.note, g.list) !== remoteGames) { var err = new Error('mudou'); err.changed = true; throw err; }
      return head;
    });
  }

  // ---------- Entrada ----------
  function show(logged) { waitEl.hidden = true; loginEl.hidden = logged; panelEl.hidden = !logged; barEl.hidden = !logged; outBtn.hidden = !logged; }
  // keep: true guarda a chave neste aparelho (localStorage), false só nesta aba (sessionStorage, some ao fechar o navegador);
  // sem keep (ao abrir o painel com a chave já guardada), ela fica onde estava
  function enter(tok, keep) {
    var scopes = '';
    if (!/^github_pat_/.test(tok)) return Promise.reject(wide(tok));
    token = tok;
    // a chave vale? e deixa escrever? (o teste de escrita cria um conteúdo solto de 2 letras, que não aparece em lugar nenhum)
    return gh('GET', '', null, function (h) { scopes = h.get('X-OAuth-Scopes') || ''; }).then(function () {
      if (/\S/.test(scopes)) throw wide();      // o GitHub só manda a lista de permissões amplas para as chaves clássicas e de aplicativos
      return gh('POST', '/git/blobs', { content: 'ok', encoding: 'utf-8' });
    }).then(function () {
      try {
        if (keep !== undefined) { (keep ? localStorage : sessionStorage).setItem(KEY, tok); (keep ? sessionStorage : localStorage).removeItem(KEY); }
        localStorage.setItem(OWNER, '1');     // vale mesmo sem "Lembrar": o site não precisa ler a chave para saber que é o dono
      } catch (e) {}
      // o painel só aparece com a lista já carregada: o que o dono adicionasse antes de ela chegar seria jogado fora
      return load();
    }).then(function () { show(true); });
  }
  function forget() { try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); localStorage.removeItem(OWNER); } catch (e) {} }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var tok = tokenIn.value.trim();
    if (!tok) { loginMsg.className = 'msg'; loginMsg.textContent = 'Cole a chave no campo acima.'; return; }
    loginMsg.className = 'msg is-ok'; loginMsg.textContent = 'Conferindo a chave...';
    enter(tok, rememberIn.checked).then(function () { tokenIn.value = ''; loginMsg.textContent = ''; }, function (err) {
      token = null; show(false);
      loginMsg.className = 'msg';
      loginMsg.textContent = err.status === 401 ? 'O GitHub não reconheceu esta chave. Confira se copiou inteira.' : explain(err);
      if (err.wide) howEl.open = true;      // deixa à vista os passos da chave certa
    });
  });
  outBtn.addEventListener('click', function () {
    if (dirty() && !window.confirm('Há mudanças que ainda não foram publicadas. Sair mesmo assim?')) return;
    forget();
    remoteJson = json();            // nada a avisar ao recarregar
    location.reload();
  });

  // ---------- Preparar os arquivos escolhidos ----------
  function slug(name) {
    return name.replace(/\.[^.]+$/, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'trabalho';
  }
  function words(name) { var t = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); }
  function mb(bytes) { return (bytes / 1048576).toFixed(bytes < 1048576 ? 2 : 1).replace('.', ',') + ' MB'; }
  function toBlob(cv, type, q) { return new Promise(function (ok) { cv.toBlob(ok, type, q); }); }
  // Reduz uma imagem (ou um quadro de vídeo) para caber em "max" px no lado maior e grava SEM PERDA: WebP sem perda (o que o
  // Chrome e o Edge gravam com qualidade 1) ou, no navegador que não grava WebP, PNG. Com perda (o WebP 0,88 de antes), o
  // fundo liso de um render virava blocos e degraus, na miniatura e ao abrir: a compressão apagava a granulação fina que o
  // render põe para o degradê não fazer faixas. Só um arquivo sem perda acima de LOSSLESS_MAX (25 MB: foto enorme e muito
  // detalhada) vai em JPEG 0,95, e a conferência avisa que ele não é mais o original.
  var LOSSLESS_MAX = 25 * 1048576;
  function shrink(src, max) {
    var w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
    var k = Math.min(1, max / Math.max(w, h)), cv = document.createElement('canvas'), ctx;
    cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
    ctx = cv.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, 0, 0, cv.width, cv.height);
    function jpeg() {
      ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);   // JPEG não tem transparência
      return toBlob(cv, 'image/jpeg', 0.95);
    }
    return toBlob(cv, 'image/webp', 1).then(function (b) {
      if (b && (b.type === 'image/webp' || b.type === 'image/png') && b.size <= LOSSLESS_MAX) return b;     // sem WebP, vem PNG
      return jpeg();
    }).then(function (b) { if (!b) throw new Error('não consegui converter a imagem'); return b; });
  }
  // A vista da frente de uma imagem 360° (a miniatura dela): para cada pixel, a direção da câmera (olhando para a frente, o
  // meio da imagem) e o ponto da imagem 360° nessa direção, com a mistura dos 4 pixels em volta. A imagem é lida antes
  // reduzida para uns 4800 px de largura (no meio da vista, 1 pixel dela por pixel da miniatura).
  function panoFront(img) {
    var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, k = Math.min(1, 4800 / w);
    var sw = Math.round(w * k), sh = Math.round(h * k), cv = document.createElement('canvas'), g;
    cv.width = sw; cv.height = sh; g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, sw, sh);
    var src = g.getImageData(0, 0, sw, sh).data, out = document.createElement('canvas'), o, od;
    out.width = PANO_W; out.height = PANO_H; o = out.getContext('2d'); od = o.createImageData(PANO_W, PANO_H);
    var t = Math.tan(PANO_VFOV * Math.PI / 360), d = od.data, i = 0;
    for (var y = 0; y < PANO_H; y++) {
      var Y = (1 - (y + 0.5) / PANO_H * 2) * t;
      for (var x = 0; x < PANO_W; x++, i += 4) {
        var X = ((x + 0.5) / PANO_W * 2 - 1) * t * PANO_W / PANO_H, n = Math.sqrt(X * X + Y * Y + 1);
        var fx = (Math.atan2(X / n, 1 / n) / (2 * Math.PI) + 0.5) * sw - 0.5, fy = (0.5 - Math.asin(Y / n) / Math.PI) * sh - 0.5;
        var x0 = Math.floor(fx), y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy))), x1 = (x0 + 1 + sw) % sw, y1 = Math.min(sh - 1, y0 + 1);
        var ax = fx - x0, ay = fy - Math.floor(fy); x0 = (x0 + sw) % sw;
        var a = (y0 * sw + x0) * 4, b = (y0 * sw + x1) * 4, c = (y1 * sw + x0) * 4, e = (y1 * sw + x1) * 4;
        for (var ch = 0; ch < 3; ch++) d[i + ch] = (src[a + ch] * (1 - ax) + src[b + ch] * ax) * (1 - ay) + (src[c + ch] * (1 - ax) + src[e + ch] * ax) * ay;
        d[i + 3] = 255;
      }
    }
    o.putImageData(od, 0, 0);
    return out;
  }
  function ext(blob) { return blob.type === 'image/webp' ? '.webp' : blob.type === 'image/png' ? '.png' : blob.type === 'image/gif' ? '.gif' : '.jpg'; }

  // ---------- O original: os pixels do arquivo, guardados sem mudar nada ----------
  // A impressão digital de uma imagem: o resumo (SHA-256) dos pixels dela do jeito que o navegador mostra (RGBA de 8 bits,
  // já na orientação certa). O painel tira a do arquivo escolhido e guarda em "orig" no portfolio.json, com a largura e a
  // altura; a conferência (mais abaixo) tira a do arquivo publicado: iguais, o site mostra exatamente os pixels do original.
  // Junto vai a impressão do arquivo que foi para o site ("file", o SHA-256 dos bytes dele), tirada quando o envio confere que
  // os pixels dele são os do original. Ela é a mais firme: não depende de como cada navegador abre a imagem (o perfil de cor
  // embutido, por exemplo, pode fazer um navegador arredondar uma cor de outro jeito e acusar diferença onde não há), e dá
  // para conferir até sem navegador (a conferência diária do GitHub, em tools/conferir-imagens.js). O registro fica no
  // portfolio.json, e o histórico do Git guarda todas as versões dele: não se perde nem é esquecido.
  function pixelsOf(src) {
    var w = src.naturalWidth || src.width, h = src.naturalHeight || src.height, cv = document.createElement('canvas'), ctx;
    cv.width = w; cv.height = h;
    ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(src, 0, 0);
    return { w: w, h: h, data: ctx.getImageData(0, 0, w, h).data };
  }
  function digest(data) {
    return crypto.subtle.digest('SHA-256', data).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    });
  }
  function semiTransparent(data) { for (var i = 3; i < data.length; i += 4) if (data[i] !== 255 && data[i] !== 0) return true; return false; }
  // a impressão de um arquivo (o escolhido ou o publicado), aberta do mesmo jeito que no envio
  function printOf(blob) {
    return openImage(blob).then(function (img) {
      var p = pixelsOf(img); if (img.close) img.close();
      return digest(p.data).then(function (px) { return { w: p.w, h: p.h, px: px, data: p.data }; });
    });
  }
  // O arquivo do jeito que veio, só sem os metadados (onde ficam o lugar da foto, o aparelho, a data, o programa): PNG, WebP e
  // JPEG. Os pixels não são tocados, então ficam idênticos aos do original. JPEG girado pela informação de orientação não
  // entra assim (sem ela, apareceria deitado): vai pelo canvas, sem perda. Devolve null quando não dá.
  function u8(blob) { return bytes(blob).then(function (b) { return new Uint8Array(b); }); }
  function be32(u, at) { return ((u[at] << 24) | (u[at + 1] << 16) | (u[at + 2] << 8) | u[at + 3]) >>> 0; }
  function le32(u, at) { return (u[at] | (u[at + 1] << 8) | (u[at + 2] << 16) | (u[at + 3] << 24)) >>> 0; }
  function strip(file) {
    return u8(file).then(function (u) {
      var parts = [], at, n, t, type = '';
      if (u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) {                     // PNG: os pedaços de texto, EXIF e data saem
        type = 'image/png'; parts.push(u.subarray(0, 8)); at = 8;
        while (at + 12 <= u.length) {
          n = be32(u, at); t = String.fromCharCode(u[at + 4], u[at + 5], u[at + 6], u[at + 7]);
          if (at + 12 + n > u.length) return null;
          if (['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME'].indexOf(t) < 0) parts.push(u.subarray(at, at + 12 + n));
          at += 12 + n;
          if (t === 'IEND') break;
        }
      } else if (u.length > 12 && String.fromCharCode(u[0], u[1], u[2], u[3]) === 'RIFF' && String.fromCharCode(u[8], u[9], u[10], u[11]) === 'WEBP') {   // WebP: saem EXIF e XMP
        type = 'image/webp'; at = 12;
        var body = [], size = 4;
        while (at + 8 <= u.length) {
          t = String.fromCharCode(u[at], u[at + 1], u[at + 2], u[at + 3]); n = le32(u, at + 4);
          var end = at + 8 + n + (n & 1);
          if (at + 8 + n > u.length) return null;
          if (t !== 'EXIF' && t !== 'XMP ') {
            var c = u.slice(at, Math.min(end, u.length));
            if (t === 'VP8X') c[8] &= ~0x0c;             // a marca de que há EXIF e XMP
            body.push(c); size += c.length;
          }
          at = end;
        }
        var head = new Uint8Array(12); head.set(u.subarray(0, 12)); head[4] = size & 255; head[5] = (size >> 8) & 255; head[6] = (size >> 16) & 255; head[7] = (size >>> 24) & 255;
        parts = [head].concat(body);
      } else if (u[0] === 0xff && u[1] === 0xd8) {                                                  // JPEG: saem o EXIF, o XMP, o IPTC e os comentários
        type = 'image/jpeg'; parts.push(u.subarray(0, 2)); at = 2;
        while (at + 4 <= u.length) {
          if (u[at] !== 0xff) return null;
          var m = u[at + 1];
          if (m === 0xd9 || m === 0xda) { parts.push(u.subarray(at)); break; }                     // o começo da imagem: daqui em diante, tudo igual
          if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { parts.push(u.subarray(at, at + 2)); at += 2; continue; }
          n = (u[at + 2] << 8) | u[at + 3];
          if (m === 0xe1 && orientation(u, at + 4, n - 2) > 1) return null;                         // foto girada pela orientação
          if (m !== 0xe1 && m !== 0xed && m !== 0xfe) parts.push(u.subarray(at, at + 2 + n));
          at += 2 + n;
        }
      } else return null;
      return new Blob(parts, { type: type });
    }).catch(function () { return null; });
  }
  // a orientação guardada no EXIF de um JPEG (1 = em pé, como está; sem a informação, 1)
  function orientation(u, at, len) {
    if (String.fromCharCode(u[at], u[at + 1], u[at + 2], u[at + 3]) !== 'Exif') return 1;
    var t = at + 6, le = u[t] === 0x49, r16 = function (p) { return le ? u[p] | (u[p + 1] << 8) : (u[p] << 8) | u[p + 1]; };
    var r32 = function (p) { return le ? le32(u, p) : be32(u, p); }, ifd = t + r32(t + 4), count;
    if (ifd + 2 > at + len) return 1;
    count = r16(ifd);
    for (var k = 0; k < count; k++) { var e = ifd + 2 + k * 12; if (e + 12 > at + len) break; if (r16(e) === 0x0112) return r16(e + 8); }
    return 1;
  }
  // A imagem inteira de um envio. Cabendo no FULL, o que vai para o site é o original, pixel por pixel:
  //   PNG sem partes semitransparentes: WebP sem perda (os mesmos pixels, uns 30% menor);
  //   PNG com partes semitransparentes (ícones, logos), WebP e JPEG: o próprio arquivo, sem os metadados (o canvas mexeria de
  //     leve na cor das partes semitransparentes, e regravar um JPEG em outro formato só o deixaria maior);
  //   o resto (AVIF, BMP...): WebP sem perda.
  // Depois, confere: o arquivo pronto, aberto de novo, tem de dar a mesma impressão do original. Passando do FULL, a imagem é
  // reduzida (e a conferência avisa que não é mais a original).
  function fullOf(file, img, orig, max) {
    max = max || FULL;
    var reduce = Math.max(orig.w, orig.h) > max, keep = !reduce && (/^image\/(webp|jpeg)$/.test(file.type) || (file.type === 'image/png' && orig.semi));
    function same(blob) { return printOf(blob).then(function (p) { return p.px === orig.px && p.w === orig.w && p.h === orig.h; }, function () { return false; }); }
    function canvas() {
      return shrink(img, max).then(function (b) {
        if (reduce) return { blob: b, check: 'reduced' };
        return same(b).then(function (ok) {
          if (ok) return { blob: b, check: 'ok' };
          return strip(file).then(function (s) {               // o canvas não guardou igual: vai o próprio arquivo, se der
            return s ? same(s).then(function (ok2) { return ok2 ? { blob: s, check: 'ok' } : { blob: b, check: 'different' }; }) : { blob: b, check: 'different' };
          });
        });
      });
    }
    if (!keep) return canvas();
    return strip(file).then(function (s) {
      if (!s || s.size > LOSSLESS_MAX) return canvas();
      return same(s).then(function (ok) { return ok ? { blob: s, check: 'ok' } : canvas(); });
    });
  }
  // A imagem da prévia do link (w/<id>.jpg, ver admin/share.js): 1200 x 630, recortada no meio, como o cartão grande do
  // Discord, do WhatsApp e do X. JPEG, que todos eles mostram.
  function ogShot(src) {
    var w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
    var cv = document.createElement('canvas'), ctx, s = Math.max(1200 / w, 630 / h);
    cv.width = 1200; cv.height = 630; ctx = cv.getContext('2d');
    ctx.fillStyle = '#141414'; ctx.fillRect(0, 0, 1200, 630); ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, (1200 - w * s) / 2, (630 - h * s) / 2, w * s, h * s);
    return toBlob(cv, 'image/jpeg', 0.9);
  }
  // a prévia de um trabalho que já estava no site (de antes das prévias): a partir da imagem dele no GitHub
  function ogFrom(url) {
    return new Promise(function (ok, no) {
      var im = new Image();
      im.crossOrigin = 'anonymous';           // o GitHub libera; sem isso o navegador não deixaria gravar o recorte
      im.onload = function () { ogShot(im).then(ok, no); };
      im.onerror = no;
      im.src = url;
    });
  }
  // a versão da parede de um trabalho de antes dela (ver WALL_SHORT): sai da miniatura que já está no site; null quando a
  // miniatura já é pequena
  function wallFrom(url) {
    return new Promise(function (ok, no) {
      var im = new Image();
      im.crossOrigin = 'anonymous';           // como em ogFrom
      im.onload = function () { var ws = wallSide(im); if (!ws) return ok(null); shrink(im, ws).then(ok, no); };
      im.onerror = no;
      im.src = url;
    });
  }
  // Abre a imagem (de um GIF animado, o primeiro quadro)
  function openImage(file) {
    function viaTag() {
      return new Promise(function (ok, no) {
        var im = new Image(), url = URL.createObjectURL(file);
        im.onload = function () { ok(im); }; im.onerror = function () { URL.revokeObjectURL(url); no(new Error('não consegui abrir esta imagem')); };
        im.src = url;
      });
    }
    if (!window.createImageBitmap) return viaTag();
    return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(file); }).catch(viaTag);
  }
  // Um quadro do começo do vídeo, para servir de capa (se o navegador não conseguir abrir o vídeo, fica sem capa)
  function frame(file, cover) {
    return new Promise(function (ok) {
      var v = document.createElement('video'), url = URL.createObjectURL(file), over = false;
      function end(blob) { if (over) return; over = true; URL.revokeObjectURL(url); ok(blob || null); }
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.onloadeddata = function () { try { v.currentTime = Math.min(1, (v.duration || 2) * 0.15); } catch (e) { end(null); } };
      v.onseeked = function () {
        if (!v.videoWidth) return end(null);
        var ws = cover ? wallSide(v) : 0;
        Promise.all([shrink(v, thumbSide(v)), ogShot(v), ws ? shrink(v, ws) : null]).then(function (r) { end({ poster: r[0], og: r[1], wall: r[2] }); }, function () { end(null); });
      };
      v.onerror = function () { end(null); };
      setTimeout(function () { end(null); }, 9000);
      v.src = url;
    });
  }

  // ---------- Vídeo: tirar o lugar da gravação ----------
  // Vídeo de celular costuma levar o lugar onde foi gravado (GPS) nas caixas ©xyz e loci do MP4, ou nas chaves "location"
  // do jeito da Apple. As fotos perdem isso ao serem reduzidas, mas o vídeo vai como está. Então, antes de enviar, cada uma
  // dessas caixas vira uma caixa "free" (espaço vazio, que todo programa pula) do mesmo tamanho, cheia de zeros: nada muda
  // de lugar no arquivo e ele toca igual. Só os metadados (a caixa moov, pequena) são lidos; as imagens do vídeo não.
  var TOP = ['moov', 'meta', 'udta'], NESTED = ['moov', 'trak', 'udta', 'meta', 'ilst'];   // caixas que guardam outras caixas
  function bytes(blob) { return blob.arrayBuffer ? blob.arrayBuffer() : new Response(blob).arrayBuffer(); }
  function fourcc(u, at) { return String.fromCharCode(u[at], u[at + 1], u[at + 2], u[at + 3]); }
  // Apaga as caixas de lugar entre start e end (u: os bytes); devolve quantas apagou.
  // gps: os números das chaves de lugar da caixa meta da vez (o valor delas fica no ilst ao lado, numa caixa com esse número)
  function wipe(u, start, end, parent, gps) {
    var v = new DataView(u.buffer, u.byteOffset, u.byteLength), at = start, n = 0, size, type, head, inner, p, k, len;
    while (at + 8 <= end) {
      size = v.getUint32(at); type = fourcc(u, at + 4); head = 8;
      if (size === 1 && at + 16 <= end) { size = v.getUint32(at + 8) * 4294967296 + v.getUint32(at + 12); head = 16; }
      else if (size === 0) size = end - at;
      if (size < head || at + size > end) break;          // caixa quebrada: para por aqui
      if (type === '\u00a9xyz' || type === 'loci' || (parent === 'ilst' && gps[v.getUint32(at + 4)])) {
        u.set([102, 114, 101, 101], at + 4); u.fill(0, at + head, at + size); n++;         // vira "free"
      } else if (type === 'keys' && parent === 'meta') {
        for (p = at + head + 8, k = 1; p + 8 <= at + size; k++, p += len) {
          len = v.getUint32(p); if (len < 8) break;
          if (/location/i.test(String.fromCharCode.apply(null, u.subarray(p + 8, Math.min(p + len, at + size))))) gps[k] = 1;
        }
      } else if (NESTED.indexOf(type) >= 0) {
        inner = at + head;
        if (type === 'meta' && fourcc(u, inner + 4) !== 'hdlr') inner += 4;     // a meta do padrão ISO tem 4 bytes de versão antes das caixas; a da Apple não
        n += wipe(u, inner, at + size, type, type === 'meta' ? {} : gps);
      }
      at += size;
    }
    return n;
  }
  function scrub(file) {
    if (file.type !== 'video/mp4') return Promise.resolve(file);
    var parts = [], last = 0;
    function next(at) {                 // caixa por caixa do arquivo, lendo só o cabeçalho de cada uma
      if (at + 8 > file.size) return Promise.resolve();
      return bytes(file.slice(at, at + 16)).then(function (buf) {
        var u = new Uint8Array(buf), v = new DataView(buf), size = v.getUint32(0), head = 8;
        if (size === 1 && buf.byteLength >= 16) { size = v.getUint32(8) * 4294967296 + v.getUint32(12); head = 16; }
        else if (size === 0) size = file.size - at;
        if (size < head || at + size > file.size) return;
        if (TOP.indexOf(fourcc(u, 4)) < 0) return next(at + size);
        return bytes(file.slice(at, at + size)).then(function (box) {
          var b = new Uint8Array(box);
          if (wipe(b, 0, size, '', {})) { parts.push(file.slice(last, at), b); last = at + size; }
          return next(at + size);
        });
      });
    }
    return next(0).then(function () {
      if (!parts.length) return file;
      parts.push(file.slice(last));
      return new Blob(parts, { type: file.type });
    }, function () { return file; });
  }

  // De um arquivo escolhido para um item novo da lista, com os arquivos que vão para media/
  // opts.cover: é a capa de um trabalho (e não uma foto extra): ganha o id (opts.id, ao trocar as imagens; senão, o código
  // do nome do arquivo) e a imagem da prévia do link, w/<id>.jpg
  function prepare(file, opts) {
    opts = opts || {};
    var key = Date.now().toString(36) + (serial++).toString(36), base = DIR + slug(file.name) + '-' + key;
    // imagem colada (Ctrl+V) chega com um nome genérico: aí o título fica para o dono escrever
    var it = { src: '', title: /^image\.(png|jpe?g|gif|webp)$/i.test(file.name) ? '' : words(file.name), title_pt: '', date: today(), _new: true, _files: [], _url: '' };
    if (opts.cover) it.id = opts.id || key;
    function og(blob) { if (opts.cover && blob) it._files.push({ path: 'w/' + it.id + '.jpg', blob: blob }); }
    if (/^video\//.test(file.type)) {
      if (!/^video\/(mp4|webm)$/.test(file.type)) return Promise.reject(new Error('use vídeo em MP4 ou WebM (este é ' + (file.type || 'de um formato desconhecido') + ').'));
      if (file.size > MAX_VIDEO) return Promise.reject(new Error('o vídeo tem ' + mb(file.size) + ' e o limite é 50 MB. Exporte em 1080p ou menos, ou corte um trecho mais curto.'));
      it.type = 'video'; it.src = base + (file.type === 'video/webm' ? '.webm' : '.mp4');
      return scrub(file).then(function (video) {
        it._files.push({ path: it.src, blob: video });
        return frame(video, opts.cover).then(function (shot) {
          if (shot) { it.poster = base + '-capa' + ext(shot.poster); it._files.push({ path: it.poster, blob: shot.poster }); it._url = URL.createObjectURL(shot.poster); og(shot.og); }
          if (shot && shot.wall) { it.wall = base + '-parede' + ext(shot.wall); it._files.push({ path: it.wall, blob: shot.wall }); }
          else it._url = URL.createObjectURL(video);     // sem capa: o cartão mostra o próprio vídeo (ver picture)
          return it;
        });
      });
    }
    if (!/^image\//.test(file.type)) return Promise.reject(new Error('só imagens e vídeos entram no portfólio.'));
    // SVG não entra: ele pode levar código escondido, que rodaria no endereço do site se alguém abrisse o arquivo direto
    // (e de lá conseguiria ler a chave deste painel). Para desenhos vetoriais, exporte em PNG.
    if (/^image\/svg/.test(file.type) || /\.svg$/i.test(file.name)) return Promise.reject(new Error('arquivos SVG não são aceitos, por segurança. Exporte o desenho em PNG e envie de novo.'));
    it.type = 'image';
    // GIF: a animação vai como está, e a miniatura é o primeiro quadro, parado. A grade do site mostra a miniatura, então o GIF
    // só se mexe quando o visitante abre o trabalho (e quem pediu menos movimento não fica com uma animação sem fim na grade).
    var gif = file.type === 'image/gif';
    return openImage(file).then(function (img) {
      // a impressão do original (ver "O original"): os pixels do arquivo escolhido, antes de qualquer conversão
      var p = pixelsOf(img), semi = semiTransparent(p.data);
      return digest(p.data).then(function (px) {
        p = null;                                   // os pixels já viraram a impressão: libera a memória antes de preparar
        var orig = { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height, px: px, semi: semi };
        var pano = !gif && panoOn() && isPanoSize(orig.w, orig.h), front = pano ? panoFront(img) : null;
        // o padrão do site é a foto quadrada (como as do ArtStation; a 360° continua 2 por 1): a que não é vai do mesmo jeito,
        // e o recado da área de envio avisa (ver batch). _flat não vai para o site (clean só leva os campos públicos).
        if (!pano && orig.w !== orig.h) it._flat = 'não é quadrada (' + orig.w + ' × ' + orig.h + ' px). O padrão do site é a foto quadrada: no cartão, aparece só o quadrado do meio dela (na página do trabalho, ela aparece inteira).';
        return (gif ? Promise.resolve({ blob: file, check: 'ok' }) : fullOf(file, img, orig, pano ? PANO_FULL : FULL)).then(function (got) {
          var full = got.blob;
          if (pano) it.pano = true;
          // a impressão do arquivo que vai para o site, só quando ele tem os pixels do original; numa imagem 360°, a miniatura
          // e a prévia do link saem da vista da frente
          var ws = opts.cover ? wallSide(front || img) : 0;
          return Promise.all([front ? shrink(front, PANO_W) : shrink(img, thumbSide(img)), opts.cover ? ogShot(front || img) : null, got.check === 'ok' ? bytes(full).then(digest) : null, ws ? shrink(front || img, ws) : null]).then(function (r) {
            var small = r[0];
            it.src = base + ext(full); it.thumb = base + '-mini' + ext(small);
            it._files.push({ path: it.src, blob: full }, { path: it.thumb, blob: small });
            if (r[3]) { it.wall = base + '-parede' + ext(r[3]); it._files.push({ path: it.wall, blob: r[3] }); }
            og(r[1]);
            it._url = URL.createObjectURL(small);
            it.orig = { w: orig.w, h: orig.h, px: orig.px }; if (r[2]) it.orig.file = r[2]; it._check = got.check;
            if (img.close) img.close();
            return it;
          });
        });
      });
    });
  }
  // Prepara uma leva de arquivos, um por vez: check(arquivo) diz por que recusar (ou ''), each(item pronto) põe na lista.
  // Enquanto houver leva em preparo (pending), o Publicar fica desligado: senão a lista iria ao ar sem os arquivos que faltam.
  // say(texto, ok): onde vai o recado (o padrão é embaixo da área de envio; o devlog mostra no próprio trabalho)
  function batch(files, check, each, prep, say) {
    // notes: os avisos que não impedem (a foto que não é quadrada), só no recado da área de envio (capas e fotos extras; no
    // devlog, a foto aparece inteira, na proporção dela)
    var problems = [], notes = [], chain = Promise.resolve(), run = prep || function (file) { return prepare(file); }, mine = !say;
    say = say || function (t, ok) { filesMsg.className = 'msg msg--files' + (ok ? ' is-ok' : ''); filesMsg.textContent = t; };
    pending++; refresh();
    say('Preparando ' + files.length + (files.length > 1 ? ' arquivos...' : ' arquivo...'), true);
    files.forEach(function (file, i) {
      chain = chain.then(function () {
        var bad = check(file);
        if (bad) { problems.push(file.name + ': ' + bad); return; }
        return run(file, i).then(function (x) { if (mine && x && x._flat) notes.push(file.name + ': ' + x._flat); each(x); note = null; render(); }, function (err) { problems.push(file.name + ': ' + err.message); });
      });
    });
    function end() {
      pending--;
      if (problems.length || notes.length || !pending) say(problems.concat(notes).join('\n'), !problems.length && notes.length > 0);
      refresh();
    }
    return chain.then(end, end);
  }
  function addFiles(fileList) {
    var files = [].slice.call(fileList);
    if (!files.length) return;
    if (busy) { filesMsg.className = 'msg msg--files'; filesMsg.textContent = WAIT; filesIn.value = ''; return; }
    // os trabalhos novos entram no topo, na ordem em que foram escolhidos: no site, os mais recentes aparecem primeiro
    var at = 0;
    batch(files, function () { return ''; }, function (it) { items.splice(at++, 0, it); }, function (file) { return prepare(file, { cover: true }); }).then(function () { filesIn.value = ''; });
  }
  filesIn.addEventListener('change', function () { addFiles(filesIn.files); });
  // Colar uma imagem (Ctrl+V) em qualquer lugar do painel cria um trabalho novo com ela
  document.addEventListener('paste', function (e) {
    if (panelEl.hidden) return;
    var t = e.target, cd = e.clipboardData;
    // colando num campo de texto algo que também tem texto (o Word e o Excel mandam o texto junto com uma imagem dele): vale o texto
    if (t && t.closest && t.closest('textarea, input[type="text"]') && cd && [].indexOf.call(cd.types || [], 'text/plain') >= 0) return;
    var pics = [].slice.call((cd && cd.files) || []).filter(function (f) { return /^image\//.test(f.type); });
    if (!pics.length) return;
    e.preventDefault();
    addFiles(pics);
  });
  // Fotos extras de um trabalho: só imagens, reduzidas como as outras, com miniatura
  function addExtras(it, fileList) {
    var files = [].slice.call(fileList), room = MAX_PICS - 1 - (it.more || []).length, cut = 0;
    if (!files.length) return;
    if (busy) { filesMsg.className = 'msg msg--files'; filesMsg.textContent = WAIT; return; }
    if (room <= 0) { filesMsg.className = 'msg msg--files'; filesMsg.textContent = 'Este trabalho já tem ' + MAX_PICS + ' imagens, o máximo. Tire uma foto extra para colocar outra.'; return; }
    if (files.length > room) { cut = files.length - room; files = files.slice(0, room); }
    batch(files, function (file) {
      return !/^image\//.test(file.type) || /^image\/svg/.test(file.type) ? 'como foto extra, só imagens (PNG, JPEG, WebP ou GIF).' : '';
    }, function (x) {
      it.more = it.more || [];
      if (it.more.length >= MAX_PICS - 1) { if (x._url) URL.revokeObjectURL(x._url); cut++; return; }   // outra leva já encheu o trabalho
      it.more.push({ src: x.src, thumb: x.thumb, orig: x.orig, pano: !!x.pano, _check: x._check, _files: x._files, _url: x._url, _new: true });
    }).then(function () {
      if (cut) { filesMsg.className = 'msg msg--files'; filesMsg.textContent = (filesMsg.textContent ? filesMsg.textContent + '\n' : '') + 'Cada trabalho tem até ' + MAX_PICS + ' imagens: ' + (cut > 1 ? cut + ' fotos ficaram de fora.' : '1 foto ficou de fora.'); }
    });
  }
  // Arquivo que sai do site ao publicar (se nenhum trabalho da lista ainda o usar; ver publish)
  function gone(path) { if (mine(path) && removed.indexOf(path) < 0) removed.push(path); }
  function dropExtra(it, k) {
    if (busy) return;
    var m = it.more[k];
    if (!m._new && !window.confirm('Tirar esta foto extra? Ela sai do site quando você publicar.')) return;
    it.more.splice(k, 1);
    if (m._url) URL.revokeObjectURL(m._url);
    if (!m._new) { goneExtras++; [m.src, m.thumb].forEach(gone); }
    note = null; render();
  }
  ['dragenter', 'dragover'].forEach(function (name) { dropEl.addEventListener(name, function (e) { e.preventDefault(); dropEl.classList.add('is-over'); }); });
  ['dragleave', 'drop'].forEach(function (name) { dropEl.addEventListener(name, function (e) { e.preventDefault(); dropEl.classList.remove('is-over'); }); });
  dropEl.addEventListener('drop', function (e) { if (e.dataTransfer) addFiles(e.dataTransfer.files); });
  ['dragover', 'drop'].forEach(function (name) { window.addEventListener(name, function (e) { e.preventDefault(); }); });   // soltar fora da área não abre o arquivo no navegador

  // ---------- Vídeo do YouTube: o item guarda só o link ----------
  function ytId(url) { var m = /(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live)\/)([A-Za-z0-9_-]{11})/.exec(String(url || '')); return m ? m[1] : ''; }
  tubeForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var id = ytId(tubeIn.value.trim()), src = 'https://youtu.be/' + id;
    if (busy) { tubeMsg.textContent = WAIT; return; }
    if (!id) { tubeMsg.textContent = 'Não reconheci este link. Abra o vídeo no YouTube, clique em Compartilhar e cole o link aqui.'; return; }
    if (items.some(function (it) { return it.type === 'youtube' && ytId(it.src) === id; })) { tubeMsg.textContent = 'Este vídeo já está na lista.'; return; }
    items.unshift({ type: 'youtube', src: src, id: id, title: '', title_pt: '', date: today(), _new: true, _files: [], _url: '' });      // no topo, como os outros novos
    tubeIn.value = ''; tubeMsg.textContent = ''; note = null; render();
  });

  // ---------- O devlog: a página do trabalho no site ----------
  // Embaixo da galeria, na página do trabalho (js/page.js, "A página do projeto"), vão os blocos montados aqui, nesta
  // ordem: subtítulo, texto, fotos com legenda (de 1 a 6 lado a lado; uma imagem 360° vira a vista 360°) e vídeo (do
  // YouTube, pelo link, ou um arquivo MP4/WebM). Cada texto em português e, se quiser, em inglês (sem o inglês, o site
  // mostra o português). As fotos passam pela mesma preparação das outras: o original sem perda, com a conferência.
  var BLK = { h: 'Subtítulo', p: 'Texto', img: 'Fotos', video: 'Vídeo' };
  var BFIELDS = ['blk__pt', 'blk__en', 'blk__src', 'blk__files', 'blk__up', 'blk__down', 'blk__del'];
  var wantBlk = null;          // o bloco recém-criado: depois de desenhar, o foco vai para o primeiro campo dele
  function blocksIn(it) { if (!Array.isArray(it.blocks)) it.blocks = []; return it.blocks; }
  function revokeBlock(b) { if (!b) return; if (b._url) URL.revokeObjectURL(b._url); (b.pics || []).forEach(function (m) { if (m._url) URL.revokeObjectURL(m._url); }); }
  function goneBlock(b) {      // os arquivos publicados de um bloco que sai (ver gone)
    if (b.t === 'img') (b.pics || []).forEach(function (m) { if (!m._new) [m.src, m.thumb].forEach(gone); });
    else if (b.t === 'video' && b.type === 'video' && !b._new) [b.src, b.poster].forEach(gone);
  }
  function blockOut(it, b) { var l = blocksIn(it), k = l.indexOf(b); if (k >= 0) l.splice(k, 1); }
  // o recado do devlog, no próprio trabalho (fica guardado para a lista redesenhada)
  function logSay(it) {
    return function (t, ok) {
      it._logMsg = t ? { t: t, ok: !!ok } : null;
      var row = listEl.children[drawn.indexOf(it)], el = row && $('.log__msg', row);
      if (el) { el.className = 'msg log__msg' + (ok ? ' is-ok' : ''); el.textContent = t || ''; }
    };
  }
  function newBlock(it, b) { if (busy) { logSay(it)(WAIT); return; } blocksIn(it).push(b); it._open = true; wantBlk = b; note = null; render(); }
  // fotos no devlog: num bloco que já existe (b) ou num novo, no fim
  function addBlockPics(it, b, fileList) {
    var files = [].slice.call(fileList || []), say = logSay(it), cut = 0;
    if (!files.length) return;
    if (busy) { say(WAIT); return; }
    if (!b) { b = { t: 'img', pics: [], pt: '', en: '' }; blocksIn(it).push(b); wantBlk = b; it._open = true; }
    var room = MAX_BPICS - b.pics.length - (b._wait || 0);
    if (room <= 0) { say('Este bloco já tem ' + MAX_BPICS + ' fotos, o máximo. Para mais, use o "+ Fotos" de novo (vira outro bloco).'); return; }
    if (files.length > room) { cut = files.length - room; files = files.slice(0, room); }
    b._wait = (b._wait || 0) + files.length; note = null; render();
    batch(files, function (file) {
      return !/^image\//.test(file.type) || /^image\/svg/.test(file.type) ? 'no bloco de fotos entram só imagens (PNG, JPEG, WebP ou GIF); para vídeo, use o "+ Vídeo (arquivo)".' : '';
    }, function (x) {
      b._wait = Math.max(0, (b._wait || 0) - 1);
      if (b.pics.length >= MAX_BPICS) { revoke(x); cut++; return; }
      b.pics.push({ src: x.src, thumb: x.thumb, orig: x.orig, pano: !!x.pano, _check: x._check, _files: x._files, _url: x._url, _new: true });
    }, null, say).then(function () {
      b._wait = 0;
      if (!b.pics.length) blockOut(it, b);         // nenhuma deu certo: o bloco vazio sai
      if (cut) say((it._logMsg ? it._logMsg.t + '\n' : '') + 'Cada bloco tem até ' + MAX_BPICS + ' fotos lado a lado: ' + (cut > 1 ? cut + ' ficaram de fora' : '1 ficou de fora') + ' (use o "+ Fotos" de novo para um bloco novo).');
      note = null; render();
    });
  }
  function addBlockVideo(it, fileList) {
    var file = fileList && fileList[0], say = logSay(it), b;
    if (!file) return;
    if (busy) { say(WAIT); return; }
    b = { t: 'video', type: 'video', src: '', pt: '', en: '', _wait: 1 };
    blocksIn(it).push(b); wantBlk = b; it._open = true; note = null; render();
    batch([file], function (f) { return /^video\//.test(f.type) ? '' : 'aqui entra um vídeo em MP4 ou WebM (para fotos, use o "+ Fotos").'; }, function (x) {
      b.src = x.src; b.poster = x.poster; b._files = x._files; b._url = x._url; b._new = true; b._wait = 0;
    }, null, say).then(function () {
      b._wait = 0;
      if (!b.src) blockOut(it, b);
      note = null; render();
    });
  }
  function dropBlockPic(it, b, k) {
    if (busy) return;
    var m = b.pics[k];
    if (!m._new && !window.confirm('Tirar esta foto do devlog? Ela sai do site quando você publicar.')) return;
    b.pics.splice(k, 1);
    if (m._url) URL.revokeObjectURL(m._url);
    if (!m._new) [m.src, m.thumb].forEach(gone);
    if (!b.pics.length && !b._wait && !b.pt && !b.en) blockOut(it, b);     // o bloco ficou vazio
    note = null; render();
  }
  function dropBlock(it, k) {
    var l = blocksIn(it), b = l[k];
    if (busy || !b || b._wait) return;
    var media = b.t === 'img' ? b.pics.some(function (m) { return !m._new; }) : b.t === 'video' && b.type === 'video' && !b._new;
    var filled = !!(String(b.pt || '').trim() || String(b.en || '').trim() || (b.t === 'img' && b.pics.length) || (b.t === 'video' && String(b.src || '').trim()));
    if (filled && !window.confirm('Tirar este bloco do devlog (' + (BLK[b.t] || 'bloco').toLowerCase() + ')?' + (media ? ' O que ele tem de foto ou vídeo sai do site quando você publicar.' : ''))) return;
    l.splice(k, 1); goneBlock(b); revokeBlock(b);
    note = null; render();
  }
  function moveBlock(it, k, d) { if (busy) return; var l = blocksIn(it), b = l.splice(k, 1)[0]; l.splice(k + d, 0, b); note = null; render(); }
  function make(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  // um campo de texto do bloco (key: pt ou en)
  // Os campos de texto longo (a descrição do trabalho, os textos e as legendas do devlog) crescem com o texto, sem barra de
  // rolagem dentro deles (o CSS faz com field-sizing; no navegador sem ele, grow), e perto do limite dizem quantas letras
  // faltam: o campo para de aceitar letras no limite, e um texto colado maior que ele perdia o fim sem aviso.
  var GROWS = !!(window.CSS && CSS.supports && CSS.supports('field-sizing', 'content'));
  function grow(f) {
    if (GROWS || !f.offsetParent) return;
    f.style.height = 'auto'; f.style.height = (f.scrollHeight + 2) + 'px';
  }
  function roomy(f, max) {
    var c = make('span', 'count');
    f.maxLength = max;
    function show() {
      var n = f.value.length;
      c.textContent = n >= max ? 'Chegou ao limite de ' + max + ' letras.' : n >= max * 0.85 ? 'Faltam ' + (max - n) + ' letras para o limite (' + max + ').' : '';
      c.classList.toggle('is-full', n >= max);
      grow(f);
    }
    f.addEventListener('input', show); f.addEventListener('focus', function () { grow(f); });
    f.insertAdjacentElement('afterend', c); show();
  }
  function blkField(b, key, label, hint, multi, max, ph) {
    var lb = make('label', 'blk__field'), f = make(multi ? 'textarea' : 'input', 'blk__' + key);
    lb.appendChild(document.createTextNode(label + ' '));
    if (hint) lb.appendChild(make('span', '', hint));
    if (multi) f.rows = b.t === 'p' ? 5 : 2; else { f.type = 'text'; f.autocomplete = 'off'; }
    f.maxLength = max; f.value = b[key] || ''; if (ph) f.placeholder = ph;
    f.addEventListener('input', function () { b[key] = f.value; note = null; refresh(); });
    lb.appendChild(f);
    if (multi) roomy(f, max);
    return lb;
  }
  function blkButton(cls, textIn, label) { var bt = make('button', cls, textIn); bt.type = 'button'; bt.setAttribute('aria-label', label); return bt; }
  function drawLog(it, row) {
    var list = $('.log__list', row), msg = $('.log__msg', row), l = blocksIn(it);
    if (it._logMsg) { msg.className = 'msg log__msg' + (it._logMsg.ok ? ' is-ok' : ''); msg.textContent = it._logMsg.t; }
    l.forEach(function (b, k) {
      var li = make('li', 'blk blk--' + b.t), top = make('div', 'blk__top'), name;
      li.hrB = b;
      name = b.t === 'video' ? (b.type === 'youtube' ? 'Vídeo do YouTube' : 'Vídeo') : b.t === 'img' ? (b.pics.length > 1 ? b.pics.length + ' fotos lado a lado' : 'Foto') : BLK[b.t] || b.t;
      top.appendChild(make('span', 'blk__kind', (k + 1) + '. ' + name));
      var up = blkButton('blk__up', '↑', 'Subir este bloco'), down = blkButton('blk__down', '↓', 'Descer este bloco'), del = blkButton('blk__del', 'Tirar', 'Tirar este bloco do devlog');
      up.disabled = k === 0; down.disabled = k === l.length - 1; del.disabled = !!b._wait;
      up.addEventListener('click', function () { moveBlock(it, k, -1); });
      down.addEventListener('click', function () { moveBlock(it, k, 1); });
      del.addEventListener('click', function () { dropBlock(it, k); });
      top.appendChild(up); top.appendChild(down); top.appendChild(del);
      li.appendChild(top);
      var cap = b.t === 'img' || b.t === 'video';
      if (b.t === 'img') {
        var pics = make('div', 'blk__pics');
        b.pics.forEach(function (m, j) {
          var w = make('div', 'blk__x' + (m._new ? ' is-new' : '') + (m.pano ? ' is-pano' : '')), img = make('img'), x = blkButton('', '×', 'Tirar a foto ' + (j + 1) + ' deste bloco');
          img.alt = ''; img.loading = 'lazy'; img.src = m._url || RAW + (m.thumb || m.src);
          img.addEventListener('click', function () {});        // ver row__x: o toque na foto não vai parar no ×
          x.addEventListener('click', function () { dropBlockPic(it, b, j); });
          w.appendChild(img); w.appendChild(x); pics.appendChild(w);
        });
        for (var n = 0; n < (b._wait || 0); n++) pics.appendChild(make('div', 'blk__x is-wait', 'Preparando…'));
        li.appendChild(pics);
        var full = b.pics.length + (b._wait || 0) >= MAX_BPICS, add = make('label', 'blk__more' + (full ? ' is-full' : '')), inp = make('input', 'blk__files');
        add.appendChild(make('span', '', full ? MAX_BPICS + ' de ' + MAX_BPICS + ' fotos (o máximo do bloco)' : '+ Mais fotos neste bloco (' + b.pics.length + ' de ' + MAX_BPICS + ')'));
        inp.type = 'file'; inp.multiple = true; inp.accept = 'image/png,image/jpeg,image/webp,image/avif,image/gif'; inp.disabled = full;
        inp.addEventListener('change', function () { addBlockPics(it, b, inp.files); inp.value = ''; });
        add.appendChild(inp); li.appendChild(add);
      } else if (b.t === 'video' && b.type === 'youtube') {
        var lb = make('label', 'blk__field blk__link'), src = make('input', 'blk__src'), see = make('img', 'blk__yt'), bad = make('p', 'msg blk__msg');
        lb.appendChild(document.createTextNode('Link do vídeo no YouTube '));
        src.type = 'text'; src.inputMode = 'url'; src.autocomplete = 'off'; src.maxLength = 200; src.placeholder = 'https://youtu.be/...'; src.value = b.src || '';
        see.alt = ''; see.loading = 'lazy';
        function look() {
          var id = ytId(b.src);
          see.hidden = !id; if (id) see.src = 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
          bad.textContent = String(b.src || '').trim() && !id ? 'Não reconheci este link. Abra o vídeo no YouTube, clique em Compartilhar e cole o link aqui.' : '';
        }
        src.addEventListener('input', function () { b.src = src.value; look(); note = null; refresh(); });
        lb.appendChild(src); li.appendChild(lb); li.appendChild(bad); li.appendChild(see); look();
      } else if (b.t === 'video') {
        var box = make('div', 'blk__video');
        if (b._wait) box.textContent = 'Preparando o vídeo…';
        else if (b.poster) { var pi = make('img'); pi.alt = ''; pi.loading = 'lazy'; pi.src = b._new ? b._url : RAW + b.poster; box.appendChild(pi); }
        else if (b.src) { var vd = make('video'); vd.muted = true; vd.playsInline = true; vd.preload = 'metadata'; vd.src = b._new ? b._url : RAW + b.src; box.appendChild(vd); }
        li.appendChild(box);
      }
      var grid = make('div', 'blk__grid');
      if (b.t === 'h') {
        grid.appendChild(blkField(b, 'en', 'Subtítulo', '(em inglês: o site é só em inglês)', false, MAX_BH, 'How it started'));
      } else if (b.t === 'p') {
        grid.appendChild(blkField(b, 'en', 'Texto', '(em inglês: o site é só em inglês)', true, MAX_BP, 'What you did, what changed, what was hard, what is next...'));
      } else if (cap) {
        grid.appendChild(blkField(b, 'en', 'Legenda', '(opcional, em inglês, até ' + MAX_BCAP + ' letras)', true, MAX_BCAP, b.t === 'img' ? 'The courtyard, still without the lights.' : 'A walk through the map.'));
      }
      li.appendChild(grid);
      list.appendChild(li);
    });
    $('.log__count', row).textContent = l.length ? l.length + (l.length > 1 ? ' blocos' : ' bloco') : 'vazio';
    [].forEach.call(row.querySelectorAll('.log__new[data-t]'), function (bt) {
      bt.addEventListener('click', function () {
        var t = bt.dataset.t;
        newBlock(it, t === 'yt' ? { t: 'video', type: 'youtube', src: '', pt: '', en: '' } : { t: t, pt: '', en: '' });
      });
    });
    var picsIn = $('.log__pics', row), vidIn = $('.log__video', row);
    picsIn.addEventListener('change', function () { addBlockPics(it, null, picsIn.files); picsIn.value = ''; });
    vidIn.addEventListener('change', function () { addBlockVideo(it, vidIn.files); vidIn.value = ''; });
    var full = l.length >= MAX_BLOCKS;
    [].forEach.call(row.querySelectorAll('.log__new'), function (x) { x.classList.toggle('is-full', full); });
    [].forEach.call(row.querySelectorAll('.log__new button, button.log__new, .log__new input'), function (x) { x.disabled = full; });
    if (full && !it._logMsg) { msg.className = 'msg log__msg is-ok'; msg.textContent = 'O devlog chegou a ' + MAX_BLOCKS + ' blocos, o máximo.'; }
  }

  // ---------- Desenhar a lista ----------
  function picture(it) {
    var el, shown = it._url || (it.thumb || it.poster || (it.type === 'image' ? it.src : ''));
    // vídeo sem quadro de capa (o navegador não conseguiu ler um): o próprio vídeo, parado no começo, como no site
    if (it.type === 'video' && !it.poster) { el = document.createElement('video'); el.muted = true; el.playsInline = true; el.preload = 'metadata'; el.src = it._url || RAW + it.src; return el; }
    if (it.type === 'youtube' && !shown) { el = document.createElement('img'); el.alt = ''; el.loading = 'lazy'; el.src = 'https://i.ytimg.com/vi/' + ytId(it.src) + '/hqdefault.jpg'; return el; }
    el = document.createElement('img'); el.alt = ''; el.loading = 'lazy'; el.src = it._url ? shown : RAW + shown;
    return el;
  }
  // Redesenhar a lista recria todos os campos. Para quem está digitando ou usando o teclado não se perder, o foco volta
  // ao mesmo campo do mesmo trabalho, com o cursor no mesmo ponto (ou ao lugar mais perto, se aquilo saiu da lista).
  var drawn = [];      // o trabalho de cada cartão desenhado, na ordem
  var FIELDS = ['row__edit', 'row__title', 'row__desc', 'row__kind', 'row__date', 'row__year', 'row__tags', 'row__files', 'row__up', 'row__down', 'row__del'];
  function spot() {    // onde está o foco dentro da lista
    var a = document.activeElement, row = a && a.closest && listEl.contains(a) ? a.closest('.row') : null, s, box;
    if (!row) return null;
    box = a.getBoundingClientRect();
    s = { at: [].indexOf.call(listEl.children, row), field: '', x: -1 };
    s.it = drawn[s.at];
    s.seen = box.bottom > 0 && box.top < innerHeight;            // estava à vista? (se o dono rolou para longe, a página não pula de volta)
    FIELDS.forEach(function (c) { if (a.classList.contains(c)) s.field = c; });
    if (a.parentNode.classList.contains('row__x')) s.x = [].indexOf.call(a.parentNode.parentNode.children, a.parentNode);   // o × de uma foto extra
    // no devlog: o bloco (e o campo, o botão ou o × de uma foto dele), ou um dos botões de adicionar
    var bk = a.closest('.blk');
    if (bk) {
      s.blk = [].indexOf.call(bk.parentNode.children, bk); s.bo = bk.hrB; s.bf = ''; s.bx = -1;
      BFIELDS.forEach(function (c) { if (a.classList.contains(c)) s.bf = c; });
      if (a.parentNode.classList.contains('blk__x')) s.bx = [].indexOf.call(a.parentNode.parentNode.children, a.parentNode);
    } else if (a.closest('.log__add')) s.ladd = a.dataset.t ? '[data-t="' + a.dataset.t + '"]' : a.classList.contains('log__pics') ? '.log__pics' : '.log__video';
    try { if (typeof a.selectionStart === 'number') { s.from = a.selectionStart; s.to = a.selectionEnd; s.dir = a.selectionDirection; s.top = a.scrollTop; } } catch (e) {}
    return s;
  }
  function back(s) {
    if (!s) return;
    var i = items.indexOf(s.it), row, el, xs;
    if (i < 0) i = Math.min(s.at, items.length - 1);      // o trabalho saiu da lista: o cartão que ficou no lugar dele
    row = listEl.children[i];
    if (!row) { filesIn.focus(); return; }                // a lista ficou vazia: o "Escolher imagens"
    if (s.blk !== undefined) {
      // no devlog: o mesmo bloco (que pode ter mudado de lugar), ou o que ficou no lugar dele
      var bl = row.querySelectorAll('.log__list > .blk'), bi = -1, bk;
      [].forEach.call(bl, function (x, j) { if (x.hrB === s.bo) bi = j; });
      bk = bl[bi >= 0 ? bi : Math.min(s.blk, bl.length - 1)];
      if (bk) {
        if (s.bx >= 0) { xs = bk.querySelectorAll('.blk__x button'); el = xs[Math.min(s.bx, xs.length - 1)] || $('.blk__files', bk); }
        else if (s.bf) el = $('.' + s.bf, bk);
        if (el && el.disabled) el = $(s.bf === 'blk__up' ? '.blk__down' : '.blk__up', bk);
        if (!el || el.disabled) el = $('.blk__del', bk);
      }
      if (!el || el.disabled) el = $('.log__new', row);
    } else if (s.ladd) el = $('.log__add ' + s.ladd, row);
    else if (s.x >= 0) { xs = row.querySelectorAll('.row__x button'); el = xs[Math.min(s.x, xs.length - 1)] || $('.row__files', row); }   // a foto extra ao lado, ou o "+ Fotos extras"
    else if (s.field) el = $('.' + s.field, row);
    if (s.blk === undefined && !s.ladd && el && el.disabled) el = $(s.field === 'row__up' ? '.row__down' : '.row__up', row);     // chegou ao topo ou ao fim: a outra seta
    if (!el || el.disabled) el = $('.row__del', row);
    el.focus({ preventScroll: !s.seen });         // à vista, continua à vista (a seta de um trabalho que desceu, por exemplo)
    if (s.from !== undefined && el.setSelectionRange) { try { el.setSelectionRange(s.from, s.to, s.dir); el.scrollTop = s.top; } catch (e) {} }
  }
  // as tags que já existem em algum trabalho, em ordem alfabética (a sugestão do campo de tags)
  function allTags() {
    var seen = {}, out = [];
    items.forEach(function (it) { tagsOf(it.tags).forEach(function (t) { var k = t.toLowerCase(); if (!seen[k]) { seen[k] = 1; out.push(t); } }); });
    return out.sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
  }
  function fillTags() {
    var dl = document.getElementById('tag-names'); if (!dl) return;
    dl.textContent = '';
    allTags().forEach(function (t) { var o = document.createElement('option'); o.value = t; dl.appendChild(o); });
  }
  // O trabalho com a data trocada vai para o lugar dela na lista: depois dos mais novos, antes dos mais velhos (no mesmo
  // dia, na frente dos outros). Sem data (um vídeo do YouTube antigo) conta como novo. A ordem continua podendo ser
  // trocada à mão (⠿ e setas).
  // O trabalho só muda de lugar depois do clique que tirou o foco da data: a lista é redesenhada, e no meio do clique o
  // campo ou botão clicado (o título ao lado, o Apagar de outro trabalho) sumiria antes de receber o clique, e o foco ia
  // parar na página. Sem botão apertado (o Tab), logo depois de o foco chegar no campo seguinte.
  var pressing = false;
  document.addEventListener('pointerdown', function () { pressing = true; }, true);
  function afterPress(fn) {
    if (!pressing) { setTimeout(fn, 0); return; }
    var up = function () { document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true); pressing = false; setTimeout(fn, 0); };
    document.addEventListener('pointerup', up, true); document.addEventListener('pointercancel', up, true);
  }
  document.addEventListener('pointerup', function () { setTimeout(function () { pressing = false; }, 0); }, true);
  // A ordem da lista é a do site: pelo mês, do mais novo para o mais velho (no mesmo mês, a ordem em que estavam; sem data,
  // na frente). O site (js/page.js, byDate) faz a mesma conta, então a lista mostra o que vai aparecer. Arrastar ou usar
  // as setas só muda a ordem entre trabalhos do mesmo mês; para mudar o lugar de um trabalho, muda-se o mês dele. (Até
  // 13/12/2026, a ordem e a data eram pelo dia.)
  function byDay(list) {
    return list.map(function (it, i) { return { it: it, i: i, d: monthOf(it) || '9999-12' }; })
      .sort(function (a, b) { return a.d === b.d ? a.i - b.i : a.d < b.d ? 1 : -1; }).map(function (x) { return x.it; });
  }
  function settle(it) {
    it._dated = false;
    var i = items.indexOf(it), d = monthOf(it);
    if (i < 0 || !d || busy) return;
    items.splice(i, 1);
    var at = 0;                                                            // o primeiro do mês dele
    while (at < items.length && (monthOf(items[at]) || '9999-12') > d) at++;
    items.splice(at, 0, it);
    if (at !== i) render();
  }
  function render() {
    var s = spot();
    listEl.textContent = ''; chips = [];
    items.forEach(function (it, i) {
      var row = rowTpl.content.firstElementChild.cloneNode(true), meta = $('.row__meta', row), size = 0;
      row.classList.toggle('is-new', !!it._new);
      $('.row__pic', row).appendChild(picture(it));
      // cada pedaço da linha num elemento: texto solto numa linha flexível vira um bloco só ("ImagemMapas3 fotos")
      function bit(text) { var x = document.createElement('span'); x.textContent = text; meta.appendChild(x); }
      bit(it.type === 'youtube' ? 'YouTube' : it.type === 'video' ? 'Vídeo' : 'Imagem');
      var cat = cats.filter(function (c) { return c.id === it.kind; })[0];
      if (cat) bit(cat.en || cat.pt);
      if ((it.more || []).length) bit((it.more.length + 1) + ' fotos');
      var nb = cleanBlocks(it.blocks).length; if (nb) bit('Devlog: ' + nb + (nb > 1 ? ' blocos' : ' bloco'));
      var panoLog = (Array.isArray(it.blocks) ? it.blocks : []).some(function (b) { return b && b.t === 'img' && (b.pics || []).some(function (m) { return m.pano; }); });
      var panos = (it.pano ? 1 : 0) + (it.more || []).filter(function (m) { return m.pano; }).length;
      function tag(text) { var b = document.createElement('b'); b.textContent = text; meta.appendChild(b); }
      if (i === 0) tag('Destaque');
      if (panos) tag(panos > 1 ? panos + ' vistas 360°' : 'Vista 360°');
      else if (panoLog) tag('Vista 360° no devlog');
      var sent = monthOf(it); if (sent) bit(MESES[+sent.slice(5) - 1].slice(0, 3) + ' ' + sent.slice(0, 4));       // "dez 2026", como no site
      var tagBit = document.createElement('span'); meta.appendChild(tagBit);       // as tags (atualizadas ao mexer nelas, ver drawTags)
      if (it._new) { tag('Novo'); it._files.forEach(function (f) { size += f.blob.size; }); if (size) bit(mb(size)); }
      // a conferência das imagens (ver "A conferência das imagens publicadas"): o selo na linha, e cada imagem no trabalho aberto
      var chip = document.createElement('span'); chip.className = 'chk'; meta.appendChild(chip);
      chips.push({ it: it, chip: chip, list: $('.row__check', row) });
      var cmpIn = $('.row__compare-files', row), cmpOut = $('.row__compare-msg', row);
      $('.row__compare', row).hidden = it.type !== 'image';
      if (it._cmp) { cmpOut.textContent = it._cmp.text; cmpOut.classList.toggle('is-ok', it._cmp.ok); }
      cmpIn.addEventListener('change', function () { compare(it, cmpIn.files, cmpOut); cmpIn.value = ''; });
      // só em inglês: o site é só em inglês desde 13/12/2026 (o português que já estava no arquivo fica guardado, sem aparecer)
      var en = $('.row__title', row), cap = $('.row__cap', row);
      var den = $('.row__desc', row), kind = $('.row__kind', row);
      // Os trabalhos já publicados começam fechados (só a linha-resumo); os novos, abertos. O Editar abre e fecha (fica
      // lembrado enquanto o painel está aberto, mesmo quando a lista é redesenhada; não vai para o arquivo).
      var opened = it._open === undefined ? !!it._new : it._open, edit = $('.row__edit', row), sum = $('.row__sum', row);
      row.classList.toggle('is-closed', !opened);
      edit.textContent = opened ? 'Fechar' : 'Editar'; edit.setAttribute('aria-expanded', String(opened));
      edit.addEventListener('click', function () { it._open = !opened; render(); });
      function preview() {
        cap.textContent = it.title || it.title_pt || '';
        sum.textContent = it.title || it.title_pt || 'Sem título';
        edit.setAttribute('aria-label', (opened ? 'Fechar a edição de ' : 'Editar ') + (it.title || it.title_pt || 'este trabalho'));
      }
      en.value = it.title || ''; den.value = it.desc || '';
      roomy(den, MAX_DESC);
      [{ id: '', en: 'Sem categoria' }].concat(cats).forEach(function (c) { var o = document.createElement('option'); o.value = c.id; o.textContent = c.en || c.pt; kind.appendChild(o); });
      kind.value = ids(cats).indexOf(it.kind) >= 0 ? it.kind : '';
      preview();
      en.addEventListener('input', function () { it.title = en.value; note = null; preview(); refresh(); });
      den.addEventListener('input', function () { it.desc = den.value; note = null; refresh(); });
      kind.addEventListener('change', function () { it.kind = kind.value; note = null; drawKinds(); refresh(); });
      // O mês e o ano do trabalho (para um antigo, os de quando ele foi feito), em dois menus. Ao sair deles, o trabalho vai
      // para o lugar do mês na lista, o primeiro do mês (o site mostra na ordem do mês: os mais recentes primeiro; ver byDay).
      // Um mês que ainda não chegou não aparece no ano de hoje. Trocar o mês grava o dia 1 (o dia não aparece em lugar nenhum).
      var dm = $('.row__date', row), dy = $('.row__year', row), now = today().slice(0, 7), cur = monthOf(it);
      function opt(sel, v, text) { var o = document.createElement('option'); o.value = v; o.textContent = text; sel.appendChild(o); }
      if (!cur) { opt(dm, '', '—'); opt(dy, '', '—'); }
      for (var yy = +now.slice(0, 4); yy >= 2000; yy--) opt(dy, String(yy), String(yy));
      function months() {
        var keep = dm.value || (cur ? cur.slice(5) : ''), last = dy.value === now.slice(0, 4) ? +now.slice(5) : 12;
        dm.textContent = ''; if (!dy.value) opt(dm, '', '—');
        for (var mm = 1; mm <= last; mm++) opt(dm, ('0' + mm).slice(-2), MESES[mm - 1]);
        dm.value = keep && +keep <= last ? keep : dy.value ? ('0' + last).slice(-2) : '';
      }
      dy.value = cur ? cur.slice(0, 4) : ''; months();
      function picked() {
        months();                                                          // o ano pode ter mudado: os meses dele
        var v = dy.value && dm.value ? dy.value + '-' + dm.value : '';
        if (!v || v === monthOf(it)) return;
        it.date = v + '-01'; it._dated = true; note = null; refresh();
        if (document.activeElement !== dm && document.activeElement !== dy) settle(it);
      }
      function left() { if (it._dated) afterPress(function () { if (it._dated && document.activeElement !== dm && document.activeElement !== dy) settle(it); }); }
      [dm, dy].forEach(function (s) { s.addEventListener('change', picked); s.addEventListener('blur', left); });
      // As tags: escreva e aperte Enter ou vírgula (colar "low poly, cartoon" põe as duas); Backspace no campo vazio tira a
      // última; o × de cada uma tira ela. As que já existem em algum trabalho aparecem como sugestão.
      var tagList = $('.tags__list', row), tagIn = $('.row__tags', row);
      function drawTags() {
        var l = tagsOf(it.tags), full = l.length >= MAX_TAGS;
        tagBit.textContent = l.join(' · '); tagBit.hidden = !l.length;
        tagList.textContent = '';
        l.forEach(function (t, k) {
          var li = document.createElement('li'), x = document.createElement('button');
          li.appendChild(document.createTextNode(t));
          x.type = 'button'; x.className = 'tags__x'; x.textContent = '×'; x.setAttribute('aria-label', 'Tirar a tag ' + t);
          x.addEventListener('click', function () { var m = tagsOf(it.tags); m.splice(k, 1); it.tags = m; note = null; drawTags(); refresh(); fillTags(); tagIn.focus(); });
          li.appendChild(x); tagList.appendChild(li);
        });
        tagIn.disabled = full;
        tagIn.placeholder = full ? MAX_TAGS + ' tags (o máximo)' : l.length ? 'Mais uma...' : 'Escreva e aperte Enter';
      }
      function addTags(raw) {
        var l = tagsOf(it.tags), known = allTags(), more = false;
        String(raw || '').split(/[,;]/).forEach(function (p) {
          var t = tagText(p), k = t.toLowerCase();
          if (!t || l.length >= MAX_TAGS || l.some(function (x) { return x.toLowerCase() === k; })) return;
          l.push(known.filter(function (x) { return x.toLowerCase() === k; })[0] || t); more = true;     // a mesma tag, escrita igual em todos os trabalhos
        });
        if (more) { it.tags = l; note = null; refresh(); fillTags(); }
        drawTags();
      }
      tagIn.addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.key === ',') && !e.isComposing) { e.preventDefault(); if (tagIn.value.trim()) { addTags(tagIn.value); tagIn.value = ''; } }
        else if (e.key === 'Backspace' && !tagIn.value && tagsOf(it.tags).length) { var m = tagsOf(it.tags); m.pop(); it.tags = m; note = null; drawTags(); refresh(); fillTags(); }
      });
      tagIn.addEventListener('input', function () { if (/[,;]/.test(tagIn.value)) { addTags(tagIn.value.replace(/[^,;]*$/, '')); tagIn.value = tagIn.value.replace(/^.*[,;]\s*/, ''); } });   // colou "a, b, c"
      tagIn.addEventListener('change', function () { if (tagIn.value.trim()) { addTags(tagIn.value); tagIn.value = ''; } });     // deixou o campo com uma escrita
      $('.tags', row).addEventListener('click', function (e) { if (e.target === e.currentTarget || e.target === tagList) tagIn.focus(); });
      drawTags();
      // fotos extras: miniaturas com um botão de tirar, e o botão de adicionar mais
      var moreEl = $('.row__more', row), addIn = $('.row__files', row);
      (it.more || []).forEach(function (m, k) {
        var w = document.createElement('div'), img = document.createElement('img'), x = document.createElement('button');
        w.className = 'row__x' + (m._new ? ' is-new' : '') + (m.pano ? ' is-pano' : '');
        img.alt = ''; img.loading = 'lazy'; img.src = m._url || RAW + (m.thumb || m.src);
        // a foto também "atende" ao toque, sem fazer nada: sem isso, o celular puxa para o × ao lado um toque que caiu na foto
        img.addEventListener('click', function () {});
        x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Tirar a foto extra ' + (k + 1));
        x.addEventListener('click', function () { dropExtra(it, k); });
        w.appendChild(img); w.appendChild(x); moreEl.appendChild(w);
      });
      var pics = 1 + (it.more || []).length, full = pics >= MAX_PICS, addLabel = $('.row__add', row);
      addLabel.classList.toggle('is-full', full); addIn.disabled = full;
      $('.row__add-text', row).textContent = full ? MAX_PICS + ' de ' + MAX_PICS + ' imagens (o máximo)' : '+ Fotos extras (' + pics + ' de ' + MAX_PICS + ')';
      addIn.addEventListener('change', function () { addExtras(it, addIn.files); addIn.value = ''; });
      drawLog(it, row);
      var redoIn = $('.row__redo-files', row);
      $('.row__redo', row).hidden = it.type !== 'image';
      redoIn.addEventListener('change', function () { replaceImages(it, redoIn.files); redoIn.value = ''; });
      // arrastar pelo ⠿ para mudar a ordem (no celular, ficam as setas)
      // (o cartão inteiro é arrastado, mas só quando o arrasto começa no ⠿: assim dá para selecionar texto nos campos)
      var grip = $('.row__grip', row);
      // o navegador decide se dá para arrastar no instante do clique: o cartão vira arrastável já com o cursor sobre o ⠿
      grip.addEventListener('pointerenter', function () { if (!busy) row.setAttribute('draggable', 'true'); });
      grip.addEventListener('pointerleave', function (e) { if (!(e.buttons & 1) && !row.classList.contains('is-dragging')) row.removeAttribute('draggable'); });
      row.addEventListener('dragstart', function (e) {
        if (!row.hasAttribute('draggable')) return;
        e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-row', String(i)); row.classList.add('is-dragging');
      });
      row.addEventListener('dragend', function () { row.classList.remove('is-dragging'); row.removeAttribute('draggable'); });
      row.addEventListener('dragover', function (e) { if (e.dataTransfer.types.indexOf('text/x-row') < 0) return; e.preventDefault(); row.classList.add('is-target'); });
      row.addEventListener('dragleave', function () { row.classList.remove('is-target'); });
      row.addEventListener('drop', function (e) {
        var from = parseInt(e.dataTransfer.getData('text/x-row'), 10);
        row.classList.remove('is-target');
        if (isNaN(from)) return;
        e.preventDefault(); e.stopPropagation();
        if (from === i || busy) return;
        var moved = items.splice(from, 1)[0]; items.splice(i, 0, moved); note = null; render();
      });
      var up = $('.row__up', row), down = $('.row__down', row);
      up.disabled = i === 0; down.disabled = i === items.length - 1;
      up.addEventListener('click', function () { move(i, -1); });
      down.addEventListener('click', function () { move(i, 1); });
      $('.row__del', row).addEventListener('click', function () { drop(i); });
      listEl.appendChild(row);
    });
    drawn = items.slice();
    fillTags();
    noneEl.hidden = items.length > 0;
    drawKinds();
    drawGames();
    refresh();
    entries().forEach(function (x) { if (x.e._new && !verdict[x.e.src]) checkOne(x); });     // as novas: o que a preparação conferiu
    paintChips(); drawCheck();
    back(s);
    if (!GROWS) [].forEach.call(listEl.querySelectorAll('textarea'), grow);
    if (wantBlk) {               // o bloco recém-criado no devlog: o foco no primeiro campo dele
      var nb = [].filter.call(listEl.querySelectorAll('.blk'), function (x) { return x.hrB === wantBlk; })[0], f = nb && ($('.blk__src', nb) || $('.blk__en', nb));
      wantBlk = null;
      if (f) f.focus();
    }
  }
  // ---------- A conferência das imagens publicadas ----------
  // Para cada imagem inteira do site (a capa e as fotos extras de cada trabalho), o painel lê o arquivo publicado no próprio
  // site: o começo dele (64 KB) diz o formato (com ou sem perda) e o tamanho; com o registro do original ("orig", ver "O
  // original"), o arquivo inteiro é aberto e a impressão dos pixels dele tem de ser a do original. Imagem conferida fica
  // lembrada neste navegador (o arquivo de um endereço não muda: trocar as imagens cria outro), então só as novas são
  // baixadas. As de antes do registro (sem "orig") ficam com o formato e o tamanho; a prova pixel a pixel delas vem do
  // "Comparar com os originais" do trabalho, com os arquivos do computador (e aí o registro passa a existir).
  // As miniaturas dos cartões não entram: são menores de propósito (o site troca pela imagem inteira quando precisa).
  // A lembrança deste navegador vale só por um dia: depois disso, cada imagem é baixada e conferida de novo (antes, uma
  // imagem conferida uma vez nunca mais era baixada aqui, e uma troca do arquivo no mesmo endereço passaria sem aviso).
  // Com o painel aberto, a conferência inteira roda de novo a cada 24 horas. E todo dia o GitHub confere sozinho, sem
  // depender do painel (ver tools/conferir-imagens.js).
  var SEEN_KEY = 'hr-admin-originals', CHECKED_KEY = 'hr-admin-originals-at', DAY = 864e5, seen = {}, stamped = 0;
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch (e) { seen = {}; }
  function fresh(src, key) { var v = seen[src]; return !!v && typeof v === 'object' && v.k === key && Date.now() - v.at < DAY; }
  var verdict = {}, checking = false, checkAgain = false, chips = [], checkBox = $('.checker'), checkState = $('.checker__state'), checkBtn = $('.checker__again');
  function site(path) { return new URL('../' + path, location.href).href; }
  function remember(src, key) {
    seen[src] = { k: key, at: Date.now() };
    var keep = {}; entries().forEach(function (x) { if (seen[x.e.src]) keep[x.e.src] = seen[x.e.src]; });
    seen = keep; try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {}
  }
  // o formato e o tamanho de uma imagem, pelo começo do arquivo
  function formatOf(u) {
    var t = String.fromCharCode(u[0], u[1], u[2], u[3]), at, n, c, d, w = 0, h = 0, lossy = false, lossless = false;
    if (t === 'RIFF' && String.fromCharCode(u[8], u[9], u[10], u[11]) === 'WEBP') {
      at = 12;
      while (at + 8 <= u.length) {
        c = String.fromCharCode(u[at], u[at + 1], u[at + 2], u[at + 3]); n = le32(u, at + 4); d = at + 8;
        if (c === 'VP8X' && d + 10 <= u.length) { w = 1 + (u[d + 4] | (u[d + 5] << 8) | (u[d + 6] << 16)); h = 1 + (u[d + 7] | (u[d + 8] << 8) | (u[d + 9] << 16)); }
        else if (c === 'VP8L' && d + 5 <= u.length) { lossless = true; if (!w) { var b = le32(u, d + 1); w = (b & 0x3fff) + 1; h = ((b >>> 14) & 0x3fff) + 1; } }
        else if (c === 'VP8 ' && d + 10 <= u.length) { lossy = true; if (!w) { w = (u[d + 6] | (u[d + 7] << 8)) & 0x3fff; h = (u[d + 8] | (u[d + 9] << 8)) & 0x3fff; } }
        else if (c === 'ANMF' && d + 24 <= u.length) { var f = String.fromCharCode(u[d + 16], u[d + 17], u[d + 18], u[d + 19]); if (f === 'VP8 ') lossy = true; else if (f === 'VP8L') lossless = true; }
        at = d + n + (n & 1);
      }
      return { fmt: lossy ? 'WebP com perda' : 'WebP sem perda', lossless: lossless && !lossy, w: w, h: h };
    }
    if (u[0] === 0x89 && t.slice(1) === 'PNG') return { fmt: 'PNG', lossless: true, w: be32(u, 16), h: be32(u, 20) };
    if (t.slice(0, 3) === 'GIF') return { fmt: 'GIF', lossless: true, w: u[6] | (u[7] << 8), h: u[8] | (u[9] << 8) };
    if (u[0] === 0xff && u[1] === 0xd8) {
      for (at = 2; at + 9 < u.length;) {
        if (u[at] !== 0xff) { at++; continue; }
        var m = u[at + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { fmt: 'JPEG', lossless: false, jpeg: true, w: (u[at + 7] << 8) | u[at + 8], h: (u[at + 5] << 8) | u[at + 6] };
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { at += m === 0xff ? 1 : 2; continue; }
        at += 2 + ((u[at + 2] << 8) | u[at + 3]);
      }
      return { fmt: 'JPEG', lossless: false, jpeg: true, w: 0, h: 0 };
    }
    return { fmt: 'formato desconhecido', lossless: false, w: 0, h: 0 };
  }
  function fileHead(path) {
    return fetch(site(path), { headers: { Range: 'bytes=0-65535' }, cache: 'no-store' }).then(function (res) {
      if (res.status === 404) { var e = new Error('ainda não está no site'); e.missing = true; throw e; }
      if (!res.ok) throw new Error('o site respondeu ' + res.status);
      return res.arrayBuffer();
    }).then(function (buf) { return formatOf(new Uint8Array(buf)); });
  }
  function fileWhole(e) {        // o arquivo inteiro: o publicado, ou o preparado no painel (ainda não publicado)
    if (e._new && e._files && e._files[0]) return Promise.resolve(e._files[0].blob);
    return fetch(site(e.src), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status === 404 ? 'ainda não está no site' : 'o site respondeu ' + r.status); return r.blob(); });
  }
  function dims(o) { return o.w + ' × ' + o.h; }
  // as imagens inteiras de cada trabalho (a capa e as fotos extras), na ordem
  function entries() {
    var out = [];
    items.forEach(function (it) {
      if (it.type !== 'youtube') {
        out.push({ it: it, e: it, label: 'Capa' });
        (it.more || []).forEach(function (m, k) { out.push({ it: it, e: m, label: 'Foto ' + (k + 2) }); });
      }
      var n = 0;
      (Array.isArray(it.blocks) ? it.blocks : []).forEach(function (b) { if (b && b.t === 'img') (b.pics || []).forEach(function (m) { if (m.src) out.push({ it: it, e: m, label: 'Devlog, foto ' + (++n) }); }); });
    });
    return out;
  }
  function checkOne(x) {
    var e = x.e, src = e.src, o = origOf(e.orig);
    if (x.it.type === 'video' && e === x.it) { verdict[src] = { s: 'ok', t: 'vídeo: vai para o site como foi enviado' }; return Promise.resolve(); }
    if (e._new) {
      verdict[src] = e._check === 'ok' ? { s: 'ok', t: 'original: os mesmos pixels do arquivo escolhido (conferido ao preparar)' }
        : e._check === 'reduced' ? { s: 'bad', t: 'reduzida: o original tem ' + (o ? dims(o) : '?') + ' e passa do limite de ' + FULL + ' px do painel' }
        : { s: 'bad', t: 'não ficou igual ao original ao preparar: envie de novo em PNG' };
      return Promise.resolve();
    }
    verdict[src] = { s: 'wait', t: 'conferindo…' }; paintChips();
    return fileHead(src).then(function (head) {
      if (!o) {
        if (!head.lossless && !head.jpeg) { verdict[src] = { s: 'bad', t: 'com perda (' + head.fmt + '): envie o original de novo em “Trocar as imagens”' }; return; }
        if (head.jpeg) { verdict[src] = { s: 'warn', t: 'JPEG, ' + dims(head) + ': pode ser o original ou uma cópia com perda. Compare com o arquivo para saber' }; return; }
        if (Math.max(head.w, head.h) >= 3200) { verdict[src] = { s: 'warn', t: head.fmt + ', ' + dims(head) + ': está no tamanho-limite antigo do painel, pode ter sido reduzida. Compare com o arquivo para saber' }; return; }
        verdict[src] = { s: 'lossless', t: head.fmt + ', ' + dims(head) + ': sem perda e no tamanho em que foi enviada (enviada antes do registro: a prova pixel a pixel vem do “Comparar com os originais”)' };
        return;
      }
      if (head.w !== o.w || head.h !== o.h) { verdict[src] = { s: 'bad', t: 'reduzida: o original tem ' + dims(o) + ' e o site, ' + dims(head) }; return; }
      var okFile = 'original: ' + head.fmt + ', ' + dims(head) + ', o mesmo arquivo conferido pixel a pixel no envio';
      if (o.file) {                 // os bytes do site têm de ser os do arquivo conferido no envio (não depende do navegador)
        if (fresh(src, 'f:' + o.file)) { verdict[src] = { s: 'ok', t: okFile }; return; }
        return fileWhole(e).then(bytes).then(digest).then(function (f) {
          if (f === o.file) { verdict[src] = { s: 'ok', t: okFile }; remember(src, 'f:' + o.file); }
          else verdict[src] = { s: 'bad', t: 'o arquivo do site não é mais o que foi conferido no envio. Envie o original de novo em “Trocar as imagens”' };
        });
      }
      if (fresh(src, o.px)) { verdict[src] = { s: 'ok', t: 'original: ' + head.fmt + ', ' + dims(head) + ', os mesmos pixels do arquivo enviado' }; return; }
      return fileWhole(e).then(function (blob) { return Promise.all([printOf(blob), bytes(blob).then(digest)]); }).then(function (r) {
        if (r[0].px === o.px) {
          verdict[src] = { s: 'ok', t: 'original: ' + head.fmt + ', ' + dims(head) + ', os mesmos pixels do arquivo enviado' }; remember(src, o.px);
          e.orig = { w: o.w, h: o.h, px: o.px, file: r[1] }; stamped++;       // ganha a impressão do arquivo (vai no próximo Publicar)
        }
        else verdict[src] = { s: 'bad', t: 'diferente do original: os pixels do site não são os do arquivo enviado. Envie de novo em “Trocar as imagens”' };
      });
    }).catch(function (err) {
      verdict[src] = err.missing ? { s: 'wait', t: 'ainda não está no site (o site leva 1 a 2 minutos depois de publicar): confira de novo daqui a pouco' } : { s: 'error', t: 'não deu para conferir agora (' + err.message + ')' };
    });
  }
  function checkAll(force) {
    if (checking) { checkAgain = true; return; }
    if (force) { entries().forEach(function (x) { delete seen[x.e.src]; }); try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {} }
    checking = true; stamped = 0;
    var list = entries(), done = 0;
    drawCheck(0, list.length);
    list.reduce(function (c, x) {
      return c.then(function () {
        if (items.indexOf(x.it) < 0) return;          // o trabalho saiu da lista enquanto isso
        return checkOne(x).then(function () { done++; paintChips(); drawCheck(done, list.length); });
      });
    }, Promise.resolve()).then(finish, finish);
    function finish() {
      checking = false;
      try { localStorage.setItem(CHECKED_KEY, String(Date.now())); } catch (e) {}
      if (stamped) refresh();          // o registro mais firme vai para o site no próximo Publicar
      paintChips(); drawCheck();
      if (checkAgain) { checkAgain = false; checkAll(); }
    }
  }
  // o resumo em cima da lista
  function drawCheck(done, total) {
    if (!checkBox) return;
    var list = entries(), n = { ok: 0, lossless: 0, warn: 0, bad: 0, wait: 0, error: 0 };
    checkBox.hidden = !list.length;
    if (checking && total) { checkState.className = 'checker__state'; checkState.textContent = 'Conferindo as imagens do site: ' + done + ' de ' + total + '...'; checkBtn.disabled = true; return; }
    checkBtn.disabled = false;
    list.forEach(function (x) { var v = verdict[x.e.src]; n[v ? v.s : 'wait']++; });
    var all = list.length, parts = [];
    if (n.bad) parts.push('Atenção: ' + n.bad + (n.bad > 1 ? ' imagens não estão originais' : ' imagem não está original') + '. O aviso está no trabalho.');
    if (n.warn) parts.push(n.warn + (n.warn > 1 ? ' imagens precisam' : ' imagem precisa') + ' ser comparadas com o arquivo para ter certeza.');
    if (n.ok === all) parts.push((all > 1 ? 'Todas as ' + all + ' imagens do site são as originais' : 'A imagem do site é a original') + ': sem perda, no tamanho em que foram enviadas e com os mesmos pixels dos arquivos.');
    else if (!n.bad && !n.warn && n.ok + n.lossless === all) parts.push((all > 1 ? 'As ' + all + ' imagens do site estão' : 'A imagem do site está') + ' sem perda e no tamanho em que foram enviadas. ' + (n.ok ? n.ok + ' com a prova pixel a pixel; ' : '') + n.lossless + (n.lossless > 1 ? ' foram enviadas' : ' foi enviada') + ' antes do registro: para a prova pixel a pixel delas, use “Comparar com os originais” no trabalho.');
    if (n.wait) parts.push(n.wait + (n.wait > 1 ? ' ainda não puderam' : ' ainda não pôde') + ' ser conferidas (veja no trabalho).');
    if (n.error) parts.push(n.error + ' não deram para conferir agora: tente “Conferir de novo”.');
    if (stamped) parts.push((stamped > 1 ? stamped + ' imagens ganharam' : '1 imagem ganhou') + ' também a impressão do arquivo no registro do original (a conferência mais firme, que não depende do navegador): ela vai para o site no próximo Publicar.');
    var at = 0; try { at = +localStorage.getItem(CHECKED_KEY) || 0; } catch (e) {}
    if (at) parts.push('Conferido em ' + new Date(at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + '.');
    checkState.className = 'checker__state' + (n.bad ? ' is-bad' : n.ok === all ? ' is-ok' : '');
    checkState.textContent = parts.join(' ');
  }
  // o selo de cada trabalho e a lista de cada imagem dele (no trabalho aberto)
  function paintChips() {
    chips.forEach(function (c) {
      var mineList = entries().filter(function (x) { return x.it === c.it; }), st = mineList.map(function (x) { return verdict[x.e.src]; });
      var bad = st.filter(function (v) { return v && v.s === 'bad'; }).length, warn = st.filter(function (v) { return v && v.s === 'warn'; }).length;
      var wait = st.filter(function (v) { return !v || v.s === 'wait' || v.s === 'error'; }).length, ok = st.filter(function (v) { return v && v.s === 'ok'; }).length;
      c.chip.className = 'chk ' + (bad ? 'chk--bad' : warn ? 'chk--warn' : wait ? 'chk--wait' : 'chk--ok');
      c.chip.textContent = !mineList.length ? '' : bad ? '⚠ ' + (bad > 1 ? bad + ' imagens não originais' : '1 imagem não original') : warn ? 'Comparar com o original' : wait ? (checking ? 'Conferindo as imagens…' : 'Imagens não conferidas') : ok === st.length ? (st.length > 1 ? 'Imagens originais ✓' : 'Imagem original ✓') : 'Sem perda ✓';
      c.chip.hidden = !mineList.length;
      c.list.textContent = '';
      mineList.forEach(function (x) {
        var v = verdict[x.e.src], li = document.createElement('li');
        li.className = 'chk-' + (v ? v.s : 'wait'); li.textContent = x.label + ': ' + (v ? v.t : 'ainda não conferida');
        c.list.appendChild(li);
      });
    });
  }
  if (checkBtn) checkBtn.addEventListener('click', function () { checkAll(true); });
  // com o painel aberto, a conferência inteira roda de novo a cada 24 horas
  setInterval(function () {
    var at = 0; try { at = +localStorage.getItem(CHECKED_KEY) || 0; } catch (e) {}
    if (token && !busy && !checking && entries().length && Date.now() - at >= DAY) checkAll();
  }, 3600e3);
  // Comparar com os originais: os arquivos do computador contra as imagens do trabalho, pixel por pixel. Achando o mesmo
  // arquivo, a imagem ganha o registro do original (vai para o site no próximo Publicar), e daí em diante a conferência é
  // automática.
  function compare(it, fileList, out) {
    var files = [].slice.call(fileList).filter(function (f) { return /^image\//.test(f.type); }), list = entries().filter(function (x) { return x.it === it; }), lines = [], pub = [], picked = [], changed = 0;
    if (!files.length || !list.length) return;
    it._cmp = null; out.className = 'row__compare-msg'; out.textContent = 'Comparando ' + files.length + (files.length > 1 ? ' arquivos' : ' arquivo') + ' com as ' + list.length + ' imagens do trabalho...';
    var chain = list.reduce(function (c, x) { return c.then(function () { return fileWhole(x.e).then(function (blob) { return Promise.all([printOf(blob), bytes(blob).then(digest)]); }).then(function (r) { r[0].file = r[1]; pub.push({ x: x, p: r[0] }); }, function (err) { pub.push({ x: x, err: err }); }); }); }, Promise.resolve());
    chain = chain.then(function () { return files.reduce(function (c, f) { return c.then(function () { return printOf(f).then(function (p) { picked.push({ f: f, p: p }); }, function () {}); }); }, Promise.resolve()); });
    chain.then(function () {
      // 1. as idênticas, pixel por pixel (cada arquivo escolhido vale para uma imagem só)
      var used = [], res = pub.map(function (a) {
        if (a.err) return { a: a, text: a.x.label + ': não deu para abrir a do site (' + a.err.message + ')' };
        var same = picked.filter(function (b) { return used.indexOf(b) < 0 && b.p.px === a.p.px; })[0];
        if (!same) return { a: a };
        used.push(same);
        verdict[a.x.e.src] = { s: 'ok', t: 'original: idêntica ao arquivo “' + same.f.name + '”, pixel por pixel' };
        if (!origOf(a.x.e.orig) || a.x.e.orig.px !== a.p.px || a.x.e.orig.file !== a.p.file) { a.x.e.orig = { w: a.p.w, h: a.p.h, px: a.p.px, file: a.p.file }; changed++; }
        remember(a.x.e.src, a.p.px);
        return { a: a, text: a.x.label + ': idêntica a “' + same.f.name + '”, pixel por pixel ✓' };
      });
      // 2. as outras: entre os arquivos que sobraram, um que seja a mesma imagem com alguma mudança (do mesmo tamanho), ou a
      //    mesma imagem maior (então a do site foi reduzida). Arquivo de outra imagem, mesmo do mesmo tamanho, não conta.
      function near(A, B) {         // quanto B difere de A: os pixels que mudaram, a maior mudança e a média
        var diff = 0, top = 0, big = 0, sum = 0, n = A.length / 4;
        for (var i = 0; i < A.length; i += 4) {
          var d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]), Math.abs(A[i + 3] - B[i + 3]));
          if (d) { diff++; sum += d; if (d > top) top = d; if (d > 32) big++; }
        }
        return { pct: 100 * diff / n, top: top, mean: sum / n, big: 100 * big / n };
      }
      function pct(v) { return v < 0.1 ? 'menos de 0,1' : v.toFixed(1).replace('.', ','); }
      function same(st) { return st.mean < 6 && st.big < 10; }        // a mesma imagem, com poucas mudanças
      var fuzzy = res.reduce(function (c, r) {
        return c.then(function () {
          if (r.text) return;
          var a = r.a, x = a.x, best = null;
          picked.forEach(function (b) {
            if (used.indexOf(b) >= 0 || b.p.w !== a.p.w || b.p.h !== a.p.h) return;
            var st = near(a.p.data, b.p.data); if (same(st) && (!best || st.mean < best.st.mean)) best = { b: b, st: st };
          });
          if (best) {
            used.push(best.b);
            var o = origOf(x.e.orig), okRec = o && o.px === a.p.px, st = best.st;
            r.text = x.label + ': “' + best.b.f.name + '” é a mesma imagem com mudanças: ' + pct(st.pct) + '% dos pixels diferentes, até ' + st.top + (st.top > 1 ? ' tons' : ' tom') + (okRec ? ' (a do site confere com o original registrado: o arquivo escolhido é que mudou)' : '');
            if (!okRec) verdict[x.e.src] = { s: st.top <= 1 ? 'warn' : 'bad', t: 'diferente de “' + best.b.f.name + '”: ' + pct(st.pct) + '% dos pixels mudaram, até ' + st.top + (st.top > 1 ? ' tons' : ' tom') };
            return;
          }
          // um arquivo maior, na mesma proporção: reduzido ao tamanho da do site, é a mesma imagem?
          var bigger = picked.filter(function (b) { return used.indexOf(b) < 0 && b.p.w > a.p.w && Math.abs(b.p.w / b.p.h - a.p.w / a.p.h) < 0.01; });
          return bigger.reduce(function (c2, b) {
            return c2.then(function () {
              if (r.text) return;
              return createImageBitmap(b.f, { imageOrientation: 'from-image', resizeWidth: a.p.w, resizeHeight: a.p.h, resizeQuality: 'high' }).then(function (bm) {
                var q = pixelsOf(bm); if (bm.close) bm.close();
                if (!same(near(a.p.data, q.data))) return;
                used.push(b);
                r.text = x.label + ': o arquivo “' + b.f.name + '” é esta imagem, maior (' + dims(b.p) + ') que a do site (' + dims(a.p) + '): ela foi reduzida';
                verdict[x.e.src] = { s: 'bad', t: 'reduzida: o original “' + b.f.name + '” tem ' + dims(b.p) + ' e o site, ' + dims(a.p) };
              }, function () {});
            });
          }, Promise.resolve()).then(function () { if (!r.text) r.text = x.label + ' (' + dims(a.p) + '): nenhum dos arquivos escolhidos é esta imagem'; });
        });
      }, Promise.resolve());
      return fuzzy.then(function () { res.forEach(function (r) { lines.push(r.text); }); });
    }).then(function () {
      var good = lines.length > 0 && lines.every(function (l) { return / ✓$/.test(l); });
      it._cmp = { ok: good, text: lines.join('\n') + (changed ? '\nO registro do original vai para o site no próximo Publicar: daí em diante, a conferência dessas imagens é automática.' : '') };
      if (changed) note = null;
      render();
    });
  }
  function move(i, d) { if (busy) return; var it = items.splice(i, 1)[0]; items.splice(i + d, 0, it); note = null; render(); }
  function drop(i) {
    if (busy) return;
    var it = items[i];
    if (!it._new && !window.confirm('Apagar este trabalho do portfólio? Ele sai do site quando você publicar.')) return;
    items.splice(i, 1);
    revoke(it);
    if (!it._new) [it.src, it.thumb, it.poster, it.wall].forEach(gone);
    (it.more || []).forEach(function (m) { if (!m._new) [m.src, m.thumb].forEach(gone); });
    (Array.isArray(it.blocks) ? it.blocks : []).forEach(goneBlock);
    if (!it._new) { var w = 'w/' + HRShare.idOf(it); removed.push(w + '.html', w + '.jpg'); }
    note = null; render();
  }
  // Trocar as imagens de um trabalho: as escolhidas entram no lugar, na ordem (a primeira vira a capa; as outras, as fotos
  // extras). Ficam o título, a descrição, a categoria, a data e o id, então o link e a prévia do link continuam os mesmos.
  // As imagens antigas saem do site no Publicar.
  function replaceImages(it, fileList) {
    var files = [].slice.call(fileList).slice(0, MAX_PICS), made = [], id = HRShare.idOf(it);
    if (!files.length) return;
    if (busy) { filesMsg.className = 'msg msg--files'; filesMsg.textContent = WAIT; return; }
    if (files.some(function (f) { return !/^image\//.test(f.type) || /^image\/svg/.test(f.type); })) { filesMsg.className = 'msg msg--files'; filesMsg.textContent = 'Para trocar, escolha só imagens (PNG, JPEG, WebP ou GIF).'; return; }
    if (!window.confirm('Trocar as imagens deste trabalho pelas ' + files.length + ' escolhidas? A primeira vira a capa. O título, a descrição, a categoria, a data e o link continuam.')) return;
    batch(files, function () { return ''; }, function (x) { made.push(x); }, function (file, i) { return prepare(file, i ? {} : { cover: true, id: id }); }).then(function () {
      if (made.length !== files.length || items.indexOf(it) < 0) { made.forEach(revoke); return; }     // alguma não deu (o recado está na tela)
      var cover = made[0];
      if (!it._new && !it._redo) { [it.src, it.thumb, it.poster, it.wall].forEach(gone); (it.more || []).forEach(function (m) { if (!m._new) [m.src, m.thumb].forEach(gone); }); }
      revoke(it);
      it.type = cover.type; it.src = cover.src; it.thumb = cover.thumb; it.poster = cover.poster; it.wall = cover.wall; it.id = id; it.pano = !!cover.pano;
      it.orig = cover.orig; it._check = cover._check;
      it._files = cover._files; it._url = cover._url;
      it.more = made.slice(1).map(function (x) { return { src: x.src, thumb: x.thumb, orig: x.orig, pano: !!x.pano, _check: x._check, _files: x._files, _url: x._url, _new: true }; });
      if (!it._new) it._redo = true;
      note = null; render();
    });
  }

  // ---------- Categorias ----------
  // uma chave nova a partir do nome (sem acento, minúsculas e hífens), diferente das que já existem
  function catSlug(name) {
    var base = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'categoria';
    var id = base, n = 2;
    while (ids(cats).indexOf(id) >= 0) id = base + '-' + n++;
    return id;
  }
  function uses(c) { return items.filter(function (it) { return it.kind === c.id; }).length; }
  function catsLine() { return cats.length ? cats.length + (cats.length > 1 ? ' categorias: ' : ' categoria: ') + cats.map(function (c) { return c.en || c.pt; }).filter(Boolean).join(', ') : 'nenhuma'; }
  function kindsChanged() { note = null; kindsSum.textContent = catsLine(); refresh(); }
  // o nome novo aparece na hora nos seletores dos trabalhos (sem redesenhar a lista, para não tirar o foco do campo)
  function syncOptions(c) { [].forEach.call(listEl.querySelectorAll('.row__kind option'), function (o) { if (o.value === c.id) o.textContent = c.en || c.pt || '…'; }); }
  function drawKinds(focus) {
    // quem está digitando no nome de uma categoria continua no mesmo campo, com o cursor no mesmo ponto
    var a = document.activeElement, keep = null;
    if (!focus && a && kindsList.contains(a)) {
      keep = { i: [].indexOf.call(kindsList.children, a.closest('.kind')), sel: '.' + a.className.split(' ')[0] };
      try { if (typeof a.selectionStart === 'number') { keep.from = a.selectionStart; keep.to = a.selectionEnd; } } catch (e) {}
    }
    kindsList.textContent = '';
    cats.forEach(function (c, i) {
      var li = document.createElement('li'), enIn = document.createElement('input'), n = document.createElement('span');
      var up = document.createElement('button'), down = document.createElement('button'), del = document.createElement('button'), k = uses(c);
      li.className = 'kind';
      // só o nome em inglês: o site é só em inglês (o de português continua no arquivo, sem aparecer)
      enIn.type = 'text'; enIn.className = 'kind__en'; enIn.value = c.en || c.pt || ''; enIn.maxLength = MAX_CAT; enIn.autocomplete = 'off';
      enIn.setAttribute('aria-label', 'Nome da categoria ' + (i + 1) + ', em inglês'); enIn.placeholder = 'Nome em inglês';
      n.className = 'kind__n'; n.textContent = k ? k + (k > 1 ? ' trabalhos' : ' trabalho') : 'sem trabalhos';
      [[up, 'kind__up', '↑', 'Subir a categoria'], [down, 'kind__down', '↓', 'Descer a categoria'], [del, 'kind__del', 'Apagar', 'Apagar a categoria']].forEach(function (b) {
        b[0].type = 'button'; b[0].className = b[1]; b[0].textContent = b[2]; b[0].setAttribute('aria-label', b[3] + ' ' + (c.en || c.pt));
      });
      up.disabled = busy || i === 0; down.disabled = busy || i === cats.length - 1; del.disabled = busy;
      enIn.addEventListener('input', function () { c.en = enIn.value; syncOptions(c); kindsChanged(); });
      up.addEventListener('click', function () { moveKind(i, -1); });
      down.addEventListener('click', function () { moveKind(i, 1); });
      del.addEventListener('click', function () { dropKind(i); });
      [enIn, n, up, down, del].forEach(function (el) { li.appendChild(el); });
      kindsList.appendChild(li);
    });
    kindsSum.textContent = catsLine();
    kindsForm.querySelector('button').disabled = cats.length >= MAX_CATS;
    var f = focus || keep, row = f && kindsList.children[Math.max(0, Math.min(f.i, cats.length - 1))], el = row && row.querySelector(f.sel);
    if (row && (!el || el.disabled)) el = row.querySelector('.kind__del');
    if (el) { el.focus({ preventScroll: true }); if (keep && keep.from !== undefined && el.setSelectionRange) { try { el.setSelectionRange(keep.from, keep.to); } catch (e) {} } }
    else if (f) kindsEn.focus();
  }
  function moveKind(i, d) { if (busy) return; var c = cats.splice(i, 1)[0]; cats.splice(i + d, 0, c); note = null; render(); drawKinds({ i: i + d, sel: d < 0 ? '.kind__up' : '.kind__down' }); }
  function dropKind(i) {
    if (busy) return;
    var c = cats[i], k = uses(c), name = c.en || c.pt;
    if (!window.confirm(k ? 'A categoria "' + name + '" tem ' + k + (k > 1 ? ' trabalhos. Eles ficam sem categoria. Apagar mesmo?' : ' trabalho. Ele fica sem categoria. Apagar mesmo?') : 'Apagar a categoria "' + name + '"?')) return;
    cats.splice(i, 1);
    items.forEach(function (it) { if (it.kind === c.id) it.kind = ''; });
    note = null; render(); drawKinds({ i: i, sel: '.kind__del' });
  }
  kindsForm.addEventListener('submit', function (e) {
    e.preventDefault();
    kindsMsg.className = 'msg msg--kinds';
    if (busy) { kindsMsg.textContent = WAIT; return; }
    var en = text(kindsEn.value, MAX_CAT), name = en.toLowerCase();
    if (!name) { kindsMsg.textContent = 'Escreva o nome da categoria.'; kindsEn.focus(); return; }
    if (cats.length >= MAX_CATS) { kindsMsg.textContent = 'O limite é de ' + MAX_CATS + ' categorias. Apague uma para criar outra.'; return; }
    if (cats.some(function (c) { return String(c.pt || '').toLowerCase() === name || String(c.en || '').toLowerCase() === name; })) { kindsMsg.textContent = 'Já existe uma categoria com esse nome.'; return; }
    cats.push({ id: catSlug(en), pt: en, en: en });          // o nome em português, igual (o site é só em inglês)
    kindsEn.value = '';
    kindsMsg.className = 'msg msg--kinds is-ok'; kindsMsg.textContent = 'Categoria criada. Escolha ela nos trabalhos abaixo e clique em Publicar.';
    note = null; render(); kindsEn.focus();
  });

  // ---------- Os jogos ----------
  // A seção "Jogos em que contribuí" do site (js/games.js): um cartão por jogo. Daqui vem a lista, tools/jogos.json: o link
  // de cada jogo (o número dele no Roblox, "lugar"), o selo do cartão ("cargo": contribuidor ou dono), um nome opcional (sem ele,
  // vale o do Roblox, sem as etiquetas e os emojis) e o pico histórico de jogadores ao mesmo tempo, quando ele souber (o
  // Roblox não informa o pico de um jogo; sem ele, o cartão fica sem esse quadrinho). Os números (visitas, favoritos, jogando,
  // a capa) a atualização diária busca no Roblox (tools/atualizar-grupos.py) e guarda em "jogos", no tools/grupos.json: o
  // painel só lê, para mostrar. O Roblox não deixa o navegador ler os números dele, então um jogo novo aparece no site quando a
  // atualização busca os números: no Publicar, o painel pede essa atualização na hora, se a chave tiver a permissão Actions
  // (askNumbers); senão, ela vem sozinha às 18h17. Tirar ou editar um jogo vale assim que o site atualiza. A ordem no site é
  // a de quem tem mais gente jogando (js/games.js), então aqui não há setas: a lista fica na ordem em que os jogos entraram.
  // A conferência do pico, todo mês (o dono pediu): cada jogo guarda o dia em que o pico foi conferido ("conferido"). A partir
  // do dia 1º, o jogo que não foi conferido no mês aparece marcado, com os links dos sites de estatística (RoMonitor,
  // Rolimons, a página do jogo e o Creator Hub), e um aviso no alto do painel leva até eles. Escrever o pico novo, ou clicar
  // em "Continua igual", marca o jogo como conferido hoje; vai para o site no Publicar.
  var GAMES = 'tools/jogos.json', MAX_GAMES = 24, MAX_GNAME = 60, MAX_PEAK = 1e9;
  var CARGOS = [['contribuidor', 'Contribuidor'], ['dono', 'Dono']];   // o selo do cartão (no site, em inglês: Contributor e Owner)
  var GAMES_NOTE = "Os jogos da seção 'Jogos em que contribuí' do site (index.html, #games; os cartões são montados por js/games.js). Quem grava é o painel (admin/, 'Jogos em que contribuí'). Cada jogo: 'lugar' (o número do link do jogo no Roblox: roblox.com/games/<lugar>/...), 'cargo' ('contribuidor' ou 'dono': o selo no cartão), 'nome' (opcional: o nome no site; sem ele, vale o do Roblox sem as etiquetas e os emojis) e 'pico' (opcional: o pico histórico, o maior número de jogadores ao mesmo tempo que o jogo já teve, quando ele souber; o Roblox não informa, e sem ele o cartão fica sem o pico; se a atualização diária um dia vir mais gente que isso, vale o dela) e 'conferido' (o dia em que ele conferiu o pico pela última vez: todo dia 1º, o painel pede para conferir de novo). No site, os jogos vão na ordem de quem tem mais gente jogando. Os números saem do Roblox todo dia (tools/atualizar-grupos.py) e ficam em 'jogos', no tools/grupos.json. Ver o README, 'Jogos em que contribuí'.";
  var games = [], gamesNote = GAMES_NOTE, remoteGames = '', gameStats = {}, gamesBefore = [];
  var gamesEl = $('.games'), gamesList = $('.games__list'), gamesSum = $('.games__sum'), gamesForm = $('.games__add'), gamesLink = $('.games__link'), gamesCargo = $('.games__cargo'), gamesMsg = $('.msg--games');
  var gamesDue = $('.games__due'), dueTop = $('.due-top'), dueTopText = $('.due-top__text'), dueTopGo = $('.due-top__go');
  function monthStart() { return today().slice(0, 8) + '01'; }
  function dueOf(g) { return !g.conferido || g.conferido < monthStart(); }      // o pico ainda não foi conferido neste mês
  function capaOf(id) { return 'img/grupo-jogo-' + id + '.webp'; }
  function cleanGames(list) {        // só o que vale: lugar positivo e sem repetir, os textos aparados, no máximo MAX_GAMES
    var seen = {}, out = [];
    (Array.isArray(list) ? list : []).forEach(function (g) {
      var lugar = parseInt(g && g.lugar, 10);
      if (!(lugar > 0) || seen[lugar] || out.length >= MAX_GAMES) return;
      seen[lugar] = 1;
      var o = { lugar: lugar, cargo: g.cargo === 'dono' ? 'dono' : 'contribuidor' }, nome = text(g.nome, MAX_GNAME), pico = parseInt(g.pico, 10);
      if (nome) o.nome = nome;
      if (pico > 0) o.pico = Math.min(pico, MAX_PEAK);
      if (/^\d{4}-\d{2}-\d{2}$/.test(g.conferido || '')) o.conferido = g.conferido;
      out.push(o);
    });
    return out;
  }
  function gamesText(note, list) { return JSON.stringify({ _leia: note, jogos: cleanGames(list) }, null, 2) + '\n'; }
  function gamesJson() { return gamesText(gamesNote, games); }
  function fetchGames(ref) {         // a lista numa versão do site (a branch ou um commit); sem o arquivo, vazia
    return gh('GET', '/contents/' + GAMES + '?ref=' + ref).then(function (file) {
      var data = null; try { data = JSON.parse(b64text(file.content)); } catch (e) {}
      return { note: data && typeof data._leia === 'string' ? data._leia : GAMES_NOTE, list: cleanGames(data && data.jogos) };
    }, function (err) { if (err.status === 404) return { note: GAMES_NOTE, list: [] }; throw err; });
  }
  function fetchStats() {            // os números de cada jogo, só para mostrar aqui (sem eles, a lista funciona igual)
    return gh('GET', '/contents/tools/grupos.json?ref=' + BRANCH).then(function (file) {
      var data = null; try { data = JSON.parse(b64text(file.content)); } catch (e) {}
      return data && data.jogos && typeof data.jogos === 'object' ? data.jogos : {};
    }, function () { return {}; });
  }
  // pede a atualização dos números agora (o mesmo botão "Run workflow" da aba Actions do GitHub); precisa da permissão Actions
  function askNumbers(n, more) {
    var tail = more ? ' O que você mudou durante o envio ainda falta publicar.' : '';
    gh('POST', '/actions/workflows/atualizar-grupos.yml/dispatches', { ref: BRANCH }).then(function () {
      note = { kind: 'is-ok', text: 'Publicado. ' + (n > 1 ? 'Os números dos jogos novos já estão sendo buscados no Roblox: em uns 3 minutos eles aparecem' : 'Os números do jogo novo já estão sendo buscados no Roblox: em uns 3 minutos ele aparece') + ' no site.' + tail };
      refresh();
    }, function () {
      note = { kind: 'is-ok', text: 'Publicado. ' + (n > 1 ? 'Os jogos novos aparecem' : 'O jogo novo aparece') + ' no site quando a atualização de todo dia (às 18h17) buscar os números no Roblox. Para aparecer na hora do Publicar, crie a chave do painel com a permissão Actions em "Read and write" também (ver "Como criar a chave", na entrada do painel).' + tail };
      refresh();
    });
  }
  function gel(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function gameName(g) { var s = gameStats[g.lugar] || {}; return text(g.nome, MAX_GNAME) || s.nome || 'Jogo ' + g.lugar; }
  function gamesLine() { return games.length ? games.length + (games.length > 1 ? ' jogos: ' : ' jogo: ') + games.map(gameName).join(', ') : 'nenhum ainda'; }
  function gamesChanged() { note = null; gamesSum.textContent = gamesLine(); refresh(); }
  function gnum(n) {                 // 1606350044 -> 1,6 bi; 846749 -> 846 mil (como no site)
    function d(v) { return v.toFixed(1).replace(/\.0$/, '').replace('.', ','); }
    return n >= 1e9 ? d(Math.floor(n / 1e8) / 10) + ' bi' : n >= 1e6 ? d(Math.floor(n / 1e5) / 10) + ' mi' : n >= 1e3 ? Math.floor(n / 1e3) + ' mil' : String(n || 0);
  }
  function gday(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? +m[3] + ' ' + ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+m[2] - 1] + ' ' + m[1] : ''; }
  function drawGames(focus) {
    // quem está digitando num campo de um jogo continua no mesmo campo, com o cursor no mesmo ponto
    var a = document.activeElement, keep = null;
    if (!focus && a && gamesList.contains(a)) {
      keep = { i: [].indexOf.call(gamesList.children, a.closest('.gm')), sel: '.' + a.className.split(' ')[0] };
      try { if (typeof a.selectionStart === 'number') { keep.from = a.selectionStart; keep.to = a.selectionEnd; } } catch (e) {}
    }
    gamesList.textContent = '';
    games.forEach(function (g, i) {
      var s = gameStats[g.lugar] || null, due = dueOf(g), li = gel('li', 'gm' + (due ? ' is-due' : '')), pic = gel('div', 'gm__pic'), main = gel('div', 'gm__main'), grid = gel('div', 'gm__grid'), tools = gel('div', 'gm__tools');
      if (s && s.capa) { var im = gel('img'); im.src = '../' + s.capa; im.alt = ''; im.width = 128; im.height = 72; im.loading = 'lazy'; pic.appendChild(im); }
      var nm = gel('a', 'gm__name', gameName(g)); nm.href = 'https://www.roblox.com/games/' + g.lugar; nm.target = '_blank'; nm.rel = 'noopener noreferrer';
      var meta = gel('p', 'gm__meta');
      if (s && s.erro) { meta.className = 'gm__meta is-bad'; meta.textContent = s.erro.charAt(0).toUpperCase() + s.erro.slice(1) + '. Confira o link: apague este jogo e adicione de novo.'; }
      else if (s && s.visitas > 0) meta.textContent = [s.criador && s.criador.nome ? 'por ' + s.criador.nome : '', gnum(s.visitas) + ' visitas', gnum(s.favoritos || 0) + ' favoritos', (s.jogando || 0).toLocaleString('pt-BR') + ' jogando', s.atualizado ? 'números de ' + gday(s.atualizado) : ''].filter(Boolean).join(' · ');
      else meta.textContent = 'Ainda sem os números do Roblox: ele aparece no site quando a atualização buscar os números (no Publicar, se a chave tiver a permissão Actions; senão, às 18h17).';
      function field(label, cls, value, max, ph, hint, set, numeric) {
        var l = gel('label', null, label + ' '), inp = gel('input');
        if (hint) l.appendChild(gel('span', null, hint));
        inp.type = 'text'; inp.className = cls; inp.value = value || ''; inp.maxLength = max; inp.autocomplete = 'off'; if (ph) inp.placeholder = ph;
        if (numeric) inp.inputMode = 'numeric';
        inp.addEventListener('input', function () { set(inp.value); gamesChanged(); });
        l.appendChild(inp); grid.appendChild(l);
      }
      var cl = gel('label', null, 'Selo no cartão '), cs = gel('select', 'gm__cargo');      // contribuidor ou dono
      CARGOS.forEach(function (c) { var o = gel('option', null, c[1]); o.value = c[0]; cs.appendChild(o); });
      cs.value = g.cargo === 'dono' ? 'dono' : 'contribuidor';
      cs.addEventListener('change', function () { g.cargo = cs.value; gamesChanged(); });
      cl.appendChild(cs); grid.appendChild(cl);
      field('Nome no site', 'gm__nm', g.nome, MAX_GNAME, s && s.nome || '', '(opcional)', function (v) { g.nome = v; nm.textContent = gameName(g); gamesSum.textContent = gamesLine(); });
      field('Pico histórico de jogadores', 'gm__pk', g.pico ? String(g.pico) : '', 11, 'Ex.: 38700', '(opcional)', function (v) {
        var n = parseInt(String(v).replace(/\D/g, ''), 10); g.pico = n > 0 ? Math.min(n, MAX_PEAK) : 0;
        g.conferido = today(); dueChanged();          // escrever o pico conta como conferido hoje (a linha muda na hora,
        li.classList.remove('is-due'); when.textContent = 'Pico conferido em ' + gday(g.conferido) + '.';   // sem redesenhar: o cursor fica no campo)
        if (ok && ok.parentNode) ok.parentNode.removeChild(ok);
      }, true);
      // os sites onde ver o pico e, no mês em que ainda não foi conferido, o "Continua igual"
      var chk = gel('div', 'gm__check'), lk = gel('p', 'gm__links', 'Ver o pico: ');
      [['RoMonitor', 'https://romonitorstats.com/experience/' + g.lugar + '/'], ['Rolimons', 'https://www.rolimons.com/game/' + g.lugar], ['Roblox', 'https://www.roblox.com/games/' + g.lugar]]
        .concat(s && s.universo ? [['Creator Hub', 'https://create.roblox.com/dashboard/creations/experiences/' + s.universo + '/overview']] : [])
        .forEach(function (x, n) { var a = gel('a', null, x[0]); a.href = x[1]; a.target = '_blank'; a.rel = 'noopener noreferrer'; if (n) lk.appendChild(document.createTextNode(' · ')); lk.appendChild(a); });
      chk.appendChild(lk);
      var when = gel('p', 'gm__when', due ? (g.conferido ? 'Pico conferido pela última vez em ' + gday(g.conferido) + ': confira de novo este mês.' : 'Pico ainda não conferido.') : 'Pico conferido em ' + gday(g.conferido) + '.');
      chk.appendChild(when);
      var ok = null;
      if (due) {
        ok = gel('button', 'gm__ok', 'Continua igual'); ok.type = 'button'; ok.disabled = busy;
        ok.setAttribute('aria-label', 'O pico de ' + gameName(g) + ' continua igual');
        ok.addEventListener('click', function () { g.conferido = today(); note = null; drawGames({ i: i, sel: '.gm__pk' }); refresh(); });
        chk.appendChild(ok);
      }
      // sem setas de ordem: no site, os jogos vão na ordem de quem tem mais gente jogando (o dono pediu)
      [['gm__del', 'Apagar', 'Tirar o jogo da lista', false, function () { dropGame(i); }]].forEach(function (b) {
        var x = gel('button', b[0], b[1]); x.type = 'button'; x.setAttribute('aria-label', b[2] + ' ' + gameName(g)); x.disabled = busy || b[3]; x.addEventListener('click', b[4]); tools.appendChild(x);
      });
      main.appendChild(nm); main.appendChild(meta); main.appendChild(grid); main.appendChild(chk);
      li.appendChild(pic); li.appendChild(main); li.appendChild(tools);
      gamesList.appendChild(li);
    });
    gamesSum.textContent = gamesLine();
    gamesForm.querySelector('button').disabled = games.length >= MAX_GAMES;
    dueChanged();
    var f = focus || keep, row = f && gamesList.children[Math.max(0, Math.min(f.i, games.length - 1))], el = row && row.querySelector(f.sel);
    if (row && (!el || el.disabled)) el = row.querySelector('.gm__del');
    if (el) { el.focus({ preventScroll: true }); if (keep && keep.from !== undefined && el.setSelectionRange) { try { el.setSelectionRange(keep.from, keep.to); } catch (e) {} } }
    else if (f) gamesLink.focus();
  }
  // o aviso da conferência do mês: no bloco dos jogos e no alto do painel (que abre o bloco e vai até ele)
  function dueChanged() {
    var n = games.filter(dueOf).length;
    gamesDue.hidden = !n; dueTop.hidden = !n;
    if (n) {
      var txt = (n > 1 ? n + ' jogos' : '1 jogo') + ' com o pico histórico para conferir este mês.';
      gamesDue.textContent = 'Dia de conferir o pico (todo dia 1º): ' + txt + ' Em cada um, abra o RoMonitor ou o Rolimons, veja o pico e escreva no campo; se continua igual, clique em “Continua igual”. Depois, Publicar.';
      dueTopText.textContent = 'Dia de conferir o pico dos jogos: ' + txt;
      gamesSum.textContent = gamesLine() + ' · ' + n + ' para conferir';
      if (!gamesEl.open && !gamesEl._auto) { gamesEl.open = true; gamesEl._auto = true; }      // abre sozinho uma vez
    } else gamesSum.textContent = gamesLine();
    var v = dueTop.querySelector('.due-top__go'); if (v) v.disabled = !n;
  }
  dueTopGo.addEventListener('click', function () {
    gamesEl.open = true;
    var first = gamesList.querySelector('.gm.is-due') || gamesEl;
    first.scrollIntoView({ behavior: 'smooth', block: 'start' });
    var f = first.querySelector && first.querySelector('.gm__pk'); if (f) setTimeout(function () { f.focus({ preventScroll: true }); }, 400);
  });
  function dropGame(i) {
    if (busy || !window.confirm('Tirar "' + gameName(games[i]) + '" da lista de jogos? Ele sai do site no próximo Publicar.')) return;
    games.splice(i, 1); note = null; drawGames({ i: i, sel: '.gm__del' }); refresh();
  }
  // o número do jogo no link: roblox.com/games/123/Nome (com ou sem o idioma: /pt/games/...), ...?placeId=123 ou só o número
  function placeOf(v) {
    var m = /[?&]placeId=(\d+)/i.exec(v) || /roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/(\d+)/i.exec(v) || /^\s*(\d{3,20})\s*$/.exec(v);
    return m ? parseInt(m[1], 10) : 0;
  }
  gamesForm.addEventListener('submit', function (e) {
    e.preventDefault();
    gamesMsg.className = 'msg msg--games';
    if (busy) { gamesMsg.textContent = WAIT; return; }
    var raw = gamesLink.value.trim(), lugar = placeOf(raw);
    if (!raw) { gamesMsg.textContent = 'Cole o link do jogo no Roblox.'; gamesLink.focus(); return; }
    if (!lugar) {
      gamesMsg.textContent = /share|code=|ro\.blox/i.test(raw) ? 'Esse é um link de compartilhar, que o painel não consegue abrir. Abra o jogo no Roblox e copie o endereço da página dele (roblox.com/games/...).' : 'Não achei o jogo nesse link. Cole o endereço da página do jogo no Roblox (roblox.com/games/...).';
      gamesLink.focus(); return;
    }
    if (games.some(function (g) { return g.lugar === lugar; })) { gamesMsg.textContent = 'Esse jogo já está na lista.'; return; }
    if (games.length >= MAX_GAMES) { gamesMsg.textContent = 'O limite é de ' + MAX_GAMES + ' jogos. Tire um para pôr outro.'; return; }
    games.push({ lugar: lugar, cargo: gamesCargo.value === 'dono' ? 'dono' : 'contribuidor' });
    gamesLink.value = ''; gamesCargo.value = 'contribuidor';
    gamesMsg.className = 'msg msg--games is-ok';
    gamesMsg.textContent = gameStats[lugar] && gameStats[lugar].visitas > 0 ? 'Jogo adicionado. Clique em Publicar para ele ir ao site.' : 'Jogo adicionado. Clique em Publicar: os números dele vêm do Roblox na atualização seguinte (na hora, se a chave tiver a permissão Actions).';
    note = null; drawGames(); refresh(); gamesLink.focus();
  });

  // ---------- A proposta ----------
  // A proposta comercial: a página privada do site (proposal/index.html; o cadeado em js/proposal-lock.js, a página em
  // js/proposal.js). O dono escreve aqui; ao publicar, o painel tranca a proposta (HRLock.seal: uns 10 segundos) e grava,
  // num commit só dela (o Publicar da barra é o do portfólio), o arquivo trancado com um nome novo em w/
  // (w/proposta-<código>.json), o ponteiro proposal/atual.json (que diz à página qual é o arquivo de agora) e apaga o
  // arquivo anterior. Com um nome novo a cada vez, a limpeza do histórico (tools/limpar-historico.sh) tira do histórico do
  // git as versões que saíram do site. Os códigos de acesso saem da chave da proposta, que fica só no navegador do dono
  // (localStorage, PROP_STORE): o painel não manda a chave para lugar nenhum. Um código vale de 60 a 70 minutos.
  var PROP_PTR = 'proposal/atual.json', PROP_STORE = 'hr-admin-proposta', PROP_URL = 'https://henriquerocha.dev.br/proposal/';
  var PROP_CUR = ['USD', 'BRL', 'EUR', 'ROBUX'], PROP_FILE = /^w\/proposta-[a-z0-9]+\.json$/;
  var propSum = $('.prop__sum'), propMsg = $('.msg--prop'), propWarn = $('.prop__warn');
  var propReady = $('.prop__ready'), propCodeBox = $('.prop__code'), propCodeText = $('.prop__codetext'), propUntil = $('.prop__until'), propCopied = $('.prop__copied');
  var propKeyBox = $('.prop__keybox'), propKeyText = $('.prop__keytext'), propSecs = $('.prop__secs'), propItems = $('.prop__items'), propTotal = $('.prop__total'), propWorks = $('.prop__works');
  var propPub = $('.prop__publish'), propFresh = $('.prop__fresh'), propExpire = $('.prop__expire'), propKill = $('.prop__kill'), propGen = $('.prop__gen');
  var propDeck = $('.prop__deck'), propDeckText = $('.prop__decktext'), propForm = $('.prop__form'), propImport = $('.prop__importfile');
  var propF = { lang: $('.prop__lang'), client: $('.prop__client'), title: $('.prop__titlein'), intro: $('.prop__intro'), currency: $('.prop__currency'), pay: $('.prop__pay'), valid: $('.prop__valid') };
  var prop = propBlank(), propRemote = '', propFile = null, propPath = null, propLoaded = false, propLocked = false, propNewGen = false;
  var propBusy = false, propSkew = 0, propCode = null, propShowKey = false, propLive = true, propWatch = 0, propAfter = '';

  function propKey() { try { return localStorage.getItem(PROP_STORE) || ''; } catch (e) { return ''; } }
  // a chave dos códigos: o painel cria sozinho na primeira vez (o dono não precisa fazer nada com ela; só a copia para
  // usar a proposta em outro aparelho, em "Usar a proposta em outro aparelho")
  function propEnsureKey() { if (!propKey()) propSetKey(HRLock.newKey()); return propKey(); }
  function propSetKey(k) { try { localStorage.setItem(PROP_STORE, k); return true; } catch (e) { return false; } }
  function propBlank() { return { lang: 'en', made: '', client: '', title: '', intro: '', sections: [{ h: '', t: '' }], currency: 'USD', items: [{ name: '', desc: '', price: '' }], pay: '', valid: '', works: [], blocks: [], doc: [], docTitle: '', docLead: '' }; }
  // a apresentação (blocks) e o documento completo (doc) de uma proposta pronta: só dados simples (textos, números,
  // listas e objetos rasos), com limites de tamanho; quem desenha é js/proposal-deck.js, sempre como texto
  function pure(v, depth) {
    if (typeof v === 'string') return v.replace(/\r/g, '').slice(0, 8000);
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (typeof v === 'boolean') return v;
    if (depth > 5 || !v || typeof v !== 'object') return null;
    if (Array.isArray(v)) return v.slice(0, 60).map(function (x) { return pure(x, depth + 1); }).filter(function (x) { return x !== null; });
    var o = {};
    Object.keys(v).slice(0, 30).forEach(function (k) { if (/^[A-Za-z][A-Za-z0-9]{0,19}$/.test(k)) { var x = pure(v[k], depth + 1); if (x !== null) o[k] = x; } });
    return o;
  }
  function ptext(v, max) { return String(v == null ? '' : v).replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max); }   // com as quebras de linha
  // o valor de um item, do jeito que o dono escrever: 1800, 1.800, 1800,50, 1,800.50, US$ 1.800
  function pnum(v) {
    var s = String(v == null ? '' : v).replace(/[^\d.,]/g, '');
    if (!/\d/.test(s)) return null;
    if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
    else s = s.replace(',', '.');
    var n = parseFloat(s);
    return isFinite(n) && n >= 0 && n < 1e9 ? Math.round(n * 100) / 100 : null;
  }
  // o que vai para o site (e o que o painel compara para saber se falta publicar)
  function propClean(p) {
    return {
      lang: p.lang === 'pt' ? 'pt' : 'en', made: /^\d{4}-\d{2}$/.test(p.made || '') ? p.made : '',
      client: text(p.client, 80), title: text(p.title, 120), intro: ptext(p.intro, 3000),
      sections: (p.sections || []).map(function (s) { return { h: text(s.h, 100), t: ptext(s.t, 4000) }; }).filter(function (s) { return s.h || s.t; }).slice(0, 12),
      currency: PROP_CUR.indexOf(p.currency) >= 0 ? p.currency : 'USD',
      items: (p.items || []).map(function (it) {
        var o = { name: text(it.name, 100) }, d = text(it.desc, 200), n = pnum(it.price);
        if (d) o.desc = d; if (n !== null) o.price = n; return o;
      }).filter(function (it) { return it.name || it.price !== undefined; }).slice(0, 30),
      pay: ptext(p.pay, 1000), valid: /^\d{4}-\d{2}-\d{2}$/.test(p.valid || '') ? p.valid : '',
      works: (p.works || []).filter(function (w) { return w && /^[A-Za-z0-9_-]{4,40}$/.test(w.id || ''); }).slice(0, 8).map(function (w) {
        var o = { id: w.id }; if (/^media\/[\w.-]+$/.test(w.img || '')) o.img = w.img; if (w.cat) o.cat = text(w.cat, 40); if (w.title) o.title = text(w.title, 90); return o;
      }),
      blocks: (Array.isArray(p.blocks) ? p.blocks : []).filter(function (b) { return b && typeof b.t === 'string'; }).slice(0, 40).map(function (b) { return pure(b, 0); }),
      doc: (Array.isArray(p.doc) ? p.doc : []).slice(0, 60).map(function (d) { return { h: text(d && d.h, 160), t: ptext(d && d.t, 20000) }; }).filter(function (d) { return d.h || d.t; }),
      docTitle: text(p.docTitle, 120), docLead: text(p.docLead, 300)
    };
  }
  function propJson() { var c = propClean(prop); c.made = ''; return JSON.stringify(c); }
  function propBlankJson() { var c = propClean(propBlank()); return JSON.stringify(c); }
  function propDirty() { return propLoaded && propJson() !== propRemote; }
  function propFromContent(c) {
    var p = propBlank();
    p.lang = c.lang === 'pt' ? 'pt' : 'en'; p.made = c.made || ''; p.client = c.client || ''; p.title = c.title || ''; p.intro = c.intro || '';
    p.sections = (c.sections || []).map(function (s) { return { h: s.h || '', t: s.t || '' }; }); if (!p.sections.length) p.sections = [{ h: '', t: '' }];
    p.currency = PROP_CUR.indexOf(c.currency) >= 0 ? c.currency : 'USD';
    p.items = (c.items || []).map(function (it) { return { name: it.name || '', desc: it.desc || '', price: typeof it.price === 'number' ? String(it.price).replace('.', ',') : '' }; });
    if (!p.items.length) p.items = [{ name: '', desc: '', price: '' }];
    p.pay = c.pay || ''; p.valid = c.valid || ''; p.works = Array.isArray(c.works) ? c.works.slice() : [];
    p.blocks = Array.isArray(c.blocks) ? c.blocks : []; p.doc = Array.isArray(c.doc) ? c.doc : []; p.docTitle = c.docTitle || ''; p.docLead = c.docLead || '';
    return p;
  }
  // um trabalho do portfólio como referência: o link, a foto da parede (ou a miniatura), a área e o título
  function propWorkOf(it, lang) {
    var c = cats.filter(function (x) { return x.id === it.kind; })[0];
    return { id: HRShare.idOf(it), img: it.wall || it.thumb || it.poster || '', cat: c ? (lang === 'pt' ? c.pt || c.en : c.en || c.pt) || '' : '', title: it.title || '' };
  }
  function propContent() {          // o que vai ser trancado: os trabalhos de referência refeitos com o portfólio de agora, e o mês da proposta
    var c = propClean(prop);
    c.works = c.works.map(function (w) { var it = items.filter(function (x) { return !x._new && HRShare.idOf(x) === w.id; })[0]; return it ? propClean({ works: [propWorkOf(it, c.lang)] }).works[0] : w; });
    c.made = propFile && !propLocked && !propNewGen && prop.made ? prop.made : today().slice(0, 7);
    return c;
  }
  function propSay(msg, bad) { propMsg.className = 'msg msg--prop' + (bad ? '' : ' is-ok'); propMsg.textContent = msg || ''; }
  function hhmm(ms) { return new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
  function ddmm(ms) { var d = new Date(ms); return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2); }
  function rand36(n) { var s = '', u = crypto.getRandomValues(new Uint8Array(n)); for (var i = 0; i < n; i++) s += (u[i] % 36).toString(36); return s; }
  function propReadPtr(ref) {        // o arquivo para o qual o ponteiro aponta numa versão do site (sem a barra do começo)
    return gh('GET', '/contents/' + PROP_PTR + '?ref=' + ref).then(function (f) {
      var p = null; try { p = JSON.parse(b64text(f.content)); } catch (e) {}
      var path = p && typeof p.f === 'string' ? p.f.replace(/^\//, '') : null;
      return path && PROP_FILE.test(path) ? path : null;
    }, function (err) { if (err.status === 404) return null; throw err; });
  }
  // a hora do site (o cabeçalho Date, a mesma que a página da proposta usa) e o arquivo que a página do site usa agora
  function propTime() {
    return fetch('../' + PROP_PTR + '?t=' + Date.now(), { cache: 'no-store' }).then(function (res) {
      var d = Date.parse(res.headers.get('Date') || ''); if (d > 0) propSkew = d - Date.now();
      return res.ok ? res.json().then(function (p) { return p && typeof p.f === 'string' ? p.f.replace(/^\//, '') : null; }) : null;
    }).catch(function () { return undefined; });
  }
  function propOpen() {              // abre a proposta publicada com a chave deste aparelho
    var k = propKey(); propLocked = false;
    if (!propFile || !k) { propLocked = !!propFile; prop = propBlank(); propRemote = propBlankJson(); return Promise.resolve(); }
    return HRLock.unseal(propFile, k).then(function (c) {
      if (!c) { propLocked = true; prop = propBlank(); propRemote = propBlankJson(); return; }
      prop = propFromContent(c); propRemote = propJson();
    });
  }
  function propLoad() {
    if (propLoaded) return;
    propReadPtr(BRANCH).then(function (path) {
      if (!path) return null;
      return gh('GET', '/contents/' + path + '?ref=' + BRANCH).then(function (f) { var d = null; try { d = JSON.parse(b64text(f.content)); } catch (e) {} propPath = d ? path : null; return d; });
    }).then(function (file) {
      propFile = file && file.v === 1 ? file : null; if (!propFile) propPath = null;
      propEnsureKey();
      return propOpen();
    }).then(function () {
      propLoaded = true; propDraw();
      return propTime().then(function (live) { if (live !== undefined && (live || null) !== propPath) { propLive = false; propWatchLive(); propStatus(); } });
    }, function (err) { propLoaded = true; propRemote = propBlankJson(); propSay('Não deu para abrir a proposta: ' + explain(err), true); propDraw(); });
  }
  // depois de publicar: confere de 15 em 15 segundos se a página do site já usa o arquivo novo
  function propWatchLive() {
    clearTimeout(propWatch); var tries = 0;
    (function look() {
      propTime().then(function (live) {
        if (live !== undefined && (live || null) === propPath) {
          propLive = true;
          propSay(!propPath ? 'A proposta saiu do site.' : propAfter === 'expire' ? 'No ar: os códigos antigos não abrem mais a proposta. Gere um código novo para mandar.' : 'A proposta está no ar. Já pode gerar e mandar um código.', false);
          propStatus(); return;
        }
        if (++tries < 80) propWatch = setTimeout(look, 15000);
      });
    })();
  }

  function propDraw() {
    var k = propKey();
    propKeyText.textContent = k ? (propShowKey ? HRLock.pretty(k) : k.slice(0, 4) + '-••••-••••-••••-••••-••••-••••-••••') : '';
    $('.prop__keyshow').textContent = propShowKey ? 'Esconder' : 'Mostrar';
    ['lang', 'client', 'title', 'intro', 'currency', 'pay', 'valid'].forEach(function (f) { if (propF[f].value !== prop[f]) propF[f].value = prop[f]; });
    [propF.intro, propF.pay].forEach(grow);
    if (!propCode) { propCodeBox.hidden = true; }
    var nb = (prop.blocks || []).length, nd = (prop.doc || []).length;
    propDeck.hidden = !(nb || nd); propForm.classList.toggle('is-deck', nb > 0);
    propDeckText.textContent = (nb ? 'Apresentação visual com ' + nb + ' blocos' : 'Sem apresentação visual') + (nd ? ' e o documento completo com ' + nd + ' partes' : '') + ', vindos de um arquivo importado. Ela toma o lugar da introdução e das seções; os outros campos (investimento, pagamento, trabalhos de referência) aparecem depois dela, se você preencher.';
    propLists();
    propStatus();
  }
  function propStatus() {
    var k = propKey(), dirty = propDirty(), now = Date.now() + propSkew, end = propFile ? HRLock.readyUntil(propFile) : 0, w = '';
    propSum.textContent = !propLoaded ? '' : propPath ? (propLocked ? 'no site (com outra chave)' : 'no site' + (dirty ? ', com mudanças não publicadas' : '') + ' · códigos até ' + ddmm(end)) : (dirty ? 'rascunho, ainda não publicada' : 'nenhuma no site');
    if (propPath && propLocked) w = 'A proposta que está no site foi publicada de outro aparelho (ou deste navegador, antes de os dados dele serem limpos). Para gerar códigos e editar aqui, copie a chave de lá, em “Usar a proposta em outro aparelho”, e cole aqui, no mesmo lugar. Ou escreva outra proposta: ao publicar, ela substitui a que está no site.';
    else if (!k) w = 'Este navegador não deixou o painel guardar a chave dos códigos (o modo anônimo às vezes bloqueia). Abra o painel numa janela normal.';
    else if (propFile && now >= end) w = 'Os códigos desta publicação acabaram (eles ficam prontos por 14 dias a cada publicação). Clique em “Publicar de novo” para ter mais 14 dias.';
    else if (propFile && now > end - 3 * 864e5) w = 'Os códigos desta publicação acabam em ' + ddmm(end) + ' às ' + hhmm(end) + '. Publique de novo antes disso para ter mais 14 dias.';
    else if (propPath && !propLive) w = 'Publicando no site... A página atualiza em 1 a 2 minutos (às vezes até 10). Espere ela atualizar para mandar um código.';
    propWarn.textContent = w; propWarn.hidden = !w;
    propGen.disabled = propBusy || !k || !propFile || propLocked || now >= end;
    propReady.textContent = !k ? '' : !propFile ? 'Publique a proposta para gerar códigos.' : propLocked ? '' : dirty ? 'O cliente vê a versão publicada: as mudanças daqui ainda não foram publicadas.' : '';
    propPub.disabled = propBusy || !k;
    propPub.textContent = propPath && !propLocked && !dirty ? 'Publicar de novo (renova os códigos)' : 'Publicar a proposta';
    propFresh.disabled = propBusy; propExpire.disabled = propBusy || !propFile || propLocked; propKill.disabled = propBusy || !propPath;
    var sum = 0, n = 0; (prop.items || []).forEach(function (it) { var v = pnum(it.price); if (v !== null) { sum += v; n++; } });
    propTotal.textContent = n > 1 ? 'Total: ' + propMoney(sum) : '';
  }
  function propMoney(n) {
    if (prop.currency === 'ROBUX') return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(n) + ' Robux';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: prop.currency || 'USD' }).format(n);
  }
  // as listas: as seções, os itens do investimento e os trabalhos de referência
  function propTool(label, txt, fn, off) { var b = gel('button', '', txt); b.type = 'button'; b.setAttribute('aria-label', label); b.disabled = !!off; b.addEventListener('click', fn); return b; }
  function propMove(list, i, d, focusSel) { var x = list.splice(i, 1)[0]; list.splice(i + d, 0, x); propLists({ sel: focusSel, i: i + d }); propStatus(); }
  function propLists(focus) {
    propSecs.textContent = '';
    prop.sections.forEach(function (s, i) {
      var li = gel('li', 'prop__sec'), body = gel('div', 'prop__secbody');
      var h = gel('input', 'prop__sech'); h.type = 'text'; h.maxLength = 100; h.value = s.h; h.placeholder = i === 0 ? 'Scope' : i === 1 ? 'Timeline' : 'Título da seção'; h.setAttribute('aria-label', 'Título da seção ' + (i + 1));
      var t = gel('textarea', 'prop__sect'); t.rows = 3; t.value = s.t; t.placeholder = i === 0 ? 'What I will deliver:\n- ...\n- ...' : 'Texto da seção'; t.setAttribute('aria-label', 'Texto da seção ' + (i + 1));
      h.addEventListener('input', function () { s.h = h.value; propStatus(); });
      t.addEventListener('input', function () { s.t = t.value; propStatus(); });
      body.appendChild(h); body.appendChild(t); li.appendChild(body); roomy(t, 4000);
      var tools = gel('div', 'prop__tools');
      tools.appendChild(propTool('Subir a seção ' + (i + 1), '↑', function () { propMove(prop.sections, i, -1, '.prop__secs .prop__up'); }, i === 0));
      tools.appendChild(propTool('Descer a seção ' + (i + 1), '↓', function () { propMove(prop.sections, i, 1, '.prop__secs .prop__down'); }, i === prop.sections.length - 1));
      tools.appendChild(propTool('Apagar a seção ' + (i + 1), 'Apagar', function () { prop.sections.splice(i, 1); if (!prop.sections.length) prop.sections.push({ h: '', t: '' }); propLists(); propStatus(); }));
      tools.children[0].className = 'prop__up'; tools.children[1].className = 'prop__down'; tools.children[2].className = 'prop__del';
      li.appendChild(tools); propSecs.appendChild(li);
    });
    propItems.textContent = '';
    prop.items.forEach(function (it, i) {
      var li = gel('li', 'prop__item');
      var nm = gel('input', 'prop__iname'); nm.type = 'text'; nm.maxLength = 100; nm.value = it.name; nm.placeholder = i === 0 ? 'Mansion map' : 'Item'; nm.setAttribute('aria-label', 'Item ' + (i + 1));
      var ds = gel('input', 'prop__idesc'); ds.type = 'text'; ds.maxLength = 200; ds.value = it.desc; ds.placeholder = 'Detalhe (opcional)'; ds.setAttribute('aria-label', 'Detalhe do item ' + (i + 1));
      var pr = gel('input', 'prop__iprice'); pr.type = 'text'; pr.inputMode = 'decimal'; pr.maxLength = 16; pr.value = it.price; pr.placeholder = 'Valor'; pr.setAttribute('aria-label', 'Valor do item ' + (i + 1) + ' (vazio: incluso)');
      nm.addEventListener('input', function () { it.name = nm.value; propStatus(); });
      ds.addEventListener('input', function () { it.desc = ds.value; propStatus(); });
      pr.addEventListener('input', function () { it.price = pr.value; pr.classList.toggle('is-bad', !!pr.value.trim() && pnum(pr.value) === null); propStatus(); });
      li.appendChild(nm); li.appendChild(ds); li.appendChild(pr);
      var tools = gel('div', 'prop__tools');
      tools.appendChild(propTool('Subir o item ' + (i + 1), '↑', function () { propMove(prop.items, i, -1, '.prop__items .prop__up'); }, i === 0));
      tools.appendChild(propTool('Descer o item ' + (i + 1), '↓', function () { propMove(prop.items, i, 1, '.prop__items .prop__down'); }, i === prop.items.length - 1));
      tools.appendChild(propTool('Apagar o item ' + (i + 1), '✕', function () { prop.items.splice(i, 1); if (!prop.items.length) prop.items.push({ name: '', desc: '', price: '' }); propLists(); propStatus(); }));
      tools.children[0].className = 'prop__up'; tools.children[1].className = 'prop__down'; tools.children[2].className = 'prop__del';
      li.appendChild(tools); propItems.appendChild(li);
    });
    propWorks.textContent = '';
    var pub = items.filter(function (it) { return !it._new; });
    if (!pub.length) propWorks.appendChild(gel('li', 'prop__none', 'Nenhum trabalho publicado no portfólio ainda.'));
    pub.forEach(function (it) {
      var id = HRShare.idOf(it), on = prop.works.some(function (w) { return w.id === id; }), w = propWorkOf(it, prop.lang);
      var li = gel('li', 'prop__work'), lab = gel('label'), box = gel('input'); box.type = 'checkbox'; box.checked = on;
      box.addEventListener('change', function () {
        prop.works = prop.works.filter(function (x) { return x.id !== id; });
        if (box.checked) prop.works.push(propWorkOf(it, prop.lang));
        propStatus();
      });
      lab.appendChild(box);
      if (w.img) { var im = gel('img'); im.src = RAW + w.img; im.alt = ''; im.loading = 'lazy'; lab.appendChild(im); }
      lab.appendChild(gel('span', '', (w.title || w.cat || 'Trabalho') + (w.title && w.cat ? ' · ' + w.cat : '')));
      li.appendChild(lab); propWorks.appendChild(li);
    });
    if (focus && focus.sel) { var all = document.querySelectorAll(focus.sel), el2 = all[focus.i]; if (el2 && el2.disabled) el2 = el2.parentNode.querySelector(focus.sel.indexOf('up') >= 0 ? '.prop__down' : '.prop__up'); if (el2) el2.focus(); }
  }

  // ---- os campos de cima ----
  ['client', 'title', 'intro', 'pay', 'valid'].forEach(function (f) { propF[f].addEventListener('input', function () { prop[f] = propF[f].value; propStatus(); }); });
  roomy(propF.intro, 3000); roomy(propF.pay, 1000);
  propF.lang.addEventListener('change', function () { prop.lang = propF.lang.value; prop.works = prop.works.map(function (w) { var it = items.filter(function (x) { return HRShare.idOf(x) === w.id; })[0]; return it ? propWorkOf(it, prop.lang) : w; }); propStatus(); });
  propF.currency.addEventListener('change', function () { prop.currency = propF.currency.value; propStatus(); });
  $('.prop__addsec').addEventListener('click', function () { prop.sections.push({ h: '', t: '' }); propLists(); propStatus(); var hs = propSecs.querySelectorAll('.prop__sech'); hs[hs.length - 1].focus(); });
  $('.prop__additem').addEventListener('click', function () { prop.items.push({ name: '', desc: '', price: '' }); propLists(); propStatus(); var ns = propItems.querySelectorAll('.prop__iname'); ns[ns.length - 1].focus(); });

  // ---- a proposta pronta (um arquivo .json: { formato: "proposta-henrique", v: 1, conteudo: {...} }) ----
  $('.prop__importbtn').addEventListener('click', function () { if (!propBusy) propImport.click(); });
  propImport.addEventListener('change', function () {
    var f = propImport.files && propImport.files[0]; propImport.value = '';
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { propSay('Esse arquivo é grande demais para uma proposta (mais de 2 MB).', true); return; }
    f.text().then(function (txt) {
      var data = null; try { data = JSON.parse(txt); } catch (e) {}
      if (!data || data.formato !== 'proposta-henrique' || data.v !== 1 || !data.conteudo || typeof data.conteudo !== 'object') { propSay('Esse arquivo não é uma proposta pronta para esta página.', true); return; }
      if (propJson() !== propBlankJson() && !window.confirm('Importar substitui o que está nos campos da proposta' + (propFile ? ' (e, ao publicar, os códigos que você já mandou param de valer)' : '') + '. Continuar?')) return;
      prop = propFromContent(data.conteudo); prop.made = ''; propNewGen = !!propFile; propCode = null;
      propDraw();
      var c = propClean(prop);
      propSay('Proposta importada' + (c.title ? ': ' + c.title : '') + ' (' + c.blocks.length + ' blocos' + (c.doc.length ? ', documento com ' + c.doc.length + ' partes' : '') + '). Confira em “Ver a página” depois de publicar; para publicar, clique em “Publicar a proposta”.', false);
    }, function () { propSay('Não deu para ler esse arquivo.', true); });
  });
  $('.prop__deckdrop').addEventListener('click', function () {
    if (propBusy || !window.confirm('Tirar a apresentação visual e o documento completo desta proposta? Os outros campos continuam.')) return;
    prop.blocks = []; prop.doc = []; prop.docTitle = ''; prop.docLead = ''; propDraw();
  });

  // ---- a chave ----
  function propUseKey(v, done) {
    var k = HRLock.norm(v);
    if (!HRLock.goodKey(k)) { propSay('Essa chave não parece certa: ela tem 32 letras e números (os traços não contam).', true); return; }
    if (k === propKey()) { propSay('Essa já é a chave deste navegador.', false); return; }
    if (propDirty() && !window.confirm('Usar outra chave descarta o que você mudou na proposta e ainda não publicou. Continuar?')) return;
    if (!propSetKey(k)) { propSay('Este navegador não deixou guardar a chave (o modo anônimo às vezes bloqueia).', true); return; }
    propCode = null;
    propOpen().then(function () {
      propDraw(); done();
      propSay(!propFile ? 'Chave guardada neste navegador.' : propLocked ? 'Chave guardada, mas ela não abre a proposta que está no site: confira se copiou a do aparelho certo.' : 'Pronto: este navegador já gera códigos e edita a proposta que está no site.', !!(propFile && propLocked));
    });
  }
  $('.prop__swap').addEventListener('submit', function (e) { e.preventDefault(); var inp = $('.prop__swapin'); propUseKey(inp.value, function () { inp.value = ''; }); });
  $('.prop__keyshow').addEventListener('click', function () { propShowKey = !propShowKey; propDraw(); });
  function propCopy(textIn, ok) {
    var done = function () { propCopied.textContent = ok; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(textIn).then(done, function () { window.prompt('Copie:', textIn); });
    else window.prompt('Copie:', textIn);
  }
  $('.prop__keycopy').addEventListener('click', function () { var k = propKey(); if (!k) return; navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(HRLock.pretty(k)).then(function () { propSay('Chave copiada. Cole no outro aparelho, em “Usar a proposta em outro aparelho”.', false); }, function () { window.prompt('Copie a chave:', HRLock.pretty(k)); }) : window.prompt('Copie a chave:', HRLock.pretty(k)); });

  // ---- o código de acesso ----
  propGen.addEventListener('click', function () {
    var k = propKey(); if (!k || !propFile || propLocked) return;
    propGen.disabled = true;
    propTime().then(function () {
      var now = Date.now() + propSkew, s = HRLock.slotAt(now);
      if (now >= HRLock.readyUntil(propFile)) { propStatus(); return; }
      return HRLock.codeFor(k, propFile.gen, s).then(function (code) {
        propCode = { code: code, until: HRLock.untilOf(s) };
        propCodeText.textContent = HRLock.pretty(code);
        propUntil.textContent = 'vale até ' + hhmm(propCode.until - propSkew) + (propLive ? '' : ' (a página ainda está atualizando: espere ela ficar no ar)');
        propCodeBox.hidden = false; propCopied.textContent = '';
      });
    }).then(function () { propStatus(); });
  });
  $('.prop__copylink').addEventListener('click', function () { if (propCode) propCopy(PROP_URL + '#' + HRLock.pretty(propCode.code), 'Link copiado. Ele abre a proposta até ' + hhmm(propCode.until - propSkew) + '.'); });
  $('.prop__copycode').addEventListener('click', function () { if (propCode) propCopy(HRLock.pretty(propCode.code), 'Código copiado. A pessoa abre ' + PROP_URL.replace('https://', '') + ' e digita o código (vale até ' + hhmm(propCode.until - propSkew) + ').'); });

  // ---- publicar, tirar do site, expirar os códigos ----
  // um commit só da proposta: o arquivo novo (ou nenhum, para tirar do site), o ponteiro e o arquivo anterior apagado.
  // Confere antes que o ponteiro no site é o que este painel abriu (senão, outro aparelho publicou: para tudo).
  function propCommit(add, message, attempt) {
    var head, old;
    return gh('GET', '/git/ref/heads/' + BRANCH).then(function (ref) {
      head = ref.object.sha;
      return propReadPtr(head);
    }).then(function (cur) {
      if ((cur || null) !== (propPath || null)) { var e = new Error('mudou'); e.changed = true; throw e; }
      old = cur;
      return gh('GET', '/git/commits/' + head);
    }).then(function (c) {
      var tree = [{ path: PROP_PTR, mode: '100644', type: 'blob', content: JSON.stringify({ f: add ? '/' + add.path : null }, null, 2) + '\n' }];
      if (add) tree.push({ path: add.path, mode: '100644', type: 'blob', content: add.body });
      if (old && (!add || old !== add.path)) tree.push({ path: old, mode: '100644', type: 'blob', sha: null });
      return gh('POST', '/git/trees', { base_tree: c.tree.sha, tree: tree });
    }).then(function (t) {
      return gh('POST', '/git/commits', { message: message, tree: t.sha, parents: [head] });
    }).then(function (c) {
      return gh('PATCH', '/git/refs/heads/' + BRANCH, { sha: c.sha, force: false });
    }).catch(function (err) {
      if (err.status === 422 && attempt < 3 && /fast.forward/i.test(err.message)) return propCommit(add, message, attempt + 1);
      throw err;
    });
  }
  function propFail(err) {
    propBusy = false;
    propSay(err && err.changed ? 'A proposta foi mudada por outro aparelho depois que você abriu o painel. Recarregue a página para ver a versão de agora antes de publicar.' : explain(err) + ' Nada foi perdido: é só tentar de novo.', true);
    propStatus();
  }
  function propPublish(expire) {
    var k = propKey(); if (!k || propBusy) return;
    var content = propContent();
    if (!content.title && !content.intro && !content.sections.length && !content.items.length && !content.blocks.length) { propSay('Escreva a proposta antes de publicar (pelo menos o título).', true); return; }
    var newGen = expire || propNewGen, gen = Math.max(1, (propFile ? propFile.gen || 1 : 0) + (newGen ? 1 : 0)), name = 'w/proposta-' + rand36(14) + '.json', sentJson = propJson();
    propBusy = true; propCode = null; propCodeBox.hidden = true; propStatus(); propSay('Conferindo a hora do site...', false);
    propTime().then(function () {
      return HRLock.seal(content, { master: k, gen: gen, lang: content.lang, now: Date.now() + propSkew }, function (d, n) { propSay('Trancando a proposta... ' + Math.round(d / n * 100) + '%', false); });
    }).then(function (file) {
      propSay('Gravando no site...', false);
      var what = expire ? 'códigos expirados' : propPath && !propLocked && !newGen ? 'atualizada' : 'publicada';
      return propCommit({ path: name, body: JSON.stringify(file) + '\n' }, 'Proposta: ' + what + ' (pelo painel)', 0).then(function () { return file; });
    }).then(function (file) {
      propFile = file; propPath = name; propLocked = false; propNewGen = false; prop.made = content.made;
      propRemote = sentJson; propBusy = false; propLive = false; propAfter = expire ? 'expire' : 'publish';
      propSay(expire ? 'Feito: os códigos que você já mandou param de abrir a proposta quando a página atualizar (1 a 2 minutos). Depois, gere um código novo.' : 'Publicada. A página atualiza em 1 a 2 minutos (às vezes até 10); aviso aqui quando estiver no ar.', false);
      propDraw(); propWatchLive();
    }, propFail);
  }
  propPub.addEventListener('click', function () { propPublish(false); });
  propExpire.addEventListener('click', function () {
    if (!propFile || propLocked || propBusy) return;
    if (!window.confirm('Expirar todos os códigos agora? Os códigos que você já mandou param de abrir a proposta assim que a página atualizar (1 a 2 minutos).' + (propDirty() ? ' As mudanças que você fez na proposta vão junto.' : ''))) return;
    propPublish(true);
  });
  propKill.addEventListener('click', function () {
    if (!propPath || propBusy) return;
    if (!window.confirm('Tirar a proposta do site? A página passa a dizer que não há proposta, e nenhum código abre mais nada. Os campos continuam aqui, se quiser publicar de novo.')) return;
    propBusy = true; propCode = null; propStatus(); propSay('Tirando do site...', false);
    propCommit(null, 'Proposta: tirada do site (pelo painel)', 0).then(function () {
      propFile = null; propPath = null; propLocked = false; propRemote = propBlankJson(); propBusy = false; propLive = false;
      propSay('Tirada do site. A página atualiza em 1 a 2 minutos.', false);
      propDraw(); propWatchLive();
    }, propFail);
  });
  propFresh.addEventListener('click', function () {
    if (propBusy) return;
    if (propJson() !== propBlankJson() && !window.confirm('Começar outra proposta? Os campos ficam em branco' + (propFile ? ', e os códigos que você já mandou param de valer quando você publicar a nova' : '') + '.')) return;
    prop = propBlank(); propNewGen = !!propFile; propCode = null; propSay('', false); propDraw();
    propF.client.focus();
  });

  // ---------- O ícone do site ----------
  // A imagem pequena da aba do navegador, dos favoritos e do atalho na tela inicial do celular. São três arquivos, sempre
  // nos mesmos caminhos (o index.html aponta para eles): img/favicon.svg (o que o Chrome, o Edge e o Firefox usam),
  // img/favicon-32.png (o Safari e quem não lê SVG) e img/apple-touch-icon.png (180 px, o atalho do iPhone e do iPad, que
  // não aceita transparência: o fundo vira o tom do site). A imagem escolhida é redesenhada num canvas e vai ao ar só como
  // pixels: um SVG enviado do jeito que veio poderia levar código para dentro do site (o SVG publicado só embrulha uma
  // versão de 128 px dela). Ao publicar, os endereços dos três no index.html ganham o carimbo dos arquivos novos (?v=, o
  // mesmo que tools/versao.py calcula): o navegador de quem já visitou busca o ícone novo em vez de mostrar o guardado.
  var ICON = { svg: 'img/favicon.svg', small: 'img/favicon-32.png', home: 'img/apple-touch-icon.png' };
  var iconEl = $('.siteicon'), iconFile = $('.siteicon__file'), iconFit = $('.siteicon__fit'), iconUndo = $('.siteicon__undo'), iconMsg = $('.msg--icon'), iconState = $('.siteicon__state');
  var icon = null, iconSrc = null, iconShown = null;   // o ícone novo (ainda não publicado), a imagem de onde ele veio e o último publicado por aqui
  // a imagem num quadrado de side px: cover usa o quadrado do meio dela; contain, a imagem inteira, no meio (o resto fica
  // transparente, ou na cor fill). Reduz em passos de metade: uma redução grande de uma vez só deixa o ícone serrilhado.
  function square(src, side, fit, fill) {
    var w = src.naturalWidth || src.width || 512, h = src.naturalHeight || src.height || 512, s = Math.min(w, h), S = Math.max(w, h);
    var sx = 0, sy = 0, sw = w, sh = h, dw = side, dh = side, cur = src, cv, g;
    if (fit === 'cover') { sx = (w - s) / 2; sy = (h - s) / 2; sw = sh = s; }
    else { dw = side * w / S; dh = side * h / S; }
    while (sw > dw * 2 + 1 && sh > dh * 2 + 1) {
      var half = document.createElement('canvas'), hg;
      half.width = Math.max(1, Math.round(sw / 2)); half.height = Math.max(1, Math.round(sh / 2));
      hg = half.getContext('2d'); hg.imageSmoothingEnabled = true; hg.imageSmoothingQuality = 'high';
      hg.drawImage(cur, sx, sy, sw, sh, 0, 0, half.width, half.height);
      cur = half; sx = sy = 0; sw = half.width; sh = half.height;
    }
    cv = document.createElement('canvas'); cv.width = cv.height = side;
    g = cv.getContext('2d');
    if (fill) { g.fillStyle = fill; g.fillRect(0, 0, side, side); }
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(cur, sx, sy, sw, sh, (side - dw) / 2, (side - dh) / 2, dw, dh);
    return cv;
  }
  // o carimbo de um arquivo: os 8 primeiros dígitos do SHA-1 dele (o mesmo de tools/versao.py)
  function stampOf(bytes) {
    if (!(window.crypto && crypto.subtle)) return Promise.resolve(Date.now().toString(16).slice(-8));
    return crypto.subtle.digest('SHA-1', bytes).then(function (d) { return [].map.call(new Uint8Array(d), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('').slice(0, 8); });
  }
  function makeIcon(src, fit) {
    var big = square(src, 128, fit), small = square(src, 32, fit), home = square(src, 180, fit, '#141414'), look = big.toDataURL('image/png');
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><image width="128" height="128" href="' + look + '"/></svg>\n';
    return Promise.all([toBlob(small, 'image/png'), toBlob(home, 'image/png')]).then(function (b) {
      if (!b[0] || !b[1]) throw new Error('não consegui gerar o ícone');
      var made = { svg: svg, small: b[0], home: b[1], fit: fit, look: look, homeUrl: URL.createObjectURL(b[1]) };
      return Promise.all([stampOf(new TextEncoder().encode(svg)), b[0].arrayBuffer().then(stampOf), b[1].arrayBuffer().then(stampOf)]).then(function (st) {
        made.stamps = { svg: st[0], small: st[1], home: st[2] };
        return made;
      });
    });
  }
  // no index.html, os endereços do ícone com o carimbo novo
  function stampIcons(html, st) {
    return html.replace(/(href="(?:\.\.)?\/img\/(favicon\.svg|favicon-32\.png|apple-touch-icon\.png))(?:\?v=[0-9a-f]*)?"/g, function (m, a, name) {
      return a + '?v=' + (name === 'favicon.svg' ? st.svg : name === 'favicon-32.png' ? st.small : st.home) + '"';
    });
  }
  function drawIcon() {
    var show = icon || iconShown, look = show ? show.look : '../img/favicon.svg', home = show ? show.homeUrl : '../img/apple-touch-icon.png';
    [].forEach.call(iconEl.querySelectorAll('.siteicon__16, .siteicon__now'), function (im) { im.src = look; });
    $('.siteicon__180', iconEl).src = home;
    iconState.textContent = icon ? 'novo, ainda não publicado' : 'o da aba do navegador';
    iconFit.hidden = !icon; iconUndo.hidden = !icon;
    [].forEach.call(iconFit.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', String(!!icon && b.dataset.fit === icon.fit)); });
  }
  function dropIcon() {
    if (icon && icon !== iconShown) URL.revokeObjectURL(icon.homeUrl);
    icon = null; iconSrc = null; drawIcon();
  }
  function setIcon(made) {
    if (icon) URL.revokeObjectURL(icon.homeUrl);
    icon = made; note = null; drawIcon(); refresh();
  }
  function iconSay(text, ok) { iconMsg.className = 'msg msg--icon' + (ok ? ' is-ok' : ''); iconMsg.textContent = text; }
  iconFile.addEventListener('change', function () {
    var file = iconFile.files && iconFile.files[0];
    iconFile.value = '';
    if (!file) return;
    if (busy) { iconSay(WAIT); return; }
    if (!/^image\//.test(file.type)) { iconSay('Este arquivo não é uma imagem. Escolha um PNG, JPG, WebP, GIF ou SVG.'); return; }
    if (file.size > 20 * 1048576) { iconSay('Esta imagem tem ' + mb(file.size) + ': para um ícone, escolha uma de até 20 MB.'); return; }
    pending++; refresh();
    iconSay('Preparando o ícone...', true);
    openImage(file).then(function (src) {
      var w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
      iconSrc = src;
      return makeIcon(src, 'cover').then(function (made) { setIcon(made); return { w: w, h: h }; });
    }).then(function (d) {
      var say = [];
      if (d.w && d.h && Math.min(d.w, d.h) < 180) say.push('A imagem tem só ' + Math.min(d.w, d.h) + ' px no lado menor: na aba fica boa, mas no atalho do celular (180 px) pode ficar borrada.');
      if (d.w && d.h && d.w !== d.h) say.push('Ela não é quadrada: o ícone usa o quadrado do meio dela; para caber inteira, escolha "Inteira".');
      say.push('Confira a prévia e clique em Publicar.');
      iconSay(say.join(' '), true);
    }, function (err) {
      iconSay('Não deu para usar esta imagem: ' + err.message + '.');
    }).then(function () { pending--; refresh(); });
  });
  iconFit.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button[data-fit]');
    if (!b || !icon || !iconSrc || busy || b.dataset.fit === icon.fit) return;
    pending++; refresh();
    makeIcon(iconSrc, b.dataset.fit).then(function (made) {
      setIcon(made);
      iconSay(made.fit === 'contain' ? 'A imagem inteira, no meio do quadrado: o que sobra fica transparente na aba e no tom do site no atalho do celular. Confira a prévia e clique em Publicar.'
        : 'O quadrado do meio da imagem. Confira a prévia e clique em Publicar.', true);
    }, function (err) { iconSay('Não deu para refazer o ícone: ' + err.message + '.'); }).then(function () { pending--; refresh(); });
  });
  iconUndo.addEventListener('click', function () {
    if (busy) return;
    dropIcon(); iconSay(''); note = null; refresh();
  });
  // publicado: o ícone novo vira o atual (e já aparece na aba deste painel)
  function iconSent(sent) {
    iconShown = sent;
    if (icon === sent) { icon = null; iconSrc = null; }
    var tab = document.querySelector('link[rel="icon"]'); if (tab) tab.href = sent.look;
    drawIcon();
    iconSay('Ícone publicado. Em 1 a 2 minutos ele aparece na aba do site (no navegador que já tinha o antigo guardado, recarregue a página).', true);
  }
  drawIcon();

  // ---------- Barra: o que falta publicar ----------
  function summary() {
    var fresh = items.filter(function (it) { return it._new; }).length, redo = items.filter(function (it) { return it._redo; }).length, parts = [], pics = 0;
    items.forEach(function (it) { if (!it._redo) (it.more || []).forEach(function (m) { if (m._new) pics++; }); });
    var before = {}; try { JSON.parse(remoteJson).items.forEach(function (it) { before[HRShare.idOf(it)] = 1; }); } catch (e) {}
    var gone = Object.keys(before).filter(function (k) { return !items.some(function (it) { return HRShare.idOf(it) === k; }); }).length;
    if (fresh) parts.push(fresh + (fresh > 1 ? ' novos' : ' novo'));
    if (redo) parts.push('imagens trocadas em ' + redo + (redo > 1 ? ' trabalhos' : ' trabalho'));
    if (gone) parts.push(gone + (gone > 1 ? ' apagados' : ' apagado'));
    if (pics) parts.push(pics + (pics > 1 ? ' fotos extras novas' : ' foto extra nova'));
    if (goneExtras) parts.push(goneExtras + (goneExtras > 1 ? ' fotos extras apagadas' : ' foto extra apagada'));
    var was = {}; try { JSON.parse(remoteJson).items.forEach(function (x) { was[HRShare.idOf(x)] = x; }); } catch (e) {}
    var dated = 0, tagged = 0;
    items.forEach(function (it) {
      var w = was[HRShare.idOf(it)]; if (!w || it._new) return;
      if ((dateOf(w) || '') !== (dateOf(it) || '')) dated++;
      if (JSON.stringify(tagsOf(w.tags)) !== JSON.stringify(tagsOf(it.tags))) tagged++;
    });
    if (dated) parts.push('data alterada em ' + dated + (dated > 1 ? ' trabalhos' : ' trabalho'));
    var logged = 0;
    items.forEach(function (it) { var w = was[HRShare.idOf(it)]; if (w && !it._new && JSON.stringify(cleanBlocks(it.blocks)) !== JSON.stringify(w.blocks || [])) logged++; });
    if (logged) parts.push('devlog alterado em ' + logged + (logged > 1 ? ' trabalhos' : ' trabalho'));
    if (tagged) parts.push('tags alteradas em ' + tagged + (tagged > 1 ? ' trabalhos' : ' trabalho'));
    var catsBefore = ''; try { catsBefore = JSON.stringify(JSON.parse(remoteJson).categories); } catch (e) {}
    if (JSON.stringify(cleanCats(cats)) !== catsBefore) parts.push('categorias alteradas');
    var origBefore = {}; try { JSON.parse(remoteJson).items.forEach(function (it) { origBefore[it.src] = JSON.stringify(it.orig || null); (it.more || []).forEach(function (m) { origBefore[m.src] = JSON.stringify(m.orig || null); }); (it.blocks || []).forEach(function (b) { (b.pics || []).forEach(function (m) { origBefore[m.src] = JSON.stringify(m.orig || null); }); }); }); } catch (e) {}
    var reg = 0; entries().forEach(function (x) { if (!x.e._new && origBefore[x.e.src] !== undefined && origBefore[x.e.src] !== JSON.stringify(origOf(x.e.orig))) reg++; });
    if (reg) parts.push('registro do original em ' + reg + (reg > 1 ? ' imagens' : ' imagem'));
    var gNow = cleanGames(games).map(function (g) { return g.lugar; });
    var gIn = gNow.filter(function (x) { return gamesBefore.indexOf(x) < 0; }).length, gOut = gamesBefore.filter(function (x) { return gNow.indexOf(x) < 0; }).length;
    if (gIn) parts.push(gIn + (gIn > 1 ? ' jogos novos' : ' jogo novo'));
    if (gOut) parts.push(gOut + (gOut > 1 ? ' jogos tirados' : ' jogo tirado'));
    var gWas = {}; try { JSON.parse(remoteGames).jogos.forEach(function (g) { gWas[g.lugar] = g; }); } catch (e) {}
    var gPeak = 0, gChk = 0;
    cleanGames(games).forEach(function (g) { var w = gWas[g.lugar]; if (!w) return; if ((w.pico || 0) !== (g.pico || 0)) gPeak++; else if ((w.conferido || '') !== (g.conferido || '')) gChk++; });
    if (gPeak) parts.push('pico alterado em ' + gPeak + (gPeak > 1 ? ' jogos' : ' jogo'));
    if (gChk) parts.push('pico conferido em ' + gChk + (gChk > 1 ? ' jogos' : ' jogo'));
    if (!gIn && !gOut && !gPeak && !gChk && gamesJson() !== remoteGames) parts.push('jogos alterados');
    if (icon) parts.push('ícone do site novo');
    if (!parts.length) parts.push('textos, categorias, fotos ou ordem alterados');
    return parts.join(', ');
  }
  function refresh() {
    var changed = dirty();
    publishBtn.disabled = busy || pending > 0 || !changed; discardBtn.disabled = busy || pending > 0 || !changed;
    if (busy) return;
    meterEl.hidden = true;
    if (pending) { stateEl.className = 'bar__state'; stateEl.textContent = 'Preparando os arquivos... O Publicar fica liberado quando terminar.'; return; }
    if (note) { stateEl.className = 'bar__state ' + note.kind; stateEl.textContent = note.text; return; }
    stateEl.className = 'bar__state';
    stateEl.textContent = changed ? 'Ainda não publicado: ' + summary() + '.' : (items.length ? 'Tudo publicado.' : 'Portfólio vazio.');
  }
  function progress(text, part) { stateEl.className = 'bar__state'; stateEl.textContent = text; meterEl.hidden = false; meterFill.style.width = Math.round(part * 100) + '%'; }

  // ---------- Publicar: um commit só ----------
  function message() {
    var s = summary();
    return 'Portfólio: ' + s + ' (pelo painel)';
  }
  function utf8(b64) {          // o conteúdo de um arquivo que a API do GitHub devolve (base64) em texto
    var bin = atob(String(b64).replace(/\s/g, '')), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(u);
  }
  // job: o que foi decidido no clique em Publicar (o texto de portfolio.json, os arquivos novos, os que saem e a mensagem)
  function commit(job, attempt) {
    var head;
    // a conferência vale para cada tentativa: o portfólio no commit em que este vai entrar tem de ser o que o painel conhece
    return current().then(function (sha) {
      head = sha;
      return gh('GET', '/git/commits/' + head);
    }).then(function (c) {
      // a lista dos trabalhos em texto dentro do index.html desta mesma versão (ver admin/share.js); se der errado, publica sem ela
      return gh('GET', '/contents/index.html?ref=' + head).then(function (f) {
        var html = f && f.encoding === 'base64' ? utf8(f.content) : null, page = html ? HRShare.inPage(html, job.data) : null;
        if (html && job.stamps) page = stampIcons(page || html, job.stamps);       // o ícone novo: os endereços dele com o carimbo novo
        return { c: c, page: page };
      }, function () { return { c: c, page: null }; });
    }).then(function (got) {
      var c = got.c, tree = [{ path: 'portfolio.json', mode: '100644', type: 'blob', content: job.body }];
      if (got.page) tree.push({ path: 'index.html', mode: '100644', type: 'blob', content: got.page });
      (job.pages || []).forEach(function (pg) { tree.push({ path: pg.path, mode: '100644', type: 'blob', content: pg.content }); });   // as páginas de prévia (w/), o llms.txt e o sitemap
      job.files.forEach(function (f) { tree.push({ path: f.path, mode: '100644', type: 'blob', sha: f.sha }); });
      job.gone.forEach(function (p) { tree.push({ path: p, mode: '100644', type: 'blob', sha: null }); });   // sha nulo = apagar o arquivo
      return gh('POST', '/git/trees', { base_tree: c.tree.sha, tree: tree });
    }).then(function (t) {
      return gh('POST', '/git/commits', { message: job.message, tree: t.sha, parents: [head] });
    }).then(function (c) {
      return gh('PATCH', '/git/refs/heads/' + BRANCH, { sha: c.sha, force: false });
    }).catch(function (err) {
      // a branch andou enquanto publicávamos (outro commit entrou): refaz o commit em cima da versão nova (se o portfólio nela não mudou)
      if (err.status === 422 && attempt < 3 && /fast.forward/i.test(err.message)) return commit(job, attempt + 1);
      throw err;
    });
  }
  function publish() {
    if (busy || pending || !dirty()) return;
    // Vai ao ar exatamente o que está na tela no instante do clique. O que for digitado durante o envio fica para a próxima vez.
    var catList = cleanCats(cats), list = items.map(function (it) { return clean(it, ids(catList)); });
    var job = { body: toJson(list, catList), files: [], gone: [], message: message() }, fresh = [], keep = {}, shared = {};
    // a página de prévia de cada trabalho (ver admin/share.js), refeita a cada Publicar com o nome e a descrição de agora
    job.pages = list.map(function (it) { return { path: 'w/' + HRShare.idOf(it) + '.html', content: HRShare.page(it) }; });
    // e o que os buscadores e as IAs leem sem JavaScript (ver admin/share.js): o llms.txt, o sitemap e, no commit, o index.html
    job.data = { categories: catList, items: list };
    job.pages.push({ path: 'llms.txt', content: HRShare.llms(job.data) }, { path: 'sitemap.xml', content: HRShare.sitemap(job.data, today()) });
    // o ícone do site novo (ver "O ícone do site"): os três arquivos, no mesmo commit
    var sentIcon = icon;
    if (sentIcon) {
      job.files.push({ path: ICON.small, blob: sentIcon.small }, { path: ICON.home, blob: sentIcon.home });
      job.pages.push({ path: ICON.svg, content: sentIcon.svg });
      job.stamps = sentIcon.stamps;
    }
    var was = removed.slice(), extras = goneExtras, sent = 0, chain, walled = [];
    items.forEach(function (it) {
      if (it._new || it._redo) fresh.push(it);
      (it._files || []).forEach(function (f) { job.files.push(f); });
      (it.more || []).forEach(function (m) { if (m._new) fresh.push(m); (m._files || []).forEach(function (f) { job.files.push(f); }); });
      (Array.isArray(it.blocks) ? it.blocks : []).forEach(function (b) {          // o devlog: as fotos e o vídeo novos
        (b.t === 'img' ? b.pics || [] : [b]).forEach(function (m) { if (m._new) { fresh.push(m); (m._files || []).forEach(function (f) { job.files.push(f); }); } });
      });
    });
    // só apaga o arquivo que nenhum trabalho da lista nova usa (o mesmo arquivo pode estar em dois trabalhos, se a lista foi editada à mão)
    list.forEach(function (it) {
      [it.src, it.thumb, it.poster, it.wall].forEach(function (p) { keep[p] = 1; });
      (it.more || []).forEach(function (m) { keep[m.src] = keep[m.thumb] = 1; });
      (it.blocks || []).forEach(function (b) { (b.pics || []).forEach(function (m) { keep[m.src] = keep[m.thumb] = 1; }); if (b.t === 'video') keep[b.src] = keep[b.poster] = 1; });
    });
    job.gone = removed.filter(function (p) { return !keep[p]; });
    // os jogos (ver "Os jogos"): a lista nova, quando mudou, e a capa de cada jogo que saiu dela
    var gamesBody = gamesJson(), gamesSent = gamesBody !== remoteGames, gamesNow = cleanGames(games), gamesIds = gamesNow.map(function (g) { return g.lugar; }), capasOut = [];
    if (gamesSent) {
      job.pages.push({ path: GAMES, content: gamesBody });
      gamesBefore.forEach(function (id) { if (gamesIds.indexOf(id) < 0) capasOut.push(capaOf(id)); });
    }
    busy = true; note = null; refresh();
    progress('Conferindo a versão que está no site...', 0.03);
    // 1. alguém mudou o portfólio por outro aparelho depois que este painel abriu? Então nem envia os arquivos (o commit confere de novo)
    chain = current();
    // 1b. as prévias dos links (w/): o que já existe lá; a imagem dos trabalhos que ainda não têm (os de antes das prévias);
    //     e, dos arquivos a apagar em w/, só os que existem
    chain = chain.then(function () {
      return gh('GET', '/contents/w?ref=' + BRANCH).then(function (list) { (Array.isArray(list) ? list : []).forEach(function (f) { shared[f.path] = 1; }); }, function (err) { if (err.status !== 404) throw err; });
    }).then(function () {
      var ready = {}; job.files.forEach(function (f) { ready[f.path] = 1; });
      job.gone = job.gone.filter(function (p) { return p.indexOf('w/') !== 0 || shared[p]; });
      var need = list.filter(function (it) { var p = 'w/' + HRShare.idOf(it) + '.jpg'; return !ready[p] && !shared[p] && (it.type === 'image' || (it.type === 'video' && it.poster)); });
      return need.reduce(function (c, it, n) {
        return c.then(function () {
          progress('Preparando a prévia do link ' + (n + 1) + ' de ' + need.length + '...', 0.04);
          return ogFrom(RAW + (it.type === 'video' ? it.poster : it.src)).then(function (blob) { if (blob) job.files.push({ path: 'w/' + HRShare.idOf(it) + '.jpg', blob: blob }); }, function () {});   // sem a imagem, a prévia sai só com o texto
        });
      }, Promise.resolve());
    });
    // 1b'. as capas dos jogos que saíram da lista: só as que existem (apagar um arquivo que não está lá faria o commit falhar)
    chain = chain.then(function () {
      if (!capasOut.length) return;
      return gh('GET', '/contents/img?ref=' + BRANCH).then(function (list) {
        var have = {}; (Array.isArray(list) ? list : []).forEach(function (f) { have[f.path] = 1; });
        capasOut.forEach(function (p) { if (have[p]) job.gone.push(p); });
      }, function () {});        // sem a lista da pasta, a capa fica (o site não mostra jogo que saiu da lista)
    });
    // 1c. a versão da parede (ver WALL_SHORT) dos trabalhos de antes dela: sai da miniatura (ou da capa do vídeo) que já está
    //     no site e entra neste mesmo Publicar (o portfolio.json é refeito com ela). Se o Publicar falhar, ela fica guardada no
    //     trabalho (_files) e vai na próxima tentativa; se a miniatura já é pequena, nada (e não tenta de novo nesta sessão).
    chain = chain.then(function () {
      var need = [];
      list.forEach(function (it, n) {
        var live = items[n], from = it.type === 'image' ? it.thumb : it.type === 'video' ? it.poster : '';
        if (!it.wall && mine(from) && live && !live._wallTried) need.push({ n: n, live: live, from: from });
      });
      return need.reduce(function (c, x, n) {
        return c.then(function () {
          progress('Preparando a versão da parede ' + (n + 1) + ' de ' + need.length + '...', 0.045);
          return wallFrom(RAW + x.from).then(function (blob) {
            x.live._wallTried = true;
            if (!blob) return;
            var f = { path: x.from.replace(/(-mini|-capa)?\.[a-z0-9]+$/i, '') + '-parede' + ext(blob), blob: blob };
            // no lugar em que clean() põe o campo (depois da miniatura e da capa do vídeo): o portfolio.json publicado tem de
            // ser igual ao que o painel monta, senão ele acha que ainda falta publicar
            var o = list[x.n], w = {}; Object.keys(o).forEach(function (k) { w[k] = o[k]; if (k === (o.poster ? 'poster' : 'thumb')) w.wall = f.path; });
            list[x.n] = w; x.live.wall = f.path; keep[f.path] = 1;
            x.live._files = (x.live._files || []).concat(f); walled.push(x.live);
            job.files.push(f);
          }, function () { x.live._wallTried = true; });       // sem ela, a parede usa a miniatura, como antes
        });
      }, Promise.resolve()).then(function () { if (walled.length) job.body = toJson(list, catList); });
    });
    // 2. envia cada arquivo novo (o que já subiu numa tentativa anterior não sobe de novo)
    chain = chain.then(function () {
      return job.files.reduce(function (c, f, i) {
        return c.then(function () {
          progress('Enviando arquivo ' + (i + 1) + ' de ' + job.files.length + ' (' + mb(f.blob.size) + ')...', 0.05 + 0.8 * sent / Math.max(1, job.files.length));
          if (f.sha) { sent++; return; }
          return base64(f.blob).then(function (data) { return gh('POST', '/git/blobs', { content: data, encoding: 'base64' }); }).then(function (res) { f.sha = res.sha; sent++; });
        });
      }, Promise.resolve());
    });
    // 3. grava tudo de uma vez
    chain.then(function () {
      progress('Gravando no site...', 0.9);
      return commit(job, 0);
    }).then(function () {
      // publicado o que estava no clique: só isso deixa de ser novo
      fresh.forEach(function (x) { x._new = false; x._redo = false; x._files = null; });
      walled.forEach(function (x) { if (!x._new && !x._redo) x._files = null; });
      removed = removed.filter(function (p) { return was.indexOf(p) < 0; }); goneExtras -= extras;
      remoteJson = job.body; remoteRaw = job.body; busy = false;
      if (gamesSent) { remoteGames = gamesBody; gamesBefore = gamesIds; }
      if (sentIcon) iconSent(sentIcon);
      note = { kind: 'is-ok', text: 'Publicado. O site mostra as mudanças em 1 a 2 minutos.' + (dirty() ? ' O que você mudou durante o envio ainda falta publicar.' : '') };
      render();
      // um jogo novo só aparece no site quando a atualização busca os números dele no Roblox: pede ela agora (ver "Os jogos")
      var waiting = gamesSent ? gamesNow.filter(function (g) { var s = gameStats[g.lugar]; return !s || !(s.visitas > 0); }) : [];
      if (waiting.length) askNumbers(waiting.length, !!note && /falta publicar/.test(note.text));
      if (fresh.length) setTimeout(function () { checkAll(); }, 100000);     // as imagens novas, já no site

    }, function (err) {
      busy = false;
      note = { kind: 'is-bad', text: err.changed ? 'O portfólio foi alterado por outro aparelho depois que você abriu o painel. Recarregue a página para ver a versão atual antes de publicar.' : explain(err) + ' Nada foi perdido: é só tentar de novo.' };
      refresh();
    });
  }
  publishBtn.addEventListener('click', publish);
  discardBtn.addEventListener('click', function () {
    if (busy || pending || !window.confirm('Descartar tudo o que ainda não foi publicado?')) return;
    busy = true; refresh();              // enquanto a lista publicada não chega, nada entra (seria jogado fora)
    stateEl.className = 'bar__state'; stateEl.textContent = 'Buscando a versão publicada...';
    load().then(function () { busy = false; refresh(); }, function (err) { busy = false; note = { kind: 'is-bad', text: explain(err) }; refresh(); });
  });
  window.addEventListener('beforeunload', function (e) { if (token && (dirty() || propDirty() || propBusy)) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- Começo ----------
  var saved = null; try { saved = localStorage.getItem(KEY) || sessionStorage.getItem(KEY); } catch (e) {}
  if (!saved) show(false);
  else {
    waitEl.hidden = false;
    enter(saved).catch(function (err) {
      token = null; show(false);
      if (err.status === 401 || err.wide) forget();     // chave vencida, apagada ou de um tipo que o painel não aceita: não fica guardada
      loginMsg.className = 'msg'; loginMsg.textContent = err.status === 401 ? 'A chave guardada neste navegador venceu ou foi apagada. Entre com uma chave nova.' : explain(err);
      if (err.wide) howEl.open = true;
    });
  }
})();
