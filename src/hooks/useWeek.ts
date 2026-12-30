import { useState } from 'react';
import { useQuery } from './useQuery';
import { api } from '../services';
import { todayIso } from '../utils/format';
import { allPages, shift, weekOf } from '../utils/planner';

export function useWeek() {
  const [anchor, setAnchor] = useState(todayIso);
  const [day, select] = useState('');
  const days = weekOf(anchor);
  function move(offset: number) {
    select('');
    setAnchor(offset ? shift(anchor, offset) : todayIso());
  }
  return { days, day, select, move };
}

export function useVisits(days: string[], enabled = true) {
  return useQuery(enabled ? 'visits:' + days[0] : null, () =>
    allPages((page) =>
      api.requests.list({
        scheduled_from: days[0],
        scheduled_to: days[6],
        per_page: 100,
        page,
      }),
    ),
  );
}
