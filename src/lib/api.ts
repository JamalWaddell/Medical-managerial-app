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

export type ChatConversation = {
  appointmentId: string;
  date: string;
  time: string;
  status: 'approved' | 'completed';
  reason: string;
  closed: boolean;
  canClose: boolean;
  patient: { id: string; firstName: string; lastName: string; phoneNumber: string };
  staff: { id: string; firstName: string; lastName: string; staffRole: StaffRole; phoneNumber: string };
  lastMessage: string | null;
};

// The other person in a direct chat (no appointment needed).
export type DirectContact = {
  id: string;
  firstName: string;
  lastName: string;
  staffRole?: StaffRole;
  phoneNumber: string;
};

export type DirectChat = {
  contact: DirectContact;
  lastMessage: string;
  lastSentAt: string;
};

export type ChatMessage = {
  id: string;
  appointmentId: string | null;
  patientId: string;
  staffId: string;
  senderId: string;
  messageContent: string;
  sentDateTime: string;
  messageStatus: string;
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
  medications?: string[];
  dateRecorded: string;
  appointment?: { date: string; time: string; reason: string };
  patient?: { firstName: string; lastName: string };
  staff?: { firstName: string; lastName: string; staffRole?: StaffRole };
};

export type PickupStatus = 'pending' | 'approved' | 'picked_up' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type RefillStatus = 'pending' | 'approved' | 'denied' | 'cancelled';

export type Medicine = {
  id: string;
  medicineName: string;
  medicineType: string;
  price: number;
  medicineDescription: string;
  quantityInStock: number;
  sideEffects: string;
  standardDosage: string;
};

export type PrescriptionItem = {
  id: string;
  medicineId: string;
  medicine: Medicine | null;
  dosage: string;
  details: string;
  quantity: number;
};

export type PrescriptionPayment = {
  id: string;
  amount: number;
  paymentStatus: PaymentStatus;
  paymentMethod: string;
  paymentDate: string;
};

export type Prescription = {
  id: string;
  patientId: string;
  staffId: string;
  patient: { id: string; firstName: string; lastName: string; dateOfBirth: string | null } | null;
  staff: { id: string; firstName: string; lastName: string; staffRole?: StaffRole } | null;
  prescriptionDate: string;
  pickupStatus: PickupStatus;
  refillOf: string | null;
  details: PrescriptionItem[];
  total: number;
  payment: PrescriptionPayment | null;
};

export type PrescriptionItemInput = {
  medicineId: string;
  dosage: string;
  details: string;
  quantity: number;
};

export type PatientSummary = { id: string; firstName: string; lastName: string; dateOfBirth: string };

export type RefillRequest = {
  id: string;
  prescriptionId: string;
  patientId: string;
  staffId: string;
  status: RefillStatus;
  note: string;
  responseNote: string;
  newPrescriptionId: string | null;
  createdAt: string;
  resolvedAt: string | null;
  prescription: Prescription | null;
};

export type MedicationRequest = {
  id: string;
  patientId: string;
  patient: { id: string; firstName: string; lastName: string; dateOfBirth: string | null } | null;
  medicineId: string;
  medicine: Medicine | null;
  quantity: number;
  note: string;
  status: RefillStatus;
  responseNote: string;
  newPrescriptionId: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

export type Receipt = {
  paymentId: string;
  prescriptionId: string;
  amount: number;
  paymentDate: string;
  paymentStatus: PaymentStatus;
  paymentMethod: string;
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
  // Authentication
  login: (emailAddress: string, password: string) =>
    request<AuthResponse>('POST', '/auth/login', { emailAddress, password }),
  signUp: (input: SignUpInput) => request<AuthResponse>('POST', '/auth/signup', input),
  me: () => request<{ user: User }>('GET', '/auth/me'),

  // Staff and appointment scheduling
  staff: () => request<{ staff: StaffMember[] }>('GET', '/staff'),
  // Exclude the current appointment when checking slots during rescheduling.
  availability: (staffId: string, date: string, ignoreAppointmentId?: string) =>
    request<{ date: string; slots: string[] }>(
      'GET',
      `/staff/${staffId}/availability?date=${date}${ignoreAppointmentId ? `&ignore=${ignoreAppointmentId}` : ''}`,
    ),

  // Appointments and messaging
  appointments: () => request<{ appointments: Appointment[] }>('GET', '/appointments'),
  chatConversations: () => request<{ conversations: ChatConversation[] }>('GET', '/messages/conversations'),
  chatMessages: (appointmentId: string) =>
    request<{ messages: ChatMessage[] }>('GET', `/messages?appointmentId=${encodeURIComponent(appointmentId)}`),
  sendChatMessage: (appointmentId: string, messageContent: string) =>
    request<{ message: ChatMessage }>('POST', '/messages', { appointmentId, messageContent }),
  // Direct chats: patients message any doctor or nurse; staff reply to patients who wrote to them.
  directChats: () => request<{ directChats: DirectChat[] }>('GET', '/messages/direct'),
  directMessages: (contactId: string) =>
    request<{ contact: DirectContact; messages: ChatMessage[] }>('GET', `/messages/direct/${encodeURIComponent(contactId)}`),
  sendDirectMessage: (contactId: string, messageContent: string) =>
    request<{ message: ChatMessage }>('POST', `/messages/direct/${encodeURIComponent(contactId)}`, { messageContent }),
  closeChat: (appointmentId: string) =>
    request<{ closed: boolean }>('POST', `/messages/conversations/${encodeURIComponent(appointmentId)}/close`, {}),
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
  // Medical records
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
    medications?: string[];
  }) => request<{ medicalRecord: MedicalRecord }>('POST', '/medical-records', input),

  medicines: () => request<{ medicines: Medicine[] }>('GET', '/medicines'),
  updateMedicine: (id: string, input: { price?: number; quantityInStock?: number }) =>
    request<{ medicine: Medicine }>('PATCH', `/medicines/${id}`, input),

  // Staff and administrators add (positive) or remove (negative) stock.
  adjustStock: (id: string, adjustBy: number) =>
    request<{ medicine: Medicine }>('PATCH', `/medicines/${id}/stock`, { adjustBy }),

  medicationRequests: () => request<{ medicationRequests: MedicationRequest[] }>('GET', '/medication-requests'),
  requestMedication: (input: { medicineId: string; quantity: number; note: string }) =>
    request<{ medicationRequest: MedicationRequest }>('POST', '/medication-requests', input),
  resolveMedicationRequest: (id: string, status: 'approved' | 'denied' | 'cancelled', responseNote = '') =>
    request<{ medicationRequest: MedicationRequest }>('PATCH', `/medication-requests/${id}`, { status, responseNote }),

  patients: (search?: string) =>
    request<{ patients: PatientSummary[] }>('GET', `/patients${search ? `?q=${encodeURIComponent(search)}` : ''}`),

  prescriptions: () => request<{ prescriptions: Prescription[] }>('GET', '/prescriptions'),
  prescription: (id: string) => request<{ prescription: Prescription }>('GET', `/prescriptions/${id}`),
  createPrescription: (input: { patientId: string; details: PrescriptionItemInput[] }) =>
    request<{ prescription: Prescription }>('POST', '/prescriptions', input),
  addPrescriptionItem: (id: string, item: PrescriptionItemInput) =>
    request<{ prescriptionDetail: PrescriptionItem }>('POST', `/prescriptions/${id}/details`, item),
  removePrescriptionItem: (id: string, detailId: string) =>
    request<null>('DELETE', `/prescriptions/${id}/details/${detailId}`),
  setPickupStatus: (id: string, pickupStatus: 'approved' | 'picked_up' | 'cancelled') =>
    request<{ prescription: Prescription }>('PATCH', `/prescriptions/${id}/pickup-status`, { pickupStatus }),

  createPayment: (prescriptionId: string, paymentMethod: string) =>
    request<{ payment: { id: string; amount: number } }>('POST', '/payments', { prescriptionId, paymentMethod }),
  processPayment: (paymentId: string) => request<unknown>('POST', `/payments/${paymentId}/process`, {}),
  receipt: (paymentId: string) => request<{ receipt: Receipt }>('GET', `/payments/${paymentId}/receipt`),

  refillRequests: () => request<{ refillRequests: RefillRequest[] }>('GET', '/refill-requests'),
  requestRefill: (prescriptionId: string, note: string) =>
    request<{ refillRequest: RefillRequest }>('POST', '/refill-requests', { prescriptionId, note }),
  resolveRefill: (id: string, status: 'approved' | 'denied' | 'cancelled', responseNote = '') =>
    request<{ refillRequest: RefillRequest }>('PATCH', `/refill-requests/${id}`, { status, responseNote }),
};

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong');
