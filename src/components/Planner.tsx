import { useVisits, useWeek } from '../hooks/useWeek';
import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '../app/auth';
import { useQuery } from '../hooks/useQuery';
import { api } from '../services';
import { formatDate, todayIso } from '../utils/format';
import { allPages, deviceEntry, matches, shortDate, visit, type Entry } from '../utils/planner';
import { REPORT_STATUS_META } from '../utils/status';
import { Instrument } from './Instrument';
import { ErrorState, LoadingState } from './ui';
import { WeekStrip } from './Week';

function Details({ row, close }: { row: Entry; close?: () => void }) {
  const { device, request } = row;
  const first = device ?? request?.items[0]?.equipment;
  const path = '/admin/requests/' + row.id;
  const assign = row.tags.includes('Unassigned');
  const action = request?.reports.find((r) =>
    ['TECHNICALLY_APPROVED', 'SUBMITTED', 'UNDER_TECHNICAL_REVIEW'].includes(r.status),
  );
  return (
    <section className="record-panel" aria-label="Selected equipment">
      <Instrument name={[device?.category?.name, first?.name].join(' ')} />
      <div className="record-info">
        <h3>{first?.name ?? row.title}</h3>
        <p>{device?.branch?.name ?? request?.organization?.name}</p>
        <dl>
          {request && (
            <div>
              <dt>Request ID</dt>
              <dd>{request.request_number}</dd>
            </div>
          )}
          {device && (
            <div>
              <dt>Category</dt>
              <dd>{device.category?.name || '—'}</dd>
            </div>
          )}
          <div>
            <dt>Serial number</dt>
            <dd>{first?.serial_number || '—'}</dd>
          </div>
          <div>
            <dt>{device ? 'Due date' : 'Visit'}</dt>
            <dd>
              {formatDate(device ? device.next_calibration_due_date : row.date)}
              {request && row.time !== '—' && ' at ' + row.time}
            </dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{row.status}</dd>
          </div>
          {request?.active_assignment && (
            <div>
              <dt>Engineer</dt>
              <dd>{request.active_assignment.engineer?.name || 'Assigned'}</dd>
            </div>
          )}
        </dl>
        {request && request.items.length > 1 && (
          <ul className="device-reports">
            {request.items.map((item) => {
              const report = request.reports.find((r) => r.equipment_id === item.equipment_id);
              return (
                <li key={item.id}>
                  <strong>{item.equipment?.name ?? 'Device #' + item.equipment_id}</strong>
                  <span>{item.equipment?.serial_number}</span>
                  {report ? (
                    <Link to={'/admin/reports/' + report.id}>{REPORT_STATUS_META[report.status].label}</Link>
                  ) : (
                    'No report yet'
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {device && (
          <>
            {row.status !== 'Retired' && (
              <Link
                className="record-action"
                to="/app/requests/new"
                state={{ branch: device.branch_id, equipment: device.id }}
              >
                Request calibration
              </Link>
            )}
            <Link to={'/app/equipment/' + row.id + '#history'}>Calibration history</Link>
          </>
        )}
        {request && (
          <>
            {assign && (
              <Link className="record-action" to={path} state={{ assign: true }}>
                Assign engineer
              </Link>
            )}
            {!assign && action && (
              <Link className="record-action" to={'/admin/reports/' + action.id}>
                Review report
              </Link>
            )}
            <Link className={assign || action ? '' : 'record-action'} to={path}>
              Open request
            </Link>
          </>
        )}
        {close && (
          <button className="return-list" onClick={close}>
            Back to list
          </button>
        )}
      </div>
    </section>
  );
}

export function Planner() {
  const { user } = useAuth();
  const customer = user?.role === 'customer';
  const week = useWeek();
  const visits = useVisits(week.days, !customer);
  const equipment = useQuery(customer ? 'devices:' + user.id : null, () =>
    allPages((page) => api.equipment.list({ page, per_page: 100 })),
  );
  const query = customer ? equipment : visits;
  const [compact, setCompact] = useState(() => window.matchMedia?.('(max-width:759px)').matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.('(max-width:759px)');
    const resize = () => setCompact(media.matches);
    media?.addEventListener('change', resize);
    return () => media?.removeEventListener('change', resize);
  }, []);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState(0);
  const [chosen, choose] = useState<number | null>(null);
  const [closedId, closeRow] = useState<number | null>(null);
  const today = todayIso();
  const rows = customer
    ? (equipment.data ?? []).map((d) => deviceEntry(d, today))
    : (visits.data ?? []).map(visit).filter((v): v is Entry => v !== null);
  rows.sort((a, b) => ((a.date ?? 'z') + a.time).localeCompare((b.date ?? 'z') + b.time));
  const needs = rows.filter((row) => row.tags.includes('Unassigned'));
  const tabs = customer
    ? ['All devices', 'Overdue', 'Due in 30 days', 'Up to date']
    : ['All requests', 'Unassigned', 'Technical review', 'Final approval'];
  const otherWeek = customer && !week.days.includes(today);
  const results = rows.filter((row) => {
    const inScope = week.day ? row.date === week.day : !otherWeek || week.days.includes(row.date ?? '');
    return inScope && matches(row, search);
  });
  const groups = tabs.map((tag, i) => (i ? results.filter((row) => row.tags.includes(tag)) : results));
  const visible = groups[tab];
  const selected =
    visible.find((r) => r.id === chosen) ??
    visible.find((r) => r.tags.includes('Unassigned') && r.request?.priority === 'URGENT') ??
    visible.find((r) => r.tags.includes('Unassigned')) ??
    visible[0];
  const selection = selected?.id ?? null;
  useEffect(() => {
    if (!query.loading && !query.error) choose(selection);
  }, [selection, query.loading, query.error]);
  const reset = () => {
    setSearch('');
    setTab(0);
    if (customer) week.move(0);
    else week.select('');
    closeRow(null);
  };
  const close = () => {
    closeRow(selected.id);
    document.getElementById('entry-' + selected.id)?.focus();
  };
  const details = selected && <Details row={selected} close={compact ? close : undefined} />;
  const hint = customer
    ? otherWeek
      ? 'Equipment due this week. Choose Today to see all dates.'
      : 'Select a day to see equipment due for calibration.'
    : needs.length
      ? needs.length + (needs.length === 1 ? ' visit needs' : ' visits need') + ' an engineer this week.'
      : 'No visits awaiting assignment this week.';
  return (
    <section className="planner">
      <WeekStrip
        week={{
          ...week,
          select: (date) => {
            closeRow(null);
            week.select(date);
          },
          move: (offset) => {
            closeRow(null);
            week.move(offset);
          },
        }}
        dates={query.data ? rows.map((r) => r.date) : undefined}
        devices={customer}
        title={customer ? user.organization?.name || 'Equipment overview' : 'Operations overview'}
        hint={query.loading ? 'Loading records…' : query.error ? 'Records unavailable' : hint}
      />
      {query.loading ? (
        <LoadingState label="Loading records…" />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={query.reload} title="Could not load records" />
      ) : (
        <div className="planner-body">
          <div className="queue">
            <div className="queue-head">
              <h2>{customer ? 'Equipment' : 'Request queue'}</h2>
              <input
                type="search"
                aria-label={customer ? 'Search equipment' : 'Search requests'}
                placeholder={customer ? 'Device name or serial number' : 'Device, hospital or request ID'}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  closeRow(null);
                }}
              />
            </div>
            <div className="queue-tabs" role="group" aria-label="Filter by status">
              {tabs.map((label, index) => (
                <button
                  key={label}
                  aria-pressed={tab === index}
                  onClick={() => {
                    setTab(index);
                    closeRow(null);
                  }}
                >
                  {label} <b>{groups[index].length}</b>
                </button>
              ))}
            </div>
            {tab || search || week.day || otherWeek ? (
              <div className="filter-summary">
                <span aria-live="polite">
                  {visible.length} matching {customer ? 'devices' : 'requests'}
                </span>
                <button onClick={reset}>Clear filters</button>
              </div>
            ) : null}
            {!visible.length && (
              <div className="queue-empty">
                <h3>No {customer ? 'devices' : 'visits'} found</h3>
                {tab || search || week.day || otherWeek
                  ? 'Clear filters to see more results.'
                  : customer
                    ? 'Contact your coordinator to register equipment.'
                    : 'Choose another week or open calibration requests to schedule a visit.'}
              </div>
            )}
            {visible.map((row) => {
              const active = selected.id === row.id;
              return (
                <Fragment key={row.id}>
                  <button
                    id={'entry-' + row.id}
                    className="queue-row"
                    aria-pressed={active}
                    aria-expanded={compact ? active && closedId !== row.id : undefined}
                    onClick={() => {
                      choose(row.id);
                      closeRow(null);
                    }}
                  >
                    <span>
                      {row.date ? shortDate(row.date) : '—'}
                      <small>{row.time || (row.date && shortDate(row.date, { weekday: 'short' }))}</small>
                    </span>
                    <span>
                      {row.title}
                      <small>{row.subtitle}</small>
                    </span>
                    <span
                      className="queue-status"
                      data-alert={row.status === 'Overdue' || row.request?.priority === 'URGENT'}
                    >
                      {row.request?.priority === 'URGENT' && 'Urgent · '}
                      {row.status}
                    </span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                  {compact && active && closedId !== row.id && <div className="inline-details">{details}</div>}
                </Fragment>
              );
            })}
          </div>
          {!compact && <div className="wide-details">{details}</div>}
        </div>
      )}
      {!customer && (
        <div className="planner-links">
          <Link to="/admin/requests">All requests, including unscheduled</Link>
          <Link to="/admin/requests/new">New request</Link>
        </div>
      )}
    </section>
  );
}
