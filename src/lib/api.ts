import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type Role = 'patient' | 'staff' | 'admin';
export type StaffRole = 'doctor' | 'nurse';
export type AppointmentStatus = 'pending' | 'approved' | 'cancelled' | 'completed' | 'no_show';

export type User = {
  id: string;
  firstName: string;
  lastName: string;
  emailAddress: string;
  phoneNumber: string;
  dateOfBirth: string;
  role: Role;
  staffRole?: StaffRole;
};

export type StaffMember = {
  id: string;
  firstName: string;
  lastName: string;
  staffRole: StaffRole;
};

export type Appointment = {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  status: AppointmentStatus;
  reason: string;
  reminderSentAt: string | null;
  cancelReason: string | null;
  patient: {
    id: string;
    firstName: string;
    lastName: string;
    phoneNumber: string;
    emailAddress: string;
    dateOfBirth: string;
  };
  staff: { id: string; firstName: string; lastName: string; staffRole: StaffRole };
};

export type MedicalRecord = {
  id?: string;
  _id?: string;
  patientId: string;
  staffId: string;
  appointmentId?: string;
  symptoms: string;
  notes: string;
  treatment: string;
  dateRecorded: string;
  patient?: { firstName: string; lastName: string };
  staff?: { firstName: string; lastName: string; staffRole?: StaffRole };
};

export type SignUpInput = {
  firstName: string;
  lastName: string;
  emailAddress: string;
  phoneNumber: string;
  password: string;
  dateOfBirth: string;
};

/**
 * Where the API lives. Set EXPO_PUBLIC_API_URL to override (e.g. a deployed server).
 * In development the Expo dev server's host is reused, so a phone on the same Wi-Fi reaches your computer.
 */
function resolveBaseUrl() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  if (Platform.OS === 'web') return 'http://localhost:4000';
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host) return `http://${host}:4000`;
  return Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000';
}

const BASE_URL = resolveBaseUrl();
const REQUEST_TIMEOUT_MS = 10_000;

let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export const setAuthToken = (token: string | null) => {
  authToken = token;
};
export const setUnauthorizedHandler = (handler: (() => void) | null) => {
  onUnauthorized = handler;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  // Without a timeout, an unreachable server leaves the UI spinning forever.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/api${path}`, {
      method,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      __DEV__
        ? `Can't reach the server at ${BASE_URL}. Make sure the API is running (npm run dev in the server folder) and your phone is on the same Wi-Fi as your computer.`
        : "Can't reach the server. Check your connection and try again.",
      0,
    );
  } finally {
    clearTimeout(timer);
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // An expired session on a signed-in request sends the user back to login.
    if (res.status === 401 && authToken && !path.startsWith('/auth/login')) onUnauthorized?.();
    throw new ApiError(data?.error ?? 'Something went wrong', res.status);
  }
  return data as T;
}

type AuthResponse = { token: string; user: User };
type AppointmentResponse = { appointment: Appointment };

export const api = {
  login: (emailAddress: string, password: string) =>
    request<AuthResponse>('POST', '/auth/login', { emailAddress, password }),
  signUp: (input: SignUpInput) => request<AuthResponse>('POST', '/auth/signup', input),
  me: () => request<{ user: User }>('GET', '/auth/me'),

  staff: () => request<{ staff: StaffMember[] }>('GET', '/staff'),
  availability: (staffId: string, date: string, ignoreAppointmentId?: string) =>
    request<{ date: string; slots: string[] }>(
      'GET',
      `/staff/${staffId}/availability?date=${date}${ignoreAppointmentId ? `&ignore=${ignoreAppointmentId}` : ''}`,
    ),

  appointments: () => request<{ appointments: Appointment[] }>('GET', '/appointments'),
  appointment: (id: string) => request<AppointmentResponse>('GET', `/appointments/${id}`),
  book: (input: { staffId: string; date: string; time: string; reason: string }) =>
    request<AppointmentResponse>('POST', '/appointments', input),
  reschedule: (id: string, date: string, time: string) =>
    request<AppointmentResponse>('POST', `/appointments/${id}/reschedule`, { date, time }),
  cancel: (id: string, reason: string) =>
    request<AppointmentResponse>('POST', `/appointments/${id}/cancel`, { reason }),
  approve: (id: string) => request<AppointmentResponse>('POST', `/appointments/${id}/approve`, {}),
  remind: (id: string) => request<AppointmentResponse>('POST', `/appointments/${id}/remind`, {}),
  setStatus: (id: string, status: 'completed' | 'no_show') =>
    request<AppointmentResponse>('POST', `/appointments/${id}/status`, { status }),
  medicalRecords: (patientId?: string) =>
    request<{ medicalRecords: MedicalRecord[] }>(
      'GET',
      `/medical-records${patientId ? `?patientId=${encodeURIComponent(patientId)}` : ''}`,
    ),
  createMedicalRecord: (input: {
    patientId: string;
    appointmentId: string;
    symptoms: string;
    notes: string;
    treatment: string;
  }) => request<{ medicalRecord: MedicalRecord }>('POST', '/medical-records', input),
};

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong');
