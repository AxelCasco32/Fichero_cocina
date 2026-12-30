const { Schema, model } = require('mongoose');

// Lista de precios por servicio, vigente desde una fecha.
// El precio de un retiro es el de la última lista con `desde` <= el día del retiro: así, si los precios
// cambian, los meses anteriores se siguen calculando con los de su momento.
const precioServicioSchema = new Schema(
  {
    desde: { type: String, required: true, unique: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // 'YYYY-MM-DD'
    precios: { type: Map, of: Number, default: {} }, // codigo de servicio -> monto
    operadorUsuario: String, // quién la cargó
  },
  { timestamps: true }
);

module.exports = model('PrecioServicio', precioServicioSchema);
