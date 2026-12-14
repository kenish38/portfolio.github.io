// ===== O cadeado da proposta comercial (a página proposal/ e o painel, admin/) =====
// O site é estático e público (GitHub Pages; o repositório também é público): a proposta não pode ir para lá em texto.
// Ela vai criptografada (AES-GCM, 256 bits), e só abre com um código de acesso que vale 1 hora.
//
// Como funciona, sem servidor:
//   - O dono tem uma "chave da proposta" (aleatória, 160 bits), que fica só no navegador dele (o painel guarda). Dela saem
//     os códigos: um para cada intervalo de 10 minutos (o "slot"), calculado com HMAC-SHA256(chave, geração e slot). Só
//     quem tem a chave sabe qual é o código de um slot.
//   - Ao publicar, o painel sorteia uma chave nova para o conteúdo (K) e guarda, para cada slot dos próximos 14 dias (e
//     dos últimos 70 minutos, para os códigos já entregues continuarem valendo), o K trancado com o código daquele slot
//     (PBKDF2-SHA256, 40 mil rodadas, e AES-GCM). Sem um código, achar o K na força bruta levaria séculos de placa de
//     vídeo (o código tem 50 bits sorteados, e cada tentativa custa as 40 mil rodadas).
//   - Um código vale do slot em que foi gerado até 70 minutos depois do começo dele (de 60 a 70 minutos, então). A página
//     confere a hora pelo relógio do servidor do GitHub (o cabeçalho Date da resposta), e não pelo do computador de quem
//     abre: mudar o relógio do computador não reabre um código vencido.
//   - O código traz o slot nos 2 primeiros caracteres (o resto do slot por 1024): a página sabe qual tranca tentar, e só
//     faz uma conta lenta por tentativa.
//   - A "geração" muda quando o dono expira todos os códigos de uma vez (ou começa outra proposta): os códigos são outros.
//   - O dono também tem o K trancado com a própria chave (HKDF), para o painel abrir a proposta publicada e editar, em
//     qualquer aparelho com a chave.
// O limite de um site sem servidor (o dono sabe e aceitou): quem já teve um código válido e entende de programação
// consegue, com as ferramentas do navegador, pular a conferência da hora e abrir a versão publicada enquanto ela estiver
// no site. Por isso cada publicação vai num arquivo de nome novo em w/ (a limpeza do histórico, tools/limpar-historico.sh,
// tira do histórico do git o arquivo que saiu do site), e "Expirar todos os códigos agora", no painel, troca tudo.
(function (root) {
  'use strict';
  var SLOT = 600;              // segundos de cada slot (10 minutos)
  var WINDOW = 7;              // slots que um código vale, contando o dele: de 60 a 70 minutos
  var AHEAD = 1;               // um slot de folga para o relógio do aparelho do dono adiantado em relação ao servidor
  var DAYS = 14;               // dias de códigos prontos a cada publicação (depois disso, publicar de novo)
  var ITER = 40000;            // rodadas do PBKDF2 (cada tentativa de adivinhar um código custa isso)
  var LEN = 12, TAG = 2;       // o código: 12 caracteres, os 2 primeiros são o slot (os outros 10, 50 bits sorteados)
  var ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';      // base 32 de Crockford: sem I, L, O e U, que confundem
  var S = root.crypto && root.crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
  var ZERO_IV = new Uint8Array(12);                  // cada tranca tem uma chave só dela (PBKDF2 com sal e slot): o IV fixo não se repete com a mesma chave

  function slotAt(ms) { return Math.floor(ms / 1000 / SLOT); }
  function untilOf(slot) { return (slot + WINDOW) * SLOT * 1000; }         // quando o código daquele slot vence (ms)
  // o que a pessoa digitou: maiúsculas, sem espaços e traços; O vira 0, e I e L viram 1 (como no Crockford)
  function norm(v) { return String(v || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-HJKMNP-TV-Z]/g, ''); }
  function pretty(code) { return String(code || '').replace(/(.{4})(?=.)/g, '$1-'); }
  function mod(n, m) { return ((n % m) + m) % m; }
  function tagOf(slot) { var t = mod(slot, 1024); return ABC[t >> 5] + ABC[t & 31]; }
  // o slot de um código, entre os que ainda valem agora; -1 se nenhum (vencido ou inválido)
  function slotOf(code, now) {
    var t = ABC.indexOf(code.charAt(0)) * 32 + ABC.indexOf(code.charAt(1));
    for (var d = -AHEAD; d < WINDOW; d++) if (mod(now - d, 1024) === t) return now - d;
    return -1;
  }
  function b32(bytes, n) {             // os primeiros n caracteres (5 bits cada) dos bytes
    var out = '', bits = 0, val = 0, i = 0;
    while (out.length < n) {
      if (bits < 5) { val = ((val << 8) | bytes[i++]) & 0xffff; bits += 8; }
      out += ABC[(val >> (bits - 5)) & 31]; bits -= 5;
    }
    return out;
  }
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(s) { var b = atob(String(s || '')), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function cat(a, b) { var u = new Uint8Array(a.length + b.length); u.set(a); u.set(b, a.length); return u; }
  function be32(n) { return new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]); }
  function rand(n) { return root.crypto.getRandomValues(new Uint8Array(n)); }
  function fail(why) { var e = new Error(why); e.why = why; return e; }

  // a chave que tranca o K de um slot: PBKDF2 do código, com o sal do arquivo e o número do slot
  function kek(code, salt, slot, it, uses) {
    return S.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return S.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: cat(salt, be32(slot)), iterations: it }, base, { name: 'AES-GCM', length: 256 }, false, uses);
    });
  }
  function aes(raw, uses) { return S.importKey('raw', raw, 'AES-GCM', false, uses); }
  function ownerKey(master, salt) {    // a tranca do dono (para o painel editar): HKDF da chave da proposta
    return S.importKey('raw', enc.encode(master), 'HKDF', false, ['deriveKey']).then(function (base) {
      return S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: salt, info: enc.encode('hrp-owner') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function openBox(K, box) { return S.decrypt({ name: 'AES-GCM', iv: box.subarray(0, 12) }, K, box.subarray(12)).then(function (p) { return JSON.parse(dec.decode(p)); }); }

  // A página: abre o arquivo publicado com o código. now: a hora do servidor (ms). Devolve { data, until } ou falha com
  // why = 'expired' (vencido, ou de outra hora) ou 'wrong' (não confere).
  function open(file, code, now) {
    if (!S) return Promise.reject(fail('old'));
    code = norm(code);
    if (code.length !== LEN) return Promise.reject(fail('wrong'));
    var s = slotOf(code, slotAt(now)), i = s - file.from;
    if (s < 0 || i < 0 || i >= file.n) return Promise.reject(fail('expired'));
    var salt = unb64(file.salt), keys = unb64(file.keys), box = unb64(file.box);
    return kek(code, salt, s, file.it, ['decrypt']).then(function (k) {
      return S.decrypt({ name: 'AES-GCM', iv: ZERO_IV }, k, keys.subarray(i * 48, i * 48 + 48));
    }).then(function (raw) { return aes(raw, ['decrypt']); }).then(function (K) { return openBox(K, box); }).then(function (data) {
      return { data: data, until: untilOf(s) };
    }, function (e) { throw e && e.why ? e : fail('wrong'); });
  }

  // ---- o painel ----
  function newKey() { return b32(rand(20), 32); }                       // 160 bits, em 32 caracteres
  function goodKey(k) { return /^[0-9A-HJKMNP-TV-Z]{32}$/.test(k); }
  // o código de um slot: os 2 caracteres do slot e 10 do HMAC da chave (50 bits)
  function codeFor(master, gen, slot) {
    return S.importKey('raw', enc.encode(master), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']).then(function (hk) {
      return S.sign('HMAC', hk, enc.encode('hrp1|' + gen + '|' + slot));
    }).then(function (sig) { return tagOf(slot) + b32(new Uint8Array(sig), LEN - TAG); });
  }
  // tranca a proposta (content) para os slots de agora (menos os últimos 70 minutos) até daqui a DAYS dias.
  // opts: { master, gen, lang, now (ms, a hora do servidor) }; step(feitos, total) mostra o andamento
  function seal(content, opts, step) {
    var salt = rand(16), K = rand(32), from = slotAt(opts.now) - WINDOW, n = DAYS * 86400 / SLOT + WINDOW;
    var keys = new Uint8Array(n * 48), done = 0, hk;
    return S.importKey('raw', enc.encode(opts.master), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']).then(function (k) {
      hk = k;
      function one(i) {
        var s = from + i;
        return S.sign('HMAC', hk, enc.encode('hrp1|' + opts.gen + '|' + s)).then(function (sig) {
          return kek(tagOf(s) + b32(new Uint8Array(sig), LEN - TAG), salt, s, ITER, ['encrypt']);
        }).then(function (k2) { return S.encrypt({ name: 'AES-GCM', iv: ZERO_IV }, k2, K); }).then(function (ct) {
          keys.set(new Uint8Array(ct), i * 48); done++;
          if (step && (done % 64 === 0 || done === n)) step(done, n);
        });
      }
      // de 8 em 8 ao mesmo tempo (o navegador usa os núcleos do processador)
      var next = 0;
      function lane() { if (next >= n) return Promise.resolve(); var i = next++; return one(i).then(lane); }
      var lanes = []; for (var l = 0; l < 8; l++) lanes.push(lane());
      return Promise.all(lanes);
    }).then(function () {
      return Promise.all([aes(K, ['encrypt']), ownerKey(opts.master, salt)]);
    }).then(function (ks) {
      var iv1 = rand(12), iv2 = rand(12);
      return Promise.all([
        S.encrypt({ name: 'AES-GCM', iv: iv1 }, ks[0], enc.encode(JSON.stringify(content))),
        S.encrypt({ name: 'AES-GCM', iv: iv2 }, ks[1], K)
      ]).then(function (c) {
        return { v: 1, lang: opts.lang === 'pt' ? 'pt' : 'en', gen: opts.gen, from: from, n: n, it: ITER, salt: b64(salt), keys: b64(keys),
          owner: b64(cat(iv2, new Uint8Array(c[1]))), box: b64(cat(iv1, new Uint8Array(c[0]))) };
      });
    });
  }
  // o painel abre a proposta publicada com a chave do dono; null se a chave não é a dela
  function unseal(file, master) {
    var salt = unb64(file.salt), owner = unb64(file.owner);
    return ownerKey(master, salt).then(function (ok) {
      return S.decrypt({ name: 'AES-GCM', iv: owner.subarray(0, 12) }, ok, owner.subarray(12));
    }).then(function (raw) { return aes(raw, ['decrypt']); }).then(function (K) { return openBox(K, unb64(file.box)); }, function () { return null; });
  }
  // até quando há códigos prontos no arquivo publicado (ms)
  function readyUntil(file) { return (file.from + file.n) * SLOT * 1000; }

  root.HRLock = { SLOT: SLOT, WINDOW: WINDOW, DAYS: DAYS, LEN: LEN, slotAt: slotAt, untilOf: untilOf, norm: norm, pretty: pretty,
    open: open, newKey: newKey, goodKey: goodKey, codeFor: codeFor, seal: seal, unseal: unseal, readyUntil: readyUntil };
})(typeof self !== 'undefined' ? self : this);
