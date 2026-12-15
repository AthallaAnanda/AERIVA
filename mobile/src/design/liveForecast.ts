import { useEffect, useState } from 'react';
import { ApiError, getLiveOutlook } from '../ApiService';
import type { LiveOutlookData, Point } from '../ApiService';

type Forecast = { data?: LiveOutlookData; error?: ApiError; loading: boolean };

export function useLiveForecast(token: string | undefined, area: string, day: string, coordinates?: Point) {
  const [attempt, setAttempt] = useState(0);
  const lat = coordinates?.lat, lon = coordinates?.lon;
  const location = lat === undefined || lon === undefined ? area : `${lat},${lon}`;
  const [result, setResult] = useState<(Forecast & { location: string; day: string; token: string })>();
  useEffect(() => {
    if (!token) { setResult(undefined); return; }
    const scope = { token, location, day };
    let current = true;
    const keep = (previous: typeof result) =>
      previous?.token === token && previous.location === location && previous.day === day ? previous.data : undefined;
    setResult(previous => ({ ...scope, data: keep(previous), loading: true }));
    void getLiveOutlook(token, lat === undefined || lon === undefined ? area : { lat, lon }, day).then(data => {
      if (current) setResult({ ...scope, data, loading: false });
    }).catch(error => {
      if (current) setResult(previous => ({ ...scope, data: keep(previous), loading: false,
        error: error instanceof ApiError ? error : new ApiError(502, 'Forecast unavailable.') }));
    });
    return () => { current = false; };
  }, [token, area, day, location, lat, lon, attempt]);
  const state = result?.token === token && result?.location === location && result?.day === day ? result : undefined;
  return {
    ...state,
    loading: state?.loading ?? Boolean(token),
    reload: () => setAttempt(value => value + 1),
    clear: () => { setResult(undefined); setAttempt(value => value + 1); },
  };
}
