// ===== A vista 360° (os mapas em 3D) =====
// Uma imagem 360° (equirretangular: 2 por 1, a volta inteira na largura, do céu ao chão na altura, a frente no meio) vira
// uma câmera parada no meio do mapa: arrastar olha em volta (com embalo ao soltar), a roda do mouse e a pinça aproximam e
// afastam, e enquanto ninguém mexe ela gira devagar sozinha. O desenho é WebGL 2, sem bibliotecas: um retângulo na tela
// inteira em que cada pixel calcula para onde a câmera olha e lê esse ponto da imagem (com mipmaps e o filtro
// anisotrópico, para os detalhes longe não serrilharem). Só desenha quando algo se mexe.
// O visualizador (js/page.js) cria a vista com HRPano.open(caixa, { src, still, label, hint, loading, fail }): "still" é a
// miniatura do trabalho (a vista da frente, feita pelo painel), que aparece na hora e some quando a imagem 360° termina de
// baixar; a câmera começa exatamente nela (mesmo ângulo e mesmo campo de visão), então a troca não pula. O aviso embaixo
// diz "loading" enquanto a imagem baixa, "hint" (como mexer) quando ela fica pronta e "fail" se o navegador não abrir.
// Sem WebGL 2, fica a vista da frente, parada, com um aviso. Com { wheel: false }, a roda do mouse não aproxima (a vista no
// meio de uma página que rola, como o devlog: ela continua rolando a página).
(function () {
  'use strict';
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  // a miniatura do painel: 16 por 9, com 70° de campo de visão na altura (admin/admin.js, PANO_VFOV); a câmera começa igual
  var STILL_VFOV = 70, STILL_ASPECT = 16 / 9;
  var MIN_VFOV = 28, MAX_VFOV = 100, SPIN = 3.2;          // o zoom (graus na altura) e o giro sozinho (graus por segundo)
  var D = Math.PI / 180;

  var VS = '#version 300 es\nin vec2 a;out vec2 p;void main(){p=a;gl_Position=vec4(a,0.,1.);}';
  // R: a rotação da câmera (para onde ela olha); K: a tangente de metade do campo de visão, na largura e na altura.
  // A direção vira longitude e latitude e, daí, o ponto da imagem (a frente, longitude 0, fica no meio dela). As derivadas
  // do mipmap são calculadas sem o salto da emenda (onde a longitude passa de 180° para -180°): sem isso, uma linha de
  // pixels errados aparecia atrás.
  var FS = '#version 300 es\nprecision highp float;in vec2 p;uniform sampler2D T;uniform mat3 R;uniform vec2 K;out vec4 o;' +
    'void main(){vec3 d=normalize(R*vec3(p.x*K.x,p.y*K.y,-1.));' +
    'vec2 uv=vec2(atan(d.x,-d.z)*.15915494+.5,.5-asin(clamp(d.y,-1.,1.))*.31830989);' +
    'vec2 dx=dFdx(uv),dy=dFdy(uv);dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);' +
    'o=vec4(textureGrad(T,uv,dx,dy).rgb,1.);}';

  function open(box, o) {
    o = o || {};
    var still = document.createElement('div'), cv = document.createElement('canvas'), hint = document.createElement('p');
    still.className = 'pano__still'; cv.className = 'pano__view'; hint.className = 'pano__hint';
    if (o.still) still.style.backgroundImage = 'url("' + String(o.still).replace(/["\\]/g, '') + '")';
    cv.setAttribute('role', 'img'); if (o.label) cv.setAttribute('aria-label', o.label);
    hint.textContent = o.loading || o.hint || '';
    box.appendChild(still); box.appendChild(cv); if (o.hint || o.loading) box.appendChild(hint);
    var gl = null, prog, uR, uK, tex = null, ready = false, dead = false, raf = 0, last = 0;
    var yaw = 0, pitch = 0, vfov = STILL_VFOV, vy = 0, vp = 0, spin = !reduced, touched = false, fitted = false;
    var pts = {}, n = 0, drag = null, pinch = null;

    // a câmera do começo: a mesma vista da miniatura, do jeito que ela aparece recortada na caixa (cobrindo a caixa)
    function fit() {
      var W = box.clientWidth || 1, H = box.clientHeight || 1, a = W / H;
      vfov = a <= STILL_ASPECT ? STILL_VFOV : 2 * Math.atan(Math.tan(STILL_VFOV * D / 2) * STILL_ASPECT / a) / D;
    }
    function size() {
      // a câmera do começo só é ajustada quando a caixa já tem tamanho (o visualizador abre escondido) e ninguém mexeu
      if (!fitted && box.clientWidth > 1 && box.clientHeight > 1) { fitted = true; if (!touched) fit(); }
      var k = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(1, Math.round(box.clientWidth * k)), h = Math.max(1, Math.round(box.clientHeight * k));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      draw();
    }
    function draw() {
      if (!gl || !ready) return;
      var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      // a câmera olha para -Z; gira primeiro para cima/baixo (pitch, em X) e depois para os lados (yaw, em Y; positivo vira
      // para a direita). R = Ry x Rx, por colunas (o jeito do WebGL)
      gl.viewport(0, 0, cv.width, cv.height);
      gl.uniformMatrix3fv(uR, false, [cy, 0, sy, -sy * sp, cp, cy * sp, -sy * cp, -sp, cy * cp]);
      var t = Math.tan(vfov * D / 2);
      gl.uniform2f(uK, t * cv.width / cv.height, t);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function clampView() {
      vfov = Math.max(MIN_VFOV, Math.min(coarse && box.clientHeight > box.clientWidth ? 110 : MAX_VFOV, vfov));
      var lim = Math.PI / 2 - 0.002;                             // até reto para cima e reto para baixo, sem passar (e virar)
      pitch = Math.max(-lim, Math.min(lim, pitch));
    }
    function tick(t) {
      raf = 0;
      var dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016; last = t;
      var moving = false;
      if (!drag && !pinch && (vy || vp)) {
        yaw += vy * dt; pitch += vp * dt;
        var k = Math.exp(-dt / 0.32); vy *= k; vp *= k;
        if (Math.abs(vy) < 0.002 && Math.abs(vp) < 0.002) vy = vp = 0; else moving = true;
      }
      if (spin && !touched && !drag) { yaw += SPIN * D * dt; moving = true; }
      clampView(); draw();
      if (moving && !dead) wake(); else last = 0;
    }
    function wake() { if (!raf && !dead) raf = requestAnimationFrame(tick); }
    function stop() { touched = true; spin = false; box.classList.add('is-touched'); }

    // ---------- a mão: arrastar, a pinça, a roda ----------
    function down(e) {
      if (e.button) return;
      try { cv.setPointerCapture(e.pointerId); } catch (err) {}
      pts[e.pointerId] = { x: e.clientX, y: e.clientY }; n = Object.keys(pts).length;
      stop(); vy = vp = 0;
      if (n === 2) { var a = values(); pinch = { d: dist(a[0], a[1]), f: vfov }; drag = null; }
      else if (n === 1) drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, vy: 0, vp: 0 };
      box.classList.add('is-grabbing');
    }
    function values() { return Object.keys(pts).map(function (k) { return pts[k]; }); }
    function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y) || 1; }
    function move(e) {
      if (!pts[e.pointerId]) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (pinch && n >= 2) { var a = values(); vfov = pinch.f * pinch.d / dist(a[0], a[1]); clampView(); draw(); return; }
      if (!drag || drag.id !== e.pointerId) return;
      // o ponto embaixo do dedo acompanha o dedo: um pixel da caixa vale (campo de visão na altura / altura) graus
      var k = vfov * D / Math.max(1, box.clientHeight), dx = e.clientX - drag.x, dy = e.clientY - drag.y, dt = Math.max(1, e.timeStamp - drag.t);
      yaw -= dx * k; pitch += dy * k;
      drag.vy = drag.vy * 0.4 + (-dx * k / dt * 1000) * 0.6; drag.vp = drag.vp * 0.4 + (dy * k / dt * 1000) * 0.6;
      drag.x = e.clientX; drag.y = e.clientY; drag.t = e.timeStamp;
      clampView(); draw();
    }
    function up(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId]; n = Object.keys(pts).length;
      if (drag && drag.id === e.pointerId) {
        if (!reduced && e.type === 'pointerup' && e.timeStamp - drag.t < 80) { vy = drag.vy; vp = drag.vp; wake(); }
        drag = null;
      }
      if (n < 2) pinch = null;
      if (n === 1) { var id = Object.keys(pts)[0]; drag = { id: +id, x: pts[id].x, y: pts[id].y, t: e.timeStamp, vy: 0, vp: 0 }; }
      if (!n) box.classList.remove('is-grabbing');
    }
    function wheel(e) {
      e.preventDefault();
      var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      stop(); vfov *= Math.exp(dy * (e.ctrlKey ? 0.008 : 0.0012)); clampView(); draw();
    }
    // o teclado (com a vista em foco): as setas de cima e de baixo olham para cima e para baixo; + e − aproximam e afastam
    // (as setas dos lados continuam trocando de foto no visualizador; com Shift, elas viram a câmera)
    function key(e) {
      var s = 6 * D, f = 0;
      if (e.key === 'ArrowUp') pitch += s; else if (e.key === 'ArrowDown') pitch -= s;
      else if (e.shiftKey && e.key === 'ArrowLeft') yaw -= s * 2; else if (e.shiftKey && e.key === 'ArrowRight') yaw += s * 2;
      else if (e.key === '+' || e.key === '=') f = -1; else if (e.key === '-' || e.key === '_') f = 1;
      else return;
      e.preventDefault(); e.stopPropagation(); stop();
      if (f) vfov *= Math.exp(f * 0.15);
      clampView(); draw();
    }
    cv.tabIndex = 0;
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    // wheel: false (a vista no meio de uma página que rola): a roda continua rolando a página
    if (o.wheel !== false) cv.addEventListener('wheel', wheel, { passive: false });
    cv.addEventListener('keydown', key);
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    // ---------- o WebGL e a imagem ----------
    function shader(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
    function setup() {
      try { gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false }); } catch (e) { gl = null; }
      if (!gl) return false;
      prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(prog, 0, 'a'); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; return false; }
      gl.useProgram(prog);
      uR = gl.getUniformLocation(prog, 'R'); uK = gl.getUniformLocation(prog, 'K');
      var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);   // um triângulo que cobre a tela
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      return true;
    }
    function upload(bmp) {
      if (dead || !gl) return;
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
      if (bmp.close) bmp.close();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      var an = gl.getExtension('EXT_texture_filter_anisotropic');
      if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      gl.generateMipmap(gl.TEXTURE_2D);
      ready = true; size();
      box.classList.add('is-ready');
      if (o.hint) hint.textContent = o.hint;
      if (o.onReady) o.onReady();
      wake();
    }
    // a imagem 360°: no celular (ou numa placa de vídeo que não aguenta a largura inteira), reduzida para 4096 px
    function load() {
      var max = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096, coarse ? 4096 : 8192);
      fetch(o.src).then(function (r) { if (!r.ok) throw new Error('http'); return r.blob(); }).then(function (blob) {
        if (dead) return null;
        return createImageBitmap(blob).then(function (bmp) {
          if (bmp.width <= max) return bmp;
          var w = max, h = Math.round(max * bmp.height / bmp.width);
          var c = document.createElement('canvas'); c.width = w; c.height = h;
          var g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); bmp.close();
          return c;
        });
      }).then(function (img) { if (img) upload(img); }, failed);
    }
    function failed() { box.classList.add('is-failed'); if (o.fail) hint.textContent = o.fail; }
    if (setup()) load(); else failed();
    size();
    var ro = window.ResizeObserver ? new ResizeObserver(function () { size(); }) : null;
    if (ro) ro.observe(box); else window.addEventListener('resize', size);

    return {
      canvas: cv,
      // a vista some (o visualizador trocou de foto ou fechou): libera a placa de vídeo
      destroy: function () {
        dead = true; cancelAnimationFrame(raf);
        if (ro) ro.disconnect(); else window.removeEventListener('resize', size);
        if (gl) { if (tex) gl.deleteTexture(tex); var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); }
        gl = null;
      },
      // para os testes: onde a câmera está
      state: function () { return { yaw: yaw / D, pitch: pitch / D, vfov: vfov, ready: ready, spin: spin && !touched }; },
      look: function (y, p, f) { stop(); yaw = y * D; pitch = p * D; if (f) vfov = f; clampView(); draw(); }
    };
  }

  window.HRPano = { open: open, supported: function () { try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; } } };
})();
