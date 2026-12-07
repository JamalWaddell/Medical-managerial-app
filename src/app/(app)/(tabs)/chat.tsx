import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PillBadge } from '@/components/ui/pill-badge';
import { Screen } from '@/components/ui/screen';
import { UserAvatar } from '@/components/user-avatar';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type ChatConversation, type DirectChat } from '@/lib/api';
import { formatDate, formatTime, personName, staffTitle } from '@/lib/format';


/* *******************************************
             Messages Screen Tab
   ******************************************* */

// Show active appointment chats and direct messages, with access to chat history.
export default function ChatScreen() {
  const { appointmentId, history: historyParam } = useLocalSearchParams<{ appointmentId?: string; history?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const theme = useTheme();
  const [conversations, setConversations] = useState<ChatConversation[] | null>(null);
  const [directChats, setDirectChats] = useState<DirectChat[]>([]);
  const showHistory = historyParam === 'true';
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Load appointment conversations and direct chats for the signed-in account.
  const load = useCallback(async () => {
    try {
      setError(null);
      const [appointmentChats, direct] = await Promise.all([api.chatConversations(), api.directChats()]);
      setConversations(appointmentChats.conversations);
      setDirectChats(direct.directChats);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Refresh both chat lists whenever the tab becomes active.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Apply the optional appointment filter and active/history selection.
  const visible = (conversations ?? []).filter((conversation) => {
    if (appointmentId && conversation.appointmentId !== appointmentId) return false;
    return conversation.closed === showHistory;
  });
  const visibleDirectChats = directChats.filter((chat) => chat.closed === showHistory);
  const hasVisibleChats = visible.length > 0 || (!appointmentId && visibleDirectChats.length > 0);

  // Return the other participant's display name for the signed-in role.
  function otherPerson(conversation: ChatConversation) {
    if (user?.role === 'patient') {
      const { staff } = conversation;
      return `${staff.staffRole === 'doctor' ? 'Dr. ' : ''}${staff.firstName} ${staff.lastName} · ${staffTitle(staff.staffRole)}`;
    }
    return `${conversation.patient.firstName} ${conversation.patient.lastName}`;
  }

  return (
    <Screen
      tabs
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
      footer={(
        <Button
          label={showHistory ? 'Back to active chats' : 'Chat history'}
          icon={require('@/assets/images/extras/history.png')}
          variant="primary"
          style={[styles.historyButton, { backgroundColor: theme.primary, borderColor: theme.primary }]}
          onPress={() => router.replace({
            pathname: '/chat',
            params: {
              ...(appointmentId ? { appointmentId } : {}),
              history: showHistory ? 'false' : 'true',
            },
          })}
        />
      )}>
      <View style={styles.header}>
        <ThemedText type="subtitle">Chat</ThemedText>
        <ThemedText themeColor="textSecondary">
          Text message your care team or patients about approved appointments.
        </ThemedText>
      </View>

      {user?.role === 'patient' ? (
        <Button
          label="Browse medical staff"
          accessibilityHint="Opens the directory where you can start a direct chat"
          onPress={() => router.push('/staffDirectory')}
        />
      ) : user?.role === 'staff' ? (
        <Button
          label="Message a patient"
          accessibilityHint="Search for a patient and start a direct chat"
          onPress={() => router.push('/patientDirectory')}
        />
      ) : null}

      {!appointmentId && visibleDirectChats.length ? (
        <View style={styles.gap}>
          <ThemedText type="smallBold">
            {showHistory ? 'Direct message history' : 'Direct messages'} ({visibleDirectChats.length})
          </ThemedText>
          {visibleDirectChats.map((chat) => (
            <Pressable
              key={chat.contact.id}
              accessibilityRole="button"
              accessibilityLabel={`${showHistory ? 'Reopen' : 'Open'} chat with ${personName(chat.contact)}`}
              onPress={() => router.push({ pathname: '/messages', params: { contactId: chat.contact.id } })}
              style={({ pressed }) => [pressed && styles.pressed]}>
              <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
                <View style={styles.cardContent}>
                  <UserAvatar firstName={chat.contact.firstName} lastName={chat.contact.lastName} size={44} />
                  <View style={styles.details}>
                    <View style={styles.directTitle}>
                      <ThemedText type="smallBold" numberOfLines={1}>
                        {personName(chat.contact)}
                        {chat.contact.staffRole ? ` · ${staffTitle(chat.contact.staffRole)}` : ''}
                      </ThemedText>
                      <PillBadge label={chat.closed ? 'History' : 'Active'} tone={chat.closed ? 'textSecondary' : 'primary'} />
                    </View>
                    <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                      {chat.lastMessage}
                    </ThemedText>
                  </View>
                </View>
              </ThemedView>
            </Pressable>
          ))}
        </View>
      ) : null}

      {error ? (
        <View style={styles.gap}>
          <ThemedText themeColor="danger">{error}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={load} />
        </View>
      ) : conversations === null ? (
        <ThemedText themeColor="textSecondary">Loading chats…</ThemedText>
      ) : visible.length ? (
        <View style={styles.gap}>
          <ThemedText type="smallBold">{showHistory ? 'Chat history' : 'Active chats'} ({visible.length})</ThemedText>
          {visible.map((conversation) => {
            const participant = user?.role === 'patient' ? conversation.staff : conversation.patient;
            return (
              <Pressable
                key={conversation.appointmentId}
                accessibilityRole="button"
                accessibilityLabel={`Open chat with ${otherPerson(conversation)}`}
                onPress={() => router.push({
                  pathname: '/messages',
                  params: { appointmentId: conversation.appointmentId },
                })}
                style={({ pressed }) => [pressed && styles.pressed]}>
                <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
                  <View style={styles.cardContent}>
                    <UserAvatar firstName={participant.firstName} lastName={participant.lastName} size={44} />
                    <View style={styles.details}>
                      <ThemedText type="smallBold">
                        {formatDate(conversation.date)} · {formatTime(conversation.time)}
                      </ThemedText>
                      <ThemedText>Chat with {otherPerson(conversation)}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                        {conversation.lastMessage ?? conversation.reason}
                      </ThemedText>
                    </View>
                    <View style={[styles.openIcon, { borderColor: theme.border }]}>
                      <SymbolView
                        name={{ ios: 'arrow.up.right.square', android: 'open_in_new', web: 'open_in_new' }}
                        size={20}
                        weight="semibold"
                        tintColor={theme.primary}
                      />
                    </View>
                  </View>
                </ThemedView>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {!error && conversations !== null && !hasVisibleChats ? (
        <ThemedText themeColor="textSecondary">
          {showHistory ? 'No chats have been closed yet.' : 'No active chats. Approved appointments will appear here.'}
        </ThemedText>
      ) : null}

    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.one },
  gap: { gap: Spacing.two },
  card: { padding: Spacing.three, borderRadius: Spacing.three, borderWidth: 1 },
  cardContent: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  details: { flex: 1, gap: Spacing.one },
  directTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  openIcon: { width: 40, height: 40, borderWidth: 1, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.75 },
  historyButton: {
    alignSelf: 'center',
    minHeight: 36,
    marginBottom: Spacing.two,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    gap: Spacing.two,
  },
});
