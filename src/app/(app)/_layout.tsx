import { Stack } from 'expo-router';

/* *******************************************
      Navigation for the App when signed in
   ******************************************* */

// Set up navigation for the signed-in app screens.
export default function AppLayout() {
  // Keep tabs and appointment flows in the signed-in navigation stack.
  return (
    <Stack>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="book" options={{ title: 'Book Appointment' }} />
      <Stack.Screen name="appointment/[id]" options={{ title: 'Appointment' }} />
      <Stack.Screen name="messages" options={{ title: 'Chat' }} />
      <Stack.Screen name="reschedule/[id]" options={{ title: 'Reschedule' }} />
      <Stack.Screen name="medicalRecords" options={{ title: 'Medical Records' }} />
      <Stack.Screen name="prescription/[id]" options={{ title: 'Prescription' }} />
      <Stack.Screen name="prescription/new" options={{ title: 'New Prescription' }} />
      <Stack.Screen name="prescriptionRequests" options={{ title: 'Refill Requests' }} />
      <Stack.Screen name="prescriptionRefill" options={{ title: 'Request a Refill' }} />
      <Stack.Screen name="medicationRequests" options={{ title: 'Medication Requests' }} />
      <Stack.Screen name="staffDirectory" options={{ title: 'Medical Staff' }} />
      <Stack.Screen name="medicines" options={{ title: 'Medicines' }} />
    </Stack>
  );
}
