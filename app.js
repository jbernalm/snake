/* Pantallas, controles, ajustes, estadísticas y actualizaciones. */
'use strict';

(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));

  /* ================= Almacenamiento ================= */
  const CLAVE_AJ = 'snake.ajustes';
  const CLAVE_EST = 'snake.estadisticas';

  const AJ_DEFECTO = {
    tema: 'auto', cruceta: false, vibracion: true, sonido: true,
    dorada: true, acelerar: true, cuadricula: true,
    modo: 'clasico', velocidad: 'normal',
  };

  function leer(clave, defecto) {
    try {
      const v = JSON.parse(localStorage.getItem(clave));
      return v && typeof v === 'object' ? v : defecto;
    } catch { return defecto; }
  }
  function guardar(clave, valor) {
    try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* sin espacio */ }
  }

  // Todas las apps comparten origen (jbernalm.github.io) y, por tanto, localStorage:
  // lo leído se valida antes de usarlo, por si otra app o una copia dañada lo ha cambiado.
  const PERMITIDOS = {
    tema: ['auto', 'claro', 'oscuro'],
    modo: ['clasico', 'sinparedes', 'obstaculos'],
    velocidad: ['lenta', 'normal', 'rapida'],
  };
  function limpiarAjustes(bruto) {
    const r = Object.assign({}, AJ_DEFECTO);
    for (const k of Object.keys(AJ_DEFECTO)) {
      const v = bruto[k];
      if (PERMITIDOS[k]) { if (PERMITIDOS[k].includes(v)) r[k] = v; }
      else if (typeof v === 'boolean') r[k] = v;
    }
    return r;
  }
  const CAMPOS_EST = ['jugadas', 'mejor', 'suma', 'manzanas', 'doradas', 'maxLargo', 'tiempo'];
  function limpiarEstadisticas(bruto) {
    const r = {};
    for (const m of PERMITIDOS.modo) {
      for (const v of PERMITIDOS.velocidad) {
        const d = bruto[`${m}|${v}`];
        if (!d || typeof d !== 'object') continue;
        const e = {};
        for (const c of CAMPOS_EST) {
          const n = Math.floor(Number(d[c]));
          e[c] = Number.isFinite(n) && n > 0 ? n : 0;
        }
        r[`${m}|${v}`] = e;
      }
    }
    return r;
  }

  const aj = limpiarAjustes(leer(CLAVE_AJ, {}));
  let est = limpiarEstadisticas(leer(CLAVE_EST, {}));
  const guardarAj = () => guardar(CLAVE_AJ, aj);

  const NOMBRE_MODO = { clasico: 'Clásico', sinparedes: 'Sin paredes', obstaculos: 'Obstáculos' };
  const NOMBRE_VEL = { lenta: 'Lenta', normal: 'Normal', rapida: 'Rápida' };
  const DESC_MODO = {
    clasico: 'El borde del tablero mata.',
    sinparedes: 'Al salir por un lado apareces por el contrario.',
    obstaculos: 'El borde mata y hay muros dentro del tablero.',
  };

  const claveEst = (m, v) => `${m}|${v}`;
  function estDe(m, v) {
    return est[claveEst(m, v)] || { jugadas: 0, mejor: 0, suma: 0, manzanas: 0, doradas: 0, maxLargo: 0, tiempo: 0 };
  }

  /* ================= Tema ================= */
  const mqOscuro = window.matchMedia('(prefers-color-scheme: dark)');
  function aplicarTema() {
    const oscuro = aj.tema === 'oscuro' || (aj.tema === 'auto' && mqOscuro.matches);
    document.documentElement.dataset.tema = oscuro ? 'oscuro' : 'claro';
    $('meta[name="theme-color"]').setAttribute('content', oscuro ? '#121714' : '#ebdcc8');
    if (juego) { cols = Snake.colores(); pintar(); }
  }
  mqOscuro.addEventListener('change', aplicarTema);

  /* ================= Navegación ================= */
  let actual = 'inicio';
  function mostrar(nombre) {
    $$('.pantalla').forEach(p => p.classList.remove('activa'));
    $(`#pantalla-${nombre}`).classList.add('activa');
    actual = nombre;
    window.scrollTo(0, 0);
    if (nombre === 'inicio') pintarInicio();
    if (nombre === 'estadisticas') pintarEstadisticas();
    if (nombre === 'ajustes') pintarAjustes();
  }
  function ir(nombre) {
    mostrar(nombre);
    history.pushState({ p: nombre }, '');
  }

  window.addEventListener('popstate', () => {
    if (actual === 'juego' && estado === 'jugando') {
      // «Atrás» durante la partida: pausa y sigue en la partida
      pausar();
      history.pushState({ p: 'juego' }, '');
      return;
    }
    if (actual === 'juego') terminarSesion();
    mostrar('inicio');
    if (recargaPendiente) location.reload();
  });

  $$('[data-ir]').forEach(b => b.addEventListener('click', () => ir(b.dataset.ir)));
  $$('[data-volver]').forEach(b => b.addEventListener('click', () => history.back()));

  /* ================= Selectores segmentados ================= */
  function segmentado(contenedor, valor, alCambiar) {
    const botones = contenedor.querySelectorAll('button');
    const marcar = v => botones.forEach(b => b.classList.toggle('sel', b.dataset.valor === v));
    marcar(valor);
    botones.forEach(b => b.onclick = () => { marcar(b.dataset.valor); alCambiar(b.dataset.valor); });
  }

  /* ================= Inicio ================= */
  function pintarInicio() {
    segmentado($('#sel-modo'), aj.modo, v => { aj.modo = v; guardarAj(); pintarInicio(); });
    segmentado($('#sel-velocidad'), aj.velocidad, v => { aj.velocidad = v; guardarAj(); pintarInicio(); });
    $('#desc-modo').textContent = DESC_MODO[aj.modo];
    const mejor = estDe(aj.modo, aj.velocidad).mejor;
    $('#record-titulo').textContent = mejor ? 'Récord' : 'Aún sin récord';
    $('#record-inicio').textContent = `${NOMBRE_MODO[aj.modo]} · ${NOMBRE_VEL[aj.velocidad]}`;
    $('#record-cifra').textContent = mejor ? String(mejor) : '—';
  }

  $('#btn-jugar').addEventListener('click', () => {
    Sonido.desbloquear();
    ir('juego');
    nuevaPartida();
  });

  /* ================= Sonido y vibración ================= */
  const Sonido = (() => {
    let ctx = null;
    function desbloquear() {
      if (!aj.sonido) return;
      try {
        if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
      } catch { ctx = null; }
    }
    function tono(frec, dur, tipo = 'square', vol = 0.06, retraso = 0, frecFin = null) {
      if (!aj.sonido || !ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime + retraso;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = tipo;
      o.frequency.setValueAtTime(frec, t);
      if (frecFin) o.frequency.exponentialRampToValueAtTime(frecFin, t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
    return {
      desbloquear,
      comer: () => tono(620, 0.07, 'square', 0.05, 0, 900),
      dorada: () => { tono(784, 0.08); tono(988, 0.08, 'square', 0.06, 0.08); tono(1319, 0.14, 'square', 0.06, 0.16); },
      muerte: () => tono(330, 0.45, 'sawtooth', 0.06, 0, 70),
      victoria: () => [523, 659, 784, 1047].forEach((f, i) => tono(f, 0.15, 'square', 0.06, i * 0.12)),
    };
  })();

  function vibrar(patron) {
    if (aj.vibracion && navigator.vibrate) { try { navigator.vibrate(patron); } catch { /* no disponible */ } }
  }

  /* ================= Partida ================= */
  const lienzo = $('#tablero');
  const ctx2d = lienzo.getContext('2d');
  let juego = null;
  let cols = null;
  let celda = 20;
  let estado = 'parado';   // parado | listo | jugando | pausa | fin
  let acumulado = 0;
  let ultimoT = 0;
  let inicioPartida = 0;
  let tiempoJugado = 0;
  let raf = 0;
  let recargaPendiente = false;

  function nuevaPartida() {
    juego = new Snake.Juego({
      modo: aj.modo, velocidad: aj.velocidad, dorada: aj.dorada, acelerar: aj.acelerar,
    });
    cols = Snake.colores();
    document.body.classList.toggle('con-cruceta', aj.cruceta);
    estado = 'listo';
    acumulado = 0;
    tiempoJugado = 0;
    $('#capa-inicio').classList.remove('oculta');
    $('#capa-pausa').classList.add('oculta');
    $('#capa-fin').classList.add('oculta');
    $('#txt-capa-modo').textContent = `${NOMBRE_MODO[aj.modo]} · ${NOMBRE_VEL[aj.velocidad]}`;
    botonBarra();
    requestAnimationFrame(() => { ajustarTamano(); actualizarMarcador(); pintar(); });
  }

  function botonBarra() {
    const b = $('#btn-menu-juego');
    const jugando = estado === 'jugando';
    b.classList.toggle('estado-pausa', jugando);
    b.classList.toggle('estado-seguir', estado === 'pausa');
    b.classList.toggle('estado-volver', !jugando && estado !== 'pausa');
    b.setAttribute('aria-label', jugando ? 'Pausa' : (estado === 'pausa' ? 'Seguir' : 'Menú'));
  }

  function empezar() {
    estado = 'jugando';
    botonBarra();
    $('#capa-inicio').classList.add('oculta');
    ultimoT = performance.now();
    inicioPartida = ultimoT;
    acumulado = 0;
    bucle();
  }

  function pausar() {
    if (estado !== 'jugando') return;
    tiempoJugado += performance.now() - inicioPartida;
    estado = 'pausa';
    botonBarra();
    cancelAnimationFrame(raf);
    $('#capa-pausa').classList.remove('oculta');
  }

  function reanudar() {
    if (estado !== 'pausa') return;
    Sonido.desbloquear();
    $('#capa-pausa').classList.add('oculta');
    estado = 'jugando';
    botonBarra();
    ultimoT = performance.now();
    inicioPartida = ultimoT;
    acumulado = 0;
    bucle();
  }

  function terminarSesion() {
    cancelAnimationFrame(raf);
    if (estado === 'jugando' || estado === 'pausa') registrarPartida(true);
    estado = 'parado';
    document.body.classList.remove('con-cruceta');
  }

  function bucle() {
    cancelAnimationFrame(raf);
    const marco = t => {
      if (estado !== 'jugando') return;
      acumulado += Math.min(250, t - ultimoT);
      ultimoT = t;
      let pasos = 0;
      while (acumulado >= juego.intervalo && estado === 'jugando' && pasos < 3) {
        acumulado -= juego.intervalo;
        procesar(juego.paso());
        pasos++;
      }
      if (pasos) pintar();       // entre paso y paso no cambia nada
      if (estado === 'jugando') raf = requestAnimationFrame(marco);
    };
    raf = requestAnimationFrame(marco);
  }

  function procesar(eventos) {
    if (!eventos.length) return;
    if (eventos.includes('comer')) { Sonido.comer(); vibrar(15); }
    if (eventos.includes('dorada')) { Sonido.dorada(); vibrar([20, 40, 20]); }
    actualizarMarcador();
    if (eventos.includes('muerte')) finPartida(false);
    else if (eventos.includes('victoria')) finPartida(true);
  }

  function actualizarMarcador() {
    $('#txt-puntos').textContent = juego.puntos;
    $('#txt-largo').textContent = juego.cuerpo.length;
    const mejor = estDe(aj.modo, aj.velocidad).mejor;
    $('#txt-record').textContent = Math.max(mejor, juego.puntos);
  }

  function registrarPartida(abandonada) {
    if (!juego || juego.pasos === 0) return null;
    const clave = claveEst(juego.op.modo, juego.op.velocidad);
    const e = estDe(juego.op.modo, juego.op.velocidad);
    const recordAnterior = e.mejor;
    e.jugadas++;
    e.suma += juego.puntos;
    e.manzanas += juego.manzanas;
    e.doradas += juego.doradas;
    e.maxLargo = Math.max(e.maxLargo, juego.cuerpo.length);
    e.tiempo += Math.round(tiempoJugado);
    e.mejor = Math.max(e.mejor, juego.puntos);
    est[clave] = e;
    guardar(CLAVE_EST, est);
    return { recordAnterior, nuevoRecord: juego.puntos > recordAnterior && juego.puntos > 0, abandonada };
  }

  function finPartida(victoria) {
    tiempoJugado += performance.now() - inicioPartida;
    estado = 'fin';
    botonBarra();
    cancelAnimationFrame(raf);
    pintar();
    if (victoria) { Sonido.victoria(); vibrar([40, 60, 40, 60, 120]); }
    else { Sonido.muerte(); vibrar([60, 40, 120]); }
    const r = registrarPartida(false);
    $('#txt-fin-titulo').textContent = victoria ? '¡Tablero lleno!' : (r && r.nuevoRecord ? '¡Nuevo récord!' : 'Fin de la partida');
    $('#txt-fin-puntos').textContent = juego.puntos;
    const partes = [`${juego.manzanas} manzana${juego.manzanas === 1 ? '' : 's'}`];
    if (juego.doradas) partes.push(`${juego.doradas} dorada${juego.doradas === 1 ? '' : 's'}`);
    partes.push(`largo ${juego.cuerpo.length}`);
    partes.push(formatoTiempo(tiempoJugado));
    let detalle = partes.join(' · ');
    if (r && !r.nuevoRecord && r.recordAnterior) detalle += `\nRécord: ${r.recordAnterior}`;
    $('#txt-fin-detalle').textContent = detalle;
    $('#txt-fin-detalle').style.whiteSpace = 'pre-line';
    setTimeout(() => $('#capa-fin').classList.remove('oculta'), 450);
  }

  function formatoTiempo(ms) {
    const s = Math.round(ms / 1000);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = s % 60;
    if (h) return `${h} h ${m} min`;
    return `${m}:${String(seg).padStart(2, '0')}`;
  }

  /* ---------- Tamaño y dibujo ---------- */
  function ajustarTamano() {
    if (actual !== 'juego') return;
    const zona = $('#zona-tablero');
    const ancho = zona.clientWidth - 16;
    const alto = zona.clientHeight - 8;
    celda = Math.max(8, Math.floor(Math.min(ancho / Snake.COLS, alto / Snake.FILAS)));
    const dpr = window.devicePixelRatio || 1;
    const w = celda * Snake.COLS, h = celda * Snake.FILAS;
    lienzo.style.width = w + 'px';
    lienzo.style.height = h + 'px';
    lienzo.width = Math.round(w * dpr);
    lienzo.height = Math.round(h * dpr);
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function pintar() {
    if (!juego || !cols) return;
    Snake.dibujar(ctx2d, juego, celda, cols, { cuadricula: aj.cuadricula });
  }

  window.addEventListener('resize', () => { ajustarTamano(); pintar(); });

  /* ---------- Controles ---------- */
  function direccion(dir) {
    if (actual !== 'juego') return;
    if (estado === 'listo') {
      if (dir === 'izquierda') return; // la serpiente mira a la derecha
      juego.girar(dir);
      empezar();
      return;
    }
    if (estado === 'jugando') juego.girar(dir);
  }

  // Deslizar: se detecta durante el movimiento, sin esperar a levantar el dedo,
  // y se puede encadenar otro giro sin soltar.
  const UMBRAL = 22;
  let toque = null;
  const pantallaJuego = $('#pantalla-juego');
  pantallaJuego.addEventListener('touchstart', e => {
    if (e.target.closest('button')) return;
    const t = e.changedTouches[0];
    toque = { x: t.clientX, y: t.clientY, id: t.identifier };
  }, { passive: true });
  pantallaJuego.addEventListener('touchmove', e => {
    if (!toque) return;
    const t = Array.from(e.changedTouches).find(tt => tt.identifier === toque.id);
    if (!t) return;
    const dx = t.clientX - toque.x, dy = t.clientY - toque.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < UMBRAL) return;
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'derecha' : 'izquierda') : (dy > 0 ? 'abajo' : 'arriba');
    direccion(dir);
    toque.x = t.clientX; toque.y = t.clientY;
  }, { passive: true });
  pantallaJuego.addEventListener('touchend', () => { toque = null; Sonido.desbloquear(); }, { passive: true });
  pantallaJuego.addEventListener('touchcancel', () => { toque = null; }, { passive: true });

  // Ratón (para probar en el ordenador)
  let raton = null;
  lienzo.addEventListener('mousedown', e => { raton = { x: e.clientX, y: e.clientY }; });
  window.addEventListener('mousemove', e => {
    if (!raton) return;
    const dx = e.clientX - raton.x, dy = e.clientY - raton.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < UMBRAL) return;
    direccion(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'derecha' : 'izquierda') : (dy > 0 ? 'abajo' : 'arriba'));
    raton = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener('mouseup', () => { raton = null; });

  // Cruceta
  $$('#cruceta button').forEach(b => {
    b.addEventListener('pointerdown', e => {
      e.preventDefault();
      b.classList.add('pulsado');
      direccion(b.dataset.dir);
    });
    const soltar = () => b.classList.remove('pulsado');
    b.addEventListener('pointerup', () => { soltar(); Sonido.desbloquear(); });
    b.addEventListener('pointerleave', soltar);
    b.addEventListener('pointercancel', soltar);
  });

  // Teclado
  const TECLAS = {
    ArrowUp: 'arriba', ArrowDown: 'abajo', ArrowLeft: 'izquierda', ArrowRight: 'derecha',
    w: 'arriba', s: 'abajo', a: 'izquierda', d: 'derecha',
  };
  window.addEventListener('keydown', e => {
    if (actual !== 'juego') return;
    if (TECLAS[e.key]) { e.preventDefault(); Sonido.desbloquear(); direccion(TECLAS[e.key]); }
    else if (e.key === ' ' || e.key === 'p') {
      e.preventDefault();
      if (estado === 'jugando') pausar(); else if (estado === 'pausa') reanudar();
    }
  });

  // Botones de la partida
  $('#btn-menu-juego').addEventListener('click', () => {
    if (estado === 'jugando') pausar();
    else if (estado === 'pausa') reanudar();
    else if (estado === 'listo' || estado === 'fin') history.back();
  });
  $('#btn-reanudar').addEventListener('click', reanudar);
  $('#btn-reiniciar').addEventListener('click', () => {
    registrarPartida(true);
    Sonido.desbloquear();
    nuevaPartida();
  });
  $('#btn-salir').addEventListener('click', () => history.back());
  $('#btn-otra').addEventListener('click', () => { Sonido.desbloquear(); nuevaPartida(); });
  $('#btn-fin-menu').addEventListener('click', () => history.back());

  // Pausa automática al salir de la app
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pausar();
  });

  /* ================= Estadísticas ================= */
  let modoEst = null;
  function pintarEstadisticas() {
    modoEst = modoEst || aj.modo;
    segmentado($('#est-modo'), modoEst, v => { modoEst = v; pintarEstadisticas(); });

    const vels = ['lenta', 'normal', 'rapida'];
    const datos = vels.map(v => estDe(modoEst, v));
    const filas = [
      ['Récord', d => d.mejor || '—', true],
      ['Partidas', d => d.jugadas],
      ['Media', d => d.jugadas ? Math.round(d.suma / d.jugadas) : '—'],
      ['Manzanas', d => d.manzanas],
      ['Doradas', d => d.doradas],
      ['Mayor largo', d => d.maxLargo || '—'],
      ['Tiempo', d => d.tiempo ? formatoTiempo(d.tiempo) : '—'],
    ];
    // Gráfica: récord de cada velocidad; la elegida en el inicio, en acento
    const mejores = datos.map(d => d.mejor);
    const tope = Math.max(...mejores);
    $('#est-graf-titulo').textContent = `Mejor récord en ${NOMBRE_MODO[modoEst]}`;
    $('#est-graf-cifra').textContent = tope ? String(tope) : '—';
    const barras = $('#est-barras');
    barras.textContent = '';
    vels.forEach((v, k) => {
      const i = document.createElement('i');
      const b = document.createElement('b');
      b.textContent = mejores[k] ? String(mejores[k]) : '—';
      i.appendChild(b);
      if (!mejores[k]) i.classList.add('vacia');
      if (v === aj.velocidad) i.classList.add('actual');
      i.style.height = tope ? Math.max(4, Math.round(100 * mejores[k] / tope)) + '%' : '4px';
      barras.appendChild(i);
    });

    let html = '<table class="tabla-est"><thead><tr><th></th>' +
      vels.map(v => `<th${v === aj.velocidad ? ' class="actual"' : ''}>${NOMBRE_VEL[v]}</th>`).join('') + '</tr></thead><tbody>';
    for (const [nombre, f, dest] of filas) {
      html += `<tr><td>${nombre}</td>` + datos.map(d => `<td${dest ? ' class="destacado"' : ''}>${f(d)}</td>`).join('') + '</tr>';
    }
    html += '</tbody></table>';
    $('#est-tabla').innerHTML = html;

    // Totales de todos los modos
    const todos = Object.values(est);
    const tot = todos.reduce((a, d) => ({
      jugadas: a.jugadas + d.jugadas, manzanas: a.manzanas + d.manzanas,
      doradas: a.doradas + d.doradas, tiempo: a.tiempo + d.tiempo,
    }), { jugadas: 0, manzanas: 0, doradas: 0, tiempo: 0 });
    $('#est-total').innerHTML = `
      <div class="fila"><span>Partidas en total</span><strong>${tot.jugadas}</strong></div>
      <div class="fila"><span>Manzanas comidas</span><strong>${tot.manzanas}</strong></div>
      <div class="fila"><span>Manzanas doradas</span><strong>${tot.doradas}</strong></div>
      <div class="fila"><span>Tiempo jugado</span><strong>${formatoTiempo(tot.tiempo)}</strong></div>`;
  }

  $('#btn-borrar-est').addEventListener('click', () => {
    if (!confirm('¿Borrar todas las estadísticas y récords? No se puede deshacer.')) return;
    est = {};
    guardar(CLAVE_EST, est);
    pintarEstadisticas();
    aviso('Estadísticas borradas');
  });

  /* ================= Ajustes ================= */
  function pintarAjustes() {
    segmentado($('#aj-tema'), aj.tema, v => { aj.tema = v; guardarAj(); aplicarTema(); });
    for (const k of ['cruceta', 'vibracion', 'sonido', 'dorada', 'acelerar', 'cuadricula']) {
      const el = $(`#aj-${k}`);
      el.checked = !!aj[k];
      el.onchange = () => {
        aj[k] = el.checked;
        guardarAj();
        if (k === 'vibracion' && el.checked) vibrar(30);
        if (k === 'sonido' && el.checked) { Sonido.desbloquear(); Sonido.comer(); }
      };
    }
  }

  /* ================= Aviso ================= */
  let tAviso = 0;
  function aviso(texto, ms = 2500) {
    const el = $('#aviso');
    el.textContent = texto;
    el.classList.remove('oculto');
    clearTimeout(tAviso);
    tAviso = setTimeout(() => el.classList.add('oculto'), ms);
  }

  /* ================= Service worker y actualizaciones ================= */
  async function mostrarVersion() {
    try {
      const claves = await caches.keys();
      const c = claves.find(k => k.startsWith('snake-'));
      $('#txt-version').textContent = c ? `Versión ${c.slice(6)}` : '';
    } catch { /* sin caché */ }
  }

  if ('serviceWorker' in navigator) {
    const habiaControlador = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.update().catch(() => {});
    }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      mostrarVersion();
      if (!habiaControlador) return;
      if (actual === 'juego' && (estado === 'jugando' || estado === 'pausa')) {
        recargaPendiente = true;     // se recarga al volver al menú
      } else {
        location.reload();
      }
    });
  }

  /* ================= Arranque ================= */
  aplicarTema();
  history.replaceState({ p: 'inicio' }, '');
  mostrar('inicio');
  mostrarVersion();
})();
