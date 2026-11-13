import {
  TabList,
  TabListProps,
  Tabs,
  TabSlot,
  TabTrigger,
  TabTriggerSlotProps,
} from 'expo-router/ui';
import type { ComponentRef, RefAttributes } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';

/* *******************************************
            Web App Navigation Tabs
   ******************************************* */

export default function AppTabs() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  // Show the current route content above the custom web tab bar.
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />

      <TabList asChild>
        <CustomTabList>
          {isAdmin ? (
            <>
              {/* Admin-only tabs */}
              <TabTrigger name="dashboard" href="/dashboard" asChild>
                <TabButton>Home</TabButton>
              </TabTrigger>
              <TabTrigger name="users" href="/users" asChild>
                <TabButton>Users</TabButton>
              </TabTrigger>
              <TabTrigger name="inventory" href="/inventory" asChild>
                <TabButton>Inventory</TabButton>
              </TabTrigger>
              <TabTrigger name="admin-profile" href="/admin-profile" asChild>
                <TabButton>Profile</TabButton>
              </TabTrigger>
            </>
          ) : (
            <>
              {/* Standard user tabs */}
              <TabTrigger name="home" href="/home" asChild>
                <TabButton>Home</TabButton>
              </TabTrigger>
              <TabTrigger name="appointments" href="/appointments" asChild>
                <TabButton>Appointments</TabButton>
              </TabTrigger>
              <TabTrigger name="prescriptions" href="/prescriptions" asChild>
                <TabButton>Prescriptions</TabButton>
              </TabTrigger>
              <TabTrigger name="chat" href="/chat" asChild>
                <TabButton>Chat</TabButton>
              </TabTrigger>
              <TabTrigger name="profile" href="/profile" asChild>
                <TabButton>Profile</TabButton>
              </TabTrigger>
            </>
          )}
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

// Render a tab trigger using the web tab styling.
type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> &
  RefAttributes<ComponentRef<typeof Pressable>>;

export function TabButton({ children, isFocused, ...props }: TabButtonProps) {
  return (
    <Pressable {...props} style={({ pressed }) => pressed && styles.pressed}>
      <ThemedView
        type={isFocused ? 'backgroundSelected' : 'backgroundElement'}
        style={styles.tabButtonView}>
        <ThemedText type="small" themeColor={isFocused ? 'text' : 'textSecondary'}>
          {children}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

// Render the branded container for web navigation tabs.
export function CustomTabList(props: TabListProps) {
  return (
    <View {...props} style={styles.tabListContainer}>
      <ThemedView type="backgroundElement" style={styles.innerContainer}>
        {props.children}
      </ThemedView>
    </View>
  );
}

// Keep the web tab bar styles together.
const styles = StyleSheet.create({
  tabListContainer: {
    position: 'absolute',
    width: '100%',
    padding: Spacing.three,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  innerContainer: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.five,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    flexGrow: 1,
    gap: Spacing.two,
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  pressed: {
    opacity: 0.7,
  },
  tabButtonView: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
  },
});
