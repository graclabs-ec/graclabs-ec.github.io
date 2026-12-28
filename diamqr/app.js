/* DiamQR generator: a QR code turned into a diamond, drawn on a canvas and as SVG.
   Everything runs in the visitor's browser; nothing is uploaded. */
(function () {
  'use strict';

  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];

  var QUIET = 2;            // white margin around the code, in modules
  var MAX_STRETCH = 1.6;    // beyond this some phone readers start to fail

  var LANG = (document.documentElement.lang || 'es').slice(0, 2) === 'en' ? 'en' : 'es';
  var TEXT = {
    es: {
      empty: 'Escribe o pega un enlace para crear tu código.',
      tooLong: 'El texto es demasiado largo para un código QR. Acórtalo o usa una corrección más baja.',
      inverted: 'El código debe ser más oscuro que su fondo; muchos celulares no leen códigos invertidos.',
      lowContrast: function (r) { return 'Poco contraste entre el código y su fondo (' + r + ':1). Usa colores más distintos.'; },
      ok: function (n) { return '✓ Se lee correctamente · ' + n + ' × ' + n + ' módulos'; },
      failed: 'No pudimos leerlo en la prueba. Baja el estiramiento o sube la corrección de errores.',
      schemes: { egeo: 'Egeo', rubi: 'Rubí', clasico: 'Clásico', oliva: 'Olivo', terracota: 'Terracota', noche: 'Noche' }
    },
    en: {
      empty: 'Type or paste a link to create your code.',
      tooLong: 'That text is too long for a QR code. Shorten it or pick a lower error correction.',
      inverted: 'The code must be darker than its background; many phones can\'t read inverted codes.',
      lowContrast: function (r) { return 'Low contrast between the code and its background (' + r + ':1). Pick colours further apart.'; },
      ok: function (n) { return '✓ Scans correctly · ' + n + ' × ' + n + ' modules'; },
      failed: 'Our test couldn\'t read it. Lower the stretch or raise the error correction.',
      schemes: { egeo: 'Aegean', rubi: 'Ruby', clasico: 'Classic', oliva: 'Olive', terracota: 'Terracotta', noche: 'Night' }
    }
  }[LANG];

  var SCHEMES = {
    egeo:      { label: 'Egeo',       fg: '#1D4E89', plate: '#FFFFFF', border: '#1D4E89', bg: 'transparent' },
    rubi:      { label: 'Rubí',       fg: '#B3122E', plate: '#FFFFFF', border: '#B3122E', bg: 'transparent' },
    clasico:   { label: 'Clásico',    fg: '#111111', plate: '#FFFFFF', border: '#111111', bg: 'transparent' },
    oliva:     { label: 'Olivo',      fg: '#3E5A2B', plate: '#FBF8EF', border: '#A8862F', bg: 'transparent' },
    terracota: { label: 'Terracota',  fg: '#8F3A1F', plate: '#FFF8F0', border: '#8F3A1F', bg: 'transparent' },
    noche:     { label: 'Noche',      fg: '#1C3A6B', plate: '#FFFFFF', border: '#C9D6EA', bg: '#1C3A6B' }
  };

  // border decorations, all sizes in modules so they scale with the code
  var BORDERS = {
    ninguno:  { label: 'Sin borde' },
    linea:    { label: 'Línea y puntos', gap: 1.6, lw: 0.35, dot: 0.58, dotGap: 0.9 },
    doble:    { label: 'Doble línea', gap: 1.2, lw: 0.3, gap2: 2.3, dot: 0.5, dotGap: 0.8 },
    perlas:   { label: 'Perlas', gap: 1.6, bead: 0.36, step: 2.2 }
  };

  // ------------------------------------------------------------------ geometry
  function makeMatrix(text, ecc) {
    var qr = qrcode(0, ecc);
    qr.addData(text);
    qr.make();
    var n = qr.getModuleCount();
    var rows = [];
    for (var r = 0; r < n; r++) {
      var row = [];
      for (var c = 0; c < n; c++) row.push(qr.isDark(r, c));
      rows.push(row);
    }
    return rows;
  }

  function layout(matrix, o, widthPx) {
    var n = matrix.length, S = n + 2 * QUIET, half = S * Math.SQRT2 / 2;
    var b = BORDERS[o.border];
    var A = half * o.sx, B = half * o.sy;               // plate half-diagonals, modules
    var h = A * B / Math.hypot(A, B);                     // centre-to-edge distance
    var outer = b.gap2 || b.gap || 0;
    var k = (h + outer) / h;
    var extra = b.dot ? b.dotGap + 2 * b.dot : (b.bead ? b.bead : 0);
    var margin = 0.8;
    var halfW = A * k + extra + margin, halfH = B * k + extra + margin;
    var m = widthPx / (2 * halfW);                        // px per module
    return { n: n, S: S, m: m, W: widthPx, H: Math.round(2 * halfH * m),
             cx: widthPx / 2, cy: halfH * m, A: A * m, B: B * m, h: h * m, b: b };
  }

  function rhombus(L, gapModules) {
    var k = (L.h + gapModules * L.m) / L.h;
    return { a: L.A * k, b: L.B * k };
  }

  function decoShapes(L) {
    var b = L.b, out = { lines: [], dots: [] };
    if (!b.gap) return out;
    var r1 = rhombus(L, b.gap);
    if (b.lw) out.lines.push({ a: r1.a, b: r1.b, lw: b.lw * L.m });
    if (b.gap2) out.lines.push({ a: rhombus(L, b.gap2).a, b: rhombus(L, b.gap2).b, lw: b.lw * L.m });
    var last = out.lines.length ? out.lines[out.lines.length - 1] : r1;
    if (b.dot) {
      var reach = (b.dotGap + b.dot) * L.m, rr = b.dot * L.m;
      out.dots.push([L.cx, L.cy - last.b - reach, rr], [L.cx + last.a + reach, L.cy, rr],
                    [L.cx, L.cy + last.b + reach, rr], [L.cx - last.a - reach, L.cy, rr]);
    }
    if (b.bead) {
      var pts = [[L.cx, L.cy - r1.b], [L.cx + r1.a, L.cy], [L.cx, L.cy + r1.b], [L.cx - r1.a, L.cy]];
      var edge = Math.hypot(r1.a, r1.b), steps = Math.max(4, Math.round(edge / (b.step * L.m)));
      for (var i = 0; i < 4; i++) {
        var p = pts[i], q = pts[(i + 1) % 4];
        for (var s = 0; s < steps; s++) {
          var t = s / steps;
          out.dots.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, b.bead * L.m]);
        }
      }
    }
    return out;
  }

  function runs(matrix) {
    var list = [], n = matrix.length;
    for (var r = 0; r < n; r++) {
      var start = -1;
      for (var c = 0; c <= n; c++) {
        var on = c < n && matrix[r][c];
        if (on && start < 0) start = c;
        else if (!on && start >= 0) { list.push([start, r, c - start]); start = -1; }
      }
    }
    return list;
  }

  // ------------------------------------------------------------------ drawing
  function drawCanvas(canvas, matrix, o, widthPx, forceWhiteBg) {
    var L = layout(matrix, o, widthPx);
    canvas.width = L.W; canvas.height = L.H;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, L.W, L.H);
    var bg = o.colors.bg === 'transparent' ? (forceWhiteBg ? '#FFFFFF' : null) : o.colors.bg;
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, L.W, L.H); }

    ctx.save();
    ctx.translate(L.cx, L.cy);
    ctx.scale(o.sx * L.m, o.sy * L.m);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = o.colors.plate;
    ctx.fillRect(-L.S / 2, -L.S / 2, L.S, L.S);
    ctx.beginPath();
    runs(matrix).forEach(function (u) { ctx.rect(u[0] - L.n / 2, u[1] - L.n / 2, u[2], 1); });
    ctx.fillStyle = o.colors.fg;
    ctx.fill();
    ctx.restore();

    var d = decoShapes(L);
    ctx.strokeStyle = o.colors.border; ctx.fillStyle = o.colors.border; ctx.lineJoin = 'miter';
    d.lines.forEach(function (ln) {
      ctx.lineWidth = ln.lw;
      ctx.beginPath();
      ctx.moveTo(L.cx, L.cy - ln.b); ctx.lineTo(L.cx + ln.a, L.cy);
      ctx.lineTo(L.cx, L.cy + ln.b); ctx.lineTo(L.cx - ln.a, L.cy);
      ctx.closePath(); ctx.stroke();
    });
    d.dots.forEach(function (p) { ctx.beginPath(); ctx.arc(p[0], p[1], p[2], 0, 2 * Math.PI); ctx.fill(); });
    return L;
  }

  function f(x) { return Math.round(x * 100) / 100; }

  function buildSVG(matrix, o, widthPx) {
    var L = layout(matrix, o, widthPx), d = decoShapes(L);
    var path = runs(matrix).map(function (u) {
      return 'M' + (u[0] - L.n / 2) + ' ' + (u[1] - L.n / 2) + 'h' + u[2] + 'v1h-' + u[2] + 'z';
    }).join('');
    var s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + L.W + '" height="' + L.H +
            '" viewBox="0 0 ' + L.W + ' ' + L.H + '">';
    if (o.colors.bg !== 'transparent') s += '<rect width="100%" height="100%" fill="' + o.colors.bg + '"/>';
    s += '<g transform="translate(' + f(L.cx) + ' ' + f(L.cy) + ') scale(' + f(o.sx * L.m) + ' ' + f(o.sy * L.m) + ') rotate(45)">';
    s += '<rect x="' + (-L.S / 2) + '" y="' + (-L.S / 2) + '" width="' + L.S + '" height="' + L.S + '" fill="' + o.colors.plate + '"/>';
    s += '<path d="' + path + '" fill="' + o.colors.fg + '"/></g>';
    d.lines.forEach(function (ln) {
      s += '<polygon points="' + [L.cx, L.cy - ln.b, L.cx + ln.a, L.cy, L.cx, L.cy + ln.b, L.cx - ln.a, L.cy].map(f).join(' ') +
           '" fill="none" stroke="' + o.colors.border + '" stroke-width="' + f(ln.lw) + '"/>';
    });
    d.dots.forEach(function (p) {
      s += '<circle cx="' + f(p[0]) + '" cy="' + f(p[1]) + '" r="' + f(p[2]) + '" fill="' + o.colors.border + '"/>';
    });
    return s + '</svg>';
  }

  // ------------------------------------------------------------------ checks
  function luminance(hex) {
    var v = [1, 3, 5].map(function (i) {
      var c = parseInt(hex.substr(i, 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }
  function contrast(a, b) {
    var x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  function scanCheck(matrix, o) {
    var c = document.createElement('canvas');
    drawCanvas(c, matrix, o, 720, true);
    var img = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    var res = jsQR(img.data, c.width, c.height, { inversionAttempts: 'dontInvert' });
    return !!res && res.data === o.text;
  }

  // ------------------------------------------------------------------ page
  var $ = function (id) { return document.getElementById(id); };
  var state = { matrix: null, opts: null };

  function clampStretch(v) {
    v = parseFloat(v);
    if (!isFinite(v)) v = 1;
    return Math.min(MAX_STRETCH, Math.max(1, Math.round(v * 100) / 100));
  }

  function readOptions() {
    var sx = clampStretch($('sx').value), sy = clampStretch($('sy').value);
    if (Math.max(sx, sy) / Math.min(sx, sy) > MAX_STRETCH) {
      if (sy > sx) sy = Math.round(sx * MAX_STRETCH * 100) / 100; else sx = Math.round(sy * MAX_STRETCH * 100) / 100;
    }
    $('sx').value = sx.toFixed(2); $('sy').value = sy.toFixed(2);
    return {
      text: $('text').value.trim(),
      sx: sx, sy: sy,
      ecc: $('ecc').value,
      border: $('border').value,
      colors: {
        fg: $('fg').value, plate: $('plate').value, border: $('bordercolor').value,
        bg: $('bgnone').checked ? 'transparent' : $('bg').value
      }
    };
  }

  function setScheme(key) {
    var s = SCHEMES[key];
    $('fg').value = s.fg; $('plate').value = s.plate; $('bordercolor').value = s.border;
    $('bgnone').checked = s.bg === 'transparent';
    if (s.bg !== 'transparent') $('bg').value = s.bg;
    $('bg').disabled = $('bgnone').checked;
  }

  function status(kind, msg) {
    var el = $('status');
    el.className = 'status ' + kind;
    el.textContent = msg;
  }

  function update() {
    var o = readOptions();
    if (!o.text) { status('bad', TEXT.empty); return; }
    var matrix;
    try { matrix = makeMatrix(o.text, o.ecc); }
    catch (e) { status('bad', TEXT.tooLong); return; }
    state.matrix = matrix; state.opts = o;
    var box = $('preview');
    var css = Math.min(box.clientWidth || 360, 460);
    var L = drawCanvas($('canvas'), matrix, o, Math.round(css * (window.devicePixelRatio || 1)));
    $('canvas').style.width = css + 'px';
    $('canvas').style.height = Math.round(css * L.H / L.W) + 'px';
    box.classList.toggle('dark', o.colors.bg === 'transparent' ? false : luminance(o.colors.bg) < 0.25);

    var ratio = contrast(o.colors.fg, o.colors.plate);
    if (luminance(o.colors.fg) >= luminance(o.colors.plate)) {
      status('bad', TEXT.inverted);
    } else if (ratio < 4) {
      status('warn', TEXT.lowContrast(ratio.toFixed(1)));
    } else if (scanCheck(matrix, o)) {
      status('ok', TEXT.ok(matrix.length));
    } else {
      status('warn', TEXT.failed);
    }
    $('dlpng').disabled = $('dlsvg').disabled = false;
  }

  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  function init() {
    Object.keys(SCHEMES).forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'swatch'; b.dataset.scheme = k;
      b.innerHTML = '<span style="background:' + SCHEMES[k].fg + '"></span>' + TEXT.schemes[k];
      b.addEventListener('click', function () {
        document.querySelectorAll('.swatch').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); setScheme(k); update();
      });
      $('schemes').appendChild(b);
    });
    document.querySelectorAll('[data-sy]').forEach(function (b) {
      b.addEventListener('click', function () {
        $('sy').value = b.dataset.sy; $('sx').value = b.dataset.sx || '1.00';
        document.querySelectorAll('[data-sy]').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); update();
      });
    });
    document.querySelectorAll('.step').forEach(function (b) {
      b.addEventListener('click', function () {
        var input = $(b.dataset.for);
        input.value = clampStretch(parseFloat(input.value) + parseFloat(b.dataset.d)).toFixed(2);
      });
    });
    $('bgnone').addEventListener('change', function () { $('bg').disabled = this.checked; });
    $('update').addEventListener('click', update);
    $('text').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); update(); } });
    $('dlpng').addEventListener('click', function () {
      if (!state.matrix) return;
      var c = document.createElement('canvas');
      drawCanvas(c, state.matrix, state.opts, parseInt($('size').value, 10), false);
      c.toBlob(function (blob) { download(blob, 'diamqr.png'); }, 'image/png');
    });
    $('dlsvg').addEventListener('click', function () {
      if (!state.matrix) return;
      var svg = buildSVG(state.matrix, state.opts, parseInt($('size').value, 10));
      download(new Blob([svg], { type: 'image/svg+xml' }), 'diamqr.svg');
    });
    document.querySelector('.swatch').classList.add('on');
    setScheme('egeo');
    update();
    window.addEventListener('resize', function () { if (state.matrix) update(); });
  }

  // for reuse (mockups, tests)
  window.DiamQR = {
    svg: function (text, o) {
      o = Object.assign({ sx: 1, sy: 1.15, ecc: 'M', border: 'linea', colors: SCHEMES.egeo }, o || {});
      return buildSVG(makeMatrix(text, o.ecc), o, o.width || 1024);
    },
    schemes: SCHEMES
  };

  document.addEventListener('DOMContentLoaded', init);
})();
