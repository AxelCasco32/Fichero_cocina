// Consumo y costos del mes: retiros (fichadas autorizadas, no anuladas) por sector y por persona,
// valorizados con la lista de precios vigente en cada fecha. Solo administradores.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { hoy, TZ } from '../util.js';
import Icono from '../components/Icono.jsx';
import './Monitor.css';
import './Reportes.css';
import './Admin.css';

const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 });
const plata = (n) => pesos.format(n || 0);
// "diciembre de 2026"; con mayuscula=true, "Diciembre de 2026"
const nombreMes = (mes, mayuscula = false) => {
  const t = new Intl.DateTimeFormat('es-AR', { timeZone: TZ, month: 'long', year: 'numeric' }).format(new Date(`${mes}-15T12:00:00Z`));
  return mayuscula ? t[0].toUpperCase() + t.slice(1) : t;
};
const fechaCorta = (dia) =>
  new Intl.DateTimeFormat('es-AR', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(`${dia}T12:00:00Z`))
    .replace('.', '');

// Formulario y lista de precios por servicio (con fecha de vigencia)
function Precios({ precios, mes, onCambio, onError }) {
  const { servicios = [], listas = [] } = precios || {};
  const vigente = listas.find((l) => l.desde <= `${mes}-31`) || listas[listas.length - 1];
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState({ desde: '', valores: {} });
  const [guardando, setGuardando] = useState(false);

  function abrir() {
    setForm({ desde: `${mes}-01`, valores: { ...(vigente?.precios || {}) } });
    setEditando(true);
  }

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    try {
      await api('/consumo/precios', { method: 'POST', body: { desde: form.desde, precios: form.valores } });
      setEditando(false);
      onCambio('Precios guardados');
    } catch (err) {
      onError(err.message);
    }
    setGuardando(false);
  }

  async function borrar(l) {
    if (!window.confirm(`¿Borrar la lista de precios vigente desde el ${fechaCorta(l.desde)}?`)) return;
    try {
      await api(`/consumo/precios/${l._id}`, { method: 'DELETE' });
      onCambio('Lista de precios borrada');
    } catch (err) {
      onError(err.message);
    }
  }

  return (
    <section className="report-card">
      <div className="report-card-head">
        <div>
          <h2>Precios por servicio</h2>
          <p>
            {vigente
              ? `Vigentes desde el ${fechaCorta(vigente.desde)}. Cada retiro se valoriza con el precio vigente ese día.`
              : 'Todavía no hay precios cargados: el reporte muestra cantidades, sin costos.'}
          </p>
        </div>
        {!editando && (
          <button className="export-button" onClick={abrir}>
            <Icono nombre="costos" tamano={16} /> {listas.length ? 'Cambiar precios' : 'Cargar precios'}
          </button>
        )}
      </div>

      {editando ? (
        <form className="precios-form" onSubmit={guardar}>
          <label className="compact-select">
            <span>Vigentes desde</span>
            <input type="date" value={form.desde} onChange={(e) => setForm({ ...form, desde: e.target.value })} required />
          </label>
          {servicios.map((s) => (
            <label key={s.codigo} className="compact-select">
              <span>{s.nombre} ($)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="0"
                value={form.valores[s.codigo] ?? ''}
                onChange={(e) => setForm({ ...form, valores: { ...form.valores, [s.codigo]: e.target.value } })}
              />
            </label>
          ))}
          <div className="precios-acciones">
            <button type="button" className="row-action" onClick={() => setEditando(false)}>
              Cancelar
            </button>
            <button className="primary-button" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar precios'}
            </button>
          </div>
          <p className="precios-nota">
            Si ya hay una lista con esa misma fecha, se reemplaza. Para un aumento, cargá una lista nueva desde el día en que rige:
            los meses anteriores no cambian.
          </p>
        </form>
      ) : (
        listas.length > 0 && (
          <div className="precios-lista">
            {listas.map((l) => (
              <div key={l._id} className={`precios-fila ${l === vigente ? 'vigente' : ''}`}>
                <div>
                  <strong>Desde el {fechaCorta(l.desde)}</strong>
                  {l === vigente && <span className="ahora-tag-chico">VIGENTE</span>}
                  <small>{l.operadorUsuario ? `cargada por ${l.operadorUsuario}` : ''}</small>
                </div>
                <div className="precios-montos">
                  {servicios.map((s) => (
                    <span key={s.codigo}>
                      {s.nombre}: <b>{l.precios[s.codigo] != null ? plata(l.precios[s.codigo]) : '—'}</b>
                    </span>
                  ))}
                </div>
                <button className="row-action" onClick={() => borrar(l)} aria-label={`Borrar lista desde ${l.desde}`}>
                  Borrar
                </button>
              </div>
            ))}
          </div>
        )
      )}
    </section>
  );
}

export default function Consumo() {
  const [mes, setMes] = useState(hoy().slice(0, 7));
  const [vista, setVista] = useState('sector');
  const [datos, setDatos] = useState(null);
  const [precios, setPrecios] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [exportando, setExportando] = useState(false);
  const [version, setVersion] = useState(0);

  const cargar = useCallback(() => {
    setError('');
    Promise.all([api(`/consumo?mes=${mes}`), api('/consumo/precios')])
      .then(([d, p]) => {
        setDatos(d);
        setPrecios(p);
      })
      .catch((e) => setError(e.message));
  }, [mes]);
  useEffect(cargar, [cargar, version]);

  const avisar = (t) => {
    setAviso(t);
    setTimeout(() => setAviso(''), 4000);
    setVersion((v) => v + 1);
  };

  const servicios = datos?.servicios || [];
  const t = datos?.totales;
  const texto = busqueda.trim().toLowerCase();
  const filas =
    vista === 'sector'
      ? datos?.porSector || []
      : (datos?.porPersona || []).filter(
          (p) => !texto || `${p.nombre} ${p.pin} ${p.dni} ${p.sector}`.toLowerCase().includes(texto)
        );

  async function exportar() {
    setExportando(true);
    try {
      const { default: writeXlsxFile, getSheetData } = await import('write-excel-file/browser');
      const titulo = (v) => ({ value: v, fontWeight: 'bold', backgroundColor: '#E3F2EE' });
      const num = (v) => ({ value: v || 0, type: Number });
      const dinero = (v) => ({ value: v || 0, type: Number, format: '"$" #,##0.00' });
      const txt = (v) => ({ value: v ? String(v) : null, type: String });
      const colsServicio = servicios.map((s) => ({ header: titulo(s.nombre), cell: (f) => num(f.cantidades[s.codigo]), width: 11 }));
      const colsCosto = servicios.map((s) => ({ header: titulo(`Costo ${s.nombre.toLowerCase()}`), cell: (f) => dinero(f.costos[s.codigo]), width: 16 }));
      const fin = [
        { header: titulo('Servicios'), cell: (f) => num(f.servicios), width: 11 },
        { header: titulo('Costo total'), cell: (f) => dinero(f.costo), width: 16 },
      ];
      const totalSector = { ...t, sector: 'TOTAL' };
      const totalPersona = { ...t, nombre: 'TOTAL', sector: '' };
      const hoja = (nombre, objetos, columnas) => ({
        data: getSheetData(objetos, columnas),
        sheet: nombre,
        columns: columnas.map((c) => ({ width: c.width })),
        stickyRowsCount: 1,
      });
      const colsSector = [
        { header: titulo('Sector'), cell: (f) => txt(f.sector), width: 26 },
        { header: titulo('Personas'), cell: (f) => (f.sector === 'TOTAL' ? num(t.personas) : num(f.personas)), width: 10 },
        ...colsServicio,
        ...colsCosto,
        ...fin,
      ];
      const colsPersona = [
        { header: titulo('PIN'), cell: (f) => txt(f.pin), width: 12 },
        { header: titulo('Nombre'), cell: (f) => txt(f.nombre), width: 30 },
        { header: titulo('DNI'), cell: (f) => txt(f.dni), width: 12 },
        { header: titulo('Sector'), cell: (f) => txt(f.sector), width: 22 },
        ...colsServicio,
        ...colsCosto,
        ...fin,
      ];
      const listas = precios?.listas || [];
      const colsPrecios = [
        { header: titulo('Vigentes desde'), cell: (l) => txt(l.desde), width: 16 },
        ...servicios.map((s) => ({ header: titulo(s.nombre), cell: (l) => dinero(l.precios[s.codigo]), width: 14 })),
        { header: titulo('Cargada por'), cell: (l) => txt(l.operadorUsuario), width: 16 },
      ];
      await writeXlsxFile([
        hoja('Por sector', [...datos.porSector, totalSector], colsSector),
        hoja('Por persona', [...datos.porPersona, totalPersona], colsPersona),
        hoja('Precios', listas, colsPrecios),
      ]).toFile(`consumo-${mes}.xlsx`);
    } catch (e) {
      setError(`No se pudo exportar: ${e.message}`);
    }
    setExportando(false);
  }

  return (
    <div className="bc-monitor bc-reportes bc-admin">
      <header className="topbar report-topbar">
        <div>
          <div className="eyebrow">ADMINISTRACIÓN</div>
          <h1>Consumo y costos</h1>
        </div>
        <div className="top-actions">
          <div className="period-switch" role="group" aria-label="Agrupar por">
            <button className={vista === 'sector' ? 'active' : ''} onClick={() => setVista('sector')} aria-pressed={vista === 'sector'}>
              Por sector
            </button>
            <button className={vista === 'persona' ? 'active' : ''} onClick={() => setVista('persona')} aria-pressed={vista === 'persona'}>
              Por persona
            </button>
          </div>
          <label className="date-button report-date" title="Elegir el mes">
            <Icono nombre="calendario" tamano={17} />
            <span>{nombreMes(mes, true)}</span>
            <input type="month" value={mes} max={hoy().slice(0, 7)} onChange={(e) => e.target.value && setMes(e.target.value)} aria-label="Mes" />
          </label>
          <button className="primary-button" onClick={exportar} disabled={exportando || !datos}>
            <Icono nombre="descargar" tamano={18} /> {exportando ? 'Exportando…' : 'Exportar a Excel'}
          </button>
        </div>
      </header>

      {error && <div className="error-monitor">{error}</div>}
      {aviso && <div className="aviso-ok">{aviso}</div>}
      {datos?.retirosSinPrecio > 0 && (
        <div className="aviso-admin">
          {datos.retirosSinPrecio} {datos.retirosSinPrecio === 1 ? 'retiro no tiene' : 'retiros no tienen'} precio cargado para su fecha
          y {datos.retirosSinPrecio === 1 ? 'suma' : 'suman'} $0. Cargá una lista de precios vigente desde el {fechaCorta(datos.desde)} o antes.
        </div>
      )}

      <section className="report-kpis" aria-label={`Totales de ${datos ? nombreMes(mes) : 'el mes'}`}>
        <article>
          <div className="kpi-icon green">
            <Icono nombre="check" />
          </div>
          <div>
            <span>Retiros del mes</span>
            <strong>{t?.servicios ?? '—'}</strong>
            <small>
              {servicios.map((s) => `${t?.cantidades[s.codigo] || 0} ${s.nombre.toLowerCase()}`).join(' · ')}
            </small>
          </div>
        </article>
        <article>
          <div className="kpi-icon teal">
            <Icono nombre="costos" />
          </div>
          <div>
            <span>Costo total</span>
            <strong className="monto">{t ? plata(t.costo) : '—'}</strong>
            <small>{t?.servicios ? `${plata(t.costo / t.servicios)} por retiro, en promedio` : '\u00a0'}</small>
          </div>
        </article>
        <article>
          <div className="kpi-icon slate">
            <Icono nombre="comensales" />
          </div>
          <div>
            <span>Personas</span>
            <strong>{t?.personas ?? '—'}</strong>
            <small>{t?.personas ? `${plata(t.costo / t.personas)} por persona` : 'que retiraron al menos una vez'}</small>
          </div>
        </article>
        <article>
          <div className="kpi-icon red">
            <Icono nombre="operadores" />
          </div>
          <div>
            <span>Sectores</span>
            <strong>{t?.sectores ?? '—'}</strong>
            <small>{datos?.porSector[0] ? `Mayor consumo: ${datos.porSector[0].sector}` : '\u00a0'}</small>
          </div>
        </article>
      </section>

      <section className="activity-panel report-detail">
        <div className="panel-header">
          <div>
            <h2>{vista === 'sector' ? 'Consumo por sector' : 'Consumo por persona'}</h2>
            <p>
              Retiros autorizados de {datos ? nombreMes(mes) : '…'} (no cuentan los rechazados ni los anulados). El sector es el que
              tiene cargado hoy cada persona.
            </p>
          </div>
          {vista === 'persona' && (
            <div className="panel-tools">
              <label className="search-box">
                <Icono nombre="buscar" tamano={18} />
                <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre, PIN, DNI o sector" />
              </label>
            </div>
          )}
        </div>
        <div className="table-wrap">
          <table className="tabla-consumo">
            <thead>
              <tr>
                {vista === 'sector' ? (
                  <>
                    <th>Sector</th>
                    <th className="num">Personas</th>
                  </>
                ) : (
                  <>
                    <th>Persona</th>
                    <th>Sector</th>
                  </>
                )}
                {servicios.map((s) => (
                  <th key={s.codigo} className="num">
                    {s.nombre}
                  </th>
                ))}
                <th className="num">Servicios</th>
                <th className="num">Costo</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={vista === 'sector' ? f.sector : f.pin}>
                  {vista === 'sector' ? (
                    <>
                      <td data-label="Sector">
                        <strong className={f.sector === 'Sin sector' ? 'sin-dato' : ''}>{f.sector}</strong>
                      </td>
                      <td data-label="Personas" className="num">
                        {f.personas}
                      </td>
                    </>
                  ) : (
                    <>
                      <td data-label="Persona">
                        <strong>{f.nombre}</strong>
                        <small className="sub">PIN {f.pin}</small>
                      </td>
                      <td data-label="Sector" className={f.sector === 'Sin sector' ? 'sin-dato' : ''}>
                        {f.sector}
                      </td>
                    </>
                  )}
                  {servicios.map((s) => (
                    <td key={s.codigo} data-label={s.nombre} className="num">
                      {f.cantidades[s.codigo] || <span className="cero">0</span>}
                    </td>
                  ))}
                  <td data-label="Servicios" className="num">
                    <strong>{f.servicios}</strong>
                  </td>
                  <td data-label="Costo" className="num">
                    <strong>{plata(f.costo)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
            {t && filas.length > 0 && !texto && (
              <tfoot>
                <tr>
                  <td>
                    <strong>Total</strong>
                  </td>
                  <td className={vista === 'sector' ? 'num' : ''}>{vista === 'sector' ? t.personas : ''}</td>
                  {servicios.map((s) => (
                    <td key={s.codigo} className="num">
                      {t.cantidades[s.codigo] || 0}
                    </td>
                  ))}
                  <td className="num">{t.servicios}</td>
                  <td className="num">{plata(t.costo)}</td>
                </tr>
              </tfoot>
            )}
          </table>
          {datos && !filas.length && (
            <div className="empty-state">{texto ? 'Nadie coincide con la búsqueda.' : 'No hubo retiros en este mes.'}</div>
          )}
        </div>
      </section>

      <Precios precios={precios} mes={mes} onCambio={avisar} onError={setError} />
    </div>
  );
}
