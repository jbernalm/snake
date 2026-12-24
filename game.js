/* Motor y dibujo del Snake. Sin dependencias. */
'use strict';

const Snake = (() => {
  const COLS = 17;
  const FILAS = 21;

  // Milisegundos por paso al empezar, según la velocidad elegida
  const VELOCIDADES = { lenta: 170, normal: 125, rapida: 90 };
  const INTERVALO_MIN = 55;
  const FACTOR_ACELERA = 0.94;   // cada 5 manzanas, 6 % más rápido
  const MANZANAS_POR_NIVEL = 5;

  const PUNTOS_MANZANA = 10;
  const PUNTOS_DORADA = 50;
  const PROB_DORADA = 0.2;       // tras comer una manzana normal
  const DURACION_DORADA = 6000;  // ms

  const MAX_RESTOS = 8;          // corazones de manzana que se quedan en el suelo
  const PASOS_DESVANECER = 14;   // los que sobran se borran poco a poco

  const DIRS = {
    arriba: { x: 0, y: -1 },
    abajo: { x: 0, y: 1 },
    izquierda: { x: -1, y: 0 },
    derecha: { x: 1, y: 0 },
  };
  const OPUESTA = { arriba: 'abajo', abajo: 'arriba', izquierda: 'derecha', derecha: 'izquierda' };

  const idx = (x, y) => y * COLS + x;

  class Juego {
    /**
     * opciones: { modo: 'clasico'|'sinparedes'|'obstaculos', velocidad, dorada, acelerar }
     */
    constructor(opciones, aleatorio = Math.random) {
      this.op = opciones;
      this.rnd = aleatorio;
      this.reiniciar();
    }

    reiniciar() {
      const fila = Math.floor(FILAS / 2);
      // Cabeza primero
      this.cuerpo = [{ x: 5, y: fila }, { x: 4, y: fila }, { x: 3, y: fila }];
      this.ocupadas = new Set(this.cuerpo.map(s => idx(s.x, s.y)));
      this.dir = 'derecha';
      this.cola = [];               // giros pendientes (máx. 2)
      this.puntos = 0;
      this.manzanas = 0;
      this.doradas = 0;
      this.pasos = 0;
      this.vivo = true;
      this.ganado = false;
      this.dorada = null;           // { x, y, resta, total }
      this.tragadas = new Map();    // casilla -> ¿era dorada?; ahí la serpiente va hinchada
      this.restos = [];             // corazones en el suelo: { x, y, dorada, fuera }
      this.muros = new Set();
      if (this.op.modo === 'obstaculos') this.generarMuros();
      this.comida = this.casillaLibre();
      this.anterior = null;
    }

    get intervalo() {
      const base = VELOCIDADES[this.op.velocidad] || VELOCIDADES.normal;
      if (!this.op.acelerar) return base;
      const nivel = Math.floor(this.manzanas / MANZANAS_POR_NIVEL);
      return Math.max(INTERVALO_MIN, Math.round(base * Math.pow(FACTOR_ACELERA, nivel)));
    }

    get cabeza() { return this.cuerpo[0]; }

    girar(dir) {
      if (!DIRS[dir]) return false;
      const ultima = this.cola.length ? this.cola[this.cola.length - 1] : this.dir;
      if (dir === ultima || dir === OPUESTA[ultima]) return false;
      if (this.cola.length >= 2) return false;
      this.cola.push(dir);
      return true;
    }

    /** Avanza un paso. Devuelve una lista de eventos: 'comer', 'dorada', 'dorada-fuera', 'muerte', 'victoria'. */
    paso() {
      const eventos = [];
      if (!this.vivo || this.ganado) return eventos;

      if (this.cola.length) this.dir = this.cola.shift();
      const d = DIRS[this.dir];
      const cab = this.cabeza;
      let nx = cab.x + d.x;
      let ny = cab.y + d.y;

      if (this.op.modo === 'sinparedes') {
        nx = (nx + COLS) % COLS;
        ny = (ny + FILAS) % FILAS;
      } else if (nx < 0 || ny < 0 || nx >= COLS || ny >= FILAS) {
        return this.morir(eventos, null);
      }

      const nueva = { x: nx, y: ny };
      const ni = idx(nx, ny);
      const comeNormal = this.comida && nx === this.comida.x && ny === this.comida.y;
      const comeDorada = this.dorada && nx === this.dorada.x && ny === this.dorada.y;
      const crece = comeNormal || comeDorada;

      // La cola se mueve en este paso si no crece, así que no cuenta como choque
      const colaCelda = this.cuerpo[this.cuerpo.length - 1];
      const ci = idx(colaCelda.x, colaCelda.y);
      if (this.muros.has(ni) || (this.ocupadas.has(ni) && (crece || ni !== ci))) {
        return this.morir(eventos, nueva);
      }

      if (!crece) {
        this.cuerpo.pop();
        this.ocupadas.delete(ci);
        // Ya ha pasado toda la serpiente: queda el corazón de la manzana
        if (this.tragadas.has(ci)) {
          this.restos.push({ x: colaCelda.x, y: colaCelda.y, dorada: this.tragadas.get(ci), fuera: 0 });
          this.tragadas.delete(ci);
        }
      }
      this.envejecerRestos();
      this.cuerpo.unshift(nueva);
      this.ocupadas.add(ni);
      this.pasos++;

      if (crece) this.tragadas.set(ni, !!comeDorada);

      if (comeNormal) {
        this.puntos += PUNTOS_MANZANA;
        this.manzanas++;
        eventos.push('comer');
        this.comida = this.casillaLibre();
        if (this.op.dorada && !this.dorada && this.manzanas >= 3 && this.rnd() < PROB_DORADA) {
          const c = this.casillaLibre();
          if (c) this.dorada = { x: c.x, y: c.y, resta: DURACION_DORADA, total: DURACION_DORADA };
        }
      }
      if (comeDorada) {
        this.puntos += PUNTOS_DORADA;
        this.doradas++;
        this.dorada = null;
        eventos.push('dorada');
      }

      if (this.dorada) {
        this.dorada.resta -= this.intervalo;
        if (this.dorada.resta <= 0) {
          this.dorada = null;
          eventos.push('dorada-fuera');
        }
      }

      if (!this.comida) {
        this.ganado = true;
        eventos.push('victoria');
      }
      return eventos;
    }

    morir(eventos, donde) {
      this.vivo = false;
      this.choque = donde;
      eventos.push('muerte');
      return eventos;
    }

    envejecerRestos() {
      const sobran = this.restos.length - MAX_RESTOS;
      for (let k = 0; k < sobran; k++) this.restos[k].fuera++;
      this.restos = this.restos.filter(r => r.fuera < PASOS_DESVANECER);
    }

    /** Casilla libre al azar. Evita los corazones del suelo mientras haya otro sitio. */
    casillaLibre() {
      const libres = [];
      const conResto = new Set(this.restos.map(r => idx(r.x, r.y)));
      const encima = [];
      for (let y = 0; y < FILAS; y++) {
        for (let x = 0; x < COLS; x++) {
          const i = idx(x, y);
          if (this.ocupadas.has(i) || this.muros.has(i)) continue;
          if (this.comida && this.comida.x === x && this.comida.y === y) continue;
          if (this.dorada && this.dorada.x === x && this.dorada.y === y) continue;
          (conResto.has(i) ? encima : libres).push({ x, y });
        }
      }
      if (libres.length) return libres[Math.floor(this.rnd() * libres.length)];
      if (!encima.length) return null;
      const c = encima[Math.floor(this.rnd() * encima.length)];
      this.restos = this.restos.filter(r => r.x !== c.x || r.y !== c.y);
      return c;
    }

    /* ---------- Obstáculos ---------- */
    generarMuros() {
      const filaInicio = Math.floor(FILAS / 2);
      for (let intento = 0; intento < 200; intento++) {
        const muros = new Set();
        const tramos = 7 + Math.floor(this.rnd() * 3);
        let colocados = 0;
        for (let t = 0; t < tramos * 6 && colocados < tramos; t++) {
          const horizontal = this.rnd() < 0.5;
          const largo = 3 + Math.floor(this.rnd() * 3);
          const x0 = 1 + Math.floor(this.rnd() * (COLS - 2 - (horizontal ? largo : 0)));
          const y0 = 1 + Math.floor(this.rnd() * (FILAS - 2 - (horizontal ? 0 : largo)));
          const celdas = [];
          let valido = true;
          for (let k = 0; k < largo; k++) {
            const x = horizontal ? x0 + k : x0;
            const y = horizontal ? y0 : y0 + k;
            // Deja libre la franja de salida de la serpiente
            if (Math.abs(y - filaInicio) <= 1) { valido = false; break; }
            // Sin pegarse al borde ni a otros muros (evita rincones cerrados)
            if (x < 1 || y < 1 || x > COLS - 2 || y > FILAS - 2) { valido = false; break; }
            for (let dy = -1; dy <= 1 && valido; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                if (muros.has(idx(x + dx, y + dy))) { valido = false; break; }
              }
            }
            if (!valido) break;
            celdas.push(idx(x, y));
          }
          if (!valido) continue;
          celdas.forEach(c => muros.add(c));
          colocados++;
        }
        if (colocados >= 5 && this.conectado(muros)) {
          this.muros = muros;
          return;
        }
      }
      this.muros = new Set();
    }

    // Comprueba que todas las casillas libres se pueden alcanzar
    conectado(muros) {
      const total = COLS * FILAS - muros.size;
      const inicio = idx(this.cabeza.x, this.cabeza.y);
      const visto = new Set([inicio]);
      const pila = [inicio];
      while (pila.length) {
        const i = pila.pop();
        const x = i % COLS, y = (i - x) / COLS;
        for (const d of Object.values(DIRS)) {
          const vx = x + d.x, vy = y + d.y;
          if (vx < 0 || vy < 0 || vx >= COLS || vy >= FILAS) continue;
          const vi = idx(vx, vy);
          if (muros.has(vi) || visto.has(vi)) continue;
          visto.add(vi);
          pila.push(vi);
        }
      }
      return visto.size === total;
    }
  }

  /* ---------- Dibujo ---------- */
  function colores() {
    const cs = getComputedStyle(document.documentElement);
    const v = n => cs.getPropertyValue(n).trim();
    return {
      tablero: v('--t-casilla'), alt: v('--t-casilla-alt'), tinta: v('--t-tinta'),
      dorso: v('--t-dorso'), punto: v('--t-punto'), vientre: v('--t-vientre'), escama: v('--t-escama'),
      cabeza: v('--t-cabeza'), collar: v('--t-collar'), ojos: v('--t-ojos'), pupila: v('--t-pupila'), equis: v('--t-equis'), bigote: v('--t-bigote'),
      manzana: v('--t-manzana'), hoja: v('--t-hoja'), dorada: v('--t-dorada'), anillo: v('--t-anillo'),
      pulpa: v('--t-pulpa'),
      muro: v('--t-muro'), muroBorde: v('--t-muro-borde'), peligro: v('--t-choque'),
    };
  }

  function rectRedondo(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
    ctx.fill();
  }

  function dibujar(ctx, juego, c, col, opciones) {
    const W = COLS * c, H = FILAS * c;
    ctx.fillStyle = col.tablero;
    ctx.fillRect(0, 0, W, H);

    if (opciones.cuadricula) {
      ctx.fillStyle = col.alt;
      for (let y = 0; y < FILAS; y++) {
        for (let x = (y % 2); x < COLS; x += 2) ctx.fillRect(x * c, y * c, c, c);
      }
    }

    // Muros
    ctx.fillStyle = col.muro;
    ctx.strokeStyle = col.muroBorde;
    ctx.lineWidth = Math.max(1, c * 0.06);
    for (const i of juego.muros) {
      const x = i % COLS, y = (i - x) / COLS;
      const b = ctx.lineWidth / 2 + 1;
      rectRedondo(ctx, x * c + b, y * c + b, c - 2 * b, c - 2 * b, c * 0.16);
      ctx.stroke();
    }

    // Corazones de las manzanas comidas
    for (const r of juego.restos) dibujarResto(ctx, r, c, col);

    // Manzana
    if (juego.comida) dibujarManzana(ctx, juego.comida, c, col.manzana, col);

    // Manzana dorada con anillo de tiempo
    if (juego.dorada) {
      const g = juego.dorada;
      const parpadeo = g.resta < 1500 && Math.floor(g.resta / 150) % 2 === 0;
      if (!parpadeo) dibujarManzana(ctx, g, c, col.dorada, col);
      const cx = g.x * c + c / 2, cy = g.y * c + c / 2;
      ctx.strokeStyle = col.anillo;
      ctx.lineWidth = Math.max(2, c * 0.09);
      ctx.beginPath();
      ctx.arc(cx, cy, c * 0.62, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * Math.max(0, g.resta / g.total));
      ctx.stroke();
    }

    for (const t of tramos(juego)) dibujarCuerpo(ctx, t, c, col);
    dibujarCabeza(ctx, juego, c, col);
  }

  /* ---------- Serpiente ----------
     Un solo cuerpo curvo, partido a lo largo: dorso liso y vientre con escamas.
     Las medidas van en casillas (1 = una casilla). */
  const ANCHO = 0.34;            // medio grosor del cuerpo
  const HINCHA = 0.26;           // lo que se ensancha con la manzana dentro
  const LARGO_HINCHA = 0.88;     // hasta dónde llega el bulto desde el centro de la casilla
  const MUESTRAS = 12;           // puntos por casilla
  const ESCAMAS = 4;             // filas de escamas por casilla

  /** Trozos seguidos del cuerpo, de la cola a la cabeza. Sin paredes, se corta donde cruza el borde. */
  function tramos(juego) {
    const cuerpo = juego.cuerpo;
    const lista = [];
    let actual = [];
    const paso = (a, b) => {     // de a hacia b, contando el salto de lado a lado
      let dx = b.x - a.x, dy = b.y - a.y;
      const salta = Math.abs(dx) + Math.abs(dy) > 1;
      if (Math.abs(dx) > 1) dx = -Math.sign(dx);
      if (Math.abs(dy) > 1) dy = -Math.sign(dy);
      return { dx, dy, salta };
    };
    const nodo = (x, y, k) => {
      const s = cuerpo[k];
      return { x, y, k, bulto: juego.tragadas.has(idx(s.x, s.y)) };
    };
    for (let k = cuerpo.length - 1; k >= 0; k--) {
      const s = cuerpo[k];
      actual.push(nodo(s.x, s.y, k));
      if (k === 0) break;
      const p = cuerpo[k - 1];
      const { dx, dy, salta } = paso(s, p);
      if (salta) {
        // Sale por un lado y entra por el contrario: una casilla de más fuera del tablero
        actual.push(nodo(s.x + dx, s.y + dy, k - 1));
        lista.push(actual);
        actual = [nodo(p.x - dx, p.y - dy, k)];
      }
    }
    lista.push(actual);
    const total = cuerpo.length;
    return lista.map(nodos => ({ nodos, total }));
  }

  /** Puntos de la línea central con su normal y su medio grosor. */
  function muestrear({ nodos, total }) {
    const pts = [];
    const n = nodos.length;
    if (n < 2) return pts;
    const cola = Math.min(2.8, (total - 1) * 0.95);   // casillas en las que se afila
    // En las curvas, el bulto sale por fuera: por dentro no cabe
    const lado = j => {
      const a = nodos[j - 1], s = nodos[j], b = nodos[j + 1];
      return a && b ? (s.x - a.x) * (b.y - s.y) - (s.y - a.y) * (b.x - s.x) : 0;
    };
    const bultos = [];
    nodos.forEach((q, j) => {
      if (!q.bulto || q.k === 0) return;   // recién comida, lo que crece es la cabeza
      const giros = [lado(j), j ? lado(j - 1) : 0, j < n - 1 ? lado(j + 1) : 0];
      const cabe = g => (giros[0] === g ? 0.08 : giros.includes(g) ? 0.16 : HINCHA);
      bultos.push({ k: q.k, izq: cabe(-1), der: cabe(1) });
    });
    for (let j = 0; j < n; j++) {
      const s = nodos[j];
      const a = nodos[j - 1], b = nodos[j + 1];
      const ent = a ? { x: s.x - a.x, y: s.y - a.y } : { x: b.x - s.x, y: b.y - s.y };
      const sal = b ? { x: b.x - s.x, y: b.y - s.y } : ent;
      const esPunta = !a && s.k === total - 1;
      const giro = ent.x * sal.y - ent.y * sal.x;     // 0 recto, 1 a la derecha, -1 a la izquierda
      const hasta = b ? 1 : 0.45;                     // en la casilla de la cabeza, hasta el cuello
      const desde = esPunta ? 0.06 : 0;
      for (let i = (pts.length ? 1 : 0); i <= MUESTRAS; i++) {
        const t = desde + (hasta - desde) * i / MUESTRAS;
        let x, y, tx, ty;
        if (!giro) {
          x = s.x + 0.5 + ent.x * (t - 0.5);
          y = s.y + 0.5 + ent.y * (t - 0.5);
          tx = ent.x; ty = ent.y;
          if (esPunta) {         // la punta de la cola, un poco ondulada
            const o = 0.17 * Math.pow(1 - (t - desde) / (hasta - desde), 2);
            const p = -2 * 0.17 * (1 - (t - desde) / (hasta - desde)) / (hasta - desde);
            x += -ent.y * o; y += ent.x * o;
            tx += -ent.y * p; ty += ent.x * p;
            const l = Math.hypot(tx, ty); tx /= l; ty /= l;
          }
        } else {
          const ang = t * Math.PI / 2;
          const ox = s.x + 0.5 - ent.x / 2 + sal.x / 2, oy = s.y + 0.5 - ent.y / 2 + sal.y / 2;
          x = ox - sal.x * 0.5 * Math.cos(ang) + ent.x * 0.5 * Math.sin(ang);
          y = oy - sal.y * 0.5 * Math.cos(ang) + ent.y * 0.5 * Math.sin(ang);
          tx = ent.x * Math.cos(ang) + sal.x * Math.sin(ang);
          ty = ent.y * Math.cos(ang) + sal.y * Math.sin(ang);
        }
        const dCola = (total - 1 - s.k) + t - 0.06;   // distancia a la punta
        const afila = dCola >= cola ? 1 : Math.pow(Math.max(0, dCola / cola), 0.7);
        const w = ANCHO * afila;
        let izq = w, der = w;
        for (const q of bultos) {
          const d = Math.abs((q.k - s.k) + (t - 0.5));
          if (d >= LARGO_HINCHA) continue;
          const h = Math.pow(Math.cos(d / LARGO_HINCHA * Math.PI / 2), 1.4) * Math.min(1, 0.45 + afila * 0.55);
          izq = Math.max(izq, w + q.izq * h);
          der = Math.max(der, w + q.der * h);
        }
        if (giro < 0) izq = Math.min(izq, 0.47);
        if (giro > 0) der = Math.min(der, 0.47);
        // Por dentro de la curva, la mitad de filas de escamas para que no se junten
        const cada = MUESTRAS / ESCAMAS * (giro > 0 ? 2 : 1);
        pts.push({ x, y, nx: ty, ny: -tx, izq, der, fila: i % cada === 0, w });
      }
    }
    return pts;
  }

  function dibujarCuerpo(ctx, tramo, c, col) {
    const pts = muestrear(tramo);
    if (!pts.length) return;
    const linea = Math.max(1, c * 0.065);
    const izq = p => [(p.x + p.nx * p.izq) * c, (p.y + p.ny * p.izq) * c];
    const der = p => [(p.x - p.nx * p.der) * c, (p.y - p.ny * p.der) * c];
    const sigue = (lista, f, mover) => lista.forEach((p, i) => {
      const [x, y] = f(p);
      if (mover && !i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    const centro = p => [p.x * c, p.y * c];
    const vuelta = pts.slice().reverse();

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fillStyle = col.dorso;
    ctx.beginPath(); sigue(pts, izq, true); sigue(vuelta, der); ctx.closePath(); ctx.fill();
    ctx.fillStyle = col.vientre;
    ctx.beginPath(); sigue(pts, centro, true); sigue(vuelta, der); ctx.closePath(); ctx.fill();

    // Punteado del dorso
    ctx.fillStyle = col.punto;
    const r = Math.max(0.5, c * 0.032);
    ctx.beginPath();
    pts.forEach((p, i) => {
      if (i % 3 !== 1 || p.w < 0.2) return;
      const d = p.izq * (i % 6 === 1 ? 0.36 : 0.68);
      const x = (p.x + p.nx * d) * c, y = (p.y + p.ny * d) * c;
      ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
    });
    ctx.fill();

    // Escamas del vientre: filas de dos ondas
    ctx.strokeStyle = col.escama;
    ctx.lineWidth = Math.max(0.7, c * 0.038);
    ctx.beginPath();
    for (const p of pts) {
      if (!p.fila || p.w < 0.12) continue;
      const tx = -p.ny, ty = p.nx, o = 0.085 * Math.min(1, p.w / ANCHO);
      const q = (d, a) => [(p.x - p.nx * p.der * d + tx * a) * c, (p.y - p.ny * p.der * d + ty * a) * c];
      ctx.moveTo(...q(0, 0));
      ctx.quadraticCurveTo(...q(0.25, o * 2), ...q(0.5, 0));
      ctx.quadraticCurveTo(...q(0.75, o * 2), ...q(1, 0));
    }
    ctx.stroke();

    // Contorno y línea que separa las dos mitades
    ctx.strokeStyle = col.tinta;
    ctx.lineWidth = linea * 0.75;
    ctx.beginPath(); sigue(pts, centro, true); ctx.stroke();
    ctx.lineWidth = linea;
    ctx.beginPath(); sigue(pts, izq, true); sigue(vuelta, der); ctx.stroke();
  }

  /** Cabeza de perfil, con collar, ojo redondo y bigotes. */
  function dibujarCabeza(ctx, juego, c, col) {
    const cab = juego.cabeza, d = DIRS[juego.dir];
    const llena = juego.tragadas.has(idx(cab.x, cab.y));
    const e = c * (llena ? 1.2 : 1.06);
    ctx.save();
    ctx.translate((cab.x + 0.5) * c, (cab.y + 0.5) * c);
    // Mirando a la izquierda se voltea para que el ojo quede siempre arriba
    ctx.transform(d.x, d.y, -d.y, Math.abs(d.x), 0, 0);
    ctx.scale(e, e);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const linea = Math.max(1, c * 0.065) / e;

    // Bigotes, por debajo del morro
    const bigotes = (color, ancho) => {
      ctx.strokeStyle = color; ctx.lineWidth = ancho;
      ctx.beginPath();
      ctx.moveTo(0.16, 0.12); ctx.quadraticCurveTo(0.42, 0.22, 0.62, 0.2);
      ctx.moveTo(0.14, 0.15); ctx.quadraticCurveTo(0.36, 0.3, 0.57, 0.34);
      ctx.moveTo(0.11, 0.18); ctx.quadraticCurveTo(0.28, 0.36, 0.46, 0.46);
      ctx.stroke();
    };

    ctx.fillStyle = juego.vivo ? col.cabeza : col.peligro;
    ctx.strokeStyle = col.tinta;
    ctx.lineWidth = linea;
    ctx.beginPath();
    ctx.moveTo(-0.36, -0.33);
    ctx.bezierCurveTo(-0.2, -0.44, 0.02, -0.45, 0.16, -0.36);
    ctx.quadraticCurveTo(0.3, -0.26, 0.47, -0.22);
    ctx.quadraticCurveTo(0.54, -0.12, 0.49, -0.03);
    ctx.lineTo(0.38, 0.02);
    ctx.lineTo(0.46, 0.08);
    ctx.quadraticCurveTo(0.48, 0.18, 0.38, 0.22);
    ctx.bezierCurveTo(0.2, 0.26, 0.06, 0.42, -0.14, 0.4);
    ctx.quadraticCurveTo(-0.28, 0.39, -0.36, 0.33);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Boca
    ctx.beginPath(); ctx.moveTo(0.38, 0.02); ctx.quadraticCurveTo(0.28, 0.06, 0.2, 0.03); ctx.stroke();
    bigotes(col.tinta, linea * 0.95);
    bigotes(col.bigote, linea * 0.42);

    // Collar
    ctx.fillStyle = col.collar;
    ctx.strokeStyle = col.tinta;
    ctx.lineWidth = linea * 0.85;
    ctx.beginPath();
    ctx.moveTo(-0.46, -0.35);
    ctx.quadraticCurveTo(-0.38, 0, -0.46, 0.35);
    ctx.lineTo(-0.3, 0.39);
    ctx.quadraticCurveTo(-0.21, 0, -0.3, -0.39);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = col.tinta;
    ctx.beginPath();
    for (const [x, y] of [[-0.365, -0.23], [-0.335, 0], [-0.365, 0.23]]) {
      ctx.moveTo(x + 0.028, y); ctx.arc(x, y, 0.028, 0, Math.PI * 2);
    }
    ctx.fill();

    // Ojo
    ctx.lineWidth = linea * 0.85;
    if (juego.vivo) {
      ctx.fillStyle = col.ojos;
      ctx.beginPath(); ctx.ellipse(0.06, -0.14, 0.14, 0.125, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col.pupila;
      ctx.beginPath(); ctx.arc(0.09, -0.135, 0.062, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = col.equis;
      ctx.lineWidth = 0.075;
      ctx.beginPath();
      ctx.moveTo(-0.03, -0.24); ctx.lineTo(0.15, -0.06);
      ctx.moveTo(0.15, -0.24); ctx.lineTo(-0.03, -0.06);
      ctx.stroke();
    }
    ctx.restore();
  }

  function dibujarManzana(ctx, p, c, color, col) {
    ctx.save();
    ctx.translate((p.x + 0.5) * c, (p.y + 0.54) * c);
    ctx.scale(c, c);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = col.tinta;
    ctx.lineWidth = Math.max(1, c * 0.06) / c;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -0.24);
    ctx.bezierCurveTo(0.16, -0.38, 0.4, -0.27, 0.38, -0.01);
    ctx.bezierCurveTo(0.37, 0.22, 0.2, 0.42, 0, 0.34);
    ctx.bezierCurveTo(-0.2, 0.42, -0.37, 0.22, -0.38, -0.01);
    ctx.bezierCurveTo(-0.4, -0.27, -0.16, -0.38, 0, -0.24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -0.22); ctx.quadraticCurveTo(0, -0.36, -0.05, -0.45); ctx.stroke();
    ctx.fillStyle = col.hoja;
    ctx.beginPath();
    ctx.moveTo(0.01, -0.33);
    ctx.quadraticCurveTo(0.08, -0.5, 0.28, -0.46);
    ctx.quadraticCurveTo(0.22, -0.3, 0.01, -0.33);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth *= 0.8;
    ctx.stroke();
    ctx.restore();
  }

  /** Corazón mordido, tumbado en el suelo. */
  function dibujarResto(ctx, r, c, col) {
    ctx.save();
    ctx.globalAlpha = 0.85 * (1 - r.fuera / PASOS_DESVANECER);
    ctx.translate((r.x + 0.5) * c, (r.y + 0.52) * c);
    ctx.rotate([-0.5, 0.35, 0.8, -0.95, 0.1][(r.x * 3 + r.y * 7) % 5]);
    ctx.scale(c * 0.95, c * 0.95);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = col.tinta;
    const linea = Math.max(1, c * 0.055) / (c * 0.95);
    const piel = r.dorada ? col.dorada : col.manzana;

    ctx.beginPath();
    ctx.moveTo(-0.23, -0.27);
    ctx.quadraticCurveTo(0, -0.17, 0.23, -0.27);
    ctx.quadraticCurveTo(0.02, 0, 0.21, 0.29);
    ctx.quadraticCurveTo(0, 0.4, -0.21, 0.29);
    ctx.quadraticCurveTo(-0.02, 0, -0.23, -0.27);
    ctx.closePath();
    ctx.fillStyle = col.pulpa;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = piel;          // piel que queda arriba y abajo
    ctx.fillRect(-0.3, -0.32, 0.6, 0.18);
    ctx.fillRect(-0.3, 0.17, 0.6, 0.25);
    ctx.restore();
    ctx.lineWidth = linea;
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -0.22); ctx.quadraticCurveTo(0.01, -0.36, 0.07, -0.44); ctx.stroke();
    ctx.fillStyle = col.tinta;     // pepitas
    ctx.beginPath();
    ctx.ellipse(-0.035, 0.02, 0.028, 0.055, 0.25, 0, Math.PI * 2);
    ctx.ellipse(0.04, 0.05, 0.028, 0.055, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return { Juego, dibujar, colores, COLS, FILAS, VELOCIDADES, DIRS };
})();
