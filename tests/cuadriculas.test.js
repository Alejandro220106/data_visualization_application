import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import "../js/csv.js";
import "../js/tipos.js";
import "../js/distribucion.js";
import "../js/estadisticas.js";
import "../js/tema.js";
import "../js/grafico.js";

const G = globalThis.Graficadora;
const { agruparCuadriculas, resumirCuadricula, cuadriculaComoComparacion, describirPregunta } = G.estadisticas;

const ACUERDO = "Indica cuánto estás de acuerdo con cada afirmación.";

/** Afirmaciones de una cuadrícula con su descripción calculada con todos los datos. */
function preparar(filas, columnas) {
  return columnas.map((columna) => ({
    columna,
    afirmacion: /\[(.+)\]/.exec(columna)[1],
    descripcion: describirPregunta(filas.map((fila) => fila[columna])),
  }));
}

test("junta las filas de una cuadrícula en una sola entrada, en el orden del formulario", () => {
  const entradas = agruparCuadriculas([
    "Recinto",
    `${ACUERDO} [Necesito empezar con ellas]`,
    `${ACUERDO} [Me cuesta continuar]`,
    "¿Con qué frecuencia? [Verifico]",
    "Comentario",
  ]);
  assert.deepEqual(entradas.map((e) => e.enunciado), ["Recinto", ACUERDO, "¿Con qué frecuencia? [Verifico]", "Comentario"]);
  assert.deepEqual(entradas[1].afirmaciones.map((a) => a.afirmacion), ["Necesito empezar con ellas", "Me cuesta continuar"]);
  // Una sola columna con corchetes no forma una cuadrícula.
  assert.equal(entradas[2].columna, "¿Con qué frecuencia? [Verifico]");
  assert.equal(entradas[2].afirmaciones, undefined);
});

test("cuenta el nivel más alto aunque una afirmación no tenga respuestas en él", () => {
  // La primera afirmación nunca recibe «5 …», así que su escala trae el nivel sin número.
  const a = `${ACUERDO} [A]`;
  const b = `${ACUERDO} [B]`;
  const filas = [
    { [a]: "1 Totalmente en desacuerdo", [b]: "5 Totalmente de acuerdo" },
    { [a]: "4 De acuerdo", [b]: "5 Totalmente de acuerdo" },
    { [a]: "2 En desacuerdo", [b]: "3 Ni de acuerdo ni en desacuerdo" },
    { [a]: null, [b]: "No aplica" },
  ];
  const cuadricula = resumirCuadricula(filas, preparar(filas, [a, b]));
  assert.equal(cuadricula.categorias.at(-1), "5 Totalmente de acuerdo");
  const [primera, segunda] = cuadricula.afirmaciones;
  assert.deepEqual(primera.resumen.frecuencias.map((f) => f.cantidad), [1, 1, 0, 1, 0]);
  assert.deepEqual(segunda.resumen.frecuencias.map((f) => f.cantidad), [0, 0, 1, 0, 2]);
  // Porcentajes dentro de cada afirmación, sin omisiones ni «No aplica».
  assert.equal(segunda.resumen.personas, 3);
  assert.equal(segunda.resumen.noAplica, 1);
  assert.equal(segunda.resumen.frecuencias[4].porcentaje, (2 / 3) * 100);
});

test("al filtrar conserva las categorías generales", () => {
  const a = "P [A]";
  const b = "P [B]";
  const filas = [
    { [a]: "Sí", [b]: "No", R: "X" },
    { [a]: "Sí", [b]: "Tal vez", R: "Y" },
    { [a]: "No", [b]: "No", R: "Y" },
  ];
  const afirmaciones = preparar(filas, [a, b]);
  const general = resumirCuadricula(filas, afirmaciones);
  assert.deepEqual(general.categorias, ["No", "Sí", "Tal vez"]);
  const soloX = resumirCuadricula(filas.filter((f) => f.R === "X"), afirmaciones, general.categorias);
  assert.deepEqual(soloX.categorias, general.categorias);
  assert.deepEqual(soloX.afirmaciones[1].resumen.frecuencias.map((f) => f.cantidad), [1, 0, 0]);
});

test("como comparación, cada afirmación es una categoría y cada nivel una serie", () => {
  const a = `${ACUERDO} [A]`;
  const b = `${ACUERDO} [B]`;
  const filas = [
    { [a]: "1 Totalmente en desacuerdo", [b]: "5 Totalmente de acuerdo" },
    { [a]: "4 De acuerdo", [b]: "2 En desacuerdo" },
  ];
  const comparacion = cuadriculaComoComparacion(resumirCuadricula(filas, preparar(filas, [a, b])));
  assert.deepEqual(comparacion.categorias, ["A", "B"]);
  assert.equal(comparacion.grupos.length, 5);
  assert.deepEqual(comparacion.grupos[0].resumen.frecuencias.map((f) => f.porcentaje), [50, 0]);

  const configuracion = G.grafico.configurarComparacion({
    pregunta: ACUERDO,
    tipo: G.tipos.TIPOS.CATEGORICA,
    comparacion: { ...comparacion, subtitulo: "Porcentaje dentro de cada afirmación · n = 2" },
  });
  // La leyenda muestra los niveles (sin «n =», que es de los recintos) y el subtítulo propio.
  assert.equal(configuracion.data.datasets[0].label, "1 Totalmente en desacuerdo");
  assert.deepEqual(configuracion.options.plugins.subtitle.text.join(" "), "Porcentaje dentro de cada afirmación · n = 2");
});

test("en la encuesta real, las dos cuadrículas quedan como dos preguntas de tres afirmaciones", () => {
  const ruta = new URL("../datos/Uso académico de IA en EcoCampus y Lourdes — ITI-624.csv", import.meta.url);
  const { columnas } = G.csv.leerCSV(readFileSync(ruta, "utf8"));
  const cuadriculas = agruparCuadriculas(columnas).filter((e) => e.afirmaciones);
  assert.equal(cuadriculas.length, 2);
  assert.deepEqual(cuadriculas.map((c) => c.afirmaciones.length), [3, 3]);
});
