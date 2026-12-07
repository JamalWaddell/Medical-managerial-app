import { NativeTabs } from 'expo-router/native-tabs';
import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';
import { useAuth } from '@/context/auth';

/* *******************************************
          Native App Navigation Tabs
   ******************************************* */

export default function AppTabs() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  // Read the device color scheme for native tab styling.
  const scheme = useColorScheme();
  // Choose tab colors that match the active theme.
  const colors = Colors[scheme ?? 'light'];

  // Match the tab bar colors to the active app theme.
  return (
    <NativeTabs
      backgroundColor={colors.background}
      indicatorColor={colors.backgroundElement}
      iconColor={{ default: colors.textSecondary, selected: colors.primary }}
      labelStyle={{
        default: { color: colors.textSecondary },
        selected: { color: colors.primary },
      }}>
      {/* Admin-only tabs */}
      {isAdmin && (
        <NativeTabs.Trigger name="dashboard">
          <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require('@/assets/images/tabIcons/home.png')}
            renderingMode="template"
          />
        </NativeTabs.Trigger>
      )}
      {isAdmin && (
        <NativeTabs.Trigger name="users">
          <NativeTabs.Trigger.Label>Users</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require('@/assets/images/tabIcons/user.png')}
            renderingMode="template"
          />
        </NativeTabs.Trigger>
      )}
      {isAdmin && (
        <NativeTabs.Trigger name="inventory">
          <NativeTabs.Trigger.Label>Inventory</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require('@/assets/images/tabIcons/pills.png')}
            renderingMode="template"
          />
        </NativeTabs.Trigger>
      )}
      {isAdmin && (
        <NativeTabs.Trigger name="admin-profile">
          <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require('@/assets/images/tabIcons/user.png')}
            renderingMode="template"
          />
        </NativeTabs.Trigger>
      )}

      {/* Standard user tabs */}
      {!isAdmin && (
        <NativeTabs.Trigger name="home">
          <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require('@/assets/images/tabIcons/home.png')}
            renderingMode="template"
          />
        </NativeTabs.Trigger>
      )}
      {!isAdmin && (
        <NativeTabs.Trigger name="appointments">
          <NativeTabs.Trigger.Label>Appointments</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require('@/assets/images/tabIcons/calendar.png')}
            renderingMode="template"
          />
        </NativeTabs.Trigger>
      )}
      {!isAdmin && (
        <NativeTabs.Trigger name="prescriptions">
          <NativeTabs.Trigger.Label>Prescriptions</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require('@/assets/images/tabIcons/pills.png')}
            renderingMode="template"
          />
        </NativeTabs.Trigger>
      )}
      {!isAdmin && (
        <NativeTabs.Trigger name="chat">
          <NativeTabs.Trigger.Label>Chat</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require('@/assets/images/tabIcons/chat-bubble.png')}
            renderingMode="template"
          />
        </NativeTabs.Trigger>
      )}
      {!isAdmin && (
        <NativeTabs.Trigger name="profile">
          <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require('@/assets/images/tabIcons/user.png')}
            renderingMode="template"
          />
        </NativeTabs.Trigger>
      )}
    </NativeTabs>
  );
}
