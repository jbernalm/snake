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
      }
      this.cuerpo.unshift(nueva);
      this.ocupadas.add(ni);
      this.pasos++;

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

    casillaLibre() {
      const libres = [];
      for (let y = 0; y < FILAS; y++) {
        for (let x = 0; x < COLS; x++) {
          const i = idx(x, y);
          if (this.ocupadas.has(i) || this.muros.has(i)) continue;
          if (this.comida && this.comida.x === x && this.comida.y === y) continue;
          if (this.dorada && this.dorada.x === x && this.dorada.y === y) continue;
          libres.push({ x, y });
        }
      }
      if (!libres.length) return null;
      return libres[Math.floor(this.rnd() * libres.length)];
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
      tablero: v('--t-casilla'), alt: v('--t-casilla-alt'),
      serpiente: v('--t-serpiente'), cabeza: v('--t-cabeza'), ojos: v('--t-ojos'),
      manzana: v('--t-manzana'), hoja: v('--t-hoja'), dorada: v('--t-dorada'), anillo: v('--t-anillo'),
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

    // Manzana
    if (juego.comida) dibujarManzana(ctx, juego.comida, c, col.manzana, col.hoja);

    // Manzana dorada con anillo de tiempo
    if (juego.dorada) {
      const g = juego.dorada;
      const parpadeo = g.resta < 1500 && Math.floor(g.resta / 150) % 2 === 0;
      if (!parpadeo) dibujarManzana(ctx, g, c, col.dorada, col.hoja);
      const cx = g.x * c + c / 2, cy = g.y * c + c / 2;
      ctx.strokeStyle = col.anillo;
      ctx.lineWidth = Math.max(2, c * 0.09);
      ctx.beginPath();
      ctx.arc(cx, cy, c * 0.62, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * Math.max(0, g.resta / g.total));
      ctx.stroke();
    }

    // Serpiente: de la cola a la cabeza
    const cuerpo = juego.cuerpo;
    const m = Math.max(1, Math.round(c * 0.08));
    for (let k = cuerpo.length - 1; k >= 0; k--) {
      const s = cuerpo[k];
      const esCabeza = k === 0;
      ctx.fillStyle = esCabeza ? col.cabeza : col.serpiente;
      rectRedondo(ctx, s.x * c + m, s.y * c + m, c - 2 * m, c - 2 * m, c * 0.28);
      // Une con el segmento siguiente (si son vecinos, no al atravesar el borde)
      if (k > 0) {
        const p = cuerpo[k - 1];
        const dx = p.x - s.x, dy = p.y - s.y;
        if (Math.abs(dx) + Math.abs(dy) === 1) {
          ctx.fillStyle = col.serpiente;
          const x0 = Math.min(s.x, p.x) * c, y0 = Math.min(s.y, p.y) * c;
          if (dx !== 0) ctx.fillRect(x0 + c / 2, s.y * c + m, c, c - 2 * m);
          else ctx.fillRect(s.x * c + m, y0 + c / 2, c - 2 * m, c);
        }
      }
    }

    // Cabeza encima de las uniones, con ojos
    const cab = cuerpo[0];
    ctx.fillStyle = juego.vivo ? col.cabeza : col.peligro;
    rectRedondo(ctx, cab.x * c + m, cab.y * c + m, c - 2 * m, c - 2 * m, c * 0.3);
    dibujarOjos(ctx, cab, juego.dir, c, col.ojos, !juego.vivo);
  }

  function dibujarManzana(ctx, p, c, color, hoja) {
    const cx = p.x * c + c / 2, cy = p.y * c + c / 2 + c * 0.04;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, c * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hoja;
    ctx.beginPath();
    ctx.ellipse(cx + c * 0.12, cy - c * 0.36, c * 0.14, c * 0.07, -0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  function dibujarOjos(ctx, cab, dir, c, color, muerto) {
    const d = DIRS[dir];
    const cx = cab.x * c + c / 2, cy = cab.y * c + c / 2;
    const ad = c * 0.14, lado = c * 0.2, r = Math.max(1.5, c * 0.09);
    const px = -d.y, py = d.x; // perpendicular
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, c * 0.07);
    for (const s of [-1, 1]) {
      const ox = cx + d.x * ad + px * lado * s;
      const oy = cy + d.y * ad + py * lado * s;
      if (muerto) {
        ctx.beginPath();
        ctx.moveTo(ox - r, oy - r); ctx.lineTo(ox + r, oy + r);
        ctx.moveTo(ox + r, oy - r); ctx.lineTo(ox - r, oy + r);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  return { Juego, dibujar, colores, COLS, FILAS, VELOCIDADES, DIRS };
})();
