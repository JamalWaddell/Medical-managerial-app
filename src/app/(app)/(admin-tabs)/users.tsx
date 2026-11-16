import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { UserAvatar } from '@/components/user-avatar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { PillBadge } from '@/components/ui/pill-badge';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import {
  api,
  errorMessage,
  type ManagedRole,
  type ManagedUser,
  type PasswordResetRequest,
  type StaffRole,
} from '@/lib/api';
import { confirm, notify, staffTitle } from '@/lib/format';

// Renders account management, password reset requests, and role-based account filters for administrators.

type AccountForm = {
  firstName: string;
  lastName: string;
  emailAddress: string;
  phoneNumber: string;
  dateOfBirth: string;
  gender: string;
  address: string;
  password: string;
  confirmPassword: string;
  role: ManagedRole;
  staffRole: StaffRole;
};

const ROLES: ManagedRole[] = ['patient', 'staff', 'admin'];
const STAFF_ROLES: StaffRole[] = ['doctor', 'nurse'];
const ACCOUNT_FILTERS: { value: ManagedRole | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'patient', label: 'Patients' },
  { value: 'staff', label: 'Staff' },
  { value: 'admin', label: 'Admins' },
];
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Creates a blank account form with patient and doctor defaults.
function emptyForm(): AccountForm {
  return {
    firstName: '',
    lastName: '',
    emailAddress: '',
    phoneNumber: '',
    dateOfBirth: '',
    gender: '',
    address: '',
    password: '',
    confirmPassword: '',
    role: 'patient',
    staffRole: 'doctor',
  };
}

// Checks whether a value is a valid date before today.
function validPastDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && date < today;
}

// Formats an account’s role for display in search results and badges.
function accountRoleLabel(account: ManagedUser) {
  return account.role === 'staff'
    ? `Staff · ${staffTitle(account.staffRole ?? 'staff')}`
    : staffTitle(account.role);
}

// Manages account records, reset requests, and administrator actions.
export default function UsersScreen() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<ManagedUser[] | null>(null);
  const [resetRequests, setResetRequests] = useState<PasswordResetRequest[] | null>(null);
  const [resetRequestsError, setResetRequestsError] = useState<string | null>(null);
  const [generatedPasswords, setGeneratedPasswords] = useState<
    Record<string, { temporaryPassword: string; expiresAt: string }>
  >({});
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<ManagedRole | 'all'>('all');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);
  const [busyResetRequestId, setBusyResetRequestId] = useState<string | null>(null);
  const [busyResetRequestAction, setBusyResetRequestAction] = useState<'generate' | 'close' | null>(null);
  const [editingId, setEditingId] = useState<string | null | undefined>(undefined);
  const [form, setForm] = useState<AccountForm>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);

  // Loads active reset requests and removes expired generated passwords from local state.
  const loadResetRequests = useCallback(async () => {
    try {
      setResetRequestsError(null);
      const requests = (await api.passwordResetRequests()).requests;
      const activeRequests = new Set(
        requests
          .filter((request) => request.status === 'issued' && request.expiresAt && Date.parse(request.expiresAt) > Date.now())
          .map((request) => request.userId),
      );
      setResetRequests(requests);
      setGeneratedPasswords((current) => Object.fromEntries(
        Object.entries(current).filter(([userId, password]) =>
          activeRequests.has(userId) && Date.parse(password.expiresAt) > Date.now(),
        ),
      ));
    } catch (err) {
      setResetRequestsError(errorMessage(err));
    }
  }, []);

  // Loads user accounts and refreshes the password reset request list.
  const loadAccounts = useCallback(async () => {
    try {
      setLoadError(null);
      const [accountResponse] = await Promise.all([api.users(), loadResetRequests()]);
      setAccounts(accountResponse.users);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, [loadResetRequests]);

  // Refreshes accounts on focus and polls reset requests while this screen is active.
  useFocusEffect(
    useCallback(() => {
      if (user?.role !== 'admin') return;
      void loadAccounts();
      const refreshInterval = setInterval(() => void loadResetRequests(), 30_000);
      return () => clearInterval(refreshInterval);
    }, [loadAccounts, loadResetRequests, user?.role]),
  );

  // Filters accounts by the selected role and current search term.
  const visibleAccounts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (accounts ?? []).filter((account) => {
      if (roleFilter !== 'all' && account.role !== roleFilter) return false;
      const searchable = [
        account.firstName,
        account.lastName,
        account.emailAddress,
        account.phoneNumber,
        accountRoleLabel(account),
      ].join(' ').toLowerCase();
      return !term || searchable.includes(term);
    });
  }, [accounts, roleFilter, search]);

  if (user?.role !== 'admin') {
    return (
      <Screen>
        <ThemedText themeColor="textSecondary">
          Only administrators can access user account management.
        </ThemedText>
      </Screen>
    );
  }

  // Opens a blank form for creating an account.
  function openCreateForm() {
    setForm(emptyForm());
    setFormError(null);
    setEditingId(null);
  }

  // Populates the form with the selected account’s current details.
  function openEditForm(account: ManagedUser) {
    setForm({
      ...emptyForm(),
      firstName: account.firstName,
      lastName: account.lastName,
      emailAddress: account.emailAddress,
      phoneNumber: account.phoneNumber,
      dateOfBirth: account.dateOfBirth,
      gender: account.gender ?? '',
      address: account.address ?? '',
      role: account.role === 'pending_practitioner' ? 'patient' : account.role,
      staffRole: account.staffRole ?? 'doctor',
    });
    setFormError(null);
    setEditingId(account.id);
  }

  // Closes the editor and clears validation errors.
  function closeForm() {
    setEditingId(undefined);
    setFormError(null);
  }

  // Validates and saves a new or edited account.
  async function saveAccount() {
    const firstName = form.firstName.trim();
    const lastName = form.lastName.trim();
    const emailAddress = form.emailAddress.trim();
    const phoneNumber = form.phoneNumber.trim();
    const passwordRequired = editingId === null;

    if (!firstName || !lastName) return setFormError('Enter the account holder’s first and last name.');
    if (!EMAIL_PATTERN.test(emailAddress)) return setFormError('Enter a valid email address.');
    if (phoneNumber.length < 7) return setFormError('Enter a valid phone number.');
    if (!validPastDate(form.dateOfBirth)) return setFormError('Enter a valid past date as YYYY-MM-DD.');
    if (editingId === null && !form.address.trim()) return setFormError('Enter an address.');
    if (passwordRequired && form.password.length < 8) return setFormError('Password must be at least 8 characters.');
    if (form.password && form.password.length < 8) return setFormError('Password must be at least 8 characters.');
    if ((passwordRequired || form.password || form.confirmPassword) && form.password !== form.confirmPassword) {
      return setFormError('Passwords do not match.');
    }

    const input = {
      firstName,
      lastName,
      emailAddress,
      phoneNumber,
      dateOfBirth: form.dateOfBirth,
      gender: form.gender.trim(),
      address: form.address.trim(),
      role: form.role,
      ...(form.role === 'staff' ? { staffRole: form.staffRole } : {}),
    };

    setSaving(true);
    setFormError(null);
    try {
      if (editingId) {
        await api.updateUser(editingId, {
          ...input,
          ...(form.password ? { password: form.password } : {}),
        });
        notify('Account updated', `${firstName} ${lastName}’s account was updated.`);
      } else {
        await api.createUser({ ...input, password: form.password });
        notify('Account created', `${firstName} ${lastName}’s account was created.`);
      }
      closeForm();
      await loadAccounts();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // Activates or deactivates an account, confirming before deactivation.
  async function setAccountActive(account: ManagedUser, isActive: boolean) {
    if (!isActive) {
      const shouldDeactivate = await confirm(
        'Delete account?',
        `This will prevent ${account.firstName} ${account.lastName} from signing in. Linked appointments, prescriptions, payments, and medical records will be retained.`,
        'Delete',
      );
      if (!shouldDeactivate) return;
    }

    setBusyAccountId(account.id);
    try {
      const { user: updated } = isActive
        ? await api.updateUser(account.id, { isActive: true })
        : await api.deleteUser(account.id);
      setAccounts((current) => current?.map((item) => item.id === updated.id ? updated : item) ?? null);
      notify(isActive ? 'Account activated' : 'Account deactivated');
    } catch (err) {
      notify(isActive ? "Couldn't activate account" : "Couldn't deactivate account", errorMessage(err));
    } finally {
      setBusyAccountId(null);
    }
  }

  // Generates a temporary password for the selected reset request.
  async function generateTemporaryPassword(request: PasswordResetRequest) {
    setBusyResetRequestId(request.userId);
    setBusyResetRequestAction('generate');
    try {
      const result = await api.generateTemporaryPassword(request.userId);
      setGeneratedPasswords((current) => ({ ...current, [request.userId]: result }));
      notify('Temporary password generated', 'Share it securely with the account holder. It expires in one hour.');
      await loadResetRequests();
    } catch (err) {
      notify("Couldn't generate temporary password", errorMessage(err));
    } finally {
      setBusyResetRequestId(null);
      setBusyResetRequestAction(null);
    }
  }

  // Closes a reset request and invalidates any issued temporary password.
  async function closePasswordResetRequest(request: PasswordResetRequest) {
    const shouldClose = await confirm(
      'Close password reset request?',
      'This will cancel the request and invalidate any temporary password already issued. The user can submit a new request afterward.',
      'Close request',
    );
    if (!shouldClose) return;

    setBusyResetRequestId(request.userId);
    setBusyResetRequestAction('close');
    try {
      await api.closePasswordResetRequest(request.userId, request.requestedAt);
      setResetRequests((current) => current?.filter((item) => item.userId !== request.userId) ?? null);
      setGeneratedPasswords((current) => {
        const remaining = { ...current };
        delete remaining[request.userId];
        return remaining;
      });
      notify('Password reset request closed');
    } catch (err) {
      notify("Couldn't close password reset request", errorMessage(err));
    } finally {
      setBusyResetRequestId(null);
      setBusyResetRequestAction(null);
    }
  }

  return (
    <Screen
      tabs
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void loadAccounts();
      }}>
      <ThemedText type="subtitle">Manage user accounts</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Assign patient, staff, or administrator access. Deleting an account deactivates sign-in and keeps linked clinic records.
      </ThemedText>

      <ThemedView type="backgroundElement" style={styles.formCard}>
        <ThemedText type="smallBold">Password reset requests ({resetRequests?.length ?? 0})</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          New requests refresh automatically while this screen is open. Generated passwords are shown only here; share them directly with the account holder.
        </ThemedText>
        {resetRequestsError ? (
          <>
            <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
              {resetRequestsError}
            </ThemedText>
            <Button label="Retry requests" variant="secondary" onPress={() => void loadResetRequests()} />
          </>
        ) : resetRequests === null ? (
          <ThemedText type="small" themeColor="textSecondary">Loading requests…</ThemedText>
        ) : resetRequests.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">There are no pending password reset requests.</ThemedText>
        ) : (
          <View style={styles.list}>
            {resetRequests.map((request) => {
              const generated = generatedPasswords[request.userId];
              return (
                <ThemedView key={request.userId} type="background" style={styles.resetRequestCard}>
                  <ThemedText type="smallBold">{request.firstName} {request.lastName}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">{request.emailAddress}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Requested {new Date(request.requestedAt).toLocaleString()}
                  </ThemedText>
                  {request.status === 'issued' && request.expiresAt ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      Temporary password issued; expires {new Date(request.expiresAt).toLocaleString()}.
                    </ThemedText>
                  ) : null}
                  {generated ? (
                    <TextField
                      label="Temporary password to share securely"
                      value={generated.temporaryPassword}
                      editable={false}
                      selectTextOnFocus
                      hint={`Expires ${new Date(generated.expiresAt).toLocaleString()}.`}
                    />
                  ) : null}
                  <Button
                    label={request.status === 'issued' ? 'Generate a new temporary password' : 'Generate temporary password'}
                    onPress={() => void generateTemporaryPassword(request)}
                    loading={busyResetRequestId === request.userId && busyResetRequestAction === 'generate'}
                    disabled={busyResetRequestId !== null}
                    style={styles.actionButton}
                  />
                  <Button
                    label="Close request"
                    variant="danger"
                    onPress={() => void closePasswordResetRequest(request)}
                    loading={busyResetRequestId === request.userId && busyResetRequestAction === 'close'}
                    disabled={busyResetRequestId !== null}
                    style={styles.actionButton}
                  />
                </ThemedView>
              );
            })}
          </View>
        )}
      </ThemedView>

      {editingId !== undefined ? (
        <ThemedView type="backgroundElement" style={styles.formCard}>
          <ThemedText type="smallBold">{editingId ? 'Edit account' : 'Create account'}</ThemedText>
          <TextField label="First name" value={form.firstName} onChangeText={(firstName) => setForm((current) => ({ ...current, firstName }))} autoComplete="given-name" />
          <TextField label="Last name" value={form.lastName} onChangeText={(lastName) => setForm((current) => ({ ...current, lastName }))} autoComplete="family-name" />
          <TextField
            label="Email"
            value={form.emailAddress}
            onChangeText={(emailAddress) => setForm((current) => ({ ...current, emailAddress }))}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
          />
          <TextField
            label="Phone number"
            value={form.phoneNumber}
            onChangeText={(phoneNumber) => setForm((current) => ({ ...current, phoneNumber }))}
            keyboardType="phone-pad"
          />
          <TextField
            label="Date of birth"
            value={form.dateOfBirth}
            onChangeText={(dateOfBirth) => setForm((current) => ({ ...current, dateOfBirth }))}
            placeholder="YYYY-MM-DD"
            maxLength={10}
          />
          <TextField label="Gender (optional)" value={form.gender} onChangeText={(gender) => setForm((current) => ({ ...current, gender }))} maxLength={80} />
          <TextField
            label={editingId === null ? 'Address' : 'Address (optional)'}
            value={form.address}
            onChangeText={(address) => setForm((current) => ({ ...current, address }))}
            multiline
            maxLength={300}
            hint={editingId === null ? 'Required.' : undefined}
          />

          <ThemedText type="smallBold">Account role</ThemedText>
          <View style={styles.choices}>
            {ROLES.map((role) => (
              <Chip
                key={role}
                label={staffTitle(role)}
                selected={form.role === role}
                onPress={() => setForm((current) => ({ ...current, role }))}
              />
            ))}
          </View>
          {form.role === 'staff' ? (
            <>
              <ThemedText type="smallBold">Staff role</ThemedText>
              <View style={styles.choices}>
                {STAFF_ROLES.map((staffRole) => (
                  <Chip
                    key={staffRole}
                    label={staffTitle(staffRole)}
                    selected={form.staffRole === staffRole}
                    onPress={() => setForm((current) => ({ ...current, staffRole }))}
                  />
                ))}
              </View>
            </>
          ) : null}

          <TextField
            label={editingId ? 'New password (optional)' : 'Password'}
            value={form.password}
            onChangeText={(password) => setForm((current) => ({ ...current, password }))}
            secureTextEntry
            autoComplete="new-password"
            hint={editingId ? 'Leave blank to keep the current password.' : 'At least 8 characters.'}
          />
          <TextField
            label="Confirm password"
            value={form.confirmPassword}
            onChangeText={(confirmPassword) => setForm((current) => ({ ...current, confirmPassword }))}
            secureTextEntry
            autoComplete="new-password"
          />
          {formError ? (
            <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
              {formError}
            </ThemedText>
          ) : null}
          <View style={styles.actions}>
            <Button label={editingId ? 'Save changes' : 'Create account'} onPress={() => void saveAccount()} loading={saving} style={styles.actionButton} />
            <Button label="Cancel" variant="secondary" onPress={closeForm} disabled={saving} style={styles.actionButton} />
          </View>
        </ThemedView>
      ) : (
        <Button label="Create account" onPress={openCreateForm} />
      )}

      <ThemedText type="smallBold">Show accounts</ThemedText>
      <View style={styles.choices}>
        {ACCOUNT_FILTERS.map((filter) => (
          <Chip
            key={filter.value}
            label={filter.label}
            selected={roleFilter === filter.value}
            onPress={() => setRoleFilter(filter.value)}
          />
        ))}
      </View>

      <TextField
        label="Search accounts"
        value={search}
        onChangeText={setSearch}
        placeholder="Name, email, phone, or role"
        autoCapitalize="none"
      />

      {loadError ? (
        <View style={styles.message}>
          <ThemedText themeColor="danger">{loadError}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={() => void loadAccounts()} />
        </View>
      ) : accounts === null ? (
        <View style={styles.message}>
          <ThemedText themeColor="textSecondary">Loading accounts…</ThemedText>
        </View>
      ) : visibleAccounts.length === 0 ? (
        <View style={styles.message}>
          <ThemedText type="smallBold">{accounts.length ? 'No matching accounts' : 'No user accounts yet'}</ThemedText>
        </View>
      ) : (
        <View style={styles.list}>
          {visibleAccounts.map((account) => (
            <ThemedView key={account.id} type="backgroundElement" style={styles.accountCard}>
              <View style={styles.accountHeader}>
                <UserAvatar firstName={account.firstName} lastName={account.lastName} size={52} />
                <View style={styles.accountInfo}>
                  <ThemedText type="smallBold">{account.firstName} {account.lastName}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">{account.emailAddress}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">{account.phoneNumber}</ThemedText>
                </View>
                <PillBadge
                  label={account.isActive ? 'Active' : 'Inactive'}
                  tone={account.isActive ? 'success' : 'danger'}
                />
              </View>
              <ThemedText type="small">{accountRoleLabel(account)}</ThemedText>
              <View style={styles.actions}>
                <Button
                  label="Edit"
                  variant="secondary"
                  onPress={() => openEditForm(account)}
                  disabled={busyAccountId === account.id}
                  style={styles.actionButton}
                />
                <Button
                  label={account.isActive ? 'Delete' : 'Reactivate'}
                  variant={account.isActive ? 'danger' : 'success'}
                  onPress={() => void setAccountActive(account, !account.isActive)}
                  loading={busyAccountId === account.id}
                  disabled={account.id === user.id}
                  style={styles.actionButton}
                />
              </View>
            </ThemedView>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  formCard: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  actionButton: { flexGrow: 1, flexBasis: 120 },
  list: { gap: Spacing.three },
  accountCard: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  resetRequestCard: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  accountHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.two },
  accountInfo: { flex: 1, gap: Spacing.half },
  message: { minHeight: 160, justifyContent: 'center', alignItems: 'center', gap: Spacing.two },
});
