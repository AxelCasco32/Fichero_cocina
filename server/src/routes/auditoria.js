// Consulta del registro de auditoría (quién hizo cada cosa). Solo administradores.
const express = require('express');
const Auditoria = require('../models/Auditoria');
const { rangoDia } = require('../utils/fecha');
const a = require('../utils/async');
const { escapeRegex } = require('../utils/async');

const router = express.Router();

// ?desde=YYYY-MM-DD&hasta=YYYY-MM-DD&operador=&accion=&entidad=&entidadId=&q=&page=&limit=
function filtroDesdeQuery(q) {
  const filtro = {};
  if (q.desde || q.hasta) {
    const d = q.desde ? rangoDia(String(q.desde)) : null;
    const h = q.hasta ? rangoDia(String(q.hasta)) : null;
    if ((q.desde && !d) || (q.hasta && !h)) return null;
    filtro.fecha = {};
    if (d) filtro.fecha.$gte = d.desde;
    if (h) filtro.fecha.$lt = h.hasta;
  }
  for (const k of ['accion', 'entidad', 'entidadId']) if (q[k]) filtro[k] = String(q[k]);
  if (q.operador) filtro.operadorUsuario = String(q.operador);
  if (q.q) {
    // Busca en el identificador (PIN, n.º de serie, fecha de precios…) y en el operador
    const rx = new RegExp(escapeRegex(String(q.q).trim()), 'i');
    filtro.$or = [{ entidadId: rx }, { operadorUsuario: rx }];
  }
  return filtro;
}

router.get(
  '/',
  a(async (req, res) => {
    const filtro = filtroDesdeQuery(req.query);
    if (!filtro) return res.status(400).json({ error: 'Fechas inválidas (YYYY-MM-DD)' });
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(1000, Math.max(1, Number(req.query.limit) || 100));
    const [items, total] = await Promise.all([
      Auditoria.find(filtro).sort({ fecha: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Auditoria.countDocuments(filtro),
    ]);
    res.json({ items, total, page, limit });
  })
);

// Valores para los filtros (acciones, tipos y operadores que aparecen en el registro)
router.get(
  '/opciones',
  a(async (_req, res) => {
    const [acciones, entidades, operadores] = await Promise.all([
      Auditoria.distinct('accion'),
      Auditoria.distinct('entidad'),
      Auditoria.distinct('operadorUsuario'),
    ]);
    res.json({ acciones: acciones.sort(), entidades: entidades.sort(), operadores: operadores.filter(Boolean).sort() });
  })
);

module.exports = router;
