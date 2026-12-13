// ===== A página: portfólio, visualizador, loja, contato e o botão do dono =====
// Cada bloco só age se o elemento dele existir na página.
(function () {
  'use strict';
  // ---------- No Worker: as fotos da parede no tamanho do cartão (ver wallPic) ----------
  // Recebe { id, url, w, tall }: baixa a foto, recorta o meio na proporção do cartão (altura = largura x tall, o mesmo
  // recorte do object-fit: cover) e reduz para w pixels de largura, em passos de metade (cada passo junta 2 x 2 pixels:
  // a redução mais limpa, igual em todos os navegadores; uma redução grande de uma vez perde detalhe ou serrilha).
  // Devolve a cópia sem perda (PNG; o WebP com perda guarda a cor em resolução menor) ou, quando a foto já é quase do
  // tamanho do cartão, a própria foto baixada (same: a parede usa ela como é, sem baixar de novo); fail: não deu para baixar
  // a foto (a parede tenta a miniatura). No máximo 3 de uma vez (cada foto aberta ocupa uns 6 MB até ser reduzida).
  if (typeof document === 'undefined') {
    var queue = [], busy = 0;
    var shrink = function (m) {
      busy++;
      var got = null;
      fetch(m.url).then(function (r) { return r.ok ? r.blob() : Promise.reject(new Error('http')); })
        .then(function (b) { got = b; return createImageBitmap(b); })
        .then(function (big) {
          var w = big.width, h = big.height, k = m.tall, sw = w, sh = Math.round(w * k);
          if (sh > h) { sh = h; sw = Math.round(h / k); }
          var tw = Math.min(m.w, sw), th = Math.max(1, Math.round(tw * k));
          if (tw >= sw * 0.85) { big.close(); return { same: got }; }   // já é quase do tamanho do cartão: fica a foto
          var src = big, x = Math.round((w - sw) / 2), y = Math.round((h - sh) / 2), cw = sw, ch = sh, c, g;
          // willReadFrequently: o canvas fica no processador, e não na placa de vídeo; a redução sai igual em qualquer placa
          // (e a cópia é lida de volta sem passar por ela)
          var step = function (nw, nh) {
            c = new OffscreenCanvas(nw, nh); g = c.getContext('2d', { willReadFrequently: true });
            g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
            g.drawImage(src, x, y, cw, ch, 0, 0, nw, nh);
            src = c; x = 0; y = 0; cw = nw; ch = nh;
          };
          while (cw / 2 >= tw) step(Math.round(cw / 2), Math.round(ch / 2));
          if (cw !== tw) step(tw, th);
          big.close();
          return c.convertToBlob({ type: 'image/png' });
        })
        .then(function (blob) { self.postMessage(blob && blob.same ? { id: m.id, blob: blob.same, same: true } : { id: m.id, blob: blob || null }); }, function () { self.postMessage({ id: m.id, blob: null, fail: true }); })
        .then(function () { busy--; pump(); });
    };
    var pump = function () { while (busy < 3 && queue.length) shrink(queue.shift()); };
    self.onmessage = function (e) { queue.push(e.data); pump(); };
    return;
  }
  var me = document.currentScript && document.currentScript.src;
  var root = document.documentElement;

  // ---------- Portfólio: imagens e vídeos de portfolio.json ----------
  // Os trabalhos ficam agrupados por área: um cartão por área (Environments, 3D...), cada um com o nome na cor dela e uma
  // pilha de fotos daquela área. Um trabalho pode ter até quatro imagens: no visualizador, uma tira com as miniaturas leva
  // direto a cada uma, e as setas andam pelos trabalhos da área. Cada trabalho tem um link próprio, que abre a página
  // direto nele.
  var list = document.querySelector('.media'), box = document.querySelector('.lightbox');
  if (list && box) portfolio();
  function portfolio() {
    var boxStage = box.querySelector('.lightbox__stage'), boxDesc = box.querySelector('.lightbox__desc'), strip = box.querySelector('.lightbox__strip');
    var boxName = box.querySelector('.lightbox__name'), boxCount = box.querySelector('.lightbox__count'), shown = -1;
    var gone = document.querySelector('.work__gone');
    var share = box.querySelector('.lightbox__share'), shareText = share && share.querySelector('span'), boxSaid = box.querySelector('.lightbox__said');
    var boxDate = box.querySelector('.lightbox__date'), boxTags = box.querySelector('.lightbox__tags');
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // as categorias de quando portfolio.json ainda não tem as dele (as mesmas chaves que os trabalhos antigos usam)
    var DEFAULT_CATS = [
      { id: 'map', en: 'Environments', pt: 'Environments' }, { id: 'build', en: 'Builds', pt: 'Construções' }, { id: 'model', en: '3D', pt: '3D' }, { id: 'ugc', en: 'UGC', pt: 'UGC' },
      { id: 'texture', en: 'Textures', pt: 'Textures' }, { id: 'lighting', en: 'VFX', pt: 'VFX' },
      { id: 'script', en: 'Systems', pt: 'Systems' }, { id: 'ui', en: 'UI/UX', pt: 'UI/UX' }, { id: 'design', en: 'Design', pt: 'Design' }, { id: 'gfx', en: 'GFX', pt: 'GFX' },
      { id: 'game', en: 'Experiences', pt: 'Experiences' }, { id: 'ai', en: 'AI Engineering', pt: 'AI Engineering' }
    ];
    var items = null, cats = DEFAULT_CATS, shownItems = [], slides = [];
    function pt() { return document.documentElement.lang === 'pt-BR'; }
    function two(n) { return (n < 10 ? '0' : '') + n; }
    // Vídeo do YouTube: o item guarda o link; daqui sai o código de 11 letras que identifica o vídeo
    function ytId(url) { var m = /(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live)\/)([A-Za-z0-9_-]{11})/.exec(String(url || '')); return m ? m[1] : ''; }
    function title(item) { return pt() && item.title_pt ? item.title_pt : (item.title || ''); }
    function desc(item) { return pt() && item.desc_pt ? item.desc_pt : (item.desc || ''); }
    function catOf(item) { for (var i = 0; i < cats.length; i++) if (cats[i].id === item.kind) return cats[i]; return null; }
    function catName(c) { return c ? (pt() ? c.pt : c.en) || c.pt || c.en : ''; }
    // descrição da imagem para quem não a vê: "alt" e "alt_pt" em portfolio.json; sem eles, a descrição ou o título
    // a descrição da imagem para quem não vê: a escrita para isso; senão a descrição do trabalho, se for curta; senão o título
    function alt(item) { var d = desc(item); return (pt() && item.alt_pt ? item.alt_pt : item.alt) || (d.length <= 240 ? d : '') || title(item); }
    // texto longo (ou com quebras de linha): no site, alinhado à esquerda, como um parágrafo; centralizado, cansava
    function longText(t, n) { return t.length > n || t.indexOf('\n') >= 0; }
    // as fotos extras (o painel deixa até 11, então são até 12 imagens na galeria de cada trabalho)
    function extras(item) { return Array.isArray(item.more) ? item.more.filter(function (m) { return m && typeof m.src === 'string'; }).slice(0, 11) : []; }
    // a lista de categorias de portfolio.json, só com o que é válido
    function readCats(d) {
      var ok = d && Array.isArray(d.categories) ? d.categories.filter(function (c) { return c && typeof c.id === 'string' && /^[a-z0-9-]{1,32}$/.test(c.id) && (typeof c.pt === 'string' || typeof c.en === 'string'); }) : null;
      return ok && ok.length ? ok.map(function (c) { return { id: c.id, pt: String(c.pt || c.en).slice(0, 40), en: String(c.en || c.pt).slice(0, 40) }; }) : DEFAULT_CATS;
    }
    // Cada foto vira um quadro do visualizador, na ordem: a principal de cada trabalho (dos que estão na grade) e logo
    // depois as fotos extras dele
    function build() {
      slides = [];
      shownItems.forEach(function (item, n) {
        var more = extras(item);
        slides.push({ item: item, n: n, k: 0, of: more.length + 1, media: item });
        more.forEach(function (m, k) { slides.push({ item: item, n: n, k: k + 1, of: more.length + 1, media: { type: 'image', src: m.src, thumb: m.thumb, orig: m.orig, pano: !!m.pano } }); });
      });
    }
    // Uma imagem 360° (o painel marca "pano": a imagem equirretangular, 2 por 1; a miniatura dela é a vista da frente): no
    // visualizador ela abre como vista 360° (js/pano.js), e o cartão fica sempre com a miniatura (a imagem 360° inteira é
    // distorcida e pesada). has3d: o trabalho tem alguma imagem 360° (a etiqueta 3D).
    function isPano(m) { return !!(m && m.pano && m.type !== 'video' && m.type !== 'youtube'); }
    function has3d(item) { return isPano(item) || extras(item).some(function (m) { return m.pano; }) || blocksOf(item).some(function (b) { return b.t === 'img' && b.pics.some(function (m) { return m && m.pano; }); }); }
    function cover(item) { return item.type === 'youtube' && !item.poster ? 'https://i.ytimg.com/vi/' + ytId(item.src) + '/hqdefault.jpg' : item.thumb || item.poster || item.src; }

    // ---------- O link de cada trabalho ----------
    // henriquerocha.dev.br/#<título>-<chave>. A chave é o código único que o painel põe no nome de cada arquivo enviado
    // (o "mwwf0k8c0" de media/1-taverna-capa-mwwf0k8c0.webp) ou o código do vídeo do YouTube; o título vem antes só para o
    // link ser legível. Se o título mudar, o link antigo continua valendo pela chave; se a capa for trocada, pelo título.
    function slugOf(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, ''); }
    // "media/x.webp" vira "/media/x.webp" (um endereço completo ou que já começa na raiz fica como está)
    function rooted(p) { return typeof p === 'string' && p && !/^([a-z][a-z0-9+.-]*:|\/)/i.test(p) ? '/' + p : p; }
    function fromRoot(it) {
      ['src', 'thumb', 'poster', 'wall'].forEach(function (k) { if (typeof it[k] === 'string') it[k] = rooted(it[k]); });
      if (Array.isArray(it.more)) it.more.forEach(function (m) { if (m && typeof m === 'object') { m.src = rooted(m.src); if (m.thumb) m.thumb = rooted(m.thumb); } });
      if (Array.isArray(it.blocks)) it.blocks.forEach(function (b) {
        if (!b || typeof b !== 'object') return;
        if (Array.isArray(b.pics)) b.pics.forEach(function (m) { if (m && typeof m === 'object') { m.src = rooted(m.src); if (m.thumb) m.thumb = rooted(m.thumb); } });
        if (b.t === 'video' && b.type !== 'youtube') { b.src = rooted(b.src); if (b.poster) b.poster = rooted(b.poster); }
      });
      return it;
    }
    function keyOf(item) {
      if (typeof item.id === 'string' && /^[A-Za-z0-9_-]{4,40}$/.test(item.id)) return item.id;     // o painel grava (trocar as imagens não muda)
      if (item.type === 'youtube' && ytId(item.src)) return ytId(item.src);
      var name = item.src.split(/[?#]/)[0].split('/').pop().replace(/\.[^.]+$/, ''), m = /-([0-9a-z]{6,})$/.exec(name);
      if (m) return m[1];
      var path = item.src.replace(/^\//, '');
      for (var h = 0, i = 0; i < path.length; i++) h = (Math.imul(h, 31) + path.charCodeAt(i)) | 0;   // arquivo com outro nome: um código tirado do caminho (como está em portfolio.json)
      return (h >>> 0).toString(36);
    }
    function linkOf(item) { var s = slugOf(item.title_pt || item.title), k = keyOf(item); return s ? s + '-' + k : k; }
    function findLink(h) {
      if (!items) return null;
      var i, k, a, b;
      for (i = 0; i < items.length; i++) if (linkOf(items[i]) === h) return items[i];
      for (i = 0; i < items.length; i++) { k = keyOf(items[i]); if (h === k || h.slice(-k.length - 1) === '-' + k) return items[i]; }
      for (i = 0; i < items.length; i++) { a = slugOf(items[i].title_pt); b = slugOf(items[i].title); if ((a && h.indexOf(a + '-') === 0) || (b && h.indexOf(b + '-') === 0)) return items[i]; }
      return null;
    }
    // A data de cada trabalho (o campo "date" de portfolio.json, AAAA-MM-DD): o dono escolhe no painel (para um trabalho
    // antigo, a data em que ele foi feito; para um novo, o painel põe o dia do envio). Aparece no cartão do trabalho e no
    // visualizador só com o mês e o ano: "dez 2026" em português, "Dec 2026" em inglês (o dono pediu; antes, com o dia,
    // "Dec 2, 2026"). O dia continua no arquivo, só para a ordem dos trabalhos do mesmo mês. monthOf dá o "AAAA-MM" do
    // datetime, a mesma precisão do texto.
    var MONTHS = { pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };
    function dateText(item) {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(item.date || ''), mo = m ? +m[2] : 0, d = m ? +m[3] : 0;
      if (!m || mo < 1 || mo > 12 || d < 1 || d > 31) return '';
      return (pt() ? MONTHS.pt : MONTHS.en)[mo - 1] + ' ' + m[1];
    }
    function monthOf(item) { return dateText(item) ? item.date.slice(0, 7) : ''; }
    // A ordem do site é a do mês de cada trabalho, do mais novo para o mais velho (no mesmo mês, a ordem do painel), em
    // todo lugar: a grade de cada área, a parede, o visualizador e o próximo trabalho. (Até 13/12/2026, pelo dia: o dono
    // tirou o dia dos trabalhos, e o painel escolhe só o mês e o ano.) Sem data no arquivo, vale a do código
    // no nome do arquivo (a hora do envio em base 36: o painel faz a mesma conta, em fileDay); sem nenhuma, fica na frente,
    // como no painel. Antes valia a ordem da lista do painel, que é a do envio.
    function dayOf(item) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(item.date || '')) return item.date;
      if (item.type === 'youtube') return '';
      var name = String(item.src || '').split(/[?#]/)[0].split('/').pop().replace(/\.[^.]+$/, ''), m = /-([0-9a-z]{9,})$/.exec(name), t = m ? parseInt(m[1].slice(0, 8), 36) : NaN;
      if (!(t > Date.UTC(2024, 0, 1) && t < Date.now() + 864e5)) return '';
      var d = new Date(t); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);     // no dia de quem vê, como o painel
    }
    function byDate(list) {
      return list.map(function (it, i) { return { it: it, i: i, d: (dayOf(it) || '9999-12-31').slice(0, 7) }; })
        .sort(function (a, b) { return a.d === b.d ? a.i - b.i : a.d < b.d ? 1 : -1; }).map(function (x) { return x.it; });
    }
    // As tags de cada trabalho ("low poly", "cartoon"...): o dono escreve no painel, do jeito que quiser (até 6, de até 24
    // letras); o site mostra como vieram, no cartão do trabalho e no visualizador.
    function tagsOf(item) {
      var seen = {};
      return (Array.isArray(item.tags) ? item.tags : []).map(function (t) { return typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, 24) : ''; })
        .filter(function (t) { var k = t.toLowerCase(); if (!t || seen[k]) return false; seen[k] = 1; return true; }).slice(0, 6);
    }

    // ---------- Imagem nítida no cartão ----------
    // A grade usa a miniatura (leve), mas o cartão é em pé e recorta a imagem: numa foto larga, a miniatura tem pouca
    // altura, e numa tela de alta densidade (celular, notebook a 125 ou 150%) cada pixel dela vira dois ou três. Reduzir
    // só um pouco também borra (a miniatura antiga da Taverna, 505 px para um cartão de 472, saía uns 20% mais mole que a
    // imagem inteira num PC a 100%). Então a miniatura só fica quando tem folga: pelo menos 1,33 pixel dela para cada
    // pixel da tela. Senão, a imagem inteira é baixada por trás e entra no lugar só depois de pronta (sem piscar).
    var sharpList = [];
    // o: o registro do original (orig), para a conta de preferFull; onFull: avisa quando a imagem inteira entrou
    function sharp(im, full, o, onFull) {
      if (!full || full === im.getAttribute('src') && !im.dataset.src) return;
      var item = { im: im, full: full, o: o, onFull: onFull, done: false };
      sharpList.push(item);
      im.addEventListener('load', function () { check(item); });
      if (im.complete && im.naturalWidth) check(item);
    }
    function check(it) {
      var im = it.im;
      if (it.done || !im.naturalWidth || !im.isConnected) return;
      var r = im.getBoundingClientRect();
      if (!r.width || !r.height) return;
      // o recorte (cover), em pixels da tela; ampliada com pinça, a página precisa de mais pixels (ver js/pixels.js)
      var k = Math.max(r.width / im.naturalWidth, r.height / im.naturalHeight) * (window.devicePixelRatio || 1) * (window.HRPixels ? HRPixels.pinch() : 1);
      // No computador (monitor 4K a 150 ou 200% inclusive), a miniatura só fica com folga; senão entra a imagem inteira. No
      // celular, os pixels são miúdos e a internet pode ser fraca: basta a miniatura não ser esticada demais.
      if (k <= (coarse ? 1.5 : 0.75)) return;
      it.done = true;
      var hi = new Image();
      hi.decoding = 'async'; hi.src = it.full;
      (hi.decode ? hi.decode() : new Promise(function (ok, no) { hi.onload = ok; hi.onerror = no; })).then(function () { if (im.isConnected) im.src = it.full; if (it.onFull) it.onFull(); }, function () {});
    }
    var sharpTimer = 0;
    function recheck() {      // girar o celular, mudar o zoom (também o de pinça) ou a tela: confere de novo
      clearTimeout(sharpTimer);
      sharpTimer = setTimeout(function () { sharpList = sharpList.filter(function (it) { return it.im.isConnected; }); sharpList.forEach(check); }, 250);
    }
    window.addEventListener('resize', recheck);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', recheck);

    // ---------- A imagem inteira de cara, quando a miniatura não bastaria ----------
    // A conta de check() pode ser feita antes de baixar a miniatura: o tamanho dela sai do registro do original (orig), do
    // jeito que o painel faz (THUMB_SHORT e THUMB_LONG, em admin/admin.js: 900 px no lado menor, até 2000 no maior). Numa
    // tela de alta densidade (notebook retina, monitor a 150 ou 200%), quando a conta já diz que a miniatura ficaria
    // esticada, a capa começa pela imagem inteira: no fim, a mesma imagem de sempre, sem baixar e abrir as duas (na capa
    // do barco e na da taverna, 1,1 e 1,4 MB a menos). O reflexo no verso da dobra é a mesma imagem. A foto de baixo
    // continua a miniatura (é só o canto, e a virada troca a capa por ela na hora); nas viradas, a foto cuja imagem
    // inteira já entrou volta inteira (ready, em turn), sem baixar a miniatura dela. Roda logo depois de os cartões
    // entrarem na página (render), antes de o navegador começar a baixar as miniaturas.
    function thumbSize(o) {
      if (!o || !(o.w > 0) || !(o.h > 0)) return null;
      var f = Math.min(1, 900 / Math.min(o.w, o.h), 2000 / Math.max(o.w, o.h));
      return [o.w * f, o.h * f];
    }
    function preferFull() {
      var px = (window.devicePixelRatio || 1) * (window.HRPixels ? HRPixels.pinch() : 1), most = coarse ? 1.5 : 0.75;
      sharpList.filter(function (it) {                  // primeiro todas as medidas, depois as trocas
        var d = thumbSize(it.o), im = it.im, r;
        if (it.done || !d || im.naturalWidth || !im.isConnected) return false;
        r = im.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && Math.max(r.width / d[0], r.height / d[1]) * px > most;
      }).forEach(function (it) {
        it.done = true; it.im.src = it.full;
        if (it.onFull) it.im.addEventListener('load', function () { it.onFull(); }, { once: true });
      });
    }

    function hashNow() { try { return decodeURIComponent(location.hash.slice(1)); } catch (e) { return ''; } }
    function isSection(h) { return /^[\w-]+$/.test(h) && !!document.getElementById(h); }
    // Com um trabalho aberto, o endereço da barra é o link de prévia dele (/w/<id>, o mesmo do Compartilhar): quem copia
    // de lá e cola no Discord ou no WhatsApp vê o cartão com a foto do trabalho. Um link com "#" não daria: o que vem depois
    // do "#" não chega ao servidor, e a prévia sairia a da página inicial. Ao fechar, volta o endereço de antes (com o ?lang
    // e o #seção, se havia). Por isso os caminhos dos arquivos começam na raiz do site (ver rooted).
    var before = null;
    function onWork() { return /^\/w\/[\w-]+\/?$/.test(location.pathname); }
    function mark(item) {
      try {
        if (!onWork()) { var h = hashNow(); before = location.pathname + location.search + (h && isSection(h) ? '#' + h : ''); }
        history.replaceState(history.state, '', '/w/' + keyOf(item));
      } catch (e) {}
    }
    function unmark() {
      try {
        if (onWork()) history.replaceState(history.state, '', before || '/');
        else { var h = hashNow(); if (h && !isSection(h)) history.replaceState(history.state, '', location.pathname + location.search); }
      } catch (e) {}
    }
    // a tira de miniaturas do visualizador: as imagens do trabalho da vez, com a atual marcada
    function clearStage() {
      var c = boxStage.firstChild;
      if (c && c.hrPano) { c.hrPano.destroy(); c.hrPano = null; }
      boxStage.textContent = '';
    }
    function fillStrip(sl) {
      strip.textContent = '';
      var many = sl.of > 1;
      strip.hidden = !many; box.classList.toggle('has-strip', many);
      if (!many) return;
      var first = slides.indexOf(sl) - sl.k;
      for (var k = 0; k < sl.of; k++) (function (k) {
        var s2 = slides[first + k], md = s2 ? s2.media : null;
        if (!md) return;
        var b = document.createElement('button'), im = document.createElement('img'), src = md === s2.item ? cover(s2.item) : (md.thumb || md.src);
        var pk = isPano(md);
        b.type = 'button'; b.className = 'lightbox__thumb' + (k === sl.k ? ' is-on' : '') + (pk ? ' is-pano' : '');
        b.setAttribute('aria-label', (pt() ? 'Foto ' : 'Photo ') + (k + 1) + (pt() ? ' de ' : ' of ') + sl.of + (pk ? ' (360°)' : ''));
        if (k === sl.k) b.setAttribute('aria-current', 'true');
        im.src = src; im.alt = ''; b.appendChild(im);
        b.addEventListener('click', function () { if (k !== sl.k) open(first + k, { dir: k > sl.k ? 1 : -1 }); });
        strip.appendChild(b);
      })(k);
    }
    // ---------- Os movimentos do visualizador ----------
    // A foto sai da capa do cartão tocado e cresce até o lugar dela; ao fechar, volta para a capa do trabalho que estiver
    // aberto (se ela estiver na tela; senão, encolhe um pouco e some); ao trocar de foto, a nova desliza do lado da seta.
    // Só transform e opacity (e, no voo, um recorte que acompanha a capa), que a placa de vídeo faz sozinha. Enquanto voa,
    // a capa de origem fica escondida, para não aparecerem duas. Quem pediu menos movimento vê só a troca.
    var EASE = 'cubic-bezier(.2, .75, .2, 1)', hidden = null, closing = false;
    function coverOf(item) {         // a foto do trabalho na janela do cartão dele, se estiver na tela
      var ts = list.querySelectorAll('.acard__tile'), vh = window.innerHeight;
      for (var i = 0; i < ts.length; i++) {
        if (ts[i].hrItem !== item) continue;
        var im = ts[i].querySelector('.acard__page > img, .acard__page > video'), r = im && im.getBoundingClientRect();
        if (r && r.width && r.bottom > 0 && r.top < vh) return im;
      }
      return null;
    }
    // o voo entre a capa (a, na tela) e a foto no lugar dela (b): a foto escalada para cobrir a capa e recortada nela
    function flight(el, a, b) {
      var k = Math.max(a.width / b.width, a.height / b.height), tx = a.left + a.width / 2 - (b.left + b.width * k / 2), ty = a.top + a.height / 2 - (b.top + b.height * k / 2);
      var ix = Math.max(0, (b.width - a.width / k) / 2), iy = Math.max(0, (b.height - a.height / k) / 2), rr = (6 / k).toFixed(1);
      return [
        { transform: 'translate(' + tx.toFixed(1) + 'px, ' + ty.toFixed(1) + 'px) scale(' + k.toFixed(4) + ')', clipPath: 'inset(' + iy.toFixed(1) + 'px ' + ix.toFixed(1) + 'px round ' + rr + 'px)' },
        { transform: 'none', clipPath: 'inset(0px 0px round 6px)' }
      ];
    }
    // as imagens inteiras já pedidas (pelo mouse em cima do cartão): ao abrir, a que já chegou entra direto, sem a miniatura
    var fetched = {};
    function prefetch(url) { if (!fetched[url]) { var im = new Image(); im.decoding = 'async'; im.src = url; fetched[url] = im; } }
    function ready(url) { var im = fetched[url]; return !!(im && im.complete && im.naturalWidth); }
    function hide(im) { if (hidden && hidden !== im) hidden.style.opacity = ''; hidden = im; if (im) im.style.opacity = '0'; }
    function flyIn(el, from) {
      if (reduced || !el.animate) return;
      var b = el.getBoundingClientRect(), a = from && (from.closest('.acard__tile') || from).getBoundingClientRect();
      if (a && a.width && b.width) {
        el.style.transformOrigin = '0 0';
        el.animate(flight(el, a, b), { duration: 480, easing: EASE });
        hide(from);
      } else el.animate([{ opacity: 0, transform: 'scale(0.94)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: EASE });
    }
    function slideIn(el, dir) {
      if (reduced || !el.animate) return;
      el.animate([{ opacity: 0, transform: 'translateX(' + (dir * 46) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: EASE });
    }
    // O tamanho final da foto antes de ela carregar: com o registro do original (orig), a conta é a do CSS (a área da foto
    // e, no computador, um pixel da imagem por pixel da tela). Assim a miniatura, que já está carregada, entra no lugar e no
    // tamanho certos, o voo sai certo, e a imagem inteira troca com ela sem pular.
    function sizeTo(el, o) {
      if (!o || !(o.w > 0) || !(o.h > 0)) return false;
      var cs = getComputedStyle(boxStage), W = boxStage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      var H = boxStage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      var k = Math.min(W / o.w, H / o.h, coarse ? 1 : 1 / (window.devicePixelRatio || 1));
      el.style.width = (o.w * k).toFixed(2) + 'px'; el.style.height = (o.h * k).toFixed(2) + 'px';
      return true;
    }
    // Abre o quadro s no visualizador, com o nome, a descrição e a linha da data e da contagem embaixo. how: { from: a capa
    // de onde a foto sai } ao abrir de um cartão, ou { dir: 1 ou -1 } ao trocar de foto
    function open(s, how) {
      how = how || {};
      var sl = slides[s], item = sl.item, media = sl.media, was = box.open && !closing; shown = s;
      if (closing) { closing = false; box.classList.remove('is-closing'); }
      clearStage();
      var pano = isPano(media) && window.HRPano, el = document.createElement(pano ? 'div' : media.type === 'youtube' ? 'iframe' : media.type === 'video' ? 'video' : 'img');
      if (pano) {
        // a vista 360°: abre depois que o visualizador aparece (ela mede a caixa); a miniatura (a vista da frente) aparece
        // na hora, e a câmera começa nela
        el.className = 'pano';
        el.hrPanoOpts = { src: media.src, still: media.thumb || cover(item), label: (alt(item) || title(item)) + ' (360°)',
          hint: pt() ? 'Arraste para olhar em volta' : 'Drag to look around', loading: pt() ? 'Abrindo a vista 360°…' : 'Opening the 360° view…',
          fail: pt() ? 'Este navegador não abre a vista 360°' : 'This browser can\u2019t open the 360° view' };
      } else if (media.type === 'youtube') {      // o player do YouTube só é carregado aqui, quando o visitante abre o vídeo
        el.src = 'https://www.youtube-nocookie.com/embed/' + ytId(media.src) + '?autoplay=1&rel=0&playsinline=1';
        el.title = title(item) || 'YouTube'; el.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; el.allowFullscreen = true;
      } else if (media.type === 'video') { el.src = media.src; el.controls = true; el.autoplay = true; el.playsInline = true; }
      else {
        el.alt = alt(item) + (sl.of > 1 ? ' (' + (sl.k + 1) + '/' + sl.of + ')' : '');
        el.decoding = 'async';
        var ex = media || item, light = ex.thumb && ex.thumb !== media.src && !ready(media.src) && !(how.from && how.from.currentSrc && how.from.currentSrc.indexOf(media.src) >= 0) ? ex.thumb : null;
        // No computador, a imagem nunca é esticada além do tamanho real dela: cada pixel da imagem num pixel da tela (numa
        // tela 4K a 150%, uma imagem de 2560 px ocupa 2560 pixels da tela, e não 3840, esticada e mole). Maior que a
        // tela, ela encolhe para caber, como antes. Para ver maior, o zoom (js/zoom.js). No celular fica como era: os
        // pixels são miúdos, e uma imagem pequena ficaria minúscula.
        var natural = function () {
          if (coarse || !el.naturalWidth || el.getAttribute('src') !== media.src) return;
          var d = window.devicePixelRatio || 1;
          el.style.setProperty('--nat-w', (el.naturalWidth / d) + 'px'); el.style.setProperty('--nat-h', (el.naturalHeight / d) + 'px');
        };
        el.addEventListener('load', natural);
        el.hrSized = false;
        if (light) {
          // primeiro a miniatura (já carregada no cartão), no tamanho final; a imagem inteira entra por cima quando estiver
          // pronta, e aí o tamanho volta para o CSS (que dá o mesmo)
          el.src = light;
          var hi = new Image(); hi.decoding = 'async'; hi.src = media.src;
          (hi.decode ? hi.decode() : new Promise(function (ok, no) { hi.onload = ok; hi.onerror = no; })).then(function () {
            if (!el.isConnected) return;
            el.src = media.src;
            if (el.complete) natural();
            el.style.width = el.style.height = ''; el.hrSized = false;
          }, function () { if (el.isConnected) { el.src = media.src; el.style.width = el.style.height = ''; el.hrSized = false; } });
        } else el.src = media.src;
        el.hrOrig = ex.orig;
      }
      boxStage.appendChild(el);
      boxName.textContent = title(item);
      var said = sl.cap || desc(item);      // uma foto do devlog: a legenda dela; as da galeria: a descrição do trabalho
      boxDesc.textContent = said;
      box.classList.toggle('has-desc', !!said);
      // o número do trabalho dentro da área (só quando ela tem mais de um) e o da foto dentro do trabalho
      var where = [];
      if (shownItems.length > 1) where.push(two(sl.n + 1) + ' / ' + two(shownItems.length));
      if (sl.of > 1) where.push((pt() ? 'foto ' : 'photo ') + (sl.k + 1) + '/' + sl.of);
      boxCount.textContent = where.join('  ·  ');
      if (boxDate) { boxDate.textContent = dateText(item); if (monthOf(item)) boxDate.dateTime = monthOf(item); else boxDate.removeAttribute('datetime'); }
      if (boxTags) {
        boxTags.textContent = '';
        tagsOf(item).forEach(function (t) { var x = document.createElement('span'); x.textContent = t; boxTags.appendChild(x); });
      }
      box.classList.toggle('is-single', slides.length < 2);
      // o brilho do fundo na cor da área do trabalho
      var c0 = catOf(item) || OTHER; box.style.setProperty('--lb-rgb', rgbOf(hueOf(c0.id)));
      fillStrip(sl);
      resetShare(); mark(item);
      if (gone) gone.hidden = true;
      if (!box.open && box.showModal) { box.showModal(); root.classList.add('is-viewing'); }     // a página de trás fica parada (ver "A página de trás", embaixo)
      if (el.tagName === 'IMG' && light) el.hrSized = sizeTo(el, el.hrOrig);
      if (el.hrPanoOpts && !el.hrPano) el.hrPano = window.HRPano.open(el, el.hrPanoOpts);
      if (!was) flyIn(el, how.from);
      else slideIn(el, how.dir || 1);
    }
    // a janela mudou de tamanho com a miniatura ainda no lugar (tamanho fixo): refaz a conta
    window.addEventListener('resize', function () { var el = boxStage.firstChild; if (el && el.hrSized) el.hrSized = sizeTo(el, el.hrOrig); });
    // Anterior e próximo (botões e setas do teclado), dando a volta no fim da lista
    function step(d) { if (shown >= 0 && slides.length > 1) open((shown + d + slides.length) % slides.length, { dir: d }); }
    box.querySelector('.lightbox__prev').addEventListener('click', function () { step(-1); });
    box.querySelector('.lightbox__next').addEventListener('click', function () { step(1); });
    // as setas trocam de quadro, menos quando o foco está no vídeo (lá elas avançam e voltam o próprio vídeo)
    box.addEventListener('keydown', function (e) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || (e.target.closest && e.target.closest('video, iframe'))) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      step(e.key === 'ArrowLeft' ? -1 : 1);
      if (!box.contains(document.activeElement) || (document.activeElement.closest && document.activeElement.closest('.lightbox__strip'))) box.querySelector(e.key === 'ArrowLeft' ? '.lightbox__prev' : '.lightbox__next').focus();
    });
    // Fechar (o X, o Esc ou um toque fora): a foto volta para a capa do trabalho aberto e o resto some; só então o diálogo
    // fecha de verdade
    function close() {
      if (!box.open || closing) return;
      var el = boxStage.firstChild, item = shown >= 0 ? slides[shown].item : null;
      if (reduced || !el || !el.animate) { clearStage(); box.close(); return; }
      closing = true; box.classList.add('is-closing');
      var to = postOn() ? postTarget(shown) : item && coverOf(item), b = el.getBoundingClientRect(), a = to && (to.closest('.acard__tile') || to).getBoundingClientRect(), anim;
      if (el.tagName === 'IFRAME') el.style.visibility = 'hidden';            // o player do YouTube não voa: some na hora
      if (a && a.width && b.width && el.tagName !== 'IFRAME') {
        hide(to);
        el.style.transformOrigin = '0 0';
        anim = el.animate(flight(el, a, b).reverse(), { duration: 380, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
      } else anim = el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.94)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' });
      anim.finished.then(function () {
        if (!closing) return;            // abriu de novo no meio do caminho
        closing = false; box.classList.remove('is-closing');
        clearStage(); box.close();
      }, function () {});
    }
    box.querySelector('.lightbox__close').addEventListener('click', close);
    // A página de trás: com o visualizador aberto, ela não rola, e a barra de rolagem dela fica onde está, do começo ao fim.
    // Antes, a página ganhava overflow: hidden: no Windows a barra sumia ao abrir e só voltava depois de a foto voltar
    // para o cartão, de uma vez (o pulo na beira direita); e o próprio visualizador mostrava uma barra dele enquanto os
    // botões entravam (ver .lightbox no CSS). Agora a roda, o dedo e as teclas de rolar, dentro dele, não rolam nada (a
    // roda em cima da foto continua sendo o zoom, js/zoom.js; com Ctrl, o zoom do navegador).
    var ROLL = { PageUp: 1, PageDown: 1, Home: 1, End: 1, ArrowUp: 1, ArrowDown: 1, ' ': 1 };
    box.addEventListener('wheel', function (e) { if (!e.ctrlKey && e.cancelable) e.preventDefault(); }, { passive: false });
    box.addEventListener('touchmove', function (e) { if (e.cancelable && e.touches.length === 1) e.preventDefault(); }, { passive: false });
    box.addEventListener('keydown', function (e) {
      if (!ROLL[e.key] || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      var t = e.target && e.target.closest ? e.target : null;
      if (t && t.closest('video, iframe, input, textarea, select')) return;          // o vídeo usa as setas (volume) e o espaço
      if (e.key === ' ' && t && t.closest('button, a')) return;                      // o espaço aperta o botão
      e.preventDefault();
    });
    // um toque fora da foto (no fundo da área dela ou fora de tudo) fecha
    box.addEventListener('click', function (e) { if (e.target === box || e.target === boxStage) close(); });
    box.addEventListener('cancel', function (e) { e.preventDefault(); close(); });     // o Esc
    box.addEventListener('close', function () { root.classList.remove('is-viewing'); clearStage(); strip.textContent = ''; shown = -1; closing = false; box.classList.remove('is-closing'); hide(null); resetShare(); if (postOn()) mark(postItem); else unmark(); });

    // Compartilhar: no celular (e tablet), a folha de compartilhar do sistema (WhatsApp, Discord...); no computador, copia
    // o link e o botão mostra "Link copiado". O link vai sem o ?lang: quem recebe abre em inglês, como todo mundo, e troca para PT se quiser.
    var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches, shareTimer = 0, shareEn = shareText && (shareText.dataset.en || shareText.textContent);
    function resetShare() {
      if (!share) return;
      clearTimeout(shareTimer); share.classList.remove('is-done');
      shareText.textContent = pt() ? shareText.dataset.pt : shareEn;
    }
    if (share) share.addEventListener('click', function () {
      if (shown < 0) return;
      // o link da página de prévia do trabalho (w/<id>, ver admin/share.js): no Discord e no WhatsApp ele vira o cartão com a
      // foto e o nome; quem abre vai para o trabalho aberto no site
      var item = slides[shown].item, url = location.origin + '/w/' + keyOf(item), name = title(item);
      function done() {
        clearTimeout(shareTimer);
        share.classList.add('is-done'); shareText.textContent = pt() ? share.dataset.ptDone : share.dataset.done;
        boxSaid.textContent = shareText.textContent;
        shareTimer = setTimeout(resetShare, 1800);
      }
      function legacy() {         // navegador sem a área de transferência moderna: copia por um campo escondido
        var t = document.createElement('textarea'), ok = false;
        t.value = url; t.readOnly = true; t.className = 'visually-hidden'; box.appendChild(t); t.select();
        try { ok = document.execCommand('copy'); } catch (e) {}
        t.remove(); share.focus();
        if (ok) done(); else boxSaid.textContent = url;
      }
      function copy() { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, legacy); else legacy(); }
      if (coarse && navigator.share) navigator.share({ title: (name ? name + ' · ' : '') + 'Henrique Rocha', url: url }).catch(function (e) { if (!e || e.name !== 'AbortError') copy(); });
      else copy();
    });


    // ---------- A página do projeto (o devlog) ----------
    // O cartão de um trabalho abre a página dele, por cima do site, que rola: no alto, a barra (Voltar, a área e
    // Compartilhar), o título, a área, a data, as tags e a descrição; a galeria (até 12: foto, vista 360° ou vídeo, grande, com
    // as miniaturas embaixo); e, rolando, o devlog: os blocos que o dono monta no painel, na ordem dele (subtítulo, texto,
    // fotos com legenda, uma ou várias lado a lado, vista 360° e vídeo). No fim, o próximo trabalho da área.
    // Uma foto (da galeria ou do devlog) abre no visualizador, com o zoom; as setas dele andam pelas fotos da página; ao
    // fechar, a foto volta para o lugar dela na página. A vista 360° no meio do devlog só liga quando aparece na tela e
    // desliga quando sai (cada uma ocupa a placa de vídeo); nela, arrastar para os lados olha em volta e a roda do mouse
    // continua rolando a página (o botão do canto abre a vista no visualizador, com tudo). Os textos vêm em português e em
    // inglês (o inglês pode faltar: aí vale o português). O link do trabalho (/w/<chave>) abre esta página.
    var post = null, postIn = null, postItem = null, postEls = {}, postPanos = [], postIO = null, postGal = 0, postGalN = 1, postStage = null, postThumbs = null, postCount = null;
    function postOn() { return !!(post && post.open); }
    function tx(b) { return pt() ? (b.pt || b.en || '') : (b.en || b.pt || ''); }
    function picOk(m) { return !!(m && typeof m.src === 'string' && m.src); }
    // os blocos do devlog que valem (o painel só grava os certos; aqui, a página não quebra com um torto)
    function blocksOf(item) {
      return (Array.isArray(item.blocks) ? item.blocks : []).filter(function (b) {
        if (!b || typeof b !== 'object') return false;
        if (b.t === 'h' || b.t === 'p') return typeof (b.pt || b.en) === 'string' && !!(b.pt || b.en);
        if (b.t === 'img') return Array.isArray(b.pics) && b.pics.some(picOk);
        if (b.t === 'video') return typeof b.src === 'string' && (b.type === 'youtube' ? !!ytId(b.src) : !!b.src);
        return false;
      }).slice(0, 80);
    }
    function picsIn(b) { return b.pics.filter(picOk).slice(0, 6); }
    function mediaOf(m) { return { type: 'image', src: m.src, thumb: m.thumb, orig: m.orig, pano: !!m.pano }; }
    // os quadros do visualizador para a página: a galeria (a principal e as extras) e, depois, as fotos do devlog, na ordem
    function postSlides(item) {
      var list = [item].concat(extras(item).map(function (m) { return { type: 'image', src: m.src, thumb: m.thumb, orig: m.orig, pano: !!m.pano }; }));
      postGalN = list.length;
      var caps = [];      // a legenda de cada foto do devlog (a do bloco dela): no visualizador, ela fica no lugar da descrição
      blocksOf(item).forEach(function (b) { if (b.t === 'img') picsIn(b).forEach(function (m) { caps[list.length] = tx(b); list.push(mediaOf(m)); }); });
      return list.map(function (m, k) { return { item: item, n: 0, k: k, of: list.length, media: m, cap: caps[k] || '' }; });
    }
    function make(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
    // a foto de um quadro na página (para a volta do visualizador): só se estiver na tela
    function postTarget(s) {
      var e = postEls[s];
      if (!e || !e.isConnected) return null;
      var r = e.getBoundingClientRect();
      return r.width && r.bottom > 0 && r.top < window.innerHeight ? e : null;
    }
    function openLb(s, from) { if (slides[s]) open(s, { from: from }); }
    // a vista 360° dentro da página: liga quando aparece, desliga quando sai
    function panoBox(m, s, cap) {
      var w = make('div', 'post__pano'), box = make('div', 'pano'), big = make('button', 'post__expand');
      w.appendChild(box);
      big.type = 'button'; big.setAttribute('aria-label', pt() ? 'Abrir a vista 360° na tela inteira' : 'Open the 360° view full screen');
      big.addEventListener('click', function () { openLb(s, box); });
      w.appendChild(big);
      box.hrOpts = { src: m.src, still: m.thumb || m.src, label: (cap || title(postItem)) + ' (360°)', wheel: false,
        hint: pt() ? 'Arraste para os lados para olhar em volta' : 'Drag sideways to look around', loading: pt() ? 'Abrindo a vista 360°…' : 'Opening the 360° view…',
        fail: pt() ? 'Este navegador não abre a vista 360°' : 'This browser can\u2019t open the 360° view' };
      // antes de ligar (e depois de desligar), a vista da frente parada
      box.style.backgroundImage = 'url("' + String(m.thumb || '').replace(/["\\]/g, '') + '")';
      if (postIO) postIO.observe(box);
      postEls[s] = box;
      return w;
    }
    function panoOn(box) { if (!box.hrPano && window.HRPano) { box.hrPano = window.HRPano.open(box, box.hrOpts); postPanos.push(box); } }
    function panoOff(box) { if (box.hrPano) { box.hrPano.destroy(); box.hrPano = null; box.textContent = ''; box.className = 'pano'; postPanos = postPanos.filter(function (x) { return x !== box; }); } }
    function destroyPanos() { postPanos.slice().forEach(panoOff); if (postIO) postIO.disconnect(); }
    // um vídeo: do YouTube, a capa com o play (o player só carrega no clique); de arquivo, o vídeo com os controles
    function videoEl(v) {
      if (v.type === 'youtube') {
        var b = make('button', 'post__yt'), im = make('img');
        b.type = 'button'; b.setAttribute('aria-label', (pt() ? 'Ver o vídeo' : 'Play the video') + (title(postItem) ? ': ' + title(postItem) : ''));
        im.alt = ''; im.loading = 'lazy'; im.src = v.poster || 'https://i.ytimg.com/vi/' + ytId(v.src) + '/hqdefault.jpg';
        b.appendChild(im);
        b.addEventListener('click', function () {
          var f = make('iframe', 'post__frame');
          f.src = 'https://www.youtube-nocookie.com/embed/' + ytId(v.src) + '?autoplay=1&rel=0&playsinline=1';
          f.title = title(postItem) || 'YouTube'; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true;
          b.replaceWith(f);
        });
        return b;
      }
      var vd = make('video', 'post__video'); vd.controls = true; vd.playsInline = true; vd.preload = 'metadata'; vd.src = v.src; if (v.poster) vd.poster = v.poster;
      return vd;
    }
    // a galeria: o que está grande (foto, 360° ou vídeo) e as miniaturas embaixo
    function showGal(i) {
      var n = postGalN; i = ((i % n) + n) % n; postGal = i;
      var sl = slides[i], m = sl.media, item = sl.item;
      [].forEach.call(postStage.querySelectorAll('.pano'), panoOff);
      postStage.textContent = '';
      var holder;
      if (isPano(m) && window.HRPano) { holder = panoBox(m, i, title(item)); panoOn(holder.firstChild); }
      else if (m.type === 'video' || m.type === 'youtube') holder = videoEl({ type: m.type, src: m.src, poster: m.poster });
      else {
        holder = make('button', 'post__big'); holder.type = 'button';
        holder.setAttribute('aria-label', (pt() ? 'Abrir a foto ' : 'Open photo ') + (i + 1) + (pt() ? ' de ' : ' of ') + n + (pt() ? ' em tela cheia' : ' full screen'));
        var im = make('img'); im.alt = alt(item); im.decoding = 'async'; im.src = m === item ? cover(item) : (m.thumb || m.src);
        if (m.thumb && m.src !== im.src) sharp(im, m.src, m.orig);
        holder.appendChild(im); postEls[i] = im;
        holder.addEventListener('click', function () { openLb(i, im); });
      }
      postStage.appendChild(holder);
      if (postCount) postCount.textContent = (i + 1) + ' / ' + n;
      if (postThumbs) [].forEach.call(postThumbs.children, function (b, k) { b.classList.toggle('is-on', k === i); if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      post.classList.toggle('has-many', n > 1);
    }
    function renderPost(item, keepScroll) {
      destroyPanos(); postEls = {};
      postIO = window.IntersectionObserver ? new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) panoOn(e.target); else panoOff(e.target); }); }, { root: post, rootMargin: '120px 0px' }) : null;
      shownItems = [item]; slides = postSlides(item);
      var top = keepScroll ? post.scrollTop : 0, c0 = catOf(item) || OTHER, hue = hueOf(c0.id), g = groupOf(item);
      post.style.setProperty('--c', hue); post.style.setProperty('--c-rgb', rgbOf(hue));
      postIn.textContent = '';
      // a barra do alto (presa ao rolar)
      var bar = make('div', 'post__bar'), back = make('button', 'post__back', pt() ? 'Voltar' : 'Back'), where = make('p', 'post__where'), sh = make('button', 'post__share'), shT = make('span', '', pt() ? 'Compartilhar' : 'Share');
      back.type = 'button'; back.addEventListener('click', closePost);
      where.appendChild(make('span', 'post__dot')); where.appendChild(document.createTextNode(catName(c0)));
      sh.type = 'button'; sh.appendChild(shT); sh.addEventListener('click', function () { sharePost(item, sh, shT); });
      bar.appendChild(back); bar.appendChild(where); bar.appendChild(sh); postIn.appendChild(bar);
      // o cabeçalho: o título e, embaixo, a descrição (a abertura do trabalho) com a ficha dele ao lado, como o painel de
      // propriedades do Roblox Studio: a data, as fotos (na galeria e no devlog, e a etiqueta 3D) e as tags. Sem descrição,
      // a ficha fica numa linha só.
      var head = make('header', 'post__head'), intro = make('div', 'post__intro'), props = make('dl', 'post__props');
      head.appendChild(make('h1', 'post__title', title(item)));
      function prop(k, v) { var r = make('div', 'post__prop'), dd = make('dd'); r.appendChild(make('dt', '', k)); if (typeof v === 'string') dd.textContent = v; else dd.appendChild(v); r.appendChild(dd); props.appendChild(r); return dd; }
      if (dateText(item)) prop(pt() ? 'Data' : 'Date', dateText(item));
      var logN = slides.length - postGalN, nPics = logN ? (pt() ? postGalN + ' na galeria, ' + logN + ' no devlog' : postGalN + ' in the gallery, ' + logN + ' in the devlog') : String(postGalN);
      var picsDd = prop(pt() ? 'Fotos' : 'Photos', nPics);
      if (has3d(item)) picsDd.appendChild(make('span', 'post__3d', '3D'));
      var tags = tagsOf(item);
      if (tags.length) { var tl = make('ul', 'post__tags'); tags.forEach(function (t) { tl.appendChild(make('li', '', t)); }); prop('Tags', tl); }
      if (desc(item)) intro.appendChild(make('p', 'post__desc' + (longText(desc(item), 220) ? ' is-long' : ''), desc(item)));
      else intro.classList.add('is-bare');
      intro.appendChild(props); head.appendChild(intro);
      postIn.appendChild(head);
      // a galeria
      var gal = make('section', 'post__gallery'), prev = make('button', 'post__prev'), next = make('button', 'post__next-pic');
      gal.setAttribute('aria-label', pt() ? 'Fotos do trabalho' : 'Photos of the work');
      // a galeria na proporção da foto principal (de quadrada a 12 por 5; a 360° em 16 por 9), para ela encher o quadro;
      // uma foto de outra proporção fica inteira, com faixas; a altura não muda ao trocar de foto (o que vem embaixo não
      // pula). A largura sai dela (--gar, em css/site.css): a quadrada não passa da altura da tela e fica no meio.
      postStage = make('div', 'post__stage'); gal.appendChild(postStage);
      var o = item.orig, ar = !isPano(item) && o && o.w > 0 && o.h > 0 ? o.w / o.h : 16 / 9;
      ar = String(Math.round(Math.min(2.4, Math.max(1, ar)) * 1000) / 1000);
      postStage.style.aspectRatio = ar; gal.style.setProperty('--gar', ar);
      prev.type = next.type = 'button'; prev.setAttribute('aria-label', pt() ? 'Foto anterior' : 'Previous photo'); next.setAttribute('aria-label', pt() ? 'Próxima foto' : 'Next photo');
      prev.addEventListener('click', function () { showGal(postGal - 1); }); next.addEventListener('click', function () { showGal(postGal + 1); });
      gal.appendChild(prev); gal.appendChild(next);
      postCount = postGalN > 1 ? make('span', 'post__count') : null;      // "2 / 5": a foto da vez (só com mais de uma)
      if (postCount) { postCount.setAttribute('aria-hidden', 'true'); gal.appendChild(postCount); }
      postThumbs = null;
      if (postGalN > 1) {
        postThumbs = make('div', 'post__thumbs');
        for (var k = 0; k < postGalN; k++) (function (k) {
          var m = slides[k].media, b = make('button', 'post__thumb' + (isPano(m) ? ' is-pano' : '')), im = make('img');
          b.type = 'button'; b.setAttribute('aria-label', (pt() ? 'Foto ' : 'Photo ') + (k + 1) + (isPano(m) ? ' (360°)' : ''));
          im.alt = ''; im.loading = 'lazy'; im.src = m === item ? cover(item) : (m.thumb || m.src);
          b.appendChild(im); b.addEventListener('click', function () { showGal(k); });
          postThumbs.appendChild(b);
        })(k);
        gal.appendChild(postThumbs);
      }
      postIn.appendChild(gal);
      // o devlog
      var bl = blocksOf(item), at = postGalN;
      if (bl.length) {
        var log = make('article', 'post__log');
        bl.forEach(function (b) {
          if (b.t === 'h') { log.appendChild(make('h2', 'post__h', tx(b))); return; }
          if (b.t === 'p') { log.appendChild(make('p', 'post__p', tx(b))); return; }
          var fig = make('figure', 'post__fig'), cap = tx(b);
          if (b.t === 'video') { fig.classList.add('post__fig--video'); fig.appendChild(videoEl(b)); }
          else {
            var ps = picsIn(b), grid = make('div', 'post__grid');
            grid.dataset.n = String(ps.length);
            // lado a lado, todas na proporção do meio delas (de quadrada a 1,9 por 1); uma foto sozinha, na dela, e a
            // quadrada não passa da altura da tela (is-one e --ar na figura, em css/site.css)
            var rs = ps.filter(function (m) { return !m.pano; }).map(function (m) { var o = m.orig; return o && o.w > 0 && o.h > 0 ? o.w / o.h : 0; }).filter(Boolean).sort(function (x, y) { return x - y; });
            if (rs.length) grid.style.setProperty('--ar', String(Math.round(Math.min(1.9, Math.max(1, rs[rs.length >> 1])) * 1000) / 1000));
            if (ps.length === 1 && !ps[0].pano && rs.length) { fig.classList.add('is-one'); fig.style.setProperty('--ar', String(Math.round(Math.min(4, Math.max(0.5, rs[0])) * 1000) / 1000)); }
            ps.forEach(function (m) {
              var s = at++;
              if (m.pano && window.HRPano) { grid.appendChild(panoBox(m, s, cap)); return; }
              var bt = make('button', 'post__pic'), im = make('img');
              bt.type = 'button'; bt.setAttribute('aria-label', (cap || alt(item) || title(item)) + (pt() ? ' (abrir em tela cheia)' : ' (open full screen)'));
              im.alt = cap || ''; im.loading = 'lazy'; im.decoding = 'async'; im.src = m.thumb || m.src;
              if (m.thumb && ps.length === 1) sharp(im, m.src, m.orig);
              bt.appendChild(im); postEls[s] = im;
              bt.addEventListener('click', function () { openLb(s, im); });
              grid.appendChild(bt);
            });
            fig.appendChild(grid);
          }
          if (cap) fig.appendChild(make('figcaption', longText(cap, 140) ? 'is-long' : '', cap));
          log.appendChild(fig);
        });
        postIn.appendChild(log);
      }
      // o próximo trabalho da área (com mais de um)
      if (g && g.works.length > 1) {
        var nx = g.works[(g.works.indexOf(item) + 1) % g.works.length], nb = make('button', 'post__nextwork'), ni = make('img'), nt = make('span', 'post__nextwork-text');
        nb.type = 'button'; ni.alt = ''; ni.loading = 'lazy'; ni.src = cover(nx);
        nt.appendChild(make('span', 'post__nextwork-label', pt() ? 'Próximo trabalho' : 'Next work')); nt.appendChild(make('span', 'post__nextwork-title', title(nx)));
        nb.appendChild(ni); nb.appendChild(nt);
        nb.addEventListener('click', function () { openPost(nx); });
        postIn.appendChild(nb);
      }
      showGal(keepScroll ? Math.min(postGal, postGalN - 1) : 0);
      post.scrollTop = top;
    }
    function buildPost() {
      post = make('dialog', 'post'); postIn = make('div', 'post__in');
      post.setAttribute('aria-label', pt() ? 'Trabalho' : 'Work');
      post.appendChild(postIn); document.body.appendChild(post);
      post.addEventListener('cancel', function (e) { e.preventDefault(); closePost(); });     // o Esc (com o visualizador aberto, o Esc fecha ele primeiro)
      post.addEventListener('close', function () {
        destroyPanos(); postIn.textContent = ''; root.classList.remove('is-reading'); postItem = null; unmark();
        // o cartão de onde a página abriu: o de agora (trocar o idioma com a página aberta refaz os cartões), achado pelo
        // trabalho; o foco volta para ele, e ele volta para o mesmo lugar da tela: o idioma muda a altura dos textos de trás
        // (a faixa dos grupos, os nomes dos cartões), e o ajuste do próprio navegador nem sempre compensa tudo (no celular, o
        // cartão voltava uns 40 px acima)
        var li = post.hrFrom ? cardOf(post.hrFrom) : null, back = li ? li.querySelector('.acard__go') : post.hrBack && post.hrBack.isConnected ? post.hrBack : null;
        if (back) try { back.focus({ preventScroll: true }); } catch (e) {}
        if (li && post.hrAt != null) { var d = li.getBoundingClientRect().top - post.hrAt; if (Math.abs(d) > 1) window.scrollTo({ top: window.scrollY + d, behavior: 'instant' }); }
        post.hrAt = null; post.hrFrom = null;
      });
      post.addEventListener('keydown', function (e) {
        if (box.open || e.altKey || e.ctrlKey || e.metaKey || postGalN < 2) return;
        var t = e.target; if (t && t.closest && t.closest('video, iframe, .pano')) return;
        if (e.key === 'ArrowLeft') { e.preventDefault(); showGal(postGal - 1); } else if (e.key === 'ArrowRight') { e.preventDefault(); showGal(postGal + 1); }
      });
    }
    // o cartão (li) de um trabalho na grade de agora, ou null
    function cardOf(item) {
      var ts = list.querySelectorAll('.acard__tile');
      for (var i = 0; i < ts.length; i++) if (ts[i].hrItem === item) return ts[i].closest('li');
      return null;
    }
    function openPost(item, from) {
      if (!post) buildPost();
      var was = postOn();
      var fromLi = from && from.closest ? from.closest('li') : null;
      postItem = item; post.hrBack = fromLi ? fromLi.querySelector('.acard__go') : post.hrBack;
      if (!was) {                       // o trabalho do cartão de onde ela abriu e onde ele está na tela (ver o close)
        var tile = fromLi && fromLi.querySelector('.acard__tile');
        post.hrFrom = tile ? tile.hrItem : null; post.hrAt = fromLi ? fromLi.getBoundingClientRect().top : null;
      }
      renderPost(item, false);
      if (!was) {
        post.showModal(); root.classList.add('is-reading');
        if (!reduced && postIn.animate) postIn.animate([{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.2, .7, .2, 1)' });
        try { postIn.querySelector('.post__back').focus({ preventScroll: true }); } catch (e) {}
      } else if (!reduced && postIn.animate) postIn.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
      mark(item);
    }
    function closePost() {
      if (!postOn() || post.hrClosing) return;
      if (box.open) box.close();
      if (reduced || !postIn.animate) { post.close(); return; }
      post.hrClosing = true;
      var a = postIn.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(18px)' }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
      a.finished.then(function () { post.hrClosing = false; post.close(); a.cancel(); }, function () { post.hrClosing = false; });
    }
    // Compartilhar o trabalho: como no visualizador (a folha do sistema no celular; no computador, copia o link)
    function sharePost(item, btn, label) {
      var url = location.origin + '/w/' + keyOf(item), name = title(item);
      function done() { label.textContent = pt() ? 'Link copiado' : 'Link copied'; btn.classList.add('is-done'); setTimeout(function () { label.textContent = pt() ? 'Compartilhar' : 'Share'; btn.classList.remove('is-done'); }, 1800); }
      function copy() { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { label.textContent = url; }); else label.textContent = url; }
      if (coarse && navigator.share) navigator.share({ title: (name ? name + ' · ' : '') + 'Henrique Rocha', url: url }).catch(function (e) { if (!e || e.name !== 'AbortError') copy(); });
      else copy();
    }
    document.addEventListener('langchange', function () { if (postOn() && postItem) { renderPost(postItem, true); post.setAttribute('aria-label', pt() ? 'Trabalho' : 'Work'); } });

    // ---------- As áreas ----------
    // Os trabalhos ficam agrupados por área (Environments, 3D, VFX...): um cartão por área, no tom do fundo, com o nome na
    // cor dela e uma pilha de fotos impressas (a capa do trabalho mais novo por cima e até duas por trás, giradas). A
    // área entra na ordem do trabalho mais novo dela (portfolio.json já vem do mais novo para o mais velho). Um trabalho
    // de uma categoria que não está na lista fica numa área "Outros trabalhos".
    // A cor de cada área: a do nome dela, do brilho em volta, do fogo e do pó (o cartão é escuro, como o resto do site).
    // Cada área tem um tom com sentido (Environments verde-jade, 3D ciano, Textures violeta, VFX magenta, Systems lima,
    // UI/UX azul, Design rosa, GFX laranja, Experiences coral, AI Engineering dourado, UGC verde e Construções oliva), e a
    // paleta foi calculada para nenhuma ser parecida com outra: entre as dez primeiras, qualquer par fica a pelo menos 15 de
    // distância (no espaço OKLab, x100; abaixo disso duas cores vizinhas começam a se confundir), com claridade entre 0,70 e
    // 0,89 e força parecida (nenhuma grita mais), e todas com contraste de 6:1 a 13:1 no cartão. Para quem não distingue
    // vermelho e verde, o par mais próximo ainda fica a 7, e o nome escrito em cada cartão resolve o resto. UGC e
    // Construções entraram depois (dez 2026) e pegaram o único espaço livre, entre o amarelo e o verde: com doze, os 15 não
    // cabem mais (procurei em toda a faixa de claridade, força e contraste), e o melhor par fica a 13 das vizinhas (UGC da
    // Environments, Construções da GFX) e a 13 uma da outra. Uma área nova, criada pelo painel, pega uma das de reserva (as
    // mais longe das doze, a uns 12). Antes, todas tinham a mesma claridade e quase a mesma força, e os pares vizinhos
    // ficavam a 6 ou 7 (GFX e 3D, Design e Experiences quase iguais).
    var HUES = {
      map: '#74c99b', model: '#2bf8fd', texture: '#9c8afe', lighting: '#e861d2', script: '#b1e203',
      ui: '#48c0ff', design: '#ffaacb', gfx: '#f9950a', game: '#ff616e', ai: '#ffd486', ugc: '#2bbe38', build: '#aaa321'
    };
    var SPARE = ['#0bf79d', '#d088ac', '#bdb7fe'];   // antes de UGC e Construções: '#e196ff', '#2ff39d', '#c1b938' (a oliva ficaria parecida com a de Construções)
    var OTHER = { id: '_other', pt: 'Outros trabalhos', en: 'Other work' };
    function hueOf(id) {
      if (id === OTHER.id) return '#f3f2ef';
      if (HUES[id]) return HUES[id];
      for (var h = 0, i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
      return SPARE[(h >>> 0) % SPARE.length];
    }
    function rgbOf(hex) { var n = parseInt(hex.slice(1), 16); return (n >> 16) + ' ' + ((n >> 8) & 255) + ' ' + (n & 255); }
    function groups() {
      var by = {}, order = [];
      (items || []).forEach(function (it) {
        var c = catOf(it) || OTHER;
        if (!by[c.id]) { by[c.id] = { cat: c, works: [] }; order.push(by[c.id]); }
        by[c.id].works.push(it);
      });
      return order;
    }
    function groupOf(item) { var c = catOf(item) || OTHER; return groups().filter(function (g) { return g.cat.id === c.id; })[0]; }
    // o visualizador anda dentro da área aberta: os trabalhos dela, cada um com as fotos dele
    function setGroup(g) { shownItems = g ? g.works.slice() : []; build(); }
    // o que passa pela janela de um trabalho: a capa e as fotos extras dele, na ordem do visualizador. f: a imagem inteira
    // (numa foto com miniatura), que entra no lugar da miniatura quando a tela pede (sharp)
    function picsOf(item) {
      return [{ t: cover(item), f: item.type === 'image' && item.thumb && !isPano(item) ? item.src : null, item: item, k: 0, pano: isPano(item) }].concat(extras(item).map(function (x, j) {
        return { t: x.thumb || x.src, f: x.thumb && !x.pano ? x.src : null, item: item, k: j + 1, pano: !!x.pano };
      }));
    }
    // e pela janela de uma área: a capa de cada trabalho dela, do mais novo para o mais velho (até 4); numa área com um
    // trabalho só, as fotos dele. Vídeo sem capa não entra (não há imagem para mostrar)
    function areaPics(g) {
      var out = [];
      g.works.slice(0, 4).forEach(function (it) { if (!(it.type === 'video' && !it.poster) && !(it.type === 'youtube' && !it.poster)) out.push(picsOf(it)[0]); });
      if (out.length < 2 && g.works[0] && out[0] && out[0].item === g.works[0]) out = out.concat(picsOf(g.works[0]).slice(1));
      return out;
    }
    function photoCount(g) { return g.works.reduce(function (n, it) { return n + 1 + extras(it).length; }, 0); }

    // ---------- Os cartões: as áreas e os trabalhos de uma área ----------
    // Duas vistas. Nas áreas, a parede de faixas inclinadas que andam (ver "A parede das áreas"), com o nome de cada área
    // embaixo. Aberta uma área, uma grade de cartões quadrados, um por trabalho dela (squares: a capa e, embaixo dela, o nome, a
    // data, quantas fotos e as tags), e em cima a barra com o Voltar e o nome da
    // área; um toque no cartão abre o visualizador, e as setas andam pelos trabalhos da área. Abrir uma área ou
    // voltar põe fogo em todos os cartões, na cor da área, e eles viram pó; os novos se formam do pó (js/fx.js e
    // js/ash.js). Quem pediu menos movimento vê só a troca.
    var view = null;                  // a área aberta (a chave dela), ou null nas áreas
    var bar = null, barBack = null, barName = null, barSaid = null, swapping = false;
    function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
    function countText(g) {
      var total = photoCount(g);
      return pt() ? plural(g.works.length, 'trabalho', 'trabalhos') + ' · ' + plural(total, 'foto', 'fotos')
        : plural(g.works.length, 'piece', 'pieces') + ' · ' + plural(total, 'photo', 'photos');
    }

    // A foto de um cartão de trabalho (.acard__tile): a capa, quadrada, em cima do cartão (o texto vai embaixo dela). pics:
    // a capa, de picsOf (a primeira). Devolve as partes que o cartão usa. (Antes as outras fotos do trabalho passavam
    // sozinhas por ela, a cada 6,5 s; antes disso, era uma janela: moldura, vidro com reflexo, peitoril e uma luz na cor da
    // foto, lida de cada imagem.)
    function windowOf(li, item, pics) {
      var b = document.createElement('span'), page = document.createElement('span'), m;
      var film = item.type === 'video' || item.type === 'youtube';
      b.hrItem = item;
      b.className = 'acard__tile' + (film ? ' acard__tile--video' : '');
      if (film && item.type === 'video' && !item.poster) { m = document.createElement('video'); m.src = item.src; m.muted = true; m.playsInline = true; m.preload = 'metadata'; }
      else if (film && item.type === 'youtube' && !item.poster) {      // capa do próprio YouTube: a maior; se o vídeo não tiver essa, a média
        m = document.createElement('img'); m.loading = 'lazy'; m.alt = '';
        m.onerror = function () { m.onerror = null; m.src = 'https://i.ytimg.com/vi/' + ytId(item.src) + '/hqdefault.jpg'; };
        m.src = 'https://i.ytimg.com/vi/' + ytId(item.src) + '/maxresdefault.jpg';
      } else {        // a miniatura (leve); numa foto, a imagem inteira entra no lugar quando a tela pede (sharp)
        m = document.createElement('img'); m.loading = 'lazy'; m.alt = '';
        if (item.type === 'image' && item.thumb && !isPano(item)) sharp(m, item.src, item.orig, function () { pics[0].ready = true; });
        m.src = cover(item);
      }
      page.className = 'acard__page'; page.appendChild(m);
      // a foto que ainda vai baixar aparece devagar quando chegar (.is-wait, e .is-coming só durante o esmaecer); a que já
      // está pronta, na hora
      if (m.tagName === 'IMG' && !m.complete) {
        m.classList.add('is-wait');
        var arrived = function () {
          m.classList.add('is-coming'); m.classList.remove('is-wait');
          setTimeout(function () { m.classList.remove('is-coming'); }, 600);
        };
        m.addEventListener('load', arrived, { once: true }); m.addEventListener('error', arrived, { once: true });
      }
      b.appendChild(page);
      li.appendChild(b);
      return { tile: b, cover: m };
    }
    // ---------- A parede das áreas ----------
    // Nas áreas, em vez de uma grade de janelas: faixas de cartões, inclinadas, que andam devagar para os lados (uma para
    // cada lado), como as vitrines que o próprio Roblox já usou no site dele, numa faixa da largura da tela cortada reta em
    // cima e embaixo (as faixas inclinadas enchem a faixa toda; as de cima e de baixo aparecem cortadas). Cada cartão é uma
    // área: a capa de um trabalho dela e, embaixo, o nome da área e o do trabalho. Com poucas áreas, elas se repetem até
    // encher as faixas, e cada repetição mostra a capa de outro trabalho da área (a mesma só quando a área tem um trabalho
    // só). Conforme o portfólio cresce, as faixas enchem com áreas diferentes. Logo abaixo, o nome de cada área num
    // botão (.awall-pick): abre direto, sem esperar a faixa trazer o cartão; é também o caminho do teclado e do leitor de
    // tela (a parede, que só anda, fica escondida deles). Um toque num cartão (ou num nome) abre a área: as faixas param, os
    // cartões à vista pegam fogo, cada um na própria cor e inclinado junto com ele (js/fx.js, burnAway com tilt; o fogo
    // fica dentro da faixa), e os outros somem. O mouse por cima de uma faixa a faz frear até parar, para dar para olhar e
    // clicar; dá para arrastar uma faixa (com o dedo ou o mouse), e ela continua um pouco no embalo. Fora da tela, nada anda
    // (.is-away); quem pediu menos movimento vê as faixas paradas (e pode arrastar). Sozinhas, as faixas andam só com
    // transform (CSS), que a placa de vídeo faz: a página não trabalha para elas andarem.
    var TILT = -7, MAX_BURN = 10;     // a inclinação (graus, a mesma do CSS) e quantos cartões queimam com fogo (o limite na placa de vídeo)
    var SIN = Math.sin(Math.abs(TILT) * Math.PI / 180), COS = Math.cos(TILT * Math.PI / 180);
    var wall = document.createElement('div'), pick = document.createElement('div'), wallW = 0, wallCw = 300, wallAway = true, wallNear = !window.IntersectionObserver, press = null, loadTimer = 0;
    wall.className = 'awall'; wall.hidden = true; wall.setAttribute('aria-hidden', 'true');
    pick.className = 'awall-pick'; pick.hidden = true; pick.setAttribute('role', 'group');
    list.parentNode.insertBefore(wall, list);
    list.parentNode.insertBefore(pick, list);
    // As fotos da parede baixam aos poucos: só as dos cartões que estão na faixa à vista ou chegando nela, pelo relógio de
    // cada faixa (o loading="lazy" do navegador não vê os cartões que andam com a esteira), conferidas a cada 0,8 s. As
    // miniaturas do portfólio são grandes (até 1,7 MB): assim só baixa o que alguém vai ver. Cada uma aparece devagar.
    function wallLoad() {
      clearTimeout(loadTimer);
      if (wall.hidden || !wallNear) return;
      // fora da tela, as faixas param: nada muda (menos no adiantamento, ver warmWall: as faixas paradas, as capas da frente carregam)
      if (wallAway && !wallWarm) { loadTimer = setTimeout(wallLoad, 1600); return; }
      var plane = wall.firstChild, pw = plane ? plane.offsetWidth : 0, near = wallCw * 1.5, left = 0;
      [].forEach.call(wall.querySelectorAll('.awall__row'), function (row) {
        var ims = row.querySelectorAll('img[data-src]');
        if (!ims.length) return;
        var c = rowOf(row), a = animOf(c), half = c.track.scrollWidth / 2, x = 0;
        if (a) {
          var dur = a.effect.getComputedTiming().duration, q = dur ? ((Number(a.currentTime) || 0) % dur) / dur : 0;
          x = -(c.back ? 1 - q : q) * half;                 // onde a esteira está agora
        }
        [].forEach.call(ims, function (im) {
          var l = im.closest('.awcard').hrX + x;
          if (l + wallCw > -near && l < pw + near) { var u = im.dataset.src; im.removeAttribute('data-src'); im.dataset.pic = u; wallPic(u, function (src) { im.src = src; }, im.dataset.fb); }
          else left++;
        });
      });
      if (left) loadTimer = setTimeout(wallLoad, wallAway ? 1600 : 800);
    }
    // Adiantamento: logo depois que a página termina de abrir (e o navegador fica livre), a parede já carrega as capas que vão
    // aparecer primeiro, sem esperar o visitante chegar perto dela. Antes, quem clicava em Trabalhos lá no topo chegava com
    // metade dos cartões vazios por um ou dois segundos (medido no ar). Com a economia de dados ligada, espera chegar perto.
    var wallWarm = false;
    // (o "perto" de antes, a 900 px, não bastava: as fotos só baixavam com a parede já na tela)
    function warmWall() {
      var c = navigator.connection;
      if (wallWarm || (c && c.saveData)) return;
      wallWarm = true; wallNear = true; wallLoad();
    }
    function whenIdle(f) { if (window.requestIdleCallback) requestIdleCallback(f, { timeout: 3000 }); else setTimeout(f, 1200); }
    if (document.readyState === 'complete') whenIdle(warmWall);
    else window.addEventListener('load', function () { whenIdle(warmWall); }, { once: true });
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (es) { if (es[es.length - 1].isIntersecting) { wallNear = true; wallLoad(); } }, { rootMargin: '900px 0px' }).observe(wall);
      // fora da tela, as faixas param; na primeira vez que a parede aparece, as faixas chegam deslizando
      new IntersectionObserver(function (es) {
        var e = es[es.length - 1];
        wallAway = !e.isIntersecting; wall.classList.toggle('is-away', wallAway);
        if (e.intersectionRatio >= 0.2 && wall.classList.contains('is-waiting')) { wall.hrSeen = true; wall.classList.remove('is-waiting'); wall.classList.add('is-arriving'); }
      }, { threshold: [0, 0.2] }).observe(wall);
    } else wallAway = false;
    // A foto de um cartão da parede, no tamanho dele na tela: a cópia feita no Worker (lá em cima), guardada por foto e
    // tamanho (as repetições da mesma foto usam a mesma). A cópia tem o dobro dos pixels do cartão na tela: o navegador a
    // reduz exatamente pela metade, o que sai nítido como antes (com só 10% a mais, ele a reduzia de 330 para 300 px, e
    // essa redução pequena borrava; mais ainda numa tela a 125% ou 150%), e o zoom do mouse cabe nela. Numa tela de alta
    // densidade (2 pixels por ponto ou mais), o dobro já passa da miniatura: fica ela. Sem Worker (ou se ele falhar), a
    // foto como ela é.
    var picWorker = null, picSeq = 0, picWait = {}, picDone = {};
    // fb: a reserva (a miniatura), se a foto pedida (a versão da parede) não puder ser baixada
    function wallPic(url, cb, fb) {
      var k = Math.min(window.devicePixelRatio || 1, 3), w = Math.ceil(wallCw * k * 2), key = url + '|' + w;
      if (picDone[key]) { picDone[key].then(cb); return; }
      if (picWorker === null) {
        picWorker = false;
        if (me && window.Worker && window.OffscreenCanvas && window.createImageBitmap) {
          try {
            picWorker = new Worker(me);
            picWorker.onmessage = function (e) { var ok = picWait[e.data.id]; delete picWait[e.data.id]; if (ok) ok(e.data); };
            picWorker.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); picWorker = false; Object.keys(picWait).forEach(function (id) { var ok = picWait[id]; delete picWait[id]; ok(null); }); };
          } catch (err) { picWorker = false; }
        }
      }
      if (!picWorker) { cb(url); return; }
      var id = ++picSeq, tall = parseFloat(getComputedStyle(wall).getPropertyValue('--aw-tall')) || 1;
      picDone[key] = new Promise(function (ok) { picWait[id] = ok; }).then(function (d) {
        if (d && d.blob) return URL.createObjectURL(d.blob);
        if (d && d.fail && fb) return new Promise(function (ok) { wallPic(fb, ok); });     // sem a versão da parede: a miniatura
        return url;
      });
      picWorker.postMessage({ id: id, url: new URL(url, location.href).href, w: w, tall: tall });
      picDone[key].then(cb);
    }
    function clearWall() { clearTimeout(loadTimer); wall.hidden = true; pick.hidden = true; wall.textContent = ''; pick.textContent = ''; wall.className = 'awall'; press = null; }
    // As fotos de uma área na parede: só a capa de cada trabalho (a foto que o dono faz com o título). Vídeo sem capa não
    // entra (não há imagem). Antes, depois das capas, entravam as outras fotos dos trabalhos.
    function wallPicsOf(g) {
      return g.works.filter(function (it) { return !((it.type === 'video' || it.type === 'youtube') && !it.poster); }).map(function (it) {
        var p = picsOf(it)[0];
        if (typeof it.wall === 'string' && /^\/media\//.test(it.wall)) p.w = it.wall;      // a versão da parede (ver "A parede", no README)
        return p;
      });
    }
    // embaralha (cada visita, e cada volta da parede depois do Voltar, monta outra ordem)
    function shuffled(a) {
      a = a.slice();
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
      return a;
    }
    // Todas as capas da parede, uma de cada trabalho, numa ordem nova a cada vez: cada área embaralhada, e as áreas
    // entremeadas (uma de cada, em ordem sorteada), para cartões vizinhos serem de áreas diferentes. Área sem capa: um
    // cartão sem foto. Até WALL_MAX (com mais, a cada visita entra um sorteio diferente deles).
    var WALL_MAX = 72;
    function wallDeck(gs) {
      var lists = shuffled(gs.map(function (g) { var p = shuffled(wallPicsOf(g)); return (p.length ? p : [null]).map(function (pic) { return [g, pic]; }); })), deck = [];
      for (var k = 0; deck.length < WALL_MAX; k++) {
        var any = false;
        lists.forEach(function (l) { if (k < l.length && deck.length < WALL_MAX) { deck.push(l[k]); any = true; } });
        if (!any) break;
      }
      return deck;
    }
    // um cartão da parede (só para o mouse e o dedo: o teclado e o leitor de tela usam os nomes embaixo)
    function wallCard(g, pic) {
      var b = document.createElement('div'), box = document.createElement('span'), txt = document.createElement('span'), nm = document.createElement('span'), ct = document.createElement('span'), hue = hueOf(g.cat.id);
      b.className = 'awcard'; b.dataset.area = g.cat.id; b.hrGroup = g; b.hrPic = pic;
      b.style.setProperty('--c', hue); b.style.setProperty('--c-rgb', rgbOf(hue));
      // em cima, a capa, quadrada (nada por cima dela); embaixo, o nome da área e o do trabalho da capa (a contagem não
      // aparece: com poucos, "1 trabalho" chamava atenção para o pouco; ela fica no rótulo do nome da área embaixo da parede
      // e na barra da área aberta)
      box.className = 'awcard__pic';
      if (pic) {
        var im = document.createElement('img');
        im.alt = ''; im.decoding = 'async'; im.draggable = false; im.dataset.src = pic.w || pic.t;
        if (pic.w) im.dataset.fb = pic.t;
        im.addEventListener('load', function () { im.classList.add('is-in'); }, { once: true });
        // sem o Worker, a foto vai direto: se a versão da parede não abrir, fica a miniatura
        im.addEventListener('error', function () { var fb = im.dataset.fb; if (fb) { delete im.dataset.fb; im.src = fb; } });
        box.appendChild(im);
      }
      b.appendChild(box);
      nm.className = 'awcard__name'; nm.textContent = catName(g.cat);
      ct.className = 'awcard__work'; ct.appendChild(document.createElement('span')).textContent = pic ? title(pic.item) : '';
      if (pic && pic.pano) { var t3 = document.createElement('span'); t3.className = 'awcard__3d'; t3.textContent = '3D'; ct.appendChild(t3); }
      txt.className = 'awcard__text'; txt.appendChild(nm); if (pic) txt.appendChild(ct); b.appendChild(txt);
      b.addEventListener('click', function (e) { openArea(g, pointOf(e, b), b); });
      return b;
    }
    // o nome de uma área, logo abaixo da parede: abre a área direto
    function pickOf(g) {
      var b = document.createElement('button'), hue = hueOf(g.cat.id);
      b.type = 'button'; b.className = 'awpick'; b.dataset.area = g.cat.id; b.hrGroup = g;
      b.style.setProperty('--c', hue); b.style.setProperty('--c-rgb', rgbOf(hue));
      pickText(b);
      b.addEventListener('click', function (e) { openArea(g, pointOf(e, b), null); });
      return b;
    }
    function pickText(b) {
      var g = b.hrGroup;
      b.textContent = catName(g.cat);
      b.setAttribute('aria-label', (pt() ? 'Ver os trabalhos de ' : 'See the work in ') + catName(g.cat) + ' (' + countText(g) + ')');
    }
    // Trocar o idioma com a parede na tela muda só os textos dela (o nome da área e o do trabalho em cada cartão, os nomes
    // embaixo). Antes a parede era refeita: as fotos sumiam e voltavam esmaecendo, e as faixas pulavam para o começo.
    function retextWall() {
      [].forEach.call(wall.querySelectorAll('.awcard'), function (b) {
        var nm = b.querySelector('.awcard__name'), wk = b.querySelector('.awcard__work span');
        nm.textContent = catName(b.hrGroup.cat);
        if (wk && b.hrPic) wk.textContent = title(b.hrPic.item);
      });
      [].forEach.call(pick.querySelectorAll('.awpick'), pickText);
      pick.setAttribute('aria-label', pt() ? 'Ver uma área' : 'See an area');
    }
    // dealt: depois do Voltar, as faixas chegam deslizando (sem ele, chegam na primeira vez que a parede aparece: .is-waiting)
    function buildWall(gs, dealt) {
      if (dealt) wall.hrSeen = true;
      clearTimeout(loadTimer);
      wall.textContent = ''; pick.textContent = ''; wall.hidden = false; pick.hidden = false; press = null;
      wall.className = 'awall' + (wallAway ? ' is-away' : '') + (reduced ? '' : dealt ? ' is-arriving' : !wall.hrSeen && window.IntersectionObserver ? ' is-waiting' : '');
      pick.setAttribute('aria-label', pt() ? 'Ver uma área' : 'See an area');
      gs.forEach(function (g) { pick.appendChild(pickOf(g)); });
      var plane = document.createElement('div'); plane.className = 'awall__plane';
      wall.appendChild(plane);
      var cs = getComputedStyle(wall), cw = parseFloat(cs.getPropertyValue('--aw-w')) || 300, gap = parseFloat(cs.getPropertyValue('--aw-gap')) || 20;
      var ch = cw * (parseFloat(cs.getPropertyValue('--aw-tall')) || 1) + (parseFloat(cs.getPropertyValue('--aw-cap')) || 0);     // a foto e o texto embaixo dela
      wallW = wall.clientWidth; wallCw = cw;
      // quantas faixas: as que cobrem a parede inteira já inclinadas (os cantos mais longe são o de cima à direita e o de
      // baixo à esquerda), com uma folga
      var rows = Math.max(2, Math.ceil((wallW * SIN + wall.clientHeight * COS + gap + 8) / (ch + gap)));
      // Quais cartões em cada faixa: todos os trabalhos aparecem (antes, cada cartão era uma área, e com muitos trabalhos
      // numa área só alguns entravam; o mesmo trabalho também aparecia em cima e embaixo). need é o mínimo de cartões de
      // uma volta da faixa: mais larga que o plano (que já é mais largo que a tela). Com trabalhos para encher todas as
      // faixas, cada faixa leva um pedaço seguido do baralho (wallDeck), sem repetir; o que falta na última completa com
      // os primeiros. Com poucos, cada faixa leva todos, cada uma numa ordem sorteada, repetida até encher a volta (a
      // repetição é inevitável; numa faixa, dois iguais nunca ficam lado a lado).
      var deck = wallDeck(gs), T = deck.length, need = Math.ceil(plane.offsetWidth / (cw + gap)) + 1, many = T >= rows * need, chunk = Math.ceil(T / rows);
      var speed = [24, 19, 22, 20, 23, 18], lag = [0, 0.5, 0.25, 0.75, 0.4, 0.6];     // px por segundo (cada faixa num ritmo) e o quanto cada uma começa adiantada (em cartões)
      for (var r = 0; r < rows; r++) {
        var line = [], order = many ? null : shuffled(deck), per = many ? chunk : T * Math.ceil(need / T);
        for (var j = 0; j < per; j++) line.push(many ? deck[(r * chunk + j) % T] : order[j % T]);
        var row = document.createElement('div'), track = document.createElement('div'), v = speed[r % speed.length];
        row.className = 'awall__row' + (r % 2 ? ' is-back' : '');
        track.className = 'awall__track';
        row.style.setProperty('--i', String(r));
        row.style.setProperty('--dur', (per * (cw + gap) / v).toFixed(1) + 's');
        row.style.setProperty('--delay', (-lag[r % lag.length] * (cw + gap) / v).toFixed(2) + 's');
        // a primeira volta e a segunda, igual: a faixa anda uma volta e recomeça sem emenda
        for (var half = 0; half < 2; half++) line.forEach(function (x, k) { var card = wallCard(x[0], x[1]); card.hrX = (half * per + k) * (cw + gap); track.appendChild(card); });
        row.appendChild(track); plane.appendChild(row);
      }
      wallLoad();
    }
    // ----- A mão nas faixas -----
    // Cada faixa anda sozinha pela animação do CSS, na placa de vídeo. Para frear (o mouse por cima), arrastar e o embalo,
    // a faixa fica segura (.is-held: a animação pausada pelo CSS) e o JavaScript leva o relógio dela (currentTime) quadro a
    // quadro; de volta à velocidade normal, ela é solta e a animação segue dali. A velocidade da animação (playbackRate)
    // não muda nunca: antes, a freada mudava a velocidade a cada quadro, o navegador recomeçava a animação na placa de
    // vídeo a cada mudança, e ao chegar em zero desenhava um quadro com a faixa num lugar antigo (medido: 97 px fora do
    // lugar por um quadro, o "pulo sozinho" com o mouse por cima). rowOf guarda o estado de uma faixa: rate, a velocidade
    // agora (1 = a normal), goal, a que ela busca, v, o embalo depois de arrastar (px por ms), drag, se o dedo (ou o mouse)
    // está nela, e held, se ela está segura.
    function rowOf(row) { return row.hrRow || (row.hrRow = { row: row, track: row.firstChild, back: row.classList.contains('is-back'), rate: 1, goal: 1, v: 0, drag: false, held: false, raf: 0, last: 0 }); }
    // segura a faixa (a animação pausa onde está) ou solta (ela segue do ponto em que o relógio ficou)
    function hold(c, on) {
      if (c.held === on) return;
      c.held = on; c.row.classList.toggle('is-held', on);
      if (on) getComputedStyle(c.track).animationPlayState;     // a pausa vale já, antes de o relógio ser lido
    }
    // a animação da esteira, guardada: pedir getAnimations() faz o navegador refazer o estilo na hora, e isso era feito a
    // cada quadro de cada faixa enquanto ela freava (com o mouse por cima, também no meio da rolagem)
    function animOf(c) {
      var a = c.anim;
      if (!a || !a.effect || a.playState === 'idle' || a.effect.target !== c.track) { a = c.track.getAnimations ? c.track.getAnimations()[0] : null; c.anim = a && a.effect ? a : null; }
      return c.anim;
    }
    // leva o relógio da faixa ms milissegundos para frente (no ritmo normal dela, é o quanto ela anda nesse tempo)
    function advance(a, ms) {
      var dur = a.effect.getComputedTiming().duration;
      if (dur) a.currentTime = (((Number(a.currentTime) || 0) + ms) % dur + dur) % dur;
    }
    // leva a faixa dx px para o lado na tela (positivo: para a direita)
    function shift(c, a, dx) {
      var dur = a.effect.getComputedTiming().duration, half = c.track.scrollWidth / 2;
      if (!dur || !half) return;
      var t = (Number(a.currentTime) || 0) + (c.back ? 1 : -1) * dx / half * dur;
      a.currentTime = ((t % dur) + dur) % dur;
    }
    // um quadro por vez, até a faixa chegar na velocidade que busca: freia rápido (o mouse chegou), solta devagar. Segura,
    // a faixa anda pelo relógio que o JavaScript leva (parada para quem pediu menos movimento, fora da tela e depois do
    // clique, como pelo CSS); na velocidade normal, ela é solta.
    function steer(c) {
      if (c.raf) return;
      hold(c, true);
      c.last = performance.now();
      c.raf = requestAnimationFrame(function step(now) {
        var dt = Math.min(50, Math.max(0, now - c.last)), a = animOf(c), still = reduced || wallAway || wall.classList.contains('is-frozen');
        c.last = now; c.raf = 0;
        if (!a || !c.row.isConnected) return;
        if (c.drag) { /* o dedo leva a faixa (shift, no pointermove) */ }
        else if (c.v) {
          shift(c, a, c.v * dt); c.v *= Math.exp(-dt / 320);
          if (Math.abs(c.v) < 0.012) c.v = 0;
        } else {
          c.rate += (c.goal - c.rate) * (1 - Math.exp(-dt / (c.goal > c.rate ? 520 : 170)));
          if (Math.abs(c.goal - c.rate) < 0.01) c.rate = c.goal;
          if (c.rate && !still) advance(a, c.rate * dt);
        }
        if (c.drag || c.v || c.rate !== c.goal) c.raf = requestAnimationFrame(step);
        else if (c.rate === 1) hold(c, false);
      });
    }
    function calm() { [].forEach.call(wall.querySelectorAll('.awall__row'), function (r) { var c = r.hrRow; if (c) { cancelAnimationFrame(c.raf); c.raf = 0; c.v = 0; c.drag = false; } }); press = null; }
    // o mouse por cima de uma faixa: ela freia até parar; saindo, volta a andar
    wall.addEventListener('pointerover', function (e) {
      var row = e.pointerType === 'mouse' && e.target.closest && e.target.closest('.awall__row');
      if (!row || (e.relatedTarget && row.contains(e.relatedTarget)) || wall.classList.contains('is-frozen')) return;
      var c = rowOf(row); c.goal = 0; steer(c);
    });
    wall.addEventListener('pointerout', function (e) {
      var row = e.pointerType === 'mouse' && e.target.closest && e.target.closest('.awall__row');
      if (!row || (e.relatedTarget && row.contains(e.relatedTarget))) return;
      var c = rowOf(row); if (!c.drag) { c.goal = 1; steer(c); }
    });
    // arrastar: a faixa vai junto com o dedo (só para os lados: de cima para baixo, a página rola, ver touch-action no CSS);
    // soltando, ela segue no embalo e depois volta ao ritmo dela. O clique que vem depois de arrastar não abre a área.
    wall.addEventListener('pointerdown', function (e) {
      var row = e.target.closest && e.target.closest('.awall__row');
      if (e.button || !row || swapping || wall.classList.contains('is-frozen')) return;
      press = { c: rowOf(row), id: e.pointerId, x: e.clientX, lx: e.clientX, lt: e.timeStamp, moved: false, v: 0 };
    });
    wall.addEventListener('pointermove', function (e) {
      if (!press || e.pointerId !== press.id) return;
      var c = press.c, a = animOf(c);
      if (!press.moved) {
        if (Math.abs(e.clientX - press.x) < 8) return;
        press.moved = true; press.lx = e.clientX; press.lt = e.timeStamp;
        c.drag = true; c.v = 0; c.rate = 0; hold(c, true); wall.classList.add('is-dragging');
        try { c.row.setPointerCapture(e.pointerId); } catch (err) {}
        steer(c);
        return;
      }
      var dx = e.clientX - press.lx, dt = Math.max(1, e.timeStamp - press.lt);
      if (a) shift(c, a, dx);
      press.v = press.v * 0.5 + dx / dt * 0.5;
      press.lx = e.clientX; press.lt = e.timeStamp;
    });
    function letGo(e) {
      if (!press || e.pointerId !== press.id) return;
      var c = press.c, p = press;
      press = null;
      if (!p.moved) return;
      c.drag = false;
      c.v = e.type === 'pointerup' && e.timeStamp - p.lt < 90 ? Math.max(-2.5, Math.min(2.5, p.v)) : 0;
      c.goal = e.pointerType === 'mouse' && c.row.matches(':hover') ? 0 : 1;
      wall.classList.remove('is-dragging');
      wall.hrDragged = true; setTimeout(function () { wall.hrDragged = false; }, 0);
      steer(c);
    }
    wall.addEventListener('pointerup', letGo);
    wall.addEventListener('pointercancel', letGo);
    wall.addEventListener('click', function (e) { if (wall.hrDragged) { wall.hrDragged = false; e.stopPropagation(); e.preventDefault(); } }, true);
    // Abrir uma área pela parede (um cartão, ou o nome dela embaixo): as faixas param; queimam os cartões à vista (o meio
    // deles dentro da faixa e longe das beiras que esmaecem), até MAX_BURN, a partir do mais perto do toque; os outros
    // somem. O fogo fica dentro da faixa, como os cartões (clip).
    function openArea(g, from, b) {
      if (swapping) return;
      var wr = wall.getBoundingClientRect(), top = Math.max(wr.top + wr.height * 0.08, 0), bottom = Math.min(wr.bottom - wr.height * 0.08, window.innerHeight);
      var left = wr.left + wr.width * 0.06, right = wr.right - wr.width * 0.06, one = b || wall.querySelector('.awcard');
      var rad = one ? parseFloat(getComputedStyle(one).borderTopLeftRadius) : 4;
      calm(); wall.classList.add('is-frozen');
      var fire = [].map.call(wall.querySelectorAll('.awcard'), function (c) { var r = c.getBoundingClientRect(); return { c: c, x: r.left + r.width / 2, y: r.top + r.height / 2 }; })
        .filter(function (p) { return p.c === b || (p.x > left && p.x < right && p.y > top && p.y < bottom); })
        .sort(function (p, q) { return Math.hypot(p.x - from.x, p.y - from.y) - Math.hypot(q.x - from.x, q.y - from.y); })
        .slice(0, MAX_BURN).map(function (p) { return p.c; });
      fire.forEach(function (c) { c.classList.add('is-fire'); });
      wall.classList.add('is-burning');
      swapTo(g.cat.id, g, from, { old: fire, tilt: TILT, radius: isFinite(rad) ? rad : 4, clip: wall });
    }
    var wallTimer = 0;
    window.addEventListener('resize', function () {
      clearTimeout(wallTimer);
      wallTimer = setTimeout(function () { if (!view && !wall.hidden && !swapping && !press && Math.abs(wall.clientWidth - wallW) > 40) buildWall(groups(), false); }, 200);
    });
    // o cartão de um trabalho, na área aberta: a capa e, embaixo dela, o nome, a data, quantas fotos e as tags; o cartão
    // inteiro é o botão que abre a página do trabalho
    function wcard(g, item) {
      var li = document.createElement('li'), hue = hueOf(g.cat.id), head = document.createElement('div'), go = document.createElement('button');
      var pics = picsOf(item), film = item.type === 'video' || item.type === 'youtube', count = null;
      li.className = 'wcard';
      li.style.setProperty('--c', hue); li.style.setProperty('--c-rgb', rgbOf(hue));
      var w = windowOf(li, item, pics.slice(0, 1));     // só a capa (a primeira foto, a que o dono faz com o título)
      // embaixo da capa (nada fica por cima dela): o nome, com a seta do lado; a data, quantas fotos e a etiqueta 3D; as tags
      head.className = 'acard__head';
      var t = title(item), meta = document.createElement('p'), arrow = document.createElement('span');
      arrow.className = 'acard__arrow'; arrow.setAttribute('aria-hidden', 'true'); head.appendChild(arrow);
      if (t) { var tt = document.createElement('h3'); tt.className = 'acard__title'; tt.textContent = t; head.appendChild(tt); }
      meta.className = 'acard__meta';
      var when = dateText(item);
      if (when) { var tm = document.createElement('time'); tm.className = 'acard__date'; tm.dateTime = monthOf(item); tm.textContent = when; meta.appendChild(tm); }
      if (pics.length > 1) { count = document.createElement('span'); count.className = 'acard__count'; count.textContent = pics.length + (pt() ? ' fotos' : ' photos'); meta.appendChild(count); }
      if (has3d(item)) { var tag3 = document.createElement('span'); tag3.className = 'acard__3d'; tag3.setAttribute('aria-hidden', 'true'); tag3.textContent = '3D'; meta.appendChild(tag3); }
      if (meta.childNodes.length) head.appendChild(meta);
      var tags = tagsOf(item);
      if (tags.length) {
        var ul = document.createElement('ul'); ul.className = 'acard__tags'; ul.setAttribute('aria-label', 'Tags');
        tags.forEach(function (x) { var tl = document.createElement('li'); tl.textContent = x; ul.appendChild(tl); });
        head.appendChild(ul);
      }
      li.appendChild(head);
      var label = pt() ? 'Abrir o trabalho' : 'Open the work';
      go.type = 'button'; go.className = 'acard__go';
      go.setAttribute('aria-label', label + ': ' + (alt(item) || title(item)) + (pics.length > 1 ? (pt() ? ' (' + pics.length + ' fotos)' : ' (' + pics.length + ' photos)') : '') + (when ? ', ' + when : '') + (tags.length ? ' (' + tags.join(', ') + ')' : ''));
      if (item.type === 'image' && !isPano(item)) {
        // a imagem inteira começa a baixar quando o mouse chega no cartão (ou o foco): ao abrir, ela já está pronta, ou quase
        var pre = function () { prefetch(item.src); };
        go.addEventListener('pointerenter', pre, { once: true }); go.addEventListener('focus', pre, { once: true });
      }
      go.addEventListener('click', function () {
        openPost(item, w.cover);
      });
      li.appendChild(go);
      return li;
    }
    // a barra da área aberta: o Voltar e o nome da área, na cor dela (e um aviso escondido para quem usa leitor de tela)
    function drawBar(g) {
      if (!bar) {
        bar = document.createElement('div'); bar.className = 'work__bar'; bar.hidden = true;
        barBack = document.createElement('button'); barBack.type = 'button'; barBack.className = 'work__back';
        barName = document.createElement('p'); barName.className = 'work__area';
        barSaid = document.createElement('p'); barSaid.className = 'visually-hidden'; barSaid.setAttribute('aria-live', 'polite');
        bar.appendChild(barBack); bar.appendChild(barName);
        list.parentNode.insertBefore(bar, list); list.parentNode.insertBefore(barSaid, list);
        barBack.addEventListener('click', function (e) { var g0 = groups().filter(function (x) { return x.cat.id === view; })[0]; if (g0) swapTo(null, g0, pointOf(e, bar)); });
      }
      bar.hidden = !g;
      if (!g) return;
      var hue = hueOf(g.cat.id), nm = document.createElement('span');
      bar.style.setProperty('--c', hue); bar.style.setProperty('--c-rgb', rgbOf(hue));
      barBack.textContent = pt() ? 'Voltar' : 'Back';
      barName.textContent = ''; nm.className = 'work__area-name'; nm.textContent = catName(g.cat);
      barName.appendChild(nm); barName.appendChild(document.createTextNode(' ' + countText(g)));
    }
    // Troca de vista: os cartões de agora queimam, cada um na própria cor (js/fx.js, HRFire.burnAway): o fogo pega no pé
    // do cartão tocado, embaixo do toque, sobe e vira o cartão em carvão e cinza, e passa para os vizinhos. Depois os novos
    // chegam como cartas sendo dadas (render). Do clique pelo teclado (sem ponto na tela), o fogo pega no meio do pé dele.
    function pointOf(e, el) {
      if (e.detail) return { x: e.clientX, y: e.clientY };
      var r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    // opts (a parede das áreas): old, os cartões que queimam, e o tilt e o radius deles (js/fx.js)
    function swapTo(next, g, from, opts) {
      if (swapping) return;
      opts = opts || {};
      var old = opts.old || Array.prototype.slice.call(list.children);
      var done = function () {
        swapping = false;
        if (barSaid) barSaid.textContent = next ? (pt() ? 'Mostrando os trabalhos de ' : 'Showing the work in ') + catName(g.cat) : (pt() ? 'Mostrando as áreas' : 'Showing the areas');
        // o foco vai para o Voltar (ao abrir) ou para o nome da área de onde se voltou (embaixo da parede)
        var f = next ? barBack : pick.querySelector('.awpick[data-area="' + g.cat.id + '"]');
        if (f) try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); }
        // a barra e o começo da grade à vista (quem abriu uma área lá embaixo não fica olhando o meio da lista)
        var top = (next ? bar : wall).getBoundingClientRect().top;
        if (top < 70 || top > window.innerHeight * 0.7) window.scrollTo({ top: window.scrollY + top - 110, behavior: reduced ? 'auto' : 'smooth' });
      };
      if (reduced || !window.HRFire || !old.length) { view = next; render(); done(); return; }
      swapping = true;
      // a barra da área aberta some junto (só a transparência; ela volta inteira, escondida, para a próxima vez)
      var fade = bar && !bar.hidden ? bar.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, delay: 380, easing: 'ease-in', fill: 'forwards' }) : null;
      window.HRFire.burnAway(old, from, opts).then(function () {
        if (fade) fade.cancel();
        view = next;
        render(true);
        done();
      });
    }
    // A grade dos trabalhos de uma área: cartões quadrados, todos do mesmo tamanho (css/site.css, .media). Aqui, só quantas
    // colunas: no computador (--cols-d), 1 ou 2 trabalhos em duas colunas (um só fica no meio, do tamanho de meia
    // largura), 3 e 4 lado a lado, e depois de quatro em quatro ou de três em três, o que deixar a última fileira mais
    // cheia (no empate, quatro); no tablet (--cols-t), de dois em dois, e um só com uns 70% da largura. data-size diz o
    // tamanho dos cartões no computador (big: meia largura, com o nome maior).
    function squares(lis) {
      var n = lis.length, c = n <= 2 ? 2 : n <= 4 ? n : ((3 - n % 3) % 3 < (4 - n % 4) % 4 ? 3 : 4);
      list.style.setProperty('--cols-d', String(c));
      list.style.setProperty('--cols-t', n === 1 ? '1.4' : '2');
      list.dataset.size = c === 2 ? 'big' : c === 3 ? 'mid' : 'small';
    }
    // dealt: depois de uma troca de vista, os cartões novos chegam como cartas sendo dadas, um depois do outro
    function render(dealt) {
      root.classList.toggle('no-work', !items || !items.length);
      list.textContent = ''; sharpList = [];
      if (!items || !items.length) { shownItems = []; build(); drawBar(null); clearWall(); list.hidden = false; return; }      // sem itens, fica o estado vazio (.empty)
      var gs = groups(), open = view ? gs.filter(function (g) { return g.cat.id === view; })[0] : null, made = [];
      if (view && !open) view = null;           // a área aberta ficou sem trabalhos (o dono apagou): de volta às áreas
      drawBar(open);
      list.classList.toggle('is-works', !!open);
      list.hidden = !open;                      // nas áreas, quem aparece é a parede (buildWall)
      if (open) { clearWall(); open.works.forEach(function (it) { var li = wcard(open, it); list.appendChild(li); made.push(li); }); squares(made); }
      else buildWall(gs, dealt);
      preferFull();                             // os cartões já estão na página: dá para medir antes de as fotos baixarem
      if (dealt && !reduced && Element.prototype.animate && made.length) {
        // Chegam como cartas sendo dadas: cada cartão sobe um pouco inclinado (como os da parede) e assenta, um depois do
        // outro (.is-in quando todos chegaram). Só transform e opacity, que a placa de vídeo faz sozinha (antes os cartões se formavam do pó, com um filtro SVG de ruído
        // refeito a cada quadro em cada cartão: era o trecho mais pesado da troca). Enquanto chegam, o mouse por cima não
        // põe fogo neles (js/fx.js); chegando, o de baixo do mouse acende. A barra da área, quando é ela que se abre, chega
        // primeiro.
        var dealing = open && bar ? [bar].concat(made) : made, last = null;
        dealing.forEach(function (el, j) {
          el.classList.add('is-forming');
          last = el.animate([{ opacity: 0, transform: el === bar ? 'translateY(18px)' : 'translateY(40px) rotate(-3deg) scale(0.94)' }, { opacity: 1, transform: 'none' }], { duration: 680, delay: j * 90, easing: 'cubic-bezier(.2, .7, .2, 1)', fill: 'backwards' });
        });
        last.finished.then(function () {
          dealing.forEach(function (el) { el.classList.remove('is-forming'); });
          made.forEach(function (li) { li.classList.add('is-in'); if (window.HRFire) window.HRFire.wake(li); });
        }, function () {});
      } else made.forEach(function (li) { li.classList.add('is-in'); });
    }
    render();
    // Quem chegou pelo link de um trabalho cai direto nele, aberto no visualizador, com a grade de trabalhos atrás (ao
    // fechar, está nela). O "#" no link também pula a apresentação de abertura (ver o script no <head> do index.html).
    // Se o trabalho saiu do portfólio, a página vai para a grade com um aviso.
    function fromLink() {
      var h = hashNow(), sec = document.getElementById('work');
      if (!h || isSection(h) || !items || !items.length) return false;      // sem link, ou link de seção (#about...): como antes
      var item = findLink(h);
      if (sec) sec.scrollIntoView();
      if (!item) { if (box.open) box.close(); if (gone) gone.hidden = false; unmark(); return true; }
      // o visualizador anda pela área do trabalho; com ele já aberto (outro link colado), só troca o que ele mostra:
      // fechar e reabrir apagaria o novo
      var g0 = groupOf(item);
      if (g0 && view !== g0.cat.id) { view = g0.cat.id; render(); }      // atrás da página do trabalho, a área dele aberta
      if (box.open) box.close();
      openPost(item);
      return true;
    }
    // quem chegou por um link de seção (#about, #contact...) e ainda não mexeu na página volta para a seção depois que os
    // trabalhos aparecem (eles empurram tudo o que vem embaixo)
    var moved = false;
    ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (n) { window.addEventListener(n, function () { moved = true; }, { once: true, passive: true }); });
    function land() {
      var id = location.hash.slice(1), t = id && /^[\w-]+$/.test(id) && document.getElementById(id);
      if (t && !moved && items && items.length) t.scrollIntoView();
    }
    // no-cache: o navegador confere com o servidor antes de usar a cópia guardada (o dono publica pelo painel e quer ver na hora)
    if (window.fetch) fetch('/portfolio.json', { cache: 'no-cache' }).then(function (res) { return res.ok ? res.json() : null; }).then(function (d) {
      items = d && Array.isArray(d.items) ? byDate(d.items.filter(function (it) { return it && typeof it.src === 'string'; }).map(fromRoot)) : null;
      cats = readCats(d);
      render();
      if (!fromLink()) land();
    }).catch(function () {});
    // um link de trabalho colado na barra com a página já aberta também abre o trabalho
    window.addEventListener('hashchange', function () { fromLink(); });
    // a troca de idioma: na parede, só os textos (retextWall); numa área aberta, os cartões são refeitos (as fotos já estão
    // prontas e voltam na hora)
    document.addEventListener('langchange', function () { if (!view && !wall.hidden && wall.firstChild) retextWall(); else render(); });
  }

  // ---------- Botão do dono ----------
  // Só aparece no navegador em que o dono já entrou no painel (admin/): o painel deixa ali um sinal ("hr-owner"), que não
  // é a chave e não dá acesso a nada. Para qualquer outro visitante este trecho não faz nada.
  var owner = false; try { owner = localStorage.getItem('hr-owner') === '1' || !!localStorage.getItem('hr-admin-token'); } catch (e) {}
  if (owner) {
    var dev = document.createElement('a');
    dev.className = 'dev'; dev.href = '/admin/';
    dev.setAttribute('aria-label', 'Editar o site'); dev.title = 'Editar o site';
    document.body.appendChild(dev);
  }

  // ---------- Loja: o convite do Discord vem do arquivo que o bot do Notorious publica ----------
  var join = document.querySelector('.store__join');
  if (join && window.fetch) fetch('/notorious/store.json').then(function (res) { return res.ok ? res.json() : null; }).then(function (d) {
    var inv = d && d.invite, url = inv && inv.url;
    if (typeof url !== 'string' || !/^https:\/\/(discord\.gg|discord\.com\/invite)\/[\w-]+$/.test(url)) return;
    if (inv.expiresAt && Date.parse(inv.expiresAt) < Date.now()) return;
    join.href = url; join.hidden = false;
  }).catch(function () {});

  // ---------- Copiar e-mail ----------
  // o rótulo volta sempre ao "Copiar" do idioma da vez (antes, dois cliques seguidos deixavam "Copiado" preso)
  var copyBtn = document.querySelector('.mail__copy'), copyTimer = 0, copyEn = copyBtn && (copyBtn.dataset.en || copyBtn.textContent);
  function copyLabel() { return document.documentElement.lang === 'pt-BR' ? copyBtn.dataset.pt : (copyBtn.dataset.en || copyEn); }
  if (copyBtn) copyBtn.addEventListener('click', function () {
    var pt = document.documentElement.lang === 'pt-BR', done = pt ? copyBtn.dataset.ptDone : copyBtn.dataset.done;
    function ok() {
      clearTimeout(copyTimer);
      copyBtn.textContent = done; copyBtn.classList.add('is-done');
      copyTimer = setTimeout(function () { copyBtn.textContent = copyLabel(); copyBtn.classList.remove('is-done'); }, 1600);
    }
    function fallback() {
      var sel = window.getSelection(), range = document.createRange();
      range.selectNodeContents(document.querySelector('.mail__link')); sel.removeAllRanges(); sel.addRange(range);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(copyBtn.dataset.copy).then(ok, fallback);
    else fallback();
  });
})();
