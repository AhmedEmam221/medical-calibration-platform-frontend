import { DEMO_MODE } from '../config';
import { getMockGateway } from '../mocks/mockGateway';
import type { ApiGateway } from './gateway';
import { liveGateway } from './liveGateway';

/**
 * The single API entry point used by every screen.
 *
 * Live Laravel API by default. Demo mode (in-browser fixtures) is only active
 * when VITE_DEMO_MODE=true at build/dev-server start, and then no live request
 * is ever made. There is no silent fallback from live to demo on API failure.
 */
export const api: ApiGateway = DEMO_MODE ? getMockGateway() : liveGateway;

export { ApiError, getErrorMessage, isApiError, saveBlob } from './apiClient';
export type { ApiGateway } from './gateway';
