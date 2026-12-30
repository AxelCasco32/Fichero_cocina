// Auditoría: quién hizo cada cosa en el sistema (altas, bajas, anulaciones, cambios de sector,
// relojes, precios…), con filtros y exportación a Excel. Solo administradores.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { fechaHora, hoy } from '../util.js';
import Icono from '../components/Icono.jsx';
import './Monitor.css';
import './Reportes.css';
import './Admin.css';

// Texto legible y color de cada acción que registra el sistema
const ACCIONES = {
  alta: ['Alta', 'success'],
  modificacion: ['Modificación', 'muted'],
  baja: ['Baja', 'denied'],
  cambiar_sector: ['Cambio de sector', 'muted'],
  habilitar_pendientes: ['Habilitó pendientes', 'success'],
  enrolar_huella: ['Enrolamiento de huella', 'success'],
  enviar_a_reloj: ['Envío al reloj', 'muted'],
  borrar_de_reloj: ['Borrado del reloj', 'denied'],
  carga_manual: ['Fichada manual', 'warn'],
  anulacion: ['Anulación de fichada', 'denied'],
  restauracion: ['Restauración de fichada', 'success'],
  agregar_equipo: ['Reloj agregado', 'success'],
  editar_equipo: ['Reloj editado', 'muted'],
  quitar_equipo: ['Reloj quitado', 'denied'],
  sincronizar: ['Envío de todos al reloj', 'muted'],
  cancelar_comandos: ['Comandos cancelados', 'warn'],
  reiniciar: ['Reinicio del reloj', 'warn'],
  'vaciar-fichadas': ['Memoria del reloj vaciada', 'denied'],
  'poner-hora': ['Reloj puesto en hora', 'muted'],
  'consultar-usuarios': ['Lectura de usuarios del reloj', 'muted'],
  'recuperar-fichadas': ['Recuperación de fichadas', 'muted'],
  actualizar: ['Pedido de datos al reloj', 'muted'],
  info: ['Información del reloj', 'muted'],
  cambiar_precios: ['Cambio de precios', 'warn'],
  borrar_precios: ['Precios borrados', 'denied'],
};
const ENTIDADES = { comensal: 'Comensal', operador: 'Operador', dispositivo: 'Reloj', fichada: 'Fichada', precios: 'Precios' };

const textoAccion = (a) => ACCIONES[a]?.[0] || a.replace(/[_-]/g, ' ');
const tonoAccion = (a) => ACCIONES[a]?.[1] || 'muted';
const textoEntidad = (e) => ENTIDADES[e] || e;

const CLAVES = {
  pin: 'PIN', nombre: 'Nombre', sector: 'Sector', antes: 'Antes', ahora: 'Ahora', motivo: 'Motivo', sn: 'Reloj',
  dedo: 'Dedo', ip: 'IP', puerto: 'Puerto', modelo: 'Modelo', usuarios: 'Usuarios', cantidad: 'Cantidad',
  desde: 'Desde', hasta: 'Hasta', servicio: 'Servicio', fecha: 'Fecha', rol: 'Rol', activo: 'Activo',
  autorizado: 'Autorizado', habilitado: 'Habilitado', servicios: 'Servicios',
};
const valorCorto = (v) => {
  if (v === true) return 'sí';
  if (v === false) return 'no';
  if (Array.isArray(v)) return v.join(', ');
  if (v && typeof v === 'object') return JSON.stringify(v);
  return v === '' ? '(vacío)' : String(v);
};
// Resumen en una línea del detalle guardado ("Antes: Cocina · Ahora: Enfermería")
function resumen(detalle) {
  if (detalle == null) return '';
  if (typeof detalle !== 'object') return String(detalle);
  return Object.entries(detalle)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${CLAVES[k] || k}: ${valorCorto(v)}`)
    .join(' · ');
}

const haceDias = (n) => {
  const t = new Date(`${hoy()}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() - n);
  return t.toISOString().slice(0, 10);
};
const VACIO = { desde: haceDias(30), hasta: hoy(), operador: '', accion: '', entidad: '', q: '' };

export default function Auditoria() {
  const [filtros, setFiltros] = useState(VACIO);
  const [opciones, setOpciones] = useState({ acciones: [], entidades: [], operadores: [] });
  const [lista, setLista] = useState({ items: [], total: 0, limit: 100 });
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [exportando, setExportando] = useState(false);

  const parametros = (extra = {}) => {
    const p = new URLSearchParams(extra);
    for (const [k, v] of Object.entries(filtros)) if (v) p.set(k, v.trim());
    return p;
  };

  useEffect(() => {
    api('/auditoria/opciones').then(setOpciones).catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      api(`/auditoria?${parametros({ page, limit: 100 })}`)
        .then((r) => {
          setLista(r);
          setError('');
        })
        .catch((e) => setError(e.message));
    }, 250); // espera a que termine de escribir en la búsqueda
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtros, page]);

  const setFiltro = (k) => (e) => {
    setFiltros({ ...filtros, [k]: e.target.value });
    setPage(1);
  };

  async function exportar() {
    setExportando(true);
    try {
      const todas = [];
      for (let p = 1; ; p++) {
        const r = await api(`/auditoria?${parametros({ page: p, limit: 1000 })}`);
        todas.push(...r.items);
        if (todas.length >= r.total || !r.items.length) break;
      }
      const { default: writeXlsxFile } = await import('write-excel-file/browser');
      const titulo = (v) => ({ value: v, fontWeight: 'bold', backgroundColor: '#E3F2EE' });
      const txt = (v) => ({ value: v ? String(v) : null, type: String });
      const columnas = [
        { header: titulo('Fecha y hora'), cell: (x) => txt(fechaHora(x.fecha)), width: 18 },
        { header: titulo('Operador'), cell: (x) => txt(x.operadorUsuario), width: 16 },
        { header: titulo('Acción'), cell: (x) => txt(textoAccion(x.accion)), width: 28 },
        { header: titulo('Sobre'), cell: (x) => txt(textoEntidad(x.entidad)), width: 12 },
        { header: titulo('Identificador'), cell: (x) => txt(x.entidadId), width: 26 },
        { header: titulo('Detalle'), cell: (x) => txt(resumen(x.detalle)), width: 70 },
      ];
      await writeXlsxFile(todas, { columns: columnas, sheet: 'Auditoría', stickyRowsCount: 1 }).toFile(
        `auditoria-${filtros.desde || 'inicio'}-a-${filtros.hasta || hoy()}.xlsx`
      );
    } catch (e) {
      setError(`No se pudo exportar: ${e.message}`);
    }
    setExportando(false);
  }

  const paginas = Math.max(1, Math.ceil(lista.total / lista.limit));
  const hayFiltros = JSON.stringify(filtros) !== JSON.stringify(VACIO);

  return (
    <div className="bc-monitor bc-reportes bc-admin">
      <header className="topbar report-topbar">
        <div>
          <div className="eyebrow">ADMINISTRACIÓN</div>
          <h1>Auditoría</h1>
        </div>
        <div className="top-actions">
          <button className="primary-button" onClick={exportar} disabled={exportando || !lista.total}>
            <Icono nombre="descargar" tamano={18} /> {exportando ? 'Exportando…' : 'Exportar a Excel'}
          </button>
        </div>
      </header>

      {error && <div className="error-monitor">{error}</div>}

      <section className="activity-panel report-detail">
        <div className="panel-header">
          <div>
            <h2>Registro de cambios</h2>
            <p>Quién hizo cada alta, baja, anulación, cambio de sector, acción sobre los relojes y cambio de precios</p>
          </div>
          <div className="report-filters">
            <label className="compact-select">
              <span>Desde</span>
              <input type="date" value={filtros.desde} max={hoy()} onChange={setFiltro('desde')} />
            </label>
            <label className="compact-select">
              <span>Hasta</span>
              <input type="date" value={filtros.hasta} max={hoy()} onChange={setFiltro('hasta')} />
            </label>
            <label className="compact-select">
              <span>Operador</span>
              <select value={filtros.operador} onChange={setFiltro('operador')}>
                <option value="">Todos</option>
                {opciones.operadores.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </label>
            <label className="compact-select">
              <span>Acción</span>
              <select value={filtros.accion} onChange={setFiltro('accion')}>
                <option value="">Todas</option>
                {opciones.acciones
                  .map((x) => [x, textoAccion(x)])
                  .sort((x, y) => x[1].localeCompare(y[1], 'es'))
                  .map(([x, t]) => (
                    <option key={x} value={x}>
                      {t}
                    </option>
                  ))}
              </select>
            </label>
            <label className="compact-select">
              <span>Sobre</span>
              <select value={filtros.entidad} onChange={setFiltro('entidad')}>
                <option value="">Todo</option>
                {opciones.entidades.map((x) => (
                  <option key={x} value={x}>
                    {textoEntidad(x)}
                  </option>
                ))}
              </select>
            </label>
            <label className="compact-select">
              <span>Buscar</span>
              <input value={filtros.q} onChange={setFiltro('q')} placeholder="PIN, reloj…" />
            </label>
            {hayFiltros && (
              <button
                className="row-action limpiar"
                onClick={() => {
                  setFiltros(VACIO);
                  setPage(1);
                }}
              >
                Limpiar filtros
              </button>
            )}
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha y hora</th>
                <th>Operador</th>
                <th>Acción</th>
                <th>Sobre</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {lista.items.map((x, i) => (
                <tr key={x._id} style={{ '--row-delay': `${Math.min(i, 12) * 25}ms` }}>
                  <td data-label="Fecha y hora">
                    <span className="time-cell">{fechaHora(x.fecha)}</span>
                  </td>
                  <td data-label="Operador">
                    <div className="person-cell">
                      <div className="mini-avatar">{(x.operadorUsuario || '?').slice(0, 2).toUpperCase()}</div>
                      <strong>{x.operadorUsuario || 'sistema'}</strong>
                    </div>
                  </td>
                  <td data-label="Acción">
                    <span className={`result-pill ${tonoAccion(x.accion)}`}>
                      <i />
                      {textoAccion(x.accion)}
                    </span>
                  </td>
                  <td data-label="Sobre">
                    <span className="service-pill">{textoEntidad(x.entidad)}</span>
                    {x.entidadId && <small className="sub">{x.entidadId}</small>}
                  </td>
                  <td data-label="Detalle" className="detalle-auditoria" title={x.detalle ? JSON.stringify(x.detalle, null, 1) : ''}>
                    {resumen(x.detalle) || <span className="cero">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!lista.items.length && <div className="empty-state">No hay registros para estos filtros.</div>}
        </div>
        <div className="panel-footer">
          <span>
            Mostrando {lista.items.length} de {lista.total} registros
          </span>
          {paginas > 1 && (
            <span className="paginador">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Anterior
              </button>
              <span>
                Página {page} de {paginas}
              </span>
              <button disabled={page >= paginas} onClick={() => setPage(page + 1)}>
                Siguiente <Icono nombre="chevron" tamano={14} />
              </button>
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
