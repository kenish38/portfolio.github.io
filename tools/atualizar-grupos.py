#!/usr/bin/env python3
# Atualiza a faixa "Grupos em que já trabalhei" (index.html, #groups) e o llms.txt a partir de tools/grupos.json:
#   - busca no Roblox os membros de cada grupo (somando, quando o cartão tem mais de um grupo), o selo de verificado e a
#     foto de cada um (192 x 192, WebP sem perda, em img/; só troca a que mudou);
#   - põe a data de hoje como "Números atualizados em";
#   - refaz os cartões e a soma de cima no index.html (entre <!-- grupos: começo --> e <!-- grupos: fim -->), o trecho dos
#     grupos no modelo do llms.txt (admin/share.js, entre // grupos: começo e // grupos: fim) e o próprio llms.txt.
# As visitas e os jogadores ao mesmo tempo (jogando) não saem do Roblox (os da DragonT vêm do site da DT Studios): são os
# do grupos.json; para trocar, mude lá e rode de novo. Uso, da pasta do repositório:
#   python3 tools/atualizar-grupos.py               busca no Roblox e refaz tudo
#   python3 tools/atualizar-grupos.py --sem-rede    só refaz os textos com o que está no grupos.json (a data não muda)
# Precisa do curl, do Pillow (pip install pillow) e, para o llms.txt, do node.
import datetime, html, io, json, math, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'tools', 'grupos.json')
MES = {'pt': ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
       'en': ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']}
MES_LONGO = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']


def baixar(url):
    return subprocess.run(['curl', '-sf', '--max-time', '40', url], check=True, capture_output=True).stdout


def json_de(url):
    return json.loads(baixar(url))


# ---------- os números, do jeito do site (arredondados para baixo: nunca mais do que é) ----------
def curto(n, lang):            # 4151082 -> 4.1M / 4,1 mi; 207104 -> 207K / 207 mil
    if n >= 1_000_000:
        v = math.floor(n / 100_000) / 10
        t = ('%.1f' % v).rstrip('0').rstrip('.')
        return t + 'M' if lang == 'en' else t.replace('.', ',') + ' mi'
    if n >= 1000:
        return '%dK' % (n // 1000) if lang == 'en' else '%d mil' % (n // 1000)
    return str(n)


def jogando(n, lang):          # 300 -> 300+ / +300; 10000 -> 10K+ / +10 mil
    if n >= 1000:
        return '%dK+' % (n // 1000) if lang == 'en' else '+%d mil' % (n // 1000)
    return '%d+' % n if lang == 'en' else '+%d' % n


def longo(n):                  # para o llms.txt: 4.1 million, 604.1 million, 10,000+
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
        extra_en = ' (opens the %s group on Roblox)' % e(g['grupos'][0]) if len(g['ids']) > 1 else ' (opens the group on Roblox)'
        extra_pt = ' (abre o grupo %s no Roblox)' % e(g['grupos'][0]) if len(g['ids']) > 1 else ' (abre o grupo no Roblox)'
        nome = '<a class="group__link" href="%s" target="_blank" rel="noopener">%s<span class="visually-hidden" data-pt="%s">%s</span></a>' % (link(g['ids'][0]), nome, extra_pt, extra_en)
    if g.get('verificado'):
        nome += '<span class="group__verified" role="img" aria-label="(verified)" data-pt-aria-label="(verificado)"></span>'
    if main:
        nome += '<span class="group__main" data-pt="Estúdio principal">Main studio</span>'
    out.append('            <h3 class="group__name">%s</h3>' % nome)
    if g.get('numeros', True):
        out.append('            <dl class="group__stats">')
        out.append('              <div><dt data-pt="membros">members</dt><dd data-pt="%s">%s</dd></div>' % (curto(g['membros'], 'pt'), curto(g['membros'], 'en')))
        out.append('              <div><dt data-pt="visitas">visits</dt><dd data-pt="%s">%s</dd></div>' % (curto(g['visitas'], 'pt'), curto(g['visitas'], 'en')))
        out.append('              <div><dt data-pt="jogando ao mesmo tempo">playing at once</dt><dd data-pt="%s">%s</dd></div>' % (jogando(g['jogando'], 'pt'), jogando(g['jogando'], 'en')))
        out.append('            </dl>')
    pp = g['papel']
    out.append('            <p class="group__role"%s>%s</p>' % ('' if pp['pt'] == pp['en'] else ' data-pt="%s"' % e(pp['pt']), e(pp['en'])))
    out.append('            <p class="group__period">%s</p>' % periodo(g, 'pt'))
    if len(g['ids']) > 1:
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
               '      <p class="groups__when"><span data-pt="Números atualizados em">Numbers updated</span> <time datetime="%s" data-pt="%d %s %d">%s %d, %d</time></p>' % (d['atualizado'], dia, MES['pt'][m - 1], y, MES['en'][m - 1], dia, y),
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
        t = g['llms'].replace('{membros}', longo(g['membros'])).replace('{visitas}', longo(g['visitas'])).replace('{jogando}', '{:,}+'.format(g['jogando']))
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


# ---------- a foto ----------
def foto(g):
    from PIL import Image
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
        for g in d['grupos']:
            infos = [json_de('https://groups.roblox.com/v1/groups/%d' % i) for i in g['ids']]
            if g.get('numeros', True):
                antes = g.get('membros')
                g['membros'] = sum(int(x['memberCount']) for x in infos)
                g['verificado'] = bool(infos[0].get('hasVerifiedBadge'))
                print('%s: %s membros (antes %s)' % (g['nome'], '{:,}'.format(g['membros']).replace(',', '.'), '{:,}'.format(antes).replace(',', '.') if antes else '-'))
            print('%s: foto %s' % (g['nome'], 'nova' if foto(g) else 'igual'))
        data = next((a.split('=', 1)[1] for a in sys.argv if a.startswith('--data=')), None)
        d['atualizado'] = data or datetime.date.today().isoformat()
        json.dump(d, open(DATA, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
        open(DATA, 'a', encoding='utf-8').write('\n')
    com = [g for g in d['grupos'] if g.get('numeros', True)]
    lead_en, lead_pt, m_en, v_en = soma(sum(g['membros'] for g in com), sum(g['visitas'] for g in com))
    p = os.path.join(ROOT, 'index.html')
    t = open(p, encoding='utf-8').read()
    open(p, 'w', encoding='utf-8').write(trocar(t, '<!-- grupos: começo', '<!-- grupos: fim -->', html_bloco(d, lead_en, lead_pt), 'index.html'))
    p = os.path.join(ROOT, 'admin', 'share.js')
    t = open(p, encoding='utf-8').read()
    open(p, 'w', encoding='utf-8').write(trocar(t, '// grupos: começo', '// grupos: fim', llms_bloco(d, m_en, v_en), 'admin/share.js'))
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
