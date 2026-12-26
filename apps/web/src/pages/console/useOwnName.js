import { useState } from 'react';
import { NOT_A_NAME, isMadeUpName, nameAsTyped } from '@app/shared';
import { useAuth } from '../../context/AuthContext';
import { userService } from '../../api/userApi';

// THE PERSON'S OWN NAME, ASKED IN THE FORM THEY ARE FILLING IN (30a-i; Kd, 2026-12-26): an account made with an email code
// starts on the front of its email. An owner types it as they create their organisation, and staff as they accept their
// invitation; anybody else whose account still has none is asked on a page of its own before a business opens (`AskName`).

/** Whether nobody has typed this account's name yet. */
export const needsName = (user) => typeof user?.displayName === 'string' && isMadeUpName(user.displayName, user.email);

/** `asked`: show the box. `missing`: what to say of it, or null. `save` keeps it, and does nothing where it was not asked. */
export function useOwnName() {
  const { user, updateUser } = useAuth();
  // As it was when the form opened: saving the name must not take the box away before the rest of the form is sent.
  const [asked] = useState(() => needsName(user));
  const [typed, setTyped] = useState('');
  const name = nameAsTyped(typed, user?.email);
  const missing = !asked ? null : typed.trim() === '' ? 'Type your name.' : name === null ? (typed.includes('@') ? NOT_A_NAME : 'Type your name.') : null;
  const save = async () => {
    if (!asked || name === null) return;
    const res = await userService.updateProfile({ displayName: name });
    updateUser({ displayName: res.data?.user?.displayName ?? name });
  };
  return { asked, typed, setTyped, missing, save };
}
