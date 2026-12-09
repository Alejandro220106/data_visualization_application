/* Interfaz: conecta la carga del CSV, los controles, el gráfico y su explicación. */
(function () {
  "use strict";

  const G = globalThis.Graficadora;
  const { leerCSV, ErrorCSV } = G.csv;
  const { TIPOS } = G.tipos;
  const E = G.estadisticas;
  const { MODOS } = G.grafico;

  // Límite de tamaño del CSV: una encuesta de este proyecto pesa unos pocos kilobytes.
  const TAMANO_MAXIMO = 5 * 1024 * 1024;
  const DATOS_EJEMPLO = "datos/Uso académico de IA en EcoCampus y Lourdes — ITI-624.csv";

  const el = {
    zonaCarga: document.getElementById("zona-carga"),
    archivo: document.getElementById("archivo"),
    cargarEjemplo: document.getElementById("cargar-ejemplo"),
    estadoArchivo: document.getElementById("estado-archivo"),
    avisos: document.getElementById("avisos"),
    seccionControles: document.getElementById("seccion-controles"),
    seccionGrafico: document.getElementById("seccion-grafico"),
    seccionLectura: document.getElementById("seccion-lectura"),
    pregunta: document.getElementById("pregunta"),
    campoAfirmacion: document.getElementById("campo-afirmacion"),
    afirmacion: document.getElementById("afirmacion"),
    tipoPregunta: document.getElementById("tipo-pregunta"),
    tipoGrafico: document.getElementById("tipo-grafico"),
    ayudaGrafico: document.getElementById("ayuda-grafico"),
    campoRecinto: document.getElementById("campo-recinto"),
    recinto: document.getElementById("recinto"),
    campoComparar: document.getElementById("campo-comparar"),
    comparar: document.getElementById("comparar"),
    modos: document.querySelectorAll('input[name="modo"]'),
    fuente: document.getElementById("fuente-grafico"),
    pieFuente: document.getElementById("pie-fuente"),
    contenedorLienzo: document.getElementById("contenedor-lienzo"),
    lienzo: document.getElementById("lienzo"),
    descargar: document.getElementById("descargar"),
    tabla: document.getElementById("tabla"),
    resumenTabla: document.getElementById("resumen-tabla"),
    bloqueMedidas: document.getElementById("bloque-medidas"),
    medidas: document.getElementById("medidas"),
  };

  // La imagen descargada se dibuja aparte, con ancho fijo y el doble de densidad, en el tema claro.
  const ANCHO_EXPORTACION = 1000;
  const DENSIDAD_EXPORTACION = 2;
  // En pantalla, el gráfico es el protagonista: en computadora su tarjeta llena el alto de la
  // ventana y su texto crece con el ancho.
  const ANCHO_COMPUTADORA = 720;
  const ALTURA_MAXIMA = 1200;
  const MARGEN_INFERIOR = 24;
  // Si la tarjeta empieza más abajo (en tableta va después de los filtros), se ajusta a la ventana sola.
  const INICIO_MAXIMO_TARJETA = 120;
  const ANCHO_TEXTO_NORMAL = 780;
  const ESCALA_TEXTO_MAXIMA = 1.45;

  const estado = {
    datos: null,
    columnaGrupo: null,
    grupos: [],
    preguntas: [],
    // Entradas de la lista: preguntas sueltas y cuadrículas (varias columnas de una misma pregunta).
    entradas: [],
    entrada: 0,
    // En una cuadrícula: "" = todas las afirmaciones juntas; si no, la columna de una afirmación.
    afirmacion: "",
    // Columna que se grafica (null cuando se ven todas las afirmaciones de una cuadrícula).
    pregunta: null,
    grupo: "",
    comparar: false,
    modo: MODOS.CANTIDAD,
    // null = automático; si no, el tipo elegido (se recuerda aunque una pregunta no lo admita).
    tipoGrafico: null,
    fuenteAutomatica: "",
    // Lo último que se dibujó, para volver a dibujarlo en la imagen descargada.
    ultimo: null,
  };
  let grafico = null;
  let anchoAnterior = window.innerWidth;
  let altoAnterior = window.innerHeight;

  Chart.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  function crear(etiqueta, texto, clase) {
    const nodo = document.createElement(etiqueta);
    if (texto !== undefined) nodo.textContent = texto;
    if (clase) nodo.className = clase;
    return nodo;
  }

  /** Cambia las opciones de una lista sin quitar el botón que la hace personalizable (ver index.html). */
  function ponerOpciones(lista, ...opciones) {
    for (const opcion of lista.querySelectorAll("option")) opcion.remove();
    lista.append(...opciones);
  }

  function mostrarAvisos(mensajes, esError = false) {
    el.avisos.replaceChildren(
      ...mensajes.map((mensaje) => {
        const parrafo = crear("p", mensaje, esError ? "aviso aviso--error" : "aviso");
        if (esError) parrafo.setAttribute("role", "alert");
        return parrafo;
      }),
    );
  }

  function reiniciar() {
    estado.datos = null;
    estado.fuenteAutomatica = "";
    estado.ultimo = null;
    el.fuente.value = "";
    el.pieFuente.textContent = "";
    if (grafico) grafico.destroy();
    grafico = null;
    el.estadoArchivo.textContent = "";
    for (const seccion of [el.seccionControles, el.seccionGrafico, el.seccionLectura]) seccion.hidden = true;
    document.body.classList.remove("con-datos");
  }

  function actualizarFuente() {
    const personalizada = el.fuente.value.trim().replace(/^fuente\s*:\s*/i, "");
    el.pieFuente.textContent = `Fuente: ${personalizada || estado.fuenteAutomatica}`;
  }

  function manejarError(error) {
    reiniciar();
    if (error instanceof ErrorCSV) {
      mostrarAvisos([error.message], true);
    } else {
      console.error(error);
      mostrarAvisos(["No se pudo leer el archivo. Revisa que sea el CSV descargado de Google Sheets."], true);
    }
  }

  function decodificar(buffer) {
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      throw new ErrorCSV(
        "El archivo no está en UTF-8. Descárgalo de nuevo desde Google Sheets con Archivo → Descargar → Valores separados por comas (.csv).",
      );
    }
  }

  async function leerArchivo(archivo) {
    if (!archivo) return;
    try {
      if (!/\.csv$/i.test(archivo.name)) throw new ErrorCSV("El archivo debe tener extensión .csv.");
      if (archivo.size > TAMANO_MAXIMO) throw new ErrorCSV("El archivo supera el límite de 5 MB.");
      cargarTexto(decodificar(await archivo.arrayBuffer()), archivo.name);
    } catch (error) {
      manejarError(error);
    } finally {
      el.archivo.value = "";
    }
  }

  async function cargarEjemplo() {
    let texto;
    try {
      const respuesta = await fetch(`${DATOS_EJEMPLO}?v=20261204`);
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      texto = await respuesta.text();
    } catch {
      reiniciar();
      mostrarAvisos(
        [
          "No se pudieron cargar los datos de ejemplo. Si abriste index.html con doble clic, el navegador bloquea esa lectura: usa «Elegir archivo CSV» y selecciona datos/Uso académico de IA en EcoCampus y Lourdes — ITI-624.csv.",
        ],
        true,
      );
      return;
    }
    try {
      cargarTexto(texto, "Datos del estudio", { ejemplo: true });
    } catch (error) {
      manejarError(error);
    }
  }

  function cargarTexto(texto, nombre, { ejemplo = false } = {}) {
    const { columnas, filas, avisos } = leerCSV(texto);
    const preguntas = columnas.map((columna) => ({
      columna,
      descripcion: E.describirPregunta(filas.map((fila) => fila[columna]), columna),
    }));
    // No se ofrecen las respuestas abiertas ni las preguntas en que todas las personas respondieron
    // lo mismo (por ejemplo, la de consentimiento y requisitos): su gráfico sería una sola barra.
    const respuestasDistintas = (columna) => new Set(filas.map((f) => f[columna]).filter(Boolean)).size;
    const graficables = preguntas.filter(
      (p) => p.descripcion.tipo !== TIPOS.TEXTO_LIBRE && respuestasDistintas(p.columna) > 1,
    );
    if (graficables.length === 0) {
      throw new ErrorCSV("El archivo no tiene preguntas que se puedan graficar.");
    }

    estado.datos = { columnas, filas };
    estado.preguntas = graficables;
    const descripciones = new Map(graficables.map((p) => [p.columna, p.descripcion]));
    estado.entradas = E.agruparCuadriculas(graficables.map((p) => p.columna)).map((entrada) =>
      entrada.afirmaciones
        ? { ...entrada, afirmaciones: entrada.afirmaciones.map((a) => ({ ...a, descripcion: descripciones.get(a.columna) })) }
        : entrada,
    );
    estado.columnaGrupo = E.detectarColumnaGrupo(columnas);
    estado.grupos = E.gruposDisponibles(filas, estado.columnaGrupo);
    estado.grupo = "";
    estado.comparar = false;
    estado.tipoGrafico = null;
    estado.fuenteAutomatica = ejemplo
      ? "elaboración propia con datos de la encuesta del proyecto ITI-624, UTN San Carlos (2026)."
      : `datos del archivo «${nombre}».`;
    el.fuente.value = "";
    actualizarFuente();
    // Se empieza por la primera pregunta del formulario (la marca temporal queda disponible
    // como serie cronológica, pero no es la primera).
    const primera = estado.entradas.findIndex(
      (entrada) => entrada.afirmaciones || descripciones.get(entrada.columna).tipo !== TIPOS.CRONOLOGICA,
    );
    elegirEntrada(Math.max(0, primera));

    const mensajes = [...avisos];
    const identificadores = G.privacidad.columnasIdentificadoras(columnas);
    if (identificadores.length) {
      mensajes.push(
        `El archivo parece contener datos personales (${identificadores.join(", ")}). Elimina esas columnas en Google Sheets antes de usar la herramienta.`,
      );
    }
    if (!estado.columnaGrupo) {
      mensajes.push("No se encontró una columna de recinto: el filtro y la comparación por recinto no están disponibles.");
    }
    mostrarAvisos(mensajes);

    el.estadoArchivo.textContent = `${nombre}: ${filas.length} ${filas.length === 1 ? "respuesta" : "respuestas"} y ${columnas.length} columnas.`;
    prepararControles();
    render();
  }

  /** Entrada elegida en la lista: una pregunta suelta o una cuadrícula. */
  function entradaActual() {
    return estado.entradas[estado.entrada];
  }

  /** Elige una entrada de la lista; en una cuadrícula empieza mostrando todas sus afirmaciones. */
  function elegirEntrada(indice) {
    estado.entrada = indice;
    estado.afirmacion = "";
    const entrada = entradaActual();
    estado.pregunta = entrada.afirmaciones ? null : entrada.columna;
  }

  /** Muestra el selector de afirmación solo en las cuadrículas. */
  function prepararAfirmaciones() {
    const { afirmaciones } = entradaActual();
    el.campoAfirmacion.hidden = !afirmaciones;
    if (!afirmaciones) return;
    const todas = crear("option", `Todas las afirmaciones (${afirmaciones.length})`);
    todas.value = "";
    ponerOpciones(
      el.afirmacion,
      todas,
      ...afirmaciones.map(({ columna, afirmacion }) => {
        const opcion = crear("option", afirmacion);
        opcion.value = columna;
        return opcion;
      }),
    );
    el.afirmacion.value = estado.afirmacion;
  }

  function prepararControles() {
    ponerOpciones(
      el.pregunta,
      ...estado.entradas.map(({ enunciado }, i) => {
        const opcion = crear("option", enunciado);
        opcion.value = String(i);
        return opcion;
      }),
    );
    el.pregunta.value = String(estado.entrada);
    prepararAfirmaciones();

    const hayRecinto = Boolean(estado.columnaGrupo) && estado.grupos.length > 0;
    el.campoRecinto.hidden = !hayRecinto;
    el.campoComparar.hidden = !hayRecinto || estado.grupos.length < 2;
    const todos = crear("option", "Todos los recintos");
    todos.value = "";
    ponerOpciones(
      el.recinto,
      todos,
      ...estado.grupos.map((grupo) => {
        const opcion = crear("option", grupo);
        opcion.value = grupo;
        return opcion;
      }),
    );
    el.recinto.value = "";
    el.comparar.checked = false;
    for (const radio of el.modos) radio.checked = radio.value === estado.modo;

    // La clase cambia la distribución (panel lateral en computadora) antes de medir el lienzo.
    document.body.classList.add("con-datos");
    for (const seccion of [el.seccionControles, el.seccionGrafico, el.seccionLectura]) seccion.hidden = false;
  }

  /** Factor para agrandar el texto del gráfico en pantallas anchas (1 en teléfono y tableta). */
  function escalaTexto(ancho) {
    return Math.min(ESCALA_TEXTO_MAXIMA, Math.max(1, ancho / ANCHO_TEXTO_NORMAL));
  }

  /**
   * Alto del gráfico en pantalla: el sugerido en teléfono; en computadora, el que hace que la
   * tarjeta completa (barra de controles y lienzo) quepa en la ventana.
   */
  function alturaEnPantalla(sugerida) {
    if (window.innerWidth < ANCHO_COMPUTADORA) return sugerida;
    // La barra de controles y la fuente no dependen del alto del lienzo.
    const fueraDelLienzo = el.seccionGrafico.offsetHeight - el.contenedorLienzo.offsetHeight;
    const inicio = Math.min(INICIO_MAXIMO_TARJETA, el.seccionGrafico.getBoundingClientRect().top + window.scrollY);
    const ventana = window.innerHeight - inicio - fueraDelLienzo - MARGEN_INFERIOR;
    return Math.round(Math.max(sugerida, Math.min(ALTURA_MAXIMA, ventana)));
  }

  function celdaNumero(texto) {
    return crear("td", texto, "numero");
  }

  function tablaSimple(pregunta, resumen, tipo) {
    const tabla = crear("table");
    tabla.append(crear("caption", `Frecuencias de «${pregunta}»`));
    const encabezado = crear("tr");
    encabezado.append(crear("th", "Respuesta"), crear("th", "Personas", "numero"), crear("th", "Porcentaje", "numero"));
    const cuerpo = crear("tbody");
    for (const f of resumen.frecuencias) {
      const fila = crear("tr");
      fila.append(crear("td", f.categoria), celdaNumero(String(f.cantidad)), celdaNumero(E.formatearPorcentaje(f.porcentaje)));
      cuerpo.append(fila);
    }
    const pie = crear("tfoot");
    const filasPie = [[tipo === TIPOS.MULTIRESPUESTA ? "Personas que respondieron" : "Respuestas válidas", resumen.personas]];
    if (tipo === TIPOS.MULTIRESPUESTA) filasPie.push(["Opciones marcadas en total", resumen.selecciones]);
    if (resumen.omitidas) filasPie.push(["Sin respuesta (excluidas)", resumen.omitidas]);
    if (resumen.noAplica) filasPie.push(["«No aplica» (excluidas)", resumen.noAplica]);
    if (resumen.invalidas) filasPie.push(["Valores no numéricos (excluidos)", resumen.invalidas]);
    for (const [etiqueta, valor] of filasPie) {
      const fila = crear("tr");
      fila.append(crear("th", etiqueta), celdaNumero(String(valor)), crear("td"));
      pie.append(fila);
    }
    const cabeza = crear("thead");
    cabeza.append(encabezado);
    tabla.append(cabeza, cuerpo, pie);
    return tabla;
  }

  function tablaComparacion(pregunta, comparacion) {
    const tabla = crear("table");
    tabla.append(crear("caption", `Porcentaje dentro de cada recinto para «${pregunta}»`));
    const encabezado = crear("tr");
    encabezado.append(crear("th", "Respuesta"));
    for (const grupo of comparacion.grupos) {
      encabezado.append(crear("th", `${grupo.nombre} (n = ${grupo.resumen.personas})`, "numero"));
    }
    const cuerpo = crear("tbody");
    comparacion.categorias.forEach((categoria, i) => {
      const fila = crear("tr");
      fila.append(crear("td", categoria));
      for (const grupo of comparacion.grupos) {
        const f = grupo.resumen.frecuencias[i];
        fila.append(celdaNumero(`${E.formatearPorcentaje(f.porcentaje)} (${f.cantidad})`));
      }
      cuerpo.append(fila);
    });
    const cabeza = crear("thead");
    cabeza.append(encabezado);
    tabla.append(cabeza, cuerpo);
    return tabla;
  }

  /** Serie estadística de la pregunta, como se clasifica en el curso (Clase 3). */
  function serieEstadistica(tipo, descripcion, columna) {
    if (columna === estado.columnaGrupo) return "Serie geográfica";
    if (tipo === TIPOS.CRONOLOGICA) return "Serie cronológica";
    if (tipo === TIPOS.NUMERICA) return "Serie cuantitativa";
    if (tipo === TIPOS.ESCALA) {
      return /^\d+$/.test(descripcion.orden?.[0] ?? "") ? "Serie cuantitativa discreta" : "Serie cualitativa ordinal";
    }
    return "Serie cualitativa";
  }

  function actualizarControles(tipo, descripcion, columna) {
    // Dos etiquetas breves: el tipo de pregunta y su serie estadística. El detalle va en el título.
    const descripcionTipo = {
      [TIPOS.CATEGORICA]: ["Opción única", "Cada persona eligió una opción."],
      [TIPOS.MULTIRESPUESTA]: ["Selección múltiple", "Cada persona podía marcar varias opciones."],
      [TIPOS.ESCALA]: ["Escala", "Las categorías siguen el orden de sus niveles."],
      [TIPOS.NUMERICA]: ["Numérica", "Se agrupa en clases (distribución de frecuencias)."],
      [TIPOS.CRONOLOGICA]: ["Fecha de respuesta", "Se cuentan las respuestas por día."],
    };
    const [nombreTipo, detalleTipo] = descripcionTipo[tipo] ?? [tipo, ""];
    const etiquetaTipo = crear("span", nombreTipo, "etiqueta");
    etiquetaTipo.title = detalleTipo;
    el.tipoPregunta.replaceChildren(
      crear("span", "Tipo de pregunta: ", "oculto-visual"),
      etiquetaTipo,
      crear("span", serieEstadistica(tipo, descripcion, columna), "etiqueta etiqueta--serie"),
    );

    const puedeComparar = estado.grupos.length >= 2 && estado.pregunta !== estado.columnaGrupo;
    if (!puedeComparar) estado.comparar = false;
    el.comparar.checked = estado.comparar;
    el.comparar.disabled = !puedeComparar;
    el.campoComparar.title = puedeComparar
      ? "Muestra los recintos lado a lado, en porcentaje dentro de cada uno."
      : "No disponible para la pregunta del recinto.";
    el.recinto.disabled = estado.comparar;
    for (const radio of el.modos) {
      radio.disabled = estado.comparar;
      radio.checked = estado.comparar ? radio.value === MODOS.PORCENTAJE : radio.value === estado.modo;
    }
  }

  /**
   * Llena el selector de tipo de gráfico: «Automático» con la sugerencia, los tipos
   * no disponibles deshabilitados con su motivo al pasar el puntero.
   */
  function actualizarSelectorGrafico(evaluacion, sugerido, mostrado) {
    const { NOMBRES_GRAFICO } = G.grafico;
    const automatico = crear("option", `Automático (${NOMBRES_GRAFICO[sugerido].toLowerCase()})`);
    automatico.value = "";
    ponerOpciones(
      el.tipoGrafico,
      automatico,
      ...evaluacion.map(({ tipoGrafico, nombre, disponible, razon }) => {
        const opcion = crear("option", disponible ? nombre : `${nombre} (no disponible)`);
        opcion.value = tipoGrafico;
        opcion.disabled = !disponible;
        // El motivo aparece al pasar el puntero sobre la opción deshabilitada.
        if (!disponible) opcion.title = razon;
        return opcion;
      }),
    );
    const respetaEleccion = estado.tipoGrafico !== null && mostrado === estado.tipoGrafico;
    el.tipoGrafico.value = respetaEleccion ? estado.tipoGrafico : "";

    const contenido = [];
    if (estado.tipoGrafico !== null && !respetaEleccion) {
      const elegido = evaluacion.find((e) => e.tipoGrafico === estado.tipoGrafico);
      contenido.push(
        crear(
          "p",
          `«${elegido.nombre}» no está disponible para esta pregunta: ${elegido.razon} Se muestra: ${NOMBRES_GRAFICO[mostrado].toLowerCase()}.`,
        ),
      );
    }
    el.ayudaGrafico.replaceChildren(...contenido);
  }

  /** Tipo de gráfico que se dibuja para las categorías actuales. */
  function elegirGrafico(tipo, categorias, anchoDisponible, comparar = estado.comparar) {
    const evaluacion = G.grafico.evaluarGraficos({
      tipo,
      categorias,
      comparar,
      grupos: estado.grupos.length,
    });
    const sugerido = G.grafico.graficoSugerido(tipo, categorias, anchoDisponible, comparar);
    const mostrado = G.grafico.resolverGrafico(estado.tipoGrafico, evaluacion, sugerido);
    actualizarSelectorGrafico(evaluacion, sugerido, mostrado);
    return mostrado;
  }

  /** Tabla de distribución de frecuencias con el esquema del curso (Trabajo académico, clase 4). */
  function tablaClases(pregunta, resumen) {
    const { k, amplitud, rango, decimales } = resumen.distribucion;
    const formato = (valor, extra = 0) =>
      valor.toLocaleString("es-CR", { maximumFractionDigits: decimales + extra, useGrouping: false });
    const tabla = crear("table");
    tabla.append(
      crear("caption", `Distribución de frecuencias de «${pregunta}»: k = ${k} clases, amplitud = ${formato(amplitud)}, rango = ${formato(rango)}`),
    );
    const encabezados = [
      ["Límites indicados"],
      ["Límites reales"],
      ["Punto medio (xi)", "numero"],
      ["fi", "numero"],
      ["fr", "numero"],
      ["F «menos de»", "numero"],
      ["Fr «menos de»", "numero"],
      ["F «más de»", "numero"],
      ["Fr «más de»", "numero"],
    ];
    const encabezado = crear("tr");
    for (const [texto, clase] of encabezados) {
      const celda = crear("th", texto, clase);
      celda.scope = "col";
      encabezado.append(celda);
    }
    const cuerpo = crear("tbody");
    for (const fila of resumen.clases) {
      const tr = crear("tr");
      tr.append(
        crear("td", fila.etiqueta),
        crear("td", `${formato(fila.limiteRealInferior, 1)}–${formato(fila.limiteRealSuperior, 1)}`),
        celdaNumero(formato(fila.puntoMedio, 1)),
        celdaNumero(String(fila.frecuencia)),
        celdaNumero(E.formatearPorcentaje(fila.relativa * 100)),
        celdaNumero(String(fila.acumuladaMenos)),
        celdaNumero(E.formatearPorcentaje(fila.relativaMenos * 100)),
        celdaNumero(String(fila.acumuladaMas)),
        celdaNumero(E.formatearPorcentaje(fila.relativaMas * 100)),
      );
      cuerpo.append(tr);
    }
    const pie = crear("tfoot");
    const total = crear("tr");
    const etiquetaTotal = crear("th", "TOTAL");
    etiquetaTotal.colSpan = 3;
    total.append(etiquetaTotal, celdaNumero(String(resumen.personas)), celdaNumero("100,0 %"), crear("td"), crear("td"), crear("td"), crear("td"));
    pie.append(total);
    for (const [texto, valor] of [
      ["Sin respuesta (excluidas)", resumen.omitidas],
      ["Valores no numéricos (excluidos)", resumen.invalidas],
    ]) {
      if (!valor) continue;
      const tr = crear("tr");
      const etiqueta = crear("th", texto);
      etiqueta.colSpan = 3;
      tr.append(etiqueta, celdaNumero(String(valor)), crear("td"), crear("td"), crear("td"), crear("td"), crear("td"));
      pie.append(tr);
    }
    const cabeza = crear("thead");
    cabeza.append(encabezado);
    tabla.append(cabeza, cuerpo, pie);
    return tabla;
  }

  function tarjetaMedida(titulo, valor, detalle) {
    // La moda se destaca en naranja, igual que la barra más frecuente.
    const contenedor = crear("div", undefined, titulo.startsWith("Moda") ? "medida medida--moda" : "medida");
    const dato = crear("dd", valor);
    if (detalle) dato.append(crear("span", detalle, "medida__detalle"));
    contenedor.append(crear("dt", titulo), dato);
    return contenedor;
  }

  /** Moda según el curso: puede no existir o haber dos (bimodal). */
  function textoModa(descriptivas, formato = String) {
    if (descriptivas.sinModa) {
      return { valor: "No existe", detalle: descriptivas.motivoSinModa ? `(${descriptivas.motivoSinModa})` : null };
    }
    const valores = descriptivas.modas.map(formato);
    const detalle = valores.length === 2 ? "dos modas (bimodal)" : valores.length > 2 ? `${valores.length} modas` : null;
    return { valor: valores.join(" y "), detalle };
  }

  /** Tarjetas de medidas de posición (media, mediana, moda) y de variabilidad (rango, desviación). */
  function mostrarMedidas(resumen, tipo) {
    const d = resumen.descriptivas;
    const n = E.formatearNumero;
    const tarjetas = [];
    if (d && d.media !== undefined) {
      const moda = textoModa(d, n);
      tarjetas.push(
        tarjetaMedida("Media (x̄)", n(d.media), `Σx / n, con n = ${n(d.n)}`),
        tarjetaMedida("Mediana (Me)", n(d.mediana), `posición (n + 1) / 2 = ${n(d.posicionMediana)}`),
        tarjetaMedida("Moda (Mo)", moda.valor, moda.detalle),
        tarjetaMedida("Rango", n(d.rango), `${n(d.maximo)} − ${n(d.minimo)}`),
        tarjetaMedida("Desviación estándar (s)", d.desviacion === null ? "—" : n(d.desviacion), "muestral: divide entre n − 1"),
      );
    } else if (d) {
      if (d.medianaNiveles) {
        tarjetas.push(
          tarjetaMedida("Mediana (Me)", d.medianaNiveles.join(" – "), d.medianaNiveles.length === 2 ? "entre dos niveles" : null),
        );
      }
      const moda = textoModa(d);
      const titulo =
        tipo === TIPOS.MULTIRESPUESTA
          ? "Moda (opción más elegida)"
          : tipo === TIPOS.CRONOLOGICA
            ? "Moda (día con más respuestas)"
            : "Moda (Mo)";
      tarjetas.push(tarjetaMedida(titulo, moda.valor, moda.detalle));
    }
    tarjetas.push(tarjetaMedida("Respuestas válidas", n(resumen.personas), `de ${n(resumen.total)} participantes`));
    el.medidas.replaceChildren(...tarjetas);
    el.bloqueMedidas.hidden = false;
  }

  /** Dibuja en pantalla: con Chart.js o, para el pictograma, con su propia función. */
  function dibujarEnPantalla(contexto, altura, escala) {
    el.contenedorLienzo.style.height = `${altura}px`;
    if (grafico) grafico.destroy();
    grafico = null;
    // Se quitan los tamaños que haya dejado el gráfico anterior.
    for (const atributo of ["width", "height", "style"]) el.lienzo.removeAttribute(atributo);
    if (G.grafico.tieneDibujoPropio(contexto.tipoGrafico)) {
      G.grafico.dibujarGrafico(el.lienzo, { ...contexto, alto: altura });
    } else {
      const configuracion = contexto.comparacion
        ? G.grafico.configurarComparacion(contexto)
        : G.grafico.configurarGrafico(contexto);
      // En pantalla no va el subtítulo («n = … respuestas válidas…»): ese dato ya está en la tarjeta
      // «Respuestas válidas». El PNG descargado sí lo lleva, como pide el informe.
      const { plugins } = configuracion.options;
      if (plugins?.subtitle) {
        plugins.subtitle = { ...plugins.subtitle, display: false };
        // El título toma el espacio que dejaba el subtítulo antes del gráfico.
        if (plugins.title) plugins.title.padding = { ...plugins.title.padding, bottom: 14 };
      }
      grafico = new Chart(el.lienzo, G.grafico.escalarParaPantalla(configuracion, escala));
    }
  }

  function render() {
    if (!estado.datos) return;
    if (estado.pregunta === null) {
      renderCuadricula();
      return;
    }
    const { filas } = estado.datos;
    const { columna, descripcion } = estado.preguntas.find((p) => p.columna === estado.pregunta);
    const { tipo } = descripcion;
    actualizarControles(tipo, descripcion, columna);

    const anchoDisponible = el.contenedorLienzo.clientWidth || window.innerWidth;
    const escala = escalaTexto(anchoDisponible);
    // Con el texto agrandado, el gráfico se arma como si el lienzo fuera más angosto,
    // para que los títulos se partan en líneas que sigan cabiendo.
    const base = {
      pregunta: columna,
      tipo,
      modo: estado.modo,
      grupo: estado.grupo || null,
      anchoDisponible: Math.round(anchoDisponible / escala),
    };
    let contexto;
    let frases;
    let tabla;
    let altura;
    let tipoGrafico;

    if (estado.comparar) {
      const comparacion = E.compararGrupos(filas, columna, estado.columnaGrupo, descripcion);
      tipoGrafico = elegirGrafico(tipo, comparacion.categorias, anchoDisponible);
      contexto = { ...base, grupo: null, comparacion, tipoGrafico };
      frases = G.lectura.explicarComparacion(
        tipo,
        comparacion,
        G.grafico.comoLeerGrafico(tipoGrafico, { tipo, comparar: true }),
      );
      tabla = tablaComparacion(columna, comparacion);
      altura = G.grafico.alturaSugerida(tipoGrafico, comparacion.categorias.length, comparacion.grupos.length, anchoDisponible);
      el.bloqueMedidas.hidden = true;
    } else {
      // Las categorías siguen el orden general para que filtrar no reordene las barras.
      const general = E.resumir(filas.map((f) => f[columna]), descripcion);
      const resumen = estado.grupo
        ? E.resumir(
            E.filtrarPorGrupo(filas, estado.columnaGrupo, estado.grupo).map((f) => f[columna]),
            descripcion,
            general.frecuencias.map((f) => f.categoria),
          )
        : general;
      const categorias = resumen.frecuencias.map((f) => f.categoria);
      tipoGrafico = elegirGrafico(tipo, categorias, anchoDisponible);
      contexto = { ...base, resumen, tipoGrafico };
      frases = G.lectura.explicarResumen(
        tipo,
        resumen,
        estado.grupo || null,
        G.grafico.comoLeerGrafico(tipoGrafico, { tipo, comparar: false, resumen }),
      );
      tabla = tipo === TIPOS.NUMERICA ? tablaClases(columna, resumen) : tablaSimple(columna, resumen, tipo);
      altura = G.grafico.alturaSugerida(tipoGrafico, categorias.length, 1, anchoDisponible);
      mostrarMedidas(resumen, tipo);
    }

    const nota = `Nota: ${G.grafico.notaDelGrafico(tipoGrafico, { tipo, comparar: estado.comparar })}`;
    dibujarEnPantalla(contexto, alturaEnPantalla(altura), escala);
    // En una cuadrícula, el archivo lleva el nombre de la afirmación: el enunciado es igual en todas.
    const afirmacion = entradaActual().afirmaciones?.find((a) => a.columna === columna)?.afirmacion;
    const archivo = G.descarga.nombreArchivo(afirmacion ?? columna, { grupo: estado.grupo || null, comparar: estado.comparar });
    estado.ultimo = { contexto, nota, archivo };
    el.resumenTabla.textContent =
      tipo === TIPOS.NUMERICA && !estado.comparar ? "Ver distribución de frecuencias por clases" : "Ver tabla de frecuencias";
    const nombreGrafico = G.grafico.NOMBRES_GRAFICO[tipoGrafico];
    el.lienzo.setAttribute(
      "aria-label",
      `Gráfico (${nombreGrafico.toLowerCase()}): ${columna}. ${frases[0]} La tabla de frecuencias está debajo.`,
    );
    el.tabla.replaceChildren(tabla);
  }

  /** Tabla de una cuadrícula: una fila por afirmación y una columna por respuesta. */
  function tablaCuadricula(enunciado, cuadricula) {
    const tabla = crear("table");
    tabla.append(crear("caption", `Porcentaje dentro de cada afirmación para «${enunciado}»`));
    const excluidas = (r) => r.omitidas + r.noAplica + r.invalidas;
    const conExcluidas = cuadricula.afirmaciones.some((a) => excluidas(a.resumen) > 0);
    const encabezado = crear("tr");
    encabezado.append(crear("th", "Afirmación"));
    for (const categoria of cuadricula.categorias) encabezado.append(crear("th", categoria, "numero"));
    encabezado.append(crear("th", "Respuestas válidas", "numero"));
    if (conExcluidas) encabezado.append(crear("th", "Sin respuesta o «No aplica» (excluidas)", "numero"));
    const cuerpo = crear("tbody");
    for (const { afirmacion, resumen } of cuadricula.afirmaciones) {
      const fila = crear("tr");
      fila.append(crear("td", afirmacion));
      for (const f of resumen.frecuencias) fila.append(celdaNumero(`${E.formatearPorcentaje(f.porcentaje)} (${f.cantidad})`));
      fila.append(celdaNumero(String(resumen.personas)));
      if (conExcluidas) fila.append(celdaNumero(String(excluidas(resumen))));
      cuerpo.append(fila);
    }
    const cabeza = crear("thead");
    cabeza.append(encabezado);
    tabla.append(cabeza, cuerpo);
    return tabla;
  }

  /**
   * Todas las afirmaciones de una cuadrícula en un solo gráfico de barras agrupadas: cada
   * afirmación es una categoría y cada respuesta, una serie, en porcentaje dentro de cada afirmación.
   */
  function renderCuadricula() {
    const { filas } = estado.datos;
    const { enunciado, afirmaciones } = entradaActual();

    const etiqueta = crear("span", "Cuadrícula", "etiqueta");
    etiqueta.title = `En el formulario es una sola pregunta con ${afirmaciones.length} afirmaciones que se responden con la misma escala.`;
    const primera = afirmaciones[0];
    el.tipoPregunta.replaceChildren(
      crear("span", "Tipo de pregunta: ", "oculto-visual"),
      etiqueta,
      crear("span", serieEstadistica(primera.descripcion.tipo, primera.descripcion, primera.columna), "etiqueta etiqueta--serie"),
    );
    // Comparar recintos con todas las afirmaciones a la vez daría demasiadas barras: se hace por afirmación.
    estado.comparar = false;
    el.comparar.checked = false;
    el.comparar.disabled = true;
    el.campoComparar.title = "Para comparar recintos, elige una afirmación.";
    el.recinto.disabled = false;
    for (const radio of el.modos) {
      radio.disabled = true;
      radio.checked = radio.value === MODOS.PORCENTAJE;
    }

    // Las respuestas siguen el orden general para que filtrar no las reordene.
    const general = E.resumirCuadricula(filas, afirmaciones);
    const cuadricula = estado.grupo
      ? E.resumirCuadricula(E.filtrarPorGrupo(filas, estado.columnaGrupo, estado.grupo), afirmaciones, general.categorias)
      : general;
    const personas = cuadricula.afirmaciones.map((a) => a.resumen.personas);
    const [menor, mayor] = [Math.min(...personas), Math.max(...personas)];
    const n = menor === mayor ? E.formatearNumero(menor) : `${E.formatearNumero(menor)} a ${E.formatearNumero(mayor)}`;
    const alcance = estado.grupo ? `Recinto: ${estado.grupo}` : "Todos los recintos";
    const comparacion = {
      ...E.cuadriculaComoComparacion(cuadricula),
      subtitulo: `Porcentaje dentro de cada afirmación · n = ${n} respuestas válidas · ${alcance}`,
    };

    const anchoDisponible = el.contenedorLienzo.clientWidth || window.innerWidth;
    const escala = escalaTexto(anchoDisponible);
    // Las afirmaciones no tienen un orden entre sí: se evalúan como categorías sin orden.
    const tipoGrafico = elegirGrafico(TIPOS.CATEGORICA, comparacion.categorias, anchoDisponible, true);
    const contexto = {
      pregunta: enunciado,
      tipo: TIPOS.CATEGORICA,
      modo: MODOS.PORCENTAJE,
      grupo: estado.grupo || null,
      anchoDisponible: Math.round(anchoDisponible / escala),
      comparacion,
      tipoGrafico,
    };
    const altura = G.grafico.alturaSugerida(tipoGrafico, comparacion.categorias.length, comparacion.grupos.length, anchoDisponible);

    // Sin medidas de posición (cada afirmación tiene las suyas): solo cuántas respuestas hubo.
    const total = cuadricula.afirmaciones[0].resumen.total;
    el.medidas.replaceChildren(
      tarjetaMedida("Respuestas válidas", n, `${menor === mayor ? "en cada afirmación" : "según la afirmación"}, de ${E.formatearNumero(total)} participantes`),
    );
    el.bloqueMedidas.hidden = false;

    dibujarEnPantalla(contexto, alturaEnPantalla(altura), escala);
    estado.ultimo = {
      contexto,
      nota: `Nota: ${G.grafico.notaCuadricula(tipoGrafico)}`,
      archivo: G.descarga.nombreArchivo(enunciado, { grupo: estado.grupo || null }),
    };
    el.resumenTabla.textContent = "Ver tabla de frecuencias";
    const nombreGrafico = G.grafico.NOMBRES_GRAFICO[tipoGrafico];
    el.lienzo.setAttribute(
      "aria-label",
      `Gráfico (${nombreGrafico.toLowerCase()}): ${enunciado}. Muestra ${afirmaciones.length} afirmaciones; el porcentaje se calcula dentro de cada una. La tabla de frecuencias está debajo.`,
    );
    el.tabla.replaceChildren(tablaCuadricula(enunciado, cuadricula));
  }

  /**
   * Vuelve a dibujar el gráfico actual fuera de la vista, con el tema claro y a ancho fijo,
   * y lo descarga con su pie de figura: la imagen queda igual en cualquier pantalla.
   */
  async function descargar() {
    if (!estado.ultimo) return;
    const { contexto, nota, archivo } = estado.ultimo;
    const pie = { fuente: el.pieFuente.textContent, nota };
    const comparar = Boolean(contexto.comparacion);
    const claro = { ...contexto, tema: G.tema.TEMAS.claro, anchoDisponible: ANCHO_EXPORTACION };
    const categorias = comparar ? contexto.comparacion.categorias.length : contexto.resumen.frecuencias.length;
    const grupos = comparar ? contexto.comparacion.grupos.length : 1;
    const alto = G.grafico.alturaSugerida(contexto.tipoGrafico, categorias, grupos, ANCHO_EXPORTACION);
    const lienzo = document.createElement("canvas");
    // Chart.js necesita que el lienzo esté en el documento, así que se coloca fuera de la vista.
    lienzo.style.cssText = `position:fixed;left:-10000px;top:0;width:${ANCHO_EXPORTACION}px;height:${alto}px`;
    lienzo.setAttribute("aria-hidden", "true");
    document.body.append(lienzo);
    let temporal = null;
    try {
      if (G.grafico.tieneDibujoPropio(contexto.tipoGrafico)) {
        G.grafico.dibujarGrafico(lienzo, { ...claro, alto, densidad: DENSIDAD_EXPORTACION });
      } else {
        lienzo.width = ANCHO_EXPORTACION;
        lienzo.height = alto;
        const configuracion = comparar ? G.grafico.configurarComparacion(claro) : G.grafico.configurarGrafico(claro);
        configuracion.options.responsive = false;
        configuracion.options.animation = false;
        configuracion.options.devicePixelRatio = DENSIDAD_EXPORTACION;
        temporal = new Chart(lienzo, configuracion);
      }
      await G.descarga.descargarLienzo(lienzo, archivo, pie);
      confirmarDescarga();
    } catch (error) {
      mostrarAvisos([error.message], true);
    } finally {
      temporal?.destroy();
      lienzo.remove();
    }
  }

  // El botón muestra una palomita un momento para confirmar que la imagen se descargó.
  let esperaDescarga;
  function confirmarDescarga() {
    clearTimeout(esperaDescarga);
    el.descargar.classList.remove("boton--hecho");
    void el.descargar.offsetWidth; // reinicia la animación si se descarga dos veces seguidas
    el.descargar.classList.add("boton--hecho");
    esperaDescarga = setTimeout(() => el.descargar.classList.remove("boton--hecho"), 1800);
  }

  // Onda que sale del punto donde se pulsa un botón (no se crea si se pide reducir el movimiento).
  const movimientoReducido = window.matchMedia("(prefers-reduced-motion: reduce)");
  document.addEventListener("pointerdown", (e) => {
    const boton = e.target.closest(".boton, .carga__estudio, .carga__elegir");
    if (!boton || boton.disabled || movimientoReducido.matches) return;
    const caja = boton.getBoundingClientRect();
    const onda = crear("span", undefined, "boton__onda");
    onda.setAttribute("aria-hidden", "true");
    onda.style.left = `${e.clientX - caja.left}px`;
    onda.style.top = `${e.clientY - caja.top}px`;
    boton.append(onda);
    // Se quita con un temporizador: si la pestaña está en segundo plano, animationend puede no llegar.
    setTimeout(() => onda.remove(), 700);
  });

  // Eventos

  el.archivo.addEventListener("change", () => leerArchivo(el.archivo.files[0]));
  el.cargarEjemplo.addEventListener("click", cargarEjemplo);
  el.pregunta.addEventListener("change", () => {
    elegirEntrada(Number(el.pregunta.value));
    prepararAfirmaciones();
    render();
  });
  el.afirmacion.addEventListener("change", () => {
    estado.afirmacion = el.afirmacion.value;
    estado.pregunta = estado.afirmacion || null;
    render();
  });
  el.tipoGrafico.addEventListener("change", () => {
    estado.tipoGrafico = el.tipoGrafico.value || null;
    render();
  });
  el.recinto.addEventListener("change", () => {
    estado.grupo = el.recinto.value;
    render();
  });
  el.comparar.addEventListener("change", () => {
    estado.comparar = el.comparar.checked;
    render();
  });
  for (const radio of el.modos) {
    radio.addEventListener("change", () => {
      if (radio.checked) {
        estado.modo = radio.value;
        render();
      }
    });
  }
  el.fuente.addEventListener("input", actualizarFuente);
  el.descargar.addEventListener("click", descargar);

  for (const evento of ["dragenter", "dragover"]) {
    el.zonaCarga.addEventListener(evento, (e) => {
      e.preventDefault();
      el.zonaCarga.classList.add("carga--arrastrando");
    });
  }
  for (const evento of ["dragleave", "drop"]) {
    el.zonaCarga.addEventListener(evento, () => el.zonaCarga.classList.remove("carga--arrastrando"));
  }
  el.zonaCarga.addEventListener("drop", (e) => {
    e.preventDefault();
    leerArchivo(e.dataTransfer.files[0]);
  });
  // Evita que soltar un archivo fuera de la zona abra el CSV en lugar de la herramienta.
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());

  // La orientación de las barras depende del ancho y, en computadora, el alto del gráfico
  // depende de la ventana: se redibuja al cambiar cualquiera de los dos. En teléfono el alto
  // cambia al ocultarse la barra del navegador, así que ahí solo cuenta el ancho.
  let espera;
  window.addEventListener("resize", () => {
    clearTimeout(espera);
    espera = setTimeout(() => {
      const cambioAncho = window.innerWidth !== anchoAnterior;
      const cambioAlto = window.innerWidth >= ANCHO_COMPUTADORA && window.innerHeight !== altoAnterior;
      if (cambioAncho || cambioAlto) {
        anchoAnterior = window.innerWidth;
        altoAnterior = window.innerHeight;
        render();
      }
    }, 200);
  });
})();
