// Confirm it's you (owner alerts, 2026-12-05): whether a refused press needs the emailed code. Pure.
import { FRESH_CODE_ERROR } from '@app/shared';
import { errorCode } from '../../api/orgsApi';

/** Whether a refused press needs Confirm it's you. */
export const needsFreshCode = (err) => errorCode(err) === FRESH_CODE_ERROR;
