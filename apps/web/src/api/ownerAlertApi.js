import axios from 'axios';
import { ownerAlertPageSchema } from '@app/shared';

// THE PAGE AN OWNER ALERT EMAIL'S BUTTON OPENS (owner alerts, 2026-12-05). Nobody need be signed in: the
// token is the whole request, and it rides in the body, never in an address. Not `authApi`, whose 401
// handling would send the reader to a sign-in. A link that no longer works answers 409 with its page.
const linkApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  withCredentials: false,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15_000,
});

function pageOf(data) {
  const parsed = ownerAlertPageSchema.safeParse(data);
  if (!parsed.success) {
    const err = new Error('owner alert answer did not match its contract');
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

export const ownerAlertService = {
  read: (token) => call('/v1/owner-alert/read', token),
  stop: (token) => call('/v1/owner-alert/stop', token),
};
