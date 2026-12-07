import { Stack } from 'expo-router';

import { useAuth } from '@/context/auth';

/* *******************************************
      Navigation for the App when signed in
   ******************************************* */

// Set up navigation for the signed-in app screens.
export default function AppLayout() {
  const { user } = useAuth();
  return (
    <Stack>
      <Stack.Protected guard={user?.role === 'admin'}>
        <Stack.Screen name="(admin-tabs)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!user && user.role !== 'admin'}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Screen name="(appointments)/book" options={{ title: 'Book Appointment' }} />
      <Stack.Screen name="(appointments)/appointment/[id]" options={{ title: 'Appointment' }} />
      <Stack.Screen name="(chat)/messages" options={{ title: 'Chat' }} />
      <Stack.Screen name="(chat)/staffDirectory" options={{ title: 'Medical Staff' }} />
      <Stack.Screen name="(chat)/patientDirectory" options={{ title: 'Message a Patient' }} />
      <Stack.Screen name="(appointments)/reschedule/[id]" options={{ title: 'Reschedule' }} />
      <Stack.Screen name="(records)/medical-records" options={{ title: 'Medical Records' }} />
      <Stack.Screen name="(records)/medicalRecords" options={{ title: 'Medical Records' }} />
      <Stack.Screen name="(records)/medicalHistory" options={{ title: 'Medical History' }} />
      <Stack.Screen name="(records)/patientHistorySearch" options={{ title: 'Patient Medical History' }} />
      <Stack.Screen name="(prescriptions)/prescription/[id]" options={{ title: 'Prescription' }} />
      <Stack.Screen name="(prescriptions)/prescription/new" options={{ title: 'New Prescription' }} />
      <Stack.Screen name="(prescriptions)/prescriptionRequests" options={{ title: 'Refill Requests' }} />
      <Stack.Screen name="(prescriptions)/prescriptionRefill" options={{ title: 'Request a Refill' }} />
      <Stack.Screen name="(medication)/medicationRequest" options={{ title: 'Request Medication' }} />
      <Stack.Screen name="(medication)/medicationRequests" options={{ title: 'Medication Requests' }} />
      <Stack.Screen name="(admin)/practitionerApplications" options={{ title: 'Practitioner Applications' }} />
      <Stack.Screen name="(admin)/paymentHub" options={{ title: 'Payment Hub' }} />
      <Stack.Screen name="(medication)/medicines" options={{ title: 'Medicines' }} />
    </Stack>
  );
}
