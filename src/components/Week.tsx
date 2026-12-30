import { ChevronLeft, ChevronRight } from 'lucide-react';
import { todayIso } from '../utils/format';
import { shortDate } from '../utils/planner';
import type { useWeek } from '../hooks/useWeek';

type Week = ReturnType<typeof useWeek>;

export function WeekStrip({
  week,
  dates,
  title,
  hint,
  devices = false,
}: {
  week: Week;
  dates?: (string | null)[];
  title: string;
  hint: string;
  devices?: boolean;
}) {
  const { days, day, select, move } = week;
  const counts = days.map((date) => dates?.filter((d) => d === date).length ?? 0);
  const peak = Math.max(1, ...counts);
  const today = todayIso();
  const unit = devices ? 'device' : 'visit';
  return (
    <div className="week">
      <div className="week-head">
        <div>
          <h1>{title}</h1>
          <p>{hint}</p>
        </div>
        <div className="week-controls">
          <span aria-live="polite">
            {shortDate(days[0])} – {shortDate(days[6])} {days[6].slice(0, 4)}
          </span>
          <button aria-label="Previous week" onClick={() => move(-7)}>
            <ChevronLeft size={17} />
          </button>
          <button onClick={() => move(0)}>Today</button>
          <button aria-label="Next week" onClick={() => move(7)}>
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      <div className="week-days" role="group" aria-label={devices ? 'Calibration due dates' : 'Scheduled visits'}>
        {days.map((date, i) => {
          const label = unit + (counts[i] === 1 ? '' : 's');
          return (
            <button
              key={date}
              aria-pressed={day === date}
              aria-current={date === today ? 'date' : undefined}
              aria-label={shortDate(date) + (dates ? ', ' + counts[i] + ' ' + label : ', count unavailable')}
              onClick={() => select(day === date ? '' : date)}
            >
              <span>{date === today ? 'Today' : shortDate(date, { weekday: 'short' })}</span>
              <strong>{Number(date.slice(-2))}</strong>
              <i>
                <b style={{ width: (counts[i] / peak) * 100 + '%' }} />
              </i>
              <span>
                {dates ? counts[i] : '—'}
                {dates && <span className="week-unit"> {label}</span>}
              </span>
            </button>
          );
        })}
      </div>
      {day && (
        <button className="clear-day" onClick={() => select('')}>
          {shortDate(day)} · {devices && days.includes(today) ? 'Show all dates' : 'Show full week'}
        </button>
      )}
    </div>
  );
}
