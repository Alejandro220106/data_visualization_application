import assert from "node:assert/strict";
import { test } from "node:test";

import "../js/tipos.js";
import "../js/descarga.js";

const { nombreArchivo } = globalThis.Graficadora.descarga;

test("quita tildes, signos y espacios del nombre", () => {
  assert.equal(nombreArchivo("¿En qué recinto cursas?"), "en-que-recinto-cursas.png");
});

test("incluye el recinto o la comparación", () => {
  assert.equal(nombreArchivo("Uso reciente", { grupo: "Lourdes" }), "uso-reciente-lourdes.png");
  assert.equal(nombreArchivo("Uso reciente", { comparar: true }), "uso-reciente-comparacion-recintos.png");
});

test("limita la longitud y nunca queda vacío", () => {
  assert.ok(nombreArchivo("palabra ".repeat(30)).length <= 64);
  assert.equal(nombreArchivo("¿?"), "grafico.png");
});

test("parte el pie de figura según el ancho medido", () => {
  const { partirPorAncho } = globalThis.Graficadora.descarga;
  const contextoFalso = { measureText: (texto) => ({ width: texto.length * 7 }) };
  const nota = "Nota: Se usó un gráfico circular para mostrar la proporción de cada respuesta respecto al total.";
  const lineas = partirPorAncho(contextoFalso, nota, 210);
  assert.ok(lineas.length > 1);
  assert.ok(lineas.every((linea) => linea.length * 7 <= 210));
  assert.equal(lineas.join(" "), nota);
});

test("ajusta una URL larga de la fuente sin perder caracteres", () => {
  const { partirPorAncho } = globalThis.Graficadora.descarga;
  const contexto = { measureText: (texto) => ({ width: texto.length * 7 }) };
  const url = `https://ejemplo.test/${"estadisticas".repeat(10)}`;
  const lineas = partirPorAncho(contexto, `Fuente: ${url}`, 210);
  assert.ok(lineas.every((linea) => contexto.measureText(linea).width <= 210));
  assert.equal(lineas[0], "Fuente:");
  assert.equal(lineas.slice(1).join(""), url);
});
