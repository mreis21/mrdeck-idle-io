// O Web Worker do simulador: carrega o motor de luta uma vez e responde às contas que a página pede
/* global importScripts, SimTime */
'use strict';
importScripts(`motor.js${self.location.search}`, `campo.js${self.location.search}`, `nucleo.js${self.location.search}`);
const OPS = SimTime.ops();
self.onmessage = ({ data }) => { try { self.postMessage({ id: data.id, r: OPS[data.op](data.d) }); } catch (e) { self.postMessage({ id: data.id, erro: String(e?.message ?? e) }); } };
self.postMessage({ pronto: true });
