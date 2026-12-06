import axios from 'axios';
import { signInAlertPageSchema } from '@app/shared';

// THE PAGE A NEW SIGN-IN ALERT EMAIL'S BUTTON OPENS (new sign-in alerts, 2026-12-06). Nobody need be signed in: the
// token is the whole request, and it rides in the body, never in an address. Not `authApi`, whose 401 handling would
// send the reader to a sign-in. A link past its days answers 409 with its page.
const linkApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  withCredentials: false,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15_000,
});

function pageOf(data) {
  const parsed = signInAlertPageSchema.safeParse(data);
  if (!parsed.success) {
    const err = new Error('sign-in alert answer did not match its contract');
    err.isContractError = true;
    throw err;
  }
  return parsed.data;
}

async function call(path, token) {
  try {
    return pageOf((await linkApi.post(path, { token })).data);
  } catch (err) {
    if (err?.response?.status === 409) return pageOf(err.response.data);
    throw err;
  }
}

export const signInAlertService = {
  read: (token) => call('/v1/sign-in-alert/read', token),
  stop: (token) => call('/v1/sign-in-alert/stop', token),
};
