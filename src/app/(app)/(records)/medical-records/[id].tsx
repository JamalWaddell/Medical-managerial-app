import { Redirect } from 'expo-router';

// Redirects legacy medical-record detail links to the records list.
export default function RemovedMedicalRecordDetailsRoute() {
  return <Redirect href="/medical-records" />;
}
