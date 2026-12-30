// Consumo mensual por sector y por persona, con costos según la lista de precios vigente.
// Un "retiro" es una fichada autorizada y no anulada.
const express = require('express');
const Fichada = require('../models/Fichada');
const Comensal = require('../models/Comensal');
const PrecioServicio = require('../models/PrecioServicio');
const Auditoria = require('../models/Auditoria');
const SERVICIOS = require('../catalogos/servicios');
const { requireRol } = require('../middleware/auth');
const { NO_ANULADA } = require('../services/fichadas');
const a = require('../utils/async');

const router = express.Router();
const SIN_SECTOR = 'Sin sector';
const redondear = (n) => Math.round(n * 100) / 100;

const listaPlana = (p) => ({
  _id: p._id,
  desde: p.desde,
  precios: Object.fromEntries(p.precios instanceof Map ? p.precios : Object.entries(p.precios || {})),
  operadorUsuario: p.operadorUsuario,
  createdAt: p.createdAt,
});

// --- Precios ---

router.get(
  '/precios',
  a(async (_req, res) => {
    const listas = await PrecioServicio.find().sort({ desde: -1 }).lean();
    res.json({ servicios: SERVICIOS, listas: listas.map(listaPlana) });
  })
);

// Cargar (o corregir) la lista de precios vigente desde una fecha
router.post(
  '/precios',
  requireRol('admin'),
  a(async (req, res) => {
    const desde = String(req.body?.desde || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) return res.status(400).json({ error: 'Indicá desde qué fecha rigen (YYYY-MM-DD)' });
    const precios = {};
    for (const s of SERVICIOS) {
      const v = req.body?.precios?.[s.codigo];
      if (v === undefined || v === null || v === '') continue;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: `Precio inválido para ${s.nombre}` });
      precios[s.codigo] = redondear(n);
    }
    if (!Object.keys(precios).length) return res.status(400).json({ error: 'Cargá al menos un precio' });

    const lista = await PrecioServicio.findOneAndUpdate(
      { desde },
      { $set: { precios, operadorUsuario: req.operador?.usuario } },
      { upsert: true, new: true, runValidators: true }
    ).lean();
    await Auditoria.registrar(req, 'cambiar_precios', 'precios', desde, precios);
    res.status(201).json(listaPlana(lista));
  })
);

router.delete(
  '/precios/:id',
  requireRol('admin'),
  a(async (req, res) => {
    const lista = await PrecioServicio.findByIdAndDelete(req.params.id).lean();
    if (!lista) return res.status(404).json({ error: 'No encontrada' });
    await Auditoria.registrar(req, 'borrar_precios', 'precios', lista.desde, listaPlana(lista).precios);
    res.json({ ok: true });
  })
);

// --- Reporte mensual: ?mes=YYYY-MM ---

router.get(
  '/',
  a(async (req, res) => {
    const mes = String(req.query.mes || '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({ error: 'Mes inválido (YYYY-MM)' });
    const desde = `${mes}-01`;
    const [anio, m] = mes.split('-').map(Number);
    const hasta = `${mes}-${String(new Date(Date.UTC(anio, m, 0)).getUTCDate()).padStart(2, '0')}`;

    const [retiros, listas] = await Promise.all([
      Fichada.find({ dia: { $gte: desde, $lte: hasta }, resultado: 'autorizado', ...NO_ANULADA }, 'pin nombre servicio dia').lean(),
      PrecioServicio.find({ desde: { $lte: hasta } }).sort({ desde: -1 }).lean(),
    ]);
    const pines = [...new Set(retiros.map((r) => r.pin))];
    const comensales = await Comensal.find({ pin: { $in: pines } }, 'pin nombre sector dni').lean();
    const porPin = new Map(comensales.map((c) => [c.pin, c]));

    // Precio de un servicio en un día: la última lista vigente a esa fecha
    const vigentes = listas.map(listaPlana); // ordenadas de la más nueva a la más vieja
    const listaDelDia = (dia) => vigentes.find((l) => l.desde <= dia) || null;
    const usadas = new Map();
    let sinPrecio = 0;

    const vacio = () => ({
      cantidades: Object.fromEntries(SERVICIOS.map((s) => [s.codigo, 0])),
      costos: Object.fromEntries(SERVICIOS.map((s) => [s.codigo, 0])),
      servicios: 0,
      costo: 0,
    });
    const sumar = (fila, codigo, precio) => {
      fila.cantidades[codigo] = (fila.cantidades[codigo] || 0) + 1;
      fila.costos[codigo] = redondear((fila.costos[codigo] || 0) + precio);
      fila.servicios++;
      fila.costo = redondear(fila.costo + precio);
    };

    const sectores = new Map();
    const personas = new Map();
    const totales = vacio();
    for (const r of retiros) {
      if (!r.servicio) continue;
      const lista = listaDelDia(r.dia);
      const precio = lista?.precios[r.servicio];
      if (precio == null) sinPrecio++;
      else usadas.set(lista.desde, lista);
      const monto = precio ?? 0;

      const c = porPin.get(r.pin);
      const sector = c?.sector?.trim() || SIN_SECTOR;
      if (!sectores.has(sector)) sectores.set(sector, { sector, personas: new Set(), ...vacio() });
      const fs = sectores.get(sector);
      fs.personas.add(r.pin);
      sumar(fs, r.servicio, monto);

      if (!personas.has(r.pin)) {
        personas.set(r.pin, { pin: r.pin, nombre: c?.nombre || r.nombre || `PIN ${r.pin}`, dni: c?.dni || '', sector, ...vacio() });
      }
      sumar(personas.get(r.pin), r.servicio, monto);
      sumar(totales, r.servicio, monto);
    }

    const porCosto = (x, y) => y.costo - x.costo || y.servicios - x.servicios;
    res.json({
      mes,
      desde,
      hasta,
      servicios: SERVICIOS,
      listasUsadas: [...usadas.values()].sort((x, y) => x.desde.localeCompare(y.desde)),
      retirosSinPrecio: sinPrecio,
      totales: { ...totales, personas: personas.size, sectores: sectores.size },
      porSector: [...sectores.values()].map((s) => ({ ...s, personas: s.personas.size })).sort(porCosto),
      porPersona: [...personas.values()].sort(porCosto),
    });
  })
);

module.exports = router;
