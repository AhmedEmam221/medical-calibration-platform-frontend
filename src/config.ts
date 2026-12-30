const configuredBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();

/**
 * Laravel serves the API at /api/v1 (backend/routes/api.php). In development,
 * leaving VITE_API_BASE_URL unset uses the Vite proxy for /api.
 */
export const API_BASE_URL = (configuredBase || '/api/v1').replace(/\/+$/, '');

/** Demo mode is opt-in only. The default is always the live Laravel API. */
export const DEMO_MODE = String(import.meta.env.VITE_DEMO_MODE ?? 'false').toLowerCase() === 'true';

export const APP_NAME = 'MedCalibrate';
