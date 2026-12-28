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
      logoBig: 'El logo pesa más de 2 MB. Usa una versión más liviana.',
      logoType: 'Sube el logo en PNG, JPG, WebP o SVG.',
      logoBad: 'No pudimos abrir ese archivo de logo.',
      logoEcc: 'Con logo subimos la corrección de errores a Máxima, para que se siga leyendo.',
      noCheck: 'Tu navegador no nos deja probar este logo; escanéalo con tu celular antes de imprimir.',
      schemes: { clasico: 'Clásico', egeo: 'Egeo', rubi: 'Rubí', oliva: 'Olivo', terracota: 'Terracota', noche: 'Noche' }
    },
    en: {
      empty: 'Type or paste a link to create your code.',
      tooLong: 'That text is too long for a QR code. Shorten it or pick a lower error correction.',
      inverted: 'The code must be darker than its background; many phones can\'t read inverted codes.',
      lowContrast: function (r) { return 'Low contrast between the code and its background (' + r + ':1). Pick colours further apart.'; },
      ok: function (n) { return '✓ Scans correctly · ' + n + ' × ' + n + ' modules'; },
      failed: 'Our test couldn\'t read it. Lower the stretch or raise the error correction.',
      logoBig: 'That logo is over 2 MB. Please use a lighter version.',
      logoType: 'Upload the logo as PNG, JPG, WebP or SVG.',
      logoBad: 'We couldn\'t open that logo file.',
      logoEcc: 'With a logo we raise error correction to Maximum, so it still scans.',
      noCheck: 'Your browser won\'t let us test this logo; scan it with your phone before printing.',
      schemes: { clasico: 'Classic', egeo: 'Aegean', rubi: 'Ruby', oliva: 'Olive', terracota: 'Terracotta', noche: 'Night' }
    }
  }[LANG];

  var SCHEMES = {
    clasico:   { label: 'Clásico',    fg: '#111111', plate: '#FFFFFF', border: '#111111', bg: 'transparent' },
    egeo:      { label: 'Egeo',       fg: '#1D4E89', plate: '#FFFFFF', border: '#1D4E89', bg: 'transparent' },
    rubi:      { label: 'Rubí',       fg: '#B3122E', plate: '#FFFFFF', border: '#B3122E', bg: 'transparent' },
    oliva:     { label: 'Olivo',      fg: '#3E5A2B', plate: '#FBF8EF', border: '#A8862F', bg: 'transparent' },
    terracota: { label: 'Terracota',  fg: '#8F3A1F', plate: '#FFF8F0', border: '#8F3A1F', bg: 'transparent' },
    noche:     { label: 'Noche',      fg: '#1C3A6B', plate: '#FFFFFF', border: '#C9D6EA', bg: '#1C3A6B' }
  };

  // border decorations, all sizes in modules so they scale with the code
  var BORDERS = {
    ninguno:  { label: 'Sin borde' },
    linea:    { label: 'Línea y puntos', gap: 1.6, lw: 0.35, dot: 0.58, dotGap: 0.9 },
    doble:    { label: 'Doble línea', gap: 1.2, lw: 0.3, gap2: 2.3, dot: 0.5, dotGap: 0.8 },
    perlas:   { label: 'Perlas', gap: 1.6, bead: 0.36, step: 2.2 },
    chevrones: { label: 'Chevrones', gap: 1.1, gap2: 2.6, chevron: 0.3 }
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
    var b = L.b, out = { lines: [], dots: [], polys: [] };
    if (!b.gap) return out;
    if (b.chevron) {
      // a chevron on each tip: thick at the tip, both arms tapering to a point along the edges
      var tips = function (r) { return [[L.cx, L.cy - r.b], [L.cx + r.a, L.cy], [L.cx, L.cy + r.b], [L.cx - r.a, L.cy]]; };
      var I = tips(rhombus(L, b.gap)), O = tips(rhombus(L, b.gap2)), Mv = tips(rhombus(L, (b.gap + b.gap2) / 2));
      for (var t = 0; t < 4; t++) {
        var mv = Mv.at(t), nx = Mv.at((t + 1) % 4), pv = Mv.at((t + 3) % 4), fr = b.chevron;
        out.polys.push([O.at(t), [mv[0] + (nx[0] - mv[0]) * fr, mv[1] + (nx[1] - mv[1]) * fr],
                        I.at(t), [mv[0] + (pv[0] - mv[0]) * fr, mv[1] + (pv[1] - mv[1]) * fr]]);
      }
      return out;
    }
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

  // ------------------------------------------------------------------ logo
  // The logo sits upright in the middle on a badge in the code's background colour.
  // Modules under the badge (plus a small margin) are left out, so no slivers show.
  function logoBadge(L, o) {
    if (!o.logo) return null;
    var base = o.logo.size * L.A;                       // half-width, px
    if (o.logo.shape === 'circle') { var r = base * 1.12; return { shape: 'circle', hw: r, hh: r, r: r }; }
    if (o.logo.shape === 'diamond') { var a = base * 1.3; return { shape: 'diamond', hw: a, hh: a * o.sy / o.sx }; }
    if (o.logo.shape === 'square') return { shape: 'square', hw: base, hh: base, r: 0 };
    return { shape: 'rsquare', hw: base, hh: base, r: base * 0.3 };
  }

  function insideBadge(x, y, b, pad) {
    var dx = Math.abs(x), dy = Math.abs(y);
    if (b.shape === 'circle') return Math.hypot(dx, dy) <= b.r + pad;
    if (b.shape === 'diamond') return dx / (b.hw + pad * 1.42) + dy / (b.hh + pad * 1.42) <= 1;
    if (dx > b.hw + pad || dy > b.hh + pad) return false;
    var k = b.hw - b.r;
    if (dx > k && dy > k) return Math.hypot(dx - k, dy - k) <= b.r + pad;
    return true;
  }

  // With the ring on, a square is removed if any part of it would reach inside the ring,
  // so the code squares stop flush against it. Without the ring, a small white margin is kept.
  var PROBES = [[0, 0], [-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5], [0, -.5], [.5, 0], [0, .5], [-.5, 0]];
  function withoutLogoArea(matrix, L, o, badge) {
    if (!badge) return matrix;
    var n = L.n, s = Math.SQRT1_2, ring = o.logo.ring, pad = ring ? 0 : 0.55 * L.m * Math.min(o.sx, o.sy);
    function px(u, v) { return [(u * s - v * s) * o.sx * L.m, (u * s + v * s) * o.sy * L.m]; }
    return matrix.map(function (row, r) {
      return row.map(function (on, c) {
        if (!on) return false;
        var u = c - n / 2 + 0.5, v = r - n / 2 + 0.5;
        if (!ring) { var p = px(u, v); return !insideBadge(p[0], p[1], badge, pad); }
        for (var i = 0; i < PROBES.length; i++) {
          var q = px(u + PROBES[i][0] * 0.98, v + PROBES[i][1] * 0.98);
          if (insideBadge(q[0], q[1], badge, -0.02 * L.m)) return false;
        }
        return true;
      });
    });
  }

  // box (half-size, px) the logo is fitted into, inside the badge
  function logoBox(b, ring) {
    if (b.shape === 'circle') return b.r * (ring ? 0.62 : 0.7);
    if (b.shape === 'diamond') return (b.hw * b.hh / (b.hw + b.hh)) * (ring ? 0.84 : 0.92);
    return b.hw * (ring ? 0.76 : 0.8);
  }

  // thin ring just inside the badge edge, in the code colour
  function ringOf(L, b) {
    // the ring sits on the badge edge, where the code squares stop
    return { shape: b.shape, hw: b.hw, hh: b.hh, r: b.r || 0, lw: 0.34 * L.m };
  }

  // With the ring on, the logo is fitted to the shape itself: as large as it can be while
  // keeping a small, even margin inside the ring (about half the earlier gap). Never cropped.
  function logoSize(b, aspect, L, ring) {
    if (!ring) return fitLogo(aspect, logoBox(b, false));
    var lw = 0.34 * L.m, margin = Math.max(0.3 * lw, 0.12 * b.hw - lw / 4), inset = lw / 2 + margin, hw, hh;
    if (b.shape === 'circle') {
      var R = b.r - inset; hh = R / Math.sqrt(aspect * aspect + 1); hw = aspect * hh;
    } else if (b.shape === 'diamond') {
      var h0 = b.hw * b.hh / Math.hypot(b.hw, b.hh), k = (h0 - inset) / h0, A = b.hw * k, B = b.hh * k;
      hh = 1 / (aspect / A + 1 / B); hw = aspect * hh;
    } else {
      var H = b.hw - inset;
      if (aspect >= 1) { hw = H; hh = H / aspect; } else { hh = H; hw = H * aspect; }
      if (b.shape === 'rsquare') {            // keep the corners clear of the rounded ring
        var kk = b.hw - b.r, rr = b.r - inset, s = 1;
        while (s > 0.6 && hw * s > kk && hh * s > kk && Math.hypot(hw * s - kk, hh * s - kk) > rr) s -= 0.01;
        hw *= s; hh *= s;
      }
    }
    return { w: 2 * hw, h: 2 * hh };
  }

  function fitLogo(aspect, half) {
    var w = 2 * half, h = 2 * half;
    if (aspect >= 1) h = w / aspect; else w = h * aspect;
    return { w: w, h: h };
  }

  function badgePath(ctx, L, b) {
    ctx.beginPath();
    if (b.shape === 'circle') { ctx.arc(L.cx, L.cy, b.r, 0, 2 * Math.PI); return; }
    if (b.shape === 'diamond') {
      ctx.moveTo(L.cx, L.cy - b.hh); ctx.lineTo(L.cx + b.hw, L.cy); ctx.lineTo(L.cx, L.cy + b.hh); ctx.lineTo(L.cx - b.hw, L.cy);
      ctx.closePath(); return;
    }
    var x0 = L.cx - b.hw, y0 = L.cy - b.hh, x1 = L.cx + b.hw, y1 = L.cy + b.hh, r = b.r;
    ctx.moveTo(x0 + r, y0); ctx.arcTo(x1, y0, x1, y1, r); ctx.arcTo(x1, y1, x0, y1, r);
    ctx.arcTo(x0, y1, x0, y0, r); ctx.arcTo(x0, y0, x1, y0, r); ctx.closePath();
  }

  // ------------------------------------------------------------------ drawing
  function drawCanvas(canvas, matrix, o, widthPx, forceWhiteBg) {
    var L = layout(matrix, o, widthPx);
    var badge = logoBadge(L, o), shown = withoutLogoArea(matrix, L, o, badge);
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
    runs(shown).forEach(function (u) { ctx.rect(u[0] - L.n / 2, u[1] - L.n / 2, u[2], 1); });
    ctx.fillStyle = o.colors.fg;
    ctx.fill();
    ctx.restore();

    if (badge) {
      ctx.fillStyle = o.colors.plate;
      badgePath(ctx, L, badge); ctx.fill();
      if (o.logo.ring) {
        var rg = ringOf(L, badge);
        ctx.strokeStyle = o.logo.ringColor || o.colors.fg; ctx.lineWidth = rg.lw; ctx.lineJoin = rg.shape === 'square' ? 'miter' : 'round';
        badgePath(ctx, L, rg); ctx.stroke();
      }
      var sz = logoSize(badge, o.logo.aspect, L, o.logo.ring);
      ctx.drawImage(o.logo.img, L.cx - sz.w / 2, L.cy - sz.h / 2, sz.w, sz.h);
    }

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
    d.polys.forEach(function (pg) {
      ctx.beginPath(); ctx.moveTo(pg[0][0], pg[0][1]);
      for (var i = 1; i < pg.length; i++) ctx.lineTo(pg[i][0], pg[i][1]);
      ctx.closePath(); ctx.fill();
    });
    return L;
  }

  function f(x) { return Math.round(x * 100) / 100; }

  function buildSVG(matrix, o, widthPx) {
    var L = layout(matrix, o, widthPx), d = decoShapes(L);
    var badge = logoBadge(L, o);
    var path = runs(withoutLogoArea(matrix, L, o, badge)).map(function (u) {
      return 'M' + (u[0] - L.n / 2) + ' ' + (u[1] - L.n / 2) + 'h' + u[2] + 'v1h-' + u[2] + 'z';
    }).join('');
    var s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + L.W + '" height="' + L.H +
            '" viewBox="0 0 ' + L.W + ' ' + L.H + '">';
    if (o.colors.bg !== 'transparent') s += '<rect width="100%" height="100%" fill="' + o.colors.bg + '"/>';
    s += '<g transform="translate(' + f(L.cx) + ' ' + f(L.cy) + ') scale(' + f(o.sx * L.m) + ' ' + f(o.sy * L.m) + ') rotate(45)">';
    s += '<rect x="' + (-L.S / 2) + '" y="' + (-L.S / 2) + '" width="' + L.S + '" height="' + L.S + '" fill="' + o.colors.plate + '"/>';
    s += '<path d="' + path + '" fill="' + o.colors.fg + '"/></g>';
    if (badge) {
      if (badge.shape === 'circle') s += '<circle cx="' + f(L.cx) + '" cy="' + f(L.cy) + '" r="' + f(badge.r) + '" fill="' + o.colors.plate + '"/>';
      else if (badge.shape === 'diamond') s += '<polygon points="' + [L.cx, L.cy - badge.hh, L.cx + badge.hw, L.cy, L.cx, L.cy + badge.hh, L.cx - badge.hw, L.cy].map(f).join(' ') + '" fill="' + o.colors.plate + '"/>';
      else s += '<rect x="' + f(L.cx - badge.hw) + '" y="' + f(L.cy - badge.hh) + '" width="' + f(2 * badge.hw) + '" height="' + f(2 * badge.hh) + '" rx="' + f(badge.r) + '" fill="' + o.colors.plate + '"/>';
      if (o.logo.ring) {
        var rg = ringOf(L, badge), st = ' fill="none" stroke="' + (o.logo.ringColor || o.colors.fg) + '" stroke-width="' + f(rg.lw) + '" stroke-linejoin="' + (rg.shape === 'square' ? 'miter' : 'round') + '"/>';
        if (rg.shape === 'circle') s += '<circle cx="' + f(L.cx) + '" cy="' + f(L.cy) + '" r="' + f(rg.r) + '"' + st;
        else if (rg.shape === 'diamond') s += '<polygon points="' + [L.cx, L.cy - rg.hh, L.cx + rg.hw, L.cy, L.cx, L.cy + rg.hh, L.cx - rg.hw, L.cy].map(f).join(' ') + '"' + st;
        else s += '<rect x="' + f(L.cx - rg.hw) + '" y="' + f(L.cy - rg.hh) + '" width="' + f(2 * rg.hw) + '" height="' + f(2 * rg.hh) + '" rx="' + f(rg.r) + '"' + st;
      }
      var sz = logoSize(badge, o.logo.aspect, L, o.logo.ring);
      s += '<image href="' + o.logo.dataURL + '" x="' + f(L.cx - sz.w / 2) + '" y="' + f(L.cy - sz.h / 2) + '" width="' + f(sz.w) + '" height="' + f(sz.h) + '" preserveAspectRatio="xMidYMid meet"/>';
    }
    d.lines.forEach(function (ln) {
      s += '<polygon points="' + [L.cx, L.cy - ln.b, L.cx + ln.a, L.cy, L.cx, L.cy + ln.b, L.cx - ln.a, L.cy].map(f).join(' ') +
           '" fill="none" stroke="' + o.colors.border + '" stroke-width="' + f(ln.lw) + '"/>';
    });
    d.polys.forEach(function (pg) {
      s += '<polygon points="' + pg.map(function (q) { return f(q[0]) + ' ' + f(q[1]); }).join(' ') + '" fill="' + o.colors.border + '"/>';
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
    var img;
    try { img = c.getContext('2d').getImageData(0, 0, c.width, c.height); } catch (e) { return null; }
    var res = jsQR(img.data, c.width, c.height, { inversionAttempts: 'dontInvert' });
    return !!res && res.data === o.text;
  }

  // ------------------------------------------------------------------ page
  var $ = function (id) { return document.getElementById(id); };
  var state = { matrix: null, opts: null, logo: null, logoShape: 'square', decoMode: 'pick', ringMode: 'code', ringPick: '#1D4E89', logoColour: null };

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
      logo: state.logo ? { img: state.logo.img, dataURL: state.logo.dataURL, aspect: state.logo.aspect,
                           shape: state.logoShape, ring: $('logoring').checked, ringColor: ringColour(), size: Math.min(24, Math.max(14, parseInt($('logosize').value, 10) || 20)) / 100 } : null,
      colors: {
        fg: $('fg').value, plate: $('plate').value, border: decoColour(),
        bg: $('bgnone').checked ? 'transparent' : $('bg').value
      }
    };
  }

  function decoColour() {
    if (state.decoMode === 'code') return $('fg').value;
    if (state.decoMode === 'logo') return state.logoColour || $('fg').value;
    return $('bordercolor').value;
  }

  function ringColour() {
    if (state.ringMode === 'logo') return state.logoColour || $('fg').value;
    if (state.ringMode === 'pick') return state.ringPick;
    return $('fg').value;
  }

  // The logo's most common colour that isn't near-white or see-through, darkened if it's light,
  // so the ring always shows against the white badge.
  function mainColour(img) {
    try {
      var c = document.createElement('canvas'); c.width = c.height = 64;
      var x = c.getContext('2d'); x.drawImage(img, 0, 0, 64, 64);
      var d = x.getImageData(0, 0, 64, 64).data, bins = {}, best = null;
      for (var i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 200) continue;
        if (d[i] > 225 && d[i + 1] > 225 && d[i + 2] > 225) continue;
        var k = (d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4);
        var b = bins[k] || (bins[k] = { n: 0, r: 0, g: 0, b: 0 });
        b.n++; b.r += d[i]; b.g += d[i + 1]; b.b += d[i + 2];
        if (!best || b.n > best.n) best = b;
      }
      if (!best) return null;
      var rgb = [best.r / best.n, best.g / best.n, best.b / best.n];
      var hex = function (v) { return '#' + v.map(function (n) { return ('0' + Math.round(n).toString(16)).slice(-2); }).join(''); };
      for (var t = 0; t < 12 && luminance(hex(rgb)) > 0.18; t++) rgb = rgb.map(function (n) { return n * 0.85; });
      return hex(rgb);
    } catch (e) { return null; }
  }

  function setScheme(key) {
    var s = SCHEMES[key];
    $('fg').value = s.fg; $('plate').value = s.plate; $('bordercolor').value = s.border;
    state.decoMode = 'pick';
    document.querySelectorAll('[data-deco]').forEach(function (x) { x.classList.toggle('on', x.dataset.deco === 'code' && s.border.toLowerCase() === s.fg.toLowerCase()); });
    if (s.border.toLowerCase() === s.fg.toLowerCase()) state.decoMode = 'code';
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
    } else if ((state.lastCheck = scanCheck(matrix, o)) === null) {
      status('warn', TEXT.noCheck);
    } else if (state.lastCheck) {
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
        if (b.dataset.for === 'logosize') { input.value = Math.min(24, Math.max(14, (parseInt(input.value, 10) || 20) + parseInt(b.dataset.d, 10))); return; }
        input.value = clampStretch(parseFloat(input.value) + parseFloat(b.dataset.d)).toFixed(2);
      });
    });
    $('bgnone').addEventListener('change', function () { $('bg').disabled = this.checked; });
    // Maximum correction makes a denser code: suggest 2048 px unless a bigger size is already chosen.
    function maxEccSize() { if ($('ecc').value === 'H' && parseInt($('size').value, 10) < 2048) $('size').value = '2048'; }
    $('ecc').addEventListener('change', maxEccSize);

    function useLogo(dataURL, aspectHint, name) {
      var img = new Image();
      img.onload = function () {
        var aspect = aspectHint || (img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1);
        state.logo = { img: img, dataURL: dataURL, aspect: aspect };
        state.logoColour = mainColour(img);
        document.querySelectorAll('[data-ring="logo"] .dot, [data-deco="logo"] .dot').forEach(function (sw) { sw.style.background = state.logoColour || $('fg').value; });
        $('logoname').textContent = name;
        $('logoopts').hidden = false; $('logoremove').hidden = false;
        if ($('ecc').value !== 'H') { $('ecc').value = 'H'; $('logonote').textContent = TEXT.logoEcc; maxEccSize(); }
        update();
      };
      img.onerror = function () { status('bad', TEXT.logoBad); };
      img.src = dataURL;
    }
    $('logofile').addEventListener('change', function () {
      var file = this.files && this.files[0];
      this.value = '';
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { status('bad', TEXT.logoBig); return; }
      var isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
      if (!isSvg && !/^image\/(png|jpeg|webp)$/.test(file.type)) { status('bad', TEXT.logoType); return; }
      var reader = new FileReader();
      if (isSvg) {
        reader.onload = function () {
          var text = String(reader.result), aspect = 1;
          var vb = text.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
          if (vb && +vb[2] > 0) aspect = +vb[1] / +vb[2];
          // give the SVG a real size so every browser draws it at the right proportions
          text = text.replace(/<svg\b([^>]*)>/i, function (all, attrs) {
            attrs = attrs.replace(/\s(width|height)\s*=\s*["'][^"']*["']/gi, '');
            return '<svg' + attrs + ' width="' + Math.round(512 * Math.min(1, aspect)) + '" height="' + Math.round(512 * Math.min(1, 1 / aspect)) + '">';
          });
          useLogo('data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(text))), aspect, file.name);
        };
        reader.readAsText(file);
      } else {
        reader.onload = function () { useLogo(String(reader.result), 0, file.name); };
        reader.readAsDataURL(file);
      }
    });
    $('logoring').addEventListener('change', function () { $('ringcolours').hidden = !this.checked; if (state.logo) update(); });
    document.querySelectorAll('[data-ring]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.ringMode = b.dataset.ring === 'code' || b.dataset.ring === 'logo' ? b.dataset.ring : 'pick';
        if (state.ringMode === 'pick') { state.ringPick = b.dataset.ring; $('ringcustom').value = b.dataset.ring; }
        document.querySelectorAll('[data-ring]').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); if (state.logo) update();
      });
    });
    document.querySelectorAll('[data-deco]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.decoMode = b.dataset.deco === 'code' || b.dataset.deco === 'logo' ? b.dataset.deco : 'pick';
        if (state.decoMode === 'pick') $('bordercolor').value = b.dataset.deco;
        document.querySelectorAll('[data-deco]').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); update();
      });
    });
    $('bordercolor').addEventListener('input', function () {
      state.decoMode = 'pick';
      document.querySelectorAll('[data-deco]').forEach(function (x) { x.classList.remove('on'); });
      update();
    });
    $('ringcustom').addEventListener('input', function () {
      state.ringMode = 'pick'; state.ringPick = this.value;
      document.querySelectorAll('[data-ring]').forEach(function (x) { x.classList.remove('on'); });
      if (state.logo) update();
    });
    $('logoremove').addEventListener('click', function () {
      state.logo = null; $('logoname').textContent = ''; $('logonote').textContent = '';
      $('logoopts').hidden = true; this.hidden = true; update();
    });
    document.querySelectorAll('[data-shape]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.logoShape = b.dataset.shape;
        document.querySelectorAll('[data-shape]').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); if (state.logo) update();
      });
    });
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
    setScheme('clasico');
    update();
    window.addEventListener('resize', function () { if (state.matrix) update(); });
  }

  // for reuse (mockups, tests)
  window.DiamQR = {
    svg: function (text, o) {
      o = Object.assign({ sx: 1, sy: 1.15, ecc: 'M', border: 'linea', colors: SCHEMES.clasico }, o || {});
      return buildSVG(makeMatrix(text, o.ecc), o, o.width || 1024);
    },
    schemes: SCHEMES,
    _setLogo: function (dataURL, aspect) {
      var img = new Image();
      return new Promise(function (ok) { img.onload = function () { state.logo = { img: img, dataURL: dataURL, aspect: aspect || img.naturalWidth / img.naturalHeight }; ok(); }; img.src = dataURL; });
    }
  };

  document.addEventListener('DOMContentLoaded', init);
})();
