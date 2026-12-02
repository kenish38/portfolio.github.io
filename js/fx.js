// ===== Toques de interação pela página =====
// (a luz que seguia o cursor saiu: era uma camada por cima da página inteira, com mistura de cores, e o Chrome no
// Windows passava a desenhar todos os textos com o serrilhado borrado)
//   os cartões de trabalho com um reflexo de luz que segue o cursor (eles não inclinam mais em 3D: inclinado, o cartão
//   vira uma imagem girada pelo navegador, e o título e a foto saíam moles e serrilhados); no celular e no tablet, sem
//   cursor, o reflexo passa pelos cartões enquanto a página rola
//   o fogo na cor da área que sobe do cartão com o mouse por cima (e passa na frente do cartão de cima)
//   os títulos das seções que se formam do pó quando aparecem na tela (o pó de js/ash.js), uma vez por visita
// Quem pediu menos movimento não vê o reflexo, o fogo nem o pó (os títulos aparecem normalmente).
(function () {
  'use strict';
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  // ---------- O reflexo dos cartões ----------
  // Os cartões são janelas (js/page.js): o reflexo fica no vidro (a abertura, .acard__tile), e as medidas são dele
  var list = document.querySelector('.media');
  var glassOf = function (li) { return li.querySelector('.acard__tile') || li; };
  if (list && fine && !reduced) {
    list.addEventListener('pointermove', function (e) {
      var li = e.target.closest && e.target.closest('.media > li');
      if (!li) return;
      var r = glassOf(li).getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      li.classList.add('is-tilting');
      li.style.setProperty('--gx', (px * 100).toFixed(1) + '%'); li.style.setProperty('--gy', (py * 100).toFixed(1) + '%');
    });
    list.addEventListener('pointerout', function (e) {
      var li = e.target.closest && e.target.closest('.media > li');
      if (!li || (e.relatedTarget && li.contains(e.relatedTarget))) return;
      li.classList.remove('is-tilting');
    });
  }

  // ---------- No toque: o reflexo passa pelos cartões enquanto a página rola ----------
  // Sem cursor, a luz fica parada a 35% da altura da tela: quando o cartão sobe, ela desce por ele, entrando um pouco
  // inclinada (da esquerda para a direita). Só os cartões à vista são mexidos, uma vez por quadro.
  if (list && !fine && !reduced) {
    // As medidas dos cartões são lidas no evento de rolagem (antes dos quadros, com o layout pronto) e as escritas ficam
    // para o quadro: medir um cartão logo depois de escrever no anterior obrigava o navegador a refazer o estilo a cada
    // cartão, a cada quadro da rolagem.
    var LIGHT = 0.35, ticking = false, seen = null;
    var measure = function () {
      var rs = []; for (var i = 0; i < list.children.length; i++) rs.push(glassOf(list.children[i]).getBoundingClientRect());
      return { vh: window.innerHeight, rs: rs };
    };
    var shineFrame = function () {
      ticking = false;
      var m = seen && seen.rs.length === list.children.length ? seen : measure(), vh = m.vh, L = vh * LIGHT;
      seen = null;
      for (var i = 0; i < list.children.length; i++) {
        var li = list.children[i], r = m.rs[i];
        if (r.bottom < -40 || r.top > vh + 40 || !r.height) { if (li.style.getPropertyValue('--shine')) li.style.setProperty('--shine', ''); continue; }
        var y = (L - r.top) / r.height;              // onde a luz está no cartão: 0 no alto, 1 embaixo
        var shine = Math.max(0, Math.min(1, 1.25 - Math.abs(y - 0.5) * 1.6));
        li.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
        li.style.setProperty('--gx', (25 + y * 50).toFixed(1) + '%');
        li.style.setProperty('--shine', shine.toFixed(3));
      }
    };
    var queue = function () { if (!ticking) { ticking = true; requestAnimationFrame(shineFrame); } };
    window.addEventListener('scroll', function () { seen = measure(); queue(); }, { passive: true });
    window.addEventListener('resize', function () { seen = null; queue(); });
    new MutationObserver(queue).observe(list, { childList: true });     // os cartões chegam depois (portfolio.json)
    queue();
  }

  // ---------- O fogo do cartão (as janelas dos trabalhos de uma área), com o mouse por cima ----------
  // Um fogo estilizado, de jogo, na cor da área: chamas com contorno nítido em três tons (a borda mais escura, o meio na
  // cor e o miolo claro), línguas que sobem se torcendo, faíscas subindo e um brilho leve em volta. Ao passar o mouse, as
  // chamas crescem da borda do cartão com um impulso; ao sair, encolhem de volta para dentro dela. Saem da borda de cima
  // e, mais baixas, dos lados; nada fica em cima do cartão (o fogo é desenhado só fora dele), e o título da seção fica na
  // frente. O canvas fica na frente dos cartões: as chamas passam por cima do cartão de cima, e as de uma fileira mais de
  // baixo ficam na frente das da fileira de cima. Quem desenha é a placa de vídeo (WebGL2, num canvas só para todos os
  // fogos acesos: ver makeGL); sem ela, um fogo de partículas faz as vezes. Um pontilhado finíssimo no brilho evita faixas no fundo quase preto.
  var section = list && list.closest('.work');
  // O mesmo fogo também queima os cartões, como papel, quando uma área é aberta ou se volta para as áreas (HRFire.burnAway,
  // chamado por js/page.js), no computador e no toque; com o mouse por cima, só no computador.
  if (list && section && !reduced) {
    // a folga do canvas em volta do cartão e o canto dele: o da moldura das janelas (4 px; com 14, o fogo de passar o mouse
    // cobria a ponta da moldura e aquele canto ficava redondo, enquanto o da janela vizinha, sem fogo, ficava quase reto).
    // Os cartões da parede das áreas têm o deles (burnAway, radius)
    var SIDE = 34, ABOVE = 150, BELOW = 16, RADIUS = 4;
    var fires = [], fireRaf = 0, fireLast = 0, t0 = performance.now();
    var rgbOf = function (hex) { var n = parseInt(String(hex || '').trim().slice(1), 16); return isNaN(n) ? [243, 242, 239] : [n >> 16, (n >> 8) & 255, n & 255]; };

    // ----- o fogo desenhado pela placa de vídeo -----
    // cada fogo é um quadrado (os cantos de 0 a 1) levado ao lugar dele no canvas, girado em volta do centro do cartão
    // quando ele é inclinado: l é o ponto em px do fogo, com o y para cima (como era o canvas de cada fogo), e cp, em px
    // do canvas (para o recorte na faixa da parede)
    var VS = '#version 300 es\nin vec2 a;uniform vec2 L,O,P,V;uniform float A;out vec2 l,cp;' +
      'void main(){vec2 q=a*L;l=vec2(q.x,L.y-q.y);vec2 d=q-P;float c=cos(A),s=sin(A);cp=O+P+vec2(c*d.x-s*d.y,s*d.x+c*d.y);' +
      'gl_Position=vec4(cp.x/V.x*2.0-1.0,1.0-cp.y/V.y*2.0,0.0,1.0);}';
    var FS = [
      '#version 300 es',
      'precision highp float;',
      'in vec2 l,cp;uniform vec4 C,B,Q;uniform float T,ON,HV,RAD,E,X;uniform vec3 K0,K1,K2,S;out vec4 o;',
      // a forma do fogo: a altura das chamas de cima e o quanto as dos lados saem da borda (px), o tamanho e a velocidade
      // do ruído, o quanto ele se torce, a força da base e onde começam o tom do meio e o miolo claro
      // (CR: em quantos px, a partir da borda do lado, as chamas de cima chegam à altura cheia)
      'const float FH=114.0,SW=16.0,NX=20.0,NY=80.0,SPD=95.0,WARP=1.2,BASE=0.35,B1=0.26,B2=0.6,EB=0.30,CR=14.0,BAND=30.0;',
      'float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
      'float n(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1.0,0.0)),u.x),mix(h(i+vec2(0.0,1.0)),h(i+vec2(1.0,1.0)),u.x),u.y);}',
      'float fbm(vec2 p){float v=0.0,a=0.5;for(int i=0;i<4;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=0.5;}return v;}',
      'float box(vec2 p,vec2 c,vec2 b,float r){vec2 q=abs(p-c)-b+r;return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r;}',
      'void main(){',
      // fora da faixa (Q, a parede das áreas), nada; o ponto, em px do fogo, com o y para cima; a distância até a borda do
      // cartão (negativa dentro dele)
      '  if(cp.x<Q.x||cp.y<Q.y||cp.x>Q.z||cp.y>Q.w){o=vec4(0.0);return;}',
      '  vec2 p=l,c=(C.xy+C.zw)*0.5,b=(C.zw-C.xy)*0.5;',
      '  float d=box(p,c,b,RAD);',
      '  if(d<0.0&&E<=0.0){o=vec4(0.0);return;}',
      // Queimando (E = 1, ver HRFire.burnAway): a frente do fogo, em px acima do pé do cartão em cada x. B.x é quanto ela
      // já subiu no ponto onde acendeu (B.z, em px da esquerda do cartão); para os lados ela desce B.w px por px, e uma
      // borda irregular (J, três senos com as fases S) tira a reta. B.y px abaixo dela fica a borda em brasa, de onde o
      // cartão já virou cinza (o JavaScript recorta o cartão na mesma linha: as contas são as mesmas lá).
      '  float xl=p.x-C.x,v=p.y-C.y,hc=C.w-C.y;',
      '  float J=13.0*sin(xl*0.019+S.x)+6.0*sin(xl*0.052+S.y)+2.5*sin(xl*0.14+S.z),dx=abs(xl-B.z);',
      // a frente é redonda perto de onde acendeu (uma língua de fogo) e desce reta para os lados
      '  float vf=B.x-B.w*dx*dx/(dx+70.0)+J,vc=vf-B.y;',
      '  float src=min(vf,hc),wx=smoothstep(C.x-2.0,C.x+12.0,p.x)*(1.0-smoothstep(C.z-12.0,C.z+2.0,p.x));',
      '  float fh=clamp(26.0+max(src,0.0)*0.32,26.0,150.0)*(1.0-smoothstep(hc*0.55,hc+30.0,vc+B.w*dx*dx/(dx+70.0)))*ON;',
      // queimando, sem o fogo do mouse: nada a desenhar fora da largura do cartão, bem acima das chamas e das faíscas, nem
      // bem abaixo da borda em brasa (a placa de vídeo pula esses pixels, que são a maior parte do canvas)
      '  if(E>0.0&&HV<=0.0&&(wx<=0.0||v-src>fh+130.0||v<vc-100.0)){o=vec4(0.0);return;}',
      // O fogo fica preso ao cartão (antes, as chamas de cima passavam da largura dele pelos cantos e o fogo virava um T):
      // em cima, só dentro da largura do cartão, crescendo ao longo do arco do canto; nos lados, línguas finas coladas na
      // borda, no alto, que somem para baixo; no pé, nada. Vale a maior das duas (a de cima e a do lado): misturadas pela
      // altura, na faixa do canto a de cima (zero fora da largura) apagava a do lado, e o canto ficava sem fogo.
      '  float inX=smoothstep(C.x-1.0,C.x+CR,p.x)*(1.0-smoothstep(C.z-CR,C.z+1.0,p.x));',
      '  float up=clamp((p.y-C.y)/(C.w-C.y),0.0,1.0),top=smoothstep(C.w-24.0,C.w+2.0,p.y);',
      // (queimando, o fogo do mouse que já estava aceso baixa aos poucos, em HV, em vez de sumir de uma vez)
      '  float hm=max(SW*pow(up,3.0)*(1.0-inX),FH*pow(inX,0.7)*top)*(E>0.0?HV:ON),gy=min(max(d,0.0)/max(hm,1e-3),4.0);',
      // o ruído esticado para cima, subindo e se torcendo: só os picos dele passam da altura, e viram línguas pontudas
      '  vec2 q=vec2(p.x/NX,(p.y-T*SPD)/NY);',
      '  vec2 w=vec2(fbm(q*0.9+vec2(3.1,T*0.25)),fbm(q*0.9+7.7));',
      '  float nz=smoothstep(0.2,0.8,fbm(q+WARP*(w-0.5)));',
      '  float m=smoothstep(3.0,12.0,hm),f=d<0.0?-1.0:mix(-1.0,nz-gy+pow(max(1.0-gy,0.0),5.0)*BASE-0.04,m);',
      // queimando: as chamas nascem na frente (ou na borda de cima, quando a frente já passou dela) e sobem; são baixas
      // quando acabou de acender e crescem conforme a frente sobe; perto do fim, com quase tudo virado cinza, baixam
      '  float ab=v-src,gb=max(ab,0.0)/max(fh,1e-3);',
      '  if(E>0.0){',
      '    float fe=nz-gb+pow(max(1.0-gb,0.0),2.0)*EB-0.05;',
      '    f=max(f,mix(-1.0,fe,wx*step(-8.0,vf)*step(src-BAND,v)*smoothstep(2.0,16.0,fh)));',
      '  }',
      '  float alive=smoothstep(X-10.0,X+26.0,p.x);f=mix(-1.0,f,alive);',
      // três tons com contorno nítido (a largura de 1 pixel de tela; limitada, senão onde a chama some de repente, na
      // beira da largura do cartão, sobrava um fio de 1 pixel subindo)
      '  float aa=clamp(fwidth(f),1e-4,0.08);',
      '  float e0=smoothstep(-aa,aa,f),e1=smoothstep(B1-aa,B1+aa,f),e2=smoothstep(B2-aa,B2+aa,f);',
      // queimando inteiro, o fogo fica mais luminoso: a borda na cor da área (a escura, em cima das fotos, parecia mancha),
      // o meio mais claro e o miolo quase branco
      '  vec3 k0=mix(K0,K1,0.75*E),k1=mix(K1,K2,0.3*E),k2=mix(K2,vec3(1.0),0.5*E);',
      '  vec3 col=mix(mix(k0,k1,e1),k2,e2);float a=e0*mix(0.92,1.0,e1);',
      // o brilho em volta, bem leve
      '  float aura=(1.0-e0)*0.18*min(ON,1.0)*exp(-max(-f,0.0)*5.0)*smoothstep(0.0,4.0,d)*m;',
      '  vec3 rgb=K1*aura;float al=aura;',
      // queimando: entre a borda em brasa e a frente, o cartão vira carvão (quase preto, com rachaduras acesas na cor
      // clara da chama); a borda de baixo do carvão arde numa linha fina; abaixo dela, só cinza subindo (o cartão já foi)
      '  if(E>0.0){',
      '    float inC=1.0-smoothstep(-0.5,0.5,d),chA=inC*step(vc,v)*(1.0-smoothstep(vf-BAND,vf-BAND*0.35,v));',
      '    float cr=0.0;if(chA>0.0&&v<vc+60.0){float ck=fbm(vec2(p.x/16.0,p.y/16.0)+S.xy);cr=smoothstep(0.022,0.0,abs(ck-0.5))*smoothstep(vc+60.0,vc+6.0,v);}',
      '    float em=smoothstep(7.0,0.0,v-vc)*inC*step(vc-1.0,v);',
      '    float heat=smoothstep(vf-BAND*2.6,vf-BAND*0.4,v);',
      '    vec3 hot=mix(K1,vec3(1.0,0.62,0.3),0.3);',
      '    vec3 chC=mix(mix(vec3(0.07,0.055,0.045),K0*0.35,0.35),K1*0.62+vec3(0.12,0.04,0.0),heat*0.8)+hot*cr*0.55+mix(hot,vec3(1.0,0.9,0.75),0.35)*em*1.05;',
      '    rgb=chC*chA+rgb*(1.0-chA);al=chA+al*(1.0-chA);',
      '    vec2 g=vec2(p.x/7.0,(p.y-T*34.0)/7.0),gc=floor(g);float gr=h(gc+5.3);',
      '    vec2 gf=fract(g)-(vec2(h(gc+1.7),h(gc+8.1))*0.6+0.2);',
      '    float ash=smoothstep(0.16,0.04,length(gf))*step(0.86,gr)*inC*step(v,vc)*smoothstep(-90.0,-6.0,v-vc)*min(ON,1.0);',
      '    rgb+=mix(vec3(0.55,0.53,0.5),K2,step(0.95,gr))*ash*0.8;al=min(1.0,al+ash*0.8);',
      '  }',
      '  rgb=col*a+rgb*(1.0-a);al=a+al*(1.0-a);',
      // as faíscas que sobem acima das chamas
      '  vec2 s=vec2(p.x/24.0,(p.y-T*52.0)/24.0),cell=floor(s);float r=h(cell+11.0);',
      '  s.x+=sin(s.y*1.7+r*6.283)*0.1;',
      '  vec2 fr=fract(s)-(vec2(h(cell+3.1),h(cell+7.7))*0.6+0.2);',
      '  float hy=(p.y-(E>0.0?C.y+src:C.w))/140.0;',
      '  float sp=smoothstep(0.1,0.0,length(fr))*step(0.9,r)*min(ON,1.0)*smoothstep(0.05,0.25,hy)*(1.0-smoothstep(0.5,0.9,hy))*(E>0.0?wx*step(0.0,vf):inX)*alive;',
      '  rgb+=K2*sp;al=min(1.0,al+sp);',
      // um pontilhado finíssimo contra faixas no degradê do brilho
      '  rgb+=(h(gl_FragCoord.xy+fract(T))-0.5)/255.0*al;',
      '  o=vec4(rgb,al);',
      '}'
    ].join('\n');
    // Um canvas só para todos os fogos, com um contexto WebGL e o programa compilados uma vez: ele cobre os fogos acesos
    // (e muda de tamanho quando eles mudam), fica dentro da seção (rola junto com a página, sem atraso) e, a cada quadro,
    // cada fogo é desenhado no lugar dele, girado junto com o cartão quando ele é inclinado (no shader). Antes, cada cartão
    // aceso tinha o canvas e o contexto dele: com 10 queimando, eram 10 contextos (o programa compilado 10 vezes no primeiro
    // clique, uma pausa longa no Windows) e 10 imagens novas por quadro para o navegador juntar na tela; medido, o custo
    // crescia com o número de canvas mesmo com o shader sem desenhar nada (10 fogos: 4,5 quadros por segundo no modo sem
    // placa de vídeo; 3 fogos: 12).
    var GLR = null, noGL = false, fireN = 0;
    var makeGL = function () {
      if (GLR || noGL) return GLR;
      var cv = document.createElement('canvas'), gl = null;
      try { gl = cv.getContext('webgl2', { premultipliedAlpha: true, antialias: false, depth: false, stencil: false }); } catch (e) {}
      if (!gl) { noGL = true; return null; }
      var sh = function (type, src) { var x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; };
      var pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
      // onde dá, a compilação corre em paralelo e a página não espera por ela (KHR_parallel_shader_compile)
      GLR = { cv: cv, gl: gl, pr: pr, par: gl.getExtension('KHR_parallel_shader_compile'), ready: false, lost: false, box: null, dpr: 0 };
      cv.className = 'acard__fire'; cv.setAttribute('aria-hidden', 'true'); cv.hidden = true;
      section.appendChild(cv);
      cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); GLR.lost = true; noGL = true; });
      return GLR;
    };
    // termina de montar (se a compilação não acabou, espera por ela): os uniformes, o quadrado e a mistura das cores
    var readyGL = function () {
      var R = makeGL();
      if (!R || R.lost) return null;
      if (R.ready) return R;
      var gl = R.gl;
      if (!gl.getProgramParameter(R.pr, gl.LINK_STATUS)) { noGL = true; R.lost = true; return null; }
      gl.useProgram(R.pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);      // os cantos do fogo
      var at = gl.getAttribLocation(R.pr, 'a'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      R.u = {};
      ['L', 'O', 'P', 'V', 'A', 'Q', 'C', 'B', 'S', 'T', 'ON', 'HV', 'RAD', 'E', 'X', 'K0', 'K1', 'K2'].forEach(function (k) { R.u[k] = gl.getUniformLocation(R.pr, k); });
      // um fogo por cima do outro (as cores do shader já vêm multiplicadas pela transparência, como no canvas de antes)
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
      R.ready = true;
      return R;
    };
    // De antemão, com a página parada: cria o contexto e manda compilar; numa volta seguinte (quando a compilação acabou),
    // termina de montar e desenha uma vez, num canvas de 1 pixel (a placa de vídeo termina de preparar o programa ali, e
    // não no primeiro mouse ou clique)
    var idle = function (fn) { if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 1500 }); else setTimeout(fn, 300); };
    var warm = function () {
      var R = makeGL();
      if (!R || R.ready) return;
      (function done() {
        if (R.ready || R.lost) return;
        if (R.par && !R.gl.getProgramParameter(R.pr, R.par.COMPLETION_STATUS_KHR)) { idle(done); return; }
        if (!readyGL()) return;
        var gl = R.gl; R.cv.width = R.cv.height = 1; gl.viewport(0, 0, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        R.box = null;
      })();
    };
    if (document.readyState === 'complete') idle(warm); else window.addEventListener('load', function () { idle(warm); }, { once: true });

    // ----- a reserva: o fogo de partículas, sem a placa de vídeo -----
    var sprites = {};
    var sprite = function (hex) {
      if (sprites[hex]) return sprites[hex];
      var c3 = rgbOf(hex), r = c3[0], g = c3[1], b = c3[2];
      var tone = function (k) { return k >= 0 ? [r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k] : [r * (1 + k), g * (1 + k), b * (1 + k)]; };
      var make = function (k, a) {
        var c = document.createElement('canvas'); c.width = c.height = 64;
        var x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32), t = tone(k).map(Math.round).join(',');
        gr.addColorStop(0, 'rgba(' + t + ',' + a + ')'); gr.addColorStop(0.35, 'rgba(' + t + ',' + (a * 0.55) + ')');
        gr.addColorStop(0.7, 'rgba(' + t + ',' + (a * 0.14) + ')'); gr.addColorStop(1, 'rgba(' + t + ',0)');
        x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
        return c;
      };
      return (sprites[hex] = [make(0.7, 1), make(0, 0.9), make(-0.45, 0.7)]);
    };
    var spawn = function (f) {
      // as de cima nascem e ficam dentro da largura do cartão; as dos lados são curtas e coladas na borda
      var p = { life: 0, max: 0.5 + Math.random() * 0.5, r: 13 + Math.random() * 19, seed: Math.random() * 6.283, top: true };
      if (f.engulf && Math.random() < 0.7) {       // queimando (sem a placa de vídeo): também por todo o cartão, mais embaixo
        p.x = SIDE + 8 + Math.random() * (f.w - 16); p.y = ABOVE + f.h * (0.25 + Math.pow(Math.random(), 0.6) * 0.75);
        p.vx = (Math.random() - 0.5) * 24; p.vy = -(60 + Math.random() * 110); p.r = 16 + Math.random() * 22;
      } else if (Math.random() < 0.8) {
        p.x = SIDE + 14 + Math.random() * (f.w - 28); p.y = ABOVE + 14 + Math.random() * 10;
        p.vx = (Math.random() - 0.5) * 20; p.vy = -(40 + Math.random() * 75);
      } else {
        var side = Math.random() < 0.5 ? -1 : 1, t = Math.pow(Math.random(), 2.4);
        p.top = false; p.max = 0.3 + Math.random() * 0.25; p.r = 8 + Math.random() * 8;
        p.x = side < 0 ? SIDE + 6 : SIDE + f.w - 6; p.y = ABOVE + 30 + t * (f.h * 0.4);
        p.vx = side * (6 + Math.random() * 8); p.vy = -(30 + Math.random() * 40);
      }
      return p;
    };
    var dots = function (f, now, dt) {
      var c = f.ctx, img = f.img, on = Math.max(0, Math.min(1, f.on));
      f.carry += on > 0.02 ? on * (f.engulf ? 2600 : 1100) * (f.w / 380) * dt : 0;
      while (f.carry >= 1 && f.parts.length < 1400) { f.parts.push(spawn(f)); f.carry -= 1; }
      c.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
      c.clearRect(0, 0, f.w + 2 * SIDE, f.h + ABOVE + BELOW);
      c.globalCompositeOperation = 'lighter';
      for (var j = f.parts.length - 1; j >= 0; j--) {
        var p = f.parts[j];
        p.life += dt / p.max;
        if (p.life >= 1) { f.parts.splice(j, 1); continue; }
        p.vy -= 55 * dt; p.vx *= Math.pow(0.3, dt);
        p.x += (p.vx + Math.sin(p.y * 0.05 + now * 0.006 + p.seed * 0.6) * 30) * dt; p.y += p.vy * dt;
        if (p.top) p.x = Math.max(SIDE + 10, Math.min(SIDE + f.w - 10, p.x));     // nada de fogo para fora pelos cantos
        var k = p.life, grow = k < 0.15 ? 0.65 + k / 0.15 * 0.35 : 1;
        var s = p.r * grow * (1 - 0.72 * k) * (1 + 0.12 * Math.sin(now * 0.02 + p.seed * 3));
        c.globalAlpha = Math.pow(Math.sin(Math.PI * k), 0.7) * 0.34;
        c.drawImage(img[k < 0.22 ? 0 : k < 0.6 ? 1 : 2], p.x - s, p.y - s * 1.5, s * 2, s * 2.9);
      }
      c.globalAlpha = 1; c.globalCompositeOperation = 'destination-out';
      if (!f.engulf) {                 // o fogo de passar o mouse fica só fora do cartão
        c.beginPath();
        if (c.roundRect) c.roundRect(SIDE, ABOVE, f.w, f.h, f.rad != null ? f.rad : RADIUS); else c.rect(SIDE, ABOVE, f.w, f.h);
        c.fill();
      }
      if (f.front != null) c.fillRect(0, 0, Math.max(0, f.front - f.left), f.h + ABOVE + BELOW);   // atrás da borda do pó, nada
      return f.parts.length > 0;
    };

    // ----- cada cartão aceso -----
    // as três cores da chama a partir da cor da área (a do cartão ou, ao abrir uma área, a dela em todos)
    var paintWith = function (f, hex) {
      var c3 = rgbOf(hex).map(function (v) { return v / 255; });
      f.k1 = c3; f.k0 = c3.map(function (v) { return v * 0.5; }); f.k2 = c3.map(function (v) { return v + (1 - v) * 0.6; });
      if (f.ctx) f.img = sprite(hex);
    };
    var fireOf = function (li, color) {
      for (var i = 0; i < fires.length; i++) if (fires[i].li === li) { if (color) paintWith(fires[i], color); return fires[i]; }
      var hex = color || li.style.getPropertyValue('--c') || '#f3f2ef';
      var f = { li: li, on: 0, v: 0, goal: 0, w: 0, h: 0, dpr: 1, gone: false, lock: 0, n: ++fireN };
      paintWith(f, hex);
      f.gl = !!readyGL();
      if (!f.gl) {
        f.cv = document.createElement('canvas'); f.cv.className = 'acard__fire'; f.cv.setAttribute('aria-hidden', 'true');
        section.appendChild(f.cv);
        f.ctx = f.cv.getContext('2d'); f.parts = []; f.carry = 0; f.img = sprite(hex);
      }
      fires.push(f);
      return f;
    };
    var drop = function (f) { if (!f.gl && f.cv) f.cv.remove(); };
    // O canvas acompanha o cartão (se a grade mudar de lugar, ele vai junto). Em duas voltas: primeiro todas as medidas
    // (gauge), depois todas as escritas (place), e só do que mudou. Antes, cada fogo media e escrevia em seguida: com três
    // cartões queimando, o navegador refazia o layout três vezes por quadro.
    var gauge = function (f, sr) {
      if (f.gone) return;                    // o cartão saiu da página (virou pó): o fogo fica onde ele estava e apaga
      var r = f.li.getBoundingClientRect();
      if (f.tilt) {
        // cartão inclinado (a parede das áreas): o tamanho dele sem a inclinação e o centro (que girar não muda); o canvas
        // gira em volta desse centro (place), e o fogo fica alinhado com o cartão
        var w = f.li.offsetWidth, h = f.li.offsetHeight, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        // a faixa da parede (clip): o fogo fica dentro dela, como os cartões (com a parede já escondida, fica a última medida)
        if (f.clip) { var B = f.clip.getBoundingClientRect(); if (B.width && B.height) f.box = [B.left - sr.left, B.top - sr.top, B.right - sr.left, B.bottom - sr.top]; }
        f.m = { x: cx - w / 2 - sr.left - SIDE, y: cy - h / 2 - sr.top - ABOVE, w: w, h: h, left: cx - w / 2 - SIDE, row: 0, tilt: f.tilt, box: f.clip ? f.box : null };
        return;
      }
      f.m = { x: r.left - sr.left - SIDE, y: r.top - sr.top - ABOVE, w: r.width, h: r.height, left: r.left - SIDE, row: Math.max(0, Math.round(f.li.offsetTop / Math.max(1, f.li.offsetHeight + 12))) };
    };
    // o recorte do canvas de um cartão inclinado na faixa B (em px da seção): os cantos dela no sistema do canvas, sem a
    // inclinação (o canvas gira em volta do centro do cartão)
    var bandClip = function (m, B) {
      var ox = SIDE + m.w / 2, oy = ABOVE + m.h / 2, cx = m.x + ox, cy = m.y + oy, t = -m.tilt * Math.PI / 180, cs = Math.cos(t), sn = Math.sin(t);
      var at = function (X, Y) { var dx = X - cx, dy = Y - cy; return (ox + dx * cs - dy * sn).toFixed(1) + 'px ' + (oy + dx * sn + dy * cs).toFixed(1) + 'px'; };
      return 'polygon(' + at(B[0], B[1]) + ', ' + at(B[2], B[1]) + ', ' + at(B[2], B[3]) + ', ' + at(B[0], B[3]) + ')';
    };
    var place = function (f) {
      var m = f.m; if (!m || f.gone) return;
      f.w = m.w; f.h = m.h; f.left = m.left;
      if (f.gl) return;                  // os fogos da placa de vídeo vão todos no canvas só (paintAll)
      // as partículas (sem a placa de vídeo): o canvas do fogo acompanha o cartão
      var w = m.w + 2 * SIDE, h = m.h + ABOVE + BELOW, dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      var B = m.tilt && m.box, key = m.x.toFixed(1) + ' ' + m.y.toFixed(1) + ' ' + w + ' ' + h + ' ' + m.row + ' ' + (m.tilt || 0) + (B ? ' ' + B.map(Math.round).join(' ') : '');
      if (key !== f.key) {
        f.key = key;
        f.cv.style.left = m.x.toFixed(1) + 'px'; f.cv.style.top = m.y.toFixed(1) + 'px';
        f.cv.style.width = w + 'px'; f.cv.style.height = h + 'px';
        // o canvas de um cartão inclinado gira com ele, em volta do centro do cartão (um canvas reaproveitado volta reto)
        f.cv.style.transformOrigin = m.tilt ? (SIDE + m.w / 2).toFixed(1) + 'px ' + (ABOVE + m.h / 2).toFixed(1) + 'px' : '';
        f.cv.style.transform = m.tilt ? 'rotate(' + m.tilt + 'deg)' : '';
        f.cv.style.clipPath = B ? bandClip(m, B) : '';
        // O fogo fica na frente dos cartões: as chamas de um cartão passam por cima do cartão de cima (antes ficavam atrás
        // dele). O próprio cartão não é coberto: o fogo de passar o mouse só é desenhado fora dele. E o fogo de uma fileira
        // mais de baixo fica na frente do da fileira de cima (no celular, cada cartão é uma fileira).
        f.cv.style.zIndex = String(2 + Math.min(m.row, 20));
      }
      if (f.cv.width !== Math.round(w * dpr) || f.cv.height !== Math.round(h * dpr)) { f.cv.width = Math.round(w * dpr); f.cv.height = Math.round(h * dpr); }
      f.w = m.w; f.h = m.h; f.left = m.left; f.dpr = f.cv.width / w;
    };
    // a caixa de um fogo (o cartão com a folga em volta), em px da seção, já girada com o cartão
    var boxOf = function (m) {
      var W = m.w + 2 * SIDE, H = m.h + ABOVE + BELOW;
      if (!m.tilt) return [m.x, m.y, m.x + W, m.y + H];
      var t = m.tilt * Math.PI / 180, c = Math.cos(t), sn = Math.sin(t), px = m.x + SIDE + m.w / 2, py = m.y + ABOVE + m.h / 2, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      [[m.x, m.y], [m.x + W, m.y], [m.x, m.y + H], [m.x + W, m.y + H]].forEach(function (q) {
        var dx = q[0] - px, dy = q[1] - py, X = px + c * dx - sn * dy, Y = py + sn * dx + c * dy;
        x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y);
      });
      return [x0, y0, x1, y1];
    };
    // Se a máquina não der conta (vários quadros seguidos de mais de 30 ms com fogo), a resolução do fogo cai um degrau,
    // até 60%: o desenho é o mesmo, um pouco menos nítido, e anda liso. Só desce (e fica guardada para a próxima visita).
    var scale = 1, slow = 0;
    try { scale = Math.max(0.6, Math.min(1, Number(localStorage.getItem('hr-fire-scale')) || 1)); } catch (e) {}
    var paintAll = function (now, dt) {
      var R = GLR, gl = R.gl, todo = [], x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, hot = false;
      for (var i = 0; i < fires.length; i++) {
        var f = fires[i], m = f.m;
        if (!f.gl || !m) continue;
        var bx = boxOf(m), Q = m.box;
        if (Q) bx = [Math.max(bx[0], Q[0]), Math.max(bx[1], Q[1]), Math.min(bx[2], Q[2]), Math.min(bx[3], Q[3])];      // dentro da faixa da parede
        if (bx[2] <= bx[0] || bx[3] <= bx[1]) continue;
        todo.push(f); if (f.b) hot = true;
        x0 = Math.min(x0, bx[0]); y0 = Math.min(y0, bx[1]); x1 = Math.max(x1, bx[2]); y1 = Math.max(y1, bx[3]);
      }
      if (!todo.length) { if (!R.cv.hidden) { gl.clear(gl.COLOR_BUFFER_BIT); R.cv.hidden = true; } R.box = null; return; }
      // a resolução: com o mouse, até 2 pixels por pixel da tela; queimando, 1,5 (a borda da chama continua firme)
      var dpr = Math.min(window.devicePixelRatio || 1, hot ? 1.5 : 2) * scale;
      // a caixa do canvas: a dos fogos, com folga; só muda quando um fogo sai dela, ou quando ela ficou grande demais
      var b = R.box, need = [Math.floor(x0), Math.floor(y0), Math.ceil(x1), Math.ceil(y1)];
      if (!b || R.dpr !== dpr || need[0] < b[0] || need[1] < b[1] || need[2] > b[2] || need[3] > b[3] || (b[2] - b[0]) * (b[3] - b[1]) > 2.2 * (need[2] - need[0] + 96) * (need[3] - need[1] + 96)) {
        b = R.box = [need[0] - 48, need[1] - 48, need[2] + 48, need[3] + 48]; R.dpr = dpr;
        var cs = R.cv.style; cs.left = b[0] + 'px'; cs.top = b[1] + 'px'; cs.width = (b[2] - b[0]) + 'px'; cs.height = (b[3] - b[1]) + 'px';
        R.cv.width = Math.max(1, Math.round((b[2] - b[0]) * dpr)); R.cv.height = Math.max(1, Math.round((b[3] - b[1]) * dpr));
      }
      R.cv.hidden = false;
      var u = R.u;
      gl.viewport(0, 0, R.cv.width, R.cv.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u.V, b[2] - b[0], b[3] - b[1]);
      gl.uniform1f(u.T, ((now - t0) / 1000) % 600);
      // O fogo fica na frente dos cartões: as chamas de um cartão passam por cima do cartão de cima. O próprio cartão não
      // é coberto: o fogo de passar o mouse só é desenhado fora dele. E o fogo de uma fileira mais de baixo, desenhado
      // depois, fica na frente do da fileira de cima (no celular, cada cartão é uma fileira).
      todo.sort(function (p, q) { return p.m.row - q.m.row || p.n - q.n; });
      todo.forEach(function (f) {
        var m = f.m, Q = m.box;
        gl.uniform2f(u.L, m.w + 2 * SIDE, m.h + ABOVE + BELOW); gl.uniform2f(u.O, m.x - b[0], m.y - b[1]);
        gl.uniform2f(u.P, SIDE + m.w / 2, ABOVE + m.h / 2); gl.uniform1f(u.A, (m.tilt || 0) * Math.PI / 180);
        if (Q) gl.uniform4f(u.Q, Q[0] - b[0], Q[1] - b[1], Q[2] - b[0], Q[3] - b[1]); else gl.uniform4f(u.Q, -1e6, -1e6, 1e6, 1e6);
        gl.uniform4f(u.C, SIDE, BELOW, SIDE + f.w, BELOW + f.h);      // o cartão, com o y para cima
        gl.uniform1f(u.ON, Math.max(0, f.on));
        gl.uniform1f(u.HV, f.b ? Math.max(0, f.b.hv * (1 - (now - f.b.t0) / 450)) : 0); gl.uniform1f(u.RAD, f.rad != null ? f.rad : RADIUS);
        gl.uniform1f(u.E, f.b ? 1 : 0); gl.uniform1f(u.X, f.front == null ? -1e5 : f.front - f.left);
        var st = f.st || { R: -1e4, CH: 0 }, bb = f.b || { ix: 0, slope: 0, seed: [0, 0, 0] };
        gl.uniform4f(u.B, st.R, st.CH, bb.ix, bb.slope); gl.uniform3f(u.S, bb.seed[0], bb.seed[1], bb.seed[2]);
        gl.uniform3f(u.K0, f.k0[0], f.k0[1], f.k0[2]); gl.uniform3f(u.K1, f.k1[0], f.k1[1], f.k1[2]); gl.uniform3f(u.K2, f.k2[0], f.k2[1], f.k2[2]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      });
      if (dt > 0.03) {
        if (++slow > 14 && scale > 0.6) { scale = Math.max(0.6, Math.round((scale - 0.2) * 10) / 10); slow = 0; try { localStorage.setItem('hr-fire-scale', String(scale)); } catch (e) {} }
      } else slow = Math.max(0, slow - 1);
    };
    // ----- a queima de um cartão (HRFire.burnAway) -----
    // A frente do fogo sobe a partir do ponto onde acendeu (no pé do cartão), cada vez mais rápido, e desce para os lados
    // (SLOPE px por px): primeiro chamas pequenas no pé, depois o fogo toma o cartão. B.y px abaixo da frente, o cartão
    // vira cinza: o JavaScript recorta o cartão nessa linha (clip-path) e o shader desenha, entre ela e a frente, o
    // carvão com as rachaduras acesas e a borda em brasa. As contas da linha são as mesmas aqui e no shader (J).
    var SPREAD = 1.05, SLOPE = 0.55;
    var jag = function (b, x) { return 13 * Math.sin(x * 0.019 + b.seed[0]) + 6 * Math.sin(x * 0.052 + b.seed[1]) + 2.5 * Math.sin(x * 0.14 + b.seed[2]); };
    // a frente: redonda perto de onde acendeu (frontDrop: drop é a função que apaga um fogo e solta o canvas dele; com o
    // mesmo nome, esta tomava o lugar dela, nenhum fogo se apagava e os canvas iam se acumulando até travar a página)
    var frontDrop = function (b, x) { var dx = Math.abs(x - b.ix); return b.slope * dx * dx / (dx + 70); };
    var burnState = function (f, now) {
      var b = f.b, u = Math.max(0, (now - b.t0) / 1000 - b.delay) / SPREAD;
      var far = Math.max(b.ix, f.w - b.ix), reach = f.h + b.slope * far * far / (far + 70) + 30;     // quanto a frente sobe para cobrir o cartão todo
      return { u: u, R: u > 0 ? reach * (0.14 * u + 0.86 * Math.pow(u, 2.2)) - 4 : -1e4, CH: Math.min(150, 40 + 120 * u), reach: reach };
    };
    // o recorte do cartão: fica o que está acima da borda em brasa (em px do cartão, com o y para baixo); com folga em
    // volta, para a sombra e o brilho do nome não serem cortados antes da hora
    var clipOf = function (f, st) {
      var b = f.b, w = f.w, h = f.h, pts = ['-80px -240px', (w + 80) + 'px -240px'];
      for (var x = w + 80; x >= -80; x -= 8) {
        var v = st.R - frontDrop(b, x) + jag(b, x) - st.CH;
        pts.push(x + 'px ' + Math.min(h + 80, h - v).toFixed(1) + 'px');
      }
      return 'polygon(' + pts.join(',') + ')';
    };
    var burn = function (now) {
      fireRaf = 0;
      var dt = fireLast ? Math.min(0.05, (now - fireLast) / 1000) : 0.016; fireLast = now;
      var i, f, sr = section.getBoundingClientRect();
      for (i = 0; i < fires.length; i++) {                           // primeiro, só medidas
        f = fires[i];
        if (!f.li.isConnected) { f.gone = true; f.goal = 0; }
        if (f.li.hrAshFront != null) f.front = f.li.hrAshFront;
        gauge(f, sr);
      }
      for (i = fires.length - 1; i >= 0; i--) {                      // depois, as escritas e o desenho
        f = fires[i];
        if (f.gl && (!GLR || GLR.lost)) { endBurn(f); drop(f); fires.splice(i, 1); continue; }
        try { tick(f, now, dt); } catch (err) { endBurn(f); drop(f); fires.splice(fires.indexOf(f), 1); }
      }
      if (GLR && GLR.ready && !GLR.lost) try { paintAll(now, dt); } catch (err) { GLR.lost = true; noGL = true; }
      if (fires.length) fireRaf = requestAnimationFrame(burn); else fireLast = 0;
    };
    // a queima de um fogo terminou (ou foi interrompida): o cartão some e a promessa dele se cumpre
    var endBurn = function (f) {
      if (!f.b || f.b.over) return;
      f.b.over = true; f.goal = 0; f.lock = 0;
      if (!f.gone) { f.li.style.opacity = '0'; f.li.style.clipPath = ''; }
      if (f.b.done) f.b.done();
    };
    // um quadro de um fogo: a posição, a queima (o recorte do cartão), a mola e o desenho; e se ele já apagou, solta o canvas
    var tick = function (f, now, dt) {
      place(f);
      if (f.b && !f.b.over) {
        var st = f.st = burnState(f, now);
        if (st.R - st.CH - 22 >= st.reach - 30 + 10) endBurn(f);       // a borda em brasa passou do alto do cartão: acabou
        else if (!f.gone && st.u > 0) f.li.style.clipPath = clipOf(f, st);
      }
      // a mola: acende com um impulso (passa um pouco do tamanho e volta) e apaga encolhendo (queimando, mais devagar)
      f.v += ((f.goal - f.on) * (f.b ? 40 : 90) - f.v * (f.b ? 11 : 13)) * dt; f.on += f.v * dt;
      if (f.on < 0) { f.on = 0; f.v = 0; }
      var alive = f.gl ? true : dots(f, now, dt);          // os da placa de vídeo, todos juntos depois (paintAll)
      if (!f.goal && f.on < 0.004 && Math.abs(f.v) < 0.02 && (f.gl || !alive)) { drop(f); fires.splice(fires.indexOf(f), 1); }
    };
    var ignite = function (li, on) {
      var f = on ? fireOf(li) : fires.filter(function (x) { return x.li === li; })[0];
      if (!f || (!on && f.lock > performance.now())) return;     // queimando para virar pó: tirar o mouse não apaga
      f.goal = on ? 1 : 0;
      if (!fireRaf) fireRaf = requestAnimationFrame(burn);
    };
    if (fine) {
      list.addEventListener('pointerover', function (e) {
        var li = e.target.closest && e.target.closest('.media > li');
        if (li && e.pointerType === 'mouse' && !li.classList.contains('is-forming') && !(e.relatedTarget && li.contains(e.relatedTarget))) ignite(li, true);
      });
      list.addEventListener('pointerout', function (e) {
        var li = e.target.closest && e.target.closest('.media > li');
        if (li && !(e.relatedTarget && li.contains(e.relatedTarget))) ignite(li, false);
      });
    }
    // Os cartões queimam (ao abrir uma área ou voltar para as áreas, js/page.js), cada um na própria cor: o fogo acende
    // no pé do cartão, embaixo do ponto do toque (from: x e y na tela), e passa para os vizinhos, um depois do outro, pelo
    // canto mais perto de quem já está queimando. Devolve uma promessa que se cumpre quando o último virou cinza; o
    // cartão termina com opacity 0 (e sem o recorte), como no pó.
    window.HRFire = {
      // opts (a parede das áreas): tilt, a inclinação dos cartões em graus, radius, o canto deles, e clip, a faixa onde o
      // fogo fica (a parede)
      burnAway: function (lis, from, opts) {
        opts = opts || {};
        var tilt = opts.tilt || 0, now = performance.now(), rs = lis.map(function (li) { return li.getBoundingClientRect(); });
        // a largura de cada cartão e onde o toque caiu nele, em x a partir da beira esquerda, sem a inclinação
        var wide = function (li, r) { return tilt ? li.offsetWidth : r.width; };
        var localX = function (li, r, x, y) {
          if (!tilt) return x - r.left;
          var t = tilt * Math.PI / 180, dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
          return dx * Math.cos(t) + dy * Math.sin(t) + li.offsetWidth / 2;
        };
        var fx0 = from ? from.x : rs[0].left + rs[0].width / 2, fy0 = from ? from.y : rs[0].top + rs[0].height / 2;
        // quem acende primeiro: o cartão do toque (ou o mais perto dele); os outros, pela distância até ele
        var first = 0, best = 1e9;
        rs.forEach(function (r, k) { var dx = Math.max(r.left - fx0, 0, fx0 - r.right), dy = Math.max(r.top - fy0, 0, fy0 - r.bottom), dd = dx * dx + dy * dy; if (dd < best) { best = dd; first = k; } });
        var c0 = rs[first], cx = c0.left + c0.width / 2, cy = c0.top + c0.height / 2;
        if (!fireRaf) fireRaf = requestAnimationFrame(burn);         // pelo teclado, nenhum fogo do mouse ligou o relógio ainda
        var mine = [];
        var all = Promise.all(lis.map(function (li, k) {
          return new Promise(function (ok) {
            var r = rs[k], f = fireOf(li), dist = Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy), rw = wide(li, r);
            f.tilt = tilt; f.clip = opts.clip || null; f.box = null; if (opts.radius != null) f.rad = opts.radius;
            var ix = k === first ? Math.max(24, Math.min(rw - 24, localX(li, r, fx0, fy0))) : (r.left + r.width / 2 > cx ? 18 : rw - 18);
            f.b = { hv: Math.max(0, Math.min(1, f.on)), t0: now, delay: Math.min(0.5, dist / 1400), ix: ix, slope: k === first ? SLOPE : SLOPE * 0.55, seed: [Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28], over: false, done: ok };
            f.goal = 1; f.lock = 1e15; f.engulf = true; f.front = null; f.st = null;
            mine.push(f);
          });
        }));
        // o prazo: a queima mais demorada leva uns 1,9 s; com 3,5 s, termina de qualquer jeito
        return Promise.race([all, new Promise(function (ok) { setTimeout(function () { mine.forEach(endBurn); ok(); }, 3500); })]);
      },
      // um cartão que acabou de se formar debaixo do mouse parado acende como se o mouse tivesse acabado de entrar
      wake: function (li) { if (fine && li.isConnected && li.matches(':hover')) ignite(li, true); }
    };
  }

  // ---------- Os títulos que se formam do pó ----------
  var ash = window.HRAsh;
  if (ash && !ash.reduced && window.IntersectionObserver) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        ash.run([e.target], { appear: true, duration: 1000, dust: 0.8, spots: function () {
          var r = document.createRange(); r.selectNodeContents(e.target);
          return Array.prototype.slice.call(r.getClientRects());
        } });
      });
    }, { threshold: 0.6 });
    document.querySelectorAll('.section__head h2, .about__hello, .contact__title').forEach(function (h) { h.classList.add('dust-in'); io.observe(h); });
  }
})();
