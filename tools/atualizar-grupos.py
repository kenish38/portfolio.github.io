#!/usr/bin/env python3
# Atualiza a faixa "Grupos em que já trabalhei" (index.html, #groups) e o llms.txt a partir de tools/grupos.json:
#   - busca no Roblox os membros de cada grupo (somando, quando o cartão tem mais de um grupo), o selo de verificado e a
#     foto de cada um (192 x 192, WebP sem perda, em img/; só troca a que mudou);
#   - busca as visitas e os jogadores ao mesmo tempo de cada grupo pela "fonte" dele no grupos.json: "jogos-do-grupo" (a
#     soma dos jogos públicos do grupo no Roblox) ou o endereço de um site de estúdio (hoje, o da DT Studios: a mesma soma que
#     o site dele mostra em "Total Visits" e "Current Active"); sem fonte, valem os números escritos no grupos.json;
#   - não troca nada se uma busca falhar ou trouxer número estranho (visitas caindo mais de 20%, ninguém jogando): sai com
#     erro e o site continua com os números e a data da última vez (o GitHub avisa o dono por e-mail);
#   - põe a data de hoje como "Números atualizados em";
#   - refaz os cartões e a soma de cima no index.html (entre <!-- grupos: começo --> e <!-- grupos: fim -->), o trecho dos
#     grupos no modelo do llms.txt (admin/share.js, entre // grupos: começo e // grupos: fim) e o próprio llms.txt;
#   - busca os jogos em que ele contribuiu (a lista é tools/jogos.json, que o painel grava): o nome, quem fez, as visitas, os
#     favoritos, os jogadores agora e a capa (768 x 432, em img/grupo-jogo-<lugar>.webp), e guarda tudo em "jogos", no
#     tools/grupos.json, com o maior número de jogadores ao mesmo tempo que ele já viu ("picoVisto": se um dia passar do pico
#     histórico que o dono informou no painel, vale ele); o site (js/games.js)
#     monta os cartões com os dois arquivos. Também refaz o trecho dos jogos no modelo do llms.txt (// jogos: começo e fim).
#   - busca a loja de UGC dele ("lojas", no grupos.json: a Raven Cat): os membros, quantas peças estão à venda, o ícone e as
#     10 últimas peças postadas no catálogo, com a foto (img/grupo-loja-*.webp), e refaz o painel dela no index.html (entre <!-- lojas: começo --> e
#     <!-- lojas: fim -->). Se essa busca falhar, fica o de antes e o resto segue;
#     (Os jogos moram no grupos.json e as capas em img/grupo-*: é o que a atualização diária já envia, sem mudar a automação.)
# Roda sozinho todo dia pelo GitHub Actions (.github/workflows/atualizar-grupos.yml), que publica o resultado no main.
# Uso, da pasta do repositório:
#   python3 tools/atualizar-grupos.py               busca no Roblox e refaz tudo
#   python3 tools/atualizar-grupos.py --sem-rede    só refaz os textos com o que está no grupos.json (a data não muda)
# Precisa do curl, do Pillow (pip install pillow) e, para o llms.txt, do node.
import datetime, html, io, json, math, os, re, subprocess, sys, time
from urllib.parse import urljoin

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'tools', 'grupos.json')
LISTA = os.path.join(ROOT, 'tools', 'jogos.json')     # os jogos em que ele contribuiu: o painel grava (link, o que fez, nome, pico)
MES = {'pt': ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
       'en': ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']}
MES_LONGO = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']


def baixar(url):
    return subprocess.run(['curl', '-sfL', '--retry', '3', '--retry-delay', '10', '--retry-all-errors', '--max-time', '40', url], check=True, capture_output=True).stdout


def json_de(url):
    return json.loads(baixar(url))


# ---------- as visitas e os jogadores ao mesmo tempo de cada grupo ----------
def perto(a, b):                    # duas leituras que concordam (diferença de até 3%)
    return abs(a - b) <= 0.03 * max(a, b, 1)


def numeros_jogos(ids, antes):     # a soma dos jogos públicos dos grupos no Roblox
    def ler():
        jogos = []
        for gid in ids:
            cursor = ''
            while True:
                d = json_de('https://games.roblox.com/v2/groups/%d/games?accessFilter=Public&limit=100&sortOrder=Asc%s' % (gid, '&cursor=' + cursor if cursor else ''))
                jogos += [int(x['id']) for x in d.get('data', [])]
                cursor = d.get('nextPageCursor') or ''
                if not cursor:
                    break
        if not jogos:
            raise RuntimeError('o Roblox não devolveu nenhum jogo do grupo')
        return jogos_roblox(jogos) + (len(jogos),)
    v, j, n = ler()
    if v >= (antes or 0) * 0.8:
        return v, j, n, False
    # caiu mais de 20% (um jogo saiu do grupo ou ficou privado?): lê de novo daqui a pouco; se as duas leituras concordam,
    # a queda é de verdade
    print('  as visitas caíram para %s: lendo de novo' % v)
    time.sleep(30)
    v2, j2, n2 = ler()
    return v2, j2, n2, perto(v, v2)


def jogos_roblox(ids):              # a soma das visitas e dos jogadores de uma lista de jogos (universeIds), direto no Roblox
    visitas = jogando = 0
    for i in range(0, len(ids), 50):
        for x in json_de('https://games.roblox.com/v1/games?universeIds=' + ','.join(map(str, ids[i:i + 50])))['data']:
            visitas += int(x.get('visits') or 0)
            jogando += int(x.get('playing') or 0)
    return visitas, jogando


_sites = {}
def scripts_do_site(site):          # os scripts do site do estúdio, onde estão a lista de jogos e a logo (baixados uma vez por rodada)
    if site not in _sites:
        pagina = baixar(site).decode('utf-8', 'replace')
        _sites[site] = ''.join(baixar(urljoin(site, src)).decode('utf-8', 'replace') for src in re.findall(r'<script[^>]+src="([^"]+\.js)"', pagina))
    return _sites[site]


def numeros_site(site, antes):      # o que o site da DT Studios mostra: a soma dos jogos da lista dele, pela função dele
    # a lista de jogos é lida do site a cada rodada: jogo que entra ou sai da lista dele entra ou sai da conta sozinho
    ids = list(dict.fromkeys(re.findall(r'universeId:(\d+)', scripts_do_site(site))))    # sem repetir (o site soma cada jogo uma vez)
    if len(ids) < 5:
        raise RuntimeError('não achei a lista de jogos no site (%d)' % len(ids))
    # a função do site às vezes responde pela metade (no ensaio, uma vez, 49 milhões em vez de 607): tenta de novo e, se
    # continuar estranho, faz a mesma conta direto no Roblox, com a mesma lista de jogos (dá o mesmo número)
    ultimo = None
    for tentativa in range(3):
        try:
            stats = json.loads(baixar(urljoin(site, '/.netlify/functions/game-stats?ids=' + ','.join(ids))))
            visitas = sum(int(v.get('visits') or 0) for v in stats.values())
            jogando = sum(int(v.get('playing') or 0) for v in stats.values())
            if visitas >= (antes or 0) * 0.8 and jogando > 0:
                return visitas, jogando, len(ids), False
            ultimo = visitas
            print('  a função do site respondeu %s visitas e %s jogando: tentando de novo' % (visitas, jogando))
        except (subprocess.CalledProcessError, ValueError, AttributeError) as err:
            print('  a função do site falhou (%s): tentando de novo' % type(err).__name__)
        time.sleep(20)
    visitas, jogando = jogos_roblox(ids)
    print('  conta feita direto no Roblox, com os %d jogos da lista do site: %s visitas' % (len(ids), visitas))
    # a função do site e o Roblox concordam num número menor: a lista do site mudou (saiu um jogo), e a queda é de verdade
    return visitas, jogando, len(ids), ultimo is not None and perto(visitas, ultimo)


def conferir(g, visitas, jogando, confirmado):   # número estranho não entra (o site fica com o da última vez)
    antes = g.get('visitas') or 0
    if visitas < antes * 0.8:
        if not confirmado:
            raise RuntimeError('%s: as visitas caíram de %s para %s' % (g['nome'], antes, visitas))
        print('  %s: as visitas caíram de %s para %s, e duas leituras confirmam (a lista de jogos mudou)' % (g['nome'], antes, visitas))
    if jogando <= 0:
        raise RuntimeError('%s: ninguém jogando (%s)' % (g['nome'], jogando))


# ---------- os números, do jeito do site (arredondados para baixo: nunca mais do que é) ----------
def curto(n, lang):            # 1606350044 -> 1.6B / 1,6 bi; 4151082 -> 4.1M / 4,1 mi; 207104 -> 207K / 207 mil
    if n >= 1_000_000_000:
        v = math.floor(n / 100_000_000) / 10
        t = ('%.1f' % v).rstrip('0').rstrip('.')
        return t + 'B' if lang == 'en' else t.replace('.', ',') + ' bi'
    if n >= 1_000_000:
        v = math.floor(n / 100_000) / 10
        t = ('%.1f' % v).rstrip('0').rstrip('.')
        return t + 'M' if lang == 'en' else t.replace('.', ',') + ' mi'
    if n >= 1000:
        return '%dK' % (n // 1000) if lang == 'en' else '%d mil' % (n // 1000)
    return str(n)


def jogando(n, lang, k=True):  # arredondado para baixo na centena (o dono pediu): 107 -> 100+; abaixo de 100, na dezena (57 -> 50+);
    # acima de mil, em "k" (o dono achou mais bonito que 1.700+): 1790 -> 1.7k+ / 1,7k+; 16205 -> 16.2k+ / 16,2k+; 1000 -> 1k+;
    # em milhão, como os outros números (1.2M+ / 1,2 mi+). Com k=False (o llms.txt), o número inteiro: 1,700+.
    # Antes, 1K+ / +1 mil, e 1.698 jogando aparecia só como "+1 mil"
    if n >= 1_000_000:
        return (curto(n, lang) if k else longo(n)) + '+'
    v = n // 100 * 100 if n >= 100 else n // 10 * 10 if n >= 10 else n
    if k and v >= 1000:
        t = ('%.1f' % (v / 1000)).rstrip('0').rstrip('.')
        return (t if lang == 'en' else t.replace('.', ',')) + 'k+'
    t = '{:,}'.format(v)
    return (t if lang == 'en' else t.replace(',', '.')) + '+'


def longo(n):                  # para o llms.txt: 1.6 billion, 4.1 million, 604.1 million, 10,000+
    if n >= 1_000_000_000:
        return ('%.1f' % (math.floor(n / 100_000_000) / 10)).rstrip('0').rstrip('.') + ' billion'
    if n >= 1_000_000:
        return ('%.1f' % (math.floor(n / 100_000) / 10)).rstrip('0').rstrip('.') + ' million'
    return '{:,}'.format(n)


def extenso(n, lang):         # 11000000000 -> 11 bilhões / 11 billion; 10000000 -> 10 milhões; 100000 -> 100 mil / 100,000
    if n >= 1_000_000_000:
        v = n // 1_000_000_000
        return '%d billion' % v if lang == 'en' else '%d %s' % (v, 'bilhão' if v == 1 else 'bilhões')
    if n >= 1_000_000:
        v = n // 1_000_000
        return '%d million' % v if lang == 'en' else '%d %s' % (v, 'milhão' if v == 1 else 'milhões')
    if n >= 1000:
        return '{:,}'.format(n) if lang == 'en' else '%d mil' % (n // 1000)
    return str(n)


def comissoes(d, chave):       # a frase das comissões rápidas (en, pt ou llms), com os números por extenso
    c = d['comissoes']; lang = 'pt' if chave == 'pt' else 'en'
    t = c[chave]
    for k in ('visitas', 'membros', 'jogando'):
        t = t.replace('{%s}' % k, extenso(c[k], lang))
    return t


def comissoes_html(d):         # a mesma frase no site: os números em negrito (<strong>) e o resto em pedaços com data-pt
    # (o js/i18n.js troca o texto de cada elemento inteiro, então o negrito não pode ficar dentro de um texto traduzido)
    import re
    c = d['comissoes']
    partes = {lang: re.split(r'\{(visitas|membros|jogando)\}', c[lang]) for lang in ('en', 'pt')}
    en, pt = partes['en'], partes['pt']
    if len(en) != len(pt) or en[1::2] != pt[1::2]:
        sys.exit('grupos.json: as frases das comissões em inglês e em português precisam ter os mesmos números, na mesma ordem')
    out = ''
    for i, (a, b) in enumerate(zip(en, pt)):
        if i % 2:              # um número: 11 billion / 11 bilhões
            out += '<strong data-pt="%s">%s</strong>' % (e(extenso(c[a], 'pt')), e(extenso(c[a], 'en')))
            continue
        if not a.strip() and not b.strip():
            out += a
            continue
        ea, eb = a[:len(a) - len(a.lstrip())], a[len(a.rstrip()):]
        pa, pb = b[:len(b) - len(b.lstrip())], b[len(b.rstrip()):]
        if (ea, eb) != (pa, pb):
            sys.exit('grupos.json: nas frases das comissões, os espaços em volta de cada número precisam ser iguais em inglês e em português')
        out += ea + '<span data-pt="%s">%s</span>' % (e(b.strip()), e(a.strip())) + eb
    return out


def periodo(g, lang):          # ago 2025 – hoje / set – nov 2026 / Sep – Nov 2026
    def parte(s):
        y, m = s.split('-')
        return int(y), int(m)
    y1, m1 = parte(g['de'])
    a = '<time datetime="%s" data-pt="%s">%s</time>'
    if g.get('ate'):
        y2, m2 = parte(g['ate'])
        ini = (MES['pt'][m1 - 1], MES['en'][m1 - 1]) if y1 == y2 else ('%s %d' % (MES['pt'][m1 - 1], y1), '%s %d' % (MES['en'][m1 - 1], y1))
        fim = a % (g['ate'], '%s %d' % (MES['pt'][m2 - 1], y2), '%s %d' % (MES['en'][m2 - 1], y2))
    else:
        ini = ('%s %d' % (MES['pt'][m1 - 1], y1), '%s %d' % (MES['en'][m1 - 1], y1))
        fim = '<span data-pt="hoje">present</span>'
    return (a % (g['de'], ini[0], ini[1])) + ' – ' + fim


def soma(total_membros, total_visitas):
    mi = total_membros // 1_000_000
    m_en = 'over %d million members' % mi
    m_pt = 'mais de %d %s de membros' % (mi, 'milhão' if mi == 1 else 'milhões')
    if total_visitas >= 1_000_000_000:
        bi = total_visitas // 1_000_000_000
        v_en, v_pt = '%d billion visits' % bi, '%d %s de visitas' % (bi, 'bilhão' if bi == 1 else 'bilhões')
    else:
        v = total_visitas // 1_000_000
        v_en, v_pt = '%d million visits' % v, '%d %s de visitas' % (v, 'milhão' if v == 1 else 'milhões')
    return 'Together: %s and %s on Roblox.' % (m_en, v_en), 'Juntos: %s e %s no Roblox.' % (m_pt, v_pt), m_en, v_en


def e(t):
    return html.escape(t, quote=True)


def link(gid):
    return 'https://www.roblox.com/share/g/%d' % gid


# ---------- o HTML dos cartões ----------
def cartao(g):
    out = []
    main = g.get('principal')
    cls = 'group' + (' group--main' if main else '') + (' group--tinted group--tom-%s' % g['tom'] if g.get('tom') else '') + ('' if g.get('link') else ' group--static')
    out.append('        <li class="%s">' % cls)
    out.append('          <img class="group__icon%s" src="%s" width="76" height="76" alt="" loading="lazy" decoding="async">' % (' group__icon--clear' if g.get('fotoClara') else '', g['foto']))
    out.append('          <div class="group__text">')
    nome = e(g['nome'])
    if g.get('link'):
        if g.get('site'):            # o cartão leva ao site do estúdio, não aos grupos (o dono pediu)
            alvo, extra_en, extra_pt = g['site'], " (opens the studio's website)", ' (abre o site do estúdio)'
        else:
            alvo = link(g['ids'][0])
            extra_en = ' (opens the %s group on Roblox)' % e(g['grupos'][0]) if len(g['ids']) > 1 else ' (opens the group on Roblox)'
            extra_pt = ' (abre o grupo %s no Roblox)' % e(g['grupos'][0]) if len(g['ids']) > 1 else ' (abre o grupo no Roblox)'
        nome = '<a class="group__link" href="%s" target="_blank" rel="noopener">%s<span class="visually-hidden" data-pt="%s">%s</span></a>' % (e(alvo), nome, extra_pt, extra_en)
    if g.get('verificado'):
        nome += '<span class="group__verified" role="img" aria-label="(verified)" data-pt-aria-label="(verificado)"></span>'
    if main:
        nome += '<span class="group__main" data-pt="Estúdio principal">Main studio</span>'
    out.append('            <h3 class="group__name">%s</h3>' % nome)
    # os estúdios: só os membros e as visitas (o dono pediu: os jogadores agora e o que ele fez em cada jogo ficam nos cartões
    # da seção dos jogos); o estúdio principal, sem números, continua com o cargo dele
    if g.get('numeros', True):
        out.append('            <dl class="group__stats">')
        out.append('              <div><dt data-pt="membros">members</dt><dd data-pt="%s">%s</dd></div>' % (curto(g['membros'], 'pt'), curto(g['membros'], 'en')))
        out.append('              <div><dt data-pt="visitas">visits</dt><dd data-pt="%s">%s</dd></div>' % (curto(g['visitas'], 'pt'), curto(g['visitas'], 'en')))
        out.append('            </dl>')
    if main:
        pp = g['papel']
        out.append('            <p class="group__role"%s>%s</p>' % ('' if pp['pt'] == pp['en'] else ' data-pt="%s"' % e(pp['pt']), e(pp['en'])))
    out.append('            <p class="group__period">%s</p>' % periodo(g, 'pt'))
    if len(g['ids']) > 1:            # os grupos de onde saem os membros: só o nome, quando o cartão leva ao site do estúdio
        if g.get('site'):            # só o grupo principal (o dono pediu); os membros continuam sendo os dos dois
            out.append('            <p class="group__groups"><span data-pt="Grupo no Roblox:">Roblox group:</span> %s</p>' % e(g['grupos'][0]))
        else:
            ls = ['<a href="%s" target="_blank" rel="noopener">%s</a>' % (link(i), e(n)) for i, n in zip(g['ids'], g['grupos'])]
            out.append('            <p class="group__groups"><span data-pt="Grupos:">Groups:</span> %s <span data-pt="e">and</span> %s</p>' % (', '.join(ls[:-1]), ls[-1]))
    out.append('          </div>')
    if g.get('link'):
        out.append('          <span class="group__out" aria-hidden="true"></span>')
    out.append('        </li>')
    return out


def html_bloco(d, lead_en, lead_pt):
    y, m, dia = map(int, d['atualizado'].split('-'))
    linhas = ['      <!-- grupos: começo (feito por tools/atualizar-grupos.py, a partir de tools/grupos.json: não mude à mão) -->',
              '      <header class="groups__head">',
              '        <h2 class="groups__title" id="groups-title" data-pt="Grupos em que já trabalhei">Groups I\'ve worked with</h2>',
              '        <p class="groups__lead" data-pt="%s">%s</p>' % (e(lead_pt), e(lead_en)),
              '      </header>',
              '      <ul class="groups__list">']
    for g in d['grupos']:
        linhas += cartao(g)
    nota = d.get('nota')
    linhas += ['      </ul>']
    if d.get('comissoes'):
        linhas += ['      <p class="groups__extra">%s</p>' % comissoes_html(d)]
    linhas += (['      <p class="groups__note" data-pt="%s">%s</p>' % (e(nota['pt']), e(nota['en']))] if nota else []) + [
               '      <p class="groups__when"><span data-pt="Números atualizados todo dia, o último em">Numbers updated every day, last on</span> <time datetime="%s" data-pt="%d %s %d">%s %d, %d</time></p>' % (d['atualizado'], dia, MES['pt'][m - 1], y, MES['en'][m - 1], dia, y),
               '      <!-- grupos: fim -->']
    return '\n'.join(linhas) + '\n'


def js(t):
    return "'" + t.replace('\\', '\\\\').replace("'", "\\'") + "'"


def llms_bloco(d, m_en, v_en):
    y, m, dia = map(int, d['atualizado'].split('-'))
    quando = '%s %d, %d' % (MES_LONGO[m - 1], dia, y)
    main = [g for g in d['grupos'] if g.get('principal')]
    outros = [g for g in d['grupos'] if not g.get('principal')]
    intro = ((main[0]['llms'] + ' He has also worked with these groups, together ') if main else 'Together, ') + '%s and over %s (numbers updated %s):' % (m_en, v_en, quando)
    linhas = ["    // grupos: começo (feito por tools/atualizar-grupos.py, a partir de tools/grupos.json: não mude à mão)",
              "    '## Roblox groups he has worked with',", "    '',", '    ' + js(intro) + ',', "    '',"]
    for g in outros:
        t = g['llms'].replace('{membros}', longo(g['membros'])).replace('{visitas}', longo(g['visitas'])).replace('{jogando}', jogando(g['jogando'], 'en', k=False))
        linhas.append('    ' + js('- ' + t) + ',')
    if d.get('comissoes'):
        linhas += ["    '',", '    ' + js(comissoes(d, 'llms')) + ',']
    if d.get('nota'):
        linhas += ["    '',", '    ' + js(d['nota']['llms']) + ',']
    linhas += ["    '',", '    // grupos: fim']
    return '\n'.join(linhas) + '\n'


def trocar(texto, ini, fim, novo, nome):
    i, j = texto.find(ini), texto.find(fim)
    if i < 0 or j < 0:
        sys.exit('Não achei as marcas %r e %r em %s.' % (ini, fim, nome))
    i = texto.rfind('\n', 0, i) + 1
    j = texto.find('\n', j) + 1
    return texto[:i] + novo + texto[j:]


# ---------- os jogos em que ele contribuiu (tools/jogos.json) ----------
def nome_limpo(s):            # "[NOW! ] Sailor Piece" -> Sailor Piece; "Noob Army Tycoon ⚔️" -> Noob Army Tycoon
    emoji = '[\U0001F000-\U0001FFFF\u2190-\u21FF\u2300-\u23FF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D]'
    t = re.sub(emoji, '', str(s or ''))   # os emojis primeiro: um emoji na beira esconderia a etiqueta ("🔥 [UPD 5] ...")
    tag = r'(\[[^\]]*\]|\([^)]*\)|【[^】]*】|\{[^}]*\})'
    while True:               # as etiquetas do começo e do fim ([UPD], (NEW), 【EVENT】...), quantas houver
        u = re.sub(r'\s*' + tag + r'\s*$', '', re.sub(r'^\s*' + tag + r'\s*', '', t))
        if u == t:
            break
        t = u
    t = re.sub(r'\s+', ' ', t).strip(' -|·•:')
    return t or str(s or '').strip()


def lista_jogos():            # a lista do painel, na ordem dele, sem lugar repetido nem inválido
    try:
        d = json.load(open(LISTA, encoding='utf-8'))
    except FileNotFoundError:
        return []
    out, vistos = [], set()
    for j in d.get('jogos') or []:
        try:
            lugar = int(j.get('lugar'))
        except (TypeError, ValueError):
            continue
        if lugar > 0 and lugar not in vistos:
            vistos.add(lugar)
            out.append(dict(j, lugar=lugar))
    return out


def capa_jogo(lugar, url, s):  # a capa do jogo (a imagem larga da página dele no Roblox), em img/grupo-jogo-<lugar>.webp
    rel = 'img/grupo-jogo-%d.webp' % lugar
    alvo = os.path.join(ROOT, rel)
    if s.get('capaUrl') == url and os.path.exists(alvo):
        s['capa'] = rel
        return False
    from PIL import Image
    im = Image.open(io.BytesIO(baixar(url)))
    im.load()
    im = im.convert('RGB')
    if im.size != (768, 432):
        im = im.resize((768, 432), Image.LANCZOS)
    # com perda, mas alta (uns 60 KB): é a capa do Roblox, mostrada com uns 340 px de largura, e não um trabalho do dono
    im.save(alvo, 'WEBP', quality=86, method=6)
    s['capa'], s['capaUrl'] = rel, url
    return True


def buscar_jogos(d):
    lista, velhos, novos = lista_jogos(), d.get('jogos') or {}, {}
    for j in lista:
        k = str(j['lugar'])
        s = dict(velhos.get(k) or {})
        if not s.get('universo'):          # o jogo (universe) do link (place): uma vez só, depois fica guardado
            try:
                s['universo'] = int(json_de('https://apis.roblox.com/universes/v1/places/%d/universe' % j['lugar']).get('universeId') or 0)
            except subprocess.CalledProcessError as err:
                if err.returncode != 22:   # 22: o Roblox respondeu que não existe (link errado); o resto é falha de rede
                    raise
                s['universo'] = 0
            if not s['universo']:
                s['erro'] = 'o Roblox não achou o jogo deste link'
                print('  jogo %s: o Roblox não achou o jogo deste link' % k)
        novos[k] = s
    ids = [s['universo'] for s in novos.values() if s.get('universo')]
    info, capas = {}, {}
    for i in range(0, len(ids), 50):
        parte = ','.join(map(str, ids[i:i + 50]))
        for x in json_de('https://games.roblox.com/v1/games?universeIds=' + parte)['data']:
            info[int(x['id'])] = x
        for x in json_de('https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=%s&countPerUniverse=1&size=768x432&format=Png&defaults=true' % parte)['data']:
            t = (x.get('thumbnails') or [{}])[0]
            if t.get('state') == 'Completed' and t.get('imageUrl'):
                capas[int(x['universeId'])] = t['imageUrl']
    hoje = datetime.date.today().isoformat()
    # de que estúdio dos grupos é cada jogo (o cartão pega a cor dele): o do grupo dono do jogo no Roblox ou, para um estúdio
    # com site (a DT Studios), o que tem o jogo na lista do site (muitos jogos dela são publicados por outros grupos)
    def estudio(u, c):
        for g in d['grupos']:
            if int(c.get('id') or 0) in g['ids'] and (c.get('type') or '') == 'Group':
                return g['nome']
            f = g.get('fonte') or ''
            if f.startswith('http') and str(u) in set(re.findall(r'universeId:(\d+)', scripts_do_site(f))):
                return g['nome']
        return ''
    for k, s in novos.items():
        u = s.get('universo')
        x = info.get(u)
        if not x:
            if u:
                s['erro'] = 'o Roblox não devolveu os dados do jogo'
                print('  jogo %s: o Roblox não devolveu os dados' % k)
            continue
        visitas = int(x.get('visits') or 0)
        if visitas < (s.get('visitas') or 0) * 0.8:     # número estranho (o Roblox às vezes responde pela metade): fica o de antes
            print('  jogo %s: as visitas caíram de %s para %s; fica o número de antes' % (k, s.get('visitas'), visitas))
            visitas = s['visitas']
        c = x.get('creator') or {}
        s.pop('erro', None)
        s.update(nome=nome_limpo(x.get('name')), nomeRoblox=x.get('name') or '', lugarRaiz=int(x.get('rootPlaceId') or k),
                 criador={'nome': c.get('name') or '', 'tipo': c.get('type') or '', 'id': int(c.get('id') or 0), 'verificado': bool(c.get('hasVerifiedBadge'))},
                 visitas=visitas, favoritos=max(0, int(x.get('favoritedCount') or 0)), jogando=max(0, int(x.get('playing') or 0)))   # o Roblox às vezes manda favoritos negativos (visto: -47950)
        s['estudio'] = estudio(u, c)
        s['picoVisto'] = max(int(s.get('picoVisto') or 0), s['jogando'])   # o maior que a atualização já viu (o Roblox não diz o pico)
        s.pop('gostei', None); s.pop('naoGostei', None)                     # os votos saíram do cartão (o dono pediu)
        if u in capas:
            print('  jogo %s (%s): capa %s' % (k, s['nome'], 'nova' if capa_jogo(int(k), capas[u], s) else 'igual'))
        s['atualizado'] = hoje
        print('%s: %s visitas, %s favoritos, %s jogando (o maior já visto: %s)' % (s['nome'], s['visitas'], s['favoritos'], s['jogando'], s['picoVisto']))
    d['jogos'] = novos
    for f in os.listdir(os.path.join(ROOT, 'img')):     # a capa de um jogo que saiu da lista (o painel também apaga no Publicar)
        m = re.match(r'grupo-jogo-(\d+)\.webp$', f)
        if m and m.group(1) not in novos:
            os.remove(os.path.join(ROOT, 'img', f))


def llms_jogos(d):            # o trecho dos jogos no modelo do llms.txt (admin/share.js, entre // jogos: começo e // jogos: fim)
    st, feitos, contribuidos = d.get('jogos') or {}, [], []
    # na ordem do site: quem tem mais gente jogando primeiro (o dono pediu)
    for j in sorted(lista_jogos(), key=lambda j: -int((st.get(str(j['lugar'])) or {}).get('jogando') or 0)):
        s = st.get(str(j['lugar'])) or {}
        cargo = j.get('cargo') if j.get('cargo') in ('completo', 'dono') else 'contribuidor'      # o selo do cartão
        if not s.get('nome') or not (s.get('visitas') or cargo != 'contribuidor'):
            continue
        nome = (j.get('nome') or '').strip() or s['nome']
        # o pico histórico: o que o dono informou no painel (o Roblox não diz o pico de um jogo); se a atualização já viu mais
        # jogadores ao mesmo tempo, vale o dela. Sem o do dono, a frase fica sem o pico (o que a atualização viu não é o histórico)
        dono = int(j.get('pico') or 0)
        partes = ([longo(s['visitas']) + ' visits'] if s.get('visitas') else []) + (['%s favorites' % longo(s['favoritos'])] if s.get('favoritos') else [])
        if dono:
            partes.append('an all-time peak of %s players at once' % '{:,}'.format(max(dono, int(s.get('picoVisto') or 0))))
        t = '- [%s](https://www.roblox.com/games/%d), by %s' % (nome, s.get('lugarRaiz') or j['lugar'], (s.get('criador') or {}).get('nome') or 'Roblox')
        if partes:
            t += ': ' + (', '.join(partes[:-1]) + ' and ' + partes[-1] if len(partes) > 1 else partes[0])
        t += '. Henrique ' + {'completo': 'built the whole game.', 'dono': 'is the owner.', 'contribuidor': 'is a contributor.'}[cargo]
        sobre = ' '.join(str(j.get('sobre') or '').split())
        if sobre and cargo != 'contribuidor':
            t += ' ' + sobre
        (contribuidos if cargo == 'contribuidor' else feitos).append('    ' + js(t) + ',')
    linhas = ["    // jogos: começo (feito por tools/atualizar-grupos.py, a partir de tools/jogos.json e de tools/grupos.json: não mude à mão)"]
    for titulo, itens in (('## Roblox games he built', feitos), ('## Roblox games he has contributed to', contribuidos)):
        if itens:
            linhas += ["    '%s'," % titulo, "    '',"] + itens + ["    '',"]
    linhas.append('    // jogos: fim')
    return '\n'.join(linhas) + '\n'


# ---------- a loja de UGC (a Raven Cat) ----------
def desenho(url, lado):          # baixa e reduz uma imagem do Roblox
    from PIL import Image
    im = Image.open(io.BytesIO(baixar(url)))
    im.load()
    im = im.convert('RGBA').resize((lado, lado), Image.LANCZOS)
    im.paste((0, 0, 0, 0), mask=im.getchannel('A').point(lambda v: 0 if v else 255))      # o transparente sem cor escondida
    return im.convert('RGB') if im.getchannel('A').getextrema()[0] == 255 else im


def gravar(im, alvo):            # em WebP sem perda, só se mudou
    from PIL import Image
    alvo = os.path.join(ROOT, alvo)
    if os.path.exists(alvo):
        velha = Image.open(alvo)
        if velha.size == im.size and velha.convert('RGBA').tobytes() == im.convert('RGBA').tobytes():
            return
    im.save(alvo, 'WEBP', lossless=True, quality=100, method=6)


NOVOS = 10                       # quantas peças o site mostra: as últimas postadas no catálogo (o dono pediu)


def buscar_loja(l):
    gid = l['id']
    membros = int(json_de('https://groups.roblox.com/v1/groups/%d' % gid)['memberCount'])
    pecas, cursor = {}, ''
    for _ in range(40):            # as peças à venda, de 30 em 30
        r = json_de('https://catalog.roblox.com/v1/search/items/details?Category=1&CreatorTargetId=%d&CreatorType=2&Limit=30&SortType=3%s' % (gid, '&Cursor=' + cursor if cursor else ''))
        for x in r['data']:
            pecas[(x.get('itemType') or 'Asset', int(x['id']))] = x       # uma peça (Asset) ou um pacote (Bundle): os números podem repetir entre os dois
        cursor = r.get('nextPageCursor') or ''
        if not cursor:
            break
        time.sleep(1)
    # número estranho (o Roblox às vezes responde pela metade): fica o de antes
    if membros < (l.get('membros') or 0) * 0.8 or len(pecas) < max(1, (l.get('pecas') or 0) * 0.5):
        raise ValueError('números estranhos: %d membros e %d peças' % (membros, len(pecas)))
    # as últimas postadas, pela data em que cada uma entrou no catálogo (com folga, para o caso de uma foto não estar pronta)
    novas = sorted(pecas.values(), key=lambda x: (x.get('itemCreatedUtc') or '', int(x['id'])), reverse=True)[:NOVOS + 10]
    fotos = {}
    for tipo, pedido in (('Asset', 'assets?assetIds='), ('Bundle', 'bundles/thumbnails?bundleIds=')):
        ids = ','.join(str(x['id']) for x in novas if (x.get('itemType') or 'Asset') == tipo)
        if ids:
            for x in json_de('https://thumbnails.roblox.com/v1/%s%s&size=420x420&format=Png' % (pedido, ids))['data']:
                if x.get('state') == 'Completed' and x.get('imageUrl'):
                    fotos[(tipo, int(x['targetId']))] = x['imageUrl']
    chave = lambda x: (x.get('itemType') or 'Asset', int(x['id']))
    novas = [x for x in novas if chave(x) in fotos][:NOVOS]
    if not novas:
        raise ValueError('nenhuma foto das peças')
    icone = json_de('https://thumbnails.roblox.com/v1/groups/icons?groupIds=%d&size=420x420&format=Png&isCircular=false' % gid)['data'][0]['imageUrl']
    # baixa tudo antes de gravar: se uma falhar, nenhuma foto fica com o nome de outra peça
    prontas = [(l['foto'], desenho(icone, 256))] + [('img/grupo-loja-%d.webp' % (i + 1), desenho(fotos[chave(x)], 320)) for i, x in enumerate(novas)]
    for alvo, im in prontas:
        gravar(im, alvo)
    # as fotos têm nome de lugar na fila (1 a 10), e não o número da peça: assim nenhum arquivo velho sobra no site
    l['novas'] = [{'id': int(x['id']), 'link': 'https://www.roblox.com/%s/%d' % ('bundles' if chave(x)[0] == 'Bundle' else 'catalog', x['id']), 'nome': nome_limpo(x.get('name')), 'postada': (x.get('itemCreatedUtc') or '')[:10], 'foto': 'img/grupo-loja-%d.webp' % (i + 1)} for i, x in enumerate(novas)]
    l['membros'], l['pecas'] = membros, len(pecas)
    print('%s: %d membros e %d peças à venda; a mais nova: %s (%s)' % (l['nome'], membros, len(pecas), l['novas'][0]['nome'], l['novas'][0]['postada']))


def lojas_html(d):
    linhas = ['      <!-- lojas: começo (feito por tools/atualizar-grupos.py, a partir de "lojas", em tools/grupos.json: não mude à mão) -->']
    for l in d.get('lojas') or []:
        url = 'https://www.roblox.com/communities/%d' % l['id']
        linhas += [
            '      <div class="ugc">',
            '        <div class="ugc__info">',
            '          <img class="ugc__icon" src="/%s" alt="" width="256" height="256" loading="lazy" decoding="async">' % e(l['foto']),
            '          <div class="ugc__brand">',
            '            <h2 class="ugc__name">%s</h2>' % e(l['nome']),
            '            <p class="ugc__nums"><span><b>%s</b> members</span> <span><b>%s</b> items</span></p>' % ('{:,}'.format(l['membros']), '{:,}'.format(l['pecas'])),
            '          </div>',
            '          <p class="store__text">%s</p>' % e(l['texto']),
            '          <a class="btn btn--line ugc__go" href="%s" target="_blank" rel="noopener" aria-label="See the %s store on Roblox (opens in a new tab)">See the store</a>' % (url, e(l['nome'])),
            '        </div>',
            '        <h3 class="ugc__latest">Latest items</h3>',
            '        <ul class="ugc__items">',
        ]
        for v in l.get('novas') or []:      # o ?v= com o número da peça: a foto de cada lugar muda quando entra uma peça nova
            linhas.append('          <li><a class="ugc__item" href="%s" target="_blank" rel="noopener"><img src="/%s?v=%d" alt="" width="320" height="320" loading="lazy" decoding="async"><span>%s</span></a></li>' % (e(v['link']), e(v['foto']), v['id'], e(v['nome'])))
        linhas += ['        </ul>', '      </div>']
    linhas.append('      <!-- lojas: fim -->')
    return '\n'.join(linhas) + '\n'


# ---------- a foto ----------
def foto(g):
    from PIL import Image
    logo = g.get('logo')
    if logo:                       # a logo do site do estúdio (o nome do arquivo muda a cada versão do site: acha pelo começo)
        m = re.search(r'["\'](/assets/%s-[\w-]+\.(?:png|webp))["\']' % re.escape(logo['arquivo']), scripts_do_site(logo['site']))
        if not m:
            print('  %s: não achei a logo no site; fica a de antes' % g['nome'])
            return False
        im = Image.open(io.BytesIO(baixar(urljoin(logo['site'], m.group(1)))))
        im.load()
        im = im.convert('RGBA')
        im = im.crop(im.getchannel('A').getbbox())          # sem a sobra transparente em volta
        q = Image.new('RGBA', (max(im.size),) * 2, (0, 0, 0, 0))
        q.paste(im, ((q.width - im.width) // 2, (q.height - im.height) // 2))
        im = q
    else:
        gid = g['ids'][0]
        url = json_de('https://thumbnails.roblox.com/v1/groups/icons?groupIds=%d&size=420x420&format=Png&isCircular=false' % gid)['data'][0]['imageUrl']
        im = Image.open(io.BytesIO(baixar(url)))
        im.load()
    a = im.getchannel('A') if 'A' in im.getbands() else None
    im = im.convert('RGB' if a is None or a.getextrema()[0] == 255 else 'RGBA').resize((192, 192), Image.LANCZOS)
    alvo = os.path.join(ROOT, g['foto'])

    def visto(x):                # o que aparece: a cor debaixo de um pixel todo transparente não conta (o WebP sem perda a troca ao gravar)
        x = x.convert('RGBA')
        return Image.composite(x, Image.new('RGBA', x.size, (0, 0, 0, 0)), x.getchannel('A').point(lambda v: 255 if v else 0)).tobytes()
    if os.path.exists(alvo):
        velha = Image.open(alvo)
        if velha.size == im.size and visto(velha) == visto(im):
            return False
    im.save(alvo, 'WEBP', lossless=True, quality=100, method=6)     # sem os dados escondidos do arquivo
    return True


def main():
    d = json.load(open(DATA, encoding='utf-8'))
    if '--sem-rede' not in sys.argv:
        def br(n):
            return '{:,}'.format(n).replace(',', '.') if n else '-'
        try:
            for g in d['grupos']:
                infos = [json_de('https://groups.roblox.com/v1/groups/%d' % i) for i in g['ids']]
                if g.get('numeros', True):
                    antes = g.get('membros')
                    g['membros'] = sum(int(x['memberCount']) for x in infos)
                    g['verificado'] = bool(infos[0].get('hasVerifiedBadge'))
                    print('%s: %s membros (antes %s)' % (g['nome'], br(g['membros']), br(antes)))
                    fonte = g.get('fonte')
                    if fonte:
                        v, j, n, ok2 = numeros_jogos(g['ids'], g.get('visitas')) if fonte == 'jogos-do-grupo' else numeros_site(fonte, g.get('visitas'))
                        conferir(g, v, j, ok2)
                        print('%s: %s visitas e %s jogando, em %d jogos (antes %s e %s; fonte: %s)' % (g['nome'], br(v), br(j), n, br(g.get('visitas')), br(g.get('jogando')), fonte))
                        if g.get('jogos') and g['jogos'] != n:
                            print('  a lista de jogos mudou: %d -> %d' % (g['jogos'], n))
                        g['visitas'], g['jogando'], g['jogos'] = v, j, n
                print('%s: foto %s' % (g['nome'], 'nova' if foto(g) else 'igual'))
            buscar_jogos(d)
            for l in d.get('lojas') or []:      # a loja não segura o resto: se falhar, fica com os números de antes
                try:
                    buscar_loja(l)
                except (subprocess.CalledProcessError, RuntimeError, ValueError, KeyError, TypeError, IndexError, OSError) as err:
                    print('Aviso: a loja %s ficou com os números de antes (%s).' % (l['nome'], err))
        except (subprocess.CalledProcessError, RuntimeError, ValueError, KeyError, TypeError) as err:
            motivo = 'não consegui baixar %s' % err.cmd[-1] if isinstance(err, subprocess.CalledProcessError) else err
            sys.exit('Nada mudou (%s). O site continua com os números e a data da última vez.' % motivo)
        data = next((a.split('=', 1)[1] for a in sys.argv if a.startswith('--data=')), None)
        d['atualizado'] = data or datetime.date.today().isoformat()
        json.dump(d, open(DATA, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
        open(DATA, 'a', encoding='utf-8').write('\n')
    com = [g for g in d['grupos'] if g.get('numeros', True)]
    lead_en, lead_pt, m_en, v_en = soma(sum(g['membros'] for g in com), sum(g['visitas'] for g in com))
    p = os.path.join(ROOT, 'index.html')
    t = open(p, encoding='utf-8').read()
    # o site é só em inglês (desde 13/12/2026, a pedido do dono): o bloco sai sem o português (data-pt) que o resto do
    # script ainda monta
    bloco = re.sub(r' data-pt(?:-[a-z-]+)?="[^"]*"', '', html_bloco(d, lead_en, lead_pt))
    t = trocar(t, '<!-- grupos: começo', '<!-- grupos: fim -->', bloco, 'index.html')
    open(p, 'w', encoding='utf-8').write(trocar(t, '<!-- lojas: começo', '<!-- lojas: fim -->', lojas_html(d), 'index.html'))
    p = os.path.join(ROOT, 'admin', 'share.js')
    t = open(p, encoding='utf-8').read()
    t = trocar(t, '// grupos: começo', '// grupos: fim', llms_bloco(d, m_en, v_en), 'admin/share.js')
    open(p, 'w', encoding='utf-8').write(trocar(t, '// jogos: começo', '// jogos: fim', llms_jogos(d), 'admin/share.js'))
    # o llms.txt, com o próprio modelo do painel (o mesmo que ele usa a cada Publicar)
    js_code = ("const fs=require('fs'),vm=require('vm');const c={window:{},console};c.self=c.window;vm.createContext(c);"
               "vm.runInContext(fs.readFileSync('admin/share.js','utf8'),c);const H=c.window.HRShare||c.HRShare;"
               "fs.writeFileSync('llms.txt',H.llms(JSON.parse(fs.readFileSync('portfolio.json','utf8'))));")
    try:
        subprocess.run(['node', '-e', js_code], cwd=ROOT, check=True)
    except (OSError, subprocess.CalledProcessError) as err:
        print('Aviso: o llms.txt não foi refeito (%s); a próxima publicação do painel refaz.' % err)
    print('Pronto: %s / %s (números de %s).' % (lead_pt, lead_en, d['atualizado']))


if __name__ == '__main__':
    main()
