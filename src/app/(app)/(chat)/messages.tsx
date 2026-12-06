import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Linking, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type ChatConversation, type ChatMessage, type DirectContact } from '@/lib/api';
import { confirm, formatDate, formatTime, notify } from '@/lib/format';

/* *******************************************
                Messages Screen
   ******************************************* */

// Render a direct or appointment-based conversation and its message composer.
export default function MessagesScreen() {
  const params = useLocalSearchParams<{ appointmentId?: string; contactId?: string }>();
  const appointmentId = Array.isArray(params.appointmentId) ? params.appointmentId[0] : params.appointmentId;
  // A direct chat is opened with the other person's ID instead of an appointment.
  const contactId = Array.isArray(params.contactId) ? params.contactId[0] : params.contactId;
  const router = useRouter();
  const { user } = useAuth();
  const theme = useTheme();
  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [contact, setContact] = useState<DirectContact | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const [closing, setClosing] = useState(false);

  // Load the selected direct-chat contact or appointment conversation and thread.
  const load = useCallback(async () => {
    if (!appointmentId && !contactId) {
      setError('This chat is missing its appointment.');
      setLoading(false);
      return;
    }
    try {
      setError(null);
      if (!appointmentId && contactId) {
        const direct = await api.directMessages(contactId);
        setContact(direct.contact);
        setMessages(direct.messages);
        return;
      }
      if (!appointmentId) return;
      const [{ conversations: available }, { messages: thread }] = await Promise.all([
        api.chatConversations(),
        api.chatMessages(appointmentId),
      ]);
      setConversation(available.find((item) => item.appointmentId === appointmentId) ?? null);
      setMessages(thread);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [appointmentId, contactId]);

  // Refresh the open thread and appointment chat state while the screen is active.
  const refreshMessages = useCallback(async () => {
    if (!appointmentId && !contactId) return;
    try {
      if (!appointmentId && contactId) {
        const direct = await api.directMessages(contactId);
        setContact(direct.contact);
        setMessages(direct.messages);
        return;
      }
      if (!appointmentId) return;
      const [{ messages: thread }, { conversations: available }] = await Promise.all([
        api.chatMessages(appointmentId),
        api.chatConversations(),
      ]);
      setMessages(thread);
      setConversation(available.find((item) => item.appointmentId === appointmentId) ?? null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [appointmentId, contactId]);

  // Load immediately on focus and poll for new messages until the screen is left.
  useFocusEffect(
    useCallback(() => {
      void load();
      const interval = setInterval(() => {
        void refreshMessages();
      }, 5000);
      return () => clearInterval(interval);
    }, [load, refreshMessages]),
  );

  // Send the draft through the matching direct-message or appointment endpoint.
  async function send() {
    const content = draft.trim();
    if ((!appointmentId && !contactId) || !content || sending || conversation?.closed || contact?.closed) return;
    setSending(true);
    setError(null);
    try {
      const { message } = appointmentId
        ? await api.sendChatMessage(appointmentId, content)
        : await api.sendDirectMessage(contactId!, content);
      setMessages((current) => [...current, message]);
      setDraft('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  // Close an appointment chat after confirming with the signed-in user.
  async function closeChat() {
    if (!appointmentId || !(await confirm(
      'Close this chat?',
      'This closes the conversation for both participants. Messages will stay saved in Chat history, but neither of you will be able to send new messages.',
      'Close chat',
    ))) return;
    setClosing(true);
    try {
      await api.closeChat(appointmentId);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setClosing(false);
    }
  }

  async function closeDirectChat() {
    if (!contact || !(await confirm(
      'Close this chat?',
      'It will be saved in Chat history. You can reopen it any time.',
      'Close chat',
    ))) return;
    setClosing(true);
    try {
      await api.closeDirectChat(contact.id);
      router.replace({ pathname: '/chat', params: { history: 'true' } });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setClosing(false);
    }
  }

  async function reopenDirectChat() {
    if (!contact) return;
    setClosing(true);
    try {
      await api.reopenDirectChat(contact.id);
      setContact((current) => current ? { ...current, closed: false } : current);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setClosing(false);
    }
  }

  // Open the device dialer using the other participant's available phone number.
  async function callOtherPerson() {
    const phone = contact
      ? contact.phoneNumber
      : user?.role === 'patient' ? conversation?.staff.phoneNumber : conversation?.patient.phoneNumber;
    if (!phone) {
      notify("Couldn't start call", 'No phone number is available for this contact.');
      return;
    }
    try {
      await Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`);
    } catch (err) {
      notify("Couldn't start call", errorMessage(err));
    }
  }

  // Resolve the other participant's name for the header and message bubbles.
  const otherPerson = contact
    ? `${contact.staffRole === 'doctor' ? 'Dr. ' : ''}${contact.firstName} ${contact.lastName}`
    : conversation
    ? user?.role === 'patient'
      ? `${conversation.staff.staffRole === 'doctor' ? 'Dr. ' : ''}${conversation.staff.firstName} ${conversation.staff.lastName}`
      : `${conversation.patient.firstName} ${conversation.patient.lastName}`
    : 'Contact';

  // Staff chatting with a patient: in a direct chat the contact is the patient (staff contacts have a
  // staff role), otherwise the appointment names them.
  const chatPatientId = user?.role !== 'staff'
    ? null
    : contact
      ? (contact.staffRole ? null : contact.id)
      : conversation?.patient.id ?? null;

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load();
      }}
      footer={conversation?.closed ? (
        <View style={styles.closedChatFooter}>
          <ThemedText themeColor="textSecondary">
            This chat is closed for both participants. Messages are saved in Chat history and remain available to read.
          </ThemedText>
          <Button
            label="Back to chat history"
            variant="secondary"
            onPress={() => router.replace({ pathname: '/chat', params: { history: 'true' } })}
          />
        </View>
      ) : contact?.closed ? (
        <View style={styles.closedChatFooter}>
          <ThemedText themeColor="textSecondary">
            This chat is saved in history. Reopen it whenever you’re ready to message again.
          </ThemedText>
          <Button label="Reopen chat" loading={closing} onPress={reopenDirectChat} />
          <Button
            label="Back to chat history"
            variant="secondary"
            onPress={() => router.replace({ pathname: '/chat', params: { history: 'true' } })}
          />
        </View>
      ) : (conversation || contact) && !loading ? (
        <View style={styles.composer}>
          <View style={styles.composerField}>
            <TextField
              label="Message"
              labelHidden
              value={draft}
              onChangeText={setDraft}
              placeholder="Write a text message"
              multiline
              maxLength={5000}
              style={styles.composerInput}
            />
          </View>
          <Button
            accessibilityLabel="Send message"
            icon={require('@/assets/images/extras/right-up.png')}
            variant="success"
            loading={sending}
            disabled={!draft.trim()}
            onPress={send}
            style={styles.sendButton}
          />
        </View>
      ) : undefined}>
      <View style={styles.header}>
        <ThemedText type="default" style={styles.chatTitle}>Chat with {otherPerson}</ThemedText>
        <Image source={require('@/assets/images/tabIcons/chat-bubble.png')} style={styles.chatIcon} />
        <Button
          label="Voice Call"
          icon={require('@/assets/images/extras/phone-call.png')}
          accessibilityLabel="Voice call"
          variant="success"
          style={styles.callButton}
          onPress={callOtherPerson}
        />
        {conversation ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.chatDate}>
            {formatDate(conversation.date)} · {formatTime(conversation.time)}
          </ThemedText>
        ) : null}
      </View>

      {chatPatientId ? (
        <Button
          label="View medical history"
          variant="secondary"
          accessibilityLabel={`View ${otherPerson}'s medical history`}
          onPress={() => router.push({ pathname: '/medicalHistory', params: { patientId: chatPatientId } })}
        />
      ) : null}

      {conversation?.canClose && !conversation.closed ? (
        <Button label="Close chat" variant="danger" loading={closing} onPress={closeChat} />
      ) : null}
      {contact && !contact.closed && messages.length > 0 ? (
        <Button label="Close chat" variant="secondary" loading={closing} onPress={closeDirectChat} />
      ) : null}

      {error ? <ThemedText themeColor="danger">{error}</ThemedText> : null}
      {loading ? (
        <ThemedText themeColor="textSecondary">Loading messages…</ThemedText>
      ) : conversation || contact ? (
        <View style={styles.messages}>
          {messages.length ? messages.map((message) => {
            const ownMessage = message.senderId === user?.id;
            return (
              <View
                key={message.id}
                style={[styles.messageGroup, ownMessage ? styles.ownMessage : styles.otherMessage]}>
                <ThemedText type="small" themeColor="textSecondary" style={styles.senderName}>
                  {ownMessage ? `${user?.firstName} ${user?.lastName}` : otherPerson}
                </ThemedText>
                <ThemedView
                  type="backgroundElement"
                  style={[
                    styles.message,
                    ownMessage && { borderColor: theme.primary, borderWidth: StyleSheet.hairlineWidth },
                  ]}>
                  <ThemedText>{message.messageContent}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {new Date(message.sentDateTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  </ThemedText>
                </ThemedView>
              </View>
            );
          }) : (
            <ThemedText themeColor="textSecondary">No messages yet. Send a text to start the conversation.</ThemedText>
          )}
        </View>
      ) : !error ? (
        <View style={styles.gap}>
          <ThemedText themeColor="textSecondary">This conversation is no longer available.</ThemedText>
          <Button label="Back to chats" variant="secondary" onPress={() => router.back()} />
        </View>
      ) : null}

    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: Spacing.three },
  callButton: { alignSelf: 'center', minHeight: 40, minWidth: 200, borderRadius: 20, paddingHorizontal: Spacing.four, flexDirection: 'row', gap: Spacing.one },
  chatTitle: { width: '100%', fontSize: 18, lineHeight: 24, fontWeight: 600, textAlign: 'center' },
  chatIcon: { width: 24, height: 24, resizeMode: 'contain', transform: [{ translateY: -4 }] },
  chatDate: { textAlign: 'center' },
  gap: { gap: Spacing.two },
  messages: { gap: Spacing.two },
  messageGroup: { maxWidth: '88%', gap: Spacing.one },
  message: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  senderName: { opacity: 0.6, paddingHorizontal: Spacing.one },
  ownMessage: { alignSelf: 'flex-end' },
  otherMessage: { alignSelf: 'flex-start' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    marginBottom: Spacing.three,
  },
  composerField: { flex: 1 },
  composerInput: {
    width: '100%',
    minHeight: 48,
    maxHeight: 112,
    paddingVertical: Spacing.two,
    paddingTop: Spacing.two,
    borderRadius: 24,
    textAlignVertical: 'center',
    textAlign: 'left',
  },
  sendButton: {
    width: 48,
    height: 48,
    minHeight: 48,
    paddingHorizontal: 0,
    borderRadius: 24,
    marginBottom: 0,
  },
  closedChatFooter: { gap: Spacing.two, marginTop: Spacing.four },
});
