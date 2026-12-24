import { useEffect, useState } from 'react'
import { getAdminAnalytics } from '../lib/adminAnalytics'
import '../styles/adminAnalytics.css'

const PERIODS = [7, 30, 90]
const NUMBERS = new Intl.NumberFormat('pt-BR')
const DAY_LABEL = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
const FULL_DATE = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' })
const TIMESTAMP = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const DAY_MS = 86_400_000
const TRAFFIC_LABELS = [
  ['google', 'Google'], ['direct', 'Acesso direto'], ['social', 'Redes sociais'], ['referral', 'Referências'],
]
const DEVICE_LABELS = [['mobile', 'Celular'], ['desktop', 'Computador'], ['tablet', 'Tablet']]

function number(value) {
  return Number.isFinite(value) ? NUMBERS.format(value) : '—'
}

function displayLocation(label) {
  if (!label || label === '(not set)') return 'Não informado'
  return label === '(other)' ? 'Outros' : label
}

function Metric({ label, value, updatedAt }) {
  return (
    <div className="admin-analytics__metric">
      <dt>{label}</dt>
      <dd>{number(value)}</dd>
      {updatedAt ? <dd className="admin-analytics__timestamp">{TIMESTAMP.format(new Date(updatedAt))}</dd> : null}
    </div>
  )
}

function Breakdown({ title, rows }) {
  return (
    <section className="admin-analytics__card">
      <div className="admin-analytics__card-heading">
        <h4>{title}</h4>
        {rows.length ? <span>Sessões</span> : null}
      </div>
      {rows.length ? (
        <dl className="admin-analytics__breakdown">
          {rows.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{number(value)}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="admin-empty">Sem dados no período.</p>}
    </section>
  )
}

function groupRows(data, labels, other) {
  if (!Object.keys(data).length) return []

  const entries = labels.map(([key, label]) => ({ label, value: data[key] }))
  if (data.other !== undefined) entries.push({ label: other, value: data.other })
  return entries
}

function locationRows(rows) {
  return rows.map(({ labels, sessions }) => ({ label: labels.map(displayLocation).join(' · '), value: sessions }))
}

function SessionChart({ series }) {
  const points = series.map(({ date, sessions }) => ({ date, day: Date.parse(`${date}T00:00:00Z`), sessions }))
    .filter(({ day }) => Number.isFinite(day))
    .sort((left, right) => left.day - right.day)
  const start = points[0]?.day
  const end = points.at(-1)?.day
  const columns = Math.round((end - start) / DAY_MS) + 1
  const peak = Math.max(1, ...points.map(({ sessions }) => sessions))

  return (
    <section className="admin-analytics__card">
      <h4>Evolução dos acessos</h4>
      {points.length ? (
        <>
          <p className="admin-analytics__chart-label">Sessões por dia</p>
          <div className="admin-analytics__chart" aria-hidden="true">
            <div className="admin-analytics__scale"><span>{number(peak)}</span><span>0</span></div>
            <div className="admin-analytics__plot" style={{ '--analytics-columns': columns }}>
              {points.map(({ day, date, sessions }) => (
                <div
                  key={date}
                  className="admin-analytics__bar"
                  style={{ gridColumn: Math.round((day - start) / DAY_MS) + 1, height: `${sessions / peak * 100}%` }}
                  title={`${FULL_DATE.format(day)} · ${number(sessions)} sessões`}
                />
              ))}
            </div>
            <div className="admin-analytics__chart-dates">
              <span>{DAY_LABEL.format(start)}</span>
              {end !== start ? <span>{DAY_LABEL.format(end)}</span> : null}
            </div>
          </div>
          <details className="admin-analytics__chart-table">
            <summary>Ver dados do gráfico</summary>
            <table>
              <thead><tr><th scope="col">Data</th><th scope="col">Sessões</th></tr></thead>
              <tbody>
                {points.map(({ day, date, sessions }) => (
                  <tr key={date}><th scope="row">{FULL_DATE.format(day)}</th><td>{number(sessions)}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      ) : <p className="admin-empty">Sem dados no período.</p>}
    </section>
  )
}

export default function AdminAnalytics() {
  const [days, setDays] = useState(30)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    getAdminAnalytics(days, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ data })
      },
      (error) => {
        if (!controller.signal.aborted) setResult({ error: error.message })
      },
    )
    return () => controller.abort()
  }, [days, attempt])

  const history = result?.data?.history
  const realtime = result?.data?.realtime

  return (
    <div className="admin-analytics">
      <div className="admin-analytics__toolbar">
        <div className="admin-analytics__periods" role="group" aria-label="Período do relatório">
          {PERIODS.map((period) => (
            <button
              key={period}
              type="button"
              className="button button--ghost button--small"
              aria-pressed={days === period}
              onClick={() => {
                if (days === period) return
                setResult(null)
                setDays(period)
              }}
            >
              {period} dias
            </button>
          ))}
        </div>
        <button type="button" className="button button--ghost button--small" disabled={!result} onClick={() => {
          setResult(null)
          setAttempt((current) => current + 1)
        }}>
          Atualizar
        </button>
      </div>

      {!result ? <p className="admin-empty" role="status">Carregando estatísticas do GA4…</p> : null}
      {result?.error ? <p className="admin-empty" role="alert">{result.error}</p> : null}

      {result?.data ? (
        <>
          <dl className="admin-analytics__metrics">
            <Metric label="Usuários ativos nos últimos 30 minutos" value={realtime?.activeUsers} updatedAt={realtime?.updatedAt} />
            <Metric label="Usuários" value={history?.totals.users} />
            <Metric label="Sessões" value={history?.totals.sessions} />
            <Metric label="Visualizações" value={history?.totals.views} />
            <Metric label="Cliques no WhatsApp" value={history?.totals.whatsappClicks} />
          </dl>
          {!realtime ? <p className="admin-empty">Dados em tempo real indisponíveis.</p> : null}
          {history ? (
            <>
              <p className="admin-analytics__timestamp">
                Período de {days} dias atualizado em {TIMESTAMP.format(new Date(history.updatedAt))}. O símbolo — indica ausência de dados.
              </p>
              {history.limited ? <p className="admin-empty">O GA4 sinalizou limitações nos dados deste período.</p> : null}
              <SessionChart series={history.series} />
              <div className="admin-analytics__grid">
                <Breakdown title="Origem do tráfego" rows={groupRows(history.sources, TRAFFIC_LABELS, 'Outras origens')} />
                <Breakdown title="Dispositivos" rows={groupRows(history.devices, DEVICE_LABELS, 'Outros dispositivos')} />
              </div>
              <div className="admin-analytics__grid">
                <Breakdown title="Países" rows={locationRows(history.countries)} />
                <Breakdown title="Estados e regiões" rows={locationRows(history.regions)} />
                <Breakdown title="Cidades" rows={locationRows(history.cities)} />
              </div>
            </>
          ) : <p className="admin-empty">Relatórios do período indisponíveis.</p>}
        </>
      ) : null}
    </div>
  )
}
