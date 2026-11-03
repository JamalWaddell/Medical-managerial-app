import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';

/* *******************************************
          Native App Navigation Tabs
   ******************************************* */

export default function AppTabs() {
  // Read the device color scheme for native tab styling.
  const scheme = useColorScheme();
  // Choose tab colors that match the active theme.
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

  // Match the tab bar colors to the active app theme.
  return (
    <NativeTabs
      backgroundColor={colors.background}
      indicatorColor={colors.backgroundElement}
      labelStyle={{ selected: { color: colors.text } }}>

      {/* Home Tab */}
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/home.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>

      {/* Appointments */}
      <NativeTabs.Trigger name="appointments">
        <NativeTabs.Trigger.Label>Appointments</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/calendar.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>
      
      {/* Prescription Tab */}
      <NativeTabs.Trigger name="prescriptions">
        <NativeTabs.Trigger.Label>Prescriptions</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/pills.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>

      {/* Chat Tab */}
      <NativeTabs.Trigger name="chat">
        <NativeTabs.Trigger.Label>Chat</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/chat-bubble.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>

      {/* Profile Tab */}
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/user.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
